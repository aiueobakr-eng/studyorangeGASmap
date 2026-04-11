// ============================================================
// notification.js — 通知・FCMロジック
// ============================================================
import {
  collection, query, orderBy, onSnapshot,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { db }           from "./firebase.js";
import { APP_ROOM_ID }  from "./config.js";
import { getState }     from "./store.js";
import { showToast }    from "./ui.js";

/** 通知パネルの表示切替 */
export function toggleNotifPanel(e) {
  e?.stopPropagation();
  document.getElementById("notif-panel")?.classList.toggle("hidden");
}

export function closeNotifPanel() {
  document.getElementById("notif-panel")?.classList.add("hidden");
}

/** 運営メッセージの監視 */
export function setupNotificationListener() {
  const { currentUser, isGuestMode } = getState();
  if (isGuestMode || !currentUser) return;

  const q = query(
    collection(db, "artifacts", APP_ROOM_ID, "public", "data",
      "official_messages", currentUser.uid, "items"),
    orderBy("timestamp", "desc")
  );

  onSnapshot(q, (snap) => {
    const items  = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    const unread = items.filter(d => !d.isRead).length;

    const dot = document.getElementById("notif-unread-dot");
    if (dot) dot.classList.toggle("hidden", unread === 0);

    const list = document.getElementById("notif-list");
    if (list) {
      if (!items.length) {
        list.innerHTML = '<p class="text-center text-gray-400 text-xs py-4">通知はありません</p>';
      } else {
        list.innerHTML = items.map(item => `
          <div class="border-b border-gray-100 py-2 text-left">
            <p class="text-xs text-gray-800">${item.message ?? ""}</p>
            <p class="text-xs text-gray-400 mt-1">${item.timestamp?.toDate?.().toLocaleDateString("ja-JP") ?? ""}</p>
          </div>`).join("");
      }
    }
  });
}

/** FCMトークンの取得と初期化（ブラウザ通知用） */
export async function initFCM() {
  console.log("FCM Initializing...");
}