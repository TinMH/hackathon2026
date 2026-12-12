# T01 · Phép thử số 0 trên máy demo (#2)

Chạy ngày 2026-12-12 trên máy demo: Windows 10 Pro 19045, Docker Desktop 4.102.0, Docker Engine 29.10.1, kernel WSL2 `6.18.54.1-microsoft-standard-WSL2`.
Mọi lệnh dưới đây chạy được nguyên văn trong PowerShell 5.1 (thư mục `starter/`). Output là output thật, chỉ bỏ dòng trống.
Hỏng điều nào thì Lead chọn đường lùi theo [docs/bark-ke-hoach-22h.md mục 8](../../docs/bark-ke-hoach-22h.md).

## Tóm tắt

| # | Giả định | Kết luận |
|---|---|---|
| 1 | `--network none` chỉ có `lo` | **Đạt** |
| 2 | Hai container nói chuyện qua Unix socket trong volume dùng chung | **Đạt**, với điều kiện socket mở quyền cho uid 1000 (xem mục 2) |
| 3 | Container gọi được `http://host.docker.internal:<cổng>` về server Node trên Windows | **Đạt** |
| 4 | Claude Code chạy được với `--read-only --tmpfs /tmp --tmpfs /home/agent` | **Đạt có điều kiện**: lệnh thử nhanh trong issue hỏng; cài Claude Code sẵn trong image thì chạy được với đúng cờ của CLI. Việc dựng image để lại cho T46 (#32) |
| 5 | Đo: `tar` 1.000 file nhỏ vào volume | **0,46 giây** (riêng `docker run` rỗng đã 0,38 giây) |

## 1. `--network none` chỉ có `lo`: Đạt

```powershell
docker run --rm --network none alpine:3.20 ip -o link
```
```text
1: lo: <LOOPBACK,UP,LOWER_UP> mtu 65536 qdisc noqueue state UNKNOWN qlen 1000\    link/loopback 00:00:00:00:00:00 brd 00:00:00:00:00:00
```

## 2. Hai container qua Unix socket trong volume dùng chung: Đạt

`alpine` không có `socat`, container thứ hai lại không có mạng để `apk add`, nên dùng image `alpine/socat` (entrypoint là `socat`).

```powershell
docker volume create t0-sock
docker run -d --name t0-srv -v t0-sock:/run/bark alpine/socat UNIX-LISTEN:/run/bark/s.sock,fork,mode=666 EXEC:"echo ok"
docker run --rm --network none --user 1000:1000 --read-only -v t0-sock:/run/bark alpine/socat - UNIX-CONNECT:/run/bark/s.sock
docker rm -f t0-srv; docker volume rm t0-sock
```
```text
t0-sock
c8a98e5079dd745bcf03be91b38a19dabb866c2633d3418da1d78c94202bb473
ok
```

Container thứ hai không có card mạng, chạy bằng uid 1000, rootfs chỉ đọc, vẫn nói chuyện được với container thứ nhất qua socket.

**Phát hiện quan trọng cho Egress (T22):** bỏ `mode=666` thì socket do root tạo có quyền `srwxr-xr-x`, agent uid 1000 bị từ chối:
```text
srwxr-xr-x    1 root     root             0 Dec 12 05:58 s.sock
2026/12/12 05:58:16 socat[1] E connect(, AF=1 "/run/bark/s.sock", 18): Permission denied
```
Egress phải tạo `egress.sock` với quyền `0666` (hoặc chủ là uid 1000). Tương tự, thư mục gốc của volume `-sock` phải ghi được cho uid 1000 thì agent mới ghi được `selftest-<runId>.json`: Docker chỉ chép quyền của `/run/bark` trong image vào volume khi volume còn rỗng, nên container nào mount volume trước sẽ quyết định chủ của thư mục.

## 3. Container gọi `host.docker.internal` về server Node trên Windows: Đạt

Cửa sổ PowerShell thứ nhất (server chỉ nghe trên `127.0.0.1` của Windows):
```powershell
node -e "require('http').createServer((q,s)=>s.end('xin chao tu Windows\n')).listen(4999,'127.0.0.1')"
```
Cửa sổ thứ hai:
```powershell
docker run --rm alpine:3.20 sh -c "getent hosts host.docker.internal; wget -qO- -T 5 http://host.docker.internal:4999/"
```
```text
192.168.65.254    host.docker.internal  host.docker.internal
xin chao tu Windows
```

Docker Desktop chuyển tiếp `host.docker.internal` tới cả cổng chỉ nghe trên `127.0.0.1`, nên Control và mock không cần mở ra mạng LAN.

## 4. Claude Code với rootfs chỉ đọc: Đạt có điều kiện, phần còn lại để T46

Rootfs chỉ đọc, hai tmpfs ghi được:
```powershell
docker run --rm --read-only --tmpfs /tmp --tmpfs /home/agent --user 1000:1000 alpine:3.20 sh -c "touch /x; touch /tmp/a && echo /tmp ghi duoc; touch /home/agent/a && echo /home/agent ghi duoc"
```
```text
touch: /x: Read-only file system
/tmp ghi duoc
/home/agent ghi duoc
```

Lệnh thử nhanh trong issue (cài Claude Code vào tmpfs rồi chạy) **hỏng** (10 giây, mã 126):
```powershell
docker run --rm --read-only --tmpfs /tmp --tmpfs /home/agent -e HOME=/home/agent node:24-bookworm-slim sh -c "npm i -g @anthropic-ai/claude-code --prefix /tmp/g && /tmp/g/bin/claude --version"
```
```text
added 2 packages in 8s
npm warn install-scripts 1 package has install scripts not yet covered by allowScripts:
npm warn install-scripts   @anthropic-ai/claude-code@2.1.346 (postinstall: node install.cjs)
sh: 1: /tmp/g/bin/claude: Permission denied
```
Hai nguyên nhân, đều không phải do `--read-only`:
- tmpfs của Docker mặc định là `noexec` (`/proc/mounts`: `tmpfs /tmp tmpfs rw,nosuid,nodev,noexec,...`), nên không chạy được file thực thi nằm trong `/tmp`, `/home/agent`.
- npm trong `node:24-bookworm-slim` bỏ qua script cài đặt, nên binary gốc của Claude Code không được tải.

Cho phép thực thi trên tmpfs và cho chạy script cài đặt thì chạy được (9 giây):
```powershell
docker run --rm --read-only --tmpfs /tmp:rw,exec --tmpfs /home/agent -e HOME=/home/agent node:24-bookworm-slim sh -c "npm i -g @anthropic-ai/claude-code --allow-scripts=@anthropic-ai/claude-code --prefix /tmp/g >/dev/null 2>&1; /tmp/g/bin/claude --version"
```
```text
2.1.346 (Claude Code)
```

Cách T46 nên làm: cài Claude Code **vào image lúc build** rồi chạy với đúng các cờ của `cli/src/docker.ts` (tmpfs vẫn `noexec`). Đã thử bằng một image tạm, xóa ngay sau khi thử:
```powershell
"FROM node:24-bookworm-slim`nRUN npm i -g @anthropic-ai/claude-code && node `"`$(npm root -g)/@anthropic-ai/claude-code/install.cjs`"" | docker build -q -t t0-claude:1 -
docker run --rm --network none --cap-drop ALL --security-opt no-new-privileges --user 1000:1000 --read-only --tmpfs /tmp:rw,size=512m --tmpfs /home/agent:rw,size=256m -e HOME=/home/agent t0-claude:1 claude --version
docker rmi t0-claude:1
```
```text
2.1.346 (Claude Code)
```
Chỉ dùng `--allow-scripts` trong `docker build` thì binary vẫn không được tải (`Error: claude native binary not installed.`); phải gọi `install.cjs` như trên. Chưa thử Claude Code làm việc thật (gọi API qua Egress, ghi cache vào HOME): việc này thuộc T46.

**Lưu ý cho mọi image agent:** `--tmpfs /home/agent` lấy mode của thư mục `/home/agent` có sẵn trong image nhưng chủ là root. Thư mục đó để `755` thì agent uid 1000 không ghi được vào HOME (`Permission denied`). `agent-office` đã đặt `1777`; `agent-dev` (T46) cũng phải làm vậy.

## 5. Đo thời gian `tar` 1.000 file nhỏ vào volume

Giống cách `cli/src/volume.ts` chép bản sao: `tar.exe` của Windows nối ống vào container `alpine` bung ra volume. Nối ống phải qua `cmd /c` vì PowerShell 5.1 làm hỏng dữ liệu nhị phân khi nối ống giữa hai chương trình.
```powershell
New-Item -ItemType Directory -Force t0-files | Out-Null
1..1000 | ForEach-Object { Set-Content -Path "t0-files\f$_.txt" -Value "file $_" }
docker volume create t0-work
Measure-Command { cmd /c "tar -cf - -C t0-files . | docker run --rm -i --network none -v t0-work:/work alpine:3.20 tar -xf - -C /work" } | Select-Object TotalSeconds
docker run --rm -v t0-work:/work alpine:3.20 sh -c "ls /work | wc -l"
Measure-Command { docker run --rm --network none alpine:3.20 true } | Select-Object TotalSeconds
docker volume rm t0-work; Remove-Item -Recurse -Force t0-files
```

| Đo | Thời gian |
|---|---|
| `tar` 1.000 file vào volume, lần 1 | 0,46 giây |
| `tar` 1.000 file vào volume, lần 2 | 0,45 giây |
| `docker run --rm alpine true` (chi phí cố định) | 0,38 giây |
| Số file trong volume sau khi bung | 1000 |

Chép bản sao không phải nút thắt với thư mục cỡ kịch bản demo.

## Khi hỏng thì làm gì

- Socket volume dùng chung không chạy → mạng `--internal` chỉ có Egress, giữ các cờ còn lại, kiểm DNS bằng `getent hosts example.com`. (Hiện không cần: mục 2 đạt.)
- Claude Code không chạy với rootfs chỉ đọc → thêm tmpfs cho thư mục cần ghi; cùng lắm bỏ `--read-only`. (Hiện không cần nếu T46 cài Claude Code vào image như mục 4.)
- Docker Desktop hỏng hoặc quá chậm → WSL2 + bubblewrap. Không gỡ lỗi Docker quá 1 giờ.

Dọn sau khi thử: không còn container, volume, image `t0-*` nào.
