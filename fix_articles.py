#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
public/articles/ フォルダ内の全記事HTMLに対して、以下を一括で行うスクリプト。
1. canonical / og:url / json-ld url の "/blog/" を "/articles/" に置換
2. 見た目のパンくずリスト（nav）を <article> の直前に挿入
3. パンくずリストのJSON-LD構造化データを <head> 内に追加

■ 使い方（Cloud Shell上で）
    cd ~/skyseed   ← リポジトリのルート（firebase.json がある場所）
    python3 fix_articles.py

■ 前提
    - public/articles/posts.json が存在すること
    - public/articles/{slug}.html が存在すること
    - サイトのベースURLは https://skyseed-7ea9c.web.app を想定（違う場合は BASE_URL を変更）
"""

import json
import re
from pathlib import Path

BASE_URL = "https://skyseed-7ea9c.web.app"
ARTICLES_DIR = Path("public/articles")
POSTS_JSON = ARTICLES_DIR / "posts.json"


def build_breadcrumb_nav(title: str, slug: str) -> str:
    """見た目のパンくずHTMLを生成"""
    return f'''<nav aria-label="パンくずリスト" style="max-width:760px;margin:0 auto;padding:16px 24px 0;font-size:.82rem;color:#999;">
  <a href="/" style="color:#999;text-decoration:none;">ホーム</a>
  <span style="margin:0 6px;">&gt;</span>
  <a href="/articles.html" style="color:#999;text-decoration:none;">ブログ一覧</a>
  <span style="margin:0 6px;">&gt;</span>
  <span style="color:#555;">{title}</span>
</nav>
'''


def build_breadcrumb_jsonld(title: str, slug: str) -> str:
    """クローラー向けJSON-LD BreadcrumbListを生成"""
    data = {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "ホーム", "item": f"{BASE_URL}/"},
            {"@type": "ListItem", "position": 2, "name": "ブログ一覧", "item": f"{BASE_URL}/articles.html"},
            {"@type": "ListItem", "position": 3, "name": title, "item": f"{BASE_URL}/articles/{slug}.html"},
        ],
    }
    return f'<script type="application/ld+json">\n{json.dumps(data, ensure_ascii=False, indent=2)}\n</script>\n'


def process_file(path: Path, title: str, slug: str) -> bool:
    html = path.read_text(encoding="utf-8")
    original = html

    # 1. /blog/ -> /articles/ のURL置換（canonical, og:url, json-ld内のurl）
    html = html.replace("/blog/" + slug, "/articles/" + slug)

    # すでにパンくずが挿入済みならスキップ（再実行対策）
    if 'aria-label="パンくずリスト"' in html:
        print(f"  skip (already has breadcrumb): {path.name}")
    else:
        # 2. 既存のBreadcrumbList用JSON-LDが元からある場合は残しつつ追記でもよいが、
        #    ここでは新しいJSON-LDを</head>直前に追加する
        jsonld = build_breadcrumb_jsonld(title, slug)
        if "</head>" in html:
            html = html.replace("</head>", jsonld + "</head>", 1)
        else:
            html = jsonld + html

        # 3. 見た目のパンくずを <article> の直前に挿入
        nav = build_breadcrumb_nav(title, slug)
        if "<article>" in html:
            html = html.replace("<article>", nav + "<article>", 1)
        elif "<body>" in html:
            html = html.replace("<body>", "<body>\n" + nav, 1)
        else:
            html = nav + html

    if html != original:
        path.write_text(html, encoding="utf-8")
        return True
    return False


def main():
    if not POSTS_JSON.exists():
        print(f"エラー: {POSTS_JSON} が見つかりません。パスを確認してください。")
        return

    posts = json.loads(POSTS_JSON.read_text(encoding="utf-8"))
    updated, missing = 0, []

    for post in posts:
        slug = post["slug"]
        title = post["title"]
        file_path = ARTICLES_DIR / f"{slug}.html"
        if not file_path.exists():
            missing.append(slug)
            continue
        changed = process_file(file_path, title, slug)
        if changed:
            updated += 1
            print(f"✓ updated: {slug}.html")

    print(f"\n完了: {updated}件を更新しました。")
    if missing:
        print(f"\n注意: 以下 {len(missing)}件は posts.json にあるが articles/ フォルダに見つかりませんでした。")
        for s in missing:
            print(f"  - {s}.html")


if __name__ == "__main__":
    main()
