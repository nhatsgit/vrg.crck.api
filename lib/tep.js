// Ảnh, PDF, video. Ảnh thu về tối đa 1920 điểm trước khi lưu: web cũ có ảnh 9.504 điểm, điện thoại tải rất chậm.
import path from 'node:path'; import fs from 'node:fs'; import crypto from 'node:crypto'; import sharp from 'sharp';
const BK = process.env.GCS_BUCKET, DIR = path.join(process.env.KHO_DIR || 'kho-thu', 'tep');
const DUOC = { pdf: 'application/pdf', mp4: 'video/mp4', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };
const DAU = { pdf: (b) => b.subarray(0, 5).toString() === '%PDF-', mp4: (b) => b.subarray(4, 8).toString() === 'ftyp' };
let gcs; const kho = async () => (gcs ??= new (await import('@google-cloud/storage')).Storage()).bucket(BK);
export const thuMuc = DIR;
// Kho Google để kín (chính sách tổ chức không cho mở công khai), tệp phát qua đường /tep của máy chủ này. Có hỗ trợ tua video.
export async function phatTep(q, r) {
  let k; try { k = decodeURIComponent(q.path.slice(1)); } catch { return r.sendStatus(400); }
  if (!/^\d{4}\/\d\d\/[^\\]+$/.test(k) || k.includes('..')) return r.sendStatus(404);
  const f = (await kho()).file(k); let m; try { [m] = await f.getMetadata(); } catch (e) { return r.sendStatus(e.code === 404 ? 404 : 502); }
  const n = Number(m.size), et = `"${m.md5Hash || m.etag}"`; r.set({ 'content-type': DUOC[path.extname(k).slice(1).toLowerCase()] || 'application/octet-stream', 'cache-control': 'public, max-age=31536000, immutable', 'accept-ranges': 'bytes', etag: et, 'access-control-allow-origin': '*', 'content-security-policy': "default-src 'none'" });
  if (q.get('if-none-match') === et) return r.sendStatus(304);
  const g = /^bytes=(\d*)-(\d*)$/.exec(q.get('range') || ''); let a = 0, z = n - 1;
  if (g && (g[1] || g[2])) { a = g[1] ? +g[1] : Math.max(0, n - +g[2]); z = g[1] && g[2] ? Math.min(+g[2], n - 1) : n - 1; if (a > z) return r.status(416).set('content-range', `bytes */${n}`).end(); r.status(206).set('content-range', `bytes ${a}-${z}/${n}`); }
  r.set('content-length', String(z - a + 1)); if (q.method === 'HEAD') return r.end();
  f.createReadStream(g ? { start: a, end: z } : {}).on('error', () => r.destroy()).pipe(r);
}
export async function luuTep(ten, buf) {
  let duoi = path.extname(ten).slice(1).toLowerCase(); if (!DUOC[duoi]) throw Object.assign(new Error('Chỉ nhận ảnh JPG, PNG, WEBP, GIF, tệp PDF và video MP4'), { ma: 400 });
  if (DAU[duoi] && !DAU[duoi](buf)) throw Object.assign(new Error('Tệp không đúng định dạng ' + duoi.toUpperCase()), { ma: 400 });
  if (['jpg', 'jpeg', 'png', 'webp'].includes(duoi)) {
    try { const a = sharp(buf, { limitInputPixels: 120e6 }).rotate().resize({ width: 1920, height: 1920, fit: 'inside', withoutEnlargement: true }); buf = await (duoi === 'png' ? a.png({ compressionLevel: 9, palette: true }) : duoi === 'webp' ? a.webp({ quality: 82 }) : a.jpeg({ quality: 82, mozjpeg: true })).toBuffer(); }
    catch { throw Object.assign(new Error('Tệp ảnh bị hỏng hoặc không đúng định dạng'), { ma: 400 }); }
  }
  const goc = path.basename(ten, path.extname(ten)).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'tep';
  const n = new Date(), k = `${n.getFullYear()}/${String(n.getMonth() + 1).padStart(2, '0')}/${goc}-${crypto.randomBytes(3).toString('hex')}.${duoi}`;
  if (BK) await (await kho()).file(k).save(buf, { contentType: DUOC[duoi], resumable: false, metadata: { cacheControl: 'public, max-age=31536000, immutable' } });
  else { const f = path.join(DIR, k); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, buf); }
  return { tep: k, kich_co: buf.length };
}
