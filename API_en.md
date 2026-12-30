# Apple Price Atlas Public REST API (v1) Specification

[← Back to README](./README_en.md) | [日本語版](./API.md)

Official developer reference for the **Apple Price Atlas** ([https://apple.azarin.me](https://apple.azarin.me)) Public REST API (`v1`), API key security architecture, and Zero Trust Developer Console.  
Retrieve structured JSON data covering 400+ historical and current Apple products across all 8 categories, granular hardware specifications, Apple Store price revision timelines, net cost simulations across Japan's 4 major carriers, real-time used market listings, and live Apple Certified Refurbished stock.

---

## Table of Contents

1. [Base Specification, CORS & Common Headers](#1-base-specification-cors--common-headers)
2. [Getting an API Key (Application to Issuance)](#2-getting-an-api-key-application-to-issuance)
3. [API Key Format, Security & Authentication](#3-api-key-format-security--authentication)
4. [Role Tiers, Permissions & Rate Limits](#4-role-tiers-permissions--rate-limits)
5. [Link Output Modes (Affiliate URLs vs. Clean Direct URLs)](#5-link-output-modes-affiliate-urls-vs-clean-direct-urls)
6. [Endpoint Reference (All 7 Endpoints)](#6-endpoint-reference-all-7-endpoints)
   - [6.1 `GET /api/v1/products` — List & Search Product Catalog](#61-get-apiv1products--list--search-product-catalog)
   - [6.2 `GET /api/v1/products/:id` — Full Product Specs, 4-Carrier Pricing & FX Analysis](#62-get-apiv1productsid--full-product-specs-4-carrier-pricing--fx-analysis)
   - [6.3 `GET /api/v1/used-price` — Real-Time Cross-Mall Used & Unused Listings](#63-get-apiv1used-price--real-time-cross-mall-used--unused-listings)
   - [6.4 `GET /api/v1/refurbished` — Live Apple Certified Refurbished Stock & Discounts](#64-get-apiv1refurbished--live-apple-certified-refurbished-stock--discounts)
   - [6.5 `GET /api/v1/new-year-sale` — Limited-Time Apple New Year Sale 2027 Comparison](#65-get-apiv1new-year-sale--limited-time-apple-new-year-sale-2027-comparison)
   - [6.6 `GET /api/v1/campaigns` — Unified Sale & Back-to-School Campaign Archive & Comparison](#66-get-apiv1campaigns--unified-sale--back-to-school-campaign-archive--comparison)
   - [6.7 `GET /api/v1/edu-pricing` — Apple Education Store Pricing (JP JPY & US USD) & Comparison](#67-get-apiv1edu-pricing--apple-education-store-pricing-jp-jpy--us-usd--comparison)
7. [Error Response Format & Error Codes](#7-error-response-format--error-codes)
8. [Code Examples (curl / TypeScript / Python)](#8-code-examples-curl--typescript--python)
9. [Official Remote MCP Server (`POST /api/mcp`)](#9-official-remote-mcp-server-post-apimcp)
10. [Terms of Service & Privacy Policy](#10-terms-of-service--privacy-policy)

---

## 1. Base Specification, CORS & Common Headers

| Property | Specification |
| :--- | :--- |
| **Base URL** | `https://apple.azarin.me/api/v1` |
| **Developer Console URL** | `https://apple.azarin.me/developers/` |
| **Data Format / Encoding** | JSON (`Content-Type: application/json; charset=utf-8`) |
| **Supported HTTP Methods** | `GET`, `OPTIONS` (CORS preflight supported) |
| **Authentication** | API Key (`Authorization: Bearer <API_KEY>` or `X-API-Key: <API_KEY>`) |
| **Client Cache Headers** | `200 OK`: `Cache-Control: private, max-age=60` / `Vary: Authorization, X-API-Key`<br>Errors: `Cache-Control: no-store` |

### CORS (Cross-Origin Resource Sharing)

All `/api/v1/*` endpoints enable open CORS headers so they can be called **directly from both server-side runtimes (Node.js, Python, Go, Cloudflare Workers, etc.) and browser client-side JavaScript (`fetch`) on external domains**:

```http
Access-Control-Allow-Origin: *
Access-Control-Allow-Methods: GET, OPTIONS
Access-Control-Allow-Headers: Content-Type, Authorization, X-API-Key
Access-Control-Expose-Headers: X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, X-RateLimit-Role, X-Affiliate-Mode, X-Cache
Access-Control-Max-Age: 86400
```

- `Access-Control-Expose-Headers` allows browser JavaScript applications to inspect rate-limit state (`X-RateLimit-*`), active link mode (`X-Affiliate-Mode`), and edge cache status (`X-Cache`).
- Even when the main web frontend is placed into global maintenance mode, all `/api/*` routes automatically bypass maintenance middleware and remain available.

---

## 2. Getting an API Key (Application to Issuance)

API keys are requested, issued, and managed through the Developer Console ([https://apple.azarin.me/developers/](https://apple.azarin.me/developers/)).

```mermaid
flowchart LR
    Apply["1. Submit Public Form\n(/developers/ / Turnstile Protected)"] --> Review["2. Admin Review\n(Web Console / Slack & Discord)"]
    Review --> Notify["3. Approval & Sync\n(Resend Email / Access Policy Sync)"]
    Notify --> Login["4. Zero Trust Login\n(Cloudflare Access Email Auth)"]
    Login --> Issue["5. Manage API Keys\n(Issue / Link Mode / Reissue / Revoke)"]
```

1. **Submit an Access Application (No Login Required)**
   - Open the Developer Console (`https://apple.azarin.me/developers/`) and submit your email address (used for Zero Trust login after approval), name/handle, target website URL or social handle, and intended use case.
   - The public application endpoint (`POST /api/apply`) is protected by **Cloudflare Turnstile** bot verification and per-IP hash rate limiting (up to 3 submissions per hour).
2. **Review & Approval Notification**
   - Administrators (`owner` / `admin`) review applications via the Web Console or interactive Slack Block Kit / Discord notifications.
   - Upon approval, your email is registered in Cloudflare D1 (`allowed_users`), automatically synced to the **Cloudflare Zero Trust (Access)** policy, and notified via an automated approval email sent through **Resend**.
   - You can also check your current application status (`approved` / `pending` / `rejected` / `not_found`) at any time using the **Application Status Checker** on `/developers/` (designed with strict privacy safeguards so no personal details are exposed).
3. **Sign In with Cloudflare Zero Trust (Access)**
   - Click **"Sign in with Cloudflare Access"** on `/developers/` and authenticate using your approved email address (one-time PIN or configured IdP).
4. **Issue, Configure, Reissue & Revoke Keys**
   - Inside the console, you can generate API keys, rename keys, switch default link output modes (`default` vs. `direct`) in real time, rotate keys (`reissue`), or immediately revoke compromised/unused keys.

---

## 3. API Key Format, Security & Authentication

### Key Structure & SHA-256 Hashed Storage

| Item | Specification |
| :--- | :--- |
| **Key Format** | `apa_live_<48-character random hex>` (24-byte CSPRNG via Web Crypto API; 57 chars total)<br>Example: `apa_live_0123456789abcdef0123456789abcdef0123456789abcdef` |
| **Console Display Prefix** | Only the first 17 characters + ellipsis (`key_prefix`) are stored for identification (e.g., `apa_live_01234567...`) |
| **Database Storage** | Only the **SHA-256 hex digest (`key_hash`, 64 hex chars)** computed via Web Crypto API is stored in Cloudflare D1 (`api_keys` table) |

> **Important (One-Time Plaintext Display)**:  
> The raw plaintext API key (`apa_live_...`) is returned **only once** in the creation or reissue response. Because the server stores only its SHA-256 hash, plaintext keys can never be retrieved again—even by administrators. If you lose a key, use the console's **Reissue** action to atomically revoke the old key and generate a new one.

### Authentication Headers

Pass your API key on every `/api/v1/*` request using **either** of the following HTTP headers (if both are provided, `Authorization` takes precedence):

#### Option 1: `Authorization: Bearer` Header (Recommended)

```http
Authorization: Bearer apa_live_0123456789abcdef0123456789abcdef0123456789abcdef
```

#### Option 2: `X-API-Key` Header

```http
X-API-Key: apa_live_0123456789abcdef0123456789abcdef0123456789abcdef
```

> **Security Best Practice**:  
> While CORS allows direct browser requests, embedding an API key inside publicly shipped client-side JavaScript bundles exposes it to third parties. For public production websites, store your API key in server-side environment variables and proxy requests through your backend or edge functions (e.g., Cloudflare Workers, Next.js Route Handlers).

---

## 4. Role Tiers, Permissions & Rate Limits

Rate limits (enforced per API key over fixed 1-minute UTC windows) and maximum concurrent active key quotas are determined by the 3-tier member role (`owner` / `admin` / `user`):

| Role | Rate Limit (Per Key) | Max Active API Keys | Permissions & Scope |
| :--- | :--- | :--- | :--- |
| **`owner`** | **Unlimited (`unlimited`)** | **Unlimited (`unlimited`)** | Full platform access, promote/demote `admin` members, manage all members and keys, trigger Cloudflare Access policy sync (auto-bootstrapped via `OWNER_EMAIL`) |
| **`admin`** | **`300 req/min`** | **Up to `30` keys** | Own key management + invite/remove `user` members, revoke `user` keys, review (approve/reject) API access applications |
| **`user`** | **`60 req/min`** | **Up to `5` keys** | Issue, rename, configure link output mode (`default` / `direct`), reissue, and revoke own API keys |

### Rate Limit Response Headers

Every authenticated response includes the following headers:

| Header | Example (`user` / `admin`) | Example (`owner`) | Description |
| :--- | :--- | :--- | :--- |
| `X-RateLimit-Limit` | `60` / `300` | `unlimited` | Maximum allowed requests per minute for this key |
| `X-RateLimit-Remaining` | `59` | `unlimited` | Remaining requests in the current 1-minute window |
| `X-RateLimit-Reset` | `1765359660` | *(omitted)* | UNIX epoch timestamp (seconds) when the current 1-minute window resets |
| `X-RateLimit-Role` | `user` / `admin` | `owner` | Role of the member owning the API key |

### `429 Too Many Requests` Behavior

When a key exceeds its per-minute quota, the API returns HTTP `429 Too Many Requests` with a `Retry-After` header indicating how many seconds (minimum `1`) to wait before retrying:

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

## 5. Link Output Modes (Affiliate URLs vs. Clean Direct URLs)

E-commerce product and search URLs across **Rakuten Ichiba, Yahoo! Shopping, and Amazon.co.jp** in API responses can be dynamically formatted using either your API key's configured `link_mode` (`default` | `direct`) or the per-request `?affiliate=` query parameter.

### Precedence & Resolution Matrix

An explicit `?affiliate=` query parameter always overrides the key's saved `link_mode`:

| Query Parameter `?affiliate=` | Key `link_mode` Setting | Effective `affiliateMode` | Commerce URL Output Format |
| :--- | :--- | :---: | :--- |
| `?affiliate=default` | `default` or `direct` | **`default`** | Operator's Moshimo Affiliate link (`https://af.moshimo.com/af/c/click?...`) |
| `?affiliate=raw`<br>*(aliases: `direct`, `none`)* | `default` or `direct` | **`raw`** | **Clean, normalized direct URL** with all affiliate wrappers and tracking parameters stripped |
| *(omitted)* | `default` (initial default) | **`default`** | Operator's Moshimo Affiliate link |
| *(omitted)* | `direct` | **`raw`** | **Clean, normalized direct URL** with all affiliate wrappers and tracking parameters stripped |

### Mode Details

1. **`default` Mode (Standard Affiliate Output)**
   - Normalizes Rakuten Ichiba, Yahoo! Shopping, and Amazon.co.jp URLs (when an Amazon affiliate ID is configured on the server) to prevent double wrapping, then wraps them into the operator's Moshimo Affiliate links.
2. **`raw` Mode (Clean Normalized Direct URLs)**
   - Recursively unwraps any affiliate redirectors (Moshimo, Rakuten Affiliate `hb.afl.rakuten.co.jp`, ValueCommerce, LinkShare, A8.net, AccessTrade) and strips tracking/associate parameters (`tag`, `linkCode`, `ref`, `utm_*`, `scid`, etc.) to produce canonical direct URLs:
     - Rakuten Product URL: `https://item.rakuten.co.jp/<shop>/<item>/`
     - Rakuten Search URL: `https://search.rakuten.co.jp/search/mall/...` (preserves search filter params only)
     - Yahoo! Shopping Product URL: `https://store.shopping.yahoo.co.jp/<store>/<item>.html`
     - Yahoo! Shopping Search URL: `https://shopping.yahoo.co.jp/search?p=...` (preserves search filter params only)
     - Amazon.co.jp Product / Search URL: `https://www.amazon.co.jp/dp/<ASIN>` / `https://www.amazon.co.jp/s?k=...`
   - **Recommended Use Cases**: Ideal both for rendering clean non-affiliate links directly to end users and **for programmatic pipelines where your application automatically rewrites clean URLs into your own affiliate links** (Amazon Associates, Rakuten Affiliate, Moshimo, ValueCommerce, etc.).

### Non-Modified URLs & Mode Inspection

- **Untouched URLs**:
  - Official Apple URLs (`https://www.apple.com/...`, such as Apple Certified Refurbished product pages) are **never** altered in any mode.
  - Historical price revision citations (`priceHistory[].source`) are **never** modified.
- **Inspecting Active Mode**:
  - HTTP response header: `X-Affiliate-Mode: default` or `X-Affiliate-Mode: raw`
  - JSON payload fields: top-level `"affiliateMode"` and `"meta.affiliateMode"`

---

## 6. Endpoint Reference (All 7 Endpoints)

### 6.1 `GET /api/v1/products` — List & Search Product Catalog

Returns the Apple product catalog across all 8 categories with category filtering, full-text keyword search, discontinuation filtering, and pagination.

#### Query Parameters

| Parameter | Type | Required | Default / Max | Description |
| :--- | :--- | :---: | :--- | :--- |
| `category` | `string` | Optional | `"all"` (all categories) | Filter by product category. Accepts any of the 8 category slugs (and convenient aliases):<br>• `iphone` → `iPhone`<br>• `ipad` → `iPad`<br>• `mac` (`macbook`) → `Mac`<br>• `watch` (`apple-watch`, `apple_watch`) → `Apple Watch`<br>• `airpods` → `AirPods`<br>• `tv-home` (`tv_home`, `tv`, `homepod`, `apple-tv`) → `TV & Home`<br>• `accessories` (`accessory`, `アクセサリ`, `airtag`, `pencil`, `apple-pencil`, `display`) → `アクセサリ`<br>• `vision` (`vision-pro`, `vision_pro`) → `Vision`<br>• `all` → All categories |
| `q` | `string` | Optional | `null` | Space-separated AND search (NFKC-normalized, case-insensitive).<br>Searches across: product `id`, `name`, `category`, `generation`, `releaseDate`, SoC (`soc`), CPU model (`cpu`), GPU (`gpu`), chassis material (`material`), cover glass (`frontGlass`), internal `identifier` (e.g., `iPhone17,3`), `modelNumbers` (A-numbers), `colors`, SKU labels, and `caseMaterial`. |
| `discontinued` | `string` | Optional | *(all models)* | `"true"` (or `"1"`) returns discontinued models only; `"false"` (or `"0"`) returns currently sold models only. |
| `hatsuuri` | `string` | Optional | *(all models)* | `"true"` (or `"1"`) filters to the 33 models eligible for **Apple Japan's New Year Sale 2027** (Jan 2–5, 2027 JST). While `phase !== "ended"` (or when `includeExpiredSale=1` is passed), eligible products include a `newYearSale` object (`campaignId`, `phase`, `saleStartAt`, `saleEndAt`, `giftCardJpy`, `minEffectivePriceJpy`, `maxReturnRatePct`, `isCashDiscount: false`, `specialAirTag`, `note`). |
| `edu` | `string` | Optional | *(all models)* | `"true"` (or `"1"`, or `store=edu`) filters to the 31 active models eligible for **Apple Education Store** pricing (Mac, iPad, newly added Apple Watch, and eligible Accessories). All active eligible models also automatically include a bilingual `eduPricing` summary (JPY & USD). |
| `includeExpiredSale` | `string` | Optional | `"0"` | Pass `"1"` (or `"true"`) to still include archived `newYearSale` metadata on eligible models after `2027-01-05T23:59:59.999+09:00`. |
| `limit` | `integer` | Optional | All matched / Max `500` | Maximum number of products to return (`1`–`500`). Defaults to all matching products if omitted. |
| `offset` | `integer` | Optional | `0` | Zero-based pagination offset (`>= 0`). Combine with `limit` for pagination. |
| `affiliate` | `string` | Optional | Key's `link_mode` | Override link output mode (`default` \| `raw`; aliases: `direct`, `none`). |

#### Caching Behavior

- Served from a 60-second Worker isolate memory cache with HTTP `Cache-Control: private, max-age=60`.

#### Example Response (`GET /api/v1/products?category=iphone&q=A18&discontinued=false&limit=1&affiliate=raw`)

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

### 6.2 `GET /api/v1/products/:id` — Full Product Specs, 4-Carrier Pricing & FX Analysis

Returns the complete enriched record for a single Apple model, including its structured 8-group / 64-field `specSheet`, per-SKU resolved specs (`partNumbers`, `specOverrides`, `effectiveSpecs`), per-SKU 4-carrier + Apple Store net cost comparison (`carrierComparison`), launch vs. current exchange rate analysis (`fxAnalysis`), pre-collected used pricing (`usedPricing`), mall search links (`mallSearchLinks`), and matching Apple Certified Refurbished inventory (`refurbishedStock`).

#### Path & Query Parameters

| Parameter | In | Type | Required | Description |
| :--- | :---: | :--- | :---: | :--- |
| `:id` | Path | `string` | **Required** | Automatically resolves any of the following identifiers (URL-encoded values supported):<br>• **Product ID**: e.g., `iphone-16`, `watch-s10`, `studio-display`, `airtag-2nd-generation`<br>• **Product Name / Slug**: e.g., `apple-watch-series-10`, `iPhone 16`<br>• **Internal Identifier**: e.g., `iPhone17,3` |
| `affiliate` | Query | `string` | Optional | Override link output mode (`default` \| `raw`; aliases: `direct`, `none`). |
| `includeExpiredSale` | Query | `string` | Optional | Through `2027-01-05T23:59:59.999+09:00`, eligible models automatically include `product.newYearSale` and per-active-SKU `sku.newYearSale` (`giftCardJpy`, `effectivePriceJpy`, `returnRatePct`, `isCashDiscount: false`). Pass `"1"` to force archive attachment after the sale ends. |

#### Enriched Response Architecture

1. **`product.specSheet` (Structured & Flat Spec Sheet)**
   - `flat`: Key-value map of all 64 spec fields (`null` when not applicable to the product category), including Japanese retail part numbers (**`partNumbers`**, e.g. `MC700J/A`, `MW123J/A`). Clearly separates Apple Silicon **`soc`** from Intel / PowerPC Mac processor model numbers (**`cpu`**) and dedicated/integrated graphics (**`gpu`**).
   - `groups`: Array of **8 spec groups** synchronized with the comparison UI:
     - `chip` (Chip, AI & OS)
     - `display` (Display & Chassis Design)
     - `camera` (Camera, Video, Audio & Controls)
     - `tv_audio` (TV & Home, Smart Home & Acoustics: speaker drivers, Spatial Audio/Dolby Atmos, Thread/Matter hub, temp/humidity sensor, HDMI/Ethernet, Siri Remote)
     - `accessory_spec` (Accessory & Display Dedicated Specs: UWB precision finding, IP rating, battery type, Apple Pencil pressure/tilt/hover/gestures, iPad compatibility, Center Stage camera/audio, Thunderbolt host charging wattage)
     - `connect` (Ports, Charging, Wireless & SIM)
     - `size` (Dimensions, Weight & Battery)
     - `tech` (Technical Identifiers & Launch Pricing)
2. **`product.skus[]` (Enriched SKU Variants & Dynamic Specs)**
   - Per-SKU dynamic spec fields:
     - **`partNumbers`**: Array of Japanese Apple retail part numbers for the SKU (e.g., `["MW123J/A"]`, `["MX2E3J/A", "MX2H3J/A"]`). Also indexed by `/api/v1/products?q=`.
     - **`specOverrides`**: Dictionary of spec keys (`soc`, `cpu`, `cpuCores`, `gpu`, `ram`, `portSpeed`, `charging`, `hdmiEthernet`, `smartHomeHub`, `frontGlass`, `material`, `weight`, `displaySize`, `resolution`, `dimensions`, etc.) overridden by this specific stock SKU.
     - **`effectiveSpecs`**: Flat map of all 64 spec fields with `specOverrides`, `partNumbers`, `caseMaterial`, `frontGlass`, and `weight` pre-resolved on top of `product.specs`.
     - Apple Watch case materials via **`caseMaterial`** (`"アルミニウム"`, `"チタニウム"`, `"ステンレススチール"`, etc.)
     - Multi-pack accessories (such as AirTag 4-Pack) via **`packCount`** and auto-computed per-unit price **`unitPriceJpy`** (populated when `packCount > 1`)
     - Display glass & stand options via **`glassType`** (`"標準ガラス"` / `"Nano-textureガラス"`) and **`standType`** (`"傾き調整スタンド"` / `"傾き・高さ調整スタンド"` / `"VESAマウントアダプタ"`)
   - **`carrierComparison`**: Compares `apple`, `docomo`, `au`, `softbank`, and `rakuten` across 4 effective cost metrics (`bulk`, `bulkWithMnp`, `return2Yr`, `return2YrWithMnp`), or `null` for carriers that do not carry the SKU.
   - **`fxAnalysis`**: Compares tax-included JPY launch price, tax-excluded USD launch price, historical market USD/JPY (`launchMarketUsdJpy`), Apple's implied JPY/USD rate (`launchImpliedAppleRate`), rate spread (`launchRateDiff`), and theoretical JPY price at the latest exchange rate (`currentFairJpyAtLatestFx`).
   - **`usedPricing`** & **`mallSearchLinks`**: Pre-collected used market summary/offers and search links for Rakuten, Yahoo! Shopping, and Amazon.co.jp.
3. **`product.refurbishedStock[]`**: Live or snapshot Apple Certified Refurbished items matching this product ID.

#### Example Response (`GET /api/v1/products/iphone-16?affiliate=raw`)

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

### 6.3 `GET /api/v1/used-price` — Real-Time Cross-Mall Used & Unused Listings

Performs a real-time search across Rakuten Ichiba and Yahoo! Shopping for used and unused listings, applying strict title validation to strip out cases, screen protectors, junk items, and sub-model mismatches, and returns price-sorted shop offers (`offers`) along with resale retention metrics (`usedPricing`).

#### Query Parameters

> At least one of `id` (`productId`) or `q` (`productName`) is **required**. Omitting both returns `400 MISSING_QUERY_PARAMS`.

| Parameter | Type | Required | Default / Max | Description |
| :--- | :--- | :---: | :--- | :--- |
| `id` (alias: `productId`) | `string` | Conditional | — | Catalog product ID, slug, or internal identifier (e.g., `iphone-16`, `watch-s10`, `airtag-2nd-generation`). |
| `q` (alias: `productName`) | `string` | Conditional | — | Free-text search query or product name (e.g., `iPhone 16 128GB`). Automatically infers storage and category even for custom queries. |
| `storage` (alias: `sku`) | `string` | Optional | First SKU | Target SKU capacity, pack count, glass option, or case size (e.g., `128GB`, `256GB`, `4個入り`, `Nano-textureガラス`, `42mm`). |
| `skuId` | `string` | Optional | — | Explicit catalog SKU ID (e.g., `128`, `42mm-gps`, `4pack`). |
| `caseMaterial` (alias: `material`) | `string` | Optional | — | **Case material filter for Apple Watch, etc.** Accepts both English and Japanese values:<br>• `aluminum` / `aluminium` / `アルミ` → `アルミニウム`<br>• `titanium` / `チタニウム` / `チタン` → `チタニウム`<br>• `stainless` / `stainless-steel` / `ステンレス` → `ステンレススチール`<br>• `ceramic` / `セラミック` → `セラミック`<br>• `gold` / `18k` → `18Kゴールド` |
| `connectivity` | `string` | Optional | — | Filter SKUs by connectivity (e.g., `Wi-Fi`, `Wi-Fi + Cellular`, `GPS`, `GPS + Cellular`). |
| `category` | `string` | Optional | Catalog / Inferred | Category slug (`iphone`, `ipad`, `mac`, `watch`, `airpods`, `tv-home`, `accessories`, `vision`). |
| `limit` | `integer` | Optional | `15` / Max `50` | Maximum number of sorted shop listings returned in `offers` (`1`–`50`). |
| `affiliate` | `string` | Optional | Key's `link_mode` | Override link output mode (`default` \| `raw`; aliases: `direct`, `none`). |

#### Edge Caching & Pre-Collected Cache Supplementation

- **10-Minute Cloudflare Edge Cache (`s-maxage=600`)**: Normalized `(product, SKU/storage/caseMaterial/connectivity)` keys are cached via the Cloudflare Cache API for **600 seconds (10 minutes)**.
- **`X-Cache` Header & `meta.cache` Values**:
  - `HIT`: Served immediately from Cloudflare's edge cache.
  - `MISS`: Fetched live from e-commerce malls and stored in the edge cache.
  - `BYPASS`: Upstream network error occurred; returned safe mall search fallback links without caching the error state.
- **Pre-Collected Dataset Supplementation**: If live mall fetching yields zero listings or falls back to an estimate (`isEstimated: true`), the Worker automatically checks the scheduled batch dataset (`used-prices.json`) and supplements real verified shop listings when available (`source: "cached_catalog"`).
- **Mode-Safe Cache Sharing**: Base results are cached prior to link rewriting; `affiliateMode` (`default` / `raw`) and `limit` slicing are applied dynamically per request after reading from cache.

#### Example Response (`GET /api/v1/used-price?id=watch-s10&storage=42mm&caseMaterial=titanium&limit=2&affiliate=raw`)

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

### 6.4 `GET /api/v1/refurbished` — Live Apple Certified Refurbished Stock & Discounts

Parses live Apple Certified Refurbished Japan store pages and RSS feeds, matches listings to catalog SKUs, and returns price-sorted stock enriched with savings off original retail price (`discountAmount`, `discountPercent`) and price delta against the current used market low (`priceGapVsUsed`).

#### Query Parameters

| Parameter | Type | Required | Default | Description |
| :--- | :--- | :---: | :--- | :--- |
| `category` | `string` | Optional | `"all"` (all categories) | Filter by category (`iphone`, `ipad`, `mac`, `watch`, `airpods`, `tv-home`, `accessories`, `vision`, `all`). |
| `q` | `string` | Optional | `null` | Space-separated AND search across `title`, `productName`, `productId`, `skuLabel`, `category`, and `specs` (`soc`, `cpu`, `gpu`). |
| `affiliate` | `string` | Optional | Key's `link_mode` | Override link output mode (`default` \| `raw`; aliases: `direct`, `none`).<br>Note: Official Apple Store product URLs (`items[].url` on `apple.com`) always remain untouched; only comparison used-market URLs (`usedUrl`, `rakutenUsedUrl`, `yahooUsedUrl`) are transformed. |

#### Edge Caching & `STATIC_FALLBACK` Behavior

- **15-Minute Cloudflare Edge Cache (`s-maxage=900`)**: The unified refurbished dataset is cached at the Cloudflare edge for **900 seconds (15 minutes)**, with `category` and `q` filtering applied in-memory at the edge.
- **`X-Cache` Header & `meta.cache` Values**:
  - `HIT`: Served from the 15-minute Cloudflare edge cache.
  - `MISS`: Fetched live from Apple Certified Refurbished pages / RSS feeds and stored in edge cache.
  - `STATIC_FALLBACK`: If upstream feeds time out (8-second cap) or are unreachable, the endpoint gracefully falls back to the bundled static snapshot (`refurbished.json`) with `sources.mode: "static_snapshot"`.

#### Example Response (`GET /api/v1/refurbished?category=tv-home&affiliate=default`)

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

### 6.5 `GET /api/v1/new-year-sale` — Limited-Time Apple New Year Sale 2027 Comparison

Returns a complete comparison dataset for **Apple Japan's New Year Sale 2027** (January 2–5, 2027 JST) across all 33 eligible catalog models—comparing current Apple Store direct price, Apple Gift Card reward (`giftCardJpy`), effective price (`effectivePriceJpy = appleStorePriceJpy - giftCardJpy`), live Apple Certified Refurbished stock (`refurbishedLowest`), lowest used/unused price (`usedLowest`), best purchase route verdict (`bestOption`), 4 uncataloged eligible accessories/Beats items (`uncatalogedItems`), and 13 notable excluded models (`notableExclusions`).

> **Phase Lifecycle (`preview` → `active` → `ended`)**: Based on Japan Standard Time (`+09:00`), `campaign.phase` automatically transitions from `preview` (before Jan 2) to `active` (Jan 2 00:00 through Jan 5 23:59:59.999 JST) and `ended` (Jan 6 onward). While `/api/v1/products*` stops auto-attaching `newYearSale` once `ended` is reached, `GET /api/v1/new-year-sale` continues returning the historical archive (`phase: "ended", isArchived: true`) compared against current refurbished and used prices.

#### Query Parameters

| Parameter | Type | Required | Default | Description |
| :--- | :--- | :---: | :--- | :--- |
| `category` | `string` | Optional | `"all"` | Filter by category (`iphone`, `mac`, `ipad`, `watch`, `airpods`, `tv-home`, `accessories`, `all`). |
| `sort` | `string` | Optional | `"return_rate"` | Sort order (`return_rate` \| `gift_card` \| `effective_price` \| `advantage`). |
| `affiliate` | `string` | Optional | Key's `link_mode` | Override link output mode (`default` \| `raw`). |

---

### 6.6 `GET /api/v1/campaigns` — Unified Sale & Back-to-School Campaign Archive & Comparison

Provides unified access across Apple Japan's seasonal promotions (`hatsuuri-2027`: New Year Sale 2027, `shingakki-2026`: Back to School 2026 Education Campaign, and `hatsuuri-2026`: New Year Sale 2026).

- When `id` is omitted (or `?id=list`), returns a summary list (`campaigns: [...]`) of all available campaigns and `availableCampaignIds`.
- When `id` is provided, returns eligible catalog models, reward amounts, effective prices, uncataloged items, notable exclusions, and campaign notes (`hatsuuri-2027` includes live refurbished/used comparison; `shingakki-2026` and `hatsuuri-2026` return pure historical price/education-discount/gift-card snapshots prior to the summer/autumn 2026 JPY price revisions without mixing current market prices).

#### Query Parameters

| Parameter | Type | Required | Default | Description |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `string` | Optional | `"list"` (summary list) | Campaign ID (`hatsuuri-2027`, `shingakki-2026`, `hatsuuri-2026`; aliases such as `hatsuuri_2026`, `gakusei-2026`, and `back-to-school-2026` are automatically normalized). |
| `category` | `string` | Optional | `"all"` | Filter by category (`iphone`, `mac`, `ipad`, `watch`, `airpods`, `tv-home`, `accessories`, `all`). |
| `period` | `string` | Optional | `"all"` | Availability window filter for Back to School 2026 (`all` \| `latest` for full-term & March-added generations \| `early` for Jan 29–Mar 3 previous generation). |
| `sort` | `string` | Optional | `"return_rate"` | Sort order (`return_rate` \| `gift_card` \| `effective_price` \| `total_savings`). |
| `affiliate` | `string` | Optional | Key's `link_mode` | Override link output mode (`default` \| `raw`). |

---

### 6.7 `GET /api/v1/edu-pricing` — Apple Education Store Pricing (JP JPY & US USD) & Comparison

Returns year-round **Apple Education Store** pricing across all 31 active eligible models (17 Mac models, 6 iPad models, 3 newly added Apple Watch models with a 1-unit/year limit, and 5 eligible Accessories) in both **Japan (`JPY`, tax-included)** and **U.S. (`USD`, tax-excluded)**. When `currency=JPY` (default), each model is also compared against live Apple Certified Refurbished inventory and lowest used/unused market prices (`bestOption`).

#### Query Parameters

| Parameter | Type | Required | Default | Description |
| :--- | :--- | :---: | :--- | :--- |
| `category` | `string` | Optional | `"all"` | Filter by Education category (`mac`, `ipad`, `watch`, `accessories`, `all`). |
| `currency` | `string` | Optional | `"JPY"` | Pricing market & currency (`JPY` for Japan Education Store + live refurbished/used comparison \| `USD` for U.S. Apple Education Store; `?lang=en` also selects `USD`). |
| `sort` | `string` | Optional | `"discount_rate"` | Sort order (`discount_rate` \| `savings` \| `edu_price`). |
| `recentlyAdded` | `string` | Optional | `"false"` | `"true"` (or `"1"`) filters to models newly added to Apple's Education Store (Apple Watch SE 3, Series 12, and Ultra 4). |
| `affiliate` | `string` | Optional | Key's `link_mode` | Override link output mode (`default` \| `raw`). |

---

## 7. Error Response Format & Error Codes

All `/api/v1/*` error responses return an appropriate HTTP status code, `Cache-Control: no-store`, and a consistent JSON envelope:

### Standard Error Envelope

```json
{
  "error": {
    "code": "INVALID_API_KEY",
    "message": "無効なAPIキーです。開発者コンソール（/developers/）で発行した有効なキーを指定してください。"
  }
}
```

*Note: On `RATE_LIMIT_EXCEEDED` (HTTP `429`), the `error` object additionally includes `"limit"` (number) and `"resetAt"` (ISO 8601 UTC timestamp), accompanied by an HTTP `Retry-After` response header.*

### Complete Error Code Reference

| Error Code (`error.code`) | HTTP Status | Cause | Resolution |
| :--- | :---: | :--- | :--- |
| `MISSING_API_KEY` | `401 Unauthorized` | No API key header was provided in the request. | Pass `Authorization: Bearer apa_live_...` or `X-API-Key: apa_live_...`. |
| `INVALID_API_KEY` | `401 Unauthorized` | The SHA-256 hash of the supplied key does not match any registered key. | Check for extra whitespace/typos and verify that the key was issued on `/developers/`. |
| `REVOKED_API_KEY` | `401 Unauthorized` | The API key has been revoked or superseded by a key reissue. | Issue a new API key in the Developer Console and update your environment variable. |
| `MEMBER_ACCESS_REVOKED` | `403 Forbidden` | The member account associated with this API key has been removed from `allowed_users`. | Account access has been disabled. Contact the platform administrator if needed. |
| `MISSING_PRODUCT_ID` | `400 Bad Request` | Path parameter `:id` on `/api/v1/products/:id` is empty. | Provide a valid product ID, slug, or Identifier (e.g., `/api/v1/products/iphone-16`). |
| `MISSING_QUERY_PARAMS` | `400 Bad Request` | Both `id` (`productId`) and `q` (`productName`) were omitted on `/api/v1/used-price`. | Supply either `?id=iphone-16&storage=128GB` or `?q=iPhone+16+128GB`. |
| `PRODUCT_NOT_FOUND` | `404 Not Found` | No product in the catalog matched `:id` on `/api/v1/products/:id`. | Query `GET /api/v1/products` to look up valid `id` or `identifier` values. |
| `CAMPAIGN_NOT_FOUND` | `404 Not Found` | Unknown campaign `id` passed to `/api/v1/campaigns`. | Query `GET /api/v1/campaigns` without `id` to inspect `meta.availableCampaignIds` (`hatsuuri-2027`, `shingakki-2026`, `hatsuuri-2026`). |
| `RATE_LIMIT_EXCEEDED` | `429 Too Many Requests` | Exceeded the per-minute request limit (`user`: 60 req/min, `admin`: 300 req/min). | Wait for the number of seconds indicated by the `Retry-After` header and cache responses client-side. |
| `SERVICE_UNAVAILABLE` | `503 Service Unavailable` | Cloudflare D1 database binding (`DB`) is unconfigured or temporarily unavailable. | Retry shortly (if self-hosting, check your D1 `DB` binding in `wrangler.toml`). |

---

## 8. Code Examples (curl / TypeScript / Python)

> All API keys (`apa_live_0123456789abcdef0123456789abcdef0123456789abcdef`) and affiliate IDs shown below are dummy placeholders. Replace them with environment variables holding your own credentials.

### 8.1 `curl` Examples

```bash
# Export your API key
export APA_API_KEY="apa_live_0123456789abcdef0123456789abcdef0123456789abcdef"

# 1) Search active Mac models powered by M4 chips
curl -sS "https://apple.azarin.me/api/v1/products?category=mac&q=M4&discontinued=false" \
  -H "Authorization: Bearer ${APA_API_KEY}" | jq .

# 2) Fetch full 61-field spec sheet, 4-carrier net costs, and FX analysis for iPhone 16
curl -sS "https://apple.azarin.me/api/v1/products/iphone-16" \
  -H "Authorization: Bearer ${APA_API_KEY}" | jq .

# 3) Fetch lowest used offers for Apple Watch Series 10 (42mm Titanium) with clean direct URLs
curl -sS "https://apple.azarin.me/api/v1/used-price?id=watch-s10&storage=42mm&caseMaterial=titanium&limit=5&affiliate=raw" \
  -H "Authorization: Bearer ${APA_API_KEY}" | jq .

# 4) Inspect live Apple Certified Refurbished Mac inventory along with response headers
curl -i "https://apple.azarin.me/api/v1/refurbished?category=mac" \
  -H "Authorization: Bearer ${APA_API_KEY}"
```

### 8.2 JavaScript / TypeScript (`fetch` + Custom Affiliate Rewriting with `?affiliate=raw`)

This practical snippet requests clean normalized URLs via `?affiliate=raw` and rewrites Rakuten, Yahoo! Shopping, and Amazon.co.jp links into **your own affiliate tracking links**:

```typescript
const API_BASE = 'https://apple.azarin.me/api/v1';
const API_KEY = process.env.APPLE_PRICE_ATLAS_API_KEY ?? 'apa_live_0123456789abcdef0123456789abcdef0123456789abcdef';

// Your own affiliate credentials (dummy placeholders)
const MY_AFFILIATE_CONFIG = {
  moshimoRakutenAid: process.env.MY_MOSHIMO_RAKUTEN_AID ?? 'your_rakuten_aid_here',
  moshimoYahooAid: process.env.MY_MOSHIMO_YAHOO_AID ?? 'your_yahoo_aid_here',
  amazonAssociateTag: process.env.MY_AMAZON_TAG ?? 'yourtag-22',
};

/**
 * Converts a clean direct URL (?affiliate=raw) into your own affiliate URL
 */
function toMyAffiliateUrl(cleanDirectUrl: string): string {
  const u = new URL(cleanDirectUrl);
  const host = u.hostname.toLowerCase();

  // Rakuten Ichiba -> Wrap with your own Moshimo Rakuten ID
  if (host.endsWith('rakuten.co.jp') && MY_AFFILIATE_CONFIG.moshimoRakutenAid) {
    return (
      `https://af.moshimo.com/af/c/click?a_id=${encodeURIComponent(MY_AFFILIATE_CONFIG.moshimoRakutenAid)}` +
      `&p_id=54&pc_id=54&pl_id=27059&url=${encodeURIComponent(cleanDirectUrl)}`
    );
  }

  // Yahoo! Shopping -> Wrap with your own Moshimo Yahoo! ID
  if (host.endsWith('yahoo.co.jp') && MY_AFFILIATE_CONFIG.moshimoYahooAid) {
    return (
      `https://af.moshimo.com/af/c/click?a_id=${encodeURIComponent(MY_AFFILIATE_CONFIG.moshimoYahooAid)}` +
      `&p_id=1225&pc_id=1925&pl_id=27061&url=${encodeURIComponent(cleanDirectUrl)}`
    );
  }

  // Amazon.co.jp -> Attach your own Amazon Associates tag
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
  endpoint.searchParams.set('affiliate', 'raw'); // Request clean normalized direct URLs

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

// Run example
fetchUsedOffersWithMyLinks('iphone-16', '128GB')
  .then((result) => console.log(result))
  .catch((err) => console.error(err));
```

### 8.3 Python Example

Ready-to-run Python client using `requests` with automatic `429 Retry-After` backoff:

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
    """Reusable GET helper for Apple Price Atlas REST API v1 with 429 retry."""
    url = f"{API_BASE}/{path.lstrip('/')}"
    headers = {
        "Authorization": f"Bearer {API_KEY}",
        "Accept": "application/json",
    }

    response = requests.get(url, headers=headers, params=params, timeout=15)

    if response.status_code == 429:
        retry_after = int(response.headers.get("Retry-After", "5"))
        time.sleep(retry_after)
        response = requests.get(url, headers=headers, params=params, timeout=15)

    response.raise_for_status()
    return response.json()


if __name__ == "__main__":
    # 1. Fetch iPhone 16 specs and 4-carrier net pricing
    detail = apa_get("/products/iphone-16", params={"affiliate": "raw"})
    product = detail["product"]
    sku_128 = product["skus"][0]

    print(f"Model: {product['name']} ({product['specSheet']['flat']['soc']})")
    print(f"Apple Store Retail: JPY {sku_128['carrierComparison']['apple']['currentPrice']:,}")

    for carrier_id in ("docomo", "au", "softbank", "rakuten"):
        c = sku_128["carrierComparison"].get(carrier_id)
        if c:
            eff = c["effectivePrices"]
            print(
                f"  {carrier_id}: Retail JPY {eff['bulk']:,} / "
                f"2-Yr Return (with MNP) JPY {eff['return2YrWithMnp']:,}"
            )

    # 2. Fetch live Apple Certified Refurbished iPad stock
    refurb = apa_get("/refurbished", params={"category": "ipad", "affiliate": "raw"})
    print(f"\nRefurbished iPads in stock: {refurb['meta']['totalCount']} (Cache: {refurb['meta']['cache']})")
    for item in refurb["items"][:5]:
        print(
            f"  - {item['title']}: JPY {item['refurbishedPrice']:,} "
            f"(-{item['discountPercent']}% off retail / {item['url']})"
        )
```

---

## 9. Official Remote MCP Server (`POST /api/mcp`)

Apple Price Atlas provides an official remote **MCP (Model Context Protocol)** server endpoint supporting both **OAuth 2.1 (Authorization Code + PKCE `S256`, RFC 7591 Dynamic Client Registration, and RFC 8414 / RFC 9728 Metadata Discovery)** and direct `apa_live_...` API key authentication. You can connect from Google Gemini App (Connected Apps Platform), Claude Web, Antigravity, Cursor, Claude Code, and more simply by entering the server URL.

### 9.1 Endpoint Overview & Protocol Specification

| Property | Specification |
| :--- | :--- |
| **Endpoint URL** | `POST https://apple.azarin.me/api/mcp` (supports optional `?affiliate=default\|raw` query override) |
| **Transport** | **Stateless Streamable HTTP** (JSON-RPC 2.0 single request objects and batch arrays) |
| **Supported Protocol Versions** | `2025-06-18` and `2025-03-26` (falls back to `2025-03-26` for other requested versions) |
| **Server Info (`serverInfo`)** | `{ "name": "apple-price-atlas", "version": "1.0.0" }` |
| **Authentication** | • **Remote OAuth 2.1**: `Authorization: Bearer apa_oat_...` (PKCE `S256`, RFC 7591 Dynamic Client Registration, 30-day access tokens + 180-day rotating `apa_ort_...` refresh tokens)<br>• **Direct API Key**: Same headers as REST API v1 (`Authorization: Bearer apa_live_...` or `X-API-Key: apa_live_...`)<br>• Unauthenticated requests return `401 Unauthorized` with `WWW-Authenticate: Bearer realm="apple-price-atlas", resource_metadata="https://apple.azarin.me/.well-known/oauth-protected-resource"` |
| **OAuth Discovery & Endpoints** | • Protected Resource Metadata (RFC 9728): `/.well-known/oauth-protected-resource`<br>• Authorization Server Metadata (RFC 8414 / OIDC): `/.well-known/oauth-authorization-server`, `/.well-known/openid-configuration`<br>• OAuth 2.1 Endpoints: `POST /api/oauth/register`, `GET/POST /api/oauth/authorize`, `POST /api/oauth/token`, `POST /api/oauth/revoke` |
| **HTTP Method Behavior** | • `POST`: Executes JSON-RPC 2.0 requests (notifications without `id`, such as `notifications/*`, return empty `202 Accepted`)<br>• `OPTIONS`: CORS preflight (`204 No Content`)<br>• `GET` / `DELETE`: Returns `405 Method Not Allowed` with CORS headers per stateless Streamable HTTP spec |
| **Affiliate Link Mode** | Every commerce URL (Rakuten Ichiba, Yahoo! Shopping, Amazon.co.jp) in tool outputs automatically respects the underlying API key's `link_mode` (`default` vs. `direct`→`raw`, including OAuth-managed keys) or `?affiliate=` query parameter. Official `apple.com` links are never modified. |

### 9.2 Quota & Rate-Limit Rules (`tools/call` Only)

To prevent AI client handshakes and tool discovery from consuming your per-minute rate limit or request counters, **API key authentication is decoupled from quota consumption**:

| JSON-RPC Method | API Key Validation (`401`/`403` on failure) | Rate-Limit Window (`rate_limits`) & `request_count` |
| :--- | :---: | :--- |
| `initialize` | Enforced | **Zero quota consumed (`consumeQuota: false`)** |
| `notifications/initialized` (and `notifications/*`) | Enforced | **Zero quota consumed (`consumeQuota: false`)** |
| `ping` | Enforced | **Zero quota consumed (`consumeQuota: false`)** |
| `tools/list` | Enforced | **Zero quota consumed (`consumeQuota: false`)** |
| **`tools/call`** (single or batch containing 1+ calls) | Enforced | **Consumes quota (`consumeQuota: true`)**<br>`user`: 60 req/min / `admin`: 300 req/min / `owner`: unlimited (HTTP `429` when exceeded) |

### 9.3 Client Connection & Configuration Examples

#### A. Remote OAuth 2.1 Clients (Google Gemini App / Claude Web / Antigravity, etc.)

Clients that support MCP OAuth 2.1 Metadata Discovery (RFC 8414 / RFC 9728) and Dynamic Client Registration (RFC 7591) can connect with just the server URL:

1. In your client's Add Custom MCP Server / Connected App dialog, enter:
   - **MCP Server URL**: `https://apple.azarin.me/api/mcp`
   - **Client ID / Client Secret**: **Leave blank** (automatically discovered and registered via RFC 7591)
2. In the browser authorization page that opens, approve access using either:
   - **Method 1 (Recommended)**: Choose your link output mode (`default` or `direct`) and click **"Approve with Cloudflare Access"** using your approved member email.
   - **Method 2**: Paste an existing `apa_live_...` API key.
3. Once connected, the OAuth key appears in the Developer Console (`https://apple.azarin.me/developers/`) with an `OAuth` badge, where you can monitor usage counts, switch link output modes (`default` / `direct`), or revoke access anytime.

#### B. Direct Streamable HTTP with API Key (Antigravity / Cursor / Claude Code, etc.)

You can copy pre-filled MCP configuration JSON snippets directly from the Developer Console (`https://apple.azarin.me/developers/`) right after issuing a key or inside the **API Reference & Sandbox** tab.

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

#### C. Via `mcp-remote` Bridge (Local `stdio`-Only Clients such as Claude Desktop)

For local `stdio`-only MCP clients, bridge over `npx mcp-remote`:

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

### 9.4 Available MCP Tools (All 9 Tools)

All 9 tools return concise, context-window-friendly JSON payloads and report invalid arguments or missing product IDs using actionable `{ isError: true, content: [...] }` tool results so AI agents can self-correct without protocol errors. Before the New Year Sale ends (`phase !== "ended"`), `search_products`, `get_product_detail`, `compare_products`, and `search_by_budget` also automatically attach `newYearSale` metadata to eligible models.

| Tool Name | Description | Parameters |
| :--- | :--- | :--- |
| **`search_products`** | Search the Apple product catalog across all 8 categories (historical to current) by keyword, category, and sales status; returns product IDs, names, release dates, SoC, and lowest direct/used prices. | • `category` *(optional string)*: `iphone`, `ipad`, `mac`, `watch`, `vision`, `airpods`, `tv-home`, `accessories`, `all`<br>• `query` *(optional string)*: Space-separated AND query (name, SoC, A-number, J/A part number, etc.)<br>• `discontinued` *(optional boolean)*: `false` = active only, `true` = discontinued only<br>• `hatsuuriOnly` *(optional boolean)*: `true` = New Year Sale 2027 eligible models (33 models) only<br>• `limit` *(optional int)*: Default `20` (max `100`)<br>• `offset` *(optional int)*: Default `0` |
| **`get_product_detail`** | Retrieve 32+ structured hardware specs (`specSheet`), per-SKU Apple Store pricing & price history, FX analysis, 4-carrier net cost breakdown, and used/refurbished summaries for a single model. | • `productId` *(**required** string)*: Product ID, product name, or internal Identifier (e.g., `"iphone-16"`, `"watch-s10"`)<br>• `storage` *(optional string)*: Filter to a specific capacity/SKU label/part number (e.g., `"128GB"`, `"42mm"`) |
| **`get_used_prices`** | Fetch real-time cross-mall used and unused shop inventory and lowest-price rankings for a model/capacity or search query (backed by 10-min edge cache & pre-collected fallback). | • `productId` *(optional string)*: Catalog product ID or name<br>• `storage` *(optional string)*: Capacity or SKU filter (e.g., `"128GB"`, `"256GB"`)<br>• `query` *(conditional string)*: Search query (required when `productId` is omitted)<br>• `limit` *(optional int)*: Default `15` (max `50`) |
| **`get_refurbished_stock`** | Fetch live Apple Certified Refurbished stock, retail discount amounts/percentages, and price deltas vs. used market lows (backed by 15-min edge cache & static snapshot fallback). | • `category` *(optional string)*: Category filter (`mac`, `ipad`, `iphone`, `watch`, `airpods`, `tv-home`, `accessories`, `vision`, `all`)<br>• `query` *(optional string)*: Space-separated AND search query (e.g., `"M3"`, `"MacBook Air"`)<br>• `limit` *(optional int)*: Default `20` (max `100`) |
| **`compare_products`** | Compare 2–4 Apple models side-by-side across spec differences (`differences` vs. `common`) and lowest prices (Apple Store direct, used market, Certified Refurbished, and 4-carrier 2-yr return / MNP). | • `productIds` *(**required** string[])*: Array of 2–4 product IDs (e.g., `["iphone-15", "iphone-16"]`; supports `"iphone-16:256GB"` SKU suffix)<br>• `onlyDifferences` *(optional boolean)*: Default `true` (separates differing specs into `differences` and shared specs into `common`)<br>• `mnp` *(optional boolean)*: Apply MNP discount to carrier pricing (default `true`) |
| **`search_by_budget`** | Find the highest-performing Apple products within a maximum JPY budget, ranked by `computePerformanceScore` (ties broken by lowest price), with best purchase route and URL. | • `maxBudgetJpy` *(**required** number)*: Max tax-included budget in JPY (e.g., `100000`)<br>• `category` *(optional string)*: Default `"all"`<br>• `includeUsed` *(optional boolean)*: Include used/unused listings (default `true`)<br>• `onlyNew` *(optional boolean)*: Restrict to active Apple Store new models only (default `false`)<br>• `includeCarrierProgram` *(optional boolean)*: Include 4-carrier 2-yr return net costs (default `false`)<br>• `mnp` *(optional boolean)*: Apply MNP discount to carrier programs (default `true`)<br>• `limit` *(optional int)*: Default `12` (max `30`) |
| **`get_new_year_sale`** | Fetch Apple Japan's New Year Sale 2027 (Jan 2–5) comparison across all 33 eligible models (direct price, Apple Gift Card reward, effective price, live Certified Refurbished low, used low, `bestOption` verdict, 4 uncataloged items, and 13 notable exclusions; returns archive after Jan 5). | • `category` *(optional string)*: `all`, `iphone`, `mac`, `ipad`, `watch`, `airpods`, `tv-home`, `accessories`<br>• `sortBy` *(optional string)*: `"return_rate"` (default) \| `"gift_card"` \| `"effective_price"` |
| **`get_sale_campaign`** | List all seasonal Apple Japan promotions or fetch full campaign details across `"hatsuuri-2027"` (New Year Sale 2027), `"shingakki-2026"` (Back to School 2026 Education Campaign), and `"hatsuuri-2026"` (New Year Sale 2026) to compare rewards and effective prices across years. | • `campaignId` *(optional string)*: `"list"` (default) \| `"hatsuuri-2027"` \| `"shingakki-2026"` \| `"hatsuuri-2026"` (aliases like `gakusei-2026` supported)<br>• `category` *(optional string)*: `all`, `iphone`, `mac`, `ipad`, `watch`, `airpods`, `tv-home`, `accessories`<br>• `period` *(optional string)*: `"all"` (default) \| `"latest"` \| `"early"`<br>• `sortBy` *(optional string)*: `"return_rate"` (default) \| `"gift_card"` \| `"effective_price"` \| `"total_savings"` |
| **`get_edu_pricing`** | Retrieve year-round Apple Education Store pricing across all 31 active eligible models (17 Mac, 6 iPad, 3 newly added Apple Watch [limit 1/yr], and 5 Accessories) in Japan (`JPY`, with live Certified Refurbished & used `bestOption` comparison) or the U.S. (`USD`). | • `category` *(optional string)*: `all`, `mac`, `ipad`, `watch`, `accessories`<br>• `currency` *(optional string)*: `"JPY"` (default) \| `"USD"`<br>• `sortBy` *(optional string)*: `"discount_rate"` (default) \| `"savings"` \| `"edu_price"`<br>• `recentlyAddedOnly` *(optional boolean)*: `true` = newly added Education models (Apple Watch) only |

---

## 10. Terms of Service & Privacy Policy

Use of the Apple Price Atlas Public REST API and Developer Console is governed by the following policies:

- **API Terms of Service**: [https://apple.azarin.me/terms/?section=api](https://apple.azarin.me/terms/?section=api)
- **Link Output & Affiliate Mode Policy**: [https://apple.azarin.me/terms/?section=affiliate](https://apple.azarin.me/terms/?section=affiliate)
- **Privacy Policy (API & Developer Console Data Handling)**: [https://apple.azarin.me/privacy/?section=api](https://apple.azarin.me/privacy/?section=api)
