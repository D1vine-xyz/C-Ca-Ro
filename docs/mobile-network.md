# Giao thức mạng Caro trên Android và iOS

Ứng dụng di động và trình duyệt có thể chơi với nhau khi cùng kết nối tới một tiến trình Caro Online. Máy chủ quản lý danh tính, phòng, thứ tự nước đi, đồng hồ và kết quả. Bàn cờ trên thiết bị được dựng từ biên bản máy chủ gửi về.

```mermaid
flowchart LR
    A[Android hoặc iOS · Capacitor] -->|HTTP hoặc HTTPS · JSON| H[Fastify]
    B[Trình duyệt] -->|HTTP hoặc HTTPS · JSON| H
    A <-->|Socket.IO qua WebSocket| S[Socket.IO]
    B <-->|Socket.IO qua WebSocket| S
    H -->|Tài khoản, phiên, bảng xếp hạng| D[(SQL Server · CaroOmni)]
    S --> L[Lobby và OnlineRoom trong tiến trình Node.js]
    L --> G[game-core · kiểm lượt, luật và đồng hồ]
    L -->|Ghi kết quả, biên bản và Elo| D
    L --> Q[Hàng đợi trong bộ nhớ hoặc Redis]
```

## Địa chỉ cho buổi demo

Trên máy Windows có SQL Server, chạy từ thư mục gốc. Thay `192.168.1.20` bằng IPv4 Wi-Fi của máy chủ. Điện thoại cần truy cập được cổng 4190 trên cùng mạng.

```powershell
$env:CARO_ONLINE_HOST = '0.0.0.0'
$env:CARO_PUBLIC_URL = 'http://192.168.1.20:4190'
pnpm dev:online
```

Trong **Địa chỉ máy chủ online**, nhập `http://192.168.1.20:4190` trên bản debug của điện thoại. Android Emulator có thể kết nối qua `http://10.0.2.2:4190`. Khi máy chủ công bố `publicUrl`, liên kết mời vào phòng dùng địa chỉ đó, ví dụ `http://192.168.1.20:4190/?room=ABCD23`. Nếu bỏ trống cấu hình này, hãy dùng IPv4 Wi-Fi hoặc tên miền dùng chung trên các thiết bị tạo lời mời. Khi triển khai bản phát hành, cấu hình cùng một origin HTTPS cho REST và WebSocket, với reverse proxy chuyển tiếp cả `/api/caro/` và WebSocket Upgrade trên `/socket.io/`.

Kiểm tra trên một thiết bị thứ hai bằng `GET /api/caro/health`. Máy chủ demo có SQL sẽ trả về dữ liệu như sau.

```json
{"online":true,"lan":false,"accounts":true,"publicUrl":"http://192.168.1.20:4190"}
```

Cổng 4193 của `pnpm dev:lan` mở sảnh Wi-Fi riêng và dùng chung tài khoản SQL Server. Health trả `lan: true` và `accounts: true`. Mã phòng có hiệu lực trong tiến trình đã tạo phòng. Biến `CARO_LAN_URL` dùng cho liên kết thử thách thế cờ. Xem hướng dẫn cài đặt SQL Server và chạy các bản ứng dụng trong [README](../README.md).

## REST và danh tính

Các đường dẫn dưới đây có tiền tố `/api/caro`. Yêu cầu ghi dữ liệu tài khoản gửi `Content-Type: application/json`. Android và iOS gửi thêm `X-Caro-Session: bearer` khi đăng ký hoặc đăng nhập.

| Phương thức và đường dẫn | Dữ liệu gửi | Giá trị trả về |
| --- | --- | --- |
| `GET /health` | — | `online`, `lan`, `accounts`, có thể có `publicUrl` và `lanUrl` |
| `POST /guest` | — | HTTP 401 với `session-required` |
| `POST /auth/register` | `email`, `username`, `password`, có thể thêm `guestToken` để giữ ID và thành tích khách | HTTP 201 với `account` và `sessionToken` trên di động |
| `POST /auth/login` | `email`, `password` | HTTP 200 với `account` và `sessionToken` trên di động |
| `GET /auth/session` | Phiên tài khoản | `account` có `username`, `email`, hoặc `null` khi phiên hết hiệu lực |
| `PATCH /auth/profile` | Phiên tài khoản và `{"username":"Minh Anh"}` | `account` sau khi đổi tên |
| `GET /auth/avatar`, `PATCH /auth/avatar` | Phiên tài khoản. Khi cập nhật, gửi `avatar` là data URL JPEG hoặc `null` | `{"avatar":null}` hoặc đối tượng chứa data URL JPEG |
| `POST /auth/logout` | Phiên tài khoản và `{}` | Máy chủ thu hồi phiên, ngắt các socket của phiên đó và trả về `{"account":null}` |
| `GET /leaderboard` | — | Mảng tối đa 20 hồ sơ có thành tích xếp hạng, sắp theo Elo |

Ví dụ body đăng nhập và phản hồi thành công. Chuỗi token minh họa đúng định dạng 43 ký tự Base64URL.

```json
{"email":"minh@example.test","password":"mat-khau-vi-du"}
```

```json
{"account":{"username":"Minh","email":"minh@example.test"},"sessionToken":"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopq"}
```

Các lần gọi REST có xác thực dùng `Authorization: Bearer <sessionToken>`. Thiết bị lưu token trong kho bảo mật theo origin máy chủ. Phiên tài khoản có thời hạn bảy ngày, SQL lưu băm SHA-256 của token và mật khẩu được băm bằng scrypt với salt riêng. Trên web cùng origin, máy chủ cấp cookie HttpOnly. Di động dùng `credentials: 'omit'`. API và WebSocket chấp nhận origin của WebView `https://localhost`, `capacitor://localhost` và thêm `http://localhost` trong môi trường phát triển.

Đăng nhập sai trả HTTP 401 với `invalid-login`. Đăng ký trùng tên hoặc email trả 409 với `account-conflict` và mảng `fields`. Khi máy chủ tài khoản chưa sẵn sàng, giao diện hiển thị trạng thái mất kết nối.

## Socket.IO và luồng một ván

Máy khách kết nối Socket.IO tại `/socket.io/`. App gửi `auth: { sessionToken }`. Trình duyệt gửi cookie phiên cùng origin. Máy chủ suy ra người gửi từ phiên đã xác minh. Phiên không hợp lệ phát `connect_error` với thông báo `invalid-session`.

```mermaid
sequenceDiagram
    participant A as Người chơi A
    participant S as Caro Online
    participant B as Người chơi B
    participant D as SQL Server
    A->>S: POST /api/caro/auth/login
    S->>D: Xác minh mật khẩu và lưu phiên
    S-->>A: account, sessionToken
    A->>S: Kết nối Socket.IO bằng sessionToken
    A->>S: caro:command (create)
    S-->>A: caro:sync (waiting, code)
    B->>S: Kết nối và gửi caro:command (join, code)
    S-->>A: caro:sync (playing)
    S-->>B: caro:sync (playing)
    A->>S: caro:command (move, seqId, position)
    S-->>A: caro:sync và ACK
    S-->>B: caro:sync
    B->>S: Kết nối lại bằng cùng danh tính
    S-->>B: caro:sync với biên bản, seq và đồng hồ
    B->>S: caro:command (move, intent resign)
    S->>D: Ghi một kết quả theo roomId trong transaction
    S-->>A: caro:sync với kết quả và hồ sơ sau khi lưu
```

Với `caro:command`, gửi **một đối tượng** và chờ ACK. Các dòng dưới đây là các ví dụ độc lập. Thay mã phòng và UUID bằng giá trị trong snapshot thực tế. Để chơi xếp hạng, cả hai chọn `queue` với `enabled: true`. Để chơi phòng riêng, một bên chọn `create` và bên kia chọn `join`.

```jsonl
{"type":"queue","enabled":true}
{"type":"create","config":{"board":{"kind":"fixed","size":15},"rules":{"kind":"standard"},"clock":{"kind":"fischer","initialMs":300000,"incrementMs":3000}},"password":"","spectators":true}
{"type":"join","code":"ABCD23","password":"","role":"player"}
{"type":"move","roomId":"6d594ae7-5bd6-4f3c-8d31-d9a70c5a54b7","seqId":1,"position":0,"intent":{"type":"place","row":7,"col":7}}
{"type":"chat","roomId":"6d594ae7-5bd6-4f3c-8d31-d9a70c5a54b7","message":{"kind":"text","text":"Chào bạn!"}}
{"type":"leave","roomId":"6d594ae7-5bd6-4f3c-8d31-d9a70c5a54b7"}
{"type":"move","roomId":"6d594ae7-5bd6-4f3c-8d31-d9a70c5a54b7","seqId":2,"position":2,"intent":{"type":"resign"}}
```

ACK thành công có dạng `{"ok":true}`. Máy chủ có thể trả `{"ok":false,"error":"wrong-turn"}`, `occupied`, `out-of-bounds`, `stale-position` hoặc `sequence-gap`. Gửi `roomId` cho cả `chat` và `leave`. Khi ván đang chạy hoặc tạm dừng, người chơi phải xác nhận `resign` rồi mới rời phòng. Tin chat riêng giữa hai người chơi có giới hạn một tin mỗi giây. ACK xác nhận xử lý lệnh. Sự kiện `caro:sync` mang trạng thái để hiển thị. Ví dụ sau là snapshot ở sảnh trước khi vào phòng.

```json
{"profile":{"id":"79b6f409-6af5-40db-b8ff-451bdd2a9306","username":"Minh","eloRating":1200,"wins":0,"losses":0,"draws":0},"queued":false,"room":null}
```

Trong phòng, `room` chứa `roomId`, `code`, `role`, `status`, `revision`, `players`, toàn bộ `record`, `seq` của người nhận, `remaining`, `serverAt`, `reconnectUntil`, chat và kết quả. Tọa độ hàng/cột bắt đầu từ 0. Máy khách gửi `seqId = room.seq + 1` và `position = room.record.commands.length`. Máy chủ cấp dấu thời gian, kiểm tra lượt, ô và luật thắng. Gửi lại cùng số thứ tự cho cùng người chơi trong cùng phòng chỉ nhận ACK và đồng bộ lại.

Khi mất kết nối, phòng đang đấu tạm dừng đồng hồ tối đa 60 giây. Kết nối lại cùng danh tính trong thời hạn này sẽ nhận snapshot để tiếp tục. Hết hạn, người còn kết nối thắng. Nếu cả hai vắng mặt, ván bị hủy. Khi đưa ứng dụng lên foreground mà socket vẫn hoạt động, gọi `socket.timeout(3000).emitWithAck('caro:resync')` để nhận `caro:sync` riêng rồi ACK rỗng. Hàng đợi và vai trò khán giả được giữ trong lần lấy lại trạng thái này. Phòng đang đấu chỉ tồn tại trong tiến trình đang phục vụ nó.

## Đối chiếu kết quả trong SQL Server

Dùng hai tài khoản trên cùng máy chủ 4190 và chọn **Tìm trận**. Đánh ít nhất hai nước, ngắt mạng một thiết bị rồi kết nối lại trong vòng 60 giây. Kiểm tra bàn cờ, lượt và đồng hồ trên cả hai máy, sau đó kết thúc ván. Dùng UUID `room.roomId` từ snapshot hoặc từ kết quả kiểm thử để chạy truy vấn sau trong SSMS.

```sql
USE CaroOmni;
DECLARE @roomId uniqueidentifier = '6d594ae7-5bd6-4f3c-8d31-d9a70c5a54b7';
SELECT COUNT(*) AS savedResults FROM dbo.matches WHERE id = @roomId;
SELECT m.roomCode, m.mode, m.endReason, m.winnerId, m.firstEloDelta, m.secondEloDelta,
       a.username AS firstPlayer, b.username AS secondPlayer, m.endedAt
FROM dbo.matches AS m
JOIN dbo.users AS a ON a.id = m.firstPlayerId
JOIN dbo.users AS b ON b.id = m.secondPlayerId
WHERE m.id = @roomId;
```

`savedResults` bằng 1 cho ván đã lưu. Giao dịch khóa bản ghi theo ID của ván, ghi biên bản và cập nhật thống kê cùng nhau. Ván xếp hạng đã phân thắng/thua hoặc hòa cập nhật Elo và số trận. Ván riêng và ván bị hủy có Elo delta bằng 0. Các kiểu và schema của lệnh, ACK và snapshot được định nghĩa trong [shared-types/src/online.ts](../backend/packages/shared-types/src/online.ts).
