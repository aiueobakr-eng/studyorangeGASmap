#!/usr/bin/env python3
"""
シェアモーダル改善パッチ
- コピー文ランダム生成
- Web Share API対応（iOS/Androidはネイティブ共有シート）
- 「まとめてシェア」ボタン追加
使い方: python3 patch_share3.py
"""
import os, shutil, sys

TARGET = os.path.expanduser('~/skyseed/public/edit.html')

if not os.path.exists(TARGET):
    print(f'❌ ファイルが見つかりません: {TARGET}')
    sys.exit(1)

shutil.copy2(TARGET, TARGET + '.bak_share3')
print(f'✅ バックアップ作成: {TARGET}.bak_share3')

with open(TARGET, 'r', encoding='utf-8') as f:
    html = f.read()

errors = []

# ── 1. シェアモーダルHTMLを丸ごと差し替え ──────────────────────────
OLD_MODAL = '''<!-- ★ シェアモーダル -->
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
        また今度
      </button>
    </div>
  </div>
</div>'''

NEW_MODAL = '''<!-- ★ シェアモーダル -->
<div id="share-modal" class="fixed inset-0 z-[200] bg-black/60 hidden items-end justify-center backdrop-blur-sm" onclick="if(event.target===this)closeShareModal()">
  <div class="bg-white w-full max-w-lg rounded-t-3xl shadow-2xl animate-slide-up" style="padding-bottom:env(safe-area-inset-bottom,16px)">
    <!-- ハンドル -->
    <div class="flex justify-center pt-3 pb-1">
      <div class="w-10 h-1 bg-gray-200 rounded-full"></div>
    </div>
    <!-- ヘッダー -->
    <div class="px-6 pt-2 pb-3 border-b border-gray-100">
      <div class="flex items-center gap-3">
        <div class="w-10 h-10 bg-orange-100 rounded-full flex items-center justify-center flex-shrink-0">
          <i class="fa-solid fa-rocket text-orange-500"></i>
        </div>
        <div class="flex-1 min-w-0">
          <div class="font-bold text-gray-900 text-base">🎉 投稿完了！</div>
          <!-- ランダムコピー文 -->
          <div id="share-copy-text" class="text-xs text-orange-500 font-bold mt-0.5 truncate"></div>
        </div>
        <button onclick="closeShareModal()" class="text-gray-300 hover:text-gray-500 w-8 h-8 flex items-center justify-center rounded-full flex-shrink-0">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>
    </div>
    <!-- 投稿タイトルプレビュー -->
    <div class="mx-5 mt-3 mb-3 bg-orange-50 border border-orange-100 rounded-2xl px-4 py-3 flex items-center gap-3">
      <img src="/icon.png" alt="" class="w-8 h-8 rounded-full flex-shrink-0">
      <div class="min-w-0">
        <div id="share-post-title" class="font-bold text-gray-800 text-sm truncate"></div>
        <div class="text-[11px] text-orange-400 font-bold mt-0.5">StudyOrange</div>
      </div>
    </div>
    <!-- ★ まとめてシェアボタン（Web Share API） -->
    <div class="px-5 mb-3" id="web-share-btn-wrap">
      <button onclick="webShare()" class="w-full py-3.5 rounded-2xl font-bold text-sm flex items-center justify-center gap-2 active:scale-95 transition-all shadow-sm" style="background:linear-gradient(135deg,#FF6F00,#FF8F00);color:#fff;">
        <i class="fa-solid fa-share-nodes"></i> シェアする
      </button>
    </div>
    <!-- 個別シェアボタン -->
    <div class="px-5 pb-2 grid grid-cols-3 gap-2">
      <button onclick="shareToX()" class="flex flex-col items-center gap-2 py-3.5 bg-black hover:bg-gray-900 active:scale-95 rounded-2xl transition-all shadow-sm">
        <svg class="w-5 h-5 fill-white" viewBox="0 0 24 24"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.744l7.73-8.835L1.254 2.25H8.08l4.253 5.622zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>
        <span class="text-white text-[11px] font-bold">X</span>
      </button>
      <button onclick="shareToLINE()" class="flex flex-col items-center gap-2 py-3.5 rounded-2xl transition-all shadow-sm active:scale-95" style="background:#06C755;">
        <svg class="w-5 h-5 fill-white" viewBox="0 0 24 24"><path d="M19.365 9.863c.349 0 .63.285.63.631 0 .345-.281.63-.63.63H17.61v1.125h1.755c.349 0 .63.283.63.63 0 .344-.281.629-.63.629h-2.386c-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63h2.386c.346 0 .627.285.627.63 0 .349-.281.63-.63.63H17.61v1.125h1.755zm-3.855 3.016c0 .27-.174.51-.432.596-.064.021-.133.031-.199.031-.211 0-.391-.09-.51-.25l-2.443-3.317v2.94c0 .344-.279.629-.631.629-.346 0-.626-.285-.626-.629V8.108c0-.27.173-.51.43-.595.065-.022.134-.032.199-.032.211 0 .391.09.51.25l2.444 3.317V8.108c0-.345.282-.63.631-.63.345 0 .627.285.627.63v4.771zm-5.741 0c0 .344-.282.629-.631.629-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63.346 0 .628.285.628.63v4.771zm-2.466.629H4.917c-.345 0-.63-.285-.63-.629V8.108c0-.345.285-.63.63-.63.348 0 .63.285.63.63v4.141h1.756c.348 0 .629.283.629.63 0 .344-.282.629-.629.629M24 10.314C24 4.943 18.615.572 12 .572S0 4.943 0 10.314c0 4.811 4.27 8.842 10.035 9.608.391.082.923.258 1.058.59.12.301.079.766.038 1.08l-.164 1.02c-.045.301-.24 1.186 1.049.645 1.291-.539 6.916-4.078 9.436-6.975C23.176 14.393 24 12.458 24 10.314"/></svg>
        <span class="text-white text-[11px] font-bold">LINE</span>
      </button>
      <button id="copy-link-btn" onclick="copyPostLink()" class="flex flex-col items-center gap-2 py-3.5 bg-gray-100 hover:bg-gray-200 active:scale-95 rounded-2xl transition-all shadow-sm">
        <i class="fa-solid fa-link text-gray-600 text-lg"></i>
        <span class="text-gray-700 text-[11px] font-bold">リンクコピー</span>
      </button>
    </div>
    <!-- また今度 -->
    <div class="px-5 pt-1 pb-5">
      <button onclick="closeShareModal()" class="w-full py-2.5 text-gray-300 text-sm font-bold hover:text-gray-500 rounded-xl transition-colors">
        また今度
      </button>
    </div>
  </div>
</div>'''

if OLD_MODAL in html:
    html = html.replace(OLD_MODAL, NEW_MODAL, 1)
    print('✅ [1/2] シェアモーダルHTML 更新完了')
else:
    errors.append('❌ [1/2] シェアモーダルHTMLが見つかりません')

# ── 2. シェア関連JSを丸ごと差し替え ──────────────────────────────────
OLD_JS = '''// === ★ シェア機能 ===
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

NEW_JS = '''// === ★ シェア機能 ===
let _sharePostId = null;
let _sharePostTitle = '';
let _shareAuthorName = '';

// ランダムコピー文
const _SHARE_COPIES = [
    '神まとめ',
    '完璧な解説',
    '神解説',
    '永久保存版',
    '天才的な解説',
    '最強のまとめ',
    '絶対わかる解説',
    '神ノート',
    '保存版の解説',
    '奇跡の解説',
    'わかりやすすぎる解説',
    '伝説の解説',
];

function _getRandomCopy() {
    return _SHARE_COPIES[Math.floor(Math.random() * _SHARE_COPIES.length)];
}

function _getShareText(authorName, copy, title) {
    return authorName + 'さんの' + copy + '、他の人にも見てもらおう！\\n📚「' + title + '」\\n#StudyOrange #勉強';
}

window.openShareModal = (postId, title) => {
    _sharePostId = postId;
    _sharePostTitle = title || '無題の投稿';
    _shareAuthorName = (currentUser && currentUser.displayName) ? currentUser.displayName : 'あなた';

    // タイトル表示
    const titleEl = document.getElementById('share-post-title');
    if (titleEl) titleEl.textContent = _sharePostTitle;

    // ランダムコピー文
    const copyEl = document.getElementById('share-copy-text');
    if (copyEl) {
        const copy = _getRandomCopy();
        copyEl.textContent = _shareAuthorName + 'さんの' + copy + '、他の人にも見てもらおう！';
        copyEl.dataset.copy = copy;
    }

    // Web Share API非対応ならボタン非表示
    const wsWrap = document.getElementById('web-share-btn-wrap');
    if (wsWrap) wsWrap.style.display = navigator.share ? '' : 'none';

    // コピーボタンリセット
    const btn = document.getElementById('copy-link-btn');
    if (btn) btn.innerHTML = '<i class="fa-solid fa-link text-gray-600 text-lg"></i><span class="text-gray-700 text-[11px] font-bold">リンクコピー</span>';

    const modal = document.getElementById('share-modal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
};

window.closeShareModal = () => {
    const modal = document.getElementById('share-modal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    window.location.href = '/post/';
};

function _getShareUrl(postId) {
    return 'https://skyseed-7ea9c.web.app/post/' + encodeURIComponent(postId);
}

function _getCurrentShareText() {
    const copyEl = document.getElementById('share-copy-text');
    const copy = (copyEl && copyEl.dataset.copy) ? copyEl.dataset.copy : _getRandomCopy();
    return _getShareText(_shareAuthorName, copy, _sharePostTitle);
}

// ★ Web Share API（iOS/Androidはネイティブ共有シート）
window.webShare = async () => {
    if (!navigator.share) return;
    const shareUrl = _getShareUrl(_sharePostId);
    try {
        await navigator.share({
            title: 'StudyOrange',
            text: _getCurrentShareText(),
            url: shareUrl
        });
    } catch (e) {
        // キャンセルは無視
        if (e.name !== 'AbortError') showToast('シェアに失敗しました', 'error');
    }
};

window.shareToX = () => {
    const shareUrl = _getShareUrl(_sharePostId);
    const text = encodeURIComponent(_getCurrentShareText());
    const encodedUrl = encodeURIComponent(shareUrl);
    window.open('https://twitter.com/intent/tweet?text=' + text + '&url=' + encodedUrl, '_blank');
};

window.shareToLINE = () => {
    const shareUrl = _getShareUrl(_sharePostId);
    const text = encodeURIComponent(_getCurrentShareText());
    window.open('https://line.me/R/share?text=' + text + '%0A' + encodeURIComponent(shareUrl), '_blank');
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
        btn.innerHTML = '<i class="fa-solid fa-check text-green-500 text-lg"></i><span class="text-green-600 text-[11px] font-bold">コピー完了！</span>';
        btn.classList.add('bg-green-50');
        btn.classList.remove('bg-gray-100');
        setTimeout(() => {
            btn.innerHTML = '<i class="fa-solid fa-link text-gray-600 text-lg"></i><span class="text-gray-700 text-[11px] font-bold">リンクコピー</span>';
            btn.classList.remove('bg-green-50');
            btn.classList.add('bg-gray-100');
        }, 2000);
    }
};
'''

if OLD_JS in html:
    html = html.replace(OLD_JS, NEW_JS, 1)
    print('✅ [2/2] シェア関連JS 更新完了')
else:
    errors.append('❌ [2/2] シェア関連JSが見つかりません')

if errors:
    print('\n--- エラー ---')
    for e in errors: print(e)
    shutil.copy2(TARGET + '.bak_share3', TARGET)
    print('⚠️  元に戻しました')
    sys.exit(1)

with open(TARGET, 'w', encoding='utf-8') as f:
    f.write(html)

print('\n🎉 パッチ適用完了！デプロイしてね:')
print('  cd ~/skyseed && firebase deploy --only hosting')
