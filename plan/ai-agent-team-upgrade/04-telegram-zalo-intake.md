# Phase 4: Kênh Giao việc Telegram / Zalo & Export/Import Team Profile

> **Mục tiêu:**
> 1. Cho phép chủ doanh nghiệp / nhân viên gửi ảnh + ghi chú nhanh từ điện thoại qua **Telegram** hoặc **Zalo** để AI tự gom lại và tạo bài đăng trên Postiz (học hỏi cơ chế `intake.md` của `aiSocialTeam`).
> 2. Cho phép xuất/nhập cấu hình AI (Brand Memory + Routines) dạng 1 file Markdown sạch sẽ để backup hoặc nhân bản cho workspace khác.

---

## Phần A: Telegram / Zalo Bot & Cơ chế Gom tin nhắn (`Intake Debounce`)

### 1. Tài nguyên tái sử dụng
- `PlatformConfigService`: Lưu `TELEGRAM_BOT_TOKEN`, `TELEGRAM_ALLOWED_CHAT_IDS`, `ZALO_OA_TOKEN` / Webhook Secret — tất cả mã hóa AES-256-CBC qua `AuthService.fixedEncryption`.
- `postiz-redis`: Làm bộ đệm gom tin nhắn & kiểm soát `quietSeconds`.
- Thư mục `/uploads/` & dịch vụ lưu media sẵn có của Postiz.

### 2. Triển khai Telegram (Ưu tiên trước — đơn giản hơn)
Học hỏi từ `server/botteam/channels/intake.py` của `aiSocialTeam`:

**Webhook vs Long-polling:**
> **[!IMPORTANT] Chọn Webhook (không dùng Long-polling) cho Production.**
> Postiz đã có HTTPS qua Cloudflare Tunnel (`post.thinhpxp.io.vn`). Webhook đáng tin cậy hơn, không tốn tài nguyên polling liên tục. Đăng ký: `POST https://api.telegram.org/bot{TOKEN}/setWebhook?url=https://post.thinhpxp.io.vn/api/telegram/webhook`.

**Cơ chế hoạt động (`Intake Pipeline`):**
1. **Nhận tin nhắn (Webhook POST tới `/api/telegram/webhook`):**
   - Người dùng gửi 4 tấm ảnh sự kiện + 2 đoạn text rời rạc vào nhóm Telegram / chat riêng có gắn Bot Postiz.
   - Chỉ chấp nhận `chat_id` nằm trong danh sách cho phép (`TELEGRAM_ALLOWED_CHAT_IDS`) — từ chối im lặng mọi chat không được phép.
2. **Gom nhóm theo khoảng lặng (`quietSeconds`, mặc định 10–15 giây):**
   - Mỗi ảnh/text gửi tới: tải ảnh về lưu vào `/uploads/`, đẩy `mediaPath` và `text` vào list tạm trên `postiz-redis` (key `intake:session:{orgId}:{chatId}`, TTL 5 phút), đồng thời **reset** bộ đếm debounce (`SET intake:debounce:{chatId} 1 EX 10`).
   - Có thể phản hồi ngắn gọn trên Telegram: *"Đã nhận 4 ảnh. Sẽ xử lý sau 10 giây nếu không có thêm..."*.
3. **Kích hoạt AI Agent sau khi hết khoảng lặng:**
   - Khi debounce key hết TTL (không có tin nhắn mới trong 10s), một job (`setTimeout` / `BullMQ` queue / hoặc scheduler nhẹ) đọc toàn bộ session từ Redis, gom thành 1 prompt → gọi `MastraService` (kèm `BrandMemory` của Organization).
   - Agent viết caption, gắn danh sách ảnh đã upload, tạo bài ở **DRAFT** (hoặc lên lịch nếu người dùng có câu lệnh như *"đăng lúc 20h tối nay"*).
4. **Trả kết quả ngược lại Telegram:**
   - Bot gửi lại: caption AI đã viết + link xem trước / duyệt bài trên Postiz.

### 3. Hỗ trợ Zalo
- **Phương án ưu tiên (Chính thống & Bền vững):** **Zalo OA Official API** (Webhook từ Zalo OA — yêu cầu đăng ký OA account tại `oa.zalo.me`, xác thực webhook domain). Tích hợp tương tự Telegram, chỉ khác endpoint xác thực và format message.
- **Phương án mở rộng (Zalo cá nhân):** Nếu cần dùng nick Zalo cá nhân như `aiSocialTeam`, tách thành microservice `zalo-service` Node.js riêng.

> **[!CAUTION] Zalo cá nhân vs OA:**
> `zalo-service` cho nick cá nhân sẽ cần 1 container Node.js riêng và thư viện third-party không chính thức. Mặc định **tắt trong docker-compose.slim.yaml** để không tốn RAM. Chỉ bật theo yêu cầu, và phải chạy kiểm tra kỹ trước khi đưa vào production.

---

## Phần B: Export / Import Cấu hình AI (`botteam.team` style)

### 1. Định dạng chuẩn (1 File `.md` với YAML Frontmatter)
Học hỏi từ `server/botteam/teams.py` của `aiSocialTeam`:
- Cho phép xuất cấu hình AI của 1 Organization thành 1 tệp `postiz-ai-profile.md` gồm:
  ```yaml
  ---
  exportedAt: "2026-11-29T10:00:00+07:00"
  postizVersion: "1.x"
  approvalMode: "ask"
  ---
  ```
  - `brandMemory` (toàn bộ `core` + các topic phụ, đã qua `redactSecrets()`)
  - `routines` (tên, prompt, lịch chạy — **mặc định `isActive: false` khi import** để Admin kiểm tra)
- **Nguyên tắc Allowlist & Redact bắt buộc:**
  - Tuyệt đối **không xuất**: `AI_API_KEY`, `TELEGRAM_BOT_TOKEN`, lịch sử chat, cookie, thông tin tài khoản MXH.
  - Mọi text đều chạy qua `redactSecrets()` trước khi ghi file.
  - Khi Import vào Organization mới: toàn bộ Routine mới mặc định `isActive = false`.

---

## 3. Kế hoạch Kiểm thử Phase 4
1. Gửi liên tiếp 3 tấm ảnh + 1 dòng ghi chú *"Review quán cà phê mới mở ở Q1"* vào Bot Telegram trong vòng 5 giây → sau 10 giây im lặng, Bot gom thành 1 phiên duy nhất, tạo 1 bài `DRAFT` đính kèm đủ 3 ảnh trên Postiz và trả link về Telegram.
2. Gửi tin nhắn từ 1 tài khoản Telegram không có trong `TELEGRAM_ALLOWED_CHAT_IDS` → hệ thống từ chối xử lý, không phản hồi.
3. Gửi thêm 1 tin nhắn trong khoảng 10 giây debounce → timer reset, không tạo bài giữa chừng (không có race condition tạo 2 bài từ 1 phiên).
4. Bấm **Export AI Profile** → tải về file `.md` không chứa API key, Bot token hay thông tin nhạy cảm; Import sang Workspace khác → Brand Memory được nạp đầy đủ, các Routine ở trạng thái `Paused` an toàn.

