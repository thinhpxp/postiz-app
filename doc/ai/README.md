# Tài liệu hướng dẫn sử dụng hệ thống AI Agent Team (Postiz)

Bộ tài liệu này hướng dẫn cài đặt, sử dụng và kiểm thử các tính năng AI Agent Team trong Postiz. Toàn bộ cấu trúc áp dụng mô hình **Diataxis** để tách riêng việc học làm quen, thao tác theo tác vụ, tra cứu thông số và hiểu cơ chế hệ thống.

> **Phạm vi tài liệu:** Các tính năng AI Agent Team trong Postiz gồm Web Reader, Brand Memory nhiều hồ sơ, Approval Card chọn giờ, AI Routines trên Temporal, Telegram Bot Intake và Export/Import Hồ sơ AI (`.md`). Hệ thống không tích hợp Zalo do API chưa ổn định.

---

## Tổng quan chức năng và mục đích sử dụng

Trước khi đi vào hướng dẫn chi tiết, bảng dưới đây tóm tắt vai trò thực tế của từng chức năng mới:

| Chức năng | Dùng để làm gì? | Lợi ích chính |
| --- | --- | --- |
| **Brand Memory** (`BrandProfile` & `Topics`) | Ghi nhớ thông tin thương hiệu, sản phẩm, giọng văn, hashtag và quy tắc riêng cho từng dự án. | Giúp AI nắm bắt ngữ cảnh ngay lập tức, bạn không phải nhập lặp lại mô tả thương hiệu trong mỗi cuộc chat mới. |
| **Đọc trang web (`Web Reader`)** | Cho phép AI tự mở và đọc nội dung từ đường dẫn (`URL`) công khai bạn dán vào chat (kể cả trang SPA). | Tiết kiệm thời gian copy-paste; AI tự tổng hợp thông tin gốc rồi chuyển thành bài đăng phù hợp từng kênh. |
| **Thẻ duyệt (`Approval Card`) & `Approval Mode`** | Hiển thị tóm tắt bài viết/thao tác để bạn kiểm tra và chỉnh lại giờ đăng trước khi AI thực thi, kèm 3 mức duyệt cho Admin. | Ngăn AI tự ý đăng bài sai giờ, sai kênh hoặc xóa nhầm dữ liệu mà vẫn giữ quy trình duyệt nhanh gọn. |
| **Chuẩn hóa giờ & Nhãn tiến trình** | Quy đổi chính xác yêu cầu *"sáng mai"*, *"tối nay"* sang giờ tương lai thực tế và hiện bước AI đang làm. | Tránh lỗi AI đặt nhầm bài vào ngày quá khứ và giúp bạn theo dõi rõ AI đang đọc web, kiểm tra kênh hay chờ duyệt. |
| **AI Routines (Temporal)** | Lập lịch cho AI chạy nền định kỳ (hàng tuần, theo giờ, 1 lần hoặc cron) để tự soạn Draft hay báo cáo. | Tự động hóa các đầu việc lặp lại (bản tin đầu tuần, tái chế bài cũ, báo cáo tuần) kể cả khi bạn không online. |
| **Telegram Bot Intake** | Nhận ý tưởng, đường dẫn và ảnh gửi nhanh từ bot Telegram rồi tự gom nhóm thành bài Draft trên Postiz. | Chớp nhanh ý tưởng và tạo bản nháp ngay trên điện thoại mà không cần mở trình duyệt quản trị. |
| **Export / Import Hồ sơ AI (`.md`)** | Xuất và nhập cấu hình Brand Memory cùng AI Routines dưới dạng tệp Markdown có YAML frontmatter. | Sao lưu cấu hình đội ngũ AI hoặc chuyển nhanh sang workspace khác mà không bao giờ làm lộ API key hay token. |

---

## Chọn tài liệu theo vai trò và nhu cầu

### Dành cho End User (Người sáng tạo nội dung / Vận hành kênh)

| Nhu cầu | Loại tài liệu | Tài liệu | Mục tiêu đạt được |
| --- | --- | --- | --- |
| Mới bắt đầu lần đầu | Tutorial | [tutorial-first-ai-campaign.md](./tutorial-first-ai-campaign.md) | Tạo Brand đầu tiên, bảo AI đọc link viết bài và duyệt lịch đăng qua thẻ xác nhận. |
| Làm việc hằng ngày | How-to Guide | [how-to-end-user.md](./how-to-end-user.md) | Quản lý nhiều Brand & chủ đề con, dùng Approval Card, chạy AI Routines và gửi tin qua Telegram. |
| Tra cứu nút bấm & giới hạn | Reference | [reference.md](./reference.md) | Xem nhanh đường dẫn UI, giới hạn ký tự/dòng và ý nghĩa từng trạng thái. |

### Dành cho Admin (Quản trị viên hệ thống / Người kiểm thử QA)

| Nhu cầu | Loại tài liệu | Tài liệu | Mục tiêu đạt được |
| --- | --- | --- | --- |
| Thiết lập, phân quyền & QA | How-to Guide | [how-to-admin.md](./how-to-admin.md) | Cấu hình AI Provider, Approval Mode, Telegram Webhook bảo mật, Export/Import `.md` và kiểm thử 4 phase. |
| Tra cứu cấu hình & API | Reference | [reference.md](./reference.md) | Xem tên biến `PlatformConfig`, endpoint API/Webhook, chính sách bảo mật và giới hạn hệ thống. |
| Hiểu kiến trúc & lý do thiết kế | Explanation | [explanation.md](./explanation.md) | Nắm cơ chế chọn Brand tự động, xử lý múi giờ, Temporal Schedule và Redis Debounce. |

---

## Lối vào nhanh trên giao diện Postiz

- **Không gian chat AI & quản lý nhanh:** `/agents`
- **Mở thẳng hộp thoại AI Routines:** `/agents?tab=routines`
- **Trung tâm cấu hình Admin (AI, Brand Memory, Routines, Telegram, Export/Import):** `/settings?tab=agents`
- **Trang xem trước bài viết (Preview):** `/p/<postId>?share=true`

