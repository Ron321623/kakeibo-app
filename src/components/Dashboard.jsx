import { homeSummary } from '../lib/calc.js';
import { ymLabel } from '../lib/date.js';
import { PageHead, PALETTE, fmt } from './ui.jsx';

const BAL_COLORS = ['var(--pink)', 'var(--orange)', 'var(--yellow)', 'var(--cyan)'];

/** ホーム（見る専用） */
export default function Dashboard({ data, today }) {
  const h = homeSummary(data, today);
  // 引き落としはカードごとの今月/来月だけ（口座合計の2枚は出さない）
  const cards = h.withdrawals.filter((w) => !w.key.startsWith('acc-'));
  const max = Math.max(1, ...h.categories.map((c) => c.total));
  const diff = h.diff;

  return (
    <div className="home">
      <PageHead title="ホーム" sub={`${ymLabel(h.ym)}のお金`} />

      <section className="tiles tiles-3">
        {h.balances.map((b, i) => (
          <div key={b.account.id} className="tile">
            <span className="tile-label">{b.account.name}</span>
            <span className="tile-amt" style={{ color: BAL_COLORS[i % BAL_COLORS.length] }}>{fmt(b.balance)}</span>
          </div>
        ))}
      </section>

      <section className="panel">
        <span className="panel-label">総資産（引き落とし分を引いた後）</span>
        <span className="hero-amt" style={{ color: 'var(--yellow)' }}>{fmt(h.totalAssets)}</span>
      </section>

      <h2 className="sec-title">引き落とし予定</h2>
      <section className="tiles tiles-2">
        {cards.map((w) => (
          <div key={w.key} className="tile">
            <span className="tile-label">{w.label}</span>
            <span className="tile-amt">{fmt(w.amount)}</span>
          </div>
        ))}
      </section>

      <section className="panel spent-panel">
        <span className="panel-label">今月の暮らし（使った分）</span>
        <div className="spent-row">
          <span className="hero-amt" style={{ color: 'var(--pink)' }}>{fmt(h.spent)}</span>
          <span className={`vs ${diff > 0 ? 'up' : diff < 0 ? 'down' : ''}`}>
            先月 {fmt(h.prevSpent)} → {diff === 0 ? '±0' : `${fmt(Math.abs(diff))} ${diff > 0 ? '増' : '減'}`}
          </span>
        </div>
      </section>

      {h.categories.length > 0 && (
        <>
          <h2 className="sec-title">カテゴリ別</h2>
          <section className="panel cat-list">
            {h.categories.map((c, i) => (
              <div key={c.category} className="cat-row">
                <div className="cat-line"><span>{c.category}</span><strong>{fmt(c.total)}</strong></div>
                <div className="track"><span className="fill" style={{ width: `${(c.total * 100) / max}%`, background: PALETTE[i % PALETTE.length] }} /></div>
              </div>
            ))}
          </section>
        </>
      )}
    </div>
  );
}
