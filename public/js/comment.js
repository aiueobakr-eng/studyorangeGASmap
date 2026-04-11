// ============================================================
// comment.js — コメント機能（スレッド・AI返信・500文字・1日20件）
// ============================================================
import {
  collection, query, orderBy, onSnapshot,
  addDoc, updateDoc, doc, getDoc, increment, serverTimestamp,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { db }                           from "./firebase.js";
import { APP_ROOM_ID }                  from "./config.js";
import { getState, setState, registerUnsubscribe } from "./store.js";
import { showToast }                    from "./ui.js";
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
    /* ===== コメントセクション ===== */
    #detail-answers-section { font-family: inherit; }

    .so-cmnt-item {
      background: #fff;
      border-radius: 12px;
      padding: 12px 14px;
      margin-bottom: 8px;
      border: 1px solid #f0f0f0;
      cursor: pointer;
      transition: background 0.12s;
    }
    .so-cmnt-item:hover { background: #fafafa; }

    .so-cmnt-meta {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 5px;
    }
    .so-cmnt-author {
      font-size: 0.75rem;
      font-weight: 700;
      color: #333;
    }
    .so-cmnt-admin-badge {
      font-size: 0.6rem;
      background: #dbeafe;
      color: #1d4ed8;
      padding: 1px 6px;
      border-radius: 20px;
      font-weight: 700;
    }
    .so-cmnt-text {
      font-size: 0.88rem;
      color: #222;
      white-space: pre-wrap;
      line-height: 1.6;
      word-break: break-word;
      margin-bottom: 6px;
    }
    .so-cmnt-footer {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .so-cmnt-reply-count {
      font-size: 0.7rem;
      color: #f97316;
      font-weight: 600;
    }
    .so-cmnt-reply-label {
      font-size: 0.7rem;
      color: #bbb;
    }
    .so-cmnt-reply-tag {
      font-size: 0.7rem;
      color: #999;
      background: #f3f4f6;
      padding: 1px 7px;
      border-radius: 10px;
      margin-bottom: 4px;
      display: inline-block;
    }

    /* ===== コメント入力エリア ===== */
    .so-cmnt-textarea {
      width: 100%;
      padding: 10px 12px;
      border: 1.5px solid #e5e7eb;
      border-radius: 12px;
      font-size: 0.85rem;
      font-family: inherit;
      resize: none;
      outline: none;
      min-height: 44px;
      max-height: 140px;
      line-height: 1.5;
      transition: border-color 0.15s;
      overflow-y: hidden;
      background: #fff;
    }
    .so-cmnt-textarea:focus   { border-color: #f97316; }
    .so-cmnt-textarea.over    { border-color: #ef4444; }
    .so-cmnt-textarea::placeholder { color: #bbb; }

    .so-cmnt-toolbar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-top: 6px;
    }
    .so-char-count {
      font-size: 0.7rem;
      color: #bbb;
    }
    .so-char-count.over { color: #ef4444; font-weight: 700; }

    .so-cmnt-send-btn {
      background: #2563eb;
      color: #fff;
      border: none;
      border-radius: 10px;
      padding: 8px 18px;
      font-size: 0.82rem;
      font-weight: 700;
      font-family: inherit;
      cursor: pointer;
      transition: background 0.15s, transform 0.1s;
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .so-cmnt-send-btn:hover   { background: #1d4ed8; }
    .so-cmnt-send-btn:active  { transform: scale(0.97); }
    .so-cmnt-send-btn:disabled { background: #e5e7eb; color: #aaa; cursor: not-allowed; }

    .so-cmnt-login-note {
      font-size: 0.78rem;
      color: #aaa;
      text-align: center;
      padding: 16px 0;
    }
    .so-cmnt-login-note a { color: #f97316; font-weight: 700; }

    /* ===== スレッドモーダル ===== */
    #comment-thread-modal {
      position: fixed;
      inset: 0;
      z-index: 60;
      background: #fff;
      flex-direction: column;
      display: none;
    }
    #comment-thread-modal.open { display: flex; }

    .so-thread-header {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 12px 16px;
      border-bottom: 1px solid #f0f0f0;
      background: #fff;
      position: sticky;
      top: 0;
      z-index: 10;
    }
    .so-thread-back {
      background: none;
      border: none;
      font-size: 1.1rem;
      color: #555;
      cursor: pointer;
      padding: 6px;
      border-radius: 50%;
      transition: background 0.15s;
    }
    .so-thread-back:hover { background: #f3f4f6; }

    #thread-content {
      flex: 1;
      overflow-y: auto;
      padding: 16px;
      padding-bottom: 100px;
    }

    .so-thread-input-wrap {
      position: sticky;
      bottom: 0;
      background: #fff;
      border-top: 1px solid #f0f0f0;
      padding: 10px 14px;
      display: flex;
      align-items: flex-end;
      gap: 8px;
    }
    .so-thread-textarea {
      flex: 1;
      padding: 9px 12px;
      border: 1.5px solid #e5e7eb;
      border-radius: 12px;
      font-size: 0.85rem;
      font-family: inherit;
      resize: none;
      outline: none;
      min-height: 40px;
      max-height: 120px;
      line-height: 1.5;
      transition: border-color 0.15s;
    }
    .so-thread-textarea:focus { border-color: #f97316; }
    .so-thread-send-btn {
      background: #2563eb;
      color: #fff;
      border: none;
      border-radius: 10px;
      padding: 9px 16px;
      font-size: 0.82rem;
      font-weight: 700;
      font-family: inherit;
      cursor: pointer;
      flex-shrink: 0;
      transition: background 0.15s;
    }
    .so-thread-send-btn:hover    { background: #1d4ed8; }
    .so-thread-send-btn:disabled { background: #e5e7eb; color: #aaa; cursor: not-allowed; }

    /* AI badge */
    .so-ai-badge {
      display: inline-block;
      font-size: 0.6rem;
      background: #ede9fe;
      color: #6d28d9;
      padding: 1px 6px;
      border-radius: 20px;
      font-weight: 700;
    }
  `;
  document.head.appendChild(s);

  // スレッドモーダルをDOMに挿入（まだなければ）
  if (!document.getElementById("comment-thread-modal")) {
    const modal = document.createElement("div");
    modal.id = "comment-thread-modal";
    modal.innerHTML = `
      <div class="so-thread-header">
        <button class="so-thread-back" onclick="window._closeThread()">
          <i class="fa-solid fa-arrow-left"></i>
        </button>
        <span style="font-weight:700;font-size:0.95rem;">スレッド</span>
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
  const { currentUser, isGuestMode, currentDetailPostId } = getState();
  if (isGuestMode || !currentUser) { showToast("ログインが必要です", "error"); return; }
  const input = document.getElementById("thread-reply-input");
  const text  = input?.value?.trim();
  if (!text || !_threadReplyToId || !currentDetailPostId) return;

  const btn = document.getElementById("submit-thread-reply-btn");
  btn.disabled = true; btn.textContent = "送信中…";

  try {
    const { isAdmin } = getState();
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
    // スレッドを再描画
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
  const parent  = allCommentsCache?.find(c => String(c.id) === String(commentId));
  if (!parent) return;

  _threadReplyToId   = commentId;
  _threadReplyToName = parent.authorName;

  const replies = (allCommentsCache ?? []).filter(c => String(c.replyToId) === String(commentId));

  function cmntBlock(c, isParent = false) {
    const replyTag = c.replyTo
      ? `<span class="so-cmnt-reply-tag">→ ${escHtml(c.replyTo)}</span><br>`
      : "";
    return `
      <div style="padding:12px 0;border-bottom:1px solid #f3f4f6;">
        <div class="so-cmnt-meta">
          <span class="so-cmnt-author">${escHtml(c.authorName ?? "不明")}</span>
          ${c.authorId === "ai-bot" ? '<span class="so-ai-badge">🤖 AI</span>' : ""}
          ${c.isAdmin ? '<span class="so-cmnt-admin-badge">管理者</span>' : ""}
        </div>
        ${replyTag}
        <div class="so-cmnt-text">${escHtml(c.text ?? "")}</div>
        ${isParent && replies.length > 0
          ? `<div style="font-size:0.7rem;color:#bbb;margin-top:4px;">${replies.length}件の返信</div>`
          : ""}
      </div>`;
  }

  const repliesHtml = replies.length > 0
    ? `<div style="margin-left:16px;border-left:2px solid #f0f0f0;padding-left:12px;">
         ${replies.map(r => cmntBlock(r)).join("")}
       </div>`
    : `<div style="text-align:center;color:#ccc;font-size:0.8rem;padding:20px 0;">返信はまだありません</div>`;

  document.getElementById("thread-content").innerHTML = cmntBlock(parent, true) + repliesHtml;
  document.getElementById("comment-thread-modal")?.classList.add("open");
  document.body.style.overflow = "hidden";
}

// ── リスナー初期化 ──
export function initCommentListener(postId) {
  const q = query(
    collection(db, "artifacts", APP_ROOM_ID, "public", "data", `comments_${postId}`),
    orderBy("timestamp", "asc")
  );
  const unsub = onSnapshot(q, (snap) => {
    const comments = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    setState({ allCommentsCache: comments });
    renderComments(comments, postId);
  });
  registerUnsubscribe("comments_" + postId, unsub);
}

// ── コメント描画 ──
function renderComments(comments, postId) {
  const container = document.getElementById("detail-answers-container");
  if (!container) return;

  const { isGuestMode } = getState();

  // トップレベルのみ（返信はスレッドで表示）
  const topLevel = comments.filter(c => !c.replyToId);
  const replyCount = (cid) => comments.filter(c => String(c.replyToId) === String(cid)).length;

  if (topLevel.length === 0) {
    container.innerHTML = `<div style="text-align:center;color:#ccc;font-size:0.82rem;padding:24px 0;">まだコメントはありません</div>`;
    return;
  }

  container.innerHTML = topLevel.map(c => {
    const rc = replyCount(c.id);
    return `
      <div class="so-cmnt-item" onclick="window._openThreadById('${c.id}')">
        <div class="so-cmnt-meta">
          <span class="so-cmnt-author">${escHtml(c.authorName ?? "不明なユーザー")}</span>
          ${c.authorId === "ai-bot" ? '<span class="so-ai-badge">🤖 AI</span>' : ""}
          ${c.isAdmin ? '<span class="so-cmnt-admin-badge">管理者</span>' : ""}
        </div>
        <div class="so-cmnt-text">${escHtml(c.text ?? "")}</div>
        <div class="so-cmnt-footer">
          ${rc > 0
            ? `<span class="so-cmnt-reply-count">${rc}件の返信を表示 →</span>`
            : `<span class="so-cmnt-reply-label">返信する</span>`}
        </div>
      </div>`;
  }).join("");
}

window._openThreadById = (commentId) => { _openThread(commentId); };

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

  if (text.length > MAX_CHARS) {
    showToast(`${MAX_CHARS}文字以内で入力してください`, "error");
    return;
  }

  // allowComment チェック
  const post = allPostsCache?.find(p => p.id === postId);
  if (post?.allowComment === false) {
    showToast("この投稿はコメントがオフにされています", "error");
    return;
  }

  // 1日の上限チェック
  try {
    const today     = new Date().toISOString().slice(0, 10);
    const limitRef  = doc(db, "artifacts", APP_ROOM_ID, "public", "data", "daily_comment_limits", currentUser.uid);
    const limitSnap = await getDoc(limitRef);
    const limitData = limitSnap.exists() ? limitSnap.data() : null;
    const todayCount = (limitData?.date === today) ? (limitData.count || 0) : 0;
    if (todayCount >= DAILY_LIMIT) {
      showToast(`1日のコメント上限（${DAILY_LIMIT}件）に達しました`, "error");
      return;
    }
  } catch (_) {}

  // @ai 判定
  if (text.startsWith("@ai")) {
    await _submitAiComment(postId, text, currentUser, !!isAdmin);
    if (input) input.value = "";
    return;
  }

  // 通常コメント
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
    if (input) input.value = "";
    _resetCharCounter();
    showToast("コメントを送信しました", "success");
  } catch (e) {
    showToast("送信失敗: " + e.message, "error");
  }
}

// ── AI コメント ──
async function _submitAiComment(postId, text, currentUser, isAdmin) {
  const aiQuestion = text.replace(/^@ai\s*/i, "").trim();
  if (!aiQuestion) return;

  let userCommentId = null;
  try {
    showToast("コメントを送信しました", "success");
    const docRef = await addDoc(
      collection(db, "artifacts", APP_ROOM_ID, "public", "data", `comments_${postId}`),
      { text, authorName: currentUser.displayName ?? "匿名", authorId: currentUser.uid,
        isAdmin, likes: 0, timestamp: serverTimestamp() }
    );
    userCommentId = docRef.id;
    await updateDoc(
      doc(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId),
      { commentCount: increment(1) }
    ).catch(() => {});

    // AI へリクエスト
    const aiTitle  = document.querySelector("#detail-content h1")?.textContent?.trim() || "";
    const aiBody   = document.getElementById("detail-content-text")?.innerText?.trim()?.substring(0, 500) || "";
    const aiContext = `タイトル: "${aiTitle}"\n本文: "${aiBody}"`;

    const aiRes  = await fetch(AI_GAS_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action: "aiChat", context: aiContext, question: aiQuestion }),
    });
    const aiData = await aiRes.json();

    await addDoc(
      collection(db, "artifacts", APP_ROOM_ID, "public", "data", `comments_${postId}`),
      { text: "🤖 AI羊より\n" + String(aiData.result || "").replace(/\\n/g, "\n"),
        authorName: "AI羊", authorId: "ai-bot", isAdmin: false, likes: 0,
        timestamp: serverTimestamp(),
        replyTo: currentUser.displayName || "ユーザー", replyToId: userCommentId }
    );
    await updateDoc(
      doc(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId),
      { commentCount: increment(1) }
    ).catch(() => {});
    showToast("🤖 AI が返信しました", "success");
  } catch (e) {
    showToast("AI応答エラー", "error");
  }
}

// ── 文字数カウンター初期化 ──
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

function _resetCharCounter() {
  const counter = document.getElementById("comment-char-count");
  if (counter) { counter.textContent = `0 / ${MAX_CHARS}`; counter.classList.remove("over"); }
  const textarea = document.getElementById("comment-input");
  if (textarea) { textarea.style.height = "auto"; textarea.classList.remove("over"); }
}

// exportも維持（detail.jsから呼ぶ）
export { _openThread as openCommentThread };