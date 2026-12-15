import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  Account,
  BcNetData,
  BootData,
  DraftPreset,
  QueueItem,
  Transaction,
} from '../types';
import {
  ACC_TYPE_META,
  dateShort,
  dong,
  fmt,
  nid,
  numRaw,
  r1,
  shiftMonth,
  signed,
  today,
} from '../lib/format';
import {
  accById,
  accColor,
  accFullName,
  accountRunningBalances,
  byTT,
  catLabel,
  computeLedger,
  defAcc,
  dispNat,
  getPendingCnForUser,
  loaiIdx,
  mainsTk,
  myAccs,
  uname,
  viewGd,
} from '../lib/ledger';

interface AccountsTabProps {
  D: BootData;
  q: QueueItem[];
  bcData: BcNetData | null;
  who: 'me' | 'all';
  onWhoChange: (w: 'me' | 'all') => void;
  onSaveCheckpoint: (
    payload: { id: string; tai_khoan_id: string; ngay: string; so_du: number },
    label?: string
  ) => void;
  onDeleteCheckpoint: (
    id: string,
    restorePayload: {
      id: string;
      tai_khoan_id: string;
      ngay: string;
      so_du: number;
    }
  ) => void;
  onConfirmTransfer: (cnId: string, denTaiKhoanId: string) => void;
  onCancelTransfer: (cnId: string) => void;
  onSyncTransfer: (
    cnId: string,
    mode: 'apply' | 'delete_mine' | 'dismiss'
  ) => void;
  onAssignDiff: (preset: DraftPreset) => void;
  onSelectTx: (tx: Transaction) => void;
  onGoManageAccounts: () => void;
}

export const AccountsTab: React.FC<AccountsTabProps> = ({
  D,
  q,
  bcData,
  who,
  onWhoChange,
  onSaveCheckpoint,
  onDeleteCheckpoint,
  onConfirmTransfer,
  onCancelTransfer,
  onSyncTransfer,
  onAssignDiff,
  onSelectTx,
  onGoManageAccounts,
}) => {
  const openAccs = useMemo(() => myAccs(D, false), [D]);
  const [selectedAccId, setSelectedAccId] = useState<string>(
    () => openAccs[0]?.id || ''
  );
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);

  // Draft values keyed by checkpoint/draft key
  const [draftDates, setDraftDates] = useState<Record<string, string>>({});
  const [draftVals, setDraftVals] = useState<Record<string, string>>({});
  const [draftSigns, setDraftSigns] = useState<Record<string, '-' | '+'>>({});
  const [addingCp, setAddingCp] = useState(false);
  const [newCpDate, setNewCpDate] = useState(today());
  const [newCpVal, setNewCpVal] = useState('');
  const [newCpSign, setNewCpSign] = useState<'-' | '+'>('-');
  const [editingCpId, setEditingCpId] = useState<string | null>(null);
  const [editCpDate, setEditCpDate] = useState('');
  const [editCpVal, setEditCpVal] = useState('');
  const [editCpSign, setEditCpSign] = useState<'-' | '+'>('-');
  const [activeDatePicker, setActiveDatePicker] = useState<
    'draft' | 'newCp' | null
  >(null);
  const [calMonth, setCalMonth] = useState(() => today().slice(0, 7));

  const defaultSignForAcc = (a?: Account | null): '-' | '+' =>
    a?.phia === 'no' ? '-' : '+';

  const applyTypedSign = (
    raw: string,
    setSign: (s: '-' | '+') => void,
    setVal: (v: string) => void
  ) => {
    const trimmedStart = raw.replace(/^\s+/, '');
    if (trimmedStart.startsWith('-')) {
      setSign('-');
      setVal(trimmedStart.slice(1));
    } else if (trimmedStart.startsWith('+')) {
      setSign('+');
      setVal(trimmedStart.slice(1));
    } else {
      setVal(raw);
    }
  };

  const parseSignedInput = (rawText: string, sign: '-' | '+'): number => {
    const trimmed = rawText.trim();
    if (!trimmed) return NaN;
    const v = numRaw(trimmed);
    if (!isFinite(v)) return NaN;
    if (v === 0) return 0;
    const mag = Math.abs(v);
    return sign === '-' ? -mag : mag;
  };

  // Receiving account selection for incoming transfers
  const [receiveAccMap, setReceiveAccMap] = useState<Record<string, string>>({});

  const ledger = useMemo(() => computeLedger(D, q), [D, q]);

  const pendingAlerts = useMemo(
    () => getPendingCnForUser(D, D.me.id),
    [D]
  );

  // Net worth summary: combines live local calculation for current user + bcData for other users
  const netSummary = useMemo(() => {
    let assets = 0;
    let debts = 0;
    let unclosed = 0;

    if (bcData) {
      bcData.tai_khoan.forEach((row) => {
        if (who === 'me' && row.nguoi_id !== D.me.id) return;
        // For current user, prefer optimistic live balance so local changes reflect immediately
        let kvnd = row.kvnd;
        if (row.nguoi_id === D.me.id && ledger.liveBalanceByAcc[row.id]) {
          const live = ledger.liveBalanceByAcc[row.id];
          kvnd = live.co ? live.kvnd : null;
        }
        if (kvnd === null) {
          unclosed++;
        } else if (row.phia === 'no') {
          debts += -kvnd;
        } else {
          assets += kvnd;
        }
      });
    } else {
      openAccs.forEach((a) => {
        const live = ledger.liveBalanceByAcc[a.id];
        if (!live?.co) unclosed++;
        else if (a.phia === 'no') debts += -live.kvnd;
        else assets += live.kvnd;
      });
    }
    return {
      assets: r1(assets),
      debts: r1(debts),
      net: r1(assets - debts),
      unclosed,
    };
  }, [bcData, who, D.me.id, ledger.liveBalanceByAcc, openAccs]);

  const badCheckpointsCount = useMemo(
    () => ledger.rows.filter((r) => !!r.diff).length,
    [ledger.rows]
  );
  const totalAttention =
    ledger.nones.length +
    ledger.props.length +
    badCheckpointsCount +
    pendingAlerts.length;

  const activeAcc: Account | undefined =
    accById(D, selectedAccId) || openAccs[0];

  const activeAccCps = useMemo(() => {
    if (!activeAcc) return [];
    return ledger.rows
      .filter((r) => r.a.id === activeAcc.id)
      .sort((x, y) =>
        x.cp.ngay < y.cp.ngay
          ? 1
          : x.cp.ngay > y.cp.ngay
          ? -1
          : x.cp.chot_luc < y.cp.chot_luc
          ? 1
          : -1
      );
  }, [ledger.rows, activeAcc]);

  const activeProp = useMemo(
    () =>
      activeAcc
        ? ledger.props.find((p) => p.a.id === activeAcc.id)
        : undefined,
    [ledger.props, activeAcc]
  );

  const activeNone = useMemo(
    () =>
      activeAcc
        ? ledger.nones.some((n) => n.a.id === activeAcc.id)
        : false,
    [ledger.nones, activeAcc]
  );

  const activeAccTxs = useMemo(() => {
    if (!activeAcc) return [];
    return viewGd(D, q)
      .filter(
        (t) =>
          t.trang_thai === 'ok' &&
          (who === 'all' || t.nguoi_id === D.me.id) &&
          (t.tai_khoan_id === activeAcc.id ||
            t.tai_khoan_den_id === activeAcc.id)
      )
      .sort(
        (a, b) =>
          b.ngay.localeCompare(a.ngay) ||
          ((b.tao_luc || '9') + b.id).localeCompare((a.tao_luc || '9') + a.id)
      )
      .slice(0, 20);
  }, [D, q, activeAcc, who]);

  const activeAccAfterBalances = useMemo(() => {
    const map = new Map<string, number>();
    if (!activeAcc) return map;
    const userIds = new Set<string>([D.me.id]);
    if (who === 'all') {
      activeAccTxs.forEach((t) => userIds.add(t.nguoi_id));
    }
    userIds.forEach((uid) => {
      const fallbackNat =
        uid === D.me.id
          ? ledger.liveBalanceByAcc[activeAcc.id]?.co
            ? ledger.liveBalanceByAcc[activeAcc.id].nat
            : null
          : bcData?.tai_khoan.find(
              (x) => x.id === activeAcc.id && x.nguoi_id === uid
            )?.nat ?? null;
      const userMap = accountRunningBalances(D, q, activeAcc, uid, fallbackNat);
      userMap.forEach((val, txId) => map.set(txId, val));
    });
    return map;
  }, [D, q, activeAcc, who, activeAccTxs, ledger.liveBalanceByAcc, bcData]);

  const vndOpenAccs = useMemo(
    () => openAccs.filter((a) => a.tien_te === 'VND'),
    [openAccs]
  );

  const getUserBalancesForAcc = (a: Account) => {
    const users = D.users.filter(
      (u) =>
        u.trang_thai === 'hoat_dong' && (who === 'all' || u.id === D.me.id)
    );
    return users
      .map((u) => {
        if (u.id === D.me.id) {
          const live = ledger.liveBalanceByAcc[a.id];
          return live?.co ? { user: u, nat: live.nat } : null;
        }
        const entry = bcData?.tai_khoan.find(
          (x) => x.id === a.id && x.nguoi_id === u.id
        );
        return entry && entry.nat !== null ? { user: u, nat: entry.nat } : null;
      })
      .filter(Boolean) as { user: { id: string; ten: string }; nat: number }[];
  };

  const getAccBadge = (a: Account) => {
    const hasNone = ledger.nones.some((n) => n.a.id === a.id);
    if (hasNone) return { text: 'Chưa chốt đầu', cls: 'text-amber-600 dark:text-amber-400' };
    const bad = ledger.rows.find((r) => r.a.id === a.id && r.diff);
    if (bad && bad.diff !== null) {
      return {
        text: `Lệch ${signed(bad.diff)}`,
        cls: 'text-[#E53935] dark:text-[#FF6B6B]',
      };
    }
    const prop = ledger.props.find((p) => p.a.id === a.id);
    if (prop) {
      return {
        text: `Mới ${signed(dispNat(a, prop.mv))}`,
        cls: 'text-amber-600 dark:text-amber-400',
      };
    }
    return { text: 'Khớp ✓', cls: 'text-emerald-600 dark:text-emerald-400' };
  };

  const submitQuickDraft = (a: Account, propNat?: number) => {
    const key = a.id;
    const raw = (draftVals[key] ?? '').trim();
    const sign = draftSigns[key] ?? defaultSignForAcc(a);
    const val = raw
      ? parseSignedInput(raw, sign)
      : propNat !== undefined
      ? propNat
      : NaN;
    if (!isFinite(val)) return;
    const ngay = draftDates[key] || today();
    setDraftVals((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setDraftSigns((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setDraftDates((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    onSaveCheckpoint(
      { id: nid('d'), tai_khoan_id: a.id, ngay, so_du: val },
      `Đã chốt ${a.ten}: ${fmt(val)}${a.tien_te === 'USD' ? '$' : 'k'}`
    );
  };

  const submitNewCheckpoint = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAcc) return;
    const val = parseSignedInput(newCpVal, newCpSign);
    if (!isFinite(val)) return;
    onSaveCheckpoint(
      {
        id: nid('d'),
        tai_khoan_id: activeAcc.id,
        ngay: newCpDate || today(),
        so_du: val,
      },
      `Đã chốt ${activeAcc.ten}: ${fmt(val)}${
        activeAcc.tien_te === 'USD' ? '$' : 'k'
      }`
    );
    setAddingCp(false);
    setNewCpVal('');
    setNewCpSign(defaultSignForAcc(activeAcc));
    setNewCpDate(today());
  };

  const todayStr = today();
  const yestStr = useMemo(
    () => new Date(Date.parse(todayStr) - 864e5).toISOString().slice(0, 10),
    [todayStr]
  );

  const renderInlineCalendar = (
    curDate: string,
    onPick: (ymd: string) => void
  ) => {
    const [calY, calM] = calMonth.split('-').map(Number);
    const calFirstUtc = new Date(Date.UTC(calY, calM - 1, 1));
    const calDaysInMonth = new Date(Date.UTC(calY, calM, 0)).getUTCDate();
    const calStartOffset = (calFirstUtc.getUTCDay() + 6) % 7;
    const calCells: (number | null)[] = [];
    for (let i = 0; i < calStartOffset; i++) calCells.push(null);
    for (let d = 1; d <= calDaysInMonth; d++) calCells.push(d);

    return (
      <div className="mt-2 p-2.5 rounded-2xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => setCalMonth(shiftMonth(calMonth, -1))}
              aria-label="Tháng trước"
              className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-[13.5px] font-bold text-slate-900 dark:text-white tabular-nums min-w-[82px] text-center">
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
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                onPick(yestStr);
                setCalMonth(yestStr.slice(0, 7));
                setActiveDatePicker(null);
              }}
              className={`h-7 px-2 rounded-lg text-[12.5px] font-semibold border cursor-pointer ${
                curDate === yestStr
                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900'
                  : 'bg-white dark:bg-[#182026] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
              }`}
            >
              Hôm qua
            </button>
            <button
              type="button"
              onClick={() => {
                onPick(todayStr);
                setCalMonth(todayStr.slice(0, 7));
                setActiveDatePicker(null);
              }}
              className={`h-7 px-2 rounded-lg text-[12.5px] font-semibold border cursor-pointer ${
                curDate === todayStr
                  ? 'bg-[#EF5350] text-white border-[#EF5350]'
                  : 'bg-white dark:bg-[#182026] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
              }`}
            >
              Hôm nay
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 text-center text-[12px] font-semibold text-slate-400">
          {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((w) => (
            <div key={w} className="py-0.5">
              {w}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1">
          {calCells.map((dayNum, idx) => {
            if (!dayNum) return <div key={idx} className="h-8" />;
            const ymd = `${calMonth}-${String(dayNum).padStart(2, '0')}`;
            const isFuture = ymd > todayStr;
            const isSelected = ymd === curDate;
            const isTodayCell = ymd === todayStr;
            return (
              <button
                key={ymd}
                type="button"
                disabled={isFuture}
                onClick={() => {
                  onPick(ymd);
                  setActiveDatePicker(null);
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

        <div className="pt-1.5 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
          <span className="text-[12.5px] text-slate-500 shrink-0">
            Hoặc nhập ngày:
          </span>
          <input
            type="date"
            max={todayStr}
            value={curDate}
            onChange={(e) => {
              const v = e.target.value;
              if (v && v <= todayStr) {
                onPick(v);
                setCalMonth(v.slice(0, 7));
                setActiveDatePicker(null);
              }
            }}
            className="h-8 px-2 rounded-lg bg-white dark:bg-[#182026] border border-slate-200 dark:border-slate-700 text-[13px] text-slate-800 dark:text-slate-100 min-w-0"
          />
        </div>
      </div>
    );
  };

  const renderDetailPanel = () => {
    if (!activeAcc) {
      return (
        <div className="bg-white dark:bg-[#182026] rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500">
          Chưa có tài khoản nào. Vào mục Khác để thêm tài khoản.
        </div>
      );
    }

    const live = ledger.liveBalanceByAcc[activeAcc.id];
    const accColorHex = accColor(D, activeAcc);
    const activeDraftDate = draftDates[activeAcc.id] || todayStr;
    const activeDraftSign =
      draftSigns[activeAcc.id] ?? defaultSignForAcc(activeAcc);

    return (
      <div className="space-y-2.5">
        {/* Selected Account Header */}
        <div className="bg-white dark:bg-[#182026] rounded-2xl border border-slate-200 dark:border-slate-800 p-3">
          <div className="flex items-start justify-between gap-2.5">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: accColorHex }}
                />
                <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                  {accFullName(D, activeAcc)}
                </h3>
                <span className="text-[13px] text-slate-400 shrink-0">
                  {activeAcc.tien_te}
                </span>
              </div>
              <p className="text-[13px] text-slate-500 dark:text-slate-400 mt-1">
                Số dư theo sổ của {D.me.ten}:{' '}
                <strong
                  className={`font-num ${
                    live?.co && live.nat < 0
                      ? 'text-[#E53935] dark:text-[#FF6B6B]'
                      : 'text-slate-900 dark:text-white'
                  }`}
                >
                  {live?.co
                    ? `${fmt(live.nat)}${activeAcc.tien_te === 'USD' ? '$' : 'k'}`
                    : 'Chưa chốt đầu'}
                </strong>
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setAddingCp((v) => !v);
                setNewCpDate(todayStr);
                setNewCpVal('');
                setNewCpSign(defaultSignForAcc(activeAcc));
                setActiveDatePicker(null);
              }}
              className="h-9 px-3 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[13px] font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Chốt mới
            </button>
          </div>

          {/* Quick Draft: Opening Balance or New Movement */}
          {(activeNone || activeProp) && (
            <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800">
              <div className="text-[13px] font-semibold text-amber-700 dark:text-amber-300 mb-2">
                {activeNone
                  ? 'Tài khoản chưa có số dư ban đầu'
                  : `Có phát sinh mới (${signed(
                      dispNat(activeAcc, activeProp!.mv)
                    )}) sau lần chốt cuối`}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setCalMonth(activeDraftDate.slice(0, 7));
                    setActiveDatePicker((p) => (p === 'draft' ? null : 'draft'));
                  }}
                  className={`h-9 px-2 rounded-xl border flex items-center gap-1 text-[13px] font-semibold shrink-0 whitespace-nowrap cursor-pointer transition-colors ${
                    activeDatePicker === 'draft'
                      ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white'
                      : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <Calendar className="w-3.5 h-3.5 opacity-75 shrink-0" />
                  <span>{dateShort(activeDraftDate)}</span>
                </button>
                <div className="flex items-center flex-1 min-w-0 h-9 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 focus-within:border-[#EF5350] overflow-hidden">
                  <button
                    type="button"
                    onClick={() =>
                      setDraftSigns((prev) => ({
                        ...prev,
                        [activeAcc.id]: activeDraftSign === '-' ? '+' : '-',
                      }))
                    }
                    aria-label="Đổi dấu âm / dương"
                    title="Bấm để đổi dấu − / +"
                    className={`w-9 h-full border-r border-slate-200 dark:border-slate-700 flex items-center justify-center text-base font-extrabold shrink-0 cursor-pointer transition-colors ${
                      activeDraftSign === '-'
                        ? 'bg-rose-50 dark:bg-rose-950/40 text-[#E53935] dark:text-[#FF6B6B]'
                        : 'bg-blue-50 dark:bg-blue-950/40 text-[#2563EB] dark:text-[#60A5FA]'
                    }`}
                  >
                    {activeDraftSign === '-' ? '−' : '+'}
                  </button>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={draftVals[activeAcc.id] ?? ''}
                    onChange={(e) =>
                      applyTypedSign(
                        e.target.value,
                        (s) =>
                          setDraftSigns((prev) => ({
                            ...prev,
                            [activeAcc.id]: s,
                          })),
                        (v) =>
                          setDraftVals((prev) => ({
                            ...prev,
                            [activeAcc.id]: v,
                          }))
                      )
                    }
                    placeholder={
                      activeProp
                        ? `Sổ: ${fmt(activeProp.nat)}`
                        : activeDraftSign === '-'
                        ? 'Số tiền đang nợ...'
                        : 'Số dư thực tế...'
                    }
                    className="font-num flex-1 min-w-0 w-full h-full px-2.5 bg-transparent text-sm text-right text-slate-900 dark:text-white focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveDatePicker(null);
                    submitQuickDraft(activeAcc, activeProp?.nat);
                  }}
                  className="h-9 px-3 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-[13px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  Chốt
                </button>
              </div>
              {activeDatePicker === 'draft' &&
                renderInlineCalendar(activeDraftDate, (ymd) =>
                  setDraftDates((prev) => ({
                    ...prev,
                    [activeAcc.id]: ymd,
                  }))
                )}
            </div>
          )}

          {/* Add New Checkpoint Form */}
          {addingCp && (
            <form
              onSubmit={(e) => {
                setActiveDatePicker(null);
                submitNewCheckpoint(e);
              }}
              className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800"
            >
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setCalMonth(newCpDate.slice(0, 7));
                    setActiveDatePicker((p) => (p === 'newCp' ? null : 'newCp'));
                  }}
                  className={`h-9 px-2 rounded-xl border flex items-center gap-1 text-[13px] font-semibold shrink-0 whitespace-nowrap cursor-pointer transition-colors ${
                    activeDatePicker === 'newCp'
                      ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white'
                      : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <Calendar className="w-3.5 h-3.5 opacity-75 shrink-0" />
                  <span>{dateShort(newCpDate)}</span>
                </button>
                <div className="flex items-center flex-1 min-w-0 h-9 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 focus-within:border-[#EF5350] overflow-hidden">
                  <button
                    type="button"
                    onClick={() =>
                      setNewCpSign((s) => (s === '-' ? '+' : '-'))
                    }
                    aria-label="Đổi dấu âm / dương"
                    title="Bấm để đổi dấu − / +"
                    className={`w-9 h-full border-r border-slate-200 dark:border-slate-700 flex items-center justify-center text-base font-extrabold shrink-0 cursor-pointer transition-colors ${
                      newCpSign === '-'
                        ? 'bg-rose-50 dark:bg-rose-950/40 text-[#E53935] dark:text-[#FF6B6B]'
                        : 'bg-blue-50 dark:bg-blue-950/40 text-[#2563EB] dark:text-[#60A5FA]'
                    }`}
                  >
                    {newCpSign === '-' ? '−' : '+'}
                  </button>
                  <input
                    type="text"
                    inputMode="decimal"
                    autoFocus
                    value={newCpVal}
                    onChange={(e) =>
                      applyTypedSign(e.target.value, setNewCpSign, setNewCpVal)
                    }
                    placeholder={
                      newCpSign === '-'
                        ? 'Số tiền đang nợ...'
                        : 'Số dư thực tế...'
                    }
                    className="font-num flex-1 min-w-0 w-full h-full px-2.5 bg-transparent text-sm text-right text-slate-900 dark:text-white focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="h-9 px-3 rounded-xl bg-[#EF5350] text-white text-[13px] font-semibold shrink-0 cursor-pointer"
                >
                  Lưu
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAddingCp(false);
                    setActiveDatePicker(null);
                  }}
                  aria-label="Hủy"
                  className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {activeDatePicker === 'newCp' &&
                renderInlineCalendar(newCpDate, (ymd) => setNewCpDate(ymd))}
            </form>
          )}
        </div>

        {/* Checkpoints History */}
        <div className="bg-white dark:bg-[#182026] rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-3.5 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <h4 className="text-[13px] font-bold text-slate-700 dark:text-slate-200 truncate">
              Điểm chốt số dư ({activeAccCps.length})
            </h4>
          </div>

          {!activeAccCps.length ? (
            <div className="p-4 text-center text-[13px] text-slate-400">
              Chưa có điểm chốt nào cho tài khoản này.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {activeAccCps.map((r) => {
                const isEd = editingCpId === r.cp.id;
                const dispVal = dispNat(activeAcc, r.cp.so_nguyen_te);
                return (
                  <div
                    key={r.cp.id}
                    className={`px-3.5 py-1.5 ${
                      r.diff
                        ? 'bg-amber-50/60 dark:bg-amber-950/20'
                        : ''
                    }`}
                  >
                    {isEd ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <input
                          type="date"
                          max={today()}
                          value={editCpDate}
                          onChange={(e) => setEditCpDate(e.target.value)}
                          className="h-8 px-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[13px] shrink-0"
                        />
                        <div className="flex items-center flex-1 min-w-[120px] h-8 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 focus-within:border-[#EF5350] overflow-hidden">
                          <button
                            type="button"
                            onClick={() =>
                              setEditCpSign((s) => (s === '-' ? '+' : '-'))
                            }
                            aria-label="Đổi dấu âm / dương"
                            title="Bấm để đổi dấu − / +"
                            className={`w-8 h-full border-r border-slate-200 dark:border-slate-700 flex items-center justify-center text-sm font-extrabold shrink-0 cursor-pointer transition-colors ${
                              editCpSign === '-'
                                ? 'bg-rose-50 dark:bg-rose-950/40 text-[#E53935] dark:text-[#FF6B6B]'
                                : 'bg-blue-50 dark:bg-blue-950/40 text-[#2563EB] dark:text-[#60A5FA]'
                            }`}
                          >
                            {editCpSign === '-' ? '−' : '+'}
                          </button>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={editCpVal}
                            onChange={(e) =>
                              applyTypedSign(
                                e.target.value,
                                setEditCpSign,
                                setEditCpVal
                              )
                            }
                            className="font-num flex-1 min-w-0 w-full h-full px-2 bg-transparent text-sm text-right focus:outline-none"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const v = parseSignedInput(editCpVal, editCpSign);
                            if (isFinite(v)) {
                              onSaveCheckpoint({
                                id: r.cp.id,
                                tai_khoan_id: activeAcc.id,
                                ngay: editCpDate || r.cp.ngay,
                                so_du: v,
                              });
                            }
                            setEditingCpId(null);
                          }}
                          className="h-8 px-2.5 rounded-lg bg-teal-700 text-white text-[13px] font-semibold shrink-0 cursor-pointer"
                        >
                          Lưu
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingCpId(null)}
                          className="h-8 px-2 rounded-lg text-[13px] text-slate-500 shrink-0 cursor-pointer"
                        >
                          Hủy
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCpId(r.cp.id);
                            setEditCpDate(r.cp.ngay);
                            setEditCpSign(
                              dispVal < 0
                                ? '-'
                                : dispVal > 0
                                ? '+'
                                : defaultSignForAcc(activeAcc)
                            );
                            setEditCpVal(String(Math.abs(dispVal)));
                          }}
                          className="flex items-center gap-3 text-left min-w-0 flex-1 cursor-pointer"
                        >
                          <span className="text-[13px] font-medium text-slate-500 w-12 shrink-0 tabular-nums">
                            {dateShort(r.cp.ngay)}
                          </span>
                          <span
                            className={`font-num text-[15px] font-bold ${
                              dispVal < 0
                                ? 'text-[#E53935] dark:text-[#FF6B6B]'
                                : 'text-slate-900 dark:text-white'
                            }`}
                          >
                            {fmt(dispVal)}
                            {activeAcc.tien_te === 'USD' ? '$' : 'k'}
                          </span>
                          <span
                            className={`font-num text-[13px] font-semibold ${
                              r.first
                                ? 'text-slate-400'
                                : r.diff === 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : r.diff && r.diff < 0
                                ? 'text-[#E53935]'
                                : 'text-[#2563EB]'
                            }`}
                          >
                            {r.first
                              ? 'mở đầu'
                              : r.diff === 0
                              ? 'khớp ✓'
                              : `lệch ${signed(r.diff || 0)}`}
                          </span>
                        </button>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {!!r.diff && (
                            <button
                              type="button"
                              onClick={() =>
                                onAssignDiff({
                                  mode: r.diff! < 0 ? 'chi' : 'thu',
                                  acc: activeAcc.id,
                                  ngay: r.cp.ngay,
                                  amt: String(Math.abs(r.diff!)),
                                  cs: r.cp.id,
                                })
                              }
                              className="h-7 px-2.5 rounded-lg bg-[#EF5350] text-white text-[13px] font-semibold cursor-pointer"
                            >
                              Gán
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              onDeleteCheckpoint(r.cp.id, {
                                id: r.cp.id,
                                tai_khoan_id: activeAcc.id,
                                ngay: r.cp.ngay,
                                so_du: dispVal,
                              })
                            }
                            aria-label="Xóa điểm chốt"
                            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Account Recent Transactions */}
        <div className="bg-white dark:bg-[#182026] rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-3.5 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <h4 className="text-[13px] font-bold text-slate-700 dark:text-slate-200 truncate">
              Giao dịch gần đây · {accFullName(D, activeAcc)}
            </h4>
          </div>
          {!activeAccTxs.length ? (
            <div className="p-4 text-center text-[13px] text-slate-400">
              Chưa có giao dịch gần đây.
            </div>
          ) : (
            <>
              <div className="px-3 sm:px-3.5 py-1.5 bg-slate-50/80 dark:bg-slate-900/50 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2 text-[13px] font-semibold text-slate-500 dark:text-slate-400">
                <span className="flex-1 min-w-0">Giao dịch</span>
                <span className="w-[78px] sm:w-28 text-right shrink-0">
                  Phát sinh
                </span>
                <span className="w-[78px] sm:w-28 text-right shrink-0">
                  Số dư sau
                </span>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {activeAccTxs.map((t) => {
                  const cn = t.chuyen_id
                    ? D.cn.find((c) => c.id === t.chuyen_id)
                    : undefined;
                  const isChuyenOut =
                    t.loai === 'chuyen' && t.tai_khoan_id === activeAcc.id;
                  const isChuyenIn =
                    t.loai === 'chuyen' && t.tai_khoan_den_id === activeAcc.id;
                  const isNeg =
                    t.loai === 'chi' ||
                    t.loai === 'chuyen_di' ||
                    isChuyenOut ||
                    (t.loai === 'dinh_gia_lai' && t.so_tien_kvnd < 0) ||
                    (t.loai === 'mo_dau' && t.so_tien_nguyen_te < 0);
                  const isPos =
                    t.loai === 'thu' ||
                    t.loai === 'chuyen_den' ||
                    t.loai === 'chuyen_hoan' ||
                    isChuyenIn ||
                    (t.loai === 'dinh_gia_lai' && t.so_tien_kvnd > 0) ||
                    (t.loai === 'mo_dau' && t.so_tien_nguyen_te > 0);
                  const rawAmt = isChuyenIn
                    ? t.so_tien_den ?? t.so_tien_nguyen_te
                    : t.loai === 'dinh_gia_lai'
                    ? Math.abs(t.so_tien_kvnd)
                    : Math.abs(t.so_tien_nguyen_te);
                  const unitStr =
                    t.loai === 'dinh_gia_lai'
                      ? 'k'
                      : activeAcc.tien_te === 'USD'
                      ? '$'
                      : 'k';
                  const accUnit = activeAcc.tien_te === 'USD' ? '$' : 'k';
                  const afterBal = activeAccAfterBalances.get(t.id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onSelectTx(t)}
                      className="w-full px-3 sm:px-3.5 py-1.5 flex items-center gap-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                    >
                      <div className="flex-1 min-w-0">
                        <div className="text-[14px] font-semibold text-slate-800 dark:text-slate-100 truncate leading-snug">
                          {t.danh_muc_id
                            ? catLabel(D, t.danh_muc_id)
                            : isChuyenOut
                            ? `Chuyển sang ${accFullName(
                                D,
                                accById(D, t.tai_khoan_den_id)
                              )}`
                            : isChuyenIn
                            ? `Nhận từ ${accFullName(
                                D,
                                accById(D, t.tai_khoan_id)
                              )}`
                            : t.loai === 'chuyen_di'
                            ? `Chuyển cho ${
                                cn ? uname(D, cn.den_nguoi_id) : '?'
                              }`
                            : t.loai === 'chuyen_den'
                            ? `Nhận từ ${cn ? uname(D, cn.tu_nguoi_id) : '?'}`
                            : t.loai === 'chuyen_hoan'
                            ? 'Hoàn tiền chuyển'
                            : t.loai === 'mo_dau'
                            ? 'Số dư mở đầu'
                            : t.loai === 'dinh_gia_lai'
                            ? 'Định giá lại'
                            : t.loai}
                        </div>
                        <div className="text-[13px] text-slate-400 truncate">
                          {dateShort(t.ngay)} · {uname(D, t.nguoi_id)}
                          {t.ghi_chu ? ` · ${t.ghi_chu}` : ''}
                        </div>
                      </div>
                      <span
                        className={`font-num text-[13px] sm:text-[14px] font-bold w-[78px] sm:w-28 text-right shrink-0 ${
                          isNeg
                            ? 'text-[#E53935] dark:text-[#FF6B6B]'
                            : isPos
                            ? 'text-[#2563EB] dark:text-[#60A5FA]'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {isNeg ? '−' : isPos ? '+' : ''}
                        {fmt(rawAmt)}
                        {unitStr}
                      </span>
                      <span
                        className={`font-num text-[13px] sm:text-[14px] font-semibold w-[78px] sm:w-28 text-right shrink-0 ${
                          afterBal === undefined
                            ? 'text-slate-400'
                            : afterBal < 0
                            ? 'text-[#E53935] dark:text-[#FF6B6B]'
                            : 'text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {afterBal !== undefined
                          ? `${fmt(afterBal)}${accUnit}`
                          : '—'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="bg-white dark:bg-[#182026] border-b border-slate-200 dark:border-slate-800 px-3.5 py-2 flex items-center justify-between gap-2">
        <h1 className="text-base font-bold text-slate-900 dark:text-white">
          Tài sản & Đối soát
        </h1>

        <div className="flex items-center gap-2">
          <div className="flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => onWhoChange('me')}
              className={`px-3 h-8 rounded-lg text-[13px] font-semibold transition-colors cursor-pointer ${
                who === 'me'
                  ? 'bg-white dark:bg-[#182026] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Tôi
            </button>
            <button
              type="button"
              onClick={() => onWhoChange('all')}
              className={`px-3 h-8 rounded-lg text-[13px] font-semibold transition-colors cursor-pointer ${
                who === 'all'
                  ? 'bg-white dark:bg-[#182026] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Cả nhà
            </button>
          </div>
        </div>
      </div>

      {/* Money Manager 3-Column Net Worth Summary */}
      <div className="grid grid-cols-3 bg-white dark:bg-[#182026] border-b border-slate-200 dark:border-slate-800 divide-x divide-slate-100 dark:divide-slate-800">
        <div className="py-1.5 px-2.5 text-center">
          <div className="text-[12.5px] text-slate-500 dark:text-slate-400 leading-tight">
            Tài sản
          </div>
          <div className="font-num text-[15px] font-bold text-[#2563EB] dark:text-[#60A5FA] truncate leading-tight mt-0.5">
            {fmt(netSummary.assets)}k
          </div>
        </div>
        <div className="py-1.5 px-2.5 text-center">
          <div className="text-[12.5px] text-slate-500 dark:text-slate-400 leading-tight">
            Nợ
          </div>
          <div className="font-num text-[15px] font-bold text-[#E53935] dark:text-[#FF6B6B] truncate leading-tight mt-0.5">
            {fmt(netSummary.debts)}k
          </div>
        </div>
        <div className="py-1.5 px-2.5 text-center">
          <div className="text-[12.5px] text-slate-500 dark:text-slate-400 leading-tight">
            Tổng ròng
          </div>
          <div className="font-num text-[15px] font-bold text-slate-900 dark:text-white truncate leading-tight mt-0.5">
            {fmt(netSummary.net)}k
          </div>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden p-2 sm:p-3.5 pb-24 lg:pb-8">
        <div className="max-w-5xl mx-auto space-y-2">
          {/* Family Transfer & Thu/Chi Notifications */}
          {pendingAlerts.length > 0 && (
            <div className="bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 rounded-2xl p-3 space-y-2">
              <div className="flex items-center gap-2 text-[13px] font-bold text-teal-800 dark:text-teal-200">
                <ArrowDownLeft className="w-4 h-4 shrink-0" />
                <span>
                  Thông báo giao dịch nội bộ ({pendingAlerts.length})
                </span>
              </div>
              <div className="space-y-2">
                {pendingAlerts.map(({ cn, meta }) => {
                  const chosenAcc =
                    receiveAccMap[cn.id] || vndOpenAccs[0]?.id || defAcc(D);
                  const partnerName = uname(D, meta.byUserId);
                  const myLinkedTx = D.gd.find(
                    (t) =>
                      t.trang_thai === 'ok' &&
                      ((meta.txId && t.id === meta.txId) ||
                        (t.chuyen_id === cn.id && t.nguoi_id === D.me.id))
                  );
                  const autoAcc = accById(
                    D,
                    meta.accId ||
                      myLinkedTx?.tai_khoan_id ||
                      (cn.tu_nguoi_id === D.me.id
                        ? cn.tu_tai_khoan_id
                        : cn.den_tai_khoan_id)
                  );

                  if (meta.kind === 'info_add') {
                    const isIn =
                      meta.srcLoai === 'chuyen_den' || meta.srcLoai === 'thu';
                    const headline =
                      meta.srcLoai === 'chuyen_den'
                        ? `${partnerName} chuyển cho bạn`
                        : meta.srcLoai === 'chuyen_di'
                        ? `${partnerName} ghi nhận nhận từ bạn`
                        : meta.srcLoai === 'thu'
                        ? `${partnerName} ghi Chi cho bạn`
                        : `${partnerName} ghi Thu từ bạn`;
                    return (
                      <div
                        key={cn.id}
                        className="bg-white dark:bg-[#182026] rounded-xl p-2.5 border border-teal-100 dark:border-teal-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-[15px] font-bold text-slate-900 dark:text-white">
                            {headline}{' '}
                            <span
                              className={`font-num ${
                                isIn
                                  ? 'text-[#2563EB] dark:text-[#60A5FA]'
                                  : 'text-[#E53935] dark:text-[#FF6B6B]'
                              }`}
                            >
                              {isIn ? '+' : '−'}
                              {fmt(cn.so_tien_kvnd)}k
                            </span>
                          </div>
                          <div className="text-[13px] text-slate-500">
                            Đã tự ghi {isIn ? 'vào' : 'từ'}{' '}
                            {autoAcc ? accFullName(D, autoAcc) : 'TK mặc định'}
                            {meta.dmId ? ` · ${catLabel(D, meta.dmId)}` : ''} ·{' '}
                            {dateShort(cn.ngay)}
                            {cn.ghi_chu ? ` · ${cn.ghi_chu}` : ''}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {myLinkedTx && (
                            <button
                              type="button"
                              onClick={() => onSelectTx(myLinkedTx)}
                              className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[13px] font-semibold cursor-pointer"
                            >
                              Sửa
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onSyncTransfer(cn.id, 'dismiss')}
                            className="h-9 px-3.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-[13px] font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Đã hiểu
                          </button>
                        </div>
                      </div>
                    );
                  }

                  if (meta.kind === 'info_edit') {
                    const oldVal = meta.oldAmt;
                    const newVal =
                      meta.newAmt !== undefined ? meta.newAmt : cn.so_tien_kvnd;
                    const amtChanged =
                      oldVal !== undefined && Math.abs(oldVal - newVal) > 0.001;
                    return (
                      <div
                        key={cn.id}
                        className="bg-white dark:bg-[#182026] rounded-xl p-2.5 border border-amber-200 dark:border-amber-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-[15px] font-bold text-slate-900 dark:text-white">
                            {partnerName} đã sửa giao dịch:{' '}
                            {amtChanged ? (
                              <>
                                <span className="font-num text-slate-400 line-through">
                                  {fmt(oldVal!)}k
                                </span>{' '}
                                →{' '}
                                <span className="font-num text-amber-700 dark:text-amber-300">
                                  {fmt(newVal)}k
                                </span>
                              </>
                            ) : (
                              <span className="font-num text-amber-700 dark:text-amber-300">
                                {fmt(newVal)}k
                              </span>
                            )}
                          </div>
                          <div className="text-[13px] text-slate-500">
                            Đã tự cập nhật bên bạn
                            {autoAcc ? ` (${accFullName(D, autoAcc)})` : ''} ·{' '}
                            {dateShort(cn.ngay)}
                            {cn.ghi_chu ? ` · ${cn.ghi_chu}` : ''}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {myLinkedTx && (
                            <button
                              type="button"
                              onClick={() => onSelectTx(myLinkedTx)}
                              className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[13px] font-semibold cursor-pointer"
                            >
                              Sửa
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onSyncTransfer(cn.id, 'dismiss')}
                            className="h-9 px-3.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-[13px] font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Đã hiểu
                          </button>
                        </div>
                      </div>
                    );
                  }

                  if (meta.kind === 'info_del') {
                    const oldVal =
                      meta.oldAmt !== undefined ? meta.oldAmt : cn.so_tien_kvnd;
                    return (
                      <div
                        key={cn.id}
                        className="bg-white dark:bg-[#182026] rounded-xl p-2.5 border border-rose-200 dark:border-rose-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-[15px] font-bold text-slate-900 dark:text-white">
                            {partnerName} đã xóa giao dịch{' '}
                            <span className="font-num text-[#E53935] dark:text-[#FF6B6B]">
                              {fmt(oldVal)}k
                            </span>
                          </div>
                          <div className="text-[13px] text-slate-500">
                            Đã tự hủy khoản tương ứng bên bạn
                            {autoAcc ? ` (${accFullName(D, autoAcc)})` : ''} ·{' '}
                            {dateShort(cn.ngay)}
                            {cn.ghi_chu ? ` · ${cn.ghi_chu}` : ''}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onSyncTransfer(cn.id, 'dismiss')}
                            className="h-9 px-3.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-[13px] font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Đã hiểu
                          </button>
                        </div>
                      </div>
                    );
                  }

                  if (meta.kind === 'confirm_in') {
                    return (
                      <div
                        key={cn.id}
                        className="bg-white dark:bg-[#182026] rounded-xl p-2.5 border border-teal-100 dark:border-teal-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div>
                          <div className="text-[15px] font-bold text-slate-900 dark:text-white">
                            {partnerName} gửi{' '}
                            <span className="font-num text-teal-700 dark:text-teal-300">
                              {fmt(cn.so_tien_kvnd)}k
                            </span>
                          </div>
                          <div className="text-[13px] text-slate-500">
                            {dateShort(cn.ngay)}
                            {cn.ghi_chu ? ` · ${cn.ghi_chu}` : ''}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <select
                            value={chosenAcc}
                            onChange={(e) =>
                              setReceiveAccMap((prev) => ({
                                ...prev,
                                [cn.id]: e.target.value,
                              }))
                            }
                            className="h-9 w-full sm:w-auto max-w-full min-w-0 px-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[13px] font-medium"
                          >
                            {vndOpenAccs.map((a) => (
                              <option key={a.id} value={a.id}>
                                {accFullName(D, a)}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => onConfirmTransfer(cn.id, chosenAcc)}
                            className="h-9 px-3 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-[13px] font-semibold cursor-pointer"
                          >
                            Nhận
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onAssignDiff({
                                mode: 'thu',
                                acc: chosenAcc,
                                ngay: cn.ngay,
                                amt: String(cn.so_tien_kvnd),
                                note: cn.ghi_chu || `Nhận từ ${partnerName}`,
                                cnId: cn.id,
                              })
                            }
                            className="h-9 px-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[13px] font-semibold cursor-pointer"
                          >
                            Gán lệch
                          </button>
                          <button
                            type="button"
                            onClick={() => onCancelTransfer(cn.id)}
                            aria-label="Từ chối"
                            className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 hover:text-red-600 cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  }

                  if (meta.kind === 'confirm_out') {
                    return (
                      <div
                        key={cn.id}
                        className="bg-white dark:bg-[#182026] rounded-xl p-2.5 border border-teal-100 dark:border-teal-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div>
                          <div className="text-[15px] font-bold text-slate-900 dark:text-white">
                            {partnerName} đã ghi nhận nhận{' '}
                            <span className="font-num text-[#E53935] dark:text-[#FF6B6B]">
                              {fmt(cn.so_tien_kvnd)}k
                            </span>{' '}
                            từ bạn
                          </div>
                          <div className="text-[13px] text-slate-500">
                            {dateShort(cn.ngay)}
                            {cn.ghi_chu ? ` · ${cn.ghi_chu}` : ''}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <select
                            value={chosenAcc}
                            onChange={(e) =>
                              setReceiveAccMap((prev) => ({
                                ...prev,
                                [cn.id]: e.target.value,
                              }))
                            }
                            className="h-9 w-full sm:w-auto max-w-full min-w-0 px-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[13px] font-medium"
                          >
                            {vndOpenAccs.map((a) => (
                              <option key={a.id} value={a.id}>
                                {accFullName(D, a)}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => onConfirmTransfer(cn.id, chosenAcc)}
                            className="h-9 px-3 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-[13px] font-semibold cursor-pointer"
                          >
                            Ghi trừ TK
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onAssignDiff({
                                mode: 'chi',
                                acc: chosenAcc,
                                ngay: cn.ngay,
                                amt: String(cn.so_tien_kvnd),
                                note: cn.ghi_chu || `Chuyển cho ${partnerName}`,
                                cnId: cn.id,
                              })
                            }
                            className="h-9 px-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[13px] font-semibold cursor-pointer"
                          >
                            Gán lệch
                          </button>
                          <button
                            type="button"
                            onClick={() => onSyncTransfer(cn.id, 'dismiss')}
                            className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[13px] font-semibold cursor-pointer"
                          >
                            Đã khớp
                          </button>
                          <button
                            type="button"
                            onClick={() => onCancelTransfer(cn.id)}
                            aria-label="Từ chối"
                            className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 hover:text-red-600 cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  }

                  if (meta.kind === 'thu_chi') {
                    const isSrcChi = meta.srcLoai === 'chi';
                    return (
                      <div
                        key={cn.id}
                        className="bg-white dark:bg-[#182026] rounded-xl p-2.5 border border-teal-100 dark:border-teal-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div>
                          <div className="text-[15px] font-bold text-slate-900 dark:text-white">
                            {partnerName} ghi{' '}
                            {isSrcChi ? 'Chi cho bạn' : 'Thu từ bạn'}:{' '}
                            <span
                              className={`font-num ${
                                isSrcChi
                                  ? 'text-[#2563EB] dark:text-[#60A5FA]'
                                  : 'text-[#E53935] dark:text-[#FF6B6B]'
                              }`}
                            >
                              {fmt(cn.so_tien_kvnd)}k
                            </span>
                          </div>
                          <div className="text-[13px] text-slate-500">
                            {dateShort(cn.ngay)}
                            {meta.dmId ? ` · ${catLabel(D, meta.dmId)}` : ''}
                            {cn.ghi_chu ? ` · ${cn.ghi_chu}` : ''}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              onAssignDiff({
                                mode: isSrcChi ? 'thu' : 'chi',
                                acc: chosenAcc,
                                ngay: cn.ngay,
                                amt: String(cn.so_tien_kvnd),
                                note:
                                  cn.ghi_chu ||
                                  `${isSrcChi ? 'Nhận từ' : 'Chi cho'} ${partnerName}`,
                                cnId: cn.id,
                              })
                            }
                            className="h-9 px-3 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-[13px] font-semibold cursor-pointer"
                          >
                            {isSrcChi ? 'Ghi thu / Gán lệch' : 'Ghi chi / Gán lệch'}
                          </button>
                          <button
                            type="button"
                            onClick={() => onSyncTransfer(cn.id, 'dismiss')}
                            className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[13px] font-semibold cursor-pointer"
                          >
                            Đã khớp
                          </button>
                        </div>
                      </div>
                    );
                  }

                  if (meta.kind === 'edit_sync') {
                    const oldVal =
                      meta.oldAmt !== undefined
                        ? meta.oldAmt
                        : myLinkedTx?.so_tien_kvnd ?? cn.so_tien_kvnd;
                    const newVal =
                      meta.newAmt !== undefined ? meta.newAmt : cn.so_tien_kvnd;
                    const delta = r1(newVal - oldVal);
                    const myIsReceiver = myLinkedTx?.loai === 'chuyen_den';
                    const diffMode: 'chi' | 'thu' = myIsReceiver
                      ? delta >= 0
                        ? 'thu'
                        : 'chi'
                      : delta >= 0
                      ? 'chi'
                      : 'thu';
                    const diffAmt =
                      Math.abs(delta) > 0 ? Math.abs(delta) : newVal;

                    return (
                      <div
                        key={cn.id}
                        className="bg-white dark:bg-[#182026] rounded-xl p-2.5 border border-amber-200 dark:border-amber-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div>
                          <div className="text-[15px] font-bold text-slate-900 dark:text-white">
                            {partnerName} đã sửa khoản chuyển:{' '}
                            <span className="font-num text-slate-500 line-through">
                              {fmt(oldVal)}k
                            </span>{' '}
                            →{' '}
                            <span className="font-num text-amber-700 dark:text-amber-300">
                              {fmt(newVal)}k
                            </span>
                          </div>
                          <div className="text-[13px] text-slate-500">
                            {dateShort(cn.ngay)}
                            {cn.ghi_chu ? ` · ${cn.ghi_chu}` : ''}
                            {delta !== 0
                              ? ` · Chênh lệch ${signed(delta)}k`
                              : ' · Thay đổi ngày / ghi chú'}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSyncTransfer(cn.id, 'apply')}
                            className="h-9 px-3 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-[13px] font-semibold cursor-pointer"
                          >
                            Cập nhật theo {partnerName}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onAssignDiff({
                                mode: diffMode,
                                acc: myLinkedTx?.tai_khoan_id || chosenAcc,
                                ngay: cn.ngay,
                                amt: String(diffAmt),
                                note: `Chỉnh lệch chuyển với ${partnerName}`,
                                cnId: cn.id,
                              })
                            }
                            className="h-9 px-2.5 rounded-lg bg-[#EF5350] hover:bg-[#E53935] text-white text-[13px] font-semibold cursor-pointer"
                          >
                            Gán sai lệch
                          </button>
                          <button
                            type="button"
                            onClick={() => onSyncTransfer(cn.id, 'dismiss')}
                            className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[13px] font-semibold cursor-pointer"
                          >
                            Đã khớp
                          </button>
                        </div>
                      </div>
                    );
                  }

                  // meta.kind === 'delete_sync'
                  const oldVal =
                    meta.oldAmt !== undefined
                      ? meta.oldAmt
                      : myLinkedTx?.so_tien_kvnd ?? cn.so_tien_kvnd;
                  const myIsReceiver = myLinkedTx?.loai === 'chuyen_den';
                  return (
                    <div
                      key={cn.id}
                      className="bg-white dark:bg-[#182026] rounded-xl p-2.5 border border-rose-200 dark:border-rose-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div>
                        <div className="text-[15px] font-bold text-slate-900 dark:text-white">
                          {partnerName} đã xóa khoản chuyển{' '}
                          <span className="font-num text-[#E53935] dark:text-[#FF6B6B]">
                            {fmt(oldVal)}k
                          </span>
                        </div>
                        <div className="text-[13px] text-slate-500">
                          {dateShort(cn.ngay)}
                          {cn.ghi_chu ? ` · ${cn.ghi_chu}` : ''}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onSyncTransfer(cn.id, 'delete_mine')}
                          className="h-9 px-3 rounded-lg bg-[#EF5350] hover:bg-[#E53935] text-white text-[13px] font-semibold cursor-pointer"
                        >
                          Xóa khoản của tôi
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onAssignDiff({
                              mode: myIsReceiver ? 'chi' : 'thu',
                              acc: myLinkedTx?.tai_khoan_id || chosenAcc,
                              ngay: cn.ngay,
                              amt: String(oldVal),
                              note: `Gán lại lệch do ${partnerName} xóa chuyển khoản`,
                              cnId: cn.id,
                            })
                          }
                          className="h-9 px-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[13px] font-semibold cursor-pointer"
                        >
                          Gán sai lệch
                        </button>
                        <button
                          type="button"
                          onClick={() => onSyncTransfer(cn.id, 'dismiss')}
                          className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[13px] font-semibold cursor-pointer"
                        >
                          Giữ lại & Đã khớp
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Reconciliation Attention Banner */}
          {totalAttention > 0 && (
            <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 rounded-2xl px-3.5 py-2 flex items-center justify-between gap-3 text-[13px] text-amber-800 dark:text-amber-200">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  {totalAttention} mục cần kiểm tra / chốt số dư
                </span>
              </div>
              {netSummary.unclosed > 0 && (
                <span className="font-num shrink-0 opacity-80">
                  {netSummary.unclosed} chưa chốt
                </span>
              )}
            </div>
          )}

          {/* Responsive 2-column Split on Desktop: Left = Account Groups, Right = Account Detail & Checkpoints */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-start">
            {/* Accounts List */}
            <div className="lg:col-span-5 space-y-1.5">
              {mainsTk(D).map((main) => {
                const kids = D.tk
                  .filter(
                    (a) => a.parent_id === main.id && a.trang_thai === 'mo'
                  )
                  .sort(byTT);
                if (!kids.length) return null;
                const typeMeta = ACC_TYPE_META[loaiIdx(main)];

                return (
                  <div
                    key={main.id}
                    className="bg-white dark:bg-[#182026] rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
                  >
                    <div className="px-3 py-1 bg-slate-50/80 dark:bg-slate-900/50 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: typeMeta.color }}
                        />
                        <span className="text-[13px] font-bold text-slate-800 dark:text-slate-100">
                          {main.ten}
                        </span>
                      </div>
                      <span className="text-[12.5px] text-slate-400">
                        {typeMeta.label}
                      </span>
                    </div>

                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {kids.map((a) => {
                        const balances = getUserBalancesForAcc(a);
                        const badge = getAccBadge(a);
                        const isSelected = activeAcc?.id === a.id;

                        return (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() => {
                              setSelectedAccId(a.id);
                              setAddingCp(false);
                              setNewCpSign(defaultSignForAcc(a));
                              setEditingCpId(null);
                              setActiveDatePicker(null);
                              setMobileDetailOpen(true);
                            }}
                            className={`w-full px-3 py-1.5 flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer ${
                              isSelected
                                ? 'lg:bg-slate-50 lg:dark:bg-slate-800/60'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="text-[14.5px] font-semibold text-slate-900 dark:text-white truncate leading-tight">
                                {a.ten}
                                {a.tien_te === 'USD' ? ' (USD)' : ''}
                              </div>
                              <div className={`text-[12.5px] font-medium leading-tight mt-0.5 ${badge.cls}`}>
                                {badge.text}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <div className="text-right leading-tight space-y-0.5">
                                {balances.length ? (
                                  balances.map(({ user, nat }) => (
                                    <div
                                      key={user.id}
                                      className="text-[12.5px] text-slate-500 dark:text-slate-400"
                                    >
                                      {`${user.ten}: `}
                                      <span
                                        className={`font-num font-bold ${
                                          nat < 0
                                            ? 'text-[#E53935]'
                                            : 'text-slate-900 dark:text-white'
                                        }`}
                                      >
                                        {fmt(nat)}
                                        {a.tien_te === 'USD' ? '$' : 'k'}
                                      </span>
                                    </div>
                                  ))
                                ) : (
                                  <span className="text-[12.5px] text-slate-400">—</span>
                                )}
                              </div>
                              <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600" />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              <button
                type="button"
                onClick={onGoManageAccounts}
                className="w-full h-11 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-[13px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-[#182026] transition-colors cursor-pointer"
              >
                + Quản lý nhóm & tài khoản trong mục Khác
              </button>
            </div>

            {/* Desktop Detail Panel */}
            <div className="hidden lg:block lg:col-span-7">
              {renderDetailPanel()}
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Account Detail Sheet */}
      {mobileDetailOpen && activeAcc && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end"
          onClick={() => setMobileDetailOpen(false)}
        >
          <div
            className="w-full bg-[#F7F8FA] dark:bg-[#0F1419] rounded-t-3xl max-h-[88dvh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-center pt-2.5 pb-1 bg-white dark:bg-[#182026]">
              <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
            </div>
            <div className="flex items-center justify-between px-4 py-2.5 bg-white dark:bg-[#182026] border-b border-slate-200 dark:border-slate-800">
              <span className="text-sm font-bold text-slate-900 dark:text-white">
                Chi tiết & Chốt số dư
              </span>
              <button
                type="button"
                onClick={() => setMobileDetailOpen(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto overflow-x-hidden p-3 pb-safe">
              {renderDetailPanel()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
