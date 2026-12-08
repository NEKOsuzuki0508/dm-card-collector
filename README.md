# DM Card Collector

デュエル・マスターズ公式カード画像をカードIDからプレビューし、取得できた画像をZIPにまとめる静的Webアプリです。GitHub Pagesでの公開を想定しています。

## ファイル構成

- `index.html` — 画面構造
- `styles.css` — デザイン・レスポンシブ対応
- `app.js` — カードID処理、画像プレビュー、ZIP生成
- `worker.js` — 任意のCloudflare Worker画像プロキシ

## GitHub Pagesで公開する

1. このリポジトリの **Settings → Pages** を開きます。
2. **Build and deployment** の Source を **Deploy from a branch** にします。
3. Branch を `main`、フォルダーを `/ (root)` にして Save します。
4. 数分後、次のURLで公開されます。

   https://nekosuzuki0508.github.io/dm-card-collector/

## 使い方

1. サイトを開き、カード名を入力して **検索** を押します。
2. 公式カード検索から該当画像を読み込みます。50件を超える場合は **次の50件を追加** を押します。
3. **ZIPを作成** を押すと、取得できた画像をZIPで保存します。
4. カードIDの直接入力やTXTファイルからの読み込みも引き続き利用できます。

カードIDの例:

```text
dmrp21-SP1
dmrp21-SP2
dmrp21-SP3
```

## 画像取得とCORSについて

画像の `img` 表示と、JavaScriptの `fetch()` による画像データ取得は異なります。公式サイト側のCORSポリシーによっては、プレビューできてもブラウザーからZIP用データを取得できないことがあります。

カード名検索と画像取得の両方でWorkerを使用します。Cloudflare DashboardのWorkerコードを、リポジトリの最新の `worker.js` に置き換えてDeployしてください。

### Cloudflare Workerの設定

1. Cloudflare Dashboardで **Workers & Pages** → **Create** → **Create Worker** を選択します。
2. Workerのコードを `worker.js` の内容に置き換えてDeployします。
3. 発行されたWorker URLをコピーします。
4. DM Card Collectorの「画像取得の詳細設定」にURLを貼り付け、設定を保存します。

Workerは公式ドメイン `dm.takaratomy.co.jp` のカード画像パスだけを中継するよう制限しています。公開前に、自分の利用環境とCloudflareの最新仕様で動作を確認してください。

## 画像URLの形式

このアプリは、カードIDを次の公式画像URL形式に当てはめます。

```
https://dm.takaratomy.co.jp/wp-content/card/cardimage/{カードID}.jpg
```

公式サイト側でファイル名・拡張子・配信方式が変更された場合、`app.js` の `imageUrl()` を修正する必要があります。

## 注意事項

- 本アプリは非公式のファン制作ツールであり、タカラトミーとは関係ありません。
- カード画像の権利は各権利者に帰属します。
- 取得した画像の再配布・公開・商用利用は、権利者の許諾や利用条件を確認してください。
- 公式サイトへの過度な連続アクセスは避けてください。
