// ============================================================
// main.js — エントリーポイント
// ※ import は必ずファイル先頭にまとめること（ESモジュール仕様）
// ============================================================

// ── すべての import を先頭に集約 ──────────────────────────────
import {
  doc, updateDoc, increment,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

import { db }          from "./firebase.js";
import { APP_ROOM_ID } from "./config.js";

import {
  initAuth, selectGoogleLogin, logout,
  registerNewUser, setupUserStatusListener,
} from "./auth.js";

import {
  openAdminModal, closeAdminModal,
  setDowntime, executeModerationAction,
} from "./admin.js";

import {
  toggleNotifPanel, closeNotifPanel, setupNotificationListener,
} from "./notification.js";

import {
  openPostForm, closePostForm, submitPost,
  togglePreviewMode, saveDraft, clearDraft,
  openPostSettings, closePostSettings,
} from "./post.js";

import { openDetail, closeDetail } from "./detail.js";

import {
  initTimelineListener, setStyleFilter,
  toggleSortMode, toggleSortOrder,
  renderTimeline, updateStyleFilterUI,
  updateFilterUI, saveFilterSettings, updateLikeUI,
} from "./timeline.js";

import {
  getState, setState, loadPersistedFilters,
} from "./store.js";

import { showToast } from "./ui.js";

// ── グローバル公開（HTML の onclick 属性から呼べるようにする）────

// 認証
window.selectGoogleLogin = selectGoogleLogin;
window.logout            = logout;
window.registerNewUser   = registerNewUser;

// 管理者
window.openAdminModal          = openAdminModal;
window.closeAdminModal         = closeAdminModal;
window.setDowntime             = setDowntime;
window.executeModerationAction = executeModerationAction;

// 通知
window.toggleNotifPanel = toggleNotifPanel;
window.closeNotifPanel  = closeNotifPanel;

// 投稿フォーム
window.openPostForm      = openPostForm;
window.closePostForm     = closePostForm;
window.submitPost        = submitPost;
window.togglePreviewMode = togglePreviewMode;
window.saveDraft         = saveDraft;
window.clearDraft        = clearDraft;
window.openPostSettings  = openPostSettings;
window.closePostSettings = closePostSettings;

// タイムライン・フィルター
window.setStyleFilter     = setStyleFilter;
window.toggleSortMode     = toggleSortMode;
window.toggleSortOrder    = toggleSortOrder;
window.saveFilterSettings = saveFilterSettings;

// 詳細
window.openDetail  = openDetail;
window.closeDetail = closeDetail;

// ログインモーダルを閉じる
window.closeLoginRequired = () => {
  document.getElementById("login-required-modal")?.classList.add("hidden");
};

// ユーザー名クリック → ドロップダウン or ログインモーダル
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

// 検索リセット（ロゴクリック用）
window.resetSearch = () => {
  setState({ searchQuery: "", searchQNum: "", searchPageNum: "" });
  const input = document.getElementById("search-input");
  if (input) input.value = "";
  renderTimeline();
};

// ── 初期化 ────────────────────────────────────────────────────

loadPersistedFilters();
updateStyleFilterUI();

document.getElementById("logout-btn")
  ?.addEventListener("click", logout);

document.getElementById("search-input")
  ?.addEventListener("input", (e) => {
    setState({ searchQuery: e.target.value.toLowerCase().trim() });
    renderTimeline();
  });

// タイムラインのクリック（イベント委譲）
document.getElementById("timeline")
  ?.addEventListener("click", (e) => {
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

document.getElementById("detail-view")
  ?.addEventListener("click", (e) => {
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

// ── 認証コールバック ──────────────────────────────────────────

initAuth({
  onLoggedIn: (user) => {
    setupUserStatusListener(user.uid);
    setupNotificationListener();
    initTimelineListener();
    updateFilterUI();
    _openDetailFromURL();
  },
  onNeedsRegistration: () => {
    showToast("表示名を設定してください", "info");
  },
  onReady: () => {
    initTimelineListener();
    updateFilterUI();
    _openDetailFromURL();
  },
  onGuest: () => {},
});

function _openDetailFromURL() {
  const postId = new URLSearchParams(location.search).get("post");
  if (postId) openDetail(postId);
}

// ── いいね処理 ────────────────────────────────────────────────

async function handleLike(postId) {
  if (!postId) return;
  const key    = `liked_${postId}`;
  const liked  = localStorage.getItem(key) === "true";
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