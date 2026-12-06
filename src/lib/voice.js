// 音声入力テキストの解析（ルールベース: キーワード＋正規表現）。AI・外部APIは使わない。
import { todayStr } from './date.js';

/** 漢数字を含む数字列を整数に変換（例: "1万2000" "千二百" "３，５００"）。不正なら NaN */
export function parseJaNumber(src) {
  const s = src
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[,，、\s]/g, '');
  if (/^\d+$/.test(s)) return Number(s);
  const DIG = { 〇: 0, 零: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  const SMALL = { 十: 10, 百: 100, 千: 1000 };
  const BIG = { 万: 10000, 億: 100000000 };
  let total = 0, section = 0, num = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (/\d/.test(c)) {
      let j = i;
      while (j < s.length && /\d/.test(s[j])) j++;
      num = Number(s.slice(i, j));
      i = j - 1;
    } else if (c in DIG) {
      num = (num ?? 0) * 10 + DIG[c];
    } else if (c in SMALL) {
      section += (num ?? 1) * SMALL[c];
      num = null;
    } else if (c in BIG) {
      total += (section + (num ?? 0) || 1) * BIG[c];
      section = 0; num = null;
    } else {
      return NaN;
    }
  }
  const n = total + section + (num ?? 0);
  return Number.isSafeInteger(n) ? n : NaN;
}

const NUM_CHARS = '0-9０-９,，〇零一二三四五六七八九十百千万億';
const AMOUNT_RE = new RegExp(`([${NUM_CHARS}]+)\\s*円`);

/** 口座キーワード。順に判定（「カード」はカード払い） */
const ACCOUNT_RULES = [
  { id: 'smbc', re: /SMBC|ＳＭＢＣ|エスエムビーシー|三井住友銀行|銀行/i },
  { id: 'paypay', re: /PayPay|ＰａｙＰａｙ|ペイペイ|paypay/i },
  { id: 'ic', re: /交通系(?:IC|ＩＣ|アイシー)?|IC(?:カード)?|ＩＣ|アイシー|Suica|スイカ|PASMO|パスモ/i },
];
const CARD_RE = /VPASS|ブイパス|クレジットカード|クレカ|カード/i;

const TYPE_RULES = [
  { type: 'transfer', re: /チャージ/ },
  { type: 'advance', re: /経費|立替|立て替え|たてかえ/ },
  { type: 'income', re: /もらった|貰った|もらいました/ },
];

/** カテゴリ推定キーワード（上から順に最初に当たったもの） */
export const CATEGORY_RULES = [
  { category: '交通', re: /電車|バス|タクシー|新幹線|地下鉄|運賃|定期券|交通費/ },
  { category: '外食', re: /ランチ|ご飯|ごはん|夕飯|夕食|昼飯|昼ごはん|晩ご飯|晩飯|朝ご飯|外食|カフェ|ラーメン|定食|居酒屋|マック|スタバ|弁当/ },
  { category: '学習', re: /(?<!日)本(?!当|日|人)|参考書|書籍|教科書|講座|勉強|学習|問題集/ },
  { category: '食費', re: /スーパー|食材|食料|食品|野菜|肉|コンビニ|お菓子|飲み物/ },
  { category: '日用品', re: /日用品|洗剤|ティッシュ|トイレットペーパー|シャンプー|ドラッグストア|ドラスト|100均|百均/ },
  { category: '衣服', re: /服|シャツ|ズボン|パンツ|靴|スニーカー|コート|ジャケット|衣類/ },
  { category: '交際', re: /飲み会|プレゼント|交際|誕生日|お祝い|デート/ },
  { category: '医療', re: /病院|薬|歯医者|医療|診察|クリニック|眼科|皮膚科/ },
  { category: 'サークル費', re: /サークル|部費/ },
  { category: '趣味・デスク機材', re: /キーボード|マウス|モニター|ディスプレイ|デスク|ガジェット|ゲーム|趣味|ケーブル|ヘッドホン|イヤホン/ },
];

function shiftDate(today, days) {
  const d = new Date(`${today}T00:00:00`);
  d.setDate(d.getDate() + days);
  return todayStr(d);
}

/**
 * 音声テキストを取引の下書きに変換する。保存はしない（確認画面で編集→OK）。
 * 戻り値: { draft, detected: { amount, date, type, account, category }, rest }
 */
export function parseVoiceText(text, data, today = todayStr()) {
  let rest = ` ${String(text || '').trim()} `;
  const detected = {};
  const cut = (re) => { rest = rest.replace(re, ' '); };

  // 金額: 「○○円」
  let amount;
  const am = rest.match(AMOUNT_RE);
  if (am) {
    const n = parseJaNumber(am[1]);
    if (Number.isSafeInteger(n) && n > 0) { amount = n; detected.amount = true; }
    cut(am[0]);
  }

  // 日付: 「昨日」なら前日（「一昨日/おととい」は2日前）。なければ今日
  let date = today;
  if (/一昨日|おととい/.test(rest)) { date = shiftDate(today, -2); detected.date = 'おととい'; cut(/一昨日|おととい/); }
  else if (/昨日|きのう/.test(rest)) { date = shiftDate(today, -1); detected.date = '昨日'; cut(/昨日|きのう/); }
  else cut(/今日|きょう/);

  // 種別
  let type = 'expense';
  for (const r of TYPE_RULES) if (r.re.test(rest)) { type = r.type; detected.type = true; break; }

  // 口座（出現位置と「から」「に/へ」で振替元・振替先を判断）
  const accIds = new Set(data.accounts.map((a) => a.id));
  const found = [];
  for (const r of ACCOUNT_RULES) {
    if (!accIds.has(r.id)) continue;
    const m = rest.match(r.re);
    if (!m) continue;
    const after = rest.slice(m.index + m[0].length, m.index + m[0].length + 3);
    found.push({ id: r.id, index: m.index, from: /^\s*から/.test(after), to: /^\s*(に|へ)/.test(after) });
    cut(new RegExp(`${r.re.source}\\s*(から|に|へ|で|の|払い)?`, r.re.flags));
  }
  found.sort((a, b) => a.index - b.index);
  let cardId;
  if (CARD_RE.test(rest) && data.cards.length > 0) {
    cardId = data.cards[0].id;
    cut(new RegExp(`(${CARD_RE.source})\\s*(で|払い|から)?`, 'i'));
  }

  // 種別判定に使った語と、文末の動詞を内容から外す
  cut(/(を|に)?\s*(チャージ)(した|して|しました)?/);
  cut(/(の)?\s*(経費|立替|立て替え|たてかえ)(で|として|にした)?/);
  cut(/(を|から)?\s*(もらった|貰った|もらいました)/);
  cut(/(を|で)?\s*(払った|払いました|支払った|使った|使いました|買った|買いました|かかった)/);

  // カテゴリ
  let category;
  if (type === 'expense' || type === 'advance') {
    const hit = CATEGORY_RULES.find((r) => r.re.test(rest));
    category = hit ? hit.category : 'その他';
    detected.category = !!hit;
  }

  // 内容: 残りのテキスト（前後の助詞や記号を整理）
  let desc = rest.replace(/[、。,.!！?？]/g, ' ').replace(/\s+/g, ' ').trim();
  desc = desc.replace(/^(で|に|を|が|は|の|と|から)\s*/, '').replace(/\s*(で|に|を|が|は|の|と|から)$/, '').trim();

  const draft = { type, date, desc, note: '' };
  if (amount) draft.amount = amount;
  if (type === 'transfer') {
    let from = found.find((f) => f.from)?.id;
    let to = found.find((f) => f.to)?.id;
    const others = found.map((f) => f.id).filter((id) => id !== from && id !== to);
    if (!from && !to && others.length >= 2) { [from, to] = others; }
    else if (!to && others.length) to = others.shift();
    else if (!from && others.length) from = others.shift();
    if (to && !from) from = to === 'smbc' ? undefined : (accIds.has('smbc') ? 'smbc' : undefined);
    if (from) draft.fromAccountId = from;
    if (to) draft.toAccountId = to;
    if (!draft.desc) draft.desc = to ? `${data.accounts.find((a) => a.id === to)?.name}チャージ` : 'チャージ';
    detected.account = !!(from || to);
  } else {
    if (cardId && type !== 'income') draft.cardId = cardId;
    else if (found[0]) draft.accountId = found[0].id;
    detected.account = !!(draft.cardId || draft.accountId);
    if (category) draft.category = category;
    if (type === 'expense') draft.coveredAmount = 0;
  }
  if (!draft.desc) draft.desc = category && category !== 'その他' ? category : '';
  return { draft, detected, rest: desc };
}
