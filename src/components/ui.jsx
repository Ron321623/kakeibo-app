import { yen } from '../lib/money.js';
import { addMonths, ymLabel } from '../lib/date.js';

export function MonthNav({ ym, onChange }) {
  return (
    <div className="month-nav">
      <button type="button" className="btn small" onClick={() => onChange(addMonths(ym, -1))}>‹ 前月</button>
      <strong>{ymLabel(ym)}</strong>
      <button type="button" className="btn small" onClick={() => onChange(addMonths(ym, 1))}>翌月 ›</button>
    </div>
  );
}

export function Amount({ value, signed, className = '' }) {
  const cls = value < 0 ? 'neg' : value > 0 && signed ? 'pos' : '';
  const txt = signed && value > 0 ? `+${yen(value)}` : yen(value);
  return <span className={`amount ${cls} ${className}`}>{txt}</span>;
}

export function payLabel(data, tx) {
  if (tx.cardId) return data.cards.find((c) => c.id === tx.cardId)?.name ?? '不明なカード';
  return data.accounts.find((a) => a.id === tx.accountId)?.name ?? '';
}
export function accName(data, id) {
  return data.accounts.find((a) => a.id === id)?.name ?? '—';
}
