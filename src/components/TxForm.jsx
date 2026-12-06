import { useState } from 'react';
import { CATEGORIES, JUDGMENTS, TYPE_LABELS, CHARGE_TYPES, BUCKET_LABELS, newId } from '../lib/schema.js';
import { parseYen, yen } from '../lib/money.js';
import { todayStr, isDate } from '../lib/date.js';
import { cardPayDate } from '../lib/calc.js';
import { Field, YenInput, PaySelect, AccountSelect } from './ui.jsx';

const FORM_TYPES = ['expense', 'income', 'transfer', 'advance', 'pending', 'receivable', 'adjust'];
const TYPE_HELP = {
  expense: '今月の支出に数えます。カード払いは利用月に計上し、残高は引き落とし時に減ります。',
  income: '口座への入金。',
  transfer: '自分の口座間の移動（チャージ等）。支出にも収入にも数えません。',
  advance: '後で精算される支払い（経費・立替）。残高からは引きますが、今月の支出には含めません。',
  pending: '分類が未確定の出金。合計に含めず保留リストに表示。後で支出/立替に変更できます。',
  receivable: 'もらう予定のお金。受け取ったら入金に変換します。残高・合計には影響しません。',
  adjust: '残高の補正のみ（支出・収入に数えない）。通常は照合機能から使います。',
};

function toForm(tx) {
  const pay = tx.cardId ? `c:${tx.cardId}` : tx.accountId ? `a:${tx.accountId}` : '';
  return {
    id: tx.id || null,
    type: tx.type || 'expense',
    date: tx.date || todayStr(),
    desc: tx.desc || '',
    amount: tx.amount != null ? String(tx.amount) : '',
    note: tx.note || '',
    category: tx.category || '',
    judgment: tx.judgment || '',
    pay,
    accountId: tx.accountId || '',
    fromAccountId: tx.fromAccountId || '',
    toAccountId: tx.toAccountId || '',
    covered: tx.coveredAmount ? String(tx.coveredAmount) : '',
    coveredBy: tx.coveredBy || '',
    recordOffset: false,
    offsetAccountId: '',
    offsetDate: tx.date || todayStr(),
    settlementId: tx.settlementId || '',
    newSettlement: '',
    expectedDate: tx.expectedDate || '',
    showIn: tx.showIn || 'current',
    status: tx.status || 'open',
    direction: tx.direction || 'out',
    // 引き継ぐ項目（フォームで編集しない）
    keep: {
      planId: tx.planId, offsetForId: tx.offsetForId, receivableId: tx.receivableId,
      incomeId: tx.incomeId, receivedDate: tx.receivedDate, reconcile: tx.reconcile, createdAt: tx.createdAt,
    },
  };
}

/**
 * 取引の追加・編集フォーム。
 * onSave(tx, { extraTxs, newSettlement }) を呼ぶ。
 */
export default function TxForm({ data, initial = {}, onSave, onDelete, onCancel, lockType }) {
  const [f, setF] = useState(() => toForm(initial));
  const [errors, setErrors] = useState({});
  const set = (k) => (v) => setF((p) => ({ ...p, [k]: v?.target ? v.target.value : v }));
  const isEdit = !!f.id;
  const hasOffsetIncome = isEdit && data.transactions.some((t) => t.offsetForId === f.id);

  const amount = parseYen(f.amount);
  const covered = f.covered === '' ? 0 : parseYen(f.covered);
  const payCard = f.pay.startsWith('c:') ? data.cards.find((c) => c.id === f.pay.slice(2)) : null;

  function validate() {
    const e = {};
    if (!isDate(f.date)) e.date = '日付を入力してください';
    if (!Number.isSafeInteger(amount) || amount <= 0) e.amount = '1円以上の整数で入力してください';
    if (f.type !== 'transfer' && !f.desc.trim()) e.desc = '内容を入力してください';
    if (CHARGE_TYPES.includes(f.type) && !f.pay) e.pay = '支払い口座/カードを選んでください';
    if (f.type === 'expense') {
      if (!f.category) e.category = 'カテゴリを選んでください';
      if (!f.judgment) e.judgment = '判定を選んでください';
      if (!Number.isSafeInteger(covered) || covered < 0) e.covered = '0以上の整数で入力してください';
      else if (Number.isSafeInteger(amount) && covered > amount) e.covered = '支払額を超えています';
      if (f.recordOffset && covered > 0 && !f.offsetAccountId) e.offsetAccountId = '入金口座を選んでください';
    }
    if (['income', 'adjust'].includes(f.type) && !f.accountId) e.accountId = '口座を選んでください';
    if (f.type === 'transfer') {
      if (!f.fromAccountId) e.fromAccountId = '振替元を選んでください';
      if (!f.toAccountId) e.toAccountId = '振替先を選んでください';
      if (f.fromAccountId && f.fromAccountId === f.toAccountId) e.toAccountId = '振替元と同じです';
    }
    if (f.type === 'receivable' && f.expectedDate && !isDate(f.expectedDate)) e.expectedDate = '日付が不正です';
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function submit(ev) {
    ev.preventDefault();
    if (!validate()) return;
    const id = f.id || newId();
    const tx = { id, type: f.type, date: f.date, desc: f.desc.trim(), amount, note: f.note.trim(), createdAt: f.keep.createdAt || new Date().toISOString() };
    if (f.type === 'transfer' && !tx.desc) tx.desc = '振替';
    const extraTxs = [];
    let newSettlement = null;
    if (CHARGE_TYPES.includes(f.type)) {
      if (f.pay.startsWith('c:')) tx.cardId = f.pay.slice(2); else tx.accountId = f.pay.slice(2);
      if (f.category) tx.category = f.category;
    }
    if (f.type === 'expense') {
      tx.judgment = f.judgment;
      tx.coveredAmount = covered;
      if (covered > 0 && f.coveredBy.trim()) tx.coveredBy = f.coveredBy.trim();
      if (f.keep.planId) tx.planId = f.keep.planId;
      if (f.recordOffset && covered > 0 && !hasOffsetIncome) {
        extraTxs.push({
          id: newId(), type: 'income', date: f.offsetDate || f.date, amount: covered, accountId: f.offsetAccountId,
          desc: `${f.coveredBy.trim() || '他の人'}負担分（${tx.desc}）`, note: '', offsetForId: id, createdAt: new Date().toISOString(),
        });
      }
    }
    if (f.type === 'advance') {
      if (f.settlementId === '__new' && f.newSettlement.trim()) {
        newSettlement = { id: newId(), title: f.newSettlement.trim(), status: 'open', note: '' };
        tx.settlementId = newSettlement.id;
      } else if (f.settlementId && f.settlementId !== '__new') tx.settlementId = f.settlementId;
    }
    if (f.type === 'income') {
      tx.accountId = f.accountId;
      if (f.settlementId && f.settlementId !== '__new') tx.settlementId = f.settlementId;
      for (const k of ['planId', 'offsetForId', 'receivableId']) if (f.keep[k]) tx[k] = f.keep[k];
    }
    if (f.type === 'transfer') { tx.fromAccountId = f.fromAccountId; tx.toAccountId = f.toAccountId; }
    if (f.type === 'receivable') {
      if (f.accountId) tx.accountId = f.accountId;
      tx.expectedDate = f.expectedDate || '';
      tx.showIn = f.showIn;
      tx.status = f.status;
      for (const k of ['incomeId', 'receivedDate']) if (f.keep[k]) tx[k] = f.keep[k];
    }
    if (f.type === 'adjust') {
      tx.accountId = f.accountId; tx.direction = f.direction;
      if (f.keep.reconcile) tx.reconcile = true;
    }
    onSave(tx, { extraTxs, newSettlement });
  }

  const openSettlements = data.settlements.filter((s) => s.status !== 'done' || s.id === f.settlementId);

  return (
    <form className="tx-form" onSubmit={submit} noValidate>
      {!lockType && (
        <div className="seg type-seg" role="tablist">
          {FORM_TYPES.map((t) => (
            <button key={t} type="button" className={f.type === t ? 'on' : ''} onClick={() => set('type')(t)}>{TYPE_LABELS[t]}</button>
          ))}
        </div>
      )}
      <p className="help">{TYPE_HELP[f.type]}</p>

      <div className="grid2">
        <Field label="日付" error={errors.date}><input type="date" value={f.date} onChange={set('date')} /></Field>
        <Field label={f.type === 'expense' ? '支払額（総額）' : '金額'} error={errors.amount}>
          <YenInput value={f.amount} onChange={set('amount')} autoFocus={!isEdit} />
        </Field>
      </div>
      <Field label="内容" error={errors.desc}>
        <input type="text" value={f.desc} onChange={set('desc')} placeholder={f.type === 'transfer' ? '例: PayPayチャージ（省略可）' : '例: スーパー'} />
      </Field>

      {CHARGE_TYPES.includes(f.type) && (
        <Field label="支払い" error={errors.pay}
          hint={payCard ? `カード払い: 残高は今は減らず、${cardPayDate(payCard, isDate(f.date) ? f.date : todayStr())} に ${data.accounts.find((a) => a.id === payCard.payAccountId)?.name ?? ''} から引き落とし予定` : null}>
          <PaySelect data={data} value={f.pay} onChange={set('pay')} />
        </Field>
      )}

      {(f.type === 'expense' || f.type === 'advance' || f.type === 'pending') && (
        <Field group label={f.type === 'expense' ? 'カテゴリ' : 'カテゴリ（任意）'} error={errors.category}>
          <div className="chips">
            {CATEGORIES.map((c) => (
              <button key={c} type="button" className={`chip${f.category === c ? ' on' : ''}`} onClick={() => set('category')(f.category === c && f.type !== 'expense' ? '' : c)}>{c}</button>
            ))}
          </div>
        </Field>
      )}

      {f.type === 'expense' && (
        <>
          <Field group label="判定" error={errors.judgment}>
            <div className="seg judge-seg">
              {Object.entries(JUDGMENTS).map(([k, label]) => (
                <button key={k} type="button" className={`j-${k}${f.judgment === k ? ' on' : ''}`} onClick={() => set('judgment')(k)}>{label}</button>
              ))}
            </div>
          </Field>
          <fieldset className="sub">
            <legend>相殺（他の人が負担した分）</legend>
            <div className="grid2">
              <Field label="負担してもらった額" error={errors.covered}><YenInput value={f.covered} onChange={set('covered')} /></Field>
              <Field label="負担者"><input type="text" value={f.coveredBy} onChange={set('coveredBy')} placeholder="例: 祖母" /></Field>
            </div>
            {covered > 0 && Number.isSafeInteger(amount) && covered <= amount && (
              <p className="help">今月の支出に数えるのは本人負担 <strong>{yen(amount - covered)}</strong>。支払額 {yen(amount)} はそのまま記録します。</p>
            )}
            {covered > 0 && (hasOffsetIncome ? <p className="help">負担分の入金は記録済みです。</p> : (
              <>
                <label className="check"><input type="checkbox" checked={f.recordOffset} onChange={(e) => set('recordOffset')(e.target.checked)} /> 負担分を受け取った（入金も記録する）</label>
                {f.recordOffset && (
                  <div className="grid2">
                    <Field label="入金口座" error={errors.offsetAccountId}><AccountSelect data={data} value={f.offsetAccountId} onChange={set('offsetAccountId')} /></Field>
                    <Field label="入金日"><input type="date" value={f.offsetDate} onChange={set('offsetDate')} /></Field>
                  </div>
                )}
              </>
            ))}
          </fieldset>
        </>
      )}

      {f.type === 'advance' && (
        <Field group label="精算タスク">
          <select value={f.settlementId} onChange={set('settlementId')}>
            <option value="">（紐づけない）</option>
            {openSettlements.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
            <option value="__new">＋ 新しい精算タスクを作る</option>
          </select>
          {f.settlementId === '__new' && <input type="text" value={f.newSettlement} onChange={set('newSettlement')} placeholder="例: 12月 交通費精算" />}
        </Field>
      )}

      {f.type === 'income' && (
        <>
          <Field label="入金口座" error={errors.accountId}><AccountSelect data={data} value={f.accountId} onChange={set('accountId')} /></Field>
          {data.settlements.length > 0 && (
            <Field label="精算の入金なら紐づけ（収入として数えない）">
              <select value={f.settlementId} onChange={set('settlementId')}>
                <option value="">（通常の入金）</option>
                {openSettlements.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
              </select>
            </Field>
          )}
          {f.keep.offsetForId && <p className="help">これは支出の相殺分（他の人の負担分）の入金です。収入には数えません。</p>}
        </>
      )}

      {f.type === 'transfer' && (
        <div className="grid2">
          <Field label="振替元" error={errors.fromAccountId}><AccountSelect data={data} value={f.fromAccountId} onChange={set('fromAccountId')} /></Field>
          <Field label="振替先" error={errors.toAccountId}><AccountSelect data={data} value={f.toAccountId} onChange={set('toAccountId')} /></Field>
        </div>
      )}

      {f.type === 'receivable' && (
        <>
          <div className="grid2">
            <Field label="受取予定日" error={errors.expectedDate}><input type="date" value={f.expectedDate} onChange={set('expectedDate')} /></Field>
            <Field label="入金予定の口座"><AccountSelect data={data} value={f.accountId} onChange={set('accountId')} allowEmpty emptyLabel="（未定）" /></Field>
          </div>
          <div className="grid2">
            <Field label="状態">
              <select value={f.status} onChange={set('status')} disabled={!!f.keep.incomeId}>
                <option value="open">未収</option>
                <option value="received">受取済</option>
              </select>
            </Field>
            <Field label="メイン画面の予定に表示" hint="受取予定日の月に表示">
              <select value={f.showIn} onChange={set('showIn')}>
                <option value="none">表示しない</option>
                {Object.entries(BUCKET_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
          </div>
        </>
      )}

      {f.type === 'adjust' && (
        <div className="grid2">
          <Field label="口座" error={errors.accountId}><AccountSelect data={data} value={f.accountId} onChange={set('accountId')} /></Field>
          <Field label="向き">
            <select value={f.direction} onChange={set('direction')}>
              <option value="out">減らす（−）</option>
              <option value="in">増やす（＋）</option>
            </select>
          </Field>
        </div>
      )}

      <Field label="メモ"><input type="text" value={f.note} onChange={set('note')} /></Field>
      {f.keep.planId && <p className="help">予定（決まってる収支）から記録した取引です。予定側の小計に入るため「使った分」には数えません。</p>}

      <div className="form-actions">
        {onDelete && isEdit && (
          <button type="button" className="btn danger" onClick={() => { if (confirm('この取引を削除しますか？')) onDelete(f.id); }}>削除</button>
        )}
        <span className="spacer" />
        {onCancel && <button type="button" className="btn" onClick={onCancel}>キャンセル</button>}
        <button type="submit" className="btn primary">{isEdit ? '更新' : '記録する'}</button>
      </div>
    </form>
  );
}
