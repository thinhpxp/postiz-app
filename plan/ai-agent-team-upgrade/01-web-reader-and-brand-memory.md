# Phase 1: Tool Duyệt Web (`postiz-browserless`) & Brand Memory

> **Mục tiêu:** Giải quyết 2 nhu cầu thực tế nhất với chi phí thay đổi thấp nhất:
> 1. AI đọc trực tiếp nội dung bài viết / trang sản phẩm từ URL người dùng gửi trong chat.
> 2. AI ghi nhớ lâu dài văn phong, sản phẩm, tệp khách hàng và quy tắc riêng của từng Organization (`Brand Memory`).

---

## Phần A: Tool Duyệt Web tái sử dụng `postiz-browserless`

### 1. Tài nguyên tái sử dụng
- Container `postiz-browserless` (`ws://browserless:3000?token=postiz_browserless_secure_key_2026`) — đang chạy production, cấu hình `CONCURRENT=1`.
- Lớp [`BaseBrowserBot`](../../libraries/nestjs-libraries/src/integrations/social/browser-bot/base-browser.bot.ts): đã có `getBrowser()` (kết nối qua CDP WebSocket, trả về `Browser` object từ `puppeteer.connect()`) và `createStealthPage()`. Lưu ý: **phải dùng `browser.disconnect()` thay vì `browser.close()`** khi kết thúc — vì đây là remote connection, không phải local launch.

### 2. Thiết kế kỹ thuật
- **Tạo `WebReaderService`** (kế thừa `BaseBrowserBot`, không phải một `AgentTool` trực tiếp):
  - **Bảo vệ SSRF (cần viết mới — Postiz hiện chưa có netguard tương đương)**: Reject URL có hostname resolve về IP nội bộ (`127.0.0.1`, `10.x`, `172.16.x`, `192.168.x`, `169.254.x`, `localhost`) trước khi gọi browserless.
  - **Tối ưu tài nguyên `CONCURRENT=1`** — Quy tắc bắt buộc:
    - Dùng Redis string lock `SET browserless:lock 1 NX EX 20` trên `postiz-redis` — nếu lock đang bị giữ (Facebook/X bot đang đăng bài), trả ngay lỗi `"browser_busy"` cho Agent thay vì queue chờ dài.
    - Chặn tải font/media nặng (`request interception` bỏ qua `font`, `media`, chỉ giữ `document` và XHR/fetch cần thiết cho SPA) để trang load trong 3–8 giây.
    - **Luôn gọi `page.close()` và `browser.disconnect()` trong khối `finally`** — tuyệt đối không dùng `browser.close()` vì đây là remote CDP connection.
    - Timeout cứng: `page.goto(url, { timeout: 15000 })`.
  - **Trích xuất nội dung sạch**:
    - Lấy `title`, `meta description`, `og:image`, nội dung text chính (loại bỏ `script`, `style`, `nav`, `footer`, `header`), cắt gọn tối đa **8.000 ký tự** để không tràn context LLM nhẹ.
- **Đăng ký Tool mới cho Mastra Agent**:
  - Tạo [`libraries/nestjs-libraries/src/chat/tools/web.browse.tool.ts`](../../libraries/nestjs-libraries/src/chat/tools/web.browse.tool.ts) (`webBrowseTool`) implement interface `AgentToolInterface`.
  - Đăng ký vào [`libraries/nestjs-libraries/src/chat/tools/tool.list.ts`](../../libraries/nestjs-libraries/src/chat/tools/tool.list.ts) — thêm vào cuối mảng `toolList`.

---

## Phần B: Brand / Workspace Memory có lọc Secret

### 1. Thiết kế lưu trữ (Prisma / PostgreSQL)
Thay vì lưu file rời rạc dễ mất khi rebuild container, lưu vào PostgreSQL gắn theo `organizationId` (chuẩn multi-tenant của Postiz):
- Thêm model `BrandMemory` trong `schema.prisma`:
  - `id`, `organizationId` (quan hệ với `Organization`, unique theo `organizationId + topic`)
  - `topic` (`"core"` — luôn nạp vào prompt; hoặc `"products"`, `"tone"`, `"hashtags"`, `"competitors"` — đọc theo nhu cầu)
  - `content` (Markdown text, giới hạn `"core"` tối đa 200 dòng / 16KB)
  - `updatedAt`

> **[!NOTE] Tại sao không dùng `mastra_knowledge_records`?**
> Bảng `mastra_knowledge_records` được quản lý nội bộ bởi Mastra Knowledge API và cần vector embedding/index — phức tạp hơn nhiều so với nhu cầu. `BrandMemory` Prisma model đơn giản hơn, kiểm soát trực tiếp và phù hợp với pattern multi-tenant của Postiz. Có thể migrate sang Mastra Knowledge ở phase sau nếu cần semantic search.

### 2. Bộ lọc an toàn (`redact`)
Học hỏi từ `aiSocialTeam/server/botteam/memory.py`:
- Viết helper `redactSecrets(text: string): string` để tự động thay thế mọi chuỗi giống API Key (`sk-...`, `AIzaSy...`, `AQ....`, `ghp_...`, `xoxb-...`, `Bearer ...`, `password=...`) thành `«redacted»` trước khi ghi xuống DB.

### 3. Nạp vào Agent & Giao diện Quản lý
- **Backend ([`load.tools.service.ts`](../../libraries/nestjs-libraries/src/chat/load.tools.service.ts))**:
  - Trong hàm `instructions` của Mastra `Agent` (xem `agent()` method — đây là arrow function nhận `requestContext`):
    - Đọc `organizationId` từ `requestContext.get('organizationId')`.
    - Query `BrandMemory` theo `organizationId` + `topic = "core"`.
    - Chèn vào system prompt dưới dạng `<brand_context>...</brand_context>` (đặt sau phần hướng dẫn chung, trước ví dụ).
  - Thêm tool `saveBrandMemoryTool` và `readBrandMemoryTool` để Agent tự cập nhật kiến thức khi người dùng yêu cầu (ví dụ: *"Hãy nhớ sản phẩm mới này..."*).
- **Frontend (`/settings?tab=agents`):**
  - Thêm card **"Bộ nhớ Thương hiệu (Brand Memory)"** cho phép xem, chỉnh sửa trực tiếp văn phong, đối tượng mục tiêu, sản phẩm chủ lực theo từng `topic`.

---

## 3. Kế hoạch Kiểm thử Phase 1
1. Dán 1 link bài báo/landing page vào `/agents/new` → Agent gọi `webBrowseTool` → tóm tắt đúng nội dung và viết thành bài đăng Facebook/Threads.
2. Thử dán URL nội bộ (`http://127.0.0.1:3000` hoặc `http://postiz-postgres:5432`) → bị chặn SSRF, Agent nhận lỗi rõ ràng thay vì crash.
3. Mở 2 tab chat đồng thời, cả hai cùng dán URL → chỉ 1 tab nhận kết quả, tab còn lại nhận thông báo `"browser_busy"` và tự thử lại (không làm gián đoạn bot đăng bài Facebook/X đang chạy).
4. Lưu Brand Memory có chứa chuỗi giả lập `sk-test1234567890123456` → kiểm tra DB thấy đã được `redact` thành `«redacted»`.
5. Mở cuộc chat mới (`/agents/new`) → không cần nhắc lại, AI tự động viết đúng giọng văn đã lưu trong Brand Memory.

