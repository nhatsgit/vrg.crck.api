# vrg.crck.api

Máy chủ của web vrg-crck.com: Node.js trên Cloud Run, nội dung trong BigQuery, ảnh và tệp trong Cloud Storage. Giao diện ở repo `vrg`.

- `server.js` các đường API. Công khai: `/api/noi-dung`, `/api/phien`, `/api/bai`, `/api/lien-he`, `/tep/...`. Quản trị: `/api/qt/...` (đăng nhập Google).
- `lib/kho.js` đọc ghi BigQuery. Mỗi lần lưu thêm một dòng, dòng mới nhất là bản đang dùng.
- `lib/tep.js` nhận tệp, thu ảnh về tối đa 1920 điểm, phát tệp. `lib/phien.js` đăng nhập, phân quyền.

Biến môi trường: `BQ_DATASET`, `BQ_LOCATION`, `GCS_BUCKET`, `GOOGLE_CLIENT_ID`, `QUAN_TRI_EMAIL`, `NGUON_CHO_PHEP`, `PHIEN_KHOA` (Secret Manager). Không ghi giá trị thật vào repo.

Thử trên máy: `node thu/thu.mjs ../vrg/du-lieu/noi_dung.json`

## Triển khai

Đẩy lên nhánh `main` là Cloud Build tự dựng và chạy bản mới trên Cloud Run (`cloudbuild.yaml`, nối từ 31/12/2026).
Biến môi trường và khóa bí mật đặt trên Cloud Run, không nằm trong mã nguồn.
