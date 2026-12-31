// Kho nội dung. Mỗi lần lưu là thêm một dòng mới, dòng mới nhất của (loai, id) là bản đang dùng: không phải sửa dòng cũ trong BigQuery
// (chậm, có hạn mức) và có sẵn lịch sử sửa. KHO=tep thì chạy bằng tệp trên máy để thử, không cần Google Cloud.
import fs from 'node:fs'; import path from 'node:path';
const DS = process.env.BQ_DATASET || 'vrg_web', TEP = process.env.KHO === 'tep', DIR = process.env.KHO_DIR || 'kho-thu';
const LD = { fields: [['loai', 'STRING'], ['id', 'STRING'], ['luc', 'TIMESTAMP'], ['nguoi', 'STRING'], ['xoa', 'BOOL'], ['du_lieu', 'STRING']].map(([name, type]) => ({ name, type })) };
const LH = { fields: [['id', 'STRING'], ['luc', 'TIMESTAMP'], ['trang_thai', 'STRING'], ['du_lieu', 'STRING']].map(([name, type]) => ({ name, type })) };
let bq; const cl = async () => (bq ??= new (await import('@google-cloud/bigquery')).BigQuery({ location: process.env.BQ_LOCATION || 'asia-southeast1' }));
const f = (t) => path.join(DIR, t + '.ndjson');
const docTep = (t) => (fs.existsSync(f(t)) ? fs.readFileSync(f(t), 'utf8').split('\n').filter(Boolean).map((x) => JSON.parse(x)) : []);
const luc = (v) => (typeof v === 'string' ? v : v?.value ?? '');

export async function taoBang() {
  if (TEP) return fs.mkdirSync(DIR, { recursive: true });
  const d = (await cl()).dataset(DS); if (!(await d.exists())[0]) await d.create();
  if (!(await d.table('noi_dung').exists())[0]) await d.createTable('noi_dung', { schema: LD, clustering: { fields: ['loai', 'id'] } });
  if (!(await d.table('lien_he').exists())[0]) await d.createTable('lien_he', { schema: LH, clustering: { fields: ['id'] } });
}
async function them(bang, ds) {
  if (TEP) { fs.mkdirSync(DIR, { recursive: true }); return fs.appendFileSync(f(bang), ds.map((x) => JSON.stringify(x) + '\n').join('')); }
  for (let i = 0; i < ds.length; i += 50) await (await cl()).dataset(DS).table(bang).insert(ds.slice(i, i + 50));
}
async function hoi(sql, params) { return (await (await cl()).query({ query: sql.replaceAll('@@', `\`${DS}\``), params }))[0]; }
const moiNhat = (ds) => { const m = new Map(); for (const r of ds) { const k = (r.loai || '') + '|' + r.id, c = m.get(k); if (!c || c.luc <= r.luc) m.set(k, r); } return [...m.values()]; };

let nho = null, nhoLuc = 0, dang = null; const HAN = +(process.env.NHO_GIAY || 60) * 1000;
async function taiHet() {
  const r = TEP ? moiNhat(docTep('noi_dung')) : await hoi('select loai, id, format_timestamp("%FT%H:%M:%E3SZ", luc) luc, nguoi, xoa, du_lieu from @@.noi_dung where true qualify row_number() over (partition by loai, id order by luc desc) = 1');
  const m = new Map(); for (const x of r) if (!x.xoa) m.set(x.loai + '|' + x.id, { ...JSON.parse(x.du_lieu), id: x.id, _luc: luc(x.luc), _nguoi: x.nguoi, _loai: x.loai });
  nho = m; nhoLuc = Date.now(); return m;
}
// Hết hạn thì vẫn trả bản đang nhớ ngay, tải bản mới ở phía sau: người xem không phải chờ BigQuery
export async function het() {
  if (!nho) return (dang ??= taiHet().finally(() => { dang = null; }));
  if (Date.now() - nhoLuc > HAN && !dang) dang = taiHet().catch((e) => { console.error('tải lại kho', e.message); return nho; }).finally(() => { dang = null; });
  return nho;
}
export async function loai(l) { const o = []; for (const x of (await het()).values()) if (x._loai === l) o.push(x); return o; }
export async function lay(l, id) { return (await het()).get(l + '|' + id); }
export async function luu(l, ds, nguoi) {
  await het(); const t = new Date().toISOString(), r = ds.map(({ _luc, _nguoi, _loai, ...x }) => ({ loai: l, id: String(x.id), luc: t, nguoi, xoa: false, du_lieu: JSON.stringify(x) }));
  await them('noi_dung', r); for (const x of r) nho.set(l + '|' + x.id, { ...JSON.parse(x.du_lieu), id: x.id, _luc: t, _nguoi: nguoi, _loai: l });
}
export async function xoa(l, id, nguoi) { const c = await lay(l, id); if (!c) return false; const { _luc, _nguoi, _loai, ...x } = c; await them('noi_dung', [{ loai: l, id: String(id), luc: new Date().toISOString(), nguoi, xoa: true, du_lieu: JSON.stringify(x) }]); nho.delete(l + '|' + id); return true; }
export async function lichSu(l, id) {
  const r = TEP ? docTep('noi_dung').filter((x) => x.loai === l && x.id === String(id)).sort((a, b) => (a.luc < b.luc ? 1 : -1)).slice(0, 50)
    : await hoi('select format_timestamp("%FT%H:%M:%E3SZ", luc) luc, nguoi, xoa, du_lieu from @@.noi_dung where loai = @l and id = @id order by luc desc limit 50', { l, id: String(id) });
  return r.map((x) => ({ luc: luc(x.luc), nguoi: x.nguoi, xoa: x.xoa, du_lieu: JSON.parse(x.du_lieu) }));
}
export async function themLienHe(x) { await them('lien_he', [{ id: x.id, luc: new Date().toISOString(), trang_thai: x.trang_thai || 'moi', du_lieu: JSON.stringify(x) }]); }
export async function dsLienHe() {
  const r = TEP ? moiNhat(docTep('lien_he')) : await hoi('select id, format_timestamp("%FT%H:%M:%E3SZ", luc) luc, trang_thai, du_lieu from @@.lien_he where true qualify row_number() over (partition by id order by luc desc) = 1 order by luc desc limit 1000');
  return r.map((x) => ({ ...JSON.parse(x.du_lieu), id: x.id, trang_thai: x.trang_thai })).sort((a, b) => (a.gui_luc < b.gui_luc ? 1 : -1));
}
