# Apple Price Atlas Public REST API (v1) 仕様書

[← READMEに戻る](./README.md) | [English Version](./API_en.md)

**Apple Price Atlas**（[https://apple.azarin.me](https://apple.azarin.me)）が提供する外部連携用の公開 REST API（`v1`）および API キー・開発者コンソールの公式リファレンスです。  
歴代〜現行の全8カテゴリ・400モデル以上の詳細スペック、Apple Store 価格改定履歴、主要4キャリアの実質負担額シミュレーション、リアルタイム中古ショップ在庫ランキング、Apple 認定整備済品の最新在庫データを JSON 形式で取得できます。

---

## 目次

1. [基本仕様・CORS・共通ヘッダー](#1-基本仕様cors共通ヘッダー)
2. [APIキーの取得フロー（利用申請 〜 発行）](#2-apiキーの取得フロー利用申請--発行)
3. [APIキーの仕様・セキュリティ・認証方法](#3-apiキーの仕様セキュリティ認証方法)
4. [ロール別の権限・レート制限仕様（3段階）](#4-ロール別の権限レート制限仕様3段階)
5. [リンク出力モード（アフィリエイトURL vs 正規化済み直リンク）](#5-リンク出力モードアフィリエイトurl-vs-正規化済み直リンク)
6. [エンドポイント詳細リファレンス（全7エンドポイント）](#6-エンドポイント詳細リファレンス全7エンドポイント)
   - [6.1 `GET /api/v1/products` — 全製品カタログ検索・一覧取得](#61-get-apiv1products--全製品カタログ検索一覧取得)
   - [6.2 `GET /api/v1/products/:id` — 単一モデルの完全詳細スペック・4キャリア価格・為替分析取得](#62-get-apiv1productsid--単一モデルの完全詳細スペック4キャリア価格為替分析取得)
   - [6.3 `GET /api/v1/used-price` — リアルタイム中古・未使用品ショップ横断在庫取得](#63-get-apiv1used-price--リアルタイム中古未使用品ショップ横断在庫取得)
   - [6.4 `GET /api/v1/refurbished` — Apple認定整備済品リアルタイム在庫・割引率取得](#64-get-apiv1refurbished--apple認定整備済品リアルタイム在庫割引率取得)
   - [6.5 `GET /api/v1/new-year-sale` — 【期間限定】Appleの初売り2027 損得比較データ取得](#65-get-apiv1new-year-sale--期間限定appleの初売り2027-損得比較データ取得)
   - [6.6 `GET /api/v1/campaigns` — 歴代セール・新学期学割キャンペーン統合一覧・実績アーカイブ取得](#66-get-apiv1campaigns--歴代セール新学期学割キャンペーン統合一覧実績アーカイブ取得)
   - [6.7 `GET /api/v1/edu-pricing` — Apple学生・教職員向けストア（通年学割）日米価格・比較取得](#67-get-apiv1edu-pricing--apple学生教職員向けストア通年学割日米価格比較取得)
7. [エラーレスポンス仕様・エラーコード一覧](#7-エラーレスポンス仕様エラーコード一覧)
8. [実装コードサンプル（curl / TypeScript / Python）](#8-実装コードサンプルcurl--typescript--python)
9. [公式リモート MCP サーバー（`POST /api/mcp`）連携リファレンス](#9-公式リモート-mcp-サーバーpost-apimcp連携リファレンス)
10. [利用規約・プライバシーポリシー](#10-利用規約プライバシーポリシー)

---

## 1. 基本仕様・CORS・共通ヘッダー

| 項目 | 仕様 |
| :--- | :--- |
| **ベースURL** | `https://apple.azarin.me/api/v1` |
| **開発者コンソールURL** | `https://apple.azarin.me/developers/` |
| **データ形式 / 文字コード** | JSON（`Content-Type: application/json; charset=utf-8`） |
| **対応HTTPメソッド** | `GET`, `OPTIONS`（CORS プリフライト対応） |
| **認証方式** | APIキー認証（`Authorization: Bearer <API_KEY>` または `X-API-Key: <API_KEY>`） |
| **クライアントキャッシュ** | 正常応答（`200 OK`）時: `Cache-Control: private, max-age=60` / `Vary: Authorization, X-API-Key`<br>エラー応答時: `Cache-Control: no-store` |

### CORS（Cross-Origin Resource Sharing）仕様

すべての `/api/v1/*` エンドポイントは全オリジンに対して CORS を開放しており、**サーバーサイド（Node.js / Python / Go / Cloudflare Workers 等）からはもちろん、外部サイトのブラウザ JavaScript（`fetch`）からも直接呼び出し可能**です。

```http
Access-Control-Allow-Origin: *
Access-Control-Allow-Methods: GET, OPTIONS
Access-Control-Allow-Headers: Content-Type, Authorization, X-API-Key
Access-Control-Expose-Headers: X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, X-RateLimit-Role, X-Affiliate-Mode, X-Cache
Access-Control-Max-Age: 86400
```

- `Access-Control-Expose-Headers` により、ブラウザ上のフロントエンド JavaScript からもレート制限状況（`X-RateLimit-*`）、現在のリンク出力モード（`X-Affiliate-Mode`）、エッジキャッシュ状態（`X-Cache`）を直接読み取ることができます。
- Web サイト全体がグローバルメンテナンスモードに入っている場合でも、`/api/*` パスは自動的にバイパスされ API 通信は継続稼働します。

---

## 2. APIキーの取得フロー（利用申請 〜 発行）

APIキーの発行・管理はすべて開発者コンソール（[https://apple.azarin.me/developers/](https://apple.azarin.me/developers/)）で行います。

```mermaid
flowchart LR
    Apply["1. 公開フォームから利用申請\n(/developers/ / Turnstile保護)"] --> Review["2. 運営審査\n(Web管理画面 / Slack・Discord連携)"]
    Review --> Notify["3. 承認完了・自動同期\n(Resend通知メール / Accessポリシー反映)"]
    Notify --> Login["4. Zero Trust ログイン\n(Cloudflare Access メール認証)"]
    Login --> Issue["5. APIキー発行・管理\n(発行 / リンクモード切替 / 再発行 / 失効)"]
```

1. **利用申請の送信（未ログイン可）**
   - 開発者コンソール（`https://apple.azarin.me/developers/`）の公開申請フォームから、メールアドレス（承認後のログイン用）・お名前（またはハンドルネーム）・利用予定のWebサイトURL / SNSアカウント・利用目的を入力し、規約に同意のうえ送信します。
   - 申請フォームは **Cloudflare Turnstile**（ボット防止検証）および IP ハッシュ単位の連投制限（1時間あたり最大3件）で保護されています。
2. **運営審査 ＆ 承認通知**
   - 運営者（`owner` / `admin`）が管理コンソールまたは Slack（Block Kit インタラクティブ通知 ／ Discord 切り替え・併用対応）から審査を行います。
   - 承認されると Cloudflare D1 の許可メンバー（`allowed_users`）および **Cloudflare Zero Trust（Access）** のアクセスポリシーへ自動同期され、**Resend** を通じて承認完了メールが自動送信されます。
   - メールが届かない場合でも、`/developers/` ページ内の **「審査ステータス確認欄」** に申請メールアドレスを入力することで、個人情報を含まない審査状況（`approved` / `pending` / `rejected` / `not_found`）をいつでも照会できます。
3. **Cloudflare Access でログイン**
   - 承認後、`/developers/` の「Cloudflare Access でログイン」ボタンから、申請したメールアドレス（ワンタイムPINまたは外部IdP）でゼロトラスト認証を行います。
4. **APIキーの発行・リンクモード切替・失効（Revoke）**
   - ログイン後のコンソール画面上で、用途ごとのAPIキー新規発行、キー識別名の変更、リンク出力モード（`default` / `direct`）のリアルタイム切り替え、キーの再発行（Reissue）、および不要になったキーの即時失効（Revoke）を行えます。

---

## 3. APIキーの仕様・セキュリティ・認証方法

### キーフォーマットと SHA-256 ハッシュ保存仕様

| 項目 | 仕様 |
| :--- | :--- |
| **キー形式** | `apa_live_<48文字のランダム16進数>`（CSPRNG 24バイト生成・全長57文字）<br>例: `apa_live_0123456789abcdef0123456789abcdef0123456789abcdef` |
| **コンソール識別表示** | 先頭17文字＋省略記号（`key_prefix`）のみ表示（例: `apa_live_01234567...`） |
| **サーバー保存方式** | Web Crypto API（`SHA-256`）による **64文字16進数ハッシュ値（`key_hash`）のみ** を Cloudflare D1（`api_keys` テーブル）に保存 |

> **重要（平文キーの1回限り表示）**:  
> 平文のAPIキー（`apa_live_...`）は、新規発行または再発行（Reissue）時のレスポンスで **1回限り** 表示されます。データベース上には SHA-256 ハッシュ値しか保存されないため、運営者であっても後から平文キーを再表示することはできません。紛失した場合はコンソールから「再発行（旧キー即時失効＋新キー発行）」を実行してください。

### リクエスト時の認証ヘッダー

すべての `/api/v1/*` リクエストには、以下の **2通りのいずれか** のHTTPヘッダーでAPIキーを付与してください（両方指定された場合は `Authorization` ヘッダーが優先されます）。

#### 方法1：`Authorization: Bearer` ヘッダー（推奨）

```http
Authorization: Bearer apa_live_0123456789abcdef0123456789abcdef0123456789abcdef
```

#### 方法2：`X-API-Key` ヘッダー

```http
X-API-Key: apa_live_0123456789abcdef0123456789abcdef0123456789abcdef
```

> **セキュリティ推奨事項**:  
> CORS によりブラウザから直接リクエストすることも可能ですが、一般公開するWebサイトのフロントエンドコード（バンドルJS等）にAPIキーを直接埋め込むと、第三者にキーを抽出・悪用される恐れがあります。公開Webサービスに組み込む際は、自サイトのサーバーサイド（Next.js Route Handlers / Cloudflare Workers 等）の環境変数にAPIキーを保管して呼び出す構成を推奨します。

---

## 4. ロール別の権限・レート制限仕様（3段階）

アカウントに付与される3段階のロール（`owner` / `admin` / `user`）に応じて、APIキー単位のレート制限（1分あたりの固定ウィンドウ）と同時保有可能な有効キー上限が定義されています。

| ロール | レート制限（キー単位） | 有効APIキー同時保有上限 | 主な権限・機能範囲 |
| :--- | :--- | :--- | :--- |
| **`owner`** | **無制限（`unlimited`）** | **無制限（`unlimited`）** | 全機能の利用、管理者（`admin`）の任命・降格、全メンバー・全APIキーの管理、Cloudflare Access ポリシー手動同期（環境変数 `OWNER_EMAIL` で自動ブートストラップ保護） |
| **`admin`** | **`300 req/min`** | **最大 `30` 個** | 自身のAPIキー管理に加え、一般ユーザー（`user`）の招待・削除、一般ユーザーキーの失効、API利用申請の審査（承認・却下） |
| **`user`** | **`60 req/min`** | **最大 `5` 個** | 自身のAPIキーの発行・識別名変更・リンク出力モード（`default` / `direct`）設定・再発行・失効 |

### レート制限レスポンスヘッダー

すべての認証済みレスポンスには、現在のレート制限状態を示す以下のHTTPヘッダーが付与されます。

| ヘッダー名 | 値の例（`user` / `admin`） | 値の例（`owner`） | 説明 |
| :--- | :--- | :--- | :--- |
| `X-RateLimit-Limit` | `60` / `300` | `unlimited` | 1分あたりの最大リクエスト許可数（キー単位） |
| `X-RateLimit-Remaining` | `59` | `unlimited` | 現在の1分ウィンドウ内での残りリクエスト可能数 |
| `X-RateLimit-Reset` | `1765359660` | *（付与なし）* | カウンターがリセットされる時刻（UNIXエポック秒・UTC分境界） |
| `X-RateLimit-Role` | `user` / `admin` | `owner` | APIキー所有メンバーのロール |

### 上限超過時（`429 Too Many Requests`）の挙動

1分間のリクエスト数が上限を超過した場合、HTTP ステータス `429 Too Many Requests` とともに、次回リセットまでの待機秒数を示す `Retry-After` ヘッダー（最小 `1` 秒）が返却されます。

```http
HTTP/1.1 429 Too Many Requests
Content-Type: application/json; charset=utf-8
Retry-After: 24
X-RateLimit-Limit: 60
X-RateLimit-Remaining: 0
X-RateLimit-Reset: 1765359660
X-RateLimit-Role: user
X-Affiliate-Mode: default
```

```json
{
  "error": {
    "code": "RATE_LIMIT_EXCEEDED",
    "message": "1分あたりのリクエスト上限（60 req/min）を超過しました。24秒後に再試行してください。",
    "limit": 60,
    "resetAt": "2025-12-10T09:41:00.000Z"
  }
}
```

---

## 5. リンク出力モード（アフィリエイトURL vs 正規化済み直リンク）

レスポンス内に含まれる **3大ECモール（楽天市場・Yahoo!ショッピング・Amazon.co.jp）の商品ページURLおよび検索結果URL** は、APIキーの `link_mode` 設定またはリクエスト時の `?affiliate=` クエリパラメータによって出力形式を動的に切り替えられます。

### 優先順位とモード決定ルール

リクエスト時にクエリパラメータ `?affiliate=` が指定された場合はクエリ指定が最優先され、未指定の場合はAPIキーに設定された `link_mode`（`default` | `direct`）が適用されます。

| クエリパラメータ `?affiliate=` | APIキーの `link_mode` 設定 | 最終的な出力モード（`affiliateMode`） | 返却されるECモールURLの形式 |
| :--- | :--- | :--- | :--- |
| `?affiliate=default` | `default` または `direct` | **`default`** | 運営者のもしもアフィリエイト経由URL（`https://af.moshimo.com/af/c/click?...`） |
| `?affiliate=raw`<br>*（エイリアス: `direct`, `none`）* | `default` または `direct` | **`raw`** | アフィリエイトラッパー・計測パラメータを完全除去した **正規化済み直リンク** |
| *未指定* | `default`（初期値） | **`default`** | 運営者のもしもアフィリエイト経由URL |
| *未指定* | `direct` | **`raw`** | アフィリエイトラッパー・計測パラメータを完全除去した **正規化済み直リンク** |

### 各出力モードの詳細

1. **`default` モード（標準：アフィリエイトURL出力）**
   - レスポンス内の楽天市場・Yahoo!ショッピング・Amazon.co.jp（※サーバー側でAmazon提携IDが設定されている場合）のURLを、二重ラップ防止の正規化を行ったうえで運営者のもしもアフィリエイトリンクへ一括変換して返却します。
2. **`raw` モード（クリーンな正規化済み直リンク出力）**
   - 既存のアフィリエイトラッパー（もしもアフィリエイト、楽天アフィリエイト `hb.afl.rakuten.co.jp`、バリューコマース、LinkShare、A8.net、アクセストレード）および不要なトラッキング・アソシエイトパラメータ（`tag`, `linkCode`, `ref`, `utm_*`, `scid` 等）を多段展開して完全に除去し、以下のクリーンな正規URLへ整形して返却します。
     - 楽天市場 商品URL：`https://item.rakuten.co.jp/<shop>/<item>/`
     - 楽天市場 検索URL：`https://search.rakuten.co.jp/search/mall/...`（検索条件パラメータのみ保持）
     - Yahoo!ショッピング 商品URL：`https://store.shopping.yahoo.co.jp/<store>/<item>.html`
     - Yahoo!ショッピング 検索URL：`https://shopping.yahoo.co.jp/search?p=...`（検索条件パラメータのみ保持）
     - Amazon.co.jp 商品・検索URL：`https://www.amazon.co.jp/dp/<ASIN>` / `https://www.amazon.co.jp/s?k=...`
   - **主な活用シーン**：アフィリエイトなしの純粋な直リンクとしてサイトやアプリに掲載する用途のほか、**利用者側のプログラムで自身のアフィリエイトID（Amazonアソシエイト・楽天アフィリエイト・もしも・バリューコマース等）へ自動変換するパイプラインの入力データ**として最適です。

### 非改変URLとモード判別方法

- **一切改変されないURL**：
  - Apple公式サイトのURL（`https://www.apple.com/...`、認定整備済製品の購入ページURL等）は、`default` / `raw` いずれのモードでも一切改変されず公式直リンクのまま返却されます。
  - 価格改定履歴（`priceHistory[].source`）に含まれる報道・公式ニュースルーム等の出典情報は変換対象外です。
- **現在のモードの判別**：
  - HTTPレスポンスヘッダー `X-Affiliate-Mode: default` または `X-Affiliate-Mode: raw`
  - JSONレスポンスボディ最上位の `"affiliateMode"` および `"meta.affiliateMode"` フィールド

---

## 6. エンドポイント詳細リファレンス（全7エンドポイント）

### 6.1 `GET /api/v1/products` — 全製品カタログ検索・一覧取得

全8カテゴリのApple製品カタログ一覧をフィルタ・横断キーワード検索・ページネーション付きで取得します。

#### クエリパラメータ

| パラメータ名 | 型 | 必須 | デフォルト / 上限 | 説明 |
| :--- | :--- | :---: | :--- | :--- |
| `category` | `string` | 任意 | `"all"`（全件） | カテゴリ絞り込み。以下の全8カテゴリのスラッグ（およびエイリアス）に対応：<br>• `iphone` → `iPhone`<br>• `ipad` → `iPad`<br>• `mac`（`macbook`）→ `Mac`<br>• `watch`（`apple-watch`, `apple_watch`）→ `Apple Watch`<br>• `airpods` → `AirPods`<br>• `tv-home`（`tv_home`, `tv`, `homepod`, `apple-tv`）→ `TV & Home`<br>• `accessories`（`accessory`, `アクセサリ`, `airtag`, `pencil`, `apple-pencil`, `display`）→ `アクセサリ`<br>• `vision`（`vision-pro`, `vision_pro`）→ `Vision`<br>• `all` → 全カテゴリ |
| `q` | `string` | 任意 | `null` | スペース区切りAND横断検索（NFKC正規化・大小文字区別なし）。<br>検索対象：製品ID・製品名・カテゴリ・世代・発売日・SoC（`soc`）・CPU型番（`cpu`）・GPU（`gpu`）・筐体素材（`material`）・前面ガラス（`frontGlass`）・内部識別子（`identifier`）・モデル番号（`modelNumbers` / A番号）・カラー・SKUラベル・ケース素材（`caseMaterial`）。 |
| `discontinued` | `string` | 任意 | 指定なし（全件） | `"true"`（または `"1"`）で販売終了モデルのみ、`"false"`（または `"0"`）で現行販売中モデルのみを抽出。 |
| `hatsuuri` | `string` | 任意 | 指定なし（全件） | `"true"`（または `"1"`）で「Appleの初売り 2027」ギフトカード還元対象モデル（全33機種）のみに絞り込み。開催前・開催中（2027年1月5日 23:59 JSTまで、または `includeExpiredSale=1` 指定時）は対象モデルに `newYearSale` オブジェクト（`campaignId`, `phase`, `saleStartAt`, `saleEndAt`, `giftCardJpy`, `minEffectivePriceJpy`, `maxReturnRatePct`, `isCashDiscount: false`, `specialAirTag`, `note`）が付与されます。 |
| `edu` | `string` | 任意 | 指定なし（全件） | `"true"`（または `"1"`、もしくは `store=edu`）で Apple 学生・教職員向けストア（通年学割）対象の現行31モデル（Mac / iPad / 新規追加 Apple Watch / 対象アクセサリ）のみに絞り込みます。また、すべての現行学割対象モデルには日米の学割価格・割引額サマリー `eduPricing` が自動付与されます。 |
| `includeExpiredSale` | `string` | 任意 | `"0"` | `"1"`（または `"true"`）指定時は初売り終了後（`phase === "ended"`）も過去アーカイブとして `newYearSale` フィールドを付与します。 |
| `limit` | `integer` | 任意 | 該当全件 / 最大 `500` | 取得する最大件数（`1` 〜 `500`）。未指定時はフィルタ後の全件を返却。 |
| `offset` | `integer` | 任意 | `0` | 取得開始位置（`0` 以上の整数）。ページネーション時に `limit` と併用。 |
| `affiliate` | `string` | 任意 | キーの `link_mode` | リンク出力モードの上書き（`default` \| `raw`、エイリアス: `direct`, `none`）。 |

#### キャッシュ挙動

- Worker Isolate メモリキャッシュ（TTL 60秒）および HTTP `Cache-Control: private, max-age=60` で高速応答します。

#### レスポンスJSON例（`GET /api/v1/products?category=iphone&q=A18&discontinued=false&limit=1&affiliate=raw`）

```json
{
  "affiliateMode": "raw",
  "meta": {
    "schemaVersion": 1,
    "endpoint": "/api/v1/products",
    "affiliateMode": "raw",
    "total": 3,
    "count": 1,
    "limit": 1,
    "offset": 0,
    "category": "iPhone",
    "query": "a18",
    "datasetGeneratedAt": "2026-12-09T13:32:23.618Z",
    "latestUsdJpy": 161.1,
    "latestFxDate": "2026-12-07"
  },
  "products": [
    {
      "id": "iphone-16",
      "category": "iPhone",
      "name": "iPhone 16",
      "generation": "iPhone 16 シリーズ",
      "releaseDate": "2024-09-20",
      "priceResearched": true,
      "isDiscontinued": false,
      "marketUsdJpy": 143.6,
      "impliedAppleRate": 142,
      "rateDiff": -1.6,
      "currentFairJpy": 141591,
      "specs": {
        "soc": "A18",
        "gpu": "5コアGPU（ハードウェアアクセラレーテッドレイトレーシング）",
        "ram": "8GB",
        "displaySize": "6.1インチ Super Retina XDR OLED",
        "refreshRate": "60Hz",
        "portSpeed": "USB-C（USB 2 / 最大480Mbps）",
        "simSpec": "nano-SIM + eSIM（デュアルeSIM対応）",
        "appleIntelligence": "対応",
        "identifier": "iPhone17,3",
        "modelNumbers": "A3286 (日本版)"
      },
      "skus": [
        {
          "id": "128",
          "label": "128GB",
          "storage": "128GB",
          "connectivity": "-",
          "priceHistory": [
            {
              "date": "2024-09-20",
              "event": "発売時",
              "appleStorePrice": 124800,
              "usdPrice": 799,
              "exchangeRate": 143.6,
              "taxRate": 0.1,
              "confidence": "high",
              "source": "apple.com/jp",
              "marketUsdJpy": 143.6,
              "impliedAppleRate": 142,
              "rateDiff": -1.6,
              "currentFairJpy": 141591
            }
          ]
        }
      ]
    }
  ]
}
```

---

### 6.2 `GET /api/v1/products/:id` — 単一モデルの完全詳細スペック・4キャリア価格・為替分析取得

指定した1モデルについて、整形済みスペックシート（全8グループ・61フィールド）、全SKUごとの4大キャリア＋Apple Store実質負担比較、発売時×現在為替レート分析、事前収集中古価格、3大モール検索URL、および現在在庫のあるApple認定整備済品を統合した完全データを返却します。

#### パスパラメータ ＆ クエリパラメータ

| パラメータ名 | 位置 | 型 | 必須 | 説明 |
| :--- | :---: | :--- | :---: | :--- |
| `:id` | Path | `string` | **必須** | 以下のいずれの形式でも自動解決されます（URLエンコード可）：<br>• **製品ID**：例 `iphone-16`, `watch-s10`, `studio-display`, `airtag-2nd-generation`<br>• **製品名 / スラッグ**：例 `apple-watch-series-10`, `iPhone 16`<br>• **内部識別子（Identifier）**：例 `iPhone17,3` |
| `affiliate` | Query | `string` | 任意 | リンク出力モードの上書き（`default` \| `raw`、エイリアス: `direct`, `none`）。 |
| `includeExpiredSale` | Query | `string` | 任意 | 初売り期間中（`2027-01-05T23:59:59.999+09:00` まで）は対象モデルに `product.newYearSale` および各現行 SKU の `sku.newYearSale`（`giftCardJpy`, `effectivePriceJpy`, `returnRatePct`, `isCashDiscount: false`）が自動付与されます。期間終了後もアーカイブ値を取得したい場合は `"1"` を指定します。 |

#### レスポンスに含まれる拡張データ構造

1. **`product.specSheet`（詳細スペックシート）**
   - `flat`: 全61スペック項目のキー・値辞書（非該当項目は `null`）。Apple Silicon 搭載機の **`soc`** と、Intel / PowerPC Mac 等の正式プロセッサ型番 **`cpu`** および **`gpu`** が明確に分離されています。
   - `groups`: フロントエンドの比較表と完全同期した **全8グループ配列**
     - `chip`（チップ・AI・OS）
     - `display`（ディスプレイ・筐体デザイン）
     - `camera`（カメラ・映像・オーディオ・操作系）
     - `tv_audio`（TV & Home・スマートホーム・音響仕様：スピーカー構成、空間オーディオ、Thread/Matter ハブ、温湿度センサー、HDMI/LAN、付属リモコン等）
     - `accessory_spec`（アクセサリ・ディスプレイ専用仕様：UWB精密探索、防塵耐水、バッテリー規格、Apple Pencil 筆圧/傾き/ホバー/ジェスチャー、対応iPad、センターフレーム、Thunderbolt給電W数等）
     - `connect`（端子・充電・通信・SIM）
     - `size`（サイズ・重量・バッテリー）
     - `tech`（技術仕様・発売情報：`identifier`, `modelNumbers`, **`partNumbers`（日本国内向けJ/A部品番号）** 等）
2. **`product.skus[]`（SKU別の価格・属性・動的スペック・キャリア・為替・中古統合データ）**
   - カテゴリ固有のSKU属性 ＆ 動的スペックオーバーライド：
     - **`partNumbers`**: 選択SKUに対応する日本国内向け Apple 純正部品番号配列（例: `["MW123J/A"]`, `["MX2E3J/A", "MX2H3J/A"]`）。`/api/v1/products?q=MC700J/A` のような型番検索にも対応。
     - **`specOverrides`**: 同一製品ファミリー内で吊るしSKUごとに異なるスペック項目（`soc`, `cpu`, `cpuCores`, `gpu`, `ram`, `portSpeed`, `charging`, `hdmiEthernet`, `smartHomeHub`, `frontGlass`, `material`, `weight`, `displaySize`, `resolution`, `dimensions` 等）の上書き辞書。
     - **`effectiveSpecs`**: 本体共通 `product.specs` に対して当該SKUの `specOverrides` / `partNumbers` / `caseMaterial` / `frontGlass` / `weight` を適用済みの全64項目フラットスペック辞書。
     - Apple Watch のケース素材 **`caseMaterial`**（`"アルミニウム"`, `"チタニウム"`, `"ステンレススチール"` 等）
     - AirTag 等の入り数 **`packCount`**（例: `4`）と自動算出される1個あたり単価 **`unitPriceJpy`**（`packCount > 1` の場合に付与）
     - Studio Display / Pro Display XDR / iPad Pro 等のガラス仕様 **`glassType`**（`"標準ガラス"`, `"Nano-textureガラス"`）およびスタンド仕様 **`standType`**（`"傾き調整スタンド"`, `"傾き・高さ調整スタンド"`, `"VESAマウントアダプタ"`）
   - **`carrierComparison`**: `apple`, `docomo`, `au`, `softbank`, `rakuten` の各販売ルートについて、通常一括（`bulk`）・MNP一括（`bulkWithMnp`）・2年返却実質負担額（`return2Yr`）・MNP併用2年返却実質負担額（`return2YrWithMnp`）を算出した比較オブジェクト（取扱がないルートは `null`）。
   - **`fxAnalysis`**: 発売当時の税込円価格・税抜USD価格・当時の実勢為替レート（`launchMarketUsdJpy`）・Apple設定レート（`launchImpliedAppleRate`）・レート乖離（`launchRateDiff`）および最新為替レート換算の理論円価格（`currentFairJpyAtLatestFx`）。
   - **`usedPricing`** ＆ **`mallSearchLinks`**: SKU単位の中古最安値サマリ・出品リストと、楽天市場・Yahoo!ショッピング・Amazon の検索URL。
3. **`product.refurbishedStock[]`**: 当該モデルにマッチする Apple 認定整備済製品の在庫リスト。

#### レスポンスJSON例（`GET /api/v1/products/iphone-16?affiliate=raw`）

```json
{
  "affiliateMode": "raw",
  "meta": {
    "schemaVersion": 1,
    "endpoint": "/api/v1/products/iphone-16",
    "affiliateMode": "raw",
    "specFieldCount": 64,
    "populatedSpecFieldCount": 43,
    "skuCount": 3,
    "refurbishedCount": 0,
    "datasetGeneratedAt": "2026-12-09T13:32:23.618Z",
    "latestUsdJpy": 161.1,
    "latestFxDate": "2026-12-07"
  },
  "product": {
    "id": "iphone-16",
    "category": "iPhone",
    "name": "iPhone 16",
    "generation": "iPhone 16 シリーズ",
    "releaseDate": "2024-09-20",
    "isDiscontinued": false,
    "specSheet": {
      "totalSpecFields": 64,
      "populatedSpecFields": 43,
      "flat": {
        "soc": "A18",
        "cpu": null,
        "gpu": "5コアGPU（ハードウェアアクセラレーテッドレイトレーシング）",
        "process": "3nm (第2世代 N3E)",
        "cpuCores": "6コア（高性能2 + 高効率4）",
        "neuralEngine": "16コア（35 TOPS）",
        "ram": "8GB",
        "appleIntelligence": "対応",
        "displaySize": "6.1インチ Super Retina XDR OLED",
        "refreshRate": "60Hz",
        "portSpeed": "USB-C（USB 2 / 最大480Mbps）",
        "simSpec": "nano-SIM + eSIM（デュアルeSIM対応）",
        "identifier": "iPhone17,3",
        "modelNumbers": "A3286 (日本版)"
      },
      "groups": [
        {
          "id": "chip",
          "title": "チップ・AI・OS",
          "items": [
            { "key": "soc", "label": "SoC（チップ名・構成）", "value": "A18" },
            { "key": "cpu", "label": "CPU（プロセッサ・型番）", "value": null },
            { "key": "gpu", "label": "GPU（グラフィックス）", "value": "5コアGPU（ハードウェアアクセラレーテッドレイトレーシング）" }
          ]
        }
      ]
    },
    "skus": [
      {
        "id": "128",
        "label": "128GB",
        "storage": "128GB",
        "connectivity": "-",
        "carrierComparison": {
          "apple": {
            "launchPrice": 124800,
            "currentPrice": 124800,
            "mnpPrice": null,
            "mnpDiscountAmount": 0,
            "returnProgram": null,
            "effectivePrices": {
              "bulk": 124800,
              "bulkWithMnp": 124800,
              "return2Yr": null,
              "return2YrWithMnp": null
            },
            "isDiscontinued": false
          },
          "docomo": {
            "launchPrice": 148510,
            "currentPrice": 148510,
            "mnpPrice": 126510,
            "mnpDiscountAmount": 22000,
            "returnProgram": {
              "name": "いつでもカエドキプログラム",
              "months": 23,
              "effectiveCost": 86140,
              "residualValue": 62380
            },
            "effectivePrices": {
              "bulk": 148510,
              "bulkWithMnp": 126510,
              "return2Yr": 86140,
              "return2YrWithMnp": 64140
            },
            "isDiscontinued": false
          },
          "au": {
            "launchPrice": 146015,
            "currentPrice": 146020,
            "mnpPrice": 124020,
            "mnpDiscountAmount": 22000,
            "returnProgram": {
              "name": "スマホトクするプログラム",
              "months": 24,
              "effectiveCost": 73010,
              "residualValue": 73010
            },
            "effectivePrices": {
              "bulk": 146020,
              "bulkWithMnp": 124020,
              "return2Yr": 73010,
              "return2YrWithMnp": 51010
            },
            "isDiscontinued": false
          },
          "softbank": {
            "launchPrice": 147265,
            "currentPrice": 147270,
            "mnpPrice": 125670,
            "mnpDiscountAmount": 21600,
            "returnProgram": {
              "name": "新トクするサポート",
              "months": 24,
              "effectiveCost": 73640,
              "residualValue": 73640
            },
            "effectivePrices": {
              "bulk": 147270,
              "bulkWithMnp": 125670,
              "return2Yr": 73640,
              "return2YrWithMnp": 52040
            },
            "isDiscontinued": false
          },
          "rakuten": {
            "launchPrice": 127295,
            "currentPrice": 127300,
            "mnpPrice": 107300,
            "mnpDiscountAmount": 20000,
            "returnProgram": {
              "name": "iPhoneアップグレードプログラム",
              "months": 24,
              "effectiveCost": 63650,
              "residualValue": 63650
            },
            "effectivePrices": {
              "bulk": 127300,
              "bulkWithMnp": 107300,
              "return2Yr": 63650,
              "return2YrWithMnp": 43650
            },
            "isDiscontinued": false
          }
        },
        "fxAnalysis": {
          "latestUsdJpy": 161.1,
          "launchDate": "2024-09-20",
          "launchJpyTaxIncluded": 124800,
          "launchUsdTaxExcluded": 799,
          "launchMarketUsdJpy": 143.6,
          "launchImpliedAppleRate": 142,
          "launchRateDiff": -1.6,
          "currentJpyTaxIncluded": 124800,
          "currentUsdTaxExcluded": 699,
          "currentFairJpyAtLatestFx": 123870
        },
        "usedPricing": {
          "lowestPrice": 94800,
          "lowestPlatform": "rakuten",
          "resaleValuePercent": 76,
          "isEstimated": false,
          "offers": []
        },
        "mallSearchLinks": {
          "rakuten": "https://search.rakuten.co.jp/search/mall/iPhone%2016%20128GB%20%E4%B8%AD%E5%8F%A4/",
          "yahoo": "https://shopping.yahoo.co.jp/search?p=iPhone+16+128GB+%E4%B8%AD%E5%8F%A4",
          "amazon": "https://www.amazon.co.jp/s?k=iPhone+16+128GB+%E4%B8%AD%E5%8F%A4"
        }
      }
    ],
    "refurbishedStock": []
  }
}
```

---

### 6.3 `GET /api/v1/used-price` — リアルタイム中古・未使用品ショップ横断在庫取得

楽天市場および Yahoo!ショッピングを横断して現在出品されている中古・未使用品をリアルタイム検索し、ケース・フィルム・ジャンク品・別モデル混入を厳密に除外したうえで安い順の出品リスト（`offers`）と最安値サマリ（`usedPricing`）を返却します。

#### クエリパラメータ

> `id`（`productId`）または `q`（`productName`）の **いずれか1つ以上が必須** です。両方省略した場合は `400 MISSING_QUERY_PARAMS` となります。

| パラメータ名 | 型 | 必須 | デフォルト / 上限 | 説明 |
| :--- | :--- | :---: | :--- | :--- |
| `id`（エイリアス: `productId`） | `string` | 条件付き必須 | — | カタログ製品ID・スラッグ・内部識別子（例: `iphone-16`, `watch-s10`, `airtag-2nd-generation`）。 |
| `q`（エイリアス: `productName`） | `string` | 条件付き必須 | — | 自由検索キーワードまたは製品名（例: `iPhone 16 128GB`）。カタログ未登録キーワードでも容量・カテゴリを自動推論して検索可能。 |
| `storage`（エイリアス: `sku`） | `string` | 任意 | 先頭SKU自動選択 | 容量・パック数・ガラス仕様・ケースサイズ等のSKU指定（例: `128GB`, `256GB`, `4個入り`, `Nano-textureガラス`, `42mm`）。 |
| `skuId` | `string` | 任意 | — | カタログ内のSKU IDを直接指定する場合に使用（例: `128`, `42mm-gps`, `4pack`）。 |
| `caseMaterial`（エイリアス: `material`） | `string` | 任意 | — | **Apple Watch 等のケース素材フィルタ**。英語・日本語のどちらでも指定可能：<br>• `aluminum` / `aluminium` / `アルミ` → `アルミニウム`<br>• `titanium` / `チタニウム` / `チタン` → `チタニウム`<br>• `stainless` / `stainless-steel` / `ステンレス` → `ステンレススチール`<br>• `ceramic` / `セラミック` → `セラミック`<br>• `gold` / `18k` → `18Kゴールド` |
| `connectivity` | `string` | 任意 | — | 通信方式でのSKU絞り込み（例: `Wi-Fi`, `Wi-Fi + Cellular`, `GPS`, `GPS + Cellular`）。 |
| `category` | `string` | 任意 | カタログ値 / 自動推論 | カテゴリ指定（`iphone`, `ipad`, `mac`, `watch`, `airpods`, `tv-home`, `accessories`, `vision`）。 |
| `limit` | `integer` | 任意 | `15` / 最大 `50` | 返却するショップ出品配列（`offers`）の最大件数（`1` 〜 `50`）。 |
| `affiliate` | `string` | 任意 | キーの `link_mode` | リンク出力モードの上書き（`default` \| `raw`、エイリアス: `direct`, `none`）。 |

#### エッジキャッシュ ＆ 事前収集キャッシュ補完仕様

- **10分間エッジキャッシュ（Cloudflare Cache API）**：正規化された「製品ID × SKUバリアント（容量・ケース素材・通信仕様）」単位で Cloudflare のエッジキャッシュ（`s-maxage=600`）に **10分間（600秒）** 保存されます。
- **`X-Cache` ヘッダーと `meta.cache`**：
  - `HIT`：エッジキャッシュから即時返却（ミリ秒応答）
  - `MISS`：モール検索を実行しエッジキャッシュへ保存
  - `BYPASS`：上流通信エラー時にモール検索フォールバックリンクを生成して返却（キャッシュ非保存）
- **事前収集キャッシュ補完**：ライブ検索結果が0件または推定値（`isEstimated: true`）だった場合、定期更新バッチで事前収集された実在庫データセット（`used-prices.json`）に該当SKUの実在庫が存在すれば自動補完し、`source: "cached_catalog"` として返却します。
- **モード別URL変換の安全性**：エッジキャッシュには変換前のベースデータが保持され、レスポンス返却直前にリクエストごとの `affiliateMode`（`default` / `raw`）および `limit` 件数切り出しが適用されるため、異なるリンクモードのユーザー間でURLが混在することはありません。

#### レスポンスJSON例（`GET /api/v1/used-price?id=watch-s10&storage=42mm&caseMaterial=titanium&limit=2&affiliate=raw`）

```json
{
  "affiliateMode": "raw",
  "meta": {
    "schemaVersion": 1,
    "endpoint": "/api/v1/used-price",
    "affiliateMode": "raw",
    "cache": "HIT",
    "cacheTtlSeconds": 600,
    "offerCount": 2
  },
  "productId": "watch-s10",
  "productName": "Apple Watch Series 10",
  "storage": "42mm チタニウム",
  "category": "Apple Watch",
  "keyword": "Apple Watch Series 10 42mm チタニウム 中古",
  "genreId": "564500",
  "launchPrice": 109800,
  "resaleRate": 77,
  "source": "api",
  "sourceStatus": {
    "rakuten": "ok",
    "yahoo": "ok"
  },
  "isEstimated": false,
  "offers": [
    {
      "platform": "rakuten",
      "price": 84800,
      "title": "【中古】Apple Watch Series 10 GPS+Cellular 42mm ナチュラルチタニウムケース 美品",
      "shopName": "イオシス 楽天市場店",
      "isTrusted": true,
      "conditionRank": "rankA",
      "simFree": true,
      "url": "https://item.rakuten.co.jp/iosys/example-watch-s10-ti/"
    },
    {
      "platform": "yahoo",
      "price": 86800,
      "title": "Apple Watch Series 10 42mm チタニウム GPS+Cellular 中古 Aランク",
      "shopName": "じゃんぱら Yahoo!店",
      "isTrusted": true,
      "conditionRank": "rankA",
      "simFree": true,
      "url": "https://store.shopping.yahoo.co.jp/janpara/example-watch-s10.html"
    }
  ],
  "usedPricing": {
    "lowestPrice": 84800,
    "lowestPlatform": "rakuten",
    "resaleValuePercent": 77,
    "isEstimated": false,
    "rakuten": {
      "price": 84800,
      "shopName": "イオシス 楽天市場店",
      "url": "https://item.rakuten.co.jp/iosys/example-watch-s10-ti/",
      "isTrustedShop": true,
      "source": "api"
    },
    "yahoo": {
      "price": 86800,
      "shopName": "じゃんぱら Yahoo!店",
      "url": "https://store.shopping.yahoo.co.jp/janpara/example-watch-s10.html",
      "isTrustedShop": true,
      "source": "api"
    },
    "offers": [
      {
        "platform": "rakuten",
        "price": 84800,
        "title": "【中古】Apple Watch Series 10 GPS+Cellular 42mm ナチュラルチタニウムケース 美品",
        "shopName": "イオシス 楽天市場店",
        "isTrusted": true,
        "conditionRank": "rankA",
        "simFree": true,
        "url": "https://item.rakuten.co.jp/iosys/example-watch-s10-ti/"
      },
      {
        "platform": "yahoo",
        "price": 86800,
        "title": "Apple Watch Series 10 42mm チタニウム GPS+Cellular 中古 Aランク",
        "shopName": "じゃんぱら Yahoo!店",
        "isTrusted": true,
        "conditionRank": "rankA",
        "simFree": true,
        "url": "https://store.shopping.yahoo.co.jp/janpara/example-watch-s10.html"
      }
    ]
  },
  "mallLinks": {
    "rakuten": {
      "label": "楽天市場で在庫を見る",
      "url": "https://search.rakuten.co.jp/search/mall/Apple+Watch+Series+10+42mm+%E4%B8%AD%E5%8F%A4/564500/?s=2"
    },
    "yahoo": {
      "label": "Yahoo!ショッピングで探す",
      "url": "https://shopping.yahoo.co.jp/search?p=Apple+Watch+Series+10+42mm+%E4%B8%AD%E5%8F%A4&used=1&X=2"
    },
    "amazon": {
      "label": "Amazonで在庫を見る",
      "url": "https://www.amazon.co.jp/s?k=Apple+Watch+Series+10+42mm+%E4%B8%AD%E5%8F%A4"
    }
  },
  "rakutenSearchUrl": "https://search.rakuten.co.jp/search/mall/Apple+Watch+Series+10+42mm+%E4%B8%AD%E5%8F%A4/564500/?s=2",
  "yahooSearchUrl": "https://shopping.yahoo.co.jp/search?p=Apple+Watch+Series+10+42mm+%E4%B8%AD%E5%8F%A4&used=1&X=2",
  "amazonSearchUrl": "https://www.amazon.co.jp/s?k=Apple+Watch+Series+10+42mm+%E4%B8%AD%E5%8F%A4",
  "cachedAt": "2026-12-10T06:30:00.000Z"
}
```

---

### 6.4 `GET /api/v1/refurbished` — Apple認定整備済品リアルタイム在庫・割引率取得

Apple公式サイトの認定整備済製品ページおよび在庫フィードをリアルタイム解析して製品カタログと自動名寄せし、「新品定価からの割引額・割引率」と「現在の中古市場最安値との差額（`priceGapVsUsed`）」を付与したリストを安い順で返却します。

#### クエリパラメータ

| パラメータ名 | 型 | 必須 | デフォルト | 説明 |
| :--- | :--- | :---: | :--- | :--- |
| `category` | `string` | 任意 | `"all"`（全件） | カテゴリ絞り込み（`iphone`, `ipad`, `mac`, `watch`, `airpods`, `tv-home`, `accessories`, `vision`, `all`）。 |
| `q` | `string` | 任意 | `null` | スペース区切りAND検索（整備済品タイトル `title`、製品名 `productName`、製品ID `productId`、SKUラベル `skuLabel`、カテゴリ、SoC / CPU / GPU を横断検索）。 |
| `affiliate` | `string` | 任意 | キーの `link_mode` | リンク出力モードの上書き（`default` \| `raw`、エイリアス: `direct`, `none`）。<br>※ 整備済製品そのものの購入URL（`items[].url`: `https://www.apple.com/jp/shop/product/...`）は常にApple公式直リンクのまま維持され、比較用の中古相場URL（`usedUrl`, `rakutenUsedUrl`, `yahooUsedUrl`）のみがモードに応じて変換されます。 |

#### エッジキャッシュ ＆ `STATIC_FALLBACK` 仕様

- **15分間エッジキャッシュ（Cloudflare Cache API）**：取得・名寄せ済みの全整備済品データセットを Cloudflare エッジキャッシュ（`s-maxage=900`）に **15分間（900秒）** キャッシュし、`category` や `q` のフィルタはエッジ上で高速処理します。
- **`X-Cache` ヘッダーと `meta.cache`**：
  - `HIT`：15分間エッジキャッシュからの応答
  - `MISS`：Apple公式ページ / RSSフィードからライブ取得してエッジキャッシュを更新
  - `STATIC_FALLBACK`：外部フィードが一時的に不通・タイムアウト（8秒上限）となった場合、エラーで停止せずビルド同梱の静的スナップショット（`refurbished.json`）へ自動フォールバックして応答（`sources.mode: "static_snapshot"` が付与されます）。

#### レスポンスJSON例（`GET /api/v1/refurbished?category=tv-home&affiliate=default`）

```json
{
  "affiliateMode": "default",
  "meta": {
    "schemaVersion": 1,
    "endpoint": "/api/v1/refurbished",
    "affiliateMode": "default",
    "category": "TV & Home",
    "query": null,
    "totalCount": 1,
    "updatedAt": "2026-12-10T06:15:00.000Z",
    "cache": "HIT",
    "cacheTtlSeconds": 900
  },
  "sources": {
    "appleOfficialWeb": "live",
    "refurbTrackerRss": "fallback",
    "liveCount": 92,
    "referenceCount": 0,
    "totalCount": 92
  },
  "items": [
    {
      "id": "refurb-homepod-2nd-generation-standard-wi-fi",
      "title": "HomePod（第2世代）[整備済製品] - ホワイト",
      "category": "TV & Home",
      "productId": "homepod-2nd-generation",
      "productName": "HomePod (第2世代)",
      "skuId": "standard",
      "skuLabel": "Wi-Fi",
      "storage": "Wi-Fi",
      "connectivity": "Wi-Fi",
      "refurbishedPrice": 50800,
      "originalNewPrice": 59800,
      "isOriginalDiscontinued": false,
      "discountAmount": 9000,
      "discountPercent": 15.1,
      "usedLowestPrice": 16800,
      "usedShopName": "Yahoo!ショッピング 最安相場",
      "usedUrl": "https://af.moshimo.com/af/c/click?a_id=YOUR_MOSHIMO_AID&p_id=1225&pc_id=1925&pl_id=27061&url=https%3A%2F%2Fshopping.yahoo.co.jp%2Fsearch%3Fp%3DHomePod%2B%25E7%25AC%25AC2%25E4%25B8%2596%25E4%25BB%25A3%2B%25E4%25B8%25AD%25E5%258F%25A4",
      "usedPlatform": "yahoo",
      "usedIsEstimated": true,
      "rakutenUsedPrice": 17800,
      "rakutenUsedUrl": "https://af.moshimo.com/af/c/click?a_id=YOUR_MOSHIMO_AID&p_id=54&pc_id=54&pl_id=27059&url=https%3A%2F%2Fsearch.rakuten.co.jp%2Fsearch%2Fmall%2FHomePod%2B%25E7%25AC%25AC2%25E4%25B8%2596%25E4%25BB%25A3%2B%25E4%25B8%25AD%25E5%258F%25A4%2F",
      "yahooUsedPrice": 16800,
      "yahooUsedUrl": "https://af.moshimo.com/af/c/click?a_id=YOUR_MOSHIMO_AID&p_id=1225&pc_id=1925&pl_id=27061&url=https%3A%2F%2Fshopping.yahoo.co.jp%2Fsearch%3Fp%3DHomePod%2B%25E7%25AC%25AC2%25E4%25B8%2596%25E4%25BB%25A3%2B%25E4%25B8%25AD%25E5%258F%25A4",
      "priceGapVsUsed": 34000,
      "url": "https://www.apple.com/jp/shop/product/fdey4j/a/HomePod%E7%AC%AC2%E4%B8%96%E4%BB%A3%E6%95%B4%E5%82%99%E6%B8%88%E8%A3%BD%E5%93%81-%E3%83%9B%E3%83%AF%E3%82%A4%E3%83%88",
      "isLiveStock": true,
      "stockStatus": "Live",
      "stockLabel": "Apple公式 在庫あり",
      "source": "apple_official_web",
      "publishedAt": "2026-12-10T06:15:00.000Z",
      "specs": {
        "soc": "Apple S7",
        "weight": "2.3kg",
        "releaseYear": 2023,
        "releaseDate": "2023-02-03",
        "ports": "着脱式編み込み電源ケーブル（メガネ型端子）"
      }
    }
  ]
}
```

---

### 6.5 `GET /api/v1/new-year-sale` — 【期間限定】Appleの初売り2027 損得比較データ取得

2027年1月2日（土）〜1月5日（火）開催の「Appleの初売り 2027」対象全33モデルについて、現行Apple直販価格・Apple Gift Card 還元額・初売り実質目安額（`effectivePriceJpy = appleStorePriceJpy - giftCardJpy`）・Apple認定整備済品在庫最安・中古最安・最安ルート判定（`bestOption`）、カタログ外対象4品目（`uncatalogedItems`）、および間違えやすい主な対象外13モデル（`notableExclusions`）を一括取得します。

> **期間限定＆アーカイブ挙動**：日本時間（`+09:00`）に基づき `phase` は `'preview'`（開催前）・`'active'`（1/2〜1/5開催中）・`'ended'`（1/6以降）の3段階で自動遷移します。通常エンドポイント（`/api/v1/products*`）への `newYearSale` 自動付与は `'ended'` 到達時に自動解除されますが、本専用エンドポイント `GET /api/v1/new-year-sale` は終了後も `phase: "ended", isArchived: true` のアーカイブ状態として比較データを返却します。

#### クエリパラメータ

| パラメータ名 | 型 | 必須 | デフォルト | 説明 |
| :--- | :--- | :---: | :--- | :--- |
| `category` | `string` | 任意 | `"all"` | カテゴリ絞り込み（`iphone`, `mac`, `ipad`, `watch`, `airpods`, `tv-home`, `accessories`, `all`）。 |
| `sort` | `string` | 任意 | `"return_rate"` | 並び替え順（`return_rate`: 還元率が高い順 / `gift_card`: 還元額が大きい順 / `effective_price`: 実質目安が安い順 / `advantage`: 整備済品・中古より初売りがお得な順）。 |
| `affiliate` | `string` | 任意 | キーの `link_mode` | リンク出力モードの上書き（`default` \| `raw`）。 |

---

### 6.6 `GET /api/v1/campaigns` — 歴代セール・新学期学割キャンペーン統合一覧・実績アーカイブ取得

Appleの年間主要キャンペーン（`hatsuuri-2027`: Appleの初売り 2027 / `shingakki-2026`: 新学期を始めよう 2026［学割キャンペーン］ / `hatsuuri-2026`: Appleの初売り 2026）を共通スキーマで取得します。

- `id` パラメータを省略（または `?id=list`）すると、収録全キャンペーンのメタ情報サマリー一覧（`campaigns: [...]`）と利用可能な `availableCampaignIds` を返却します。
- `id` を指定すると、該当キャンペーンの対象モデル一覧・還元額・実質目安額・カタログ外対象・主な対象外モデル・注意事項を返却します（`hatsuuri-2027` はリアルタイム整備済品・中古比較付き、`shingakki-2026` と `hatsuuri-2026` は2026年価格改定前の開催当時定価・学割価格・ギフトカード還元額スナップショットのみを返却し、現在相場とは混ぜません）。

#### クエリパラメータ

| パラメータ名 | 型 | 必須 | デフォルト | 説明 |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `string` | 任意 | `"list"`（一覧返却） | キャンペーンID（`hatsuuri-2027`, `shingakki-2026`, `hatsuuri-2026`。アンダースコア表記 `hatsuuri_2026` や `gakusei-2026`, `back-to-school-2026` 等のエイリアスも自動解決）。 |
| `category` | `string` | 任意 | `"all"` | カテゴリ絞り込み（`iphone`, `mac`, `ipad`, `watch`, `airpods`, `tv-home`, `accessories`, `all`）。 |
| `period` | `string` | 任意 | `"all"` | 新学期学割キャンペーン等の期間区分フィルタ（`all`: 全対象モデル / `latest`: 通期および3月発売後追加の最新世代 / `early`: 期間前半 1/29〜3/3 対象の旧世代）。 |
| `sort` | `string` | 任意 | `"return_rate"` | 並び替え順（`return_rate`: 還元率・実質割引率が高い順 / `gift_card`: 還元額が大きい順 / `effective_price`: 実質価格が安い順 / `total_savings`: 通常定価からの総お得額が大きい順）。 |
| `affiliate` | `string` | 任意 | キーの `link_mode` | リンク出力モードの上書き（`default` \| `raw`）。 |

---

### 6.7 `GET /api/v1/edu-pricing` — Apple学生・教職員向けストア（通年学割）日米価格・比較取得

Apple 学生・教職員向けストア（`/jp-edu/` および `/en-edu/`）の対象となる現行全31モデル（Mac 17機種・iPad 6機種・新規学割対象に追加された Apple Watch 3機種［年1台購入制限］・対象アクセサリ 5機種）について、日本（`JPY`・税込）および米国（`USD`・税抜）の通常定価・学割価格・割引額・割引率を一括取得します。`currency=JPY`（既定）時は、Apple認定整備済品在庫最安および中古最安との比較判定（`bestOption`）も同時に返却します。

#### クエリパラメータ

| パラメータ名 | 型 | 必須 | デフォルト | 説明 |
| :--- | :--- | :---: | :--- | :--- |
| `category` | `string` | 任意 | `"all"` | カテゴリ絞り込み（`mac`, `ipad`, `watch`, `accessories`, `all`）。 |
| `currency` | `string` | 任意 | `"JPY"` | 基準通貨・市場（`JPY`: 日本の学生・教職員向けストア税込円価格＋整備済品/中古比較 / `USD`: 米国の Apple Education Store 税抜ドル価格。`?lang=en` 指定時も `USD` になります）。 |
| `sort` | `string` | 任意 | `"discount_rate"` | 並び替え順（`discount_rate`: 割引率が高い順 / `savings`: 割引額が大きい順 / `edu_price`: 学割価格が安い順）。 |
| `recentlyAdded` | `string` | 任意 | `"false"` | `"true"`（または `"1"`）指定時は、最近新たに学割対象へ追加されたモデル（Apple Watch SE 3 / Series 12 / Ultra 4 等）のみを抽出します。 |
| `affiliate` | `string` | 任意 | キーの `link_mode` | リンク出力モードの上書き（`default` \| `raw`）。 |

---

## 7. エラーレスポンス仕様・エラーコード一覧

すべての `/api/v1/*` エンドポイントは、エラー発生時に適切な HTTP ステータスコード、`Cache-Control: no-store`、および以下の共通 JSON 形式で応答します。

### 共通エラーJSON形式

```json
{
  "error": {
    "code": "INVALID_API_KEY",
    "message": "無効なAPIキーです。開発者コンソール（/developers/）で発行した有効なキーを指定してください。"
  }
}
```

※ `RATE_LIMIT_EXCEEDED`（HTTP `429`）の場合のみ、`error` オブジェクト内に `"limit"`（数値）および `"resetAt"`（ISO 8601 日時文字列）が追加され、HTTPヘッダーに `Retry-After` が付与されます。

### 全エラーコード一覧

| エラーコード (`error.code`) | HTTPステータス | 発生原因 | 対処法 |
| :--- | :---: | :--- | :--- |
| `MISSING_API_KEY` | `401 Unauthorized` | リクエストヘッダーに APIキーが含まれていない。 | `Authorization: Bearer apa_live_...` または `X-API-Key: apa_live_...` ヘッダーを付与してください。 |
| `INVALID_API_KEY` | `401 Unauthorized` | 指定されたAPIキーが存在しない（ハッシュ不一致）。 | キー文字列の余分な空白・改行やタイプミスがないか、`/developers/` で発行した有効なキーか確認してください。 |
| `REVOKED_API_KEY` | `401 Unauthorized` | 指定されたAPIキーは既に失効（Revoke）または再発行により無効化されている。 | 開発者コンソールで新しいAPIキーを発行し、環境変数を差し替えてください。 |
| `MEMBER_ACCESS_REVOKED` | `403 Forbidden` | APIキー所有者のメンバー登録が無効化・削除されている。 | アカウントの利用権限が停止されています。必要に応じて運営者へお問い合わせください。 |
| `MISSING_PRODUCT_ID` | `400 Bad Request` | `/api/v1/products/:id` で製品IDパスが空になっている。 | `/api/v1/products/iphone-16` のように対象モデルのID・スラッグ・Identifierを指定してください。 |
| `MISSING_QUERY_PARAMS` | `400 Bad Request` | `/api/v1/used-price` で `id`（`productId`）と `q`（`productName`）のいずれも指定されていない。 | `?id=iphone-16&storage=128GB` または `?q=iPhone+16+128GB` のいずれかを指定してください。 |
| `PRODUCT_NOT_FOUND` | `404 Not Found` | `/api/v1/products/:id` で指定された `:id` に一致する製品がカタログに存在しない。 | まず `GET /api/v1/products` で利用可能な製品 `id` や `identifier` を確認してください。 |
| `CAMPAIGN_NOT_FOUND` | `404 Not Found` | `/api/v1/campaigns?id=...` で存在しないキャンペーンIDが指定された。 | 引数なしで `GET /api/v1/campaigns` を呼び出し、`meta.availableCampaignIds`（`hatsuuri-2027`, `shingakki-2026`, `hatsuuri-2026`）を確認してください。 |
| `RATE_LIMIT_EXCEEDED` | `429 Too Many Requests` | 1分あたりのリクエスト上限（`user`: 60 req/min, `admin`: 300 req/min）を超過した。 | レスポンスの `Retry-After` ヘッダー秒数だけ待機してからリトライするか、クライアント側でキャッシュを設けてください。 |
| `SERVICE_UNAVAILABLE` | `503 Service Unavailable` | サーバー環境で Cloudflare D1 バインディング（`DB`）が構成されていない、または一時的なDB障害。 | 時間をおいて再試行してください（セルフホスト時は `wrangler.toml` の D1 バインディング設定を確認してください）。 |

---

## 8. 実装コードサンプル（curl / TypeScript / Python）

> 以下のサンプルコード内の `apa_live_0123456789abcdef0123456789abcdef0123456789abcdef` や独自アフィリエイトIDはすべてダミー値です。ご自身の環境変数（`APPLE_PRICE_ATLAS_API_KEY` 等）に置き換えてご利用ください。

### 8.1 `curl` でのリクエスト例

```bash
# 環境変数にAPIキーをセット
export APA_API_KEY="apa_live_0123456789abcdef0123456789abcdef0123456789abcdef"

# 1) M4 チップ搭載の現行 Mac 一覧を取得
curl -sS "https://apple.azarin.me/api/v1/products?category=mac&q=M4&discontinued=false" \
  -H "Authorization: Bearer ${APA_API_KEY}" | jq .

# 2) iPhone 16 の完全詳細スペック・4キャリア実質負担・為替分析を取得
curl -sS "https://apple.azarin.me/api/v1/products/iphone-16" \
  -H "Authorization: Bearer ${APA_API_KEY}" | jq .

# 3) Apple Watch Series 10（チタニウムケース・42mm）の中古ショップ最安在庫を正規化済み直リンク（raw）で取得
curl -sS "https://apple.azarin.me/api/v1/used-price?id=watch-s10&storage=42mm&caseMaterial=titanium&limit=5&affiliate=raw" \
  -H "Authorization: Bearer ${APA_API_KEY}" | jq .

# 4) Apple認定整備済品の現在庫（Macカテゴリ）とレスポンスヘッダーを確認
curl -i "https://apple.azarin.me/api/v1/refurbished?category=mac" \
  -H "Authorization: Bearer ${APA_API_KEY}"
```

### 8.2 JavaScript / TypeScript（`fetch` + `?affiliate=raw` からの独自アフィリエイト変換例）

`?affiliate=raw` でクリーンな正規化済み直リンクを受け取り、呼び出し側で **独自のアフィリエイトリンク（自身のもしもアフィリエイトIDやAmazonアソシエイトタグ）へ自動変換** する実践スニペットです。

```typescript
const API_BASE = 'https://apple.azarin.me/api/v1';
const API_KEY = process.env.APPLE_PRICE_ATLAS_API_KEY ?? 'apa_live_0123456789abcdef0123456789abcdef0123456789abcdef';

// 利用者自身の独自アフィリエイトID設定（ダミー値）
const MY_AFFILIATE_CONFIG = {
  moshimoRakutenAid: process.env.MY_MOSHIMO_RAKUTEN_AID ?? 'your_rakuten_aid_here',
  moshimoYahooAid: process.env.MY_MOSHIMO_YAHOO_AID ?? 'your_yahoo_aid_here',
  amazonAssociateTag: process.env.MY_AMAZON_TAG ?? 'yourtag-22',
};

/**
 * APIから ?affiliate=raw で取得した正規化済み直リンクを、自社アフィリエイトURLへ変換するヘルパー
 */
function toMyAffiliateUrl(cleanDirectUrl: string): string {
  const u = new URL(cleanDirectUrl);
  const host = u.hostname.toLowerCase();

  // 楽天市場 -> 自身のもしもアフィリエイトリンクへ変換
  if (host.endsWith('rakuten.co.jp') && MY_AFFILIATE_CONFIG.moshimoRakutenAid) {
    return (
      `https://af.moshimo.com/af/c/click?a_id=${encodeURIComponent(MY_AFFILIATE_CONFIG.moshimoRakutenAid)}` +
      `&p_id=54&pc_id=54&pl_id=27059&url=${encodeURIComponent(cleanDirectUrl)}`
    );
  }

  // Yahoo!ショッピング -> 自身のもしもアフィリエイトリンクへ変換
  if (host.endsWith('yahoo.co.jp') && MY_AFFILIATE_CONFIG.moshimoYahooAid) {
    return (
      `https://af.moshimo.com/af/c/click?a_id=${encodeURIComponent(MY_AFFILIATE_CONFIG.moshimoYahooAid)}` +
      `&p_id=1225&pc_id=1925&pl_id=27061&url=${encodeURIComponent(cleanDirectUrl)}`
    );
  }

  // Amazon.co.jp -> 自身のAmazonアソシエイト tag を付与
  if (host.endsWith('amazon.co.jp') && MY_AFFILIATE_CONFIG.amazonAssociateTag) {
    u.searchParams.set('tag', MY_AFFILIATE_CONFIG.amazonAssociateTag);
    return u.toString();
  }

  return cleanDirectUrl;
}

interface UsedOffer {
  platform: 'rakuten' | 'yahoo';
  price: number;
  title: string;
  shopName: string;
  conditionRank: string;
  simFree: boolean;
  url: string;
}

async function fetchUsedOffersWithMyLinks(productId: string, storage: string) {
  const endpoint = new URL(`${API_BASE}/used-price`);
  endpoint.searchParams.set('id', productId);
  endpoint.searchParams.set('storage', storage);
  endpoint.searchParams.set('limit', '10');
  endpoint.searchParams.set('affiliate', 'raw'); // 正規化済み直リンクを要求

  const res = await fetch(endpoint, {
    headers: {
      Authorization: `Bearer ${API_KEY}`,
    },
  });

  if (res.status === 429) {
    const retryAfter = Number(res.headers.get('Retry-After') ?? '60');
    throw new Error(`Rate limit exceeded. Retry after ${retryAfter}s.`);
  }

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(`API Error (${res.status}): ${JSON.stringify(errBody)}`);
  }

  const data = await res.json();
  const offers: UsedOffer[] = (data.offers ?? []).map((offer: UsedOffer) => ({
    ...offer,
    url: toMyAffiliateUrl(offer.url),
  }));

  return {
    productName: data.productName as string,
    storage: data.storage as string,
    cacheStatus: res.headers.get('X-Cache'),
    lowestPrice: data.usedPricing?.lowestPrice ?? null,
    offers,
    amazonSearchUrl: data.amazonSearchUrl ? toMyAffiliateUrl(data.amazonSearchUrl) : null,
  };
}

// 実行例
fetchUsedOffersWithMyLinks('iphone-16', '128GB')
  .then((result) => console.log(result))
  .catch((err) => console.error(err));
```

### 8.3 Python での取得例

標準ライブラリのみ（追加パッケージ不要）でも、`requests` ライブラリでもそのまま動作します。以下は `requests` を用いたレート制限ハンドリング付きの実用サンプルです。

```python
import os
import time
import requests

API_BASE = "https://apple.azarin.me/api/v1"
API_KEY = os.environ.get(
    "APPLE_PRICE_ATLAS_API_KEY",
    "apa_live_0123456789abcdef0123456789abcdef0123456789abcdef",
)


def apa_get(path: str, params: dict | None = None) -> dict:
    """Apple Price Atlas REST API v1 共通GETクライアント（429自動リトライ対応）"""
    url = f"{API_BASE}/{path.lstrip('/')}"
    headers = {
        "Authorization": f"Bearer {API_KEY}",
        "Accept": "application/json",
    }

    response = requests.get(url, headers=headers, params=params, timeout=15)

    # レート制限超過時は Retry-After 秒待機して1回自動リトライ
    if response.status_code == 429:
        retry_after = int(response.headers.get("Retry-After", "5"))
        time.sleep(retry_after)
        response = requests.get(url, headers=headers, params=params, timeout=15)

    response.raise_for_status()
    return response.json()


if __name__ == "__main__":
    # 1. iPhone 16 の詳細スペックと4キャリア実質負担額を取得
    detail = apa_get("/products/iphone-16", params={"affiliate": "raw"})
    product = detail["product"]
    sku_128 = product["skus"][0]

    print(f"モデル名: {product['name']} ({product['specSheet']['flat']['soc']})")
    print(f"Apple Store 一括価格: ¥{sku_128['carrierComparison']['apple']['currentPrice']:,}")

    for carrier_id in ("docomo", "au", "softbank", "rakuten"):
        c = sku_128["carrierComparison"].get(carrier_id)
        if c:
            eff = c["effectivePrices"]
            print(
                f"  {carrier_id}: 一括 ¥{eff['bulk']:,} / "
                f"2年返却(MNP併用) ¥{eff['return2YrWithMnp']:,}"
            )

    # 2. Apple認定整備済品（iPadカテゴリ）の現在庫を取得
    refurb = apa_get("/refurbished", params={"category": "ipad", "affiliate": "raw"})
    print(f"\n整備済iPad 在庫件数: {refurb['meta']['totalCount']}件 (Cache: {refurb['meta']['cache']})")
    for item in refurb["items"][:5]:
        print(
            f"  - {item['title']}: ¥{item['refurbishedPrice']:,} "
            f"(定価比 -{item['discountPercent']}% / {item['url']})"
        )
```

---

## 9. 公式リモート MCP サーバー（`POST /api/mcp`）連携リファレンス

Apple Price Atlas は、**OAuth 2.1（Authorization Code + PKCE `S256` / 動的クライアント登録 RFC 7591 / メタデータディスカバリ RFC 8414 & RFC 9728）** および既存の API キー（`apa_live_...`）の両方に対応した公式リモート **MCP（Model Context Protocol）サーバーエンドポイント** を提供しています。Google Gemini App（Connected Apps Platform）・Claude Web・Antigravity・Cursor・Claude Code 等から URL 入力のみ（または API キー直接指定）で即座に接続できます。

### 9.1 エンドポイント基本仕様・プロトコル概要

| 項目 | 仕様 |
| :--- | :--- |
| **エンドポイント URL** | `POST https://apple.azarin.me/api/mcp`（クエリ `?affiliate=default\|raw` によるリンクモード一時上書き対応） |
| **トランスポート方式** | **ステートレス Streamable HTTP**（JSON-RPC 2.0 単一オブジェクトおよびバッチ配列対応） |
| **対応プロトコルバージョン** | `2025-06-18` / `2025-03-26`（それ以外のバージョン要求時は `2025-03-26` でネゴシエーション） |
| **サーバー情報 (`serverInfo`)** | `{ "name": "apple-price-atlas", "version": "1.0.0" }` |
| **認証方式** | • **リモート OAuth 2.1**：`Authorization: Bearer apa_oat_...`（PKCE `S256`・RFC 7591 自動登録・有効期限30日 / リフレッシュトークン `apa_ort_...` 180日ローテーション対応）<br>• **API キー直接指定**：REST API v1 と完全共通（`Authorization: Bearer apa_live_...` または `X-API-Key: apa_live_...`）<br>• 未認証時は `401 Unauthorized` と共に `WWW-Authenticate: Bearer realm="apple-price-atlas", resource_metadata="https://apple.azarin.me/.well-known/oauth-protected-resource"` を返却 |
| **OAuth ディスカバリ / エンドポイント** | • Protected Resource Metadata (RFC 9728): `/.well-known/oauth-protected-resource`<br>• Authorization Server Metadata (RFC 8414 / OIDC): `/.well-known/oauth-authorization-server`, `/.well-known/openid-configuration`<br>• OAuth 2.1 エンドポイント: `POST /api/oauth/register`, `GET/POST /api/oauth/authorize`, `POST /api/oauth/token`, `POST /api/oauth/revoke` |
| **HTTPメソッド挙動** | • `POST`: JSON-RPC 2.0 リクエスト処理（`id` を持たない `notifications/*` 通知はボディなし `202 Accepted`）<br>• `OPTIONS`: CORS プリフライト応答（`204 No Content`）<br>• `GET` / `DELETE`: ステートレス仕様に従い CORS ヘッダー付き `405 Method Not Allowed` を返却 |
| **リンク出力モード連動** | 全ツールの返却データ内コマース URL（楽天市場・Yahoo!ショッピング・Amazon.co.jp）は、紐づく API キー（OAuth 連携キー含む）の `link_mode`（`default` / `direct`→`raw`）または `?affiliate=` クエリに従って自動変換されます（Apple 公式 URL は非改変）。 |

### 9.2 クォータ消費・レート制限ルール（`tools/call` のみ消費）

AI クライアント起動時のハンドシェイクやツール定義取得でレート制限枠やリクエスト数が無駄に消費されないよう、**API キー検証とクォータ消費が分離**されています。

| JSON-RPC メソッド | API キー検証（未認証時 `401`/`403`） | レート制限枠（`rate_limits`）＆累計利用数（`request_count`） |
| :--- | :---: | :--- |
| `initialize` | 実施 | **消費しない（`consumeQuota: false`）** |
| `notifications/initialized`（他 `notifications/*`） | 実施 | **消費しない（`consumeQuota: false`）** |
| `ping` | 実施 | **消費しない（`consumeQuota: false`）** |
| `tools/list` | 実施 | **消費しない（`consumeQuota: false`）** |
| **`tools/call`**（バッチ内に1件以上含む場合） | 実施 | **消費する（`consumeQuota: true`）**<br>`user`: 60 req/min / `admin`: 300 req/min / `owner`: 無制限（超過時は HTTP `429`） |

### 9.3 クライアント接続方法・設定 JSON 例

#### A. リモート OAuth 2.1 接続（Google Gemini App / Claude Web / Antigravity 等）

OAuth 2.1 動的クライアント登録（RFC 7591）およびメタデータディスカバリ（RFC 8414 / RFC 9728）に対応しているクライアントでは、設定ファイルの編集や事前キー入力なしで URL のみから接続できます。

1. クライアントのカスタム MCP / Connected App 追加画面で以下を入力します：
   - **MCP Server URL**：`https://apple.azarin.me/api/mcp`
   - **Client ID / Client Secret**：**空欄**（自動検出・動的クライアント登録により自動発行されます）
2. 自動的に開く認可画面で、以下のいずれかの方法で許可します：
   - **方法1（推奨）**：リンク出力モード（`標準出力 / default` または `直リンク / direct`）を選択し、**「Cloudflare Access で認可する」** をクリック（承認済みメンバーのメールアドレスでワンクリック連携）。
   - **方法2**：発行済みの API キー（`apa_live_...`）を入力して認可。
3. 連携完了後、開発者コンソール（`https://apple.azarin.me/developers/`）のキー一覧に `OAuth` バッジ付きで表示され、手動キーと同様に**利用回数確認・リンク出力モード切替・強制失効（Revoke）**をいつでも行えます。

#### B. Streamable HTTP 直結（API キー直接指定：Antigravity / Cursor / Claude Code 等）

開発者コンソールのキー発行直後バナー、または「APIリファレンス・テスト」タブから自分の API キーを埋め込んだ設定 JSON をワンクリックでコピーできます。

```json
{
  "mcpServers": {
    "apple-price-atlas": {
      "url": "https://apple.azarin.me/api/mcp",
      "headers": {
        "Authorization": "Bearer apa_live_your_api_key_here"
      }
    }
  }
}
```

#### C. `mcp-remote` ブリッジ経由（Claude Desktop 等のローカル `stdio` 専用クライアント向け）

ローカル標準入出力（`stdio`）のみに対応するクライアントからは、`npx mcp-remote` を経由して接続できます。

```json
{
  "mcpServers": {
    "apple-price-atlas": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "https://apple.azarin.me/api/mcp",
        "--header",
        "Authorization: Bearer apa_live_your_api_key_here"
      ]
    }
  }
}
```

### 9.4 提供ツール一覧（全9ツール）とパラメータ概要

すべてのツールは AI のコンテキストウィンドウを圧迫しないよう要点フィールドへ最適化されており、引数不備や対象製品未検出時にはプロトコルエラーではなく自己修正用ヒント付きの `{ isError: true, content: [...] }` を返します。また、Appleの初売り2027開催終了前（`phase !== 'ended'`）は既存の `search_products`・`get_product_detail`・`compare_products`・`search_by_budget` の対象製品レスポンスにも `newYearSale` 還元情報が自動付与されます。

| ツール名 | 概要 | パラメータ |
| :--- | :--- | :--- |
| **`search_products`** | 全8カテゴリ（歴代〜現行モデル）をキーワード・カテゴリ・販売状況で検索し、製品ID・名称・発売日・主要SoC・現行直販最安価格・中古最安サマリの一覧を返す。 | • `category` *(任意 string)*: `iphone`, `ipad`, `mac`, `watch`, `vision`, `airpods`, `tv-home`, `accessories`, `all`<br>• `query` *(任意 string)*: スペース区切りAND検索語（製品名・SoC・A番号・J/A型番 等）<br>• `discontinued` *(任意 boolean)*: `false`=現行のみ / `true`=終売のみ<br>• `hatsuuriOnly` *(任意 boolean)*: `true`=Appleの初売り2027対象33機種のみ<br>• `limit` *(任意 int)*: 既定 `20`（最大 `100`）<br>• `offset` *(任意 int)*: 既定 `0` |
| **`get_product_detail`** | 単一モデルの32項目以上の詳細スペック（`specSheet`）、SKU別直販価格・価格改定履歴、為替分析、4大キャリア実質負担額、中古・認定整備済品サマリを返す。 | • `productId` *(**必須** string)*: 製品ID・製品名・内部識別子（例: `"iphone-16"`, `"watch-s10"`）<br>• `storage` *(任意 string)*: 特定容量・SKUラベル・型番への絞り込み（例: `"128GB"`, `"42mm"`） |
| **`get_used_prices`** | 指定モデル・容量（または検索キーワード）のリアルタイム中古・未使用品ショップ横断在庫と最安ランキングを返す（10分エッジキャッシュ＋事前収集補完対応）。 | • `productId` *(任意 string)*: 製品IDまたは製品名<br>• `storage` *(任意 string)*: 容量・SKU指定（例: `"128GB"`, `"256GB"`）<br>• `query` *(条件付き必須 string)*: 自由検索語（`productId` 未指定時は必須）<br>• `limit` *(任意 int)*: 既定 `15`（最大 `50`） |
| **`get_refurbished_stock`** | Apple 認定整備済品の最新在庫リスト・新品定価比の割引額・割引率・中古最安との差額を返す（15分エッジキャッシュ＋静的スナップショットフォールバック対応）。 | • `category` *(任意 string)*: カテゴリ絞り込み（`mac`, `ipad`, `iphone`, `watch`, `airpods`, `tv-home`, `accessories`, `vision`, `all`）<br>• `query` *(任意 string)*: スペース区切りAND検索語（例: `"M3"`, `"MacBook Air"`）<br>• `limit` *(任意 int)*: 既定 `20`（最大 `100`） |
| **`compare_products`** | 指定した2〜4機種のスペック差分（`differences` / `common`）および価格（Apple直販最安・中古最安・認定整備済品最安・4キャリア2年返却/MNP最安）を横並び比較する。 | • `productIds` *(**必須** string[])*: 2〜4件の製品ID配列（例: `["iphone-15", "iphone-16"]`、`"iphone-16:256GB"` 形式の容量指定も可）<br>• `onlyDifferences` *(任意 boolean)*: 既定 `true`（差異項目を `differences`、共通項目を `common` に整理）<br>• `mnp` *(任意 boolean)*: キャリア価格計算時の MNP 割引適用（既定 `true`） |
| **`search_by_budget`** | 上限予算（円）と購入条件から、フロントエンド共通の性能スコア（`computePerformanceScore`）順・同点時は価格の安い順で上位候補と最安購入ルート・URLを返す。 | • `maxBudgetJpy` *(**必須** number)*: 税込上限予算（円、例: `100000`）<br>• `category` *(任意 string)*: 既定 `"all"`<br>• `includeUsed` *(任意 boolean)*: 中古・未使用品を含める（既定 `true`）<br>• `onlyNew` *(任意 boolean)*: Apple直販現行新品のみに限定（既定 `false`）<br>• `includeCarrierProgram` *(任意 boolean)*: キャリア2年返却実質額を含める（既定 `false`）<br>• `mnp` *(任意 boolean)*: キャリア返却の MNP 割引適用（既定 `true`）<br>• `limit` *(任意 int)*: 既定 `12`（最大 `30`） |
| **`get_new_year_sale`** | 【期間限定】「Appleの初売り 2027」（1/2〜1/5）対象全33モデルの直販価格・ギフトカード還元額・初売り実質目安・認定整備済品在庫最安・中古最安・最安ルート判定（`bestOption`）・カタログ外対象4品目・主な対象外13モデルを一括取得する（終了後もアーカイブ応答）。 | • `category` *(任意 string)*: `all`, `iphone`, `mac`, `ipad`, `watch`, `airpods`, `tv-home`, `accessories`<br>• `sortBy` *(任意 string)*: `"return_rate"`（還元率順・既定）\| `"gift_card"`（還元額順）\| `"effective_price"`（実質目安安い順） |
| **`get_sale_campaign`** | 歴代セール・新学期学割キャンペーン（`"hatsuuri-2027"`, `"shingakki-2026"`, `"hatsuuri-2026"`）の一覧またはキャンペーン別の対象モデル・当時定価/学割価格・ギフトカード還元額・実質価格を取得する。年度やセール種別をまたいだ還元額・実質価格比較に最適。 | • `campaignId` *(任意 string)*: `"list"`（全キャンペーン一覧・既定）\| `"hatsuuri-2027"` \| `"shingakki-2026"` \| `"hatsuuri-2026"`（`gakusei-2026` 等のエイリアス可）<br>• `category` *(任意 string)*: `all`, `iphone`, `mac`, `ipad`, `watch`, `airpods`, `tv-home`, `accessories`<br>• `period` *(任意 string)*: `"all"`（既定）\| `"latest"`（通期＋3月追加最新世代）\| `"early"`（前半旧世代）<br>• `sortBy` *(任意 string)*: `"return_rate"`（既定）\| `"gift_card"` \| `"effective_price"` \| `"total_savings"` |
| **`get_edu_pricing`** | Apple 学生・教職員向けストア（通年学割）対象の現行全31モデル（Mac 17機種・iPad 6機種・新規追加された Apple Watch 3機種［年1台制限］・対象アクセサリ 5機種）の日米学割価格・割引率、およびJPY時の認定整備済品・中古最安との損得比較（`bestOption`）を一括取得する。 | • `category` *(任意 string)*: `all`, `mac`, `ipad`, `watch`, `accessories`<br>• `currency` *(任意 string)*: `"JPY"`（日本・既定）\| `"USD"`（米国）<br>• `sortBy` *(任意 string)*: `"discount_rate"`（既定）\| `"savings"` \| `"edu_price"`<br>• `recentlyAddedOnly` *(任意 boolean)*: `true`=新規学割追加モデル（Apple Watch等）のみ抽出 |

---

## 10. 利用規約・プライバシーポリシー

Apple Price Atlas API および開発者コンソールのご利用にあたっては、以下の規約およびプライバシーポリシーが適用されます。

- **API利用規約**：[https://apple.azarin.me/terms/?section=api](https://apple.azarin.me/terms/?section=api)
- **リンク出力仕様規約（アフィリエイトリンク・直リンクモード）**：[https://apple.azarin.me/terms/?section=affiliate](https://apple.azarin.me/terms/?section=affiliate)
- **プライバシーポリシー（API・開発者コンソールにおける情報取扱い）**：[https://apple.azarin.me/privacy/?section=api](https://apple.azarin.me/privacy/?section=api)
