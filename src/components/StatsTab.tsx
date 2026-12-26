import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react';
import { BcNetData, BootData, QueueItem, Transaction } from '../types';
import {
  ACC_TYPE_META,
  computeDynamicAxis,
  dateShort,
  fmtInt,
  formatAxisTick,
  monthEndDate,
  r1,
  scaleDynamicAxis,
  shiftMonth,
  today,
} from '../lib/format';
import { useYAxisZoom } from '../lib/useYAxisZoom';
import {
  accById,
  accName,
  balanceAtDate,
  byTT,
  catColor,
  dmById,
  loaiIdx,
  mainsTk,
  uname,
  viewGd,
} from '../lib/ledger';

interface StatsTabProps {
  D: BootData;
  q: QueueItem[];
  month: string;
  who: 'me' | 'all';
  bcByMonth: Record<string, BcNetData>;
  onMonthChange: (m: string) => void;
  onWhoChange: (w: 'me' | 'all') => void;
  onRequestMonthsAssets: (reqs: { ym: string; cutoffDate: string }[]) => void;
}

interface FlowSubUser {
  userId: string;
  userName: string;
  sum: number;
}

interface FlowSubItem {
  id: string;
  name: string;
  sum: number;
  users?: FlowSubUser[];
  subtitle?: string;
}

interface FlowGroup {
  id: string;
  name: string;
  color: string;
  sum: number;
  pct: number;
  items: FlowSubItem[];
}

function computeFlowBreakdown(
  D: BootData,
  allTxs: Transaction[],
  ym: string,
  loai: 'chi' | 'thu',
  who: 'me' | 'all',
  includeAdj: boolean
): { groups: FlowGroup[]; total: number } {
  const byTop: Record<string, Transaction[]> = {};
  let tot = 0;

  for (const t of allTxs) {
    if (
      t.trang_thai !== 'ok' ||
      t.loai !== loai ||
      !t.ngay.startsWith(ym) ||
      (who !== 'all' && t.nguoi_id !== D.me.id) ||
      (!includeAdj && t.la_dieu_chinh)
    ) {
      continue;
    }
    const d = dmById(D, t.danh_muc_id);
    const top = d ? d.parent_id || d.id : '?';
    if (!byTop[top]) byTop[top] = [];
    byTop[top].push(t);
    tot += t.so_tien_kvnd;
  }

  const groups = Object.keys(byTop)
    .map((topId) => {
      const txs = byTop[topId];
      const topName = dmById(D, topId)?.ten || '?';
      const rawSum = txs.reduce((s, t) => s + t.so_tien_kvnd, 0);
      const hasSubCats = txs.some((t) => {
        const d = dmById(D, t.danh_muc_id);
        return !!(d && d.parent_id);
      });

      let items: FlowSubItem[];
      if (hasSubCats) {
        const bySub: Record<
          string,
          { name: string; sum: number; byUser: Record<string, number> }
        > = {};
        for (const t of txs) {
          const d = dmById(D, t.danh_muc_id);
          const isSub = !!(d && d.parent_id);
          const subKey = isSub ? d!.id : topId;
          if (!bySub[subKey]) {
            bySub[subKey] = {
              name: isSub ? d!.ten : `${topName} (chung)`,
              sum: 0,
              byUser: {},
            };
          }
          bySub[subKey].sum += t.so_tien_kvnd;
          bySub[subKey].byUser[t.nguoi_id] =
            (bySub[subKey].byUser[t.nguoi_id] || 0) + t.so_tien_kvnd;
        }
        items = Object.keys(bySub)
          .map((subId) => ({
            id: subId,
            name: bySub[subId].name,
            sum: r1(bySub[subId].sum),
            users: Object.keys(bySub[subId].byUser).map((uid) => ({
              userId: uid,
              userName: uname(D, uid),
              sum: r1(bySub[subId].byUser[uid]),
            })),
          }))
          .sort((a, b) => b.sum - a.sum);
      } else {
        items = txs
          .slice()
          .sort(
            (a, b) =>
              b.ngay.localeCompare(a.ngay) || b.id.localeCompare(a.id)
          )
          .map((t) => {
            const acc = accById(D, t.tai_khoan_id);
            const fallbackName = t.la_dieu_chinh
              ? 'Chưa đối soát'
              : topName;
            const title = t.ghi_chu?.trim() || fallbackName;
            const parts = [
              dateShort(t.ngay),
              acc ? accName(D, acc) : '',
              uname(D, t.nguoi_id),
            ].filter(Boolean);
            return {
              id: t.id,
              name: title,
              sum: r1(t.so_tien_kvnd),
              subtitle: parts.join(' · '),
            };
          });
      }

      return {
        id: topId,
        name: topName,
        color: catColor(D, topId),
        sum: r1(rawSum),
        pct: tot > 0 ? (rawSum / tot) * 100 : 0,
        items,
      };
    })
    .sort((a, b) => b.sum - a.sum);

  return { groups, total: r1(tot) };
}

function computeAssetSnapshotForMonth(
  D: BootData,
  q: QueueItem[],
  who: 'me' | 'all',
  ym: string,
  monthBc: BcNetData | undefined
) {
  const cutoffDate = monthEndDate(ym);
  const activeUsers = D.users.filter(
    (u) => u.trang_thai === 'hoat_dong' && (who === 'all' || u.id === D.me.id)
  );
  const hasExactBc = !!(monthBc && monthBc.ngay === cutoffDate);
  const outdatedBackend = !!(monthBc && !monthBc.ngay);

  let positiveTotal = 0;
  let debtSignedTotal = 0;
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
              if (row && row.nat !== null) {
                userBals.push({
                  userId: u.id,
                  userName: u.ten,
                  nat: row.nat,
                  kvnd: r1(row.nat),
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
    cutoffDate,
    groupRows,
    positiveTotal,
    debtSignedTotal,
    grandTotal,
    hasExactBc,
    outdatedBackend,
  };
}

interface DonutSliceInput {
  id: string;
  color: string;
  sum: number;
  pct: number;
}

interface UnifiedDonutSvgProps {
  title: string;
  centerText: string;
  centerColorClass: string;
  slices: DonutSliceInput[];
  sliceTotal: number;
}

const UnifiedDonutSvg: React.FC<UnifiedDonutSvgProps> = ({
  title,
  centerText,
  centerColorClass,
  slices,
  sliceTotal,
}) => {
  const cx = 140;
  const cy = 102;
  const radius = 52;
  const strokeWidth = 15;
  const circumference = 2 * Math.PI * radius;
  const labelRadius = 70;

  let offsetAcc = 0;
  let angleAcc = -Math.PI / 2;
  const placedLabels: { x: number; y: number }[] = [];

  const segments = slices.map((g) => {
    const frac = sliceTotal > 0 ? g.sum / sliceTotal : 0;
    const len = frac * circumference;
    const midAngle = angleAcc + frac * Math.PI;
    const seg = {
      ...g,
      dashArray: `${len} ${circumference}`,
      dashOffset: -offsetAcc,
      midAngle,
    };
    offsetAcc += len;
    angleAcc += frac * 2 * Math.PI;
    return seg;
  });

  const sliceLabels = segments
    .filter((seg) => seg.pct >= 10 && seg.sum > 0)
    .map((seg) => {
      const cos = Math.cos(seg.midAngle);
      const sin = Math.sin(seg.midAngle);
      const textAnchor: 'start' | 'end' | 'middle' =
        cos > 0.28 ? 'start' : cos < -0.28 ? 'end' : 'middle';
      let x = cx + cos * labelRadius;
      if (textAnchor === 'start') x = Math.min(x, 214);
      else if (textAnchor === 'end') x = Math.max(x, 66);
      else x = Math.max(46, Math.min(234, x));
      const y = Math.max(22, Math.min(176, cy + sin * labelRadius));
      return { ...seg, x, y, textAnchor };
    })
    .filter((lbl) => {
      const collides = placedLabels.some(
        (p) =>
          Math.hypot(lbl.x - p.x, lbl.y - p.y) < 42 ||
          (Math.abs(lbl.y - p.y) < 32 && Math.abs(lbl.x - p.x) < 58)
      );
      if (collides) return false;
      placedLabels.push({ x: lbl.x, y: lbl.y });
      return true;
    });

  const centerAmtFontSize =
    centerText.length >= 11
      ? 13
      : centerText.length >= 9
      ? 15
      : centerText.length >= 7
      ? 17.5
      : 20;

  return (
    <div className="relative w-full max-w-[300px] sm:max-w-[320px] mx-auto aspect-[280/204] flex items-center justify-center">
      <svg viewBox="0 0 280 204" className="w-full h-full">
        <g transform={`rotate(-90 ${cx} ${cy})`}>
          <circle
            cx={cx}
            cy={cy}
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth={strokeWidth}
            className="text-slate-100 dark:text-slate-800"
          />
          {segments.map((seg) => (
            <circle
              key={seg.id}
              cx={cx}
              cy={cy}
              r={radius}
              fill="none"
              stroke={seg.color}
              strokeWidth={strokeWidth}
              strokeDasharray={seg.dashArray}
              strokeDashoffset={seg.dashOffset}
            />
          ))}
        </g>

        {/* Center label & total constrained safely inside inner ring */}
        <text
          x={cx}
          y={cy - 11}
          textAnchor="middle"
          dominantBaseline="central"
          fill="currentColor"
          fontSize="13.5"
          className="text-slate-500 dark:text-slate-400 font-medium"
        >
          {title}
        </text>
        <text
          x={cx}
          y={cy + 11}
          textAnchor="middle"
          dominantBaseline="central"
          fill="currentColor"
          fontSize={centerAmtFontSize}
          className={`font-num font-bold tracking-tight ${centerColorClass}`}
        >
          {centerText}
        </text>

        {/* Outer slice labels: amount on line 1, % on line 2 */}
        {sliceLabels.map((lbl) => {
          const sumStr = fmtInt(lbl.sum);
          const sumFont =
            sumStr.length >= 7 ? 13.5 : sumStr.length >= 6 ? 14.5 : 16;
          return (
            <text
              key={lbl.id}
              x={lbl.x}
              y={lbl.y - 8}
              textAnchor={lbl.textAnchor}
              dominantBaseline="central"
              fill={lbl.color}
              stroke="currentColor"
              strokeWidth="4"
              paintOrder="stroke"
              className="text-white dark:text-[#182026] font-num"
            >
              <tspan x={lbl.x} fontSize={sumFont} fontWeight="700">
                {sumStr}
              </tspan>
              <tspan x={lbl.x} dy="15.5" fontSize="13" fontWeight="600">
                {lbl.pct.toFixed(1)}%
              </tspan>
            </text>
          );
        })}
      </svg>
    </div>
  );
};

interface FlowDonutCardProps {
  title: string;
  total: number;
  totalColorClass: string;
  groups: FlowGroup[];
  emptyText: string;
  expandPrefix: string;
  expanded: Record<string, boolean>;
  onToggleExpand: (key: string, nextOpen: boolean) => void;
}

const FlowDonutCard: React.FC<FlowDonutCardProps> = ({
  title,
  total,
  totalColorClass,
  groups,
  emptyText,
  expandPrefix,
  expanded,
  onToggleExpand,
}) => {
  return (
    <div className="bg-white dark:bg-[#182026] rounded-2xl border border-slate-200 dark:border-slate-800 p-3 sm:p-4 overflow-hidden">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-4 items-center">
        <div className="lg:col-span-5 flex flex-col items-center">
          <UnifiedDonutSvg
            title={title}
            centerText={fmtInt(total)}
            centerColorClass={totalColorClass}
            slices={groups}
            sliceTotal={total}
          />
        </div>

        <div className="lg:col-span-7 pt-2.5 lg:pt-0 lg:pl-4 border-t lg:border-t-0 lg:border-l border-slate-100 dark:border-slate-800">
          {!groups.length ? (
            <p className="text-[14px] text-slate-400 text-center py-3">
              {emptyText}
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {groups.map((g) => {
                const key = `${expandPrefix}${g.id}`;
                const isCollapsed = expanded[key] !== true;
                return (
                  <div key={g.id}>
                    <button
                      type="button"
                      onClick={() => onToggleExpand(key, isCollapsed)}
                      className="w-full py-2 first:pt-0 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 rounded-lg px-1 -mx-1 transition-colors text-left cursor-pointer"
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
                          <span className="font-num text-[13px] text-slate-400 shrink-0 leading-tight">
                            {g.pct.toFixed(1)}%
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="font-num text-[14.5px] font-bold text-slate-900 dark:text-white leading-tight">
                            {fmtInt(g.sum)}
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
                            width: `${g.sum > 0 ? Math.max(3, g.pct) : 0}%`,
                            backgroundColor: g.color,
                          }}
                        />
                      </div>
                    </button>

                    {!isCollapsed && (
                      <div className="mb-1.5 rounded-xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/60 overflow-hidden">
                        {g.items.map((item) => (
                          <div
                            key={item.id}
                            className="px-3 py-1.5 flex items-center justify-between gap-2.5"
                          >
                            <div className="min-w-0">
                              <div className="text-[13.5px] font-semibold text-slate-800 dark:text-slate-100 truncate leading-tight">
                                {item.name}
                              </div>
                              {item.users && item.users.length > 0 && (
                                <div className="text-[12.5px] text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-2.5 leading-tight mt-0.5">
                                  {item.users.map((ub) => (
                                    <span key={ub.userId}>
                                      {ub.userName}:{' '}
                                      <span className="font-num font-semibold">
                                        {fmtInt(ub.sum)}
                                      </span>
                                    </span>
                                  ))}
                                </div>
                              )}
                              {item.subtitle && (
                                <div className="text-[12.5px] text-slate-500 dark:text-slate-400 truncate leading-tight mt-0.5">
                                  {item.subtitle}
                                </div>
                              )}
                            </div>
                            <span className="font-num text-[13.5px] font-bold text-slate-800 dark:text-slate-200 shrink-0 leading-tight">
                              {fmtInt(item.sum)}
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
    </div>
  );
};

export const StatsTab: React.FC<StatsTabProps> = ({
  D,
  q,
  month,
  who,
  bcByMonth,
  onMonthChange,
  onWhoChange,
  onRequestMonthsAssets,
}) => {
  const [mode, setMode] = useState<'thuchi' | 'taisan'>('thuchi');
  const [includeAdj, setIncludeAdj] = useState(true);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [windowEnd, setWindowEnd] = useState<string>(month);

  const chartSwipeRef = useRef<{ x: number; y: number; time: number } | null>(
    null
  );
  const lastWheelAtRef = useRef(0);
  const {
    yZoom,
    isZoomed,
    setPlotRef,
    resetZoom,
    stepZoom,
    recentlyPinched,
  } = useYAxisZoom();

  const allTxs = useMemo(() => viewGd(D, q), [D, q]);

  const { minWindowEnd, maxWindowEnd } = useMemo(() => {
    const curYm = D.today?.slice(0, 7) || today().slice(0, 7);
    let firstYm = '';
    let lastYm = '';

    if (mode === 'thuchi') {
      for (const t of allTxs) {
        if (
          t.trang_thai !== 'ok' ||
          (t.loai !== 'thu' && t.loai !== 'chi') ||
          (who !== 'all' && t.nguoi_id !== D.me.id) ||
          (!includeAdj && t.la_dieu_chinh)
        ) {
          continue;
        }
        const ym = t.ngay.slice(0, 7);
        if (!firstYm || ym < firstYm) firstYm = ym;
        if (!lastYm || ym > lastYm) lastYm = ym;
      }
      if (!firstYm) firstYm = curYm;
      if (!lastYm) lastYm = curYm;
    } else {
      for (const t of allTxs) {
        if (t.trang_thai !== 'ok') continue;
        if (who !== 'all' && t.nguoi_id !== D.me.id) continue;
        const ym = t.ngay.slice(0, 7);
        if (!firstYm || ym < firstYm) firstYm = ym;
        if (!lastYm || ym > lastYm) lastYm = ym;
      }
      for (const c of D.cs) {
        const ym = c.ngay.slice(0, 7);
        if (!firstYm || ym < firstYm) firstYm = ym;
        if (!lastYm || ym > lastYm) lastYm = ym;
      }
      if (!firstYm) firstYm = curYm;
      if (!lastYm || curYm > lastYm) lastYm = curYm;
    }

    const plus2 = shiftMonth(firstYm, 2);
    const minEnd = plus2 <= lastYm ? plus2 : firstYm;
    const maxEnd = shiftMonth(lastYm, 3);
    return { minWindowEnd: minEnd, maxWindowEnd: maxEnd };
  }, [D, allTxs, mode, who, includeAdj]);

  useEffect(() => {
    setWindowEnd((cur) => {
      if (cur < minWindowEnd) return minWindowEnd;
      if (cur > maxWindowEnd) return maxWindowEnd;
      return cur;
    });
  }, [minWindowEnd, maxWindowEnd]);

  const months6 = useMemo(
    () => [-5, -4, -3, -2, -1, 0].map((d) => shiftMonth(windowEnd, d)),
    [windowEnd]
  );

  const prevMonthRef = useRef(month);
  useEffect(() => {
    if (month !== prevMonthRef.current) {
      prevMonthRef.current = month;
      if (!months6.includes(month)) {
        setWindowEnd(
          month < minWindowEnd
            ? minWindowEnd
            : month > maxWindowEnd
            ? maxWindowEnd
            : month
        );
      }
    }
  }, [month, months6, minWindowEnd, maxWindowEnd]);

  // Batch fetch historical snapshots for all 6 visible months (plus selected month) in Tài sản mode
  useEffect(() => {
    if (mode !== 'taisan') return;
    const targets = months6.includes(month) ? months6 : [...months6, month];
    const missing = targets
      .map((ym) => ({ ym, cutoffDate: monthEndDate(ym) }))
      .filter(({ ym, cutoffDate }) => {
        const cached = bcByMonth[ym];
        return !cached || cached.ngay !== cutoffDate;
      });
    if (missing.length) {
      onRequestMonthsAssets(missing);
    }
  }, [mode, months6, month, bcByMonth, D, onRequestMonthsAssets]);

  // 6-month column chart series
  const chartData = useMemo(() => {
    if (mode === 'thuchi') {
      const bars = months6.map((ym) => {
        let thu = 0;
        let chi = 0;
        for (const t of allTxs) {
          if (
            t.trang_thai !== 'ok' ||
            (t.loai !== 'thu' && t.loai !== 'chi') ||
            !t.ngay.startsWith(ym) ||
            (who !== 'all' && t.nguoi_id !== D.me.id) ||
            (!includeAdj && t.la_dieu_chinh)
          ) {
            continue;
          }
          if (t.loai === 'thu') thu += t.so_tien_kvnd;
          else chi += t.so_tien_kvnd;
        }
        return { ym, pos: r1(thu), neg: r1(chi) };
      });
      return { bars, axis: computeDynamicAxis(bars) };
    }

    const bars = months6.map((ym) => {
      const snap = computeAssetSnapshotForMonth(D, q, who, ym, bcByMonth[ym]);
      return {
        ym,
        pos: r1(snap.positiveTotal),
        neg: r1(Math.abs(snap.debtSignedTotal)),
      };
    });
    return { bars, axis: computeDynamicAxis(bars) };
  }, [mode, months6, allTxs, D, q, who, includeAdj, bcByMonth]);

  // Selected month Thu & Chi donuts
  const thuData = useMemo(
    () =>
      mode === 'thuchi'
        ? computeFlowBreakdown(D, allTxs, month, 'thu', who, includeAdj)
        : { groups: [], total: 0 },
    [mode, D, allTxs, month, who, includeAdj]
  );

  const chiData = useMemo(
    () =>
      mode === 'thuchi'
        ? computeFlowBreakdown(D, allTxs, month, 'chi', who, includeAdj)
        : { groups: [], total: 0 },
    [mode, D, allTxs, month, who, includeAdj]
  );

  // Selected month Asset snapshot
  const assetSnapshot = useMemo(
    () =>
      mode === 'taisan'
        ? computeAssetSnapshotForMonth(D, q, who, month, bcByMonth[month])
        : null,
    [mode, D, q, who, month, bcByMonth]
  );

  const ASSET_PALETTE = [
    '#2563EB',
    '#10B981',
    '#8B5CF6',
    '#0EA5E9',
    '#14B8A6',
    '#F59E0B',
    '#6366F1',
  ];

  const {
    positiveAssetGroups,
    debtGroups,
    assetPosTotal,
    displayDebtSigned,
    debtAbsTotal,
  } = useMemo(() => {
    if (!assetSnapshot) {
      return {
        positiveAssetGroups: [],
        debtGroups: [],
        assetPosTotal: 0,
        displayDebtSigned: 0,
        debtAbsTotal: 0,
      };
    }

    const rawPos = assetSnapshot.groupRows
      .filter((g) => g.main.phia !== 'no' && g.sum >= 0)
      .sort((a, b) => b.sum - a.sum);
    const posTotal = r1(rawPos.reduce((s, g) => s + g.sum, 0));

    let posIdx = 0;
    const positiveAssetGroups = rawPos.map((g) => {
      const color =
        g.sum > 0
          ? posIdx === 0
            ? g.typeMeta.color
            : ASSET_PALETTE[posIdx % ASSET_PALETTE.length]
          : '#94A3B8';
      if (g.sum > 0) posIdx++;
      const pctOfAssets = posTotal > 0 ? (g.sum / posTotal) * 100 : 0;
      return {
        ...g,
        color,
        pctOfAssets,
      };
    });

    const rawDebt = assetSnapshot.groupRows
      .filter((g) => g.main.phia === 'no' || g.sum < 0)
      .sort((a, b) => Math.abs(b.sum) - Math.abs(a.sum));
    const debtSigned = r1(rawDebt.reduce((s, g) => s + g.sum, 0));
    const debtAbs = r1(
      rawDebt.reduce((s, g) => s + Math.abs(Math.min(0, g.sum)), 0)
    );
    const debtGroups = rawDebt.map((g) => ({
      ...g,
      color: '#E53935',
      pctOfDebt:
        debtAbs > 0 && g.sum < 0 ? (Math.abs(g.sum) / debtAbs) * 100 : 0,
    }));

    return {
      positiveAssetGroups,
      debtGroups,
      assetPosTotal: posTotal,
      displayDebtSigned: debtSigned,
      debtAbsTotal: debtAbs,
    };
  }, [assetSnapshot]);

  const assetDonutSlices: DonutSliceInput[] = positiveAssetGroups
    .filter((g) => g.sum > 0)
    .map((g) => ({
      id: g.main.id,
      color: g.color,
      sum: g.sum,
      pct: g.pctOfAssets,
    }));

  const [yNum, mNum] = month.split('-').map(Number);

  const fmtSignedInt = (v: number) => {
    const rounded = Math.round(v) || 0;
    return (rounded < 0 ? '−' : '') + fmtInt(Math.abs(rounded));
  };

  const canShiftPast = windowEnd > minWindowEnd;
  const canShiftFuture = windowEnd < maxWindowEnd;

  const shiftWindow3 = (dir: -1 | 1) => {
    setWindowEnd((cur) => {
      if (dir === -1) {
        if (cur <= minWindowEnd) return cur;
        const next = shiftMonth(cur, -3);
        return next < minWindowEnd ? minWindowEnd : next;
      }
      if (cur >= maxWindowEnd) return cur;
      const next = shiftMonth(cur, 3);
      return next > maxWindowEnd ? maxWindowEnd : next;
    });
  };

  const isSelectedVisible = months6.includes(month);
  const hasMultipleUsers =
    who === 'all' &&
    D.users.filter((u) => u.trang_thai === 'hoat_dong').length > 1;
  const loadingAnyMonthAssets =
    mode === 'taisan' &&
    hasMultipleUsers &&
    months6.some((ym) => {
      const c = bcByMonth[ym];
      return !c || c.ngay !== monthEndDate(ym);
    });

  const axis = useMemo(
    () => scaleDynamicAxis(chartData.axis, yZoom),
    [chartData.axis, yZoom]
  );
  const axisMaxAbs = Math.max(axis.posMax, axis.negMax);
  const showPosHalf = axis.posRatio >= 0.38;
  const showNegHalf = axis.negRatio >= 0.38;
  const posTopTight = axis.posRatio > 0 && axis.posRatio < 0.18;
  const negBotTight = axis.negRatio > 0 && axis.negRatio < 0.18;

  return (
    <div className="flex flex-col h-full">
      {/* Compact Header: [Thu chi | Tài sản] + [Tôi | Cả nhà] */}
      <div className="bg-white dark:bg-[#182026] border-b border-slate-200 dark:border-slate-800 px-3 sm:px-4 py-2">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-slate-900 shrink-0">
            <button
              type="button"
              onClick={() => setMode('thuchi')}
              className={`px-3 h-8 rounded-lg text-[13px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'thuchi'
                  ? 'bg-white dark:bg-[#182026] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Thu chi
            </button>
            <button
              type="button"
              onClick={() => setMode('taisan')}
              className={`px-3 h-8 rounded-lg text-[13px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'taisan'
                  ? 'bg-white dark:bg-[#182026] text-teal-700 dark:text-teal-300 shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Tài sản
            </button>
          </div>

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
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden p-2 sm:p-4 pb-24 lg:pb-8 space-y-2.5 sm:space-y-3.5">
        <div className="max-w-5xl mx-auto space-y-2.5 sm:space-y-3.5">
          {/* 6-Month Diverging Column Chart Card */}
          <div className="bg-white dark:bg-[#182026] rounded-2xl border border-slate-200 dark:border-slate-800 p-2.5 sm:p-3.5">
            {/* Chart Title */}
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mb-1 px-0.5">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
                <h2 className="text-[15px] sm:text-[16px] font-bold text-slate-900 dark:text-white shrink-0">
                  {mode === 'thuchi' ? 'Thu chi' : 'Tài sản'}
                </h2>
                {mode === 'thuchi' && (
                  <label className="inline-flex items-center gap-1.5 text-[11.5px] sm:text-[12.5px] text-slate-500 dark:text-slate-400 cursor-pointer whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={includeAdj}
                      onChange={(e) => setIncludeAdj(e.target.checked)}
                      className="w-3.5 h-3.5 rounded accent-[#EF5350] shrink-0"
                    />
                    <span>Gồm khoản chưa đối soát</span>
                  </label>
                )}
                {!isSelectedVisible && (
                  <button
                    type="button"
                    onClick={() => setWindowEnd(month)}
                    className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[12px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                  >
                    Về T{mNum}/{yNum}
                  </button>
                )}
              </div>

              {loadingAnyMonthAssets && (
                <span className="text-[12.5px] sm:text-[13px] text-slate-400">
                  Đang tải...
                </span>
              )}
            </div>

            {/* Interactive Chart Plot Area (swipe / horizontal wheel / < > shift window; pinch / Ctrl+wheel zoom Y-axis only) */}
            <div
              ref={setPlotRef}
              className="flex items-center gap-0.5 sm:gap-1 select-none touch-pan-x touch-pan-y"
              onDoubleClick={resetZoom}
              onTouchStart={(e) => {
                if (e.touches.length !== 1) {
                  chartSwipeRef.current = null;
                  return;
                }
                const t = e.touches[0];
                chartSwipeRef.current = {
                  x: t.clientX,
                  y: t.clientY,
                  time: Date.now(),
                };
              }}
              onTouchEnd={(e) => {
                const start = chartSwipeRef.current;
                chartSwipeRef.current = null;
                if (!start || e.changedTouches.length !== 1 || recentlyPinched()) return;
                const t = e.changedTouches[0];
                const dx = t.clientX - start.x;
                const dy = t.clientY - start.y;
                const dt = Date.now() - start.time;
                if (
                  dt <= 600 &&
                  Math.abs(dx) >= 40 &&
                  Math.abs(dx) > Math.abs(dy) * 1.4
                ) {
                  shiftWindow3(dx > 0 ? -1 : 1);
                }
              }}
              onWheel={(e) => {
                if (e.ctrlKey || e.metaKey) return;
                const useHorizontal =
                  Math.abs(e.deltaX) > Math.abs(e.deltaY) &&
                  Math.abs(e.deltaX) > 12;
                const useShift = e.shiftKey && Math.abs(e.deltaY) > 12;
                if (!useHorizontal && !useShift) return;
                e.preventDefault();
                const now = Date.now();
                if (now - lastWheelAtRef.current < 320) return;
                lastWheelAtRef.current = now;
                const delta = useHorizontal ? e.deltaX : e.deltaY;
                shiftWindow3(delta > 0 ? 1 : -1);
              }}
            >
              <button
                type="button"
                disabled={!canShiftPast}
                onClick={() => shiftWindow3(-1)}
                aria-label="Lùi 3 tháng"
                className={`w-5 sm:w-7 h-16 rounded-lg flex items-center justify-center shrink-0 transition-opacity ${
                  canShiftPast
                    ? 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer'
                    : 'text-slate-300 dark:text-slate-700 opacity-35 cursor-default'
                }`}
              >
                <ChevronLeft className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>

              {/* Y-Axis + 6 Columns */}
              <div className="flex-1 min-w-0 flex items-start">
                {/* Y-Axis labels aligned strictly to dynamic asymmetric plot zones */}
                <div className="relative w-12 sm:w-14 shrink-0 mr-1.5 mt-5 h-[85px] sm:h-[94px] font-num text-[11px] sm:text-[12px] text-slate-400 leading-none pointer-events-none select-none">
                  {axis.posRatio > 0 && (
                    <span
                      className={`absolute right-0 whitespace-nowrap ${
                        posTopTight ? 'bottom-full mb-0.5' : 'top-0'
                      }`}
                    >
                      +{formatAxisTick(axis.posMax, axisMaxAbs)}
                    </span>
                  )}
                  {showPosHalf && (
                    <span
                      className="absolute right-0 -translate-y-1/2 whitespace-nowrap"
                      style={{ top: `${(axis.posRatio / 2) * 100}%` }}
                    >
                      +{formatAxisTick(axis.posHalfTick, axisMaxAbs)}
                    </span>
                  )}
                  <span
                    className={`absolute right-0 text-slate-500 font-semibold whitespace-nowrap ${
                      axis.posRatio === 0
                        ? 'top-0'
                        : axis.negRatio === 0
                        ? 'bottom-0'
                        : '-translate-y-1/2'
                    }`}
                    style={
                      axis.posRatio > 0 && axis.negRatio > 0
                        ? { top: `${axis.posRatio * 100}%` }
                        : undefined
                    }
                  >
                    0
                  </span>
                  {showNegHalf && (
                    <span
                      className="absolute right-0 -translate-y-1/2 whitespace-nowrap"
                      style={{
                        top: `${(axis.posRatio + axis.negRatio / 2) * 100}%`,
                      }}
                    >
                      −{formatAxisTick(axis.negHalfTick, axisMaxAbs)}
                    </span>
                  )}
                  {axis.negRatio > 0 && (
                    <span
                      className={`absolute right-0 whitespace-nowrap ${
                        negBotTight ? 'top-full mt-0.5' : 'bottom-0'
                      }`}
                    >
                      −{formatAxisTick(axis.negMax, axisMaxAbs)}
                    </span>
                  )}
                </div>

                {/* Plot Columns */}
                <div className="flex-1 min-w-0 relative">
                  {/* Horizontal Grid Lines across the 85px/94px plot area */}
                  <div className="absolute inset-x-0 top-5 h-[85px] sm:h-[94px] pointer-events-none">
                    <div className="absolute inset-x-0 top-0 border-t border-slate-100 dark:border-slate-800/80" />
                    {showPosHalf && (
                      <div
                        className="absolute inset-x-0 border-t border-dashed border-slate-100 dark:border-slate-800/80"
                        style={{ top: `${(axis.posRatio / 2) * 100}%` }}
                      />
                    )}
                    <div
                      className={`absolute inset-x-0 border-t border-slate-300 dark:border-slate-600 ${
                        axis.posRatio === 0
                          ? 'top-0'
                          : axis.negRatio === 0
                          ? 'bottom-0'
                          : ''
                      }`}
                      style={
                        axis.posRatio > 0 && axis.negRatio > 0
                          ? { top: `${axis.posRatio * 100}%` }
                          : undefined
                      }
                    />
                    {showNegHalf && (
                      <div
                        className="absolute inset-x-0 border-t border-dashed border-slate-100 dark:border-slate-800/80"
                        style={{
                          top: `${(axis.posRatio + axis.negRatio / 2) * 100}%`,
                        }}
                      />
                    )}
                    <div className="absolute inset-x-0 bottom-0 border-t border-slate-100 dark:border-slate-800/80" />
                  </div>

                  {/* 6 Clickable Month Columns */}
                  <div className="relative grid grid-cols-6 gap-0.5 sm:gap-1.5">
                    {chartData.bars.map((b, idx) => {
                      const isSel = b.ym === month;
                      const posRawPct =
                        axis.posMax > 0 ? (b.pos / axis.posMax) * 100 : 0;
                      const negRawPct =
                        axis.negMax > 0 ? (b.neg / axis.negMax) * 100 : 0;
                      const posClipped = posRawPct > 100.1;
                      const negClipped = negRawPct > 100.1;
                      const posH = Math.min(100, posRawPct);
                      const negH = Math.min(100, negRawPct);
                      const posBarH = b.pos > 0 ? Math.max(3, posH) : 0;
                      const negBarH = b.neg > 0 ? Math.max(3, negH) : 0;
                      const [by, bm] = b.ym.split('-');
                      const label = `${bm}/${by}`;
                      const lblAlign =
                        idx === 0
                          ? 'left-0.5'
                          : idx === chartData.bars.length - 1
                          ? 'right-0.5'
                          : 'left-1/2 -translate-x-1/2';

                      return (
                        <button
                          key={b.ym}
                          type="button"
                          onClick={() => onMonthChange(b.ym)}
                          aria-label={`Xem tháng ${label}`}
                          className={`group flex flex-col items-center rounded-xl transition-colors cursor-pointer pt-5 pb-1 ${
                            isSel
                              ? 'bg-amber-100/80 dark:bg-amber-900/40'
                              : 'hover:bg-slate-50/90 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          {/* Dynamic positive + negative zones = 85px / 94px */}
                          <div className="w-full h-[85px] sm:h-[94px] mb-5 flex flex-col items-center">
                            <div
                              className="relative w-full flex items-end justify-center px-1.5 sm:px-3"
                              style={{ height: `${axis.posRatio * 100}%` }}
                            >
                              {isSel && (
                                <span
                                  style={{ bottom: `${posBarH}%` }}
                                  className={`pointer-events-none absolute z-20 ${lblAlign} mb-1 px-1 py-0.5 rounded bg-amber-50/95 dark:bg-amber-950/90 font-num text-[11px] sm:text-[12px] font-bold leading-none whitespace-nowrap shadow-2xs ${
                                    b.pos > 0
                                      ? 'text-[#059669] dark:text-[#34D399]'
                                      : 'text-slate-400'
                                  }`}
                                >
                                  {b.pos > 0 ? `+${fmtInt(b.pos)}` : '0'}
                                </span>
                              )}
                              <div
                                className={`w-full max-w-[26px] ${
                                  posClipped
                                    ? 'rounded-none border-t-2 border-white/80 dark:border-slate-900/80'
                                    : 'rounded-t-sm'
                                } bg-[#10B981] transition-all duration-100`}
                                style={{
                                  height: `${posBarH}%`,
                                  minHeight: b.pos > 0 ? '2px' : undefined,
                                }}
                              />
                            </div>
                            <div
                              className="relative w-full flex items-start justify-center px-1.5 sm:px-3"
                              style={{ height: `${axis.negRatio * 100}%` }}
                            >
                              <div
                                className={`w-full max-w-[26px] ${
                                  negClipped
                                    ? 'rounded-none border-b-2 border-white/80 dark:border-slate-900/80'
                                    : 'rounded-b-sm'
                                } bg-[#EF5350] transition-all duration-100`}
                                style={{
                                  height: `${negBarH}%`,
                                  minHeight: b.neg > 0 ? '2px' : undefined,
                                }}
                              />
                              {isSel && (
                                <span
                                  style={{ top: `${negBarH}%` }}
                                  className={`pointer-events-none absolute z-20 ${lblAlign} mt-1 px-1 py-0.5 rounded bg-amber-50/95 dark:bg-amber-950/90 font-num text-[11px] sm:text-[12px] font-bold leading-none whitespace-nowrap shadow-2xs ${
                                    b.neg > 0
                                      ? 'text-[#E53935] dark:text-[#F87171]'
                                      : 'text-slate-400'
                                  }`}
                                >
                                  {b.neg > 0 ? `−${fmtInt(b.neg)}` : '0'}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="mt-0.5 flex flex-col items-center leading-[1.1] font-num">
                            <span
                              className={`text-[13px] sm:text-[14px] ${
                                isSel
                                  ? 'font-bold text-slate-900 dark:text-white'
                                  : 'font-semibold text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {bm}
                            </span>
                            <span
                              className={`text-[11.5px] sm:text-[12.5px] ${
                                isSel
                                  ? 'font-semibold text-slate-700 dark:text-slate-200'
                                  : 'text-slate-400'
                              }`}
                            >
                              {by.slice(2)}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={!canShiftFuture}
                onClick={() => shiftWindow3(1)}
                aria-label="Tiến 3 tháng"
                className={`w-5 sm:w-7 h-16 rounded-lg flex items-center justify-center shrink-0 transition-opacity ${
                  canShiftFuture
                    ? 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer'
                    : 'text-slate-300 dark:text-slate-700 opacity-35 cursor-default'
                }`}
              >
                <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>
            </div>

            {/* Chart Legend + Compact Y-Zoom controls */}
            <div className="mt-1.5 flex items-center justify-between gap-2 text-[12px] sm:text-[13px] text-slate-600 dark:text-slate-300">
              <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#10B981]" />
                  {mode === 'thuchi' ? 'Thu nhập' : 'Tài sản (+)'}
                </span>
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#EF5350]" />
                  {mode === 'thuchi' ? 'Chi tiêu' : 'Công nợ (−)'}
                </span>
              </div>

              <div
                className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 shrink-0"
                title="Thu phóng chiều cao cột (hoặc chụm 2 ngón / Ctrl + lăn chuột)"
              >
                <button
                  type="button"
                  onClick={() => stepZoom(1 / 1.35)}
                  aria-label="Thu thấp cột"
                  className="w-6 h-5 rounded flex items-center justify-center text-slate-500 hover:bg-white dark:hover:bg-slate-700 cursor-pointer"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={resetZoom}
                  disabled={!isZoomed}
                  aria-label="Đặt lại tỉ lệ trục Y"
                  className={`min-w-[34px] h-5 px-1 rounded font-num text-[11px] font-semibold leading-none transition-colors ${
                    isZoomed
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white cursor-pointer'
                      : 'text-slate-400 cursor-default'
                  }`}
                >
                  {yZoom.toFixed(1).replace(/\.0$/, '')}×
                </button>
                <button
                  type="button"
                  onClick={() => stepZoom(1.35)}
                  aria-label="Phóng cao cột"
                  className="w-6 h-5 rounded flex items-center justify-center text-slate-500 hover:bg-white dark:hover:bg-slate-700 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
            </div>
          </div>

          {/* Bottom Content (NO touch swipe here) */}
          {mode === 'thuchi' ? (
            <div className="space-y-2">
              <div className="px-1 flex items-center justify-between">
                <span className="text-[14.5px] sm:text-[15.5px] font-bold text-slate-800 dark:text-slate-100">
                  T{mNum}/{yNum}
                </span>
                <span className="font-num text-[13px] sm:text-[14px] font-semibold text-slate-500 dark:text-slate-400">
                  Chênh lệch:{' '}
                  <span
                    className={
                      thuData.total - chiData.total >= 0
                        ? 'text-[#10B981]'
                        : 'text-[#EF5350]'
                    }
                  >
                    {fmtSignedInt(thuData.total - chiData.total)}
                  </span>
                </span>
              </div>

              {/* Two Stacked Donut Cards: Thu (top) & Chi (bottom) */}
              <div className="grid grid-cols-1 gap-2.5 sm:gap-3.5">
                <FlowDonutCard
                  title="Tổng thu"
                  total={thuData.total}
                  totalColorClass="text-[#2563EB] dark:text-[#60A5FA]"
                  groups={thuData.groups}
                  emptyText="Chưa có khoản thu"
                  expandPrefix="flow_thu_"
                  expanded={expanded}
                  onToggleExpand={(key, nextOpen) =>
                    setExpanded((prev) => ({ ...prev, [key]: nextOpen }))
                  }
                />
                <FlowDonutCard
                  title="Tổng chi"
                  total={chiData.total}
                  totalColorClass="text-[#E53935] dark:text-[#FF6B6B]"
                  groups={chiData.groups}
                  emptyText="Chưa có khoản chi"
                  expandPrefix="flow_chi_"
                  expanded={expanded}
                  onToggleExpand={(key, nextOpen) =>
                    setExpanded((prev) => ({ ...prev, [key]: nextOpen }))
                  }
                />
              </div>
            </div>
          ) : (
            assetSnapshot && (
              <div className="space-y-2.5 sm:space-y-3.5">
                <div className="px-1 flex items-center justify-between">
                  <span className="text-[14.5px] sm:text-[15.5px] font-bold text-slate-800 dark:text-slate-100">
                    T{mNum}/{yNum}
                  </span>
                  <span className="text-[13px] text-slate-400 tabular-nums">
                    Đến {dateShort(assetSnapshot.cutoffDate)}
                  </span>
                </div>

                {/* 3-Column Net Worth Strip */}
                <div className="bg-white dark:bg-[#182026] rounded-2xl border border-slate-200 dark:border-slate-800 grid grid-cols-3 divide-x divide-slate-100 dark:divide-slate-800 overflow-hidden">
                  <div className="py-2 px-2 text-center">
                    <div className="text-[12.5px] sm:text-[13px] text-slate-500 dark:text-slate-400 leading-tight">
                      Tài sản (+)
                    </div>
                    <div className="font-num text-[14.5px] sm:text-[15.5px] font-bold text-[#2563EB] dark:text-[#60A5FA] truncate leading-tight mt-0.5">
                      +{fmtInt(assetPosTotal)}
                    </div>
                  </div>
                  <div className="py-2 px-2 text-center">
                    <div className="text-[12.5px] sm:text-[13px] text-slate-500 dark:text-slate-400 leading-tight">
                      Công nợ (−)
                    </div>
                    <div className="font-num text-[14.5px] sm:text-[15.5px] font-bold text-[#E53935] dark:text-[#FF6B6B] truncate leading-tight mt-0.5">
                      {fmtSignedInt(displayDebtSigned)}
                    </div>
                  </div>
                  <div className="py-2 px-2 text-center">
                    <div className="text-[12.5px] sm:text-[13px] text-slate-500 dark:text-slate-400 leading-tight">
                      Tổng ròng
                    </div>
                    <div
                      className={`font-num text-[14.5px] sm:text-[15.5px] font-bold truncate leading-tight mt-0.5 ${
                        assetSnapshot.grandTotal < 0
                          ? 'text-[#E53935] dark:text-[#FF6B6B]'
                          : 'text-teal-700 dark:text-teal-300'
                      }`}
                    >
                      {fmtSignedInt(assetSnapshot.grandTotal)}
                    </div>
                  </div>
                </div>

                {hasMultipleUsers && !assetSnapshot.hasExactBc && (
                  <div className="p-2.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 text-[13px] text-amber-800 dark:text-amber-200">
                    {assetSnapshot.outdatedBackend
                      ? 'Hãy cập nhật file Code.gs mới (Deploy > New version) để hiển thị số dư lịch sử của thành viên khác.'
                      : 'Đang tải số dư lịch sử của thành viên khác...'}
                  </div>
                )}

                {/* Card 1: Tài sản (+) Donut + Exact 1-to-1 Group Legend/Breakdown */}
                <div className="bg-white dark:bg-[#182026] rounded-2xl border border-slate-200 dark:border-slate-800 p-3 sm:p-4 overflow-hidden">
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-4 items-center">
                    <div className="lg:col-span-5 flex flex-col items-center">
                      <UnifiedDonutSvg
                        title="Tài sản (+)"
                        centerText={fmtInt(assetPosTotal)}
                        centerColorClass="text-[#2563EB] dark:text-[#60A5FA]"
                        slices={assetDonutSlices}
                        sliceTotal={assetPosTotal}
                      />
                    </div>

                    <div className="lg:col-span-7 pt-2.5 lg:pt-0 lg:pl-4 border-t lg:border-t-0 lg:border-l border-slate-100 dark:border-slate-800">
                      {!positiveAssetGroups.length ? (
                        <p className="text-[14px] text-slate-400 text-center py-3">
                          Chưa có tài sản dương đến hết T{mNum}/{yNum}.
                        </p>
                      ) : (
                        <div className="divide-y divide-slate-100 dark:divide-slate-800">
                          {positiveAssetGroups.map((g) => {
                            const isCollapsed =
                              expanded[`asset_${g.main.id}`] !== true;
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
                                  className="w-full py-2 first:pt-0 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 rounded-lg px-1 -mx-1 transition-colors text-left cursor-pointer"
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
                                      <span className="font-num text-[13px] text-slate-400 shrink-0 leading-tight">
                                        {g.pctOfAssets.toFixed(1)}%
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <span className="font-num text-[14.5px] font-bold text-slate-900 dark:text-white leading-tight">
                                        {fmtSignedInt(g.sum)}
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
                                        width: `${
                                          g.sum > 0
                                            ? Math.max(3, g.pctOfAssets)
                                            : 0
                                        }%`,
                                        backgroundColor: g.color,
                                      }}
                                    />
                                  </div>
                                </button>

                                {!isCollapsed && (
                                  <div className="mb-1.5 rounded-xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/60 overflow-hidden">
                                    {g.accs.map(
                                      ({ acc, userBals, kvnd, hasAny }) => (
                                        <div
                                          key={acc.id}
                                          className="px-3 py-1.5 flex items-center justify-between gap-2.5"
                                        >
                                          <div className="min-w-0">
                                            <div className="text-[13.5px] font-semibold text-slate-800 dark:text-slate-100 truncate leading-tight">
                                              {acc.ten}
                                              {acc.trang_thai !== 'mo'
                                                ? ' (đã đóng)'
                                                : ''}
                                            </div>
                                            {userBals.length > 0 && (
                                              <div className="text-[12.5px] text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-2.5 leading-tight mt-0.5">
                                                {userBals.map((ub) => (
                                                  <span key={ub.userId}>
                                                    {ub.userName}:{' '}
                                                    <span className="font-num font-semibold">
                                                      {fmtSignedInt(ub.nat)}
                                                    </span>
                                                  </span>
                                                ))}
                                              </div>
                                            )}
                                          </div>
                                          <div className="text-right shrink-0">
                                            {hasAny ? (
                                              <span className="font-num text-[13.5px] font-bold text-slate-800 dark:text-slate-200 leading-tight">
                                                {fmtSignedInt(kvnd)}
                                              </span>
                                            ) : (
                                              <span className="text-[12.5px] text-slate-400">
                                                Chưa phát sinh
                                              </span>
                                            )}
                                          </div>
                                        </div>
                                      )
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Card 2: Công nợ (−) separate section when debts exist */}
                {debtGroups.length > 0 && (
                  <div className="bg-white dark:bg-[#182026] rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                    <div className="px-3.5 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                      <h2 className="text-[14.5px] font-bold text-slate-900 dark:text-white">
                        Công nợ (−)
                      </h2>
                      <span className="font-num text-[14.5px] font-bold text-[#E53935] dark:text-[#FF6B6B]">
                        {fmtSignedInt(displayDebtSigned)}
                      </span>
                    </div>

                    <div className="divide-y divide-slate-100 dark:divide-slate-800 px-3 sm:px-4">
                      {debtGroups.map((g) => {
                        const isCollapsed =
                          expanded[`asset_${g.main.id}`] !== true;
                        const debtBarPct =
                          debtAbsTotal > 0 && g.sum < 0
                            ? (Math.abs(g.sum) / debtAbsTotal) * 100
                            : 0;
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
                              className="w-full py-2 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 rounded-lg px-1 -mx-1 transition-colors text-left cursor-pointer"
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
                                  <span className="font-num text-[13px] text-slate-400 shrink-0 leading-tight">
                                    {g.sum < 0
                                      ? `${g.pctOfDebt.toFixed(1)}%`
                                      : g.sum > 0
                                      ? 'Dư +'
                                      : '0%'}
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
                                    {fmtSignedInt(g.sum)}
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
                                    width: `${
                                      g.sum < 0 ? Math.max(3, debtBarPct) : 0
                                    }%`,
                                    backgroundColor: g.color,
                                  }}
                                />
                              </div>
                            </button>

                            {!isCollapsed && (
                              <div className="mb-1.5 rounded-xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/60 overflow-hidden">
                                {g.accs.map(
                                  ({ acc, userBals, kvnd, hasAny }) => (
                                    <div
                                      key={acc.id}
                                      className="px-3 py-1.5 flex items-center justify-between gap-2.5"
                                    >
                                      <div className="min-w-0">
                                        <div className="text-[13.5px] font-semibold text-slate-800 dark:text-slate-100 truncate leading-tight">
                                          {acc.ten}
                                          {acc.trang_thai !== 'mo'
                                            ? ' (đã đóng)'
                                            : ''}
                                        </div>
                                        {userBals.length > 0 && (
                                          <div className="text-[12.5px] text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-2.5 leading-tight mt-0.5">
                                            {userBals.map((ub) => (
                                              <span key={ub.userId}>
                                                {ub.userName}:{' '}
                                                <span className="font-num font-semibold">
                                                  {fmtSignedInt(ub.nat)}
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
                                            {fmtSignedInt(kvnd)}
                                          </span>
                                        ) : (
                                          <span className="text-[12.5px] text-slate-400">
                                            Chưa phát sinh
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  )
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
};
