// ============================================================
// ssr-routes.js — 新URLルート処理
// /high/math/タイトル-POSTID 形式を担当
// 完全自己完結: db, APP_ROOM_ID, SITE, SITE_NAME だけ外部から受け取る
// ============================================================
"use strict";
const fs   = require("fs");
const { onRequest } = require("firebase-functions/v2/https");
const { getFirestore } = require("firebase-admin/firestore");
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
    const slug    = (post.text || "無題")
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

    const postId = titleSeg ? _extractId(decodeURIComponent(titleSeg.split('&')[0].split('?')[0])) : null;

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

</script>
</head>`);

        const bodyText = _esc(_extractText(d.explanation || d.body || "", 500));
        html = html.replace(/<body([^>]*)>/i,
            `<body$1>` +
            `<div id="ssr-seo" style="display:none;">` +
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

    return false; // カテゴリページはssrRoutesHandlerに任せる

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

/**
 * ssr-routes.js
 * StudyOrange - パス別 SSR Cloud Function
 * /math, /english, /junior, /high … などのパスに対して
 * SEO最適化済みのHTMLをサーバーサイドで返す。
 *
 * デプロイ: firebase deploy --only functions:ssrRoutes
 */

// ── 定数 ─────────────────────────────────────────────────────
const SITE      = "https://skyseed-7ea9c.web.app";
const SITE_NAME = "StudyOrange";
const APP_ROOM_ID = "study-orange-default";

// ── パスメタデータ定義 ────────────────────────────────────────
const PATH_META = {
  "/math":       { title: "数学の勉強方法一覧",   subject: "数学",   desc: "数学のおすすめ勉強法・解説を公開。中学数学・高校数学のテスト対策・受験対策まで分かりやすい解説が揃っています。" },
  "/english":    { title: "英語の勉強方法一覧",   subject: "英語",   desc: "英語のおすすめ勉強法・解説を公開。単語・文法・長文読解・リスニングのコツをわかりやすく紹介します。" },
  "/japanese":   { title: "国語の勉強方法一覧",   subject: "国語",   desc: "国語のおすすめ勉強法・解説を公開。現代文・古文・漢文のテスト対策・受験対策を分かりやすく解説します。" },
  "/science":    { title: "理科の勉強方法一覧",   subject: "理科",   desc: "理科（物理・化学・生物・地学）のおすすめ勉強法を公開。中学・高校の理科テスト対策に役立ちます。" },
  "/physics":    { title: "物理の勉強方法一覧",   subject: "物理",   desc: "物理のおすすめ勉強法・解説を公開。高校物理のテスト対策・受験勉強に役立つ解説が揃っています。" },
  "/chemistry":  { title: "化学の勉強方法一覧",   subject: "化学",   desc: "化学のおすすめ勉強法・解説を公開。高校化学のテスト対策・受験勉強に役立つ解説が揃っています。" },
  "/biology":    { title: "生物の勉強方法一覧",   subject: "生物",   desc: "生物のおすすめ勉強法・解説を公開。高校生物のテスト対策・受験勉強に役立つ解説が揃っています。" },
  "/social":     { title: "社会の勉強方法一覧",   subject: "社会",   desc: "社会（歴史・地理・公民）のおすすめ勉強法を公開。中学・高校の社会テスト対策に役立ちます。" },
  "/history":    { title: "歴史の勉強方法一覧",   subject: "歴史",   desc: "歴史のおすすめ勉強法・解説を公開。中学・高校の歴史テスト対策・受験対策を分かりやすく解説します。" },
  "/geography":  { title: "地理の勉強方法一覧",   subject: "地理",   desc: "地理のおすすめ勉強法・解説を公開。中学・高校の地理テスト対策・受験対策を分かりやすく解説します。" },
  "/arithmetic": { title: "算数の勉強方法一覧",   subject: "算数",   desc: "算数のおすすめ勉強法・解説を公開。小学生の算数テスト対策・つまずきポイントをわかりやすく解説します。" },
  "/junior":     { title: "中学生の勉強方法一覧", subject: null,     desc: "中学生向けの勉強法・解説を公開。数学・英語・理科・社会・国語のテスト対策・高校受験対策が揃っています。" },
  "/high":       { title: "高校生の勉強方法一覧", subject: null,     desc: "高校生向けの勉強法・解説を公開。数学・英語・物理・化学などのテスト対策・大学受験対策が揃っています。" },
  "/elementary": { title: "小学生の勉強方法一覧", subject: null,     desc: "小学生向けの勉強法・解説を公開。算数・国語・理科・社会をわかりやすく解説。テスト対策にも役立ちます。" },
};

// Subject名→Firestoreのsubjectフィールド値マッピング
const SUBJECT_TO_FIRESTORE = {
  "数学": ["数学", "math"],
  "英語": ["英語", "english"],
  "国語": ["国語", "japanese"],
  "理科": ["理科", "science"],
  "物理": ["物理", "physics"],
  "化学": ["化学", "chemistry"],
  "生物": ["生物", "biology"],
  "社会": ["社会", "social"],
  "歴史": ["歴史", "history"],
  "地理": ["地理", "geography"],
  "算数": ["算数", "arithmetic"],
};

const GRADE_TO_FIRESTORE = {
  "/junior":     "junior",
  "/high":       "high",
  "/elementary": "elementary",
};

// HTMLエスケープ
function esc(s) {
  return String(s || "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// HTMLタグ除去
function extractText(html, maxLen = 120) {
  const t = (html || "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
  return t.length <= maxLen ? t : t.slice(0, maxLen - 3) + "...";
}

// テンプレートHTML読み込み
function getTemplate() {
  try { return fs.readFileSync(path.join(__dirname, "template.html"), "utf8"); }
  catch(e) { console.error("[ssrRoutes] template.html not found:", e.message); return null; }
}

// <head>直後にメタタグを注入
function injectMeta(html, { title, desc, url, jsonLd }) {
  // 既存タグを除去して重複を防ぐ
  let result = html
    .replace(/<title>[^<]*<\/title>/gi, "")
    .replace(/<link\s+[^>]*rel=["']canonical["'][^>]*>/gi, "")
    .replace(/<meta\s+[^>]*name=["']description["'][^>]*>/gi, "")
    .replace(/<meta\s+[^>]*name=["']twitter:[^"']+["'][^>]*>/gi, "")
    .replace(/<meta\s+[^>]*property=["']og:[^"']+["'][^>]*>/gi, "");

  const tags = [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(desc)}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(desc)}">`,
    `<meta property="og:url" content="${esc(url)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:image" content="${SITE}/ogp.png">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="630">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(desc)}">`,
    `<link rel="canonical" href="${esc(url)}">`,
    jsonLd ? `<script type="application/ld+json">${jsonLd}</script>` : "",
  ].filter(Boolean).join("\n");

  return result.replace(/(<head[^>]*>)/i, `$1\n${tags}`);
}

// ── メインハンドラ ────────────────────────────────────────────

const GRADE_INFO = {
    high:       { label: "高校生",  category: "high"       },
    junior:     { label: "中学生",  category: "junior"     },
    elementary: { label: "小学生",  category: "elementary" },
};
const SLUG_TO_LABEL = {
    math:"数学", arithmetic:"算数", english:"英語", japanese:"国語",
    science:"理科", physics:"物理", chemistry:"化学", biology:"生物",
    social:"社会", geography:"地理", history:"歴史", informatics:"情報",
};
const SLUG_TO_FS = {
    math:       ["数学","数学Ⅰ","数学Ⅱ・B"],
    arithmetic: ["算数"],
    english:    ["英語"],
    japanese:   ["国語"],
    science:    ["理科"],
    physics:    ["物理"],
    chemistry:  ["化学"],
    biology:    ["生物"],
    social:     ["社会"],
    geography:  ["地理"],
    history:    ["歴史"],
    informatics:["情報"],
};

const ssrRoutesHandler = async (req, res) => {
    const reqPath = req.path.replace(/\/$/, "") || "/";
    const parts = reqPath.split("/").filter(Boolean);
    const gradeSlug   = parts[0] || null;
    const subjectSlug = parts[1] || null;

    // PATH_METAで前方一致チェック
    let matchedKey = null;
    for (const key of Object.keys(PATH_META)) {
        if (reqPath === key || reqPath.startsWith(key + "/")) {
            if (!matchedKey || key.length > matchedKey.length) matchedKey = key;
        }
    }
    // 1. 個別投稿ページ (/high/math/タイトル-ID) かどうかを先に判定
    // handleNewRoutes は内部で postId を検出し、該当すれば HTML を返して true を返します
    const db = getFirestore();
    const handled = await handleNewRoutes(req, res, { db, APP_ROOM_ID, SITE, SITE_NAME });
    if (handled) return; // 処理済みなら終了
   if (!matchedKey) {
        console.warn(`[ssrRoutes] No match for path: ${reqPath}`);
        // 強制リダイレクトではなく、SPA側に処理を委ねるために404か、あるいは単に次へ進む
        return res.status(302).set("Location", "/").send();
    }

    const gradeInfo = GRADE_INFO[gradeSlug] || null;
    // /math や /english のように第1セグメントが科目の場合も対応
    const effectiveSubjectSlug = subjectSlug || (!gradeInfo && SLUG_TO_FS[gradeSlug] ? gradeSlug : null);
    const subjectLabel  = effectiveSubjectSlug ? (SLUG_TO_LABEL[effectiveSubjectSlug] || null) : null;
    const subjectFsVals = effectiveSubjectSlug ? (SLUG_TO_FS[effectiveSubjectSlug] || null) : null;

    let pageTitle, pageDesc;
    if (gradeInfo && subjectLabel) {
        pageTitle = `${gradeInfo.label}の${subjectLabel}解説一覧 | ${SITE_NAME}`;
        pageDesc  = `${gradeInfo.label}向けの${subjectLabel}勉強法・解説一覧。無料学習コミュニティStudyOrangeで${subjectLabel}を学ぼう。`;
    } else {
        const meta = PATH_META[matchedKey];
        pageTitle = `${meta.title} | ${SITE_NAME}`;
        pageDesc  = meta.desc;
    }
    const pageUrl = `${SITE}${reqPath}/`;

    let posts = [];
    try {
        let snap;
        if (gradeInfo && subjectFsVals) {
            // 学年＋科目: 学年で絞り込んでJS側で科目フィルタ
            snap = await db
                .collection(`artifacts/${APP_ROOM_ID}/public/data/problems`)
                .where("category", "==", gradeInfo.category)
                .orderBy("timestamp", "desc")
                .limit(80)
                .get();
            posts = snap.docs
                .filter(d => {
                    const data = d.data();
                    if (data.isPrivate) return false;
                    const subj = data.subject || data.subjects?.[0] || "";
                    return subjectFsVals.some(v => subj === v || subj.includes(v));
                })
                .slice(0, 20)
                .map(d => ({ id: d.id, ...d.data() }));
        } else if (gradeInfo) {
            snap = await db
                .collection(`artifacts/${APP_ROOM_ID}/public/data/problems`)
                .where("category", "==", gradeInfo.category)
                .orderBy("timestamp", "desc")
                .limit(20)
                .get();
            posts = snap.docs.filter(d => !d.data().isPrivate).map(d => ({ id: d.id, ...d.data() }));
        } else if (subjectFsVals) {
            // 科目のみ: 多めに取ってJSでフィルタ（インデックス不要）
            snap = await db
                .collection(`artifacts/${APP_ROOM_ID}/public/data/problems`)
                .orderBy("timestamp", "desc")
                .limit(200)
                .get();
            posts = snap.docs
                .filter(d => {
                    const data = d.data();
                    if (data.isPrivate) return false;
                    const subj = data.subject || data.subjects?.[0] || "";
                    return subjectFsVals.some(v => subj === v || subj.includes(v));
                })
                .slice(0, 20)
                .map(d => ({ id: d.id, ...d.data() }));
        }
    } catch(e) {
        console.warn("[ssrRoutes] Firestore fetch failed:", e.message);
    }

    // ① SEO強化URL
    const postUrl = p => {
        try { const u = buildPostUrl(p); return u ? `${SITE}${u}` : `${SITE}/?post=${p.id}`; }
        catch(e) { return `${SITE}/?post=${p.id}`; }
    };

    // ③ パンくずJSON-LD
    const breadcrumbItems = [{ "@type":"ListItem","position":1,"name":"ホーム","item":SITE }];
    if (gradeInfo) breadcrumbItems.push({ "@type":"ListItem","position":2,"name":gradeInfo.label,"item":`${SITE}/${gradeSlug}/` });
    if (subjectLabel) breadcrumbItems.push({ "@type":"ListItem","position": gradeInfo ? 3 : 2,"name":subjectLabel,"item":pageUrl });
    const breadcrumbLd = JSON.stringify({ "@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":breadcrumbItems });

    // ② Article構造化データ強化
    const jsonLd = JSON.stringify({
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        "name": pageTitle,
        "description": pageDesc,
        "url": pageUrl,
        "publisher": { "@type": "Organization", "name": SITE_NAME, "url": SITE },
        "hasPart": posts.slice(0, 5).map(p => ({
            "@type": "Article",
            "headline": p.text || "",
            "url": postUrl(p),
            "datePublished": p.timestamp?.toDate?.()?.toISOString?.() || "",
            "author": { "@type":"Person", "name": p.authorName || "匿名" },
            "description": (p.explanation || p.body || "").replace(/<[^>]*>/g,"").slice(0,120),
            "image": `${SITE}/api/ogimage?post=${p.id}`
        }))
    });

    const postListHtml = posts.length > 0
        ? posts.map(p => {
            const subj = p.subject || p.subjects?.[0] || "";
            const date = p.timestamp?.toDate?.()?.toISOString?.()?.slice(0,10) || "";
            return `<li><a href="${postUrl(p)}">${esc(p.text || "")}</a>${subj ? `<span class="subj">${esc(subj)}</span>` : ""}${date ? `<span class="date">${date}</span>` : ""}</li>`;
        }).join("")
        : "<li>投稿はまだありません</li>";

    // ④ 内部リンク（関連カテゴリ）
    const relatedLinks = (() => {
        const subjects = ["math","english","japanese","science","physics","chemistry","biology","social","history"];
        const grades   = ["high","junior","elementary"];
        let links = "";
        if (gradeInfo) {
            subjects.forEach(s => {
                if (s !== effectiveSubjectSlug) {
                    links += `<a href="${SITE}/${gradeSlug}/${s}/">${gradeInfo.label}の${SLUG_TO_LABEL[s] || s}</a>`;
                }
            });
        } else if (subjectLabel) {
            grades.forEach(g => {
                links += `<a href="${SITE}/${g}/${effectiveSubjectSlug}/">${GRADE_INFO[g].label}の${subjectLabel}</a>`;
            });
        }
        return links;
    })();

    const html = `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esc(pageTitle)}</title>
  <meta name="description" content="${esc(pageDesc)}">
  <meta property="og:title" content="${esc(pageTitle)}">
  <meta property="og:description" content="${esc(pageDesc)}">
  <meta property="og:url" content="${esc(pageUrl)}">
  <meta property="og:type" content="website">
  <meta property="og:image" content="${SITE}/ogp.png">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="canonical" href="${esc(pageUrl)}">
  <script type="application/ld+json">${jsonLd}<\/script>
  <script type="application/ld+json">${breadcrumbLd}<\/script>
  <style>
    *{box-sizing:border-box}
    body{font-family:sans-serif;margin:0;background:#fff;color:#333}
    header{background:#f97316;padding:14px 20px}
    header a{color:#fff;text-decoration:none;font-weight:bold;font-size:1.1rem}
    main{max-width:800px;margin:0 auto;padding:24px 20px}
    h1{font-size:1.4rem;color:#c04800;margin-bottom:8px}
    .desc{color:#666;font-size:.95rem;line-height:1.7;margin-bottom:24px}
    ul{list-style:none;padding:0}
    li{border-bottom:1px solid #f3f3f3;padding:14px 0}
    li a{color:#f97316;font-weight:600;text-decoration:none;font-size:.95rem}
    li a:hover{text-decoration:underline}
    .subj{font-size:.75rem;color:#aaa;margin-left:8px;background:#fff7ed;padding:2px 6px;border-radius:4px}
    .back{display:inline-block;margin-top:28px;padding:10px 20px;background:#f97316;color:#fff;border-radius:8px;text-decoration:none;font-size:.9rem}
    .date{font-size:.72rem;color:#bbb;margin-left:8px}
    footer{margin-top:48px;padding:24px 20px;border-top:1px solid #f0f0f0;max-width:800px;margin-left:auto;margin-right:auto;font-size:.85rem;color:#888;line-height:2}
    footer a{color:#f97316;text-decoration:none;margin-right:16px}
    footer a:hover{text-decoration:underline}
    main div a{display:inline-block;padding:5px 12px;border:1px solid #fed7aa;border-radius:16px;font-size:.8rem;color:#f97316;text-decoration:none}
    main div a:hover{background:#fff7ed}
  </style>
</head>
<body>
  <header><a href="${SITE}">📙 ${SITE_NAME}</a></header>
  <main>
    <h1>${esc(pageTitle.split("|")[0].trim())}</h1>
    <p class="desc">${esc(pageDesc)}</p>
    <ul>${postListHtml}</ul>
    <a class="back" href="${SITE}">すべての投稿を見る →</a>
    ${relatedLinks ? `<div style="margin-top:32px;padding-top:20px;border-top:1px solid #f0f0f0;">
      <p style="font-size:.82rem;color:#999;margin-bottom:10px;">関連カテゴリ</p>
      <div style="display:flex;flex-wrap:wrap;gap:8px;">${relatedLinks}</div>
    </div>` : ""}
  </main>
  <footer>
    <div>${SITE_NAME}は小中高生が解説・問題・質問を投稿して学び合う、広告なしの無料学習コミュニティです。</div>
    <div>
      <a href="${SITE}/about.html">運営者について</a>
      <a href="https://x.com/studyorange" target="_blank" rel="noopener">X (Twitter)</a>
      <a href="https://note.com/o_hiya0209" target="_blank" rel="noopener">note</a>
    </div>
  </footer>
</body>
</html>`;

    res.set("Content-Type", "text/html; charset=utf-8");
    res.set("Cache-Control", "public, max-age=300, s-maxage=300");
    return res.status(200).send(html);
};

module.exports = {
    handleNewRoutes,
    buildPostUrl,
    SUBJECT_SLUG,
    ssrRoutesHandler
};
