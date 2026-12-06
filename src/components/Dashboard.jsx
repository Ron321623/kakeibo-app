import { homeSummary } from '../lib/calc.js';
import { signedYen } from '../lib/money.js';
import { ymLabel } from '../lib/date.js';
import { Amount } from './ui.jsx';

/** 見る専用ホーム: 残高 → 総資産 → 引き落とし → 今月の暮らし */
export default function Dashboard({ data, today }) {
  const h = homeSummary(data, today);
  const maxCat = Math.max(1, ...h.categories.map((c) => c.total));

  return (
    <div className="dashboard">
      <section className="balances">
        {h.balances.map((b) => (
          <div key={b.account.id} className="bal">
            <span className="bal-name">{b.account.name}</span>
            <Amount value={b.balance} className="bal-amt" />
          </div>
        ))}
      </section>

      <section className="card block total">
        <h2>総資産</h2>
        <div className="big"><Amount value={h.totalAssets} /></div>
      </section>

      <section className="balances withdrawals">
        {h.withdrawals.map((w) => (
          <div key={w.key} className="bal">
            <span className="bal-name">{w.label}</span>
            <Amount value={w.amount} className="bal-amt" />
          </div>
        ))}
      </section>

      <section className="card block spent">
        <h2>今月の暮らし</h2>
        <div className="big"><Amount value={h.spent} /></div>
        <div className="kv"><span>{ymLabel(h.prevYm)}</span><Amount value={h.prevSpent} /></div>
        <div className="kv"><span>差額</span><span className={`amount diff-amt ${h.diff > 0 ? 'neg' : h.diff < 0 ? 'pos' : ''}`}>{signedYen(h.diff)}</span></div>
        {h.categories.length > 0 && (
          <ul className="hbars">
            {h.categories.map((r) => (
              <li key={r.category}>
                <span className="hb-label">{r.category}</span>
                <span className="hb-track"><span className="hb-fill" style={{ width: `${(r.total * 100) / maxCat}%` }} /></span>
                <span className="hb-val">{r.total.toLocaleString('ja-JP')}円</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
