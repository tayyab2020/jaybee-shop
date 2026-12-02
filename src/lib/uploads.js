// Image uploads: accepted in memory, validated, resized to WebP with sharp and saved under public/uploads.
const path = require('path');
const fs = require('fs/promises');
const multer = require('multer');
const sharp = require('sharp');
const { randomToken } = require('./util');

const UPLOAD_DIR = path.join(__dirname, '..', '..', 'public', 'uploads');
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif'];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024, files: 20 },
  fileFilter: (req, file, cb) => cb(null, ALLOWED.includes(file.mimetype)),
});

/** Saves a full-size (max 1600px) and a thumbnail (600px) WebP. Returns public URLs. */
async function saveImage(buffer, folder = 'products') {
  const dir = path.join(UPLOAD_DIR, folder);
  await fs.mkdir(dir, { recursive: true });
  const name = `${Date.now().toString(36)}-${randomToken(6)}`;
  const img = sharp(buffer, { failOn: 'error' }).rotate();
  await img.clone().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toFile(path.join(dir, `${name}.webp`));
  await img.clone().resize({ width: 600, height: 600, fit: 'inside', withoutEnlargement: true }).webp({ quality: 78 }).toFile(path.join(dir, `${name}-thumb.webp`));
  return { url: `/uploads/${folder}/${name}.webp`, thumbUrl: `/uploads/${folder}/${name}-thumb.webp` };
}

/**
 * Logo or site icon: trims plain borders, keeps transparency, saves as PNG.
 * kind 'logo' -> max 1200 x 240; kind 'icon' -> 512 x 512 square.
 */
async function saveBrandImage(buffer, kind) {
  const dir = path.join(UPLOAD_DIR, 'brand');
  await fs.mkdir(dir, { recursive: true });
  const name = `${kind}-${Date.now().toString(36)}-${randomToken(4)}.png`;
  let img = sharp(buffer, { failOn: 'error' }).rotate().ensureAlpha();
  try {
    img = sharp(await img.trim({ threshold: 18 }).toBuffer());
  } catch (e) {
    img = sharp(buffer).rotate().ensureAlpha(); // nothing to trim
  }
  if (kind === 'icon') {
    img = img.resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } });
  } else {
    img = img.resize({ width: 1200, height: 240, fit: 'inside', withoutEnlargement: true });
  }
  await img.png({ compressionLevel: 9 }).toFile(path.join(dir, name));
  return `/uploads/brand/${name}`;
}

async function deleteImage(url) {
  if (!url || !url.startsWith('/uploads/')) return;
  const rel = url.replace(/^\/uploads\//, '');
  const file = path.join(UPLOAD_DIR, rel);
  if (!file.startsWith(UPLOAD_DIR)) return;
  await fs.unlink(file).catch(() => {});
}

module.exports = { upload, saveImage, saveBrandImage, deleteImage, UPLOAD_DIR };
