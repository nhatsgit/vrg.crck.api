// Đăng nhập trang quản trị bằng Google, chỉ người có trong danh sách. Phiên là chuỗi ký HMAC, hết hạn sau 12 giờ.
import crypto from 'node:crypto'; import { OAuth2Client } from 'google-auth-library'; import * as kho from './kho.js';
const KHOA = process.env.PHIEN_KHOA || (process.env.NODE_ENV === 'production' ? '' : 'chi-de-thu-tren-may'), CID = process.env.GOOGLE_CLIENT_ID || '';
if (!KHOA) throw new Error('Thiếu biến PHIEN_KHOA');
const GOC = () => (process.env.QUAN_TRI_EMAIL || '').toLowerCase().split(/[,;\s]+/).filter(Boolean), ky = (s) => crypto.createHmac('sha256', KHOA).update(s).digest('base64url');
export const VAI = { quan_tri: 'Quản trị', bien_tap: 'Biên tập' };
export async function vaiCua(email) { email = email.toLowerCase(); if (GOC().includes(email)) return 'quan_tri'; const t = await kho.lay('tai_khoan', email); return t && t.dang_dung !== false && VAI[t.vai] ? t.vai : null; }
export function cap(email, ten) { const p = Buffer.from(JSON.stringify({ e: email.toLowerCase(), t: ten, h: Date.now() + 12 * 36e5 })).toString('base64url'); return p + '.' + ky(p); }
export async function dangNhap(credential) {
  if (!CID) throw Object.assign(new Error('Máy chủ chưa khai mã đăng nhập Google'), { ma: 503 });
  let p; try { p = (await new OAuth2Client(CID).verifyIdToken({ idToken: String(credential || ''), audience: CID })).getPayload(); } catch { throw Object.assign(new Error('Đăng nhập Google không hợp lệ, thử lại'), { ma: 401 }); }
  if (!p.email_verified) throw Object.assign(new Error('Email Google chưa xác minh'), { ma: 403 });
  const vai = await vaiCua(p.email); if (!vai) throw Object.assign(new Error('Tài khoản này chưa được cấp quyền quản trị web'), { ma: 403 });
  return { phien: cap(p.email, p.name || p.email), email: p.email, ten: p.name || p.email, vai };
}
export const can = (...vai) => async (q, r, next) => {
  try {
    const [p, k] = String(q.get('authorization') || '').replace(/^Bearer /, '').split('.'); const h = p && k ? ky(p) : '';
    if (!h || h.length !== k.length || !crypto.timingSafeEqual(Buffer.from(h), Buffer.from(k))) return r.status(401).json({ loi: 'Chưa đăng nhập' });
    const d = JSON.parse(Buffer.from(p, 'base64url')); if (d.h < Date.now()) return r.status(401).json({ loi: 'Phiên đã hết hạn, đăng nhập lại' });
    const v = await vaiCua(d.e); if (!v) return r.status(403).json({ loi: 'Tài khoản đã bị khóa' }); if (vai.length && !vai.includes(v)) return r.status(403).json({ loi: 'Việc này chỉ Quản trị làm được' });
    q.nguoi = { email: d.e, ten: d.t, vai: v }; next();
  } catch (e) { next(e); }
};
