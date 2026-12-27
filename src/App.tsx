import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Plus,
  Settings,
  Wallet,
  WifiOff,
} from 'lucide-react';
import {
  AppTab,
  BcNetBatchResponse,
  BcNetData,
  BootData,
  DraftPreset,
  QueueItem,
  ToastMessage,
  Transaction,
} from './types';
import { fmt, nid, today } from './lib/format';
import {
  ApiError,
  LS,
  applyPatch,
  callApi,
  createDemoBootData,
  demoExecute,
  getApiUrl,
} from './lib/api';
import { catLabel, getPendingCnForUser, uname } from './lib/ledger';
import { AuthScreen } from './components/AuthScreen';
import { TransactionsTab } from './components/TransactionsTab';
import { StatsTab } from './components/StatsTab';
import { AccountsTab } from './components/AccountsTab';
import { SettingsTab, ThemeMode } from './components/SettingsTab';
import { TransactionModal } from './components/TransactionModal';

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { err: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { err: null };
  }
  static getDerivedStateFromError(err: Error) {
    return { err };
  }
  render() {
    if (this.state.err) {
      return (
        <div className="min-h-dvh flex items-center justify-center p-6 bg-[#F7F8FA] dark:bg-[#0F1419] text-slate-900 dark:text-slate-100">
          <div className="max-w-sm w-full bg-white dark:bg-[#182026] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3 text-center">
            <h2 className="text-base font-bold">Đã xảy ra lỗi hiển thị</h2>
            <p className="text-xs text-slate-500 break-words">
              {this.state.err.message}
            </p>
            <button
              type="button"
              onClick={() => {
                LS.del('ctgd_boot');
                LS.del('ctgd_demo_data');
                window.location.reload();
              }}
              className="w-full h-10 rounded-xl bg-[#EF5350] text-white text-sm font-semibold cursor-pointer"
            >
              Xóa bộ nhớ đệm & tải lại
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppInner />
    </ErrorBoundary>
  );
}

function AppInner() {
  const [secretKey, setSecretKey] = useState<string | null>(() => {
    const m = window.location.hash.match(/[#&]k=([A-Za-z0-9]{20,100})/);
    if (m) {
      const prevKey = LS.raw('ctgd_key');
      if (prevKey !== m[1]) {
        LS.del('ctgd_boot');
        LS.del('ctgd_q');
      }
      LS.del('ctgd_demo');
      LS.setRaw('ctgd_key', m[1]);
      return m[1];
    }
    return LS.raw('ctgd_key');
  });
  const [isDemo, setIsDemo] = useState<boolean>(() =>
    window.location.hash.match(/[#&]k=([A-Za-z0-9]{20,100})/)
      ? false
      : LS.get('ctgd_demo', false)
  );
  const [D, setD] = useState<BootData | null>(() => {
    const hashHasKey = !!window.location.hash.match(/[#&]k=([A-Za-z0-9]{20,100})/);
    if (!hashHasKey && LS.get('ctgd_demo', false)) {
      return LS.get<BootData | null>('ctgd_demo_data', null) || createDemoBootData();
    }
    const cache = LS.get<BootData | null>('ctgd_boot', null);
    if (cache && cache.me && Array.isArray(cache.users) && Array.isArray(cache.dm) && cache.ver === '2.3') {
      return {
        ...cache,
        tk: Array.isArray(cache.tk) ? cache.tk : [],
        gd: Array.isArray(cache.gd) ? cache.gd : [],
        cn: Array.isArray(cache.cn) ? cache.cn : [],
        cs: Array.isArray(cache.cs) ? cache.cs : [],
        tg: Array.isArray(cache.tg) ? cache.tg : [],
        today: cache.today || today(),
        dung: cache.dung || { tk: [], dm: [] },
      };
    }
    return null;
  });

  useEffect(() => {
    const onHashChange = () => {
      const m = window.location.hash.match(/[#&]k=([A-Za-z0-9]{20,100})/);
      if (m && m[1] !== secretKey) {
        LS.del('ctgd_boot');
        LS.del('ctgd_q');
        LS.del('ctgd_demo');
        LS.setRaw('ctgd_key', m[1]);
        setIsDemo(false);
        setD(null);
        setLoading(true);
        setSecretKey(m[1]);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [secretKey]);

  const [q, setQ] = useState<QueueItem[]>(() => {
    const raw = LS.get<unknown>('ctgd_q', []);
    return Array.isArray(raw) ? raw.filter((x) => x && x.a) : [];
  });
  const [lastUsed, setLastUsed] = useState<
    Record<string, { acc?: string; dm?: string; to?: string }>
  >(() => LS.get('ctgd_last2', {}));

  const [tab, setTab] = useState<AppTab>('trans');
  const [settingsSection, setSettingsSection] = useState<
    'tk' | 'chi' | 'thu' | 'kh'
  >('tk');
  const [month, setMonth] = useState<string>(
    () => D?.today.slice(0, 7) || today().slice(0, 7)
  );
  const [who, setWho] = useState<'me' | 'all'>('me');
  const [bcData, setBcData] = useState<BcNetData | null>(null);
  const [bcByMonth, setBcByMonth] = useState<Record<string, BcNetData>>({});
  const [offline, setOffline] = useState(false);
  const [authError, setAuthError] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(!D && !!secretKey);
  const [theme, setTheme] = useState<ThemeMode>(() =>
    LS.get<ThemeMode>('ctgd_theme', 'system')
  );

  // Modal state for Add / Edit Transaction
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [txPreset, setTxPreset] = useState<DraftPreset | null>(null);

  // Toast
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimer = useRef<number | null>(null);
  const flushingRef = useRef(false);
  const bcInFlightRef = useRef<Set<string>>(new Set());
  const didInitMonthRef = useRef(false);
  const qRef = useRef(q);
  qRef.current = q;

  const showToast = useCallback(
    (
      msg: string,
      cls?: 'er' | 'ok',
      action?: { label: string; onClick: () => void }
    ) => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
      const id = nid('tt');
      setToast({ id, msg, cls, action });
      toastTimer.current = window.setTimeout(() => {
        setToast((cur) => (cur?.id === id ? null : cur));
      }, cls === 'er' ? 5000 : 4500);
    },
    []
  );

  // Apply Dark / Light Theme cleanly
  useEffect(() => {
    LS.set('ctgd_theme', theme);
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && mq.matches);
      document.documentElement.classList.toggle('dark', dark);
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);

  const persistQ = (nextQ: QueueItem[]) => {
    qRef.current = nextQ;
    setQ(nextQ);
    LS.set('ctgd_q', nextQ.map(({ a, p, t }) => ({ a, p, t })));
  };

  const handleApiErr = useCallback(
    (e: ApiError, quiet = false, action?: string) => {
      if (e.net) {
        setOffline(true);
        if (!quiet)
          showToast('Chưa có mạng. Đã lưu trên máy, sẽ tự gửi sau.', 'er');
        return;
      }
      if (e.c === 'auth') {
        setAuthError(e.e);
        setD(null);
        return;
      }
      if (action === 'cn.receive' && e.e && e.e.includes('Hành động không hợp lệ')) {
        showToast(
          'Cần cập nhật file Code.gs mới lên Google Apps Script (Deploy › New version) để dùng tính năng nhận tiền trực tiếp.',
          'er'
        );
        return;
      }
      showToast(e.e || 'Có lỗi xảy ra.', 'er');
    },
    [showToast]
  );

  const reloadBoot = useCallback(
    async (quiet = false) => {
      if (!secretKey || isDemo) return false;
      try {
        const d = await callApi<BootData>(secretKey, 'boot');
        d.dung = d.dung || { tk: [], dm: [] };
        setD(d);
        setOffline(false);
        setAuthError('');
        LS.set('ctgd_boot', d);
        setMonth((cur) => cur || d.today.slice(0, 7));
        return true;
      } catch (err: any) {
        handleApiErr(err, quiet);
        return false;
      } finally {
        setLoading(false);
      }
    },
    [secretKey, isDemo, handleApiErr]
  );

  const loadBcNet = useCallback(async () => {
    if (!secretKey || isDemo) return;
    setBcByMonth({});
    try {
      const data = await callApi<BcNetData>(secretKey, 'bc.net');
      setBcData(data);
    } catch {
      // fallback silently to local live calculation
    }
  }, [secretKey, isDemo]);

  const loadBcNetForMonths = useCallback(
    async (reqs: { ym: string; cutoffDate: string }[]) => {
      if (!reqs.length) return;
      if (isDemo) {
        setBcByMonth((prev) => {
          const next = { ...prev };
          let changed = false;
          reqs.forEach(({ ym, cutoffDate }) => {
            if (!next[ym] || next[ym].ngay !== cutoffDate) {
              next[ym] = { ngay: cutoffDate, tai_khoan: [], ty_gia_usd: 1 };
              changed = true;
            }
          });
          return changed ? next : prev;
        });
        return;
      }
      if (!secretKey) return;

      const toFetch = reqs.filter((r) => !bcInFlightRef.current.has(r.ym));
      if (!toFetch.length) return;
      toFetch.forEach((r) => bcInFlightRef.current.add(r.ym));

      try {
        const res = await callApi<BcNetBatchResponse>(secretKey, 'bc.net', {
          ngays: toFetch.map((r) => r.cutoffDate),
        });
        if (res.snapshots) {
          setBcByMonth((prev) => {
            const next = { ...prev };
            toFetch.forEach(({ ym, cutoffDate }) => {
              const snap = res.snapshots![cutoffDate];
              if (snap) next[ym] = snap;
            });
            return next;
          });
        } else if (res.tai_khoan) {
          // Old Code.gs without p.ngays support: fallback sequentially for requested months
          for (const { ym, cutoffDate } of toFetch) {
            try {
              const single = await callApi<BcNetData>(secretKey, 'bc.net', {
                ngay: cutoffDate,
              });
              setBcByMonth((prev) => ({ ...prev, [ym]: single }));
              if (!single.ngay) break;
            } catch {
              break;
            }
          }
        }
      } catch {
        // fallback silently
      } finally {
        toFetch.forEach((r) => bcInFlightRef.current.delete(r.ym));
      }
    },
    [secretKey, isDemo]
  );

  const flush = useCallback(async () => {
    if (flushingRef.current || !secretKey || isDemo) return;
    flushingRef.current = true;
    let flushedAny = false;
    try {
      while (qRef.current.length > 0) {
        const currentQ = qRef.current;
        const item = currentQ[0];
        try {
          const res = await callApi<{ patch: any }>(
            secretKey,
            item.a,
            item.p
          );
          flushedAny = true;
          const remaining = qRef.current.slice(1);
          persistQ(remaining);
          setOffline(false);
          setD((prev) => {
            if (!prev) return prev;
            const next = applyPatch(prev, res.patch);
            LS.set('ctgd_boot', next);
            return next;
          });
        } catch (err: any) {
          if (err.net) {
            setOffline(true);
            break;
          }
          if (err.c === 'auth') {
            setAuthError(err.e);
            break;
          }
          const remaining = qRef.current.slice(1);
          persistQ(remaining);
          showToast(err.e || 'Không lưu được một thao tác.', 'er');
          await reloadBoot(true);
        }
      }
      if (flushedAny && qRef.current.length === 0) {
        loadBcNet();
      }
    } finally {
      flushingRef.current = false;
    }
  }, [secretKey, isDemo, showToast, reloadBoot, loadBcNet]);

  // Initial boot + online/visibility/polling listeners
  useEffect(() => {
    if (isDemo) {
      if (!D) {
        const demo = createDemoBootData();
        setD(demo);
        LS.set('ctgd_demo_data', demo);
      }
      setLoading(false);
      return;
    }
    if (!secretKey) {
      setLoading(false);
      return;
    }
    if (!getApiUrl()) {
      setAuthError(
        'Chưa cấu hình địa chỉ máy chủ trong file config.js (kết thúc bằng /exec).'
      );
      setLoading(false);
      return;
    }

    reloadBoot(!!D).then((ok) => {
      if (ok) {
        flush();
        loadBcNet();
      }
    });

    const onOnline = () => {
      setOffline(false);
      flush();
    };
    const onVis = () => {
      if (!document.hidden) {
        flush().then(() => {
          if (!qRef.current.length) reloadBoot(true);
        });
      }
    };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVis);
    const iv = window.setInterval(() => {
      if (!document.hidden && !qRef.current.length && !txModalOpen) {
        reloadBoot(true);
      }
    }, 60000);

    return () => {
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVis);
      window.clearInterval(iv);
    };
  }, [secretKey, isDemo]);

  useEffect(() => {
    if (tab === 'accounts' && secretKey && !isDemo) {
      loadBcNet();
    }
  }, [tab, secretKey, isDemo, loadBcNet]);

  useEffect(() => {
    if (!D || didInitMonthRef.current) return;
    didInitMonthRef.current = true;
    const curYm = D.today.slice(0, 7) || today().slice(0, 7);
    const hasCurData = D.gd.some(
      (t) =>
        t.trang_thai === 'ok' &&
        (t.loai === 'chi' || t.loai === 'thu') &&
        t.ngay.startsWith(curYm)
    );
    if (hasCurData) {
      setMonth(curYm);
      return;
    }
    let latestYm = '';
    for (const t of D.gd) {
      if (t.trang_thai === 'ok' && (t.loai === 'chi' || t.loai === 'thu')) {
        const ym = t.ngay.slice(0, 7);
        if (ym > latestYm) latestYm = ym;
      }
    }
    if (latestYm) setMonth(latestYm);
  }, [D]);

  const enqueue = (action: string, payload: Record<string, any>) => {
    if (isDemo && D) {
      const { nextD } = demoExecute(D, action, payload);
      setD(nextD);
      LS.set('ctgd_demo_data', nextD);
      return;
    }
    const nextQ = [...qRef.current, { a: action, p: payload, t: Date.now() }];
    persistQ(nextQ);
    flush();
  };

  const runOnline = async (
    action: string,
    payload: Record<string, any>
  ): Promise<any | null> => {
    if (isDemo && D) {
      const { patch, nextD } = demoExecute(D, action, payload);
      setD(nextD);
      LS.set('ctgd_demo_data', nextD);
      return { patch };
    }
    if (!secretKey) return null;
    try {
      const res = await callApi<{ patch: any }>(secretKey, action, payload);
      setOffline(false);
      setD((prev) => {
        if (!prev) return prev;
        const next = applyPatch(prev, res.patch);
        LS.set('ctgd_boot', next);
        return next;
      });
      return res;
    } catch (err: any) {
      handleApiErr(err, false, action);
      return null;
    }
  };

  const handleSaveNewTx = async (
    mode: 'chi' | 'thu' | 'chuyen',
    p: {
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
  ) => {
    if (!D) return;
    if (!(mode === 'chuyen' && p.acc.startsWith('from_u:'))) {
      const nextLast = {
        ...lastUsed,
        [mode]:
          mode === 'chuyen'
            ? { acc: p.acc, to: p.to }
            : { acc: p.acc, dm: p.dm },
      };
      setLastUsed(nextLast);
      LS.set('ctgd_last2', nextLast);
    }
    setTxModalOpen(false);

    if (mode === 'chuyen' && p.matchCnId) {
      const accId = p.acc.startsWith('from_u:') ? p.to : p.acc;
      await flush();
      const res = await runOnline('cn.confirm', {
        id: p.matchCnId,
        den_tai_khoan_id: accId,
      });
      if (res) {
        showToast('Đã khớp với khoản của thành viên kia.', 'ok');
        reloadBoot(true);
        loadBcNet();
      }
      return;
    }

    if (mode === 'chuyen' && p.acc.startsWith('from_u:')) {
      const uid = p.acc.slice(7);
      await flush();
      const res = await runOnline('cn.receive', {
        id: nid('n'),
        ngay: p.ngay,
        tu_nguoi_id: uid,
        den_tai_khoan_id: p.to,
        so_tien: p.amt,
        ghi_chu: p.note,
        ...(p.skipNotify ? { skip_notify: true } : {}),
      });
      if (res) {
        showToast(
          p.skipNotify
            ? `Đã ghi nhận ${fmt(p.amt)} từ ${uname(D, uid)} (đã khớp).`
            : `Đã ghi nhận ${fmt(p.amt)} từ ${uname(D, uid)} & đồng bộ bên ${uname(D, uid)}.`,
          'ok'
        );
        loadBcNet();
      }
      return;
    }

    if (mode === 'chuyen' && p.to.startsWith('u:')) {
      const uid = p.to.slice(2);
      await flush();
      const res = await runOnline('cn.add', {
        id: nid('n'),
        ngay: p.ngay,
        tu_tai_khoan_id: p.acc,
        den_nguoi_id: uid,
        so_tien: p.amt,
        ghi_chu: p.note,
        ...(p.skipNotify ? { skip_notify: true } : {}),
      });
      if (res) {
        showToast(
          p.skipNotify
            ? `Đã ghi chuyển ${fmt(p.amt)} cho ${uname(D, uid)} (đã khớp).`
            : `Đã chuyển ${fmt(p.amt)} & tự ghi bên ${uname(D, uid)}.`,
          'ok'
        );
        loadBcNet();
      }
      return;
    }

    const id = nid('t');
    const rec: Record<string, any> = {
      id,
      loai: mode,
      ngay: p.ngay,
      tai_khoan_id: p.acc,
      so_tien: p.amt,
      ghi_chu: p.note,
    };
    if (mode === 'chuyen') {
      rec.tai_khoan_den_id = p.to;
      rec.so_tien_den = p.amt2 !== undefined ? p.amt2 : p.amt;
    } else {
      rec.danh_muc_id = p.dm;
      if (p.cs) rec.doi_soat_id = p.cs;
      if (p.doi_tac_id) {
        rec.doi_tac_id = p.doi_tac_id;
        if (p.skipNotify) rec.skip_notify = true;
      }
    }

    enqueue('tx.add', rec);
    if (p.cnId) {
      await runOnline('cn.sync', { id: p.cnId, mode: 'dismiss' });
    }
    const label =
      mode === 'chuyen'
        ? `Chuyển ${fmt(p.amt)}`
        : `${mode === 'chi' ? '−' : '+'}${fmt(p.amt)} · ${catLabel(
            D,
            p.dm
          )}`;
    showToast(`Đã lưu ${label}`, 'ok', {
      label: 'Hoàn tác',
      onClick: () => {
        const pendingIdx = qRef.current.findIndex(
          (x) => x.a === 'tx.add' && x.p.id === id && !x.sending
        );
        if (pendingIdx >= 0) {
          persistQ(qRef.current.filter((x) => x.p?.id !== id));
        } else {
          enqueue('tx.del', { id });
        }
      },
    });
  };

  const handleSaveEditTx = (tx: Transaction, patch: Record<string, any>) => {
    setTxModalOpen(false);
    setEditingTx(null);
    if (Object.keys(patch).length > 0) {
      enqueue('tx.edit', { id: tx.id, ...patch });
      showToast('Đã cập nhật giao dịch.', 'ok');
    }
  };

  const handleDeleteTx = (tx: Transaction) => {
    setTxModalOpen(false);
    setEditingTx(null);
    enqueue('tx.del', { id: tx.id });
    if (tx.loai === 'chuyen_di' || tx.loai === 'chuyen_den') {
      showToast('Đã hủy khoản chuyển khoản.', 'ok');
      return;
    }
    showToast('Đã hủy giao dịch.', 'ok', {
      label: 'Hoàn tác',
      onClick: () =>
        enqueue('tx.add', {
          id: nid('t'),
          loai: tx.loai,
          ngay: tx.ngay,
          tai_khoan_id: tx.tai_khoan_id,
          tai_khoan_den_id: tx.tai_khoan_den_id,
          danh_muc_id: tx.danh_muc_id,
          so_tien: tx.so_tien_nguyen_te,
          so_tien_den: tx.so_tien_den,
          ghi_chu: tx.ghi_chu,
        }),
    });
  };

  const handleSaveCheckpoint = (
    payload: { id: string; tai_khoan_id: string; ngay: string; so_du: number },
    label?: string
  ) => {
    enqueue('cs.set', payload);
    if (label) {
      showToast(label, 'ok', {
        label: 'Hoàn tác',
        onClick: () => {
          const idx = qRef.current.findIndex(
            (x) => x.a === 'cs.set' && x.p.id === payload.id && !x.sending
          );
          if (idx >= 0) {
            const next = qRef.current.slice();
            next.splice(idx, 1);
            persistQ(next);
          } else {
            enqueue('cs.del', { id: payload.id });
          }
        },
      });
    }
  };

  const handleDeleteCheckpoint = (
    id: string,
    restorePayload: {
      id: string;
      tai_khoan_id: string;
      ngay: string;
      so_du: number;
    }
  ) => {
    enqueue('cs.del', { id });
    showToast('Đã xóa điểm chốt.', 'ok', {
      label: 'Hoàn tác',
      onClick: () => enqueue('cs.set', restorePayload),
    });
  };

  const handleTreeAction = async (
    action: string,
    payload: Record<string, any>,
    optimisticUpdate: (prev: BootData) => BootData
  ) => {
    if (!D) return;
    const updated = optimisticUpdate(D);
    setD(updated);
    if (isDemo) {
      LS.set('ctgd_demo_data', updated);
      return;
    }
    if (!secretKey) return;
    try {
      const res = await callApi<{ patch: any }>(secretKey, action, payload);
      setD((prev) => {
        if (!prev) return prev;
        const next = applyPatch(prev, res.patch);
        LS.set('ctgd_boot', next);
        return next;
      });
    } catch (err: any) {
      handleApiErr(err);
      await reloadBoot(true);
    }
  };

  // Auth / Loading screen
  if (!D) {
    if (loading) {
      return (
        <div className="min-h-dvh flex flex-col items-center justify-center gap-3 bg-[#F7F8FA] dark:bg-[#0F1419] text-slate-500">
          <div className="w-7 h-7 border-2 border-slate-300 border-t-[#EF5350] rounded-full animate-spin" />
          <p className="text-sm font-medium">Đang tải dữ liệu sổ...</p>
        </div>
      );
    }
    return (
      <AuthScreen
        message={authError}
        hasSavedKey={!!secretKey}
        onSubmitKey={(k) => {
          LS.set('ctgd_demo', false);
          LS.setRaw('ctgd_key', k);
          window.history.replaceState(null, '', `#k=${k}`);
          setIsDemo(false);
          setAuthError('');
          setLoading(true);
          setSecretKey(k);
        }}
        onEnterDemo={() => {
          const demo = createDemoBootData();
          LS.set('ctgd_demo', true);
          LS.set('ctgd_demo_data', demo);
          setIsDemo(true);
          setD(demo);
          setMonth(demo.today.slice(0, 7));
        }}
        onRetry={() => {
          setLoading(true);
          reloadBoot(false);
        }}
      />
    );
  }

  const pendingCnCount = getPendingCnForUser(D, D.me.id).length;

  const navItems: {
    id: AppTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }[] = [
    { id: 'trans', label: 'Sổ', icon: BookOpen },
    { id: 'stats', label: 'Biểu đồ', icon: BarChart3 },
    { id: 'accounts', label: 'Chốt số', icon: Wallet, badge: pendingCnCount },
    { id: 'more', label: 'Cài đặt', icon: Settings },
  ];

  return (
    <div className="h-dvh w-full max-w-full flex flex-col lg:flex-row bg-[#F7F8FA] dark:bg-[#0F1419] text-slate-900 dark:text-slate-100 overflow-hidden pt-safe">
      {/* Desktop Sidebar Navigation */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col bg-white dark:bg-[#182026] border-r border-slate-200 dark:border-slate-800 shrink-0">
        <div className="px-5 py-5 border-b border-slate-100 dark:border-slate-800 flex items-center gap-3">
          <img
            src="icon.png"
            alt="Thống kê chi tiêu"
            className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700"
          />
          <div className="min-w-0">
            <div className="text-[15px] font-bold text-slate-900 dark:text-white truncate">
              Thống kê chi tiêu
            </div>
            <div className="text-[13px] text-slate-500 truncate">
              {D.me.ten}
              {isDemo ? ' · Dùng thử' : ''}
            </div>
          </div>
        </div>

        <div className="p-3">
          <button
            type="button"
            onClick={() => {
              setEditingTx(null);
              setTxPreset(null);
              setTxModalOpen(true);
            }}
            className="w-full h-11 rounded-xl bg-[#EF5350] hover:bg-[#E53935] text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Ghi giao dịch
          </button>
        </div>

        <nav className="flex-1 px-3 py-2 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`w-full h-11 px-3.5 rounded-xl flex items-center justify-between gap-3 text-sm font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-rose-50 dark:bg-rose-950/30 text-[#EF5350]'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </span>
                {!!item.badge && item.badge > 0 && (
                  <span className="min-w-5 h-5 px-1.5 rounded-full bg-teal-700 text-white text-[12px] font-bold flex items-center justify-center">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {(offline || q.length > 0) && (
          <div className="m-3 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 text-[13px] text-amber-800 dark:text-amber-200 flex items-center gap-2">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>
              {offline ? 'Ngoại tuyến' : 'Đang đồng bộ'} · {q.length} chờ gửi
            </span>
          </div>
        )}
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 relative">
        {/* Compact Mobile Offline Banner (only shown when actually offline/pending) */}
        {(offline || q.length > 0) && (
          <div className="lg:hidden bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-900 px-4 py-1.5 text-[13px] font-medium text-amber-800 dark:text-amber-200 flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <WifiOff className="w-3.5 h-3.5" />
              {offline ? 'Đang ngoại tuyến' : 'Đang đồng bộ...'}
            </span>
            <span>{q.length} mục chờ gửi</span>
          </div>
        )}

        <main className="flex-1 min-h-0">
          {tab === 'trans' && (
            <TransactionsTab
              D={D}
              q={q}
              bcData={bcData}
              month={month}
              who={who}
              pendingCnCount={pendingCnCount}
              modalOpen={txModalOpen}
              onMonthChange={setMonth}
              onWhoChange={setWho}
              onSelectTx={(tx) => {
                setEditingTx(tx);
                setTxPreset(null);
                setTxModalOpen(true);
              }}
              onQuickAddDate={(ngay) => {
                setEditingTx(null);
                setTxPreset({ mode: 'chi', ngay });
                setTxModalOpen(true);
              }}
              onGoAccounts={() => setTab('accounts')}
            />
          )}

          {tab === 'stats' && (
            <StatsTab
              D={D}
              q={q}
              month={month}
              who={who}
              bcByMonth={bcByMonth}
              onMonthChange={setMonth}
              onWhoChange={setWho}
              onRequestMonthsAssets={loadBcNetForMonths}
            />
          )}

          {tab === 'accounts' && (
            <AccountsTab
              D={D}
              q={q}
              bcData={bcData}
              who={who}
              onWhoChange={setWho}
              onSaveCheckpoint={handleSaveCheckpoint}
              onDeleteCheckpoint={handleDeleteCheckpoint}
              onConfirmTransfer={async (cnId, denAccId) => {
                const res = await runOnline('cn.confirm', {
                  id: cnId,
                  den_tai_khoan_id: denAccId,
                });
                if (res) {
                  showToast('Đã xác nhận & chốt khoản chuyển.', 'ok');
                  reloadBoot(true);
                  loadBcNet();
                }
              }}
              onCancelTransfer={async (cnId) => {
                const res = await runOnline('cn.cancel', { id: cnId });
                if (res) {
                  showToast('Đã từ chối khoản chuyển.', 'ok');
                  reloadBoot(true);
                }
              }}
              onSyncTransfer={async (cnId, syncMode) => {
                const res = await runOnline('cn.sync', {
                  id: cnId,
                  mode: syncMode,
                });
                if (res) {
                  showToast(
                    syncMode === 'apply'
                      ? 'Đã cập nhật giao dịch theo người kia.'
                      : syncMode === 'delete_mine'
                      ? 'Đã xóa khoản chuyển của bạn.'
                      : 'Đã xác nhận đã hiểu.',
                    'ok'
                  );
                  reloadBoot(true);
                  loadBcNet();
                }
              }}
              onAssignDiff={(preset) => {
                setEditingTx(null);
                setTxPreset(preset);
                setTxModalOpen(true);
              }}
              onSelectTx={(tx) => {
                setEditingTx(tx);
                setTxPreset(null);
                setTxModalOpen(true);
              }}
              onGoManageAccounts={() => {
                setSettingsSection('tk');
                setTab('more');
              }}
            />
          )}

          {tab === 'more' && (
            <SettingsTab
              D={D}
              q={q}
              secretKey={secretKey || ''}
              isDemo={isDemo}
              theme={theme}
              initialSection={settingsSection}
              onThemeChange={setTheme}
              onTreeAction={handleTreeAction}
              onSaveUserRename={async (ten) => {
                const res = await runOnline('user.rename', { ten });
                if (res) showToast('Đã lưu tên mới.', 'ok');
              }}
              onResetKey={async () => {
                const res = await runOnline('key.reset', {});
                if (res?.patch?.ma_moi) {
                  const newKey = res.patch.ma_moi;
                  setSecretKey(newKey);
                  LS.setRaw('ctgd_key', newKey);
                  window.history.replaceState(null, '', `#k=${newKey}`);
                  showToast('Đã đổi mã bí mật. Hãy lưu link mới.', 'ok');
                }
              }}
              onFlushNow={() => flush()}
              onExitDemo={() => {
                LS.set('ctgd_demo', false);
                setIsDemo(false);
                setD(null);
              }}
              onToast={(msg, cls) => showToast(msg, cls)}
            />
          )}
        </main>

        {/* Mobile Floating Coral-Red "+" Button (Money Manager signature FAB) */}
        {tab !== 'more' && (
          <button
            type="button"
            onClick={() => {
              setEditingTx(null);
              setTxPreset(null);
              setTxModalOpen(true);
            }}
            aria-label="Ghi giao dịch mới"
            className="lg:hidden fixed right-4 bottom-20 z-30 w-14 h-14 rounded-full bg-[#EF5350] hover:bg-[#E53935] text-white shadow-lg shadow-rose-500/30 flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
          >
            <Plus className="w-7 h-7" />
          </button>
        )}

        {/* Mobile Bottom Tab Bar */}
        <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#182026]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-4 h-16 pb-safe">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`relative min-w-0 px-0.5 flex flex-col items-center justify-center gap-1 cursor-pointer ${
                  active
                    ? 'text-[#EF5350]'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <div className="relative">
                  <Icon className="w-5 h-5" />
                  {!!item.badge && item.badge > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-4 h-4 px-1 rounded-full bg-teal-700 text-white text-[11px] font-bold flex items-center justify-center">
                      {item.badge}
                    </span>
                  )}
                </div>
                <span className="text-[12px] sm:text-[13px] font-semibold tracking-tight whitespace-nowrap truncate max-w-full leading-tight">
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Add / Edit Transaction Sheet */}
      <TransactionModal
        D={D}
        q={q}
        isOpen={txModalOpen}
        editingTx={editingTx}
        preset={txPreset}
        lastUsed={lastUsed}
        onClose={() => {
          setTxModalOpen(false);
          setEditingTx(null);
          setTxPreset(null);
        }}
        onSaveNew={handleSaveNewTx}
        onSaveEdit={handleSaveEditTx}
        onDeleteTx={handleDeleteTx}
        onDuplicateTx={(dupPreset) => {
          setEditingTx(null);
          setTxPreset(dupPreset);
        }}
        onCancelInternalTransfer={async (cnId) => {
          setTxModalOpen(false);
          setEditingTx(null);
          const res = await runOnline('cn.cancel', { id: cnId });
          if (res) {
            showToast('Đã hủy khoản chuyển, tiền đã hoàn lại.', 'ok');
            reloadBoot(true);
          }
        }}
        onConfirmPendingTransfer={async (cnId, denAccId) => {
          setTxModalOpen(false);
          setEditingTx(null);
          const res = await runOnline('cn.confirm', {
            id: cnId,
            den_tai_khoan_id: denAccId,
          });
          if (res) {
            showToast('Đã xác nhận nhận khoản chuyển.', 'ok');
            reloadBoot(true);
            loadBcNet();
          }
        }}
      />

      {/* Toast with Undo */}
      {toast && (
        <div className="fixed left-1/2 -translate-x-1/2 bottom-20 lg:bottom-6 z-50 w-[min(420px,calc(100%-24px))]">
          <div
            className={`px-4 py-3 rounded-2xl shadow-xl flex items-center justify-between gap-3 text-sm font-medium ${
              toast.cls === 'er'
                ? 'bg-red-700 text-white'
                : 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
            }`}
          >
            <span className="flex-1">{toast.msg}</span>
            {toast.action && (
              <button
                type="button"
                onClick={() => {
                  toast.action!.onClick();
                  setToast(null);
                }}
                className={`font-bold text-[13px] uppercase tracking-wide cursor-pointer ${
                  toast.cls === 'er'
                    ? 'text-white'
                    : 'text-rose-400 dark:text-rose-600'
                }`}
              >
                {toast.action.label}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
