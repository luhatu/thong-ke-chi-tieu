import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Bell,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  List,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { BootData, QueueItem, Transaction } from '../types';
import {
  dayLabel,
  dong,
  fmt,
  r1,
  shiftMonth,
} from '../lib/format';
import {
  accById,
  accColor,
  accFullName,
  byTT,
  catColor,
  catLabel,
  dmById,
  myAccs,
  uname,
  viewGd,
} from '../lib/ledger';

interface TransactionsTabProps {
  D: BootData;
  q: QueueItem[];
  month: string;
  who: 'me' | 'all';
  pendingCnCount?: number;
  onMonthChange: (m: string) => void;
  onWhoChange: (w: 'me' | 'all') => void;
  onSelectTx: (tx: Transaction) => void;
  onQuickAddDate: (ngay: string) => void;
  onGoAccounts?: () => void;
}

export const TransactionsTab: React.FC<TransactionsTabProps> = ({
  D,
  q,
  month,
  who,
  pendingCnCount = 0,
  onMonthChange,
  onWhoChange,
  onSelectTx,
  onQuickAddDate,
  onGoAccounts,
}) => {
  const [subView, setSubView] = useState<'daily' | 'calendar'>('daily');
  const [filterOpen, setFilterOpen] = useState(false);
  const [fltAcc, setFltAcc] = useState('');
  const [fltDm, setFltDm] = useState('');
  const [fltLoai, setFltLoai] = useState('');
  const [search, setSearch] = useState('');
  const [selectedCalDay, setSelectedCalDay] = useState<string | null>(null);

  const allAccs = useMemo(() => myAccs(D, true), [D]);
  const topCatsAll = useMemo(
    () =>
      D.dm
        .filter((d) => !d.parent_id && !d.he_thong)
        .sort(byTT),
    [D]
  );

  const rows = useMemo(() => {
    const kw = search.trim().toLowerCase();
    return viewGd(D, q)
      .filter((t) => {
        if (t.trang_thai !== 'ok' || !t.ngay.startsWith(month)) return false;
        if (
          t.chuyen_id &&
          ['chuyen_di', 'chuyen_den', 'chuyen_hoan'].includes(t.loai)
        ) {
          const c = D.cn.find((x) => x.id === t.chuyen_id);
          if (c && c.trang_thai === 'da_huy') return false;
        }
        if (who === 'me' && t.nguoi_id !== D.me.id) return false;
        if (fltAcc && t.tai_khoan_id !== fltAcc && t.tai_khoan_den_id !== fltAcc)
          return false;
        if (fltDm) {
          const d = dmById(D, t.danh_muc_id);
          if (!d || (d.id !== fltDm && d.parent_id !== fltDm)) return false;
        }
        if (fltLoai && t.loai !== fltLoai) return false;
        if (kw) {
          const hay = [
            t.ghi_chu,
            t.danh_muc_id ? catLabel(D, t.danh_muc_id) : '',
            accFullName(D, accById(D, t.tai_khoan_id)),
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
  }, [D, q, month, who, fltAcc, fltDm, fltLoai, search]);

  const summary = useMemo(() => {
    let thu = 0;
    let chi = 0;
    rows.forEach((t) => {
      if (t.loai === 'thu') thu += t.so_tien_kvnd;
      else if (t.loai === 'chi') chi += t.so_tien_kvnd;
    });
    return { thu: r1(thu), chi: r1(chi), net: r1(thu - chi) };
  }, [rows]);

  const groupedByDay = useMemo(() => {
    const map = new Map<
      string,
      { ngay: string; items: Transaction[]; thu: number; chi: number }
    >();
    rows.forEach((t) => {
      let g = map.get(t.ngay);
      if (!g) {
        g = { ngay: t.ngay, items: [], thu: 0, chi: 0 };
        map.set(t.ngay, g);
      }
      g.items.push(t);
      if (t.loai === 'thu') g.thu = r1(g.thu + t.so_tien_kvnd);
      else if (t.loai === 'chi') g.chi = r1(g.chi + t.so_tien_kvnd);
    });
    return [...map.values()];
  }, [rows]);

  const calendarCells = useMemo(() => {
    const [y, m] = month.split('-').map(Number);
    const firstUtc = new Date(Date.UTC(y, m - 1, 1));
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    // Monday-first (0..6)
    const startOffset = (firstUtc.getUTCDay() + 6) % 7;
    const byDate = new Map<string, { thu: number; chi: number }>();
    rows.forEach((t) => {
      const cur = byDate.get(t.ngay) || { thu: 0, chi: 0 };
      if (t.loai === 'thu') cur.thu = r1(cur.thu + t.so_tien_kvnd);
      else if (t.loai === 'chi') cur.chi = r1(cur.chi + t.so_tien_kvnd);
      byDate.set(t.ngay, cur);
    });

    const cells: {
      day: number | null;
      ymd?: string;
      thu?: number;
      chi?: number;
    }[] = [];
    for (let i = 0; i < startOffset; i++) cells.push({ day: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const ymd = `${month}-${String(d).padStart(2, '0')}`;
      const stat = byDate.get(ymd);
      cells.push({ day: d, ymd, thu: stat?.thu || 0, chi: stat?.chi || 0 });
    }
    return cells;
  }, [month, rows]);

  const [yNum, mNum] = month.split('-').map(Number);
  const hasFilter = !!(fltAcc || fltDm || fltLoai || search.trim());

  const renderTxDisplay = (t: Transaction) => {
    const acc = accById(D, t.tai_khoan_id);
    const den = accById(D, t.tai_khoan_den_id);
    const cn = t.chuyen_id ? D.cn.find((c) => c.id === t.chuyen_id) : undefined;
    const unit = acc?.tien_te === 'USD' ? '$' : 'k';
    const accLabel = accFullName(D, acc);
    const userTag = uname(D, t.nguoi_id);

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
        partnerForTc &&
        (cn?.trang_thai === 'cho_xac_nhan' || cn?.trang_thai === 'cho_doi_chieu')
          ? 'chờ đối chiếu'
          : '',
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
        partnerForTc &&
        (cn?.trang_thai === 'cho_xac_nhan' || cn?.trang_thai === 'cho_doi_chieu')
          ? 'chờ đối chiếu'
          : '',
        t.ghi_chu,
        t._p ? 'chờ gửi' : '',
      ];
      amountStr = '+' + amountStr;
      amountClass = 'text-[#2563EB] dark:text-[#60A5FA]';
    } else if (t.loai === 'chuyen') {
      title = `${accLabel} → ${accFullName(D, den)}`;
      subtitleParts = ['Chuyển khoản', userTag, t.ghi_chu, t._p ? 'chờ gửi' : ''];
      const outAmtStr = fmt(t.so_tien_nguyen_te) + unit;
      const inUnit = den?.tien_te === 'USD' ? '$' : 'k';
      const inAmtStr = fmt(t.so_tien_den ?? t.so_tien_nguyen_te) + inUnit;
      if (fltAcc && t.tai_khoan_id === fltAcc) {
        amountStr = '−' + outAmtStr;
        amountClass = 'text-[#E53935] dark:text-[#FF6B6B]';
      } else if (fltAcc && t.tai_khoan_den_id === fltAcc) {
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
          : cn?.trang_thai === 'cho_doi_chieu'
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
          : cn?.trang_thai === 'cho_doi_chieu'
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

  const dayListToShow =
    subView === 'calendar' && selectedCalDay
      ? groupedByDay.filter((g) => g.ngay === selectedCalDay)
      : groupedByDay;

  return (
    <div className="flex flex-col h-full">
      {/* Compact Sticky Toolbar */}
      <div className="bg-white dark:bg-[#182026] border-b border-slate-200 dark:border-slate-800 px-3 sm:px-4 pt-2.5 pb-2 space-y-2">
        <div className="flex items-center justify-between gap-2">
          {/* Month Stepper */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                onMonthChange(shiftMonth(month, -1));
                setSelectedCalDay(null);
              }}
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
              onClick={() => {
                onMonthChange(shiftMonth(month, 1));
                setSelectedCalDay(null);
              }}
              aria-label="Tháng sau"
              className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            {/* Scope Toggle: Tôi | Cả nhà */}
            <div className="flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-slate-900">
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

            <button
              type="button"
              onClick={() => setFilterOpen((v) => !v)}
              aria-label="Bộ lọc"
              className={`w-9 h-9 rounded-xl flex items-center justify-center border transition-colors cursor-pointer ${
                filterOpen || hasFilter
                  ? 'border-[#EF5350] text-[#EF5350] bg-rose-50 dark:bg-rose-950/30'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Sub-view Tabs: Hàng ngày | Lịch */}
        <div className="flex items-center justify-between gap-4 border-t border-slate-100 dark:border-slate-800/80 pt-2">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => {
                setSubView('daily');
                setSelectedCalDay(null);
              }}
              className={`flex items-center gap-1.5 text-[13px] font-semibold pb-1 border-b-2 transition-colors cursor-pointer ${
                subView === 'daily'
                  ? 'border-[#EF5350] text-[#EF5350]'
                  : 'border-transparent text-slate-500 dark:text-slate-400'
              }`}
            >
              <List className="w-4 h-4" />
              Hàng ngày
            </button>
            <button
              type="button"
              onClick={() => setSubView('calendar')}
              className={`flex items-center gap-1.5 text-[13px] font-semibold pb-1 border-b-2 transition-colors cursor-pointer ${
                subView === 'calendar'
                  ? 'border-[#EF5350] text-[#EF5350]'
                  : 'border-transparent text-slate-500 dark:text-slate-400'
              }`}
            >
              <CalendarDays className="w-4 h-4" />
              Lịch
            </button>
          </div>

          <span className="text-[13px] text-slate-400 tabular-nums">
            {rows.length} giao dịch
          </span>
        </div>

        {/* Expandable Filter Panel */}
        {filterOpen && (
          <div className="pt-2 pb-1 space-y-2 border-t border-slate-100 dark:border-slate-800">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm ghi chú, danh mục, tài khoản..."
                className="w-full h-9 pl-9 pr-8 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[13px] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#EF5350]"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2">
              <select
                value={fltAcc}
                onChange={(e) => setFltAcc(e.target.value)}
                className="h-9 min-w-0 w-full px-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[13px] text-slate-700 dark:text-slate-200"
              >
                <option value="">Mọi tài khoản</option>
                {allAccs.map((a) => (
                  <option key={a.id} value={a.id}>
                    {accFullName(D, a)}
                  </option>
                ))}
              </select>
              <select
                value={fltDm}
                onChange={(e) => setFltDm(e.target.value)}
                className="h-9 min-w-0 w-full px-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[13px] text-slate-700 dark:text-slate-200"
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
                className="h-9 min-w-0 w-full px-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[13px] text-slate-700 dark:text-slate-200"
              >
                <option value="">Mọi loại</option>
                <option value="chi">Chi tiêu</option>
                <option value="thu">Thu nhập</option>
                <option value="chuyen">Chuyển khoản</option>
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Money Manager 3-Column Summary Strip */}
      <div className="grid grid-cols-3 bg-white dark:bg-[#182026] border-b border-slate-200 dark:border-slate-800 divide-x divide-slate-100 dark:divide-slate-800">
        <div className="py-2 px-3 text-center">
          <div className="text-[13px] text-slate-500 dark:text-slate-400">
            Thu nhập
          </div>
          <div className="font-num text-[15px] font-bold text-[#2563EB] dark:text-[#60A5FA] truncate">
            {fmt(summary.thu)}k
          </div>
        </div>
        <div className="py-2 px-3 text-center">
          <div className="text-[13px] text-slate-500 dark:text-slate-400">
            Chi tiêu
          </div>
          <div className="font-num text-[15px] font-bold text-[#E53935] dark:text-[#FF6B6B] truncate">
            {fmt(summary.chi)}k
          </div>
        </div>
        <div className="py-2 px-3 text-center">
          <div className="text-[13px] text-slate-500 dark:text-slate-400">
            Chênh lệch
          </div>
          <div className="font-num text-[15px] font-bold text-slate-900 dark:text-white truncate">
            {(summary.net > 0 ? '+' : summary.net < 0 ? '−' : '') +
              fmt(Math.abs(summary.net))}
            k
          </div>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden pb-24 lg:pb-8">
        {/* Calendar View */}
        {subView === 'calendar' && (
          <div className="bg-white dark:bg-[#182026] border-b border-slate-200 dark:border-slate-800 p-3">
            <div className="grid grid-cols-7 text-center text-[13px] font-semibold text-slate-400 pb-2">
              {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((w) => (
                <div key={w}>{w}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {calendarCells.map((c, idx) => {
                if (!c.day || !c.ymd) {
                  return <div key={idx} className="h-16" />;
                }
                const selected = selectedCalDay === c.ymd;
                return (
                  <button
                    key={c.ymd}
                    type="button"
                    onClick={() =>
                      setSelectedCalDay(selected ? null : c.ymd!)
                    }
                    className={`h-16 min-w-0 overflow-hidden p-1 rounded-xl flex flex-col items-center justify-start border text-center transition-colors cursor-pointer ${
                      selected
                        ? 'border-[#EF5350] bg-rose-50/70 dark:bg-rose-950/30'
                        : 'border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <span className="text-[13px] font-semibold text-slate-700 dark:text-slate-300">
                      {c.day}
                    </span>
                    {c.thu ? (
                      <span className="font-num text-xs leading-tight text-[#2563EB] dark:text-[#60A5FA] truncate max-w-full">
                        +{fmt(c.thu)}
                      </span>
                    ) : null}
                    {c.chi ? (
                      <span className="font-num text-xs leading-tight text-[#E53935] dark:text-[#FF6B6B] truncate max-w-full">
                        −{fmt(c.chi)}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
            {selectedCalDay && (
              <div className="mt-2.5 flex items-center justify-between text-[13px] text-slate-500 pt-2 border-t border-slate-100 dark:border-slate-800">
                <span>Đang xem: {dayLabel(selectedCalDay)}</span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onQuickAddDate(selectedCalDay)}
                    className="font-semibold text-[#EF5350] cursor-pointer"
                  >
                    + Ghi ngày này
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedCalDay(null)}
                    className="text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    Xem cả tháng
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Daily List */}
        <div className="max-w-3xl mx-auto p-2 sm:p-3 space-y-2">
          {pendingCnCount > 0 && onGoAccounts && (
            <button
              type="button"
              onClick={onGoAccounts}
              className="w-full px-3.5 py-2.5 rounded-2xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-teal-100/70 dark:hover:bg-teal-950/60 transition-colors"
            >
              <span className="flex items-center gap-2 text-[13px] font-semibold text-teal-800 dark:text-teal-200">
                <Bell className="w-4 h-4 shrink-0" />
                <span>
                  Có {pendingCnCount} thông báo chuyển khoản / thu-chi cần xác nhận & chốt khớp
                </span>
              </span>
              <span className="text-[13px] font-bold text-teal-700 dark:text-teal-300 shrink-0">
                Xem →
              </span>
            </button>
          )}
          {!dayListToShow.length ? (
            <div className="bg-white dark:bg-[#182026] rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center">
              <p className="text-[15px] text-slate-500 dark:text-slate-400">
                {hasFilter
                  ? 'Không tìm thấy giao dịch phù hợp với bộ lọc.'
                  : 'Chưa có giao dịch nào trong tháng này.'}
              </p>
            </div>
          ) : (
            dayListToShow.map((group) => (
              <div
                key={group.ngay}
                className="bg-white dark:bg-[#182026] rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
              >
                {/* Day Header */}
                <div className="flex items-center justify-between px-3.5 py-1.5 bg-slate-50/80 dark:bg-slate-900/50 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-[13px] font-bold text-slate-700 dark:text-slate-200">
                    {dayLabel(group.ngay)}
                  </span>
                  <div className="flex items-center gap-3 font-num text-[13px]">
                    {group.thu > 0 && (
                      <span className="text-[#2563EB] dark:text-[#60A5FA] font-semibold">
                        +{fmt(group.thu)}k
                      </span>
                    )}
                    {group.chi > 0 && (
                      <span className="text-[#E53935] dark:text-[#FF6B6B] font-semibold">
                        −{fmt(group.chi)}k
                      </span>
                    )}
                  </div>
                </div>

                {/* Day Items */}
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {group.items.map((t) => {
                    const d = renderTxDisplay(t);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => onSelectTx(t)}
                        className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors text-left cursor-pointer"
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
                          <div className="text-[15px] font-semibold text-slate-900 dark:text-white truncate leading-snug">
                            {d.title}
                          </div>
                          {d.subtitle && (
                            <div className="text-[13px] text-slate-500 dark:text-slate-400 truncate">
                              {d.subtitle}
                            </div>
                          )}
                        </div>
                        <div className="text-right shrink-0">
                          {d.transferOutStr ? (
                            <div className="font-num leading-tight">
                              <div className="text-[14px] font-bold text-[#E53935] dark:text-[#FF6B6B]">
                                {d.transferOutStr}
                              </div>
                              <div className="text-[13px] font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                                {d.transferInStr}
                              </div>
                            </div>
                          ) : (
                            <>
                              <div className={`font-num text-[15px] font-bold ${d.amountClass}`}>
                                {d.amountStr}
                              </div>
                              {accById(D, t.tai_khoan_id)?.tien_te === 'USD' && (
                                <div className="font-num text-[13px] text-slate-400">
                                  ≈ {dong(t.so_tien_kvnd)}
                                </div>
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
        </div>
      </div>
    </div>
  );
};
