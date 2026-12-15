import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Eye,
  EyeOff,
  GripVertical,
  Lock,
  Monitor,
  Moon,
  Plus,
  RefreshCw,
  Sun,
  Trash2,
} from 'lucide-react';
import { Account, BootData, Category, QueueItem } from '../types';
import { ACC_TYPE_META, CAT_PALETTE, nid, numRaw } from '../lib/format';
import {
  accColor,
  byTT,
  catColor,
  loaiIdx,
  mainsTk,
  topCats,
  usdRate,
  usedDm,
  usedTk,
} from '../lib/ledger';

export type ThemeMode = 'system' | 'light' | 'dark';

interface SettingsTabProps {
  D: BootData;
  q: QueueItem[];
  secretKey: string;
  isDemo: boolean;
  theme: ThemeMode;
  initialSection?: 'tk' | 'chi' | 'thu' | 'kh';
  onThemeChange: (t: ThemeMode) => void;
  onTreeAction: (
    action: string,
    payload: Record<string, any>,
    optimisticUpdate: (prev: BootData) => BootData
  ) => void;
  onSaveUserRename: (ten: string) => void;
  onSaveUsdRate: (rate: number) => void;
  onResetKey: () => void;
  onFlushNow: () => void;
  onExitDemo: () => void;
  onToast: (msg: string, cls?: 'er' | 'ok') => void;
}

const LOAI_KEYS = ['tien', 'tiet_kiem', 'dau_tu', 'no'] as const;

export const SettingsTab: React.FC<SettingsTabProps> = ({
  D,
  q,
  secretKey,
  isDemo,
  theme,
  initialSection = 'tk',
  onThemeChange,
  onTreeAction,
  onSaveUserRename,
  onSaveUsdRate,
  onResetKey,
  onFlushNow,
  onExitDemo,
  onToast,
}) => {
  const [section, setSection] = useState<'tk' | 'chi' | 'thu' | 'kh'>(
    initialSection
  );
  const [addingParentId, setAddingParentId] = useState<string | null>(null);
  const [newSubName, setNewSubName] = useState('');
  const [newMainName, setNewMainName] = useState('');
  const [editingNames, setEditingNames] = useState<Record<string, string>>({});

  // Other settings state
  const [myName, setMyName] = useState(D.me.ten);
  const [rateInput, setRateInput] = useState(String(usdRate(D) || ''));
  const [copied, setCopied] = useState(false);

  // Pointer-based drag & drop state (works smoothly on iPhone touch & desktop)
  interface DragState {
    kind: 'tk' | 'dm';
    scopeLoai: 'chi' | 'thu';
    level: 'main' | 'sub';
    id: string;
    sourceParentId: string;
    targetParentId: string;
    overId: string;
    pos: 'before' | 'after';
  }
  const [dragState, setDragState] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const treeContainerRef = useRef<HTMLDivElement | null>(null);

  const personalLink = useMemo(() => {
    if (isDemo) return '(Đang ở chế độ xem thử dữ liệu mẫu)';
    return `${window.location.origin}${window.location.pathname}#k=${secretKey}`;
  }, [isDemo, secretKey]);

  const dupName = (
    kind: 'tk' | 'dm',
    item: { id: string; loai?: 'chi' | 'thu'; parent_id: string },
    ten: string,
    parentOverride?: string
  ) => {
    const t = ten.trim().toLowerCase();
    const par = parentOverride !== undefined ? parentOverride : item.parent_id || '';
    if (kind === 'tk') {
      return D.tk.some(
        (r) =>
          r.id !== item.id &&
          r.ten.toLowerCase() === t &&
          (r.parent_id || '') === par
      );
    }
    return D.dm.some(
      (r) =>
        r.id !== item.id &&
        r.loai === item.loai &&
        (r.parent_id || '') === par &&
        r.ten.toLowerCase() === t
    );
  };

  const sibsOf = (
    kind: 'tk' | 'dm',
    item: { id: string; loai?: 'chi' | 'thu' },
    parent: string
  ) => {
    if (kind === 'tk') {
      return D.tk
        .filter((r) => (r.parent_id || '') === parent && r.id !== item.id)
        .sort(byTT);
    }
    return D.dm
      .filter(
        (r) =>
          (r.parent_id || '') === parent &&
          r.id !== item.id &&
          r.loai === item.loai &&
          !r.he_thong
      )
      .sort(byTT);
  };

  const handleRename = (
    kind: 'tk' | 'dm',
    item: Account | Category,
    rawVal: string
  ) => {
    const ten = rawVal.trim();
    if (!ten || ten === item.ten) {
      setEditingNames((p) => {
        const n = { ...p };
        delete n[item.id];
        return n;
      });
      return;
    }
    if (dupName(kind, item, ten)) {
      onToast(
        kind === 'tk' && item.parent_id
          ? `Tên "${ten}" đã có trong nhóm này.`
          : `Tên "${ten}" đã tồn tại.`,
        'er'
      );
      setEditingNames((p) => ({ ...p, [item.id]: item.ten }));
      return;
    }
    onTreeAction(`${kind}.rename`, { id: item.id, ten }, (prev) => ({
      ...prev,
      [kind]: prev[kind].map((r: any) =>
        r.id === item.id ? { ...r, ten } : r
      ),
    }));
  };

  const handleMove = (
    kind: 'tk' | 'dm',
    item: Account | Category,
    targetParent: string,
    afterId: string
  ) => {
    const oldParent = item.parent_id || '';
    if (kind === 'tk') {
      const a = item as Account;
      if (targetParent !== oldParent) {
        if (!oldParent) {
          if (D.tk.some((x) => x.parent_id === a.id)) {
            onToast('Nhóm còn tài khoản con. Hãy chuyển các con đi trước.', 'er');
            return;
          }
          if (dupName('tk', a, a.ten, targetParent)) {
            onToast(`Đã có tài khoản con tên "${a.ten}".`, 'er');
            return;
          }
        } else if (!targetParent) {
          if (usedTk(D, q, a.id)) {
            onToast('Tài khoản đã có giao dịch nên không nâng thành nhóm chính được.', 'er');
            return;
          }
          if (dupName('tk', a, a.ten, '')) {
            onToast(`Đã có nhóm tên "${a.ten}".`, 'er');
            return;
          }
        } else {
          const Q = D.tk.find((x) => x.id === targetParent);
          if (dupName('tk', a, a.ten, targetParent)) {
            onToast(`Nhóm đích đã có tài khoản tên "${a.ten}".`, 'er');
            return;
          }
          if (Q && Q.phia !== a.phia && usedTk(D, q, a.id)) {
            onToast('Tài khoản đã có giao dịch nên không chuyển giữa Tài sản và Nợ được.', 'er');
            return;
          }
        }
      }
    } else {
      const d = item as Category;
      if (targetParent !== oldParent && targetParent) {
        if (D.dm.some((x) => x.parent_id === d.id)) {
          onToast('Nhóm còn nhóm con. Hãy chuyển các con đi trước.', 'er');
          return;
        }
        if (dupName('dm', d, d.ten, targetParent)) {
          onToast(`Đã có nhóm con tên "${d.ten}".`, 'er');
          return;
        }
      }
    }

    onTreeAction(
      `${kind}.move`,
      { id: item.id, parent_id: targetParent, after_id: afterId },
      (prev) => {
        const listCopy = prev[kind].map((r: any) => ({ ...r }));
        const target = listCopy.find((r: any) => r.id === item.id);
        if (!target) return prev;
        if (targetParent !== oldParent) {
          target.parent_id = targetParent;
          if (kind === 'tk') {
            if (targetParent) {
              const pAcc = listCopy.find((x: any) => x.id === targetParent);
              target.phia = pAcc ? pAcc.phia : target.phia;
              if (!oldParent) {
                target.tien_te = 'VND';
                target.chenh_lech_mac_dinh = '';
              }
            } else {
              target.tien_te = '';
              target.chenh_lech_mac_dinh = 'chi_chua_ro';
            }
          } else {
            target.mau = targetParent
              ? null
              : topCats(prev, target.loai).length % 8;
          }
        }

        const siblings = listCopy
          .filter(
            (r: any) =>
              (r.parent_id || '') === targetParent &&
              r.id !== target.id &&
              (kind === 'tk' || (r.loai === target.loai && !r.he_thong))
          )
          .sort(byTT);
        const idx =
          afterId === ''
            ? 0
            : siblings.findIndex((r: any) => r.id === afterId) + 1;
        siblings.splice(idx < 0 ? siblings.length : idx, 0, target);
        siblings.forEach((r: any, i: number) => {
          r.thu_tu = i + 1;
        });

        return { ...prev, [kind]: listCopy };
      }
    );
  };

  const startDrag = (
    e: React.PointerEvent,
    initial: DragState,
    draggedItem: Account | Category
  ) => {
    e.preventDefault();
    e.stopPropagation();
    dragRef.current = initial;
    setDragState(initial);

    const onMove = (ev: PointerEvent) => {
      const cur = dragRef.current;
      const root = treeContainerRef.current;
      if (!cur || !root) return;

      if (cur.level === 'main') {
        const nodes = Array.from(
          root.querySelectorAll<HTMLElement>('[data-drag-main]')
        );
        let bestId = cur.overId;
        let bestPos: 'before' | 'after' = cur.pos;
        let bestDist = Infinity;

        for (const el of nodes) {
          const rect = el.getBoundingClientRect();
          const mid = rect.top + rect.height / 2;
          const dist = Math.abs(ev.clientY - mid);
          if (ev.clientY >= rect.top && ev.clientY <= rect.bottom) {
            bestId = el.dataset.dragMain || bestId;
            bestPos = ev.clientY < mid ? 'before' : 'after';
            bestDist = -1;
            break;
          }
          if (dist < bestDist) {
            bestDist = dist;
            bestId = el.dataset.dragMain || bestId;
            bestPos = ev.clientY < mid ? 'before' : 'after';
          }
        }
        const next: DragState = { ...cur, overId: bestId, pos: bestPos };
        dragRef.current = next;
        setDragState(next);
      } else {
        const subNodes = Array.from(
          root.querySelectorAll<HTMLElement>('[data-drag-sub]')
        );
        let matched = false;
        let nextTargetParent = cur.targetParentId;
        let nextOverId = cur.overId;
        let nextPos: 'before' | 'after' = cur.pos;

        for (const el of subNodes) {
          const rect = el.getBoundingClientRect();
          if (ev.clientY >= rect.top - 4 && ev.clientY <= rect.bottom + 4) {
            nextOverId = el.dataset.dragSub || '';
            nextTargetParent = el.dataset.dragParent || '';
            nextPos = ev.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
            matched = true;
            break;
          }
        }

        if (!matched) {
          const groupNodes = Array.from(
            root.querySelectorAll<HTMLElement>('[data-drop-group]')
          );
          for (const el of groupNodes) {
            const rect = el.getBoundingClientRect();
            if (ev.clientY >= rect.top && ev.clientY <= rect.bottom) {
              nextTargetParent = el.dataset.dropGroup || cur.targetParentId;
              nextOverId = '';
              nextPos = 'after';
              matched = true;
              break;
            }
          }
        }

        if (matched) {
          const next: DragState = {
            ...cur,
            targetParentId: nextTargetParent,
            overId: nextOverId,
            pos: nextPos,
          };
          dragRef.current = next;
          setDragState(next);
        }
      }
    };

    const finish = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      const cur = dragRef.current;
      dragRef.current = null;
      setDragState(null);
      if (!cur) return;

      if (cur.level === 'main') {
        const allMains = (
          cur.kind === 'tk' ? mainsTk(D) : topCats(D, cur.scopeLoai)
        ).filter((x) => x.id !== cur.id);
        const origMains =
          cur.kind === 'tk' ? mainsTk(D) : topCats(D, cur.scopeLoai);
        const origIdx = origMains.findIndex((x) => x.id === cur.id);
        const overIdx = allMains.findIndex((x) => x.id === cur.overId);
        if (cur.overId === cur.id || overIdx < 0) return;
        const insertAt = cur.pos === 'before' ? overIdx : overIdx + 1;
        if (insertAt === origIdx) return;
        const afterId = insertAt === 0 ? '' : allMains[insertAt - 1].id;
        handleMove(cur.kind, draggedItem, '', afterId);
      } else {
        const sibs = (
          cur.kind === 'tk'
            ? D.tk.filter((a) => a.parent_id === cur.targetParentId)
            : D.dm.filter((d) => d.parent_id === cur.targetParentId)
        )
          .filter((x) => x.id !== cur.id)
          .sort(byTT);

        let insertAt = sibs.length;
        if (cur.overId) {
          const overIdx = sibs.findIndex((x) => x.id === cur.overId);
          if (overIdx >= 0) {
            insertAt = cur.pos === 'before' ? overIdx : overIdx + 1;
          }
        }
        const origSibs = (
          cur.kind === 'tk'
            ? D.tk.filter((a) => a.parent_id === cur.sourceParentId)
            : D.dm.filter((d) => d.parent_id === cur.sourceParentId)
        ).sort(byTT);
        const origIdx = origSibs.findIndex((x) => x.id === cur.id);
        if (cur.targetParentId === cur.sourceParentId && insertAt === origIdx) {
          return;
        }
        const afterId = insertAt === 0 ? '' : sibs[insertAt - 1].id;
        handleMove(cur.kind, draggedItem, cur.targetParentId, afterId);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  };

  const handleCycleAccType = (mainAcc: Account) => {
    const nextIdx = (loaiIdx(mainAcc) + 1) % 4;
    const key = LOAI_KEYS[nextIdx];
    const phia = key === 'no' ? 'no' : 'tai_san';
    const kids = D.tk.filter((a) => a.parent_id === mainAcc.id);
    if (phia !== mainAcc.phia && kids.some((k) => usedTk(D, q, k.id))) {
      onToast(
        'Nhóm đã có giao dịch nên không đổi giữa Tài sản và Nợ được.',
        'er'
      );
      return;
    }
    const md =
      key === 'tiet_kiem'
        ? 'lai_tiet_kiem'
        : key === 'dau_tu'
        ? 'dinh_gia_lai'
        : 'chi_chua_ro';
    onTreeAction('tk.set', { id: mainAcc.id, loai: key }, (prev) => ({
      ...prev,
      tk: prev.tk.map((a) =>
        a.id === mainAcc.id
          ? { ...a, phia, chenh_lech_mac_dinh: md }
          : a.parent_id === mainAcc.id
          ? { ...a, phia }
          : a
      ),
    }));
  };

  const handleToggleCurrency = (acc: Account) => {
    if (usedTk(D, q, acc.id)) {
      onToast('Tài khoản đã có giao dịch nên không đổi VND/USD được.', 'er');
      return;
    }
    const nextCur = acc.tien_te === 'USD' ? 'VND' : 'USD';
    onTreeAction(
      'tk.set',
      { id: acc.id, tien_te: nextCur },
      (prev) => ({
        ...prev,
        tk: prev.tk.map((a) =>
          a.id === acc.id ? { ...a, tien_te: nextCur } : a
        ),
      })
    );
  };

  const handleCycleCatColor = (cat: Category) => {
    const nextMau = ((cat.mau ?? 0) + 1) % 8;
    onTreeAction('dm.set', { id: cat.id, mau: nextMau }, (prev) => ({
      ...prev,
      dm: prev.dm.map((d) => (d.id === cat.id ? { ...d, mau: nextMau } : d)),
    }));
  };

  const handleToggleHide = (
    kind: 'tk' | 'dm',
    item: Account | Category,
    hide: boolean
  ) => {
    if (kind === 'tk') {
      const a = item as Account;
      onTreeAction('tk.hide', { id: a.id, an: hide }, (prev) => ({
        ...prev,
        tk: prev.tk.map((x) =>
          x.id === a.id ? { ...x, trang_thai: hide ? 'an' : 'mo' } : x
        ),
      }));
    } else {
      const d = item as Category;
      onTreeAction('dm.hide', { id: d.id, an: hide }, (prev) => ({
        ...prev,
        dm: prev.dm.map((x) =>
          x.id === d.id ? { ...x, an: hide ? 1 : 0 } : x
        ),
      }));
    }
  };

  const handleDelete = (kind: 'tk' | 'dm', item: Account | Category) => {
    if (!window.confirm(`Xóa "${item.ten}"?`)) return;
    onTreeAction(`${kind}.del`, { id: item.id }, (prev) => ({
      ...prev,
      [kind]: prev[kind].filter((x: any) => x.id !== item.id),
    }));
  };

  const handleCreateItem = (
    kind: 'tk' | 'dm',
    loai: 'chi' | 'thu',
    parentId: string,
    rawName: string
  ) => {
    const ten = rawName.trim();
    if (!ten) return false;
    if (dupName(kind, { id: '', loai, parent_id: parentId }, ten, parentId)) {
      onToast(
        kind === 'tk' && parentId
          ? `Tên "${ten}" đã có trong nhóm này.`
          : `Tên "${ten}" đã tồn tại.`,
        'er'
      );
      return false;
    }
    const sibs = sibsOf(kind, { id: '', loai }, parentId);
    const nextTT = sibs.length
      ? Math.max(...sibs.map((r) => r.thu_tu || 0)) + 1
      : 1;

    if (kind === 'tk') {
      if (parentId) {
        const P = D.tk.find((a) => a.id === parentId)!;
        const id = nid('a');
        onTreeAction(
          'tk.add',
          { id, parent_id: parentId, ten, tien_te: 'VND' },
          (prev) => ({
            ...prev,
            tk: [
              ...prev.tk,
              {
                id,
                parent_id: parentId,
                nguoi_id: '',
                phia: P.phia,
                ten,
                tien_te: 'VND',
                chenh_lech_mac_dinh: '',
                trang_thai: 'mo',
                thu_tu: nextTT,
              },
            ],
          })
        );
      } else {
        const id = nid('g');
        onTreeAction(
          'tk.addMain',
          { id, ten, loai: 'tien' },
          (prev) => ({
            ...prev,
            tk: [
              ...prev.tk,
              {
                id,
                parent_id: '',
                nguoi_id: '',
                phia: 'tai_san',
                ten,
                tien_te: '',
                chenh_lech_mac_dinh: 'chi_chua_ro',
                trang_thai: 'mo',
                thu_tu: nextTT,
              },
            ],
          })
        );
      }
    } else {
      const id = nid('c');
      const mau = parentId ? null : topCats(D, loai).length % 8;
      onTreeAction(
        'dm.add',
        { id, loai, parent_id: parentId, ten },
        (prev) => ({
          ...prev,
          dm: [
            ...prev.dm,
            {
              id,
              loai,
              parent_id: parentId,
              ten,
              thu_tu: nextTT,
              an: 0,
              he_thong: 0,
              mau,
            },
          ],
        })
      );
    }
    return true;
  };

  const renderTreeSection = (kind: 'tk' | 'dm', loai: 'chi' | 'thu') => {
    const mains = kind === 'tk' ? mainsTk(D) : topCats(D, loai);
    const sysCats =
      kind === 'dm'
        ? D.dm.filter((d) => d.loai === loai && d.he_thong)
        : [];

    return (
      <div
        ref={treeContainerRef}
        className={`space-y-2 ${dragState ? 'select-none' : ''}`}
      >
        {/* Legend */}
        {kind === 'tk' && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-slate-500 dark:text-slate-400 px-1">
            {ACC_TYPE_META.map((t) => (
              <span key={t.key} className="inline-flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-full"
                  style={{ backgroundColor: t.color }}
                />
                {t.label}
              </span>
            ))}
          </div>
        )}

        {/* Main Groups */}
        {mains.map((m, mainIdx) => {
          const kids = (
            kind === 'tk'
              ? D.tk.filter((a) => a.parent_id === m.id)
              : D.dm.filter((d) => d.parent_id === m.id)
          ).sort(byTT);

          const isHiddenMain =
            kind === 'dm' ? !!(m as Category).an : false;
          const isUsedMain =
            kind === 'tk'
              ? usedTk(D, q, m.id)
              : usedDm(D, q, m.id);
          const color =
            kind === 'tk'
              ? accColor(D, m as Account)
              : catColor(D, m.id);
          const typeMeta =
            kind === 'tk' ? ACC_TYPE_META[loaiIdx(m as Account)] : null;

          const isDraggingThisMain =
            dragState?.level === 'main' && dragState.id === m.id;
          const isOverThisMain =
            dragState?.level === 'main' &&
            dragState.overId === m.id &&
            dragState.id !== m.id;
          const isSubDropGroup =
            dragState?.level === 'sub' &&
            dragState.targetParentId === m.id &&
            !dragState.overId;

          return (
            <div
              key={m.id}
              data-drag-main={m.id}
              data-drop-group={m.id}
              className={`bg-white dark:bg-[#182026] rounded-2xl border overflow-hidden transition-opacity ${
                isDraggingThisMain
                  ? 'opacity-50 border-[#EF5350]'
                  : isSubDropGroup
                  ? 'border-[#EF5350] ring-2 ring-[#EF5350]/30'
                  : 'border-slate-200 dark:border-slate-800'
              } ${
                isOverThisMain && dragState?.pos === 'before'
                  ? 'border-t-2 border-t-[#EF5350]'
                  : isOverThisMain && dragState?.pos === 'after'
                  ? 'border-b-2 border-b-[#EF5350]'
                  : ''
              }`}
            >
              {/* Main Row */}
              <div className="px-2 sm:px-3 py-1.5 bg-slate-50/80 dark:bg-slate-900/50 flex items-center gap-1.5 border-b border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onPointerDown={(e) =>
                    startDrag(
                      e,
                      {
                        kind,
                        scopeLoai: loai,
                        level: 'main',
                        id: m.id,
                        sourceParentId: '',
                        targetParentId: '',
                        overId: m.id,
                        pos: 'after',
                      },
                      m
                    )
                  }
                  aria-label="Kéo để sắp xếp nhóm"
                  className="w-7 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 touch-none cursor-grab active:cursor-grabbing shrink-0"
                >
                  <GripVertical className="w-4 h-4" />
                </button>

                {kind === 'dm' ? (
                  <button
                    type="button"
                    onClick={() => handleCycleCatColor(m as Category)}
                    aria-label="Đổi màu"
                    className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <span
                      className="w-4 h-4 rounded-full"
                      style={{ backgroundColor: color }}
                    />
                  </button>
                ) : (
                  <span
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{ backgroundColor: color }}
                  />
                )}

                <input
                  type="text"
                  size={1}
                  value={editingNames[m.id] ?? m.ten}
                  maxLength={kind === 'tk' ? 40 : 30}
                  onChange={(e) =>
                    setEditingNames((p) => ({ ...p, [m.id]: e.target.value }))
                  }
                  onBlur={() =>
                    handleRename(kind, m, editingNames[m.id] ?? m.ten)
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                  }}
                  className={`flex-1 min-w-0 w-full text-[14.5px] sm:text-[15px] font-bold bg-transparent px-1 h-8 rounded-lg focus:outline-none focus:bg-white dark:focus:bg-slate-800 ${
                    isHiddenMain
                      ? 'line-through opacity-50 text-slate-400'
                      : 'text-slate-900 dark:text-white'
                  }`}
                />

                {kind === 'tk' && typeMeta && (
                  <button
                    type="button"
                    onClick={() => handleCycleAccType(m as Account)}
                    className="h-7 px-2 rounded-lg text-[12.5px] sm:text-[13px] font-bold text-white shrink-0 cursor-pointer"
                    style={{ backgroundColor: typeMeta.color }}
                  >
                    {typeMeta.label}
                  </button>
                )}

                <div className="flex items-center gap-0.5 shrink-0">
                  {!kids.length && mainIdx > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const prevMain = mains[mainIdx - 1];
                        const pk = (
                          kind === 'tk'
                            ? D.tk.filter((a) => a.parent_id === prevMain.id)
                            : D.dm.filter((d) => d.parent_id === prevMain.id)
                        ).sort(byTT);
                        handleMove(
                          kind,
                          m,
                          prevMain.id,
                          pk.length ? pk[pk.length - 1].id : ''
                        );
                      }}
                      title="Thụt vào làm mục con của nhóm trên"
                      aria-label="Thụt vào"
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setAddingParentId(
                        addingParentId === m.id ? null : m.id
                      );
                      setNewSubName('');
                    }}
                    title="Thêm mục con"
                    aria-label="Thêm mục con"
                    className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                  {kind === 'dm' && isHiddenMain ? (
                    <button
                      type="button"
                      onClick={() => handleToggleHide(kind, m, false)}
                      aria-label="Hiện"
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                  ) : !kids.length && !isUsedMain ? (
                    <button
                      type="button"
                      onClick={() => handleDelete(kind, m)}
                      aria-label="Xóa"
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  ) : kind === 'dm' ? (
                    <button
                      type="button"
                      onClick={() => handleToggleHide(kind, m, true)}
                      aria-label="Ẩn"
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <EyeOff className="w-3.5 h-3.5" />
                    </button>
                  ) : null}
                </div>
              </div>

              {/* Sub-items */}
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {kids.map((k) => {
                  const isHidden =
                    kind === 'tk'
                      ? (k as Account).trang_thai === 'an'
                      : !!(k as Category).an;
                  const isUsed =
                    kind === 'tk'
                      ? usedTk(D, q, k.id)
                      : usedDm(D, q, k.id);

                  const isDraggingThisSub =
                    dragState?.level === 'sub' && dragState.id === k.id;
                  const isOverThisSub =
                    dragState?.level === 'sub' &&
                    dragState.overId === k.id &&
                    dragState.id !== k.id;

                  return (
                    <div
                      key={k.id}
                      data-drag-sub={k.id}
                      data-drag-parent={m.id}
                      className={`px-2 sm:px-3 py-1 pl-4 sm:pl-6 flex items-center gap-1.5 transition-opacity ${
                        isDraggingThisSub ? 'opacity-45 bg-rose-50/60 dark:bg-rose-950/20' : ''
                      } ${
                        isOverThisSub && dragState?.pos === 'before'
                          ? 'border-t-2 border-t-[#EF5350]'
                          : isOverThisSub && dragState?.pos === 'after'
                          ? 'border-b-2 border-b-[#EF5350]'
                          : ''
                      }`}
                    >
                      <button
                        type="button"
                        onPointerDown={(e) =>
                          startDrag(
                            e,
                            {
                              kind,
                              scopeLoai: loai,
                              level: 'sub',
                              id: k.id,
                              sourceParentId: m.id,
                              targetParentId: m.id,
                              overId: k.id,
                              pos: 'after',
                            },
                            k
                          )
                        }
                        aria-label="Kéo để sắp xếp"
                        className="w-7 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 touch-none cursor-grab active:cursor-grabbing shrink-0"
                      >
                        <GripVertical className="w-4 h-4" />
                      </button>

                      <input
                        type="text"
                        size={1}
                        value={editingNames[k.id] ?? k.ten}
                        maxLength={kind === 'tk' ? 40 : 30}
                        onChange={(e) =>
                          setEditingNames((p) => ({
                            ...p,
                            [k.id]: e.target.value,
                          }))
                        }
                        onBlur={() =>
                          handleRename(kind, k, editingNames[k.id] ?? k.ten)
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter')
                            (e.target as HTMLInputElement).blur();
                        }}
                        className={`flex-1 min-w-0 w-full text-[15px] font-medium bg-transparent px-1 h-8 rounded-lg focus:outline-none focus:bg-slate-50 dark:focus:bg-slate-800 ${
                          isHidden
                            ? 'line-through opacity-50 text-slate-400'
                            : 'text-slate-800 dark:text-slate-100'
                        }`}
                      />

                      {kind === 'tk' && (
                        <button
                          type="button"
                          onClick={() => handleToggleCurrency(k as Account)}
                          className={`h-7 px-2.5 rounded-md text-[13px] font-bold border cursor-pointer shrink-0 ${
                            (k as Account).tien_te === 'USD'
                              ? 'border-amber-400 text-amber-600 dark:text-amber-400'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {(k as Account).tien_te}
                        </button>
                      )}

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            handleMove(kind, k, '', k.parent_id || '')
                          }
                          title="Đưa ra thành nhóm chính"
                          aria-label="Đưa ra"
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                        </button>
                        {isHidden ? (
                          <button
                            type="button"
                            onClick={() => handleToggleHide(kind, k, false)}
                            aria-label="Hiện"
                            className="w-7 h-7 rounded-lg flex items-center justify-center text-teal-600 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                        ) : !isUsed ? (
                          <button
                            type="button"
                            onClick={() => handleDelete(kind, k)}
                            aria-label="Xóa"
                            className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleToggleHide(kind, k, true)}
                            aria-label="Ẩn"
                            className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 cursor-pointer"
                          >
                            <EyeOff className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}

                {addingParentId === m.id && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (handleCreateItem(kind, loai, m.id, newSubName)) {
                        setNewSubName('');
                        setAddingParentId(null);
                      }
                    }}
                    className="px-2.5 sm:px-3 py-2 pl-6 sm:pl-8 flex items-center gap-2 bg-slate-50/60 dark:bg-slate-900/30"
                  >
                    <input
                      type="text"
                      autoFocus
                      value={newSubName}
                      onChange={(e) => setNewSubName(e.target.value)}
                      placeholder="Tên mục con mới..."
                      maxLength={40}
                      className="flex-1 min-w-0 w-full h-8 px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:border-[#EF5350]"
                    />
                    <button
                      type="submit"
                      className="h-8 px-3 rounded-lg bg-[#EF5350] text-white text-[13px] font-semibold shrink-0 cursor-pointer"
                    >
                      Thêm
                    </button>
                  </form>
                )}
              </div>
            </div>
          );
        })}

        {/* System Categories */}
        {sysCats.length > 0 && (
          <div className="bg-white dark:bg-[#182026] rounded-2xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
            {sysCats.map((sc) => (
              <div
                key={sc.id}
                className="px-3.5 py-1.5 flex items-center gap-2.5 text-[15px] text-slate-500"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{sc.ten} (hệ thống)</span>
              </div>
            ))}
          </div>
        )}

        {/* Add Main Group */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (handleCreateItem(kind, loai, '', newMainName)) {
              setNewMainName('');
            }
          }}
          className="bg-white dark:bg-[#182026] rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-1.5 flex items-center gap-2"
        >
          <input
            type="text"
            value={newMainName}
            onChange={(e) => setNewMainName(e.target.value)}
            placeholder={
              kind === 'tk'
                ? '+ Thêm nhóm tài khoản chính...'
                : `+ Thêm nhóm ${loai === 'chi' ? 'Chi' : 'Thu'} mới...`
            }
            maxLength={40}
            className="flex-1 min-w-0 w-full h-9 px-3 text-[15px] bg-transparent focus:outline-none text-slate-900 dark:text-white"
          />
          <button
            type="submit"
            disabled={!newMainName.trim()}
            className="h-9 px-3.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[13px] font-semibold shrink-0 disabled:opacity-40 cursor-pointer"
          >
            Thêm
          </button>
        </form>
      </div>
    );
  };

  return (
    <div className="flex flex-col h-full">
      {/* Header + Sub-tabs */}
      <div className="bg-white dark:bg-[#182026] border-b border-slate-200 dark:border-slate-800 px-3 sm:px-4 pt-2 pb-1.5 space-y-1.5">
        <div className="flex items-center justify-between">
          <h1 className="text-base font-bold text-slate-900 dark:text-white">
            Cài đặt & Danh mục
          </h1>
          <span className="text-[13px] text-slate-400">
            {D.me.ten} · {isDemo ? 'Dữ liệu mẫu' : `v${D.ver || '2.3'}`}
          </span>
        </div>

        <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900">
          {(
            [
              ['tk', 'Tài khoản'],
              ['chi', 'Mục Chi'],
              ['thu', 'Mục Thu'],
              ['kh', 'Khác'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => {
                setSection(k);
                setAddingParentId(null);
              }}
              className={`h-9 px-1 rounded-lg text-[12.5px] sm:text-[13px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                section === k
                  ? 'bg-white dark:bg-[#182026] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden p-2 sm:p-3.5 pb-24 lg:pb-8">
        <div className="max-w-3xl mx-auto">
          {section === 'tk' && renderTreeSection('tk', 'chi')}
          {section === 'chi' && renderTreeSection('dm', 'chi')}
          {section === 'thu' && renderTreeSection('dm', 'thu')}

          {section === 'kh' && (
            <div className="space-y-2">
              {/* Profile & USD Rate */}
              <div className="bg-white dark:bg-[#182026] rounded-2xl border border-slate-200 dark:border-slate-800 p-2.5 sm:p-3 space-y-2">
                <h2 className="text-[15px] font-bold text-slate-900 dark:text-white">
                  Cá nhân & Tỷ giá
                </h2>

                <div className="flex items-center gap-2">
                  <div className="flex-1 min-w-0">
                    <label className="block text-[13px] text-slate-500 mb-1">
                      Tên hiển thị của tôi
                    </label>
                    <input
                      type="text"
                      maxLength={30}
                      value={myName}
                      onChange={(e) => setMyName(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[15px]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      myName.trim() && onSaveUserRename(myName.trim())
                    }
                    className="h-10 px-4 mt-5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[13px] font-semibold shrink-0 cursor-pointer"
                  >
                    Lưu tên
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex-1 min-w-0">
                    <label className="block text-[13px] text-slate-500 mb-1">
                      Tỷ giá USD (kVND / 1 USD)
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={rateInput}
                      onChange={(e) => setRateInput(e.target.value)}
                      placeholder="25.5"
                      className="font-num w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[15px]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const n = numRaw(rateInput);
                      if (isFinite(n) && n > 0) onSaveUsdRate(n);
                      else onToast('Tỷ giá phải lớn hơn 0.', 'er');
                    }}
                    className="h-10 px-4 mt-5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[13px] font-semibold shrink-0 cursor-pointer"
                  >
                    Lưu tỷ giá
                  </button>
                </div>
              </div>

              {/* Theme Switcher */}
              <div className="bg-white dark:bg-[#182026] rounded-2xl border border-slate-200 dark:border-slate-800 p-2.5 sm:p-3 space-y-2">
                <h2 className="text-[15px] font-bold text-slate-900 dark:text-white">
                  Giao diện hiển thị
                </h2>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['system', 'Hệ thống', Monitor],
                      ['light', 'Sáng', Sun],
                      ['dark', 'Tối', Moon],
                    ] as const
                  ).map(([t, label, Icon]) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => onThemeChange(t)}
                      className={`h-10 rounded-xl border text-[13px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                        theme === t
                          ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white'
                          : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Secret Link & Sync */}
              <div className="bg-white dark:bg-[#182026] rounded-2xl border border-slate-200 dark:border-slate-800 p-2.5 sm:p-3 space-y-2">
                <h2 className="text-[15px] font-bold text-slate-900 dark:text-white">
                  Link riêng & Đồng bộ
                </h2>

                <input
                  type="text"
                  readOnly
                  value={personalLink}
                  onFocus={(e) => e.target.select()}
                  className="font-num w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[13px] text-slate-600 dark:text-slate-300"
                />

                {!isDemo ? (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(personalLink);
                          setCopied(true);
                          onToast('Đã sao chép link riêng.', 'ok');
                          setTimeout(() => setCopied(false), 2000);
                        } catch {
                          onToast('Hãy chọn ô trên và sao chép thủ công.');
                        }
                      }}
                      className="h-10 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-[13px] font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      {copied ? (
                        <Check className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                      Sao chép link
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (
                          window.confirm(
                            'Đổi mã sẽ làm link cũ vô hiệu trên mọi thiết bị. Tiếp tục?'
                          )
                        ) {
                          onResetKey();
                        }
                      }}
                      className="h-10 px-4 rounded-xl border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 text-[13px] font-semibold cursor-pointer"
                    >
                      Đổi mã bí mật
                    </button>

                    <button
                      type="button"
                      onClick={onFlushNow}
                      className="h-10 px-4 rounded-xl bg-teal-700 text-white text-[13px] font-semibold flex items-center gap-1.5 ml-auto cursor-pointer"
                    >
                      <RefreshCw className="w-4 h-4" />
                      Đồng bộ ({q.length} chờ)
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-3 pt-1">
                    <span className="text-[13px] text-slate-500">
                      Bạn đang xem thử bằng dữ liệu mẫu cục bộ.
                    </span>
                    <button
                      type="button"
                      onClick={onExitDemo}
                      className="h-9 px-3.5 rounded-xl bg-[#EF5350] text-white text-[13px] font-semibold cursor-pointer"
                    >
                      Nhập link thật
                    </button>
                  </div>
                )}

                <p className="text-[13px] text-slate-400">
                  Không chia sẻ link riêng này.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
