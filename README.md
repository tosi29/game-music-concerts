# ゲーム音楽コンサート情報

ゲーム音楽のコンサート・ライブ情報をまとめて、GitHub Pagesで公開するサイトです。

- 公開元: `main` ブランチの `docs/`（ビルドなし）
- データ: [`docs/data/concerts.json`](docs/data/concerts.json)
- 表示: `docs/index.html` と `docs/app.js` がJSONを読み込んで描画する

## 構成の方針

| 判断 | 方針 |
|---|---|
| ビルド | しない。JSONを編集してpushすれば、そのまま公開される |
| SSGへの移行 | **公演ごとの個別ページ（シェア時のOGP、検索エンジンへの掲載、RSS・ics配信）が必要になったら、Eleventyに移行する。** それまでは検討しない |
| 移行のしやすさ | データの構造だけを固定しておく。表示側は使い捨てでよい |

## データの形式

`concerts.json` は公演の配列です。1公演に複数の日程・会場を持てます。

```json
{
  "id": "2027-example-symphony",
  "title": "公演名",
  "series": ["作品名"],
  "performers": ["出演者・楽団"],
  "performances": [
    {
      "date": "2027-01-10",
      "open": "16:00",
      "start": "17:00",
      "venue": "会場名",
      "prefecture": "東京都"
    }
  ],
  "url": "https://公式サイト",
  "ticket_url": "https://チケット販売ページ",
  "notes": "補足（任意）",
  "updated_at": "2026-12-05"
}
```

| キー | 必須 | 説明 |
|---|---|---|
| `id` | ○ | 一意な文字列。`開催年-内容` の形式。SSGに移行したときに個別ページのURLになる |
| `title` | ○ | 公演名 |
| `performances` | ○ | 日程の配列。`date` は `YYYY-MM-DD`（日本時間） |
| `series` | | 演奏される作品名 |
| `performers` | | 出演者・楽団 |
| `url` / `ticket_url` | | 公式サイト / チケット販売ページ |
| `notes` | | 補足 |
| `updated_at` | | 情報を最後に確認した日 |
| `sources` | | 確認に使った情報源のURL（画面には表示しない。再確認用） |

すべての日程が過ぎた公演には自動で「終了」と表示され、初期状態では一覧に出ません。データから消す必要はありません。

## ローカルでの確認

```bash
python3 -m http.server -d docs 8000
```
