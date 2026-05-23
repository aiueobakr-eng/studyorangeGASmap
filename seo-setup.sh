#!/bin/bash
# ============================================================
# seo-fix.sh — 修正済みindex.jsに合わせたSEOセットアップ
# 前提: 会話内で修正したindex.js（FIX1〜4適用済み）が入っている状態
# 使い方: bash seo-fix.sh
# ============================================================
set -e
GREEN='\033[0;32m'; YELLOW='\033[1;33m'; RED='\033[0;31m'; NC='\033[0m'
log()  { echo -e "${GREEN}✓ $1${NC}"; }
warn() { echo -e "${YELLOW}⚠ $1${NC}"; }
err()  { echo -e "${RED}✗ $1${NC}"; exit 1; }

echo "🍊 StudyOrange SEO Fix 開始..."

[ -f "firebase.json" ]      || err "firebase.json がありません。プロジェクトルートで実行してください。"
[ -f "functions/index.js" ] || err "functions/index.js がありません。"
[ -f "public/index.html" ]  || err "public/index.html がありません。"

# バックアップ
mkdir -p .seo-backup
cp firebase.json      .seo-backup/firebase.json.bak
cp functions/index.js .seo-backup/index.js.bak
cp public/index.html  .seo-backup/index.html.bak
log "バックアップ完了 → .seo-backup/"

# ============================================================
# Step 1: firebase.json
# ============================================================
log "Step 1: firebase.json 更新..."
python3 - << 'PYEOF'
import json

with open("firebase.json") as f:
    d = json.load(f)

if "hosting" not in d:
    d["hosting"] = {}

d["hosting"]["rewrites"] = [
    { "source": "/sitemap.xml",   "function": "sitemap"  },
    { "source": "/api/ogimage",   "function": "ogimage"  },
    { "source": "/api/debug",     "function": "debug"    },
    { "source": "/high/**",       "function": "ssr"      },
    { "source": "/junior/**",     "function": "ssr"      },
    { "source": "/elementary/**", "function": "ssr"      },
    { "source": "/other/**",      "function": "ssr"      },
    { "source": "/share/**",      "function": "ssr"      },
    { "source": "/post",          "destination": "/post.html" },
    { "source": "/post/**",       "destination": "/post.html" },
    { "source": "**",             "destination": "/index.html" }
]

with open("firebase.json", "w") as f:
    json.dump(d, f, ensure_ascii=False, indent=2)
print("  → firebase.json 更新完了")
PYEOF

# ============================================================
# Step 2: functions/ssr-routes.js（完全自己完結・index.jsに依存しない）
# ============================================================
log "Step 2: functions/ssr-routes.js 作成..."
cat > functions/ssr-routes.js << 'EOF'
// ============================================================
// ssr-routes.js — 新URLルート処理
// /high/math/タイトル-POSTID 形式を担当
// 完全自己完結: db, APP_ROOM_ID, SITE, SITE_NAME だけ外部から受け取る
// ============================================================
"use strict";
const fs   = require("fs");
const path = require("path");

// ── ユーティリティ（index.jsとは独立） ───────────────────
function _esc(s) {
    return String(s || "")
        .replace(/&/g, "&amp;").replace(/</g, "&lt;")
        .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function _extractText(html, maxLen) {
    maxLen = maxLen || 150;
    const t = (html || "")
        .replace(/<[^>]*>/g, "")
        .replace(/\{\{[^}]*\}\}/g, "")
        .replace(/\s+/g, " ").trim();
    return t.length <= maxLen ? t : t.slice(0, maxLen - 3) + "...";
}

function _getBaseHtml() {
    try {
        return fs.readFileSync(path.join(__dirname, "template.html"), "utf8");
    } catch(e) {
        console.error("[ssr-routes] template.html 読み込み失敗:", e.message);
        return null;
    }
}

function _injectAtHead(html, ogp) {
    let result = html
        .replace(/<title>[^<]*<\/title>/gi, "")
        .replace(/<link\s+[^>]*rel=["']canonical["'][^>]*>/gi, "")
        .replace(/<meta\s+[^>]*name=["']description["'][^>]*>/gi, "")
        .replace(/<meta\s+[^>]*name=["']keywords["'][^>]*>/gi, "")
        .replace(/<meta\s+[^>]*name=["']twitter:[^"']+["'][^>]*>/gi, "")
        .replace(/<meta\s+[^>]*property=["']og:[^"']+["'][^>]*>/gi, "");

    const tags = [
        `<title>${ogp.title || ""}</title>`,
        `<meta name="description" content="${ogp.desc || ""}">`,
        `<meta property="og:title" content="${ogp.title || ""}">`,
        `<meta property="og:description" content="${ogp.desc || ""}">`,
        `<meta property="og:url" content="${ogp.url || ""}">`,
        `<meta property="og:type" content="article">`,
        `<meta property="og:image" content="${ogp.image || ""}">`,
        `<meta property="og:image:width" content="1200">`,
        `<meta property="og:image:height" content="630">`,
        `<meta name="twitter:card" content="summary_large_image">`,
        `<meta name="twitter:title" content="${ogp.title || ""}">`,
        `<meta name="twitter:description" content="${ogp.desc || ""}">`,
        `<meta name="twitter:image" content="${ogp.image || ""}">`,
        `<link rel="canonical" href="${ogp.url || ""}">`,
        ogp.jsonLd
            ? `<script type="application/ld+json">${ogp.jsonLd}</script>`
            : "",
    ].filter(Boolean).join("\n");

    return result.replace(/(<head[^>]*>)/i, `$1\n${tags}`);
}

// ── 定数 ─────────────────────────────────────────────────
const GRADE_MAP = {
    high:       { label: "高校生",  category: "high"       },
    junior:     { label: "中学生",  category: "junior"     },
    elementary: { label: "小学生",  category: "elementary" },
};

const SUBJECT_LABEL = {
    math: "数学",        arithmetic: "算数",
    english: "英語",     japanese: "国語",
    classical: "古文",   science: "理科",
    physics: "物理",     chemistry: "化学",
    biology: "生物",     social: "社会",
    geography: "地理",   history: "歴史",
    informatics: "情報", general: "一般",
};

const SUBJECT_SLUG = {
    "数学":"math","数学Ⅰ":"math","数学Ⅱ・B":"math",
    "算数":"arithmetic","英語":"english","国語":"japanese",
    "古文":"classical","理科":"science","物理":"physics",
    "化学":"chemistry","生物":"biology","社会":"social",
    "地理":"geography","歴史":"history","情報":"informatics",
};

// Firebase IDは20文字英数字 → URLの末尾から抽出
function _extractId(segment) {
    const m = (segment || "").match(/([A-Za-z0-9]{15,24})$/);
    return m ? m[1] : null;
}

// 投稿データ → URL（相対パス）
function buildPostUrl(post) {
    const grade   = { high:"high", junior:"junior", elementary:"elementary" }[post.category] || "other";
    const subject = SUBJECT_SLUG[post.subjects?.[0]] || "general";
    const slug    = (post.text || "")
        .slice(0, 40)
        .replace(/[\s　]+/g, "-")
        .replace(/[/\\?#&=+%[\]{}|^`<>'"]/g, "")
        .replace(/-+/g, "-")
        .replace(/^-|-$/g, "");
    return `/${grade}/${subject}/${slug}-${post.id}`;
}

// ── メインハンドラ ────────────────────────────────────────
// 処理した → true、このルートに該当しない → false
async function handleNewRoutes(req, res, opts) {
    const { db, APP_ROOM_ID, SITE, SITE_NAME } = opts;
    const reqPath  = req.path || "/";
    const parts    = reqPath.split("/").filter(Boolean);
    const grade    = parts[0];
    const subject  = parts[1] || null;
    const titleSeg = parts[2] || null;

    const gradeInfo = GRADE_MAP[grade];
    if (!gradeInfo) return false; // 該当なし → index.jsの既存処理へ

    const postId = titleSeg ? _extractId(titleSeg) : null;

    // ─── 投稿詳細ページ (/high/math/タイトル-ID) ─────────
    if (postId) {
        const base = _getBaseHtml();
        if (!base) {
            res.status(500).send("Template not found");
            return true;
        }

        let snap;
        try {
            snap = await db
                .doc(`artifacts/${APP_ROOM_ID}/public/data/problems/${postId}`)
                .get();
        } catch(e) {
            console.error("[ssr-routes] Firestore error:", e.message);
            res.set("Content-Type", "text/html; charset=utf-8");
            res.set("Cache-Control", "no-cache");
            res.status(200).send(base);
            return true;
        }

        if (!snap.exists || snap.data().isPrivate) {
            res.set("Content-Type", "text/html; charset=utf-8");
            res.set("Cache-Control", "no-cache");
            res.status(200).send(base);
            return true;
        }

        const d          = snap.data();
        const titleRaw   = d.text || "";
        const subjectLbl = SUBJECT_LABEL[subject] || subject || "";
        const postUrl    = `${SITE}/${grade}/${subject || "general"}/${titleSeg}`;
        const ogImage    = `${SITE}/api/ogimage?post=${postId}`;
        const pubDate    = d.timestamp?.toDate?.().toISOString()
                           ?? new Date().toISOString();
        const fullTitle  = _esc(`【${gradeInfo.label}】${titleRaw} - ${SITE_NAME}`);
        const desc       = _esc(_extractText(d.explanation || d.body || ""));

        const breadcrumbLd = JSON.stringify({
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            "itemListElement": [
                { "@type":"ListItem","position":1,"name":"ホーム",         "item":SITE },
                { "@type":"ListItem","position":2,"name":gradeInfo.label,  "item":`${SITE}/${grade}/` },
                { "@type":"ListItem","position":3,"name":subjectLbl,       "item":`${SITE}/${grade}/${subject}/` },
                { "@type":"ListItem","position":4,"name":titleRaw,         "item":postUrl },
            ]
        });

        const articleLd = JSON.stringify({
            "@context": "https://schema.org",
            "@type": "Article",
            "headline":     titleRaw,
            "description":  _extractText(d.explanation || d.body || ""),
            "url":          postUrl,
            "datePublished":pubDate,
            "author":       { "@type":"Person",       "name": d.authorName || "匿名" },
            "publisher":    { "@type":"Organization",  "name": SITE_NAME, "url": SITE },
            "image":        ogImage,
            "keywords":     (d.tags || []).join(", "),
            "inLanguage":   "ja"
        });

        const breadcrumbHtml = `
<nav id="so-breadcrumb" aria-label="パンくずリスト"
  style="margin-top:32px;padding-top:16px;border-top:1px solid #f0f0f0;
         font-size:.78rem;color:#aaa;line-height:2.2;">
  <a href="/" style="color:#f97316;">ホーム</a> &rsaquo;
  <a href="/${grade}/" style="color:#f97316;">${_esc(gradeInfo.label)}</a> &rsaquo;
  <a href="/${grade}/${subject}/" style="color:#f97316;">${_esc(subjectLbl)}</a> &rsaquo;
  <span>${_esc(titleRaw)}</span>
</nav>`;

        let html = _injectAtHead(base, {
            title:  fullTitle,
            desc:   desc,
            url:    postUrl,
            image:  ogImage,
            jsonLd: breadcrumbLd + "\n" + articleLd,
        });

        html = html.replace(/<\/head>/i, `
<script>
window.__INITIAL_POST_ID__    = ${JSON.stringify(postId)};
window.__BREADCRUMB_HTML__    = ${JSON.stringify(breadcrumbHtml)};
window.__POST_CANONICAL_URL__ = ${JSON.stringify(postUrl)};
document.addEventListener("DOMContentLoaded", function() {
    var el = document.getElementById("ssr-seo");
    if (el) el.style.display = "none";
});
</script>
</head>`);

        const bodyText = _esc(_extractText(d.explanation || d.body || "", 500));
        html = html.replace(/<body([^>]*)>/i,
            `<body$1>` +
            `<div id="ssr-seo" style="font-family:sans-serif;padding:16px 20px;` +
            `max-width:800px;margin:0 auto;color:#333;">` +
            `<h1 style="font-size:1.1rem;margin-bottom:8px;">${_esc(titleRaw)}</h1>` +
            `<p style="color:#666;line-height:1.7;">${bodyText}</p>` +
            breadcrumbHtml +
            `</div>`
        );

        res.set("Content-Type", "text/html; charset=utf-8");
        res.set("Cache-Control", "public, max-age=600, s-maxage=600");
        res.status(200).send(html);
        return true;
    }

    // ─── カテゴリ・科目一覧ページ (/high/ or /high/math/) ─
    const base = _getBaseHtml();
    if (!base) {
        res.status(500).send("Template not found");
        return true;
    }

    const subjectLabel = subject ? (SUBJECT_LABEL[subject] || subject) : null;
    const pageTitle    = subjectLabel
        ? `${gradeInfo.label}の${subjectLabel}解説一覧 — ${SITE_NAME}`
        : `${gradeInfo.label}の解説一覧 — ${SITE_NAME}`;
    const canonicalUrl = subject
        ? `${SITE}/${grade}/${subject}/`
        : `${SITE}/${grade}/`;

    let posts = [];
    try {
        const snap = await db
            .collection(`artifacts/${APP_ROOM_ID}/public/data/problems`)
            .where("category", "==", gradeInfo.category)
            .where("isPrivate", "==", false)
            .orderBy("timestamp", "desc")
            .limit(30)
            .get();
        posts = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch(e) {
        console.warn("[ssr-routes] posts fetch:", e.message);
    }

    const listHtml = posts.map(p => {
        const url = buildPostUrl(p);
        const subj = p.subjects?.[0] || "";
        return `<li style="margin-bottom:8px;">` +
            `<a href="${url}" style="color:#f97316;font-weight:600;">${_esc(p.text || "")}</a>` +
            (subj ? `<span style="font-size:.75rem;color:#aaa;margin-left:6px;">${_esc(subj)}</span>` : "") +
            `</li>`;
    }).join("");

    const breadcrumbLd = JSON.stringify({
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        "itemListElement": [
            { "@type":"ListItem","position":1,"name":"ホーム",         "item":SITE },
            { "@type":"ListItem","position":2,"name":gradeInfo.label,  "item":`${SITE}/${grade}/` },
            ...(subjectLabel
                ? [{ "@type":"ListItem","position":3,"name":subjectLabel,"item":canonicalUrl }]
                : [])
        ]
    });

    const ssrDiv = `
<div id="ssr-seo" style="font-family:sans-serif;padding:16px 20px;max-width:800px;margin:0 auto;">
  <nav style="font-size:.82rem;color:#aaa;margin-bottom:12px;">
    <a href="/" style="color:#f97316;">ホーム</a> &rsaquo;
    <a href="/${grade}/" style="color:#f97316;">${_esc(gradeInfo.label)}</a>
    ${subjectLabel ? ` &rsaquo; <span>${_esc(subjectLabel)}</span>` : ""}
  </nav>
  <h1 style="font-size:1.4rem;font-weight:800;margin-bottom:16px;">
    ${_esc(pageTitle.split("—")[0])}
  </h1>
  <ul style="list-style:none;padding:0;">
    ${listHtml || "<li>まだ投稿はありません</li>"}
  </ul>
</div>`;

    let html = _injectAtHead(base, {
        title: _esc(pageTitle),
        desc:  _esc(`StudyOrangeの${gradeInfo.label}向け${subjectLabel || ""}解説一覧。無料の勉強投稿サイト。`),
        url:   canonicalUrl,
        image: `${SITE}/ogp.png`,
        jsonLd: breadcrumbLd,
    });

    html = html.replace(/<\/head>/i, `
<script>
window.__INITIAL_CATEGORY__ = ${JSON.stringify(gradeInfo.category)};
document.addEventListener("DOMContentLoaded", function() {
    var el = document.getElementById("ssr-seo");
    if (el) el.style.display = "none";
});
</script>
</head>`);

    html = html.replace(/<body([^>]*)>/i, `<body$1>${ssrDiv}`);

    res.set("Content-Type", "text/html; charset=utf-8");
    res.set("Cache-Control", "public, max-age=300");
    res.status(200).send(html);
    return true;
}

module.exports = { handleNewRoutes, buildPostUrl, SUBJECT_SLUG };
EOF
log "ssr-routes.js 作成完了"

# ============================================================
# Step 3: functions/index.js にrequireと呼び出しを追加
# 前提: 修正済みindex.js（FIX1〜4適用版）
# ============================================================
log "Step 3: functions/index.js パッチ..."

python3 - << 'PYEOF'
import sys, re

with open("functions/index.js", "r", encoding="utf-8") as f:
    content = f.read()

changed = False

# ── 1. require追加（すでにあればスキップ） ──
if "require('./ssr-routes')" in content or 'require("./ssr-routes")' in content:
    print("  → require はすでに存在。スキップ。")
else:
    # initializeApp(); の直後に追加
    marker = "initializeApp();"
    insert = "\nconst { handleNewRoutes, buildPostUrl, SUBJECT_SLUG } = require('./ssr-routes');"
    if marker in content:
        content = content.replace(marker, marker + insert, 1)
        print("  → require 追加完了")
        changed = True
    else:
        # フォールバック: ファイル先頭
        content = insert.lstrip("\n") + "\n" + content
        print("  → require をファイル先頭に追加（フォールバック）")
        changed = True

# ── 2. 新ルート処理の呼び出しを挿入 ──
if "handleNewRoutes" in content:
    print("  → handleNewRoutes の呼び出しはすでに存在。スキップ。")
else:
    NEW_ROUTE_BLOCK = """
        // ── 新URLルート (/high/, /junior/, /elementary/) ──
        try {
            const _handled = await handleNewRoutes(req, res, { db, APP_ROOM_ID, SITE, SITE_NAME });
            if (_handled) return;
        } catch (_routeErr) {
            console.error("[SSR] handleNewRoutes error:", _routeErr.message);
        }

"""
    # 修正済みindex.jsでは静的ファイルチェック後に挿入する
    # マーカー: 静的ファイルチェックの return 文
    MARKER = 'return res.status(404).send("Not found via SSR");'
    idx = content.find(MARKER)
    if idx == -1:
        print("  ✗ 挿入位置（静的ファイルチェック）が見つかりません。")
        print("    functions/index.js を確認してください。")
        sys.exit(1)

    # MARKER の後の } を探して、その後に挿入
    close_idx = content.find("}", idx)
    if close_idx == -1:
        print("  ✗ } が見つかりません。")
        sys.exit(1)

    insert_pos = close_idx + 1
    content = content[:insert_pos] + "\n" + NEW_ROUTE_BLOCK + content[insert_pos:]
    print("  → handleNewRoutes 呼び出しを挿入完了")
    changed = True

# ── 3. サイトマップのURL形式を新形式に更新 ──
OLD_URL = '`${SITE}/?post=${doc.id}`'
NEW_URL = ('(() => { const _u = buildPostUrl({id:doc.id,...d}); '
           'return _u ? `${SITE}${_u}` : `${SITE}/?post=${doc.id}`; })()')
if OLD_URL in content:
    content = content.replace(OLD_URL, NEW_URL, 1)
    print("  → サイトマップURL形式を更新完了")
    changed = True
else:
    print("  ⚠ サイトマップURLは変更なし（すでに更新済みか確認を）")

if changed:
    with open("functions/index.js", "w", encoding="utf-8") as f:
        f.write(content)
    print("  → functions/index.js 書き込み完了")
else:
    print("  → 変更なし")
PYEOF

# ── 挿入確認 ──
echo ""
echo "--- 確認: functions/index.js 内の handleNewRoutes ---"
grep -n "handleNewRoutes" functions/index.js && log "挿入確認OK" || warn "見つかりません"
echo "--- 確認: ssr-routes.js の行数 ---"
wc -l functions/ssr-routes.js

# ============================================================
# Step 4: public/post.html 作成
# ============================================================
log "Step 4: public/post.html 作成..."
if [ -f "public/post.html" ]; then
    warn "  → post.html は既存。スキップ。"
else
    cp public/index.html public/post.html
    # canonical を /post/ 用に更新
    python3 - << 'PYEOF'
import re
with open("public/post.html", "r", encoding="utf-8") as f:
    c = f.read()
c = re.sub(
    r'<link\s+rel=["\']canonical["\'][^>]*>',
    '<link rel="canonical" href="https://skyseed-7ea9c.web.app/post/">',
    c
)
with open("public/post.html", "w", encoding="utf-8") as f:
    f.write(c)
print("  → post.html 作成完了")
PYEOF
fi

# ============================================================
# Step 5: public/index.html に静的SEOコンテンツ挿入
# ============================================================
log "Step 5: public/index.html 静的コンテンツ挿入..."

python3 - << 'PYEOF'
import sys, re

with open("public/index.html", "r", encoding="utf-8") as f:
    content = f.read()

if "so-static-landing" in content:
    print("  → 静的コンテンツは既存。スキップ。")
    sys.exit(0)

STATIC = '''
<!-- ★ SEO静的コンテンツ（クローラー向け・JSで非表示） -->
<div id="so-static-landing" style="font-family:\'Noto Sans JP\',sans-serif;max-width:900px;margin:0 auto;padding:24px 20px 0;">

  <section style="margin-bottom:28px;">
    <h1 style="font-size:1.4rem;font-weight:800;color:#111;line-height:1.5;margin-bottom:14px;">
      StudyOrange（スタディオレンジ）<br>
      小中高生が解説を投稿・共有できる無料の勉強投稿サイト
    </h1>
    <p style="font-size:.95rem;line-height:1.85;color:#333;margin-bottom:10px;">
      StudyOrangeは、小学生・中学生・高校生が
      <strong>数学・英語・国語・理科・社会などの解説を自分で投稿・共有できる
      無料の勉強投稿サイト</strong>です。
      「塾なしで勉強したい」「自分の解説を誰かに読んでほしい」
      そんな生徒のために作りました。
    </p>
    <p style="font-size:.95rem;line-height:1.85;color:#333;">
      他の人の解説を読んで学んだり、自分の理解をアウトプットしたり。
      広告なし・登録無料・スマホ対応です。
    </p>
  </section>

  <section style="margin-bottom:24px;">
    <h2 style="font-size:1rem;font-weight:700;color:#f97316;margin-bottom:10px;">学年から探す</h2>
    <div style="display:flex;gap:10px;flex-wrap:wrap;">
      <a href="/high/"       style="padding:8px 20px;background:#dbeafe;color:#1d4ed8;border-radius:20px;font-weight:700;font-size:.88rem;text-decoration:none;">高校生の解説</a>
      <a href="/junior/"     style="padding:8px 20px;background:#dcfce7;color:#166534;border-radius:20px;font-weight:700;font-size:.88rem;text-decoration:none;">中学生の解説</a>
      <a href="/elementary/" style="padding:8px 20px;background:#fef9c3;color:#854d0e;border-radius:20px;font-weight:700;font-size:.88rem;text-decoration:none;">小学生の解説</a>
    </div>
  </section>

  <section style="margin-bottom:24px;">
    <h2 style="font-size:1rem;font-weight:700;color:#f97316;margin-bottom:10px;">科目から探す</h2>
    <div style="display:flex;gap:8px;flex-wrap:wrap;">
      <a href="/high/math/"         style="padding:6px 14px;border:1.5px solid #e5e7eb;border-radius:20px;font-size:.82rem;color:#555;text-decoration:none;">高校数学</a>
      <a href="/high/english/"      style="padding:6px 14px;border:1.5px solid #e5e7eb;border-radius:20px;font-size:.82rem;color:#555;text-decoration:none;">高校英語</a>
      <a href="/high/japanese/"     style="padding:6px 14px;border:1.5px solid #e5e7eb;border-radius:20px;font-size:.82rem;color:#555;text-decoration:none;">高校国語</a>
      <a href="/high/physics/"      style="padding:6px 14px;border:1.5px solid #e5e7eb;border-radius:20px;font-size:.82rem;color:#555;text-decoration:none;">物理</a>
      <a href="/high/chemistry/"    style="padding:6px 14px;border:1.5px solid #e5e7eb;border-radius:20px;font-size:.82rem;color:#555;text-decoration:none;">化学</a>
      <a href="/junior/math/"       style="padding:6px 14px;border:1.5px solid #e5e7eb;border-radius:20px;font-size:.82rem;color:#555;text-decoration:none;">中学数学</a>
      <a href="/junior/english/"    style="padding:6px 14px;border:1.5px solid #e5e7eb;border-radius:20px;font-size:.82rem;color:#555;text-decoration:none;">中学英語</a>
      <a href="/junior/japanese/"   style="padding:6px 14px;border:1.5px solid #e5e7eb;border-radius:20px;font-size:.82rem;color:#555;text-decoration:none;">中学国語</a>
      <a href="/elementary/arithmetic/" style="padding:6px 14px;border:1.5px solid #e5e7eb;border-radius:20px;font-size:.82rem;color:#555;text-decoration:none;">算数</a>
    </div>
  </section>

  <section style="margin-bottom:28px;">
    <a href="/post/" style="display:inline-flex;align-items:center;gap:8px;padding:12px 24px;
       background:#f97316;color:#fff;border-radius:12px;font-weight:700;font-size:.9rem;text-decoration:none;">
      解説の投稿一覧を見る →
    </a>
  </section>

  <!-- ★ここに科目別のコンテンツを書く（各200〜400文字）→ SEOの核心 -->
  <section style="margin-bottom:32px;">
    <h2 style="font-size:1rem;font-weight:700;color:#f97316;margin-bottom:16px;">科目別の勉強ガイド</h2>

    <article style="margin-bottom:16px;padding:16px;background:#f9fafb;border-radius:12px;">
      <h3 style="font-size:.95rem;font-weight:700;color:#111;margin-bottom:8px;">数学の解説を探す</h3>
      <p style="font-size:.85rem;line-height:1.75;color:#555;">
        ここに数学の勉強法・解説のポイントを書いてください（200文字以上推奨）。
      </p>
      <a href="/high/math/" style="font-size:.82rem;color:#f97316;">高校数学の解説一覧 →</a>
    </article>

    <article style="margin-bottom:16px;padding:16px;background:#f9fafb;border-radius:12px;">
      <h3 style="font-size:.95rem;font-weight:700;color:#111;margin-bottom:8px;">英語の解説を探す</h3>
      <p style="font-size:.85rem;line-height:1.75;color:#555;">
        ここに英語の勉強法・解説のポイントを書いてください（200文字以上推奨）。
      </p>
      <a href="/high/english/" style="font-size:.82rem;color:#f97316;">高校英語の解説一覧 →</a>
    </article>

  </section>

</div>
<script>
document.addEventListener("DOMContentLoaded", function() {
    var el = document.getElementById("so-static-landing");
    if (el) el.style.display = "none";
});
</script>
'''

body_match = re.search(r'<body[^>]*>', content)
if not body_match:
    print("  ✗ <body>タグが見つかりません。")
    sys.exit(1)

pos = body_match.end()
content = content[:pos] + "\n" + STATIC + content[pos:]
with open("public/index.html", "w", encoding="utf-8") as f:
    f.write(content)
print("  → 静的コンテンツ挿入完了")
PYEOF

# ============================================================
# Step 6: detail.js にパンくず追加
# ============================================================
log "Step 6: detail.js にパンくず追加..."

DETAIL_PATH=""
for p in "public/js/detail.js" "js/detail.js"; do
    [ -f "$p" ] && DETAIL_PATH="$p" && break
done

if [ -z "$DETAIL_PATH" ]; then
    warn "detail.js が見つかりません。スキップ。"
else
    python3 - << PYEOF
detail_path = "$DETAIL_PATH"
with open(detail_path, "r", encoding="utf-8") as f:
    content = f.read()

if "__BREADCRUMB_HTML__" in content:
    print(f"  → パンくずコードは既存。スキップ。")
else:
    code = '''
    // ★ SSRから受け取ったパンくずを投稿末尾に挿入
    if (window.__BREADCRUMB_HTML__) {
        const _crumbEl = document.createElement("div");
        _crumbEl.innerHTML = window.__BREADCRUMB_HTML__;
        const _ans = document.getElementById("detail-answers-section");
        if (_ans && _ans.parentElement) {
            _ans.parentElement.insertBefore(_crumbEl, _ans);
        }
        window.__BREADCRUMB_HTML__ = null;
    }
'''
    marker = 'document.getElementById("ssr-seo")?.remove();'
    if marker in content:
        content = content.replace(marker, marker + "\n" + code, 1)
        with open(detail_path, "w", encoding="utf-8") as f:
            f.write(content)
        print(f"  → {detail_path} にパンくずコード追加完了")
    else:
        print(f"  ⚠ ssr-seo の remove 処理が見つかりません。detail.js を確認してください。")
PYEOF
fi

# ============================================================
# 完了
# ============================================================
echo ""
echo "=========================================="
echo "  変更ファイル:"
echo "  ✓ firebase.json         リライト追加"
echo "  ✓ functions/ssr-routes.js  新規作成"
echo "  ✓ functions/index.js    require + 呼び出し追加"
echo "  ✓ public/post.html      新規作成"
echo "  ✓ public/index.html     静的コンテンツ追加"
echo "  ✓ detail.js             パンくず追加"
echo "  バックアップ: .seo-backup/"
echo "=========================================="
echo ""

read -p "デプロイしますか？ (y/N): " CONFIRM
if [[ "$CONFIRM" =~ ^[Yy]$ ]]; then
    firebase deploy --only hosting,functions
    log "🎉 デプロイ完了！"
    echo ""
    echo "確認URL:"
    echo "  https://skyseed-7ea9c.web.app/high/"
    echo "  https://skyseed-7ea9c.web.app/high/math/"
    echo "  https://skyseed-7ea9c.web.app/post/"
    echo "  https://skyseed-7ea9c.web.app/sitemap.xml"
else
    warn "後で firebase deploy を実行してください。"
fi

log "完了 🍊"
