# Reference: Thông số, Giới hạn, Đường dẫn và Chính sách AI Agent Team

Tài liệu tra cứu nhanh dành cho End User, Admin và Kỹ thuật viên kiểm thử.

---

## 1. Bản đồ giao diện (UI Routes)

| Đường dẫn | Vai trò sử dụng | Thành phần chính |
| --- | --- | --- |
| `/agents` | End User, Admin | Chat AI Copilot, chọn kênh bên trái, bộ chọn Brand Profile, `ApprovalCard`, `WorkflowStageBadge`, modal `Brand Memory`, `AI Routines`, `Cấu hình AI` (Admin). |
| `/agents?tab=routines` | End User, Admin | Tự động chuyển hướng và mở ngay hộp thoại quản lý **AI Routines**. |
| `/settings?tab=agents` | Admin (chủ yếu), End User | Màn hình tập trung gồm: AI Assistant Config, Brand Memory Settings, AI Routines Settings, Telegram Intake Config, Export/Import Profile `.md`, API Key & MCP. |
| `/launches` | End User, Admin | Danh sách bài Draft, bài chờ đăng (`QUEUE`), đã đăng (`PUBLISHED`) và lỗi (`ERROR`). |
| `/p/<postId>?share=true` | Mọi người có link | Trang xem trước bài viết (Preview) do AI hoặc Routine vừa tạo. |

---

## 2. Giới hạn dữ liệu Brand Memory & Web Reader

### Brand Memory (`BrandProfile` & `BrandMemory`)

| Thông số | Giá trị mặc định / Giới hạn | Nguồn áp dụng |
| --- | --- | --- |
| 5 chủ đề gợi ý (`DEFAULT_BRAND_TOPICS`) | `core`, `products`, `tone`, `hashtags`, `competitors` | `BrandMemoryService` |
| Giới hạn chủ đề `core` | Tối đa **200 dòng** / **16 KB** (16.384 bytes UTF-8) | `BRAND_MEMORY_LIMITS` |
| Giới hạn các chủ đề khác (`topic`) | Tối đa **500 dòng** / **32 KB** (32.768 bytes UTF-8) | `BRAND_MEMORY_LIMITS` |
| Độ dài tối đa của `slug` (Brand & Topic) | **50 ký tự** (ASCII lowercase `a-z0-9_-`, chuyển có dấu `đ/Đ` → `d`) | `BrandMemoryService.normalizeSlug` |
| Chống rò rỉ thông tin nhạy cảm | Mọi nội dung lưu qua AI hoặc UI được lọc qua `redactSecrets` → `«redacted»` | `redact.secrets.ts` |

### Web Reader (`webBrowseTool` & `WebReaderService`)

| Thông số | Giá trị | Ghi chú |
| --- | --- | --- |
| Trình duyệt nền | Container `postiz-browserless` với `CONCURRENT=1` | Chống quá tải RAM |
| Khóa Redis phân tán | Key `browserless:lock`, TTL **20 giây** | Nếu đang xuất bản bài, trả lỗi `browser_busy` |
| Timeout tải trang | **15.000 ms** (+ đợi SPA hydrate **2.500 ms**) | Dùng chung với HTTP fallback khi `WebReaderService` không khả dụng |
| Giới hạn văn bản trích xuất | Tối đa **8.000 ký tự** (`MAX_CONTENT_CHARS = 8000`) | Đánh dấu `truncated: true` nếu trang dài hơn |
| Chính sách SSRF | Chặn mọi IP private/loopback/link-local và host nội bộ (`localhost`, `temporal`, `postiz-postgres`, `postiz-redis`, v.v.) | Chỉ cho phép `http://` và `https://` công khai |

---

## 3. Chính sách Duyệt & Nhóm công cụ (Phase 2)

### Ba chế độ Approval Mode (`AI_APPROVAL_MODE`)

| Mode | Nhãn UI | Tự thực thi không hỏi thẻ duyệt | Bắt buộc hiện `ApprovalCard` |
| --- | --- | --- | --- |
| `ask` *(mặc định)* | **Hỏi duyệt** (`Hỏi xác nhận (An toàn)`) | Các công cụ chỉ đọc (xem kênh, đọc web, tính giờ, đọc Brand Memory, lấy schema) | `draft_post`, `schedule_post`, `publish_now`, `update_post_settings`, `delete_post`, `save_brand_memory` |
| `auto_draft` | **Tự lưu Nháp** (`Tự lưu Nháp, hỏi khi Lên lịch / Xóa`) | Đọc dữ liệu, lưu Draft (`draft_post`), lưu Brand Memory (`save_brand_memory`) | `schedule_post`, `publish_now`, `update_post_settings`, `delete_post` |
| `full` | **Tự động** (`Tự động toàn phần`) | Tất cả thao tác theo ngữ cảnh | Không (trừ khi AI tự thấy yêu cầu mơ hồ) |

### Quy tắc chặn thời gian đặt lịch ở Backend

- `resolveScheduleTimeTool`: chuyển đổi `dayOffset` (`0..365`) hoặc `localDate` (`YYYY-MM-DD`) + `localTime` sang ISO-8601 UTC (`scheduledDateUtc`). Khi có `dayOffset`, backend ưu tiên `dayOffset` thay vì `localDate` để tránh lỗi ngày quá khứ do LLM tự suy diễn.
- `integrationSchedulePostTool`: chỉ chấp nhận `date` ở tương lai lớn hơn **thời gian hiện tại + 30 giây** với định dạng có hậu tố UTC/offset (`Z` hoặc `±HH:MM`). Khi người dùng chọn giờ trên `ApprovalCard`, server ưu tiên ghi đè theo giá trị `userSelectedScheduleUtc` qua `RequestContext`.

---

## 4. Thông số AI Routines (Phase 3)

| Thuộc tính | Giá trị hợp lệ / Mặc định | Mô tả |
| --- | --- | --- |
| `isActive` khi tạo mới hoặc import | **`false`** (Tạm dừng) | Bảo đảm người dùng chạy thử trước khi bật lịch chạy nền |
| `scheduleType` | `weekly` \| `interval` \| `once` \| `cron` | Tần suất Temporal Schedule (`interval`: 1–168 giờ; `cron`: 5 phần) |
| `timezone` | IANA timezone, mặc định `Asia/Ho_Chi_Minh` | Kiểm tra hợp lệ qua `sanitizeTimezone` |
| Chính sách trùng lặp Temporal | `ScheduleOverlapPolicy.SKIP` + `catchupWindow: '15m'` | Bỏ qua lượt mới nếu lượt cũ đang chạy |
| Timeout thực thi Activity | **6 phút** (`maximumAttempts: 1`) | Tránh retry tự động gây tạo bài trùng |
| `outputMode` = `draft_only` | Chỉ tạo Draft (`type="draft"`) | Backend tự ép mọi lệnh tạo bài về `draft`; chặn xóa/sửa bài & sửa Brand Memory |
| `outputMode` = `notify_only` | Chỉ báo cáo chữ & gửi Notification | Backend chặn toàn bộ tool ghi/sửa/xóa bài & Brand Memory |
| `outputMode` = `auto_schedule` | Tạo Draft / Lên lịch / Đổi cấu hình bài | Chặn xóa bài (`delete_post`) và ghi đè Brand Memory (`save_brand_memory`) |

---

## 5. Thông số Telegram Intake & Export/Import Profile (Phase 4)

### Biến cấu hình mã hóa trong `PlatformConfig`

| Platform ID | Key | Mã hóa (`isSecret`) | Mô tả |
| --- | --- | --- | --- |
| `openai` | `OPENAI_API_KEY` | Có | Khóa API nhà cung cấp AI |
| `openai` | `OPENAI_MODEL`, `OPENAI_BASE_URL`, `OPENAI_AUTH_STRATEGY`, `AI_APPROVAL_MODE` | Không | Cấu hình model và chế độ duyệt |
| `telegram-intake` | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET` | Có | Token bot Telegram & chuỗi bảo mật header webhook |
| `telegram-intake` | `TELEGRAM_ALLOWED_CHAT_IDS`, `TELEGRAM_DEFAULT_ORG_ID`, `TELEGRAM_DEBOUNCE_SECONDS` | Không | Allowlist `chat_id` (bắt buộc), ID workspace đích, cửa sổ gom tin (`1–30` giây, mặc định `6`) |

### Key Redis dùng cho Telegram Intake

- `intake:session:{orgId}:tg:{chatId}`: Danh sách tin nhắn/file đang chờ gom (TTL 600 giây; pop an toàn bằng `LRANGE` + `LTRIM`).
- `intake:debounce:tg:{chatId}`: Nonce đánh dấu tin nhắn mới nhất để hủy các timer trước đó.
- `intake:lock:tg:{chatId}`: Khóa thực thi đồng thời cho từng cuộc hội thoại (TTL 180 giây).

### Giới hạn Export / Import Hồ sơ AI (`.md`)

| Thông số | Giá trị | Ghi chú |
| --- | --- | --- |
| Kích thước tối đa file import | **512 KB** (`524.288` bytes) | Chống quá tải bộ nhớ khi parse YAML |
| Số Brand tối đa trong 1 lần import | **20** Brand Profiles (mỗi Brand tối đa **30** topics) | Cắt giới hạn an toàn |
| Số AI Routine tối đa trong 1 lần import | **50** Routines | Mọi Routine nhập vào đều bị ép `isActive: false` và bỏ qua `integrationIds` |
| Trùng tên Routine khi import | Tự động bỏ qua (`skippedRoutines`) | So sánh theo `name` (không phân biệt hoa/thường) |

---

## 6. Bảng Endpoint API & Webhook

> Lưu ý Nginx: mọi đường dẫn công khai có tiền tố `/api/...` được proxy nội bộ tới backend bỏ `/api`.

| Method | Đường dẫn (qua Nginx) | Xác thực | Chức năng |
| --- | --- | --- | --- |
| `GET` / `POST` / `DELETE` | `/api/copilot/config` | Đăng nhập (POST/DELETE yêu cầu Admin) | Đọc, lưu hoặc xóa cấu hình AI và `approvalMode` |
| `GET` | `/api/brand-memory` | Đăng nhập | Lấy danh sách Brand Profiles & các topic |
| `POST` / `PUT` / `DELETE` | `/api/brand-memory/brands`, `.../brands/:brandId`, `.../topics/:topic` | Đăng nhập | Tạo/sửa/xóa Brand và cập nhật Topic |
| `GET` | `/api/brand-memory/export-profile` | Đăng nhập | Xuất YAML Markdown `.md` không chứa secret |
| `POST` | `/api/brand-memory/import-profile` | Đăng nhập | Nhập Brand, Topic và Routine từ file `.md` |
| `GET` / `POST` | `/api/ai-routines`, `/api/ai-routines/templates` | Đăng nhập | Lấy mẫu nhanh, danh sách hoặc tạo Routine |
| `PUT` / `DELETE` | `/api/ai-routines/:id` | Đăng nhập | Sửa hoặc xóa mềm Routine (+ xóa lịch Temporal) |
| `POST` | `/api/ai-routines/:id/toggle` | Đăng nhập | Bật hoặc tạm dừng lịch chạy trên Temporal |
| `POST` | `/api/ai-routines/:id/run` | Đăng nhập | Chạy thử ngay (`aiRoutineWorkflow`) |
| `GET` | `/api/ai-routines/:id/runs` | Đăng nhập | Xem 30 lượt chạy gần nhất |
| `GET` / `POST` | `/api/intake/config`, `/api/intake/telegram/register-webhook` | Đăng nhập (POST yêu cầu Admin) | Đọc/lưu cấu hình Telegram Intake và gọi Telegram `setWebhook` |
| `POST` | `/api/telegram/webhook` | Header secret token + `chat_id` allowlist | Nhận tin nhắn/media từ Telegram, gom debounce và tạo bài |

