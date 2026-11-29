---
description: Quy chuẩn triển khai nhanh, tối ưu hóa chu trình build và chỉ thực hiện docker commit/snapshot khi đã nghiệm thu
globs: **/*
---

# Quy Chuẩn Triển Khai Nhanh & Đóng Gói Snapshot (Postiz Server)

Tài liệu quy định chiến lược triển khai thay đổi lên môi trường Docker máy chủ nhằm tối đa hóa tốc độ phản hồi, tiết kiệm tài nguyên I/O và chỉ thực thi các tác vụ nặng (build toàn phần, docker commit) khi giải pháp đã được xác minh hoạt động hoàn toàn.

---

## 1. Nguyên Tắc Cốt Lõi

1. **Tách biệt Debug/Hotfix và Đóng gói Snapshot**:
   - Tuyệt đối **KHÔNG chạy `docker commit`** trong quá trình đang sửa lỗi, lặp thử nghiệm (iterative debugging) hoặc khi người dùng chưa xác nhận tính năng đã hoạt động ổn định.
   - Container Docker lưu trạng thái trực tiếp trên filesystem của nó miễn là container không bị xóa (`docker rm`). Việc khởi động lại ứng dụng qua PM2 (`pm2 restart`) hoàn toàn giữ nguyên mọi thay đổi mà không cần commit image.

2. **Tối ưu hóa thời gian chu trình (Feedback Loop)**:
   - Mục tiêu thời gian giữa một thay đổi code và thời điểm người dùng kiểm thử phải dưới **30 giây** (thay vì 5 - 10 phút như trước).

3. **Nghiệm thu trước - Đóng gói sau (Verify First, Snapshot Later)**:
   - Chỉ kích hoạt chu trình lưu trữ (`docker commit`) khi đáp ứng đủ 2 điều kiện:
     - Tất cả các bài kiểm tra / tính năng đã được xác nhận hoạt động bình thường (cả API và UI).
     - Người dùng xác nhận hoặc hoàn tất phiên làm việc cho tính năng đó.

---

## 2. Quy Trình Triển Khai Nhanh (Fast Development / Hot-fix Loop)

Khi thực hiện sửa đổi logic hoặc giao diện:

### Bước 1: Đồng bộ mã nguồn trực tiếp
- Copy chỉ các tệp bị thay đổi vào container qua SSH pipe:
  ```bash
  cat <local_file> | ssh sshh.thinhpxp.io.vn "docker exec -i postiz sh -c 'cat > /app/<target_path>'"
  ```

### Bước 2: Biên dịch mục tiêu có kiểm soát tài nguyên
- **Chỉ biên dịch package liên quan**, không chạy build toàn bộ monorepo:
  - Nếu sửa Backend: `pnpm --filter postiz-backend build` (kèm `NODE_OPTIONS='--max-old-space-size=2048'`).
  - Nếu sửa Frontend: `pnpm --filter postiz-frontend build` (Turbopack).
- **Tạm dừng các tiến trình phụ nếu thiếu RAM**: Nếu máy chủ tải cao, dừng tạm thời `pm2 stop frontend orchestrator` trong lúc build backend để tránh OOM, sau đó bật lại.

### Bước 3: Nạp lại tiến trình (Clean Reload)
- Khởi động lại dịch vụ liên quan bằng PM2:
  ```bash
  docker exec postiz pm2 restart backend
  ```
- Nếu xảy ra xung đột cổng `EADDRINUSE`, dọn dẹp các tiến trình con mồ côi (orphan child node processes) trước khi khởi chạy lại.

### Bước 4: Kiểm tra nhanh (Quick Sanity Check)
- Kiểm tra logs: `docker exec postiz pm2 logs backend --lines 15 --nostream`
- Kiểm tra trạng thái port: `docker exec postiz ss -tlnp | grep -E '3000|3002|4200|5000'`
- Báo người dùng kiểm tra ngay mà **không đợi snapshot**.

---

## 3. Quy Trình Đóng Gói Nghiệm Thu (Final Snapshot & Persistence)

**Chỉ thực hiện khi người dùng xác nhận tính năng đã chạy tốt:**

1. **Commit Git ở máy local**:
   - Lưu trữ commit rõ ràng vào branch hiện tại.
2. **Tạo snapshot Docker Image (Bắt buộc cờ `--no-pause`)**:
   ```bash
   docker commit --no-pause postiz postiz:slim-custom
   ```
   > [!IMPORTANT]
   > Tuyệt đối không dùng cờ `--pause=false` (đã bị Docker deprecate và vẫn kích hoạt pause khiến ngắt kết nối SSH). Luôn dùng cờ `--no-pause`.
3. **Dọn dẹp tệp rác**:
   - Xóa các bản backup tạm `.tar.gz` hoặc tệp log thử nghiệm thừa trong container để tránh phình dung lượng image.

