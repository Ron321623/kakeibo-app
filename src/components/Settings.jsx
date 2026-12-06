import { useRef, useState } from 'react';
import { backupCurrent, downloadJson, readJsonFile } from '../lib/storage.js';
import { PageHead } from './ui.jsx';

const APP_VERSION = '1.0';

/** 設定: データの管理（インポート / エクスポート） */
export default function Settings({ data, replaceData }) {
  const fileRef = useRef(null);
  const [result, setResult] = useState(null);

  async function onFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const res = await readJsonFile(file);
    if (!res.ok) { setResult({ ok: false, errors: res.errors }); return; }
    const n = res.data.transactions.length;
    if (!confirm(`「${file.name}」を読み込みます（取引 ${n} 件）。現在のデータは置き換えられます。よろしいですか？`)) return;
    backupCurrent();
    replaceData(res.data);
    setResult({ ok: true, msg: `読み込みました（取引 ${n} 件）` });
  }

  return (
    <div className="settings">
      <PageHead title="設定" sub="データの管理" />

      <button type="button" className="panel action" onClick={() => fileRef.current?.click()}>
        <span className="dot" style={{ background: 'var(--pink)' }} />
        <span className="action-text"><strong>データをインポート</strong><small>JSONファイルからデータを読み込む</small></span>
      </button>
      <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={onFile} />

      {result && (result.ok ? <p className="ok-msg">{result.msg}</p> : (
        <div className="alert">
          読み込めませんでした（データは変更していません）
          <ul>{result.errors.slice(0, 30).map((er, i) => <li key={i}>{er}</li>)}</ul>
          {result.errors.length > 30 && <p>ほか {result.errors.length - 30} 件</p>}
        </div>
      ))}

      <button type="button" className="panel action" onClick={() => downloadJson(data)}>
        <span className="dot" style={{ background: 'var(--yellow)' }} />
        <span className="action-text"><strong>データをエクスポート</strong><small>バックアップ用にJSONで書き出す</small></span>
      </button>

      <section className="panel info">
        <strong>データについて</strong>
        <p>データはこの端末の中だけに保存されます。<br />金額がネットに出ることはありません。<br />定期的にエクスポートして<br />バックアップを取ってください。</p>
      </section>

      <section className="panel info">
        <span className="panel-label">アプリ情報</span>
        <p className="info-line">バージョン {APP_VERSION} ／ 保存先：この端末（localStorage）</p>
      </section>
    </div>
  );
}
