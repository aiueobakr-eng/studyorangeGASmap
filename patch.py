#!/usr/bin/env python3
"""
StudyOrange Plus index.html パッチスクリプト
修正内容:
  1. モジュールスクリプト内の重複コードブロックを除去
  2. 文字列リテラル内の生改行（SyntaxError）を \n に変換
  3. let activeVariantMenu の2重宣言を除去
  4. 最下部 IIFE をモジュール内に移動し、独立 <script> を削除
"""

import re
import sys

INPUT  = "index.html"
OUTPUT = "index_fixed.html"

# ---- ファイル読み込み ----
with open(INPUT, "r", encoding="utf-8") as f:
    src = f.read()

original_len = len(src)
print(f"[1] 読み込み完了: {original_len} 文字")


# ============================================================
# FIX 1: 文字列リテラル内の生改行を \n に置換
#   該当箇所: text: '🤖 AI羊より\n' (実際は生改行になっている)
# ============================================================
# シングルクォート文字列内の生改行を検出して修正
def fix_raw_newlines_in_strings(text):
    """シングルクォート文字列内の生改行を \\n に置換"""
    result = []
    in_sq = False   # single quote string
    in_dq = False   # double quote string
    in_tq = False   # template literal
    i = 0
    while i < len(text):
        c = text[i]
        # テンプレートリテラルは生改行OK → スキップ
        if c == '`' and not in_sq and not in_dq:
            in_tq = not in_tq
            result.append(c)
            i += 1
            continue
        if in_tq:
            result.append(c)
            i += 1
            continue
        # シングルクォート開閉
        if c == "'" and not in_dq and not in_tq:
            if in_sq and i > 0 and text[i-1] != '\\':
                in_sq = False
            elif not in_sq:
                in_sq = True
            result.append(c)
            i += 1
            continue
        # ダブルクォート開閉
        if c == '"' and not in_sq and not in_tq:
            if in_dq and i > 0 and text[i-1] != '\\':
                in_dq = False
            elif not in_dq:
                in_dq = True
            result.append(c)
            i += 1
            continue
        # 生改行の処理
        if c == '\n' and (in_sq or in_dq):
            result.append('\\n')
            i += 1
            continue
        result.append(c)
        i += 1
    return ''.join(result)

src = fix_raw_newlines_in_strings(src)
print(f"[2] 文字列内生改行修正完了")


# ============================================================
# FIX 2: モジュールスクリプト内の重複コードブロック除去
#   重複の開始マーカー: 2回目の window.openAdminModal = () => {
# ============================================================
MARKER = "window.openAdminModal = () => {"
first  = src.find(MARKER)
second = src.find(MARKER, first + len(MARKER))

if second == -1:
    print(f"[3] 重複マーカー未検出 → スキップ")
else:
    # 2回目の MARKER から </script> (type=module) の手前までを除去
    # 正確には: 2回目の開始から "}\n\n// ★ 非モジュール" or "</script>" の直前まで
    # モジュール末尾を探す: \nwindow.addEventListener('popstate' の2回目
    POPSTATE = "window.addEventListener('popstate'"
    ps1 = src.find(POPSTATE)
    ps2 = src.find(POPSTATE, ps1 + len(POPSTATE))

    if ps2 == -1:
        print(f"[3] popstate 2回目未検出 → openAdminModal 基準で除去")
        # openAdminModal の2回目からモジュール閉じタグの直前まで除去
        module_close = src.find("</script>", second)
        # モジュール閉じタグの前の PWA バナー等を残すため
        # 実際には </script> の前の }); \n を探す
        dup_end = src.rfind("\n});\n", second, module_close) + len("\n});\n")
        src = src[:second] + src[dup_end:]
        print(f"[3] 重複ブロック除去完了 (openAdminModal基準)")
    else:
        # popstate の2回目の後ろ（});  まで）を重複末尾とする
        dup_end_candidate = src.find("\n});\n", ps2)
        if dup_end_candidate == -1:
            dup_end_candidate = src.find("});\n", ps2) + len("});\n")
        else:
            dup_end_candidate += len("\n});\n")
        src = src[:second] + src[dup_end_candidate:]
        print(f"[3] 重複ブロック除去完了 (popstate基準, 削除文字数: {dup_end_candidate - second})")


# ============================================================
# FIX 3: let activeVariantMenu の2重宣言除去
# ============================================================
AM_DECL = "let activeVariantMenu = null;"
pos1 = src.find(AM_DECL)
pos2 = src.find(AM_DECL, pos1 + len(AM_DECL))
if pos2 != -1:
    src = src[:pos2] + src[pos2 + len(AM_DECL):]
    print(f"[4] activeVariantMenu 2重宣言除去完了")
else:
    print(f"[4] activeVariantMenu 2重宣言なし → スキップ")


# ============================================================
# FIX 4: 最下部の独立 <script>(IIFE)</script> をモジュール内に移動
#
# 手順:
#   A) 独立 <script> ブロックを抽出
#   B) type="module" の </script> 直前に挿入
#   C) 元の独立 <script> ブロックを削除
# ============================================================

# 独立 <script> ブロックを特定
# (comment-thread-modal の下にある <script>(function(){...})();</script>)
IIFE_START_MARKER = "<script>\n(function() {"
iife_start = src.find(IIFE_START_MARKER)

if iife_start == -1:
    # バリエーション
    IIFE_START_MARKER = "<script>\n(function(){"
    iife_start = src.find(IIFE_START_MARKER)

if iife_start == -1:
    print(f"[5] IIFE <script> 未検出 → スキップ")
else:
    # 対応する </script> を探す
    iife_end = src.find("</script>", iife_start)
    iife_end += len("</script>")

    iife_block_with_tags = src[iife_start:iife_end]

    # <script> タグを除いた中身だけ取り出す
    inner_start = iife_block_with_tags.find(">") + 1
    inner_end   = iife_block_with_tags.rfind("</script>")
    iife_inner  = iife_block_with_tags[inner_start:inner_end]

    # type="module" スクリプトの </script> を探す
    # → iife_start より前にある最後の </script>
    module_close_pos = src.rfind("</script>", 0, iife_start)

    if module_close_pos == -1:
        print(f"[5] モジュール </script> 未検出 → スキップ")
    else:
        # モジュール閉じタグの直前に IIFE 中身を挿入
        insert_pos = module_close_pos  # </script> の直前

        # まず IIFE の独立タグを削除してから挿入
        src_without_iife = src[:iife_start] + src[iife_end:]

        # </script> 位置を再計算（削除分ずれる）
        new_module_close = src_without_iife.rfind("</script>", 0, iife_start)

        src = (
            src_without_iife[:new_module_close]
            + "\n\n// ★ コメントスレッド (元: 独立scriptブロック)\n"
            + iife_inner
            + "\n"
            + src_without_iife[new_module_close:]
        )
        print(f"[5] IIFE をモジュール内に移動完了")


# ============================================================
# FIX 5: 残留する重複 document.addEventListener('click' の除去
#   同一スコープ内に複数の click リスナーが重複している場合
# ============================================================
# これは動作上は問題ないが、念のためチェックのみ
CLICK_MARKER = "document.addEventListener('click', (e) => {"
count = src.count(CLICK_MARKER)
if count > 3:
    print(f"[6] click リスナーが {count} 箇所（重複の可能性あり）→ 要確認")
else:
    print(f"[6] click リスナー: {count} 箇所（正常範囲）")


# ============================================================
# FIX 6: window.openCommentThread の2重定義除去
# ============================================================
OCT_MARKER = "window.openCommentThread = function("
oct1 = src.find(OCT_MARKER)
oct2 = src.find(OCT_MARKER, oct1 + len(OCT_MARKER))
if oct2 != -1:
    # 2回目の定義ブロックを除去（次の window. または }); まで）
    # IIFE 内なので }); で終わる
    oct_end = src.find("\n  window.closeCommentThread", oct2)
    if oct_end == -1:
        print(f"[7] openCommentThread 2重定義あり → 手動確認必要")
    else:
        src = src[:oct2] + src[oct_end:]
        print(f"[7] openCommentThread 2重定義除去完了")
else:
    print(f"[7] openCommentThread 2重定義なし → スキップ")


# ============================================================
# 書き出し
# ============================================================
with open(OUTPUT, "w", encoding="utf-8") as f:
    f.write(src)

new_len = len(src)
print(f"\n✅ 完了: {OUTPUT}")
print(f"   元サイズ: {original_len:,} 文字")
print(f"   新サイズ: {new_len:,} 文字")
print(f"   削減量:   {original_len - new_len:,} 文字")