// ============================================================
// comment.js — コメント（返信・共有・スクロール対応）
// ============================================================
import {
  collection, query, orderBy, onSnapshot,
  addDoc, updateDoc, doc, getDoc, increment, serverTimestamp,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { db }                           from "./firebase.js";
import { APP_ROOM_ID }                  from "./config.js";
import { getState, setState, registerUnsubscribe } from "./store.js";
import { showToast }                    from "./ui.js";
import { writeNotification }            from "./notification.js";
import { escHtml }                      from "./utils.js";

const MAX_CHARS   = 500;
const DAILY_LIMIT = 20;
const AI_GAS_URL  = "https://script.google.com/macros/s/AKfycbyXSPFqWFeB2RN-4dVI2hdF8w9hfn504XHwq8YV3QlaLEkIi_kiZrUZ28SHPmKHfgJg2w/exec";

// スレッドモーダルの状態
let _threadReplyToId   = null;
let _threadReplyToName = null;

// ── スタイル注入 ──
(function injectStyles() {
  if (document.getElementById("so-comment-styles")) return;
  const s = document.createElement("style");
  s.id = "so-comment-styles";
  s.textContent = `
    #detail-answers-section { font-family: inherit; }

    .so-cmnt-item {
      background: #fff;
      border-radius: 12px;
      padding: 12px 14px;
      margin-bottom: 8px;
      border: 1px solid #f0f0f0;
      transition: background .12s;
    }
    .so-cmnt-item.flash { background: #FEF08A !important; transition: background-color 1s; }

    .so-cmnt-meta { display:flex; align-items:center; gap:8px; margin-bottom:5px; }
    .so-cmnt-author { font-size:.75rem; font-weight:700; color:#333; }
    .so-cmnt-admin-badge {
      font-size:.6rem; background:#dbeafe; color:#1d4ed8;
      padding:1px 6px; border-radius:20px; font-weight:700;
    }
    .so-ai-badge {
      font-size:.6rem; background:#ede9fe; color:#6d28d9;
      padding:1px 6px; border-radius:20px; font-weight:700;
    }
    .so-cmnt-text {
      font-size:.88rem; color:#222; white-space:pre-wrap;
      line-height:1.6; word-break:break-word; margin-bottom:8px;
    }
    .so-cmnt-reply-tag {
      font-size:.7rem; color:#999; background:#f3f4f6;
      padding:1px 7px; border-radius:10px; margin-bottom:4px;
      display:inline-block;
    }

    /* アクションボタン行 */
    .so-cmnt-actions { display:flex; align-items:center; gap:12px; }
    .so-cmnt-act-btn {
      display: flex; align-items: center; gap: 4px;
      background: none; border: none; cursor: pointer;
      font-size: .72rem; color: #bbb; font-family: inherit;
      padding: 3px 6px; border-radius: 8px; transition: all .15s;
    }
    .so-cmnt-act-btn:hover { color: #f97316; background: #fff7ed; }
    .so-cmnt-act-btn i { font-size: .78rem; }
    .so-cmnt-reply-count { font-size:.7rem; color:#f97316; font-weight:600; }

    /* 入力エリア */
    .so-cmnt-textarea {
      width:100%; padding:10px 12px;
      border:1.5px solid #e5e7eb; border-radius:12px;
      font-size:.85rem; font-family:inherit;
      resize:none; outline:none; min-height:44px; max-height:140px;
      line-height:1.5; transition:border-color .15s; overflow-y:hidden;
    }
    .so-cmnt-textarea:focus { border-color:#f97316; }
    .so-cmnt-textarea.over  { border-color:#ef4444; }
    .so-cmnt-textarea::placeholder { color:#bbb; }
    .so-cmnt-toolbar {
      display:flex; justify-content:space-between;
      align-items:center; margin-top:6px;
    }
    .so-char-count { font-size:.7rem; color:#bbb; }
    .so-char-count.over { color:#ef4444; font-weight:700; }
    .so-cmnt-send-btn {
      background:#2563eb; color:#fff; border:none;
      border-radius:10px; padding:8px 18px;
      font-size:.82rem; font-weight:700; font-family:inherit;
      cursor:pointer; transition:background .15s, transform .1s;
      display:flex; align-items:center; gap:6px;
    }
    .so-cmnt-send-btn:hover  { background:#1d4ed8; }
    .so-cmnt-send-btn:active { transform:scale(.97); }
    .so-cmnt-send-btn:disabled { background:#e5e7eb; color:#aaa; cursor:not-allowed; }

    .so-cmnt-login-note { font-size:.78rem; color:#aaa; text-align:center; padding:16px 0; }
    .so-cmnt-login-note a { color:#f97316; font-weight:700; }

    /* スレッドモーダル */
    #comment-thread-modal {
      position:fixed; inset:0; z-index:60;
      background:#fff; flex-direction:column; display:none;
    }
    #comment-thread-modal.open { display:flex; }
    .so-thread-header {
      display:flex; align-items:center; gap:12px;
      padding:12px 16px; border-bottom:1px solid #f0f0f0;
      background:#fff; position:sticky; top:0; z-index:10;
    }
    .so-thread-back {
      background:none; border:none; font-size:1.1rem;
      color:#555; cursor:pointer; padding:6px; border-radius:50%; transition:background .15s;
    }
    .so-thread-back:hover { background:#f3f4f6; }
    #thread-content { flex:1; overflow-y:auto; padding:16px; padding-bottom:100px; }
    .so-thread-reply-item { padding:10px 0; border-bottom:1px solid #f8f8f8; }
    .so-thread-reply-item:last-child { border-bottom:none; }
    .so-thread-input-wrap {
      position:sticky; bottom:0; background:#fff;
      border-top:1px solid #f0f0f0; padding:10px 14px;
      display:flex; align-items:flex-end; gap:8px;
    }
    .so-thread-textarea {
      flex:1; padding:9px 12px; border:1.5px solid #e5e7eb;
      border-radius:12px; font-size:.85rem; font-family:inherit;
      resize:none; outline:none; min-height:40px; max-height:120px;
      line-height:1.5; transition:border-color .15s;
    }
    .so-thread-textarea:focus { border-color:#f97316; }
    .so-thread-send-btn {
      background:#2563eb; color:#fff; border:none;
      border-radius:10px; padding:9px 16px;
      font-size:.82rem; font-weight:700; font-family:inherit;
      cursor:pointer; flex-shrink:0; transition:background .15s;
    }
    .so-thread-send-btn:hover    { background:#1d4ed8; }
    .so-thread-send-btn:disabled { background:#e5e7eb; color:#aaa; cursor:not-allowed; }
  `;
  document.head.appendChild(s);

  // スレッドモーダルをDOMに挿入
  if (!document.getElementById("comment-thread-modal")) {
    const modal = document.createElement("div");
    modal.id = "comment-thread-modal";
    modal.innerHTML = `
      <div class="so-thread-header">
        <button class="so-thread-back" onclick="window._closeThread()">
          <i class="fa-solid fa-arrow-left"></i>
        </button>
        <span style="font-weight:700;font-size:.95rem;">スレッド</span>
      </div>
      <div id="thread-content"></div>
      <div class="so-thread-input-wrap">
        <textarea id="thread-reply-input" class="so-thread-textarea" rows="1" placeholder="返信を入力…"></textarea>
        <button id="submit-thread-reply-btn" class="so-thread-send-btn" onclick="window._submitThreadReply()">返信</button>
      </div>`;
    document.body.appendChild(modal);
  }
})();

// ── グローバル関数 ──
window._closeThread = () => {
  document.getElementById("comment-thread-modal")?.classList.remove("open");
  document.body.style.overflow = "";
};

window._submitThreadReply = async () => {
  const { currentUser, isGuestMode, currentDetailPostId, isAdmin } = getState();
  if (isGuestMode || !currentUser) { showToast("ログインが必要です", "error"); return; }
  const input = document.getElementById("thread-reply-input");
  const text  = input?.value?.trim();
  if (!text || !_threadReplyToId || !currentDetailPostId) return;

  const btn = document.getElementById("submit-thread-reply-btn");
  btn.disabled = true; btn.textContent = "送信中…";
  try {
    await addDoc(
      collection(db, "artifacts", APP_ROOM_ID, "public", "data", `comments_${currentDetailPostId}`),
      { text, authorName: currentUser.displayName ?? "匿名", authorId: currentUser.uid,
        isAdmin: !!isAdmin, likes: 0, timestamp: serverTimestamp(),
        replyTo: _threadReplyToName, replyToId: _threadReplyToId }
    );
    await updateDoc(
      doc(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", currentDetailPostId),
      { commentCount: increment(1) }
    ).catch(() => {});
    input.value = "";
    showToast("返信しました", "success");
    _openThread(_threadReplyToId);
  } catch (e) {
    showToast("返信失敗", "error");
  } finally {
    btn.disabled = false; btn.textContent = "返信";
  }
};

// ── スレッドを開く ──
function _openThread(commentId) {
  const { allCommentsCache } = getState();
  const parent = allCommentsCache?.find(c => String(c.id) === String(commentId));
  if (!parent) return;
  _threadReplyToId   = commentId;
  _threadReplyToName = parent.authorName;

  const replies = (allCommentsCache ?? []).filter(c => String(c.replyToId) === String(commentId));

  function cmntBlock(c, isParent = false) {
    const replyTag = c.replyTo
      ? `<div class="so-cmnt-reply-tag">→ ${escHtml(c.replyTo)}</div>` : "";
    const isAI = c.authorId === "ai-bot";
    return `
      <div id="reply-${c.id}" class="so-thread-reply-item">
        <div class="so-cmnt-meta">
          <span class="so-cmnt-author">${escHtml(c.authorName ?? "不明")}</span>
          ${isAI ? '<span class="so-ai-badge">🤖 AI</span>' : ""}
          ${c.isAdmin ? '<span class="so-cmnt-admin-badge">管理者</span>' : ""}
        </div>
        ${replyTag}
        <div class="so-cmnt-text">${escHtml((c.text ?? "").trim())}</div>
        <div class="so-cmnt-actions">
          <button class="so-cmnt-act-btn" onclick="window.shareComment('${c.id}')" title="シェア">
            <i class="fa-solid fa-arrow-up-from-bracket"></i>
          </button>
        </div>
        ${isParent && replies.length > 0
          ? `<div style="font-size:.7rem;color:#bbb;margin-top:4px;">${replies.length}件の返信</div>`
          : ""}
      </div>`;
  }

  const repliesHtml = replies.length > 0
    ? replies.map(r => cmntBlock(r)).join("")
    : `<div style="text-align:center;color:#ccc;font-size:.8rem;padding:20px 0;">返信はまだありません</div>`;

  document.getElementById("thread-content").innerHTML =
    cmntBlock(parent, true) + repliesHtml;
  document.getElementById("comment-thread-modal")?.classList.add("open");
  document.body.style.overflow = "hidden";
}

window._openThreadById = (commentId) => { _openThread(commentId); };

// ── コメントURLシェア ──
window.shareComment = async (commentId) => {
  const { currentDetailPostId } = getState();
  const url = `${window.location.origin}/?post=${currentDetailPostId}&comment=${commentId}`;
  if (navigator.share) {
    try { await navigator.share({ url }); } catch (_) {}
  } else {
    try {
      await navigator.clipboard.writeText(url);
      showToast("URLをコピーしました", "success");
    } catch (_) {
      showToast(url, "info");
    }
  }
};

// ── コメントへスクロール ──
window.scrollToComment = (commentId) => {
  const { allCommentsCache } = getState();
  const comment = allCommentsCache?.find(c => String(c.id) === String(commentId));
  if (!comment) return;

  if (comment.replyToId) {
    // 返信 → スレッドを開いてからスクロール
    _openThread(comment.replyToId);
    setTimeout(() => {
      const threadContent = document.getElementById("thread-content");
      const targetEl = document.getElementById(`reply-${commentId}`);
      if (targetEl && threadContent) {
        threadContent.scrollTo({ top: Math.max(0, targetEl.offsetTop - 60), behavior: "smooth" });
        _flashEl(targetEl);
      }
    }, 400);
  } else {
    // 親コメント → detail-view内でスクロール
    const container = document.getElementById("detail-view");
    const targetEl  = document.getElementById(`comment-${commentId}`);
    if (targetEl && container) {
      container.scrollTo({ top: Math.max(0, targetEl.offsetTop - 60), behavior: "smooth" });
      _flashEl(targetEl);
    }
  }
};

function _flashEl(el) {
  el.style.transition = "background-color .3s";
  el.style.backgroundColor = "#FEF08A";
  setTimeout(() => {
    el.style.backgroundColor = "";
    el.style.transition = "background-color 1s";
    setTimeout(() => { el.style.transition = ""; }, 1000);
  }, 2000);
}

// ── リスナー初期化 ──
export function initCommentListener(postId, targetCommentId = null) {
  const q = query(
    collection(db, "artifacts", APP_ROOM_ID, "public", "data", `comments_${postId}`),
    orderBy("timestamp", "asc")
  );
  const unsub = onSnapshot(q, (snap) => {
    const comments = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    setState({ allCommentsCache: comments });
    renderComments(comments, postId);
    if (targetCommentId) {
      setTimeout(() => {
        window.scrollToComment(targetCommentId);
        targetCommentId = null; // 一度だけ実行
      }, 500);
    }
  });
  registerUnsubscribe("comments_" + postId, unsub);
}

// ── コメント描画 ──
function renderComments(comments, postId) {
  const container = document.getElementById("detail-answers-container");
  if (!container) return;
  const { isGuestMode } = getState();

  const topLevel = comments.filter(c => !c.replyToId);
  const replyCount = (cid) => comments.filter(c => String(c.replyToId) === String(cid)).length;

  if (topLevel.length === 0) {
    container.innerHTML = `<div style="text-align:center;color:#ccc;font-size:.82rem;padding:24px 0;">まだコメントはありません</div>`;
    return;
  }

  container.innerHTML = topLevel.map(c => {
    const rc    = replyCount(c.id);
    const isAI  = c.authorId === "ai-bot";
    return `
      <div class="so-cmnt-item" id="comment-${c.id}">
        <div class="so-cmnt-meta">
          <span class="so-cmnt-author">${escHtml(c.authorName ?? "不明なユーザー")}</span>
          ${isAI ? '<span class="so-ai-badge">🤖 AI</span>' : ""}
          ${c.isAdmin ? '<span class="so-cmnt-admin-badge">管理者</span>' : ""}
        </div>
        <div class="so-cmnt-text">${escHtml((c.text ?? "").trim())}</div>
        <div class="so-cmnt-actions">
          <!-- 返信ボタン（吹き出し） -->
          ${!isGuestMode
            ? `<button class="so-cmnt-act-btn" onclick="window._openThreadById('${c.id}')" title="返信">
                 <i class="fa-regular fa-comment"></i>
                 ${rc > 0 ? `<span class="so-cmnt-reply-count">${rc}</span>` : ""}
               </button>`
            : rc > 0
              ? `<button class="so-cmnt-act-btn" onclick="window._openThreadById('${c.id}')" title="返信を見る">
                   <i class="fa-regular fa-comment"></i>
                   <span class="so-cmnt-reply-count">${rc}</span>
                 </button>`
              : ""}
          <!-- シェアボタン（四角から矢印） -->
          <button class="so-cmnt-act-btn" onclick="window.shareComment('${c.id}')" title="シェア">
            <i class="fa-solid fa-arrow-up-from-bracket"></i>
          </button>
        </div>
      </div>`;
  }).join("");
}

// ── コメント入力初期化 ──
export function initCommentInput(postId) {
  const textarea = document.getElementById("comment-input");
  const counter  = document.getElementById("comment-char-count");
  if (!textarea) return;

  textarea.addEventListener("input", () => {
    const len = textarea.value.length;
    if (counter) {
      counter.textContent = `${len} / ${MAX_CHARS}`;
      counter.classList.toggle("over", len > MAX_CHARS);
    }
    textarea.classList.toggle("over", len > MAX_CHARS);
    textarea.style.height = "auto";
    textarea.style.height = Math.min(textarea.scrollHeight, 140) + "px";
  });

  textarea.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      submitAnswer(postId);
    }
  });
}

// ── コメント送信 ──
export async function submitAnswer(postId) {
  const { currentUser, isGuestMode, isAdmin, allPostsCache } = getState();
  if (isGuestMode || !currentUser) {
    document.getElementById("login-required-modal")?.classList.remove("hidden");
    return;
  }
  const input = document.getElementById("comment-input");
  const text  = input?.value?.trim();
  if (!text) return;
  if (text.length > MAX_CHARS) { showToast(`${MAX_CHARS}文字以内で入力してください`, "error"); return; }

  const post = allPostsCache?.find(p => p.id === postId);
  if (post?.allowComment === false) { showToast("この投稿はコメントがオフです", "error"); return; }

  try {
    const today     = new Date().toISOString().slice(0, 10);
    const limitSnap = await getDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", "daily_comment_limits", currentUser.uid));
    const limitData = limitSnap.exists() ? limitSnap.data() : null;
    if ((limitData?.date === today ? (limitData.count || 0) : 0) >= DAILY_LIMIT) {
      showToast(`1日の上限（${DAILY_LIMIT}件）に達しました`, "error"); return;
    }
  } catch (_) {}

  if (text.startsWith("@ai")) {
    await _submitAiComment(postId, text, currentUser, !!isAdmin);
    if (input) { input.value = ""; input.style.height = "auto"; }
    return;
  }

  try {
    await addDoc(
      collection(db, "artifacts", APP_ROOM_ID, "public", "data", `comments_${postId}`),
      { text, authorName: currentUser.displayName ?? "匿名", authorId: currentUser.uid,
        isAdmin: !!isAdmin, likes: 0, timestamp: serverTimestamp() }
    );
    await updateDoc(
      doc(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId),
      { commentCount: increment(1) }
    ).catch(() => {});
    // コメント通知（自分以外の投稿へのコメント時）
    {
      const { allPostsCache } = getState();
      const _post = allPostsCache?.find(p => p.id === postId);
      if (_post && _post.authorId && _post.authorId !== currentUser.uid) {
        writeNotification(_post.authorId, {
          type: "comment",
          title: (currentUser.displayName ?? "誰か") + "さんがコメントしました",
          body: text.substring(0, 50),
          postId: postId,
        });
      }
    }
    if (input) { input.value = ""; input.style.height = "auto"; }
    const counter = document.getElementById("comment-char-count");
    if (counter) { counter.textContent = `0 / ${MAX_CHARS}`; counter.classList.remove("over"); }
    showToast("コメントを送信しました", "success");
  } catch (e) {
    showToast("送信失敗: " + e.message, "error");
  }
}

async function _submitAiComment(postId, text, currentUser, isAdmin) {
  const aiQuestion = text.replace(/^@ai\s*/i, "").trim();
  if (!aiQuestion) return;
  let userCommentId = null;
  try {
    showToast("コメントを送信しました", "success");
    const ref = await addDoc(
      collection(db, "artifacts", APP_ROOM_ID, "public", "data", `comments_${postId}`),
      { text, authorName: currentUser.displayName ?? "匿名", authorId: currentUser.uid,
        isAdmin, likes: 0, timestamp: serverTimestamp() }
    );
    userCommentId = ref.id;
    await updateDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId),
      { commentCount: increment(1) }).catch(() => {});
    const aiTitle  = document.querySelector("#detail-content h1")?.textContent?.trim() ?? "";
    const aiBody   = document.getElementById("detail-content-text")?.innerText?.trim()?.substring(0, 500) ?? "";
    const aiRes    = await fetch(AI_GAS_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action: "aiChat", context: `タイトル:"${aiTitle}"\n本文:"${aiBody}"`, question: aiQuestion }),
    });
    const aiData = await aiRes.json();
    await addDoc(
      collection(db, "artifacts", APP_ROOM_ID, "public", "data", `comments_${postId}`),
      { text: "🤖 AI羊より\n" + String(aiData.result || "").replace(/\\n/g, "\n"),
        authorName: "AI羊", authorId: "ai-bot", isAdmin: false, likes: 0,
        timestamp: serverTimestamp(),
        replyTo: currentUser.displayName ?? "ユーザー", replyToId: userCommentId }
    );
    await updateDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId),
      { commentCount: increment(1) }).catch(() => {});
    showToast("🤖 AI が返信しました", "success");
  } catch (e) {
    showToast("AI応答エラー", "error");
  }
}

window.submitAnswer = submitAnswer;