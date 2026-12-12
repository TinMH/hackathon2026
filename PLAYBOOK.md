# Playbook: Hackathon HCMUTE Mở rộng lần IX (2026)
24h · 4 người · Node.js · dùng AI coding agent · sản phẩm web (ưu tiên chạy local, deploy nếu kịp)

> Giám khảo chấm những gì họ **thấy được và chạy được** trong lúc demo.
> Barem cho thấy **giải pháp chạy thật + mô phỏng vận hành tốt (30%)** quan trọng nhất, sau đó là **ý tưởng (20%)** và **tính thực tiễn (20%)**.

---

## 1. Barem chấm & cách lấy điểm tối đa

| # | Tiêu chí | % | Mức tối đa (theo barem) | Cách đạt mức tối đa |
|---|---|---|---|---|
| 5 | **Giải pháp thi công, cài đặt, mức độ hoàn thiện** | **30** | "Giải pháp rõ ràng, có quy trình thi công / mô phỏng vận hành được, **kết quả mô phỏng / vận hành tốt**" | Luồng demo end-to-end chạy thật với **dữ liệu demo trông thật** (seed). Có **sơ đồ kiến trúc + quy trình vận hành** (ai làm gì, dữ liệu đi đâu). Demo được **trước và sau** (số liệu cải thiện). Cài đặt 1 lệnh (`npm install && npm run seed && npm run dev`), README rõ ràng |
| 4 | **Ý tưởng, định hướng** | **20** | "Độc đáo, đột phá, sáng tạo" | 1 **signature feature** mà các đội khác khó nghĩ ra. Góc nhìn khác về vấn đề, không chỉ làm "app CRUD quản lý X" |
| 2 | **Khả năng ứng dụng thực tiễn** | **20** | "Thực tế bên ngoài đang **rất cần và cấp thiết**" | Persona thật, nỗi đau có **số liệu/nguồn** (báo, thống kê), khảo sát nhanh nếu được. Nêu rõ ai dùng, triển khai thế nào, chi phí |
| 1 | **Phù hợp chủ đề** | 10 | "Rất phù hợp" | Dùng đúng từ khoá của chủ đề trong tên sản phẩm, câu giới thiệu và slide đầu |
| 3 | **Công nghệ sử dụng** | 10 | "Công nghệ mới, tiên tiến, các API hay framework hiện đại" | Kể tên stack hiện đại (React 19, Vite, Express 5, TypeScript...) + **AI/LLM, realtime, bản đồ, dữ liệu mở...** dùng **đúng chỗ** cho vấn đề. 1 slide kiến trúc |
| 6 | **Thuyết trình** | 10 | "Rất tốt, rõ ràng, tự tin" | Tập ít nhất 3 lần, bấm giờ, chuẩn bị Q&A |

**Hệ quả chiến lược:**
- Một sản phẩm **ít tính năng nhưng chạy mượt, dữ liệu thật, có quy trình vận hành** sẽ hơn sản phẩm nhiều tính năng dở dang (30% + 20%).
- AI trong sản phẩm rất có lợi cho cả tiêu chí 3 lẫn 4, **nếu** nó giải đúng nỗi đau. Đừng gắn chatbot cho có.
- Cần chuẩn bị riêng phần **mô phỏng vận hành**: kịch bản dữ liệu, số liệu trước/sau, sơ đồ quy trình.

---

## 2. Phân vai (4 người, mỗi người điều khiển 1–2 agent)

| Vai | Trách nhiệm | Nhãn issue chính |
|---|---|---|
| **A: Lead / PO + Pitch** | Chốt phạm vi, tạo & giao issue, review + merge PR (`/check-pr`), giữ timeline, kịch bản demo, slide, thuyết trình | `area:pitch`, `area:infra` |
| **B: Backend** | `docs/API.md`, schema, route, seed dữ liệu, tích hợp ngoài | `area:be` |
| **C: Frontend / UI** | Design tokens theo đề, AppShell, các trang chính, đánh bóng UI | `area:fe` |
| **D: Signature / AI** | Tính năng "wow" (AI, bản đồ, realtime, chart, mô phỏng), dữ liệu demo trông thật | `area:ai` |

Lead **là người duy nhất merge vào `main`**. Tránh mọi người cùng merge → main hỏng ngay trước giờ demo.

---

## 3. Quy trình làm việc theo issue với AI agent

```
Đề bài ─► Phân tích (cả đội + Claude) ─► docs/ANALYSIS.md
        ─► /plan-issues  ─► GitHub issues (P0/P1/P2, area, phụ thuộc, file sở hữu)
        ─► Mỗi người: /work-issue <n>  (agent: nhánh → code → tự kiểm → PR)
        ─► Lead: /check-pr <n>  ─► squash merge ─► mọi người rebase
```

Luật chi tiết cho agent nằm trong `starter/AGENTS.md`. Mọi công cụ AI (Claude Code, Cursor, Codex, Copilot) đều đọc file này.
Các điểm chống xung đột chính:
- **Thêm feature = thêm file mới** (route, schema, seed, page tự được nạp) → gần như không sửa file chung.
- **Hợp đồng API trước** (`docs/API.md`): FE mock theo contract, không phải chờ BE.
- **Hot file** chỉ sửa khi issue cho phép, sửa tối thiểu.
- **Worktree riêng cho mỗi agent** chạy song song trên một máy, mỗi worktree một cổng.
- Issue ≤ 2 giờ, PR nhỏ, merge thường xuyên (lý tưởng: mỗi người 1 PR/1–2 giờ).

---

## 4. Timeline 24h

| Giờ | Giai đoạn | Đầu ra |
|---|---|---|
| 0:00–1:30 | **Phân tích đề + brainstorm** (cả đội, cùng Claude) | 3 ý tưởng, chấm theo ma trận mục 5, chọn 1 |
| 1:30–2:30 | **Chốt phạm vi** | `docs/ANALYSIS.md`: kịch bản demo, MUST/SHOULD/COULD, API contract, schema, design direction |
| 2:30–3:00 | **Setup + tạo issue** | Repo từ starter, `scripts/setup-github.sh`, `/plan-issues`, mọi người chạy được dự án |
| 3:00–10:00 | **Build vòng 1 (P0)** | Luồng chính end-to-end chạy với seed data |
| 10:00 | ✅ **Checkpoint 1** | Demo nội bộ. Không chạy → cắt phạm vi ngay |
| 10:00–16:00 | **Build vòng 2 (P1)** | Signature feature, design polish, dữ liệu mô phỏng vận hành |
| 16:00 | ✅ **Checkpoint 2: FEATURE FREEZE** | Không mở issue tính năng mới sau mốc này |
| 16:00–20:00 | Polish, fix bug, tối ưu (Lighthouse), deploy nếu kịp | Luồng demo không lỗi, 4 trạng thái UI, responsive |
| 20:00–22:30 | Slide, README, **tập pitch** | Tập ít nhất 3 lần, bấm giờ |
| 22:30–24:00 | Đệm cho sự cố, nộp sớm | **Nộp trước hạn ít nhất 30 phút** |

**Ngủ:** chia ca, mỗi lượt 2 người ngủ 2–3 tiếng trong khoảng 12h–18h. Agent vẫn có thể chạy issue dài trong lúc chờ. Người thuyết trình bắt buộc được ngủ.

---

## 5. Ma trận chọn ý tưởng (theo trọng số barem)

Chấm 1–5 mỗi ô, nhân trọng số. Tổng tối đa 100.

| Tiêu chí | Trọng số | Ý tưởng 1 | Ý tưởng 2 | Ý tưởng 3 |
|---|---|---|---|---|
| Khả thi hoàn thiện + mô phỏng tốt trong ~13h code | ×6 (30%) | | | |
| Độc đáo / đột phá | ×4 (20%) | | | |
| Thực tế đang rất cần, cấp thiết | ×4 (20%) | | | |
| Bám chủ đề | ×2 (10%) | | | |
| Có chỗ dùng công nghệ hiện đại một cách tự nhiên | ×2 (10%) | | | |
| Dễ kể chuyện khi thuyết trình | ×2 (10%) | | | |

Loại ngay ý tưởng cần: dữ liệu không có, API phải xin duyệt nhiều ngày, phần cứng không có sẵn.

---

## 6. Cấu trúc thuyết trình (bám barem)

1. **Vấn đề & tính cấp thiết** (tiêu chí 1, 2): persona + con số có nguồn.
2. **Ý tưởng** (tiêu chí 4): một câu mô tả + điểm khác biệt.
3. **Demo trực tiếp** (tiêu chí 5): đúng 1 luồng đã tập, kết thúc bằng signature feature và **kết quả mô phỏng** (số liệu trước/sau).
4. **Quy trình vận hành & kiến trúc** (tiêu chí 3, 5): 1 slide sơ đồ, nêu công nghệ hiện đại đã dùng.
5. **Triển khai thực tế**: ai dùng, chi phí, lộ trình mở rộng.
6. **Kết** bằng một câu dễ nhớ.

Chuẩn bị: danh sách câu hỏi giám khảo có thể hỏi + câu trả lời.

---

## 7. Checklist trước ngày thi

- [ ] Cả 4 người: Node 24, Git, `gh` đã đăng nhập, công cụ AI (Claude Code/Cursor...) đã đăng nhập & còn quota
- [ ] Mỗi người đã clone starter, chạy được `npm install && npm run seed && npm run dev`
- [ ] Tạo GitHub repo từ `starter/`, mời đủ 4 người, chạy `bash scripts/setup-github.sh`
- [ ] Bật branch protection cho `main` (không push thẳng)
- [ ] Mọi người đọc `AGENTS.md` và thử 1 vòng `/work-issue` với một issue nhỏ (diễn tập)
- [ ] Template slide sẵn, Excalidraw cho sơ đồ
- [ ] Nếu định dùng AI trong sản phẩm: API key có quota, đã test gọi được
- [ ] Đồ dùng: sạc, ổ cắm kéo dài, tai nghe, đồ ăn, cà phê

## 8. Checklist trước khi nộp

- [ ] `main` sạch: `npm install && npm run seed && npm run dev` trên **máy khác** chạy được
- [ ] Luồng demo chạy lại từ đầu, không lỗi console
- [ ] README: mô tả, ảnh chụp, cách cài 1 lệnh, kiến trúc, thành viên, (link deploy nếu có)
- [ ] Slide PDF
- [ ] Không có `.env` / key trong repo
