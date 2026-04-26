// ============================================================
// notification.js — 通知パネル・FCM・運営メッセージ強制表示
// ============================================================
import {
  collection, query, orderBy, limit, onSnapshot,
  doc, updateDoc, getDocs, getDoc, setDoc, addDoc, serverTimestamp,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { db }           from "./firebase.js";
import { APP_ROOM_ID }  from "./config.js";
import { getState }     from "./store.js";
import { showToast }    from "./ui.js";
import { escHtml, formatDate } from "./utils.js";

const VAPID_KEY = "BKjFcv0AtB9yR35HnoPAsScX_2upKKcGyCO8DSd6ssBJHqrzRZMBzmB_KCtets21TWF0DrIztKoiQSXb05SIEqk";

let _notifUnsub      = null;
let _officialUnsub   = null;
let _broadcastUnsub  = null;
let _latestNotifs    = [];
let _currentTab      = "personal";
let _pendingAgree    = null;
let _agreeQueue      = [];   // ★ 複数件の強制表示キュー
let _agreeProcessing = false;

// ============================================================
// 同意キー管理
// ============================================================
function _agreedLsKey(uid, docType, docId) {
  return "so_agreed_" + uid + "_" + docType + "_" + docId;
}
function _agreedFsId(uid, docType, docId) {
  return uid + "_" + docType + "_" + docId;
}
function _isAgreed(uid, docType, docId) {
  return localStorage.getItem(_agreedLsKey(uid, docType, docId)) === "1";
}
function _saveAgreed(uid, docType, docId) {
  localStorage.setItem(_agreedLsKey(uid, docType, docId), "1");
}

// ── 「運営タブを最後に開いた時刻」管理 ──────────────────
function _getOfficialLastSeen(uid) {
  return parseInt(localStorage.getItem("so_official_seen_" + uid) || "0");
}
function _setOfficialLastSeen(uid) {
  localStorage.setItem("so_official_seen_" + uid, String(Date.now()));
}

// ── 運営メッセージが「本当に未読かどうか」判定 ───────────
// requireAgree: まだ同意していない → 未読
// 通常メッセージ: last_seen より新しい → 未読
function _hasUnreadOfficialMessages(uid, docs) {
  const lastSeen = _getOfficialLastSeen(uid);
  return docs.some(d => {
    const n = d.data();
    if (n.requireAgree) {
      return !_isAgreed(uid, "msg", d.id);
    }
    const msgTime = (n.timestamp?.seconds || 0) * 1000;
    return msgTime > lastSeen;
  });
}
function _hasUnreadBroadcast(uid, docs) {
  const lastSeen = _getOfficialLastSeen(uid);
  return docs.some(d => {
    const n = d.data();
    if (n.requireAgree) {
      return !_isAgreed(uid, "bc", d.id);
    }
    const msgTime = (n.timestamp?.seconds || 0) * 1000;
    return msgTime > lastSeen;
  });
}

// ============================================================
// 強制同意モーダル
// ============================================================
function _showOfficialFullscreen(title, body, date, requireAgree, docType, docId) {
  var modal = document.getElementById("official-fullscreen-modal");
  if (!modal) return;
  if (!modal.classList.contains("hidden")) return;
  _pendingAgree = { docType: docType, docId: docId };
  var t = document.getElementById("official-fs-title"); if (t) t.textContent = title || "";
  var b = document.getElementById("official-fs-body");  if (b) b.textContent = body  || "";
  var d = document.getElementById("official-fs-date");  if (d) d.textContent = date  || "";
  var agreeArea = document.getElementById("official-fs-agree-area");
  var closeBtn  = document.getElementById("official-fs-close-btn");
  if (requireAgree) {
    if (agreeArea) agreeArea.classList.remove("hidden");
    var chk = document.getElementById("official-fs-agree-check");
    if (chk) chk.checked = false;
    if (closeBtn) closeBtn.disabled = true;
  } else {
    if (agreeArea) agreeArea.classList.add("hidden");
    if (closeBtn) closeBtn.disabled = false;
  }
  var appScreen = document.getElementById("app-screen");
  if (appScreen) appScreen.style.visibility = "hidden";
  modal.classList.remove("hidden");
  modal.classList.add("flex");
}

window.checkOfficialAgree = function() {
  var chk = document.getElementById("official-fs-agree-check");
  var btn = document.getElementById("official-fs-close-btn");
  if (btn) btn.disabled = !(chk && chk.checked);
};

window.closeOfficialFullscreen = async function() {
  var modal = document.getElementById("official-fullscreen-modal");
  if (!modal) return;
  modal.classList.add("hidden");
  modal.classList.remove("flex");
  var appScreen = document.getElementById("app-screen");
  if (appScreen) appScreen.style.visibility = "";
  var st = getState();
  var currentUser = st.currentUser;
  if (_pendingAgree && currentUser && !st.isGuestMode) {
    var dt  = _pendingAgree.docType;
    var did = _pendingAgree.docId;
    var uid = currentUser.uid;
    _saveAgreed(uid, dt, did);
    localStorage.removeItem("so_official_pending_" + uid);
    try {
      await setDoc(
        doc(db, "artifacts", APP_ROOM_ID, "public", "data",
          "official_agreed", _agreedFsId(uid, dt, did)),
        { agreed: true, timestamp: serverTimestamp() }
      );
    } catch (_) {}
  }
  _pendingAgree = null;

  // ★ キューに次のメッセージがあれば表示する
  if (_agreeQueue.length > 0) {
    const next = _agreeQueue.shift();
    setTimeout(() => {
      _showOfficialFullscreen(next.title, next.body, next.time, next.requireAgree, next.docType, next.docId);
    }, 300);
  } else {
    _agreeProcessing = false;
  }
};

// ============================================================
// 同意チェック共通処理
// ============================================================
async function _handleRequireAgree(uid, docType, docId, title, body, time) {
  if (_isAgreed(uid, docType, docId)) return;
  try {
    var agreed = await getDoc(
      doc(db, "artifacts", APP_ROOM_ID, "public", "data",
        "official_agreed", _agreedFsId(uid, docType, docId))
    );
    if (agreed.exists()) {
      _saveAgreed(uid, docType, docId);
      return;
    }
  } catch (_) {}

  const item = { docType, docId, title, body, time, requireAgree: true };

  if (!_agreeProcessing) {
    // キューが空で処理中でない → 即表示
    _agreeProcessing = true;
    _agreeQueue = [];
    localStorage.setItem("so_official_pending_" + uid, JSON.stringify(item));
    _showOfficialFullscreen(title, body, time, true, docType, docId);
  } else {
    // すでに表示中 → キューに追加（重複チェック）
    const already = _agreeQueue.some(q => q.docType === docType && q.docId === docId);
    if (!already) _agreeQueue.push(item);
  }
}

// ============================================================
// 通知リスナー
// ============================================================
export function setupNotificationListener() {
  var st = getState();
  var currentUser = st.currentUser;
  if (!currentUser || st.isGuestMode) return;
  if (_notifUnsub)     { _notifUnsub();     _notifUnsub     = null; }
  if (_officialUnsub)  { _officialUnsub();  _officialUnsub  = null; }
  if (_broadcastUnsub) { _broadcastUnsub(); _broadcastUnsub = null; }

  var uid = currentUser.uid;

  // ── ① 個人通知リスナー ──
  var notifCol = collection(db, "artifacts", APP_ROOM_ID, "public", "data",
    "notification_history", uid, "items");

  var unsubDot = onSnapshot(query(notifCol, orderBy("timestamp","desc"), limit(10)), function(snap) {
    var has = snap.docs.some(function(d) {
      var r = d.data().isRead; return r === false || r === undefined;
    });
    if (has) {
      document.getElementById("notif-unread-dot")?.classList.remove("hidden");
      document.getElementById("notif-bell-dot")?.classList.remove("hidden");
    }
    // 個人通知が全読済みの場合、他に未読がなければドット消去
    if (!has && _currentTab === "personal") {
      _checkAndClearUnreadDot(uid);
    }
  });

  var unsubList = onSnapshot(query(notifCol, orderBy("timestamp","desc"), limit(5)), function(snap) {
    _latestNotifs = snap.docs.map(function(d) { return Object.assign({ id: d.id }, d.data()); });
    var panel = document.getElementById("notif-panel");
    if (panel && !panel.classList.contains("hidden") && _currentTab === "personal") {
      _renderPersonalNotifs();
    }
  });

  _notifUnsub = function() { unsubDot(); unsubList(); };

  // ── ② 個人宛 運営メッセージリスナー ──
  _officialUnsub = onSnapshot(
    query(collection(db, "artifacts", APP_ROOM_ID, "public", "data",
      "official_messages", uid, "items"), orderBy("timestamp","desc"), limit(10)),
    async function(snap) {
      if (_hasUnreadOfficialMessages(uid, snap.docs)) {
        document.getElementById("notif-unread-dot")?.classList.remove("hidden");
        document.getElementById("notif-bell-dot")?.classList.remove("hidden");
      }
      // ★ 古い順（昇順）に処理してキューに積む
      const sorted = [...snap.docs].sort((a, b) =>
        (a.data().timestamp?.seconds || 0) - (b.data().timestamp?.seconds || 0)
      );
      for (var i = 0; i < sorted.length; i++) {
        var d = sorted[i];
        var n = d.data();
        if (!n.requireAgree) continue;
        var time = n.timestamp ? formatDate(n.timestamp) : "";
        await _handleRequireAgree(uid, "msg", d.id, n.title, n.body, time);
      }
    }
  );

  // ── ③ 全員送信（official_broadcast）リスナー ──
  _broadcastUnsub = onSnapshot(
    query(collection(db, "artifacts", APP_ROOM_ID, "public", "data",
      "official_broadcast"), orderBy("timestamp","desc"), limit(5)),
    async function(snap) {
      if (_hasUnreadBroadcast(uid, snap.docs)) {
        document.getElementById("notif-unread-dot")?.classList.remove("hidden");
        document.getElementById("notif-bell-dot")?.classList.remove("hidden");
      }
      // ★ 古い順に処理
      const sorted = [...snap.docs].sort((a, b) =>
        (a.data().timestamp?.seconds || 0) - (b.data().timestamp?.seconds || 0)
      );
      for (var i = 0; i < sorted.length; i++) {
        var d = sorted[i];
        var n = d.data();
        if (!n.requireAgree) continue;
        var time = n.timestamp ? formatDate(n.timestamp) : "";
        await _handleRequireAgree(uid, "bc", d.id, n.title, n.body, time);
      }
    }
  );

  // 早期キャッシュ復元
  var pending = null;
  try { pending = JSON.parse(localStorage.getItem("so_official_pending_" + uid) || "null"); } catch(_) {}
  if (pending && !_isAgreed(uid, pending.docType, pending.docId)) {
    setTimeout(function() {
      _showOfficialFullscreen(pending.title, pending.body, pending.time, true, pending.docType, pending.docId);
    }, 500);
  }
}

// 個人通知が全読済みの時、運営メッセージも確認してバッジ消去判断
async function _checkAndClearUnreadDot(uid) {
  try {
    // 個人通知に未読がないなら、運営メッセージも確認
    const lastSeen = _getOfficialLastSeen(uid);
    // Firestoreに問い合わせず、localStorageで高速判定
    const hasPending = localStorage.getItem("so_official_pending_" + uid);
    if (!hasPending) {
      // バッジを消す
      document.getElementById("notif-unread-dot")?.classList.add("hidden");
      document.getElementById("notif-bell-dot")?.classList.add("hidden");
    }
  } catch (_) {}
}

// ============================================================
// 通知書き込みヘルパー
// ============================================================
export async function writeNotification(toUid, payload) {
  if (!toUid || !payload) return;
  try {
    await addDoc(
      collection(db, "artifacts", APP_ROOM_ID, "public", "data",
        "notification_history", toUid, "items"),
      Object.assign({ isRead: false, timestamp: serverTimestamp() }, payload)
    );
  } catch (_) {}
}

// ============================================================
// パネル開閉
// ============================================================
export function toggleNotifPanel(event) {
  if (event) event.stopPropagation();
  var panel = document.getElementById("notif-panel");
  if (!panel) return;
  var opening = panel.classList.contains("hidden");
  panel.classList.toggle("hidden", !opening);
  if (opening) { _currentTab = "personal"; _updateTabUI(); _renderPersonalNotifs(); }
}
export function closeNotifPanel() {
  var panel = document.getElementById("notif-panel");
  if (panel) panel.classList.add("hidden");
}

// ============================================================
// タブ切り替え
// ============================================================
window.switchNotifTab = function(tab) {
  _currentTab = tab;
  _updateTabUI();
  if (tab === "personal") {
    _renderPersonalNotifs();
  } else {
    _loadOfficialMessages();
    var st = getState();
    if (st.currentUser && !st.isGuestMode) {
      var uid = st.currentUser.uid;
      // 「今見た」時刻を記録 → 次回起動時に未読にならない
      _setOfficialLastSeen(uid);
      // バッジを消す
      document.getElementById("notif-unread-dot")?.classList.add("hidden");
      document.getElementById("notif-bell-dot")?.classList.add("hidden");
      // Firestoreの未読フラグもリセット
      setDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data",
        "official_unread", uid), { hasUnread: false }, { merge: true }).catch(function(){});
    }
  }
};

function _updateTabUI() {
  var p = _currentTab === "personal";
  var a = "flex-1 py-1 rounded-md text-xs font-bold bg-white text-orange-600 shadow-sm";
  var i = "flex-1 py-1 rounded-md text-xs font-bold text-gray-500";
  var pBtn = document.getElementById("notif-tab-personal"); if (pBtn) pBtn.className  = p ? a : i;
  var oBtn = document.getElementById("notif-tab-official"); if (oBtn) oBtn.className  = p ? i : a;
  var pList = document.getElementById("notif-list");         if (pList) pList.classList.toggle("hidden", !p);
  var oList = document.getElementById("notif-official-list");if (oList) oList.classList.toggle("hidden", p);
}

// ============================================================
// 個人通知描画
// ============================================================
function _renderPersonalNotifs() {
  var list = document.getElementById("notif-list");
  if (!list) return;
  if (!_latestNotifs.length) {
    list.innerHTML = '<div class="text-center py-8 text-gray-400 text-xs">通知はありません</div>';
    return;
  }
  list.innerHTML = _latestNotifs.map(function(n) {
    var time   = n.timestamp ? formatDate(n.timestamp) : "";
    var icon   = n.type === "like" ? "❤️" : "💬";
    var unread = n.isRead === false || n.isRead === undefined;
    var bg     = unread ? 'style="background:#fff7ed;"' : "";
    var dot    = unread ? '<span class="w-2 h-2 rounded-full bg-orange-500 mt-1 shrink-0"></span>' : "";
    var scroll = n.commentId ? "setTimeout(function(){window.scrollToComment('" + n.commentId + "');},800);" : "";
    var onclick = n.postId
      ? "window._markRead('" + n.id + "'); closeNotifPanel(); openDetail('" + n.postId + "'); " + scroll
      : "window._markRead('" + n.id + "');";
    return '<div ' + bg + ' class="px-4 py-3 hover:bg-gray-50 cursor-pointer transition-colors" onclick="' + onclick + '">'
      + '<div class="flex items-start gap-2"><span class="text-base mt-0.5">' + icon + '</span>'
      + '<div class="flex-1 min-w-0"><p class="text-xs font-bold text-gray-800">' + escHtml(n.title || "") + '</p>'
      + '<p class="text-xs text-gray-500 mt-0.5">' + escHtml(n.body || "") + '</p>'
      + '<p class="text-[10px] text-gray-400 mt-1">' + time + '</p></div>' + dot + '</div></div>';
  }).join("");
}

// ============================================================
// 運営メッセージ一覧
// ============================================================
async function _loadOfficialMessages() {
  var st = getState();
  if (!st.currentUser || st.isGuestMode) return;
  var uid  = st.currentUser.uid;
  var list = document.getElementById("notif-official-list");
  if (!list) return;
  list.innerHTML = '<div class="text-center py-6 text-gray-400 text-xs">読み込み中…</div>';
  try {
    var snapA = await getDocs(query(
      collection(db, "artifacts", APP_ROOM_ID, "public", "data", "official_messages", uid, "items"),
      orderBy("timestamp","desc")
    ));
    var snapB = await getDocs(query(
      collection(db, "artifacts", APP_ROOM_ID, "public", "data", "official_broadcast"),
      orderBy("timestamp","desc"), limit(10)
    ));
    var msgs = [];
    snapA.docs.forEach(function(d) { msgs.push(Object.assign({ id: d.id, _type:"msg" }, d.data())); });
    snapB.docs.forEach(function(d) { msgs.push(Object.assign({ id: d.id, _type:"bc"  }, d.data())); });
    msgs.sort(function(a, b) {
      return (b.timestamp?.seconds || 0) - (a.timestamp?.seconds || 0);
    });
    if (!msgs.length) {
      list.innerHTML = '<div class="text-center py-8 text-gray-400 text-xs">運営からのメッセージはありません</div>';
      return;
    }
    list.innerHTML = msgs.map(function(n) {
      var time  = n.timestamp ? formatDate(n.timestamp) : "";
      var prev  = (n.body || "").substring(0, 30);
      var more  = (n.body || "").length > 30 ? "…" : "";
      var stitle = escHtml(n.title || "運営からのお知らせ");
      var et    = (n.title || "").replace(/'/g, "&#39;");
      var eb    = (n.body  || "").replace(/'/g, "&#39;").replace(/\n/g, "\\n");
      return '<div class="px-4 py-3 hover:bg-orange-50 cursor-pointer transition-colors border-l-4 border-orange-400"'
        + ' onclick="window._viewOfficialMsg(\'' + et + "','" + eb + "','" + time + '\')">'
        + '<div class="flex items-center gap-2 mb-1"><i class="fa-solid fa-bullhorn text-orange-400 text-xs"></i>'
        + '<p class="text-xs font-bold text-gray-800">' + stitle + '</p></div>'
        + '<p class="text-xs text-gray-500">' + escHtml(prev) + more + '</p>'
        + '<p class="text-[10px] text-gray-400 mt-1">' + time + '</p></div>';
    }).join("");
  } catch (_) {
    list.innerHTML = '<div class="text-center py-6 text-gray-400 text-xs">読み込みに失敗しました</div>';
  }
}

window._viewOfficialMsg = function(title, body, time) {
  var el;
  el = document.getElementById("official-msg-view-title"); if (el) el.textContent = title;
  el = document.getElementById("official-msg-view-body");  if (el) el.textContent = body;
  el = document.getElementById("official-msg-view-date");  if (el) el.textContent = time;
  el = document.getElementById("official-msg-view-modal"); if (el) el.classList.remove("hidden");
};
window.closeOfficialMsgView = function() {
  var el = document.getElementById("official-msg-view-modal"); if (el) el.classList.add("hidden");
};

// ============================================================
// 既読処理
// ============================================================
window._markRead = async function(itemId) {
  var st = getState();
  if (!st.currentUser || !itemId) return;
  _latestNotifs = _latestNotifs.map(function(n) {
    return n.id === itemId ? Object.assign({}, n, { isRead: true }) : n;
  });
  var panel = document.getElementById("notif-panel");
  if (panel && !panel.classList.contains("hidden")) _renderPersonalNotifs();
  // 全件既読チェック後ドット消去
  var allRead = _latestNotifs.every(function(n) { return n.isRead; });
  if (allRead) {
    _checkAndClearUnreadDot(st.currentUser.uid);
  }
  try {
    await updateDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data",
      "notification_history", st.currentUser.uid, "items", itemId), { isRead: true });
  } catch (_) {}
};
window.markOneAsRead = window._markRead;

// ============================================================
// FCM・通知許可
// ============================================================
window.toggleNotification = async function() {
  if (typeof Notification === "undefined") { showToast("このブラウザは通知非対応です","error"); return; }
  var st = getState();
  if (st.isGuestMode) { showToast("ログインが必要です","info"); return; }
  if (Notification.permission === "granted") { showToast("通知はすでに有効です","info"); return; }
  if (Notification.permission === "denied")  { showToast("ブラウザ設定から許可してください","error"); return; }
  var perm = await Notification.requestPermission();
  _updateBellUI(perm);
  if (perm === "granted") { await _initFCM(); showToast("🔔 通知を有効にしました","success"); }
  else showToast("通知が拒否されました","error");
  _updateDDStatus();
};

function _updateBellUI(p) {
  var icon = document.getElementById("notif-bell-icon");
  if (!icon) return;
  if (p === "granted")     icon.className = "fa-solid fa-bell text-sm text-orange-500";
  else if (p === "denied") icon.className = "fa-solid fa-bell-slash text-sm text-gray-400";
  else                     icon.className = "fa-regular fa-bell text-sm text-gray-400";
}
function _updateDDStatus() {
  var el = document.getElementById("dd-notif-status");
  if (!el || typeof Notification === "undefined") return;
  el.textContent = ({ granted:"有効", denied:"ブロック", default:"未設定" })[Notification.permission] || "非対応";
}

async function _initFCM() {
  var st = getState();
  if (!st.currentUser || st.isGuestMode) return;
  try {
    var m  = await import("https://www.gstatic.com/firebasejs/11.6.1/firebase-messaging.js");
    var fb = await import("./firebase.js");
    var tk = await m.getToken(m.getMessaging(fb.app), { vapidKey: VAPID_KEY });
    if (tk) await setDoc(doc(db,"artifacts",APP_ROOM_ID,"public","data","fcm_tokens",st.currentUser.uid),
      { token:tk, uid:st.currentUser.uid, updatedAt:serverTimestamp() }, { merge:true });
  } catch (e) { console.warn("FCM:", e.message); }
}

window.addEventListener("load", function() {
  if (typeof Notification !== "undefined") { _updateBellUI(Notification.permission); _updateDDStatus(); }
});