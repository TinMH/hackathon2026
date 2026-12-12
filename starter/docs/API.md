# API Contract (HOT FILE: nguồn sự thật giữa BE và FE)

Quy ước chung:
- Base path `/api`. JSON vào/ra. Thời gian dạng ISO string / `YYYY-MM-DD HH:MM:SS` (UTC).
- Lỗi: `{ "error": string, "issues"?: ZodIssue[] }` với status 400 (validate), 404, 409, 500.
- Danh sách trả mảng trực tiếp; nếu cần phân trang: `{ data: T[], total: number }` (ghi rõ ở endpoint).

Thêm endpoint: copy khối mẫu, ghi số issue. FE được mock theo contract này trước khi BE xong.

---

## Health
`GET /api/health` → `{ ok: true, time: string }`

## Items (mẫu, xoá khi có đề) · issue #0
Kiểu `Item = { id: number, title: string, done: boolean, created_at: string }`

| Method | Path | Body | Response |
|---|---|---|---|
| GET | `/api/items` | | `Item[]` |
| POST | `/api/items` | `{ title: string (1-200), done?: boolean }` | `201 Item` |
| PATCH | `/api/items/:id` | `{ title?, done? }` | `Item` / `404` |
| DELETE | `/api/items/:id` | | `204` |

<!-- Khối mẫu:
## <Resource> · issue #<n>
Kiểu `X = { ... }`
| Method | Path | Body | Response |
|---|---|---|---|
-->
