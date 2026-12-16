# Phản biện Caro Omni

## Cơ bản

1. **Vì sao chọn Socket.IO?** Thư viện cung cấp sự kiện hai chiều, ACK và kết nối lại. Luật phòng và đồng bộ do ứng dụng tự xử lý.

   Xem [app.ts](../backend/apps/game-server/src/app.ts), `gameServer`.
2. **Socket.IO khác WebSocket?** WebSocket là giao thức hai chiều. Socket.IO là thư viện và giao thức riêng có sự kiện, ACK và kết nối lại, có thể dùng WebSocket hoặc transport khác. Máy khách WebSocket thuần không mặc nhiên tương thích.

   Xem [app.ts](../backend/apps/game-server/src/app.ts), `gameServer`.
3. **HTTP và Socket.IO dùng ở đâu?** HTTP phục vụ tài nguyên, đăng nhập và API. Socket.IO truyền lệnh và snapshot ván.

   Xem [app.ts](../backend/apps/game-server/src/app.ts), `gameServer`. [accounts.ts](../backend/apps/game-server/src/accounts.ts), `accountRoutes`.
4. **TCP đã theo thứ tự, vì sao cần seqId?** TCP giữ thứ tự byte trong kết nối sống, không xác định lệnh đã thực hiện trước khi mất ACK. Server giữ số thứ tự từng người và không áp dụng lại số cũ.

   Xem [room.ts](../backend/apps/game-server/src/room.ts), `OnlineRoom.move`.
5. **Nhận diện tài khoản thế nào?** Server xác thực cookie hoặc token phiên khi bắt tay, tra phiên và gắn hồ sơ vào socket thay vì tin ID tùy ý trong nước đi.

   Xem [app.ts](../backend/apps/game-server/src/app.ts), `gameServer`. [accounts.ts](../backend/apps/game-server/src/accounts.ts), `accountSession`.
6. **Vì sao mã phòng chưa đủ để tham gia?** Mã thuộc server tạo phòng. Người nhận cần đến đúng origin truy cập được. localhost trên điện thoại trỏ về điện thoại.

   Xem [lobby.ts](../backend/apps/game-server/src/lobby.ts), `Lobby.perform`. [room-invitation.ts](../frontend/apps/web-client/src/room-invitation.ts).
7. **Ai quyết định lượt và luật thắng?** Server xử lý ý định theo trạng thái phòng và game-core rồi phát trạng thái. Sửa giao diện không đủ tạo nước hợp lệ.

   Xem [room.ts](../backend/apps/game-server/src/room.ts), `OnlineRoom.move`. [game.ts](../backend/packages/game-core/src/game.ts), `applyCommand`.
8. **Phòng riêng khác ghép hạng?** Phòng riêng dùng để mời nhau. Ghép hạng chọn người đợi theo Elo và kết quả đủ điều kiện cập nhật xếp hạng.

   Xem [lobby.ts](../backend/apps/game-server/src/lobby.ts), `Lobby.perform`, `Lobby.match`. [repository.ts](../backend/apps/game-server/src/repository.ts), `updated`.
9. **SQL lưu gì?** SQL lưu hồ sơ, phiên và kết quả ván kết thúc gồm biên bản và biến động Elo. Ván đang diễn ra ở bộ nhớ tiến trình.

   Xem [repository.ts](../backend/apps/game-server/src/repository.ts), `openRepository`. [lobby.ts](../backend/apps/game-server/src/lobby.ts), `Lobby`.
10. **Có chơi offline không?** README hiện tại yêu cầu kết nối xác thực và vào bàn. Sau đó chế độ cùng máy hoặc AI cục bộ có thể tiếp tục khi mạng tạm mất.

   Xem [root-app.tsx](../frontend/apps/web-client/src/root-app.tsx). [game-access.ts](../frontend/apps/web-client/src/game-access.ts).

## Kỹ thuật

11. **Hai người tranh một ô?** Server xử lý theo trạng thái hiện tại, kiểm tra vai trò, lượt, vị trí và luật ô trống. Lệnh không còn hợp lệ bị từ chối. Không nhận hai quân vào một ô.

   Xem [room.ts](../backend/apps/game-server/src/room.ts), `OnlineRoom.move`. [game.ts](../backend/packages/game-core/src/game.ts), `applyCommand`.
12. **Mất ACK sau khi server đã đánh?** Sau 3 giây, client còn kết nối sẽ gửi `caro:resync`. Máy chủ trả trạng thái mới. Nếu lệnh được gửi lại với seqId cũ, server trả thành công mà không áp dụng lại. Không khẳng định client tự gửi lại mọi lệnh.

   Xem [online-connection.ts](../frontend/apps/web-client/src/online-connection.ts), `send`. [room.ts](../backend/apps/game-server/src/room.ts), `OnlineRoom.move`.
13. **Lưu kết quả và cộng Elo một lần thế nào?** Lobby quản lý việc lưu trong tiến trình. SQL dùng transaction và khóa kiểm tra ID trận, chỉ chèn và cập nhật nếu chưa có. Bảo đảm phụ thuộc ID trận và cơ sở dữ liệu.

   Xem [lobby.ts](../backend/apps/game-server/src/lobby.ts), `Lobby.settle`. [repository.ts](../backend/apps/game-server/src/repository.ts), `openRepository` và `finish`.
14. **Vì sao dùng đồng hồ server?** Server cấp thời gian xử lý và duy trì thời gian logic để không phụ thuộc đồng hồ client. Khoảng ngắt được tính vào thời gian tạm dừng.

   Xem [room.ts](../backend/apps/game-server/src/room.ts), `now`, `OnlineRoom.logicalTime`, `OnlineRoom.transport`, `OnlineRoom.advance`.
15. **Node xử lý đồng thời thế nào?** Event loop tiếp nhận callback và I/O bất đồng bộ. Mã đồng bộ chạy đến khi nhường quyền. Cờ busy hạn chế lệnh chồng cùng hồ sơ, matching ngăn ghép chồng trong một tiến trình.

   Xem [lobby.ts](../backend/apps/game-server/src/lobby.ts), `Lobby.attach`, `Lobby.match`.
16. **Hai tab cùng tài khoản thành hai người?** Không. Lobby dùng ID hồ sơ làm khóa và giữ tập kết nối. Chỉ khi kết nối cuối mất mới đánh dấu offline. Hai tab chia sẻ vai trò.

   Xem [lobby.ts](../backend/apps/game-server/src/lobby.ts), `Lobby.attach`.
17. **Redis thực sự làm gì?** Khi có URL, hàng đợi dùng Redis sorted set với Elo là score. Mỗi tiến trình tạo key UUID riêng và TTL. Do key cách ly, đây không phải hàng đợi chung liên server. Thiếu URL thì dùng Set trong bộ nhớ.

   Xem [queue.ts](../backend/apps/game-server/src/queue.ts), `openQueue`.
18. **Có thể tăng số server tùy ý?** Phòng và người chơi ở bộ nhớ lobby, key Redis tách theo tiến trình. Cần định tuyến theo phòng, trạng thái chia sẻ và phối hợp liên tiến trình.

   Xem [lobby.ts](../backend/apps/game-server/src/lobby.ts), `Lobby`. [queue.ts](../backend/apps/game-server/src/queue.ts), `openQueue`.
19. **Tự viết gì, thư viện làm gì?** Fastify/Socket.IO cung cấp hạ tầng. Zod kiểm tra schema. Redis và driver SQL truy cập dịch vụ. Luật, phòng, trình tự lệnh, ghép trận và xử lý kết quả nằm trong mã dự án.

   Xem [app.ts](../backend/apps/game-server/src/app.ts), `gameServer`. [room.ts](../backend/apps/game-server/src/room.ts), `OnlineRoom`. [lobby.ts](../backend/apps/game-server/src/lobby.ts), `Lobby`.
20. **position khác seqId thế nào?** seqId theo dõi thứ tự lệnh từng người. Position đối chiếu timeline, ngăn ý định cũ áp dụng vào thế cờ mới, kể cả sau nước tự sinh do hết giờ.

   Xem [room.ts](../backend/apps/game-server/src/room.ts), `OnlineRoom.move`. [realtime.test.ts](../backend/apps/game-server/test/realtime.test.ts), ca opening command cũ.

## Tình huống

21. **Mất mạng rồi trở lại?** Khi kết nối cuối mất, server đánh dấu offline và tạm dừng. Trở lại trong khoảng cho phép thì nhận snapshot gồm biên bản, lượt và đồng hồ rồi tiếp tục.

   Xem [lobby.ts](../backend/apps/game-server/src/lobby.ts), `Lobby.attach`, `Lobby.sync`. [room.ts](../backend/apps/game-server/src/room.ts), `OnlineRoom.transport`, `OnlineRoom.snapshot`.
22. **Quá 60 giây không trở lại?** Nếu chỉ một người vắng, người còn lại thắng. Nếu cả hai vắng, ván bị hủy. Cần kiểm tra kết quả thực tế khi demo.

   Xem [room.ts](../backend/apps/game-server/src/room.ts), `OnlineRoom.advance`.
23. **Tắt server giữa ván rồi bật lại?** Kết nối mất và ván đang chơi trong bộ nhớ không được bảo đảm khôi phục sau khi tiến trình chết. Kết quả đã commit SQL vẫn thuộc cơ sở dữ liệu. Khác với reconnect khi client mất mạng.

   Xem [lobby.ts](../backend/apps/game-server/src/lobby.ts), `Lobby`. [repository.ts](../backend/apps/game-server/src/repository.ts), `openRepository`.
24. **Chat hoặc leave trễ từ phòng cũ?** Server đối chiếu roomId bắt buộc với phòng hiện tại và từ chối nếu không khớp, tránh tác động nhầm phòng mới.

   Xem [lobby.ts](../backend/apps/game-server/src/lobby.ts), `Lobby.perform`. [online.ts](../backend/packages/shared-types/src/online.ts), `onlineCommandSchema`.
25. **Rời phòng đang chơi và đầu hàng?** Leave của người đang đấu bị từ chối với resign-required. Cần gửi đầu hàng. Đầu hàng được nhận cả khi playing hoặc paused và ghế đối diện thắng.

   Xem [lobby.ts](../backend/apps/game-server/src/lobby.ts), `Lobby.perform`. [room.ts](../backend/apps/game-server/src/room.ts), `OnlineRoom.move`.
26. **Người xem có đánh được không?** Server xác định vai trò từ thành viên phòng. Move chỉ nhận hai ghế người chơi. Quyền xem không đồng nghĩa quyền sửa bàn.

   Xem [room.ts](../backend/apps/game-server/src/room.ts), `OnlineRoom.role`, `OnlineRoom.move`.
27. **Lệnh sai định dạng hoặc gửi quá nhiều?** Server kiểm tra schema trước khi chuyển tới lobby và giới hạn tốc độ theo socket. Dữ liệu sai hoặc vượt hạn mức bị từ chối. Kiểm tra luật vẫn cần thực hiện sau đó.

   Xem [app.ts](../backend/apps/game-server/src/app.ts), `gameServer`, `allowEvent`.
28. **Đăng xuất khi socket đang mở?** Server thu hồi phiên và ngắt socket trong nhóm phiên. Socket mới phải xác thực lại.

   Xem [app.ts](../backend/apps/game-server/src/app.ts), `gameServer`. [accounts.ts](../backend/apps/game-server/src/accounts.ts), `accountRoutes`.
29. **Test pass có chứng minh SQL và điện thoại thật hoạt động?** Không. Test SQL bị bỏ qua khi thiếu CARO_AUTH_TEST_DATABASE_URL. Tài liệu QA nêu giới hạn Android thật, emulator và iOS. Cần báo điều kiện và môi trường thực tế.

   Xem [accounts.test.ts](../backend/apps/game-server/test/accounts.test.ts), `describe.skipIf`. [README.md](../docs/mobile-qa/README.md).
30. **Server đạt giới hạn phòng?** Mỗi tiến trình nhận tối đa 500 phòng. Lệnh tạo phòng có thể nhận `capacity`. Phép thử lớn nhất đã chạy là 100 socket với 50 phòng trên cùng máy. Chưa đo ngưỡng bão hòa.

   Xem [lobby.ts](../backend/apps/game-server/src/lobby.ts), `Lobby.newRoom`, `Lobby.match`.

## Kịch bản demo 10 phút

Chuẩn bị hai tài khoản thử, Chrome và Edge dùng cùng địa chỉ máy chủ, SSMS đã kết nối CaroOmni. Mở trước [sơ đồ và câu truy vấn](defense-network.md). Lưu sẵn [ảnh đối chiếu](mobile-qa/README.md) để minh họa nếu buổi bảo vệ mất mạng.

| Thời gian | Thao tác | Điều cần chứng minh |
|---|---|---|
| 0:00–1:00 | Mở `/api/caro/health`, chỉ vào sơ đồ, nêu vai trò React, Fastify, Socket.IO và SQL. | Hai máy khách độc lập cùng kết nối một tiến trình. |
| 1:00–2:30 | Đăng nhập trên hai trình duyệt. A tạo phòng riêng, B dán link hoặc mã. Bấm số ms ở thanh điều hướng. | Phân biệt phiên với mã phòng. Chỉ ra transport thật và độ trễ khứ hồi. |
| 2:30–4:00 | A đánh H8, hai phía nhắn tin. Xem sự kiện trong DevTools của tài khoản thử, chỉ hiển thị trường nghiệp vụ. | Phân biệt ACK, `seqId`, `position`, `revision`. Tin nhắn có thể đổi revision khi bàn vẫn có một quân. |
| 4:00–5:30 | Ngắt mạng và đóng trang B. A thấy chờ nối lại. Khôi phục trước hạn và mở bằng phiên B, đi I8. | H8 còn nguyên, đồng hồ tiếp tục, hai người cùng nhìn thấy I8. |
| 5:30–6:30 | B xác nhận đầu hàng. Hai bên tái đấu, đổi người đi trước rồi thỏa thuận hòa. | Mã mời có thể giữ nguyên trong khi hai ván có UUID riêng. |
| 6:30–8:00 | Rời phòng, cả hai chọn Tìm trận. Chơi hết một ván xếp hạng. | Điểm chỉ thay đổi sau ván xếp hạng hợp lệ. Nếu cả hai cùng 1200, kết quả thắng thua là 1216 và 1184. |
| 8:00–9:00 | Mở Lịch sử đấu, tua biên bản, lấy ID từ phản hồi `GET /api/caro/matches` rồi truy vấn theo ID trong SSMS. | Đối chiếu đúng một bản ghi, người thắng, số lệnh và Elo. |
| 9:00–10:00 | Nêu phạm vi đo 100 socket, máy chủ dừng giữa ván và khả năng thử trên thiết bị. | Phân biệt mất mạng một client với mất bộ nhớ của máy chủ. Nêu giới hạn đo cùng máy. |

Nếu dùng chung Wi-Fi mà mất Internet, giữ nguyên máy chủ LAN. Nếu phải chuyển sang hai trình duyệt trên cùng một máy, nêu rõ thay đổi khi trình bày. Không trình chiếu cookie, mật khẩu hoặc mã phiên.
