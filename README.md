# 家計簿（kakeibo-app）

見る専用の家計ダッシュボード。入力はアプリの外で行い、JSONをインポートして表示します。React + Vite 製で、データは端末のブラウザ（localStorage）にだけ保存します。サーバーはありません。

- 金額はすべて整数円。合計・残高は保存せず、表示のたびに明細から再計算します
- 日本語UI、スマホ対応、PWA（iPhone のホーム画面に追加してアプリとして起動）
- **家計データはリポジトリに含めません**（`.gitignore` で `kakeibo-*.json` を除外）

## 開発

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # 計算ロジックのテスト
npm run build    # dist/ に出力（base は /kakeibo-app/）
npm run preview  # ビルド結果の確認 http://localhost:4173/kakeibo-app/
npm run icons    # アイコンPNGの再生成
```

## 画面構成

| タブ | 内容 |
|---|---|
| ホーム | 残高（SMBC / PayPay / 交通系IC） → 総資産（引き落とし分を引いた後） → 引き落とし予定（カードごとの今月 / 来月） → 今月の暮らし（使った分と先月比） → カテゴリ別 |
| 分析 | カテゴリ別（今月 vs 先月の比較バー＋金額、前月比） → 月ごとの推移（使った分）。カテゴリをタップすると今月・先月の明細一覧 |
| 設定 | データをインポート / データをエクスポート、データについて、アプリ情報 |

## 数字の定義

- **総資産（引き落とし分を引いた後）** = 管理対象口座の残高合計 − 未実施の支出プラン（記録済みでない `plans` の出）の合計 − 未払いカード利用額（引き落とし記録のないカード請求）の合計
- **引き落とし予定（VPASS 今月 / 来月）** = その月に引き落とし日があるカード請求額。カードごとに表示（名前は括弧書きを除いた短縮名）
- **今月の暮らし（使った分）** = 今月の使った分。先月の合計と、増減額を表示
- **カテゴリ別** = 支出のあるカテゴリだけを金額の大きい順に。データに新しいカテゴリがあれば自動で増えます
- **分析のカテゴリ別** = 今月か先月に支出のあるカテゴリ。バーは全カテゴリ共通の目盛り
- **月ごとの推移** = 直近6か月の使った分（最初に支出がある月から表示）

## 計算ルール

- **使った分（今月の支出）** = その月の `expense` の本人負担額（`amount − coveredAmount`）の合計
  - 予定に紐づく支出（`planId` あり）は除きます（予定側で数えるため）
  - 振替・立替・保留・未収・調整は数えません
- **口座残高** = 期首残高 ＋ 入金 − 支出・保留・立替（口座払いのみ） ± 振替 − カード引き落とし（確認済み） − 貸付 ＋ 返済 ± 調整
  - 期首日（その日の取引前の残高）から今日までの取引を数えます
- **カード払い（クレジットモード）**: 利用日の月の支出に入れますが、残高はすぐには減らしません。締め日・支払日から引き落とし日を計算して請求ごとにまとめ、`cardPayments`（引き落とし記録）がある請求は支払い済みとして、その日に残高だけ減らします（支出に二重計上しない）
- **相殺**: 支出の `coveredAmount`（他の人の負担分）は使った分から除きます。支払額そのものは記録に残し、負担分を受け取った入金は `offsetForId` 付きの入金として記録します（収入には数えません）
- **調整**（`adjust`）: 残高の補正のみ。支出・収入には数えません

## データ形式（インポート用JSON）

`id` は省略可（自動で付けます）。足りない配列は空になり、口座・カードを省くと既定値（SMBC / PayPay / 交通系IC / 現金(対象外)、カード1枚）になります。不正なデータがあると、どこが悪いかを表示して**読み込みを中止**します。

```json
{
  "version": 1,
  "settings": { "monthlyLimit": 100000, "warnRatio": 0.8 },
  "accounts": [
    { "id": "smbc", "name": "SMBC", "openingBalance": 0, "openingDate": "2026-12-01", "active": true },
    { "id": "paypay", "name": "PayPay", "openingBalance": 0, "openingDate": "2026-12-01", "active": true },
    { "id": "ic", "name": "交通系IC", "openingBalance": 0, "openingDate": "2026-12-01", "active": true },
    { "id": "cash", "name": "現金", "openingBalance": 0, "active": false }
  ],
  "cards": [
    { "id": "card", "name": "VPASS（三井住友カード）", "payAccountId": "smbc", "closingDay": 0, "payDay": 28, "payMonthOffset": 1 }
  ],
  "transactions": [
    { "type": "expense", "date": "2026-12-01", "desc": "例", "amount": 1000, "category": "食費", "accountId": "paypay" },
    { "type": "expense", "date": "2026-12-01", "desc": "例(カード)", "amount": 1000, "category": "外食", "cardId": "card" },
    { "type": "expense", "date": "2026-12-01", "desc": "例(相殺)", "amount": 43000, "coveredAmount": 40000, "coveredBy": "祖母", "category": "趣味・デスク機材", "accountId": "smbc" },
    { "type": "income", "date": "2026-12-01", "desc": "例", "amount": 1000, "accountId": "smbc" },
    { "type": "transfer", "date": "2026-12-01", "desc": "チャージ", "amount": 1000, "fromAccountId": "smbc", "toAccountId": "paypay" },
    { "type": "advance", "date": "2026-12-01", "desc": "例", "amount": 1000, "accountId": "smbc", "settlementId": "s1" },
    { "type": "pending", "date": "2026-12-01", "desc": "例", "amount": 1000, "accountId": "paypay" },
    { "type": "receivable", "date": "2026-12-01", "desc": "例", "amount": 1000, "status": "open", "expectedDate": "2026-12-20", "showIn": "current" }
  ],
  "plans": [
    { "month": "2026-12", "bucket": "current", "date": "2026-12-25", "desc": "例", "amount": 1000, "direction": "in" }
  ],
  "settlements": [{ "id": "s1", "title": "例: 12月経費", "status": "open" }],
  "loans": [{ "person": "例", "amount": 1000, "date": "2026-12-01", "dueDate": "2027-01-31", "accountId": "smbc", "repayments": [] }],
  "cardPayments": [],
  "reconciliations": []
}
```

- `category`: 食費 / 外食 / 交通 / 日用品 / 趣味・デスク機材 / 衣服 / 交際 / 学習 / 医療 / サークル費 / 特別費（旅行など一過性の支出） / その他
- 判定（`judgment`）は廃止しました。古いデータに残っていても無視します
- `closingDay`: 0 = 月末締め。`payMonthOffset`: 1 = 翌月払い
- `plans.bucket`: `current`（今月分）/ `previous`（先月分）。`month` はどの月のメイン画面に出すか

## GitHub Pages へのデプロイ

1. このブランチを `main` にマージする（`.github/workflows/deploy.yml` が `main` への push で動きます）
2. GitHub のリポジトリ → **Settings → Pages → Build and deployment → Source** を **GitHub Actions** にする
3. **Actions** タブで「Deploy to GitHub Pages」が成功するのを待つ（手動実行は「Run workflow」）
4. `https://<ユーザー名>.github.io/kakeibo-app/` で開ける

補足:
- **非公開リポジトリ**で Pages を使うには有料プラン（GitHub Pro など）が必要です。無料プランならリポジトリを公開にします。家計データはリポジトリにも公開サイトにも含まれません（データは各端末の中だけにあります）
- リポジトリ名を変えた場合も、ワークフローが `BASE_PATH` を自動で合わせます

## iPhone のホーム画面に追加する

1. Safari でサイトを開く → 共有ボタン → **ホーム画面に追加**
2. ホーム画面のアイコンから起動 → 設定 → **インポート** でJSONを読み込む（データを更新するときも同じ）

注意:
- **ホーム画面から起動したアプリと Safari ではデータの保存場所が別**です。インポートは必ずホーム画面から起動した状態で行ってください
- iOS は長期間使わないサイトのデータを消すことがあります。**定期的に「エクスポート」**してバックアップを取ってください（ファイルアプリや iCloud Drive に保存できます）
