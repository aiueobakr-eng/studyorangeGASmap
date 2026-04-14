// ============================================================
// auth.js — 認証ロジック
// ============================================================
import {
  GoogleAuthProvider, signInWithRedirect,
  getRedirectResult, onAuthStateChanged, updateProfile, signOut,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import {
  doc, getDoc, setDoc, serverTimestamp, Timestamp, onSnapshot,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

import { auth, db }               from "./firebase.js";
import { APP_ROOM_ID }            from "./config.js";
import { getState, setState, registerUnsubscribe, unsubscribeAll } from "./store.js";
import { showToast }              from "./ui.js";
import { calculateRemainingDays } from "./utils.js";

const googleProvider = new GoogleAuthProvider();

// ── ユーザーステータスリスナー ──
export function setupUserStatusListener(uid) {
  const unsub = onSnapshot(
    doc(db, "artifacts", APP_ROOM_ID, "public", "data", "users", uid),
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data();
      setState({ isVerifiedUser: data.isVerified === true });
      const penaltyUntil = data.penaltyUntil?.toDate?.() ?? null;
      if (data.isBanned) {
        showToast("このアカウントは利用が停止されています。", "error");
        signOut(auth);
      } else if (penaltyUntil && penaltyUntil > new Date()) {
        showToast(`ペナルティ期間中です。残り${calculateRemainingDays(data.penaltyUntil)}日`, "error");
      }
    }
  );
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

// ── Googleログイン（redirect方式）──
export async function selectGoogleLogin() {
  try {
    await signInWithRedirect(auth, googleProvider);
  } catch (e) {
    showToast("ログイン失敗: " + (e.message || e.code), "error");
  }
}

// ── ゲストモード ──
export function activateGuestMode(callbacks) {
  setState({ isGuestMode: true, isAdmin: false,
    currentUser: { displayName: "ゲスト", uid: "guest-" + Date.now() } });
  const nameEl = document.getElementById("current-user-name");
  if (nameEl) {
    nameEl.textContent = "ログイン";
    nameEl.className = "text-xs font-bold text-white bg-orange-500 px-3 py-1.5 rounded-full cursor-pointer hover:bg-orange-600 transition-colors";
  }
  document.getElementById("admin-gear-btn")?.classList.add("hidden");
  callbacks.onReady();
}

// ── 初回登録 ──
export async function registerNewUser(displayName, callbacks) {
  const { currentUser } = getState();
  if (!currentUser || !displayName) return;
  try {
    await updateProfile(currentUser, { displayName });
    await setDoc(
      doc(db, "artifacts", APP_ROOM_ID, "public", "data", "users", currentUser.uid),
      { displayName, createdAt: serverTimestamp(),
        lastNameChange: serverTimestamp(),
        nameHistory: [{ name: displayName, timestamp: Timestamp.now() }] },
      { merge: true }
    );
    const nameEl = document.getElementById("current-user-name");
    if (nameEl) nameEl.textContent = displayName;
    callbacks?.onSuccess?.();
  } catch (e) { showToast(e.message, "error"); }
}

// ── ログアウト ──
export async function logout() {
  unsubscribeAll();
  setState({ subFollows: [] });
  if (getState().isGuestMode) { location.reload(); return; }
  await signOut(auth);
  location.reload();
}

// ── ログイン済みユーザーのUI反映 ──
async function _applyUser(user, callbacks) {
  setState({ isGuestMode: false, currentUser: user });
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
  const nameEl = document.getElementById("current-user-name");
  if (nameEl) {
    nameEl.textContent = user.displayName ?? "未設定";
    nameEl.className = "text-xs font-bold text-gray-700 bg-gray-100 px-3 py-1.5 rounded-full cursor-pointer hover:bg-gray-200 transition-colors";
  }
  if (user.displayName) {
    callbacks.onLoggedIn(user);
  } else {
    callbacks.onNeedsRegistration();
  }
}

// ── 認証初期化（同期関数 — onAuthStateChangedを即時登録）──
// ★ 非同期にしない：asyncにすると await getRedirectResult の間、
//   onAuthStateChanged が登録されず認証イベントを取り逃す可能性がある
export function initAuth(callbacks) {

  // ① onAuthStateChanged を即時登録（最優先）
  const unsubAuth = onAuthStateChanged(auth, async (user) => {
    if (user) {
      await _applyUser(user, callbacks);
    } else {
      const { isGuestMode } = getState();
      if (isGuestMode) return; // すでにゲスト処理済み
      localStorage.removeItem("studyOrange_cachedUser");
      activateGuestMode(callbacks);
      callbacks.onGuest?.();
    }
  });

  // ② リダイレクト結果は別途処理（onAuthStateChangedを遅らせない）
  // redirect後はonAuthStateChangedが自動で発火するのでここでは補助のみ
  getRedirectResult(auth).then(result => {
    if (result?.user) {
      console.log("[auth] redirect login:", result.user.displayName);
      // onAuthStateChangedが自動で発火するため特別な処理不要
    }
  }).catch(e => {
    if (e.code !== "auth/no-auth-event") {
      console.warn("[auth] getRedirectResult:", e.code);
    }
  });

  return unsubAuth;
}