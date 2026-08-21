const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const { onCall, onRequest, HttpsError } = require("firebase-functions/v2/https");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const fs = require("fs");
const path = require("path");
const { getMessaging } = require("firebase-admin/messaging");
const { createCanvas } = require("canvas");

initializeApp();
const { handleNewRoutes, buildPostUrl, SUBJECT_SLUG, ssrRoutesHandler } = require('./ssr-routes');
exports.ssrRoutes = onRequest({ region: "asia-northeast1", cors: false }, ssrRoutesHandler);
const db = getFirestore();
const APP_ROOM_ID = "study-orange-default";

// ============================================================
// 通知履歴の保存
// ============================================================
async function saveNotifHistory(roomId, userId, title, body, postId, type) {
    try {
        const colRef = db.collection(`artifacts/${roomId}/public/data/notification_history/${userId}/items`);
        await colRef.add({
            title,
            body,
            postId: postId || null,
            type,
            isRead: false,
            timestamp: FieldValue.serverTimestamp(),
        });
        const snap = await colRef.orderBy("timestamp", "desc").get();
        if (snap.size > 5) {
            const toDelete = snap.docs.slice(5);
            const batch = db.batch();
            toDelete.forEach(d => batch.delete(d.ref));
            await batch.commit();
        }
    } catch(e) {
        console.error("通知履歴保存失敗:", e);
    }
}

// ============================================================
// コメント通知
// ============================================================
exports.onNewComment = onDocumentCreated(
    "artifacts/{roomId}/public/data/{commentCollection}/{commentId}",
    async (event) => {
        const { roomId, commentCollection } = event.params;
        if (!commentCollection.startsWith("comments_")) return null;
        const postId = commentCollection.replace("comments_", "");
        const commentData = event.data?.data();
        if (!commentData) return null;
        const commenterName  = commentData.authorName || "誰か";
        const commentText    = (commentData.text || "").substring(0, 50);
        const commentAuthorId = commentData.authorId;
        try {
            const postSnap = await db.doc(`artifacts/${roomId}/public/data/problems/${postId}`).get();
            if (!postSnap.exists) return null;
            const postData   = postSnap.data();
            const postAuthorId = postData.authorId;
            const postTitle  = (postData.text || "").substring(0, 40);
            if (postAuthorId === commentAuthorId) return null;

            const title = `💬 ${commenterName}さんがコメントしました`;
            const body  = `「${postTitle}」に: ${commentText}`;

            await saveNotifHistory(roomId, postAuthorId, title, body, postId, "comment");

            const userSnap = await db.doc(`artifacts/${roomId}/public/data/users/${postAuthorId}`).get();
            if (!userSnap.exists) return null;
            const fcmToken = userSnap.data()?.fcmToken;
            if (!fcmToken) return null;
            await getMessaging().send({
                token: fcmToken,
                webpush: {
                    fcmOptions: { link: `https://skyseed-7ea9c.web.app${buildPostUrl(postData)}` },
                    notification: {
                        title, body,
                        icon:  "https://skyseed-7ea9c.web.app/icon.png",
                        badge: "https://skyseed-7ea9c.web.app/icon.png",
                    },
                },
            });
        } catch (err) {
            if (err.code === "messaging/registration-token-not-registered") {
                try {
                    await db.doc(`artifacts/${roomId}/public/data/users/${postData?.authorId}`)
                            .update({ fcmToken: FieldValue.delete() });
                } catch(e) {}
            }
            console.error("通知送信失敗:", err);
        }
        return null;
    }
);

// ============================================================
// いいね通知
// ============================================================
exports.onPostLiked = onDocumentCreated(
    "artifacts/{roomId}/public/data/like_notifications/{notifId}",
    async (event) => {
        const data = event.data?.data();
        if (!data) return null;
        const { postId, likerName, postAuthorId } = data;
        const roomId = event.params.roomId;
        try {
            const postSnap = await db.doc(`artifacts/${roomId}/public/data/problems/${postId}`).get();
            if (!postSnap.exists) return null;
            const postData = postSnap.data();
            const title = `❤️ ${likerName}さんがいいねしました`;
            const body  = "投稿を確認してみましょう";

            await saveNotifHistory(roomId, postAuthorId, title, body, postId, "like");

            const userSnap = await db.doc(`artifacts/${roomId}/public/data/users/${postAuthorId}`).get();
            const fcmToken = userSnap.data()?.fcmToken;
            if (!fcmToken) return null;
            await getMessaging().send({
                token: fcmToken,
                webpush: {
                    fcmOptions: { link: `https://skyseed-7ea9c.web.app${buildPostUrl(postData)}` },
                    notification: { title, body, icon: "https://skyseed-7ea9c.web.app/icon.png" },
                },
            });
            await event.data.ref.delete();
        } catch (err) { console.error("いいね通知失敗:", err); }
        return null;
    }
);

// ============================================================
// FCMトークン登録
// ============================================================
exports.registerFcmToken = onCall(async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "ログインが必要です");
    const { token } = request.data;
    if (!token || typeof token !== "string") throw new HttpsError("invalid-argument", "トークンが無効です");
    await db.doc(`artifacts/${APP_ROOM_ID}/public/data/users/${request.auth.uid}`)
            .set({ fcmToken: token }, { merge: true });
    return { success: true };
});

// ============================================================
// SSR ユーティリティ
// ============================================================
const SITE      = "https://skyseed-7ea9c.web.app";
const SITE_NAME = "StudyOrange（スタディオレンジ）";

// HTMLエスケープ (ssr-routes.js と重複しているが、ssr-routes.js は独立した関数として扱われているため、ここでは残す)
function esc(s) {
    return String(s || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

// HTMLタグを除去してプレーンテキストを抽出 (ssr-routes.js と重複しているが、ssr-routes.js は独立した関数として扱われているため、ここでは残す)
function extractText(html, maxLen = 150) {
    const text = (html || "")
        .replace(/<[^>]*>/g, "")
        .replace(/\{\{[^}]*\}\}/g, "")
        .replace(/\s+/g, " ")
        .trim();
    return text.length <= maxLen ? text : text.substring(0, maxLen - 3) + "...";
}

/**
 * <head> の直後に OGP・構造化データを注入する。
 * 既存の重複タグを先に除去することで二重出力を防ぐ。
 */
function injectAtHead(html, ogp) {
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
        ogp.jsonLd ? `<script type="application/ld+json">${ogp.jsonLd}</script>` : "",
    ].filter(Boolean).join("\n");

    return result.replace(/(<head[^>]*>)/i, `$1\n${tags}`);
}

// ============================================================
// ★ Dynamic Rendering（SSR）
// ============================================================
exports.ssr = onRequest(
    { region: "asia-northeast1", cors: false },
    async (req, res) => {

        // パスをデコードして正規化
        const fullPath = decodeURIComponent(req.path || "");

        // /share/{postId} または /post/{postId} 形式のURLに対応 (先頭の / 有無に関わらずマッチさせる)
        const shareMatch = fullPath.match(/^\/(?:share|post)\/([^/?]+)/);
        const cleanMatch = fullPath.match(/^\/other\/[^/]+\/.*-([A-Za-z0-9]{15,24})\/?$/);
        const postId     = req.query.post
            || (shareMatch ? shareMatch[1] : null)
            || (cleanMatch ? cleanMatch[1] : null);
        const wordParam  = req.query.word;

        console.log(`[SSR] path=${req.path} postId=${postId} word=${wordParam}`);

        // 静的ファイルへのリクエストはスキップ
        const staticExt = /\.(xml|txt|json|png|jpg|ico|css|js|woff|woff2|webp|svg|mp4)$/i;
        if (staticExt.test(req.path)) {
            return res.status(404).send("Not found via SSR");
        }

        const getBaseHtml = () => {
            const filePath = path.join(__dirname, "template.html");
            try {
                return fs.readFileSync(filePath, "utf8");
            } catch(e) {
                console.error(`[SSR] template.html not found at ${filePath}`);
                return null;
            }
        };

        const getDictHtml = () => {
            try { return fs.readFileSync(path.join(__dirname, "dictionary.html"), "utf8"); }
            catch(e) { return getBaseHtml(); }
        };

        // ── ホームページ ──
        // ── ホームページ / 一覧ページ ──
if (!postId && !wordParam) {
    const html = req.path.includes("dictionary") ? getDictHtml() : getBaseHtml();
    if (!html) return res.status(500).send("Template not found");

    // ★ /post への一覧SSR
    if (req.path === "/post" || req.path === "/post.html") {
        try {
            const postsSnap = await db
                .collection(`artifacts/${APP_ROOM_ID}/public/data/problems`)
                .orderBy("timestamp", "desc")
                .limit(200)
                .get();

            const posts = postsSnap.docs
                .filter(doc => !doc.data().isPrivate)
                .slice(0, 20);

            const postsHTML = posts.map(doc => {
                const d = doc.data();
                const title   = esc(d.text || "無題");
                const excerpt = esc(extractText(d.explanation || d.body || "", 120));
                const grade   = { elementary:"小学生", junior:"中学生", high:"高校生" }[d.category] || "";
                const postUrl = `${SITE}${buildPostUrl({ id: doc.id, ...d })}`;
                const author  = esc(d.authorName || "匿名");
                const dateStr = d.timestamp?.toDate?.()?.toLocaleDateString("ja-JP") ?? "";
                const tags    = (d.tags || []).slice(0, 3)
                    .map(t => `<span style="background:#FED7AA;color:#C2410C;padding:2px 8px;border-radius:4px;font-size:.8rem;margin-right:4px;">#${esc(t)}</span>`)
                    .join("");

                return `
                <article style="border-bottom:1px solid #FED7AA;padding:16px 0;">
                    ${grade ? `<span style="background:#F97316;color:#fff;font-size:.75rem;padding:2px 8px;border-radius:4px;margin-bottom:6px;display:inline-block;">${grade}</span>` : ""}
                    <h2 style="margin:6px 0 8px;font-size:1.05rem;">
                        <a href="${postUrl}" style="color:#1F2937;text-decoration:none;">${title}</a>
                    </h2>
                    <p style="color:#6B7280;font-size:.9rem;line-height:1.6;margin:0 0 8px;">${excerpt}</p>
                    <div style="font-size:.8rem;color:#9CA3AF;">${tags}${author}・${dateStr}</div>
                </article>`;
            }).join("\n");

            const listingJsonLd = JSON.stringify({
                "@context": "https://schema.org",
                "@type": "CollectionPage",
                "name": `投稿一覧 - ${SITE_NAME}`,
                "url": `${SITE}/post`,
                "description": "小中高生による最新の勉強投稿一覧",
            });

            let injected = html
                .replace(/<title>[^<]*<\/title>/gi, "")
                .replace(/<\/head>/i,
                    `<title>投稿一覧 - ${SITE_NAME}</title>
<meta name="description" content="小中高生による最新の勉強投稿一覧。解説・問題・質問を投稿して学び合うコミュニティ。">
<link rel="canonical" href="${SITE}/post">
<script type="application/ld+json">${listingJsonLd}</script>
<script>
  document.addEventListener("DOMContentLoaded", function() {
    var el = document.getElementById("ssr-seo");
    if (el) el.style.display = "none";
  });
</script>
</head>`
                );

            injected = injected.replace(
                /<body([^>]*)>/i,
                `<body$1><div id="ssr-seo" style="font-family:sans-serif;padding:16px 20px;max-width:800px;margin:0 auto;color:#333;">
  <h1 style="color:#F97316;font-size:1.3rem;margin-bottom:16px;">最新の投稿一覧</h1>
  ${postsHTML}
</div>`
            );

            res.set("Content-Type", "text/html; charset=utf-8");
            res.set("Cache-Control", "public, max-age=300, s-maxage=300");
            return res.status(200).send(injected);

        } catch(e) {
            console.error("[SSR listing] Error:", e.message);
            res.set("Content-Type", "text/html; charset=utf-8");
            return res.status(200).send(html);
        }
    }

    // ── 既存のホームページ処理（以下はそのまま）──
    if (!req.path.includes("dictionary")) {
        const homeJsonLd = JSON.stringify({
            "@context": "https://schema.org",
            "@type": "WebSite",
            "name": SITE_NAME,
            "alternateName": ["StudyOrange","スタディオレンジ","スタディーオレンジ"],
            "url": SITE,
            "description": "塾いらない・勉強分からないを解決する無料の学習投稿サイト。小中高生が解説・問題・質問を投稿して学び合う広告なしのコミュニティ。",
            "potentialAction": {
                "@type": "SearchAction",
                "target": `${SITE}/?q={search_term_string}`,
                "query-input": "required name=search_term_string"
            }
        });
        let injected = html
            .replace(/<title>[^<]*<\/title>/gi, "")
            .replace(/<\/head>/i,
                `<title>${SITE_NAME}</title>\n<meta name="description" content="塾いらない・勉強分からないを解決する無料の学習投稿サイト。小中高生が解説・問題・質問を投稿して学び合う広告なしのコミュニティ。">\n<link rel="canonical" href="${SITE}/">\n  <script type="application/ld+json">${homeJsonLd}</script>\n</head>`);
        res.set("Content-Type", "text/html; charset=utf-8");
        res.set("Cache-Control", "public, max-age=300");
        return res.status(200).send(injected);
    }

    res.set("Content-Type", "text/html; charset=utf-8");
    res.set("Cache-Control", "public, max-age=300");
    return res.status(200).send(html);
}

        try {
            // ── 投稿ページ ──
            if (postId) {
                const baseHtml = getBaseHtml();
                if (!baseHtml) return res.status(500).send("Template not found");

                const snap = await db
                    .doc(`artifacts/${APP_ROOM_ID}/public/data/problems/${postId}`)
                    .get();

                // 存在しない・非公開の投稿は、検索結果に残さない正しい404を返す
                if (!snap.exists || snap.data().isPrivate) {
                    res.set("Content-Type", "text/html; charset=utf-8");
                    res.set("Cache-Control", "no-cache");
                    const notFoundHtml = baseHtml
                        .replace(/<title>[^<]*<\/title>/gi, "")
                        .replace(/<link\s+[^>]*rel=["']canonical["'][^>]*>/gi, "")
                        .replace(/<meta\s+[^>]*name=["']robots["'][^>]*>/gi, "")
                        .replace(/<\/head>/i,
                            `<title>投稿が見つかりません - ${SITE_NAME}</title>\n<meta name="robots" content="noindex, follow">\n</head>`);
                    return res.status(404).send(notFoundHtml);
                }

                const d = snap.data();

                // ── ▼ FIX 1: postUrl を先に定義し jsonLd・ogp で共通使用 ──
                // 投稿データにはFirestoreのドキュメントIDが含まれないため明示的に渡す
                const postUrl    = `${SITE}${buildPostUrl({ id: postId, ...d })}`;
                const ogImageUrl = `${SITE}/api/ogimage?post=${postId}`;
                const pubDate    = d.timestamp
                    ? d.timestamp.toDate().toISOString()
                    : new Date().toISOString();

                const titleRaw  = d.text || "";
                const grade     = { elementary:"小学生", junior:"中学生", high:"高校生" }[d.category] || "";
                const fullTitle = esc(grade ? `【${grade}】${titleRaw} - ${SITE_NAME}` : `${titleRaw} - ${SITE_NAME}`);
                const desc      = esc(extractText(d.explanation || d.body || ""));

                // ▼ FIX 1: url 変数が未定義だったバグを修正
                const jsonLd = JSON.stringify({
                    "@context": "https://schema.org",
                    "@type": "Article",
                    "headline": titleRaw,
                    "description": extractText(d.explanation || d.body || ""),
                    "url": postUrl, // ← 修正: url → postUrl
                    "datePublished": pubDate,
                    "author": {
                        "@type": "Person",
                        "name": d.authorName || "匿名ユーザー"
                    },
                    "publisher": {
                        "@type": "Organization",
                        "name": SITE_NAME,
                        "url": SITE
                    },
                    "image": ogImageUrl,
                    "keywords": (d.tags || []).join(", "),
                    "inLanguage": "ja"
                });

                const ogp = {
                    title:  fullTitle,
                    desc:   desc,
                    url:    postUrl, // ← サイトマップと同じ形式に統一
                    image:  ogImageUrl,
                    jsonLd: jsonLd,
                };

                let injected = injectAtHead(baseHtml, ogp);

                // ▼ FIX 2: <base href="/"> を削除
                //   相対パスのアセット（CSS/JS/画像）が壊れる可能性があるため除去
                const ssrScript = `
<script>
  window.__INITIAL_POST_ID__    = ${JSON.stringify(postId)};
  // #ssr-seo はアプリ初期化後に非表示にする
  document.addEventListener("DOMContentLoaded", function() {
    var el = document.getElementById("ssr-seo");
    if (el) el.style.display = "none";
  });
</script>`;

                injected = injected.replace(/<\/head>/i, `${ssrScript}\n</head>`);

                // 全ユーザー・全クローラーに本文を初期表示（クローキング対策：条件分岐なし）
                const bodyText = esc(extractText(d.explanation || d.body || "", 500));
                injected = injected.replace(/<body([^>]*)>/i,
                    `<body$1><div id="ssr-seo" style="font-family:sans-serif;padding:16px 20px;max-width:800px;margin:0 auto;color:#333;">` +
                    `<h1 style="font-size:1.1rem;margin-bottom:8px;">${esc(titleRaw)}</h1>` +
                    `<p style="color:#666;line-height:1.7;font-size:.95rem;">${bodyText}</p></div>`
                );

                // ▼ FIX 3: 投稿ページは短時間キャッシュ（毎リクエストでFunctionを起動しない）
                res.set("Content-Type", "text/html; charset=utf-8");
                res.set("Cache-Control", "public, max-age=600, s-maxage=600"); // 10分キャッシュ
                return res.status(200).send(injected);
            }

            // ── 辞書ページ ──
            if (wordParam) {
                const baseHtml = getDictHtml();
                if (!baseHtml) return res.status(500).send("Template not found");

                const dictSnap = await db
                    .collection(`artifacts/${APP_ROOM_ID}/public/data/dictionary`)
                    .where("title", "==", wordParam)
                    .limit(1)
                    .get();

                if (dictSnap.empty) {
                    res.set("Content-Type", "text/html; charset=utf-8");
                    res.set("Cache-Control", "no-cache");
                    return res.status(200).send(baseHtml);
                }

                const d          = dictSnap.docs[0].data();
                const isEn       = d.articleType === "english";
                const dispTitle  = isEn ? `${esc(d.title)}とは` : esc(d.title);
                const fullTitle  = `${dispTitle} - Studytips 学習百科事典`;
                const dictUrl    = `${SITE}/dictionary.html?word=${encodeURIComponent(d.title)}`;
                const ogImageUrl = `${SITE}/api/ogimage?word=${encodeURIComponent(d.title)}`;

                const injected = injectAtHead(baseHtml, {
                    title: fullTitle,
                    desc:  esc(extractText(d.content || "")),
                    url:   dictUrl,
                    image: ogImageUrl,
                });

                res.set("Content-Type", "text/html; charset=utf-8");
                res.set("Cache-Control", "public, max-age=600, s-maxage=600");
                return res.status(200).send(injected);
            }

        } catch(e) {
            console.error("[SSR] Error:", e.message, e.stack);
            const fallback = getBaseHtml();
            res.set("Cache-Control", "no-cache");
            return res.status(200).send(fallback || "Internal Error");
        }
    }
);

// ============================================================
// サイトマップXML生成（共通）
// ============================================================
async function buildSitemapXml() {
    const today = new Date().toISOString().slice(0, 10);
    const [postsSnap, dictSnap] = await Promise.all([
        db.collection(`artifacts/${APP_ROOM_ID}/public/data/problems`)
          .orderBy("timestamp", "desc").limit(1000).get(),
        db.collection(`artifacts/${APP_ROOM_ID}/public/data/dictionary`)
          .limit(500).get(),
    ]);
    const e = (loc, lastmod, changefreq, priority) =>
        `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>${changefreq}</changefreq>\n    <priority>${priority}</priority>\n  </url>\n`;
    let xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n`;
    xml += e(`${SITE}/`,               "2026-05-17", "daily",   "1.0");
    xml += e(`${SITE}/dictionary.html`, "2026-05-17", "daily",   "0.9");
    xml += e(`${SITE}/help.html`,       "2026-04-01", "monthly", "0.5");
    postsSnap.docs.forEach(doc => {
        const d = doc.data();
        if (!doc.id || d.isPrivate) return;
        const lastmod = d.timestamp?.toDate?.()?.toISOString?.()?.slice(0,10) ?? today;
        xml += e(encodeURI(`${SITE}${buildPostUrl({id:doc.id,...d})}`), lastmod, "weekly", "0.7");
    });
    dictSnap.docs.forEach(doc => {
        const d = doc.data();
        if (!doc.id || !d.title) return;
        const lastmod = d.updatedAt?.toDate?.()?.toISOString?.()?.slice(0,10) ?? today;
        xml += e(`${SITE}/dictionary.html?word=${encodeURIComponent(d.title)}`, lastmod, "weekly", "0.8");
    });
    try {
        const listPath = path.join(__dirname, "articles-list.json");
        const articles = JSON.parse(fs.readFileSync(listPath, "utf8"));
        articles.forEach(a => {
            xml += e(`${SITE}/articles/${a.slug}.html`, a.lastmod || today, "monthly", "0.6");
        });
    } catch (err) {
        console.error("articles-list.json read failed:", err.message);
    }
    xml += `</urlset>`;
    return xml;
}

exports.sitemap = onRequest(
    { region: "asia-northeast1", cors: false },
    async (req, res) => {
        try {
            // まずキャッシュを読む（超高速）
            const cacheSnap = await db
                .doc(`artifacts/${APP_ROOM_ID}/public/data/system_cache/sitemap`)
                .get();

            const xml = cacheSnap.exists
                ? cacheSnap.data().xml
                : await buildSitemapXml(); // キャッシュ未生成時のフォールバック

            res.set("Content-Type", "application/xml; charset=utf-8");
            res.set("Cache-Control", "public, max-age=3600");
            return res.status(200).send(xml);
        } catch(e) {
            console.error("Sitemap Error:", e.message);
            return res.status(500).send("Sitemap generation failed");
        }
    }
);

exports.generateSitemapCache = onSchedule(
    { schedule: "every 24 hours", region: "asia-northeast1" },
    async () => {
        try {
            const xml = await buildSitemapXml();
            await db.doc(`artifacts/${APP_ROOM_ID}/public/data/system_cache/sitemap`)
                    .set({ xml, generatedAt: FieldValue.serverTimestamp() });
            console.log("Sitemap cache updated. Length:", xml.length);
        } catch(e) {
            console.error("Sitemap cache generation failed:", e.message);
        }
    }
);

// ============================================================
// デバッグ用エンドポイント (/api/debug)
// ============================================================
exports.debug = onRequest(
    { region: "asia-northeast1", cors: true },
    async (req, res) => {
        const templatePath = path.join(__dirname, "template.html");
        let templateExists = false;
        let templateSize   = 0;
        let ogImageMatch   = "";
        let replacementResult = "";

        try {
            const html = fs.readFileSync(templatePath, "utf8");
            templateExists = true;
            templateSize   = html.length;
            const m = html.match(/<meta\s+property="og:image"[^>]*>/i);
            ogImageMatch = m ? m[0] : "NOT FOUND";
            const replaced = html.replace(/<meta\s+property="og:image"(?!\s*:)[^>]*>/i,
                '<meta property="og:image" content="TEST_IMAGE_URL">');
            const m2 = replaced.match(/<meta\s+property="og:image"[^>]*>/i);
            replacementResult = m2 ? m2[0] : "REPLACEMENT FAILED";
        } catch(e) {
            replacementResult = "ERROR: " + e.message;
        }

        const testPath = "/share/ZbVSP9qfY4Z86FgD8mx6";
        const shareMatchTest = testPath.match(/^\/share\/([^/?]+)/);

        res.json({
            templatePath,
            templateExists,
            templateSize,
            ogImageTagFound:    ogImageMatch,
            replacementResult,
            shareMatchTest:     shareMatchTest ? shareMatchTest[1] : "NOT MATCHED",
            actualPath:         req.path,
            actualQuery:        req.query,
            actualUrl:          req.url,
            dirname:            __dirname,
            nodeVersion:        process.version,
        });
    }
);

// ============================================================
// 動的OGP画像生成 (/api/ogimage?post=ID or ?word=TITLE)
// ============================================================
exports.ogimage = onRequest(
    { region: "asia-northeast1", cors: true },
    async (req, res) => {
        const postId    = req.query.post;
        const wordParam = req.query.word;

        let titleText = SITE_NAME;
        let subText   = "小中高生のための学習コミュニティ";
        let tagText   = "";
        let gradeText = "";

        try {
            if (postId) {
                const snap = await db
                    .doc(`artifacts/${APP_ROOM_ID}/public/data/problems/${postId}`)
                    .get();
                if (snap.exists) {
                    const d = snap.data();
                    titleText = d.text || SITE_NAME;
                    subText   = extractText(d.explanation || d.body || "", 60);
                    tagText   = (d.tags || []).slice(0, 4).map(t => "#" + t).join(" ");
                    gradeText = { elementary:"小学生", junior:"中学生", high:"高校生" }[d.category] || "";
                }
            } else if (wordParam) {
                titleText = wordParam + "とは";
                subText   = "Studytips 学習百科事典";
            }

            const canvas = createCanvas(1200, 630);
            const ctx    = canvas.getContext("2d");

            // 背景
            ctx.fillStyle = "#FFF7ED";
            ctx.fillRect(0, 0, 1200, 630);

            // 左のオレンジバー
            ctx.fillStyle = "#F97316";
            ctx.fillRect(0, 0, 14, 630);

            // サイト名（右下）
            ctx.fillStyle = "#F97316";
            ctx.font      = "bold 26px sans-serif";
            ctx.textAlign = "right";
            ctx.fillText(SITE_NAME, 1140, 612);
            ctx.textAlign = "left";

            // 区切り線
            ctx.strokeStyle = "#FED7AA";
            ctx.lineWidth   = 2;
            ctx.beginPath();
            ctx.moveTo(80, 570);
            ctx.lineTo(1120, 570);
            ctx.stroke();

            // 学年バッジ
            let titleStartY = 200;
            if (gradeText) {
                ctx.fillStyle = "#F97316";
                ctx.fillRect(80, 60, gradeText.length * 24 + 24, 48);
                ctx.fillStyle = "#ffffff";
                ctx.font      = "bold 26px sans-serif";
                ctx.fillText(gradeText, 92, 95);
                titleStartY   = 200;
            }

            // タイトル（20文字で折り返し）
            ctx.fillStyle = "#1F2937";
            ctx.font      = "bold 56px sans-serif";
            const fullTitle = gradeText ? `【${gradeText}】${titleText}` : titleText;
            const lines = [];
            let cur = "";
            for (const ch of fullTitle) {
                cur += ch;
                if (cur.length >= 20) { lines.push(cur); cur = ""; }
            }
            if (cur) lines.push(cur);
            lines.slice(0, 4).forEach((line, i) => {
                ctx.fillText(line, 80, titleStartY + i * 76);
            });

            const subY = titleStartY + Math.min(lines.length, 4) * 76 + 20;

            // サブテキスト
            if (subText) {
                ctx.fillStyle = "#6B7280";
                ctx.font      = "30px sans-serif";
                ctx.fillText(subText.substring(0, 45), 80, subY);
            }

            // タグ
            if (tagText) {
                ctx.fillStyle = "#F97316";
                ctx.font      = "bold 26px sans-serif";
                ctx.fillText(tagText.substring(0, 50), 80, 545);
            }

            const buffer = canvas.toBuffer("image/png");
            res.set("Content-Type", "image/png");
            res.set("Cache-Control", "public, max-age=86400");
            return res.status(200).send(buffer);

        } catch(e) {
            console.error("OGP Image Error:", e.message, e.stack);
            return res.redirect(`${SITE}/ogp.png`);
        }
    }
);
