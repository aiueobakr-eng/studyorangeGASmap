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
import { setupSubFollowListener } from "./subfollow.js"; // New import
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
    const _userSnap = await getDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", "users", user.uid));
    const _fsName = _userSnap.exists() ? _userSnap.data().displayName : null;
    setState({ fsDisplayName: _fsName ?? user.displayName ?? "未設定" });
    window._fsDisplayName = _fsName ?? user.displayName ?? null;
    nameEl.textContent = _fsName ?? user.displayName ?? "未設定";
    nameEl.className = "text-xs font-bold text-gray-700 bg-gray-100 px-3 py-1.5 rounded-full cursor-pointer hover:bg-gray-200 transition-colors";
  }
  if (user.displayName) {
    callbacks.onLoggedIn(user);
  } else {
    callbacks.onNeedsRegistration();
  }
}

// ── 認証初期化 ──────────────────────────────────────────────
// ★ 修正ポイント
//
// 問題1: onAuthStateChanged が null → user の順で2回発火する場合がある
//   → _userApplied フラグで「ログイン済みユーザーを既に処理した」かを管理
//   → null が先に来ても、その後 user が来れば正しく処理される
//   → user を処理した後に null が来ても（トークンリフレッシュ等）無視する
//
// 問題2: _applyUser が非同期のため並走して onLoggedIn が複数回呼ばれる
//   → _applyingUser フラグで排他制御
// ──────────────────────────────────────────────────────────
export function initAuth(callbacks) {

  // ログイン済みユーザーを既に処理したかのフラグ
  let _userApplied  = false;
  // _applyUser の並走防止フラグ
  let _applyingUser = false;

  // ① onAuthStateChanged を即時登録（最優先）
  const unsubAuth = onAuthStateChanged(auth, async (user) => {
    if (user) {
      // ── ログイン済みユーザー ──
      if (_userApplied) {
        // 既に onLoggedIn を呼び済み（トークンリフレッシュ等の再発火）
        // UI再初期化は不要、currentUser だけ静かに更新して終了
        setState({ currentUser: user, isGuestMode: false });
        return;
      }
      if (_applyingUser) return; // 並走防止
      _applyingUser = true;
      _userApplied  = true;
      try {
        await _applyUser(user, callbacks);
        setupSubFollowListener(user.uid); // Setup sub-follow listener
      } finally {
        _applyingUser = false;
      }
    } else {
      // ── 未ログイン ──
      if (_userApplied) {
        // ログイン済みとして処理済みなのに null が来た
        // → logout() が location.reload() するので何もしない
        return;
      }
      const { isGuestMode } = getState();
      if (isGuestMode) return; // 既にゲスト処理済み
      localStorage.removeItem("studyOrange_cachedUser");
      activateGuestMode(callbacks);
      callbacks.onGuest?.();
    }
  });

  // ② リダイレクト結果は別途処理（onAuthStateChanged を遅らせない）
  // redirect後は onAuthStateChanged が自動で発火するため補助のみ
  getRedirectResult(auth).then(result => {
    if (result?.user) {
      console.log("[auth] redirect login:", result.user.displayName);
    }
  }).catch(e => {
    if (e.code !== "auth/no-auth-event") {
      console.warn("[auth] getRedirectResult:", e.code);
    }
  });

  return unsubAuth;
}