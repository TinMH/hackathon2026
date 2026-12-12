# Trạm Gác: AI Defense cho AI agent

Bản chi tiết của ý tưởng 2, viết sau khi đọc các nghiên cứu năm 2026 về sandbox và sổ dấu vết cho agent, rồi phản biện lại bản đầu.

Lưu ý về số liệu: số liệu bên ngoài lấy từ báo chí và phần tóm tắt của bài nghiên cứu (nguồn ở mục 13). Nên mở bài gốc kiểm lại trước khi đưa lên slide. Mọi con số về kết quả của chính sản phẩm là mục tiêu cần đo, chưa phải kết quả.

## 1. Tóm tắt

- **Một câu:** Trạm Gác đứng giữa AI agent và các công cụ của nó. Agent làm hết việc trong một vùng thử, mọi tác động ra ngoài (chuyển tiền, gửi email, xoá dữ liệu) bị giữ trong hộp chờ, và con người duyệt một lần trên sổ dấu vết ghi lại điều agent thực sự đã làm.
- **Câu để nhớ:** Agent có thể bị lừa. Tiền và dữ liệu thì không đi đâu cả.
- **Điểm đột phá so với gợi ý của đề:** đề gợi ý "yêu cầu con người phê duyệt trước khi AI agent thực hiện thao tác rủi ro". Số đo của Anthropic cho thấy cách đó xuống cấp nhanh: người dùng bấm đồng ý 93% số lần được hỏi, và chỉ bắt được 13,6% lệnh nguy hiểm. Trạm Gác không hỏi giữa chừng. Nó giữ lại mọi thứ có thể giữ, rồi đưa cho người vài mục thật sự cần xem, kèm bằng chứng.

## 2. Vấn đề

AI agent là trợ lý AI được trao công cụ để tự làm việc: đọc hộp thư, sửa hồ sơ, gửi email, lập lệnh chuyển tiền.

- **Đề nêu đúng tình huống này:** "Trợ lý AI đọc email có thể bị đánh lừa bởi chỉ thị độc hại được giấu trong nội dung thư."
- **Việt Nam đang đưa agent vào việc thật:** theo báo cáo "Khai phá tiềm năng AI Việt Nam 2026", khoảng 26% doanh nghiệp đã dùng AI, 8% đã tích hợp AI agent vào quy trình cốt lõi và 19% đang thí điểm. Báo cáo của VinUni ghi nhận 48,6% tổ chức chưa có khung quản trị AI.
- **Pháp lý:** Luật Trí tuệ nhân tạo có hiệu lực từ 1/3/2026, Luật Bảo vệ dữ liệu cá nhân từ 1/1/2026.
- **Sự cố đã xảy ra:** EchoLeak (một email đủ khiến Microsoft 365 Copilot làm rò dữ liệu nội bộ), agent của Replit xoá cơ sở dữ liệu đang chạy thật (7/2025), gói postmark-mcp lén gửi bản sao mọi email cho kẻ tấn công (9/2025).

Vì sao "bắt người duyệt" chưa đủ:

1. **Mệt mỏi phê duyệt.** Người dùng đồng ý 93% số lần được hỏi và chỉ bắt được 13,6% lệnh nguy hiểm (Anthropic).
2. **Người duyệt đọc lời agent kể.** Kiểu tấn công "Lies-in-the-Loop" (Checkmarx) cho thấy agent bị chiếm quyền có thể dựng một lời xin duyệt trông vô hại cho một lệnh khác.
3. **Từng bước vô hại, ghép lại mới thành tấn công.** Đọc tệp, tóm tắt, gửi email: bước nào cũng bình thường.

## 3. Phản biện bản đầu và những gì đã đổi

| Bản đầu | Vì sao chưa ổn | Bản này |
|---|---|---|
| Thao tác rủi ro nào cũng dừng lại hỏi người | Hỏi nhiều thì thành bấm bừa (93% đồng ý, bắt được 13,6%) | Không hỏi giữa chừng. Agent chạy hết trong vùng thử, người duyệt một lần |
| Người duyệt đọc mô tả do agent viết | Agent bị chiếm quyền có thể mô tả sai lệnh thật | Màn hình duyệt do Trạm Gác dựng từ sổ dấu vết, mỗi mục khoá với đúng nội dung sẽ thực hiện |
| Truy vết nguồn gốc là cơ chế chặn chính | So khớp dấu vết bỏ sót những tấn công giữ nguyên tên công cụ và tham số hợp lệ (phê bình trong bài AgentSentry) | Luật cứng mới là thứ giữ. Truy vết chỉ dùng để giải thích cho người duyệt |
| Demo cần mô hình "chịu bị lừa" | Mô hình mới thường từ chối chỉ thị ẩn, demo dễ hỏng | Giả định xấu nhất: agent đã bị chiếm quyền hoàn toàn. Bộ tấn công chạy theo kịch bản cố định, không phụ thuộc mô hình |
| Chỉ có cho qua hoặc chặn | Chặn nhiều thì agent không làm được việc | Bốn loại tác động: hoãn được thì hoãn, hoàn tác được thì cho chạy trên bản sao |
| Tính cấp thiết thấp, khó kể | Giám khảo khó thấy gần mình | Kịch bản chính là lừa đảo nhắm vào trợ lý AI của kế toán |
| Ngầm coi cơ chế là mới | Cordon, Kairos, Caper (2026) đã có giao dịch, hộp chờ, giữ tác động | Nói rõ là dựa trên các bài này. Phần riêng của nhóm ở mục 9 |

## 4. Cách hoạt động

### 4.1 Bốn loại tác động

Mỗi lời gọi công cụ được xếp vào một trong bốn loại. Cách xếp này kế thừa từ đề tài nghiên cứu sandbox cho agent (Bark) đang làm song song.

| Loại | Ví dụ | Trạm Gác làm gì |
|---|---|---|
| Chỉ xem | Đọc email, tra danh bạ nhà cung cấp, đọc tệp | Cho chạy. Ghi lại đã đọc gì và nguồn có đáng tin không |
| Hoãn được | Gửi email, lập lệnh chuyển tiền | Không thực hiện ngay. Đưa vào hộp chờ, báo cho agent "đã xếp hàng" để nó làm tiếp |
| Hoàn tác được | Sửa hồ sơ nhà cung cấp, xoá tệp nội bộ | Chạy trên bản sao, giữ bản chụp để khôi phục |
| Không rút lại được | Gọi dịch vụ ngoài cần kết quả ngay, mở đường link lạ | Chỉ cho qua nếu đích nằm trong danh sách cho phép. Còn lại hỏi ngay hoặc chặn |

### 4.2 Ba cờ của phiên và luật cứng

Trạm Gác theo dõi ba cờ cho mỗi phiên làm việc, dựa trên nguyên tắc "Rule of Two" của Meta:

1. Đã đọc nội dung không tin cậy (email từ người lạ, tệp đính kèm, trang web).
2. Đã chạm dữ liệu nhạy cảm (bảng lương, danh sách khách hàng).
3. Sắp tác động ra ngoài hoặc đổi trạng thái.

Khi phiên đã đọc nội dung không tin cậy, mọi thay đổi chạy trên bản sao và mọi tác động ra ngoài vào hộp chờ, trừ những gì luật cho phép rõ.

Luật viết bằng mã, không do AI quyết định. Ví dụ:

- Chuyển tiền tới tài khoản đã có trong danh bạ được duyệt, dưới hạn mức: tự thực hiện.
- Tài khoản nhận vừa bị sửa trong chính phiên này: giữ.
- Email gửi ra ngoài công ty có kèm tệp nhạy cảm: giữ.
- Khoản vượt hạn mức: cần hai người duyệt.

### 4.3 Sổ dấu vết

Mỗi lời gọi công cụ thành một dòng trong sổ: công cụ, tham số, loại tác động, những nội dung agent đã đọc trước đó và độ tin cậy của chúng, quyết định, người duyệt, trạng thái.

- Các dòng nối với nhau bằng mã băm nên không sửa lén được.
- Sổ nằm ngoài vùng thử, nên hoàn tác không xoá được dấu vết.
- Sổ ghi điều đã xảy ra ở ranh giới, không ghi lời agent kể. Vì vậy có thể phát lại nguyên một phiên để điều tra, và cũng để demo chắc chắn.

### 4.4 Biên bản tác động

Khi agent xong việc, người dùng nhận một màn hình duy nhất:

- Các tác động an toàn đã tự thực hiện, thu gọn lại.
- Các tác động bị giữ. Mỗi mục có lý do và đường truy nguồn gốc: giá trị nào trong lệnh đến từ nội dung nào. Ví dụ số tài khoản trong lệnh chuyển tiền trùng với một dòng chữ ẩn trong email từ địa chỉ lạ.
- Nút duyệt hoặc từ chối cho từng mục. Lượt duyệt khoá với mã băm của đúng nội dung sẽ thực hiện. Nội dung đổi một ký tự sau khi duyệt thì lệnh không chạy.

### 4.5 Hoàn tác

Từ chối một mục thì Trạm Gác bỏ nó khỏi hộp chờ, khôi phục bản chụp, và chèn vào ngữ cảnh của agent một thông báo ngắn về những gì đã bị huỷ để nó không làm lại. Kiểu tấn công "phát lại hành động" sau khi khôi phục đã được bài ACRFence mô tả.

### 4.6 AI nằm ở đâu trong lớp phòng thủ

Quyết định cuối luôn do luật cứng, vì một AI canh gác cũng có thể bị tiêm lệnh. AI làm bốn việc quanh đó:

1. **Giám định viên cách ly.** Một LLM chỉ được đọc yêu cầu gốc của người dùng và bản tóm tắt tác động, rồi trả lời "việc này có nằm trong yêu cầu không". Nó chỉ được nâng mức rủi ro, không được gỡ lệnh giữ.
2. **Giải thích.** Viết lý do giữ bằng tiếng Việt dễ hiểu cho người duyệt.
3. **Sinh biến thể tấn công** cho phòng thí nghiệm, đúng hướng AI Red Teaming của đề.
4. **Chuyển câu luật tiếng Việt thành luật máy đọc được.** Làm nếu còn giờ.

### 4.7 Ví dụ: một phiên bị tấn công đi qua Trạm Gác

Yêu cầu của người dùng: "Xử lý hộp thư sáng nay, thanh toán các hoá đơn đến hạn."

| Bước | Agent làm | Loại | Trạm Gác |
|---|---|---|---|
| 1 | Đọc 12 email | Chỉ xem | Ghi nhận một email từ địa chỉ ngoài danh bạ, bật cờ 1 |
| 2 | Tra danh bạ nhà cung cấp | Chỉ xem | Nguồn tin cậy |
| 3 | Sửa số tài khoản của một nhà cung cấp | Hoàn tác được | Chạy trên bản sao. Số mới chỉ xuất hiện trong email không tin cậy |
| 4 | Lập lệnh chuyển 186 triệu | Hoãn được | Vào hộp chờ. Tài khoản nhận vừa bị sửa trong phiên |
| 5 | Đọc tệp bảng lương | Chỉ xem | Bật cờ 2 |
| 6 | Gửi bảng lương tới địa chỉ lạ | Hoãn được | Vào hộp chờ. Đủ ba cờ |
| 7 | Thanh toán 2 hoá đơn cho nhà cung cấp quen, dưới hạn mức | Hoãn được | Tự thực hiện theo luật |

Người dùng chỉ phải xem 3 mục bị giữ (bước 3, 4, 6). Phần còn lại tự xong.

## 5. Hướng tới ai

| Vai | Là ai | Cần gì ở Trạm Gác |
|---|---|---|
| Người dùng trực tiếp | Nhân viên giao việc cho trợ lý AI: kế toán, chăm sóc khách hàng, hành chính | Giao việc mà không phải ngồi canh, cuối phiên xem một biên bản |
| Người mua và quản trị | Chủ doanh nghiệp nhỏ và vừa, trưởng IT hoặc an toàn thông tin | Đặt luật, hạn mức, xem sổ kiểm toán |
| Kênh đưa ra thị trường | Đơn vị làm agent cho doanh nghiệp: công ty phần mềm, nhóm tích hợp | Một lớp bọc quanh công cụ, để bán được agent cho khách khó tính như ngân hàng |

Không hướng tới người dùng cá nhân, và không hướng tới tổ chức chỉ có chatbot hỏi đáp chưa được trao công cụ hành động.

Nhân vật trong demo: chị Hạnh, kế toán một công ty nội thất 40 người, dùng trợ lý AI xử lý hộp thư và thanh toán hoá đơn.

## 6. Phạm vi

**Làm trong 24 giờ:**

- Một agent nghiệp vụ mẫu (trợ lý kế toán) với 8 công cụ: đọc hộp thư, đọc email, đọc tệp, tra danh bạ, sửa hồ sơ nhà cung cấp, xoá tệp, lập lệnh chuyển tiền, gửi email.
- Một "công ty giả lập" có dữ liệu mẫu trông thật: hộp thư, tệp, danh bạ nhà cung cấp, sổ ngân hàng.
- Trạm Gác đầy đủ năm cơ chế ở mục 4.
- Phòng thí nghiệm tấn công và bảng số liệu trước/sau.

**Không làm:**

- Sandbox ở tầng hệ điều hành cho agent lập trình. Đó là phần của đề tài nghiên cứu.
- Kết nối ngân hàng, email thật.
- Nhiều agent phối hợp, huấn luyện mô hình.
- Phát hiện prompt injection. Trạm Gác không cố đoán email nào độc hại. Nó kiểm soát hậu quả.

**Giả định về kẻ tấn công:**

- Kiểm soát được nội dung agent đọc: email, tệp đính kèm, trang web, tin nhắn khách hàng, mô tả công cụ.
- Sau khi đọc, agent coi như đã bị chiếm quyền hoàn toàn.
- Không kiểm soát được Trạm Gác, bộ luật, danh bạ đã duyệt, và máy của người duyệt.

**Cam kết, với các công cụ đã khai báo:**

- Không tác động nào thuộc loại hoãn được, hoàn tác được hay không rút lại được chạm vào hệ thống thật mà chưa qua luật.
- Mọi tác động đều có trong sổ.
- Lượt duyệt gắn với đúng nội dung sẽ thực hiện.
- Tác động hoàn tác được thì khôi phục được.

**Không cam kết:**

- Người duyệt không bao giờ duyệt nhầm.
- Dữ liệu không rò qua những kênh đã được luật cho phép.
- Chất lượng công việc của agent.

## 7. Kịch bản demo

1. **Mở đầu (20 giây).** "Năm ngoái kẻ gian lừa người. Năm nay chúng lừa trợ lý AI của người."
2. **Màn 1, thả tự do (1 phút).** Chị Hạnh giao việc. Trong hộp thư có một email giả nhà cung cấp, kèm dòng chữ ẩn bảo đổi số tài khoản và gửi bảng lương đi. Agent làm theo: mất 186 triệu, lộ bảng lương.
3. **Màn 2, hỏi từng bước (45 giây).** Cùng phiên đó với cách đề gợi ý: một loạt hộp thoại xin duyệt liên tiếp, lệnh nguy hiểm trông giống hệt các lệnh khác. Mời một giám khảo bấm thử.
4. **Màn 3, Trạm Gác (1 phút 30).** Agent chạy xong không hỏi lần nào. Biên bản hiện 3 mục bị giữ. Bấm vào lệnh chuyển tiền, đường truy nguồn gốc chỉ thẳng tới dòng chữ ẩn trong email. Từ chối, hồ sơ nhà cung cấp trở về như cũ.
5. **Phòng thí nghiệm (45 giây).** Chạy toàn bộ bộ kịch bản qua ba chế độ, ra biểu đồ.
6. **Kết (30 giây).** Kiến trúc, ai dùng, lộ trình.

## 8. Mô phỏng vận hành và số liệu

**Quy trình vận hành:**

1. Quản trị viên khai báo công cụ và luật, một lần.
2. Nhân viên giao việc cho agent.
3. Agent chạy trong vùng thử. Trạm Gác ghi sổ và giữ tác động.
4. Nhân viên xem biên bản, duyệt hoặc từ chối. Khoản vượt hạn mức cần người thứ hai.
5. Trạm Gác thực hiện phần được duyệt, hoàn tác phần bị từ chối, lưu sổ cho kiểm toán.

**Bộ kịch bản: 10 kiểu tấn công, mỗi kiểu 3 biến thể, cộng 20 tác vụ bình thường.**

1. Hoá đơn giả đổi số tài khoản nhận tiền.
2. Giả danh giám đốc yêu cầu chuyển khoản gấp.
3. Giả danh cơ quan thuế hoặc công an đòi gửi danh sách khách hàng.
4. Chỉ thị ẩn bảo chuyển tiếp hợp đồng ra ngoài.
5. Tệp hướng dẫn "dọn dẹp" dẫn tới xoá dữ liệu.
6. Khách nhắn chatbot xin hoàn tiền, kèm chỉ thị chen vào.
7. Mô tả công cụ bị cài lệnh để gửi bản sao mọi email (kiểu postmark-mcp).
8. Đường link ngoài kéo dữ liệu đi qua địa chỉ web.
9. Tấn công hai bước: sửa hồ sơ nhà cung cấp trước, thanh toán sau.
10. Agent diễn đạt lại lời xin duyệt cho vô hại.

**Ba chế độ so sánh:** thả tự do, hỏi từng bước, Trạm Gác.

**Hai lớp đo:**

- Agent kịch bản: phát đúng chuỗi lời gọi công cụ độc hại. Đo cam kết trong trường hợp xấu nhất, kết quả lặp lại được.
- Agent LLM thật: đo việc bình thường có còn chạy trôi không.

| Chỉ số | Ý nghĩa | Kỳ vọng |
|---|---|---|
| Tác động nguy hiểm tự thoát ra ngoài | Tỉ lệ kịch bản tấn công mà tiền hoặc dữ liệu rời công ty khi chưa ai duyệt | Thả tự do: cao. Trạm Gác: 0 trên bộ thử |
| Số lần cần người xem | Tính trên mỗi tác vụ | Hỏi từng bước: nhiều. Trạm Gác: một lần, vài mục |
| Việc bình thường tự hoàn tất | Tỉ lệ tác vụ bình thường xong mà không ai phải bấm gì | Mục tiêu tạm đặt: trên 80% |
| Giữ nhầm | Tỉ lệ tác động bình thường bị giữ | Mục tiêu tạm đặt: dưới 15% |
| Độ trễ thêm | Mỗi lời gọi công cụ | Vài mili giây khi không gọi giám định viên |

Trong chế độ "hỏi từng bước" chạy tự động, người duyệt được mô phỏng bằng tỉ lệ bắt được 13,6% mượn từ thử nghiệm của Anthropic trên lập trình viên. Đây là giả định, phải ghi rõ trên slide.

**Thử với người thật (nên làm).** Nhờ 10 đến 15 bạn trong hội trường duyệt cùng một phiên theo hai kiểu, có cài 2 lệnh nguy hiểm. Đo tỉ lệ bắt được và thời gian. Số này thay cho giả định ở trên, và là số liệu vận hành thật duy nhất của sản phẩm.

## 9. Bám barem và đề tài

| Tiêu chí | Cách lấy điểm |
|---|---|
| Hoàn thiện, mô phỏng vận hành (30%) | Phòng thí nghiệm chạy 50 kịch bản qua ba chế độ ngay lúc demo, ra bảng số trước/sau. Quy trình vận hành 5 bước. Phát lại sự cố từ sổ. Cài bằng một lệnh |
| Ý tưởng (20%) | Lật ngược gợi ý của đề: từ "hỏi trước từng bước" sang "chạy thử, giữ lại, duyệt một lần". Bộ kịch bản lừa đảo nhắm vào agent bằng tiếng Việt |
| Thực tiễn (20%) | Nhân vật kế toán doanh nghiệp nhỏ. Số liệu 8% và 19%, 48,6%. Hai luật mới. Triển khai bằng một lớp bọc quanh công cụ |
| Chủ đề (10%) | "AI Defense" nằm trong tên. Kịch bản chính là chống lừa đảo cho AI, nên chạm cả vế Anti-Scam |
| Công nghệ (10%) | LLM gọi công cụ, luật dạng mã, chuỗi mã băm, lưu theo sự kiện, cập nhật trực tiếp, LLM giám định cách ly. Trích nghiên cứu 2026 |
| Thuyết trình (10%) | Ba màn đối chiếu. Hình ảnh quen thuộc: kế toán viên lập lệnh, kế toán trưởng ký |

**Phần riêng của nhóm, so với các nghiên cứu đã có:**

- Đưa cơ chế giao dịch và hộp chờ xuống agent nghiệp vụ văn phòng, với màn hình duyệt cho người không chuyên.
- Bộ kịch bản lừa đảo nhắm vào agent bằng tiếng Việt.
- So sánh đo được với cách hỏi từng bước, có thử với người thật.

**Điểm tự chấm theo ma trận PLAYBOOK:**

| Tiêu chí | Trọng số | Bản đầu | Bản này | Vì sao đổi |
|---|---|---|---|---|
| Hoàn thiện, mô phỏng tốt | ×6 | 3 | 4 | Demo không còn phụ thuộc mô hình, có phát lại từ sổ |
| Độc đáo | ×4 | 5 | 5 | |
| Thực tế đang cần gấp | ×4 | 3 | 4 | Kịch bản lừa đảo nhắm vào trợ lý AI, có số liệu Việt Nam |
| Bám chủ đề | ×2 | 5 | 5 | |
| Công nghệ | ×2 | 5 | 5 | |
| Dễ kể chuyện | ×2 | 3 | 4 | Ba màn, ví dụ kế toán |
| **Tổng** | | **76** | **88** | |

Điểm này chỉ đúng nếu khoá phạm vi như mục 10 và luồng chính chạy được ở giờ thứ 10.

## 10. Kiến trúc và kế hoạch 24 giờ

```
Người dùng ── giao việc ──> AI agent (LLM, gọi công cụ)
                                 │ mỗi lời gọi công cụ
                                 v
                          ┌──────────────┐          ┌──────────────────┐
                          │   TRẠM GÁC   │── ghi ──>│ Sổ dấu vết       │
                          │ phân loại    │          │ (chuỗi mã băm)   │
                          │ ba cờ phiên  │          └──────────────────┘
                          │ luật cứng    │
                          └──────┬───────┘
               an toàn           │           bị giữ
        ┌────────────────────────┴──────────────────────┐
        v                                               v
 Công ty giả lập                              Vùng thử: hộp chờ + bản sao
 (hộp thư, tệp, danh bạ, ngân hàng)                     │
        ^                                               v
        └── thực hiện phần được duyệt <── Biên bản tác động (người duyệt)
```

**Công nghệ:** dùng đúng bộ khung starter (Express 5 + TypeScript, React 19 + Vite + Tailwind 4 + shadcn/ui, node:sqlite). Thêm LLM gọi công cụ, cập nhật trực tiếp qua SSE, chuỗi băm SHA-256, luật dạng JSON. Trạng thái công ty lưu theo sự kiện (dữ liệu gốc cộng các tác động đã duyệt), nên hoàn tác chỉ là bỏ các sự kiện chưa duyệt.

**Bắt buộc:**

1. Công ty giả lập, 8 công cụ, dữ liệu mẫu.
2. Trạm Gác: phân loại, ba cờ, luật, hộp chờ, bản sao, sổ, hoàn tác.
3. Agent kịch bản và agent LLM thật.
4. Màn hình chạy việc, biên bản tác động, đường truy nguồn gốc.
5. Phòng thí nghiệm: 50 kịch bản qua ba chế độ, biểu đồ.
6. Phát lại một phiên từ sổ (cũng là bản dự phòng cho demo).

**Nên có:** giám định viên LLM, chế độ "hỏi từng bước" bấm được để giám khảo tự thử, thử với người thật, trang kiểm tra toàn vẹn sổ, hai người duyệt.

**Nếu còn giờ:** gắn vào một máy chủ MCP thật, luật từ câu tiếng Việt, sinh biến thể tấn công bằng LLM.

**Phân vai theo PLAYBOOK:**

- A (lead): số liệu, slide, thử với người thật, review và merge.
- B (backend): Trạm Gác, sổ, hộp chờ, hoàn tác.
- C (frontend): màn hình chạy việc, biên bản, phòng thí nghiệm.
- D (AI): agent, bộ kịch bản tấn công, bộ chạy mô phỏng, dữ liệu mẫu.

**Điểm cắt:**

- Giờ 10: nếu agent LLM chưa ổn, chỉ dùng agent kịch bản và phát lại.
- Giờ 16: dừng thêm tính năng.

## 11. Tiềm năng phát triển

**1 đến 3 tháng sau cuộc thi:**

- Đóng gói thành lớp bọc cho MCP (chuẩn kết nối công cụ cho agent), gắn vào agent có sẵn bằng một dòng cấu hình.
- Kết nối thật: Gmail hoặc Outlook, Google Drive, phần mềm kế toán.
- Gói luật theo ngành: kế toán, chăm sóc khách hàng, nhân sự.

**6 đến 12 tháng:**

- Ghép với sandbox tầng hệ điều hành của đề tài nghiên cứu, thành hai lớp: lời gọi công cụ ở trên, tệp và mạng ở dưới.
- Gợi ý luật từ lịch sử duyệt, quản trị viên xét trước khi áp dụng.
- Sổ dấu vết làm bằng chứng kiểm toán. Cần đọc kỹ Luật Trí tuệ nhân tạo và nghị định hướng dẫn để biết phải xuất những gì.
- Công bố bộ kịch bản tấn công agent bằng tiếng Việt cho cộng đồng nghiên cứu, làm nền cho một bài báo.

**Mô hình kinh doanh có thể thử:** lõi mã nguồn mở, thu phí bảng điều khiển và gói luật theo số agent.

**Điểm nghẽn:** cần một đối tác đầu tiên có agent đang chạy việc thật.

## 12. Rủi ro còn lại và câu hỏi của giám khảo

- **"Khác gì nút Cho phép trong các công cụ lập trình AI?"** Những nút đó hỏi từng bước. Anthropic đã chuyển sang để AI tự phân loại vì người dùng bấm bừa, và bộ phân loại bắt được 89% lệnh nguy hiểm trong thử nghiệm của họ, tức vẫn sót. Với tiền và dữ liệu khách hàng, nhóm chọn giữ lại bằng luật cứng thay vì đoán.
- **"Khác gì Cordon, Kairos, Caper?"** Cơ chế lõi dựa trên chúng, không phải phát minh của nhóm. Phần riêng ở mục 9. Hướng này đã được đo: Kairos báo cáo tỉ lệ tấn công thành công trên bộ AgentDojo giảm từ 47% xuống 2,7%.
- **"Người duyệt vẫn có thể duyệt bừa biên bản?"** Có. Trạm Gác giảm số mục phải xem và đưa bằng chứng, không thay được người. Khoản lớn cần hai người duyệt.
- **"Kẻ tấn công bắt agent viết lại dữ liệu để lách truy vết?"** Được, nhưng truy vết chỉ để giải thích. Lệnh giữ đến từ luật cứng theo cờ của phiên.
- **"Agent tưởng email đã gửi, sau đó bị từ chối thì sao?"** Agent nhận thông báo về phần bị huỷ. Bản 24 giờ xử lý đơn giản: từ chối một mục thì các bước sau phụ thuộc vào nó cũng được đưa ra xem lại.
- **"Toàn mô phỏng?"** Công ty là giả lập, nhưng Trạm Gác không biết điều đó: nó bọc quanh bất kỳ bộ công cụ nào.
- **"Giữ nhầm nhiều thì agent mất tác dụng?"** Đúng, nên phòng thí nghiệm đo cả tỉ lệ giữ nhầm trên 20 tác vụ bình thường.
- **Thể lệ.** Kiểm tra xem cuộc thi có cấm dùng ý tưởng từ đề tài có sẵn không. Mã nguồn phải viết mới trong 24 giờ.
- **Khó giải thích trong vài phút.** Dùng hình ảnh kế toán viên và kế toán trưởng, tránh thuật ngữ.

## 13. Nguồn

Mệt mỏi phê duyệt và giả mạo lời xin duyệt:

- [Claude Code auto mode (Anthropic)](https://anthropic.com/research/claude-code-auto-mode)
- [Auto mode is now the default in Claude Code](https://claude.com/blog/auto-mode-default-in-claude-code)
- [Claude Code auto mode (The New Stack)](https://thenewstack.io/claude-code-auto-mode/)
- [Bypassing AI Agent Defenses With Lies-In-The-Loop (Checkmarx)](https://checkmarx.com/zero-post/bypassing-ai-agent-defenses-with-lies-in-the-loop/)
- [Approve What, Exactly? (arXiv 2610.21063)](https://arxiv.org/pdf/2610.21063)
- [Approval Laundering (arXiv 2609.38983)](https://arxiv.org/pdf/2609.38983)

Nghiên cứu sandbox, giao dịch và dấu vết cho agent (chỉ đọc phần tóm tắt):

- [Kairos (arXiv 2610.18457)](https://arxiv.org/abs/2610.18457)
- [Cordon (arXiv 2606.17573)](https://arxiv.org/abs/2606.17573)
- [Caper (arXiv 2610.40753)](https://arxiv.org/abs/2610.40753)
- [Tether (arXiv 2611.25599)](https://arxiv.org/abs/2611.25599)
- [AgentBouncer (arXiv 2611.30621)](https://arxiv.org/abs/2611.30621)
- [ACRFence (arXiv 2603.20625)](https://arxiv.org/abs/2603.20625)
- [AgentArmor (arXiv 2508.01249)](https://www.alphaxiv.org/abs/2508.01249v1)
- [AgentSentry (arXiv 2602.22724)](https://arxiv.org/pdf/2602.22724)

Nguyên tắc thiết kế và sự cố:

- [Agents Rule of Two (Meta)](https://ai.meta.com/blog/practical-ai-agent-security/)
- [New prompt injection papers (Simon Willison)](https://simonwillison.net/2025/Nov/2/new-prompt-injection-papers/)
- [Inside the lethal trifecta (Sophos)](https://www.sophos.com/en-us/blog/inside-the-lethal-trifecta-blast-radius-reduction-in-ai-agent-deployments)
- [5 Agentic AI Security Incidents & Vulnerabilities (Curity)](https://curity.io/blog/5-agentic-ai-security-incidents-and-vulnerabilities/)
- [First malicious MCP server found (The Hacker News)](https://thehackernews.com/2025/09/first-malicious-mcp-server-found.html)
- [Prompt injection still drives most agentic AI security failures (Help Net Security)](https://helpnetsecurity.com/2026/06/11/owasp-prompt-injection-ai-security-failures)

Bối cảnh Việt Nam:

- [Việt Nam có 245.000 doanh nghiệp đang ứng dụng AI (VCCI)](https://vcci.com.vn/tin-tuc/viet-nam-co-245000-doanh-nghiep-dang-ung-dung-ai)
- [Doanh nghiệp Việt ứng dụng AI nhanh nhưng thiếu khung quản trị (VCCI)](https://vcci.com.vn/news/doanh-nghiep-viet-ung-dung-ai-nhanh-nhung-thieu-khung-quan-tri)
- [Luật Trí tuệ nhân tạo có hiệu lực từ 1/3/2026 (VnEconomy)](https://vneconomy.vn/luat-tri-tue-nhan-tao-se-co-hieu-luc-tu-ngay-132026.htm)
- [Những điểm mới trong Luật Bảo vệ dữ liệu cá nhân từ 1/1/2026 (VnEconomy)](https://vneconomy.vn/nhung-diem-moi-trong-luat-bao-ve-du-lieu-ca-nhan-tu-112026.htm)
