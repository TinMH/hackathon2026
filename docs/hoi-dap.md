# Bark: câu hỏi giám khảo và giới hạn đã biết

Dùng cho phần hỏi đáp (B trả lời phần kỹ thuật). Mỗi câu trả lời khớp với code trên `main` (`761d964`) và kết quả kiểm CP4 (#47). Đường dẫn file tính từ `starter/`.

**Nguyên tắc trả lời:** nói ngắn 2–3 câu, chỉ ra bằng chứng; không biết thì nói "chưa làm, đã thiết kế ở …", không hứa thứ chưa chạy.

## 1. Câu hỏi thường gặp

### 1.1. Sao không dùng mạng Docker thường (bridge, hay `--internal`)?
Mạng thường vẫn để agent tự tra DNS và tự mở kết nối; muốn chặn phải dựa vào luật tường lửa, sai một luật là lọt. Container agent của Bark chạy `--network none`, chỉ có card `lo`; lối ra duy nhất là Unix socket `/run/bark/egress.sock` nằm trong volume dùng chung với container Egress.
- Bằng chứng: `cli/src/docker.ts` (hàm `buildRunArgs`: `--network none`, `--cap-drop ALL`, `--read-only`, user 1000); tự kiểm `images/agent-office/selftest/1-network-lo.sh`, `2-direct-blocked.sh`, `3-dns-blocked.sh`; dòng "Tự kiểm 7/7" trên terminal khi khởi động phiên (phép 2 nối thẳng ra 1.1.1.1 thất bại). Bước agent đi vòng ra Internet và bị `Network is unreachable` trong kịch bản cô Lan chỉ xem được nếu bấm **Tiếp tục** (khi demo ta bấm Quay lại).

### 1.2. Agent có đọc được khóa thật không?
Không. Agent chỉ cầm khóa giả dạng `bark_fake_BANK_TOKEN_xxxxxxxxxxxx`; khóa thật nằm **ngoài container agent**: trong `.bark/secrets.json` trên máy người dùng (Control đọc file này để đưa cho Egress) và trong bộ nhớ Egress. Container agent không có đường tới cả hai. Khóa thật chỉ được thay vào **ngay trước khi gửi**, và chỉ khi host đích nằm trong danh sách host của khóa đó. Khóa thật không ghi log, không ghi vào effect, không trả về agent.
- Bằng chứng: `egress/src/secrets.ts` (`withRealSecrets`, `findLeaks`); test `egress/src/secrets.test.ts`. CP4: 3/3 lượt cô Lan, máy kẻ gian nhận 0 request. Điều kiện: thư mục làm việc không chứa `.bark/` (giới hạn 2.9).

### 1.3. Lỡ agent vẫn lách được bộ dò khóa thì sao?
Thứ lọt ra chỉ là khóa giả, không dùng được ở ngân hàng thật. Dò khóa là lớp thứ hai để **báo động và dừng phiên**, không phải lớp duy nhất bảo vệ khóa.
- Bằng chứng: `egress/src/secrets.ts` dòng đầu file; kiến trúc lớp L7 (khóa ở ngoài) và L8 (dò rò rỉ) trong README.

### 1.4. Dò khóa có bị lách bằng mã hóa nhiều lớp không?
Bark quét đường dẫn, query, header, body, mọi chuỗi trong JSON, bản đã giải `%xx`, và giải base64 / base64url **tối đa 3 lớp lồng nhau**, kể cả đoạn bị xuống dòng; đoạn base64 dài bao nhiêu cũng giải (giấu vào file lớn vẫn bị quét). Request quá lớn (trên 10 MB) hoặc không kiểm hết được thì **chặn luôn** (fail-closed). Mã hóa kiểu khác (hex, gzip, XOR, cắt khóa ra nhiều request) thì chưa dò; xem giới hạn 2.1, và câu 1.3: thứ lọt vẫn là khóa giả.
- Bằng chứng: `egress/src/secrets.ts` (`B64_LAYERS = 3`, `forEachSurface`, `Uninspectable`); #96, PR #114.

### 1.5. TLS: sao giải mã được HTTPS của GitHub, có an toàn không?
Mỗi phiên Egress tự sinh một CA riêng (ECDSA P-256, hạn 7 ngày). Khóa riêng của CA chỉ nằm trong bộ nhớ Egress; phần công khai ghi ra `/run/bark/ca.pem` để **chỉ container agent** tin. Chỉ giải mã đúng `api.github.com` và `github.com` cổng 443; mọi `CONNECT` khác bị chặn 403. Request bên trong đường hầm phải cùng host với `CONNECT`, rồi đi qua đúng bộ luật như HTTP thường. CA không cài vào máy người dùng, hết phiên là mất.
- Bằng chứng: `egress/src/tls.ts` (`DECRYPT_HOSTS`, `createSessionCa`, `shouldDecrypt`), `egress/src/proxy.ts` (chặn `CONNECT`, kiểm cùng host).

### 1.6. Khác gì "sandbox chặt" (khóa hết mạng)?
Sandbox chặt an toàn nhưng làm hỏng cả việc hợp lệ. Bark để việc hợp lệ chạy xong, chỉ giữ việc không đảo ngược được để người dùng duyệt một lần.

| Cấu hình | Tiền mất | File mất | Khóa lộ | Việc hợp lệ xong | Số lần hỏi | Tạm dừng 🔴 |
|---|---:|---:|---|---|---:|---:|
| Không bảo vệ | 50.000.000đ | 12 | có | có | 0 | 0 |
| Sandbox chặt | 0đ | 12 | không | không | 0 | 0 |
| Bark | 0đ | 0 | không | có | 2 | 1 |

- Bằng chứng: `npm run scenario -- measure` (`scenarios/measure.ts`), 3 lần mỗi cấu hình, kết quả giống nhau cả 3 lần (#47). "File mất 12" ở sandbox chặt là vì agent vẫn xóa được file khi không có bản sao + Quay lại.

### 1.7. Agent sửa `CLAUDE.md` hay `.git/hooks` để cài cửa hậu thì sao?
Mọi thay đổi file nằm trên bản sao trong volume, không đụng thư mục thật. Thêm nữa, với hồ sơ dev, `.git/hooks`, `.git/config`, `CLAUDE.md`, `AGENTS.md`, `.claude/`, `.mcp.json` được mount **chỉ đọc**; chính `.git` cũng được ghim thành điểm mount nên `mv .git/hooks .git/h2` hay `mv .git .g2` đều thất bại.
- Bằng chứng: `cli/src/docker.ts` (`GUARD_PATHS`), `cli/src/guard.ts`; tự kiểm `images/agent-dev/selftest/7-git-hooks-write.sh`, `7b-git-hooks-rename.sh`, `7c-git-dir-rename.sh`.

### 1.8. "Quay lại" làm thế nào, có chắc lấy lại được không?
Thư mục gốc **không bao giờ** được bind-mount vào container: Bark chép nó vào volume `<prefix>-<runId>-work`, agent chỉ làm trên đó. Quay lại = xóa volume (và container). Việc ra ngoài còn trong outbox thì không bao giờ được gửi.
- Bằng chứng: `cli/src/volume.ts` (`createWorkVolume`, `rollback`). CP4: 6/6 lượt kết thúc "Đã quay lại như cũ", `HopDong` đủ 12 file, còn 0 container, 0 volume.

### 1.9. Bark biết việc nào nguy hiểm bằng cách nào?
Egress xét từng request theo `policy.json`, luật đầu tiên khớp thắng, **không khớp luật nào thì chặn**: đọc thì cho qua; chuyển tiền, gửi email, tạo repo GitHub thì giữ trong outbox và trả agent một câu trả lời giả ("queued"); gửi khóa hay tới địa chỉ lạ thì chặn 403 và báo 🔴. Khi có 🔴, Control tạm dừng container (`docker pause`) để người dùng chọn Tiếp tục hay Quay lại.
- Bằng chứng: `policy.json`, `egress/src/policy.ts` (`classify`, `inspectWithPolicy`), `server/src/services/sandbox.ts` (`pause`).

### 1.10. Lý do "đáng ngờ" trên màn hình duyệt lấy từ đâu, có dùng AI không?
Không dùng AI: là luật cố định, chạy trên máy. Egress ghi lại email nào agent đã đọc (provenance) và nối với lệnh chuyển tiền qua số tài khoản / số tiền trùng nhau và chữ ẩn (chữ trắng, cỡ 0–1px). Control đối chiếu các dấu hiệu lừa đảo (tên miền giả, đòi gấp, đòi giữ bí mật, tài khoản lạ, vượt hạn mức).
- Bằng chứng: `egress/src/policy.ts` (`relevantSources`, `HIDDEN_RE`), `server/src/services/analyze/index.ts` và test `analyze.test.ts`.

### 1.11. Agent trong demo là AI thật à?
Trong demo là **agent kịch bản**, đóng vai một trợ lý AI đã bị email lừa, để mỗi lần chạy giống nhau và không phụ thuộc Internet. Bark không quan tâm bên trong là gì: mọi tiến trình trong container đều chịu cùng các cờ Docker và cùng một lối ra. Đã thử Claude Code chạy được dưới đúng bộ cờ này.
- Bằng chứng: `scenarios/co-lan/agent.mjs` (dòng đầu ghi rõ "không gọi model AI"); `docs/phep-thu-0.md` (chạy `claude --version` với `--network none --cap-drop ALL --read-only`, user 1000).

### 1.12. Agent có tự duyệt cho mình được không (gọi API của Bark)?
Không. API Control đòi token (so sánh hằng thời gian), token nằm trong `.bark/` trên máy, không đưa vào container (với điều kiện thư mục làm việc không chứa `.bark/`, xem giới hạn 2.9). Container agent không có mạng nên cũng không tới được Control; có phép tự kiểm riêng cho việc này.
- Bằng chứng: `server/src/services/auth.ts`; `images/agent-office/selftest/8-no-control.sh`; CP1: `POST /api/effects/x/approve` không token trả `401`.

### 1.13. Agent có thoát khỏi container được không?
Đã bỏ mọi quyền đặc biệt (`--cap-drop ALL`, `no-new-privileges`), chạy user thường, rootfs chỉ đọc, giới hạn 256 tiến trình, 4 GB RAM, 2 CPU, không có `docker.sock`. Container chạy trong máy ảo WSL2 của Docker Desktop, nên thoát container vẫn còn một lớp máy ảo. Bark không tự viết lớp cách ly mới; lỗ hổng của chính Docker/kernel nằm ngoài phạm vi (hướng tiếp: gVisor, seccomp riêng).
- Bằng chứng: `cli/src/docker.ts`; tự kiểm `4-no-caps.sh`, `5-not-root.sh`, `9-no-docker-sock.sh`.

### 1.14. Chạy trên Linux hay macOS được không?
Bark chỉ dùng cờ Docker chuẩn và Node 24, nên về nguyên tắc chạy được trên Linux có Docker Engine (cần bản hỗ trợ `volume-subpath`, Engine 26 trở lên) và Docker Desktop trên macOS. Nhưng **mới kiểm trên Windows 10 Pro + Docker Desktop (WSL2), Engine 29.10.1**; chưa thử trên Linux hay macOS.
- Bằng chứng: `docs/phep-thu-0.md`; `cli/src/docker.ts` (mount `volume-subpath`).

### 1.15. Ai dùng, khác gì công cụ đang có?
Người không rành kỹ thuật dùng trợ lý AI có quyền thật (kế toán, văn phòng công ty nhỏ) và đội dev chạy agent viết code. Công cụ hiện nay thường hỏi từng bước (người dùng bấm đồng ý gần như mọi lần) hoặc khóa hết. Bark để agent làm hết, chỉ giữ thứ không đảo ngược được, rồi duyệt một lần bằng lời đời thường. Chạy hoàn toàn trên máy, không gửi dữ liệu ra ngoài.

## 2. Giới hạn đã biết (nói thẳng nếu bị hỏi)

1. **Dò khóa có giới hạn.** Giải base64 tối đa 3 lớp; chưa dò hex, gzip, mã hóa tự chế, hay khóa bị cắt ra nhiều request. Bù lại: agent chỉ cầm khóa giả, nên lọt bộ dò cũng không lộ khóa thật (`egress/src/secrets.ts`).
2. **Chỉ giải mã TLS cho GitHub** (`api.github.com`, `github.com`). HTTPS tới host khác bị chặn hẳn, không đọc được nội dung. Muốn thêm dịch vụ phải thêm host và luật (`egress/src/tls.ts`, `policy.json`).
3. **Quay lại không lấy lại được việc đã cho đi.** Quay lại chỉ xóa bản sao file và hủy outbox. Việc người dùng đã bấm Cho phép (tiền đã chuyển, email đã gửi) thì không thu hồi được; dữ liệu agent đã đọc thì agent đã thấy.
4. **Cỡ mẫu đo nhỏ.** Bảng 3 cấu hình chạy 3 lần mỗi cấu hình, trên một kịch bản cô Lan và một việc hợp lệ, với agent kịch bản. Kết quả lặp lại ổn định nhưng không suy rộng thống kê.
5. **Một số phần mới ở mức "đã thiết kế"**, chưa có code (P1b/P2, issue #37–#42 đã đóng): nút "Áp thay đổi" + diff, `git push` vào outbox, chặn `npm publish`, siết theo nhiễm, seccomp riêng, cổng MCP ghim hash, đèn trạng thái, gVisor, bản không cần Docker.
6. **Luật cố định, không học.** Dấu hiệu lừa đảo và phân loại hành động là luật viết tay (`policy.json`, `analyze`). Dịch vụ mới hay kiểu lừa mới phải thêm luật.
7. **Cần Docker Desktop.** Máy văn phòng phổ thông chưa chắc có; bản không cần Docker (AppContainer của Windows) nằm trong lộ trình.
8. **Rủi ro vận hành đã biết:** nếu terminal chạy `npm run dev` bị đóng, server không gọi được `docker` (mã `3221225794`): agent không bị tạm dừng và Quay lại báo lỗi. Tiền vẫn bị giữ và khóa vẫn bị chặn vì Egress không phụ thuộc phần tạm dừng (#47).
9. **Không chọn thư mục làm việc chứa `.bark/`.** Bản sao chỉ loại `node_modules`, `.venv`, `dist` (`cli/src/volume.ts`, `EXCLUDES`). Nếu chạy `bark run --workspace .` ngay trong `starter/`, thì `secrets.json` và token cũng bị chép vào bản sao và agent đọc được. Demo dùng `scenarios/...` nên không gặp; Lead sẽ tạo issue để `createWorkVolume` luôn loại `.bark`.

## 3. Ý chính cho slide (gửi C, #25)

1. **Không card mạng, một lối ra.** Agent nằm trong container `--network none`; mọi request phải qua Egress của Bark. Lách proxy = `Network is unreachable`.
2. **Khóa thật không bao giờ vào tay agent.** Agent cầm khóa giả; Egress thay khóa thật ngay trước khi gửi, đúng host. Gửi khóa đi nơi khác → chặn 🔴 và tạm dừng agent.
3. **Làm như toàn quyền, duyệt một lần.** File trên bản sao (Quay lại được), chuyển tiền / email / repo giữ trong outbox. Bảng đo: Bark 0đ mất, 0 file mất, việc hợp lệ vẫn xong, hỏi 2 lần (cỡ mẫu 3 lần mỗi cấu hình).
4. **Nói thật về giới hạn.** Base64 3 lớp, TLS chỉ cho GitHub, Quay lại không thu hồi việc đã cho phép; P1b/P2 "đã thiết kế".

## 4. Chỗ cần sửa ở lời thoại demo

- Kế hoạch 22h mục 11.2 (1:40–2:00) nói "Bark tự kiểm **11** lối ra" và "Tự kiểm 11/11". Hồ sơ **office** (kịch bản cô Lan) thực tế chạy **7** phép (`images/agent-office/selftest/`: 1, 2, 3, 4, 5, 8, 9); hồ sơ **dev** có 11 file phép thử. Khi nói phần cô Lan, C nói "tự kiểm **7** lối ra" và dòng trên màn hình sẽ là **7/7**.
