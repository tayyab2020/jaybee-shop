// Generic product illustrations used until real photos are uploaded in the admin panel.
// Each "kind" draws a simple studio-style product shot in the requested colour.
const { solid: swatch } = require('./colours');

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mix(hex, target, t) {
  const a = hexToRgb(hex), b = hexToRgb(target);
  const c = a.map((v, i) => Math.round(v + (b[i] - v) * t));
  return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
}
const lighten = (hex, t) => mix(hex, '#ffffff', t);
const darken = (hex, t) => mix(hex, '#000000', t);

function grad(id, top, bottom, vertical = true) {
  const dir = vertical ? 'x1="0" y1="0" x2="0" y2="1"' : 'x1="0" y1="0" x2="1" y2="0"';
  return `<linearGradient id="${id}" ${dir}><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient>`;
}

/** One folded textile layer: a rounded slab with a curved folded edge on the left. */
function foldLayer(x, y, w, h, c, idx, pattern) {
  const id = `f${idx}`;
  const edge = darken(c, 0.12);
  let overlay = '';
  if (pattern === 'stripe') {
    for (let sx = x + 40; sx < x + w - 10; sx += 14) overlay += `<rect x="${sx}" y="${y + 3}" width="6" height="${h - 6}" fill="${lighten(c, 0.18)}" opacity=".55"/>`;
  } else if (pattern === 'quilt') {
    for (let sx = x + 30; sx < x + w; sx += 46) overlay += `<path d="M${sx} ${y + 4} l${h - 8} ${h - 8} M${sx + h - 8} ${y + 4} l-${h - 8} ${h - 8}" stroke="${darken(c, 0.1)}" stroke-width="1.6" fill="none" opacity=".5"/>`;
  } else if (pattern === 'rib') {
    for (let sx = x + 34; sx < x + w - 6; sx += 22) overlay += `<rect x="${sx}" y="${y + 2}" width="12" height="${h - 4}" rx="6" fill="${lighten(c, 0.14)}" opacity=".7"/><rect x="${sx + 12}" y="${y + 2}" width="4" height="${h - 4}" fill="${darken(c, 0.18)}" opacity=".35"/>`;
  } else if (pattern === 'terry') {
    for (let sy = y + 8; sy < y + h - 4; sy += 7) for (let sx = x + 34 + ((sy / 7) % 2) * 3; sx < x + w - 8; sx += 7) overlay += `<circle cx="${sx}" cy="${sy}" r="1.3" fill="${darken(c, 0.08)}" opacity=".5"/>`;
  } else if (pattern === 'zip') {
    overlay += `<path d="M${x + 30} ${y + h * 0.62} H${x + w - 14}" stroke="${darken(c, 0.25)}" stroke-width="2.5" stroke-dasharray="3 2"/><rect x="${x + w - 40}" y="${y + h * 0.62 - 5}" width="14" height="10" rx="2" fill="${darken(c, 0.35)}"/>`;
  }
  return `
  <defs>${grad(id, lighten(c, 0.1), darken(c, 0.08))}</defs>
  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h * 0.32}" fill="url(#${id})"/>
  ${overlay}
  <path d="M${x + h * 0.35} ${y + 1} C${x - 4} ${y + 2}, ${x - 4} ${y + h - 2}, ${x + h * 0.35} ${y + h - 1}" fill="none" stroke="${edge}" stroke-width="2"/>
  <path d="M${x + 10} ${y + 3} H${x + w - 16}" stroke="${lighten(c, 0.35)}" stroke-width="2" opacity=".7" stroke-linecap="round"/>`;
}

function foldedStack(c, { layers = 3, w = 440, h = 58, pattern = '', band = false } = {}) {
  const x = 400 - w / 2;
  const baseY = 560;
  let out = '';
  for (let i = 0; i < layers; i++) {
    const shift = (i % 2 === 0 ? 0 : 10) - 5;
    out += foldLayer(x + shift, baseY - (i + 1) * (h - 2), w, h, i === layers - 1 ? c : darken(c, 0.03 * (layers - 1 - i)), i, pattern);
  }
  if (band) {
    const top = baseY - layers * (h - 2);
    out += `<rect x="${x + w * 0.62}" y="${top - 4}" width="46" height="${layers * (h - 2) + 8}" rx="4" fill="#fbfaf6" opacity=".96"/><rect x="${x + w * 0.62 + 10}" y="${top + 16}" width="26" height="4" rx="2" fill="#c8c2b6"/><rect x="${x + w * 0.62 + 10}" y="${top + 26}" width="18" height="4" rx="2" fill="#d8d3c8"/>`;
  }
  return out;
}

function topper(c) {
  const x = 170, y = 380, w = 460, h = 150;
  let stitches = '';
  for (let i = 1; i < 5; i++) stitches += `<path d="M${x + (w / 5) * i} ${y + 16} V${y + h - 18}" stroke="${darken(c, 0.14)}" stroke-width="2" opacity=".6"/>`;
  stitches += `<path d="M${x + 16} ${y + h / 2} H${x + w - 16}" stroke="${darken(c, 0.14)}" stroke-width="2" opacity=".6"/>`;
  let puffs = '';
  for (let r = 0; r < 2; r++) for (let i = 0; i < 5; i++) puffs += `<ellipse cx="${x + (w / 5) * (i + 0.5)}" cy="${y + h * (0.27 + r * 0.48)}" rx="${w / 12}" ry="${h / 7}" fill="${lighten(c, 0.2)}" opacity=".55"/>`;
  return `<defs>${grad('tp', lighten(c, 0.12), darken(c, 0.1))}</defs>
    <rect x="${x - 6}" y="${y + h - 30}" width="${w + 12}" height="44" rx="16" fill="${darken(c, 0.16)}"/>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="38" fill="url(#tp)"/>${puffs}${stitches}
    <path d="M${x + 30} ${y + 6} H${x + w - 30}" stroke="${lighten(c, 0.4)}" stroke-width="3" opacity=".7" stroke-linecap="round"/>`;
}

function duvet(c) {
  const x = 190, y = 330, w = 420, h = 220;
  let cells = '';
  for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) {
    const cx = x + (w / 4) * (i + 0.5), cy = y + (h / 3) * (r + 0.5);
    cells += `<ellipse cx="${cx}" cy="${cy}" rx="${w / 9.5}" ry="${h / 8.5}" fill="${lighten(c, 0.16)}" opacity=".7"/>`;
  }
  let lines = '';
  for (let i = 1; i < 4; i++) lines += `<path d="M${x + (w / 4) * i} ${y + 10} V${y + h - 10}" stroke="${darken(c, 0.12)}" stroke-width="2"/>`;
  for (let r = 1; r < 3; r++) lines += `<path d="M${x + 10} ${y + (h / 3) * r} H${x + w - 10}" stroke="${darken(c, 0.12)}" stroke-width="2"/>`;
  return `<defs>${grad('dv', lighten(c, 0.12), darken(c, 0.09))}</defs>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="60" fill="url(#dv)"/>${cells}${lines}
    <rect x="${x + 4}" y="${y + 4}" width="${w - 8}" height="${h - 8}" rx="56" fill="none" stroke="${darken(c, 0.08)}" stroke-width="3" stroke-dasharray="1 5"/>`;
}

function pillowShape(cx, cy, w, h, c, id) {
  const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2, k = 16;
  return `<defs>${grad(id, lighten(c, 0.14), darken(c, 0.08))}</defs>
  <path d="M${x0} ${y0 + 8} Q${cx} ${y0 + k} ${x1} ${y0 + 8} Q${x1 - k} ${cy} ${x1} ${y1 - 8} Q${cx} ${y1 - k} ${x0} ${y1 - 8} Q${x0 + k} ${cy} ${x0} ${y0 + 8} Z" fill="url(#${id})" stroke="${darken(c, 0.1)}" stroke-width="2"/>
  <path d="M${x0 + 26} ${y0 + 22} Q${cx} ${y0 + 30} ${x1 - 26} ${y0 + 22}" stroke="${lighten(c, 0.4)}" stroke-width="3" fill="none" opacity=".7" stroke-linecap="round"/>`;
}

function pillows(c) {
  return pillowShape(400, 500, 380, 110, darken(c, 0.04), 'p1') + pillowShape(410, 420, 380, 110, c, 'p2');
}

function cushion(c) {
  const s = 300, x = 400 - s / 2, y = 410 - s / 2;
  return `<g transform="rotate(-6 400 410)"><defs>${grad('cu', lighten(c, 0.15), darken(c, 0.1))}</defs>
    <path d="M${x} ${y} Q400 ${y + 26} ${x + s} ${y} Q${x + s - 26} 410 ${x + s} ${y + s} Q400 ${y + s - 26} ${x} ${y + s} Q${x + 26} 410 ${x} ${y} Z" fill="url(#cu)" stroke="${darken(c, 0.18)}" stroke-width="4"/>
    <path d="M${x + 50} ${y + 46} Q400 ${y + 64} ${x + s - 50} ${y + 46}" stroke="${lighten(c, 0.35)}" stroke-width="4" fill="none" opacity=".6" stroke-linecap="round"/></g>`;
}

function seatpad(c) {
  return `<defs>${grad('sp', lighten(c, 0.18), darken(c, 0.1))}</defs>
    <path d="M300 560 q-20 30 -40 40 M500 560 q20 30 40 40" stroke="${darken(c, 0.2)}" stroke-width="7" fill="none" stroke-linecap="round"/>
    <path d="M240 420 Q240 330 330 330 H470 Q560 330 560 420 V500 Q560 565 490 565 H310 Q240 565 240 500 Z" fill="url(#sp)" stroke="${darken(c, 0.18)}" stroke-width="4"/>
    <circle cx="400" cy="448" r="7" fill="${darken(c, 0.25)}"/>
    <path d="M280 360 Q400 344 520 360" stroke="#ffffff" stroke-width="5" fill="none" opacity=".35" stroke-linecap="round"/>`;
}

function dogbed(c) {
  const toes = [[290, 300], [360, 262], [440, 262], [510, 300]]
    .map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="44" ry="50" fill="url(#db)" stroke="${darken(c, 0.15)}" stroke-width="3"/>`).join('');
  return `<defs>${grad('db', lighten(c, 0.14), darken(c, 0.1))}${grad('dbi', lighten(c, 0.3), lighten(c, 0.05))}</defs>
    ${toes}
    <ellipse cx="400" cy="450" rx="190" ry="140" fill="url(#db)" stroke="${darken(c, 0.15)}" stroke-width="3"/>
    <ellipse cx="400" cy="458" rx="132" ry="92" fill="url(#dbi)"/>`;
}

function bed(c) {
  return `<defs>${grad('bd', lighten(c, 0.12), darken(c, 0.08))}</defs>
    <rect x="150" y="250" width="500" height="190" rx="28" fill="#c9b79c"/>
    <rect x="166" y="266" width="468" height="160" rx="20" fill="#d8c8ae"/>
    <rect x="140" y="420" width="520" height="70" rx="14" fill="#f4f1ea"/>
    ${pillowShape(290, 400, 180, 70, '#fbfaf6', 'bp1')}${pillowShape(510, 400, 180, 70, '#fbfaf6', 'bp2')}
    <path d="M130 445 H670 V560 Q670 590 640 590 H160 Q130 590 130 560 Z" fill="url(#bd)"/>
    <path d="M130 470 H670" stroke="${lighten(c, 0.3)}" stroke-width="3" opacity=".6"/>
    <rect x="150" y="590" width="16" height="30" fill="#9b8669"/><rect x="634" y="590" width="16" height="30" fill="#9b8669"/>`;
}

const KINDS = {
  topper: (c) => topper(c),
  fitted: (c) => foldedStack(c, { layers: 3, band: true }),
  flat: (c) => foldedStack(c, { layers: 4, h: 44, w: 460 }),
  duvetcover: (c) => foldedStack(c, { layers: 3, h: 62, w: 470 }) + pillowShape(400, 330, 240, 70, lighten(c, 0.04), 'dcp'),
  stripe: (c) => foldedStack(c, { layers: 3, h: 62, w: 470, pattern: 'stripe' }),
  protector: (c) => foldedStack(c, { layers: 3, h: 60, pattern: 'quilt' }),
  encasement: (c) => foldedStack(c, { layers: 3, h: 60, pattern: 'zip' }),
  terry: (c) => foldedStack(c, { layers: 3, h: 60, pattern: 'terry' }),
  duvet: (c) => duvet(c),
  throw: (c) => foldedStack(c, { layers: 3, h: 66, w: 430, pattern: 'rib' }),
  pillow: (c) => pillows(c),
  cushion: (c) => cushion(c),
  seatpad: (c) => seatpad(c),
  dogbed: (c) => dogbed(c),
  bed: (c) => bed(c),
  folded: (c) => foldedStack(c),
};

/** Returns an SVG string. `colour` is a colour name (e.g. "Navy") or empty for the default. */
function placeholderSvg(kind, colour, defaultColour = 'White') {
  const draw = KINDS[kind] || KINDS.folded;
  const c = swatch(colour || defaultColour);
  const bg = mix(c, '#f3efe7', 0.86);
  const bg2 = mix(c, '#e9e3d8', 0.82);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800" role="img" aria-label="${(colour || '').replace(/[^\w\s-]/g, '')} product image placeholder">
  <defs><radialGradient id="bg" cx=".5" cy=".38" r=".75"><stop offset="0" stop-color="${bg}"/><stop offset="1" stop-color="${bg2}"/></radialGradient></defs>
  <rect width="800" height="800" fill="url(#bg)"/>
  <g transform="translate(400 430) scale(1.32) translate(-400 -470)">
  <ellipse cx="400" cy="600" rx="290" ry="24" fill="#000" opacity=".07"/>
  ${draw(c)}
  </g>
</svg>`;
}

module.exports = { placeholderSvg, KINDS: Object.keys(KINDS) };
