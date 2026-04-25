// ================================================================
// StudyOrange — MyList v3  (js/mylist.js)
// ================================================================

import { getApp } from
  "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import {
  getFirestore, doc, setDoc, deleteDoc, getDoc, getDocs,
  collection, query, orderBy, serverTimestamp, writeBatch,
  where, limit as fsLimit, increment
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

const db = getFirestore(getApp());
const ROOM = "study-orange-default";
const MAX_LISTS = 10;

async function getUser() {
  try {
    const { getState } = await import("./store.js");
    return getState().currentUser ?? null;
  } catch { return null; }
}

const listsCol = uid =>
  collection(db, "artifacts", ROOM, "public", "data", "mylists", uid, "lists");
const listDoc = (uid, lid) =>
  doc(db, "artifacts", ROOM, "public", "data", "mylists", uid, "lists", lid);
const itemsCol = (uid, lid) =>
  collection(db, "artifacts", ROOM, "public", "data", "mylists", uid, "lists", lid, "items");
const itemDoc = (uid, lid, pid) =>
  doc(db, "artifacts", ROOM, "public", "data", "mylists", uid, "lists", lid, "items", pid);
const postDoc = pid =>
  doc(db, "artifacts", ROOM, "public", "data", "problems", pid);

const esc = s => String(s ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const uid4 = () => Math.random().toString(36).slice(2, 10);

function _toast(msg) {
  let el = document.getElementById("ml-toast");
  if (!el) {
    el = Object.assign(document.createElement("div"), { id: "ml-toast" });
    Object.assign(el.style, {
      position:"fixed", bottom:"80px", left:"50%", transform:"translateX(-50%)",
      background:"#111", color:"#fff", padding:"10px 20px", borderRadius:"20px",
      fontSize:".8rem", fontWeight:"700", zIndex:"9999", opacity:"0",
      transition:"opacity .3s", pointerEvents:"none", whiteSpace:"nowrap"
    });
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.style.opacity = "1";
  clearTimeout(el._t);
  el._t = setTimeout(() => el.style.opacity = "0", 2500);
}

const VIS_LABEL = { public:"🌐 公開", limited:"🔗 限定公開", private:"🔒 非公開" };
const VIS_COLOR = { public:"#22c55e", limited:"#f59e0b", private:"#94a3b8" };

// ================================================================
// ★ リスト読み込み（修正済み：複合インデックス不要）
// ================================================================
async function _loadLists(uid) {
  try {
    const user = await getUser();
    const isOwner = user?.uid === uid;

    let snap;
    if (isOwner) {
      // 自分のリスト：orderBy のみ（インデックス不要）
      snap = await getDocs(query(listsCol(uid), orderBy("createdAt", "asc")));
    } else {
      // 他人のリスト：where のみで取得しクライアントでソート
      // where + orderBy の複合インデックスが不要になる
      snap = await getDocs(
        query(listsCol(uid), where("visibility", "in", ["public", "limited"]))
      );
    }

    const lists = snap.docs.map(d => ({ id: d.id, ...d.data() }));

    if (!isOwner) {
      // クライアント側でcreatedAt昇順にソート
      lists.sort((a, b) => (a.createdAt?.seconds || 0) - (b.createdAt?.seconds || 0));
    }

    return lists;
  } catch(e) {
    console.error("[mylist] _loadLists error:", e);
    return [];
  }
}

// ================================================================
// ★ リスト選択モーダル
// ================================================================
window.openMyListModal = async function(postId) {
  if (!postId) return;
  const user = await getUser();
  if (!user) {
    document.getElementById("login-required-modal")?.classList.remove("hidden");
    return;
  }
  document.getElementById("detail-menu-dropdown")?.classList.add("hidden");

  let modal = document.getElementById("mylist-select-modal");
  if (!modal) modal = _createSelectModal();

  modal.dataset.postId = postId;
  document.getElementById("mls-loading").style.display = "block";
  document.getElementById("mls-body").innerHTML = "";
  modal.style.display = "flex";
  document.body.style.overflow = "hidden";

  const lists = await _loadLists(user.uid);
  document.getElementById("mls-loading").style.display = "none";

  const inListSet = new Set();
  await Promise.all(lists.map(async l => {
    try {
      const s = await getDoc(itemDoc(user.uid, l.id, postId));
      if (s.exists()) inListSet.add(l.id);
    } catch {}
  }));

  _renderSelectModal(lists, inListSet, postId, user.uid);
};

function _createSelectModal() {
  const modal = document.createElement("div");
  modal.id = "mylist-select-modal";
  Object.assign(modal.style, {
    position:"fixed", inset:"0", zIndex:"500",
    background:"rgba(0,0,0,.55)", display:"none",
    alignItems:"flex-end", justifyContent:"center"
  });
  modal.innerHTML = `
    <div style="background:#fff;width:100%;max-width:560px;border-radius:20px 20px 0 0;
                max-height:80vh;display:flex;flex-direction:column;overflow:hidden;
                animation:mlSlideUp .25s ease-out;">
      <style>
        @keyframes mlSlideUp{from{transform:translateY(100%)}to{transform:translateY(0)}}
      </style>
      <div style="padding:14px 18px;border-bottom:1px solid #f0f0f0;display:flex;align-items:center;justify-content:space-between;">
        <span style="font-size:.95rem;font-weight:800;color:#111;">マイリストに追加</span>
        <button onclick="window.closeMyListModal()" style="background:none;border:none;font-size:1.2rem;color:#aaa;cursor:pointer;">×</button>
      </div>
      <div id="mls-loading" style="text-align:center;padding:32px 0;color:#ccc;font-size:.82rem;">
        <i class="fa-solid fa-spinner fa-spin"></i> 読み込み中…
      </div>
      <div id="mls-body" style="flex:1;overflow-y:auto;padding:10px 14px;"></div>
      <div style="padding:12px 14px;border-top:1px solid #f0f0f0;">
        <button onclick="window.openCreateListModal()" id="mls-create-btn"
          style="width:100%;padding:11px;background:#fff7ed;color:#f97316;border:1.5px dashed #f97316;
                 border-radius:12px;font-size:.85rem;font-weight:700;cursor:pointer;font-family:inherit;
                 display:flex;align-items:center;justify-content:center;gap:6px;">
          <i class="fa-solid fa-plus"></i> 新しいリストを作成
        </button>
      </div>
    </div>`;
  document.body.appendChild(modal);
  modal.addEventListener("click", e => { if (e.target === modal) window.closeMyListModal(); });
  return modal;
}

function _renderSelectModal(lists, inListSet, postId, uid) {
  const body = document.getElementById("mls-body");
  const createBtn = document.getElementById("mls-create-btn");

  if (!lists.length) {
    body.innerHTML = `<div style="text-align:center;padding:32px 0;color:#aaa;font-size:.82rem;">
      リストがまだありません<br>下のボタンから作成してください</div>`;
    if (createBtn) createBtn.style.display = "";
    return;
  }

  body.innerHTML = lists.map(l => {
    const inList = inListSet.has(l.id);
    return `
      <div onclick="window._toggleListItem('${l.id}','${postId}','${uid}')"
        data-lid="${l.id}"
        style="display:flex;align-items:center;gap:12px;padding:12px 10px;
               border-radius:12px;cursor:pointer;transition:background .15s;margin-bottom:4px;"
        onmouseover="this.style.background='#f9fafb'" onmouseout="this.style.background='transparent'">
        <div style="width:40px;height:40px;border-radius:8px;background:#f3f4f6;flex-shrink:0;
                    display:flex;align-items:center;justify-content:center;
                    color:#f97316;font-weight:800;font-size:.85rem;">
          ${l.itemCount || 0}
        </div>
        <div style="flex:1;min-width:0;">
          <div style="font-size:.88rem;font-weight:700;color:#111;margin-bottom:2px;">${esc(l.name)}</div>
          <div style="font-size:.68rem;color:${VIS_COLOR[l.visibility] || '#aaa'};">
            ${VIS_LABEL[l.visibility] || ""}
          </div>
        </div>
        <div id="mls-check-${l.id}" style="width:24px;height:24px;border-radius:50%;
              border:2px solid ${inList ? '#f97316' : '#e5e7eb'};
              background:${inList ? '#f97316' : '#fff'};
              display:flex;align-items:center;justify-content:center;flex-shrink:0;
              transition:all .15s;">
          ${inList ? '<i class="fa-solid fa-check" style="color:#fff;font-size:.65rem;"></i>' : ''}
        </div>
      </div>`;
  }).join("");

  if (createBtn) {
    if (lists.length >= MAX_LISTS) {
      createBtn.disabled = true;
      createBtn.style.opacity = ".45";
      createBtn.innerHTML = `<i class="fa-solid fa-lock"></i> リストは最大${MAX_LISTS}個まで`;
    } else {
      createBtn.disabled = false;
      createBtn.style.opacity = "1";
      createBtn.innerHTML = `<i class="fa-solid fa-plus"></i> 新しいリストを作成`;
    }
  }
}

window.closeMyListModal = function() {
  const m = document.getElementById("mylist-select-modal");
  if (m) m.style.display = "none";
  document.body.style.overflow = "";
};

window._toggleListItem = async function(listId, postId, uid) {
  const checkEl = document.getElementById(`mls-check-${listId}`);
  const inList = checkEl?.innerHTML.includes("fa-check");

  try {
    if (inList) {
      await deleteDoc(itemDoc(uid, listId, postId));
      await setDoc(listDoc(uid, listId), { itemCount: increment(-1) }, { merge: true });
      if (checkEl) {
        checkEl.style.background = "#fff";
        checkEl.style.borderColor = "#e5e7eb";
        checkEl.innerHTML = "";
      }
      _toast("リストから削除しました");
    } else {
      const titleEl = document.querySelector("#detail-content h1, #detail-content .so-card-title");
      const postTitle = titleEl?.textContent?.trim() || "";
      await setDoc(itemDoc(uid, listId, postId), { postId, postTitle, addedAt: serverTimestamp() });
      await setDoc(listDoc(uid, listId), { itemCount: increment(1) }, { merge: true });
      if (checkEl) {
        checkEl.style.background = "#f97316";
        checkEl.style.borderColor = "#f97316";
        checkEl.innerHTML = '<i class="fa-solid fa-check" style="color:#fff;font-size:.65rem;"></i>';
      }
      _toast("✓ マイリストに追加しました");
    }
  } catch(e) {
    _toast("エラーが発生しました");
    console.error("[mylist]", e);
  }
};

// ================================================================
// ★ リスト作成モーダル
// ================================================================
window.openCreateListModal = async function(fromManage = false) {
  window.closeMyListModal();
  const user = await getUser();
  if (!user) return;

  const lists = await _loadLists(user.uid);
  if (lists.length >= MAX_LISTS) {
    _toast(`リストは最大${MAX_LISTS}個までです`);
    return;
  }

  let modal = document.getElementById("mylist-create-modal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "mylist-create-modal";
    Object.assign(modal.style, {
      position:"fixed", inset:"0", zIndex:"600",
      background:"rgba(0,0,0,.55)", display:"none",
      alignItems:"center", justifyContent:"center", padding:"20px"
    });
    modal.innerHTML = `
      <div style="background:#fff;width:100%;max-width:400px;border-radius:20px;padding:24px;
                  box-shadow:0 8px 32px rgba(0,0,0,.18);">
        <h3 style="font-size:.95rem;font-weight:800;color:#111;margin-bottom:16px;">
          <i class="fa-regular fa-bookmark" style="color:#f97316;margin-right:6px;"></i>
          新しいリストを作成
        </h3>
        <input type="text" id="ml-new-name" maxlength="30" placeholder="リスト名（30文字以内）"
          style="width:100%;padding:10px 14px;border:1.5px solid #e5e7eb;border-radius:12px;
                 font-size:.88rem;font-family:inherit;outline:none;margin-bottom:12px;box-sizing:border-box;"
          onfocus="this.style.borderColor='#f97316'" onblur="this.style.borderColor='#e5e7eb'">
        <div style="margin-bottom:16px;">
          <div style="font-size:.72rem;font-weight:700;color:#888;margin-bottom:8px;">公開設定</div>
          <div style="display:flex;flex-direction:column;gap:6px;">
            <label style="display:flex;align-items:center;gap:10px;padding:10px 12px;border:1.5px solid #e5e7eb;border-radius:10px;cursor:pointer;">
              <input type="radio" name="ml-vis" value="public" checked style="accent-color:#f97316;">
              <span>
                <span style="font-size:.82rem;font-weight:700;color:#111;">🌐 公開</span>
                <span style="font-size:.7rem;color:#aaa;display:block;">マイページから誰でも見られます</span>
              </span>
            </label>
            <label style="display:flex;align-items:center;gap:10px;padding:10px 12px;border:1.5px solid #e5e7eb;border-radius:10px;cursor:pointer;">
              <input type="radio" name="ml-vis" value="limited" style="accent-color:#f97316;">
              <span>
                <span style="font-size:.82rem;font-weight:700;color:#111;">🔗 限定公開</span>
                <span style="font-size:.7rem;color:#aaa;display:block;">URLを知っている人だけ見られます</span>
              </span>
            </label>
            <label style="display:flex;align-items:center;gap:10px;padding:10px 12px;border:1.5px solid #e5e7eb;border-radius:10px;cursor:pointer;">
              <input type="radio" name="ml-vis" value="private" style="accent-color:#f97316;">
              <span>
                <span style="font-size:.82rem;font-weight:700;color:#111;">🔒 非公開</span>
                <span style="font-size:.7rem;color:#aaa;display:block;">自分だけ見られます</span>
              </span>
            </label>
          </div>
        </div>
        <div style="display:flex;gap:8px;">
          <button onclick="document.getElementById('mylist-create-modal').style.display='none';document.body.style.overflow='';"
            style="flex:1;padding:10px;background:#f3f4f6;color:#555;border:none;border-radius:12px;
                   font-size:.85rem;font-weight:700;cursor:pointer;font-family:inherit;">キャンセル</button>
          <button onclick="window._submitCreateList()"
            style="flex:1;padding:10px;background:#f97316;color:#fff;border:none;border-radius:12px;
                   font-size:.85rem;font-weight:700;cursor:pointer;font-family:inherit;">作成する</button>
        </div>
      </div>`;
    document.body.appendChild(modal);
    modal.addEventListener("click", e => {
      if (e.target === modal) { modal.style.display = "none"; document.body.style.overflow = ""; }
    });
  }

  modal.dataset.fromManage = fromManage ? "1" : "";
  modal.style.display = "flex";
  document.body.style.overflow = "hidden";
  setTimeout(() => document.getElementById("ml-new-name")?.focus(), 100);
};

window._submitCreateList = async function() {
  const user = await getUser();
  if (!user) return;
  const name = document.getElementById("ml-new-name")?.value.trim();
  if (!name) { _toast("リスト名を入力してください"); return; }
  const vis = document.querySelector('input[name="ml-vis"]:checked')?.value || "private";

  const lists = await _loadLists(user.uid);
  if (lists.length >= MAX_LISTS) { _toast(`最大${MAX_LISTS}個まで`); return; }

  try {
    const lid = uid4();
    await setDoc(listDoc(user.uid, lid), {
      id: lid, name, visibility: vis, itemCount: 0, createdAt: serverTimestamp()
    });
    _toast(`「${name}」を作成しました`);
    document.getElementById("mylist-create-modal").style.display = "none";
    document.body.style.overflow = "";
    if (document.getElementById("mylist-create-modal").dataset.fromManage === "1") {
      window.renderMyListManager?.(user.uid);
    }
  } catch(e) { _toast("作成に失敗しました"); console.error(e); }
};

// ================================================================
// ★ mypage.html 用: リスト管理UI描画
// ================================================================
window.renderMyListManager = async function(uid, containerId = "mylist-manager-area") {
  const container = document.getElementById(containerId);
  if (!container) return;

  const user = await getUser();
  const isOwner = user?.uid === uid;

  container.innerHTML = `<div style="text-align:center;padding:24px;color:#ccc;font-size:.82rem;">
    <i class="fa-solid fa-spinner fa-spin"></i></div>`;

  const lists = await _loadLists(uid);

  if (!lists.length && !isOwner) {
    container.innerHTML = `<div style="text-align:center;padding:48px 0;color:#ccc;font-size:.82rem;">
      公開リストはありません</div>`;
    return;
  }

  const canCreate = isOwner && lists.length < MAX_LISTS;

  container.innerHTML = `
    ${isOwner ? `
    <div style="display:flex;align-items:center;justify-content:space-between;padding:0 0 12px;">
      <span style="font-size:.78rem;font-weight:700;color:#888;">${lists.length} / ${MAX_LISTS} 個</span>
      <button onclick="window.openCreateListModal(true)"
        ${!canCreate ? "disabled" : ""}
        style="display:flex;align-items:center;gap:5px;padding:7px 14px;
               background:${canCreate ? '#f97316' : '#e5e7eb'};
               color:${canCreate ? '#fff' : '#aaa'};
               border:none;border-radius:20px;font-size:.78rem;font-weight:700;
               cursor:${canCreate ? 'pointer' : 'not-allowed'};font-family:inherit;">
        <i class="fa-solid fa-plus"></i> 新規作成
      </button>
    </div>` : ""}
    <div id="mylist-cards" style="display:flex;flex-direction:column;gap:10px;">
      ${lists.map(l => _listCard(l, uid, isOwner)).join("")}
    </div>`;
};

function _listCard(l, uid, isOwner) {
  return `
    <div style="background:#fff;border-radius:14px;border:1px solid #f0f0f0;overflow:hidden;">
      <div onclick="location.href='mylist-view.html?uid=${uid}&lid=${l.id}'"
        style="display:flex;align-items:center;gap:12px;padding:14px;cursor:pointer;"
        onmouseover="this.style.background='#fafafa'" onmouseout="this.style.background='transparent'">
        <div style="width:72px;height:52px;border-radius:8px;background:#f3f4f6;flex-shrink:0;
                    display:flex;flex-direction:column;align-items:center;justify-content:center;
                    color:#f97316;font-weight:800;">
          <span style="font-size:1.1rem;">${l.itemCount || 0}</span>
          <span style="font-size:.55rem;color:#aaa;font-weight:700;">件の記事</span>
        </div>
        <div style="flex:1;min-width:0;">
          <div style="font-size:.9rem;font-weight:700;color:#111;margin-bottom:4px;
                      white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(l.name)}</div>
          <div style="font-size:.7rem;color:${VIS_COLOR[l.visibility] || '#aaa'};">
            ${VIS_LABEL[l.visibility] || ""}
          </div>
        </div>
        <i class="fa-solid fa-chevron-right" style="color:#ddd;font-size:.85rem;flex-shrink:0;"></i>
      </div>
      ${isOwner ? `
      <div style="display:flex;border-top:1px solid #f8f8f8;">
        <button onclick="window.openEditListModal('${l.id}','${esc(l.name)}','${l.visibility}')"
          style="flex:1;padding:9px;background:none;border:none;font-size:.72rem;font-weight:700;
                 color:#555;cursor:pointer;font-family:inherit;border-right:1px solid #f8f8f8;
                 display:flex;align-items:center;justify-content:center;gap:4px;">
          <i class="fa-solid fa-pen" style="color:#f97316;"></i> 編集
        </button>
        <button onclick="window.shareMyList('${l.id}','${esc(l.name)}','${l.visibility}')"
          style="flex:1;padding:9px;background:none;border:none;font-size:.72rem;font-weight:700;
                 color:#555;cursor:pointer;font-family:inherit;border-right:1px solid #f8f8f8;
                 display:flex;align-items:center;justify-content:center;gap:4px;">
          <i class="fa-solid fa-arrow-up-from-bracket" style="color:#3b82f6;"></i> 共有
        </button>
        <button onclick="window.deleteMyList('${l.id}','${esc(l.name)}')"
          style="flex:1;padding:9px;background:none;border:none;font-size:.72rem;font-weight:700;
                 color:#ef4444;cursor:pointer;font-family:inherit;
                 display:flex;align-items:center;justify-content:center;gap:4px;">
          <i class="fa-solid fa-trash"></i> 削除
        </button>
      </div>` : ""}
    </div>`;
}

// ── リスト編集モーダル ─────────────────────────────────────────
window.openEditListModal = function(lid, currentName, currentVis) {
  let modal = document.getElementById("mylist-edit-modal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "mylist-edit-modal";
    Object.assign(modal.style, {
      position:"fixed", inset:"0", zIndex:"600",
      background:"rgba(0,0,0,.55)", display:"none",
      alignItems:"center", justifyContent:"center", padding:"20px"
    });
    modal.innerHTML = `
      <div style="background:#fff;width:100%;max-width:400px;border-radius:20px;padding:24px;
                  box-shadow:0 8px 32px rgba(0,0,0,.18);">
        <h3 style="font-size:.95rem;font-weight:800;color:#111;margin-bottom:16px;">リストを編集</h3>
        <input type="text" id="ml-edit-name" maxlength="30" placeholder="リスト名"
          style="width:100%;padding:10px 14px;border:1.5px solid #e5e7eb;border-radius:12px;
                 font-size:.88rem;font-family:inherit;outline:none;margin-bottom:12px;box-sizing:border-box;"
          onfocus="this.style.borderColor='#f97316'" onblur="this.style.borderColor='#e5e7eb'">
        <div style="margin-bottom:16px;">
          <div style="font-size:.72rem;font-weight:700;color:#888;margin-bottom:8px;">公開設定</div>
          <div style="display:flex;flex-direction:column;gap:6px;">
            ${["public","limited","private"].map(v => `
            <label style="display:flex;align-items:center;gap:10px;padding:10px 12px;border:1.5px solid #e5e7eb;border-radius:10px;cursor:pointer;">
              <input type="radio" name="ml-edit-vis" value="${v}" style="accent-color:#f97316;">
              <span style="font-size:.82rem;font-weight:700;color:#111;">${VIS_LABEL[v]}</span>
            </label>`).join("")}
          </div>
        </div>
        <div style="display:flex;gap:8px;">
          <button onclick="document.getElementById('mylist-edit-modal').style.display='none'"
            style="flex:1;padding:10px;background:#f3f4f6;color:#555;border:none;border-radius:12px;
                   font-size:.85rem;font-weight:700;cursor:pointer;font-family:inherit;">キャンセル</button>
          <button onclick="window._submitEditList()"
            style="flex:1;padding:10px;background:#f97316;color:#fff;border:none;border-radius:12px;
                   font-size:.85rem;font-weight:700;cursor:pointer;font-family:inherit;">保存</button>
        </div>
      </div>`;
    document.body.appendChild(modal);
    modal.addEventListener("click", e => { if (e.target === modal) modal.style.display = "none"; });
  }

  modal.dataset.lid = lid;
  const nameInput = document.getElementById("ml-edit-name");
  if (nameInput) nameInput.value = currentName;
  const visRadio = document.querySelector(`input[name="ml-edit-vis"][value="${currentVis}"]`);
  if (visRadio) visRadio.checked = true;
  modal.style.display = "flex";
};

window._submitEditList = async function() {
  const user = await getUser();
  if (!user) return;
  const modal = document.getElementById("mylist-edit-modal");
  const lid  = modal?.dataset.lid;
  const name = document.getElementById("ml-edit-name")?.value.trim();
  const vis  = document.querySelector('input[name="ml-edit-vis"]:checked')?.value;
  if (!lid || !name) { _toast("リスト名を入力してください"); return; }
  try {
    await setDoc(listDoc(user.uid, lid), { name, visibility: vis }, { merge: true });
    _toast("保存しました");
    modal.style.display = "none";
    window.renderMyListManager?.(user.uid);
  } catch(e) { _toast("保存に失敗しました"); }
};

// ── リスト削除 ───────────────────────────────────────────────────
window.deleteMyList = async function(lid, name) {
  if (!confirm(`「${name}」を削除しますか？（リスト内の投稿記録も消えます）`)) return;
  const user = await getUser();
  if (!user) return;
  try {
    const snap = await getDocs(itemsCol(user.uid, lid));
    const batch = writeBatch(db);
    snap.docs.forEach(d => batch.delete(d.ref));
    batch.delete(listDoc(user.uid, lid));
    await batch.commit();
    _toast("削除しました");
    window.renderMyListManager?.(user.uid);
  } catch(e) { _toast("削除に失敗しました"); console.error(e); }
};

// ── リスト共有 ───────────────────────────────────────────────────
window.shareMyList = async function(lid, name, visibility) {
  const user = await getUser();
  if (!user) return;
  if (visibility === "private") { _toast("非公開リストは共有できません"); return; }
  const url = `${location.origin}/mylist-view.html?uid=${user.uid}&lid=${lid}`;
  if (navigator.share) {
    try { await navigator.share({ title: name + " - StudyOrange", url }); } catch {}
  } else {
    try { await navigator.clipboard.writeText(url); _toast("URLをコピーしました"); }
    catch { _toast(url); }
  }
};

// ================================================================
// ★ mypage.html 用: 公開リストボタン表示チェック
// ================================================================
window.checkPublicLists = async function(uid, btnContainerId = "public-mylist-btn-area") {
  const area = document.getElementById(btnContainerId);
  if (!area) return;
  try {
    const snap = await getDocs(
      query(listsCol(uid), where("visibility", "==", "public"), fsLimit(1))
    );
    if (!snap.empty) {
      area.style.display = "block";
      area.innerHTML = `
        <button onclick="location.href='mylist-view.html?uid=${uid}&lid=all'"
          style="display:inline-flex;align-items:center;gap:7px;padding:9px 18px;
                 background:#fff;border:1.5px solid #f97316;border-radius:20px;
                 font-size:.82rem;font-weight:700;color:#f97316;cursor:pointer;font-family:inherit;
                 box-shadow:0 2px 8px rgba(249,115,22,.12);">
          <i class="fa-solid fa-list"></i> 公開マイリスト
        </button>`;
    } else {
      area.style.display = "none";
    }
  } catch { area.style.display = "none"; }
};

// ================================================================
// ★ mylist-view.html 用
// ================================================================
window.loadListDetail = async function(uid, lid) {
  try {
    if (lid === "all") {
      const lsnap = await getDocs(
        query(listsCol(uid), where("visibility", "in", ["public", "limited"]))
      );
      const lists = lsnap.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (a.createdAt?.seconds || 0) - (b.createdAt?.seconds || 0));
      return { lists, single: false };
    }
    const lsnap = await getDoc(listDoc(uid, lid));
    if (!lsnap.exists()) return null;
    const list = { id: lsnap.id, ...lsnap.data() };
    const isnap = await getDocs(query(itemsCol(uid, lid), orderBy("addedAt", "asc")));
    const items = isnap.docs.map(d => ({ id: d.id, ...d.data() }));
    const posts = await Promise.all(items.map(async item => {
      try {
        const ps = await getDoc(postDoc(item.postId || item.id));
        if (ps.exists()) return { id: ps.id, ...ps.data(), addedAt: item.addedAt };
      } catch {}
      return null;
    }));
    return { list, posts: posts.filter(Boolean), single: true };
  } catch(e) { console.error("[mylist]", e); return null; }
};

// ── detail-view 開閉検知 ─────────────────────────────────────────
document.addEventListener("DOMContentLoaded", () => {
  const menuBtn = document.getElementById("mylist-menu-btn");
  if (menuBtn) {
    menuBtn.onclick = () => window.openMyListModal(window._detailPostId);
    menuBtn.innerHTML = '<i class="fa-regular fa-bookmark"></i> マイリストに追加';
  }

  const detailView = document.getElementById("detail-view");
  if (!detailView) return;
  new MutationObserver(() => {
    if (!detailView.classList.contains("hidden")) {
      const btn = document.getElementById("mylist-menu-btn");
      if (btn) btn.onclick = () => window.openMyListModal(window._detailPostId);
    }
  }).observe(detailView, { attributes: true, attributeFilter: ["class"] });
});