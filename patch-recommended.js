const fs   = require("fs");
const path = require("path");

const filePath = path.join(process.cwd(), "functions", "ssr-routes.js");
if (!fs.existsSync(filePath)) {
    console.error("❌ 見つかりません: " + filePath);
    console.error("   skyseed/ で実行してください");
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
// 修正: handleNewRoutesの個別投稿ページに推薦投稿40件を追加
// ══════════════════════════════════════════════════════════

// ① snap取得後にrecommended取得を追加
replace(
    "推薦投稿の取得処理を追加",
    "        const d          = snap.data();\n        const titleRaw   = d.text || \"\";",
    [
        "        const d          = snap.data();",
        "        const titleRaw   = d.text || \"\";",
        "",
        "        // おすすめ投稿40件を取得",
        "        let recPosts = [];",
        "        try {",
        "            const recSnap = await db",
        "                .collection('artifacts/' + APP_ROOM_ID + '/public/data/problems')",
        "                .where('isPrivate', '==', false)",
        "                .orderBy('timestamp', 'desc')",
        "                .limit(80)",
        "                .get();",
        "            const all = recSnap.docs",
        "                .map(function(rd) { return Object.assign({ id: rd.id }, rd.data()); })",
        "                .filter(function(p) { return p.id !== postId; });",
        "            // 同カテゴリ優先 + ランダム混合",
        "            const same  = all.filter(function(p) { return p.category === d.category; });",
        "            const other = all.filter(function(p) { return p.category !== d.category; });",
        "            const shuffled = other.sort(function() { return Math.random() - 0.5; });",
        "            recPosts = same.concat(shuffled).slice(0, 40);",
        "        } catch(recErr) {",
        "            console.warn('[ssr-routes] recommended fetch error:', recErr.message);",
        "        }",
    ].join("\n")
);

// ② HTMLを送信する直前にrecHtmlをbodyに差し込む
replace(
    "推薦投稿HTMLをbodyに挿入",
    "        res.set(\"Content-Type\", \"text/html; charset=utf-8\");\n        res.set(\"Cache-Control\", \"public, max-age=600, s-maxage=600\");\n        res.status(200).send(html);\n        return true;",
    [
        "        // おすすめ投稿セクションHTML生成",
        "        var recRows = recPosts.map(function(rp) {",
        "            var rUrl  = buildPostUrl(rp);",
        "            var rDate = '';",
        "            try { rDate = rp.timestamp && rp.timestamp.toDate ? rp.timestamp.toDate().toISOString().slice(0,10) : ''; } catch(_) {}",
        "            var rAuth = _esc(rp.authorName || '匿名');",
        "            var rText = _esc(rp.text || '');",
        "            var rSubj = _esc((rp.subjects && rp.subjects[0]) || rp.subject || '');",
        "            var rHref = _esc(SITE + rUrl);",
        "            return '<li itemscope itemtype=\"https://schema.org/Article\" style=\"background:#fff;border:1px solid #e5e7eb;border-radius:10px;padding:12px;\">'",
        "                 + '<a href=\"' + rHref + '\" itemprop=\"url\" style=\"color:#f97316;font-weight:600;font-size:.85rem;text-decoration:none;display:block;margin-bottom:6px;\">'",
        "                 + '<span itemprop=\"headline\">' + rText + '</span></a>'",
        "                 + '<div style=\"display:flex;gap:6px;align-items:center;flex-wrap:wrap;\">'",
        "                 + (rSubj ? '<span style=\"font-size:.62rem;padding:1px 7px;border-radius:20px;background:#fff7ed;color:#f97316;font-weight:700;\">' + rSubj + '</span>' : '')",
        "                 + '<span itemprop=\"author\" itemscope itemtype=\"https://schema.org/Person\" style=\"font-size:.7rem;color:#9ca3af;\">'",
        "                 + '<span itemprop=\"name\">' + rAuth + '</span></span>'",
        "                 + (rDate ? '<time itemprop=\"datePublished\" datetime=\"' + rDate + '\" style=\"font-size:.7rem;color:#bbb;\">' + rDate + '</time>' : '')",
        "                 + '</div></li>';",
        "        }).join('');",
        "",
        "        var recHtml = recPosts.length > 0",
        "            ? '<section id=\"ssr-recommended\" aria-label=\"おすすめの投稿\"'",
        "            + ' style=\"margin:40px 20px 0;padding:20px;background:#f9fafb;border-top:2px solid #f97316;font-family:sans-serif;\">'",
        "            + '<h2 style=\"font-size:1rem;font-weight:700;color:#f97316;margin:0 0 14px;\">📚 おすすめの投稿</h2>'",
        "            + '<ul style=\"list-style:none;padding:0;margin:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:8px;\">'",
        "            + recRows",
        "            + '</ul></section>'",
        "            : '';",
        "",
        "        html = html.replace(/<\\/body>/i, recHtml + '</body>');",
        "",
        "        res.set(\"Content-Type\", \"text/html; charset=utf-8\");",
        "        res.set(\"Cache-Control\", \"public, max-age=600, s-maxage=600\");",
        "        res.status(200).send(html);",
        "        return true;",
    ].join("\n")
);

// バックアップ & 書き込み
var backupPath = filePath + ".rec-backup-" + Date.now();
fs.writeFileSync(backupPath, original, "utf8");
fs.writeFileSync(filePath, code, "utf8");
console.log("\n📦 バックアップ: " + backupPath);
console.log("\n✅ " + ok + "件完了");
console.log("\n🎉 firebase deploy --only functions");
