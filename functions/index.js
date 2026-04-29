const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const { onCall, onRequest, HttpsError } = require("firebase-functions/v2/https");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");
const path = require("path");
const fs   = require("fs");
const { createCanvas } = require("canvas");

initializeApp();
const db = getFirestore();
const APP_ROOM_ID = "study-orange-default";

// ============================================================
// 既存：通知履歴の保存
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
        const snap = await colRef.orderBy('timestamp', 'desc').get();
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
// 既存：コメント通知
// ============================================================
exports.onNewComment = onDocumentCreated(
    "artifacts/{roomId}/public/data/{commentCollection}/{commentId}",
    async (event) => {
        const { roomId, commentCollection } = event.params;
        if (!commentCollection.startsWith("comments_")) return null;
        const postId = commentCollection.replace("comments_", "");
        const commentData = event.data?.data();
        if (!commentData) return null;
        const commenterName = commentData.authorName || "誰か";
        const commentText = (commentData.text || "").substring(0, 50);
        const commentAuthorId = commentData.authorId;
        try {
            const postSnap = await db.doc(`artifacts/${roomId}/public/data/problems/${postId}`).get();
            if (!postSnap.exists) return null;
            const postData = postSnap.data();
            const postAuthorId = postData.authorId;
            const postTitle = (postData.text || "").substring(0, 40);
            if (postAuthorId === commentAuthorId) return null;

            const title = `💬 ${commenterName}さんがコメントしました`;
            const body = `「${postTitle}」に: ${commentText}`;

            await saveNotifHistory(roomId, postAuthorId, title, body, postId, 'comment');

            const userSnap = await db.doc(`artifacts/${roomId}/public/data/users/${postAuthorId}`).get();
            if (!userSnap.exists) return null;
            const fcmToken = userSnap.data()?.fcmToken;
            if (!fcmToken) return null;
            await getMessaging().send({
                token: fcmToken,
                webpush: {
                    fcmOptions: { link: `https://skyseed-7ea9c.web.app/?post=${postId}` },
                    notification: {
                        title, body,
                        icon: "https://skyseed-7ea9c.web.app/icon.png",
                        badge: "https://skyseed-7ea9c.web.app/icon.png",
                    },
                },
            });
        } catch (err) {
            if (err.code === "messaging/registration-token-not-registered") {
                try { await db.doc(`artifacts/${roomId}/public/data/users/${postData?.authorId}`).update({ fcmToken: FieldValue.delete() }); } catch(e) {}
            }
            console.error("通知送信失敗:", err);
        }
        return null;
    }
);

// ============================================================
// 既存：いいね通知
// ============================================================
exports.onPostLiked = onDocumentCreated(
    "artifacts/{roomId}/public/data/like_notifications/{notifId}",
    async (event) => {
        const data = event.data?.data();
        if (!data) return null;
        const { postId, likerName, postAuthorId } = data;
        const roomId = event.params.roomId;
        try {
            const title = `❤️ ${likerName}さんがいいねしました`;
            const body = "投稿を確認してみましょう";

            await saveNotifHistory(roomId, postAuthorId, title, body, postId, 'like');

            const userSnap = await db.doc(`artifacts/${roomId}/public/data/users/${postAuthorId}`).get();
            const fcmToken = userSnap.data()?.fcmToken;
            if (!fcmToken) return null;
            await getMessaging().send({
                token: fcmToken,
                webpush: {
                    fcmOptions: { link: `https://skyseed-7ea9c.web.app/?post=${postId}` },
                    notification: { title, body, icon: "https://skyseed-7ea9c.web.app/icon.png" },
                },
            });
            await event.data.ref.delete();
        } catch (err) { console.error("いいね通知失敗:", err); }
        return null;
    }
);

// ============================================================
// 既存：FCMトークン登録
// ============================================================
exports.registerFcmToken = onCall(async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "ログインが必要です");
    const { token } = request.data;
    if (!token || typeof token !== "string") throw new HttpsError("invalid-argument", "トークンが無効です");
    await db.doc(`artifacts/${APP_ROOM_ID}/public/data/users/${request.auth.uid}`).set({ fcmToken: token }, { merge: true });
    return { success: true };
});

// ============================================================
// ★ 追加：Dynamic Rendering（Googlebot向けSSR）
// ============================================================
const SITE      = "https://skyseed-7ea9c.web.app";
const SITE_NAME = "StudyOrange（スタディオレンジ）";

// Googlebot等（本文テキストが必要なクローラー）
const CONTENT_BOT_UA = /googlebot|bingbot|slurp|duckduckbot|baiduspider|yandexbot/i;

function esc(s) {
    return String(s || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}
function extractText(html, maxLen = 150) {
    return (html || "")
        .replace(/<[^>]*>/g, "")
        .replace(/\{\{[^}]*\}\}/g, "")
        .replace(/\s+/g, " ")
        .trim()
        .substring(0, maxLen);
}

// ★ <head>の先頭にOGPタグを挿入（既存タグより先に置くことで優先される）
// OGP仕様：同じプロパティが複数ある場合は最初のものが使われる
function injectAtHead(html, ogp) {
    // ★ 既存のcanonicalとtitleを先に除去してから新しいものを注入
    let result = html
        .replace(/<link\s+rel="canonical"[^>]*>/gi, "")
        .replace(/<title>[^<]*<\/title>/gi, "");

    const tags = [
        `<base href="/">`,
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

    // <head>の直後に挿入
    return result.replace(/(<head[^>]*>)/i, `$1\n${tags}`);
}

exports.ssr = onRequest(
    { region: "asia-northeast1", cors: false },
    async (req, res) => {
        const ua        = req.headers["user-agent"] || "";
        const isGoogleBot = CONTENT_BOT_UA.test(ua);

        // ★ /share/{postId} 形式のURLに対応
        const shareMatch = (req.path || "").match(/^\/share\/([^/?]+)/);
        const postId    = req.query.post || (shareMatch ? shareMatch[1] : null);
        const wordParam = req.query.word;

        console.log(`[SSR] path=${req.path} query=${JSON.stringify(req.query)} postId=${postId} shareMatch=${JSON.stringify(shareMatch)}`);

        // ★ 静的ファイルはSSRをスキップ（サイトマップ・manifest等）
        const staticPaths = ["/sitemap.xml", "/robots.txt", "/manifest.json", "/ogp.png", "/icon.png"];
        if (staticPaths.includes(req.path) || req.path.match(/\.(xml|txt|json|png|jpg|ico|css|js|woff|woff2|webp|svg)$/i)) {
            return res.status(404).send("Not found via SSR - should be served as static");
        }

        // ★ template.html を読む（predeploy で public/index.html からコピーされる）
        const getBaseHtml = () => {
            const filePath = path.join(__dirname, "template.html");
            console.log(`[SSR] reading template from: ${filePath}`);
            try {
                const html = fs.readFileSync(filePath, "utf8");
                console.log(`[SSR] template.html loaded: ${html.length} bytes`);
                return html;
            } catch(e) {
                console.error(`[SSR] CRITICAL: template.html not found at ${filePath}. Run: cp public/index.html functions/template.html`);
                return null;
            }
        };

        const getDictHtml = () => {
            try { return fs.readFileSync(path.join(__dirname, "dictionary.html"), "utf8"); }
            catch(e) { return getBaseHtml(); }
        };

        // postもwordもない → そのままファイルを返す
        if (!postId && !wordParam) {
            const urlPath = req.path || "/";
            let html = null;
            if (urlPath.includes("dictionary")) html = getDictHtml();
            else html = getBaseHtml();
            if (!html) {
                console.error("[SSR] No template found, returning 500");
                return res.status(500).send("Template not found. Please run: cp public/index.html functions/template.html");
            }
            res.set("Content-Type", "text/html; charset=utf-8");
            res.set("Cache-Control", "no-cache, no-store");
            return res.status(200).send(html);
        }

        try {
            // ── 投稿ページ ──
            if (postId) {
                const baseHtml = getBaseHtml();
                if (!baseHtml) {
                    console.error("[SSR] template.html missing for post page");
                    return res.status(500).send("Template not found");
                }

                const snap = await db
                    .doc(`artifacts/${APP_ROOM_ID}/public/data/problems/${postId}`)
                    .get();

                if (!snap.exists || snap.data().isPrivate) {
                    res.set("Content-Type", "text/html; charset=utf-8");
                    return res.status(200).send(baseHtml);
                }

                const d          = snap.data();
                const titleRaw   = d.text || "";
                const grade      = { elementary:"小学生", junior:"中学生", high:"高校生" }[d.category] || "";
                const fullTitle  = esc(grade ? `【${grade}】${titleRaw} - ${SITE_NAME}` : `${titleRaw} - ${SITE_NAME}`);
                const desc       = esc(extractText(d.explanation || d.body || ""));
                const url        = `${SITE}/?post=${postId}`;
                const ogImageUrl = `${SITE}/api/ogimage?post=${postId}`;
                const pubDate    = d.timestamp ? d.timestamp.toDate().toISOString() : new Date().toISOString();

                const jsonLd = JSON.stringify({
                    "@context": "https://schema.org",
                    "@type": "Article",
                    "headline": titleRaw,
                    "description": extractText(d.explanation || d.body || ""),
                    "url": url,
                    "datePublished": pubDate,
                    "author": { "@type": "Person", "name": d.authorName || "匿名ユーザー" },
                    "publisher": { "@type": "Organization", "name": "StudyOrange（スタディオレンジ）", "alternateName": ["StudyOrange", "スタディオレンジ", "スタディーオレンジ", "study orange", "studyorange", "オレンジスタディー"], "url": SITE },
                    "image": ogImageUrl,
                    "keywords": (d.tags || []).join(", "),
                    "inLanguage": "ja"
                });

                const ogp = {
                    title:  fullTitle,
                    desc:   desc,
                    url:    url,
                    image:  ogImageUrl,
                    jsonLd: jsonLd,
                };

                let injected = injectAtHead(baseHtml, ogp);

                // ★ タイムラインを隠すCSS（真っ白な画面）+ postId埋め込み
                const ssrScript = `<script>window.__INITIAL_POST_ID__ = ${JSON.stringify(postId)};</script>
<style id="ssr-skeleton-style">
  #timeline-wrapper,
  #home-content,
  [data-timeline],
  .so-timeline-wrap { display: none !important; }
</style>`;

                injected = injected.replace(/<\/head>/i, `${ssrScript}\n</head>`);

                // Googlebotには本文テキストも追加（SEO用）
                if (isGoogleBot) {
                    const bodyText = esc(extractText(d.explanation||d.body||"", 500));
                    injected = injected.replace(/<body([^>]*)>/i,
                        `<body$1><div id="ssr-seo" style="display:none"><h1>${esc(titleRaw)}</h1><p>${bodyText}</p></div>`);
                }

                res.set("Content-Type", "text/html; charset=utf-8");
                res.set("Cache-Control", "no-cache, no-store");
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
                    return res.status(200).send(baseHtml);
                }

                const d          = dictSnap.docs[0].data();
                const isEn       = d.articleType === "english";
                const dispTitle  = isEn ? `${esc(d.title)}とは` : esc(d.title);
                const fullTitle  = `${dispTitle} - Studytips 学習百科事典`;
                const desc       = esc(extractText(d.content || ""));
                const url        = `${SITE}/dictionary.html?word=${encodeURIComponent(d.title)}`;
                const ogImageUrl = `${SITE}/api/ogimage?word=${encodeURIComponent(d.title)}`;

                const injected = injectAtHead(baseHtml, {
                    title: fullTitle,
                    desc:  desc,
                    url:   url,
                    image: ogImageUrl,
                });

                res.set("Content-Type", "text/html; charset=utf-8");
                res.set("Cache-Control", "no-cache, no-store");
                return res.status(200).send(injected);
            }

        } catch(e) {
            console.error("SSR Error:", e.message, e.stack);
            const fallback = getBaseHtml();
            return res.status(200).send(fallback || "Error");
        }
    }
);

// ============================================================
// ★ デバッグ用エンドポイント (/api/debug)
// ブラウザで https://skyseed-7ea9c.web.app/api/debug にアクセスして確認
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

        // shareMatch テスト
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
// ★ 追加：動的OGP画像生成 (/api/ogimage?post=ID or ?word=TITLE)
// ============================================================
// functions フォルダで: npm install canvas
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

            // Canvas で画像生成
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
                titleStartY = 200;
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