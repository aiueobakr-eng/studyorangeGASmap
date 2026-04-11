// ============================================================
// comment.js — コメント機能
// ============================================================
import {
  collection, query, orderBy, onSnapshot,
  addDoc, serverTimestamp,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { db } from "./firebase.js";
import { APP_ROOM_ID } from "./config.js";
import { getState, registerUnsubscribe } from "./store.js";
import { showToast } from "./ui.js";

export function initCommentListener(postId) {
  const q = query(
    collection(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId, "comments"),
    orderBy("timestamp", "asc")
  );
  const unsub = onSnapshot(q, (snap) => {
    const comments = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    renderComments(comments, postId);
  });
  registerUnsubscribe("comments_" + postId, unsub);
}

function renderComments(comments, postId) {
  const container = document.getElementById("comments-section");
  if (!container) return;
  container.innerHTML = comments.length === 0
    ? '<p class="text-xs text-gray-400 text-center py-4">まだコメントはありません</p>'
    : comments.map(c => `
        <div class="border-b border-gray-100 py-3">
          <div class="flex items-center gap-2 mb-1">
            <span class="text-xs font-bold text-gray-700">${c.authorName ?? "不明"}</span>
          </div>
          <p class="text-sm text-gray-800 whitespace-pre-wrap">${c.text ?? ""}</p>
        </div>`).join("");
}

export async function submitComment(postId, text) {
  const { currentUser, isGuestMode } = getState();
  if (isGuestMode || !currentUser) {
    showToast("ログインが必要です", "error"); return;
  }
  if (!text.trim()) { showToast("コメントを入力してください", "error"); return; }
  try {
    await addDoc(
      collection(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId, "comments"),
      { text, authorId: currentUser.uid, authorName: currentUser.displayName, timestamp: serverTimestamp() }
    );
  } catch (e) {
    showToast("コメント送信失敗: " + e.message, "error");
  }
}