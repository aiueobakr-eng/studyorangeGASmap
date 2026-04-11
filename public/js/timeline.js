// ============================================================
// timeline.js — タイムライン描画・フィルタ・リスナー
// ============================================================
import {
  collection, query, orderBy, limit, onSnapshot,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { db }           from "./firebase.js";
import { APP_ROOM_ID, TIMELINE_LIMIT } from "./config.js";
import { getState, setState, registerUnsubscribe, persistFilters, persistStyleFilter } from "./store.js";
import { escHtml, formatDate, renderHashtagBadges } from "./utils.js";
import { tryRenderMath } from "./ui.js";

// ── Firestoreリスナー初期化 ──

export function initTimelineListener() {
  const q = query(
    collection(db, "artifacts", APP_ROOM_ID, "public", "data", "problems"),
    orderBy("timestamp", "desc"),
    limit(TIMELINE_LIMIT)
  );
  const unsub = onSnapshot(q, (snap) => {
    const posts = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    setState({ allPostsCache: posts });
    renderTimeline();
  });
  registerUnsubscribe("timeline", unsub);
}

// ── フィルター操作 ──

export function setStyleFilter(mode) {
  setState({ activeStyleFilter: mode });
  persistStyleFilter();
  updateStyleFilterUI();
  renderTimeline();
}

export function saveFilterSettings() {
  const cats  = [...document.querySelectorAll("input[name='filter-cat']:checked")].map(e => e.value);
  const types = [...document.querySelectorAll("input[name='filter-type']:checked")].map(e => e.value);
  setState({ activeFilters: cats, activeTypes: types });
  persistFilters();
  document.getElementById("filter-modal")?.classList.add("hidden");
  updateFilterUI();
  renderTimeline();
}

export function updateFilterUI() {
  const { activeFilters, activeTypes } = getState();
  document.querySelectorAll("input[name='filter-cat']").forEach(e => {
    e.checked = activeFilters.includes(e.value);
  });
  document.querySelectorAll("input[name='filter-type']").forEach(e => {
    e.checked = activeTypes.includes(e.value);
  });
}

export function updateStyleFilterUI() {
  const { activeStyleFilter } = getState();
  ["all", "note", "discuss"].forEach(m => {
    const btn = document.getElementById(`style-filter-${m}`);
    if (!btn) return;
    if (m === activeStyleFilter) {
      btn.className = "flex-1 py-1.5 rounded-lg text-xs font-bold transition-all bg-white text-orange-600 shadow-sm border border-gray-200";
    } else {
      btn.className = "flex-1 py-1.5 rounded-lg text-xs font-bold transition-all text-gray-500 hover:bg-gray-200";
    }
  });
}

export function toggleSortMode() {
  const { currentSortBy } = getState();
  const isTimestamp = currentSortBy === "timestamp";
  setState({ currentSortBy: isTimestamp ? "deviation" : "timestamp" });
  const btn = document.getElementById("sort-mode-btn");
  if (btn) {
    btn.innerHTML = isTimestamp
      ? '<i class="fa-solid fa-chart-line"></i> 偏差値'
      : '<i class="fa-solid fa-clock"></i> 新着';
  }
  renderTimeline();
}

export function toggleSortOrder() {
  const { currentSortOrder } = getState();
  setState({ currentSortOrder: currentSortOrder === "desc" ? "asc" : "desc" });
  renderTimeline();
}

// ── レンダリング ──

export function renderTimeline() {
  const container = document.getElementById("timeline");
  if (!container) return;

  const {
    allPostsCache, activeFilters, activeTypes, activeStyleFilter,
    searchQuery, searchQNum, searchPageNum,
    currentSortBy, currentSortOrder,
    currentUser, isAdmin,
  } = getState();

  const myLang = navigator.language.slice(0, 2);

  let filtered = allPostsCache.filter(p => {
    if (p.isPrivate && p.authorId !== currentUser?.uid && !isAdmin) return false;
    if (!activeFilters.includes(p.category))                         return false;
    if (!activeTypes.includes(p.postType ?? "normal"))               return false;
    if (activeStyleFilter !== "all" && p.style !== activeStyleFilter) return false;

    if (searchQuery) {
      if (searchQuery.startsWith("#")) {
        const tag = searchQuery.substring(1).toLowerCase();
        if (!(p.tags ?? []).some(t => t.toLowerCase().includes(tag))) return false;
      } else {
        const content = `${p.text}${p.explanation ?? ""}${p.schoolName ?? ""}${p.workbookName ?? ""}`.toLowerCase();
        if (!content.includes(searchQuery)) return false;
      }
    }
    if (searchQNum    && String(p.questionNumber) !== searchQNum)    return false;
    if (searchPageNum && String(p.pageNumber)     !== searchPageNum) return false;
    return true;
  });

  filtered.sort((a, b) => {
    if (currentSortBy === "timestamp") {
      const ta = a.timestamp?.seconds ?? 0;
      const tb = b.timestamp?.seconds ?? 0;
      return currentSortOrder === "desc" ? tb - ta : ta - tb;
    }
    if (currentSortBy === "deviation") {
      const da = parseInt(a.deviationValue) || 50;
      const db2 = parseInt(b.deviationValue) || 50;
      return currentSortOrder === "desc" ? db2 - da : da - db2;
    }
    const sa = (a.likes ?? 0) + ((a.adminRank ?? 5) - 5) * 30;
    const sb = (b.likes ?? 0) + ((b.adminRank ?? 5) - 5) * 30;
    return sb - sa;
  });

  container.innerHTML = "";
  if (!filtered.length) {
    container.innerHTML = '<div class="text-center py-10 text-gray-400 text-sm col-span-2">投稿が見つかりません。</div>';
    return;
  }
  filtered.forEach(post => container.appendChild(_createPostCard(post)));
  tryRenderMath(container);
}

// ── カード生成 ──

function _createPostCard(post) {
  const { isAdmin, currentUser, isGuestMode } = getState();
  const div = document.createElement("div");
  div.id          = `post-card-${post.id}`;
  div.className   = "so-card group";
  div.dataset.postId = post.id;

  const devVal  = post.difficultyLevel === "none" ? 0 : (parseInt(post.deviationValue) || 50);
  const isAmber = devVal > 0 && devVal >= 65;
  const isLiked = localStorage.getItem(`liked_${post.id}`) === "true";

  const gradeLabel = { elementary: "小学生", junior: "中学生", high: "高校生" }[post.category] ?? "応用";
  const styleLabel = post.style === "discuss" ? "議論" : "解説";

  const typeBadge = post.postType === "pdf_upload"  ? '<span class="so-type-badge">PDF</span>'
    : post.postType === "past_exam"  ? '<span class="so-type-badge">過去問</span>'
    : post.postType === "workbook"   ? '<span class="so-type-badge">問題集</span>'
    : "";

  const devHtml = devVal === 0
    ? `<div class="so-card-dev"><span class="so-dev-num" style="color:#ccc;">∅</span></div>`
    : `<div class="so-card-dev">
         <div class="so-dev-tri${isAmber ? " amber" : ""}"></div>
         <span class="so-dev-num${isAmber ? " amber" : ""}">${devVal}</span>
       </div>`;

  let preview = (post.explanation ?? "")
    .replace(/<[^>]*>/g, "")
    .replace(/\{\{[^}]+\}\}/g, "")
    .trim()
    .slice(0, 60);
  if (preview.length >= 60) preview += "…";

  const tagsHtml = (post.tags?.length)
    ? `<div style="display:flex;flex-wrap:wrap;gap:3px;margin-top:4px;padding-bottom:8px;">
         ${post.tags.map(t => `<span class="hashtag" style="font-size:0.6rem;" data-hashtag="${escHtml(t)}">#${escHtml(t)}</span>`).join("")}
       </div>`
    : "";

  const privateBadge = post.isPrivate
    ? `<span class="so-type-badge" style="background:#555;color:#fff;margin-right:3px;"><i class="fa-solid fa-lock" style="font-size:0.5rem;"></i> 非公開</span>`
    : "";

  const verifiedBadge = post.isAdmin
    ? `<i class="fa-solid fa-circle-check text-blue-500 ml-1 text-xs"></i>`
    : "";

  const gradeClass = { elementary: "so-mb-elem", junior: "so-mb-jun", high: "so-mb-high" }[post.category] ?? "so-mb-univ";

  div.innerHTML = `
    <div class="so-card-body">
      ${typeBadge}
      <div class="so-meta-badge ${gradeClass}">
        <span class="so-mb-grade">${gradeLabel}</span>
        <span class="so-mb-sep"></span>
        <span class="so-mb-style">${styleLabel}</span>
      </div>
      <div class="so-card-title">${privateBadge}${escHtml(post.text)}</div>
      ${post.workbookName ? `<div style="font-size:0.6rem;color:#aaa;margin-bottom:4px;"><i class="fa-solid fa-book" style="margin-right:2px;"></i>${escHtml(post.workbookName)}</div>` : ""}
      ${preview ? `<div class="so-card-preview">${preview}</div>` : ""}
      ${tagsHtml}
    </div>
    <div class="so-card-divider"></div>
    <div class="so-card-foot">
      <span class="so-card-author author-link" data-uid="${post.authorId}">
        ${escHtml(post.authorName ?? "不明なユーザー")}${verifiedBadge}
      </span>
      ${devHtml}
      <button class="so-like-btn like-btn" data-post-id="${post.id}"
        ${isGuestMode ? 'data-guest="true"' : ""}>
        <div class="so-like-dot${isLiked ? " liked" : ""}"></div>
        <span class="so-like-num${isLiked ? " liked" : ""}" id="like-count-${post.id}">${post.likes ?? 0}</span>
      </button>
    </div>`;

  return div;
}

// ── いいねUI更新 ──

export function updateLikeUI(id, liked) {
  const btn = document.getElementById(`post-card-${id}`)?.querySelector(".like-btn");
  if (btn) {
    btn.querySelector(".so-like-dot")?.classList.toggle("liked", liked);
    const num = btn.querySelector(".so-like-num");
    if (num) {
      num.classList.toggle("liked", liked);
      const cur = parseInt(num.textContent) || 0;
      num.textContent = liked ? cur + 1 : Math.max(0, cur - 1);
    }
  }
}