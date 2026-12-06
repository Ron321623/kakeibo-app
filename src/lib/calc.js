// 集計ロジック。合計・残高は保存せず、毎回ここで明細から再計算する。
import { sumInts } from './money.js';
import { addMonths, clampDay, daysInMonth, ymOf } from './date.js';
import { CATEGORIES, CHARGE_TYPES, TYPE_LABELS } from './schema.js';

/** 本人負担額（他の人の負担分を除く） */
export const ownShare = (tx) => tx.amount - (tx.coveredAmount || 0);

/**
 * 「使った分」に数える取引: expense のみ。
 * 予定（決まってる収支）から記録した支出は予定側の小計に入っているので除外（二重計上防止）。
 * advance / pending / transfer / receivable / adjust は数えない。
 */
export const isSpending = (tx) => tx.type === 'expense' && !tx.planId;

export function spendingIn(data, pred) {
  const items = data.transactions.filter((t) => isSpending(t) && pred(t));
  return { total: sumInts(items, ownShare), items };
}
export const monthSpending = (data, ym) => spendingIn(data, (t) => ymOf(t.date) === ym);
export const daySpending = (data, date) => spendingIn(data, (t) => t.date === date);

// ---------- カード ----------

/** 利用日から引き落とし日を求める。closingDay=0 は月末締め */
export function cardPayDate(card, usageDate) {
  const day = Number(usageDate.slice(8, 10));
  let cycle = ymOf(usageDate);
  if (card.closingDay > 0 && day > card.closingDay) cycle = addMonths(cycle, 1);
  return clampDay(addMonths(cycle, card.payMonthOffset ?? 1), card.payDay || 28);
}

/** 引き落とし日から、その請求の締め日を求める（この日までの利用が含まれる） */
export function cardClosingDate(card, payDate) {
  const cycle = addMonths(ymOf(payDate), -(card.payMonthOffset ?? 1));
  return clampDay(cycle, card.closingDay > 0 ? card.closingDay : 31);
}

/** カードで払った取引（支出・立替・保留）。利用時点では口座残高を減らさない */
export function cardCharges(data) {
  const cards = new Map(data.cards.map((c) => [c.id, c]));
  return data.transactions
    .filter((t) => CHARGE_TYPES.includes(t.type) && t.cardId && cards.has(t.cardId))
    .map((t) => ({ tx: t, card: cards.get(t.cardId), payDate: cardPayDate(cards.get(t.cardId), t.date) }));
}

/** カードの請求（カード×引き落とし日）ごとにまとめる。金額は明細の総額から再計算 */
export function cardBills(data) {
  const map = new Map();
  const cardById = new Map(data.cards.map((c) => [c.id, c]));
  const get = (card, payDate) => {
    const key = `${card.id}|${payDate}`;
    if (!map.has(key)) map.set(key, { key, card, payDate, items: [], payment: null });
    return map.get(key);
  };
  for (const ch of cardCharges(data)) get(ch.card, ch.payDate).items.push(ch.tx);
  for (const p of data.cardPayments) {
    const card = cardById.get(p.cardId);
    if (card) get(card, p.payDate).payment = p;
  }
  return [...map.values()]
    .map((b) => {
      const amount = sumInts(b.items, (t) => t.amount);
      return { ...b, amount, paid: !!b.payment, mismatch: b.payment ? b.payment.amount - amount : 0 };
    })
    .sort((a, b) => (a.payDate < b.payDate ? -1 : a.payDate > b.payDate ? 1 : a.card.name.localeCompare(b.card.name)));
}

// ---------- 残高 ----------

/**
 * 口座の計算残高 = 期首残高 + 入金 − 支出・保留・立替（口座払いのみ。カード払い除く）
 *                ± 振替 − カード引き落とし(確認済) − 貸付 + 返済 ± 調整
 * 期首日（その日の取引前の残高）〜asOf の取引だけを数える。
 */
export function accountLedger(data, accountId, asOf) {
  const acc = data.accounts.find((a) => a.id === accountId);
  if (!acc) return { balance: 0, lines: [] };
  const from = acc.openingDate || '0000-00-00';
  const inRange = (d) => d >= from && d <= asOf;
  const lines = [];
  const add = (date, label, delta, ref) => lines.push({ date, label, delta, ref });

  for (const t of data.transactions) {
    if (!inRange(t.date)) continue;
    const L = `${TYPE_LABELS[t.type]}: ${t.desc || ''}`;
    if (t.type === 'income' && t.accountId === accountId) add(t.date, L, t.amount, t);
    else if (CHARGE_TYPES.includes(t.type) && !t.cardId && t.accountId === accountId) add(t.date, L, -t.amount, t);
    else if (t.type === 'transfer') {
      if (t.fromAccountId === accountId) add(t.date, L, -t.amount, t);
      if (t.toAccountId === accountId) add(t.date, L, t.amount, t);
    } else if (t.type === 'adjust' && t.accountId === accountId) add(t.date, L, t.direction === 'in' ? t.amount : -t.amount, t);
  }
  const cardName = new Map(data.cards.map((c) => [c.id, c.name]));
  for (const p of data.cardPayments) {
    if (p.accountId === accountId && inRange(p.date)) add(p.date, `カード引き落とし: ${cardName.get(p.cardId) || ''}`, -p.amount, p);
  }
  for (const l of data.loans) {
    if (l.accountId === accountId && inRange(l.date)) add(l.date, `貸付: ${l.person}`, -l.amount, l);
    for (const r of l.repayments || []) {
      if (r.accountId === accountId && inRange(r.date)) add(r.date, `返済: ${l.person}`, r.amount, r);
    }
  }
  lines.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const balance = (acc.openingBalance || 0) + sumInts(lines, (x) => x.delta);
  return { balance, opening: acc.openingBalance || 0, lines };
}

// ---------- メイン画面 ----------

/** 「決まってる収支」ブロックの明細行 */
function bucketRows(data, ym, bucket, bills) {
  const rows = [];
  const doneTx = new Map(data.transactions.filter((t) => t.planId).map((t) => [t.planId, t]));
  for (const p of data.plans) {
    if (p.month !== ym || p.bucket !== bucket) continue;
    rows.push({
      kind: 'plan', id: p.id, date: p.date, desc: p.desc,
      signed: p.direction === 'in' ? p.amount : -p.amount, done: doneTx.has(p.id), ref: p,
    });
  }
  for (const t of data.transactions) {
    if (t.type !== 'receivable' || t.showIn !== bucket || ymOf(t.expectedDate || t.date) !== ym) continue;
    rows.push({ kind: 'receivable', id: t.id, date: t.expectedDate || t.date, desc: `未収: ${t.desc}`, signed: t.amount, done: t.status === 'received', ref: t });
  }
  if (bucket === 'previous') {
    for (const b of bills) {
      if (ymOf(b.payDate) !== ym) continue;
      rows.push({ kind: 'bill', id: b.key, date: b.payDate, desc: `${b.card.name} 引き落とし`, signed: -b.amount, done: b.paid, ref: b });
    }
  }
  rows.sort((a, b) => ((a.date || '') < (b.date || '') ? -1 : 1));
  return { rows, subtotal: sumInts(rows, (r) => r.signed) };
}

export function limitStatus(data, spent) {
  const limit = data.settings.monthlyLimit || 0;
  if (!limit) return { limit: 0, level: 'none', percent: 0 };
  const percent = Math.floor((spent * 100) / limit);
  const level = spent >= limit ? 'over' : spent * 100 >= limit * Math.round(data.settings.warnRatio * 100) ? 'warn' : 'ok';
  return { limit, level, percent };
}

export function dashboard(data, today) {
  const ym = ymOf(today);
  const balances = data.accounts.filter((a) => a.active).map((a) => ({ account: a, ...accountLedger(data, a.id, today) }));
  const spent = monthSpending(data, ym);
  const todaySpent = daySpending(data, today);
  const bills = cardBills(data);
  const paidKeys = new Set(bills.filter((b) => b.paid).map((b) => b.key));

  // カード未払い（今月利用分）: 今月の利用で、まだ引き落とし確認していないもの（総額）
  const unpaidCharges = cardCharges(data).filter((c) => ymOf(c.tx.date) === ym && !paidKeys.has(`${c.card.id}|${c.payDate}`));
  const byPay = new Map();
  for (const c of unpaidCharges) {
    const k = `${c.card.name} ${Number(c.payDate.slice(5, 7))}/${Number(c.payDate.slice(8, 10))}`;
    byPay.set(k, (byPay.get(k) || 0) + c.tx.amount);
  }
  const cardUnpaid = {
    total: sumInts(unpaidCharges, (c) => c.tx.amount),
    expenseOwn: sumInts(unpaidCharges.filter((c) => c.tx.type === 'expense'), (c) => ownShare(c.tx)),
    byPay: [...byPay.entries()].map(([k, v]) => ({ label: k, amount: v })),
  };

  const current = bucketRows(data, ym, 'current', bills);
  const previous = bucketRows(data, ym, 'previous', bills);
  const grandTotal = -spent.total + current.subtotal + previous.subtotal;

  return {
    ym, today, balances, spent, todaySpent, cardUnpaid, current, previous, grandTotal,
    limit: limitStatus(data, spent.total),
    overdueBills: bills.filter((b) => !b.paid && b.payDate < today),
    pendingCount: data.transactions.filter((t) => t.type === 'pending').length,
    openReceivables: data.transactions.filter((t) => t.type === 'receivable' && t.status !== 'received'),
  };
}

// ---------- 集計 ----------

export function categoryTotals(data, ym) {
  const { items, total } = monthSpending(data, ym);
  const rows = CATEGORIES.map((c) => {
    const its = items.filter((t) => t.category === c);
    return { category: c, total: sumInts(its, ownShare), count: its.length };
  });
  return { rows, total };
}
export function dailyTotals(data, ym) {
  const { items } = monthSpending(data, ym);
  const n = daysInMonth(ym);
  return Array.from({ length: n }, (_, i) => {
    const date = `${ym}-${String(i + 1).padStart(2, '0')}`;
    return { date, total: sumInts(items.filter((t) => t.date === date), ownShare) };
  });
}
/** 月の他の数字（参考）。収入には相殺分・精算入金を含めない */
export function monthOverview(data, ym) {
  const inMonth = data.transactions.filter((t) => ymOf(t.date) === ym);
  const sumOf = (pred, f = (t) => t.amount) => sumInts(inMonth.filter(pred), f);
  return {
    spending: monthSpending(data, ym).total,
    plannedExpense: sumOf((t) => t.type === 'expense' && t.planId, ownShare),
    coveredByOthers: sumOf((t) => t.type === 'expense', (t) => t.coveredAmount || 0),
    income: sumOf((t) => t.type === 'income' && !t.offsetForId && !t.settlementId),
    offsetIncome: sumOf((t) => t.type === 'income' && !!t.offsetForId),
    reimburseIncome: sumOf((t) => t.type === 'income' && !!t.settlementId),
    advance: sumOf((t) => t.type === 'advance'),
    pending: sumOf((t) => t.type === 'pending'),
    transfer: sumOf((t) => t.type === 'transfer'),
  };
}

export function settlementSummary(data, s) {
  const advances = data.transactions.filter((t) => t.type === 'advance' && t.settlementId === s.id);
  const reimbursed = data.transactions.filter((t) => t.type === 'income' && t.settlementId === s.id);
  const a = sumInts(advances, (t) => t.amount);
  const r = sumInts(reimbursed, (t) => t.amount);
  return { advances, reimbursed, advanceTotal: a, reimbursedTotal: r, outstanding: a - r };
}
export function loanRemaining(l) {
  return l.amount - sumInts(l.repayments || [], (r) => r.amount);
}

// ---------- 検証 ----------

/** データの整合性チェック。問題を日本語で列挙する */
export function verify(data, today) {
  const issues = [];
  for (const t of data.transactions) {
    if (!Number.isSafeInteger(t.amount) || t.amount <= 0) issues.push(`金額が不正: ${t.date} ${t.desc}`);
    if (t.type === 'expense' && (t.coveredAmount || 0) > t.amount) issues.push(`負担額が支払額を超えています: ${t.date} ${t.desc}`);
  }
  for (const b of cardBills(data)) {
    if (b.paid && b.mismatch !== 0) issues.push(`${b.card.name} ${b.payDate} 引き落とし額(${b.payment.amount})と明細合計(${b.amount})が ${b.mismatch} 円ずれています`);
    if (!b.paid && b.payDate < today) issues.push(`${b.card.name} ${b.payDate} の引き落としが未確認です`);
  }
  for (const l of data.loans) if (loanRemaining(l) < 0) issues.push(`貸付金 ${l.person}: 返済額が貸付額を超えています`);
  // 再計算の自己検証: カテゴリ合計 = 月合計
  const months = new Set(data.transactions.map((t) => ymOf(t.date)));
  for (const ym of months) {
    const c = categoryTotals(data, ym);
    const s = sumInts(c.rows, (r) => r.total);
    if (s !== c.total) issues.push(`${ym}: カテゴリ合計(${s})と月合計(${c.total})が一致しません（カテゴリ不明の支出あり）`);
    const d = sumInts(dailyTotals(data, ym), (r) => r.total);
    if (d !== c.total) issues.push(`${ym}: 日別合計と月合計が一致しません`);
  }
  return issues;
}

// ---------- 支払い予定（ホーム画面） ----------

/**
 * 指定月の支払い予定。
 * groups: 支払い元口座ごとの引き落とし予定（カード引き落とし＋予定支出）。合計はここだけで計算する
 * cards : カード請求（利用明細から自動計算した請求額と引き落とし日）。groups のカード引き落とし行の内訳
 */
export function paymentSchedule(data, ym) {
  const accOrder = new Map(data.accounts.map((a, i) => [a.id, i]));
  const groups = new Map();
  const group = (accountId) => {
    const key = accountId && accOrder.has(accountId) ? accountId : '__none';
    if (!groups.has(key)) groups.set(key, { key, account: data.accounts.find((a) => a.id === key) || null, rows: [] });
    return groups.get(key);
  };

  const bills = cardBills(data).filter((b) => ymOf(b.payDate) === ym);
  for (const b of bills) {
    group(b.payment?.accountId || b.card.payAccountId).rows.push({
      kind: 'bill', id: b.key, date: b.payDate, desc: `${b.card.name} 引き落とし`, amount: b.amount, done: b.paid, ref: b,
    });
  }
  const doneTx = new Set(data.transactions.filter((t) => t.planId).map((t) => t.planId));
  for (const p of data.plans) {
    if (p.direction !== 'out') continue;
    if ((p.date ? ymOf(p.date) : p.month) !== ym) continue;
    group(p.accountId).rows.push({ kind: 'plan', id: p.id, date: p.date, desc: p.desc, amount: p.amount, done: doneTx.has(p.id), ref: p });
  }

  const list = [...groups.values()]
    .map((g) => {
      g.rows.sort((a, b) => ((a.date || '9999') < (b.date || '9999') ? -1 : 1));
      return { ...g, total: sumInts(g.rows, (r) => r.amount), unpaid: sumInts(g.rows.filter((r) => !r.done), (r) => r.amount) };
    })
    .sort((a, b) => (accOrder.get(a.key) ?? 999) - (accOrder.get(b.key) ?? 999));

  const cards = bills.map((b) => ({
    key: b.key, card: b.card, payDate: b.payDate, amount: b.amount, count: b.items.length, paid: b.paid,
    closingDate: cardClosingDate(b.card, b.payDate),
    usageFrom: b.items.reduce((m, t) => (!m || t.date < m ? t.date : m), ''),
    usageTo: b.items.reduce((m, t) => (t.date > m ? t.date : m), ''),
  }));

  return {
    ym, groups: list, cards,
    total: sumInts(list, (g) => g.total),
    unpaid: sumInts(list, (g) => g.unpaid),
  };
}

// ---------- 見る専用ダッシュボード ----------

/** 支出のあるカテゴリだけを金額の大きい順に（カテゴリ名はデータから動的に集める） */
export function categoryBreakdown(data, ym) {
  const { items, total } = monthSpending(data, ym);
  const map = new Map();
  for (const t of items) {
    const c = t.category || 'その他';
    if (!map.has(c)) map.set(c, []);
    map.get(c).push(t);
  }
  const rows = [...map.entries()]
    .map(([category, its]) => ({ category, total: sumInts(its, ownShare), count: its.length }))
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total || a.category.localeCompare(b.category, 'ja'));
  return { rows, total };
}

/** カード名の短縮表示（括弧書きを除く）: 「VPASS（三井住友カード）」→「VPASS」 */
export const shortCardName = (name) => name.replace(/[（(].*?[)）]/g, '').trim() || name;

/**
 * ホーム画面の数字。
 * totalAssets = 管理対象口座の残高合計 − 未実施の支出プラン合計 − 未払いカード利用額合計
 */
export function homeSummary(data, today) {
  const ym = ymOf(today);
  const nextYm = addMonths(ym, 1);
  const prevYm = addMonths(ym, -1);

  const balances = data.accounts.filter((a) => a.active).map((a) => ({ account: a, balance: accountLedger(data, a.id, today).balance }));
  const balanceTotal = sumInts(balances, (b) => b.balance);

  const doneTx = new Set(data.transactions.filter((t) => t.planId).map((t) => t.planId));
  const openPlans = data.plans.filter((p) => p.direction === 'out' && !doneTx.has(p.id));
  const openPlanTotal = sumInts(openPlans, (p) => p.amount);

  const bills = cardBills(data);
  const unpaidCardTotal = sumInts(bills.filter((b) => !b.paid), (b) => b.amount);

  const totalAssets = balanceTotal - openPlanTotal - unpaidCardTotal;

  // 引き落としカード
  const payAccount = data.accounts.find((a) => a.id === 'smbc') || data.accounts.find((a) => a.id === data.cards[0]?.payAccountId) || null;
  const thisSched = paymentSchedule(data, ym);
  const nextSched = paymentSchedule(data, nextYm);
  const grp = (sched) => sched.groups.find((g) => g.key === payAccount?.id);
  const withdrawals = [];
  if (payAccount) {
    const g1 = grp(thisSched);
    const g2 = grp(nextSched);
    withdrawals.push({ key: 'acc-this', label: `${payAccount.name}引き落とし 今月`, amount: g1 ? g1.total : 0 });
    withdrawals.push({ key: 'acc-next', label: `${payAccount.name}引き落とし 来月`, amount: g2 ? sumInts(g2.rows.filter((r) => r.kind === 'bill'), (r) => r.amount) : 0 });
  }
  for (const card of data.cards) {
    const sumFor = (m) => sumInts(bills.filter((b) => b.card.id === card.id && ymOf(b.payDate) === m), (b) => b.amount);
    const name = shortCardName(card.name);
    withdrawals.push({ key: `${card.id}-this`, label: `${name} 今月`, amount: sumFor(ym) });
    withdrawals.push({ key: `${card.id}-next`, label: `${name} 来月`, amount: sumFor(nextYm) });
  }

  const spent = monthSpending(data, ym).total;
  const prevSpent = monthSpending(data, prevYm).total;

  return {
    ym, prevYm, balances, balanceTotal, openPlanTotal, unpaidCardTotal, totalAssets, withdrawals,
    spent, prevSpent, diff: spent - prevSpent, categories: categoryBreakdown(data, ym).rows,
  };
}

// ---------- 分析 ----------

/** カテゴリ別の今月 vs 先月。どちらかに支出のあるカテゴリだけ（データから動的に集める） */
export function categoryComparison(data, ym) {
  const prevYm = addMonths(ym, -1);
  const cur = new Map(categoryBreakdown(data, ym).rows.map((r) => [r.category, r.total]));
  const prev = new Map(categoryBreakdown(data, prevYm).rows.map((r) => [r.category, r.total]));
  const names = new Set([...cur.keys(), ...prev.keys()]);
  return [...names]
    .map((category) => {
      const current = cur.get(category) || 0;
      const previous = prev.get(category) || 0;
      return { category, current, previous, diff: current - previous };
    })
    .sort((a, b) => b.current - a.current || b.previous - a.previous || a.category.localeCompare(b.category, 'ja'));
}

/** 直近 n か月の使った分（古い順）。最初に支出がある月より前は省く（全部0なら当月だけ） */
export function monthlyTrend(data, endYm, n = 6) {
  const months = Array.from({ length: n }, (_, i) => addMonths(endYm, i - n + 1)).map((ym) => ({ ym, total: monthSpending(data, ym).total }));
  const first = months.findIndex((m) => m.total > 0);
  return first < 0 ? months.slice(-1) : months.slice(first);
}

/** カテゴリの明細（使った分に数える支出のみ。新しい順） */
export function categoryItems(data, ym, category) {
  return monthSpending(data, ym).items
    .filter((t) => (t.category || 'その他') === category)
    .sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? 1 : -1));
}
