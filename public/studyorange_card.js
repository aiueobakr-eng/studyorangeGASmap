/* ============================================================
   createPostCard() 関数 置き換え用
   
   【上書き対象】
   元コードの以下の関数全体を丸ごとこれに置き換える：
   
   function createPostCard(post) { ... }
   
   ※ 機能（likePost / openDetail / openProfileModal / openModerationModal 等）
      は一切変えず、HTML構造とクラス名のみ変更。
   ============================================================ */

function createPostCard(post) {
  try {
    const div = document.createElement('div');
    div.id = `post-card-${post.id}`;
    // ★ so-card クラスを付与（既存の group クラスも残す）
    div.className = 'so-card group';
    div.onclick = () => openDetail(post.id);

    /* ── 著者名（エスケープ済み）── */
    const safeAuthorName = escHtml(post.authorName || '不明なユーザー').replace(/&#39;/g, "\\'");

    /* ── 公認バッジ ── */
    const verifiedBadge = post.isAdmin
      ? `<i class="fa-solid fa-circle-check text-blue-500 ml-1 text-xs"></i>`
      : '';

    /* ── 管理者用モデレーションボタン ── */
    const moderationBtn = isAdmin
      ? `<button onclick="event.stopPropagation(); openModerationModal('${post.authorId}', '${safeAuthorName}')" class="text-yellow-500 hover:text-yellow-600 text-xs ml-1"><i class="fa-solid fa-triangle-exclamation"></i></button>`
      : '';

    /* ── 偏差値 ── */
    const devVal = post.difficultyLevel === 'none'
      ? 0
      : (parseInt(post.deviationValue) || 50);
    // 65以上は琥珀色
    const isAmber = devVal > 0 && devVal >= 65;
    const devHtml = devVal === 0
      ? `<div class="so-card-dev"><span class="so-dev-num" style="color:#ccc;">∅</span></div>`
      : `<div class="so-card-dev">
           <div class="so-dev-tri${isAmber ? ' amber' : ''}"></div>
           <span class="so-dev-num${isAmber ? ' amber' : ''}">${devVal}</span>
         </div>`;

    /* ── いいね状態 ── */
    const isLiked = localStorage.getItem('liked_' + post.id) === 'true';
    const likedDot = isLiked ? 'liked' : '';
    const likedNum = isLiked ? 'liked' : '';

    /* ── タイプバッジ（PDF / 過去問 / 問題集）── グレー統一 ── */
    let typeBadgeHtml = '';
    if (post.postType === 'pdf_upload') {
      typeBadgeHtml = `<span class="so-type-badge">PDF</span>`;
    } else if (post.postType === 'past_exam') {
      typeBadgeHtml = `<span class="so-type-badge">過去問</span>`;
    } else if (post.postType === 'workbook') {
      typeBadgeHtml = `<span class="so-type-badge">問題集</span>`;
    }

    /* ── 学年＋スタイル 結合バッジ ── */
    const gradeClass = post.category === 'elementary' ? 'so-mb-elem'
                     : post.category === 'junior'     ? 'so-mb-jun'
                     : post.category === 'high'       ? 'so-mb-high'
                     : 'so-mb-univ';
    const gradeLabel = post.category === 'elementary' ? '小学生'
                     : post.category === 'junior'     ? '中学生'
                     : post.category === 'high'       ? '高校生'
                     : '応用';
    const styleLabel = post.style === 'discuss' ? '質問' : '解説';
    const metaBadgeHtml = `
      <div class="so-meta-badge ${gradeClass}">
        <span class="so-mb-grade">${gradeLabel}</span>
        <span class="so-mb-sep"></span>
        <span class="so-mb-style">${styleLabel}</span>
      </div>`;

    /* ── タイトル（非公開ロック表示は維持）── */
    const privateBadge = post.isPrivate
      ? `<span class="so-type-badge" style="background:#555;color:#fff;margin-right:3px;"><i class="fa-solid fa-lock" style="font-size:0.5rem;"></i> 非公開</span>`
      : '';

    /* ── 本文プレビュー（テキストのみ・60文字）── */
    let plainEx = String(post.explanation || '')
      .replace(/<[^>]*>/g, '')
      .replace(/\{\{image:\d+(?::size:\d+)?\}\}/g, '')
      .replace(/\{\{▲[^}]+\}\}/g, '')
      .replace(/\{\{page\d+\}\}/g, '')
      .replace(/\{\{icon[\s\S]*?\}\}/g, '')
      .replace(/\{\{[^}]+\}\}/g, '')
      .trim()
      .slice(0, 60);
    if (plainEx.length >= 60) plainEx += '…';

    /* ── ハッシュタグ（小さく表示）── */
    const hashtagsHtml = (post.tags && post.tags.length > 0)
      ? `<div style="display:flex;flex-wrap:wrap;gap:3px;margin-top:4px;padding-bottom:8px;">
           ${post.tags.map(t => `<span class="hashtag" style="font-size:0.6rem;" onclick="event.stopPropagation(); searchHashtag('${escHtml(t)}')">#${escHtml(t)}</span>`).join('')}
         </div>`
      : '';

    /* ── 問題集メタ情報 ── */
    const workbookMeta = post.workbookName
      ? `<div style="font-size:0.6rem;color:#aaa;margin-bottom:4px;"><i class="fa-solid fa-book" style="margin-right:2px;"></i>${escHtml(post.workbookName)}</div>`
      : '';

    /* ── カード組み立て ── */
    div.innerHTML = `
      <div class="so-card-body">
        ${typeBadgeHtml}
        ${metaBadgeHtml}
        <div class="so-card-title">
          ${privateBadge}${escHtml(post.text)}
        </div>
        ${workbookMeta}
        ${plainEx ? `<div class="so-card-preview">${plainEx}</div>` : ''}
        ${hashtagsHtml}
      </div>

      <div class="so-card-divider"></div>

      <div class="so-card-foot">
        <span
          class="so-card-author"
          onclick="event.stopPropagation(); openProfileModal('${post.authorId}')"
          style="cursor:pointer;"
        >${escHtml(post.authorName || '不明なユーザー')}${verifiedBadge}${moderationBtn}</span>

        ${devHtml}

        <button
          id="like-btn-${post.id}"
          class="so-like-btn"
          onclick="event.stopPropagation(); likePost('${post.id}')"
          ${isGuestMode ? 'style="opacity:0.5;cursor:not-allowed;"' : ''}
        >
          <div class="so-like-dot ${likedDot}"></div>
          <span id="like-count-${post.id}" class="so-like-num ${likedNum}">${post.likes || 0}</span>
        </button>
      </div>
    `;

    return div;

  } catch (e) {
    console.error('Error creating post card', e);
    const div = document.createElement('div');
    div.className = 'so-card';
    div.style.padding = '12px';
    div.style.color = '#e65c00';
    div.style.fontSize = '0.75rem';
    div.textContent = 'この投稿の表示中にエラーが発生しました。';
    return div;
  }
}

/* ============================================================
   updateLikeUI() 関数 — so-like-dot / so-like-num 対応版
   
   【上書き対象】
   元コードの updateLikeUI 関数全体をこれに置き換える
   ============================================================ */
const updateLikeUI = (id, liked) => {
  // タイムラインカードのいいねUI更新
  const btn = document.getElementById(`like-btn-${id}`);
  if (btn) {
    const dot = btn.querySelector('.so-like-dot');
    const num = document.getElementById(`like-count-${id}`);
    if (dot) dot.classList.toggle('liked', liked);
    if (num) {
      num.classList.toggle('liked', liked);
      const cur = parseInt(num.textContent) || 0;
      num.textContent = liked ? cur + 1 : Math.max(0, cur - 1);
    }
  }

  // 詳細画面のいいねUI更新（既存ロジックを維持）
  if (currentDetailPostId === id) {
    const db2 = document.getElementById('detail-like-btn');
    if (db2) {
      db2.querySelector('i').className = liked
        ? 'fa-solid fa-heart'
        : 'fa-regular fa-heart';
      db2.className = `flex items-center gap-2 px-4 py-2 rounded-full transition-colors text-sm font-bold ${
        liked ? 'bg-pink-100 text-pink-600' : 'bg-gray-100 text-gray-500'
      } ${isGuestMode ? 'opacity-50 cursor-not-allowed' : ''}`;
      const dc = document.getElementById('detail-like-count');
      if (dc) dc.innerText = liked
        ? parseInt(dc.innerText) + 1
        : Math.max(0, parseInt(dc.innerText) - 1);
    }
  }
};
