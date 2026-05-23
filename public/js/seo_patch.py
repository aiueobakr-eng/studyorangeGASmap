#!/usr/bin/env python3
# ============================================================
# seo_patch.py  — StudyOrange Plus detail.js SEO パッチ
# ============================================================
# 追加内容:
#   1. updatePageSEO() の拡張
#      - <title> / meta description / canonical / OGP / Twitter Card
#      - JSON-LD (LearningResource / BreadcrumbList / WebSite)
#   2. renderSeoFooter() の新規追加
#      - コメント欄より下に表示される内部リンクブロック
#      - クローラー向け <aside> / <a> / <p> で静的にマークアップ
#   3. renderDetailContent() / _renderDiscussDetail() で
#      renderSeoFooter() を呼び出すフック挿入
# ============================================================

import sys, re, os, shutil, textwrap

# ── 対象ファイル取得 ─────────────────────────────────────────
if len(sys.argv) < 2:
    target = "detail.js"
else:
    target = sys.argv[1]

if not os.path.isfile(target):
    print(f"[ERROR] {target} が見つかりません")
    sys.exit(1)

with open(target, encoding="utf-8") as f:
    src = f.read()

orig = src  # 差分確認用

# ============================================================
# ① updatePageSEO() 置換
#    utils.js の updatePageSEO が呼ばれているが、
#    detail.js 内で SEO メタを完結させる独立関数を定義し、
#    window.updatePageSEO に上書き代入する
# ============================================================

SEO_META_BLOCK = textwrap.dedent(r'''
// ============================================================
// ★ SEO — メタタグ・構造化データ管理
// ============================================================
const SO_SITE_NAME  = "StudyOrange Plus";
const SO_SITE_URL   = "https://skyseed-7ea9c.web.app";          // ← 本番URLに合わせること
const SO_OGP_IMAGE  = SO_SITE_URL + "/img/ogp.png";       // ← OGP画像パス
const SO_SUBJECT_MATH_URL = SO_SITE_URL + "/high/math";
const SO_ABOUT_URL        = SO_SITE_URL + "/about.html";
const SO_X_URL            = "https://x.com/studyorange";
const SO_NOTE_URL         = "https://note.com/o_hiya0209";

function _setMeta(name, content, isProperty = false) {
  const sel   = isProperty
    ? `meta[property="${name}"]`
    : `meta[name="${name}"]`;
  let el = document.querySelector(sel);
  if (!el) {
    el = document.createElement("meta");
    isProperty ? el.setAttribute("property", name) : el.setAttribute("name", name);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content || "");
}

function _setCanonical(url) {
  let el = document.querySelector('link[rel="canonical"]');
  if (!el) { el = document.createElement("link"); el.rel = "canonical"; document.head.appendChild(el); }
  el.href = url;
}

function _setJsonLd(id, data) {
  let el = document.getElementById(id);
  if (!el) { el = document.createElement("script"); el.type = "application/ld+json"; el.id = id; document.head.appendChild(el); }
  el.textContent = JSON.stringify(data, null, 0);
}

function _removeJsonLd(id) {
  document.getElementById(id)?.remove();
}

/** メインの SEO 更新関数 — openDetail() から呼ばれる */
function updatePageSEO(post) {
  if (!post) {
    // 詳細を閉じたとき: サイトデフォルトに戻す
    document.title = SO_SITE_NAME;
    _setMeta("description", "高校生開発者が運営する、頑張っている全ての学生向けの学習コミュニティ。数学・理科・英語など様々な科目の解説・問題を共有できます。");
    _setCanonical(SO_SITE_URL + "/");
    _setMeta("og:title",       SO_SITE_NAME,  true);
    _setMeta("og:description", "高校生開発者が運営する学習コミュニティ。",  true);
    _setMeta("og:url",         SO_SITE_URL + "/", true);
    _setMeta("og:image",       SO_OGP_IMAGE,  true);
    _setMeta("og:type",        "website",     true);
    _setMeta("og:site_name",   SO_SITE_NAME,  true);
    _setMeta("twitter:card",   "summary_large_image");
    _setMeta("twitter:site",   "@studyorange");
    _setMeta("twitter:title",  SO_SITE_NAME);
    _setMeta("twitter:description", "高校生開発者が運営する学習コミュニティ。");
    _setMeta("twitter:image",  SO_OGP_IMAGE);
    _removeJsonLd("ld-learning");
    _removeJsonLd("ld-breadcrumb");
    return;
  }

  // ─ 基本情報 ─────────────────────────────────────────────
  const title       = (post.text || "").slice(0, 80);
  const desc        = ((post.explanation || "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim()).slice(0, 140)
                      || `${title} の解説・解答を ${SO_SITE_NAME} で共有しています。`;
  const subjects    = post.subjects || post.tags || [];
  const subjectStr  = subjects.length ? subjects.join("、") : "学習";
  const pageUrl     = SO_SITE_URL + "/post/?post=" + post.id;
  const category    = { elementary:"小学生", junior:"中学生", high:"高校生" }[post.category] ?? "学習";
  const fullTitle   = `${title} — ${SO_SITE_NAME}`;

  // ─ タイトル & メタ ──────────────────────────────────────
  document.title = fullTitle;
  _setMeta("description", desc);
  _setMeta("robots", "index, follow");

  // ─ canonical ────────────────────────────────────────────
  _setCanonical(pageUrl);

  // ─ OGP ─────────────────────────────────────────────────
  _setMeta("og:type",        "article",     true);
  _setMeta("og:title",       fullTitle,     true);
  _setMeta("og:description", desc,          true);
  _setMeta("og:url",         pageUrl,       true);
  _setMeta("og:site_name",   SO_SITE_NAME,  true);
  const imgSrc = (post.images?.[0] && (typeof post.images[0]==="string" ? post.images[0] : post.images[0]?.src)) || SO_OGP_IMAGE;
  _setMeta("og:image",       imgSrc,        true);

  // ─ Twitter Card ─────────────────────────────────────────
  _setMeta("twitter:card",        "summary_large_image");
  _setMeta("twitter:site",        "@studyorange");
  _setMeta("twitter:title",       fullTitle);
  _setMeta("twitter:description", desc);
  _setMeta("twitter:image",       imgSrc);

  // ─ JSON-LD: LearningResource ────────────────────────────
  _setJsonLd("ld-learning", {
    "@context": "https://schema.org",
    "@type": "LearningResource",
    "name":        title,
    "description": desc,
    "url":         pageUrl,
    "inLanguage":  "ja",
    "educationalLevel": category,
    "about": subjects.map(s => ({ "@type": "Thing", "name": s })),
    "author": {
      "@type": "Person",
      "name":  post.authorName || "匿名"
    },
    "datePublished": post.timestamp?.toDate?.().toISOString() ?? "",
    "dateModified":  post.editedAt?.toDate?.().toISOString?.() ?? (post.timestamp?.toDate?.().toISOString() ?? ""),
    "publisher": {
      "@type": "Organization",
      "name":  SO_SITE_NAME,
      "url":   SO_SITE_URL
    },
    "isAccessibleForFree": true,
    "learningResourceType": "article",
    "keywords": subjects.join(",")
  });

  // ─ JSON-LD: BreadcrumbList ──────────────────────────────
  _setJsonLd("ld-breadcrumb", {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "itemListElement": [
      {
        "@type": "ListItem", "position": 1,
        "name": "ホーム", "item": SO_SITE_URL + "/"
      },
      {
        "@type": "ListItem", "position": 2,
        "name": subjectStr + "の解説",
        "item": SO_SITE_URL + "/math"
      },
      {
        "@type": "ListItem", "position": 3,
        "name": title,
        "item": pageUrl
      }
    ]
  });

  // ─ JSON-LD: WebSite (sitelinksSearchbox) ────────────────
  if (!document.getElementById("ld-website")) {
    _setJsonLd("ld-website", {
      "@context": "https://schema.org",
      "@type":    "WebSite",
      "name":     SO_SITE_NAME,
      "url":      SO_SITE_URL,
      "potentialAction": {
        "@type":       "SearchAction",
        "target":      SO_SITE_URL + "/?q={search_term_string}",
        "query-input": "required name=search_term_string"
      }
    });
  }
}
// utils.js の updatePageSEO を上書き（両方から呼ばれても安全）
window.updatePageSEO = updatePageSEO;

// ============================================================
// ★ SEO フッター — クローラー向け内部リンクブロック
// ============================================================
/**
 * コメント欄の直後に挿入する SEO フッター
 * <aside> タグで意味付けし、クローラーが内部リンクを確実に認識できるよう
 * href / <a> / <p> で純粋な HTML として記述する。
 *
 * @param {object} post  - 投稿オブジェクト
 * @param {string} parentSelector - 挿入先の親要素セレクタ
 */
function renderSeoFooter(post, containerEl) {
  if (!containerEl) return;

  // 既存があれば除去（ページ遷移時の重複防止）
  containerEl.querySelector(".so-seo-footer")?.remove();

  const subjects  = post?.subjects || post?.tags || [];
  const subject   = subjects.length ? subjects[0] : "数学";
  const mathLabel = subject.includes("数学") || subject.includes("算数") ? subject : `${subject}・数学`;

  // ── 投稿者バナー文 ──────────────────────────────────────
  const aboutText = "StudyOrangeは、高校生開発者が運営する頑張っているすべての学生向けの学習コミュニティです。開発背景や学習に対する考え方は Note でも発信しています。";

  const footer = document.createElement("aside");
  footer.className = "so-seo-footer";
  footer.setAttribute("aria-label", "関連リンク");
  footer.style.cssText = [
    "margin:32px 0 16px",
    "padding:20px 18px",
    "background:#fafafa",
    "border:1px solid #e5e7eb",
    "border-radius:14px",
    "font-size:.82rem",
    "line-height:1.75",
    "color:#444",
  ].join(";");

  footer.innerHTML = /* html */`
    <nav aria-label="サイト内ナビゲーション" style="margin-bottom:16px;">
      <ul style="list-style:none;padding:0;margin:0;display:flex;flex-direction:column;gap:8px;">
        <li>
          <a href="${SO_SITE_URL}/math"
             style="display:inline-flex;align-items:center;gap:7px;color:#f97316;font-weight:700;text-decoration:none;font-size:.85rem;"
             title="${mathLabel}の記事一覧">
            <i class="fa-solid fa-square-root-variable" aria-hidden="true"></i>
            他の${mathLabel}の解説記事を見る
          </a>
        </li>
        <li>
          <a href="${SO_ABOUT_URL}"
             style="display:inline-flex;align-items:center;gap:7px;color:#374151;font-weight:700;text-decoration:none;font-size:.85rem;"
             title="StudyOrange Plusについて">
            <i class="fa-solid fa-circle-info" aria-hidden="true"></i>
            StudyOrange Plus について
          </a>
        </li>
        <li>
          <a href="${SO_X_URL}"
             rel="noopener noreferrer"
             target="_blank"
             style="display:inline-flex;align-items:center;gap:7px;color:#374151;font-weight:700;text-decoration:none;font-size:.85rem;"
             title="高校生開発者の公式X（旧Twitter）">
            <i class="fa-brands fa-x-twitter" aria-hidden="true"></i>
            公式 X（お知らせ・更新情報）
          </a>
        </li>
      </ul>
    </nav>

    <div style="border-top:1px solid #e5e7eb;padding-top:14px;">
      <p style="margin:0 0 6px;font-size:.78rem;color:#6b7280;">
        ${aboutText}
      </p>
      <p style="margin:0;font-size:.78rem;">
        <a href="${SO_NOTE_URL}"
           rel="noopener noreferrer"
           target="_blank"
           style="color:#41c9b4;font-weight:700;text-decoration:none;">
          <i class="fa-solid fa-pencil" aria-hidden="true" style="margin-right:3px;"></i>Note で読む
        </a>
        <span style="margin:0 8px;color:#d1d5db;">|</span>
        <a href="${SO_X_URL}"
           rel="noopener noreferrer"
           target="_blank"
           style="color:#111;font-weight:700;text-decoration:none;">
          <i class="fa-brands fa-x-twitter" aria-hidden="true" style="margin-right:3px;"></i>X をフォロー
        </a>
      </p>
    </div>
  `;

  containerEl.appendChild(footer);
}

// グローバルに公開（他モジュールからも呼べるように）
window.renderSeoFooter = renderSeoFooter;
''').strip()


# ============================================================
# ② SEO_META_BLOCK を detail.js の先頭コメント直後に挿入
#    （すでにパッチ済みなら重複挿入しない）
# ============================================================

PATCH_GUARD = "window.updatePageSEO = updatePageSEO;"

if PATCH_GUARD in src:
    print("  [SKIP] SEO_META_BLOCK はすでに適用されています")
else:
    # "以下、オリジナルの detail.js コード" の行の直前に挿入
    INSERT_MARKER = "// ============================================================\n// 以下、オリジナルの detail.js コード"
    if INSERT_MARKER in src:
        src = src.replace(INSERT_MARKER, SEO_META_BLOCK + "\n\n" + INSERT_MARKER)
        print("  [OK] SEO_META_BLOCK を挿入しました")
    else:
        # マーカーがなければ export async function openDetail の直前に挿入
        fallback = "export async function openDetail("
        src = src.replace(fallback, SEO_META_BLOCK + "\n\n" + fallback, 1)
        print("  [OK] SEO_META_BLOCK を openDetail 直前に挿入しました")


# ============================================================
# ③ renderDetailContent() — SEO フッター呼び出し挿入
#    tryRenderMath?.(container); の直後に追加
# ============================================================

HOOK_RENDER = "  tryRenderMath?.(container);\n  _appendAuthorCard(post);"
HOOK_RENDER_NEW = (
    "  tryRenderMath?.(container);\n"
    "  // ★ SEO フッター（コメント欄末尾）\n"
    "  requestAnimationFrame(() => {\n"
    "    const answersSection = document.getElementById('detail-answers-section');\n"
    "    if (answersSection?.parentElement) {\n"
    "      renderSeoFooter(post, answersSection.parentElement);\n"
    "    }\n"
    "  });\n"
    "  _appendAuthorCard(post);"
)

if "renderSeoFooter(post, answersSection.parentElement);" in src:
    print("  [SKIP] renderDetailContent フックはすでに適用されています")
elif HOOK_RENDER in src:
    src = src.replace(HOOK_RENDER, HOOK_RENDER_NEW, 1)
    print("  [OK] renderDetailContent に renderSeoFooter フックを挿入しました")
else:
    print("  [WARN] renderDetailContent のフック挿入箇所が見つかりませんでした — 手動で確認してください")


# ============================================================
# ④ _renderDiscussDetail() — discuss モードにも SEO フッター
#    `_loadAvatarsInContainer(dc);` の直後に追加
# ============================================================

DISCUSS_HOOK_ORIG = "  _loadAvatarsInContainer(dc);\n}"
DISCUSS_HOOK_NEW  = (
    "  _loadAvatarsInContainer(dc);\n"
    "  // ★ SEO フッター (discuss モード)\n"
    "  requestAnimationFrame(() => renderSeoFooter(post, dc));\n"
    "}"
)

# _renderDiscussDetail 関数の末尾にある最後の _loadAvatarsInContainer(dc) を対象に
# 関数内の最後の出現箇所を置換（複数回出現する可能性があるので rsplit で対応）
if "renderSeoFooter(post, dc);" in src:
    print("  [SKIP] _renderDiscussDetail フックはすでに適用されています")
else:
    # 末尾の _loadAvatarsInContainer(dc);} を 1 回だけ置換
    parts = src.rsplit(DISCUSS_HOOK_ORIG, 1)
    if len(parts) == 2:
        src = DISCUSS_HOOK_NEW.join(parts)
        print("  [OK] _renderDiscussDetail に renderSeoFooter フックを挿入しました")
    else:
        print("  [WARN] _renderDiscussDetail のフック挿入箇所が見つかりませんでした — 手動で確認してください")


# ============================================================
# ⑤ SSR/静的HTML用: index.html の <head> に必要な meta を
#    追加するスニペットを別ファイルとして出力（参考用）
# ============================================================

STATIC_HEAD_SNIPPET = textwrap.dedent(f"""\
<!-- ================================================================
  StudyOrange Plus — static <head> SEO スニペット
  index.html / post/index.html の <head> 内に貼り付けてください
  ================================================================ -->

<!-- 基本 meta -->
<meta name="description"
  content="高校生開発者が運営する、頑張っている全ての学生向けの学習コミュニティ。数学・理科・英語など様々な科目の解説・問題を共有できます。">
<meta name="keywords"
  content="学習,数学,理科,英語,解説,高校生,中学生,小学生,StudyOrange">
<meta name="author"    content="StudyOrange Plus">
<meta name="robots"    content="index, follow">
<meta name="theme-color" content="#f97316">

<!-- OGP（動的に JS で上書きされる） -->
<meta property="og:type"        content="website">
<meta property="og:title"       content="StudyOrange Plus">
<meta property="og:description" content="高校生開発者が運営する学習コミュニティ。">
<meta property="og:url"         content="https://skyseed-7ea9c.web.app/">
<meta property="og:image"       content="https://skyseed-7ea9c.web.app/img/ogp.png">
<meta property="og:site_name"   content="StudyOrange Plus">
<meta property="og:locale"      content="ja_JP">

<!-- Twitter Card -->
<meta name="twitter:card"        content="summary_large_image">
<meta name="twitter:site"        content="@studyorange">
<meta name="twitter:title"       content="StudyOrange Plus">
<meta name="twitter:description" content="高校生開発者が運営する学習コミュニティ。">
<meta name="twitter:image"       content="https://skyseed-7ea9c.web.app/img/ogp.png">

<!-- canonical（動的に JS で上書きされる） -->
<link rel="canonical" href="https://skyseed-7ea9c.web.app/">

<!-- サイト全体の JSON-LD（WebSite） -->
<script type="application/ld+json" id="ld-website">
{{
  "@context": "https://schema.org",
  "@type":    "WebSite",
  "name":     "StudyOrange Plus",
  "url":      "https://skyseed-7ea9c.web.app",
  "potentialAction": {{
    "@type":       "SearchAction",
    "target":      "https://skyseed-7ea9c.web.app/?q={{search_term_string}}",
    "query-input": "required name=search_term_string"
  }}
}}
</script>
""")

snippet_path = os.path.join(os.path.dirname(target), "seo_head_snippet.html")
with open(snippet_path, "w", encoding="utf-8") as f:
    f.write(STATIC_HEAD_SNIPPET)
print(f"  [OK] 静的 <head> スニペットを出力しました → {snippet_path}")


# ============================================================
# ⑥ 書き出し
# ============================================================

if src == orig:
    print("\n  ⚠️  ファイルに変更はありませんでした（全セクション SKIP）")
else:
    with open(target, "w", encoding="utf-8") as f:
        f.write(src)
    added = len(src) - len(orig)
    print(f"\n  📝 変更行数 (差分): +{src.count(chr(10)) - orig.count(chr(10))} 行  ({added:+} バイト)")
    print(f"  📄 出力先: {target}")