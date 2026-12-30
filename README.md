# Force Shadow Admin CPD

Ứng dụng quản trị CPD/P&G dùng React, TypeScript và Vite. Giao diện web được build thành static files; API serverless trên Vercel chuyển tiếp request tới Google Apps Script. Nếu không bật API, ứng dụng chạy bằng dữ liệu demo.

## 1. Yêu cầu

- Node.js 20 LTS (Vite 6 hỗ trợ Node 18.x, 20.x hoặc từ 22.0 trở lên).
- npm đi kèm Node.js.
- Quyền đọc repository và, nếu triển khai backend, quyền chỉnh sửa Google Apps Script cùng các Google Sheets liên quan.

Luôn chạy lệnh tại thư mục chứa `package.json` này (`ADMIN-CPD/`).

## 2. Cài đặt, chạy và build

```bash
npm ci
npm run dev
```

Mở URL Vite in ra trong terminal (thường là `http://localhost:5173`). Khi không cấu hình biến `VITE_API_BASE_URL`, ứng dụng chạy ở chế độ demo; dữ liệu demo chỉ nằm trong bộ nhớ trình duyệt và không được ghi vào Google Sheets.

Tạo bản production:

```bash
npm run build
```

Build thực hiện `tsc -b` trước, sau đó chạy `vite build`. Build thành công khi lệnh kết thúc với mã `0`; file triển khai được tạo trong `dist/`.

Xem thử bản production trên máy:

```bash
npm run preview
```

Các lệnh dự án hiện có: `npm run dev`, `npm run build`, `npm run preview`. Chưa có script test riêng.

## 3. Deploy frontend lên Vercel

1. Import repository vào Vercel.
2. Đặt **Root Directory** là `ADMIN-CPD` nếu repository chứa dự án trong thư mục con. Root phải là thư mục có `package.json`, `package-lock.json`, `index.html` và `api/`.
3. Chọn framework **Vite** hoặc để Vercel tự nhận diện.
4. Dùng các thiết lập build:
   - Install command: `npm ci`
   - Build command: `npm run build`
   - Output directory: `dist`
5. Thêm Environment Variables theo mục [Bật backend thật](#4-bật-backend-thật).
6. Deploy và kiểm tra trang web cùng API health check.

`api/apps-script.js` được Vercel triển khai thành serverless function; không chạy function này bằng Vite static preview. Không cần commit `node_modules/`, `dist/`, `.vercel/` hoặc file môi trường. Các thư mục này đã được loại trừ trong `.gitignore`/`.vercelignore`.

Sau khi thay đổi dependency, cập nhật `package-lock.json` bằng npm và commit cả `package.json` lẫn lock file. Nếu Vercel báo lỗi quyền chạy `tsc` sau khi cài dependency trên Windows, redeploy với **Clear build cache** để Vercel cài lại dependency trên Linux.

## 4. Bật backend thật

### Biến môi trường

Frontend chỉ bật đăng nhập/backend khi `VITE_API_BASE_URL` không rỗng:

| Biến | Nơi đặt | Giá trị |
| --- | --- | --- |
| `VITE_API_BASE_URL` | Vercel Environment Variables (build-time) | `/api/apps-script` |
| `APPS_SCRIPT_WEB_APP_URL` | Vercel Environment Variables (server runtime) | Chỉ cần đặt khi muốn ghi đè URL mặc định trong `api/apps-script.js`; URL phải kết thúc bằng `/exec`. |

Đặt biến ở các môi trường cần dùng (Production/Preview/Development), sau đó redeploy để frontend nhận cấu hình build-time. Không đặt token hoặc mật khẩu trong biến `VITE_*`; các biến này được nhúng vào frontend.

Có thể xem ví dụ trong `.env.example`. Không dùng cấu hình chỉ frontend cho local `npm run dev` để kiểm tra backend: Vite dev server không chạy `api/apps-script.js`. Muốn thử tích hợp backend cục bộ cần chạy ứng dụng qua Vercel CLI (`vercel dev`) và cấu hình hai biến môi trường tương ứng.

### Apps Script

1. Tạo/mở Apps Script project có quyền truy cập các workbook cần dùng.
2. Thêm nội dung của cả bốn file trong `appscript/` vào cùng project:
   - `code.gs`: cấu hình, `doGet`/`doPost`, dispatch API và audit log.
   - `auth.gs`: đăng nhập, session và quản trị tài khoản.
   - `records.gs`: lịch, title, background, host, thiết bị và thư viện.
   - `tracking.gs`: dữ liệu tracking.
3. Lưu project và cấp quyền Google khi được yêu cầu.
4. Chọn **Deploy → New deployment → Web app**:
   - **Execute as**: tài khoản sở hữu/quản lý các workbook.
   - **Who has access**: endpoint cần truy cập được từ Vercel. Proxy không chuyển tiếp cookie đăng nhập Google; thông thường phải chọn `Anyone` nếu chính sách Google Workspace cho phép.
5. Copy URL `/exec` vào `APPS_SCRIPT_WEB_APP_URL` trên Vercel nếu URL khác với URL mặc định trong `api/apps-script.js`, rồi redeploy.
6. Sau mỗi lần sửa `.gs`, cập nhật file tương ứng trong Apps Script và deploy **New version**.

Web App được mở cho proxy truy cập không đồng nghĩa API bỏ xác thực: thao tác dữ liệu cần session token do backend cấp; backend kiểm tra quyền và division theo từng request. Hãy kiểm thử quyền với workbook thực tế trước khi dùng production.

### Kiểm tra sau deploy

- Mở `https://<domain>/api/apps-script` bằng trình duyệt. Health check thành công trả JSON có `success: true` và trạng thái `ready`.
- Frontend phải hiện màn hình đăng nhập thay vì chế độ demo khi `VITE_API_BASE_URL=/api/apps-script`.
- Thử đăng nhập bằng tài khoản hợp lệ trong sheet `LIST`, sau đó kiểm tra quyền CPD/P&G.
- Nếu API trả lỗi đăng nhập Google/HTML, kiểm tra quyền truy cập deployment Apps Script. Nếu trả lỗi cấu hình URL, kiểm tra `APPS_SCRIPT_WEB_APP_URL` có đúng dạng URL Web App `/exec`.

## 5. Cấu trúc dự án

```text
ADMIN-CPD/
├── api/
│   └── apps-script.js       # Vercel proxy tới Apps Script
├── appscript/
│   ├── code.gs
│   ├── auth.gs
│   ├── records.gs
│   └── tracking.gs
├── src/
│   ├── App.tsx              # Giao diện, luồng điều hướng và thao tác
│   ├── main.tsx             # Điểm khởi chạy React
│   ├── styles.css           # Theme và responsive styles
│   ├── types.ts             # Kiểu dữ liệu và cấu hình module
│   └── services/
│       ├── api.ts           # API client, session và cache
│       └── records.ts       # Chọn backend thật hoặc dữ liệu demo
├── index.html
├── package.json
├── package-lock.json
├── tsconfig.json
└── vite.config.ts
```

## 6. Các luồng và quy tắc dữ liệu chính

- Modules hiện có: Lịch, Background, Tiêu đề (sheet `Title`), Danh sách host và Quản lý thiết bị. Livestream Checking đã được gỡ; Lịch CPD có giao diện theo ngày, thay đổi được lưu nháp trên giao diện trước khi upload.
- Nút `Upload data` gửi nháp của division hiện tại. Trong lúc gửi, giao diện bị khóa và hiển thị hộp tiến trình; kết quả thành công/thất bại xuất hiện ngay trong hộp đó. Nháp upload lỗi được giữ lại để thử lại.
- Title chỉ sửa nội dung và các thành phần ghép của record sẵn có; không thêm/xóa hoặc đổi sàn/thương hiệu. Title được chỉnh trực tiếp trong danh sách. TTS có kiểm tra giới hạn 32 ký tự sau ghép; Shopee kiểm tra các cụm từ bị chặn trong giao diện.
- Background chỉ cập nhật record có sẵn. Nút mở thư mục Drive; không tải file lên Drive tự động.
- Thiết bị dùng bố cục tab `THIET_BI` từ cột A đến Z: DIVISION, Room, Live, ANYDESK, IP và các thông tin camera, đèn, phụ kiện. P&G được lưu là `PNG` trong sheet.
- Trong module Quản lý thiết bị, mở chi tiết phòng rồi bấm vào CAM/LENS, đèn hoặc nút `Thông số phòng` để mở cửa sổ con lấy dữ liệu tương ứng từ `THONG_SO` cột A:AJ. Thông số camera được ghép theo ROOM và ưu tiên khớp LIVE.
- Lịch tải ngày đang xem cùng cửa sổ ngày hôm trước đến 10 ngày tiếp theo, tìm trong các tab tháng thuộc cửa sổ đó và hai tháng trước mỗi tháng để vẫn bắt được lịch được nhập ở tab tháng trước. Frontend tách kết quả và cache theo từng ngày trong `sessionStorage` tối đa 24 giờ, nên chuyển ngày trong cửa sổ đã tải không cần gọi Apps Script thêm. Apps Script cache riêng chỉ mục ngày trong `CacheService` tối đa 6 giờ; `Tải lại` bỏ qua cache này để đọc lại ngày từ Sheet. Background, Title, Host và Thiết bị cache tối đa 1 giờ; ứng dụng cảnh báo trước 2 phút và tự làm mới khi cache hết hạn. Đăng xuất chỉ giữ cache Lịch.
- Quyền `admincpd` chỉ truy cập CPD; `adminpng` truy cập P&G và chỉ được xem danh sách `CPD ID` trong module Danh sách host; `superadmin` có quyền cả hai và quản trị tài khoản. Trong nhóm `CPD ID`, `admincpd` (PIC CPD) chỉ được sửa bản ghi có sẵn; chỉ `superadmin` được tạo hoặc xóa. Với `LIBRARY`, PIC CPD (`admincpd`) chỉ thêm, sửa, xóa tài liệu CPD; PIC P&G (`adminpng`) chỉ thao tác tài liệu P&G; `superadmin` quản lý cả hai division. Apps Script kiểm tra quyền và không cho PIC chuyển tài liệu sang division khác.
- Dashboard và các module tải dữ liệu theo nhu cầu. Warning Checking hiện là mục giữ chỗ, chưa có nghiệp vụ.

### Google Sheets đang được backend sử dụng

Các spreadsheet ID được khai báo trong `appscript/code.gs`; kiểm tra các hằng số tại đó nếu đổi workbook.

| Workbook | Nội dung |
| --- | --- |
| `1RYT-jopHIj7vy3ZylwOJCUkbeR2Jlxyk61kdlJCwuT0` | Nguồn dữ liệu CPD: lịch tháng `T{tháng}.{năm}`, Title, Background, ECO ID và CPD ID. |
| `1h2Np6UVDI6RmjBtJyZByi8gaDapV9g-RtNvElzpDc4U` | Sheet tài khoản `LIST`, lịch P&G `LỊCH SẮP TỚI`, thiết bị `THIET_BI` và thông số `THONG_SO`, thư viện `LIBRARY` và `AUDIT_LOG`. |
| `1bNco8_NAVBWDxeotX9AZrIrougKND7xhRLZhO9NFid8` | Tracking CPD. |
| `1-c5kYP09R_uuxM_161N3P_oC2L0gOjyE8fOdL7uSf3w` | Tracking P&G. |

Quy tắc quan trọng:

- Lịch CPD đọc các sheet tháng theo tên `T{tháng}.{năm}`. `WEB_DATA` không được đọc hoặc ghi. Backend chỉ cập nhật các cột vận hành O:T; dữ liệu A:N được dùng để kiểm tra xung đột.
- Tài khoản đọc từ `LIST`: B `userid`, C `password`, D `name`, E `role`, F `avatar`, G `active` (nếu trống được xem là đang hoạt động). Role hợp lệ: `superadmin`, `admincpd`, `adminpng`.
- **Mật khẩu hiện được lưu dạng văn bản trong `LIST!C`.** Chỉ cấp quyền xem workbook cho người được phép quản lý tài khoản; không tái sử dụng mật khẩu quan trọng.
- Backend tự tạo `THIET_BI`/`THONG_SO` hoặc `LIBRARY`/`AUDIT_LOG` khi cần. Với các tab thiết bị đã có dữ liệu, backend giữ nguyên hàng tiêu đề và đọc/ghi theo vị trí cột A:Z/A:AJ đã thống nhất; chỉ thêm hàng tiêu đề khi tab hoàn toàn trống.
- `LIBRARY` dùng các cột `Division`, `Name`, `Description`, `Updated`, `URL` theo thứ tự A:E. Backend vẫn đọc được định dạng cũ có thêm `ID` và `Status`; giao diện hiển thị danh sách dạng bảng theo các cột chính và nút mở sheet.

## 7. Xử lý lỗi thường gặp

| Triệu chứng | Cách kiểm tra |
| --- | --- |
| Build báo thiếu module | Dùng Node.js 20 LTS, đứng tại `ADMIN-CPD/`, chạy lại `npm ci`, sau đó `npm run build`. |
| `tsc: Permission denied` trên Vercel | Xác nhận Root Directory đúng và lock file được commit; redeploy với **Clear build cache**. |
| Ứng dụng vẫn ở chế độ demo sau deploy | Đặt `VITE_API_BASE_URL=/api/apps-script` trong Vercel và redeploy vì đây là biến build-time. |
| `/api/apps-script` báo 404 | Kiểm tra Vercel Root Directory có chứa thư mục `api/` và deployment đã build lại. |
| API trả HTML hoặc yêu cầu đăng nhập Google | Web App chưa cho proxy truy cập; kiểm tra **Who has access** và chính sách Workspace. |
| API báo URL chưa hợp lệ/không kết nối | Kiểm tra `APPS_SCRIPT_WEB_APP_URL`, URL phải là Google Apps Script Web App `/exec`; xác nhận đã deploy phiên bản mới. |
| Đăng nhập thất bại | Kiểm tra `LIST!B:G`, trạng thái tài khoản, role và quyền Apps Script với workbook. |
| Không thấy thay đổi trên sheet sau khi sửa | Các thao tác trước tiên là nháp trên giao diện; bấm `Upload data` và đọc kết quả upload. |
