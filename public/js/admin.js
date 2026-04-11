cat > ~/skyseed/public/js/admin.js << 'EOF'
// ============================================================
// admin.js — 管理者機能ロジック
// ============================================================
import {
  doc, setDoc, updateDoc, serverTimestamp,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { db }           from "./firebase.js";
import { APP_ROOM_ID }  from "./config.js";
import { getState }     from "./store.js";
import { showToast }    from "./ui.js";

export function openAdminModal() {
  const { isAdmin } = getState();
  if (!isAdmin) { showToast("管理者権限が必要です", "error"); return; }
  document.getElementById("admin-modal")?.classList.remove("hidden");
}

export function closeAdminModal() {
  document.getElementById("admin-modal")?.classList.add("hidden");
}

export async function setDowntime() {
  const dateInput = document.getElementById("downtime-input")?.value;
  if (!dateInput) return;
  try {
    await setDoc(
      doc(db, "artifacts", APP_ROOM_ID, "public", "data", "system_status"),
      { scheduledDowntime: new Date(dateInput), updatedAt: serverTimestamp() },
      { merge: true }
    );
    showToast("ダウンタイムを設定しました", "success");
  } catch (e) {
    showToast("設定失敗: " + e.message, "error");
  }
}

export async function executeModerationAction() {
  const { moderationTargetUid, moderationType } = getState();
  const days = document.getElementById("penalty-days-input")?.value;
  try {
    const userRef = doc(db, "artifacts", APP_ROOM_ID, "public", "data", "users", moderationTargetUid);
    if (moderationType === "penalty") {
      const until = new Date();
      until.setDate(until.getDate() + parseInt(days));
      await updateDoc(userRef, { penaltyUntil: until });
      showToast("ペナルティを適用しました", "success");
    } else if (moderationType === "ban") {
      await updateDoc(userRef, { isBanned: true });
      showToast("BANを適用しました", "success");
    }
    document.getElementById("moderation-modal")?.classList.add("hidden");
  } catch (e) {
    showToast("エラーが発生しました: " + e.message, "error");
  }
}
EOF