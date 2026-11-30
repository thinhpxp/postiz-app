# Tài liệu hướng dẫn sử dụng hệ thống AI Agent Team (Postiz)

Bộ tài liệu này hướng dẫn cài đặt, sử dụng và kiểm thử các tính năng AI Agent Team trong Postiz. Toàn bộ cấu trúc áp dụng mô hình **Diataxis** để tách riêng việc học làm quen, thao tác theo tác vụ, tra cứu thông số và hiểu cơ chế hệ thống.

> **Phạm vi tài liệu:** Web Reader & Multi-Brand Memory, Approval Card & Tool-Group Routing, AI Routines (Temporal), Telegram Bot Intake và Export/Import Hồ sơ AI (`.md`). Hệ thống không tích hợp Zalo do API chưa ổn định.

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
