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
import { escHtml, formatDate, renderHashtagBadges } from "./utils.js";
import { tryRenderMath } from "./ui.js";

// ── デバイス別初期ページサイズ ──
// iPad(700px以上)は15件、スマホは10件
const PAGE_SIZE = window.matchMedia("(min-width: 700px)").matches ? 15 : 10;

// ── モジュール内状態 ──
let _postCache     = [];   // フェッチ済み全投稿
let _cursor        = null; // Firestoreカーソル（最後のdoc）
let _hasMore       = true; // まだFirestoreに投稿があるか
let _isLoading     = false; // 重複ロード防止フラグ
let _observerReady = false; // Observer初期化済みフラグ

// ── スタイル注入 ──
(function injectStyles() {
  if (document.getElementById("so-timeline-styles")) return;
  const s = document.createElement("style");
  s.id = "so-timeline-styles";
  s.textContent = `
    /* ===== グリッド ===== */
    #timeline {
      display: grid !important;
      grid-template-columns: 1fr;
      gap: 10px;
      padding: 8px 12px 12px;
    }
    @media (min-width: 700px) {
      #timeline { grid-template-columns: repeat(3, 1fr); gap: 12px; padding: 16px; }
    }

    /* ===== スケルトン ===== */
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
      background: #fff;
      border-radius: 14px;
      border: 1px solid #eaeaea;
      overflow: hidden;
      pointer-events: none;
    }

    /* ===== フィルターボタン ===== */
    /* .so-filter-btn がtimeline.jsから付与される */
    .so-filter-btn {
      flex: 1 !important;
      padding: 6px 0 !important;
      border-radius: 9px !important;
      font-size: 0.75rem !important;
      font-weight: 700 !important;
      border: none !important;
      cursor: pointer !important;
      font-family: inherit !important;
      transition: all 0.15s !important;
      background: transparent !important;
      color: #888 !important;
    }
    .so-filter-btn.active {
      background: #f97316 !important;
      color: #fff !important;
      box-shadow: 0 2px 6px rgba(249,115,22,.3) !important;
    }

    /* ===== カード ===== */
    .so-card {
      background: #fff;
      border-radius: 14px;
      border: 1px solid #eaeaea;
      overflow: hidden;
      cursor: pointer;
      transition: box-shadow .18s, transform .18s;
      display: flex;
      flex-direction: column;
    }
    .so-card:hover { box-shadow: 0 4px 16px rgba(0,0,0,.09); transform: translateY(-1px); }
    .so-card:active { transform: translateY(0); }
    .so-card-body { padding: 14px 14px 10px; flex: 1; }

    .so-badge-row {
      display: flex; flex-wrap: wrap;
      align-items: center; gap: 5px; margin-bottom: 9px;
    }
    .so-type-badge {
      display: inline-block; font-size: .6rem; font-weight: 700;
      padding: 3px 8px; border-radius: 20px; background: #f3f4f6; color: #555;
    }
    /* 学年＋スタイル：くっついたカプセル・同色・外枠なし */
    .so-badge-pair {
      display: inline-flex;
      border-radius: 20px;
      overflow: hidden;   /* 内側の角を切り取ってくっつける */
    }
    .so-grade-badge, .so-style-badge {
      display: inline-block;
      font-size: .62rem;
      font-weight: 700;
      padding: 3px 9px;
      border-radius: 0;
      line-height: 1.4;
      border: none;
    }
    .so-grade-badge { border-right: 1px solid rgba(255,255,255,.7); }

    /* 学年色：gradeとstyleを完全同色 */
    .so-grade-elem, .so-style-elem { background:#fef9c3; color:#92400e; }
    .so-grade-jun,  .so-style-jun  { background:#dcfce7; color:#166534; }
    .so-grade-high, .so-style-high { background:#dbeafe; color:#1d4ed8; }
    .so-grade-univ, .so-style-univ { background:#f3e8ff; color:#6b21a8; }

    .so-card-title  { font-size:.95rem; font-weight:700; color:#111; line-height:1.45; margin-bottom:6px; }
    .so-card-preview { font-size:.77rem; color:#777; line-height:1.55; margin-bottom:4px; }
    .hashtag {
      display:inline-block; font-size:.63rem; color:#f97316;
      background:#fff7ed; border-radius:20px; padding:2px 7px;
      cursor:pointer; font-weight:600;
    }
    .so-card-divider { height:1px; background:#f0f0f0; margin:0 14px; }
    .so-card-foot {
      display:flex; align-items:center; justify-content:space-between;
      padding:8px 14px; gap:6px;
    }
    .so-card-author {
      font-size:.7rem; color:#aaa; font-weight:500;
      flex:1; min-width:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;
    }
    .so-card-dev { display:flex; align-items:center; gap:3px; }
    .so-dev-tri {
      width:0; height:0;
      border-left:4px solid transparent; border-right:4px solid transparent;
      border-bottom:7px solid #ccc;
    }
    .so-dev-tri.amber { border-bottom-color:#f59e0b; }
    .so-dev-num { font-size:.78rem; font-weight:700; color:#bbb; }
    .so-dev-num.amber { color:#f59e0b; }
    .so-like-btn {
      display:flex; align-items:center; gap:4px;
      background:none; border:none; cursor:pointer;
      padding:4px; border-radius:8px; transition:background .15s;
    }
    .so-like-btn:hover { background:#f9fafb; }
    .so-like-dot {
      width:17px; height:17px; border-radius:50%;
      background:#e0e0e0; transition:background .15s; flex-shrink:0;
    }
    .so-like-dot.liked { background:#e8204a; }
    .so-like-num { font-size:.78rem; font-weight:700; color:#bbb; }
    .so-like-num.liked { color:#e8204a; }

    /* ===== 無限スクロール sentinel ===== */
    #so-sentinel {
      height: 60px;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 8px 0;
    }
    .so-load-spinner {
      width: 24px; height: 24px;
      border: 3px solid #f0f0f0;
      border-top-color: #f97316;
      border-radius: 50%;
      animation: so-spin .7s linear infinite;
    }
    @keyframes so-spin { to { transform: rotate(360deg); } }
  `;
  document.head.appendChild(s);

  // フィルターボタンにクラスを付与（初回のみ）
  requestAnimationFrame(_patchFilterButtons);
})();

// ── フィルターボタンをCSSクラスベースに切り替え ──
function _patchFilterButtons() {
  ["all", "note", "discuss"].forEach(m => {
    const btn = document.getElementById(`style-filter-${m}`);
    if (!btn) return;
    btn.className = "so-filter-btn" + (m === "all" ? " active" : "");
  });
}

// ── スケルトン1枚分のHTML ──
function _skelCard() {
  return `
    <div class="so-skeleton-card">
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

// ── sentinelを初期化（1回のみ）──
// sentinelはDOMに常駐させてIntersectionObserverが監視
function _ensureSentinel() {
  if (document.getElementById("so-sentinel")) return;

  const sentinel = document.createElement("div");
  sentinel.id = "so-sentinel";
  // timeline-view の直下（#timelineの兄弟）に配置
  const view = document.getElementById("timeline-view");
  if (view) view.appendChild(sentinel);
}

// ── IntersectionObserver（1回だけ作成）──
function _setupObserver() {
  if (_observerReady) return;
  _observerReady = true;
  _ensureSentinel();

  const sentinel = document.getElementById("so-sentinel");
  if (!sentinel) return;

  const observer = new IntersectionObserver((entries) => {
    if (entries[0].isIntersecting) {
      _loadMore();
    }
  }, {
    // rootはデフォルト（viewport）、余白300pxで早めに発火
    rootMargin: "0px 0px 300px 0px",
    threshold: 0,
  });

  observer.observe(sentinel);
}

// ── sentinelにスピナーを表示/非表示 ──
function _setSentinelSpinner(show) {
  const s = document.getElementById("so-sentinel");
  if (!s) return;
  s.innerHTML = show
    ? `<div class="so-load-spinner"></div>`
    : "";
}

// ── Firestoreクエリ組み立て（常にtimestamp desc）──
function _buildQuery(afterDoc) {
  const col = collection(db, "artifacts", APP_ROOM_ID, "public", "data", "problems");
  if (afterDoc) {
    return query(col, orderBy("timestamp", "desc"), startAfter(afterDoc), limit(PAGE_SIZE));
  }
  return query(col, orderBy("timestamp", "desc"), limit(PAGE_SIZE));
}

// ── 最初の読み込み（リアルタイム）──
export function initTimelineListener() {
  // スケルトン表示
  const container = document.getElementById("timeline");
  if (container) {
    container.innerHTML = Array(PAGE_SIZE).fill(0).map(_skelCard).join("");
  }

  _postCache = [];
  _cursor    = null;
  _hasMore   = true;
  _isLoading = false;

  // sentinel を確保してから Observer を仕込む
  _ensureSentinel();
  _setSentinelSpinner(false);

  const q = _buildQuery(null);
  const unsub = onSnapshot(q, (snap) => {
    if (!snap.empty) _cursor = snap.docs[snap.docs.length - 1];
    _hasMore = snap.docs.length === PAGE_SIZE;

    // 先頭 PAGE_SIZE 件を更新（2ページ目以降は保持）
    const fresh = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    if (_postCache.length <= PAGE_SIZE) {
      _postCache = fresh;
    } else {
      // リアルタイム更新：先頭だけ差し替え
      _postCache = [...fresh, ..._postCache.slice(PAGE_SIZE)];
    }
    setState({ allPostsCache: _postCache });
    renderTimeline();

    // Observer は初回データ到着後に1度だけ起動
    _setupObserver();
    _setSentinelSpinner(false);
  });

  registerUnsubscribe("timeline", unsub);
}

// ── 追加読み込み（getDocs：1回限りの読み取りでFirestore節約）──
async function _loadMore() {
  if (_isLoading || !_hasMore || !_cursor) return;
  _isLoading = true;
  _setSentinelSpinner(true);

  // スケルトンをtimeline末尾に追加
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
  } catch (e) {
    console.error("loadMore:", e);
  } finally {
    document.getElementById("so-skel-more")?.remove();
    _isLoading = false;
    _setSentinelSpinner(_hasMore && false); // ロード後はスピナー非表示
    renderTimeline();
  }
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
  document.querySelectorAll("input[name='filter-cat']").forEach(e => { e.checked = activeFilters.includes(e.value); });
  document.querySelectorAll("input[name='filter-type']").forEach(e => { e.checked = activeTypes.includes(e.value); });
}

// フィルターボタンの色更新（CSSクラスで管理）
export function updateStyleFilterUI() {
  const { activeStyleFilter } = getState();
  ["all", "note", "discuss"].forEach(m => {
    const btn = document.getElementById(`style-filter-${m}`);
    if (!btn) return;
    btn.className = "so-filter-btn" + (m === activeStyleFilter ? " active" : "");
  });
}

export function toggleSortMode() {
  const { currentSortBy } = getState();
  const next = currentSortBy === "timestamp" ? "likes" : "timestamp";
  setState({ currentSortBy: next });
  const btn = document.getElementById("sort-mode-btn");
  if (btn) {
    btn.innerHTML = next === "timestamp"
      ? '<i class="fa-solid fa-clock"></i> 新着'
      : '<i class="fa-solid fa-fire"></i> 人気';
  }
  renderTimeline();
}

export function toggleSortOrder() {
  const { currentSortOrder } = getState();
  setState({ currentSortOrder: currentSortOrder === "desc" ? "asc" : "desc" });
  renderTimeline();
}

// ── タイムライン描画 ──
export function renderTimeline() {
  const container = document.getElementById("timeline");
  if (!container) return;

  const {
    allPostsCache, activeFilters, activeTypes, activeStyleFilter,
    searchQuery, searchQNum, searchPageNum,
    currentSortBy, currentSortOrder,
    currentUser, isAdmin,
  } = getState();

  // ── フィルタリング（タイトル・タグのみ検索）──
  let filtered = allPostsCache.filter(p => {
    if (p.isPrivate && p.authorId !== currentUser?.uid && !isAdmin) return false;
    if (!activeFilters.includes(p.category))                         return false;
    if (!activeTypes.includes(p.postType ?? "normal"))               return false;
    if (activeStyleFilter !== "all" && p.style !== activeStyleFilter) return false;

    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      if (q.startsWith("#")) {
        const tag = q.slice(1);
        if (!(p.tags ?? []).some(t => t.toLowerCase().includes(tag))) return false;
      } else {
        const inTitle = (p.text ?? "").toLowerCase().includes(q);
        const inTags  = (p.tags ?? []).some(t => t.toLowerCase().includes(q));
        if (!inTitle && !inTags) return false;
      }
    }
    if (searchQNum    && String(p.questionNumber) !== searchQNum)    return false;
    if (searchPageNum && String(p.pageNumber)     !== searchPageNum) return false;

    // 絞り込みパネルのフィルタ
    const sfGrades = window._sfActiveGrades;
    if (sfGrades && sfGrades.length > 0 && !sfGrades.includes(p.category)) return false;
    const sfTypes  = window._sfActiveTypes;
    if (sfTypes  && sfTypes.length  > 0 && !sfTypes.includes(p.postType ?? "normal")) return false;
    const sfSubject = window._sfActiveSubject;
    if (sfSubject) {
      const text = `${p.text} ${p.explanation ?? ""} ${(p.tags ?? []).join(" ")}`.toLowerCase();
      if (!text.includes(sfSubject)) return false;
    }

    return true;
  });

  // ── ソート（クライアントサイド）──
  // 学年優先設定を読み取り
  const preferredGrade = localStorage.getItem("so_preferred_grade") ?? "";

  filtered.sort((a, b) => {
    // 学年優先：設定された学年を先頭に
    if (preferredGrade) {
      const aMatch = a.category === preferredGrade ? 0 : 1;
      const bMatch = b.category === preferredGrade ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
    }
    let diff = 0;
    if (currentSortBy === "likes") {
      diff = (b.likes ?? 0) - (a.likes ?? 0);
    } else {
      diff = (b.timestamp?.seconds ?? 0) - (a.timestamp?.seconds ?? 0);
    }
    return currentSortOrder === "asc" ? -diff : diff;
  });

  // ── 描画 ──
  // ローディング中のスケルトンを一旦除去（_loadMoreで追加されたもの）
  document.getElementById("so-skel-more")?.remove();

  container.innerHTML = "";

  if (filtered.length === 0) {
    const empty = document.createElement("div");
    empty.style.cssText = "grid-column:1/-1;text-align:center;padding:48px 0;color:#bbb;font-size:.85rem;";
    empty.textContent = "投稿が見つかりません。";
    container.appendChild(empty);
  } else {
    filtered.forEach(post => container.appendChild(_createPostCard(post)));
  }

  tryRenderMath(container);
}

// ── カード生成 ──
function _createPostCard(post) {
  const { isAdmin, currentUser, isGuestMode } = getState();
  const div = document.createElement("div");
  div.id = `post-card-${post.id}`;
  div.className = "so-card";
  div.dataset.postId = post.id;

  const devVal  = post.difficultyLevel === "none" ? 0 : (parseInt(post.deviationValue) || 50);
  const isAmber = devVal > 0 && devVal >= 65;
  const isLiked = localStorage.getItem(`liked_${post.id}`) === "true";
  const gradeLabel = { elementary: "小学生", junior: "中学生", high: "高校生" }[post.category] ?? "応用";
  const styleLabel = post.style === "discuss" ? "質問" : "解説";
  const colorKey   = { elementary: "elem", junior: "jun", high: "high" }[post.category] ?? "univ";

  const typeBadge = post.postType === "pdf_upload" ? '<span class="so-type-badge">PDF</span>'
    : post.postType === "past_exam"  ? '<span class="so-type-badge">過去問</span>'
    : post.postType === "workbook"   ? '<span class="so-type-badge">問題集</span>'
    : "";

  const devHtml = devVal === 0
    ? `<div class="so-card-dev"><span class="so-dev-num" style="color:#ddd;">−</span></div>`
    : `<div class="so-card-dev">
         <div class="so-dev-tri${isAmber ? " amber" : ""}"></div>
         <span class="so-dev-num${isAmber ? " amber" : ""}">${devVal}</span>
       </div>`;

  let preview = (post.explanation ?? "")
    .replace(/<[^>]*>/g, "").replace(/\{\{[^}]+\}\}/g, "")
    .trim().slice(0, 60);
  if (preview.length >= 60) preview += "…";

  const tagsHtml = (post.tags?.length)
    ? `<div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:6px;">
         ${post.tags.map(t => `<span class="hashtag" data-hashtag="${escHtml(t)}">#${escHtml(t)}</span>`).join("")}
       </div>` : "";

  const privateBadge = post.isPrivate
    ? `<span class="so-type-badge" style="background:#555;color:#fff;"><i class="fa-solid fa-lock" style="font-size:.5rem;"></i> 非公開</span>` : "";
  const verifiedBadge = post.isAdmin
    ? '<i class="fa-solid fa-circle-check" style="color:#3b82f6;font-size:.7rem;margin-left:3px;" title="公式"></i>' : "";

  div.innerHTML = `
    <div class="so-card-body">
      <div class="so-badge-row">
        ${typeBadge}
        <div class="so-badge-pair">
          <span class="so-grade-badge so-grade-${colorKey}">${gradeLabel}</span>
          <span class="so-style-badge so-style-${colorKey}">${styleLabel}</span>
        </div>
      </div>
      <div class="so-card-title">${privateBadge}${escHtml(post.text)}</div>
      ${post.workbookName ? `<div style="font-size:.6rem;color:#aaa;margin-bottom:4px;"><i class="fa-solid fa-book" style="margin-right:3px;"></i>${escHtml(post.workbookName)}</div>` : ""}
      ${preview ? `<div class="so-card-preview">${preview}</div>` : ""}
      ${tagsHtml}
    </div>
    <div class="so-card-divider"></div>
    <div class="so-card-foot">
      ${post.style === "discuss" ? `
        <span class="so-card-author" style="color:#aaa; font-weight:500; text-decoration:none;">
          ${(post.commentCount || 0) > 0 ? `${post.commentCount}件の回答` : "回答待ち"}
        </span>
      ` : `
        <a class="so-card-author" href="mypage.html?uid=${post.authorId}"
          onclick="event.stopPropagation();"
          style="text-decoration:none;color:inherit;cursor:pointer;"
          data-uid="${post.authorId}">
          ${escHtml(post.authorName ?? "不明なユーザー")}${verifiedBadge}
        </a>
      `}
      ${devHtml}
      <button class="so-like-btn like-btn" data-post-id="${post.id}"
        ${isGuestMode ? 'data-guest="true"' : ""}>
        <span class="so-like-num${isLiked ? " liked" : ""}" id="like-count-${post.id}">${post.likes ?? 0}</span>
        <div class="so-like-dot${isLiked ? " liked" : ""}"></div>
      </button>
    </div>`;

  return div;
}

// ── いいねUI更新 ──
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