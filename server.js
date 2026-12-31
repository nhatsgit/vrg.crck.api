import express from 'express'; import compression from 'compression'; import crypto from 'node:crypto'; import sanitize from 'sanitize-html';
import * as kho from './lib/kho.js'; import { dangNhap, can, cap, VAI } from './lib/phien.js'; import { luuTep, thuMuc, phatTep } from './lib/tep.js';
const app = express(), SX = process.env.NODE_ENV === 'production'; app.disable('x-powered-by'); app.set('trust proxy', 1); app.use(compression({ filter: (q, r) => !q.path.startsWith('/tep/') && compression.filter(q, r) }));
const NGUON = (process.env.NGUON_CHO_PHEP || 'http://localhost:4173').split(',').map((s) => s.trim()).filter(Boolean);
app.use((q, r, next) => {
  const o = q.get('origin'); if (o && NGUON.includes(o)) { r.set({ 'access-control-allow-origin': o, 'access-control-allow-headers': 'authorization,content-type,x-ten-tep', 'access-control-allow-methods': 'GET,POST', 'access-control-max-age': '86400' }); } r.vary('origin');
  r.set({ 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin' }); if (q.method === 'OPTIONS') return r.sendStatus(204); next();
});
app.use((q, r, next) => (q.path === '/api/qt/tai-tep' ? next() : express.json({ limit: '3mb' })(q, r, next)));
const w = (f) => (q, r, n) => Promise.resolve(f(q, r)).catch(n), sai = (m, ma = 400) => Object.assign(new Error(m), { ma });
const cat = (v, n) => String(v ?? '').trim().slice(0, n), bay = () => new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 19);
const bo = ({ _luc, _nguoi, _loai, ...x }) => x;
const demLan = new Map(); // giới hạn số lần theo địa chỉ mạng
const han = (n, phut) => (q, r, next) => { const k = q.path + '|' + q.ip, t = Date.now(), d = (demLan.get(k) || []).filter((x) => t - x < phut * 6e4); if (d.length >= n) return r.status(429).json({ loi: 'Thử lại sau ít phút' }); d.push(t); demLan.set(k, d); if (demLan.size > 5000) demLan.clear(); next(); };

app.get('/', (q, r) => r.json({ ten: 'vrg.crck.api', ok: true }));
async function congKhai() {
  const [bai, sp, dm, tk, nsp, bn] = await Promise.all(['bai', 'san_pham', 'danh_muc', 'tu_khoa', 'nhom_sp', 'banner'].map(kho.loai)), t = bay(), len = (b) => b.trang_thai === 'dang' && (b.ngay || '') <= t;
  const so = (x) => ({ ...bo(x), id: Number(x.id) });
  const d = { bai: bai.filter(len).map(bo), san_pham: sp.filter(len).map(bo), danh_muc: dm.map(so).sort((a, b) => a.id - b.id), tu_khoa: tk.map(so), nhom_sp: nsp.map(so).sort((a, b) => a.id - b.id), banner: Object.fromEntries(bn.map((b) => [b.id, b.ds])) };
  d.phien = crypto.createHash('sha1').update(JSON.stringify([bai.filter(len), sp.filter(len), dm, tk, nsp, bn].flat().map((x) => [x._loai, x.id, x._luc]).sort((a, b) => (a.join() < b.join() ? -1 : 1)))).digest('hex').slice(0, 12); return d;
}
app.get('/api/noi-dung', w(async (q, r) => r.set('cache-control', 'public, max-age=30').json(await congKhai())));
app.get('/api/phien', w(async (q, r) => r.set('cache-control', 'no-store').json({ phien: (await congKhai()).phien })));
app.get('/api/bai', w(async (q, r) => { const u = cat(q.query.duong_dan, 400), b = [...(await kho.loai('bai')), ...(await kho.loai('san_pham'))].find((x) => x.duong_dan === u && x.trang_thai === 'dang' && x.ngay <= bay()); b ? r.json(bo(b)) : r.status(404).json({ loi: 'Không có bài' }); }));
app.post('/api/lien-he', han(5, 10), w(async (q, r) => {
  const b = q.body || {}; if (b.website) return r.json({ ok: true }); // ô bẫy máy gửi thư rác
  const x = { ho_ten: cat(b.fullName, 200), email: cat(b.email, 200), dien_thoai: cat(b.phone, 60), tieu_de: cat(b.title || b.productName, 300), noi_dung: cat(b.content, 4000), don_vi: cat(b.selectedDepartment, 200), trang: cat(b.trang, 300), lang: b.lang === 'en' ? 'en' : 'vi' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x.email)) throw sai('Email không hợp lệ');
  await kho.themLienHe({ id: crypto.randomUUID(), gui_luc: new Date().toISOString(), ...x }); r.json({ ok: true });
}));

// ---------- quản trị ----------
app.get('/api/cau-hinh', (q, r) => r.json({ google: process.env.GOOGLE_CLIENT_ID || '', thu: !SX && process.env.DANG_NHAP_THU === '1' }));
app.post('/api/dang-nhap', han(20, 10), w(async (q, r) => r.json(await dangNhap(q.body?.credential))));
if (!SX && process.env.DANG_NHAP_THU === '1') app.post('/api/dang-nhap-thu', (q, r) => r.json({ phien: cap('thu@localhost', 'Người thử'), email: 'thu@localhost', ten: 'Người thử', vai: 'quan_tri' }));
const QT = express.Router(); app.use('/api/qt', can(), QT); QT.use((q, r, n) => { r.set('cache-control', 'no-store'); n(); });
const SACH = { allowedTags: [...sanitize.defaults.allowedTags, 'img', 'iframe', 'video', 'source', 'figure', 'figcaption', 'h1', 'h2', 'u', 's', 'del', 'ins', 'sup', 'sub'], allowedAttributes: { '*': ['style', 'class', 'align', 'title', 'dir'], a: ['href', 'target', 'rel', 'name'], img: ['src', 'srcset', 'sizes', 'alt', 'width', 'height', 'loading'], iframe: ['src', 'width', 'height', 'allow', 'allowfullscreen', 'frameborder'], video: ['src', 'controls', 'width', 'height', 'poster', 'preload'], source: ['src', 'type'], td: ['colspan', 'rowspan', 'width', 'valign'], th: ['colspan', 'rowspan', 'width'], table: ['border', 'cellpadding', 'cellspacing', 'width'], ol: ['start', 'type'] },
  allowedIframeHostnames: ['www.youtube.com', 'youtube.com', 'www.youtube-nocookie.com', 'player.vimeo.com', 'www.google.com', 'www.facebook.com', 'docs.google.com'], allowedSchemes: ['http', 'https', 'mailto', 'tel'], allowProtocolRelative: false };
// {{TEP}}, {{GOC}} là chỗ trống cho địa chỉ kho tệp, địa chỉ web: đổi tạm sang https khi lọc để không bị coi là đường dẫn lạ
const sachHtml = (h) => sanitize(String(h || '').replaceAll('{{TEP}}', 'https://tep.invalid').replaceAll('{{GOC}}', 'https://goc.invalid'), SACH).replaceAll('https://tep.invalid', '{{TEP}}').replaceAll('https://goc.invalid', '{{GOC}}');
const slug = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9_]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 150);
const tepHopLe = (f) => { f = String(f || '').trim(); if (!f) return null; if (!/^\d{4}\/\d\d\/[^\s"'<>\\]+$/.test(f) || f.includes('..')) throw sai('Đường dẫn tệp không hợp lệ: ' + f.slice(0, 80)); return f; };
const lienKet = (u) => { u = cat(u, 600); if (u && !/^(https?:\/\/|\{\{(GOC|TEP)\}\}\/|\/)/.test(u)) throw sai('Liên kết phải bắt đầu bằng https://'); return u; };

QT.get('/tat-ca', w(async (q, r) => { const o = {}; for (const l of ['bai', 'san_pham', 'danh_muc', 'tu_khoa', 'nhom_sp', 'banner']) o[l] = (await kho.loai(l)).map((x) => (l === 'bai' || l === 'san_pham' ? { ...x, noi_dung: undefined } : x)); o.nguoi = q.nguoi; r.json(o); }));
QT.get('/muc', w(async (q, r) => { const x = await kho.lay(q.query.loai === 'san_pham' ? 'san_pham' : 'bai', cat(q.query.id, 80)); x ? r.json(x) : r.status(404).json({ loi: 'Không còn bài này' }); }));
QT.post('/muc', w(async (q, r) => {
  const b = q.body || {}, l = b.loai === 'san_pham' ? 'san_pham' : 'bai', cu = b.id ? await kho.lay(l, cat(b.id, 80)) : null; if (b.id && !cu) throw sai('Không còn bài này', 404);
  if (cu && b._luc !== cu._luc) throw sai(`${cu._nguoi} vừa sửa bài này. Tải lại để thấy bản mới, tránh ghi đè.`, 409);
  const lang = b.lang === 'en' ? 'en' : 'vi', td = cat(b.tieu_de, 300); if (!td) throw sai('Nhập tiêu đề');
  const s = slug(b.slug || td); if (!s) throw sai('Đường dẫn bài không hợp lệ'); const dd = (lang === 'en' ? '/en' : '') + (l === 'san_pham' ? '/product/' : '/') + s + '/';
  const RIENG = ['category', 'tag', 'product', 'product-category', 'en', 'gioi-thieu', 'lien-he-2', 'lien-he', 'san-pham', 'tim-kiem', 'quan-tri', 'tai-san', 'about-crck', 'search', 'cong-bo-thong-tin', 'truyen-thong', 'announcement'];
  // Bài cũ giữ nguyên đường dẫn gốc (kể cả có dấu _): đổi là mất liên kết đã chia sẻ
  const giu = cu && (!b.slug || b.slug === cu.slug), duong = giu ? cu.duong_dan : dd; if (!giu && l === 'bai' && RIENG.includes(s)) throw sai('Đường dẫn này trùng với trang có sẵn, đổi tên khác');
  if ([...(await kho.loai('bai')), ...(await kho.loai('san_pham'))].some((x) => x.duong_dan === duong && !(x._loai === l && x.id === cu?.id))) throw sai('Đã có bài dùng đường dẫn này, sửa ô Đường dẫn');
  const ngay = /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(b.ngay || '') ? (b.ngay + ':00').slice(0, 19) : cu?.ngay || bay();
  const x = { ...(cu || {}), id: cu?.id || crypto.randomUUID(), loai: l, lang, tieu_de: td, slug: giu ? cu.slug : s, duong_dan: duong, tom_tat: cat(b.tom_tat, 1000), noi_dung: sachHtml(b.noi_dung), ngay, sua_luc: bay(), anh: tepHopLe(b.anh), trang_thai: b.trang_thai === 'dang' ? 'dang' : 'nhap', nhom: b.nhom || cu?.nhom || 0 };
  if (l === 'bai') {
    const dm = new Map((await kho.loai('danh_muc')).map((d) => [Number(d.id), d])); x.danh_muc = [...new Set((b.danh_muc || []).map(Number))].filter((i) => dm.get(i)?.lang === lang); if (x.trang_thai === 'dang' && !x.danh_muc.length) throw sai('Chọn ít nhất một danh mục rồi mới đăng');
    const tk = await kho.loai('tu_khoa'), moi = []; x.tu_khoa = []; for (const t of (b.tu_khoa || []).slice(0, 20)) { const ten = cat(t, 80); if (!ten) continue; let c = [...tk, ...moi].find((y) => y.lang === lang && y.ten.toLowerCase() === ten.toLowerCase()); if (!c) { const g = slug(ten); if (!g) continue; c = { id: String(Date.now() + moi.length), lang, ten, slug: g, duong_dan: `${lang === 'en' ? '/en' : ''}/tag/${g}/` }; moi.push(c); } x.tu_khoa.push(Number(c.id)); } if (moi.length) await kho.luu('tu_khoa', moi, q.nguoi.email);
    x.tep = tepHopLe(b.tep); x.video = lienKet(b.video) || null; x.bo_anh = (b.bo_anh || []).slice(0, 100).map(tepHopLe).filter(Boolean); x.lien_ket = (b.lien_ket || []).slice(0, 20).map((k) => ({ ten: cat(k.ten, 200), url: lienKet(k.url) })).filter((k) => k.url).map((k) => ({ ...k, ten: k.ten || k.url.split('/').filter(Boolean).pop().slice(0, 200) }));
  } else { x.anh_sp = (b.anh_sp || []).slice(0, 40).map((a) => ({ anh: tepHopLe(a.anh), video: lienKet(a.video) })).filter((a) => a.anh); x.nhom_sp = Number(b.nhom_sp) || 0; x.thu_tu = Number(b.thu_tu) || 0; const n = await kho.lay('nhom_sp', x.nhom_sp); if (n?.lang !== lang) throw sai('Chọn nhóm sản phẩm'); }
  await kho.luu(l, [x], q.nguoi.email); r.json({ ok: true, muc: await kho.lay(l, x.id) });
}));
QT.post('/xoa', w(async (q, r) => { const l = q.body?.loai === 'san_pham' ? 'san_pham' : 'bai'; if (!(await kho.xoa(l, cat(q.body?.id, 80), q.nguoi.email))) throw sai('Không còn bài này', 404); r.json({ ok: true }); }));
QT.get('/lich-su', w(async (q, r) => r.json(await kho.lichSu(q.query.loai === 'san_pham' ? 'san_pham' : 'bai', cat(q.query.id, 80)))));
QT.post('/banner', w(async (q, r) => { const l = q.body?.lang === 'en' ? 'en' : 'vi', ds = (q.body?.ds || []).slice(0, 20).map((s) => ({ anh: tepHopLe(s.anh), tieu_de: cat(s.tieu_de, 300), mo_ta: cat(s.mo_ta, 1000), link: lienKet(s.link), video: lienKet(s.video) })).filter((s) => s.anh); if (!ds.length) throw sai('Cần ít nhất một ảnh'); await kho.luu('banner', [{ id: l, ds }], q.nguoi.email); r.json({ ok: true }); }));
QT.post('/tai-tep', express.raw({ type: () => true, limit: '31mb' }), w(async (q, r) => { if (!Buffer.isBuffer(q.body) || !q.body.length) throw sai('Tệp rỗng'); r.json(await luuTep(decodeURIComponent(q.get('x-ten-tep') || ''), q.body)); }));
QT.get('/lien-he', w(async (q, r) => r.json(await kho.dsLienHe())));
QT.post('/lien-he', w(async (q, r) => { const x = (await kho.dsLienHe()).find((y) => y.id === q.body?.id); if (!x) throw sai('Không thấy thư', 404); await kho.themLienHe({ ...x, trang_thai: q.body.xong ? 'xong' : 'moi', xu_ly: q.nguoi.email }); r.json({ ok: true }); }));
QT.get('/tai-khoan', can('quan_tri'), w(async (q, r) => r.json((await kho.loai('tai_khoan')).map(bo))));
QT.post('/tai-khoan', can('quan_tri'), w(async (q, r) => { const e = cat(q.body?.email, 200).toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw sai('Email không hợp lệ'); if (!VAI[q.body?.vai]) throw sai('Chọn quyền'); await kho.luu('tai_khoan', [{ id: e, email: e, ten: cat(q.body.ten, 120), vai: q.body.vai, dang_dung: q.body.dang_dung !== false }], q.nguoi.email); r.json({ ok: true }); }));
app.use('/tep', process.env.GCS_BUCKET ? w(phatTep) : express.static(thuMuc));
app.use((q, r) => r.status(404).json({ loi: 'Không có đường này' }));
app.use((e, q, r, n) => { const ma = e.ma || e.status || 500; if (ma >= 500) console.error(q.method, q.path, e); r.status(ma).json({ loi: ma >= 500 ? 'Máy chủ gặp lỗi, thử lại sau' : e.type === 'entity.too.large' ? 'Tệp quá lớn, tối đa 31 MB' : e.message }); });
const C = +(process.env.PORT || 8080); await kho.taoBang(); app.listen(C, () => { console.log('Chạy cổng', C); kho.het().catch((e) => console.error('nạp kho', e.message)); });
