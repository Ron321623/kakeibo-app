import { useRef, useState } from 'react';
import { accountLedger, verify } from '../lib/calc.js';
import { parseYen, yen, signedYen } from '../lib/money.js';
import { isDate, mdLabel } from '../lib/date.js';
import { CATEGORIES, JUDGMENTS, defaultData, newId } from '../lib/schema.js';
import { backupCurrent, downloadJson, hasBackup, readJsonFile, restoreBackup } from '../lib/storage.js';
import { AccountSelect, Amount, Collapse, Field, YenInput, accName } from './ui.jsx';

export default function Settings({ data, update, replaceData, today }) {
  return (
    <div className="settings">
      <Reconcile data={data} update={update} today={today} />
      <Limit data={data} update={update} />
      <Accounts data={data} update={update} today={today} />
      <Cards data={data} update={update} />
      <DataIO data={data} replaceData={replaceData} today={today} />
    </div>
  );
}

// ---------- 実残高の照合 ----------
function Reconcile({ data, update, today }) {
  const active = data.accounts.filter((a) => a.active);
  const [accId, setAccId] = useState(active[0]?.id || '');
  const [actual, setActual] = useState('');
  const [kind, setKind] = useState('');
  const [category, setCategory] = useState('その他');
  const [judgment, setJudgment] = useState('maybe');
  const [desc, setDesc] = useState('残高照合の差額');
  const [msg, setMsg] = useState('');
  const computed = accId ? accountLedger(data, accId, today).balance : 0;
  const n = parseYen(actual);
  const valid = actual !== '' && Number.isSafeInteger(n);
  const diff = valid ? n - computed : 0;
  const options = diff < 0
    ? { expense: '支出（使い忘れ）', pending: '保留（後で分類）', adjust: '調整（集計外）' }
    : { income: '入金（記録漏れ）', adjust: '調整（集計外）' };

  function record() {
    const k = kind || (diff < 0 ? 'pending' : 'income');
    const amount = Math.abs(diff);
    const txId = newId();
    const base = { id: txId, date: today, desc: desc.trim() || '残高照合の差額', amount, note: `照合: 計算${computed} / 実際${n}`, reconcile: true, createdAt: new Date().toISOString() };
    let tx;
    if (k === 'expense') tx = { ...base, type: 'expense', accountId: accId, category, judgment, coveredAmount: 0 };
    else if (k === 'pending') tx = { ...base, type: 'pending', accountId: accId };
    else if (k === 'income') tx = { ...base, type: 'income', accountId: accId };
    else tx = { ...base, type: 'adjust', accountId: accId, direction: diff > 0 ? 'in' : 'out' };
    update((d) => {
      d.transactions.push(tx);
      d.reconciliations.push({ id: newId(), date: today, accountId: accId, actual: n, computed, diff, txId });
    });
    setMsg(`差額 ${signedYen(diff)} を記録しました。計算残高が実残高と一致しました。`);
    setActual(''); setKind('');
  }
  function confirmMatch() {
    update((d) => { d.reconciliations.push({ id: newId(), date: today, accountId: accId, actual: n, computed, diff: 0, txId: null }); });
    setMsg('一致を記録しました。'); setActual('');
  }

  const logs = [...data.reconciliations].reverse().slice(0, 20);
  return (
    <section className="card block">
      <h2>実残高の入力（照合）</h2>
      <div className="grid2">
        <Field label="口座"><AccountSelect data={data} value={accId} onChange={(v) => { setAccId(v); setMsg(''); }} /></Field>
        <Field label="実際の残高"><YenInput value={actual} onChange={(v) => { setActual(v); setMsg(''); }} allowNegative /></Field>
      </div>
      <div className="kv"><span>計算残高（{mdLabel(today)}時点）</span><Amount value={computed} /></div>
      {valid && (
        <>
          <div className={`kv diff ${diff === 0 ? 'ok' : 'ng'}`}><span>差額（実際 − 計算）</span><strong>{signedYen(diff)}</strong></div>
          {diff === 0 ? (
            <button type="button" className="btn primary block-btn" onClick={confirmMatch}>一致を記録</button>
          ) : (
            <fieldset className="sub">
              <legend>差額を1件の取引として記録</legend>
              <div className="seg">
                {Object.entries(options).map(([k, v]) => (
                  <button key={k} type="button" className={(kind || (diff < 0 ? 'pending' : 'income')) === k ? 'on' : ''} onClick={() => setKind(k)}>{v}</button>
                ))}
              </div>
              <Field label="内容"><input type="text" value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
              {kind === 'expense' && (
                <div className="grid2">
                  <Field label="カテゴリ"><select value={category} onChange={(e) => setCategory(e.target.value)}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
                  <Field label="判定"><select value={judgment} onChange={(e) => setJudgment(e.target.value)}>{Object.entries(JUDGMENTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
                </div>
              )}
              <button type="button" className="btn primary block-btn" onClick={record}>{yen(Math.abs(diff))} を記録して残高を合わせる</button>
            </fieldset>
          )}
        </>
      )}
      {msg && <p className="ok-msg">{msg}</p>}
      {logs.length > 0 && (
        <Collapse summary={`照合履歴（${data.reconciliations.length}件）`}>
          <ul className="rows small">
            {logs.map((r) => (
              <li key={r.id}><span className="r-date">{mdLabel(r.date)}</span><span className="r-desc">{accName(data, r.accountId)}<small>実際 {yen(r.actual)} / 計算 {yen(r.computed)}</small></span><span className={r.diff === 0 ? 'ok' : 'neg'}>{r.diff === 0 ? '一致' : signedYen(r.diff)}</span></li>
            ))}
          </ul>
        </Collapse>
      )}
    </section>
  );
}

// ---------- 上限 ----------
function Limit({ data, update }) {
  const [v, setV] = useState(String(data.settings.monthlyLimit));
  const [w, setW] = useState(String(Math.round(data.settings.warnRatio * 100)));
  const n = parseYen(v); const wn = parseYen(w);
  const ok = Number.isSafeInteger(n) && n >= 0 && Number.isSafeInteger(wn) && wn >= 1 && wn <= 100;
  const dirty = n !== data.settings.monthlyLimit || wn !== Math.round(data.settings.warnRatio * 100);
  return (
    <section className="card block">
      <h2>月の支出上限</h2>
      <div className="grid2">
        <Field label="上限（0で無効）"><YenInput value={v} onChange={setV} /></Field>
        <Field label="警告を出す割合（%）"><input type="number" inputMode="numeric" min="1" max="100" value={w} onChange={(e) => setW(e.target.value)} /></Field>
      </div>
      <button type="button" className="btn primary" disabled={!ok || !dirty} onClick={() => update((d) => { d.settings.monthlyLimit = n; d.settings.warnRatio = wn / 100; })}>保存</button>
    </section>
  );
}

// ---------- 口座 ----------
function Accounts({ data, update, today }) {
  const [editing, setEditing] = useState(null);
  return (
    <section className="card block">
      <h2>口座</h2>
      <p className="help">期首残高 = 期首日の朝（その日の取引前）の残高。期首日より前の取引は残高計算に入りません。</p>
      <ul className="rows">
        {data.accounts.map((a) => (
          <li key={a.id} className={a.active ? '' : 'inactive'} onClick={() => setEditing(a)}>
            <span className="r-desc">{a.name}<small>{a.active ? '' : '管理対象外・'}期首 {yen(a.openingBalance)}{a.openingDate ? `（${a.openingDate}）` : '（期首日なし）'}</small></span>
            <Amount value={accountLedger(data, a.id, today).balance} />
          </li>
        ))}
      </ul>
      <button type="button" className="btn small" onClick={() => setEditing({ name: '', openingBalance: 0, openingDate: today, active: true })}>＋ 口座を追加</button>
      {editing && <AccountEditor acc={editing} data={data} onClose={() => setEditing(null)} onSave={(a) => {
        update((d) => { const i = d.accounts.findIndex((x) => x.id === a.id); if (i >= 0) d.accounts[i] = a; else d.accounts.push(a); });
        setEditing(null);
      }} />}
    </section>
  );
}

function AccountEditor({ acc, data, onClose, onSave }) {
  const [name, setName] = useState(acc.name);
  const [ob, setOb] = useState(String(acc.openingBalance ?? 0));
  const [od, setOd] = useState(acc.openingDate || '');
  const [active, setActive] = useState(acc.active !== false);
  const n = parseYen(ob);
  const inUseByCard = data.cards.some((c) => c.payAccountId === acc.id);
  const ok = name.trim() && Number.isSafeInteger(n) && (!od || isDate(od));
  return (
    <fieldset className="sub">
      <legend>{acc.id ? '口座を編集' : '口座を追加'}</legend>
      <Field label="名前"><input type="text" value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <div className="grid2">
        <Field label="期首残高"><YenInput value={ob} onChange={setOb} allowNegative /></Field>
        <Field label="期首日"><input type="date" value={od} onChange={(e) => setOd(e.target.value)} /></Field>
      </div>
      <label className="check"><input type="checkbox" checked={active} disabled={inUseByCard && active} onChange={(e) => setActive(e.target.checked)} /> 管理対象（メイン画面に残高を表示）</label>
      <div className="form-actions">
        <span className="spacer" />
        <button type="button" className="btn" onClick={onClose}>キャンセル</button>
        <button type="button" className="btn primary" disabled={!ok} onClick={() => onSave({ ...acc, id: acc.id || newId(), name: name.trim(), openingBalance: n, openingDate: od, active })}>保存</button>
      </div>
    </fieldset>
  );
}

// ---------- カード ----------
function Cards({ data, update }) {
  const [editing, setEditing] = useState(null);
  return (
    <section className="card block">
      <h2>カード（クレジットモード）</h2>
      <p className="help">Amazonの後払い等も「カード」として登録できます。</p>
      <ul className="rows">
        {data.cards.map((c) => (
          <li key={c.id} onClick={() => setEditing(c)}>
            <span className="r-desc">{c.name}<small>{c.closingDay ? `${c.closingDay}日締め` : '月末締め'}・{['当月', '翌月', '翌々月', '3か月後'][c.payMonthOffset]}{c.payDay}日払い・{accName(data, c.payAccountId)}</small></span>
          </li>
        ))}
      </ul>
      <button type="button" className="btn small" onClick={() => setEditing({ name: '', payAccountId: data.accounts.find((a) => a.active)?.id, closingDay: 0, payDay: 28, payMonthOffset: 1 })}>＋ カードを追加</button>
      {editing && <CardEditor card={editing} data={data} onClose={() => setEditing(null)}
        onSave={(c) => { update((d) => { const i = d.cards.findIndex((x) => x.id === c.id); if (i >= 0) d.cards[i] = c; else d.cards.push(c); }); setEditing(null); }}
        onDelete={(id) => { update((d) => { d.cards = d.cards.filter((x) => x.id !== id); }); setEditing(null); }} />}
    </section>
  );
}

function CardEditor({ card, data, onClose, onSave, onDelete }) {
  const [c, setC] = useState({ ...card, closingDay: String(card.closingDay), payDay: String(card.payDay) });
  const set = (k) => (e) => setC((x) => ({ ...x, [k]: e.target.value }));
  const used = card.id && (data.transactions.some((t) => t.cardId === card.id) || data.cardPayments.some((p) => p.cardId === card.id));
  const cd = Number(c.closingDay), pd = Number(c.payDay);
  const ok = c.name.trim() && c.payAccountId && Number.isInteger(cd) && cd >= 0 && cd <= 31 && Number.isInteger(pd) && pd >= 1 && pd <= 31;
  return (
    <fieldset className="sub">
      <legend>{card.id ? 'カードを編集' : 'カードを追加'}</legend>
      <Field label="名前"><input type="text" value={c.name} onChange={set('name')} /></Field>
      <div className="grid2">
        <Field label="締め日（0=月末）"><input type="number" inputMode="numeric" min="0" max="31" value={c.closingDay} onChange={set('closingDay')} /></Field>
        <Field label="支払日"><input type="number" inputMode="numeric" min="1" max="31" value={c.payDay} onChange={set('payDay')} /></Field>
      </div>
      <div className="grid2">
        <Field label="支払月">
          <select value={c.payMonthOffset} onChange={(e) => setC((x) => ({ ...x, payMonthOffset: Number(e.target.value) }))}>
            <option value={0}>締めた月</option><option value={1}>翌月</option><option value={2}>翌々月</option>
          </select>
        </Field>
        <Field label="引き落とし口座"><AccountSelect data={data} value={c.payAccountId} onChange={(v) => setC((x) => ({ ...x, payAccountId: v }))} /></Field>
      </div>
      {used && <p className="help">※締め日・支払日を変えると、過去の請求のまとまりも再計算されます。</p>}
      <div className="form-actions">
        {card.id && !used && <button type="button" className="btn danger" onClick={() => onDelete(card.id)}>削除</button>}
        <span className="spacer" />
        <button type="button" className="btn" onClick={onClose}>キャンセル</button>
        <button type="button" className="btn primary" disabled={!ok} onClick={() => onSave({ id: c.id || newId(), name: c.name.trim(), payAccountId: c.payAccountId, closingDay: cd, payDay: pd, payMonthOffset: c.payMonthOffset })}>保存</button>
      </div>
    </fieldset>
  );
}

// ---------- データ ----------
function DataIO({ data, replaceData, today }) {
  const fileRef = useRef(null);
  const [result, setResult] = useState(null);
  const [issues, setIssues] = useState(null);

  async function onFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const res = await readJsonFile(file);
    if (!res.ok) { setResult({ ok: false, errors: res.errors }); return; }
    const n = res.data.transactions.length;
    if (!confirm(`「${file.name}」を読み込みます（取引 ${n} 件）。\n現在のデータは置き換えられます（直前の状態はバックアップされます）。よろしいですか？`)) return;
    backupCurrent();
    replaceData(res.data);
    setResult({ ok: true, msg: `読み込みました（取引 ${n} 件・予定 ${res.data.plans.length} 件）` });
  }

  return (
    <section className="card block">
      <h2>データ</h2>
      <p className="help">データはこの端末のブラウザ（localStorage）にだけ保存されます。定期的にエクスポートしてバックアップしてください。</p>
      <div className="btn-row">
        <button type="button" className="btn primary" onClick={() => downloadJson(data)}>エクスポート（JSON）</button>
        <button type="button" className="btn" onClick={() => fileRef.current?.click()}>インポート</button>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={onFile} />
      </div>
      {result && (result.ok ? <p className="ok-msg">{result.msg}</p> : (
        <div className="alert danger">
          読み込めませんでした（データは変更していません）:
          <ul>{result.errors.slice(0, 30).map((e, i) => <li key={i}>{e}</li>)}</ul>
          {result.errors.length > 30 && <p>…ほか {result.errors.length - 30} 件</p>}
        </div>
      ))}
      <div className="btn-row">
        <button type="button" className="btn" onClick={() => setIssues(verify(data, today))}>データを検証</button>
        {hasBackup() && <button type="button" className="btn" onClick={() => {
          const r = restoreBackup();
          if (r?.ok && confirm('インポート前の状態に戻しますか？')) replaceData(r.data);
        }}>インポート前に戻す</button>}
      </div>
      {issues && (issues.length === 0
        ? <p className="ok-msg">問題は見つかりませんでした（合計は全て明細から再計算して一致）。</p>
        : <div className="alert warn"><ul>{issues.map((x, i) => <li key={i}>{x}</li>)}</ul></div>)}
      <Collapse summary="すべてのデータを消去">
        <p className="help">消去前に自動でバックアップします（「インポート前に戻す」で復元可）。</p>
        <button type="button" className="btn danger" onClick={() => {
          if (confirm('全データを消去して初期状態に戻します。本当によろしいですか？') && confirm('最終確認: 消去しますか？')) { backupCurrent(); replaceData(defaultData()); }
        }}>全データを消去</button>
      </Collapse>
    </section>
  );
}
