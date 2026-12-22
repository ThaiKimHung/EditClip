# Giọng đọc tiếng Việt

Trên Windows x64, chạy `powershell.exe -File .\ai\voice\install.ps1` từ thư mục dự án nếu chưa có tệp mô hình hoặc Piper. Bước này cần Internet và xác minh SHA-256 cho hai gói tải về. Khi tổng hợp, văn bản được chuyển trực tiếp vào Piper trên máy.

- [Piper 1.2.0](https://github.com/rhasspy/piper/releases/tag/2023.11.14-2) cho Windows x64. Giấy phép Piper, Piper Phonemize và eSpeak NG nằm trong `bin/voice`.
- [VAIS1000 tiếng Việt, medium 22.050 Hz](https://huggingface.co/rhasspy/piper-voices/tree/b4e358ffcb232591bf73a540e70f7de528e4174a/vi/vi_VN/vais1000/medium). Bản mô hình và cấu hình được ghim cùng phiên bản tương thích Piper 1.2.0. Xem [thông tin dữ liệu và giấy phép CC BY 4.0](MODEL_CARD.md).

Kiểm tra bằng `bin\node.exe --test tests/voice.test.cjs`. Khi phân phối lại các tệp nhị phân, cần tuân thủ giấy phép của từng thành phần, bao gồm điều kiện về mã nguồn của eSpeak NG.
