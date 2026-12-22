# Tách giọng với Spleeter 2 stems

Hai mô hình FP16 được chuyển đổi từ [Spleeter của Deezer](https://github.com/deezer/spleeter) qua [Sherpa-ONNX](https://github.com/k2-fsa/sherpa-onnx/releases/tag/source-separation-models). Giấy phép MIT của Spleeter nằm trong [LICENSE.txt](./LICENSE.txt). [Cấu hình gốc](https://github.com/deezer/spleeter/blob/master/spleeter/resources/2stems.json) dùng âm thanh 44.100 Hz, FFT 4.096 mẫu và bước 1.024 mẫu.

## Cài lại sau khi lấy mã nguồn

1. Tải [sherpa-onnx-spleeter-2stems-fp16.tar.bz2](https://github.com/k2-fsa/sherpa-onnx/releases/download/source-separation-models/sherpa-onnx-spleeter-2stems-fp16.tar.bz2).
2. Kiểm tra SHA-256 của gói bằng PowerShell với `Get-FileHash`. Giá trị mong đợi là `D54561979BD2E08A51E7DBD99AC36BB47564E089EEFD403636DBCA93E811BBA2`.
3. Mở gói bằng 7-Zip, mở tiếp tệp tar rồi chép trực tiếp hai tệp dưới đây vào `ai/separate`. Các tệp ONNX không được đưa vào Git.

| Tệp | SHA-256 |
|---|---|
| vocals.fp16.onnx | 24CEF84AEDCD1FE87C0B743EF3370AD34DC1FABF6C9014D6128A75A538C7B668 |
| accompaniment.fp16.onnx | D14CEA55793CC531A5875F5F4DA08207D1C5AB9292E8E0099A104EECB014FCC0 |

LumaCut chạy suy luận ONNX trên CPU cục bộ. Kết quả gồm giọng và âm nền stereo PCM 48 kHz. Mô hình ước lượng giọng trong bản phối nên nhạc có thể lọt vào giọng và ngược lại. Dải cao trên khoảng 11 kHz được giữ trong âm nền. Nên kiểm tra đoạn có tiếng hát, tiếng vang và nhiều người nói. Khi đã cài cả giọng Piper, chạy `bin\node.exe --test tests/separate.test.cjs` từ thư mục dự án để thử với giọng Việt và âm 660 Hz.
