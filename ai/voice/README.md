# Giọng đọc tiếng Việt

Bộ giọng nằm sẵn trong mã nguồn, không cần cài hay tải thêm. Mọi thứ chạy trên máy, không gửi lời thoại đi đâu.

| Phần | Nguồn | Giấy phép |
|---|---|---|
| Mô hình giọng, bản int8, 48 kHz | [VieNeu-TTS v3 Turbo](https://huggingface.co/pnnbao-ump/VieNeu-TTS-v3-Turbo/tree/b5daee790bf7f94da74232259b4d8388dd2b80a7/onnx_int8) | Apache-2.0, xem `vieneu/LICENSE` và `vieneu/NOTICE` |
| Bộ tạo âm thanh | [MOSS-Audio-Tokenizer-Nano-ONNX](https://huggingface.co/OpenMOSS-Team/MOSS-Audio-Tokenizer-Nano-ONNX/tree/ceff0d0749bfb3fa2d61149794ec6feef0d1e1ae) | Apache-2.0 |
| Chuyển chữ thành âm | [sea-g2p 0.13.0](https://pypi.org/project/sea-g2p/0.13.0/) | Apache-2.0, các thư viện Rust bên trong dùng giấy phép MIT, xem `vieneu/sea-g2p-libraries.txt` |
| Tám giọng trong `voices.json` | `voices_v3_turbo.json` của [vieneu 3.9.1](https://pypi.org/project/vieneu/3.9.1/) | Apache-2.0 |

Tác giả VieNeu-TTS cho phép dùng thương mại nhưng không công bố dữ liệu huấn luyện.

## Các tệp

- `vieneu/*.onnx`, `*.data`, `*.npz`, `config.json`, `tokenizer.json`, `codec_browser_onnx_meta.json`: giữ nguyên như bản gốc.
- `vieneu/sea-g2p.wasm`: sea-g2p biên dịch sang WebAssembly. Mô-đun này không nhận hàm nào từ bên ngoài nên không đọc được tệp và không dùng được mạng.
- `vieneu/sea-g2p.bin.br`: từ điển `sea_g2p.bin` nén bằng Brotli.
- `vieneu/samples`: câu nghe thử, do chính bộ giọng này đọc.

Mã SHA-256 của các tệp nặng:

```
e69d52e0f4e84ca27850557ee54face46632d3a5a16c89bd246c7c408466dcad  moss_audio_tokenizer_decode_shared.data
9527c86a29e1837edec1f74db57d5eeaadb3a715af3382703566460afed25855  moss_audio_tokenizer_decode_step.onnx
19fbfc55294b956dff40f8657c15f8932e1336e7a006e55a1aec8a986e004835  sea-g2p.bin.br
fbe571a112e9fa63e5be913e5dcbfd4fc3953c40561e1b6979e6a0b429e8d6d1  sea-g2p.wasm
f631e3387c788c3d8b9a5ac5df94952af5bc4c4d1049ff8a751e76a246fff2d4  vieneu_acoustic_cached.onnx
bb683925f7c8d826fadca4f8a0252ae4d5fc5b7837c14f6857e18f4c6666588d  vieneu_backbone_shared.data
2c5b30bd8ccb751c58d651f44c074df10c4113efd08719adaa8e3dec6a6ce2ca  vieneu_decode_step.onnx
c6a80dabf67c820de798f8deb7d4e0f37d81b5d76e33fbe20ab5a67f2d371f4e  vieneu_prefill.onnx
fb22484baa424bbb775133a6e5f0d00d6299b2b256fbe3312a864b85b9aed01e  vieneu_v3_heads.npz
```

## Biên dịch lại sea-g2p

Cần Rust. Trong thư mục mã nguồn `sea_g2p-0.13.0`:

```
rustup target add wasm32-unknown-unknown
patch -p1 < sea-g2p-0.13.0.patch
cargo build --release --lib --target wasm32-unknown-unknown --no-default-features --features capi
```

Bản vá nằm ở `build/sea-g2p-0.13.0.patch`. Nó chỉ cho từ điển nạp từ bộ nhớ thay vì từ tệp và thêm hàm cấp phát bộ nhớ.

Kiểm tra bằng `node --test tests/voice.test.cjs`.
