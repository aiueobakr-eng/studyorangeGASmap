// ============================================================
// sub_follows.js — サブフォロー一覧（全画面）
// ============================================================
import {
  collection, getDocs, doc, getDoc,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { db }           from "./firebase.js";
import { APP_ROOM_ID }  from "./config.js";
import { getState }     from "./store.js";

(function injectStyles() {
  if (document.getElementById("so-subfol-styles")) return;
  const s = document.createElement("style");
  s.id = "so-subfol-styles";
  s.textContent = `
    #so-subfol-view {
      position: fixed; inset: 0; z-index: 8000;
      background: #fff; display: none; flex-direction: column;
    }
    #so-subfol-view.open { display: flex; }
    body.dark-mode #so-subfol-view { background: #171D27; }
    body.dark-mode .subfol-header  { background: #1e2535 !important; border-color: #2a3142 !important; }
    body.dark-mode .subfol-header * { color: #e8eaf0 !important; }
    body.dark-mode .subfol-item    { border-bottom-color: #2a3142 !important; }
    body.dark-mode .subfol-item:hover { background: #1e2535 !important; }
    body.dark-mode .subfol-name    { color: #e8eaf0 !important; }
    body.dark-mode .subfol-bio     { color: #8892a4 !important; }
    body.dark-mode .subfol-empty   { color: #8892a4 !important; }
    .subfol-header {
      display: flex; align-items: center; gap: 12px;
      padding: 12px 16px; border-bottom: 1px solid #f0f0f0;
      background: #fff; position: sticky; top: 0; z-index: 1;
    }
    .subfol-back {
      background: none; border: none; font-size: 1.1rem;
      color: #0f0f0f; cursor: pointer; padding: 6px;
      border-radius: 50%; transition: background .12s;
      -webkit-tap-highlight-color: transparent;
    }
    .subfol-back:hover { background: #f3f4f6; }
    .subfol-title {
      font-size: 1rem; font-weight: 800; color: #111;
      display: flex; align-items: center; gap: 8px;
    }
    #subfol-list-wrap { flex: 1; overflow-y: auto; }
    .subfol-item {
      display: flex; align-items: center; gap: 14px;
      padding: 14px 16px; cursor: pointer;
      border-bottom: 1px solid #f3f4f6;
      transition: background .12s;
    }
    .subfol-item:hover { background: #fff7ed; }
    .subfol-av {
      width: 46px; height: 46px; border-radius: 50%;
      flex-shrink: 0; display: flex; align-items: center;
      justify-content: center; color: #fff;
      font-size: 1.1rem; font-weight: 700;
      overflow: hidden; user-select: none;
    }
    .subfol-av img {
      width: 100%; height: 100%;
      object-fit: cover; border-radius: 50%;
    }
    .subfol-info { flex: 1; min-width: 0; }
    .subfol-name {
      font-size: .95rem; font-weight: 700; color: #111;
      margin-bottom: 3px;
    }
    .subfol-bio {
      font-size: .76rem; color: #9ca3af;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .subfol-arrow { color: #d1d5db; font-size: .75rem; flex-shrink: 0; }
    .subfol-empty {
      text-align: center; padding: 56px 24px;
      color: #9ca3af; font-size: .9rem; line-height: 2;
    }
    .subfol-loading {
      text-align: center; padding: 56px 16px;
      color: #9ca3af; font-size: .9rem;
    }
  `;
  document.head.appendChild(s);
})();

function _avColor(name) {
  const c = ["#7c3aed","#1d4ed8","#0369a1","#0f766e","#15803d","#b45309","#b91c1c","#c2410c"];
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) & 0xffffffff;
  return c[Math.abs(h) % c.length];
}

function _esc(s) {
  return String(s ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
}

function _ensureView() {
  if (document.getElementById("so-subfol-view")) return;
  const view = document.createElement("div");
  view.id = "so-subfol-view";
  view.innerHTML = `
    <div class="subfol-header">
      <button class="subfol-back" onclick="window._closeSubFollowList()">
        <i class="fa-solid fa-arrow-left"></i>
      </button>
      <div class="subfol-title">
        <i class="fa-solid fa-rss" style="color:#f97316;font-size:.9rem;"></i>
        サブフォロー一覧
      </div>
    </div>
    <div id="subfol-list-wrap">
      <div class="subfol-loading"><i class="fa-solid fa-spinner fa-spin"></i> 読み込み中…</div>
    </div>`;
  document.body.appendChild(view);
}

window._openSubFollowList = async () => {
  _ensureView();
  const view = document.getElementById("so-subfol-view");
  const wrap = document.getElementById("subfol-list-wrap");
  view.classList.add("open");
  document.body.style.overflow = "hidden";

  const { currentUser } = getState();
  if (!currentUser) {
    wrap.innerHTML = `<div class="subfol-empty">ログインが必要です</div>`;
    return;
  }

  wrap.innerHTML = `<div class="subfol-loading"><i class="fa-solid fa-spinner fa-spin"></i> 読み込み中…</div>`;

  try {
    const snap = await getDocs(
      collection(db, "artifacts", APP_ROOM_ID, "public", "data", "sub_follows", currentUser.uid, "following")
    );

    if (snap.empty) {
      wrap.innerHTML = `<div class="subfol-empty">
        <i class="fa-solid fa-rss" style="font-size:2.2rem;color:#e5e7eb;margin-bottom:14px;display:block;"></i>
        サブフォローしているユーザーはいません
      </div>`;
      return;
    }

    // 全ユーザーデータを並行取得
    const users = await Promise.all(snap.docs.map(async d => {
      const uid = d.id;
      try {
        const uSnap = await getDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", "users", uid));
        const ud = uSnap.exists() ? uSnap.data() : {};
        return {
          uid,
          name:         ud.displayName || ud.name || "不明なユーザー",
          bio:          ud.bio || "",
          iconImageUrl: ud.iconImageUrl || "",
          barColor:     ud.barColor || ud.mainColor || "",
        };
      } catch(e) {
        return { uid, name: "不明なユーザー", bio: "", iconImageUrl: "", barColor: "" };
      }
    }));

    wrap.innerHTML = users.map(u => {
      const col = u.barColor.startsWith("#") ? u.barColor : _avColor(u.name);
      const avInner = u.iconImageUrl
        ? `<img src="${_esc(u.iconImageUrl)}" alt="">`
        : `<span>${(u.name[0] || "?").toUpperCase()}</span>`;
      return `
        <div class="subfol-item" onclick="window._closeSubFollowList();window.location.href='mypage.html?uid=${_esc(u.uid)}'">
          <div class="subfol-av" style="background:${col};">${avInner}</div>
          <div class="subfol-info">
            <div class="subfol-name">${_esc(u.name)}</div>
            ${u.bio ? `<div class="subfol-bio">${_esc(u.bio.slice(0, 50))}</div>` : ""}
          </div>
          <i class="fa-solid fa-chevron-right subfol-arrow"></i>
        </div>`;
    }).join("");

  } catch(e) {
    wrap.innerHTML = `<div class="subfol-empty">読み込みに失敗しました<br><small style="font-size:.75rem;">${_esc(e.message)}</small></div>`;
  }
};

window._closeSubFollowList = () => {
  document.getElementById("so-subfol-view")?.classList.remove("open");
  document.body.style.overflow = "";
};

window.addEventListener("popstate", () => {
  const v = document.getElementById("so-subfol-view");
  if (v?.classList.contains("open")) window._closeSubFollowList();
});