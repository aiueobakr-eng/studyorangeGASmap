// ============================================================
// detail.js — 投稿詳細ビューの制御
// ============================================================
import {
  doc, getDoc, setDoc,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { db }                 from "./firebase.js";
import { APP_ROOM_ID }        from "./config.js";
import { getState, setState } from "./store.js";
import { showToast, tryRenderMath, show404View } from "./ui.js";
import { escHtml, formatDate, renderHashtagBadges, splitIntoPages, updatePageSEO } from "./utils.js";
import { initCommentListener, initCommentInput, submitAnswer } from "./comment.js";
import { serverTimestamp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

// ── スタイル注入 ──
(function injectDetailStyles() {
  if (document.getElementById("so-detail-styles")) return;
  const s = document.createElement("style");
  s.id = "so-detail-styles";
  s.textContent = `
    /* ===== iPad: 詳細コンテンツを広く ===== */
    @media (min-width: 700px) {
      #detail-content {
        max-width: 860px;
        padding: 28px 56px;
      }
      #detail-content-text {
        font-size: 1.05rem;
        line-height: 1.85;
      }
    }

    /* ===== スケルトン ===== */
    @keyframes so-shimmer {
      0%   { background-position: -200% 0; }
      100% { background-position:  200% 0; }
    }
    .so-skeleton {
      background: linear-gradient(90deg, #f0f0f0 25%, #e8e8e8 50%, #f0f0f0 75%);
      background-size: 200% 100%;
      animation: so-shimmer 1.4s infinite;
      border-radius: 8px;
      display: block;
    }
    .so-skel-badge { height: 22px; width: 68px; border-radius: 20px; margin-bottom: 18px; }
    .so-skel-title { height: 30px; width: 80%; margin-bottom: 14px; }
    .so-skel-line  { height: 14px; width: 100%; margin-bottom: 10px; }

    /* ===== コメントエリア ===== */
    #detail-answers-section {
      margin-top: 32px;
      background: #f9fafb;
      border-radius: 14px;
      padding: 16px;
    }
    .so-answers-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding-bottom: 10px;
      margin-bottom: 12px;
      border-bottom: 1px solid #e5e7eb;
    }
    .so-answers-title {
      font-size: 0.85rem;
      font-weight: 700;
      color: #666;
    }

    /* ふりがなボタン */
    .so-furigana-btn {
      font-size: 0.75rem;
      font-weight: 700;
      padding: 5px 12px;
      border-radius: 20px;
      border: 1.5px solid #e5e7eb;
      background: #fff;
      color: #555;
      cursor: pointer;
      font-family: inherit;
      transition: all 0.15s;
      display: flex;
      align-items: center;
      gap: 5px;
    }
    .so-furigana-btn:hover { border-color: #f97316; color: #f97316; }
    .so-furigana-btn:disabled { opacity: 0.5; cursor: not-allowed; }

    /* コメント入力 */
    .so-new-comment-area {
      margin-top: 14px;
      padding-top: 14px;
      border-top: 1px solid #e5e7eb;
    }
  `;
  document.head.appendChild(s);
})();

// ── ブラウザ「戻る」対応 ──
window.addEventListener("popstate", () => {
  if (!new URLSearchParams(location.search).get("post")) _hideDetailView();
});

function _hideDetailView() {
  const dv  = document.getElementById("detail-view");
  const fab = document.getElementById("fab-btn");
  if (dv)  { dv.classList.add("hidden"); dv.style.display = "none"; }
  if (fab) fab.style.display = "";
  updatePageSEO(null);
  setState({ currentDetailPostId: null, allCommentsCache: [] });
}

// ── スケルトン ──
function _renderSkeleton() {
  const c = document.getElementById("detail-content");
  if (!c) return;
  c.innerHTML = `
    <div style="padding:8px 0;">
      <span class="so-skeleton so-skel-badge"></span>
      <span class="so-skeleton so-skel-title"></span>
      ${[100,92,100,85,100,70,100,60].map(w =>
        `<span class="so-skeleton so-skel-line" style="width:${w}%"></span>`
      ).join("")}
    </div>`;
}

// ── 投稿詳細を開く ──
export async function openDetail(postId) {
  if (!postId) return;
  window.history.pushState({}, "", "/?post=" + postId);

  const dv  = document.getElementById("detail-view");
  const fab = document.getElementById("fab-btn");
  if (dv)  { dv.scrollTop = 0; dv.classList.remove("hidden"); dv.style.display = "flex"; }
  if (fab) fab.style.display = "none";

  setState({ currentDetailPostId: postId, currentPage: 0 });
  _renderSkeleton();

  const { allPostsCache, isAdmin, currentUser } = getState();
  let post = allPostsCache.find(p => p.id === postId);

  if (!post) {
    try {
      const snap = await getDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId));
      if (snap.exists()) post = { id: snap.id, ...snap.data() };
    } catch (_) {}
  }

  if (!post || (post.isPrivate && post.authorId !== currentUser?.uid && !isAdmin)) {
    show404View();
    return;
  }

  updatePageSEO(post);
  renderDetailContent(post);
  requestAnimationFrame(() => {
    initCommentListener(postId);
    initCommentInput(postId);
  });
}

window.openDetail = openDetail;

// ── 詳細を閉じる ──
export function closeDetail() {
  _hideDetailView();
  window.history.pushState({}, "", "/");
}

window.closeDetail = closeDetail;

// ── コンテンツ描画 ──
export function renderDetailContent(post) {
  const container = document.getElementById("detail-content");
  if (!container) return;

  const { currentPage, isGuestMode } = getState();
  const pages   = splitIntoPages(post.explanation || "");
  const content = pages[currentPage] || "";

  const gradeLabel = { elementary: "小学生", junior: "中学生", high: "高校生" }[post.category] ?? "応用";
  const colorKey   = { elementary: "elem",   junior: "jun",    high: "high"   }[post.category] ?? "univ";
  const gradeColors = {
    elem: "background:#fef9c3;color:#92400e;",
    jun:  "background:#dcfce7;color:#166534;",
    high: "background:#dbeafe;color:#1d4ed8;",
    univ: "background:#f3e8ff;color:#6b21a8;",
  };

  const commentInputHtml = isGuestMode
    ? `<div style="text-align:center;font-size:0.8rem;color:#aaa;padding:12px 0;">
         コメントするには
         <a href="#" onclick="document.getElementById('login-required-modal')?.classList.remove('hidden');return false;"
            style="color:#f97316;font-weight:700;">ログイン</a>が必要です
       </div>`
    : `<div class="so-new-comment-area">
         <textarea id="comment-input" rows="2"
           class="so-cmnt-textarea"
           placeholder="コメントを入力… (@ai でAIと会話、Ctrl+Enterで送信)"></textarea>
         <div class="so-cmnt-toolbar">
           <span class="so-char-count" id="comment-char-count">0 / 500</span>
           <button onclick="submitAnswer('${post.id}')"
             class="so-cmnt-send-btn">
             <i class="fa-regular fa-paper-plane"></i> 送信
           </button>
         </div>
       </div>`;

  container.innerHTML = `
    <div class="mb-6">
      <!-- バッジ・日付 -->
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:16px;flex-wrap:wrap;">
        <span style="font-size:0.72rem;font-weight:700;padding:4px 12px;border-radius:20px;${gradeColors[colorKey]}">${gradeLabel}</span>
        <span style="font-size:0.75rem;color:#bbb;">${formatDate(post.timestamp)}</span>
        <button class="so-furigana-btn" onclick="applyFurigana()">
          <i class="fa-solid fa-language"></i> ふりがな
        </button>
      </div>

      <!-- タイトル -->
      <h1 style="font-size:1.6rem;font-weight:800;color:#111;margin-bottom:20px;line-height:1.35;">
        ${escHtml(post.text)}
      </h1>

      <!-- 本文 -->
      <div id="detail-content-text"
        style="color:#222;line-height:1.75;white-space:pre-wrap;margin-bottom:32px;">
        ${content}
      </div>

      <!-- タグ -->
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;">
        ${renderHashtagBadges(post.tags)}
      </div>

      <!-- コメントセクション -->
      <div id="detail-answers-section" class="no-print">
        <div class="so-answers-header">
          <span class="so-answers-title">コメント</span>
        </div>
        <div id="detail-answers-container">
          <div style="text-align:center;color:#ccc;font-size:0.82rem;padding:20px 0;">
            読み込み中…
          </div>
        </div>
        <div id="private-chat-container"></div>
        ${commentInputHtml}
      </div>
    </div>`;

  tryRenderMath(container);
}

// ── ページ変更 ──
export function changePage(pageNum) {
  setState({ currentPage: pageNum });
  const { allPostsCache, currentDetailPostId } = getState();
  const post = allPostsCache.find(p => p.id === currentDetailPostId);
  if (post) renderDetailContent(post);
  document.getElementById("detail-view")?.scrollTo(0, 0);
}

window.changePage = changePage;

// ── ふりがな（チャンク分割・Firestoreキャッシュ付き） ──
const FURIGANA_GAS   = "https://script.google.com/macros/s/AKfycbyS7Ii1RLQRMqu2xHHnxC6uZzyNcEUhKVgf2K7TU0lLbqTStvbrOKcqi3UWM_T6UC9p/exec";
const CHUNK_SIZE     = 600;
const CACHE_TTL_MS   = 72 * 60 * 60 * 1000; // 72時間

window.applyFurigana = async () => {
  const btn       = document.querySelector(".so-furigana-btn");
  const contentEl = document.getElementById("detail-content-text");
  if (!contentEl) return;

  const originalHTML = contentEl.innerHTML;
  if (!originalHTML.trim()) { showToast("内容がありません", "error"); return; }

  // ふりがなスタイル挿入
  if (!document.getElementById("furigana-style")) {
    const style = document.createElement("style");
    style.id = "furigana-style";
    style.textContent = `
      ruby { display: ruby; }
      rt   { display: ruby-text; font-size: 0.5em; color: #888; line-height: 1; }
      rp   { display: none; }
      @keyframes rubyFlash { 0%,100%{background:transparent} 30%{background:#FEF08A} }
      .ruby-flash { animation: rubyFlash 1.2s ease-out; }`;
    document.head.appendChild(style);
  }

  const { currentDetailPostId } = getState();

  // ★ 72時間キャッシュ確認
  try {
    const cacheSnap = await getDoc(
      doc(db, "artifacts", APP_ROOM_ID, "public", "data", "furigana_cache", currentDetailPostId)
    );
    if (cacheSnap.exists()) {
      const data = cacheSnap.data();
      const age  = Date.now() - (data.timestamp?.toMillis?.() || 0);
      if (age < CACHE_TTL_MS && data.html) {
        contentEl.innerHTML = data.html;
        showToast("ふりがなを表示しました", "success");
        if (btn) { btn.innerHTML = '<i class="fa-solid fa-language"></i> ふりがな済'; btn.disabled = true; }
        return;
      }
    }
  } catch (_) {}

  if (btn) { btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> 変換中…'; btn.disabled = true; }

  // チャンク分割
  const parts  = originalHTML.split(/(?<=<\/(?:p|div|h[1-6]|li|br|span)>)/i);
  const chunks = [];
  let current  = "";
  for (const part of parts) {
    current += part;
    if (current.length >= CHUNK_SIZE) { chunks.push(current); current = ""; }
  }
  if (current) chunks.push(current);

  showToast(`${chunks.length}ブロックに分けて変換します`, "info");

  let processedHTML = originalHTML;
  try {
    for (let i = 0; i < chunks.length; i++) {
      if (btn) btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> ${i + 1}/${chunks.length} 変換中…`;
      try {
        const res  = await fetch(FURIGANA_GAS, {
          method: "POST",
          body:   JSON.stringify({ action: "furigana", text: chunks[i] }),
        });
        const data = await res.json();
        if (data.error) throw new Error(data.message);
        let result = data.result || chunks[i];
        result = result
          .replace(/^```[\w]*/gm, "").replace(/```$/gm, "")
          .replace(/^import\s+.*$/gm, "").replace(/^from\s+.*$/gm, "")
          .trim()
          .replace(/<ruby>/g, '<ruby class="ruby-flash">');
        processedHTML = processedHTML.replace(chunks[i], result);
        contentEl.innerHTML = processedHTML;
      } catch (_) { /* チャンク失敗は無視して続行 */ }
    }

    // ★ Firestoreにキャッシュ保存
    try {
      await setDoc(
        doc(db, "artifacts", APP_ROOM_ID, "public", "data", "furigana_cache", currentDetailPostId),
        { html: processedHTML, timestamp: serverTimestamp(), postId: currentDetailPostId }
      );
    } catch (_) {}

    showToast("ふりがなを付けました", "success");
    if (btn) { btn.innerHTML = '<i class="fa-solid fa-language"></i> ふりがな済'; btn.disabled = true; }
  } catch (e) {
    contentEl.innerHTML = originalHTML;
    showToast("ふりがな失敗: " + e.message, "error");
    if (btn) { btn.innerHTML = '<i class="fa-solid fa-language"></i> ふりがな'; btn.disabled = false; }
  }
};

// submitAnswer をグローバルに公開
window.submitAnswer = submitAnswer;