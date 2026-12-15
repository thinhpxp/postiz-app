# Hướng dẫn cập nhật mã nguồn và bảo trì hệ thống

Tài liệu này hướng dẫn hai cách cập nhật mã nguồn lên máy chủ `post.thinhpxp.io.vn` (cập nhật nhanh trực tiếp vào container hoặc rebuild lại toàn bộ image), kèm quy trình sao lưu dữ liệu.

---

## 1. Cập nhật nhanh (Sync mã nguồn & Build trực tiếp trong Container)

Phương pháp này phù hợp khi triển khai các bản vá hoặc tính năng mới mà không thay đổi dependency trong `package.json` (`pnpm-lock.yaml`).

### Bước 1: Đồng bộ file từ máy phát triển lên container `postiz`

Từ thư mục gốc repo `postiz-app` trên máy phát triển:

```bash
tar -cf - \
  apps/frontend/src/... \
  apps/backend/src/... \
  | ssh sshh.thinhpxp.io.vn 'docker exec -i postiz tar -xf - -C /app'
```

### Bước 2: Kiểm tra TypeScript và Build từng service

> [!IMPORTANT]
> Biến `NODE_OPTIONS=--max-old-space-size=512` trong `.env` sẽ làm lệnh `tsc` bị tràn bộ nhớ nếu không ghi đè. Luôn đặt `NODE_OPTIONS="--max-old-space-size=4096"` khi kiểm tra kiểu và build.

```bash
ssh sshh.thinhpxp.io.vn 'docker exec postiz bash -lc "
  cd /app
  NODE_OPTIONS=\"--max-old-space-size=4096\" npx tsc --noEmit -p apps/frontend/tsconfig.json
  pnpm --filter postiz-frontend build
"'
```

Nếu có thay đổi ở Backend hoặc Orchestrator, build thêm app tương ứng:

```bash
# Build backend
pnpm --filter postiz-backend build

# Build orchestrator (Temporal worker)
pnpm --filter postiz-orchestrator build
```

Nếu có thay đổi `schema.prisma`, cập nhật cấu trúc DB và Prisma Client:

```bash
pnpm run prisma-generate
pnpm run prisma-db-push
```

### Bước 3: Khởi động lại PM2 và kiểm tra cổng `4200`

```bash
ssh sshh.thinhpxp.io.vn 'docker exec postiz bash -lc "
  pm2 restart all
  sleep 5
  pm2 list
  pm2 logs frontend --nostream --lines 10
"'
```

> [!WARNING]
> Luôn kiểm tra `pm2 logs frontend` sau khi restart. Nếu thấy `Error: listen EADDRINUSE: address already in use :::4200` hoặc cột `↺` (restart) của `frontend` tăng liên tục, xem ngay mục **Lỗi `EADDRINUSE :::4200`** trong [troubleshooting.md](./troubleshooting.md).

---

## 2. Cập nhật toàn bộ Image (Khi có thay đổi `package.json` hoặc nâng cấp lớn)

Khi thêm/cập nhật thư viện trong `package.json`, cần build lại image `postiz:slim-custom`:

```bash
# 1. Tại thư mục mã nguồn (trên server hoặc máy build)
docker build -t postiz:slim-custom -f Dockerfile.dev .

# 2. Khởi động lại container từ /opt/postiz
cd /opt/postiz
docker compose up -d --force-recreate postiz
```

> [!NOTE]
> Thư mục `/opt/postiz/uploads` và `/opt/postiz/postgres-data` được mount từ host nên dữ liệu người dùng và bài đăng được giữ nguyên khi recreate container.

---

## 3. Kiểm tra nhanh sau khi Deploy (Smoke Test)

Chạy kiểm tra các endpoint chính và trạng thái PM2:

```bash
ssh sshh.thinhpxp.io.vn 'docker exec postiz bash -lc "
  pm2 list
  node -e '\''(async () => {
    const r1 = await fetch(\"http://127.0.0.1:4200/agents/new\", { redirect: \"manual\" });
    const r2 = await fetch(\"https://post.thinhpxp.io.vn/auth/login\");
    console.log(\"local /agents/new:\", r1.status, \"public /auth/login:\", r2.status);
  })()'\''
"'
```

Kết quả đạt yêu cầu:
- Cả 3 process PM2 (`backend`, `frontend`, `orchestrator`) ở trạng thái `online` và cột `↺` không tăng thêm.
- `local /agents/new` trả về `307` (redirect tới `/auth`), `public /auth/login` trả về `200`.

---

## 4. Sao lưu và Khôi phục dữ liệu (Backup & Restore)

### 4.1. Sao lưu PostgreSQL (`postiz-db-local` và `temporal`)

```bash
# Tạo thư mục backup
mkdir -p /opt/backups/postiz

# Backup toàn bộ database Postiz
docker exec postiz-postgres pg_dump -U postiz-user -Fc postiz-db-local \
  > /opt/backups/postiz/postiz-db-$(date +%F).dump

# Backup toàn bộ cluster (bao gồm temporal và temporal_visibility)
docker exec postiz-postgres pg_dumpall -U postiz-user \
  | gzip > /opt/backups/postiz/pg-all-$(date +%F).sql.gz
```

### 4.2. Sao lưu thư mục Media (`/opt/postiz/uploads`)

```bash
tar -czf /opt/backups/postiz/uploads-$(date +%F).tar.gz -C /opt/postiz uploads .env docker-compose.yml
```

### 4.3. Khôi phục PostgreSQL từ file `.dump`

```bash
cat /opt/backups/postiz/postiz-db-YYYY-MM-DD.dump | \
  docker exec -i postiz-postgres pg_restore -U postiz-user -d postiz-db-local --clean --if-exists
```

