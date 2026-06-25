#!/usr/bin/env python3
"""
シェアモーダル コピー文・UI改善パッチ
使い方: python3 patch_share5.py
"""
import os, shutil, sys

TARGET = os.path.expanduser('~/skyseed/public/edit.html')

if not os.path.exists(TARGET):
    print(f'❌ ファイルが見つかりません: {TARGET}')
    sys.exit(1)

shutil.copy2(TARGET, TARGET + '.bak_share5')
print(f'✅ バックアップ作成: {TARGET}.bak_share5')

with open(TARGET, 'r', encoding='utf-8') as f:
    html = f.read()

errors = []

# ── 1. シェアボタンの色をオレンジ→青グラデに変更 ──────────────────
OLD_BTN_COLOR = 'style="background:linear-gradient(135deg,#FF6F00,#FF8F00);color:#fff;"'
NEW_BTN_COLOR = 'style="background:linear-gradient(135deg,#1d4ed8,#3b82f6);color:#fff;"'

if OLD_BTN_COLOR in html:
    html = html.replace(OLD_BTN_COLOR, NEW_BTN_COLOR, 1)
    print('✅ [1/3] シェアボタン 青グラデに変更完了')
else:
    errors.append('❌ [1/3] シェアボタンのスタイルが見つかりません')

# ── 2. コピー文のテキストを truncate → 改行表示に変更 ──────────────
OLD_COPY_EL = '<div id="share-copy-text" class="text-xs text-orange-500 font-bold mt-0.5 truncate"></div>'
NEW_COPY_EL = '<div id="share-copy-text" class="text-xs text-orange-500 font-bold mt-1 leading-snug"></div>'

if OLD_COPY_EL in html:
    html = html.replace(OLD_COPY_EL, NEW_COPY_EL, 1)
    print('✅ [2/3] コピー文 改行表示に変更完了')
else:
    errors.append('❌ [2/3] share-copy-text要素が見つかりません')

# ── 3. コピー文の内容を「見てもらおう」→ 見た人が押したくなる文に変更 ──
OLD_COPIES = '''const _SHARE_COPIES = [
    '神まとめ','完璧な解説','神解説','永久保存版','天才的な解説',
    '最強のまとめ','絶対わかる解説','神ノート','保存版の解説',
    '奇跡の解説','わかりやすすぎる解説','伝説の解説',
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

    const titleEl = document.getElementById('share-post-title');
    if (titleEl) titleEl.textContent = _sharePostTitle;

    const copy = _getRandomCopy();
    const copyEl = document.getElementById('share-copy-text');
    if (copyEl) {
        copyEl.textContent = _shareAuthorName + 'さんの' + copy + '、他の人にも見てもらおう！';
        copyEl.dataset.copy = copy;
    }'''

NEW_COPIES = '''// コピー文: [投稿者名 + prefix, シェア文テンプレート]
// {name}=投稿者名, {title}=投稿タイトル
const _SHARE_COPIES = [
    { modal: '{name}の完璧な解説書を\\n見て天才になろう！',   share: '📚 {name}の完璧な解説書\\n「{title}」\\nこれ見たら絶対わかる！\\n#StudyOrange #勉強' },
    { modal: '{name}の神解説で\\nサクッと理解しよう！',       share: '📚 {name}の神解説\\n「{title}」\\nサクッと理解できちゃう👀\\n#StudyOrange #勉強' },
    { modal: '{name}の永久保存版解説、\\n今すぐチェック！',   share: '📚 永久保存版\\n「{title}」by {name}\\n受験生は絶対見て🔥\\n#StudyOrange #勉強' },
    { modal: '{name}のわかりやすすぎる\\n解説を見てみよう！', share: '📚 わかりやすすぎ注意\\n「{title}」by {name}\\nStudyOrangeで公開中！\\n#StudyOrange #勉強' },
    { modal: '{name}の天才的な解説で\\n苦手を克服しよう！',   share: '📚 {name}の天才的な解説\\n「{title}」\\n苦手な人ほど見てほしい✨\\n#StudyOrange #勉強' },
    { modal: '{name}の神ノートが\\n今すぐ読める！',           share: '📚 神ノート公開中\\n「{title}」by {name}\\nStudyOrangeで今すぐ読める！\\n#StudyOrange #勉強' },
    { modal: '{name}の最強まとめで\\n一気に理解しよう！',     share: '📚 最強まとめ\\n「{title}」by {name}\\n一気に理解できる解説🎯\\n#StudyOrange #勉強' },
    { modal: '{name}の伝説の解説、\\n見ないと損するよ！',     share: '📚 伝説の解説\\n「{title}」by {name}\\n見ないと絶対損する😤\\n#StudyOrange #勉強' },
];

function _getRandomCopy() {
    return _SHARE_COPIES[Math.floor(Math.random() * _SHARE_COPIES.length)];
}

function _fillTemplate(template, name, title) {
    return template.replace(/\{name\}/g, name).replace(/\{title\}/g, title);
}

function _getShareText(authorName, copyObj, title) {
    return _fillTemplate(copyObj.share, authorName, title);
}

window.openShareModal = (postId, title) => {
    _sharePostId = postId;
    _sharePostTitle = title || '無題の投稿';
    _shareAuthorName = (currentUser && currentUser.displayName) ? currentUser.displayName : 'あなた';

    const titleEl = document.getElementById('share-post-title');
    if (titleEl) titleEl.textContent = _sharePostTitle;

    const copyObj = _getRandomCopy();
    const copyEl = document.getElementById('share-copy-text');
    if (copyEl) {
        // 改行コードを<br>に変換して表示
        copyEl.innerHTML = _fillTemplate(copyObj.modal, _shareAuthorName, _sharePostTitle).replace(/\\n/g, '<br>');
        copyEl.dataset.copyIdx = _SHARE_COPIES.indexOf(copyObj);
    }'''

if OLD_COPIES in html:
    html = html.replace(OLD_COPIES, NEW_COPIES, 1)
    print('✅ [3/3] コピー文 更新完了')
else:
    errors.append('❌ [3/3] コピー文JSが見つかりません')

# ── 4. _getCurrentShareText も合わせて更新 ──────────────────────────
OLD_GET = '''function _getCurrentShareText() {
    const copyEl = document.getElementById('share-copy-text');
    const copy = (copyEl && copyEl.dataset.copy) ? copyEl.dataset.copy : _getRandomCopy();
    return _getShareText(_shareAuthorName, copy, _sharePostTitle);
}'''

NEW_GET = '''function _getCurrentShareText() {
    const copyEl = document.getElementById('share-copy-text');
    const idx = copyEl ? parseInt(copyEl.dataset.copyIdx) : -1;
    const copyObj = (!isNaN(idx) && idx >= 0 && _SHARE_COPIES[idx]) ? _SHARE_COPIES[idx] : _getRandomCopy();
    return _getShareText(_shareAuthorName, copyObj, _sharePostTitle);
}'''

if OLD_GET in html:
    html = html.replace(OLD_GET, NEW_GET, 1)
    print('✅ [4/4] _getCurrentShareText 更新完了')
else:
    errors.append('❌ [4/4] _getCurrentShareText が見つかりません')

if errors:
    print('\n--- エラー ---')
    for e in errors: print(e)
    shutil.copy2(TARGET + '.bak_share5', TARGET)
    print('⚠️  元に戻しました')
    sys.exit(1)

with open(TARGET, 'w', encoding='utf-8') as f:
    f.write(html)

print('\n🎉 パッチ適用完了！デプロイしてね:')
print('  cd ~/skyseed && firebase deploy --only hosting')
