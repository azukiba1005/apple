# Apple Price Atlas

[English Ver](./README_en.md) | 📘 [公開REST API・APIキー仕様書 (API.md)](./API.md)

**歴代Apple製品のスペック・キャリア価格・中古相場・価格改定の完全比較データベース ＆ 公開REST API基盤**

[![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-Build-646CFF?logo=vite&logoColor=white)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-UI-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Pages_%26_Workers_%26_D1-F38020?logo=cloudflare&logoColor=white)](https://pages.cloudflare.com/)
[![GitHub Actions](https://img.shields.io/badge/GitHub_Actions-Automation-2088FF?logo=githubactions&logoColor=white)](https://github.com/features/actions)
[![License](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)

🔗 **ウェブサイトはこちら** [https://apple.azarin.me](https://apple.azarin.me)  
🔑 **開発者コンソール・API利用申請** [https://apple.azarin.me/developers/](https://apple.azarin.me/developers/)

---

## 概要・開発背景

Apple製品（iPhone / iPad / Mac / Apple Watch / AirPods / TV & Home / アクセサリ / Apple Vision Pro）を購入・比較する際、「Apple Store直販の新品定価」「主要4キャリアの実質負担額（2年返却・MNP割引）」「Apple認定整備済品の在庫」「中古・未使用品の市場最安値」「発売時の為替レート推移」はそれぞれ別々のサイトに分散しています。さらに、「同じUSB-C端子でも転送速度が480Mbpsか10Gbpsか」「日本国内版で物理SIMが入るかeSIM専用か」「Apple Watchのケース素材（アルミニウム / チタニウム / ステンレス）ごとの価格差」「Intel Macの正式CPU/GPU型番」といった実用上の重要なスペック差が一覧しづらいという課題がありました。

**Apple Price Atlas** は、これらすべての価格情報と全8グループ・61項目におよぶ詳細スペックを1つの画面に統合し、今どのモデルをどのルートで買うのが最も合理的かを瞬時に判断できるオールインワン比較プラットフォームです。さらに、外部サービスやツールから全データを利用できる **公開REST API（v1）** を提供しています。

---

## 主な機能

### 1. モデル横断比較（全8カテゴリ詳細スペック ＆ 4キャリア価格）
- **全8カテゴリ・400モデル以上・全8グループ（61項目）の詳細スペック比較**:
  - 対応カテゴリ：**iPhone / iPad / Mac / Apple Watch / AirPods / TV & Home（Apple TV・HomePod）/ アクセサリ（AirTag・Apple Pencil・Studio Display・Pro Display XDR 等）/ Vision（Apple Vision Pro）**。
  - AppleDB由来の内部仕様（内部識別子・モデル番号・ボードID・製造プロセス）と独自整備した実用スペック辞書を統合。Apple Silicon搭載機の `SoC` と Intel / PowerPC Mac 等の正式 `CPU` / `GPU` 型番の分離表示、TV & Home専用の音響・スマートホーム仕様（Thread / Matter・温湿度センサー）、アクセサリ専用仕様（UWB精密探索・Apple Pencilホバー/筆圧・Thunderbolt給電W数）まで網羅。
  - **SKUバリアント比較**: Apple Watchのケース素材別比較（アルミニウム / チタニウム / ステンレススチール等）、AirTag複数個パックの1個あたり単価自動算出、Studio Display / iPad Pro のガラス仕様（標準ガラス / Nano-textureガラス）別比較に対応。
- **キャリア実質負担・MNP割引シミュレーション**: Apple Store直販および主要4キャリア（docomo / au / SoftBank / 楽天モバイル）の「一括価格」「2年返却（実質負担額）」「MNP/新規割引」をワンタップで切り替え、最安ルートを自動ハイライト。
- **差分フィルター ＆ 非該当項目の自動最適化**: 比較中のモデル間で違いがある行だけを抽出する「差分のみ表示」や、比較対象すべてで非該当となる項目（Mac比較時のSIM仕様など）を自動で隠すスマートテーブル機能を搭載。
- **予算から逆算検索**: 予算上限や条件を指定して、新品・中古・2年返却それぞれの枠内で狙える最適モデルを逆引き。
- **日英バイリンガル（JPY / 米国USD）・学生・教職員向けストア（学割）URL切替 ＆ イベント自動ハブ**:
  - Apple公式サイトに倣った URL プレフィックス（`/` 日本語・通常、`/en/` 英語・米国USD基準、`/jp-edu/` 日本語・学割ストア、`/en-edu/` 英語・米国学割USD基準）に全ビューで対応。学割モード時は Mac・iPad・**新規学割対象に追加された Apple Watch（年1台購入制限）**・対象アクセサリ（Apple Pencil / Studio Display 等）の現行31機種へ自動最適化。
  - `/event/` アクセス時は、セール開催前予告・開催中であれば該当イベントページへ自動リダイレクトし、オフシーズン時は「現在イベント開催中ではありません」と歴代セール・新学期学割アーカイブ導線を表示。

### 2. 下取り・買い替え追い金シミュレーター
- 現在使用している機種・容量と売却ルート（フリマ出品 / 中古買取店舗 / Apple公式下取り）を選択するだけで、比較中の各モデルへ乗り換えた際の「実質追い金」と「スペック進化点」をリアルタイムに算出。

### 3. 中古・未使用品ショップ横断比較（リアルタイム取得）
- **ハイブリッド在庫検索エンジン**: モール横断で現在出品されている中古・未使用品の在庫リストを安い順でリアルタイムに取得。
- **厳密タイトル検証フィルタ**: 独自の正規表現クレンジングにより、ケース・フィルム・互換パーツ・ジャンク品・別容量・別モデル（Pro / Max / mini / Plus 等の誤混入）を自動除外。商品タイトルから「状態ランク（未使用品 / Aランク / Bランク / Cランク）」および「SIMフリー有無」を自動判定。
- **リセール残価率の可視化**: 新品定価（終売モデルは最終定価）に対する現在の中古最安値の残価率・価格差を自動計算。

### 4. Apple認定整備済品リアルタイム比較
- Apple公式の認定整備済製品データおよびフィードから現在の実在庫・価格をリアルタイム取得。
- 製品カタログと自動名寄せ（マッチング）を行い、「新品定価からの割引額・割引率」と「現在の中古市場最安値との差額」を横並びで比較。

### 5. 価格タイムライン ＆ 発売時×為替レート分析
- 歴代モデルの日本国内における価格改定（為替変動に伴う値上げ・新機種登場時の値下げ）の履歴をタイムラインで可視化。
- 米国発売価格（USD）に対する当時の実勢為替レートとApple設定レート（Appleレート）の乖離を分析。

### 6. マルチフォーマット出力・共有
- 比較カードおよびスペック表の **画像保存（PNG）**・**クリップボードへの画像コピー** に対応。
- 比較状態を保持した共有URL発行、X（旧Twitter）への直接ポスト、**Excel / Markdown / CSV** 形式でのデータエクスポートに対応。

### 7. 公開REST API (v1)・公式リモート MCP ＆ 開発者コンソール
- **外部連携用 JSON API (`/api/v1/*`)**: 全製品カタログ検索（`/products`）、単一モデルの完全スペック・4キャリア価格・学割価格・為替分析取得（`/products/:id`）、学生・教職員向けストア通年学割の日米価格＆比較取得（`/edu-pricing`）、リアルタイム中古ショップ在庫取得（`/used-price`）、Apple認定整備済品在庫取得（`/refurbished`）、Appleの初売り2027損得比較（`/new-year-sale`）、および歴代セール・新学期学割キャンペーン統合アーカイブ（`/campaigns`：初売り2027・新学期2026・初売り2026）の全7エンドポイントを提供。CORS完全対応（`Access-Control-Allow-Origin: *`）。
- **公式リモート MCP サーバー (`POST /api/mcp`)**: OAuth 2.1（PKCE `S256` + RFC 7591 動的クライアント登録）および Bearer APIキー認証に対応し、AIクライアントから全9ツール（`search_products`, `get_product_detail`, `get_used_prices`, `get_refurbished_stock`, `compare_products`, `search_by_budget`, `get_new_year_sale`, `get_sale_campaign`, `get_edu_pricing`）を直接呼び出し可能。
- **高セキュリティAPIキー ＆ 3段階ロール管理**: Web Crypto API による **SHA-256 ハッシュ値のみを Cloudflare D1 に保存**（平文キーは発行時の1回限り表示）。`owner`（無制限）/ `admin`（`300 req/min`）/ `user`（`60 req/min`）の3段階ロール別レート制限を実装。
- **アフィリエイトURL / 正規化済み直リンクの動的切り替え**: キー単位の `link_mode` またはリクエスト単位の `?affiliate=default|raw` により、運営者アフィリエイトURLと、利用者側で独自アフィリエイト変換にそのまま使えるクリーンな正規化済み直リンク（`raw`）を自在に切り替え可能。
- **Zero Trust 開発者コンソール**: Cloudflare Turnstile 保護付きの公開利用申請フォーム、Slack（Block Kit / Interactivity・Discord 切り替え/併用可）双方向ワンクリック審査連携、Resend 承認通知メール、Cloudflare Zero Trust（Access）ポリシー自動同期を統合。
- 👉 **詳細なエンドポイント仕様・認証・サンプルコードは [公開REST API・APIキー仕様書 (API.md)](./API.md) を参照してください。**

---

## UI/UX 設計思想（Apple HIG & Liquid Glass Design）

- **ソフトコントラスト・ライトモード設計**: 長時間スペック表や数字を見比べても眼精疲労（ハレーション）を起こさないよう、Apple公式サイト（`apple.com/jp`）にならった `#f5f5f7` ベースのオフホワイト配色と `tabular-nums`（等幅数字）タイポグラフィを採用。
- **Liquid Glass マテリアル**: ナビゲーションバー、スクロール追従（Sticky）ヘッダー、ボトムシートに多層スペキュラーハイライト（`inset box-shadow`）と高彩度バックドロップブラー（`backdrop-filter: blur() saturate()`）を組み合わせた光学ガラス質感を適用。
- **モバイルファーストの「2列固定比較」とネイティブ操作感**:
  - スマートフォン表示時は、横スクロールや文字潰れを一切発生させない「2列固定並列レイアウト（項目名を上段全幅・各機種の値を下段2列に配置）」へ自動変形。
  - 中古ショップ比較シートはタッチジェスチャー（下方向へのスワイプ引き下げ）による直感的な開閉に対応。

---

## システムアーキテクチャ

```mermaid
flowchart TB
    subgraph Client["Browser / External API Clients"]
        UI["Apple HIG / Liquid Glass UI\n(比較ビュー / 追い金計算 / 整備済品 / 為替分析)"]
        DevConsole["開発者コンソール (/developers/)\n(利用申請フォーム / APIキー管理 / 審査管理)"]
        ExtClient["External Apps & Scripts\n(REST API v1 Consumers)"]
    end

    subgraph Security["Zero Trust & Integrations"]
        Turnstile["Cloudflare Turnstile\n(ボット防止検証)"]
        CF_Access["Cloudflare Zero Trust Access\n(メンバー認証 / ポリシー自動同期)"]
        ChatResend["Slack (Block Kit / HMAC) & Discord & Resend\n(双方向ワンクリック審査 / 承認通知メール)"]
    end

    subgraph Edge["Cloudflare Pages & Workers (Edge Runtime)"]
        Static["Static Assets & Datasets\n(products.json / used-prices.json / refurbished.json)"]
        WebAPI["Frontend Edge APIs\n(/api/used-price, /api/refurbished)"]
        PublicV1["Public REST API v1 & Remote MCP\n(/api/v1/products*, /used-price, /refurbished, /new-year-sale, /campaigns, /api/mcp)"]
        PortalAPI["Portal & Application APIs\n(/api/apply, /api/application-status, /api/portal/*)"]
        D1[("Cloudflare D1 (SQLite)\n(allowed_users / api_keys / rate_limits / api_applications)")]
        EdgeCache[("Cloudflare Cache API\n(Edge Cache: 10〜15 min)")]
    end

    subgraph Pipeline["Data Pipeline (Node.js & GitHub Actions)"]
        BuildScript["scripts/build-products.mjs\n(全8カテゴリ統合・ビルド)"]
        SpecDict["scripts/spec-enrichment.mjs & data/specs/*\n(Apple Silicon / Intel Mac / TV & Home / アクセサリ辞書)"]
        PriceBatch["scripts/fetch-live-prices.mjs & fetch-refurbished.mjs\n(4キャリア・中古・整備済品定期更新)"]
        Catalog[("data/catalog/*.json (8 Categories)\ndata/cache/*.json")]
    end

    subgraph External["External Data Sources"]
        AppleDB["AppleDB Master Data"]
        Malls["ECモール検索 (Yahoo! API / 楽天市場)"]
        AppleRefurb["Apple 認定整備済製品ページ / RSS"]
    end

    UI --> Static
    UI --> WebAPI
    DevConsole --> Turnstile
    DevConsole --> CF_Access
    DevConsole --> PortalAPI
    ExtClient --> PublicV1

    PortalAPI <--> D1
    PortalAPI <--> CF_Access
    PortalAPI <--> ChatResend
    PublicV1 <--> D1
    PublicV1 --> Static
    PublicV1 <--> EdgeCache
    WebAPI <--> EdgeCache

    PublicV1 --> Malls
    PublicV1 --> AppleRefurb
    WebAPI --> Malls
    WebAPI --> AppleRefurb

    AppleDB --> BuildScript
    SpecDict --> BuildScript
    Catalog --> BuildScript
    PriceBatch --> Catalog
    BuildScript --> Static
```

### 技術的なこだわり
1. **ビルド時データ統合とエッジAPIのハイブリッド構成**
   - 基礎スペックやカタログ構造はビルド時に `appledb-main.json` と全8カテゴリ対応のスペック補完辞書（`data/specs/*.mjs`）をマージして静的JSON（`products.json`）へコンパイルし、初期表示を高速化。
   - 一方で変動の激しい「中古ショップ別の出品在庫」や「Apple認定整備済品の在庫」は Cloudflare Pages Functions（Workers）からオンデマンドで取得するハイブリッド設計を採用。
2. **Cloudflare D1 × Zero Trust Access によるセキュアな公開API基盤**
   - APIキーは Web Crypto API による SHA-256 ハッシュ値のみを Cloudflare D1 に保存し、平文キーをDBに残さないゼロ知識設計を採用。
   - 利用申請時の Turnstile 検証から、Slack Block Kit インタラクティブボタン（HMAC-SHA256署名検証 + `waitUntil` 非同期処理、Discord との切り替え・併用可）またはWeb管理画面でのワンクリック承認、Cloudflare Access ポリシーへのリアルタイム同期、Resend による承認通知メール送信までをサーバーレスで完結。
3. **Cloudflare Cache API によるエッジキャッシュ制御**
   - 中古在庫検索（10分間：`s-maxage=600`）および認定整備済品取得（15分間：`s-maxage=900`）において正規化したクエリ単位でエッジキャッシュを適用。URL変換前のベース結果をキャッシュし、返却直前に `affiliateMode`（`default` / `raw`）を適用することで、安全なキャッシュ共有とミリ秒単位の応答を両立。
4. **堅牢なリンク正規化・出し分けエンジン**
   - 各モールの商品URL・検索URLを変換する際、既存ラップURLの多段展開・計測パラメータ除去・二重URLエンコード防止チェック（`scripts/lib/moshimo.mjs` / `src/utils/moshimo.ts`）を一元化し、iOS Safari等でのリダイレクトエラーを防止するとともに、API利用者向けの純粋な正規化済み直リンク出力に対応。

---

## ディレクトリ構成

```text
├── API.md                       # 公開REST API (v1)・APIキー仕様書（日本語版）
├── API_en.md                    # 公開REST API (v1)・APIキー仕様書（英語版）
├── README.md                    # プロジェクト概要（日本語版）
├── README_en.md                 # プロジェクト概要（英語版）
├── .dev.vars.example            # Cloudflare Pages / Wrangler ローカル開発用シークレット設定例
├── wrangler.toml                # Cloudflare Pages / Workers / D1 バインディング設定
├── .github/
│   └── workflows/
│       └── update-prices.yml    # 定期価格取得・データ更新ワークフロー
├── data/
│   ├── catalog/                 # 全8カテゴリの製品カタログJSON (iphone, ipad, mac, watch, airpods, tv-home, accessories, vision)
│   ├── specs/                   # カテゴリ・チップ別の実用スペック補完辞書 (chips, intel-mac, iphone, ipad, mac, watch-airpods, tv-home-accessories)
│   ├── cache/                   # AppleDBマスター・為替・価格・整備済品キャッシュJSON
│   └── presets.mjs              # 比較プリセット定義
├── functions/
│   ├── _middleware.js           # グローバルメンテナンス制御ミドルウェア (/api/* 自動バイパス)
│   └── api/
│       ├── v1/                  # 公開REST API (v1) エンドポイント
│       │   ├── products/        # GET /api/v1/products & GET /api/v1/products/:id
│       │   ├── edu-pricing.js   # GET /api/v1/edu-pricing (通年学割31機種 日米価格・比較)
│       │   ├── new-year-sale.js # GET /api/v1/new-year-sale (初売り2027 損得比較・アーカイブ)
│       │   ├── campaigns.js     # GET /api/v1/campaigns (初売り2027・新学期2026・初売り2026 統合取得)
│       │   ├── used-price.js    # GET /api/v1/used-price (10分間Edge Cache + 事前収集補完)
│       │   └── refurbished.js   # GET /api/v1/refurbished (15分間Edge Cache + STATIC_FALLBACK)
│       ├── mcp.js               # POST /api/mcp (公式リモート MCP サーバー・全9ツール)
│       ├── portal/              # Cloudflare Access 保護下の開発者コンソールAPI (keys, users, applications, me, login, sync-access)
│       ├── slack/               # Slack Interactivity Webhook (HMAC-SHA256署名検証・waitUntil非同期ボタン審査)
│       ├── discord/             # Discord Interactions Webhook (Ed25519署名検証・ボタン審査)
│       ├── apply.js             # 公開API利用申請受付 (Cloudflare Turnstile検証・IP連投制限)
│       ├── application-status.js# 公開審査ステータス照会 (個人情報非返却・レート制限付き)
│       ├── used-price.js        # フロントエンド向け中古在庫ランキング取得 Worker
│       └── refurbished.js       # フロントエンド向けApple認定整備済品リアルタイム取得 Worker
├── migrations/
│   ├── 0001_api_platform.sql    # Cloudflare D1 スキーマ (allowed_users, api_keys, rate_limits)
│   ├── 0002_api_applications.sql# Cloudflare D1 スキーマ (api_applications)
│   └── 0003_slack_notifications.sql # Cloudflare D1 スキーマ (api_application_notifications)
├── public/                      # ビルド済み配信用JSON (products.json, used-prices.json, refurbished.json)・静的アセット
├── scripts/
│   ├── lib/                     # API認証 (api-platform.mjs)、申請審査 (approval.mjs)、Slack連携 (slack.mjs)、URL正規化 (moshimo.mjs)
│   ├── build-products.mjs       # カタログ・AppleDB・スペック辞書の統合ビルドスクリプト
│   ├── spec-enrichment.mjs      # スペック統合・エンリッチメントエンジン
│   ├── fetch-live-prices.mjs    # 4キャリア価格・中古市場最安値更新バッチ＆検索モジュール
│   └── fetch-refurbished.mjs    # Apple認定整備済品フィード取得・カタログ名寄せスクリプト
└── src/
    ├── components/              # 各機能ビュー・モーダル (CompareView, DevelopersView, RefurbishedView, TimelineView, LaunchFxView, LegalViews 等)
    ├── utils/                   # フロントエンド用URL正規化・アフィリエイト変換ユーティリティ
    ├── usedPrice.ts             # フロントエンド側の中古価格取得・フィルタ処理
    ├── App.tsx                  # アプリケーションルート・状態管理
    └── main.tsx                 # エントリーポイント
```

---

## ローカル開発・セットアップ手順

### 1. 必要環境
- Node.js 20.x 以上（18.x 以上でもフロントエンドビルド可）
- npm

### 2. パッケージのインストール
```bash
npm install
```

### 3. 環境変数の設定
プロジェクトルートに `.env`（または Wrangler 利用時は `.dev.vars.example` をコピーして `.dev.vars`）を作成し、必要に応じて以下の環境変数を設定します（未設定の項目があっても安全にスキップ・フォールバックして動作します）。

```env
# Yahoo!ショッピングAPI アプリケーションID
YAHOO_CLIENT_ID=your_yahoo_client_id

# もしもアフィリエイト 提携ID（サーバーサイド / バッチ用）
MOSHIMO_RAKUTEN_AID=your_rakuten_aid
MOSHIMO_YAHOO_AID=your_yahoo_aid
MOSHIMO_AMAZON_AID=your_amazon_aid

# もしもアフィリエイト 提携ID（フロントエンド用）
VITE_MOSHIMO_RAKUTEN_AID=your_rakuten_aid
VITE_MOSHIMO_YAHOO_AID=your_yahoo_aid
VITE_MOSHIMO_AMAZON_AID=your_amazon_aid

# オプション: 検索データ取得用中継プロキシURL
RAKUTEN_PROXY_URL=

# オプション: 公開API・開発者コンソール用 (Cloudflare Pages / D1 / Zero Trust / Turnstile)
OWNER_EMAIL=owner@example.com
CF_ACCOUNT_ID=your_cloudflare_account_id
CF_ACCESS_APP_ID=your_access_application_id
CF_ACCESS_POLICY_ID=your_access_policy_id
CF_API_TOKEN=your_cloudflare_api_token
TURNSTILE_SITE_KEY=your_turnstile_site_key
TURNSTILE_SECRET_KEY=your_turnstile_secret_key
RESEND_API_KEY=your_resend_api_key

# オプション: 運営者審査通知 (Slack / Discord 切り替え・併用: 'auto' | 'slack' | 'discord' | 'both' | 'none')
# ※ azarin.me と同一の Slack App (SLACK_BOT_TOKEN) を共有し、SLACK_CHANNEL_ID のみ分けて運用可能
NOTIFICATION_PROVIDER=slack
SLACK_BOT_TOKEN=xoxb-your-slack-bot-token
SLACK_CHANNEL_ID=C0000000000
SLACK_SIGNING_SECRET=your_slack_signing_secret
SLACK_WEBHOOK_URL=

# オプション: Discord 連携（併用またはレガシー互換用）
DISCORD_BOT_TOKEN=your_discord_bot_token
DISCORD_CHANNEL_ID=your_discord_channel_id
DISCORD_PUBLIC_KEY=your_discord_public_key
```

### 4. カタログデータのビルドと開発サーバー起動
```bash
# カタログ・スペックデータの統合ビルド (public/products.json 等の生成)
npm run build:data

# (オプション) Cloudflare D1 ローカルDBへのマイグレーション適用
npx wrangler d1 migrations apply apple-price-atlas-db --local

# ローカル開発サーバーの起動
npm run dev

# 本番用ビルド
npm run build
```

---

## Author

**あざりん (Azarin)**
- **Web / Portfolio:** [https://azarin.me](https://azarin.me)
- **Service URL:** [https://apple.azarin.me](https://apple.azarin.me)
- **API Documentation:** [API.md](./API.md) / [API_en.md](./API_en.md)
- **YouTube:** [@azarin_official](https://www.youtube.com/@azarin_official) / [@azarin_official_gajyettoch](https://www.youtube.com/@azarin_official_gajyettoch)

---

## 免責事項・ライセンス

- 当サイトおよびリポジトリに記載されている製品名、ロゴ、ブランド等は Apple Inc. および各社の商標または登録商標です。
- 表示される価格・在庫・実質負担額・下取り額等の情報は取得時点の参考値です。最新の正確な価格および契約条件については、必ず Apple 公式サイトおよび各キャリア・各販売ショップのページにてご確認ください。
- License: [MIT License](./LICENSE)
