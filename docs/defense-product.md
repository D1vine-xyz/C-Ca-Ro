# Khảo sát 42 chức năng của Caro Omni

## Thay đổi sau đánh giá

Xem [tám mục bổ sung và hướng dẫn thử](online-checklist.md) để kiểm tra phiên bản mới. Các mục ✗, ◐ và — ở phần khảo sát ban đầu bên dưới phản ánh mốc lịch sử.

Bảng đối chiếu bên dưới ghi lại **hiện trạng ban đầu** và dùng đường dẫn cố định để có thể kiểm tra lại. Khi chuẩn bị demo, dùng cột kết quả cập nhật dưới đây cho các mục đã thay đổi. Ba cấp là khung đánh giá do nhóm đề xuất cho đồ án.

| Mục | Trạng thái trên bản `48a0e46` | Bằng chứng |
|---|---|---|
| Đầu hàng, tái đấu | Đã thử xác nhận đầu hàng, từ chối và mời lại, đổi ghế, giữ người xem, mã phòng và luật. Tái đấu chỉ có trong phòng riêng. | [Xử lý phòng](../backend/apps/game-server/src/room.ts) · [Ca Socket.IO](../backend/apps/game-server/test/realtime.test.ts) |
| Lịch sử, xem lại | Đã thử từ cả hai phía. Có trang 10 ván, tua lệnh, kết quả và biến động Elo. Người thứ ba bị từ chối. Đã bổ sung tỉ lệ thắng, tổng thắng/hòa/thua, chuỗi thắng và lọc theo chế độ hoặc thời gian. | [API](../backend/apps/game-server/src/history.ts) · [Giao diện](../frontend/apps/web-client/src/match-history.tsx) · [Ảnh](mobile-qa/history-eight.png) |
| Bạn bè và mời đấu | Đã thử hai chiều, quan hệ bền vững, trạng thái sảnh và mời đấu riêng có hạn. | [API và sự kiện](../backend/apps/game-server/src/friends.ts) |
| Khôi phục mật khẩu | Đã thử mã dự phòng một lần và phiên bị thu hồi. Thư gửi qua dịch vụ mô phỏng trong kiểm thử. | [Tài khoản](../backend/apps/game-server/src/accounts.ts) |
| Quản trị | Đã thử phân quyền, tìm tài khoản, ngắt phiên và nhật ký SQL. | [Quản trị](../backend/apps/game-server/src/admin.ts) |
| Thử tải SQL | 10 đến 100 socket, 90 kết quả qua bốn mức trong mỗi lượt. | [Kịch bản và số đo](online-checklist.md#thử-tải-lặp-lại) |
| Lưu cục bộ | Tách theo tài khoản và máy chủ. Kiểm soát ghi đồng thời, phục hồi cả phần lịch sử sau con trỏ. | [Kho lưu](../frontend/apps/web-client/src/storage.ts) · [Quản lý ván](../frontend/apps/web-client/src/model.ts) |
| Mạng và đồng hồ | Đã thử mất ACK kèm snapshot, nối lại, đồng hồ đứng khi rớt mạng, quá hạn 60 giây mô phỏng. Bấm số ms để xem giao thức và số liệu của sảnh. Chưa có cảnh báo vận hành dài hạn. | [Kết nối](../frontend/apps/web-client/src/online-connection.ts) · [Giao thức](defense-network.md) |
| AI và bố cục | 5 mức đáp được khi tắt mạng sau khi vào bàn qua HTTP LAN. Thử bảng ngang 667 × 375 và sảnh 6 ngôn ngữ. | [Đóng gói](../frontend/apps/web-client/vite.config.ts) · [Bố cục](../frontend/apps/web-client/src/play-layout.css) |
| Android | Build APK debug và kiểm chữ ký v2 thành công. Chờ môi trường chạy Android. | [Bằng chứng và giới hạn](mobile-qa/README.md) |

## Mốc trước khi sửa

Phạm vi là Caro Omni ở commit [cc9f1c6][moc], gồm web/PWA, máy chủ online, client Capacitor và bản CUDA. Demo Python giữ trong `frontend/legacy` và `backend/legacy`. Các chức năng chỉ có ở demo này được ghi rõ trong ma trận. Phạm vi kiểm thử thực tế bên dưới là các ca QA trên Chrome và Edge do nhóm cung cấp. Các tệp kiểm thử tự động và tài liệu QA cũ là căn cứ bổ sung, có thể thuộc lần kiểm tra khác. [Cấu trúc và cách chạy][readme] · [QA mobile trước đây][qa]

| Ký hiệu | Ý nghĩa |
| --- | --- |
| ✓ Đã thử | Có kết quả QA trực tiếp cho phần được nêu, chủ yếu trên web Chrome và Edge. |
| ◐ Một phần | Đã có một phần chức năng, hoặc đã có bằng chứng ở một số môi trường nhưng còn thiếu phạm vi nghiệm thu. |
| ◇ Mã | Xác nhận được bằng mã hoặc ca kiểm thử có trong repo, chưa có kết quả QA trực tiếp được cung cấp cho ca đó. |
| ✗ Thiếu | Bản khảo sát thiếu luồng dành cho người dùng hoặc API cần thiết. |
| — Ngoài mục tiêu | Đề xuất để ngoài mục tiêu bảo vệ hiện tại. Ô căn cứ cũng ghi rõ sản phẩm đã có phần nào liên quan. |

## Cấp 1 · Thiết yếu

| Chức năng | Trạng thái | Phạm vi đã có và căn cứ |
| --- | --- | --- |
| Tài khoản | ✓ Đã thử | Đăng ký, đăng nhập, đăng xuất và phiên duy trì bằng cookie trên web. App dùng bearer token và kho phiên theo máy chủ. QA đã thử ba thao tác chính trên web. [`accountRoutes`][accounts] · [`apiFetch`][mobileauth] |
| Hồ sơ | ✓ Đã thử | Xem tên và email của mình, sửa tên, đặt ảnh đại diện. QA đã thử sửa tên và ảnh. Hồ sơ công khai và sửa email chưa nằm trong luồng này. [`AccountPage`][accountui] · [`AccountAvatar`][avatar] · [API hồ sơ và ảnh][profile] |
| Hai người cùng máy | ✓ Đã thử | Hai người đánh luân phiên trên cùng bàn qua `App.issue` và `applyCommand`. Tùy chọn luật, kích thước, đồng hồ trong hộp tạo ván. QA đã chơi chế độ này. [`App`][local] · [`SetupDialog`][dialogs] · [`applyCommand`][game] |
| Đấu với máy | ✓ Đã thử | QA đã nhận nước trả lời ở cả năm mức AI trên web. Client chạy bot trong Worker khi không dùng remote engine. [`App`][botturn] · [`runSearch`][bot] · [Năm mức AI][levels] |
| Chơi trực tuyến | ✓ Đã thử | Chrome và Edge dùng hai tài khoản. Socket.IO xác thực khi kết nối, nhận lệnh và gửi snapshot. QA đã chơi qua phòng riêng và hàng đợi. [`gameServer`][socket] · [`useOnline`][connection] |
| Tạo và vào phòng | ✓ Đã thử | Tạo phòng riêng, vào bằng mã sáu ký tự hoặc liên kết, chọn vào chơi hoặc xem. QA web đã chơi phòng riêng. [`LobbyView.create/join`][lobbyui] · [`Lobby.perform`][lobby] |
| Đồng bộ nước đi và lượt | ✓ Đã thử | Hai phía nhận cùng bàn và lượt, kể cả sau khi kết nối lại. Server kiểm theo người chơi, `seqId` và `position`. Client nhận `revision` rồi dựng bàn từ biên bản. Kho kiểm thử có thêm ca sai lượt và gửi lặp. [`OnlineRoom.move`][roommove] · [`project/useOnline`][connection] · [Kiểm thử giao thức][realtime] |
| Kết quả ván | ✓ Đã thử | Có thắng theo luật, hòa và kết quả khi đầu hàng hoặc mất kết nối. QA đã kiểm hòa, kết quả khi rời và Elo trong SQL. Server ghi một dòng theo ID ván và cập nhật Elo trong cùng giao dịch khi đủ điều kiện. [`OnlineRoom.advance/move`][roommove] · [`Repository.finish`][repo] · [`statusText`][matchui] |
| Đồng hồ | ◐ Một phần | Chọn không giới hạn, theo lượt hoặc Fischer. Có đồng hồ server, tạm dừng khi mất kết nối rồi dùng snapshot mới khi nối lại. Có bằng chứng QA cũ về đếm giờ và mã kiểm thử hết giờ. Đồng hồ trên client vừa mất mạng có thể hiện lại số tại snapshot cũ. [`clockAt`][clock] · [`OnlineRoom.advance`][roomclock] · [`useElapsed`][matchui] · [QA cũ][qa] |
| Đầu hàng | ◐ Một phần | QA tại mốc này xác nhận người chơi bấm **Rời phòng**, xác nhận rồi bị xử thua. Giao thức có intent `resign`. Web chưa có nút **Đầu hàng** riêng ở mốc khảo sát. [`MatchView.leave`][matchleave] · [`OnlineRoom.move/exit`][roommove] |
| Chơi lại | ◐ Một phần | Có **Ván mới** khi chơi cục bộ và đấu máy. Muốn đấu online lại với cùng người, người dùng phải tạo hoặc tham gia phòng lại. Demo Python cũ có bình chọn rematch hai phía. [`App.newMatch`][newmatch] · [Lệnh online][protocol] · [`vote_rematch` của demo cũ][legacyre] |
| Chat | ✓ Đã thử | Hai người chơi nhắn chữ và biểu cảm trong phòng. Có giới hạn một tin mỗi giây và tối đa 40 mục trong snapshot. QA web đã kiểm chat và vai trò khán giả. Khán giả xem ván, còn chat riêng chỉ dành cho hai người chơi. [`Chat`][chatui] · [`OnlineRoom.chat/snapshot`][roomchat] |

## Cấp 2 · Hoàn chỉnh

| Chức năng | Trạng thái | Phạm vi đã có và căn cứ |
| --- | --- | --- |
| Elo | ✓ Đã thử | QA đối chiếu Elo trong SQL. Ván xếp hạng hợp lệ cập nhật Elo và thắng/thua/hòa theo giao dịch ghi kết quả. Ván riêng và ván hủy không làm đổi Elo. [`Repository.finish`][repo] · [Schema kết quả][sqlmatches] |
| Bảng xếp hạng | ✓ Đã thử | API trả tối đa 20 người đã có ván xếp hạng, sắp theo Elo. Sảnh hiển thị thứ hạng, tên và điểm. QA web đã mở bảng. [`repository.leaderboard`][repolead] · [`LobbyView`][leaderui] |
| Ghép trận | ✓ Đã thử | Tìm hoặc hủy tìm trận. Biên độ Elo nới theo thời gian. Hàng đợi có adapter bộ nhớ và Redis tùy cấu hình, phòng vẫn thuộc tiến trình phục vụ. QA web đã ghép hai tài khoản. [`Lobby.match`][matching] · [Adapter hàng đợi][queue] |
| Lịch sử ván | ◐ Một phần | SQL có biên bản và chỉ mục theo hai người chơi. Web có danh sách nước của ván cục bộ đang xem, chưa có màn hình hoặc API phân trang các ván theo tài khoản. [`dbo.matches`][sqlmatches] · [Danh sách nước trong `App`][historyui] · [Các API đã đăng ký][routes] |
| Xem lại ván | ◐ Một phần | Có tua biên bản ở lõi và chức năng chọn nước trong phân tích ngay sau trận. Có adapter JSON/SGF. Chưa mở lại một ván đã lưu SQL từ hồ sơ và chưa có màn trình chiếu toàn ván. [`Timeline.seek`][timeline] · [`PostgameReview`][review] · [Adapter biên bản][record] |
| Thống kê cá nhân | ◐ Một phần | SQL lưu Elo và số thắng/thua/hòa xếp hạng. QA có đối chiếu Elo. Giao diện sảnh chỉ hiển thị tên, Elo và hạng, chưa có tỷ lệ thắng, biến động Elo hay bộ lọc thống kê. [`dbo.users`][sqlusers] · [`Repository.finish`][repo] · [Hồ sơ sảnh][lobbyui] |
| Bạn bè | ✗ Thiếu | Chưa có yêu cầu kết bạn, danh sách bạn bè hay chặn. Luồng mời hiện dùng mã hoặc liên kết phòng. [Schema hiện hành][sqldb] · [Lệnh online][protocol] |
| Trạng thái người chơi | ◐ Một phần | Có trạng thái kết nối người trong phòng, hàng đợi và tình trạng socket của chính mình. Chưa có trạng thái bạn bè online, bận hoặc đang chơi trên toàn hệ thống. [`RoomPlayer`][matchui] · [`OnlineRoom.snapshot`][roomchat] |
| Lời mời | ◐ Một phần | Có mã/liên kết phòng và chuyển từ web sang app bằng `caro://join`. Chưa có hộp thư mời theo tài khoản với nút nhận hoặc từ chối. Mã phòng gắn với đúng máy chủ tạo phòng. [`Invite`][invite] · [Mã hóa và đọc lời mời][invitelink] · [Xử lý mở app][rootinv] |
| Thông báo | ◐ Một phần | Có trạng thái tìm trận, thông báo lỗi và mất kết nối ngay trên màn hình. Chưa có hộp thông báo tài khoản, thông báo lúc chạy nền hay push. [`LobbyView`][leaderui] · [`OnlineApp`][onlineview] · [Phụ thuộc app][mobilepkg] |
| Khán giả | ✓ Đã thử | QA đã kiểm vai trò khán giả. Người xem nhận bàn và kết quả, không có quyền đánh quân và không nhận chat riêng. Có thêm cơ chế đoán nước, bằng chứng hiện là mã và test giao thức. [`MatchView`][matchview] · [`OnlineRoom.guess/snapshot`][roomguess] · [Kiểm thử khán giả][realtime] |
| Mật khẩu phòng | ◇ Mã | Form tạo/vào phòng có mật khẩu tùy chọn, phòng kiểm bằng `accepts`. Repo có test từ chối mật khẩu sai. Chưa có kết quả QA web trực tiếp được cung cấp riêng cho trường hợp này. [`LobbyView.create/join`][lobbyui] · [`OnlineRoom.accepts`][roompass] · [Kiểm thử phòng][realtime] |
| Kết nối lại | ✓ Đã thử | QA web đã ngắt và nối lại rồi tiếp tục ván. Có tối đa 60 giây theo server. Trạng thái phục hồi theo cùng danh tính khi tiến trình còn chạy. App có nhánh lấy snapshot khi trở về foreground. Cần nghiệm thu đóng hẳn app và mở lại trên thiết bị thật. [`Lobby.attach`][lobbyattach] · [`useOnline.refresh`][connection] · [Giao thức reconnect][netdoc] |
| Đổi mật khẩu | ✗ Thiếu | Chưa có API/form đổi mật khẩu sau xác thực lại. Có thể cập nhật `users.passwordHash` rồi thu hồi phiên theo chính sách bằng bảng hiện hành. [`accountRoutes`][accounts] · [Schema tài khoản][sqlusers] |
| Quên mật khẩu | ✗ Thiếu | Chưa có yêu cầu khôi phục, kênh gửi và token một lần có hạn. [`accountRoutes`][accounts] · [Schema tài khoản và phiên][sqldb] |
| Giao diện | ✓ Đã thử | QA web đã xem 12 chủ đề. Có Canvas, phóng to, điều khiển bàn phím và chạm xác nhận. Cần thêm ca landscape màn hình thấp và nghiệm thu luồng native. [`BoardCanvas`][board] · [Chủ đề][themes] · [CSS di động][mobilestyle] |
| Đa ngôn ngữ | ✓ Đã thử | QA web đã chuyển sáu ngôn ngữ gồm Việt, Anh, Nhật, Pháp, Đức và Trung giản thể. Có bộ chọn và lưu locale. Kết quả này xác nhận thao tác đổi ngôn ngữ, chưa bao phủ mọi câu ở mọi màn. [Danh sách ngôn ngữ và hàm `t`][i18n] |

## Cấp 3 · Nâng cao

| Chức năng | Trạng thái | Phạm vi đã có và căn cứ |
| --- | --- | --- |
| AI nâng cao | ◐ Một phần | QA web đã chơi cả năm mức. Bot cục bộ dùng Minimax/alpha–beta và tìm chuỗi đe dọa. Có đường CUDA cho bộ chấm nước và AlphaGomoku ở bàn/luật được hỗ trợ. Bộ chơi mobile dùng Worker. QA GPU cũ có báo chạy trên RTX 3050, chưa có bằng chứng mới cho từng cấu hình ở mốc này. [`search`][search] · [`searchCuda`][cuda] · [`neuralRule`][neural] · [QA cũ][qa] |
| Phân tích sau trận | ◇ Mã | Chọn nước, dựng lại thế trước nước đó, thử nhánh khác, cho AI trả lời và chuyển về nước thật để so sánh. Chưa có QA riêng cho luồng chọn nhánh và AI đáp lại ở bản khảo sát. [`PostgameReview/ReviewPosition`][review] |
| Gợi ý nước đi | ◇ Mã | Ván đấu máy có tối đa ba lượt gợi ý. UI lấy ứng viên và heatmap từ bot. Đây là luồng riêng với bài QA năm mức AI. [`App.hint`][hint] · [`useHint`][model] |
| Thử thách | ✓ Đã thử | QA web đã kiểm QR thử thách, mã hóa thế cờ vào liên kết. Mã có giải thử bằng luật hoặc so với ba ứng viên AI. App có thêm đoán nước cho khán giả, chưa có QA trực tiếp riêng cho phần đoán. [`ChallengeShare/Puzzle`][challenge] · [Mã hóa thế cờ][challengelink] · [`OnlineRoom.guess`][roomguess] |
| Huy hiệu | — Ngoài mục tiêu | Sảnh gắn nhãn hạng theo Elo, chưa có huy hiệu thành tích hoặc lịch sử trao thưởng. Đề xuất hoãn đến sau hồ sơ và lịch sử ván. [Khai báo các hạng Elo][ranks] · [Schema hiện hành][sqldb] |
| Nhiệm vụ | — Ngoài mục tiêu | Có thử thách chia sẻ theo thế cờ. Chưa có nhiệm vụ ngày/tuần, bộ theo dõi tiến độ hay phần thưởng. [`ChallengePage`][challenge] · [Schema hiện hành][sqldb] |
| Giải đấu | — Ngoài mục tiêu | Có ghép từng ván theo Elo. Chưa có đăng ký giải, nhánh đấu, vòng đấu hay xử lý kết quả theo giải. [`Lobby.match`][matching] · [Schema hiện hành][sqldb] |
| Mùa xếp hạng | — Ngoài mục tiêu | Elo được lưu liên tục. Nhóm chủ đề theo mùa thay đổi hình ảnh bàn cờ. Chưa có kỳ xếp hạng, khóa bảng hay lịch sử Elo theo mùa. [`dbo.users`][sqlusers] · [Chủ đề theo mùa][themes] |
| Xem trực tiếp | ◐ Một phần | Xem được ván đang diễn ra nếu biết mã và phòng cho phép khán giả. Chưa có danh mục trận công khai, kênh phát hoặc luồng video. [`LobbyView.join`][lobbyui] · [`OnlineRoom.snapshot`][roomchat] |
| Quản trị | — Ngoài mục tiêu | Cấu hình máy chủ và SQL dành cho người vận hành. Chưa có quyền quản trị ứng dụng, giao diện quản lý người dùng/phòng hoặc nhật ký thao tác quản trị. [Các API đã đăng ký][routes] · [Schema hiện hành][sqldb] |
| Giám sát mạng | ◐ Một phần | Có health endpoint, log máy chủ và trạng thái socket trên UI. Giao thức có cấu hình heartbeat. Chưa có dashboard latency, reconnect rate, lỗi đồng bộ hoặc cảnh báo vận hành. [Health, Socket.IO và heartbeat][socket] · [`useOnline`][connection] |
| Android | ◐ Một phần | Có dự án Gradle, build APK debug, plugin kho phiên và test kiểm tra bundle có Worker. QA cũ có APK ký debug và thử bundle dưới Chromium mô phỏng. Còn thiếu ca app ↔ web trên thiết bị Android thật, foreground và mở lại tiến trình. [Kịch bản build][mobilebuild] · [`BundleTest`][nativebundle] · [QA Android][qa] |
| iOS | ◇ Mã | Có dự án Xcode, cấu hình Capacitor, `SceneDelegate` nhận URL và kho phiên Keychain. Chưa có bằng chứng build/ký/cài/chạy trên iPhone ở phạm vi QA này. [Capacitor][cap] · [`SceneDelegate`][iosscene] · [`CaroSecureStorage`][iosstore] · [QA iOS][qa] |

QA web cũng đã tạo ảnh PNG bản tin sau trận. Bản tin lấy thế cờ và kết quả đang hiển thị để xuất Canvas thành ảnh, phù hợp cho chia sẻ kết quả. [`MatchRecap`][recap]

## Ước lượng P2/P3 tại mốc ban đầu

Các hạng mục đã triển khai được cập nhật ở đầu tài liệu. Thời gian dự kiến trong bảng này là ước tính khi lập kế hoạch.

Ước tính theo ngày công kỹ thuật cho một người đã quen codebase. Số ngày chưa gồm thời gian chờ thiết bị hoặc ký app, cấu hình dịch vụ gửi email và duyệt phát hành. Các gói có thể bàn giao riêng.

| Ưu tiên | Gói cải tiến | Ước tính | Nghiệm thu | Rủi ro và dữ liệu |
| --- | --- | --- | --- | --- |
| P2 | Tách ván theo tài khoản/máy chủ và chống ghi đè giữa các tab | 2–4 ngày | A và B dùng cùng thiết bị vẫn có ván riêng. Đổi chủ đề ở tab cũ giữ đủ nước tab mới. Đi lại rồi tải lại vẫn dùng được Tiến tới. Dọn mốc đồng hồ khi tiếp tục sau khi đi lại. | Dữ liệu cũ không có chủ sở hữu. Giữ bản cũ để nhập có chủ đích, thêm revision và lịch sử/cursor trong IndexedDB. SQL hiện tại đủ. |
| P2 | Chơi lại với cùng đối thủ và đầu hàng tường minh | 2–3 ngày | Người chơi chọn đồng ý hoặc từ chối chơi lại. Hai lần đồng ý tạo đúng một ván mới, giữ luật, tạo ID mới và không ghi lại Elo của ván cũ. Nút đầu hàng có xác nhận và hai bên nhận cùng kết quả. | Tránh yêu cầu muộn áp vào ván mới. Trạng thái rematch có thể dùng phòng trong bộ nhớ. `matches` giữ kết quả từng ID, chưa cần bảng mới. |
| P2 | Lịch sử ván, xem lại và thống kê hồ sơ | 4–6 ngày | Hai tài khoản thấy đúng các ván có quyền xem, phân trang bằng cursor ổn định, mở lại được sau khi phòng hết hạn. Có tua tới từng nước và số thắng/thua/hòa khớp SQL. | Xác định rõ ván riêng, công khai và phạm vi ván xếp hạng. Dùng `matches.record`, hai chỉ mục người chơi và `users`. Đo truy vấn phân trang trước khi bổ sung chỉ mục. |
| P2 | Đổi và khôi phục mật khẩu | 3–5 ngày | Đổi mật khẩu yêu cầu xác thực lại. Link khôi phục hết hạn và chỉ dùng được một lần. Phản hồi yêu cầu không tiết lộ email có tồn tại. Kiểm tra đăng nhập lại và xử lý các phiên cũ. | Phụ thuộc kênh gửi email và chính sách thu hồi phiên. Đổi mật khẩu dùng bảng hiện tại. Khôi phục có thể thêm một bảng nhỏ chứa băm token, tài khoản, thời hạn và thời điểm sử dụng. |
| P2 | Ổn định reconnect, đồng hồ và nghiệm thu mobile | 3–5 ngày sau khi có thiết bị | Thử Android ↔ web trên hai thiết bị. Thử ngắt mạng, chuyển nền, mở lại trước hạn và giữ nước cuối/lượt/đồng hồ. Kiểm tra bàn và chạm xác nhận ở portrait 320 px, landscape 667 × 375. Lặp ca chính trên iPhone khi có máy build và ký. | Cần phân biệt mô phỏng browser và thiết bị thật. Giữ cache đích vào lại theo tài khoản/máy chủ, dùng dữ liệu server để xác nhận. Chưa cần đổi SQL nếu phạm vi vẫn là reconnect vào tiến trình còn chạy. |
| P3 | Tìm trận đang diễn ra và quan sát mạng | 3–5 ngày | Sảnh chỉ liệt kê ván chủ phòng cho phép công khai. Thu được số socket, độ trễ ACK, reconnect thành công, lỗi stale/sequence và lỗi ghi kết quả trên dashboard thử nghiệm. | Không đưa mã/mật khẩu phòng riêng hoặc dữ liệu chat vào metrics. Danh mục trận đang diễn ra có thể lấy từ Lobby. Dùng hệ metrics/log cho chuỗi thời gian. |
| P3 | Bạn bè, trạng thái và mời theo tài khoản | 5–8 ngày | Gửi/nhận/từ chối lời mời, quyền chặn, trạng thái chỉ hiện cho người có quyền, lời mời đúng máy chủ và có hạn. Có trạng thái đã đọc nếu thêm hộp thư, kiểm chống gửi lặp. | Thống nhất quyền riêng tư và vòng đời lời mời trước. Quan hệ lâu dài phù hợp bảng `friendships`. Chỉ thêm `notifications` nếu lưu hộp thư. Presence tạm thời dùng bộ nhớ hoặc Redis khi cần chia sẻ giữa nhiều tiến trình. |
| P3 | Thành tích, mùa, giải và quản trị | Ước tính riêng khi chốt yêu cầu | Mỗi tính năng có dữ liệu kiểm lại được và quy tắc xử lý ván hủy, sai giờ hay ghi lặp. Chốt trước ai được quản trị và thao tác nào cần lưu dấu. | Hoãn schema cho đến khi chốt phạm vi. Mùa có thể cần `seasons` và bảng điểm theo mùa. Giải cần thực thể giải, người tham dự và ghép cặp. Chỉ thêm bảng huy hiệu, tiến độ nhiệm vụ hoặc nhật ký quản trị khi luồng tương ứng được triển khai. |

### SQL Server có cần thêm bảng ngay không?

Ba bảng hiện tại đủ để bảo vệ tài khoản, phiên, trận online và Elo. `users` có thông tin nhận dạng, ảnh và số liệu tổng hợp. `account_sessions` quản lý phiên. `matches` chứa kết quả và biên bản, đồng thời đã có hai chỉ mục tra theo người chơi. Lịch sử, replay và thống kê cơ bản có thể tận dụng dữ liệu đang lưu. Room state, rematch và presence tạm thời vẫn có thể sống trong tiến trình. Nếu sau này yêu cầu phục hồi ván đang đấu sau khi máy chủ khởi động lại, cần đặc tả cách checkpoint trạng thái và đồng hồ trước khi chọn kho dữ liệu. [Schema SQL][sqldb] · [Giao dịch ghi kết quả][repo] · [Vòng đời phòng][lobbyattach]

Các bảng bền vững nên đi sau nhu cầu cụ thể. Token khôi phục, quan hệ bạn bè và hộp thông báo có vòng đời khác với kết quả trận nên là những ứng viên hợp lý khi thêm chức năng. Với giám sát mạng, ưu tiên công cụ log và metrics để tránh đưa tải ghi của vận hành vào database phục vụ ván đấu.

### Kết luận bàn giao

Caro Omni có thể trình diễn trọn vòng chơi web từ tài khoản, phòng và đồng bộ đến kết quả SQL. Tuyến đặc trưng của môn học là hai trình duyệt, một phòng có đồng hồ, một lần mất kết nối và một kết quả duy nhất đối chiếu trong SQL. Bản đánh giá này ghi nhận rematch online, lịch sử/hồ sơ thống kê và biến thể native theo đúng mức độ đã có trước khi đưa vào phần cam kết của buổi bảo vệ.

[moc]: https://github.com/D1vine-xyz/C-Ca-Ro/commit/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b
[readme]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/README.md
[qa]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/docs/mobile-qa/README.md#L3
[accounts]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/backend/apps/game-server/src/accounts.ts#L62
[mobileauth]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/frontend/apps/web-client/src/mobile-server.ts#L82
[accountui]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/frontend/apps/web-client/src/account.tsx#L50
[avatar]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/frontend/apps/web-client/src/account-avatar.tsx#L36
[profile]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/backend/apps/game-server/src/accounts.ts#L76
[local]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/frontend/apps/web-client/src/app.tsx#L66
[dialogs]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/frontend/apps/web-client/src/dialogs.tsx#L38
[game]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/backend/packages/game-core/src/game.ts#L243
[botturn]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/frontend/apps/web-client/src/app.tsx#L114
[bot]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/frontend/apps/web-client/src/bot.ts#L14
[levels]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/backend/packages/ai-engine/src/levels.ts#L1
[socket]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/backend/apps/game-server/src/app.ts#L67
[connection]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/frontend/apps/web-client/src/online-connection.ts#L32
[lobbyui]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/frontend/apps/web-client/src/online-app.tsx#L34
[lobby]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/backend/apps/game-server/src/lobby.ts#L173
[roommove]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/backend/apps/game-server/src/room.ts#L199
[realtime]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/backend/apps/game-server/test/realtime.test.ts#L145
[repo]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/backend/apps/game-server/src/repository.ts#L88
[matchui]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/frontend/apps/web-client/src/online-app.tsx#L141
[clock]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/backend/packages/game-core/src/game.ts#L99
[roomclock]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/backend/apps/game-server/src/room.ts#L172
[matchleave]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/frontend/apps/web-client/src/online-app.tsx#L289
[newmatch]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/frontend/apps/web-client/src/app.tsx#L226
[protocol]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/backend/packages/shared-types/src/online.ts#L38
[legacyre]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/backend/legacy/caro_server.py#L90
[chatui]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/frontend/apps/web-client/src/online-app.tsx#L222
[roomchat]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/backend/apps/game-server/src/room.ts#L238
[sqlmatches]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/backend/apps/game-server/sql/CaroOmni.sql#L83
[repolead]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/backend/apps/game-server/src/repository.ts#L85
[leaderui]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/frontend/apps/web-client/src/online-app.tsx#L119
[matching]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/backend/apps/game-server/src/lobby.ts#L263
[queue]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/backend/apps/game-server/src/queue.ts
[historyui]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/frontend/apps/web-client/src/app.tsx#L286
[routes]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/backend/apps/game-server/src/app.ts#L54
[timeline]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/backend/packages/game-core/src/timeline.ts#L62
[review]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/frontend/apps/web-client/src/postgame-review.tsx#L34
[record]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/backend/packages/game-core/src/record.ts#L26
[sqlusers]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/backend/apps/game-server/sql/CaroOmni.sql#L13
[sqldb]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/backend/apps/game-server/sql/CaroOmni.sql
[invite]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/frontend/apps/web-client/src/online-app.tsx#L183
[invitelink]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/frontend/apps/web-client/src/room-invitation.ts#L13
[rootinv]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/frontend/apps/web-client/src/root-app.tsx#L114
[onlineview]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/frontend/apps/web-client/src/online-app.tsx#L351
[mobilepkg]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/frontend/apps/mobile-app/package.json
[matchview]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/frontend/apps/web-client/src/online-app.tsx#L254
[roomguess]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/backend/apps/game-server/src/room.ts#L142
[roompass]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/backend/apps/game-server/src/room.ts#L64
[lobbyattach]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/backend/apps/game-server/src/lobby.ts#L47
[netdoc]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/docs/mobile-network.md#L114
[board]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/frontend/apps/web-client/src/board-canvas.tsx#L186
[themes]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/frontend/packages/ui-kit/src/themes.ts#L4
[mobilestyle]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/frontend/apps/web-client/src/mobile.css#L41
[i18n]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/frontend/apps/web-client/src/i18n.ts#L11
[search]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/backend/packages/ai-engine/src/search.ts#L86
[cuda]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/backend/packages/ai-engine/src/cuda-search.ts#L39
[neural]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/backend/packages/ai-engine/src/neural.ts#L10
[hint]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/frontend/apps/web-client/src/app.tsx#L203
[model]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/frontend/apps/web-client/src/model.ts#L102
[challenge]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/frontend/apps/web-client/src/challenge.tsx#L16
[challengelink]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/frontend/apps/web-client/src/challenge-link.ts#L21
[ranks]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/frontend/apps/web-client/src/online-app.tsx#L25
[mobilebuild]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/frontend/apps/mobile-app/scripts/build-mobile.mjs#L28
[nativebundle]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/frontend/apps/mobile-app/android/app/src/androidTest/java/vn/caro/omni/BundleTest.java#L14
[cap]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/frontend/apps/mobile-app/capacitor.config.json
[iosscene]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/frontend/apps/mobile-app/ios/App/App/SceneDelegate.swift#L7
[iosstore]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/frontend/apps/mobile-app/ios/App/App/CaroSecureStorage.swift#L10
[recap]: https://github.com/D1vine-xyz/C-Ca-Ro/blob/cc9f1c63047c2c8e9ae3c2c0b28cd75aaf98dc5b/frontend/apps/web-client/src/match-recap.tsx#L43
