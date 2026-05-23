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

// ============================================================
// チャンネルごと通知設定モーダル
// ============================================================
var _NOTIF_CHANNELS = [
  { key: "comment",  label: "コメント",          icon: "fa-comment",          desc: "自分の投稿にコメントがついた時" },
  { key: "reply",    label: "返信",               icon: "fa-reply",            desc: "自分のコメントに返信がついた時" },
  { key: "like",     label: "いいね",             icon: "fa-thumbs-up",        desc: "自分の投稿にいいねがついた時" },
  { key: "follow",   label: "サブフォロー",       icon: "fa-rss",              desc: "誰かにサブフォローされた時" },
  { key: "announce", label: "お知らせ",           icon: "fa-bullhorn",         desc: "運営からのお知らせ" },
  { key: "system",   label: "システム通知",       icon: "fa-bell",             desc: "バン・警告など重要な通知" },
];

function _notifChannelKey(uid, channel) {
  return "so_notif_ch_" + uid + "_" + channel;
}
function _getChannelPref(uid, channel) {
  return localStorage.getItem(_notifChannelKey(uid, channel)) !== "0";
}
function _setChannelPref(uid, channel, val) {
  localStorage.setItem(_notifChannelKey(uid, channel), val ? "1" : "0");
}

window._openNotifSettings = async function() {
  document.getElementById("so-notif-settings-modal")?.remove();
  var st = getState();
  if (st.isGuestMode || !st.currentUser) { showToast("ログインが必要です","info"); return; }
  var uid = st.currentUser.uid;

  // 通知許可チェック
  var permStatus = typeof Notification !== "undefined" ? Notification.permission : "unsupported";
  var permHtml = "";
  if (permStatus === "default") {
    permHtml = `<div style="background:#fff7ed;border:1px solid #fed7aa;border-radius:10px;padding:12px 14px;margin-bottom:16px;display:flex;align-items:center;gap:10px;font-size:.82rem;color:#c2410c;">
      <i class="fa-solid fa-triangle-exclamation"></i>
      <div>通知がまだ許可されていません。<button onclick="window._requestNotifPermission()" style="background:none;border:none;color:#f97316;font-weight:700;cursor:pointer;padding:0;font-family:inherit;">許可する</button></div>
    </div>`;
  } else if (permStatus === "denied") {
    permHtml = `<div style="background:#fef2f2;border:1px solid #fecaca;border-radius:10px;padding:12px 14px;margin-bottom:16px;font-size:.82rem;color:#dc2626;">
      <i class="fa-solid fa-ban"></i> 通知がブロックされています。ブラウザ設定から許可してください。
    </div>`;
  } else if (permStatus === "granted") {
    permHtml = `<div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;padding:10px 14px;margin-bottom:16px;font-size:.82rem;color:#15803d;display:flex;align-items:center;gap:8px;">
      <i class="fa-solid fa-circle-check"></i> 通知が有効です
    </div>`;
  }

  var ov = document.createElement("div");
  ov.id = "so-notif-settings-modal";
  ov.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:10000;display:flex;align-items:flex-end;justify-content:center;";
  ov.innerHTML = `
    <div style="background:#fff;width:100%;max-width:520px;border-radius:20px 20px 0 0;padding:20px;max-height:85vh;overflow-y:auto;">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:16px;">
        <div style="font-size:1rem;font-weight:800;color:#111;display:flex;align-items:center;gap:8px;">
          <i class="fa-solid fa-bell" style="color:#f97316;"></i> 通知設定
        </div>
        <button onclick="document.getElementById('so-notif-settings-modal').remove()"
          style="background:none;border:none;font-size:1.1rem;color:#9ca3af;cursor:pointer;">✕</button>
      </div>
      ${permHtml}
      <div style="font-size:.78rem;font-weight:700;color:#9ca3af;margin-bottom:12px;text-transform:uppercase;letter-spacing:.05em;">チャンネルごとの設定</div>
      ${_NOTIF_CHANNELS.map(function(ch) {
        var on = _getChannelPref(uid, ch.key);
        return `<div style="display:flex;align-items:center;justify-content:space-between;padding:12px 0;border-bottom:1px solid #f3f4f6;">
          <div style="display:flex;align-items:center;gap:12px;flex:1;min-width:0;">
            <div style="width:36px;height:36px;background:#fff7ed;border-radius:10px;display:flex;align-items:center;justify-content:center;flex-shrink:0;">
              <i class="fa-solid ${ch.icon}" style="color:#f97316;font-size:.9rem;"></i>
            </div>
            <div>
              <div style="font-size:.88rem;font-weight:700;color:#111;">${ch.label}</div>
              <div style="font-size:.72rem;color:#9ca3af;">${ch.desc}</div>
            </div>
          </div>
          <label style="position:relative;display:inline-block;width:44px;height:24px;flex-shrink:0;margin-left:12px;">
            <input type="checkbox" id="notif-ch-${ch.key}" ${on?"checked":""} onchange="window._onNotifChannelChange('${uid}','${ch.key}',this.checked)"
              style="opacity:0;width:0;height:0;position:absolute;">
            <span style="position:absolute;inset:0;background:${on?"#f97316":"#d1d5db"};border-radius:24px;transition:.2s;cursor:pointer;"
              id="notif-ch-track-${ch.key}"
              onclick="var cb=document.getElementById('notif-ch-${ch.key}');cb.checked=!cb.checked;cb.dispatchEvent(new Event('change'));"></span>
            <span style="position:absolute;top:3px;left:${on?"22px":"3px"};width:18px;height:18px;background:#fff;border-radius:50%;transition:.2s;pointer-events:none;"
              id="notif-ch-thumb-${ch.key}"></span>
          </label>
        </div>`;
      }).join("")}
      <div style="margin-top:16px;padding:12px;background:#f9fafb;border-radius:10px;font-size:.75rem;color:#9ca3af;line-height:1.6;">
        ※ チャンネルをOFFにしても重要なシステム通知は届く場合があります。
      </div>
    </div>`;
  ov.addEventListener("click", function(e) { if (e.target === ov) ov.remove(); });
  document.body.appendChild(ov);
};

window._onNotifChannelChange = function(uid, channel, val) {
  _setChannelPref(uid, channel, val);
  var track = document.getElementById("notif-ch-track-" + channel);
  var thumb = document.getElementById("notif-ch-thumb-" + channel);
  if (track) track.style.background = val ? "#f97316" : "#d1d5db";
  if (thumb) thumb.style.left = val ? "22px" : "3px";
  showToast((val ? "🔔 " : "🔕 ") + channel + " 通知を" + (val ? "ON" : "OFF") + "にしました", "success");
};

window._requestNotifPermission = async function() {
  var perm = await Notification.requestPermission();
  _updateBellUI(perm);
  _updateDDStatus();
  if (perm === "granted") { await _initFCM(); showToast("🔔 通知を有効にしました","success"); document.getElementById("so-notif-settings-modal")?.remove(); window._openNotifSettings(); }
  else showToast("通知が拒否されました","error");
};

// writeNotification 側でチャンネル設定を参照するヘルパー
window._isNotifChannelEnabled = function(uid, channel) {
  return _getChannelPref(uid, channel);
};