import { useEffect, useRef, useState } from 'react';
import { parseVoiceText } from '../lib/voice.js';

const SR = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;

const ERROR_MSG = {
  'not-allowed': 'マイクの使用が許可されていません。ブラウザの設定で許可するか、下の入力欄を使ってください。',
  'service-not-allowed': 'この環境では音声認識が使えません。下の入力欄（キーボードの音声入力も可）を使ってください。',
  'no-speech': '音声が聞き取れませんでした。もう一度どうぞ。',
  'audio-capture': 'マイクが見つかりません。',
  network: '音声認識の通信に失敗しました。下の入力欄を使ってください。',
};

/**
 * 音声 or テキストで1件分を話す → ルールベースで解析 → onDraft(結果, 元テキスト) を呼ぶ。
 * 保存はしない（呼び出し側で確認画面を出す）。
 */
export default function VoiceInput({ data, today, onDraft }) {
  const [text, setText] = useState('');
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState('');
  const recRef = useRef(null);

  useEffect(() => () => recRef.current?.abort(), []);

  const submit = (t) => {
    const s = (t ?? text).trim();
    if (!s) { setError('話した内容か、テキストを入力してください'); return; }
    setError('');
    onDraft(parseVoiceText(s, data, today), s);
  };

  function start() {
    if (!SR) return;
    setError(''); setInterim('');
    const rec = new SR();
    rec.lang = 'ja-JP';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    let finalText = '';
    rec.onresult = (e) => {
      let tmp = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalText += r[0].transcript; else tmp += r[0].transcript;
      }
      setInterim(finalText + tmp);
    };
    rec.onerror = (e) => { setError(ERROR_MSG[e.error] || `音声認識エラー: ${e.error}`); };
    rec.onend = () => {
      setListening(false);
      recRef.current = null;
      if (finalText.trim()) {
        setText(finalText.trim());
        setInterim('');
        submit(finalText);
      }
    };
    try {
      rec.start();
      recRef.current = rec;
      setListening(true);
    } catch (e) {
      setError(`音声認識を開始できません: ${e.message}`);
    }
  }
  const stop = () => recRef.current?.stop();

  return (
    <section className="card block voice">
      <h2>音声で記録</h2>
      <div className="voice-row">
        <button
          type="button"
          className={`mic${listening ? ' on' : ''}`}
          onClick={listening ? stop : start}
          disabled={!SR}
          aria-label={listening ? '音声入力を止める' : '音声入力を始める'}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-2.08A7 7 0 0 0 19 12h-2Z" /></svg>
        </button>
        <p className="voice-status">
          {listening ? (interim || '聞き取り中… 話し終わると自動で解析します') : SR ? 'マイクを押して話してください' : 'この環境では音声認識が使えません。下の入力欄を使ってください（キーボードの音声入力も使えます）'}
        </p>
      </div>
      <form className="voice-text" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <input type="text" value={text} onChange={(e) => setText(e.target.value)} placeholder="例: 昨日ランチ1200円PayPay" enterKeyHint="go" />
        <button type="submit" className="btn primary">解析</button>
      </form>
      <p className="help">金額は「○○円」、日付は「昨日」、口座は「SMBC・銀行／PayPay／IC・交通系／カード」、種別は「チャージ／経費・立替／もらった」で読み取ります。解析後に確認画面が出ます。</p>
      {error && <p className="field-error">{error}</p>}
    </section>
  );
}

/** 確認画面の上に出す、認識テキストと判定できなかった項目の案内 */
export function VoiceBanner({ text, result }) {
  const { draft, detected } = result;
  const warn = [];
  if (!detected.amount) warn.push('金額');
  if (!detected.account) warn.push(draft.type === 'transfer' ? '振替元・振替先' : '口座');
  if ((draft.type === 'expense' || draft.type === 'advance') && !detected.category) warn.push('カテゴリ（「その他」にしました）');
  return (
    <div className="voice-banner">
      <div className="vb-text">「{text}」</div>
      {warn.length > 0
        ? <div className="vb-warn">読み取れなかった項目: {warn.join('・')}。確認して入力してください。</div>
        : <div className="vb-ok">すべての項目を読み取りました。内容を確認してOKを押してください。</div>}
    </div>
  );
}
