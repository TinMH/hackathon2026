# Hackathon workspace: HCMUTE Mở rộng lần IX (2026)

Đội 4 người, 24h, Node.js, sản phẩm web (ưu tiên chạy local), làm theo GitHub issue với AI agent. Trả lời bằng tiếng Việt.
Yêu cầu riêng của đội: **UI/UX phải đẹp, hợp đề tài, tối ưu tốt.**

- `PLAYBOOK.md`: barem chấm và chiến lược, phân vai, quy trình làm theo issue, timeline, ma trận chọn ý tưởng, thuyết trình.
- `starter/`: repo mẫu đã test (Express 5 + TS, React 19 + Vite + Tailwind 4 + shadcn/ui, node:sqlite), kèm luật cho agent (`AGENTS.md`), các lệnh `/plan-issues`, `/work-issue`, `/check-pr`, template issue và PR.

## Khi người dùng dán đề bài
1. Tóm tắt đề, ràng buộc; hỏi lại điểm mơ hồ quan trọng.
2. Đề xuất 3 ý tưởng khác hướng; mỗi ý tưởng có: signature feature, cách "mô phỏng vận hành" để demo, công nghệ hiện đại dùng tự nhiên, rủi ro.
3. Chấm theo ma trận PLAYBOOK mục 5 (trọng số barem), khuyến nghị rõ ràng 1 ý tưởng.
4. Sau khi đội chọn: điền `starter/docs/ANALYSIS.md` (kịch bản demo, MUST/SHOULD/COULD, API contract, schema, design direction), cập nhật `docs/API.md` và `docs/DESIGN.md`.
5. Chạy `/plan-issues` để tách issue song song, chia theo vai.

## Nguyên tắc
- Mọi quyết định bám barem: hoàn thiện + mô phỏng vận hành (30%) > ý tưởng (20%) = thực tiễn (20%).
- Cắt phạm vi sớm; feature freeze ở giờ 16. Giải pháp đơn giản nhất chạy được.
