const express = require('express');
const rateLimit = require('express-rate-limit');
const db = require('../db');
const cart = require('../lib/cart');
const orders = require('../lib/orders');
const payments = require('../lib/payments');
const { getSettings, shippingOptions } = require('../lib/settings');
const { normalisePostcode } = require('../lib/util');
const config = require('../config');

const router = express.Router();
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });

function availableMethods() {
  const m = [];
  if (payments.stripeEnabled()) m.push({ id: 'stripe', label: 'Card, Apple Pay or Google Pay', note: 'Secure payment by Stripe' });
  if (payments.paypalEnabled()) m.push({ id: 'paypal', label: 'PayPal', note: 'Pay with your PayPal account or Pay Later' });
  if (config.enableTestPayment) m.push({ id: 'test', label: 'Test payment (no charge)', note: 'For testing only. Turn off with ENABLE_TEST_PAYMENT=false.' });
  return m;
}

const FIELDS = ['email', 'phone', 'first_name', 'last_name', 'address1', 'address2', 'city', 'county', 'postcode', 'note'];

function readForm(body) {
  const f = {};
  for (const k of FIELDS) f[k] = String(body[k] || '').trim().slice(0, k === 'note' ? 1000 : 200);
  f.shipping = String(body.shipping || 'standard');
  f.payment = String(body.payment || '');
  return f;
}

function validate(f, methods) {
  const e = {};
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) e.email = 'Enter a valid email address so we can send your confirmation.';
  if (!f.first_name) e.first_name = 'Enter your first name.';
  if (!f.last_name) e.last_name = 'Enter your last name.';
  if (!f.address1) e.address1 = 'Enter the first line of your address.';
  if (!f.city) e.city = 'Enter your town or city.';
  const pc = normalisePostcode(f.postcode);
  if (!pc) e.postcode = 'Enter a valid UK postcode, e.g. M8 8RG.';
  else f.postcode = pc;
  if (f.phone && !/^[+()\d\s-]{7,20}$/.test(f.phone)) e.phone = 'Enter a valid phone number, or leave it blank.';
  if (!methods.some((m) => m.id === f.payment)) e.payment = 'Choose how you’d like to pay.';
  return e;
}

async function renderCheckout(req, res, { form = {}, errors = {}, status = 200 } = {}) {
  const basket = await cart.load(req);
  if (!basket.lines.length) return res.redirect('/cart');
  const settings = await getSettings();
  const options = shippingOptions(settings, basket.subtotal);
  const methods = availableMethods();
  const chosen = options.find((o) => o.id === form.shipping) || options[0];
  res.set('Cache-Control', 'no-store');
  res.status(status).render('checkout', {
    title: 'Checkout',
    basket,
    options,
    chosen,
    methods,
    form: { payment: methods[0] && methods[0].id, ...(req.session.checkoutForm || {}), ...form },
    errors,
    cancelled: req.query.cancelled === '1',
    cartCount: basket.count,
  });
}

router.get('/', async (req, res, next) => {
  try {
    await renderCheckout(req, res);
  } catch (e) {
    next(e);
  }
});

router.post('/', limiter, async (req, res, next) => {
  try {
    const form = readForm(req.body);
    const methods = availableMethods();
    const errors = validate(form, methods);
    const basket = await cart.load(req);
    if (!basket.lines.length) return res.redirect('/cart');
    if (basket.problems.length) {
      req.session.flash = { type: 'error', message: basket.problems.join(' ') };
      return res.redirect('/cart');
    }
    if (Object.keys(errors).length) return renderCheckout(req, res, { form, errors, status: 422 });

    // Remember details (minus the note) in case the customer comes back from the payment page.
    const { note, ...remember } = form;
    req.session.checkoutForm = remember;

    const settings = await getSettings();
    const shipping = shippingOptions(settings, basket.subtotal).find((o) => o.id === form.shipping) || shippingOptions(settings, basket.subtotal)[0];
    const order = await orders.createOrder({ customer: form, basket, shipping, paymentMethod: form.payment });
    const items = await db.many('SELECT * FROM order_items WHERE order_id = $1 ORDER BY id', [order.id]);
    req.session.pendingOrderId = order.id;

    if (form.payment === 'stripe') {
      const session = await payments.stripeCreateSession(order, items);
      await db.query('UPDATE orders SET payment_ref = $2 WHERE id = $1', [order.id, session.id]);
      return res.redirect(303, session.url);
    }
    if (form.payment === 'paypal') {
      const pp = await payments.paypalCreateOrder(order, items);
      await db.query('UPDATE orders SET payment_ref = $2 WHERE id = $1', [order.id, pp.id]);
      return res.redirect(303, pp.approveUrl);
    }
    if (form.payment === 'test' && config.enableTestPayment) {
      await orders.markPaid(order.id, { method: 'test', reference: `TEST-${order.order_number}`, amountPence: order.total_pence });
      return finish(req, res, order.id);
    }
    throw new Error('Unknown payment method');
  } catch (e) {
    console.error('Checkout failed', e);
    req.session.flash = { type: 'error', message: 'We couldn’t start your payment. Please try again, or choose another payment method.' };
    if (e.paypal || e.type) return res.redirect('/checkout');
    next(e);
  }
});

async function finish(req, res, orderId) {
  const order = await db.one('SELECT order_number, access_key FROM orders WHERE id = $1', [orderId]);
  cart.clear(req);
  delete req.session.pendingOrderId;
  delete req.session.checkoutForm;
  res.redirect(`/order/${order.order_number}?key=${order.access_key}&placed=1`);
}

router.get('/stripe/return', async (req, res, next) => {
  try {
    if (!payments.stripeEnabled() || !req.query.session_id) return res.redirect('/checkout');
    const s = await payments.stripeRetrieveSession(String(req.query.session_id));
    const orderId = Number(s.metadata && s.metadata.order_id);
    if (!orderId) return res.redirect('/checkout');
    if (s.payment_status === 'paid') {
      await orders.markPaid(orderId, { method: 'stripe', reference: s.payment_intent || s.id, amountPence: s.amount_total });
    }
    // Async methods (e.g. bank debits) complete later via the webhook; the order page shows "awaiting payment".
    return finish(req, res, orderId);
  } catch (e) {
    next(e);
  }
});

router.get('/paypal/return', async (req, res, next) => {
  try {
    const token = String(req.query.token || '');
    if (!payments.paypalEnabled() || !token) return res.redirect('/checkout');
    const order = await db.one("SELECT * FROM orders WHERE payment_ref = $1 AND payment_method = 'paypal'", [token]);
    if (!order) return res.redirect('/checkout');
    if (order.payment_status !== 'paid') {
      const result = await payments.paypalCapture(token);
      const capture = result.purchase_units?.[0]?.payments?.captures?.[0];
      if (result.status === 'COMPLETED' && capture && capture.status === 'COMPLETED') {
        const amountPence = Math.round(parseFloat(capture.amount.value) * 100);
        await orders.markPaid(order.id, { method: 'paypal', reference: capture.id, amountPence });
      } else {
        req.session.flash = { type: 'error', message: 'Your PayPal payment didn’t complete. You haven’t been charged. Please try again.' };
        return res.redirect('/checkout');
      }
    }
    return finish(req, res, order.id);
  } catch (e) {
    console.error('PayPal capture failed', e);
    req.session.flash = { type: 'error', message: 'Your PayPal payment couldn’t be completed. You haven’t been charged. Please try again.' };
    res.redirect('/checkout');
  }
});

module.exports = router;
