// Session basket: req.session.cart = [{ v: variantId, q: qty }]. Prices always come from the database.
const db = require('../db');
const { variantLabel } = require('./util');

const MAX_QTY = 50;

function getRaw(req) {
  if (!Array.isArray(req.session.cart)) req.session.cart = [];
  return req.session.cart;
}

function add(req, variantId, qty) {
  const cart = getRaw(req);
  const line = cart.find((l) => l.v === variantId);
  if (line) line.q = Math.min(MAX_QTY, line.q + qty);
  else cart.push({ v: variantId, q: Math.min(MAX_QTY, qty) });
}

function setQty(req, variantId, qty) {
  const cart = getRaw(req);
  const i = cart.findIndex((l) => l.v === variantId);
  if (i === -1) return;
  if (qty <= 0) cart.splice(i, 1);
  else cart[i].q = Math.min(MAX_QTY, qty);
}

function clear(req) {
  req.session.cart = [];
}

function count(req) {
  return getRaw(req).reduce((n, l) => n + l.q, 0);
}

/** Loads basket lines with current product data. Drops lines whose product/variant no longer exists. */
async function load(req) {
  const raw = getRaw(req);
  if (!raw.length) return { lines: [], subtotal: 0, count: 0, problems: [] };
  const ids = raw.map((l) => l.v);
  const rows = await db.many(
    `SELECT v.*, p.name AS product_name, p.slug AS product_slug, p.option_names, p.placeholder_kind, p.is_active AS product_active,
            (SELECT thumb_url FROM product_images pi WHERE pi.product_id = p.id
              AND (pi.colour IS NULL OR pi.colour = ANY(ARRAY[v.option1, v.option2, v.option3]))
              ORDER BY (pi.colour IS NULL), pi.sort_order LIMIT 1) AS image
       FROM variants v JOIN products p ON p.id = v.product_id
      WHERE v.id = ANY($1::int[])`,
    [ids]
  );
  const byId = new Map(rows.map((r) => [r.id, r]));
  const lines = [];
  const problems = [];
  for (const l of raw) {
    const v = byId.get(l.v);
    if (!v || !v.is_active || !v.product_active) {
      problems.push('An item in your basket is no longer available and has been removed.');
      continue;
    }
    let qty = l.q;
    if (v.stock <= 0) {
      problems.push(`${v.product_name} (${variantLabel(v.option_names, v)}) is out of stock and has been removed.`);
      continue;
    }
    if (qty > v.stock) {
      problems.push(`Only ${v.stock} of ${v.product_name} (${variantLabel(v.option_names, v)}) left, so we've updated the quantity.`);
      qty = v.stock;
    }
    lines.push({ variant: v, qty, label: variantLabel(v.option_names, v), lineTotal: v.price_pence * qty });
  }
  // Write back any corrections.
  req.session.cart = lines.map((l) => ({ v: l.variant.id, q: l.qty }));
  const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0);
  return { lines, subtotal, count: lines.reduce((n, l) => n + l.qty, 0), problems };
}

module.exports = { add, setQty, clear, count, load, MAX_QTY };
