// Optional email. If SMTP isn't configured, emails are skipped (and logged).
const nodemailer = require('nodemailer');
const config = require('../config');
const { money, escapeHtml } = require('./util');

let transport = null;
if (config.smtp.host) {
  transport = nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.port === 465,
    auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
  });
}

async function send(to, subject, html) {
  if (!transport || !to) {
    console.log(`[mail skipped] ${subject} -> ${to || '(none)'}`);
    return;
  }
  await transport.sendMail({ from: config.smtp.from, to, subject, html });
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
  const items = await db.many('SELECT * FROM order_items WHERE order_id = $1 ORDER BY id', [order.id]);
  const html = orderHtml(order, items);
  await send(order.email, `Your Jaybee Shop order ${order.order_number}`, html);
  if (config.adminNotifyEmail) await send(config.adminNotifyEmail, `New order ${order.order_number} – ${money(order.total_pence)}`, html);
}

async function sendDispatchNotice(order) {
  const tracking = order.tracking_number
    ? `<p>${escapeHtml(order.carrier || 'Tracking')} number: <strong>${escapeHtml(order.tracking_number)}</strong></p>`
    : '';
  await send(order.email, `Your Jaybee Shop order ${order.order_number} is on its way`,
    `<div style="font-family:Arial,sans-serif;max-width:560px;color:#1d2433"><h2 style="color:#0b2559">Good news, ${escapeHtml(order.first_name)}</h2>
     <p>Your order <strong>${order.order_number}</strong> has been dispatched.</p>${tracking}
     <p><a href="${config.siteUrl}/order/${order.order_number}?key=${order.access_key}">View your order</a></p></div>`);
}

module.exports = { send, sendOrderConfirmation, sendDispatchNotice, enabled: () => !!transport };
