import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { BcNetData, BootData, QueueItem } from '../types';
import {
  ACC_TYPE_META,
  dateShort,
  fmt,
  monthEndDate,
  r1,
  shiftMonth,
} from '../lib/format';
import {
  balanceAtDate,
  byTT,
  catColor,
  dmById,
  loaiIdx,
  mainsTk,
  viewGd,
} from '../lib/ledger';

interface StatsTabProps {
  D: BootData;
  q: QueueItem[];
  month: string;
  who: 'me' | 'all';
  bcByMonth: Record<string, BcNetData>;
  modalOpen?: boolean;
  onMonthChange: (m: string) => void;
  onWhoChange: (w: 'me' | 'all') => void;
  onRequestMonthAssets: (ym: string, cutoffDate: string) => void;
}

export const StatsTab: React.FC<StatsTabProps> = ({
  D,
  q,
  month,
  who,
  bcByMonth,
  modalOpen = false,
  onMonthChange,
  onWhoChange,
  onRequestMonthAssets,
}) => {
  const [kind, setKind] = useState<'chi' | 'thu' | 'taisan'>('chi');
  const [includeAdj, setIncludeAdj] = useState(true);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const swipeStartRef = useRef<{ x: number; y: number; time: number } | null>(
    null
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (modalOpen) return;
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
  }, [month, modalOpen, onMonthChange]);

  const cutoffDate = useMemo(() => monthEndDate(month), [month]);

  useEffect(() => {
    if (kind === 'taisan') {
      onRequestMonthAssets(month, cutoffDate);
    }
  }, [kind, month, cutoffDate, D, onRequestMonthAssets]);

  const { groups, total } = useMemo(() => {
    if (kind === 'taisan') return { groups: [], total: 0 };
    const rows = viewGd(D, q).filter(
      (t) =>
        t.trang_thai === 'ok' &&
        t.ngay.startsWith(month) &&
        t.loai === kind &&
        (who === 'all' || t.nguoi_id === D.me.id) &&
        (includeAdj || !t.la_dieu_chinh)
    );

    const byTop: Record<
      string,
      { sum: number; sub: Record<string, number> }
    > = {};
    let tot = 0;

    rows.forEach((t) => {
      const d = dmById(D, t.danh_muc_id);
      const top = d ? d.parent_id || d.id : '?';
      if (!byTop[top]) byTop[top] = { sum: 0, sub: {} };
      byTop[top].sum += t.so_tien_kvnd;
      byTop[top].sub[t.danh_muc_id] =
        (byTop[top].sub[t.danh_muc_id] || 0) + t.so_tien_kvnd;
      tot += t.so_tien_kvnd;
    });

    const sorted = Object.keys(byTop)
      .map((topId) => {
        const d = dmById(D, topId);
        const subs = Object.keys(byTop[topId].sub)
          .map((subId) => ({
            id: subId,
            name:
              subId === topId
                ? '(chung)'
                : dmById(D, subId)?.ten || '?',
            sum: r1(byTop[topId].sub[subId]),
          }))
          .sort((a, b) => b.sum - a.sum);
        return {
          id: topId,
          name: d?.ten || '?',
          color: catColor(D, topId),
          sum: r1(byTop[topId].sum),
          pct: tot > 0 ? (byTop[topId].sum / tot) * 100 : 0,
          subs,
        };
      })
      .sort((a, b) => b.sum - a.sum);

    return { groups: sorted, total: r1(tot) };
  }, [D, q, month, kind, who, includeAdj]);

  // Cumulative Net Worth Snapshot up to cutoffDate (end of selected month)
  const assetSnapshot = useMemo(() => {
    const activeUsers = D.users.filter(
      (u) => u.trang_thai === 'hoat_dong' && (who === 'all' || u.id === D.me.id)
    );
    const monthBc = bcByMonth[month];
    const hasExactBc = !!(monthBc && monthBc.ngay === cutoffDate);
    const outdatedBackend = !!(monthBc && !monthBc.ngay);

    let positiveTotal = 0;
    let debtSignedTotal = 0; // negative number (e.g. -3500)
    let grandTotal = 0;

    const groupRows = mainsTk(D)
      .map((main) => {
        const typeMeta = ACC_TYPE_META[loaiIdx(main)];
        const accs = D.tk
          .filter((a) => a.parent_id === main.id)
          .sort(byTT)
          .map((a) => {
            const userBals: {
              userId: string;
              userName: string;
              nat: number;
              kvnd: number;
            }[] = [];

            activeUsers.forEach((u) => {
              if (u.id === D.me.id) {
                const res = balanceAtDate(D, q, a, u.id, cutoffDate);
                if (res.co) {
                  userBals.push({
                    userId: u.id,
                    userName: u.ten,
                    nat: res.nat,
                    kvnd: res.kvnd,
                  });
                }
              } else if (hasExactBc) {
                const row = monthBc!.tai_khoan.find(
                  (r) => r.id === a.id && r.nguoi_id === u.id
                );
                if (row && row.kvnd !== null && row.nat !== null) {
                  userBals.push({
                    userId: u.id,
                    userName: u.ten,
                    nat: row.nat,
                    kvnd: row.kvnd,
                  });
                }
              }
            });

            const accKvnd = r1(userBals.reduce((s, x) => s + x.kvnd, 0));
            const hasAny = userBals.length > 0;
            const visible =
              a.trang_thai === 'mo' || (hasAny && accKvnd !== 0);
            if (!visible) return null;

            return {
              acc: a,
              userBals,
              kvnd: accKvnd,
              hasAny,
            };
          })
          .filter(Boolean) as {
          acc: BootData['tk'][number];
          userBals: {
            userId: string;
            userName: string;
            nat: number;
            kvnd: number;
          }[];
          kvnd: number;
          hasAny: boolean;
        }[];

        const groupSum = r1(accs.reduce((s, item) => s + item.kvnd, 0));
        if (main.phia === 'no') {
          debtSignedTotal = r1(debtSignedTotal + groupSum);
        } else {
          positiveTotal = r1(positiveTotal + groupSum);
        }
        grandTotal = r1(grandTotal + groupSum);

        return {
          main,
          typeMeta,
          accs,
          sum: groupSum,
        };
      })
      .filter((g) => g.accs.length > 0);

    return {
      groupRows,
      positiveTotal,
      debtSignedTotal,
      grandTotal,
      hasExactBc,
      outdatedBackend,
    };
  }, [D, q, who, month, cutoffDate, bcByMonth]);

  // Asset Donut & Bar geometry
  const ASSET_PALETTE = [
    '#2563EB',
    '#10B981',
    '#8B5CF6',
    '#0EA5E9',
    '#14B8A6',
    '#F59E0B',
    '#6366F1',
  ];
  const assetGroupsWithMeta = useMemo(() => {
    let posIdx = 0;
    const posTotal = assetSnapshot.positiveTotal;
    const maxScale = Math.max(
      posTotal,
      Math.abs(assetSnapshot.debtSignedTotal),
      1
    );
    return assetSnapshot.groupRows
      .map((g) => {
        const isDebt = g.main.phia === 'no' || g.sum < 0;
        const color = isDebt
          ? '#E53935'
          : posIdx === 0
          ? g.typeMeta.color
          : ASSET_PALETTE[posIdx % ASSET_PALETTE.length];
        if (!isDebt) posIdx++;
        const posVal = !isDebt && g.sum > 0 ? g.sum : 0;
        const pctOfAssets = posTotal > 0 && !isDebt ? (posVal / posTotal) * 100 : 0;
        const barPct = (Math.abs(g.sum) / maxScale) * 100;
        return {
          ...g,
          isDebt,
          color,
          posVal,
          pctOfAssets,
          barPct,
        };
      })
      .sort((a, b) => {
        if (a.isDebt !== b.isDebt) return a.isDebt ? 1 : -1;
        return Math.abs(b.sum) - Math.abs(a.sum);
      });
  }, [assetSnapshot]);

  // SVG Donut ring geometry
  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  let offsetAcc = 0;
  const segments = groups.map((g) => {
    const len = total > 0 ? (g.sum / total) * circumference : 0;
    const seg = { ...g, dashArray: `${len} ${circumference}`, dashOffset: -offsetAcc };
    offsetAcc += len;
    return seg;
  });

  let assetOffsetAcc = 0;
  const assetPosTotal = assetGroupsWithMeta.reduce((s, g) => s + g.posVal, 0);
  const assetSegments = assetGroupsWithMeta
    .filter((g) => g.posVal > 0)
    .map((g) => {
      const len = assetPosTotal > 0 ? (g.posVal / assetPosTotal) * circumference : 0;
      const seg = {
        ...g,
        dashArray: `${len} ${circumference}`,
        dashOffset: -assetOffsetAcc,
      };
      assetOffsetAcc += len;
      return seg;
    });

  const [yNum, mNum] = month.split('-').map(Number);

  const fmtSignedK = (v: number) =>
    (v < 0 ? '−' : '') + fmt(Math.abs(v)) + 'k';

  const donutAmtClass = (str: string) =>
    str.length >= 11
      ? 'text-[12.5px] sm:text-[13.5px]'
      : str.length >= 9
      ? 'text-[14px] sm:text-[15.5px]'
      : str.length >= 7
      ? 'text-[15.5px] sm:text-[17px]'
      : 'text-[17px] sm:text-[18px]';

  const assetTotalStr = fmtSignedK(assetSnapshot.grandTotal);
  const flowTotalStr = `${fmt(total)}k`;

  const assetDebtMax = Math.max(
    assetSnapshot.positiveTotal,
    Math.abs(assetSnapshot.debtSignedTotal),
    1
  );

  return (
    <div
      className="flex flex-col h-full"
      onTouchStart={(e) => {
        if (e.touches.length !== 1) {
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
        if (!start || e.changedTouches.length !== 1) return;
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
      {/* Header */}
      <div className="bg-white dark:bg-[#182026] border-b border-slate-200 dark:border-slate-800 px-3.5 pt-2 pb-2 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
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

        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setKind('chi')}
            className={`h-9 px-1 rounded-lg text-[13px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              kind === 'chi'
                ? 'bg-white dark:bg-[#182026] text-[#EF5350] shadow-xs'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            Chi tiêu
          </button>
          <button
            type="button"
            onClick={() => setKind('thu')}
            className={`h-9 px-1 rounded-lg text-[13px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              kind === 'thu'
                ? 'bg-white dark:bg-[#182026] text-[#2563EB] shadow-xs'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            Thu nhập
          </button>
          <button
            type="button"
            onClick={() => setKind('taisan')}
            className={`h-9 px-1 rounded-lg text-[13px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              kind === 'taisan'
                ? 'bg-white dark:bg-[#182026] text-teal-700 dark:text-teal-300 shadow-xs'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            Tài sản
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden p-2.5 sm:p-4 pb-24 lg:pb-8">
        {kind === 'taisan' ? (
          <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-2.5 sm:gap-3.5 items-start">
            {/* Donut Chart Card (synced with Chi tiêu / Thu nhập) */}
            <div className="lg:col-span-5 bg-white dark:bg-[#182026] rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 flex flex-col items-center">
              <div className="relative w-40 h-40 flex items-center justify-center">
                <svg viewBox="0 0 160 160" className="w-full h-full -rotate-90">
                  <circle
                    cx="80"
                    cy="80"
                    r={radius}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="18"
                    className="text-slate-100 dark:text-slate-800"
                  />
                  {assetSegments.map((seg) => (
                    <circle
                      key={seg.main.id}
                      cx="80"
                      cy="80"
                      r={radius}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth="18"
                      strokeDasharray={seg.dashArray}
                      strokeDashoffset={seg.dashOffset}
                    />
                  ))}
                </svg>
                <div className="absolute inset-[18%] flex flex-col items-center justify-center text-center overflow-hidden">
                  <span className="text-[11.5px] sm:text-[12px] font-medium text-slate-500 dark:text-slate-400 leading-tight">
                    Tổng ròng
                  </span>
                  <span
                    className={`font-num font-bold tracking-tight leading-tight max-w-full truncate mt-0.5 ${donutAmtClass(
                      assetTotalStr
                    )} ${
                      assetSnapshot.grandTotal < 0
                        ? 'text-[#E53935] dark:text-[#FF6B6B]'
                        : 'text-teal-700 dark:text-teal-300'
                    }`}
                  >
                    {assetTotalStr}
                  </span>
                </div>
              </div>

              {/* Assets (+) vs Debt (-) ratio bars */}
              <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 w-full space-y-2 text-[13.5px]">
                <div>
                  <div className="flex items-center justify-between mb-0.5">
                    <span className="text-slate-600 dark:text-slate-300 font-medium">
                      Tài sản (+)
                    </span>
                    <span className="font-num font-bold text-[#2563EB] dark:text-[#60A5FA]">
                      +{fmt(assetSnapshot.positiveTotal)}k
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#2563EB]"
                      style={{
                        width: `${
                          assetSnapshot.positiveTotal > 0
                            ? Math.max(4, (assetSnapshot.positiveTotal / assetDebtMax) * 100)
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-0.5">
                    <span className="text-slate-600 dark:text-slate-300 font-medium">
                      Công nợ (−)
                    </span>
                    <span className="font-num font-bold text-[#E53935] dark:text-[#FF6B6B]">
                      {fmtSignedK(assetSnapshot.debtSignedTotal)}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#E53935]"
                      style={{
                        width: `${
                          assetSnapshot.debtSignedTotal < 0
                            ? Math.max(
                                4,
                                (Math.abs(assetSnapshot.debtSignedTotal) / assetDebtMax) * 100
                              )
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1.5 border-t border-slate-100 dark:border-slate-800 text-[13px]">
                  <span className="font-semibold text-slate-900 dark:text-white">
                    Đến {dateShort(cutoffDate)}
                  </span>
                  <span className="font-num font-bold text-slate-900 dark:text-white">
                    {fmtSignedK(assetSnapshot.grandTotal)}
                  </span>
                </div>
              </div>

              {who === 'all' &&
                D.users.filter((u) => u.trang_thai === 'hoat_dong').length > 1 &&
                !assetSnapshot.hasExactBc && (
                  <div className="mt-3 w-full p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-[13px] text-amber-800 dark:text-amber-200">
                    {assetSnapshot.outdatedBackend
                      ? 'Hãy cập nhật file Code.gs mới (Deploy > New version) để hiển thị số dư lịch sử của thành viên khác.'
                      : 'Đang tải số dư lịch sử của thành viên khác...'}
                  </div>
                )}
            </div>

            {/* Ranked Group & Account Breakdown Card */}
            <div className="lg:col-span-7 bg-white dark:bg-[#182026] rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-3.5 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <h2 className="text-[14.5px] font-bold text-slate-900 dark:text-white">
                  Chi tiết theo nhóm
                </h2>
                <span className="text-[13px] text-slate-400 tabular-nums">
                  T{mNum}/{yNum}
                </span>
              </div>

              {!assetGroupsWithMeta.length ? (
                <div className="p-8 text-center text-[15px] text-slate-500 dark:text-slate-400">
                  Chưa có dữ liệu tài sản đến hết T{mNum}/{yNum}.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {assetGroupsWithMeta.map((g) => {
                    const isCollapsed = expanded[`asset_${g.main.id}`] === false;
                    return (
                      <div key={g.main.id}>
                        <button
                          type="button"
                          onClick={() =>
                            setExpanded((prev) => ({
                              ...prev,
                              [`asset_${g.main.id}`]: isCollapsed,
                            }))
                          }
                          className="w-full px-3.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors text-left cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: g.color }}
                              />
                              <span className="text-[14.5px] font-semibold text-slate-900 dark:text-white truncate leading-tight">
                                {g.main.ten}
                              </span>
                              <span className="font-num text-[12.5px] text-slate-400 shrink-0 leading-tight">
                                {g.isDebt
                                  ? 'Nợ'
                                  : `${g.pctOfAssets.toFixed(1)}%`}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span
                                className={`font-num text-[14.5px] font-bold leading-tight ${
                                  g.sum < 0
                                    ? 'text-[#E53935] dark:text-[#FF6B6B]'
                                    : 'text-slate-900 dark:text-white'
                                }`}
                              >
                                {fmtSignedK(g.sum)}
                              </span>
                              <ChevronDown
                                className={`w-4 h-4 text-slate-400 transition-transform ${
                                  !isCollapsed ? 'rotate-180' : ''
                                }`}
                              />
                            </div>
                          </div>
                          <div className="h-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${g.sum !== 0 ? Math.max(3, g.barPct) : 0}%`,
                                backgroundColor: g.color,
                              }}
                            />
                          </div>
                        </button>

                        {!isCollapsed && (
                          <div className="bg-slate-50/70 dark:bg-slate-900/50 border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/60">
                            {g.accs.map(({ acc, userBals, kvnd, hasAny }) => (
                              <div
                                key={acc.id}
                                className="px-3.5 py-1.5 pl-8 flex items-center justify-between gap-2.5"
                              >
                                <div className="min-w-0">
                                  <div className="text-[13.5px] font-semibold text-slate-800 dark:text-slate-100 truncate leading-tight">
                                    {acc.ten}
                                    {acc.tien_te === 'USD' ? ' (USD)' : ''}
                                    {acc.trang_thai !== 'mo' ? ' (đã đóng)' : ''}
                                  </div>
                                  {userBals.length > 0 && (
                                    <div className="text-[12px] text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-2.5 leading-tight mt-0.5">
                                      {userBals.map((ub) => (
                                        <span key={ub.userId}>
                                          {ub.userName}:{' '}
                                          <span className="font-num font-semibold">
                                            {(ub.nat < 0 ? '−' : '') +
                                              fmt(Math.abs(ub.nat)) +
                                              (acc.tien_te === 'USD' ? '$' : 'k')}
                                          </span>
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </div>
                                <div className="text-right shrink-0">
                                  {hasAny ? (
                                    <span
                                      className={`font-num text-[13.5px] font-bold leading-tight ${
                                        kvnd < 0
                                          ? 'text-[#E53935] dark:text-[#FF6B6B]'
                                          : 'text-slate-800 dark:text-slate-200'
                                      }`}
                                    >
                                      {fmtSignedK(kvnd)}
                                    </span>
                                  ) : (
                                    <span className="text-[12.5px] text-slate-400">
                                      Chưa phát sinh
                                    </span>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-2.5 sm:gap-3.5 items-start">
            {/* Donut Chart Card */}
            <div className="lg:col-span-5 bg-white dark:bg-[#182026] rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 flex flex-col items-center">
              <div className="relative w-40 h-40 flex items-center justify-center">
                <svg viewBox="0 0 160 160" className="w-full h-full -rotate-90">
                  <circle
                    cx="80"
                    cy="80"
                    r={radius}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="18"
                    className="text-slate-100 dark:text-slate-800"
                  />
                  {segments.map((seg) => (
                    <circle
                      key={seg.id}
                      cx="80"
                      cy="80"
                      r={radius}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth="18"
                      strokeDasharray={seg.dashArray}
                      strokeDashoffset={seg.dashOffset}
                    />
                  ))}
                </svg>
                <div className="absolute inset-[18%] flex flex-col items-center justify-center text-center overflow-hidden">
                  <span className="text-[11.5px] sm:text-[12px] font-medium text-slate-500 dark:text-slate-400 leading-tight">
                    {kind === 'chi' ? 'Tổng chi' : 'Tổng thu'}
                  </span>
                  <span
                    className={`font-num font-bold tracking-tight leading-tight max-w-full truncate mt-0.5 ${donutAmtClass(
                      flowTotalStr
                    )} ${
                      kind === 'chi'
                        ? 'text-[#E53935] dark:text-[#FF6B6B]'
                        : 'text-[#2563EB] dark:text-[#60A5FA]'
                    }`}
                  >
                    {flowTotalStr}
                  </span>
                </div>
              </div>

              <label className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 w-full flex items-center gap-2.5 text-[13px] text-slate-600 dark:text-slate-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeAdj}
                  onChange={(e) => setIncludeAdj(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#EF5350]"
                />
                <span>Gồm khoản chi/thu tạo từ đối soát (chi chưa rõ)</span>
              </label>
            </div>

            {/* Ranked Breakdown Card */}
            <div className="lg:col-span-7 bg-white dark:bg-[#182026] rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-3.5 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <h2 className="text-[14.5px] font-bold text-slate-900 dark:text-white">
                  Chi tiết theo nhóm
                </h2>
              </div>

              {!groups.length ? (
                <div className="p-8 text-center text-[15px] text-slate-500 dark:text-slate-400">
                  Chưa có dữ liệu {kind === 'chi' ? 'chi tiêu' : 'thu nhập'} trong
                  tháng này.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {groups.map((g) => {
                    const isOpen = !!expanded[g.id];
                    const hasMultipleSubs =
                      g.subs.length > 1 ||
                      (g.subs.length === 1 && g.subs[0].id !== g.id);
                    return (
                      <div key={g.id}>
                        <button
                          type="button"
                          onClick={() =>
                            hasMultipleSubs &&
                            setExpanded((prev) => ({
                              ...prev,
                              [g.id]: !isOpen,
                            }))
                          }
                          className="w-full px-3.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors text-left cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: g.color }}
                              />
                              <span className="text-[14.5px] font-semibold text-slate-900 dark:text-white truncate leading-tight">
                                {g.name}
                              </span>
                              <span className="font-num text-[12.5px] text-slate-400 shrink-0 leading-tight">
                                {g.pct.toFixed(1)}%
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="font-num text-[14.5px] font-bold text-slate-900 dark:text-white leading-tight">
                                {fmt(g.sum)}k
                              </span>
                              {hasMultipleSubs && (
                                <ChevronDown
                                  className={`w-4 h-4 text-slate-400 transition-transform ${
                                    isOpen ? 'rotate-180' : ''
                                  }`}
                                />
                              )}
                            </div>
                          </div>
                          <div className="h-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${Math.max(2, g.pct)}%`,
                                backgroundColor: g.color,
                              }}
                            />
                          </div>
                        </button>

                        {isOpen && hasMultipleSubs && (
                          <div className="bg-slate-50/70 dark:bg-slate-900/50 border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/60">
                            {g.subs.map((sub) => (
                              <div
                                key={sub.id}
                                className="px-3.5 py-1.5 pl-8 flex items-center justify-between text-[13px] leading-tight"
                              >
                                <span className="text-slate-600 dark:text-slate-300">
                                  {sub.name}
                                </span>
                                <span className="font-num font-semibold text-slate-800 dark:text-slate-200">
                                  {fmt(sub.sum)}k
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
