import { useEffect, useState } from 'react';
import { parseYen, yen } from '../lib/money.js';
import { addMonths, ymLabel } from '../lib/date.js';

export function Modal({ title, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="閉じる">×</button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

/** group=true のときはボタン群用に div（label 内のボタンは誤タップの原因になる） */
export function Field({ label, children, hint, error, group }) {
  const Tag = group ? 'div' : 'label';
  return (
    <Tag className={`field${error ? ' has-error' : ''}`} {...(group ? { role: 'group', 'aria-label': label } : {})}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
      {error && <span className="field-error">{error}</span>}
    </Tag>
  );
}

/** 金額入力。文字列で持ち、親には文字列を返す（parseYen で検証） */
export function YenInput({ value, onChange, placeholder = '0', autoFocus, allowNegative }) {
  const n = parseYen(value);
  const invalid = value !== '' && (Number.isNaN(n) || (!allowNegative && n < 0));
  return (
    <div className={`yen-input${invalid ? ' invalid' : ''}`}>
      <input
        type="text"
        inputMode={allowNegative ? 'text' : 'numeric'}
        value={value}
        placeholder={placeholder}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)}
      />
      <span>円</span>
    </div>
  );
}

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

export function Collapse({ summary, children, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="collapse">
      <button type="button" className="link-btn" onClick={() => setOpen(!open)}>
        {open ? '▾' : '▸'} {summary}
      </button>
      {open && <div className="collapse-body">{children}</div>}
    </div>
  );
}

/** 支払い手段セレクト: 値は 'a:<口座id>' / 'c:<カードid>' */
export function PaySelect({ data, value, onChange, allowCard = true }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">選択してください</option>
      <optgroup label="口座（即時に残高から引く）">
        {data.accounts.filter((a) => a.active || `a:${a.id}` === value).map((a) => (
          <option key={a.id} value={`a:${a.id}`}>{a.name}</option>
        ))}
      </optgroup>
      {allowCard && data.cards.length > 0 && (
        <optgroup label="カード（クレジットモード）">
          {data.cards.map((c) => <option key={c.id} value={`c:${c.id}`}>{c.name}</option>)}
        </optgroup>
      )}
    </select>
  );
}

export function AccountSelect({ data, value, onChange, allowEmpty, emptyLabel = '（なし）' }) {
  return (
    <select value={value || ''} onChange={(e) => onChange(e.target.value)}>
      {allowEmpty ? <option value="">{emptyLabel}</option> : <option value="" disabled>選択してください</option>}
      {data.accounts.filter((a) => a.active || a.id === value).map((a) => (
        <option key={a.id} value={a.id}>{a.name}</option>
      ))}
    </select>
  );
}

export function payLabel(data, tx) {
  if (tx.cardId) return data.cards.find((c) => c.id === tx.cardId)?.name ?? '不明なカード';
  return data.accounts.find((a) => a.id === tx.accountId)?.name ?? '';
}
export function accName(data, id) {
  return data.accounts.find((a) => a.id === id)?.name ?? '—';
}
