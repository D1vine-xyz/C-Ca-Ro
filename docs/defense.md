# Đánh giá đồ án Lập trình mạng máy tính · Caro Omni

**Ngày 16/12/2026 · Điểm đề xuất 88/100 (8,8/10) · Đủ cơ sở bảo vệ bản web.** Đây là chấm thử theo tiêu chí kỹ thuật bên dưới. Điểm chính thức phụ thuộc đề bài đầy đủ, thang của giảng viên và phần vấn đáp. Chưa đủ bằng chứng nghiệm thu Android trên thiết bị.

[Kiến trúc, 6 sơ đồ và SQL](defense-network.md) · [42 chức năng](defense-product.md) · [30 câu hỏi và demo](defense-qa.md) · [Ảnh kiểm thử](mobile-qa/README.md)

## 01. Kết quả chính

**Cập nhật sau khảo sát** — [Tám mục bổ sung và thử tải SQL](online-checklist.md). Phiên bản mới qua 121/121 kiểm thử, typecheck, build PWA và ký APK debug. Mỗi lượt tải qua bốn mức với tối đa 100 socket đã xác nhận 90/90 kết quả trong SQL Server. Giữ nguyên điểm chấm thử và số liệu lịch sử của mốc 117 kiểm thử bên dưới.

Bản khảo sát [cc9f1c6](https://github.com/D1vine-xyz/C-Ca-Ro/commit/cc9f1c6) và bản chạy sau sửa [48a0e46](https://github.com/D1vine-xyz/C-Ca-Ro/commit/48a0e46) dùng cùng monorepo. Astra rà máy chủ và hợp đồng mạng. Sol rà trải nghiệm, lưu cục bộ và nền tảng. Tera rà cách kiểm chứng và câu hỏi bảo vệ. Agent chính tái hiện lỗi, tích hợp, chạy lại và đối chiếu SQL.

**Điểm đáng trình bày nhất** là một nước đi có thể kiểm chứng ở cả hai máy khách và trong cơ sở dữ liệu. Trong ván minh họa, X đặt tại J8. Chrome và Edge cùng thấy năm quân từ F8 đến J8 và đồng hồ 5:15 / 5:12. Truy vấn SQL cho một dòng, lý do `five` và 9 lệnh. Tua về bước 8 thì J8 trống.

![Chrome ghi nhận chiến thắng](mobile-qa/chrome-five.png)

[Xem bàn tương ứng trên Edge cảm ứng](mobile-qa/edge-five.png) · [Xem bước trước khi kết thúc](mobile-qa/history-eight.png)

## 02. Kiến trúc

React trên web và Capacitor dùng chung giao diện, luật và kiểu dữ liệu. Fastify cung cấp HTTP API. Socket.IO nhận lệnh từ phiên đã xác thực, định tuyến đến Lobby và OnlineRoom. Máy chủ kiểm tra luật với game-core và phát trạng thái riêng cho từng vai trò. SQL Server giữ kết quả bền vững. Redis tùy chọn chỉ hỗ trợ chỉ mục hàng chờ.

[Sơ đồ kiến trúc, trình tự đăng nhập, tạo phòng, đánh, phục hồi, ERD và giao dịch](defense-network.md) dẫn trực tiếp tới tệp thực thi. Bản GPU cổng 4180 dành cho đấu máy. Khi bảo vệ dùng chung cổng 4192 cho hai tài khoản.

## 03. Đối chiếu yêu cầu môn học

Đề bài được cung cấp là “Xây dựng ứng dụng theo mô hình Server/Client, sử dụng các giao thức mạng.”

| Câu hỏi chấm | Minh chứng | Nhận xét |
|---|---|---|
| Có client độc lập và máy chủ xử lý nghiệp vụ? | Chrome và Edge đăng nhập riêng, cùng UUID ván. [Máy chủ](../backend/apps/game-server/src/app.ts) | Đạt trên web. Chưa xác nhận đường truyền giữa hai thiết bị vật lý. |
| Có thiết kế giao thức, dữ liệu và xử lý lỗi? | [Schema Zod](../backend/packages/shared-types/src/online.ts), HTTP status, ACK, số thứ tự, phục hồi | Đạt. Chuẩn bị giải thích phần Socket.IO đảm nhiệm và phần tự viết. |
| Có xử lý đồng thời? | [Lobby](../backend/apps/game-server/src/lobby.ts) quản lý nhiều socket cùng tài khoản, hàng đợi, phòng, giới hạn và lưu kết quả. | Đạt trong một tiến trình. |
| Có chứng cứ tái hiện? | SQL Server, hai trình duyệt và [bộ thử Socket.IO](../backend/apps/game-server/test/realtime.test.ts) | Có bằng chứng trực tiếp, còn thiếu Android và Wi-Fi hai máy. |

Phần yêu cầu đã cung cấp không quy định sinh viên tự viết TCP socket thuần. Khi bảo vệ nên xác nhận cách giảng viên đánh giá thư viện cấp cao, trình bày rõ từng bước bên dưới và tránh nhận công tự cài đặt tầng truyền tải.

## 04. Giao thức và hợp đồng

| Tầng | Vai trò trong Caro | Ví dụ kiểm chứng |
|---|---|---|
| TCP | Truyền byte theo thứ tự trong một kết nối. Khi tạo kết nối mới, ứng dụng vẫn phải khôi phục phiên và phòng. | Đóng Edge, mở lại cùng phiên sau H8. |
| HTTP và JSON | Xác thực, hồ sơ, truy vấn lịch sử và bảng xếp hạng. Demo dùng HTTP nội bộ. Khi công bố ra ngoài LAN cần HTTPS và chuyển tiếp WebSocket. | `GET /api/caro/matches` có phân trang. Người ngoài ván nhận 404 khi hỏi biên bản. |
| Engine.IO, WebSocket và HTTP long polling | Web mặc định có thể nâng cấp từ polling lên WebSocket. App yêu cầu WebSocket. | Xem mục **Thông tin kết nối** bằng cách bấm số ms. |
| Socket.IO | Mã hóa sự kiện, ACK và khôi phục kết nối. Ứng dụng tự quản lý hiệu lực lệnh. | `caro:command`, `caro:sync`, `caro:resync`, `caro:ping`. |
| ODBC / SQL Server | Truy vấn tham số, giao dịch ghi kết quả và Elo, liên kết ván và tài khoản. | [Truy vấn đối chiếu theo UUID](defense-network.md#truy-vấn-chỉ-đọc-để-đối-chiếu-sau-một-ván). |

Phân biệt `seqId` của một người trong ván, `position` là độ dài biên bản và `revision` là phiên bản trạng thái phòng. Chat thay đổi revision dù số nước giữ nguyên. ACK cho biết máy chủ đã xử lý lệnh ở tầng ứng dụng. Kiểm tra SQL riêng để xác nhận kết quả đã lưu. [Mẫu JSON và bảng lệnh](defense-network.md#ví-dụ-dữ-liệu).

## 05. SQL, Elo và hàng chờ

Ba bảng chính [users, account_sessions và matches](../backend/apps/game-server/sql/CaroOmni.sql) đáp ứng luồng demo. Khi ghi, [repository](../backend/apps/game-server/src/repository.ts) kiểm tra ID ván trong giao dịch và cập nhật Elo một lần. Xem lịch sử dùng chỉ mục theo người chơi và thứ tự thời điểm kết thúc, UUID làm tiêu chí phụ. [API](../backend/apps/game-server/src/history.ts) chỉ lấy chi tiết JSON khi mở ván, kiểm tra quyền của cả hai ghế.

Xếp hạng dùng Caro Việt Nam, bàn 15 × 15, đồng hồ 5 phút cộng 3 giây mỗi nước. Cửa sổ ghép bắt đầu ±80 Elo, tăng 60 sau mỗi 5 giây, trần ±800. Cả hai bên đều phải phù hợp. Ván riêng và ván hủy giữ nguyên điểm. Kết quả SQL thứ hai trong kiểm thử dùng hai người cùng 1200, sau đầu hàng thành 1216 và 1184.

Thiếu `REDIS_URL` thì hàng chờ dùng bộ nhớ. Với Redis, khóa được tách theo tiến trình. Mất chỉ mục và mất tiến trình là hai sự cố khác nhau. Khôi phục chỉ mục dựa vào người còn trong sảnh.

## 06. Một web Caro nên có gì?

**Thiết yếu** gồm bàn rõ lượt, luật và kết quả đúng, tạo và vào phòng thuận tiện, hiển thị mất mạng, đồng hồ, đầu hàng, hòa, chơi tiếp và chat. Đồ án này còn yêu cầu đăng nhập trước khi vào bàn.

**Hoàn chỉnh** gồm ghép trận, Elo, bảng xếp hạng, lịch sử, xem lại, khán giả, cấu hình phòng, thiết bị nhỏ và quản lý tài khoản. **Nâng cao** gồm AI, phân tích, thách đấu theo thế, theo dõi mạng, native và tính năng cộng đồng. [Ma trận 12 + 17 + 13 mục](defense-product.md) tách mốc ban đầu, thay đổi đã thử và đề xuất ngoài phạm vi buổi bảo vệ.

## 07. Lỗi và phần đã làm

| Ưu tiên | Tình huống trước sửa | Kết quả sau sửa | Commit |
|---|---|---|---|
| P0 | Thao tác trễ từ phòng trước có thể gửi nhầm chat hoặc kết thúc ván mới. | Bắt buộc đúng UUID khi chat/rời. Đang đấu cần xác nhận đầu hàng riêng. | `f0aeeb7` |
| P0 | A đăng xuất, B nhìn thấy nước của A. | Khóa ván theo máy chủ và tài khoản. B thấy 0 nước, A trở lại đúng ván. | `06f8a36` |
| P1 | Tab cũ ghi đè ván mới, mất phần đi tới sau khi tải lại hoặc đồng hồ sai sau đi lại. | Kiểm tra phiên bản khi ghi, giữ lịch sử và con trỏ, phục hồi mốc giờ. | `e080581`, `cffeb59` |
| P1 | Ghi SQL thất bại tạm thời dẫn tới ghép bằng Elo cũ, mất mục hàng đợi khiến người chơi chờ mãi. | Chặn ghép khi Elo chưa lưu, thử ghi lại, khôi phục mục thiếu mà vẫn giữ thời gian chờ. | `02e1cb6`, `13e65ce` |
| P1 | Hồ sơ thay đổi ở tab khác, ghế người rời phòng vẫn báo hoạt động. | Cập nhật cho đối thủ và đóng quyền cũ sau khi rời. | `ba0d96a` |
| P1 | Mất phản hồi khi socket còn sống, đồng hồ nhảy ngược lúc mất mạng. | Xin snapshot, dừng hiển thị đếm giờ ở mốc cuối. | `d9b806b` |
| P1 | Bot không tải được tệp worker nếu mất Wi-Fi ngay sau vào bàn HTTP LAN. | Worker đi kèm mã web, APK có tệp cục bộ. Cả năm mức đã đáp khi offline. | `b919fdb`, `4539fb3` |
| P2 | Bàn 490 px tràn màn hình ngang cao 375 px, nút sau ván quá hẹp. | Thử chạm xác nhận trên 667 × 375 và kiểm tra nhóm nút hai cột. | `88cb0d8`, `48a0e46` |
| P2 | Thiếu phép đo trực tiếp, lịch sử, xem lại và tái đấu. | Thêm đo tải, chỉ báo mạng, lịch sử có phân quyền, tua biên bản và tái đấu phòng riêng theo đồng thuận. | `9232f2d`, `d2f1c09`, `24b9eba`, `e5f1c42`, `40b204a` |

Ván cục bộ cũ thiếu thông tin chủ sở hữu vẫn nằm trong trình duyệt và được tách khỏi luồng tự nạp. Cần cập nhật các client cũ cùng lúc với server do thay đổi hợp đồng phòng. APK debug dùng IP của phiên thử, có thể đổi trong phần địa chỉ máy chủ.

## 08. Hạn chế kiến trúc

1. Phòng, chuỗi lệnh đang chơi và hàng chờ ghi nằm trong RAM. Đóng dịch vụ đúng trình tự có thử ghi lại, nhưng mất điện hay SQL lỗi kéo dài vẫn có thể mất ván chưa lưu.
2. Mỗi lần đồng bộ có thể mang toàn bộ biên bản và lịch sử chat liên quan. Cần đo ván dài, người xem đông trước khi tối ưu bằng bản cập nhật từng phần.
3. Một tiến trình tuần tự hóa việc lưu. Đo chờ SQL trước khi tách xử lý theo trận hoặc theo cặp tài khoản.
4. Cần thiết kế điều phối phòng và phiên nếu chạy nhiều máy chủ. Bật Redis cho chỉ mục hiện tại chưa thực hiện phần này.
5. PWA và app cần mạng để xác thực ban đầu. Sau khi đã vào bàn, người chơi dùng AI cục bộ hoặc hai người cùng máy khi mất mạng. Bản CUDA phụ thuộc dịch vụ GPU.

## 09. Bằng chứng kiểm thử

Windows, Node 24.21.0, pnpm 11.25.0, ODBC Driver 17, SQL Server CaroOmni và RTX 3050 Laptop. Mốc đầu 111 test, sau sửa 117. Các lần chạy Turbo có sử dụng cache. Bộ SQL được bật bằng `CARO_AUTH_TEST_DATABASE_URL`. Tài khoản và kết quả tạo riêng cho QA đã được dọn.

| Ca | Điều kiện và thao tác | Tiêu chí và kết quả |
|---|---|---|
| T01 | Chạy typecheck, test, coverage, build PWA | Đạt 14/14 tác vụ typecheck, 117/117 test, 5/5 tác vụ build PWA. Riêng game-core có 54 test và 100% câu lệnh, nhánh, hàm, dòng. |
| T02 | Trình duyệt mới vào bàn, đăng ký qua REST, đăng xuất, đăng nhập sai rồi đúng, tải lại | Hiện đăng nhập, đăng xuất về giới thiệu, sai nhận 401, đúng giữ phiên sau reload. |
| T03 | Chrome và Edge qua IP LAN trên cùng Windows, hai tài khoản, mời bằng mã hoặc link, hai tin nhắn, 9 nước | Đạt. X thắng ở J8, cùng giờ, một UUID và một dòng SQL có 9 lệnh. [Ảnh và cách thử](mobile-qa/README.md). |
| T04 | Sau H8 ngắt mạng và đóng Edge, mở lại cùng phiên, đi nước thứ hai | Chrome chờ rồi thấy đủ hai nước. Khán giả xem được, không thấy log trò chuyện riêng. |
| T05 | Mô phỏng mất một ACK và một snapshot ở Chrome | Client xin lại trạng thái, cả hai có đúng một quân. Thử offline lúc đồng hồ 4:58, số hiển thị giữ nguyên. |
| T06 | Đồng hồ thử nghiệm, ngắt rồi nối ở 59.999 và 60.000 ms, lặp lệnh, sai lượt, khán giả đặt quân | Trước hạn phục hồi, chạm hạn xử thua khi một bên vắng. Lặp 9 lệnh vẫn chỉ có 9 lệnh. Sai quyền và sai lượt bị từ chối. |
| T07 | Ghép hạng, kết thúc, xem từ hai tài khoản, truy cập bằng tài khoản thứ ba | Điểm +16/−16, truy vấn ván riêng của người khác nhận 404. Tua về đầu và cuối được trên Chrome và Edge 320 px. |
| T08 | Từ chối rồi mời lại, đổi ghế, khán giả theo dõi, hai người đồng ý hòa | Ván sau có UUID mới, lượt đầu đổi người, hai bản ghi trong lịch sử. Lời mời cũ bị từ chối trong test. |
| T09 | Kho giả lỗi lần đầu và xóa mục chỉ mục mô phỏng | Từ chối ghép bằng điểm cũ, lưu lại qua vòng quét hoặc khi đóng. Khôi phục người chờ sau khi xóa chỉ mục. Chưa thử sự cố Redis thật. |
| T10 | Đổi tài khoản, mở tab cũ, đổi giao diện, đi lại rồi tải trang | Bản lưu tách biệt, không bị ghi đè, có thể tiến tới. |
| T11 | Sảnh online ở 320, 390, 768, 1280, 1920 px × 6 ngôn ngữ. Chọn từng chủ đề. | 30 tổ hợp không tăng chiều rộng tài liệu. 12 nút chủ đề nhận trạng thái đã chọn. Chưa đánh giá chất lượng dịch với người bản ngữ. |
| T12 | Offline sau xác thực trên HTTP LAN và PWA localhost. Thử riêng máy chủ CUDA. | 5 mức bot đều phản hồi, PWA mở trang giới thiệu khi offline, hai người đi được cùng máy. Cổng 4180 trả kết quả nguồn CUDA có thời gian GPU. |
| T13 | Android SDK 36, JDK 22.0.2, build-tools 35.0.0. Build và tải lại APK | APK debug 4.455.729 byte, chữ ký v2 hợp lệ, SHA-256 trùng. ADB không có thiết bị, thiếu emulator. Windows không chạy được Xcode. |

### Đo tải có thể chạy lại

Chạy tại thư mục gốc sau khi cài đặt theo [README](../README.md). Các biến kiểm thử SQL và neural cần cấu hình phù hợp trước khi chạy toàn bộ. Chỉ dùng cơ sở dữ liệu thử đã có schema. Mở cửa sổ PowerShell riêng cho phép đo.

```powershell
pnpm typecheck
pnpm test
pnpm test:coverage
pnpm build:pwa
pnpm bench:ai
$env:CARO_BENCH_ONLINE = '1'
pnpm --filter @caro/game-server exec vitest run test/realtime.test.ts -t 'loopback' --reporter=verbose
```

[Phép đo](../backend/apps/game-server/test/realtime.test.ts) tạo Fastify trên cổng tạm 127.0.0.1, WebSocket thật, phiên giả, kho RAM, đồng hồ ván điều khiển được. Mỗi phòng đánh 9 nước và kết nối lại một bên sau nước thứ hai. Đối chiếu bản ghi hai bên sau mỗi nước. Thời gian đo dùng đồng hồ thực, đơn vị ms. p95 là mốc ít nhất 95% mẫu không vượt quá. Kết quả lần chạy cuối trên bản đã sửa như sau.

| Socket | Phòng | ACK mẫu | ACK TB | ACK p95 | ACK p99 | Bên kia nhận p95 | Nối lại p95 | Event loop p95 | CPU ms | RSS MiB |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|10|5|45|2,59|5,52|6,10|5,63|9,07|10,21|47|139,0|
|20|10|90|3,63|7,41|8,15|7,32|11,40|12,17|94|148,1|
|50|25|225|6,43|9,76|11,61|9,84|23,93|11,69|203|151,8|
|100|50|450|10,34|14,76|17,97|14,84|46,14|16,89|234|160,2|

810 nước, 90 lần nối lại và 90 kết quả khớp, không có ACK lỗi trong mẫu. Snapshot JSON lớn nhất 1.634 byte. CPU và RSS đo chung cả máy chủ, máy khách và Vitest trong tiến trình chạy bài thử. Chưa tính lưu lượng khung, TLS, SQL thật hoặc độ trễ Internet. Mỗi mức chỉ là một đợt ngắn. Ở lần đo trước với 100 socket, p95 ACK là 19,30 ms. Không dùng chênh lệch hai lần để kết luận tăng hiệu năng.

### AI và bộ cài

| Độ khó | Trung bình ms | p95 ms | Chặn đúng |
|---|---:|---:|---:|
| Tập sự | 1,8 | 3,3 | 2/6 |
| Nghiệp dư | 8,5 | 15,2 | 6/6 |
| Chiến thuật | 120,7 | 237,1 | 6/6 |
| Cao thủ | 1.071,7 | 1.500,2 | 6/6 |
| Đại kiện tướng | 2.143,1 | 3.000,2 | 6/6 |

Mỗi mức có 7 mẫu trong [benchmark AI](../backend/packages/ai-engine/bench/run.ts). Đây là kiểm tra thời gian và phòng thủ theo các thế mẫu. Cần đối đầu có kiểm soát mới kết luận sức chơi hoặc Elo của bot.

APK ở `frontend/apps/mobile-app/android/app/build/outputs/apk/debug/app-debug.apk`. Bản tải nội bộ có SHA-256 `5549661CD98E11B307354B500D24D9861247758B37E36208722FCF010A5354FB`. Tệp build và khóa ký ở ngoài Git. Khi có Android, dùng lệnh sau rồi mở ứng dụng, kết nối đúng IP Wi-Fi của máy chủ, kiểm tra đăng nhập, chuyển nền, trở lại, đánh với web và thử lại sau khi đóng app.

```powershell
pnpm mobile:apk
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" devices -l
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" install -r frontend/apps/mobile-app/android/app/build/outputs/apk/debug/app-debug.apk
```

## 10. Chấm thử sau sửa

| Tiêu chí | Điểm | Căn cứ và điều còn thiếu |
|---|---:|---|
| Kiến trúc | 14/15 | Tách luật, UI, lớp mạng. Cần chứng minh phục hồi qua khởi động lại. |
| Giao thức | 14/15 | Phân tầng, schema, ACK, đo RTT. Bổ sung bằng chứng chuyển transport khi mạng yếu. |
| Đồng bộ | 14/15 | Nhiều client, phân quyền, kiểm tra thứ tự. Cần đo ván dài và băng thông. |
| Đồng thời và phục hồi | 12/15 | Qua 100 socket và lỗi tạm thời. Thiếu thử tải kéo dài, nhiều tiến trình và Redis thật. |
| SQL | 9/10 | Ghi một lần, đúng Elo, lịch sử riêng. Chưa có hàng ghi bền vững khi SQL lỗi kéo dài. |
| Tài khoản | 8/10 | Đăng nhập, thu hồi phiên, giới hạn quyền. Cần kiểm tra triển khai HTTPS và vòng đời phiên trên app thật. |
| Sản phẩm | 7/8 | Web đủ một vòng chơi, tái đấu và xem lại. Android chưa nghiệm thu. |
| Kiểm thử | 6/7 | Unit, SQL, trình duyệt, đo tải. Nên tự động chạy E2E hai trình duyệt trong CI. |
| Tài liệu | 4/5 | Có sơ đồ, ca thử, ảnh và câu hỏi. Cần tập vấn đáp và có bằng chứng trên thiết bị thứ hai. |
| **Tổng** | **88/100** | **8,8/10 theo khung đề xuất** |

## 11. Năm câu dễ mất điểm

- “Hai tab có phải hai người chơi?” Hai tab có thể dùng chung phiên. Demo với hai danh tính khác nhau.
- “Đã nhận ACK thì SQL chắc chắn có dòng?” Thao tác được xử lý trước thời điểm ghi hoàn tất. Cần đối chiếu UUID.
- “Tại sao có TCP vẫn cần số thứ tự?” Truyền lại cùng thao tác sau mất phản hồi hoặc qua phiên nối lại có thể gây lặp ở tầng ứng dụng.
- “Redis có cứu được ván khi Node tắt?” Phòng hiện nằm trong RAM. Chỉ mục có khóa theo tiến trình.
- “APK đã chạy trên Android chưa?” Chỉ xác nhận build, chữ ký và tải xuống. Ảnh Edge là trình duyệt cảm ứng mô phỏng.

## 12. Vấn đáp

[30 câu hỏi kèm hướng trả lời và liên kết mã](defense-qa.md) chia thành 10 câu cơ bản, 10 câu kỹ thuật và 10 tình huống. Khi trả lời nên bắt đầu từ một thao tác có thể làm trên màn hình, chỉ ra hàm xử lý, giải thích kết quả và giới hạn.

## 13. Kế hoạch sau bàn giao

Ước tính theo ngày làm việc cho một người, không tính thời gian chờ thiết bị. P0 cần xử lý ngay nếu tái hiện. P1 ưu tiên trước buổi bảo vệ. P2 tăng độ bền, P3 dành cho mở rộng.

| Mốc | Phạm vi, công sức | Nghiệm thu | Rủi ro |
|---|---|---|---|
| Đã sửa P0 | Cách ly ván, tránh lệnh tác động sai phòng | Lặp T03, T06, T10 trước khi phát hành | APK hoặc web cũ còn cache |
| 3 ngày, P1 | 1 ngày thử Android ↔ Chrome, 1 ngày diễn tập gián đoạn và thu bằng chứng, 1 ngày tập demo và truy vấn SQL | Hai máy, một UUID, nối lại đúng bước, bảo vệ trong 10 phút | Cần Android hoặc máy thứ hai |
| 7 ngày, P1 | Thêm 2 ngày tự động hóa E2E và 2 ngày đo tải ván dài với SQL, Redis thật | Chạy lại có báo cáo ACK, tỷ lệ nối lại, SQL và RSS theo thời gian | Môi trường CI cần driver và SQL thử |
| 14 ngày, P2 | Thêm 4 ngày thử lưu bền vững ván đang chơi, 2 ngày thử dừng máy chủ và lỗi ghi kéo dài, 1 ngày rà triển khai | Dừng và mở lại máy chủ vẫn đối chiếu được ván, đồng hồ, thứ tự và một kết quả | Chốt cách tính thời gian gián đoạn và khôi phục phiên |
| Sau đó, P3 | Cân nhắc thông báo đẩy và mùa giải | Chỉ thêm sau khi có nhu cầu và tiêu chí chấp nhận | Tăng chi phí dữ liệu và vận hành |

## 14. Trình diễn trong 10 phút

[Kịch bản từng phút](defense-qa.md#kịch-bản-demo-10-phút) đi từ kiểm tra máy chủ đến mời phòng, chat, mất mạng, tái đấu, xếp hạng và SQL. Chuẩn bị ảnh dự phòng. Khi mở DevTools chỉ trình bày thông điệp nghiệp vụ đã bỏ thông tin phiên.

## 15. Kết luận của người hướng dẫn

- **Chấm bao nhiêu?** 8,8/10 với bằng chứng hiện có theo khung đề xuất.
- **Thể hiện lập trình mạng ở đâu?** Hai client gửi ý định, máy chủ phân xử, phát trạng thái và khôi phục theo phiên. Có thể kiểm tra từng bước.
- **Năm thiếu sót còn lại quan trọng nhất?** Thiết bị thứ hai, mất tiến trình, ghi SQL kéo dài, Redis thực và kiểm thử trình duyệt tự động trong CI.
- **Ưu tiên nào có tác dụng lớn nhất?** Quay demo hai thiết bị, kiểm tra phiên Android, chạy tải dài với SQL/Redis, lưu bền vững trạng thái và tự động hóa hồi quy.
- **Nếu chỉ còn ba ngày?** Giữ ổn định mã, kiểm tra hai thiết bị, tập giải thích mất ACK và nối lại, chuẩn bị truy vấn SQL và diễn tập đủ 10 phút.
