import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultData } from './schema.js';
import { parseJaNumber, parseVoiceText } from './voice.js';

const data = defaultData();
const T = '2026-12-06';
const p = (s) => parseVoiceText(s, data, T).draft;

test('漢数字・全角・カンマの金額', () => {
  assert.equal(parseJaNumber('1200'), 1200);
  assert.equal(parseJaNumber('１，２００'), 1200);
  assert.equal(parseJaNumber('千二百'), 1200);
  assert.equal(parseJaNumber('1万2000'), 12000);
  assert.equal(parseJaNumber('三万五千'), 35000);
  assert.equal(parseJaNumber('十'), 10);
});

test('支出: 昨日・外食・PayPay', () => {
  const d = p('昨日ランチ1200円PayPayで払った');
  assert.equal(d.type, 'expense');
  assert.equal(d.date, '2026-12-05');
  assert.equal(d.amount, 1200);
  assert.equal(d.accountId, 'paypay');
  assert.equal(d.category, '外食');
  assert.equal(d.desc, 'ランチ');
});

test('支出: 日付なしは今日、カード払い、交通', () => {
  const d = p('電車代 420円 カード');
  assert.equal(d.date, T);
  assert.equal(d.cardId, 'card');
  assert.equal(d.accountId, undefined);
  assert.equal(d.category, '交通');
  assert.equal(d.amount, 420);
});

test('カテゴリ不明はその他、本→学習', () => {
  assert.equal(p('謎の買い物 500円').category, 'その他');
  assert.equal(p('本 1500円 銀行').category, '学習');
  assert.equal(p('本 1500円 銀行').accountId, 'smbc');
  assert.equal(p('日本茶 300円').category, 'その他');
});

test('振替: チャージ', () => {
  const d = p('SMBCからPayPayに5000円チャージ');
  assert.equal(d.type, 'transfer');
  assert.equal(d.fromAccountId, 'smbc');
  assert.equal(d.toAccountId, 'paypay');
  assert.equal(d.amount, 5000);
  const d2 = p('交通系に3000円チャージした');
  assert.equal(d2.toAccountId, 'ic');
  assert.equal(d2.fromAccountId, 'smbc');
});

test('立替・入金', () => {
  const a = p('経費でバス代 230円 IC');
  assert.equal(a.type, 'advance');
  assert.equal(a.accountId, 'ic');
  assert.equal(a.category, '交通');
  const i = p('祖母から一万円もらった ペイペイ');
  assert.equal(i.type, 'income');
  assert.equal(i.amount, 10000);
  assert.equal(i.accountId, 'paypay');
  assert.equal(i.desc, '祖母');
});

test('金額なしでも下書きは作る（確認画面で入力）', () => {
  const d = p('夕飯');
  assert.equal(d.amount, undefined);
  assert.equal(d.category, '外食');
});
