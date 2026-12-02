# Caro Omni

## Monorepo TypeScript · Giai đoạn 1

Yêu cầu Node.js 22.13+ và pnpm 11.25.0. Từ thư mục gốc, chạy các lệnh sau.

```powershell
pnpm install --frozen-lockfile
pnpm build
pnpm typecheck
pnpm test
pnpm test:coverage
```

```text
packages/
  game-core/
    src/board.ts       Bàn cờ, mở rộng biên, kiểm tra đường thắng
    src/game.ts        Máy trạng thái, Swap2, đồng hồ, cầu hòa
    src/timeline.ts    Lịch sử lệnh, undo/redo, tua lại
    src/record.ts      JSON, SGF, dữ liệu chuẩn hóa để ký và xác minh
    src/zobrist.ts     Băm 64-bit cho thế cờ
    src/index.ts       API công khai của lõi
    test/              Kiểm thử bàn cờ, trạng thái và biên bản
  shared-types/
    src/index.ts       Kiểu dữ liệu, schema Zod, Elo
    test/              Kiểm thử schema và Elo
```

Các giai đoạn tiếp theo sẽ đặt AI tại `packages/ai-engine`, renderer và theme tại `packages/ui-kit`, rồi tích hợp `apps/web-client`, `apps/game-server`, `apps/mobile-app` và `apps/desktop-app`.

- `createGame` khởi tạo ván. `applyCommand` xử lý lệnh với timestamp đã được truyền vào. Khi tích hợp chơi mạng, server cấp timestamp và danh tính người chơi. `sequencedCommandSchema` mô tả lệnh đã được phía có thẩm quyền gắn timestamp và danh tính.
- Bàn mở rộng thêm 8 ô mỗi phía khi nước đi cách mép dưới 3 ô. Tọa độ cũ giữ nguyên, có thể xuất hiện tọa độ âm. Số ô cấp phát tối đa mặc định là 16.777.216.
- Kiểm tra thắng có chi phí O(1) theo độ dài chuỗi nhờ lưu độ dài tại hai đầu mỗi chuỗi. Kết quả trả về hai đầu, độ dài thật và 5 ô gồm nước vừa đi để tô sáng. Tạo snapshot bàn cờ có chi phí sao chép phụ thuộc kích thước bàn và số đầu chuỗi.
- Swap2 dùng luật đúng 5, sau khai cuộc quân trắng đi tiếp. Người thứ hai có thể chọn màu hoặc đặt thêm hai quân rồi để người thứ nhất chọn. [Luật Swap2 của RenjuNet](https://gomoku.renju.net/gomokurules/)
- `Timeline` tua lại theo chỉ số lệnh. Biên bản JSON giữ nguyên toàn bộ cấu hình và lệnh. SGF hỗ trợ một nhánh và kích thước tối đa 52×52, với metadata để khôi phục dữ liệu Caro. Dùng JSON cho bàn lớn hơn. Bộ ký và khóa được truyền vào adapter qua `signRecord` và `verifySignedRecord`. [Định dạng SGF FF4](https://www.red-bean.com/sgf/properties.html)

## AI · Giai đoạn 2

`packages/ai-engine` dùng luật thắng và giới hạn mở rộng từ `game-core`. Engine tìm các ô trống trong bán kính 2 quanh quân đã đánh, ưu tiên nước thắng và chặn đe dọa ngay, rồi tìm theo Minimax với Alpha–Beta và Iterative Deepening. Bảng chuyển vị dùng Zobrist hash. Đại kiện tướng có sách cho 4 nước đầu. Hai cấp cao thử chứng minh các chuỗi bốn ép buộc. Đại kiện tướng còn thử nhánh ba mở trong ngân sách tìm kiếm.

| Cấp | Độ sâu tối đa | Ngân sách tìm kiếm |
| --- | ---: | ---: |
| Tập sự | 1 | 300 ms |
| Nghiệp dư | 2 | 600 ms |
| Chiến thuật | 4 | 950 ms |
| Cao thủ | 6 | 1.500 ms |
| Đại kiện tướng | 10 | 3.000 ms |

Khi hết ngân sách, engine giữ kết quả của lần tìm kiếm đã hoàn thành hoặc dùng nước hợp lệ dự phòng. Độ sâu thực tế phụ thuộc thế cờ và máy chạy. Heatmap biểu diễn ước lượng từ điểm thế cờ. AI trả tối đa ba gợi ý, còn giao diện sẽ áp dụng giới hạn lượt dùng.

Để tích hợp vào trình duyệt, tạo một tệp worker của ứng dụng chỉ chứa `import '@caro/ai-engine/worker'`. Tạo Worker dạng module với `new Worker(new URL('./caro-ai.worker.ts', import.meta.url), { type: 'module' })`, rồi gọi `runAiInWorker` từ `@caro/ai-engine/worker-client`. Hàm nhận biên bản ván, cấp độ và tùy chọn hủy bằng `AbortSignal`. Nó kết thúc Worker khi nhận kết quả hoặc khi hủy. [Cách Vite đóng gói Web Worker](https://vite.dev/guide/features.html#web-workers)

Chạy `pnpm bench:ai` để đo thời gian và tỷ lệ chọn đúng trên sáu thế phòng thủ cố định. Benchmark còn dùng thêm một thế trung cuộc để đo thời gian tìm kiếm.

## Bản demo Python

Đồ án Lập trình mạng, đề tài số 7. Hai người chơi vào cùng một phòng bằng trình duyệt hoặc ứng dụng desktop. Cả hai bản dùng chung máy chủ.

## Chạy trên Windows

Cần Python 3.10+ với Tkinter để mở bản desktop. Máy chủ và hai client dùng thư viện chuẩn, không cần cài thêm gói Python.

1. Mở PowerShell trong thư mục dự án và chạy `py caro_server.py`.
2. Mở bản web ở [http://127.0.0.1:8000](http://127.0.0.1:8000).
3. Mở PowerShell thứ hai trong cùng thư mục và chạy `py caro_app.py`. Giữ địa chỉ máy chủ mặc định.
4. Tạo phòng ở một bản, nhập mã phòng ở bản còn lại. Có thể thử với hai trình duyệt hoặc hai cửa sổ app. Nếu máy dùng lệnh `python`, thay `py` bằng `python`.

## Chơi trên hai máy cùng mạng LAN

1. Trên máy chủ, chạy `py caro_server.py --host 0.0.0.0`.
2. Dùng `ipconfig` để xem địa chỉ IPv4 của máy chủ. Máy còn lại mở bản web hoặc đặt địa chỉ trong app desktop thành `http://IP-MÁY-CHỦ:8000`.
3. Nếu Windows hỏi, cho phép Python nhận kết nối trên mạng riêng để máy thứ hai vào được.

Phiên bản này dùng HTTP trong máy và mạng LAN. Phòng lưu trong bộ nhớ và mất khi máy chủ dừng. Một phòng giữ nguyên hai người đã tham gia. Khi rời phòng, tạo phòng mới để bắt đầu một trận khác.

## Luật và giao thức

X đi trước. Hai người luân phiên đánh vào ô trống trên bàn 15×15. Từ 5 quân liên tiếp theo hàng, cột hoặc đường chéo là thắng. Đầy bàn mà chưa có đường thắng là hòa. Khi cả hai bấm **Chơi lại**, phòng bắt đầu ván mới.

- Web client (HTML, CSS, JavaScript) và desktop client (Python Tkinter) gửi yêu cầu HTTP. Dữ liệu ván trao đổi bằng JSON.
- Máy chủ cấp mã phòng và token riêng cho mỗi người. Sau khi vào phòng, client gửi token qua header `Authorization: Bearer …`.
- Máy chủ kiểm tra lượt, tọa độ, ô trống và kết quả. Client định kỳ lấy trạng thái để hiển thị nước đi của người còn lại.

| Phương thức | Đường dẫn | Mục đích |
| --- | --- | --- |
| POST | `/api/rooms` | Tạo phòng, nhận quân X |
| POST | `/api/join` | Gửi mã phòng, nhận quân O |
| GET | `/api/rooms/{code}/state` | Lấy trạng thái hiện tại |
| POST | `/api/rooms/{code}/move` | Gửi `row`, `column` từ 0 đến 14 |
| POST | `/api/rooms/{code}/rematch` | Đồng ý chơi lại |
