const fs = require('fs');
const path = require('path');

const articlesDir = path.join(__dirname, '..', 'public', 'articles');
const outFile = path.join(__dirname, 'articles-list.json');

const files = fs.readdirSync(articlesDir).filter(f => f.endsWith('.html'));
const list = files.map(f => {
  const slug = f.replace(/\.html$/, '');
  const stat = fs.statSync(path.join(articlesDir, f));
  const lastmod = stat.mtime.toISOString().slice(0, 10);
  return { slug, lastmod };
});

fs.writeFileSync(outFile, JSON.stringify(list, null, 2));
console.log(`Generated articles-list.json with ${list.length} entries.`);
