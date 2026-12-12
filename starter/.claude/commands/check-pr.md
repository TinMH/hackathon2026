---
description: Lead kiểm tra PR của agent khác trước khi merge
argument-hint: "<số PR>"
---

Kiểm tra PR #$ARGUMENTS trước khi merge:

1. `gh pr view $ARGUMENTS`, `gh pr diff $ARGUMENTS`, đọc issue được `Closes`.
2. Đối chiếu `AGENTS.md`:
   - Chỉ sửa file trong phạm vi issue? Hot file có sửa tối thiểu, có ghi lý do?
   - Thư viện mới có cần thiết?
   - Màu hard-code, thiếu trạng thái loading/error/empty, text không dấu?
   - SQL nối chuỗi, thiếu validate Zod, gọi dịch vụ ngoài thiếu timeout/fallback?
3. Có xung đột với PR đang mở khác hoặc `main` không (`gh pr checks`, `gh pr view --json mergeable`)?
4. Nếu có thể: checkout vào worktree tạm, `npm install && npm run check`, chạy thử luồng chính.
5. Kết luận: **MERGE** / **CẦN SỬA** (liệt kê cụ thể, ưu tiên lỗi ảnh hưởng demo). Không tự merge: chỉ merge (`gh pr merge $ARGUMENTS --squash --delete-branch`) khi người dùng đồng ý.
