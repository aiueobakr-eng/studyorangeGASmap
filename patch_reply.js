const fs = require('fs');
const TARGET = '/home/kakinnaccomaitake/skyseed/public/index.html';
let html = fs.readFileSync(TARGET, 'utf8');

function rep(old, next, label) {
  if (!html.includes(old)) { console.error('❌ 見つからない: ' + label); process.exit(1); }
  html = html.replace(old, next);
  console.log('✅ ' + label);
}

// 1. 返信ボタン＋replyTo表示をコメントカードに追加
rep(
  `const reportBtn = !isGuestMode ? \`<button onclick="openReportModal('comment', '\${comment.id}', '\${currentDetailPostId}')" class="text-red-500 hover:text-red-600 text-xs ml-auto"><i class="fa-solid fa-flag"></i></button>\` : '';
        return \`<div class="bg-white p-3 rounded-lg border border-gray-100"><div class="flex items-center gap-2 mb-2"><div onclick="openProfileModal('\${comment.authorId}')" class="w-6 h-6 rounded-full bg-gray-200 flex items-center justify-center text-xs font-bold cursor-pointer hover:bg-gray-300">\${escHtml(comment.authorName?.[0] || '?')}</div><span onclick="openProfileModal('\${comment.authorId}')" class="text-xs font-bold text-gray-700 cursor-pointer hover:text-orange-600">\${escHtml(comment.authorName)} \${verifiedBadge}</span><span class="text-[10px] text-gray-400">\${formatDate(comment.timestamp)}</span>\${moderationBtn}\${deleteBtn}\${reportBtn}</div><p class="text-sm text-gray-800 whitespace-pre-wrap">\${escHtml(comment.text)}</p></div>\`;`,
  `const reportBtn = !isGuestMode ? \`<button onclick="openReportModal('comment', '\${comment.id}', '\${currentDetailPostId}')" class="text-red-500 hover:text-red-600 text-xs ml-auto"><i class="fa-solid fa-flag"></i></button>\` : '';
        const replyBtn = !isGuestMode ? \`<button onclick="setReplyTo('\${comment.authorName.replace(/'/g,"\\\\'")}', '\${comment.id}')" class="text-blue-400 hover:text-blue-600 text-xs ml-1"><i class="fa-solid fa-comment-dots"></i></button>\` : '';
        const replyHeader = comment.replyTo ? \`<div class="text-[10px] text-orange-500 mb-1"><i class="fa-solid fa-reply mr-1"></i>\${escHtml(comment.replyTo)}への返信</div>\` : '';
        return \`<div class="bg-white p-3 rounded-lg border border-gray-100"><div class="flex items-center gap-2 mb-2"><div onclick="openProfileModal('\${comment.authorId}')" class="w-6 h-6 rounded-full bg-gray-200 flex items-center justify-center text-xs font-bold cursor-pointer hover:bg-gray-300">\${escHtml(comment.authorName?.[0] || '?')}</div><span onclick="openProfileModal('\${comment.authorId}')" class="text-xs font-bold text-gray-700 cursor-pointer hover:text-orange-600">\${escHtml(comment.authorName)} \${verifiedBadge}</span><span class="text-[10px] text-gray-400">\${formatDate(comment.timestamp)}</span>\${moderationBtn}\${deleteBtn}\${replyBtn}\${reportBtn}</div>\${replyHeader}<p class="text-sm text-gray-800 whitespace-pre-wrap">\${escHtml(comment.text)}</p></div>\`;`,
  'コメントカードに返信ボタン追加'
);

// 2. setReplyTo 関数を追加（deleteComment の直前に）
rep(
  `window.deleteComment = async (postId, commentId) => {`,
  `window.setReplyTo = (authorName, commentId) => {
  const input = document.getElementById('comment-input');
  if (!input) return;
  input.dataset.replyTo = authorName;
  input.dataset.replyCommentId = commentId;
  input.placeholder = authorName + ' への返信...';
  input.focus();
  input.value = '';
};

window.deleteComment = async (postId, commentId) => {`,
  'setReplyTo関数を追加'
);

// 3. 通常コメント投稿に replyTo を追加
rep(
  `await addDoc(collection(db, 'artifacts', APP_ROOM_ID, 'public', 'data', \`comments_\${postId}\`), { text, authorName: currentUser.displayName, authorId: currentUser.uid, isAdmin, likes: 0, timestamp: serverTimestamp() });`,
  `const replyToName = input.dataset.replyTo || null;
        await addDoc(collection(db, 'artifacts', APP_ROOM_ID, 'public', 'data', \`comments_\${postId}\`), { text, authorName: currentUser.displayName, authorId: currentUser.uid, isAdmin, likes: 0, timestamp: serverTimestamp(), ...(replyToName ? { replyTo: replyToName } : {}) });
        input.dataset.replyTo = ''; input.dataset.replyCommentId = ''; input.placeholder = 'コメントを入力... (@ai でAIと会話)';`,
  '通常コメントにreplyTo追加'
);

// 4. AI返信コメントに replyTo を追加
rep(
  `await addDoc(collection(db, 'artifacts', APP_ROOM_ID, 'public', 'data', \`comments_\${postId}\`), {
          text:       '🤖 AI羊より\\n' + aiData.result,
          authorName: 'AI羊',
          authorId:   'ai-bot',
          isAdmin:    false,
          likes:      0,
          timestamp:  serverTimestamp(),
        });`,
  `await addDoc(collection(db, 'artifacts', APP_ROOM_ID, 'public', 'data', \`comments_\${postId}\`), {
          text:       '🤖 AI羊より\\n' + aiData.result,
          authorName: 'AI羊',
          authorId:   'ai-bot',
          isAdmin:    false,
          likes:      0,
          timestamp:  serverTimestamp(),
          replyTo:    currentUser.displayName,
        });`,
  'AI返信にreplyTo追加'
);

fs.writeFileSync(TARGET + '.bak2', fs.readFileSync(TARGET));
fs.writeFileSync(TARGET, html);
console.log('\n🎉 全パッチ完了！');
console.log('次: firebase deploy --only hosting');