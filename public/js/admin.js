// ============================================================
// admin.js — 管理者パネル・メール送信・ダウンタイム・BAN
// ============================================================
import {
  doc, getDoc, setDoc, addDoc, getDocs, deleteDoc,
  collection, query, where, limit,
  serverTimestamp, Timestamp, onSnapshot,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { db }          from "./firebase.js";
import { APP_ROOM_ID } from "./config.js";
import { getState }    from "./store.js";
import { showToast }   from "./ui.js";

// ── 内部状態 ──
let _moderationTargetUid  = null;
let _moderationTargetName = null;
let _moderationType       = null;
let _scheduledDowntime    = null;
let _downtimeUnsub        = null;

// ============================================================
// 管理者モーダル
// ============================================================
export function openAdminModal() {
  const { isAdmin } = getState();
  const modal = document.getElementById("admin-modal");
  if (!modal) return;
  modal.classList.remove("hidden");
  if (isAdmin) {
    document.getElementById("admin-login-view")?.classList.add("hidden");
    document.getElementById("admin-panel-view")?.classList.remove("hidden");
    const el = document.getElementById("current-app-id-display");
    if (el) el.textContent = APP_ROOM_ID;
    _calcUsage();
    _renderDowntimeStatus();
  } else {
    document.getElementById("admin-login-view")?.classList.remove("hidden");
    document.getElementById("admin-panel-view")?.classList.add("hidden");
  }
}

export function closeAdminModal() {
  document.getElementById("admin-modal")?.classList.add("hidden");
}

window.verifyAdmin = () => {
  const pwd = document.getElementById("admin-password")?.value;
  if (pwd === "orange" || pwd === "admin") {
    document.getElementById("admin-login-view")?.classList.add("hidden");
    document.getElementById("admin-panel-view")?.classList.remove("hidden");
    const el = document.getElementById("current-app-id-display");
    if (el) el.textContent = APP_ROOM_ID;
    showToast("認証成功");
    _calcUsage();
    _renderDowntimeStatus();
  } else {
    showToast("パスワードが違います", "error");
  }
};

document.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && document.activeElement?.id === "admin-password") window.verifyAdmin();
});

async function _calcUsage() {
  const el = document.getElementById("admin-usage-display");
  if (!el) return;
  el.textContent = "計算中…";
  try {
    const snap = await getDocs(query(collection(db, "artifacts", APP_ROOM_ID, "public", "data", "problems"), limit(500)));
    el.textContent = `投稿数: ${snap.size}件`;
  } catch (_) { el.textContent = "取得失敗"; }
}

// ============================================================
// ダウンタイム
// ============================================================
export function setDowntime() {
  const v = document.getElementById("downtime-input")?.value;
  if (!v) { showToast("日時を選択してください", "error"); return; }
  setDoc(
    doc(db, "artifacts", APP_ROOM_ID, "public", "data", "system", "downtime"),
    { scheduledAt: Timestamp.fromDate(new Date(v)), updatedAt: serverTimestamp() }
  ).then(() => { showToast("ダウンタイムを設定しました", "success"); _renderDowntimeStatus(); })
   .catch(e => showToast("設定失敗: " + e.message, "error"));
}

window.clearDowntime = async () => {
  try {
    await setDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", "system", "downtime"),
      { scheduledAt: null, updatedAt: serverTimestamp() });
    _scheduledDowntime = null;
    showToast("ダウンタイムを解除しました", "success");
    _updateDowntimeAlert();
    _renderDowntimeStatus();
  } catch (e) { showToast("解除失敗: " + e.message, "error"); }
};

function _renderDowntimeStatus() {
  const el = document.getElementById("downtime-status-admin");
  if (!el) return;
  if (_scheduledDowntime) {
    el.textContent = `設定中: ${_scheduledDowntime.toDate().toLocaleString()}`;
    el.style.color = "#dc2626";
  } else {
    el.textContent = "現在: 設定なし";
    el.style.color = "#9ca3af";
  }
}

export function setupDowntimeListener() {
  if (_downtimeUnsub) { _downtimeUnsub(); _downtimeUnsub = null; }
  try {
    _downtimeUnsub = onSnapshot(
      doc(db, "artifacts", APP_ROOM_ID, "public", "data", "system", "downtime"),
      (snap) => {
        _scheduledDowntime = snap.exists() ? (snap.data().scheduledAt ?? null) : null;
        _updateDowntimeAlert();
        _renderDowntimeStatus();
      },
      (_err) => {}
    );
  } catch (_) {}
}

function _updateDowntimeAlert() {
  const alertEl  = document.getElementById("downtime-alert");
  const normalEl = document.getElementById("downtime-alert-normal");
  const soonEl   = document.getElementById("downtime-alert-soon");
  if (!alertEl) return;
  if (!_scheduledDowntime) { alertEl.classList.add("hidden"); return; }
  const dt   = _scheduledDowntime.toDate();
  const diff = dt.getTime() - Date.now();
  if (diff <= 0) { alertEl.classList.add("hidden"); return; }
  alertEl.classList.remove("hidden");
  const mm = dt.getMonth() + 1, dd = dt.getDate();
  const hh = String(dt.getHours()).padStart(2, "0"), mn = String(dt.getMinutes()).padStart(2, "0");
  if (diff < 10 * 60 * 1000) {
    normalEl?.classList.add("hidden"); soonEl?.classList.remove("hidden");
    const el = document.getElementById("downtime-msg-soon");
    if (el) el.textContent = `まもなくメンテナンスが ${hh}:${mn} から開始します`;
  } else {
    normalEl?.classList.remove("hidden"); soonEl?.classList.add("hidden");
    const el = document.getElementById("downtime-msg-normal");
    if (el) el.textContent = `メンテナンスは ${mm}月${dd}日 ${hh}:${mn} から開始します。`;
  }
}

export function isDowntimeRestricted() {
  if (!_scheduledDowntime) return false;
  return (_scheduledDowntime.toDate().getTime() - Date.now()) < 600_000;
}

// ============================================================
// 運営メール送信
// ============================================================
export function openAdminMailModal() {
  document.getElementById("admin-mail-modal")?.classList.remove("hidden");
}
export function closeAdminMailModal() {
  document.getElementById("admin-mail-modal")?.classList.add("hidden");
}

window.toggleMailTarget = () => {
  const toAll = document.getElementById("mail-to-all")?.checked;
  document.getElementById("mail-target-input-area")?.classList.toggle("hidden", !!toAll);
};

window.sendAdminMail = async () => {
  const { isAdmin } = getState();
  if (!isAdmin) { showToast("管理者権限が必要です", "error"); return; }
  const toAll        = document.getElementById("mail-to-all")?.checked;
  const targetUid    = document.getElementById("mail-target-uid")?.value.trim();
  const title        = document.getElementById("mail-title")?.value.trim();
  const body         = document.getElementById("mail-body")?.value.trim();
  const requireAgree = document.getElementById("mail-require-agree")?.checked;
  if (!title || !body) { showToast("タイトルと本文を入力してください", "error"); return; }
  if (!toAll && !targetUid) { showToast("宛先を指定してください", "error"); return; }
  if (!confirm(toAll ? "全ユーザーにメッセージを送信しますか？" : "このユーザーにメッセージを送信しますか？")) return;
  const msgData = { title, body, requireAgree: !!requireAgree, timestamp: serverTimestamp(), fromAdmin: true };
  try {
    if (toAll) {
      await addDoc(collection(db, "artifacts", APP_ROOM_ID, "public", "data", "official_broadcast"), msgData);
      showToast("全ユーザーに送信しました", "success");
    } else {
      const snap = await getDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", "users", targetUid));
      if (!snap.exists()) { showToast("このIDのユーザーはいません", "error"); return; }
      await addDoc(collection(db, "artifacts", APP_ROOM_ID, "public", "data", "official_messages", targetUid, "items"), msgData);
      await setDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", "official_unread", targetUid),
        { hasUnread: true, updatedAt: serverTimestamp() }, { merge: true });
      showToast(`${snap.data().displayName ?? targetUid}に送信しました`, "success");
    }
    if (document.getElementById("mail-title")) document.getElementById("mail-title").value = "";
    if (document.getElementById("mail-body"))  document.getElementById("mail-body").value  = "";
    closeAdminMailModal();
  } catch (e) { showToast("送信失敗: " + e.message, "error"); }
};

window.lookupMailTargetUser = async () => {
  const uid = document.getElementById("mail-target-uid")?.value.trim();
  const el  = document.getElementById("mail-target-status");
  if (!uid || !el) return;
  el.textContent = "検索中…"; el.style.color = "#9ca3af";
  try {
    const snap = await getDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", "users", uid));
    el.textContent = snap.exists() ? `✓ ${snap.data().displayName ?? "名前なし"}` : "❌ 見つかりません";
    el.style.color = snap.exists() ? "#16a34a" : "#dc2626";
  } catch (_) { el.textContent = "検索失敗"; }
};

// ============================================================
// モデレーション（BAN・ペナルティー）
// ============================================================
export function openModerationModal(uid, displayName) {
  _moderationTargetUid  = uid;
  _moderationTargetName = displayName;
  _moderationType       = null;
  const modal = document.getElementById("moderation-modal");
  if (!modal) return;
  modal.classList.remove("hidden");
  document.getElementById("moderation-target-name").textContent = displayName ?? "不明";
  document.getElementById("moderation-target-uid").textContent  = "uid: " + uid;
  document.getElementById("penalty-input-area")?.classList.add("hidden");
  document.getElementById("ban-confirm-area")?.classList.add("hidden");
  const execBtn = document.getElementById("moderation-execute-btn");
  if (execBtn) { execBtn.disabled = true; execBtn.textContent = "実行"; }
  ["mod-btn-penalty","mod-btn-ban"].forEach(id => {
    const b = document.getElementById(id);
    if (b) b.className = "w-full py-3 rounded-xl border-2 border-gray-300 bg-white text-gray-600 font-bold text-sm hover:bg-gray-50 transition-colors flex items-center justify-center gap-2";
  });
}

export function closeModerationModal() {
  document.getElementById("moderation-modal")?.classList.add("hidden");
  _moderationTargetUid = _moderationTargetName = _moderationType = null;
}

window.selectModerationType = (type) => {
  _moderationType = type;
  const execBtn = document.getElementById("moderation-execute-btn");
  if (type === "penalty") {
    document.getElementById("mod-btn-penalty")?.setAttribute("class",
      "w-full py-3 rounded-xl border-2 border-orange-400 bg-orange-50 text-orange-700 font-bold text-sm flex items-center justify-center gap-2");
    document.getElementById("mod-btn-ban")?.setAttribute("class",
      "w-full py-3 rounded-xl border-2 border-gray-300 bg-white text-gray-600 font-bold text-sm flex items-center justify-center gap-2");
    document.getElementById("penalty-input-area")?.classList.remove("hidden");
    document.getElementById("ban-confirm-area")?.classList.add("hidden");
    if (execBtn) { execBtn.disabled = false; execBtn.textContent = "ペナルティーを設定"; }
  } else {
    document.getElementById("mod-btn-ban")?.setAttribute("class",
      "w-full py-3 rounded-xl border-2 border-red-400 bg-red-50 text-red-700 font-bold text-sm flex items-center justify-center gap-2");
    document.getElementById("mod-btn-penalty")?.setAttribute("class",
      "w-full py-3 rounded-xl border-2 border-gray-300 bg-white text-gray-600 font-bold text-sm flex items-center justify-center gap-2");
    document.getElementById("ban-confirm-area")?.classList.remove("hidden");
    document.getElementById("penalty-input-area")?.classList.add("hidden");
    if (execBtn) { execBtn.disabled = false; execBtn.textContent = "BANを実行する"; }
  }
};

export async function executeModerationAction() {
  if (!_moderationTargetUid || !_moderationType) return;
  const btn = document.getElementById("moderation-execute-btn");
  if (btn) { btn.disabled = true; btn.textContent = "処理中…"; }
  try {
    const userRef = doc(db, "artifacts", APP_ROOM_ID, "public", "data", "users", _moderationTargetUid);
    if (_moderationType === "penalty") {
      const days  = parseInt(document.getElementById("penalty-days-input")?.value || "7");
      const until = new Date(); until.setDate(until.getDate() + days);
      await setDoc(userRef, { isBanned: false, penaltyUntil: Timestamp.fromDate(until), penaltyDays: days, updatedAt: serverTimestamp() }, { merge: true });
      showToast(`${_moderationTargetName}に${days}日間のペナルティーを設定しました`, "success");
    } else {
      if (!confirm(`本当に${_moderationTargetName}を永久BANしますか？`)) return;
      await setDoc(userRef, { isBanned: true, penaltyUntil: null, penaltyDays: 0, bannedAt: serverTimestamp() }, { merge: true });
      if (document.getElementById("ban-delete-content")?.checked) {
        showToast("投稿・コメントを削除中…", "info");
        const postsSnap = await getDocs(query(
          collection(db, "artifacts", APP_ROOM_ID, "public", "data", "problems"),
          where("authorId", "==", _moderationTargetUid)
        ));
        for (const d of postsSnap.docs) {
          const cmSnap = await getDocs(collection(db, "artifacts", APP_ROOM_ID, "public", "data", `comments_${d.id}`));
          for (const cm of cmSnap.docs) await deleteDoc(cm.ref);
          await deleteDoc(d.ref);
        }
      }
      showToast(`${_moderationTargetName}を永久BANしました`, "success");
    }
    closeModerationModal();
  } catch (e) {
    showToast("処理に失敗しました: " + e.message, "error");
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "実行"; }
  }
}

window.openAdminMailModal      = openAdminMailModal;
window.closeAdminMailModal     = closeAdminMailModal;
window.openModerationModal     = openModerationModal;
window.closeModerationModal    = closeModerationModal;
window.executeModerationAction = executeModerationAction;

// ============================================================
// ★ 公認ユーザー設定 / 解除
// ============================================================

/** 共通: official_messages + 通知履歴に書き込むヘルパー */
async function _sendVerifiedNotice(targetUid, displayName, isGrant) {
  const notifTitle = isGrant
    ? "🎉 公認ユーザーになりました！"
    : "公認ユーザーが解除されました";
  const notifBody = isGrant
    ? "公認ユーザーに認定されました。PDF投稿などの特別機能が利用できます。"
    : "公認ユーザーの認定が解除されました。PDF投稿などの特別機能は利用できなくなります。";
  const msgTitle = isGrant
    ? "🎉 公認ユーザーへの認定のお知らせ"
    : "公認ユーザー認定の解除について";
  const msgBody = isGrant
    ? `${displayName} さん、公認ユーザーに認定されました！\n\n✅ PDF投稿機能が利用可能になりました。\n✅ 公認バッジがプロフィールに表示されます。\n\n引き続き StudyOrange をお楽しみください。`
    : `${displayName} さん、誠に残念ながら公認ユーザーの認定が解除されました。\n\n❌ PDF投稿機能は利用できなくなります。\n❌ 公認バッジの表示も終了します。\n\n詳細については運営までお問い合わせください。`;

  // ベル通知（即時表示）
  await addDoc(
    collection(db, "artifacts", APP_ROOM_ID, "public", "data", "notification_history", targetUid, "items"),
    { type: isGrant ? "verified" : "unverified", title: notifTitle, body: notifBody, isRead: false, timestamp: serverTimestamp() }
  );

  // 運営メッセージ（強制同意モーダル）
  await addDoc(
    collection(db, "artifacts", APP_ROOM_ID, "public", "data", "official_messages", targetUid, "items"),
    { title: msgTitle, body: msgBody, requireAgree: true, fromAdmin: true, timestamp: serverTimestamp() }
  );
  await setDoc(
    doc(db, "artifacts", APP_ROOM_ID, "public", "data", "official_unread", targetUid),
    { hasUnread: true, updatedAt: serverTimestamp() }, { merge: true }
  );
}

/** 公認ユーザーに設定する */
window.setVerifiedUser = async function(targetUid) {
  const { isAdmin } = getState();
  if (!isAdmin) { showToast("管理者権限が必要です", "error"); return; }
  if (!targetUid) { showToast("UIDを入力してください", "error"); return; }

  const snap = await getDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", "users", targetUid)).catch(() => null);
  if (!snap?.exists()) { showToast("ユーザーが見つかりません", "error"); return; }
  const displayName = snap.data().displayName ?? "ユーザー";

  if (!confirm(`「${displayName}」を公認ユーザーに設定しますか？`)) return;

  try {
    await setDoc(
      doc(db, "artifacts", APP_ROOM_ID, "public", "data", "users", targetUid),
      { isVerified: true, verifiedAt: serverTimestamp() }, { merge: true }
    );
    await _sendVerifiedNotice(targetUid, displayName, true);
    showToast(`✅ ${displayName} を公認ユーザーに設定しました`, "success");
  } catch (e) { showToast("設定失敗: " + e.message, "error"); }
};

/** 公認ユーザーを解除する */
window.unsetVerifiedUser = async function(targetUid) {
  const { isAdmin } = getState();
  if (!isAdmin) { showToast("管理者権限が必要です", "error"); return; }
  if (!targetUid) { showToast("UIDを入力してください", "error"); return; }

  const snap = await getDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", "users", targetUid)).catch(() => null);
  if (!snap?.exists()) { showToast("ユーザーが見つかりません", "error"); return; }
  const displayName = snap.data().displayName ?? "ユーザー";

  if (!confirm(`「${displayName}」の公認ユーザーを解除しますか？\nPDF投稿機能が使えなくなります。`)) return;

  try {
    await setDoc(
      doc(db, "artifacts", APP_ROOM_ID, "public", "data", "users", targetUid),
      { isVerified: false, unverifiedAt: serverTimestamp() }, { merge: true }
    );
    await _sendVerifiedNotice(targetUid, displayName, false);
    showToast(`${displayName} の公認ユーザーを解除しました`, "success");
  } catch (e) { showToast("解除失敗: " + e.message, "error"); }
};