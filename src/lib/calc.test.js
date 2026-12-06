import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultData, normalizeData } from './schema.js';
import { accountLedger, cardBills, cardPayDate, dashboard, monthSpending, verify, categoryTotals } from './calc.js';
import { parseYen } from './money.js';

const base = () => {
  const d = defaultData();
  d.accounts[0].openingBalance = 200000; d.accounts[0].openingDate = '2026-11-01';
  d.accounts[1].openingBalance = 5000; d.accounts[1].openingDate = '2026-11-01';
  return d;
};
const tx = (o) => ({ id: Math.random().toString(36), desc: '', note: '', ...o });

test('parseYen は整数円のみ受け付ける', () => {
  assert.equal(parseYen('1,234'), 1234);
  assert.equal(parseYen('１２３円'), 123);
  assert.ok(Number.isNaN(parseYen('12.5')));
  assert.ok(Number.isNaN(parseYen('abc')));
});

test('カード払いは利用月の支出だが残高は減らない。引き落とし確認で残高だけ減る', () => {
  const d = base();
  d.transactions.push(tx({ type: 'expense', date: '2026-11-10', amount: 3000, category: '食費', cardId: 'card' }));
  d.transactions.push(tx({ type: 'expense', date: '2026-11-11', amount: 1000, category: '外食', accountId: 'smbc' }));
  assert.equal(monthSpending(d, '2026-11').total, 4000);
  assert.equal(accountLedger(d, 'smbc', '2026-11-30').balance, 199000);
  assert.equal(cardPayDate(d.cards[0], '2026-11-10'), '2026-12-28');
  const [bill] = cardBills(d);
  assert.equal(bill.amount, 3000);
  d.cardPayments.push({ id: 'p1', cardId: 'card', payDate: '2026-12-28', date: '2026-12-28', accountId: 'smbc', amount: 3000 });
  assert.equal(accountLedger(d, 'smbc', '2026-12-28').balance, 196000);
  // 12月の支出には入らない（二重計上しない）
  assert.equal(monthSpending(d, '2026-12').total, 0);
  assert.equal(monthSpending(d, '2026-11').total, 4000);
});

test('締め日の扱い: 15日締め翌月10日払い', () => {
  const card = { closingDay: 15, payDay: 10, payMonthOffset: 1 };
  assert.equal(cardPayDate(card, '2026-01-15'), '2026-02-10');
  assert.equal(cardPayDate(card, '2026-01-16'), '2026-03-10');
  assert.equal(cardPayDate({ closingDay: 0, payDay: 31, payMonthOffset: 1 }, '2026-01-31'), '2026-02-28');
});

test('相殺: 使った分は本人負担のみ、お金の動きは総額', () => {
  const d = base();
  d.transactions.push(tx({ id: 'e1', type: 'expense', date: '2026-11-05', amount: 43000, coveredAmount: 40000, coveredBy: '祖母', category: '趣味・デスク機材', accountId: 'smbc' }));
  d.transactions.push(tx({ type: 'income', date: '2026-11-06', amount: 40000, accountId: 'smbc', offsetForId: 'e1' }));
  assert.equal(monthSpending(d, '2026-11').total, 3000);
  assert.equal(accountLedger(d, 'smbc', '2026-11-30').balance, 197000);
});

test('振替・立替・保留・未収は使った分に数えない。残高への影響は種類どおり', () => {
  const d = base();
  d.transactions.push(tx({ type: 'transfer', date: '2026-11-02', amount: 10000, fromAccountId: 'smbc', toAccountId: 'paypay' }));
  d.transactions.push(tx({ type: 'advance', date: '2026-11-03', amount: 2000, accountId: 'paypay' }));
  d.transactions.push(tx({ type: 'pending', date: '2026-11-04', amount: 500, accountId: 'paypay' }));
  d.transactions.push(tx({ type: 'receivable', date: '2026-11-04', amount: 9999, accountId: 'smbc', status: 'open', showIn: 'none' }));
  assert.equal(monthSpending(d, '2026-11').total, 0);
  assert.equal(accountLedger(d, 'smbc', '2026-11-30').balance, 190000);
  assert.equal(accountLedger(d, 'paypay', '2026-11-30').balance, 5000 + 10000 - 2000 - 500);
});

test('期首日より前の取引は残高に入れない', () => {
  const d = base();
  d.transactions.push(tx({ type: 'expense', date: '2026-10-31', amount: 777, category: '食費', accountId: 'smbc' }));
  assert.equal(accountLedger(d, 'smbc', '2026-11-30').balance, 200000);
});

test('メイン画面: 総合計 = -使った分 + 今月分小計 + 先月分小計', () => {
  const d = base();
  // 先月(11月)のカード利用 → 12/28引き落とし = 12月の「先月分」
  d.transactions.push(tx({ type: 'expense', date: '2026-11-20', amount: 8000, category: '衣服', cardId: 'card' }));
  // 今月のカード利用 → 注記
  d.transactions.push(tx({ type: 'expense', date: '2026-12-03', amount: 1200, category: '食費', cardId: 'card' }));
  d.transactions.push(tx({ type: 'expense', date: '2026-12-06', amount: 500, category: '交通', accountId: 'ic' }));
  d.plans.push({ id: 'p1', month: '2026-12', bucket: 'current', date: '2026-12-25', desc: 'バイト代', amount: 50000, direction: 'in' });
  d.plans.push({ id: 'p2', month: '2026-12', bucket: 'current', date: '2026-12-27', desc: '家賃', amount: 30000, direction: 'out' });
  d.plans.push({ id: 'p3', month: '2026-12', bucket: 'previous', date: '2026-12-10', desc: '11月分給与', amount: 20000, direction: 'in' });
  // 予定から記録した支出は使った分に入れない
  d.transactions.push(tx({ type: 'expense', date: '2026-12-27', amount: 30000, category: 'その他', accountId: 'smbc', planId: 'p2' }));
  const db = dashboard(d, '2026-12-06');
  assert.equal(db.spent.total, 1700);
  assert.equal(db.todaySpent.total, 500);
  assert.equal(db.cardUnpaid.total, 1200);
  assert.equal(db.current.subtotal, 20000);
  assert.equal(db.previous.subtotal, 20000 - 8000);
  assert.equal(db.grandTotal, -1700 + 20000 + 12000);
  assert.deepEqual(verify(d, '2026-12-06'), []);
});

test('上限警告', () => {
  const d = base();
  d.transactions.push(tx({ type: 'expense', date: '2026-12-01', amount: 80000, category: '食費', accountId: 'smbc' }));
  assert.equal(dashboard(d, '2026-12-06').limit.level, 'warn');
  d.transactions.push(tx({ type: 'expense', date: '2026-12-02', amount: 20000, category: '食費', accountId: 'smbc' }));
  assert.equal(dashboard(d, '2026-12-06').limit.level, 'over');
});

test('インポート検証: 不正データを拒否、id を補完', () => {
  const bad = normalizeData({ transactions: [{ type: 'expense', date: '2026-1-1', amount: 1.5 }] });
  assert.equal(bad.ok, false);
  const good = normalizeData({ transactions: [{ type: 'income', date: '2026-12-01', amount: 100, accountId: 'smbc' }] });
  assert.equal(good.ok, true, good.errors.join('\n'));
  assert.ok(good.data.transactions[0].id);
  assert.equal(categoryTotals(good.data, '2026-12').total, 0);
});

test('支払い予定: 支払い元ごとの内訳とカード請求、合計は二重計上しない', async () => {
  const { paymentSchedule } = await import('./calc.js');
  const d = base();
  d.transactions.push(tx({ type: 'expense', date: '2026-11-20', amount: 8000, category: '衣服', cardId: 'card' }));
  d.transactions.push(tx({ type: 'advance', date: '2026-11-25', amount: 2000, cardId: 'card' }));
  d.transactions.push(tx({ type: 'expense', date: '2026-12-03', amount: 1200, category: '食費', cardId: 'card' }));
  d.plans.push({ id: 'a', month: '2026-12', bucket: 'previous', date: '2026-12-15', desc: 'Amazon', amount: 3000, direction: 'out', accountId: 'smbc' });
  d.plans.push({ id: 'b', month: '2026-12', bucket: 'current', date: '2026-12-27', desc: '家賃', amount: 30000, direction: 'out' });
  d.plans.push({ id: 'c', month: '2026-12', bucket: 'current', date: '2026-12-25', desc: 'バイト代', amount: 50000, direction: 'in' });
  const dec = paymentSchedule(d, '2026-12');
  assert.equal(dec.groups.length, 2);
  assert.equal(dec.groups[0].account.id, 'smbc');
  assert.deepEqual(dec.groups[0].rows.map((r) => r.amount), [3000, 10000]);
  assert.equal(dec.groups[1].account, null); // 支払い元未定
  assert.equal(dec.cards[0].amount, 10000);
  assert.equal(dec.cards[0].payDate, '2026-12-28');
  assert.equal(dec.total, 43000);
  const jan = paymentSchedule(d, '2027-01');
  assert.equal(jan.total, 1200);
  assert.equal(jan.cards[0].payDate, '2027-01-28');
});

test('締め日の逆算', async () => {
  const { cardClosingDate } = await import('./calc.js');
  assert.equal(cardClosingDate({ closingDay: 0, payMonthOffset: 1 }, '2026-12-28'), '2026-11-30');
  assert.equal(cardClosingDate({ closingDay: 15, payMonthOffset: 1 }, '2027-03-10'), '2027-02-15');
});

test('見る専用ダッシュボード: 総資産・引き落としカード・今月の暮らし', async () => {
  const { homeSummary } = await import('./calc.js');
  const d = base(); // SMBC 200,000 / PayPay 5,000 / IC 0
  d.cards[0].name = 'VPASS（三井住友カード）';
  // 先月(11月)カード利用 → 12/28 引き落とし（未払い）
  d.transactions.push(tx({ type: 'expense', date: '2026-11-20', amount: 8000, category: '衣服', cardId: 'card' }));
  // 今月カード利用 → 1/28
  d.transactions.push(tx({ type: 'expense', date: '2026-12-03', amount: 1200, category: '外食', cardId: 'card' }));
  d.transactions.push(tx({ type: 'expense', date: '2026-12-04', amount: 3000, category: '外食', accountId: 'paypay' }));
  d.transactions.push(tx({ type: 'expense', date: '2026-12-05', amount: 500, category: '新カテゴリ', accountId: 'paypay' }));
  // 未実施の支出プラン（Amazon / SMBC）と実施済みプラン
  d.plans.push({ id: 'a', month: '2026-12', bucket: 'previous', date: '2026-12-15', desc: 'Amazon', amount: 4000, direction: 'out', accountId: 'smbc' });
  d.plans.push({ id: 'r', month: '2026-12', bucket: 'current', date: '2026-12-01', desc: '家賃', amount: 30000, direction: 'out', accountId: 'smbc' });
  d.transactions.push(tx({ type: 'expense', date: '2026-12-01', amount: 30000, category: 'その他', accountId: 'smbc', planId: 'r' }));
  d.plans.push({ id: 'i', month: '2026-12', bucket: 'current', date: '2026-12-25', desc: 'バイト代', amount: 50000, direction: 'in' });

  const h = homeSummary(d, '2026-12-06');
  assert.equal(h.balanceTotal, 200000 - 30000 + 5000 - 3000 - 500);
  assert.equal(h.openPlanTotal, 4000);
  assert.equal(h.unpaidCardTotal, 9200);
  assert.equal(h.totalAssets, 171500 - 4000 - 9200);
  const w = Object.fromEntries(h.withdrawals.map((x) => [x.label, x.amount]));
  assert.deepEqual(w, { 'SMBC引き落とし 今月': 8000 + 4000 + 30000, 'SMBC引き落とし 来月': 1200, 'VPASS 今月': 8000, 'VPASS 来月': 1200 });
  assert.equal(h.spent, 1200 + 3000 + 500);
  assert.equal(h.prevSpent, 8000);
  assert.equal(h.diff, 4700 - 8000);
  assert.deepEqual(h.categories.map((c) => c.category), ['外食', '新カテゴリ']);
  // 引き落とし確認済みなら未払いから外れる
  d.cardPayments.push({ id: 'p', cardId: 'card', payDate: '2026-12-28', date: '2026-12-06', accountId: 'smbc', amount: 8000 });
  assert.equal(homeSummary(d, '2026-12-06').unpaidCardTotal, 1200);
});

test('分析: カテゴリ比較・月ごとの推移・カテゴリ明細', async () => {
  const { categoryComparison, monthlyTrend, categoryItems } = await import('./calc.js');
  const d = base();
  d.transactions.push(tx({ type: 'expense', date: '2026-11-03', amount: 41446, category: '交際', accountId: 'smbc' }));
  d.transactions.push(tx({ type: 'expense', date: '2026-11-04', amount: 880, category: '趣味・デスク機材', accountId: 'smbc' }));
  d.transactions.push(tx({ type: 'expense', date: '2026-12-01', amount: 37209, category: '特別費', accountId: 'smbc' }));
  d.transactions.push(tx({ type: 'expense', date: '2026-12-02', amount: 3697, category: '交際', accountId: 'paypay' }));
  d.transactions.push(tx({ type: 'expense', date: '2026-12-05', amount: 3000, coveredAmount: 0, category: '趣味・デスク機材', cardId: 'card' }));
  d.transactions.push(tx({ type: 'advance', date: '2026-12-05', amount: 9999, category: '交通', accountId: 'smbc' })); // 立替は数えない
  const c = categoryComparison(d, '2026-12');
  assert.deepEqual(c.map((r) => [r.category, r.current, r.previous, r.diff]), [
    ['特別費', 37209, 0, 37209], ['交際', 3697, 41446, -37749], ['趣味・デスク機材', 3000, 880, 2120],
  ]);
  assert.deepEqual(monthlyTrend(d, '2026-12'), [{ ym: '2026-11', total: 42326 }, { ym: '2026-12', total: 43906 }]);
  assert.equal(categoryItems(d, '2026-12', '交際').length, 1);
  assert.equal(categoryItems(d, '2026-12', '交通').length, 0);
  // インポート検証で「特別費」を受け付ける
  const { normalizeData } = await import('./schema.js');
  assert.equal(normalizeData({ transactions: [{ type: 'expense', date: '2026-12-01', amount: 1, category: '特別費', accountId: 'smbc' }] }).ok, true);
});
