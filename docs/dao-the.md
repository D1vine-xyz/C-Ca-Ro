# Đảo thế trong Caro Omni

## Chơi thử

Đăng nhập, chọn **Chơi online** rồi **Thử sức**. Sảnh tìm tình huống phù hợp trong tối đa mười ván gần nhất. Khi chưa tìm thấy, sảnh ghi rõ **Bài mẫu**. Mở **Lịch sử đấu** để chọn một ván cũ hơn.

Từ bảng kết quả, bấm **Đảo thế** để cầm bên vừa thua. Đặt quân, chọn **Ván gốc** và **Bạn thử** để đối chiếu. Thử lại, mở lời giải hoặc đóng để về bàn ban đầu. Nếu không phát hiện được tình huống có thể kiểm chứng, dùng phân tích tự do. Bảng kết quả có bộ hẹn giờ 650 ms riêng để hiện đường thắng trước. Worker phân tích không chặn việc mở bảng.

**Thách bạn cứu thế cờ** tạo link chứa luật, đồng hồ và các lệnh trước lượt thử. Đăng nhập từ đường dẫn sẽ quay lại bài. Người có link có thể chuyển tiếp nên hãy cân nhắc trước khi chia sẻ thế cờ riêng.

**Thách bạn** trong sảnh dùng ván thật của bạn. Hai người đã kết bạn cùng mở sảnh, một người gửi lời mời và người kia chọn **Nhận lời**. Mỗi người chọn một ô rồi chốt. Sau khi công bố, bấm tên từng người để xem nước thử và phản ứng trên bàn. Cả hai có thể đúng. Bấm **Xong** để rời.

## Ván kiểm chứng

Dùng Caro Việt Nam 15 × 15, không tính biên là tường. Đánh luân phiên từ X theo thứ tự `H8 E4 J9 E5 H10 E6 K5 E7 M12 E8`.

- Nước 9, O đã có E4–E7. X chặn E8 thì O thắng E3 và ngược lại. X cũng không có nước thắng ngay.
- Nước 7, X có thể đặt E7 thay K5. E3, E2 và E8 cũng ngăn đòn hai đầu trong phạm vi kiểm tra. Luật chặn cả hai đầu khiến hai nước xa E2 và E8 có tác dụng. Chặn được đòn này chưa bảo đảm thắng ván.
- Bộ tìm kiếm lùi tối đa sáu nước đặt của bên thua, tách chỉ số đặt quân khỏi chỉ số lệnh Swap2. Giới hạn phân tích là 512 lệnh và 1.024 ô. Worker có hạn 5 giây. Gặp trường hợp vượt giới hạn thì không kết luận chiến thuật.

## Đồng bộ thử thách

Máy chủ xác thực phiên, quan hệ bạn bè, quyền đọc ván và tự tìm lại bước ngoặt. Máy chủ gửi sự kiện Socket.IO `caro:turn-duel` không kèm nước đi. Trình duyệt gọi lại `GET /api/caro/turn-duel` bằng phiên hiện tại khi có thay đổi, kết nối lại hoặc quay về từ nền. Phản hồi có `serverAt` và `duel`. Chỉ công bố lựa chọn đối phương và cả hai nhận xét sau khi hai người chốt hoặc hết 45 giây. Lời mời chờ 60 giây, kết quả tự dọn sau 120 giây. Phiên thử nằm trong bộ nhớ một tiến trình và mất khi khởi động lại máy chủ.

`POST /api/caro/turn-duel` nhận `invite`, `accept`, `cancel`, `pick`, `dismiss`. Ví dụ chốt E7 với chỉ số tính từ 0 và mã minh họa.

```json
{"type":"pick","id":"11111111-1111-4111-8111-111111111111","move":{"row":6,"col":4}}
```

Gửi lại cùng lựa chọn đã chốt không tạo thêm lượt. Đổi nước sau khi chốt bị từ chối. Nhánh thử không ghi ván hoặc thay Elo.

## Đối chiếu và kiểm chứng

[CoCaro.vn](https://cocaro.vn/) giúp vào trận nhanh với bạn hoặc đối thủ ngẫu nhiên. [Gomoku.com](https://www.gomoku.com/) có đối thủ máy và bảng xếp hạng. [Gomoku Mate](https://gomokumate.com/en/about) kết hợp bài mỗi ngày với xem lại ván thua. Giả thuyết muốn thử là người chơi sẽ hiểu một đòn cụ thể hơn khi tự đổi vai trong ván vừa chơi rồi so sánh nước của mình với bạn.

| Kiểm tra | Kết quả ngày 17/12/2026 |
| --- | --- |
| Chrome và Edge, hai tài khoản | Vào Đảo thế bằng một lần bấm, thử hai phía, về ván gốc, tiếp tục chat |
| Đấu cùng bạn | Từ chối, hết hạn, người thứ ba, gửi trùng, mất mạng sau chốt, cả hai đúng, một bên hết giờ đều đạt |
| SQL Server | Xếp hạng giữ đúng một kết quả, X −16 và O +16 sau các lần thử |
| Giao diện | 5 màn × 5 chiều rộng từ 320 đến 1920 px × 6 ngôn ngữ. Đã sửa tràn chữ Đức ở 768 px |
| Mất mạng sau khi mở bài | Chrome ở 390 px vẫn thử E7 và xem được lời giải khi tắt mạng và chặn service worker |
| Công cụ | `pnpm typecheck`, `pnpm test` (130 bài), `pnpm build:pwa`, `pnpm mobile:apk` đạt |
| Android | APK debug, Java 22.0.2, compile SDK 36, chữ ký v2 hợp lệ |

## APK Android và Chrome trên mạng nội bộ, 19/12/2026

Đã cài APK debug lên giả lập Android 14 (API 34, x86_64, WebView 113, màn hình 720 × 1520). Dùng hai tài khoản riêng, một trong APK và một trên Chrome máy tính. Đã so khớp SHA-256 giữa bản cài trên Android, bản tải qua mạng và bản build. Kiểm tra kiểu và 133 bài kiểm thử trong workspace đều đạt.

1. Đăng nhập trên Android, tắt hẳn ứng dụng rồi mở lại. Phiên được giữ. Thử lần lượt mỗi bên tạo phòng riêng, bên kia nhập mã. Cả hai chiều đều vào được phòng và gửi nhận tin nhắn.
2. Đi lần lượt `H8 E4 J9 E5 H10 E6 K5 E7 M12 E8`. Sau E6, một lần đưa app xuống nền rồi mở lại, một lần bật chế độ máy bay đến khi Chrome báo chờ rồi tắt. Hai phía đều tiếp tục từ sáu nước, X đi K5 và O thắng ở E8 sau 10 nước.
3. Mở **Đảo thế** từ kết quả trên cả hai máy. Thử chặn ở E7 và so với K5. Về sảnh, kết bạn và kiểm tra gửi lời mời **Thách bạn** theo cả hai chiều.
4. Android chốt E7 trước. API phía Chrome vẫn trả `null` cho `other` và `otherVerdict` đến khi Chrome chốt K5. Cả hai thấy E7 chặn được đòn, còn K5 cho phép đối thủ đáp trả ở E7, đe dọa E3 và E8.
5. Kiểm tra SQL Server trước và sau Đảo thế. Mỗi ván riêng chỉ ghi một kết quả, Elo của hai người giữ nguyên. Đã dọn dữ liệu thử.

Đã sửa lỗi kiểm tra phiên do WebView 113 thiếu `AbortSignal.any`, nền hộp thoại không tối và nút **Xong** bị khuất trên màn hình giả lập. Chưa thử trên điện thoại vật lý.

Chưa đo với người chơi thật. Cho người mới xem kết quả, không hướng dẫn trước, ghi số thao tác tới bài thử và hỏi tại sao chặn E8 vẫn thua. Tiêu chí là tự vào trong hai thao tác và chỉ được E3. Cũng cần thử bàn phím ảo và chuyển nền trên điện thoại thật.
