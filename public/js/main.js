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
         scrollTimelineTop } from "./timeline.js";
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
  scrollTimelineTop();
  renderTimeline();
};

loadPersistedFilters();
updateStyleFilterUI();

// ── 初回ロード時の post パラメータ取得 ──────────────
// SSRで埋め込まれた__INITIAL_POST_ID__を最優先で使用（ホーム経由なしで直接開く）
const _shareMatch    = location.pathname.match(/^\/share\/([^/?]+)/);
const _initialPostId = window.__INITIAL_POST_ID__
                     || new URLSearchParams(location.search).get("post")
                     || (_shareMatch ? _shareMatch[1] : null);

// /share/{postId} でアクセスされた場合はURLを /?post={postId} に書き換える
if (_shareMatch && _initialPostId) {
  window.history.replaceState({}, "", "/?post=" + _initialPostId);
}

// ★ 投稿IDがある場合は認証を待たずに即座に投稿画面を開く
if (_initialPostId) {
  requestAnimationFrame(() => {
    if (!_detailOpened) {
      openDetail(_initialPostId, true);
      _detailOpened = true;
      setTimeout(_ensureTimeline, 2000);
    }
    // タイムラインを隠すCSSを解除（投稿が開いたら戻せるように）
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

// ★ 投稿IDがない場合はすぐにタイムラインを開始（認証を待たない）
if (!_initialPostId) {
  requestAnimationFrame(() => _ensureTimeline());
}

let _detailOpened = false;

// ── イベント設定 ─────────────────────────────────────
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
  if (card?.dataset.postId) {
    openDetail(card.dataset.postId);
    return;
  }

  const qCard = e.target.closest(".so-q-card");
  if (qCard?.dataset.postId) {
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
    // 投稿IDがある場合で未開封なら開く（認証が必要な投稿用）
    if (_initialPostId && !_detailOpened) {
      _detailOpened = true;
      openDetail(_initialPostId, true);
    }
    // タイムラインはすでに起動済みのため不要・UIのみ更新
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
    console.log(`🗑️ 投稿削除 + Drive 画像 ${imageUrls.length} 件を削除`);
    imageUrls.forEach(url => _deleteDriveFile(url));
  }
};

window.deleteOrphanedImages = async (oldUrls, newUrls) => {
  const newSet   = new Set(newUrls);
  const toDelete = oldUrls.filter(url => !newSet.has(url));
  if (toDelete.length === 0) return;
  console.log(`🗑️ 孤児画像削除: ${toDelete.length} 件`);
  toDelete.forEach(url => _deleteDriveFile(url));
};

// ── 絞り込みパネル制御 ────────────────────────────────
const SUBJECTS = {
  elementary: ["算数","国語","理科","社会","英語"],
  junior:     ["数学","英語","国語","理科","社会","技術","音楽","美術"],
  high:       ["数学","英語","国語","物理","化学","生物","地理","歴史","現代文","古文"],
};

// ── 検索フィルター状態（一元管理）──────────────────────
// ※ index.htmlのインラインscriptにある同名変数と競合しないよう
//    ここで上書き定義する（main.jsはモジュールなので最後に実行される）
window._sfActiveGrades  = [];
window._sfActiveTypes   = ["normal","workbook","past_exam","pdf_upload"];
window._sfActiveSubject = "";
window._discussStatusFilter = "all"; // "all" | "open" | "resolved"

// ★ discuss-status-bar の表示切替
window._updateDiscussBar = () => {
  const bar = document.getElementById("discuss-status-bar");
  if (!bar) return;
  const { activeStyleFilter } = (typeof getState === "function") ? getState() : {};
  // style-filter-discuss が active かどうかで判定
  const discussActive = document.getElementById("style-filter-discuss")
    ?.classList.contains("active") ||
    document.getElementById("style-filter-discuss")
    ?.getAttribute("aria-pressed") === "true" ||
    activeStyleFilter === "discuss";
  bar.style.display = discussActive ? "block" : "none";
};

// ★ 解決済み/未解決フィルター
window.setDiscussStatusFilter = (mode) => {
  window._discussStatusFilter = mode;
  // ボタンUI更新
  ["all","open","resolved"].forEach(m => {
    const btn = document.getElementById(`dsf-${m}`);
    if (!btn) return;
    if (m === mode) {
      btn.style.background = "#f97316";
      btn.style.color = "#fff";
    } else {
      btn.style.background = "transparent";
      btn.style.color = "#888";
    }
  });
  renderTimeline();
};
window._sfSelectedRangeItems = [];

window.toggleSearchFilter = () => {
  const panel = document.getElementById("search-filter-panel");
  if (!panel) return;
  const opening = panel.classList.contains("hidden");
  panel.classList.toggle("hidden", !opening);
  const btn = document.getElementById("search-filter-btn");
  if (btn) btn.style.color = opening ? "#f97316" : "#64748b";
  if (opening) _sfSyncCheckboxes();
};

// パネルを開いた時、現在の状態をUIに反映
function _sfSyncCheckboxes() {
  document.querySelectorAll('input[name="sf-grade"]').forEach(el => {
    el.checked = window._sfActiveGrades.includes(el.value);
  });
  document.querySelectorAll('input[name="sf-type"]').forEach(el => {
    el.checked = window._sfActiveTypes.includes(el.value);
  });
  window.updateSfSubjects();
  // 科目ラジオを再設定
  const subInput = document.querySelector(`input[name="sf-subject"][value="${window._sfActiveSubject}"]`);
  if (subInput) subInput.checked = true;
}

window.updateSfGradeMode = () => {}; // 互換のため残す（HTMLから参照されることがある）

window.updateSfSubjects = () => {
  const checkedGrades = [...document.querySelectorAll('input[name="sf-grade"]:checked')]
    .map(x => x.value).filter(v => v !== "" && v !== undefined);

  const subArea = document.getElementById("sf-subject-area");
  const subList = document.getElementById("sf-subjects");
  if (!subArea || !subList) return;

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
    )
  ].join("");

  // ★ 生成した科目ラジオに即時 onchange を登録（適用ボタンを押さなくても範囲エリアが出る）
  subList.querySelectorAll('input[name="sf-subject"]').forEach(radio => {
    radio.addEventListener("change", () => {
      const rangeArea = document.getElementById("sf-range-area");
      if (rangeArea) rangeArea.classList.toggle("hidden", radio.value !== "数学");
    });
  });

  // 現在選択中の科目に合わせて初期表示
  const rangeArea = document.getElementById("sf-range-area");
  if (rangeArea) rangeArea.classList.toggle("hidden", currentSub !== "数学");
};

window.applySearchFilter = () => {
  window._sfActiveGrades = [...document.querySelectorAll('input[name="sf-grade"]:checked')]
    .map(x => x.value).filter(v => v !== "" && v !== undefined);
  window._sfActiveTypes  = [...document.querySelectorAll('input[name="sf-type"]:checked')]
    .map(x => x.value);
  window._sfActiveSubject = document.querySelector('input[name="sf-subject"]:checked')?.value ?? "";

  document.getElementById("search-filter-panel")?.classList.add("hidden");
  const btn = document.getElementById("search-filter-btn");
  const hasFilter = window._sfActiveGrades.length > 0
    || window._sfActiveTypes.length < 4
    || window._sfActiveSubject !== "";
  if (btn) btn.style.color = hasFilter ? "#f97316" : "#64748b";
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

  const btn = document.getElementById("search-filter-btn");
  if (btn) btn.style.color = "#64748b";
  renderTimeline();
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
let _reportPostId = null;   // ← 追加：コメント通報時の親投稿ID
let _reportReason = null;

// ★ 修正：3つ目の引数 postId を追加（detail.jsのコメント通報に対応）
window.openReportModal = (type, targetId, postId = null) => {
  const { isGuestMode } = getState();
  if (isGuestMode) {
    document.getElementById("login-required-modal")?.classList.remove("hidden");
    return;
  }
  _reportType     = type;
  _reportTargetId = targetId;
  _reportPostId   = postId;   // ← 追加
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
      `<label style="display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:10px;border:2px solid #e5e7eb;cursor:pointer;font-size:.85rem;font-weight:600;color:#374151;transition:border-color .15s;">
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
  const otherInput = document.getElementById("report-other-input");
  if (otherInput) otherInput.classList.toggle("hidden", val !== "other");
};

window.closeReportModal = () => {
  document.getElementById("report-modal")?.classList.add("hidden");
  _reportType = _reportTargetId = _reportPostId = _reportReason = null;
};

window.submitReport = async () => {
  if (!_reportReason) return;
  const { currentUser } = getState();
  const otherText = document.getElementById("report-other-text")?.value?.trim() || "";
  try {
    const { addDoc, collection, serverTimestamp } = await import("https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js");
    const { db }         = await import("./firebase.js");
    const { APP_ROOM_ID } = await import("./config.js");
    await addDoc(collection(db, "artifacts", APP_ROOM_ID, "public", "data", "reports"), {
      type:       _reportType,
      targetId:   _reportTargetId,
      postId:     _reportPostId ?? null,    // ← 追加（コメント通報時に投稿IDも記録）
      reason:     _reportReason,
      detail:     otherText,
      reporterId: currentUser?.uid ?? "unknown",
      timestamp:  serverTimestamp(),
    });
    showToast("通報を受け付けました", "success");
  } catch(e) {
    showToast("通報に失敗しました", "error");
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
  const url = window.location.origin + "/share/" + postId;
  if (navigator.share) {
    try { await navigator.share({ title: title || "StudyOrange", url }); } catch(_) {}
  } else {
    try {
      await navigator.clipboard.writeText(url);
      showToast("URLをコピーしました", "success");
    } catch(_) { showToast(url, "info"); }
  }
};