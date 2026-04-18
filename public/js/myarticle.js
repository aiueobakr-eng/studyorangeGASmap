// ============================================================
// myarticle.js — 自分の記事・コメント管理
// ============================================================
import {
  collection, query, where, getDocs, doc,
  updateDoc, deleteDoc, increment,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { db }                         from "./firebase.js";
import { APP_ROOM_ID, IMAGE_GAS_URL } from "./config.js";
import { getState }                   from "./store.js";
import { showToast }                  from "./ui.js";
import { escHtml, formatDate }        from "./utils.js";

// ★ IMAGE_GAS_URL は config.js からインポート済み（ローカル定義は不要）
// IMAGE_GAS が処理するアクション:
//   uploadImage / deleteImage / deleteFile / deletePdf

let _sortBy = "timestamp";
let _order  = "desc";

// ── ページ開閉 ──
export function openMyArticlePage() {
  window.history.pushState({ path: "?page=myarticle" }, "", "?page=myarticle");
  const page = document.getElementById("myarticle-page");
  page?.classList.remove("hidden");
  page?.classList.add("flex");
  renderMyArticleList();
}

export function closeMyArticlePage() {
  document.getElementById("myarticle-page")?.classList.add("hidden");
  document.getElementById("myarticle-page")?.classList.remove("flex");
  window.history.replaceState({}, "", "/");
}

// ── ソート ──
window.setMyArticleSort = (s) => {
  _sortBy = s;
  document.getElementById("ma-sort-time").className  = s === "timestamp"
    ? "px-3 py-1.5 rounded-lg text-xs font-bold bg-white text-orange-600 shadow-sm"
    : "px-3 py-1.5 rounded-lg text-xs font-bold text-gray-500 hover:bg-gray-200";
  document.getElementById("ma-sort-likes").className = s === "likes"
    ? "px-3 py-1.5 rounded-lg text-xs font-bold bg-white text-orange-600 shadow-sm"
    : "px-3 py-1.5 rounded-lg text-xs font-bold text-gray-500 hover:bg-gray-200";
  renderMyArticleList();
};

window.setMyArticleOrder = (o) => {
  _order = o;
  document.getElementById("ma-order-desc").className = o === "desc"
    ? "px-3 py-1.5 rounded-lg text-xs font-bold bg-white text-orange-600 shadow-sm"
    : "px-3 py-1.5 rounded-lg text-xs font-bold text-gray-500 hover:bg-gray-200";
  document.getElementById("ma-order-asc").className  = o === "asc"
    ? "px-3 py-1.5 rounded-lg text-xs font-bold bg-white text-orange-600 shadow-sm"
    : "px-3 py-1.5 rounded-lg text-xs font-bold text-gray-500 hover:bg-gray-200";
  renderMyArticleList();
};

// ── タブ ──
window.switchMyArticleTab = (tab) => {
  document.getElementById("ma-tab-posts").className    = tab === "posts"
    ? "flex-1 py-1.5 rounded-lg text-xs font-bold bg-white text-orange-600 shadow-sm"
    : "flex-1 py-1.5 rounded-lg text-xs font-bold text-gray-500 hover:bg-gray-200";
  document.getElementById("ma-tab-comments").className = tab === "comments"
    ? "flex-1 py-1.5 rounded-lg text-xs font-bold bg-white text-orange-600 shadow-sm"
    : "flex-1 py-1.5 rounded-lg text-xs font-bold text-gray-500 hover:bg-gray-200";
  document.getElementById("ma-posts-section")?.classList.toggle("hidden",    tab !== "posts");
  document.getElementById("ma-comments-section")?.classList.toggle("hidden", tab !== "comments");
  if (tab === "comments") _renderMyCommentList();
};

// ── 投稿一覧 ──
function renderMyArticleList() {
  const { currentUser, isAdmin, allPostsCache } = getState();
  const uid = currentUser?.uid;
  let posts = (allPostsCache ?? []).filter(p => p.authorId === uid);

  posts.sort((a, b) => {
    const va = _sortBy === "likes" ? (a.likes || 0) : (a.timestamp?.seconds || 0);
    const vb = _sortBy === "likes" ? (b.likes || 0) : (b.timestamp?.seconds || 0);
    return _order === "desc" ? vb - va : va - vb;
  });

  const c = document.getElementById("myarticle-list");
  if (!c) return;

  if (!posts.length) {
    c.innerHTML = `<div class="text-center py-12 text-gray-400 text-sm">
      <i class="fa-solid fa-pen-to-square text-3xl mb-3 text-gray-200 block"></i>投稿がありません</div>`;
    return;
  }

  c.innerHTML = posts.map(p => {
    const isAllowComment = p.allowComment !== false;
    const isPrivate      = p.isPrivate === true;
    const isLocked       = p.adminLockedPrivate === true;
    const menuId         = `mam-${p.id}`;

    return `
      <div class="bg-white border border-gray-100 rounded-xl p-4 shadow-sm hover:shadow-md transition-shadow relative">
        <div class="flex items-start justify-between gap-2 mb-2">
          <h3 class="font-bold text-blue-900 text-sm line-clamp-2 cursor-pointer hover:text-orange-600 flex-1"
            data-post-id="${p.id}" onclick="window._maOpenPost('${p.id}')">
            ${isPrivate ? `<span class="text-[10px] bg-gray-500 text-white px-2 py-0.5 rounded font-bold mr-1">
              <i class="fa-solid fa-lock text-[8px]"></i> 非公開</span>` : ""}
            ${isLocked  ? `<span class="text-[10px] bg-red-500 text-white px-2 py-0.5 rounded font-bold mr-1">
              <i class="fa-solid fa-ban text-[8px]"></i> ロック</span>` : ""}
            ${escHtml(p.text)}
          </h3>
          <div class="relative flex-shrink-0">
            <button onclick="window._toggleArticleMenu(event,'${menuId}')"
              class="w-8 h-8 rounded-full flex items-center justify-center text-gray-400 hover:bg-gray-100 transition-colors -mt-1 -mr-2">
              <i class="fa-solid fa-ellipsis-vertical"></i>
            </button>
            <div id="${menuId}" class="article-menu-dropdown hidden absolute right-0 top-full mt-1 w-56 bg-white rounded-xl shadow-lg border border-gray-100 overflow-hidden z-[60]">
              ${isLocked && !isAdmin
                ? `<div class="px-4 py-3 text-gray-400 bg-gray-50 text-sm font-bold flex items-center gap-3 border-b border-gray-50 cursor-not-allowed">
                    <i class="fa-solid fa-lock w-4 text-center"></i> 運営によりロック中</div>`
                : `<button onclick="event.stopPropagation(); window._togglePrivate('${p.id}',${isPrivate}); document.getElementById('${menuId}').classList.add('hidden');"
                    class="w-full text-left px-4 py-3 text-gray-700 hover:bg-gray-50 text-sm font-bold flex items-center gap-3 border-b border-gray-50">
                    <i class="fa-solid ${isPrivate ? "fa-eye" : "fa-eye-slash"} w-4 text-center"></i>
                    ${isPrivate ? "公開する" : "非公開にする"}</button>`
              }
              <button onclick="event.stopPropagation(); window._toggleCommentAllow('${p.id}',${isAllowComment}); document.getElementById('${menuId}').classList.add('hidden');"
                class="w-full text-left px-4 py-3 text-sm font-bold flex items-center gap-3 border-b border-gray-50
                  ${isPrivate ? "text-gray-400 bg-gray-50 cursor-not-allowed" : "text-gray-700 hover:bg-gray-50"}"
                ${isPrivate ? "disabled" : ""}>
                <i class="fa-solid ${isAllowComment ? "fa-comment-slash" : "fa-comment"} w-4 text-center"></i>
                ${isAllowComment ? "コメントをオフにする" : "コメントをオンにする"}
              </button>
              <button onclick="event.stopPropagation(); window._editMyPost('${p.id}'); document.getElementById('${menuId}').classList.add('hidden');"
                class="w-full text-left px-4 py-3 text-blue-600 hover:bg-blue-50 text-sm font-bold flex items-center gap-3 border-b border-gray-50">
                <i class="fa-solid fa-pencil w-4 text-center"></i> 編集
              </button>
              <button onclick="event.stopPropagation(); window._deleteMyPost('${p.id}'); document.getElementById('${menuId}').classList.add('hidden');"
                class="w-full text-left px-4 py-3 text-red-500 hover:bg-red-50 text-sm font-bold flex items-center gap-3">
                <i class="fa-solid fa-trash w-4 text-center"></i> 削除
              </button>
            </div>
          </div>
        </div>
        ${p.isEdited ? `<div class="text-[10px] text-gray-400 mb-1"><i class="fa-solid fa-pencil"></i> 編集済み ${formatDate(p.editedAt)}</div>` : ""}
        <div class="flex items-center gap-3 text-xs text-gray-400">
          <span>${formatDate(p.timestamp)}</span>
          <span class="flex items-center gap-1"><i class="fa-solid fa-heart text-pink-400"></i>${p.likes || 0}</span>
          ${isAllowComment ? `<span class="flex items-center gap-1 ml-2"><i class="fa-regular fa-comment"></i>${p.commentCount || 0}</span>` : ""}
        </div>
      </div>`;
  }).join("");
}

// 投稿を開く（ページを閉じてからopenDetail）
window._maOpenPost = (postId) => {
  document.getElementById("myarticle-page")?.classList.add("hidden");
  document.getElementById("myarticle-page")?.classList.remove("flex");
  window.history.replaceState({}, "", "/");
  window.openDetail?.(postId);
};

// ── メニュー制御 ──
window._toggleArticleMenu = (e, menuId) => {
  e.stopPropagation();
  document.querySelectorAll(".article-menu-dropdown").forEach(d => {
    if (d.id !== menuId) d.classList.add("hidden");
  });
  document.getElementById(menuId)?.classList.toggle("hidden");
};
document.addEventListener("click", () => {
  document.querySelectorAll(".article-menu-dropdown").forEach(d => d.classList.add("hidden"));
});

// ── 非公開トグル ──
window._togglePrivate = async (postId, current) => {
  const { isAdmin, allPostsCache } = getState();
  const post = allPostsCache?.find(p => p.id === postId);
  if (!isAdmin && post?.adminLockedPrivate) {
    showToast("管理者の制限により変更できません", "error"); return;
  }
  const newVal = !current;
  try {
    const data = { isPrivate: newVal };
    if (newVal) data.allowComment = false;
    await updateDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId), data);
    if (post) { post.isPrivate = newVal; if (newVal) post.allowComment = false; }
    showToast(newVal ? "非公開にしました" : "公開しました", "success");
    renderMyArticleList();
  } catch (e) { showToast("変更失敗: " + e.message, "error"); }
};

// ── コメント許可トグル ──
window._toggleCommentAllow = async (postId, current) => {
  const { allPostsCache } = getState();
  const post = allPostsCache?.find(p => p.id === postId);
  const newVal = !current;
  if (post?.isPrivate && newVal) {
    showToast("非公開の記事ではコメントをオンにできません", "error"); return;
  }
  try {
    await updateDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId), { allowComment: newVal });
    if (post) post.allowComment = newVal;
    showToast(newVal ? "コメントをオンにしました" : "コメントをオフにしました", "success");
    renderMyArticleList();
  } catch (e) { showToast("変更失敗: " + e.message, "error"); }
};

// ── 投稿編集 ──
window._editMyPost = (postId) => {
  closeMyArticlePage();
  setTimeout(() => { window.location.href = `edit.html?post=${postId}`; }, 50);
};

// ── ★★★ 投稿削除（Firestore + Drive画像 + PDF + コメント） ★★★ ──
window._deleteMyPost = async (postId) => {
  if (!confirm("この投稿を削除しますか？\n※添付画像・アイコン画像も削除されます。")) return;

  const { allPostsCache } = getState();
  const post = allPostsCache?.find(p => p.id === postId);

  try {
    // ① コメントサブコレクションを先に削除
    const cmSnap = await getDocs(
      collection(db, "artifacts", APP_ROOM_ID, "public", "data", `comments_${postId}`)
    );
    if (!cmSnap.empty) {
      await Promise.all(cmSnap.docs.map(d => deleteDoc(d.ref)));
    }

    // ② PDFをGASで削除（fire and forget）
    //    IMAGE_GAS は uploadImage / deletePdf / deleteImage / deleteFile を一括処理
    const pdfs = post?.pdfUrls ?? (post?.pdfUrl ? [{ url: post.pdfUrl }] : []);
    pdfs.forEach(pdf => {
      if (!pdf?.url) return;
      fetch(IMAGE_GAS_URL, {
        method: "POST",
        body: JSON.stringify({ action: "deletePdf", url: pdf.url }),
      }).catch(() => {});
    });

    // ③ Firestoreの投稿削除 + Drive画像削除
    //    window.deletePostWithImages は main.js で定義:
    //      - getDoc → 画像URLを取得
    //      - deleteDoc → Firestoreから削除
    //      - 画像URLごとに GAS deleteFile を fire-and-forget
    if (typeof window.deletePostWithImages === "function") {
      await window.deletePostWithImages(postId);
    } else {
      // フォールバック（main.js が未ロードの場合）
      await deleteDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId));
    }

    showToast("削除しました", "success");
    renderMyArticleList();
  } catch (e) {
    showToast("削除失敗: " + e.message, "error");
  }
};

// ── コメント一覧 ──
async function _renderMyCommentList() {
  const { currentUser, allPostsCache } = getState();
  const c = document.getElementById("mycomment-list");
  if (!c || !currentUser) return;
  c.innerHTML = `<div class="text-center py-6 text-gray-400 text-xs">読み込み中…</div>`;

  try {
    const comments = [];
    for (const post of (allPostsCache ?? [])) {
      const snap = await getDocs(query(
        collection(db, "artifacts", APP_ROOM_ID, "public", "data", `comments_${post.id}`),
        where("authorId", "==", currentUser.uid)
      ));
      snap.docs.forEach(d => comments.push({
        id: d.id, postId: post.id, postTitle: post.text, ...d.data()
      }));
    }
    comments.sort((a, b) => (b.timestamp?.seconds || 0) - (a.timestamp?.seconds || 0));

    if (!comments.length) {
      c.innerHTML = `<div class="text-center py-12 text-gray-400 text-sm">コメントがありません</div>`;
      return;
    }

    c.innerHTML = comments.map(cm => `
      <div class="bg-white border border-gray-100 rounded-xl p-4 shadow-sm hover:shadow-md transition-shadow cursor-pointer"
        onclick="window._maOpenComment('${cm.postId}','${cm.id}')">
        <div class="text-xs text-orange-600 font-bold mb-1 truncate">${escHtml(cm.postTitle ?? "")}</div>
        <p class="text-sm text-gray-700 mb-2 line-clamp-2 whitespace-pre-wrap break-words">${escHtml(cm.text ?? "")}</p>
        <div class="flex items-center justify-between">
          <span class="text-xs text-gray-400">${formatDate(cm.timestamp)}</span>
          <button onclick="event.stopPropagation(); window._deleteMyComment('${cm.postId}','${cm.id}')"
            class="text-xs text-red-400 hover:text-red-600 flex items-center gap-1">
            <i class="fa-solid fa-trash"></i> 削除
          </button>
        </div>
      </div>`).join("");
  } catch (_) {
    c.innerHTML = `<div class="text-center py-8 text-gray-400 text-xs">読み込みに失敗しました</div>`;
  }
}

// コメントをタップ → 投稿を開いてコメント位置へスクロール
window._maOpenComment = (postId, commentId) => {
  document.getElementById("myarticle-page")?.classList.add("hidden");
  document.getElementById("myarticle-page")?.classList.remove("flex");
  window.history.replaceState({}, "", "/");
  window.openDetail?.(postId);

  let tries = 0;
  const interval = setInterval(() => {
    const el = document.getElementById(`comment-${commentId}`);
    if (el) {
      clearInterval(interval);
      window.scrollToComment?.(commentId);
    } else if (++tries > 30) {
      clearInterval(interval);
    }
  }, 100);
};

// コメント削除
window._deleteMyComment = async (postId, commentId) => {
  if (!confirm("このコメントを削除しますか？")) return;
  try {
    await deleteDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", `comments_${postId}`, commentId));
    await updateDoc(
      doc(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId),
      { commentCount: increment(-1) }
    ).catch(() => {});
    showToast("コメントを削除しました", "success");
    _renderMyCommentList();
  } catch (e) { showToast("削除失敗: " + e.message, "error"); }
};

window.openMyArticlePage  = openMyArticlePage;
window.closeMyArticlePage = closeMyArticlePage;