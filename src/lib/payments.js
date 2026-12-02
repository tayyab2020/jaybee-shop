// Stripe Checkout and PayPal Orders v2, both as server-side redirect flows.
const config = require('../config');
const integrations = require('./integrations');
const { getSettings } = require('./settings');

// ---------- Stripe ----------
// The client is rebuilt whenever the secret key changes in admin.
let stripeClient = null;
let stripeClientKey = '';
function stripeFor(key) {
  return require('stripe')(key);
}
function getStripe() {
  const key = integrations.current().stripe_secret_key;
  if (!key) return null;
  if (key !== stripeClientKey) {
    stripeClient = stripeFor(key);
    stripeClientKey = key;
  }
  return stripeClient;
}

/** Checks a secret key against the Stripe API. Returns { ok, live, error }. */
async function stripeCheckKey(key) {
  try {
    const bal = await stripeFor(key).balance.retrieve();
    return { ok: true, live: !!bal.livemode };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

async function stripeCreateSession(order, items) {
  const stripe = getStripe();
  const lineItems = items.map((i) => ({
    quantity: i.quantity,
    price_data: {
      currency: 'gbp',
      unit_amount: i.unit_price_pence,
      product_data: { name: i.product_name, description: i.variant_label || undefined },
    },
  }));
  if (order.shipping_pence > 0) {
    lineItems.push({
      quantity: 1,
      price_data: { currency: 'gbp', unit_amount: order.shipping_pence, product_data: { name: order.shipping_label || 'Delivery' } },
    });
  }
  return stripe.checkout.sessions.create({
    mode: 'payment',
    line_items: lineItems,
    customer_email: order.email,
    client_reference_id: String(order.id),
    metadata: { order_id: String(order.id), order_number: order.order_number },
    payment_intent_data: { metadata: { order_id: String(order.id), order_number: order.order_number } },
    success_url: `${config.siteUrl}/checkout/stripe/return?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${config.siteUrl}/checkout?cancelled=1`,
  });
}

async function stripeRetrieveSession(id) {
  return getStripe().checkout.sessions.retrieve(id);
}

function stripeConstructEvent(rawBody, signature) {
  return getStripe().webhooks.constructEvent(rawBody, signature, integrations.current().stripe_webhook_secret);
}

// ---------- PayPal ----------
const paypalCreds = () => {
  const c = integrations.current();
  return { clientId: c.paypal_client_id, clientSecret: c.paypal_client_secret, mode: c.paypal_mode === 'live' ? 'live' : 'sandbox' };
};
const paypalBase = (mode = paypalCreds().mode) => (mode === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com');
let paypalToken = null;

async function paypalFetchToken({ clientId, clientSecret, mode }) {
  const auth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const res = await fetch(`${paypalBase(mode)}/v1/oauth2/token`, {
    method: 'POST',
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
  });
  if (!res.ok) throw new Error(`PayPal auth failed (${res.status})`);
  return res.json();
}

async function paypalAccessToken() {
  const creds = paypalCreds();
  const sig = `${creds.mode}:${creds.clientId}:${creds.clientSecret}`;
  if (paypalToken && paypalToken.sig === sig && paypalToken.expires > Date.now() + 60_000) return paypalToken.value;
  const data = await paypalFetchToken(creds);
  paypalToken = { sig, value: data.access_token, expires: Date.now() + data.expires_in * 1000 };
  return paypalToken.value;
}

/** Checks PayPal credentials. Returns { ok, error }. */
async function paypalCheck(creds) {
  try {
    await paypalFetchToken(creds);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

async function paypalRequest(path, body, idempotencyKey) {
  const token = await paypalAccessToken();
  const res = await fetch(`${paypalBase()}${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(idempotencyKey ? { 'PayPal-Request-Id': idempotencyKey } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(`PayPal error ${res.status}: ${data.name || ''} ${data.message || ''}`.trim());
    err.paypal = data;
    throw err;
  }
  return data;
}

const pounds = (p) => (p / 100).toFixed(2);

async function paypalCreateOrder(order, items) {
  const { store_name: storeName } = await getSettings();
  const data = await paypalRequest(
    '/v2/checkout/orders',
    {
      intent: 'CAPTURE',
      purchase_units: [{
        reference_id: order.order_number,
        custom_id: String(order.id),
        invoice_id: order.order_number,
        amount: {
          currency_code: 'GBP',
          value: pounds(order.total_pence),
          breakdown: {
            item_total: { currency_code: 'GBP', value: pounds(order.subtotal_pence) },
            shipping: { currency_code: 'GBP', value: pounds(order.shipping_pence) },
          },
        },
        items: items.map((i) => ({
          name: i.product_name.slice(0, 127),
          description: (i.variant_label || '').slice(0, 127) || undefined,
          sku: i.sku.slice(0, 127),
          quantity: String(i.quantity),
          unit_amount: { currency_code: 'GBP', value: pounds(i.unit_price_pence) },
          category: 'PHYSICAL_GOODS',
        })),
      }],
      payment_source: {
        paypal: {
          experience_context: {
            brand_name: String(storeName || 'Jaybee Shop').slice(0, 127),
            locale: 'en-GB',
            shipping_preference: 'NO_SHIPPING',
            user_action: 'PAY_NOW',
            return_url: `${config.siteUrl}/checkout/paypal/return`,
            cancel_url: `${config.siteUrl}/checkout?cancelled=1`,
          },
        },
      },
    },
    `create-${order.order_number}`
  );
  const approve = (data.links || []).find((l) => l.rel === 'payer-action' || l.rel === 'approve');
  if (!approve) throw new Error('PayPal did not return an approval link');
  return { id: data.id, approveUrl: approve.href };
}

async function paypalCapture(paypalOrderId) {
  return paypalRequest(`/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}/capture`, null, `capture-${paypalOrderId}`);
}

module.exports = {
  stripeEnabled: () => !!integrations.current().stripe_secret_key,
  stripeLive: () => /^(sk|rk)_live_/.test(integrations.current().stripe_secret_key),
  paypalEnabled: () => !!(paypalCreds().clientId && paypalCreds().clientSecret),
  testPaymentEnabled: () => integrations.current().test_payment === 'on',
  stripeCheckKey,
  paypalCheck,
  stripeCreateSession,
  stripeRetrieveSession,
  stripeConstructEvent,
  paypalCreateOrder,
  paypalCapture,
};
