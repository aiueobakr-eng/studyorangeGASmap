// ============================================================
// detail.js — 投稿詳細ビューの制御
// ============================================================
import {
  doc, getDoc,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { db }                from "./firebase.js";
import { APP_ROOM_ID }       from "./config.js";
import { getState, setState } from "./store.js";
import { showToast, tryRenderMath, show404View } from "./ui.js";
import { escHtml, formatDate, renderHashtagBadges, splitIntoPages, updatePageSEO } from "./utils.js";
import { initCommentListener } from "./comment.js";

/** 投稿詳細を開く */
export async function openDetail(postId) {
  if (!postId) return;
  window.history.pushState({}, "", "/?post=" + postId);

  const dv  = document.getElementById("detail-view");
  const fab = document.getElementById("fab-btn");
  if (dv)  { dv.scrollTop = 0; dv.classList.remove("hidden"); dv.style.display = "flex"; }
  if (fab) fab.style.display = "none";

  setState({ currentDetailPostId: postId, currentPage: 0 });

  // キャッシュから検索
  const { allPostsCache, isAdmin, currentUser } = getState();
  let post = allPostsCache.find(p => p.id === postId);

  if (!post) {
    try {
      const snap = await getDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId));
      if (snap.exists()) post = { id: snap.id, ...snap.data() };
    } catch (_) {}
  }

  // 閲覧制限チェック
  if (!post || (post.isPrivate && post.authorId !== currentUser?.uid && !isAdmin)) {
    show404View();
    return;
  }

  updatePageSEO(post);
  renderDetailContent(post);
  initCommentListener(postId);
}

window.openDetail = openDetail;

/** 詳細を閉じる */
export function closeDetail() {
  document.getElementById("detail-view")?.classList.add("hidden");
  const fab = document.getElementById("fab-btn");
  if (fab) fab.style.display = "";
  window.history.pushState({}, "", "/");
  updatePageSEO(null);
  setState({ currentDetailPostId: null, allCommentsCache: [] });
}

window.closeDetail = closeDetail;

/** コンテンツの描画 */
export function renderDetailContent(post) {
  const container = document.getElementById("detail-content");
  if (!container) return;

  const { currentPage } = getState();
  const pages   = splitIntoPages(post.explanation || "");
  const content = pages[currentPage] || "";

  const gradeLabel = { elementary: "小学生", junior: "中学生", high: "高校生" }[post.category] ?? "応用";

  container.innerHTML = `
    <div class="mb-6">
      <div class="flex items-center gap-2 mb-4">
        <span class="bg-orange-100 text-orange-600 px-3 py-1 rounded-full text-xs font-bold">${gradeLabel}</span>
        <span class="text-xs text-gray-400">${formatDate(post.timestamp)}</span>
      </div>
      <h1 class="text-2xl font-bold text-gray-800 mb-6 leading-tight">${escHtml(post.text)}</h1>
      <div id="detail-content-text" class="prose prose-orange max-w-none text-gray-900 leading-relaxed whitespace-pre-wrap mb-8">
        ${content}
      </div>
      <div class="mt-8 flex flex-wrap gap-2">
        ${renderHashtagBadges(post.tags)}
      </div>
      <div id="comments-section" class="mt-8 border-t pt-4"></div>
    </div>`;

  tryRenderMath(container);
}

/** ページ変更 */
export function changePage(pageNum) {
  setState({ currentPage: pageNum });
  const { allPostsCache, currentDetailPostId } = getState();
  const post = allPostsCache.find(p => p.id === currentDetailPostId);
  if (post) renderDetailContent(post);
  document.getElementById("detail-view")?.scrollTo(0, 0);
}

window.changePage = changePage;

/** ふりがな適用 */
export async function applyFurigana() {
  const { FURIGANA_GAS_URL } = await import("./config.js");
  const target = document.getElementById("detail-content-text");
  if (!target) return;
  showToast("ふりがなを振っています...", "info");
  try {
    const res  = await fetch(FURIGANA_GAS_URL, {
      method: "POST",
      body:   JSON.stringify({ text: target.innerText }),
    });
    const data = await res.json();
    if (data.result) target.innerHTML = data.result;
  } catch (_) {
    showToast("ふりがな失敗", "error");
  }
}