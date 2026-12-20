# Hướng dẫn Deploy `3DO Money` lên Render + Aiven PostgreSQL

Tài liệu này hướng dẫn từng bước đưa **3DO Money** (by **3DO TECH**) lên **Render** (Web Service Node.js) kết hợp **Aiven PostgreSQL** miễn phí.

> **Lưu ý quan trọng khi chọn Render Free vs Cloudflare Workers:**
> - **Render Free + Aiven PostgreSQL Free:** Dễ quản lý database PostgreSQL chuẩn, dễ backup/xem bảng bằng DBeaver/pgAdmin, chạy tốt. **Nhược điểm:** gói Render Free **tự ngủ sau 15 phút không có truy cập** (request đầu tiên thức dậy mất ~20–40 giây → có thể làm iOS/Android/SePay timeout nếu không ping giữ warm).
> - **Khuyến nghị thương mại:**
>   - Giai đoạn test/trải nghiệm: dùng Render Free + thiết lập **cron-job.org / UptimeRobot ping `GET /health` mỗi 10 phút**.
>   - Khi có khách trả tiền: nâng Render **Starter ($7/tháng)** để luôn bật 24/7, hoặc chạy song song trên **Cloudflare Workers + D1** (không bao giờ ngủ).

---

## Kiến trúc chạy trên Render + Aiven

```text
iOS 27 / Android / SePay / Casso / Zalo Webhook
                    │
                    ▼ (HTTPS)
     Render Web Service (Node.js 22)
     ├── /api/* & /health  ──► Hono API (src/index.ts)
     └── /*                ──► React + Ant Design SPA (dist-client/)
                    │
                    ▼ (SSL)
     Aiven PostgreSQL (pg-adapter.ts · pool max: 10)
```

- Khi khởi động, `src/server.ts` **tự động chạy** `migrations-pg/0001_init.sql` (an toàn idempotent `CREATE TABLE IF NOT EXISTS`, không cần gõ SQL bằng tay).
- Toàn bộ `src/index.ts` dùng chung cho cả Cloudflare Workers (D1) lẫn Render (PostgreSQL).

---

## Bước 1: Tạo PostgreSQL miễn phí trên Aiven (`aiven.io`)

1. Truy cập [https://console.aiven.io](https://console.aiven.io) và đăng nhập (hoặc tạo tài khoản miễn phí, **không yêu cầu thẻ thanh toán** cho gói Free).
2. Bấm **Create service**:
   - **Service type:** chọn **PostgreSQL**
   - **Cloud provider & Region:** chọn region gần Việt Nam nhất có sẵn gói Free (VD: `DigitalOcean — Singapore` hoặc `AWS — Singapore`).
   - **Plan:** chọn **Free** (1 CPU, 1 GB RAM, 1–5 GB disk tùy thời điểm Aiven cấp).
   - **Service name:** đặt tên `3do-money-db`.
3. Bấm **Create service** và chờ khoảng 2–5 phút đến khi trạng thái chuyển sang **Running**.
4. Vào tab **Overview** của service `3do-money-db`:
   - Copy **Service URI** (dạng `postgres://avnadmin:...@3do-money-db-xxx.aivencloud.com:12345/defaultdb?sslmode=require`) → đây là biến **`DATABASE_URL`**.
   - *(Khuyến nghị bảo mật cao)* Bấm **Download CA certificate** (`ca.pem`), mở bằng Notepad và copy toàn bộ nội dung (`-----BEGIN CERTIFICATE-----...-----END CERTIFICATE-----`) để dán vào biến **`DATABASE_CA_CERT`**.
     - *Nếu không điền `DATABASE_CA_CERT`, code vẫn tự kết nối SSL tới Aiven (`rejectUnauthorized: false`).*
5. **Lưu ý giới hạn kết nối:** Gói Aiven Free thường giới hạn ~20 connection. Code trong `src/db/pg-adapter.ts` đã cấu hình sẵn `max: 10` để luôn an toàn.

---

## Bước 2: Đẩy mã nguồn lên GitHub

1. Kiểm tra file `.gitignore` đã loại trừ: `node_modules/`, `dist/`, `dist-client/`, `dist-server/`, `.wrangler/`, `.dev.vars`. **Tuyệt đối không commit `.dev.vars` lên GitHub.**
2. Chạy lệnh đẩy code lên repository GitHub của bạn:
   ```powershell
   git init
   git add .
   git commit -m "feat: 3DO Money commercial UI and Render + Aiven Postgres support"
   git branch -M main
   git remote add origin https://github.com/<tai-khoan-cua-ban>/3do-money.git
   git push -u origin main
   ```

---

## Bước 3: Deploy Web Service lên Render (`render.com`)

Bạn có thể chọn **1 trong 2 cách** bên dưới:

### Cách A: Deploy nhanh bằng Blueprint (`render.yaml` có sẵn)
1. Đăng nhập [https://dashboard.render.com](https://dashboard.render.com).
2. Bấm **New +** → **Blueprint**.
3. Kết nối repository GitHub vừa đẩy. Render tự đọc file [render.yaml](./render.yaml) và điền sẵn toàn bộ cấu hình:
   - `runtime: node`, `region: singapore`, `plan: free`
   - `buildCommand: npm install --include=dev && npm run build:render`
   - `startCommand: npm run start:render`
   - `healthCheckPath: /health`
   - Tự sinh sẵn `APP_ENCRYPTION_KEY` ngẫu nhiên mạnh.
4. Điền **`DATABASE_URL`** (Service URI từ Aiven ở Bước 1) và tùy chọn **`DATABASE_CA_CERT`** (nội dung file `ca.pem`).
5. Bấm **Apply**.

### Cách B: Tạo Web Service thủ công
1. Bấm **New +** → **Web Service** → chọn repo GitHub.
2. Điền đúng các trường sau:

| Trường | Giá trị |
| :--- | :--- |
| **Name** | `3do-money` |
| **Region** | `Singapore (Southeast Asia)` |
| **Branch** | `main` |
| **Runtime** | `Node` |
| **Build Command** | `npm install --include=dev && npm run build:render` |
| **Start Command** | `npm run start:render` |
| **Instance Type** | `Free` (hoặc `Starter` $7/tháng khi chạy thương mại 24/7) |
| **Health Check Path** | `/health` |

3. Thêm các **Environment Variables**:

| Biến môi trường | Giá trị | Bắt buộc |
| :--- | :--- | :---: |
| `NODE_ENV` | `production` | Có |
| `NODE_VERSION` | `22.12.0` | Có |
| `APP_NAME` | `3DO Money` | Có |
| `DATABASE_URL` | `postgres://avnadmin:...@...aivencloud.com:.../defaultdb?sslmode=require` | Có |
| `APP_ENCRYPTION_KEY` | Chuỗi bí mật ngẫu nhiên dài >= 32 ký tự *(không đổi sau khi đã lưu Bot Token!)* | Có |
| `DATABASE_CA_CERT` | Nội dung file `ca.pem` từ Aiven (xác thực SSL chặt chẽ) | Tùy chọn |
| `ADMIN_EMAIL` | Email tài khoản Super Admin mặc định (mặc định `admin@3dotech.vn`) | Tùy chọn |
| `ADMIN_PASSWORD` | Mật khẩu Super Admin mặc định (mặc định `3DoTech@2026#Root`) | Tùy chọn |

> **Cảnh báo bảo mật:** Hãy lưu riêng giá trị `APP_ENCRYPTION_KEY` vào trình quản lý mật khẩu của công ty. Nếu mất hoặc thay đổi `APP_ENCRYPTION_KEY`, toàn bộ **Bot Token Zalo** đã mã hóa trong PostgreSQL sẽ không thể giải mã được và chủ quán phải dán lại token.

4. Bấm **Create Web Service** và theo dõi mục **Logs**. Thành công khi thấy:
   ```text
   [INFO] Da dong bo schema PostgreSQL (migrations-pg/0001_init.sql).
   [INFO] 3DO Money (Render/Node) dang chay tai http://0.0.0.0:10000
   ```

---

## Bước 4: Kiểm tra & kích hoạt sau khi deploy

1. Mở `https://<ten-app>.onrender.com/health` → phải trả về `{"ok":true}`.
2. Đăng nhập **Quản trị hệ thống (Super Admin)** tại `https://<ten-app>.onrender.com/login`:
   - **Email mặc định:** `admin@3dotech.vn`
   - **Mật khẩu mặc định:** `3DoTech@2026#Root`
   - *(Khuyến nghị: vào **Tài khoản & Gói dịch vụ** đổi mật khẩu ngay sau lần đăng nhập đầu tiên, hoặc ghi đè bằng biến môi trường `ADMIN_EMAIL` / `ADMIN_PASSWORD`.)*
   - Sau khi đăng nhập, menu **Quản trị hệ thống** (`/admin`) sẽ xuất hiện để xem thống kê người dùng, tỉ lệ kích hoạt, khóa/mở khóa và hủy/khôi phục tài khoản.
3. Mở `https://<ten-app>.onrender.com/register` → tạo tài khoản khách hàng **Đăng ký trải nghiệm miễn phí** (mật khẩu gồm chữ hoa, thường, số, ký tự đặc biệt).
3. Tạo cửa hàng mới → vào tab **Bot & Nhóm Zalo** → dán Bot Token:
   - Vì đang chạy trên `https://` công khai, hệ thống sẽ **tự động đăng ký Zalo Webhook** (`https://<ten-app>.onrender.com/api/webhooks/zalo/<botId>`).
4. Vào tab **Thông tin & Kết nối** để copy các URL production cập nhật vào:
   - **iOS 27 Shortcuts:** `https://<ten-app>.onrender.com/api/ingest/ios`
   - **Android (MacroDroid):** `https://<ten-app>.onrender.com/api/ingest/android`
   - **SePay Webhook:** `https://<ten-app>.onrender.com/api/webhooks/sepay/<shopId>`
   - **Casso Webhook v2:** `https://<ten-app>.onrender.com/api/webhooks/casso/<shopId>`

---

## Bước 5: Giữ server luôn thức (chống ngủ trên gói Render Free)

Nếu bạn đang dùng gói **Render Free**:
1. Đăng ký miễn phí [https://cron-job.org](https://cron-job.org) hoặc [https://uptimerobot.com](https://uptimerobot.com).
2. Tạo monitor/job gọi **`GET https://<ten-app>.onrender.com/health`** mỗi **10 phút**.
3. Khi dự án có khách hàng thương mại trả phí, nâng cấp Render lên **Starter ($7/tháng)** để có tài nguyên riêng và không cần ping giữ warm.

---

## Xử lý lỗi thường gặp

| Triệu chứng | Nguyên nhân & Cách khắc phục |
| :--- | :--- |
| `[LOI] Thieu bien moi truong DATABASE_URL` | Chưa nhập `DATABASE_URL` trong mục **Environment** trên Render. |
| `self signed certificate in certificate chain` | Dán sai hoặc thiếu dòng đầu/cuối `DATABASE_CA_CERT`. Xóa `DATABASE_CA_CERT` để dùng chế độ mặc định, hoặc dán nguyên văn nội dung `ca.pem` từ Aiven. |
| `403 CSRF origin mismatch` | Đảm bảo truy cập đúng URL HTTPS của Render (không dùng proxy trung gian ghi đè sai `X-Forwarded-Proto` / `Host`). |
| `Too many connections` trên Aiven | Đảm bảo chỉ có 1 instance Web Service kết nối gói Free Aiven (code đã giới hạn `max: 10`). |
| Build lỗi phiên bản Node | Kiểm tra đã đặt biến `NODE_VERSION=22.12.0` trên Render. |
| Đổi tên miền (Custom Domain) | Sau khi gắn domain riêng trên Render (VD: `money.3dotech.vn`), bấm **Kích hoạt Webhook** lại cho từng Bot Zalo và cập nhật URL trong iOS/Android/SePay/Casso. |
