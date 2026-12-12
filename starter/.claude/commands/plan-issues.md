---
description: Tách bản phân tích đề thành các GitHub issue song song được
argument-hint: "[đường dẫn file phân tích, mặc định docs/ANALYSIS.md]"
---

Đọc file phân tích `$ARGUMENTS` (mặc định `docs/ANALYSIS.md`), `AGENTS.md`, `docs/API.md`, `docs/DESIGN.md`.

Tách thành các issue theo nguyên tắc:
1. Mỗi issue ≤ 2 giờ cho 1 agent, có kết quả nhìn thấy/kiểm tra được.
2. **Tối đa hoá song song**: issue đầu tiên (nếu cần) là `contract`: viết toàn bộ endpoint + kiểu dữ liệu vào `docs/API.md` và schema SQL; các issue BE/FE sau đó độc lập vì FE mock theo contract.
3. Mỗi issue sở hữu file riêng (routes/<x>.ts, schema/NNN-x.sql, seed/NNN-x.ts, pages/<x>.tsx, features/<x>/). Hai issue mở cùng lúc không được tạo/sửa cùng một file; nếu buộc phải chung hot file thì ghi rõ dòng nào.
4. Thứ tự ưu tiên theo kịch bản demo: P0 = luồng chính end-to-end, P1 = signature feature + polish, P2 = phụ.
5. Có issue riêng cho: design tokens theo đề (`ui`), seed dữ liệu demo trông thật, kịch bản demo/slide (`area:pitch`).

Trước khi tạo, **in ra bảng đề xuất** (số thứ tự, tiêu đề, nhãn, ước lượng giờ, phụ thuộc, file sở hữu, người đề xuất: BE/FE/AI/Lead) và chờ người dùng xác nhận.

Sau khi xác nhận, tạo bằng `gh issue create --title "..." --label "..." --body-file <file tạm>`, body theo `.github/ISSUE_TEMPLATE/task.md`. Cuối cùng in danh sách số issue + link, nhóm theo người/vai để chia việc.
