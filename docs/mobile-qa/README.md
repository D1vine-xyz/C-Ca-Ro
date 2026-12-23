# Kiểm thử Caro Omni Mobile

## Kiểm chứng ngày 23/12/2026

Bản `b900be2` chạy với SQL Server. Mỗi ván dùng hai tài khoản thử riêng. Đã dọn tài khoản và ván thử sau khi đối chiếu kết quả.

| Tình huống | Kết quả quan sát |
| --- | --- |
| Mở APK Android 14 và Chrome | Trang giới thiệu hiện cả khi mở lại APK có phiên. Đăng xuất quay về trang này. |
| Chưa đăng nhập | Sáu đường dẫn gồm chơi, LAN, phòng, thử thách, tài khoản và chơi kèm tham số bot đều yêu cầu đăng nhập. Hai máy chủ ở cổng 4192 và 4180 trả HTTP 401 cho yêu cầu AI thiếu phiên. |
| Đấu máy trên Chrome | Trước khi sửa, tab thứ nhất vẫn đánh được sau khi đăng xuất ở tab thứ hai. Sau khi sửa, tab đầu đóng bàn và thao tác Quay lại không mở được bàn cũ. |
| APK trên giả lập Android 14 và Chrome | Vào bằng mã. Ngắt mạng ở nước 6, Chrome báo chờ, nối lại đúng lượt X và đánh đến nước 10. |
| WebKit trên Windows mô phỏng iPhone 13 và Chrome | Mở link khi chưa đăng nhập. Sau đăng nhập, mã phòng vẫn đúng. Đặt quân bằng thao tác chạm và đánh đủ 10 nước. Chưa thử Safari trên iPhone thật. |
| Cả hai ván | Chat hai chiều, O thắng tại E8. Thử Đảo thế, chốt E7 và K5. Lựa chọn đầu được giữ kín tới khi cả hai chốt. SQL ghi một kết quả mỗi ván riêng, Elo giữ nguyên. |

Kiểm tra kiểu và 144 bài kiểm thử đạt. Chạy thêm bốn mức tải 10, 20, 50 và 100 kết nối Socket.IO trên cùng laptop với SQL Server. Ở mức 100 kết nối, 50 phòng ghi đủ 50 kết quả. Trong 450 lần gửi nước, thời gian đồng bộ đến đối thủ ở phân vị 95 là 16,09 ms. Đây là phép đo trên loopback, chưa đo độ trễ Wi-Fi thực tế.

## Kiểm chứng ngày 16/12/2026

Bản `48a0e46`, máy chủ Caro Online trên Windows, HTTP qua địa chỉ Wi-Fi `192.168.1.16:4192`, SQL Server CaroOmni. Chrome và Edge dùng hai tài khoản kiểm thử riêng **trên cùng máy**. Edge mô phỏng kích thước 390 × 844 và thao tác chạm. Các ảnh này chứng minh luồng web. Chưa kiểm tra trên Android thật, Android Emulator hoặc iOS.

1. Đăng nhập hai tài khoản. Tạo phòng ở Chrome, dán liên kết mời vào Edge. Hai phía trao đổi hai tin nhắn rồi hoàn thành ván.
2. Đánh xen kẽ X tại F8, G8, H8, I8, J8 và O tại F9, G9, H9, I9. So hai ảnh bên dưới ở thời điểm trận đấu kết thúc.
3. Đối chiếu UUID ván của hai phiên qua `GET /api/caro/matches`. Truy vấn trực tiếp SQL theo UUID cho đúng một bản ghi với `endReason=five`, JSON hợp lệ, 9 lệnh và chênh lệch Elo 0 cho cả hai vì đây là phòng riêng.
4. Vào **Chơi online → Lịch sử đấu**, chọn ván rồi lùi một bước. Ô J8 trở lại trống. Tài khoản, phiên và kết quả thử đã được dọn sau khi đo.

| Chrome trên máy tính | Edge với màn hình cảm ứng mô phỏng | Phát lại từ SQL |
|---|---|---|
| [X thắng ở J8](chrome-five.png) | [O thấy cùng bàn và đồng hồ](edge-five.png) | [Bước 8/9](history-eight.png) |

Trong phép thử riêng, Edge mất mạng và đóng trang sau H8. Chrome hiện **Chờ kết nối lại**. Edge mở lại liên kết bằng phiên cũ, phục hồi H8 và đi được nước thứ hai. Khán giả theo dõi được cả hai nước. Sau đầu hàng, người chơi thử từ chối rồi đồng ý lời mời tái đấu mới. Mã phòng giữ nguyên, hai bên đổi lượt đi trước và SQL lưu hai UUID khác nhau.

## Kết quả các phiên bản cũ

Các ảnh dưới đây là tư liệu cũ. Bản hiện tại bắt buộc đăng nhập, dùng mã hoặc liên kết để vào phòng và chỉ giữ QR cho thử thách thế cờ.

Các ván dưới đây dùng dữ liệu thử trên SQL Server CaroOmni. Hai phiên Edge có danh tính riêng. Trong lần thử qua địa chỉ Wi-Fi, cả hai phiên chạy trên cùng máy Windows.

| Môi trường | Thao tác và kết quả |
| --- | --- |
| Web desktop và viewport cảm ứng 390 × 844 | Hai trình duyệt mở `http://192.168.1.16:4192`. Phòng hiển thị mã, link và QR trỏ về IP Wi-Fi. Hai phía thấy nước F6 và hai đồng hồ 5:03 / 5:00. [Ảnh mời vào phòng](lan-browser-invite.png). |
| Web qua địa chỉ Wi-Fi, nối lại | Ngắt mạng phiên O, X nhận mốc chờ 60 giây. O nối lại, đánh H8 và sau một lần ngắt/nối nữa đánh I8. Khung WebSocket của O ghi `seqId=1, position=1` rồi `seqId=2, position=3`. F6 và lượt O đã được khôi phục sau lần ngắt đầu. [Ảnh ván đã nối lại](lan-browser-resumed.png). |
| Web, phòng riêng và chat | Hai người vào cùng phòng bằng mã, đánh H8/I8 và nhận được tin nhắn của nhau. Khi ngắt một bên, đồng hồ tạm dừng. Khi kết nối lại, nước cuối, lượt và chat được khôi phục. [Ảnh màn hình](web-reconnect.png). |
| Web, ghép trận và kết quả SQL | Hai tài khoản khách được ghép cùng phòng xếp hạng. Ở ván riêng YGVHRP, hai bên thấy thắng/thua sau chín nước. Truy vấn `dbo.matches` theo mã phòng cho một dòng có `endReason = 'five'`. [Ảnh ghép trận](web-matchmaking.png) · [Ảnh kết quả](web-finished.png). |
| Web, tài khoản | Đăng ký, mở lại trang tài khoản, đăng xuất và đăng nhập lại thành công với một email thử nghiệm. |
| Bundle APK trong Chromium, cầu nối Capacitor mô phỏng | Trích đúng bundle từ APK bàn giao. Mở lần đầu khi offline, đánh một nước và nhận nước trả lời từ AI Worker. Đăng ký (201), đăng xuất (200), đăng nhập (200) qua CORS thực, máy chủ xác nhận tài khoản qua WebSocket. Khi mô phỏng trở về foreground, client nhận snapshot mới trên cùng socket. Khi mở tiến trình Chrome mới, kho phiên mô phỏng khôi phục cùng tài khoản và phòng. |
| Lời mời từ bundle sang trình duyệt khác | Host kết nối qua alias giả lập `10.0.2.2` và tạo lời mời dùng `192.168.1.16:4192`. Trình duyệt web riêng mở URL LAN, nhận đúng mã và vào cùng phòng. [Ảnh bên tạo phòng](apk-bundle-invite.png) · [Ảnh bên nhận](apk-bundle-web-recipient.png). |
| Giao diện và chế độ offline | 78 kiểm tra Playwright ở chiều rộng 320, 390 và 1280 px, gồm web và insets native mô phỏng. Đã thử sáu ngôn ngữ, mười chủ đề và nhận nước trả lời ở cả năm mức AI. |
| Android thật | ADB chưa phát hiện điện thoại đã cấp quyền USB debugging. Còn thiếu ván APK ↔ web giữa hai thiết bị trên Wi-Fi và phép thử đóng/mở app với Android Keystore thật. |
| Android Emulator | Đã tạo CaroQA, Android 35 x86_64. `emulator -accel-check` báo mã 6, thiếu driver tăng tốc. Chạy một lõi với `-accel off -show-kernel` gặp lỗi khởi động với SwiftShader. Với `-gpu off`, ADB vẫn báo `offline`, chưa có đầu ra kernel. Cài đặt, mở APK và chuyển nền trên Android còn chờ thiết bị hoạt động. |
| iOS | Đã đồng bộ bundle và plugin sang dự án Xcode/Swift Package Manager. Cần macOS và Xcode để build, ký và chạy trên iPhone. |

### Bản đã kiểm tra

APK debug `vn.caro.omni` dung lượng 4.473.450 byte, chữ ký APK Signature Scheme v2 hợp lệ. SHA-256 của tệp bàn giao là `0d1d79458b831086af2ed6548bb3f447c5ab2df5e383511156692a139f719303`. Mỗi lần build trên máy khác có thể dùng khóa debug khác.

`pnpm typecheck`, `pnpm test`, `pnpm build:pwa` và `pnpm mobile:apk` đều thành công. Tổng cộng 108 test đạt, trong đó có 13 test game-server với SQL Server thật. Đã bật cả bài kiểm tra neural trên GPU. Bản CUDA cục bộ khởi động thành công trên NVIDIA GeForce RTX 3050 Laptop GPU.

## Chạy lại bài thử trên Android

1. Chạy `pnpm mobile:server` trên máy có SQL Server, ghi lại IPv4 Wi-Fi mà terminal in ra. Trên điện thoại thật, mở `http://<IPv4>:4192/api/caro/health` và kiểm tra `accounts: true`.
2. Build và cài theo lệnh dưới đây. Dòng thiết bị trong `adb devices -l` phải có trạng thái `device`. Nếu dùng giả lập, chờ `adb shell getprop sys.boot_completed` trả về `1`.

```powershell
pnpm mobile:apk
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
& $adb devices -l
& $adb install -r frontend/apps/mobile-app/android/app/build/outputs/apk/debug/app-debug.apk
& $adb shell am start -n vn.caro.omni/.MainActivity
```

3. Để kiểm tra lần mở đầu offline, tắt Wi-Fi và dữ liệu di động **trước lệnh mở app** trên thiết bị thử vừa cài mới. Đánh một nước ở chế độ đấu máy rồi chờ nước trả lời. Bật Wi-Fi để tiếp tục.
4. Đăng nhập trong app, tạo phòng có đồng hồ, mở link bằng trình duyệt trên máy thứ hai và gửi tin nhắn. Ngắt mạng app sau một nước, kết nối lại trong 60 giây, so nước cuối, lượt, đồng hồ và tiếp tục ván. Từ màn hình chính của Android, mở lại app đang chạy nền và kiểm tra phòng cũ. Đối chiếu duy nhất một kết quả bằng [truy vấn theo ID ván](../mobile-network.md).
5. Dùng `adb shell am force-stop vn.caro.omni`, mở lại bằng lệnh trên rồi kiểm tra tên trong **Tài khoản**. Đăng xuất, mở lại lần nữa và kiểm tra form đăng nhập.
