# Fullstack RBAC

Ứng dụng quản lý người dùng và vai trò cho IT4409. Backend dùng Express 5 và Mongoose. Frontend dùng React 18 và Axios.

## Chạy trên Windows

Cần Node.js từ 20.19 và một MongoDB đang chạy. Có thể dùng MongoDB Community trên máy hoặc cluster Atlas dành cho phát triển.

```powershell
cd backend
npm.cmd ci
Copy-Item .env.example .env
```

Nếu đã có `.env`, giữ tệp hiện tại và bỏ qua dòng sao chép. Đặt `MONGODB_URI` cho cơ sở dữ liệu riêng của bài, `JWT_SECRET` tối thiểu 32 byte và `SEED_DEMO_PASSWORD` đủ mạnh. Dùng lệnh `node -p` dưới đây để tạo giá trị cho `JWT_SECRET`.

```powershell
node -p "require('node:crypto').randomBytes(32).toString('hex')"
npm.cmd run seed
npm.cmd start
```

Mở [ứng dụng cục bộ](http://127.0.0.1:3001/). Backend phục vụ luôn các tệp trong `frontend/`. API mặc định ở `http://127.0.0.1:3001/api/v1`. Trình duyệt cần truy cập được CDN React, Axios và Babel. Để sử dụng frontend tách riêng, cài hoặc dùng máy chủ tĩnh sẵn có ở cổng 5500 và mở `frontend/index.html` qua HTTP. Có thể đổi `API_BASE` tại `frontend/config.js` để kiểm tra với backend khác.

| Vai trò | Email mặc định |
|---|---|
| super-admin | `admin@example.test` |
| user-manager | `manager@example.test` |
| auditor | `auditor@example.test` |
| member | `member@example.test` |

Mật khẩu lấy từ `SEED_DEMO_PASSWORD` ở môi trường local, hoặc từ `SEED_ADMIN_PASSWORD`, `SEED_MANAGER_PASSWORD`, `SEED_AUDITOR_PASSWORD`, `SEED_MEMBER_PASSWORD` nếu có. Seed giữ nguyên tài khoản đã tồn tại. Đổi biến seed không làm đổi mật khẩu của các tài khoản đã tạo.

## Các phần chính

| Tệp | Trách nhiệm |
|---|---|
| `backend/models/` | Schema Permission, Role, User và ràng buộc duy nhất |
| `backend/seed.js` | Danh mục quyền, bốn vai trò hệ thống, vai trò tùy chỉnh và dữ liệu mẫu |
| `backend/middleware/auth.js` | Xác minh JWT, đọc tài khoản hiện tại và tính quyền từ các vai trò |
| `backend/routes/` | API đăng nhập, hồ sơ, người dùng, vai trò, danh mục quyền |
| `backend/utils/` | Kiểm tra dữ liệu, phân trang, định dạng phản hồi và quy tắc RBAC |
| `frontend/api.js` | Axios interceptor, đồng bộ phiên và danh mục vai trò |
| `frontend/app.jsx` | Các trang, modal, điều hướng theo quyền và cập nhật danh sách |

Mỗi lần gọi API được bảo vệ, backend xác minh Bearer token, nạp tài khoản còn hoạt động và hợp các quyền của vai trò đang được gán. Handler kiểm tra permission cụ thể trước khi đọc hoặc thay đổi tài nguyên. Middleware không sử dụng vai trò do frontend cung cấp để quyết định quyền. `GET /users/:userId/permissions` là phần mở rộng, cho biết quyền hiệu lực và các vai trò cấp quyền đó.

Trên replica set hoặc Atlas, các thao tác thay đổi người dùng và vai trò dùng transaction với một bản ghi dùng chung để tuần tự hóa thay đổi ảnh hưởng đến phân quyền. MongoDB có thể thử lại transaction khi ghi đồng thời. Cách này bảo vệ quy tắc còn ít nhất một super-admin hoạt động và tránh xóa vai trò cùng lúc nó được gán. Với MongoDB standalone, hàng đợi trong tiến trình chỉ dành cho máy phát triển chạy một backend.

## Kiểm thử bằng Postman

1. Import [collection RBAC](postman/RBAC.postman_collection.json) và đặt `baseUrl` trong môi trường Postman.
2. Đặt `demoPassword` cho dữ liệu local hoặc đặt từng biến mật khẩu và email nếu dùng tài khoản riêng.
3. Chạy cả ba thư mục theo thứ tự trong Collection Runner để chuẩn bị dữ liệu, chạy T01–T24 và dọn dữ liệu kiểm thử. Các bản ghi kiểm thử bị xóa mềm theo quy tắc API. Dùng cơ sở dữ liệu riêng cho test.

`POST /users` với mật khẩu yếu trả `400 VALIDATION_ERROR` kèm issue `WEAK_PASSWORD`. Tương tự, T11 kiểm tra `VALIDATION_ERROR` kèm issue `FIELD_NOT_ALLOWED`, theo cấu trúc ở mục II.3.6 của đề.

## Triển khai

- Tạo MongoDB Atlas dành riêng cho bài và cấu hình network access phù hợp với địa chỉ đi ra của backend. Dùng tài khoản cơ sở dữ liệu có quyền trên đúng database.
- Nếu dùng Render Web Service với repository môn học, đặt Root Directory là `RBAC-app`. Build Command là `npm --prefix backend ci`. Để tự khởi tạo dữ liệu trên gói Free, dùng Start Command `npm --prefix backend run seed -- --once && npm --prefix backend start`.
- Đặt `NODE_ENV=production`, `MONGODB_URI`, `JWT_SECRET` và, nếu frontend tách riêng, `CORS_ORIGINS` là danh sách origin frontend. Health check của dịch vụ là `/healthz`.
- Đặt bốn biến mật khẩu seed riêng trong cấu hình môi trường trước khi triển khai lần đầu. Tùy chọn `--once` cần replica set và chỉ khởi tạo cơ sở dữ liệu dành riêng cho bài khi chưa có người dùng, để khi dịch vụ khởi động lại không tạo lại tài khoản đã đổi email. Có thể đặt `SEED_ADMIN_NAME` và `SEED_ADMIN_EMAIL` nếu dùng dữ liệu cá nhân đã được phép cho bài.
- Với frontend phục vụ chung, URL API là URL dịch vụ cộng thêm `/api/v1`. Với frontend tách riêng, cập nhật `API_BASE`. Sau deploy, chạy lại collection và chụp ảnh minh chứng trên chính URL đó.
