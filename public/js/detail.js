// ============================================================
// detail.js — 投稿詳細ビューの制御
// ============================================================
import {
  doc, getDoc, setDoc,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { db }                 from "./firebase.js";
import { APP_ROOM_ID }        from "./config.js";
import { getState, setState } from "./store.js";
import { showToast, tryRenderMath, show404View } from "./ui.js";
import { escHtml, formatDate, renderHashtagBadges, splitIntoPages, updatePageSEO } from "./utils.js";
import { initCommentListener, initCommentInput, submitAnswer } from "./comment.js";

// ── スタイル注入 ──
(function injectDetailStyles() {
  if (document.getElementById("so-detail-styles")) return;
  const s = document.createElement("style");
  s.id = "so-detail-styles";
  s.textContent = `
    @media (min-width: 700px) {
      #detail-content { max-width: 860px; padding: 28px 56px; }
      #detail-content-text { font-size: 1.05rem; line-height: 1.85; }
    }
    @keyframes so-shimmer {
      0%   { background-position: -200% 0; }
      100% { background-position:  200% 0; }
    }
    .so-skeleton {
      background: linear-gradient(90deg,#f0f0f0 25%,#e8e8e8 50%,#f0f0f0 75%);
      background-size: 200% 100%;
      animation: so-shimmer 1.4s infinite;
      border-radius: 8px; display: block;
    }
    .so-skel-badge { height:22px;width:68px;border-radius:20px;margin-bottom:18px; }
    .so-skel-title { height:30px;width:80%;margin-bottom:14px; }
    .so-skel-line  { height:14px;width:100%;margin-bottom:10px; }

    /* コマンドスタイル（edit.htmlと共通） */
    .so-collapsible-box { background:#FEFCE8;border:1px solid #FDE68A;border-radius:6px;margin:4px 0;overflow:hidden; }
    .so-collapsible-header { cursor:pointer;user-select:none;padding:6px 10px;display:flex;align-items:center;justify-content:space-between;font-weight:700;font-size:0.78rem;color:#B45309;transition:background .2s; }
    .so-collapsible-header:hover { background:rgba(255,255,255,.5); }
    .so-collapsible-content { max-height:0;overflow:hidden;transition:max-height .3s ease-out;background:#fff; }
    .so-collapsible-content.open { max-height:2000px; }
    .so-collapsible-inner { padding:6px 10px;font-size:0.82rem;color:#3E2723;line-height:1.5; }
    .so-collapsible-icon { transition:transform .3s;font-size:.75em; }
    .so-collapsible-icon.open { transform:rotate(180deg); }

    .so-con-box { background:#fff;border:1px solid #ccc;border-radius:6px;padding:14px 18px;margin:14px 0; }
    .so-con-title { font-size:.78rem;font-weight:700;color:#555;margin-bottom:8px;display:flex;align-items:center;gap:6px;border-bottom:1px solid #eee;padding-bottom:6px; }
    .so-con-item { display:flex;align-items:center;gap:7px;padding:5px 4px;cursor:pointer;font-size:.85rem;color:#333;border-bottom:1px dotted #ddd;transition:color .2s; }
    .so-con-item:last-child { border-bottom:none; }
    .so-con-item:hover { color:#FF6F00; }
    .so-con-num { color:#aaa;font-size:.72rem;min-width:18px; }

    .so-an-header { background:linear-gradient(135deg,#1a237e,#7b1fa2);color:#fff;padding:10px 20px;border-radius:4px;margin:20px 0 8px;font-weight:700;font-size:.95rem;display:flex;align-items:center;gap:10px; }
    .so-an-num { background:rgba(255,255,255,.25);font-size:.65rem;font-weight:700;padding:2px 7px;border-radius:4px;flex-shrink:0; }

    .so-ch-wrap { border:2px solid #F5C518;border-radius:10px;padding:18px 14px 13px;margin:18px 0;background:#FFFDE7;position:relative; }
    .so-ch-label { position:absolute;top:-13px;left:14px;background:#F5C518;color:#5a3e00;font-size:.68rem;font-weight:700;padding:2px 10px;border-radius:10px;display:inline-flex;align-items:center;gap:4px; }

    .so-po-wrap { border:1px solid #DDD;border-radius:10px;padding:18px 14px 13px;margin:18px 0;background:#F9F9F9;position:relative; }
    .so-po-label { position:absolute;top:-13px;left:14px;background:#FF8F00;color:#fff;font-size:.68rem;font-weight:700;padding:2px 10px;border-radius:10px;display:inline-flex;align-items:center;gap:4px; }

    .so-st-wrap { margin:14px 0; }
    .so-st-row { display:flex;align-items:flex-start;gap:14px;padding:10px 0 10px 4px;border-bottom:1px dashed #ddd; }
    .so-st-row:last-child { border-bottom:none; }
    .so-st-circle { width:36px;height:36px;min-width:36px;border:2px solid #555;border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center; }
    .so-st-label { font-size:.44rem;font-weight:700;color:#555;line-height:1.1; }
    .so-st-num   { font-size:.78rem;font-weight:700;color:#555;line-height:1; }
    .so-st-content { flex:1;font-size:.85rem;padding-top:7px;line-height:1.55; }

    .so-q-wrap { background:#f5f3ff;border:2px solid #a78bfa;border-radius:12px;padding:20px 16px 16px;margin:20px 0;position:relative;box-shadow:0 4px 10px rgba(124,58,237,.1); }
    .so-q-label { position:absolute;top:-14px;left:16px;background:linear-gradient(135deg,#8b5cf6,#6d28d9);color:#fff;font-size:.75rem;font-weight:700;padding:3px 12px;border-radius:20px;display:inline-flex;align-items:center;gap:5px; }

    .so-url-preview { display:block;margin:6px 0;border:2px solid #3B82F6;border-radius:12px;overflow:hidden;cursor:pointer;transition:all .2s;background:#EFF6FF;text-decoration:none; }
    .so-url-preview:hover { border-color:#1D4ED8;box-shadow:0 2px 8px rgba(59,130,246,.3);transform:translateY(-1px); }
    .so-url-preview-inner { padding:8px 12px; }
    .so-url-preview-title { font-size:.82rem;font-weight:700;color:#1D4ED8; }

    #detail-answers-section { margin-top:32px;background:#f9fafb;border-radius:14px;padding:16px; }
    .so-answers-header { display:flex;justify-content:space-between;align-items:center;padding-bottom:10px;margin-bottom:12px;border-bottom:1px solid #e5e7eb; }
    .so-answers-title { font-size:.85rem;font-weight:700;color:#666; }
    .so-furigana-btn { font-size:.75rem;font-weight:700;padding:5px 12px;border-radius:20px;border:1.5px solid #e5e7eb;background:#fff;color:#555;cursor:pointer;font-family:inherit;transition:all .15s;display:flex;align-items:center;gap:5px; }
    .so-furigana-btn:hover { border-color:#f97316;color:#f97316; }
    .so-furigana-btn:disabled { opacity:.5;cursor:not-allowed; }
    .so-new-comment-area { margin-top:14px;padding-top:14px;border-top:1px solid #e5e7eb; }
    .so-cmnt-send-btn { background:#2563eb;color:#fff;border:none;border-radius:10px;padding:8px 18px;font-size:.82rem;font-weight:700;font-family:inherit;cursor:pointer;transition:background .15s; }
    .so-cmnt-send-btn:hover { background:#1d4ed8; }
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
  updatePageSEO?.(null);
  setState({ currentDetailPostId: null, allCommentsCache: [] });
}

// ── スケルトン ──
function _renderSkeleton() {
  const c = document.getElementById("detail-content");
  if (!c) return;
  c.innerHTML = `<div style="padding:8px 0;">
    <span class="so-skeleton so-skel-badge"></span>
    <span class="so-skeleton so-skel-title"></span>
    ${[100,92,100,85,100,70,100,60].map(w =>
      `<span class="so-skeleton so-skel-line" style="width:${w}%"></span>`
    ).join("")}
  </div>`;
}

// ── ★★★ 削除ボタンをドロップダウンに動的追加 ★★★ ──
// オーナーか admin のときだけ「削除」ボタンを表示する。
// renderDetailContent から呼ばれるので、ページ遷移のたびに更新される。
function _updateDeleteButton(post) {
  const dropdown = document.getElementById("detail-menu-dropdown");
  if (!dropdown) return;

  // 既存の削除ボタンを除去してから再追加（二重追加防止）
  document.getElementById("detail-delete-btn")?.remove();

  const { currentUser, isAdmin } = getState();
  const isOwner = currentUser && post.authorId === currentUser.uid;
  if (!isOwner && !isAdmin) return;  // 権限なし → 追加しない

  const btn = document.createElement("button");
  btn.id = "detail-delete-btn";
  btn.style.cssText = [
    "width:100%", "text-align:left", "padding:12px 16px",
    "font-size:.85rem", "font-weight:700", "color:#ef4444",
    "background:none", "border:none", "border-top:1px solid #f5f5f5",
    "cursor:pointer", "display:flex", "align-items:center",
    "gap:8px", "font-family:inherit",
  ].join(";");
  btn.innerHTML = '<i class="fa-solid fa-trash"></i> この投稿を削除';
  btn.onclick = () => {
    document.getElementById("detail-menu-dropdown")?.classList.add("hidden");
    window.deleteDetailPost(post.id);
  };
  dropdown.appendChild(btn);
}

// ── ★★★ 投稿削除（詳細ビューから） ★★★ ──
// Firestoreの削除 + Drive画像削除を window.deletePostWithImages に委譲する。
// main.js で定義されているグローバル関数を呼ぶだけなので、
// このファイル単体に firebase の deleteDoc を追加する必要はない。
window.deleteDetailPost = async function(postId) {
  if (!postId) return;
  if (!confirm("この投稿を完全に削除しますか？\n※添付画像も削除されます。この操作は取り消せません。")) return;

  const btn = document.getElementById("detail-delete-btn");
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> 削除中…'; }

  try {
    // main.js で定義: Firestore削除 + Drive画像削除（fire and forget）
    if (typeof window.deletePostWithImages === "function") {
      await window.deletePostWithImages(postId);
    } else {
      // フォールバック: main.js が読み込まれていない場合（通常は起きない）
      const { deleteDoc, doc: firestoreDoc } = await import(
        "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js"
      );
      await deleteDoc(firestoreDoc(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId));
    }

    showToast("投稿を削除しました", "success");
    closeDetail();

    // タイムラインをリフレッシュ（renderTimeline がグローバルに公開されている）
    if (typeof window.renderTimeline === "function") window.renderTimeline();

  } catch(e) {
    showToast("削除に失敗しました: " + e.message, "error");
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-trash"></i> この投稿を削除'; }
  }
};

// ── 投稿詳細を開く ──
export async function openDetail(postId) {
  if (!postId) return;
  const urlParams       = new URLSearchParams(location.search);
  const targetCommentId = urlParams.get("comment") ?? null;

  window.history.pushState({}, "", `/?post=${postId}${targetCommentId ? `&comment=${targetCommentId}` : ""}`);

  const dv  = document.getElementById("detail-view");
  const fab = document.getElementById("fab-btn");
  if (dv)  { dv.scrollTop = 0; dv.classList.remove("hidden"); dv.style.display = "flex"; }
  if (fab) fab.style.display = "none";

  setState({ currentDetailPostId: postId, currentPage: 0 });
  _renderSkeleton();

  const { allPostsCache, isAdmin, currentUser } = getState();
  let post = allPostsCache?.find(p => p.id === postId);
  if (!post) {
    try {
      const snap = await getDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId));
      if (snap.exists()) post = { id: snap.id, ...snap.data() };
    } catch (_) {}
  }

  if (!post || (post.isPrivate && post.authorId !== currentUser?.uid && !isAdmin)) {
    show404View?.(); return;
  }

  updatePageSEO?.(post);
  window._detailPostId = postId; // 通報モーダル・削除用
  renderDetailContent(post);
  requestAnimationFrame(() => {
    initCommentListener(postId, targetCommentId);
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

// ── コマンドを処理してHTMLに変換 ──
function _processCommands(html, post) {
  if (!html) return "";
  let content = html;

  // CON目次のラベルを事前収集
  const conLabels = {};
  const conMatch = content.match(/\{\{CON\|([^}]*)\}\}/);
  if (conMatch) {
    conMatch[1].split(",").forEach((lbl, i) => {
      const t = lbl.trim();
      if (t) conLabels[i + 1] = t;
    });
  }

  // ── PDF URL をブラウザ表示用に変換 ──
  function _toPdfViewUrl(url) {
    if (!url) return url;
    const dlMatch = url.match(/drive\.google\.com\/uc\?.*?id=([a-zA-Z0-9_-]+)/);
    if (dlMatch) return `https://drive.google.com/file/d/${dlMatch[1]}/preview`;
    const viewMatch = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (viewMatch) return `https://drive.google.com/file/d/${viewMatch[1]}/preview`;
    return url;
  }

  // ── PDF表示 ──
  const pdfUrls = post.pdfUrls ?? (post.pdfUrl ? [{ url: post.pdfUrl, filename: post.pdfFilename ?? "添付PDF" }] : []);

  content = content.replace(/\{\{pdf:(\d+)\}\}/g, (_, numStr) => {
    const idx = parseInt(numStr) - 1;
    const pdf = pdfUrls[idx];
    if (!pdf) return "";
    const previewUrl2 = _toPdfViewUrl(pdf.url);
    return `<a href="${previewUrl2}" target="_blank" style="display:flex;align-items:center;gap:12px;padding:14px 16px;background:#fff;border:1px solid #e5e7eb;border-radius:12px;text-decoration:none;margin:8px 0;transition:background .15s;" onmouseover="this.style.background='#fff1f2'" onmouseout="this.style.background='#fff'">
        <div style="width:44px;height:44px;background:#fee2e2;color:#ef4444;border-radius:10px;display:flex;align-items:center;justify-content:center;font-size:1.4rem;flex-shrink:0;">
          <i class="fa-solid fa-file-pdf"></i>
        </div>
        <div style="flex:1;min-width:0;">
          <div style="font-size:.88rem;font-weight:700;color:#374151;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escHtml(pdf.filename)}</div>
          <div style="font-size:.72rem;color:#9ca3af;margin-top:3px;">タップしてプレビュー表示</div>
        </div>
        <i class="fa-solid fa-arrow-up-right-from-square" style="color:#d1d5db;font-size:.85rem;flex-shrink:0;"></i>
      </a>`;
  });

  content = content.replace(/\{\{pdf\}\}/g, () => {
    if (pdfUrls.length > 0) {
      const items = pdfUrls.map(pdf => {
        const pv = _toPdfViewUrl(pdf.url);
        return `<a href="${pv}" target="_blank"
          style="display:flex;align-items:center;gap:10px;padding:12px;background:#fff;border:1px solid #f0f0f0;border-radius:10px;text-decoration:none;margin-bottom:8px;transition:background .15s;"
          onmouseover="this.style.background='#fff1f2'" onmouseout="this.style.background='#fff'">
          <div style="width:36px;height:36px;background:#fee2e2;color:#ef4444;border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:1.1rem;flex-shrink:0;">
            <i class="fa-solid fa-file-pdf"></i>
          </div>
          <span style="font-size:.82rem;font-weight:600;color:#374151;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escHtml(pdf.filename)}</span>
          <i class="fa-solid fa-arrow-up-right-from-square" style="color:#d1d5db;font-size:.75rem;flex-shrink:0;"></i>
        </a>`;
      }).join("");
      return `<div style="background:#fff;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden;margin:16px 0;">
        <div style="background:#fff1f2;padding:12px 16px;display:flex;justify-content:space-between;align-items:center;cursor:pointer;font-weight:700;color:#b91c1c;"
          onclick="this.nextElementSibling.style.display=this.nextElementSibling.style.display==='none'?'block':'none'">
          <span><i class="fa-solid fa-folder-open"></i> 添付PDF（${pdfUrls.length}件）</span>
          <i class="fa-solid fa-chevron-down" style="font-size:.8rem;"></i>
        </div>
        <div style="padding:12px;display:none;">${items}</div>
      </div>`;
    }
    return `<div style="margin:16px 0;padding:16px;border:2px dashed #fca5a5;background:#fff1f2;text-align:center;border-radius:12px;color:#dc2626;font-weight:700;">
      <i class="fa-solid fa-file-pdf" style="font-size:1.5rem;margin-bottom:8px;display:block;"></i>PDFは公開後にここに表示されます</div>`;
  });

  // ── 画像表示 ──
  const images = post.images ?? [];
  const usedImageIndices = new Set();
  content = content.replace(/\{\{image:(\d+)(?::size:(\d+))?\}\}/g, (_, numStr, sizeStr) => {
    const idx  = parseInt(numStr) - 1;
    const size = sizeStr ? parseInt(sizeStr) : 3;
    const img  = images[idx];
    if (!img) return "";
    usedImageIndices.add(idx);
    const src = typeof img === "string" ? img : img.src;
    const maxW = [20, 40, 60, 80, 100][Math.min(size - 1, 4)];
    return `<img src="${src}" style="max-width:${maxW}%;height:auto;border-radius:8px;margin:8px 0;border:1px solid #f0f0f0;display:block;cursor:zoom-in;"
      onclick="window._openImageModal('${src}')" loading="lazy">`;
  });

  const unusedImages = images.filter((_, i) => !usedImageIndices.has(i));
  if (unusedImages.length > 0) {
    content += unusedImages.map(img => {
      const src = typeof img === "string" ? img : img.src;
      return `<img src="${src}" style="max-width:100%;height:auto;border-radius:8px;margin:8px 0;border:1px solid #f0f0f0;display:block;cursor:zoom-in;"
        onclick="window._openImageModal('${src}')" loading="lazy">`;
    }).join("");
  }

  // ── アイコン（キャラクター吹き出し）──
  const iconFolders  = post.iconFolders  ?? [];
  const iconSettings = post.iconSettings ?? { showBubble: true, showName: true };
  content = content.replace(/\{\{icon(\d+)\.(\d+)\}\}([\s\S]*?)(?=<br>|<\/div>|<div|\{\{icon|$)/g,
    (_, folderIdStr, imgIdxStr, speechText) => {
      const fId    = parseInt(folderIdStr);
      const iIdx   = parseInt(imgIdxStr);
      const folder = iconFolders.find(f => f.id === fId);
      const imgSrc = folder?.images?.[iIdx]
        ?? "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='40' height='40'><circle cx='20' cy='20' r='20' fill='%23ccc'/></svg>";
      const charName   = folder?.name ?? `キャラ${fId}`;
      const cleanSpeech = speechText.replace(/^<br>|<br>$/g, "").trim();
      const nameHtml   = iconSettings.showName
        ? `<span style="font-size:.6rem;color:#888;margin-top:4px;display:block;text-align:center;max-width:64px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:700;">${escHtml(charName)}</span>`
        : "";
      const bubbleHtml = iconSettings.showBubble
        ? `<div style="background:#f3f4f6;padding:12px 14px;border-radius:16px 16px 16px 4px;font-size:.88rem;line-height:1.6;max-width:80%;word-break:break-word;box-shadow:0 1px 3px rgba(0,0,0,.08);">${cleanSpeech}</div>`
        : `<div style="font-size:.88rem;line-height:1.6;word-break:break-word;">${cleanSpeech}</div>`;
      return `<div style="display:flex;gap:12px;margin:16px 0;align-items:flex-start;">
        <div style="flex-shrink:0;display:flex;flex-direction:column;align-items:center;">
          <img src="${imgSrc}" style="width:56px;height:56px;border-radius:50%;object-fit:cover;border:2px solid #e5e7eb;box-shadow:0 1px 4px rgba(0,0,0,.1);" alt="${escHtml(charName)}">
          ${nameHtml}
        </div>
        ${bubbleHtml}
      </div>`;
    }
  );

  // ── 画像モーダル（未定義なら追加）──
  if (!document.getElementById("so-img-modal")) {
    const modal = document.createElement("div");
    modal.id = "so-img-modal";
    modal.style.cssText = "display:none;position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.9);align-items:center;justify-content:center;cursor:pointer;";
    modal.onclick = () => { modal.style.display = "none"; document.body.style.overflow = ""; };
    modal.innerHTML = '<img id="so-img-modal-img" style="max-width:95vw;max-height:90vh;border-radius:8px;object-fit:contain;">';
    document.body.appendChild(modal);
  }

  // URL プレビュー
  content = content.replace(/\{\{url_preview:([^}]+)\}\}/g, (_, postId) => {
    const p = getState().allPostsCache?.find(x => x.id === postId);
    if (p) return `<a class="so-url-preview" href="/?post=${postId}" onclick="event.preventDefault();openDetail('${postId}')"><div class="so-url-preview-inner"><div class="so-url-preview-title">${escHtml(p.text)}</div></div></a>`;
    return `<div style="border:2px solid #3B82F6;border-radius:8px;padding:8px 12px;margin:6px 0;background:#EFF6FF;font-size:.8rem;color:#1D4ED8;">🔗 投稿リンク</div>`;
  });

  // YouTube
  const ytRegex = /(?:https?:\/\/)?(?:www\.)?(?:youtube\.com\/(?:watch\?.*v=|embed\/|v\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})[^\s<]*/gi;
  content = content.replace(ytRegex, (_, id) =>
    `<div style="max-width:480px;margin:16px auto;"><div style="position:relative;padding-bottom:56.25%;height:0;"><iframe style="position:absolute;top:0;left:0;width:100%;height:100%;border-radius:8px;" src="https://www.youtube.com/embed/${id}" frameborder="0" allowfullscreen></iframe></div></div>`
  );

  // 転送リンク
  content = content.replace(/\{\{転送元([a-zA-Z0-9_]+):([^}]+)\}\}/g, (_, id, txt) =>
    `<span onclick="window._scrollToTarget('target-${id}')" style="color:#2563eb;font-weight:700;text-decoration:underline;cursor:pointer;">${txt.trim()}</span>`
  );
  content = content.replace(/\{\{転送先([a-zA-Z0-9_]+):([^}]+)\}\}/g, (_, id, txt) =>
    `<span id="target-${id}" style="font-weight:700;">${txt.trim()}</span>`
  );

  // 折り畳み
  content = content.replace(/\{\{▲([^|]+)\|([^}]+)\}\}/g, (_, title, body) =>
    `<div class="so-collapsible-box">
      <div class="so-collapsible-header" onclick="this.nextElementSibling.classList.toggle('open');this.querySelector('.so-collapsible-icon').classList.toggle('open')">
        <span>${title.trim()}</span>
        <i class="fa-solid fa-chevron-down so-collapsible-icon"></i>
      </div>
      <div class="so-collapsible-content"><div class="so-collapsible-inner">${body.trim()}</div></div>
    </div>`
  );

  // 目次
  content = content.replace(/\{\{CON\|([^}]*)\}\}/g, (_, items) => {
    const labels = items.split(",").map(s => s.trim()).filter(Boolean);
    const rows = labels.map((label, i) =>
      `<div class="so-con-item" onclick="window._scrollToAnchor(${i+1})">
        <span style="color:#333;font-size:.72rem;">▶</span>
        <span class="so-con-num">${i+1}</span>
        <span>${label}</span>
      </div>`
    ).join("");
    return `<div class="so-con-box"><div class="so-con-title"><i class="fa-regular fa-file-lines"></i> Contents</div>${rows}</div>`;
  });

  // セクション見出し
  content = content.replace(/\{\{AN(\d+)\}\}/g, (_, num) => {
    const n = parseInt(num);
    const label = conLabels[n] || `セクション${n}`;
    return `<div class="so-an-header" id="an-anchor-${n}"><span class="so-an-num">${n}</span><span>${label}</span></div>`;
  });

  // チェックボックス
  content = content.replace(/\{\{CH\|([\s\S]*?)\}\}/g, (_, body) =>
    `<div class="so-ch-wrap">
      <span class="so-ch-label"><span style="font-size:.9rem;color:#27ae60;">✓</span> check</span>
      <div style="font-size:.85rem;line-height:1.65;color:#333;margin-top:4px;">${body.trim()}</div>
    </div>`
  );

  // ポイント
  content = content.replace(/\{\{PO\|([\s\S]*?)\}\}/g, (_, body) =>
    `<div class="so-po-wrap">
      <span class="so-po-label"><i class="fa-solid fa-lightbulb"></i> points</span>
      <div style="font-size:.85rem;line-height:1.65;color:#333;margin-top:4px;">${body.trim()}</div>
    </div>`
  );

  // STEP
  content = content.replace(/\{\{ST\|([^}]*)\}\}/g, (_, items) => {
    const steps = items.split(",").map(s => s.trim()).filter(Boolean);
    return `<div class="so-st-wrap">${steps.map((step, i) =>
      `<div class="so-st-row">
        <div class="so-st-circle"><span class="so-st-label">STEP</span><span class="so-st-num">${i+1}</span></div>
        <div class="so-st-content">${step}</div>
      </div>`
    ).join("")}</div>`;
  });

  // 問題タグ
  content = content.replace(/\{\{[qQ]\|([\s\S]*?)\}\}/g, (_, body) =>
    `<div class="so-q-wrap">
      <span class="so-q-label"><i class="fa-solid fa-book-open-reader"></i> 問題</span>
      <div style="font-size:.9rem;line-height:1.7;color:#333;margin-top:4px;">${body.trim()}</div>
    </div>`
  );

  // ページ区切りタグを除去（表示不要）
  content = content.replace(/\{\{page\d*\}\}/gi, '<hr style="border:none;border-top:1px dashed #ddd;margin:16px 0;">');

  return content;
}

// 画像モーダル
window._openImageModal = (src) => {
  const modal = document.getElementById("so-img-modal");
  const img   = document.getElementById("so-img-modal-img");
  if (!modal || !img) return;
  img.src = src;
  modal.style.display = "flex";
  document.body.style.overflow = "hidden";
};

// スクロールヘルパー
window._scrollToTarget = (id) => {
  const el = document.getElementById(id);
  const dv = document.getElementById("detail-view");
  if (el && dv) { dv.scrollTo({ top: Math.max(0, el.offsetTop - 60), behavior: "smooth" }); }
};
window._scrollToAnchor = (n) => {
  const el = document.getElementById(`an-anchor-${n}`);
  const dv = document.getElementById("detail-view");
  if (el && dv) { dv.scrollTo({ top: Math.max(0, el.offsetTop - 60), behavior: "smooth" }); }
};

// ── コンテンツ描画 ──
export function renderDetailContent(post) {
  const container = document.getElementById("detail-content");
  if (!container) return;

  const { currentPage, isGuestMode } = getState();
  const pages   = splitIntoPages?.(post.explanation || "") ?? [post.explanation ?? ""];
  const raw     = pages[currentPage] ?? "";
  const content = _processCommands(raw, post);

  const gradeLabel = { elementary:"小学生", junior:"中学生", high:"高校生" }[post.category] ?? "応用";
  const colorKey   = { elementary:"elem",   junior:"jun",    high:"high"   }[post.category] ?? "univ";
  const gradeColors = {
    elem: "background:#fef9c3;color:#92400e;",
    jun:  "background:#dcfce7;color:#166534;",
    high: "background:#dbeafe;color:#1d4ed8;",
    univ: "background:#f3e8ff;color:#6b21a8;",
  };

  const editedHtml = post.isEdited && post.editedAt
    ? `<span style="font-size:.72rem;color:#bbb;margin-left:8px;">
        <i class="fa-solid fa-pencil" style="font-size:.65rem;"></i> ${formatDate?.(post.editedAt) ?? ""}に更新
       </span>`
    : "";

  const commentInputHtml = isGuestMode
    ? `<div style="text-align:center;font-size:.8rem;color:#aaa;padding:12px 0;">
         コメントするには
         <a href="#" onclick="document.getElementById('login-required-modal')?.classList.remove('hidden');return false;"
           style="color:#f97316;font-weight:700;">ログイン</a>が必要です
       </div>`
    : `<div class="so-new-comment-area">
         <textarea id="comment-input" rows="2" class="so-cmnt-textarea"
           placeholder="コメントを入力… (@ai でAIと会話、Ctrl+Enterで送信)"></textarea>
         <div class="so-cmnt-toolbar">
           <span class="so-char-count" id="comment-char-count">0 / 500</span>
           <button onclick="submitAnswer('${post.id}')" class="so-cmnt-send-btn">
             <i class="fa-regular fa-paper-plane"></i> 送信
           </button>
         </div>
       </div>`;

  container.innerHTML = `
    <div class="mb-6">
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:12px;flex-wrap:wrap;">
        <span style="font-size:.72rem;font-weight:700;padding:4px 12px;border-radius:20px;${gradeColors[colorKey]}">${gradeLabel}</span>
        <span style="font-size:.75rem;color:#bbb;">${formatDate?.(post.timestamp) ?? ""}</span>
        ${editedHtml}
      </div>
      <div style="display:flex;align-items:center;gap:6px;margin-bottom:14px;cursor:pointer;"
        onclick="window.location.href='mypage.html?uid=${post.authorId}'">
        <i class="fa-solid fa-circle-user" style="color:#ddd;font-size:1rem;"></i>
        <span style="font-size:.78rem;font-weight:700;color:#888;text-decoration:underline;text-decoration-color:#ddd;">${escHtml(post.authorName ?? "不明なユーザー")}</span>
        ${post.isAdmin ? '<i class="fa-solid fa-circle-check" style="color:#3b82f6;font-size:.75rem;"></i>' : ""}
        <i class="fa-solid fa-chevron-right" style="font-size:.6rem;color:#ccc;margin-left:2px;"></i>
      </div>
      <h1 style="font-size:1.6rem;font-weight:800;color:#111;margin-bottom:12px;line-height:1.35;">
        ${escHtml(post.text)}
      </h1>
      <div style="height:1px;background:#f0f0f0;margin-bottom:16px;"></div>
      <div id="detail-content-text"
        style="color:#222;line-height:1.75;margin-bottom:32px;margin-top:0;">
        ${content.trim()}
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;">
        ${renderHashtagBadges?.(post.tags) ?? ""}
      </div>
      <div id="detail-author-card-wrap" style="margin-bottom:24px;"></div>
      <div id="detail-answers-section" class="no-print">
        <div class="so-answers-header">
          <span class="so-answers-title">コメント</span>
        </div>
        <div id="detail-answers-container">
          <div style="text-align:center;color:#ccc;font-size:.82rem;padding:20px 0;">読み込み中…</div>
        </div>
        <div id="private-chat-container"></div>
        ${commentInputHtml}
      </div>
    </div>`;

  tryRenderMath?.(container);
  _appendAuthorCard(post);

  // ★★★ 削除ボタンをドロップダウンに追加（オーナー/admin のみ）★★★
  _updateDeleteButton(post);
}

// ── 自己紹介カード + 共有ボタン ──
function _appendAuthorCard(post) {
  const placeholder = document.getElementById("detail-author-card-wrap");
  if (!placeholder) return;
  placeholder.innerHTML = "";

  const shareRow = document.createElement("div");
  shareRow.style.cssText = "display:flex;align-items:center;gap:10px;margin-bottom:16px;padding-top:16px;border-top:1px solid #f0f0f0;";
  const shareBtn = document.createElement("button");
  shareBtn.style.cssText = "display:flex;align-items:center;gap:6px;padding:8px 16px;border-radius:20px;background:#f3f4f6;color:#555;border:none;cursor:pointer;font-size:.82rem;font-weight:700;font-family:inherit;";
  shareBtn.innerHTML = '<i class="fa-solid fa-arrow-up-from-bracket"></i> この投稿を共有';
  shareBtn.onclick = function() { window._doSharePost(); };
  shareRow.appendChild(shareBtn);
  placeholder.appendChild(shareRow);

  const card = document.createElement("div");
  card.id = "detail-author-card";
  card.style.cssText = "background:#f9fafb;border:1.5px solid #e5e7eb;border-radius:16px;padding:16px;display:flex;gap:14px;align-items:flex-start;";

  const iconDiv = document.createElement("div");
  iconDiv.id = "detail-author-icon";
  iconDiv.style.cssText = "width:52px;height:52px;background:#e5e7eb;display:flex;align-items:center;justify-content:center;font-size:1.4rem;font-weight:800;color:#fff;cursor:pointer;flex-shrink:0;";
  iconDiv.textContent = (post.authorName || "?")[0];
  iconDiv.onclick = function() { window.location.href = "mypage.html?uid=" + post.authorId; };

  const textDiv = document.createElement("div");
  textDiv.style.cssText = "flex:1;min-width:0;";

  const nameDiv = document.createElement("div");
  nameDiv.style.cssText = "font-weight:700;color:#111;font-size:.95rem;cursor:pointer;margin-bottom:6px;display:flex;align-items:center;gap:5px;";
  nameDiv.onclick = function() { window.location.href = "mypage.html?uid=" + post.authorId; };
  const nameTxt = document.createTextNode(post.authorName || "不明なユーザー");
  nameDiv.appendChild(nameTxt);
  if (post.isAdmin) {
    const check = document.createElement("i");
    check.className = "fa-solid fa-circle-check";
    check.style.cssText = "color:#3b82f6;font-size:.8rem;";
    nameDiv.appendChild(check);
  }

  const bioDiv = document.createElement("div");
  bioDiv.id = "detail-author-bio";
  bioDiv.style.cssText = "font-size:.82rem;color:#666;line-height:1.6;white-space:pre-wrap;margin-bottom:10px;";
  bioDiv.textContent = "読み込み中…";

  const mypageBtn = document.createElement("button");
  mypageBtn.id = "detail-mypage-btn";
  mypageBtn.style.cssText = "padding:6px 16px;border-radius:20px;border:1.5px solid #e5e7eb;background:#fff;color:#555;font-size:.78rem;font-weight:700;cursor:pointer;font-family:inherit;";
  mypageBtn.innerHTML = '<i class="fa-solid fa-wifi" style="margin-right:4px;"></i>マイページを見る';
  mypageBtn.onclick = function() { window.location.href = "mypage.html?uid=" + post.authorId; };

  textDiv.appendChild(nameDiv);
  textDiv.appendChild(bioDiv);
  textDiv.appendChild(mypageBtn);
  card.appendChild(iconDiv);
  card.appendChild(textDiv);
  placeholder.appendChild(card);

  import("https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js").then(function(m) {
    return m.getDoc(m.doc(db, "artifacts", APP_ROOM_ID, "public", "data", "users", post.authorId));
  }).then(function(uSnap) {
    const cardEl  = document.getElementById("detail-author-card");
    const bioEl   = document.getElementById("detail-author-bio");
    const iconEl  = document.getElementById("detail-author-icon");
    const mpBtn   = document.getElementById("detail-mypage-btn");
    if (!cardEl || !bioEl) return;

    const ud = uSnap.exists() ? uSnap.data() : {};

    if (ud.bioPublic === false) {
      cardEl.parentElement && cardEl.parentElement.remove
        ? cardEl.parentElement.innerHTML = ""
        : cardEl.remove();
      return;
    }

    var barColor = (ud.barColor||ud.mainColor||"").startsWith("#") ? (ud.barColor||ud.mainColor) : "#f97316";
    var hx = barColor.slice(1);
    if (hx.length === 3) hx = hx[0]+hx[0]+hx[1]+hx[1]+hx[2]+hx[2];
    var r = parseInt(hx.slice(0,2),16), g = parseInt(hx.slice(2,4),16), b = parseInt(hx.slice(4,6),16);
    if (isNaN(r)) { r=249; g=115; b=22; }

    cardEl.style.background  = "rgba("+r+","+g+","+b+",0.1)";
    cardEl.style.borderColor = "rgba("+r+","+g+","+b+",0.4)";

    if (iconEl && !ud.iconImageUrl) {
      iconEl.style.background = "linear-gradient(135deg,rgba("+r+","+g+","+b+",0.6),"+barColor+")";
    }
    if (mpBtn) {
      mpBtn.style.borderColor = barColor;
      mpBtn.style.color       = barColor;
    }

    if (ud.iconImageUrl && iconEl) {
      var img = document.createElement("img");
      img.src = ud.iconImageUrl;
      img.style.cssText = "width:52px;height:52px;object-fit:cover;display:block;";
      iconEl.textContent = "";
      iconEl.appendChild(img);
    }

    bioEl.textContent = ud.bio || "自己紹介はまだありません。";
  }).catch(function() {
    var bioEl = document.getElementById("detail-author-bio");
    if (bioEl) bioEl.textContent = "";
  });
}

// ── 投稿詳細の印刷 ──
window.printDetail = () => {
  const content = document.getElementById("detail-content");
  if (!content) return;
  const printWin = window.open("", "_blank", "width=800,height=600");
  if (!printWin) { showToast("ポップアップをブロックされました", "error"); return; }
  var html = "<!DOCTYPE html><html><head>"
    + "<meta charset='utf-8'>"
    + "<title>StudyOrange Plus - 印刷</title>"
    + "<link rel='stylesheet' href='https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.css'>"
    + "<style>body{font-family:-apple-system,sans-serif;max-width:720px;margin:40px auto;color:#111;line-height:1.75;}"
    + "h1{font-size:1.4rem;font-weight:800;margin-bottom:8px;}"
    + ".no-print,#detail-answers-section,.so-cmnt-item,#detail-author-card-wrap,button{display:none!important;}"
    + "img{max-width:100%;height:auto;border-radius:6px;}"
    + "@media print{body{margin:20px;}}"
    + "</style></head><body>"
    + content.innerHTML
    + "</body></html>";
  printWin.document.write(html);
  printWin.document.close();
  printWin.focus();
  setTimeout(() => { printWin.print(); }, 600);
};

// ── ページ変更 ──
export function changePage(pageNum) {
  setState({ currentPage: pageNum });
  const { allPostsCache, currentDetailPostId } = getState();
  const post = allPostsCache?.find(p => p.id === currentDetailPostId);
  if (post) renderDetailContent(post);
  document.getElementById("detail-view")?.scrollTo(0, 0);
}
window.changePage = changePage;

// ── ふりがな（チャンク・72hキャッシュ）──
const FURIGANA_GAS = "https://script.google.com/macros/s/AKfycbyS7Ii1RLQRMqu2xHHnxC6uZzyNcEUhKVgf2K7TU0lLbqTStvbrOKcqi3UWM_T6UC9p/exec";
const CACHE_TTL_MS = 72 * 60 * 60 * 1000;

window.applyFurigana = async () => {
  const btn       = document.getElementById("detail-furigana-btn");
  const contentEl = document.getElementById("detail-content-text");
  if (!contentEl) return;
  const originalHTML = contentEl.innerHTML;
  if (!originalHTML.trim()) { showToast("内容がありません","error"); return; }

  if (!document.getElementById("furigana-style")) {
    const style = document.createElement("style");
    style.id = "furigana-style";
    style.textContent = `ruby{display:ruby;}rt{display:ruby-text;font-size:.5em;color:#888;line-height:1;}rp{display:none;}
    @keyframes rubyFlash{0%,100%{background:transparent}30%{background:#FEF08A}}.ruby-flash{animation:rubyFlash 1.2s ease-out;}`;
    document.head.appendChild(style);
  }

  const { currentDetailPostId } = getState();
  try {
    const cacheSnap = await getDoc(doc(db,"artifacts",APP_ROOM_ID,"public","data","furigana_cache",currentDetailPostId));
    if (cacheSnap.exists()) {
      const d = cacheSnap.data();
      if (Date.now() - (d.timestamp?.toMillis?.() ?? 0) < CACHE_TTL_MS && d.html) {
        contentEl.innerHTML = d.html;
        showToast("ふりがなを表示しました","success");
        if (btn) { btn.innerHTML='<i class="fa-solid fa-language"></i> ふりがな済';btn.disabled=true; }
        return;
      }
    }
  } catch (_) {}

  if (btn) { btn.innerHTML='<i class="fa-solid fa-spinner fa-spin"></i> 変換中…';btn.disabled=true; }

  const parts=[...originalHTML.matchAll(/.{1,600}/gs)].map(m=>m[0]);
  showToast(`${parts.length}ブロックに分けて変換します`,"info");
  let processed = originalHTML;
  try {
    for (let i=0;i<parts.length;i++) {
      if (btn) btn.innerHTML=`<i class="fa-solid fa-spinner fa-spin"></i> ${i+1}/${parts.length} 変換中…`;
      try {
        const res  = await fetch(FURIGANA_GAS,{method:"POST",body:JSON.stringify({action:"furigana",text:parts[i]})});
        const data = await res.json();
        if (data.error) throw new Error(data.message);
        let result=(data.result||parts[i]).replace(/^```[\w]*/gm,"").replace(/```$/gm,"").trim()
          .replace(/<ruby>/g,'<ruby class="ruby-flash">');
        processed=processed.replace(parts[i],result);
        contentEl.innerHTML=processed;
      } catch (_) {}
    }
    try {
      await setDoc(doc(db,"artifacts",APP_ROOM_ID,"public","data","furigana_cache",currentDetailPostId),
        {html:processed,timestamp:serverTimestamp(),postId:currentDetailPostId});
    } catch (_) {}
    showToast("ふりがなを付けました","success");
    if (btn) { btn.innerHTML='<i class="fa-solid fa-language"></i> ふりがな済';btn.disabled=true; }
  } catch (e) {
    contentEl.innerHTML=originalHTML;
    showToast("ふりがな失敗: "+e.message,"error");
    if (btn) { btn.innerHTML='<i class="fa-solid fa-language"></i> ふりがな';btn.disabled=false; }
  }
};

window.submitAnswer = submitAnswer;

// ── 共有ボタン（自己紹介カードから呼ばれる）──
window._doSharePost = async function() {
  const pid = window._detailPostId;
  if (!pid) return;
  const title = document.querySelector("#detail-content h1")?.textContent?.trim() ?? "";
  const url   = window.location.origin + "/share/" + pid;
  if (navigator.share) {
    try { await navigator.share({ title: title, url: url }); } catch(_) {}
  } else {
    try {
      await navigator.clipboard.writeText(url);
      window.showToast?.("URLをコピーしました", "success") || alert("コピーしました");
    } catch(_) { alert(url); }
  }
};