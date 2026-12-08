# 時間枠の予約

2026年12月14日・15日・17日・18日の、日本時間10:00〜12:00および13:00〜14:00を、30分ずつ予約できます。

## 起動

Node.js 24以上で、リポジトリのルートから `npm start` を実行します。既定のポートは `3000` です。依存パッケージのインストールは不要です。

## Cloudflare Workersへの公開

Cloudflareダッシュボードの **Workers & Pages → Create application → Import a repository** から、GitHubの `yangfanlee/napir` を選択します。Production branchは `main`、ルートはリポジトリ直下とし、Build commandは空欄、Deploy commandは `npx wrangler@4 deploy` にします。

Wranglerが `BOOKINGS` のD1データベースを初回デプロイ時に作成します。最初のAPIアクセスでテーブルが作成されます。Workers Buildsに指定したAPIトークンでD1リソースを作成できない場合は、Cloudflareのビルド設定でD1の編集権限を確認してください。

CLIから公開する場合は、リポジトリ直下で `npx wrangler@4 login`、続けて `npx wrangler@4 deploy` を実行します。CLIが既存設定に書き戻すD1 IDは、今後も同じ公開DBを使うために保持してください。Node.js版で既に予約を受け付けている場合は、公開前に予約データの移行が必要です。

公開後は、デプロイに表示されるHTTPS URLを開き、空き枠が表示されることを確認してから参加者に共有してください。

## Node.jsホストへの公開

Node.jsを実行できるホストに配置し、HTTPSのURLを参加者に案内してください。GitHubへのpushだけでは予約サイトは稼働しません。GitHub Pagesは予約APIを実行できません。

サーバーは単一インスタンスで稼働させ、SQLiteファイルを永続ディスクに保存してください。既定は `data/bookings.sqlite` で、環境変数 `BOOKING_DB` と `PORT` で変更できます。

## 予約と取消

- 各枠は先着1名です。同時に申し込まれた場合も、データベースで二重予約を防ぎます。
- 同一の氏名（大文字と小文字、空白、全角と半角の差を正規化）で有効な予約は1件です。ログインによる本人確認はありません。同姓同名の参加者は識別できる表記で入力してください。
- 予約を取り消す際は、予約したときと同じブラウザーでページを開いてください。取り消すとその時間枠が再び選べるようになります。
- 予約状況に参加者の氏名は公開されません。データベースをGitに追加しないでください。
