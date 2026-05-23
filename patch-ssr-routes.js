const fs = require("fs");
const path = require("path");

const filePath = path.join(process.cwd(), "functions", "ssr-routes.js");

if (!fs.existsSync(filePath)) {
    console.error("❌ ファイルが見つかりません: " + filePath);
    console.error("   このスクリプトはプロジェクトのルートディレクトリで実行してください");
    process.exit(1);
}

let code = fs.readFileSync(filePath, "utf8");
const original = code;

// ── 修正1: カテゴリページはhandleNewRoutesで処理せずfalseを返す ──
// カテゴリセクションのコメント行の直前にreturn falseを挿入
const categoryComment = "// ─── カテゴリ・科目一覧ページ (/high/ or /high/math/) ─";
if (!code.includes(categoryComment)) {
    console.error("❌ 修正1のターゲットが見つかりません（コードが変わっている可能性があります）");
    process.exit(1);
}
code = code.replace(
    categoryComment,
    `return false; // カテゴリページはssrRoutesHandlerに任せる\n\n    ${categoryComment}`
);
console.log("✅ 修正1完了: カテゴリページでfalseを返すように変更");

// ── 修正2: ssr-seoのdivをdisplay:noneに変更（フラッシュ防止） ──
const oldSsrDiv =
    "`<div id=\"ssr-seo\" style=\"font-family:sans-serif;padding:16px 20px;` +\n            `max-width:800px;margin:0 auto;color:#333;\">`";
const newSsrDiv =
    "`<div id=\"ssr-seo\" style=\"display:none;\">`";

if (!code.includes(oldSsrDiv)) {
    console.error("❌ 修正2のssr-seoターゲットが見つかりません（コードが変わっている可能性があります）");
    process.exit(1);
}
code = code.replace(oldSsrDiv, newSsrDiv);
console.log("✅ 修正2完了: ssr-seoをdisplay:noneに変更");

// ── 修正3: DOMContentLoadedでssr-seoを隠すJSを削除（不要になったため） ──
const oldDomReady =
    `document.addEventListener("DOMContentLoaded", function() {\n    var el = document.getElementById("ssr-seo");\n    if (el) el.style.display = "none";\n});`;
if (!code.includes(oldDomReady)) {
    console.warn("⚠️  修正3のDOMContentLoadedターゲットが見つかりません（すでに削除済みかもしれません）");
} else {
    code = code.replace(oldDomReady, "");
    console.log("✅ 修正3完了: 不要なDOMContentLoadedのJS削除");
}

// バックアップ作成
const backupPath = filePath + ".backup";
fs.writeFileSync(backupPath, original, "utf8");
console.log("📦 バックアップ作成: " + backupPath);

// 書き込み
fs.writeFileSync(filePath, code, "utf8");
console.log("\n🎉 すべての修正が完了しました！");
console.log("   次のコマンドでデプロイしてください:");
console.log("   firebase deploy --only functions");