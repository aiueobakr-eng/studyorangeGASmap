const fs = require("fs");
const path = require("path");

const target = process.argv[2] || path.join(process.cwd(), "index.js");
if (!fs.existsSync(target)) {
  console.error(`❌ ファイルが見つかりません: ${target}`);
  process.exit(1);
}

let src = fs.readFileSync(target, "utf8");

// 日本語URLを encodeURI でラップ
const OLD = `                xml += e(\`\${SITE}\${buildPostUrl({id:doc.id,...d})}\`, lastmod, "weekly", "0.7");`;
const NEW = `                xml += e(encodeURI(\`\${SITE}\${buildPostUrl({id:doc.id,...d})}\`), lastmod, "weekly", "0.7");`;

if (!src.includes(OLD)) {
  console.error("❌ 対象コードが見つかりません（既に適用済みか、コードが変わっている可能性）");
  process.exit(1);
}

src = src.replace(OLD, NEW);

const backup = target + ".bak";
fs.copyFileSync(target, backup);
console.log(`✅ バックアップ作成: ${backup}`);

fs.writeFileSync(target, src, "utf8");
console.log(`✅ パッチ適用完了: ${target}`);
console.log("   - 日本語URLをencodeURIでエンコード");
