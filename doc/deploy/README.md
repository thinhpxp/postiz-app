# Tài liệu hướng dẫn triển khai hệ thống Postiz (`post.thinhpxp.io.vn`)

Bộ tài liệu này mô tả kiến trúc thực tế và quy trình triển khai, cập nhật, vận hành hệ thống **Postiz** (kèm các tính năng AI Agent Team, Temporal, Browserless) trên máy chủ production `post.thinhpxp.io.vn`.

---

## Kiến trúc tổng thể trên Production

```mermaid
flowchart LR
    User["Người dùng / Webhook<br/>(HTTPS)"] --> CF["Cloudflare Edge"]
    CF --> CFD["cloudflared<br/>(systemd service)"]
    CFD --> NginxHost["Nginx Host<br/>127.0.0.1:8087"]
    NginxHost --> NginxCont["Nginx Container<br/>127.0.0.1:5000"]

    subgraph Docker["Docker Network: postiz_net"]
        NginxCont -->|"/api/*"| BE["PM2: backend<br/>NestJS :3000"]
        NginxCont -->|"/*"| FE["PM2: frontend<br/>Next.js :4200"]
        NginxCont -->|"/uploads/*"| UPL["Volume<br/>/opt/postiz/uploads"]
        ORCH["PM2: orchestrator<br/>Temporal Worker"] --> BE
        BE --> PG["postiz-postgres<br/>PostgreSQL 17"]
        BE --> TEMP["temporal<br/>1.28.1 (SQL Visibility)"]
        ORCH --> TEMP
        TEMP --> PG
        BE --> BL["postiz-browserless<br/>Chromium Headless :3000"]
    end

    BE -->|"host.docker.internal:6379/3"| VALKEY["Native Valkey / Redis<br/>(Host DB index 3)"]
```

---

## Thông số môi trường thực tế

| Thành phần | Giá trị thực tế |
| --- | --- |
| **Domain công khai** | `https://post.thinhpxp.io.vn` |
| **Thư mục triển khai trên Host** | `/opt/postiz` |
| **Hệ điều hành Host** | Fedora Linux 44 (Docker 29.6.1, Docker Compose v5.3.1) |
| **Image ứng dụng** | `postiz:slim-custom` (build từ `Dockerfile.dev`, Debian 12, Node `v22.23.4`, `pnpm 10.6.1`, `PM2 7.1.1`) |
| **Database** | `postgres:17-alpine` (`postiz-postgres`) — dùng chung cho Postiz (`postiz-db-local`) và Temporal (`temporal`, `temporal_visibility`) |
| **Cache / Queue** | Valkey / Redis chạy native trên Host (`host.docker.internal:6379/3`) |
| **Workflow Engine** | `temporalio/auto-setup:1.28.1` (chế độ SQL Visibility, tắt Elasticsearch để tiết kiệm RAM) |
| **Headless Browser** | `ghcr.io/browserless/chromium:latest` (`postiz-browserless`, giới hạn 1 CPU / 1024 MB RAM) |
| **Reverse Proxy & Tunnel** | Nginx Host (`127.0.0.1:8087`) + `cloudflared` systemd service |

---

## Mục lục tài liệu triển khai

| Tài liệu | Mục đích | Khi nào sử dụng? |
| --- | --- | --- |
| [initial-deployment.md](./initial-deployment.md) | Triển khai hệ thống từ đầu | Dựng máy chủ mới, build Docker image, cấu hình `.env`, `docker-compose.yml`, Nginx và Cloudflare Tunnel. |
| [update-and-maintenance.md](./update-and-maintenance.md) | Cập nhật code, build và bảo trì | Deploy bản vá/tính năng mới (`sync` hoặc rebuild image), chạy migration Prisma, backup DB & `/uploads`. |
| [troubleshooting.md](./troubleshooting.md) | Xử lý sự cố vận hành | Khắc phục lỗi `EADDRINUSE :::4200`, tràn RAM khi check TypeScript, lỗi kết nối Redis/Temporal/Browserless. |

---

## Đường dẫn nhanh trên máy chủ

- **Thư mục dự án trên Host:** `/opt/postiz`
- **File cấu hình biến môi trường:** `/opt/postiz/.env`
- **File Compose Stack:** `/opt/postiz/docker-compose.yml`
- **Thư mục dữ liệu Upload:** `/opt/postiz/uploads` → mount vào `/uploads` trong container
- **Thư mục dữ liệu Postgres:** `/opt/postiz/postgres-data`
- **Cấu hình Nginx Host:** `/etc/nginx/conf.d/postiz.conf`
- **Cấu hình Temporal Dynamic:** `/opt/postiz/dynamicconfig/development-sql.yaml`
- **Mã nguồn trong container `postiz`:** `/app`

