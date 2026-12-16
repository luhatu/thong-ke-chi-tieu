/**
 * CHI TIÊU GIA ĐÌNH — Backend Google Apps Script (Bản 1 + Bản 2)
 *
 * - Dữ liệu nằm trong 8 tab của file Google Sheets này.
 * - Mỗi người dùng một link riêng chứa mã bí mật; script chỉ lưu mã băm (SHA-256).
 * - Mọi lệnh ghi đi qua LockService. Mọi tham chiếu dùng ID, không dùng tên.
 * - Không xóa dòng giao dịch: hủy = đổi trang_thai (xóa mềm).
 *
 * Cách cài: xem HUONG_DAN.md
 */

// ====== CẤU HÌNH (sửa trước khi chạy setup) ======
var NGUOI_DUNG_BAN_DAU = ['Người 1', 'Người 2'];   // tên hiển thị của 2 người
var TY_GIA_USD_BAN_DAU = 25.5;                     // kVND / 1 USD (25,5 = 25.500đ); đổi trong app sau
var MUI_GIO = 'Asia/Ho_Chi_Minh';
var PHIEN_BAN = '2.3';

// ====== KHAI BÁO TAB ======
var NUM_COLS = {
  thu_tu: 1, an: 1, he_thong: 1, la_dieu_chinh: 1,
  kvnd_moi_don_vi: 1, so_tien_kvnd: 1, so_tien_nguyen_te: 1, so_tien_den: 1,
  mau: 1, so_du_ky_vong: 1, so_du_thuc_te: 1, so_nguyen_te: 1, ty_gia: 1, chenh_lech: 1, tong_chenh_lech: 1
};

var SHEETS = {
  NguoiDung: ['id', 'ten', 'ma_bi_mat_bam', 'trang_thai'],
  DanhMuc: ['id', 'loai', 'parent_id', 'ten', 'thu_tu', 'an', 'he_thong', 'mau'],
  TaiKhoan: ['id', 'parent_id', 'nguoi_id', 'phia', 'ten', 'tien_te', 'chenh_lech_mac_dinh', 'trang_thai', 'thu_tu'],
  TyGia: ['ngay', 'tien_te', 'kvnd_moi_don_vi'],
  SoGiaoDich: ['id', 'ngay', 'nguoi_id', 'loai', 'tai_khoan_id', 'tai_khoan_den_id', 'danh_muc_id',
    'so_tien_kvnd', 'so_tien_nguyen_te', 'so_tien_den', 'ghi_chu', 'chuyen_id', 'doi_soat_id',
    'la_dieu_chinh', 'trang_thai', 'tao_luc', 'tao_boi'],
  ChuyenNoiBo: ['id', 'ngay', 'tu_nguoi_id', 'tu_tai_khoan_id', 'den_nguoi_id', 'den_tai_khoan_id',
    'so_tien_kvnd', 'trang_thai', 'ly_do', 'ghi_chu', 'cap_nhat_luc'],
  DoiSoat: ['id', 'nguoi_id', 'ngay_chot', 'chot_luc', 'tong_chenh_lech', 'trang_thai'],
  DoiSoat_ChiTiet: ['doi_soat_id', 'tai_khoan_id', 'so_du_ky_vong', 'so_du_thuc_te', 'so_nguyen_te', 'ty_gia', 'chenh_lech']
};

// ====== LỖI ======
function Loi_(ma, thongBao) {
  var e = new Error(thongBao);
  e.ma = ma;
  return e;
}
function loiHopLe_(m) { return Loi_('valid', m); }

// ====== TIỆN ÍCH SỐ / NGÀY ======
function r1_(x) { return Math.round(x * 1000) / 1000; }   // kVND, chính xác tới đồng
function r2_(x) { return Math.round(x * 100) / 100; }
function bang_(a, b) { return Math.abs(a - b) < 0.0051; }
function bayGio_() { return new Date().toISOString(); }
function homNay_() { return Utilities.formatDate(new Date(), MUI_GIO, 'yyyy-MM-dd'); }
function congNgay_(ymd, n) {
  var p = ymd.split('-');
  var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + n));
  return d.toISOString().slice(0, 10);
}
function ngayHopLe_(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  var p = s.split('-');
  var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
  return d.toISOString().slice(0, 10) === s;
}
function kiemTraNgay_(s) {
  if (!ngayHopLe_(s)) throw loiHopLe_('Ngày không hợp lệ.');
  if (s > congNgay_(homNay_(), 1)) throw loiHopLe_('Không ghi giao dịch ở tương lai.');
  if (s < '2000-01-01') throw loiHopLe_('Ngày không hợp lệ.');
  return s;
}
function so_(v, ten) {
  var n = typeof v === 'string' ? Number(v.replace(',', '.')) : v;
  if (typeof n !== 'number' || !isFinite(n)) throw loiHopLe_('Số tiền ' + (ten || '') + ' không hợp lệ.');
  if (Math.abs(n) > 1e9) throw loiHopLe_('Số tiền quá lớn.');
  return n;
}
function chuoi_(v, max) {
  var s = (v === undefined || v === null) ? '' : String(v).trim();
  if (s.length > max) s = s.slice(0, max);
  return s;
}
function idHopLe_(id) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9_\-]{4,60}$/.test(id)) throw loiHopLe_('Mã định danh không hợp lệ.');
  return id;
}

// ====== BẢNG DỮ LIỆU (đọc/ghi qua bộ nhớ đệm của mỗi yêu cầu) ======
var DB_ = {};
var SS_ = null;

function ss_() {
  if (SS_) return SS_;
  var id = PropertiesService.getScriptProperties().getProperty('SS_ID');
  SS_ = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
  if (!SS_) throw Loi_('server', 'Chưa chạy setup().');
  return SS_;
}

function chuanHoaO_(cot, v) {
  if (NUM_COLS[cot]) {
    if (v === '' || v === null || v === undefined) return null;
    var n = Number(v);
    return isFinite(n) ? n : null;
  }
  if (v instanceof Date) {
    if (/^ngay/.test(cot)) return Utilities.formatDate(v, MUI_GIO, 'yyyy-MM-dd');
    return v.toISOString();
  }
  return (v === null || v === undefined) ? '' : String(v);
}

function dongThanhDoiTuong_(ten, mang, soDong) {
  var cols = SHEETS[ten], o = { _r: soDong };
  for (var i = 0; i < cols.length; i++) o[cols[i]] = chuanHoaO_(cols[i], mang[i]);
  return o;
}
function doiTuongThanhDong_(ten, o) {
  var cols = SHEETS[ten], a = [];
  for (var i = 0; i < cols.length; i++) {
    var v = o[cols[i]];
    a.push((v === undefined || v === null) ? '' : v);
  }
  return a;
}

function bang_t_(ten) {
  if (!DB_[ten]) {
    var sh = ss_().getSheetByName(ten);
    if (!sh) throw Loi_('server', 'Thiếu tab ' + ten + '. Hãy chạy setup().');
    var cols = SHEETS[ten];
    var last = sh.getLastRow();
    var rows = [];
    if (last > 1) {
      var vals = sh.getRange(2, 1, last - 1, cols.length).getValues();
      for (var i = 0; i < vals.length; i++) {
        if (String(vals[i][0]) === '' && String(vals[i][1]) === '') continue; // dòng trống
        rows.push(dongThanhDoiTuong_(ten, vals[i], i + 2));
      }
    }
    DB_[ten] = { sh: sh, rows: rows };
  }
  return DB_[ten];
}
function dong_(ten) { return bang_t_(ten).rows; }

function themDong_(ten, doiTuong) {
  var t = bang_t_(ten);
  var n = t.sh.getLastRow() + 1;
  t.sh.getRange(n, 1, 1, SHEETS[ten].length).setValues([doiTuongThanhDong_(ten, doiTuong)]);
  doiTuong._r = n;
  t.rows.push(doiTuong);
  return doiTuong;
}
function suaDong_(ten, dong, vaTrang) {
  var t = bang_t_(ten);
  for (var k in vaTrang) if (vaTrang.hasOwnProperty(k)) dong[k] = vaTrang[k];
  t.sh.getRange(dong._r, 1, 1, SHEETS[ten].length).setValues([doiTuongThanhDong_(ten, dong)]);
  return dong;
}
function xoaDong_(ten, dong) {
  var t = bang_t_(ten);
  t.sh.deleteRow(dong._r);
  delete DB_[ten];
}
function congKhai_(dong) {
  var o = {};
  for (var k in dong) if (dong.hasOwnProperty(k) && k !== '_r' && k !== 'ma_bi_mat_bam') o[k] = dong[k];
  return o;
}
function tim_(ten, id) {
  var rows = dong_(ten);
  for (var i = 0; i < rows.length; i++) if (rows[i].id === id) return rows[i];
  return null;
}
function vaTrang_() { return {}; }
function datVaTrang_(vt, ten, dong) {
  if (!vt[ten]) vt[ten] = [];
  vt[ten].push(congKhai_(dong));
}

// ====== MÃ BÍ MẬT ======
function bam_(s) {
  var b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8);
  var h = '';
  for (var i = 0; i < b.length; i++) {
    var x = (b[i] < 0 ? b[i] + 256 : b[i]).toString(16);
    h += (x.length === 1 ? '0' : '') + x;
  }
  return h;
}
function taoMa_() {
  return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '').slice(0, 40);
}
function nguoiTuMa_(ma) {
  if (typeof ma !== 'string' || ma.length < 20 || ma.length > 100) return null;
  var h = bam_(ma), rows = dong_('NguoiDung');
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].ma_bi_mat_bam === h && rows[i].trang_thai === 'hoat_dong') return rows[i];
  }
  return null;
}

// ====== TÀI KHOẢN / DANH MỤC (dùng chung cho cả nhà; số dư tính riêng theo người ghi) ======
function taiKhoanCuaToi_(me, id) {
  var a = tim_('TaiKhoan', id);
  if (!a || !a.parent_id) throw loiHopLe_('Tài khoản không tồn tại.');
  if (a.trang_thai !== 'mo') throw loiHopLe_('Tài khoản "' + a.ten + '" đã ẩn.');
  return a;
}
function thuTu_(r) { return (r.thu_tu === null || r.thu_tu === undefined) ? 1e6 + r._r : r.thu_tu; }
function sapTheoThuTu_(arr) { return arr.slice().sort(function (a, b) { return thuTu_(a) - thuTu_(b); }); }
function thuTuCuoi_(anhEm) {
  var m = 0;
  anhEm.forEach(function (r) { if (!r.he_thong && r.thu_tu > m && r.thu_tu < 9000) m = r.thu_tu; });
  return m + 1;
}
// Đặt dòng d vào danh sách anh em, ngay sau sauId ('' = đầu, không truyền = cuối); đánh lại thứ tự 1..n
function datLaiThuTu_(ten, anhEm, d, sauId, vt) {
  var ds = sapTheoThuTu_(anhEm.filter(function (r) { return r.id !== d.id; }));
  var vtri = ds.length;
  if (sauId !== undefined && sauId !== null) {
    vtri = 0;
    if (sauId !== '') {
      var k = -1;
      ds.forEach(function (r, i) { if (r.id === sauId) k = i; });
      if (k < 0) throw loiHopLe_('Vị trí chèn không hợp lệ.');
      vtri = k + 1;
    }
  }
  ds.splice(vtri, 0, d);
  ds.forEach(function (r, i) {
    if (r === d || r.thu_tu !== i + 1) datVaTrang_(vt, ten, suaDong_(ten, r, { thu_tu: i + 1 }));
  });
}
function tkDaDung_(id) {
  return dong_('SoGiaoDich').some(function (t) { return t.tai_khoan_id === id || t.tai_khoan_den_id === id; }) ||
    dong_('DoiSoat_ChiTiet').some(function (c) { return c.tai_khoan_id === id; }) ||
    dong_('ChuyenNoiBo').some(function (c) { return c.tu_tai_khoan_id === id || c.den_tai_khoan_id === id; });
}
function dmDaDung_(id) {
  return dong_('SoGiaoDich').some(function (t) { return t.danh_muc_id === id; });
}
// Mọi tài khoản con đang mở, theo thứ tự nhóm chính rồi thứ tự trong nhóm
function taiKhoanMo_() {
  var all = dong_('TaiKhoan'), mains = sapTheoThuTu_(all.filter(function (a) { return !a.parent_id; })), out = [];
  mains.forEach(function (m) {
    out = out.concat(sapTheoThuTu_(all.filter(function (a) { return a.parent_id === m.id && a.trang_thai === 'mo'; })));
  });
  return out;
}
function taiKhoanMacDinhCua_(uid) {
  var open = taiKhoanMo_();
  for (var i = 0; i < open.length; i++) {
    if (open[i].phia === 'tai_san') return open[i];
  }
  return open.length ? open[0] : null;
}
function danhMucMacDinh_(loai) {
  var all = dong_('DanhMuc');
  var tops = sapTheoThuTu_(all.filter(function (d) { return d.loai === loai && !d.parent_id && !d.an && !d.he_thong; }));
  for (var i = 0; i < tops.length; i++) {
    var subs = sapTheoThuTu_(all.filter(function (d) { return d.loai === loai && d.parent_id === tops[i].id && !d.an && !d.he_thong; }));
    if (subs.length) return subs[0];
    return tops[i];
  }
  var any = sapTheoThuTu_(all.filter(function (d) { return d.loai === loai && !d.an && !d.he_thong; }));
  if (any.length) return any[0];
  var sys = all.filter(function (d) { return d.loai === loai; });
  return sys.length ? sys[0] : null;
}
function quyDoiVeTk_(_acc, kvnd) {
  return r1_(kvnd);
}
function tyGiaUsd_() {
  return 1;
}
function sangKvnd_(_acc, nguyenTe) {
  return r1_(nguyenTe);
}
function lamTronTheoTien_(_acc, n) {
  return r1_(n);
}
function danhMucHopLe_(id, loai, giuNeuGiongCu) {
  var d = tim_('DanhMuc', id);
  if (!d) throw loiHopLe_('Nhóm không tồn tại.');
  if (d.loai !== loai) throw loiHopLe_('Nhóm "' + d.ten + '" không phải nhóm ' + (loai === 'chi' ? 'Chi' : 'Thu') + '.');
  if (d.an && !giuNeuGiongCu) throw loiHopLe_('Nhóm "' + d.ten + '" đã ẩn.');
  return d;
}

// ====== SỐ DƯ KỲ VỌNG ======
function moDauCuaTk_(accId, uid) {
  var rows = dong_('SoGiaoDich');
  for (var i = 0; i < rows.length; i++) {
    var t = rows[i];
    if (t.loai === 'mo_dau' && t.tai_khoan_id === accId && t.nguoi_id === uid && t.trang_thai === 'ok') return t;
  }
  return null;
}
function tacDong_(t, accId) {
  var n = t.so_tien_nguyen_te || 0, r = 0;
  switch (t.loai) {
    case 'thu': case 'chuyen_den': case 'chuyen_hoan': case 'mo_dau':
      if (t.tai_khoan_id === accId) r += n; break;
    case 'chi': case 'chuyen_di':
      if (t.tai_khoan_id === accId) r -= n; break;
    case 'chuyen':
      if (t.tai_khoan_id === accId) r -= n;
      if (t.tai_khoan_den_id === accId) r += (t.so_tien_den !== null && t.so_tien_den !== '' && t.so_tien_den !== undefined ? t.so_tien_den : n);
      break;
  }
  return r;
}
// ====== CHỐT SỐ DƯ (điểm kiểm tra) ======
// Mỗi lần chốt = (tài khoản, ngày, số dư thực tế). Độ lệch của một điểm chốt so với điểm trước đó:
//   lệch = số dư chốt − (số dư điểm trước + thu chi nằm giữa hai điểm)
// Điểm chốt đầu tiên của tài khoản là số dư ban đầu (không có độ lệch). Không có khóa: ghi thêm thu chi vào ngày cũ
// thì độ lệch của điểm chốt liên quan tự đổi.
function ngayVN_(iso) { return Utilities.formatDate(new Date(iso), MUI_GIO, 'yyyy-MM-dd'); }
function diemChot_(accId, uid) {
  var dsMap = {}, out = [];
  dong_('DoiSoat').forEach(function (d) { if (d.nguoi_id === uid && d.trang_thai === 'da_chot') dsMap[d.id] = d; });
  dong_('DoiSoat_ChiTiet').forEach(function (c) {
    var d = dsMap[c.doi_soat_id];
    if (d && c.tai_khoan_id === accId) {
      out.push({ id: d.id, ngay: d.ngay_chot, chot_luc: d.chot_luc, nat: c.so_nguyen_te || 0, rate: c.ty_gia || 1, eod: d.ngay_chot < ngayVN_(d.chot_luc) });
    }
  });
  out.sort(function (a, b) { return a.ngay < b.ngay ? -1 : a.ngay > b.ngay ? 1 : (a.chot_luc < b.chot_luc ? -1 : a.chot_luc > b.chot_luc ? 1 : 0); });
  return out;
}
// Giao dịch t nằm trong phần "đến hết điểm chốt cp"?
// - ngày trước ngày chốt: có (kể cả ghi bổ sung sau này, nên độ lệch tự cập nhật)
// - đúng ngày chốt: nếu ngày chốt đã qua thì tính hết ngày đó (số dư cuối ngày); nếu chốt ngay trong hôm nay thì
//   chỉ tính giao dịch ghi trước lúc chốt, hoặc giao dịch được "gán" vào chính điểm chốt này (doi_soat_id)
function trongKhoang_(t, cp) {
  return t.ngay < cp.ngay || (t.ngay === cp.ngay && (cp.eod || t.doi_soat_id === cp.id || (t.tao_luc || '') <= cp.chot_luc));
}
function txCuaTk_(accId, uid) {
  return dong_('SoGiaoDich').filter(function (t) {
    return t.trang_thai === 'ok' && t.nguoi_id === uid && (t.tai_khoan_id === accId || t.tai_khoan_den_id === accId);
  });
}
function moDauCuaTk_(accId, uid) {
  var rows = dong_('SoGiaoDich');
  for (var i = 0; i < rows.length; i++) {
    var t = rows[i];
    if (t.loai === 'mo_dau' && t.tai_khoan_id === accId && t.nguoi_id === uid && t.trang_thai === 'ok') return t;
  }
  return null;
}
// Số dư hiện tại theo sổ: { co, nat (nguyên tệ, dấu theo tài sản), rate }
function soDuHienTai_(acc, uid, ngayGioiHan) {
  var cps = diemChot_(acc.id, uid);
  var txs = txCuaTk_(acc.id, uid), nat;
  if (ngayGioiHan) {
    var cpsBefore = cps.filter(function (c) { return c.ngay <= ngayGioiHan; });
    if (cpsBefore.length) {
      var cp = cpsBefore[cpsBefore.length - 1];
      nat = cp.nat;
      txs.forEach(function (t) {
        if (!trongKhoang_(t, cp) && t.ngay <= ngayGioiHan) nat += tacDong_(t, acc.id);
      });
      return { co: true, nat: lamTronTheoTien_(acc, nat), rate: 1 };
    }
    var mdAt = moDauCuaTk_(acc.id, uid);
    if (mdAt && mdAt.ngay <= ngayGioiHan) {
      nat = 0;
      txs.forEach(function (t) { if (t.ngay <= ngayGioiHan) nat += tacDong_(t, acc.id); });
      return { co: true, nat: lamTronTheoTien_(acc, nat), rate: 1 };
    }
    if (cps.length && txs.some(function (t) { return t.ngay <= ngayGioiHan; })) {
      var firstCp = cps[0];
      nat = firstCp.nat;
      txs.forEach(function (t) {
        if (t.ngay > ngayGioiHan && trongKhoang_(t, firstCp)) nat -= tacDong_(t, acc.id);
      });
      return { co: true, nat: lamTronTheoTien_(acc, nat), rate: 1 };
    }
    return { co: false, nat: null, rate: null };
  }
  var last = cps.length ? cps[cps.length - 1] : null;
  if (last) {
    txs = txs.filter(function (t) { return !trongKhoang_(t, last); });
    nat = last.nat;
  } else {
    var md = moDauCuaTk_(acc.id, uid);
    if (!md) return { co: false, nat: null, rate: null };
    nat = 0;
  }
  txs.forEach(function (t) { nat += tacDong_(t, acc.id); });
  return { co: true, nat: lamTronTheoTien_(acc, nat), rate: 1 };
}
function daNo_(acc) { return acc.phia === 'no'; }

// ====== API: ĐỌC ======
function csCongKhai_(d, c) {
  return { id: d.id, tai_khoan_id: c.tai_khoan_id, ngay: d.ngay_chot, chot_luc: d.chot_luc, so_nguyen_te: c.so_nguyen_te || 0, ty_gia: c.ty_gia || 1 };
}
function danhSachChot_(uid) {
  var dsMap = {}, out = [];
  dong_('DoiSoat').forEach(function (d) { if (d.nguoi_id === uid && d.trang_thai === 'da_chot') dsMap[d.id] = d; });
  dong_('DoiSoat_ChiTiet').forEach(function (c) { var d = dsMap[c.doi_soat_id]; if (d) out.push(csCongKhai_(d, c)); });
  return out;
}
function actBoot_(me) {
  var today = homNay_();
  var users = dong_('NguoiDung').map(function (u) { return { id: u.id, ten: u.ten, trang_thai: u.trang_thai }; });
  var cs = danhSachChot_(me.id);
  var gd = dong_('SoGiaoDich').map(congKhai_);
  return {
    me: { id: me.id, ten: me.ten },
    users: users,
    dm: dong_('DanhMuc').map(congKhai_),
    tk: dong_('TaiKhoan').map(congKhai_),
    tg: dong_('TyGia').map(congKhai_),
    dung: dungSet_(),
    gd: gd,
    cn: dong_('ChuyenNoiBo').map(congKhai_),
    cs: cs,
    today: today,
    ver: PHIEN_BAN
  };
}

function dungSet_() {
  var tk = {}, dm = {};
  dong_('SoGiaoDich').forEach(function (t) {
    if (t.tai_khoan_id) tk[t.tai_khoan_id] = 1;
    if (t.tai_khoan_den_id) tk[t.tai_khoan_den_id] = 1;
    if (t.danh_muc_id) dm[t.danh_muc_id] = 1;
  });
  dong_('DoiSoat_ChiTiet').forEach(function (c) { tk[c.tai_khoan_id] = 1; });
  dong_('ChuyenNoiBo').forEach(function (c) { if (c.tu_tai_khoan_id) tk[c.tu_tai_khoan_id] = 1; if (c.den_tai_khoan_id) tk[c.den_tai_khoan_id] = 1; });
  return { tk: Object.keys(tk), dm: Object.keys(dm) };
}

function tinhSoDuNhanh_(acc, cps, txs, md, ngayGioiHan) {
  var nat;
  if (ngayGioiHan) {
    var cpsBefore = cps.filter(function (c) { return c.ngay <= ngayGioiHan; });
    if (cpsBefore.length) {
      var cp = cpsBefore[cpsBefore.length - 1];
      nat = cp.nat;
      txs.forEach(function (t) {
        if (!trongKhoang_(t, cp) && t.ngay <= ngayGioiHan) nat += tacDong_(t, acc.id);
      });
      return { co: true, nat: lamTronTheoTien_(acc, nat), rate: 1 };
    }
    if (md && md.ngay <= ngayGioiHan) {
      nat = 0;
      txs.forEach(function (t) { if (t.ngay <= ngayGioiHan) nat += tacDong_(t, acc.id); });
      return { co: true, nat: lamTronTheoTien_(acc, nat), rate: 1 };
    }
    if (cps.length && txs.some(function (t) { return t.ngay <= ngayGioiHan; })) {
      var firstCp = cps[0];
      nat = firstCp.nat;
      txs.forEach(function (t) {
        if (t.ngay > ngayGioiHan && trongKhoang_(t, firstCp)) nat -= tacDong_(t, acc.id);
      });
      return { co: true, nat: lamTronTheoTien_(acc, nat), rate: 1 };
    }
    return { co: false, nat: null, rate: null };
  }
  var last = cps.length ? cps[cps.length - 1] : null;
  if (last) {
    txs = txs.filter(function (t) { return !trongKhoang_(t, last); });
    nat = last.nat;
  } else {
    if (!md) return { co: false, nat: null, rate: null };
    nat = 0;
  }
  txs.forEach(function (t) { nat += tacDong_(t, acc.id); });
  return { co: true, nat: lamTronTheoTien_(acc, nat), rate: 1 };
}

// Số dư hiện tại (hoặc tại một / nhiều mốc thời gian p.ngay / p.ngays) của từng (tài khoản × người ghi), dùng cho báo cáo tài sản
function actBcNet_(me, p) {
  var users = dong_('NguoiDung').filter(function (u) { return u.trang_thai === 'hoat_dong'; });
  var allAccs = dong_('TaiKhoan').filter(function (a) { return !!a.parent_id; });
  var mains = sapTheoThuTu_(dong_('TaiKhoan').filter(function (a) { return !a.parent_id; }));
  var orderedAccs = [];
  mains.forEach(function (m) {
    orderedAccs = orderedAccs.concat(sapTheoThuTu_(allAccs.filter(function (a) { return a.parent_id === m.id; })));
  });

  // Lập chỉ mục 1 lần cho toàn bộ điểm chốt & giao dịch để tính nhiều mốc tháng tức thì
  var dsMap = {};
  dong_('DoiSoat').forEach(function (d) {
    if (d.trang_thai === 'da_chot') dsMap[d.id] = d;
  });
  var cpsByKey = {};
  dong_('DoiSoat_ChiTiet').forEach(function (c) {
    var d = dsMap[c.doi_soat_id];
    if (!d) return;
    var k = d.nguoi_id + '|' + c.tai_khoan_id;
    if (!cpsByKey[k]) cpsByKey[k] = [];
    cpsByKey[k].push({
      id: d.id,
      ngay: d.ngay_chot,
      chot_luc: d.chot_luc,
      nat: c.so_nguyen_te || 0,
      rate: c.ty_gia || 1,
      eod: d.ngay_chot < ngayVN_(d.chot_luc)
    });
  });
  Object.keys(cpsByKey).forEach(function (k) {
    cpsByKey[k].sort(function (a, b) {
      return a.ngay < b.ngay ? -1 : a.ngay > b.ngay ? 1 : (a.chot_luc < b.chot_luc ? -1 : a.chot_luc > b.chot_luc ? 1 : 0);
    });
  });

  var txsByKey = {};
  var mdByKey = {};
  dong_('SoGiaoDich').forEach(function (t) {
    if (t.trang_thai !== 'ok') return;
    if (t.tai_khoan_id) {
      var k1 = t.nguoi_id + '|' + t.tai_khoan_id;
      if (!txsByKey[k1]) txsByKey[k1] = [];
      txsByKey[k1].push(t);
      if (t.loai === 'mo_dau' && !mdByKey[k1]) mdByKey[k1] = t;
    }
    if (t.tai_khoan_den_id && t.tai_khoan_den_id !== t.tai_khoan_id) {
      var k2 = t.nguoi_id + '|' + t.tai_khoan_den_id;
      if (!txsByKey[k2]) txsByKey[k2] = [];
      txsByKey[k2].push(t);
    }
  });

  function buildForDate(ngay) {
    var out = [];
    orderedAccs.forEach(function (a) {
      var rowsForAcc = [];
      var hasAnyBal = false;
      users.forEach(function (u) {
        var k = u.id + '|' + a.id;
        var s = tinhSoDuNhanh_(a, cpsByKey[k] || [], txsByKey[k] || [], mdByKey[k] || null, ngay);
        var kvnd = !s.co ? null : r1_(s.nat);
        if (s.co && Math.abs(s.nat || 0) > 0.0001) hasAnyBal = true;
        rowsForAcc.push({ id: a.id, nguoi_id: u.id, phia: a.phia, parent_id: a.parent_id, tien_te: a.tien_te, nat: !s.co ? null : s.nat, kvnd: kvnd });
      });
      if (a.trang_thai === 'mo' || (ngay && hasAnyBal)) {
        out = out.concat(rowsForAcc);
      }
    });
    var snap = { tai_khoan: out, ty_gia_usd: 1 };
    if (ngay) snap.ngay = ngay;
    return snap;
  }

  if (p && Array.isArray(p.ngays) && p.ngays.length) {
    var seenDates = {};
    var snapshots = {};
    var count = 0;
    for (var i = 0; i < p.ngays.length && count < 24; i++) {
      var dStr = String(p.ngays[i] || '');
      if (!dStr || !ngayHopLe_(dStr) || seenDates[dStr]) continue;
      seenDates[dStr] = 1;
      snapshots[dStr] = buildForDate(dStr);
      count++;
    }
    return { snapshots: snapshots, ty_gia_usd: 1 };
  }

  var ngay = (p && p.ngay && ngayHopLe_(p.ngay)) ? p.ngay : '';
  return buildForDate(ngay);
}

// ====== API: GIAO DỊCH ======
// Dựng một giao dịch chi/thu/chuyển từ dữ liệu đầu vào (dùng cho cả thêm và sửa)
function dungGiaoDich_(me, inp, cu) {
  var loai = cu ? cu.loai : inp.loai;
  if (['chi', 'thu', 'chuyen', 'chuyen_di', 'chuyen_den'].indexOf(loai) < 0) throw loiHopLe_('Loại giao dịch không hợp lệ.');
  var ngay = kiemTraNgay_(inp.ngay);
  var acc = taiKhoanCuaToi_(me, inp.tai_khoan_id);
  var n = so_(inp.so_tien, '');
  if (!(n > 0)) throw loiHopLe_('Số tiền phải lớn hơn 0.');
  n = lamTronTheoTien_(acc, n);
  if (!(n > 0)) throw loiHopLe_('Số tiền quá nhỏ.');
  var o = {
    ngay: ngay, nguoi_id: me.id, loai: loai, tai_khoan_id: acc.id, tai_khoan_den_id: '', danh_muc_id: '',
    so_tien_nguyen_te: n, so_tien_kvnd: sangKvnd_(acc, n), so_tien_den: null,
    ghi_chu: chuoi_(inp.ghi_chu, 200)
  };
  if (loai === 'chuyen') {
    if (!inp.tai_khoan_den_id) throw loiHopLe_('Chọn tài khoản nhận.');
    if (inp.tai_khoan_den_id === acc.id) throw loiHopLe_('Tài khoản đi và đến phải khác nhau.');
    var den = taiKhoanCuaToi_(me, inp.tai_khoan_den_id);
    o.tai_khoan_den_id = den.id;
    o.so_tien_den = n;
  } else if (loai === 'chi' || loai === 'thu') {
    var giuCu = !!cu && cu.danh_muc_id === inp.danh_muc_id;
    danhMucHopLe_(inp.danh_muc_id, loai, giuCu);
    o.danh_muc_id = inp.danh_muc_id;
  }
  return o;
}

function partnerCuaCn_(cn, uid) {
  return cn.tu_nguoi_id === uid ? cn.den_nguoi_id : cn.tu_nguoi_id;
}
function cacTxBenKia_(cnId, otherId) {
  return dong_('SoGiaoDich').filter(function (x) {
    return x.chuyen_id === cnId && x.nguoi_id === otherId && x.trang_thai === 'ok';
  });
}
function benKiaCoTxOk_(cnId, otherId) {
  return cacTxBenKia_(cnId, otherId).length > 0;
}

function dongBoCnKhiSuaTx_(me, t, o, vt, doiTacId) {
  var now = bayGio_();
  var cn = t.chuyen_id ? tim_('ChuyenNoiBo', t.chuyen_id) : null;
  var changedShared = (o.ngay !== t.ngay) || !bang_(o.so_tien_kvnd, t.so_tien_kvnd) || (o.ghi_chu !== t.ghi_chu);
  if (cn) {
    var isTc = (cn.ly_do || '').indexOf('thu_chi|') === 0 || cn.id.indexOf('tc_') === 0;
    var otherId = partnerCuaCn_(cn, me.id);
    var partnerTxs = cacTxBenKia_(cn.id, otherId);

    if (isTc && doiTacId === '') {
      // Bỏ liên kết người kia: hủy luôn giao dịch tự động bên kia (nếu có) và báo Đã hiểu
      partnerTxs.forEach(function (ptTx) {
        datVaTrang_(vt, 'SoGiaoDich', suaDong_('SoGiaoDich', ptTx, { trang_thai: 'huy' }));
      });
      suaDong_('ChuyenNoiBo', cn, {
        trang_thai: partnerTxs.length ? 'cho_doi_chieu' : 'da_huy',
        ly_do: partnerTxs.length ? ('info_del|by:' + me.id + '|to:' + otherId + '|cu:' + t.so_tien_kvnd + '|acc:' + partnerTxs[0].tai_khoan_id + '|tx:' + partnerTxs[0].id) : 'Đã bỏ liên kết',
        cap_nhat_luc: now
      });
      datVaTrang_(vt, 'ChuyenNoiBo', cn);
      return '';
    }

    var oldAmt = cn.so_tien_kvnd;
    var patchCn = { ngay: o.ngay, so_tien_kvnd: o.so_tien_kvnd, ghi_chu: o.ghi_chu, cap_nhat_luc: now };
    if (t.loai === 'chuyen_di' || t.loai === 'chi') patchCn.tu_tai_khoan_id = o.tai_khoan_id;
    else if (t.loai === 'chuyen_den' || t.loai === 'thu') patchCn.den_tai_khoan_id = o.tai_khoan_id;

    if (partnerTxs.length) {
      if (changedShared) {
        partnerTxs.forEach(function (ptTx) {
          var ptAcc = tim_('TaiKhoan', ptTx.tai_khoan_id);
          datVaTrang_(vt, 'SoGiaoDich', suaDong_('SoGiaoDich', ptTx, {
            ngay: o.ngay,
            so_tien_kvnd: o.so_tien_kvnd,
            so_tien_nguyen_te: quyDoiVeTk_(ptAcc, o.so_tien_kvnd, o.ngay),
            ghi_chu: o.ghi_chu
          }));
        });
        patchCn.trang_thai = 'cho_doi_chieu';
        patchCn.ly_do = 'info_edit|by:' + me.id + '|to:' + otherId + '|cu:' + oldAmt + '|moi:' + o.so_tien_kvnd + '|acc:' + partnerTxs[0].tai_khoan_id + '|tx:' + partnerTxs[0].id;
      }
    } else if (cn.trang_thai === 'da_huy') {
      patchCn.trang_thai = 'cho_xac_nhan';
      patchCn.ly_do = isTc ? ('thu_chi|by:' + me.id + '|to:' + otherId + '|loai:' + t.loai + '|tx:' + t.id + '|dm:' + o.danh_muc_id) : '';
    } else if (cn.trang_thai === 'cho_xac_nhan' && isTc) {
      patchCn.ly_do = 'thu_chi|by:' + me.id + '|to:' + otherId + '|loai:' + t.loai + '|tx:' + t.id + '|dm:' + o.danh_muc_id;
    }

    suaDong_('ChuyenNoiBo', cn, patchCn);
    datVaTrang_(vt, 'ChuyenNoiBo', cn);
    return cn.id;
  }

  if (doiTacId && (t.loai === 'chi' || t.loai === 'thu')) {
    var partner = tim_('NguoiDung', doiTacId);
    if (partner && partner.trang_thai === 'hoat_dong' && partner.id !== me.id) {
      var cnId = 'tc_' + t.id;
      var existCn = tim_('ChuyenNoiBo', cnId);
      var bLoai = t.loai === 'chi' ? 'thu' : 'chi';
      var bAcc = taiKhoanMacDinhCua_(partner.id, false);
      var bDm = danhMucMacDinh_(bLoai);
      var bTxId = t.id + '-p';
      var existBTx = tim_('SoGiaoDich', bTxId);
      if (bAcc && bDm) {
        var bNat = quyDoiVeTk_(bAcc, o.so_tien_kvnd, o.ngay);
        if (existBTx) {
          datVaTrang_(vt, 'SoGiaoDich', suaDong_('SoGiaoDich', existBTx, {
            ngay: o.ngay, nguoi_id: partner.id, loai: bLoai, tai_khoan_id: bAcc.id, danh_muc_id: bDm.id,
            so_tien_kvnd: o.so_tien_kvnd, so_tien_nguyen_te: bNat, ghi_chu: o.ghi_chu, chuyen_id: cnId, trang_thai: 'ok'
          }));
        } else {
          datVaTrang_(vt, 'SoGiaoDich', themDong_('SoGiaoDich', {
            id: bTxId, ngay: o.ngay, nguoi_id: partner.id, loai: bLoai, tai_khoan_id: bAcc.id, tai_khoan_den_id: '', danh_muc_id: bDm.id,
            so_tien_kvnd: o.so_tien_kvnd, so_tien_nguyen_te: bNat, so_tien_den: null, ghi_chu: o.ghi_chu, chuyen_id: cnId,
            doi_soat_id: '', la_dieu_chinh: 0, trang_thai: 'ok', tao_luc: now, tao_boi: me.id
          }));
        }
      }
      var newCn = {
        id: cnId,
        ngay: o.ngay,
        tu_nguoi_id: t.loai === 'chi' ? me.id : partner.id,
        tu_tai_khoan_id: t.loai === 'chi' ? o.tai_khoan_id : (bAcc ? bAcc.id : ''),
        den_nguoi_id: t.loai === 'thu' ? me.id : partner.id,
        den_tai_khoan_id: t.loai === 'thu' ? o.tai_khoan_id : (bAcc ? bAcc.id : ''),
        so_tien_kvnd: o.so_tien_kvnd,
        trang_thai: (bAcc && bDm) ? 'cho_doi_chieu' : 'cho_xac_nhan',
        ly_do: (bAcc && bDm)
          ? ('info_add|by:' + me.id + '|to:' + partner.id + '|loai:' + bLoai + '|acc:' + bAcc.id + '|dm:' + bDm.id + '|tx:' + bTxId)
          : ('thu_chi|by:' + me.id + '|to:' + partner.id + '|loai:' + t.loai + '|tx:' + t.id + '|dm:' + o.danh_muc_id),
        ghi_chu: o.ghi_chu,
        cap_nhat_luc: now
      };
      if (existCn) {
        suaDong_('ChuyenNoiBo', existCn, newCn);
        datVaTrang_(vt, 'ChuyenNoiBo', existCn);
      } else {
        datVaTrang_(vt, 'ChuyenNoiBo', themDong_('ChuyenNoiBo', newCn));
      }
      return cnId;
    }
  }
  return t.chuyen_id || '';
}

function actTxAdd_(me, p, vt) {
  idHopLe_(p.id);
  var cu = tim_('SoGiaoDich', p.id);
  if (cu) {
    if (cu.nguoi_id !== me.id) throw loiHopLe_('Mã giao dịch đã tồn tại.');
    datVaTrang_(vt, 'SoGiaoDich', cu);
    return;
  }
  var o = dungGiaoDich_(me, p, null);
  o.id = p.id;
  o.chuyen_id = ''; o.la_dieu_chinh = 0; o.trang_thai = 'ok';
  var dsl = p.doi_soat_id ? tim_('DoiSoat', p.doi_soat_id) : null;
  o.doi_soat_id = (dsl && dsl.nguoi_id === me.id && dsl.trang_thai === 'da_chot') ? dsl.id : '';   // khoản gán vào một điểm chốt
  o.tao_luc = bayGio_(); o.tao_boi = me.id;
  if (p.doi_tac_id && (o.loai === 'chi' || o.loai === 'thu')) {
    var partner = tim_('NguoiDung', p.doi_tac_id);
    if (!partner || partner.trang_thai !== 'hoat_dong' || partner.id === me.id) throw loiHopLe_('Thành viên liên quan không hợp lệ.');
    var cnId = 'tc_' + o.id;
    o.chuyen_id = cnId;
    if (p.skip_notify) {
      var cnSkip = themDong_('ChuyenNoiBo', {
        id: cnId,
        ngay: o.ngay,
        tu_nguoi_id: o.loai === 'chi' ? me.id : partner.id,
        tu_tai_khoan_id: o.loai === 'chi' ? o.tai_khoan_id : '',
        den_nguoi_id: o.loai === 'thu' ? me.id : partner.id,
        den_tai_khoan_id: o.loai === 'thu' ? o.tai_khoan_id : '',
        so_tien_kvnd: o.so_tien_kvnd,
        trang_thai: 'da_xac_nhan',
        ly_do: 'thu_chi|by:' + me.id + '|to:' + partner.id + '|loai:' + o.loai + '|tx:' + o.id + '|dm:' + o.danh_muc_id,
        ghi_chu: o.ghi_chu,
        cap_nhat_luc: o.tao_luc
      });
      datVaTrang_(vt, 'ChuyenNoiBo', cnSkip);
    } else {
      var bLoai = o.loai === 'chi' ? 'thu' : 'chi';
      var bAcc = taiKhoanMacDinhCua_(partner.id, false);
      var bDm = danhMucMacDinh_(bLoai);
      var bTxId = o.id + '-p';
      if (bAcc && bDm) {
        var bNat = quyDoiVeTk_(bAcc, o.so_tien_kvnd, o.ngay);
        datVaTrang_(vt, 'SoGiaoDich', themDong_('SoGiaoDich', {
          id: bTxId, ngay: o.ngay, nguoi_id: partner.id, loai: bLoai, tai_khoan_id: bAcc.id, tai_khoan_den_id: '', danh_muc_id: bDm.id,
          so_tien_kvnd: o.so_tien_kvnd, so_tien_nguyen_te: bNat, so_tien_den: null, ghi_chu: o.ghi_chu, chuyen_id: cnId,
          doi_soat_id: '', la_dieu_chinh: 0, trang_thai: 'ok', tao_luc: o.tao_luc, tao_boi: me.id
        }));
      }
      var cnRow = themDong_('ChuyenNoiBo', {
        id: cnId,
        ngay: o.ngay,
        tu_nguoi_id: o.loai === 'chi' ? me.id : partner.id,
        tu_tai_khoan_id: o.loai === 'chi' ? o.tai_khoan_id : (bAcc ? bAcc.id : ''),
        den_nguoi_id: o.loai === 'thu' ? me.id : partner.id,
        den_tai_khoan_id: o.loai === 'thu' ? o.tai_khoan_id : (bAcc ? bAcc.id : ''),
        so_tien_kvnd: o.so_tien_kvnd,
        trang_thai: (bAcc && bDm) ? 'cho_doi_chieu' : 'cho_xac_nhan',
        ly_do: (bAcc && bDm)
          ? ('info_add|by:' + me.id + '|to:' + partner.id + '|loai:' + bLoai + '|acc:' + bAcc.id + '|dm:' + bDm.id + '|tx:' + bTxId)
          : ('thu_chi|by:' + me.id + '|to:' + partner.id + '|loai:' + o.loai + '|tx:' + o.id + '|dm:' + o.danh_muc_id),
        ghi_chu: o.ghi_chu,
        cap_nhat_luc: o.tao_luc
      });
      datVaTrang_(vt, 'ChuyenNoiBo', cnRow);
    }
  }
  datVaTrang_(vt, 'SoGiaoDich', themDong_('SoGiaoDich', o));
}

function giaoDichSuaDuoc_(me, id, choXoa) {
  var t = tim_('SoGiaoDich', id);
  if (!t || t.nguoi_id !== me.id) throw loiHopLe_('Không tìm thấy giao dịch của bạn.');
  var allow = choXoa ? ['chi', 'thu', 'chuyen', 'chuyen_di', 'chuyen_den', 'dinh_gia_lai', 'mo_dau'] : ['chi', 'thu', 'chuyen', 'chuyen_di', 'chuyen_den'];
  if (allow.indexOf(t.loai) < 0) {
    throw loiHopLe_('Loại giao dịch này không sửa trực tiếp được.');
  }
  if (t.trang_thai !== 'ok') throw loiHopLe_('Giao dịch đã hủy.');
  return t;
}
function actTxEdit_(me, p, vt) {
  var t = giaoDichSuaDuoc_(me, p.id);
  var inp = {
    ngay: p.ngay !== undefined ? p.ngay : t.ngay,
    tai_khoan_id: p.tai_khoan_id !== undefined ? p.tai_khoan_id : t.tai_khoan_id,
    tai_khoan_den_id: p.tai_khoan_den_id !== undefined ? p.tai_khoan_den_id : t.tai_khoan_den_id,
    danh_muc_id: p.danh_muc_id !== undefined ? p.danh_muc_id : t.danh_muc_id,
    so_tien: p.so_tien !== undefined ? p.so_tien : t.so_tien_nguyen_te,
    so_tien_den: p.so_tien_den !== undefined ? p.so_tien_den : t.so_tien_den,
    ghi_chu: p.ghi_chu !== undefined ? p.ghi_chu : t.ghi_chu
  };
  var o = dungGiaoDich_(me, inp, t);
  if (t.chuyen_id || p.doi_tac_id !== undefined) {
    o.chuyen_id = dongBoCnKhiSuaTx_(me, t, o, vt, p.doi_tac_id);
  }
  datVaTrang_(vt, 'SoGiaoDich', suaDong_('SoGiaoDich', t, o));
}
function actTxDel_(me, p, vt) {
  var t = tim_('SoGiaoDich', p.id);
  if (t && t.nguoi_id === me.id && t.trang_thai === 'huy') { datVaTrang_(vt, 'SoGiaoDich', t); return; }
  t = giaoDichSuaDuoc_(me, p.id, true);
  datVaTrang_(vt, 'SoGiaoDich', suaDong_('SoGiaoDich', t, { trang_thai: 'huy' }));
  if (t.chuyen_id) {
    var cn = tim_('ChuyenNoiBo', t.chuyen_id);
    if (cn && cn.trang_thai !== 'da_huy') {
      var otherId = partnerCuaCn_(cn, me.id);
      var partnerTxs = cacTxBenKia_(cn.id, otherId);
      var now = bayGio_();
      if (partnerTxs.length) {
        partnerTxs.forEach(function (ptTx) {
          datVaTrang_(vt, 'SoGiaoDich', suaDong_('SoGiaoDich', ptTx, { trang_thai: 'huy' }));
        });
        suaDong_('ChuyenNoiBo', cn, {
          trang_thai: 'cho_doi_chieu',
          ly_do: 'info_del|by:' + me.id + '|to:' + otherId + '|cu:' + t.so_tien_kvnd + '|acc:' + partnerTxs[0].tai_khoan_id + '|tx:' + partnerTxs[0].id,
          cap_nhat_luc: now
        });
      } else {
        suaDong_('ChuyenNoiBo', cn, {
          trang_thai: 'da_huy',
          ly_do: 'Người tạo đã hủy',
          cap_nhat_luc: now
        });
      }
      datVaTrang_(vt, 'ChuyenNoiBo', cn);
    }
  }
}

// ====== API: CHUYỂN CHO NGƯỜI KIA ======
function hangChuyen_(me, o) {
  var base = {
    nguoi_id: me.id, so_tien_den: null, danh_muc_id: '', doi_soat_id: '', la_dieu_chinh: 0,
    trang_thai: 'ok', tao_luc: bayGio_(), tao_boi: me.id, ghi_chu: ''
  };
  for (var k in o) if (o.hasOwnProperty(k)) base[k] = o[k];
  return base;
}
function actCnAdd_(me, p, vt) {
  idHopLe_(p.id);
  var cu = tim_('ChuyenNoiBo', p.id);
  if (cu) {
    if (cu.tu_nguoi_id !== me.id) throw loiHopLe_('Mã đã tồn tại.');
    datVaTrang_(vt, 'ChuyenNoiBo', cu);
    return;
  }
  var den = tim_('NguoiDung', p.den_nguoi_id);
  if (!den || den.trang_thai !== 'hoat_dong' || den.id === me.id) throw loiHopLe_('Người nhận không hợp lệ.');
  var ngay = kiemTraNgay_(p.ngay);
  var acc = taiKhoanCuaToi_(me, p.tu_tai_khoan_id);
  var n = r1_(so_(p.so_tien, ''));
  if (!(n > 0)) throw loiHopLe_('Số tiền phải lớn hơn 0.');
  var cns = dong_('ChuyenNoiBo');
  for (var i = 0; i < cns.length; i++) {
    var ex = cns[i];
    if (ex.trang_thai === 'cho_xac_nhan' && ex.tu_nguoi_id === me.id && ex.den_nguoi_id === den.id &&
        !ex.tu_tai_khoan_id && ex.den_tai_khoan_id && ex.ngay === ngay && bang_(ex.so_tien_kvnd || 0, n)) {
      actCnConfirm_(me, { id: ex.id, tai_khoan_id: acc.id }, vt);
      return;
    }
  }
  var now = bayGio_();
  var bAcc = !p.skip_notify ? taiKhoanMacDinhCua_(den.id, true) : null;
  var cn = themDong_('ChuyenNoiBo', {
    id: p.id, ngay: ngay, tu_nguoi_id: me.id, tu_tai_khoan_id: acc.id, den_nguoi_id: den.id,
    den_tai_khoan_id: bAcc ? bAcc.id : '',
    so_tien_kvnd: n,
    trang_thai: p.skip_notify ? 'da_xac_nhan' : (bAcc ? 'cho_doi_chieu' : 'cho_xac_nhan'),
    ly_do: (!p.skip_notify && bAcc)
      ? ('info_add|by:' + me.id + '|to:' + den.id + '|loai:chuyen_den|acc:' + bAcc.id + '|tx:' + p.id + '-n')
      : '',
    ghi_chu: chuoi_(p.ghi_chu, 200),
    cap_nhat_luc: now
  });
  datVaTrang_(vt, 'ChuyenNoiBo', cn);
  var row = themDong_('SoGiaoDich', hangChuyen_(me, {
    id: p.id + '-d', ngay: ngay, loai: 'chuyen_di', tai_khoan_id: acc.id, tai_khoan_den_id: '',
    so_tien_kvnd: n, so_tien_nguyen_te: n, chuyen_id: p.id, ghi_chu: cn.ghi_chu
  }));
  datVaTrang_(vt, 'SoGiaoDich', row);
  if (!p.skip_notify && bAcc) {
    var bRow = themDong_('SoGiaoDich', {
      id: p.id + '-n', ngay: ngay, nguoi_id: den.id, loai: 'chuyen_den', tai_khoan_id: bAcc.id, tai_khoan_den_id: '',
      danh_muc_id: '', so_tien_kvnd: n, so_tien_nguyen_te: n, so_tien_den: null, ghi_chu: cn.ghi_chu,
      chuyen_id: p.id, doi_soat_id: '', la_dieu_chinh: 0, trang_thai: 'ok', tao_luc: now, tao_boi: me.id
    });
    datVaTrang_(vt, 'SoGiaoDich', bRow);
  }
}
function actCnConfirm_(me, p, vt) {
  var cn = tim_('ChuyenNoiBo', p.id);
  if (!cn || (cn.den_nguoi_id !== me.id && cn.tu_nguoi_id !== me.id)) throw loiHopLe_('Không tìm thấy khoản chuyển.');
  if (cn.trang_thai === 'da_xac_nhan') { datVaTrang_(vt, 'ChuyenNoiBo', cn); return; }
  if (cn.trang_thai === 'da_huy') throw loiHopLe_('Khoản chuyển này đã bị hủy.');
  var accId = p.den_tai_khoan_id || p.tai_khoan_id;
  var acc = taiKhoanCuaToi_(me, accId);
  var ngay = cn.ngay || homNay_();
  var isTc = (cn.ly_do || '').indexOf('thu_chi|') === 0 || cn.id.indexOf('tc_') === 0;
  var isDen = cn.den_nguoi_id === me.id;
  var patch = { trang_thai: 'da_xac_nhan', ly_do: isTc ? cn.ly_do : '', cap_nhat_luc: bayGio_() };
  if (isDen) patch.den_tai_khoan_id = acc.id;
  else patch.tu_tai_khoan_id = acc.id;
  suaDong_('ChuyenNoiBo', cn, patch);
  datVaTrang_(vt, 'ChuyenNoiBo', cn);
  var txId = cn.id + (isDen ? '-n' : '-d');
  var existTx = tim_('SoGiaoDich', txId);
  if (!existTx) {
    datVaTrang_(vt, 'SoGiaoDich', themDong_('SoGiaoDich', hangChuyen_(me, {
      id: txId, ngay: ngay, loai: isDen ? 'chuyen_den' : 'chuyen_di', tai_khoan_id: acc.id, tai_khoan_den_id: '',
      so_tien_kvnd: cn.so_tien_kvnd, so_tien_nguyen_te: cn.so_tien_kvnd, chuyen_id: cn.id, ghi_chu: cn.ghi_chu
    })));
  }
}
function actCnCancel_(me, p, vt) {
  var cn = tim_('ChuyenNoiBo', p.id);
  if (!cn || (cn.tu_nguoi_id !== me.id && cn.den_nguoi_id !== me.id)) throw loiHopLe_('Không tìm thấy khoản chuyển.');
  if (cn.trang_thai === 'da_huy') { datVaTrang_(vt, 'ChuyenNoiBo', cn); return; }
  if (cn.trang_thai !== 'cho_xac_nhan') throw loiHopLe_('Khoản đã xác nhận, hãy sửa hoặc hủy trực tiếp trong Sổ.');
  var laGui = cn.tu_nguoi_id === me.id;
  var isTc = (cn.ly_do || '').indexOf('thu_chi|') === 0 || cn.id.indexOf('tc_') === 0;
  if (isTc) {
    // Thu/chi liên kết chỉ bỏ thông báo cho người kia, không tự hủy giao dịch thu/chi gốc
    suaDong_('ChuyenNoiBo', cn, { trang_thai: 'da_xac_nhan', cap_nhat_luc: bayGio_() });
    datVaTrang_(vt, 'ChuyenNoiBo', cn);
    return;
  }
  suaDong_('ChuyenNoiBo', cn, {
    trang_thai: 'da_huy', ly_do: laGui ? 'Người gửi hủy' : 'Người nhận từ chối', cap_nhat_luc: bayGio_()
  });
  datVaTrang_(vt, 'ChuyenNoiBo', cn);
  var ngay = homNay_();
  dong_('SoGiaoDich').forEach(function (tx) {
    if (tx.chuyen_id === cn.id && tx.trang_thai === 'ok') {
      if (tx.loai === 'chuyen_di') {
        var nguoiGui = tim_('NguoiDung', tx.nguoi_id);
        datVaTrang_(vt, 'SoGiaoDich', themDong_('SoGiaoDich', hangChuyen_(nguoiGui, {
          id: cn.id + '-h', ngay: ngay, loai: 'chuyen_hoan', tai_khoan_id: tx.tai_khoan_id, tai_khoan_den_id: '',
          so_tien_kvnd: tx.so_tien_kvnd, so_tien_nguyen_te: tx.so_tien_nguyen_te, chuyen_id: cn.id, ghi_chu: ''
        })));
      } else if (tx.loai === 'chuyen_den') {
        datVaTrang_(vt, 'SoGiaoDich', suaDong_('SoGiaoDich', tx, { trang_thai: 'huy' }));
      }
    }
  });
}
function actCnReceive_(me, p, vt) {
  idHopLe_(p.id);
  var cu = tim_('ChuyenNoiBo', p.id);
  if (cu) {
    if (cu.den_nguoi_id !== me.id) throw loiHopLe_('Mã đã tồn tại.');
    datVaTrang_(vt, 'ChuyenNoiBo', cu);
    return;
  }
  var tu = tim_('NguoiDung', p.tu_nguoi_id);
  if (!tu || tu.trang_thai !== 'hoat_dong' || tu.id === me.id) throw loiHopLe_('Người gửi không hợp lệ.');
  var ngay = kiemTraNgay_(p.ngay);
  var acc = taiKhoanCuaToi_(me, p.den_tai_khoan_id);
  var n = r1_(so_(p.so_tien, ''));
  if (!(n > 0)) throw loiHopLe_('Số tiền phải lớn hơn 0.');
  var cns = dong_('ChuyenNoiBo');
  for (var i = 0; i < cns.length; i++) {
    var ex = cns[i];
    if (ex.trang_thai === 'cho_xac_nhan' && ex.tu_nguoi_id === tu.id && ex.den_nguoi_id === me.id &&
        ex.tu_tai_khoan_id && !ex.den_tai_khoan_id && ex.ngay === ngay && bang_(ex.so_tien_kvnd || 0, n)) {
      actCnConfirm_(me, { id: ex.id, den_tai_khoan_id: acc.id }, vt);
      return;
    }
  }
  var now = bayGio_();
  var ghiChu = chuoi_(p.ghi_chu, 200);
  var bAcc = !p.skip_notify ? taiKhoanMacDinhCua_(tu.id, true) : null;
  var cn = themDong_('ChuyenNoiBo', {
    id: p.id, ngay: ngay, tu_nguoi_id: tu.id, tu_tai_khoan_id: bAcc ? bAcc.id : '', den_nguoi_id: me.id, den_tai_khoan_id: acc.id,
    so_tien_kvnd: n,
    trang_thai: p.skip_notify ? 'da_xac_nhan' : (bAcc ? 'cho_doi_chieu' : 'cho_xac_nhan'),
    ly_do: (!p.skip_notify && bAcc)
      ? ('info_add|by:' + me.id + '|to:' + tu.id + '|loai:chuyen_di|acc:' + bAcc.id + '|tx:' + p.id + '-d')
      : '',
    ghi_chu: ghiChu,
    cap_nhat_luc: now
  });
  datVaTrang_(vt, 'ChuyenNoiBo', cn);
  var row = themDong_('SoGiaoDich', hangChuyen_(me, {
    id: p.id + '-n', ngay: ngay, loai: 'chuyen_den', tai_khoan_id: acc.id, tai_khoan_den_id: '',
    so_tien_kvnd: n, so_tien_nguyen_te: n, chuyen_id: p.id, ghi_chu: ghiChu
  }));
  datVaTrang_(vt, 'SoGiaoDich', row);
  if (!p.skip_notify && bAcc) {
    var bRow = themDong_('SoGiaoDich', {
      id: p.id + '-d', ngay: ngay, nguoi_id: tu.id, loai: 'chuyen_di', tai_khoan_id: bAcc.id, tai_khoan_den_id: '',
      danh_muc_id: '', so_tien_kvnd: n, so_tien_nguyen_te: n, so_tien_den: null, ghi_chu: ghiChu,
      chuyen_id: p.id, doi_soat_id: '', la_dieu_chinh: 0, trang_thai: 'ok', tao_luc: now, tao_boi: me.id
    });
    datVaTrang_(vt, 'SoGiaoDich', bRow);
  }
}
function actCnSync_(me, p, vt) {
  var cn = tim_('ChuyenNoiBo', p.id);
  if (!cn || (cn.tu_nguoi_id !== me.id && cn.den_nguoi_id !== me.id)) throw loiHopLe_('Không tìm thấy khoản chuyển.');
  var mode = p.mode || 'dismiss';
  var now = bayGio_();
  var myTxs = dong_('SoGiaoDich').filter(function (t) {
    return t.chuyen_id === cn.id && t.nguoi_id === me.id && t.trang_thai === 'ok';
  });
  var isTc = (cn.ly_do || '').indexOf('thu_chi|') === 0 || cn.id.indexOf('tc_') === 0;
  var isInfo = (cn.ly_do || '').indexOf('info_') === 0;
  var otherId = partnerCuaCn_(cn, me.id);
  var otherOk = benKiaCoTxOk_(cn.id, otherId);

  if (mode === 'apply') {
    myTxs.forEach(function (t) {
      datVaTrang_(vt, 'SoGiaoDich', suaDong_('SoGiaoDich', t, {
        ngay: cn.ngay,
        so_tien_kvnd: cn.so_tien_kvnd,
        so_tien_nguyen_te: cn.so_tien_kvnd,
        ghi_chu: cn.ghi_chu
      }));
    });
    suaDong_('ChuyenNoiBo', cn, {
      trang_thai: 'da_xac_nhan',
      ly_do: isInfo ? '' : (isTc ? cn.ly_do : ''),
      cap_nhat_luc: now
    });
    datVaTrang_(vt, 'ChuyenNoiBo', cn);
    return;
  }

  if (mode === 'delete_mine') {
    myTxs.forEach(function (t) {
      datVaTrang_(vt, 'SoGiaoDich', suaDong_('SoGiaoDich', t, { trang_thai: 'huy' }));
    });
    suaDong_('ChuyenNoiBo', cn, {
      trang_thai: otherOk ? 'da_xac_nhan' : 'da_huy',
      ly_do: otherOk ? '' : 'Cả hai bên đã hủy',
      cap_nhat_luc: now
    });
    datVaTrang_(vt, 'ChuyenNoiBo', cn);
    return;
  }

  // dismiss / mark reconciled ("Đã hiểu")
  suaDong_('ChuyenNoiBo', cn, {
    trang_thai: otherOk || myTxs.length ? 'da_xac_nhan' : 'da_huy',
    ly_do: isInfo ? '' : (isTc ? cn.ly_do : ''),
    cap_nhat_luc: now
  });
  datVaTrang_(vt, 'ChuyenNoiBo', cn);
}

// ====== API: TÀI KHOẢN ======
var LOAI_TK_ = {
  tien: { phia: 'tai_san', md: 'chi_chua_ro' },
  tiet_kiem: { phia: 'tai_san', md: 'lai_tiet_kiem' },
  dau_tu: { phia: 'tai_san', md: 'dinh_gia_lai' },
  no: { phia: 'no', md: 'chi_chua_ro' }
};
function trungTenTk_(ten, parentId, boQuaId) {
  var t = ten.toLowerCase();
  var pid = parentId || '';
  return dong_('TaiKhoan').some(function (a) {
    return a.id !== boQuaId && a.ten.toLowerCase() === t && (a.parent_id || '') === pid;
  });
}
function conCua_(id) { return dong_('TaiKhoan').filter(function (a) { return a.parent_id === id; }); }
function anhEmTk_(parentId) { return dong_('TaiKhoan').filter(function (a) { return (a.parent_id || '') === (parentId || ''); }); }

function actTkAdd_(me, p, vt) {
  idHopLe_(p.id);
  var cu = tim_('TaiKhoan', p.id);
  if (cu) { datVaTrang_(vt, 'TaiKhoan', cu); return; }
  var parent = tim_('TaiKhoan', p.parent_id);
  if (!parent || parent.parent_id) throw loiHopLe_('Chọn nhóm tài khoản chính.');
  var ten = chuoi_(p.ten, 40);
  if (!ten) throw loiHopLe_('Nhập tên tài khoản.');
  if (trungTenTk_(ten, parent.id, '')) throw loiHopLe_('Đã có tài khoản tên "' + ten + '" trong nhóm này.');
  var tien = 'VND';
  var acc = themDong_('TaiKhoan', {
    id: p.id, parent_id: parent.id, nguoi_id: '', phia: parent.phia, ten: ten, tien_te: tien,
    chenh_lech_mac_dinh: '', trang_thai: 'mo', thu_tu: thuTuCuoi_(conCua_(parent.id))
  });
  datVaTrang_(vt, 'TaiKhoan', acc);
  if (p.mo_dau !== undefined && p.mo_dau !== null && p.mo_dau !== '') {
    var md = so_(p.mo_dau, 'mở đầu');
    if (md < 0) throw loiHopLe_('Số dư mở đầu không âm (nợ nhập số dương).');
    if (md > 0) {
      md = lamTronTheoTien_(acc, md);
      var dau = daNo_(acc) ? -1 : 1;
      var nat = dau * md;
      var ngay = homNay_();
      datVaTrang_(vt, 'SoGiaoDich', themDong_('SoGiaoDich', hangChuyen_(me, {
        id: p.id + '-0', ngay: ngay, loai: 'mo_dau', tai_khoan_id: acc.id, tai_khoan_den_id: '',
        so_tien_nguyen_te: nat, so_tien_kvnd: sangKvnd_(acc, nat), ghi_chu: 'Số dư mở đầu'
      })));
    }
  }
}
function actTkAddMain_(me, p, vt) {
  idHopLe_(p.id);
  var cu = tim_('TaiKhoan', p.id);
  if (cu) { datVaTrang_(vt, 'TaiKhoan', cu); return; }
  var ten = chuoi_(p.ten, 40);
  if (!ten) throw loiHopLe_('Nhập tên nhóm.');
  if (trungTenTk_(ten, '', '')) throw loiHopLe_('Đã có nhóm tên "' + ten + '".');
  var phia, md;
  if (p.loai && LOAI_TK_[p.loai]) { phia = LOAI_TK_[p.loai].phia; md = LOAI_TK_[p.loai].md; }
  else {
    phia = p.phia === 'no' ? 'no' : 'tai_san';
    md = ['chi_chua_ro', 'lai_tiet_kiem', 'dinh_gia_lai'].indexOf(p.mac_dinh) >= 0 ? p.mac_dinh : 'chi_chua_ro';
  }
  datVaTrang_(vt, 'TaiKhoan', themDong_('TaiKhoan', {
    id: p.id, parent_id: '', nguoi_id: '', phia: phia, ten: ten, tien_te: '',
    chenh_lech_mac_dinh: md, trang_thai: 'mo', thu_tu: thuTuCuoi_(anhEmTk_(''))
  }));
}
function actTkRename_(me, p, vt) {
  var a = tim_('TaiKhoan', p.id);
  if (!a) throw loiHopLe_('Không tìm thấy tài khoản.');
  var ten = chuoi_(p.ten, 40);
  if (!ten) throw loiHopLe_('Nhập tên.');
  if (trungTenTk_(ten, a.parent_id || '', a.id)) throw loiHopLe_('Tên "' + ten + '" đã có trong nhóm này.');
  // Giao dịch tham chiếu theo ID nên không phải sửa từng dòng
  datVaTrang_(vt, 'TaiKhoan', suaDong_('TaiKhoan', a, { ten: ten }));
}
function actTkHide_(me, p, vt) {
  var a = tim_('TaiKhoan', p.id);
  if (!a || !a.parent_id) throw loiHopLe_('Không tìm thấy tài khoản.');
  if (p.an) {
    if (a.trang_thai !== 'mo') { datVaTrang_(vt, 'TaiKhoan', a); return; }
    dong_('NguoiDung').forEach(function (u) {
      if (u.trang_thai !== 'hoat_dong') return;
      var s = soDuHienTai_(a, u.id);
      if (s.co && Math.abs(s.nat) > 0.0001) {
        throw loiHopLe_('Số dư của ' + u.ten + ' còn ' + Math.abs(s.nat) + ', chưa ẩn được. Chuyển hết đi rồi chốt số dư lại.');
      }
    });
    datVaTrang_(vt, 'TaiKhoan', suaDong_('TaiKhoan', a, { trang_thai: 'an' }));
  } else {
    datVaTrang_(vt, 'TaiKhoan', suaDong_('TaiKhoan', a, { trang_thai: 'mo' }));
  }
}
function actTkDel_(me, p, vt) {
  var a = tim_('TaiKhoan', p.id);
  if (!a) throw loiHopLe_('Không tìm thấy tài khoản.');
  if (tkDaDung_(a.id)) throw loiHopLe_('Tài khoản đã có giao dịch nên không xóa được. Hãy dùng Ẩn.');
  if (!a.parent_id && conCua_(a.id).length) throw loiHopLe_('Nhóm còn tài khoản con nên không xóa được.');
  xoaDong_('TaiKhoan', a);
  vt.xoa = (vt.xoa || []).concat([{ bang: 'TaiKhoan', id: a.id }]);
}
// Đổi loại (nhóm chính) hoặc tiền tệ (tài khoản con)
function actTkSet_(me, p, vt) {
  var a = tim_('TaiKhoan', p.id);
  if (!a) throw loiHopLe_('Không tìm thấy tài khoản.');
  if (a.parent_id) {
    if (p.tien_te !== 'VND' && p.tien_te !== 'USD') throw loiHopLe_('Tiền tệ không hợp lệ.');
    if (p.tien_te === a.tien_te) { datVaTrang_(vt, 'TaiKhoan', a); return; }
    if (tkDaDung_(a.id)) throw loiHopLe_('Tài khoản đã có giao dịch nên không đổi tiền tệ được.');
    datVaTrang_(vt, 'TaiKhoan', suaDong_('TaiKhoan', a, { tien_te: p.tien_te }));
    return;
  }
  var L = LOAI_TK_[p.loai];
  if (!L) throw loiHopLe_('Loại tài khoản không hợp lệ.');
  var kids = conCua_(a.id);
  if (L.phia !== a.phia && kids.some(function (k) { return tkDaDung_(k.id); })) {
    throw loiHopLe_('Nhóm này đã có giao dịch nên không đổi giữa Tài sản và Nợ được.');
  }
  datVaTrang_(vt, 'TaiKhoan', suaDong_('TaiKhoan', a, { phia: L.phia, chenh_lech_mac_dinh: L.md }));
  kids.forEach(function (k) { if (k.phia !== L.phia) datVaTrang_(vt, 'TaiKhoan', suaDong_('TaiKhoan', k, { phia: L.phia })); });
}
// Kéo thả / tăng giảm cấp: parent_id = nhóm đích ('' = thành nhóm chính), after_id = đứng sau dòng nào ('' = đầu)
function actTkMove_(me, p, vt) {
  var a = tim_('TaiKhoan', p.id);
  if (!a) throw loiHopLe_('Không tìm thấy tài khoản.');
  var dich = p.parent_id || '';
  var sau = (p.after_id === undefined || p.after_id === null) ? undefined : p.after_id;
  if (dich === (a.parent_id || '')) {
    datLaiThuTu_('TaiKhoan', anhEmTk_(dich), a, sau, vt);
    return;
  }
  var vaTrang = {};
  if (!a.parent_id) {            // nhóm chính -> tài khoản con
    var P = tim_('TaiKhoan', dich);
    if (!P || P.parent_id || P.id === a.id) throw loiHopLe_('Nhóm đích không hợp lệ.');
    if (conCua_(a.id).length) throw loiHopLe_('Nhóm còn tài khoản con, hãy chuyển các con đi trước.');
    if (trungTenTk_(a.ten, P.id, a.id)) throw loiHopLe_('Nhóm đích đã có tài khoản tên "' + a.ten + '".');
    vaTrang = { parent_id: P.id, phia: P.phia, tien_te: 'VND', chenh_lech_mac_dinh: '' };
  } else if (!dich) {            // tài khoản con -> nhóm chính
    if (tkDaDung_(a.id)) throw loiHopLe_('Tài khoản đã có giao dịch nên không nâng thành nhóm chính được.');
    if (trungTenTk_(a.ten, '', a.id)) throw loiHopLe_('Đã có nhóm tên "' + a.ten + '".');
    vaTrang = { parent_id: '', tien_te: '', chenh_lech_mac_dinh: a.phia === 'no' ? 'chi_chua_ro' : 'chi_chua_ro' };
  } else {                       // con sang nhóm khác
    var Q = tim_('TaiKhoan', dich);
    if (!Q || Q.parent_id) throw loiHopLe_('Nhóm đích không hợp lệ.');
    if (trungTenTk_(a.ten, Q.id, a.id)) throw loiHopLe_('Nhóm đích đã có tài khoản tên "' + a.ten + '".');
    if (Q.phia !== a.phia && tkDaDung_(a.id)) throw loiHopLe_('Tài khoản đã có giao dịch nên không chuyển giữa Tài sản và Nợ được.');
    vaTrang = { parent_id: Q.id, phia: Q.phia };
  }
  suaDong_('TaiKhoan', a, vaTrang);
  datLaiThuTu_('TaiKhoan', anhEmTk_(dich), a, sau, vt);
}

// ====== API: DANH MỤC ======
function trungTenDm_(loai, parentId, ten, boQuaId) {
  var t = ten.toLowerCase();
  return dong_('DanhMuc').some(function (d) {
    return d.id !== boQuaId && d.loai === loai && (d.parent_id || '') === (parentId || '') && d.ten.toLowerCase() === t;
  });
}
function anhEmDm_(loai, parentId) {
  return dong_('DanhMuc').filter(function (d) { return d.loai === loai && (d.parent_id || '') === (parentId || '') && !d.he_thong; });
}
function mauTiepTheo_(loai) { return anhEmDm_(loai, '').length % 8; }
function actDmAdd_(me, p, vt) {
  idHopLe_(p.id);
  var cu = tim_('DanhMuc', p.id);
  if (cu) { datVaTrang_(vt, 'DanhMuc', cu); return; }
  var loai = p.loai === 'thu' ? 'thu' : 'chi';
  var parent = p.parent_id ? tim_('DanhMuc', p.parent_id) : null;
  if (p.parent_id && (!parent || parent.parent_id || parent.loai !== loai || parent.he_thong)) throw loiHopLe_('Nhóm cha không hợp lệ.');
  var ten = chuoi_(p.ten, 30);
  if (!ten) throw loiHopLe_('Nhập tên nhóm.');
  if (trungTenDm_(loai, parent ? parent.id : '', ten)) throw loiHopLe_('Đã có nhóm tên "' + ten + '".');
  var pid = parent ? parent.id : '';
  datVaTrang_(vt, 'DanhMuc', themDong_('DanhMuc', {
    id: p.id, loai: loai, parent_id: pid, ten: ten, thu_tu: thuTuCuoi_(anhEmDm_(loai, pid)), an: 0, he_thong: 0,
    mau: parent ? null : mauTiepTheo_(loai)
  }));
}
function actDmSet_(me, p, vt) {
  var d = tim_('DanhMuc', p.id);
  if (!d) throw loiHopLe_('Không tìm thấy nhóm.');
  if (d.he_thong || d.parent_id) throw loiHopLe_('Chỉ đổi màu được nhóm cấp trên.');
  var m = Math.floor(so_(p.mau, 'màu'));
  if (m < 0 || m > 7) throw loiHopLe_('Màu không hợp lệ.');
  datVaTrang_(vt, 'DanhMuc', suaDong_('DanhMuc', d, { mau: m }));
}
function actDmMove_(me, p, vt) {
  var d = tim_('DanhMuc', p.id);
  if (!d) throw loiHopLe_('Không tìm thấy nhóm.');
  if (d.he_thong) throw loiHopLe_('Nhóm hệ thống không di chuyển được.');
  var dich = p.parent_id || '';
  var sau = (p.after_id === undefined || p.after_id === null) ? undefined : p.after_id;
  if (dich === (d.parent_id || '')) {
    datLaiThuTu_('DanhMuc', anhEmDm_(d.loai, dich), d, sau, vt);
    return;
  }
  var vaTrang;
  if (!dich) {
    vaTrang = { parent_id: '', mau: mauTiepTheo_(d.loai) };
  } else {
    var P = tim_('DanhMuc', dich);
    if (!P || P.parent_id || P.he_thong || P.loai !== d.loai || P.id === d.id) throw loiHopLe_('Nhóm đích không hợp lệ.');
    if (dong_('DanhMuc').some(function (x) { return x.parent_id === d.id; })) throw loiHopLe_('Nhóm còn nhóm con, hãy chuyển các con đi trước.');
    if (trungTenDm_(d.loai, P.id, d.ten, d.id)) throw loiHopLe_('Đã có nhóm con tên "' + d.ten + '".');
    vaTrang = { parent_id: P.id, mau: null };
  }
  suaDong_('DanhMuc', d, vaTrang);
  datLaiThuTu_('DanhMuc', anhEmDm_(d.loai, dich), d, sau, vt);
}
function actDmRename_(me, p, vt) {
  var d = tim_('DanhMuc', p.id);
  if (!d) throw loiHopLe_('Không tìm thấy nhóm.');
  if (d.he_thong) throw loiHopLe_('Nhóm hệ thống không đổi tên được.');
  var ten = chuoi_(p.ten, 30);
  if (!ten) throw loiHopLe_('Nhập tên.');
  if (trungTenDm_(d.loai, d.parent_id, ten, d.id)) throw loiHopLe_('Tên "' + ten + '" đã có.');
  datVaTrang_(vt, 'DanhMuc', suaDong_('DanhMuc', d, { ten: ten }));
}
function actDmHide_(me, p, vt) {
  var d = tim_('DanhMuc', p.id);
  if (!d) throw loiHopLe_('Không tìm thấy nhóm.');
  if (d.he_thong) throw loiHopLe_('Nhóm hệ thống không ẩn được.');
  datVaTrang_(vt, 'DanhMuc', suaDong_('DanhMuc', d, { an: p.an ? 1 : 0 }));
}
function actDmDel_(me, p, vt) {
  var d = tim_('DanhMuc', p.id);
  if (!d) throw loiHopLe_('Không tìm thấy nhóm.');
  if (d.he_thong) throw loiHopLe_('Nhóm hệ thống không xóa được.');
  if (dmDaDung_(d.id)) throw loiHopLe_('Nhóm đã có giao dịch nên không xóa được. Hãy dùng Ẩn.');
  if (dong_('DanhMuc').some(function (x) { return x.parent_id === d.id; })) throw loiHopLe_('Nhóm còn nhóm con nên không xóa được.');
  xoaDong_('DanhMuc', d);
  vt.xoa = (vt.xoa || []).concat([{ bang: 'DanhMuc', id: d.id }]);
}

// ====== API: TỶ GIÁ, NGƯỜI DÙNG, MÃ ======
function actTgSet_(me, p, vt) {
  var r = r2_(so_(p.rate, 'tỷ giá'));
  if (!(r > 0)) throw loiHopLe_('Tỷ giá phải lớn hơn 0.');
  datVaTrang_(vt, 'TyGia', themDong_('TyGia', { ngay: homNay_(), tien_te: 'USD', kvnd_moi_don_vi: r }));
}
function actUserRename_(me, p, vt) {
  var ten = chuoi_(p.ten, 30);
  if (!ten) throw loiHopLe_('Nhập tên.');
  suaDong_('NguoiDung', me, { ten: ten });
  datVaTrang_(vt, 'NguoiDung', me);
}
function actKeyReset_(me, p, vt) {
  var ma = taoMa_();
  suaDong_('NguoiDung', me, { ma_bi_mat_bam: bam_(ma) });
  vt.ma_moi = ma;
}

// ====== API: CHỐT SỐ DƯ ======
function ghiChot_(me, p, vt) {
  var a = taiKhoanCuaToi_(me, p.tai_khoan_id);
  var ngay = kiemTraNgay_(p.ngay);
  var nhap = so_(p.so_du, 'số dư');
  var nat = lamTronTheoTien_(a, nhap), rate = 1;
  var now = bayGio_();
  var ct = { tai_khoan_id: a.id, so_du_ky_vong: 0, so_du_thuc_te: nat, so_nguyen_te: nat, ty_gia: 1, chenh_lech: 0 };
  var ds = tim_('DoiSoat', p.id), c = null;
  if (ds) {
    if (ds.nguoi_id !== me.id) throw loiHopLe_('Mã đã tồn tại.');
    c = dong_('DoiSoat_ChiTiet').filter(function (x) { return x.doi_soat_id === ds.id; })[0] || null;
    suaDong_('DoiSoat', ds, { ngay_chot: ngay, trang_thai: 'da_chot' });   // giữ nguyên chot_luc để các giao dịch không đổi phía
    if (c) suaDong_('DoiSoat_ChiTiet', c, ct);
  } else {
    ds = themDong_('DoiSoat', { id: p.id, nguoi_id: me.id, ngay_chot: ngay, chot_luc: now, tong_chenh_lech: 0, trang_thai: 'da_chot' });
  }
  if (!c) { ct.doi_soat_id = ds.id; c = themDong_('DoiSoat_ChiTiet', ct); }
  vt.cs = [csCongKhai_(ds, c)];
}
function actCsSet_(me, p, vt) { idHopLe_(p.id); ghiChot_(me, p, vt); }
function actCsDel_(me, p, vt) {
  var ds = tim_('DoiSoat', p.id);
  if (!ds || ds.nguoi_id !== me.id) throw loiHopLe_('Không tìm thấy điểm chốt của bạn.');
  if (ds.trang_thai !== 'da_chot') { vt.cs_xoa = [p.id]; return; }
  suaDong_('DoiSoat', ds, { trang_thai: 'huy' });
  vt.cs_xoa = [p.id];
}
// Bản cũ có thể gom nhiều tài khoản trong một lần đối soát: tách mỗi tài khoản thành một điểm chốt riêng
function tachDoiSoat_() {
  var cts = dong_('DoiSoat_ChiTiet'), cnt = {}, seen = {}, n = 0;
  cts.forEach(function (c) { cnt[c.doi_soat_id] = (cnt[c.doi_soat_id] || 0) + 1; });
  cts.forEach(function (c) {
    if (cnt[c.doi_soat_id] < 2) return;
    if (!seen[c.doi_soat_id]) { seen[c.doi_soat_id] = 1; return; }
    var d = tim_('DoiSoat', c.doi_soat_id); if (!d) return;
    var id = 'd' + Date.now().toString(36) + (n++).toString(36) + Math.random().toString(36).slice(2, 5);
    themDong_('DoiSoat', { id: id, nguoi_id: d.nguoi_id, ngay_chot: d.ngay_chot, chot_luc: d.chot_luc, tong_chenh_lech: 0, trang_thai: d.trang_thai });
    suaDong_('DoiSoat_ChiTiet', c, { doi_soat_id: id });
  });
}

// ====== ĐIỀU PHỐI ======
var HANH_DONG_ = {
  'tx.add': actTxAdd_, 'tx.edit': actTxEdit_, 'tx.del': actTxDel_,
  'cn.add': actCnAdd_, 'cn.confirm': actCnConfirm_, 'cn.cancel': actCnCancel_, 'cn.receive': actCnReceive_, 'cn.sync': actCnSync_,
  'tk.add': actTkAdd_, 'tk.addMain': actTkAddMain_, 'tk.rename': actTkRename_, 'tk.hide': actTkHide_, 'tk.del': actTkDel_, 'tk.set': actTkSet_, 'tk.move': actTkMove_,
  'dm.add': actDmAdd_, 'dm.rename': actDmRename_, 'dm.hide': actDmHide_, 'dm.del': actDmDel_, 'dm.set': actDmSet_, 'dm.move': actDmMove_,
  'tg.set': actTgSet_, 'user.rename': actUserRename_, 'key.reset': actKeyReset_,
  'cs.set': actCsSet_, 'cs.del': actCsDel_
};

function xuLy_(req) {
  DB_ = {}; SS_ = null;
  var me = nguoiTuMa_(req && req.k);
  if (!me) throw Loi_('auth', 'Mã bí mật không đúng hoặc đã bị đổi. Hãy mở lại bằng link riêng mới.');
  var a = req.a, p = req.p || {};
  if (a === 'boot') { tuTaoMau_(); return actBoot_(me); }
  if (a === 'bc.net') return actBcNet_(me, p);
  var fn = HANH_DONG_[a];
  if (!fn) throw loiHopLe_('Hành động không hợp lệ.');
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    DB_ = {};
    me = nguoiTuMa_(req.k) || me;
    var vt = {};
    fn(me, p, vt);
    return { patch: vt };
  } finally {
    lock.releaseLock();
  }
}

// Sheet trống thì tự tạo mẫu; đã có dữ liệu thì chỉ đọc, không tạo thêm
function tuTaoMau_() {
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    DB_ = {};
    if (!dong_('DanhMuc').length) seedDanhMuc_();
    if (!dong_('TaiKhoan').length) seedTaiKhoan_();
    if (!dong_('TyGia').length) themDong_('TyGia', { ngay: homNay_(), tien_te: 'USD', kvnd_moi_don_vi: TY_GIA_USD_BAN_DAU });
    tachDoiSoat_();
  } finally { lock.releaseLock(); }
  DB_ = {};
}

function doPost(e) {
  var res;
  try {
    var req = JSON.parse(e.postData.contents);
    res = { ok: true, d: xuLy_(req) };
  } catch (err) {
    res = { ok: false, e: err.ma ? err.message : 'Lỗi máy chủ: ' + err.message, c: err.ma || 'server' };
  }
  return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return ContentService.createTextOutput(JSON.stringify({ ok: true, app: 'chi-tieu-gia-dinh', v: PHIEN_BAN }))
    .setMimeType(ContentService.MimeType.JSON);
}

// ====== CÀI ĐẶT BAN ĐẦU (chạy một lần từ trình soạn thảo Apps Script) ======
function dungTieuDe_(ss, ten) {
  var cols = SHEETS[ten];
  var sh = ss.getSheetByName(ten) || ss.insertSheet(ten);
  sh.getRange(1, 1, 1, cols.length).setNumberFormat('@').setValues([cols]).setFontWeight('bold');
  sh.setFrozenRows(1);
  for (var i = 0; i < cols.length; i++) {
    if (!NUM_COLS[cols[i]]) sh.getRange(1, i + 1, sh.getMaxRows(), 1).setNumberFormat('@');
  }
  return sh;
}
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  PropertiesService.getScriptProperties().setProperty('SS_ID', ss.getId());
  SS_ = ss; DB_ = {};
  ss.setSpreadsheetTimeZone(MUI_GIO);

  Object.keys(SHEETS).forEach(function (ten) { dungTieuDe_(ss, ten); });
  ['Sheet1', 'Trang tính1'].forEach(function (n) {
    var sh = ss.getSheetByName(n);
    if (sh && ss.getSheets().length > 1 && sh.getLastRow() <= 1 && sh.getLastColumn() <= 1) ss.deleteSheet(sh);
  });
  DB_ = {};

  var thongBao = [];
  var users = dong_('NguoiDung');
  if (!users.length) {
    NGUOI_DUNG_BAN_DAU.forEach(function (ten, i) {
      var ma = taoMa_();
      themDong_('NguoiDung', { id: 'u' + (i + 1), ten: ten, ma_bi_mat_bam: bam_(ma), trang_thai: 'hoat_dong' });
      thongBao.push('MÃ BÍ MẬT của "' + ten + '": ' + ma);
    });
  }
  if (!dong_('DanhMuc').length) seedDanhMuc_();
  if (!dong_('TaiKhoan').length) seedTaiKhoan_();
  if (!dong_('TyGia').length) themDong_('TyGia', { ngay: homNay_(), tien_te: 'USD', kvnd_moi_don_vi: TY_GIA_USD_BAN_DAU });

  Logger.log('=== SETUP XONG ===');
  thongBao.forEach(function (m) { Logger.log(m); });
  if (thongBao.length) Logger.log('Mã chỉ hiện một lần. Link riêng = địa chỉ trang web + #k= + mã. Xem HUONG_DAN.md.');
  return thongBao;
}

function seedDanhMuc_() {
  var thu = [['luong', 'Lương thưởng'], ['taisan', 'Thu từ tài sản'], ['phu', 'Thu nhập phụ'], ['tang', 'Được cho, tặng'], ['khac', 'Thu khác']];
  var chi = [['thietyeu', 'Thiết yếu'], ['tichluy', 'Tích lũy'], ['hoc', 'Học hỏi'], ['huongthu', 'Hưởng thụ'], ['chodi', 'Cho đi'], ['taichinh', 'Tài chính']];
  thu.forEach(function (g, i) {
    themDong_('DanhMuc', { id: 'c_thu_' + g[0], loai: 'thu', parent_id: '', ten: g[1], thu_tu: i + 1, an: 0, he_thong: 0, mau: i % 8 });
  });
  chi.forEach(function (g, i) {
    themDong_('DanhMuc', { id: 'c_chi_' + g[0], loai: 'chi', parent_id: '', ten: g[1], thu_tu: i + 1, an: 0, he_thong: 0, mau: i % 8 });
  });
  themDong_('DanhMuc', { id: 'c_sys_chi_chua_ro', loai: 'chi', parent_id: '', ten: 'Chi chưa rõ', thu_tu: 9001, an: 0, he_thong: 1, mau: null });
  themDong_('DanhMuc', { id: 'c_sys_thu_chua_ro', loai: 'thu', parent_id: '', ten: 'Thu chưa rõ', thu_tu: 9002, an: 0, he_thong: 1, mau: null });
}

function seedTaiKhoan_() {
  function them(id, parent, ten, phia, tien, md, tt) {
    themDong_('TaiKhoan', { id: id, parent_id: parent, nguoi_id: '', phia: phia, ten: ten, tien_te: tien, chenh_lech_mac_dinh: md, trang_thai: 'mo', thu_tu: tt });
  }
  them('g_tienmat', '', 'Tiền mặt', 'tai_san', '', 'chi_chua_ro', 1);
  them('g_nganhang', '', 'Ngân hàng, ví', 'tai_san', '', 'chi_chua_ro', 2);
  them('a_vnd', 'g_tienmat', 'VND', 'tai_san', 'VND', '', 1);
  them('a_usd', 'g_tienmat', 'USD', 'tai_san', 'USD', '', 2);
  them('a_vcb', 'g_nganhang', 'VCB', 'tai_san', 'VND', '', 1);
  them('a_acb', 'g_nganhang', 'ACB', 'tai_san', 'VND', '', 2);
}

// Tạo lại mã bí mật khi mất link (chạy trong trình soạn thảo, xem Nhật ký thực thi)
function taoLaiMaNguoi1() { return taoLaiMa_('u1'); }
function taoLaiMaNguoi2() { return taoLaiMa_('u2'); }
function taoLaiMa_(uid) {
  SS_ = null; DB_ = {};
  var u = tim_('NguoiDung', uid);
  if (!u) throw new Error('Không có người dùng ' + uid);
  var ma = taoMa_();
  suaDong_('NguoiDung', u, { ma_bi_mat_bam: bam_(ma), trang_thai: 'hoat_dong' });
  Logger.log('MÃ MỚI của "' + u.ten + '": ' + ma);
  return ma;
}

// ====== NÂNG CẤP TỪ BẢN 1.0 (chạy một lần trong trình soạn thảo; chạy lại vẫn an toàn) ======
// - Thêm cột thu_tu (TaiKhoan) và mau (DanhMuc)
// - Gộp tài khoản con trùng tên của mỗi người thành một tài khoản dùng chung (giữ nguyên giao dịch)
// - Xóa nhóm chính mặc định còn trống và nhóm con mặc định chưa dùng, để danh sách gọn như bản mới
function ghiLaiBang_(ten, rows) {
  var t = bang_t_(ten), n = SHEETS[ten].length;
  var last = t.sh.getLastRow();
  if (last > 1) t.sh.getRange(2, 1, last - 1, n).clearContent();
  if (rows.length) t.sh.getRange(2, 1, rows.length, n).setValues(rows.map(function (r) { return doiTuongThanhDong_(ten, r); }));
  delete DB_[ten];
}
function doiThamChieu_(ten, cols, map) {
  dong_(ten).forEach(function (r) {
    var vt = {}, co = false;
    cols.forEach(function (c) { if (r[c] && map[r[c]]) { vt[c] = map[r[c]]; co = true; } });
    if (co) suaDong_(ten, r, vt);
  });
}
function nangCap() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  PropertiesService.getScriptProperties().setProperty('SS_ID', ss.getId());
  SS_ = ss; DB_ = {};
  dungTieuDe_(ss, 'TaiKhoan'); dungTieuDe_(ss, 'DanhMuc');
  DB_ = {};
  var log = [];

  // 1) Gộp tài khoản con trùng (cùng nhóm, cùng tên, cùng tiền tệ)
  var canon = {}, map = {}, bo = {};
  var tks = dong_('TaiKhoan');
  tks.forEach(function (a) {
    if (!a.parent_id) return;
    var key = a.parent_id + '|' + a.tien_te + '|' + a.ten.toLowerCase();
    if (!canon[key]) { canon[key] = a; return; }
    map[a.id] = canon[key].id; bo[a.id] = 1;
    if (a.trang_thai === 'mo' && canon[key].trang_thai !== 'mo') canon[key].trang_thai = 'mo';
    log.push('Gộp "' + a.ten + '" (' + a.id + ') vào ' + canon[key].id);
  });
  if (Object.keys(map).length) {
    doiThamChieu_('SoGiaoDich', ['tai_khoan_id', 'tai_khoan_den_id'], map);
    doiThamChieu_('ChuyenNoiBo', ['tu_tai_khoan_id', 'den_tai_khoan_id'], map);
    doiThamChieu_('DoiSoat_ChiTiet', ['tai_khoan_id'], map);
  }

  // 2) Dọn nhóm chính mặc định còn trống
  var macDinhRong = { g_tietkiem: 1, g_chungkhoan: 1, g_dautu: 1, g_chovay: 1, g_vayngoai: 1, g_thetindung: 1 };
  var giu = tks.filter(function (a) { return !bo[a.id]; });
  giu = giu.filter(function (a) {
    if (a.parent_id || !macDinhRong[a.id]) return true;
    var coCon = giu.some(function (x) { return x.parent_id === a.id; });
    if (coCon || tkDaDung_(a.id)) return true;
    log.push('Bỏ nhóm trống "' + a.ten + '"');
    return false;
  });
  // 3) Thứ tự + bỏ chủ sở hữu
  var nhom = {};
  giu.forEach(function (a) { a.nguoi_id = ''; var k = a.parent_id || ''; (nhom[k] = nhom[k] || []).push(a); });
  Object.keys(nhom).forEach(function (k) { sapTheoThuTu_(nhom[k]).forEach(function (a, i) { a.thu_tu = i + 1; }); });
  ghiLaiBang_('TaiKhoan', giu);

  // 4) Danh mục: bỏ nhóm con mặc định chưa dùng, đánh lại thứ tự, gán màu
  var dms = dong_('DanhMuc'), dung = {};
  dong_('SoGiaoDich').forEach(function (t) { if (t.danh_muc_id) dung[t.danh_muc_id] = 1; });
  var dgiu = dms.filter(function (d) {
    if (d.parent_id && !d.he_thong && /^c_(thu|chi)_[a-z]+_\d+$/.test(d.id) && !dung[d.id]) {
      log.push('Bỏ nhóm con mặc định "' + d.ten + '"');
      return false;
    }
    return true;
  });
  var dn = {};
  dgiu.forEach(function (d) {
    if (d.he_thong) { d.thu_tu = d.loai === 'chi' ? 9001 : 9002; return; }
    var k = d.loai + '|' + (d.parent_id || '');
    (dn[k] = dn[k] || []).push(d);
  });
  Object.keys(dn).forEach(function (k) {
    sapTheoThuTu_(dn[k]).forEach(function (d, i) {
      d.thu_tu = i + 1;
      if (d.parent_id) d.mau = null;
      else if (d.mau === null || d.mau === undefined) d.mau = i % 8;
    });
  });
  ghiLaiBang_('DanhMuc', dgiu);

  log.push('XONG. Tài khoản hiện có:');
  var tt = dong_('TaiKhoan');
  sapTheoThuTu_(tt.filter(function (a) { return !a.parent_id; })).forEach(function (m) {
    log.push('  ' + m.ten + ': ' + sapTheoThuTu_(tt.filter(function (a) { return a.parent_id === m.id; })).map(function (a) { return a.ten + (a.tien_te === 'USD' ? ' (USD)' : ''); }).join(', '));
  });
  log.forEach(function (m) { Logger.log(m); });
  return log;
}
