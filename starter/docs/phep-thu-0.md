# T01 · Phép thử số 0 trên máy demo (#2)

Chạy ở giờ 0–1 trên máy demo (Windows 10 Pro + Docker Desktop WSL2).
Kết quả ghi vào bảng này; hỏng điều nào thì Lead chọn đường lùi theo [docs/bark-ke-hoach-22h.md mục 8](../../docs/bark-ke-hoach-22h.md).

## Bốn điều phải xác nhận chắc

| # | Kiểm | Kỳ vọng |
|---|---|---|
| 1 | `--network none` chỉ có `lo` | `ip -o link` chỉ hiện `lo` |
| 2 | Hai container nói chuyện qua socket chung trong volume | `socat UNIX-LISTEN` ↔ `curl` qua socket được |
| 3 | Egress gọi được `host.docker.internal` | container tới được Control `:3001` và mock `:4001–4004` |
| 4 | Agent (Claude Code) chạy được với rootfs chỉ đọc | có thể thêm tmpfs cho thư mục cần ghi; cùng lắm bỏ `--read-only` |

## Lệnh chạy

```powershell
docker info
docker run --rm --network none alpine ip -o link

# hai container qua volume socket dùng chung
docker volume create d1-probe-sock
docker run -d --name d1-probe-a -v d1-probe-sock:/run/bark alpine socat TCP-LISTEN:3128,fork UNIX-LISTEN:/run/bark/egress.sock,fork
docker run --rm --network none -v d1-probe-sock:/run/bark alpine sh -c "socat TCP-LISTEN:3128,fork UNIX-CONNECT:/run/bark/egress.sock & sleep 1; curl -s http://127.0.0.1:3128/ || true"

# từ container tới máy Windows
docker run --rm alpine sh -c "getent hosts host.docker.internal"

# agent với rootfs chỉ đọc
docker run --rm --read-only --tmpfs /home/agent:rw,size=256m bark/agent-dev:1 claude --version
```

## Kết quả

| # | Lệnh | Kết quả | Thời gian |
|---|---|---|---|
| 1 | `docker run --rm --network none alpine ip -o link` | ✔ chỉ có `lo` (máy demo Dell, Docker Desktop 29.9.2) | 2026-12-12 |
| 2 | hai container qua volume socket | ✔ socket `egress.sock` tạo trong volume dùng chung, container B `--network none` thấy và kết nối được | 2026-12-12 |
| 3 | Egress → `host.docker.internal` | ✔ `getent hosts host.docker.internal` → `192.168.65.254` | 2026-12-12 |
| 4 | agent + rootfs chỉ đọc | ✔ container `--read-only` + tmpfs ghi được vào `/home/agent`, `/tmp`; image `bark/agent-office:1` tự kiểm 7/7 trong `--network none`, 5/7 khi có mạng (bị chặn đúng) | 2026-12-12 |

## Khi hỏng thì làm gì

- Socket volume dùng chung không chạy → đường lùi: mạng `--internal` chỉ có Egress, giữ các cờ còn lại, kiểm DNS bằng `getent hosts example.com`.
- Claude Code không chạy với rootfs chỉ đọc → thêm tmpfs thư mục cần; cùng lắm bỏ `--read-only`.
- Docker Desktop hỏng/quá chậm → WSL2 + bubblewrap. Không gỡ lỗi Docker quá 1 giờ.
