// Payment and email credentials, editable in admin (Settings -> Payments & email).
// A value saved in admin overrides the .env value; with nothing saved, .env is used.
// Secrets are stored AES-256-GCM encrypted with a key derived from SESSION_SECRET and are
// never sent back to the browser (only a masked hint). They live in the settings table under
// "int." keys, which getSettings() ignores, so they never reach page templates.
const crypto = require('crypto');
const db = require('../db');
const config = require('../config');

const env = process.env;
const FIELDS = {
  stripe_secret_key: { env: env.STRIPE_SECRET_KEY, secret: true },
  stripe_webhook_secret: { env: env.STRIPE_WEBHOOK_SECRET, secret: true },
  paypal_client_id: { env: env.PAYPAL_CLIENT_ID },
  paypal_client_secret: { env: env.PAYPAL_CLIENT_SECRET, secret: true },
  paypal_mode: { env: env.PAYPAL_MODE === 'live' ? 'live' : 'sandbox' },
  smtp_host: { env: env.SMTP_HOST },
  smtp_port: { env: env.SMTP_PORT || '587' },
  smtp_user: { env: env.SMTP_USER },
  smtp_pass: { env: env.SMTP_PASS, secret: true },
  mail_from: { env: env.MAIL_FROM },
  admin_notify_email: { env: env.ADMIN_NOTIFY_EMAIL },
  test_payment: { env: env.ENABLE_TEST_PAYMENT === 'true' ? 'on' : 'off' },
};
const PREFIX = 'int.';

const KEY = crypto.createHash('sha256').update('jaybee-integrations:' + config.sessionSecret).digest();
function encrypt(text) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const data = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
  return ['enc1', iv.toString('base64'), c.getAuthTag().toString('base64'), data.toString('base64')].join(':');
}
function decrypt(value) {
  const [tag, iv, auth, data] = String(value).split(':');
  if (tag !== 'enc1') return String(value);
  const d = crypto.createDecipheriv('aes-256-gcm', KEY, Buffer.from(iv, 'base64'));
  d.setAuthTag(Buffer.from(auth, 'base64'));
  return Buffer.concat([d.update(Buffer.from(data, 'base64')), d.final()]).toString('utf8');
}

let saved = {}; // name -> plain value saved in admin
let loadedAt = 0;

function defaults() {
  const out = {};
  for (const [k, f] of Object.entries(FIELDS)) out[k] = f.env || '';
  return out;
}
let values = defaults();

async function load() {
  const rows = await db.many("SELECT key, value FROM settings WHERE key LIKE 'int.%'");
  const next = {};
  for (const r of rows) {
    const name = r.key.slice(PREFIX.length);
    if (!(name in FIELDS)) continue;
    try {
      next[name] = FIELDS[name].secret ? decrypt(r.value) : String(r.value);
    } catch (e) {
      console.error(`Could not decrypt saved setting ${name} (was SESSION_SECRET changed?). Using .env instead.`);
    }
  }
  saved = next;
  values = { ...defaults(), ...saved };
  loadedAt = Date.now();
}

/** Reload from the database if the copy in memory is older than 30 seconds. */
async function refresh() {
  if (Date.now() - loadedAt > 30_000) await load();
}

/** Current values (saved in admin, else .env). */
const current = () => values;

/** Where each value comes from, for the admin page: 'admin', 'env' or ''. */
function sources() {
  const out = {};
  for (const [k, f] of Object.entries(FIELDS)) out[k] = k in saved ? (saved[k] ? 'admin' : '') : f.env ? 'env' : '';
  return out;
}

/** Masked hint for a secret, e.g. "sk_live_…a1B2". */
function mask(v) {
  if (!v) return '';
  const head = (v.match(/^[a-z]+_(test_|live_)?/i) || [''])[0];
  return `${head}…${v.slice(-4)}`;
}

/** Save values; '' clears an admin value (falling back to .env). */
async function save(changes) {
  for (const [name, value] of Object.entries(changes)) {
    if (!(name in FIELDS)) continue;
    const v = String(value ?? '').trim();
    if (v === '' || v === (FIELDS[name].env || '')) {
      await db.query('DELETE FROM settings WHERE key = $1', [PREFIX + name]);
      continue;
    }
    const stored = FIELDS[name].secret ? encrypt(v) : v;
    await db.query(
      'INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
      [PREFIX + name, JSON.stringify(stored)]
    );
  }
  await load();
}

module.exports = { FIELDS, load, refresh, current, sources, mask, save };
