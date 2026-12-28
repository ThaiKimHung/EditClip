# LumaCut Web Local 0.9-preview

## Mở web

Mở [http://127.0.0.1:47831/](http://127.0.0.1:47831/) trong trình duyệt trên máy này. Hãy lưu địa chỉ vào dấu trang. Dịch vụ chỉ lắng nghe trên máy tính hiện tại. Không có máy chủ công cộng hoặc dịch vụ API trả phí.

Sau khi khởi động lại Windows hoặc bấm **Tắt web**, chạy **Mo-Web.cmd** một lần để khởi động dịch vụ và mở trang. Đóng tab không làm dịch vụ dừng. Ứng dụng không thêm bất kỳ mục tự chạy nào khi đăng nhập. Dùng **Tắt web** để dừng hẳn sau khi hoàn tất công việc. Dùng một phiên biên tập tại một thời điểm.

Khi chuyển máy, giải nén toàn bộ ZIP vào thư mục cho phép ghi trên Windows x64. Giữ nguyên các thư mục bin, ai, node_modules và src. Không cần cài Node.js. Ứng dụng cần CPU x64, .NET Framework và trình duyệt. Mô hình được đóng gói sẵn. Bản thử nghiệm chưa ký số.

## Tự động hóa 1.0 (đang thử nghiệm)

Phần này chưa được thử với video thật trên Windows. Hãy chạy một video ngắn trước khi dùng cho lô lớn.

- **Kênh.** Mở **Tự động hóa**, thêm kênh TikTok, Reels hoặc Shorts, chọn preset mặc định và preset theo loại nội dung. Ứng dụng ước đoán loại nội dung từ lời thoại và khuôn mặt nên có thể sai. Mức 180, 90 và 60 giây là giá trị đặt sẵn, không phải giới hạn chính thức của nền tảng.
- **Xuất cho nhiều kênh.** Chọn các kênh phía trên nút **Xếp hàng & xuất theo điểm**. Mỗi video cho mỗi kênh là một tác vụ riêng. Tên tệp có tên kênh. Ứng dụng không tự đăng video.
- **Theo dõi thư mục.** Dán đường dẫn đầy đủ của thư mục. Video được nhập khi dung lượng và thời điểm sửa đứng yên khoảng 10 giây, sau đó vào hàng đợi chứ không hiện trong danh sách nguồn của dự án. Tệp gốc được giữ nguyên và một bản sao nằm trong Media. Muốn ngừng tạm thời, dùng **Tắt theo dõi**. Xóa rồi thêm lại sẽ xét lại toàn bộ, chỉ bỏ qua video có tác vụ cùng thiết lập đang chờ, đang chạy hoặc đã hoàn tất còn trong hàng đợi.
- **Hàng đợi.** Đặt ưu tiên, giờ bắt đầu, khung giờ chạy, dựng bằng CPU và dung lượng trống tối thiểu. Các thiết lập này áp dụng riêng cho từng dự án.
- **Tác vụ bị ngắt.** Sau khi mở lại, bấm **Tiếp tục**. Ứng dụng dùng lại kết quả phân tích và các clip đã xuất xong nếu video nguồn và thiết lập không đổi.
- **Bản nháp.** Chỉnh sửa chưa lưu được giữ trong trình duyệt. Khi mở lại dự án, chọn khôi phục hoặc mở thành dự án riêng nếu dự án đã được sửa ở nơi khác.
- **Thống kê.** Xem số lượt, tỷ lệ lỗi, thời gian và dung lượng theo preset, theo kênh. Lượt bị ngắt do tắt dịch vụ không có trong lịch sử.
- **Sao lưu.** Ngoài Projects, Media và Renders, hãy giữ thêm Voices, Channels.json, Watch.json và History.jsonl.

## Dựng phim nâng cao 1.0 (đang thử nghiệm)

Các chức năng dưới đây đã qua bài thử tự động trên macOS, chưa thử với video thật trên Windows. Dự án cũ mở lại vẫn giữ nguyên kết quả nếu bạn không dùng các mục mới.

### Đoạn video gốc

- **Tốc độ, khung hình, màu.** Chọn đoạn trong **Trình dựng**, chỉnh ở bảng **Điều chỉnh**: tốc độ 0,25 đến 4 lần, phóng to, vị trí, xoay, lật, độ sáng, tương phản, bão hòa, nhiệt độ màu. Phía trên khung xem có tám tỷ lệ và kiểu **Vừa khung**, **Lấp đầy** hoặc **Nền mờ**.
- **Đường cong tốc độ.** Bấm **Đường cong** trong mục Tốc độ, chọn mẫu như Montage, Anh hùng hoặc Đạn bay, rồi kéo các điểm để chỉnh. Có thể chọn điểm và dùng phím mũi tên. Khi tách hoặc cắt đoạn, mỗi cảnh giữ gần đúng tốc độ cũ. Khung xem trước đổi tốc độ gần đúng, tệp xuất mới khớp từng khung. Lớp video, clip ghép và lớp âm thanh trong **Dựng nhiều lớp** cũng có đường cong, xem bước 5 của phần dựng nhiều lớp.
- **Chuyển động mượt.** Chỉ có tác dụng với đoạn chậm hơn 1×. Khung xem trước chưa làm mượt, hãy xem ở tệp xuất. Cảnh chuyển động nhanh có thể bị méo.
- **Chống rung.** Chọn mức rồi bấm **Chống rung đoạn này**. Ứng dụng xử lý cả tệp nguồn, tạo một bản mới trong Media và hơi phóng to để giấu viền. **Dùng lại bản gốc** đổi về tệp cũ. Nếu tải lại trang giữa chừng, chờ báo xong rồi bấm lại nút này để dùng bản vừa tạo.
- **Màu sắc.** 21 bộ màu cho video gốc, có Da hồng hào, Món ngon, Thiên nhiên, Cam xanh điện ảnh, Phim nhựa, Đêm neon, giống bộ màu của lớp phủ.
- **Chuyển cảnh.** Có 49 kiểu chia thành 5 nhóm. Khi phát chỉ thấy mờ dần, bấm **Xem thử chỗ nối** để dựng nhanh vài giây đúng kiểu đã chọn, không gồm nhạc nền và lớp phủ. Đoạn có đường cong tốc độ hoặc bám khuôn mặt phải dựng cả đoạn nên lâu hơn. **Dùng cho mọi chỗ nối** áp dụng cùng kiểu và thời lượng cho cả video.

### Cắt theo lời thoại

Tạo phụ đề trước, sau đó mở thẻ **Lời thoại**. Bôi chọn các từ rồi xóa, phần video tương ứng được bỏ khỏi bản dựng và có thể khôi phục. Có thể cắt mọi từ đệm hoặc các khoảng lặng dài. Hình, tiếng, phụ đề và nhạc được tính lại cùng nhau. Mốc từ do Whisper ước lượng, nên hãy nghe lại chỗ cắt vì có thể còn sót một chút âm của từ đã xóa.

### Phụ đề

- Chọn mẫu ở **Tự động**, mục **Kiểu phụ đề**, rồi chỉnh phông, cỡ, màu, viền, nền, vị trí, số từ và hiệu ứng. Tiêu đề có thể dùng kiểu riêng. AI Clips cũng có ô **Kiểu phụ đề** và lưu theo preset.
- **Nhập SRT / VTT** thay phụ đề hiện có hoặc thêm thành lớp, tối đa 200 dòng khi thêm thành lớp. Có thể tải về .SRT, .VTT và .TXT.
- Trong từng dòng có thể sửa lời, tách, gộp và đổi mốc. **Thay tất cả** sửa một từ sai trên toàn bộ phụ đề.
- **Tạo phụ đề toàn bộ** hỏi lại trước khi thay phụ đề đang có.
- Kiểu phụ đề chọn ở AI Clips chỉ được chuyển sang khi trình dựng chưa có clip hoặc chưa chỉnh kiểu riêng.

### Dựng nhiều lớp

- Chọn nhiều lớp bằng Shift hoặc Ctrl, sao chép, dán, dán thuộc tính, nhân đôi. Phím **Q** và **W** bỏ phần bên trái hoặc bên phải đầu phát, **M** đặt mốc. Bấm **?** để xem toàn bộ phím tắt.
- **Nhóm** (Ctrl+G) để di chuyển, sao chép và xóa nhiều lớp cùng lúc, **Bỏ nhóm** (Ctrl+Shift+G) để tách ra. Giữ Alt khi bấm để chỉ chọn một lớp trong nhóm. Co giãn, xoay và bảng thuộc tính chỉ áp dụng cho lớp đang hiện.
- **Lớp điều chỉnh** đổi màu, làm mờ, làm tối bốn góc hoặc áp LUT cho mọi thứ nằm dưới nó, kể cả video gốc và phụ đề của video gốc. Lớp nằm trên không đổi. LUT hiện ngay khi xem nhanh nhưng màu là gần đúng, bấm **Dựng thử MP4** để xem màu chính xác.
- **Nhãn dán, hình khối** có 53 hình vẽ sẵn: mũi tên, khung, khoanh tròn, bong bóng thoại, dấu đúng sai, biểu tượng cảm xúc, nút Đăng ký, Theo dõi, Giảm giá… Bấm **＋ Nhãn dán, hình khối**, gõ để tìm (không cần dấu), chọn màu nếu muốn rồi bấm vào hình. Sau khi thêm, đổi màu ở bảng bên phải. Nhãn dán là một lớp hình nên dùng được keyframe, hiệu ứng vào ra, đổ bóng và **Bám theo vật thể**. Mọi hình do LumaCut tự vẽ, không cần tải thêm.
- **Nhãn dán động** là nhóm 12 hình chuyển động trong cùng kệ: tim đập, mũi tên nhấp nháy, chuông rung, pháo giấy, lấp lánh, ngọn lửa, sóng âm, vòng tải, bấm nút đăng ký, ngón tay chạm, bong bóng đang gõ và dấu đúng được vẽ dần. Bấm vào hình để thêm, chờ vài giây để ứng dụng dựng thành video trong suốt. Lớp dài 4 giây, có thể kéo dài tới 12 giây trở lên vì hình tự lặp lại. Đổi màu ở bảng bên phải như nhãn dán tĩnh. Nếu máy bật giảm chuyển động, hình trên kệ đứng yên, video vẫn chuyển động.
- **Hiệu ứng động** gồm Rung máy, Giật zoom theo nhịp, Phóng dần vào, Lắc nghiêng, Chớp sáng, Lệch màu RGB, Nhiễu glitch, Hạt phim và Băng VHS. Bấm **＋ Hiệu ứng động**, đặt lớp vào đoạn cần nhấn, rồi chọn **Kiểu**, **Mức độ** và **Nhịp** ở bảng bên phải. Hiệu ứng tác động lên mọi thứ nằm dưới lớp này, còn lớp ở trên đứng yên. Nhịp tính bằng số lần mỗi giây: nhạc 120 BPM là 2. Khung hình được phóng nhẹ khi rung hay lắc để không lộ viền đen. Chớp sáng giới hạn 3 lần mỗi giây vì chớp nhanh có thể gây hại cho người nhạy cảm với ánh sáng. Khi **Cường độ** của lớp chớp có mốc, mỗi lần chớp giữ một cường độ từ lúc bắt đầu.
- **Che mờ vùng** làm mờ hoặc phủ ô vuông lên mặt người, biển số hay một vùng bất kỳ. Bấm **＋ Che mờ vùng**, kéo vùng tới chỗ cần che, đổi cỡ bằng các góc. Có hình tròn và chữ nhật, viền mềm, mức ô vuông. Nếu thứ cần che di chuyển, dùng **Bám theo vật thể** bên dưới. Hãy xem lại cả đoạn trước khi đăng vì vùng che có thể lệch khi vật khuất hoặc quay đi. Vùng che tự nằm dưới hiệu ứng động để đi cùng hình. Nếu nó đang hoặc từng che một lớp ảnh, video thì LumaCut không tự đưa nó xuống dưới lớp ảnh, video nào, mà giữ nguyên chỗ và nhắc bạn. Muốn che một lớp nằm trên hiệu ứng, bấm **↑ Lên** cho tới khi vùng che nằm trên lớp đó.
- **Bám theo vật thể** cho chữ, hình hoặc video di chuyển theo một vật trong video gốc. Chọn lớp, đặt đầu phát chỗ thấy rõ vật, bấm **Chọn vật thể…**, kéo khung bao quanh vật rồi bấm **Bám theo**. Nên chọn chỗ có góc cạnh và nhiều chi tiết. Bật **Đổi cỡ theo vật thể** hoặc **Xoay theo vật thể** trước khi bấm nếu muốn lớp lớn nhỏ hay xoay cùng vật. Khi xoay theo, lớp quay quanh vật như được dán lên nó, kể cả nhiều vòng. Vật tròn đều như quả bóng một màu không cho biết góc xoay. Lớp dài tối đa 2 phút. Khi vật bị che quá 1 giây hoặc video chuyển cảnh, lớp đứng yên ở vị trí cuối. Nếu sau đó bạn dời lớp sang lúc khác, cắt hoặc đổi tốc độ video gốc, bấm **Bám lại**. **Bỏ bám** giữ lớp ở vị trí đang thấy, góc đang thấy, độ mờ, chuyển động xoay và thay đổi cỡ bạn đã đặt vẫn còn.
- Kéo, co giãn và xoay lớp ngay trên hình. Bật lưới hoặc **Vùng an toàn** của TikTok, Reels, Shorts để tránh nút che chữ. Vùng này chỉ gần đúng.
- Lớp hình có hiệu ứng vào và ra, cắt, lật, mặt nạ, phông xanh, chế độ hòa trộn, viền, bóng và chỉnh màu. Lớp chữ có mẫu, hiệu ứng từng chữ và kiểu tự lưu.
- Lớp tiếng có tăng giảm dần, điểm âm lượng, lọc ồn, làm rõ giọng, đổi giọng và tìm nhịp. **Thu âm** ghi lời đọc từ micro và tự hạ nhạc nền trong lúc lớp đó phát.
- Lọc ồn, đổi giọng và cân bằng độ lớn chỉ nghe được sau khi bấm **Dựng thử MP4**.

- **Công cụ cắt** (phím **B**) tách lớp tại chỗ bạn bấm, phím **A** hoặc Esc về công cụ chọn. Giữ Ctrl khi kéo lớp để tạo bản sao. Đang kéo mà bấm **Esc** (vẫn giữ chuột) thì thao tác được hủy và mọi thứ trở lại như trước khi kéo. **[** và **]** chọn các lớp trước hoặc sau đầu phát. **Xem theo chuột** cho hình chạy theo con trỏ trên timeline.
- **Clip ghép** gộp nhiều lớp thành một. Chọn các lớp rồi bấm **Tạo clip ghép** (Alt+G). Bấm đúp vào clip để mở, sửa xong bấm **Ghép lại**. Trong clip ghép, lớp hòa trộn chỉ hòa với các lớp bên dưới nó trong clip, chỗ không có lớp nào thì hiện như bình thường. Lớp điều chỉnh, che mờ và hiệu ứng động chỉ tác động lên các lớp trong clip. Riêng **Chớp sáng** phải để ngoài clip ghép, để LumaCut giữ được giới hạn 3 lần chớp mỗi giây.
- **Nhiều timeline** nằm ở các thẻ phía trên. Mỗi timeline có đoạn, lớp, mốc, vùng xuất và thông số xuất riêng, còn tư liệu dùng chung. Đổi timeline sẽ xóa các bước hoàn tác.
- **Mặt nạ** có hình tròn, chữ nhật, đường thẳng, **Vẽ bằng bút**, **Tô bằng cọ** và **Chữ**. Với bút và cọ, bấm **Vẽ mặt nạ…** để vẽ ngay trên hình. **Mặt nạ màu** giữ phần chỉnh màu chuyên sâu trong một vùng.
- **Chỉnh màu chuyên sâu** gồm HSL theo từng dải màu (bấm **Chấm màu** để lấy dải màu từ hình), đường cong RGB và vòng màu. **Làm mịn da** chỉ làm mịn vùng có màu da. Với video gốc, màu xem nhanh là gần đúng và làm mịn da chỉ thấy khi dựng.
- **Lặp lại** trong **Hiệu ứng vào và ra** cho lớp nhịp đập, đung đưa, bồng bềnh, trôi, rung, nhấp nháy hoặc xoay tròn liên tục.
- **Phông chữ** gồm mọi phông cài trên máy. Mang dự án sang máy khác thì cần cài lại phông đó.
- **Tách giọng và nhạc nền** giữ riêng giọng hoặc nhạc của một lớp hay đoạn. Cần mô hình trong `ai/separate`. **Chuẩn hóa độ to** đưa các lớp tiếng về cùng một mức.
- Bật **Bản xem nhẹ** khi video lớn làm hình xem trước bị giật. Bản xuất vẫn dùng video gốc.
- Kéo vạch giữa các bảng để đổi kích thước. **Đặt lại bố cục** trả về như cũ.

### Phiên bản và mẫu dự án

- Mở **Dự án** rồi bấm **Phiên bản** để xem các bản cũ. Ứng dụng tự giữ bản trước khoảng 10 phút một lần khi bạn sửa. **Lưu phiên bản** giữ một bản đến khi bạn xóa. Khôi phục luôn tạo dự án mới, dự án đang mở không đổi. Phiên bản không chứa video, vì vậy đừng xóa tệp trong Media.
- **Lưu làm mẫu** giữ kiểu, nhịp dựng, chuyển cảnh, lớp phủ và nhạc. Lời thoại đã nhận dạng không được lưu vào mẫu, giọng thu âm chỉ được lưu khi bạn chọn. **Dùng mẫu** cho bạn chọn video mới theo thứ tự rồi tạo dự án mới. Video ngắn hơn chỗ trống sẽ làm đoạn đó ngắn lại.
- Khi sao lưu, giữ cả thư mục Templates.

### Xuất

Chọn MP4 hoặc MOV (H.264 hoặc H.265), WebM (VP9), GIF, MP3 hoặc WAV, từ 480p đến 4K và 24 đến 60 fps. Các mẫu TikTok / Reels / Shorts, YouTube và **Nhẹ để gửi** đặt sẵn thông số.

Để xuất một phần, trong **Dựng nhiều lớp** bấm **I** ở điểm đầu và **O** ở điểm cuối, rồi chọn **Chỉ xuất vùng đã chọn** khi xuất. **Shift+X** bỏ vùng này. Ứng dụng chỉ dựng những đoạn mà phần đã chọn cần, nên xuất một vùng ngắn nhanh hơn xuất cả timeline. Vùng càng nằm về cuối một timeline dài thì càng phải chờ thêm, vì nhạc, lớp và lần nén cuối vẫn chạy qua phần đứng trước.

### Ngôn ngữ, bản mới và dung lượng

- Nút **English** ở cột bên trái đổi giao diện sang tiếng Anh. Tên tệp, tên dự án và chữ trong video giữ nguyên. Báo cáo của `Kiem-tra.cmd` vẫn là tiếng Việt.
- Bấm vào ô **CPU, RAM, GPU** để xem dung lượng, đặt thời gian tự dọn cache và **Kiểm tra bản mới**. Ứng dụng chỉ báo có bản mới, bạn tự tải và cài.

So sánh với CapCut nằm ở [docs/CAPCUT.md](docs/CAPCUT.md).

## AI Studio 0.9

Mở **AI Studio** từ thanh trái của AI Clips. Chọn video trong dự án hoặc bấm **Nhập video**. Studio dùng toàn bộ video nguồn. Nếu chỉ cần lồng tiếng một cảnh đã dựng, hãy nhập MP4 của cảnh đó.

1. Chọn ngôn ngữ gốc rồi bấm **Nhận dạng**. Có thể nhập SRT UTF-8 có mốc tương đối theo video. Với SRT song ngữ, đánh dấu **SRT hai thứ tiếng** trước khi nhập. Dòng đầu là lời gốc, dòng sau là bản dịch.
2. Bấm **Dịch sang tiếng Việt** cho tiếng Anh, Trung, Nhật hoặc Hàn. Đối chiếu tên người, địa danh, số liệu và nghĩa câu. Mô hình dịch từng câu riêng nên có thể nhầm đại từ hoặc ngữ cảnh. Sửa ô bên phải để hiệu đính. Nếu nhận dạng tiếng Việt, ứng dụng điền sẵn lời Việt.
3. Chọn **Giọng**: có 25 giọng nam nữ của ba miền, bấm **▶ Nghe thử giọng** để so sánh. Nhấn **Đọc toàn bộ** hoặc **Đọc lại** trên một câu. Dùng **Nghe** để kiểm tra WAV. Giọng đọc tự điều chỉnh theo thời lượng. **Đọc toàn bộ** đọc lại cả những câu đã đọc bằng giọng khác, còn **Xuất MP4** giữ nguyên chúng, nên bạn có thể dùng hai giọng cho hai người nói. Nếu lời quá nhanh, rút ngắn câu hoặc nới mốc, tránh chồng sang câu sau. Bản dịch và mốc được lưu theo từng nguồn trong dự án.
4. **Tách giọng và nhạc** tạo hai tệp WAV trong kho tư liệu. Hãy nghe thử vì giọng và nhạc có thể còn lẫn nhau. Chọn nhạc đã tách, giảm âm lượng tiếng gốc hoặc tắt nền khi lồng tiếng.
5. Chọn chế độ phụ đề rồi **Tải SRT** hoặc **Xuất MP4**. Khi bật lồng tiếng, ứng dụng dùng lại câu đã tạo và đọc lại câu thay đổi. Khi tắt, phim giữ tiếng gốc. MP4 ghi vào Renders và hiển thị để kiểm tra. Phụ đề được in trực tiếp lên hình nếu đã bật. Kiểm tra font chữ trên máy khi xuất chữ Hán, Nhật hoặc Hàn.

**Nhân bản giọng** tạo giọng đọc mới từ một đoạn ghi âm. Bấm **＋ Nhân bản giọng**, chọn tệp có sẵn trong dự án, nhập tệp khác hoặc thu âm. Tìm chỗ có 3 đến 8 giây chỉ một người nói rõ rồi bấm **Lấy chỗ đang nghe**. Đoạn có nhạc nên được **Tách giọng và nhạc** trước. Chỉ dùng giọng của bạn hoặc của người đã đồng ý. Giọng mới nằm ở nhóm **Của bạn** trong mọi dự án, có thể đổi tên hoặc xóa, và chỉ lưu trên máy này. Xóa giọng không xóa tệp mẫu trong Media. Hãy nghe thử trước khi dùng, vì giọng mới có thể chưa giống hẳn.

**Giọng đọc** tạo WAV từ văn bản tiếng Việt ngay cả khi chưa có video. **Tóm tắt** chọn các câu tiêu biểu theo ngữ nghĩa, giữ thứ tự và mốc nguồn, ưu tiên lời Việt đã dịch. Nhấn từng mốc để nghe lại, sửa nội dung rồi tải TXT hoặc chuyển sang giọng đọc. Khi sửa lời hoặc mốc nguồn, cần tạo lại tóm tắt.

### Cài thành phần AI trên máy mới

Các mô hình và chương trình chạy cục bộ được cài riêng với mã nguồn Git. Sau khi có bộ chạy LumaCut cơ bản, xem hướng dẫn [M2M100](ai/translate/INSTALL.md) và [Spleeter](ai/separate/README.md). [Giọng đọc tiếng Việt](ai/voice/README.md) đã nằm sẵn trong mã nguồn. Chỉ bước tải thành phần cần mạng. Nhận dạng, dịch, đọc, tách âm thanh và tóm tắt chạy trên máy.

## Chọn cảnh và làm ảnh bìa 0.8

1. Mở **AI Clips**, nhập video và chọn thời lượng mục tiêu. Với video ngắn, thử 10 hoặc 15 giây. Tắt **Tự xuất** nếu muốn duyệt trước. Nhấn **Phân tích & chấm điểm** để áp dụng bộ điểm mới. Dự án cũ giữ các kết quả cũ đến khi bạn phân tích lại.
2. Mở **Điểm nhấn** để xem câu đại diện chủ đề, mốc nguồn, nhận xét về khả năng xem riêng và từng phần điểm. Nhấn **Mở đầu**, **Cao trào** hoặc **Kết thúc** để nghe từ mốc đó. Khi thiếu lời rõ, ứng dụng dùng dấu hiệu hình và tiếng. Cảm xúc, tranh luận và tiếng cười được ước lượng từ lời và chú thích Whisper, có thể bỏ sót.
3. Khi có câu hỏi phù hợp ở giữa cảnh, mở **Gợi ý đổi thứ tự** để nghe từng đoạn theo thứ tự mới. **Duyệt và thêm vào trình dựng** nối các đoạn vào cuối timeline và giữ mốc tệp gốc. Hãy kiểm tra ngữ cảnh trước khi xuất. Bản xuất hàng loạt từ AI Clips luôn giữ thứ tự lời gốc.
4. Với video có hai người, chọn 9:16, Lấp đầy và bám mặt trước khi phân tích. Khi có hai khuôn mặt ổn định, ứng dụng gợi ý **Chia đôi**. Bấm nút để bật riêng cho cảnh này, người bên trái ở trên và người bên phải ở dưới. Nếu chưa có dữ liệu mặt, nút dùng tâm hai nửa khung. Kiểm tra bằng **Xem bản dựng**.
5. Bấm **Ảnh bìa**. Ứng dụng so độ rõ và sáng của các khung mẫu, ưu tiên vùng gần cao trào. Chọn ảnh hoặc kéo thanh thời gian, sửa chữ, thu phóng và dịch vùng hiển thị. **Lưu bố cục** giữ thiết lập cho cảnh. **Tải JPG** tạo ảnh riêng theo tỷ lệ đang chọn và lưu bố cục. Ảnh bìa dùng khung nguồn và được tải riêng với MP4.
6. Để chọn B-roll theo hình ảnh, nhập kho và bật **Tự chèn B-roll** trước khi phân tích. Trong **Chỉnh sửa**, xem nhãn hình hoặc lý do chọn tệp. Khi đổi kho, hãy phân tích lại. Mô hình chỉ xem tối đa ba khung mỗi video nên có thể bỏ sót cảnh ngắn.

Các bước này chạy trên máy, không cần tài khoản hoặc API bên ngoài.

## Dựng nhiều lớp 0.7

1. Mở **Trình dựng**, nhập video gốc hoặc đưa các cảnh từ AI Clips sang. Sắp xếp thứ tự, cắt video gốc và chọn tỷ lệ khung hình trước. Nhấn **Dựng nhiều lớp** cạnh nút Dự án mới.
2. Đặt đầu phát rồi kéo tệp vào cửa sổ, chọn **Nhập hình, video, nhạc** hoặc thêm tư liệu có sẵn. Hỗ trợ ảnh PNG, JPEG, WebP. WebP động được đổi thành video khi nhập, giữ nguyên phần trong suốt. Tệp WebP động tối đa 100 MB, mỗi khung hình bằng 2560×1440 điểm ảnh, 2000 khung hình và 10 phút. Nút **Chữ** và **Phụ đề** tạo lớp có nội dung sửa được bên phải. Lớp ở trên che lớp ở dưới. Cuộn xuống để thấy hàng video gốc.
3. Kéo thân lớp để di chuyển, kéo hai cạnh để chỉnh độ dài. Giữ Alt để tạm bỏ căn mốc. **Tách** cắt lớp tại đầu phát. **Nối** ghép hai đoạn liền nhau, cùng nguồn, thuộc tính và hướng phát. Dùng các biểu tượng đầu hàng để khóa, ẩn hoặc tắt tiếng. Chọn **Vừa khung** để xem toàn bộ. Ctrl+Z hoàn tác, Space phát hoặc dừng.
4. Muốn tạo chuyển động, chọn lớp, đặt đầu phát ở mốc đầu và nhấn **Thêm keyframe**. Tua đến mốc sau rồi đổi vị trí X/Y, độ rộng hoặc cỡ chữ, góc xoay hoặc độ mờ. Trình dựng tự thêm mốc mới và nội suy giữa hai mốc.
5. Bảng bên phải có hiệu ứng màu, LUT 3D dạng .cube, chuyển cảnh mờ hoặc trượt, tốc độ 0,25–4× và đảo ngược. Thao tác tốc độ và đảo ngược áp dụng cho lớp video hoặc âm thanh đã thêm. Bấm **Đường cong** trong mục Phát lại để tốc độ thay đổi trong lớp, với các mẫu và cách kéo điểm như ở video gốc. Lớp dài ra hoặc ngắn lại theo đường cong, keyframe và điểm âm lượng đi theo đúng cảnh của chúng. Nếu lớp dài quá cuối video, phần nguồn dư được bỏ bớt. Với lớp đảo ngược, đường cong hiện theo chiều phát. **Tốc độ đều** bỏ đường cong và giữ nguyên độ dài lớp. Nên tách đoạn ngắn trước khi đảo ngược vì FFmpeg cần giữ đoạn trong RAM.
6. Chọn lớp ảnh hoặc video và bấm **Xóa nền AI**. Mô hình U²-NetP chạy ngoại tuyến trên CPU, tạo bản PNG hoặc WebM trong suốt 30 fps trong Media và giữ tệp gốc. Video giữ âm thanh nếu có. Kiểm tra mép tóc, vật mảnh và cảnh chuyển động nhanh. Nên thử đoạn ngắn trước.
7. **Dựng thử MP4** xử lý toàn bộ timeline theo thiết lập xuất, có thể mất thời gian. Xem nhanh trong trình duyệt chỉ mô phỏng màu, LUT và chuyển động, không phát tiếng ngược. **Xuất MP4** lưu phim ghép vào Renders. Hỗ trợ 720p, 1080p và 2160p, 30 hoặc 60 fps. Đoạn có cắt khoảng lặng hoặc zoom tự động có thể dùng lại khung 30 fps khi xuất 60 fps.

Thời lượng gốc giới hạn các lớp. Đổi độ dài hoặc thứ tự video gốc sau khi thêm lớp có thể làm lệch mốc vì lớp phủ giữ thời điểm tuyệt đối. Khi quay về trình dựng cơ bản, màn hình chỉ hiển thị phần gốc. Mở lại **Dựng nhiều lớp** để xem bố cục đầy đủ. Dự án có lớp phủ xuất thành một phim ghép.

## Dự án và không gian làm việc 0.6

- Nếu dịch vụ cũ đang chạy, chờ xuất xong, bấm **Tắt web**, rồi mở lại bằng **Mo-Web.cmd**. Lần đầu chạy, ứng dụng sao chép dữ liệu từ Project.json và Queue.json vào Projects. Hai tệp cũ được giữ nguyên. Khi sao lưu, giữ cả Projects, Media và Renders.
- Mở **Dự án** ở thanh trái để tạo, đổi tên, nhân bản hoặc lưu trữ. Bản nhân đôi dùng chung tệp nguồn, sao chép preset và có hàng đợi trống. Muốn khôi phục, chọn **Xem kho lưu trữ**. Luôn giữ ít nhất một dự án hoạt động.
- Chờ **Đã lưu** trước khi đóng. Trình duyệt ghi nhớ dự án vừa mở. Nếu hai tab cùng sửa, tab dùng dữ liệu cũ sẽ báo **Chưa lưu**. Trong trình dựng, dùng **Lưu bản sao** để giữ thay đổi trước khi tải lại. **Nhập JSON** tạo dự án riêng. Nếu thiếu nguồn, mở **Dự án**, chọn **Liên kết lại** và chọn đúng tệp gốc.
- Dùng **Tổng quan** để xem thông tin dự án. Trong kho tư liệu, tìm theo tên hoặc lọc theo loại. Nhấn **F** để chuyển chế độ toàn màn hình, **Space** để phát hoặc dừng và **← / →** để tua 5 giây.
- Bấm vùng **CPU / RAM / GPU** để xem VRAM và dung lượng trên toàn bộ dự án. GPU cần NVIDIA SMI. Kiểm tra danh sách trước khi dọn cache. Các dự án dùng chung video sẽ cần phân tích lại sau khi dọn.

## Mới trong 0.5 • Dựng tự động và hàng đợi

### Chạy thử một video trước

1. Thêm video chính vào **Video nguồn**. Dùng **Thêm B-roll** cho các video minh họa riêng. Nhập từ khóa cho từng tệp, chẳng hạn “cà phê, quán, pha chế”.
2. Ở **Tinh gọn lời thoại**, đặt thời lượng im lặng tối thiểu. Mặc định là 0,7 giây. Chỉnh danh sách từ đệm, ngăn cách bằng dấu phẩy. Nên bắt đầu bằng “ừm, ờ, ờm”. Đừng đưa từ có thể đổi nghĩa câu vào danh sách.
3. Bật **Tự chèn B-roll**, nhập số giây mỗi cảnh. Chọn zoom, âm lượng hiệu ứng và kiểu chuông hoặc pop. Nếu muốn duyệt trước, bỏ chọn Tự xuất rồi chọn **Phân tích & chấm điểm**.
4. Chọn cảnh, mở **Chỉnh sửa**. Dấu chọn nghĩa là phần đó sẽ bị bỏ. Bỏ dấu chọn để giữ đoạn, hoặc bấm mốc bên cạnh để nghe lại nguồn. Thời điểm phần định cắt tính từ đầu clip gốc. Mốc B-roll, zoom và âm thanh tính trên clip đã cắt.
5. Màn hình phát nhanh dùng bản nguồn để chỉnh mốc. Bấm **Xem bản dựng** để tạo video thử có đủ cắt, lớp minh họa, chữ, zoom và tiếng. Lần xem tiếp theo thay thế Preview.mp4. Bấm **Xuất hàng loạt** để lưu MP4 và ZIP riêng.

Bộ dò âm lượng dùng khung 20 mili giây, có chừa khoảng thở ở hai đầu. Video không tiếng không bị cắt trắng. Từ đệm chỉ bị bỏ khi khớp danh sách và có mốc từ trong lời nhận dạng. Độ chính xác phụ thuộc Whisper và độ ồn. Có thể lọt từ đệm hoặc cắt nhầm. Mốc hình, tiếng và phụ đề được tính lại cùng nhau. Bản JSON kèm ZIP ghi mốc cắt, tên B-roll, thời điểm hiệu ứng và lời sau biên tập. Tiêu đề và bài đăng vẫn dựa trên nội dung phân tích ban đầu.

B-roll dùng kho video bạn chọn trên máy. MobileNetV2 và màu chủ đạo cung cấp nhãn để so với lời thoại. Ứng dụng cũng xét từ khóa và tên tệp, sau đó luân phiên khi không khớp. B-roll lấp đầy khung và không thay thế tiếng nguồn. Mỗi đoạn có tối đa 8 lần chèn. Zoom ưu tiên điểm nhấn hoặc chuyển về phần đầu nếu B-roll che điểm nhấn. Nếu thiếu điểm nhấn thì dùng vị trí khoảng hai phần ba đoạn. Hiệu ứng âm thanh được tổng hợp tại máy.

### Lưu và sử dụng preset

- Đặt tùy chọn rồi chọn **Lưu preset**. Đặt lại cùng tên để cập nhật sau khi xác nhận. Chọn trong danh sách để áp dụng, hoặc dùng **Xóa**.
- Preset lưu ngôn ngữ, chủ đề, khung hình, ngưỡng, kiểu phụ đề và thiết lập tự động. Video nguồn cùng kho B-roll thuộc dự án, không đi theo preset. Khi chuyển dự án, thêm lại B-roll nếu cần.
- Chọn **Xếp hàng & xuất theo điểm** để tạo một tác vụ cho mỗi video nguồn đã đánh dấu. Tác vụ dùng thiết lập tại thời điểm xếp hàng, phân tích và tự xuất các đoạn đủ điểm dù chưa bật Tự xuất. Không đi qua bước duyệt từng đoạn. Muốn kiểm tra thủ công, dùng Phân tích & chấm điểm.
- Mở **Hàng đợi** để xem tiến độ, ưu tiên, hủy hoặc thử lại tác vụ. Tạm dừng có hiệu lực sau video đang chạy. Thử lại bắt đầu từ video đó, có dùng lại dữ liệu đã phân tích. Có thể mở danh sách và tải ZIP từng nguồn. Dọn lịch sử chỉ bỏ thông tin hoàn thành, đã hủy hoặc không đạt điểm, giữ các tệp đã xuất.
- Chạy tuần tự để hạn chế chiếm RAM và GPU. Đóng tab được, nhưng máy cần đang thức và dịch vụ web còn chạy. Hàng đợi và preset được lưu theo từng dự án trong Projects. Nếu máy dừng giữa chừng, khởi động web và bấm Tiếp tục. Với video trên 10 phút, các phần nhận dạng 10 phút đã hoàn thành được lưu để dùng lại. Bước dựng dở phải chạy lại. Không chuyển hoặc xóa Media khi đang có tác vụ. Tệp đã xuất trước khi hủy có thể vẫn còn.
- Để phân tích thủ công hoặc xem bản dựng thử khi đang có tác vụ nền, tạm dừng hàng đợi và chờ tác vụ hiện tại kết thúc.

### Kiểm thử 0.5

Video kiểm thử 10 giây có khoảng im lặng 2 giây và mốc từ đệm mẫu 0,5 giây xuất thành MP4 khoảng 7,79 giây. Đã kiểm tra màu hình B-roll và mốc phụ đề sau cắt. Đã thử khởi động lại máy chủ thử nghiệm khi hàng đợi tạm dừng, áp dụng preset và đóng tab trong khi xử lý. Hai tác vụ dùng hai bản sao cùng tệp 60 phút và bản nhận dạng cũ đã hoàn thành lần lượt, mỗi tác vụ xuất một phim dọc H.264/AAC. Bài thử dài dùng lại lời thoại lưu trước, không đo thời gian nhận dạng từ đầu hay độ chính xác lọc từ đệm ngoài thực tế.

## Bốn tính năng trong bản 0.4

1. **Điểm nhấn**. Chọn thẻ đề xuất rồi bấm Mở đầu hoặc Cao trào để phát từ mốc đó. Các nút và ô Vào, Ra đều dùng thời gian nguồn. E5 so sánh từng cụm câu với các mẫu câu hỏi, kết quả, xung đột và cảm xúc. Thuật toán kết hợp nghĩa, mức thay đổi chủ đề, cường độ tiếng và dấu hiệu ngôn ngữ. Nếu chưa đủ bằng chứng thì bỏ qua mốc cao trào. Không có dữ liệu mạng xã hội trong phép chấm điểm.
2. **Người đang nói**. Chọn 9:16, Lấp đầy, AI bám khuôn mặt và Ưu tiên người đang nói trước khi bấm Phân tích. Trên cảnh có nhiều người, thuật toán dùng UltraFace, các điểm môi từ FaceMesh và âm lượng để ước tính người nói. Hệ thống giảm đổi khung đột ngột và ưu tiên giữ mặt cũ khi tín hiệu yếu. Người cười, nhai, hát, lồng tiếng hoặc nhiều người nói cùng lúc có thể làm lệch kết quả. Với đoạn đối đáp nhanh, khung có thể đổi trễ. Tắt ưu tiên người nói để chỉ bám mặt hoặc tắt lấp đầy để giữ cả nhóm.
3. **Phụ đề karaoke**. Bật Chèn phụ đề và chọn vàng, xanh ngọc hoặc hồng. Mỗi cụm hiển thị tối đa năm từ, tô màu từ hiện tại. Có thể chọn Cả dòng để tắt hiệu ứng. Whisper cung cấp mốc âm tiết để ghép thành từ. Khi mốc không đủ hoặc bạn sửa số lượng từ, ứng dụng ước lượng theo độ dài chữ. Phụ đề được ghi trực tiếp lên phim. Chọn Chỉnh sửa để sửa nội dung trước khi xuất.
4. **Bài đăng**. Chọn tiêu đề, chỉnh mô tả và hashtag rồi bấm Sao chép bài đăng. Qwen viết nháp từ lời thoại. Nếu kết quả không đạt bộ lọc, ứng dụng dùng trích đoạn hoặc gợi ý theo mốc. Hashtag lấy từ chủ đề và từ khóa trong nội dung. Xuất hàng loạt tạo MP4, JSON và tệp Bai-dang-….txt trong Renders. Có thể tải riêng nội dung hoặc ZIP. Không có thao tác tự đăng.

Với dự án 0.3, hãy lưu bản sao trước khi phân tích lại. Muốn có đủ điểm nhấn, lời thoại theo từ và dữ liệu chuyển người, cần phân tích lại video gốc. Tệp đã xuất trước đó không thay đổi. Việc chỉnh phụ đề hoặc mốc cắt sau phân tích không tự viết lại bài đăng.

Đã kiểm thử trên Edge với video tiếng Việt tổng hợp và [video hội thoại mẫu TalkNet](https://github.com/TaoRuijie/TalkNet-ASD/tree/main/demo). Đã thử chuyển người trên chuỗi tín hiệu mô phỏng trái → phải → trái, so khớp màu phụ đề trong MP4, chỉnh bài đăng, chuyển qua trình dựng và tải tệp. Mẫu ngắn không đủ để ước tính độ chính xác trên mọi podcast. Báo cáo 60 phút trước đó áp dụng cho bản 0.3.

Mô hình bổ sung [FaceMesh ONNX](https://huggingface.co/astaileyyoung/FaceMeshONNX) được lưu trong ai/mesh.onnx. Bản web xử lý tại máy và không gửi video đến nhà cung cấp mô hình.

## Cắt dọc theo khuôn mặt

1. Kéo video vào AI Clips. Chọn **9:16**, bật **Lấp đầy khung hình** và **AI bám khuôn mặt**.
2. Chọn ngôn ngữ, chủ đề và thời lượng. Bấm **Phân tích & chấm điểm**. Để có thể xem lại và sửa tiêu đề trước khi xuất, hãy để **Tự xuất** ở trạng thái tắt.
3. Chọn từng thẻ. Nhấn phát để xem khung dọc di chuyển. Thông tin bên dưới cho biết số khung lấy mẫu phát hiện được mặt. Khi không phát hiện mặt, khung trở về giữa. Tắt lấp đầy nếu muốn giữ toàn bộ hai người đứng xa nhau.
4. Chọn tiêu đề gợi ý hoặc gõ nội dung riêng. Tùy chọn **Hiện tiêu đề trong 3 giây đầu** áp dụng khi xem trước và xuất. Khi tắt, tiêu đề vẫn lưu trong JSON kèm ZIP. Kiểm tra số liệu, tên riêng và lời nhận dạng trước khi đăng.
5. Chọn **Xuất hàng loạt** hoặc **Thêm vào trình dựng**. ZIP và từng MP4 được lưu trong Renders.

UltraFace lấy mẫu 10 lần mỗi giây ở chế độ ưu tiên người nói có âm thanh, 5 lần ở chế độ cơ bản. Thuật toán ưu tiên mặt lớn, rõ, gần vị trí trước, làm mượt chuyển động và nội suy vị trí cho từng khung xuất 30 fps. Ứng dụng không nhận dạng danh tính. Có thể chuyển nhầm người, nhất là khi nhiều khuôn mặt giao nhau hoặc nhân vật quay nghiêng. Chức năng dịch khung theo chiều ngang cho nguồn rộng hơn 9:16. Nếu mở rộng mốc sau khi phân tích, bản xem trước ngoài vùng đã phân tích giữ vị trí biên. Lúc xuất, ứng dụng tính lại đường bám cho khoảng mới.

Qwen 2.5 Instruct 1.5B tạo tiêu đề từ lời thoại ngay trên máy. Ứng dụng ưu tiên câu hỏi ngắn rõ nghĩa khi có và cung cấp các câu trích thay thế. Khi không có lời rõ, ứng dụng dùng mô tả đơn giản theo nhịp hình và thời gian. Tiêu đề gợi ý có thể chưa tự nhiên hoặc sai ý. Một đoạn dài chỉ dùng tối đa 1.000 ký tự đầu làm ngữ cảnh đặt tiêu đề.

## Lưu ý khi thử video dài

Whisper chia âm thanh thành từng phần 10 phút. E5 phân tích lời thoại, sau đó hệ thống tính điểm, theo dõi mặt và tạo tiêu đề cho các cảnh đã chọn. Trong lần chạy đầu, thời gian xử lý có thể kéo dài nhiều phút. Nhập tệp tạo bản sao trong Media. Giữ tab mở cho tới khi hoàn thành xuất tự động. Cần chỗ trống cho bản nguồn, tệp tạm, từng MP4 và ZIP. Dữ liệu phân tích được lưu cục bộ để dùng lại. Tạo dự án mới không xóa dữ liệu cũ. Không xóa Media nếu còn muốn dùng các dự án cũ.

## Mô hình bổ sung

- [UltraFace RFB-320](https://github.com/Linzaer/Ultra-Light-Fast-Generic-Face-Detector-1MB) và licenses/Face-LICENSE.txt.
- [Qwen2.5 1.5B Instruct GGUF Q4_K_M](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF) và licenses/Qwen-LICENSE.txt.
- [llama.cpp b6500](https://github.com/ggml-org/llama.cpp/releases/tag/b6500) và licenses/llama-LICENSE.txt.


## Đặt thông số và xuất phim

1. Kéo một hoặc nhiều video vào trang **AI Clips**. Đánh dấu các nguồn cần phân tích. Ứng dụng đọc toàn bộ nguồn đã chọn, độc lập với các mốc cắt của trình dựng.
2. Chọn ngôn ngữ, thời lượng và số cảnh tối đa cho từng video. Với video tiếng Việt, có thể bắt đầu với 30 giây, 5 cảnh và ngưỡng 55 điểm. Điền chủ đề nếu muốn ưu tiên nội dung cụ thể, chẳng hạn “sai lầm khi mới kinh doanh”.
3. Chọn 9:16 cho video dọc. Tắt **Lấp đầy khung** nếu muốn giữ trọn cảnh. Khi đó hình được giữ nguyên với phần đệm đen.
4. Bật **Tự xuất các cảnh đủ điểm** để phân tích, chấm điểm, cắt và xuất liên tiếp. Để duyệt trước, bỏ chọn mục này và bấm **Phân tích & chấm điểm**.
5. Bấm từng thẻ để xem lại, thay đổi mốc vào và ra theo giây hoặc sửa phụ đề. Điểm và phạm vi phụ đề dựa trên đề xuất ban đầu. Khi kéo dài sang phần khác, đoạn mới thêm có thể chưa có phụ đề. Dùng **Theo ngưỡng**, **Chọn hết** hoặc dấu chọn từng thẻ rồi bấm **Xuất hàng loạt**.
6. MP4 được ghi vào **Renders**. Tên tệp chứa thứ tự và điểm. ZIP gom các MP4, nội dung đăng bài và JSON ghi nguồn, tiêu đề, mốc, điểm, lý do và bản chép lời. Nếu máy thiếu tar.exe, có thể tải riêng từng MP4. Chỉ tải ZIP nếu cần thêm một bản vào Downloads.
7. **Thêm vào trình dựng** nối các cảnh đã chọn vào cuối timeline hiện tại. Có thể sắp xếp, chia, chèn tiêu đề, chỉnh màu, nhạc và xuất phim ghép. Nhấn AI Clips để quay lại.

## Hiểu điểm số

Whisper Base nhận diện lời nói theo các khối tối đa 10 phút. Multilingual E5 Small mã hóa từng đoạn lời thoại và so sánh với nhóm chủ đề, câu hỏi, trải nghiệm, xung đột, cảm xúc, lời dẫn và yêu cầu người dùng. FFmpeg lấy mẫu hai khung hình mỗi giây để đo biến đổi độ sáng giữa các khung và đo mức âm thanh. Hệ thống tạo nhiều khoảng cắt, ưu tiên ranh giới câu, loại đoạn chồng nhau và lọc ý gần trùng cả trong từng nguồn và giữa các video phân tích cùng lượt. Hàng đợi xử lý từng nguồn riêng.

| Yếu tố | Điểm tối đa |
|---|---:|
| Câu mở đầu trong 3 giây | 25 |
| Khả năng giữ chân người xem | 20 |
| Cảm xúc và cao trào | 15 |
| Giá trị nội dung | 15 |
| Tính hoàn chỉnh của câu chuyện | 10 |
| Hình ảnh và âm thanh | 10 |
| Khả năng tạo tương tác | 5 |

Điểm dùng để xếp hạng tương đối giữa các cảnh. Khả năng giữ chân và tương tác là ước lượng, chưa đối chiếu với lượt xem thực tế. Với video ít lời, nên hạ ngưỡng hoặc duyệt thủ công.

## Kiểm tra máy

Bấm đúp **Kiem-tra.cmd** khi ứng dụng chạy lạ hoặc sau khi cập nhật. Tệp này xem cấu hình máy, chương trình, mô hình AI, bộ mã hóa và trang web, rồi chạy các bài thử tự động. Việc này mất khoảng 5 đến 15 phút, không đụng tới dự án của bạn. Nên lưu và đóng LumaCut trước.

Kết quả nằm trong **Bao-cao-kiem-tra.txt** cùng thư mục. Báo cáo không chứa tên dự án hay video, tên tài khoản và thư mục cá nhân được thay bằng ký hiệu. Báo cáo không tự gửi đi đâu. Mục ghi chú là phần tùy chọn máy bạn chưa có, không phải lỗi. Bài thử cần mô hình bạn chưa cài được ghi là chưa thử. Khi cần hỗ trợ, bạn có thể gửi tệp này.

## Lưu trữ và kiểm tra

- Whisper và E5 chạy CPU. Bộ mã hóa ưu tiên card đồ họa (NVIDIA NVENC, rồi Intel QSV, rồi AMD AMF) và chuyển sang CPU nếu lỗi. Bản xuất có âm thanh AAC. AI Clips dùng 30 fps. Tác vụ chạy tuần tự để hạn chế dùng bộ nhớ. Nếu hủy, MP4 đã ghi xong vẫn còn.
- Các video được sao chép hoặc chuyển mã trong Media, cùng dữ liệu AI để phân tích lại nhanh hơn. Thư mục Projects lưu từng dự án. Dự án mới không xóa các bản sao Media hoặc Renders. Mở một phiên chỉnh sửa tại một thời điểm. Đóng trình duyệt khi đã lưu. Dùng nút Tắt web để dừng.
- Kiểm tra lại tên riêng, số và ý nghĩa của tiêu đề, mô tả trước khi đăng.
- Web dùng Node.js, FFmpeg và các chương trình AI trong thư mục bin. Giữ nguyên thư mục này. Để xem nhật ký, có thể chạy bin\node.exe src\server\server.cjs trong thư mục ứng dụng.

## Thành phần

Mã nguồn nằm trong src, chia ba thư mục: src/server chứa dịch vụ Node (server.cjs, dựng engine.cjs, tính điểm rank.cjs và story.cjs, bám mặt face.cjs và speaker.cjs, tạo tiêu đề highlights.cjs, lồng tiếng dubbing.cjs, hàng đợi queue.cjs, tự động hóa automate.cjs, watch.cjs, channels.cjs và history.cjs); src/web chứa giao diện (studio.html, studio.css, studio.js và trình dựng phụ index.html, app.css, app.js); src/shared chứa mã dùng chung cho cả trình duyệt và dịch vụ (phụ đề words.js và subtitles.js, auto.js, timeline.js, inspector.js). Trình khởi động là Mo-Web.cmd ở thư mục gốc, kiểm thử nằm trong tests, giấy phép bên thứ ba nằm trong licenses.

- [Whisper.cpp 1.7.6](https://github.com/ggml-org/whisper.cpp/releases/tag/v1.7.6) và [Whisper Base](https://huggingface.co/ggerganov/whisper.cpp/blob/main/ggml-base.bin). Xem licenses/Whisper-LICENSE.txt và licenses/Model-LICENSE.txt.
- [Multilingual E5 Small](https://huggingface.co/intfloat/multilingual-e5-small), [bản ONNX](https://huggingface.co/Xenova/multilingual-e5-small), ONNX Runtime 1.22.0 và Hugging Face Tokenizers 0.2.0. Xem ai/E5-model-card.md và licenses/ONNX-LICENSE.txt.
- [FFmpeg 8.0.1 Essentials](https://github.com/GyanD/codexffmpeg/releases/tag/8.0.1), [mã nguồn](https://ffmpeg.org/releases/ffmpeg-8.0.1.tar.xz), xem LICENSE.
- [Node.js 26.13.0](https://nodejs.org/dist/v26.13.0/), xem licenses/Node-LICENSE.txt.



