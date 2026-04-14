// ================================================================
// StudyOrange Plus — MyList  (js/mylist.js)  v2
//
// 【前バージョンのバグ】
//   独自の Firebase アプリインスタンス（'mylist'）を作っていたため
//   auth 状態が main.js と分離 → _user が常に null
//   → ボタンを押しても「ログインが必要です」で弾かれていた
//
// 【修正】
//   - getApp() で main.js と同じデフォルトアプリを使う
//   - ユーザー情報は getState().currentUser から取得
//   - 別途 onAuthStateChanged は不要
// ================================================================

import { getApp }        from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getFirestore, doc, setDoc, deleteDoc, getDoc, getDocs,
         collection, query, orderBy, serverTimestamp }
  from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

// ★ main.js と同じデフォルト Firebase アプリを使う
const db = getFirestore(getApp());
const APP_ROOM_ID = "study-orange-default";

// ── store.js からユーザー情報を取得 ──────────────────────────────
// （import は動的にする：mylist.js が store.js より先に読まれる場合があるため）
async function getCurrentUser() {
  try {
    const { getState } = await import("./store.js");
    return getState().currentUser ?? null;
  } catch(e) {
    console.warn("[mylist] store import failed:", e);
    return null;
  }
}

// ── Firestore パス ───────────────────────────────────────────────
const _col = uid =>
  collection(db, "artifacts", APP_ROOM_ID, "public", "data", "mylists", uid, "items");
const _ref = (uid, pid) =>
  doc(db, "artifacts", APP_ROOM_ID, "public", "data", "mylists", uid, "items", pid);

// ── キャッシュ（マイリスト済みpostIdのSet） ───────────────────────
let _cache    = new Set();
let _cacheUid = null;   // キャッシュが誰のものか

async function ensureCache(uid) {
  if (_cacheUid === uid) return;   // 同じユーザーなら再取得しない
  try {
    const snap = await getDocs(_col(uid));
    _cache    = new Set(snap.docs.map(d => d.id));
    _cacheUid = uid;
  } catch(e) { console.warn("[mylist] cache load:", e); }
}

// ── ボタン見た目の更新 ───────────────────────────────────────────
function _stylBtn(btn, inList) {
  if (!btn) return;
  btn.innerHTML = inList
    ? '<i class="fa-solid fa-bookmark" style="color:#f97316;"></i> マイリスト済み'
    : '<i class="fa-regular fa-bookmark"></i> マイリストに追加';
  btn.style.color = inList ? "#f97316" : "#333";
}

// ── トースト通知 ─────────────────────────────────────────────────
function _toast(msg) {
  let el = document.getElementById("ml-toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "ml-toast";
    Object.assign(el.style, {
      position: "fixed", bottom: "80px", left: "50%",
      transform: "translateX(-50%)", background: "#111", color: "#fff",
      padding: "10px 20px", borderRadius: "20px", fontSize: ".8rem",
      fontWeight: "700", zIndex: "9999", opacity: "0",
      transition: "opacity .3s", pointerEvents: "none", whiteSpace: "nowrap"
    });
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.style.opacity = "1";
  clearTimeout(el._t);
  el._t = setTimeout(() => el.style.opacity = "0", 2500);
}

// ── 公開API ──────────────────────────────────────────────────────

/**
 * マイリストに追加 / 削除をトグル
 * index.html の detail-menu-dropdown ボタンから呼ばれる
 */
window.toggleMyList = async function(postId) {
  const user = await getCurrentUser();

  if (!user) {
    // ★ ここが前バージョンで常に引っかかっていた箇所
    window.showLoginRequired?.("マイリストを使うにはログインが必要です");
    // showLoginRequired がなければフォールバック
    document.getElementById("login-required-modal")?.classList.remove("hidden");
    return;
  }
  if (!postId) { console.warn("[mylist] postId is empty"); return; }

  await ensureCache(user.uid);

  const inList = _cache.has(postId);
  const ref    = _ref(user.uid, postId);

  try {
    if (inList) {
      await deleteDoc(ref);
      _cache.delete(postId);
      _toast("マイリストから削除しました");
    } else {
      // タイトルをDOMから取得（保存しておくと一覧表示が楽）
      const titleEl = document.querySelector(
        "#detail-content h1, #detail-content .so-card-title, #detail-content strong"
      );
      const postTitle = titleEl?.textContent?.trim() || "";
      await setDoc(ref, { postId, postTitle, addedAt: serverTimestamp() });
      _cache.add(postId);
      _toast("✓ マイリストに追加しました");
    }

    // メニュー内ボタンの見た目を更新
    const btn = document.getElementById("mylist-menu-btn");
    if (btn) _stylBtn(btn, _cache.has(postId));

    // ドロップダウンを閉じる
    document.getElementById("detail-menu-dropdown")?.classList.add("hidden");

  } catch(e) {
    console.error("[mylist] toggle error:", e);
    _toast("エラーが発生しました: " + e.message);
  }
};

/**
 * 詳細ビューが開いたときにボタン状態を同期
 */
window.syncMyListBtn = async function(postId) {
  const btn = document.getElementById("mylist-menu-btn");
  if (!btn) return;

  btn.dataset.mylistPost = postId;
  btn.onclick = () => window.toggleMyList(postId);

  // ユーザーがいなければ未追加として表示するだけ
  const user = await getCurrentUser();
  if (!user) { _stylBtn(btn, false); return; }

  await ensureCache(user.uid);
  _stylBtn(btn, _cache.has(postId));
};

/**
 * mypage.html 用: 指定ユーザーのマイリスト投稿を取得
 */
window.loadMyListPosts = async function(uid) {
  if (!uid) return [];
  try {
    const snap  = await getDocs(query(_col(uid), orderBy("addedAt", "desc")));
    const items = snap.docs.map(d => ({ id: d.id, ...d.data() }));

    const posts = await Promise.all(items.map(async item => {
      try {
        const ps = await getDoc(
          doc(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", item.postId || item.id)
        );
        if (ps.exists()) return { id: ps.id, ...ps.data(), addedAt: item.addedAt };
      } catch(_) {}
      return null;
    }));
    return posts.filter(Boolean);
  } catch(e) {
    console.error("[mylist] loadPosts:", e);
    return [];
  }
};

/**
 * mypage.html 用: マイリスト投稿一覧をDOMに描画
 */
window.renderMyListPosts = function(posts, containerId) {
  const el = document.getElementById(containerId);
  if (!el) return;

  if (!posts.length) {
    el.innerHTML = `
      <div style="text-align:center;padding:56px 0;color:#ccc;font-size:.85rem;">
        <i class="fa-regular fa-bookmark"
           style="font-size:2.2rem;display:block;margin-bottom:12px;color:#e5e7eb;"></i>
        まだ何も追加されていません
      </div>`;
    return;
  }

  const catCss = {
    elementary: "background:#fef9c3;color:#92400e",
    junior:     "background:#dcfce7;color:#166534",
    high:       "background:#dbeafe;color:#1d4ed8"
  };
  const catLbl = { elementary:"小学生", junior:"中学生", high:"高校生" };
  const esc = s => String(s || "")
    .replace(/&/g,"&amp;").replace(/</g,"&lt;")
    .replace(/>/g,"&gt;").replace(/"/g,"&quot;");

  el.innerHTML = posts.map((p, i) => {
    const badge   = catCss[p.category]
      ? `<span style="font-size:.6rem;font-weight:700;padding:2px 8px;
                      border-radius:8px;${catCss[p.category]};">${catLbl[p.category]}</span>`
      : "";
    const addedAt = p.addedAt?.toDate
      ? p.addedAt.toDate().toLocaleDateString("ja-JP") : "";
    const preview = (p.explanation || "").replace(/<[^>]*>/g, "").substring(0, 72);

    return `
      <div onclick="location.href='/?post=${p.id}'"
        style="background:#fff;border-radius:14px;padding:14px;cursor:pointer;
               border:1px solid #f0f0f0;display:flex;gap:12px;align-items:flex-start;
               transition:box-shadow .15s,transform .15s;"
        onmouseover="this.style.boxShadow='0 4px 14px rgba(0,0,0,.08)';this.style.transform='translateY(-1px)'"
        onmouseout="this.style.boxShadow='none';this.style.transform=''">
        <div style="flex-shrink:0;width:34px;height:34px;background:#fff7ed;
                    border-radius:8px;display:flex;align-items:center;justify-content:center;
                    color:#f97316;font-weight:800;font-size:.85rem;">${i + 1}</div>
        <div style="flex:1;min-width:0;">
          <div style="font-size:.9rem;font-weight:700;color:#111;line-height:1.4;margin-bottom:5px;">
            ${esc(p.text || "")}
          </div>
          ${preview
            ? `<div style="font-size:.72rem;color:#aaa;line-height:1.5;margin-bottom:6px;">
                 ${esc(preview)}…
               </div>`
            : ""}
          <div style="font-size:.68rem;color:#ccc;display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            ${badge}
            <span><i class="fa-solid fa-heart" style="color:#f9a8d4;"></i> ${p.likes || 0}</span>
            <span><i class="fa-regular fa-clock"></i> ${addedAt}</span>
          </div>
        </div>
      </div>`;
  }).join("");
};

// ── detail-view の開閉を MutationObserver で自動検知 ─────────────
document.addEventListener("DOMContentLoaded", () => {
  const detailView = document.getElementById("detail-view");
  if (!detailView) return;

  const obs = new MutationObserver(() => {
    if (!detailView.classList.contains("hidden")) {
      setTimeout(() => {
        const postId = window._detailPostId;
        if (postId) window.syncMyListBtn(postId);
      }, 100);
    }
  });
  obs.observe(detailView, { attributes: true, attributeFilter: ["class"] });
});