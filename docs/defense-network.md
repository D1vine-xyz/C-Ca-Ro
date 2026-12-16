# Kiến trúc mạng Caro Omni

Trong một ván online, hai người chơi và khán giả cùng kết nối đến một tiến trình Caro Online. Máy khách gửi thao tác. Máy chủ xác định danh tính, kiểm tra luật, cập nhật đồng hồ và gửi trạng thái phù hợp cho từng người. Khi kết thúc, máy chủ ghi biên bản và kết quả vào SQL Server. Luồng này bắt đầu ở [`gameServer`](../backend/apps/game-server/src/app.ts), đi qua [`Lobby.perform`](../backend/apps/game-server/src/lobby.ts), [`OnlineRoom.move`](../backend/apps/game-server/src/room.ts) và kết thúc ở [`Repository.finish`](../backend/apps/game-server/src/repository.ts).

```mermaid
flowchart TB
    Web["Trình duyệt React"] -->|HTTP hoặc HTTPS| H
    App["Ứng dụng Capacitor"] -->|HTTP hoặc HTTPS| H
    Web <-->|"Socket.IO, polling rồi WebSocket"| S
    App <-->|"Socket.IO qua WebSocket"| S
    subgraph Node["Một tiến trình Node.js"]
        H["Fastify /api/caro/"]
        S["Socket.IO /socket.io/"]
        H --> Auth["Tài khoản và phiên"]
        S --> Auth
        S <--> L["Lobby, ghép trận và phân phối trạng thái"]
        L <--> R["OnlineRoom, người chơi và đồng hồ"]
        R <--> G["game-core, luật và biên bản"]
        H --> Repo["Repository"]
        L --> Repo
    end
    Auth --> DB[("SQL Server, CaroOmni")]
    Repo --> DB
    L <--> Q["Chỉ mục ghép trận trong RAM hoặc Redis"]
```

### Địa chỉ và giao thức

| Cách chạy | Cấu hình mặc định | Căn cứ trong mã |
|---|---|---|
| `pnpm dev:online` | `127.0.0.1:4190`. Có thể đặt `CARO_ONLINE_HOST`, `CARO_ONLINE_PORT` và `CARO_PUBLIC_URL`. | [`server.ts`, khởi tạo và `app.listen`](../backend/apps/game-server/src/server.ts) |
| `pnpm mobile:server` | Lắng nghe `0.0.0.0:4192`. Người chơi mở địa chỉ IPv4 Wi-Fi được công bố trên cổng này. | [`mobile-demo.mjs`, `lanInterface`](../backend/apps/game-server/scripts/mobile-demo.mjs) |
| `pnpm dev:lan` | Mặc định dùng IPv4 riêng của máy chủ và cổng 4193. Kiểm tra mạng con cho HTTP và kết nối Socket.IO mới. Hàng chờ dùng RAM. | [`lan.mjs`](../backend/apps/game-server/scripts/lan.mjs), [`lanInterface` và `allowsPeer`](../backend/apps/game-server/src/lan.ts), [`gameServer`](../backend/apps/game-server/src/app.ts) |

Hai dịch vụ có thể dùng chung cơ sở dữ liệu nhưng vẫn có sảnh riêng. Chia sẻ cùng URL máy chủ và cổng để mã phòng có hiệu lực. `GET /api/caro/health` trả về cấu hình công bố. Cờ `accounts` dựa trên sự hiện diện của đối tượng kết nối cơ sở dữ liệu. Muốn xác nhận truy vấn thực sự hoạt động, cần kiểm tra thêm phiên hợp lệ hoặc bảng xếp hạng. Xem [`gameServer`, các route `health` và `leaderboard`](../backend/apps/game-server/src/app.ts).

- **TCP** truyền luồng byte có thứ tự trong một kết nối. HTTP phục vụ các yêu cầu đăng nhập, đọc hồ sơ và bảng xếp hạng. Trong cấu hình trực tiếp của [`server.ts`](../backend/apps/game-server/src/server.ts), máy chủ lắng nghe HTTP. Khi công bố qua HTTPS cần kết thúc TLS ở hạ tầng phía trước và chuyển tiếp cả `/api/caro/` lẫn `/socket.io/`, gồm HTTP Upgrade để dùng WebSocket. [Cấu hình proxy phát triển](../frontend/apps/web-client/vite.config.ts) minh họa hai tuyến này.
- **WebSocket** cho phép hai phía gửi khung dữ liệu trên kết nối đang mở sau bước bắt tay HTTP. **Engine.IO** quản lý đường truyền, kiểm tra kết nối và chuyển từ HTTP long-polling sang WebSocket khi khả dụng. Web dùng thiết lập mặc định, app chỉ chọn `websocket`. Máy chủ đặt `pingInterval` và `pingTimeout` đều 5 giây. Thời điểm máy chủ nhận biết mất mạng có thể trễ hơn lúc người chơi tắt Wi-Fi. Xem [`useOnline.connect`](../frontend/apps/web-client/src/online-connection.ts) và [`gameServer`, khởi tạo `Server`](../backend/apps/game-server/src/app.ts).
- **Socket.IO** đóng gói tên sự kiện, tham số và mã đối chiếu phản hồi trên Engine.IO. Máy khách cần hiểu định dạng này. Gửi một đối tượng JSON trực tiếp qua WebSocket thuần sẽ thiếu thông tin giao thức. Caro định nghĩa ba sự kiện trong [`ToClientEvents` và `ToServerEvents`](../backend/packages/shared-types/src/online.ts). Phản hồi ACK gắn với từng yêu cầu. Sau khi kết nối lại, ứng dụng dùng biên bản và số thứ tự để xác nhận trạng thái cuối cùng.

### Đăng nhập, xác thực socket và đăng xuất

```mermaid
sequenceDiagram
    participant C as Máy khách
    participant H as Fastify
    participant D as SQL Server
    participant S as Socket.IO
    participant L as Lobby
    C->>H: POST /api/caro/auth/login
    H->>D: Đọc tài khoản theo email
    D-->>H: Tài khoản và mật khẩu đã băm
    H->>H: Dẫn xuất khóa bằng scrypt và so sánh
    alt Thông tin đăng nhập sai
        H-->>C: HTTP 401 invalid-login
    else Thông tin hợp lệ
        H->>D: Lưu băm token và hạn phiên trong giao dịch
        D-->>H: COMMIT
        alt Trình duyệt
            H-->>C: HTTP 200, account và cookie HttpOnly
        else App yêu cầu phiên Bearer
            H-->>C: HTTP 200, account và sessionToken
        end
        C->>S: Bắt tay, cookie hoặc auth.sessionToken
        S->>D: Tra băm token và kiểm tra hạn
        alt Phiên hợp lệ
            S->>L: attach theo ID tài khoản
            L-->>C: caro:sync đầu tiên
        else Phiên không hợp lệ
            S-->>C: connect_error invalid-session
        end
    end
```

1. [`accountRoutes`, `passwordKey` và `loginResponse`](../backend/apps/game-server/src/accounts.ts) dùng scrypt với salt riêng khi tạo tài khoản, so sánh bằng `timingSafeEqual` khi đăng nhập. Mỗi phiên dùng 32 byte ngẫu nhiên, lưu bản băm SHA-256 trong `account_sessions` và có thời hạn bảy ngày. Đăng ký trùng tên hoặc email trả HTTP 409. `POST /api/caro/guest` trả HTTP 401.
2. Trên web, trình duyệt gửi cookie `caro_session` với `HttpOnly` và `SameSite=Lax`. Cookie có `Secure` khi dùng HTTPS hoặc cấu hình production. App yêu cầu `X-Caro-Session: bearer` lúc đăng nhập, lưu token theo origin và gửi `Authorization: Bearer …` khi gọi REST. Riêng kết nối Socket.IO của app truyền `auth.sessionToken`. Xem [`apiFetch`, `saveIdentity` và `loadIdentity`](../frontend/apps/web-client/src/mobile-server.ts) cùng [`useOnline.connect`](../frontend/apps/web-client/src/online-connection.ts).
3. [`accountSession` và `sessionHash`](../backend/apps/game-server/src/accounts.ts) tra phiên còn hiệu lực. [`gameServer`, middleware `io.use`](../backend/apps/game-server/src/app.ts) loại email khỏi hồ sơ gửi vào sảnh. Socket của cùng phiên vào nhóm `session:<hash>`. Phòng cờ do `Lobby` quản lý riêng theo ID tài khoản, nên nhiều tab của một người dùng chung ghế.
4. `POST /api/caro/auth/logout` xóa phiên SQL rồi ngắt các socket của phiên ấy trong tiến trình đang xử lý. Từng socket còn có bộ hẹn giờ ngắt khi hết hạn. Các phiên khác của cùng tài khoản có vòng đời riêng. Xem [`accountRoutes`, route `logout`](../backend/apps/game-server/src/accounts.ts) và [`gameServer`, callback `connection`](../backend/apps/game-server/src/app.ts).

### Từ lúc tạo phòng đến khi gửi tin nhắn

```mermaid
sequenceDiagram
    participant A as Người chơi A
    participant S as Socket.IO và Lobby
    participant R as OnlineRoom và game-core
    participant B as Người chơi B
    participant K as Khán giả
    A->>S: caro:command create
    S->>R: newRoom, cấp mã và UUID
    S-->>A: caro:sync waiting và ACK
    B->>S: caro:command join với mã, mật khẩu và vai trò
    S->>R: accepts, join và khởi tạo lại đồng hồ
    S-->>A: caro:sync playing
    S-->>B: caro:sync playing và ACK
    K->>S: join với vai trò spectator
    S->>R: Kiểm tra quyền và số chỗ
    S-->>K: caro:sync cho khán giả và ACK
    A->>S: move, roomId, seqId 1, position 0, place
    S->>R: Kiểm tra ghế, thời gian, lượt và ô
    R-->>S: Biên bản mới và revision mới
    S-->>A: caro:sync và ACK
    S-->>B: caro:sync
    S-->>K: caro:sync
    B->>S: chat, roomId và message
    S->>R: Kiểm tra quyền, tốc độ và lọc nội dung
    S-->>A: caro:sync có tin nhắn
    S-->>B: caro:sync có tin nhắn và ACK
    S-->>K: caro:sync với mảng chat rỗng
```

Mã mời sáu ký tự dùng để tìm phòng. UUID `roomId` nhận diện đúng ván kể cả khi người chơi đã đổi phòng. [`Lobby.newRoom` và `Lobby.perform`](../backend/apps/game-server/src/lobby.ts) kiểm tra hai loại định danh này ở các bước khác nhau. [`OnlineRoom.join`](../backend/apps/game-server/src/room.ts) khởi tạo lại `Timeline` lúc người thứ hai vào để thời gian chờ không làm hao đồng hồ.

#### Ví dụ dữ liệu

Khi đã có phiên, `GET /api/caro/matches` trả tối đa 10 ván của người đăng nhập theo thứ tự `endedAt DESC, id DESC`. Dùng `?before=<next>` nếu còn trang. Ví dụ minh họa đã thay định danh và tên người chơi.

```json
{"items":[{"id":"6d594ae7-5bd6-4f3c-8d31-d9a70c5a54b7","mode":"private","opponent":"An","endedAt":"2026-12-16T07:00:00.000Z","outcome":"win","delta":0}],"next":null}
```

`GET /api/caro/matches/:id` cấp biên bản khi phiên thuộc một trong hai ghế. API trả 401 khi thiếu phiên và 404 cho người ngoài ván. [Truy vấn có tham số](../backend/apps/game-server/src/history.ts) và [giao diện phát lại](../frontend/apps/web-client/src/match-history.tsx) dùng chung schema. Thanh tua duyệt các lệnh trong biên bản. Nếu hết hạn kết nối, kết quả cuối cùng nằm trong dữ liệu kết quả riêng của ván.

Lệnh đặt quân vào H8 dùng chỉ số bắt đầu từ 0 và được gửi qua sự kiện `caro:command`.

```json
{"type":"move","roomId":"6d594ae7-5bd6-4f3c-8d31-d9a70c5a54b7","seqId":1,"position":0,"intent":{"type":"place","row":7,"col":7}}
```

#### Hợp đồng sự kiện và phản hồi

Máy khách gửi một đối tượng qua `caro:command` và chờ ACK dạng `{"ok":true}` hoặc `{"ok":false,"error":"wrong-turn"}`. [`onlineCommandSchema` và `onlineAckSchema`](../backend/packages/shared-types/src/online.ts) mô tả cấu trúc. [`gameServer`](../backend/apps/game-server/src/app.ts) kiểm tra callback ACK, tốc độ và dữ liệu trước khi gọi [`Lobby.perform`](../backend/apps/game-server/src/lobby.ts).

| Lệnh hoặc sự kiện | Trường chính | Kết quả và ví dụ lỗi | Hàm xử lý |
|---|---|---|---|
| `create` | `config`, `password`, `spectators` | Cấp mã và UUID ở trạng thái `waiting`. Có thể trả `already-in-room`, `capacity`. | `Lobby.newRoom` |
| `join` | `code`, `password`, `role` là `player` hoặc `spectator` | Nhận ghế hoặc quyền xem. Lỗi gồm `bad-password`, `host-offline`, `room-full`, `spectators-disabled`. | `OnlineRoom.accepts`, `join` |
| `queue` | `enabled` | Bật hoặc hủy tìm trận. Khi chỉ mục không sẵn sàng có thể trả `queue-unavailable`. | `Lobby.perform`, `match` |
| `move` | `roomId`, `seqId`, `position` và `intent` | Đặt quân, chọn màu, mở rộng khai cuộc, đề nghị hoặc chấp nhận hòa, đầu hàng. Lỗi gồm `sequence-gap`, `stale-position`, `wrong-turn`, `occupied`. | `OnlineRoom.move`, `Timeline.dispatch` |
| `guess` | `roomId`, `position`, `cell` | Khán giả dự đoán một lần trước khi đặt quân. Khóa dự đoán bằng `guess-locked`. Tổng hợp công bố khi có quân mới. | `OnlineRoom.guess`, `revealGuess` |
| `chat` | `roomId`, `message` dạng chữ hoặc biểu cảm | Chỉ hai người chơi, tối đa 200 ký tự mỗi tin, cách nhau ít nhất một giây. Giữ tối đa 40 tin trong RAM. Lỗi gồm `spectator`, `waiting`, `chat-rate`. | `OnlineRoom.chat`, `snapshot` |
| `leave` | `roomId` | Người đang thi đấu phải gửi `move` với `intent.type = "resign"` trước khi chủ động rời ván còn diễn ra. `leave` trực tiếp ở `playing` hoặc `paused` trả `resign-required`. Khán giả có thể rời ngay. | `Lobby.perform`, `leave` |
| `rematch` | `roomId`, `action`, `offer` | Phòng riêng đã kết thúc. Đề nghị gửi `offer: null`, hủy hoặc chấp nhận cần UUID lời mời hiện tại. Chỉ đối thủ được chấp nhận. Đảo ghế, giữ mã và mật khẩu, cấp UUID ván mới sau khi ván cũ được lưu. | `Lobby.perform`, `OnlineRoom.rematch` |
| `caro:ping` | Chỉ callback ACK | Trả `players`, `matches` và `queued` cho client đã xác thực. UI đo một vòng yêu cầu và phản hồi bằng đồng hồ tại client mỗi 5 giây khi trang hiển thị. | `Lobby.stats`, `useOnline` |
| `caro:resync` | Chỉ callback ACK | Socket yêu cầu nhận riêng `caro:sync` rồi ACK rỗng. | `Lobby.attach`, `resync` |
| `caro:sync` | `profile`, `queued`, `room` | Sự kiện từ máy chủ, không cần ACK. Ở sảnh, `room` bằng `null`. | `Lobby.sync`, `OnlineRoom.snapshot` |

Các hàm xử lý phòng nằm trong [`room.ts`](../backend/apps/game-server/src/room.ts). Quy tắc đặt quân và đồng hồ nằm trong [`applyCommand` và `clockAt`](../backend/packages/game-core/src/game.ts). Hai lệnh `chat` và `leave` thiếu `roomId` trả `invalid-input`. UUID thuộc phòng khác trả `not-in-room`. [`Chat` và `MatchView.leave`](../frontend/apps/web-client/src/online-app.tsx) gửi UUID của phòng đang hiển thị. Khi người chơi xác nhận đầu hàng, giao diện đợi kết quả rồi mới cho rời bằng thao tác tiếp theo.

#### Vì sao cần ba số thứ tự

| Giá trị | Phạm vi | Cách sử dụng |
|---|---|---|
| `seqId` | Một người trong một ván | Gửi `room.seq + 1`. Số đã xử lý nhận ACK thành công nhưng không áp dụng thêm, kể cả khi nội dung gửi lại khác. Số vượt bước bị từ chối. |
| `position` | Độ dài `record.commands` | Phát hiện thao tác lập trên biên bản cũ. Web gửi giá trị này cho `move` dù schema cho phép bỏ qua. `guess` bắt buộc có. Đầu hàng vẫn kiểm tra `seqId` nhưng bỏ qua kiểm tra vị trí. |
| `revision` | Trạng thái toàn phòng | Thay đổi cả khi có chat, người vào hoặc mất kết nối. Máy khách bỏ snapshot có revision nhỏ hơn của cùng UUID. Snapshot bằng revision vẫn có thể cập nhật đồng hồ hoặc dự đoán riêng. |

[`OnlineRoom.move` và `snapshot`](../backend/apps/game-server/src/room.ts) tính các giá trị trên. [`useOnline` và `project`](../frontend/apps/web-client/src/online-connection.ts) kiểm tra schema rồi dựng bàn từ [`replay` và `Timeline.record`](../backend/packages/game-core/src/timeline.ts). Nếu cùng ván và biên bản chỉ dài thêm, máy khách áp dụng phần mới. Hết thời hạn ACK ba giây, máy khách chưa biết chắc lệnh đã thực hiện hay chưa. Nếu socket còn kết nối, client yêu cầu `caro:resync` ngay và chờ trạng thái mới trước khi cho gửi lệnh tiếp. Nếu socket mất kết nối, client chờ đồng bộ lại khi nối được. Không tự phát lại thao tác chưa rõ kết quả.

### Mất kết nối và phục hồi

```mermaid
sequenceDiagram
    participant A as Người còn kết nối
    participant S as Lobby và OnlineRoom
    participant B as Người mất mạng
    B--xS: Kết nối cuối cùng của B bị mất
    S->>S: transport, ghi offlineAt và đóng băng đồng hồ
    S-->>A: caro:sync paused và reconnectUntil
    alt B trở lại trước hạn
        B->>S: Kết nối mới và xác thực lại cùng tài khoản
        S->>S: attach, cộng thời gian tạm dừng
        S-->>A: caro:sync playing
        S-->>B: caro:sync với biên bản, seq và đồng hồ
    else Hết hạn trong khi A còn kết nối
        S->>S: advance, A thắng do disconnect
        S-->>A: caro:sync finished
    else Cả hai vắng mặt lúc hết hạn
        S->>S: advance, abandoned và không tính Elo
    end
```

- [`Lobby.attach`](../backend/apps/game-server/src/lobby.ts) giữ tập kết nối theo tài khoản. Đóng một trong hai tab cùng tài khoản vẫn giữ ghế. Khi mất kết nối cuối cùng, người đang tìm trận rời hàng chờ và khán giả rời phòng. Người đang thi đấu có thời gian nối lại.
- [`OnlineRoom.transport`, `logicalTime` và `advance`](../backend/apps/game-server/src/room.ts) tính hạn 60.000 ms từ khi máy chủ phát hiện mất kết nối. Máy chủ kiểm tra hạn trước khi ghi nhận kết nối trở lại. Khi hai bên đã trở lại, đồng hồ tiếp tục sau khi trừ khoảng tạm dừng. [`gameServer`](../backend/apps/game-server/src/app.ts) gọi `Lobby.sweep` mỗi 150 ms để xét hết giờ ngay cả khi không có lệnh đến.
- Nếu app lên foreground trong lúc socket còn sống, [`useOnline.refresh`](../frontend/apps/web-client/src/online-connection.ts) gọi `caro:resync`. Nếu không nhận được snapshot mới kèm ACK đúng hạn, app thử nối lại. Việc xin trạng thái trên socket còn sống giữ được hàng chờ và vai trò khán giả.
- Phòng đang chơi tồn tại trong RAM. Khởi động lại tiến trình làm mất ván chưa hoàn tất. [`Lobby.sweep`](../backend/apps/game-server/src/lobby.ts) thu hồi phòng đợi sau 20 phút và phòng đã lưu kết quả sau ít nhất 5 phút kể từ khi kết thúc.

### Ghép trận và giới hạn xử lý

[`Lobby.match`, `range` và `lowerBound`](../backend/apps/game-server/src/lobby.ts) xét hàng chờ mỗi 350 ms theo lịch của [`gameServer`](../backend/apps/game-server/src/app.ts). Mỗi người bắt đầu với khoảng ghép ±80 Elo. Sau mỗi 5 giây, khoảng ghép tăng 60 điểm đến tối đa ±800. Chênh lệch phải phù hợp với cả hai người. Ưu tiên người chờ lâu hơn, rồi mới chọn chênh lệch nhỏ hơn nếu cùng thời điểm. Ví dụ, 1200 và 1330 lệch 130 điểm, nên cả hai phải chờ ít nhất 5 giây nếu cùng vào hàng chờ.

[`openQueue`](../backend/apps/game-server/src/queue.ts) dùng `Set` trong RAM khi thiếu `REDIS_URL`. Với Redis, mỗi tiến trình tạo một khóa Sorted Set riêng, lấy Elo làm điểm và ID người chơi làm thành viên. Mỗi lần thêm thành viên đặt lại hạn khóa là 86.400 giây. `Lobby` vẫn giữ hồ sơ, thời điểm vào hàng và kết nối trong RAM. Redis ở đây phục vụ tra cứu hàng đợi. Việc triển khai nhiều máy chủ cần thêm cơ chế định tuyến đến đúng tiến trình và chia sẻ trạng thái nếu muốn ghép người ở các sảnh khác nhau.

| Giới hạn cấu hình | Giá trị | Vị trí kiểm tra |
|---|---|---|
| Phòng, hàng chờ và khán giả | 500 phòng mỗi tiến trình, 1.000 người trong hàng, 64 khán giả mỗi phòng | [`Lobby.newRoom`, `perform`](../backend/apps/game-server/src/lobby.ts), [`OnlineRoom.join`](../backend/apps/game-server/src/room.ts) |
| Yêu cầu HTTP | Mặc định 120 yêu cầu/phút theo IP. Các route đăng ký, đăng nhập, sửa tên và ảnh đặt giới hạn 15/phút. | [`gameServer`](../backend/apps/game-server/src/app.ts), [`accountRoutes`](../backend/apps/game-server/src/accounts.ts) |
| Dữ liệu và sự kiện Socket.IO từ client | `maxHttpBufferSize` là 16 KiB. Tối đa 20 sự kiện lệnh, đo độ trễ và đồng bộ cộng lại trong mỗi cửa sổ một giây trên một socket. | [`gameServer`, `allowEvent`](../backend/apps/game-server/src/app.ts) |
| Thao tác đồng thời | Một thao tác đang xử lý cho mỗi tài khoản. Thao tác khác có thể nhận `busy`. | [`Lobby.attach`, `perform`](../backend/apps/game-server/src/lobby.ts) |

Đây là giới hạn trong mã. Số người chơi đồng thời có thể phục vụ với độ trễ chấp nhận được cần đo riêng. [`Lobby.publish`](../backend/apps/game-server/src/lobby.ts) gửi snapshot chứa cả biên bản cho từng người. Băng thông tăng theo số người nhận và độ dài ván, kể cả khi chỉ cập nhật chat.

## Cơ sở dữ liệu và cách kiểm chứng kết quả

### Quan hệ giữa tài khoản, phiên và ván đấu

```mermaid
erDiagram
    USERS ||--o{ ACCOUNT_SESSIONS : "có phiên"
    USERS ||--o{ MATCHES : "giữ ghế thứ nhất"
    USERS ||--o{ MATCHES : "giữ ghế thứ hai"
    USERS |o--o{ MATCHES : "thắng nếu có"
    USERS {
        uniqueidentifier id PK
        nvarchar username UK
        nvarchar email
        varchar passwordHash
        char tokenHash UK
        bit isGuest
        int eloRating
        int wins
        int losses
        int draws
        varchar avatar
        datetime2 createdAt
    }
    ACCOUNT_SESSIONS {
        char tokenHash PK
        uniqueidentifier userId FK
        datetime2 expiresAt
    }
    MATCHES {
        uniqueidentifier id PK
        varchar roomCode
        varchar mode
        varchar ruleSet
        int boardSize
        uniqueidentifier firstPlayerId FK
        uniqueidentifier secondPlayerId FK
        uniqueidentifier winnerId FK
        varchar endReason
        nvarchar record
        int firstEloDelta
        int secondEloDelta
        datetime2 startedAt
        datetime2 endedAt
    }
```

[Các bảng, khóa và chỉ mục trong `CaroOmni.sql`](../backend/apps/game-server/sql/CaroOmni.sql) quy định ba nhóm dữ liệu.

- `dbo.users` có tên duy nhất và chỉ mục duy nhất có điều kiện cho email khác `NULL`. Elo ban đầu là 1200. `users.tokenHash` phục vụ đường tương thích tài khoản khách cũ. Phiên đăng nhập hiện hành được tra ở `account_sessions.tokenHash` theo [`accountSession`](../backend/apps/game-server/src/accounts.ts).
- `dbo.account_sessions` cho phép một tài khoản có nhiều phiên. Khóa ngoại `userId` có `ON DELETE CASCADE`. Chỉ mục theo `userId, expiresAt` hỗ trợ dọn phiên hết hạn. Đăng xuất xóa bản ghi phiên tương ứng.
- `dbo.matches` dùng UUID của ván làm khóa chính. Mỗi ván có hai người chơi, `winnerId` có thể bằng `NULL` khi hòa hoặc hủy. `record` lưu JSON hợp lệ, gồm cấu hình, thời điểm bắt đầu và danh sách lệnh của lõi game. Cần đọc thêm `endReason` và `winnerId` để phân biệt đầu hàng, mất kết nối và hủy ván vì các kết quả này do [`OnlineRoom.finish` và `completed`](../backend/apps/game-server/src/room.ts) xác định ngoài `Timeline`. Mã phòng sáu ký tự có thể tái sử dụng sau khi giải phóng. Không có bảng lưu chat, dự đoán hoặc phòng đang chơi.

### Lưu một kết quả và cập nhật Elo

```mermaid
sequenceDiagram
    participant C as Các máy khách
    participant L as Lobby
    participant R as Repository
    participant D as SQL Server
    L-->>C: caro:sync finished và kết quả trên máy chủ
    L->>R: settle gọi finish theo UUID của ván
    R->>D: BEGIN TRANSACTION
    R->>D: Đọc matches với UPDLOCK, HOLDLOCK
    R->>D: Đọc hai users với UPDLOCK
    alt Ván chưa được lưu
        R->>D: INSERT biên bản, lý do và hai mức thay đổi Elo
        opt Xếp hạng và không bị hủy
            R->>D: UPDATE Elo và thống kê của cả hai người
        end
    else Ván đã có kết quả
        R->>R: Giữ nguyên hồ sơ đã đọc
    end
    alt Giao dịch thành công
        R->>D: COMMIT
        R-->>L: Trả hai hồ sơ
        L-->>C: caro:sync cập nhật hồ sơ
    else Lỗi trong giao dịch
        R->>D: ROLLBACK
        R-->>L: Báo lỗi để lên lịch thử lại
    end
```

[`Lobby.publish` và `settle`](../backend/apps/game-server/src/lobby.ts) phát kết quả trước rồi mới xếp việc ghi cơ sở dữ liệu. **ACK xác nhận xử lý lệnh ở tầng ứng dụng.** Để chứng minh ván đã lưu cần đối chiếu SQL theo `roomId`. [`Database.transaction`](../backend/apps/game-server/src/database.ts) mở một kết nối ODBC bằng `msnodesqlv8`, chạy các câu lệnh với tham số trên cùng kết nối, commit hoặc rollback rồi đóng kết nối.

[`openRepository.finish` và `updated`](../backend/apps/game-server/src/repository.ts) kiểm tra UUID bên trong giao dịch và dùng khóa cập nhật khi đọc. Nếu UUID đã được lưu, hàm trả lại hồ sơ hiện có. Nếu chưa lưu, hệ thống ghi biên bản và cập nhật thống kê cùng giao dịch. Cách này tránh cộng Elo lần thứ hai khi máy chủ phải thử lại cùng kết quả.

[`eloDelta`](../backend/packages/shared-types/src/index.ts) dùng hệ số K = 32. Với điểm hiện tại R và điểm đối thủ R′, xác suất kỳ vọng là `E = 1 / (1 + 10^((R′ − R) / 400))`. Mức thay đổi là `32 × (S − E)`, làm tròn độ lớn rồi trả lại dấu. S lần lượt bằng 1, 0,5 hoặc 0 khi thắng, hòa hoặc thua. Hai người cùng 1200 chơi xếp hạng và phân thắng thua thì nhận 1216 và 1184. Ván riêng và ván `abandoned` có chênh lệch Elo bằng 0, thống kê xếp hạng giữ nguyên.

### Truy vấn chỉ đọc để đối chiếu sau một ván

Ghi lại `room.roomId` từ `caro:sync` của đúng ván đã kết thúc. Thay UUID minh họa dưới đây trước khi chạy trong SSMS. Mã SQL kiểm tra số dòng, người thắng, lý do, hai mức thay đổi Elo và số lệnh đã lưu. `OPENJSON` cần cơ sở dữ liệu hỗ trợ hàm này.

```sql
USE CaroOmni;
DECLARE @roomId uniqueidentifier = '6d594ae7-5bd6-4f3c-8d31-d9a70c5a54b7';

SELECT COUNT(*) AS savedResults
FROM dbo.matches
WHERE id = @roomId;

SELECT m.id, m.roomCode, m.mode, m.ruleSet, m.boardSize,
       a.username AS firstPlayer, b.username AS secondPlayer,
       w.username AS winner, m.endReason,
       m.firstEloDelta, m.secondEloDelta,
       m.startedAt, m.endedAt,
       ISJSON(m.record) AS validRecord,
       (SELECT COUNT(*) FROM OPENJSON(m.record, '$.commands')) AS commandCount
FROM dbo.matches AS m
JOIN dbo.users AS a ON a.id = m.firstPlayerId
JOIN dbo.users AS b ON b.id = m.secondPlayerId
LEFT JOIN dbo.users AS w ON w.id = m.winnerId
WHERE m.id = @roomId;

SELECT u.username, u.eloRating, u.wins, u.losses, u.draws
FROM dbo.users AS u
JOIN dbo.matches AS m ON u.id IN (m.firstPlayerId, m.secondPlayerId)
WHERE m.id = @roomId;
```

Khi giao dịch hoàn tất, `savedResults` và `validRecord` phải bằng 1, `commandCount` phải khớp `room.record.commands.length`. Một đề nghị hòa hay sự kiện hết giờ cũng có thể là một lệnh. Vì vậy số lệnh có thể khác số quân. `dbo.users` chứa thống kê hiện tại, còn `firstEloDelta` và `secondEloDelta` mô tả riêng ván vừa tra. Nếu muốn xác nhận thay đổi tổng điểm, cần ghi lại điểm trước ván và so sánh trước khi hai tài khoản chơi tiếp.

### Phạm vi bằng chứng và các tình huống lỗi

**Đã thử bằng đường truyền thật trên cùng máy.** Một tiến trình thử riêng dùng bản `game-server/dist` có sẵn, Fastify nghe trên `127.0.0.1` với cổng do hệ điều hành cấp. Các máy khách Node.js dùng `socket.io-client`. Cấu hình kiểu web có cookie và chuyển từ polling sang WebSocket. Cấu hình kiểu app dùng `auth.sessionToken` và kết nối thẳng WebSocket. Các tình huống tương ứng có thể đối chiếu với [bộ test realtime](../backend/apps/game-server/test/realtime.test.ts).

| Phép thử | Kết quả quan sát |
|---|---|
| Hai người, một khán giả và một tab phụ cùng danh tính | Tắt tab phụ vẫn chơi được. Lệnh sai lượt và khán giả đặt quân đều bị từ chối. |
| Chín nước hợp lệ, mỗi lệnh gửi hai lần | Hai bên cùng biên bản chín lệnh. Máy chủ xác định `five` và gọi lưu đúng một lần. |
| Tab cũ gửi `chat` hoặc `leave` khi người chơi đã đổi phòng | Thiếu UUID nhận `invalid-input`. UUID cũ nhận `not-in-room`. Rời trận đang chơi nhận `resign-required`. Đầu hàng rồi rời phòng thành công. Khán giả không nhận tin nhắn riêng. |
| Đăng xuất | Route trả HTTP 200 trong phép thử `app.inject`, kết nối Socket.IO đang mở bị ngắt. Dùng lại phiên đó nhận `invalid-session`. |

**Đã mô phỏng trong bộ nhớ.** Các phép thử trên dùng kho phiên giả, [`memoryRepository`](../backend/apps/game-server/src/repository.ts) và [`openQueue(undefined)`](../backend/apps/game-server/src/queue.ts). Thời gian do đồng hồ thử nghiệm điều khiển. Nối lại sau 59.999 ms khôi phục hai đồng hồ còn 299.000 và 300.000 ms. Lần mất kết nối tiếp theo đạt 60.000 ms dẫn tới `disconnect`. Kho trong RAM ghi một kết quả xếp hạng và trả Elo 1216/1184. Các con số này xác nhận logic ứng dụng trong kịch bản thử.

Hai phép thử bổ sung dùng [`Lobby.settle`, `match` và `close`](../backend/apps/game-server/src/lobby.ts) với dữ liệu giả để đánh giá khả năng phục hồi tại thời điểm khảo sát.

- Khi lần lưu đầu thất bại, máy chủ hẹn thử lại sau 5 giây. Ở bản cũ, người chơi ghép ván mới theo Elo cũ. Bản sửa `02e1cb6` trả `rating-pending` cho tài khoản còn chờ lưu điểm, cập nhật hồ sơ khi thử lại thành công và thử ghi thêm một lần lúc đóng dịch vụ đúng quy trình. Nếu tiến trình dừng trước khi lưu được, dữ liệu chờ trong RAM có thể mất.
- Khi xóa một mục khỏi chỉ mục mô phỏng nhưng vẫn giữ cả hai người trong `Lobby`, bản cũ để cả hai người kẹt ở trạng thái tìm trận. Bản sửa `13e65ce` bổ sung lại mục thiếu từ sảnh và giữ thời điểm bắt đầu chờ. Kịch bản này mô phỏng sự lệch dữ liệu giữa sảnh và chỉ mục. Chưa thử khởi động lại Redis thực tế.

**Phân biệt môi trường.** Các phép thử loopback nêu trên dùng kho trong bộ nhớ. [Lần thử riêng với Chrome, Edge và SQL Server](mobile-qa/README.md) xác nhận biên bản được ghi thật. Redis thực, Android thật và đường truyền giữa hai máy chưa được thử trong phiên này. [Bộ test SQL](../backend/apps/game-server/test/accounts.test.ts) chỉ chạy khi đặt `CARO_AUTH_TEST_DATABASE_URL`. Để chứng minh giao dịch thực tế cần kết quả từ bộ test với cơ sở dữ liệu thử hoặc truy vấn theo UUID thật. Không suy ra hiệu năng mạng diện rộng từ độ trễ trên cùng máy.
