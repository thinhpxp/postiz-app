# Sổ tay xử lý sự cố (Troubleshooting)

Tài liệu này tổng hợp các sự cố thực tế đã gặp trong quá trình vận hành hệ thống **Postiz** trên `post.thinhpxp.io.vn` cùng cách chẩn đoán và khắc phục dứt điểm.

---

## 1. Lỗi `EADDRINUSE: address already in use :::4200` khi restart PM2

### Biểu hiện
- Sau khi build và chạy `pm2 restart all`, cột `↺` (restart count) của process `frontend` tăng liên tục.
- Giao diện web vẫn phục vụ các file JS chunk cũ hoặc trả lỗi 404 cho chunk mới.
- Trong `pm2 logs frontend` xuất hiện:
  ```text
  Error: listen EADDRINUSE: address already in use :::4200
  ```

### Nguyên nhân
Process `next-server` cũ bị tách khỏi sự quản lý của PM2 (zombie/orphan) và tiếp tục chiếm cổng `4200`. Container `postiz` sử dụng Debian Slim nên không có sẵn lệnh `ps` hay `pkill`.

### Cách khắc phục
Dùng Node.js đọc `/proc/*/cmdline` để tìm và tắt process `next-server` cũ, sau đó khởi động lại PM2:

```bash
ssh sshh.thinhpxp.io.vn 'docker exec postiz bash -lc "
  pm2 stop all
  sleep 1
  node -e '\''
    const fs = require(\"fs\");
    for (const d of fs.readdirSync(\"/proc\")) {
      if (!/^[0-9]+$/.test(d)) continue;
      try {
        const cmd = fs.readFileSync(\"/proc/\" + d + \"/cmdline\", \"utf8\").replace(/\\0/g, \" \");
        if (cmd.includes(\"next-server\") || cmd.includes(\"next start\")) {
          console.log(\"Killing PID\", d);
          process.kill(Number(d), \"SIGKILL\");
        }
      } catch {}
    }
  '\''
  sleep 2
  pm2 start all
  sleep 5
  pm2 list
"'
```

Kiểm tra lại log để xác nhận `frontend` đã lên đúng build mới:

```bash
ssh sshh.thinhpxp.io.vn 'docker exec postiz pm2 logs frontend --nostream --lines 10'
# Kỳ vọng thấy: ✓ Ready in ...ms
```

---

## 2. Tràn bộ nhớ (`JavaScript heap out of memory`) khi chạy `tsc` hoặc `next build`

### Biểu hiện
```text
FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory
```

### Nguyên nhân
File `/opt/postiz/.env` đặt `NODE_OPTIONS=--max-old-space-size=512` để tối ưu RAM khi chạy runtime. Khi chạy `tsc --noEmit` hoặc `next build`, Node.js kế thừa giới hạn `512 MB` này và bị tràn heap.

### Cách khắc phục
Luôn truyền `NODE_OPTIONS="--max-old-space-size=4096"` trước câu lệnh kiểm tra hoặc build:

```bash
NODE_OPTIONS="--max-old-space-size=4096" npx tsc --noEmit -p apps/frontend/tsconfig.json
NODE_OPTIONS="--max-old-space-size=4096" pnpm --filter postiz-frontend build
```

---

## 3. Lỗi kết nối Redis / Valkey (`ECONNREFUSED` hoặc `NOAUTH`)

### Biểu hiện
- Backend hoặc AI Agent không lưu được session/debounce (ví dụ Telegram intake debounce), log báo lỗi kết nối Redis.

### Nguyên nhân & Cách kiểm tra
Trên hệ thống production, Postiz kết nối tới **Valkey/Redis chạy native trên Host** thông qua `host.docker.internal:6379/3`.
1. Kiểm tra `extra_hosts` trong `/opt/postiz/docker-compose.yml` có dòng:
   ```yaml
   extra_hosts:
     - "host.docker.internal:host-gateway"
   ```
2. Kiểm tra dịch vụ Valkey/Redis trên Host có đang lắng nghe kết nối từ bridge Docker (`172.x.0.1` hoặc `0.0.0.0`) và đúng mật khẩu trong `.env` (`REDIS_URL`).
3. Thử ping từ bên trong container `postiz`:
   ```bash
   docker exec postiz node -e '
     const net = require("net");
     const s = net.connect(6379, "host.docker.internal", () => { console.log("TCP OK"); s.end(); });
     s.on("error", e => console.error("TCP FAIL:", e.message));
   '
   ```

---

## 4. Lỗi Temporal (`orchestrator` restart liên tục)

### Biểu hiện
- `pm2 list` cho thấy `orchestrator` restart nhiều lần, các AI Routines hoặc lịch đăng bài không chạy.

### Cách kiểm tra
```bash
# Kiểm tra container temporal và postgres
docker compose -f /opt/postiz/docker-compose.yml ps
docker logs --tail 50 temporal

# Kiểm tra log orchestrator trong container postiz
docker exec postiz pm2 logs orchestrator --nostream --lines 30
```

Đảm bảo `postiz-postgres` đang ở trạng thái `healthy` và cả 2 database `temporal`, `temporal_visibility` đã được khởi tạo bình thường.

---

## 5. Lỗi Browserless / Web Reader không đọc được trang web

### Biểu hiện
- Công cụ Web Reader trả về timeout hoặc lỗi kết nối tới `browserless:3000`.

### Cách kiểm tra
```bash
# Kiểm tra container browserless và mức RAM
docker stats --no-stream postiz-browserless
docker logs --tail 40 postiz-browserless
```

Lưu ý `postiz-browserless` được giới hạn `CONCURRENT=1`, `memory: 1024M` và `TIMEOUT=90000`. Nếu container bị OOM hoặc treo phiên Chrome cũ, khởi động lại riêng container này:

```bash
cd /opt/postiz && docker compose restart browserless
```

---

## 6. Lệnh chẩn đoán nhanh toàn hệ thống

```bash
# 1. Trạng thái các container Docker
docker ps --filter "name=postiz" --filter "name=temporal"

# 2. Trạng thái 3 process PM2 bên trong container postiz
docker exec postiz pm2 list

# 3. Trạng thái Nginx Host và Cloudflare Tunnel
sudo systemctl status nginx cloudflared --no-pager

# 4. Dung lượng ổ đĩa (đặc biệt /uploads)
df -h /opt/postiz/uploads
```

