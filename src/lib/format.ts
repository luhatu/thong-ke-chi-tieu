export const r1 = (x: number) => Math.round(x * 1000) / 1000;
export const r2 = (x: number) => Math.round(x * 100) / 100;

const nf1 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });
const nfd = new Intl.NumberFormat('en-US');

export const fmt = (n: number) => nf1.format(n);
export const fmtInt = (n: number) => nfd.format(Math.round(n) || 0);
export const dong = (n: number) => nfd.format(Math.round(n * 1000)) + 'đ';

export function numRaw(s: string | number): number {
  let str = String(s).trim().replace(/\s/g, '');
  if (!str) return NaN;
  if (str.indexOf('.') >= 0 || /^-?\d{1,3}(,\d{3})+$/.test(str)) {
    str = str.replace(/,/g, '');
  } else {
    str = str.replace(',', '.');
  }
  return parseFloat(str);
}

export const nid = (p: string) =>
  p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export const today = () =>
  new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);

export const vnDay = (iso: string) =>
  new Date(Date.parse(iso) + 7 * 3600e3).toISOString().slice(0, 10);

export const dmy = (d: string) => d.slice(8) + '/' + d.slice(5, 7);

export const dateShort = (d: string) =>
  d.slice(8) + '/' + d.slice(5, 7) + (d.slice(0, 4) === today().slice(0, 4) ? '' : '/' + d.slice(2, 4));

const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
export function dayLabel(d: string): string {
  const t = today();
  if (d === t) return 'Hôm nay';
  const y = new Date(Date.parse(t) - 864e5).toISOString().slice(0, 10);
  if (d === y) return 'Hôm qua';
  return WD[new Date(Date.parse(d)).getUTCDay()] + ', ' + dmy(d);
}

export const signed = (n: number) =>
  (n > 0 ? '+' : n < 0 ? '−' : '') + fmt(Math.abs(n));

export const CAT_PALETTE = [
  '#C2410C', // 0 Cam đất
  '#CA8A04', // 1 Vàng hổ phách
  '#65A30D', // 2 Xanh olive
  '#059669', // 3 Ngọc lục bảo
  '#DB2777', // 4 Hồng cánh sen
  '#7C3AED', // 5 Tím violet
  '#0284C7', // 6 Xanh dương
  '#57534E', // 7 Xám đá
];

export const ACC_TYPE_META = [
  { key: 'tien', label: 'Tiền', color: '#0E7490', bgClass: 'bg-cyan-50 text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300' },
  { key: 'tiet_kiem', label: 'Tiết kiệm', color: '#1D4ED8', bgClass: 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300' },
  { key: 'dau_tu', label: 'Đầu tư', color: '#6D28D9', bgClass: 'bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300' },
  { key: 'no', label: 'Nợ', color: '#DC2626', bgClass: 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300' },
] as const;

export function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + delta, 1)).toISOString().slice(0, 7);
}

export function monthEndDate(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

export interface DynamicAxis {
  posMax: number;
  negMax: number;
  posRatio: number;
  negRatio: number;
  posHalfTick: number;
  negHalfTick: number;
}

export function niceAxisMax(rawMax: number): number {
  if (!(rawMax > 0)) return 1000;
  if (rawMax < 2) return 2;
  const exp = Math.floor(Math.log10(rawMax));
  const base = Math.pow(10, exp);
  const frac = rawMax / base;
  const niceFrac =
    frac <= 1.2
      ? 1.2
      : frac <= 1.5
      ? 1.5
      : frac <= 2
      ? 2
      : frac <= 2.5
      ? 2.5
      : frac <= 3
      ? 3
      : frac <= 4
      ? 4
      : frac <= 5
      ? 5
      : frac <= 6
      ? 6
      : frac <= 7
      ? 7
      : frac <= 8
      ? 8
      : frac <= 9
      ? 9
      : 10;
  return niceFrac * base;
}

export function computeDynamicAxis(
  bars: { pos: number; neg: number }[]
): DynamicAxis {
  const rawPosMax = Math.max(...bars.map((b) => b.pos), 0);
  const rawNegMax = Math.max(...bars.map((b) => b.neg), 0);

  if (!(rawPosMax > 0) && !(rawNegMax > 0)) {
    return {
      posMax: 1000,
      negMax: 1000,
      posRatio: 0.5,
      negRatio: 0.5,
      posHalfTick: 500,
      negHalfTick: 500,
    };
  }

  const posMax = rawPosMax > 0 ? niceAxisMax(rawPosMax) : 0;
  const negMax = rawNegMax > 0 ? niceAxisMax(rawNegMax) : 0;
  const total = posMax + negMax;

  return {
    posMax,
    negMax,
    posRatio: total > 0 ? posMax / total : 0.5,
    negRatio: total > 0 ? negMax / total : 0.5,
    posHalfTick: Math.round(posMax / 2),
    negHalfTick: Math.round(negMax / 2),
  };
}

/**
 * Scales a chart's Y-axis bounds by yZoom without changing X-axis or the 0-line ratio.
 */
export function scaleDynamicAxis(
  base: DynamicAxis,
  yZoom: number
): DynamicAxis {
  if (!Number.isFinite(yZoom) || Math.abs(yZoom - 1) < 0.04) return base;
  const z = Math.min(25, Math.max(0.5, yZoom));
  const roundBound = (v: number) => {
    if (!(v > 0)) return 0;
    const raw = v / z;
    return raw >= 100 ? Math.round(raw) : Math.round(raw * 10) / 10;
  };
  const posMax = roundBound(base.posMax);
  const negMax = roundBound(base.negMax);
  return {
    posMax,
    negMax,
    posRatio: base.posRatio,
    negRatio: base.negRatio,
    posHalfTick: posMax >= 100 ? Math.round(posMax / 2) : Math.round((posMax / 2) * 10) / 10,
    negHalfTick: negMax >= 100 ? Math.round(negMax / 2) : Math.round((negMax / 2) * 10) / 10,
  };
}

/**
 * Formats Y-axis tick values. If maxAbs of the axis has 7+ digits (>= 1,000,000),
 * formats ALL ticks on that axis using shared E6 / E9 notation (e.g. 6.8E6, 3.4E6).
 */
export function formatAxisTick(val: number, maxAbs: number): string {
  const abs = Math.abs(val);
  if (abs === 0) return '0';
  if (maxAbs >= 1_000_000_000) {
    const s = (abs / 1_000_000_000).toFixed(2).replace(/\.?0+$/, '');
    return `${s}E9`;
  }
  if (maxAbs >= 1_000_000) {
    const s = (abs / 1_000_000).toFixed(2).replace(/\.?0+$/, '');
    return `${s}E6`;
  }
  if (maxAbs < 10) {
    return nf1.format(Math.round(abs * 10) / 10);
  }
  return fmtInt(abs);
}
