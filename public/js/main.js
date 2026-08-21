// js/main.js  — StudyOrange メインエントリ

import { doc, updateDoc, increment, getDoc, deleteDoc } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { db } from "./firebase.js";
import { APP_ROOM_ID, IMAGE_GAS_URL } from "./config.js";
import { initAuth, selectGoogleLogin, logout, registerNewUser, setupUserStatusListener } from "./auth.js";
import { openAdminModal, closeAdminModal, setDowntime, executeModerationAction,
         openAdminMailModal, closeAdminMailModal, openModerationModal, closeModerationModal,
         setupDowntimeListener, isDowntimeRestricted } from "./admin.js";
import { toggleNotifPanel, closeNotifPanel, setupNotificationListener, writeNotification } from "./notification.js";
import { openDetail, closeDetail } from "./detail.js";
import { openAccountPage, closeAccountPage, changeUserNameFromAccount,
         saveAccountBio, toggleNameHistoryPublic, toggleBioPublic } from "./account.js";
import { openMyArticlePage, closeMyArticlePage } from "./myarticle.js";
import { initTimelineListener, setStyleFilter, toggleSortMode, toggleSortOrder,
         renderTimeline, updateStyleFilterUI, updateFilterUI, saveFilterSettings, updateLikeUI,
         scrollTimelineTop, setSortMode, cycleSortMode } from "./timeline.js";
import { buildPostUrl as clientBuildPostUrl, extractPostIdFromUrl } from "./url-utils.js";
import { getState, setState, loadPersistedFilters } from "./store.js";
import { showToast } from "./ui.js";

// ── グローバル公開 ──────────────────────────────────
window.selectGoogleLogin       = selectGoogleLogin;
window.logout                  = logout;
window.registerNewUser         = registerNewUser;
window.openAdminModal          = openAdminModal;
window.closeAdminModal         = closeAdminModal;
window.setDowntime             = setDowntime;
window.executeModerationAction = executeModerationAction;
window.openAdminMailModal      = openAdminMailModal;
window.closeAdminMailModal     = closeAdminMailModal;
window.openModerationModal     = openModerationModal;
window.closeModerationModal    = closeModerationModal;
window.isDowntimeRestricted    = isDowntimeRestricted;
window.toggleNotifPanel        = toggleNotifPanel;
window.closeNotifPanel         = closeNotifPanel;

window.openPostForm = (isEditMode = false, postId = null) => {
  const { isGuestMode } = getState();
  if (isGuestMode) {
    document.getElementById("login-required-modal")?.classList.remove("hidden");
    return;
  }
  window.location.href = postId ? `edit.html?post=${postId}` : "edit.html";
};
window.closePostForm     = () => {};
window.submitPost        = () => {};
window.togglePreviewMode = () => {};
window.saveDraft         = () => {};
window.clearDraft        = () => {};
window.openPostSettings  = () => {};
window.closePostSettings = () => {};

window.setStyleFilter          = setStyleFilter;
window.toggleSortMode          = toggleSortMode;
window.toggleSortOrder         = toggleSortOrder;
window.setSortMode             = setSortMode;
window.cycleSortMode           = cycleSortMode;
window.saveFilterSettings      = saveFilterSettings;
window.openDetail              = openDetail;
window.closeDetail             = closeDetail;
window.openAccountPage         = openAccountPage;
window.closeAccountPage        = closeAccountPage;
window.changeUserNameFromAccount = changeUserNameFromAccount;
window.saveAccountBio          = saveAccountBio;
window.toggleNameHistoryPublic = toggleNameHistoryPublic;
window.toggleBioPublic         = toggleBioPublic;
window.openMyArticlePage       = openMyArticlePage;
window.closeMyArticlePage      = closeMyArticlePage;

window._getMyUid = () => {
  const { currentUser } = getState();
  return currentUser?.uid ?? "";
};

window.closeLoginRequired = () => {
  document.getElementById("login-required-modal")?.classList.add("hidden");
};

window.showLoginWithReason = (reason) => {
  const el = document.getElementById("login-modal-reason");
  if (el) el.textContent = reason || "この機能を使うにはログインしましょう。";
  document.getElementById("login-required-modal")?.classList.remove("hidden");
};

window._requireLogin = (feature) => {
  const msgs = {
    like:    "いいねを押すにはログインしましょう。",
    post:    "投稿をするにはログインしましょう。",
    comment: "コメントをするにはログインしましょう。",
    reply:   "返信をするにはログインしましょう。",
    follow:  "フォローをするにはログインしましょう。",
    save:    "保存をするにはログインしましょう。",
  };
  window.showLoginWithReason(msgs[feature] || "この機能を使うにはログインしましょう。");
};

// ── ダークモード制御 ────────────────────────────────────────
function _applyDarkMode(enabled) {
  document.body.classList.toggle("dark-mode", enabled);
  const statusEl = document.getElementById("dark-mode-status");
  if (statusEl) statusEl.textContent = enabled ? "オン" : "オフ";
}
_applyDarkMode(localStorage.getItem("so_dark_mode") === "1");

window.toggleDarkMode = async () => {
  const next = !document.body.classList.contains("dark-mode");
  _applyDarkMode(next);
  localStorage.setItem("so_dark_mode", next ? "1" : "0");
  const { currentUser } = getState();
  if (currentUser) {
    try {
      const { db } = await import("./firebase.js");
      const { doc, updateDoc } = await import("https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js");
      await updateDoc(
        doc(db, "artifacts", APP_ROOM_ID, "public", "data", "users", currentUser.uid),
        { darkMode: next }
      );
    } catch(_) {}
  }
};

window._syncDarkModeFromFirestore = async (uid) => {
  try {
    const { db } = await import("./firebase.js");
    const { doc, getDoc } = await import("https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js");
    const snap = await getDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", "users", uid));
    if (snap.exists() && typeof snap.data().darkMode === "boolean") {
      _applyDarkMode(snap.data().darkMode);
      localStorage.setItem("so_dark_mode", snap.data().darkMode ? "1" : "0");
    }
  } catch(_) {}
};

// ── PWAインストールバナー
let _pwaPrompt = null;

function _showPWABanner() {
  if (localStorage.getItem("pwa-banner-dismissed")) return;
  if (window.matchMedia("(display-mode: standalone)").matches) return;
  const banner = document.getElementById("pwa-install-banner");
  if (banner) banner.style.display = "flex";
}

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  _pwaPrompt = e;
  setTimeout(_showPWABanner, 3000);
});

const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
const isSafari = /safari/i.test(navigator.userAgent) && !/chrome/i.test(navigator.userAgent);
if (isIOS && isSafari) setTimeout(_showPWABanner, 3000);

window.triggerPWAInstall = async () => {
  const banner = document.getElementById("pwa-install-banner");
  if (_pwaPrompt) {
    _pwaPrompt.prompt();
    const { outcome } = await _pwaPrompt.userChoice;
    if (outcome === "accepted") {
      if (banner) banner.style.display = "none";
      localStorage.setItem("pwa-banner-dismissed", "1");
    }
    _pwaPrompt = null;
  } else {
    alert("ホーム画面に追加する方法：\n\n① 画面下の「共有」ボタン（四角に矢印）をタップ\n② 「ホーム画面に追加」をタップ\n③「追加」をタップ");
    if (banner) banner.style.display = "none";
    localStorage.setItem("pwa-banner-dismissed", "1");
  }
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
  const area = document.getElementById("search-message-area");
  if (area) area.classList.add("hidden");
  setState({ searchQuery: "", searchQNum: "", searchPageNum: "" });
  const input = document.getElementById("search-input");
  if (input) input.value = "";
  renderTimeline();
  scrollTimelineTop();
};

window.executeSearch = () => {
  const input = document.getElementById("search-input");
  const val   = input?.value?.trim() || "";

  if (typeof window._performRealtimeSearch === "function") {
    window._performRealtimeSearch(val);
  } else {
    if (!val) {
      window.resetSearch();
      return;
    }
    setState({ searchQuery: val.toLowerCase() });
    renderTimeline();
  }
};

loadPersistedFilters();
updateStyleFilterUI();

// ── 初回ロード時の post パラメータ取得 ──────────────
const _shareMatch    = location.pathname.match(/^\/share\/([^/?]+)/);
const _initialPostId = window.__INITIAL_POST_ID__
                     || new URLSearchParams(location.search).get("post")
                     || (_shareMatch ? _shareMatch[1] : null)
                     || extractPostIdFromUrl(location.pathname);
const _fromMyarticle = new URLSearchParams(location.search).get("from") === "myarticle";

if (_fromMyarticle) {
  const _setDetailHeader = () => {
    const el = document.getElementById("detail-header-title");
    if (el) el.textContent = "自分の記事一覧に戻る";
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", _setDetailHeader, { once: true });
  } else {
    _setDetailHeader();
    setTimeout(_setDetailHeader, 500);
  }
}

if (_initialPostId) {
  requestAnimationFrame(() => {
    if (!_detailOpened) {
      openDetail(_initialPostId, true);
      _detailOpened = true;
      setTimeout(_ensureTimeline, 2000);
    }
    const style = document.getElementById("ssr-skeleton-style");
    if (style) style.remove();
  });
}

let _timelineInited = false;
function _ensureTimeline() {
  if (_timelineInited) return;
  _timelineInited = true;
  initTimelineListener();
}

if (!_initialPostId) {
  requestAnimationFrame(() => _ensureTimeline());
}

let _detailOpened = false;

// ── イベント設定 ─────────────────────────────────────
document.getElementById("logout-btn")?.addEventListener("click", logout);

document.getElementById("search-input")?.addEventListener("input", (e) => {
  const val = e.target.value.toLowerCase().trim();
  setState({ searchQuery: val });
  renderTimeline();
});

document.getElementById("search-input")?.addEventListener("keydown", (e) => {
  if (e.key === "Enter") window.executeSearch?.();
});

const _fabBtn = document.getElementById("fab-btn");
const _pwaBanner = document.getElementById("pwa-install-banner");
const _pwaObserver = new MutationObserver(() => {
  if (_pwaBanner && _fabBtn) {
    const isVisible = _pwaBanner.style.display !== "none" && _pwaBanner.style.display !== "";
    _fabBtn.classList.toggle("pwa-visible", isVisible);
  }
});
if (_pwaBanner) _pwaObserver.observe(_pwaBanner, { attributes: true, attributeFilter: ["style"] });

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
    e.preventDefault(); // 親要素 <a> の遷移（投稿を開く動作）を防止
    if (likeBtn.dataset.guest === "true") {
      document.getElementById("login-required-modal")?.classList.remove("hidden");
      return;
    }
    handleLike(likeBtn.dataset.postId);
    return;
  }

  // 内部リンク（著者名など）の伝播阻止
  if (e.target.closest(".author-link") || e.target.closest(".so-card-author")) {
    e.preventDefault(); // 親要素 <a> の遷移（投稿を開く動作）を防止
    e.stopPropagation();
    return;
  }

  const card = e.target.closest(".so-card");
  if (card?.dataset.postId) {
    e.preventDefault(); // href遷移をキャンセル
    openDetail(card.dataset.postId);
    return;
  }

  const qCard = e.target.closest(".so-q-card");
  if (qCard?.dataset.postId) {
    e.preventDefault(); // href遷移をキャンセル
    openDetail(qCard.dataset.postId);
    return;
  }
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

// ── 認証初期化 ────────────────────────────────────────
initAuth({
  onLoggedIn: (user) => {
    setupUserStatusListener(user.uid);
    setupNotificationListener();
    setupDowntimeListener();
    updateFilterUI();
    window._syncDarkModeFromFirestore?.(user.uid);
    if (_initialPostId && !_detailOpened) {
      _detailOpened = true;
      openDetail(_initialPostId, true);
    }
    if (_timelineInited) renderTimeline();
    else _ensureTimeline();
  },
  onNeedsRegistration: () => {
    showToast("表示名を設定してください", "info");
  },
  onReady: () => {
    setupDowntimeListener();
    updateFilterUI();
    if (_initialPostId && !_detailOpened) {
      _detailOpened = true;
      openDetail(_initialPostId, true);
    }
    if (_timelineInited) renderTimeline();
    else _ensureTimeline();
  },
  onGuest: () => {},
});

// ── いいね処理 ────────────────────────────────────────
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
    if (newVal) {
      const { allPostsCache, currentUser } = getState();
      const post = allPostsCache?.find(p => p.id === postId);
      if (post && post.authorId && post.authorId !== currentUser?.uid) {
        const senderName = currentUser?.displayName ?? "誰か";
        writeNotification(post.authorId, {
          type: "like",
          title: senderName + "さんがいいねしました",
          body: post.text ?? "",
          postId: postId,
        });
      }
    }
  } catch (_) {
    localStorage.setItem(key, String(liked));
    updateLikeUI(postId, liked);
    showToast("いいねに失敗しました", "error");
  }
}

// ── 画像削除ヘルパー ──────────────────────────────────
function _extractAllImageUrls(postData) {
  const urls = new Set();
  (postData.images ?? []).forEach(img => {
    const url = typeof img === "string" ? img : img?.src;
    if (url?.startsWith("http")) urls.add(url);
  });
  (postData.iconFolders ?? []).forEach(folder => {
    (folder.images ?? []).forEach(url => {
      if (url?.startsWith("http")) urls.add(url);
    });
  });
  return [...urls];
}

async function _deleteDriveFile(url) {
  try {
    await fetch(IMAGE_GAS_URL, {
      method: "POST",
      body: JSON.stringify({ action: "deleteFile", fileUrl: url }),
    });
  } catch (e) {
    console.warn("Drive 画像削除スキップ:", url, e.message);
  }
}

window.deletePostWithImages = async (postId) => {
  if (!postId) return;
  const postRef  = doc(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId);
  const postSnap = await getDoc(postRef);
  const imageUrls = postSnap.exists() ? _extractAllImageUrls(postSnap.data()) : [];
  await deleteDoc(postRef);
  if (imageUrls.length > 0) {
    imageUrls.forEach(url => _deleteDriveFile(url));
  }
};

window.deleteOrphanedImages = async (oldUrls, newUrls) => {
  const newSet   = new Set(newUrls);
  const toDelete = oldUrls.filter(url => !newSet.has(url));
  toDelete.forEach(url => _deleteDriveFile(url));
};

// ── ★ 科目マスタ（edit.html の POST_SUBJECT_MAP と統一） ──────────
// edit.html の subjects フィールドに保存される名前と完全一致させること。
// ここを変更した場合は edit.html の POST_SUBJECT_MAP も同様に更新すること。
const SUBJECTS = {
  elementary: [
    "算数", "国語", "理科", "社会", "英語",
    "道徳", "生活", "図工・美術", "体育",
  ],
  junior: [
    "数学", "英語", "国語", "理科", "社会",
    "歴史", "地理", "公民", "技術・家庭", "保健体育", "美術", "音楽",
  ],
  high: [
    "数学Ⅰ・A", "数学Ⅱ・B", "数学Ⅲ・C",
    "英語", "国語", "現代文", "古文・漢文",
    "物理", "化学", "生物", "地学",
    "日本史", "世界史", "地理",
    "政治経済", "倫理", "情報", "保健体育",
  ],
};

// ── ★ 科目フィルター用の post マッチング関数 ──────────────────────
// timeline.js がまだ post.subjects を参照していない場合の互換レイヤー。
// applySearchFilter → renderTimeline の流れで使われる。
// timeline.js 側で post.subjects のフィルタリングが実装されたら
// この関数は削除・統合してください。
window._postMatchesSubjectFilter = (post) => {
  const sub = window._sfActiveSubject;
  if (!sub) return true; // 科目未選択 → すべて通す

  // ① post.subjects フィールドで照合（edit.html で新設したフィールド）
  if (Array.isArray(post.subjects) && post.subjects.length > 0) {
    return post.subjects.includes(sub);
  }

  // ② subjects フィールドがない旧投稿 → タグ・タイトル・本文で部分一致フォールバック
  const haystack = [
    post.text ?? "",
    ...(post.tags ?? []),
  ].join(" ").toLowerCase();
  return haystack.includes(sub.toLowerCase());
};

// ── 検索フィルター状態（一元管理）──────────────────────
window._sfActiveGrades      = [];
window._sfActiveTypes       = ["normal","workbook","past_exam","pdf_upload"];
window._sfActiveSubject     = "";
window._discussStatusFilter = "all";

window._updateDiscussBar = () => {
  const bar = document.getElementById("discuss-status-bar");
  if (!bar) return;
  const { activeStyleFilter } = (typeof getState === "function") ? getState() : {};
  const discussActive =
    document.getElementById("style-filter-discuss")?.classList.contains("active") ||
    document.getElementById("style-filter-discuss")?.getAttribute("aria-pressed") === "true" ||
    activeStyleFilter === "discuss";
  bar.style.display = discussActive ? "block" : "none";
};

window.setDiscussStatusFilter = (mode) => {
  window._discussStatusFilter = mode;
  ["all","open","resolved"].forEach(m => {
    const btn = document.getElementById(`dsf-${m}`);
    if (!btn) return;
    btn.style.background = m === mode ? "#f97316" : "transparent";
    btn.style.color      = m === mode ? "#fff"    : "#888";
  });
  renderTimeline();
};

window._sfSelectedRangeItems = [];

// ★ ① 絞り込みがON・パネル閉時の「絞り込みを開く」ボタンを制御
function _updateReopenBtn() {
  const area = document.getElementById("sf-reopen-area");
  if (!area) return;
  const isPanelHidden = document.getElementById("search-filter-panel")
    ?.classList.contains("hidden") ?? true;
  const hasActive =
    window._sfActiveGrades.length > 0 ||
    window._sfActiveTypes.length < 4  ||
    window._sfActiveSubject !== "";
  area.style.display = (hasActive && isPanelHidden) ? "block" : "none";
}

window.toggleSearchFilter = () => {
  const panel = document.getElementById("search-filter-panel");
  if (!panel) return;
  const opening = panel.classList.contains("hidden");
  panel.classList.toggle("hidden", !opening);
  const btn = document.getElementById("search-filter-btn");
  if (btn) btn.style.color = opening ? "#f97316" : "#64748b";
  if (opening) _sfSyncCheckboxes();
  // ★ パネル開閉に合わせて再開ボタンを更新
  _updateReopenBtn();
};

function _sfSyncCheckboxes() {
  document.querySelectorAll('input[name="sf-grade"]').forEach(el => {
    el.checked = window._sfActiveGrades.includes(el.value);
  });
  document.querySelectorAll('input[name="sf-type"]').forEach(el => {
    el.checked = window._sfActiveTypes.includes(el.value);
  });
  window.updateSfSubjects();
  const subInput = document.querySelector(`input[name="sf-subject"][value="${window._sfActiveSubject}"]`);
  if (subInput) subInput.checked = true;
}

window.updateSfGradeMode = () => {};

window.updateSfSubjects = () => {
  const checkedGrades = [...document.querySelectorAll('input[name="sf-grade"]:checked')]
    .map(x => x.value).filter(v => v);

  const subArea = document.getElementById("sf-subject-area");
  const subList = document.getElementById("sf-subjects");
  if (!subArea || !subList) return;

  // ★ edit.html と同じ SUBJECTS マスタから科目リストを生成
  const subjects = [...new Set(checkedGrades.flatMap(g => SUBJECTS[g] ?? []))];
  if (!subjects.length) {
    subArea.classList.add("hidden");
    document.getElementById("sf-range-area")?.classList.add("hidden");
    return;
  }
  subArea.classList.remove("hidden");

  const currentSub = window._sfActiveSubject;
  subList.innerHTML = [
    `<label class="so-chip-label" style="font-size:.72rem;"><input type="radio" name="sf-subject" value="" ${currentSub === "" ? "checked" : ""}> すべて</label>`,
    ...subjects.map(s =>
      `<label class="so-chip-label" style="font-size:.72rem;"><input type="radio" name="sf-subject" value="${s}" ${currentSub === s ? "checked" : ""}> ${s}</label>`
    ),
  ].join("");

  subList.querySelectorAll('input[name="sf-subject"]').forEach(radio => {
    radio.addEventListener("change", () => {
      const rangeArea = document.getElementById("sf-range-area");
      // 数学系科目の場合のみ範囲選択を表示
      const isMathSubject = ["数学", "数学Ⅰ・A", "数学Ⅱ・B", "数学Ⅲ・C", "算数"].includes(radio.value);
      if (rangeArea) rangeArea.classList.toggle("hidden", !isMathSubject || radio.value === "");
    });
  });

  const rangeArea = document.getElementById("sf-range-area");
  const isMathSelected = ["数学", "数学Ⅰ・A", "数学Ⅱ・B", "数学Ⅲ・C", "算数"].includes(currentSub);
  if (rangeArea) rangeArea.classList.toggle("hidden", !isMathSelected);
};

window.applySearchFilter = () => {
  window._sfActiveGrades  = [...document.querySelectorAll('input[name="sf-grade"]:checked')]
    .map(x => x.value).filter(v => v);
  window._sfActiveTypes   = [...document.querySelectorAll('input[name="sf-type"]:checked')]
    .map(x => x.value);
  window._sfActiveSubject = document.querySelector('input[name="sf-subject"]:checked')?.value ?? "";

  document.getElementById("search-filter-panel")?.classList.add("hidden");

  const btn = document.getElementById("search-filter-btn");
  const hasFilter =
    window._sfActiveGrades.length > 0 ||
    window._sfActiveTypes.length < 4  ||
    window._sfActiveSubject !== "";
  if (btn) btn.style.color = hasFilter ? "#f97316" : "#64748b";

  // ★ 科目フィルターバッジを表示（選択中の科目を視覚的に示す）
  _updateSubjectFilterBadge();
  // ★ 絞り込み中ボタンを更新
  _updateReopenBtn();

  renderTimeline();
  _wbUpdateToolVisibility();
};

// ★ 科目フィルターが適用中であることをUIに示すバッジ
function _updateSubjectFilterBadge() {
  const area = document.getElementById("search-filter-panel");
  // 既存バッジがあれば削除
  document.getElementById("sf-active-subject-badge")?.remove();

  const sub = window._sfActiveSubject;
  if (!sub) return;

  // 検索バーの直下に小さいバッジで「科目: 数学Ⅱ・B」を表示
  const badge = document.createElement("div");
  badge.id = "sf-active-subject-badge";
  badge.style.cssText =
    "display:flex;align-items:center;gap:6px;padding:4px 12px 6px;" +
    "font-size:.72rem;font-weight:700;color:#f97316;";
  badge.innerHTML =
    `<i class="fa-solid fa-tag" style="font-size:.65rem;"></i>` +
    `科目フィルター中: <span style="background:#fff7ed;border:1px solid #fed7aa;` +
    `padding:1px 8px;border-radius:20px;">${sub}</span>` +
    `<button onclick="window._clearSubjectFilter()" style="background:none;border:none;` +
    `cursor:pointer;color:#9ca3af;font-size:.8rem;padding:0 2px;" title="クリア">✕</button>`;

  const header = document.getElementById("main-header");
  if (header) header.insertAdjacentElement("afterend", badge);
}

// ★ 科目フィルタークリア
window._clearSubjectFilter = () => {
  window._sfActiveSubject = "";
  document.getElementById("sf-active-subject-badge")?.remove();
  const btn = document.getElementById("search-filter-btn");
  const hasOther =
    window._sfActiveGrades.length > 0 ||
    window._sfActiveTypes.length < 4;
  if (btn) btn.style.color = hasOther ? "#f97316" : "#64748b";
  renderTimeline();
};

window.resetSearchFilter = () => {
  window._sfActiveGrades        = [];
  window._sfActiveTypes         = ["normal","workbook","past_exam","pdf_upload"];
  window._sfActiveSubject       = "";
  window._sfSelectedRangeItems  = [];

  document.querySelectorAll('input[name="sf-type"]').forEach(x => x.checked = true);
  document.querySelectorAll('input[name="sf-grade"]').forEach(x => x.checked = false);
  document.getElementById("sf-subject-area")?.classList.add("hidden");
  document.getElementById("sf-range-area")?.classList.add("hidden");
  const rangeEl = document.getElementById("sf-selected-range");
  if (rangeEl) rangeEl.textContent = "";
  document.getElementById("sf-active-subject-badge")?.remove();

  const btn = document.getElementById("search-filter-btn");
  if (btn) btn.style.color = "#64748b";
  // ★ 絞り込みを開くボタンを非表示
  _updateReopenBtn();
  renderTimeline();
  _wbUpdateToolVisibility();
};

// ── 通報機能 ──────────────────────────────────────────
const REPORT_REASONS = [
  { value:"spam",       label:"スパム・宣伝" },
  { value:"harmful",    label:"誹謗中傷・嫌がらせ" },
  { value:"sexual",     label:"性的・不適切なコンテンツ" },
  { value:"copyright",  label:"著作権侵害", postOnly: true },
  { value:"misinform",  label:"誤った情報" },
  { value:"other",      label:"その他" },
];

let _reportType = null;
let _reportTargetId = null;
let _reportPostId = null;
let _reportReason = null;

window.openReportModal = (type, targetId, postId = null) => {
  const { isGuestMode } = getState();
  if (isGuestMode) {
    document.getElementById("login-required-modal")?.classList.remove("hidden");
    return;
  }
  _reportType     = type;
  _reportTargetId = targetId;
  _reportPostId   = postId;
  _reportReason   = null;

  const title = document.getElementById("report-modal-title");
  if (title) title.innerHTML = type === "post"
    ? '<i class="fa-solid fa-flag text-red-500"></i> 投稿を通報'
    : '<i class="fa-solid fa-flag text-red-500"></i> コメントを通報';

  const reasons = type === "post"
    ? REPORT_REASONS
    : REPORT_REASONS.filter(r => !r.postOnly);

  const list = document.getElementById("report-reasons-list");
  if (list) {
    list.innerHTML = reasons.map(r =>
      `<label style="display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:10px;
                     border:2px solid #e5e7eb;cursor:pointer;font-size:.85rem;font-weight:600;color:#374151;">
        <input type="radio" name="report-reason" value="${r.value}"
          onchange="window._selectReport('${r.value}')"
          style="width:16px;height:16px;accent-color:#f97316;">
        ${r.label}
      </label>`
    ).join("");
  }

  document.getElementById("report-other-input")?.classList.add("hidden");
  const submitBtn = document.getElementById("report-submit-btn");
  if (submitBtn) submitBtn.disabled = true;
  document.getElementById("report-modal")?.classList.remove("hidden");
};

window._selectReport = (val) => {
  _reportReason = val;
  const submitBtn = document.getElementById("report-submit-btn");
  if (submitBtn) submitBtn.disabled = false;
  document.getElementById("report-other-input")?.classList.toggle("hidden", val !== "other");
};

window.closeReportModal = () => {
  document.getElementById("report-modal")?.classList.add("hidden");
  _reportType = _reportTargetId = _reportPostId = _reportReason = null;
};

const REPORT_GAS_URL = "https://script.google.com/macros/s/AKfycbz70rN6yKSKXP9K00VfL0yodNheT71lzVR8MPynKJwu0ctVVrTLxWLa4y0XmY-nbSP8SA/exec";

window.submitReport = async () => {
  if (!_reportReason) return;
  const { currentUser, allPostsCache, allCommentsCache } = getState();
  const otherText    = document.getElementById("report-other-text")?.value?.trim() || "";
  const reason       = _reportReason === "other" ? ("その他: " + otherText) : _reportReason;
  const reporterUid  = currentUser?.uid  ?? "未ログイン";
  const reporterName = currentUser?.displayName ?? "不明";
  const origin       = window.location.origin;

  const btn = document.getElementById("report-submit-btn");
  if (btn) { btn.disabled = true; btn.textContent = "送信中…"; }

  try {
    let payload;
    if (_reportType === "post") {
      const post = allPostsCache?.find(p => p.id === _reportTargetId);
      payload = {
        action:      "reportPost",
        reason,
        postText:    post?.text    ?? "(取得失敗)",
        authorName:  post?.authorName ?? "(取得失敗)",
        postUrl:     post ? `${origin}${clientBuildPostUrl(post)}` : `${origin}/post/${encodeURIComponent(_reportTargetId)}`,
        postId:      _reportTargetId,
        reporterUid,
        reporterName,
      };
    } else {
      const comment = allCommentsCache?.find(c => c.id === _reportTargetId);
      const parentPostId = _reportPostId ?? comment?.replyToId ?? "";
      const parentPost = allPostsCache?.find(p => p.id === parentPostId);
      payload = {
        action:      "reportComment",
        reason,
        commentText: comment?.text     ?? "(取得失敗)",
        authorName:  comment?.authorName ?? "(取得失敗)",
        postUrl:     parentPost ? `${origin}${clientBuildPostUrl(parentPost)}` : `${origin}/post/${encodeURIComponent(parentPostId)}`,
        commentId:   _reportTargetId,
        reporterUid,
        reporterName,
      };
    }
    await fetch(REPORT_GAS_URL, {
      method:  "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body:    JSON.stringify(payload),
    });
    showToast("通報を受け付けました。ご協力ありがとうございます。", "success");
  } catch(e) {
    showToast("通報の送信に失敗しました", "error");
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "通報する"; }
  }
  window.closeReportModal();
};

// ── メニュー開閉 ──────────────────────────────────────
window.toggleDetailMenu = () => {
  document.getElementById("detail-menu-dropdown")?.classList.toggle("hidden");
};
document.addEventListener("click", e => {
  if (!e.target.closest("#detail-more-btn") && !e.target.closest("#detail-menu-dropdown")) {
    document.getElementById("detail-menu-dropdown")?.classList.add("hidden");
  }
});

// ── 共有 ──────────────────────────────────────────────
window.sharePost = async (postId, title) => {
  const { allPostsCache } = getState();
  const post = allPostsCache?.find(p => p.id === postId);
  const url = post ? window.location.origin + clientBuildPostUrl(post) : window.location.origin + "/post/" + encodeURIComponent(postId);
  if (navigator.share) {
    try { await navigator.share({ title: title || "StudyOrange", url }); } catch(_) {}
  } else {
    try {
      await navigator.clipboard.writeText(url);
      showToast("URLをコピーしました", "success");
    } catch(_) { showToast(url, "info"); }
  }
};

// ── 問題集詳細絞り込み ──────────────────────────────────
// ── 問題集・過去問 詳細絞り込み ──────────────────────────────────
let _wbModalMode = "number"; // "number" | "page"
window._examYearFilter = "";  // 過去問年度フィルター

function _wbUpdateToolVisibility() {
  const sfTypes = Array.isArray(window._sfActiveTypes) ? window._sfActiveTypes : getState().activeTypes;
  const { searchQNum, searchPageNum } = getState();

  const onlyWb   = sfTypes.length === 1 && sfTypes.includes("workbook");
  const onlyExam = sfTypes.length === 1 && sfTypes.includes("past_exam");

  // 問題集ツール
  const wbTools = document.getElementById("workbook-search-tools");
  if (wbTools) wbTools.classList.toggle("hidden", !onlyWb);

  // 過去問ツール
  const examTools = document.getElementById("past-exam-search-tools");
  if (examTools) examTools.classList.toggle("hidden", !onlyExam);

  // 過去問ツール非表示になったら年度フィルターをリセット
  if (!onlyExam && window._examYearFilter) {
    window._examYearFilter = "";
    _updateExamBadge("");
    renderTimeline();
  }

  // 検索ボックスのプレースホルダー
  const si = document.getElementById("search-input");
  if (si) {
    if      (onlyWb)   si.placeholder = "問題集の名前を入力しましょう";
    else if (onlyExam) si.placeholder = "学校名を入力してください";
    else               si.placeholder = "キーワード・問題を検索";
  }

  // 問題集アクティブバッジ
  const hasWbFilter = !!(searchQNum || searchPageNum);
  const wbBadge = document.getElementById("wb-active-filter-badge");
  const wbLabel = document.getElementById("wb-filter-label");
  if (wbBadge) wbBadge.classList.toggle("hidden", !hasWbFilter);
  if (wbLabel && hasWbFilter) {
    wbLabel.textContent = searchQNum
      ? `問題番号: No.${searchQNum}`
      : `ページ: p.${searchPageNum}`;
  }
}
window._wbUpdateToolVisibility = _wbUpdateToolVisibility;

// ── 問題集モーダル ──
window.openProbNumModal = () => {
  document.getElementById("prob-num-modal")?.classList.remove("hidden");
  window.switchSearchModalMode(_wbModalMode);
};

window.clearDetailSearch = () => {
  setState({ searchQNum: "", searchPageNum: "" });
  document.getElementById("prob-num-modal")?.classList.add("hidden");
  _wbUpdateToolVisibility();
  renderTimeline();
};

window.switchSearchModalMode = (m) => {
  _wbModalMode = m;
  const active   = "flex-1 py-1.5 rounded-lg text-xs font-bold transition-all bg-white text-orange-600 shadow-sm";
  const inactive = "flex-1 py-1.5 rounded-lg text-xs font-bold transition-all text-gray-500 hover:bg-white/50";
  const numBtn  = document.getElementById("btn-search-mode-num");
  const pageBtn = document.getElementById("btn-search-mode-page");
  if (numBtn)  numBtn.className  = m === "number" ? active : inactive;
  if (pageBtn) pageBtn.className = m === "page"   ? active : inactive;
  window.renderProbNumList();
};

window.renderProbNumList = () => {
  const { allPostsCache, searchQuery } = getState();
  const list = document.getElementById("prob-num-list");
  if (!list) return;

  // ★ 検索クエリで問題集名を絞り込む（検索ボックスに入力された問題集名に対応する投稿のみ）
  const sq = searchQuery.toLowerCase();

  // 年度ドロップダウンを更新（問題集名でも絞る）
  const yearSel = document.getElementById("wb-year-filter");
  const selectedYear = yearSel?.value || "";
  if (yearSel) {
    const years = new Set();
    allPostsCache
      .filter(p =>
        p.postType === "workbook" && !p.isPrivate &&
        (!sq || (p.workbookName ?? "").toLowerCase().includes(sq)) &&
        p.publishYear
      )
      .forEach(p => years.add(String(p.publishYear)));
    const sortedYears = Array.from(years).sort((a, b) => parseInt(b) - parseInt(a));
    yearSel.innerHTML = '<option value="">すべての年度</option>'
      + sortedYears.map(y =>
          `<option value="${y}"${y === selectedYear ? " selected" : ""}>${y}年度版</option>`
        ).join("");
  }
  const yearFilter = yearSel?.value || "";

  // ★ 検索クエリ（問題集名）＋年度でフィルタ
  const valMap = new Map();
  allPostsCache
    .filter(p =>
      p.postType === "workbook" && !p.isPrivate &&
      (!sq || (p.workbookName ?? "").toLowerCase().includes(sq)) &&
      (!yearFilter || String(p.publishYear ?? "") === yearFilter)
    )
    .forEach(p => {
      const raw = _wbModalMode === "number"
        ? String(p.questionNumber ?? "").trim()
        : String(p.pageNumber    ?? "").trim();
      if (!raw || raw === "undefined" || raw === "null") return;
      if (!valMap.has(raw)) valMap.set(raw, []);
      valMap.get(raw).push(p.id);
    });

  // 問題集名が未入力 & 結果なしの場合は案内メッセージ
  if (valMap.size === 0) {
    list.innerHTML = sq
      ? '<p class="col-span-4 text-center text-gray-400 text-xs py-6">該当する投稿がありません</p>'
      : '<p class="col-span-4 text-center text-gray-400 text-xs py-6">検索ボックスに問題集名を入力してください</p>';
    return;
  }

  list.innerHTML = "";
  Array.from(valMap.entries())
    .sort(([a], [b]) => (parseInt(a) || 0) - (parseInt(b) || 0))
    .forEach(([v, postIds]) => {
      const btn = document.createElement("button");
      btn.className =
        "flex flex-col items-center justify-center py-2 px-1 " +
        "bg-orange-50 text-orange-800 border border-orange-200 rounded-xl " +
        "font-bold text-sm hover:bg-orange-100 active:scale-95 transition-all truncate";
      const lbl = _wbModalMode === "number" ? `No.${v}` : `p.${v}`;
      btn.innerHTML = `<span>${lbl}</span>`
        + (postIds.length > 1
            ? `<span style="font-size:.55rem;color:#9a3412;font-weight:500;">${postIds.length}件</span>`
            : "");
      btn.onclick = () => {
        if (_wbModalMode === "number") setState({ searchQNum: v, searchPageNum: "" });
        else                           setState({ searchPageNum: v, searchQNum: "" });
        document.getElementById("prob-num-modal")?.classList.add("hidden");
        _wbUpdateToolVisibility();
        renderTimeline();
        if (postIds.length === 1) {
          setTimeout(() => {
            document.getElementById(`post-card-${postIds[0]}`)?.click();
          }, 150);
        }
      };
      list.appendChild(btn);
    });
};

// ── 過去問年度モーダル ──
function _updateExamBadge(year) {
  const badge = document.getElementById("exam-active-filter-badge");
  const label = document.getElementById("exam-filter-label");
  if (badge) badge.classList.toggle("hidden", !year);
  if (label && year) label.textContent = `年度: ${year}年度`;
}

window.openExamModal = () => {
  document.getElementById("exam-year-modal")?.classList.remove("hidden");
  _renderExamYearList();
};

window.clearExamFilter = () => {
  window._examYearFilter = "";
  document.getElementById("exam-year-modal")?.classList.add("hidden");
  _updateExamBadge("");
  renderTimeline();
};

function _renderExamYearList() {
  const { allPostsCache, searchQuery } = getState();
  const sq = searchQuery.toLowerCase();
  const list = document.getElementById("exam-year-list");
  const schoolLabel = document.getElementById("exam-modal-school");
  if (!list) return;

  if (schoolLabel) {
    schoolLabel.textContent = sq
      ? `「${searchQuery}」の登録年度`
      : "すべての学校の年度 ※学校名を検索すると絞り込まれます";
  }

  // 学校名で絞った投稿から年度を収集
  const yearMap = new Map();
  allPostsCache
    .filter(p =>
      p.postType === "past_exam" && !p.isPrivate &&
      (!sq || (p.schoolName ?? "").toLowerCase().includes(sq) ||
              (p.text        ?? "").toLowerCase().includes(sq))
    )
    .forEach(p => {
      const year = String(p.examYear ?? "").trim();
      if (!year || year === "undefined" || year === "null") return;
      if (!yearMap.has(year)) yearMap.set(year, []);
      yearMap.get(year).push(p.id);
    });

  if (yearMap.size === 0) {
    list.innerHTML = sq
      ? '<p class="col-span-4 text-center text-gray-400 text-xs py-6">該当する年度がありません</p>'
      : '<p class="col-span-4 text-center text-gray-400 text-xs py-6">学校名を検索ボックスに入力すると年度が表示されます</p>';
    return;
  }

  list.innerHTML = "";
  Array.from(yearMap.entries())
    .sort(([a], [b]) => parseInt(b) - parseInt(a)) // 新しい順
    .forEach(([year, postIds]) => {
      const btn = document.createElement("button");
      btn.className =
        "flex flex-col items-center justify-center py-2 px-1 " +
        "bg-indigo-50 text-indigo-800 border border-indigo-200 rounded-xl " +
        "font-bold text-sm hover:bg-indigo-100 active:scale-95 transition-all";
      btn.innerHTML = `<span>${year}年度</span>`
        + (postIds.length > 1
            ? `<span style="font-size:.55rem;color:#3730a3;font-weight:500;">${postIds.length}件</span>`
            : "");
      btn.onclick = () => {
        window._examYearFilter = year;
        document.getElementById("exam-year-modal")?.classList.add("hidden");
        _updateExamBadge(year);
        renderTimeline();
        if (postIds.length === 1) {
          setTimeout(() => {
            document.getElementById(`post-card-${postIds[0]}`)?.click();
          }, 150);
        }
      };
      list.appendChild(btn);
    });
}
