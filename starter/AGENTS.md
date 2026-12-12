# AGENTS.md: Luật chung cho mọi AI agent (Claude Code, Cursor, Codex, Copilot...)

Dự án hackathon 24h, 4 người, mỗi người điều khiển 1 hoặc nhiều agent song song.
Mục tiêu duy nhất: **luồng demo chạy mượt, đẹp, đúng barem**. Đọc hết file này trước khi làm.

## 1. Đơn vị công việc = 1 GitHub issue

- **1 issue = 1 nhánh = 1 PR = 1 phiên agent.** Không làm việc ngoài issue.
- Nhánh: `<type>/<số-issue>-<slug>`, ví dụ `feat/12-map-view`, `fix/20-login-error`. Type: `feat | fix | ui | chore | docs`.
- Luôn tạo nhánh từ `origin/main` mới nhất. **Không bao giờ commit hoặc push thẳng vào `main`.**
- Commit nhỏ, message dạng `feat(#12): thêm bản đồ điểm` (tiếng Việt hoặc Anh đều được, phải có số issue).
- PR: tiêu đề `[#12] <tên issue>`, mô tả có `Closes #12`, dùng template PR. Một người (lead) merge bằng squash.
- Thấy việc cần làm ngoài phạm vi → **không tự làm**, ghi vào mục "Phát sinh" trong PR để lead tạo issue mới.
- Bị chặn bởi issue khác → dùng dữ liệu giả (mock) đúng theo `docs/API.md` rồi đi tiếp, ghi rõ trong PR.

## 2. Quyền sở hữu file: tránh conflict

Cấu trúc được thiết kế để **thêm feature = thêm file mới**, gần như không sửa file chung:

| Muốn thêm | Tạo file | Tự động |
|---|---|---|
| API resource | `server/src/routes/<name>.ts` (export `router`) | mount tại `/api/<name>` |
| Bảng DB | `server/src/schema/NNN-<feature>.sql` (`CREATE TABLE IF NOT EXISTS`) | chạy khi khởi động |
| Dữ liệu demo | `server/src/seed/NNN-<feature>.ts` (export default function) | `npm run seed` |
| Logic backend | `server/src/services/<feature>.ts` | |
| Trang | `web/src/pages/<path>.tsx` (export default) | route `/<path>`, lazy-load; `[id]` → `:id` |
| Component/hook của feature | `web/src/features/<feature>/...` | |
| Component UI cơ bản | `npx shadcn@latest add <tên>` (chạy trong `web/`) | vào `web/src/components/ui/` |

Số `NNN` lấy theo số issue (ví dụ issue #12 → `012-orders.sql`) để không trùng.

**HOT FILES:** chỉ sửa khi issue nói rõ, sửa tối thiểu, chỉ thêm (append), không format lại:
- `docs/API.md`: hợp đồng API, nguồn sự thật giữa BE và FE. Đổi contract phải có issue nhãn `contract-change`.
- `web/src/index.css` (design tokens), `web/src/components/layout/AppShell.tsx` (nav: thêm 1 dòng vào `NAV`)
- `server/src/index.ts`, `server/src/db.ts`, `web/src/main.tsx`, `web/src/lib/*`
- `package.json` / lockfile: thêm thư viện phải ghi lý do trong PR. Ưu tiên thứ đã có sẵn.
- `web/src/components/ui/*`: không sửa tay component shadcn; muốn biến thể thì bọc lại trong `features/`.

Không được đụng: `.env`, file của issue khác đang mở, cấu hình tooling (tsconfig, vite.config) trừ khi issue yêu cầu.

## 3. Quy ước code

- TypeScript strict. Không `any` trừ row DB thô. ESM, import backend có đuôi `.js`.
- Backend: validate input bằng **Zod** ở đầu handler; lỗi nghiệp vụ `throw new HttpError(status, msg)`; trả JSON. Express 5 tự bắt lỗi async.
- SQL dùng `db.prepare(...).run/get/all` với tham số `?`, **không** nối chuỗi.
- Frontend: gọi API qua `api()` / `useApi()` trong `@/lib/api`, không `fetch` rải rác. Import bằng alias `@/`.
- Text giao diện bằng **tiếng Việt** (trừ khi đề yêu cầu khác), có dấu đầy đủ.
- Không để `console.log` debug, code chết, TODO không có issue.
- Gọi dịch vụ ngoài / AI: luôn có timeout + fallback (dữ liệu cache/mẫu) để demo không bao giờ chết.

## 4. UI/UX: bắt buộc (xem chi tiết `docs/DESIGN.md`)

- Chỉ dùng token màu/bo góc trong `index.css` (`bg-primary`, `text-muted-foreground`...). **Không hard-code màu hex** trong component.
- Ưu tiên component shadcn (`Button`, `Card`, `Dialog`, `Input`, `Skeleton`, `toast`...) trước khi tự viết.
- Mỗi màn hình có đủ 4 trạng thái: **loading (Skeleton) · error (thông báo + thử lại) · empty (hướng dẫn) · data**.
- Responsive: đẹp ở 1440px (máy chiếu demo) **và** 375px (điện thoại).
- Hành động có phản hồi: nút disable khi đang gửi, toast khi thành công/lỗi.
- A11y cơ bản: `aria-label` cho nút chỉ có icon, label cho input, tương phản đủ.

## 5. Definition of Done (agent tự kiểm trước khi mở PR)

1. `npm run check` pass (typecheck + build), không warning mới.
2. Chạy `npm run dev`, **tự thao tác luồng của issue** trên trình duyệt/curl, không lỗi console.
3. Đáp ứng đủ mọi tiêu chí chấp nhận (acceptance criteria) trong issue.
4. UI: đủ 4 trạng thái, kiểm tra ở 375px và 1440px. Đính kèm ảnh chụp màn hình vào PR nếu là issue UI.
5. Có seed dữ liệu demo cho feature nếu feature hiển thị dữ liệu.
6. Rebase lên `origin/main` mới nhất, không còn conflict, `npm run check` vẫn pass.
7. PR theo template, có `Closes #<n>`, liệt kê file chung đã sửa (nếu có).

Không chắc chắn điều gì → hỏi người điều khiển, đừng đoán rồi làm lớn.

## 6. Chạy song song nhiều agent trên một máy

- Mỗi agent dùng **git worktree riêng**: `git worktree add ../wt-12 -b feat/12-map-view origin/main`
  (Claude Code: `claude --worktree`). Không cho 2 agent sửa cùng một thư mục làm việc.
- Mỗi worktree: `npm install`, tạo `.env` với cổng riêng (`PORT=3010`, `WEB_PORT=5183`...). DB SQLite nằm riêng trong từng worktree.
- Xong issue: push, mở PR, rồi `git worktree remove ../wt-12`.
