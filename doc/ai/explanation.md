# Explanation: Kiến trúc và lý do thiết kế hệ thống AI Agent Team

Tài liệu này giải thích các quyết định thiết kế phía sau hệ thống AI Agent Team trong Postiz để End User và Admin hiểu rõ cách hệ thống vận hành.

---

## 1. Tại sao tách riêng Brand Profile và Topic?

Trước khi nâng cấp, thông tin thương hiệu và các mảng kiến thức dễ bị gộp chung vào một danh sách phẳng. Thiết kế đó gây ra hai vấn đề:

- **Trộn ngữ cảnh nhiều dự án:** Khi người dùng vận hành nhiều fanpage hoặc thương hiệu khác nhau (ví dụ trang pháp lý tách biệt với trang bán phần mềm), AI không biết bộ quy tắc nào thuộc kênh nào.
- **Phình kích thước prompt:** Nạp toàn bộ ghi chú vào mỗi câu chat làm tăng độ trễ, tốn token và khiến AI loãng trọng tâm.

Kiến trúc mới chia dữ liệu thành 2 tầng riêng biệt:

- **Brand Profile (`BrandProfile`)**: đại diện cho từng thương hiệu độc lập, chứa `slug` chuẩn hóa, cờ mặc định (`isDefault`) và danh sách kênh áp dụng tự động (`integrationIds`).
- **Topics (`BrandMemory`)**: chứa từng chủ đề bên trong một Brand (`core`, `products`, `tone`, `hashtags`, `competitors` và các chủ đề tự thêm).

Khi chat, `LoadToolsService` chỉ tự nạp tối đa nội dung `core` (hoặc chủ đề cần thiết) của Brand đang được chọn hoặc khớp theo kênh. Các Brand khác trong workspace chỉ hiện dưới dạng danh sách tên gợi ý để AI chủ động gọi `readBrandMemoryTool` khi được nhắc tới. Ngoài ra, việc tách riêng trường `title` (hiển thị tiếng Việt có dấu) và `topic` (slug ASCII không dấu) giữ cho tên nút bấm dễ đọc nhưng khóa tra cứu cho AI không bị lỗi ký tự tiếng Việt.

---

## 2. Cơ chế đọc web dùng chung Browserless và phòng tránh lỗi

Postiz sử dụng một container trình duyệt nhẹ `postiz-browserless` chạy với cấu hình `CONCURRENT=1` để giữ mức RAM server ổn định. Chính trình duyệt này đôi lúc cũng phục vụ việc xuất bản bài đăng tự động.

Để AI đọc trang web không làm kẹt tác vụ xuất bản:

- `WebReaderService` xin một khóa phân tán ngắn hạn trên Redis (`browserless:lock`, TTL 20 giây) trước khi mở trang.
- Nếu trình duyệt đang bận chạy phiên khác, `webBrowseTool` lập tức trả về thông báo `browser_busy` thay vì chờ treo request.
- Mọi URL đi qua `assertPublicHttpUrl` kiểm tra phân giải DNS nhằm chặn hoàn toàn các dải IP nội bộ hoặc host Docker (chống tấn công SSRF).

---

## 3. Tại sao sửa triệt để lỗi AI đặt nhầm ngày quá khứ?

Khi để LLM tự tính toán ngày tháng từ các cụm từ tương đối như *"7h15 sáng mai"* hoặc *"9h sáng mai"*, mô hình ngôn ngữ thường gặp sai lệch do nhầm múi giờ giữa UTC của server và `Asia/Ho_Chi_Minh`, hoặc do suy diễn sai ngày hiện tại từ lịch sử hội thoại cũ.

Hệ thống xử lý tận gốc vấn đề này qua **3 lớp bảo vệ độc lập**:

- **Lớp 1 — Công cụ tính toán xác định (`ResolveScheduleTimeTool`):** AI bị yêu cầu gọi tool này trước khi đề xuất lịch. Tool đọc đồng hồ thực tế của server, cộng chính xác `dayOffset` trong múi giờ người dùng (ưu tiên `dayOffset` hơn `localDate` nếu AI truyền nhầm cả hai) rồi xuất ra chuỗi `scheduledDateUtc`.
- **Lớp 2 — Kiểm soát trực tiếp trên `ApprovalCard`:** Người dùng xem lại chính xác ngày giờ quy đổi, có thể chỉnh bằng preset hoặc `datetime-local`. Nút duyệt tự khóa nếu giờ chọn nằm ở quá khứ. Khi bấm **Duyệt & Thực thi**, khung giờ người dùng xác nhận (`userSelectedScheduleUtc`) được gửi kèm ngữ cảnh thực thi.
- **Lớp 3 — Chốt chặn Backend (`IntegrationSchedulePostTool`):** Nếu người dùng vừa xác nhận giờ trên thẻ duyệt, tool ghi đè `date` bằng `approvedScheduleUtc` từ `RequestContext`. Mọi ngày đặt lịch không có múi giờ rõ ràng hoặc nhỏ hơn `hiện tại + 30 giây` đều bị server từ chối.

---

## 4. Tổ chức 4 nhóm Tool Groups và 3 tầng Approval Policy

Thay vì liệt kê rời rạc 26 công cụ trong một prompt phẳng, `LoadToolsService` nhóm công cụ theo đúng dòng công việc của một team marketing (**Research → Creator → Scheduler & Ops → Brand Admin**) và gắn cờ trạng thái `WorkflowStageBadge` lên thanh tiêu đề để người dùng biết AI đang ở giai đoạn nào.

Chính sách **Approval Policy** tách biệt rạch ròi giữa phiên chat trên giao diện (`ui === 'true'`) và phiên chạy nền (`ui === 'false'`):

- Trong chat web, tham số `approved=true` trên tool ghi/xóa bài được kiểm tra trực tiếp ở backend (`approval.helper.ts`). Dù AI có cố gọi nhầm tool tạo/xóa bài khi đang ở chế độ `ask` hoặc `auto_draft`, backend sẽ chặn lại và trả về chỉ dẫn bắt buộc gọi `approveAction` hiển thị thẻ duyệt cho con người quyết định.
- Trong chế độ chạy nền (AI Routines hoặc Telegram Intake), không có người bấm thẻ duyệt nên quyền hạn được siết bằng **Output Mode** (`draft_only`, `notify_only`, `auto_schedule`) ngay tại lớp thực thi tool.

---

## 5. Tại sao AI Routines chạy trên Temporal và tách khỏi AutoPost?

Postiz vốn có sẵn tính năng `AutoPost` chạy trên Temporal chuyên theo dõi RSS/URL cố định. Việc tạo hệ thống **AI Routines** (`AiRoutine` + `AiRoutineRun`) tách biệt giúp:

- Không làm ảnh hưởng luồng `AutoPost` hiện có của hệ thống.
- Tận dụng `ScheduleClient` chuẩn của Temporal hỗ trợ sẵn múi giờ (`timezone`), lịch hàng tuần/interval/one-off/cron và cơ chế `ScheduleOverlapPolicy.SKIP` (tự bỏ qua nếu lượt trước chưa xong).
- Cách ly quyền thực thi theo `outputMode`: khi Routine đặt `draft_only`, ngay cả khi prompt yêu cầu đăng ngay, tool phía dưới vẫn ép `type` về `'draft'` để tránh xuất bản nhầm ngoài kiểm soát.
- Nhật ký lỗi được tách thành từng dòng `AiRoutineRun` độc lập và báo về Notification bell thay vì làm kẹt chuỗi công việc lặp.

---

## 6. Cơ chế Redis Debounce của Telegram Intake và Bảo mật Hồ sơ

### Vì sao cần Redis Debounce cho Telegram?

Khi gửi tin từ điện thoại qua Telegram, người dùng hiếm khi gói toàn bộ nội dung vào đúng một tin nhắn: họ thường gửi 1 ảnh trước, 1 link ngay sau đó và 1 dòng chú thích tiếp theo. Nếu phản hồi ngay lập tức ở tin thứ nhất, AI sẽ tạo ra nhiều bài nháp rời rạc và thiếu thông tin.

`IntakeService` xử lý luồng này qua cơ chế phối hợp ba key Redis:

- Mọi tin đến hợp lệ (sau bước kiểm tra `X-Telegram-Bot-Api-Secret-Token` và `TELEGRAM_ALLOWED_CHAT_IDS` fail-closed) được nối vào danh sách `intake:session:{orgId}:tg:{chatId}`.
- Đồng thời hệ thống đặt một mã ngẫu nhiên (`nonce`) mới vào `intake:debounce:tg:{chatId}` và khởi tạo đồng hồ chờ `TELEGRAM_DEBOUNCE_SECONDS`. Mỗi tin nhắn kế tiếp sẽ cập nhật lại `nonce` mới và lùi thời điểm thực thi.
- Khi đồng hồ kết thúc mà `nonce` vẫn trùng khớp, worker xin khóa `intake:lock:tg:{chatId}`, đọc đúng số lượng tin nhắn đang có bằng `LRANGE` rồi cắt phần đã nhận bằng `LTRIM`. Thiết kế này bảo đảm các tin gửi xen vào trong lúc AI đang suy nghĩ không bị xóa mất.

### Nguyên tắc bảo mật khi Export / Import Hồ sơ AI (`.md`)

- **Allowlist khi Export:** Chức năng xuất chỉ lấy siêu dữ liệu cấu trúc (`version`, `workspaceName`, tên model, `approvalMode`, danh sách Brand/Topic và danh sách Routine). Các trường chứa token, API key, secret webhook hoặc credential URL hoàn toàn không nằm trong truy vấn xuất.
- **Lọc đa lớp (`redactSecrets`) & Hạ trạng thái an toàn khi Import:** Mọi nội dung nhập vào từ file `.md` (giới hạn `512 KB`) đều đi qua hàm lọc biểu thức chính quy để biến key/token thành `«redacted»`. Đồng thời mọi `AiRoutine` nhập về đều bị server ghi đè `isActive: false` và bỏ trống kênh gắn kết nhằm tránh kích hoạt chạy tự động ngoài ý muốn trên workspace mới.
