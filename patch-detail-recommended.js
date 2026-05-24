const fs   = require("fs");
const path = require("path");

// detail.jsのパス（publicまたはsrcなど環境によって変える）
// Cloud Shellのプロジェクト構造に合わせて探す
const candidates = [
    path.join(process.cwd(), "public", "js", "detail.js"),
    path.join(process.cwd(), "public", "detail.js"),
    path.join(process.cwd(), "src", "js", "detail.js"),
    path.join(process.cwd(), "js", "detail.js"),
];
let filePath = null;
for (const c of candidates) {
    if (fs.existsSync(c)) { filePath = c; break; }
}
if (!filePath) {
    // 再帰検索
    const { execSync } = require("child_process");
    try {
        const found = execSync('find . -name "detail.js" -not -path "*/node_modules/*" 2>/dev/null').toString().trim().split("\n")[0];
        if (found) filePath = path.resolve(found);
    } catch(_) {}
}
if (!filePath || !fs.existsSync(filePath)) {
    console.error("❌ detail.js が見つかりません");
    console.error("   以下を手動で確認: find . -name detail.js");
    process.exit(1);
}
console.log("📄 対象ファイル: " + filePath);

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
// 追加: おすすめ投稿40件レンダリング関数
// ══════════════════════════════════════════════════════════
const recommendedFn = `
// ============================================================
// ★ おすすめ投稿40件（コメント欄下・クローラー＆ユーザー向け）
// ============================================================
async function _renderRecommended40(post, container) {
    if (!container) return;
    const existing = container.querySelector(".so-recommended-40");
    if (existing) existing.remove();

    const { allPostsCache } = getState();
    let candidates = (allPostsCache ?? []).filter(p => p.id !== post.id && !p.isPrivate);

    // 同カテゴリ優先
    const sameCategory = candidates.filter(p => p.category === post.category);
    const others       = candidates.filter(p => p.category !== post.category);

    // 人気順（likes降順）
    sameCategory.sort((a, b) => (b.likes || 0) - (a.likes || 0));
    others.sort((a, b) => (b.likes || 0) - (a.likes || 0));

    // 上位20件 + 残りからランダム20件
    const top20   = sameCategory.slice(0, 20);
    const randRest = [...sameCategory.slice(20), ...others]
        .sort(() => Math.random() - 0.5).slice(0, 20);
    const posts40 = [...top20, ...randRest].slice(0, 40);

    if (posts40.length === 0) return;

    const SO_SITE = "https://skyseed-7ea9c.web.app";

    const wrap = document.createElement("section");
    wrap.className = "so-recommended-40";
    wrap.setAttribute("aria-label", "おすすめの投稿");
    wrap.style.cssText = \`
        margin: 32px 0 16px;
        padding: 20px 16px;
        background: #f9fafb;
        border-top: 2px solid #f97316;
        border-radius: 0 0 12px 12px;
        font-family: sans-serif;
    \`;

    wrap.innerHTML = \`
        <h2 style="font-size:.95rem;font-weight:700;color:#f97316;
                   margin:0 0 14px;display:flex;align-items:center;gap:6px;">
          📚 おすすめの投稿
        </h2>
        <ul id="so-rec40-list" style="list-style:none;padding:0;margin:0;
             display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:8px;">
          \${posts40.map(p => {
              const url  = (typeof clientBuildPostUrl === 'function')
                  ? SO_SITE + clientBuildPostUrl(p)
                  : SO_SITE + "/?post=" + p.id;
              const date = p.timestamp?.toDate?.()?.toISOString?.()?.slice(0,10) || "";
              const auth = escHtml(p.authorName || "匿名");
              const subj = p.subjects?.[0] || p.subject || "";
              return \`<li itemscope itemtype="https://schema.org/Article"
                style="background:#fff;border:1px solid #e5e7eb;border-radius:10px;
                       padding:12px;cursor:pointer;transition:box-shadow .15s;"
                onmouseover="this.style.boxShadow='0 2px 8px rgba(0,0,0,.09)'"
                onmouseout="this.style.boxShadow='none'"
                onclick="window.openDetail && window.openDetail('\${p.id}')">
                <a href="\${url}" itemprop="url"
                   onclick="event.preventDefault();"
                   style="color:#f97316;font-weight:600;font-size:.85rem;
                          text-decoration:none;display:-webkit-box;
                          -webkit-line-clamp:2;-webkit-box-orient:vertical;
                          overflow:hidden;line-height:1.45;margin-bottom:6px;
                          display:block;">
                  <span itemprop="headline">\${escHtml(p.text || "")}</span>
                </a>
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  \${subj ? \`<span style="font-size:.62rem;padding:1px 7px;border-radius:20px;
                    background:#fff7ed;color:#f97316;font-weight:700;">\${escHtml(subj)}</span>\` : ""}
                  <span itemprop="author" itemscope itemtype="https://schema.org/Person"
                    style="font-size:.7rem;color:#9ca3af;">
                    <svg style="width:10px;height:10px;fill:#ccc;vertical-align:middle;margin-right:2px;" viewBox="0 0 24 24">
                      <path d="M12 12c2.7 0 4.8-2.1 4.8-4.8S14.7 2.4 12 2.4 7.2 4.5 7.2 7.2 9.3 12 12 12zm0 2.4c-3.2 0-9.6 1.6-9.6 4.8v2.4h19.2v-2.4c0-3.2-6.4-4.8-9.6-4.8z"/>
                    </svg>
                    <span itemprop="name">\${auth}</span>
                  </span>
                  \${date ? \`<time itemprop="datePublished" datetime="\${date}"
                    style="font-size:.7rem;color:#bbb;">\${date}</time>\` : ""}
                  \${(p.likes||0) > 0 ? \`<span style="font-size:.7rem;color:#f97316;">♥\${p.likes}</span>\` : ""}
                </div>
              </li>\`;
          }).join("")}
        </ul>
    \`;

    container.appendChild(wrap);
}
window._renderRecommended40 = _renderRecommended40;

`;

// renderDetailContent関数の前に挿入
replace(
    "おすすめ40件関数を追加",
    `export function renderDetailContent(post) {`,
    recommendedFn + `export function renderDetailContent(post) {`
);

// コメント欄下（SEOフッターの前）におすすめ40件を呼び出す
replace(
    "コメント欄下でおすすめ40件を呼び出す",
    `  if (document.getElementById("detail-answers-container")) {
    // ★ SEO フッター挿入（コメント欄の下）
    const answersSection = document.getElementById('detail-answers-section');
    if (answersSection?.parentElement) {
      renderSeoFooter(post, answersSection.parentElement);
    }

    renderComments(getState().allCommentsCache || [], post.id);
  }`,
    `    if (document.getElementById("detail-answers-container")) {
        renderComments(getState().allCommentsCache || [], post.id);

        // ★ おすすめ投稿40件（コメント欄の下）
        const answersSection = document.getElementById('detail-answers-section');
        if (answersSection?.parentElement) {
          // 少し遅延させてallPostsCacheが揃ってから描画
          setTimeout(() => {
            _renderRecommended40(post, answersSection.parentElement);
          }, 300);
          // ★ SEO フッター挿入（おすすめ投稿のさらに下）
          renderSeoFooter(post, answersSection.parentElement);
        }
      }`
);

// ══════════════════════════════════════════════════════════
// 書き込み
// ══════════════════════════════════════════════════════════
const backupPath = filePath + ".rec40-backup-" + Date.now();
fs.writeFileSync(backupPath, original, "utf8");
fs.writeFileSync(filePath, code, "utf8");
console.log("\n📦 バックアップ: " + backupPath);
console.log("✅ " + ok + "件完了: " + filePath);
