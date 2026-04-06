const fs = require('fs');
const TARGET = '/home/kakinnaccomaitake/skyseed/public/index.html';
let html = fs.readFileSync(TARGET, 'utf8');

// 1. renderComments を正規表現で丸ごと置換
const oldPattern = /function renderComments\(\) \{[\s\S]*?try \{ renderMathInElement[\s\S]*?\} catch\(e\) \{\}\s*\}/;

if (!oldPattern.test(html)) {
  console.error('❌ renderComments が見つかりません');
  process.exit(1);
}

const newRenderComments = `function renderComments() {
    const container = document.getElementById('detail-answers-container');
    if (!container) return;
    if (!allCommentsCache || allCommentsCache.length === 0) {
        container.innerHTML = '<div class="text-center py-4 text-gray-400 text-xs">まだコメントがありません</div>';
        return;
    }
    container.innerHTML = allCommentsCache.map(comment => {
        const replyCount = allCommentsCache.filter(c => String(c.replyToId) === String(comment.id)).length;
        const verifiedBadge = comment.isAdmin ? '<i class="fa-solid fa-circle-check text-blue-500 ml-1 text-xs"></i>' : '';
        const deleteBtn = isAdmin ? \`<button onclick="event.stopPropagation();deleteComment('\${currentDetailPostId}','\${comment.id}')" class="text-red-400 hover:text-red-600 transition-colors"><i class="fa-solid fa-trash text-xs"></i></button>\` : '';
        const moderationBtn = isAdmin ? \`<button onclick="event.stopPropagation();openModerationModal('\${comment.authorId}','\${comment.authorName}')" class="text-yellow-500 hover:text-yellow-600 transition-colors"><i class="fa-solid fa-triangle-exclamation text-xs"></i></button>\` : '';
        const reportBtn = !isGuestMode ? \`<button onclick="event.stopPropagation();openReportModal('comment','\${comment.id}','\${currentDetailPostId}')" class="text-gray-400 hover:text-red-500 transition-colors"><i class="fa-solid fa-flag text-xs"></i></button>\` : '';
        const replyLabel = comment.replyTo ? \`<span class="text-xs text-gray-400">返信先: <span class="text-blue-400">@\${escHtml(comment.replyTo)}</span>さん</span>\` : '';

        return \`<div class="border-b border-gray-100 px-4 py-3 hover:bg-gray-50 transition-colors cursor-pointer" onclick="openCommentThread('\${comment.id}')">
          <div class="flex gap-3">
            <div onclick="event.stopPropagation();openProfileModal('\${comment.authorId}')" class="w-9 h-9 rounded-full bg-gray-200 flex items-center justify-center text-sm font-bold cursor-pointer hover:bg-gray-300 flex-shrink-0">\${escHtml(comment.authorName?.[0]||'?')}</div>
            <div class="flex-1 min-w-0">
              <div class="flex items-center justify-between gap-1">
                <div class="flex items-center gap-1 flex-wrap">
                  <span onclick="event.stopPropagation();openProfileModal('\${comment.authorId}')" class="font-bold text-sm text-gray-900 cursor-pointer hover:underline">\${escHtml(comment.authorName)}\${verifiedBadge}</span>
                  <span class="text-xs text-gray-400">\${formatDate(comment.timestamp)}</span>
                </div>
                <div class="flex items-center gap-2">\${reportBtn}\${moderationBtn}\${deleteBtn}</div>
              </div>
              \${replyLabel}
              <p class="text-sm text-gray-900 whitespace-pre-wrap mt-1 leading-relaxed">\${escHtml(comment.text)}</p>
              <div class="flex items-center gap-6 mt-2">
                <button onclick="event.stopPropagation();openCommentThread('\${comment.id}')" class="flex items-center gap-1.5 text-gray-400 hover:text-blue-500 transition-colors group">
                  <div class="w-7 h-7 rounded-full flex items-center justify-center group-hover:bg-blue-50"><i class="fa-regular fa-comment text-sm"></i></div>
                  \${replyCount > 0 ? \`<span class="text-xs">\${replyCount}</span>\` : ''}
                </button>
                <button onclick="event.stopPropagation();shareComment('\${comment.id}')" class="flex items-center gap-1.5 text-gray-400 hover:text-green-500 transition-colors group">
                  <div class="w-7 h-7 rounded-full flex items-center justify-center group-hover:bg-green-50"><i class="fa-solid fa-arrow-up-from-bracket text-sm"></i></div>
                </button>
              </div>
            </div>
          </div>
        </div>\`;
    }).join('');
    try { renderMathInElement(container, { delimiters: [{ left: '$', right: '$', display: false }] }); } catch(e) {}
}`;

html = html.replace(oldPattern, newRenderComments);
console.log('✅ renderComments をTwitter風に変更');

// 2. モーダルとJSを </body> 直前に追加（重複チェックあり）
if (html.includes('id="comment-thread-modal"')) {
  console.log('⚠️ モーダルはすでに存在するのでスキップ');
} else {
  const injection = `
<div id="comment-thread-modal" class="fixed inset-0 z-[100] bg-white flex-col hidden">
  <div class="flex items-center gap-3 px-4 py-3 border-b border-gray-200 sticky top-0 bg-white z-10">
    <button onclick="closeCommentThread()" class="w-9 h-9 flex items-center justify-center rounded-full hover:bg-gray-100 transition-colors">
      <i class="fa-solid fa-arrow-left text-gray-700"></i>
    </button>
    <span class="font-bold text-gray-900">スレッド</span>
  </div>
  <div id="thread-content" class="flex-1 overflow-y-auto pb-24"></div>
  <div class="border-t border-gray-200 bg-white p-3 flex items-center gap-3 fixed bottom-0 left-0 right-0">
    <div id="thread-user-avatar" class="w-9 h-9 rounded-full bg-orange-200 flex items-center justify-center text-sm font-bold text-orange-700 flex-shrink-0">?</div>
    <textarea id="thread-reply-input" rows="1" placeholder="返信をポスト..." class="flex-1 py-2 px-3 rounded-full bg-gray-100 border-none focus:ring-2 focus:ring-blue-200 outline-none text-sm resize-none"></textarea>
    <button id="thread-submit-btn" onclick="submitThreadReply()" class="bg-blue-500 text-white px-4 py-2 rounded-full text-sm font-bold disabled:opacity-40 hover:bg-blue-600 transition-colors">返信</button>
  </div>
</div>

<script>
(function() {
  var _replyToId = null;
  var _replyToName = null;

  window.openCommentThread = function(commentId) {
    var comment = allCommentsCache.find(function(c) { return String(c.id) === String(commentId); });
    if (!comment) return;
    _replyToId = commentId;
    _replyToName = comment.authorName;

    var replies = allCommentsCache.filter(function(c) { return String(c.replyToId) === String(commentId); });
    var modal = document.getElementById('comment-thread-modal');
    var avatar = document.getElementById('thread-user-avatar');
    if (avatar && currentUser) avatar.textContent = currentUser.displayName?.[0] || '?';

    var vb = comment.isAdmin ? '<i class="fa-solid fa-circle-check text-blue-500 ml-1 text-xs"></i>' : '';
    var mainHtml = '<div class="px-4 py-4 border-b border-gray-200">'
      + '<div class="flex gap-3">'
      + '<div onclick="openProfileModal(\\'' + comment.authorId + '\\')" class="w-10 h-10 rounded-full bg-gray-200 flex items-center justify-center font-bold cursor-pointer hover:bg-gray-300 flex-shrink-0">' + escHtml(comment.authorName?.[0]||'?') + '</div>'
      + '<div class="flex-1">'
      + '<div class="font-bold text-gray-900">' + escHtml(comment.authorName) + vb + '</div>'
      + '<div class="text-xs text-gray-400 mb-2">' + formatDate(comment.timestamp) + '</div>'
      + '<p class="text-sm text-gray-900 whitespace-pre-wrap leading-relaxed">' + escHtml(comment.text) + '</p>'
      + '</div></div></div>';

    var repliesHtml = '';
    if (replies.length === 0) {
      repliesHtml = '<div class="text-center py-10 text-gray-400 text-sm">まだ返信はありません<br><span class="text-xs">最初に返信してみましょう</span></div>';
    } else {
      repliesHtml = replies.map(function(r) {
        var rv = r.isAdmin ? '<i class="fa-solid fa-circle-check text-blue-500 ml-1 text-xs"></i>' : '';
        return '<div class="px-4 py-3 border-b border-gray-100 hover:bg-gray-50">'
          + '<div class="flex gap-3">'
          + '<div onclick="openProfileModal(\\'' + r.authorId + '\\')" class="w-9 h-9 rounded-full bg-gray-200 flex items-center justify-center text-sm font-bold cursor-pointer hover:bg-gray-300 flex-shrink-0">' + escHtml(r.authorName?.[0]||'?') + '</div>'
          + '<div class="flex-1">'
          + '<div class="flex items-center gap-1"><span class="font-bold text-sm text-gray-900">' + escHtml(r.authorName) + rv + '</span><span class="text-xs text-gray-400">' + formatDate(r.timestamp) + '</span></div>'
          + '<div class="text-xs text-gray-400 mb-1">返信先: <span class="text-blue-400">@' + escHtml(comment.authorName) + '</span>さん</div>'
          + '<p class="text-sm text-gray-900 whitespace-pre-wrap leading-relaxed">' + escHtml(r.text) + '</p>'
          + '</div></div></div>';
      }).join('');
    }

    document.getElementById('thread-content').innerHTML = mainHtml + repliesHtml;
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    document.body.style.overflow = 'hidden';
    setTimeout(function() { document.getElementById('thread-reply-input')?.focus(); }, 100);
  };

  window.closeCommentThread = function() {
    var modal = document.getElementById('comment-thread-modal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    document.body.style.overflow = '';
    var ri = document.getElementById('thread-reply-input');
    if (ri) ri.value = '';
    _replyToId = null;
    _replyToName = null;
  };

  window.shareComment = function(commentId) {
    var url = window.location.pathname + '?post=' + currentDetailPostId + '&comment=' + commentId;
    if (navigator.share) { navigator.share({ url: url }); }
    else { navigator.clipboard.writeText(url).then(function() { showToast('URLをコピーしました', 'success'); }); }
  };

  window.submitThreadReply = async function() {
    if (isGuestMode) { showLoginRequired('返信にはログインが必要です'); return; }
    var input = document.getElementById('thread-reply-input');
    var text = input?.value?.trim();
    if (!text || !_replyToId || !currentDetailPostId) return;

    var btn = document.getElementById('thread-submit-btn');
    btn.disabled = true;

    try {
      await addDoc(collection(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'comments_' + currentDetailPostId), {
        text: text,
        authorName: currentUser.displayName,
        authorId: currentUser.uid,
        isAdmin: isAdmin,
        likes: 0,
        timestamp: serverTimestamp(),
        replyTo: _replyToName,
        replyToId: _replyToId,
      });
      try {
        var today = new Date().toISOString().slice(0, 10);
        var clRef = doc(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'daily_comment_limits', currentUser.uid);
        var clSnap = await getDoc(clRef);
        var clData = clSnap.exists() ? clSnap.data() : null;
        var cnt = (clData && clData.date === today) ? (clData.count || 0) : 0;
        await setDoc(clRef, { date: today, count: cnt + 1, uid: currentUser.uid }, { merge: false });
      } catch(e) {}

      input.value = '';
      showToast('返信しました', 'success');

      if (text.startsWith('@ai')) {
        var aiQuestion = text.replace(/^@ai\s*/i, '').trim();
        if (aiQuestion) {
          var aiTitle = document.querySelector('#detail-content h1')?.textContent?.trim() || '';
          var aiBody = document.getElementById('detail-content-text')?.innerText?.trim()?.substring(0, 500) || '';
          showToast('🤖 AI が考え中...', 'info');
          try {
            var aiRes = await fetch('https://script.google.com/macros/s/AKfycbyXSPFqWFeB2RN-4dVI2hdF8w9hfn504XHwq8YV3QlaLEkIi_kiZrUZ28SHPmKHfgJg2w/exec', {
              method: 'POST',
              body: JSON.stringify({ action: 'aiChat', context: 'タイトル: "' + aiTitle + '"\\n本文: "' + aiBody + '"', question: aiQuestion }),
            });
            var aiData = await aiRes.json();
            if (aiData.error) throw new Error(aiData.message);
            await addDoc(collection(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'comments_' + currentDetailPostId), {
              text: '🤖 AI羊より\n' + aiData.result,
              authorName: 'AI羊', authorId: 'ai-bot', isAdmin: false,
              likes: 0, timestamp: serverTimestamp(),
              replyTo: currentUser.displayName, replyToId: _replyToId,
            });
            showToast('🤖 AI が返信しました', 'success');
          } catch(e) { showToast('AI応答エラー: ' + e.message, 'error'); }
        }
      }

      var savedId = _replyToId;
      closeCommentThread();
      setTimeout(function() { openCommentThread(savedId); }, 300);

    } catch(e) {
      showToast('返信失敗: ' + e.message, 'error');
    } finally {
      btn.disabled = false;
    }
  };
})();
</script>
`;

  const bodyIdx = html.lastIndexOf('</body>');
  if (bodyIdx === -1) { console.error('❌ </body> が見つかりません'); process.exit(1); }
  html = html.slice(0, bodyIdx) + injection + html.slice(bodyIdx);
  console.log('✅ スレッドモーダルとJSを追加');
}

fs.writeFileSync(TARGET + '.bak_clean', html);
fs.writeFileSync(TARGET, html);
console.log('\n🎉 完了！次: cd ~/skyseed && firebase deploy --only hosting');