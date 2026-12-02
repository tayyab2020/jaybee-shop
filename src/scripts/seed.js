// Loads the catalogue into the database. Only inserts categories/products that don't exist yet,
// so it never overwrites changes made in the admin panel.
const db = require('../db');
const { categories, products } = require('../data/catalog');

const INITIAL_STOCK = 20;
const VAT = 1.2;

/** Temporary selling price: roughly 2× cost inc. VAT, rounded up to .99. Replace in admin. */
function placeholderPrice(costGbp) {
  return Math.max(99, Math.ceil(costGbp * VAT * 2) * 100 - 1);
}

const CODE = {
  Single: 'S', 'Small Double (4ft)': '4FT', Double: 'D', King: 'K', 'Super King': 'SK',
  'Pillowcases (pack of 4)': 'PC4', 'Pillow Protectors (pack of 4)': 'PP4', 'Moses Basket': 'MB',
  Medium: 'M', Large: 'L', 'Light Grey': 'LGRY', 'Dark Grey': 'DGRY',
};
const code = (v) => CODE[v] || v.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 4);

(async () => {
  const catIds = {};
  for (const c of categories) {
    const parentId = c.parent ? catIds[c.parent] : null;
    const row = await db.one(
      `INSERT INTO categories (name, slug, description, parent_id, sort_order) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (slug) DO UPDATE SET slug = EXCLUDED.slug RETURNING id`,
      [c.name, c.slug, c.description, parentId, c.sort]
    );
    catIds[c.slug] = row.id;
  }

  let added = 0;
  for (const [i, p] of products.entries()) {
    const exists = await db.one('SELECT id FROM products WHERE slug = $1', [p.slug]);
    if (exists) continue;
    await db.tx(async (client) => {
      const { rows } = await client.query(
        `INSERT INTO products (category_id, name, slug, subtitle, description, features, whats_included, size_guide, care,
           option_names, placeholder_kind, is_featured, sort_order)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
        [catIds[p.category], p.name, p.slug, p.subtitle, p.description, JSON.stringify(p.features), p.included,
          JSON.stringify(p.guide.map(([label, dims]) => ({ label, dims }))), p.care, JSON.stringify(p.options),
          p.kind, !!p.featured, i]
      );
      const productId = rows[0].id;
      const prefix = `JB${String(i + 1).padStart(3, '0')}`;
      for (const [j, v] of p.variants.entries()) {
        const sku = [prefix, ...v.values.map(code)].join('-');
        const costPence = Math.round(v.cost * 100);
        const variant = await client.query(
          `INSERT INTO variants (product_id, sku, option1, option2, option3, price_pence, cost_pence, stock, sort_order)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
          [productId, sku, v.values[0] || null, v.values[1] || null, v.values[2] || null,
            placeholderPrice(v.cost), costPence, INITIAL_STOCK, j]
        );
        await client.query(
          `INSERT INTO stock_movements (variant_id, change, stock_after, reason) VALUES ($1, $2, $2, 'Initial stock')`,
          [variant.rows[0].id, INITIAL_STOCK]
        );
      }
    });
    added++;
  }
  console.log(`Categories: ${categories.length}. Products added: ${added} (of ${products.length}).`);
  await db.pool.end();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
