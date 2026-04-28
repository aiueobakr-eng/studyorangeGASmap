// デプロイ前に public/index.html を functions/template.html にコピーするスクリプト
const fs   = require("fs");
const path = require("path");

const src  = path.join(__dirname, "public", "index.html");
const dest = path.join(__dirname, "functions", "template.html");

try {
    fs.copyFileSync(src, dest);
    console.log("template.html copied OK (" + fs.statSync(dest).size + " bytes)");
} catch(e) {
    console.error("copy failed:", e.message);
    process.exit(1);
}