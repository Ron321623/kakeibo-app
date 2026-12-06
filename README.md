# 家計簿（kakeibo-app）

使いすぎを防ぐための、厳しい個人用家計簿。React + Vite 製で、データは端末のブラウザ（localStorage）にだけ JSON で保存します。サーバーはありません。

- 金額はすべて整数円。合計・残高は保存せず、表示のたびに明細から再計算します
- 日本語UI、スマホ対応、PWA（iPhone のホーム画面に追加してアプリとして起動）
- 初期データはアプリの「インポート」で投入します。**家計データはリポジトリに含めません**（`.gitignore` で `kakeibo-*.json` を除外）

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
| ホーム | ①口座残高 → ②使った分（今月）＋今日の支出、カード未払いの注記、上限警告 → ③決まってる収支・今月分（＋小計） → ④決まってる収支・先月分（カード引き落とし等＋小計） → ⑤総合計（= −使った分 ＋ 今月分小計 ＋ 先月分小計）。「残り枠」は出しません。その下に**支払い予定**（今月の支払い／来月の支払い） |
| 記録 | **音声で記録**（マイク／テキスト → ルールベースで解析 → 確認画面でOKして保存）と、手入力（支出 / 入金 / 振替 / 立替 / 保留 / 未収 / 調整） |
| 一覧 | 月別・日別の明細、種類で絞り込み、検索、編集・削除 |
| 集計 | カテゴリ別の集計、日別グラフと表 |
| 管理 | 保留リスト（→支出/立替に変更）、未収（→入金に変換）、予定、カード請求（引き落とし確認）、精算タスク、貸付金 |
| 設定 | 実残高の照合、月の上限、口座（現金の追加など）、カード、エクスポート/インポート、データ検証 |

## 音声入力

Web Speech API（`webkitSpeechRecognition`、`lang: 'ja-JP'`）で文字にし、AI や外部APIを使わず**キーワード＋正規表現**で解析します（`src/lib/voice.js`）。いきなり保存はせず、下書きを編集できる確認画面で「OK（保存）」を押したときだけ保存します。音声が使えない環境向けに、同じ解析をするテキスト入力欄もあります。

| 項目 | ルール |
|---|---|
| 金額 | 「○○円」の数字（`1200円` `1,200円` `千二百円` `1万2000円` も可） |
| 日付 | 「昨日」→前日、「おととい」→2日前、それ以外は今日 |
| 口座 | 「SMBC」「銀行」→SMBC／「PayPay」「ペイペイ」→PayPay／「IC」「交通系」→交通系IC／「カード」→カード払い |
| 種別 | 「チャージ」→振替（「AからBに」で振替元・先、片方だけなら振替元はSMBC）／「経費」「立替」→立替／「もらった」→入金／それ以外→支出 |
| カテゴリ | 「電車」「バス」→交通／「ランチ」「ご飯」「夕飯」→外食／「本」→学習 など。分からなければ「その他」 |
| 内容 | 上で使った語を取り除いた残りのテキスト |

例: 「昨日ランチ1200円PayPayで払った」→ 支出・前日・1,200円・PayPay・外食・内容「ランチ」

iPhone のホーム画面アプリでは音声認識が使えない場合があります。そのときはテキスト欄でキーボードの音声入力（マイクキー）を使ってください。

## 支払い予定（ホーム画面）

「今月の支払い」「来月の支払い」に分けて、次を表示します。
- **支払い元ごとの引き落とし予定**: カードの引き落とし（請求額）と、予定に登録した支出（Amazon・家賃など。予定の口座で分類、未指定は「支払い元未定」）
- **カード請求**: 利用明細から自動計算した請求額・引き落とし日・利用件数。締め日前の請求は「確定前」と表示（上の引き落とし予定に含まれるので、合計には二重に足しません）
- **合計**: 引き落とし済み・記録済みのものも含めたその月の支払い額（未払いが残っていれば「うち未払い」も表示）

## 計算ルール

- **使った分（今月の支出）** = その月の `expense` の本人負担額（`amount − coveredAmount`）の合計
  - 予定から「実行して記録」した支出（`planId` あり）は予定の小計に入っているので除きます（二重計上を防ぐため）
  - 振替・立替・保留・未収・調整は数えません
- **口座残高** = 期首残高 ＋ 入金 − 支出・保留・立替（口座払いのみ） ± 振替 − カード引き落とし（確認済み） − 貸付 ＋ 返済 ± 調整
  - 期首日（その日の取引前の残高）から今日までの取引を数えます
- **カード払い（クレジットモード）**: 利用日の月の支出に入れますが、残高はすぐには減らしません。締め日・支払日から引き落とし日を計算して請求ごとにまとめ、「引き落としを確認」した時点で残高だけ減らします（支出に二重計上しない）。実際の引き落とし額が明細の合計と違うときは差額を警告します
- **相殺**: 支出の `coveredAmount`（他の人の負担分）は使った分から除きます。支払額そのものは記録に残し、負担分を受け取った入金は `offsetForId` 付きの入金として記録します（収入には数えません）
- **照合**: 実際の残高を入力すると計算残高との差額を表示します。差額は1件の取引（支出 / 入金 / 保留 / 調整）として記録します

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

- `category`: 食費 / 外食 / 交通 / 日用品 / 趣味・デスク機材 / 衣服 / 交際 / 学習 / 医療 / サークル費 / その他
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
2. ホーム画面のアイコンから起動 → 設定 → **インポート** で初期データのJSONを読み込む

注意:
- **ホーム画面から起動したアプリと Safari ではデータの保存場所が別**です。インポートは必ずホーム画面から起動した状態で行ってください
- iOS は長期間使わないサイトのデータを消すことがあります。**定期的に「エクスポート」**してバックアップを取ってください（ファイルアプリや iCloud Drive に保存できます）
