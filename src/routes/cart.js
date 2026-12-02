const express = require('express');
const db = require('../db');
const cart = require('../lib/cart');
const { getSettings, shippingOptions } = require('../lib/settings');
const { money } = require('../lib/util');

const router = express.Router();

const wantsJson = (req) => req.xhr || (req.get('accept') || '').includes('application/json');

async function summary(req) {
  const basket = await cart.load(req);
  const settings = await getSettings();
  const threshold = settings.free_shipping_threshold_pence;
  return {
    basket,
    freeShippingRemaining: threshold > 0 ? Math.max(0, threshold - basket.subtotal) : null,
    threshold,
    shipping: shippingOptions(settings, basket.subtotal)[0],
  };
}

router.get('/', async (req, res, next) => {
  try {
    const data = await summary(req);
    res.set('Cache-Control', 'no-store');
    res.render('cart', { ...data, title: 'Your basket', cartCount: data.basket.count });
  } catch (e) {
    next(e);
  }
});

router.get('/data', async (req, res, next) => {
  try {
    const { basket, freeShippingRemaining } = await summary(req);
    res.set('Cache-Control', 'no-store').json({
      count: basket.count,
      subtotal: money(basket.subtotal),
      freeShippingRemaining: freeShippingRemaining == null ? null : money(freeShippingRemaining),
      lines: basket.lines.map((l) => ({ id: l.variant.id, name: l.variant.product_name, label: l.label, qty: l.qty, total: money(l.lineTotal), url: `/p/${l.variant.product_slug}` })),
    });
  } catch (e) {
    next(e);
  }
});

router.post('/add', async (req, res, next) => {
  try {
    const variantId = parseInt(req.body.variant_id, 10);
    const qty = Math.max(1, Math.min(cart.MAX_QTY, parseInt(req.body.qty, 10) || 1));
    const v = variantId
      ? await db.one(
        `SELECT v.id, v.stock, p.name FROM variants v JOIN products p ON p.id = v.product_id
          WHERE v.id = $1 AND v.is_active AND p.is_active`, [variantId])
      : null;
    let error = null;
    if (!v) error = 'Please choose an option before adding to your basket.';
    else if (v.stock <= 0) error = 'Sorry, that option is out of stock.';
    else {
      const inCart = (req.session.cart || []).find((l) => l.v === v.id);
      const already = inCart ? inCart.q : 0;
      if (already + qty > v.stock) error = `Sorry, we only have ${v.stock} of these in stock.`;
    }
    if (error) {
      if (wantsJson(req)) return res.status(422).json({ error });
      req.session.flash = { type: 'error', message: error };
      return res.redirect(req.get('referer') || '/cart');
    }
    cart.add(req, v.id, qty);
    if (wantsJson(req)) return res.json({ ok: true, count: cart.count(req), message: `${v.name} added to your basket` });
    res.redirect('/cart');
  } catch (e) {
    next(e);
  }
});

router.post('/update', (req, res) => {
  const variantId = parseInt(req.body.variant_id, 10);
  const qty = parseInt(req.body.qty, 10);
  if (variantId && !Number.isNaN(qty)) cart.setQty(req, variantId, qty);
  if (wantsJson(req)) return res.json({ ok: true, count: cart.count(req) });
  res.redirect('/cart');
});

router.post('/remove', (req, res) => {
  const variantId = parseInt(req.body.variant_id, 10);
  if (variantId) cart.setQty(req, variantId, 0);
  if (wantsJson(req)) return res.json({ ok: true, count: cart.count(req) });
  res.redirect('/cart');
});

module.exports = router;
