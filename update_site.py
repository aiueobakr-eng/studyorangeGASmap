#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
記事を public/articles/ に置いた後、これ1本を実行するだけで
すべての処理をまとめて行うラッパースクリプト。

実行される処理（順番通り）:
  1. sync_posts.py        新規記事を検出して posts.json に追記
  2. fix_articles.py      全記事にパンくずリスト（見た目＋構造化データ）を追加
  3. fix_related_links.py 関連記事リンクのURLをタイトル照合で自動修正
  4. build_articles.py    articles.html の一覧を最新のposts.jsonで再生成

■ 使い方（Cloud Shell上で）
    cd ~/skyseed   ← firebase.json があるリポジトリのルート
    python3 update_site.py

■ 前提
    sync_posts.py / fix_articles.py / fix_related_links.py / build_articles.py
    が同じディレクトリ（リポジトリのルート）に置かれていること
"""

import subprocess
import sys
from pathlib import Path

SCRIPTS = [
    "sync_posts.py",
    "fix_articles.py",
    "fix_related_links.py",
    "build_articles.py",
]


def main():
    base = Path(__file__).parent

    for script in SCRIPTS:
        script_path = base / script
        if not script_path.exists():
            print(f"⚠ {script} が見つからないためスキップします。")
            continue

        print(f"\n{'='*50}")
        print(f"▶ {script} を実行中...")
        print("=" * 50)

        result = subprocess.run([sys.executable, str(script_path)])
        if result.returncode != 0:
            print(f"\n✗ {script} でエラーが発生しました。処理を中断します。")
            return

    print(f"\n{'='*50}")
    print("✓ すべての処理が完了しました。")
    print("=" * 50)
    print("\n動作確認をしてから firebase deploy でデプロイしてください。")


if __name__ == "__main__":
    main()
