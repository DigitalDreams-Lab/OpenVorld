// The office's art for one vorld (office mode): the painted office, the desks and the chairs, graded toward the vorld's
// brand colors (grade.mjs) and cached on disk, so each brand is only graded once. A vorld with no brand colors gets the
// painting as it is.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { decodePng, encodePng } from '../../tools/lib/pngcodec.mjs';
import { gradeImage } from './grade.mjs';
import { brandRegions } from './office.mjs';
import { imageType } from './attachments.mjs';

export const ART_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../packs/core/art/office');
const GRADE_VERSION = 1;
/** office: the painted office (32 px per tile). desks: the desk sprites (desks.json says where each one is). chairs: each
 * desk's chair on its own, at the same place, drawn over whoever sits on it. */
export const ASSETS = { office: 'office.png', desks: 'desks.png', chairs: 'chairs.png' };
const PX = 32;

/** Brand colors as given (#rrggbb), lower case, at most two: the ones the office wears. */
export const brandColors = (colors) => (Array.isArray(colors) ? colors : []).filter((c) => /^#[0-9a-f]{6}$/i.test(String(c))).slice(0, 2).map((c) => String(c).toLowerCase());

function regionsFor(asset, colors) {
  const r = brandRegions(colors);
  if (asset !== 'office') return { base: r.base && { color: r.base.color, strength: 0.3 }, regions: [] };
  return { base: r.base, regions: r.regions.map((g) => ({ ...g, x: g.x * PX, y: g.y * PX, w: g.w * PX, h: g.h * PX })) };
}

/** The PNG bytes of one office asset for these brand colors (ungraded when there are none), or null for an unknown asset. */
export function officeArt(asset, colors = [], { home } = {}) {
  const file = Object.hasOwn(ASSETS, asset) ? ASSETS[asset] : null;
  if (!file) return null;
  const src = path.join(ART_DIR, file);
  if (!fs.existsSync(src)) return null;
  const brand = brandColors(colors);
  if (!brand.length) return fs.readFileSync(src);
  const stat = fs.statSync(src);
  const key = crypto.createHash('sha1').update(JSON.stringify([GRADE_VERSION, asset, stat.size, stat.mtimeMs, brand])).digest('hex').slice(0, 20);
  const cacheDir = home ? path.join(home, 'cache', 'office') : null;
  const cached = cacheDir && path.join(cacheDir, `${key}.png`);
  if (cached && fs.existsSync(cached)) return fs.readFileSync(cached);
  const out = encodePng(gradeImage(decodePng(fs.readFileSync(src)), regionsFor(asset, brand)), { fast: true });   // a local cache: speed over size
  if (cacheDir) {
    fs.mkdirSync(cacheDir, { recursive: true });
    const tmp = `${cached}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, out); fs.renameSync(tmp, cached);
  }
  return out;
}

/** Where each desk sprite sits in desks.png: [{ x, y, w, h, chair, screens }]. */
export function deskCells() {
  try { return JSON.parse(fs.readFileSync(path.join(ART_DIR, 'desks.json'), 'utf8')).cells ?? []; } catch { return []; }
}

const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const logoPath = (ctx, revision) => path.join(ctx.dir, `logo-${revision}.image`);

/** Keep an uploaded logo (base64): the image is written before vorld.yaml points at it, so the active one is always whole. */
export function saveLogoUpload(ctx, upload) {
  const bytes = typeof upload === 'string' ? Buffer.from(upload, 'base64') : Buffer.alloc(0);
  if (bytes.length > MAX_LOGO_BYTES) throw Object.assign(new Error('Use a logo under 2 MB.'), { status: 413 });
  if (!imageType(bytes)) throw Object.assign(new Error('Choose a PNG, JPEG, WebP, or GIF image.'), { status: 400 });
  const revision = crypto.createHash('sha256').update(bytes).digest('hex');
  const file = logoPath(ctx, revision);
  if (!fs.existsSync(file)) {
    const temp = `${file}.${crypto.randomUUID()}.tmp`;
    try { fs.writeFileSync(temp, bytes, { flag: 'wx', mode: 0o600 }); fs.renameSync(temp, file); } finally { fs.rmSync(temp, { force: true }); }
  }
  return revision;
}

/** The vorld's logo ({ mime, bytes }), or null: the one uploaded in Settings. */
export async function logoForVorld(ctx) {
  const revision = ctx.doc.logo_file;
  if (typeof revision === 'string' && /^[a-f0-9]{64}$/.test(revision)) {
    const file = logoPath(ctx, revision);
    if (fs.existsSync(file)) {
      const bytes = fs.readFileSync(file), mime = imageType(bytes);
      if (mime && mime.startsWith('image/')) return { mime, bytes };
    }
  }
  return null;
}
