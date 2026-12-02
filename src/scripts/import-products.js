// Imports products from a JSON file (see data/amazon-import.json).
//
//   node src/scripts/import-products.js data/amazon-import.json [--hide-others] [--update] [--dry-run]
//
// - Creates or updates the categories listed in the file and hides those in `hideCategories`.
// - Adds each product (matched by slug) with its variants, then downloads its images.
//   Existing products are skipped unless --update is given, so admin edits are never lost by accident.
//   --update refreshes text, options and prices and adds any new variants; stock is never changed.
//   --reimage (with --update) deletes each product's images and downloads them again in the file's order.
// - --hide-others hides every product that isn't in the file (they're hidden, not deleted).
const fs = require('fs');
const path = require('path');
const db = require('../db');
const { saveImage, deleteImage } = require('../lib/uploads');

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const HIDE_OTHERS = args.includes('--hide-others');
const UPDATE = args.includes('--update');
const DRY = args.includes('--dry-run');
const REIMAGE = args.includes('--reimage');
const INITIAL_STOCK = 20;

const KIND = {
  'mattress-toppers': 'topper', 'mattress-protectors': 'protector', duvets: 'duvet', 'duvet-covers': 'duvetcover',
  'fitted-sheets': 'fitted', 'pillow-protectors': 'pillow',
};

async function download(url, tries = 3) {
  for (let i = 1; i <= tries; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(60000), headers: { 'User-Agent': 'Mozilla/5.0 (JaybeeShop importer)' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (e) {
      if (i === tries) throw e;
      await new Promise((r) => setTimeout(r, 1500 * i));
    }
  }
}

async function pool(items, size, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (i < items.length) {
      const idx = i++;
      await fn(items[idx], idx);
    }
  }));
}

(async () => {
  if (!file) throw new Error('Usage: node src/scripts/import-products.js <file.json> [--hide-others] [--update] [--reimage] [--dry-run]');
  const data = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8'));
  console.log(`${data.products.length} products in ${file}${DRY ? ' (dry run)' : ''}`);
  if (DRY) {
    for (const p of data.products) console.log(` - ${p.slug}: ${p.variants.length} variants, ${p.images.length} images`);
    return db.pool.end();
  }

  // Categories (parents first, as listed).
  const catIds = {};
  for (const c of data.categories) {
    const parentId = c.parent ? catIds[c.parent] : null;
    const row = await db.one(
      `INSERT INTO categories (name, slug, description, parent_id, sort_order, is_active) VALUES ($1,$2,$3,$4,$5,TRUE)
       ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description, parent_id = EXCLUDED.parent_id,
         sort_order = EXCLUDED.sort_order, is_active = TRUE
       RETURNING id`,
      [c.name, c.slug, c.description, parentId, c.sort]
    );
    catIds[c.slug] = row.id;
  }
  if (data.hideCategories && data.hideCategories.length) {
    await db.query('UPDATE categories SET is_active = FALSE WHERE slug = ANY($1::text[])', [data.hideCategories]);
  }

  let added = 0, updated = 0, skipped = 0, imagesSaved = 0, imagesFailed = 0;
  for (const [index, p] of data.products.entries()) {
    const existing = await db.one('SELECT id FROM products WHERE slug = $1', [p.slug]);
    if (existing && !UPDATE) {
      skipped++;
      continue;
    }
    const fields = [catIds[p.category] || null, p.name, p.slug, p.subtitle || '', p.description || '', JSON.stringify(p.features || []),
      p.included || '', JSON.stringify(p.sizeGuide || []), p.care || '', JSON.stringify(p.optionNames || []), KIND[p.category] || 'folded',
      !!p.featured, index];
    const productId = await db.tx(async (client) => {
      let id;
      if (existing) {
        id = existing.id;
        await client.query(
          `UPDATE products SET category_id=$1, name=$2, slug=$3, subtitle=$4, description=$5, features=$6, whats_included=$7, size_guide=$8,
             care=$9, option_names=$10, placeholder_kind=$11, is_featured=$12, sort_order=$13, is_active=TRUE, updated_at=now() WHERE id=$14`,
          [...fields, id]);
      } else {
        const r = await client.query(
          `INSERT INTO products (category_id, name, slug, subtitle, description, features, whats_included, size_guide, care, option_names,
             placeholder_kind, is_featured, sort_order) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`, fields);
        id = r.rows[0].id;
      }
      for (const [j, v] of p.variants.entries()) {
        const o = v.options || [];
        const prev = (await client.query('SELECT id, product_id FROM variants WHERE sku = $1', [v.sku])).rows[0];
        if (prev && prev.product_id !== id) throw new Error(`SKU ${v.sku} already belongs to another product`);
        if (prev) {
          await client.query(
            'UPDATE variants SET option1=$2, option2=$3, option3=$4, price_pence=$5, sort_order=$6, is_active=TRUE, updated_at=now() WHERE id=$1',
            [prev.id, o[0] || null, o[1] || null, o[2] || null, v.price, j]);
        } else {
          const ins = await client.query(
            `INSERT INTO variants (product_id, sku, option1, option2, option3, price_pence, stock, sort_order)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
            [id, v.sku, o[0] || null, o[1] || null, o[2] || null, v.price, INITIAL_STOCK, j]);
          await client.query("INSERT INTO stock_movements (variant_id, change, stock_after, reason) VALUES ($1, $2, $2, 'Initial stock (import)')",
            [ins.rows[0].id, INITIAL_STOCK]);
        }
      }
      return id;
    });
    if (existing) updated++;
    else added++;

    // Images: only download when the product has none yet (or --reimage replaces them).
    if (REIMAGE && p.images && p.images.length) {
      const old = await db.many('DELETE FROM product_images WHERE product_id = $1 RETURNING url, thumb_url', [productId]);
      for (const o of old) {
        await deleteImage(o.url);
        await deleteImage(o.thumb_url);
      }
    }
    const { n } = await db.one('SELECT count(*)::int AS n FROM product_images WHERE product_id = $1', [productId]);
    if (n === 0 && p.images && p.images.length) {
      const rows = [];
      await pool(p.images, 4, async (img, i) => {
        try {
          const saved = await saveImage(await download(img.url));
          rows[i] = { ...saved, colour: img.colour || null };
          imagesSaved++;
        } catch (e) {
          imagesFailed++;
          console.warn(`   image failed for ${p.slug}: ${e.message}`);
        }
      });
      let sort = 0;
      for (const r of rows) {
        if (!r) continue;
        await db.query('INSERT INTO product_images (product_id, url, thumb_url, alt, colour, sort_order) VALUES ($1,$2,$3,$4,$5,$6)',
          [productId, r.url, r.thumbUrl, `${p.name}${r.colour ? ' in ' + r.colour : ''}`, r.colour, sort++]);
      }
    }
    console.log(`${existing ? 'updated' : 'added  '} ${p.slug}`);
  }

  if (HIDE_OTHERS) {
    const slugs = data.products.map((p) => p.slug);
    const r = await db.query('UPDATE products SET is_active = FALSE, is_featured = FALSE WHERE NOT (slug = ANY($1::text[])) AND is_active', [slugs]);
    console.log(`hidden ${r.rowCount} other products`);
  }
  console.log(`done: ${added} added, ${updated} updated, ${skipped} skipped, ${imagesSaved} images saved, ${imagesFailed} failed`);
  await db.pool.end();
})().catch(async (e) => {
  console.error(e.message);
  await db.pool.end().catch(() => {});
  process.exit(1);
});
