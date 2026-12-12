# Hackathon Starter (Node.js)

Express 5 + TypeScript · React 19 + Vite + Tailwind 4 + shadcn/ui · React Router (định tuyến theo file, lazy-load) · SQLite có sẵn trong Node (không cần cài DB).

## Chạy
```bash
npm install          # Node >= 22.13 (khuyên dùng 24)
npm run seed         # nạp dữ liệu demo
npm run dev          # API :3001 + web :5173
```
Mở http://localhost:5173. Máy khác cùng LAN: `http://<IP-máy>:5173`.

| Lệnh | Tác dụng |
|---|---|
| `npm run check` | typecheck + build (Definition of Done) |
| `npm run build && npm start` | chạy bản production trên 1 cổng (dùng để demo, đo Lighthouse) |

## Thêm tính năng = thêm file
| Thêm | File | Tự động |
|---|---|---|
| API | `server/src/routes/<name>.ts` export `router` | `/api/<name>` |
| Bảng | `server/src/schema/NNN-<x>.sql` | chạy khi khởi động |
| Seed | `server/src/seed/NNN-<x>.ts` export default fn | `npm run seed` |
| Trang | `web/src/pages/<path>.tsx` export default | route `/<path>` |
| UI component | `cd web && npx shadcn@latest add <tên>` | `web/src/components/ui/` |

## Làm việc nhóm với AI agent
- Luật chung: [`AGENTS.md`](AGENTS.md) · Contract: [`docs/API.md`](docs/API.md) · Thiết kế: [`docs/DESIGN.md`](docs/DESIGN.md) · Phân tích: [`docs/ANALYSIS.md`](docs/ANALYSIS.md)
- Claude Code: `/plan-issues` → `/work-issue <n>` → `/check-pr <n>`
- Lần đầu tạo repo: `bash scripts/setup-github.sh` (tạo nhãn issue)

## Deploy (tuỳ chọn)
`Dockerfile` có sẵn: build web, server phục vụ cả API lẫn web trên một cổng (Render / Railway / Fly.io).
