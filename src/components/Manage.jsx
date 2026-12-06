import { useState } from 'react';
import { cardBills, loanRemaining, settlementSummary } from '../lib/calc.js';
import { parseYen, sumInts, yen } from '../lib/money.js';
import { isDate, mdLabel, todayStr, ymOf, ymLabel } from '../lib/date.js';
import { BUCKET_LABELS, SETTLEMENT_STATUS, newId } from '../lib/schema.js';
import { AccountSelect, Amount, Collapse, Field, Modal, MonthNav, YenInput, payLabel, accName } from './ui.jsx';

const SECTIONS = {
  pending: '保留', receivable: '未収', plans: '予定', bills: 'カード請求', settlements: '精算', loans: '貸付金',
};

export default function Manage({ data, update, openTxForm, section, setSection, today, ym, setYm }) {
  return (
    <div className="manage">
      <div className="seg sub-seg">
        {Object.entries(SECTIONS).map(([k, v]) => (
          <button key={k} type="button" className={section === k ? 'on' : ''} onClick={() => setSection(k)}>{v}</button>
        ))}
      </div>
      {section === 'pending' && <Pending data={data} openTxForm={openTxForm} />}
      {section === 'receivable' && <Receivables data={data} update={update} openTxForm={openTxForm} />}
      {section === 'plans' && <Plans data={data} update={update} openTxForm={openTxForm} ym={ym} setYm={setYm} />}
      {section === 'bills' && <Bills data={data} update={update} today={today} openTxForm={openTxForm} />}
      {section === 'settlements' && <Settlements data={data} update={update} openTxForm={openTxForm} />}
      {section === 'loans' && <Loans data={data} update={update} />}
    </div>
  );
}

// ---------- 保留 ----------
function Pending({ data, openTxForm }) {
  const list = data.transactions.filter((t) => t.type === 'pending').sort((a, b) => (a.date < b.date ? -1 : 1));
  return (
    <section className="card block">
      <h2>保留リスト</h2>
      <p className="help">分類が未確定の出金。合計には含めていません（残高からは引いています）。</p>
      {list.length === 0 && <p className="muted">保留中の取引はありません</p>}
      <ul className="rows">
        {list.map((t) => (
          <li key={t.id} className="with-actions">
            <div className="row-main" onClick={() => openTxForm(t)}>
              <span className="r-date">{mdLabel(t.date)}</span>
              <span className="r-desc">{t.desc}<small>{payLabel(data, t)}{t.note ? `・${t.note}` : ''}</small></span>
              <Amount value={-t.amount} />
            </div>
            <div className="row-actions">
              <button type="button" className="btn small" onClick={() => openTxForm({ ...t, type: 'expense' }, { title: '保留 → 支出に変更' })}>支出にする</button>
              <button type="button" className="btn small" onClick={() => openTxForm({ ...t, type: 'advance' }, { title: '保留 → 立替に変更' })}>立替にする</button>
            </div>
          </li>
        ))}
      </ul>
      <div className="subtotal"><span>保留合計</span><Amount value={-sumInts(list, (t) => t.amount)} /></div>
    </section>
  );
}

// ---------- 未収 ----------
function Receivables({ data, update, openTxForm }) {
  const [receiving, setReceiving] = useState(null);
  const list = data.transactions.filter((t) => t.type === 'receivable');
  const open = list.filter((t) => t.status !== 'received').sort((a, b) => ((a.expectedDate || a.date) < (b.expectedDate || b.date) ? -1 : 1));
  const done = list.filter((t) => t.status === 'received').sort((a, b) => (a.date < b.date ? 1 : -1));
  return (
    <>
      <section className="card block">
        <h2>未収（もらう予定）</h2>
        <button type="button" className="btn small" onClick={() => openTxForm({ type: 'receivable' }, { lockType: true, title: '未収を追加' })}>＋ 未収を追加</button>
        {open.length === 0 && <p className="muted">未収はありません</p>}
        <ul className="rows">
          {open.map((t) => (
            <li key={t.id} className="with-actions">
              <div className="row-main" onClick={() => openTxForm(t)}>
                <span className="r-date">{t.expectedDate ? mdLabel(t.expectedDate) : '予定日未定'}</span>
                <span className="r-desc">{t.desc}<small>{t.expectedDate && t.expectedDate < todayStr() ? '予定日を過ぎています' : ''}</small></span>
                <Amount value={t.amount} signed />
              </div>
              <div className="row-actions">
                <button type="button" className="btn small primary" onClick={() => setReceiving(t)}>受け取った → 入金に変換</button>
              </div>
            </li>
          ))}
        </ul>
        <div className="subtotal"><span>未収合計</span><Amount value={sumInts(open, (t) => t.amount)} signed /></div>
      </section>
      {done.length > 0 && (
        <section className="card block">
          <Collapse summary={`受取済（${done.length}件）`}>
            <ul className="rows small">
              {done.map((t) => (
                <li key={t.id} onClick={() => openTxForm(t)}>
                  <span className="r-date">{mdLabel(t.receivedDate || t.date)}</span>
                  <span className="r-desc">{t.desc}</span>
                  <Amount value={t.amount} />
                </li>
              ))}
            </ul>
          </Collapse>
        </section>
      )}
      {receiving && (
        <ReceiveModal data={data} r={receiving} onClose={() => setReceiving(null)} onDone={(inc) => {
          update((d) => {
            d.transactions.push(inc);
            const r = d.transactions.find((x) => x.id === receiving.id);
            r.status = 'received'; r.incomeId = inc.id; r.receivedDate = inc.date;
          });
          setReceiving(null);
        }} />
      )}
    </>
  );
}

function ReceiveModal({ data, r, onClose, onDone }) {
  const [date, setDate] = useState(todayStr());
  const [acc, setAcc] = useState(r.accountId || '');
  const [amt, setAmt] = useState(String(r.amount));
  const n = parseYen(amt);
  const ok = isDate(date) && acc && Number.isSafeInteger(n) && n > 0;
  return (
    <Modal title="未収を入金に変換" onClose={onClose}>
      <p>{r.desc}（予定 {yen(r.amount)}）</p>
      <Field label="受取日"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      <Field label="入金口座"><AccountSelect data={data} value={acc} onChange={setAcc} /></Field>
      <Field label="実際の受取額" hint={n !== r.amount && Number.isSafeInteger(n) ? `予定との差 ${yen(n - r.amount)}` : null}><YenInput value={amt} onChange={setAmt} /></Field>
      <div className="form-actions">
        <span className="spacer" />
        <button type="button" className="btn" onClick={onClose}>キャンセル</button>
        <button type="button" className="btn primary" disabled={!ok} onClick={() => onDone({
          id: newId(), type: 'income', date, amount: n, accountId: acc, desc: r.desc, note: '', receivableId: r.id, createdAt: new Date().toISOString(),
        })}>入金を記録</button>
      </div>
    </Modal>
  );
}

// ---------- 予定（決まってる収支） ----------
function Plans({ data, update, openTxForm, ym, setYm }) {
  const [editing, setEditing] = useState(null);
  const doneTx = new Map(data.transactions.filter((t) => t.planId).map((t) => [t.planId, t]));
  const plans = data.plans.filter((p) => p.month === ym);
  return (
    <>
      <MonthNav ym={ym} onChange={setYm} />
      {Object.entries(BUCKET_LABELS).map(([bucket, label]) => {
        const list = plans.filter((p) => p.bucket === bucket).sort((a, b) => ((a.date || '') < (b.date || '') ? -1 : 1));
        return (
          <section key={bucket} className="card block">
            <h2>決まってる収支・{label}</h2>
            {list.length === 0 && <p className="muted">予定はありません</p>}
            <ul className="rows">
              {list.map((p) => {
                const tx = doneTx.get(p.id);
                return (
                  <li key={p.id} className={`with-actions${tx ? ' done' : ''}`}>
                    <div className="row-main" onClick={() => setEditing(p)}>
                      <span className="r-date">{p.date ? mdLabel(p.date) : '日付未定'}</span>
                      <span className="r-desc">{p.desc}{tx && <em className="badge ok">記録済</em>}<small>{p.accountId ? accName(data, p.accountId) : ''}</small></span>
                      <Amount value={p.direction === 'in' ? p.amount : -p.amount} signed />
                    </div>
                    <div className="row-actions">
                      {tx
                        ? <button type="button" className="btn small" onClick={() => openTxForm(tx)}>記録を見る</button>
                        : <button type="button" className="btn small" onClick={() => openTxForm({
                          type: p.direction === 'out' ? 'expense' : 'income', date: p.date || todayStr(), desc: p.desc, amount: p.amount, accountId: p.accountId, planId: p.id,
                        }, { lockType: true, title: '予定を実行して記録' })}>実行して記録</button>}
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="subtotal"><span>小計</span><Amount value={sumInts(list, (p) => (p.direction === 'in' ? p.amount : -p.amount))} signed /></div>
            {bucket === 'previous' && <p className="help">先月利用分のカード引き落としは「カード請求」から自動でメイン画面に表示されます。</p>}
          </section>
        );
      })}
      <button type="button" className="btn primary block-btn" onClick={() => setEditing({ month: ym, bucket: 'current', direction: 'out' })}>＋ 予定を追加</button>
      {editing && (
        <PlanModal data={data} plan={editing} onClose={() => setEditing(null)}
          onSave={(p) => {
            update((d) => {
              const i = d.plans.findIndex((x) => x.id === p.id);
              if (i >= 0) d.plans[i] = p; else d.plans.push(p);
            });
            setEditing(null);
          }}
          onDelete={(id) => {
            update((d) => {
              d.plans = d.plans.filter((x) => x.id !== id);
              // 紐づいた取引は残す（予定の紐づけだけ外す→通常の取引として集計される）
              for (const t of d.transactions) if (t.planId === id) delete t.planId;
            });
            setEditing(null);
          }} />
      )}
    </>
  );
}

function PlanModal({ data, plan, onClose, onSave, onDelete }) {
  const [p, setP] = useState({ date: '', desc: '', accountId: '', ...plan, amount: plan.amount != null ? String(plan.amount) : '' });
  const [err, setErr] = useState('');
  const set = (k) => (v) => setP((x) => ({ ...x, [k]: v?.target ? v.target.value : v }));
  const linked = plan.id && data.transactions.some((t) => t.planId === plan.id);
  function save() {
    const amount = parseYen(p.amount);
    if (!p.desc.trim()) return setErr('内容を入力してください');
    if (!Number.isSafeInteger(amount) || amount <= 0) return setErr('金額は1円以上の整数で');
    if (p.date && !isDate(p.date)) return setErr('日付が不正です');
    if (!/^\d{4}-\d{2}$/.test(p.month)) return setErr('対象月を選んでください');
    const out = { id: p.id || newId(), month: p.month, bucket: p.bucket, date: p.date, desc: p.desc.trim(), amount, direction: p.direction };
    if (p.accountId) out.accountId = p.accountId;
    onSave(out);
  }
  return (
    <Modal title={plan.id ? '予定を編集' : '予定を追加'} onClose={onClose}>
      <div className="seg">
        <button type="button" className={p.direction === 'out' ? 'on' : ''} onClick={() => set('direction')('out')}>出（支払い）</button>
        <button type="button" className={p.direction === 'in' ? 'on' : ''} onClick={() => set('direction')('in')}>入（入金）</button>
      </div>
      <div className="grid2">
        <Field label="日付"><input type="date" value={p.date} onChange={(e) => { const v = e.target.value; setP((x) => ({ ...x, date: v, month: plan.id || !v ? x.month : ymOf(v) })); }} /></Field>
        <Field label="金額"><YenInput value={p.amount} onChange={set('amount')} /></Field>
      </div>
      <Field label="内容"><input type="text" value={p.desc} onChange={set('desc')} placeholder="例: 家賃 / バイト代" /></Field>
      <div className="grid2">
        <Field label="表示する月"><input type="month" value={p.month} onChange={set('month')} /></Field>
        <Field label="対象">
          <select value={p.bucket} onChange={set('bucket')}>
            {Object.entries(BUCKET_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
      </div>
      <Field label="口座（任意）"><AccountSelect data={data} value={p.accountId} onChange={set('accountId')} allowEmpty /></Field>
      <p className="help">「{ymLabel(p.month || ymOf(todayStr()))}」のメイン画面の「決まってる収支・{BUCKET_LABELS[p.bucket]}」に表示されます。</p>
      {err && <p className="field-error">{err}</p>}
      <div className="form-actions">
        {plan.id && <button type="button" className="btn danger" onClick={() => { if (confirm(linked ? '削除すると、記録済みの取引は通常の取引として集計されます。削除しますか？' : 'この予定を削除しますか？')) onDelete(plan.id); }}>削除</button>}
        <span className="spacer" />
        <button type="button" className="btn" onClick={onClose}>キャンセル</button>
        <button type="button" className="btn primary" onClick={save}>保存</button>
      </div>
    </Modal>
  );
}

// ---------- カード請求 ----------
function Bills({ data, update, today, openTxForm }) {
  const [paying, setPaying] = useState(null);
  const bills = cardBills(data);
  const unpaid = bills.filter((b) => !b.paid);
  const paid = bills.filter((b) => b.paid).reverse();
  const BillItem = ({ b }) => (
    <li className={`with-actions${b.paid ? ' done' : ''}`}>
      <div className="row-main">
        <span className="r-date">{mdLabel(b.payDate)}</span>
        <span className="r-desc">{b.card.name}<small>{accName(data, b.card.payAccountId)}から・{b.items.length}件{!b.paid && b.payDate < today ? '・引き落とし日を過ぎています' : ''}{b.paid && b.mismatch !== 0 ? `・明細との差 ${yen(b.mismatch)}` : ''}</small></span>
        <Amount value={-(b.paid ? b.payment.amount : b.amount)} />
      </div>
      <Collapse summary="明細">
        <ul className="rows small">
          {b.items.map((t) => (
            <li key={t.id} onClick={() => openTxForm(t)}>
              <span className="r-date">{mdLabel(t.date)}</span><span className="r-desc">{t.desc}<small>{t.type === 'expense' ? '支出' : t.type === 'advance' ? '立替' : '保留'}</small></span><Amount value={-t.amount} />
            </li>
          ))}
        </ul>
        <div className="subtotal"><span>明細合計</span><Amount value={-b.amount} /></div>
      </Collapse>
      <div className="row-actions">
        {b.paid
          ? <button type="button" className="btn small" onClick={() => { if (confirm('引き落とし確認を取り消しますか？（残高が戻ります）')) update((d) => { d.cardPayments = d.cardPayments.filter((p) => p.id !== b.payment.id); }); }}>確認を取り消す</button>
          : <button type="button" className="btn small primary" onClick={() => setPaying(b)}>引き落としを確認</button>}
      </div>
    </li>
  );
  return (
    <>
      <section className="card block">
        <h2>未払いのカード請求</h2>
        <p className="help">カード払いは利用月の支出として計上済み。引き落としを確認すると口座残高だけが減ります（支出には二重計上しません）。</p>
        {unpaid.length === 0 && <p className="muted">未払いの請求はありません</p>}
        <ul className="rows">{unpaid.map((b) => <BillItem key={b.key} b={b} />)}</ul>
        <div className="subtotal"><span>未払い合計</span><Amount value={-sumInts(unpaid, (b) => b.amount)} /></div>
      </section>
      {paid.length > 0 && (
        <section className="card block">
          <Collapse summary={`引き落とし済み（${paid.length}件）`}>
            <ul className="rows">{paid.map((b) => <BillItem key={b.key} b={b} />)}</ul>
          </Collapse>
        </section>
      )}
      {paying && <PayModal data={data} bill={paying} onClose={() => setPaying(null)} onDone={(p) => { update((d) => { d.cardPayments.push(p); }); setPaying(null); }} />}
    </>
  );
}

function PayModal({ data, bill, onClose, onDone }) {
  // 確認＝引き落とし済みのはずなので、支払日が未来なら今日を初期値にする
  const [date, setDate] = useState(bill.payDate <= todayStr() ? bill.payDate : todayStr());
  const [acc, setAcc] = useState(bill.card.payAccountId);
  const [amt, setAmt] = useState(String(bill.amount));
  const n = parseYen(amt);
  const ok = isDate(date) && acc && Number.isSafeInteger(n) && n > 0;
  return (
    <Modal title="引き落としを確認" onClose={onClose}>
      <p>{bill.card.name} {mdLabel(bill.payDate)} 引き落とし分（明細合計 {yen(bill.amount)}）</p>
      <Field label="引き落とし日"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      <Field label="引き落とし口座"><AccountSelect data={data} value={acc} onChange={setAcc} /></Field>
      <Field label="実際の引き落とし額" hint={Number.isSafeInteger(n) && n !== bill.amount ? `明細合計との差 ${yen(n - bill.amount)}。記録漏れがないか確認してください` : '明細合計と一致'}>
        <YenInput value={amt} onChange={setAmt} />
      </Field>
      <div className="form-actions">
        <span className="spacer" />
        <button type="button" className="btn" onClick={onClose}>キャンセル</button>
        <button type="button" className="btn primary" disabled={!ok} onClick={() => onDone({ id: newId(), cardId: bill.card.id, payDate: bill.payDate, date, accountId: acc, amount: n })}>確認</button>
      </div>
    </Modal>
  );
}

// ---------- 精算タスク ----------
function Settlements({ data, update, openTxForm }) {
  const [title, setTitle] = useState('');
  const list = [...data.settlements].sort((a, b) => (a.status === 'done') - (b.status === 'done'));
  return (
    <>
      <section className="card block">
        <h2>精算タスク</h2>
        <div className="inline-form">
          <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="例: 12月 交通費精算" />
          <button type="button" className="btn primary" disabled={!title.trim()} onClick={() => { update((d) => { d.settlements.push({ id: newId(), title: title.trim(), status: 'open', note: '' }); }); setTitle(''); }}>追加</button>
        </div>
        {list.length === 0 && <p className="muted">精算タスクはありません</p>}
      </section>
      {list.map((s) => {
        const sum = settlementSummary(data, s);
        return (
          <section key={s.id} className={`card block${s.status === 'done' ? ' done' : ''}`}>
            <div className="row-head">
              <strong>{s.title}</strong>
              <select value={s.status} onChange={(e) => { const v = e.target.value; update((d) => { d.settlements.find((x) => x.id === s.id).status = v; }); }}>
                {Object.entries(SETTLEMENT_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <dl className="overview">
              <dt>立替合計</dt><dd>{yen(sum.advanceTotal)}</dd>
              <dt>精算済み入金</dt><dd>{yen(sum.reimbursedTotal)}</dd>
              <dt>未精算</dt><dd><strong>{yen(sum.outstanding)}</strong></dd>
            </dl>
            <Collapse summary={`明細（立替${sum.advances.length}件・入金${sum.reimbursed.length}件）`}>
              <ul className="rows small">
                {[...sum.advances, ...sum.reimbursed].sort((a, b) => (a.date < b.date ? -1 : 1)).map((t) => (
                  <li key={t.id} onClick={() => openTxForm(t)}>
                    <span className="r-date">{mdLabel(t.date)}</span><span className="r-desc">{t.desc}<small>{t.type === 'advance' ? '立替' : '精算入金'}</small></span>
                    <Amount value={t.type === 'advance' ? -t.amount : t.amount} signed={t.type !== 'advance'} />
                  </li>
                ))}
              </ul>
            </Collapse>
            <div className="row-actions">
              <button type="button" className="btn small" onClick={() => openTxForm({ type: 'advance', settlementId: s.id }, { lockType: true, title: '立替を追加' })}>＋ 立替</button>
              <button type="button" className="btn small" onClick={() => openTxForm({ type: 'income', settlementId: s.id, desc: `${s.title} 精算`, amount: sum.outstanding > 0 ? sum.outstanding : undefined }, { lockType: true, title: '精算の入金を記録' })}>精算の入金を記録</button>
              {sum.advances.length === 0 && sum.reimbursed.length === 0 && (
                <button type="button" className="btn small danger" onClick={() => update((d) => { d.settlements = d.settlements.filter((x) => x.id !== s.id); })}>削除</button>
              )}
            </div>
          </section>
        );
      })}
    </>
  );
}

// ---------- 貸付金 ----------
function Loans({ data, update }) {
  const [editing, setEditing] = useState(null);
  const [repaying, setRepaying] = useState(null);
  const open = data.loans.filter((l) => loanRemaining(l) > 0);
  const closed = data.loans.filter((l) => loanRemaining(l) <= 0);
  const LoanCard = ({ l }) => (
    <section className="card block">
      <div className="row-head">
        <strong>{l.person}</strong>
        <span>残り <Amount value={loanRemaining(l)} /></span>
      </div>
      <p className="muted">{mdLabel(l.date)} に {yen(l.amount)} 貸付{l.accountId ? `（${accName(data, l.accountId)}から）` : '（口座外）'}{l.dueDate ? `・返済予定 ${mdLabel(l.dueDate)}` : ''}{l.note ? `・${l.note}` : ''}</p>
      {l.repayments.length > 0 && (
        <ul className="rows small">
          {l.repayments.map((r) => (
            <li key={r.id}>
              <span className="r-date">{mdLabel(r.date)}</span><span className="r-desc">返済{r.accountId ? `（${accName(data, r.accountId)}）` : ''}</span><Amount value={r.amount} signed />
              <button type="button" className="icon-btn" aria-label="返済記録を削除" onClick={() => { if (confirm('この返済記録を削除しますか？')) update((d) => { const x = d.loans.find((y) => y.id === l.id); x.repayments = x.repayments.filter((y) => y.id !== r.id); }); }}>×</button>
            </li>
          ))}
        </ul>
      )}
      <div className="row-actions">
        {loanRemaining(l) > 0 && <button type="button" className="btn small primary" onClick={() => setRepaying(l)}>返済を記録</button>}
        <button type="button" className="btn small" onClick={() => setEditing(l)}>編集</button>
      </div>
    </section>
  );
  return (
    <>
      <section className="card block">
        <h2>貸付金</h2>
        <p className="help">支出には数えません。口座を指定すると、その口座の残高から引き、返済で戻します。</p>
        <div className="subtotal"><span>貸付残高合計</span><Amount value={sumInts(open, loanRemaining)} /></div>
        <button type="button" className="btn primary block-btn" onClick={() => setEditing({})}>＋ 貸付を追加</button>
      </section>
      {open.map((l) => <LoanCard key={l.id} l={l} />)}
      {closed.length > 0 && <section className="card block"><Collapse summary={`返済完了（${closed.length}件）`}>{closed.map((l) => <LoanCard key={l.id} l={l} />)}</Collapse></section>}
      {editing && <LoanModal data={data} loan={editing} onClose={() => setEditing(null)}
        onSave={(l) => { update((d) => { const i = d.loans.findIndex((x) => x.id === l.id); if (i >= 0) d.loans[i] = l; else d.loans.push(l); }); setEditing(null); }}
        onDelete={(id) => { update((d) => { d.loans = d.loans.filter((x) => x.id !== id); }); setEditing(null); }} />}
      {repaying && <RepayModal data={data} loan={repaying} onClose={() => setRepaying(null)}
        onDone={(r) => { update((d) => { d.loans.find((x) => x.id === repaying.id).repayments.push(r); }); setRepaying(null); }} />}
    </>
  );
}

function LoanModal({ data, loan, onClose, onSave, onDelete }) {
  const [l, setL] = useState({ person: '', date: todayStr(), dueDate: '', accountId: '', note: '', repayments: [], ...loan, amount: loan.amount != null ? String(loan.amount) : '' });
  const [err, setErr] = useState('');
  const set = (k) => (v) => setL((x) => ({ ...x, [k]: v?.target ? v.target.value : v }));
  function save() {
    const amount = parseYen(l.amount);
    if (!l.person.trim()) return setErr('相手を入力してください');
    if (!Number.isSafeInteger(amount) || amount <= 0) return setErr('金額は1円以上の整数で');
    if (!isDate(l.date)) return setErr('貸した日を入力してください');
    const out = { id: l.id || newId(), person: l.person.trim(), amount, date: l.date, dueDate: l.dueDate, note: l.note.trim(), repayments: l.repayments };
    if (l.accountId) out.accountId = l.accountId;
    onSave(out);
  }
  return (
    <Modal title={loan.id ? '貸付を編集' : '貸付を追加'} onClose={onClose}>
      <Field label="貸した相手"><input type="text" value={l.person} onChange={set('person')} /></Field>
      <div className="grid2">
        <Field label="金額"><YenInput value={l.amount} onChange={set('amount')} /></Field>
        <Field label="貸した日"><input type="date" value={l.date} onChange={set('date')} /></Field>
      </div>
      <div className="grid2">
        <Field label="返済予定日"><input type="date" value={l.dueDate} onChange={set('dueDate')} /></Field>
        <Field label="出金口座"><AccountSelect data={data} value={l.accountId} onChange={set('accountId')} allowEmpty emptyLabel="（口座外・現金等）" /></Field>
      </div>
      <Field label="メモ"><input type="text" value={l.note} onChange={set('note')} /></Field>
      {err && <p className="field-error">{err}</p>}
      <div className="form-actions">
        {loan.id && <button type="button" className="btn danger" onClick={() => { if (confirm('この貸付を削除しますか？（返済記録も消えます）')) onDelete(loan.id); }}>削除</button>}
        <span className="spacer" />
        <button type="button" className="btn" onClick={onClose}>キャンセル</button>
        <button type="button" className="btn primary" onClick={save}>保存</button>
      </div>
    </Modal>
  );
}

function RepayModal({ data, loan, onClose, onDone }) {
  const rem = loanRemaining(loan);
  const [date, setDate] = useState(todayStr());
  const [acc, setAcc] = useState(loan.accountId || '');
  const [amt, setAmt] = useState(String(rem));
  const n = parseYen(amt);
  const ok = isDate(date) && Number.isSafeInteger(n) && n > 0 && n <= rem;
  return (
    <Modal title={`${loan.person} からの返済`} onClose={onClose}>
      <p>残り {yen(rem)}</p>
      <div className="grid2">
        <Field label="返済日"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="金額" error={Number.isSafeInteger(n) && n > rem ? '残りを超えています' : null}><YenInput value={amt} onChange={setAmt} /></Field>
      </div>
      <Field label="入金口座"><AccountSelect data={data} value={acc} onChange={setAcc} allowEmpty emptyLabel="（口座外・現金等）" /></Field>
      <div className="form-actions">
        <span className="spacer" />
        <button type="button" className="btn" onClick={onClose}>キャンセル</button>
        <button type="button" className="btn primary" disabled={!ok} onClick={() => onDone({ id: newId(), date, amount: n, ...(acc ? { accountId: acc } : {}) })}>記録</button>
      </div>
    </Modal>
  );
}
