// Swatch colours for colour option values. Unknown names fall back to a neutral grey;
// add new colours here when you add them to products.
const SWATCHES = {
  white: '#f6f5f1',
  cream: '#ede3cc',
  silver: '#c9ccd1',
  grey: '#9da2a8',
  'light grey': '#c4c7cb',
  'dark grey': '#5b5f64',
  charcoal: '#45484d',
  black: '#26272a',
  navy: '#25365e',
  sky: '#a7cbe6',
  pink: '#efc4cc',
  red: '#b0282f',
  burgundy: '#6c2030',
  maroon: '#682130',
  brown: '#7a5a43',
  coffee: '#6b4c36',
  mink: '#a6927f',
  emerald: '#1e6b52',
  green: '#567c4c',
  teal: '#2c7a7c',
  golden: '#c79c3e',
  'smoky pink': '#d9b2b5',
  'soft pink': '#f0cdd0',
  'sky blue': '#a7cbe6',
  'duck egg': '#b9d6cf',
  plum: '#6b3a5b',
  'white flowers': 'linear-gradient(135deg, #f6f5f1 0 55%, #c7a2b4 55% 70%, #8fa98b 70%)',
  'cream pink flowers': 'linear-gradient(135deg, #ede3cc 0 55%, #e3a7b4 55% 70%, #8fa98b 70%)',
  multicoloured: 'conic-gradient(#25365e 0 25%, #b0282f 0 50%, #567c4c 0 75%, #ede3cc 0)',
};

/** CSS background for a colour swatch (a hex colour, or a gradient for patterns). */
function swatch(name) {
  return SWATCHES[String(name || '').toLowerCase()] || '#b5b5b5';
}

/** Always a plain hex colour (first colour of a pattern), for drawing placeholders. */
function solid(name) {
  const s = swatch(name);
  return s.startsWith('#') ? s : (s.match(/#[0-9a-f]{6}/i) || ['#b5b5b5'])[0];
}

/** Whether a hex colour is light (for choosing contrasting ticks/borders). */
function isLight(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b > 170;
}

module.exports = { swatch, solid, isLight, SWATCHES };
