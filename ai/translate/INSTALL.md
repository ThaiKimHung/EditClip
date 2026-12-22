# Bộ dịch M2M100

Từ thư mục EditClip, chạy `powershell.exe -NoProfile -File .\ai\translate\install.ps1` để tải khoảng 640 MB từ [Xenova/m2m100_418M](https://huggingface.co/Xenova/m2m100_418M/tree/9c374f0b7aca709787cea97b047bfbbd1559d177). Tệp giấy phép của mô hình gốc nằm trong LICENSE. Script kiểm tra SHA-256 và bỏ qua các tệp đã khớp. Nếu máy dựng không có mạng, chạy trên máy khác rồi chép toàn bộ thư mục này sang.

LumaCut dùng ONNX Runtime CPU để dịch riêng từng dòng trên máy. Hãy kiểm tra tên người, địa danh, đơn vị và số liệu trước khi lồng tiếng. Cảnh báo chỉ phát hiện được một số khác biệt. Tên phiên âm từ chữ Hán, Nhật và Hàn cần đối chiếu thủ công.

Chạy thử bằng `bin\node.exe --test tests/translate.test.cjs`.
