import { isDate, isYm, ymOf } from './date.js';

export const SCHEMA_VERSION = 1;

export const CATEGORIES = ['食費', '外食', '交通', '日用品', '趣味・デスク機材', '衣服', '交際', '学習', '医療', 'サークル費', '特別費', 'その他'];
export const TYPE_LABELS = {
  expense: '支出', income: '入金', transfer: '振替', advance: '立替',
  pending: '保留', receivable: '未収', adjust: '調整',
};
export const TYPES = Object.keys(TYPE_LABELS);
export const DEFAULT_CARD_NAME = 'VPASS（三井住友カード）';
const OLD_DEFAULT_CARD_NAME = 'クレジットカード';
/** 支払い手段（口座 or カード）を持つ種類 */
export const CHARGE_TYPES = ['expense', 'advance', 'pending'];
export const BUCKET_LABELS = { current: '今月分', previous: '先月分' };
export const SETTLEMENT_STATUS = { open: '未申請', submitted: '申請済', done: '精算済' };

export function newId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** 初期状態。個人のデータは一切含めない（口座の枠だけ） */
export function defaultData() {
  return {
    version: SCHEMA_VERSION,
    settings: { monthlyLimit: 100000, warnRatio: 0.8 },
    accounts: [
      { id: 'smbc', name: 'SMBC', openingBalance: 0, openingDate: '', active: true },
      { id: 'paypay', name: 'PayPay', openingBalance: 0, openingDate: '', active: true },
      { id: 'ic', name: '交通系IC', openingBalance: 0, openingDate: '', active: true },
      { id: 'cash', name: '現金', openingBalance: 0, openingDate: '', active: false },
    ],
    cards: [
      { id: 'card', name: DEFAULT_CARD_NAME, payAccountId: 'smbc', closingDay: 0, payDay: 28, payMonthOffset: 1 },
    ],
    transactions: [],
    plans: [],
    cardPayments: [],
    settlements: [],
    loans: [],
    reconciliations: [],
  };
}

const isPosInt = (n) => Number.isSafeInteger(n) && n > 0;
const isNonNegInt = (n) => Number.isSafeInteger(n) && n >= 0;

/**
 * インポート/読み込み時の正規化と検証。
 * 欠けている配列は補い、id が無ければ付与する（手書きの初期データJSONを想定）。
 * 1件でもエラーがあれば ok=false（壊れたデータは取り込まない）。
 */
export function normalizeData(input) {
  const errors = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, errors: ['JSONのトップレベルがオブジェクトではありません'] };
  }
  if (input.version != null && input.version > SCHEMA_VERSION) {
    errors.push(`新しい形式のデータです（version ${input.version}）。アプリを更新してください`);
  }
  const base = defaultData();
  const d = {
    version: SCHEMA_VERSION,
    settings: { ...base.settings, ...(input.settings || {}) },
    accounts: Array.isArray(input.accounts) ? input.accounts : base.accounts,
    cards: Array.isArray(input.cards) ? input.cards : base.cards,
  };
  for (const k of ['transactions', 'plans', 'cardPayments', 'settlements', 'loans', 'reconciliations']) {
    d[k] = Array.isArray(input[k]) ? input[k] : [];
  }
  const withId = (arr) => arr.map((x) => ({ ...x, id: x.id ? String(x.id) : newId() }));
  for (const k of ['accounts', 'cards', 'transactions', 'plans', 'cardPayments', 'settlements', 'loans', 'reconciliations']) {
    d[k] = withId(d[k]);
  }
  d.loans = d.loans.map((l) => ({ ...l, repayments: withId(Array.isArray(l.repayments) ? l.repayments : []) }));

  if (!isNonNegInt(d.settings.monthlyLimit)) errors.push('settings.monthlyLimit は0以上の整数にしてください');
  if (!(d.settings.warnRatio > 0 && d.settings.warnRatio <= 1)) errors.push('settings.warnRatio は0〜1にしてください');

  const accIds = new Set(d.accounts.map((a) => a.id));
  const cardIds = new Set(d.cards.map((c) => c.id));
  const settleIds = new Set(d.settlements.map((s) => s.id));
  const planIds = new Set(d.plans.map((p) => p.id));
  const txIds = new Set();
  const dup = (set, id, where) => { if (set.has(id)) errors.push(`${where}: id「${id}」が重複しています`); set.add(id); };

  const seenAcc = new Set();
  d.accounts = d.accounts.map((a) => {
    dup(seenAcc, a.id, '口座');
    const acc = { openingBalance: 0, openingDate: '', active: true, ...a };
    if (!acc.name) errors.push(`口座 ${a.id}: name がありません`);
    if (!Number.isSafeInteger(acc.openingBalance)) errors.push(`口座 ${acc.name}: openingBalance が整数ではありません`);
    if (acc.openingDate && !isDate(acc.openingDate)) errors.push(`口座 ${acc.name}: openingDate が不正です`);
    return acc;
  });
  d.cards = d.cards.map((c) => {
    const card = { closingDay: 0, payDay: 28, payMonthOffset: 1, ...c };
    // 旧バージョンの既定カード名を新しい表示名に置き換える
    if (card.id === 'card' && card.name === OLD_DEFAULT_CARD_NAME) card.name = DEFAULT_CARD_NAME;
    if (!accIds.has(card.payAccountId)) errors.push(`カード ${card.name}: 引き落とし口座 ${card.payAccountId} がありません`);
    if (!(Number.isInteger(card.closingDay) && card.closingDay >= 0 && card.closingDay <= 31)) errors.push(`カード ${card.name}: closingDay は0(月末)〜31`);
    if (!(Number.isInteger(card.payDay) && card.payDay >= 1 && card.payDay <= 31)) errors.push(`カード ${card.name}: payDay は1〜31`);
    if (!(Number.isInteger(card.payMonthOffset) && card.payMonthOffset >= 0 && card.payMonthOffset <= 3)) errors.push(`カード ${card.name}: payMonthOffset は0〜3`);
    return card;
  });

  d.transactions = d.transactions.map((t, i) => {
    const where = `取引${i + 1}件目（${t.date || '日付なし'} ${t.desc || ''}）`;
    dup(txIds, t.id, where);
    const tx = { desc: '', note: '', ...t };
    if (!TYPES.includes(tx.type)) errors.push(`${where}: type「${tx.type}」は不正です`);
    if (!isDate(tx.date)) errors.push(`${where}: date は YYYY-MM-DD 形式にしてください`);
    if (!isPosInt(tx.amount)) errors.push(`${where}: amount は1以上の整数円にしてください`);
    const needAcc = (key) => { if (!accIds.has(tx[key])) errors.push(`${where}: ${key}「${tx[key]}」の口座がありません`); };
    if (CHARGE_TYPES.includes(tx.type)) {
      if (tx.cardId) { if (!cardIds.has(tx.cardId)) errors.push(`${where}: cardId「${tx.cardId}」のカードがありません`); }
      else needAcc('accountId');
      if (tx.settlementId && !settleIds.has(tx.settlementId)) errors.push(`${where}: settlementId がありません`);
    }
    if (tx.type === 'expense') {
      if (!CATEGORIES.includes(tx.category)) errors.push(`${where}: category「${tx.category}」は不正です`);
      // 判定（judgment）は廃止。既存データに残っていても無視する
      tx.coveredAmount = tx.coveredAmount ?? 0;
      if (!isNonNegInt(tx.coveredAmount) || tx.coveredAmount > tx.amount) errors.push(`${where}: coveredAmount は0〜amountの整数`);
      if (tx.planId && !planIds.has(tx.planId)) errors.push(`${where}: planId がありません`);
    }
    if (tx.type === 'income' || tx.type === 'adjust') needAcc('accountId');
    if (tx.type === 'adjust' && !['in', 'out'].includes(tx.direction)) errors.push(`${where}: direction は in / out`);
    if (tx.type === 'transfer') {
      needAcc('fromAccountId'); needAcc('toAccountId');
      if (tx.fromAccountId === tx.toAccountId) errors.push(`${where}: 振替元と振替先が同じです`);
    }
    if (tx.type === 'receivable') {
      tx.status = tx.status || 'open';
      tx.showIn = tx.showIn || 'none';
      if (!['open', 'received'].includes(tx.status)) errors.push(`${where}: status は open / received`);
      if (tx.expectedDate && !isDate(tx.expectedDate)) errors.push(`${where}: expectedDate が不正です`);
      if (tx.accountId && !accIds.has(tx.accountId)) errors.push(`${where}: accountId がありません`);
    }
    return tx;
  });

  d.plans = d.plans.map((p, i) => {
    const plan = { bucket: 'current', ...p };
    if (!plan.month && isDate(plan.date)) plan.month = ymOf(plan.date);
    const where = `予定${i + 1}件目（${plan.desc || ''}）`;
    if (!isYm(plan.month)) errors.push(`${where}: month は YYYY-MM`);
    if (plan.date && !isDate(plan.date)) errors.push(`${where}: date が不正です`);
    if (!isPosInt(plan.amount)) errors.push(`${where}: amount は1以上の整数円`);
    if (!['in', 'out'].includes(plan.direction)) errors.push(`${where}: direction は in / out`);
    if (!['current', 'previous'].includes(plan.bucket)) errors.push(`${where}: bucket は current / previous`);
    return plan;
  });
  for (const p of d.cardPayments) {
    if (!cardIds.has(p.cardId) || !accIds.has(p.accountId) || !isDate(p.payDate) || !isDate(p.date) || !isPosInt(p.amount)) {
      errors.push(`カード引き落とし記録 ${p.payDate || ''}: 項目が不正です`);
    }
  }
  for (const l of d.loans) {
    if (!l.person || !isPosInt(l.amount) || !isDate(l.date)) errors.push(`貸付金 ${l.person || ''}: person / amount / date を確認してください`);
    if (l.accountId && !accIds.has(l.accountId)) errors.push(`貸付金 ${l.person}: accountId がありません`);
    for (const r of l.repayments) if (!isPosInt(r.amount) || !isDate(r.date)) errors.push(`貸付金 ${l.person}: 返済記録が不正です`);
  }
  d.settlements = d.settlements.map((s) => ({ status: 'open', ...s }));

  return { ok: errors.length === 0, errors, data: d };
}
