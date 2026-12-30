# Caro Omni

## Chơi và luyện tập trên web

- Sau khi đăng nhập, vào **Chơi online → Thế cờ hôm nay** để giải ba mức. Bài đổi theo ngày ở Việt Nam (UTC+7).
- Vào **Chơi online → Chơi với bạn**, chọn BO3 hoặc BO5 khi tạo phòng. Người thắng trước 2 hoặc 3 ván thắng loạt đấu. Chỉ bật hiển thị công khai khi muốn người khác thấy phòng.
- Chọn **Phân tích AI** khi ván kết thúc hoặc mở lại từ **Lịch sử đấu**. Trình duyệt chạy phân tích trong Worker. Sổ sai lầm được lưu theo tài khoản ngay trong trình duyệt đang dùng.

### Đo tải Socket.IO với SQL Server

Đặt `CARO_AUTH_TEST_DATABASE_URL` trỏ tới cơ sở dữ liệu kiểm thử đã áp dụng schema. Chạy trong PowerShell từ thư mục gốc.

```powershell
$env:CARO_BENCH_ONLINE='1'
$env:CARO_BENCH_SQL='1'
pnpm --filter @caro/game-server exec vitest run test/realtime.test.ts -t 'loopback with (10|25|50) simultaneous'
```

Kết quả một lượt thử trên cùng máy. Mỗi cặp đánh 9 nước, một bên kết nối lại sau nước thứ hai. Mốc 25 gồm 12 cặp và 1 khán giả. Cả 378 nước được xác nhận và 42 kết quả khớp trong SQL.

| Kết nối | Ván đã lưu | Xác nhận p95 (ms) | Đối thủ nhận p95 (ms) | Nối lại p95 (ms) | CPU (ms) | RSS (MiB) |
|---:|---:|---:|---:|---:|---:|---:|
| 10 | 5 | 7,79 | 7,99 | 13,63 | 110 | 151,13 |
| 25 | 12 | 8,59 | 8,45 | 26,74 | 141 | 164,86 |
| 50 | 25 | 13,28 | 13,32 | 34,54 | 204 | 194,65 |

CPU là tổng thời gian xử lý trong lúc đánh và nối lại. RSS là bộ nhớ tiến trình lúc lấy mẫu. Cả hai gồm máy chủ và client mô phỏng chạy chung Node.js, không gồm tiến trình SQL Server. Độ trễ thực trên Wi-Fi và Internet sẽ khác.

## Chơi qua Internet với Cloudflare

### Giữ nguyên địa chỉ trong suốt ván đấu

Cài dependencies, SQL Server và [cloudflared](https://developers.cloudflare.com/tunnel/downloads/) trên laptop. Dùng tài khoản Cloudflare có [tên miền phụ workers.dev](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/). Nếu Cloudflare yêu cầu chọn tên miền phụ lần đầu, mở **Workers & Pages** trong tài khoản để thiết lập. Không cần mua tên miền.

1. Từ thư mục gốc, chạy `pnpm tunnel:worker`. Lệnh build web và máy chủ, mở Quick Tunnel rồi triển khai Worker `caro-omni-d1vine` cho địa chỉ vừa cấp. Dùng cùng tài khoản cho các lần chạy sau.
2. Nếu đã mở `pnpm tunnel` hoặc cần đăng nhập, giữ tiến trình hiện tại. Mở PowerShell thứ hai tại thư mục dự án, chạy `pnpm worker:connect` và xác nhận quyền Wrangler trên trình duyệt. Lệnh sẽ triển khai vào đường hầm đang chạy. Nếu đã đăng nhập, dùng `pnpm worker:deploy`. Thêm `--dry-run` vào lệnh deploy để kiểm tra gói trước khi tải lên.
3. Chia sẻ URL HTTPS có đuôi `.workers.dev` do Wrangler in ra. Mở `/api/caro/health` trên địa chỉ này và kiểm tra `publicUrl` trùng với địa chỉ Worker. Đăng nhập hai tài khoản rồi tạo phòng và gửi link mời. Trang web, API, WebSocket và link mời dùng chung một địa chỉ.

Khi mở lại laptop, chạy `pnpm tunnel:worker` để cập nhật đích đến. Lệnh này không cập nhật GitHub Pages. Chỉ chạy một đường hầm Caro tại một thời điểm vì cả hai chế độ dùng cổng 4193. Nếu cần chuyển chế độ, dừng tiến trình cũ bằng Ctrl+C khi đã chơi xong.

Laptop vẫn chạy máy chủ và SQL Server. Khi laptop ngủ, mất mạng hoặc tắt, Worker không phục vụ được ván đấu. Việc khởi động lại máy chủ có thể làm mất phòng đang chơi. Dùng cho demo trong hạn mức của Workers và Quick Tunnel. Không đưa thông tin đăng nhập Wrangler, tệp môi trường hay chuỗi kết nối vào Git.

### Link dự phòng qua GitHub Pages

Chia sẻ **[https://d1vine-xyz.github.io/C-Ca-Ro/](https://d1vine-xyz.github.io/C-Ca-Ro/)**. Trang GitHub Pages chuyển trình duyệt tới địa chỉ HTTPS hiện hành của Caro. Hai người đều mở link này và đăng nhập bằng hai tài khoản riêng. Muốn vào cùng phòng, chọn **Chơi online → Chơi với bạn**, tạo phòng rồi chia sẻ mã hoặc link. Có thể thêm `?room=ABC234` vào link cố định với mã phòng thực tế.

Trên laptop của chủ dự án, sau khi cài dependencies, SQL Server và [cloudflared](https://developers.cloudflare.com/tunnel/downloads/), chạy từ thư mục gốc.

```powershell
pnpm tunnel
```

- Cần Node.js và pnpm theo `package.json`. Lệnh tìm cloudflared qua `CLOUDFLARED_BIN`, `%LOCALAPPDATA%\CaroOmni\cloudflared.exe` hoặc PATH. Cấu hình SQL giống bản LAN. Không thêm mật khẩu, token hoặc tệp môi trường thật vào Git.
- Lệnh build web và server, mở Quick Tunnel tới `127.0.0.1:4193`, kiểm tra API công khai, rồi dùng Git hiện tại để đẩy ba tệp công khai lên nhánh `gh-pages` của `D1vine-xyz/C-Ca-Ro`. Cần quyền push và bật GitHub Pages từ thư mục gốc nhánh này. Lệnh không chuyển nhánh làm việc. Chờ dòng **Chia sẻ đường dẫn cố định**.
- Máy chủ Internet và bản Wi-Fi cổng 4192 có sảnh riêng. Cả hai người cần dùng cùng đường dẫn Internet. Khi laptop tắt, ngủ, mất mạng hoặc dừng lệnh, trò chơi không truy cập được từ xa. Chạy lại lệnh khi cần và chờ Pages cập nhật. Tên máy chủ Cloudflare đổi khi khởi động lại nên có thể phải đăng nhập lại và tạo phòng mới.
- [Quick Tunnel](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) phù hợp cho demo. Địa chỉ vào cố định nhờ Pages, còn thanh địa chỉ khi chơi hiển thị `*.trycloudflare.com`. Người có link có thể xem trang giới thiệu và đăng ký tài khoản. Không dùng mật khẩu thật của dịch vụ khác để thử nghiệm.

## Tài liệu bảo vệ môn Lập trình mạng

- [Tám mục bổ sung, cấu hình khôi phục mật khẩu, phân quyền và kết quả thử tải SQL](docs/online-checklist.md)
- [Báo cáo chấm thử, kết quả kiểm thử và kế hoạch 3/7/14 ngày](docs/defense.md)
- [Kiến trúc Client/Server, giao thức, ví dụ JSON, ERD và truy vấn SQL](docs/defense-network.md)
- [Đối chiếu 42 chức năng và mức độ hoàn thiện](docs/defense-product.md)
- [30 câu phản biện và kịch bản demo 10 phút](docs/defense-qa.md)
- [Ảnh hai người chơi và biên bản ván thử](docs/mobile-qa/README.md)

## Chạy bản Android cùng một người chơi trên web

App dùng React, TypeScript, Canvas và AI Worker từ cùng mã nguồn với bản web. Capacitor chép giao diện vào gói cài đặt. Caro yêu cầu tài khoản cho mọi chế độ. Khi mở trang hoặc app, kết nối tới máy chủ để xác thực phiên. Sau khi vào bàn, chế độ **Hai người cùng máy** và **Đấu máy** bằng AI Worker có thể tiếp tục nếu mất mạng tạm thời.

### Mở máy chủ demo

Trên máy Windows có SQL Server, ODBC Driver 17 và `sqlcmd`, chạy ở thư mục gốc. Giữ cửa sổ PowerShell này mở.

```powershell
pnpm install --frozen-lockfile
pnpm mobile:server
```

Lệnh tự tìm IPv4 Wi-Fi, in địa chỉ cho điện thoại và mở cổng 4192. Trên máy chủ có thể vào [bàn cờ cục bộ](http://127.0.0.1:4192/). Trên điện thoại và máy tính khác, mở địa chỉ Wi-Fi vừa in. Cả hai thiết bị cần cùng truy cập được `/api/caro/health` với `accounts: true`. Mã phòng thuộc máy chủ đã tạo ra nó. Dùng cùng cổng 4192 cho cả hai người trong buổi demo SQL.

Để chọn cổng, địa chỉ mời hoặc SQL instance khác, sao chép [mẫu cấu hình](.env.mobile-demo.example) thành `.env.mobile-demo` ở thư mục gốc. Đặt `CARO_PUBLIC_URL` thành origin người nhận mở được qua liên kết mời. `VITE_CARO_SERVER_URL` là địa chỉ mặc định lúc đóng gói app. Bạn có thể nhập **Địa chỉ máy chủ online** ngay trên màn hình đăng nhập của app. Điện thoại thật dùng IPv4 Wi-Fi của máy chủ. Android Emulator có thể dùng `http://10.0.2.2:4192` để truy cập máy đang chạy giả lập. Khi triển khai ra ngoài LAN, dùng một origin HTTPS và chuyển tiếp WebSocket Upgrade trên `/socket.io/`. Khóa ký và tệp cấu hình chứa mật khẩu được giữ ngoài Git.

### Giữ nguyên link trên iPhone khi đổi Wi-Fi

Nếu laptop quảng bá tên máy qua [Bonjour/mDNS](https://support.apple.com/en-us/101903), chạy `hostname` để xem tên máy. Ví dụ với máy tên `caro-pc`, đặt `CARO_PUBLIC_URL=http://caro-pc.local:4192` trong `.env.mobile-demo` và chạy lại `pnpm mobile:server`. Máy chủ sẽ dùng địa chỉ này cho link mời.

- Trên iPhone, mở `http://caro-pc.local:4192/` trong Safari sau khi thay `caro-pc` bằng tên máy thật. Có thể lưu vào mục ưa thích.
- Trên laptop, mở [localhost:4192](http://localhost:4192/). Đăng nhập hai tài khoản riêng, tạo phòng và chia sẻ mã. Cổng 4190 là sảnh khác.
- Nếu Safari không tìm thấy máy, thử IPv4 Wi-Fi của laptop với cùng cổng 4192. Nếu IPv4 hoạt động, mạng có thể chặn mDNS. Bỏ dòng `CARO_PUBLIC_URL` và chạy lại máy chủ để link mời dùng IPv4. Nếu cả hai đều lỗi, kiểm tra hai thiết bị có được phép kết nối với nhau trên Wi-Fi hay không.

### Build và cài APK

Bản Android được build trên Windows bằng Node.js 24.21.0, pnpm 11.25.0, Capacitor 8.6.3, Oracle JDK 22.0.2, Gradle Wrapper 8.14.3, Android SDK Platform 36 và Build Tools 35.0.0. App đặt `minSdk=24`, `targetSdk=36`. Cần Android SDK Platform 36, Platform Tools, Build Tools và JDK hỗ trợ Java 21. Đặt `JAVA_HOME` và `ANDROID_HOME` nếu bộ công cụ nằm ngoài đường dẫn thông thường.

```powershell
pnpm mobile:apk
$apk = 'frontend/apps/mobile-app/android/app/build/outputs/apk/debug/app-debug.apk'
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
& $adb devices -l
& $adb install -r $apk
& $adb shell am start -n vn.caro.omni/.MainActivity
```

APK debug cho phép người dùng chọn HTTP trong mạng nội bộ. Bản phát hành dùng HTTPS. `pnpm mobile:sync` build giao diện mobile và đồng bộ hai dự án native. `pnpm mobile:android` mở Android Studio. Để đồng bộ bundle phục vụ phát triển trong IDE, đặt `$env:CARO_MOBILE_DEBUG='1'` trước lệnh sync. Xóa biến đó trước khi đồng bộ bản phát hành. `pnpm mobile:apk` tự chọn chế độ debug.

Dự án iOS dùng Swift Package Manager, deployment target iOS 15. Trên macOS có Xcode, chạy `pnpm install --frozen-lockfile` rồi `pnpm mobile:ios`, chọn simulator hoặc cấu hình signing team để chạy trên iPhone. Phiên app dùng Android Keystore hoặc iOS Keychain, lưu riêng theo origin của máy chủ. Nguồn native nằm trong [frontend/apps/mobile-app](frontend/apps/mobile-app).

### Kịch bản hai người

1. Kết nối hai thiết bị cùng Wi-Fi. Mở APK hoặc mở địa chỉ gốc do `pnpm mobile:server` in ra trong Safari trên iPhone. Từ trang giới thiệu, chọn **Chơi ngay**. Trên APK, kiểm tra địa chỉ máy chủ nếu cần. Đăng nhập bằng hai tài khoản khác nhau trên điện thoại và laptop. Chọn **Ván mới → Đấu máy**, ngắt mạng khi bàn cờ đang mở và kiểm tra bot cục bộ vẫn trả lời. Bật lại Wi-Fi trước khi vào sảnh online.
2. Từ app, tạo phòng riêng có đồng hồ. Ở trình duyệt trên máy thứ hai, mở liên kết mời hoặc nhập mã phòng sáu ký tự. Khi mở liên kết trong trình duyệt điện thoại có Caro, chọn **Mở trong ứng dụng** để chuyển lời mời sang app.
3. Hai bên đánh luân phiên và gửi một tin chat. Sau một nước đã xác nhận, ngắt mạng của điện thoại. Bật lại trong vòng 60 giây. Đối chiếu nước cuối, người đến lượt và đồng hồ rồi thử thêm một lần bằng cách đưa app xuống nền và mở lại.
4. Kết thúc ván. Để kiểm tra Elo, cho hai tài khoản chọn **Tìm trận** rồi chơi một ván xếp hạng. Kiểm tra SQL theo ID ván với truy vấn trong tài liệu giao thức. Đóng hẳn app, mở lại và chọn **Chơi ngay** trên trang giới thiệu. Nếu phiên còn hiệu lực, kiểm tra tên tài khoản rồi đăng xuất. Trang giới thiệu phải hiện lại. Chọn **Chơi ngay** lần nữa để kiểm tra yêu cầu đăng nhập.

[Sơ đồ Client ↔ Server ↔ SQL Server, trình tự gửi nước và mẫu JSON](docs/mobile-network.md) · [Kết quả thực nghiệm và ảnh](docs/mobile-qa/README.md).

## Chạy thử nhanh

Mở PowerShell ở thư mục dự án và chạy:

```powershell
pnpm install --frozen-lockfile
pnpm dev:online
```

Giữ cửa sổ PowerShell mở và vào [Caro Omni trên máy này](http://127.0.0.1:4190). Chọn **Chơi ngay** rồi đăng nhập để vào bàn đấu máy hoặc chơi hai người cùng máy. Để thử chơi mạng, đăng nhập hai tài khoản khác nhau ở cửa sổ thường và cửa sổ ẩn danh. Tạo phòng ở cửa sổ đầu rồi nhập mã phòng ở cửa sổ còn lại. Nhấn Ctrl+C trong PowerShell để dừng máy chủ.

### Tài khoản người chơi

Chọn **Tài khoản** trên thanh đầu trang để đăng ký bằng email, tên người chơi và mật khẩu từ 8 ký tự hoặc đăng nhập. Sau khi vào bàn, mở ảnh đại diện trên thanh đầu trang để đổi ảnh, sửa tên hoặc đăng xuất. Điểm Elo và kết quả xếp hạng gắn với tài khoản đã đăng nhập.

Trên Windows với SQL Server, ODBC Driver 17 và `sqlcmd`, chạy `pnpm dev:online` hoặc `pnpm dev:web`. Máy chủ dùng Windows Authentication và tự tạo database **CaroOmni** trên instance mặc định cục bộ. Trong SQL Server Management Studio (SSMS), mở `backend/apps/game-server/sql/CaroOmni.sql` rồi nhấn F5 để khởi tạo hoặc cập nhật sáu bảng. Tài khoản Windows cần quyền tạo database ở lần đầu. Mật khẩu người chơi được băm bằng scrypt với salt riêng. Phiên đăng nhập dùng cookie HttpOnly bảy ngày và cần HTTPS khi triển khai với NODE_ENV=production.

Trong **Tài khoản → Mã khôi phục**, tạo mã dự phòng và lưu ở nơi riêng tư. Chọn **Quên mật khẩu?** trên màn hình đăng nhập để dùng mã. Khi đã cấu hình gửi thư, người chơi cũng có thể nhận mã qua email.

Trong **Chơi online**, mở **Bạn bè** để kết bạn theo tên và mời đấu khi cả hai đang ở sảnh. **Lịch sử đấu** mở biên bản. **Thành tích** cho xem tỉ lệ thắng, chuỗi thắng và thay đổi Elo. Nút **Quản trị** chỉ hiện với tài khoản được [cấp quyền trong SQL Server](docs/online-checklist.md#cấp-quyền-quản-trị-trong-ssms).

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
  apps/mobile-app/     Capacitor, Android Studio và Xcode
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

`backend/packages/ai-engine` dùng luật thắng và giới hạn mở rộng từ `game-core`. Engine tìm các ô trống trong bán kính 2 quanh quân đã đánh, ưu tiên nước thắng và chặn đe dọa ngay, rồi tìm theo Minimax với Alpha–Beta và Iterative Deepening. Bảng chuyển vị dùng Zobrist hash. Đại kiện tướng có sách cho 4 nước đầu. Từ mức Chiến thuật, bot cục bộ thử chứng minh các chuỗi bốn ép buộc. Đại kiện tướng còn thử nhánh ba mở trong ngân sách tìm kiếm.

| Cấp | Độ sâu tối đa | Ngân sách tìm kiếm |
| --- | ---: | ---: |
| Tập sự | 1 | 300 ms |
| Nghiệp dư | 2 | 450 ms |
| Chiến thuật | 4 | 950 ms |
| Cao thủ | 6 | 1.500 ms |
| Đại kiện tướng | 10 | 3.000 ms |

Khi hết ngân sách, engine giữ kết quả của lần tìm kiếm đã hoàn thành hoặc dùng nước hợp lệ dự phòng. Độ sâu thực tế phụ thuộc thế cờ và máy chạy. Heatmap biểu diễn ước lượng từ điểm thế cờ. AI trả tối đa ba gợi ý, còn giao diện sẽ áp dụng giới hạn lượt dùng.

Để tích hợp vào trình duyệt, tạo một tệp worker của ứng dụng chỉ chứa `import '@caro/ai-engine/worker'`. Tạo Worker dạng module với `new Worker(new URL('./caro-ai.worker.ts', import.meta.url), { type: 'module' })`, rồi gọi `runAiInWorker` từ `@caro/ai-engine/worker-client`. Hàm nhận biên bản ván, cấp độ và tùy chọn hủy bằng `AbortSignal`. Nó kết thúc Worker khi nhận kết quả hoặc khi hủy. [Cách Vite đóng gói Web Worker](https://vite.dev/guide/features.html#web-workers)

Chạy `pnpm bench:ai` để đo thời gian và tỷ lệ chọn đúng trên sáu thế phòng thủ cố định. Benchmark còn dùng thêm một thế trung cuộc để đo thời gian tìm kiếm.

## Web ngoại tuyến · Giai đoạn 3

Chạy `pnpm dev:web` để phát triển frontend và server online. Để thử chơi khi mất mạng, chạy máy chủ có SQL Server, đăng nhập và mở ván trước khi ngắt kết nối. Service Worker lưu giao diện và AI Worker. Nếu tải lại trang, cần kết nối lại máy chủ để xác thực phiên. Máy chủ có thể phục vụ `frontend/apps/web-client/dist` dưới HTTPS hoặc localhost.

- Chơi hai người cùng máy hoặc đấu AI. Trình duyệt tự lưu ván và cài đặt vào IndexedDB. Chế độ đấu AI có ba lần gợi ý mỗi ván.
- Chuột rê để ngắm, bấm để đánh, cuộn để zoom. Giữ chuột phải hoặc Space trong lúc kéo để di chuyển bàn đã zoom. Mũi tên chọn ô, Enter đánh, Ctrl+Z đi lại, Ctrl+Shift+Z tiến tới, F phóng bàn, Esc thoát và M bật hoặc tắt tiếng. Trình duyệt hỗ trợ Fullscreen API sẽ dùng chế độ toàn màn hình.
- Trên màn hình cảm ứng, chạm chọn ô rồi chạm lại hoặc bấm **Đánh**. Chụm hoặc tách hai ngón để zoom, kéo một ngón để di chuyển bàn đã zoom. Nút **Căn giữa nước mới nhất** đưa tâm về quân vừa đánh.
- Trong **Cài đặt**, chọn hình xem trước để đổi chủ đề ngay giữa ván. Nhóm **Truyền thuyết** gồm Hắc Nguyệt, Kỵ Sĩ Phong Trần, Hồ Ly Dưới Trăng và Kiếm Trong Đá. Bốn mẫu cổ điển gồm Đêm neon, Giấy vở, Gỗ cổ điển và Tối giản sáng. Bốn mẫu theo mùa gồm Xuân hoa đào, Hè biển xanh, Thu lá phong và Đông tuyết trắng. Thiết bị ghi nhớ lựa chọn cho lần chơi sau. Trong phòng online, mỗi người có thể dùng một chủ đề riêng.

## Chơi trực tuyến · Giai đoạn 4

Chạy `pnpm dev:online`, mở [Caro Online](http://127.0.0.1:4190) từ hai trình duyệt hoặc hai hồ sơ trình duyệt rồi chọn **Chơi online**. Dùng **Tạo phòng riêng** để lấy mã sáu ký tự hoặc liên kết mời. Người nhận mở liên kết hoặc nhập mã, điền mật khẩu nếu có rồi chọn **Vào chơi**. Người chơi cũng có thể chọn **Tìm trận** để ghép theo Elo.

- Bấm **số ms** trên thanh điều hướng để xem độ trễ khứ hồi, giao thức, số người online, số ván và hàng đợi. Trong phòng còn có phiên bản trạng thái và số thứ tự lệnh đã được xác nhận.
- Sau trận, chọn **Mời tái đấu** trong phòng riêng. Khi đối thủ đồng ý, hai bên đổi lượt đi trước, giữ nguyên mã, luật, mật khẩu và khán giả. Ván mới có UUID riêng. Trong trận, chọn **Đầu hàng** rồi xác nhận nếu muốn nhận thua.
- Mở **Chơi online → Lịch sử đấu** để xem lại biên bản và biến động Elo của chính mình. Bấm một ván rồi dùng thanh tua hoặc phím mũi tên để xem từng bước. Lịch sử lấy tối đa 10 ván mỗi trang.
- Cập nhật web và APK cùng phiên bản máy chủ. Lệnh chat và rời phòng cần UUID ván. Các bản lưu offline cũ chưa xác định được tài khoản vẫn ở IndexedDB và không tự gán cho tài khoản đăng nhập tiếp theo.
- Máy chủ xác thực lượt, luật và đồng hồ. Lệnh đặt quân có số thứ tự theo người chơi để một lệnh gửi lại chỉ được áp dụng một lần.
- Khi máy chủ phát hiện một bên rớt mạng, ván tạm dừng tối đa 60 giây. Client dùng phiên tài khoản để tự kết nối lại. Máy chủ gửi lại toàn bộ biên bản, lượt và đồng hồ. Người còn kết nối thắng khi đối thủ hết thời gian quay lại. Ván bị hủy nếu cả hai đều vắng mặt khi hết hạn.
- Phòng riêng có mật khẩu tùy chọn, khán giả, chat giới hạn một tin mỗi giây và biểu cảm nhanh. Elo thay đổi sau ván xếp hạng. Biên độ ghép trận tăng sau mỗi 5 giây đợi.
- Máy chủ lưu tài khoản, ván đã kết thúc và Elo trong SQL Server. Lệnh `pnpm --filter @caro/game-server start` cần chuỗi kết nối `DATABASE_URL`. Để khởi tạo SQL Server cục bộ trên Windows, dùng `pnpm dev:online`. Đặt `REDIS_URL` để dùng Redis Sorted Set cho hàng đợi. Ván đang chơi thuộc một tiến trình máy chủ và phục hồi được sau khi mất mạng phía người chơi, miễn là tiến trình máy chủ còn chạy.

Với instance khác, chạy cùng script trong SSMS trên instance đó, rồi đặt `DATABASE_URL` thành chuỗi kết nối ODBC trỏ tới CaroOmni (ví dụ `Driver={ODBC Driver 17 for SQL Server};Server=localhost;Database=CaroOmni;Trusted_Connection=Yes;`). Để chạy kiểm thử tích hợp, đặt `CARO_AUTH_TEST_DATABASE_URL` thành chuỗi kết nối của database kiểm thử đã có các bảng rồi chạy `pnpm --filter @caro/game-server test`. Có thể bật hàng đợi Redis bằng `docker compose -f backend/apps/game-server/compose.yaml up -d` và `REDIS_URL=redis://127.0.0.1:6379`.

Để chơi trên hai máy trong cùng mạng LAN, đặt `CARO_ONLINE_HOST=0.0.0.0` trước khi chạy server. Hai người mở địa chỉ IPv4 của máy chủ cùng cổng 4190. Dùng HTTPS nếu đưa dịch vụ ra Internet.

## Đấu máy bằng CUDA

Chế độ CUDA chạy trên máy có GPU NVIDIA, driver tương thích CUDA 12.8 và Python 3 với pip. Chạy `pnpm mobile:server` trong một cửa sổ để cung cấp tài khoản qua cổng 4192. Trong cửa sổ khác, chạy `pnpm setup:cuda` một lần, rồi `pnpm dev:cuda`. Mở [localhost cổng 4180](http://127.0.0.1:4180), đăng nhập và chọn **Ván mới → Đấu máy**. Nếu máy chủ tài khoản dùng cổng khác, đặt `CARO_CUDA_AUTH_PORT` trước khi bật CUDA. Nếu máy có nhiều bản Python hoặc lệnh `python` mở Microsoft Store, đặt biến `CARO_CUDA_PYTHON` thành đường dẫn tuyệt đối tới Python thật trước khi chạy setup.

- Setup cài NVRTC vào `.cuda-runtime` với phiên bản và SHA-256 đã khóa. Máy chủ chỉ lắng nghe trên `127.0.0.1` và chỉ khởi động sau khi kernel CUDA chạy qua phép thử trên GPU. [NVIDIA NVRTC](https://docs.nvidia.com/cuda/archive/12.8.0/nvrtc/index.html)
- Với bot CUDA cục bộ dự phòng, GPU chấm song song các nước ứng viên và phản hồi của đối thủ. Lõi TypeScript chọn nước hợp lệ, giữ các nước chặn bắt buộc và xử lý luật. API trả `source: "cuda"` và `gpuMs` cho các lượt đặt quân. Khi GPU hoặc máy chủ gặp lỗi, giao diện CUDA báo lỗi để người chơi thử lại.
- Bot CUDA cục bộ dự phòng chấm nước ứng viên trên GPU. Từ mức Chiến thuật, engine còn tìm chuỗi ép và duyệt Minimax trên các nước GPU đã xếp hạng. Engine hỗ trợ tối đa 65.536 ô trên một bàn ứng viên. Bản web offline vẫn dùng Minimax trong Web Worker. Nền tảng trình duyệt dùng các API GPU của web, còn chế độ CUDA sử dụng driver NVIDIA qua máy chủ cục bộ. [WebGPU](https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API)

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

Sau bốn quân khai cuộc, trong mỗi nhóm mười lượt của từng màu, bot có hai lượt đánh nhẹ tay. Ở Tập sự và Nghiệp dư, bot thử phương án thứ hai nếu danh sách còn nước an toàn. Ba mức cao dùng mức liền dưới trong hai lượt đó. Vị trí lượt được chọn theo seed của ván nên đi lại cùng thế cờ cho cùng lịch. Nút Gợi ý vẫn phân tích theo cấu hình riêng.

## Thử thách, khán giả và chơi qua Wi-Fi

Trong một ván đang đánh, chọn **Tạo thử thách QR** để chia sẻ chính thế cờ hiện tại. Người nhận mở liên kết, đăng nhập, rồi chọn một ô để nhận kết quả. Nếu có nước thắng hoặc cần chặn nước thắng, đáp án theo luật của ván. Các thế khác dùng gợi ý của bot. Sau trận, chọn **Bản tin sau trận → Tải ảnh PNG**. Trong phòng online, khán giả có thể chọn một ô để dự đoán mỗi lượt. Các ô đoán và số người đoán trúng hiện sau khi có nước đi.

Kết nối hai thiết bị vào cùng Wi-Fi. Chạy `pnpm dev:lan` trên máy chủ, mở địa chỉ Wi-Fi in trong terminal, đăng nhập rồi chọn **Tạo phòng**. Trong phòng chờ, chủ phòng có hai cách mời người thứ hai.

- **Link** — Chọn **Sao chép liên kết** và gửi cho bạn. Mở link sẽ điền sẵn mã phòng.
- **Mã phòng** — Mở địa chỉ sảnh Wi-Fi ghi trong lời mời trên thiết bị thứ hai, rồi nhập mã phòng sáu ký tự.

Người được mời đăng nhập, nhập mật khẩu nếu chủ phòng đã đặt, rồi chọn **Vào chơi**. Giữ máy chủ chạy trong suốt ván.

Máy chủ LAN dùng tài khoản trong SQL Server. Các máy có thể chơi qua Wi-Fi khi mất Internet nếu vẫn truy cập được máy chủ Caro. Nếu cần chọn IPv4 hoặc cổng khác, đặt `CARO_LAN_IP` và `CARO_LAN_PORT` (mặc định 4193). Đặt `CARO_LAN_URL` trên máy chủ web chính để QR thử thách dùng địa chỉ đó mặc định.

## Chiến thuật, Cao thủ và Đại kiện tướng trên GPU

Trên Windows x64 với GPU NVIDIA hỗ trợ CUDA 13 và Python 3.11+, chạy `pnpm setup:neural` một lần, sau đó `pnpm dev:online` hoặc `pnpm dev:cuda`. Lần cài tải engine và thư viện CUDA vào `.cuda-runtime` (khoảng 455 MB tải về). Dùng `CARO_CUDA_PYTHON` để chỉ định Python nếu cần. Server khởi chạy engine khi có lượt đấu và giải phóng GPU sau một phút rảnh.

Chọn **Đấu máy** trên bàn 15×15. Sau nước đi của máy, nhãn **AlphaGomoku · CUDA** cho biết mô hình đã trả nước. Chiến thuật có 0,3 giây và độ sâu mục tiêu 2 lượt. Cao thủ có 0,75 giây và độ sâu mục tiêu tối đa 6 lượt (engine có thể vượt nhẹ theo lô GPU). Đại kiện tướng có 3 giây và được mở rộng cây tìm kiếm suốt thời gian đó. Chạy lại `pnpm setup:neural` khi nâng cấp từ cấu hình gomocup cũ để bật giới hạn độ sâu. Ba mức dùng tìm kiếm cây Monte Carlo và mạng tích chập của [AlphaGomoku 5.9.3](https://github.com/MaciejKozarzewski/AlphaGomoku/releases/tag/v5.9.3). Engine hỗ trợ Caro 15×15 với biên mở, Standard, Freestyle, phần sau khai cuộc Swap2 và Freestyle 20×20. Các cấu hình khác, trình duyệt chơi ngoại tuyến thiếu máy chủ hoặc máy chưa cài mô hình dùng bot cục bộ.

Với Caro đúng năm quân, bộ cài áp dụng phần chênh lệch trọng số do đồ án huấn luyện lên lớp chọn nước cuối của mạng CARO5. Để huấn luyện lại với NumPy, chạy `python backend/packages/ai-engine/training/fit_policy.py .cuda-runtime/alphagomoku/networks/caro5_conv_8x128.bin backend/packages/ai-engine/training/policy-delta.json`. Bộ huấn luyện dùng 192 thế tạo/chặn nước đôi và giữ riêng 96 thế để đánh giá. Kho mã chỉ lưu phần chênh lệch và công thức huấn luyện. [Mã nguồn và giấy phép AlphaGomoku](https://github.com/MaciejKozarzewski/AlphaGomoku/tree/v5.9.3)

Để đấu đối chứng, chạy `pnpm build` rồi `pnpm --filter @caro/ai-engine exec node --experimental-strip-types bench/neural-match.ts`. Mặc định, hai mức cao đấu với bot TypeScript cũ. Thêm `--ladder` cuối lệnh để mỗi cặp mức liền kề đấu hai ván đổi màu từ cùng một khai cuộc. Đặt `CARO_TEST_NEURAL=1` rồi chạy `pnpm --filter @caro/ai-engine test` để kiểm tra hai thế bắt buộc với GPU thật.
