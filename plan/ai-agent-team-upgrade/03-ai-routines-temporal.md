# Phase 3: AI Routines — Tự động hóa AI Định kỳ qua `Temporal`

> **Mục tiêu:** Biến Postiz từ công cụ "chờ người dùng hỏi mới làm" thành trợ lý chủ động chạy theo lịch (tìm trend hàng tuần, soạn sẵn bài nháp, hoặc gửi báo cáo hiệu quả định kỳ) bằng cách tận dụng cụm `temporal` + `apps/orchestrator` đã có sẵn.

---

## 1. Tài nguyên tái sử dụng
- Container `temporal` (`temporalio/auto-setup:1.28.1`) đang chạy ổn định.
- `apps/orchestrator/src/`: Đã có 7 activities (`PostActivity`, `AutopostActivity`, `EmailActivity`, `IntegrationsActivity`, `VideoActivity`, `MediaActivity`, `ClippingActivity`) và 10+ workflows. Pattern thêm mới: thêm vào `app.module.ts` (mảng `activities`) và export trong `workflows/index.ts`.
- `@temporalio/client ^1.14.0` đã có trong `package.json` root — `TemporalService` từ `nestjs-temporal-core` đã dùng trong backend để khởi động workflows.
- `NotificationsService` & `EmailActivity` / Webhooks: dùng để báo kết quả cho người dùng sau khi Routine chạy xong.

> **[!IMPORTANT] Phân biệt `AutoPost` và `AiRoutine`:**
> - `AutoPost` (đã có trong `schema.prisma` dòng 677) = tính năng **lên lịch tự động lặp lại bài đăng** (re-post theo chu kỳ). Không được nhầm lẫn hay ghi đè.
> - `AiRoutine` (cần thêm mới) = **agent AI chạy ngầm theo lịch** để *nghiên cứu, soạn nháp, phân tích*. Hai khái niệm hoàn toàn độc lập.

---

## 2. Thiết kế Dữ liệu & Backend

### 2.1. Schema Database (`schema.prisma`)
Thêm **2 model mới** (không đụng đến `AutoPost`):

**`AiRoutine`:**
- `id`: String (UUID)
- `organizationId`: String (quan hệ với `Organization`)
- `name`: String (vd: *"Soạn 3 bài nháp thứ 2 hàng tuần"*)
- `prompt`: String (chỉ dẫn chi tiết cho Agent)
- `agentRole`: `'master' | 'research' | 'creator' | 'analytics'`
- `scheduleType`: `'interval' | 'weekly' | 'once'`
- `cronExpression`: String (ví dụ `"0 8 * * 1"` = 8h sáng thứ 2)
- `timezone`: String (mặc định `"Asia/Ho_Chi_Minh"`)
- `outputMode`: `'draft_only' | 'notify_only' | 'auto_schedule'`
- `isActive`: Boolean (mặc định `false` — phải bật tay)
- `temporalScheduleId`: String (nullable — ID lịch đăng ký với Temporal Schedule API)
- `lastRunAt`, `lastStatus`, `lastError`

**`AiRoutineRun`** (lịch sử các lần chạy):
- `id`, `routineId` (FK → `AiRoutine`), `status` (`running | success | failed`), `summary`, `createdPostIds` (JSON array), `startedAt`, `finishedAt`.

### 2.2. Temporal Workflow & Activity (`apps/orchestrator`)

**Tạo `apps/orchestrator/src/activities/ai.routine.activity.ts`:**
- Đọc `AiRoutine` + `BrandMemory` của `organizationId`.
- Khởi tạo/gọi `MastraService` (sử dụng cấu hình `AI_*` đã lưu trong `PlatformConfig` — cần inject qua `DatabaseModule`).
- Ép ràng buộc an toàn theo `outputMode`: **mặc định chỉ cho phép tạo bài ở trạng thái `DRAFT`** (trừ khi người dùng bật `auto_schedule`).
- Lưu log vào `AiRoutineRun` và tạo `Notifications` trong Postiz (*"Routine 'Soạn bài thứ 2' đã tạo xong 3 bản nháp chờ bạn duyệt"*).

**Tạo `apps/orchestrator/src/workflows/ai.routine.workflow.ts`:**
- Dùng `Temporal ScheduleClient` (`@temporalio/client`) để tạo/tạm dừng/xóa lịch tự động theo đúng múi giờ của người dùng.
- Chống chạy chồng chéo: `OverlapPolicy.SKIP` — nếu lần chạy trước chưa xong thì bỏ qua lần mới.
- Export workflow tại `workflows/index.ts`; đăng ký activity trong mảng `activities` ở `app.module.ts`.

> **[!NOTE] Về `mastra_schedules` trong schema.prisma:**
> Bảng `mastra_schedules` (dòng 1504) là lịch nội bộ của Mastra Memory — không liên quan đến Temporal. `AiRoutine` dùng Temporal Schedule API riêng (lưu `temporalScheduleId`), không phụ thuộc vào `mastra_schedules`.

---

## 3. Giao diện Quản lý (`/agents?tab=routines` hoặc tab con trong `/settings?tab=agents`)
- Danh sách các **AI Routines** hiện có (Trạng thái Bật/Tắt, Lần chạy gần nhất, Số bài nháp đã tạo).
- Form tạo/sửa Routine:
  - Chọn mẫu nhanh (Templates): *Bản tin đầu tuần*, *Tái chế bài viết cũ*, *Báo cáo phân tích tuần*.
  - Chọn tần suất (Mỗi N giờ / Hàng tuần vào Thứ... lúc... / Chạy 1 lần) + Múi giờ (`Asia/Ho_Chi_Minh`).
  - Nút **"Chạy thử ngay" (Run Now)** để test kết quả trước khi bật tự động.
  - Modal xem lịch sử `AiRoutineRun` và mở nhanh các bản nháp vừa tạo.

---

## 4. Kế hoạch Kiểm thử Phase 3
1. Tạo 1 Routine *"Đọc trang X và tạo 1 bài nháp"*, bấm **Chạy thử ngay** → Kiểm tra `AiRoutineRun` ghi nhận `success`, xuất hiện 1 bài `DRAFT` trên Calendar và có thông báo chuông `Notifications`.
2. Đặt lịch chạy sau 2 phút theo múi giờ `Asia/Ho_Chi_Minh` → Temporal tự kích hoạt đúng giờ, không tạo 2 lần trùng nhau.
3. Bấm **Tạm dừng (Pause)** → Temporal Schedule ngừng kích hoạt; bật lại → tiếp tục theo lịch.
4. Xác nhận tính năng `AutoPost` hiện có không bị ảnh hưởng (re-post lặp bài vẫn chạy bình thường).

