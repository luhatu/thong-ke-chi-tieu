import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Coffee,
  Copy,
  Fuel,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import { BootData, DraftPreset, QueueItem, Transaction } from '../types';
import {
  dateShort,
  dayLabel,
  fmt,
  numRaw,
  r1,
  shiftMonth,
  today,
} from '../lib/format';
import {
  accById,
  accColor,
  accFullName,
  accName,
  byTT,
  catColor,
  catLabel,
  catOk,
  defAcc,
  findPartnerMatches,
  mainsTk,
  myAccs,
  others,
  topCats,
  uname,
} from '../lib/ledger';

interface TransactionModalProps {
  D: BootData;
  q: QueueItem[];
  isOpen: boolean;
  editingTx: Transaction | null;
  preset: DraftPreset | null;
  lastUsed: Record<string, { acc?: string; dm?: string; to?: string }>;
  onClose: () => void;
  onSaveNew: (
    mode: 'chi' | 'thu' | 'chuyen',
    payload: {
      ngay: string;
      acc: string;
      dm: string;
      to: string;
      amt: number;
      amt2?: number;
      note: string;
      cs?: string;
      cnId?: string;
      doi_tac_id?: string;
      skipNotify?: boolean;
      matchCnId?: string;
    }
  ) => void;
  onSaveEdit: (tx: Transaction, patch: Record<string, any>) => void;
  onDeleteTx: (tx: Transaction) => void;
  onDuplicateTx?: (preset: DraftPreset) => void;
  onCancelInternalTransfer: (cnId: string) => void;
  onConfirmPendingTransfer?: (cnId: string, denTaiKhoanId: string) => void;
}

type PickerTarget = 'acc' | 'dm' | 'to' | 'date' | null;

export const TransactionModal: React.FC<TransactionModalProps> = ({
  D,
  q,
  isOpen,
  editingTx,
  preset,
  lastUsed,
  onClose,
  onSaveNew,
  onSaveEdit,
  onDeleteTx,
  onDuplicateTx,
  onCancelInternalTransfer,
  onConfirmPendingTransfer,
}) => {
  const [mode, setMode] = useState<'chi' | 'thu' | 'chuyen'>('chi');
  const [ngay, setNgay] = useState(today());
  const [calMonth, setCalMonth] = useState(today().slice(0, 7));
  const [amt, setAmt] = useState('');
  const [acc, setAcc] = useState('');
  const [dm, setDm] = useState('');
  const [to, setTo] = useState('');
  const [note, setNote] = useState('');
  const [partnerId, setPartnerId] = useState('');
  const [initialPartnerId, setInitialPartnerId] = useState('');
  const [skipNotify, setSkipNotify] = useState(true);
  const [picker, setPicker] = useState<PickerTarget>(null);
  const [err, setErr] = useState('');

  const openAccs = useMemo(() => myAccs(D, false), [D]);
  const mainGroups = useMemo(() => mainsTk(D), [D]);
  const otherUsers = useMemo(() => others(D), [D]);

  // Remember per-mode selections while the modal is open so switching tabs never loses entered fields
  const modeDmRef = useRef<{ chi?: string; thu?: string }>({});
  const modeToRef = useRef<string>('');
  const lastRealAccRef = useRef<string>('');

  const defaultDmForMode = (m: 'chi' | 'thu') => {
    const L = lastUsed[m] || {};
    const tops = topCats(D, m);
    return (
      (L.dm && catOk(D, L.dm, m) ? L.dm : '') ||
      tops.find((d) => m === 'thu' && d.id === 'c_thu_luong')?.id ||
      tops[0]?.id ||
      ''
    );
  };

  const defaultAccForMode = (m: 'chi' | 'thu' | 'chuyen') => {
    const L = lastUsed[m] || {};
    return openAccs.some((a) => a.id === L.acc) ? L.acc! : defAcc(D);
  };

  const initDefaultsForMode = (
    m: 'chi' | 'thu' | 'chuyen',
    p?: DraftPreset | null
  ) => {
    const defaultA = defaultAccForMode(m);
    const chosenAcc = p?.acc || defaultA;
    setAcc(chosenAcc);
    if (!chosenAcc.startsWith('from_u:') && openAccs.some((a) => a.id === chosenAcc)) {
      lastRealAccRef.current = chosenAcc;
    } else if (p?.to && !p.to.startsWith('u:') && openAccs.some((a) => a.id === p.to)) {
      lastRealAccRef.current = p.to;
    } else {
      lastRealAccRef.current = defaultA;
    }

    if (m === 'chuyen') {
      const firstAcc = openAccs[0]?.id || '';
      if (chosenAcc.startsWith('from_u:')) {
        const candidateTo = p?.to || '';
        const validTo =
          candidateTo && !candidateTo.startsWith('u:') ? candidateTo : firstAcc;
        setTo(validTo);
        modeToRef.current = validTo;
      } else {
        const L = lastUsed.chuyen || {};
        const candidateTo = p?.to || L.to || '';
        const validTo =
          candidateTo &&
          candidateTo !== chosenAcc &&
          (candidateTo.startsWith('u:') ||
            openAccs.some((a) => a.id === candidateTo))
            ? candidateTo
            : openAccs.find((a) => a.id !== chosenAcc)?.id || '';
        setTo(validTo);
        modeToRef.current = validTo;
      }
      setDm('');
      modeDmRef.current = {};
    } else {
      const chosenDm = p?.dm || defaultDmForMode(m);
      setDm(chosenDm);
      modeDmRef.current = { [m]: chosenDm };
      setTo('');
      modeToRef.current = '';
    }
    const d = p?.ngay || today();
    setNgay(d);
    setCalMonth(d.slice(0, 7));
    setAmt(p?.amt || '');
    setNote(p?.note || '');
    setPartnerId(p?.partnerId || '');
    setInitialPartnerId('');
    setSkipNotify(true);
  };

  useEffect(() => {
    if (!isOpen) return;
    setErr('');
    setPicker(null);

    if (editingTx) {
      const cn = editingTx.chuyen_id
        ? D.cn.find((c) => c.id === editingTx.chuyen_id)
        : undefined;
      const isFamilyTransfer =
        editingTx.loai === 'chuyen_di' || editingTx.loai === 'chuyen_den';
      const m =
        editingTx.loai === 'thu'
          ? 'thu'
          : editingTx.loai === 'chuyen' || isFamilyTransfer
          ? 'chuyen'
          : 'chi';
      setMode(m);
      setNgay(editingTx.ngay);
      setCalMonth(editingTx.ngay.slice(0, 7));
      setAmt(String(editingTx.so_tien_nguyen_te));
      if (editingTx.loai === 'chuyen_di') {
        setAcc(editingTx.tai_khoan_id);
        setTo(cn ? 'u:' + cn.den_nguoi_id : 'u:' + (otherUsers[0]?.id || ''));
      } else if (editingTx.loai === 'chuyen_den') {
        setAcc(
          cn ? 'from_u:' + cn.tu_nguoi_id : 'from_u:' + (otherUsers[0]?.id || '')
        );
        setTo(editingTx.tai_khoan_id);
      } else {
        setAcc(editingTx.tai_khoan_id);
        setTo(editingTx.tai_khoan_den_id);
      }
      setDm(editingTx.danh_muc_id);
      setNote(editingTx.ghi_chu || '');
      const linkedPartner =
        (editingTx.loai === 'chi' || editingTx.loai === 'thu') &&
        cn &&
        (cn.ly_do.startsWith('thu_chi|') || cn.id.startsWith('tc_'))
          ? cn.tu_nguoi_id === D.me.id
            ? cn.den_nguoi_id
            : cn.tu_nguoi_id
          : '';
      setPartnerId(linkedPartner);
      setInitialPartnerId(linkedPartner);
    } else {
      const m = preset?.mode || 'chi';
      setMode(m);
      initDefaultsForMode(m, preset);
    }
  }, [isOpen, editingTx, preset]);

  const isReceiveFromUser =
    mode === 'chuyen' && acc.startsWith('from_u:');
  const selectedAcc = !isReceiveFromUser ? accById(D, acc) : null;
  const parsedAmt = numRaw(amt);
  const amtKvnd = isFinite(parsedAmt) && parsedAmt > 0 ? r1(parsedAmt) : 0;

  const partnerMatches = useMemo(() => {
    if (!isOpen || editingTx || !(amtKvnd > 0)) return [];
    return findPartnerMatches(D, q, {
      mode,
      ngay,
      amtKvnd,
      acc,
      to,
      partnerId,
    });
  }, [isOpen, editingTx, D, q, mode, ngay, amtKvnd, acc, to, partnerId]);

  const matchSignature = partnerMatches.map((m) => m.key).join(',');
  useEffect(() => {
    if (matchSignature) {
      setSkipNotify(true);
    }
  }, [matchSignature]);

  if (!isOpen) return null;

  const isReadOnly =
    !!editingTx &&
    (editingTx.nguoi_id !== D.me.id ||
      !['chi', 'thu', 'chuyen', 'chuyen_di', 'chuyen_den'].includes(editingTx.loai));

  const isDeletableSystem =
    !!editingTx &&
    editingTx.nguoi_id === D.me.id &&
    ['dinh_gia_lai', 'mo_dau'].includes(editingTx.loai);

  const pendingCn =
    editingTx?.chuyen_id
      ? D.cn.find((c) => c.id === editingTx.chuyen_id)
      : undefined;

  const isEditingFamilyTransfer =
    !!editingTx &&
    (editingTx.loai === 'chuyen_di' || editingTx.loai === 'chuyen_den');

  const canCancelTransfer =
    !!editingTx &&
    editingTx.nguoi_id === D.me.id &&
    editingTx.loai === 'chuyen_di' &&
    pendingCn?.trang_thai === 'cho_xac_nhan';

  const sourceUser = isReceiveFromUser
    ? D.users.find((u) => u.id === acc.slice(7))
    : null;
  const selectedTo = to && !to.startsWith('u:') ? accById(D, to) : null;
  const targetUser = to.startsWith('u:')
    ? D.users.find((u) => u.id === to.slice(2))
    : null;
  const pendingFromSource = !editingTx && isReceiveFromUser && sourceUser
    ? D.cn.filter(
        (c) =>
          c.tu_nguoi_id === sourceUser.id &&
          c.den_nguoi_id === D.me.id &&
          c.trang_thai === 'cho_xac_nhan'
      )
    : [];

  const shiftDate = (delta: number) => {
    const p = ngay.split('-').map(Number);
    const next = new Date(Date.UTC(p[0], p[1] - 1, p[2] + delta))
      .toISOString()
      .slice(0, 10);
    if (next <= today() && next >= '2000-01-01') {
      setNgay(next);
      setCalMonth(next.slice(0, 7));
    }
  };

  const todayStr = today();
  const yestStr = new Date(Date.parse(todayStr) - 864e5).toISOString().slice(0, 10);
  const [calY, calM] = calMonth.split('-').map(Number);
  const calFirstUtc = new Date(Date.UTC(calY, calM - 1, 1));
  const calDaysInMonth = new Date(Date.UTC(calY, calM, 0)).getUTCDate();
  const calStartOffset = (calFirstUtc.getUTCDay() + 6) % 7;
  const calCells: (number | null)[] = [];
  for (let i = 0; i < calStartOffset; i++) calCells.push(null);
  for (let d = 1; d <= calDaysInMonth; d++) calCells.push(d);

  const handleModeSwitch = (m: 'chi' | 'thu' | 'chuyen') => {
    if (editingTx || m === mode) return;

    // Save current mode's choices before switching
    if (mode === 'chi' || mode === 'thu') {
      if (dm) modeDmRef.current[mode] = dm;
    } else if (mode === 'chuyen' && to) {
      modeToRef.current = to;
    }
    if (acc && !acc.startsWith('from_u:') && openAccs.some((a) => a.id === acc)) {
      lastRealAccRef.current = acc;
    }

    // Preserve amount, date, note, partnerId, and real account across tabs
    const preservedAcc =
      acc && !acc.startsWith('from_u:') && openAccs.some((a) => a.id === acc)
        ? acc
        : lastRealAccRef.current &&
          openAccs.some((a) => a.id === lastRealAccRef.current)
        ? lastRealAccRef.current
        : defaultAccForMode(m);

    setAcc(preservedAcc);
    lastRealAccRef.current = preservedAcc;

    if (m === 'chuyen') {
      const L = lastUsed.chuyen || {};
      const candidateTo = modeToRef.current || L.to || '';
      const validTo =
        candidateTo &&
        candidateTo !== preservedAcc &&
        (candidateTo.startsWith('u:') ||
          openAccs.some((a) => a.id === candidateTo))
          ? candidateTo
          : openAccs.find((a) => a.id !== preservedAcc)?.id || '';
      setTo(validTo);
      modeToRef.current = validTo;
    } else {
      const rememberedDm = modeDmRef.current[m];
      const nextDm =
        rememberedDm && catOk(D, rememberedDm, m)
          ? rememberedDm
          : defaultDmForMode(m);
      setDm(nextDm);
      modeDmRef.current[m] = nextDm;
    }

    setMode(m);
    setPicker(null);
    setErr('');
  };

  const handleDuplicate = () => {
    if (!onDuplicateTx || !editingTx) return;
    onDuplicateTx({
      mode,
      ngay,
      acc,
      dm: mode === 'chuyen' ? '' : dm,
      to: mode === 'chuyen' ? to : '',
      amt: amt || String(editingTx.so_tien_nguyen_te),
      note: note.trim(),
      partnerId: mode === 'chuyen' ? '' : partnerId || undefined,
      isDuplicate: true,
    });
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    if (!(parsedAmt > 0)) {
      setErr('Vui lòng nhập số tiền lớn hơn 0.');
      return;
    }
    if (!acc) {
      setErr('Chưa có tài khoản. Vào mục Cài đặt để tạo tài khoản.');
      return;
    }
    if (mode === 'chuyen') {
      if (isEditingFamilyTransfer && editingTx) {
        const myAccId = editingTx.loai === 'chuyen_di' ? acc : to;
        const myAcc = accById(D, myAccId);
        if (!myAcc) {
          setErr('Vui lòng chọn tài khoản.');
          return;
        }
        const patch: Record<string, any> = {};
        if (parsedAmt !== editingTx.so_tien_nguyen_te) patch.so_tien = parsedAmt;
        if (myAccId !== editingTx.tai_khoan_id) patch.tai_khoan_id = myAccId;
        if (ngay !== editingTx.ngay) patch.ngay = ngay;
        if (note.trim() !== (editingTx.ghi_chu || ''))
          patch.ghi_chu = note.trim();
        onSaveEdit(editingTx, patch);
        return;
      }
      if (isReceiveFromUser) {
        if (!to || to.startsWith('u:')) {
          setErr('Vui lòng chọn tài khoản nhận của bạn.');
          return;
        }
      } else {
        if (!to) {
          setErr('Vui lòng chọn tài khoản hoặc người nhận.');
          return;
        }
        if (to === acc) {
          setErr('Tài khoản nguồn và đích phải khác nhau.');
          return;
        }
      }
      if (editingTx) {
        const patch: Record<string, any> = {};
        if (parsedAmt !== editingTx.so_tien_nguyen_te) patch.so_tien = parsedAmt;
        if (acc !== editingTx.tai_khoan_id) patch.tai_khoan_id = acc;
        if (to !== editingTx.tai_khoan_den_id) patch.tai_khoan_den_id = to;
        if (ngay !== editingTx.ngay) patch.ngay = ngay;
        if (note.trim() !== (editingTx.ghi_chu || ''))
          patch.ghi_chu = note.trim();
        onSaveEdit(editingTx, patch);
      } else {
        const pendingMatch = partnerMatches.find(
          (m) => m.canAutoConfirm && m.cn
        );
        onSaveNew('chuyen', {
          ngay,
          acc,
          dm: '',
          to,
          amt: parsedAmt,
          note: note.trim(),
          cnId: preset?.cnId,
          matchCnId: pendingMatch?.cn?.id,
          skipNotify: partnerMatches.length > 0 ? skipNotify : undefined,
        });
      }
      return;
    }

    if (!dm) {
      setErr('Chưa có danh mục. Vào mục Cài đặt để tạo.');
      return;
    }

    if (editingTx) {
      const patch: Record<string, any> = {};
      if (parsedAmt !== editingTx.so_tien_nguyen_te) patch.so_tien = parsedAmt;
      if (acc !== editingTx.tai_khoan_id) patch.tai_khoan_id = acc;
      if (dm !== editingTx.danh_muc_id) patch.danh_muc_id = dm;
      if (ngay !== editingTx.ngay) patch.ngay = ngay;
      if (note.trim() !== (editingTx.ghi_chu || '')) patch.ghi_chu = note.trim();
      if (partnerId !== initialPartnerId) patch.doi_tac_id = partnerId;
      onSaveEdit(editingTx, patch);
    } else {
      const pendingMatch = partnerMatches.find(
        (m) => m.canAutoConfirm && m.cn
      );
      onSaveNew(mode, {
        ngay,
        acc,
        dm,
        to: '',
        amt: parsedAmt,
        note: note.trim(),
        cs: preset?.cs,
        cnId: preset?.cnId || pendingMatch?.cn?.id,
        doi_tac_id: partnerId || undefined,
        skipNotify: partnerMatches.length > 0 ? skipNotify : undefined,
      });
    }
  };

  const accentBtn =
    mode === 'chi'
      ? 'bg-[#EF5350] hover:bg-[#E53935]'
      : mode === 'thu'
      ? 'bg-[#2563EB] hover:bg-[#1D4ED8]'
      : isReceiveFromUser || !!targetUser
      ? 'bg-teal-700 hover:bg-teal-800'
      : 'bg-slate-800 hover:bg-slate-900 dark:bg-teal-700 dark:hover:bg-teal-600';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg bg-white dark:bg-[#182026] rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[92dvh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Grab Handle & Header */}
        <div className="sm:hidden flex justify-center pt-1.5 pb-0.5">
          <div className="w-9 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>
        <div className="flex items-center justify-between px-3.5 py-2 border-b border-slate-100 dark:border-slate-800">
          <h2 className="text-[15px] font-bold text-slate-900 dark:text-white">
            {isReadOnly
              ? 'Chi tiết giao dịch'
              : editingTx
              ? 'Sửa giao dịch'
              : mode === 'chi'
              ? 'Ghi chi tiêu'
              : mode === 'thu'
              ? 'Ghi thu nhập'
              : 'Chuyển khoản'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Read-only view for other user / system transactions */}
        {isReadOnly && editingTx ? (
          <div className="p-5 space-y-4 overflow-y-auto">
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-100 dark:border-slate-800 space-y-2">
              <div className="flex items-baseline justify-between">
                <span className="text-[13px] font-medium text-slate-500">
                  {dateShort(editingTx.ngay)} · {uname(D, editingTx.nguoi_id)}
                </span>
                <span
                  className={`font-num text-xl font-bold ${
                    editingTx.loai === 'chi' || editingTx.loai === 'chuyen_di'
                      ? 'text-[#E53935]'
                      : editingTx.loai === 'thu' ||
                        editingTx.loai === 'chuyen_den' ||
                        editingTx.loai === 'chuyen_hoan'
                      ? 'text-[#2563EB]'
                      : 'text-slate-800 dark:text-slate-100'
                  }`}
                >
                  {fmt(editingTx.so_tien_nguyen_te)}
                </span>
              </div>
              <div className="text-[15px] font-semibold text-slate-900 dark:text-white">
                {editingTx.danh_muc_id
                  ? catLabel(D, editingTx.danh_muc_id)
                  : editingTx.loai === 'mo_dau'
                  ? 'Số dư mở đầu'
                  : editingTx.loai === 'dinh_gia_lai'
                  ? 'Định giá lại'
                  : editingTx.loai === 'chuyen_di'
                  ? `Chuyển cho ${
                      pendingCn ? uname(D, pendingCn.den_nguoi_id) : '?'
                    }`
                  : editingTx.loai === 'chuyen_den'
                  ? `Nhận từ ${
                      pendingCn ? uname(D, pendingCn.tu_nguoi_id) : '?'
                    }`
                  : 'Hoàn lại tiền chuyển'}
              </div>
              <div className="text-[13px] text-slate-500">
                Tài khoản: {accFullName(D, accById(D, editingTx.tai_khoan_id))}
                {editingTx.ghi_chu ? ` · ${editingTx.ghi_chu}` : ''}
              </div>
            </div>

            {editingTx.nguoi_id !== D.me.id && (
              <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-800/70 text-[13px] text-slate-600 dark:text-slate-300">
                Giao dịch của {uname(D, editingTx.nguoi_id)} (chỉ xem)
              </div>
            )}

            <div className="flex gap-2.5 pt-2">
              {canCancelTransfer && pendingCn && (
                <button
                  type="button"
                  onClick={() => onCancelInternalTransfer(pendingCn.id)}
                  className="flex-1 h-11 rounded-xl border border-red-300 dark:border-red-900 text-red-600 dark:text-red-400 font-semibold text-sm cursor-pointer"
                >
                  Hủy khoản chuyển
                </button>
              )}
              {isDeletableSystem && (
                <button
                  type="button"
                  onClick={() => onDeleteTx(editingTx)}
                  className="flex-1 h-11 rounded-xl border border-red-300 dark:border-red-900 text-red-600 dark:text-red-400 font-semibold text-sm cursor-pointer"
                >
                  Xóa giao dịch
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="flex-1 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-semibold text-sm cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSave} className="flex-1 flex flex-col min-h-0 overflow-x-hidden">
            {/* Money Manager 3-type Tabs */}
            <div className="px-3.5 pt-2 pb-1.5">
              <div className="grid grid-cols-[1fr_1fr_1.28fr] gap-1 p-0.5 rounded-xl bg-slate-100 dark:bg-slate-900">
                {(
                  [
                    ['thu', 'Thu nhập', 'text-[#2563EB] dark:text-[#60A5FA]'],
                    ['chi', 'Chi tiêu', 'text-[#EF5350] dark:text-[#FF6B6B]'],
                    [
                      'chuyen',
                      'Chuyển khoản',
                      'text-slate-900 dark:text-white',
                    ],
                  ] as const
                ).map(([m, label, activeText]) => {
                  const active = mode === m;
                  const disabled = !!editingTx && !active;
                  return (
                    <button
                      key={m}
                      type="button"
                      disabled={disabled}
                      onClick={() => handleModeSwitch(m)}
                      className={`h-8 px-1.5 rounded-lg text-[12.5px] sm:text-[13px] font-semibold whitespace-nowrap transition-all cursor-pointer ${
                        active
                          ? `bg-white dark:bg-[#182026] shadow-xs ${activeText}`
                          : 'text-slate-500 dark:text-slate-400'
                      } ${disabled ? 'opacity-40 cursor-not-allowed' : ''}`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              {/* Quick direction switcher for internal / family transfers */}
              {mode === 'chuyen' && !editingTx && otherUsers.length > 0 && (
                <div className="mt-1.5 grid grid-cols-[0.86fr_1.18fr_0.96fr] gap-1 p-0.5 rounded-xl bg-slate-100 dark:bg-slate-900">
                  <button
                    type="button"
                    onClick={() => {
                      const defId = openAccs[0]?.id || '';
                      const nextAcc = isReceiveFromUser
                        ? lastRealAccRef.current &&
                          openAccs.some((a) => a.id === lastRealAccRef.current)
                          ? lastRealAccRef.current
                          : defId
                        : acc;
                      setAcc(nextAcc);
                      if (nextAcc) lastRealAccRef.current = nextAcc;
                      if (to.startsWith('u:') || to === nextAcc || !to) {
                        const nextTo = openAccs.find((a) => a.id !== nextAcc)?.id || '';
                        setTo(nextTo);
                        modeToRef.current = nextTo;
                      }
                      setPicker(null);
                    }}
                    className={`h-8 rounded-lg text-[12px] sm:text-[13px] font-semibold transition-all cursor-pointer whitespace-nowrap px-1 ${
                      !isReceiveFromUser && !targetUser
                        ? 'bg-white dark:bg-[#182026] text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    Ví của tôi
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const defId = openAccs[0]?.id || '';
                      if (isReceiveFromUser || !selectedAcc) {
                        const nextAcc =
                          lastRealAccRef.current &&
                          openAccs.some((a) => a.id === lastRealAccRef.current)
                            ? lastRealAccRef.current
                            : defId;
                        setAcc(nextAcc);
                      }
                      const nextTo = 'u:' + otherUsers[0].id;
                      setTo(nextTo);
                      modeToRef.current = nextTo;
                      setPicker(otherUsers.length > 1 ? 'to' : null);
                    }}
                    className={`h-8 rounded-lg text-[12px] sm:text-[13px] font-semibold transition-all cursor-pointer whitespace-nowrap truncate px-1 ${
                      !isReceiveFromUser && !!targetUser
                        ? 'bg-teal-700 text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {otherUsers.length === 1
                      ? `Chuyển cho ${otherUsers[0].ten}`
                      : 'Chuyển thành viên'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const defId = openAccs[0]?.id || '';
                      if (acc && !acc.startsWith('from_u:') && openAccs.some((a) => a.id === acc)) {
                        lastRealAccRef.current = acc;
                      }
                      setAcc('from_u:' + otherUsers[0].id);
                      if (!to || to.startsWith('u:')) {
                        const nextTo =
                          lastRealAccRef.current &&
                          openAccs.some((a) => a.id === lastRealAccRef.current)
                            ? lastRealAccRef.current
                            : defId;
                        setTo(nextTo);
                        modeToRef.current = nextTo;
                      }
                      setPicker(otherUsers.length > 1 ? 'acc' : null);
                    }}
                    className={`h-8 rounded-lg text-[12px] sm:text-[13px] font-semibold transition-all cursor-pointer whitespace-nowrap truncate px-1 ${
                      isReceiveFromUser
                        ? 'bg-teal-700 text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {otherUsers.length === 1
                      ? `Nhận từ ${otherUsers[0].ten}`
                      : 'Nhận thành viên'}
                  </button>
                </div>
              )}

              {!editingTx && preset?.isDuplicate && (
                <div className="mt-1.5 px-2.5 py-1 rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-200/80 dark:border-sky-800/70 text-[12px] font-medium text-sky-800 dark:text-sky-200 flex items-center gap-1.5">
                  <Copy className="w-3.5 h-3.5 shrink-0" />
                  <span>Bản sao mới — sửa số tiền hoặc ngày rồi bấm Lưu</span>
                </div>
              )}
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto overflow-x-hidden px-3.5 py-0.5">
              {/* Row 1: Date */}
              <div className="py-1 border-b border-slate-100 dark:border-slate-800">
                {picker !== 'date' ? (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-medium text-slate-500 w-14 shrink-0">
                      Ngày
                    </span>
                    <div className="flex items-center gap-1 flex-1 min-w-0 justify-end">
                      <button
                        type="button"
                        onClick={() => shiftDate(-1)}
                        aria-label="Ngày trước"
                        className="w-7 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCalMonth(ngay.slice(0, 7));
                          setPicker('date');
                        }}
                        className="w-[156px] h-8 px-2 rounded-lg border text-[13px] font-semibold flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap tabular-nums transition-colors cursor-pointer bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600"
                      >
                        <Calendar className="w-3.5 h-3.5 opacity-70 shrink-0" />
                        <span>
                          {ngay === todayStr
                            ? `Hôm nay (${dateShort(ngay)})`
                            : ngay.slice(0, 4) !== todayStr.slice(0, 4)
                            ? dateShort(ngay)
                            : dayLabel(ngay)}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => shiftDate(1)}
                        disabled={ngay >= todayStr}
                        aria-label="Ngày sau"
                        className="w-7 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer shrink-0"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="my-1 p-2.5 rounded-2xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 space-y-1.5">
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setCalMonth(shiftMonth(calMonth, -1))}
                          aria-label="Tháng trước"
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <span className="text-[13px] font-bold text-slate-900 dark:text-white tabular-nums min-w-[68px] text-center">
                          T{calM}/{calY}
                        </span>
                        <button
                          type="button"
                          disabled={calMonth >= todayStr.slice(0, 7)}
                          onClick={() => setCalMonth(shiftMonth(calMonth, 1))}
                          aria-label="Tháng sau"
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setNgay(yestStr);
                            setCalMonth(yestStr.slice(0, 7));
                            setPicker(null);
                          }}
                          className={`h-7 px-2 rounded-lg text-[12px] font-semibold border whitespace-nowrap cursor-pointer ${
                            ngay === yestStr
                              ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900'
                              : 'bg-white dark:bg-[#182026] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          Hôm qua
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setNgay(todayStr);
                            setCalMonth(todayStr.slice(0, 7));
                            setPicker(null);
                          }}
                          className={`h-7 px-2 rounded-lg text-[12px] font-semibold border whitespace-nowrap cursor-pointer ${
                            ngay === todayStr
                              ? 'bg-[#EF5350] text-white border-[#EF5350]'
                              : 'bg-white dark:bg-[#182026] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          Hôm nay
                        </button>
                        <button
                          type="button"
                          onClick={() => setPicker(null)}
                          aria-label="Đóng lịch"
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-500 hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-7 text-center text-[11.5px] font-semibold text-slate-400">
                      {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((w) => (
                        <div key={w} className="py-0.5">
                          {w}
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-7 gap-0.5">
                      {calCells.map((dayNum, idx) => {
                        if (!dayNum) return <div key={idx} className="h-8" />;
                        const ymd = `${calMonth}-${String(dayNum).padStart(2, '0')}`;
                        const isFuture = ymd > todayStr;
                        const isSelected = ymd === ngay;
                        const isTodayCell = ymd === todayStr;
                        return (
                          <button
                            key={ymd}
                            type="button"
                            disabled={isFuture}
                            onClick={() => {
                              setNgay(ymd);
                              setPicker(null);
                            }}
                            className={`h-8 rounded-lg text-[13px] font-medium tabular-nums transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 font-bold'
                                : isTodayCell
                                ? 'bg-white dark:bg-[#182026] text-[#EF5350] border border-[#EF5350] font-bold'
                                : 'bg-white dark:bg-[#182026] text-slate-800 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                            } ${isFuture ? 'opacity-25 cursor-not-allowed' : ''}`}
                          >
                            {dayNum}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Row 2: Amount */}
              <div className="py-1 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-medium text-slate-500 w-20 sm:w-24 shrink-0">
                    Số tiền
                  </span>
                  <div className="flex items-baseline gap-1.5 flex-1 min-w-0 justify-end">
                    <input
                      type="text"
                      inputMode="decimal"
                      autoFocus={!editingTx}
                      value={amt}
                      onChange={(e) => setAmt(e.target.value)}
                      placeholder="0"
                      className={`font-num text-right text-xl leading-tight font-bold flex-1 min-w-0 w-full bg-transparent focus:outline-none ${
                        mode === 'chi'
                          ? 'text-[#E53935] dark:text-[#FF6B6B]'
                          : mode === 'thu'
                          ? 'text-[#2563EB] dark:text-[#60A5FA]'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    />
                  </div>
                </div>
                {mode === 'chuyen' &&
                  !isReceiveFromUser &&
                  !targetUser &&
                  selectedAcc &&
                  selectedTo &&
                  isFinite(parsedAmt) &&
                  parsedAmt > 0 && (
                    <div className="mt-1 text-[12px] flex flex-wrap items-center gap-x-1.5 gap-y-0.5 justify-end">
                      <span className="font-num font-semibold text-[#E53935] dark:text-[#FF6B6B]">
                        −{fmt(parsedAmt)} ({selectedAcc.ten})
                      </span>
                      <span className="text-slate-400">→</span>
                      <span className="font-num font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                        +{fmt(parsedAmt)} ({selectedTo.ten})
                      </span>
                    </div>
                  )}
              </div>

              {/* Row 3: Account (From) */}
              <button
                type="button"
                disabled={isEditingFamilyTransfer && editingTx?.loai === 'chuyen_den'}
                onClick={() => setPicker(picker === 'acc' ? null : 'acc')}
                className={`w-full flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800 text-left ${
                  isEditingFamilyTransfer && editingTx?.loai === 'chuyen_den'
                    ? 'opacity-80 cursor-default'
                    : 'cursor-pointer'
                }`}
              >
                <span className="text-[13px] font-medium text-slate-500 w-20 sm:w-24 shrink-0">
                  {mode === 'chuyen'
                    ? isReceiveFromUser
                      ? 'Nhận từ'
                      : 'Từ tài khoản'
                    : 'Tài khoản'}
                </span>
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{
                      backgroundColor: sourceUser
                        ? '#0F766E'
                        : accColor(D, selectedAcc),
                    }}
                  />
                  <span className="text-[14px] font-semibold text-slate-900 dark:text-white truncate">
                    {sourceUser
                      ? `Nhận từ ${sourceUser.ten}`
                      : selectedAcc
                      ? accFullName(D, selectedAcc)
                      : 'Chọn tài khoản'}
                  </span>
                </div>
              </button>

              {/* Inline Visual Picker for Account */}
              {picker === 'acc' && (
                <div className="my-1.5 p-2.5 rounded-2xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 space-y-2">
                  {mode === 'chuyen' && !editingTx && otherUsers.length > 0 && (
                    <div>
                      <div className="text-[12px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                        Nhận từ thành viên gia đình
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {otherUsers.map((u) => {
                          const val = 'from_u:' + u.id;
                          const active = acc === val;
                          return (
                            <button
                              key={u.id}
                              type="button"
                              onClick={() => {
                                setAcc(val);
                                if (!to || to.startsWith('u:')) {
                                  const nextTo = openAccs[0]?.id || '';
                                  setTo(nextTo);
                                  modeToRef.current = nextTo;
                                }
                                setPicker(null);
                              }}
                              className={`h-8 px-2.5 rounded-lg text-[12.5px] font-semibold flex items-center justify-center border transition-all cursor-pointer ${
                                active
                                  ? 'bg-teal-700 text-white border-teal-700'
                                  : 'bg-white dark:bg-[#182026] text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-800'
                              }`}
                            >
                              ← Nhận từ {u.ten}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {mainGroups.map((grp) => {
                    const kids = D.tk
                      .filter(
                        (a) =>
                          a.parent_id === grp.id &&
                          (a.trang_thai === 'mo' || a.id === acc)
                      )
                      .sort(byTT);
                    if (!kids.length) return null;
                    return (
                      <div key={grp.id}>
                        <div className="text-[12px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                          {grp.ten}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {kids.map((a) => {
                            const active = a.id === acc;
                            return (
                              <button
                                key={a.id}
                                type="button"
                                onClick={() => {
                                  setAcc(a.id);
                                  lastRealAccRef.current = a.id;
                                  if (
                                    mode === 'chuyen' &&
                                    !isEditingFamilyTransfer &&
                                    (to === a.id || !to)
                                  ) {
                                    const alt = openAccs.find(
                                      (x) => x.id !== a.id
                                    );
                                    const nextTo = alt?.id || '';
                                    setTo(nextTo);
                                    modeToRef.current = nextTo;
                                  }
                                  setPicker(null);
                                }}
                                className={`h-8 px-2.5 rounded-lg text-[12.5px] font-semibold flex items-center gap-1.5 border transition-all cursor-pointer ${
                                  active
                                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white'
                                    : 'bg-white dark:bg-[#182026] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                                }`}
                              >
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{ backgroundColor: accColor(D, a) }}
                                />
                                <span className="whitespace-nowrap">{a.ten}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Row 4: Category (for chi/thu) OR Destination (for chuyen) */}
              {mode === 'chuyen' ? (
                <>
                  <button
                    type="button"
                    disabled={
                      isEditingFamilyTransfer && editingTx?.loai === 'chuyen_di'
                    }
                    onClick={() => setPicker(picker === 'to' ? null : 'to')}
                    className={`w-full flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800 text-left ${
                      isEditingFamilyTransfer && editingTx?.loai === 'chuyen_di'
                        ? 'opacity-80 cursor-default'
                        : 'cursor-pointer'
                    }`}
                  >
                    <span className="text-[13px] font-medium text-slate-500 w-20 sm:w-24 shrink-0">
                      {isReceiveFromUser ? 'Vào tài khoản' : 'Đến'}
                    </span>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <ArrowLeftRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="text-[14px] font-semibold text-slate-900 dark:text-white truncate">
                        {targetUser
                          ? `Chuyển cho ${targetUser.ten}`
                          : selectedTo
                          ? accFullName(D, selectedTo)
                          : 'Chọn đích đến'}
                      </span>
                    </div>
                  </button>

                  {picker === 'to' && (
                    <div className="my-1.5 p-2.5 rounded-2xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 space-y-2">
                      {mainGroups.map((grp) => {
                        const kids = D.tk
                          .filter(
                            (a) =>
                              a.parent_id === grp.id &&
                              a.id !== acc &&
                              (a.trang_thai === 'mo' || a.id === to)
                          )
                          .sort(byTT);
                        if (!kids.length) return null;
                        return (
                          <div key={grp.id}>
                            <div className="text-[12px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                              {grp.ten}
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {kids.map((a) => {
                                const active = a.id === to;
                                return (
                                  <button
                                    key={a.id}
                                    type="button"
                                    onClick={() => {
                                      setTo(a.id);
                                      modeToRef.current = a.id;
                                      setPicker(null);
                                    }}
                                    className={`h-8 px-2.5 rounded-lg text-[12.5px] font-semibold flex items-center gap-1.5 border transition-all cursor-pointer ${
                                      active
                                        ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white'
                                        : 'bg-white dark:bg-[#182026] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                                    }`}
                                  >
                                    <span
                                      className="w-2 h-2 rounded-full shrink-0"
                                      style={{
                                        backgroundColor: accColor(D, a),
                                      }}
                                    />
                                    <span className="whitespace-nowrap">{a.ten}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                      {!editingTx && !isReceiveFromUser && otherUsers.length > 0 && (
                        <div>
                          <div className="text-[12px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                            Chuyển cho thành viên gia đình
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {otherUsers.map((u) => {
                              const val = 'u:' + u.id;
                              const active = to === val;
                              return (
                                <button
                                  key={u.id}
                                  type="button"
                                  onClick={() => {
                                    setTo(val);
                                    modeToRef.current = val;
                                    setPicker(null);
                                  }}
                                  className={`h-8 px-2.5 rounded-lg text-[12.5px] font-semibold flex items-center justify-center border transition-all cursor-pointer ${
                                    active
                                      ? 'bg-teal-700 text-white border-teal-700'
                                      : 'bg-white dark:bg-[#182026] text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-800'
                                  }`}
                                >
                                  → Chuyển cho {u.ten}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {isReceiveFromUser && pendingFromSource.length > 0 && (
                    <div className="p-3 rounded-2xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 space-y-2">
                      <div className="text-[13px] font-semibold text-teal-800 dark:text-teal-200">
                        {sourceUser?.ten} đã gửi sẵn {pendingFromSource.length} khoản đang chờ bạn nhận:
                      </div>
                      {pendingFromSource.map((c) => (
                        <div
                          key={c.id}
                          className="flex items-center justify-between gap-2 bg-white dark:bg-[#182026] rounded-xl p-2.5 border border-teal-100 dark:border-teal-900"
                        >
                          <div className="min-w-0">
                            <div className="font-num text-[15px] font-bold text-teal-700 dark:text-teal-300">
                              +{fmt(c.so_tien_kvnd)}
                            </div>
                            <div className="text-[13px] text-slate-500 truncate">
                              {dateShort(c.ngay)}
                              {c.ghi_chu ? ` · ${c.ghi_chu}` : ''}
                            </div>
                          </div>
                          {onConfirmPendingTransfer && selectedTo && (
                            <button
                              type="button"
                              onClick={() => onConfirmPendingTransfer(c.id, selectedTo.id)}
                              className="h-9 px-3 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-[13px] font-semibold shrink-0 cursor-pointer"
                            >
                              Nhận vào {accName(D, selectedTo)}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setPicker(picker === 'dm' ? null : 'dm')}
                    className="w-full flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800 text-left cursor-pointer"
                  >
                    <span className="text-[13px] font-medium text-slate-500 w-20 sm:w-24 shrink-0">
                      Danh mục
                    </span>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: catColor(D, dm) }}
                      />
                      <span className="text-[14px] font-semibold text-slate-900 dark:text-white truncate">
                        {dm ? catLabel(D, dm) : 'Chọn danh mục'}
                      </span>
                    </div>
                  </button>

                  {picker === 'dm' && (() => {
                    const groups = topCats(D, mode)
                      .map((top) => {
                        const subs = D.dm
                          .filter(
                            (d) =>
                              d.parent_id === top.id && (!d.an || d.id === dm)
                          )
                          .sort(byTT);
                        const showTop = !top.an || top.id === dm;
                        return { top, subs, showTop };
                      })
                      .filter((g) => g.subs.length > 0 || g.showTop);
                    const flatGroups = groups.filter((g) => g.subs.length === 0);
                    const parentGroups = groups.filter((g) => g.subs.length > 0);

                    return (
                      <div className="my-1.5 p-2.5 rounded-2xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 space-y-2">
                        {flatGroups.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {flatGroups.map(({ top }) => {
                              const color = catColor(D, top.id);
                              const active = dm === top.id;
                              return (
                                <button
                                  key={top.id}
                                  type="button"
                                  onClick={() => {
                                    setDm(top.id);
                                    modeDmRef.current[mode] = top.id;
                                    setPicker(null);
                                  }}
                                  className={`h-8 px-2.5 rounded-lg text-[12.5px] font-semibold border flex items-center gap-1.5 cursor-pointer ${
                                    active
                                      ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white'
                                      : 'bg-white dark:bg-[#182026] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                                  }`}
                                >
                                  <span
                                    className="w-2 h-2 rounded-full shrink-0"
                                    style={{ backgroundColor: color }}
                                  />
                                  <span className="whitespace-nowrap">{top.ten}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                        {parentGroups.map(({ top, subs, showTop }) => {
                          const color = catColor(D, top.id);
                          return (
                            <div key={top.id}>
                              <div className="flex items-center gap-1.5 text-[12px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{ backgroundColor: color }}
                                />
                                <span>{top.ten}</span>
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {showTop && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setDm(top.id);
                                      modeDmRef.current[mode] = top.id;
                                      setPicker(null);
                                    }}
                                    className={`h-8 px-2.5 rounded-lg text-[12.5px] font-semibold border whitespace-nowrap cursor-pointer ${
                                      dm === top.id
                                        ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white'
                                        : 'bg-white dark:bg-[#182026] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                                    }`}
                                  >
                                    Chung
                                  </button>
                                )}
                                {subs.map((sub) => (
                                  <button
                                    key={sub.id}
                                    type="button"
                                    onClick={() => {
                                      setDm(sub.id);
                                      modeDmRef.current[mode] = sub.id;
                                      setPicker(null);
                                    }}
                                    className={`h-8 px-2.5 rounded-lg text-[12.5px] font-semibold border whitespace-nowrap cursor-pointer ${
                                      dm === sub.id
                                        ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white'
                                        : 'bg-white dark:bg-[#182026] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                                    }`}
                                  >
                                    {sub.ten}
                                  </button>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </>
              )}

              {/* Row 5: Note */}
              <div className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-100 dark:border-slate-800">
                <div
                  className={`flex items-center gap-1.5 shrink-0 ${
                    !editingTx && mode === 'chi' ? '' : 'w-20 sm:w-24'
                  }`}
                >
                  <span className="text-[13px] font-medium text-slate-500 shrink-0">
                    Ghi chú
                  </span>
                  {!editingTx && mode === 'chi' && (
                    <div className="flex items-center gap-1 shrink-0">
                      {(
                        [
                          ['Ăn uống', Utensils],
                          ['Café', Coffee],
                          ['Đổ xăng', Fuel],
                        ] as const
                      ).map(([label, Icon]) => {
                        const active = note.trim() === label;
                        return (
                          <button
                            key={label}
                            type="button"
                            onClick={() => setNote(label)}
                            title={label}
                            aria-label={label}
                            className={`w-7 h-7 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                              active
                                ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white'
                                : 'bg-slate-50 dark:bg-slate-900 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:text-slate-800 dark:hover:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
                <input
                  type="text"
                  maxLength={200}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={
                    !editingTx && mode === 'chi'
                      ? 'Tùy chọn...'
                      : 'Thêm ghi chú (tùy chọn)...'
                  }
                  className="flex-1 min-w-0 w-full text-right text-[14px] text-slate-900 dark:text-slate-100 bg-transparent focus:outline-none placeholder:text-slate-400"
                />
              </div>

              {/* Row 6: Optional Family Member Partner tag for thu/chi reconciliation */}
              {(mode === 'chi' || mode === 'thu') && otherUsers.length > 0 && (
                <div className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-[13px] font-medium text-slate-500 w-20 sm:w-24 shrink-0">
                    {mode === 'chi' ? 'Chi cho' : 'Thu từ'}
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap justify-end">
                    <button
                      type="button"
                      onClick={() => setPartnerId('')}
                      className={`h-7 px-2.5 rounded-lg text-[12.5px] font-semibold border cursor-pointer ${
                        !partnerId
                          ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white'
                          : 'bg-white dark:bg-[#182026] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      Không
                    </button>
                    {otherUsers.map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => setPartnerId(u.id)}
                        className={`h-7 px-2.5 rounded-lg text-[12.5px] font-semibold border cursor-pointer ${
                          partnerId === u.id
                            ? 'bg-teal-700 text-white border-teal-700'
                            : 'bg-white dark:bg-[#182026] text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-800'
                        }`}
                      >
                        {u.ten}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {preset?.cs && (
                <div className="text-[13px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 rounded-xl">
                  Gắn vào điểm chốt số dư
                </div>
              )}

              {partnerMatches.length > 0 && (
                <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 space-y-2">
                  <div className="flex items-start gap-2 text-[13px] font-bold text-amber-900 dark:text-amber-200">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                    <span>
                      {partnerMatches[0].partnerName} đã có khoản tương ứng ngày{' '}
                      {dateShort(ngay)}:
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {partnerMatches.map((m) => {
                      const matchAccId = isReceiveFromUser
                        ? selectedTo?.id
                        : selectedAcc?.id;
                      return (
                        <div
                          key={m.key}
                          className="bg-white dark:bg-[#182026] rounded-xl p-2.5 border border-amber-200/80 dark:border-amber-900/60 space-y-1.5"
                        >
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="text-[13.5px] font-semibold text-slate-900 dark:text-white truncate">
                              {m.label}
                            </span>
                            <span className="font-num text-[14px] font-bold text-amber-700 dark:text-amber-300 shrink-0">
                              {fmt(amtKvnd)}
                            </span>
                          </div>
                          {m.sublabel && (
                            <div className="text-[12.5px] text-slate-500 truncate">
                              {m.sublabel}
                            </div>
                          )}
                          {mode === 'chuyen' &&
                            m.canAutoConfirm &&
                            m.cn &&
                            onConfirmPendingTransfer &&
                            matchAccId && (
                              <button
                                type="button"
                                onClick={() =>
                                  onConfirmPendingTransfer(m.cn!.id, matchAccId)
                                }
                                className="w-full h-9 px-3 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-[13px] font-semibold cursor-pointer"
                              >
                                Khớp với khoản của {m.partnerName}
                              </button>
                            )}
                        </div>
                      );
                    })}
                  </div>
                  {!(
                    mode === 'chuyen' &&
                    partnerMatches.some((m) => m.canAutoConfirm)
                  ) && (
                    <label className="flex items-center gap-2 text-[13px] text-amber-900 dark:text-amber-200 cursor-pointer pt-0.5">
                      <input
                        type="checkbox"
                        checked={skipNotify}
                        onChange={(e) => setSkipNotify(e.target.checked)}
                        className="w-4 h-4 rounded accent-teal-700 shrink-0"
                      />
                      <span>
                        Đã ghi bên {partnerMatches[0].partnerName}, không tạo thêm giao dịch
                      </span>
                    </label>
                  )}
                </div>
              )}

              {err && (
                <div className="text-[13px] font-medium text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 px-3 py-2 rounded-xl">
                  {err}
                </div>
              )}
            </div>

            {/* Sticky Bottom Action Bar */}
            <div className="px-3.5 py-2 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-[#182026] flex gap-2 pb-safe">
              {editingTx && (
                <>
                  <button
                    type="button"
                    onClick={() => onDeleteTx(editingTx)}
                    aria-label="Hủy giao dịch"
                    title="Hủy giao dịch"
                    className="h-10 w-10 sm:w-auto sm:px-3.5 rounded-xl border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 font-semibold text-[13px] flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4 shrink-0" />
                    <span className="hidden sm:inline">Hủy</span>
                  </button>
                  {onDuplicateTx && (
                    <button
                      type="button"
                      onClick={handleDuplicate}
                      className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold text-[13px] flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5 shrink-0" />
                      <span>Nhân bản</span>
                    </button>
                  )}
                </>
              )}
              <button
                type="submit"
                className={`flex-1 h-10 rounded-xl text-white font-semibold text-[13.5px] flex items-center justify-center gap-1.5 shadow-sm transition-transform active:scale-[0.99] whitespace-nowrap cursor-pointer ${accentBtn}`}
              >
                <Check className="w-4 h-4 shrink-0" />
                {editingTx ? 'Lưu thay đổi' : 'Lưu giao dịch'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
