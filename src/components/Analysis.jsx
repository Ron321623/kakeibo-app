import { useState } from 'react';
import { categoryComparison, categoryItems, monthlyTrend, ownShare } from '../lib/calc.js';
import { sumInts } from '../lib/money.js';
import { addMonths, mdLabel, ymLabel, ymOf } from '../lib/date.js';
import { PageHead, PALETTE, Sheet, fmt, payLabel, signedNum } from './ui.jsx';

function Trend({ months }) {
  const max = Math.max(1, ...months.map((m) => m.total));
  return (
    <div className="trend">
      {months.map((m, i) => (
        <div key={m.ym} className="trend-col">
          <span className="trend-val">{fmt(m.total)}</span>
          <span className="trend-bar" style={{ height: `${Math.max(2, (m.total * 100) / max)}%`, background: PALETTE[i % PALETTE.length] }} />
          <span className="trend-month">{Number(m.ym.slice(5))}月</span>
        </div>
      ))}
    </div>
  );
}

function ItemList({ data, items }) {
  if (items.length === 0) return <p className="empty">支出はありません</p>;
  return (
    <ul className="items">
      {items.map((t) => (
        <li key={t.id}>
          <span className="it-date">{mdLabel(t.date)}</span>
          <span className="it-desc">{t.desc || '（内容なし）'}<small>{payLabel(data, t)}{t.coveredAmount ? `・総額${fmt(t.amount)}` : ''}</small></span>
          <span className="it-amt">{fmt(ownShare(t))}</span>
        </li>
      ))}
    </ul>
  );
}

/** 分析: カテゴリ別（今月 vs 先月）と月ごとの推移。カテゴリをタップで明細 */
export default function Analysis({ data, today }) {
  const ym = ymOf(today);
  const prevYm = addMonths(ym, -1);
  const rows = categoryComparison(data, ym);
  const months = monthlyTrend(data, ym, 6);
  const max = Math.max(1, ...rows.flatMap((r) => [r.current, r.previous]));
  const [open, setOpen] = useState(null);

  const cur = open ? categoryItems(data, ym, open) : [];
  const prev = open ? categoryItems(data, prevYm, open) : [];

  return (
    <div className="analysis">
      <PageHead title="分析" sub="カテゴリを自分で見て分析する" />

      <h2 className="sec-title">カテゴリ別（今月 vs 先月）</h2>
      <section className="panel cmp-list">
        {rows.length === 0 && <p className="empty">今月・先月の支出はありません</p>}
        {rows.map((r, i) => (
          <button key={r.category} type="button" className="cmp" onClick={() => setOpen(r.category)}>
            <div className="cmp-head">
              <strong>{r.category}</strong>
              <span className={r.diff > 0 ? 'up' : r.diff < 0 ? 'down' : 'flat'}>前月比 {signedNum(r.diff)}</span>
            </div>
            <div className="cmp-line">
              <span className="cmp-lab">今月</span>
              <span className="track"><span className="fill" style={{ width: `${(r.current * 100) / max}%`, background: PALETTE[i % PALETTE.length] }} /></span>
              <span className="cmp-amt">{fmt(r.current)}</span>
            </div>
            <div className="cmp-line prev">
              <span className="cmp-lab">先月</span>
              <span className="track"><span className="fill" style={{ width: `${(r.previous * 100) / max}%` }} /></span>
              <span className="cmp-amt">{fmt(r.previous)}</span>
            </div>
          </button>
        ))}
      </section>

      <h2 className="sec-title">月ごとの推移（使った分）</h2>
      <section className="panel">
        <Trend months={months} />
      </section>

      <p className="foot-note">※ カテゴリをタップすると明細一覧が見れる</p>

      {open && (
        <Sheet title={open} onClose={() => setOpen(null)}>
          <div className="sheet-sec">
            <div className="sheet-sec-head"><span>{ymLabel(ym)}</span><strong>{fmt(sumInts(cur, ownShare))}</strong></div>
            <ItemList data={data} items={cur} />
          </div>
          <div className="sheet-sec">
            <div className="sheet-sec-head"><span>{ymLabel(prevYm)}</span><strong>{fmt(sumInts(prev, ownShare))}</strong></div>
            <ItemList data={data} items={prev} />
          </div>
        </Sheet>
      )}
    </div>
  );
}
