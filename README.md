# 3DO Money — by 3DO TECH

Hệ thống SaaS đa cửa hàng giúp tự động đọc biến động số dư miễn phí từ **iOS 27 Shortcuts** (và dự phòng qua **SePay / Casso Webhook**) rồi bắn thông báo chuẩn đẹp vào nhóm Zalo thông qua **Zalo Bot Platform** (`bot.zaloplatforms.com`) theo mô hình **BYOB (Bring Your Own Bot)**.

## Kiến trúc 0đ

- **Runtime & Web Dashboard:** Cloudflare Workers + Hono + TypeScript (`hono/jsx` SSR)
- **Database:** Cloudflare D1 (SQLite serverless)
- **Đầu vào chính:** iOS 27 Shortcuts (*Notification* automation trigger) → `POST /api/ingest/ios`
- **Đầu vào dự phòng:** SePay Webhook (`POST /api/webhooks/sepay/:shopId`) & Casso Webhook v1/v2 (`POST /api/webhooks/casso/:shopId`)
- **Đầu ra:** Zalo Bot API (`https://bot-api.zaloplatforms.com/bot<TOKEN>/sendMessage`)

## Cài đặt & chạy Local

### Chạy bằng Docker 1 chạm trên Windows (Khuyên dùng nếu `workerd` lỗi trên Windows)

Nếu chạy `npm run dev` trực tiếp trên Windows gặp lỗi `workerd` (`std::terminate()`), bạn chỉ cần nhấp đúp file **`start-docker.bat`** (hoặc chạy `.\start-docker.bat`):

- Tự động tạo `.dev.vars` mặc định nếu chưa có.
- Tự mở **Docker Desktop** nếu chưa chạy và chờ Docker sẵn sàng.
- Build container Linux (`node:22-bookworm-slim`), tự chạy `wrangler d1 migrations apply --local` và khởi động server tại `http://localhost:8787`.

### Chạy trực tiếp bằng Node.js

1. Cài dependencies:
   ```powershell
   npm install
   ```
2. Tạo file biến môi trường local từ mẫu:
   ```powershell
   Copy-Item .dev.vars.example .dev.vars
   ```
   Sửa `APP_ENCRYPTION_KEY` trong `.dev.vars` thành chuỗi bí mật ngẫu nhiên dài tối thiểu 32 ký tự.
3. Chạy migration D1 local:
   ```powershell
   npm run db:migrate:local
   ```
4. Chạy dev server:
   ```powershell
   npm run dev
   ```
5. Kiểm tra test & typecheck:
   ```powershell
   npm run typecheck
   npm test
   ```

## Deploy lên Render + Aiven PostgreSQL

Xem hướng dẫn chi tiết từng bước tại [DEPLOY_RENDER_AIVEN.md](./DEPLOY_RENDER_AIVEN.md) (kèm file [render.yaml](./render.yaml) deploy nhanh bằng Blueprint và schema PostgreSQL tại `migrations-pg/0001_init.sql`).

## Deploy lên Cloudflare (Miễn phí)

1. Đăng nhập Wrangler & tạo database D1:
   ```powershell
   npx wrangler login
   npx wrangler d1 create bao-tien-ve-db
   ```
2. Copy `database_id` vừa tạo vào `wrangler.jsonc`.
3. Đặt secret mã hóa Bot Token:
   ```powershell
   npx wrangler secret put APP_ENCRYPTION_KEY
   ```
4. Chạy migration production & deploy:
   ```powershell
   npm run db:migrate:remote
   npm run deploy
   ```

## Tài khoản Quản trị hệ thống mặc định (Super Admin)

Hệ thống tự động khởi tạo (seed) tài khoản Super Admin mặc định nếu chưa tồn tại (idempotent, không ghi đè mật khẩu nếu đã tồn tại):

- **Email mặc định:** `admin@3dotech.vn`
- **Mật khẩu mặc định:** `3DoTech@2026#Root`
- **Trang quản trị:** `/admin` (menu **Quản trị hệ thống**, chỉ hiển thị với tài khoản `role = 'admin'`)
- **Chức năng:** xem thống kê tăng trưởng & tỉ lệ hoạt động/kích hoạt/kết nối Bot Zalo/tỉ lệ khóa-hủy, lọc theo ngày tham gia, xem chi tiết cửa hàng & nhật ký hoạt động, đổi gói/vai trò, khóa/mở khóa, hủy/khôi phục và xóa vĩnh viễn tài khoản đã hủy.

> **Bảo mật:** Có thể ghi đè qua biến môi trường `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` và nên **đổi mật khẩu ngay sau lần đăng nhập đầu tiên**.

## Hướng dẫn cấu hình nhanh cho chủ cửa hàng

### 1. Tạo Zalo Bot & liên kết nhóm
1. Truy cập [bot.zaloplatforms.com](https://bot.zaloplatforms.com) (hoặc Mini App *Zalo Bot Creator*), tạo bot mới và copy **Bot Token**.
2. Trong Dashboard 3DO Money → vào cửa hàng → tab **Bot & Nhóm Zalo**, dán Bot Token và lưu (nếu đang chạy trên domain `https://`, hệ thống tự động đăng ký Webhook).
3. Mời bot vào nhóm Zalo của cửa hàng (trưởng nhóm bấm xác nhận thêm bot).
4. Trong Dashboard → Mục **2. Nhóm Zalo nhận thông báo**, tạo nhóm mới (nhóm thu ngân nên bật *Báo tiền vào* và tắt *Hiển thị số dư*). Hệ thống cấp mã 6 số (VD: `482910`).
5. Nhắn `@<tên-bot> 482910` trong nhóm Zalo đó → Bot tự động nhận `chat_id` và xác nhận liên kết thành công.

### 2. Cấu hình iOS 27 Shortcuts (0đ)
1. Bật thông báo biến động số dư trong app ngân hàng (VCB Digibank, MB, Techcombank, BIDV, ACB, TPBank, VPBank, MoMo...).
2. Vào **Cài đặt > Thông báo > [App Ngân hàng] > Hiển thị bản xem trước (Show Previews)** → chọn **Luôn luôn (Always)** để iOS đọc được nội dung ngay cả khi khóa màn hình.
3. Mở app **Phím tắt (Shortcuts) > Tự động hóa (Automation) > `+` > Thông báo (Notification)**:
   - Chọn ứng dụng ngân hàng.
   - Chọn **Chạy ngay lập tức (Run Immediately)**.
4. Thêm action **Lấy nội dung của URL (Get Contents of URL)**:
   - URL: `https://<domain-cua-ban>/api/ingest/ios`
   - Method: `POST`
   - Headers: **chỉ thêm duy nhất** `x-api-key: <API_KEY_CUA_SHOP>` *(không thêm thủ công `Content-Type: application/json` khi đã chọn Request Body = `JSON`, vì iOS Shortcuts tự gửi kèm — thêm trùng sẽ gây lỗi HTTP/2 trên Render/Cloudflare)*.
   - Request Body (`JSON`): `app`, `title`, `body`, `received_at` lấy từ biến `Notification`.

### 3. Cấu hình Android với MacroDroid (0đ, chạy ngầm khi khóa màn hình)
1. Cài **MacroDroid** từ Google Play, cấp quyền **Truy cập thông báo (Notification Access)** và đặt pin ở chế độ **Không giới hạn (Unrestricted)**.
2. Tạo 1 Macro mới (gom tất cả app ngân hàng vào 1 macro để dùng miễn phí):
   - **Trigger:** `Device Events > Notification > Notification Received` → chọn các app ngân hàng.
   - **Action:** `Web Interactions > HTTP Request` → Method `POST`, URL `https://<domain-cua-ban>/api/ingest/android`.
   - **Headers:** `Content-Type: application/json` và `x-api-key: <API_KEY_CUA_SHOP>`.
   - **Body (JSON):**
     ```json
     {
       "app": "{not_app_name}",
       "title": "{not_title}",
       "body": "{notification}"
     }
     ```

### 4. Cấu hình SePay / Casso dự phòng
- **SePay:** Chọn xác thực kiểu **API Key**, điền URL `https://<domain>/api/webhooks/sepay/<shopId>` và API Key hiển thị ở Mục 3B.
- **Casso v2:** Điền URL `https://<domain>/api/webhooks/casso/<shopId>` và Key bảo mật ở Mục 3C (hệ thống tự xác thực chữ ký `X-Casso-Signature` chuẩn HMAC-SHA512 và cả `secure-token` v1).

## Lưu ý vận hành

- **Màn hình khóa iOS 27:** Cần test thực tế với *Show Previews = Always* và *Allow While Locked* trên máy iPhone dùng để nhận thông báo; điện thoại cần có kết nối mạng và pin ổn định.
- **Giới hạn Zalo Bot Basic (0đ):** Tối đa 3 bot, 3.000 tin nhắn/tháng, 3 nhóm/bot. Khi cửa hàng vượt 3.000 giao dịch/tháng cần nâng cấp gói Pro trên Zalo Bot Platform.
- **Chống trùng lặp (Dedup):** Nếu vừa bật iOS Shortcuts vừa bật SePay cho cùng 1 tài khoản, hệ thống tự chống trùng theo `reference_code` hoặc hash `(hướng, số tiền, 4 số cuối TK, nội dung, phút giao dịch)`. Tuy nhiên, nếu câu chữ giữa push notification của ngân hàng và SePay khác nhau hoàn toàn và không có chung `reference_code`, nên ưu tiên bật 1 nguồn chính cho mỗi tài khoản.
