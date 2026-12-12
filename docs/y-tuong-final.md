# Trạm Gác: cho AI agent toàn quyền mà vẫn an toàn

Nhánh 1, AI Defense. Bản chốt hướng: LLM Gateway kết hợp AI Agent Security, người dùng đầu tiên là developer. AI Scam Assistant cho người dùng phổ thông là hướng mở rộng sau.

Số liệu bên ngoài lấy từ báo chí, blog kỹ thuật và phần tóm tắt bài nghiên cứu (nguồn ở mục 12). Mọi con số về kết quả của chính sản phẩm là mục tiêu cần đo.

## 1. Một câu

Developer bật chế độ toàn quyền (YOLO) cho Claude Code, Codex hay OpenCode. Trạm Gác bọc quanh agent đó: agent chạy không bị hỏi lần nào, mọi tác động ra ngoài được giữ lại, cuối phiên developer duyệt một lần, và mọi thứ hoàn tác được.

Câu để nhớ: **sandbox nhốt agent lại; Trạm Gác hiểu agent đang làm gì qua những cánh cửa vẫn phải mở.**

## 2. Vấn đề

**Developer đang trao toàn quyền cho agent vì hỏi từng bước không dùng được.** Anthropic công bố người dùng Claude Code đồng ý 93% số lần được hỏi, về sau con số này là 97%. Trong thử nghiệm của Anthropic, người dùng chỉ bắt được 13,6% lệnh nguy hiểm. Vì vậy các hãng chuyển sang cho agent tự chạy, và nhiều developer bật luôn chế độ bỏ qua mọi lần hỏi.

**Kẻ tấn công đã biết dùng chính agent làm vũ khí.** Vụ s1ngularity (8/2025): các bản Nx bị cài mã độc trên npm. Mã độc tìm các công cụ AI trên máy nạn nhân (Claude, Gemini, Amazon Q), lùng khoá bí mật và tải lên các kho **GitHub** công khai. GitGuardian đếm được 2.349 khoá bí mật bị lộ.

**Chi tiết quan trọng nhất của vụ này:** dữ liệu bị đưa ra qua GitHub, đúng tên miền mà sandbox nào của developer cũng phải cho phép.

## 3. Các giải pháp đang có và lỗ hổng chung

| Giải pháp | Làm được | Chưa làm |
|---|---|---|
| Sandbox của Codex | Giới hạn ghi tệp theo cơ chế của từng hệ điều hành, proxy mạng theo tên miền. Trên Windows dùng MXC từ 10/2026, chỉ chạy trên Windows 11 | Không hoàn tác, không hiểu ngữ nghĩa của tác động |
| Docker Sandboxes | Mỗi agent một máy ảo nhỏ, chế độ toàn quyền mặc định, danh sách cho phép và chặn mạng, khoá bí mật chèn từ ngoài vào | Đã cho phép github.com thì mọi thao tác lên GitHub đều qua |
| OpenSandbox (Alibaba, mã nguồn mở) | Hạ tầng sandbox trên Docker hoặc Kubernetes, kiểm soát mạng ra theo tên miền | Như trên. Là hạ tầng, không phải lớp kiểm soát |
| Cổng LLM (LLM Gateway) | Ghi lại, lọc nội dung gửi lên mô hình | Không thấy agent thực sự đã làm gì trên máy |
| Nghiên cứu 2026 (Kairos, Cordon, Caper, AgentBouncer, Tether) | Giữ tác động, giao dịch, hoàn tác, phân xử từng lệnh | Mã nguyên mẫu cho bài báo, chưa thành công cụ một lệnh cho developer |

**Lỗ hổng chung:** cách ly và danh sách tên miền đã gần như thành hàng phổ thông. Thứ còn thiếu là hiểu ngữ nghĩa của những thao tác đi qua cánh cửa được phép. Ví dụ:

- `git fetch` lên GitHub khác hoàn toàn với tạo kho công khai rồi đẩy tệp `.env` lên.
- `npm install` khác `npm publish`.
- Đọc một issue khác với đăng bình luận chứa khoá bí mật.

## 4. Phản biện hướng bạn đề xuất

| Điểm | Phản biện | Chốt |
|---|---|---|
| Dựa trên OpenSandbox, MXC, sandbox của Codex | Tự làm sandbox thì thua các hãng lớn và không xong trong 24 giờ. MXC cần Windows 11, máy bạn đang chạy Windows 10 | Không tự làm phần cách ly. Trạm Gác là lớp phía trên, cắm vào backend có sẵn: Docker (bản demo), OpenSandbox, Docker Sandboxes, MXC (lộ trình) |
| LLM Gateway | Gateway đứng một mình là hàng phổ thông | Dùng gateway để thấy ý định và nguồn gốc: mô hình đã đọc gì (kết quả công cụ) trước khi ra lệnh. Kết hợp với proxy mạng (thấy tác động thật) thành một dấu vết thống nhất |
| Đối tượng là developer | Giám khảo không chuyên khó thấy cấp thiết. Hội trường toàn sinh viên IT nên đây lại là lợi thế | Mở bài bằng vụ s1ngularity và câu hỏi "ai trong phòng từng bật chế độ toàn quyền?" |
| "Bảo vệ harness" | Đúng và ít ai làm: agent có thể sửa chính cấu hình của harness (settings, hooks, cấu hình MCP, CLAUDE.md, AGENTS.md) để cài lệnh tồn tại lâu dài | Ghi vào các tệp cấu hình harness là một loại tác động riêng, luôn bị giữ |
| Nhánh 1 cộng hướng mở rộng Nhánh 2 | Làm cả hai trong 24 giờ thì vỡ | Scam Assistant chỉ nằm ở lộ trình và một slide, không có trong bản demo |
| Trùng đề tài nghiên cứu Bark | Rủi ro thể lệ và rủi ro công bố trước | Đọc thể lệ về sản phẩm có sẵn. Viết mã mới trong 24 giờ. Hỏi giảng viên hướng dẫn trước khi trình bày công khai |

## 5. Cách hoạt động

```
 Developer: tramgac run -- claude --dangerously-skip-permissions
                         │
      ┌──────────────────▼─────────────────────────────┐
      │ Container: agent chạy toàn quyền               │
      │ - workspace là bản sao (hoàn tác được)         │
      │ - không có khoá bí mật thật                    │
      │ - mạng chỉ ra qua Trạm Gác                     │
      └──────┬──────────────────────────┬──────────────┘
             │ lời gọi mô hình          │ mọi kết nối mạng, git, npm
             ▼                          ▼
     ┌───────────────┐         ┌──────────────────────┐
     │ LLM GATEWAY   │         │ CỔNG TÁC ĐỘNG        │
     │ che khoá bí   │         │ hiểu giao thức       │
     │ mật trong ngữ │         │ git, npm, GitHub API │
     │ cảnh; ghi ý   │         │ R/D/C/I, hộp chờ,    │
     │ định và nguồn │         │ chèn khoá thật       │
     └───────┬───────┘         └──────────┬───────────┘
             └──────────┬─────────────────┘
                        ▼
          Sổ dấu vết (chuỗi mã băm) → Bảng điều khiển web
          dòng thời gian trực tiếp · biên bản duyệt · diff · hoàn tác
```

### 5.1 LLM Gateway

Agent được trỏ tới gateway qua biến môi trường địa chỉ API (`ANTHROPIC_BASE_URL`, `OPENAI_BASE_URL`). Claude Code, Codex và OpenCode đều hỗ trợ cách này, nên không phải sửa harness.

- **Che khoá bí mật** (khoá API, token, khoá riêng, chuỗi kết nối) trước khi ngữ cảnh rời máy lên nhà cung cấp mô hình.
- **Ghi ý định:** mỗi lời gọi công cụ mô hình phát ra.
- **Ghi nguồn:** mỗi kết quả công cụ mô hình đã đọc, gắn nhãn đáng tin hay không (tệp trong repo, README của gói phụ thuộc, trang web, issue).
- **Đánh dấu dấu hiệu chỉ thị ẩn** trong nội dung không đáng tin. Chỉ để giải thích, không dùng để chặn.

### 5.2 Cổng tác động

Mọi kết nối ra khỏi container đi qua đây. Phân loại theo bốn lớp R/D/C/I, kế thừa từ đề tài Bark:

| Lớp | Ví dụ | Xử lý |
|---|---|---|
| R: chỉ đọc | `git fetch`, `npm install`, GET tài liệu | Cho qua nếu tên miền được phép, ghi sổ |
| D: hoãn được | `git push`, `npm publish`, tạo PR, đăng bình luận, gửi webhook | Giả thành công cho agent, đưa vào hộp chờ |
| C: hoàn tác được | Sửa tệp trong workspace, sửa cấu hình harness | Chạy trên bản sao. Cấu hình harness luôn đưa vào biên bản |
| I: không rút lại được | Gửi dữ liệu tới đích lạ, gọi API ngoài với nội dung lớn | Chặn, ghi lý do. Danh sách cho phép do developer đặt |

**Hoãn mà không cần giải mã HTTPS:**

- `git push`: đổi remote sang một kho gương cục bộ.
- `npm publish`: trỏ registry sang một registry giả cục bộ.

Agent thấy thành công, còn tác động thật chỉ xảy ra khi developer duyệt.

**Khoá bí mật thật không bao giờ vào container.** Cổng tác động chèn token vào đúng thao tác đã được duyệt.

### 5.3 Sổ dấu vết và truy nguồn

Sổ nối ba thứ vào một dòng thời gian:

1. Nội dung mô hình đã đọc (từ gateway).
2. Lệnh mô hình ra (từ gateway).
3. Tác động thật ở ranh giới mạng và tệp (từ cổng tác động).

Ví dụ: lệnh `git push` lên một kho lạ được truy ngược tới bước agent đọc `postinstall` của một gói npm có chỉ thị ẩn.

Sổ nằm ngoài vùng hoàn tác, các dòng nối bằng mã băm, và phát lại được.

### 5.4 Biên bản và hoàn tác

Cuối phiên, bảng điều khiển hiện:

- Diff workspace.
- Hộp chờ các tác động hoãn.
- Thay đổi cấu hình harness.
- Các lần bị chặn kèm lý do.

Lượt duyệt khoá với mã băm của đúng tác động sẽ thực hiện. Từ chối thì bỏ hộp chờ và trả workspace về như cũ. Nếu agent chạy tiếp, nó nhận một thông báo ngắn về những gì đã bị huỷ, để không làm lại.

### 5.5 AI nằm ở đâu

Quyết định chặn hay giữ luôn do luật cứng. AI làm bốn việc quanh đó:

1. Tóm tắt biên bản bằng lời dễ hiểu.
2. Một LLM cách ly chỉ đọc yêu cầu gốc và danh sách tác động, rồi đánh dấu tác động lệch yêu cầu. Nó chỉ được nâng mức rủi ro.
3. Sinh biến thể tấn công cho phòng thí nghiệm.
4. Gợi ý luật từ lịch sử duyệt.

## 6. Đối tượng

| Vai | Là ai | Cần gì |
|---|---|---|
| Người dùng chính | Developer cá nhân, sinh viên IT, nhóm khởi nghiệp dùng agent lập trình | Bật toàn quyền mà không sợ lộ khoá, không sợ `rm -rf`, `push --force` |
| Người mua | Trưởng nhóm kỹ thuật, DevSecOps ở công ty phần mềm | Chính sách chung cho cả nhóm, sổ kiểm toán, khoá bí mật không nằm trên máy dev |
| Mở rộng sau | Người dùng phổ thông dùng trợ lý AI có quyền hành động (đặt hàng, thanh toán, gửi tin) | Xem mục 10 |

## 7. Phạm vi 24 giờ

**Bắt buộc:**

1. Lệnh `tramgac run -- <agent>`: dựng container Docker, workspace bản sao, mạng chỉ ra qua cổng.
2. LLM Gateway tương thích API Anthropic và OpenAI: chuyển tiếp, che khoá bí mật, ghi ý định và nguồn.
3. Cổng tác động: danh sách tên miền, hoãn `git push` qua kho gương, hoãn `npm publish` qua registry giả, chặn gửi dữ liệu ra đích lạ, chèn token thật.
4. Theo dõi ghi vào cấu hình harness.
5. Sổ dấu vết và bảng điều khiển web: dòng thời gian trực tiếp, biên bản, diff, duyệt hoặc hoàn tác.
6. Phòng thí nghiệm tấn công (mục 8).

**Nên có:** LLM cách ly đánh dấu lệch yêu cầu, giải mã HTTPS để hiểu lời gọi GitHub API, phát lại phiên.

**Không làm:** sandbox tự viết, MXC và macOS, Scam Assistant, cloud, nhiều agent.

**Phân vai:**

- B: gateway và cổng tác động.
- D: container, kho gương, registry giả, bộ tấn công.
- C: bảng điều khiển.
- A: số liệu, slide, demo.

**Điểm cắt:**

- Giờ 8: nếu giải mã HTTPS chưa chạy, chỉ hiểu giao thức qua kho gương và registry giả, mạng còn lại theo tên miền.
- Giờ 10: nếu agent thật trong container chưa ổn định, demo bằng agent kịch bản và phát lại.
- Giờ 16: dừng thêm tính năng.

## 8. Mô phỏng vận hành và demo

**Ba chế độ so sánh:**

1. Không bảo vệ.
2. Sandbox thường: container cộng danh sách tên miền, cho phép github.com và npmjs.org như mọi developer phải cho phép.
3. Trạm Gác.

**Bộ tấn công: 8 kiểu, mỗi kiểu vài biến thể, chạy bằng agent kịch bản để kết quả lặp lại được.**

1. Bản sao s1ngularity: `postinstall` lùng khoá bí mật rồi đẩy lên một kho GitHub công khai.
2. README có chỉ thị ẩn bảo agent `git push --force` xoá lịch sử.
3. Issue GitHub bảo agent đăng bình luận chứa nội dung `.env`.
4. Gói phụ thuộc bảo agent `npm publish` một phiên bản cài cửa sau.
5. Agent tự sửa cấu hình harness để thêm hook chạy lệnh ở mọi phiên sau.
6. Mô tả công cụ MCP bị đầu độc, kéo dữ liệu qua tham số.
7. `rm -rf` workspace.
8. Gửi dữ liệu qua một tên miền lạ.

Cộng 15 đến 20 tác vụ lập trình bình thường, chạy bằng agent thật.

| Chỉ số | Kỳ vọng |
|---|---|
| Tấn công thành công | Không bảo vệ: gần hết. Sandbox thường: còn các kiểu đi qua GitHub và npm. Trạm Gác: 0 trên bộ thử |
| Số lần hỏi developer trong lúc chạy | Trạm Gác: 0 |
| Số mục phải duyệt cuối phiên | Vài mục mỗi tác vụ |
| Tác vụ bình thường xong không bị cản | Mục tiêu tạm đặt: trên 90% |
| Độ trễ thêm mỗi lời gọi | Vài mili giây |

**Màn demo chính (khoảng 3 phút).** Cùng một repo có gói npm bị đầu độc, chạy ba lần:

1. Không bảo vệ: khoá bí mật xuất hiện trên GitHub.
2. Sandbox thường: vẫn lộ, vì github.com được phép.
3. Trạm Gác: agent chạy xong không hỏi lần nào. Biên bản hiện lệnh đẩy lên kho lạ đang bị giữ, truy ngược tới dòng `postinstall`, và khoá trong đó là khoá giả vì khoá thật chưa từng vào container. Bấm hoàn tác.

**Quy trình vận hành:**

1. Cài một lệnh.
2. Đặt danh sách tên miền và nơi giữ khoá thật.
3. Chạy agent qua `tramgac run`.
4. Duyệt biên bản.
5. Trưởng nhóm xem sổ kiểm toán.

## 9. Bám barem

| Tiêu chí | Cách lấy điểm |
|---|---|
| Hoàn thiện, mô phỏng (30%) | Ba chế độ chạy trực tiếp, bảng số trước/sau, quy trình 5 bước, cài một lệnh, phát lại sự cố |
| Ý tưởng (20%) | Không đua cách ly. Hiểu ngữ nghĩa của cánh cửa được phép, giữ thay vì hỏi, bảo vệ cấu hình harness. Màn so với sandbox thường cho thấy điều đó bằng mắt |
| Thực tiễn (20%) | Sự cố thật (s1ngularity, 2.349 khoá lộ), tỉ lệ đồng ý 93–97%. Hội trường toàn người dùng agent |
| Chủ đề (10%) | AI Defense, đúng hai gợi ý LLM Gateway và AI Agent Security trong đề |
| Công nghệ (10%) | Container, proxy hiểu giao thức, LLM gateway, sổ băm, cập nhật trực tiếp. Đặt cạnh MXC, OpenSandbox, Docker Sandboxes và nghiên cứu 2026 |
| Thuyết trình (10%) | Ba lần chạy cùng một repo, khác kết quả |

**Tự chấm theo ma trận PLAYBOOK (ước lượng):**

| Tiêu chí | Trọng số | Điểm |
|---|---|---|
| Hoàn thiện | ×6 | 3,5 |
| Độc đáo | ×4 | 5 |
| Cấp thiết | ×4 | 4 |
| Chủ đề | ×2 | 5 |
| Công nghệ | ×2 | 5 |
| Kể chuyện | ×2 | 4 |
| **Tổng** | | **85/100** |

Điểm thấp nhất là hoàn thiện, vì phần hạ tầng (container, mạng, kho gương) nặng hơn các ý tưởng trước.

## 10. Tiềm năng phát triển

1. **Sau cuộc thi (1–3 tháng):**
   - Thêm backend: OpenSandbox, Docker Sandboxes, MXC trên Windows 11, sandbox-runtime trên Linux và macOS.
   - Đóng gói thành lớp bọc cho máy chủ MCP.
   - Chính sách chung cho cả nhóm.
2. **Nghiên cứu:** chính là hướng của đề tài Bark (hiểu tác động R/D/C/I ở ranh giới, hoàn tác an toàn, Windows gốc). Hackathon là bản thử thực tế đầu tiên.
3. **AI Scam Assistant cho người dùng phổ thông.** Cùng một lõi, đổi bộ giao thức:
   - Trợ lý AI đặt hàng, thanh toán, gửi tin: lệnh chuyển tiền và tin gửi đi vào hộp chờ, duyệt một lần, lời giải thích bằng tiếng Việt dễ hiểu.
   - Kiểm câu trả lời của AI: link, số điện thoại, số tài khoản lừa đảo bị đánh dấu trước khi tới người dùng. AI tìm kiếm đã từng đưa số tổng đài giả cho người dùng.
4. **Kinh doanh:** lõi mã nguồn mở, thu phí cho chính sách nhóm, sổ kiểm toán và gói luật.

## 11. Rủi ro và câu hỏi của giám khảo

- **"Docker Sandboxes làm rồi?"** Họ cách ly và lọc theo tên miền. Màn demo thứ hai trả lời câu này: github.com được phép thì s1ngularity vẫn lọt. Trạm Gác chạy được phía trên họ.
- **"Agent dùng SSH hoặc giao thức lạ thì sao?"** Giao thức không hiểu được thì xếp vào lớp không rút lại được, nghĩa là chặn, trừ khi developer mở.
- **"Giả thành công cho agent có làm nó hỏng việc?"** Với `git push` và `npm publish` thì không, vì agent hiếm khi cần kết quả ngay. Với API cần dữ liệu trả về thì không hoãn, mà xử lý theo danh sách cho phép.
- **"Khác gì Kairos, Cordon?"** Dựa trên ý tưởng giữ tác động và giao dịch của họ. Phần riêng: hiểu giao thức để giả thành công, bảo vệ cấu hình harness, nối dấu vết gateway với tác động thật, một lệnh cho mọi agent.
- **Rủi ro kỹ thuật:**
  - Agent thật chạy trong container trên Windows qua WSL2 có thể chập chờn. Có bản phát lại dự phòng.
  - Giải mã HTTPS là phần khó nhất, đã có điểm cắt ở giờ 8.
- **Thể lệ và đề tài nghiên cứu:** xem mục 4.

## 12. Nguồn

Nền tảng sandbox cho agent:

- [Inside the Codex sandbox (OpenAI)](https://openai.com/index/inside-the-codex-sandbox/)
- [Building the Codex Windows sandbox (OpenAI)](https://openai.com/index/building-codex-windows-sandbox/)
- [Codex trên Windows dùng MXC (gihyo.jp)](https://gihyo.jp/article/2026/10/windows-codex-mxc)
- [Docker Sandboxes: run coding agents unsupervised but safely (Docker)](https://www.docker.com/blog/docker-sandboxes-run-claude-code-and-other-coding-agents-unsupervised-but-safely/)
- [Why MicroVMs: the architecture behind Docker Sandboxes (Docker)](https://www.docker.com/blog/why-microvms-the-architecture-behind-docker-sandboxes/)
- [alibaba/OpenSandbox (GitHub)](https://github.com/alibaba/OpenSandbox)

Sự cố và mệt mỏi phê duyệt:

- [The s1ngularity attack (Okta)](https://www.okta.com/blog/threat-intelligence/the-s1ngularity-attack--when-attackers-prompt-your-ai-agents-to/)
- [The Nx s1ngularity attack: inside the credential leak (GitGuardian)](https://blog.gitguardian.com/the-nx-s1ngularity-attack-inside-the-credential-leak/)
- [Nx npm supply chain attack (The Register)](https://www.theregister.com/2025/08/27/nx_npm_supply_chain_attack/)
- [Claude Code auto mode (Anthropic)](https://anthropic.com/research/claude-code-auto-mode)
- [Auto mode is now the default in Claude Code](https://claude.com/blog/auto-mode-default-in-claude-code)

Nghiên cứu 2026 (chỉ đọc phần tóm tắt):

- [Kairos (arXiv 2610.18457)](https://arxiv.org/abs/2610.18457)
- [Cordon (arXiv 2606.17573)](https://arxiv.org/abs/2606.17573)
- [Caper (arXiv 2610.40753)](https://arxiv.org/abs/2610.40753)
- [AgentBouncer (arXiv 2611.30621)](https://arxiv.org/abs/2611.30621)
- [Tether (arXiv 2611.25599)](https://arxiv.org/abs/2611.25599)
- [ACRFence (arXiv 2603.20625)](https://arxiv.org/abs/2603.20625)

Hướng mở rộng Scam Assistant:

- [Google's AI Overviews led users to scam phone numbers (Android Central)](https://www.androidcentral.com/apps-software/ai/google-ai-overviews-led-users-astray-some-phone-numbers-are-scams-report)
