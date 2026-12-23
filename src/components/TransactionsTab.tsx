import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Bell,
  ChevronLeft,
  ChevronRight,
  Minus,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { BcNetData, BootData, QueueItem, Transaction } from '../types';
import {
  computeDynamicAxis,
  dayLabel,
  fmt,
  fmtInt,
  formatAxisTick,
  r1,
  scaleDynamicAxis,
  shiftMonth,
  today,
} from '../lib/format';
import { useYAxisZoom } from '../lib/useYAxisZoom';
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
  mainsTk,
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

function splitTwoLines(name: string): [string, string] {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length <= 1) return [name.trim(), ''];
  if (words.length === 2) return [words[0], words[1]];
  let bestIdx = 1;
  let bestDiff = Infinity;
  for (let i = 1; i < words.length; i++) {
    const l1 = words.slice(0, i).join(' ').length;
    const l2 = words.slice(i).join(' ').length;
    const diff = Math.abs(l1 - l2);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i;
    }
  }
  return [words.slice(0, bestIdx).join(' '), words.slice(bestIdx).join(' ')];
}

export const TransactionsTab: React.FC<TransactionsTabProps> = ({
  D,
  q,
  bcData,
  month,
  who,
  pendingCnCount = 0,
  onMonthChange,
  onWhoChange,
  onSelectTx,
  onGoAccounts,
}) => {
  const allAccs = useMemo(() => myAccs(D, true), [D]);
  const allTxs = useMemo(() => viewGd(D, q), [D, q]);

  const [viewMode, setViewMode] = useState<'month' | 'account'>('month');
  const [searchOpen, setSearchOpen] = useState(false);

  // Month chart window state (independent of selected `month`)
  const [windowEnd, setWindowEnd] = useState<string>(month);
  const monthZoom = useYAxisZoom();
  const groupZoom = useYAxisZoom();

  // Account-group chart & sub-account selection state
  const mainGroups = useMemo(() => {
    const mains = mainsTk(D);
    return mains.filter((m) => allAccs.some((a) => a.parent_id === m.id));
  }, [D, allAccs]);

  const [selectedGroupId, setSelectedGroupId] = useState<string>(() => {
    const firstWithTx = mainGroups.find((m) => {
      const childIds = new Set(
        allAccs.filter((a) => a.parent_id === m.id).map((a) => a.id)
      );
      return allTxs.some(
        (t) =>
          t.trang_thai === 'ok' &&
          (childIds.has(t.tai_khoan_id) || childIds.has(t.tai_khoan_den_id))
      );
    });
    return firstWithTx?.id || mainGroups[0]?.id || '';
  });

  const [groupWindowStart, setGroupWindowStart] = useState(0);
  const lastAccByGroupRef = useRef<Record<string, string>>({});

  const pickDefaultAccForGroup = (groupId: string): string => {
    const saved = lastAccByGroupRef.current[groupId];
    if (saved === '') return '';
    const kids = allAccs.filter((a) => a.parent_id === groupId);
    if (saved && kids.some((k) => k.id === saved)) return saved;
    return '';
  };

  const [selectedAccId, setSelectedAccId] = useState<string>('');

  // Search state
  const [search, setSearch] = useState('');
  const [searchAllMonths, setSearchAllMonths] = useState(true);
  const [searchFilterOpen, setSearchFilterOpen] = useState(false);
  const [fltAcc, setFltAcc] = useState('');
  const [fltDm, setFltDm] = useState('');
  const [fltLoai, setFltLoai] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(120);

  const chartSwipeRef = useRef<{ x: number; y: number; time: number } | null>(
    null
  );
  const lastWheelAtRef = useRef(0);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Ensure valid group & sub-account if D changes
  useEffect(() => {
    if (!mainGroups.length) return;
    if (!mainGroups.some((m) => m.id === selectedGroupId)) {
      const nextG = mainGroups[0].id;
      setSelectedGroupId(nextG);
      setSelectedAccId(pickDefaultAccForGroup(nextG));
    } else if (
      selectedAccId &&
      !allAccs.some(
        (a) => a.id === selectedAccId && a.parent_id === selectedGroupId
      )
    ) {
      setSelectedAccId(pickDefaultAccForGroup(selectedGroupId));
    }
  }, [mainGroups, allAccs, selectedGroupId, selectedAccId]);

  const activeGroupChildIds = useMemo(
    () =>
      new Set(
        allAccs
          .filter((a) => a.parent_id === selectedGroupId)
          .map((a) => a.id)
      ),
    [allAccs, selectedGroupId]
  );

  const activeGroupKids = useMemo(() => {
    const kids = allAccs.filter((a) => a.parent_id === selectedGroupId);
    return kids.filter(
      (a) =>
        a.trang_thai === 'mo' ||
        a.id === selectedAccId ||
        allTxs.some(
          (t) =>
            t.trang_thai === 'ok' &&
            (t.tai_khoan_id === a.id || t.tai_khoan_den_id === a.id)
        )
    );
  }, [allAccs, selectedGroupId, selectedAccId, allTxs]);

  const handleSelectGroup = (gid: string) => {
    setSelectedGroupId(gid);
    const nextAcc = pickDefaultAccForGroup(gid);
    setSelectedAccId(nextAcc);
    if (gid && lastAccByGroupRef.current[gid] === undefined) {
      lastAccByGroupRef.current[gid] = nextAcc;
    }
  };

  const handleSelectAcc = (accId: string) => {
    setSelectedAccId(accId);
    if (selectedGroupId) {
      lastAccByGroupRef.current[selectedGroupId] = accId;
    }
  };

  const openSearch = () => {
    setSearchOpen(true);
    window.requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
  };

  const closeSearch = () => {
    setSearchOpen(false);
  };

  const effectiveAccId = searchOpen
    ? fltAcc
    : viewMode === 'account'
    ? selectedAccId
    : '';
  const isAllMonths = searchOpen
    ? searchAllMonths
    : viewMode === 'account';

  const filteredAcc = useMemo(
    () => (effectiveAccId ? accById(D, effectiveAccId) : undefined),
    [D, effectiveAccId]
  );

  const topCatsAll = useMemo(
    () =>
      D.dm
        .filter((d) => !d.parent_id && !d.he_thong)
        .sort(byTT),
    [D]
  );

  const currentYm = (D.today || today()).slice(0, 7);
  const currentYearStr = currentYm.slice(0, 4);

  useEffect(() => {
    setVisibleLimit(120);
  }, [
    viewMode,
    searchOpen,
    month,
    who,
    selectedAccId,
    search,
    searchAllMonths,
    fltAcc,
    fltDm,
    fltLoai,
  ]);

  const isValidLedgerTx = (t: Transaction) => {
    if (t.trang_thai !== 'ok') return false;
    if (
      t.chuyen_id &&
      ['chuyen_di', 'chuyen_den', 'chuyen_hoan'].includes(t.loai)
    ) {
      const c = D.cn.find((x) => x.id === t.chuyen_id);
      if (c && c.trang_thai === 'da_huy') return false;
    }
    if (who === 'me' && t.nguoi_id !== D.me.id) return false;
    return true;
  };

  // Month chart bounds (bounded to max 1 extra shift past first/last data month)
  const { minWindowEnd, maxWindowEnd } = useMemo(() => {
    let firstYm = '';
    let lastYm = '';
    for (const t of allTxs) {
      if (!isValidLedgerTx(t)) continue;
      if (t.loai === 'mo_dau' || t.loai === 'dinh_gia_lai') continue;
      const ym = t.ngay.slice(0, 7);
      if (!firstYm || ym < firstYm) firstYm = ym;
      if (!lastYm || ym > lastYm) lastYm = ym;
    }
    if (!firstYm) firstYm = currentYm;
    if (!lastYm) lastYm = currentYm;
    const plus2 = shiftMonth(firstYm, 2);
    const minEnd = plus2 <= lastYm ? plus2 : firstYm;
    const maxEnd = shiftMonth(lastYm, 3);
    return { minWindowEnd: minEnd, maxWindowEnd: maxEnd };
  }, [allTxs, D.cn, D.me.id, who, currentYm]);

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

  const canShiftMonthPast = windowEnd > minWindowEnd;
  const canShiftMonthFuture = windowEnd < maxWindowEnd;

  const shiftMonthWindow3 = (dir: -1 | 1) => {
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

  // Vào / Ra for a transaction when viewing Mọi tài khoản (Trong tháng) vs 1 tài khoản
  const txInOutGlobal = (t: Transaction): { vao: number; ra: number } => {
    if (t.loai === 'thu' || t.loai === 'chuyen_den' || t.loai === 'chuyen_hoan') {
      return { vao: t.so_tien_kvnd, ra: 0 };
    }
    if (t.loai === 'chi' || t.loai === 'chuyen_di') {
      return { vao: 0, ra: t.so_tien_kvnd };
    }
    return { vao: 0, ra: 0 };
  };

  const txInOutForFiltered = (t: Transaction): { vao: number; ra: number } => {
    if (filteredAcc) {
      if (t.loai === 'mo_dau' || t.loai === 'dinh_gia_lai') {
        return { vao: 0, ra: 0 };
      }
      const impact = tacDong(t, filteredAcc.id);
      if (impact > 0) return { vao: impact, ra: 0 };
      if (impact < 0) return { vao: 0, ra: Math.abs(impact) };
      return { vao: 0, ra: 0 };
    }
    if (viewMode === 'account' && !searchOpen) {
      if (t.loai === 'mo_dau' || t.loai === 'dinh_gia_lai') {
        return { vao: 0, ra: 0 };
      }
      let impact = 0;
      if (activeGroupChildIds.has(t.tai_khoan_id)) {
        impact += tacDong(t, t.tai_khoan_id);
      }
      if (
        t.tai_khoan_den_id &&
        t.tai_khoan_den_id !== t.tai_khoan_id &&
        activeGroupChildIds.has(t.tai_khoan_den_id)
      ) {
        impact += tacDong(t, t.tai_khoan_den_id);
      }
      if (impact > 0) return { vao: impact, ra: 0 };
      if (impact < 0) return { vao: 0, ra: Math.abs(impact) };
      return { vao: 0, ra: 0 };
    }
    return txInOutGlobal(t);
  };

  // 6-Month Chart Data (Trong tháng)
  const monthChartData = useMemo(() => {
    const bars = months6.map((ym) => {
      let vao = 0;
      let ra = 0;
      for (const t of allTxs) {
        if (!isValidLedgerTx(t) || !t.ngay.startsWith(ym)) continue;
        const io = txInOutGlobal(t);
        vao += io.vao;
        ra += io.ra;
      }
      return { ym, pos: r1(vao), neg: r1(ra) };
    });
    return { bars, axis: computeDynamicAxis(bars) };
  }, [months6, allTxs, D.cn, D.me.id, who]);

  // Full-History Group Chart Data (Theo tài khoản)
  const groupChartAll = useMemo(() => {
    const bars = mainGroups.map((m) => {
      const childIds = new Set(
        allAccs.filter((a) => a.parent_id === m.id).map((a) => a.id)
      );
      let vao = 0;
      let ra = 0;
      for (const t of allTxs) {
        if (!isValidLedgerTx(t)) continue;
        if (t.loai === 'mo_dau' || t.loai === 'dinh_gia_lai') continue;
        let net = 0;
        if (childIds.has(t.tai_khoan_id)) {
          net += tacDong(t, t.tai_khoan_id);
        }
        if (
          t.tai_khoan_den_id &&
          t.tai_khoan_den_id !== t.tai_khoan_id &&
          childIds.has(t.tai_khoan_den_id)
        ) {
          net += tacDong(t, t.tai_khoan_den_id);
        }
        if (net > 0) vao += net;
        else if (net < 0) ra += Math.abs(net);
      }
      return {
        group: m,
        color: accColor(D, m),
        pos: r1(vao),
        neg: r1(ra),
        lines: splitTwoLines(m.ten),
      };
    });
    return { bars };
  }, [mainGroups, allAccs, allTxs, D, who]);

  const maxGroupWindowStart = Math.max(0, groupChartAll.bars.length - 7);
  useEffect(() => {
    setGroupWindowStart((s) => Math.min(s, maxGroupWindowStart));
  }, [maxGroupWindowStart]);

  const visibleGroupBars = useMemo(
    () =>
      groupChartAll.bars.slice(groupWindowStart, groupWindowStart + 7),
    [groupChartAll.bars, groupWindowStart]
  );

  const groupAxis = useMemo(
    () => computeDynamicAxis(visibleGroupBars),
    [visibleGroupBars]
  );

  const selectedGroupBar = useMemo(
    () => groupChartAll.bars.find((b) => b.group.id === selectedGroupId),
    [groupChartAll.bars, selectedGroupId]
  );

  const shiftGroupWindow = (dir: -1 | 1) => {
    setGroupWindowStart((cur) => {
      const next = cur + dir * 3;
      if (next < 0) return 0;
      if (next > maxGroupWindowStart) return maxGroupWindowStart;
      return next;
    });
  };

  // Filtered transaction rows
  const rows = useMemo(() => {
    const kw = searchOpen ? search.trim().toLowerCase() : '';
    const activeDm = searchOpen ? fltDm : '';
    const activeLoai = searchOpen ? fltLoai : '';

    return allTxs
      .filter((t) => {
        if (!isValidLedgerTx(t)) return false;
        if (!isAllMonths && !t.ngay.startsWith(month)) return false;
        if (effectiveAccId) {
          if (
            t.tai_khoan_id !== effectiveAccId &&
            t.tai_khoan_den_id !== effectiveAccId
          ) {
            return false;
          }
        } else if (viewMode === 'account' && !searchOpen) {
          if (
            !activeGroupChildIds.has(t.tai_khoan_id) &&
            !activeGroupChildIds.has(t.tai_khoan_den_id)
          ) {
            return false;
          }
        }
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
    allTxs,
    viewMode,
    searchOpen,
    month,
    isAllMonths,
    who,
    effectiveAccId,
    activeGroupChildIds,
    fltDm,
    fltLoai,
    search,
  ]);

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
      if (f.vao > 0) g.vao = r1(g.vao + f.vao);
      if (f.ra > 0) g.ra = r1(g.ra + f.ra);
    });
    return [...map.values()];
  }, [rows, filteredAcc, viewMode, searchOpen, activeGroupChildIds]);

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

  const showMonthRunningBalances = viewMode === 'month' && !filteredAcc;
  const showRowRunningBalance = !!filteredAcc || showMonthRunningBalances;

  const ledgerForFilter = useMemo(
    () => (showRowRunningBalance ? computeLedger(D, q) : null),
    [D, q, showRowRunningBalance]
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

  // Running balance for each visible row's source account (t.tai_khoan_id) in Sổ → Tháng
  const monthRowBalances = useMemo(() => {
    const map = new Map<string, number>();
    if (!showMonthRunningBalances) return map;
    const byAccUser = new Map<string, Transaction[]>();
    for (const g of visibleGroups) {
      for (const t of g.items) {
        if (!t.tai_khoan_id) continue;
        const key = `${t.tai_khoan_id}|${t.nguoi_id}`;
        const list = byAccUser.get(key);
        if (list) list.push(t);
        else byAccUser.set(key, [t]);
      }
    }
    byAccUser.forEach((txs, key) => {
      const sep = key.indexOf('|');
      const accId = key.slice(0, sep);
      const uid = key.slice(sep + 1);
      const acc = accById(D, accId);
      if (!acc) return;
      const fallbackNat =
        uid === D.me.id
          ? ledgerForFilter?.liveBalanceByAcc[acc.id]?.co
            ? ledgerForFilter.liveBalanceByAcc[acc.id].nat
            : null
          : bcData?.tai_khoan.find(
              (x) => x.id === acc.id && x.nguoi_id === uid
            )?.nat ?? null;
      const userMap = accountRunningBalances(D, q, acc, uid, fallbackNat);
      for (const t of txs) {
        const val = userMap.get(t.id);
        if (val !== undefined) map.set(t.id, val);
      }
    });
    return map;
  }, [D, q, showMonthRunningBalances, visibleGroups, ledgerForFilter, bcData]);

  const [yNum, mNum] = month.split('-').map(Number);
  const hasSearchFilter =
    searchOpen && !!(fltAcc || fltDm || fltLoai || search.trim());
  const isSelectedMonthVisible = months6.includes(month);
  const isSelectedGroupVisible = visibleGroupBars.some(
    (b) => b.group.id === selectedGroupId
  );

  const renderTxDisplay = (t: Transaction) => {
    const acc = accById(D, t.tai_khoan_id);
    const den = accById(D, t.tai_khoan_den_id);
    const cn = t.chuyen_id ? D.cn.find((c) => c.id === t.chuyen_id) : undefined;
    const accLabel = accName(D, acc);
    const userTag = uname(D, t.nguoi_id);
    const isUnresolvedSync =
      cn?.trang_thai === 'cho_xac_nhan' ||
      (cn?.trang_thai === 'cho_doi_chieu' &&
        !(cn.ly_do || '').startsWith('info_'));

    let title = '';
    let subtitleParts: string[] = [];
    let dotColor = accColor(D, acc);
    let amountStr = fmt(t.so_tien_nguyen_te);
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
      const outAmtStr = fmt(t.so_tien_nguyen_te);
      const inAmtStr = fmt(t.so_tien_den ?? t.so_tien_nguyen_te);
      if (effectiveAccId && t.tai_khoan_id === effectiveAccId) {
        amountStr = '−' + outAmtStr;
        amountClass = 'text-[#E53935] dark:text-[#FF6B6B]';
      } else if (effectiveAccId && t.tai_khoan_den_id === effectiveAccId) {
        amountStr = '+' + inAmtStr;
        amountClass = 'text-[#2563EB] dark:text-[#60A5FA]';
      } else if (!effectiveAccId && viewMode === 'account' && !searchOpen) {
        const outInGroup = activeGroupChildIds.has(t.tai_khoan_id);
        const inInGroup =
          !!t.tai_khoan_den_id && activeGroupChildIds.has(t.tai_khoan_den_id);
        if (outInGroup && !inInGroup) {
          amountStr = '−' + outAmtStr;
          amountClass = 'text-[#E53935] dark:text-[#FF6B6B]';
        } else if (!outInGroup && inInGroup) {
          amountStr = '+' + inAmtStr;
          amountClass = 'text-[#2563EB] dark:text-[#60A5FA]';
        } else {
          transferOutStr = '−' + outAmtStr;
          transferInStr = '+' + inAmtStr;
        }
      } else if (viewMode === 'month' && !effectiveAccId) {
        amountStr = '−' + outAmtStr;
        amountClass = 'text-[#E53935] dark:text-[#FF6B6B]';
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
        fmt(Math.abs(t.so_tien_nguyen_te));
    } else if (t.loai === 'dinh_gia_lai') {
      title = 'Định giá lại';
      subtitleParts = [accLabel, userTag, t.ghi_chu];
      amountStr =
        (t.so_tien_kvnd < 0 ? '−' : '+') + fmt(Math.abs(t.so_tien_kvnd));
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

  const monthAxis = useMemo(
    () => scaleDynamicAxis(monthChartData.axis, monthZoom.yZoom),
    [monthChartData.axis, monthZoom.yZoom]
  );
  const monthAxisMaxAbs = Math.max(monthAxis.posMax, monthAxis.negMax);
  const monthShowPosHalf = monthAxis.posRatio >= 0.38;
  const monthShowNegHalf = monthAxis.negRatio >= 0.38;
  const monthPosTopTight =
    monthAxis.posRatio > 0 && monthAxis.posRatio < 0.18;
  const monthNegBotTight =
    monthAxis.negRatio > 0 && monthAxis.negRatio < 0.18;

  const scaledGroupAxis = useMemo(
    () => scaleDynamicAxis(groupAxis, groupZoom.yZoom),
    [groupAxis, groupZoom.yZoom]
  );
  const groupAxisMaxAbs = Math.max(scaledGroupAxis.posMax, scaledGroupAxis.negMax);
  const groupShowPosHalf = scaledGroupAxis.posRatio >= 0.38;
  const groupShowNegHalf = scaledGroupAxis.negRatio >= 0.38;
  const groupPosTopTight =
    scaledGroupAxis.posRatio > 0 && scaledGroupAxis.posRatio < 0.18;
  const groupNegBotTight =
    scaledGroupAxis.negRatio > 0 && scaledGroupAxis.negRatio < 0.18;

  return (
    <div className="flex flex-col h-full">
      {/* Compact Header: [Tháng | Tài khoản] + [Search] + [Tôi | Cả nhà] */}
      <div className="bg-white dark:bg-[#182026] border-b border-slate-200 dark:border-slate-800 px-3 sm:px-4 py-2 space-y-2">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-1.5 sm:gap-2">
          <div className="flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-slate-900 shrink-0">
            <button
              type="button"
              onClick={() => {
                setViewMode('month');
                setSearchOpen(false);
              }}
              className={`px-3 h-8 rounded-lg text-[13px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                viewMode === 'month' && !searchOpen
                  ? 'bg-white dark:bg-[#182026] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Tháng
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode('account');
                setSearchOpen(false);
              }}
              className={`px-3 h-8 rounded-lg text-[13px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                viewMode === 'account' && !searchOpen
                  ? 'bg-white dark:bg-[#182026] text-teal-700 dark:text-teal-300 shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Tài khoản
            </button>
          </div>

          {/* Center Search Icon Button */}
          <button
            type="button"
            onClick={() => (searchOpen ? closeSearch() : openSearch())}
            aria-label={searchOpen ? 'Đóng tìm kiếm' : 'Tìm kiếm lịch sử'}
            className={`w-8 h-8 rounded-xl flex items-center justify-center border transition-colors shrink-0 cursor-pointer ${
              searchOpen
                ? 'bg-[#EF5350] text-white border-[#EF5350] shadow-xs'
                : 'bg-slate-100 dark:bg-slate-900 border-transparent text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            {searchOpen ? (
              <X className="w-4 h-4" />
            ) : (
              <Search className="w-4 h-4" />
            )}
          </button>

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

        {/* Slide-down Full-History Search Bar */}
        {searchOpen && (
          <div className="max-w-5xl mx-auto space-y-1.5 pt-0.5">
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
                {searchAllMonths ? 'Mọi tháng' : `T${mNum}/${yNum}`}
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

      {/* Pinned Chart Area (only when search bar is closed) */}
      {!searchOpen && (
        <div className="bg-white dark:bg-[#182026] border-b border-slate-200 dark:border-slate-800 px-3 sm:px-4 pt-2 pb-2">
          <div className="max-w-5xl mx-auto space-y-2">
            {viewMode === 'month' ? (
              /* Pinned 6-Month Diverging Column Chart (Trong tháng) */
              <div
                ref={monthZoom.setPlotRef}
                className="select-none touch-pan-x touch-pan-y"
                onDoubleClick={monthZoom.resetZoom}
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
                  if (
                    !start ||
                    e.changedTouches.length !== 1 ||
                    monthZoom.recentlyPinched()
                  )
                    return;
                  const t = e.changedTouches[0];
                  const dx = t.clientX - start.x;
                  const dy = t.clientY - start.y;
                  const dt = Date.now() - start.time;
                  if (
                    dt <= 600 &&
                    Math.abs(dx) >= 40 &&
                    Math.abs(dx) > Math.abs(dy) * 1.4
                  ) {
                    shiftMonthWindow3(dx > 0 ? -1 : 1);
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
                  shiftMonthWindow3(delta > 0 ? 1 : -1);
                }}
              >
                {/* Chart Title matching Biểu đồ → Thu chi */}
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mb-1 px-0.5">
                  <h2 className="text-[15px] sm:text-[16px] font-bold text-slate-900 dark:text-white shrink-0">
                    Vào-Ra
                  </h2>
                </div>

                <div className="flex items-center gap-0.5 sm:gap-1">
                  <button
                    type="button"
                    disabled={!canShiftMonthPast}
                    onClick={() => shiftMonthWindow3(-1)}
                    aria-label="Lùi 3 tháng"
                    className={`w-5 sm:w-6 h-14 rounded-lg flex items-center justify-center shrink-0 transition-opacity ${
                      canShiftMonthPast
                        ? 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer'
                        : 'text-slate-300 dark:text-slate-700 opacity-35 cursor-default'
                    }`}
                  >
                    <ChevronLeft className="w-4 h-4 sm:w-5 sm:h-5" />
                  </button>

                  {/* Y-Axis + 6 Clickable Month Columns */}
                  <div className="flex-1 min-w-0 flex items-start">
                    <div className="relative w-12 sm:w-14 shrink-0 mr-1.5 mt-5 h-[85px] sm:h-[94px] font-num text-[11px] sm:text-[12px] text-slate-400 leading-none pointer-events-none select-none">
                      {monthAxis.posRatio > 0 && (
                        <span
                          className={`absolute right-0 whitespace-nowrap ${
                            monthPosTopTight ? 'bottom-full mb-0.5' : 'top-0'
                          }`}
                        >
                          +{formatAxisTick(monthAxis.posMax, monthAxisMaxAbs)}
                        </span>
                      )}
                      {monthShowPosHalf && (
                        <span
                          className="absolute right-0 -translate-y-1/2 whitespace-nowrap"
                          style={{
                            top: `${(monthAxis.posRatio / 2) * 100}%`,
                          }}
                        >
                          +{formatAxisTick(monthAxis.posHalfTick, monthAxisMaxAbs)}
                        </span>
                      )}
                      <span
                        className={`absolute right-0 font-semibold text-slate-500 whitespace-nowrap ${
                          monthAxis.posRatio === 0
                            ? 'top-0'
                            : monthAxis.negRatio === 0
                            ? 'bottom-0'
                            : '-translate-y-1/2'
                        }`}
                        style={
                          monthAxis.posRatio > 0 && monthAxis.negRatio > 0
                            ? { top: `${monthAxis.posRatio * 100}%` }
                            : undefined
                        }
                      >
                        0
                      </span>
                      {monthShowNegHalf && (
                        <span
                          className="absolute right-0 -translate-y-1/2 whitespace-nowrap"
                          style={{
                            top: `${
                              (monthAxis.posRatio + monthAxis.negRatio / 2) *
                              100
                            }%`,
                          }}
                        >
                          −{formatAxisTick(monthAxis.negHalfTick, monthAxisMaxAbs)}
                        </span>
                      )}
                      {monthAxis.negRatio > 0 && (
                        <span
                          className={`absolute right-0 whitespace-nowrap ${
                            monthNegBotTight ? 'top-full mt-0.5' : 'bottom-0'
                          }`}
                        >
                          −{formatAxisTick(monthAxis.negMax, monthAxisMaxAbs)}
                        </span>
                      )}
                    </div>

                    <div className="flex-1 min-w-0 relative">
                      {/* Horizontal Grid Lines (dynamic 0-axis alignment) */}
                      <div className="absolute inset-x-0 top-5 h-[85px] sm:h-[94px] pointer-events-none">
                        <div className="absolute inset-x-0 top-0 border-t border-slate-100 dark:border-slate-800/80" />
                        {monthShowPosHalf && (
                          <div
                            className="absolute inset-x-0 border-t border-dashed border-slate-100 dark:border-slate-800/80"
                            style={{
                              top: `${(monthAxis.posRatio / 2) * 100}%`,
                            }}
                          />
                        )}
                        <div
                          className={`absolute inset-x-0 border-t border-slate-300 dark:border-slate-600 ${
                            monthAxis.posRatio === 0
                              ? 'top-0'
                              : monthAxis.negRatio === 0
                              ? 'bottom-0'
                              : ''
                          }`}
                          style={
                            monthAxis.posRatio > 0 && monthAxis.negRatio > 0
                              ? { top: `${monthAxis.posRatio * 100}%` }
                              : undefined
                          }
                        />
                        {monthShowNegHalf && (
                          <div
                            className="absolute inset-x-0 border-t border-dashed border-slate-100 dark:border-slate-800/80"
                            style={{
                              top: `${
                                (monthAxis.posRatio + monthAxis.negRatio / 2) *
                                100
                              }%`,
                            }}
                          />
                        )}
                        <div className="absolute inset-x-0 bottom-0 border-t border-slate-100 dark:border-slate-800/80" />
                      </div>

                      {/* 6 Clickable Month Columns */}
                      <div className="relative grid grid-cols-6 gap-0.5 sm:gap-1.5">
                        {monthChartData.bars.map((b, idx) => {
                          const isSel = b.ym === month;
                          const posRawPct =
                            monthAxis.posMax > 0
                              ? (b.pos / monthAxis.posMax) * 100
                              : 0;
                          const negRawPct =
                            monthAxis.negMax > 0
                              ? (b.neg / monthAxis.negMax) * 100
                              : 0;
                          const posClipped = posRawPct > 100.1;
                          const negClipped = negRawPct > 100.1;
                          const posH = Math.min(100, posRawPct);
                          const negH = Math.min(100, negRawPct);
                          const posBarH = b.pos > 0 ? Math.max(3, posH) : 0;
                          const negBarH = b.neg > 0 ? Math.max(3, negH) : 0;
                          const [by, bm] = b.ym.split('-');
                          const lblAlign =
                            idx === 0
                              ? 'left-0.5'
                              : idx === monthChartData.bars.length - 1
                              ? 'right-0.5'
                              : 'left-1/2 -translate-x-1/2';

                          return (
                            <button
                              key={b.ym}
                              type="button"
                              onClick={() => onMonthChange(b.ym)}
                              aria-label={`Xem tháng ${bm}/${by}`}
                              className={`group flex flex-col items-center rounded-xl transition-colors cursor-pointer pt-5 pb-1 ${
                                isSel
                                  ? 'bg-amber-100/80 dark:bg-amber-900/40'
                                  : 'hover:bg-slate-50/90 dark:hover:bg-slate-800/40'
                              }`}
                            >
                              <div className="w-full h-[85px] sm:h-[94px] mb-5 flex flex-col items-center">
                                <div
                                  className="relative w-full flex items-end justify-center px-2 sm:px-3.5"
                                  style={{
                                    height: `${monthAxis.posRatio * 100}%`,
                                  }}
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
                                    className={`w-full max-w-[24px] ${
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
                                  className="relative w-full flex items-start justify-center px-2 sm:px-3.5"
                                  style={{
                                    height: `${monthAxis.negRatio * 100}%`,
                                  }}
                                >
                                  <div
                                    className={`w-full max-w-[24px] ${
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
                    disabled={!canShiftMonthFuture}
                    onClick={() => shiftMonthWindow3(1)}
                    aria-label="Tiến 3 tháng"
                    className={`w-5 sm:w-6 h-14 rounded-lg flex items-center justify-center shrink-0 transition-opacity ${
                      canShiftMonthFuture
                        ? 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer'
                        : 'text-slate-300 dark:text-slate-700 opacity-35 cursor-default'
                    }`}
                  >
                    <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5" />
                  </button>
                </div>

                <div className="mt-1 flex items-center justify-between gap-2 text-[12px] sm:text-[13px] text-slate-600 dark:text-slate-300">
                  <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 min-w-0">
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                      <span className="w-2.5 h-2.5 rounded-xs bg-[#10B981]" />
                      Vào
                    </span>
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                      <span className="w-2.5 h-2.5 rounded-xs bg-[#EF5350]" />
                      Ra
                    </span>
                    {!isSelectedMonthVisible && (
                      <button
                        type="button"
                        onClick={() => setWindowEnd(month)}
                        className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[12px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                      >
                        Về T{mNum}/{yNum}
                      </button>
                    )}
                  </div>

                  <div
                    className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 shrink-0"
                    title="Thu phóng chiều cao cột (hoặc chụm 2 ngón / Ctrl + lăn chuột)"
                  >
                    <button
                      type="button"
                      onClick={() => monthZoom.stepZoom(1 / 1.35)}
                      aria-label="Thu thấp cột"
                      className="w-6 h-5 rounded flex items-center justify-center text-slate-500 hover:bg-white dark:hover:bg-slate-700 cursor-pointer"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={monthZoom.resetZoom}
                      disabled={!monthZoom.isZoomed}
                      aria-label="Đặt lại tỉ lệ trục Y"
                      className={`min-w-[34px] h-5 px-1 rounded font-num text-[11px] font-semibold leading-none transition-colors ${
                        monthZoom.isZoomed
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white cursor-pointer'
                          : 'text-slate-400 cursor-default'
                      }`}
                    >
                      {monthZoom.yZoom.toFixed(1).replace(/\.0$/, '')}×
                    </button>
                    <button
                      type="button"
                      onClick={() => monthZoom.stepZoom(1.35)}
                      aria-label="Phóng cao cột"
                      className="w-6 h-5 rounded flex items-center justify-center text-slate-500 hover:bg-white dark:hover:bg-slate-700 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              /* Pinned 7-Group Full-History Chart (Theo tài khoản) + Sub-account tabs */
              <div className="space-y-2">
                <div
                  ref={groupZoom.setPlotRef}
                  className="select-none touch-pan-x touch-pan-y"
                  onDoubleClick={groupZoom.resetZoom}
                  onTouchStart={(e) => {
                    if (groupChartAll.bars.length <= 7 || e.touches.length !== 1) {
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
                    if (
                      groupChartAll.bars.length <= 7 ||
                      !start ||
                      e.changedTouches.length !== 1 ||
                      groupZoom.recentlyPinched()
                    )
                      return;
                    const t = e.changedTouches[0];
                    const dx = t.clientX - start.x;
                    const dy = t.clientY - start.y;
                    const dt = Date.now() - start.time;
                    if (
                      dt <= 600 &&
                      Math.abs(dx) >= 40 &&
                      Math.abs(dx) > Math.abs(dy) * 1.4
                    ) {
                      shiftGroupWindow(dx > 0 ? -1 : 1);
                    }
                  }}
                  onWheel={(e) => {
                    if (e.ctrlKey || e.metaKey) return;
                    if (groupChartAll.bars.length <= 7) return;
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
                    shiftGroupWindow(delta > 0 ? 1 : -1);
                  }}
                >
                  {/* Chart Title matching Biểu đồ → Thu chi */}
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mb-1 px-0.5">
                    <h2 className="text-[15px] sm:text-[16px] font-bold text-slate-900 dark:text-white shrink-0">
                      Vào-Ra
                    </h2>
                  </div>

                  <div className="flex items-center gap-0.5 sm:gap-1">
                    {groupChartAll.bars.length > 7 && (
                      <button
                        type="button"
                        disabled={groupWindowStart <= 0}
                        onClick={() => shiftGroupWindow(-1)}
                        aria-label="Nhóm trước"
                        className={`w-5 sm:w-6 h-14 rounded-lg flex items-center justify-center shrink-0 transition-opacity ${
                          groupWindowStart > 0
                            ? 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer'
                            : 'text-slate-300 dark:text-slate-700 opacity-35 cursor-default'
                        }`}
                      >
                        <ChevronLeft className="w-4 h-4 sm:w-5 sm:h-5" />
                      </button>
                    )}

                    {/* Y-Axis + 7 Clickable Account Group Columns */}
                    <div className="flex-1 min-w-0 flex items-start">
                      <div className="relative w-[54px] sm:w-16 shrink-0 mr-1.5 mt-5 h-[85px] sm:h-[94px] font-num text-[11px] sm:text-[12px] text-slate-400 leading-none pointer-events-none select-none">
                        {scaledGroupAxis.posRatio > 0 && (
                          <span
                            className={`absolute right-0 whitespace-nowrap ${
                              groupPosTopTight ? 'bottom-full mb-0.5' : 'top-0'
                            }`}
                          >
                            +{formatAxisTick(scaledGroupAxis.posMax, groupAxisMaxAbs)}
                          </span>
                        )}
                        {groupShowPosHalf && (
                          <span
                            className="absolute right-0 -translate-y-1/2 whitespace-nowrap"
                            style={{
                              top: `${(scaledGroupAxis.posRatio / 2) * 100}%`,
                            }}
                          >
                            +{formatAxisTick(scaledGroupAxis.posHalfTick, groupAxisMaxAbs)}
                          </span>
                        )}
                        <span
                          className={`absolute right-0 font-semibold text-slate-500 whitespace-nowrap ${
                            scaledGroupAxis.posRatio === 0
                              ? 'top-0'
                              : scaledGroupAxis.negRatio === 0
                              ? 'bottom-0'
                              : '-translate-y-1/2'
                          }`}
                          style={
                            scaledGroupAxis.posRatio > 0 && scaledGroupAxis.negRatio > 0
                              ? { top: `${scaledGroupAxis.posRatio * 100}%` }
                              : undefined
                          }
                        >
                          0
                        </span>
                        {groupShowNegHalf && (
                          <span
                            className="absolute right-0 -translate-y-1/2 whitespace-nowrap"
                            style={{
                              top: `${
                                (scaledGroupAxis.posRatio + scaledGroupAxis.negRatio / 2) *
                                100
                              }%`,
                            }}
                          >
                            −{formatAxisTick(scaledGroupAxis.negHalfTick, groupAxisMaxAbs)}
                          </span>
                        )}
                        {scaledGroupAxis.negRatio > 0 && (
                          <span
                            className={`absolute right-0 whitespace-nowrap ${
                              groupNegBotTight ? 'top-full mt-0.5' : 'bottom-0'
                            }`}
                          >
                            −{formatAxisTick(scaledGroupAxis.negMax, groupAxisMaxAbs)}
                          </span>
                        )}
                      </div>

                      <div className="flex-1 min-w-0 relative">
                        {/* Horizontal Grid Lines (dynamic 0-axis alignment) */}
                        <div className="absolute inset-x-0 top-5 h-[85px] sm:h-[94px] pointer-events-none">
                          <div className="absolute inset-x-0 top-0 border-t border-slate-100 dark:border-slate-800/80" />
                          {groupShowPosHalf && (
                            <div
                              className="absolute inset-x-0 border-t border-dashed border-slate-100 dark:border-slate-800/80"
                              style={{
                                top: `${(scaledGroupAxis.posRatio / 2) * 100}%`,
                              }}
                            />
                          )}
                          <div
                            className={`absolute inset-x-0 border-t border-slate-300 dark:border-slate-600 ${
                              scaledGroupAxis.posRatio === 0
                                ? 'top-0'
                                : scaledGroupAxis.negRatio === 0
                                ? 'bottom-0'
                                : ''
                            }`}
                            style={
                              scaledGroupAxis.posRatio > 0 && scaledGroupAxis.negRatio > 0
                                ? { top: `${scaledGroupAxis.posRatio * 100}%` }
                                : undefined
                            }
                          />
                          {groupShowNegHalf && (
                            <div
                              className="absolute inset-x-0 border-t border-dashed border-slate-100 dark:border-slate-800/80"
                              style={{
                                top: `${
                                  (scaledGroupAxis.posRatio +
                                    scaledGroupAxis.negRatio / 2) *
                                  100
                                }%`,
                              }}
                            />
                          )}
                          <div className="absolute inset-x-0 bottom-0 border-t border-slate-100 dark:border-slate-800/80" />
                        </div>

                        {/* 7 Clickable Account Group Columns */}
                        <div
                          className="relative grid gap-0.5 sm:gap-1"
                          style={{
                            gridTemplateColumns: `repeat(${Math.max(
                              visibleGroupBars.length,
                              1
                            )}, minmax(0, 1fr))`,
                          }}
                        >
                          {visibleGroupBars.map((b, idx) => {
                            const isSel = b.group.id === selectedGroupId;
                            const posRawPct =
                              scaledGroupAxis.posMax > 0
                                ? (b.pos / scaledGroupAxis.posMax) * 100
                                : 0;
                            const negRawPct =
                              scaledGroupAxis.negMax > 0
                                ? (b.neg / scaledGroupAxis.negMax) * 100
                                : 0;
                            const posClipped = posRawPct > 100.1;
                            const negClipped = negRawPct > 100.1;
                            const posH = Math.min(100, posRawPct);
                            const negH = Math.min(100, negRawPct);
                            const posBarH = b.pos > 0 ? Math.max(3, posH) : 0;
                            const negBarH = b.neg > 0 ? Math.max(3, negH) : 0;
                            const [line1, line2] = b.lines;
                            const lblAlign =
                              idx === 0
                                ? 'left-0.5'
                                : idx === visibleGroupBars.length - 1
                                ? 'right-0.5'
                                : 'left-1/2 -translate-x-1/2';

                            return (
                              <button
                                key={b.group.id}
                                type="button"
                                onClick={() => handleSelectGroup(b.group.id)}
                                aria-label={`Xem nhóm ${b.group.ten}`}
                                className={`group flex flex-col items-center rounded-xl transition-colors cursor-pointer pt-5 pb-1 ${
                                  isSel
                                    ? 'bg-amber-100/80 dark:bg-amber-900/40'
                                    : 'hover:bg-slate-50/90 dark:hover:bg-slate-800/40'
                                }`}
                              >
                                <div className="w-full h-[85px] sm:h-[94px] mb-5 flex flex-col items-center">
                                  <div
                                    className="relative w-full flex items-end justify-center px-1 sm:px-3"
                                    style={{
                                      height: `${scaledGroupAxis.posRatio * 100}%`,
                                    }}
                                  >
                                    {isSel && (
                                      <span
                                        style={{ bottom: `${posBarH}%` }}
                                        className={`pointer-events-none absolute z-20 ${lblAlign} mb-1 px-1 py-0.5 rounded bg-amber-50/95 dark:bg-amber-950/90 font-num text-[11px] sm:text-[12px] font-bold leading-none whitespace-nowrap shadow-2xs ${
                                          b.pos > 0
                                            ? 'text-[#2563EB] dark:text-[#60A5FA]'
                                            : 'text-slate-400'
                                        }`}
                                      >
                                        {b.pos > 0 ? `+${fmtInt(b.pos)}` : '0'}
                                      </span>
                                    )}
                                    <div
                                      className={`w-full max-w-[22px] ${
                                        posClipped
                                          ? 'rounded-none border-t-2 border-white/80 dark:border-slate-900/80'
                                          : 'rounded-t-sm'
                                      } bg-[#2563EB] transition-all duration-100`}
                                      style={{
                                        height: `${posBarH}%`,
                                        minHeight: b.pos > 0 ? '2px' : undefined,
                                      }}
                                    />
                                  </div>
                                  <div
                                    className="relative w-full flex items-start justify-center px-1 sm:px-3"
                                    style={{
                                      height: `${scaledGroupAxis.negRatio * 100}%`,
                                    }}
                                  >
                                    <div
                                      className={`w-full max-w-[22px] ${
                                        negClipped
                                          ? 'rounded-none border-b-2 border-white/80 dark:border-slate-900/80'
                                          : 'rounded-b-sm'
                                      } bg-[#F97316] transition-all duration-100`}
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
                                            ? 'text-[#EA580C] dark:text-[#FB923C]'
                                            : 'text-slate-400'
                                        }`}
                                      >
                                        {b.neg > 0 ? `−${fmtInt(b.neg)}` : '0'}
                                      </span>
                                    )}
                                  </div>
                                </div>

                                <div className="mt-0.5 flex flex-col items-center leading-[1.1] w-full px-0.5">
                                  <span
                                    className={`text-[11px] sm:text-[12px] truncate max-w-full ${
                                      isSel
                                        ? 'font-bold text-slate-900 dark:text-white'
                                        : 'font-semibold text-slate-600 dark:text-slate-300'
                                    }`}
                                  >
                                    {line1}
                                  </span>
                                  <span
                                    className={`text-[10.5px] sm:text-[11.5px] truncate max-w-full min-h-[12px] ${
                                      isSel
                                        ? 'font-semibold text-slate-700 dark:text-slate-200'
                                        : 'text-slate-400'
                                    }`}
                                  >
                                    {line2}
                                  </span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {groupChartAll.bars.length > 7 && (
                      <button
                        type="button"
                        disabled={groupWindowStart >= maxGroupWindowStart}
                        onClick={() => shiftGroupWindow(1)}
                        aria-label="Nhóm sau"
                        className={`w-5 sm:w-6 h-14 rounded-lg flex items-center justify-center shrink-0 transition-opacity ${
                          groupWindowStart < maxGroupWindowStart
                            ? 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer'
                            : 'text-slate-300 dark:text-slate-700 opacity-35 cursor-default'
                        }`}
                      >
                        <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5" />
                      </button>
                    )}
                  </div>

                  <div className="mt-1 flex items-center justify-between gap-2 text-[12px] sm:text-[13px] text-slate-600 dark:text-slate-300">
                    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 min-w-0">
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                        <span className="w-2.5 h-2.5 rounded-xs bg-[#2563EB]" />
                        Vào
                      </span>
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                        <span className="w-2.5 h-2.5 rounded-xs bg-[#F97316]" />
                        Ra
                      </span>
                      {!isSelectedGroupVisible && selectedGroupBar && (
                        <button
                          type="button"
                          onClick={() => {
                            const idx = groupChartAll.bars.findIndex(
                              (b) => b.group.id === selectedGroupId
                            );
                            if (idx >= 0) {
                              setGroupWindowStart(
                                Math.min(idx, maxGroupWindowStart)
                              );
                            }
                          }}
                          className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[12px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                        >
                          Về {selectedGroupBar.group.ten}
                        </button>
                      )}
                    </div>

                    <div
                      className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 shrink-0"
                      title="Thu phóng chiều cao cột (hoặc chụm 2 ngón / Ctrl + lăn chuột)"
                    >
                      <button
                        type="button"
                        onClick={() => groupZoom.stepZoom(1 / 1.35)}
                        aria-label="Thu thấp cột"
                        className="w-6 h-5 rounded flex items-center justify-center text-slate-500 hover:bg-white dark:hover:bg-slate-700 cursor-pointer"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={groupZoom.resetZoom}
                        disabled={!groupZoom.isZoomed}
                        aria-label="Đặt lại tỉ lệ trục Y"
                        className={`min-w-[34px] h-5 px-1 rounded font-num text-[11px] font-semibold leading-none transition-colors ${
                          groupZoom.isZoomed
                            ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white cursor-pointer'
                            : 'text-slate-400 cursor-default'
                        }`}
                      >
                        {groupZoom.yZoom.toFixed(1).replace(/\.0$/, '')}×
                      </button>
                      <button
                        type="button"
                        onClick={() => groupZoom.stepZoom(1.35)}
                        aria-label="Phóng cao cột"
                        className="w-6 h-5 rounded flex items-center justify-center text-slate-500 hover:bg-white dark:hover:bg-slate-700 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Horizontal Scrollable Sub-Account Tabs ("Tất cả" first & default) */}
                {activeGroupKids.length > 0 && (
                  <div className="pt-1 border-t border-slate-100 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    <button
                      type="button"
                      onClick={() => handleSelectAcc('')}
                      className={`h-8 px-3 rounded-xl text-[13px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer border ${
                        selectedAccId === ''
                          ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white shadow-2xs'
                          : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      Tất cả
                    </button>
                    {activeGroupKids.map((a) => {
                      const active = a.id === selectedAccId;
                      return (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => handleSelectAcc(a.id)}
                          className={`h-8 px-3 rounded-xl text-[13px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer border ${
                            active
                              ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white shadow-2xs'
                              : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {a.ten}
                          {a.trang_thai !== 'mo' ? ' (đóng)' : ''}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Scrollable Body (NO horizontal touch swipe here) */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden p-2 sm:p-4 pb-24 lg:pb-8">
        <div className="max-w-5xl mx-auto space-y-1.5">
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
                  : viewMode === 'account' && !searchOpen
                  ? selectedAccId
                    ? 'Chưa có giao dịch nào cho tài khoản này.'
                    : 'Chưa có giao dịch nào trong nhóm tài khoản này.'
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
                      </span>
                    )}
                    {group.ra > 0 && (
                      <span className="text-[#E53935] dark:text-[#FF6B6B] font-semibold">
                        −{fmt(group.ra)}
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
                      : showMonthRunningBalances
                      ? monthRowBalances.get(t.id)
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
                            <div className="text-[13px] text-slate-500 dark:text-slate-400 truncate leading-tight mt-0.5">
                              {d.subtitle}
                            </div>
                          )}
                        </div>
                        <div className="text-right shrink-0 leading-tight">
                          {d.transferOutStr ? (
                            <div className="font-num leading-tight">
                              <div className="text-[14.5px] font-bold text-[#E53935] dark:text-[#FF6B6B]">
                                {d.transferOutStr}
                              </div>
                              <div className="text-[13px] font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                                {d.transferInStr}
                              </div>
                            </div>
                          ) : (
                            <>
                              <div
                                className={`font-num text-[15px] font-bold ${d.amountClass}`}
                              >
                                {d.amountStr}
                              </div>
                              {showRowRunningBalance && (
                                <div
                                  className={`font-num text-[13px] font-medium ${
                                    afterBal === undefined
                                      ? 'text-slate-400'
                                      : afterBal < 0
                                      ? 'text-[#E53935] dark:text-[#FF6B6B]'
                                      : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  {afterBal !== undefined
                                    ? `Sau: ${afterBal < 0 ? '−' : ''}${fmt(Math.abs(afterBal))}`
                                    : 'Chưa chốt đầu'}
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
