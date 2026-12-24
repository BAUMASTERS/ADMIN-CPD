# Force Shadow · Operations

Frontend React/Vite là giao diện quản trị; Apps Script chỉ chứa backend. Khi chưa bật cấu hình API, frontend dùng mock data; khi bật, đăng nhập, đọc và sửa dữ liệu sẽ đi qua Vercel API proxy tới Apps Script.

## Deploy frontend lên Vercel

- Đặt Root Directory là `ADMIN-CPD` nếu repository chứa dự án trong thư mục con.
- Build command: `npm run build`; Output Directory: `dist`.
- `node_modules` và thư mục build được loại khỏi source/deployment; để Vercel cài dependencies trên Linux thay vì dùng binary đã tạo trên Windows.
- Nếu deploy cũ vẫn báo `tsc: Permission denied`, redeploy một lần với **Clear build cache**.
- Proxy mặc định dùng deployment `https://script.google.com/macros/s/AKfycbyFS2IlnCB7BPxGmEiQHE5XiK93uWOBoSrP8RaWUxqcg3UTOdSpYpe0S29NCP62uslS/exec`; có thể ghi đè bằng biến `APPS_SCRIPT_WEB_APP_URL`. Frontend cần `VITE_API_BASE_URL=/api/apps-script`.
- Nếu `APPS_SCRIPT_WEB_APP_URL` đã tồn tại trên Vercel, cập nhật biến đó sang URL deployment mới rồi redeploy. Proxy ngoài Google không thể gửi Google session cookie; deployment cần cho phép truy cập từ Vercel (thường là **Anyone**, nếu chính sách Workspace cho phép). Các thao tác dữ liệu vẫn bắt buộc đăng nhập admin riêng của backend.

## Giao diện quản trị

- Dashboard là màn hình vận hành trong ngày: tổng số phiên, số phiên đang live và số phiên đã kết thúc theo giờ hiện tại; ngày được làm nổi bật. Có lối tắt tới các phân hệ trong menu. Tracking không còn hiển thị trong Tổng quan.
- Bản desktop có sidebar bấm để thu gọn/mở rộng; division CPD/P&G chọn được ngay từ workspace switcher.
- Bản mobile ưu tiên thao tác nhanh một tay; lịch ngày có lựa chọn host và nút KEEP trực tiếp trên từng phiên, loại lịch gộp hiển thị cạnh tên brand, cùng nút cuộn nhanh lên đầu trang.
- Mặc định dùng giao diện sáng; chế độ tối vẫn có thể bật thủ công. Bản làm mới giữ nguyên màu nhấn chủ đạo hiện hành.
- Chọn division CPD/P&G; dữ liệu mẫu tách biệt theo division.
- Lịch chỉ có chế độ ngày. CPD đọc trực tiếp các sheet tháng có tên `T{tháng}.{năm}` (ví dụ `T12.2026`, `T1.2027`); P&G tiếp tục dùng nguồn lịch hiện có. Tab `WEB_DATA` không được đọc hoặc ghi. Khi sửa lịch CPD, A:N chỉ hiển thị và backend chỉ cập nhật O:T. Trên lịch, host có thể chọn trực tiếp tại từng phiên; loại lịch hiện cạnh brand, gộp type trùng và phân cách type khác bằng dấu phẩy. HOST ở cột O chỉ nhận mã từ `ECO ID`; với PIC BAS chỉ cho chọn khi DUO/OP có token DUO, F3 hoặc F4. HOST ECO chỉ dùng khi PIC là ECO. Với PIC BAS, chỉ bật `DUO HOST` khi DUO/OP có DUO; có thể để trống, chọn một hoặc tối đa hai host (cách nhau bằng `|`). Trạng thái chỉ để trống hoặc `cancel`. Phòng CPD gồm CPD LED, BAU PREMIUM, LED 70, LED 70BVC, LED 130BVC, BAU, LED 110 T1 và LED 50 T1. Các khung được nhóm theo cùng ngày, sàn và brand; `ISKEEP=1` chỉ đánh dấu trạng thái giữ phiên, không làm gộp bản ghi. Bộ lọc CPD chỉ gồm 3CE, MNY, GAR, OAP và DR.G.
- Mọi thay đổi trong các phân hệ Lịch, Background, Title, Mã host và Quản lý thiết bị đều được lưu nháp trên giao diện. Nút `Upload data` gửi các thay đổi của division hiện tại bằng một request; backend trả kết quả riêng từng thay đổi và giữ lại nháp thất bại để sửa/thử lại. Xóa mã host/thiết bị cũng chỉ được áp dụng khi upload. Dữ liệu vận hành được cache trong sessionStorage tối đa 24 giờ, chỉ tải mới khi cache hết hạn, upload thay đổi hoặc người dùng bấm nút tải lại; các danh sách quản trị khác giữ cache 5 phút. Dữ liệu demo không chờ giả lập khi đọc.
- Sau đăng nhập, dashboard chỉ tải lịch cần cho số liệu trong ngày; từng module được tải khi mở lần đầu thay vì chặn giao diện bằng việc đọc mọi tab. Dữ liệu vận hành được cache tối đa 24 giờ trong `sessionStorage` theo tài khoản/division để hiển thị tức thì ở lần mở lại và chuyển module nhanh; thao tác ghi làm mới cache. Có thể bấm biểu tượng tải lại trên đầu module để lấy dữ liệu mới nhất từ Apps Script.
- Thư viện sheet được lưu trong tab `LIBRARY` của workbook CPD. Chỉ superadmin được thêm/sửa/xóa; admin CPD/P&G chỉ xem các mục thuộc division của mình. Mục library có thể lưu liên kết Google Sheet thật.
- Các thao tác thay đổi dữ liệu quan trọng được ghi vào tab `AUDIT_LOG`.
- Background và Title có bộ lọc brand/sàn. Background chỉ sửa record hiện có; nút Background mở thẳng thư mục Drive `1V6Tf1TBKbll-lC8oE2ynatlP4PAX2QLd`, không upload tự động.
- Title và Background không hiển thị thẻ tổng số/trạng thái không hữu ích; danh sách giữ bộ lọc và nội dung thao tác chính. Sheet `TITLE` có hàng tiêu đề ở dòng 1 nên dữ liệu bắt đầu từ dòng 2.
- Title chỉ sửa title và các tùy chọn ghép trên record có sẵn; không tạo/xóa, không sửa sàn/thương hiệu. Các tùy chọn ghép mã host/giờ/ngày có thể bật tắt trực tiếp trong danh sách; thay đổi vẫn phải Upload data. TTS được kiểm tra tối đa 32 ký tự sau khi ghép `[mã host]_[hh]_[dd/mm]_title`, dùng mã host dài nhất hiện có. Shopee chặn các cụm cụ thể được liệt kê trong giao diện; nội dung nhạy cảm, hàng cấm, bản quyền và thông tin sai lệch vẫn cần kiểm tra thủ công.
- Mã host có lựa chọn ECO/BAS và CRUD dữ liệu mẫu; thêm/sửa/xóa đều được đưa vào danh sách nháp trước khi upload.
- Quản lý thiết bị dùng chung cho CPD và P&G. Tab `THIET_BI` trong workbook `1h2Np6UVDI6RmjBtJyZByi8gaDapV9g-RtNvElzpDc4U` có các cột Division, Tên thiết bị, Loại, Hãng/Model và Số lượng. Tab `THONG_SO` được tạo để trống, chờ chốt cấu trúc trường.
- Thư viện có xem theo division; quyền thêm/sửa/xóa chỉ mô phỏng role Superadmin trong giao diện.
- Superadmin có thể thêm, sửa, khóa/mở và xóa tài khoản trong LIST. Admin CPD/P&G chỉ xem được hồ sơ của mình và chỉ đổi mật khẩu/avatar.
- Livestream Checking và Warning Checking được hiển thị là tính năng sắp phát triển.

Khi Vercel chưa cấu hình `VITE_API_BASE_URL`, các nhãn “demo” hoặc “mô phỏng” có nghĩa thao tác chưa được lưu vào Google Sheets/Drive và vai trò chưa được xác thực.

Spreadsheet `1Wqkll2nltkSJ593bgmDKbWgwXcS59nzzsdR7cqY3h8E` là nguồn dữ liệu CPD. Backend chỉ nhận diện các sheet lịch tháng theo mẫu `T{tháng}.{năm}` và đọc trực tiếp các cột A:T; tab `WEB_DATA` không được truy cập. Khi lưu lịch CPD, chỉ các cột O:T được phép ghi và dữ liệu A:N được kiểm tra để ngăn sửa đồng thời. Title, Background và mã host đọc từ các tab tương ứng. Lịch P&G và tài khoản admin dùng chung workbook `1h2Np6UVDI6RmjBtJyZByi8gaDapV9g-RtNvElzpDc4U`; lịch đọc sheet `LỊCH SẮP TỚI`, tài khoản đọc sheet `LIST`.

Thiết bị CPD/P&G dùng tab `THIET_BI` trong workbook trên, phân biệt bản ghi bằng cột Division. Khi gọi API Quản lý thiết bị lần đầu, backend tạo tab `THIET_BI` (nếu chưa có) với tiêu đề đã thống nhất và tạo tab `THONG_SO` trống nếu tab chưa tồn tại. Nếu tab `THIET_BI` đã có nội dung nhưng tiêu đề không khớp, backend dừng với lỗi rõ ràng thay vì ghi đè.

## Apps Script

Thêm cả bốn file Apps Script (`code.gs`, `auth.gs`, `records.gs`, `tracking.gs`) vào cùng một Apps Script project. `code.gs` giữ cấu hình chung và điểm vào API; xác thực, CRUD sheet và tracking được tách riêng để dễ bảo trì. Project không phục vụ giao diện HTML. Khi đồng bộ phiên bản này, thay nội dung các file tương ứng trong Apps Script và xóa khai báo `ADMIN_SPREADSHEET_ID` cũ nếu còn sót; workbook CPD hiện dùng tên cấu hình duy nhất `FORCE_SHADOW_ADMIN_SPREADSHEET_ID`.

Không cần Script Properties riêng cho đăng nhập. Tài khoản lấy từ workbook `1h2Np6UVDI6RmjBtJyZByi8gaDapV9g-RtNvElzpDc4U`, sheet `LIST`: cột B `userid`, C `password`, D `name`, E `role`, F `avatar`; cột G `active` là tùy chọn để khóa/mở tài khoản (ô trống được xem là đang hoạt động). Role hợp lệ là `superadmin`, `admincpd` (CPD), và `adminpng` (P&G). Superadmin có thể thêm, sửa, khóa/mở và xóa tài khoản trực tiếp từ giao diện. User thường chỉ nhận hồ sơ của chính mình từ API và chỉ có thể cập nhật mật khẩu/avatar.

**Lưu ý:** theo yêu cầu, mật khẩu được lưu dạng văn bản trong LIST!C. Bất kỳ ai có quyền xem spreadsheet đều có thể đọc chúng; chỉ cấp quyền xem sheet cho người được phép quản lý tài khoản và không dùng lại các mật khẩu quan trọng khác. Backend chỉ đọc mật khẩu để xác thực, không trả giá trị này trong API. Cột C được ghi dưới dạng text khi đổi mật khẩu để giữ nguyên ký tự như số 0 ở đầu. Tab `ADMIN_USERS` hoặc các Script Properties của cơ chế đăng nhập cũ không còn được sử dụng; nếu còn dữ liệu cũ, chúng không được tự động xóa.

Các hàm Apps Script hiện thực xác thực và thao tác spreadsheet ở backend. `doPost` cung cấp JSON actions có allowlist; `doGet` là health check. Frontend gọi `/api/apps-script`; Vercel proxy chuyển tiếp request tới URL deployment được cấu hình trong `APPS_SCRIPT_WEB_APP_URL`, tránh gọi Apps Script trực tiếp từ browser/CORS. Không có giao diện admin được phục vụ từ Apps Script.

Backend giới hạn thử mật khẩu sai theo tài khoản và phiên token tối đa 6 giờ. Backend kiểm tra quyền division cho từng request. Sau khi cập nhật bất kỳ file `.gs` nào, đồng bộ file đó vào Apps Script project và deploy phiên bản Web app mới.

## Quyền dữ liệu

- Lịch CPD đọc từ các sheet tháng `T{tháng}.{năm}`; `WEB_DATA` bất khả xâm phạm và không được đọc/ghi. Không thể tạo hoặc xóa lịch; cột A:N chỉ hiển thị. Backend chỉ cho phép cập nhật cột O:T: HOST, DUO HOST, HOST ECO, ROOM, STATUS và KEEP. Thay đổi lịch được lưu nháp; nút `Upload data` gửi batch cùng các thay đổi của module khác trong một request. HOST ở cột O chỉ nhận mã trong `ECO ID`, không lấy mã BAS từ `CPD ID`; PIC BAS chỉ được chọn HOST nếu DUO/OP chứa DUO, F3 hoặc F4. Với PIC BAS, chỉ được bật DUO HOST khi DUO/OP có DUO; số host được chọn là 0, 1 hoặc tối đa 2, phân cách bằng dấu `|`. HOST ECO chỉ sửa khi PIC là ECO. ROOM dùng các lựa chọn CPD đã cấu hình; STATUS chỉ để trống hoặc `cancel`. Lịch P&G tiếp tục đọc từ sheet lịch hiện có. Các khung được nhóm theo ngày/sàn/brand nhưng vẫn là những bản ghi riêng.
- Background: chỉ sửa record hiện có; không thể thêm/xóa record riêng. Thay đổi được đưa vào nháp trước khi upload.
- Title: chỉ sửa title và các tùy chọn ghép trên record có sẵn; không thể thêm hoặc xóa. Sàn và thương hiệu được giữ nguyên. Thay đổi được đưa vào nháp trước khi upload.
- Host: có thể tạo, sửa, xóa. ECO dùng sheet `ECO ID` cột C:D; BAS dùng sheet `CPD ID` cột B:C.
- API dữ liệu yêu cầu session token hợp lệ; API CRUD tài khoản chỉ dành cho superadmin. User thường chỉ được gọi API hồ sơ cá nhân để đổi mật khẩu/avatar của chính mình.
- Role `admincpd` chỉ được truy cập CPD; `adminpng` chỉ division P&G; Superadmin được truy cập cả hai.
- Backend kiểm tra quyền division cho từng request; không truyền division thì từ chối.

## Giới hạn hiện tại

- Drive mở thư mục được cấu hình sẵn; chưa có Google Drive Picker hoặc thao tác tải/quản lý file trực tiếp trong web.
- Danh sách từ cấm Shopee hiện chỉ bao gồm các cụm cụ thể user đã cung cấp; các nhóm nội dung rộng hơn cần kiểm tra thủ công.
- Khởi tạo brand đồng bộ record giữa các sheet và mở link sheet thật.
- Nghiệp vụ Livestream Checking và Warning Checking.
- Cần triển khai và kiểm thử quyền truy cập với spreadsheet thực tế trước production.
