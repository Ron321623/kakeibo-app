import { useCallback, useEffect, useState } from 'react';
import { loadData, saveData } from './lib/storage.js';
import { todayStr, ymOf } from './lib/date.js';
import Dashboard from './components/Dashboard.jsx';
import TxList from './components/TxList.jsx';
import Settings from './components/Settings.jsx';

const TABS = [
  { key: 'home', label: 'ホーム', icon: '⌂' },
  { key: 'list', label: '履歴', icon: '≡' },
  { key: 'settings', label: '設定', icon: '⚙' },
];

/** 日付が変わったら再描画（開きっぱなしでも「今日」がずれない） */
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

/** 見る専用ダッシュボード。データの変更はインポートのみ */
export default function App() {
  const [initial] = useState(() => loadData());
  const [data, setData] = useState(initial.data);
  const [saveFailed, setSaveFailed] = useState(false);
  const [tab, setTab] = useState('home');
  const today = useToday();
  const [ym, setYm] = useState(ymOf(todayStr()));

  const replaceData = useCallback((next) => {
    setData(next);
    setSaveFailed(!saveData(next));
  }, []);

  return (
    <div className="app">
      <header className="top">
        <h1>家計簿</h1>
        <span className="muted">{today}</span>
      </header>

      {initial.errors.length > 0 && <div className="alert danger">保存データに問題があります: {initial.errors.slice(0, 5).join(' / ')}</div>}
      {saveFailed && <div className="alert danger">保存に失敗しました</div>}

      <main>
        {tab === 'home' && <Dashboard data={data} today={today} />}
        {tab === 'list' && <TxList data={data} ym={ym} setYm={setYm} />}
        {tab === 'settings' && <Settings data={data} replaceData={replaceData} />}
      </main>

      <nav className="tabbar">
        {TABS.map((t) => (
          <button key={t.key} type="button" className={tab === t.key ? 'on' : ''} onClick={() => { setTab(t.key); window.scrollTo(0, 0); }}>
            <span className="ti">{t.icon}</span><span>{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
