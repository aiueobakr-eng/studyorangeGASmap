const fs   = require("fs");
const path = require("path");

const filePath = path.join(process.cwd(), "functions", "ssr-routes.js");
if (!fs.existsSync(filePath)) {
    console.error("❌ 見つかりません: " + filePath);
    process.exit(1);
}

let code = fs.readFileSync(filePath, "utf8");
const original = code;
let ok = 0;

function replace(label, from, to) {
    if (!code.includes(from)) {
        console.warn("⚠️  スキップ（対象なし）: " + label);
        return;
    }
    code = code.replace(from, to);
    console.log("✅ " + label);
    ok++;
}

// ══════════════════════════════════════════════════════════
// 修正①: 一覧ページの投稿リストに著者名・日付・schema.orgを追加
// ══════════════════════════════════════════════════════════
replace(
    "一覧ページの投稿リストに著者名を追加",
    `    const postListHtml = posts.length > 0
        ? posts.map(p => {
            const subj = p.subject || p.subjects?.[0] || "";
            const date = p.timestamp?.toDate?.()?.toISOString?.()?.slice(0,10) || "";
            return \`<li><a href="\${postUrl(p)}">\${esc(p.text || "")}</a>\${subj ? \`<span class="subj">\${esc(subj)}</span>\` : ""}\${date ? \`<span class="date">\${date}</span>\` : ""}</li>\`;
        }).join("")
        : "<li>投稿はまだありません</li>";`,
    `    const postListHtml = posts.length > 0
        ? posts.map(p => {
            const subj   = p.subject || p.subjects?.[0] || "";
            const date   = p.timestamp?.toDate?.()?.toISOString?.()?.slice(0,10) || "";
            const author = p.authorName || "匿名";
            return \`<li itemscope itemtype="https://schema.org/Article" style="margin-bottom:12px;padding-bottom:12px;border-bottom:1px solid #f3f4f6;">
              <a href="\${postUrl(p)}" itemprop="url" style="color:#f97316;font-weight:600;text-decoration:none;font-size:.95rem;">
                <span itemprop="headline">\${esc(p.text || "")}</span>
              </a>
              \${subj ? \`<span class="subj" itemprop="keywords">\${esc(subj)}</span>\` : ""}
              <div style="display:flex;align-items:center;gap:8px;margin-top:4px;flex-wrap:wrap;">
                <span itemprop="author" itemscope itemtype="https://schema.org/Person"
                  style="font-size:.73rem;color:#888;display:flex;align-items:center;gap:3px;">
                  <svg style="width:11px;height:11px;fill:#bbb;" viewBox="0 0 24 24"><path d="M12 12c2.7 0 4.8-2.1 4.8-4.8S14.7 2.4 12 2.4 7.2 4.5 7.2 7.2 9.3 12 12 12zm0 2.4c-3.2 0-9.6 1.6-9.6 4.8v2.4h19.2v-2.4c0-3.2-6.4-4.8-9.6-4.8z"/></svg>
                  <span itemprop="name">\${esc(author)}</span>
                </span>
                \${date ? \`<time itemprop="datePublished" datetime="\${date}" style="font-size:.72rem;color:#bbb;">\${date}</time>\` : ""}
              </div>
            </li>\`;
        }).join("")
        : "<li>投稿はまだありません</li>";`
);

// ══════════════════════════════════════════════════════════
// 修正②: handleNewRoutes の個別投稿ページに
//         クローラー＆ユーザー向けおすすめ投稿40件を追加
// ══════════════════════════════════════════════════════════
// 個別投稿のSSRで、Firestoreから推薦投稿を取得してHTMLに埋め込む
// 既存の投稿fetch後に推薦投稿取得を挿入

replace(
    "個別投稿SSRに推薦投稿取得を追加",
    `        const d          = snap.data();`,
    `        const d          = snap.data();

        // ── おすすめ投稿40件を取得（同カテゴリ優先、人気順）──
        let recommendedPosts = [];
        try {
            // 同カテゴリの人気投稿を優先取得
            const recSnap = await db
                .collection(\`artifacts/\${APP_ROOM_ID}/public/data/problems\`)
                .where("category", "==", d.category || "high")
                .where("isPrivate", "==", false)
                .orderBy("likes", "desc")
                .limit(50)
                .get();
            recommendedPosts = recSnap.docs
                .map(rd => ({ id: rd.id, ...rd.data() }))
                .filter(p => p.id !== postId && !p.isPrivate);
            // 上位20件 + ランダム20件を混ぜる
            const top20  = recommendedPosts.slice(0, 20);
            const rest   = recommendedPosts.slice(20).sort(() => Math.random() - 0.5).slice(0, 20);
            recommendedPosts = [...top20, ...rest].slice(0, 40);
        } catch(recErr) {
            // likesインデックスがない場合は日時順にフォールバック
            try {
                const recSnap2 = await db
                    .collection(\`artifacts/\${APP_ROOM_ID}/public/data/problems\`)
                    .where("isPrivate", "==", false)
                    .orderBy("timestamp", "desc")
                    .limit(60)
                    .get();
                recommendedPosts = recSnap2.docs
                    .map(rd => ({ id: rd.id, ...rd.data() }))
                    .filter(p => p.id !== postId)
                    .sort(() => Math.random() - 0.5)
                    .slice(0, 40);
            } catch(_) {}
        }`
);

// おすすめ投稿HTMLブロックをbodyに挿入
replace(
    "個別投稿SSRにおすすめ投稿HTMLを追加",
    `        html = html.replace(/<body([^>]*)>/i,
            \`<body$1>\` +
            \`<div id="ssr-seo" style="display:none;">\` +`,
    `        // おすすめ投稿HTMLを生成
        const recHtml = recommendedPosts.length > 0
            ? \`<section id="ssr-recommended" aria-label="おすすめの投稿"
                style="margin-top:40px;padding:20px;background:#f9fafb;
                       border-top:2px solid #f97316;font-family:sans-serif;">
                <h2 style="font-size:1rem;font-weight:700;color:#f97316;
                           margin-bottom:16px;display:flex;align-items:center;gap:6px;">
                  📚 おすすめの投稿
                </h2>
                <ul style="list-style:none;padding:0;margin:0;
                           display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:8px;">
                  \${recommendedPosts.map(rp => {
                      const rUrl  = buildPostUrl(rp);
                      const rDate = rp.timestamp?.toDate?.()?.toISOString?.()?.slice(0,10) || "";
                      const rAuth = rp.authorName || "匿名";
                      return \`<li itemscope itemtype="https://schema.org/Article"
                        style="background:#fff;border:1px solid #e5e7eb;border-radius:10px;padding:12px;">
                        <a href="\${_esc(SITE + rUrl)}" itemprop="url"
                           style="color:#f97316;font-weight:600;font-size:.88rem;
                                  text-decoration:none;display:block;margin-bottom:6px;
                                  line-height:1.4;overflow:hidden;display:-webkit-box;
                                  -webkit-line-clamp:2;-webkit-box-orient:vertical;">
                          <span itemprop="headline">\${_esc(rp.text || "")}</span>
                        </a>
                        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                          <span itemprop="author" itemscope itemtype="https://schema.org/Person"
                            style="font-size:.7rem;color:#9ca3af;">
                            <span itemprop="name">\${_esc(rAuth)}</span>
                          </span>
                          \${rDate ? \`<time itemprop="datePublished" datetime="\${rDate}"
                            style="font-size:.7rem;color:#bbb;">\${rDate}</time>\` : ""}
                        </div>
                      </li>\`;
                  }).join("")}
                </ul>
              </section>\`
            : "";

        html = html.replace(/<body([^>]*)>/i,
            \`<body$1>\` +
            \`<div id="ssr-seo" style="display:none;">\` +`
);

// おすすめHTMLをbody末尾に差し込む（</body>の直前）
replace(
    "個別投稿SSRのbodyにおすすめ投稿セクションを挿入",
    `        res.set("Content-Type", "text/html; charset=utf-8");
        res.set("Cache-Control", "public, max-age=600, s-maxage=600");
        res.status(200).send(html);
        return true;`,
    `        // おすすめ投稿セクションをbody末尾に挿入
        html = html.replace(/<\/body>/i, recHtml + "</body>");

        res.set("Content-Type", "text/html; charset=utf-8");
        res.set("Cache-Control", "public, max-age=600, s-maxage=600");
        res.status(200).send(html);
        return true;`
);

// ══════════════════════════════════════════════════════════
// 書き込み
// ══════════════════════════════════════════════════════════
const backupPath = filePath + ".rec-backup-" + Date.now();
fs.writeFileSync(backupPath, original, "utf8");
fs.writeFileSync(filePath, code, "utf8");
console.log("\n📦 バックアップ: " + backupPath);
console.log("✅ " + ok + "件完了");
console.log("\n🎉 デプロイ: firebase deploy --only functions");
