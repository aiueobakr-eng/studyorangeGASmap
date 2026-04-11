// ============================================================
// profile.js — プロフィール機能
// ============================================================
import { doc, getDoc, updateDoc, serverTimestamp, Timestamp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { updateProfile } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { db, auth } from "./firebase.js";
import { APP_ROOM_ID } from "./config.js";
import { getState } from "./store.js";
import { showToast } from "./ui.js";

export async function loadProfile(uid) {
  try {
    const snap = await getDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", "users", uid));
    return snap.exists() ? snap.data() : null;
  } catch (e) {
    showToast("プロフィールの読み込みに失敗しました", "error");
    return null;
  }
}

export async function updateDisplayName(newName) {
  const { currentUser } = getState();
  if (!currentUser || !newName.trim()) return;
  try {
    await updateProfile(currentUser, { displayName: newName });
    await updateDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", "users", currentUser.uid), {
      displayName:    newName,
      lastNameChange: serverTimestamp(),
      nameHistory:    [],            // 実運用では arrayUnion で追加
    });
    const nameEl = document.getElementById("current-user-name");
    if (nameEl) nameEl.textContent = newName;
    showToast("表示名を更新しました", "success");
  } catch (e) {
    showToast("更新失敗: " + e.message, "error");
  }
}