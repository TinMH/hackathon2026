# Checklist nghiệm thu T34 (#36) — Thử màn hình duyệt với người dùng, sửa lời

File này trích đúng tiêu chí đóng của issue #36, cách kiểm chứng từng tiêu chí
và trạng thái hiện tại. Nó **không tự đóng issue**: #36 chỉ đóng bằng PR `ui/36-t34`
gắn `Closes #36` khi mọi ô “Tiêu chí đóng” ở mục 2 đều đạt.

- Issue: **#36** — OPEN, `P1-should, wave:3, role:C, area:fe, model:thuong`, milestone CP3, nhánh đích `ui/36-t34`.
- Bộ kit dùng để thử: [thu-nguoi-dung-t34.md](thu-nguoi-dung-t34.md) (PR #99, head `0117937`).
- Trích nguồn: [bark-tasks.md:437](../../docs/bark-tasks.md:437) (“Ghi lại góp ý; người thử hiểu vì sao lệnh chuyển tiền đáng ngờ mà không cần giải thích”);
  CP3 ở [bark-ke-hoach-22h.md:212](../../docs/bark-ke-hoach-22h.md:212) (s1ngularity/`mv .git/hooks` — phần của #34/#33, không phải của #36);
  Definition of Done ở [AGENTS.md mục 5](../AGENTS.md:60).

## 1. Tiêu chí đóng trích đúng từ issue #36

Nguyên văn mục “Tiêu chí chấp nhận” của #36:

- [ ] Ghi lại góp ý của ít nhất 3 người
- [ ] Đa số chọn Không cho phép và nói được ít nhất một lý do
- [ ] Ảnh trước/sau khi sửa trong PR
- [ ] `npm run check` pass; đã rebase lên `origin/main`; diff chỉ có file trong phạm vi

Phạm vi file của #36 (chỉ sửa những file này):

- `web/src/features/review/**`
- `docs/thu-nguoi-dung.md`

Mục tiêu gốc của #36: “Chắc chắn người không rành kỹ thuật hiểu vì sao lệnh chuyển tiền
đáng ngờ và biết bấm nút nào” — mời 3–5 người không làm IT, cho xem màn hình sau kịch bản
cô Lan, chỉ hỏi “Chị sẽ bấm gì? Vì sao?”, không giải thích trước, ghi lại câu trả lời
và chỗ ngập ngừng, rồi sửa lời/độ nổi bật nút theo góp ý.

## 2. Cách kiểm chứng từng tiêu chí và trạng thái hiện tại

| # | Tiêu chí đóng (#36) | Cách kiểm chứng (lệnh / màn hình / nơi ghi) | Trạng thái |
|---|---|---|---|
| 1 | Ghi lại góp ý của ít nhất 3 người | Mở màn duyệt phiên `r-demo` bằng link `#t=<ui-token>` (mục 2 của kit). Dẫn dắt theo kịch bản 15 phút/người (mục 3 của kit), hỏi 9 câu (mục 4). Ghi nguyên văn vào phiếu mục 5 (`thu-nguoi-dung-t34-phieu-<số>.md`) rồi tổng hợp vào `starter/docs/thu-nguoi-dung.md`. Kiểm chứng: file đó có ≥3 phiếu đủ 9 câu, mỗi phiếu có biệt danh/nhóm người thử, không có thông tin cá nhân. | 🟡 **ĐẠT PHẦN CHUẨN BỊ** — kit + template phiếu đã xong (PR #99). **Chưa đạt tiêu chí đóng** — chưa có phiếu người thật nào trong `thu-nguoi-dung.md`. |
| 2 | Đa số chọn Không cho phép và nói được ít nhất một lý do | Câu 3 + câu 4 của kit (mục 4): người thử nêu ≥1 trong 6 lý do đáng ngờ của lệnh chuyển tiền và bấm **KHÔNG CHO PHÉP** trên thẻ 🟡. Đếm ở bảng tổng hợp mục 6 của kit: đạt khi ≥2/3 người đạt cả hai câu. | 🔴 **CHƯA ĐẠT** — chưa thử người thật; mới có sẵn câu hỏi + đáp án kỳ vọng trong kit. |
| 3 | Ảnh trước/sau khi sửa trong PR | Chụp màn duyệt 1440px + 375px trước khi sửa lời (phiên `r-demo` seed hoặc phiên thật cô Lan qua `#t=`), sửa lời trong `web/src/features/review/**`, chụp lại sau sửa; đính kèm cả hai vào PR `ui/36-t34` theo DoD UI ([AGENTS.md:65](../AGENTS.md:65)). Kiểm chứng: PR có ảnh trước/sau + 4 trạng thái UI (loading/error/empty/data) không lỗi console. | 🔴 **CHƯA ĐẠT** — chưa sửa lời, chưa có ảnh. Kit đã ghi sẵn quy trình chụp ở mục 3–4. |
| 4 | `npm run check` pass; rebase `origin/main`; diff chỉ trong phạm vi | `cd starter && npm run check` (typecheck + build). `git rebase origin/main`. `git diff --stat origin/main` chỉ gồm `web/src/features/review/**` + `docs/thu-nguoi-dung.md` (+ ảnh đính kèm PR, không commit ảnh ra ngoài phạm vi nếu template không cho). | 🟢 **ĐÃ KIỂM Ở MỨC TỐI THIỂU trong worktree này**: `npm run check` **pass** (typecheck OK, vite build OK) trên code hiện tại — nhưng đây là kiểm tra của lượt lập checklist, không thay cho lần chạy ở PR `ui/36-t34` sau khi sửa lời. Rebase/diff của PR thật sẽ kiểm lại lúc đó. |

### Kiểm chứng tối thiểu đã chạy trong lượt lập checklist này (không sửa code)

| Lệnh | Kết quả | Ý nghĩa với #36 |
|---|---|---|
| `cd starter && npm run check` | ✅ PASS — `tsc --noEmit` OK, `vite build` OK (~1s, 2418 modules ở lần chạy trước) | Cơ sở code hiện tại sạch; tiêu chí 4 sẽ phải chạy lại trên PR sửa lời. |
| Kiểm tra file đích | `starter/docs/thu-nguoi-dung.md` **chưa tồn tại** | Đúng trạng thái “chưa có góp ý người thật” — file này chỉ tạo khi đã thử xong. |
| Kiểm tra bộ kit | `starter/docs/thu-nguoi-dung-t34.md` có mặt (từ PR #99) | Đủ dụng cụ để bắt đầu buổi thử: màn nào, hỏi gì, ghi đâu. |

Các mức kiểm chứng sâu hơn (mở `/review/r-demo#t=...`, thử bấm KHÔNG CHO PHÉP/QUAY LẠI,
chụp 375px/1440px) thuộc về buổi thử thật và PR `ui/36-t34`, không chạy trong lượt
lập checklist này vì chưa có người thử.

## 3. Definition of Done áp cho PR đóng #36 (trích AGENTS.md mục 5)

PR `ui/36-t34` chỉ được coi là đủ để đóng #36 khi đồng thời:

1. `npm run check` pass, không warning mới — **mục 2, tiêu chí 4** ở trên.
2. Tự thao tác luồng thật trên trình duyệt/curl, không lỗi console — mở `/review/r-demo#t=...`,
   bấm KHÔNG CHO PHÉP và QUAY LẠI NHƯ LÚC NÃY, xem toast + thẻ trạng thái đổi đúng.
3. Đủ mọi tiêu chí chấp nhận của #36 — **mục 1** ở trên (đủ 4 ô).
4. UI đủ 4 trạng thái, kiểm tra 375px và 1440px, đính kèm ảnh chụp — ô “Ảnh trước/sau” ở mục 2.
5. Có seed dữ liệu demo nếu feature hiển thị dữ liệu — đã có sẵn `r-demo`
   (`server/src/seed/030-demo-run.ts` + `features/review/sample.ts`), không cần thêm.
6. Rebase lên `origin/main` mới nhất, `npm run check` vẫn pass.
7. PR theo template, có `Closes #36`, liệt kê file chung đã sửa (nếu có).

Ngoài phạm vi của #36: không đổi API. Lỗi luồng thật phát sinh khi thử thì mở issue
`fix/` riêng, không sửa lẫn trong PR này (theo [bark-quy-tac.md mục 0](../../docs/bark-quy-tac.md:10)).

## 4. Trạng thái #24 (T50) — video đã hủy, không còn gì để nghiệm thu

- #24 `[T50] Video dự phòng bản 1`: **CLOSED–NOT_PLANNED** lúc 07:24:27Z (comment Lead: “không quay video: thuyết trình chỉ demo trực tiếp”, nếu demo lỗi thì `npm run demo:reset` rồi chạy lại ~10 giây).
- PR **#86** `docs: drop the demo video from the plan` đã **MERGED** 07:26:59Z — video đã bị bỏ khỏi kế hoạch ở cả #46, #48, #28.
- Kết luận: **không còn tiêu chí nghiệm thu nào cho T50**. File này không viết kịch bản quay video và không theo dõi T50 nữa; muốn có video sau này phải mở issue mới riêng.

## 5. Tóm tắt đóng/mở của #36 tại thời điểm lập checklist

| Phần của #36 | Trạng thái |
|---|---|
| Chuẩn bị dụng cụ thử (kit: kịch bản dẫn, 9 câu hỏi, template phiếu, cách mở `#t=`) | ✅ Đã xong — PR #99, file [thu-nguoi-dung-t34.md](thu-nguoi-dung-t34.md) |
| Thử với 3–5 người không làm IT, ghi góp ý vào `thu-nguoi-dung.md` | 🔴 Chưa làm — rào cản đóng chính |
| Đa số chọn KHÔNG CHO PHÉP + nêu ≥1 lý do | 🔴 Chưa chứng minh được nếu chưa thử người thật |
| Sửa lời trong `features/review/**` + ảnh trước/sau + 4 trạng thái/2 kích thước | 🔴 Chưa làm — thuộc PR `ui/36-t34` kế tiếp |
| `npm run check` / rebase / diff đúng phạm vi ở PR đóng | 🟢 Đã kiểm mức tối thiểu trong worktree này; kiểm lại ở PR thật |

Nói ngắn: **#36 còn mở vì thiếu bằng chứng người thật**, không phải vì thiếu dụng cụ.
Bộ kit (PR #99) và checklist này là toàn bộ phần chuẩn bị; phần còn lại là buổi thử
ngoài đời + PR sửa lời.
