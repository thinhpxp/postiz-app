# Agent Handoff Context — AI Agent Team Upgrade

> **Đọc file này trước tiên.** File này cung cấp tất cả ngữ cảnh kỹ thuật, pattern code chuẩn, và quy trình deploy mà một AI Agent cần để implement 4 Phase trong kế hoạch nâng cấp AI Agent của Postiz mà KHÔNG cần hỏi lại hoặc đoán mò.

---

## 1. Môi trường & Cơ sở hạ tầng Production

| Thành phần | Giá trị / Vị trí |
| :--- | :--- |
| **SSH host** | `sshh.thinhpxp.io.vn` |
| **Domain public** | `post.thinhpxp.io.vn` (HTTPS qua Cloudflare Tunnel) |
| **Process manager** | PM2 (các process: `backend`, `frontend`, `orchestrator`, `workers`) |
| **Database** | PostgreSQL — container `postiz-postgres` |
| **Redis** | container `postiz-redis` |
| **Browser** | container `postiz-browserless` (`ghcr.io/browserless/chromium`, `CONCURRENT=1`) |
| **Temporal** | container `temporal` (`temporalio/auto-setup:1.28.1`) |
| **Package manager** | `pnpm` (workspace monorepo) |
| **Prisma version** | `6.5.0` |
| **Schema path** | `libraries/nestjs-libraries/src/database/prisma/schema.prisma` |

> **[!CAUTION] Build trên production — bắt buộc đọc trước khi build:**
> Server có ~2GB heap. Luôn dừng frontend + orchestrator trước khi build backend:
> ```bash
> pm2 stop frontend orchestrator
> NODE_OPTIONS='--max-old-space-size=4096' pnpm run build:backend
> pnpm run prisma-db-push    # nếu có thay đổi schema
> pnpm run prisma-generate
> pm2 restart backend
> pm2 start frontend orchestrator
> ```
> Không dùng `docker commit` trong khi debug — chỉ snapshot sau khi user xác nhận ổn.

---

## 2. Files Bắt buộc Đọc Trước Khi Code

Trước khi implement bất kỳ phase nào, AI Agent **bắt buộc** đọc các file sau:

```
# Pattern Tool cho Mastra Agent (đọc CẢ 2 để hiểu pattern)
libraries/nestjs-libraries/src/chat/tools/integration.list.tool.ts   ← tool đọc (simple)
libraries/nestjs-libraries/src/chat/tools/delete.post.tool.ts         ← tool ghi (có auth + confirm)

# Interface & Auth helper
libraries/nestjs-libraries/src/chat/agent.tool.interface.ts           ← AgentToolInterface
libraries/nestjs-libraries/src/chat/auth.context.ts                   ← checkAuth() pattern

# Đăng ký Tool
libraries/nestjs-libraries/src/chat/tools/tool.list.ts               ← thêm tool mới vào đây
libraries/nestjs-libraries/src/chat/chat.module.ts                    ← providers = [...toolList]

# AI Agent core
libraries/nestjs-libraries/src/chat/load.tools.service.ts             ← Mastra Agent config
libraries/nestjs-libraries/src/chat/mastra.service.ts                 ← MastraService

# PlatformConfig (secrets & settings)
libraries/nestjs-libraries/src/database/prisma/platform-config/platform.metadata.ts    ← thêm key mới vào PLATFORM_DEFINITIONS
libraries/nestjs-libraries/src/database/prisma/platform-config/platform.config.service.ts ← cách load/save

# Browserless
libraries/nestjs-libraries/src/integrations/social/browser-bot/base-browser.bot.ts

# Schema (xem model hiện có trước khi thêm mới)
libraries/nestjs-libraries/src/database/prisma/schema.prisma

# Orchestrator pattern (Phase 3)
apps/orchestrator/src/app.module.ts                                   ← đăng ký activity
apps/orchestrator/src/workflows/index.ts                              ← export workflow
apps/orchestrator/src/activities/post.activity.ts                     ← activity pattern
apps/orchestrator/src/workflows/autopost.workflow.ts                  ← workflow pattern

# Frontend Agent chat (Phase 2 Approval)
apps/frontend/src/components/agents/agent.chat.tsx                    ← renderAndWaitForResponse pattern (line 407)
```

---

## 3. Pattern Code Chuẩn — Phải Tuân Thủ

### 3.1. Thêm Tool Mới cho Mastra Agent

**Bước 1:** Tạo file tool tại `libraries/nestjs-libraries/src/chat/tools/<tên>.tool.ts`:

```typescript
// Template chuẩn — sao chép và điều chỉnh
import { AgentToolInterface } from '@gitroom/nestjs-libraries/chat/agent.tool.interface';
import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import { Injectable } from '@nestjs/common';
import { checkAuth } from '@gitroom/nestjs-libraries/chat/auth.context';
// import service cần thiết

@Injectable()
export class MyNewTool implements AgentToolInterface {
  constructor(private _myService: MyService) {}
  name = 'myNewTool';                        // tên tool, camelCase
  // mcpOnly = true;                         // chỉ dùng qua MCP host
  // optionalOnSelfHosted = true;            // optional cho self-hosted
  // available() { return !!process.env.MY_KEY; }  // chỉ load khi có key

  run() {
    return createTool({
      id: 'myNewTool',
      description: `Mô tả rõ ràng cho LLM hiểu khi nào dùng tool này`,
      mcp: {
        annotations: {
          title: 'Human Readable Title',
          readOnlyHint: true,       // false nếu tool ghi/xóa dữ liệu
          destructiveHint: false,   // true nếu không thể hoàn tác
          idempotentHint: true,
          openWorldHint: false,
        },
      },
      inputSchema: z.object({
        param1: z.string().describe('Mô tả rõ param cho LLM'),
      }),
      outputSchema: z.object({
        output: z.any(),
      }),
      execute: async (inputData, context) => {
        checkAuth(inputData, context);  // LUÔN gọi đầu tiên

        // Lấy organizationId (pattern chuẩn toàn codebase):
        const organizationId = JSON.parse(
          (context?.requestContext as any)?.get('organization') as string
        ).id;

        // ... logic ...

        return { output: result };
      },
    });
  }
}
```

**Bước 2:** Thêm vào `tool.list.ts`:
```typescript
import { MyNewTool } from './my.new.tool';
// thêm vào cuối mảng toolList:
export const toolList = [
  // ...existing tools...
  MyNewTool,
];
```

**Bước 3:** `chat.module.ts` tự động pick up vì dùng `...toolList` — **không cần sửa**.

---

### 3.2. Thêm Key vào PlatformConfig (Secrets & Settings)

Mọi key cần lưu qua UI admin (không hardcode trong `.env`) đều phải khai báo tại `platform.metadata.ts`:

```typescript
// Thêm vào mảng PLATFORM_DEFINITIONS trong platform.metadata.ts:
{
  id: 'ai-agent',          // id của platform group
  name: 'AI Agent Settings',
  category: 'ai',          // 'social' | 'community' | 'ai' | 'other'
  icon: 'ai-agent',
  fields: [
    {
      key: 'AI_APPROVAL_MODE',      // key này sẽ được inject vào process.env sau load
      label: 'Chế độ phê duyệt',
      type: 'text',
      isSecret: false,
      defaultValue: 'ask',
      description: 'ask | auto_draft | full',
    },
    {
      key: 'TELEGRAM_BOT_TOKEN',
      label: 'Telegram Bot Token',
      type: 'password',
      isSecret: true,              // sẽ được mã hóa AES-256-CBC trước khi lưu DB
      placeholder: 'xxxxxx:YYYYYYY...',
    },
  ],
},
```

Sau khi lưu qua UI: `PlatformConfigService.loadAllConfigsIntoMemory()` tự động inject vào `process.env` khi backend restart. Đọc bằng `process.env.MY_KEY` như env var thông thường.

---

### 3.3. Thêm Model vào Prisma Schema

```prisma
// Thêm vào schema.prisma — đặt gần cuối file, trước các model hệ thống Mastra
model BrandMemory {
  id             String       @id @default(uuid())
  organizationId String
  organization   Organization @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  topic          String       // "core" | "products" | "tone" | "hashtags"
  content        String       @db.Text
  updatedAt      DateTime     @updatedAt

  @@unique([organizationId, topic])
}
```

Sau khi sửa schema, chạy:
```bash
pnpm run prisma-db-push     # push schema lên DB (không cần migration files)
pnpm run prisma-generate    # regenerate Prisma Client
```

> **[!NOTE]** Project này dùng `db push` (không dùng `migrate dev`). Không tạo migration files.

---

### 3.4. Inject BrandMemory vào Agent Instructions

Trong `load.tools.service.ts`, hàm `instructions` là một arrow function nhận `{ requestContext }`:

```typescript
// Trong agent() method của LoadToolsService:
instructions: async ({ requestContext }) => {
  const orgStr = requestContext.get('organization' as never) as string;
  const org = orgStr ? JSON.parse(orgStr) : null;
  const organizationId = org?.id;

  // Load BrandMemory nếu có
  let brandContext = '';
  if (organizationId) {
    const coreMem = await this._brandMemoryService.getByTopic(organizationId, 'core');
    if (coreMem?.content) {
      brandContext = `\n<brand_context>\n${coreMem.content}\n</brand_context>\n`;
    }
  }

  return `
    Global information:
      - Date (UTC): ${dayjs().format('YYYY-MM-DD HH:mm:ss')}
    ${brandContext}
    You are an agent that helps manage and schedule social media posts...
    // ... phần còn lại giữ nguyên ...
  `;
},
```

---

### 3.5. WebReaderService — Quy tắc bắt buộc với Browserless

```typescript
// ĐÚNG: remote CDP connection
const browser = await this.getBrowser();     // từ BaseBrowserBot
const page = await browser.newPage();
try {
  // ... logic ...
} finally {
  await page.close();           // ✅ đóng tab
  await browser.disconnect();   // ✅ ngắt kết nối (KHÔNG dùng browser.close())
}

// SAI — sẽ kill cả browserless container process:
// await browser.close();       // ❌ TUYỆT ĐỐI KHÔNG DÙNG
```

**Redis lock cho CONCURRENT=1:**
```typescript
// Trước khi getBrowser():
const locked = await redis.set('browserless:lock', '1', 'NX', 'EX', 20);
if (!locked) {
  return { error: 'browser_busy', message: 'Browser đang bận, thử lại sau vài giây' };
}
// ... dùng browser ...
// Lock tự release sau 20s (EX 20), hoặc del thủ công trong finally
await redis.del('browserless:lock');
```

---

### 3.6. Thêm Activity + Workflow vào Orchestrator (Phase 3)

```typescript
// 1. Tạo apps/orchestrator/src/activities/ai.routine.activity.ts
//    (theo pattern của post.activity.ts)

// 2. Tạo apps/orchestrator/src/workflows/ai.routine.workflow.ts
//    (theo pattern của autopost.workflow.ts — dùng proxyActivities + sleep)

// 3. Export trong apps/orchestrator/src/workflows/index.ts:
export * from './ai.routine.workflow';

// 4. Đăng ký trong apps/orchestrator/src/app.module.ts:
import { AiRoutineActivity } from '@gitroom/orchestrator/activities/ai.routine.activity';
// thêm vào mảng activities:
const activities = [
  // ...existing...
  AiRoutineActivity,
];
// thêm vào providers:
providers: [...activities],
```

---

## 4. Quy trình Deploy Chi tiết theo Phase

### Phase 1 — Backend only (tool + service + schema + BrandMemory UI)

```bash
# 1. Sau khi sửa code xong (schema, tools, service, frontend settings card)
pm2 stop frontend orchestrator

# 2. Push schema changes
NODE_OPTIONS='--max-old-space-size=4096' pnpm run prisma-db-push
pnpm run prisma-generate

# 3. Build backend
NODE_OPTIONS='--max-old-space-size=4096' pnpm run build:backend

# 4. Build frontend (nếu có thêm UI card Brand Memory)
NODE_OPTIONS='--max-old-space-size=4096' pnpm run build:frontend

# 5. Restart
pm2 restart backend
pm2 start frontend orchestrator

# 6. Kiểm tra logs
pm2 logs backend --lines 50
pm2 logs frontend --lines 20
```

### Phase 2 — Frontend + Backend (Approval Cards + tool routing)

```bash
pm2 stop frontend orchestrator
NODE_OPTIONS='--max-old-space-size=4096' pnpm run build:backend
NODE_OPTIONS='--max-old-space-size=4096' pnpm run build:frontend
pm2 restart backend && pm2 start frontend orchestrator
```

### Phase 3 — Backend + Orchestrator (AiRoutine Temporal)

```bash
pm2 stop frontend orchestrator
NODE_OPTIONS='--max-old-space-size=4096' pnpm run prisma-db-push    # cho AiRoutine + AiRoutineRun
pnpm run prisma-generate
NODE_OPTIONS='--max-old-space-size=4096' pnpm run build:backend
NODE_OPTIONS='--max-old-space-size=4096' pnpm run build:orchestrator
NODE_OPTIONS='--max-old-space-size=4096' pnpm run build:frontend
pm2 restart backend && pm2 start frontend orchestrator
```

### Phase 4 — Backend + Frontend (Telegram webhook + Export UI)

```bash
# Đăng ký Telegram Webhook (1 lần duy nhất sau khi deploy):
curl "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/setWebhook?url=https://post.thinhpxp.io.vn/api/telegram/webhook"

pm2 stop frontend orchestrator
NODE_OPTIONS='--max-old-space-size=4096' pnpm run build:backend
NODE_OPTIONS='--max-old-space-size=4096' pnpm run build:frontend
pm2 restart backend && pm2 start frontend orchestrator
```

---

## 5. Các Ràng buộc Kỹ thuật Quan trọng

| Ràng buộc | Chi tiết | Hậu quả nếu vi phạm |
| :--- | :--- | :--- |
| **`browser.disconnect()` không `browser.close()`** | Browserless là remote CDP, không phải local launch | Kill process browserless container |
| **Redis lock trước mọi `getBrowser()` call** | `CONCURRENT=1` — chỉ 1 session cùng lúc | Facebook/X bot crash giữa chừng khi đang đăng bài |
| **`redactSecrets()` trước mọi DB write cho BrandMemory** | Lọc pattern: `sk-...`, `AIzaSy...`, `Bearer ...`, etc | API key lọt vào memory → security breach |
| **`isActive = false` mặc định cho AiRoutine mới** | Người dùng phải bật tay sau khi review | Routine chạy ngay khi import → tạo bài rác |
| **`AutoPost` ≠ `AiRoutine`** | Không sửa model `AutoPost` (dòng 677 schema) | Phá chức năng auto-repost đang hoạt động |
| **Không export API_KEY/Bot token** | `redactSecrets()` + allowlist trong Export Profile | Credential leak qua file `.md` |
| **Chỉ build package bị ảnh hưởng** | Ví dụ Phase 1 chỉ backend: `build:backend` | Build tất cả OOM trên 2GB heap |
| **`pnpm run prisma-db-push` trước `build`** | Prisma Client cần schema mới nhất khi compile | TypeScript error trong build |

---

## 6. Hệ thống AI Hiện tại — Không Được Phá

| Service | File | Vai trò | Trạng thái |
| :--- | :--- | :--- | :--- |
| **Chat Agent** | `load.tools.service.ts` + `copilot.controller.ts` | Interactive chat `/agents/new` | ✅ Hoạt động |
| **Generator Graph** | `agent.graph.service.ts` | Tạo bài hàng loạt (LangGraph StateGraph + Tavily/DALL-E) | ✅ Hoạt động |
| **Insert Graph** | `agent.graph.insert.service.ts` | Phân loại bài vào `popularPosts` | ✅ Hoạt động |
| **AutoPost** | `autopost.workflow.ts` + `autopost.activity.ts` | Tự động repost lặp theo lịch | ✅ Hoạt động |

> **[!WARNING]** `AgentGraphService` và `AgentGraphInsertService` dùng `@langchain/langgraph` + `ChatOpenAI` độc lập với Mastra. Không mix tools từ `tool.list.ts` vào đây.

---

## 7. Thứ tự Implement Khuyến nghị

Implement tuần tự, xác nhận test xong mới chuyển Phase tiếp:

```
Phase 1A: WebReaderService + SSRF guard + Redis lock         (backend only)
Phase 1B: webBrowseTool đăng ký vào tool.list               (backend only)
Phase 1C: BrandMemory schema + service + redactSecrets       (schema + backend)
Phase 1D: saveBrandMemoryTool + readBrandMemoryTool          (backend only)
Phase 1E: Inject BrandMemory vào Agent instructions         (backend only)
Phase 1F: Brand Memory UI card tại /settings?tab=agents     (frontend)
  → User test → xác nhận → snapshot docker

Phase 2A: AI_APPROVAL_MODE config trong PlatformConfig      (backend)
Phase 2B: ApprovalCard component + useCopilotAction         (frontend)
Phase 2C: Tool-group routing trong Agent instructions       (backend)
  → User test → xác nhận → snapshot docker

Phase 3A: AiRoutine + AiRoutineRun schema                   (schema)
Phase 3B: AiRoutineActivity                                  (orchestrator)
Phase 3C: AiRoutineWorkflow + ScheduleClient                (orchestrator)
Phase 3D: AiRoutine CRUD API + UI                           (backend + frontend)
  → User test → xác nhận → snapshot docker

Phase 4A: TelegramBotController + webhook handler           (backend)
Phase 4B: Redis debounce + intake pipeline                  (backend)
Phase 4C: Export/Import API + UI                            (backend + frontend)
  → User test → xác nhận → snapshot docker
```

---

## 8. Tài liệu chi tiết từng Phase

- [Phase 1: Web Reader & Brand Memory](./01-web-reader-and-brand-memory.md)
- [Phase 2: Approval Cards & Multi-Agent Routing](./02-approval-and-multi-agent.md)
- [Phase 3: AI Routines trên Temporal](./03-ai-routines-temporal.md)
- [Phase 4: Telegram/Zalo Intake & Export Profile](./04-telegram-zalo-intake.md)
- [Master Plan](./00-master-plan.md)
