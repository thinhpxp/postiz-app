# Hướng dẫn vận hành và kiểm thử cho Admin

Tài liệu này dành cho Quản trị viên (Admin / SuperAdmin) chịu trách nhiệm cấu hình AI Provider, thiết lập chính sách an toàn, kết nối Telegram Bot Webhook, sao lưu hồ sơ AI và nghiệm thu tính năng.

---

## 1. Cấu hình AI Provider và Chế độ duyệt hành động (Approval Mode)

**Mục đích:** Cho phép Admin kết nối khóa API của mô hình AI dùng chung cho toàn Workspace và quy định mức độ tự chủ của AI Agent (`Approval Mode`). Cơ chế này giúp cân bằng giữa tốc độ xử lý cho team nội dung và tính an toàn tránh việc AI tự ý đăng hoặc xóa bài ngoài ý muốn.

1. Truy cập `/settings?tab=agents` → thẻ **AI Assistant Configuration** (hoặc nhấn nút **Cấu hình AI** ở `/agents`).
2. Chọn nhà cung cấp AI (OpenAI, Gemini, OpenRouter, DeepSeek, Ollama, v.v.), nhập API Key (được mã hóa trước khi lưu vào DB), tên Model và Base URL nếu cần.
3. Trong mục **Chế độ duyệt hành động (Approval Mode)**, chọn 1 trong 3 mức kiểm soát cho người dùng tại `/agents`:
   - **Hỏi xác nhận (`ask` — Mặc định an toàn):** Hiện **Approval Card** trước mọi thao tác tạo nháp, lên lịch, đăng ngay, đổi cấu hình bài, xóa bài và ghi Brand Memory.
   - **Tự lưu Nháp, hỏi khi Lên lịch / Xóa (`auto_draft`):** AI tự lưu Draft và cập nhật Brand Memory không cần hỏi; vẫn bắt buộc xác nhận khi lên lịch đăng (`schedule`), đăng ngay (`now`), đổi settings hoặc xóa bài.
   - **Tự động toàn phần (`full`):** AI thực thi thẳng không hiển thị thẻ hỏi duyệt (chỉ khuyến nghị dùng khi đã tin cậy prompt và brand memory).
4. Nhấn **Lưu thay đổi**. Cấu hình có hiệu lực ngay lập tức mà không cần khởi động lại container.

---

## 2. Cấu hình Telegram Bot Intake

**Mục đích:** Kết nối bot Telegram riêng của doanh nghiệp với Postiz để các thành viên được cấp quyền có thể gửi nhanh tin bài và ảnh từ Telegram vào thẳng Workspace. Hệ thống tự động gom nhiều tin gửi liên tiếp (debounce) trước khi gọi AI tạo Draft, đồng thời chặn triệt để mọi người gửi ngoài danh sách cho phép.

> **Cảnh báo bảo mật (Fail-closed):** Hệ thống từ chối **100%** yêu cầu Telegram (`403 Forbidden`) nếu trường **Allowed Chat IDs** bị bỏ trống hoặc tin nhắn đến từ `chat_id` lạ. Không bao giờ để trống trường này trên môi trường thật.

### Các bước thiết lập

1. Tạo bot mới trên Telegram bằng `@BotFather` (`/newbot`) và sao chép **Bot Token**.
2. Lấy **Chat ID** hợp lệ (nhắn cho `@userinfobot` đối với tài khoản cá nhân, hoặc lấy ID âm `-100...` nếu là nhóm nội bộ).
3. Trong Postiz, mở `/settings?tab=agents` → thẻ **Gửi tin nhanh từ Telegram (Intake Webhook)**:
   - Kiểm tra **Webhook URL** hiển thị sẵn dạng `https://<domain-cua-ban>/api/telegram/webhook`.
   - Nhập **Bot Token** (sẽ được mã hóa AES-256 khi lưu).
   - Nhập **Webhook Secret Token**: một chuỗi ngẫu nhiên khó đoán để hệ thống kiểm tra header `X-Telegram-Bot-Api-Secret-Token`.
   - Nhập **Allowed Chat IDs**: danh sách các ID được phép, cách nhau bằng dấu phẩy (ví dụ `123456789, -100987654321`).
   - Chọn **Thời gian gom tin (giây)**: mặc định `6` giây (cho phép chỉnh từ `1` đến `30` giây).
4. Nhấn **Lưu Telegram Intake**.
5. Nhấn **Đăng ký Webhook với Telegram** để Postiz tự gọi API `setWebhook` đăng ký URL và `secret_token` với máy chủ Telegram.

### Khôi phục khi nghi lộ Bot Token hoặc Secret

1. Thu hồi (`/revoke`) token cũ trên `@BotFather`.
2. Nhập Bot Token mới và Webhook Secret Token mới vào thẻ **Gửi tin nhanh từ Telegram**, nhấn **Lưu Telegram Intake** rồi bấm lại **Đăng ký Webhook với Telegram**.

---

## 3. Quản trị và giám sát AI Routines (Temporal)

**Mục đích:** Giúp Admin kiểm soát các tác vụ AI chạy ngầm theo lịch định kỳ của toàn team, bảo đảm tác vụ chỉ chạy trong phạm vi an toàn (`draft_only` / `notify_only` / `auto_schedule`), không bị chạy chồng chéo khi quá tải và dễ dàng kiểm tra nguyên nhân qua nhật ký nếu có sự cố.

1. Mở `/settings?tab=agents` → thẻ **AI Routines (Lập lịch tác vụ AI)**.
2. Khi tạo hoặc duyệt Routine cho team:
   - Khuyến nghị giữ **Chế độ đầu ra** là `draft_only` (chỉ tạo Draft) hoặc `notify_only` (chỉ báo cáo) cho các tác vụ tự chạy định kỳ.
   - Bắt buộc người tạo bấm **Chạy thử ngay** kiểm tra kết quả trong tab **Lịch sử** trước khi chuyển trạng thái sang **Bật lịch**.
3. Khi một Routine chuyển trạng thái `failed`:
   - Mở **Lịch sử** trên thẻ Routine đó để đọc `errorMessage` chi tiết (ví dụ lỗi API model `503`, thiếu cấu hình kênh, hoặc hết hạn token kênh).
   - Khắc phục nguyên nhân rồi bấm **Chạy thử ngay** để xác nhận phục hồi.
4. Nếu một Routine chạy lâu bất thường, Temporal Schedule được cài mặc định `OverlapPolicy.SKIP` và khóa chạy đồng thời trong DB nên lượt sau sẽ tự bỏ qua (`skipped`) thay vì chạy chồng.

---

## 4. Sao lưu và chuyển giao cấu hình AI (Export / Import Profile `.md`)

**Mục đích:** Chức năng này giúp đóng gói bộ tri thức **Brand Memory** cùng các kịch bản **AI Routines** thành một file Markdown duy nhất để sao lưu định kỳ, chia sẻ giữa các dự án hoặc nhân bản sang workspace mới mà không tốn công thiết lập lại từ đầu — đồng thời bảo đảm không bao giờ làm rò rỉ API key hay token bảo mật.

**Khi nào dùng:** Khi bạn muốn sao chép toàn bộ **Brand Memory** và danh sách **AI Routines** từ workspace thử nghiệm sang workspace mới hoặc lưu trữ phiên bản dạng file văn bản.

### Xuất hồ sơ (Export)

1. Vào `/settings?tab=agents` → thẻ **Sao lưu & Chia sẻ Đội ngũ AI (Export / Import Profile .md)**.
2. Nhấn **Xuất hồ sơ AI (.md)**.
3. Trình duyệt tải về file `postiz-ai-profile-<workspace>.md` chứa YAML frontmatter (`brands`, `topics`, `routines`, tên model, approval mode).
   - File xuất ra **không bao giờ chứa** API key AI, token mạng xã hội, Telegram Bot Token hay Webhook Secret. Mọi chuỗi giống secret vô tình nằm trong nội dung Brand Memory cũng bị thay bằng `«redacted»`.

### Nhập hồ sơ (Import)

1. Tại workspace đích, mở thẻ **Sao lưu & Chia sẻ Đội ngũ AI**.
2. Nhấn **Chọn file .md từ máy** (hoặc dán trực tiếp nội dung YAML Markdown vào ô nhập).
3. Nhấn **Nhập Hồ sơ vào Workspace**.
4. Hệ thống sẽ:
   - Tạo mới hoặc cập nhật Brand theo `slug`, giữ nguyên các kênh/dữ liệu khác hiện có.
   - Đẩy toàn bộ nội dung qua bộ lọc `redactSecrets` (tự động ẩn mọi key/secret nếu file bị chỉnh tay).
   - Nhập toàn bộ AI Routines ở trạng thái **Tạm dừng (`isActive: false`)** và bỏ trống `integrationIds`. Admin phải kiểm tra lại và tự gán kênh đích + bật lịch thủ công.

---

## 5. Danh sách kiểm thử chấp nhận nhanh cho Admin / QA

Dùng checklist dưới đây sau mỗi lần nâng cấp để xác nhận toàn hệ thống hoạt động đúng:

### Kiểm tra Phase 1 — Web Reader & Brand Memory
- [ ] Tạo Brand Profile mới (`+ Tạo Brand mới`), đặt tên chủ đề con tiếng Việt có dấu (ví dụ `"Nguồn quy định nhà nước"`) → lưu xong tải lại trang vẫn giữ đúng tên tiếng Việt và slug ASCII sạch.
- [ ] Dán URL bài viết công khai vào `/agents` → huy hiệu hiện **Đọc trang web**, AI trả tóm tắt sát nội dung trang; thử dán `http://127.0.0.1` hoặc `http://localhost` phải bị từ chối.

### Kiểm tra Phase 2 — Approval Card, Đặt lịch & Tool Groups
- [ ] Ở chế độ **Hỏi xác nhận**, yêu cầu AI *"Lên lịch đăng bài vào 7h15 sáng mai"* → thẻ Approval Card hiện ra đúng ngày mai `07:15` (không nhảy về quá khứ), đổi thử bằng nút chọn nhanh hoặc `datetime-local` rồi bấm **Duyệt & Thực thi** → bài trong `/launches` khớp đúng giờ vừa chọn.
- [ ] Ở chế độ **Tự lưu Nháp**, yêu cầu tạo Draft → AI tạo thẳng không hỏi duyệt; yêu cầu Xóa bài hoặc Lên lịch → vẫn hiện thẻ Approval Card chặn lại.

### Kiểm tra Phase 3 — AI Routines trên Temporal
- [ ] Tạo 1 AI Routine từ mẫu nhanh → mặc định ở trạng thái **Tạm dừng**.
- [ ] Bấm **Chạy thử ngay** trên Routine `draft_only` → hoàn tất với trạng thái `success`, sinh bài ở trạng thái `DRAFT` (không tự đăng) và tạo thông báo mới trong Notification bell kèm link preview.
- [ ] Bấm **Bật lịch** rồi **Tạm dừng**, cuối cùng **Xóa** Routine kiểm thử sạch sẽ.

### Kiểm tra Phase 4 — Telegram Intake & Export/Import
- [ ] Gửi request giả lập tới `POST /api/telegram/webhook` từ một `chat_id` không nằm trong `Allowed Chat IDs` hoặc sai `X-Telegram-Bot-Api-Secret-Token` → trả lỗi `403`.
- [ ] Gửi 2 tin nhắn liên tiếp từ `chat_id` hợp lệ (kèm hoặc không kèm ảnh) trong thời gian debounce → đợi hết cửa sổ gom tin thấy AI gom xử lý 1 lần và sinh 1 bài `DRAFT` kèm link `/p/<postId>?share=true`.
- [ ] Nhấn **Xuất hồ sơ AI (.md)** → mở file kiểm tra chắc chắn không chứa `AIza`, `sk-`, Telegram token hoặc chuỗi khóa nào. Nhập thử file đó có gắn `isActive: true` trong YAML → kiểm tra Routine sau khi import bắt buộc vẫn ở trạng thái **Tạm dừng (`isActive: false`)**.

