const db = require('../db');
const { randomToken } = require('./util');
const mailer = require('./mailer');

const STATUSES = ['pending', 'processing', 'dispatched', 'delivered', 'cancelled', 'refunded'];
const STATUS_LABELS = {
  pending: 'Awaiting payment',
  processing: 'Processing',
  dispatched: 'Dispatched',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
};

async function generateOrderNumber(client) {
  for (let i = 0; i < 10; i++) {
    const n = 'JB' + Math.floor(100000 + Math.random() * 900000);
    const { rows } = await client.query('SELECT 1 FROM orders WHERE order_number = $1', [n]);
    if (!rows.length) return n;
  }
  throw new Error('Could not generate order number');
}

async function addEvent(client, orderId, message, adminId = null) {
  await client.query('INSERT INTO order_events (order_id, message, admin_id) VALUES ($1, $2, $3)', [orderId, message, adminId]);
}

/** Changes stock for one variant and logs it. Uses the given client so it can join a transaction. */
async function adjustStock(client, variantId, change, reason, { orderId = null, adminId = null } = {}) {
  const { rows } = await client.query(
    'UPDATE variants SET stock = stock + $2, updated_at = now() WHERE id = $1 RETURNING stock',
    [variantId, change]
  );
  if (!rows.length) return null;
  await client.query(
    'INSERT INTO stock_movements (variant_id, change, stock_after, reason, order_id, admin_id) VALUES ($1,$2,$3,$4,$5,$6)',
    [variantId, change, rows[0].stock, reason, orderId, adminId]
  );
  return rows[0].stock;
}

/** Creates a pending order from a loaded basket. */
async function createOrder({ customer, basket, shipping, paymentMethod }) {
  return db.tx(async (client) => {
    const number = await generateOrderNumber(client);
    const total = basket.subtotal + shipping.pence;
    const { rows } = await client.query(
      `INSERT INTO orders (order_number, access_key, payment_method, email, phone, first_name, last_name, address1, address2,
         city, county, postcode, shipping_method, shipping_label, subtotal_pence, shipping_pence, total_pence, customer_note)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING *`,
      [number, randomToken(18), paymentMethod, customer.email, customer.phone, customer.first_name, customer.last_name,
        customer.address1, customer.address2, customer.city, customer.county, customer.postcode,
        shipping.id, shipping.label, basket.subtotal, shipping.pence, total, customer.note]
    );
    const order = rows[0];
    for (const l of basket.lines) {
      await client.query(
        `INSERT INTO order_items (order_id, product_id, variant_id, product_name, variant_label, sku, unit_price_pence, quantity, line_total_pence)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [order.id, l.variant.product_id, l.variant.id, l.variant.product_name, l.label, l.variant.sku, l.variant.price_pence, l.qty, l.lineTotal]
      );
    }
    await addEvent(client, order.id, `Order placed, awaiting ${paymentMethod} payment`);
    return order;
  });
}

/**
 * Marks an order paid and deducts stock. Idempotent: calling it twice (e.g. webhook + return page) is safe.
 * Returns the order, or null if not found.
 */
async function markPaid(orderId, { method, reference, amountPence }) {
  const result = await db.tx(async (client) => {
    const { rows } = await client.query('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [orderId]);
    const order = rows[0];
    if (!order) return null;
    if (order.payment_status === 'paid') return { order, newlyPaid: false };
    if (amountPence != null && amountPence !== order.total_pence) {
      await addEvent(client, order.id, `Payment amount mismatch: received ${amountPence}p, expected ${order.total_pence}p (ref ${reference}). Check before dispatch.`);
    }
    const items = (await client.query('SELECT * FROM order_items WHERE order_id = $1', [order.id])).rows;
    for (const it of items) {
      if (it.variant_id) await adjustStock(client, it.variant_id, -it.quantity, `Order ${order.order_number}`, { orderId: order.id });
    }
    const upd = await client.query(
      `UPDATE orders SET payment_status = 'paid', status = CASE WHEN status = 'pending' THEN 'processing' ELSE status END,
         payment_method = $2, payment_ref = $3, paid_at = now(), stock_deducted = TRUE, updated_at = now()
       WHERE id = $1 RETURNING *`,
      [order.id, method, reference]
    );
    await addEvent(client, order.id, `Payment received via ${method} (ref ${reference})`);
    return { order: upd.rows[0], newlyPaid: true };
  });
  if (result && result.newlyPaid) {
    mailer.sendOrderConfirmation(result.order).catch((e) => console.error('Order email failed', e.message));
  }
  return result ? result.order : null;
}

/** Admin status change. Cancelling or refunding a paid order returns its stock (once). */
async function updateStatus(orderId, status, adminId, { restock = true } = {}) {
  if (!STATUSES.includes(status)) throw new Error('Invalid status');
  return db.tx(async (client) => {
    const { rows } = await client.query('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [orderId]);
    const order = rows[0];
    if (!order || order.status === status) return order;
    let stockDeducted = order.stock_deducted;
    if (['cancelled', 'refunded'].includes(status) && order.stock_deducted && restock) {
      const items = (await client.query('SELECT * FROM order_items WHERE order_id = $1', [order.id])).rows;
      for (const it of items) {
        if (it.variant_id) await adjustStock(client, it.variant_id, it.quantity, `Order ${order.order_number} ${status}`, { orderId: order.id, adminId });
      }
      stockDeducted = false;
      await addEvent(client, order.id, 'Stock returned to inventory', adminId);
    }
    const paymentStatus = status === 'refunded' ? 'refunded' : order.payment_status;
    const upd = await client.query(
      `UPDATE orders SET status = $2, payment_status = $3, stock_deducted = $4, updated_at = now(),
         dispatched_at = CASE WHEN $2 = 'dispatched' AND dispatched_at IS NULL THEN now() ELSE dispatched_at END
       WHERE id = $1 RETURNING *`,
      [order.id, status, paymentStatus, stockDeducted]
    );
    await addEvent(client, order.id, `Status changed from ${STATUS_LABELS[order.status]} to ${STATUS_LABELS[status]}`, adminId);
    return upd.rows[0];
  });
}

async function getOrder(where, value) {
  const col = where === 'number' ? 'order_number' : 'id';
  const order = await db.one(`SELECT * FROM orders WHERE ${col} = $1`, [value]);
  if (!order) return null;
  order.items = await db.many('SELECT * FROM order_items WHERE order_id = $1 ORDER BY id', [order.id]);
  return order;
}

module.exports = { STATUSES, STATUS_LABELS, createOrder, markPaid, updateStatus, adjustStock, addEvent, getOrder };
