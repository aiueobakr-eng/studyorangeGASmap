// ============================================================
// myarticle.js — 自分の記事・コメント管理（YouTubeスタジオ風）
// ============================================================
import {
  collection, query, where, getDocs, getDoc, doc,
  updateDoc, deleteDoc, increment, setDoc, serverTimestamp,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { db }                         from "./firebase.js";
import { APP_ROOM_ID, IMAGE_GAS_URL } from "./config.js";
import { getState }                   from "./store.js";
import { showToast }                  from "./ui.js";
import { escHtml, formatDate }        from "./utils.js";

let _sortBy = "timestamp";
let _order  = "desc";
let _cachedPosts = [];

// ── ページ開閉 ──────────────────────────────────────────────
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

// ── ソート ──────────────────────────────────────────────────
window.setMyArticleSort = (s) => {
  _sortBy = s;
  // ★ IDは ma-sort-time / ma-sort-likes（timestamp→timeに注意）
  const ID_MAP = { timestamp: "ma-sort-time", likes: "ma-sort-likes" };
  const activeClass   = "px-3 py-1.5 rounded-lg text-xs font-bold bg-white text-orange-600 shadow-sm";
  const inactiveClass = "px-3 py-1.5 rounded-lg text-xs font-bold text-gray-500";
  Object.entries(ID_MAP).forEach(([key, id]) => {
    const el = document.getElementById(id);
    if (el) el.className = s === key ? activeClass : inactiveClass;
  });
  renderMyArticleList();
};

window.setMyArticleOrder = (o) => {
  _order = o;
  ["desc","asc"].forEach(k => {
    const el = document.getElementById(`ma-order-${k}`);
    if (!el) return;
    el.className = o === k
      ? "px-3 py-1.5 rounded-lg text-xs font-bold bg-white text-orange-600 shadow-sm"
      : "px-3 py-1.5 rounded-lg text-xs font-bold text-gray-500 hover:bg-gray-200";
  });
  renderMyArticleList();
};

// ── タブ ────────────────────────────────────────────────────
window.switchMyArticleTab = (tab) => {
  const isDark = document.body.classList.contains("dark-mode");
  const activeClass  = isDark ? "flex-1 py-1.5 rounded-lg text-xs font-bold text-orange-600 bg-white shadow-sm" : "flex-1 py-1.5 rounded-lg text-xs font-bold bg-white text-orange-600 shadow-sm";
  const inactiveClass = "flex-1 py-1.5 rounded-lg text-xs font-bold text-gray-500";

  document.getElementById("ma-tab-posts").className    = tab === "posts"    ? activeClass : inactiveClass;
  document.getElementById("ma-tab-comments").className = tab === "comments" ? activeClass : inactiveClass;
  document.getElementById("ma-posts-section")?.classList.toggle("hidden",    tab !== "posts");
  document.getElementById("ma-comments-section")?.classList.toggle("hidden", tab !== "comments");
  if (tab === "comments") _renderMyCommentList();
};

// ── 投稿一覧（YouTubeスタジオ風） ────────────────────────────
async function renderMyArticleList() {
  const { currentUser } = getState();
  const uid = currentUser?.uid;
  if (!uid) return;

  const c = document.getElementById("myarticle-list");
  if (!c) return;
  c.innerHTML = `<div style="text-align:center;padding:32px 0;color:#9ca3af;font-size:13px;">読み込み中…</div>`;

  try {
    const snap = await getDocs(query(
      collection(db, "artifacts", APP_ROOM_ID, "public", "data", "problems"),
      where("authorId", "==", uid)
    ));
    _cachedPosts = snap.docs.map(d => ({ id: d.id, ...d.data() }));

    _cachedPosts.sort((a, b) => {
      const va = _sortBy === "likes" ? (a.likes||0) : (a.timestamp?.seconds||0);
      const vb = _sortBy === "likes" ? (b.likes||0) : (b.timestamp?.seconds||0);
      return _order === "desc" ? vb - va : va - vb;
    });

    if (!_cachedPosts.length) {
      c.innerHTML = `<div style="text-align:center;padding:40px 0;color:#9ca3af;font-size:13px;">投稿がありません</div>`;
      return;
    }

    // ヘッダー（横スクロール対応）
    c.innerHTML = `
      <style>
        .ma-table-wrap { overflow-x:auto; -webkit-overflow-scrolling:touch; background:#fff; }
        .ma-table { min-width:520px; width:100%; background:#fff; }
        .ma-row { display:grid; grid-template-columns:minmax(140px,1fr) 90px 70px 64px 50px 50px; align-items:center; }
        .ma-header { background:#fafafa!important; color:#9ca3af!important; }
        .ma-title { color:#111; }
        .ma-sub { color:#6b7280; }
        .ma-status { color:#374151; }
        .ma-row { border-bottom:1px solid #f3f4f6; }
        .ma-row:not(.ma-row-selected):hover { background:#f9fafb; }
        .ma-row-selected { background:#1a1a1a!important; }
        .ma-row-selected .ma-title { color:#fff!important; }
        .ma-row-selected .ma-sub   { color:#aaa!important; }
        .ma-icon-row { display:none; grid-column:1/-1; padding:6px 12px 8px; gap:8px; align-items:center; border-top:1px solid #2a2a2a; }
        .ma-row-selected .ma-icon-row { display:flex; }
        /* ダークモード：body.dark-modeクラスで制御 */
        body.dark-mode .ma-table-wrap { background:#171D27; }
        body.dark-mode .ma-table { background:#171D27; }
        body.dark-mode .ma-header { background:#1e2535!important; color:#8892a4!important; border-bottom-color:#2a3142!important; }
        body.dark-mode .ma-title { color:#e8eaf0!important; }
        body.dark-mode .ma-sub { color:#8892a4!important; }
        body.dark-mode .ma-status { color:#c8cdd8!important; }
        body.dark-mode .ma-row { border-bottom-color:#2a3142!important; }
        body.dark-mode .ma-row:not(.ma-row-selected):hover { background:#1e2535!important; }
      </style>
      <div class="ma-table-wrap">
        <div class="ma-table">
          <div class="ma-header ma-row" style="padding:6px 12px;border-bottom:1px solid #e5e7eb;font-size:11px;font-weight:600;">
            <div>投稿</div>
            <div style="text-align:center;">公開設定</div>
            <div style="text-align:center;">制限</div>
            <div style="text-align:right;">日付</div>
            <div style="text-align:right;">いいね</div>
            <div style="text-align:right;">コメント</div>
          </div>
          ${_cachedPosts.map(p => _renderRow(p)).join("")}
        </div>
      </div>`;

  } catch(e) {
    c.innerHTML = `<div style="text-align:center;padding:32px 0;color:#ef4444;font-size:12px;">読み込み失敗: ${e.message}</div>`;
  }
}

function _renderRow(p) {
  const isPrivate  = p.isPrivate === true;
  const isLocked   = p.adminLockedPrivate === true;
  const date       = p.timestamp?.toDate
    ? p.timestamp.toDate().toLocaleDateString("ja-JP", { month:"numeric", day:"numeric" })
    : "";

  // タイトル20文字制限
  const titleText = p.text || "";
  const titleDisp = titleText.length > 20 ? titleText.slice(0, 20) + "…" : titleText;

  // 公開設定バッジ（SVGアイコン使用）
  let statusBadge;
  if (isLocked) {
    statusBadge = `<span class="ma-status" style="font-size:11px;font-weight:600;color:#b45309;white-space:nowrap;display:inline-flex;align-items:center;gap:3px;">
      <svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor"><path d="M8 1a4 4 0 0 0-4 4v1H3a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V7a1 1 0 0 0-1-1h-1V5a4 4 0 0 0-4-4z"/></svg>
      非公開</span>`;
  } else if (isPrivate) {
    statusBadge = `<span class="ma-status" style="font-size:11px;font-weight:600;color:#6b7280;white-space:nowrap;display:inline-flex;align-items:center;gap:3px;">
      <svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor"><path d="M8 1a4 4 0 0 0-4 4v1H3a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V7a1 1 0 0 0-1-1h-1V5a4 4 0 0 0-4-4z"/></svg>
      非公開</span>`;
  } else {
    statusBadge = `<span class="ma-status" style="font-size:11px;font-weight:600;color:#374151;white-space:nowrap;display:inline-flex;align-items:center;gap:3px;">
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
      公開</span>`;
  }

  // 制限バッジ（SVGアイコン）
  const REASON_SHORT = { copyright:"著作権", spam:"スパム", harmful:"有害" };
  const limitBadge = isLocked
    ? `<span style="font-size:11px;font-weight:600;color:#b45309;white-space:nowrap;display:inline-flex;align-items:center;gap:3px;">
        <svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor"><path d="M8.982 1.566a1.13 1.13 0 0 0-1.96 0L.165 13.233c-.457.778.091 1.767.98 1.767h13.713c.889 0 1.438-.99.98-1.767L8.982 1.566zM8 5a.905.905 0 0 1 .9.995l-.35 3.507a.552.552 0 0 1-1.1 0L7.1 5.995A.905.905 0 0 1 8 5zm.002 6a1 1 0 1 1 0 2 1 1 0 0 1 0-2z"/></svg>
        ${REASON_SHORT[p.adminPrivateReason]||"制限"}</span>`
    : `<span style="font-size:11px;color:#9ca3af;">なし</span>`;

  return `
    <div class="ma-row" id="ma-row-${p.id}" onclick="window._maSelectRow('${p.id}')"
      style="padding:10px 12px 0;border-bottom:1px solid #f3f4f6;cursor:pointer;transition:background .1s;flex-direction:column;">
      <!-- メインコンテンツ行 -->
      <div class="ma-row" style="width:100%;padding:0 0 10px;">
        <div style="min-width:0;padding-right:8px;">
          <div class="ma-title" style="font-size:13px;font-weight:600;color:${isLocked?'#b45309':'#111'};
            white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
            ${escHtml(titleDisp)}
          </div>
        </div>
        <div style="text-align:center;">${statusBadge}</div>
        <div style="text-align:center;">${limitBadge}</div>
        <div class="ma-sub" style="text-align:right;font-size:11px;color:#6b7280;">${date}</div>
        <div style="text-align:right;font-size:11px;color:#374151;">${p.likes||0}</div>
        <div class="ma-sub" style="text-align:right;font-size:11px;color:#9ca3af;">${p.commentCount||0}</div>
      </div>
      <!-- 選択時のアイコン行 -->
      <div class="ma-icon-row">
        <button onclick="event.stopPropagation();window._editMyPost('${p.id}')"
          style="display:flex;align-items:center;gap:4px;padding:6px 12px;border:1px solid #444;border-radius:20px;background:none;color:#ddd;font-size:12px;cursor:pointer;">
          <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor"><path d="M12.854.146a.5.5 0 0 0-.707 0L10.5 1.793 14.207 5.5l1.647-1.646a.5.5 0 0 0 0-.708l-3-3zm.646 6.061L9.793 2.5 3.293 9H3.5a.5.5 0 0 1 .5.5v.5h.5a.5.5 0 0 1 .5.5v.5h.5a.5.5 0 0 1 .5.5v.5h.5a.5.5 0 0 1 .5.5v.207l6.5-6.5zm-7.468 7.468A.5.5 0 0 1 6 13.5V13h-.5a.5.5 0 0 1-.5-.5V12h-.5a.5.5 0 0 1-.5-.5V11h-.5a.5.5 0 0 1-.5-.5V10h-.5a.499.499 0 0 1-.175-.032l-.179.178a.5.5 0 0 0-.11.168l-2 5a.5.5 0 0 0 .65.65l5-2a.5.5 0 0 0 .168-.11l.178-.178z"/></svg>
          編集
        </button>
        <button onclick="event.stopPropagation();window.open('/post/${encodeURIComponent(p.id)}','_blank')"
          style="display:flex;align-items:center;gap:4px;padding:6px 12px;border:1px solid #444;border-radius:20px;background:none;color:#ddd;font-size:12px;cursor:pointer;">
          <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor"><path fill-rule="evenodd" d="M8.636 3.5a.5.5 0 0 0-.5-.5H1.5A1.5 1.5 0 0 0 0 4.5v10A1.5 1.5 0 0 0 1.5 16h10a1.5 1.5 0 0 0 1.5-1.5V7.864a.5.5 0 0 0-1 0V14.5a.5.5 0 0 1-.5.5h-10a.5.5 0 0 1-.5-.5v-10a.5.5 0 0 1 .5-.5h6.636a.5.5 0 0 0 .5-.5z"/><path fill-rule="evenodd" d="M16 .5a.5.5 0 0 0-.5-.5h-5a.5.5 0 0 0 0 1h3.793L6.146 9.146a.5.5 0 1 0 .708.708L15 1.707V5.5a.5.5 0 0 0 1 0v-5z"/></svg>
          開く
        </button>
        <div style="position:relative;">
          <button onclick="event.stopPropagation();window._maToggleSubMenu('${p.id}')"
            style="display:flex;align-items:center;gap:4px;padding:6px 12px;border:1px solid #444;border-radius:20px;background:none;color:#ddd;font-size:12px;cursor:pointer;">
            <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor"><circle cx="8" cy="3" r="1.5"/><circle cx="8" cy="8" r="1.5"/><circle cx="8" cy="13" r="1.5"/></svg>
            詳細
          </button>
          <div id="ma-sub-${p.id}" style="display:none;position:absolute;left:0;top:36px;background:#2a2a2a;border-radius:12px;box-shadow:0 8px 24px rgba(0,0,0,.4);z-index:200;min-width:180px;overflow:hidden;">
            <div onclick="event.stopPropagation();window._togglePrivate('${p.id}',${isPrivate});document.getElementById('ma-sub-${p.id}').style.display='none'"
              style="padding:12px 16px;font-size:13px;color:#e5e7eb;cursor:pointer;border-bottom:1px solid #3a3a3a;display:flex;align-items:center;gap:8px;">
              ${isPrivate
                ? `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg> 公開にする`
                : `<svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor"><path d="M8 1a4 4 0 0 0-4 4v1H3a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V7a1 1 0 0 0-1-1h-1V5a4 4 0 0 0-4-4z"/></svg> 非公開にする`}
            </div>
            <div onclick="event.stopPropagation();window._toggleCommentAllow('${p.id}',${p.allowComment!==false});document.getElementById('ma-sub-${p.id}').style.display='none'"
              style="padding:12px 16px;font-size:13px;color:${isPrivate?'#555':'#e5e7eb'};cursor:${isPrivate?'not-allowed':'pointer'};border-bottom:1px solid #3a3a3a;display:flex;align-items:center;gap:8px;">
              <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor"><path d="M2.678 11.894a1 1 0 0 1 .287.801 10.97 10.97 0 0 1-.398 2c1.395-.323 2.247-.697 2.634-.893a1 1 0 0 1 .71-.074A8.06 8.06 0 0 0 8 14c3.996 0 7-2.807 7-6 0-3.192-3.004-6-7-6S1 4.808 1 8c0 1.468.617 2.83 1.678 3.894z"/></svg>
              ${p.allowComment !== false ? "コメントをオフ" : "コメントをオン"}
            </div>
            <div onclick="event.stopPropagation();window._maSharePost('${p.id}');document.getElementById('ma-sub-${p.id}').style.display='none'"
              style="padding:12px 16px;font-size:13px;color:#e5e7eb;cursor:pointer;border-bottom:1px solid #3a3a3a;display:flex;align-items:center;gap:8px;">
              <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor"><path d="M13.5 1a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM11 2.5a2.5 2.5 0 1 1 .603 1.628l-6.718 3.12a2.499 2.499 0 0 1 0 1.504l6.718 3.12a2.5 2.5 0 1 1-.488.876l-6.718-3.12a2.5 2.5 0 1 1 0-3.256l6.718-3.12A2.5 2.5 0 0 1 11 2.5z"/></svg>
              共有
            </div>
            <div onclick="event.stopPropagation();window._deleteMyPost('${p.id}');document.getElementById('ma-sub-${p.id}').style.display='none'"
              style="padding:12px 16px;font-size:13px;color:#ef4444;cursor:pointer;display:flex;align-items:center;gap:8px;">
              <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor"><path d="M5.5 5.5A.5.5 0 0 1 6 6v6a.5.5 0 0 1-1 0V6a.5.5 0 0 1 .5-.5zm2.5 0a.5.5 0 0 1 .5.5v6a.5.5 0 0 1-1 0V6a.5.5 0 0 1 .5-.5zm3 .5a.5.5 0 0 0-1 0v6a.5.5 0 0 0 1 0V6z"/><path fill-rule="evenodd" d="M14.5 3a1 1 0 0 1-1 1H13v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V4h-.5a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1H6a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1h3.5a1 1 0 0 1 1 1v1zM4.118 4L4 4.059V13a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V4.059L11.882 4H4.118zM2.5 3V2h11v1h-11z"/></svg>
              削除
            </div>
          </div>
        </div>
      </div>
    </div>`;
}

// ── 行タップ → 選択状態トグル ─────────────────────────────────
let _selectedRowId = null;
window._maSelectRow = (postId) => {
  const p = _cachedPosts.find(x => x.id === postId);
  if (!p) return;

  if (p.adminLockedPrivate) {
    // ★ まず理由カードを表示（詳細は別ボタン）
    _showLockedReasonCard(p);
    return;
  }

  // 選択解除
  if (_selectedRowId === postId) {
    document.getElementById(`ma-row-${postId}`)?.classList.remove("ma-row-selected");
    _selectedRowId = null;
    return;
  }

  // 前の選択を解除
  if (_selectedRowId) {
    document.getElementById(`ma-row-${_selectedRowId}`)?.classList.remove("ma-row-selected");
  }
  _selectedRowId = postId;
  document.getElementById(`ma-row-${postId}`)?.classList.add("ma-row-selected");
};

// ── 制限理由カード（1段階目）──────────────────────────────────
function _showLockedReasonCard(p) {
  document.getElementById("ma-reason-card")?.remove();

  const REASON_LABELS = { copyright:"著作権侵害", spam:"スパムや宣伝", harmful:"第三者を傷つける可能性のある投稿" };
  const REASON_ICONS  = { copyright:"©", spam:"📢", harmful:"⚠" };
  const REASON_DESCS  = {
    copyright: "著作権で保護されているコンテンツが見つかりました。一部のユーザーはこの投稿を閲覧できません。",
    spam:      "スパムまたは宣伝目的のコンテンツが見つかりました。",
    harmful:   "第三者を傷つける可能性のある内容が確認されました。",
  };
  const rk = p.adminPrivateReason || "copyright";
  const overlay = document.createElement("div");
  overlay.id = "ma-reason-card";
  overlay.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:9999;display:flex;align-items:flex-end;justify-content:center;";
  overlay.innerHTML = `
    <div style="background:#1a1a1a;width:100%;max-width:540px;border-radius:16px 16px 0 0;padding:20px;">
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:12px;">
        <span style="font-size:20px;">${REASON_ICONS[rk]||"⚠"}</span>
        <div>
          <div style="font-size:.72rem;color:#9ca3af;margin-bottom:2px;">制限の理由</div>
          <div style="font-size:.95rem;font-weight:700;color:#fff;">${REASON_LABELS[rk]||rk}</div>
        </div>
      </div>
      <p style="font-size:.82rem;color:#9ca3af;line-height:1.6;margin-bottom:16px;">${REASON_DESCS[rk]||""}</p>
      <div style="display:flex;gap:8px;">
        <button onclick="document.getElementById('ma-reason-card').remove()"
          style="flex:1;padding:10px;border:1px solid #3a3a3a;border-radius:10px;background:none;color:#9ca3af;font-size:.83rem;font-weight:600;cursor:pointer;">
          閉じる
        </button>
        <button onclick="document.getElementById('ma-reason-card').remove();window._showLockedDetailPanel(window._cachedPostById('${p.id}'))"
          style="flex:1;padding:10px;background:#374151;border:none;border-radius:10px;color:#fff;font-size:.83rem;font-weight:600;cursor:pointer;">
          詳細を表示
        </button>
      </div>
    </div>`;
  overlay.addEventListener("click", e => { if (e.target === overlay) overlay.remove(); });
  document.body.appendChild(overlay);
}

// 外部からpostを取得するためのヘルパー
window._cachedPostById = (postId) => _cachedPosts.find(x => x.id === postId);

window._maToggleSubMenu = (postId) => {
  const menu = document.getElementById(`ma-sub-${postId}`);
  if (!menu) return;
  const isOpen = menu.style.display !== "none";
  // 全メニューを閉じる
  document.querySelectorAll('[id^="ma-sub-"]').forEach(m => m.style.display = "none");
  if (!isOpen) menu.style.display = "block";
};
document.addEventListener("click", () => {
  document.querySelectorAll('[id^="ma-sub-"]').forEach(m => m.style.display = "none");
});

window._maSharePost = (postId) => {
  const url = `${location.origin}/post/${encodeURIComponent(postId)}`;
  if (navigator.share) {
    navigator.share({ url });
  } else {
    navigator.clipboard?.writeText(url).then(() => showToast("URLをコピーしました","success"));
  }
};

// ── 強制非公開の詳細パネル（中央モーダル） ──────────────────
window._showLockedDetailPanel = function(p) {
  document.getElementById("ma-locked-panel")?.remove();
  if (!p) return;

  const REASON_LABELS = { copyright:"著作権侵害", spam:"スパムや宣伝", harmful:"第三者を傷つける可能性のある投稿" };
  const reasonLabel = REASON_LABELS[p.adminPrivateReason] || "コミュニティ規定違反";

  const overlay = document.createElement("div");
  overlay.id = "ma-locked-panel";
  overlay.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px;";
  overlay.innerHTML = `
    <div style="background:#fff;width:100%;max-width:480px;border-radius:16px;max-height:85vh;overflow-y:auto;">
      <!-- ヘッダー -->
      <div style="display:flex;align-items:center;justify-content:space-between;padding:16px 20px;border-bottom:1px solid #f0f0f0;">
        <div>
          <div style="font-size:.72rem;color:#9ca3af;margin-bottom:2px;">現在の状況</div>
          <div style="font-size:.95rem;font-weight:700;color:#111;">この投稿は非公開になっています</div>
        </div>
        <button onclick="document.getElementById('ma-locked-panel').remove()"
          style="width:32px;height:32px;border:none;background:none;font-size:1.2rem;color:#6b7280;cursor:pointer;border-radius:50%;display:flex;align-items:center;justify-content:center;">
          <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M4.646 4.646a.5.5 0 0 1 .708 0L8 7.293l2.646-2.647a.5.5 0 0 1 .708.708L8.707 8l2.647 2.646a.5.5 0 0 1-.708.708L8 8.707l-2.646 2.647a.5.5 0 0 1-.708-.708L7.293 8 4.646 5.354a.5.5 0 0 1 0-.708z"/></svg>
        </button>
      </div>
      <!-- 状態説明 -->
      <div style="padding:16px 20px;border-bottom:1px solid #f0f0f0;">
        <div style="display:flex;align-items:flex-start;gap:12px;margin-bottom:14px;">
          <div style="width:20px;height:20px;border-radius:50%;background:#22c55e;display:flex;align-items:center;justify-content:center;flex-shrink:0;margin-top:1px;">
            <svg width="10" height="10" viewBox="0 0 12 12" fill="white"><path d="M10 3L5 8.5 2 5.5" stroke="white" stroke-width="1.8" stroke-linecap="round" fill="none"/></svg>
          </div>
          <div>
            <div style="font-size:.83rem;font-weight:700;color:#111;margin-bottom:2px;">アカウント</div>
            <div style="font-size:.75rem;color:#6b7280;line-height:1.5;">この投稿への申し立ては、アカウントには影響しません。これは違反警告ではありません。</div>
          </div>
        </div>
        <div style="display:flex;align-items:flex-start;gap:12px;">
          <div style="width:20px;height:20px;border-radius:50%;background:#f59e0b;display:flex;align-items:center;justify-content:center;flex-shrink:0;margin-top:1px;">
            <svg width="10" height="10" viewBox="0 0 16 16" fill="white"><path d="M8.982 1.566a1.13 1.13 0 0 0-1.96 0L.165 13.233c-.457.778.091 1.767.98 1.767h13.713c.889 0 1.438-.99.98-1.767zM8 5a.905.905 0 0 1 .9.995l-.35 3.507a.552.552 0 0 1-1.1 0L7.1 5.995A.905.905 0 0 1 8 5zm.002 6a1 1 0 1 1 0 2 1 1 0 0 1 0-2z"/></svg>
          </div>
          <div>
            <div style="font-size:.83rem;font-weight:700;color:#111;margin-bottom:2px;">公開設定</div>
            <div style="font-size:.75rem;color:#6b7280;line-height:1.5;">理由：${reasonLabel}。運営の申し立てにより、この投稿は現在非公開になっています。</div>
          </div>
        </div>
      </div>
      <!-- 対応を選択 -->
      <div style="padding:16px 20px;">
        <div style="font-size:.78rem;font-weight:700;color:#374151;margin-bottom:12px;">対応を選択</div>
        <div onclick="window._maLockedDelete('${p.id}')"
          style="display:flex;align-items:center;gap:14px;padding:12px 14px;border:1px solid #e5e7eb;border-radius:10px;margin-bottom:8px;cursor:pointer;"
          onmouseover="this.style.background='#f9fafb'" onmouseout="this.style.background=''">
          <svg width="18" height="18" viewBox="0 0 16 16" fill="#374151"><path d="M5.5 5.5A.5.5 0 0 1 6 6v6a.5.5 0 0 1-1 0V6a.5.5 0 0 1 .5-.5zm2.5 0a.5.5 0 0 1 .5.5v6a.5.5 0 0 1-1 0V6a.5.5 0 0 1 .5-.5zm3 .5a.5.5 0 0 0-1 0v6a.5.5 0 0 0 1 0V6z"/><path fill-rule="evenodd" d="M14.5 3a1 1 0 0 1-1 1H13v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V4h-.5a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1H6a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1h3.5a1 1 0 0 1 1 1v1zM4.118 4L4 4.059V13a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V4.059L11.882 4H4.118zM2.5 3V2h11v1h-11z"/></svg>
          <div>
            <div style="font-size:.85rem;font-weight:700;color:#111;margin-bottom:2px;">削除する</div>
            <div style="font-size:.73rem;color:#9ca3af;">投稿を完全に削除します。この操作は取り消せません。</div>
          </div>
        </div>
        <div onclick="window._maLockedEdit('${p.id}')"
          style="display:flex;align-items:center;gap:14px;padding:12px 14px;border:1px solid #e5e7eb;border-radius:10px;margin-bottom:8px;cursor:pointer;"
          onmouseover="this.style.background='#f9fafb'" onmouseout="this.style.background=''">
          <svg width="18" height="18" viewBox="0 0 16 16" fill="#374151"><path d="M12.854.146a.5.5 0 0 0-.707 0L10.5 1.793 14.207 5.5l1.647-1.646a.5.5 0 0 0 0-.708l-3-3zm.646 6.061L9.793 2.5 3.293 9H3.5a.5.5 0 0 1 .5.5v.5h.5a.5.5 0 0 1 .5.5v.5h.5a.5.5 0 0 1 .5.5v.5h.5a.5.5 0 0 1 .5.5v.207l6.5-6.5zm-7.468 7.468A.5.5 0 0 1 6 13.5V13h-.5a.5.5 0 0 1-.5-.5V12h-.5a.5.5 0 0 1-.5-.5V11h-.5a.5.5 0 0 1-.5-.5V10h-.5a.499.499 0 0 1-.175-.032l-.179.178a.5.5 0 0 0-.11.168l-2 5a.5.5 0 0 0 .65.65l5-2a.5.5 0 0 0 .168-.11l.178-.178z"/></svg>
          <div>
            <div style="font-size:.85rem;font-weight:700;color:#111;margin-bottom:2px;">編集して再申請する</div>
            <div style="font-size:.73rem;color:#9ca3af;">内容を修正して審査を申請します。最大30日かかります。</div>
          </div>
        </div>
        <div onclick="window._maLockedAppeal('${p.id}')"
          style="display:flex;align-items:center;gap:14px;padding:12px 14px;border:1px solid #e5e7eb;border-radius:10px;cursor:pointer;"
          onmouseover="this.style.background='#f9fafb'" onmouseout="this.style.background=''">
          <svg width="18" height="18" viewBox="0 0 16 16" fill="#374151"><path d="M8 15A7 7 0 1 1 8 1a7 7 0 0 1 0 14zm0 1A8 8 0 1 0 8 0a8 8 0 0 0 0 16z"/><path d="m8.93 6.588-2.29.287-.082.38.45.083c.294.07.352.176.288.469l-.738 3.468c-.194.897.105 1.319.808 1.319.545 0 1.178-.252 1.465-.598l.088-.416c-.2.176-.492.246-.686.246-.275 0-.375-.193-.304-.533L8.93 6.588zM9 4.5a1 1 0 1 1-2 0 1 1 0 0 1 2 0z"/></svg>
          <div>
            <div style="font-size:.85rem;font-weight:700;color:#111;margin-bottom:2px;">異議申し立てをする</div>
            <div style="font-size:.73rem;color:#9ca3af;">コンテンツに対して正当な権利を持つ場合に申し立てができます。</div>
          </div>
        </div>
      </div>
    </div>`;
  overlay.addEventListener("click", e => { if (e.target === overlay) overlay.remove(); });
  document.body.appendChild(overlay);
};

// ── アクション ────────────────────────────────────────────────

window._maLockedDelete = async (postId) => {
  if (!confirm("この投稿を完全に削除しますか？\n※この操作は取り消せません。復元はできません。")) return;
  document.getElementById("ma-locked-panel")?.remove();
  try {
    if (typeof window.deletePostWithImages === "function") {
      await window.deletePostWithImages(postId);
    } else {
      await deleteDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId));
    }
    showToast("削除しました", "success");
    renderMyArticleList();
  } catch(e) { showToast("削除失敗: " + e.message, "error"); }
};

window._maLockedEdit = (postId) => {
  const ok = confirm(
    "編集して再申請\n\n" +
    "投稿を再審査します。規定に沿っていると判断されると表示されるようになります。\n" +
    "違反していると判断された場合、永久に非公開になり再度申請できなくなります。\n" +
    "申立人からの最終決定を得るには最大30日かかります。\n\n" +
    "同意して編集に進みますか？"
  );
  if (!ok) return;
  document.getElementById("ma-locked-panel")?.remove();
  closeMyArticlePage();
  setTimeout(() => { window.location.href = `edit.html?post=${postId}&reapply=1`; }, 50);
};

window._maLockedAppeal = async (postId) => {
  document.getElementById("ma-locked-panel")?.remove();
  try {
    const snap = await getDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId));
    if (!snap.exists()) { showToast("投稿が見つかりません", "error"); return; }
    _showAppealModal({ id: snap.id, ...snap.data() });
  } catch(e) { showToast("エラー: " + e.message, "error"); }
};

// ── YouTubeスタジオ風 異議申し立て（5ステップ） ────────────────
let _appealPost = null;
let _appealStep = 0;
const _appealData = { reasonKey: "", detail: "" };
const STEPS = ["概要","理由","オプション","詳細","根拠"];

function _showAppealModal(post) {
  _appealPost = post;
  _appealStep = 0;
  _appealData.reasonKey = "";
  _appealData.detail    = "";
  document.getElementById("ma-appeal-modal")?.remove();
  const modal = document.createElement("div");
  modal.id = "ma-appeal-modal";
  modal.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:10000;display:flex;align-items:center;justify-content:center;padding:16px;";
  modal.innerHTML = `<div id="ma-appeal-inner" style="background:#fff;width:100%;max-width:540px;border-radius:16px;overflow:hidden;max-height:90vh;display:flex;flex-direction:column;"></div>`;
  document.body.appendChild(modal);
  _renderAppealStep();
}

function _stepBar() {
  return `<div style="padding:16px 20px 0;">
    <div style="display:flex;align-items:flex-start;">
      ${STEPS.map((s,i) => `
        <div style="flex:1;display:flex;flex-direction:column;align-items:center;position:relative;">
          ${i>0?`<div style="position:absolute;top:11px;left:-50%;right:50%;height:2px;background:${i<=_appealStep?'#111':'#e5e7eb'};"></div>`:''}
          <div style="width:22px;height:22px;border-radius:50%;z-index:1;display:flex;align-items:center;justify-content:center;font-size:.65rem;font-weight:700;
            background:${i<_appealStep?'#111':i===_appealStep?'#111':'#e5e7eb'};
            color:${i<=_appealStep?'#fff':'#9ca3af'};">
            ${i<_appealStep?'✓':i+1}</div>
          <div style="font-size:.6rem;margin-top:3px;color:${i===_appealStep?'#111':'#9ca3af'};font-weight:${i===_appealStep?700:400};text-align:center;">${s}</div>
        </div>`).join("")}
    </div>
  </div>
  <div style="height:1px;background:#f0f0f0;margin:12px 0 0;"></div>`;
}

function _renderAppealStep() {
  const inner = document.getElementById("ma-appeal-inner");
  if (!inner) return;
  const rk = _appealPost?.adminPrivateReason || "copyright";

  const foot = (back, next, label="次へ") => `
    <div style="display:flex;justify-content:flex-end;gap:10px;padding:14px 20px;border-top:1px solid #f0f0f0;flex-shrink:0;">
      <button onclick="${back||"document.getElementById('ma-appeal-modal').remove()"}"
        style="padding:8px 22px;border:1px solid #e5e7eb;border-radius:20px;font-weight:600;font-size:.82rem;background:#fff;cursor:pointer;color:#374151;">
        ${back?"戻る":"キャンセル"}</button>
      <button onclick="${next}"
        style="padding:8px 22px;background:#111;color:#fff;border:none;border-radius:20px;font-weight:600;font-size:.82rem;cursor:pointer;">
        ${label}</button>
    </div>`;

  if (_appealStep === 0) {
    inner.innerHTML = _stepBar() + `
      <div style="padding:14px 20px;overflow-y:auto;flex:1;">
        <div style="font-size:.95rem;font-weight:700;color:#111;margin-bottom:12px;">異議申し立てはどのような場合に行うことができますか？</div>
        <p style="font-size:.82rem;color:#374151;line-height:1.7;margin-bottom:16px;">
          コンテンツに対して必要なすべての権利を保有しているか、他の正当な理由がある場合に異議申し立てを行います。
          申立人は30日以内に再審査請求を承認するか却下することができます。
          異議申し立てが却下されても、アカウントは違反警告を受けません。
        </p>
        <div style="font-size:.82rem;font-weight:700;color:#111;margin-bottom:10px;">今後の流れ</div>
        ${[
          ["1","異議申し立てを送信する","手続きを開始するために必要な情報がすべて揃うよう、フォームに正確に記入してください"],
          ["2","申立人による審査","申立人は30日以内に再審査請求を承認するか、却下することができます。"],
          ["3","最終結果","異議申し立てが申立人によって却下された場合、投稿に対する非公開措置は維持されます。"],
        ].map(([n,t,d]) => `
          <div style="display:flex;gap:12px;margin-bottom:14px;">
            <div style="width:26px;height:26px;border-radius:50%;border:1.5px solid #e5e7eb;display:flex;align-items:center;justify-content:center;font-size:.72rem;font-weight:700;color:#374151;flex-shrink:0;">${n}</div>
            <div><div style="font-size:.82rem;font-weight:700;color:#111;margin-bottom:3px;">${t}</div><div style="font-size:.75rem;color:#6b7280;line-height:1.5;">${d}</div></div>
          </div>`).join("")}
      </div>
      ${foot(null,"window._appealNext()")}`;
    return;
  }

  const OPTS = {
    copyright: [
      {k:"original",   l:"オリジナルコンテンツ",          d:"コンテンツは私のオリジナルであり、すべての権利を所有しています"},
      {k:"license",    l:"ライセンス",                    d:"申し立てがあったコンテンツを使用する許可を得ている、またはライセンスを持っています"},
      {k:"fairuse",    l:"著作権保護の例外（フェアユース）",d:"コンテンツは大幅に変更されており、フェアユースまたは同様の例外措置による保護対象となります"},
      {k:"publicdom",  l:"パブリックドメイン",             d:"コンテンツはパブリックドメインであり、著作権で保護されているものではありません"},
    ],
    spam: [
      {k:"not_promo",  l:"宣伝・勧誘目的ではない",  d:"体験談・勉強法共有・学習情報の共有が目的です"},
      {k:"study_use",  l:"学習上必要な記載である",  d:"固有名詞は学習内容の説明に必要な記載です"},
      {k:"false",      l:"誤検知・誤通報",           d:"自動検出または通報の誤りです"},
    ],
    harmful: [
      {k:"criticism",  l:"批判・議論であり攻撃ではない",  d:"学習内容に関する意見・批評であり個人攻撃ではありません"},
      {k:"not_pers",   l:"特定個人への誹謗中傷ではない",  d:"侮辱・嘲笑を目的とした表現は含まれていません"},
      {k:"false",      l:"誤検知・誤通報",               d:"自動検出または通報の誤りです"},
    ],
  };
  const options = OPTS[rk] || OPTS.copyright;

  if (_appealStep === 1) {
    inner.innerHTML = _stepBar() + `
      <div style="padding:14px 20px;overflow-y:auto;flex:1;">
        <div style="font-size:.95rem;font-weight:700;color:#111;margin-bottom:4px;">理由</div>
        <div style="font-size:.78rem;color:#6b7280;margin-bottom:14px;">この申し立てに異議を申し立てる主な理由を選択してください</div>
        ${options.map(o => `
          <label style="display:flex;align-items:flex-start;gap:12px;padding:12px 14px;border:1px solid #e5e7eb;border-radius:10px;margin-bottom:8px;cursor:pointer;">
            <input type="radio" name="ma-appeal-reason" value="${o.k}" ${_appealData.reasonKey===o.k?"checked":""} style="margin-top:3px;accent-color:#111;flex-shrink:0;">
            <div>
              <div style="font-size:.85rem;font-weight:700;color:#111;margin-bottom:2px;">${o.l}</div>
              <div style="font-size:.73rem;color:#9ca3af;line-height:1.4;">${o.d}</div>
            </div>
          </label>`).join("")}
      </div>
      ${foot("window._appealBack()","window._appealNext()")}`;
    return;
  }

  const OPTS2 = {
    copyright:["自分で作成した素材のみを使用した","権利者から書面による許可を得ている","引用は必要最小限で出典を明記している","学習・教育目的での引用である","数式・一般的事実のみで著作物ではない"],
    spam:["学習コンテンツとして適切な内容である","固有名詞は説明上必要な記載である","繰り返しの投稿ではない"],
    harmful:["差別用語・侮辱表現は含まれていない","粘着・晒し目的ではない","内容は学習に関連している"],
  };
  const opts2 = OPTS2[rk] || OPTS2.copyright;

  if (_appealStep === 2) {
    inner.innerHTML = _stepBar() + `
      <div style="padding:14px 20px;overflow-y:auto;flex:1;">
        <div style="font-size:.95rem;font-weight:700;color:#111;margin-bottom:4px;">オプション</div>
        <div style="font-size:.78rem;color:#6b7280;margin-bottom:14px;">あてはまる項目をすべて選択してください（任意）</div>
        ${opts2.map((s,i) => `
          <label style="display:flex;align-items:center;gap:10px;padding:10px 12px;border:1px solid #e5e7eb;border-radius:8px;margin-bottom:6px;cursor:pointer;">
            <input type="checkbox" name="ma-appeal-opt" value="${i}" style="accent-color:#111;">
            <span style="font-size:.83rem;color:#374151;">${s}</span>
          </label>`).join("")}
      </div>
      ${foot("window._appealBack()","window._appealNext()")}`;
    return;
  }

  if (_appealStep === 3) {
    inner.innerHTML = _stepBar() + `
      <div style="padding:14px 20px;overflow-y:auto;flex:1;">
        <div style="font-size:.95rem;font-weight:700;color:#111;margin-bottom:4px;">詳細</div>
        <div style="font-size:.78rem;color:#6b7280;margin-bottom:10px;line-height:1.6;">
          申し立てが行われたコンテンツの使用が正当な理由に該当する理由（必須）<br>
          <span style="font-size:.7rem;color:#9ca3af;">記入された内容は確認のため申立人と共有されます。</span>
        </div>
        <textarea id="ma-appeal-detail" placeholder="あなたの投稿が正当な理由によって保護されている理由について、できるだけ詳しく記入してください。"
          style="width:100%;border:1px solid #e5e7eb;border-radius:10px;padding:12px;font-size:.82rem;resize:none;outline:none;height:130px;box-sizing:border-box;line-height:1.6;">${_appealData.detail}</textarea>
      </div>
      ${foot("window._appealBack()","window._appealNext()")}`;
    return;
  }

  if (_appealStep === 4) {
    inner.innerHTML = _stepBar() + `
      <div style="padding:14px 20px;overflow-y:auto;flex:1;">
        <div style="font-size:.95rem;font-weight:700;color:#111;margin-bottom:4px;">根拠</div>
        <div style="font-size:.78rem;color:#6b7280;margin-bottom:14px;line-height:1.6;">下記の項目を読み、チェックボックスをオンにして同意してください。</div>
        ${[
          "私の投稿は申し立てに記載されている規定に違反していません",
          "申立人が私の投稿および異議申し立て理由を確認できることを理解しています",
          "不正に異議を申し立てた場合、アカウントが制限される可能性があることを理解しています",
        ].map((t,i) => `
          <label style="display:flex;align-items:flex-start;gap:10px;padding:12px;border:1px solid #e5e7eb;border-radius:8px;margin-bottom:8px;cursor:pointer;line-height:1.5;">
            <input type="checkbox" id="ma-agree-${i}" style="margin-top:3px;accent-color:#111;flex-shrink:0;">
            <span style="font-size:.82rem;color:#374151;">${t}</span>
          </label>`).join("")}
        <div style="font-size:.72rem;color:#6b7280;background:#f9fafb;padding:10px;border-radius:8px;margin-top:4px;line-height:1.5;">
          虚偽の申告を行った場合、アカウント制限の対象になる場合があります。
        </div>
      </div>
      ${foot("window._appealBack()","window._appealSubmitFinal()","送信")}`;
    return;
  }
}

window._appealNext = () => {
  if (_appealStep === 1) {
    const sel = document.querySelector('input[name="ma-appeal-reason"]:checked');
    if (!sel) { showToast("理由を選択してください","error"); return; }
    _appealData.reasonKey = sel.value;
  }
  if (_appealStep === 3) {
    const txt = document.getElementById("ma-appeal-detail")?.value?.trim();
    if (!txt) { showToast("詳細を入力してください","error"); return; }
    _appealData.detail = txt;
  }
  _appealStep++;
  _renderAppealStep();
};
window._appealBack = () => {
  if (_appealStep === 3) _appealData.detail = document.getElementById("ma-appeal-detail")?.value?.trim()||"";
  _appealStep--;
  _renderAppealStep();
};
window._appealSubmitFinal = async () => {
  const APPEAL_GAS_URL = "https://script.google.com/macros/s/AKfycbz70rN6yKSKXP9K00VfL0yodNheT71lzVR8MPynKJwu0ctVVrTLxWLa4y0XmY-nbSP8SA/exec";
  const ok = [0,1,2].every(i => document.getElementById(`ma-agree-${i}`)?.checked);
  if (!ok) { showToast("すべての項目に同意してください","error"); return; }
  const { currentUser } = getState();
  try {
    await setDoc(doc(db,"artifacts",APP_ROOM_ID,"public","data","appeals",_appealPost.id), {
      postId: _appealPost.id, authorId: currentUser?.uid,
      reasonKey: _appealData.reasonKey, detail: _appealData.detail,
      status: "pending", createdAt: serverTimestamp(),
      deadline: new Date(Date.now()+30*24*60*60*1000),
    });
    // GASにも通知を送信
    try {
      await fetch(APPEAL_GAS_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: "submitAppeal",
          uid: currentUser.uid,
          displayName: currentUser.displayName ?? "不明",
          userEmail: currentUser.email ?? "",
          type: "post",
          postUrl: `${location.origin}/post/${encodeURIComponent(_appealPost.id)}`,
          detail: _appealData.detail
        })
      });
    } catch(_) {}
    document.getElementById("ma-appeal-modal")?.remove();
    showToast("異議申し立てを送信しました。30日以内に審査されます。","success");
  } catch(e) { showToast("エラー: "+e.message,"error"); }
};

// ── 通常投稿メニュー ─────────────────────────────────────────
window._maOpenPost = (postId) => {
  document.getElementById("myarticle-page")?.classList.add("hidden");
  document.getElementById("myarticle-page")?.classList.remove("flex");
  window.history.replaceState({}, "", "/");
  window.openDetail?.(postId);
};
window._toggleArticleMenu = (e, menuId) => {
  e.stopPropagation();
  document.querySelectorAll(".article-menu-dropdown").forEach(d => { if(d.id!==menuId) d.classList.add("hidden"); });
  document.getElementById(menuId)?.classList.toggle("hidden");
};
document.addEventListener("click", () => {
  document.querySelectorAll(".article-menu-dropdown").forEach(d => d.classList.add("hidden"));
});

window._togglePrivate = async (postId, current) => {
  const { isAdmin, allPostsCache } = getState();
  const post = _cachedPosts.find(p => p.id === postId) || allPostsCache?.find(p => p.id === postId);
  if (!isAdmin && post?.adminLockedPrivate) { showToast("管理者の制限により変更できません","error"); return; }
  const newVal = !current;
  try {
    const data = { isPrivate: newVal };
    if (newVal) data.allowComment = false;
    await updateDoc(doc(db,"artifacts",APP_ROOM_ID,"public","data","problems",postId), data);
    if (post) { post.isPrivate = newVal; if (newVal) post.allowComment = false; }
    showToast(newVal?"非公開にしました":"公開しました","success");
    renderMyArticleList();
  } catch(e) { showToast("変更失敗: "+e.message,"error"); }
};
window._toggleCommentAllow = async (postId, current) => {
  const post = _cachedPosts.find(p => p.id === postId);
  const newVal = !current;
  if (post?.isPrivate && newVal) { showToast("非公開の記事ではコメントをオンにできません","error"); return; }
  try {
    await updateDoc(doc(db,"artifacts",APP_ROOM_ID,"public","data","problems",postId), { allowComment: newVal });
    if (post) post.allowComment = newVal;
    showToast(newVal?"コメントをオンにしました":"コメントをオフにしました","success");
    renderMyArticleList();
  } catch(e) { showToast("変更失敗: "+e.message,"error"); }
};
window._editMyPost = (postId) => {
  closeMyArticlePage();
  setTimeout(() => { window.location.href = `edit.html?post=${postId}`; }, 50);
};
window._deleteMyPost = async (postId) => {
  if (!confirm("この投稿を削除しますか？\n※添付画像・アイコン画像も削除されます。")) return;
  try {
    const cmSnap = await getDocs(collection(db,"artifacts",APP_ROOM_ID,"public","data",`comments_${postId}`));
    if (!cmSnap.empty) await Promise.all(cmSnap.docs.map(d => deleteDoc(d.ref)));
    if (typeof window.deletePostWithImages === "function") {
      await window.deletePostWithImages(postId);
    } else {
      await deleteDoc(doc(db,"artifacts",APP_ROOM_ID,"public","data","problems",postId));
    }
    showToast("削除しました","success");
    renderMyArticleList();
  } catch(e) { showToast("削除失敗: "+e.message,"error"); }
};

async function _renderMyCommentList() {
  const { currentUser, allPostsCache } = getState();
  const c = document.getElementById("mycomment-list");
  if (!c || !currentUser) return;
  c.innerHTML = `<div style="text-align:center;padding:32px 0;color:#9ca3af;font-size:13px;">読み込み中…</div>`;
  try {
    const comments = [];
    for (const post of (allPostsCache ?? [])) {
      const snap = await getDocs(query(
        collection(db,"artifacts",APP_ROOM_ID,"public","data",`comments_${post.id}`),
        where("authorId","==",currentUser.uid)
      ));
      snap.docs.forEach(d => comments.push({ id:d.id, postId:post.id, postTitle:post.text, ...d.data() }));
    }
    comments.sort((a,b) => (b.timestamp?.seconds||0)-(a.timestamp?.seconds||0));
    if (!comments.length) {
      c.innerHTML = `<div style="text-align:center;padding:40px 0;color:#9ca3af;font-size:13px;">コメントがありません</div>`;
      return;
    }

    // ヘッダー
    c.innerHTML = `
      <div class="ma-table-wrap">
        <div class="ma-table">
          <div class="ma-header" style="display:grid;grid-template-columns:1fr minmax(120px,180px) 64px;padding:6px 12px;border-bottom:1px solid #e5e7eb;font-size:11px;font-weight:600;color:#9ca3af;background:#fafafa;">
            <div>コメント</div>
            <div>投稿</div>
            <div style="text-align:right;">日付</div>
          </div>
          ${comments.map(cm => {
            const date = cm.timestamp?.toDate
              ? cm.timestamp.toDate().toLocaleDateString("ja-JP", { month:"numeric", day:"numeric" })
              : "";
            const commentPreview = (cm.text||"").slice(0,30) + ((cm.text||"").length>30?"…":"");
            const postPreview    = (cm.postTitle||"").slice(0,20) + ((cm.postTitle||"").length>20?"…":"");
            return `
              <div onclick="window._maOpenComment('${cm.postId}','${cm.id}')"
                style="display:grid;grid-template-columns:1fr minmax(120px,180px) 64px;padding:10px 12px;border-bottom:1px solid #f3f4f6;cursor:pointer;align-items:center;transition:background .1s;"
                onmouseover="this.style.background='#fafafa'" onmouseout="this.style.background=''">
                <div style="min-width:0;padding-right:8px;">
                  <div style="font-size:13px;font-weight:500;color:#111;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                    ${escHtml(commentPreview)}
                  </div>
                </div>
                <div style="font-size:11px;color:#f97316;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding-right:8px;">
                  ${escHtml(postPreview)}
                </div>
                <div style="text-align:right;font-size:11px;color:#6b7280;white-space:nowrap;">${date}</div>
              </div>`;
          }).join("")}
        </div>
      </div>`;
  } catch(_) {
    c.innerHTML = `<div style="text-align:center;padding:32px 0;color:#9ca3af;font-size:12px;">読み込みに失敗しました</div>`;
  }
}
window._maOpenComment = (postId, commentId) => {
  document.getElementById("myarticle-page")?.classList.add("hidden");
  document.getElementById("myarticle-page")?.classList.remove("flex");
  window.history.replaceState({}, "", "/");
  window.openDetail?.(postId);
  let tries = 0;
  const iv = setInterval(() => {
    const el = document.getElementById(`comment-${commentId}`);
    if (el) { clearInterval(iv); window.scrollToComment?.(commentId); }
    else if (++tries > 30) clearInterval(iv);
  }, 100);
};
window._deleteMyComment = async (postId, commentId) => {
  if (!confirm("このコメントを削除しますか？")) return;
  try {
    await deleteDoc(doc(db,"artifacts",APP_ROOM_ID,"public","data",`comments_${postId}`,commentId));
    await updateDoc(doc(db,"artifacts",APP_ROOM_ID,"public","data","problems",postId), { commentCount: increment(-1) }).catch(()=>{});
    showToast("コメントを削除しました","success");
    _renderMyCommentList();
  } catch(e) { showToast("削除失敗: "+e.message,"error"); }
};

window.openMyArticlePage  = openMyArticlePage;
window.closeMyArticlePage = closeMyArticlePage;
