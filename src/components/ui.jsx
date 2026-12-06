import { useEffect } from 'react';

/** モックの表記: ¥466,456 / -¥1,234 */
export function fmt(n) {
  if (!Number.isFinite(n)) return '—';
  return `${n < 0 ? '-' : ''}¥${Math.abs(n).toLocaleString('ja-JP')}`;
}
/** 符号付きの数字だけ: +37,209 / −37,749 */
export function signedNum(n) {
  return `${n > 0 ? '+' : n < 0 ? '−' : '±'}${Math.abs(n).toLocaleString('ja-JP')}`;
}

/** カテゴリ等の順番に使うアクセント色（モックの順） */
export const PALETTE = ['var(--pink)', 'var(--orange)', 'var(--yellow)', 'var(--blue)', 'var(--cyan)', 'var(--purple)', 'var(--green)', 'var(--red)'];

export function PageHead({ title, sub }) {
  return (
    <header className="page-head">
      <h1>{title}</h1>
      {sub && <p>{sub}</p>}
    </header>
  );
}

export function Sheet({ title, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [onClose]);
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button type="button" className="sheet-close" onClick={onClose} aria-label="閉じる">×</button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

export function payLabel(data, tx) {
  if (tx.cardId) return data.cards.find((c) => c.id === tx.cardId)?.name ?? '';
  return data.accounts.find((a) => a.id === tx.accountId)?.name ?? '';
}
