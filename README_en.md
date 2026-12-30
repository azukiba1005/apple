# Apple Price Atlas

[日本語版](./README.md) | 📘 [Public REST API & Key Spec (API_en.md)](./API_en.md)

**Comprehensive Comparison Database & Public REST API Platform for Apple Specs, Carrier Pricing, Used Market, and Price History**

[![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-Build-646CFF?logo=vite&logoColor=white)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-UI-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Pages_%26_Workers_%26_D1-F38020?logo=cloudflare&logoColor=white)](https://pages.cloudflare.com/)
[![GitHub Actions](https://img.shields.io/badge/GitHub_Actions-Automation-2088FF?logo=githubactions&logoColor=white)](https://github.com/features/actions)
[![License](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)

🔗 **Live Website:** [https://apple.azarin.me](https://apple.azarin.me)  
🔑 **Developer Console & API Access:** [https://apple.azarin.me/developers/](https://apple.azarin.me/developers/)

---

## Overview & Background

When comparing and purchasing Apple products (iPhone, iPad, Mac, Apple Watch, AirPods, TV & Home, Accessories, and Apple Vision Pro) in Japan, critical pricing data—such as Apple Store retail prices, carrier installment/return programs across the 4 major carriers (docomo, au, SoftBank, Rakuten Mobile), Apple Certified Refurbished stock, used market prices, and historical exchange rate trends—is scattered across multiple websites. Furthermore, practical hardware differences (e.g., whether a USB-C port supports 480Mbps USB 2 or 10Gbps USB 3, whether a Japanese model supports a physical nano-SIM or is dual-eSIM only, Apple Watch case material pricing across Aluminum / Titanium / Stainless Steel, or exact Intel Mac CPU/GPU model numbers) are difficult to compare side by side.

**Apple Price Atlas** unifies real-time market pricing and 61 granular technical specifications across 8 spec groups into a single platform, enabling users to immediately identify the most cost-effective model and purchasing route—and exposes the entire dataset to external applications via a **Public REST API (v1)**.

---

## Key Features

### 1. Cross-Model Comparison (All 8 Categories, 61 Specs & 4-Carrier Pricing)
- **8 Categories / 400+ Models / 8 Spec Groups (61 Fields)**:
  - Covers **iPhone, iPad, Mac, Apple Watch, AirPods, TV & Home (Apple TV & HomePod), Accessories (AirTag, Apple Pencil, Studio Display, Pro Display XDR, etc.), and Vision (Apple Vision Pro)**.
  - Merges internal hardware data from AppleDB (Identifiers, A-number Model Numbers, Board IDs, lithography process) with a curated practical spec dictionary—cleanly separating Apple Silicon `SoC` specs from Intel / PowerPC Mac `CPU` and `GPU` model numbers, while adding dedicated TV & Home acoustic/smart-home specs (Thread/Matter, temp/humidity sensors) and accessory/display specs (UWB precision finding, Apple Pencil hover/pressure, Thunderbolt host power delivery).
  - **Rich SKU Variant Comparison**: Compare Apple Watch SKUs by case material (Aluminum, Titanium, Stainless Steel, Ceramic), automatically compute per-unit prices for multi-pack items (e.g., AirTag 4-Pack), and compare display glass variants (Standard glass vs. Nano-texture glass).
- **Carrier Net Cost & MNP Discount Simulation**: Instantly toggle between full retail price, 2-year return program net cost, and MNP/new contract discounts across Apple Store and Japan's 4 major carriers, automatically highlighting the lowest price.
- **Smart Diff Filter & Auto-Row Pruning**: Features a "Show Differences Only" toggle and automatically hides spec rows that do not apply to any currently selected models (e.g., hiding SIM specs when comparing Macs).
- **Reverse Budget Search**: Filter and discover optimal models based on a target budget across new, used, and 2-year carrier return options.
- **Bilingual JP/EN (JPY / U.S. USD), Education Store URL Prefixes & `/event/` Smart Hub**:
  - Supports Apple-style URL prefixes across all views: `/` (Japanese · JPY), `/en/` (English · U.S. Apple Store USD), `/jp-edu/` (Japanese · Education Store JPY), and `/en-edu/` (English · U.S. Education Store USD). Education Store mode automatically filters to all 31 active eligible models across Mac, iPad, **newly added Apple Watch (1-unit/year limit)**, and eligible Accessories.
  - Visiting `/event/` automatically redirects to the active/preview seasonal campaign path during promotions, or displays an off-season status screen with direct links to past campaign archives when no event is running.

### 2. Trade-In & Upgrade Net Cost Simulator
- Select your current device, storage capacity, and selling route (flea market app, used shop buyback, or Apple Trade In) to calculate the exact net upgrade cost and spec improvements for every compared model.

### 3. Real-Time Used & Unused Market Comparison
- **Hybrid Inventory Search Engine**: Fetches real-time listings across major Japanese e-commerce malls, ranked from lowest to highest price.
- **Strict Title Validation Filter**: Uses custom regex cleansing to automatically exclude cases, screen protectors, replacement parts, junk items, mismatched storage capacities, and different sub-models (Pro / Max / mini / Plus). Automatically detects item condition (Unused / Grade A / B / C) and SIM-free status from listing titles.
- **Resale Value Retention**: Automatically calculates the resale value percentage and price difference relative to the original or final Apple Store retail price.

### 4. Real-Time Apple Certified Refurbished Tracker
- Fetches live inventory and pricing directly from Apple Certified Refurbished feeds.
- Automatically matches refurbished listings with catalog SKUs to compare discounts against both original retail prices and current used market lows.

### 5. Price Revision Timeline & Launch FX Analysis
- Visualizes historical domestic price revisions (price hikes and drops) across generations.
- Analyzes the divergence between US launch prices (USD), historical market exchange rates, and Apple's implied JPY exchange rates.

### 6. Multi-Format Export & Sharing
- Export comparison cards and spec tables directly as **PNG images** (download or copy to clipboard).
- Generate shareable comparison URLs, post directly to X (formerly Twitter), or export tables to **Excel, Markdown, and CSV**.

### 7. Public REST API (v1), Official Remote MCP & Developer Console
- **JSON REST API (`/api/v1/*`)**: Provides 7 endpoints for full catalog search (`/products`), single-model full specs + 4-carrier pricing + Education pricing + FX analysis (`/products/:id`), year-round Apple Education Store pricing & comparison in JPY/USD (`/edu-pricing`), real-time cross-mall used listings (`/used-price`), live Apple Certified Refurbished stock (`/refurbished`), New Year Sale 2027 comparison (`/new-year-sale`), and unified seasonal sale & Back-to-School campaign archives (`/campaigns`: New Year Sale 2027, Back to School 2026, New Year Sale 2026) with full CORS support (`Access-Control-Allow-Origin: *`).
- **Official Remote MCP Server (`POST /api/mcp`)**: Supports OAuth 2.1 (PKCE `S256` + RFC 7591 Dynamic Client Registration) and Bearer API keys across all 9 MCP tools (`search_products`, `get_product_detail`, `get_used_prices`, `get_refurbished_stock`, `compare_products`, `search_by_budget`, `get_new_year_sale`, `get_sale_campaign`, `get_edu_pricing`).
- **SHA-256 Hashed API Keys & 3-Tier Role Quotas**: Plaintext API keys (`apa_live_...`) are shown only once upon creation; only Web Crypto API **SHA-256 digests** are stored in Cloudflare D1. Enforces per-key rate limits across 3 roles: `owner` (unlimited), `admin` (`300 req/min`), and `user` (`60 req/min`).
- **Dynamic Affiliate vs. Clean Direct URL Switching**: Switch per API key (`link_mode`) or per request (`?affiliate=default|raw`) between operator affiliate links and clean, unwrapped direct URLs (`raw`) ready for custom affiliate link conversion in your own apps.
- **Zero Trust Developer Console**: Integrates a Cloudflare Turnstile-protected public application form, two-way interactive Slack Block Kit approval workflows (switchable or dual-mode with Discord), automated Resend approval emails, and real-time Cloudflare Zero Trust (Access) policy synchronization.
- 👉 **See [Public REST API & Key Spec (API_en.md)](./API_en.md) for full endpoint documentation, schemas, and code samples.**

---

## UI/UX Design Philosophy (Apple HIG & Liquid Glass Design)

- **Soft-Contrast Light Mode**: Built around Apple's signature `#f5f5f7` off-white palette and `tabular-nums` typography to prevent eye strain during dense spec and price comparisons.
- **Liquid Glass Material**: Applies multi-layered specular highlights (`inset box-shadow`) and high-saturation backdrop blur (`backdrop-filter: blur() saturate()`) to navigation docks, sticky headers, and bottom sheets.
- **Mobile-First 2-Column Layout & Native Gestures**:
  - On mobile viewports, the table dynamically restructures into a zero-horizontal-scroll **2-column side-by-side layout** (full-width spec label row above a 2-column value grid).
  - The used shop comparison modal functions as a native-style bottom sheet supporting touch swipe-down gestures to dismiss.

---

## System Architecture

```mermaid
flowchart TB
    subgraph Client["Browser / External API Clients"]
        UI["Apple HIG / Liquid Glass UI\n(Compare / Trade-In / Refurbished / FX Views)"]
        DevConsole["Developer Console (/developers/)\n(Application Form / Key Management / Review UI)"]
        ExtClient["External Apps & Scripts\n(REST API v1 Consumers)"]
    end

    subgraph Security["Zero Trust & Integrations"]
        Turnstile["Cloudflare Turnstile\n(Bot Verification)"]
        CF_Access["Cloudflare Zero Trust Access\n(Member Auth / Automated Policy Sync)"]
        ChatResend["Slack (Block Kit / HMAC) & Discord & Resend\n(Interactive One-Click Review / Approval Emails)"]
    end

    subgraph Edge["Cloudflare Pages & Workers (Edge Runtime)"]
        Static["Static Assets & Datasets\n(products.json / used-prices.json / refurbished.json)"]
        WebAPI["Frontend Edge APIs\n(/api/used-price, /api/refurbished)"]
        PublicV1["Public REST API v1 & Remote MCP\n(/api/v1/products*, /used-price, /refurbished, /new-year-sale, /campaigns, /api/mcp)"]
        PortalAPI["Portal & Application APIs\n(/api/apply, /api/application-status, /api/portal/*)"]
        D1[("Cloudflare D1 (SQLite)\n(allowed_users / api_keys / rate_limits / api_applications)")]
        EdgeCache[("Cloudflare Cache API\n(Edge Cache: 10–15 min)")]
    end

    subgraph Pipeline["Data Pipeline (Node.js & GitHub Actions)"]
        BuildScript["scripts/build-products.mjs\n(8-Category Catalog & Spec Build)"]
        SpecDict["scripts/spec-enrichment.mjs & data/specs/*\n(Apple Silicon / Intel Mac / TV & Home / Accessory Specs)"]
        PriceBatch["scripts/fetch-live-prices.mjs & fetch-refurbished.mjs\n(Scheduled Carrier, Used & Refurbished Updaters)"]
        Catalog[("data/catalog/*.json (8 Categories)\ndata/cache/*.json")]
    end

    subgraph External["External Data Sources"]
        AppleDB["AppleDB Master Data"]
        Malls["E-Commerce Malls (Yahoo! Shopping API / Rakuten)"]
        AppleRefurb["Apple Certified Refurbished Store / Feeds"]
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

### Technical Highlights
1. **Build-Time Data Integration + On-Demand Edge APIs**
   - Static hardware specs and catalog structures across all 8 categories are compiled at build time by merging `appledb-main.json` with modular enrichment dictionaries (`data/specs/*.mjs`) into `products.json` for instant initial rendering.
   - Volatile data—such as individual used shop listings and live refurbished stock—is fetched on demand via Cloudflare Pages Functions (Workers).
2. **Zero-Knowledge API Key Storage & Zero Trust Onboarding**
   - API keys are generated with 24-byte CSPRNG entropy and stored exclusively as SHA-256 hashes in Cloudflare D1.
   - Combines Cloudflare Turnstile bot protection, HMAC-SHA256 verified Slack Block Kit interactive approval buttons (with `waitUntil` async execution, switchable/dual-mode with Discord), automated Cloudflare Access policy syncing, and Resend transactional emails in a unified serverless workflow.
3. **Mode-Safe Edge Caching with Cloudflare Cache API**
   - Used market searches (`s-maxage=600`) and refurbished stock queries (`s-maxage=900`) cache normalized base payloads at the Cloudflare edge and apply `affiliateMode` (`default` / `raw`) dynamically at response time, ensuring millisecond responses and zero cross-mode URL leakage.
4. **Idempotent Affiliate & Clean Direct URL Engine**
   - Centralizes multi-stage affiliate unwrapping, tracking parameter stripping, and double-encoding prevention (`scripts/lib/moshimo.mjs` / `src/utils/moshimo.ts`)—preventing redirect errors on iOS Safari while providing canonical direct URLs for API consumers.

---

## Directory Structure

```text
├── API.md                       # Public REST API (v1) & API Key Specification (Japanese)
├── API_en.md                    # Public REST API (v1) & API Key Specification (English)
├── README.md                    # Project documentation (Japanese)
├── README_en.md                 # Project documentation (English)
├── .dev.vars.example            # Cloudflare Pages / Wrangler local development secrets template
├── wrangler.toml                # Cloudflare Pages / Workers / D1 binding configuration
├── .github/
│   └── workflows/
│       └── update-prices.yml    # Scheduled price & catalog update workflow
├── data/
│   ├── catalog/                 # 8-category product catalog JSONs (iphone, ipad, mac, watch, airpods, tv-home, accessories, vision)
│   ├── specs/                   # Practical spec dictionaries (chips, intel-mac, iphone, ipad, mac, watch-airpods, tv-home-accessories)
│   ├── cache/                   # AppleDB master data, FX rates, and cached price/refurbished JSONs
│   └── presets.mjs              # Comparison preset definitions
├── functions/
│   ├── _middleware.js           # Global maintenance middleware (auto-bypasses /api/*)
│   └── api/
│       ├── v1/                  # Public REST API (v1) endpoints
│       │   ├── products/        # GET /api/v1/products & GET /api/v1/products/:id
│       │   ├── edu-pricing.js   # GET /api/v1/edu-pricing (31 active Education Store models in JPY/USD)
│       │   ├── new-year-sale.js # GET /api/v1/new-year-sale (New Year Sale 2027 live comparison & archive)
│       │   ├── campaigns.js     # GET /api/v1/campaigns (unified sale & Back to School 2026/2027 archives)
│       │   ├── used-price.js    # GET /api/v1/used-price (10-min Edge Cache + pre-collected fallback)
│       │   └── refurbished.js   # GET /api/v1/refurbished (15-min Edge Cache + STATIC_FALLBACK)
│       ├── mcp.js               # POST /api/mcp (Official Remote MCP Server - all 9 tools)
│       ├── portal/              # Cloudflare Access-protected Developer Console APIs (keys, users, applications, me, login, sync-access)
│       ├── slack/               # Slack Interactivity webhook (HMAC-SHA256 verification & waitUntil async review)
│       ├── discord/             # Discord Interactions webhook (Ed25519 verification & one-click review)
│       ├── apply.js             # Public API access application endpoint (Turnstile + IP rate limit)
│       ├── application-status.js# Privacy-safe public application status checker
│       ├── used-price.js        # Frontend used market ranking Worker
│       └── refurbished.js       # Frontend Apple Certified Refurbished live parser Worker
├── migrations/
│   ├── 0001_api_platform.sql    # Cloudflare D1 schema (allowed_users, api_keys, rate_limits)
│   ├── 0002_api_applications.sql# Cloudflare D1 schema (api_applications)
│   └── 0003_slack_notifications.sql # Cloudflare D1 schema (api_application_notifications)
├── public/                      # Compiled static JSONs (products.json, used-prices.json, refurbished.json) & assets
├── scripts/
│   ├── lib/                     # Shared API auth (api-platform.mjs), review workflow (approval.mjs), Slack client (slack.mjs), URL engine (moshimo.mjs)
│   ├── build-products.mjs       # Build script merging catalogs, AppleDB, and spec dictionaries
│   ├── spec-enrichment.mjs      # Spec enrichment & normalization engine
│   ├── fetch-live-prices.mjs    # 4-carrier & used market batch updater and live search module
│   └── fetch-refurbished.mjs    # Apple Certified Refurbished feed parser & SKU matcher
└── src/
    ├── components/              # Feature views & modals (CompareView, DevelopersView, RefurbishedView, TimelineView, LaunchFxView, LegalViews, etc.)
    ├── utils/                   # Client-side URL normalization & affiliate link utilities
    ├── usedPrice.ts             # Client-side used price fetcher & title filtering logic
    ├── App.tsx                  # Application root & state management
    └── main.tsx                 # Entry point
```

---

## Getting Started

### 1. Prerequisites
- Node.js 20.x or higher (frontend build also works on Node.js 18.x+)
- npm

### 2. Installation
```bash
npm install
```

### 3. Environment Variables
Create a `.env` file (or copy `.dev.vars.example` to `.dev.vars` when using Wrangler) in the project root and configure variables as needed (all affiliate, proxy, Slack/Discord, and Zero Trust variables are optional and safely skip or fall back if omitted):

```env
# Yahoo! Shopping API Client ID
YAHOO_CLIENT_ID=your_yahoo_client_id

# Moshimo Affiliate IDs (Server-side / Batch scripts)
MOSHIMO_RAKUTEN_AID=your_rakuten_aid
MOSHIMO_YAHOO_AID=your_yahoo_aid
MOSHIMO_AMAZON_AID=your_amazon_aid

# Moshimo Affiliate IDs (Frontend)
VITE_MOSHIMO_RAKUTEN_AID=your_rakuten_aid
VITE_MOSHIMO_YAHOO_AID=your_yahoo_aid
VITE_MOSHIMO_AMAZON_AID=your_amazon_aid

# Optional: Proxy URL for search data fetching
RAKUTEN_PROXY_URL=

# Optional: Public REST API & Developer Console (Cloudflare Pages / D1 / Zero Trust / Turnstile)
OWNER_EMAIL=owner@example.com
CF_ACCOUNT_ID=your_cloudflare_account_id
CF_ACCESS_APP_ID=your_access_application_id
CF_ACCESS_POLICY_ID=your_access_policy_id
CF_API_TOKEN=your_cloudflare_api_token
TURNSTILE_SITE_KEY=your_turnstile_site_key
TURNSTILE_SECRET_KEY=your_turnstile_secret_key
RESEND_API_KEY=your_resend_api_key

# Optional: Admin Review Notifications (Slack / Discord switch or dual-mode: 'auto' | 'slack' | 'discord' | 'both' | 'none')
# Can share the same Slack App (SLACK_BOT_TOKEN) as azarin.me with a separate SLACK_CHANNEL_ID
NOTIFICATION_PROVIDER=slack
SLACK_BOT_TOKEN=xoxb-your-slack-bot-token
SLACK_CHANNEL_ID=C0000000000
SLACK_SIGNING_SECRET=your_slack_signing_secret
SLACK_WEBHOOK_URL=

# Optional: Discord Integration (for dual-mode or legacy compatibility)
DISCORD_BOT_TOKEN=your_discord_bot_token
DISCORD_CHANNEL_ID=your_discord_channel_id
DISCORD_PUBLIC_KEY=your_discord_public_key
```

### 4. Build Catalog Data & Run Dev Server
```bash
# Build integrated catalog & spec data (generates public/products.json)
npm run build:data

# (Optional) Apply Cloudflare D1 schema migrations locally
npx wrangler d1 migrations apply apple-price-atlas-db --local

# Start local development server
npm run dev

# Build for production
npm run build
```

---

## Author

**Azarin (あざりん)**
- **Web / Portfolio:** [https://azarin.me](https://azarin.me)
- **Service URL:** [https://apple.azarin.me](https://apple.azarin.me)
- **API Documentation:** [API_en.md](./API_en.md) / [API.md](./API.md)
- **YouTube:** [@azarin_official](https://www.youtube.com/@azarin_official) / [@azarin_official_gajyettoch](https://www.youtube.com/@azarin_official_gajyettoch)

---

## Disclaimer & License

- Apple, iPhone, iPad, Mac, Apple Watch, AirPods, Apple TV, HomePod, Apple Vision Pro, and other product names and logos referenced in this project are trademarks or registered trademarks of Apple Inc.
- All prices, stock statuses, carrier program calculations, and trade-in estimates are provided for reference at the time of retrieval. Always verify final pricing and contract terms on the official Apple website, carrier stores, or respective retail shops.
- This project is licensed under the [MIT License](./LICENSE).
