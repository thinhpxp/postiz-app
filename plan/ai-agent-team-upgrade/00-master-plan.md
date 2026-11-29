# Kế hoạch Tổng thể: Nâng cấp Hệ thống AI Agent của Postiz (Học hỏi từ `aiSocialTeam`)

> **Mục tiêu:** Biến Trợ lý AI đơn lẻ hiện tại của Postiz (`LoadToolsService` + `CopilotKit`) thành một hệ sinh thái **Multi-Agent chuyên nghiệp**, có **trí nhớ thương hiệu (Brand Memory)**, **đọc web thực tế qua `postiz-browserless`**, **phê duyệt an toàn (Approval Cards)**, **tự động chạy định kỳ qua `Temporal`** và **nhận lệnh qua Telegram / Zalo**.
>
> **Trạng thái baseline (đã hoạt động):** Hệ thống AI Agent hiện tại đã xác nhận hoạt động — người dùng có thể chat với Agent tại `/agents/new`, AI phản hồi và sử dụng tools thành công.

---

## 1. Nguyên tắc Triển khai & Tối ưu Tài nguyên

1. **Tối đa hóa tái sử dụng hạ tầng sẵn có (Zero New Heavy Containers):**
   - Không dựng thêm Playwright mới hay Cron Daemon mới: dùng lại `postiz-browserless`, `temporal`, `postiz-redis`, `postiz-postgres`, `PlatformConfigService` và `CopilotKit`.
   - Ngoại lệ duy nhất được phép: `zalo-service` tùy chọn (tắt mặc định) ở Phase 4.
2. **Bảo vệ tài nguyên máy chủ Production:**
   - `postiz-browserless` giới hạn `CONCURRENT=1`: mọi tác vụ duyệt web của AI **phải** dùng Redis lock (`browserless:lock` trên `postiz-redis`) với timeout tối đa 15 giây; nếu đang bận (Facebook/X bot đang đăng bài) thì trả về lỗi ngay cho Agent thay vì queue chờ dài.
   - Giới hạn ngân sách prompt (tối đa 8.000 ký tự trích xuất/URL) để không tràn context LLM nhẹ như `gemini-3.1-flash-lite`.
   - Khi build production: dừng `frontend` + `orchestrator` PM2 trước, dùng `NODE_OPTIONS='--max-old-space-size=4096'` để tránh OOM (server chỉ có ~2GB heap mặc định).
3. **Tuân thủ quy chuẩn Deploy nhanh (`.agents/rules/deployment-and-snapshot.md`):**
   - Chỉ build đích danh package thay đổi (ví dụ chỉ `backend` nếu không đụng frontend).
   - Chỉ chạy `docker commit --no-pause postiz postiz:slim-custom` **một lần duy nhất** sau khi đã nghiệm thu từng Phase — không commit giữa chừng khi đang debug.

---

## 2. Bản đồ Tái sử dụng Tài nguyên Hiện có

| Hạng mục nâng cấp | Hạ tầng / Code sẵn có trong Postiz | Thành phần cần bổ sung | Độ phức tạp |
| :--- | :--- | :--- | :---: |
| **Web Reader / Research** | `postiz-browserless` + `BaseBrowserBot.getBrowser()` (kết nối CDP, `browser.disconnect()` trong `finally`) | `web.browse.tool.ts` + SSRF guard + Redis lock | 🟡 Trung bình |
| **Brand Memory** | `PostgresStore` (`mastra.store.ts`), `Organization`, `Signatures`, `PlatformConfigService` | Prisma model `BrandMemory` + `redactSecrets()` + UI `/settings?tab=agents` | 🟡 Trung bình |
| **Approval Cards (HITL)** | `CopilotKit` — `renderAndWaitForResponse` **đã dùng** cho `manualPosting` tại [`agent.chat.tsx:407`](../../apps/frontend/src/components/agents/agent.chat.tsx#L407) | `approvalMode` config (`PlatformConfig`) + `<ApprovalCard />` component | 🟡 Trung bình |
| **Multi-Agent (Tool Routing)** | `@mastra/core ^1.67.0` (`Agent` class) + 22 tools trong `tool.list.ts` | Tool-group routing (không phải true agent-to-agent handoff; xem ghi chú bên dưới) | 🔴 Cao |
| **AI Routines (Định kỳ)** | `temporal` + `apps/orchestrator` (7 activities, 10+ workflows, `TemporalService` từ `nestjs-temporal-core`) | Prisma model `AiRoutine` + `AiRoutineRun` + activity + workflow + UI | 🔴 Cao |
| **Telegram / Zalo Intake** | `postiz-redis`, `PlatformConfigService` (AES-256-CBC), `/uploads/`, `Notifications` | `TelegramBot` webhook adapter + Redis debounce + (tùy chọn: `zalo-service`) | 🟡 Trung bình |
| **Export / Import AI Profile** | `BrandMemory`, `AiRoutine`, `PlatformConfig` | API + UI xuất/nhập file `.md` (YAML frontmatter + `redactSecrets()`) | 🟢 Thấp |

> **[!NOTE] Ghi chú về Multi-Agent Architecture:**
> `@mastra/core ^1.67.0` hỗ trợ nhiều `Agent` trong cùng `Mastra` instance, nhưng **agent-to-agent handoff tự động** (một Agent gọi Agent khác như tool) là tính năng thực nghiệm. Khuyến nghị Phase 2: thực hiện theo kiểu **tool-group routing** — Master Agent giữ toàn bộ tools nhưng system prompt hướng dẫn rõ ràng vai trò, không phải spawn sub-agent thật sự. Giữ lại kiến trúc sub-agent thật cho sau khi `@mastra/core` ổn định hơn.

---

## 3. Lộ trình Thực hiện theo 4 Phase

| Phase | Tên Phase | Tài liệu chi tiết | Giá trị mang lại ngay | Ước tính effort |
| :--- | :--- | :--- | :--- | :---: |
| **Phase 1** | **Web Reader & Brand Memory** | [`01-web-reader-and-brand-memory.md`](./01-web-reader-and-brand-memory.md) | AI đọc được link web/sản phẩm thật & nhớ văn phong thương hiệu, không cần nhắc lại mỗi lần chat. | ~3–5 ngày |
| **Phase 2** | **Approval Cards & Multi-Agent Routing** | [`02-approval-and-multi-agent.md`](./02-approval-and-multi-agent.md) | Kiểm soát an toàn bằng nút Duyệt/Từ chối trên UI; prompt Agent rõ vai trò hơn. | ~3–5 ngày |
| **Phase 3** | **AI Routines trên Temporal** | [`03-ai-routines-temporal.md`](./03-ai-routines-temporal.md) | AI tự động nghiên cứu trend & tạo bản nháp hàng tuần/hàng ngày theo lịch, gửi thông báo chờ duyệt. | ~5–7 ngày |
| **Phase 4** | **Telegram / Zalo Intake & Export Profile** | [`04-telegram-zalo-intake.md`](./04-telegram-zalo-intake.md) | Gửi ảnh + ghi chú qua Telegram/Zalo để AI tự gom thành bài nháp trên Postiz. | ~5–7 ngày |

---

## 4. Tiêu chí Nghiệm thu Chung

- Không làm gián đoạn tính năng đăng bài hiện tại (Facebook, Threads, X, TikTok, YouTube...) và không gây tràn RAM container (`backend`, `frontend`, `orchestrator`, `postiz-browserless`).
- Toàn bộ secret (API key, Bot token, cookie) đều được mã hóa qua `AuthService.fixedEncryption` và không bao giờ lọt vào Brand Memory hoặc file Export.
- Giao diện hỗ trợ đầy đủ tiếng Việt & tiếng Anh, đồng bộ với cấu hình Multi-Provider AI (`AI_API_KEY`, `AI_MODEL`, `AI_BASE_URL`, `AI_AUTH_STRATEGY`) đã triển khai.
- Mỗi Phase phải có test case cụ thể xác minh feature mới **không break** baseline chat agent đang hoạt động.

