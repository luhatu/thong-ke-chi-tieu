import {
  Account,
  BootData,
  Category,
  Checkpoint,
  QueueItem,
  Transaction,
} from '../types';
import { ACC_TYPE_META, CAT_PALETTE, r1, r2, vnDay } from './format';

export const tt = (r: { thu_tu: number | null }) =>
  r.thu_tu === null || r.thu_tu === undefined ? 1e6 : r.thu_tu;

export const byTT = <T extends { thu_tu: number | null }>(a: T, b: T) =>
  tt(a) - tt(b);

export const accById = (D: BootData, id: string) =>
  D.tk.find((a) => a.id === id);

export const dmById = (D: BootData, id: string) =>
  D.dm.find((d) => d.id === id);

export const uname = (D: BootData, id: string) =>
  D.users.find((u) => u.id === id)?.ten || '?';

export const others = (D: BootData) =>
  D.users.filter((u) => u.id !== D.me.id && u.trang_thai === 'hoat_dong');

export const mainsTk = (D: BootData) =>
  D.tk.filter((a) => !a.parent_id).sort(byTT);

export function myAccs(D: BootData, all = false): Account[] {
  const out: Account[] = [];
  mainsTk(D).forEach((m) =>
    D.tk
      .filter((a) => a.parent_id === m.id && (all || a.trang_thai === 'mo'))
      .sort(byTT)
      .forEach((a) => out.push(a))
  );
  return out;
}

export const loaiIdx = (m?: Account | null) => {
  if (!m) return 0;
  if (m.phia === 'no') return 3;
  if (m.chenh_lech_mac_dinh === 'lai_tiet_kiem') return 1;
  if (m.chenh_lech_mac_dinh === 'dinh_gia_lai') return 2;
  return 0;
};

export const accColor = (D: BootData, a?: Account | null) => {
  if (!a) return '#64748B';
  const main = a.parent_id ? accById(D, a.parent_id) : a;
  return ACC_TYPE_META[loaiIdx(main)].color;
};

export const catColor = (D: BootData, id: string) => {
  const d = dmById(D, id);
  if (!d || d.he_thong) return '#64748B';
  const top = d.parent_id ? dmById(D, d.parent_id) : d;
  return CAT_PALETTE[((top?.mau ?? 0) % 8 + 8) % 8];
};

export const grpName = (D: BootData, a?: Account | null) => {
  const m = a && a.parent_id ? accById(D, a.parent_id) : null;
  return m ? m.ten : '';
};

export const accName = (D: BootData, a?: Account | null) => {
  if (!a) return '?';
  const dup = D.tk.some(
    (x) =>
      x.id !== a.id &&
      x.parent_id &&
      x.ten.trim().toLowerCase() === a.ten.trim().toLowerCase()
  );
  return dup ? grpName(D, a) + ' › ' + a.ten : a.ten;
};

export const accFullName = (D: BootData, a?: Account | null) => {
  if (!a) return '?';
  const g = grpName(D, a);
  return g ? `${g} › ${a.ten}` : a.ten;
};

export const catLabel = (D: BootData, id: string) => {
  const d = dmById(D, id);
  if (!d) return '?';
  const p = d.parent_id ? dmById(D, d.parent_id) : null;
  return p ? p.ten + ' › ' + d.ten : d.ten;
};

export const topCats = (D: BootData, loai: 'chi' | 'thu') =>
  D.dm
    .filter((d) => d.loai === loai && !d.parent_id && !d.he_thong)
    .sort(byTT);

export function usdRate(D: BootData): number {
  let best: { ngay: string; kvnd_moi_don_vi: number } | null = null;
  for (const t of D.tg) {
    if (t.tien_te === 'USD' && (!best || t.ngay >= best.ngay)) best = t;
  }
  return best ? best.kvnd_moi_don_vi : 0;
}

export const usedTk = (D: BootData, q: QueueItem[], id: string) =>
  (D.dung?.tk || []).includes(id) ||
  q.some(
    (x) =>
      x.p && (x.p.tai_khoan_id === id || x.p.tai_khoan_den_id === id)
  );

export const usedDm = (D: BootData, q: QueueItem[], id: string) =>
  (D.dung?.dm || []).includes(id) ||
  q.some((x) => x.p && x.p.danh_muc_id === id);

export function viewGd(D: BootData, q: QueueItem[]): Transaction[] {
  const rows = D.gd.slice();
  const idx = new Map(rows.map((r, i) => [r.id, i]));
  for (const it of q) {
    const p = it.p;
    if (it.a === 'tx.add') {
      if (idx.has(p.id)) continue;
      const acc = accById(D, p.tai_khoan_id);
      const n = +p.so_tien;
      const rate = acc && acc.tien_te === 'USD' ? usdRate(D) : 1;
      idx.set(p.id, rows.length);
      rows.push({
        id: p.id,
        ngay: p.ngay,
        nguoi_id: D.me.id,
        loai: p.loai,
        tai_khoan_id: p.tai_khoan_id,
        tai_khoan_den_id: p.tai_khoan_den_id || '',
        danh_muc_id: p.danh_muc_id || '',
        so_tien_nguyen_te: n,
        so_tien_kvnd: r1(n * rate),
        so_tien_den: p.so_tien_den ?? (p.loai === 'chuyen' ? n : null),
        ghi_chu: p.ghi_chu || '',
        trang_thai: 'ok',
        la_dieu_chinh: 0,
        doi_soat_id: p.doi_soat_id || '',
        chuyen_id: '',
        _p: true,
      });
    } else if (it.a === 'tx.edit') {
      const i = idx.get(p.id);
      if (i == null) continue;
      const o = { ...rows[i], _p: true };
      (['ngay', 'tai_khoan_id', 'tai_khoan_den_id', 'danh_muc_id', 'ghi_chu'] as const).forEach(
        (k) => {
          if (p[k] !== undefined) o[k] = p[k];
        }
      );
      if (p.so_tien !== undefined) {
        o.so_tien_nguyen_te = +p.so_tien;
        const a = accById(D, o.tai_khoan_id);
        o.so_tien_kvnd = r1(
          +p.so_tien * (a && a.tien_te === 'USD' ? usdRate(D) : 1)
        );
        if (o.loai === 'chuyen' && p.so_tien_den === undefined) {
          const den = accById(D, o.tai_khoan_den_id);
          if (a && den && a.tien_te === den.tien_te) o.so_tien_den = +p.so_tien;
        }
      }
      if (p.so_tien_den !== undefined) o.so_tien_den = p.so_tien_den;
      rows[i] = o;
    } else if (it.a === 'tx.del') {
      const i = idx.get(p.id);
      if (i != null) rows[i] = { ...rows[i], trang_thai: 'huy', _p: true };
    }
  }
  return rows;
}

export const rnd = (a: Account, n: number) =>
  a.tien_te === 'USD' ? r2(n) : r1(n);

export const dispNat = (a: Account, nat: number) =>
  a.phia === 'no' ? -nat : nat;

export function inRange(t: Transaction, cp: Checkpoint): boolean {
  return (
    t.ngay < cp.ngay ||
    (t.ngay === cp.ngay &&
      (!!cp.eod ||
        t.doi_soat_id === cp.id ||
        (!t._p && (t.tao_luc || '') <= cp.chot_luc)))
  );
}

export function tacDong(t: Transaction, accId: string): number {
  const n = t.so_tien_nguyen_te || 0;
  switch (t.loai) {
    case 'thu':
    case 'chuyen_den':
    case 'chuyen_hoan':
    case 'mo_dau':
      return t.tai_khoan_id === accId ? n : 0;
    case 'chi':
    case 'chuyen_di':
      return t.tai_khoan_id === accId ? -n : 0;
    case 'chuyen':
      return (
        (t.tai_khoan_id === accId ? -n : 0) +
        (t.tai_khoan_den_id === accId ? (t.so_tien_den ?? n) : 0)
      );
    default:
      return 0;
  }
}

export function viewCs(D: BootData, q: QueueItem[]): Checkpoint[] {
  const m = new Map((D.cs || []).map((c) => [c.id, c]));
  for (const it of q) {
    if (it.a === 'cs.set') {
      const p = it.p;
      const a = accById(D, p.tai_khoan_id);
      if (!a) continue;
      m.set(p.id, {
        id: p.id,
        tai_khoan_id: p.tai_khoan_id,
        ngay: p.ngay,
        chot_luc: m.get(p.id)?.chot_luc || new Date(it.t).toISOString(),
        so_nguyen_te: rnd(a, (a.phia === 'no' ? -1 : 1) * p.so_du),
        ty_gia: a.tien_te === 'USD' ? usdRate(D) || 1 : 1,
        _p: true,
      });
    } else if (it.a === 'cs.del') {
      m.delete(it.p.id);
    }
  }
  return [...m.values()].map((c) => ({
    ...c,
    eod: c.ngay < vnDay(c.chot_luc),
  }));
}

export interface CheckpointRow {
  a: Account;
  cp: Checkpoint;
  diff: number | null;
  last: boolean;
  first: boolean;
}

export interface PropRow {
  a: Account;
  last: Checkpoint;
  mv: number;
  nat: number;
}

export interface LedgerResult {
  rows: CheckpointRow[];
  props: PropRow[];
  nones: { a: Account }[];
  liveBalanceByAcc: Record<string, { co: boolean; nat: number; kvnd: number }>;
}

export function computeLedger(D: BootData, q: QueueItem[]): LedgerResult {
  const uid = D.me.id;
  const gd = viewGd(D, q).filter(
    (t) => t.nguoi_id === uid && t.trang_thai === 'ok'
  );
  const cs = viewCs(D, q);
  const rows: CheckpointRow[] = [];
  const props: PropRow[] = [];
  const nones: { a: Account }[] = [];
  const liveBalanceByAcc: Record<string, { co: boolean; nat: number; kvnd: number }> = {};
  const rate = usdRate(D) || 1;

  const cmp = (a: Checkpoint, b: Checkpoint) =>
    a.ngay < b.ngay
      ? -1
      : a.ngay > b.ngay
      ? 1
      : a.chot_luc < b.chot_luc
      ? -1
      : a.chot_luc > b.chot_luc
      ? 1
      : 0;

  myAccs(D).forEach((a) => {
    const cps = cs.filter((c) => c.tai_khoan_id === a.id).sort(cmp);
    const mine = gd.filter(
      (t) => t.tai_khoan_id === a.id || t.tai_khoan_den_id === a.id
    );

    if (!cps.length) {
      nones.push({ a });
      const md = mine.find((t) => t.loai === 'mo_dau');
      if (md) {
        let nat = 0;
        mine.forEach((t) => {
          nat += tacDong(t, a.id);
        });
        nat = rnd(a, nat);
        liveBalanceByAcc[a.id] = {
          co: true,
          nat,
          kvnd: r1(nat * (a.tien_te === 'USD' ? rate : 1)),
        };
      } else {
        liveBalanceByAcc[a.id] = { co: false, nat: 0, kvnd: 0 };
      }
      return;
    }

    cps.forEach((cp, i) => {
      let diff: number | null = null;
      if (i > 0) {
        const pv = cps[i - 1];
        let sum = 0;
        mine.forEach((t) => {
          if (!inRange(t, pv) && inRange(t, cp)) sum += tacDong(t, a.id);
        });
        diff = rnd(a, cp.so_nguyen_te - (pv.so_nguyen_te + sum));
      }
      rows.push({
        a,
        cp,
        diff,
        last: i === cps.length - 1,
        first: i === 0,
      });
    });

    const last = cps[cps.length - 1];
    let mv = 0;
    mine.forEach((t) => {
      if (!inRange(t, last)) mv += tacDong(t, a.id);
    });
    mv = rnd(a, mv);
    const curNat = rnd(a, last.so_nguyen_te + mv);
    liveBalanceByAcc[a.id] = {
      co: true,
      nat: curNat,
      kvnd: r1(curNat * (a.tien_te === 'USD' ? rate : 1)),
    };

    if (mv !== 0) {
      props.push({ a, last, mv, nat: curNat });
    }
  });

  return { rows, props, nones, liveBalanceByAcc };
}

export function accountRunningBalances(
  D: BootData,
  q: QueueItem[],
  acc: Account,
  userId: string,
  fallbackCurrentNat?: number | null
): Map<string, number> {
  const out = new Map<string, number>();
  const mine = viewGd(D, q)
    .filter(
      (t) =>
        t.trang_thai === 'ok' &&
        t.nguoi_id === userId &&
        (t.tai_khoan_id === acc.id || t.tai_khoan_den_id === acc.id)
    )
    .sort(
      (a, b) =>
        a.ngay.localeCompare(b.ngay) ||
        ((a.tao_luc || '9') + a.id).localeCompare((b.tao_luc || '9') + b.id)
    );

  if (!mine.length) return out;

  if (userId !== D.me.id) {
    if (fallbackCurrentNat === null || fallbackCurrentNat === undefined) {
      return out;
    }
    let bal = fallbackCurrentNat;
    for (let i = mine.length - 1; i >= 0; i--) {
      const t = mine[i];
      out.set(t.id, rnd(acc, bal));
      bal = rnd(acc, bal - tacDong(t, acc.id));
    }
    return out;
  }

  const cmp = (a: Checkpoint, b: Checkpoint) =>
    a.ngay < b.ngay
      ? -1
      : a.ngay > b.ngay
      ? 1
      : a.chot_luc < b.chot_luc
      ? -1
      : a.chot_luc > b.chot_luc
      ? 1
      : 0;

  const cps = viewCs(D, q)
    .filter((c) => c.tai_khoan_id === acc.id)
    .sort(cmp);

  if (!cps.length) {
    if (!mine.some((t) => t.loai === 'mo_dau')) return out;
    let bal = 0;
    for (const t of mine) {
      bal = rnd(acc, bal + tacDong(t, acc.id));
      out.set(t.id, bal);
    }
    return out;
  }

  // Segment 0: transactions up to first checkpoint (walk backwards from cps[0])
  const seg0 = mine.filter((t) => inRange(t, cps[0]));
  let backBal = cps[0].so_nguyen_te;
  for (let i = seg0.length - 1; i >= 0; i--) {
    const t = seg0[i];
    out.set(t.id, rnd(acc, backBal));
    backBal = rnd(acc, backBal - tacDong(t, acc.id));
  }

  // Segments between checkpoints
  for (let k = 1; k < cps.length; k++) {
    const prev = cps[k - 1];
    const curr = cps[k];
    let bal = prev.so_nguyen_te;
    for (const t of mine) {
      if (!inRange(t, prev) && inRange(t, curr)) {
        bal = rnd(acc, bal + tacDong(t, acc.id));
        out.set(t.id, bal);
      }
    }
  }

  // Final segment after last checkpoint
  const last = cps[cps.length - 1];
  let liveBal = last.so_nguyen_te;
  for (const t of mine) {
    if (!inRange(t, last)) {
      liveBal = rnd(acc, liveBal + tacDong(t, acc.id));
      out.set(t.id, liveBal);
    }
  }

  return out;
}

export const defAcc = (D: BootData) => {
  const l = myAccs(D);
  return (l.find((a) => a.phia === 'tai_san' && a.tien_te === 'VND') || l[0])?.id || '';
};

export const catOk = (D: BootData, id: string, loai: 'chi' | 'thu') => {
  const d = dmById(D, id);
  return !!d && d.loai === loai && !d.an && !d.he_thong;
};

export const needAmt2 = (D: BootData, from: string, to: string) => {
  const a = accById(D, from);
  const b = to && !to.startsWith('u:') ? accById(D, to) : null;
  return !!(a && b && a.tien_te !== b.tien_te);
};

export interface CnNotificationMeta {
  kind:
    | 'info_add'
    | 'info_edit'
    | 'info_del'
    | 'confirm_in'
    | 'confirm_out'
    | 'thu_chi'
    | 'edit_sync'
    | 'delete_sync';
  byUserId: string;
  targetUserId: string;
  oldAmt?: number;
  newAmt?: number;
  srcLoai?: 'chi' | 'thu' | 'chuyen_di' | 'chuyen_den';
  accId?: string;
  dmId?: string;
  txId?: string;
}

export function parseCnMeta(cn: BootData['cn'][number]): {
  tag: string;
  by?: string;
  to?: string;
  cu?: number;
  moi?: number;
  loai?: 'chi' | 'thu' | 'chuyen_di' | 'chuyen_den';
  acc?: string;
  dm?: string;
  tx?: string;
} {
  const raw = cn.ly_do || '';
  const parts = raw.split('|');
  const tag = parts[0] || '';
  const map: Record<string, string> = {};
  for (let i = 1; i < parts.length; i++) {
    const idx = parts[i].indexOf(':');
    if (idx > 0) map[parts[i].slice(0, idx)] = parts[i].slice(idx + 1);
  }
  return {
    tag,
    by: map.by,
    to: map.to,
    cu: map.cu !== undefined ? Number(map.cu) : undefined,
    moi: map.moi !== undefined ? Number(map.moi) : undefined,
    loai:
      map.loai === 'chi' ||
      map.loai === 'thu' ||
      map.loai === 'chuyen_di' ||
      map.loai === 'chuyen_den'
        ? map.loai
        : undefined,
    acc: map.acc,
    dm: map.dm,
    tx: map.tx,
  };
}

export interface PendingCnItem {
  cn: BootData['cn'][number];
  meta: CnNotificationMeta;
}

export function getPendingCnForUser(D: BootData, uid: string): PendingCnItem[] {
  const out: PendingCnItem[] = [];
  for (const cn of D.cn) {
    if (cn.tu_nguoi_id !== uid && cn.den_nguoi_id !== uid) continue;
    const p = parseCnMeta(cn);
    if (cn.trang_thai === 'cho_xac_nhan') {
      if (p.tag === 'thu_chi' || cn.id.startsWith('tc_')) {
        const target = p.to || (p.by === cn.tu_nguoi_id ? cn.den_nguoi_id : cn.tu_nguoi_id);
        if (target === uid) {
          out.push({
            cn,
            meta: {
              kind: 'thu_chi',
              byUserId: p.by || (uid === cn.tu_nguoi_id ? cn.den_nguoi_id : cn.tu_nguoi_id),
              targetUserId: uid,
              srcLoai: p.loai === 'chi' || p.loai === 'thu' ? p.loai : cn.tu_tai_khoan_id ? 'chi' : 'thu',
              dmId: p.dm,
              txId: p.tx,
            },
          });
        }
      } else if (cn.den_nguoi_id === uid && !cn.den_tai_khoan_id) {
        out.push({
          cn,
          meta: {
            kind: 'confirm_in',
            byUserId: cn.tu_nguoi_id,
            targetUserId: uid,
          },
        });
      } else if (cn.tu_nguoi_id === uid && !cn.tu_tai_khoan_id && cn.den_tai_khoan_id) {
        out.push({
          cn,
          meta: {
            kind: 'confirm_out',
            byUserId: cn.den_nguoi_id,
            targetUserId: uid,
          },
        });
      }
    } else if (cn.trang_thai === 'cho_doi_chieu') {
      const target = p.to || (p.by === cn.tu_nguoi_id ? cn.den_nguoi_id : cn.tu_nguoi_id);
      if (target === uid) {
        const kind: CnNotificationMeta['kind'] =
          p.tag === 'info_add'
            ? 'info_add'
            : p.tag === 'info_edit'
            ? 'info_edit'
            : p.tag === 'info_del'
            ? 'info_del'
            : p.tag === 'xoa'
            ? 'delete_sync'
            : 'edit_sync';
        out.push({
          cn,
          meta: {
            kind,
            byUserId: p.by || (uid === cn.tu_nguoi_id ? cn.den_nguoi_id : cn.tu_nguoi_id),
            targetUserId: uid,
            oldAmt: p.cu,
            newAmt: p.moi,
            srcLoai: p.loai,
            accId: p.acc,
            dmId: p.dm,
            txId: p.tx,
          },
        });
      }
    }
  }
  return out.sort((a, b) => (b.cn.cap_nhat_luc || b.cn.ngay).localeCompare(a.cn.cap_nhat_luc || a.cn.ngay));
}

export function usdRateAtDate(D: BootData, cutoffDate: string): number {
  let best: { ngay: string; kvnd_moi_don_vi: number } | null = null;
  let earliest: { ngay: string; kvnd_moi_don_vi: number } | null = null;
  for (const t of D.tg) {
    if (t.tien_te !== 'USD') continue;
    if (!earliest || t.ngay < earliest.ngay) earliest = t;
    if (t.ngay <= cutoffDate && (!best || t.ngay >= best.ngay)) best = t;
  }
  return (best || earliest)?.kvnd_moi_don_vi || 0;
}

export function balanceAtDate(
  D: BootData,
  q: QueueItem[],
  acc: Account,
  userId: string,
  cutoffDate: string
): { co: boolean; nat: number; kvnd: number } {
  if (userId !== D.me.id) {
    return { co: false, nat: 0, kvnd: 0 };
  }
  const txs = viewGd(D, q).filter(
    (t) =>
      t.trang_thai === 'ok' &&
      t.nguoi_id === userId &&
      (t.tai_khoan_id === acc.id || t.tai_khoan_den_id === acc.id)
  );
  const cmp = (a: Checkpoint, b: Checkpoint) =>
    a.ngay < b.ngay
      ? -1
      : a.ngay > b.ngay
      ? 1
      : a.chot_luc < b.chot_luc
      ? -1
      : a.chot_luc > b.chot_luc
      ? 1
      : 0;
  const cps = viewCs(D, q)
    .filter((c) => c.tai_khoan_id === acc.id)
    .sort(cmp);
  const rate = acc.tien_te === 'USD' ? usdRateAtDate(D, cutoffDate) || 1 : 1;

  const cpsBefore = cps.filter((c) => c.ngay <= cutoffDate);
  if (cpsBefore.length) {
    const cp = cpsBefore[cpsBefore.length - 1];
    let nat = cp.so_nguyen_te;
    txs.forEach((t) => {
      if (!inRange(t, cp) && t.ngay <= cutoffDate) nat += tacDong(t, acc.id);
    });
    nat = rnd(acc, nat);
    return { co: true, nat, kvnd: r1(nat * rate) };
  }

  const md = txs.find((t) => t.loai === 'mo_dau');
  if (md && md.ngay <= cutoffDate) {
    let nat = 0;
    txs.forEach((t) => {
      if (t.ngay <= cutoffDate) nat += tacDong(t, acc.id);
    });
    nat = rnd(acc, nat);
    return { co: true, nat, kvnd: r1(nat * rate) };
  }

  if (cps.length && txs.some((t) => t.ngay <= cutoffDate)) {
    const firstCp = cps[0];
    let nat = firstCp.so_nguyen_te;
    txs.forEach((t) => {
      if (t.ngay > cutoffDate && inRange(t, firstCp)) nat -= tacDong(t, acc.id);
    });
    nat = rnd(acc, nat);
    return { co: true, nat, kvnd: r1(nat * rate) };
  }

  return { co: false, nat: 0, kvnd: 0 };
}

export interface PartnerMatch {
  key: string;
  kind: 'pending_cn' | 'confirmed_cn' | 'partner_tx';
  partnerId: string;
  partnerName: string;
  label: string;
  sublabel: string;
  cn?: BootData['cn'][number];
  tx?: Transaction;
  canAutoConfirm: boolean;
}

export function findPartnerMatches(
  D: BootData,
  q: QueueItem[],
  params: {
    mode: 'chi' | 'thu' | 'chuyen';
    ngay: string;
    amtKvnd: number;
    acc: string;
    to: string;
    partnerId: string;
  }
): PartnerMatch[] {
  const { mode, ngay, amtKvnd, acc, to, partnerId } = params;
  if (!ngay || !(amtKvnd > 0)) return [];

  let targetPartnerId = '';
  let myDir: 'out' | 'in' = 'out';

  if (mode === 'chuyen') {
    if (acc.startsWith('from_u:')) {
      targetPartnerId = acc.slice(7);
      myDir = 'in';
    } else if (to.startsWith('u:')) {
      targetPartnerId = to.slice(2);
      myDir = 'out';
    } else {
      return [];
    }
  } else {
    if (!partnerId) return [];
    targetPartnerId = partnerId;
    myDir = mode === 'chi' ? 'out' : 'in';
  }

  if (!targetPartnerId || targetPartnerId === D.me.id) return [];

  const partnerName = uname(D, targetPartnerId);
  const sameAmt = (v: number) => Math.abs((v || 0) - amtKvnd) < 0.0051;
  const out: PartnerMatch[] = [];
  const seenCnIds = new Set<string>();

  for (const cn of D.cn) {
    if (cn.trang_thai === 'da_huy') continue;
    if (cn.ngay !== ngay || !sameAmt(cn.so_tien_kvnd)) continue;

    const involvesPair =
      (cn.tu_nguoi_id === D.me.id && cn.den_nguoi_id === targetPartnerId) ||
      (cn.den_nguoi_id === D.me.id && cn.tu_nguoi_id === targetPartnerId);
    if (!involvesPair) continue;

    const p = parseCnMeta(cn);
    const isTc = p.tag === 'thu_chi' || cn.id.startsWith('tc_');

    // Did partner record the opposite side?
    let partnerRecordedOpposite = false;
    let desc = '';

    if (myDir === 'out') {
      // I'm sending/spending to partner -> look for partner receiving/earning from me
      if (cn.den_nguoi_id === targetPartnerId && !!cn.den_tai_khoan_id) {
        partnerRecordedOpposite = true;
        desc = isTc
          ? `${partnerName} đã ghi Thu từ bạn`
          : `${partnerName} đã ghi Nhận từ bạn`;
      }
    } else {
      // I'm receiving/earning from partner -> look for partner sending/spending to me
      if (cn.tu_nguoi_id === targetPartnerId && !!cn.tu_tai_khoan_id) {
        partnerRecordedOpposite = true;
        desc = isTc
          ? `${partnerName} đã ghi Chi cho bạn`
          : `${partnerName} đã ghi Chuyển cho bạn`;
      }
    }

    if (!partnerRecordedOpposite) continue;

    seenCnIds.add(cn.id);
    const isPending = cn.trang_thai === 'cho_xac_nhan';
    const isConfirmed = cn.trang_thai === 'da_xac_nhan';
    const accObj = accById(
      D,
      myDir === 'out' ? cn.den_tai_khoan_id : cn.tu_tai_khoan_id
    );
    const subParts = [
      accObj ? accFullName(D, accObj) : '',
      isPending ? 'đang chờ xác nhận' : isConfirmed ? 'đã khớp trước đó' : 'chờ đối chiếu',
      cn.ghi_chu,
    ].filter(Boolean);

    out.push({
      key: `cn_${cn.id}`,
      kind: isPending ? 'pending_cn' : 'confirmed_cn',
      partnerId: targetPartnerId,
      partnerName,
      label: desc,
      sublabel: subParts.join(' · '),
      cn,
      canAutoConfirm: isPending,
    });
  }

  const gd = viewGd(D, q);
  for (const t of gd) {
    if (t.trang_thai !== 'ok' || t.nguoi_id !== targetPartnerId) continue;
    if (t.ngay !== ngay || !sameAmt(t.so_tien_kvnd)) continue;
    if (t.chuyen_id && seenCnIds.has(t.chuyen_id)) continue;

    const isOpposite =
      myDir === 'out'
        ? t.loai === 'thu' || t.loai === 'chuyen_den'
        : t.loai === 'chi' || t.loai === 'chuyen_di';
    if (!isOpposite) continue;

    const accObj = accById(D, t.tai_khoan_id);
    const txKindLabel =
      t.loai === 'thu'
        ? t.danh_muc_id
          ? `Thu · ${catLabel(D, t.danh_muc_id)}`
          : 'Thu nhập'
        : t.loai === 'chi'
        ? t.danh_muc_id
          ? `Chi · ${catLabel(D, t.danh_muc_id)}`
          : 'Chi tiêu'
        : t.loai === 'chuyen_den'
        ? 'Nhận chuyển khoản'
        : 'Chuyển khoản đi';

    const subParts = [
      accObj ? accFullName(D, accObj) : '',
      t.ghi_chu,
    ].filter(Boolean);

    out.push({
      key: `tx_${t.id}`,
      kind: 'partner_tx',
      partnerId: targetPartnerId,
      partnerName,
      label: `${partnerName} đã ghi ${txKindLabel}`,
      sublabel: subParts.join(' · '),
      tx: t,
      canAutoConfirm: false,
    });
  }

  return out;
}

