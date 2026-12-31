// Nạp nội dung gốc (tệp du-lieu/noi_dung.json của repo vrg) vào kho. Chỉ chạy một lần khi kho còn trống: node cong-cu/nap.mjs <tệp>
import fs from 'node:fs'; import * as kho from '../lib/kho.js';
const d = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), ng = 'nap-tu-web-cu'; await kho.taoBang();
if ((await kho.loai('bai')).length && !process.argv.includes('--de')) { console.error('Kho đã có bài, không nạp đè'); process.exit(1); }
for (const l of ['danh_muc', 'tu_khoa', 'nhom_sp', 'bai', 'san_pham']) { await kho.luu(l, d[l], ng); console.log(l, d[l].length); }
await kho.luu('banner', Object.entries(d.banner).map(([id, ds]) => ({ id, ds })), ng); console.log('xong');
