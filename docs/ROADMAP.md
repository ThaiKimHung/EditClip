# LumaCut Web · Kế hoạch phát triển v0.5–v1.0

**Phiên bản hiện tại** v0.9-preview · **Đang kiểm thử** v1.0 · **Mục tiêu** v1.0

Mục tiêu là giúp người dựng biến video dài 1–2 giờ thành các clip ngắn có thể duyệt, chỉnh sửa và xuất hàng loạt trên máy cá nhân. CapCut, OpusClip và Submagic là các sản phẩm tham khảo cho trình dựng, chọn cảnh và phụ đề.

## Lộ trình

| Phiên bản | Trọng tâm | Ưu tiên | Trạng thái |
|---|---|---|---|
| [v0.5](#v05) | Cắt clip AI và xử lý hàng loạt | Cao | Đã có |
| [v0.6](#v06) | Giao diện và quản lý dự án | Cao | Đang kiểm thử |
| [v0.7](#v07) | Timeline nhiều lớp và hiệu ứng | Cao | Bản thử nghiệm |
| [v0.8](#v08) | Phân tích nội dung và chọn cảnh | Cao | Bản thử nghiệm |
| [v0.9](#v09) | Dịch, lồng tiếng và tóm tắt | Trung bình | Bản thử nghiệm |
| [v1.0](#v10) | Tự động hóa và tối ưu hiệu năng | Cao | Đã viết mã, chờ thử trên Windows |

Các ô đã đánh dấu thể hiện chức năng hiện có. Chỉ đánh dấu hoàn tất hạng mục mới sau khi kiểm thử trên bản chạy thực tế. Thứ tự triển khai có thể điều chỉnh theo kết quả kiểm thử.

## Quy trình mục tiêu

1. Nhập một hoặc nhiều video dài 1–2 giờ.
2. Nhận dạng lời nói, phân tích nội dung và tìm các mốc đáng chú ý.
3. Đề xuất 10–30 cảnh nếu nguồn đủ nội dung. Cho phép giảm số lượng để tránh lặp ý.
4. Cắt khoảng lặng, bỏ từ đệm, căn khung theo người nói.
5. Chèn phụ đề karaoke, B-roll, zoom và hiệu ứng âm thanh.
6. Soạn tiêu đề, mô tả, hashtag và tạo ảnh bìa cho từng clip.
7. Duyệt thủ công hoặc tự xuất theo ngưỡng điểm và cấu hình đã lưu.
8. Kiểm tra video, âm thanh, phụ đề và tệp nội dung đăng bài trước khi phát hành.

<a id="v05"></a>
## v0.5 · Nền tảng hiện có

- [x] Chạy tại [127.0.0.1:47831](http://127.0.0.1:47831/) trên Windows.
- [x] Chọn cảnh theo lời thoại, chủ đề, nhịp hình và âm lượng. Hiển thị điểm, câu mở đầu và cao trào.
- [x] Bám khuôn mặt và ước tính người nói dựa trên chuyển động môi và âm thanh.
- [x] Tạo phụ đề karaoke, tiêu đề, mô tả và hashtag.
- [x] Dò khoảng lặng và từ đệm. Cho phép giữ lại phần được đề xuất cắt.
- [x] Chèn B-roll từ kho người dùng theo từ khóa hoặc luân phiên, zoom và thêm hiệu ứng âm thanh.
- [x] Xem bản dựng thử, lưu preset, quản lý hàng đợi, xuất MP4 và ZIP.
- [x] Ưu tiên NVIDIA NVENC khi xuất H.264 và chuyển sang CPU khi cần.

**Giới hạn kiểm thử.** Tệp 60 phút trước đây dùng hình và âm thanh lặp. Bài thử hàng đợi dùng lại lời thoại đã lưu. Cần đo riêng trên podcast thật dài 1–2 giờ, có nhiều người nói và nội dung thay đổi liên tục.

Xem [hướng dẫn sử dụng hiện tại](../Huong-dan.md) để đối chiếu chức năng.

<a id="v06"></a>
## v0.6 · Giao diện và quản lý dự án

### Thứ tự triển khai

1. **Dự án và dữ liệu**
   - [x] Tạo danh sách dự án có tên, ảnh đại diện, thời điểm sửa và trạng thái xuất.
   - [x] Tạo, mở, đổi tên, nhân bản và lưu trữ dự án.
   - [x] Chuyển dự án v0.5 sang cấu trúc mới mà vẫn giữ liên kết media, preset và hàng đợi.
   - [ ] Tự lưu theo dự án, phục hồi phiên bị ngắt và cho phép liên kết lại tệp mất đường dẫn.
2. **Không gian làm việc**
   - [x] Làm thanh điều hướng bên trái, giao diện tối và trang tổng quan.
   - [x] Chuẩn hóa thao tác kéo thả, tìm kiếm và lọc trong kho tư liệu.
   - [x] Mở rộng khung xem trước, hỗ trợ toàn màn hình và phím tắt.
3. **Tiến độ và tài nguyên**
   - [ ] Hiển thị tiến độ từng công đoạn. Chỉ hiển thị phần trăm khi có tổng khối lượng đo được.
   - [x] Theo dõi CPU, RAM, GPU và VRAM trong khi xử lý.
   - [x] Thống kê dung lượng nguồn, cache, tệp tạm và bản xuất. Cho xem danh sách trước khi dọn cache.

### Bố cục dự kiến

| Khu vực | Nội dung |
|---|---|
| Thanh trên | Tên dự án, trạng thái lưu, CPU, GPU, RAM và nút xuất |
| Điều hướng trái | Tổng quan, Dự án, Trình dựng, AI Clips, Phụ đề, Giọng đọc, Tóm tắt |
| Khu vực giữa | Kho tư liệu, xem trước, danh sách cảnh hoặc timeline theo tác vụ |
| Bảng bên phải | Thuộc tính đối tượng, thiết lập AI, preset và nội dung đăng bài |
| Quản lý | Kho tư liệu, Mẫu, Tự động hóa, Hàng đợi và Cài đặt |

**Điều kiện hoàn thành**

- [ ] Mở lại dự án v0.5 và đối chiếu mốc cắt, phụ đề, media, preset và kết quả xuất.
- [x] Chuyển giữa hai dự án, tải lại trang và khởi động lại dịch vụ mà không ghi đè dữ liệu của nhau.
- [ ] Thử ở 1366 × 768 và 1920 × 1080. Kiểm tra nút chính, cuộn, toàn màn hình và bàn phím.
- [x] Dọn cache thử nghiệm và xác minh video gốc, bản xuất, preset và tác vụ đang chạy vẫn nguyên vẹn.

<a id="v07"></a>
## v0.7 · Trình dựng nhiều lớp

- [x] Xây timeline nhiều lớp video, ảnh, âm thanh, chữ và phụ đề.
- [x] Kéo thả, cắt, nối, khóa, ẩn, tắt tiếng, thu phóng và căn mốc trên timeline.
- [x] Hiển thị hình thu nhỏ theo thời gian và dạng sóng âm thanh.
- [x] Thêm keyframe cho vị trí, tỷ lệ, xoay và độ mờ.
- [x] Xây thư viện hiệu ứng và chuyển cảnh có xem thử.
- [x] Chỉnh màu, áp dụng LUT và xóa nền bằng AI.
- [x] Đổi tốc độ, đảo ngược video và đồng bộ âm thanh.
- [x] Thêm tùy chọn xuất 4K, 60 fps theo khả năng phần cứng.

**Điều kiện hoàn thành**

- [x] Dựng thử hai lớp hình, một lớp chữ, tiếng gốc và nhạc nền. Hoàn tác rồi lưu và mở lại.
- [x] Đối chiếu vị trí lớp phủ, keyframe, phụ đề và tiếng giữa bản xem trước và MP4.
- [x] Kiểm tra bằng FFprobe các bản xuất 720p, 1080p và 4K. Ghi rõ tốc độ khung hình, thời gian xuất và mức VRAM cao nhất.

<a id="v08"></a>
## v0.8 · Phân tích nội dung và chọn cảnh nâng cao

- [x] Phân tích ngữ cảnh toàn video, chia chủ đề và tìm đoạn có thể đứng độc lập.
- [x] Tìm câu mở đầu thu hút trong 3 giây đầu, cao trào và điểm kết thúc trọn ý.
- [x] Kết hợp cảm xúc, tiếng cười, tranh luận, bất ngờ và biến đổi hình ảnh.
- [x] Đề xuất sắp xếp lại câu chuyện, giữ mốc nguồn và cho duyệt để tránh làm sai ý.
- [x] Loại cảnh trùng nội dung kể cả khi cách diễn đạt khác nhau.
- [x] Cải thiện chuyển khung giữa người nói và tự đề xuất bố cục chia đôi cho podcast.
- [x] Tạo ảnh bìa từ khung hình phù hợp, cho chỉnh tiêu đề và vùng hiển thị.
- [x] Tìm B-roll theo nội dung hình ảnh trong kho thay vì chỉ dựa vào tên và từ khóa.
- [x] Duy trì chế độ ngoại tuyến. Chỉ dùng API bên ngoài khi người dùng chủ động bật và biết dữ liệu nào sẽ được gửi.

### Thang điểm v0.8

| Tiêu chí | Điểm tối đa |
|---|---:|
| Câu mở đầu | 25 |
| Khả năng giữ chân người xem | 20 |
| Cảm xúc và cao trào | 15 |
| Giá trị nội dung | 15 |
| Tính hoàn chỉnh của câu chuyện | 10 |
| Hình ảnh và âm thanh | 10 |
| Khả năng tạo tương tác | 5 |
| **Tổng** | **100** |

Điểm dùng để xếp hạng tương đối. Khả năng giữ chân và tương tác là ước lượng. Cần đối chiếu với dữ liệu xem thực tế trước khi dùng điểm để dự báo hiệu suất. Thang này chưa được áp dụng cho v0.5.

**Điều kiện hoàn thành**

- [ ] Chạy v0.5 và v0.8 với cùng nguồn, thời lượng mục tiêu và số clip. So sánh tỷ lệ cảnh được giữ, cảnh lặp và mốc phải sửa.
- [ ] Thử thêm hội thoại chồng tiếng và hướng dẫn quay màn hình trên video ngắn thực tế. Đã thử clip ít lời và dữ liệu mô phỏng hai người.
- [x] Kiểm tra mỗi đề xuất có lý do chọn, mốc nguồn, câu mở đầu và điểm kết thúc.
- [x] Kiểm tra AI Clips với trình duyệt chặn kết nối ngoài localhost. Phiên bản này không tích hợp API bên ngoài.

<a id="v09"></a>
## v0.9 · AI Studio

- [x] Tạo giọng đọc tiếng Việt từ văn bản.
- [x] Dịch tiếng Anh, Trung, Nhật và Hàn sang tiếng Việt.
- [x] Lồng tiếng tự động, điều chỉnh tốc độ đọc theo thời lượng cảnh.
- [x] Tách giọng khỏi nhạc nền, khử nhiễu và cân bằng âm lượng.
- [x] Tạo kịch bản tóm tắt có liên kết tới đoạn nguồn.
- [x] Tạo, chỉnh và xuất phụ đề song ngữ.

**Điều kiện hoàn thành**

- [x] Kiểm tra riêng tên người, địa danh, số liệu và nghĩa câu trên mẫu của từng ngôn ngữ.
- [x] Nghe lại các điểm nối và so khớp lời đọc, phụ đề, hình ảnh sau khi xuất.
- [x] Cho phép chỉnh lời dịch trước khi tổng hợp lại từng đoạn.

Đã thử trên video ngắn. Bản tóm tắt trích câu từ lời thoại. Chất lượng tách âm với nhạc có lời và dịch hội thoại nhiều người cần được đánh giá thêm.

<a id="v10"></a>
## v1.0 · Tự động hóa và tối ưu hiệu năng

Mã nguồn của các mục dưới đây đã có, gồm tự lưu và tiến độ còn lại của v0.6. Các ô chưa được đánh dấu vì mới chạy bài thử tự động trên macOS với FFmpeg và mô hình AI giả lập, chưa dựng video thật trên Windows.

- [ ] Theo dõi thư mục đầu vào do người dùng chọn và chỉ nhập khi tệp đã ghi xong.
- [ ] Tự chọn preset theo loại nội dung và cấu hình từng kênh.
- [ ] Lên lịch xử lý hàng loạt, đặt ưu tiên và giới hạn tài nguyên.
- [ ] Khôi phục tác vụ bị ngắt, tránh xử lý trùng và hạn chế phải dựng lại từ đầu.
- [ ] Quản lý nhiều kênh và xuất các phiên bản riêng cho TikTok, Reels, Shorts.
- [ ] Thống kê thời gian, tỷ lệ lỗi, dung lượng, lịch sử xử lý và kết quả theo preset.

**Dựng phim, đã viết mã và chờ thử trên Windows**

- [ ] Tốc độ, khung hình, màu, 49 chuyển cảnh có xem thử, nền mờ và tám tỷ lệ cho đoạn video gốc.
- [ ] Hoàn tác và làm lại, chọn nhiều lớp, sao chép thuộc tính, mốc, phím tắt và chỉnh trực tiếp trên hình.
- [ ] Hiệu ứng vào và ra, mặt nạ, phông xanh, hòa trộn, kiểu chữ và hiệu ứng chữ.
- [ ] Lọc ồn, đổi giọng, điểm âm lượng, tìm nhịp, thu âm và tự hạ nhạc khi có lời.
- [ ] Kiểu phụ đề, nhập và xuất SRT hoặc VTT, cắt video theo lời thoại.
- [ ] Chống rung, chuyển động chậm mượt, xuất H.265, GIF, MP3 và WAV.

- [ ] Mẫu dự án: giữ kiểu và nhịp dựng, chỉ thay tư liệu.
- [ ] Đường cong tốc độ cho đoạn video gốc.
- [ ] Nhóm lớp và lớp điều chỉnh màu cho mọi lớp bên dưới.
- [ ] Lịch sử phiên bản dự án, khôi phục thành bản sao.
- [ ] Chữ, hình hoặc video phủ bám theo một vật thể trong video gốc, có thể đổi cỡ và xoay theo.
- [ ] Che mờ một vùng hình tròn hoặc chữ nhật bằng ô vuông hay làm mờ, có thể bám theo vật thể.
- [ ] 25 giọng đọc tiếng Việt ba miền có sẵn trong mã nguồn, thay cho Piper.
- [ ] Nhân bản giọng từ một đoạn ghi âm, có xác nhận được phép dùng, chỉ lưu trên máy.
- [ ] Kho nhãn dán và hình khối vẽ sẵn, đổi được màu.
- [ ] Chín hiệu ứng động (rung, giật zoom, phóng, lắc, chớp, lệch màu, glitch, hạt phim, VHS) và thêm 10 bộ màu.
- [ ] HSL, đường cong RGB, vòng màu, mặt nạ màu và làm mịn da.
- [ ] Mặt nạ vẽ bằng bút, tô bằng cọ và chữ.
- [ ] Clip ghép, nhiều timeline, vùng xuất, công cụ cắt, kéo để nhân bản và đổi kích thước bảng.
- [ ] Mọi phông cài trên máy, chuyển động lặp lại, thêm 12 bộ màu và 10 mẫu chữ.
- [ ] Tách giọng và nhạc của từng lớp, chuẩn hóa độ to, bản xem nhẹ và tự dọn cache.
- [ ] Xuất MOV, WebM, mã hóa bằng card Intel hoặc AMD, giữ nền trong suốt của video nhập vào.
- [ ] Giao diện tiếng Anh và nút kiểm tra bản mới.
- [ ] Tệp Kiem-tra.cmd xem máy, bộ mã hóa, trang web, chạy bài thử và ghi báo cáo.

Bảng đối chiếu nằm ở [CAPCUT.md](CAPCUT.md).

**Điều kiện hoàn thành**

- [ ] Thử một lô video dài gồm cả tệp hỏng, tệp trùng và tệp đang sao chép.
- [ ] Đóng tab, khởi động lại dịch vụ giữa tác vụ và kiểm tra khả năng tiếp tục.
- [ ] Đo riêng lượt chạy mới và lượt dùng cache trên RTX 2060 6 GB. Kiểm tra phương án CPU khi NVENC không dùng được.
- [ ] Xác minh các bản xuất theo từng kênh. Việc đăng lên mạng cần thao tác hoặc ủy quyền riêng của người dùng.

## Nguyên tắc phát triển

- Làm việc trực tiếp tại `F:\EditClip`. Không sao chép toàn bộ ứng dụng sang ổ C.
- Giữ địa chỉ [http://127.0.0.1:47831/](http://127.0.0.1:47831/) và cách khởi động thủ công bằng `Mo-Web.cmd`.
- Không tự chạy cùng Windows. Không đóng gói ZIP sau mỗi lần cập nhật nếu không cần.
- Ưu tiên AI ngoại tuyến, mô hình phù hợp RTX 2060 6 GB và đường xử lý dự phòng bằng CPU.
- Giữ nguyên tệp nguồn. Tách dữ liệu dự án, cache và bản xuất. Không đưa dữ liệu người dùng vào gói phân phối.
- Chạy lại các bài thử nhập video, phân tích, xem trước, lưu dự án, hàng đợi và xuất trước khi chuyển phiên bản.

## Nhật ký kiểm thử

Mỗi lần kiểm thử, thêm một dòng và ghi rõ có dùng cache hay không. Ghi cả trường hợp thất bại và hướng xử lý.

| Phiên bản | Nguồn và thời lượng | Cấu hình, cache | Thời gian, VRAM | Kết quả và lỗi cần sửa |
|---|---|---|---|---|
| v0.6-preview | Dự án v0.5 mô phỏng, MP4 1 giây | JSON và hàng đợi mẫu, không chạy AI | 0,82 giây, không đo VRAM | Qua chuyển đổi, liên kết lại, tách dự án, khởi động lại. Đối chiếu tên bản xuất cũ, chưa so nội dung MP4. |
| v0.6-preview | Kho tạm với 8 tệp cache | Cache mẫu, mô phỏng tác vụ bận | 0,02 giây, không đo VRAM | Chặn dọn khi bận hoặc danh sách thay đổi. Giữ nguồn, ảnh, bản xuất và dữ liệu dự án. |
| v0.6-preview | Hai màn hình, Chrome 1366 × 768 và 1920 × 1080 | API giả lập, không dùng cache AI | Chưa đo | Qua tìm kiếm, kéo thả, toàn màn hình, tua phím. Cần thử lại với dự án dài. |
| v0.6-preview | Edge, video mẫu 3 giây | Chưa chạy AI | Chưa đo | Sandbox chặn localhost. Chạy lại trên dịch vụ thử riêng thành công, gồm xung đột hai tab và liên kết lại. |
| v0.6-preview | Edge, video mẫu 8 giây | Chưa chạy AI | Quá 7 giây chờ mở dự án | Đã khóa nút khi tải, chờ danh sách hiển thị và chạy lại thành công. |
| v0.6-preview | Hình thử 320 × 180, âm đơn 8 giây | Phân tích mới, hàng đợi dùng lại cache | 5,80 giây, không đo VRAM | Một cảnh, tạo preview và xuất MP4 H.264/AAC qua hàng đợi. |
| v0.6-preview | Cùng mẫu 8 giây, thư mục tạm mới | Phân tích mới, hàng đợi dùng lại cache | 5,21 giây, không đo VRAM | Qua kiểm tra nhập JSON riêng, phân tích, preview, xuất và FFprobe. Chưa thử phục hồi bản nháp khi ngắt đột ngột hoặc đánh giá chất lượng lời thoại. |
| v0.7-preview | Timeline và thuộc tính, dữ liệu mẫu | Edge, API mô phỏng, không cache AI | Chưa đo | Qua kéo, cắt, nối, khóa, ẩn, tắt tiếng, keyframe và độ rộng bảng thuộc tính. |
| v0.7-preview | 2 đoạn gốc, tổng 2 giây, ảnh và lớp video, 440 Hz + 1 kHz | CPU, không cache | 1,49 giây cả chuẩn bị | Preview 720p đạt, kiểm tra điểm ảnh, phụ đề và âm thanh theo mốc. |
| v0.7-preview | Hình thử 1 giây, lớp ảnh động, chữ, phụ đề, âm thanh | NVENC, không cache | 720p30 0,92 s / 1291 MiB, 1080p60 1,34 s / 1352 MiB, 4K60 2,31 s / 1777 MiB | FFprobe xác nhận kích thước, fps, AAC. Kiểm tra vị trí tại 0,2 và 0,8 giây trên preview và bản xuất 720p. |
| v0.7-preview | Edge, mẫu 8 giây, 1366 × 768 | Thư mục tạm mới, AI Clips phân tích mới và hàng đợi dùng lại cache | AI Clips 5,41 giây, không đo VRAM | Qua nhập video, ảnh, nhạc, chữ, hoàn tác, lưu và tải lại, xem thử, phân tích và xuất qua hàng đợi. |
| v0.7-preview | Edge, mẫu 8 giây, 1366 × 768 | Không cache AI | 7,56 giây cả bài thử, không đo VRAM | Kiểm tra lại giao diện, ảnh theo thời gian, sóng âm, tách nền ảnh, mở lại và phát preview. |
| v0.7-preview | 2 giây hai đoạn, LUT đồng nhất, ảnh động, lớp đảo 2× và nhạc 0,25× | CPU, không cache | 2,73 giây cả bài thử | Đối chiếu bản dựng thử và bản xuất 720p30 bằng điểm ảnh, phụ đề và hai tần số âm thanh. 7 bài kiểm thử tự động đạt. |
| v0.7-preview | Hình thử 1 giây sau tích hợp | NVENC, không cache | 720p30 0,96 s / 1195 MiB, 1080p60 1,22 s / 1264 MiB, 4K60 2,28 s / 1681 MiB | Đạt kiểm tra FFprobe cả ba đầu ra. |
| v0.7-preview | Hình thử 1 giây, thêm WebM trong suốt từ đoạn 0,22 giây | U²-NetP CPU, NVENC, không cache | 720p30 0,98 s / 1143 MiB, 1080p60 1,29 s / 1208 MiB, 4K60 2,47 s / 1624 MiB | Đạt FFprobe, WebM có alpha và tiếng. VRAM lấy mẫu toàn GPU cách 250 ms. Thời gian xuất không gồm tách nền. Chưa đo video dài hay chất lượng viền tách nền thực tế. |
| v0.8-preview | Hai mặt mô phỏng và video màu 1 giây | CPU, không cache | 1,14 giây, không đo VRAM | 3 bài đạt. Đúng vị trí hai nửa dọc, ngang không đổi, giữ tiếng, giảm nhảy khung khi tín hiệu chồng nhau. |
| v0.8-preview | Nguồn 10 giây và 2 B-roll 8 giây trùng tên | MobileNetV2 CPU, lượt mới và cache RAM | 1,29 giây, không đo VRAM | Chọn đúng mốc xanh lam và kiểm tra pixel MP4. Nhãn tiếng Việt bổ sung dùng dữ liệu mô phỏng. |
| v0.8-preview | Mẫu chữ tiếng Việt và dữ liệu hình, âm thanh mô phỏng | E5 CPU, không cache | 0,82 giây, không đo VRAM | 4 ca đạt gồm chủ đề, lọc trùng, câu hỏi và cảnh không lời. |
| v0.8-preview | Mẫu 3 câu trên 25 giây, mục tiêu 5 giây, tối đa 3 | E5 mới cho hai bộ chọn | Không đo | Bản trước giữ 3/3, trong đó một ý lặp. Bản mới giữ 2/3, đủ hai ý. Windows Speech không tạo WAV trong sandbox, đã thử lại bên ngoài. |
| v0.8-preview | Giọng Windows tiếng Anh, 19,67 giây | Whisper và E5 mới, bản cũ dùng lại lời và đặc trưng | 10,64 giây, không đo VRAM | Cả hai chọn 2 cảnh. Phát hiện mốc kết chỉ hiện từ cuối khi Whisper ngắt dòng, đã sửa. |
| v0.8-preview | 5 ca chọn cảnh, 3 ca podcast, 2 ca B-roll | CPU, dữ liệu thử mới và cache B-roll trong RAM | 1,86 giây, không đo VRAM | 10/10 đạt sau sửa ghép câu. |
| v0.8-preview | Edge, video 8 giây, chỉ localhost | Không cache AI, dữ liệu đổi thứ tự mô phỏng | 6,90 giây, không đo VRAM | Qua phân tích, chia đôi, tải JPG, lưu và mở lại ảnh bìa. Chỉ đổi thứ tự sau duyệt. |
| v0.8-preview | Video 21,17 giây với giọng Windows, mục tiêu 10 giây, tối đa 3, ngưỡng 55 | Phân tích mới, bản đối chứng dùng chung lời và đặc trưng | 9,98 giây, không đo VRAM | Cả hai giữ 2/2 đề xuất, không trùng ý, không phải sửa mốc 0–8,96 và 8,96–17,94. Đã hiện đủ câu kết. Đối chứng là mã chọn cảnh trước v0.8 lưu trong tests/baseline, chưa có bản phát hành v0.5 độc lập để thử toàn bộ. |
| v0.8-preview | Toàn bộ bài thử tự động và kiểm tra API dự án | CPU, dữ liệu tạm | 3,69 giây và 0,78 giây | 17/17 ca đạt, kiểm tra khởi động lại và di trú dự án đạt. |
| v0.8-preview | Edge 8 giây, trình dựng nhiều lớp và hàng đợi | Phân tích mới, hàng đợi dùng cache | 5,46 giây cho phân tích, preview và hàng đợi | Qua dựng thử, hoàn tác, mở lại, xuất H.264/AAC. |
| v0.9-preview | 4 câu Anh, Trung, Nhật và Hàn | M2M100 CPU, không cache dịch | 5,56 giây gồm nạp mô hình | Đúng tên Anna, Paris, 3 cuốn sách và hành động mua trên từng câu. Thử hủy đạt. |
| v0.9-preview | Giọng Việt và âm 660 Hz, 3 giây | Piper, Spleeter CPU, không cache | 3,36 giây, không đo VRAM | Hai tệp riêng dài 3 giây, giọng đã lọc nhiễu, nhạc giữ âm 660 Hz. Chưa thử bản nhạc có lời hát. |
| v0.9-preview | Hai câu tiếng Việt, video 7 giây | Tạo mới rồi dùng lại câu chưa sửa | 3,68 giây, không đo VRAM | Nghe lại hai câu, kiểm tra khoảng lặng, mốc chữ, đổi riêng một câu và xuất MP4. |
| v0.9-preview | Edge 8 giây, chặn mạng ngoài localhost | Dịch và đọc mới, dùng lại câu đã đọc khi xuất | Không đo VRAM | Qua dịch, sửa từng câu, tóm tắt, nghe, tách nền, xuất, mở lại và tải SRT. |
| v0.9-preview | Bộ thử hồi quy, video 1–8 giây | Thư mục tạm mới, có kiểm tra dùng lại WAV và cache B-roll | 28 bài trong 12,21 giây, không đo VRAM | 28/28 đạt gồm nhận dạng lại bản lồng tiếng. Hai lượt Edge kiểm tra AI Studio và AI Clips đều đạt. |
| v1.0, mã phát triển | Tệp giả lập trong thư mục tạm | macOS, FFmpeg và mô hình giả lập, không dựng video | Không đo | Qua bài thử hàng đợi, chạy tiếp sau khi ngắt, theo dõi thư mục, kênh, lịch sử, bản nháp và giao diện. 10 ca cần FFmpeg cho Windows hoặc ONNX Runtime không chạy được trên máy này. Cần thử lại toàn bộ trên Windows. |
| v1.0, dựng phim | Video tạo bằng FFmpeg, 1 giây đến 5 phút | macOS, FFmpeg 7.1.1, bộ mã hóa CPU | Lớp chữ gợn sóng dài 5 phút xuất trong 53 giây, không đo VRAM | 261 bài tự động đạt, 7 bài không chạy được vì máy thiếu gói onnxruntime-node. 10 bài thử giao diện trên Chrome đạt. Chưa thử FFmpeg 8.0.1, Edge, NVENC, micro thật và mô hình AI trên Windows. |
| v1.0, mẫu, phiên bản, đường cong | Video tạo bằng FFmpeg, 1 giây đến 10 phút, có tệp tiếng và hình bắt đầu lệch nhau | macOS, FFmpeg 7.1.1, bộ mã hóa CPU | Video 5 phút 1080p có lớp làm mờ 1 giây xuất trong 97 giây, không đo VRAM | 310 bài tự động đạt, 7 bài không chạy được vì máy thiếu gói onnxruntime-node, 1 bài bỏ qua. 14 lượt thử giao diện trên Chrome đạt. Chưa nghe với giọng nói thật, chưa thử Windows. |
| v1.0, bám theo vật thể | Vật thể vẽ sẵn trên video tạo bằng FFmpeg và ảnh phong cảnh giả lập rung tay | macOS, FFmpeg 7.1.1, bộ mã hóa CPU | Lớp dài 2 phút mất khoảng 14 giây | Trên ảnh phong cảnh lệch trung bình 1 đến 2 điểm ảnh trên khung rộng 1280. Trên bản xuất thật không trễ khung hình. Khi vật biến mất, 11 trên 360 lượt thử vẫn nhận nhầm nền. Chưa thử với cảnh quay thật và Windows |
| v1.0, tốc độ và tự kiểm tra | Giọng đọc 18 giây từ 0,25× đến 4×. Video lặp dài 60 phút có một vết cắt | macOS, FFmpeg 7.1.1, bộ mã hóa CPU | Chuẩn bị khung hình để bám giảm từ 74 giây và 1,67 GB xuống 0,5 giây và 2 MB. Xuất 20 phút ở 1,5× thêm khoảng 5 giây để đo độ to | Tiếng nói ở tốc độ khác 1× trước đây nhỏ đi 1,8 đến 4,1 dB, nay lệch dưới 0,6 dB, kể cả khi có nhạc hay tiếng vỗ tay xen vào. Khung hình dùng để bám trùng với bản xuất ở nguồn 24 đến 60 fps, tốc độ 0,25× đến 4×. Đổi tốc độ bằng bộ của đường cong làm sai nốt trầm và hợp âm nên không dùng cho tốc độ đều. Chưa chạy trên Windows |
| v1.0, xem trước LUT | LUT 17 điểm cho ảnh và lớp điều chỉnh, 17 kiểu tệp .cube | macOS, Chrome, FFmpeg 7.1.1 | Đọc LUT 33 điểm khoảng 20 ms, thêm khoảng 10 ms mỗi khung hình cho lớp video 640×360 | Lớp ảnh dùng đúng công thức của FFmpeg, lệch nhiều nhất 1 mức màu. Lớp điều chỉnh là gần đúng: lệch bản dựng trung bình 2,1 mức, không có LUT là 2,0 mức. Chưa chạy trên Windows |
| v1.0, xoay theo vật thể | Cảnh vẽ sẵn quay đến 12° mỗi khung hình và video tạo bằng FFmpeg | macOS, FFmpeg 7.1.1, Chrome | Dò 90 khung hình khoảng 0,3 đến 0,4 giây | Góc lệch nhiều nhất 0,33° trên cảnh vẽ sẵn. Khi vật biến mất, 60 lượt thử không nhận nhầm nền. Thanh dán vào vật quay lệch dưới 5 điểm ảnh và 3° trên bản xuất. Chưa thử với cảnh quay thật và Windows |
| v1.0, xoay theo vật thể, sửa sau kiểm tra | 336 cảnh vẽ sẵn: bóng trơn, hình có góc, hoa văn, bánh xe trên nhiều nền | macOS | Không đổi đáng kể | Bóng trơn không có góc xoay: trước đây báo góc sai 40 trên 48 lần, nay từ chối hoặc dừng ngay. Các vật khác bám đúng 248 trên 288, trước là 250. Vật quay nhanh bị che dưới một giây được tìm lại đúng góc |
| v1.0, giọng đọc VieNeu | Tám giọng đọc cùng một đoạn 5 câu, dài 13 đến 19 giây | macOS chip Apple, ONNX Runtime 1.22, tối đa 8 luồng CPU | Đọc 13 đến 19 giây tiếng trong 6 đến 10 giây, gồm cả lúc nạp mô hình ở lần đầu | Chữ, phiên âm và cách cắt câu trùng với bản gốc trên 20 đoạn thử. Whisper small nghe lại đúng gần hết các giọng Bắc và Nam, giọng Trung nhầm nhiều hơn. Chưa có người nghe đánh giá, chưa chạy trên Windows |
| v1.0, giọng đọc, sửa sau kiểm tra | Chuỗi 5.000 chữ liền nhau, văn bản dài không có dấu chấm, 24 kiểu ký tự lạ | macOS chip Apple, bộ nhớ 16 GB | Tiến trình đọc dùng nhiều nhất 1,4 GB, trước khi sửa là 3,7 GB và còn tăng | Chữ, chỗ nghỉ và phiên âm của văn bản thường vẫn trùng bản gốc trên 20 đoạn. Dừng app thì tiến trình đọc tắt trong 0,05 giây |
| v1.0, hiệu ứng động, sửa sau kiểm tra | 1.500 tổ hợp lớp chớp sáng ngẫu nhiên, vùng che và lớp bám dưới hiệu ứng, bộ lọc dưới phóng dần | macOS, FFmpeg 7.1.1, Chrome | Hiệu ứng 1 giây vẫn làm cả bản xuất chậm hơn, nhiều nhất với VHS và glitch | Mọi lớp chớp sáng cộng lại không quá 3 lần mỗi giây. Vùng che và lớp bám tự xuống dưới hiệu ứng làm hình di chuyển nên không còn hở vật. Nếu ở giữa có lớp ảnh hoặc video thì giữ nguyên chỗ, bảng thuộc tính và cửa sổ xuất sẽ cảnh báo. Viền tối và làm mờ khi xem trước khớp bản xuất, ô vuông cùng cỡ nhưng lưới bắt đầu ở chỗ khác |
| v1.0, hiệu ứng động có mốc cường độ | Rung, giật zoom, phóng, lắc, glitch và chớp sáng với cường độ tăng và giảm, từng khung | macOS, FFmpeg 7.1.1 | Bản `9349c55` xuất sai: hình lệch tới 121 px trên khung 320 hoặc mất hẳn, chớp sáng thành trắng xóa. Xem trước vẫn đúng | Sửa ở `6fd0025`. Bản xuất lệch xem trước không quá 1 px |
| v1.0, vùng che và chớp sáng, sửa lần hai | 120.000 chuỗi 16 thao tác ngẫu nhiên trên lớp, gồm cắt, nối, dán, xóa, đổi thứ tự. 140.000 tổ hợp lớp chớp bị cắt, xóa, dời, đổi cường độ, ở 24, 25, 30, 50 và 60 khung/giây. Kéo nhóm lớp dưới nhiều hiệu ứng | macOS, FFmpeg 7.1.1, Chrome | Chữ và nhãn dán nằm giữa hiệu ứng và vùng che không được tính là thứ cần che. Tệp dự án bị sửa tay hỏng danh sách mốc vẫn làm dừng xem trước | Vùng che từng nằm trên ảnh hoặc video thì không tự xuống dưới ảnh, video nào nữa, kể cả khi lớp đó bị ẩn, dời, cắt, dán lại hay nối. Mỗi lần chớp giữ một cường độ, cắt lớp chớp không đổi gì, tổng số lần chớp không quá 3 mỗi giây. Khung hình rơi đúng nhịp hiện giống nhau khi xem trước và khi xuất |
| v1.0, khung hình đầu và cuối của mọi lớp khi xuất | 560 tổ hợp ảnh, video, chữ, vùng che, để nguyên hoặc cắt đôi. 1.300 tổ hợp vùng che trên ảnh và video đổi tốc độ, chạy lùi, ở 24, 25, 30 và 60 khung/giây. Đếm khung của 140 lần xuất có lớp kết thúc cùng dự án. So từng điểm ảnh của 42 bản xuất với bản `6fd0025` | macOS, FFmpeg 7.1.1 | Bản `6fd0025`: ảnh, video và chữ hay hiện muộn hoặc tắt sớm một khung, khoảng một phần ba chỗ cắt bị hở một khung, 18 trong 300 tổ hợp có vùng che bị lộ khung cuối. Nội dung video của lớp vẫn có thể lệch xem trước tới 1,6 khung như trước | Mọi lớp hiện đúng số khung, chỗ cắt không hở, vùng che kín từ khung đầu tới khung cuối, bản xuất đủ khung, màu không đổi. Tệp video hết sớm thì giữ khung cuối tới hết lớp |
| v1.0, vùng che trên ảnh hoặc video khi lớp đó xuống dưới hiệu ứng | 200.000 cách xếp lớp ngẫu nhiên, một lớp bắt đầu bám vật hoặc được đưa xuống bằng nút. Bám vật thật trên trình duyệt | macOS, Chrome | Vùng che không tự bám theo vật cùng lớp nó che, dòng trạng thái có ghi rõ. Lớp từng bị cảnh báo mà tự xuống sau khi xóa lớp chắn thì có thể lệch, dòng trạng thái nhắc xem lại. Nối hai đoạn của một ảnh khi vùng che đang ẩn nằm giữa chúng thì lúc hiện lại, vùng che có thể nằm dưới ảnh, như bản `6fd0025` | Vùng che nằm nguyên chỗ trên ảnh hoặc video ở mọi thời điểm |
| v1.0, xuất bằng FFmpeg 8.0.1 của gói Windows | 185 dự án mẫu gồm bộ lọc, tốc độ, bỏ khoảng lặng, bỏ lời, chuyển cảnh, phụ đề, giọng, lớp và hiệu ứng, mỗi dự án xuất bằng cả hai bản FFmpeg rồi so hình, tiếng, số khung và độ dài. Chữ có dòng trống, nhiều dòng, biểu tượng cảm xúc | macOS, FFmpeg 7.1.1 và 8.0.1 dựng từ mã nguồn | Bản `6fd0025` với FFmpeg 8.0.1: tiếng của khoảng lặng và lời đã bỏ vẫn còn nên lệch với hình, chữ kiểu gốc có đổi cỡ làm hỏng cả lần xuất, chữ có kiểu và phụ đề xỉn màu, chữ nhiều dòng có ô vuông ở cuối dòng. Với mọi bản FFmpeg: chữ kiểu gốc bắt đầu bằng dòng trống thì biến mất, và trên macOS, Linux một lần xuất bị sập giữa chừng vẫn báo xong | Đã sửa cả sáu lỗi, không cần biết máy có bản FFmpeg nào. Hai bản FFmpeg cho cùng tiếng, số khung và độ dài ở cả 185 dự án. Hình của 159 dự án giống nhau, 26 dự án còn lại lệch trung bình dưới 1 mức trên 255. Chữ kiểu gốc không còn hiện ô vuông thay cho ký tự phông Arial không có, bản xuất bỏ trống chỗ đó còn xem trước vẫn hiện ký tự. Chưa chạy trên máy Windows |
