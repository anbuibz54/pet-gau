# Pet Gấu

Con gấu nhỏ sống trên màn hình. Lúc đầu gầy nhom trong chiếc quần xanh rộng thùng thình; rê chuột thì rơi đồ ăn, gấu chạy lon ton tới nhai, bụng to dần. No căng thì nằm ngửa gãi bụng, ợ, rồi ngủ. Ngủ dậy lại gầy và đói.

Windows 10/11. Bản macOS làm sau từ cùng mã nguồn này.

## Dùng

Chạy `pet-gau.exe`, không cần cài. Bấm biểu tượng gấu ở khay hệ thống:

| Mục | Việc |
|---|---|
| Độ no | Gấu đang no bao nhiêu |
| Giơ bảng ngay | Gấu giơ một lời nhắn |
| Xem cảnh trong GIF | 27 cảnh Chaamna (Clap Wow, Zzz, Winter, Work, 밥, Couple…): bấm tên GIF để gấu diễn ngay |
| Sửa lời nhắn… | Thêm, sửa, xoá lời nhắn; **Giơ thử** để xem trước |
| Tạm dừng | Gấu đứng yên, không đói, không rơi đồ ăn |
| Ẩn gấu | Cất gấu đi. Mở lại app hoặc bỏ dấu tích thì gấu hiện lại |
| Pet Gấu <số bản> · build <số> | Số bản và số lần build, để biết có đang chạy nhầm bản cũ không (cũng hiện khi rê chuột lên biểu tượng) |
| Thoát | Lưu độ no rồi đóng |

Xoa chuột lên người gấu lúc nó đứng yên thì nó thích, thả tim.

Khi rảnh gấu tự diễn một cảnh hợp tâm trạng: đói thì 밥, ăn rồi thì Jump/Clap, ngủ thì Zzz, được xoa thì Love/Couple. Tần suất chỉnh bằng `clip_every_seconds`. Ăn → bụng phình 4 mức → vỗ bụng vẫn như cũ. Hình các cảnh là sprite sheet trong `ui/scenes/`, dựng lại bằng `tools/build_scenes.py`.

Gấu không bao giờ chặn chuột hay giành bàn phím. App không gọi mạng và không đọc phím bấm; nó chỉ hỏi Windows con trỏ đang ở đâu.

## Tinh chỉnh

Bấm `Win+R`, mở `%APPDATA%\vn.petgau.desktop`:

- `tinh-chinh.toml`: số món để no, bao lâu thì đói, cỡ gấu… Mỗi dòng có chú thích. Sửa xong thì thoát và mở lại app.
- `loi-nhan.txt`: mỗi dòng một lời nhắn, sửa là có hiệu lực ngay.
- `trang-thai.json`: độ no đang lưu. Xoá đi thì gấu gầy lại từ đầu.

Tua nhanh để xem hết một vòng trong vài phút, không đụng tới dữ liệu thật:

```powershell
.\pet-gau.exe --data-dir=C:\Temp\gau-thu --set=speed=30 --set=scratch_seconds=450 --set=foods_to_full=8 --set=travel_per_food=250
```

`--set=<tên>=<số>` dùng được với mọi giá trị trong `tinh-chinh.toml`. Thoát con gấu đang chạy trước, vì mỗi lúc chỉ có một con.

## Dựng từ mã nguồn

Cần Node, Rust và Visual Studio Build Tools (C++).

```powershell
npm install
npm test
npm run build      # ra src-tauri\target\release\pet-gau.exe
```

| Chỗ | Có gì |
|---|---|
| `ui/bear.js` | Toàn bộ nét vẽ gấu và đồ ăn, vẽ bằng mã nên bụng to nhỏ liên tục |
| `ui/overlay.js` | Hiện cảnh lên lớp phủ, mỗi màn hình một cửa sổ |
| `ui/messages.*` | Cửa sổ sửa lời nhắn |
| `src-tauri/src/sim.rs` | Đời sống của gấu, không đụng tới hệ điều hành, có test |
| `src-tauri/src/config.rs` | Các tệp trong thư mục dữ liệu |
| `src-tauri/src/platform/` | **Chỗ duy nhất** có mã riêng cho từng hệ điều hành |
| `src-tauri/tinh-chinh.toml`, `loi-nhan.txt` | Giá trị và lời nhắn mặc định |
| `tools/gallery.html` | Xem mọi dáng cạnh nhau: `python -m http.server`, mở `/tools/gallery.html` (`?set=scenes` xem đủ 27 cảnh GIF) |

## macOS sau này

`platform/other.rs` đã có bản chung qua Tauri nhưng chưa chạy thử trên máy Mac. Việc còn lại: thêm `macos.rs` để lớp phủ hiện trên mọi Space và không giành tiêu điểm, bật `macOSPrivateApi` cho nền trong suốt, ẩn biểu tượng Dock (`ActivationPolicy::Accessory`), kiểm tra toạ độ con trỏ trên màn Retina, và gọi `read_monitors` từ luồng chính.

## Giấy phép

Phông chữ Mali: SIL Open Font License, xem `ui/fonts/OFL.txt`.
