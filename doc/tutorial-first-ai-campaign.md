# Tutorial: Tạo chiến dịch AI đầu tiên từ Brand Memory đến thẻ duyệt đăng bài

**Đối tượng:** End User mới làm quen hệ thống AI trong Postiz.  
**Mục tiêu:** Sau khoảng 10 phút, bạn sẽ hiểu cách kết hợp bộ nhớ thương hiệu với AI Agent để đọc bài viết từ một đường dẫn web và lên lịch đăng an toàn qua thẻ xác nhận.

Trong bài thực hành này, bạn sẽ lần lượt dùng 3 chức năng cốt lõi: **Brand Memory** để dạy AI hiểu thương hiệu một lần và dùng lại mãi về sau, **Web Reader** để AI tự đọc nội dung từ link tham khảo, và **Approval Card** để kiểm tra lại nội dung lẫn giờ đăng trước khi bài vào hàng chờ.

---

## Điều kiện cần có trước khi bắt đầu

- Tài khoản của bạn đã đăng nhập vào Postiz và có ít nhất 1 kênh mạng xã hội đang hoạt động (ví dụ Facebook Page).
- Quản trị viên đã cấu hình khóa AI trong **Cài đặt AI** (trạng thái góc trên trang `/agents` hiển thị **AI Active**).

---

## Bước 1: Mở giao diện Trợ lý AI

1. Truy cập mục **Agents** trên thanh điều hướng (`/agents`).
2. Kiểm tra thanh tiêu đề phía trên khung chat:
   - Huy hiệu màu xanh lá ghi **AI Active** kèm tên model đang dùng (ví dụ `gemini-3.1-flash-lite`).
   - Huy hiệu chế độ duyệt (mặc định là **Hỏi duyệt**).
3. Ở cột kênh bên trái, tích chọn 1 kênh mạng xã hội bạn muốn thử đăng (ví dụ kênh Facebook của bạn).

**Checkpoint:** Bạn thấy nút **Brand Memory**, nút **AI Routines** ở góc trên bên phải và ô nhập chat ở phía dưới.

---

## Bước 2: Tạo Brand Profile và ghi nhớ thông tin thương hiệu

1. Nhấn nút **Brand Memory** trên thanh tiêu đề của trang `/agents`.
2. Trong mục **1. Chọn Hồ sơ Brand**, nhấn **+ Tạo Brand mới**.
3. Nhập tên thương hiệu của bạn (ví dụ `Brand Thử Nghiệm`) rồi nhấn **Tạo Brand**.
   - Nếu đây là hồ sơ chính bạn hay dùng, nhấn **Đặt làm mặc định**.
   - Bạn có thể nhấn chọn kênh Facebook ngay dưới phần **Kênh áp dụng tự động** để lần sau cứ chọn kênh đó là hệ thống tự nạp Brand này.
4. Chuyển xuống phần chọn chủ đề bên dưới (`2. Chọn Chủ đề`). Nhấn vào thẻ **Core Brand**.
5. Điền nhanh 3–5 dòng mô tả sản phẩm, tệp khách hàng, tông giọng và quy tắc viết bài.
6. Nhấn **Lưu nội dung**.
7. Đóng hộp thoại Brand Memory.

**Checkpoint:** Danh sách xổ xuống **Brand:** trên thanh công cụ chat hiển thị đúng tên Brand bạn vừa tạo.

---

## Bước 3: Yêu cầu AI đọc một đường dẫn và đề xuất bài viết

1. Ở thanh công cụ trên khung chat, kiểm tra mục **Brand:** đang chọn đúng **Brand Thử Nghiệm** (hoặc **Tự động**).
2. Gõ một yêu cầu cụ thể kèm URL công khai vào khung chat và gửi. Ví dụ:

   > Hãy đọc nội dung bài viết tại `https://example.com/bai-viet-mau` rồi viết một bài đăng ngắn 3–4 câu cho Facebook theo đúng giọng văn của Brand hiện tại. Đề xuất lên lịch vào 09:00 sáng mai.

3. Quan sát huy hiệu tiến trình ở thanh tiêu đề: bạn sẽ thấy các nhãn chuyển lần lượt như **Đọc trang web**, **Đọc Brand Memory**, **Kiểm tra Schema Kênh**, rồi chuyển sang **Chờ duyệt thao tác**.

**Checkpoint:** AI không tự ý đăng ngay mà dừng lại và hiển thị một thẻ **Approval Card** ngay trong khung chat.

---

## Bước 4: Kiểm tra và duyệt trên Approval Card

1. Đọc kỹ nội dung xem trước, tên kênh mục tiêu và thời gian dự kiến trong thẻ **Lên lịch đăng**.
2. Thử tính năng điều chỉnh giờ trực tiếp trước khi duyệt:
   - Nhấn nút chọn nhanh **09:00 sáng mai** hoặc **07:15 sáng mai**, hoặc chỉnh trực tiếp ô **Chọn / chỉnh lại giờ đăng**.
   - Kiểm tra dòng **Xác nhận UTC:** hiện rõ múi giờ chuẩn tương ứng (không báo đỏ "nằm trong quá khứ").
3. Nhấn nút **Duyệt & Thực thi**.

**Checkpoint:** Thẻ duyệt chuyển sang trạng thái đã xác nhận. AI tạo bài viết xong và gửi lại cho bạn một liên kết xem trước dạng `/p/<postId>?share=true`.

---

## Bước 5: Kiểm tra kết quả cuối cùng

1. Nhấn vào đường dẫn preview bài viết AI vừa trả về để xem định dạng bài hiển thị thực tế.
2. Mở trang **Launches** (`/launches`) hoặc **Calendar** để kiểm tra bài viết nằm đúng ngày 09:00 sáng mai với trạng thái chờ đăng (`QUEUE`).
3. Nếu đây chỉ là bài thử nghiệm, bạn có thể xóa nó trong `/launches` hoặc gõ ngay vào khung chat: *"Xóa bài vừa tạo giúp tôi"* rồi xác nhận trên thẻ duyệt xóa bài.

---

## Bước tiếp theo

- Xem [how-to-end-user.md](./how-to-end-user.md) để quản lý nhiều Brand nâng cao, tạo **AI Routines** tự động theo tuần hoặc gửi ý tưởng trực tiếp qua Telegram.

