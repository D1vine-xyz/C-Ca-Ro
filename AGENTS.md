# Quy trình đưa thay đổi lên GitHub

Áp dụng [skill caro-push-each-change](.agents/skills/caro-push-each-change/SKILL.md) khi làm mới hoặc sửa bất kỳ phần nào trong repo Caro. Nếu một yêu cầu có nhiều mục, kiểm tra, commit và push từng mục ngay khi xong, kể cả sửa một dòng hoặc khi nhiều mục đụng cùng một file. Làm xong mục nào thì push mục đó trước khi bắt đầu mục tiếp theo. Yêu cầu mới của bạn về nhánh hoặc việc push được ưu tiên.

Trước khi báo hoàn thành một task có thay đổi trong repo, push commit cuối ngay và xác nhận các commit của task đã có trên nhánh đích trên GitHub. Nếu push bị chặn, báo rõ lỗi và mã commit đã lưu cục bộ.

# Đồng bộ bản đang chạy

Với mỗi thay đổi ảnh hưởng đến bản Caro đang dùng, tự build phần liên quan và đưa bản mới lên dịch vụ cục bộ tương ứng trong cùng lượt. Khởi động dịch vụ nếu đang tắt. Nạp lại tiến trình khi đổi mã máy chủ hoặc khi dịch vụ nạp tài nguyên web một lần lúc khởi động, như bản CUDA. Dùng cổng và cấu hình Caro đang sử dụng. Khi có thay đổi cấu trúc dữ liệu, chạy cập nhật SQL Server phù hợp trước khi kiểm tra.

Mở đúng địa chỉ bản đang chạy và thử thao tác vừa sửa. Nếu trình duyệt còn tải bản cũ, xử lý việc cập nhật đó trong cùng lượt khi có thể.

Khi hoàn thành thay đổi Caro, mở Web Preview trong Codex và để hiện màn hình liên quan đang chạy cho người dùng xem. Dùng lại tab Caro nếu tab đó đang mở. Gửi kèm đường dẫn bản mới khi báo kết quả.
