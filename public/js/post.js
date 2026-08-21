// ============================================================
// post.js — 投稿フォーム・作成ロジック
// ============================================================
import {
  collection, addDoc, serverTimestamp,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { db }           from "./firebase.js";
import { APP_ROOM_ID }  from "./config.js";
import { showToast, tryRenderMath } from "./ui.js";
import { getState } from "./store.js";
import { compressImage } from "./utils.js";

/**
 * 入力されたテキスト内の数式パターン(x^2, 2/1等)を自動でKaTeX形式に変換する
 */
function autoFormatMath(text) {
  if (!text) return "";
  let formatted = text;

  // 1. 指数: x^2 -> $x^{2}$ (英字1文字 + ^ + 数字)
  // すでに $ で囲まれている場合は除外
  formatted = formatted.replace(/(?<!\$)([a-zA-Z])\^(\d+)(?!\$)/g, '$$$1^{$2}$$');

  // 2. 分数: 2/1 -> $\frac{2}{1}$ (数字 + / + 数字)
  // 日付（2023/10/10）などを誤変換しないよう、前後に境界を設ける
  formatted = formatted.replace(/(?<!\$)\b(\d+)\/(\d+)\b(?!\$)/g, '$$\\frac{$1}{$2}$$');

  // 必要に応じて他のパターン（√など）もここに追加可能

  return formatted;
}

/** 投稿フォームを開く */
export function openPostForm() {
  const { isGuestMode } = getState();
  if (isGuestMode) {
    document.getElementById("login-required-modal")?.classList.remove("hidden");
    return;
  }
  document.getElementById("post-form-screen")?.classList.remove("hidden");

  // 前回の下書きがあれば復元
  try {
    const draft = localStorage.getItem("studyOrange_postDraft");
    if (draft) {
      const data = JSON.parse(draft);
      const titleEl = document.getElementById("problem-text");
      const bodyEl  = document.getElementById("explanation-text");
      if (titleEl) titleEl.value     = data.title   || "";
      if (bodyEl)  bodyEl.innerHTML  = data.content  || "";
    }
  } catch (_) {}
}

/** フォームを閉じる */
export function closePostForm() {
  if (confirm("下書きを保存して閉じますか？")) {
    saveDraft();
  }
  document.getElementById("post-form-screen")?.classList.add("hidden");
}

/** 下書き保存 */
export function saveDraft() {
  const title   = document.getElementById("problem-text")?.value;
  const content = document.getElementById("explanation-text")?.innerHTML;
  try {
    localStorage.setItem("studyOrange_postDraft", JSON.stringify({ title, content }));
  } catch (_) {}
}

/** 投稿送信 */
export async function submitPost() {
  const { currentUser, isAdmin } = getState();
  const title   = document.getElementById("problem-text")?.value.trim();
  const content = document.getElementById("explanation-text")?.innerHTML;

  if (!title || !content) {
    showToast("タイトルと内容を入力してください", "error");
    return;
  }

  const btn = document.getElementById("submit-btn");
  if (btn) { btn.disabled = true; btn.textContent = "送信中..."; }

  try {
    await addDoc(
      collection(db, "artifacts", APP_ROOM_ID, "public", "data", "problems"),
      {
        text:        title,
        explanation: content,
        authorId:    currentUser.uid,
        authorUid:   currentUser.uid,
        authorName:  getState().fsDisplayName ?? currentUser.displayName,
        category:    "high",   // デフォルト
        style:       "note",
        likes:       0,
        timestamp:   serverTimestamp(),
        isAdmin:     isAdmin,
      }
    );
    showToast("投稿が完了しました！", "success");
    try { localStorage.removeItem("studyOrange_postDraft"); } catch (_) {}
    document.getElementById("post-form-screen")?.classList.add("hidden");
    location.reload();
  } catch (e) {
    showToast("投稿に失敗しました: " + e.message, "error");
    if (btn) { btn.disabled = false; btn.textContent = "公開する"; }
  }
}

/** 画像選択とGAS経由のアップロード */
export async function handleImageSelect(e) {
  const files = e.target?.files;
  if (!files?.length) return;

  showToast("画像をアップロード中...", "info");
  const { UPLOAD_GAS_URL } = await import("./config.js");

  for (const file of files) {
    const base64 = await compressImage(file);
    try {
      const res  = await fetch(UPLOAD_GAS_URL, {
        method: "POST",
        body:   JSON.stringify({ file: base64, name: file.name }),
      });
      const data = await res.json();
      if (data.url) {
        const imgHtml = `<img src="${data.url}" class="max-w-full rounded-lg my-2">`;
        const bodyEl  = document.getElementById("explanation-text");
        if (bodyEl) bodyEl.innerHTML += imgHtml;
      }
    } catch (err) {
      showToast("アップロード失敗", "error");
    }
  }
}

/** プレビューモードの切り替え */
export function togglePreviewMode() {
  const screen    = document.getElementById("post-form-screen");
  const isPreview = screen?.classList.toggle("preview-mode");

  const wrapper = document.getElementById("editor-slide-wrapper");
  const btn     = document.getElementById("preview-toggle-btn");

  if (isPreview) {
    const title  = document.getElementById("problem-text")?.value.trim() || "（タイトルなし）";
    let contentHtml = document.getElementById("explanation-text")?.innerHTML ?? "";

    // プレビュー表示前に数式を自動整形
    contentHtml = autoFormatMath(contentHtml);

    const preview = document.getElementById("preview-content");
    if (preview) {
      preview.innerHTML = `<h1 class="text-xl font-bold mb-4">${title}</h1><div>${contentHtml}</div>`;
      tryRenderMath(preview);
    }
    if (wrapper) wrapper.style.transform = "translateX(-50%)";
    if (btn)     btn.textContent         = "編集に戻る";
  } else {
    if (wrapper) wrapper.style.transform = "translateX(0)";
    if (btn)     btn.textContent         = "プレビュー";
  }
}

/** 下書きをクリア */
export function clearDraft() {
  try { localStorage.removeItem("studyOrange_postDraft"); } catch (_) {}
  location.reload();
}

export function openPostSettings()  { document.getElementById("post-settings-modal")?.classList.remove("hidden"); }
export function closePostSettings() { document.getElementById("post-settings-modal")?.classList.add("hidden"); }