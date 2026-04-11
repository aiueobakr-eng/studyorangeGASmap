// ============================================================
// notification.js — 通知パネル・FCM・既読管理
// ============================================================
import {
  collection, query, orderBy, limit, onSnapshot,
  doc, updateDoc, getDocs, getDoc, where,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { db }           from "./firebase.js";
import { APP_ROOM_ID }  from "./config.js";
import { getState }     from "./store.js";
import { showToast }    from "./ui.js";
import { escHtml }      from "./utils.js";

// ── FCM VAPID キー ──
const VAPID_KEY = "BKjFcv0AtB9yR35HnoPAsScX_2upKKcGyCO8DSd6ssBJHqrzRZMBzmB_KCtets21TWF0DrIztKoiQSXb05SIEqk";

// ── モジュール内状態 ──
let _notifUnsub     = null;
let _unreadDocRefs  = [];
let _personalNotifs = [];
let _officialNotifs = [];
let _currentTab     = "personal";
let _messaging      = null; // FCM messaging instance（遅延ロード）

// ── スタイル注入 ──
(function injectNotifStyles() {
  if (document.getElementById("so-notif-styles")) return;
  const s = document.createElement("style");
  s.id = "so-notif-styles";
  s.textContent = `
    .so-notif-item {
      display: flex; align-items: flex-start; gap: 10px;
      padding: 12px 16px; cursor: pointer;
      transition: background .12s;
    }
    .so-notif-item:hover { background: #fafafa; }
    .so-notif-item.unread { background: #fff7ed; }
    .so-notif-dot {
      width: 8px; height: 8px; border-radius: 50%;
      background: #f97316; flex-shrink: 0; margin-top: 5px;
    }
    .so-notif-dot.read { background: transparent; }
    .so-notif-body { flex: 1; min-width: 0; }
    .so-notif-text { font-size: .8rem; color: #333; line-height: 1.4; }
    .so-notif-time { font-size: .68rem; color: #bbb; margin-top: 2px; }
    .so-notif-empty {
      text-align: center; padding: 32px 0;
      color: #ccc; font-size: .8rem;
    }
    /* トグルスイッチ（アカウントページ用）*/
    .so-sw {
      position: relative; display: inline-block;
      width: 44px; height: 24px; flex-shrink: 0;
    }
    .so-sw input { opacity: 0; width: 0; height: 0; }
    .so-sw-track {
      position: absolute; inset: 0;
      background: #e5e7eb; border-radius: 24px;
      cursor: pointer; transition: background .2s;
    }
    .so-sw-track:before {
      content: ""; position: absolute;
      width: 18px; height: 18px; background: #fff;
      border-radius: 50%; top: 3px; left: 3px;
      box-shadow: 0 1px 3px rgba(0,0,0,.2);
      transition: transform .2s;
    }
    .so-sw input:checked + .so-sw-track { background: #f97316; }
    .so-sw input:checked + .so-sw-track:before { transform: translateX(20px); }
  `;
  document.head.appendChild(s);
})();

// ── リアルタイム通知リスナー ──
export function setupNotificationListener() {
  const { currentUser, isGuestMode } = getState();
  if (!currentUser || isGuestMode) return;

  if (_notifUnsub) { _notifUnsub(); _notifUnsub = null; }

  const colRef = collection(
    db, "artifacts", APP_ROOM_ID, "public", "data",
    "notification_history", currentUser.uid, "items"
  );

  // 未読ドット監視
  const unsubUnread = onSnapshot(
    query(colRef, orderBy("timestamp", "desc"), limit(10)),
    (snap) => {
      _unreadDocRefs = snap.docs.filter(d => !d.data().isRead);
      const hasUnread = _unreadDocRefs.length > 0;
      document.getElementById("notif-unread-dot")?.classList.toggle("hidden", !hasUnread);
      document.getElementById("notif-bell-dot")?.classList.toggle("hidden", !hasUnread);
    }
  );

  // 通知一覧監視
  const unsubList = onSnapshot(
    query(colRef, orderBy("timestamp", "desc"), limit(20)),
    (snap) => {
      _personalNotifs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      if (!document.getElementById("notif-panel")?.classList.contains("hidden")) {
        _renderPersonalNotifs();
      }
    }
  );

  // 運営通知監視
  _loadOfficialNotifs();

  _notifUnsub = () => { unsubUnread(); unsubList(); };
}

// ── 運営通知を読み込む ──
async function _loadOfficialNotifs() {
  try {
    const snap = await getDocs(
      query(
        collection(db, "artifacts", APP_ROOM_ID, "public", "data", "official_notifications"),
        orderBy("timestamp", "desc"),
        limit(10)
      )
    );
    _officialNotifs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    if (!document.getElementById("notif-panel")?.classList.contains("hidden") && _currentTab === "official") {
      _renderOfficialNotifs();
    }
    // 未読の運営通知があれば全画面表示
    const { currentUser } = getState();
    if (!currentUser) return;
    const unread = _officialNotifs.find(n => n.requireAgreement && !_hasAgreed(n.id));
    if (unread) _showOfficialFullscreen(unread);
  } catch (_) {}
}

function _hasAgreed(id) {
  return localStorage.getItem(`so_official_agreed_${id}`) === "1";
}

// ── 通知パネルの開閉 ──
export function toggleNotifPanel(event) {
  event?.stopPropagation();
  const panel = document.getElementById("notif-panel");
  if (!panel) return;
  const isHidden = panel.classList.contains("hidden");
  panel.classList.toggle("hidden", !isHidden);
  if (isHidden) {
    _currentTab = "personal";
    _updateTabUI();
    _renderPersonalNotifs();
    _loadOfficialNotifs();
  }
}

export function closeNotifPanel() {
  document.getElementById("notif-panel")?.classList.add("hidden");
}

// ── タブ切り替え ──
window.switchNotifTab = (tab) => {
  _currentTab = tab;
  _updateTabUI();
  if (tab === "personal") _renderPersonalNotifs();
  else _renderOfficialNotifs();
};

function _updateTabUI() {
  const isPersonal = _currentTab === "personal";
  document.getElementById("notif-tab-personal")?.classList.toggle("bg-white",  isPersonal);
  document.getElementById("notif-tab-personal")?.classList.toggle("text-orange-600", isPersonal);
  document.getElementById("notif-tab-personal")?.classList.toggle("shadow-sm",  isPersonal);
  document.getElementById("notif-tab-personal")?.classList.toggle("text-gray-500", !isPersonal);
  document.getElementById("notif-tab-official")?.classList.toggle("bg-white",  !isPersonal);
  document.getElementById("notif-tab-official")?.classList.toggle("text-orange-600", !isPersonal);
  document.getElementById("notif-tab-official")?.classList.toggle("shadow-sm",  !isPersonal);
  document.getElementById("notif-tab-official")?.classList.toggle("text-gray-500", isPersonal);

  document.getElementById("notif-list")?.classList.toggle("hidden", !isPersonal);
  document.getElementById("notif-official-list")?.classList.toggle("hidden", isPersonal);
}

// ── 個人通知の描画 ──
function _renderPersonalNotifs() {
  const container = document.getElementById("notif-list");
  if (!container) return;

  if (_personalNotifs.length === 0) {
    container.innerHTML = '<div class="so-notif-empty">通知はありません</div>';
    return;
  }

  container.innerHTML = _personalNotifs.map(n => {
    const isUnread = !n.isRead;
    const time = n.timestamp?.toDate
      ? _relativeTime(n.timestamp.toDate())
      : "";
    return `
      <div class="so-notif-item${isUnread ? " unread" : ""}"
        onclick="window._markRead('${n.id}'); ${n.postId ? `closeNotifPanel(); openDetail('${n.postId}');` : ""}">
        <div class="so-notif-dot${isUnread ? "" : " read"}"></div>
        <div class="so-notif-body">
          <div class="so-notif-text">${escHtml(n.message ?? n.text ?? "通知")}</div>
          <div class="so-notif-time">${time}</div>
        </div>
      </div>`;
  }).join("");
}

// ── 運営通知の描画 ──
function _renderOfficialNotifs() {
  const container = document.getElementById("notif-official-list");
  if (!container) return;

  if (_officialNotifs.length === 0) {
    container.innerHTML = '<div class="so-notif-empty">運営からのメッセージはありません</div>';
    return;
  }

  container.innerHTML = _officialNotifs.map(n => {
    const time = n.timestamp?.toDate ? _relativeTime(n.timestamp.toDate()) : "";
    return `
      <div class="so-notif-item" onclick="window._showOfficialFullscreenById('${n.id}')">
        <div class="so-notif-body">
          <div class="so-notif-text" style="font-weight:700;color:#f97316;">
            <i class="fa-solid fa-bullhorn" style="margin-right:4px;font-size:.7rem;"></i>${escHtml(n.title ?? "お知らせ")}
          </div>
          <div class="so-notif-text" style="margin-top:2px;">${escHtml((n.body ?? "").slice(0, 50))}${(n.body?.length ?? 0) > 50 ? "…" : ""}</div>
          <div class="so-notif-time">${time}</div>
        </div>
        <i class="fa-solid fa-chevron-right" style="color:#ddd;font-size:.7rem;margin-top:4px;"></i>
      </div>`;
  }).join("");
}

// ── 既読処理 ──
window._markRead = async (itemId) => {
  const { currentUser } = getState();
  if (!currentUser || !itemId) return;
  _unreadDocRefs = _unreadDocRefs.filter(d => d.id !== itemId);
  _personalNotifs = _personalNotifs.map(n => n.id === itemId ? { ...n, isRead: true } : n);
  document.getElementById("notif-unread-dot")?.classList.toggle("hidden", _unreadDocRefs.length === 0);
  document.getElementById("notif-bell-dot")?.classList.toggle("hidden", _unreadDocRefs.length === 0);
  try {
    await updateDoc(
      doc(db, "artifacts", APP_ROOM_ID, "public", "data",
        "notification_history", currentUser.uid, "items", itemId),
      { isRead: true }
    );
  } catch (_) {}
};
// 後方互換
window.markOneAsRead = window._markRead;

// ── 運営通知・全画面 ──
window._showOfficialFullscreenById = (id) => {
  const n = _officialNotifs.find(o => o.id === id);
  if (n) _showOfficialFullscreen(n);
};

function _showOfficialFullscreen(n) {
  const modal = document.getElementById("official-fullscreen-modal");
  if (!modal) return;
  document.getElementById("official-fs-title").textContent = n.title ?? "お知らせ";
  document.getElementById("official-fs-body").textContent  = n.body  ?? "";
  document.getElementById("official-fs-date").textContent  =
    n.timestamp?.toDate ? n.timestamp.toDate().toLocaleString() : "";

  const agreeArea = document.getElementById("official-fs-agree-area");
  const closeBtn  = document.getElementById("official-fs-close-btn");
  const check     = document.getElementById("official-fs-agree-check");

  if (n.requireAgreement && !_hasAgreed(n.id)) {
    agreeArea?.classList.remove("hidden");
    if (check) check.checked = false;
    if (closeBtn) closeBtn.disabled = true;
  } else {
    agreeArea?.classList.add("hidden");
    if (closeBtn) closeBtn.disabled = false;
  }

  modal.dataset.currentId = n.id ?? "";
  modal.classList.remove("hidden");
  modal.classList.add("flex");
}

window.checkOfficialAgree = () => {
  const check = document.getElementById("official-fs-agree-check");
  const btn   = document.getElementById("official-fs-close-btn");
  if (btn) btn.disabled = !check?.checked;
};

window.closeOfficialFullscreen = () => {
  const modal = document.getElementById("official-fullscreen-modal");
  const id    = modal?.dataset.currentId;
  if (id) localStorage.setItem(`so_official_agreed_${id}`, "1");
  modal?.classList.add("hidden");
  modal?.classList.remove("flex");
};

// ── 通知ON/OFF トグル ──
window.toggleNotification = async () => {
  if (typeof Notification === "undefined") {
    showToast("このブラウザは通知非対応です", "error");
    _updateBellUI("unsupported"); return;
  }
  const { isGuestMode } = getState();
  if (isGuestMode) { showToast("通知を受け取るにはログインが必要です", "info"); return; }

  if (Notification.permission === "granted") {
    showToast("通知はすでに有効です。ブラウザ設定からオフにできます", "info"); return;
  }
  if (Notification.permission === "denied") {
    showToast("通知がブロックされています。ブラウザ設定から許可してください", "error"); return;
  }
  const permission = await Notification.requestPermission();
  _updateBellUI(permission);
  if (permission === "granted") {
    await _initFCM();
    showToast("🔔 通知を有効にしました", "success");
  } else {
    showToast("通知が拒否されました", "error");
  }
  _updateDDNotifStatus();
};

function _updateBellUI(permission) {
  const icon = document.getElementById("notif-bell-icon");
  if (!icon) return;
  if (permission === "granted") {
    icon.className = "fa-solid fa-bell text-sm text-orange-500";
  } else if (permission === "denied") {
    icon.className = "fa-solid fa-bell-slash text-sm text-gray-400";
  } else {
    icon.className = "fa-regular fa-bell text-sm text-gray-400";
  }
}

function _updateDDNotifStatus() {
  const el = document.getElementById("dd-notif-status");
  if (!el || typeof Notification === "undefined") return;
  const map = { granted: "有効", denied: "ブロック", default: "未設定" };
  el.textContent = map[Notification.permission] ?? "非対応";
}

// ── FCM初期化 ──
async function _initFCM() {
  const { currentUser, isGuestMode } = getState();
  if (!currentUser || isGuestMode) return;
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;

  try {
    // FCM messaging は動的インポート（未使用時にバンドルしない）
    const { getMessaging, getToken } = await import(
      "https://www.gstatic.com/firebasejs/11.6.1/firebase-messaging.js"
    );
    const { app } = await import("./firebase.js");
    _messaging = getMessaging(app);
    const token = await getToken(_messaging, { vapidKey: VAPID_KEY });
    if (token) {
      // トークンをFirestoreに保存（Cloud Functionsを使わない場合）
      const { setDoc, doc: fsDoc, serverTimestamp } = await import(
        "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js"
      );
      await setDoc(
        fsDoc(db, "artifacts", APP_ROOM_ID, "public", "data", "fcm_tokens", currentUser.uid),
        { token, uid: currentUser.uid, updatedAt: serverTimestamp() },
        { merge: true }
      );
    }
  } catch (e) {
    console.warn("FCM init:", e.message);
  }
}

// ── ユーティリティ ──
function _relativeTime(date) {
  const diff = (Date.now() - date.getTime()) / 1000;
  if (diff < 60)   return "今";
  if (diff < 3600) return `${Math.floor(diff / 60)}分前`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}時間前`;
  return `${Math.floor(diff / 86400)}日前`;
}

// ページ読み込み後にベルUIを初期化
window.addEventListener("load", () => {
  if (typeof Notification !== "undefined") {
    _updateBellUI(Notification.permission);
    _updateDDNotifStatus();
  }
});