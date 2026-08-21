#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
public/articles/posts.json を元に、public/articles.html の記事一覧を
静的HTMLとして書き出すスクリプト（最終修正版）。

■ 今回の修正点
    前回の修正版は、gridの正しい閉じタグ </div> を div の開閉カウントで
    検出できるようになったが、既に壊れた articles.html には
    「gridの閉じタグより後、</body>より前」に、どのdivにも属さない
    宙に浮いた古い <a class="card">...</a> の残骸が大量に残っており、
    それをそのまま素通りさせてしまっていた。
    今回は、grid閉じタグの直後から </body> の直前までを丸ごと削除し、
    新しいカード一覧だけが残るようにする。

■ 使い方（Cloud Shell上で。posts.jsonを更新した後は毎回これを実行する）
    cd ~/skyseed
    python3 build_articles.py

■ 前提
    - public/articles.html が存在すること
    - public/articles/posts.json が存在すること
    - articles.html に </body> タグがあること
"""

import json
import html
import re
from pathlib import Path

ARTICLES_HTML = Path("public/articles.html")
POSTS_JSON = Path("public/articles/posts.json")

GRID_OPEN_RE = re.compile(r'<div class="grid" id="grid">')


def build_card_html(post: dict) -> str:
    slug = post["slug"]
    title = html.escape(post["title"])
    desc = html.escape(post.get("description", ""))
    tags = post.get("tags", [])
    tags_html = "".join(f'<span>{html.escape(t)}</span>' for t in tags)
    return (
        f'<a class="card" href="./articles/{slug}.html">'
        f'<h2>{title}</h2>'
        f'<p>{desc}</p>'
        f'<div class="tags">{tags_html}</div>'
        f'</a>'
    )


def find_matching_close(html_text: str, open_tag_end: int) -> int:
    """
    open_tag_end（<div ...> の直後の位置）から、div の開閉をカウントして
    対応する閉じタグ </div> の開始位置を返す。
    """
    depth = 1
    tag_re = re.compile(r'<div[ >]|</div>')
    for m in tag_re.finditer(html_text, open_tag_end):
        if m.group().startswith("<div"):
            depth += 1
        else:
            depth -= 1
            if depth == 0:
                return m.start()
    raise ValueError("対応する </div> が見つかりませんでした。HTMLが壊れている可能性があります。")


def main():
    if not POSTS_JSON.exists():
        print(f"エラー: {POSTS_JSON} が見つかりません。")
        return
    if not ARTICLES_HTML.exists():
        print(f"エラー: {ARTICLES_HTML} が見つかりません。")
        return

    posts = json.loads(POSTS_JSON.read_text(encoding="utf-8"))
    cards_html = "\n".join(build_card_html(p) for p in posts)

    html_text = ARTICLES_HTML.read_text(encoding="utf-8")

    m = GRID_OPEN_RE.search(html_text)
    if not m:
        print('エラー: <div class="grid" id="grid"> が見つかりません。')
        return

    open_tag_end = m.end()
    close_start = find_matching_close(html_text, open_tag_end)
    close_end = close_start + len("</div>")

    # </body> の位置を探す。無ければ </html>、それも無ければファイル末尾。
    body_close_idx = html_text.find("</body>")
    if body_close_idx == -1:
        body_close_idx = html_text.find("</html>")
    if body_close_idx == -1:
        body_close_idx = len(html_text)

    # grid閉じタグの直後～</body>直前は、壊れた残骸ごと丸ごと捨てて再構築する
    new_html = (
        html_text[:open_tag_end]
        + "\n" + cards_html + "\n"
        + html_text[close_start:close_end]
        + "\n\n"
        + html_text[body_close_idx:]
    )

    # #loading の行が残っていれば削除（静的化のため不要）
    new_html = "\n".join(
        line for line in new_html.splitlines()
        if 'id="loading"' not in line
    )

    ARTICLES_HTML.write_text(new_html, encoding="utf-8")
    print(f"完了: {len(posts)}件の記事カードを articles.html に反映しました（壊れた残骸も除去済み）。")


if __name__ == "__main__":
    main()