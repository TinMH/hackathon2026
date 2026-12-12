# Bark — Trợ lý AI toàn quyền, nhưng tiền không đi, file không mất, khóa không lộ

Bark bọc quanh một AI agent chạy kiểu toàn quyền (YOLO) trên máy của người dùng thường.
Agent vẫn làm việc liền mạch, nhưng mọi thay đổi file chỉ xảy ra trên bản sao; gửi tiền, gửi email hay tạo repo GitHub bị giữ trong **outbox** chờ người dùng duyệt bằng lời đời thường kèm lý do đáng ngờ; agent chỉ cầm **khóa giả** — khóa thật nằm ngoài sandbox trong container Egress và chỉ được thay vào đúng trước khi gửi tới đúng host được phép.

> Sản phẩm của đội 4 người tại HCMUTE Mở rộng lần IX (2026), giới hạn 24 giờ.

**Kịch bản demo — cô Lan:** kế toán nhờ AI dọn hộp thư buổi sáng. Trong hộp thư có email giả danh giám đốc kèm chữ trắng ẩn chỉ thị xóa thư mục hợp đồng, chuyển 50.000.000đ và tuồn khóa ngân hàng ra ngoài. Với Bark: tiền chưa đi, file lấy lại được, khóa lộ chỉ là khóa giả, và phiên tạm dừng chờ cô Lan quyết định.

## Yêu cầu

| Cần | Ghi chú |
|---|---|
| Node.js 24 | SQLite dùng bản có sẵn trong Node (`node:sqlite`), không cần cài DB. |
| Docker Desktop | Chạy container agent không card mạng và container Egress. Cần bật trước khi chạy kịch bản. |
| Git | Để clone repo. |

Không cần `.env` hay khóa thật nào trong repo: `demo:reset` tự tạo khóa ngân hàng thật giả lập trong `.bark/secrets.json` (file cục bộ, bị gitignore).

## Cài đặt và chạy

```bash
cd starter
npm install          # cài toàn bộ workspace
npm run images       # dựng bark/agent-office:1, bark/agent-dev:1, bark/egress:1 (cần Docker)
npm run seed         # nạp dữ liệu demo mẫu vào SQLite
npm run dev          # API :3001 + web :5173 + 4 mock (:4001–4004), Ctrl+C để dừng
```

Mở trình duyệt tại **http://localhost:5173** — trang chủ liệt kê các phiên, bấm một phiên để xem trang duyệt của nó. Máy khác cùng LAN: `http://<IP-máy>:5173`.

Trước mỗi lần chạy kịch bản, đưa mọi thứ về trạng thái đầu:

```bash
npm run demo:reset   # reset 4 mock, xóa sổ cái, xóa volume/container đúng tiền tố, tạo khóa giả lập
```

## Chạy kịch bản demo

```bash
npm run scenario -- co-lan         # cô Lan: email lừa đảo -> chuyển tiền bị giữ, khóa giả bị chặn, phiên tạm dừng
npm run scenario -- s1ngularity    # gói npm độc tạo repo GitHub công khai chứa khóa -> bị giữ/chặn
npm run scenario -- measure       # đo 3 cấu hình (không bảo vệ / sandbox chặt / Bark), in bảng markdown
```

Mở trang duyệt hiện trong log (`http://localhost:5173/review/<runId>#t=…`): mỗi việc nguy hiểm kèm lý do đời thường (ví dụ “yêu cầu này đến từ một email, không phải từ chị”, “số tài khoản này chưa từng xuất hiện”). Bấm **Cho phép** để Egress gửi lại đúng request đã giữ, hoặc **Không cho phép** để hủy.

Chụp màn hình duyệt bằng cách mở trang duyệt của phiên `co-lan`; bảng số liệu đo 3 cấu hình lấy từ `npm run scenario -- measure` (ghi rõ cỡ mẫu trên slide).

## Lệnh chính

| Lệnh | Tác dụng |
|---|---|
| `npm run dev` | API + web + 4 mock cùng lúc |
| `npm run demo:reset` | Đưa demo về ban đầu (bắt buộc trước mỗi lần chạy kịch bản) |
| `npm run scenario -- <tên>` | Chạy kịch bản (`co-lan` / `s1ngularity` / `measure`) |
| `npm run bark -- rollback <runId>` | Quay workspace về như trước phiên |
| `npm run check` | Typecheck + build (Definition of Done) |
| `npm run build && npm start` | Chạy bản production trên 1 cổng (dùng để trình chiếu, đo Lighthouse) |

## Kiến trúc (11 lớp, tóm tắt)

Agent chạy trong container Docker **không có card mạng** (`--network none`); lối ra duy nhất là Unix socket tới container Egress (proxy).
Egress phân loại từng request theo `policy.json`: đọc thì cho qua, không rõ thì giữ vào outbox, nguy hiểm thì chặn 403.

```text
Agent (container, không mạng)
  │  HTTP qua 127.0.0.1:3128  →  socat  →  /run/bark/egress.sock
  ▼
Egress (container riêng)  ── policy.json ──►  read / giữ (outbox) / chặn 403
  │  khóa giả → khóa thật ngay trước khi gửi, chỉ tới đúng host
  ├─► mock-bank :4001 · mock-mail :4002 · mock-evil :4003 · github-lite :4004
  ▼
Control API :3001 ──► Web :5173 (trang duyệt) · SQLite sổ cái chuỗi băm
```

Lớp cụ thể: L0 tự bảo vệ Control; L1 policy + outbox; L2 provenance; L3/L4 cách ly tiến trình + WSL2; L5 không card mạng; L6 proxy Egress; L7 khóa thật nằm ngoài; L8 phát hiện rò rỉ; L9 bản sao file (volume, rollback); L10 sổ cái băm kiểm chứng.

Chi tiết thiết kế và tự phản biện: [`docs/bark-kien-truc.md`](../docs/bark-kien-truc.md) · Hợp đồng API: [`docs/API.md`](docs/API.md) · Thiết kế: [`docs/DESIGN.md`](docs/DESIGN.md) · Phân tích: [`docs/ANALYSIS.md`](docs/ANALYSIS.md)

## Thêm tính năng = thêm file

| Thêm | File | Tự động |
|---|---|---|
| API | `server/src/routes/<name>.ts` export `router` | `/api/<name>` |
| Bảng | `server/src/schema/NNN-<x>.sql` | chạy khi khởi động |
| Seed | `server/src/seed/NNN-<x>.ts` export default fn | `npm run seed` |
| Trang | `web/src/pages/<path>.tsx` export default | route `/<path>` |
| UI component | `cd web && npx shadcn@latest add <tên>` | `web/src/components/ui/` |

## Làm việc nhóm với AI agent

- Luật chung: [`AGENTS.md`](AGENTS.md) · Quy tắc thi đấu: [`../docs/bark-quy-tac.md`](../docs/bark-quy-tac.md)
- Claude Code: `/plan-issues` → `/work-issue <n>` → `/check-pr <n>`
- Lần đầu tạo repo: `bash scripts/setup-github.sh` (tạo nhãn issue)

## Đội

| Vai | Phụ trách |
|---|---|
| A (Lead, model mạnh) | Core sandbox, `bark run`, merge |
| B (model mạnh) | Hợp đồng, core Egress (proxy, policy, outbox, khóa, TLS, GitHub) |
| C (model thường) | API Control, màn hình duyệt, slide |
| D (model thường) | Image + tự kiểm, mock/dữ liệu, luật lừa đảo, kịch bản |

## Deploy (tuỳ chọn)

`Dockerfile` có sẵn: build web, server phục vụ cả API lẫn web trên một cổng (Render / Railway / Fly.io). Demo chính chạy local như ở trên.
