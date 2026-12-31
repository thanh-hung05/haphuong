# Hướng Dẫn Cài Đặt Supabase Cloud & Triển Khai GitHub Pages

Tài liệu này hướng dẫn từng bước từ đầu dành cho dự án **A Secret New Year Wish 2027 — Gửi Hà Phương**, gồm:
- Cơ sở dữ liệu PostgreSQL + RLS trên **Supabase**
- Lưu trữ file nhạc MP3 riêng tư trên **Supabase Storage**
- Xác minh mật khẩu & tiếp nhận hồi đáp bằng **Supabase Edge Functions**
- Trang quản trị riêng tại **`admin.html`** sử dụng **Supabase Auth** & **Realtime**
- Triển khai giao diện tĩnh lên **GitHub Pages**

> **Nguyên tắc bảo mật bắt buộc:** Tuyệt đối **không** đưa `service_role` key, `SITE_PASSWORD` hoặc `UNLOCK_TOKEN_SECRET` vào `config.js`, `index.html`, `admin.html` hay repository GitHub công khai.

---

## Bước 1: Tạo Supabase Project
- **Màn hình cần truy cập:** Truy cập [https://supabase.com/dashboard](https://supabase.com/dashboard) → **New project**.
- **Thao tác cần thực hiện:** Chọn Organization → nhấn **New project**.
- **Dữ liệu cần điền:**
  - **Name:** `happy-new-year-2027`
  - **Database Password:** Tự đặt mật khẩu mạnh và lưu lại nơi an toàn.
  - **Region:** Chọn khu vực gần Việt Nam (ví dụ `Southeast Asia (Singapore)`).
- **Kết quả mong đợi:** Project chuyển sang trạng thái **Active** (màu xanh) sau khoảng 1–2 phút.
- **Cách xử lý khi gặp lỗi:** Nếu tạo project bị chậm hoặc treo, tải lại trang Dashboard và kiểm tra mục **Projects** xem project đã xuất hiện chưa.

---

## Bước 2: Lấy Project URL và Publishable Key
- **Màn hình cần truy cập:** Trong Supabase Dashboard → **Project Settings** (biểu tượng bánh răng) → **API** (hoặc **Data API / API Keys**).
- **Thao tác cần thực hiện:** Sao chép **Project URL** và **Publishable / `anon` public key**.
- **Dữ liệu cần điền:** Không điền ở bước này, chỉ sao chép 2 giá trị:
  - `Project URL` (dạng `https://xxxxxxxxxxxx.supabase.co`)
  - `anon / publishable key` (chỉ dùng key công khai, **không** dùng `service_role`)
- **Kết quả mong đợi:** Có đủ URL và Publishable Key để điền vào `config.js` ở Bước 10.
- **Cách xử lý khi gặp lỗi:** Nếu thấy nhiều key, tuyệt đối không chọn `service_role` / `secret` key cho frontend.

---

## Bước 3: Chạy file SQL Migration tạo bảng và dữ liệu mặc định
- **Màn hình cần truy cập:** Supabase Dashboard → **SQL Editor** → **New query**.
- **Thao tác cần thực hiện:** Mở file `supabase/migrations/001_initial_schema.sql` trong dự án, sao chép toàn bộ nội dung dán vào SQL Editor và nhấn **Run**. (Nếu bạn đã chạy `001_initial_schema.sql` từ phiên bản trước, hãy chạy thêm `supabase/migrations/002_health_and_admin_rpc.sql` để bổ sung hàm `health_check()` và `admin_db_overview()`.)
- **Dữ liệu cần điền:** Toàn bộ nội dung file `supabase/migrations/001_initial_schema.sql`.
- **Kết quả mong đợi:** Thông báo `Success. No rows returned`. Kiểm tra **Table Editor** thấy đủ 4 bảng: `site_content`, `guest_replies`, `site_admins`, `unlock_attempts`, và bảng `site_content` đã có dòng `happy-new-year-2027` dành cho **Hà Phương** (`01/01/2027`).
- **Cách xử lý khi gặp lỗi:** Nếu báo lỗi quyền hoặc cú pháp, đảm bảo đã sao chép **toàn bộ** file từ đầu đến cuối và chạy lại một lần nữa (script có dùng `if not exists` / `on conflict do nothing` nên an toàn khi chạy lại).

---

## Bước 4: Kiểm tra Storage Bucket `new-year-media`
- **Màn hình cần truy cập:** Supabase Dashboard → **Storage**.
- **Thao tác cần thực hiện:** Kiểm tra xem bucket `new-year-media` đã được tạo tự động từ Bước 3 chưa. Nếu chưa, nhấn **New bucket**.
- **Dữ liệu cần điền (nếu tạo thủ công):**
  - **Name of bucket:** `new-year-media`
  - **Public bucket:** **Tắt** (giữ **Private** để kiểm soát bằng Signed URL).
- **Kết quả mong đợi:** Bucket `new-year-media` hiển thị trong danh sách Storage với trạng thái **Private**.
- **Cách xử lý khi gặp lỗi:** Nếu không upload được ở các bước sau, kiểm tra lại phần `storage.buckets` và `storage.objects` policies ở Bước 5.

---

## Bước 5: Cấu hình RLS và Storage Policies
- **Màn hình cần truy cập:**
  - **Database → Tables** (kiểm tra biểu tượng ổ khóa RLS)
  - **Storage → Policies**
- **Thao tác cần thực hiện:** Xác nhận toàn bộ 4 bảng (`site_content`, `guest_replies`, `site_admins`, `unlock_attempts`) đều bật **RLS Enabled**, và bucket `new-year-media` đã có 4 policy cho `authenticated` + `public.is_site_admin()`.
- **Dữ liệu cần điền:** File `001_initial_schema.sql` đã tạo sẵn toàn bộ policies này.
- **Kết quả mong đợi:** Người dùng `anon` (khách chưa đăng nhập) không thể đọc trực tiếp `site_content`, `guest_replies`, `unlock_attempts` hay file trong `new-year-media`.
- **Cách xử lý khi gặp lỗi:** Nếu truy vấn từ frontend bị `401/403` khi đã đăng nhập Admin, kiểm tra lại Bước 8 & Bước 9 xem tài khoản đã nằm trong `site_admins` chưa.

---

## Bước 6: Triển khai 3 Supabase Edge Functions (`unlock-letter`, `submit-reply`, `server-health`)
> **Quan trọng:** Push code lên GitHub Pages **không** tự triển khai Edge Functions lên Supabase. Bạn bắt buộc phải deploy 3 hàm này lên Supabase theo **1 trong 2 cách** dưới đây:

- **Cách 1 (Khuyên dùng — Terminal bằng `npx supabase`, không cần cài global):**
  ```bash
  npx supabase login
  npx supabase link --project-ref <MA_PROJECT_REF_CUA_BAN>
  npx supabase functions deploy unlock-letter --no-verify-jwt
  npx supabase functions deploy submit-reply --no-verify-jwt
  npx supabase functions deploy server-health --no-verify-jwt
  ```
- **Cách 2 (Trực tiếp trên trình duyệt — Supabase Dashboard):**
  1. Mở **Supabase Dashboard → Edge Functions → Deploy a new function → Via Editor**.
  2. Tạo lần lượt 3 function với đúng tên **`unlock-letter`**, **`submit-reply`**, **`server-health`**, dán đúng nội dung từ 3 file `supabase/functions/<ten-ham>/index.ts`.
  3. Tại mục **Settings / Details** của **từng function**, **BẮT BUỘC TẮT (OFF)** tùy chọn **Verify JWT / Enforce JWT Verification** (vì người nhận mở thiệp chưa đăng nhập Supabase Auth; xác minh được thực hiện bằng mật khẩu + `unlockToken`).
- **Kết quả mong đợi:** Trong Dashboard → **Edge Functions** thấy đủ 3 hàm `unlock-letter`, `submit-reply`, `server-health` đều đang **Active** và tắt Verify JWT.
- **Cách xử lý khi gặp lỗi:** Nếu trình duyệt báo lỗi CORS / `HTTP 401` hoặc *"chưa được deploy hoặc chưa tắt Verify JWT"*, hãy kiểm tra lại tên 3 hàm khớp chính xác và tùy chọn **Verify JWT** đã được tắt cho cả 3 hàm.

---

## Bước 7: Tạo Function Secrets (`SITE_PASSWORD`, `ADMIN_ACCESS_CODE`, `UNLOCK_TOKEN_SECRET`)
- **Màn hình cần truy cập:** Supabase Dashboard → **Edge Functions** → **Manage Secrets** (hoặc dùng Supabase CLI).
- **Thao tác cần thực hiện:** Thêm 3 biến bí mật cho Edge Functions:
  ```bash
  supabase secrets set SITE_PASSWORD=05072011 ADMIN_ACCESS_CODE=22225555 UNLOCK_TOKEN_SECRET=<CHUOI_NGU_NHIEN_DAI_32_KY_TU>
  ```
- **Dữ liệu cần điền:**
  - `SITE_PASSWORD`: `05072011` (mở thiệp gửi Hà Phương)
  - `ADMIN_ACCESS_CODE`: `22225555` (mã điều hướng vào Server Control Center)
  - `UNLOCK_TOKEN_SECRET`: Một chuỗi bí mật ngẫu nhiên dài (ví dụ tự tạo 32–64 ký tự chữ và số).
- **Kết quả mong đợi:** Cả 3 secret xuất hiện trong danh sách Edge Function Secrets (giá trị được che ẩn).
- **Cách xử lý khi gặp lỗi:** Nếu nhập đúng `05072011` hoặc `22225555` vẫn báo lỗi, hãy kiểm tra lại chính tả 3 biến secret rồi deploy lại Edge Functions.

---

## Bước 8: Tạo tài khoản quản trị trong Supabase Auth
- **Màn hình cần truy cập:** Supabase Dashboard → **Authentication** → **Users** → **Add user** → **Create new user**.
- **Thao tác cần thực hiện:** Tạo 1 tài khoản email + mật khẩu cho riêng bạn (chủ website). Tắt đăng ký công khai nếu muốn tại **Authentication → Providers → Email** (hoặc **Sign In / Up** settings).
- **Dữ liệu cần điền:**
  - **Email:** Email quản trị của bạn.
  - **Password:** Mật khẩu đăng nhập vào `admin.html`.
  - Tích chọn **Auto Confirm User**.
- **Kết quả mong đợi:** Người dùng mới xuất hiện trong bảng **Users**, sao chép cột **`User UID`** (dạng UUID).
- **Cách xử lý khi gặp lỗi:** Nếu đăng nhập `admin.html` báo lỗi chưa xác nhận email, kiểm tra lại đã tích **Auto Confirm User** chưa.

---

## Bước 9: Đăng ký tài khoản quản trị vào bảng `site_admins`
- **Màn hình cần truy cập:** Supabase Dashboard → **SQL Editor** → **New query**.
- **Thao tác cần thực hiện:** Chạy câu lệnh SQL thêm `User UID` ở Bước 8 vào bảng `site_admins`:
  ```sql
  insert into public.site_admins (user_id)
  values ('DAN-UUID-CUA-BAN-VAO-DAY')
  on conflict (user_id) do nothing;
  ```
- **Dữ liệu cần điền:** Thay `DAN-UUID-CUA-BAN-VAO-DAY` bằng `User UID` thật ở Bước 8.
- **Kết quả mong đợi:** Truy vấn chạy thành công, có 1 dòng trong `public.site_admins`.
- **Cách xử lý khi gặp lỗi:** Nếu đăng nhập `admin.html` báo *"Tài khoản này chưa được cấp quyền trong bảng site_admins"*, kiểm tra lại đúng UUID trong `Authentication → Users`.

---

## Bước 10: Cấu hình file `config.js`
- **Màn hình cần truy cập:** Mở file `config.js` trong thư mục dự án.
- **Thao tác cần thực hiện:** Thay giá trị mẫu bằng thông tin ở Bước 2.
- **Dữ liệu cần điền:**
  ```js
  window.APP_CONFIG = {
    SUPABASE_URL: 'https://xxxxxxxxxxxx.supabase.co',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_...',
    SITE_SLUG: 'happy-new-year-2027',
    MUSIC_SOURCE: 'supabase',
    FALLBACK_AUDIO_SRC: 'assets/happy-new-year.mp3',
    SITE_MODE: 'production'
  };
  ```
- **Kết quả mong đợi:** Website có thể gọi Supabase Auth và Edge Functions.
- **Cách xử lý khi gặp lỗi:** Nếu `admin.html` báo chưa cấu hình `config.js`, kiểm tra không còn chuỗi `YOUR_SUPABASE_PROJECT_URL` hoặc `YOUR_SUPABASE_PUBLISHABLE_KEY`.

---

## Bước 11: Upload file nhạc MP3 (`happy-new-year.mp3`)
- **Màn hình cần truy cập:**
  - **Cách 1 (Khuyên dùng — Supabase Storage):** Mở `admin.html` → đăng nhập → tab **Kho nhạc & Storage** (hoặc Supabase Dashboard → **Storage** → `new-year-media` → tạo thư mục `music` → Upload `happy-new-year.mp3`).
  - **Cách 2 (Dự phòng — GitHub Assets):** Chép file vào `assets/happy-new-year.mp3` và chọn nguồn nhạc `github` trong `admin.html` hoặc `config.js`.
- **Thao tác cần thực hiện:** Upload file `.mp3`, sau đó kiểm tra đường dẫn trong `site_content.music_path` khớp với file vừa tải lên (mặc định `music/happy-new-year.mp3`).
- **Kết quả mong đợi:** Nhấn **Nghe thử nhạc hiện hành** trong `admin.html` phát được đúng bài nhạc.
- **Cách xử lý khi gặp lỗi:** Nếu không phát được, kiểm tra lại định dạng file (`.mp3`), dung lượng dưới 25 MB, và đường dẫn `music_path` không thừa dấu `/` ở đầu.

---

## Bước 12: Kiểm tra & cập nhật thông tin thiệp trên Cloud
- **Màn hình cần truy cập:** Mở `admin.html` → đăng nhập → tab **Quản lý lời chúc**.
- **Thao tác cần thực hiện:** Kiểm tra tên người nhận (`Hà Phương`), ngày (`01/01/2027`), lời chúc, hộp quà bí mật, và nhấn **Lưu thay đổi lên Supabase**.
- **Kết quả mong đợi:** Badge góc trên hiện **Đã kết nối** (xanh lá) và thông báo lưu thành công.
- **Cách xử lý khi gặp lỗi:** Nếu badge hiện **Mất kết nối**, kiểm tra lại kết nối mạng, `config.js` và quyền `site_admins`.

---

## Bước 13: Kiểm thử toàn bộ luồng trước khi phát hành
- **Màn hình cần truy cập:** Mở `index.html` qua một static server cục bộ (ví dụ VS Code Live Server hoặc `npx serve .`).
- **Thao tác cần thực hiện:**
  1. Kiểm tra khi chưa nhập mật khẩu: không có nhạc phát ra.
  2. Mở phong bì → nhập sai mật khẩu → xác nhận hiện báo lỗi, không lấy được nội dung thư.
  3. Nhập đúng `05072011` → nhấn **MỞ KHÓA ❤️** → kiểm tra hiệu ứng tim, nhạc bắt đầu phát, pháo hoa `2026 → 2027` và nội dung thư tải từ Supabase.
  4. Nhấn **GỬI LỜI HỒI ĐÁP 💌**, gửi thử 1 lời nhắn → mở `admin.html` kiểm tra lời nhắn hiện lên ngay (và Realtime tự cập nhật).
- **Kết quả mong đợi:** Toàn bộ luồng hoạt động trơn tru, không có lỗi trong DevTools Console.
- **Cách xử lý khi gặp lỗi:** Mở DevTools → tab **Network** để xem mã lỗi cụ thể từ `unlock-letter` hoặc `submit-reply`.

---

## Bước 14: Upload dự án lên GitHub
- **Màn hình cần truy cập:** [https://github.com](https://github.com) → tạo repository mới (ví dụ `happy-new-year-2027`).
- **Thao tác cần thực hiện:** Đưa toàn bộ mã nguồn dự án (`index.html`, `admin.html`, `config.js`, `css/`, `js/`, `assets/`, `supabase/`, `README_SETUP.md`, `.gitignore`) lên nhánh `main`.
- **Dữ liệu cần điền:** Kiểm tra `.gitignore` đã loại trừ `.env` trước khi push.
- **Kết quả mong đợi:** Toàn bộ file frontend nằm ở thư mục gốc (`root`) của nhánh `main`.
- **Cách xử lý khi gặp lỗi:** Kiểm tra kỹ không có key bí mật nào bị commit lên GitHub.

---

## Bước 15: Kích hoạt GitHub Pages
- **Màn hình cần truy cập:** GitHub Repository → **Settings** → **Pages**.
- **Thao tác cần thực hiện:**
  - **Source:** `Deploy from a branch`
  - **Branch:** `main` — thư mục `/ (root)` → nhấn **Save**.
- **Kết quả mong đợi:** Sau 1–3 phút, GitHub cấp đường link chính thức (dạng `https://<username>.github.io/<repo>/`).
- **Cách xử lý khi gặp lỗi:** Nếu trang báo 404, kiểm tra `index.html` có nằm đúng ở thư mục gốc của nhánh `main` hay chưa.

---

## Bước 16: Kiểm tra thực tế trên điện thoại và máy tính
- **Màn hình cần truy cập:** Mở link GitHub Pages trên điện thoại (trình duyệt Safari/Chrome và mở thử qua link trong Messenger/Zalo) và trên máy tính.
- **Thao tác cần thực hiện:** Mở thiệp, nhập `05072011` bằng bàn phím số, kiểm tra nút **MỞ KHÓA** không bị bàn phím che, nghe nhạc xuyên suốt pháo hoa và đọc thư, thử gửi hồi đáp và kiểm tra lại trong `<link-cua-ban>/admin.html`.
- **Kết quả mong đợi:** Giao diện mượt mà, cân đối trên mọi kích thước màn hình, nhạc và dữ liệu đồng bộ hoàn toàn qua Supabase Cloud.
- **Cách xử lý khi gặp lỗi:** Nếu trình duyệt trong ứng dụng (Zalo/Messenger) chặn autoplay âm thanh, trình phát nhạc sẽ tự hiển thị nút **`▶ PHÁT NHẠC`** để người nhận bấm bật ngay lập tức.
