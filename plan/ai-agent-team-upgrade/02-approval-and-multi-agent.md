# Phase 2: Thẻ Phê Duyệt (Approval Cards) & Chuyên môn hóa Multi-Agent

> **Mục tiêu:**
> 1. Đưa quyền kiểm soát thực sự về tay người dùng trước các hành động thay đổi dữ liệu thật (lên lịch, sửa cài đặt bài, xóa bài).
> 2. Giảm tải cho 1 Agent đơn lẻ đang ôm hơn 22 tools bằng cách phân tách vai trò rõ ràng theo tư duy của `aiSocialTeam`.

---

## Phần A: Hệ thống Phê duyệt & Mức độ Tự chủ (`Approval Modes`)

### 1. Ba mức độ tự chủ cho từng Organization
Lưu trong `PlatformConfig` với key `AI_APPROVAL_MODE` (mã hóa qua `AuthService.fixedEncryption`):
1. **`ask` (An toàn - Khuyên dùng):** Mọi thao tác `integrationSchedulePostTool`, `postSettingsTool`, `deletePostTool`, `saveBrandMemoryTool` đều **bắt buộc hiển thị Thẻ Phê Duyệt** trên UI trước khi ghi xuống DB.
2. **`auto_draft` (Tạo nháp tự động):** AI được phép tự tạo bài ở trạng thái `DRAFT`, nhưng nếu chuyển sang `QUEUE` (lên lịch đăng thật) hoặc `DELETE` thì phải hiện Thẻ Phê Duyệt.
3. **`full` (Tự động hoàn toàn):** AI thực thi trực tiếp (phù hợp cho AI Routines chạy ngầm ở Phase 3 nếu người dùng cho phép).

### 2. Triển khai bằng CopilotKit (`renderAndWaitForResponse`)
- **Frontend ([`apps/frontend/src/components/agents/agent.chat.tsx`](../../apps/frontend/src/components/agents/agent.chat.tsx)):**
  - **Đã có:** `useCopilotAction` với `renderAndWaitForResponse` tại dòng 407 cho action `manualPosting` — đây là pattern chuẩn để bổ sung thêm.
  - **Mở rộng thêm** `useCopilotAction` với tên `approveAction` (hoặc `approveSchedule`, `approveDelete`), dùng `renderAndWaitForResponse` để render `<ApprovalCard />`:
    - Tóm tắt hành động (Ví dụ: *"Lên lịch đăng lên Fanpage ABC lúc 20:00 ngày 30/11"* hoặc *"Xóa bài viết ID xyz"*).
    - Nút **[Duyệt & Thực thi]** và **[Từ chối / Chỉnh sửa]**.
  - Trả kết quả `respond({ approved: true/false, reason?: string })` về cho Agent.
- **Backend:**
  - Nếu `approvalMode !== 'full'`, với thao tác xóa/lên lịch thật, tool trả về yêu cầu xác nhận thay vì thực thi trực tiếp; Agent nhận signal này và trigger Frontend Action chờ người dùng bấm duyệt.

---

## Phần B: Chuyên môn hóa Multi-Agent (Tool-Group Routing)

### 1. Kiến trúc hiện tại — 2 hệ thống AI song song
Postiz hiện có **2 hệ thống AI riêng biệt**, cần phân biệt rõ:

| Hệ thống | File | Framework | Mục đích |
| :--- | :--- | :--- | :--- |
| **Chat Agent** (interactive) | `load.tools.service.ts` → `copilot.controller.ts` | Mastra `Agent` + CopilotKit | Chat tương tác `/agents/new` |
| **Generator Graph** (batch) | `agent.graph.service.ts` | LangGraph `StateGraph` + Tavily | Sinh bài hàng loạt (category → topic → hook → content → image) |
| **Insert Graph** (indexing) | `agent.graph.insert.service.ts` | LangGraph `StateGraph` | Phân loại & lưu bài phổ biến vào `popularPosts` |

> **[!IMPORTANT] Chú ý khi thiết kế Phase 2:**
> Multi-Agent cho **Chat Agent** (Mastra) khác hoàn toàn với **Generator Graph** (LangGraph). Không gộp logic vào nhau. `AgentGraphService` không dùng tools từ `tool.list.ts` — nó dùng Tavily Search và DALL-E riêng.

### 2. Vấn đề của Chat Agent hiện tại
`LoadToolsService.agent()` nhồi toàn bộ 22 tools vào 1 Mastra Agent `postiz`, khiến:
- System prompt dài → tốn token → dễ gọi nhầm tool trên model nhẹ.
- Agent không có ngữ cảnh rõ ràng về giai đoạn nào đang làm (research / sáng tạo / lập lịch).

### 3. Giải pháp: Tool-Group Routing qua System Prompt (không phải true sub-agent)
> **[!NOTE] Tại sao không dùng agent-to-agent handoff thật?**
> `@mastra/core ^1.67.0` hỗ trợ nhiều `Agent`, nhưng agent-to-agent calling tự động là tính năng thực nghiệm, chưa ổn định. Phương án **tool-group routing** cho kết quả tương đương, dễ debug hơn, và không cần thay đổi controller hay CopilotKit.

Giữ nguyên 1 Mastra Agent `postiz`, nhưng:
- **Phân nhóm tools rõ ràng trong system prompt:**

```
[RESEARCH GROUP] webBrowseTool, postsListTool, readBrandMemoryTool
[CREATOR GROUP]  generateImageTool, generateVideoTool, uploadFromUrlTool, mediaListTool
[SCHEDULER GROUP] integrationListTool, integrationValidationTool, integrationSchedulePostTool, postSettingsTool, deletePostTool
[ADMIN GROUP]    groupListTool, saveBrandMemoryTool
```

- **Thêm hướng dẫn thứ tự công việc** trong `instructions` của Agent: Research → Create → Approve → Schedule.
- **Hiển thị tiến trình trên UI:** Badge trạng thái nhỏ trong `agent.chat.tsx` dùng `useCopilotReadable` hoặc CopilotKit state để hiển thị giai đoạn hiện tại.

### 4. Nâng cấp `AgentGraphService` (Generator Graph) — tùy chọn thêm
- Hiện tại `AgentGraphService` dùng Tavily Search (cần `TAVILY_API_KEY`) — nếu không có key thì `tools = []` → không research được.
- Có thể thay hoặc bổ sung `webBrowseTool` vào Graph State thay vì Tavily để tận dụng `postiz-browserless` đã có sẵn (không cần key bên ngoài).

---

## 3. Kế hoạch Kiểm thử Phase 2
1. Đặt `approvalMode = 'ask'` trong PlatformConfig, yêu cầu AI *"Xóa bài viết mới nhất"* → UI hiện Approval Card với tóm tắt bài sẽ xóa, bấm **Từ chối** → bài viết trong DB vẫn nguyên vẹn.
2. Đặt `approvalMode = 'auto_draft'`, yêu cầu AI *"Tạo bản nháp bài đăng Facebook về sản phẩm mới"* → AI tạo DRAFT không cần confirm; sau đó yêu cầu *"Lên lịch đăng bài đó lúc 9h sáng mai"* → phải hiện Approval Card.
3. Yêu cầu AI *"Đọc link X, tạo 1 ảnh minh họa và lên lịch đăng Facebook lúc 9h sáng mai"* → Agent thực hiện đúng thứ tự: đọc web → tạo ảnh & caption → hiện thẻ xác nhận → bấm Duyệt → bài xuất hiện trên Calendar.
4. Xác nhận baseline: Chat agent thông thường (không liên quan schedule/delete) vẫn hoạt động bình thường, không có Approval Card bật lên không cần thiết.

