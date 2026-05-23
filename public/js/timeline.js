// ============================================================
// timeline.js — タイムライン描画・フィルタ・無限スクロール
// ============================================================
import {
  collection, query, orderBy, limit,
  onSnapshot, getDocs, startAfter,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { db }           from "./firebase.js";
import { APP_ROOM_ID, TIMELINE_LIMIT } from "./config.js";
import { getState, setState, registerUnsubscribe, persistFilters, persistStyleFilter } from "./store.js";
import { buildPostUrl as clientBuildPostUrl } from "./url-utils.js";
import { escHtml, formatDate, renderHashtagBadges } from "./utils.js";
import { tryRenderMath } from "./ui.js";

// ── デバイス別ページサイズ（iPhone: 10、iPad/PC: 15）──
const PAGE_SIZE = window.matchMedia("(min-width: 700px)").matches ? 15 : 10;

// ── モジュール内状態 ──
let _postCache      = [];
let _cursor         = null;
let _hasMore        = true;
let _isLoading      = false;
let _observerReady  = false;
let _firstLoadDone  = false;
let _currentUnsub   = null;

// ── タイムラインをトップにスクロール ──
function _scrollToTop() {
  window.scrollTo({ top: 0, behavior: "smooth" });
  document.getElementById("timeline-view")?.scrollTo({ top: 0, behavior: "smooth" });
}

// ── スタイル注入 ──
(function injectStyles() {
  if (document.getElementById("so-timeline-styles")) return;
  const s = document.createElement("style");
  s.id = "so-timeline-styles";
  s.textContent = `
    #timeline {
      display: grid !important;
      grid-template-columns: 1fr;
      gap: 10px;
      padding: 8px 12px 12px;
    }
    @media (min-width: 700px) {
      #timeline { grid-template-columns: repeat(3, 1fr); gap: 12px; padding: 16px; }
    }
    @keyframes so-shimmer {
      0%   { background-position: -200% 0; }
      100% { background-position:  200% 0; }
    }
    .so-skel {
      display: block;
      background: linear-gradient(90deg,#f0f0f0 25%,#e4e4e4 50%,#f0f0f0 75%);
      background-size: 200% 100%;
      animation: so-shimmer 1.4s infinite;
      border-radius: 8px;
    }
    .so-skeleton-card {
      background: #fff; border-radius: 14px;
      border: 1px solid #eaeaea; overflow: hidden; pointer-events: none;
    }
    .so-filter-btn {
      flex: 1 !important; padding: 6px 0 !important; border-radius: 9px !important;
      font-size: 0.75rem !important; font-weight: 700 !important; border: none !important;
      cursor: pointer !important; font-family: inherit !important;
      transition: all 0.15s !important; background: transparent !important; color: #888 !important;
    }
    .so-filter-btn.active {
      background: #f97316 !important; color: #fff !important;
      box-shadow: 0 2px 6px rgba(249,115,22,.3) !important;
    }
    /* ★ ④ hover時のふわっと演出を削除 */
    .so-card {
      background: #fff; border-radius: 14px; border: 1px solid #eaeaea;
      overflow: hidden; cursor: pointer; transition: box-shadow .18s;
      display: flex; flex-direction: column; text-decoration: none; color: inherit;
    }
    .so-card:hover { box-shadow: 0 4px 16px rgba(0,0,0,.09); }
    .so-card-body { padding: 14px 14px 10px; flex: 1; }
    .so-badge-row { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; margin-bottom: 9px; }
    .so-type-badge {
      display: inline-block; font-size: .6rem; font-weight: 700;
      padding: 3px 8px; border-radius: 20px; background: #f3f4f6; color: #555;
    }
    .so-badge-pair { display: inline-flex; border-radius: 20px; overflow: hidden; }
    .so-grade-badge, .so-style-badge {
      display: inline-block; font-size: .62rem; font-weight: 700;
      padding: 3px 9px; border-radius: 0; line-height: 1.4; border: none;
    }
    .so-grade-badge { border-right: 1px solid rgba(255,255,255,.7); }
    .so-grade-elem, .so-style-elem { background:#fef9c3; color:#92400e; }
    .so-grade-jun,  .so-style-jun  { background:#dcfce7; color:#166534; }
    .so-grade-high, .so-style-high { background:#dbeafe; color:#1d4ed8; }
    .so-grade-univ, .so-style-univ { background:#f3e8ff; color:#6b21a8; }
    .so-resolved-badge {
      display: inline-flex; align-items: center; gap: 3px;
      font-size: .62rem; font-weight: 700; padding: 3px 8px; border-radius: 20px;
      background: #dcfce7; color: #166534; border: 1px solid #bbf7d0;
    }
    .so-card.resolved { border-left: 3px solid #22c55e; }
    .so-card-title  { font-size:.95rem; font-weight:700; color:#111; line-height:1.45; margin-bottom:6px; }
    .so-card-preview { font-size:.77rem; color:#777; line-height:1.55; margin-bottom:4px; }
    /* ★ 科目バッジ */
    .so-subject-badge {
      display:inline-block; font-size:.58rem; font-weight:700;
      padding:2px 7px; border-radius:20px;
      background:#fff7ed; color:#c2410c; border:1px solid #fed7aa;
    }
    .hashtag {
      display:inline-block; font-size:.63rem; color:#f97316;
      background:#fff7ed; border-radius:20px; padding:2px 7px; cursor:pointer; font-weight:600;
    }
    .so-card-divider { height:1px; background:#f0f0f0; margin:0 14px; }
    .so-card-foot { display:flex; align-items:center; justify-content:space-between; padding:8px 14px; gap:6px; }
    .so-card-author {
      font-size:.7rem; color:#aaa; font-weight:500;
      flex:1; min-width:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;
    }
    .so-card-dev { display:flex; align-items:center; gap:3px; }
    .so-dev-tri { width:0; height:0; border-left:4px solid transparent; border-right:4px solid transparent; border-bottom:7px solid #ccc; }
    .so-dev-tri.amber { border-bottom-color:#f59e0b; }
    .so-dev-num { font-size:.78rem; font-weight:700; color:#bbb; }
    .so-dev-num.amber { color:#f59e0b; }
    .so-like-btn { display:flex; align-items:center; gap:4px; background:none; border:none; cursor:pointer; padding:4px; border-radius:8px; transition:background .15s; }
    .so-like-btn:hover { background:#f9fafb; }
    .so-like-dot { width:17px; height:17px; border-radius:50%; background:#e0e0e0; transition:background .15s; flex-shrink:0; }
    .so-like-dot.liked { background:#e8204a; }
    .so-like-num { font-size:.78rem; font-weight:700; color:#bbb; }
    .so-like-num.liked { color:#e8204a; }
    #so-sentinel { height:60px; display:flex; align-items:center; justify-content:center; padding:8px 0; }
    .so-load-spinner { width:24px; height:24px; border:3px solid #f0f0f0; border-top-color:#f97316; border-radius:50%; animation:so-spin .7s linear infinite; }
    @keyframes so-spin { to { transform: rotate(360deg); } }
  `;
  document.head.appendChild(s);
  requestAnimationFrame(_patchFilterButtons);
})();

function _patchFilterButtons() {
  ["all", "note", "discuss"].forEach(m => {
    const btn = document.getElementById(`style-filter-${m}`);
    if (!btn) return;
    btn.className = "so-filter-btn" + (m === "all" ? " active" : "");
  });
}

function _skelCard() {
  return `<div class="so-skeleton-card">
    <div class="so-card-body">
      <div style="display:flex;gap:6px;margin-bottom:10px;">
        <span class="so-skel" style="width:52px;height:20px;"></span>
        <span class="so-skel" style="width:38px;height:20px;"></span>
      </div>
      <span class="so-skel" style="display:block;width:78%;height:20px;margin-bottom:9px;"></span>
      <span class="so-skel" style="display:block;width:100%;height:13px;margin-bottom:6px;"></span>
      <span class="so-skel" style="display:block;width:65%;height:13px;"></span>
    </div>
    <div style="height:1px;background:#f0f0f0;margin:0 14px;"></div>
    <div class="so-card-foot">
      <span class="so-skel" style="width:70px;height:11px;"></span>
      <span class="so-skel" style="width:28px;height:11px;"></span>
    </div>
  </div>`;
}

function _showSkeleton() {
  const c = document.getElementById("timeline");
  if (c) c.innerHTML = Array(PAGE_SIZE).fill(0).map(_skelCard).join("");
}

function _ensureSentinel() {
  if (document.getElementById("so-sentinel")) return;
  const s = document.createElement("div");
  s.id = "so-sentinel";
  document.getElementById("timeline-view")?.appendChild(s);
}

function _setupObserver() {
  if (_observerReady) return;
  _observerReady = true;
  _ensureSentinel();
  const sentinel = document.getElementById("so-sentinel");
  if (!sentinel) return;
  new IntersectionObserver((entries) => {
    if (entries[0].isIntersecting) _loadMore();
  }, { rootMargin: "0px 0px 300px 0px", threshold: 0 }).observe(sentinel);
}

function _setSentinelSpinner(show) {
  const s = document.getElementById("so-sentinel");
  if (!s) return;
  s.innerHTML = show ? `<div class="so-load-spinner"></div>` : "";
}

function _buildQuery(afterDoc) {
  const col = collection(db, "artifacts", APP_ROOM_ID, "public", "data", "problems");
  return afterDoc
    ? query(col, orderBy("timestamp","desc"), startAfter(afterDoc), limit(PAGE_SIZE))
    : query(col, orderBy("timestamp","desc"), limit(PAGE_SIZE));
}

// ── 最初の読み込み ──
export function initTimelineListener() {
  if (_currentUnsub) { _currentUnsub(); _currentUnsub = null; }

  _firstLoadDone = false;
  _showSkeleton();

  _postCache = []; _cursor = null; _hasMore = true; _isLoading = false;
  _ensureSentinel();
  _setSentinelSpinner(false);

  const q = _buildQuery(null);
  const unsub = onSnapshot(q, (snap) => {
    if (!snap.empty) _cursor = snap.docs[snap.docs.length - 1];
    _hasMore = snap.docs.length === PAGE_SIZE;
    const fresh = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    _postCache = _postCache.length <= PAGE_SIZE
      ? fresh
      : [...fresh, ..._postCache.slice(PAGE_SIZE)];
    setState({ allPostsCache: _postCache });
    _firstLoadDone = true;
    renderTimeline();
    _setupObserver();
    _setSentinelSpinner(false);
  });

  _currentUnsub = unsub;
  registerUnsubscribe("timeline", unsub);
}

// ── 追加読み込み ──
async function _loadMore() {
  if (_isLoading || !_hasMore || !_cursor) return;
  _isLoading = true;
  _setSentinelSpinner(true);
  const container = document.getElementById("timeline");
  const skelWrap = document.createElement("div");
  skelWrap.id = "so-skel-more";
  skelWrap.style.cssText = "display:contents;";
  skelWrap.innerHTML = Array(PAGE_SIZE).fill(0).map(_skelCard).join("");
  container?.appendChild(skelWrap);
  try {
    const snap = await getDocs(_buildQuery(_cursor));
    if (!snap.empty) _cursor = snap.docs[snap.docs.length - 1];
    const more = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    _postCache = [..._postCache, ...more];
    _hasMore   = snap.docs.length === PAGE_SIZE;
    setState({ allPostsCache: _postCache });
  } catch (e) { console.error("loadMore:", e); }
  finally {
    document.getElementById("so-skel-more")?.remove();
    _isLoading = false;
    _setSentinelSpinner(false);
    renderTimeline();
  }
}

// ── フィルター操作 ──
export function setStyleFilter(mode) {
  setState({ activeStyleFilter: mode });
  persistStyleFilter();
  updateStyleFilterUI();
  _scrollToTop();
  initTimelineListener();
}

export function saveFilterSettings() {
  const cats  = [...document.querySelectorAll("input[name='filter-cat']:checked")].map(e => e.value);
  const types = [...document.querySelectorAll("input[name='filter-type']:checked")].map(e => e.value);
  setState({ activeFilters: cats, activeTypes: types });
  persistFilters();
  document.getElementById("filter-modal")?.classList.add("hidden");
  updateFilterUI();
  _scrollToTop();
  initTimelineListener();
  // 問題集ツールバーの表示制御を通知
  window._wbUpdateToolVisibility?.();
}

export function updateFilterUI() {
  const { activeFilters, activeTypes } = getState();
  document.querySelectorAll("input[name='filter-cat']").forEach(e => { e.checked = activeFilters.includes(e.value); });
  document.querySelectorAll("input[name='filter-type']").forEach(e => { e.checked = activeTypes.includes(e.value); });
}

export function updateStyleFilterUI() {
  const { activeStyleFilter } = getState();
  ["all", "note", "discuss"].forEach(m => {
    const btn = document.getElementById(`style-filter-${m}`);
    if (!btn) return;
    btn.className = "so-filter-btn" + (m === activeStyleFilter ? " active" : "");
  });
}

// ★ ③ 偏差値ボタンのアイコンを削除
export function cycleSortMode() {
  const { currentSortBy } = getState();
  const modes = ["timestamp", "likes", "deviation"];
  const next  = modes[(modes.indexOf(currentSortBy) + 1) % modes.length];
  setState({ currentSortBy: next });

  const btn = document.getElementById("sort-mode-btn");
  if (btn) {
    if (next === "timestamp") btn.innerHTML = '<i class="fa-solid fa-clock"></i> 新着';
    else if (next === "likes") btn.innerHTML = '<i class="fa-solid fa-fire"></i> 人気';
    else btn.innerHTML = '偏差値';
  }
  _scrollToTop();
  renderTimeline();
}

export function toggleSortMode() { cycleSortMode(); }

export function setSortMode(mode) {
  setState({ currentSortBy: mode });
  const btn = document.getElementById("sort-mode-btn");
  if (btn) {
    if (mode === "timestamp") btn.innerHTML = '<i class="fa-solid fa-clock"></i> 新着';
    else if (mode === "likes") btn.innerHTML = '<i class="fa-solid fa-fire"></i> 人気';
    else btn.innerHTML = '偏差値';
  }
  _scrollToTop();
  renderTimeline();
}

export function toggleSortOrder() {
  const { currentSortOrder } = getState();
  setState({ currentSortOrder: currentSortOrder === "desc" ? "asc" : "desc" });
  _scrollToTop();
  renderTimeline();
}

export function scrollTimelineTop() { _scrollToTop(); }

// ── タイムライン描画 ──
export function renderTimeline() {
  const container = document.getElementById("timeline");
  if (!container) return;
  if (!_firstLoadDone) return;

  const {
    allPostsCache, activeFilters, activeTypes, activeStyleFilter,
    searchQuery, searchQNum, searchPageNum,
    currentSortBy, currentSortOrder, currentUser, isAdmin,
  } = getState();

  let filtered = allPostsCache.filter(p => {
    if (p.isPrivate) return false;
    if (!activeFilters.includes(p.category))                         return false;
    if (!activeTypes.includes(p.postType ?? "normal"))               return false;
    if (activeStyleFilter !== "all" && p.style !== activeStyleFilter) return false;

    if (activeStyleFilter === "discuss" || p.style === "discuss") {
      const dsf = window._discussStatusFilter ?? "all";
      if (dsf === "resolved" && !p.isClosed) return false;
      if (dsf === "open"     &&  p.isClosed) return false;
    }

    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      if (q.startsWith("#")) {
        if (!(p.tags ?? []).some(t => t.toLowerCase().includes(q.slice(1)))) return false;
      } else {
        const inTitle    = (p.text       ?? "").toLowerCase().includes(q);
        const inTags     = (p.tags       ?? []).some(t => t.toLowerCase().includes(q));
        const inSchool   = (p.schoolName  ?? "").toLowerCase().includes(q); // 過去問学校名
        const inWorkbook = (p.workbookName?? "").toLowerCase().includes(q); // 問題集名
        if (!inTitle && !inTags && !inSchool && !inWorkbook) return false;
      }
    }

    if (searchQNum    && String(p.questionNumber) !== searchQNum)    return false;
    if (searchPageNum && String(p.pageNumber)     !== searchPageNum) return false;

    const sfG = window._sfActiveGrades;
    if (sfG && sfG.length > 0 && !sfG.includes(p.category)) return false;

    const sfT = window._sfActiveTypes;
    if (sfT && sfT.length > 0 && !sfT.includes(p.postType ?? "normal")) return false;

    // ★ 過去問 年度フィルター（postType=past_exam のときのみ適用）
    const examYearFilter = window._examYearFilter;
    if (examYearFilter && p.postType === "past_exam") {
      if (String(p.examYear ?? "") !== examYearFilter) return false;
    }

    // ★ ② 科目フィルター：post.subjects フィールドを優先参照（見えないタグ）
    const sfS = window._sfActiveSubject;
    if (sfS) {
      if (Array.isArray(p.subjects) && p.subjects.length > 0) {
        // edit.html で保存した subjects フィールドで完全一致照合
        if (!p.subjects.includes(sfS)) return false;
      } else {
        // subjects フィールドがない旧投稿: タイトル・タグのみフォールバック
        const txt = `${p.text ?? ""} ${(p.tags ?? []).join(" ")}`.toLowerCase();
        if (!txt.includes(sfS.toLowerCase())) return false;
      }
    }

    return true;
  });

  const pref = localStorage.getItem("so_preferred_grade") ?? "";
  filtered.sort((a, b) => {
    if (pref) {
      const am = a.category === pref ? 0 : 1, bm = b.category === pref ? 0 : 1;
      if (am !== bm) return am - bm;
    }
    let diff;
    if (currentSortBy === "likes") {
      diff = (b.likes ?? 0) - (a.likes ?? 0);
    } else if (currentSortBy === "deviation") {
      const da = parseInt(a.deviationValue) || 0;
      const db = parseInt(b.deviationValue) || 0;
      diff = db - da;
    } else {
      diff = (b.timestamp?.seconds ?? 0) - (a.timestamp?.seconds ?? 0);
    }
    return currentSortOrder === "asc" ? -diff : diff;
  });

  document.getElementById("so-skel-more")?.remove();
  container.innerHTML = "";

  if (!filtered.length) {
    const empty = document.createElement("div");
    empty.style.cssText = "grid-column:1/-1;text-align:center;padding:48px 0;color:#bbb;font-size:.85rem;";
    empty.textContent = "投稿が見つかりません。";
    container.appendChild(empty);
  } else {
    filtered.forEach(p => container.appendChild(_createPostCard(p)));
  }

  tryRenderMath(container);
}

function _createPostCard(post) {
  const { isAdmin, currentUser, isGuestMode } = getState();
  const a = document.createElement("a");
  a.id = `post-card-${post.id}`;
  a.dataset.postId = post.id; // Keep dataset for client-side logic
  a.href = clientBuildPostUrl(post); // Use the new URL format
  const isClosed   = !!post.isClosed;
  a.className    = "so-card" + (isClosed ? " resolved" : "");
  const devVal     = post.difficultyLevel === "none" ? 0 : (parseInt(post.deviationValue) || 50);
  const isAmber    = devVal > 0 && devVal >= 65;
  const isLiked    = localStorage.getItem(`liked_${post.id}`) === "true";
  const gradeLabel = { elementary:"小学生", junior:"中学生", high:"高校生" }[post.category] ?? "応用";
  const styleLabel = post.style === "discuss" ? "質問" : "解説";
  const colorKey   = { elementary:"elem", junior:"jun", high:"high" }[post.category] ?? "univ";
  const typeBadge  = post.postType === "pdf_upload" ? '<span class="so-type-badge">PDF</span>'
    : post.postType === "past_exam" ? '<span class="so-type-badge">過去問</span>'
    : post.postType === "workbook"  ? '<span class="so-type-badge">問題集</span>' : "";
  const devHtml = devVal === 0
    ? `<div class="so-card-dev"><span class="so-dev-num" style="color:#ddd;">−</span></div>`
    : `<div class="so-card-dev"><div class="so-dev-tri${isAmber?" amber":""}"></div><span class="so-dev-num${isAmber?" amber":""}">${devVal}</span></div>`;
  let preview = (post.explanation ?? "").replace(/<[^>]*>/g,"").replace(/\{\{[^}]+\}\}/g,"").trim().slice(0,60);
  if (preview.length >= 60) preview += "…";

  // ★ ② 科目バッジ（subjects フィールドがある場合のみ表示）
  const subjectsHtml = (Array.isArray(post.subjects) && post.subjects.length > 0)
    ? `<div style="display:flex;flex-wrap:wrap;gap:3px;margin-top:5px;">${
        post.subjects.slice(0,3).map(s =>
          `<span class="so-subject-badge">${escHtml(s)}</span>`
        ).join("")
      }${post.subjects.length > 3 ? `<span class="so-subject-badge">+${post.subjects.length - 3}</span>` : ""}</div>`
    : "";

  const tagsHtml = (post.tags?.length)
    ? `<div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:6px;">${post.tags.map(t=>`<span class="hashtag" data-hashtag="${escHtml(t)}">#${escHtml(t)}</span>`).join("")}</div>` : "";
  const privateBadge  = post.isPrivate ? `<span class="so-type-badge" style="background:#555;color:#fff;"><i class="fa-solid fa-lock" style="font-size:.5rem;"></i> 非公開</span>` : "";
  const verifiedBadge = post.isAdmin ? '<i class="fa-solid fa-circle-check" style="color:#3b82f6;font-size:.7rem;margin-left:3px;"></i>' : "";
  const resolvedBadge = isClosed ? `<span class="so-resolved-badge"><i class="fa-solid fa-circle-check" style="font-size:.58rem;"></i> 解決済み</span>` : "";
  const discussFooter = isClosed
    ? `<span class="so-card-author" style="color:#166534;font-weight:700;"><i class="fa-solid fa-circle-check" style="font-size:.75rem;margin-right:3px;"></i>解決済み</span>`
    : `<span class="so-card-author" style="color:#aaa;font-weight:500;">${(post.commentCount||0)>0?`<i class="fa-regular fa-comment" style="font-size:.7rem;margin-right:3px;"></i>${post.commentCount}件の回答`:"回答待ち"}</span>`;

  a.innerHTML = `
    <div class="so-card-body">
      <div class="so-badge-row">${typeBadge}<div class="so-badge-pair"><span class="so-grade-badge so-grade-${colorKey}">${gradeLabel}</span><span class="so-style-badge so-style-${colorKey}">${styleLabel}</span></div>${resolvedBadge}</div>
      <div class="so-card-title">${privateBadge}${escHtml(post.text)}</div>
      ${post.workbookName?`<div style="font-size:.6rem;color:#aaa;margin-bottom:4px;"><i class="fa-solid fa-book" style="margin-right:3px;"></i>${escHtml(post.workbookName)}</div>`:""}
      ${preview?`<div class="so-card-preview">${preview}</div>`:""}
      ${subjectsHtml}
      ${tagsHtml}
    </div>
    <div class="so-card-divider"></div>
    <div class="so-card-foot">
      ${post.style==="discuss"?discussFooter:`<span class="so-card-author" onclick="event.preventDefault(); event.stopPropagation(); window.location.href='/mypage.html?uid=${post.authorId}'" style="text-decoration:none;color:inherit;cursor:pointer;" data-uid="${post.authorId}">${escHtml(post.authorName??"不明なユーザー")}${verifiedBadge}</span>`}
      ${devHtml}
      <button class="so-like-btn like-btn" data-post-id="${post.id}" ${isGuestMode?'data-guest="true"':""}>
        <span class="so-like-num${isLiked?" liked":""}" id="like-count-${post.id}">${post.likes??0}</span>
        <div class="so-like-dot${isLiked?" liked":""}"></div>
      </button>
    </div>`;
  return a;
}

export function updateLikeUI(id, liked) {
  const btn = document.getElementById(`post-card-${id}`)?.querySelector(".like-btn");
  if (!btn) return;
  btn.querySelector(".so-like-dot")?.classList.toggle("liked", liked);
  const num = btn.querySelector(".so-like-num");
  if (num) {
    num.classList.toggle("liked", liked);
    const cur = parseInt(num.textContent) || 0;
    num.textContent = liked ? cur + 1 : Math.max(0, cur - 1);
  }
}