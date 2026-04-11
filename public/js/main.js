import { doc, updateDoc, increment } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { db } from "./firebase.js";
import { APP_ROOM_ID } from "./config.js";
import { initAuth, selectGoogleLogin, logout, registerNewUser, setupUserStatusListener } from "./auth.js";
import { openAdminModal, closeAdminModal, setDowntime, executeModerationAction } from "./admin.js";
import { toggleNotifPanel, closeNotifPanel, setupNotificationListener } from "./notification.js";
import { openDetail, closeDetail } from "./detail.js";
import { openAccountPage, closeAccountPage, changeUserNameFromAccount, saveAccountBio, toggleNameHistoryPublic, toggleBioPublic } from "./account.js";
import { initTimelineListener, setStyleFilter, toggleSortMode, toggleSortOrder, renderTimeline, updateStyleFilterUI, updateFilterUI, saveFilterSettings, updateLikeUI } from "./timeline.js";
import { getState, setState, loadPersistedFilters } from "./store.js";
import { showToast } from "./ui.js";

window.selectGoogleLogin      = selectGoogleLogin;
window.logout                 = logout;
window.registerNewUser        = registerNewUser;
window.openAdminModal         = openAdminModal;
window.closeAdminModal        = closeAdminModal;
window.setDowntime            = setDowntime;
window.executeModerationAction= executeModerationAction;
window.toggleNotifPanel       = toggleNotifPanel;
window.closeNotifPanel        = closeNotifPanel;
// 投稿フォームは edit.html で管理
window.openPostForm = (isEditMode = false, postId = null) => {
  const { isGuestMode } = getState();
  if (isGuestMode) {
    document.getElementById("login-required-modal")?.classList.remove("hidden");
    return;
  }
  const url = postId ? `edit.html?post=${postId}` : "edit.html";
  window.location.href = url;
};
// 以下は edit.html 側で定義済みのため index.html では不要だが念のため空実装
window.closePostForm    = () => {};
window.submitPost       = () => {};
window.togglePreviewMode= () => {};
window.saveDraft        = () => {};
window.clearDraft       = () => {};
window.openPostSettings = () => {};
window.closePostSettings= () => {};
window.setStyleFilter         = setStyleFilter;
window.toggleSortMode         = toggleSortMode;
window.toggleSortOrder        = toggleSortOrder;
window.saveFilterSettings     = saveFilterSettings;
window.openDetail             = openDetail;
window.closeDetail            = closeDetail;
window.openAccountPage        = openAccountPage;
window.closeAccountPage       = closeAccountPage;
window.changeUserNameFromAccount = changeUserNameFromAccount;
window.saveAccountBio         = saveAccountBio;
window.toggleNameHistoryPublic = toggleNameHistoryPublic;
window.toggleBioPublic        = toggleBioPublic;

window.closeLoginRequired = () => {
  document.getElementById("login-required-modal")?.classList.add("hidden");
};
window.handleUserNameClick = () => {
  const { isGuestMode } = getState();
  if (isGuestMode) {
    document.getElementById("login-required-modal")?.classList.remove("hidden");
  } else {
    document.getElementById("user-dropdown")?.classList.toggle("hidden");
  }
};
window.closeUserDropdown = () => {
  document.getElementById("user-dropdown")?.classList.add("hidden");
};
window.resetSearch = () => {
  setState({ searchQuery: "", searchQNum: "", searchPageNum: "" });
  const input = document.getElementById("search-input");
  if (input) input.value = "";
  renderTimeline();
};

loadPersistedFilters();
updateStyleFilterUI();

// ── URLに投稿IDがあるか初期チェック ──
// リロード時に投稿詳細を即時表示し、タイムラインの初期読み込みを遅延させる
const _initialPostId = new URLSearchParams(location.search).get("post");

// タイムラインの初期化（遅延対応）
let _timelineInited = false;
function _ensureTimeline() {
  if (_timelineInited) return;
  _timelineInited = true;
  initTimelineListener();
}

// 詳細を閉じたときにタイムラインが未初期化なら起動
const _origCloseDetail = window.closeDetail;
window.closeDetail = () => {
  _origCloseDetail();
  _ensureTimeline();
};

// ── イベント設定 ──

document.getElementById("logout-btn")?.addEventListener("click", logout);

document.getElementById("search-input")?.addEventListener("input", (e) => {
  setState({ searchQuery: e.target.value.toLowerCase().trim() });
  renderTimeline();
});

document.getElementById("timeline")?.addEventListener("click", (e) => {
  const hashtag = e.target.closest(".hashtag");
  if (hashtag) {
    e.stopPropagation();
    const tag = hashtag.dataset.hashtag;
    setState({ searchQuery: "#" + tag });
    const input = document.getElementById("search-input");
    if (input) input.value = "#" + tag;
    renderTimeline();
    return;
  }
  const likeBtn = e.target.closest(".like-btn");
  if (likeBtn) {
    e.stopPropagation();
    if (likeBtn.dataset.guest === "true") {
      document.getElementById("login-required-modal")?.classList.remove("hidden");
      return;
    }
    handleLike(likeBtn.dataset.postId);
    return;
  }
  if (e.target.closest(".author-link")) { e.stopPropagation(); return; }
  const card = e.target.closest(".so-card");
  if (card?.dataset.postId) openDetail(card.dataset.postId);
});

document.getElementById("detail-view")?.addEventListener("click", (e) => {
  if (e.target.closest("#btn-close-404")) closeDetail();
});

document.addEventListener("click", (e) => {
  if (!e.target.closest("#user-dropdown") && !e.target.closest("#current-user-name")) {
    document.getElementById("user-dropdown")?.classList.add("hidden");
  }
  if (!e.target.closest("#notif-panel") && !e.target.closest("#notif-bell-btn")) {
    document.getElementById("notif-panel")?.classList.add("hidden");
  }
});

// ── 認証初期化 ──
initAuth({
  onLoggedIn: (user) => {
    setupUserStatusListener(user.uid);
    setupNotificationListener();
    updateFilterUI();
    if (_initialPostId) {
      // 投稿URLに直接アクセス: 投稿だけ取得してタイムラインは後回し
      openDetail(_initialPostId);
      // バックグラウンドでタイムラインも準備（戻ったとき即表示できるよう）
      setTimeout(_ensureTimeline, 2000);
    } else {
      _ensureTimeline();
    }
  },
  onNeedsRegistration: () => {
    showToast("表示名を設定してください", "info");
  },
  onReady: () => {
    updateFilterUI();
    if (_initialPostId) {
      openDetail(_initialPostId);
      setTimeout(_ensureTimeline, 2000);
    } else {
      _ensureTimeline();
    }
  },
  onGuest: () => {},
});

// ── いいね処理 ──
async function handleLike(postId) {
  if (!postId) return;
  const key   = "liked_" + postId;
  const liked = localStorage.getItem(key) === "true";
  const newVal = !liked;
  localStorage.setItem(key, String(newVal));
  updateLikeUI(postId, newVal);
  try {
    await updateDoc(
      doc(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId),
      { likes: increment(newVal ? 1 : -1) }
    );
  } catch (_) {
    localStorage.setItem(key, String(liked));
    updateLikeUI(postId, liked);
    showToast("いいねに失敗しました", "error");
  }
}