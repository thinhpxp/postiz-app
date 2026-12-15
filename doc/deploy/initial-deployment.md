# Hướng dẫn triển khai từ đầu (Initial Deployment)

Tài liệu này hướng dẫn từng bước dựng mới toàn bộ hệ thống **Postiz** theo đúng cấu trúc đang chạy trên máy chủ production `post.thinhpxp.io.vn`.

---

## 1. Yêu cầu hệ thống

- **CPU / RAM:** Tối thiểu 4 vCPU, 8–12 GB RAM (hệ thống build Next.js Turbopack và chạy TypeScript check cần heap Node lên tới `4096 MB`).
- **Phần mềm trên Host:**
  - Docker Engine + Docker Compose v2/v5 (`docker compose`)
  - Nginx (reverse proxy trên host)
  - Redis hoặc Valkey (chạy native trên host tại cổng `6379`, hoặc chạy container riêng)
  - `cloudflared` (nếu public qua Cloudflare Tunnel mà không mở port 80/443 trực tiếp)

---

## 2. Build Docker Image `postiz:slim-custom`

Mã nguồn dự án sử dụng `Dockerfile.dev` (nền `node:22.23.4-bookworm-slim`, cài sẵn `nginx`, `pnpm@10.6.1`, `pm2` và build sẵn toàn bộ monorepo).

Tại thư mục gốc mã nguồn (`postiz-app`):

```bash
docker build -t postiz:slim-custom -f Dockerfile.dev .
```

> [!NOTE]
> Quá trình build sẽ chạy `pnpm install` và `NODE_OPTIONS="--max-old-space-size=4096" pnpm run build` cho cả 3 app (`frontend`, `backend`, `orchestrator`). Nếu build từ máy cá nhân rồi chuyển lên server, có thể dùng `docker save postiz:slim-custom | gzip > postiz.tar.gz` và `docker load < postiz.tar.gz`.

---

## 3. Chuẩn bị thư mục triển khai `/opt/postiz`

Tạo cấu trúc thư mục trên máy chủ:

```bash
sudo mkdir -p /opt/postiz/{uploads,postgres-data,dynamicconfig}
sudo chown -R $USER:$USER /opt/postiz
```

Copy file `dynamicconfig/development-sql.yaml` từ repo vào `/opt/postiz/dynamicconfig/development-sql.yaml`:

```yaml
limit.maxIDLength:
  - value: 255
    constraints: {}
system.forceSearchAttributesCacheRefreshOnRead:
  - value: true
    constraints: {}
```

---

## 4. Tạo file biến môi trường `/opt/postiz/.env`

Tạo file `/opt/postiz/.env` (quyền `chmod 600 /opt/postiz/.env`) và điền các giá trị thực tế:

```dotenv
# === PostgreSQL Container ===
POSTGRES_PASSWORD=<THAY_BANG_MAT_KHAU_POSTGRES>
DATABASE_URL=postgresql://postiz-user:<THAY_BANG_MAT_KHAU_POSTGRES>@postiz-postgres:5432/postiz-db-local

# === Native Valkey / Redis trên Host (DB index 3) ===
REDIS_URL=redis://:<THAY_BANG_MAT_KHAU_REDIS>@host.docker.internal:6379/3

# === Production Domain ===
MAIN_URL=https://post.thinhpxp.io.vn
FRONTEND_URL=https://post.thinhpxp.io.vn
NEXT_PUBLIC_BACKEND_URL=https://post.thinhpxp.io.vn/api
BACKEND_INTERNAL_URL=http://localhost:3000
CANVA_APP_ORIGIN=https://post.thinhpxp.io.vn

# === Khóa bảo mật (tạo bằng: openssl rand -hex 32) ===
JWT_SECRET=<CHUOI_NGAU_NHIEN_64_KY_TU>
NEXTAUTH_SECRET=<CHUOI_NGAU_NHIEN_64_KY_TU>

# === Temporal ===
TEMPORAL_ADDRESS=temporal:7233

# === Hệ thống & Node.js ===
IS_GENERAL=true
DISABLE_REGISTRATION=false
NODE_OPTIONS=--max-old-space-size=512
NOTIFICATIONS_RETENTION_DAYS=15

# === Lưu trữ Media ===
STORAGE_PROVIDER=local
UPLOAD_DIRECTORY=/uploads
NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads

# === Giới hạn API & AI (tùy chọn) ===
API_LIMIT=30
OPENAI_API_KEY=

# === Browserless Headless Chrome ===
BROWSERLESS_HOST=browserless
BROWSERLESS_PORT=3000
BROWSERLESS_TOKEN=<THAY_BANG_TOKEN_BROWSERLESS>
BROWSERLESS_WS_URL=ws://browserless:3000?token=<THAY_BANG_TOKEN_BROWSERLESS>

# === Social Media OAuth Keys (điền theo nhu cầu) ===
# === Hệ thống đã nâng cấp để admin khai báo các thông tin bên dưới trên UI
# === Cho nên có thể bỏ qua các thông số bên dưới.
X_URL=
X_API_KEY=
X_API_SECRET=
FACEBOOK_APP_ID=
FACEBOOK_APP_SECRET=
THREADS_APP_ID=
THREADS_APP_SECRET=
YOUTUBE_CLIENT_ID=
YOUTUBE_CLIENT_SECRET=
TIKTOK_CLIENT_ID=
TIKTOK_CLIENT_SECRET=
```

> [!WARNING]
> Khi chạy **build** hoặc **TypeScript check** bên trong container, `NODE_OPTIONS=--max-old-space-size=512` trong `.env` có thể làm thiếu RAM nếu bị kế thừa. Luôn truyền `NODE_OPTIONS="--max-old-space-size=4096"` tường minh khi chạy `next build` hoặc `tsc`.

---

## 5. Tạo file `/opt/postiz/docker-compose.yml`

```yaml
name: postiz

services:
  postiz:
    image: postiz:slim-custom
    container_name: postiz
    restart: unless-stopped
    ports:
      - "127.0.0.1:5000:5000"   # Nginx nội bộ (Frontend + /api + /uploads)
      - "127.0.0.1:5001:3000"   # Backend NestJS trực tiếp (nội bộ)
    env_file:
      - .env
    volumes:
      - ./uploads:/uploads
    networks:
      - postiz_net
    extra_hosts:
      - "host.docker.internal:host-gateway"
    depends_on:
      postiz-postgres:
        condition: service_healthy
      temporal:
        condition: service_started

  postiz-postgres:
    image: postgres:17-alpine
    container_name: postiz-postgres
    restart: unless-stopped
    environment:
      POSTGRES_USER: postiz-user
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
      POSTGRES_DB: postiz-db-local
    volumes:
      - ./postgres-data:/var/lib/postgresql/data
    networks:
      - postiz_net
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postiz-user -d postiz-db-local"]
      interval: 5s
      timeout: 3s
      retries: 5

  temporal:
    container_name: temporal
    image: temporalio/auto-setup:1.28.1
    restart: unless-stopped
    depends_on:
      postiz-postgres:
        condition: service_healthy
    environment:
      - DB=postgres12
      - DB_PORT=5432
      - POSTGRES_USER=postiz-user
      - POSTGRES_PWD=${POSTGRES_PASSWORD}
      - POSTGRES_SEEDS=postiz-postgres
      - DBNAME=temporal
      - VISIBILITY_DBNAME=temporal_visibility
      - DYNAMIC_CONFIG_FILE_PATH=config/dynamicconfig/development-sql.yaml
      - ENABLE_ES=false
      - SKIP_ADD_CUSTOM_SEARCH_ATTRIBUTES=true
      - TEMPORAL_NAMESPACE=default
    networks:
      - postiz_net
    volumes:
      - ./dynamicconfig:/etc/temporal/config/dynamicconfig

  browserless:
    image: ghcr.io/browserless/chromium:latest
    container_name: postiz-browserless
    restart: unless-stopped
    shm_size: 1gb
    volumes:
      - ./uploads:/uploads
    environment:
      - CONCURRENT=1
      - QUEUED=10
      - TIMEOUT=90000
      - PREBOOT_CHROME=false
      - KEEP_ALIVE=false
      - TOKEN=${BROWSERLESS_TOKEN}
      - CONNECTION_TIMEOUT=30000
      - CHROME_REFRESH_TIME=3600000
    deploy:
      resources:
        limits:
          cpus: 1.0
          memory: 1024M
        reservations:
          cpus: 0.2
          memory: 256M
    networks:
      - postiz_net
    expose:
      - "3000"

networks:
  postiz_net:
    driver: bridge
    name: postiz_net
```

---

## 6. Khởi chạy Stack và kiểm tra Schema

```bash
cd /opt/postiz
docker compose up -d
```

Kiểm tra các container đã lên trạng thái `Up` / `healthy`:

```bash
docker compose ps
docker exec postiz pm2 list
```

Trong lần khởi chạy đầu tiên, lệnh `pnpm run pm2` của container đã tự chạy `pnpm run prisma-db-push` để tạo bảng trong `postiz-db-local`. Nếu cần đẩy lại schema thủ công:

```bash
docker exec postiz bash -lc "cd /app && pnpm run prisma-db-push"
```

---

## 7. Cấu hình Nginx Host và Cloudflare Tunnel

### 7.1. Nginx trên Host (`/etc/nginx/conf.d/postiz.conf`)

Nginx trên host lắng nghe tại `127.0.0.1:8087` và chuyển tiếp toàn bộ request (bao gồm WebSocket/SSE cho AI chat) tới cổng `127.0.0.1:5000` của container `postiz`:

```nginx
server {
    listen 127.0.0.1:8087;
    server_name post.thinhpxp.io.vn;

    # Nhận diện IP thực của người dùng từ Cloudflare Tunnel
    real_ip_header CF-Connecting-IP;
    set_real_ip_from 127.0.0.1;

    client_max_body_size 100M;

    location / {
        proxy_pass http://127.0.0.1:5000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $http_host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
        proxy_read_timeout 86400;
        proxy_connect_timeout 60s;
        proxy_send_timeout 60s;
    }
}
```

Kiểm tra cấu hình và reload Nginx:

```bash
sudo nginx -t && sudo systemctl reload nginx
```

### 7.2. Cloudflare Tunnel (`cloudflared`)

Trên Cloudflare Zero Trust Dashboard, cấu hình **Public Hostname** trỏ `post.thinhpxp.io.vn` về `http://127.0.0.1:8087`.

Trên máy chủ, chạy `cloudflared` dưới dạng systemd service (`/etc/systemd/system/cloudflared.service`):

```ini
[Unit]
Description=Cloudflare Tunnel client
After=network-online.target
Wants=network-online.target

[Service]
TimeoutStartSec=15
Type=notify
ExecStart=/usr/bin/cloudflared --no-autoupdate tunnel run --token <CLOUDFLARE_TUNNEL_TOKEN>
Restart=on-failure
RestartSec=5s

[Install]
WantedBy=multi-user.target
```

Kích hoạt service:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now cloudflared
sudo systemctl status cloudflared
```

---

## 8. Kiểm tra sau triển khai

```bash
# 1. Kiểm tra Nginx nội bộ container
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:5000/auth/login

# 2. Kiểm tra qua Nginx Host
curl -s -o /dev/null -w "%{http_code}\n" -H "Host: post.thinhpxp.io.vn" http://127.0.0.1:8087/auth/login

# 3. Kiểm tra domain public
curl -s -o /dev/null -w "%{http_code}\n" https://post.thinhpxp.io.vn/auth/login
```

Cả 3 lệnh đều phải trả về `200`.
