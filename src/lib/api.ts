import {
  BcNetData,
  BootData,
  PatchPayload,
  Transaction,
} from '../types';
import { nid, r1, r2, today } from './format';

declare global {
  interface Window {
    CTGD?: { api?: string };
  }
}

export const LS = {
  get<T>(k: string, d: T): T {
    try {
      const v = localStorage.getItem(k);
      return v == null ? d : (JSON.parse(v) as T);
    } catch {
      return d;
    }
  },
  set(k: string, v: unknown) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {
      // ignore storage quota errors
    }
  },
  raw(k: string): string | null {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  setRaw(k: string, v: string) {
    try {
      localStorage.setItem(k, v);
    } catch {
      // ignore
    }
  },
  del(k: string) {
    try {
      localStorage.removeItem(k);
    } catch {
      // ignore
    }
  },
};

export interface ApiError {
  net?: boolean;
  srv?: boolean;
  c?: string;
  e: string;
}

export function getApiUrl(): string {
  return (window.CTGD && window.CTGD.api ? window.CTGD.api.trim() : '');
}

export async function callApi<T = any>(
  key: string,
  action: string,
  payload?: Record<string, any>
): Promise<T> {
  const url = getApiUrl();
  if (!url) {
    throw {
      srv: true,
      c: 'cfg',
      e: 'Chưa cấu hình địa chỉ máy chủ (config.js).',
    } as ApiError;
  }
  const ctrl = new AbortController();
  const tm = setTimeout(() => ctrl.abort(), 30000);
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ k: key, a: action, p: payload }),
      signal: ctrl.signal,
      redirect: 'follow',
    });
  } catch (err: any) {
    throw { net: true, e: err?.message || 'Lỗi mạng' } as ApiError;
  } finally {
    clearTimeout(tm);
  }
  let j: { ok: boolean; d: T; c?: string; e?: string };
  try {
    j = await res.json();
  } catch {
    throw { net: true, e: 'Phản hồi máy chủ không hợp lệ' } as ApiError;
  }
  if (!j.ok) {
    throw { srv: true, c: j.c, e: j.e || 'Lỗi máy chủ' } as ApiError;
  }
  return j.d;
}

export function applyPatch(D: BootData, pt?: PatchPayload | null): BootData {
  if (!pt) return D;
  const next: BootData = {
    ...D,
    gd: D.gd.slice(),
    cn: D.cn.slice(),
    tk: D.tk.slice(),
    dm: D.dm.slice(),
    cs: (D.cs || []).slice(),
    tg: D.tg.slice(),
    users: D.users.slice(),
    dung: {
      tk: (D.dung?.tk || []).slice(),
      dm: (D.dung?.dm || []).slice(),
    },
    me: { ...D.me },
  };

  const upsert = <T extends { id: string }>(arr: T[], row: T) => {
    const i = arr.findIndex((x) => x.id === row.id);
    if (i >= 0) arr[i] = row;
    else arr.push(row);
  };

  const markTkUsed = (id?: string) => {
    if (id && !next.dung.tk.includes(id)) next.dung.tk.push(id);
  };
  const markDmUsed = (id?: string) => {
    if (id && !next.dung.dm.includes(id)) next.dung.dm.push(id);
  };

  (pt.SoGiaoDich || []).forEach((r) => {
    upsert(next.gd, r);
    markTkUsed(r.tai_khoan_id);
    markTkUsed(r.tai_khoan_den_id);
    markDmUsed(r.danh_muc_id);
  });
  (pt.ChuyenNoiBo || []).forEach((r) => {
    upsert(next.cn, r);
    markTkUsed(r.tu_tai_khoan_id);
    markTkUsed(r.den_tai_khoan_id);
  });
  (pt.TaiKhoan || []).forEach((r) => upsert(next.tk, r));
  (pt.DanhMuc || []).forEach((r) => upsert(next.dm, r));
  (pt.cs || []).forEach((r) => upsert(next.cs, r));
  (pt.cs_xoa || []).forEach((id) => {
    next.cs = next.cs.filter((r) => r.id !== id);
  });
  (pt.TyGia || []).forEach((r) => next.tg.push(r));
  (pt.NguoiDung || []).forEach((r) => {
    const idx = next.users.findIndex((x) => x.id === r.id);
    if (idx >= 0) next.users[idx] = { ...next.users[idx], ten: r.ten };
    if (r.id === next.me.id) next.me.ten = r.ten;
  });
  (pt.xoa || []).forEach((x) => {
    if (x.bang === 'TaiKhoan') next.tk = next.tk.filter((r) => r.id !== x.id);
    else next.dm = next.dm.filter((r) => r.id !== x.id);
  });

  return next;
}

// Dữ liệu mẫu dùng thử khi mở app chưa có link #k= (không gọi mạng)
export function createDemoBootData(): BootData {
  const t = today();
  const y = new Date(Date.parse(t) - 864e5).toISOString().slice(0, 10);
  const d2 = new Date(Date.parse(t) - 2 * 864e5).toISOString().slice(0, 10);
  const d5 = new Date(Date.parse(t) - 5 * 864e5).toISOString().slice(0, 10);

  return {
    me: { id: 'u1', ten: 'Tùng' },
    users: [
      { id: 'u1', ten: 'Tùng', trang_thai: 'hoat_dong' },
      { id: 'u2', ten: 'Hà', trang_thai: 'hoat_dong' },
    ],
    dm: [
      { id: 'c_thu_luong', loai: 'thu', parent_id: '', ten: 'Lương thưởng', thu_tu: 1, an: 0, he_thong: 0, mau: 3 },
      { id: 'c_thu_phu', loai: 'thu', parent_id: '', ten: 'Thu nhập phụ', thu_tu: 2, an: 0, he_thong: 0, mau: 6 },
      { id: 'c_thu_taisan', loai: 'thu', parent_id: '', ten: 'Thu từ tài sản', thu_tu: 3, an: 0, he_thong: 0, mau: 2 },
      { id: 'c_chi_thietyeu', loai: 'chi', parent_id: '', ten: 'Thiết yếu', thu_tu: 1, an: 0, he_thong: 0, mau: 0 },
      { id: 'c_chi_anuong', loai: 'chi', parent_id: 'c_chi_thietyeu', ten: 'Ăn uống', thu_tu: 1, an: 0, he_thong: 0, mau: null },
      { id: 'c_chi_nhacua', loai: 'chi', parent_id: 'c_chi_thietyeu', ten: 'Điện nước & Nhà', thu_tu: 2, an: 0, he_thong: 0, mau: null },
      { id: 'c_chi_huongthu', loai: 'chi', parent_id: '', ten: 'Hưởng thụ', thu_tu: 2, an: 0, he_thong: 0, mau: 4 },
      { id: 'c_chi_hoc', loai: 'chi', parent_id: '', ten: 'Học hỏi', thu_tu: 3, an: 0, he_thong: 0, mau: 5 },
      { id: 'c_chi_tichluy', loai: 'chi', parent_id: '', ten: 'Tích lũy', thu_tu: 4, an: 0, he_thong: 0, mau: 1 },
      { id: 'c_sys_chi_chua_ro', loai: 'chi', parent_id: '', ten: 'Chi chưa rõ', thu_tu: 9001, an: 0, he_thong: 1, mau: null },
      { id: 'c_sys_thu_chua_ro', loai: 'thu', parent_id: '', ten: 'Thu chưa rõ', thu_tu: 9002, an: 0, he_thong: 1, mau: null },
    ],
    tk: [
      { id: 'g_tienmat', parent_id: '', nguoi_id: '', phia: 'tai_san', ten: 'Tiền mặt', tien_te: '', chenh_lech_mac_dinh: 'chi_chua_ro', trang_thai: 'mo', thu_tu: 1 },
      { id: 'g_nganhang', parent_id: '', nguoi_id: '', phia: 'tai_san', ten: 'Ngân hàng, ví', tien_te: '', chenh_lech_mac_dinh: 'chi_chua_ro', trang_thai: 'mo', thu_tu: 2 },
      { id: 'g_tietkiem', parent_id: '', nguoi_id: '', phia: 'tai_san', ten: 'Tiết kiệm', tien_te: '', chenh_lech_mac_dinh: 'lai_tiet_kiem', trang_thai: 'mo', thu_tu: 3 },
      { id: 'g_no', parent_id: '', nguoi_id: '', phia: 'no', ten: 'Thẻ tín dụng', tien_te: '', chenh_lech_mac_dinh: 'chi_chua_ro', trang_thai: 'mo', thu_tu: 4 },
      { id: 'a_vnd', parent_id: 'g_tienmat', nguoi_id: '', phia: 'tai_san', ten: 'Ví VND', tien_te: 'VND', chenh_lech_mac_dinh: '', trang_thai: 'mo', thu_tu: 1 },
      { id: 'a_usd', parent_id: 'g_tienmat', nguoi_id: '', phia: 'tai_san', ten: 'Ví USD', tien_te: 'USD', chenh_lech_mac_dinh: '', trang_thai: 'mo', thu_tu: 2 },
      { id: 'a_vcb', parent_id: 'g_nganhang', nguoi_id: '', phia: 'tai_san', ten: 'VCB', tien_te: 'VND', chenh_lech_mac_dinh: '', trang_thai: 'mo', thu_tu: 1 },
      { id: 'a_acb', parent_id: 'g_nganhang', nguoi_id: '', phia: 'tai_san', ten: 'ACB', tien_te: 'VND', chenh_lech_mac_dinh: '', trang_thai: 'mo', thu_tu: 2 },
      { id: 'a_tk1', parent_id: 'g_tietkiem', nguoi_id: '', phia: 'tai_san', ten: 'Sổ Online', tien_te: 'VND', chenh_lech_mac_dinh: '', trang_thai: 'mo', thu_tu: 1 },
      { id: 'a_visa', parent_id: 'g_no', nguoi_id: '', phia: 'no', ten: 'Visa Techcom', tien_te: 'VND', chenh_lech_mac_dinh: '', trang_thai: 'mo', thu_tu: 1 },
    ],
    tg: [{ ngay: d5, tien_te: 'USD', kvnd_moi_don_vi: 25.5 }],
    dung: {
      tk: ['a_vnd', 'a_vcb', 'a_acb', 'a_usd', 'a_visa'],
      dm: ['c_thu_luong', 'c_chi_anuong', 'c_chi_nhacua', 'c_chi_huongthu'],
    },
    gd: [
      {
        id: 't_demo_1',
        ngay: t,
        nguoi_id: 'u1',
        loai: 'chi',
        tai_khoan_id: 'a_vcb',
        tai_khoan_den_id: '',
        danh_muc_id: 'c_chi_anuong',
        so_tien_kvnd: 145,
        so_tien_nguyen_te: 145,
        so_tien_den: null,
        ghi_chu: 'Cơm trưa văn phòng',
        chuyen_id: '',
        doi_soat_id: '',
        la_dieu_chinh: 0,
        trang_thai: 'ok',
        tao_luc: new Date().toISOString(),
      },
      {
        id: 't_demo_2',
        ngay: t,
        nguoi_id: 'u2',
        loai: 'chi',
        tai_khoan_id: 'a_acb',
        tai_khoan_den_id: '',
        danh_muc_id: 'c_chi_anuong',
        so_tien_kvnd: 320,
        so_tien_nguyen_te: 320,
        so_tien_den: null,
        ghi_chu: 'Đi siêu thị cuối tuần',
        chuyen_id: '',
        doi_soat_id: '',
        la_dieu_chinh: 0,
        trang_thai: 'ok',
        tao_luc: new Date().toISOString(),
      },
      {
        id: 't_demo_3',
        ngay: y,
        nguoi_id: 'u1',
        loai: 'thu',
        tai_khoan_id: 'a_vcb',
        tai_khoan_den_id: '',
        danh_muc_id: 'c_thu_luong',
        so_tien_kvnd: 28500,
        so_tien_nguyen_te: 28500,
        so_tien_den: null,
        ghi_chu: 'Lương tháng',
        chuyen_id: '',
        doi_soat_id: '',
        la_dieu_chinh: 0,
        trang_thai: 'ok',
        tao_luc: new Date(Date.now() - 864e5).toISOString(),
      },
      {
        id: 't_demo_4',
        ngay: d2,
        nguoi_id: 'u1',
        loai: 'chi',
        tai_khoan_id: 'a_visa',
        tai_khoan_den_id: '',
        danh_muc_id: 'c_chi_huongthu',
        so_tien_kvnd: 890,
        so_tien_nguyen_te: 890,
        so_tien_den: null,
        ghi_chu: 'Xem phim & ăn tối',
        chuyen_id: '',
        doi_soat_id: '',
        la_dieu_chinh: 0,
        trang_thai: 'ok',
        tao_luc: new Date(Date.now() - 2 * 864e5).toISOString(),
      },
      {
        id: 't_demo_5',
        ngay: d5,
        nguoi_id: 'u1',
        loai: 'chi',
        tai_khoan_id: 'a_vcb',
        tai_khoan_den_id: '',
        danh_muc_id: 'c_chi_nhacua',
        so_tien_kvnd: 1650,
        so_tien_nguyen_te: 1650,
        so_tien_den: null,
        ghi_chu: 'Tiền điện & Internet',
        chuyen_id: '',
        doi_soat_id: '',
        la_dieu_chinh: 0,
        trang_thai: 'ok',
        tao_luc: new Date(Date.now() - 5 * 864e5).toISOString(),
      },
    ],
    cn: [
      {
        id: 'n_demo_1',
        ngay: t,
        tu_nguoi_id: 'u2',
        tu_tai_khoan_id: 'a_acb',
        den_nguoi_id: 'u1',
        den_tai_khoan_id: '',
        so_tien_kvnd: 1500,
        trang_thai: 'cho_xac_nhan',
        ly_do: '',
        ghi_chu: 'Góp tiền điện nước',
        cap_nhat_luc: new Date().toISOString(),
      },
    ],
    cs: [
      {
        id: 'd_demo_1',
        tai_khoan_id: 'a_vcb',
        ngay: d5,
        chot_luc: new Date(Date.now() - 5 * 864e5).toISOString(),
        so_nguyen_te: 10000,
        ty_gia: 1,
      },
      {
        id: 'd_demo_2',
        tai_khoan_id: 'a_vnd',
        ngay: d5,
        chot_luc: new Date(Date.now() - 5 * 864e5).toISOString(),
        so_nguyen_te: 1200,
        ty_gia: 1,
      },
      {
        id: 'd_demo_3',
        tai_khoan_id: 'a_vnd',
        ngay: y,
        chot_luc: new Date(Date.now() - 864e5).toISOString(),
        so_nguyen_te: 1150,
        ty_gia: 1,
      },
      {
        id: 'd_demo_4',
        tai_khoan_id: 'a_visa',
        ngay: d5,
        chot_luc: new Date(Date.now() - 5 * 864e5).toISOString(),
        so_nguyen_te: -1200,
        ty_gia: 1,
      },
    ],
    today: t,
    ver: '2.3',
  };
}

export function demoExecute(
  D: BootData,
  action: string,
  p: Record<string, any> = {}
): { patch?: PatchPayload; bc?: BcNetData; nextD: BootData } {
  const next: BootData = JSON.parse(JSON.stringify(D));
  const rate = next.tg.find((x) => x.tien_te === 'USD')?.kvnd_moi_don_vi || 25.5;
  const pt: PatchPayload = {};

  const getOpenAccsSorted = () => {
    const tt = (x: { thu_tu: number | null }) =>
      x.thu_tu === null || x.thu_tu === undefined ? 1e6 : x.thu_tu;
    const mains = next.tk
      .filter((a) => !a.parent_id)
      .sort((a, b) => tt(a) - tt(b));
    const out: BootData['tk'] = [];
    mains.forEach((m) => {
      out.push(
        ...next.tk
          .filter((a) => a.parent_id === m.id && a.trang_thai === 'mo')
          .sort((a, b) => tt(a) - tt(b))
      );
    });
    return out;
  };
  const getDefaultAcc = (onlyVnd = false) => {
    const open = getOpenAccsSorted();
    return (
      open.find((a) => a.phia === 'tai_san' && a.tien_te === 'VND') ||
      open.find((a) => a.tien_te === 'VND') ||
      (!onlyVnd ? open[0] : undefined)
    );
  };
  const getDefaultDm = (loai: 'chi' | 'thu') => {
    const tt = (x: { thu_tu: number | null }) =>
      x.thu_tu === null || x.thu_tu === undefined ? 1e6 : x.thu_tu;
    const tops = next.dm
      .filter((d) => d.loai === loai && !d.parent_id && !d.an && !d.he_thong)
      .sort((a, b) => tt(a) - tt(b));
    for (const top of tops) {
      const subs = next.dm
        .filter((d) => d.loai === loai && d.parent_id === top.id && !d.an && !d.he_thong)
        .sort((a, b) => tt(a) - tt(b));
      if (subs.length) return subs[0];
      return top;
    }
    return (
      next.dm.find((d) => d.loai === loai && !d.an && !d.he_thong) ||
      next.dm.find((d) => d.loai === loai)
    );
  };
  const toAccNative = (accObj: BootData['tk'][number] | undefined, kvnd: number) => {
    if (!accObj || accObj.tien_te !== 'USD') return r1(kvnd);
    return rate > 0 ? r2(kvnd / rate) : r2(kvnd);
  };

  if (action === 'tx.add') {
    const acc = next.tk.find((a) => a.id === p.tai_khoan_id);
    const n = Number(p.so_tien);
    const kvnd = acc?.tien_te === 'USD' ? r1(n * rate) : n;
    const txId = p.id || nid('t');
    const nowIso = new Date().toISOString();
    const txsToPatch: Transaction[] = [];
    let chuyenId = '';
    if (p.doi_tac_id && (p.loai === 'chi' || p.loai === 'thu')) {
      chuyenId = 'tc_' + txId;
      if (p.skip_notify) {
        pt.ChuyenNoiBo = [
          {
            id: chuyenId,
            ngay: p.ngay || today(),
            tu_nguoi_id: p.loai === 'chi' ? next.me.id : p.doi_tac_id,
            tu_tai_khoan_id: p.loai === 'chi' ? p.tai_khoan_id : '',
            den_nguoi_id: p.loai === 'thu' ? next.me.id : p.doi_tac_id,
            den_tai_khoan_id: p.loai === 'thu' ? p.tai_khoan_id : '',
            so_tien_kvnd: kvnd,
            trang_thai: 'da_xac_nhan',
            ly_do: `thu_chi|by:${next.me.id}|to:${p.doi_tac_id}|loai:${p.loai}|tx:${txId}|dm:${p.danh_muc_id || ''}`,
            ghi_chu: p.ghi_chu || '',
            cap_nhat_luc: nowIso,
          },
        ];
      } else {
        const bLoai = p.loai === 'chi' ? 'thu' : 'chi';
        const bAcc = getDefaultAcc(false);
        const bDm = getDefaultDm(bLoai);
        const bTxId = `${txId}-p`;
        if (bAcc && bDm) {
          txsToPatch.push({
            id: bTxId,
            ngay: p.ngay || today(),
            nguoi_id: p.doi_tac_id,
            loai: bLoai,
            tai_khoan_id: bAcc.id,
            tai_khoan_den_id: '',
            danh_muc_id: bDm.id,
            so_tien_nguyen_te: toAccNative(bAcc, kvnd),
            so_tien_kvnd: kvnd,
            so_tien_den: null,
            ghi_chu: p.ghi_chu || '',
            chuyen_id: chuyenId,
            doi_soat_id: '',
            la_dieu_chinh: 0,
            trang_thai: 'ok',
            tao_luc: nowIso,
          });
        }
        pt.ChuyenNoiBo = [
          {
            id: chuyenId,
            ngay: p.ngay || today(),
            tu_nguoi_id: p.loai === 'chi' ? next.me.id : p.doi_tac_id,
            tu_tai_khoan_id: p.loai === 'chi' ? p.tai_khoan_id : bAcc?.id || '',
            den_nguoi_id: p.loai === 'thu' ? next.me.id : p.doi_tac_id,
            den_tai_khoan_id: p.loai === 'thu' ? p.tai_khoan_id : bAcc?.id || '',
            so_tien_kvnd: kvnd,
            trang_thai: bAcc && bDm ? 'cho_doi_chieu' : 'cho_xac_nhan',
            ly_do:
              bAcc && bDm
                ? `info_add|by:${next.me.id}|to:${p.doi_tac_id}|loai:${bLoai}|acc:${bAcc.id}|dm:${bDm.id}|tx:${bTxId}`
                : `thu_chi|by:${next.me.id}|to:${p.doi_tac_id}|loai:${p.loai}|tx:${txId}|dm:${p.danh_muc_id || ''}`,
            ghi_chu: p.ghi_chu || '',
            cap_nhat_luc: nowIso,
          },
        ];
      }
    }
    const row: Transaction = {
      id: txId,
      ngay: p.ngay || today(),
      nguoi_id: next.me.id,
      loai: p.loai,
      tai_khoan_id: p.tai_khoan_id,
      tai_khoan_den_id: p.tai_khoan_den_id || '',
      danh_muc_id: p.danh_muc_id || '',
      so_tien_nguyen_te: n,
      so_tien_kvnd: kvnd,
      so_tien_den: p.so_tien_den ?? (p.loai === 'chuyen' ? n : null),
      ghi_chu: p.ghi_chu || '',
      chuyen_id: chuyenId,
      doi_soat_id: p.doi_soat_id || '',
      la_dieu_chinh: 0,
      trang_thai: 'ok',
      tao_luc: nowIso,
    };
    pt.SoGiaoDich = [row, ...txsToPatch];
  } else if (action === 'tx.edit') {
    const cur = next.gd.find((t) => t.id === p.id);
    if (cur) {
      const updated = { ...cur, ...p };
      if (p.so_tien !== undefined) {
        updated.so_tien_nguyen_te = Number(p.so_tien);
        const acc = next.tk.find((a) => a.id === updated.tai_khoan_id);
        updated.so_tien_kvnd =
          acc?.tien_te === 'USD'
            ? r1(updated.so_tien_nguyen_te * rate)
            : updated.so_tien_nguyen_te;
        if (updated.loai === 'chuyen' && p.so_tien_den === undefined) {
          const den = next.tk.find((a) => a.id === updated.tai_khoan_den_id);
          if (acc && den && acc.tien_te === den.tien_te) {
            updated.so_tien_den = updated.so_tien_nguyen_te;
          }
        }
      }
      const nowIso = new Date().toISOString();
      const extraTxs: Transaction[] = [];
      const changedShared =
        updated.ngay !== cur.ngay ||
        Math.abs((updated.so_tien_kvnd || 0) - (cur.so_tien_kvnd || 0)) >= 0.0051 ||
        (updated.ghi_chu || '') !== (cur.ghi_chu || '');

      if (cur.chuyen_id) {
        const cn = next.cn.find((x) => x.id === cur.chuyen_id);
        if (cn) {
          const isTc = cn.ly_do.startsWith('thu_chi|') || cn.id.startsWith('tc_');
          const otherId =
            cn.tu_nguoi_id === next.me.id ? cn.den_nguoi_id : cn.tu_nguoi_id;
          const partnerTxs = next.gd.filter(
            (x) =>
              x.chuyen_id === cn.id &&
              x.nguoi_id === otherId &&
              x.trang_thai === 'ok'
          );

          if (isTc && p.doi_tac_id === '') {
            updated.chuyen_id = '';
            partnerTxs.forEach((ptTx) => {
              extraTxs.push({ ...ptTx, trang_thai: 'huy' });
            });
            pt.ChuyenNoiBo = [
              {
                ...cn,
                trang_thai: partnerTxs.length ? 'cho_doi_chieu' : 'da_huy',
                ly_do: partnerTxs.length
                  ? `info_del|by:${next.me.id}|to:${otherId}|cu:${cur.so_tien_kvnd}|acc:${partnerTxs[0].tai_khoan_id}|tx:${partnerTxs[0].id}`
                  : 'Đã bỏ liên kết',
                cap_nhat_luc: nowIso,
              },
            ];
          } else {
            const nextCn = {
              ...cn,
              ngay: updated.ngay,
              so_tien_kvnd: updated.so_tien_kvnd,
              ghi_chu: updated.ghi_chu,
              cap_nhat_luc: nowIso,
            };
            if (cur.loai === 'chuyen_di' || cur.loai === 'chi') {
              nextCn.tu_tai_khoan_id = updated.tai_khoan_id;
            } else {
              nextCn.den_tai_khoan_id = updated.tai_khoan_id;
            }
            if (partnerTxs.length && changedShared) {
              partnerTxs.forEach((ptTx) => {
                const ptAcc = next.tk.find((a) => a.id === ptTx.tai_khoan_id);
                extraTxs.push({
                  ...ptTx,
                  ngay: updated.ngay,
                  so_tien_kvnd: updated.so_tien_kvnd,
                  so_tien_nguyen_te: toAccNative(ptAcc, updated.so_tien_kvnd),
                  ghi_chu: updated.ghi_chu,
                });
              });
              nextCn.trang_thai = 'cho_doi_chieu';
              nextCn.ly_do = `info_edit|by:${next.me.id}|to:${otherId}|cu:${cn.so_tien_kvnd}|moi:${updated.so_tien_kvnd}|acc:${partnerTxs[0].tai_khoan_id}|tx:${partnerTxs[0].id}`;
            }
            pt.ChuyenNoiBo = [nextCn];
          }
        }
      } else if (p.doi_tac_id && (cur.loai === 'chi' || cur.loai === 'thu')) {
        const cnId = 'tc_' + cur.id;
        updated.chuyen_id = cnId;
        const bLoai = cur.loai === 'chi' ? 'thu' : 'chi';
        const bAcc = getDefaultAcc(false);
        const bDm = getDefaultDm(bLoai);
        const bTxId = `${cur.id}-p`;
        if (bAcc && bDm) {
          extraTxs.push({
            id: bTxId,
            ngay: updated.ngay,
            nguoi_id: p.doi_tac_id,
            loai: bLoai,
            tai_khoan_id: bAcc.id,
            tai_khoan_den_id: '',
            danh_muc_id: bDm.id,
            so_tien_nguyen_te: toAccNative(bAcc, updated.so_tien_kvnd),
            so_tien_kvnd: updated.so_tien_kvnd,
            so_tien_den: null,
            ghi_chu: updated.ghi_chu,
            chuyen_id: cnId,
            doi_soat_id: '',
            la_dieu_chinh: 0,
            trang_thai: 'ok',
            tao_luc: nowIso,
          });
        }
        pt.ChuyenNoiBo = [
          {
            id: cnId,
            ngay: updated.ngay,
            tu_nguoi_id: cur.loai === 'chi' ? next.me.id : p.doi_tac_id,
            tu_tai_khoan_id: cur.loai === 'chi' ? updated.tai_khoan_id : bAcc?.id || '',
            den_nguoi_id: cur.loai === 'thu' ? next.me.id : p.doi_tac_id,
            den_tai_khoan_id: cur.loai === 'thu' ? updated.tai_khoan_id : bAcc?.id || '',
            so_tien_kvnd: updated.so_tien_kvnd,
            trang_thai: bAcc && bDm ? 'cho_doi_chieu' : 'cho_xac_nhan',
            ly_do:
              bAcc && bDm
                ? `info_add|by:${next.me.id}|to:${p.doi_tac_id}|loai:${bLoai}|acc:${bAcc.id}|dm:${bDm.id}|tx:${bTxId}`
                : `thu_chi|by:${next.me.id}|to:${p.doi_tac_id}|loai:${cur.loai}|tx:${cur.id}|dm:${updated.danh_muc_id}`,
            ghi_chu: updated.ghi_chu,
            cap_nhat_luc: nowIso,
          },
        ];
      }
      pt.SoGiaoDich = [updated, ...extraTxs];
    }
  } else if (action === 'tx.del') {
    const cur = next.gd.find((t) => t.id === p.id);
    if (cur) {
      const extraTxs: Transaction[] = [];
      if (cur.chuyen_id) {
        const cn = next.cn.find((x) => x.id === cur.chuyen_id);
        if (cn && cn.trang_thai !== 'da_huy') {
          const otherId =
            cn.tu_nguoi_id === next.me.id ? cn.den_nguoi_id : cn.tu_nguoi_id;
          const partnerTxs = next.gd.filter(
            (x) =>
              x.chuyen_id === cn.id &&
              x.nguoi_id === otherId &&
              x.trang_thai === 'ok'
          );
          if (partnerTxs.length) {
            partnerTxs.forEach((ptTx) => {
              extraTxs.push({ ...ptTx, trang_thai: 'huy' });
            });
            pt.ChuyenNoiBo = [
              {
                ...cn,
                trang_thai: 'cho_doi_chieu',
                ly_do: `info_del|by:${next.me.id}|to:${otherId}|cu:${cur.so_tien_kvnd}|acc:${partnerTxs[0].tai_khoan_id}|tx:${partnerTxs[0].id}`,
                cap_nhat_luc: new Date().toISOString(),
              },
            ];
          } else {
            pt.ChuyenNoiBo = [
              {
                ...cn,
                trang_thai: 'da_huy',
                ly_do: 'Người tạo đã hủy',
                cap_nhat_luc: new Date().toISOString(),
              },
            ];
          }
        }
      }
      pt.SoGiaoDich = [{ ...cur, trang_thai: 'huy' }, ...extraTxs];
    }
  } else if (action === 'cs.set') {
    const acc = next.tk.find((a) => a.id === p.tai_khoan_id);
    if (acc) {
      const nat =
        (acc.phia === 'no' ? -1 : 1) *
        (acc.tien_te === 'USD' ? r2(p.so_du) : r1(p.so_du));
      const existing = next.cs.find((c) => c.id === p.id);
      pt.cs = [
        {
          id: p.id,
          tai_khoan_id: acc.id,
          ngay: p.ngay,
          chot_luc: existing?.chot_luc || new Date().toISOString(),
          so_nguyen_te: nat,
          ty_gia: acc.tien_te === 'USD' ? rate : 1,
        },
      ];
    }
  } else if (action === 'cs.del') {
    pt.cs_xoa = [p.id];
  } else if (action === 'cn.add') {
    const n = r1(Number(p.so_tien));
    const match = next.cn.find(
      (ex) =>
        ex.trang_thai === 'cho_xac_nhan' &&
        ex.tu_nguoi_id === next.me.id &&
        ex.den_nguoi_id === p.den_nguoi_id &&
        !ex.tu_tai_khoan_id &&
        !!ex.den_tai_khoan_id &&
        ex.ngay === p.ngay &&
        Math.abs((ex.so_tien_kvnd || 0) - n) < 0.0051
    );
    if (match) {
      return demoExecute(D, 'cn.confirm', {
        id: match.id,
        tai_khoan_id: p.tu_tai_khoan_id,
      });
    }
    const nowIso = new Date().toISOString();
    const bAcc = !p.skip_notify ? getDefaultAcc(true) : undefined;
    const cnRow = {
      id: p.id,
      ngay: p.ngay,
      tu_nguoi_id: next.me.id,
      tu_tai_khoan_id: p.tu_tai_khoan_id,
      den_nguoi_id: p.den_nguoi_id,
      den_tai_khoan_id: bAcc ? bAcc.id : '',
      so_tien_kvnd: n,
      trang_thai: (p.skip_notify
        ? 'da_xac_nhan'
        : bAcc
        ? 'cho_doi_chieu'
        : 'cho_xac_nhan') as 'da_xac_nhan' | 'cho_doi_chieu' | 'cho_xac_nhan',
      ly_do:
        !p.skip_notify && bAcc
          ? `info_add|by:${next.me.id}|to:${p.den_nguoi_id}|loai:chuyen_den|acc:${bAcc.id}|tx:${p.id}-n`
          : '',
      ghi_chu: p.ghi_chu || '',
      cap_nhat_luc: nowIso,
    };
    const txRow: Transaction = {
      id: p.id + '-d',
      ngay: p.ngay,
      nguoi_id: next.me.id,
      loai: 'chuyen_di',
      tai_khoan_id: p.tu_tai_khoan_id,
      tai_khoan_den_id: '',
      danh_muc_id: '',
      so_tien_kvnd: n,
      so_tien_nguyen_te: n,
      so_tien_den: null,
      ghi_chu: cnRow.ghi_chu,
      chuyen_id: p.id,
      doi_soat_id: '',
      la_dieu_chinh: 0,
      trang_thai: 'ok',
      tao_luc: nowIso,
    };
    const txs: Transaction[] = [txRow];
    if (!p.skip_notify && bAcc) {
      txs.push({
        id: p.id + '-n',
        ngay: p.ngay,
        nguoi_id: p.den_nguoi_id,
        loai: 'chuyen_den',
        tai_khoan_id: bAcc.id,
        tai_khoan_den_id: '',
        danh_muc_id: '',
        so_tien_kvnd: n,
        so_tien_nguyen_te: n,
        so_tien_den: null,
        ghi_chu: cnRow.ghi_chu,
        chuyen_id: p.id,
        doi_soat_id: '',
        la_dieu_chinh: 0,
        trang_thai: 'ok',
        tao_luc: nowIso,
      });
    }
    pt.ChuyenNoiBo = [cnRow];
    pt.SoGiaoDich = txs;
  } else if (action === 'cn.confirm') {
    const cn = next.cn.find((x) => x.id === p.id);
    if (cn) {
      const isDen = cn.den_nguoi_id === next.me.id;
      const isTc = cn.ly_do.startsWith('thu_chi|') || cn.id.startsWith('tc_');
      const accId = p.den_tai_khoan_id || p.tai_khoan_id;
      pt.ChuyenNoiBo = [
        {
          ...cn,
          ...(isDen ? { den_tai_khoan_id: accId } : { tu_tai_khoan_id: accId }),
          trang_thai: 'da_xac_nhan',
          ly_do: isTc ? cn.ly_do : '',
          cap_nhat_luc: new Date().toISOString(),
        },
      ];
      pt.SoGiaoDich = [
        {
          id: cn.id + (isDen ? '-n' : '-d'),
          ngay: cn.ngay || today(),
          nguoi_id: next.me.id,
          loai: isDen ? 'chuyen_den' : 'chuyen_di',
          tai_khoan_id: accId,
          tai_khoan_den_id: '',
          danh_muc_id: '',
          so_tien_kvnd: cn.so_tien_kvnd,
          so_tien_nguyen_te: cn.so_tien_kvnd,
          so_tien_den: null,
          ghi_chu: cn.ghi_chu,
          chuyen_id: cn.id,
          doi_soat_id: '',
          la_dieu_chinh: 0,
          trang_thai: 'ok',
          tao_luc: new Date().toISOString(),
        },
      ];
    }
  } else if (action === 'cn.receive') {
    const n = r1(Number(p.so_tien));
    const ngay = p.ngay || today();
    const match = next.cn.find(
      (ex) =>
        ex.trang_thai === 'cho_xac_nhan' &&
        ex.tu_nguoi_id === p.tu_nguoi_id &&
        ex.den_nguoi_id === next.me.id &&
        !!ex.tu_tai_khoan_id &&
        !ex.den_tai_khoan_id &&
        ex.ngay === ngay &&
        Math.abs((ex.so_tien_kvnd || 0) - n) < 0.0051
    );
    if (match) {
      return demoExecute(D, 'cn.confirm', {
        id: match.id,
        den_tai_khoan_id: p.den_tai_khoan_id,
      });
    }
    const nowIso = new Date().toISOString();
    const bAcc = !p.skip_notify ? getDefaultAcc(true) : undefined;
    const cnRow = {
      id: p.id,
      ngay,
      tu_nguoi_id: p.tu_nguoi_id,
      tu_tai_khoan_id: bAcc ? bAcc.id : '',
      den_nguoi_id: next.me.id,
      den_tai_khoan_id: p.den_tai_khoan_id,
      so_tien_kvnd: n,
      trang_thai: (p.skip_notify
        ? 'da_xac_nhan'
        : bAcc
        ? 'cho_doi_chieu'
        : 'cho_xac_nhan') as 'da_xac_nhan' | 'cho_doi_chieu' | 'cho_xac_nhan',
      ly_do:
        !p.skip_notify && bAcc
          ? `info_add|by:${next.me.id}|to:${p.tu_nguoi_id}|loai:chuyen_di|acc:${bAcc.id}|tx:${p.id}-d`
          : '',
      ghi_chu: p.ghi_chu || '',
      cap_nhat_luc: nowIso,
    };
    const txRow: Transaction = {
      id: p.id + '-n',
      ngay,
      nguoi_id: next.me.id,
      loai: 'chuyen_den',
      tai_khoan_id: p.den_tai_khoan_id,
      tai_khoan_den_id: '',
      danh_muc_id: '',
      so_tien_kvnd: n,
      so_tien_nguyen_te: n,
      so_tien_den: null,
      ghi_chu: cnRow.ghi_chu,
      chuyen_id: p.id,
      doi_soat_id: '',
      la_dieu_chinh: 0,
      trang_thai: 'ok',
      tao_luc: nowIso,
    };
    const txs: Transaction[] = [txRow];
    if (!p.skip_notify && bAcc) {
      txs.push({
        id: p.id + '-d',
        ngay,
        nguoi_id: p.tu_nguoi_id,
        loai: 'chuyen_di',
        tai_khoan_id: bAcc.id,
        tai_khoan_den_id: '',
        danh_muc_id: '',
        so_tien_kvnd: n,
        so_tien_nguyen_te: n,
        so_tien_den: null,
        ghi_chu: cnRow.ghi_chu,
        chuyen_id: p.id,
        doi_soat_id: '',
        la_dieu_chinh: 0,
        trang_thai: 'ok',
        tao_luc: nowIso,
      });
    }
    pt.ChuyenNoiBo = [cnRow];
    pt.SoGiaoDich = txs;
  } else if (action === 'cn.sync') {
    const cn = next.cn.find((x) => x.id === p.id);
    if (cn) {
      const mode = p.mode || 'dismiss';
      const isTc = cn.ly_do.startsWith('thu_chi|') || cn.id.startsWith('tc_');
      const isInfo = cn.ly_do.startsWith('info_');
      const myTxs = next.gd.filter(
        (t) =>
          t.chuyen_id === cn.id &&
          t.nguoi_id === next.me.id &&
          t.trang_thai === 'ok'
      );
      const otherId =
        cn.tu_nguoi_id === next.me.id ? cn.den_nguoi_id : cn.tu_nguoi_id;
      const otherOk = next.gd.some(
        (t) =>
          t.chuyen_id === cn.id && t.nguoi_id === otherId && t.trang_thai === 'ok'
      );
      if (mode === 'apply') {
        pt.SoGiaoDich = myTxs.map((t) => ({
          ...t,
          ngay: cn.ngay,
          so_tien_kvnd: cn.so_tien_kvnd,
          so_tien_nguyen_te: cn.so_tien_kvnd,
          ghi_chu: cn.ghi_chu,
        }));
        pt.ChuyenNoiBo = [
          {
            ...cn,
            trang_thai: 'da_xac_nhan',
            ly_do: isInfo ? '' : isTc ? cn.ly_do : '',
            cap_nhat_luc: new Date().toISOString(),
          },
        ];
      } else if (mode === 'delete_mine') {
        pt.SoGiaoDich = myTxs.map((t) => ({ ...t, trang_thai: 'huy' as const }));
        pt.ChuyenNoiBo = [
          {
            ...cn,
            trang_thai: otherOk ? 'da_xac_nhan' : 'da_huy',
            ly_do: otherOk ? '' : 'Cả hai bên đã hủy',
            cap_nhat_luc: new Date().toISOString(),
          },
        ];
      } else {
        pt.ChuyenNoiBo = [
          {
            ...cn,
            trang_thai: otherOk || myTxs.length ? 'da_xac_nhan' : 'da_huy',
            ly_do: isInfo ? '' : isTc ? cn.ly_do : '',
            cap_nhat_luc: new Date().toISOString(),
          },
        ];
      }
    }
  } else if (action === 'cn.cancel') {
    const cn = next.cn.find((x) => x.id === p.id);
    if (cn) {
      const isTc = cn.ly_do.startsWith('thu_chi|') || cn.id.startsWith('tc_');
      if (isTc) {
        pt.ChuyenNoiBo = [
          {
            ...cn,
            trang_thai: 'da_xac_nhan',
            cap_nhat_luc: new Date().toISOString(),
          },
        ];
      } else {
        pt.ChuyenNoiBo = [
          {
            ...cn,
            trang_thai: 'da_huy',
            ly_do:
              cn.tu_nguoi_id === next.me.id
                ? 'Người gửi hủy'
                : 'Người nhận từ chối',
            cap_nhat_luc: new Date().toISOString(),
          },
        ];
        const huyTxs = next.gd
          .filter((t) => t.chuyen_id === cn.id && t.trang_thai === 'ok' && t.loai === 'chuyen_den')
          .map((t) => ({ ...t, trang_thai: 'huy' as const }));
        if (huyTxs.length) pt.SoGiaoDich = huyTxs;
      }
    }
  } else if (action === 'tg.set') {
    pt.TyGia = [
      { ngay: today(), tien_te: 'USD', kvnd_moi_don_vi: r2(Number(p.rate)) },
    ];
  } else if (action === 'user.rename') {
    pt.NguoiDung = [
      { id: next.me.id, ten: String(p.ten || '').trim(), trang_thai: 'hoat_dong' },
    ];
  } else if (action === 'key.reset') {
    pt.ma_moi = 'demo_' + Math.random().toString(36).slice(2, 12);
  } else if (action.startsWith('tk.') || action.startsWith('dm.')) {
    // Cây tài khoản/danh mục đã được cập nhật optimistic ở state trước khi gọi demoExecute
    return { patch: {}, nextD: next };
  }

  const applied = applyPatch(next, pt);
  return { patch: pt, nextD: applied };
}
