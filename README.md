# Caro Omni

## Chạy thử nhanh

Mở PowerShell ở thư mục dự án và chạy:

```powershell
pnpm install --frozen-lockfile
pnpm dev:online
```

Giữ cửa sổ PowerShell mở và vào [Caro Omni trên máy này](http://127.0.0.1:4190). Bạn có thể đấu máy hoặc chơi hai người cùng máy ở màn hình đầu. Để thử chơi mạng, tạo phòng ở cửa sổ thường và nhập mã phòng trong một cửa sổ ẩn danh để có hai phiên khách riêng. Nhấn Ctrl+C trong PowerShell để dừng máy chủ.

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
frontend/
  apps/web-client/     React, Canvas, AI Worker và chơi ngoại tuyến
  packages/ui-kit/     Chủ đề, hình học và renderer bàn cờ
  legacy/              Client desktop Python và client web của bản demo
backend/
  apps/game-server/    Fastify, Socket.IO, phòng và ghép trận online
  legacy/              Máy chủ HTTP và luật chơi của bản demo Python
  packages/
    game-core/         Bàn cờ, luật, đồng hồ, lịch sử và biên bản
    shared-types/      Kiểu dữ liệu, schema Zod và Elo
    ai-engine/         Tìm nước đi, gợi ý và Web Worker
```

Frontend và máy chủ thời gian thực dùng các package TypeScript dùng chung qua tên package `@caro/*`.

- `createGame` khởi tạo ván. `applyCommand` xử lý lệnh với timestamp đã được truyền vào. Khi tích hợp chơi mạng, server cấp timestamp và danh tính người chơi. `sequencedCommandSchema` mô tả lệnh đã được phía có thẩm quyền gắn timestamp và danh tính.
- Bàn mở rộng thêm 8 ô mỗi phía khi nước đi cách mép dưới 3 ô. Tọa độ cũ giữ nguyên, có thể xuất hiện tọa độ âm. Số ô cấp phát tối đa mặc định là 16.777.216.
- Kiểm tra thắng có chi phí O(1) theo độ dài chuỗi nhờ lưu độ dài tại hai đầu mỗi chuỗi. Kết quả trả về hai đầu, độ dài thật và 5 ô gồm nước vừa đi để tô sáng. Tạo snapshot bàn cờ có chi phí sao chép phụ thuộc kích thước bàn và số đầu chuỗi.
- Swap2 dùng luật đúng 5, sau khai cuộc quân trắng đi tiếp. Người thứ hai có thể chọn màu hoặc đặt thêm hai quân rồi để người thứ nhất chọn. [Luật Swap2 của RenjuNet](https://gomoku.renju.net/gomokurules/)
- `Timeline` tua lại theo chỉ số lệnh. Biên bản JSON giữ nguyên toàn bộ cấu hình và lệnh. SGF hỗ trợ một nhánh và kích thước tối đa 52×52, với metadata để khôi phục dữ liệu Caro. Dùng JSON cho bàn lớn hơn. Bộ ký và khóa được truyền vào adapter qua `signRecord` và `verifySignedRecord`. [Định dạng SGF FF4](https://www.red-bean.com/sgf/properties.html)

## AI · Giai đoạn 2

`backend/packages/ai-engine` dùng luật thắng và giới hạn mở rộng từ `game-core`. Engine tìm các ô trống trong bán kính 2 quanh quân đã đánh, ưu tiên nước thắng và chặn đe dọa ngay, rồi tìm theo Minimax với Alpha–Beta và Iterative Deepening. Bảng chuyển vị dùng Zobrist hash. Đại kiện tướng có sách cho 4 nước đầu. Hai cấp cao thử chứng minh các chuỗi bốn ép buộc. Đại kiện tướng còn thử nhánh ba mở trong ngân sách tìm kiếm.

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

## Web ngoại tuyến · Giai đoạn 3

Chạy `pnpm dev:web` để phát triển frontend và server online. Để thử cache ngoại tuyến, chạy `pnpm build:pwa` rồi `pnpm --filter @caro/web-client preview`. Mở địa chỉ localhost được in ra một lần khi có kết nối để Service Worker lưu HTML, CSS, JavaScript và AI Worker. Sau đó có thể ngắt mạng, tải lại trang và tiếp tục ván. Máy chủ có thể phục vụ `frontend/apps/web-client/dist` dưới HTTPS hoặc localhost.

- Chơi hai người cùng máy hoặc đấu AI. Trình duyệt tự lưu ván và cài đặt vào IndexedDB. Chế độ đấu AI có ba lần gợi ý mỗi ván.
- Chuột rê để ngắm, bấm để đánh, cuộn để zoom. Giữ chuột phải hoặc Space trong lúc kéo để di chuyển bàn đã zoom. Mũi tên chọn ô, Enter đánh, Ctrl+Z đi lại, Ctrl+Shift+Z tiến tới, F phóng bàn, Esc thoát và M bật hoặc tắt tiếng. Trình duyệt hỗ trợ Fullscreen API sẽ dùng chế độ toàn màn hình.
- Trên màn hình cảm ứng, chạm chọn ô rồi chạm lại hoặc bấm **Đánh**. Chụm hoặc tách hai ngón để zoom, kéo một ngón để di chuyển bàn đã zoom. Nút **Căn giữa nước mới nhất** đưa tâm về quân vừa đánh.
- Tám chủ đề đổi ngay trong cài đặt, gồm Xuân hoa đào, Hè biển xanh, Thu lá phong và Đông tuyết trắng. Canvas có ba lớp riêng cho lưới, quân và lớp phủ, đồng thời điều chỉnh theo mật độ điểm ảnh.

## Chơi trực tuyến · Giai đoạn 4

Chạy `pnpm dev:online`, mở [Caro Online](http://127.0.0.1:4190) từ hai trình duyệt hoặc hai hồ sơ trình duyệt rồi chọn **Chơi online**. Dùng **Tạo phòng riêng** để lấy mã sáu ký tự, liên kết hoặc QR. Người nhận nhập mã và mật khẩu nếu có. Người chơi cũng có thể chọn **Tìm trận** để ghép theo Elo.

- Máy chủ xác thực lượt, luật và đồng hồ. Lệnh đặt quân có số thứ tự theo người chơi để một lệnh gửi lại chỉ được áp dụng một lần.
- Khi máy chủ phát hiện một bên rớt mạng, ván tạm dừng tối đa 60 giây. Trình duyệt giữ phiên khách trong tab và tự kết nối lại. Máy chủ gửi lại toàn bộ biên bản, lượt và đồng hồ. Người còn kết nối thắng khi đối thủ hết thời gian quay lại. Ván bị hủy nếu cả hai đều vắng mặt khi hết hạn.
- Phòng riêng có mật khẩu tùy chọn, khán giả, chat giới hạn một tin mỗi giây và biểu cảm nhanh. Elo thay đổi sau ván xếp hạng. Biên độ ghép trận tăng sau mỗi 5 giây đợi.
- Mặc định chạy trong bộ nhớ để thử trên máy không có dịch vụ ngoài. Đặt `DATABASE_URL` để lưu khách, biên bản ván hoàn tất và Elo vào PostgreSQL. Đặt `REDIS_URL` để dùng Redis Sorted Set cho hàng đợi. Ván đang chơi thuộc một tiến trình máy chủ và phục hồi được sau khi mất mạng phía người chơi, miễn là tiến trình máy chủ còn chạy.

Nếu có Docker, đặt `CARO_POSTGRES_PASSWORD`, rồi chạy `docker compose -f backend/apps/game-server/compose.yaml up -d` để mở dịch vụ cục bộ. Đặt `DATABASE_URL` theo dạng `postgresql://caro:<mật-khẩu-đã-mã-hóa-URL>@127.0.0.1:5432/caro`, đặt `REDIS_URL=redis://127.0.0.1:6379`, rồi chạy `pnpm --filter @caro/game-server db:push` trước khi khởi động server.

Để chơi trên hai máy trong cùng mạng LAN, đặt `CARO_ONLINE_HOST=0.0.0.0` trước khi chạy server. Hai người mở địa chỉ IPv4 của máy chủ cùng cổng 4190. Dùng HTTPS nếu đưa dịch vụ ra Internet.

## Đấu máy bằng CUDA

Chế độ CUDA chạy trên máy có GPU NVIDIA, driver tương thích CUDA 12.8 và Python 3 với pip. Từ thư mục gốc, chạy một lần `pnpm setup:cuda`, sau đó chạy `pnpm dev:cuda` và mở [localhost cổng 4180](http://127.0.0.1:4180). Chọn **Ván mới → Đấu máy**. Nếu máy có nhiều bản Python hoặc lệnh `python` mở Microsoft Store, đặt biến `CARO_CUDA_PYTHON` thành đường dẫn tuyệt đối tới Python thật trước khi chạy setup.

- Setup cài NVRTC vào `.cuda-runtime` với phiên bản và SHA-256 đã khóa. Máy chủ chỉ lắng nghe trên `127.0.0.1` và chỉ khởi động sau khi kernel CUDA chạy qua phép thử trên GPU. [NVIDIA NVRTC](https://docs.nvidia.com/cuda/archive/12.8.0/nvrtc/index.html)
- GPU chấm song song các nước ứng viên và phản hồi của đối thủ. Lõi TypeScript chọn nước hợp lệ, giữ các nước chặn bắt buộc và xử lý luật. API trả `source: "cuda"` và `gpuMs` cho các lượt đặt quân. Khi GPU hoặc máy chủ gặp lỗi, giao diện CUDA báo lỗi để người chơi thử lại.
- Chế độ CUDA dùng tìm kiếm một hoặc hai ply theo cấp độ và hỗ trợ tối đa 65.536 ô trên một bàn ứng viên. Bản web offline vẫn dùng Minimax trong Web Worker. Nền tảng trình duyệt dùng các API GPU của web, còn chế độ CUDA sử dụng driver NVIDIA qua máy chủ cục bộ. [WebGPU](https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API)

## Bản demo Python

Đồ án Lập trình mạng, đề tài số 7. Hai người chơi vào cùng một phòng bằng trình duyệt hoặc ứng dụng desktop. Cả hai bản dùng chung máy chủ.

## Chạy trên Windows

Cần Python 3.10+ với Tkinter để mở bản desktop. Máy chủ và hai client dùng thư viện chuẩn, không cần cài thêm gói Python.

1. Mở PowerShell trong thư mục dự án và chạy `py -m backend.legacy.caro_server`.
2. Mở bản web ở [http://127.0.0.1:8000](http://127.0.0.1:8000).
3. Mở PowerShell thứ hai trong cùng thư mục và chạy `py -m frontend.legacy.caro_app`. Giữ địa chỉ máy chủ mặc định.
4. Tạo phòng ở một bản, nhập mã phòng ở bản còn lại. Có thể thử với hai trình duyệt hoặc hai cửa sổ app. Nếu máy dùng lệnh `python`, thay `py` bằng `python`.

## Chơi trên hai máy cùng mạng LAN

1. Trên máy chủ, chạy `py -m backend.legacy.caro_server --host 0.0.0.0`.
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
