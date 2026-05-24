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

// ══════════════════════════════════════════════════
// 修正1: 「すべての投稿を見る」リンクを /post/ に変更
// ══════════════════════════════════════════════════
replace(
    '「すべての投稿を見る」リンクを /post/ に変更',
    '<a class="back" href="${SITE}">すべての投稿を見る →</a>',
    '<a class="back" href="/post/">すべての投稿を見る →</a>'
);

// ══════════════════════════════════════════════════
// 修正2: サブカテゴリを数学のみに絞る
// ══════════════════════════════════════════════════
replace(
    "サブカテゴリ定義を数学のみに絞る",
    'const SUBJECT_SUBCATEGORIES = {\n    math:       { high:["数学Ⅰ・A","数学Ⅱ・B","数学Ⅲ・C","確率・統計"], junior:["数と式","方程式・不等式","関数","図形","データの活用"], elementary:["計算","図形","割合・比","単位・測定"] },\n    english:    { high:["文法・語法","長文読解","リスニング","英作文・和訳"], junior:["文法","長文読解","リスニング","英作文"], elementary:["単語・フレーズ","基本表現"] },\n    japanese:   { high:["現代文","古文","漢文","小論文"], junior:["現代文","古文・古典","漢字・語彙"], elementary:["漢字","読解","作文"] },\n    science:    { high:["物理基礎","化学基礎","生物基礎","地学基礎"], junior:["物質とエネルギー","生命・地球","化学変化","電気"], elementary:["生き物","天気・自然","物の性質"] },\n    physics:    { high:["力学","電磁気","波動","熱力学","原子"] },\n    chemistry:  { high:["物質の構造","化学反応","有機化学","無機化学"] },\n    biology:    { high:["細胞・遺伝","代謝","生態系","進化"] },\n    social:     { junior:["歴史","地理","公民"], elementary:["歴史","地理","社会のしくみ"] },\n    history:    { high:["日本史","世界史"], junior:["日本史","世界史"] },\n    geography:  { high:["地理総合","地理探究"], junior:["日本地理","世界地理"] },\n    arithmetic: { elementary:["四則計算","分数・小数","図形","割合・比・速さ"] },\n};',
    '// 数学のみサブカテゴリを設定（subjectsフィールドで正確に判定できるため）\n// 他の科目はsubjectsが1種類しかなく誤分類になるため非表示\nconst SUBJECT_SUBCATEGORIES = {\n    math: {\n        high:       ["数学Ⅰ・A", "数学Ⅱ・B", "数学Ⅲ・C"],\n        junior:     ["数と式", "方程式・不等式", "関数", "図形", "データの活用"],\n        elementary: ["計算", "図形", "割合・比", "単位・測定"],\n    },\n};\n\n// 数学サブカテゴリのマッチングキーワード\nconst MATH_SUBCAT_MATCH = {\n    "数学Ⅰ・A": ["数学Ⅰ", "数学IA", "数IA", "数1A", "数学Ⅰ・A"],\n    "数学Ⅱ・B": ["数学Ⅱ", "数学IIB", "数学ⅡB", "数ⅡB", "数2B", "数学Ⅱ・B"],\n    "数学Ⅲ・C": ["数学Ⅲ", "数学IIIC", "数学ⅢC", "数ⅢC", "数3", "数学Ⅲ・C"],\n};'
);

// ══════════════════════════════════════════════════
// 修正3: サブカテゴリのマッチングロジックを修正
// ══════════════════════════════════════════════════
replace(
    "マッチングロジックをsubjectsフィールド優先に修正",
    '            const scPosts = posts.filter(p => {\n                const t = (p.text || "") + (p.explanation || "") + (p.body || "");\n                return t.includes(sc.replace(/[・ⅠⅡⅢ]/g,""));\n            });',
    '            const matchWords = MATH_SUBCAT_MATCH[sc] || [sc];\n            const scPosts = posts.filter(p => {\n                const subjArr = Array.isArray(p.subjects) ? p.subjects : (p.subject ? [p.subject] : []);\n                if (subjArr.some(s => matchWords.some(w => s.includes(w)))) return true;\n                const t = (p.text || "") + (p.explanation || "") + (p.body || "");\n                return matchWords.some(w => t.includes(w));\n            });'
);

// ══════════════════════════════════════════════════
// 書き込み
// ══════════════════════════════════════════════════
const backupPath = filePath + ".fix2-backup-" + Date.now();
fs.writeFileSync(backupPath, original, "utf8");
fs.writeFileSync(filePath, code, "utf8");

console.log("\n📦 バックアップ: " + backupPath);
console.log("\n✅ " + ok + "件の修正が完了しました");
console.log("\n🎉 デプロイしてください:");
console.log("   firebase deploy --only functions");
