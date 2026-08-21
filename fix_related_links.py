#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
各記事HTML内の「関連記事」リンク（class="related" 内の <a>）を、
posts.json のタイトルと突き合わせて正しい /articles/{slug}.html に
一括修正するスクリプト。

想定しているバグ例:
  <a href="/post/なぜ小さな成功体験が自信につながるのか">なぜ小さな成功体験が自信につながるのか</a>
  <a href="/blog/chiisana-seikoutaiken-jishin">なぜ小さな成功体験が自信につながるのか</a>
     ↓ 修正後
  <a href="/articles/chiisana-seikoutaiken-jishin.html">なぜ小さな成功体験が自信につながるのか</a>

■ 使い方（Cloud Shell上で）
    cd ~/skyseed   ← firebase.json があるリポジトリのルート
    python3 fix_related_links.py

■ 前提
    - public/articles/posts.json が存在すること
    - 各記事HTML内に <div class="related"> ... </div> ブロックがあり、
      その中に <a href="...">タイトル文字列</a> が並んでいること
"""

import json
import re
from pathlib import Path

ARTICLES_DIR = Path("public/articles")
POSTS_JSON = ARTICLES_DIR / "posts.json"

# <div class="related"> ... </div> ブロックを抽出する正規表現
RELATED_BLOCK_RE = re.compile(r'(<div class="related">)(.*?)(</div>)', re.DOTALL)
# ブロック内の個々の <a href="...">タイトル</a> を抽出する正規表現
LINK_RE = re.compile(r'<a\s+href="([^"]*)">([^<]*)</a>')


def build_title_to_slug(posts) -> dict:
    """記事タイトル → slug の対応表を作る"""
    return {p["title"].strip(): p["slug"] for p in posts}


def fix_related_block(block_html: str, title_to_slug: dict, current_file_title: str, log: list) -> str:
    def replace_link(m):
        old_href, text = m.group(1), m.group(2)
        text_clean = text.strip()
        slug = title_to_slug.get(text_clean)
        if slug is None:
            log.append(f"    ⚠ タイトル一致なし（手動確認要）: 「{text_clean}」 (元href: {old_href})")
            return m.group(0)  # 変更しない
        new_href = f"/articles/{slug}.html"
        if new_href != old_href:
            log.append(f"    修正: 「{text_clean}」 {old_href} → {new_href}")
        return f'<a href="{new_href}">{text}</a>'

    return LINK_RE.sub(replace_link, block_html)


def process_file(path: Path, title_to_slug: dict) -> bool:
    html = path.read_text(encoding="utf-8")
    original = html
    log = []

    def replace_block(m):
        opening, inner, closing = m.group(1), m.group(2), m.group(3)
        fixed_inner = fix_related_block(inner, title_to_slug, path.stem, log)
        return opening + fixed_inner + closing

    html = RELATED_BLOCK_RE.sub(replace_block, html)

    if log:
        print(f"  {path.name}")
        for line in log:
            print(line)

    if html != original:
        path.write_text(html, encoding="utf-8")
        return True
    return False


def main():
    if not POSTS_JSON.exists():
        print(f"エラー: {POSTS_JSON} が見つかりません。")
        return

    posts = json.loads(POSTS_JSON.read_text(encoding="utf-8"))
    title_to_slug = build_title_to_slug(posts)

    html_files = sorted(ARTICLES_DIR.glob("*.html"))
    updated = 0

    for path in html_files:
        if path.name == "posts.json":
            continue
        changed = process_file(path, title_to_slug)
        if changed:
            updated += 1

    print(f"\n完了: {updated} 件のファイルで関連記事リンクを修正しました。")
    print("「タイトル一致なし」と出たものは posts.json に該当タイトルが無いため、手動確認が必要です。")


if __name__ == "__main__":
    main()
