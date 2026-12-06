import { useCallback, useEffect, useState } from 'react';
import { loadData, saveData } from './lib/storage.js';
import { todayStr } from './lib/date.js';
import Dashboard from './components/Dashboard.jsx';
import Analysis from './components/Analysis.jsx';
import Settings from './components/Settings.jsx';

const TABS = [
  { key: 'home', label: 'ホーム' },
  { key: 'analysis', label: '分析' },
  { key: 'settings', label: '設定' },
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

  const replaceData = useCallback((next) => {
    setData(next);
    setSaveFailed(!saveData(next));
  }, []);

  return (
    <div className="app">
      {initial.errors.length > 0 && <div className="alert">保存データに問題があります: {initial.errors.slice(0, 5).join(' / ')}</div>}
      {saveFailed && <div className="alert">保存に失敗しました</div>}

      <main className="content">
        {tab === 'home' && <Dashboard data={data} today={today} />}
        {tab === 'analysis' && <Analysis data={data} today={today} />}
        {tab === 'settings' && <Settings data={data} replaceData={replaceData} />}
      </main>

      <nav className="tabbar" aria-label="メニュー">
        {TABS.map((t) => (
          <button key={t.key} type="button" className={tab === t.key ? 'on' : ''} aria-current={tab === t.key ? 'page' : undefined}
            onClick={() => { setTab(t.key); window.scrollTo(0, 0); }}>
            {t.label}
          </button>
        ))}
      </nav>
    </div>
  );
}
