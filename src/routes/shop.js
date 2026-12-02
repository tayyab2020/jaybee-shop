const express = require('express');
const rateLimit = require('express-rate-limit');
const db = require('../db');
const catalog = require('../lib/catalog');
const orders = require('../lib/orders');
const { placeholderSvg } = require('../lib/placeholder');
const { safeEqual } = require('../lib/util');
const config = require('../config');

const router = express.Router();
const PAGE_SIZE = 24;
const SIZE_RANK = ['single', 'small double', 'small double (4ft)', 'double', 'king', 'super king', 's-m', 'l-xl', 'xxl'];

const SORTS = {
  featured: 'p.is_featured DESC, p.sort_order, p.id',
  'price-asc': 'agg.min_price ASC, p.id',
  'price-desc': 'agg.min_price DESC, p.id',
  newest: 'p.created_at DESC, p.id DESC',
  name: 'p.name ASC',
};

router.get('/', async (req, res, next) => {
  try {
    const featured = await catalog.productCards({ where: 'p.is_featured', limit: 8, orderBy: 'p.sort_order, p.id' });
    const newest = await catalog.productCards({ limit: 4, orderBy: 'p.created_at DESC, p.id DESC' });
    // One representative product per top-level category for the category tiles.
    const tiles = [];
    for (const cat of res.locals.nav) {
      const ids = [cat.id, ...cat.children.map((c) => c.id)];
      const [first] = await catalog.productCards({ where: 'p.category_id = ANY($1::int[])', params: [ids], limit: 1, orderBy: 'p.is_featured DESC, p.sort_order' });
      tiles.push({ ...cat, image: cat.image_url || (first && first.image) });
    }
    const pickImage = async (catSlug) => (await db.one(
      `SELECT pi.url FROM product_images pi JOIN products p ON p.id = pi.product_id JOIN categories c ON c.id = p.category_id
        WHERE p.is_active AND c.slug = $1 ORDER BY p.is_featured DESC, p.sort_order, pi.sort_order LIMIT 1`, [catSlug]) || {}).url || null;
    const heroImage = await pickImage('duvet-covers');
    const spotlightImage = await pickImage('mattress-toppers');
    res.render('home', { title: '', featured, newest, tiles, heroImage, spotlightImage, metaDescription: 'Fitted sheets, duvet covers, duvets, mattress toppers and protectors in every UK size. Quality bedding at sensible prices, dispatched from the UK.' });
  } catch (e) {
    next(e);
  }
});

function asList(v) {
  if (v == null || v === '') return [];
  return (Array.isArray(v) ? v : [v]).map(String).filter(Boolean).slice(0, 30);
}

async function facetValues(productWhere, params, nameRegex) {
  const rows = await db.many(
    `SELECT DISTINCT ON (val) val, ord FROM (
       SELECT CASE WHEN p.option_names->>0 ~* $${params.length + 1} THEN v.option1
                   WHEN p.option_names->>1 ~* $${params.length + 1} THEN v.option2
                   WHEN p.option_names->>2 ~* $${params.length + 1} THEN v.option3 END AS val,
              v.sort_order AS ord
         FROM variants v JOIN products p ON p.id = v.product_id
        WHERE p.is_active AND v.is_active AND (${productWhere})) x
      WHERE val IS NOT NULL ORDER BY val, ord`,
    [...params, nameRegex]
  );
  const rank = (v) => {
    const i = SIZE_RANK.indexOf(String(v).toLowerCase());
    return i === -1 ? 100 : i;
  };
  return rows.sort((a, b) => rank(a.val) - rank(b.val) || a.ord - b.ord).map((r) => r.val);
}

async function listing(req, res, { baseWhere, baseParams, view }) {
  const sizes = asList(req.query.size);
  const colours = asList(req.query.colour);
  const sort = SORTS[req.query.sort] ? req.query.sort : 'featured';
  const page = Math.max(1, Math.min(100, parseInt(req.query.page, 10) || 1));

  const params = [...baseParams];
  let where = baseWhere;
  const optionMatch = (idx) => `EXISTS (SELECT 1 FROM variants fv WHERE fv.product_id = p.id AND fv.is_active
      AND (fv.option1 = ANY($${idx}::text[]) OR fv.option2 = ANY($${idx}::text[]) OR fv.option3 = ANY($${idx}::text[])))`;
  if (sizes.length) {
    params.push(sizes);
    where += ` AND ${optionMatch(params.length)}`;
  }
  if (colours.length) {
    params.push(colours);
    where += ` AND ${optionMatch(params.length)}`;
  }

  const [{ n: total }] = await db.many(
    `SELECT count(*)::int AS n FROM products p WHERE p.is_active AND (${where})
       AND EXISTS (SELECT 1 FROM variants v WHERE v.product_id = p.id AND v.is_active)`,
    params
  );
  const products = await catalog.productCards({ where, params, orderBy: SORTS[sort], limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE });
  const facets = {
    sizes: await facetValues(baseWhere, baseParams, 'size'),
    colours: await facetValues(baseWhere, baseParams, 'colou?r'),
  };
  return { products, total, page, pages: Math.ceil(total / PAGE_SIZE), sort, selected: { sizes, colours }, facets, view };
}

router.get('/c/:slug', async (req, res, next) => {
  try {
    const found = await catalog.categoryBySlug(req.params.slug);
    if (!found) return next();
    const { category, parent } = found;
    const ids = [category.id, ...category.children.map((c) => c.id)];
    const data = await listing(req, res, { baseWhere: 'p.category_id = ANY($1::int[])', baseParams: [ids] });
    res.render('category', {
      ...data,
      category,
      parent,
      title: category.name,
      metaDescription: category.description,
      canonical: `${config.siteUrl}/c/${category.slug}`,
    });
  } catch (e) {
    next(e);
  }
});

router.get('/shop', async (req, res, next) => {
  try {
    const data = await listing(req, res, { baseWhere: 'TRUE', baseParams: [] });
    res.render('category', { ...data, category: { name: 'All products', slug: null, description: 'Everything we sell, in one place.', children: res.locals.nav }, parent: null, title: 'Shop all' });
  } catch (e) {
    next(e);
  }
});

router.get('/search', async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim().slice(0, 80);
    let data = { products: [], total: 0, page: 1, pages: 0, sort: 'featured', selected: { sizes: [], colours: [] }, facets: { sizes: [], colours: [] } };
    if (q) {
      const terms = q.split(/\s+/).filter(Boolean).slice(0, 6).map((t) => `%${t.replace(/[%_\\]/g, '\\$&')}%`);
      const conds = terms.map((_, i) => `(p.name ILIKE $${i + 1} OR p.subtitle ILIKE $${i + 1} OR p.description ILIKE $${i + 1}
        OR EXISTS (SELECT 1 FROM categories sc WHERE sc.id = p.category_id AND sc.name ILIKE $${i + 1}))`);
      data = await listing(req, res, { baseWhere: conds.join(' AND '), baseParams: terms });
    }
    res.render('search', { ...data, q, title: q ? `Search: ${q}` : 'Search' });
  } catch (e) {
    next(e);
  }
});

router.get('/p/:slug', async (req, res, next) => {
  try {
    const product = await catalog.productBySlug(req.params.slug);
    if (!product) return next();
    const related = await catalog.productCards({ where: 'p.category_id = $1 AND p.id <> $2', params: [product.category_id, product.id], limit: 4 });
    let parentCategory = null;
    if (product.category_parent_id) {
      parentCategory = await db.one('SELECT name, slug FROM categories WHERE id = $1', [product.category_parent_id]);
    }
    const ogImage = product.images[0] ? config.siteUrl + product.images[0].url : null;
    res.render('product', {
      product,
      related,
      parentCategory,
      title: product.meta_title || product.name,
      metaDescription: product.meta_description || `${product.subtitle}. ${product.description}`.slice(0, 160),
      canonical: `${config.siteUrl}/p/${product.slug}`,
      ogImage,
    });
  } catch (e) {
    next(e);
  }
});

// Generic product illustrations, cached hard because they're deterministic.
router.get('/ph/:kind/:colour.svg', (req, res) => {
  res.type('image/svg+xml').set('Cache-Control', 'public, max-age=2592000, immutable');
  res.send(placeholderSvg(req.params.kind, req.params.colour));
});

// ---------- Information pages ----------
const PAGES = {
  about: 'About us',
  delivery: 'Delivery information',
  returns: 'Returns & refunds',
  'size-guide': 'Bed size guide',
  privacy: 'Privacy policy',
  terms: 'Terms & conditions',
  faq: 'Frequently asked questions',
};
router.get('/:page(about|delivery|returns|size-guide|privacy|terms|faq)', (req, res) => {
  res.render(`pages/${req.params.page}`, { title: PAGES[req.params.page] });
});

const contactLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 8, standardHeaders: true, legacyHeaders: false });

router.get('/contact', (req, res) => res.render('pages/contact', { title: 'Contact us', form: {}, errors: {} }));
router.post('/contact', contactLimiter, async (req, res, next) => {
  try {
    const form = {
      name: String(req.body.name || '').trim().slice(0, 120),
      email: String(req.body.email || '').trim().slice(0, 200),
      order_number: String(req.body.order_number || '').trim().slice(0, 20),
      message: String(req.body.message || '').trim().slice(0, 5000),
    };
    const errors = {};
    if (!form.name) errors.name = 'Please tell us your name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) errors.email = 'Please enter a valid email address.';
    if (form.message.length < 5) errors.message = 'Please write a short message.';
    if (req.body.website) return res.redirect('/contact?sent=1'); // honeypot
    if (Object.keys(errors).length) return res.status(422).render('pages/contact', { title: 'Contact us', form, errors });
    await db.query('INSERT INTO contact_messages (name, email, order_number, message) VALUES ($1,$2,$3,$4)', [form.name, form.email, form.order_number, form.message]);
    res.redirect('/contact?sent=1');
  } catch (e) {
    next(e);
  }
});

// ---------- Order status ----------
router.get('/track', (req, res) => res.render('track', { title: 'Track your order', error: null, form: {} }));
router.post('/track', contactLimiter, async (req, res, next) => {
  try {
    const number = String(req.body.order_number || '').trim().toUpperCase();
    const email = String(req.body.email || '').trim().toLowerCase();
    const order = await db.one('SELECT order_number, access_key FROM orders WHERE order_number = $1 AND lower(email) = $2', [number, email]);
    if (!order) return res.status(404).render('track', { title: 'Track your order', error: "We couldn't find an order with those details. Check the order number in your confirmation email.", form: { order_number: number, email } });
    res.redirect(`/order/${order.order_number}?key=${order.access_key}`);
  } catch (e) {
    next(e);
  }
});

router.get('/order/:number', async (req, res, next) => {
  try {
    const order = await orders.getOrder('number', String(req.params.number).toUpperCase());
    if (!order || !safeEqual(String(req.query.key || ''), order.access_key)) return next();
    res.set('Cache-Control', 'no-store');
    res.render('order', { order, title: `Order ${order.order_number}`, statusLabel: orders.STATUS_LABELS[order.status], justPlaced: req.query.placed === '1' });
  } catch (e) {
    next(e);
  }
});

// ---------- SEO ----------
router.get('/robots.txt', (req, res) => {
  res.type('text/plain').send(`User-agent: *\nDisallow: /admin\nDisallow: /cart\nDisallow: /checkout\nDisallow: /order/\nSitemap: ${config.siteUrl}/sitemap.xml\n`);
});

router.get('/sitemap.xml', async (req, res, next) => {
  try {
    const cats = await db.many('SELECT slug FROM categories WHERE is_active');
    const prods = await db.many('SELECT slug, updated_at FROM products WHERE is_active');
    const urls = ['/', '/shop', ...Object.keys(PAGES).map((p) => `/${p}`), '/contact', ...cats.map((c) => `/c/${c.slug}`)];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
      .map((u) => `<url><loc>${config.siteUrl}${u}</loc></url>`)
      .concat(prods.map((p) => `<url><loc>${config.siteUrl}/p/${p.slug}</loc><lastmod>${new Date(p.updated_at).toISOString().slice(0, 10)}</lastmod></url>`))
      .join('\n')}\n</urlset>`;
    res.type('application/xml').send(xml);
  } catch (e) {
    next(e);
  }
});

module.exports = router;
