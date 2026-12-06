import { useState } from 'react';
import { ownShare, isSpending, monthSpending } from '../lib/calc.js';
import { sumInts, yen } from '../lib/money.js';
import { mdLabel, ymOf } from '../lib/date.js';
import { TYPE_LABELS, JUDGMENTS } from '../lib/schema.js';
import { Amount, MonthNav, payLabel, accName } from './ui.jsx';

/** 一覧での表示額: 残高の向きが分かるように符号付き */
function displayAmount(t) {
  if (t.type === 'income') return t.amount;
  if (t.type === 'adjust') return t.direction === 'in' ? t.amount : -t.amount;
  if (t.type === 'transfer' || t.type === 'receivable') return t.amount;
  return -t.amount;
}
function subLine(data, t) {
  switch (t.type) {
    case 'expense': return [t.category, JUDGMENTS[t.judgment], payLabel(data, t), t.coveredAmount ? `本人負担${yen(ownShare(t))}` : '', t.planId ? '予定' : ''].filter(Boolean).join('・');
    case 'advance':
    case 'pending': return [t.category, payLabel(data, t), t.settlementId ? data.settlements.find((s) => s.id === t.settlementId)?.title : ''].filter(Boolean).join('・');
    case 'income': return [accName(data, t.accountId), t.offsetForId ? '相殺分' : '', t.settlementId ? '精算入金' : ''].filter(Boolean).join('・');
    case 'transfer': return `${accName(data, t.fromAccountId)} → ${accName(data, t.toAccountId)}`;
    case 'receivable': return `${t.status === 'received' ? '受取済' : '未収'}${t.expectedDate ? `・予定${mdLabel(t.expectedDate)}` : ''}`;
    case 'adjust': return `${accName(data, t.accountId)}${t.reconcile ? '・照合' : ''}`;
    default: return '';
  }
}

export default function TxList({ data, ym, setYm, onEditTx }) {
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const items = data.transactions
    .filter((t) => ymOf(t.date) === ym)
    .filter((t) => filter === 'all' || t.type === filter)
    .filter((t) => !q || `${t.desc} ${t.note} ${t.category || ''}`.includes(q))
    .sort((a, b) => (a.date === b.date ? (b.createdAt || '').localeCompare(a.createdAt || '') : a.date < b.date ? 1 : -1));
  const byDay = new Map();
  for (const t of items) {
    if (!byDay.has(t.date)) byDay.set(t.date, []);
    byDay.get(t.date).push(t);
  }
  const month = monthSpending(data, ym);

  return (
    <div className="tx-list">
      <MonthNav ym={ym} onChange={setYm} />
      <div className="card kv-row">
        <div className="kv"><span>今月の支出（本人負担・再計算）</span><Amount value={month.total} /></div>
        <div className="kv"><span>件数</span><span>{month.items.length}件</span></div>
      </div>
      <div className="filters">
        <select value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="all">すべての種類</option>
          {Object.entries(TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <input type="search" placeholder="検索" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {items.length === 0 && <p className="muted center">この月の記録はありません</p>}
      {[...byDay.entries()].map(([date, txs]) => (
        <section key={date} className="card day">
          <div className="day-head">
            <strong>{mdLabel(date)}</strong>
            <span className="muted">支出 {yen(sumInts(txs.filter(isSpending), ownShare))}</span>
          </div>
          <ul className="rows">
            {txs.map((t) => (
              <li key={t.id} onClick={() => onEditTx(t)}>
                <span className={`badge t-${t.type}`}>{TYPE_LABELS[t.type]}</span>
                <span className="r-desc">{t.desc}<small>{subLine(data, t)}</small></span>
                <Amount value={displayAmount(t)} signed={t.type === 'income' || (t.type === 'adjust' && t.direction === 'in')} className={t.type === 'transfer' || t.type === 'receivable' ? 'neutral' : ''} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
