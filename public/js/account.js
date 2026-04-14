// ============================================================
// account.js — アカウント管理ページ
// ============================================================
import {
  doc, getDoc, setDoc, updateDoc, getDocs,
  collection, query, where, serverTimestamp, Timestamp,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { getAuth, updateProfile } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { db }           from "./firebase.js";
import { APP_ROOM_ID }  from "./config.js";
import { getState }     from "./store.js";
import { showToast }    from "./ui.js";
import { escHtml }      from "./utils.js";

// ── アカウントページを開く ──
export async function openAccountPage() {
  window.history.pushState({ path: "?page=account" }, "", "?page=account");
  const page = document.getElementById("account-page");
  if (!page) return;
  page.classList.remove("hidden");
  page.classList.add("flex");

  const { currentUser } = getState();
  if (!currentUser) return;

  try {
    const uSnap = await getDoc(
      doc(db, "artifacts", APP_ROOM_ID, "public", "data", "users", currentUser.uid)
    );
    const data = uSnap.exists() ? uSnap.data() : {};

    // 自己紹介
    const bioInput = document.getElementById("account-bio-input");
    if (bioInput) {
      bioInput.value = data.bio ?? "";
      document.getElementById("account-bio-counter").textContent =
        (data.bio ?? "").length + " / 300";
    }

    // 名前変更制限チェック
    const lastChange = data.lastNameChange?.toDate?.() ?? null;
    const canChange  = !lastChange || (Date.now() - lastChange.getTime()) > 30 * 24 * 60 * 60 * 1000;
    const warn  = document.getElementById("account-name-warning");
    const input = document.getElementById("account-name-input");
    if (warn && input) {
      if (canChange) {
        warn.textContent = "月に1回まで変更できます。";
        warn.className = "text-xs text-gray-400 mb-3";
        input.disabled = false;
      } else {
        const nextDate = new Date(lastChange.getTime() + 30 * 24 * 60 * 60 * 1000);
        warn.textContent = `次回変更可能日: ${nextDate.toLocaleDateString()}`;
        warn.className = "text-xs text-red-500 mb-3 font-bold";
        input.disabled = true;
      }
    }

    // 名前変更履歴
    const hist = data.nameHistory ?? [];
    const histEl = document.getElementById("account-name-history");
    if (histEl) {
      histEl.innerHTML = hist.length === 0
        ? '<p class="text-gray-300 text-xs">履歴なし</p>'
        : hist.slice(0, 5).map(h =>
            `<div class="flex justify-between py-1 border-b border-gray-50 text-xs">
               <span class="font-bold text-gray-700">${escHtml(h.name)}</span>
               <span class="text-gray-400">${h.timestamp?.toDate ? h.timestamp.toDate().toLocaleString() : "日付不明"}</span>
             </div>`
          ).join("");
    }

    // トグル状態
    _setToggle("name-history-toggle", data.nameHistoryPublic ?? false);
    _setToggle("bio-public-toggle",   data.bioPublic !== false);

    // 学年の読み込み
    const savedGrade = data.preferredGrade ?? "";
    document.querySelectorAll("input[name='account-grade']").forEach(r => {
      r.checked = r.value === savedGrade;
    });
  } catch (_) {}
}

export function closeAccountPage() {
  document.getElementById("account-page")?.classList.add("hidden");
  document.getElementById("account-page")?.classList.remove("flex");
  window.history.pushState({}, "", "/");
}

// ── 名前変更 ──
export async function changeUserNameFromAccount() {
  const newName = document.getElementById("account-name-input")?.value.trim();
  if (!newName || newName.length > 12) {
    showToast("名前は1〜12文字で入力してください", "error"); return;
  }
  const { currentUser } = getState();
  if (!currentUser) return;

  const btn = document.querySelector("#account-page button[onclick*='changeUserNameFromAccount']");
  if (btn) { btn.disabled = true; btn.textContent = "変更中…"; }

  try {
    const userRef = doc(db, "artifacts", APP_ROOM_ID, "public", "data", "users", currentUser.uid);
    const uSnap   = await getDoc(userRef);
    const uData   = uSnap.exists() ? uSnap.data() : {};

    // 重複チェック
    const dupSnap = await getDocs(
      query(
        collection(db, "artifacts", APP_ROOM_ID, "public", "data", "problems"),
        where("authorName", "==", newName)
      )
    );
    if (dupSnap.docs.some(d => d.data().authorId !== currentUser.uid)) {
      showToast("この名前は既に使われています", "error"); return;
    }

    // 既存投稿のauthorName一括更新
    showToast("情報を更新中…", "info");
    const postsSnap = await getDocs(
      query(
        collection(db, "artifacts", APP_ROOM_ID, "public", "data", "problems"),
        where("authorId", "==", currentUser.uid)
      )
    );
    await Promise.all(postsSnap.docs.map(d => updateDoc(d.ref, { authorName: newName })));

    // Firebase Auth プロフィール更新
    const auth = getAuth();
    await updateProfile(auth.currentUser, { displayName: newName });

    // Firestore ユーザードキュメント更新
    const hist = uData.nameHistory ?? [];
    hist.unshift({ name: currentUser.displayName, timestamp: Timestamp.now() });
    await setDoc(userRef, {
      displayName:   newName,
      lastNameChange: serverTimestamp(),
      nameHistory:   hist.slice(0, 5),
    }, { merge: true });

    // ヘッダーに即反映
    const nameEl = document.getElementById("current-user-name");
    if (nameEl) nameEl.textContent = newName;

    showToast("名前を変更しました", "success");
    openAccountPage(); // 画面更新
  } catch (e) {
    showToast("変更失敗: " + e.message, "error");
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "変更する"; }
  }
}

// ── 自己紹介保存 ──
export async function saveAccountBio() {
  const bio = document.getElementById("account-bio-input")?.value.trim() ?? "";
  if (bio.length > 300) { showToast("300文字以内で入力してください", "error"); return; }
  const { currentUser } = getState();
  if (!currentUser) return;
  try {
    await updateDoc(
      doc(db, "artifacts", APP_ROOM_ID, "public", "data", "users", currentUser.uid),
      { bio }
    );
    showToast("自己紹介を保存しました", "success");
  } catch (e) {
    showToast("保存失敗", "error");
  }
}

// ── 名前履歴の公開設定トグル ──
export async function toggleNameHistoryPublic() {
  await _toggleField("nameHistoryPublic", "name-history-toggle");
}

// ── 自己紹介の公開設定トグル ──
export async function toggleBioPublic() {
  await _toggleField("bioPublic", "bio-public-toggle");
}

async function _toggleField(field, toggleId) {
  const { currentUser } = getState();
  if (!currentUser) return;
  const ref  = doc(db, "artifacts", APP_ROOM_ID, "public", "data", "users", currentUser.uid);
  const snap = await getDoc(ref);
  const cur  = snap.exists() ? (snap.data()[field] !== false) : true;
  const next = !cur;
  await updateDoc(ref, { [field]: next });
  _setToggle(toggleId, next);
}

// ── トグルUI更新 ──
function _setToggle(id, value) {
  const btn = document.getElementById(id);
  if (!btn) return;
  // ネイティブcheckboxがある場合（so-swパターン）
  const check = btn.querySelector("input[type='checkbox']");
  if (check) { check.checked = value; return; }
  // ボタントグルパターン（元コードのstyle）
  btn.classList.toggle("bg-orange-500", value);
  btn.classList.toggle("bg-gray-200",   !value);
  const dot = document.getElementById(id + "-dot");
  if (dot) {
    dot.style.transform = value ? "translateX(20px)" : "translateX(0)";
  }
}

// グローバル公開（HTMLのonclick属性から呼ばれる）
export async function saveAccountGrade(grade) {
  const { currentUser } = getState();
  if (!currentUser) return;
  try {
    await updateDoc(
      doc(db, "artifacts", APP_ROOM_ID, "public", "data", "users", currentUser.uid),
      { preferredGrade: grade }
    );
    // localStorageにも保存してtimeline.jsが参照できるようにする
    localStorage.setItem("so_preferred_grade", grade);
    showToast("学年設定を保存しました", "success");
  } catch (e) { showToast("保存失敗", "error"); }
}
window.saveAccountGrade = saveAccountGrade;

window.openAccountPage            = openAccountPage;
window.closeAccountPage           = closeAccountPage;
window.changeUserNameFromAccount  = changeUserNameFromAccount;
window.saveAccountBio             = saveAccountBio;
window.toggleNameHistoryPublic    = toggleNameHistoryPublic;
window.toggleBioPublic            = toggleBioPublic;