const fs   = require("fs");
const path = require("path");

const filePath = path.join(process.cwd(), "functions", "ssr-routes.js");

if (!fs.existsSync(filePath)) {
    console.error("❌ ファイルが見つかりません: " + filePath);
    console.error("   プロジェクトのルートディレクトリ（skyseed/）で実行してください");
    process.exit(1);
}

let code = fs.readFileSync(filePath, "utf8");
const original = code;

// ══════════════════════════════════════════════════════════════
// 修正1: PATH_META のタイトルを検索意図に合わせて変更（Point 5）
// ══════════════════════════════════════════════════════════════
const oldPathMeta = `const PATH_META = {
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
};`;

const newPathMeta = `const PATH_META = {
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
};`;

if (!code.includes(oldPathMeta)) {
    console.error("❌ 修正1(PATH_META)のターゲットが見つかりません");
    process.exit(1);
}
code = code.replace(oldPathMeta, newPathMeta);
console.log("✅ 修正1完了: PATH_METAのタイトルを検索意図に合わせて変更");

// ══════════════════════════════════════════════════════════════
// 修正2: gradeInfo+subjectLabel時のタイトル・descを改善（Point 5）
// ══════════════════════════════════════════════════════════════
const oldTitleBlock = `    if (gradeInfo && subjectLabel) {
        pageTitle = \`\${gradeInfo.label}の\${subjectLabel}解説一覧 | \${SITE_NAME}\`;
        pageDesc  = \`\${gradeInfo.label}向けの\${subjectLabel}勉強法・解説一覧。無料学習コミュニティStudyOrangeで\${subjectLabel}を学ぼう。\`;
    } else {`;

const newTitleBlock = `    if (gradeInfo && subjectLabel) {
        pageTitle = \`\${gradeInfo.label}の\${subjectLabel} テスト対策・問題解説一覧 | \${SITE_NAME}\`;
        pageDesc  = \`\${gradeInfo.label}向けの\${subjectLabel}問題解説・テスト対策を無料公開。StudyOrangeで\${subjectLabel}の定期テスト対策・受験勉強に役立つ解説を学ぼう。\`;
    } else {`;

if (!code.includes(oldTitleBlock)) {
    console.error("❌ 修正2(タイトルブロック)のターゲットが見つかりません");
    process.exit(1);
}
code = code.replace(oldTitleBlock, newTitleBlock);
console.log("✅ 修正2完了: 学年+科目ページのタイトル・descを改善");

// ══════════════════════════════════════════════════════════════
// 修正3: 科目別サブカテゴリ定義を追加（Point 3 h2対応）
// ══════════════════════════════════════════════════════════════
const subcatDef = `
// ── 科目別サブカテゴリ定義（h2用） ───────────────────────────
const SUBJECT_SUBCATEGORIES = {
    math: {
        high:       ["数学Ⅰ・A", "数学Ⅱ・B", "数学Ⅲ・C", "確率・統計"],
        junior:     ["数と式", "方程式・不等式", "関数", "図形", "データの活用"],
        elementary: ["計算", "図形", "割合・比", "単位・測定"],
    },
    english: {
        high:       ["文法・語法", "長文読解", "リスニング", "英作文・和訳"],
        junior:     ["文法", "長文読解", "リスニング", "英作文"],
        elementary: ["アルファベット・単語", "基本フレーズ"],
    },
    japanese: {
        high:       ["現代文", "古文", "漢文", "小論文"],
        junior:     ["現代文", "古文・古典", "漢字・語彙"],
        elementary: ["漢字", "読解", "作文"],
    },
    science: {
        high:       ["物理基礎", "化学基礎", "生物基礎", "地学基礎"],
        junior:     ["物質とエネルギー", "生命・地球", "化学変化", "電気"],
        elementary: ["生き物", "天気・自然", "物の性質"],
    },
    physics:    { high: ["力学", "電磁気", "波動", "熱力学", "原子"] },
    chemistry:  { high: ["物質の構造", "化学反応", "有機化学", "無機化学"] },
    biology:    { high: ["細胞・遺伝", "代謝", "生態系", "進化"] },
    social: {
        junior:     ["歴史", "地理", "公民"],
        elementary: ["歴史", "地理", "社会のしくみ"],
    },
    history:    { high: ["日本史", "世界史"], junior: ["日本史", "世界史"] },
    geography:  { high: ["地理総合", "地理探究"], junior: ["日本地理", "世界地理"] },
    arithmetic: { elementary: ["四則計算", "分数・小数", "図形", "割合・比・速さ"] },
};

`;

// GRADE_INFOの定義の直前に挿入
const insertBefore = `const GRADE_INFO = {`;
if (!code.includes(insertBefore)) {
    console.error("❌ 修正3の挿入ターゲット(GRADE_INFO)が見つかりません");
    process.exit(1);
}
code = code.replace(insertBefore, subcatDef + insertBefore);
console.log("✅ 修正3完了: 科目別サブカテゴリ定義を追加");

// ══════════════════════════════════════════════════════════════
// 修正4: 生成HTMLにh2サブカテゴリとパンくずを強化（Point 3,4）
// ══════════════════════════════════════════════════════════════
// postListHtmlの直前にサブカテゴリh2ブロック生成を追加
const oldPostListHtml = `    const postListHtml = posts.length > 0`;
const newPostListHtml = `    // サブカテゴリh2ブロック生成
    const subcats = (SUBJECT_SUBCATEGORIES[effectiveSubjectSlug] || {})[gradeSlug] || [];
    const subcatHtml = subcats.length > 0
        ? subcats.map(sc => {
            const scPosts = posts.filter(p => {
                const t = (p.text || "") + (p.explanation || "") + (p.body || "");
                return t.includes(sc.replace("・","")||sc);
            });
            return \`<section style="margin-bottom:20px;">
  <h2 style="font-size:1.05rem;font-weight:700;color:#c04800;
             border-left:4px solid #f97316;padding-left:10px;margin-bottom:10px;">
    \${esc(sc)}
  </h2>
  <ul style="list-style:none;padding:0;margin:0;">
    \${scPosts.length > 0
        ? scPosts.map(p => \`<li style="border-bottom:1px solid #f3f3f3;padding:10px 0;">
        <a href="\${postUrl(p)}" style="color:#f97316;font-weight:600;font-size:.92rem;">\${esc(p.text||"")}</a>
      </li>\`).join("")
        : \`<li style="color:#bbb;font-size:.85rem;padding:8px 0;">まだ投稿はありません</li>\`
    }
  </ul>
</section>\`;
        }).join("")
        : "";

    const postListHtml = posts.length > 0`;

if (!code.includes(oldPostListHtml)) {
    console.error("❌ 修正4のターゲット(postListHtml)が見つかりません");
    process.exit(1);
}
code = code.replace(oldPostListHtml, newPostListHtml);
console.log("✅ 修正4完了: サブカテゴリh2ブロック生成を追加");

// ══════════════════════════════════════════════════════════════
// 修正5: 生成HTMLにh2セクション・パンくずHTMLを埋め込む（Point 3,4）
// ══════════════════════════════════════════════════════════════
const oldH1Section = `    <h1>\${esc(pageTitle.split("|")[0].trim())}</h1>
    <p class="desc">\${esc(pageDesc)}</p>
    <ul>\${postListHtml}</ul>`;

const newH1Section = `    <nav style="font-size:.78rem;color:#aaa;margin-bottom:16px;line-height:2.2;">
      <a href="\${SITE}" style="color:#f97316;">ホーム</a> &rsaquo;
      \${gradeInfo ? \`<a href="\${SITE}/\${gradeSlug}/" style="color:#f97316;">\${esc(gradeInfo.label)}</a> &rsaquo;\` : ""}
      \${subjectLabel ? \`<span>\${esc(subjectLabel)}</span>\` : ""}
    </nav>
    <h1>\${esc(pageTitle.split("|")[0].trim())}</h1>
    <p class="desc">\${esc(pageDesc)}</p>
    \${subcatHtml
        ? \`<div>\${subcatHtml}</div>
           <h2 style="font-size:1.05rem;font-weight:700;color:#c04800;
                      border-left:4px solid #f97316;padding-left:10px;
                      margin:24px 0 10px;">すべての投稿</h2>\`
        : ""}
    <ul>\${postListHtml}</ul>`;

if (!code.includes(oldH1Section)) {
    console.error("❌ 修正5のターゲット(h1セクション)が見つかりません");
    process.exit(1);
}
code = code.replace(oldH1Section, newH1Section);
console.log("✅ 修正5完了: パンくずHTML・h2サブカテゴリをHTML出力に追加");

// ══════════════════════════════════════════════════════════════
// バックアップ & 書き込み
// ══════════════════════════════════════════════════════════════
const backupPath = filePath + ".seo-backup";
fs.writeFileSync(backupPath, original, "utf8");
console.log("\n📦 バックアップ: " + backupPath);

fs.writeFileSync(filePath, code, "utf8");
console.log("\n🎉 すべての修正が完了しました！");
console.log("   firebase deploy --only functions でデプロイしてください");
