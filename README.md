# Hệ thống ORDER Quán MIN

Bản triển khai theo báo cáo *Đồ án 2 – Triển khai kiểm thử và đảm bảo chất lượng ứng dụng Order*:
API ASP.NET Core 9 (dữ liệu trong bộ nhớ) + giao diện web HTML/JavaScript + bộ Postman 280 ca kiểm thử.

## Cấu trúc

```
QuanMin/
├─ QuanMin.Api/                 API và giao diện (mục 3.7, Phụ lục B)
│  ├─ Program.cs                Toàn bộ API, nghiệp vụ, dữ liệu mẫu
│  ├─ appsettings.json          Tài khoản ngân hàng nhận QR, công tắc sửa lỗi
│  └─ wwwroot/                  Giao diện web (index.html, css/app.css, js/app.js)
├─ giaodien/ket_qua_giao_dien.json   Kết quả chạy kiểm thử giao diện tự động (wwwroot/test)
└─ postman/
   ├─ QuanMIN_ORDER_API.postman_collection.json   280 ca + 38 request SETUP_xx
   ├─ QuanMIN-Local.postman_environment.json
   └─ tools/                    cases.txt + build-collection.ps1 (sinh lại collection)
```

## Lấy mã nguồn và quy trình nhánh

```
git clone https://github.com/binhlethanh2006-del/DoAnMonHoc.git
cd DoAnMonHoc
git checkout dev
```

- `main`: bản ổn định, chỉ nhận mã qua Pull Request.
- `dev`: nhánh phát triển. Commit và push lên `dev`, sau đó tạo Pull Request từ `dev` vào `main`.
- Mỗi công việc có một Issue; ghi số Issue (ví dụ `#1`) trong nội dung commit.

## Chạy hệ thống (Phụ lục D)

Cần .NET SDK 9. Cách nhanh nhất: **bấm đúp `CHAY_QUAN_MIN.bat`** ở `D:\bình` (hoặc `chay.bat` trong thư mục này). Tệp kiểm tra .NET SDK, tắt bản QuanMin.Api hoặc chương trình đang chiếm cổng 5080, khởi động máy chủ và tự mở trình duyệt khi máy chủ sẵn sàng. Giữ nguyên cửa sổ đen trong lúc dùng; không mở trực tiếp `wwwroot/index.html`.

Hoặc chạy tay:

```
cd QuanMin.Api
dotnet run
```

Nếu `dotnet run` báo `address already in use`: cổng 5080 đang có một bản QuanMin.Api khác chạy sẵn. Mở thẳng http://localhost:5080, hoặc dùng `chay.bat` để khởi động lại.

- Giao diện: http://localhost:5080
- Kiểm tra máy chủ: GET http://localhost:5080/api/health

Khi khởi động, máy chủ nạp **dữ liệu trình diễn** (bàn 1, 9 đã cất hóa đơn; bàn 4 đang gọi món; 3 hóa đơn trong ngày; Sinh tố bơ tạm ngừng bán) để chụp màn hình cho mục 3.2.
Muốn nạp lại: `POST /api/test/seed-demo`. Muốn về dữ liệu sạch như lúc chạy kiểm thử: `POST /api/test/reset`.

| Tài khoản | Mật khẩu | Vai trò |
|---|---|---|
| quanly | Admin@123 | Quản lý |
| nhanvien1 | Nv@123 | Nhân viên |
| nhanvien2 | Nv@123 | Nhân viên |

## Chạy bộ kiểm thử Postman

1. Postman → Import hai file trong thư mục `postman/`, chọn environment **QuanMIN-Local**.
2. Chuột phải collection → Run → giữ nguyên thứ tự → Run. Request đầu tiên (SETUP_00) khởi tạo lại dữ liệu, nên chạy lại nhiều lần vẫn cho cùng kết quả.
3. Hoặc dùng dòng lệnh (cần Node.js):
   ```
   npm install -g newman
   newman run postman/QuanMIN_ORDER_API.postman_collection.json -e postman/QuanMIN-Local.postman_environment.json
   ```

Collection gồm 318 request: 280 ca kiểm thử (154 ca gốc + 48 ca ở thư mục "14 Ca kiểm thử bổ sung" + 78 ca ở thư mục "16 Quản trị và ca bổ sung đợt 2") và 38 request chuẩn bị (SETUP_00 – SETUP_37).
Kết quả mong đợi khớp Bảng 6.1 – 6.2 của báo cáo: **280 ca, 277 đạt, 3 không đạt (AUTH_07, ITEM_06, ORD_10); 1118/1124 kiểm tra đạt.**
Ba ca không đạt là lỗi BUG-API-001 / BUG-API-002 đã ghi trong báo cáo (mục 6.1.4). Kết quả lần chạy ngày 24/12/2026 lưu ở `postman/ket_qua_chay.json`; lần chạy 202 ca ngày 02/12/2026 lưu ở `postman/ket_qua_chay_20261202.json`.

## Chạy kiểm thử giao diện tự động (29 ca UI_01 – UI_29)

1. Bật máy chủ (`CHAY_QUAN_MIN.bat`).
2. Mở http://localhost:5080/test/ và bấm **▶ Chạy tất cả**.
3. Trang nạp giao diện thật vào khung bên phải rồi tự chạy lần lượt từng ca giống người dùng: gõ vào ô, bấm nút, đọc chữ trên màn hình và so với cột "Mong đợi" của sheet GiaoDien. Bên trái hiện ✔ hoặc ✘ cho từng bước, kèm nội dung thực tế thấy trên màn hình. Chọn tốc độ "Chậm" nếu muốn quan sát kỹ từng thao tác.
4. Chạy xong, kết quả được lưu ở `giaodien/ket_qua_giao_dien.json` (có thể bấm "Tải JSON"). Dữ liệu trình diễn được nạp lại khi bắt đầu và khi kết thúc.

Mã kiểm thử nằm ở `QuanMin.Api/wwwroot/test/ui_tests.js`. Có hai giới hạn: lệnh in được thay bằng bộ đếm, không mở hộp thoại in thật; bước "quét QR bằng app ngân hàng" (UI_10) được thay bằng việc đọc chuỗi VietQR, xác nhận có số tiền và nội dung, nên vẫn nên quét thử bằng điện thoại một lần. Lần chạy ngày 24/12/2026 trên Edge 159 và Chrome 159 đạt 29/29 ca, 80/80 bước.

## Kiểm thử lại sau khi sửa lỗi (mục 6.1.5)

Mặc định hệ thống chạy đúng như lần kiểm thử trong báo cáo (còn 2 lỗi). Để áp dụng bản sửa:

1. Mở `QuanMin.Api/appsettings.json`, đặt `"FixBug001": true`.
2. Khởi động lại API, chạy lại cả collection → mong đợi 280/280 ca đạt.

Bản sửa thêm middleware bắt `BadHttpRequestException`, trả `400` dạng JSON `{"error": "..."}`, không còn stack trace và không in lại header Authorization.

## Đối chiếu màn hình với báo cáo (mục 3.2)

| Hình | Màn hình | Cách mở |
|---|---|---|
| 3.1 | Đăng nhập | Mở http://localhost:5080 |
| 3.2 | Chọn bàn (sơ đồ bàn) | Mục "Bàn & Order" |
| 3.3 – 3.4 | Order của bàn (phần đã lưu và món mới chưa lưu), hộp thoại size / topping / ghi chú / số lượng | Bấm Bàn 4, bấm một món |
| 3.5 | Order đã cất, món bị khóa | Bấm Bàn 1 |
| 3.6 | Phiếu tạm tính | Nút "Tạm tính" ở chân phiếu order |
| 3.7 – 3.8 | Thanh toán tiền mặt / chuyển khoản VietQR | Nút "Tính tiền" |
| 3.9 – 3.10 | Tra cứu hóa đơn, chi tiết hóa đơn | Mục "Hóa đơn", bấm một dòng |
| 3.11 | Doanh thu, biểu đồ theo giờ / 7 ngày, món bán chạy | Mục "Doanh thu" (Quản lý) |
| 3.12 | Thực đơn và topping | "Quản lý › Thực đơn / Topping" |
| 3.13 | Tài khoản và phân quyền | "Quản lý › Tài khoản & phân quyền" |
| 3.14 | Nhật ký hủy/sửa | "Quản lý › Nhật ký hủy/sửa" |

Giao diện dùng bố cục của bản `quan-min-order.html` (Bàn & Order, Hóa đơn, Doanh thu, Quản lý), mọi dữ liệu đi qua API. Món mới nằm ở phiếu "chưa lưu" trên máy cho tới khi bấm "Cất hóa đơn" hoặc "Tính tiền". Màn Quản lý còn có tab Bàn và Cửa hàng & ngân hàng (đổi tài khoản nhận chuyển khoản).

## Ghi chú

- Nhân viên chưa được cấp quyền mà muốn sửa/hủy món đã khóa: giao diện hiện hộp "Món đã khóa, cần tài khoản Quản lý". Quản lý nhập tài khoản ngay trên máy đó, thao tác được thực hiện bằng phiên của Quản lý và ghi vào nhật ký.
- Mã QR theo chuẩn VietQR (NAPAS): số tiền = tổng hóa đơn, nội dung "Thanh toan min". Ảnh QR lấy từ img.vietqr.io; khi không có mạng sẽ tự sinh QR từ chuỗi `qrData`. Số tài khoản trong `appsettings.json` là số giả lập.
- Đúng như giới hạn ở mục 3.6: dữ liệu mất khi khởi động lại máy chủ, mật khẩu lưu dạng rõ, chuyển bàn / gộp bàn và xóa dữ liệu bán hàng chưa ghi nhật ký (mục 6.1.3).
