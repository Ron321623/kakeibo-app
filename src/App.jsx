import { useCallback, useEffect, useRef, useState } from 'react';
import { loadData, saveData } from './lib/storage.js';
import { todayStr, ymOf } from './lib/date.js';
import { TYPE_LABELS } from './lib/schema.js';
import Dashboard from './components/Dashboard.jsx';
import TxForm from './components/TxForm.jsx';
import TxList from './components/TxList.jsx';
import Stats from './components/Stats.jsx';
import Manage from './components/Manage.jsx';
import Settings from './components/Settings.jsx';
import { Modal } from './components/ui.jsx';
import VoiceInput, { VoiceBanner } from './components/VoiceInput.jsx';

const TABS = [
  { key: 'home', label: 'ホーム', icon: '⌂' },
  { key: 'add', label: '記録', icon: '＋' },
  { key: 'list', label: '一覧', icon: '≡' },
  { key: 'stats', label: '集計', icon: '▥' },
  { key: 'manage', label: '管理', icon: '☑' },
  { key: 'settings', label: '設定', icon: '⚙' },
];

/** 日付が変わったら再描画（アプリを開きっぱなしでも「今日」がずれない） */
function useToday() {
  const [today, setToday] = useState(todayStr());
  useEffect(() => {
    const tick = () => setToday(todayStr());
    const id = setInterval(tick, 60 * 1000);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', tick); };
  }, []);
  return today;
}

export default function App() {
  const [initial] = useState(() => loadData());
  const loadErrors = initial.errors;
  const [data, setData] = useState(initial.data);
  const dataRef = useRef(initial.data);
  const [saveFailed, setSaveFailed] = useState(false);
  const [tab, setTab] = useState('home');
  const [section, setSection] = useState('pending');
  const today = useToday();
  const [ym, setYm] = useState(ymOf(todayStr()));
  const [form, setForm] = useState(null); // { initial, lockType, title }
  const [flash, setFlash] = useState('');
  const [addKey, setAddKey] = useState(0);

  const commit = useCallback((next) => {
    dataRef.current = next;
    setData(next);
    setSaveFailed(!saveData(next));
  }, []);

  /** データ変更は必ずこれを通す（複製して変更→保存） */
  const update = useCallback((mutator) => {
    const draft = structuredClone(dataRef.current);
    mutator(draft);
    commit(draft);
  }, [commit]);

  const showFlash = (m) => { setFlash(m); setTimeout(() => setFlash(''), 2200); };

  function saveTx(tx, { extraTxs = [], newSettlement } = {}) {
    update((d) => {
      if (newSettlement) d.settlements.push(newSettlement);
      const i = d.transactions.findIndex((t) => t.id === tx.id);
      if (i >= 0) d.transactions[i] = tx; else d.transactions.push(tx);
      d.transactions.push(...extraTxs);
    });
    showFlash(`${TYPE_LABELS[tx.type]}を記録しました`);
  }

  function deleteTx(id) {
    update((d) => {
      const t = d.transactions.find((x) => x.id === id);
      d.transactions = d.transactions.filter((x) => x.id !== id);
      for (const x of d.transactions) {
        if (x.offsetForId === id) delete x.offsetForId;
        // 未収から変換した入金を消したら未収に戻す
        if (x.type === 'receivable' && x.incomeId === id) { x.status = 'open'; delete x.incomeId; delete x.receivedDate; }
      }
      if (t?.type === 'receivable' && t.incomeId) {
        const inc = d.transactions.find((x) => x.id === t.incomeId);
        if (inc) delete inc.receivableId;
      }
      for (const r of d.reconciliations) if (r.txId === id) r.txId = null;
    });
    showFlash('削除しました');
  }

  const openTxForm = (initial, opts = {}) => setForm({ initial, ...opts });
  const go = (t, s) => { setTab(t); if (s) setSection(s); window.scrollTo(0, 0); };

  return (
    <div className="app">
      <header className="top">
        <h1>家計簿</h1>
        <span className="muted">{today}</span>
      </header>

      {loadErrors.length > 0 && (
        <div className="alert danger">保存データに問題があります: {loadErrors.slice(0, 5).join(' / ')}（設定 → データを検証）</div>
      )}
      {saveFailed && <div className="alert danger">保存に失敗しました。ストレージの空き・プライベートモードを確認し、すぐにエクスポートしてください。</div>}

      <main>
        {tab === 'home' && <Dashboard data={data} today={today} onEditTx={(t) => openTxForm(t)} onGo={go} onAdd={() => go('add')} />}
        {tab === 'add' && (
          <VoiceInput data={data} today={today} onDraft={(result, text) => setForm({
            initial: result.draft, title: '内容を確認', submitLabel: 'OK（保存）', banner: <VoiceBanner text={text} result={result} />,
          })} />
        )}
        {tab === 'add' && (
          <section className="card">
            <h2 className="pad">手入力で記録</h2>
            <TxForm key={addKey} data={data} onSave={(tx, extra) => { saveTx(tx, extra); setAddKey((k) => k + 1); }} />
          </section>
        )}
        {tab === 'list' && <TxList data={data} ym={ym} setYm={setYm} onEditTx={(t) => openTxForm(t)} />}
        {tab === 'stats' && <Stats data={data} ym={ym} setYm={setYm} today={today} />}
        {tab === 'manage' && <Manage data={data} update={update} openTxForm={openTxForm} section={section} setSection={setSection} today={today} ym={ym} setYm={setYm} />}
        {tab === 'settings' && <Settings data={data} update={update} replaceData={commit} today={today} />}
      </main>

      {form && (
        <Modal title={form.title || (form.initial.id ? `${TYPE_LABELS[form.initial.type]}を編集` : '記録する')} onClose={() => setForm(null)}>
          <TxForm
            data={data}
            initial={form.initial}
            lockType={form.lockType}
            submitLabel={form.submitLabel}
            banner={form.banner}
            onSave={(tx, extra) => { saveTx(tx, extra); setForm(null); }}
            onDelete={(id) => { deleteTx(id); setForm(null); }}
            onCancel={() => setForm(null)}
          />
        </Modal>
      )}

      {flash && <div className="flash" role="status">{flash}</div>}

      <nav className="tabbar">
        {TABS.map((t) => (
          <button key={t.key} type="button" className={tab === t.key ? 'on' : ''} onClick={() => go(t.key)}>
            <span className="ti">{t.icon}</span><span>{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
