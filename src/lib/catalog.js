// Read-side catalogue queries used by the storefront.
const db = require('../db');
const { swatch } = require('./colours');

let treeCache = null;
let treeAt = 0;

function invalidate() {
  treeCache = null;
}

/** Active categories as a tree: [{...cat, children: [...] }] */
async function categoryTree() {
  if (treeCache && Date.now() - treeAt < 60_000) return treeCache;
  const cats = await db.many(
    `SELECT c.*, (SELECT count(*) FROM products p WHERE p.category_id = c.id AND p.is_active)::int AS product_count
       FROM categories c WHERE c.is_active ORDER BY c.sort_order, c.name`
  );
  const byId = new Map(cats.map((c) => [c.id, { ...c, children: [] }]));
  const roots = [];
  for (const c of byId.values()) {
    if (c.parent_id && byId.has(c.parent_id)) byId.get(c.parent_id).children.push(c);
    else roots.push(c);
  }
  treeCache = roots;
  treeAt = Date.now();
  return roots;
}

const colourIndex = (optionNames) => optionNames.findIndex((n) => /colou?r/i.test(n));
const sizeIndex = (optionNames) => optionNames.findIndex((n) => /size/i.test(n));

function placeholderUrl(kind, colour) {
  return `/ph/${encodeURIComponent(kind)}/${encodeURIComponent(colour || 'White')}.svg`;
}

/** Product card data for listings. `where` is SQL over alias p, with params. */
async function productCards({ where = 'TRUE', params = [], orderBy = 'p.sort_order, p.id', limit = 60, offset = 0 } = {}) {
  const rows = await db.many(
    `SELECT p.id, p.name, p.slug, p.subtitle, p.option_names, p.placeholder_kind, p.is_featured, p.created_at,
            c.name AS category_name, c.slug AS category_slug,
            agg.min_price, agg.max_price, agg.max_compare, agg.in_stock, agg.values1, agg.values2, agg.values3,
            img.thumb_url AS image, img2.thumb_url AS image_alt
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       JOIN LATERAL (
         SELECT min(v.price_pence) AS min_price, max(v.price_pence) AS max_price, max(v.compare_at_pence) AS max_compare,
                bool_or(v.stock > 0) AS in_stock,
                array_agg(v.option1 ORDER BY v.sort_order, v.id) FILTER (WHERE v.option1 IS NOT NULL) AS values1,
                array_agg(v.option2 ORDER BY v.sort_order, v.id) FILTER (WHERE v.option2 IS NOT NULL) AS values2,
                array_agg(v.option3 ORDER BY v.sort_order, v.id) FILTER (WHERE v.option3 IS NOT NULL) AS values3
           FROM variants v WHERE v.product_id = p.id AND v.is_active
       ) agg ON agg.min_price IS NOT NULL
       LEFT JOIN LATERAL (SELECT thumb_url FROM product_images WHERE product_id = p.id ORDER BY sort_order, id LIMIT 1) img ON TRUE
       LEFT JOIN LATERAL (SELECT thumb_url FROM product_images WHERE product_id = p.id ORDER BY sort_order, id OFFSET 1 LIMIT 1) img2 ON TRUE
      WHERE p.is_active AND (${where})
      ORDER BY ${orderBy}
      LIMIT ${Number(limit)} OFFSET ${Number(offset)}`,
    params
  );
  return rows.map((r) => decorateCard(r));
}

const uniq = (arr) => [...new Set(arr || [])];

// Colours that photograph well, used to pick a lively default colour for products that come in many.
const SHOWCASE = ['Navy', 'Sky', 'Grey', 'Mink', 'Cream', 'Silver', 'Pink', 'Charcoal', 'Teal', 'Golden', 'Coffee', 'Burgundy'];
function displayColour(colours, id = 0) {
  if (!colours.length) return null;
  const options = SHOWCASE.filter((c) => colours.includes(c));
  if (!options.length) return colours[0];
  return options[id % Math.min(options.length, 3)];
}

/** Adds swatches, a default image and display flags to a listing row. */
function decorateCard(r) {
  const names = r.option_names || [];
  const ci = colourIndex(names);
  const colours = ci >= 0 ? uniq(r[`values${ci + 1}`]) : [];
  const si = sizeIndex(names);
  const sizes = si >= 0 ? uniq(r[`values${si + 1}`]) : [];
  const firstColour = displayColour(colours, r.id);
  return {
    ...r,
    colours: colours.map((c) => ({ name: c, hex: swatch(c) })),
    sizeCount: sizes.length,
    image: r.image || placeholderUrl(r.placeholder_kind, firstColour),
    imageAlt: r.image_alt || (colours.length > 1 ? placeholderUrl(r.placeholder_kind, colours.find((c) => c !== firstColour)) : null),
    hasRange: r.min_price !== r.max_price,
  };
}

/** Full product with variants and images, for the product page. */
async function productBySlug(slug, { includeInactive = false } = {}) {
  const p = await db.one(
    `SELECT p.*, c.name AS category_name, c.slug AS category_slug, c.parent_id AS category_parent_id
       FROM products p LEFT JOIN categories c ON c.id = p.category_id
      WHERE p.slug = $1 ${includeInactive ? '' : 'AND p.is_active'}`,
    [slug]
  );
  if (!p) return null;
  p.variants = await db.many(
    'SELECT id, sku, option1, option2, option3, price_pence, compare_at_pence, stock, is_active FROM variants WHERE product_id = $1 AND is_active ORDER BY sort_order, id',
    [p.id]
  );
  p.images = await db.many('SELECT id, url, thumb_url, alt, colour FROM product_images WHERE product_id = $1 ORDER BY sort_order, id', [p.id]);
  // Distinct option values in first-seen order.
  p.options = (p.option_names || []).map((name, i) => {
    const seen = [];
    for (const v of p.variants) {
      const val = v[`option${i + 1}`];
      if (val && !seen.includes(val)) seen.push(val);
    }
    return { name, index: i, isColour: /colou?r/i.test(name), values: seen.map((val) => ({ value: val, hex: swatch(val) })) };
  });
  const ci = colourIndex(p.option_names || []);
  const colours = ci >= 0 ? p.options[ci].values.map((v) => v.value) : [];
  p.placeholders = colours.length
    ? Object.fromEntries(colours.map((c) => [c, placeholderUrl(p.placeholder_kind, c)]))
    : { _default: placeholderUrl(p.placeholder_kind, 'White') };
  p.defaultColour = displayColour(colours, p.id);
  p.minPrice = Math.min(...p.variants.map((v) => v.price_pence));
  p.inStock = p.variants.some((v) => v.stock > 0);
  return p;
}

async function categoryBySlug(slug) {
  const tree = await categoryTree();
  for (const root of tree) {
    if (root.slug === slug) return { category: root, parent: null };
    const child = root.children.find((c) => c.slug === slug);
    if (child) return { category: child, parent: root };
  }
  return null;
}

module.exports = { displayColour, categoryTree, productCards, productBySlug, categoryBySlug, placeholderUrl, invalidate, colourIndex, sizeIndex };
