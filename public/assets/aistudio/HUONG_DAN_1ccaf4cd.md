# Cài đặt app Chi tiêu gia đình (Bản 2.0)

Giao diện Google đang ở **tiếng Anh**, nên hướng dẫn này ghi tên nút **đúng như bạn thấy trên màn hình** (in đậm), kèm nghĩa tiếng Việt trong ngoặc.

Bộ gồm 6 file (bản 2.0): `Code.gs` (máy chủ), `appsscript.json` (không bắt buộc), `index.html`, `config.js`, `icon.png` (giao diện), và hướng dẫn này. Cài một lần, khoảng 15 phút.

---

## ĐÃ CÀI BẢN CŨ? Nâng cấp lên 2.3 (làm trước, 5 phút)

**Đang dùng 2.0 (đã chạy `nangCap` trước đây):** chỉ cần làm bước 1, 4, 5 dưới đây (dán `Code.gs` mới, Deploy New version, tải `index.html` mới); **không** cần chạy lại `nangCap`. Bản 2.1 bỏ tab Soát, đối soát từng tài khoản ngay trên đầu tab Ghi. Bản 2.3: bỏ khóa; Chốt số dư là bảng các điểm chốt theo ngày (xem Cách dùng nhanh); Sổ dạng bảng; thanh kéo chia màn hình. Dữ liệu và số dư ban đầu cũ được giữ, mỗi lần đối soát cũ thành các điểm chốt. Bản 2.2: số hiển thị dạng 7,036.581 (dấu phẩy ngăn nghìn, dấu chấm thập phân, tới đồng), chọn **ngày** cho số dư ban đầu, ẩn khoản chuyển đã hủy, thêm tiêu đề, tên nhóm trước tên tài khoản, và app tự tạo mẫu khi các tab trống (có dữ liệu rồi thì chỉ đọc).

Bản 2.0 đổi cách tổ chức: **tên tài khoản, nhóm Chi, nhóm Thu dùng chung cho cả nhà; số dư vẫn riêng theo người ghi** (VCB của bạn và VCB của người kia là hai số dư khác nhau, mỗi giao dịch ghi tên người nhập). Dữ liệu cũ được giữ nguyên.

1. Mở **Extensions › Apps Script**. Mở `Code.gs`, **xóa hết** rồi dán toàn bộ `Code.gs` mới, bấm **Save** (💾). Nếu có sửa tên 2 người hoặc tỷ giá ở đầu file (`NGUOI_DUNG_BAN_DAU`, `TY_GIA_USD_BAN_DAU`), sửa lại như cũ. Việc này không ảnh hưởng dữ liệu đã có.
2. Ở thanh công cụ, ô chọn hàm (cạnh **Debug**) chọn **`nangCap`** › bấm **Run** (Chạy). Chờ **Execution completed**. Hàm chỉ chạy **một lần** (chạy lại cũng an toàn).
3. Mở **Execution log** (Nhật ký thực thi) để xem kết quả: những tài khoản trùng tên của 2 người (ví dụ cả hai đều có "VND") được gộp thành một; tài khoản khác tên vẫn để riêng (đổi tên cho trùng thì chúng vẫn là 2 tài khoản, bạn có thể ẩn bớt). Nhóm Chi/Thu con mặc định chưa dùng và nhóm tài khoản mặc định còn trống được dọn cho gọn.
4. **Deploy › Manage deployments** › bút chì ✎ › **Version: New version** › **Deploy**.
5. Tải `index.html` mới lên GitHub thay file cũ (giữ nguyên `config.js` và `icon.png`). Mở lại app trên iPhone, nếu còn thấy giao diện cũ thì kéo làm mới hoặc đóng hẳn app rồi mở lại.

Cài mới hoàn toàn thì bỏ qua phần này và làm Bước 1 trở đi. Tài khoản ban đầu chỉ có **Tiền mặt (VND, USD)** và **Ngân hàng, ví (VCB, ACB)**; nhóm Chi 6 mục, nhóm Thu 5 mục; thêm bớt trong tab TK.

---

## Bước 1. Tạo file dữ liệu và dán mã máy chủ

1. Vào Google Drive, bấm **New › Google Sheets** (Mới › Google Trang tính). Đặt tên file là "Chi tiêu gia đình".
2. Trong file Sheets, bấm menu **Extensions › Apps Script**. Một tab mới mở ra với dự án "Untitled project".
3. Trong trình soạn thảo, chọn hết mã mẫu (Ctrl+A), xóa, rồi dán toàn bộ nội dung `Code.gs`.
4. Ở đầu file, sửa dòng `NGUOI_DUNG_BAN_DAU` thành tên 2 người, ví dụ `['Tùng', 'Hà']`. Sửa `TY_GIA_USD_BAN_DAU` nếu cần.
5. Bấm biểu tượng **Save project** (đĩa mềm) hoặc Ctrl+S.
6. (Tùy chọn) Bấm vào chữ "Untitled project" ở góc trên trái, đổi tên thành "Chi tiêu gia đình".

> Không cần dán `appsscript.json`. Mã đã tự dùng múi giờ Việt Nam. Nếu vẫn muốn: bấm **Project Settings** (bánh răng ⚙ ở thanh trái) › tick **Show "appsscript.json" manifest file in editor**, rồi quay lại **Editor** (biểu tượng `<>`) và dán nội dung vào file `appsscript.json` vừa hiện ra.

---

## Bước 2. Chạy `setup` và lấy mã bí mật

1. Ở thanh công cụ trên cùng của trình soạn thảo có một ô thả xuống bên phải nút **Debug** (lúc đầu ghi tên một hàm, ví dụ `doPost`). Bấm vào ô đó và chọn **`setup`**.
2. Bấm nút **▷ Run** (bên trái nút Debug).
3. Lần đầu, Google hiện cửa sổ xin quyền. Làm theo thứ tự:
   - **Review permissions** (Xem lại quyền)
   - Chọn tài khoản Google của bạn
   - Nếu có cảnh báo "Google hasn't verified this app": bấm **Advanced** (Nâng cao) › **Go to … (unsafe)** (Đi tới … không an toàn). Cảnh báo này bình thường vì script do chính bạn viết.
   - Bấm **Allow** (Cho phép), hoặc **Continue**. Nếu có ô **Select all**, hãy tick trước.
4. Chờ chạy xong, bấm **Execution log** (cạnh ô chọn hàm) để mở nhật ký.
5. Trong nhật ký có 2 dòng dạng `MÃ BÍ MẬT của "Tùng": …` và `MÃ BÍ MẬT của "Hà": …`. **Chép riêng từng mã ra nơi an toàn** (ví dụ ghi chú trên điện thoại). Mã chỉ hiện một lần, vì script chỉ lưu bản băm.

Không thấy dòng MÃ BÍ MẬT: bạn đang xem nhầm lần chạy khác. Bấm **Executions** (thanh trái) và chọn lần chạy `setup`.

Mất mã: chọn hàm `taoLaiMaNguoi1` hoặc `taoLaiMaNguoi2` rồi bấm **Run**; mã mới hiện trong nhật ký, mã cũ vô hiệu.

**Kiểm tra:** mở lại file Sheets, phải thấy 8 tab ở dưới cùng: NguoiDung, DanhMuc, TaiKhoan, TyGia, SoGiaoDich, ChuyenNoiBo, DoiSoat, DoiSoat_ChiTiet. **Không sửa tay các tab này**; mọi thao tác nên làm trong app.

---

## Bước 3. Deploy thành Web App

1. Bấm nút xanh **Deploy** (Triển khai, góc trên bên phải) › **New deployment** (Bản triển khai mới).
2. Bấm bánh răng ⚙ cạnh **Select type** (Chọn loại) › chọn **Web app** (Ứng dụng web).
3. Điền:
   - **Description:** gõ tên bất kỳ, ví dụ "v1"
   - **Execute as** (Thực thi dưới tên): **Me** (Tôi)
   - **Who has access** (Ai có quyền truy cập): **Anyone** (Bất kỳ ai)
4. Bấm **Deploy**. Nếu Google xin quyền lần nữa, cho phép như ở Bước 2.
5. Bấm **Copy** để chép **Web app URL**. URL kết thúc bằng `/exec`. Giữ URL này cho Bước 4.

Mỗi lần sau này sửa `Code.gs`, phải làm: **Deploy › Manage deployments** (Quản lý bản triển khai) › bấm biểu tượng bút chì ✎ › ở ô **Version** chọn **New version** › **Deploy**. Nếu bỏ qua, bản đang chạy vẫn là bản cũ.

---

## Bước 4. Đưa giao diện lên GitHub Pages

1. Mở `config.js`, dán URL `/exec` vào giữa hai dấu nháy:
   `api: "https://script.google.com/macros/s/…/exec"`
2. Tải 3 file `index.html`, `config.js`, `icon.png` lên một repo GitHub (tạo repo mới, hoặc dùng một thư mục con trong repo app lịch của bạn).
3. Vào repo, bấm **Settings › Pages**. Ở **Branch** chọn `main` và thư mục `/ (root)`, bấm **Save**. Chờ 1–2 phút.
4. Link riêng của mỗi người có dạng:

   `https://TEN-GITHUB.github.io/TEN-REPO/index.html#k=MÃ_BÍ_MẬT`

   (thay `MÃ_BÍ_MẬT` bằng mã của người đó ở Bước 2; nếu để file trong thư mục con thì thêm tên thư mục vào đường dẫn).

Mỗi người chỉ dùng link của mình. **Không gửi link cho người khác**: ai có link là vào được sổ của người đó. Repo công khai cũng không sao, vì mã bí mật chỉ nằm trong link, không nằm trong repo.

---

## Bước 5. Thêm vào màn hình chính iPhone

1. Mở **link riêng đầy đủ (có `#k=…`)** bằng Safari.
2. Bấm nút Chia sẻ › **Thêm vào Màn hình chính** (Add to Home Screen).
3. Mở app từ biểu tượng mới. Nếu app báo "Cần link riêng", hãy mở lại link đầy đủ bằng Safari và thêm lại.

Mã được giữ trong link để việc thêm vào Màn hình chính luôn hoạt động (iPhone tách bộ nhớ giữa Safari và app trên màn hình chính). Nghi lộ link thì vào **TK › Khác › Đổi mã**.

---

## Cách dùng nhanh

- **Ghi (chỉ một tab, chia đôi màn hình):** phía trên là bảng **Chốt số dư**, phía dưới là **Sổ** thu chi. Giữa hai phần có **thanh kéo** (vạch xám), kéo lên xuống để chia lại màn hình, app nhớ lần sau.
- **Sổ là bảng** 4 cột: **Ngày | Từ | Đến | Số tiền**. Chi: tài khoản → nhóm chi. Thu: nhóm thu → tài khoản. Chuyển: tài khoản → tài khoản (hoặc → người kia). Bấm **−**, **+** hoặc **⇄** thì chèn một dòng trống ở đầu bảng với đúng các cột đó (ngày là hôm nay), gõ số tiền rồi bấm ✓ (hoặc ✕ để bỏ). Chạm một dòng để **sửa tại chỗ**; trong đó có nút Hủy giao dịch.
- **Chốt số dư** (thay cho Đối soát): mỗi dòng là một lần chốt **(ngày, tài khoản, số dư thực tế)**, gõ sửa thẳng vào các cột; xóa bằng ✕ (có Hoàn tác). Muốn chốt thêm thì bấm **+ Chốt**, chọn ngày và tài khoản bất kỳ.
  - Lần chốt đầu tiên của tài khoản là số dư ban đầu (cột Lệch ghi "đầu").
  - Từ lần thứ hai, **Lệch = số dư chốt − (số dư lần chốt trước + thu chi nằm giữa hai lần)**. Ví dụ cuối hôm qua 100, cuối hôm nay chốt 80, chưa ghi chi nào: Lệch −20, dòng tô vàng và hiện ở đầu cho tới khi bạn xử lý.
  - Nút **Gán** trên dòng lệch mở sẵn một khoản Chi (hoặc Thu) đúng số lệch, bạn chọn nhóm rồi ✓ là hết lệch. App **không tự gán**.
  - Tài khoản có thu chi mới sau lần chốt cuối thì hiện một dòng gợi ý: ô số dư mờ là số theo sổ, bấm ✓ để chốt đúng số đó, hoặc gõ số thực tế rồi ✓.
  - Tài khoản chưa chốt lần nào hiện dòng "Số dư đầu": gõ số dư, chọn ngày nếu cần (mỗi tài khoản, mỗi người một ngày riêng được), bấm ✓.
  - **Không còn khóa.** Ghi thêm hoặc sửa thu chi vào ngày trước một lần chốt thì Lệch của lần chốt đó tự cập nhật.
  - Chốt trong ngày hôm nay chỉ tính các khoản ghi trước lúc chốt (ghi thêm sau đó là phát sinh mới); chốt cho ngày đã qua tính hết ngày đó.
- **Hà chuyển cho bạn:** Hà ghi **⇄ → tên bạn** trên máy của Hà; bạn thấy dòng "Hà gửi …" ở đầu bảng Chốt số dư, chọn tài khoản rồi bấm **Nhận**. Nếu Hà không dùng app, bạn tự ghi một khoản **Thu**. Khoản chuyển bị hủy không hiện trong Sổ.
- **TK:** 4 mục **Tài khoản / Chi / Thu / Khác**. Mỗi dòng: chạm tên để sửa; **⠿** kéo thả để sắp xếp (dòng con kéo sang được nhóm khác); **→** thụt vào làm dòng con của dòng ngay trên; **←** đưa ra thành nhóm chính; **＋** thêm dòng con; **✕** xóa (nếu chưa dùng), hoặc **Ẩn** (nếu đã có giao dịch). Nhãn màu của nhóm tài khoản (Tiền, Tiết kiệm, Đầu tư, Nợ) bấm để đổi loại; nhãn VND/USD đổi được khi chưa có giao dịch. Ở Chi/Thu, chạm chấm màu để đổi màu.
- **Màu:** tài khoản tô theo loại (xanh lơ Tiền, xanh dương Tiết kiệm, tím Đầu tư, đỏ Nợ); nhóm Chi/Thu mỗi nhóm một màu.
- **BC:** tài sản ròng, số dư từng tài khoản tách theo tên người, thống kê Chi/Thu theo tháng.
- Mất mạng vẫn ghi được; giao dịch chờ gửi có nhãn "chờ gửi" và tự gửi khi có mạng. Trên laptop, app giữ khung dọc như điện thoại.

## Quy tắc cần nhớ

- Tài khoản đã có giao dịch chỉ **Ẩn**, và chỉ ẩn được khi số dư của **cả hai người** bằng 0. Đổi tên thì mọi giao dịch cũ tự hiện tên mới. Sau khi đổi tên một tài khoản dùng chung, cả hai người đều thấy tên mới.
- Tài khoản/nhóm đã có giao dịch không đổi tiền tệ, không nâng thành nhóm chính, và không đổi giữa Tài sản và Nợ được.
- Số dư chốt không được ở tương lai. Tài khoản nợ (thẻ tín dụng, vay): nhập số nợ là số dương.
- Tài khoản nợ (thẻ tín dụng, vay): nhập số nợ là số dương.
- Chuyển cho người kia chỉ dùng tài khoản VND; tiền trừ ngay khi gửi, cộng cho người nhận khi họ bấm Nhận.

## Gặp lỗi thường gặp

| Hiện tượng | Cách xử lý |
| --- | --- |
| App báo "Cần link riêng" | Mở link đầy đủ có `#k=…`. Link phải khớp mã đang dùng (đổi mã thì link cũ hết hiệu lực). |
| App báo "Chưa cấu hình địa chỉ máy chủ" | Chưa dán URL `/exec` vào `config.js`, hoặc chưa tải bản `config.js` mới lên GitHub. |
| App báo "Không kết nối được" | Kiểm tra Bước 3: **Execute as: Me**, **Who has access: Anyone**. Sửa Code.gs mà chưa chọn **New version** cũng gây lỗi. |
| Báo "Thiếu tab …" | Chưa chạy `setup`, hoặc đã xóa mất tab. Chạy lại `setup` (không làm mất dữ liệu cũ). |
| Sửa Code.gs mà không thấy đổi | Chưa deploy **New version** (xem cuối Bước 3). |

## Sao lưu

Định kỳ dùng **File › Make a copy** (Tệp › Tạo bản sao) trên file Sheets. **Version history** của Google Sheets là lưới an toàn nếu có ai sửa nhầm.
