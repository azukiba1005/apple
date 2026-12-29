import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Code2,
  Cookie,
  ExternalLink,
  FileText,
  KeyRound,
  Link2,
  Lock,
  Scale,
  Shield,
  ShieldCheck,
} from 'lucide-react';
import { openCookieSettings } from './CookieConsent';

export type LegalViewKind = 'terms' | 'privacy';

interface LegalViewProps {
  section?: string | null;
  onNavigateView: (view: 'app' | 'developers' | 'terms' | 'privacy', section?: string | null) => void;
}

const cardCls = 'apple-card rounded-3xl';
const pillBtnCls =
  'inline-flex items-center gap-1.5 rounded-full bg-[#f5f5f7] px-3.5 py-1.5 text-xs font-medium text-[#1d1d1f] transition hover:bg-[#e8e8ed] active:scale-[0.98]';

function useSectionAutoScroll(prefix: string, section?: string | null) {
  const [highlighted, setHighlighted] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!section) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      setHighlighted(null);
      return;
    }
    const targetId = `${prefix}-${section}`;
    const timer = window.setTimeout(() => {
      const el = document.getElementById(targetId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        setHighlighted(section);
      }
    }, 60);
    const clearTimer = window.setTimeout(() => setHighlighted(null), 3200);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(clearTimer);
    };
  }, [prefix, section]);

  return highlighted;
}

export function TermsView({ section, onNavigateView }: LegalViewProps) {
  const highlighted = useSectionAutoScroll('terms-section', section);

  const sectionCardCls = (secKey?: string) =>
    `${cardCls} scroll-mt-24 p-5 sm:p-7 transition-all duration-500 ${
      secKey && highlighted === secKey
        ? 'ring-2 ring-[#0071e3] shadow-[0_12px_36px_rgba(0,113,227,0.12)]'
        : ''
    }`;

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => onNavigateView('app')}
          className="inline-flex items-center gap-1.5 rounded-full bg-white/90 px-4 py-2 text-xs sm:text-sm font-medium text-[#1d1d1f] border border-black/[0.06] shadow-sm transition hover:bg-white active:scale-[0.98]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>比較ツールへ戻る</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/developers/"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              onNavigateView('developers');
            }}
            className={pillBtnCls}
          >
            <Code2 className="h-3.5 w-3.5 text-[#0071e3]" />
            <span>API・開発者コンソール</span>
          </a>
          <a
            href="/privacy/"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              onNavigateView('privacy');
            }}
            className={pillBtnCls}
          >
            <Shield className="h-3.5 w-3.5 text-[#6e6e73]" />
            <span>プライバシーポリシー</span>
          </a>
        </div>
      </div>

      {/* Hero Header */}
      <div className={`${cardCls} p-6 sm:p-8`}>
        <div className="inline-flex items-center gap-1.5 rounded-full bg-[#0071e3]/10 px-3 py-1 text-xs font-semibold text-[#0071e3]">
          <FileText className="h-3.5 w-3.5" />
          <span>Terms of Service &amp; API Platform Terms</span>
        </div>
        <h1 className="mt-3 text-2xl sm:text-3xl font-bold tracking-tight text-[#1d1d1f]">
          利用規約・API利用規約
        </h1>
        <p className="mt-2 text-xs sm:text-sm text-[#6e6e73] leading-relaxed">
          制定日: 2026年11月2日 ／ 最終改定日: 2026年12月11日（API利用申請・Slack審査通知連携・Turnstileボット対策・Cloudflare Access対応）
        </p>
        <p className="mt-4 text-sm leading-relaxed text-[#1d1d1f]/90">
          この利用規約（以下「本規約」）は、「Apple Price Atlas」（<code className="rounded bg-[#f5f5f7] px-1.5 py-0.5 text-xs">apple.azarin.me</code>、以下「当サービス」）が提供するWebアプリケーション、データベース比較・出力機能、ならびに外部連携用の公開REST API（以下「Apple Price Atlas API」）および開発者コンソールの利用条件を定めるものです。当サービスまたはAPIをご利用いただくことで、本規約に同意したものとみなされます。
        </p>

        {/* Quick Anchor Pills */}
        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-black/[0.06] pt-4">
          <span className="text-xs font-medium text-[#6e6e73]">セクション直リンク:</span>
          <a
            href="/terms/"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              onNavigateView('terms', null);
            }}
            className={`rounded-full px-3 py-1 text-xs font-medium transition ${
              !section ? 'bg-[#1d1d1f] text-white' : 'bg-[#f5f5f7] text-[#1d1d1f] hover:bg-[#e8e8ed]'
            }`}
          >
            規約全体
          </a>
          <a
            href="/terms/?section=api"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              onNavigateView('terms', 'api');
            }}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition ${
              section === 'api'
                ? 'bg-[#0071e3] text-white'
                : 'bg-[#0071e3]/10 text-[#0071e3] hover:bg-[#0071e3]/15'
            }`}
          >
            <KeyRound className="h-3 w-3" />
            <span>API利用規約・ロール権限</span>
          </a>
          <a
            href="/terms/?section=affiliate"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              onNavigateView('terms', 'affiliate');
            }}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition ${
              section === 'affiliate'
                ? 'bg-[#0071e3] text-white'
                : 'bg-[#0071e3]/10 text-[#0071e3] hover:bg-[#0071e3]/15'
            }`}
          >
            <Link2 className="h-3 w-3" />
            <span>アフィリエイト・直リンク出力仕様</span>
          </a>
        </div>
      </div>

      {/* 第1条・第2条: 基本条件・免責・商標 */}
      <section className={sectionCardCls('general')}>
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#6e6e73]">
          <Scale className="h-4 w-4 text-[#0071e3]" />
          <span>General Terms &amp; Disclaimer</span>
        </div>
        <h2 className="mt-1.5 text-lg sm:text-xl font-bold text-[#1d1d1f]">
          第1条（非公式サービス表示・商標について）
        </h2>
        <div className="mt-3 space-y-2.5 text-sm leading-relaxed text-[#3a3a3c]">
          <p>
            当サービスは独立して運営されている非公式の製品仕様・価格比較データベースであり、Apple Inc.、アップルジャパン合同会社、各通信キャリア（株式会社NTTドコモ、KDDI株式会社、ソフトバンク株式会社、楽天モバイル株式会社等）、ならびに各ECモール運営事業者（楽天グループ株式会社、LINEヤフー株式会社、アマゾンジャパン合同会社等）および各出店ショップとは一切の資本・提携・監修関係にありません（アフィリエイトプログラムおよび公開Web APIの利用を除きます）。
          </p>
          <p>
            「Apple」「iPhone」「iPad」「Mac」「MacBook」「Apple Watch」「AirPods」等の名称は、米国およびその他の国で登録された Apple Inc. の商標または登録商標です。iPhoneの商標は、アイホン株式会社のライセンスにもとづき使用されています。また、各通信キャリアの端末購入プログラム名（いつでもカエドキプログラム、スマホトクするプログラム、新トクするサポート、楽天モバイル買い替え超トクプログラム等）は各社の商標または登録商標です。Apple Watchは医療機器ではありません。
          </p>
        </div>

        <h2 className="mt-6 text-lg sm:text-xl font-bold text-[#1d1d1f]">
          第2条（価格・在庫・スペック情報の正確性保証の否認および免責事項）
        </h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-[#3a3a3c]">
          <li>
            当サービスおよび Apple Price Atlas API（<code className="rounded bg-[#f5f5f7] px-1 py-0.5 text-xs">/api/v1/*</code>）が提供するすべてのデータ（32項目スペック、Apple直販価格、4大キャリア一括価格・MNP割引・2年返却実質負担額、価格改定履歴、発売時為替レート・理論価格、リアルタイム中古・未使用品在庫、Apple認定整備済品在庫・割引率等）には、公開情報、外部ECモール検索結果、ならびにモデル推計値・概算値が含まれます。
          </li>
          <li>
            リアルタイム中古相場および認定整備済品在庫は取得タイミングやエッジキャッシュ（10〜15分）により実際の在庫状況・販売価格と異なる場合があり、また自動フィルタリングで除外しきれなかった別条件商品が含まれる可能性があります。当サービス運営者は、提供データの正確性・完全性・最新性・特定目的への適合性について明示・黙示を問わず一切保証いたしません。
          </li>
          <li>
            端末のご購入や通信契約、または外部WebサイトへのAPIデータ掲載にあたっては、必ず Apple公式サイト、各通信キャリア公式サイト、および各販売ショップにて最新情報をご確認ください。当サービスまたはAPIの利用・利用不能・データ誤差により利用者または第三者に生じたいかなる損害についても、運営者は一切の責任を負いません。
          </li>
        </ol>
      </section>

      {/* 第3条: API利用規約・ロール権限 (/terms/?section=api) */}
      <section id="terms-section-api" className={sectionCardCls('api')}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[#0071e3]/10 px-3 py-1 text-xs font-semibold text-[#0071e3]">
            <KeyRound className="h-3.5 w-3.5" />
            <span>Section: API Governance &amp; Roles (/terms/?section=api)</span>
          </div>
          <a
            href="/developers/"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              onNavigateView('developers');
            }}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#0071e3] hover:underline"
          >
            <span>開発者コンソールを開く</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>

        <h2 className="mt-3 text-lg sm:text-xl font-bold text-[#1d1d1f]">
          第3条（Apple Price Atlas API 利用規約・事前承認制・3段階ロール権限）
        </h2>

        <div className="mt-3 space-y-4 text-sm leading-relaxed text-[#3a3a3c]">
          <p>
            公開REST API（<code className="rounded bg-[#f5f5f7] px-1.5 py-0.5 text-xs">/api/v1/*</code>）および開発者コンソール（<code className="rounded bg-[#f5f5f7] px-1.5 py-0.5 text-xs">/api/portal/*</code>）は、<strong>Cloudflare Zero Trust（Cloudflare Access）による事前承認制</strong>を採用しています。未登録の方は開発者ページの「新規API利用申請フォーム」（Cloudflare Turnstile ボット防止保護付き）からお名前/ハンドルネーム・メールアドレス・利用予定Webサイト/SNS・利用目的を送信して申請でき、管理者による審査承認後に許可メンバーリスト（<code className="rounded bg-[#f5f5f7] px-1 py-0.5 text-xs">allowed_users</code>）および Cloudflare Access ポリシーへ登録されます（運営者は審査基準を開示する義務を負わず、虚偽申告や不適切な用途の申請は却下する場合があります）。
          </p>

          {/* 3段階ロール定義テーブル */}
          <div className="overflow-x-auto rounded-2xl border border-black/[0.06] bg-[#f5f5f7]/60">
            <table className="w-full min-w-[540px] text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-black/[0.06] bg-white/80 text-[#6e6e73]">
                  <th className="px-4 py-3 font-semibold">ロール区分</th>
                  <th className="px-4 py-3 font-semibold">レート制限</th>
                  <th className="px-4 py-3 font-semibold">キー上限</th>
                  <th className="px-4 py-3 font-semibold">付与される権限の範囲</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.06] bg-white/50">
                <tr>
                  <td className="px-4 py-3 font-bold text-[#1d1d1f]">オーナー (owner)</td>
                  <td className="px-4 py-3 font-semibold text-[#0071e3]">無制限（完全免除）</td>
                  <td className="px-4 py-3">無制限</td>
                  <td className="px-4 py-3 text-[#3a3a3c]">
                    レート制限バイパス、全メンバー（admin / user）の追加・昇格・降格・削除、全APIキーの閲覧・強制失効、Cloudflare Access ポリシーの手動再同期
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-3 font-bold text-[#1d1d1f]">管理者 (admin)</td>
                  <td className="px-4 py-3 font-semibold tabular-nums">300 req / 分</td>
                  <td className="px-4 py-3 tabular-nums">最大 30 個</td>
                  <td className="px-4 py-3 text-[#3a3a3c]">
                    自身のAPIキー発行・管理、一般ユーザー（user）の新規追加・削除（Accessポリシー自動更新を含む）、一般ユーザーのAPIキー失効管理（※owner・他adminの操作不可）
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-3 font-bold text-[#1d1d1f]">ユーザー (user)</td>
                  <td className="px-4 py-3 font-semibold tabular-nums">60 req / 分</td>
                  <td className="px-4 py-3 tabular-nums">最大 5 個</td>
                  <td className="px-4 py-3 text-[#3a3a3c]">
                    自身のAPIキーの発行・再発行・削除、キーごとのリンク出力モード（標準アフィリエイト／直リンク）切替、自身の利用回数確認
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <ol className="list-decimal space-y-2 pl-5">
            <li>
              <strong>APIキーの管理責任・第三者共有の禁止：</strong>
              発行されたAPIキー（<code className="rounded bg-[#f5f5f7] px-1 py-0.5 text-xs">apa_live_...</code>）は発行時の1回のみ平文で表示され、サーバー側（Cloudflare D1）には SHA-256 ハッシュ値のみが保存されます。利用者はAPIキーを自己の責任において厳重に管理するものとし、第三者への譲渡・貸与・共有、または公開GitHubリポジトリ等への平文コミットを行ってはなりません。万が一漏洩の疑いがある場合は、直ちに開発者コンソールより再発行（Rotate）または失効（Revoke）を行ってください。
            </li>
            <li>
              <strong>クライアントサイド呼び出し時の注意：</strong>
              APIはCORS（<code className="rounded bg-[#f5f5f7] px-1 py-0.5 text-xs">Access-Control-Allow-Origin: *</code>）に対応していますが、公開WebサイトのブラウザJavaScriptから直接APIキーを送信すると第三者にキーを閲覧されるリスクがあるため、本番サイトでは可能な限りサーバーサイド（Cloudflare Workers、Next.js Route Handlers、WordPress サーバーキャッシュ等）からの呼び出しを推奨します。
            </li>
            <li>
              <strong>過剰リクエスト・不正利用時のキー停止措置：</strong>
              レート制限を回避する複数キーの不正併用、外部ECモールへ負荷を与える過剰アクセス、データセット全体の丸ごと複製による競合データベースの構築、その他運営者が不適切と判断する利用が確認された場合、運営者は事前の通知なく当該APIキーの強制失効（Revoke）および Cloudflare Access 許可リストからのメンバー削除を行うことができます。
            </li>
          </ol>
        </div>
      </section>

      {/* 第4条: アフィリエイトリンクおよび直リンク出力仕様 (/terms/?section=affiliate) */}
      <section id="terms-section-affiliate" className={sectionCardCls('affiliate')}>
        <div className="inline-flex items-center gap-1.5 rounded-full bg-[#0071e3]/10 px-3 py-1 text-xs font-semibold text-[#0071e3]">
          <Link2 className="h-3.5 w-3.5" />
          <span>Section: Affiliate &amp; Direct Raw URL Specification (/terms/?section=affiliate)</span>
        </div>

        <h2 className="mt-3 text-lg sm:text-xl font-bold text-[#1d1d1f]">
          第4条（アフィリエイトリンクおよび直リンク出力仕様）
        </h2>

        <div className="mt-3 space-y-4 text-sm leading-relaxed text-[#3a3a3c]">
          <p>
            当サービス本体および Apple Price Atlas API は、株式会社もしもが運営する「もしもアフィリエイト」等を通じて楽天市場・Yahoo!ショッピング・Amazon.co.jp のアフィリエイトプログラムに参加しています。公開REST API（<code className="rounded bg-[#f5f5f7] px-1 py-0.5 text-xs">/api/v1/*</code>）では、APIキーの設定（<code className="rounded bg-[#f5f5f7] px-1 py-0.5 text-xs">link_mode</code>）またはリクエスト時のクエリパラメータ（<code className="rounded bg-[#f5f5f7] px-1 py-0.5 text-xs">?affiliate=</code>）に応じて、返却JSON内の全ショップURL・検索URLを以下の2モード（3指定パターン）で出し分けます。いずれの場合もレスポンスのメタデータに <code className="rounded bg-[#f5f5f7] px-1.5 py-0.5 text-xs">"affiliateMode": "default" | "raw"</code> が明示されます。
          </p>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-black/[0.06] bg-[#f5f5f7]/70 p-4">
              <div className="flex items-center gap-2 font-bold text-[#1d1d1f]">
                <CheckCircle2 className="h-4 w-4 text-[#0071e3]" />
                <span>1. 標準モード（affiliateMode: "default"）</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#3a3a3c]">
                キー設定 <code className="rounded bg-white px-1 py-0.5">link_mode='default'</code> またはクエリ <code className="rounded bg-white px-1 py-0.5">?affiliate=default</code> 指定時。APIが返却する楽天市場・Yahoo!ショッピング・Amazon等のリンクには、<strong>当サービス運営者のもしもアフィリエイトID（<code className="rounded bg-white px-1 py-0.5">https://af.moshimo.com/...</code>）が付与されたURL</strong>が返却されます。呼び出し側で変換処理を行わずそのままリンク設置する場合に適しています。
              </p>
            </div>

            <div className="rounded-2xl border border-black/[0.06] bg-[#f5f5f7]/70 p-4">
              <div className="flex items-center gap-2 font-bold text-[#1d1d1f]">
                <Link2 className="h-4 w-4 text-[#34c759]" />
                <span>2. 直リンクモード（affiliateMode: "raw"）</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#3a3a3c]">
                「自分のアフィリエイトを使う」または「アフィリエイトを付属しない」場合（キー設定 <code className="rounded bg-white px-1 py-0.5">link_mode='direct'</code> またはクエリ <code className="rounded bg-white px-1 py-0.5">?affiliate=raw</code> / <code className="rounded bg-white px-1 py-0.5">none</code> / <code className="rounded bg-white px-1 py-0.5">direct</code>）。もしもアフィリエイトやバリューコマース等のラッパーおよび不要な計測パラメータを完全除去した<strong>各ECモールの正規化済み純粋直リンク</strong>（<code className="rounded bg-white px-1 py-0.5">item.rakuten.co.jp</code>、<code className="rounded bg-white px-1 py-0.5">store.shopping.yahoo.co.jp</code>、<code className="rounded bg-white px-1 py-0.5">www.amazon.co.jp</code> 等）を返却します。
              </p>
            </div>
          </div>

          <ol className="list-decimal space-y-2 pl-5">
            <li>
              <strong>独自アフィリエイト変換時の責任範囲：</strong>
              直リンクモード（<code className="rounded bg-[#f5f5f7] px-1 py-0.5 text-xs">affiliateMode: "raw"</code>）で取得した正規化済み直リンクに対し、API利用者自身のアフィリエイトID・トラッキングリンク（もしもアフィリエイト、楽天アフィリエイト、バリューコマース、Amazonアソシエイト等）を付与する場合は、<strong>利用者側のツール・プログラムおよび利用者が契約する各ASP規約・景品表示法上の広告（PR）表記義務の責任範囲</strong>にて変換・掲載を行ってください。
            </li>
            <li>
              <strong>標準モード利用時の広告表記：</strong>
              標準モード（<code className="rounded bg-[#f5f5f7] px-1 py-0.5 text-xs">affiliateMode: "default"</code>）のリンクを外部メディアにそのまま掲載する場合も、遷移先にアフィリエイトリンクが含まれる旨（PR表記等）を掲載メディア側で適切に明示してください。
            </li>
            <li>
              <strong>販売当事者の否認：</strong>
              当サービスは商品の売主または仲介事業者ではありません。リンク先での購入・配送・保証・返品等に関するトラブルについては各販売ショップへ直接お問い合わせください。
            </li>
          </ol>
        </div>
      </section>

      {/* 第5条〜第7条 */}
      <section className={sectionCardCls('misc')}>
        <h2 className="text-lg sm:text-xl font-bold text-[#1d1d1f]">
          第5条（データ出力機能・著作権・禁止事項）
        </h2>
        <div className="mt-3 space-y-2.5 text-sm leading-relaxed text-[#3a3a3c]">
          <p>
            当サービスのExcel（<code className="rounded bg-[#f5f5f7] px-1 py-0.5 text-xs">.xlsx</code>）・CSV・Markdown出力データ、ならびに正規のAPIキーを通じて取得した製品・価格データは、個人の購入検討、ブログ記事・比較ウィジェットの埋め込み、調査・分析目的においてご利用いただけます。
          </p>
          <p>
            ただし、法令または公序良俗に違反する行為、APIエンドポイントへのDoS的な高頻度リクエスト、当サービスの情報をAppleまたは通信キャリアの公式発表であるかのように装う行為、ならびにUIデザインや全データベースを無断複製して実質的に同一の競合API・比較サービスとして再配布する行為は禁止します。
          </p>
        </div>

        <h2 className="mt-6 text-lg sm:text-xl font-bold text-[#1d1d1f]">
          第6条（サービスの変更・中断・規約改定・準拠法）
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-[#3a3a3c]">
          運営者は事前の予告なく当サービスおよびAPIの仕様変更、提供の一時中断・終了、または本規約の改定を行うことができます。改定後の規約は本画面に掲載された時点から効力を生じ、本規約の解釈および適用は日本法に準拠するものとします。
        </p>
      </section>
    </div>
  );
}

export function PrivacyView({ section, onNavigateView }: LegalViewProps) {
  const highlighted = useSectionAutoScroll('privacy-section', section);

  const sectionCardCls = (secKey?: string) =>
    `${cardCls} scroll-mt-24 p-5 sm:p-7 transition-all duration-500 ${
      secKey && highlighted === secKey
        ? 'ring-2 ring-[#0071e3] shadow-[0_12px_36px_rgba(0,113,227,0.12)]'
        : ''
    }`;

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => onNavigateView('app')}
          className="inline-flex items-center gap-1.5 rounded-full bg-white/90 px-4 py-2 text-xs sm:text-sm font-medium text-[#1d1d1f] border border-black/[0.06] shadow-sm transition hover:bg-white active:scale-[0.98]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>比較ツールへ戻る</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/developers/"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              onNavigateView('developers');
            }}
            className={pillBtnCls}
          >
            <Code2 className="h-3.5 w-3.5 text-[#0071e3]" />
            <span>API・開発者コンソール</span>
          </a>
          <a
            href="/terms/"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              onNavigateView('terms');
            }}
            className={pillBtnCls}
          >
            <BookOpen className="h-3.5 w-3.5 text-[#6e6e73]" />
            <span>利用規約</span>
          </a>
        </div>
      </div>

      {/* Hero Header */}
      <div className={`${cardCls} p-6 sm:p-8`}>
        <div className="inline-flex items-center gap-1.5 rounded-full bg-[#0071e3]/10 px-3 py-1 text-xs font-semibold text-[#0071e3]">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>Privacy Policy &amp; Data Handling</span>
        </div>
        <h1 className="mt-3 text-2xl sm:text-3xl font-bold tracking-tight text-[#1d1d1f]">
          プライバシーポリシー
        </h1>
        <p className="mt-2 text-xs sm:text-sm text-[#6e6e73] leading-relaxed">
          制定日: 2026年11月2日 ／ 最終改定日: 2026年12月11日（API利用申請フォーム・Slack通知連携・Turnstile・Cloudflare Access対応）
        </p>
        <p className="mt-4 text-sm leading-relaxed text-[#1d1d1f]/90">
          「Apple Price Atlas」（<code className="rounded bg-[#f5f5f7] px-1.5 py-0.5 text-xs">apple.azarin.me</code>、以下「当サービス」）は、利用者およびAPI開発者のプライバシーを尊重し、個人情報の保護に関する法令を遵守するとともに、以下のとおりプライバシーポリシーを定め適切な情報管理に努めます。
        </p>

        {/* Quick Anchor Pills */}
        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-black/[0.06] pt-4">
          <span className="text-xs font-medium text-[#6e6e73]">セクション直リンク:</span>
          <a
            href="/privacy/"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              onNavigateView('privacy', null);
            }}
            className={`rounded-full px-3 py-1 text-xs font-medium transition ${
              !section ? 'bg-[#1d1d1f] text-white' : 'bg-[#f5f5f7] text-[#1d1d1f] hover:bg-[#e8e8ed]'
            }`}
          >
            ポリシー全体
          </a>
          <a
            href="/privacy/?section=api"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              onNavigateView('privacy', 'api');
            }}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition ${
              section === 'api'
                ? 'bg-[#0071e3] text-white'
                : 'bg-[#0071e3]/10 text-[#0071e3] hover:bg-[#0071e3]/15'
            }`}
          >
            <Lock className="h-3 w-3" />
            <span>Cloudflare Access認証・APIログの取り扱い</span>
          </a>
        </div>
      </div>

      {/* 1. 一般閲覧時のデータ・Cookie・アクセス解析・アフィリエイト */}
      <section className={sectionCardCls('cookies')}>
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#6e6e73]">
          <Cookie className="h-4 w-4 text-[#0071e3]" />
          <span>Analytics, Cookies &amp; Affiliate Programs</span>
        </div>
        <h2 className="mt-1.5 text-lg sm:text-xl font-bold text-[#1d1d1f]">
          1. 一般閲覧時の情報処理・ローカルストレージについて
        </h2>
        <div className="mt-3 space-y-2.5 text-sm leading-relaxed text-[#3a3a3c]">
          <p>
            当サービスの一般向け比較画面ではアカウント登録を不要としており、閲覧者から氏名・住所・電話番号等を収集することはありません。表示設定や製品カタログの高速表示キャッシュはお使いのブラウザ内の <code className="rounded bg-[#f5f5f7] px-1 py-0.5 text-xs">localStorage</code> に保存され、Excel・CSV・Markdown出力処理もすべてブラウザ内で完結します。
          </p>
        </div>

        <h2 className="mt-6 text-lg sm:text-xl font-bold text-[#1d1d1f]">
          2. アクセス解析およびアフィリエイトプログラムにおけるCookie等の利用
        </h2>
        <div className="mt-3 space-y-3 text-sm leading-relaxed text-[#3a3a3c]">
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <strong>アクセス解析（Cloudflare Web Analytics / Google Analytics 4）：</strong>
              サービス品質改善のため、Cookieバナーにて「分析」に同意いただいた場合に限り、Cloudflare Web Analytics（Cookie不使用の匿名統計）および Google LLC の Google Analytics 4 を読み込みます。Google Analytics はトラフィック集計のため Cookie を利用しますが、個人を特定する情報は含まれません。同意状態は下記のボタンまたはフッターの「Cookie 設定」からいつでも変更・撤回できます。
            </li>
            <li>
              <strong>アフィリエイトプログラム（もしもアフィリエイト等）：</strong>
              当サービス（および標準モード <code className="rounded bg-[#f5f5f7] px-1 py-0.5 text-xs">affiliate=default</code> のAPI出力リンク）は、株式会社もしもが運営する「もしもアフィリエイト」を通じて楽天市場・Yahoo!ショッピング・Amazon.co.jp のアフィリエイトプログラムに参加しています。商品・検索リンクをクリックして外部ECサイトへ遷移した際、成果計測および不正防止の目的でASPまたは各ECモール事業者がブラウザに Cookie や識別パラメータを記録・参照する場合がありますが、当サービス運営者が購入者の氏名・住所・購入商品履歴等の個人情報を取得することは一切ありません。Amazonのアソシエイトとして、当サービスは適格販売により収入を得ています。
            </li>
          </ul>
          <div>
            <button
              type="button"
              onClick={openCookieSettings}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#f5f5f7] px-4 py-1.5 text-xs font-semibold text-[#0071e3] transition hover:bg-[#e8e8ed]"
            >
              <Cookie className="h-3.5 w-3.5" />
              <span>Cookie 同意設定を確認・変更する</span>
            </button>
          </div>
        </div>
      </section>

      {/* 3. Cloudflare Access認証・APIログの取り扱い (/privacy/?section=api) */}
      <section id="privacy-section-api" className={sectionCardCls('api')}>
        <div className="inline-flex items-center gap-1.5 rounded-full bg-[#0071e3]/10 px-3 py-1 text-xs font-semibold text-[#0071e3]">
          <Lock className="h-3.5 w-3.5" />
          <span>Section: Cloudflare Access &amp; API Logs (/privacy/?section=api)</span>
        </div>

        <h2 className="mt-3 text-lg sm:text-xl font-bold text-[#1d1d1f]">
          3. 開発者コンソール（Cloudflare Access認証）およびAPIログの取り扱い
        </h2>

        <div className="mt-3 space-y-4 text-sm leading-relaxed text-[#3a3a3c]">
          <p>
            開発者コンソール（<code className="rounded bg-[#f5f5f7] px-1.5 py-0.5 text-xs">/developers/</code> / <code className="rounded bg-[#f5f5f7] px-1.5 py-0.5 text-xs">/api/portal/*</code>）および公開REST API（<code className="rounded bg-[#f5f5f7] px-1.5 py-0.5 text-xs">/api/v1/*</code>）をご利用いただく際、認証・権限管理・セキュリティ維持のため Cloudflare, Inc. の基盤（Cloudflare Zero Trust / Cloudflare D1 / Cloudflare Pages Functions）上で以下の情報を取得・保存します。
          </p>

          <div className="rounded-2xl border border-black/[0.06] bg-[#f5f5f7]/70 p-4 space-y-3">
            <h3 className="text-xs sm:text-sm font-bold text-[#1d1d1f]">
              取得・Cloudflare D1 に保存されるデータ項目
            </h3>
            <ul className="list-disc space-y-1.5 pl-5 text-xs sm:text-sm text-[#3a3a3c]">
              <li>
                <strong>API利用申請フォームの送信情報・ボット判定・運営者通知および承認通知メール配信（api_applications ＆ Cloudflare Turnstile / Slack / Resend）：</strong>
                新規API利用申請時にご入力いただくお名前/ハンドルネーム、メールアドレス（小文字正規化）、利用予定WebサイトURLまたはSNSアカウント、利用目的、申請日時、およびスパム連投抑止用のSHA-256ハッシュ化IPアドレスを D1 に保存します（また、同一ブラウザから審査状況をすぐ確認できるよう、申請ID（UUID）のみをお使いのブラウザの <code className="rounded bg-white px-1 py-0.5">localStorage</code> に保存します）。自動化されたスパム申請を防止するため Cloudflare, Inc. の <strong>Cloudflare Turnstile</strong>（<code className="rounded bg-white px-1 py-0.5">challenges.cloudflare.com</code>）によるボット判定を利用しており、審査迅速化のため申請内容を運営者専用の非公開 <strong>Slack</strong> チャンネル（Slack Technologies, LLC / Salesforce, Inc.）または非公開 Discord チャンネル（Discord Inc.）へ通知します。さらに、申請が承認された際には、<strong>Resend（Resend, Inc.）</strong>のメール配信APIを通じて申請メールアドレス宛に承認完了および利用開始案内の通知メールを自動送信します（※第三者アドレスの悪用防止のため、見送り時はメールを送信しません）。
              </li>
              <li>
                <strong>Cloudflare Access 認証情報（allowed_users）：</strong>
                ログイン時に <code className="rounded bg-white px-1 py-0.5">Cf-Access-Authenticated-User-Email</code> ヘッダー（およびJWTアサーション）から取得される小文字正規化済みメールアドレス、権限ロール（<code className="rounded bg-white px-1 py-0.5">owner</code> / <code className="rounded bg-white px-1 py-0.5">admin</code> / <code className="rounded bg-white px-1 py-0.5">user</code>）、任意の表示名・用途メモ、メンバー追加実行者、登録・更新日時。
              </li>
              <li>
                <strong>SHA-256ハッシュ化されたAPIキー情報（api_keys）：</strong>
                キーUUID、紐づくメールアドレス、キー識別名、表示用プレフィックス（先頭数文字のみ）、<strong>Web Crypto API による SHA-256 ハッシュ値（平文のAPIキーはデータベースへ一切保存されません）</strong>、リンク出力モード（<code className="rounded bg-white px-1 py-0.5">default</code> / <code className="rounded bg-white px-1 py-0.5">direct</code>）、発行日時・失効日時。
              </li>
              <li>
                <strong>API利用統計・レート制限・不正対策用通信ログ（rate_limits ＆ エッジログ）：</strong>
                APIキーごとの累計リクエスト回数、最終アクセス日時、1分単位のリクエストカウンター（古いウィンドウは自動削除）、ならびに不正アクセス・過剰リクエスト検知のための Cloudflare 標準通信ログ（IPアドレス、User-Agent、リクエストパス、タイムスタンプ等）。
              </li>
            </ul>
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-bold text-[#1d1d1f]">利用目的および管理体制</h3>
            <ol className="list-decimal space-y-1.5 pl-5">
              <li>
                開発者コンソールへの本人認証、3段階ロールに基づくアクセス制御、および Cloudflare Zero Trust Access ポリシー（許可メールリスト）とのリアルタイム同期のため。
              </li>
              <li>
                公開REST APIにおける認証照合、ロール別レート制限（60 req/min・300 req/min）の適用、および不正利用・過剰アクセスの検知・遮断のため。
              </li>
              <li>
                取得したメールアドレスやAPI申請・利用記録は、法令に基づく開示請求がある場合を除き、本人の同意なく第三者へ提供・販売することはありません（インフラ提供事業者である Cloudflare, Inc.、運営者専用非公開チャンネルへの審査通知用の Slack Technologies, LLC（Salesforce, Inc.）および Discord Inc.、ならびに承認完了メール配信用の Resend, Inc. における通信処理を除きます）。メンバー登録の削除およびAPIキーの失効は、開発者コンソールまたはお問い合わせ窓口よりいつでも申請いただけます。
              </li>
            </ol>
          </div>
        </div>
      </section>

      {/* 4. 外部通信・改定 */}
      <section className={sectionCardCls('external')}>
        <h2 className="text-lg sm:text-xl font-bold text-[#1d1d1f]">
          4. 外部API連携・ポリシーの変更
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-[#3a3a3c]">
          当サービスは最新の製品仕様および中古・整備済品相場を取得するため、サーバーサイドまたはバッチ処理から Yahoo!ショッピングAPI、楽天市場公開検索、Apple公式整備済製品ページ、Frankfurter 為替API、AppleDB API へ製品名・容量等の検索条件のみを送信します（閲覧者やAPI利用者のメールアドレス等が各ECモールへ送信されることはありません）。本ポリシーは法令改正や機能追加に応じて改定される場合があり、改定後は本画面への掲載時点より効力を生じます。
        </p>
      </section>
    </div>
  );
}
