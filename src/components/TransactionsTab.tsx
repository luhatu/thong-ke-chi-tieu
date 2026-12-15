import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Bell,
  ChevronLeft,
  ChevronRight,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { BcNetData, BootData, QueueItem, Transaction } from '../types';
import {
  dayLabel,
  dong,
  fmt,
  r1,
  r2,
  shiftMonth,
  today,
} from '../lib/format';
import {
  accById,
  accColor,
  accFullName,
  accName,
  accountRunningBalances,
  byTT,
  catColor,
  catLabel,
  computeLedger,
  dmById,
  myAccs,
  tacDong,
  uname,
  viewGd,
} from '../lib/ledger';

interface TransactionsTabProps {
  D: BootData;
  q: QueueItem[];
  bcData?: BcNetData | null;
  month: string;
  who: 'me' | 'all';
  pendingCnCount?: number;
  modalOpen?: boolean;
  onMonthChange: (m: string) => void;
  onWhoChange: (w: 'me' | 'all') => void;
  onSelectTx: (tx: Transaction) => void;
  onQuickAddDate?: (ngay: string) => void;
  onGoAccounts?: () => void;
}

export const TransactionsTab: React.FC<TransactionsTabProps> = ({
  D,
  q,
  bcData,
  month,
  who,
  pendingCnCount = 0,
  modalOpen = false,
  onMonthChange,
  onWhoChange,
  onSelectTx,
  onGoAccounts,
}) => {
  const allAccs = useMemo(() => myAccs(D, true), [D]);

  const [viewMode, setViewMode] = useState<'month' | 'account' | 'search'>(
    'month'
  );
  const [selectedAccId, setSelectedAccId] = useState<string>(
    () => allAccs.find((a) => a.trang_thai === 'mo')?.id || allAccs[0]?.id || ''
  );
  const [accAllMonths, setAccAllMonths] = useState(true);
  const [search, setSearch] = useState('');
  const [searchAllMonths, setSearchAllMonths] = useState(true);
  const [searchFilterOpen, setSearchFilterOpen] = useState(false);
  const [fltAcc, setFltAcc] = useState('');
  const [fltDm, setFltDm] = useState('');
  const [fltLoai, setFltLoai] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(120);

  const swipeStartRef = useRef<{ x: number; y: number; time: number } | null>(
    null
  );
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const effectiveAccId =
    viewMode === 'account'
      ? selectedAccId
      : viewMode === 'search'
      ? fltAcc
      : '';
  const isAllMonths =
    viewMode === 'account'
      ? accAllMonths
      : viewMode === 'search'
      ? searchAllMonths
      : false;
  const monthStepperActive = !isAllMonths;

  const filteredAcc = useMemo(
    () => (effectiveAccId ? accById(D, effectiveAccId) : undefined),
    [D, effectiveAccId]
  );
  const filteredUnit = filteredAcc?.tien_te === 'USD' ? '$' : 'k';
  const roundFiltered = (n: number) =>
    filteredAcc?.tien_te === 'USD' ? r2(n) : r1(n);

  const topCatsAll = useMemo(
    () =>
      D.dm
        .filter((d) => !d.parent_id && !d.he_thong)
        .sort(byTT),
    [D]
  );

  const currentYm = (D.today || today()).slice(0, 7);
  const currentYearStr = currentYm.slice(0, 4);

  const enterAccountMode = () => {
    setViewMode('account');
    if (!selectedAccId || !accById(D, selectedAccId)) {
      const def =
        allAccs.find((a) => a.trang_thai === 'mo')?.id || allAccs[0]?.id || '';
      setSelectedAccId(def);
    }
  };

  const enterSearchMode = () => {
    setViewMode('search');
    window.requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
  };

  useEffect(() => {
    setVisibleLimit(120);
  }, [
    viewMode,
    month,
    who,
    selectedAccId,
    accAllMonths,
    search,
    searchAllMonths,
    fltAcc,
    fltDm,
    fltLoai,
  ]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (modalOpen || !monthStepperActive) return;
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      const el = document.activeElement as HTMLElement | null;
      if (
        el &&
        (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) ||
          el.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        onMonthChange(shiftMonth(month, -1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        onMonthChange(shiftMonth(month, 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [month, modalOpen, monthStepperActive, onMonthChange]);

  const rows = useMemo(() => {
    const kw = viewMode === 'search' ? search.trim().toLowerCase() : '';
    const activeDm = viewMode === 'search' ? fltDm : '';
    const activeLoai = viewMode === 'search' ? fltLoai : '';

    return viewGd(D, q)
      .filter((t) => {
        if (t.trang_thai !== 'ok') return false;
        if (!isAllMonths && !t.ngay.startsWith(month)) return false;
        if (
          t.chuyen_id &&
          ['chuyen_di', 'chuyen_den', 'chuyen_hoan'].includes(t.loai)
        ) {
          const c = D.cn.find((x) => x.id === t.chuyen_id);
          if (c && c.trang_thai === 'da_huy') return false;
        }
        if (who === 'me' && t.nguoi_id !== D.me.id) return false;
        if (
          effectiveAccId &&
          t.tai_khoan_id !== effectiveAccId &&
          t.tai_khoan_den_id !== effectiveAccId
        )
          return false;
        if (activeDm) {
          const d = dmById(D, t.danh_muc_id);
          if (!d || (d.id !== activeDm && d.parent_id !== activeDm)) return false;
        }
        if (activeLoai && t.loai !== activeLoai) return false;
        if (kw) {
          const hay = [
            t.ghi_chu,
            t.danh_muc_id ? catLabel(D, t.danh_muc_id) : '',
            accFullName(D, accById(D, t.tai_khoan_id)),
            accFullName(D, accById(D, t.tai_khoan_den_id)),
            uname(D, t.nguoi_id),
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(kw)) return false;
        }
        return true;
      })
      .sort(
        (a, b) =>
          b.ngay.localeCompare(a.ngay) ||
          ((b.tao_luc || '9') + b.id).localeCompare((a.tao_luc || '9') + a.id)
      );
  }, [
    D,
    q,
    viewMode,
    month,
    isAllMonths,
    who,
    effectiveAccId,
    fltDm,
    fltLoai,
    search,
  ]);

  const txInOutForFiltered = (t: Transaction): { vao: number; ra: number } => {
    if (!filteredAcc) {
      return {
        vao: t.loai === 'thu' ? t.so_tien_kvnd : 0,
        ra: t.loai === 'chi' ? t.so_tien_kvnd : 0,
      };
    }
    if (t.loai === 'mo_dau' || t.loai === 'dinh_gia_lai') {
      return { vao: 0, ra: 0 };
    }
    const impact = tacDong(t, filteredAcc.id);
    if (impact > 0) return { vao: impact, ra: 0 };
    if (impact < 0) return { vao: 0, ra: Math.abs(impact) };
    return { vao: 0, ra: 0 };
  };

  const summary = useMemo(() => {
    let vao = 0;
    let ra = 0;
    rows.forEach((t) => {
      const f = txInOutForFiltered(t);
      vao += f.vao;
      ra += f.ra;
    });
    const vaoR = roundFiltered(vao);
    const raR = roundFiltered(ra);
    return {
      vao: vaoR,
      ra: raR,
      net: roundFiltered(vaoR - raR),
    };
  }, [rows, filteredAcc]);

  const groupedByDay = useMemo(() => {
    const map = new Map<
      string,
      { ngay: string; items: Transaction[]; vao: number; ra: number }
    >();
    rows.forEach((t) => {
      let g = map.get(t.ngay);
      if (!g) {
        g = { ngay: t.ngay, items: [], vao: 0, ra: 0 };
        map.set(t.ngay, g);
      }
      g.items.push(t);
      const f = txInOutForFiltered(t);
      if (f.vao > 0) g.vao = roundFiltered(g.vao + f.vao);
      if (f.ra > 0) g.ra = roundFiltered(g.ra + f.ra);
    });
    return [...map.values()];
  }, [rows, filteredAcc]);

  const visibleGroups = useMemo(() => {
    if (rows.length <= visibleLimit) return groupedByDay;
    const out: typeof groupedByDay = [];
    let count = 0;
    for (const g of groupedByDay) {
      out.push(g);
      count += g.items.length;
      if (count >= visibleLimit) break;
    }
    return out;
  }, [groupedByDay, rows.length, visibleLimit]);

  const shownCount = useMemo(
    () => visibleGroups.reduce((s, g) => s + g.items.length, 0),
    [visibleGroups]
  );

  const ledgerForFilter = useMemo(
    () => (filteredAcc ? computeLedger(D, q) : null),
    [D, q, filteredAcc]
  );

  const filteredAccBalances = useMemo(() => {
    const map = new Map<string, number>();
    if (!filteredAcc) return map;
    const userIds = new Set<string>([D.me.id]);
    if (who === 'all') {
      rows.forEach((t) => userIds.add(t.nguoi_id));
    }
    userIds.forEach((uid) => {
      const fallbackNat =
        uid === D.me.id
          ? ledgerForFilter?.liveBalanceByAcc[filteredAcc.id]?.co
            ? ledgerForFilter.liveBalanceByAcc[filteredAcc.id].nat
            : null
          : bcData?.tai_khoan.find(
              (x) => x.id === filteredAcc.id && x.nguoi_id === uid
            )?.nat ?? null;
      const userMap = accountRunningBalances(D, q, filteredAcc, uid, fallbackNat);
      userMap.forEach((val, txId) => map.set(txId, val));
    });
    return map;
  }, [D, q, filteredAcc, who, rows, ledgerForFilter, bcData]);

  const [yNum, mNum] = month.split('-').map(Number);
  const hasSearchFilter =
    viewMode === 'search' && !!(fltAcc || fltDm || fltLoai || search.trim());
  const summaryUnit = filteredAcc ? filteredUnit : 'k';

  const renderTxDisplay = (t: Transaction) => {
    const acc = accById(D, t.tai_khoan_id);
    const den = accById(D, t.tai_khoan_den_id);
    const cn = t.chuyen_id ? D.cn.find((c) => c.id === t.chuyen_id) : undefined;
    const unit = acc?.tien_te === 'USD' ? '$' : 'k';
    const accLabel = accName(D, acc);
    const userTag = uname(D, t.nguoi_id);
    const isUnresolvedSync =
      cn?.trang_thai === 'cho_xac_nhan' ||
      (cn?.trang_thai === 'cho_doi_chieu' && !(cn.ly_do || '').startsWith('info_'));

    let title = '';
    let subtitleParts: string[] = [];
    let dotColor = accColor(D, acc);
    let amountStr = fmt(t.so_tien_nguyen_te) + unit;
    let amountClass = 'text-slate-700 dark:text-slate-200';
    let transferOutStr = '';
    let transferInStr = '';

    const partnerForTc =
      cn && (cn.id.startsWith('tc_') || cn.ly_do.startsWith('thu_chi|'))
        ? cn.tu_nguoi_id === t.nguoi_id
          ? cn.den_nguoi_id
          : cn.tu_nguoi_id
        : '';

    if (t.loai === 'chi') {
      title = catLabel(D, t.danh_muc_id);
      dotColor = catColor(D, t.danh_muc_id);
      subtitleParts = [
        accLabel,
        userTag,
        partnerForTc ? `Chi cho ${uname(D, partnerForTc)}` : '',
        partnerForTc && isUnresolvedSync ? 'chờ đối chiếu' : '',
        t.ghi_chu,
        t._p ? 'chờ gửi' : '',
      ];
      amountStr = '−' + amountStr;
      amountClass = 'text-[#E53935] dark:text-[#FF6B6B]';
    } else if (t.loai === 'thu') {
      title = catLabel(D, t.danh_muc_id);
      dotColor = catColor(D, t.danh_muc_id);
      subtitleParts = [
        accLabel,
        userTag,
        partnerForTc ? `Thu từ ${uname(D, partnerForTc)}` : '',
        partnerForTc && isUnresolvedSync ? 'chờ đối chiếu' : '',
        t.ghi_chu,
        t._p ? 'chờ gửi' : '',
      ];
      amountStr = '+' + amountStr;
      amountClass = 'text-[#2563EB] dark:text-[#60A5FA]';
    } else if (t.loai === 'chuyen') {
      title = `${accLabel} → ${accName(D, den)}`;
      subtitleParts = ['Chuyển khoản', userTag, t.ghi_chu, t._p ? 'chờ gửi' : ''];
      const outAmtStr = fmt(t.so_tien_nguyen_te) + unit;
      const inUnit = den?.tien_te === 'USD' ? '$' : 'k';
      const inAmtStr = fmt(t.so_tien_den ?? t.so_tien_nguyen_te) + inUnit;
      if (effectiveAccId && t.tai_khoan_id === effectiveAccId) {
        amountStr = '−' + outAmtStr;
        amountClass = 'text-[#E53935] dark:text-[#FF6B6B]';
      } else if (effectiveAccId && t.tai_khoan_den_id === effectiveAccId) {
        amountStr = '+' + inAmtStr;
        amountClass = 'text-[#2563EB] dark:text-[#60A5FA]';
      } else {
        transferOutStr = '−' + outAmtStr;
        transferInStr = '+' + inAmtStr;
      }
    } else if (t.loai === 'chuyen_di') {
      title = `Chuyển cho ${cn ? uname(D, cn.den_nguoi_id) : '?'}`;
      subtitleParts = [
        accLabel,
        userTag,
        cn?.trang_thai === 'cho_xac_nhan'
          ? 'chờ xác nhận'
          : isUnresolvedSync
          ? 'chờ đối chiếu'
          : '',
        t.ghi_chu,
      ];
      amountStr = '−' + amountStr;
      amountClass = 'text-[#E53935] dark:text-[#FF6B6B]';
    } else if (t.loai === 'chuyen_den') {
      title = `Nhận từ ${cn ? uname(D, cn.tu_nguoi_id) : '?'}`;
      subtitleParts = [
        accLabel,
        userTag,
        cn?.trang_thai === 'cho_xac_nhan'
          ? 'chờ xác nhận'
          : isUnresolvedSync
          ? 'chờ đối chiếu'
          : '',
        t.ghi_chu,
      ];
      amountStr = '+' + amountStr;
      amountClass = 'text-[#2563EB] dark:text-[#60A5FA]';
    } else if (t.loai === 'chuyen_hoan') {
      title = 'Hoàn tiền chuyển';
      subtitleParts = [accLabel, userTag, t.ghi_chu];
      amountStr = '+' + amountStr;
      amountClass = 'text-[#2563EB] dark:text-[#60A5FA]';
    } else if (t.loai === 'mo_dau') {
      title = 'Số dư mở đầu';
      subtitleParts = [accLabel, userTag, t.ghi_chu];
      amountStr =
        (t.so_tien_nguyen_te < 0 ? '−' : '+') +
        fmt(Math.abs(t.so_tien_nguyen_te)) +
        unit;
    } else if (t.loai === 'dinh_gia_lai') {
      title = 'Định giá lại';
      subtitleParts = [accLabel, userTag, t.ghi_chu];
      amountStr =
        (t.so_tien_kvnd < 0 ? '−' : '+') + fmt(Math.abs(t.so_tien_kvnd)) + 'k';
      amountClass =
        t.so_tien_kvnd < 0
          ? 'text-[#E53935] dark:text-[#FF6B6B]'
          : 'text-[#2563EB] dark:text-[#60A5FA]';
    }

    const subtitle = subtitleParts.filter(Boolean).join(' · ');

    return {
      title,
      subtitle,
      dotColor,
      amountStr,
      amountClass,
      transferOutStr,
      transferInStr,
      isTransfer: t.loai === 'chuyen',
    };
  };

  return (
    <div
      className="flex flex-col h-full"
      onTouchStart={(e) => {
        if (!monthStepperActive || e.touches.length !== 1) {
          swipeStartRef.current = null;
          return;
        }
        const targetEl = e.target as HTMLElement | null;
        if (
          targetEl &&
          ['INPUT', 'TEXTAREA', 'SELECT'].includes(targetEl.tagName)
        ) {
          swipeStartRef.current = null;
          return;
        }
        const t = e.touches[0];
        swipeStartRef.current = {
          x: t.clientX,
          y: t.clientY,
          time: Date.now(),
        };
      }}
      onTouchEnd={(e) => {
        const start = swipeStartRef.current;
        swipeStartRef.current = null;
        if (!monthStepperActive || !start || e.changedTouches.length !== 1)
          return;
        const t = e.changedTouches[0];
        const dx = t.clientX - start.x;
        const dy = t.clientY - start.y;
        const dt = Date.now() - start.time;
        if (
          dt <= 600 &&
          Math.abs(dx) >= 50 &&
          Math.abs(dx) > Math.abs(dy) * 1.5
        ) {
          if (dx > 0) {
            onMonthChange(shiftMonth(month, -1));
          } else {
            onMonthChange(shiftMonth(month, 1));
          }
        }
      }}
    >
      {/* Header matching StatsTab: Row 1 (Month / Scope + Tôi|Cả nhà), Row 2 (3 modes), Row 3 (Contextual) */}
      <div className="bg-white dark:bg-[#182026] border-b border-slate-200 dark:border-slate-800 px-3.5 pt-2 pb-2 space-y-1.5">
        {/* Row 1 */}
        <div className="flex items-center justify-between gap-2">
          {monthStepperActive ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onMonthChange(shiftMonth(month, -1))}
                aria-label="Tháng trước"
                className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <span className="text-base font-bold text-slate-900 dark:text-white tabular-nums min-w-[84px] text-center">
                T{mNum}/{yNum}
              </span>
              <button
                type="button"
                onClick={() => onMonthChange(shiftMonth(month, 1))}
                aria-label="Tháng sau"
                className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>
          ) : (
            <div className="h-9 flex items-center">
              <span className="text-base font-bold text-slate-900 dark:text-white">
                {viewMode === 'account' ? 'Toàn bộ lịch sử' : 'Tìm toàn bộ'}
              </span>
            </div>
          )}

          {/* Scope Toggle: Tôi | Cả nhà */}
          <div className="flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-slate-900 shrink-0">
            <button
              type="button"
              onClick={() => onWhoChange('me')}
              className={`px-3 h-8 rounded-lg text-[13px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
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
              className={`px-3 h-8 rounded-lg text-[13px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                who === 'all'
                  ? 'bg-white dark:bg-[#182026] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Cả nhà
            </button>
          </div>
        </div>

        {/* Row 2: 3-Mode Segmented Control */}
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setViewMode('month')}
            className={`h-9 px-1 rounded-lg text-[13px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              viewMode === 'month'
                ? 'bg-white dark:bg-[#182026] text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            Theo tháng
          </button>
          <button
            type="button"
            onClick={enterAccountMode}
            className={`h-9 px-1 rounded-lg text-[13px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              viewMode === 'account'
                ? 'bg-white dark:bg-[#182026] text-teal-700 dark:text-teal-300 shadow-xs'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            1 Tài khoản
          </button>
          <button
            type="button"
            onClick={enterSearchMode}
            className={`h-9 px-1 rounded-lg text-[13px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              viewMode === 'search'
                ? 'bg-white dark:bg-[#182026] text-[#EF5350] shadow-xs'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            Tìm kiếm
          </button>
        </div>

        {/* Row 3 (Contextual): 1 Tài khoản */}
        {viewMode === 'account' && (
          <div className="flex items-center gap-1.5 pt-0.5">
            <select
              value={selectedAccId}
              onChange={(e) => setSelectedAccId(e.target.value)}
              aria-label="Chọn tài khoản"
              className="flex-1 min-w-0 h-9 px-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[13.5px] font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[#EF5350]"
            >
              {allAccs.map((a) => (
                <option key={a.id} value={a.id}>
                  {accFullName(D, a)}
                  {a.trang_thai !== 'mo' ? ' (đã đóng)' : ''}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setAccAllMonths((v) => !v)}
              className={`h-9 px-2.5 rounded-xl border text-[13px] font-semibold shrink-0 whitespace-nowrap cursor-pointer transition-colors ${
                accAllMonths
                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white'
                  : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              {accAllMonths ? 'Mọi tháng' : 'Theo tháng'}
            </button>
          </div>
        )}

        {/* Row 3 (Contextual): Tìm kiếm */}
        {viewMode === 'search' && (
          <div className="space-y-1.5 pt-0.5">
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm ghi chú, danh mục, TK..."
                  className="w-full h-9 pl-8 pr-7 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[13.5px] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#EF5350]"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label="Xóa từ khóa"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSearchAllMonths((v) => !v)}
                className={`h-9 px-2.5 rounded-xl border text-[13px] font-semibold shrink-0 whitespace-nowrap cursor-pointer transition-colors ${
                  searchAllMonths
                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white'
                    : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                {searchAllMonths ? 'Mọi tháng' : 'Theo tháng'}
              </button>
              <button
                type="button"
                onClick={() => setSearchFilterOpen((v) => !v)}
                aria-label="Lọc thêm"
                className={`w-9 h-9 rounded-xl flex items-center justify-center border transition-colors cursor-pointer shrink-0 ${
                  searchFilterOpen || fltAcc || fltDm || fltLoai
                    ? 'border-[#EF5350] text-[#EF5350] bg-rose-50 dark:bg-rose-950/30'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
            </div>

            {searchFilterOpen && (
              <div className="grid grid-cols-3 gap-1.5">
                <select
                  value={fltAcc}
                  onChange={(e) => setFltAcc(e.target.value)}
                  className="h-9 min-w-0 w-full px-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[12.5px] text-slate-700 dark:text-slate-200"
                >
                  <option value="">Mọi TK</option>
                  {allAccs.map((a) => (
                    <option key={a.id} value={a.id}>
                      {accFullName(D, a)}
                    </option>
                  ))}
                </select>
                <select
                  value={fltDm}
                  onChange={(e) => setFltDm(e.target.value)}
                  className="h-9 min-w-0 w-full px-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[12.5px] text-slate-700 dark:text-slate-200"
                >
                  <option value="">Mọi nhóm</option>
                  {topCatsAll.map((d) => (
                    <option key={d.id} value={d.id}>
                      {(d.loai === 'chi' ? 'Chi · ' : 'Thu · ') + d.ten}
                    </option>
                  ))}
                </select>
                <select
                  value={fltLoai}
                  onChange={(e) => setFltLoai(e.target.value)}
                  className="h-9 min-w-0 w-full px-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[12.5px] text-slate-700 dark:text-slate-200"
                >
                  <option value="">Mọi loại</option>
                  <option value="chi">Chi tiêu</option>
                  <option value="thu">Thu nhập</option>
                  <option value="chuyen">Chuyển khoản</option>
                </select>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Money Manager 3-Column Summary Strip: Vào | Ra | Chênh lệch */}
      <div className="grid grid-cols-3 bg-white dark:bg-[#182026] border-b border-slate-200 dark:border-slate-800 divide-x divide-slate-100 dark:divide-slate-800">
        <div className="py-1.5 px-1.5 sm:px-2.5 text-center min-w-0">
          <div className="text-[12px] sm:text-[12.5px] text-slate-500 dark:text-slate-400 leading-tight">
            Vào
          </div>
          <div className="font-num text-[13.5px] sm:text-[15px] font-bold text-[#2563EB] dark:text-[#60A5FA] truncate leading-tight mt-0.5">
            {fmt(summary.vao)}
            {summaryUnit}
          </div>
        </div>
        <div className="py-1.5 px-1.5 sm:px-2.5 text-center min-w-0">
          <div className="text-[12px] sm:text-[12.5px] text-slate-500 dark:text-slate-400 leading-tight">
            Ra
          </div>
          <div className="font-num text-[13.5px] sm:text-[15px] font-bold text-[#E53935] dark:text-[#FF6B6B] truncate leading-tight mt-0.5">
            {fmt(summary.ra)}
            {summaryUnit}
          </div>
        </div>
        <div className="py-1.5 px-1.5 sm:px-2.5 text-center min-w-0">
          <div className="text-[12px] sm:text-[12.5px] text-slate-500 dark:text-slate-400 leading-tight">
            Chênh lệch
          </div>
          <div className="font-num text-[13.5px] sm:text-[15px] font-bold text-slate-900 dark:text-white truncate leading-tight mt-0.5">
            {(summary.net > 0 ? '+' : summary.net < 0 ? '−' : '') +
              fmt(Math.abs(summary.net))}
            {summaryUnit}
          </div>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden pb-24 lg:pb-8">
        <div className="max-w-3xl mx-auto p-2 sm:p-2.5 space-y-1.5">
          {pendingCnCount > 0 && onGoAccounts && (
            <button
              type="button"
              onClick={onGoAccounts}
              className="w-full px-3.5 py-2.5 rounded-2xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-teal-100/70 dark:hover:bg-teal-950/60 transition-colors"
            >
              <span className="flex items-center gap-2 text-[13px] font-semibold text-teal-800 dark:text-teal-200">
                <Bell className="w-4 h-4 shrink-0" />
                <span>
                  Có {pendingCnCount} thông báo giao dịch nội bộ mới
                </span>
              </span>
              <span className="text-[13px] font-bold text-teal-700 dark:text-teal-300 shrink-0">
                Xem →
              </span>
            </button>
          )}

          {!visibleGroups.length ? (
            <div className="bg-white dark:bg-[#182026] rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center">
              <p className="text-[15px] text-slate-500 dark:text-slate-400">
                {hasSearchFilter
                  ? 'Không tìm thấy giao dịch phù hợp với từ khóa/bộ lọc.'
                  : viewMode === 'account'
                  ? 'Chưa có giao dịch nào cho tài khoản này.'
                  : isAllMonths
                  ? 'Chưa có giao dịch nào.'
                  : 'Chưa có giao dịch nào trong tháng này.'}
              </p>
            </div>
          ) : (
            visibleGroups.map((group) => (
              <div
                key={group.ngay}
                className="bg-white dark:bg-[#182026] rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
              >
                {/* Day Header */}
                <div className="flex items-center justify-between px-3 py-1 bg-slate-50/80 dark:bg-slate-900/50 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-[13px] font-bold text-slate-700 dark:text-slate-200">
                    {isAllMonths && group.ngay.slice(0, 4) !== currentYearStr
                      ? `${dayLabel(group.ngay)}/${group.ngay.slice(0, 4)}`
                      : dayLabel(group.ngay)}
                  </span>
                  <div className="flex items-center gap-3 font-num text-[13px]">
                    {group.vao > 0 && (
                      <span className="text-[#2563EB] dark:text-[#60A5FA] font-semibold">
                        +{fmt(group.vao)}
                        {summaryUnit}
                      </span>
                    )}
                    {group.ra > 0 && (
                      <span className="text-[#E53935] dark:text-[#FF6B6B] font-semibold">
                        −{fmt(group.ra)}
                        {summaryUnit}
                      </span>
                    )}
                  </div>
                </div>

                {/* Day Items */}
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {group.items.map((t) => {
                    const d = renderTxDisplay(t);
                    const afterBal = filteredAcc
                      ? filteredAccBalances.get(t.id)
                      : undefined;

                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => onSelectTx(t)}
                        className="w-full px-3 py-1.5 flex items-center gap-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors text-left cursor-pointer"
                      >
                        <div
                          className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 text-white text-[13px] font-bold"
                          style={{ backgroundColor: d.dotColor }}
                        >
                          {d.isTransfer ? (
                            <ArrowLeftRight className="w-4 h-4" />
                          ) : (
                            d.title.slice(0, 1).toUpperCase()
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-[15px] font-semibold text-slate-900 dark:text-white truncate leading-tight">
                            {d.title}
                          </div>
                          {d.subtitle && (
                            <div className="text-[12.5px] text-slate-500 dark:text-slate-400 truncate leading-tight mt-0.5">
                              {d.subtitle}
                            </div>
                          )}
                        </div>
                        <div className="text-right shrink-0 leading-tight">
                          {d.transferOutStr ? (
                            <div className="font-num leading-tight">
                              <div className="text-[14px] font-bold text-[#E53935] dark:text-[#FF6B6B]">
                                {d.transferOutStr}
                              </div>
                              <div className="text-[12.5px] font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                                {d.transferInStr}
                              </div>
                            </div>
                          ) : (
                            <>
                              <div className={`font-num text-[15px] font-bold ${d.amountClass}`}>
                                {d.amountStr}
                              </div>
                              {filteredAcc ? (
                                <div
                                  className={`font-num text-[12px] font-medium ${
                                    afterBal === undefined
                                      ? 'text-slate-400'
                                      : afterBal < 0
                                      ? 'text-[#E53935] dark:text-[#FF6B6B]'
                                      : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  {afterBal !== undefined
                                    ? `Sau: ${afterBal < 0 ? '−' : ''}${fmt(Math.abs(afterBal))}${filteredUnit}`
                                    : 'Chưa chốt đầu'}
                                </div>
                              ) : (
                                accById(D, t.tai_khoan_id)?.tien_te === 'USD' && (
                                  <div className="font-num text-[13px] text-slate-400">
                                    ≈ {dong(t.so_tien_kvnd)}
                                  </div>
                                )
                              )}
                            </>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
          {rows.length > shownCount && (
            <button
              type="button"
              onClick={() => setVisibleLimit((n) => n + 120)}
              className="w-full h-10 rounded-2xl bg-white dark:bg-[#182026] border border-slate-200 dark:border-slate-800 text-[13px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
            >
              Xem thêm ({rows.length - shownCount} giao dịch cũ hơn)
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

