const fs   = require("fs");
const path = require("path");

const filePath = path.join(process.cwd(), "functions", "ssr-routes.js");

if (!fs.existsSync(filePath)) {
    console.error("❌ 見つかりません: " + filePath);
    console.error("   skyseed/ ディレクトリで実行してください");
    process.exit(1);
}

let code = fs.readFileSync(filePath, "utf8");
const original = code;
let ok = 0, skip = 0, fail = 0;

function replace(label, from, to) {
    if (!code.includes(from)) {
        console.warn("⚠️  スキップ（対象なし）: " + label);
        skip++; return;
    }
    code = code.replace(from, to);
    console.log("✅ " + label);
    ok++;
}

// ══════════════════════════════════════════════════
// 修正A: カテゴリページはhandleNewRoutesでfalseを返す
// ══════════════════════════════════════════════════
replace(
    "カテゴリページでfalseを返す",
    `// ─── カテゴリ・科目一覧ページ (/high/ or /high/math/) ─`,
    `return false; // カテゴリページはssrRoutesHandlerに任せる\n\n    // ─── カテゴリ・科目一覧ページ (/high/ or /high/math/) ─`
);

// ══════════════════════════════════════════════════
// 修正B: ssr-seoをdisplay:noneに（フラッシュ防止）
// ══════════════════════════════════════════════════
replace(
    "ssr-seoをdisplay:noneに変更",
    "`<div id=\"ssr-seo\" style=\"font-family:sans-serif;padding:16px 20px;` +\n            `max-width:800px;margin:0 auto;color:#333;\">`",
    "`<div id=\"ssr-seo\" style=\"display:none;\">`"
);

// ══════════════════════════════════════════════════
// 修正C: DOMContentLoadedのssr-seo非表示JSを削除
// ══════════════════════════════════════════════════
replace(
    "不要なDOMContentLoaded JS削除",
    `document.addEventListener("DOMContentLoaded", function() {\n    var el = document.getElementById("ssr-seo");\n    if (el) el.style.display = "none";\n});`,
    ""
);

// ══════════════════════════════════════════════════
// 修正D: PATH_METAタイトルを検索意図に合わせて変更
// ══════════════════════════════════════════════════
replace(
    "PATH_METAタイトルを改善",
    `"/math":       { title: "数学の勉強方法一覧",   subject: "数学",   desc: "数学のおすすめ勉強法・解説を公開。中学数学・高校数学のテスト対策・受験対策まで分かりやすい解説が揃っています。" },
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
  "/elementary": { title: "小学生の勉強方法一覧", subject: null,     desc: "小学生向けの勉強法・解説を公開。算数・国語・理科・社会をわかりやすく解説。テスト対策にも役立ちます。" },`,
    `"/math":       { title: "数学の問題解説・テスト対策一覧",   subject: "数学",   desc: "数学の問題解説・テスト対策を無料公開。中学数学・高校数学（数ⅠA・数ⅡB）の定期テスト対策・受験対策まで分かりやすい解説が揃っています。" },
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
  "/elementary": { title: "小学生のテスト対策・問題解説一覧", subject: null,     desc: "小学生向けの問題解説・テスト対策を無料公開。算数・国語・理科・社会をわかりやすく解説。テスト対策にも役立ちます。" },`
);

// ══════════════════════════════════════════════════
// 修正E: 学年+科目タイトル改善
// ══════════════════════════════════════════════════
replace(
    "学年+科目タイトルを改善",
    "pageTitle = `${gradeInfo.label}の${subjectLabel}解説一覧 | ${SITE_NAME}`;",
    "pageTitle = `${gradeInfo.label}の${subjectLabel} テスト対策・問題解説一覧 | ${SITE_NAME}`;"
);
replace(
    "学年+科目descを改善",
    "pageDesc  = `${gradeInfo.label}向けの${subjectLabel}勉強法・解説一覧。無料学習コミュニティStudyOrangeで${subjectLabel}を学ぼう。`;",
    "pageDesc  = `${gradeInfo.label}向けの${subjectLabel}問題解説・テスト対策を無料公開。StudyOrangeで${subjectLabel}の定期テスト対策・受験勉強に役立つ解説を学ぼう。`;"
);

// ══════════════════════════════════════════════════
// 修正F: サブカテゴリ・リード文・パンくず定義を挿入
// ══════════════════════════════════════════════════
const insertions = `
// ── 科目別サブカテゴリ（h2用） ─────────────────────────────
const SUBJECT_SUBCATEGORIES = {
    math:       { high:["数学Ⅰ・A","数学Ⅱ・B","数学Ⅲ・C","確率・統計"], junior:["数と式","方程式・不等式","関数","図形","データの活用"], elementary:["計算","図形","割合・比","単位・測定"] },
    english:    { high:["文法・語法","長文読解","リスニング","英作文・和訳"], junior:["文法","長文読解","リスニング","英作文"], elementary:["単語・フレーズ","基本表現"] },
    japanese:   { high:["現代文","古文","漢文","小論文"], junior:["現代文","古文・古典","漢字・語彙"], elementary:["漢字","読解","作文"] },
    science:    { high:["物理基礎","化学基礎","生物基礎","地学基礎"], junior:["物質とエネルギー","生命・地球","化学変化","電気"], elementary:["生き物","天気・自然","物の性質"] },
    physics:    { high:["力学","電磁気","波動","熱力学","原子"] },
    chemistry:  { high:["物質の構造","化学反応","有機化学","無機化学"] },
    biology:    { high:["細胞・遺伝","代謝","生態系","進化"] },
    social:     { junior:["歴史","地理","公民"], elementary:["歴史","地理","社会のしくみ"] },
    history:    { high:["日本史","世界史"], junior:["日本史","世界史"] },
    geography:  { high:["地理総合","地理探究"], junior:["日本地理","世界地理"] },
    arithmetic: { elementary:["四則計算","分数・小数","図形","割合・比・速さ"] },
};

// ── カテゴリ別リード文（SEO用） ────────────────────────────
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

`;

if (!code.includes("const LEAD_TEXT = {")) {
    replace(
        "サブカテゴリ・リード文定義を挿入",
        `const GRADE_INFO = {`,
        insertions + `const GRADE_INFO = {`
    );
} else {
    console.log("⚠️  LEAD_TEXTはすでに存在します（スキップ）");
    skip++;
}

// ══════════════════════════════════════════════════
// 修正G: postListHtmlの前にサブカテゴリ生成コードを挿入
// ══════════════════════════════════════════════════
if (!code.includes("// サブカテゴリh2ブロック生成")) {
    replace(
        "サブカテゴリh2ブロック生成コードを挿入",
        `    const postListHtml = posts.length > 0`,
        `    // サブカテゴリh2ブロック生成
    const subcats = (SUBJECT_SUBCATEGORIES[effectiveSubjectSlug] || {})[gradeSlug] || [];
    const subcatHtml = subcats.length > 0
        ? subcats.map(sc => {
            const scPosts = posts.filter(p => {
                const t = (p.text || "") + (p.explanation || "") + (p.body || "");
                return t.includes(sc.replace(/[・ⅠⅡⅢ]/g,""));
            });
            return \`<section style="margin-bottom:20px;">
  <h2 style="font-size:1.05rem;font-weight:700;color:#c04800;border-left:4px solid #f97316;padding-left:10px;margin-bottom:10px;">\${esc(sc)}</h2>
  <ul style="list-style:none;padding:0;margin:0;">
    \${scPosts.length>0
        ? scPosts.map(p=>\`<li style="border-bottom:1px solid #f3f3f3;padding:10px 0;"><a href="\${postUrl(p)}" style="color:#f97316;font-weight:600;font-size:.92rem;">\${esc(p.text||"")}</a></li>\`).join("")
        : \`<li style="color:#bbb;font-size:.85rem;padding:8px 0;">まだ投稿はありません</li>\`}
  </ul>
</section>\`;
        }).join("")
        : "";

    const postListHtml = posts.length > 0`
    );
} else {
    console.log("⚠️  サブカテゴリコードはすでに存在します（スキップ）");
    skip++;
}

// ══════════════════════════════════════════════════
// 修正H: HTMLにパンくず・リード文・h2を追加
// ══════════════════════════════════════════════════
if (!code.includes("so-breadcrumb-nav")) {
    replace(
        "HTMLにパンくず・リード文・h2を追加",
        `    <h1>\${esc(pageTitle.split("|")[0].trim())}</h1>
    <p class="desc">\${esc(pageDesc)}</p>
    <ul>\${postListHtml}</ul>`,
        `    <nav style="font-size:.78rem;color:#aaa;margin-bottom:16px;line-height:2.2;" class="so-breadcrumb-nav">
      <a href="\${SITE}" style="color:#f97316;">ホーム</a> &rsaquo;
      \${gradeInfo ? \`<a href="\${SITE}/\${gradeSlug}/" style="color:#f97316;">\${esc(gradeInfo.label)}</a> &rsaquo;\` : ""}
      \${subjectLabel ? \`<span>\${esc(subjectLabel)}</span>\` : ""}
    </nav>
    <h1>\${esc(pageTitle.split("|")[0].trim())}</h1>
    <p class="desc">\${esc(pageDesc)}</p>
    \${(()=>{const k1=\`\${gradeSlug||""}:\${effectiveSubjectSlug||""}\`,k2=\`\${gradeSlug||""}:\`,k3=\`:\${effectiveSubjectSlug||""}\`;const t=LEAD_TEXT[k1]||LEAD_TEXT[k2]||LEAD_TEXT[k3]||"";return t?\`<div style="background:#fff7ed;border-left:4px solid #f97316;padding:16px 20px;border-radius:0 8px 8px 0;margin:16px 0 24px;font-size:.9rem;line-height:1.9;color:#444;">\${esc(t)}</div>\`:"";})()} 
    \${subcatHtml?subcatHtml+\`<h2 style="font-size:1.05rem;font-weight:700;color:#c04800;border-left:4px solid #f97316;padding-left:10px;margin:24px 0 10px;">すべての投稿</h2>\`:""}
    <ul>\${postListHtml}</ul>`
    );
} else {
    console.log("⚠️  パンくずはすでに存在します（スキップ）");
    skip++;
}

// ══════════════════════════════════════════════════
// 結果
// ══════════════════════════════════════════════════
const backupPath = filePath + ".backup-" + Date.now();
fs.writeFileSync(backupPath, original, "utf8");
fs.writeFileSync(filePath, code, "utf8");

console.log(`\n📦 バックアップ: ${backupPath}`);
console.log(`\n結果: ✅ ${ok}件完了  ⚠️ ${skip}件スキップ  ❌ ${fail}件失敗`);
if (fail === 0) {
    console.log("\n🎉 完了！次のコマンドでデプロイしてください:");
    console.log("   firebase deploy --only functions");
}
