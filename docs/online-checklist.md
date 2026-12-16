# Tám mục bổ sung của Caro Omni

Kiểm tra trên Windows ngày 16/12/2026. Dùng hai tài khoản riêng trong Chrome và Edge. Hai tab bình thường cùng trình duyệt có thể dùng chung cookie. Chạy `pnpm mobile:server`, mở [sảnh web](http://127.0.0.1:4192), đăng nhập và chọn **Chơi online**. Điện thoại cùng Wi-Fi dùng địa chỉ IPv4 mà máy chủ in ra.

| Mục | Cách thử và kết quả |
| --- | --- |
| Quên mật khẩu | **Tài khoản → Mã khôi phục → Tạo mã dự phòng**. Lưu mã trước khi đăng xuất. Mở **Quên mật khẩu?**, nhập email, mã và mật khẩu mới. Đã đăng nhập lại ở 390 px. Kiểm thử SQL xác nhận mã dùng một lần và thu hồi phiên cũ. Email mới thử với dịch vụ giả lập. |
| Lịch sử cá nhân | **Lịch sử đấu** hiển thị ván đã lưu và cho tua lại. Thử được từ cả hai ghế. Tài khoản thứ ba yêu cầu biên bản nhận HTTP 404. |
| Thống kê | **Thành tích** cho lọc theo loại trận, 30 ngày hoặc toàn thời gian. Có tỉ lệ thắng, thắng/hòa/thua, chuỗi thắng, biến động Elo và 10 kết quả gần nhất. Đã so hai tài khoản với một ván riêng và một ván xếp hạng ở chiều rộng 320 px. |
| Tái đấu | Trong phòng riêng sau trận, chọn **Mời tái đấu**. Thử từ chối rồi nhận lời. Ván sau đổi bên đi trước, giữ khán giả và mã phòng, ghi ID mới. |
| Bạn bè và mời đấu | Cả hai vào sảnh. Chọn **Bạn bè**, nhập đúng tên đối phương và **Kết bạn**. Bên kia chọn **Đồng ý**. Khi cả hai rảnh, chọn **Mời đấu** rồi **Nhận đấu**. Ván riêng Caro Việt Nam 15×15, 5 phút cộng 3 giây mỗi nước, không tính Elo. Đã thử từ chối, mời lại, chặn lời mời cũ, tự hết hạn sau 60 giây và ghi đúng một ván hòa. |
| Ping | Nhấn số ms để mở **Thông tin kết nối**. Kiểm tra WebSocket, độ trễ khứ hồi, hai người online và một ván đang đấu. |
| Quản trị | Nút **Quản trị** trong sảnh chỉ hiện khi có quyền. Tìm tên, chọn **Thu hồi phiên** và xác nhận trên tài khoản thử. Đã xác nhận Edge mất phiên, tài khoản thường bị từ chối với HTTP 403 và có một dòng nhật ký. |
| Tải đồng thời | Thử 10, 20, 50 và 100 kết nối Socket.IO với phiên SQL. Từng mức có một nửa số kết nối rớt và nối lại. Xem số liệu bên dưới. |

## Cấu hình và phân quyền

Chạy lại [CaroOmni.sql](../backend/apps/game-server/sql/CaroOmni.sql) bằng SSMS khi nâng cấp. Sáu bảng gồm `users`, `account_sessions`, `account_recovery`, `matches`, `friendships` và `admin_actions`. Mời đấu lưu tạm trong tiến trình máy chủ. Quan hệ bạn bè lưu trong SQL Server. Khi có thay đổi, sự kiện `caro:social` yêu cầu đúng hai tài khoản tải lại danh sách qua `GET /api/caro/friends`. Lệnh ở `POST /api/caro/friends/duel` kiểm tra lại quan hệ, người nhận, ID lời mời và trạng thái sảnh. Máy chủ phát `caro:sync` cho cả hai khi mở ván.

### Khôi phục

Mã dự phòng mới thay thế mã dự phòng cũ. Sau một lần đặt lại thành công, mọi mã và phiên cũ của tài khoản hết hiệu lực. Máy chủ lưu mã dưới dạng băm. Để bật [gửi thư qua Resend](https://resend.com/docs/api-reference/emails/send-email), đặt `CARO_RESEND_API_KEY` và `CARO_MAIL_FROM` trong `.env.mobile-demo` theo [mẫu](../.env.mobile-demo.example), rồi khởi động lại dịch vụ. Nhập địa chỉ người gửi dạng email thuần. Không đưa khóa vào biến VITE hay Git. Mã qua email có hiệu lực 15 phút. Khi chưa cấu hình gửi thư, người đã mất mật khẩu cần mã dự phòng đã lưu.

### Cấp quyền quản trị trong SSMS

Quyền mặc định bằng 0. Người vận hành đối chiếu chủ tài khoản và UUID trực tiếp trong SQL Server trước khi cấp. Không dựa vào tên tự đặt hoặc email chưa xác minh. Chạy khối sau trong CaroOmni, thay `NULL` bằng UUID đã xác nhận đặt trong dấu nháy đơn. Giữ `NULL` sẽ không thay đổi tài khoản nào.

```sql
USE CaroOmni;
DECLARE @id uniqueidentifier = NULL;
UPDATE dbo.users SET isAdmin=1
OUTPUT inserted.id, inserted.username, inserted.isAdmin
WHERE id=@id AND isGuest=0;
```

Vào lại sảnh để tải quyền mới. Đặt lại `isAdmin=0` để thu quyền. API kiểm tra lại quyền ở mỗi yêu cầu. Báo cáo tự làm mới sau 15 giây. Thao tác thu hồi phiên chỉ áp dụng cho tài khoản thường, ngắt kết nối và yêu cầu đăng nhập lại. Xem nhật ký bằng `SELECT TOP (20) * FROM dbo.admin_actions ORDER BY id DESC`.

## Thử tải lặp lại

Dùng cơ sở dữ liệu kiểm thử đã khởi tạo. [Bài thử](../backend/apps/game-server/test/realtime.test.ts) mở máy chủ tạm trên loopback, tạo phiên trước khi kết nối, xác thực qua SQL Server và dùng hàng đợi bộ nhớ. Thời gian tạo dữ liệu mẫu và băm mật khẩu không nằm trong số đo. Các socket cùng mở, mỗi cặp chơi một ván riêng 9 nước. Sau nước thứ hai, một bên rớt mạng rồi kết nối lại. Bài thử đối chiếu biên bản hai phía sau mỗi nước, kiểm tra người thắng và Elo trong SQL, sau đó xóa dữ liệu vừa tạo.

```powershell
$env:CARO_AUTH_TEST_DATABASE_URL = 'Driver={ODBC Driver 17 for SQL Server};Server=.;Database=CaroOmni;Trusted_Connection=Yes;'
$env:CARO_BENCH_ONLINE = '1'
$env:CARO_BENCH_SQL = '1'
pnpm --filter @caro/game-server exec vitest run test/realtime.test.ts -t loopback --silent=false --reporter=verbose
Remove-Item Env:CARO_BENCH_SQL, Env:CARO_BENCH_ONLINE, Env:CARO_AUTH_TEST_DATABASE_URL
```

Kết quả lượt thứ ba liên tiếp sau khi tách bước tạo dữ liệu khỏi bước mở socket. Lần thử trước đó có thể chờ khóa khi vừa ghi phiên mẫu vừa đọc phiên. Đây là phép đo ngắn trên cùng máy với đồng hồ ván mô phỏng. ACK đo từ lúc gửi đến khi nhận phản hồi lệnh. Việc ghi kết quả SQL được kiểm tra riêng sau ván.

| Socket | Ván lưu / dự kiến | Nước | ACK p95 (ms) | Đồng bộ đối thủ p95 (ms) | Nối lại p95 (ms) |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 10 | 5/5 | 45 | 4,81 | 4,92 | 13,16 |
| 20 | 10/10 | 90 | 5,75 | 5,73 | 13,11 |
| 50 | 25/25 | 225 | 9,06 | 9,02 | 28,88 |
| 100 | 50/50 | 450 | 15,46 | 15,50 | 54,32 |

Tổng mỗi lượt có 810 nước, 90 lần nối lại và 90 kết quả. Chưa đo tải đăng ký đồng thời, tải kéo dài, nhiều tiến trình, Redis hoặc mạng Internet. Kiểm thử chức năng qua Chrome và Edge trên cùng máy cũng chưa thay thế thử nghiệm Android trên thiết bị thật.
