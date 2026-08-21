#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
public/articles/ フォルダ内のHTMLファイルを走査し、posts.json に
まだ載っていない記事（＝新しく追加したファイル）を自動検出して、
タイトル・説明文・タグをHTMLから読み取り posts.json に追記するスクリプト。

■ 使い方（Cloud Shell上で）
    cd ~/skyseed   ← firebase.json があるリポジトリのルート
    python3 sync_posts.py

    追記後は、一覧ページを再生成するために続けて:
    python3 build_articles.py
    を実行してください（まとめてやりたい場合は update_site.py を使ってください）。

■ どうやって情報を抽出しているか
    - title:       <title>タグの中身から「｜」「|」より前の部分、
                   なければ <h1> の中身を使う
    - description: <meta name="description" content="..."> から取得
    - tags:        <div class="tags"> 内の <a>タグのテキストを全部拾う
                   （記事フォーマットにtagsが無ければ空リストになる）
    - slug:        ファイル名（拡張子を除いた部分）をそのまま使う

■ 注意
    - 既に posts.json に同じ slug がある記事はスキップします（重複追加しない）
    - 自動抽出がうまくいかない記事があれば、実行後に posts.json を
      手動で軽く見直してください（特に description が長すぎる場合など）
"""

import json
import re
from pathlib import Path

ARTICLES_DIR = Path("public/articles")
POSTS_JSON = ARTICLES_DIR / "posts.json"

# 記事ではない、または誤って articles/ フォルダに紛れ込みやすいファイルの除外リスト
# ここに追加すれば、その slug（拡張子抜きのファイル名）は posts.json に自動追加されなくなる
EXCLUDED_SLUGS = {
    "index",       # ブログ一覧ページ自体が誤って articles/ に置かれた場合の対策
    "posts",       # posts.json 等を誤って .html 扱いしてしまうケースの保険
    "404",
    "template",
}


def extract_title(html: str) -> str:
    m = re.search(r"<title>(.*?)</title>", html, re.DOTALL)
    if m:
        raw = m.group(1).strip()
        # 「タイトル｜サイト名」のような形式ならサイト名部分を除く
        for sep in ["｜", "|"]:
            if sep in raw:
                return raw.split(sep)[0].strip()
        return raw
    m = re.search(r"<h1[^>]*>(.*?)</h1>", html, re.DOTALL)
    if m:
        return re.sub(r"<[^>]+>", "", m.group(1)).strip()
    return "（タイトル未設定）"


def extract_description(html: str) -> str:
    m = re.search(r'<meta\s+name="description"\s+content="([^"]*)"', html)
    if m:
        return m.group(1).strip()
    return ""


def extract_tags(html: str) -> list:
    m = re.search(r'<div class="tags">(.*?)</div>', html, re.DOTALL)
    if not m:
        return []
    block = m.group(1)
    tags = re.findall(r"<a[^>]*>([^<]*)</a>", block)
    return [t.strip() for t in tags if t.strip()]


def main():
    if not POSTS_JSON.exists():
        print(f"エラー: {POSTS_JSON} が見つかりません。空の [] で新規作成する場合は先に作ってください。")
        return

    posts = json.loads(POSTS_JSON.read_text(encoding="utf-8"))
    existing_slugs = {p["slug"] for p in posts}

    html_files = sorted(ARTICLES_DIR.glob("*.html"))
    added = []

    for path in html_files:
        slug = path.stem
        if slug in existing_slugs:
            continue  # 既にposts.jsonにある記事はスキップ
        if slug in EXCLUDED_SLUGS:
            print(f"  - スキップ（除外リスト）: {path.name}")
            continue

        html = path.read_text(encoding="utf-8")
        title = extract_title(html)
        description = extract_description(html)
        tags = extract_tags(html)

        new_post = {
            "slug": slug,
            "title": title,
            "description": description,
            "tags": tags,
        }
        posts.append(new_post)
        added.append(new_post)

    if not added:
        print("新規記事は見つかりませんでした。posts.jsonは変更していません。")
        return

    POSTS_JSON.write_text(
        json.dumps(posts, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    print(f"{len(added)}件の新規記事を posts.json に追加しました。\n")
    for p in added:
        print(f"  + {p['slug']}")
        print(f"      title: {p['title']}")
        print(f"      description: {p['description'][:40]}{'...' if len(p['description']) > 40 else ''}")
        print(f"      tags: {p['tags']}")
        print()

    print("次に以下を実行して一覧ページに反映してください:")
    print("  python3 build_articles.py")


if __name__ == "__main__":
    main()