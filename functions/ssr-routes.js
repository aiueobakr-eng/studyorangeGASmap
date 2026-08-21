"use strict";
const fs   = require("fs");
const { onRequest } = require("firebase-functions/v2/https");
const { getFirestore } = require("firebase-admin/firestore");
const path = require("path");

// ── ユーティリティ ───────────────────────────────────────────────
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
            ? `<script type="application/ld+json">${ogp.jsonLd}<\/script>`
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

function _extractId(segment) {
    const m = (segment || "").match(/([A-Za-z0-9]{15,24})$/);
    return m ? m[1] : null;
}

function buildPostUrl(post) {
    const grade   = { high:"high", junior:"junior", elementary:"elementary" }[post.category] || "other";
    const subject = SUBJECT_SLUG[post.subjects?.[0]] || "general";
    const slug    = (post.text || "無題")
        .slice(0, 40)
        .replace(/[\s\u3000]+/g, "-")
        .replace(/[/\\?#&=+%[\]{}|^`<>'"]/g, "")
        .replace(/-+/g, "-")
        .replace(/^-|-$/g, "");
    return `/${grade}/${subject}/${slug}-${post.id}`;
}

// ── handleNewRoutes ──────────────────────────────────────
async function handleNewRoutes(req, res, opts) {
    const { db, APP_ROOM_ID, SITE, SITE_NAME } = opts;
    const reqPath  = req.path || "/";
    const parts    = reqPath.split("/").filter(Boolean);
    const grade    = parts[0];
    const subject  = parts[1] || null;
    const titleSeg = parts[2] || null;

    const gradeInfo = GRADE_MAP[grade];
    if (!gradeInfo) return false;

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
            const notFoundHtml = base
                .replace(/<title>[^<]*<\/title>/gi, "")
                .replace(/<link\s+[^>]*rel=["']canonical["'][^>]*>/gi, "")
                .replace(/<meta\s+[^>]*name=["']robots["'][^>]*>/gi, "")
                .replace(/<\/head>/i,
                    `<title>投稿が見つかりません - ${SITE_NAME}</title>\n<meta name="robots" content="noindex, follow">\n</head>`);
            res.status(404).send(notFoundHtml);
            return true;
        }

        const d          = snap.data();
        const titleRaw   = d.text || "";
        const subjectLbl = SUBJECT_LABEL[subject] || subject || "";
        // 要求されたslugが異なっても、正規URLは投稿データから一意に生成する
        const postUrl    = `${SITE}${buildPostUrl({ id: postId, ...d })}`;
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
<\/script>
<\/head>`);

        const bodyText = _esc(_extractText(d.explanation || d.body || "", 3000));
        html = html.replace(/<body([^>]*)>/i,
            `<body$1>` +
            `<main id="ssr-seo" style="font-family:sans-serif;padding:24px 20px;max-width:800px;margin:0 auto;color:#333;">` +
            `<h1 style="font-size:1.1rem;margin-bottom:8px;">${_esc(titleRaw)}</h1>` +
            `<p style="color:#666;line-height:1.7;">${bodyText}</p>` +
            breadcrumbHtml +
            `</main>`
        );

        res.set("Content-Type", "text/html; charset=utf-8");
        res.set("Cache-Control", "public, max-age=600, s-maxage=600");
        res.status(200).send(html);
        return true;
    }

    // ─── カテゴリ・科目一覧ページはssrRoutesHandlerに任せる ─
    return false;
}

// ── StudyOrange SSR Cloud Function ─────────────────────────
const SITE      = "https://skyseed-7ea9c.web.app";
const SITE_NAME = "StudyOrange (スタディオレンジ)";
const APP_ROOM_ID = "study-orange-default";

const PATH_META = {
  "/math":       { title: "数学の問題解説・テスト対策一覧",   subject: "数学",   desc: "数学の問題解説・テスト対策を無料公開。中学数学・高校数学（数ⅠA・数ⅡB）の定期テスト対策・受験対策まで分かりやすい解説が揃っています。" },
  "/english":    { title: "英語の問題解説・テスト対策一覧",   subject: "英語",   desc: "英語の問題解説・テスト対策を無料公開。単語・文法・長文読解・リスニングのコツをわかりやすく紹介します。" },
  "/japanese":   { title: "国語の問題解説・テスト対策一覧",   subject: "国語",   desc: "国語の問題解説・テスト対策を無料公開。現代文・古文・漢文のテスト対策・受験対策を分かりやすく解説します。" },
  "/science":    { title: "理科の問題解説・テスト対策一覧",   subject: "理科",   desc: "理科（物理・化学・生物・地学）の問題解説を無料公開。中学・高校の理科テスト対策に役立ちます。" },
  "/physics":    { title: "物理の問題解説・テスト対策一覧",   subject: "物理",   desc: "物理の問題解説・テスト対策を無料公開。高校物理（力学・電磁気・波動）のテスト対策・受験勉強に役立つ解説が揃っています。" },
  "/chemistry":  { title: "化学の問題解説・テスト対策一覧",   subject: "化学",   desc: "化学の問題解説・テスト対策を無料公開。高校化学のテスト対策・受験勉強に役立つ解説が揃っています。" },
  "/biology":    { title: "生物の問題解説・テスト対策一覧",   subject: "生物",   desc: "生物の問題解説・テスト対策を無料公開。高校生物のテスト対策・受験勉強に役立つ解説が揃っています。" },
  "/social":     { title: "社会の問題解説・テスト対策一覧",   subject: "社会",   desc: "社会（歴史・地理・公民）の問題解説を無料公開。中学・高校の社会テスト対策に役立ちます。" },
  "/history":    { title: "歴史の問題解説・テスト対策一覧",   subject: "歴史",   desc: "歴史の問題解説・テスト対策を無料公開。中学・高校の歴史テスト対策・受験対策を分かりやすく解説します。" },
  "/geography":  { title: "地理の問題解説・テスト対策一覧",   subject: "地理",   desc: "地理の問題解説・テスト対策を無料公開。中学・高校の地理テスト対策・受験対策を分かりやすく解説します。" },
  "/arithmetic": { title: "算数の問題解説・テスト対策一覧",   subject: "算数",   desc: "算数の問題解説・テスト対策を無料公開。小学生の算数テスト対策・つまずきポイントをわかりやすく解説します。" },
  "/junior":     { title: "中学生のテスト対策・問題解説一覧", subject: null,     desc: "中学生向けの問題解説・テスト対策を無料公開。数学・英語・理科・社会・国語の定期テスト対策・高校受験対策が揃っています。" },
  "/high":       { title: "高校生のテスト対策・問題解説一覧", subject: null,     desc: "高校生向けの問題解説・テスト対策を無料公開。数学・英語・物理・化学などの定期テスト対策・大学受験対策が揃っています。" },
  "/elementary": { title: "小学生のテスト対策・問題解説一覧", subject: null,     desc: "小学生向けの問題解説・テスト対策を無料公開。算数・国語・理科・社会をわかりやすく解説。テスト対策にも役立ちます。" },
};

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

function esc(s) {
  return String(s || "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function extractText(html, maxLen = 120) {
  const t = (html || "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
  return t.length <= maxLen ? t : t.slice(0, maxLen - 3) + "...";
}

function getTemplate() {
  try { return fs.readFileSync(path.join(__dirname, "template.html"), "utf8"); }
  catch(e) { console.error("[ssrRoutes] template.html not found:", e.message); return null; }
}

function injectMeta(html, { title, desc, url, jsonLd }) {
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
    jsonLd ? `<script type="application/ld+json">${jsonLd}<\/script>` : "",
  ].filter(Boolean).join("\n");

  return result.replace(/(<head[^>]*>)/i, `$1\n${tags}`);
}

// ── 数学のみサブカテゴリ（subjectsフィールドで正確に判定） ──
const SUBJECT_SUBCATEGORIES = {
    math: {
        high:       ["数学Ⅰ・A", "数学Ⅱ・B", "数学Ⅲ・C"],
        junior:     ["数と式", "方程式・不等式", "関数", "図形", "データの活用"],
        elementary: ["計算", "図形", "割合・比", "単位・測定"],
    },
};

const MATH_SUBCAT_MATCH = {
    "数学Ⅰ・A": ["数学Ⅰ", "数学IA", "数IA", "数1A", "数学Ⅰ・A"],
    "数学Ⅱ・B": ["数学Ⅱ", "数学IIB", "数学ⅡB", "数ⅡB", "数2B", "数学Ⅱ・B"],
    "数学Ⅲ・C": ["数学Ⅲ", "数学IIIC", "数学ⅢC", "数ⅢC", "数3", "数学Ⅲ・C"],
};

// ── カテゴリ別リード文 ────────────────────────────────────
const LEAD_TEXT = {
    "high:math":      "高校数学は数学Ⅰ・A、数学Ⅱ・B、数学Ⅲ・Cと段階的に積み上がる教科です。二次関数・三角比・確率・微分積分など各単元が密接につながっているため、つまずいた単元を早めに克服することが大切です。定期テスト対策では公式の丸暗記より「なぜその公式になるか」を理解することで応用問題にも対応できます。StudyOrangeには高校生が書いた数学の解説が投稿されており、教科書とは違う視点で理解を深めることができます。大学受験を見据えた解説から定期テスト向けの基礎解説まで幅広く揃っています。",
    "high:english":   "高校英語は文法・長文読解・リスニング・英作文の4技能が問われます。共通テストでは特にリーディングの速読力と英作文が重視されるため、語彙力と文法の土台を早期に固めることが重要です。単語は例文の中で覚えると定着しやすく、長文読解では全体の論旨をつかむ練習が得点力を上げます。StudyOrangeでは高校生目線の英語解説が読め、参考書とは違った分かりやすい説明で理解が深まります。",
    "high:japanese":  "高校国語は現代文・古文・漢文の3領域があります。現代文は評論文と小説で異なるアプローチが必要で、論理的な読解力が求められます。古文は単語・文法・敬語の3つを押さえることで理解度が大きく変わります。漢文は句法（レ点・一二点など）を覚えることが読解への近道です。StudyOrangeでは現役高校生が書いた国語の解説が投稿されており、同じ学年の視点から実体験に基づいた説明が読めます。",
    "high:physics":   "高校物理は力学・電磁気・波動・熱力学・原子の5分野で構成されます。数式と現象のイメージを結びつける力が求められ、公式の意味を理解することが得点アップの鍵です。力学は物理全体の基礎となるため、運動方程式やエネルギー保存則を確実に押さえましょう。StudyOrangeでは高校生が書いた物理の解説が読め、難しい概念を分かりやすく説明した投稿が揃っています。",
    "high:chemistry": "高校化学は物質の構造・化学反応・有機化学・無機化学の4分野があります。モルの概念を正確に理解することが化学計算の出発点です。有機化学は官能基ごとに性質を整理すると覚えやすく、無機化学は周期表と結びつけて学ぶと定着しやすいです。StudyOrangeには高校生が書いた化学の解説が投稿されており、複雑な反応式や計算問題の解き方を丁寧に説明した記事が揃っています。",
    "high:biology":   "高校生物は細胞・遺伝・代謝・生態系・進化を学ぶ教科です。暗記量が多く見えますが、各分野の仕組みを理解することで自然と用語が頭に入ってきます。特に遺伝の計算問題やDNA複製の仕組みは図を使って理解するのがおすすめです。StudyOrangeでは高校生が書いた生物の解説が読め、複雑な生命現象をイラストや図解で分かりやすく説明した投稿が揃っています。",
    "high:science":   "高校理科は物理・化学・生物・地学の4科目があります。各科目で異なるアプローチが必要で、物理は計算・化学は暗記と計算・生物は暗記中心・地学は理解と暗記のバランスが求められます。StudyOrangeでは高校生が書いた理科の解説が読め、定期テストや大学受験に役立つ具体的な解説が揃っています。",
    "high:history":   "高校歴史（日本史・世界史）は膨大な量に見えますが、因果関係で理解すると格段に覚えやすくなります。なぜその出来事が起きたか・その後どう影響したかという流れを意識すると知識がつながります。StudyOrangeでは高校生が書いた歴史の解説が読め、複雑な出来事の背景を分かりやすく説明した投稿が揃っています。",
    "high:geography": "高校地理は地形・気候・農業・工業・都市・人口などを学ぶ教科です。暗記より因果関係の理解が重要で、地図と結びつけて覚えることで定着しやすくなります。StudyOrangeでは高校生が書いた地理の解説が読め、世界各地の地理的特徴を分かりやすく説明した投稿が揃っています。共通テスト対策にも役立ちます。",
    "junior:math":    "中学数学は方程式・関数・図形・データの活用の4分野があります。小学算数と比べて抽象度が上がりますが、前の単元とのつながりを意識することが理解への近道です。一次方程式→連立方程式→二次方程式と積み上がるため、前の単元のつまずきを放置しないことが大切です。StudyOrangeでは中学生が書いた数学の解説が読め、定期テスト対策から高校受験まで役立つ解説を無料で閲覧できます。",
    "junior:english": "中学英語は高校英語・大学受験・社会人英語の全ての土台となります。特に中1で学ぶbe動詞・一般動詞・疑問文・否定文の作り方は英語全体の基礎なので早めに完璧にすることが大切です。単語は音と一緒に覚えると定着しやすく、文法ルールは例文で覚えると実践で使いやすくなります。StudyOrangeでは中学生が書いた英語の解説が読め、高校受験対策にも活用できます。",
    "junior:japanese":"中学国語は現代文読解・古文・漢字・作文の4分野があります。現代文は根拠を本文から探す読み方を身につけると得点が安定します。古文は基本的な仮名遣いと頻出単語を押さえることが大切です。StudyOrangeでは中学生目線の国語解説が読め、定期テストや高校受験対策に役立つ投稿が揃っています。",
    "junior:science": "中学理科は物質とエネルギー・生命・地球の3分野があります。日常生活と結びつけて理解できる単元が多く、実験の手順や結果の理由を言葉で説明できると定期テストで差がつきます。StudyOrangeでは中学生が書いた理科の解説が読め、実験の仕組みや暗記のコツを分かりやすく解説した投稿が揃っています。",
    "junior:social":  "中学社会は地理・歴史・公民の3分野があります。地理は地図と結びつけ・歴史は流れで理解・公民は日常のニュースと結びつけることで覚えやすくなります。StudyOrangeでは中学生が書いた社会の解説が投稿されており、高校受験の社会対策にも役立ちます。",
    "elementary:arithmetic":"小学算数は計算・図形・割合・速さなど中学数学の土台となる大切な科目です。特に分数のかけ算・わり算・小数の計算は中学で方程式を解く際の基礎になります。なぜその計算をするのかを図や絵で理解すると算数が得意になる近道です。StudyOrangeでは小学生にも分かりやすい算数の解説が投稿されており、保護者の方も安心して使える広告なし・無料の学習サイトです。",
    "high:":          "StudyOrangeの高校生カテゴリでは、数学・英語・国語・物理・化学・生物・社会・歴史・地理など全科目の問題解説・テスト対策を無料で公開しています。現役高校生が自分の理解をアウトプットするために書いた解説は、同じ目線で分かりやすいと好評です。定期テスト対策から大学受験（共通テスト・二次試験）まで幅広い内容が揃っています。塾なしで自宅学習したい高校生に特におすすめの広告なし学習コミュニティです。",
    "junior:":        "StudyOrangeの中学生カテゴリでは、数学・英語・国語・理科・社会の全科目の問題解説・定期テスト対策を無料で公開しています。同じ中学生が書いた解説を読むことで、教科書では分かりにくい単元も理解できます。連立方程式・一次関数・英語文法・歴史のまとめなど内申点に直結する単元の解説が充実しています。高校受験を目指す中学生から定期テストで点数を上げたい人まで幅広く活用できます。",
    "elementary:":    "StudyOrangeの小学生カテゴリでは、算数・国語・理科・社会の問題解説・テスト対策を無料で公開しています。分数のわり算・面積の求め方・都道府県の覚え方など、つまずきやすいポイントをやさしく説明した解説が揃っています。保護者の方も安心して使える広告なし・登録不要の学習サイトです。",
    ":math":          "StudyOrangeの数学カテゴリでは、小学算数・中学数学・高校数学（数ⅠA・数ⅡB・数ⅢC）の問題解説を無料で公開しています。各学年の利用者が書いた解説は教科書とは違う視点で数学を理解する助けになります。計算のコツ・公式の導き方・入試問題の解き方など幅広い内容が揃っています。",
    ":english":       "StudyOrangeの英語カテゴリでは、中学英語・高校英語の問題解説・テスト対策を無料で公開しています。文法の基礎から長文読解のテクニックまで、実際の学習者が書いた実践的な解説が揃っています。高校受験・大学受験の英語対策にも活用できます。",
};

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

    let matchedKey = null;
    for (const key of Object.keys(PATH_META)) {
        if (reqPath === key || reqPath.startsWith(key + "/")) {
            if (!matchedKey || key.length > matchedKey.length) matchedKey = key;
        }
    }

    const db = getFirestore();
    const handled = await handleNewRoutes(req, res, { db, APP_ROOM_ID, SITE, SITE_NAME });
    if (handled) return;

    if (!matchedKey) {
        console.warn(`[ssrRoutes] No match for path: ${reqPath}`);
        return res.status(302).set("Location", "/").send();
    }

    const gradeInfo = GRADE_INFO[gradeSlug] || null;
    const effectiveSubjectSlug = subjectSlug || (!gradeInfo && SLUG_TO_FS[gradeSlug] ? gradeSlug : null);
    const subjectLabel  = effectiveSubjectSlug ? (SLUG_TO_LABEL[effectiveSubjectSlug] || null) : null;
    const subjectFsVals = effectiveSubjectSlug ? (SLUG_TO_FS[effectiveSubjectSlug] || null) : null;

    let pageTitle, pageDesc;
    if (gradeInfo && subjectLabel) {
        pageTitle = `${gradeInfo.label}の${subjectLabel} テスト対策・問題解説一覧 | ${SITE_NAME}`;
        pageDesc  = `${gradeInfo.label}向けの${subjectLabel}問題解説・テスト対策を無料公開。スタディオレンジ（StudyOrange）で${subjectLabel}の定期テスト対策・受験勉強に役立つ解説を学ぼう。`;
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

    const postUrl = p => {
        try { const u = buildPostUrl(p); return u ? `${SITE}${u}` : `${SITE}/?post=${p.id}`; }
        catch(e) { return `${SITE}/?post=${p.id}`; }
    };

    const breadcrumbItems = [{ "@type":"ListItem","position":1,"name":"ホーム","item":SITE }];
    if (gradeInfo) breadcrumbItems.push({ "@type":"ListItem","position":2,"name":gradeInfo.label,"item":`${SITE}/${gradeSlug}/` });
    if (subjectLabel) breadcrumbItems.push({ "@type":"ListItem","position": gradeInfo ? 3 : 2,"name":subjectLabel,"item":pageUrl });
    const breadcrumbLd = JSON.stringify({ "@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":breadcrumbItems });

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

    // サブカテゴリh2ブロック生成
    const subcats = (SUBJECT_SUBCATEGORIES[effectiveSubjectSlug] || {})[gradeSlug] || [];
    const subcatHtml = subcats.length > 0
        ? subcats.map(sc => {
            const matchWords = MATH_SUBCAT_MATCH[sc] || [sc];
            const scPosts = posts.filter(p => {
                const subjArr = Array.isArray(p.subjects) ? p.subjects : (p.subject ? [p.subject] : []);
                if (subjArr.some(s => matchWords.some(w => s.includes(w)))) return true;
                const t = (p.text || "") + (p.explanation || "") + (p.body || "");
                return matchWords.some(w => t.includes(w));
            });
            return `<section style="margin-bottom:20px;">
  <h2 style="font-size:1.05rem;font-weight:700;color:#c04800;border-left:4px solid #f97316;padding-left:10px;margin-bottom:10px;">${esc(sc)}</h2>
  <ul style="list-style:none;padding:0;margin:0;">
    ${scPosts.length>0
        ? scPosts.map(p=>`<li style="border-bottom:1px solid #f3f3f3;padding:10px 0;"><a href="${postUrl(p)}" style="color:#f97316;font-weight:600;font-size:.92rem;">${esc(p.text||"")}</a></li>`).join("")
        : `<li style="color:#bbb;font-size:.85rem;padding:8px 0;">まだ投稿はありません</li>`}
  </ul>
</section>`;
        }).join("")
        : "";

    const postListHtml = posts.length > 0
        ? posts.map(p => {
            const subj   = p.subject || p.subjects?.[0] || "";
            const date   = p.timestamp?.toDate?.()?.toISOString?.()?.slice(0,10) || "";
            const author = p.authorName || "匿名";
            return `<li itemscope itemtype="https://schema.org/Article" style="margin-bottom:12px;padding-bottom:12px;border-bottom:1px solid #f3f4f6;">
              <a href="${postUrl(p)}" itemprop="url" style="color:#f97316;font-weight:600;text-decoration:none;font-size:.95rem;">
                <span itemprop="headline">${esc(p.text || "")}</span>
              </a>
              ${subj ? `<span class="subj" itemprop="keywords">${esc(subj)}</span>` : ""}
              <div style="display:flex;align-items:center;gap:8px;margin-top:4px;flex-wrap:wrap;">
                <span itemprop="author" itemscope itemtype="https://schema.org/Person"
                  style="font-size:.73rem;color:#888;display:flex;align-items:center;gap:3px;">
                  <svg style="width:11px;height:11px;fill:#bbb;" viewBox="0 0 24 24"><path d="M12 12c2.7 0 4.8-2.1 4.8-4.8S14.7 2.4 12 2.4 7.2 4.5 7.2 7.2 9.3 12 12 12zm0 2.4c-3.2 0-9.6 1.6-9.6 4.8v2.4h19.2v-2.4c0-3.2-6.4-4.8-9.6-4.8z"/></svg>
                  <span itemprop="name">${esc(author)}</span>
                </span>
                ${date ? `<time itemprop="datePublished" datetime="${date}" style="font-size:.72rem;color:#bbb;">${date}</time>` : ""}
              </div>
            </li>`;
        }).join("")
        : "<li>投稿はまだありません</li>";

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

    // リード文取得
    const leadKey = `${gradeSlug||""}:${effectiveSubjectSlug||""}`;
    const leadKey2 = `${gradeSlug||""}:`;
    const leadKey3 = `:${effectiveSubjectSlug||""}`;
    let leadText = LEAD_TEXT[leadKey] || LEAD_TEXT[leadKey2] || LEAD_TEXT[leadKey3] || "";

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
    li a{color:#f97316;font-weight:600;text-decoration:none;font-size:.95rem}
    li a:hover{text-decoration:underline}
    .subj{font-size:.75rem;color:#aaa;margin-left:8px;background:#fff7ed;padding:2px 6px;border-radius:4px}
    .back{display:inline-block;margin-top:28px;padding:10px 20px;background:#f97316;color:#fff;border-radius:8px;text-decoration:none;font-size:.9rem}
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
    <nav style="font-size:.78rem;color:#aaa;margin-bottom:16px;line-height:2.2;" class="so-breadcrumb-nav">
      <a href="${SITE}" style="color:#f97316;">ホーム</a> &rsaquo;
      ${gradeInfo ? `<a href="${SITE}/${gradeSlug}/" style="color:#f97316;">${esc(gradeInfo.label)}</a> &rsaquo;` : ""}
      ${subjectLabel ? `<span>${esc(subjectLabel)}</span>` : ""}
    </nav>
    <h1>${esc(pageTitle.split("|")[0].trim())}</h1>
    <p class="desc">${esc(pageDesc)}</p>
    ${leadText ? `<div style="background:#fff7ed;border-left:4px solid #f97316;padding:16px 20px;border-radius:0 8px 8px 0;margin:16px 0 24px;font-size:.9rem;line-height:1.9;color:#444;">${esc(leadText)}</div>` : ""}
    ${subcatHtml ? subcatHtml + `<h2 style="font-size:1.05rem;font-weight:700;color:#c04800;border-left:4px solid #f97316;padding-left:10px;margin:24px 0 10px;">すべての投稿</h2>` : ""}
    <ul>${postListHtml}</ul>
    <a class="back" href="/post/">すべての投稿を見る →</a>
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
