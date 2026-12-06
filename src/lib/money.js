// 金額はすべて整数円。浮動小数は一切使わない。

/** 入力文字列を整数円に変換。全角数字・カンマ・「円」を許容。不正なら NaN */
export function parseYen(input) {
  if (typeof input === 'number') return Number.isSafeInteger(input) ? input : NaN;
  if (input == null) return NaN;
  const s = String(input)
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[−ー－]/g, '-')
    .replace(/[,，\s円¥￥]/g, '');
  if (!/^-?\d+$/.test(s)) return NaN;
  const n = Number(s);
  return Number.isSafeInteger(n) ? n : NaN;
}

export function assertInt(n, label = '金額') {
  if (!Number.isSafeInteger(n)) throw new Error(`${label}が整数円ではありません: ${n}`);
  return n;
}

/** 整数のみを合計。非整数が混ざったら例外（検証可能性のため黙って丸めない） */
export function sumInts(items, f = (x) => x) {
  let s = 0;
  for (const it of items) s += assertInt(f(it));
  return assertInt(s, '合計');
}

/** 12,345円 / -12,345円 */
export function yen(n) {
  if (!Number.isFinite(n)) return '—';
  return `${n < 0 ? '-' : ''}${Math.abs(n).toLocaleString('ja-JP')}円`;
}

/** +12,345円 / -12,345円 / 0円 */
export function signedYen(n) {
  if (!Number.isFinite(n)) return '—';
  if (n === 0) return '0円';
  return `${n > 0 ? '+' : '-'}${Math.abs(n).toLocaleString('ja-JP')}円`;
}
