// ============================================================
// playlist-nav.js — プレイリスト経由ナビゲーション
// ============================================================
// URL形式: /post/{postId}?listUid={uid}&listId={lid}
// ============================================================
import {
  collection, getDocs, query, orderBy, getDoc, doc,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { db }          from "./firebase.js";
import { APP_ROOM_ID } from "./config.js";

// ── 状態 ──────────────────────────────────────────────────
let _listUid   = null;
let _listId    = null;
let _listName  = "";
let _items     = [];   // [{postId, postTitle, addedAt}] — addedAt順
let _curIndex  = -1;

// ── URL からプレイリストコンテキストを読む ──────────────
export function getPlaylistContext() {
  const p = new URLSearchParams(location.search);
  return {
    listUid: p.get("listUid") ?? null,
    listId:  p.get("listId")  ?? null,
  };
}

// ── プレイリストをロード ──────────────────────────────────
export async function loadPlaylist(listUid, listId) {
  if (!listUid || !listId) return false;
  _listUid = listUid;
  _listId  = listId;

  try {
    // リストメタデータ
    const metaSnap = await getDoc(
      doc(db, "artifacts", APP_ROOM_ID, "public", "data", "mylists", listUid, "lists", listId)
    );
    _listName = metaSnap.exists() ? (metaSnap.data().name ?? "プレイリスト") : "プレイリスト";

    // アイテム一覧（addedAt昇順）
    const col  = collection(db, "artifacts", APP_ROOM_ID, "public", "data", "mylists", listUid, "lists", listId, "items");
    const snap = await getDocs(query(col, orderBy("addedAt", "asc")));
    _items = snap.docs.map(d => ({ postId: d.id, ...d.data() }));
    return true;
  } catch(e) {
    console.warn("[playlist-nav] load failed:", e);
    return false;
  }
}

// ── 現在の投稿インデックスをセット ───────────────────────
export function setCurrentPost(postId) {
  _curIndex = _items.findIndex(it => it.postId === postId);
}

// ── ヘルパー ────────────────────────────────────────────
export function isInPlaylist()   { return _items.length > 0 && _curIndex >= 0; }
export function getListName()    { return _listName; }
export function getItems()       { return _items; }
export function getCurrentIndex(){ return _curIndex; }

function _navUrl(postId) {
  return `/post/${encodeURIComponent(postId)}?listUid=${encodeURIComponent(_listUid)}&listId=${encodeURIComponent(_listId)}`;
}

// ── ナビUI の挿入 ─────────────────────────────────────────
// container: ナビを差し込む親要素（detail-author-card-wrap の先頭）
export function renderPlaylistNav(container, onNavigate) {
  if (!container || !isInPlaylist()) return;

  // 既存を除去
  document.getElementById("so-playlist-nav")?.remove();

  const prev = _curIndex > 0                  ? _items[_curIndex - 1] : null;
  const next = _curIndex < _items.length - 1  ? _items[_curIndex + 1] : null;

  const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  const nav = document.createElement("div");
  nav.id = "so-playlist-nav";
  nav.className = "so-playlist-nav";

  nav.innerHTML = `
    <!-- ヘッダー -->
    <div class="so-playlist-nav-header">
      <div class="so-playlist-nav-title">
        <i class="fa-solid fa-list" style="color:#f97316;flex-shrink:0;"></i>
        <span>${esc(_listName)}</span>
      </div>
      <span class="so-playlist-nav-prog">${_curIndex + 1} / ${_items.length}</span>
      <button class="so-playlist-toggle-btn" onclick="window._togglePlaylistDrawer()" title="一覧を表示">
        <i class="fa-solid fa-chevron-down" id="so-playlist-toggle-icon" style="font-size:.75rem;color:#9ca3af;"></i>
        <span style="font-size:.7rem;color:#9ca3af;font-weight:700;">一覧</span>
      </button>
    </div>

    <!-- 次の記事プレビュー（あれば）-->
    ${next ? `
    <div class="so-playlist-next-preview" onclick="window._playlistGoTo('${esc(next.postId)}')">
      <div style="font-size:.68rem;color:#9ca3af;font-weight:700;margin-bottom:3px;">
        <i class="fa-solid fa-forward" style="margin-right:3px;"></i>次の記事
      </div>
      <div style="font-size:.84rem;font-weight:700;color:#374151;
                  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
        ${esc(next.postTitle || "（タイトルなし）")}
      </div>
    </div>` : ""}

    <!-- 一覧ドロワー -->
    <div class="so-playlist-drawer" id="so-playlist-drawer">
      <div class="so-playlist-drawer-inner" id="so-playlist-drawer-inner">
        ${_items.map((item, idx) => `
          <div class="so-playlist-item${idx === _curIndex ? " active" : ""}"
               onclick="window._playlistGoTo('${esc(item.postId)}')">
            <span class="so-playlist-item-num">${idx + 1}</span>
            <span class="so-playlist-item-title">${esc(item.postTitle || "（タイトルなし）")}</span>
            ${idx === _curIndex ? '<span class="so-playlist-item-playing">閲覧中</span>' : ""}
          </div>`).join("")}
      </div>
    </div>

    <!-- 前後ボタン -->
    <div class="so-playlist-nav-btns">
      <button class="so-playlist-nav-btn prev"
        ${prev ? `onclick="window._playlistGoTo('${esc(prev.postId)}')"` : "disabled"}>
        <i class="fa-solid fa-chevron-left" style="flex-shrink:0;"></i>
        <span>前の記事に戻る</span>
      </button>
      <button class="so-playlist-nav-btn next"
        ${next ? `onclick="window._playlistGoTo('${esc(next.postId)}')"` : "disabled"}>
        <span>次の記事を読む</span>
        <i class="fa-solid fa-chevron-right" style="flex-shrink:0;"></i>
      </button>
    </div>`;

  // 先頭に挿入（共有ボタンの上）
  container.insertBefore(nav, container.firstChild);

  // ドロワー開閉
  window._togglePlaylistDrawer = () => {
    const drawer = document.getElementById("so-playlist-drawer");
    const icon   = document.getElementById("so-playlist-toggle-icon");
    if (!drawer) return;
    const isOpen = drawer.classList.toggle("open");
    if (icon) icon.className = isOpen ? "fa-solid fa-chevron-up" : "fa-solid fa-chevron-down";
    if (isOpen) {
      setTimeout(() => {
        document.querySelector("#so-playlist-drawer .so-playlist-item.active")
          ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }, 300);
    }
  };

  // 任意の投稿に移動
  window._playlistGoTo = (postId) => {
    if (postId === _items[_curIndex]?.postId) return;
    const url = _navUrl(postId);
    window.history.pushState({}, "", url);
    if (typeof onNavigate === "function") onNavigate(postId);
  };
}

// ── CSS 注入 ─────────────────────────────────────────────
(function injectPlaylistStyles() {
  if (document.getElementById("so-playlist-nav-styles")) return;
  const s = document.createElement("style");
  s.id = "so-playlist-nav-styles";
  s.textContent = `
    /* ── プレイリストナビゲーション ── */
    .so-playlist-nav{
      background:#fff;border-top:2px solid #f97316;
      padding:14px 16px 16px;margin-top:16px;margin-bottom:0;
    }
    .so-playlist-nav-header{
      display:flex;align-items:center;gap:8px;margin-bottom:12px;
    }
    .so-playlist-nav-title{
      font-size:.8rem;font-weight:700;color:#374151;
      display:flex;align-items:center;gap:5px;flex:1;min-width:0;
      overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
    }
    .so-playlist-nav-prog{
      font-size:.72rem;color:#9ca3af;font-weight:700;flex-shrink:0;
    }
    .so-playlist-toggle-btn{
      background:none;border:none;cursor:pointer;padding:4px 8px;
      border-radius:8px;flex-shrink:0;display:flex;align-items:center;gap:3px;
    }
    .so-playlist-toggle-btn:hover{background:#f3f4f6;}

    /* 次の記事プレビュー */
    .so-playlist-next-preview{
      background:#f9fafb;border:1.5px solid #e5e7eb;border-radius:10px;
      padding:10px 14px;margin-bottom:12px;cursor:pointer;
      transition:border-color .15s,background .15s;
    }
    .so-playlist-next-preview:hover{border-color:#f97316;background:#fff7ed;}

    /* ドロワー */
    .so-playlist-drawer{
      overflow:hidden;max-height:0;
      transition:max-height .28s ease-out;
      border:1px solid #f0f2f4;border-radius:10px;
      margin-bottom:12px;
    }
    .so-playlist-drawer.open{max-height:280px;}
    .so-playlist-drawer-inner{overflow-y:auto;max-height:280px;}
    .so-playlist-item{
      display:flex;align-items:center;gap:10px;
      padding:10px 14px;cursor:pointer;
      transition:background .12s;
      border-bottom:1px solid #f3f4f6;
    }
    .so-playlist-item:last-child{border-bottom:none;}
    .so-playlist-item:hover{background:#fff7ed;}
    .so-playlist-item.active{
      background:#fff7ed;
      border-left:3px solid #f97316;
      padding-left:11px;
    }
    .so-playlist-item-num{
      font-size:.7rem;font-weight:700;color:#9ca3af;
      min-width:20px;text-align:right;flex-shrink:0;
    }
    .so-playlist-item.active .so-playlist-item-num{color:#f97316;}
    .so-playlist-item-title{
      font-size:.84rem;font-weight:600;color:#111;
      line-height:1.4;flex:1;min-width:0;
      overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
    }
    .so-playlist-item.active .so-playlist-item-title{
      color:#f97316;font-weight:700;
    }
    .so-playlist-item-playing{
      font-size:.6rem;color:#f97316;font-weight:700;
      background:#fff7ed;border:1px solid #fed7aa;
      padding:1px 6px;border-radius:8px;flex-shrink:0;
    }

    /* 前後ボタン */
    .so-playlist-nav-btns{display:flex;gap:8px;}
    .so-playlist-nav-btn{
      flex:1;display:flex;align-items:center;justify-content:center;gap:5px;
      padding:10px 10px;border-radius:12px;
      border:1.5px solid #e5e7eb;background:#fff;
      font-size:.82rem;font-weight:700;color:#374151;
      cursor:pointer;font-family:inherit;
      transition:all .15s;min-width:0;
    }
    .so-playlist-nav-btn:hover{border-color:#f97316;color:#f97316;background:#fff7ed;}
    .so-playlist-nav-btn:disabled{opacity:.35;cursor:not-allowed;pointer-events:none;}
    .so-playlist-nav-btn.next{
      background:#f97316;color:#fff;border-color:#f97316;
    }
    .so-playlist-nav-btn.next:hover:not(:disabled){background:#ea6c0a;}
  `;
  document.head.appendChild(s);
})();
