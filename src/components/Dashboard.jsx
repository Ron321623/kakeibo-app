import { dashboard, ownShare, paymentSchedule } from '../lib/calc.js';
import { yen, signedYen, sumInts } from '../lib/money.js';
import { addMonths, mdLabel, ymLabel } from '../lib/date.js';
import { TYPE_LABELS } from '../lib/schema.js';
import { Amount, Collapse, payLabel } from './ui.jsx';

function BucketBlock({ title, block, onRow }) {
  return (
    <section className="card block">
      <h2>{title}</h2>
      {block.rows.length === 0 ? <p className="muted">予定はありません</p> : (
        <ul className="rows">
          {block.rows.map((r) => (
            <li key={`${r.kind}-${r.id}`} className={r.done ? 'done' : ''} onClick={() => onRow(r)}>
              <span className="r-date">{r.date ? mdLabel(r.date) : '日付未定'}</span>
              <span className="r-desc">{r.desc}{r.done && <em className="badge ok">済</em>}{r.kind === 'bill' && r.ref.paid && r.ref.mismatch !== 0 && <em className="badge warn">差額{signedYen(r.ref.mismatch)}</em>}</span>
              <Amount value={r.signed} signed />
            </li>
          ))}
        </ul>
      )}
      <div className="subtotal"><span>小計</span><Amount value={block.subtotal} signed /></div>
    </section>
  );
}

function ScheduleMonth({ title, sched, today, onGo }) {
  return (
    <div className="ps-month">
      <div className="ps-head">
        <h3>{title}<small>{ymLabel(sched.ym)}</small></h3>
        <Amount value={-sched.total} className="ps-total" />
      </div>
      {sched.groups.length === 0 && <p className="muted">支払い予定はありません</p>}
      {sched.groups.map((g) => (
        <div key={g.key} className="ps-group">
          <h4>{g.account ? `${g.account.name}からの引き落とし予定` : '支払い元未定の予定支出'}</h4>
          <ul className="rows">
            {g.rows.map((r) => (
              <li key={`${r.kind}-${r.id}`} className={r.done ? 'done' : ''} onClick={() => onGo('manage', r.kind === 'bill' ? 'bills' : 'plans')}>
                <span className="r-date">{r.date ? mdLabel(r.date) : '日付未定'}</span>
                <span className="r-desc">{r.desc}{r.done && <em className="badge ok">済</em>}<small>{r.kind === 'bill' ? 'カード引き落とし' : '予定支出'}</small></span>
                <Amount value={-r.amount} />
              </li>
            ))}
          </ul>
        </div>
      ))}
      {sched.cards.length > 0 && (
        <div className="ps-group ps-cards">
          <h4>カード請求<small>利用明細から自動計算（上の引き落とし予定に含まれています）</small></h4>
          <ul className="rows">
            {sched.cards.map((c) => (
              <li key={c.key} className={c.paid ? 'done' : ''} onClick={() => onGo('manage', 'bills')}>
                <span className="r-date">{mdLabel(c.payDate)}</span>
                <span className="r-desc">
                  {c.card.name}
                  {c.paid ? <em className="badge ok">引き落とし済</em> : today <= c.closingDate ? <em className="badge warn">{mdLabel(c.closingDate)}締め・確定前</em> : null}
                  <small>引き落とし日 {mdLabel(c.payDate)}・利用{c.count}件{c.usageFrom ? `（${c.usageFrom === c.usageTo ? mdLabel(c.usageFrom) : `${mdLabel(c.usageFrom)}〜${mdLabel(c.usageTo)}`}）` : ''}</small>
                </span>
                <Amount value={-c.amount} />
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="subtotal"><span>合計{sched.unpaid !== sched.total ? `（うち未払い ${yen(sched.unpaid)}）` : ''}</span><Amount value={-sched.total} /></div>
    </div>
  );
}

export default function Dashboard({ data, today, onEditTx, onGo, onAdd }) {
  const db = dashboard(data, today);
  const { spent, todaySpent, cardUnpaid, limit } = db;

  const onRow = (r) => {
    if (r.kind === 'receivable') onEditTx(r.ref);
    else if (r.kind === 'bill') onGo('manage', 'bills');
    else onGo('manage', 'plans');
  };

  return (
    <div className="dashboard">
      {(db.overdueBills.length > 0) && (
        <div className="alert warn" onClick={() => onGo('manage', 'bills')}>
          引き落とし日を過ぎた未確認のカード請求が {db.overdueBills.length} 件あります。確認してください →
        </div>
      )}

      {/* 1. 口座残高 */}
      <section className="card balances">
        {db.balances.map((b) => (
          <div key={b.account.id} className="bal">
            <span className="bal-name">{b.account.name}</span>
            <Amount value={b.balance} className="bal-amt" />
          </div>
        ))}
      </section>

      {/* 2. 使った分（今月） */}
      <section className={`card block spent lv-${limit.level}`}>
        <h2>使った分（{ymLabel(db.ym)}）</h2>
        <div className="big"><Amount value={spent.total} /></div>
        <div className="kv"><span>今日の支出</span><Amount value={todaySpent.total} /></div>
        {limit.level === 'warn' && <div className="alert warn">⚠ 上限 {yen(limit.limit)} の {limit.percent}% に達しています</div>}
        {limit.level === 'over' && <div className="alert danger">⛔ 上限 {yen(limit.limit)} を超えています（{limit.percent}%）</div>}
        {cardUnpaid.total > 0 && (
          <p className="note">
            ※ うちカード未払い（今月利用分）: {yen(cardUnpaid.total)}
            {cardUnpaid.byPay.map((p) => <span key={p.label} className="note-line">{p.label} 引き落とし予定 {yen(p.amount)}</span>)}
            {cardUnpaid.total !== cardUnpaid.expenseOwn && <span className="note-line">（支出計上分 {yen(cardUnpaid.expenseOwn)}、他は立替・保留・相殺分）</span>}
          </p>
        )}
        <Collapse summary={`内訳（${spent.items.length}件）`}>
          <ul className="rows small">
            {[...spent.items].sort((a, b) => (a.date < b.date ? 1 : -1)).map((t) => (
              <li key={t.id} onClick={() => onEditTx(t)}>
                <span className="r-date">{mdLabel(t.date)}</span>
                <span className="r-desc">{t.desc}<small> {t.category}・{payLabel(data, t)}{t.coveredAmount ? `・総額${yen(t.amount)}` : ''}</small></span>
                <Amount value={ownShare(t)} />
              </li>
            ))}
          </ul>
          <div className="subtotal"><span>明細合計（再計算）</span><Amount value={sumInts(spent.items, ownShare)} /></div>
        </Collapse>
      </section>

      {/* 3. 決まってる収支・今月分 */}
      <BucketBlock title="決まってる収支・今月分" block={db.current} onRow={onRow} />

      {/* 4. 決まってる収支・先月分 */}
      <BucketBlock title="決まってる収支・先月分" block={db.previous} onRow={onRow} />

      {/* 5. 総合計 */}
      <section className="card block total">
        <h2>総合計</h2>
        <div className="formula">
          <span>−使った分</span><Amount value={-spent.total} signed />
          <span>＋今月分小計</span><Amount value={db.current.subtotal} signed />
          <span>＋先月分小計</span><Amount value={db.previous.subtotal} signed />
        </div>
        <div className="big"><Amount value={db.grandTotal} signed /></div>
      </section>

      {/* 支払い予定 */}
      <section className="card block pay-sched">
        <h2>支払い予定</h2>
        <ScheduleMonth title="今月の支払い" sched={paymentSchedule(data, db.ym)} today={today} onGo={onGo} />
        <ScheduleMonth title="来月の支払い" sched={paymentSchedule(data, addMonths(db.ym, 1))} today={today} onGo={onGo} />
      </section>

      {(db.pendingCount > 0 || db.openReceivables.length > 0) && (
        <section className="card mini-links">
          {db.pendingCount > 0 && <button type="button" className="link-btn" onClick={() => onGo('manage', 'pending')}>{TYPE_LABELS.pending}中 {db.pendingCount}件 →</button>}
          {db.openReceivables.length > 0 && <button type="button" className="link-btn" onClick={() => onGo('manage', 'receivable')}>未収 {db.openReceivables.length}件 →</button>}
        </section>
      )}

      <button type="button" className="fab" onClick={onAdd} aria-label="記録する">＋</button>
    </div>
  );
}
