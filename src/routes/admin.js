const express = require('express');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const db = require('../db');
const csrf = require('../lib/csrf');
const orders = require('../lib/orders');
const catalog = require('../lib/catalog');
const mailer = require('../lib/mailer');
const payments = require('../lib/payments');
const integrations = require('../lib/integrations');
const config = require('../config');
const { upload, saveImage, saveBrandImage, deleteImage } = require('../lib/uploads');
const { getSettings, saveSettings, DEFAULTS } = require('../lib/settings');
const { toPence, slugify, variantLabel } = require('../lib/util');
const { KINDS } = require('../lib/placeholder');

const router = express.Router();
const PAGE = 30;

router.use((req, res, next) => {
  res.locals.layout = 'layouts/admin';
  res.set('Cache-Control', 'no-store');
  res.set('X-Robots-Tag', 'noindex');
  next();
});

const flash = (req, type, message) => (req.session.flash = { type, message });
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const str = (v, max = 500) => String(v ?? '').trim().slice(0, max);
const bool = (v) => [].concat(v ?? []).includes('1');
const int = (v, def = 0) => {
  const n = parseInt(v, 10);
  return Number.isNaN(n) ? def : n;
};

// ---------- Auth ----------
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false, skipSuccessfulRequests: true });

router.get('/login', (req, res) => {
  if (req.session.adminId) return res.redirect('/admin');
  res.render('admin/login', { title: 'Sign in', layout: 'layouts/admin-bare', error: null, email: '' });
});

router.post('/login', loginLimiter, wrap(async (req, res) => {
  const email = str(req.body.email, 200).toLowerCase();
  const admin = await db.one('SELECT * FROM admins WHERE email = $1', [email]);
  const ok = admin && (await bcrypt.compare(String(req.body.password || ''), admin.password_hash));
  if (!ok) {
    return res.status(401).render('admin/login', { title: 'Sign in', layout: 'layouts/admin-bare', error: 'Incorrect email or password.', email });
  }
  const cartBackup = req.session.cart;
  req.session.regenerate((err) => {
    if (err) return res.status(500).send('Could not sign in, please try again.');
    req.session.adminId = admin.id;
    req.session.cart = cartBackup;
    db.query('UPDATE admins SET last_login_at = now() WHERE id = $1', [admin.id]).catch(() => {});
    const to = typeof req.query.next === 'string' && req.query.next.startsWith('/admin') ? req.query.next : '/admin';
    req.session.save(() => res.redirect(to));
  });
}));

router.post('/logout', (req, res) => {
  delete req.session.adminId;
  res.redirect('/admin/login');
});

router.use(wrap(async (req, res, next) => {
  if (!req.session.adminId) return res.redirect(`/admin/login?next=${encodeURIComponent(req.originalUrl)}`);
  const admin = await db.one('SELECT id, email, name FROM admins WHERE id = $1', [req.session.adminId]);
  if (!admin) {
    delete req.session.adminId;
    return res.redirect('/admin/login');
  }
  res.locals.admin = admin;
  res.locals.adminPath = req.path;
  res.locals.counts = await db.one(
    `SELECT (SELECT count(*) FROM orders WHERE status = 'processing')::int AS to_dispatch,
            (SELECT count(*) FROM contact_messages WHERE NOT is_read)::int AS unread,
            (SELECT count(*) FROM variants v JOIN products p ON p.id = v.product_id WHERE v.is_active AND p.is_active AND v.stock <= v.low_stock_threshold)::int AS low_stock`
  );
  res.locals.statusLabels = orders.STATUS_LABELS;
  next();
}));

// ---------- Dashboard ----------
router.get('/', wrap(async (req, res) => {
  const stats = await db.one(
    `SELECT
       coalesce(sum(total_pence) FILTER (WHERE paid_at >= date_trunc('day', now() AT TIME ZONE 'Europe/London') AT TIME ZONE 'Europe/London'), 0)::int AS today_revenue,
       count(*) FILTER (WHERE paid_at >= date_trunc('day', now() AT TIME ZONE 'Europe/London') AT TIME ZONE 'Europe/London')::int AS today_orders,
       coalesce(sum(total_pence) FILTER (WHERE paid_at >= now() - interval '30 days'), 0)::int AS month_revenue,
       count(*) FILTER (WHERE paid_at >= now() - interval '30 days')::int AS month_orders
     FROM orders WHERE payment_status = 'paid'`
  );
  const recent = await db.many('SELECT * FROM orders ORDER BY created_at DESC LIMIT 8');
  const lowStock = await db.many(
    `SELECT v.id, v.sku, v.option1, v.option2, v.option3, v.stock, v.low_stock_threshold, p.name, p.id AS product_id, p.option_names
       FROM variants v JOIN products p ON p.id = v.product_id
      WHERE v.is_active AND p.is_active AND v.stock <= v.low_stock_threshold ORDER BY v.stock, p.name LIMIT 10`
  );
  const daily = await db.many(
    `SELECT to_char(d, 'YYYY-MM-DD') AS day, coalesce(sum(o.total_pence), 0)::int AS revenue
       FROM generate_series((now() AT TIME ZONE 'Europe/London')::date - 13, (now() AT TIME ZONE 'Europe/London')::date, '1 day') d
       LEFT JOIN orders o ON o.payment_status = 'paid' AND (o.paid_at AT TIME ZONE 'Europe/London')::date = d
      GROUP BY d ORDER BY d`
  );
  const setup = {
    stripe: payments.stripeEnabled(),
    paypal: payments.paypalEnabled(),
    email: mailer.enabled(),
    images: (await db.one('SELECT count(*)::int AS n FROM product_images')).n,
    testPayments: payments.testPaymentEnabled(),
  };
  res.render('admin/dashboard', { title: 'Dashboard', stats, recent, lowStock, daily, setup, variantLabel });
}));

// ---------- Orders ----------
router.get('/orders', wrap(async (req, res) => {
  const status = orders.STATUSES.includes(req.query.status) ? req.query.status : '';
  const q = str(req.query.q, 100);
  const page = Math.max(1, int(req.query.page, 1));
  const params = [];
  const conds = [];
  if (status) {
    params.push(status);
    conds.push(`status = $${params.length}`);
  }
  if (q) {
    params.push(`%${q}%`);
    conds.push(`(order_number ILIKE $${params.length} OR email ILIKE $${params.length} OR (first_name || ' ' || last_name) ILIKE $${params.length} OR postcode ILIKE $${params.length})`);
  }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  const { n } = await db.one(`SELECT count(*)::int AS n FROM orders ${where}`, params);
  const list = await db.many(
    `SELECT o.*, (SELECT sum(quantity) FROM order_items WHERE order_id = o.id)::int AS item_count
       FROM orders o ${where} ORDER BY created_at DESC LIMIT ${PAGE} OFFSET ${(page - 1) * PAGE}`,
    params
  );
  const tabs = await db.many('SELECT status, count(*)::int AS n FROM orders GROUP BY status');
  res.render('admin/orders', { title: 'Orders', list, status, q, page, pages: Math.ceil(n / PAGE), total: n, tabs: Object.fromEntries(tabs.map((t) => [t.status, t.n])), statuses: orders.STATUSES });
}));

router.get('/orders/:id', wrap(async (req, res, next) => {
  const order = await orders.getOrder('id', int(req.params.id));
  if (!order) return next();
  const events = await db.many('SELECT e.*, a.name AS admin_name FROM order_events e LEFT JOIN admins a ON a.id = e.admin_id WHERE order_id = $1 ORDER BY created_at DESC', [order.id]);
  res.render('admin/order', { title: `Order ${order.order_number}`, order, events, statuses: orders.STATUSES });
}));

router.get('/orders/:id/packing-slip', wrap(async (req, res, next) => {
  const order = await orders.getOrder('id', int(req.params.id));
  if (!order) return next();
  res.render('admin/packing-slip', { title: `Packing slip ${order.order_number}`, order, layout: false });
}));

router.post('/orders/:id/status', wrap(async (req, res) => {
  const id = int(req.params.id);
  const status = str(req.body.status, 20);
  const carrier = str(req.body.carrier, 60);
  const tracking = str(req.body.tracking_number, 80);
  const before = await db.one('SELECT * FROM orders WHERE id = $1', [id]);
  if (!before) return res.redirect('/admin/orders');
  if (carrier !== before.carrier || tracking !== before.tracking_number) {
    await db.query('UPDATE orders SET carrier = $2, tracking_number = $3, updated_at = now() WHERE id = $1', [id, carrier, tracking]);
    if (tracking) await db.tx((c) => orders.addEvent(c, id, `Tracking set: ${carrier} ${tracking}`.trim(), res.locals.admin.id));
  }
  if (status && status !== before.status) {
    if (status === 'dispatched' && before.payment_status !== 'paid') {
      flash(req, 'error', 'This order hasn’t been paid, so it can’t be marked as dispatched.');
      return res.redirect(`/admin/orders/${id}`);
    }
    const updated = await orders.updateStatus(id, status, res.locals.admin.id, { restock: [].concat(req.body.restock || '1').includes('1') });
    if (status === 'dispatched' && req.body.notify === '1') {
      mailer.sendDispatchNotice(updated).catch((e) => console.error('Dispatch email failed', e.message));
    }
  }
  flash(req, 'success', 'Order updated.');
  res.redirect(`/admin/orders/${id}`);
}));

router.post('/orders/:id/note', wrap(async (req, res) => {
  const id = int(req.params.id);
  await db.query('UPDATE orders SET admin_note = $2, updated_at = now() WHERE id = $1', [id, str(req.body.admin_note, 4000)]);
  flash(req, 'success', 'Note saved.');
  res.redirect(`/admin/orders/${id}`);
}));

router.post('/orders/:id/mark-paid', wrap(async (req, res) => {
  const id = int(req.params.id);
  const ref = str(req.body.reference, 100) || 'manual';
  const order = await orders.markPaid(id, { method: 'manual', reference: ref });
  if (order) await db.tx((c) => orders.addEvent(c, id, 'Marked as paid manually', res.locals.admin.id));
  flash(req, 'success', 'Order marked as paid and stock deducted.');
  res.redirect(`/admin/orders/${id}`);
}));

// ---------- Products ----------
router.get('/products', wrap(async (req, res) => {
  const q = str(req.query.q, 100);
  const cat = int(req.query.category, 0);
  const params = [];
  const conds = [];
  if (q) {
    params.push(`%${q}%`);
    conds.push(`(p.name ILIKE $${params.length} OR EXISTS (SELECT 1 FROM variants sv WHERE sv.product_id = p.id AND sv.sku ILIKE $${params.length}))`);
  }
  if (cat) {
    params.push(cat);
    conds.push(`(p.category_id = $${params.length} OR c.parent_id = $${params.length})`);
  }
  // Counts per status (ignoring the status filter itself) for the tabs.
  const baseWhere = conds.length ? 'WHERE ' + conds.join(' AND ') : '';
  const tabCounts = await db.one(
    `SELECT count(*)::int AS all, count(*) FILTER (WHERE p.is_active)::int AS live, count(*) FILTER (WHERE NOT p.is_active)::int AS hidden
       FROM products p LEFT JOIN categories c ON c.id = p.category_id ${baseWhere}`,
    params
  );
  const status = ['live', 'hidden'].includes(req.query.status) ? req.query.status : '';
  if (status) conds.push(status === 'live' ? 'p.is_active' : 'NOT p.is_active');
  const where = conds.length ? 'WHERE ' + conds.join(' AND ') : '';
  const perPage = 20;
  const total = status ? tabCounts[status] : tabCounts.all;
  const pages = Math.max(1, Math.ceil(total / perPage));
  const page = Math.min(pages, Math.max(1, int(req.query.page, 1)));
  const list = await db.many(
    `SELECT p.id, p.name, p.slug, p.is_active, p.is_featured, p.placeholder_kind, c.name AS category,
            count(v.id)::int AS variant_count, coalesce(sum(v.stock), 0)::int AS stock,
            min(v.price_pence) AS min_price, max(v.price_pence) AS max_price,
            count(v.id) FILTER (WHERE v.stock <= v.low_stock_threshold)::int AS low,
            (SELECT thumb_url FROM product_images WHERE product_id = p.id ORDER BY sort_order, id LIMIT 1) AS image
       FROM products p LEFT JOIN categories c ON c.id = p.category_id LEFT JOIN variants v ON v.product_id = p.id AND v.is_active
      ${where}
      GROUP BY p.id, c.name, c.sort_order ORDER BY p.is_active DESC, c.sort_order NULLS LAST, c.name, p.sort_order, p.id
      LIMIT ${perPage} OFFSET ${(page - 1) * perPage}`,
    params
  );
  const categories = await db.many('SELECT id, name, parent_id FROM categories ORDER BY sort_order, name');
  res.render('admin/products', { title: 'Products', list, q, cat, status, tabCounts, page, pages, total, perPage, categories, placeholderUrl: catalog.placeholderUrl });
}));

async function productFormData() {
  const categories = await db.many('SELECT id, name, parent_id FROM categories ORDER BY sort_order, name');
  return { categories, kinds: KINDS };
}

router.get('/products/new', wrap(async (req, res) => {
  const product = { id: null, name: '', slug: '', subtitle: '', description: '', features: [], whats_included: '', size_guide: [], care: '', option_names: ['Size', 'Colour'], placeholder_kind: 'folded', is_active: true, is_featured: false, meta_title: '', meta_description: '', category_id: null };
  res.render('admin/product-edit', { title: 'New product', product, variants: [], images: [], ...(await productFormData()) });
}));

router.get('/products/:id', wrap(async (req, res, next) => {
  const product = await db.one('SELECT * FROM products WHERE id = $1', [int(req.params.id)]);
  if (!product) return next();
  const variants = await db.many('SELECT * FROM variants WHERE product_id = $1 ORDER BY sort_order, id', [product.id]);
  const images = await db.many('SELECT * FROM product_images WHERE product_id = $1 ORDER BY sort_order, id', [product.id]);
  res.render('admin/product-edit', { title: product.name, product, variants, images, ...(await productFormData()) });
}));

function parseProductForm(body) {
  const optionNames = [body.option1_name, body.option2_name, body.option3_name].map((s) => str(s, 40)).filter(Boolean);
  const features = str(body.features, 4000).split('\n').map((s) => s.trim()).filter(Boolean);
  const sizeGuide = str(body.size_guide, 4000).split('\n').map((line) => {
    const [label, ...rest] = line.split(':');
    return { label: label.trim(), dims: rest.join(':').trim() };
  }).filter((r) => r.label);
  return {
    name: str(body.name, 200),
    slug: slugify(str(body.slug, 200) || str(body.name, 200)),
    subtitle: str(body.subtitle, 200),
    description: str(body.description, 10000),
    features,
    whats_included: str(body.whats_included, 500),
    size_guide: sizeGuide,
    care: str(body.care, 2000),
    option_names: optionNames,
    placeholder_kind: KINDS.includes(body.placeholder_kind) ? body.placeholder_kind : 'folded',
    category_id: int(body.category_id, 0) || null,
    is_active: bool(body.is_active),
    is_featured: bool(body.is_featured),
    meta_title: str(body.meta_title, 120),
    meta_description: str(body.meta_description, 300),
  };
}

/** Variant rows come in as parallel arrays v_id[], v_sku[], ... */
function parseVariantRows(body, optionCount) {
  const arr = (k) => (Array.isArray(body[k]) ? body[k] : body[k] != null ? [body[k]] : []);
  const ids = arr('v_id');
  const rows = [];
  const errors = [];
  ids.forEach((id, i) => {
    const row = {
      id: int(id, 0) || null,
      sku: str(arr('v_sku')[i], 60).toUpperCase(),
      option1: str(arr('v_option1')[i], 60) || null,
      option2: str(arr('v_option2')[i], 60) || null,
      option3: str(arr('v_option3')[i], 60) || null,
      price: toPence(arr('v_price')[i]),
      compare: toPence(arr('v_compare')[i]),
      cost: toPence(arr('v_cost')[i]),
      stock: int(arr('v_stock')[i], 0),
      low: int(arr('v_low')[i], 5),
      active: arr('v_active')[i] === '1',
      remove: arr('v_remove')[i] === '1',
    };
    if (row.remove) return rows.push(row);
    if (!row.sku && !row.option1 && row.price == null) return; // blank row
    const n = i + 1;
    if (!row.sku) errors.push(`Row ${n}: SKU is required.`);
    if (row.price == null || Number.isNaN(row.price)) errors.push(`Row ${n}: enter a valid price.`);
    if (Number.isNaN(row.compare) || Number.isNaN(row.cost)) errors.push(`Row ${n}: compare-at and cost prices must be numbers.`);
    for (let k = 1; k <= optionCount; k++) if (!row[`option${k}`]) errors.push(`Row ${n}: option ${k} value is required.`);
    rows.push(row);
  });
  const skus = rows.filter((r) => !r.remove).map((r) => r.sku);
  const dupe = skus.find((s, i) => skus.indexOf(s) !== i);
  if (dupe) errors.push(`SKU ${dupe} is used more than once.`);
  const combos = rows.filter((r) => !r.remove).map((r) => [r.option1, r.option2, r.option3].join('|'));
  const dupeCombo = combos.find((s, i) => combos.indexOf(s) !== i);
  if (dupeCombo) errors.push(`The option combination ${dupeCombo.split('|').filter(Boolean).join(' / ')} appears more than once.`);
  return { rows, errors };
}

router.post(['/products/new', '/products/:id'], wrap(async (req, res) => {
  const id = req.params.id ? int(req.params.id) : null;
  const p = parseProductForm(req.body);
  const { rows, errors } = parseVariantRows(req.body, p.option_names.length);
  if (!p.name) errors.unshift('Product name is required.');
  if (!rows.some((r) => !r.remove)) errors.push('Add at least one variant (even a product with no options needs one row for its price and stock).');
  const slugTaken = await db.one('SELECT id FROM products WHERE slug = $1 AND id IS DISTINCT FROM $2', [p.slug, id]);
  if (slugTaken) errors.push(`The URL slug "${p.slug}" is already used by another product.`);
  if (errors.length) {
    flash(req, 'error', errors.slice(0, 8).join(' '));
    // Re-render with the submitted values so nothing typed is lost.
    const images = id ? await db.many('SELECT * FROM product_images WHERE product_id = $1 ORDER BY sort_order, id', [id]) : [];
    res.locals.flash = req.session.flash;
    delete req.session.flash;
    return res.status(422).render('admin/product-edit', {
      title: p.name || 'Product',
      product: { ...p, id },
      variants: rows.filter((r) => !r.remove).map((r) => ({ id: r.id, sku: r.sku, option1: r.option1, option2: r.option2, option3: r.option3, price_pence: Number.isNaN(r.price) ? null : r.price, compare_at_pence: Number.isNaN(r.compare) ? null : r.compare, cost_pence: Number.isNaN(r.cost) ? null : r.cost, stock: r.stock, low_stock_threshold: r.low, is_active: r.active })),
      images,
      ...(await productFormData()),
    });
  }
  const adminId = res.locals.admin.id;
  const productId = await db.tx(async (client) => {
    let pid = id;
    const vals = [p.category_id, p.name, p.slug, p.subtitle, p.description, JSON.stringify(p.features), p.whats_included, JSON.stringify(p.size_guide), p.care, JSON.stringify(p.option_names), p.placeholder_kind, p.is_active, p.is_featured, p.meta_title, p.meta_description];
    if (pid) {
      await client.query(
        `UPDATE products SET category_id=$1, name=$2, slug=$3, subtitle=$4, description=$5, features=$6, whats_included=$7, size_guide=$8,
           care=$9, option_names=$10, placeholder_kind=$11, is_active=$12, is_featured=$13, meta_title=$14, meta_description=$15, updated_at=now()
         WHERE id=$16`, [...vals, pid]);
    } else {
      const r = await client.query(
        `INSERT INTO products (category_id, name, slug, subtitle, description, features, whats_included, size_guide, care, option_names,
           placeholder_kind, is_active, is_featured, meta_title, meta_description) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id`, vals);
      pid = r.rows[0].id;
    }
    // Delete removed variants first so their SKUs can be reused.
    for (const r of rows.filter((x) => x.remove && x.id)) await client.query('DELETE FROM variants WHERE id = $1 AND product_id = $2', [r.id, pid]);
    let sort = 0;
    for (const r of rows.filter((x) => !x.remove)) {
      const clash = await client.query('SELECT id FROM variants WHERE sku = $1 AND id IS DISTINCT FROM $2', [r.sku, r.id]);
      if (clash.rows.length) throw Object.assign(new Error(`SKU ${r.sku} is already used by another product.`), { status: 422, userFacing: true });
      if (r.id) {
        const prev = (await client.query('SELECT stock FROM variants WHERE id = $1 AND product_id = $2', [r.id, pid])).rows[0];
        if (!prev) continue;
        await client.query(
          `UPDATE variants SET sku=$2, option1=$3, option2=$4, option3=$5, price_pence=$6, compare_at_pence=$7, cost_pence=$8,
             low_stock_threshold=$9, is_active=$10, sort_order=$11, updated_at=now() WHERE id=$1`,
          [r.id, r.sku, r.option1, r.option2, r.option3, r.price, r.compare, r.cost, r.low, r.active, sort++]);
        if (r.stock !== prev.stock) await orders.adjustStock(client, r.id, r.stock - prev.stock, 'Manual adjustment (product editor)', { adminId });
      } else {
        const ins = await client.query(
          `INSERT INTO variants (product_id, sku, option1, option2, option3, price_pence, compare_at_pence, cost_pence, stock, low_stock_threshold, is_active, sort_order)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,0,$9,$10,$11) RETURNING id`,
          [pid, r.sku, r.option1, r.option2, r.option3, r.price, r.compare, r.cost, r.low, r.active, sort++]);
        if (r.stock) await orders.adjustStock(client, ins.rows[0].id, r.stock, 'Initial stock', { adminId });
      }
    }
    return pid;
  }).catch((e) => {
    if (e.userFacing) return { error: e.message };
    throw e;
  });
  if (productId && productId.error) {
    flash(req, 'error', productId.error);
    return res.redirect(id ? `/admin/products/${id}` : '/admin/products/new');
  }
  catalog.invalidate();
  flash(req, 'success', id ? 'Product saved.' : 'Product created. You can now upload images.');
  res.redirect(`/admin/products/${productId}`);
}));

router.post('/products/:id/delete', wrap(async (req, res) => {
  const id = int(req.params.id);
  const imgs = await db.many('SELECT url, thumb_url FROM product_images WHERE product_id = $1', [id]);
  await db.query('DELETE FROM products WHERE id = $1', [id]);
  for (const i of imgs) {
    await deleteImage(i.url);
    await deleteImage(i.thumb_url);
  }
  catalog.invalidate();
  flash(req, 'success', 'Product deleted. Past orders keep their details.');
  res.redirect('/admin/products');
}));

// Image upload: multer parses the multipart body, then we check CSRF.
router.post('/products/:id/images', upload.array('images', 20), csrf, wrap(async (req, res) => {
  const id = int(req.params.id);
  const product = await db.one('SELECT id, name FROM products WHERE id = $1', [id]);
  if (!product) return res.redirect('/admin/products');
  const colour = str(req.body.colour, 60) || null;
  const files = req.files || [];
  if (!files.length) {
    flash(req, 'error', 'Choose one or more JPG, PNG or WebP images to upload.');
    return res.redirect(`/admin/products/${id}#images`);
  }
  let { max } = await db.one('SELECT coalesce(max(sort_order), -1) AS max FROM product_images WHERE product_id = $1', [id]);
  let saved = 0;
  for (const f of files) {
    try {
      const { url, thumbUrl } = await saveImage(f.buffer);
      await db.query('INSERT INTO product_images (product_id, url, thumb_url, alt, colour, sort_order) VALUES ($1,$2,$3,$4,$5,$6)', [id, url, thumbUrl, `${product.name}${colour ? ' in ' + colour : ''}`, colour, ++max]);
      saved++;
    } catch (e) {
      console.error('Image save failed', e.message);
    }
  }
  catalog.invalidate();
  flash(req, saved ? 'success' : 'error', saved ? `${saved} image${saved > 1 ? 's' : ''} uploaded.` : 'Those files could not be read as images.');
  res.redirect(`/admin/products/${id}#images`);
}));

router.post('/products/:id/images/update', wrap(async (req, res) => {
  const id = int(req.params.id);
  const ids = [].concat(req.body.img_id || []);
  for (const [i, imgId] of ids.entries()) {
    await db.query('UPDATE product_images SET alt = $3, colour = $4, sort_order = $5 WHERE id = $1 AND product_id = $2', [
      int(imgId), id, str([].concat(req.body.img_alt || [])[i], 200), str([].concat(req.body.img_colour || [])[i], 60) || null, int([].concat(req.body.img_sort || [])[i], i),
    ]);
  }
  flash(req, 'success', 'Images updated.');
  res.redirect(`/admin/products/${id}#images`);
}));

router.post('/products/:id/images/:imageId/delete', wrap(async (req, res) => {
  const id = int(req.params.id);
  const img = await db.one('DELETE FROM product_images WHERE id = $1 AND product_id = $2 RETURNING url, thumb_url', [int(req.params.imageId), id]);
  if (img) {
    await deleteImage(img.url);
    await deleteImage(img.thumb_url);
  }
  flash(req, 'success', 'Image deleted.');
  res.redirect(`/admin/products/${id}#images`);
}));

// ---------- Inventory ----------
router.get('/inventory', wrap(async (req, res) => {
  const filter = ['low', 'out'].includes(req.query.filter) ? req.query.filter : '';
  const q = str(req.query.q, 100);
  const cat = int(req.query.category, 0);
  const params = [];
  const conds = ['TRUE'];
  if (filter === 'low') conds.push('v.stock <= v.low_stock_threshold');
  if (filter === 'out') conds.push('v.stock <= 0');
  if (q) {
    params.push(`%${q}%`);
    conds.push(`(p.name ILIKE $${params.length} OR v.sku ILIKE $${params.length} OR v.option1 ILIKE $${params.length} OR v.option2 ILIKE $${params.length})`);
  }
  if (cat) {
    params.push(cat);
    conds.push(`(p.category_id = $${params.length} OR c.parent_id = $${params.length})`);
  }
  const list = await db.many(
    `SELECT v.*, p.name AS product_name, p.option_names, p.is_active AS product_active
       FROM variants v JOIN products p ON p.id = v.product_id LEFT JOIN categories c ON c.id = p.category_id
      WHERE ${conds.join(' AND ')} ORDER BY p.sort_order, p.id, v.sort_order, v.id LIMIT 1000`,
    params
  );
  const totals = await db.one(
    `SELECT coalesce(sum(stock), 0)::int AS units, coalesce(sum(stock * coalesce(cost_pence, 0)), 0)::bigint AS cost_value,
            coalesce(sum(stock * price_pence), 0)::bigint AS retail_value FROM variants WHERE is_active AND stock > 0`
  );
  const categories = await db.many('SELECT id, name, parent_id FROM categories ORDER BY sort_order, name');
  res.render('admin/inventory', { title: 'Inventory', list, filter, q, cat, categories, totals, variantLabel });
}));

router.post('/inventory', wrap(async (req, res) => {
  const ids = [].concat(req.body.id || []);
  const adminId = res.locals.admin.id;
  const reason = str(req.body.reason, 120) || 'Manual adjustment (inventory)';
  let changed = 0;
  const errors = [];
  await db.tx(async (client) => {
    for (const [i, rawId] of ids.entries()) {
      const id = int(rawId);
      const v = (await client.query('SELECT id, sku, stock, price_pence, compare_at_pence FROM variants WHERE id = $1 FOR UPDATE', [id])).rows[0];
      if (!v) continue;
      const stock = int([].concat(req.body.stock || [])[i], v.stock);
      const price = toPence([].concat(req.body.price || [])[i]);
      const compareRaw = [].concat(req.body.compare || [])[i];
      const compare = toPence(compareRaw);
      if (Number.isNaN(price) || price == null || Number.isNaN(compare)) {
        errors.push(v.sku);
        continue;
      }
      if (stock !== v.stock) {
        await orders.adjustStock(client, id, stock - v.stock, reason, { adminId });
        changed++;
      }
      if (price !== v.price_pence || compare !== v.compare_at_pence) {
        await client.query('UPDATE variants SET price_pence = $2, compare_at_pence = $3, updated_at = now() WHERE id = $1', [id, price, compare]);
        changed++;
      }
    }
  });
  catalog.invalidate();
  flash(req, errors.length ? 'error' : 'success', errors.length ? `Saved, but these SKUs had an invalid price and were skipped: ${errors.join(', ')}` : changed ? `Saved ${changed} change${changed > 1 ? 's' : ''}.` : 'No changes to save.');
  res.redirect(req.get('referer') || '/admin/inventory');
}));

router.get('/inventory/history', wrap(async (req, res) => {
  const variantId = int(req.query.variant, 0);
  const list = await db.many(
    `SELECT m.*, v.sku, v.option1, v.option2, v.option3, p.name AS product_name, p.option_names, a.name AS admin_name, o.order_number
       FROM stock_movements m JOIN variants v ON v.id = m.variant_id JOIN products p ON p.id = v.product_id
       LEFT JOIN admins a ON a.id = m.admin_id LEFT JOIN orders o ON o.id = m.order_id
      ${variantId ? 'WHERE m.variant_id = $1' : ''} ORDER BY m.created_at DESC, m.id DESC LIMIT 300`,
    variantId ? [variantId] : []
  );
  res.render('admin/stock-history', { title: 'Stock history', list, variantId, variantLabel });
}));

router.get('/inventory.csv', wrap(async (req, res) => {
  const rows = await db.many(
    `SELECT p.name, p.option_names, v.sku, v.option1, v.option2, v.option3, v.stock, v.price_pence, v.cost_pence, v.is_active
       FROM variants v JOIN products p ON p.id = v.product_id ORDER BY p.sort_order, p.id, v.sort_order`
  );
  const esc = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
  const lines = [['Product', 'Variant', 'SKU', 'Stock', 'Price', 'Cost (ex VAT)', 'Active'].map(esc).join(',')];
  for (const r of rows) lines.push([r.name, variantLabel(r.option_names, r), r.sku, r.stock, (r.price_pence / 100).toFixed(2), r.cost_pence != null ? (r.cost_pence / 100).toFixed(2) : '', r.is_active ? 'yes' : 'no'].map(esc).join(','));
  res.type('text/csv').attachment(`inventory-${new Date().toISOString().slice(0, 10)}.csv`).send(lines.join('\n'));
}));

// ---------- Categories ----------
router.get('/categories', wrap(async (req, res) => {
  const list = await db.many(
    `SELECT c.*, p.name AS parent_name, (SELECT count(*) FROM products WHERE category_id = c.id)::int AS product_count
       FROM categories c LEFT JOIN categories p ON p.id = c.parent_id ORDER BY coalesce(p.sort_order, c.sort_order), c.parent_id NULLS FIRST, c.sort_order, c.name`
  );
  const editing = req.query.edit ? list.find((c) => c.id === int(req.query.edit)) : null;
  res.render('admin/categories', { title: 'Categories', list, editing });
}));

router.post('/categories', upload.single('image'), csrf, wrap(async (req, res) => {
  const id = int(req.body.id, 0) || null;
  const name = str(req.body.name, 100);
  if (!name) {
    flash(req, 'error', 'Category name is required.');
    return res.redirect('/admin/categories');
  }
  const slug = slugify(str(req.body.slug, 100) || name);
  const parentId = int(req.body.parent_id, 0) || null;
  if (parentId && parentId === id) {
    flash(req, 'error', 'A category can’t be its own parent.');
    return res.redirect('/admin/categories');
  }
  const taken = await db.one('SELECT id FROM categories WHERE slug = $1 AND id IS DISTINCT FROM $2', [slug, id]);
  if (taken) {
    flash(req, 'error', `The slug "${slug}" is already in use.`);
    return res.redirect('/admin/categories');
  }
  let imageUrl;
  if (req.file) imageUrl = (await saveImage(req.file.buffer, 'categories')).thumbUrl;
  const vals = [name, slug, str(req.body.description, 1000), parentId, int(req.body.sort_order, 0), bool(req.body.is_active)];
  if (id) {
    await db.query(`UPDATE categories SET name=$1, slug=$2, description=$3, parent_id=$4, sort_order=$5, is_active=$6 ${imageUrl ? ', image_url=$8' : ''} WHERE id=$7`, imageUrl ? [...vals, id, imageUrl] : [...vals, id]);
  } else {
    await db.query('INSERT INTO categories (name, slug, description, parent_id, sort_order, is_active, image_url) VALUES ($1,$2,$3,$4,$5,$6,$7)', [...vals, imageUrl || null]);
  }
  catalog.invalidate();
  flash(req, 'success', 'Category saved.');
  res.redirect('/admin/categories');
}));

router.post('/categories/:id/delete', wrap(async (req, res) => {
  const id = int(req.params.id);
  const { n } = await db.one('SELECT count(*)::int AS n FROM products WHERE category_id = $1', [id]);
  if (n) {
    flash(req, 'error', 'Move or delete the products in this category first.');
    return res.redirect('/admin/categories');
  }
  await db.query('DELETE FROM categories WHERE id = $1', [id]);
  catalog.invalidate();
  flash(req, 'success', 'Category deleted.');
  res.redirect('/admin/categories');
}));

// ---------- Settings ----------
function paymentSetup() {
  const c = integrations.current();
  return {
    stripe: payments.stripeEnabled(),
    stripeLive: payments.stripeLive(),
    webhook: !!c.stripe_webhook_secret,
    paypal: payments.paypalEnabled(),
    paypalMode: c.paypal_mode === 'live' ? 'live' : 'sandbox',
    email: mailer.enabled(),
    testPayments: payments.testPaymentEnabled(),
  };
}

router.get('/settings', wrap(async (req, res) => {
  res.render('admin/settings', { title: 'Settings', s: await getSettings(), setup: paymentSetup() });
}));

// ---------- Settings: payments & email ----------
const SECRETS = Object.keys(integrations.FIELDS).filter((k) => integrations.FIELDS[k].secret);
// Changing these needs the admin's password, since they decide where payments go.
const GUARDED = ['stripe_secret_key', 'stripe_webhook_secret', 'paypal_client_id', 'paypal_client_secret', 'paypal_mode', 'test_payment'];
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

function renderPayments(res, { form = {}, errors = [], status = 200 } = {}) {
  const c = integrations.current();
  const masked = {};
  for (const k of SECRETS) masked[k] = integrations.mask(c[k]);
  const plain = {};
  for (const k of Object.keys(integrations.FIELDS)) if (!SECRETS.includes(k)) plain[k] = k in form ? form[k] : c[k];
  res.status(status).render('admin/settings-payments', {
    title: 'Payments & email',
    v: plain,
    masked,
    sources: integrations.sources(),
    setup: paymentSetup(),
    webhookUrl: `${config.siteUrl}/webhooks/stripe`,
    errors,
  });
}

router.get('/settings/payments', wrap(async (req, res) => {
  await integrations.load();
  renderPayments(res);
}));

router.post('/settings/payments', wrap(async (req, res) => {
  await integrations.load();
  const cur = integrations.current();
  const b = req.body;
  const next = {};
  for (const k of Object.keys(integrations.FIELDS)) {
    if (SECRETS.includes(k)) {
      if (bool(b[`clear_${k}`])) next[k] = '';
      else if (str(b[k], 300)) next[k] = str(b[k], 300).replace(/\s+/g, '');
      else next[k] = cur[k]; // left blank: keep the saved value
    } else if (k in b) next[k] = str(b[k], 300);
    else next[k] = cur[k];
  }
  next.paypal_mode = next.paypal_mode === 'live' ? 'live' : 'sandbox';
  next.test_payment = next.test_payment === 'on' ? 'on' : 'off';

  const errors = [];
  const changed = Object.keys(next).filter((k) => next[k] !== cur[k]);
  const form = { ...b };

  if (next.stripe_secret_key && !/^(sk|rk)_(test|live)_[A-Za-z0-9]+$/.test(next.stripe_secret_key)) errors.push('The Stripe secret key should start with sk_live_ or sk_test_ (Developers → API keys → Secret key).');
  if (next.stripe_webhook_secret && !/^whsec_[A-Za-z0-9+/=]+$/.test(next.stripe_webhook_secret)) errors.push('The Stripe webhook signing secret should start with whsec_.');
  if (next.smtp_port && !(int(next.smtp_port) >= 1 && int(next.smtp_port) <= 65535)) errors.push('The SMTP port should be a number such as 587 or 465.');
  if (next.smtp_host && !/^[A-Za-z0-9.-]+$/.test(next.smtp_host)) errors.push('The SMTP server should be a host name such as smtp.gmail.com.');
  if (next.admin_notify_email && !EMAIL_RE.test(next.admin_notify_email)) errors.push('The new-order notification address isn’t a valid email address.');
  if (/[\r\n]/.test(next.mail_from)) errors.push('The “From” address can’t contain line breaks.');
  if (!!next.paypal_client_id !== !!next.paypal_client_secret) errors.push('PayPal needs both the Client ID and the Secret.');

  if (!errors.length && changed.some((k) => GUARDED.includes(k))) {
    const admin = await db.one('SELECT password_hash FROM admins WHERE id = $1', [res.locals.admin.id]);
    if (!(await bcrypt.compare(String(b.current_password || ''), admin.password_hash))) {
      errors.push('Enter your admin password to change payment settings.');
    }
  }

  // Check new credentials with the provider before saving them.
  const notes = [];
  if (!errors.length && next.stripe_secret_key && changed.includes('stripe_secret_key')) {
    const r = await payments.stripeCheckKey(next.stripe_secret_key);
    if (!r.ok) errors.push(`Stripe didn’t accept that secret key: ${r.error.replace(next.stripe_secret_key, '***')}`);
    else notes.push(`Stripe connected in ${r.live ? 'live mode: real payments are on' : 'test mode (sandbox)'}.`);
  }
  if (!errors.length && next.paypal_client_id && ['paypal_client_id', 'paypal_client_secret', 'paypal_mode'].some((k) => changed.includes(k))) {
    const r = await payments.paypalCheck({ clientId: next.paypal_client_id, clientSecret: next.paypal_client_secret, mode: next.paypal_mode });
    if (!r.ok) errors.push(`PayPal didn’t accept those credentials in ${next.paypal_mode} mode (${r.error}).`);
    else notes.push(`PayPal connected (${next.paypal_mode}).`);
  }

  if (errors.length) return renderPayments(res, { form, errors, status: 422 });

  await integrations.save(Object.fromEntries(changed.map((k) => [k, next[k]])));
  if (changed.length) console.log(`[settings] admin ${res.locals.admin.id} changed: ${changed.join(', ')}`);
  if (next.stripe_secret_key && !next.stripe_webhook_secret) notes.push('Add the Stripe webhook signing secret too, so orders are marked paid even if a customer closes the page after paying.');
  flash(req, 'success', changed.length ? ['Saved.'].concat(notes).join(' ') : 'No changes to save.');
  res.redirect('/admin/settings/payments');
}));

const testEmailLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false });
router.post('/settings/payments/test-email', testEmailLimiter, wrap(async (req, res) => {
  await integrations.load();
  const c = integrations.current();
  const to = str(req.body.to, 200) || res.locals.admin.email;
  if (!c.smtp_host) flash(req, 'error', 'Save your SMTP settings first.');
  else if (!EMAIL_RE.test(to)) flash(req, 'error', 'Enter a valid email address to send the test to.');
  else {
    try {
      await mailer.sendTest(c, to);
      flash(req, 'success', `Test email sent to ${to}. If it doesn’t arrive in a minute, check the spam folder.`);
    } catch (e) {
      flash(req, 'error', `The test email failed: ${String(e.message).replace(c.smtp_pass || '\u0000', '***').slice(0, 300)}`);
    }
  }
  res.redirect('/admin/settings/payments#email');
}));

const settingsUpload = upload.fields([{ name: 'hero_image_file', maxCount: 1 }, { name: 'logo_file', maxCount: 1 }, { name: 'icon_file', maxCount: 1 }]);
const IMAGE_SETTINGS = ['hero_image', 'logo_url', 'icon_url'];

router.post('/settings', settingsUpload, csrf, wrap(async (req, res) => {
  const values = {};
  for (const [key, def] of Object.entries(DEFAULTS)) {
    if (IMAGE_SETTINGS.includes(key)) continue;
    if (!(key in req.body)) continue;
    if (typeof def === 'number') {
      const v = key.endsWith('_pence') ? toPence(req.body[key]) : int(req.body[key], def);
      if (v == null || Number.isNaN(v)) continue;
      values[key] = v;
    } else values[key] = str(req.body[key], 1000);
  }
  if ('theme' in values && !['classic', 'global'].includes(values.theme)) delete values.theme;
  const files = req.files || {};
  const current = await getSettings();
  const errors = [];
  const replace = async (key, file, save) => {
    try {
      values[key] = await save(file.buffer);
      if (current[key]) await deleteImage(current[key]);
    } catch (e) {
      errors.push(`That ${key === 'logo_url' ? 'logo' : key === 'icon_url' ? 'icon' : 'image'} couldn't be read. Use a PNG, JPG or WebP file.`);
    }
  };
  if (files.hero_image_file) await replace('hero_image', files.hero_image_file[0], async (b) => (await saveImage(b, 'site')).url);
  if (files.logo_file) await replace('logo_url', files.logo_file[0], (b) => saveBrandImage(b, 'logo'));
  if (files.icon_file) await replace('icon_url', files.icon_file[0], (b) => saveBrandImage(b, 'icon'));
  for (const [flag, key] of [['remove_hero_image', 'hero_image'], ['remove_logo', 'logo_url'], ['remove_icon', 'icon_url']]) {
    if (bool(req.body[flag]) && !files[key === 'hero_image' ? 'hero_image_file' : key === 'logo_url' ? 'logo_file' : 'icon_file']) {
      if (current[key]) await deleteImage(current[key]);
      values[key] = '';
    }
  }
  await saveSettings(values);
  flash(req, errors.length ? 'error' : 'success', errors.length ? `Settings saved, but: ${errors.join(' ')}` : 'Settings saved.');
  res.redirect('/admin/settings');
}));

// ---------- Messages ----------
router.get('/messages', wrap(async (req, res) => {
  const list = await db.many('SELECT * FROM contact_messages ORDER BY created_at DESC LIMIT 200');
  res.render('admin/messages', { title: 'Messages', list });
}));

router.post('/messages/:id/read', wrap(async (req, res) => {
  await db.query('UPDATE contact_messages SET is_read = NOT is_read WHERE id = $1', [int(req.params.id)]);
  res.redirect('/admin/messages');
}));

router.post('/messages/:id/delete', wrap(async (req, res) => {
  await db.query('DELETE FROM contact_messages WHERE id = $1', [int(req.params.id)]);
  res.redirect('/admin/messages');
}));

// ---------- Account ----------
router.get('/account', (req, res) => res.render('admin/account', { title: 'Your account' }));

router.post('/account', wrap(async (req, res) => {
  const admin = await db.one('SELECT * FROM admins WHERE id = $1', [res.locals.admin.id]);
  const current = String(req.body.current_password || '');
  const next = String(req.body.new_password || '');
  if (!(await bcrypt.compare(current, admin.password_hash))) flash(req, 'error', 'Your current password is incorrect.');
  else if (next.length < 10) flash(req, 'error', 'Use at least 10 characters for your new password.');
  else if (next !== req.body.confirm_password) flash(req, 'error', 'The new passwords don’t match.');
  else {
    await db.query('UPDATE admins SET password_hash = $2, name = $3 WHERE id = $1', [admin.id, await bcrypt.hash(next, 12), str(req.body.name, 100) || admin.name]);
    flash(req, 'success', 'Password changed.');
  }
  res.redirect('/admin/account');
}));

module.exports = router;
