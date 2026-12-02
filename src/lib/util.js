const crypto = require('crypto');

const gbp = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });

/** 1299 -> "£12.99" */
function money(pence) {
  if (pence == null || Number.isNaN(Number(pence))) return '';
  return gbp.format(Number(pence) / 100);
}

/** Like money() but drops .00 for whole pounds: 4000 -> "£40". For marketing copy. */
function moneyShort(pence) {
  const s = money(pence);
  return s.endsWith('.00') ? s.slice(0, -3) : s;
}

/** "12.99" or "£12.99" -> 1299. Returns null for empty input, NaN for junk. */
function toPence(input) {
  if (input == null) return null;
  const s = String(input).replace(/[£,\s]/g, '');
  if (s === '') return null;
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return NaN;
  return Math.round(parseFloat(s) * 100);
}

function slugify(text) {
  return String(text)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function randomToken(bytes = 24) {
  return crypto.randomBytes(bytes).toString('base64url');
}

/** Constant-time string compare. */
function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

function variantLabel(optionNames, variant) {
  return optionNames
    .map((name, i) => variant[`option${i + 1}`])
    .filter(Boolean)
    .join(' / ');
}

const UK_POSTCODE = /^([A-Z]{1,2}\d[A-Z\d]?)\s*(\d[A-Z]{2})$/i;

function normalisePostcode(pc) {
  const m = String(pc || '').trim().toUpperCase().match(UK_POSTCODE);
  return m ? `${m[1]} ${m[2]}` : null;
}

function formatDate(d, withTime = true) {
  if (!d) return '';
  return new Date(d).toLocaleString('en-GB', {
    timeZone: 'Europe/London',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  });
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

module.exports = { money, moneyShort, toPence, slugify, randomToken, safeEqual, variantLabel, normalisePostcode, formatDate, escapeHtml };
