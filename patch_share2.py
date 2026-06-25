#!/usr/bin/env python3
"""
シェア機能 スコープ修正パッチ
使い方: python3 patch_share2.py
"""
import os, shutil, sys

TARGET = os.path.expanduser('~/skyseed/public/edit.html')

if not os.path.exists(TARGET):
    print(f'❌ ファイルが見つかりません: {TARGET}')
    sys.exit(1)

shutil.copy2(TARGET, TARGET + '.bak_share2')
print(f'✅ バックアップ作成: {TARGET}.bak_share2')

with open(TARGET, 'r', encoding='utf-8') as f:
    html = f.read()

# 問題: const _newRef が try{} ブロック内にあるため外からアクセスできない
# 修正: try{}の前に let _newRef を宣言しておく

OLD = "const _newRef = await addDoc(collection(db,'artifacts',APP_ROOM_ID,'public','data','problems'),"
NEW = "_newRef = await addDoc(collection(db,'artifacts',APP_ROOM_ID,'public','data','problems'),"

# _newRef の let 宣言を try の直前に挿入する
# try{ の前にある "btn.textContent='AI審査中...';" の直後あたりに let _newRef=null; を追加

OLD_BTN = "btn.disabled=true;btn.textContent='AI審査中...';"
NEW_BTN = "btn.disabled=true;btn.textContent='AI審査中...';let _newRef=null;"

errors = []

if OLD_BTN in html:
    html = html.replace(OLD_BTN, NEW_BTN, 1)
    print('✅ [1/2] let _newRef=null 宣言を追加')
else:
    errors.append("❌ [1/2] 'AI審査中' の箇所が見つかりません")

if OLD in html:
    html = html.replace(OLD, NEW, 1)
    print('✅ [2/2] const _newRef → _newRef に変更（let宣言に統一）')
else:
    errors.append("❌ [2/2] _newRef の addDoc 行が見つかりません")

if errors:
    print('\n--- エラー ---')
    for e in errors: print(e)
    shutil.copy2(TARGET + '.bak_share2', TARGET)
    print('⚠️  元に戻しました')
    sys.exit(1)

with open(TARGET, 'w', encoding='utf-8') as f:
    f.write(html)

print('\n🎉 修正完了！デプロイしてね:')
print('  cd ~/skyseed && firebase deploy --only hosting')
