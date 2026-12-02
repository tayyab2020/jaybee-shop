// Store settings editable in the admin panel, with defaults. Cached in memory for a short time.
const db = require('../db');

const DEFAULTS = {
  store_name: 'Jaybee Shop',
  contact_email: 'hello@jaybeeshop.co.uk',
  contact_phone: '',
  contact_address: '',
  announcement: 'Free UK delivery on orders over £40',
  hero_title: 'Bedding that makes the bed feel brand new',
  hero_text: 'Fitted sheets, duvet covers, toppers and protectors in every UK size, at prices that make sense. Dispatched from the UK.',
  hero_image: '',
  logo_url: '',
  theme: 'classic',
  icon_url: '',
  shipping_standard_pence: 399,
  shipping_standard_label: 'Standard delivery (3–5 working days)',
  shipping_express_pence: 699,
  shipping_express_label: 'Express delivery (1–2 working days)',
  free_shipping_threshold_pence: 4000,
  low_stock_default: 5,
  social_facebook: '',
  social_instagram: '',
  social_tiktok: '',
};

let cache = null;
let cacheAt = 0;

async function getSettings() {
  if (cache && Date.now() - cacheAt < 30_000) return cache;
  const rows = await db.many('SELECT key, value FROM settings');
  const s = { ...DEFAULTS };
  for (const r of rows) if (r.key in DEFAULTS) s[r.key] = r.value;
  cache = s;
  cacheAt = Date.now();
  return s;
}

async function saveSettings(values) {
  for (const [key, value] of Object.entries(values)) {
    if (!(key in DEFAULTS)) continue;
    await db.query(
      'INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
      [key, JSON.stringify(value)]
    );
  }
  cache = null;
}

/** Delivery options available for a given basket subtotal. */
function shippingOptions(settings, subtotalPence) {
  const free = settings.free_shipping_threshold_pence > 0 && subtotalPence >= settings.free_shipping_threshold_pence;
  return [
    { id: 'standard', label: settings.shipping_standard_label, pence: free ? 0 : settings.shipping_standard_pence },
    { id: 'express', label: settings.shipping_express_label, pence: settings.shipping_express_pence },
  ];
}

module.exports = { getSettings, saveSettings, shippingOptions, DEFAULTS };
