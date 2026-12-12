---
description: Làm trọn một GitHub issue: nhánh → code → kiểm tra → PR
argument-hint: "<số issue>"
---

Làm issue #$ARGUMENTS theo đúng `AGENTS.md`.

1. **Đọc**: `gh issue view $ARGUMENTS --comments`, `AGENTS.md`, `docs/API.md`, `docs/DESIGN.md`. Liệt kê PR đang mở (`gh pr list`) để biết file nào người khác đang sửa.
2. **Xác nhận phạm vi**: tóm tắt trong 3–5 dòng: sẽ tạo/sửa file nào, tiêu chí chấp nhận. Nếu issue mơ hồ hoặc đụng file của PR khác → hỏi người dùng trước.
3. **Nhánh**: `git fetch origin` rồi `git switch -c <type>/$ARGUMENTS-<slug> origin/main` (nếu đang ở worktree mới thì đặt tên nhánh tương ứng).
4. **Code**: chỉ trong phạm vi issue. Dùng cơ chế tự nạp (routes/, schema/, seed/, pages/), shadcn component, token màu. Commit nhỏ `feat(#$ARGUMENTS): ...`.
5. **Kiểm tra (bắt buộc, không bỏ qua)**:
   - `npm run check`
   - `npm run seed`, chạy server, gọi thử API bằng curl và/hoặc mở trang, kiểm tra từng tiêu chí chấp nhận, 4 trạng thái UI, 375px và 1440px.
   - Báo cáo trung thực cái gì đã kiểm, cái gì chưa kiểm được.
6. **Đồng bộ**: `git fetch origin && git rebase origin/main`, chạy lại `npm run check`.
7. **PR**: `git push -u origin HEAD`, `gh pr create` với tiêu đề `[#$ARGUMENTS] <tên issue>`, body theo `.github/pull_request_template.md` (điền đủ checklist, hot file, phát sinh).
8. In link PR + tóm tắt ngắn cho người dùng.
