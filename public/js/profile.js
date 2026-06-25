// profile.js — コメント更新なし版
import {
  doc, getDoc, updateDoc, serverTimestamp, arrayUnion,
  collection, query, where, getDocs, writeBatch
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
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

  const uid = currentUser.uid;
  const userRef = doc(db, "artifacts", APP_ROOM_ID, "public", "data", "users", uid);

  // 月1回制限チェック
  const userSnap = await getDoc(userRef);
  if (userSnap.exists()) {
    const lastChange = userSnap.data().lastNameChange;
    if (lastChange) {
      const lastMs = lastChange.toDate ? lastChange.toDate().getTime() : lastChange;
      const diffDays = (Date.now() - lastMs) / (1000 * 60 * 60 * 24);
      if (diffDays < 30) {
        const remaining = Math.ceil(30 - diffDays);
        showToast(`名前変更は月1回までです（あと約${remaining}日）`, "error");
        return;
      }
    }
  }

  const oldName = userSnap.exists() ? (userSnap.data().displayName || "") : "";

  try {
    // 1. Auth プロフィール更新
    await updateProfile(currentUser, { displayName: newName });

    // 2. users ドキュメント更新
    await updateDoc(userRef, {
      displayName:    newName,
      lastNameChange: serverTimestamp(),
      nameHistory:    arrayUnion({
        name:      oldName,
        timestamp: new Date().toISOString(),
      }),
    });

    // 3. 過去の投稿の authorName を一括更新
    const postsRef = collection(db, "artifacts", APP_ROOM_ID, "public", "data", "posts");
    const q = query(postsRef, where("authorUid", "==", uid));
    const snaps = await getDocs(q);

    if (!snaps.empty) {
      const CHUNK = 500;
      const docs = snaps.docs;
      for (let i = 0; i < docs.length; i += CHUNK) {
        const batch = writeBatch(db);
        docs.slice(i, i + CHUNK).forEach(d => {
          batch.update(d.ref, { authorName: newName });
        });
        await batch.commit();
      }
    }

    // 4. localStorageキャッシュ更新
    try {
      const cached = JSON.parse(localStorage.getItem("studyOrange_cachedUser") || "null");
      if (cached && cached.uid === uid) {
        cached.displayName = newName;
        localStorage.setItem("studyOrange_cachedUser", JSON.stringify(cached));
      }
    } catch (_) {}

    // 5. UI即時反映
    const nameEl = document.getElementById("current-user-name");
    if (nameEl) nameEl.textContent = newName;

    showToast("表示名を更新しました", "success");
  } catch (e) {
    showToast("更新失敗: " + e.message, "error");
  }
}