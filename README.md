# DM Card Collector

デュエル・マスターズ公式カード画像をカードIDからプレビューし、取得できた画像をZIPにまとめる静的Webアプリです。GitHub Pagesでの公開を想定しています。

## ファイル構成

- `index.html` — 画面構造
- `styles.css` — デザイン・レスポンシブ対応
- `app.js` — カードID処理、画像プレビュー、ZIP生成
- `worker.js` — Cloudflare Worker（公式検索・画像プロキシ）
- `wrangler.jsonc` — 既存Worker名とBrowser Run bindingの設定

## GitHub Pagesで公開する

1. このリポジトリの **Settings → Pages** を開きます。
2. **Build and deployment** の Source を **Deploy from a branch** にします。
3. Branch を `main`、フォルダーを `/ (root)` にして Save します。
4. 数分後、次のURLで公開されます。

   https://nekosuzuki0508.github.io/dm-card-collector/

## 使い方

1. サイトを開き、カード名を入力して **検索** を押します。
2. 公式検索結果からカード名とカードIDの候補を取得します。50件を超える場合は **次の50件を追加** を押します。
3. 必要な候補にチェックを入れ、**選択カードをプレビュー** を押します。
4. プレビューに成功した画像を **ZIPを作成** で保存します。
5. カードIDの直接入力やTXTファイルからの読み込みも利用できます。

## Cloudflare Workerの更新

カード名検索はJavaScriptで描画される公式検索結果を取得するため、Cloudflare Browser Run bindingを使用します。Worker側のBindingがない場合、誤った初期表示カードを候補として返さず、設定不足エラーを返します。

このリポジトリの `wrangler.jsonc` は、既存Worker名 `dm-card-image-proxy` と既存の `workers.dev` URLを維持し、Browser Run bindingを `BROWSER` という名前で定義しています。

### 初回セットアップ／更新手順

1. Node.jsをインストールします。
2. このリポジトリをPCにCloneするか、最新ファイルを取得します。
3. ターミナルでリポジトリのフォルダーを開きます。
4. Cloudflareにログインします。

   ```bash
   npx wrangler login
   ```

5. **既存のWorker `dm-card-image-proxy` があるCloudflareアカウントを選択した状態で**、次を実行します。

   ```bash
   npx wrangler deploy
   ```

6. デプロイ後、WorkerのURLが次のままであることを確認します。

   ```text
   https://dm-card-image-proxy.tcg-nekosuzuki.workers.dev/
   ```

**重要:** 別のCloudflareアカウントを選ぶと、別アカウント側にWorkerが作成される可能性があります。必ず既存Workerを管理しているアカウントを選んでください。Worker名、サブドメイン、URLは変更しないでください。

Browser Run Quick Actionsを使うには、`wrangler.jsonc` のBrowser bindingと、`2026-03-24` 以降の互換性日付が必要です。設定はこのリポジトリに含めています。

## 画像取得とCORSについて

画像の表示と、JavaScriptの `fetch()` によるZIP用データ取得は異なります。公式サイト側のCORSポリシーによっては、プレビューできてもZIP用データを取得できないことがあります。

画像IDは公式カード詳細ページへのリンクから取得し、詳細ページのカード名が検索語に一致することを確認してから候補にします。カード画像URLのファイル名からIDを推測する処理は、カード名検索では使用しません。

## 注意事項

- 本アプリは非公式のファン制作ツールであり、タカラトミーとは関係ありません。
- カード画像の権利は各権利者に帰属します。
- 取得した画像の再配布・公開・商用利用は、権利者の許諾や利用条件を確認してください。
- 公式サイトやBrowser Runへの過度な連続アクセスは避けてください。
