import { useRef, useState } from 'react';
import { backupCurrent, downloadJson, hasBackup, readJsonFile, restoreBackup } from '../lib/storage.js';

/** 設定: インポート / エクスポートのみ */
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
      <section className="card block">
        <h2>データ</h2>
        <div className="btn-row">
          <button type="button" className="btn primary" onClick={() => fileRef.current?.click()}>インポート</button>
          <button type="button" className="btn" onClick={() => downloadJson(data)}>エクスポート</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={onFile} />
        </div>
        {hasBackup() && (
          <div className="btn-row">
            <button type="button" className="btn small" onClick={() => {
              const r = restoreBackup();
              if (r?.ok && confirm('インポート前の状態に戻しますか？')) { replaceData(r.data); setResult({ ok: true, msg: 'インポート前の状態に戻しました' }); }
            }}>インポート前に戻す</button>
          </div>
        )}
        {result && (result.ok ? <p className="ok-msg">{result.msg}</p> : (
          <div className="alert danger">
            読み込めませんでした（データは変更していません）
            <ul>{result.errors.slice(0, 30).map((e, i) => <li key={i}>{e}</li>)}</ul>
            {result.errors.length > 30 && <p>ほか {result.errors.length - 30} 件</p>}
          </div>
        ))}
      </section>
    </div>
  );
}
