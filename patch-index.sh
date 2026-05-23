#!/bin/bash
# ============================================================
# patch-index.sh — index.html に静的SEOコンテンツを挿入する
# 使い方: bash patch-index.sh
# ============================================================

echo "📄 index.html パッチ開始..."

TARGET="public/index.html"

# ── ファイル確認 ──────────────────────────────────────────
if [ ! -f "$TARGET" ]; then
    echo "✗ $TARGET が見つかりません。"
    echo "  プロジェクトのルートで実行してください。"
    exit 1
fi

echo "✓ $TARGET を確認"

# ── バックアップ ──────────────────────────────────────────
cp "$TARGET" "${TARGET}.bak"
echo "✓ バックアップ: ${TARGET}.bak"

# ── 現在の状態を確認 ─────────────────────────────────────
echo ""
echo "--- 現在の<body>タグを確認 ---"
grep -n "<body" "$TARGET" || echo "(bodyタグが見つかりません)"
echo ""
echo "--- so-static-landing が既に存在するか確認 ---"
if grep -q "so-static-landing" "$TARGET"; then
    echo "⚠ すでに挿入済みです。"
    echo "  一度削除してから再実行してください:"
    echo "    cp ${TARGET}.bak $TARGET"
    exit 0
else
    echo "→ まだ未挿入。挿入します。"
fi

# ── Pythonで挿入 ─────────────────────────────────────────
python3 << 'PYEOF'
import re, sys

TARGET = "public/index.html"

with open(TARGET, "r", encoding="utf-8") as f:
    content = f.read()

# <body> タグの場所を探す（属性があっても対応）
body_match = re.search(r'<body[^>]*>', content)
if not body_match:
    print("✗ <body>タグが見つかりません。")
    print("  index.html の内容を確認してください。")
    sys.exit(1)

print(f"→ <body>タグを {body_match.start()} 文字目で発見")
print(f"→ タグ内容: {body_match.group()}")

# 挿入するHTML
STATIC_CONTENT = """
<!-- ================================================================ -->
<!-- ★ SEO静的コンテンツ（クローラー向け）                            -->
<!-- JSが読み込まれると非表示になる。ここは開発者がコンテンツを書く場所 -->
<!-- ================================================================ -->
<div id="so-static-landing" style="font-family:'Noto Sans JP',sans-serif;max-width:900px;margin:0 auto;padding:24px 20px 0;">

  <!-- ① サイト説明（h1 + 最初の200文字が最重要） -->
  <section style="margin-bottom:28px;">
    <h1 style="font-size:1.4rem;font-weight:800;color:#111;line-height:1.5;margin-bottom:14px;">
      StudyOrange（スタディオレンジ）<br>
      小中高生が解説を投稿・共有できる無料の勉強投稿サイト
    </h1>
    <p style="font-size:.95rem;line-height:1.85;color:#333;margin-bottom:10px;">
      StudyOrangeは、小学生・中学生・高校生が
      <strong>数学・英語・国語・理科・社会などの解説を自分で投稿・共有できる
      無料の勉強投稿サイト</strong>です。
      「塾なしで勉強したい」「自分の解説を誰かに読んでほしい」
      そんな生徒のために作りました。
    </p>
    <p style="font-size:.95rem;line-height:1.85;color:#333;">
      他の人の解説を読んで学んだり、自分の理解をアウトプットしたり。
      広告なし・登録無料・スマホ対応です。
    </p>
  </section>

  <!-- ② 学年別ナビ（内部リンク） -->
  <section style="margin-bottom:24px;">
    <h2 style="font-size:1rem;font-weight:700;color:#f97316;margin-bottom:10px;">
      学年から探す
    </h2>
    <div style="display:flex;gap:10px;flex-wrap:wrap;">
      <a href="/high/"
         style="padding:8px 20px;background:#dbeafe;color:#1d4ed8;
                border-radius:20px;font-weight:700;font-size:.88rem;text-decoration:none;">
        高校生の解説
      </a>
      <a href="/junior/"
         style="padding:8px 20px;background:#dcfce7;color:#166534;
                border-radius:20px;font-weight:700;font-size:.88rem;text-decoration:none;">
        中学生の解説
      </a>
      <a href="/elementary/"
         style="padding:8px 20px;background:#fef9c3;color:#854d0e;
                border-radius:20px;font-weight:700;font-size:.88rem;text-decoration:none;">
        小学生の解説
      </a>
    </div>
  </section>

  <!-- ③ 科目別リンク（内部リンク） -->
  <section style="margin-bottom:24px;">
    <h2 style="font-size:1rem;font-weight:700;color:#f97316;margin-bottom:10px;">
      科目から探す
    </h2>
    <div style="display:flex;gap:8px;flex-wrap:wrap;">
      <a href="/high/math/"
         style="padding:6px 14px;border:1.5px solid #e5e7eb;border-radius:20px;font-size:.82rem;color:#555;text-decoration:none;">
        高校数学
      </a>
      <a href="/high/english/"
         style="padding:6px 14px;border:1.5px solid #e5e7eb;border-radius:20px;font-size:.82rem;color:#555;text-decoration:none;">
        高校英語
      </a>
      <a href="/high/japanese/"
         style="padding:6px 14px;border:1.5px solid #e5e7eb;border-radius:20px;font-size:.82rem;color:#555;text-decoration:none;">
        高校国語
      </a>
      <a href="/high/physics/"
         style="padding:6px 14px;border:1.5px solid #e5e7eb;border-radius:20px;font-size:.82rem;color:#555;text-decoration:none;">
        物理
      </a>
      <a href="/high/chemistry/"
         style="padding:6px 14px;border:1.5px solid #e5e7eb;border-radius:20px;font-size:.82rem;color:#555;text-decoration:none;">
        化学
      </a>
      <a href="/junior/math/"
         style="padding:6px 14px;border:1.5px solid #e5e7eb;border-radius:20px;font-size:.82rem;color:#555;text-decoration:none;">
        中学数学
      </a>
      <a href="/junior/english/"
         style="padding:6px 14px;border:1.5px solid #e5e7eb;border-radius:20px;font-size:.82rem;color:#555;text-decoration:none;">
        中学英語
      </a>
      <a href="/junior/japanese/"
         style="padding:6px 14px;border:1.5px solid #e5e7eb;border-radius:20px;font-size:.82rem;color:#555;text-decoration:none;">
        中学国語
      </a>
      <a href="/elementary/arithmetic/"
         style="padding:6px 14px;border:1.5px solid #e5e7eb;border-radius:20px;font-size:.82rem;color:#555;text-decoration:none;">
        算数
      </a>
    </div>
  </section>

  <!-- ④ 投稿一覧への導線 -->
  <section style="margin-bottom:28px;">
    <a href="/post/"
       style="display:inline-flex;align-items:center;gap:8px;
              padding:12px 24px;background:#f97316;color:#fff;
              border-radius:12px;font-weight:700;font-size:.9rem;text-decoration:none;">
      解説の投稿一覧を見る →
    </a>
  </section>

  <!-- ⑤ 科目別コンテンツ（ここを開発者が埋める → SEOの核心） -->
  <section style="margin-bottom:32px;">
    <h2 style="font-size:1rem;font-weight:700;color:#f97316;margin-bottom:16px;">
      科目別の勉強ガイド
    </h2>

    <article style="margin-bottom:16px;padding:16px;background:#f9fafb;border-radius:12px;">
      <h3 style="font-size:.95rem;font-weight:700;color:#111;margin-bottom:8px;">
        数学の解説を探す
      </h3>
      <p style="font-size:.85rem;line-height:1.75;color:#555;">
        <!-- ここに数学の勉強法・コツを200文字以上で書く -->
        ここに数学の解説・勉強のポイントを書いてください。
      </p>
      <a href="/high/math/" style="font-size:.82rem;color:#f97316;">
        高校数学の解説一覧 →
      </a>
    </article>

    <article style="margin-bottom:16px;padding:16px;background:#f9fafb;border-radius:12px;">
      <h3 style="font-size:.95rem;font-weight:700;color:#111;margin-bottom:8px;">
        英語の解説を探す
      </h3>
      <p style="font-size:.85rem;line-height:1.75;color:#555;">
        <!-- ここに英語の勉強法・コツを200文字以上で書く -->
        ここに英語の解説・勉強のポイントを書いてください。
      </p>
      <a href="/high/english/" style="font-size:.82rem;color:#f97316;">
        高校英語の解説一覧 →
      </a>
    </article>

    <article style="margin-bottom:16px;padding:16px;background:#f9fafb;border-radius:12px;">
      <h3 style="font-size:.95rem;font-weight:700;color:#111;margin-bottom:8px;">
        国語の解説を探す
      </h3>
      <p style="font-size:.85rem;line-height:1.75;color:#555;">
        <!-- ここに国語の勉強法・コツを200文字以上で書く -->
        ここに国語の解説・勉強のポイントを書いてください。
      </p>
      <a href="/high/japanese/" style="font-size:.82rem;color:#f97316;">
        高校国語の解説一覧 →
      </a>
    </article>

  </section>

</div>

<!-- ★ JSが読み込まれたら静的コンテンツを非表示にする -->
<script>
  document.addEventListener("DOMContentLoaded", function () {
    var el = document.getElementById("so-static-landing");
    if (el) el.style.display = "none";
  });
</script>
"""

# <body>タグの直後に挿入
insert_pos = body_match.end()
new_content = content[:insert_pos] + "\n" + STATIC_CONTENT + content[insert_pos:]

with open(TARGET, "w", encoding="utf-8") as f:
    f.write(new_content)

print(f"✓ 挿入完了: {TARGET}")
print(f"  挿入前: {len(content)} 文字")
print(f"  挿入後: {len(new_content)} 文字")
print(f"  差分:   +{len(new_content) - len(content)} 文字")
PYEOF

# ── 結果確認 ─────────────────────────────────────────────
echo ""
echo "--- 挿入後の確認 ---"
if grep -q "so-static-landing" "$TARGET"; then
    echo "✓ so-static-landing が確認できました"
    echo ""
    echo "--- 挿入された最初の10行 ---"
    grep -A 10 "so-static-landing" "$TARGET" | head -12
else
    echo "✗ 挿入失敗。バックアップから復元します:"
    cp "${TARGET}.bak" "$TARGET"
    echo "  復元完了: $TARGET"
    exit 1
fi

echo ""
echo "============================================"
echo "  次のステップ:"
echo "  1. index.html の <!-- ここに〜 --> の部分に"
echo "     各科目の説明を200文字以上で書く"
echo "  2. firebase deploy --only hosting"
echo "============================================"
