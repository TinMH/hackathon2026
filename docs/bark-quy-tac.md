# Bark: quy tắc chung cho người và agent

**Mọi người và mọi AI agent làm Bark đều theo file này.** Agent đọc file này trước khi đụng vào bất kỳ issue nào. File này bổ sung cho `starter/AGENTS.md`; chỗ nào hai file khác nhau thì theo file này.

- Kế hoạch và mốc: [bark-ke-hoach-22h.md](bark-ke-hoach-22h.md)
- Danh sách task và hợp đồng API: [bark-tasks.md](bark-tasks.md)
- Bảng issue trên GitHub: [bark-issues.md](bark-issues.md)
- Kiến trúc: [bark-kien-truc.md](bark-kien-truc.md)

## 0. Mười một luật không bao giờ phá

1. **Một issue = một nhánh = một PR = một agent = một worktree.** Không làm việc ngoài issue.
2. **Không commit, không push thẳng vào `main`.** Chỉ Lead (vai A) merge, bằng squash.
3. **Chỉ sửa file trong mục "Phạm vi file" của issue.** File dùng chung (`docs/API.md`, `shared/**`, `package.json` gốc) chỉ issue T00 hoặc issue nhãn `contract-change` được sửa.
4. **Không bao giờ bỏ `--network none`, không mount `/var/run/docker.sock`** vào container agent, kể cả để "gỡ lỗi nhanh".
5. **Không chạy `docker volume prune`, `docker system prune`, `docker rm` lên thứ không mang tiền tố của mình.** Máy dùng chung, xóa nhầm là mất việc của người khác.
6. **Không dùng tài khoản, khóa hay tiền thật.** Chỉ dùng mock. Khóa nằm trong `.bark/` (đã gitignore), không bao giờ commit.
7. **Không sửa `.env`.** Chỉ sửa `.env.example` khi issue cho phép.
8. **Bị chặn quá 20 phút** thì giả theo hợp đồng và đi tiếp, gắn nhãn `blocked`, báo Lead.
9. **Chạy quá 1,5 lần ước lượng** thì dừng, comment vào issue, báo Lead.
10. **Sau mốc CP4 (giờ 16)** chỉ được mở nhánh `fix/` cho issue nhãn `demo-blocker`.
11. **Message commit và tiêu đề PR viết bằng tiếng Anh** (mục 4, mục 6). Issue, mô tả PR, comment, giao diện vẫn viết tiếng Việt.

## 1. Thư mục ứng dụng

- Ứng dụng nằm trong `starter/` của repo này. Mọi đường dẫn trong issue **tính từ `starter/`**, ví dụ `server/src/routes/runs.ts` nghĩa là `starter/server/src/routes/runs.ts`.
- Lệnh `npm` chạy trong `starter/`.

## 2. Nhận việc

**Chọn issue theo thứ tự:**
1. Issue thuộc làn của mình (bảng ở [bark-issues.md](bark-issues.md) mục 0). Người dùng model thường chỉ nhận issue nhãn `model:thuong`.
2. Trong làn: đợt nhỏ hơn trước, nhãn `critical-path` trước, rồi số "Thứ tự ưu tiên" nhỏ hơn trước.
3. **P0 luôn trước P1.** Không ai làm P1 khi còn P0 của mình chưa xong, trừ khi Lead cho phép.

**Trước khi bắt đầu:**
- Issue không có nhãn `in-progress`.
- Các issue ở mục "Cần" đã merge. Nếu chưa, issue phải có dòng "Giả bằng" để làm tiếp được.

**Nhận issue:**
```powershell
gh issue edit <số> --add-label in-progress
gh issue comment <số> --body "Nhận: <tên người>, làn <A1|A2|B1|...>, nhánh feat/<số>-<slug>"
```

## 3. Worktree, cổng, tiền tố Docker

Mỗi agent làm trong một worktree riêng, tạo từ `origin/main` mới nhất:

```powershell
git fetch origin
git worktree add ../wt-<số> -b feat/<số>-<slug> origin/main
cd ../wt-<số>/starter
npm install
```

Mỗi làn có cổng và tiền tố riêng. Ghi vào `.env` của worktree (file này không commit):

| Làn | `PORT` (Control) | `WEB_PORT` | `BARK_PREFIX` (tên volume, container) |
|---|---|---|---|
| A1 / A2 | 3011 / 3012 | 5181 / 5182 | `a1` / `a2` |
| B1 / B2 | 3021 / 3022 | 5191 / 5192 | `b1` / `b2` |
| C1 / C2 / C3 | 3031 / 3032 / 3033 | 5201 / 5202 / 5203 | `c1` / `c2` / `c3` |
| D1 / D2 / D3 | 3041 / 3042 / 3043 | 5211 / 5212 / 5213 | `d1` / `d2` / `d3` |
| **Máy demo** (bản chính) | **3001** | **5173** | `bark` |

**Mock dùng chung:**
- Chỉ **một** bản mock chạy cho cả máy, ở cổng 4001–4004, do làn D1 chạy bằng `npm run mocks`.
- Trong worktree, chạy `npm run dev:app` (Control và giao diện), **không** chạy `npm run dev` vì lệnh đó mở cả mock và sẽ trùng cổng.

**Xong việc thì dọn:**
```powershell
git worktree remove ../wt-<số>
docker volume ls -q --filter name=<BARK_PREFIX>- | ForEach-Object { docker volume rm $_ }
```

## 4. Nhánh và commit

- **Tên nhánh:** `<type>/<số issue>-<slug>`, ví dụ `feat/23-egress-outbox`. Type là một trong `feat`, `fix`, `ui`, `chore`, `docs`.
- **Message commit viết bằng tiếng Anh**, dạng `<type>(#<số>): <mô tả>`.
  - Phần mô tả ở thể mệnh lệnh, chữ thường, không dấu chấm cuối, tối đa 72 ký tự. Ví dụ: `feat(#23): hold bank transfers in the outbox`, `fix(#41): start socat before the self-test`.
  - Nếu cần giải thích thêm thì để một dòng trống rồi viết thân commit, cũng bằng tiếng Anh.
  - Commit có AI viết thì thêm dòng `Co-Authored-By:` ở cuối.
  - Không viết commit tiếng Việt, kể cả commit nhỏ.
- **Commit nhỏ**, khoảng 30–45 phút một lần. Push nhánh của mình thường xuyên để không mất việc.
- **Force-push:** chỉ trên nhánh của mình, và chỉ bằng `git push --force-with-lease`. Không bao giờ force-push `main`.
- **Không commit:** `.env`, `.bark/`, `node_modules/`, file log, file lớn hơn 1 MB (trừ dữ liệu demo đã ghi trong issue).

## 5. Trước khi mở PR

Agent tự chạy đủ các bước sau:

1. `git fetch origin && git rebase origin/main`. Nếu có xung đột, sửa phần của mình; không sửa phần của người khác.
2. `npm run check` pass, không có cảnh báo mới.
3. Làm đúng mục "Cách tự kiểm" của issue và dán kết quả vào PR (lệnh, kết quả, ảnh chụp nếu là giao diện).
4. Mọi ô "Tiêu chí chấp nhận" đều đã đánh dấu.
5. `git diff --stat origin/main` chỉ có file nằm trong "Phạm vi file".

## 6. PR

- **Tiêu đề viết bằng tiếng Anh:** `[#<số>][T<mã>] <type>: <mô tả>`, ví dụ `[#23][T23] feat: outbox and policy.json classification`. Lead squash-merge nên tiêu đề PR sẽ thành message commit trên `main`; vì vậy nó phải theo đúng luật commit ở mục 4.
- Mô tả PR được viết tiếng Việt.
- **Mô tả** theo `starter/.github/pull_request_template.md`, có thêm:
  - `Closes #<số>`;
  - cách đã tự kiểm;
  - phần nào đang "giả bằng", vì issue nào chưa merge;
  - mục **Phát sinh**: việc thấy cần làm nhưng ngoài phạm vi (Lead sẽ tạo issue mới; agent không tự làm).
- Được mở PR nháp (draft) sớm để Lead theo dõi.

## 7. Merge (chỉ Lead)

- **Thứ tự merge:** issue nhãn `critical-path` trước, rồi tới đợt nhỏ hơn, rồi tới thứ tự ưu tiên nhỏ hơn.
- **Nhịp merge:**
  - merge theo lô vào phút :00 và :30 mỗi giờ;
  - issue `critical-path` được merge ngay khi sẵn sàng.
- **Trước khi merge**, Lead kiểm ba thứ:
  - CI hoặc `npm run check` đã pass;
  - PR chỉ đụng file trong phạm vi;
  - có phần tự kiểm.
- **Sau mỗi lô:** Lead báo "đã merge lô hh:mm" trong nhóm chat. Mọi agent đang làm thì `git fetch && git rebase origin/main`.
- **Gỡ nhãn:** sau khi merge, gỡ `in-progress`; issue tự đóng nhờ `Closes #`.

## 8. Đổi hợp đồng

- Hợp đồng (`docs/API.md`, `shared/src/contract.ts`) bị khóa sau T00.
- **Muốn đổi:**
  1. Mở issue mới nhãn `contract-change`, ghi rõ đổi gì và vì sao.
  2. Lead duyệt.
  3. Một người làm, merge ngay.
  4. Lead báo cả đội rebase.
- **Không bao giờ** đổi hợp đồng ngầm bên trong một PR khác.

## 9. Mốc kiểm (checkpoint)

Mỗi mốc là một **milestone** trên GitHub và có một **issue kiểm mốc** (nhãn `checkpoint`) do Lead đánh dấu.
- Tới giờ của mốc, Lead chạy đúng danh sách kiểm trong issue đó, trên `main` mới nhất, ở máy demo.
- Lỗi thì làm theo kế hoạch mục 8 (đường lùi).

| Mốc | Giờ | Milestone gồm | Đạt khi | Không đạt thì |
|---|---|---|---|---|
| **CP0** | 1 | T00, T01 | Hợp đồng đã merge; phép thử Docker đã ghi kết quả | Lead chọn đường lùi cho Docker ngay |
| **CP1** | 5 | Đợt 1 | Từng phần chạy riêng: container không mạng, Egress chặn đích lạ, API trả `401` khi thiếu token, màn hình duyệt hiện dữ liệu mẫu | Lead chuyển việc giữa các làn |
| **CP2** | 10 | Đợt 2 + I1 | **Kịch bản cô Lan chạy trọn** | Bỏ toàn bộ P1, cả đội dồn vào P0 |
| **CP3** | 14 | Đợt 3 | Đóng băng tính năng; demo dev chạy hoặc đã quyết định bỏ | Không nhận P1b; phần dev chỉ nói trong slide |
| **CP4** | 16 | P1b, P2 (nếu có) | Đóng băng code; cả hai kịch bản chạy 3 lần liên tiếp | Chỉ sửa lỗi nhãn `demo-blocker` |
| **CP5** | 21 | Slide, README, tập pitch | Sẵn sàng nộp | Đi theo slide ảnh chụp, demo trực tiếp phần chắc chạy |

**Luật đóng băng:**
- **Sau CP3:** không mở issue tính năng mới.
- **Sau CP4:** chỉ nhánh `fix/` cho issue nhãn `demo-blocker`. Mỗi PR sửa lỗi phải ghi rõ "lỗi làm hỏng bước nào của demo".

## 10. Nhãn

| Nhãn | Nghĩa |
|---|---|
| `P0-must` · `P1-should` · `P2-could` | Mức ưu tiên. `P1-should` là P1a. `P2-could` gồm P1b và P2: chỉ làm khi dư giờ |
| `critical-path` | Nằm trên đường găng; trễ là trễ CP2 |
| `wave:0` … `wave:4` | Đợt |
| `role:A` … `role:D` | Vai chịu trách nhiệm |
| `area:sandbox` · `area:egress` · `area:be` · `area:fe` · `area:mocks` · `area:ai` · `area:pitch` · `area:infra` | Mảng việc |
| `checkpoint` | Issue kiểm mốc |
| `in-progress` · `blocked` · `demo-blocker` · `contract-change` | Trạng thái |

## 11. Riêng cho AI agent

- **Đọc theo thứ tự:** file này → issue được giao → phần hợp đồng trong [bark-tasks.md](bark-tasks.md) mục 3 → file code liên quan. Không đọc lan man cả repo.
- **Làm đúng phạm vi.** Thấy lỗi ở file ngoài phạm vi thì ghi vào mục "Phát sinh", không sửa.
- **Không tự ý thêm thư viện.** Cần thư viện mới thì ghi lý do trong PR. Lead quyết định, vì `package.json` là file dùng chung.
- **Không tắt lớp an toàn để test cho nhanh.** Không bỏ `--network none`, không bỏ token, không chạy agent ngoài container.
- **Không đoán khi không chắc.** Hỏi người điều khiển, hoặc comment vào issue.
- Gọi dịch vụ ngoài phải có timeout và đường dự phòng (`starter/AGENTS.md` mục 3).
- Giao diện viết tiếng Việt có dấu và đủ 4 trạng thái: đang tải, lỗi, trống, có dữ liệu.

## 12. Chia việc theo sức của model

Đội có:
- **A, B: model mạnh nhưng ít quota.** Chỉ giữ **core nặng**: việc trên đường găng và việc mà sai một chỗ là lọt ra ngoài không ai thấy.
- **C, D: model thường nhưng nhiều quota.** Nhận mọi việc còn lại, chạy **3 làn mỗi người** (C1–C3, D1–D3).

Mỗi issue có nhãn `model:manh` hoặc `model:thuong`. Việc của C, D có đụng lớp an ninh thì có thêm nhãn `review:manh`.

**Core nặng của A, B** (không giao cho model thường):
- B: hợp đồng (T00), lõi Egress (T20), outbox và policy (T23), khóa giả và bẫy (T24), gửi lại khi duyệt (T24b); sau CP2 là TLS (T25), luật GitHub (T26).
- A: lệnh `docker run` cố định (T40), bản sao và quay lại (T42), `bark run` đầy đủ (T44); sau CP2 là vùng cấm (T47).
- P1b (T27, T28, T29, T48, T49): chỉ A, B, và chỉ khi còn quota.

**Luật đi kèm:**
1. **File core chỉ A, B sửa:** `shared/**`, `egress/src/proxy.ts`, `hosts.ts`, `policy.ts`, `outbox.ts`, `secrets.ts`, `replay.ts`, `tls.ts`, `cli/src/docker.ts`, `volume.ts`, `run.ts`, `guard.ts`. Model thường thấy lỗi ở đó thì ghi vào mục "Phát sinh" của PR, không tự sửa.
2. **Issue `review:manh`** (T01, T22, T30, T32, T41, T43, T45, T46): model thường viết, người ghi trong dòng "Review" của issue duyệt PR trước khi merge. Mở PR nháp sớm để A, B xem dần, đỡ tốn quota hơn sửa lại từ đầu.
3. **Tiết kiệm quota model mạnh:**
   - A, B không dùng model mạnh để đọc lan man, viết slide, sửa giao diện hay làm dữ liệu demo.
   - Khi duyệt PR của C, D, chỉ xem diff và kết quả tự kiểm; chỉ ra chỗ sai để agent của C, D tự sửa, không viết lại giùm.
   - Gỡ lỗi dài (Docker, mạng) thì để model thường chạy lệnh và thu log trước, model mạnh chỉ đọc log và quyết định.
4. **Model thường bị kẹt quá 20 phút:** hỏi A hoặc B **một câu cụ thể**, kèm lỗi và lệnh đã chạy. Không giao lại cả issue.
5. **A, B hết quota giữa chừng:** báo ngay. Lead chuyển việc core còn lại cho người còn quota trong hai người A, B; nếu cả hai hết thì cắt theo kế hoạch mục 8, không giao core cho model thường.
6. **Đổi người giữa các vai** thì đổi nhãn `role:` trên issue; nhãn `model:` giữ nguyên vì nó nói về độ khó của việc.
