export type TxType =
  | 'chi'
  | 'thu'
  | 'chuyen'
  | 'chuyen_di'
  | 'chuyen_den'
  | 'chuyen_hoan'
  | 'mo_dau'
  | 'dinh_gia_lai';

export interface User {
  id: string;
  ten: string;
  trang_thai: string;
}

export interface Category {
  id: string;
  loai: 'chi' | 'thu';
  parent_id: string;
  ten: string;
  thu_tu: number | null;
  an: number;
  he_thong: number;
  mau: number | null;
}

export interface Account {
  id: string;
  parent_id: string;
  nguoi_id: string;
  phia: 'tai_san' | 'no';
  ten: string;
  tien_te: 'VND' | 'USD' | '';
  chenh_lech_mac_dinh: string;
  trang_thai: 'mo' | 'an';
  thu_tu: number | null;
}

export interface ExchangeRate {
  ngay: string;
  tien_te: string;
  kvnd_moi_don_vi: number;
}

export interface Transaction {
  id: string;
  ngay: string;
  nguoi_id: string;
  loai: TxType;
  tai_khoan_id: string;
  tai_khoan_den_id: string;
  danh_muc_id: string;
  so_tien_kvnd: number;
  so_tien_nguyen_te: number;
  so_tien_den: number | null;
  ghi_chu: string;
  chuyen_id: string;
  doi_soat_id: string;
  la_dieu_chinh: number;
  trang_thai: 'ok' | 'huy';
  tao_luc?: string;
  tao_boi?: string;
  _p?: boolean;
}

export interface InternalTransfer {
  id: string;
  ngay: string;
  tu_nguoi_id: string;
  tu_tai_khoan_id: string;
  den_nguoi_id: string;
  den_tai_khoan_id: string;
  so_tien_kvnd: number;
  trang_thai: 'cho_xac_nhan' | 'cho_doi_chieu' | 'da_xac_nhan' | 'da_huy';
  ly_do: string;
  ghi_chu: string;
  cap_nhat_luc: string;
}

export interface Checkpoint {
  id: string;
  tai_khoan_id: string;
  ngay: string;
  chot_luc: string;
  so_nguyen_te: number;
  ty_gia: number;
  eod?: boolean;
  _p?: boolean;
}

export interface BootData {
  me: { id: string; ten: string };
  users: User[];
  dm: Category[];
  tk: Account[];
  tg: ExchangeRate[];
  dung: { tk: string[]; dm: string[] };
  gd: Transaction[];
  cn: InternalTransfer[];
  cs: Checkpoint[];
  today: string;
  ver: string;
}

export interface QueueItem {
  a: string;
  p: Record<string, any>;
  t: number;
  sending?: boolean;
}

export interface PatchPayload {
  SoGiaoDich?: Transaction[];
  ChuyenNoiBo?: InternalTransfer[];
  TaiKhoan?: Account[];
  DanhMuc?: Category[];
  cs?: Checkpoint[];
  cs_xoa?: string[];
  TyGia?: ExchangeRate[];
  NguoiDung?: User[];
  xoa?: { bang: 'TaiKhoan' | 'DanhMuc'; id: string }[];
  ma_moi?: string;
}

export interface BcNetAccountBalance {
  id: string;
  nguoi_id: string;
  phia: 'tai_san' | 'no';
  parent_id: string;
  tien_te: 'VND' | 'USD' | '';
  nat: number | null;
  kvnd: number | null;
}

export interface BcNetData {
  tai_khoan: BcNetAccountBalance[];
  ty_gia_usd: number | null;
  ngay?: string;
}

export interface BcNetBatchResponse {
  snapshots?: Record<string, BcNetData>;
  tai_khoan?: BcNetAccountBalance[];
  ty_gia_usd?: number | null;
  ngay?: string;
}

export type AppTab = 'trans' | 'stats' | 'accounts' | 'more';

export interface ToastMessage {
  id: string;
  msg: string;
  cls?: 'er' | 'ok';
  action?: { label: string; onClick: () => void };
}

export interface DraftPreset {
  mode: 'chi' | 'thu' | 'chuyen';
  acc?: string;
  dm?: string;
  to?: string;
  ngay?: string;
  amt?: string;
  amt2?: string;
  note?: string;
  cs?: string;
  cnId?: string;
  partnerId?: string;
  isDuplicate?: boolean;
}
