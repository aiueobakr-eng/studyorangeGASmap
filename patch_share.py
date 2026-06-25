#!/usr/bin/env python3
"""
StudyOrange edit.html シェア機能パッチスクリプト
使い方: python3 patch_share.py
"""
import os, shutil, sys

TARGET = os.path.expanduser('~/skyseed/public/edit.html')

if not os.path.exists(TARGET):
    print(f'❌ ファイルが見つかりません: {TARGET}')
    sys.exit(1)

# バックアップ
backup = TARGET + '.bak_share'
shutil.copy2(TARGET, backup)
print(f'✅ バックアップ作成: {backup}')

with open(TARGET, 'r', encoding='utf-8') as f:
    html = f.read()

# ── 1. シェアモーダル HTML（</body>直前に挿入） ──────────────────────
SHARE_MODAL_HTML = '''
<!-- ★ シェアモーダル -->
<div id="share-modal" class="fixed inset-0 z-[200] bg-black/60 hidden items-end justify-center backdrop-blur-sm" onclick="if(event.target===this)closeShareModal()">
  <div class="bg-white w-full max-w-lg rounded-t-3xl shadow-2xl animate-slide-up" style="padding-bottom:env(safe-area-inset-bottom,16px)">
    <div class="flex justify-center pt-3 pb-1">
      <div class="w-10 h-1 bg-gray-200 rounded-full"></div>
    </div>
    <div class="px-6 pt-3 pb-4 border-b border-gray-100">
      <div class="flex items-center gap-3">
        <div class="w-10 h-10 bg-orange-100 rounded-full flex items-center justify-center flex-shrink-0">
          <i class="fa-solid fa-share-nodes text-orange-500"></i>
        </div>
        <div>
          <div class="font-bold text-gray-900 text-base">投稿を共有する</div>
          <div class="text-xs text-gray-400 mt-0.5">シェアして学習の輪を広げよう！</div>
        </div>
        <button onclick="closeShareModal()" class="ml-auto text-gray-400 hover:text-gray-600 w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-100">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>
    </div>
    <div class="mx-6 mt-4 mb-3 bg-orange-50 border border-orange-100 rounded-2xl px-4 py-3 flex items-center gap-3">
      <img src="/icon.png" alt="" class="w-8 h-8 rounded-full flex-shrink-0">
      <div class="min-w-0">
        <div id="share-post-title" class="font-bold text-gray-800 text-sm truncate"></div>
        <div class="text-[11px] text-orange-500 font-bold mt-0.5">StudyOrange</div>
      </div>
    </div>
    <div class="px-6 pb-2 grid grid-cols-3 gap-3">
      <button onclick="shareToX()" class="flex flex-col items-center gap-2 py-4 bg-black hover:bg-gray-900 active:scale-95 rounded-2xl transition-all shadow-sm">
        <svg class="w-6 h-6 fill-white" viewBox="0 0 24 24"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.744l7.73-8.835L1.254 2.25H8.08l4.253 5.622zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>
        <span class="text-white text-xs font-bold">X (Twitter)</span>
      </button>
      <button onclick="shareToLINE()" class="flex flex-col items-center gap-2 py-4 rounded-2xl transition-all shadow-sm active:scale-95" style="background:#06C755;">
        <svg class="w-6 h-6 fill-white" viewBox="0 0 24 24"><path d="M19.365 9.863c.349 0 .63.285.63.631 0 .345-.281.63-.63.63H17.61v1.125h1.755c.349 0 .63.283.63.63 0 .344-.281.629-.63.629h-2.386c-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63h2.386c.346 0 .627.285.627.63 0 .349-.281.63-.63.63H17.61v1.125h1.755zm-3.855 3.016c0 .27-.174.51-.432.596-.064.021-.133.031-.199.031-.211 0-.391-.09-.51-.25l-2.443-3.317v2.94c0 .344-.279.629-.631.629-.346 0-.626-.285-.626-.629V8.108c0-.27.173-.51.43-.595.065-.022.134-.032.199-.032.211 0 .391.09.51.25l2.444 3.317V8.108c0-.345.282-.63.631-.63.345 0 .627.285.627.63v4.771zm-5.741 0c0 .344-.282.629-.631.629-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63.346 0 .628.285.628.63v4.771zm-2.466.629H4.917c-.345 0-.63-.285-.63-.629V8.108c0-.345.285-.63.63-.63.348 0 .63.285.63.63v4.141h1.756c.348 0 .629.283.629.63 0 .344-.282.629-.629.629M24 10.314C24 4.943 18.615.572 12 .572S0 4.943 0 10.314c0 4.811 4.27 8.842 10.035 9.608.391.082.923.258 1.058.59.12.301.079.766.038 1.08l-.164 1.02c-.045.301-.24 1.186 1.049.645 1.291-.539 6.916-4.078 9.436-6.975C23.176 14.393 24 12.458 24 10.314"/></svg>
        <span class="text-white text-xs font-bold">LINE</span>
      </button>
      <button id="copy-link-btn" onclick="copyPostLink()" class="flex flex-col items-center gap-2 py-4 bg-gray-100 hover:bg-gray-200 active:scale-95 rounded-2xl transition-all shadow-sm">
        <i class="fa-solid fa-link text-gray-600 text-xl"></i>
        <span class="text-gray-700 text-xs font-bold">リンクをコピー</span>
      </button>
    </div>
    <div class="px-6 pt-1 pb-6">
      <button onclick="closeShareModal()" class="w-full py-3 text-gray-400 text-sm font-bold hover:text-gray-600 hover:bg-gray-50 rounded-xl transition-colors">
        スキップ
      </button>
    </div>
  </div>
</div>
'''

# ── 2. シェア関連JS（</script>直前、モジュール内の closePostForm 定義の直前に挿入） ──
SHARE_JS = '''
// === ★ シェア機能 ===
let _sharePostId = null;
let _sharePostTitle = '';

window.openShareModal = (postId, title) => {
    _sharePostId = postId;
    _sharePostTitle = title || '無題の投稿';
    const el = document.getElementById('share-post-title');
    if (el) el.textContent = _sharePostTitle;
    const modal = document.getElementById('share-modal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    // コピーボタンをリセット
    const btn = document.getElementById('copy-link-btn');
    if (btn) btn.innerHTML = '<i class="fa-solid fa-link text-gray-600 text-xl"></i><span class="text-gray-700 text-xs font-bold">リンクをコピー</span>';
};

window.closeShareModal = () => {
    const modal = document.getElementById('share-modal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    window.location.href = '/post/';
};

function _getShareUrl(postId) {
    // postIdをパーセントエンコードしてXでもリンクとして認識されるようにする
    return 'https://skyseed-7ea9c.web.app/post/' + encodeURIComponent(postId);
}

window.shareToX = () => {
    const shareUrl = _getShareUrl(_sharePostId);
    const text = encodeURIComponent('📚 「' + _sharePostTitle + '」\\nStudyOrangeで解説を投稿しました！\\n#StudyOrange #勉強');
    const encodedUrl = encodeURIComponent(shareUrl);
    window.open('https://twitter.com/intent/tweet?text=' + text + '&url=' + encodedUrl, '_blank');
};

window.shareToLINE = () => {
    const shareUrl = _getShareUrl(_sharePostId);
    window.open('https://social-plugins.line.me/lineit/share?url=' + encodeURIComponent(shareUrl), '_blank');
};

window.copyPostLink = async () => {
    const url = _getShareUrl(_sharePostId);
    const btn = document.getElementById('copy-link-btn');
    try {
        await navigator.clipboard.writeText(url);
    } catch {
        const ta = document.createElement('textarea');
        ta.value = url;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
    }
    if (btn) {
        btn.innerHTML = '<i class="fa-solid fa-check text-green-500 text-xl"></i><span class="text-green-600 text-xs font-bold">コピーしました！</span>';
        btn.classList.add('bg-green-50');
        btn.classList.remove('bg-gray-100');
        setTimeout(() => {
            btn.innerHTML = '<i class="fa-solid fa-link text-gray-600 text-xl"></i><span class="text-gray-700 text-xs font-bold">リンクをコピー</span>';
            btn.classList.remove('bg-green-50');
            btn.classList.add('bg-gray-100');
        }, 2000);
    }
};

'''

# ── 3. submitPost内の addDoc 部分を修正 ──────────────────────────────
OLD_ADDOC = """await addDoc(collection(db,'artifacts',APP_ROOM_ID,'public','data','problems'),
                {...baseData,images:selectedImages,authorId:currentUser.uid,authorName:currentUser.displayName,
                 authorLang:navigator.language,authorRegion:guessRegion(),isAdmin,adminRank:5,likes:0,timestamp:serverTimestamp()});
            showToast('投稿しました','success');"""

NEW_ADDOC = """const _newRef = await addDoc(collection(db,'artifacts',APP_ROOM_ID,'public','data','problems'),
                {...baseData,images:selectedImages,authorId:currentUser.uid,authorName:currentUser.displayName,
                 authorLang:navigator.language,authorRegion:guessRegion(),isAdmin,adminRank:5,likes:0,timestamp:serverTimestamp()});
            showToast('投稿しました 🎉','success');"""

OLD_CLEARDRAFT = """        clearDraft();closePostForm();"""
NEW_CLEARDRAFT = """        clearDraft();openShareModal(_newRef.id, text);"""

# ── パッチ適用 ──────────────────────────────────────────────────────

errors = []

# 1. シェアモーダルHTML
if '</body>' in html:
    html = html.replace('</body>', SHARE_MODAL_HTML + '</body>', 1)
    print('✅ [1/4] シェアモーダルHTML 挿入完了')
else:
    errors.append('❌ [1/4] </body> が見つかりません')

# 2. シェアJS（closePostForm定義の直前に挿入）
JS_ANCHOR = "// === パネル / 閉じる ==="
if JS_ANCHOR in html:
    html = html.replace(JS_ANCHOR, SHARE_JS + JS_ANCHOR, 1)
    print('✅ [2/4] シェア関連JS 挿入完了')
else:
    errors.append('❌ [2/4] JSの挿入位置 "// === パネル / 閉じる ===" が見つかりません')

# 3. addDoc を変数で受けるように変更
if OLD_ADDOC in html:
    html = html.replace(OLD_ADDOC, NEW_ADDOC, 1)
    print('✅ [3/4] addDoc → _newRef 変更完了')
else:
    errors.append('❌ [3/4] addDoc の対象箇所が見つかりません（既に変更済みか内容が変わっている可能性）')

# 4. clearDraft();closePostForm() → openShareModal に変更
if OLD_CLEARDRAFT in html:
    html = html.replace(OLD_CLEARDRAFT, NEW_CLEARDRAFT, 1)
    print('✅ [4/4] clearDraft後の処理 変更完了')
else:
    errors.append('❌ [4/4] clearDraft();closePostForm(); の箇所が見つかりません')

# エラーがあれば表示してバックアップから復元
if errors:
    print('\n--- エラーが発生しました ---')
    for e in errors:
        print(e)
    shutil.copy2(backup, TARGET)
    print('\n⚠️  元のファイルに戻しました。手動で確認してください。')
    sys.exit(1)

# 書き込み
with open(TARGET, 'w', encoding='utf-8') as f:
    f.write(html)

print('\n🎉 パッチ適用完了！')
print('次のコマンドでデプロイ:')
print('  cd ~/skyseed && firebase deploy --only hosting')
