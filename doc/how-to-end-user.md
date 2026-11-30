# Hướng dẫn thao tác cho End User

Tài liệu này cung cấp các bước thực hiện từng tác vụ hằng ngày trên hệ thống AI Agent Team của Postiz.

---

## 1. Quản lý nhiều Brand Profile và Chủ đề con (Topics)

**Mục đích:** **Brand Memory** là chức năng ghi nhớ dài hạn các đặc điểm cốt lõi của thương hiệu (sản phẩm, giọng văn, tệp khách hàng, hashtag, quy tắc cấm...). Nhờ bộ nhớ này, AI Agent nắm bắt ngay bối cảnh khi trò chuyện, giúp bạn tiết kiệm thời gian vì không phải nhập đi nhập lại thông tin thương hiệu ở mỗi phiên chat mới.

**Khi nào dùng:** Khi bạn quản lý một hoặc nhiều thương hiệu, fanpage, dự án có giọng văn và sản phẩm khác nhau.

### Tách biệt Brand Profile và Topic

- **Brand Profile** là hồ sơ của một thương hiệu hoặc dự án (ví dụ `sapnhap.org`, `Drafting Hub`).
- **Topic (Chủ đề)** là từng mảng thông tin nằm bên trong một Brand Profile, gồm 5 chủ đề gợi ý (`Core Brand`, `Sản phẩm / Dịch vụ`, `Giọng văn & Mẫu câu`, `Hashtags & CTA`, `Đối thủ & Tham chiếu`) và các chủ đề tự tạo thêm.

### Tạo Brand Profile mới và gán kênh tự động

1. Mở `/agents` → nhấn **Brand Memory** (hoặc vào `/settings?tab=agents` → khu vực **Brand Memory**).
2. Nhấn **+ Tạo Brand mới**, nhập tên thương hiệu và bấm **Tạo Brand**.
3. Chọn Brand vừa tạo:
   - Nhấn **Đặt làm mặc định** nếu muốn Brand này dùng cho mọi kênh chưa gán riêng.
   - Nhấn chọn từng kênh bên dưới mục **Kênh áp dụng tự động**. Khi bạn chọn kênh đó ở `/agents`, AI sẽ ưu tiên nạp Brand tương ứng.

### Thêm chủ đề con bằng tiếng Việt có dấu

1. Trong Brand Profile đang chọn, nhấn nút **+ Thêm chủ đề mới**.
2. Nhập tên chủ đề tiếng Việt đầy đủ (ví dụ `Nguồn quy định nhà nước` hoặc `Quy trình báo giá`).
3. Hệ thống tự chuyển tên thành slug chuẩn hóa (ví dụ `nguon-quy-dinh-nha-nuoc`) để AI tra cứu chính xác, đồng thời giữ nguyên tên tiếng Việt có dấu để hiển thị trên nút chọn.
4. Nhập nội dung và nhấn **Lưu nội dung**.

### Chỉ định Brand khi chat với AI

- Trên thanh công cụ `/agents`, chọn mục **Brand:**
  - **Tự động**: ưu tiên khớp theo kênh bạn đang tích chọn; nếu không khớp kênh thì lấy Brand mặc định.
  - **Chọn tên một Brand cụ thể**: ép AI sử dụng hồ sơ của Brand đó trong suốt cuộc trò chuyện.
  - **Không dùng Brand Memory**: tắt hoàn toàn dữ liệu Brand (phù hợp khi bạn viết nội dung ngoài lề).
- Bạn cũng có thể nêu thẳng tên hoặc slug Brand trong câu chat (ví dụ: *"Dùng Brand sapnhap.org viết giúp tôi..."*).

---

## 2. Chat với AI, đọc link web và duyệt trên Approval Card

**Mục đích:** Thay vì phải tự đọc tài liệu nguồn rồi chép lại vào khung chat, chức năng **Web Reader** cho phép AI tự truy cập đường dẫn công khai để lấy nội dung mới nhất. Kết hợp với **Approval Card** (thẻ duyệt tương tác) và nhãn tiến trình ở thanh tiêu đề, bạn luôn kiểm soát được AI đang làm bước nào và có thể chỉnh lại ngày giờ chính xác trước khi bài được lên lịch thật.

### Yêu cầu AI đọc nội dung từ đường dẫn (URL)

1. Dán trực tiếp URL công khai (`http://` hoặc `https://`) kèm yêu cầu vào khung chat.
2. Khi AI xử lý, quan sát huy hiệu tiến trình ở góc trên:
   - **Đọc trang web**: hệ thống đang trích nội dung trang (tối đa 8.000 ký tự văn bản chính).
   - **Đọc Brand Memory / Xem kênh / Tính giờ**: AI đang thu thập ngữ cảnh.
   - **Kiểm tra Schema Kênh**: AI đối chiếu quy tắc độ dài, định dạng ảnh/HTML của nền tảng.
   - **Chờ duyệt thao tác**: AI dừng chờ bạn quyết định trên thẻ xác nhận.

> **Lưu ý:** Nếu trình duyệt nền đang bận xuất bản một bài đăng khác, công cụ đọc web có thể báo `browser_busy`. Hãy đợi vài giây rồi yêu cầu AI thử lại. Chỉ URL công khai mới đọc được; các địa chỉ nội bộ hoặc localhost bị chặn tự động vì lý do bảo mật.

### Sử dụng Approval Card và chọn giờ đăng trực tiếp

Khi chế độ duyệt là **Hỏi duyệt** hoặc **Tự lưu Nháp**, thao tác ghi/lên lịch/xóa sẽ hiện thẻ **Approval Card**:

1. Kiểm tra badge loại hành động (**Lưu Nháp (Draft)**, **Lên lịch đăng**, **Đăng bài ngay**, **Cập nhật cấu hình bài**, **Xóa bài viết**, hoặc **Cập nhật Brand Memory**).
2. Với thẻ **Lên lịch đăng**, nếu muốn đổi giờ khác với đề xuất của AI:
   - Nhấn nút chọn nhanh (`+1 giờ`, `07:15 sáng mai`, `09:00 sáng mai`, `20:00 tối mai`), hoặc
   - Chỉnh trực tiếp ngày giờ ở ô **Chọn / chỉnh lại giờ đăng**.
   - Nếu AI gợi ý nhầm ngày quá khứ hoặc thiếu ngày cụ thể, hệ thống sẽ cảnh báo và khóa nút **Duyệt & Thực thi** cho tới khi bạn chọn mốc thời gian hợp lệ ở tương lai.
3. Nhấn **Duyệt & Thực thi** để AI thực hiện đúng thời điểm bạn đã chọn, hoặc nhập ghi chú chỉnh sửa rồi nhấn **Từ chối** để AI viết lại.

---

## 3. Lập lịch tác vụ tự động bằng AI Routines

**Mục đích:** **AI Routines** là chức năng hẹn giờ để AI Agent tự động làm việc ở chế độ nền theo lịch cố định (thông qua Temporal). Tính năng này giúp đội ngũ của bạn duy trì nhịp sản xuất đều đặn — như tự soạn bản nháp đầu tuần, viết lại bài cũ hiệu quả hoặc gửi tóm tắt báo cáo cuối tuần — mà không cần người trực tiếp mở chat nhắc AI mỗi lần.

**Khi nào dùng:** Khi bạn muốn AI tự động làm việc định kỳ (ví dụ thứ Hai tóm tắt tin tạo bản nháp, thứ Tư tái chế bài viết cũ, thứ Sáu gửi báo cáo tuần).

### Tạo AI Routine từ mẫu nhanh hoặc tạo mới

1. Mở hộp thoại **AI Routines** từ nút trên thanh tiêu đề `/agents` (hoặc truy cập `/agents?tab=routines` hay `/settings?tab=agents`).
2. Chọn 1 mẫu nhanh ở thanh **Mẫu nhanh** (`+ Bản tin đầu tuần`, `+ Tái chế bài viết cũ`, `+ Báo cáo tuần`) hoặc nhấn **+ Tạo AI Routine**.
3. Điền các trường thông tin:
   - **Tên tác vụ** và **Brand Profile áp dụng**.
   - **Prompt hướng dẫn cho AI**: mô tả rõ công việc AI cần làm.
   - **Tần suất chạy**:
     - `Hàng tuần`: chọn thứ (`T2`..`CN`) và giờ:phút.
     - `Lặp theo khoảng giờ`: nhập số giờ từ 1 đến 168.
     - `Chạy 1 lần (One-off)`: chọn ngày giờ cụ thể ở tương lai.
     - `Biểu thức Cron nâng cao`: nhập 5 phần cron chuẩn (ví dụ `0 9 * * 1`).
   - **Múi giờ**: mặc định lấy theo trình duyệt của bạn (ví dụ `Asia/Ho_Chi_Minh`).
   - **Chế độ đầu ra**:
     - **Chỉ tạo Draft (Khuyên dùng)**: AI chỉ được phép tạo bài nháp, không tự đăng và không tự sửa/xóa bài cũ.
     - **Chỉ gửi thông báo**: AI chỉ tổng hợp báo cáo dạng chữ và thông báo trên Postiz, không tạo bài.
     - **Tự động lên lịch / đăng**: cho phép AI tự đặt lịch đăng theo prompt.
   - **Kênh áp dụng**: chọn các kênh cụ thể hoặc bỏ trống để AI kiểm tra danh sách kênh hiện có.
4. Nhấn **Tạo Routine**. Routine mới luôn ở trạng thái **Tạm dừng** để đảm bảo an toàn.

### Chạy thử, bật lịch và xem lịch sử

1. Trên thẻ Routine vừa tạo, nhấn **Chạy thử ngay** để kiểm tra kết quả thực tế (chạy được cả khi Routine đang Tạm dừng).
2. Nhấn **Lịch sử** để theo dõi trạng thái (`running`, `success`, `failed`, `skipped`), đọc tóm tắt của AI và bấm vào link **Xem bài** mở trực tiếp bản nháp mới tạo.
3. Thông báo hoàn thành cũng được gửi tới biểu tượng chuông **Notifications** của Postiz kèm link xem bài.
4. Khi đã hài lòng với chất lượng đầu ra, nhấn **Bật lịch** để kích hoạt lịch tự động trên Temporal. Nhấn **Tạm dừng** bất cứ lúc nào để ngưng chạy định kỳ.

---

## 4. Gửi ý tưởng và ảnh nhanh từ Telegram

**Mục đích:** **Telegram Bot Intake** đóng vai trò như một hộp thư thu thập ý tưởng từ xa trên điện thoại. Khi bạn bắt gặp một đường dẫn hay hoặc chụp được vài tấm ảnh thực tế, bạn chỉ cần nhắn trực tiếp cho bot Telegram; hệ thống tự gom các tin nhắn rời rạc lại, tải ảnh lên kho Media của Postiz và nhờ AI tạo sẵn bản nháp **DRAFT** kèm link xem trước gửi lại cho bạn.

**Khi nào dùng:** Khi Admin đã cấu hình **Telegram Bot Intake** và thêm `chat_id` của bạn vào danh sách cho phép (`Allowed Chat IDs`).

1. Mở đoạn chat với bot Telegram của hệ thống.
2. Gửi nhanh một hoặc nhiều tin nhắn liên tiếp (ví dụ: tin 1 là link bài báo, tin 2 là ảnh minh họa, tin 3 là yêu cầu *"Tóm tắt bài này theo giọng Brand A, lưu làm Draft cho Facebook"*).
3. Chờ hết cửa sổ gom tin (**Debounce**, mặc định 6 giây sau tin nhắn cuối cùng):
   - Hệ thống tự tải ảnh/video đính kèm lên thư viện Media của Postiz.
   - AI gộp toàn bộ tin nhắn thành 1 ngữ cảnh duy nhất, viết bài và tạo bản **DRAFT** (hoặc đặt lịch nếu bạn ghi rõ giờ tương lai cụ thể và cấu hình cho phép).
4. Bot Telegram sẽ phản hồi lại tin nhắn kèm **liên kết xem trước (`/p/<postId>?share=true`)** để bạn mở duyệt ngay trên điện thoại hoặc máy tính.

