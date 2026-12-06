// 日付は端末ローカルの 'YYYY-MM-DD' 文字列で扱う（タイムゾーンずれ防止）
const pad = (n) => String(n).padStart(2, '0');

export function todayStr(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export const ymOf = (date) => (date || '').slice(0, 7);
export const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
export const isYm = (s) => typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);

export function addMonths(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${pad((t % 12) + 1)}`;
}
export function daysInMonth(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}
/** 指定月の day 日。月末を超えたら月末に丸める（例: 2月30日→2月28日） */
export function clampDay(ym, day) {
  return `${ym}-${pad(Math.min(day, daysInMonth(ym)))}`;
}
export function ymLabel(ym) {
  const [y, m] = ym.split('-').map(Number);
  return `${y}年${m}月`;
}
export function mdLabel(date) {
  if (!date) return '';
  const [, m, d] = date.split('-').map(Number);
  const w = '日月火水木金土'[new Date(date + 'T00:00:00').getDay()];
  return `${m}/${d}(${w})`;
}
