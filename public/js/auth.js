// ============================================================
// auth.js — 認証ロジック
// ============================================================
import {
  GoogleAuthProvider, signInWithPopup, signInWithRedirect,
  getRedirectResult, onAuthStateChanged, updateProfile, signOut,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import {
  doc, getDoc, setDoc, serverTimestamp, Timestamp, onSnapshot,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

import { auth, db }                 from "./firebase.js";
import { APP_ROOM_ID }              from "./config.js";
import { getState, setState, registerUnsubscribe, unsubscribeAll } from "./store.js";
import { showToast }                from "./ui.js";
import { calculateRemainingDays }   from "./utils.js";

const googleProvider = new GoogleAuthProvider();

// ── ユーザーステータスリスナー ──

export function setupUserStatusListener(uid) {
  const userRef = doc(db, "artifacts", APP_ROOM_ID, "public", "data", "users", uid);
  const unsub = onSnapshot(userRef, (snap) => {
    if (!snap.exists()) return;
    const data = snap.data();
    setState({ isVerifiedUser: data.isVerified === true });

    const penaltyUntil = data.penaltyUntil?.toDate?.() ?? null;
    if (data.isBanned) {
      showToast("このアカウントは利用が停止されています。", "error");
      signOut(auth);
    } else if (penaltyUntil && penaltyUntil > new Date()) {
      const days = calculateRemainingDays(data.penaltyUntil);
      showToast(`ペナルティ期間中です。残り${days}日`, "error");
    }
  });
  registerUnsubscribe("userStatus", unsub);
}

// ── ユーザーステータス取得（1回）──

export async function checkUserStatus(uid) {
  try {
    const snap = await getDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", "users", uid));
    if (!snap.exists()) return { isBanned: false, penaltyUntil: null };
    const d = snap.data();
    return { isBanned: d.isBanned ?? false, penaltyUntil: d.penaltyUntil ?? null };
  } catch (_) {
    return { isBanned: false, penaltyUntil: null };
  }
}

// ── Googleログイン ──

export async function selectGoogleLogin() {
  try {
    const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
    if (isMobile) {
      await signInWithRedirect(auth, googleProvider);
    } else {
      try {
        await signInWithPopup(auth, googleProvider);
        window.location.reload();
      } catch (popupErr) {
        await signInWithRedirect(auth, googleProvider);
      }
    }
  } catch (e) {
    if (e.code !== "auth/popup-closed-by-user" && e.code !== "auth/cancelled-popup-request") {
      showToast("ログイン失敗: " + (e.message || e.code), "error");
    }
  }
}

// ── ゲストモード ──

export function activateGuestMode(callbacks) {
  setState({
    isGuestMode:  true,
    isAdmin:      false,
    currentUser:  { displayName: "ゲスト", uid: "guest-" + Date.now() },
  });

  const nameEl = document.getElementById("current-user-name");
  if (nameEl) {
    nameEl.textContent = "ログイン";
    nameEl.className   = "text-xs font-bold text-white bg-orange-500 px-3 py-1.5 rounded-full cursor-pointer hover:bg-orange-600 transition-colors";
  }
  document.getElementById("admin-gear-btn")?.classList.add("hidden");
  callbacks.onReady();
}

// ── ユーザー名登録（初回）──

export async function registerNewUser(displayName, callbacks) {
  const { currentUser } = getState();
  if (!currentUser || !displayName) return;
  try {
    await updateProfile(currentUser, { displayName });
    await setDoc(
      doc(db, "artifacts", APP_ROOM_ID, "public", "data", "users", currentUser.uid),
      {
        displayName,
        createdAt:      serverTimestamp(),
        lastNameChange: serverTimestamp(),
        nameHistory:    [{ name: displayName, timestamp: Timestamp.now() }],
      },
      { merge: true }
    );
    const nameEl = document.getElementById("current-user-name");
    if (nameEl) nameEl.textContent = displayName;
    if (callbacks?.onSuccess) callbacks.onSuccess();
  } catch (e) {
    showToast(e.message, "error");
  }
}

// ── ログアウト ──

export async function logout() {
  unsubscribeAll();
  setState({ subFollows: [] });
  const { isGuestMode } = getState();
  if (isGuestMode) { location.reload(); return; }
  await signOut(auth);
  location.reload();
}

// ── onAuthStateChanged（初期化）──

export function initAuth(callbacks) {
  getRedirectResult(auth).catch(console.error);

  return onAuthStateChanged(auth, async (user) => {
    const { isGuestMode } = getState();
    if (isGuestMode) return;

    if (user) {
      setState({ currentUser: user });
      try {
        localStorage.setItem("studyOrange_cachedUser",
          JSON.stringify({ uid: user.uid, displayName: user.displayName }));
      } catch (_) {}

      try {
        const result = await user.getIdTokenResult();
        const isAdmin = !!result.claims.admin;
        setState({ isAdmin });
        document.getElementById("admin-gear-btn")?.classList.toggle("hidden", !isAdmin);
      } catch (_) { setState({ isAdmin: false }); }

      if (user.displayName) {
        const nameEl = document.getElementById("current-user-name");
        if (nameEl) {
          nameEl.textContent = user.displayName;
          nameEl.className   = "text-xs font-bold text-gray-700 bg-gray-100 px-3 py-1.5 rounded-full cursor-pointer hover:bg-gray-200 transition-colors";
        }
        callbacks.onLoggedIn(user);
      } else {
        callbacks.onNeedsRegistration();
      }
    } else {
      localStorage.removeItem("studyOrange_cachedUser");
      activateGuestMode(callbacks);
      callbacks.onGuest?.();
    }
  });
}