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
