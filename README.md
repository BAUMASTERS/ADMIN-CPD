# Force Shadow · Operations

Ứng dụng web nội bộ để vận hành lịch livestream, dữ liệu host, tiêu đề, background, thiết bị, thông số phòng và thư viện tài liệu cho CPD/P&G. Frontend là React + TypeScript + Vite; backend là Google Apps Script; Google Sheets là nguồn dữ liệu chính. Vercel cung cấp frontend đã build và proxy serverless tới Apps Script.

Tài liệu này mô tả kiến trúc, luồng dữ liệu, quy tắc nghiệp vụ, phân quyền và cách phát triển/triển khai. Khi sửa code, hãy kiểm tra quy tắc trong README cùng logic đang chạy; Apps Script và frontend phải được triển khai riêng.

## 1. Bắt đầu nhanh

Yêu cầu: Node.js 20 LTS (Vite 6 hỗ trợ Node 18.x, 20.x hoặc từ 22.0 trở lên) và npm. Chạy lệnh trong thư mục `ADMIN-CPD/`.

```bash
npm ci
npm run dev
```

`.env.example` minh họa `VITE_API_BASE_URL=/api/apps-script`; Vite không tự nạp file này. Nếu copy biến đó vào `.env`, local frontend sẽ yêu cầu backend, nhưng Vite không tự chạy `api/apps-script.js`. Để dùng backend thật tại máy cần Vercel CLI (`vercel dev`) cùng các biến môi trường runtime. Để chạy **demo không backend**, để `VITE_API_BASE_URL` trống/không khai báo rồi chạy lại Vite. Demo dùng dữ liệu mẫu trong bộ nhớ trình duyệt và không ghi vào Sheets.

```bash
npm run build
npm run preview
```

`npm run build` chạy TypeScript project build rồi Vite production build vào `dist/`. Hiện chưa có test runner/script test riêng; các kiểm tra nền tảng là build/type-check. Có thể chạy thêm `npx tsc --noEmit --noUnusedLocals --noUnusedParameters -p tsconfig.json` để rà symbol TypeScript không dùng.

## 2. Kiến trúc

```text
Browser (React)
  ├─ src/App.tsx, src/types.ts, src/styles.css
  └─ src/services/api.ts / records.ts
       │ JSON request: { action, payload }
       ▼
Vercel serverless function: api/apps-script.js
       │ forward request, max 55 seconds
       ▼
Google Apps Script Web App
  ├─ code.gs       HTTP entry, action dispatch, workbook config, audit log
  ├─ auth.gs       login, sessions, role/division authorization, accounts
  ├─ records.gs    schedules, backgrounds, titles, hosts, equipment, library
  └─ tracking.gs   tracking-sheet API
       │
       ▼
Google Sheets (authoritative data)
```

Các file `.gs` được dán vào **cùng một Apps Script project** và dùng chung global scope. `doGet` là health check; `doPost` nhận action/payload, dispatch và trả JSON. Proxy giữ nguyên response JSON, đặt `Cache-Control: no-store`, giới hạn body 1 MB và timeout upstream 55 giây.

### Cấu trúc source

| File | Trách nhiệm |
| --- | --- |
| `src/main.tsx` | Tạo React root và nạp stylesheet. |
| `src/App.tsx` | Giao diện, điều hướng, dashboard, lịch, draft/upload, modal và thao tác module. |
| `src/types.ts` | `RecordItem`, `ModuleKey`, cấu hình cột/form cho modules và thông số thiết bị. |
| `src/services/records.ts` | Chọn backend thật hoặc dữ liệu demo; upload draft và CRUD. |
| `src/services/api.ts` | API client, chuẩn hóa/kiểm tra response, xác thực phiên, in-flight dedupe và cache frontend. |
| `src/styles.css` | Theme, palette, hiệu ứng mùa, bố cục desktop/mobile. |
| `api/apps-script.js` | Vercel proxy duy nhất tới Apps Script Web App. |
| `appscript/code.gs` | Cấu hình workbook, HTTP entry, dispatch action, ghi audit log. |
| `appscript/auth.gs` | Tài khoản, login/session, kiểm tra quyền. |
| `appscript/records.gs` | Đọc/ghi dữ liệu nghiệp vụ và kiểm tra ràng buộc trên server. |
| `appscript/tracking.gs` | Đọc/ghi tracking CPD/P&G; API backend vẫn được giữ dù UI hiện tập trung vào lịch và dashboard. |
| `index.html` | HTML shell, lang `vi`, viewport và title. |
| `vite.config.ts` | Cấu hình Vite và React plugin. |
| `tsconfig.json` | TypeScript strict, ES2020, Bundler resolution, chỉ include `src/`. |

Không sửa trực tiếp `dist/`, `node_modules/`, `.vercel/` hoặc file generated. Không đưa secret/token vào source hoặc biến `VITE_*`.

## 3. Mô hình dữ liệu và luồng ghi

Frontend dùng cấu trúc bản ghi chung:

```ts
type RecordItem = {
  id: string;
  rowNumber: number;
  version: string;
  sourceId?: string;
  values: Record<string, string>;
};
```

- `rowNumber` xác định hàng trong Google Sheet; lịch còn có `sourceId` là tab tháng hoặc `mega`.
- `version` là hash hàng đọc được lần cuối. Trước khi ghi/xóa, Apps Script đọc lại và từ chối nếu hàng đã đổi, tránh ghi đè thay đổi của người khác.
- Giá trị nghiệp vụ được truyền dưới dạng chuỗi. API client bỏ qua/ghi log bản ghi sai định dạng, nhưng giữ các bản ghi hợp lệ.
- Hầu hết chỉnh sửa UI tạo draft trước. Nút `Upload data` gửi batch theo division, thể hiện tiến độ, báo kết quả từng thay đổi; lỗi không xóa draft tương ứng để người dùng sửa/thử lại.
- Apps Script giới hạn một batch ở 500 thay đổi, dùng `LockService` cho các thao tác cần khóa, kiểm tra quyền/ràng buộc lại ở server và ghi audit cho các thao tác quản trị/ghi dữ liệu.
- Batch có thể thành công một phần; frontend báo số thành công/thất bại và tải lại dữ liệu sau khi ghi.
- Dữ liệu nhập được làm sạch; trường bắt đầu bằng `=` bị chặn để tránh công thức Sheets ngoài ý muốn. Bản ghi lịch import không được tạo/xóa thủ công.

## 4. Nghiệp vụ từng module

### Tổng quan và lịch live

- Lịch CPD nằm trong các tab tháng tên `T{tháng}.{năm}`, ví dụ `T12.2026`. P&G đọc từ `LỊCH SẮP TỚI`.
- Lịch được lọc theo ngày xem. Một request lấy ngày đang xem, **1 ngày trước và 10 ngày sau**; frontend tách phản hồi thành cache riêng từng ngày. Chuyển ngày trong cửa sổ này không cần request mới. Chọn ngày ngoài cửa sổ mới tải một cửa sổ khác.
- Backend chọn các tab tháng phủ khoảng ngày trên và cả hai tháng trước mỗi tháng để bắt lịch được nhập ở tab cũ (ví dụ ngày tháng 1 có thể nằm trong tab tháng 12). Backend cache chỉ mục ngày bằng Apps Script `CacheService` tối đa 6 giờ; yêu cầu `forceRefresh` đọc lại index từ Sheet.
- Frontend cache lịch theo tài khoản/division/ngày tối đa 24 giờ, kể cả trong `sessionStorage`; `Tải lại` bỏ qua cache frontend/backend thích hợp để lấy bản mới. Background/title/host/thiết bị dùng TTL frontend tối đa 1 giờ. Cache hỏng được loại bỏ và log; không làm hỏng nhóm dữ liệu khác.
- CPD date là dữ liệu import, không được thay đổi. Backend chỉ ghi các cột vận hành O:T: `HOST`, `DUO HOST`, `HOST ECO`, `ROOM`, `STATUS`, `KEEP`; A:N là thông tin lịch nhập và dữ liệu đối chiếu. Không đọc/ghi tab `WEB_DATA`.
- Lịch CPD kiểm tra host theo PIC/danh sách mã host. `DUO HOST` chỉ chấp nhận `X` hoặc trống; BAS chỉ chọn host với điều kiện DUO/OP phù hợp; host ECO ghi ở cột riêng. Giờ, ngày, brand, platform và PIC là trường khóa.
- Lịch dashboard tính trạng thái live theo thời điểm hiện tại, gom theo danh tính platform + brand. Một brand đang live trong `[giờ bắt đầu, giờ kết thúc)`; sau khi khung kết thúc là off trong khoảng trống, rồi live lại nếu có khung sau. Dashboard cập nhật đồng hồ/count mỗi 15 giây.

### Background

- CPD đọc tab `BG`, mỗi record ứng với platform/brand có sẵn; không tạo record riêng từ UI.
- Cho phép sửa type, link/background, ghi chú; platform và brand bị khóa.
- Liên kết Drive mở tài nguyên, không upload file lên Drive.
- Các cột đọc theo A:H: Platform, Brand, Type, Link 1, Note 1, Link 2, Note 2, Shared Note.

### Tiêu đề

- CPD đọc tab `TITLE`; chỉ cập nhật record sẵn có, không thêm/xóa hoặc đổi platform/brand.
- Có thể sửa mẫu title trực tiếp trong danh sách và bật/tắt ghép mã host, giờ, ngày.
- TTS/TikTok kiểm tra chiều dài sau khi ghép không quá 32 ký tự, có tính mã host dài nhất. Shopee kiểm tra danh sách cụm từ bị chặn phía giao diện và backend.
- Các giá trị cờ ghép chỉ nhận `"0"` hoặc `"1"`.

### Danh sách host

- `ECO ID` dùng tên ở cột C và mã ở cột D; `CPD ID` dùng cột B và C.
- Backend dùng tên/mã host để xác thực cập nhật lịch, vì vậy không đổi bố cục cột của hai tab mà không cập nhật `getHostConfig_` và các call site.
- PIC CPD chỉ sửa record `CPD ID` có sẵn; chỉ Superadmin tạo/xóa. PIC P&G có thể xem `CPD ID` nhưng không chỉnh sửa.

### Quản lý thiết bị và thông số chi tiết

- Tab `THIET_BI` đọc/ghi A:Z (26 cột): division, room, live, kết nối, camera, phụ kiện, ghi chú. Division P&G được chuẩn hóa thành `PNG` trong Sheet.
- Tab `THONG_SO` đọc/ghi A:AJ (36 cột): division, room, live, thông tin camera 1/2, đèn, OBS và ghi chú.
- Tìm thông số gắn với phòng theo ROOM và ưu tiên khớp LIVE. Giao diện mở thông số chi tiết từ phòng; người có quyền có thể chỉnh sửa rồi lưu.
- Tên/độ rộng cột là hợp đồng với backend `adminListEquipmentRecords_`, `adminListEquipmentSettingsRecords_` và hai hàm save tương ứng.

### Thư viện

- Tab `LIBRARY` có các cột A:E: `Division`, `Name`, `Description`, `Updated`, `URL`; backend tương thích bố cục cũ có ID/Status.
- Có lọc CPD/P&G, tìm theo tên tài liệu, mở sheet bằng URL; giao diện desktop dùng bảng và mobile dùng thẻ.
- Superadmin quản lý cả hai division. PIC CPD chỉ thêm/sửa/xóa tài liệu CPD; PIC P&G chỉ thao tác tài liệu P&G. Kiểm tra này được thực thi ở Apps Script, không chỉ ẩn nút trên frontend.

### Tài khoản và tracking

- Trang Tài khoản admin dành cho Superadmin: tạo/sửa/khóa/xóa tài khoản. Người dùng có thể cập nhật avatar/mật khẩu của chính mình.
- Tracking CPD/P&G có API server-side trong `tracking.gs`, dùng workbook riêng bên dưới; không nhầm tracking với lịch live hoặc dashboard count.
- `Warning Checking` là trang giữ chỗ, chưa có nghiệp vụ thực.

## 5. Hiệu ứng giao diện

Ứng dụng có sidebar điều hướng, header tài khoản/division, trang tổng quan, module dữ liệu, modal chỉnh sửa và trạng thái upload rõ ràng. CSS có breakpoint tablet/mobile; trên điện thoại sidebar thành menu trượt, record/thư viện hiển thị dạng thẻ và form mở toàn màn hình. Theme sáng/tối, trạng thái thu gọn sidebar và các tùy chọn giao diện được lưu cục bộ theo key mà `App.tsx`/`styles.css` định nghĩa.

`SeasonalLayer` chọn hiệu ứng theo tháng địa phương trên thiết bị:

| Tháng | Hiệu ứng |
| --- | --- |
| 1 | Cánh hoa đào rơi |
| 2–3 | Hoa mai rơi |
| 4–6 | Hoa phượng rơi |
| 7–8 | Lá phong rơi |
| 9–10 | Hoa giấy rơi |
| 11–12 | Tuyết rơi |

Mỗi particle dùng vị trí/độ trễ/thời lượng xác định để chuyển động không cần random mỗi render. Lớp hiệu ứng không nhận pointer event và bị tắt nếu hệ điều hành bật `prefers-reduced-motion`. Theme sáng/tối và trạng thái thu gọn sidebar lưu ở `localStorage`.

## 6. Xác thực và bảo mật

- Danh sách tài khoản trong workbook quản trị: `LIST!B:G` lần lượt chứa username, password, name, role, avatar, active. Role hợp lệ: `superadmin`, `admincpd`, `adminpng`.
- Apps Script kiểm tra token và division cho **mỗi request ghi/đọc cần quyền**. Web App public để Vercel proxy gọi không có nghĩa endpoint bỏ kiểm tra quyền.
- Session có **6 giờ không hoạt động**; mỗi request được xác thực gia hạn lại thời hạn idle. Thời hạn tuyệt đối là **12 giờ từ lúc đăng nhập**. Sáu giờ là TTL tối đa mỗi lần đặt cache của Apps Script; gia hạn sliding cho phép dùng liên tục mà không cần nâng TTL nền tảng quá giới hạn. Sau 12 giờ phải đăng nhập lại.
- Account snapshot cache 60 giây. Có giới hạn 5 lần đăng nhập sai trong 15 phút. Khóa tài khoản, thay đổi role/mật khẩu hoặc hết tuổi session làm token cũ mất hiệu lực. Frontend tự xóa phiên và trở về màn hình login khi nhận lỗi hết hạn.
- **Quan trọng:** mật khẩu hiện được lưu dạng văn bản trong `LIST!C` để khớp hệ thống hiện tại. Chỉ chia sẻ quyền workbook với người được phép quản lý tài khoản; không tái sử dụng mật khẩu quan trọng và không copy token vào issue/log.
- Không commit secret. `VITE_*` được nhúng vào frontend, không đặt mật khẩu/token/service credential ở đó. Không log request body chứa credentials.

## 7. API contract

POST body:

```json
{
  "action": "adminListRecords",
  "payload": {
    "token": "<session-token>",
    "section": "schedules",
    "division": "CPD",
    "scheduleDate": "2026-12-31",
    "scheduleStartDate": "2026-12-30",
    "scheduleEndDate": "2027-01-10"
  }
}
```

Apps Script success envelope là `{ "success": true, "data": ... }`; lỗi là `{ "success": false, "error": "..." }`. Proxy chuyển tiếp envelope và trả lỗi mạng/timeout bằng mã HTTP phù hợp. Frontend kiểm tra envelope trước khi chuẩn hóa data.

Các action được dispatch trong `appscript/code.gs`:

| Nhóm | Actions |
| --- | --- |
| Auth | `adminLogin`, `adminLogout` |
| Bootstrap/read | `adminBootstrap`, `adminListRecords` |
| Record write | `adminSaveRecord`, `adminSaveScheduleRecords`, `adminSaveDataBatch`, `adminDeleteRecord` |
| Accounts | `adminListUsers`, `adminCreateUser`, `adminSaveUser`, `adminDeleteUser`, `adminSetUserActive`, `adminUpdateOwnProfile` |
| Tracking | `adminListDashboardTracking`, `adminSaveDashboardTracking` |
| Library | `adminListLibrary`, `adminSaveLibrary`, `adminDeleteLibrary` |

Thêm action mới cần cập nhật: caller trong `src/services/api.ts`/`records.ts`, dispatcher trong `appscript/code.gs`, implementation và validate quyền ở `.gs`. Giữ response schema ổn định và kiểm tra input ở backend.

## 8. Google Sheets

Workbook IDs hiện cấu hình ở đầu `appscript/code.gs`; đây là data-source identifiers, không phải secret.

| Spreadsheet | Dữ liệu |
| --- | --- |
| `1RYT-jopHIj7vy3ZylwOJCUkbeR2Jlxyk61kdlJCwuT0` | CPD: tab lịch `T{tháng}.{năm}`, `BG`, `TITLE`, `ECO ID`, `CPD ID`. |
| `1h2Np6UVDI6RmjBtJyZByi8gaDapV9g-RtNvElzpDc4U` | `LIST`, lịch P&G `LỊCH SẮP TỚI`, `THIET_BI`, `THONG_SO`, `LIBRARY`, `AUDIT_LOG`. |
| `1bNco8_NAVBWDxeotX9AZrIrougKND7xhRLZhO9NFid8` | Tracking CPD, tab `TRACKING (CPD)`. |
| `1-c5kYP09R_uuxM_161N3P_oC2L0gOjyE8fOdL7uSf3w` | Tracking P&G, tab `26'TRACKING`. |

Không chuyển workbook/tab bằng cách sửa một ID đơn lẻ: kiểm tra các constant, access helper, quyền và cấu hình triển khai liên quan. Thay đổi cấu trúc cột cần cập nhật parser, writer, validation, version hash và tài liệu rồi kiểm tra trên bản sao dữ liệu trước production.

## 9. Cấu hình và triển khai

### Vercel/frontend

| Biến | Nơi cấu hình | Mục đích |
| --- | --- | --- |
| `VITE_API_BASE_URL` | Build-time | `/api/apps-script` để bật backend; để trống thì app chạy demo. |
| `APPS_SCRIPT_WEB_APP_URL` | Server runtime | Apps Script `/exec`; nếu bỏ trống, proxy dùng URL mặc định trong `api/apps-script.js`. |

1. Root Directory phải trỏ tới `ADMIN-CPD/` nếu repo cha chứa nhiều project.
2. Install: `npm ci`; Build: `npm run build`; Output: `dist`.
3. Đặt biến môi trường cho đúng các môi trường Vercel, redeploy sau khi đổi biến build-time.
4. Kiểm tra `https://<domain>/api/apps-script` trả health response `ready`, rồi đăng nhập và thử quyền theo role.

Vite static preview không chạy serverless API. Local backend cần `vercel dev`. Không commit `.env` thật, `node_modules/`, `dist/` hoặc `.vercel/`.

### Apps Script

1. Mở đúng Apps Script project và cập nhật cả bốn file `.gs` trong cùng project.
2. Cấp quyền Google cho spreadsheet owner/script runner.
3. Deploy Web App, thường chọn **Execute as** tài khoản có quyền workbook; **Who has access** phải cho phép Vercel gọi endpoint theo chính sách Workspace.
4. Sau mỗi thay đổi `.gs`, tạo **New version** và triển khai version mới. Thay đổi frontend không cần deploy Apps Script; thay đổi Apps Script không tự xuất hiện trên Vercel.
5. Không thay đổi spreadsheet ID hiện hành khi chưa xác nhận workbook/shadow tương ứng và đã kiểm tra dữ liệu.

## 10. Cách kiểm tra thay đổi

- `npm run build`: TypeScript + production frontend.
- `npx tsc --noEmit --noUnusedLocals --noUnusedParameters -p tsconfig.json`: kiểm tra kiểu và symbol TypeScript không dùng.
- JavaScript syntax cho Apps Script có thể kiểm tra cục bộ bằng `new Function(fs.readFileSync(file, "utf8"))`; proxy ESM dùng `node --check api/apps-script.js`.
- Không có test suite tự động trong `package.json`. Với sửa đổi nghiệp vụ, viết/chạy kiểm tra tập trung (date parsing, quyền, cache, ranh giới thời gian) hoặc kiểm thử trên bản sao Sheet. Không gửi lệnh ghi vào workbook production chỉ để kiểm thử.
- Kiểm tra cả desktop và viewport điện thoại; hiệu ứng mùa phải tôn trọng reduced motion.

## 11. Xử lý sự cố

| Triệu chứng | Kiểm tra |
| --- | --- |
| Màn hình login thay vì dữ liệu | Xác nhận `VITE_API_BASE_URL` đã được build vào frontend và session còn hiệu lực. |
| Session hết hạn khi không dùng | Idle timeout 6 giờ; request hợp lệ gia hạn idle, nhưng session tuyệt đối hết sau 12 giờ. Đăng nhập lại. |
| `/api/apps-script` trả 404 | Root Directory có `api/`, deployment frontend/serverless đã build lại. |
| API trả HTML hoặc yêu cầu login Google | Quyền Web App/Workspace; kiểm tra **Who has access**, URL `/exec`. |
| Apps Script timeout/502 | Proxy giới hạn 55 giây; kiểm tra tab/số dòng, quyền owner và Apps Script execution logs. |
| Lịch trống hoặc chậm | Kiểm tra tên tab `T{tháng}.{năm}`, cột ngày và timezone; cửa sổ tải theo ngày, index cache tối đa 6 giờ. `Tải lại` đọc index mới. |
| Upload chỉ thành công một phần | Đọc kết quả từng mutation; sửa lỗi record tương ứng rồi upload lại. Hàng có version cũ cần tải lại trước khi sửa tiếp. |
| Không thấy dữ liệu vừa sửa | Draft chưa được ghi nếu chưa bấm `Upload data`; kiểm tra kết quả upload và quyền role/division. |
| Mất tài khoản đăng nhập | Kiểm tra `LIST!B:G`, role/active, passwordVersion và quyền đọc workbook. |
| Build báo lỗi dependency | Dùng Node được hỗ trợ, `npm ci`, rồi `npm run build`; không xóa lock file. |

