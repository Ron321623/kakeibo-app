import { useState } from 'react';
import { categoryTotals, dailyTotals, judgmentTotals, monthOverview } from '../lib/calc.js';
import { sumInts, yen } from '../lib/money.js';
import { mdLabel } from '../lib/date.js';
import { Amount, MonthNav } from './ui.jsx';

function DailyChart({ days, today }) {
  const [hover, setHover] = useState(null);
  const max = Math.max(1, ...days.map((d) => d.total));
  const W = 320, H = 140, padL = 4, padB = 18, gap = 2;
  const bw = (W - padL) / days.length;
  const h = (v) => ((H - padB - 6) * v) / max;
  const shown = hover ?? null;
  return (
    <div className="chart-wrap">
      <div className="chart-tip">{shown ? `${mdLabel(shown.date)}  ${yen(shown.total)}` : `最大 ${yen(max === 1 ? 0 : max)}／日`}</div>
      <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label="日別の支出" onMouseLeave={() => setHover(null)}>
        <line x1={padL} x2={W} y1={H - padB} y2={H - padB} className="axis" />
        {days.map((d, i) => {
          const x = padL + i * bw;
          const bh = h(d.total);
          const isToday = d.date === today;
          return (
            <g key={d.date} onMouseEnter={() => setHover(d)} onClick={() => setHover(d)}>
              <rect x={x} y={0} width={bw} height={H} fill="transparent" />
              {d.total > 0 && (
                <path className={`bar${isToday ? ' today' : ''}${hover?.date === d.date ? ' hl' : ''}`}
                  d={roundTop(x + gap / 2, H - padB - bh, bw - gap, bh, Math.min(4, (bw - gap) / 2, bh))} />
              )}
              {(i === 0 || (i + 1) % 5 === 0) && <text x={x + bw / 2} y={H - 4} className="tick" textAnchor="middle">{i + 1}</text>}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
function roundTop(x, y, w, h, r) {
  return `M${x},${y + h} L${x},${y + r} Q${x},${y} ${x + r},${y} L${x + w - r},${y} Q${x + w},${y} ${x + w},${y + r} L${x + w},${y + h} Z`;
}

export default function Stats({ data, ym, setYm, today }) {
  const cats = categoryTotals(data, ym);
  const judg = judgmentTotals(data, ym);
  const days = dailyTotals(data, ym);
  const ov = monthOverview(data, ym);
  const maxCat = Math.max(1, ...cats.rows.map((r) => r.total));
  const sorted = [...cats.rows].sort((a, b) => b.total - a.total);

  return (
    <div className="stats">
      <MonthNav ym={ym} onChange={setYm} />
      <section className="card block">
        <h2>使った分（本人負担）</h2>
        <div className="big"><Amount value={ov.spending} /></div>
        <dl className="overview">
          <dt>予定から記録した支出</dt><dd>{yen(ov.plannedExpense)}</dd>
          <dt>他の人の負担分（相殺）</dt><dd>{yen(ov.coveredByOthers)}</dd>
          <dt>収入（相殺・精算入金を除く）</dt><dd>{yen(ov.income)}</dd>
          <dt>相殺分の入金</dt><dd>{yen(ov.offsetIncome)}</dd>
          <dt>精算の入金</dt><dd>{yen(ov.reimburseIncome)}</dd>
          <dt>立替</dt><dd>{yen(ov.advance)}</dd>
          <dt>保留</dt><dd>{yen(ov.pending)}</dd>
          <dt>振替</dt><dd>{yen(ov.transfer)}</dd>
        </dl>
      </section>

      <section className="card block">
        <h2>日別の支出</h2>
        <DailyChart days={days} today={today} />
      </section>

      <section className="card block">
        <h2>カテゴリ別</h2>
        <ul className="hbars">
          {sorted.map((r) => (
            <li key={r.category} className={r.total === 0 ? 'zero' : ''}>
              <span className="hb-label">{r.category}</span>
              <span className="hb-track"><span className="hb-fill" style={{ width: `${(r.total * 100) / maxCat}%` }} /></span>
              <span className="hb-val">{yen(r.total)}<small>{r.count}件</small></span>
            </li>
          ))}
        </ul>
        <div className="subtotal"><span>カテゴリ合計</span><Amount value={sumInts(cats.rows, (r) => r.total)} /></div>
      </section>

      <section className="card block">
        <h2>判定別</h2>
        <ul className="judge-list">
          {judg.map((j) => (
            <li key={j.key} className={`j-${j.key}`}>
              <span className="badge">{j.label}</span>
              <span>{j.count}件</span>
              <Amount value={j.total} />
              <span className="muted">{ov.spending ? Math.round((j.total * 100) / ov.spending) : 0}%</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="card block">
        <h2>表（日別）</h2>
        <table className="table">
          <thead><tr><th>日付</th><th className="num">支出</th></tr></thead>
          <tbody>{days.filter((d) => d.total > 0).map((d) => <tr key={d.date}><td>{mdLabel(d.date)}</td><td className="num">{yen(d.total)}</td></tr>)}</tbody>
        </table>
      </section>
    </div>
  );
}
