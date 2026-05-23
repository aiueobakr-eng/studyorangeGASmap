#!/usr/bin/env python3
"""
StudyOrange タイトル・メタ最適化パッチ
使い方: python3 patch_titles.py post.html
"""
import sys, os, re, shutil

TARGET = sys.argv[1] if len(sys.argv) > 1 else "post.html"

if not os.path.exists(TARGET):
    print(f"❌ ファイルが見つかりません: {TARGET}")
    print("使い方: python3 patch_titles.py /path/to/post.html")
    sys.exit(1)

print(f"📄 対象ファイル: {TARGET}")
shutil.copy(TARGET, TARGET + ".bak")
print(f"💾 バックアップ作成: {TARGET}.bak")

with open(TARGET, encoding="utf-8") as f:
    html = f.read()

# ─────────────────────────────────────────────
# 1. <title> の差し替え
# ─────────────────────────────────────────────
html = re.sub(
    r'<title>[^<]*</title>',
    '<title>StudyOrange | 小中高の勉強方法解説投稿サイト</title>',
    html, count=1
)
print("✅ <title> を更新")

# ─────────────────────────────────────────────
# 2. meta description（id="meta-description"）の差し替え
# ─────────────────────────────────────────────
NEW_DESC = '勉強方法公開サイト。大学生・高校生・中学生・小学生の勉強法の解説を見ることができます。テストの対策、受験時の勉強、授業で分からないことを理解することが簡単にできます！'
html = re.sub(
    r'(<meta\s[^>]*id="meta-description"[^>]*content=")[^"]*(")',
    lambda m: m.group(1) + NEW_DESC + m.group(2),
    html
)
html = re.sub(
    r'(<meta\s[^>]*content=")[^"]*("\s[^>]*id="meta-description"[^>]*>)',
    lambda m: m.group(1) + NEW_DESC + m.group(2),
    html
)
print("✅ meta description を更新")

# ─────────────────────────────────────────────
# 3. og:title の差し替え
# ─────────────────────────────────────────────
NEW_OG_TITLE = 'StudyOrange | 小中高の勉強方法解説投稿サイト - テスト対策・受験・授業サポート'
html = re.sub(
    r'(<meta\s[^>]*property=["\']og:title["\'][^>]*content=")[^"]*(")',
    lambda m: m.group(1) + NEW_OG_TITLE + m.group(2),
    html
)
html = re.sub(
    r'(<meta\s[^>]*content=")[^"]*("\s[^>]*property=["\']og:title["\'][^>]*>)',
    lambda m: m.group(1) + NEW_OG_TITLE + m.group(2),
    html
)
print("✅ og:title を更新")

# ─────────────────────────────────────────────
# 4. og:description の差し替え
# ─────────────────────────────────────────────
NEW_OG_DESC = '大学生・高校生・中学生・小学生の勉強法解説を公開。テスト対策・受験勉強・授業の疑問をわかりやすく解決。無料で使えます。'
html = re.sub(
    r'(<meta\s[^>]*property=["\']og:description["\'][^>]*content=")[^"]*(")',
    lambda m: m.group(1) + NEW_OG_DESC + m.group(2),
    html
)
html = re.sub(
    r'(<meta\s[^>]*content=")[^"]*("\s[^>]*property=["\']og:description["\'][^>]*>)',
    lambda m: m.group(1) + NEW_OG_DESC + m.group(2),
    html
)
print("✅ og:description を更新")

# ─────────────────────────────────────────────
# 5. twitter:title の差し替え
# ─────────────────────────────────────────────
NEW_TW_TITLE = 'StudyOrange | 小中高の勉強方法解説投稿サイト'
html = re.sub(
    r'(<meta\s[^>]*name=["\']twitter:title["\'][^>]*content=")[^"]*(")',
    lambda m: m.group(1) + NEW_TW_TITLE + m.group(2),
    html
)
print("✅ twitter:title を更新")

# ─────────────────────────────────────────────
# 6. twitter:description の差し替え
# ─────────────────────────────────────────────
NEW_TW_DESC = '勉強法の解説を無料公開。大学生・高校生・中学生・小学生向けに数学・英語・理科などのテスト対策・受験勉強を分かりやすく解説。'
html = re.sub(
    r'(<meta\s[^>]*name=["\']twitter:description["\'][^>]*content=")[^"]*(")',
    lambda m: m.group(1) + NEW_TW_DESC + m.group(2),
    html
)
print("✅ twitter:description を更新")

# ─────────────────────────────────────────────
# 7. JSON-LD description の差し替え
# ─────────────────────────────────────────────
html = html.replace(
    '"description": "小学生・中学生・高校生の勉強をAIと仲間で解決する無料の学習コミュニティ"',
    '"description": "小学生・中学生・高校生の勉強方法を解説・公開。テスト対策・受験・授業の疑問を無料でサポート"'
)
print("✅ JSON-LD description を更新")

# ─────────────────────────────────────────────
# 8. パス別タイトル切り替えスクリプトの挿入
# ─────────────────────────────────────────────
if "PATH_TITLES" in html:
    print("⚠️  パス別タイトルスクリプトはすでに挿入済みです（スキップ）")
else:
    ROUTE_SCRIPT = """  <script>
  /* ── StudyOrange パス別タイトル自動切り替え ── */
  (function() {
    var PATH_TITLES = {
      "/math":       { t: "数学の勉強方法一覧 | StudyOrange",     d: "数学のおすすめ勉強法・解説を公開。中学数学・高校数学のテスト対策・受験対策まで、分かりやすい解説が揃っています。" },
      "/english":    { t: "英語の勉強方法一覧 | StudyOrange",     d: "英語のおすすめ勉強法・解説を公開。単語・文法・長文読解・リスニングのコツをわかりやすく紹介します。" },
      "/japanese":   { t: "国語の勉強方法一覧 | StudyOrange",     d: "国語のおすすめ勉強法・解説を公開。現代文・古文・漢文のテスト対策・受験対策を分かりやすく解説します。" },
      "/science":    { t: "理科の勉強方法一覧 | StudyOrange",     d: "理科（物理・化学・生物・地学）のおすすめ勉強法を公開。中学・高校の理科テスト対策に役立ちます。" },
      "/physics":    { t: "物理の勉強方法一覧 | StudyOrange",     d: "物理のおすすめ勉強法・解説を公開。高校物理のテスト対策・受験勉強に役立つ解説が揃っています。" },
      "/chemistry":  { t: "化学の勉強方法一覧 | StudyOrange",     d: "化学のおすすめ勉強法・解説を公開。高校化学のテスト対策・受験勉強に役立つ解説が揃っています。" },
      "/biology":    { t: "生物の勉強方法一覧 | StudyOrange",     d: "生物のおすすめ勉強法・解説を公開。高校生物のテスト対策・受験勉強に役立つ解説が揃っています。" },
      "/social":     { t: "社会の勉強方法一覧 | StudyOrange",     d: "社会（歴史・地理・公民）のおすすめ勉強法を公開。中学・高校の社会テスト対策に役立ちます。" },
      "/history":    { t: "歴史の勉強方法一覧 | StudyOrange",     d: "歴史のおすすめ勉強法・解説を公開。中学・高校の歴史テスト対策・受験対策を分かりやすく解説します。" },
      "/geography":  { t: "地理の勉強方法一覧 | StudyOrange",     d: "地理のおすすめ勉強法・解説を公開。中学・高校の地理テスト対策・受験対策を分かりやすく解説します。" },
      "/arithmetic": { t: "算数の勉強方法一覧 | StudyOrange",     d: "算数のおすすめ勉強法・解説を公開。小学生の算数テスト対策・つまずきポイントをわかりやすく解説します。" },
      "/junior":     { t: "中学生の勉強方法一覧 | StudyOrange",   d: "中学生向けの勉強法・解説を公開。数学・英語・理科・社会・国語のテスト対策・高校受験対策が揃っています。" },
      "/high":       { t: "高校生の勉強方法一覧 | StudyOrange",   d: "高校生向けの勉強法・解説を公開。数学・英語・物理・化学などのテスト対策・大学受験対策が揃っています。" },
      "/elementary": { t: "小学生の勉強方法一覧 | StudyOrange",   d: "小学生向けの勉強法・解説を公開。算数・国語・理科・社会をわかりやすく解説。テスト対策にも役立ちます。" }
    };
    var path = location.pathname.replace(/\\/$/, "") || "/";
    var matched = null;
    Object.keys(PATH_TITLES).forEach(function(k) {
      if (path === k || path.startsWith(k + "/")) {
        if (!matched || k.length > matched.length) matched = k;
      }
    });
    if (!matched) return;
    var meta = PATH_TITLES[matched];
    document.title = meta.t;
    var descEl = document.getElementById("meta-description");
    if (descEl) descEl.setAttribute("content", meta.d);
    ["og:title","og:description"].forEach(function(p) {
      var el = document.querySelector("meta[property='" + p + "']");
      if (el) el.setAttribute("content", p === "og:title" ? meta.t : meta.d);
    });
    ["twitter:title","twitter:description"].forEach(function(n) {
      var el = document.querySelector("meta[name='" + n + "']");
      if (el) el.setAttribute("content", n === "twitter:title" ? meta.t : meta.d);
    });
  })();
  </script>
"""
    html = html.replace("</head>", ROUTE_SCRIPT + "</head>", 1)
    print("✅ パス別タイトル切り替えスクリプトを挿入")

# ─────────────────────────────────────────────
# 保存
# ─────────────────────────────────────────────
with open(TARGET, "w", encoding="utf-8") as f:
    f.write(html)

print()
print("🎉 完了！変更内容まとめ：")
print("  ・<title>          → StudyOrange | 小中高の勉強方法解説投稿サイト")
print("  ・meta description → 勉強方法公開サイト の説明文")
print("  ・og:title / og:description / twitter タグも同期更新")
print("  ・JSON-LD description を更新")
print("  ・14パス（/math /english /junior /high など）の動的タイトル挿入")
print()
print(f"💡 元に戻すには: mv {TARGET}.bak {TARGET}")