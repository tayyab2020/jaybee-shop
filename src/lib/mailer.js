// Optional email. If SMTP isn't configured, emails are skipped (and logged).
// SMTP settings come from admin (Settings -> Payments & email) or .env.
const nodemailer = require('nodemailer');
const config = require('../config');
const integrations = require('./integrations');
const { getSettings } = require('./settings');
const { money, escapeHtml } = require('./util');

function smtpOptions(c) {
  const port = Number(c.smtp_port) || 587;
  return {
    host: c.smtp_host,
    port,
    secure: port === 465,
    auth: c.smtp_user ? { user: c.smtp_user, pass: c.smtp_pass } : undefined,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
  };
}

// The transport is rebuilt whenever the SMTP settings change.
let transport = null;
let transportSig = '';
function getTransport() {
  const c = integrations.current();
  if (!c.smtp_host) return null;
  const sig = [c.smtp_host, c.smtp_port, c.smtp_user, c.smtp_pass].join('\n');
  if (sig !== transportSig) {
    transport = nodemailer.createTransport(smtpOptions(c));
    transportSig = sig;
  }
  return transport;
}

// "From" address: the one set in admin, else "Store name <SMTP username or contact email>".
async function fromAddress(c = integrations.current()) {
  if (c.mail_from) return c.mail_from;
  const s = await getSettings();
  const addr = c.smtp_user && c.smtp_user.includes('@') ? c.smtp_user : s.contact_email;
  return `${String(s.store_name).replace(/["<>]/g, '')} <${addr}>`;
}

async function send(to, subject, html) {
  const t = getTransport();
  if (!t || !to) {
    console.log(`[mail skipped] ${subject} -> ${to || '(none)'}`);
    return;
  }
  await t.sendMail({ from: await fromAddress(), to, subject, html });
}

/** Connects with the given settings and sends a test message. Throws on failure. */
async function sendTest(values, to) {
  const t = nodemailer.createTransport(smtpOptions(values));
  await t.verify();
  const s = await getSettings();
  await t.sendMail({
    from: await fromAddress(values),
    to,
    subject: `Test email from ${s.store_name}`,
    html: `<div style="font-family:Arial,sans-serif;color:#1d2433"><p>This is a test email from your store's admin panel.</p><p>If you can read this, order emails are working.</p></div>`,
  });
}

function orderHtml(order, items) {
  const rows = items
    .map((i) => `<tr><td style="padding:6px 0">${escapeHtml(i.product_name)}<br><small style="color:#666">${escapeHtml(i.variant_label)} × ${i.quantity}</small></td><td align="right">${money(i.line_total_pence)}</td></tr>`)
    .join('');
  return `<div style="font-family:Arial,sans-serif;max-width:560px;color:#1d2433">
    <h2 style="color:#0b2559">Thanks for your order, ${escapeHtml(order.first_name)}</h2>
    <p>We've received your payment for order <strong>${order.order_number}</strong> and we're getting it ready.</p>
    <table width="100%" style="border-collapse:collapse">${rows}
      <tr><td style="padding-top:10px">Delivery</td><td align="right">${money(order.shipping_pence)}</td></tr>
      <tr><td><strong>Total</strong></td><td align="right"><strong>${money(order.total_pence)}</strong></td></tr></table>
    <p>Delivering to:<br>${escapeHtml(order.first_name)} ${escapeHtml(order.last_name)}<br>${escapeHtml(order.address1)}<br>
      ${order.address2 ? escapeHtml(order.address2) + '<br>' : ''}${escapeHtml(order.city)}<br>${escapeHtml(order.postcode)}</p>
    <p><a href="${config.siteUrl}/order/${order.order_number}?key=${order.access_key}">View your order</a></p>
  </div>`;
}

async function sendOrderConfirmation(order) {
  const db = require('../db');
  const { store_name: store } = await getSettings();
  const items = await db.many('SELECT * FROM order_items WHERE order_id = $1 ORDER BY id', [order.id]);
  const html = orderHtml(order, items);
  await send(order.email, `Your ${store} order ${order.order_number}`, html);
  const notify = integrations.current().admin_notify_email;
  if (notify) await send(notify, `New order ${order.order_number} – ${money(order.total_pence)}`, html);
}

async function sendDispatchNotice(order) {
  const { store_name: store } = await getSettings();
  const tracking = order.tracking_number
    ? `<p>${escapeHtml(order.carrier || 'Tracking')} number: <strong>${escapeHtml(order.tracking_number)}</strong></p>`
    : '';
  await send(order.email, `Your ${store} order ${order.order_number} is on its way`,
    `<div style="font-family:Arial,sans-serif;max-width:560px;color:#1d2433"><h2 style="color:#0b2559">Good news, ${escapeHtml(order.first_name)}</h2>
     <p>Your order <strong>${order.order_number}</strong> has been dispatched.</p>${tracking}
     <p><a href="${config.siteUrl}/order/${order.order_number}?key=${order.access_key}">View your order</a></p></div>`);
}

module.exports = { send, sendTest, sendOrderConfirmation, sendDispatchNotice, enabled: () => !!integrations.current().smtp_host };
