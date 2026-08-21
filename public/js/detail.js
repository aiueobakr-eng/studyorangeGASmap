// ============================================================
// detail.js — 投稿詳細ビューの制御（完全版・comment.js統合済み）
// ============================================================
import {
  doc, getDoc, setDoc, updateDoc,
  collection, getDocs, query, orderBy, onSnapshot, where, limit,
  addDoc, increment, deleteDoc,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { db }                 from "./firebase.js";
import { APP_ROOM_ID }        from "./config.js";
import { getState, setState, registerUnsubscribe } from "./store.js";
import { showToast, tryRenderMath, show404View } from "./ui.js";
import { escHtml, formatDate, renderHashtagBadges, splitIntoPages } from "./utils.js";
import { writeNotification } from "./notification.js";
import {
  getPlaylistContext, loadPlaylist, setCurrentPost,
  isInPlaylist, renderPlaylistNav,
} from "./playlist-nav.js";
import { buildPostUrl as clientBuildPostUrl } from "./url-utils.js"; // Import client-side buildPostUrl

// ============================================================
// ★ SEO — メタタグ・構造化データ管理
// ============================================================
const SO_SITE_NAME  = "StudyOrange Plus (スタディオレンジ)";
const SO_SITE_URL   = "https://skyseed-7ea9c.web.app";
const SO_OGP_IMAGE  = SO_SITE_URL + "/img/ogp.png";
const SO_ABOUT_URL  = SO_SITE_URL + "/about.html";
const SO_X_URL      = "https://x.com/studyorange";
const SO_NOTE_URL   = "https://note.com/o_hiya0209";

function _setMeta(name, content, isProperty = false) {
  const sel = isProperty ? `meta[property="${name}"]` : `meta[name="${name}"]`;
  let el = document.querySelector(sel);
  if (!el) {
    el = document.createElement("meta");
    isProperty ? el.setAttribute("property", name) : el.setAttribute("name", name);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content || "");
}

function _setCanonical(url) {
  let el = document.querySelector('link[rel="canonical"]');
  if (!el) { el = document.createElement("link"); el.rel = "canonical"; document.head.appendChild(el); }
  el.href = url;
}

function _setJsonLd(id, data) {
  let el = document.getElementById(id);
  if (!el) { el = document.createElement("script"); el.type = "application/ld+json"; el.id = id; document.head.appendChild(el); }
  el.textContent = JSON.stringify(data, null, 0);
}

/** メインの SEO 更新関数 — openDetail() から呼ばれる */
export function updatePageSEO(post) {
  if (!post) {
    document.title = SO_SITE_NAME + " - 探究と議論の学習ラボ";
    _setMeta("description", "高校生開発者が運営する学習コミュニティ。解説・問題・質問を共有できます。");
    _setCanonical(SO_SITE_URL + "/");
    return;
  }

  const title     = (post.text || "").slice(0, 80);
  const desc      = ((post.explanation || "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim()).slice(0, 140)
                    || `${title} の解説・解答を ${SO_SITE_NAME} で共有しています。`; // Keep this line as it's a fallback description
  const pageUrl   = SO_SITE_URL + clientBuildPostUrl(post);
  const fullTitle = `${title} — ${SO_SITE_NAME}`;

  document.title = fullTitle;
  _setMeta("description", desc);
  _setCanonical(pageUrl);
  _setMeta("og:title", fullTitle, true);
  _setMeta("og:description", desc, true);
  _setMeta("og:url", pageUrl, true);

  // JSON-LD (LearningResource)
  _setJsonLd("ld-learning", {
    "@context": "https://schema.org",
    "@type": "LearningResource",
    "name": title,
    "description": desc,
    "learningResourceType": "article",
    "author": { "@type": "Person", "name": post.authorName || "匿名" },
    "datePublished": post.timestamp?.toDate?.().toISOString() ?? ""
  });
}
window.updatePageSEO = updatePageSEO;

// ============================================================
// ★ SEO フッター — クローラー向け内部リンクブロック
// ============================================================
function renderSeoFooter(post, containerEl) {
  if (!containerEl) return;
  containerEl.querySelector(".so-seo-footer")?.remove();

  const subjects  = post?.subjects || post?.tags || [];
  const subject   = subjects.length ? subjects[0] : "数学";
  const mathLabel = subject.includes("数学") || subject.includes("算数") ? subject : `${subject}・数学`;

  const footer = document.createElement("aside");
  footer.className = "so-seo-footer";
  footer.setAttribute("aria-label", "関連情報");
  footer.style.cssText = "margin:32px 0 16px;padding:20px 18px;background:#fafafa;border:1px solid #e5e7eb;border-radius:14px;font-size:.82rem;line-height:1.75;color:#444;";

  footer.innerHTML = `
    <nav aria-label="サイト内ナビゲーション" style="margin-bottom:16px;">
      <ul style="list-style:none;padding:0;margin:0;display:flex;flex-direction:column;gap:8px;">
        <li>
          <a href="${SO_SITE_URL}/high/math" style="display:inline-flex;align-items:center;gap:7px;color:#f97316;font-weight:700;text-decoration:none;" title="${mathLabel}の記事一覧">
            <i class="fa-solid fa-square-root-variable" aria-hidden="true"></i>他の${mathLabel}の解説記事を見る
          </a>
        </li>
        <li>
          <a href="${SO_ABOUT_URL}" style="display:inline-flex;align-items:center;gap:7px;color:#374151;font-weight:700;text-decoration:none;" title="StudyOrange Plusについて">
            <i class="fa-solid fa-circle-info" aria-hidden="true"></i>StudyOrange Plus について
          </a>
        </li>
        <li>
          <a href="${SO_X_URL}" rel="noopener noreferrer" target="_blank" style="display:inline-flex;align-items:center;gap:7px;color:#374151;font-weight:700;text-decoration:none;">
            <i class="fa-brands fa-x-twitter" aria-hidden="true"></i>公式 X（お知らせ・更新情報）
          </a>
        </li>
      </ul>
    </nav>
    <div style="border-top:1px solid #e5e7eb;padding-top:14px;">
      <p style="margin:0 0 8px;font-size:.78rem;color:#6b7280;">
        StudyOrangeは、高校生開発者が運営する頑張っているすべての学生向けの学習コミュニティです。
        開発背景や学習に対する考え方は Note でも発信しています。公式によるお知らせは X で配信しています。
      </p>
      <p style="margin:0;font-size:.78rem;">
        <a href="${SO_NOTE_URL}" rel="noopener noreferrer" target="_blank" style="color:#41c9b4;font-weight:700;text-decoration:none;">
          <i class="fa-solid fa-pencil" aria-hidden="true" style="margin-right:3px;"></i>Note で読む
        </a>
        <span style="margin:0 8px;color:#d1d5db;">|</span>
        <a href="${SO_X_URL}" rel="noopener noreferrer" target="_blank" style="color:#111;font-weight:700;text-decoration:none;">
          <i class="fa-brands fa-x-twitter" aria-hidden="true" style="margin-right:3px;"></i>X をフォロー
        </a>
      </p>
    </div>
  `;
  containerEl.appendChild(footer);
}
window.renderSeoFooter = renderSeoFooter;

// ── スタイル注入 ──────────────────────────────────────────
(function injectDetailStyles() {
  if (document.getElementById("so-detail-styles")) return;
  const s = document.createElement("style");
  s.id = "so-detail-styles";
  s.textContent = `
    @media (min-width:700px){#detail-content{max-width:860px;padding:28px 56px;}#detail-content-text{font-size:1.05rem;line-height:1.85;}}
    @keyframes so-shimmer{0%{background-position:-200% 0}100%{background-position:200% 0}}
    .so-skeleton{background:linear-gradient(90deg,#f0f0f0 25%,#e8e8e8 50%,#f0f0f0 75%);background-size:200% 100%;animation:so-shimmer 1.4s infinite;border-radius:8px;display:block;}
    .so-skel-badge{height:22px;width:68px;border-radius:20px;margin-bottom:18px;}.so-skel-title{height:30px;width:80%;margin-bottom:14px;}.so-skel-line{height:14px;width:100%;margin-bottom:10px;}
    .so-playlist-nav{background:#fff;border-top:1px solid #e5e7eb;padding:16px;margin-top:8px;}
    .so-playlist-nav-header{display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;gap:8px;}
    .so-playlist-nav-title{font-size:.78rem;font-weight:700;color:#f97316;display:flex;align-items:center;gap:5px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
    .so-playlist-nav-prog{font-size:.7rem;color:#9ca3af;flex-shrink:0;}
    .so-playlist-nav-btns{display:flex;gap:8px;}
    .so-playlist-nav-btn{flex:1;display:flex;align-items:center;justify-content:center;gap:6px;padding:10px 12px;border-radius:12px;border:1.5px solid #e5e7eb;background:#fff;font-size:.82rem;font-weight:700;color:#374151;cursor:pointer;font-family:inherit;transition:all .15s;}
    .so-playlist-nav-btn:hover{border-color:#f97316;color:#f97316;background:#fff7ed;}
    .so-playlist-nav-btn:disabled{opacity:.35;cursor:not-allowed;pointer-events:none;}
    .so-playlist-nav-btn.next{background:#f97316;color:#fff;border-color:#f97316;}
    .so-playlist-nav-btn.next:hover{background:#ea6c0a;}
    .so-playlist-drawer{background:#f9fafb;border-top:1px solid #e5e7eb;overflow:hidden;transition:max-height .3s ease-out;max-height:0;}
    .so-playlist-drawer.open{max-height:360px;}
    .so-playlist-drawer-inner{overflow-y:auto;max-height:360px;padding:8px 0;}
    .so-playlist-item{display:flex;align-items:center;gap:10px;padding:10px 16px;cursor:pointer;transition:background .12s;border-bottom:1px solid #f0f2f4;}
    .so-playlist-item:last-child{border-bottom:none;}
    .so-playlist-item:hover{background:#fff7ed;}
    .so-playlist-item.active{background:#fff7ed;border-left:3px solid #f97316;}
    .so-playlist-item-num{font-size:.7rem;font-weight:700;color:#9ca3af;min-width:22px;text-align:center;flex-shrink:0;}
    .so-playlist-item.active .so-playlist-item-num{color:#f97316;}
    .so-playlist-item-title{font-size:.85rem;font-weight:600;color:#111;line-height:1.4;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
    .so-playlist-item.active .so-playlist-item-title{color:#f97316;font-weight:700;}
    .so-playlist-item-playing{font-size:.6rem;color:#f97316;font-weight:700;background:#fff7ed;padding:2px 6px;border-radius:8px;flex-shrink:0;}
    .so-collapsible-box{background:#FEFCE8;border:1px solid #FDE68A;border-radius:6px;margin:4px 0;overflow:hidden;}
    .so-collapsible-header{cursor:pointer;user-select:none;padding:6px 10px;display:flex;align-items:center;justify-content:space-between;font-weight:700;font-size:0.78rem;color:#B45309;transition:background .2s;}
    .so-collapsible-header:hover{background:rgba(255,255,255,.5);}
    .so-collapsible-content{max-height:0;overflow:hidden;transition:max-height .3s ease-out;background:#fff;}
    .so-collapsible-content.open{max-height:2000px;}
    .so-collapsible-inner{padding:6px 10px;font-size:0.82rem;color:#3E2723;line-height:1.5;}
    .so-collapsible-icon{transition:transform .3s;font-size:.75em;}.so-collapsible-icon.open{transform:rotate(180deg);}
    .so-con-box{background:#fff;border:1px solid #ccc;border-radius:6px;padding:14px 18px;margin:14px 0;}
    .so-con-title{font-size:.78rem;font-weight:700;color:#555;margin-bottom:8px;display:flex;align-items:center;gap:6px;border-bottom:1px solid #eee;padding-bottom:6px;}
    .so-con-item{display:flex;align-items:center;gap:7px;padding:5px 4px;cursor:pointer;font-size:.85rem;color:#333;border-bottom:1px dotted #ddd;transition:color .2s;}
    .so-con-item:last-child{border-bottom:none;}.so-con-item:hover{color:#f97316;}.so-con-num{color:#aaa;font-size:.72rem;min-width:20px;text-align:right;flex-shrink:0;}
    .so-an-header{background:linear-gradient(135deg,#1a237e,#7b1fa2);color:#fff;padding:10px 20px;border-radius:4px;margin:20px 0 8px;font-weight:700;font-size:.95rem;display:flex;align-items:center;gap:10px;}
    .so-an-num{background:rgba(255,255,255,.25);font-size:.65rem;font-weight:700;padding:2px 7px;border-radius:4px;flex-shrink:0;}
    .so-ch-wrap{border:2px solid #F5C518;border-radius:10px;padding:18px 14px 13px;margin:18px 0;background:#FFFDE7;position:relative;}
    .so-ch-label{position:absolute;top:-13px;left:14px;background:#F5C518;color:#5a3e00;font-size:.68rem;font-weight:700;padding:2px 10px;border-radius:10px;display:inline-flex;align-items:center;gap:4px;}
    .so-po-wrap{border:1px solid #DDD;border-radius:10px;padding:18px 14px 13px;margin:18px 0;background:#F9F9F9;position:relative;}
    .so-po-label{position:absolute;top:-13px;left:14px;background:#FF8F00;color:#fff;font-size:.68rem;font-weight:700;padding:2px 10px;border-radius:10px;display:inline-flex;align-items:center;gap:4px;}
    .so-st-wrap{margin:14px 0;}.so-st-row{display:flex;align-items:flex-start;gap:14px;padding:10px 0 10px 4px;border-bottom:1px dashed #ddd;}.so-st-row:last-child{border-bottom:none;}
    .so-st-circle{width:36px;height:36px;min-width:36px;border:2px solid #555;border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center;}
    .so-st-label{font-size:.44rem;font-weight:700;color:#555;line-height:1.1;}.so-st-num{font-size:.78rem;font-weight:700;color:#555;line-height:1;}.so-st-content{flex:1;font-size:.85rem;padding-top:7px;line-height:1.55;}
    .so-q-wrap{background:#f5f3ff;border:2px solid #a78bfa;border-radius:12px;padding:20px 16px 16px;margin:20px 0;position:relative;box-shadow:0 4px 10px rgba(124,58,237,.1);}
    .so-q-label{position:absolute;top:-14px;left:16px;background:linear-gradient(135deg,#8b5cf6,#6d28d9);color:#fff;font-size:.75rem;font-weight:700;padding:3px 12px;border-radius:20px;display:inline-flex;align-items:center;gap:5px;}
    #detail-answers-section{margin-top:32px;background:#f9fafb;border-radius:14px;padding:16px;}
    .so-answers-header{display:flex;justify-content:space-between;align-items:center;padding-bottom:10px;margin-bottom:12px;border-bottom:1px solid #e5e7eb;}
    .so-answers-title{font-size:.85rem;font-weight:700;color:#666;}
    .so-new-comment-area{margin-top:14px;padding-top:14px;border-top:1px solid #e5e7eb;}
    .so-cmnt-send-btn{background:#2563eb;color:#fff;border:none;border-radius:10px;padding:8px 18px;font-size:.82rem;font-weight:700;font-family:inherit;cursor:pointer;transition:background .15s;}
    .so-cmnt-send-btn:hover{background:#1d4ed8;}
    .so-cmnt-textarea{width:100%;padding:10px 12px;border:1.5px solid #e5e7eb;border-radius:12px;font-size:.85rem;font-family:inherit;resize:none;outline:none;min-height:44px;max-height:140px;line-height:1.5;transition:border-color .15s;overflow-y:hidden;box-sizing:border-box;display:block;}
    .so-cmnt-textarea:focus{border-color:#f97316;}
    .so-cmnt-textarea.over{border-color:#ef4444;}
    .so-cmnt-textarea::placeholder{color:#bbb;}
    .so-cmnt-toolbar{display:flex;justify-content:space-between;align-items:center;margin-top:8px;}
    .so-char-count{font-size:.72rem;color:#9ca3af;}
    .so-char-count.over{color:#ef4444;font-weight:700;}
    body.dark-mode .so-cmnt-textarea{background:#272727 !important;color:#f1f1f1 !important;border-color:#373737 !important;}
    body.dark-mode .so-cmnt-textarea:focus{border-color:#f97316 !important;}
    body.dark-mode .so-cmnt-textarea::placeholder{color:#6b7a99 !important;}
    body.dark-mode .hashtag{color:#111 !important;}
    .so-grade-badge{color:#111 !important;}
    body.dark-mode .so-grade-badge{color:#111 !important;}
    body.dark-mode #detail-content-text{color:#d1d5db !important;}
    body.dark-mode #detail-content h1{color:#e8eaf0 !important;}
    body.dark-mode #detail-content .so-st-circle{border-color:#8892a4 !important;}
    body.dark-mode #detail-content .so-st-label,body.dark-mode #detail-content .so-st-num{color:#e8eaf0 !important;}
    body.dark-mode #detail-content .so-st-content{color:#d1d5db !important;}
    .so-related-wrap{margin:24px 0;padding:16px;background:#fff;border:1px solid #f0f0f0;border-radius:12px;}
    body.dark-mode .so-related-wrap{background:#1e2535 !important;border-color:#2a3142 !important;}
    .so-related-header{font-size:.8rem;font-weight:700;color:#f97316;margin-bottom:12px;display:flex;align-items:center;gap:6px;}
    .so-related-list{display:flex;flex-direction:column;gap:8px;}
    .so-related-item{padding:10px 12px;border:1px solid #f3f4f6;border-radius:8px;cursor:pointer;transition:background .15s;background:#fafafa;}
    .so-related-item:hover{background:#fff7ed;}
    body.dark-mode .so-related-item{background:#171D27 !important;border-color:#2a3142 !important;}
    body.dark-mode .so-related-item:hover{background:#2a3142 !important;}
    .so-related-title{font-size:.82rem;font-weight:700;color:#111;margin-bottom:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
    body.dark-mode .so-related-title{color:#e8eaf0 !important;}
    .so-related-meta{font-size:.72rem;color:#aaa;display:flex;gap:8px;align-items:center;}
    body.dark-mode .so-related-meta{color:#8892a4 !important;}
    .so-related-tag{color:#f97316;}
    #detail-view.discuss-mode{background:#f0f2f5 !important;}
    #detail-view.discuss-mode #detail-content{padding:0 !important;max-width:100% !important;width:100% !important;}
    body.dark-mode #detail-view.discuss-mode{background:#171D27 !important;}
    body.dark-mode #detail-view.discuss-mode .fb-card{background:#1e2535 !important;}
    body.dark-mode #detail-view.discuss-mode .fb-comments-wrap{background:#171D27 !important;}
    body.dark-mode #detail-view.discuss-mode .fb-sort-tabs{background:#171D27 !important;}
    #detail-content-text sup { font-size: 0.65em; vertical-align: super; line-height: 1; }
    #detail-content-text sub { font-size: 0.65em; vertical-align: sub; line-height: 1; }
    #detail-content-text font[style*="background-color"],
    #detail-content-text [style*="background-color"]{color:#111 !important;}
    .fb-card{background:#fff;margin-bottom:1px;}
    .fb-author-row{display:flex;align-items:center;gap:10px;padding:14px 16px 6px;}
    .fb-av{width:40px;height:40px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#fff;font-size:1rem;font-weight:700;flex-shrink:0;user-select:none;overflow:hidden;}
    .fb-av img{width:100%;height:100%;object-fit:cover;border-radius:50%;}
    .fb-av-anon{width:40px;height:40px;border-radius:50%;background:#d1d5db;display:flex;align-items:center;justify-content:center;flex-shrink:0;}
    .fb-author-name{font-size:.92rem;font-weight:700;color:#050505;line-height:1.2;}
    .fb-author-name.clickable{cursor:pointer;}.fb-author-name.clickable:hover{text-decoration:underline;}
    .fb-post-time{font-size:.72rem;color:#65676b;margin-top:2px;display:flex;align-items:center;gap:4px;}
    .fb-question{padding:4px 16px 10px;font-size:1.02rem;font-weight:700;color:#050505;line-height:1.55;}
    .fb-body{padding:0 16px 10px;font-size:.9rem;color:#1c1e21;line-height:1.65;white-space:pre-wrap;}
    .fb-img{width:100%;display:block;max-height:420px;object-fit:contain;background:#f0f2f5;cursor:zoom-in;}
    .fb-tags{display:flex;flex-wrap:wrap;gap:6px;padding:6px 16px 10px;}
    .fb-tag{font-size:.72rem;color:#111;background:#e7f3ff;padding:3px 10px;border-radius:20px;font-weight:600;cursor:pointer;border:none;font-family:inherit;}
    body.dark-mode .fb-tag{color:#111 !important;background:#93c5fd !important;}
    body.dark-mode .so-po-wrap{background:#92400e !important;border-color:#f59e0b !important;}
    body.dark-mode .so-po-wrap *{color:#fff !important;}
    body.dark-mode .so-po-label{background:#f59e0b !important;color:#fff !important;}
    body.dark-mode .so-ch-wrap{background:#064e3b !important;border-color:#10b981 !important;}
    body.dark-mode .so-ch-wrap *{color:#d1fae5 !important;}
    body.dark-mode .so-ch-label{background:#10b981 !important;color:#fff !important;}
    body.dark-mode .so-con-box{background:#1e2535 !important;border-color:#374151 !important;}
    body.dark-mode .so-con-box *{color:#e8eaf0 !important;}
    body.dark-mode .so-con-title{color:#f97316 !important;}
    body.dark-mode .so-con-item{border-bottom-color:#2a3142 !important;}
    body.dark-mode .so-con-item:hover{background:#2a3142 !important;}
    body.dark-mode .so-collapsible-box{background:#1e2535 !important;border-color:#374151 !important;}
    body.dark-mode .so-collapsible-header{color:#f97316 !important;}
    body.dark-mode .so-collapsible-content{background:#171D27 !important;}
    body.dark-mode .so-collapsible-inner{color:#e8eaf0 !important;}
    body.dark-mode .so-q-wrap{background:#1e1b3a !important;border-color:#7c3aed !important;}
    body.dark-mode .so-q-wrap *{color:#e8eaf0 !important;}
    body.dark-mode .so-q-label{background:#7c3aed !important;color:#fff !important;}
    body.dark-mode .so-an-header{background:linear-gradient(135deg,#1a237e,#7b1fa2) !important;}
    body.dark-mode .so-con-item span{color:#c8cdd8 !important;}
    .fb-stats{display:flex;align-items:center;justify-content:space-between;padding:6px 16px;border-bottom:1px solid #e4e6eb;}
    .fb-stats-likes{display:flex;align-items:center;gap:4px;font-size:.82rem;color:#65676b;}
    .fb-like-dot{width:18px;height:18px;border-radius:50%;background:#1877f2;display:flex;align-items:center;justify-content:center;color:#fff;font-size:9px;}
    .fb-stats-cc{font-size:.82rem;color:#65676b;}
    .fb-actions{display:flex;border-bottom:1px solid #e4e6eb;}
    .fb-action-btn{flex:1;display:flex;align-items:center;justify-content:center;gap:6px;padding:8px 0;font-size:.87rem;font-weight:600;color:#65676b;cursor:pointer;background:none;border:none;font-family:inherit;transition:background .15s;}
    .fb-action-btn:hover:not(:disabled){background:#f0f2f5;}
    .fb-action-btn.liked{color:#1877f2;}
    .fb-action-btn:disabled{opacity:.6;cursor:default;}
    .fb-comments-wrap{background:#fff;padding-top:4px;}
    .fb-sort-tabs{display:flex;border-bottom:1px solid #e4e6eb;padding:0 16px;}
    .fb-sort-tab{background:none;border:none;border-bottom:2px solid transparent;cursor:pointer;font-size:.82rem;font-weight:700;color:#65676b;padding:10px 12px;font-family:inherit;transition:all .15s;}
    .fb-sort-tab.active{color:#1877f2;border-bottom-color:#1877f2;}
    .fb-sort-tab:hover:not(.active){background:#f0f2f5;}
    .fb-input-wrap{padding:8px 16px 12px;display:flex;gap:10px;align-items:flex-start;}
    .fb-input-av{width:32px;height:32px;border-radius:50%;flex-shrink:0;display:flex;align-items:center;justify-content:center;color:#fff;font-size:.8rem;font-weight:700;user-select:none;overflow:hidden;}
    .fb-input-av img{width:100%;height:100%;object-fit:cover;border-radius:50%;}
    .fb-input-inner{flex:1;min-width:0;}
    .fb-input-ta{width:100%;border:none;border-bottom:1.5px solid #e0e0e0;outline:none;font-size:.88rem;font-family:inherit;resize:none;background:transparent;padding:4px 0;line-height:1.5;color:#0f0f0f;overflow:hidden;}
    .fb-input-ta::placeholder{color:#909090;}.fb-input-ta:focus{border-bottom-color:#606060;}
    .fb-input-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:8px;}
    .fb-btn-cancel{background:none;border:none;font-size:.82rem;font-weight:600;color:#606060;cursor:pointer;padding:8px 14px;border-radius:20px;font-family:inherit;}
    .fb-btn-cancel:hover{background:#f0f2f5;}
    .fb-btn-submit{background:#065fd4;color:#fff;border:none;font-size:.82rem;font-weight:600;cursor:pointer;padding:8px 14px;border-radius:20px;font-family:inherit;}
    .fb-btn-submit:hover:not(:disabled){background:#0456bc;}
    .fb-btn-submit:disabled{background:#ccc;cursor:not-allowed;}
    .fb-login-prompt{padding:16px;display:flex;align-items:center;justify-content:space-between;gap:12px;background:#fff;}
    .fb-login-text{font-size:.85rem;color:#606060;}
    .fb-login-btn{background:none;border:2px solid #065fd4;color:#065fd4;font-size:.82rem;font-weight:700;padding:7px 16px;border-radius:20px;cursor:pointer;font-family:inherit;white-space:nowrap;}
    .fb-login-btn:hover{background:#e8f0fc;}
    .fb-empty-msg{text-align:center;padding:32px 16px;color:#909090;font-size:.85rem;}
    .fb-anon-notice{background:#f0f9ff;border-bottom:1px solid #bae6fd;padding:10px 16px;display:flex;align-items:flex-start;gap:8px;font-size:.78rem;color:#0369a1;line-height:1.5;}
    .fb-anon-notice-icon{font-size:.9rem;flex-shrink:0;margin-top:1px;}
    .fb-closed-banner{background:linear-gradient(135deg,#166534,#15803d);color:#fff;padding:12px 16px;display:flex;align-items:center;gap:8px;font-size:.82rem;font-weight:700;}
    .fb-champion-wrap{background:#fff;border-bottom:1px solid #e4e6eb;padding:10px 16px;display:flex;flex-wrap:wrap;gap:8px;}
    .so-q-status-closed{background:#dcfce7;color:#166534;}
    .so-resolved-badge{display:inline-flex;align-items:center;gap:4px;background:#dcfce7;color:#166534;font-size:.68rem;font-weight:700;padding:2px 8px;border-radius:20px;border:1px solid #86efac;}
    .fb-champ-badge{display:inline-flex;align-items:center;gap:5px;padding:5px 12px;border-radius:20px;font-size:.75rem;font-weight:700;}
    .fb-champ-like{background:#fff3e0;color:#e65100;border:1px solid #ffcc02;}
    .fb-champ-insight{background:#e8f5e9;color:#1b5e20;border:1px solid #66bb6a;}
    .fb-blocked-banner{background:#fef2f2;border-bottom:1px solid #fecaca;padding:10px 16px;display:flex;align-items:center;gap:8px;font-size:.78rem;color:#dc2626;font-weight:600;}
    .fbc-item{position:relative;padding:6px 0;}
    body.dark-mode .fbc-item{border-bottom-color:#2a3142 !important;}
    body.dark-mode .fbc-name{color:#e8eaf0 !important;}
    body.dark-mode .fbc-text{color:#e8eaf0 !important;}
    body.dark-mode .fbc-time{color:#8892a4 !important;}
    body.dark-mode .fbc-text-btn{color:#8892a4 !important;}
    body.dark-mode .fbc-text-btn:hover{background:#2a3142 !important;color:#e8eaf0 !important;}
    body.dark-mode .fbc-reply-ta{color:#e8eaf0 !important;border-bottom-color:#374151 !important;}
    body.dark-mode .fbc-reply-ta::placeholder{color:#6b7a99 !important;}
    body.dark-mode .fbc-edit-ta{background:#2a3142 !important;color:#e8eaf0 !important;border-color:#374151 !important;}
    body.dark-mode .fbc-replies-wrap .fbc-name{color:#c8cdd8 !important;}
    body.dark-mode .fbc-replies-wrap .fbc-text{color:#c8cdd8 !important;}
    body.dark-mode .fbc-card{background:#1e2535 !important;border-color:#2a3142 !important;}
    body.dark-mode #detail-cta-section{background:#1e2535 !important;border-color:#2a3142 !important;}
    body.dark-mode #detail-cta-section *{color:#e8eaf0 !important;}
    body.dark-mode #detail-answers-section{background:transparent !important;}
    body.dark-mode .fbc-read-more{color:#f97316 !important;}
    .fbc-row{display:flex;gap:8px;align-items:flex-start;padding:0 16px;}
    .fbc-av{width:32px;height:32px;border-radius:50%;flex-shrink:0;display:flex;align-items:center;justify-content:center;color:#fff;font-size:.8rem;font-weight:700;user-select:none;overflow:hidden;}
    .fbc-av img{width:100%;height:100%;object-fit:cover;border-radius:50%;}
    .fbc-av-anon{width:32px;height:32px;border-radius:50%;background:#d1d5db;display:flex;align-items:center;justify-content:center;flex-shrink:0;}
    .fbc-content{flex:1;min-width:0;padding-right:28px;}
    .fbc-header{display:flex;align-items:baseline;gap:6px;margin-bottom:3px;flex-wrap:wrap;}
    .fbc-name{font-size:.82rem;font-weight:700;color:#050505;display:inline-block;}
    .fbc-name.clickable{cursor:pointer;}.fbc-name.clickable:hover{text-decoration:underline;}
    .fbc-time{font-size:.72rem;color:#65676b;}
    .fbc-edited-label{font-size:.68rem;color:#9ca3af;}
    .fbc-text{font-size:.9rem;color:#0f0f0f;line-height:1.5;white-space:pre-wrap;word-break:break-word;margin-bottom:6px;}
    .fbc-reply-text{font-size:.88rem;color:#0f0f0f;line-height:1.5;white-space:pre-wrap;word-break:break-word;margin-bottom:4px;}
    .fbc-read-more{background:none;border:none;cursor:pointer;font-size:.82rem;font-weight:700;color:#606060;padding:0;font-family:inherit;display:inline;}
    .fbc-read-more:hover{color:#050505;}
    .fbc-actions{display:flex;align-items:center;gap:2px;margin-bottom:6px;}
    .fbc-like-btn{background:none;border:none;cursor:pointer;padding:6px 8px;border-radius:20px;font-family:inherit;display:flex;align-items:center;gap:5px;min-height:32px;}
    .fbc-like-btn:hover{background:#e4e6eb;}
    .fbc-like-icon{font-size:1rem;color:#606060;display:flex;align-items:center;}
    .fbc-like-btn.liked .fbc-like-icon{color:#1877f2;}
    .fbc-like-count{font-size:.82rem;font-weight:500;color:#606060;min-width:12px;}
    .fbc-like-btn.liked .fbc-like-count{color:#1877f2;}
    .fbc-insight-btn{background:none;border:none;cursor:pointer;padding:6px 8px;border-radius:20px;font-family:inherit;display:flex;align-items:center;gap:5px;min-height:32px;}
    .fbc-insight-btn:hover{background:#fff7ed;}
    .fbc-insight-icon{font-size:1rem;color:#606060;display:flex;align-items:center;}
    .fbc-insight-btn.insighted .fbc-insight-icon{color:#ea580c;}
    .fbc-insight-count{font-size:.82rem;font-weight:500;color:#606060;min-width:12px;}
    .fbc-insight-btn.insighted .fbc-insight-count{color:#ea580c;}
    .fbc-text-btn{background:none;border:none;cursor:pointer;font-size:.82rem;font-weight:700;color:#606060;padding:6px 10px;border-radius:20px;font-family:inherit;min-height:32px;display:flex;align-items:center;margin-left:4px;outline:none;-webkit-tap-highlight-color:transparent;}
    .fbc-text-btn:hover{background:#e4e6eb;color:#050505;}
    .fbc-text-btn:focus{outline:none;background:none;}
    .fbc-text-btn:active{background:#e4e6eb;}
    .fbc-champ-tag{display:inline-flex;align-items:center;gap:3px;font-size:.65rem;font-weight:700;padding:2px 7px;border-radius:10px;margin-left:4px;vertical-align:middle;}
    .fbc-champ-tag-like{background:#fff3e0;color:#e65100;}
    .fbc-champ-tag-insight{background:#fef9c3;color:#92400e;}
    .fbc-replies-toggle{display:flex;align-items:center;gap:6px;background:none;border:none;cursor:pointer;color:#1877f2;font-size:.82rem;font-weight:700;font-family:inherit;padding:4px 8px;border-radius:20px;margin:0 0 8px 48px;outline:none;-webkit-tap-highlight-color:transparent;}
    .fbc-replies-toggle:hover{background:#e7f3ff;}
    .fbc-replies-toggle:focus{outline:none;}
    .fbc-replies-toggle i{font-size:.75rem;}
    .fbc-replies-wrap{padding-left:48px;}
    .fbc-replies-list{display:none;}
    .fbc-replies-list.open{display:block;}
    .fbc-reply-item{padding:8px 0 4px;position:relative;}
    .fbc-reply-row{display:flex;gap:10px;align-items:flex-start;}
    .fbc-reply-av{width:28px;height:28px;border-radius:50%;flex-shrink:0;display:flex;align-items:center;justify-content:center;color:#fff;font-size:.72rem;font-weight:700;user-select:none;overflow:hidden;background:#d1d5db;}
    .fbc-reply-av img{width:100%;height:100%;object-fit:cover;border-radius:50%;}
    .fbc-reply-av-anon{width:28px;height:28px;border-radius:50%;background:#d1d5db;display:flex;align-items:center;justify-content:center;flex-shrink:0;}
    .fbc-reply-content{flex:1;min-width:0;padding-right:24px;}
    .fbc-reply-name{font-size:.78rem;font-weight:700;color:#050505;display:inline-block;}
    .fbc-reply-name.clickable{cursor:pointer;}.fbc-reply-name.clickable:hover{text-decoration:underline;}
    .fbc-reply-actions{display:flex;align-items:center;gap:2px;margin-top:2px;}
    .fbc-reply-input-wrap{display:none;gap:10px;align-items:flex-start;padding:8px 0;}
    .fbc-reply-input-wrap.open{display:flex;}
    .fbc-reply-inner{flex:1;min-width:0;}
    .fbc-reply-ta{width:100%;background:transparent;border:none;border-bottom:1.5px solid #ccc;outline:none;font-size:.88rem;font-family:inherit;resize:none;line-height:1.5;overflow:hidden;padding:4px 0;color:#0f0f0f;}
    .fbc-reply-ta::placeholder{color:#aaa;}
    .fbc-reply-ta:focus{border-bottom-color:#050505;}
    .fbc-reply-actions-row{display:flex;justify-content:flex-end;gap:8px;margin-top:8px;}
    .fbc-edit-wrap{margin-top:4px;}
    .fbc-edit-ta{width:100%;background:transparent;border:none;border-bottom:1.5px solid #1877f2;outline:none;font-size:.9rem;font-family:inherit;resize:none;line-height:1.5;overflow:hidden;padding:4px 0;}
    .fbc-edit-actions{display:flex;justify-content:flex-end;gap:6px;margin-top:6px;}
    .fbc-menu-btn{position:absolute;top:8px;right:16px;background:none;border:none;cursor:pointer;color:#ccc;padding:4px 8px;border-radius:8px;font-size:.8rem;z-index:1;font-family:inherit;line-height:1;}
    .fbc-menu-btn:hover{background:#e4e6eb;color:#555;}
    .own-badge{font-size:.65rem;background:#e7f3ff;color:#1877f2;border-radius:10px;padding:1px 6px;font-weight:700;margin-left:4px;vertical-align:middle;}
    .questioner-badge{font-size:.65rem;background:#fff3e0;color:#c2410c;border-radius:10px;padding:1px 6px;font-weight:700;margin-left:4px;vertical-align:middle;}
    .fbc-bubble{background:#f0f2f5;border-radius:18px;padding:8px 12px;min-width:0;flex:1;}
    .fbc-edited{font-size:.72rem;color:#65676b;margin-top:2px;}
    .fbc-ctx-menu{position:fixed;background:#fff;border:1px solid #e5e7eb;border-radius:12px;box-shadow:0 8px 28px rgba(0,0,0,.18);z-index:9999;min-width:190px;padding:4px 0;overflow:hidden;}
    .fbc-ctx-item{width:100%;text-align:left;padding:12px 16px;font-size:.83rem;font-weight:700;color:#374151;background:none;border:none;cursor:pointer;display:flex;align-items:center;gap:10px;font-family:inherit;transition:background .12s;}
    .fbc-ctx-item:hover{background:#f9fafb;}
    .fbc-ctx-item.danger{color:#ef4444;}
    .fbc-ctx-item.so-admin{color:#7c3aed;}
    .fbc-ctx-sep{height:1px;background:#f3f4f6;margin:4px 0;}
    .fbc-deleted-placeholder{padding:10px 16px;font-size:.82rem;color:#9ca3af;font-style:italic;display:flex;align-items:center;gap:7px;}
    .fbc-admin-hidden-notice{margin:6px 16px 8px;padding:8px 12px;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;font-size:.78rem;color:#92400e;display:flex;align-items:center;gap:7px;}
    body.dark-mode .fbc-ctx-menu{background:#1e2535 !important;border-color:#374151 !important;}
    body.dark-mode .fbc-ctx-item{color:#e8eaf0 !important;}
    body.dark-mode .fbc-ctx-item:hover{background:#2a3142 !important;}
    body.dark-mode .fbc-ctx-item.danger{color:#f87171 !important;}
    body.dark-mode .fbc-ctx-item.so-admin{color:#c4b5fd !important;}
    body.dark-mode .fbc-ctx-sep{background:#2a3142 !important;}
    body.dark-mode .fbc-deleted-placeholder{color:#6b7a99 !important;}
    body.dark-mode .fbc-admin-hidden-notice{background:#1e1a0e !important;border-color:#d97706 !important;color:#fbbf24 !important;}
    /* ── YouTube風コメント（comment.js より統合） ── */
    .yt-item{padding:16px 0;border-bottom:1px solid #e5e5e5;background:#fff;position:relative;}
    .yt-item:last-child{border-bottom:none;}
    .yt-pinned-label{font-size:.72rem;color:#606060;font-weight:500;display:flex;align-items:center;gap:4px;margin-bottom:6px;}
    .yt-pinned-label i{font-size:.7rem;}
    .yt-header{display:flex;align-items:center;gap:8px;padding-right:36px;margin-bottom:4px;}
    .yt-name{font-size:.88rem;font-weight:600;color:#0f0f0f;}
    .yt-time{font-size:.8rem;color:#606060;}
    .yt-badge{font-size:.62rem;padding:1px 6px;border-radius:20px;font-weight:700;}
    .yt-badge-admin{background:#dbeafe;color:#1d4ed8;}.yt-badge-ai{background:#ede9fe;color:#6d28d9;}
    .yt-text{font-size:.92rem;color:#0f0f0f;line-height:1.6;white-space:pre-wrap;word-break:break-word;margin-bottom:8px;}
    .yt-read-more{background:none;border:none;cursor:pointer;font-size:.88rem;color:#065fd4;font-family:inherit;padding:0;font-weight:500;}
    .yt-read-more:hover{text-decoration:underline;}
    .yt-actions{display:flex;align-items:center;gap:4px;}
    .yt-act{display:flex;align-items:center;gap:5px;background:none;border:none;cursor:pointer;font-size:.82rem;color:#606060;font-family:inherit;padding:6px 10px;border-radius:20px;transition:background .12s;-webkit-tap-highlight-color:transparent;}
    .yt-act:hover{background:#f2f2f2;}.yt-act i{font-size:.9rem;}
    .yt-act-reply{font-weight:600;font-size:.82rem;}.yt-reply-count{font-size:.82rem;}
    .yt-replies-toggle{display:flex;align-items:center;gap:6px;background:none;border:none;cursor:pointer;font-size:.88rem;font-weight:600;color:#065fd4;padding:6px 10px;border-radius:20px;font-family:inherit;margin-top:4px;-webkit-tap-highlight-color:transparent;}
    .yt-replies-toggle:hover{background:#e8f0fe;}
    .yt-replies-list{display:none;margin-top:8px;padding-left:16px;}
    .yt-replies-list.open{display:block;}
    .yt-more{position:absolute;top:12px;right:0;background:none;border:none;cursor:pointer;color:#606060;font-size:1rem;padding:6px 8px;border-radius:50%;-webkit-tap-highlight-color:transparent;}
    .yt-more:hover{background:#f2f2f2;}
    #comment-thread-modal{position:fixed;inset:0;z-index:9000;background:#fff;flex-direction:column;display:none;}
    #comment-thread-modal.open{display:flex;}
    .so-thread-header{display:flex;align-items:center;gap:12px;padding:12px 16px;border-bottom:1px solid #e5e5e5;background:#fff;position:sticky;top:0;z-index:10;}
    .so-thread-back{background:none;border:none;font-size:1.1rem;color:#0f0f0f;cursor:pointer;padding:6px;border-radius:50%;}
    .so-thread-back:hover{background:#f2f2f2;}
    #thread-content{flex:1;overflow-y:auto;padding:0 16px 80px;}
    .so-thread-input-wrap{position:sticky;bottom:0;background:#fff;border-top:1px solid #e5e5e5;padding:10px 14px;display:flex;align-items:flex-end;gap:8px;}
    .so-thread-textarea{flex:1;padding:9px 12px;border:1.5px solid #e5e7eb;border-radius:12px;font-size:.85rem;font-family:inherit;resize:none;outline:none;min-height:40px;max-height:120px;line-height:1.5;}
    .so-thread-textarea:focus{border-color:#f97316;}
    .so-thread-send-btn{background:#2563eb;color:#fff;border:none;border-radius:10px;padding:9px 16px;font-size:.82rem;font-weight:700;font-family:inherit;cursor:pointer;flex-shrink:0;}
    .so-thread-send-btn:disabled{background:#e5e7eb;color:#aaa;cursor:not-allowed;}
    body.dark-mode .yt-item{background:#0f0f0f !important;border-bottom-color:#272727 !important;}
    body.dark-mode .yt-name{color:#f1f1f1 !important;}
    body.dark-mode .yt-text{color:#f1f1f1 !important;}
    body.dark-mode .yt-time{color:#aaa !important;}
    body.dark-mode .yt-act{color:#aaa !important;}
    body.dark-mode .yt-act:hover{background:#272727 !important;}
    body.dark-mode .yt-act-reply{color:#f1f1f1 !important;}
    body.dark-mode .yt-replies-toggle{color:#3ea6ff !important;}
    body.dark-mode .yt-replies-toggle:hover{background:#1a2a3a !important;}
    body.dark-mode .yt-read-more{color:#3ea6ff !important;}
    body.dark-mode .yt-more{color:#aaa !important;}
    body.dark-mode .yt-more:hover{background:#272727 !important;}
    body.dark-mode #comment-thread-modal{background:#0f0f0f !important;}
    body.dark-mode .so-thread-header{background:#0f0f0f !important;border-color:#272727 !important;}
    body.dark-mode .so-thread-header *{color:#f1f1f1 !important;}
    body.dark-mode #thread-content{background:#0f0f0f !important;}
    body.dark-mode .so-thread-input-wrap{background:#0f0f0f !important;border-color:#272727 !important;}
    body.dark-mode .so-thread-textarea{background:#272727 !important;color:#f1f1f1 !important;border-color:#373737 !important;}
  
    .so-math-font{}
    .so-math-font .katex{font-size:1.1em;}
    .so-math-font *:not(.katex):not(.katex *){font-variant-numeric:oldstyle-nums;}
    @font-face{font-family:"MathNum";src:local("STIX Two Text"),local("Times New Roman");unicode-range:U+0030-0039,U+002B,U+002D,U+002F,U+003D;}
    .so-math-font{font-family:"MathNum",inherit;}`;
  document.head.appendChild(s);

  // スレッドモーダルDOM生成
  if (!document.getElementById("comment-thread-modal")) {
    const modal = document.createElement("div");
    modal.id = "comment-thread-modal";
    modal.innerHTML = `
      <div class="so-thread-header">
        <button class="so-thread-back" onclick="window._closeThread()">
          <i class="fa-solid fa-arrow-left"></i>
        </button>
        <span style="font-weight:700;font-size:.95rem;">返信</span>
      </div>
      <div id="thread-content"></div>
      <div class="so-thread-input-wrap">
        <textarea id="thread-reply-input" class="so-thread-textarea" rows="1" placeholder="返信を入力…"></textarea>
        <button id="submit-thread-reply-btn" class="so-thread-send-btn" onclick="window._submitThreadReply()">返信</button>
      </div>`;
    document.body.appendChild(modal);
  }
})();

// ============================================================
// ★ comment.js から統合：定数・変数
// ============================================================
const MAX_CHARS    = 500;
const DAILY_LIMIT  = 20;
const TRUNCATE_LEN = 40;
const AI_GAS_URL   = "https://script.google.com/macros/s/AKfycbyXSPFqWFeB2RN-4dVI2hdF8w9hfn504XHwq8YV3QlaLEkIi_kiZrUZ28SHPmKHfgJg2w/exec";
const REPORT_GAS_URL = "https://script.google.com/macros/s/AKfycbz70rN6yKSKXP9K00VfL0yodNheT71lzVR8MPynKJwu0ctVVrTLxWLa4y0XmY-nbSP8SA/exec";

let _threadReplyToId   = null;
let _threadReplyToName = null;

// ── スレッドモーダル 開閉 ──────────────────────────────────
window._closeThread = () => {
  const m = document.getElementById("comment-thread-modal");
  if (m) { m.classList.remove("open"); m.style.display = "none"; }
  document.body.style.overflow = "";
};

window._submitThreadReply = async () => {
  const { currentUser, isGuestMode, isAdmin } = getState();
  if (isGuestMode || !currentUser) { showToast("ログインが必要です", "error"); return; }
  const input  = document.getElementById("thread-reply-input");
  const text   = input?.value?.trim();
  const postId = window._currentCommentPostId || getState().currentDetailPostId || window._detailPostId;
  if (!text || !_threadReplyToId || !postId) return;
  const btn = document.getElementById("submit-thread-reply-btn");
  if (btn) { btn.disabled = true; btn.textContent = "送信中…"; }
  try {
    await addDoc(
      collection(db, "artifacts", APP_ROOM_ID, "public", "data", `comments_${postId}`),
      { text, authorName: getState().fsDisplayName ?? currentUser.displayName ?? "匿名", authorId: currentUser.uid,
        isAdmin: !!isAdmin, likes: 0, timestamp: serverTimestamp(),
        replyTo: _threadReplyToName, replyToId: _threadReplyToId }
    );
    await updateDoc(
      doc(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId),
      { commentCount: increment(1) }
    ).catch(() => {});
    if (input) input.value = "";
    showToast("返信しました", "success");
    _openThread(_threadReplyToId);
  } catch(e) {
    showToast("返信失敗: " + e.message, "error");
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "返信"; }
  }
};

function _openThread(commentId) {
  const { allCommentsCache } = getState();
  const parent = allCommentsCache?.find(c => String(c.id) === String(commentId));
  if (!parent) return;
  _threadReplyToId   = commentId;
  _threadReplyToName = parent.authorName;
  const replies = (allCommentsCache ?? []).filter(c => String(c.replyToId) === String(commentId));

  function ytThreadItem(c) {
    const isAI  = c.authorId === "ai-bot";
    const text  = c.text || "";
    const textHtml = text.length > TRUNCATE_LEN
      ? `<div class="yt-text" id="ytc-${c.id}" data-full="${escHtml(text)}" data-expanded="0">${escHtml(text.slice(0, TRUNCATE_LEN))}<button class="yt-read-more" onclick="window._ytToggleText('${c.id}')">...続きを読む</button></div>`
      : `<div class="yt-text">${escHtml(text)}</div>`;
    return `
      <div class="yt-item" id="reply-${c.id}" style="padding:12px 0;">
        <div class="yt-header">
          <span class="yt-name">${escHtml(c.authorName ?? "不明")}</span>
          ${isAI ? '<span class="yt-badge yt-badge-ai">🤖 AI</span>' : ""}
          ${c.isAdmin ? '<span class="yt-badge yt-badge-admin">管理者</span>' : ""}
          <span class="yt-time">${_relTime(c.timestamp)}</span>
        </div>
        ${textHtml}
        <div class="yt-actions">
          <button class="yt-act" onclick="window.shareComment('${c.id}')" title="シェア">
            <i class="fa-solid fa-arrow-up-from-bracket"></i>
          </button>
        </div>
      </div>`;
  }

  const tc = document.getElementById("thread-content");
  if (tc) {
    tc.innerHTML = ytThreadItem(parent)
      + (replies.length > 0 ? `<div style="font-size:.8rem;color:#606060;padding:4px 0;">${replies.length}件の返信</div>` : "")
      + (replies.length > 0
        ? replies.map(ytThreadItem).join("")
        : `<div style="text-align:center;color:#aaa;font-size:.85rem;padding:20px 0;">返信はまだありません</div>`);
  }
  const modal = document.getElementById("comment-thread-modal");
  if (modal) { modal.style.display = "flex"; modal.classList.add("open"); }
  document.body.style.overflow = "hidden";
}
window._openThreadById = commentId => _openThread(commentId);

// ── テキスト折りたたみ ──
window._ytToggleText = commentId => {
  const el = document.getElementById("ytc-" + commentId); if (!el) return;
  const full     = el.dataset.full || "";
  const expanded = el.dataset.expanded === "1";
  if (expanded) {
    el.innerHTML = escHtml(full.slice(0, TRUNCATE_LEN)) + `<button class="yt-read-more" onclick="window._ytToggleText('${commentId}')">...続きを読む</button>`;
    el.dataset.expanded = "0";
  } else {
    el.innerHTML = escHtml(full) + `<button class="yt-read-more" onclick="window._ytToggleText('${commentId}')"> 一部表示</button>`;
    el.dataset.expanded = "1";
  }
};

// ── 返信リスト展開 ──
window._ytToggleReplies = commentId => {
  const list = document.getElementById("ytr-" + commentId);
  const btn  = document.getElementById("ytrtog-" + commentId);
  if (!list) return;
  const open = list.classList.toggle("open");
  if (btn) {
    const count = list.querySelectorAll(".yt-item").length;
    btn.innerHTML = open
      ? `<i class="fa-solid fa-chevron-up"></i> ${count}件の返信を非表示`
      : `<i class="fa-solid fa-chevron-down"></i> ${count}件の返信`;
  }
};

// ── 3点メニュー ──
window._ytMenu = (commentId, postId) => {
  document.getElementById("yt-menu-overlay")?.remove();
  const { currentUser, allPostsCache } = getState();
  const post     = allPostsCache?.find(p => p.id === postId);
  const isAuthor = !!(currentUser && post && post.authorId === currentUser.uid);
  const isPinned = post?.pinnedCommentId === commentId;
  const items = [];
  if (isAuthor) {
    if (isPinned) {
      items.push(`<div onclick="window._unpinComment('${postId}');document.getElementById('yt-menu-overlay').remove();" style="display:flex;align-items:center;gap:14px;padding:14px 20px;cursor:pointer;border-bottom:1px solid #f0f0f0;" onmouseover="this.style.background='#f9f9f9'" onmouseout="this.style.background=''"><i class="fa-solid fa-thumbtack" style="font-size:1rem;color:#606060;width:20px;text-align:center;"></i><span style="font-size:.95rem;color:#0f0f0f;">固定を解除</span></div>`);
    } else {
      items.push(`<div onclick="window._pinComment('${commentId}','${postId}');document.getElementById('yt-menu-overlay').remove();" style="display:flex;align-items:center;gap:14px;padding:14px 20px;cursor:pointer;border-bottom:1px solid #f0f0f0;" onmouseover="this.style.background='#f9f9f9'" onmouseout="this.style.background=''"><i class="fa-solid fa-thumbtack" style="font-size:1rem;color:#606060;width:20px;text-align:center;"></i><span style="font-size:.95rem;color:#0f0f0f;">コメントを固定</span></div>`);
    }
  }
  items.push(`<div onclick="window._reportComment('${commentId}','${postId}');document.getElementById('yt-menu-overlay').remove();" style="display:flex;align-items:center;gap:14px;padding:14px 20px;cursor:pointer;" onmouseover="this.style.background='#f9f9f9'" onmouseout="this.style.background=''"><i class="fa-solid fa-flag" style="font-size:1rem;color:#606060;width:20px;text-align:center;"></i><span style="font-size:.95rem;color:#0f0f0f;">通報</span></div>`);
  const ov = document.createElement("div");
  ov.id = "yt-menu-overlay";
  ov.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:10000;display:flex;align-items:flex-end;justify-content:center;";
  ov.innerHTML = `<div style="background:#fff;width:100%;max-width:520px;border-radius:20px 20px 0 0;overflow:hidden;">${items.join("")}<div onclick="document.getElementById('yt-menu-overlay').remove()" style="padding:14px 20px;text-align:center;font-size:.92rem;font-weight:600;color:#606060;cursor:pointer;border-top:1px solid #f0f0f0;">キャンセル</div></div>`;
  ov.addEventListener("click", e => { if (e.target === ov) ov.remove(); });
  document.body.appendChild(ov);
};

// ── 固定・解除 ──
window._pinComment = async (commentId, postId) => {
  try {
    await updateDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId), { pinnedCommentId: commentId });
    const { allPostsCache, allCommentsCache } = getState();
    if (allPostsCache) { const idx = allPostsCache.findIndex(p => p.id === postId); if (idx >= 0) allPostsCache[idx].pinnedCommentId = commentId; }
    renderComments(allCommentsCache ?? [], postId);
    showToast("📌 コメントを固定しました", "success");
  } catch(e) { showToast("固定に失敗しました: " + e.message, "error"); }
};
window._unpinComment = async postId => {
  try {
    await updateDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId), { pinnedCommentId: null });
    const { allPostsCache, allCommentsCache } = getState();
    if (allPostsCache) { const idx = allPostsCache.findIndex(p => p.id === postId); if (idx >= 0) allPostsCache[idx].pinnedCommentId = null; }
    renderComments(allCommentsCache ?? [], postId);
    showToast("固定を解除しました", "success");
  } catch(e) { showToast("解除に失敗しました: " + e.message, "error"); }
};

// ── 通報 ──
window._reportComment = (commentId, postId) => {
  document.getElementById("yt-report-modal")?.remove();
  const REASONS = [
    { key:"spam",       label:"スパムや宣伝",             icon:"fa-bullhorn" },
    { key:"harmful",    label:"有害・暴力的なコンテンツ", icon:"fa-triangle-exclamation" },
    { key:"harassment", label:"嫌がらせ・いじめ",         icon:"fa-user-slash" },
    { key:"sexual",     label:"不適切な性的コンテンツ",   icon:"fa-ban" },
    { key:"copyright",  label:"著作権侵害",               icon:"fa-copyright" },
    { key:"other",      label:"その他",                   icon:"fa-flag" },
  ];
  const ov = document.createElement("div");
  ov.id = "yt-report-modal";
  ov.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:10001;display:flex;align-items:flex-end;justify-content:center;";
  ov.innerHTML = `
    <div style="background:#fff;width:100%;max-width:520px;border-radius:20px 20px 0 0;padding:20px;max-height:80vh;overflow-y:auto;">
      <div style="font-size:1rem;font-weight:700;color:#0f0f0f;margin-bottom:4px;">コメントを通報</div>
      <div style="font-size:.78rem;color:#606060;margin-bottom:16px;">通報内容は運営のみに共有されます。</div>
      ${REASONS.map(r => `
        <div onclick="window._doReportComment('${commentId}','${postId}','${r.key}')"
          style="display:flex;align-items:center;gap:14px;padding:12px 0;border-bottom:1px solid #f0f0f0;cursor:pointer;">
          <i class="fa-solid ${r.icon}" style="font-size:1rem;color:#606060;width:20px;text-align:center;"></i>
          <span style="font-size:.92rem;color:#0f0f0f;">${r.label}</span>
        </div>`).join("")}
      <div onclick="document.getElementById('yt-report-modal').remove()"
        style="text-align:center;padding:14px 0;font-size:.92rem;font-weight:600;color:#606060;cursor:pointer;margin-top:4px;">
        キャンセル
      </div>
    </div>`;
  ov.addEventListener("click", e => { if (e.target === ov) ov.remove(); });
  document.body.appendChild(ov);
};

window._doReportComment = async (commentId, postId, reason) => {
  document.getElementById("yt-report-modal")?.remove();
  const { currentUser, allCommentsCache } = getState();
  if (!currentUser) { showToast("ログインが必要です", "error"); return; }
  const comment = (allCommentsCache ?? []).find(c => c.id === commentId);
  try {
    await fetch(REPORT_GAS_URL, {
      method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        action: "reportComment", reason,
        commentText:  comment?.text      ?? "",
        authorName:   comment?.authorName ?? "",
        postUrl:      location.origin + "/post/" + encodeURIComponent(postId),
        commentUrl:   location.origin + "/post/" + encodeURIComponent(postId) + "?comment=" + encodeURIComponent(commentId),
        commentId,
        reporterUid:  currentUser.uid,
        reporterName: currentUser.displayName ?? "不明",
      }),
    });
    showToast("通報しました。ご協力ありがとうございます。", "success");
  } catch(e) { showToast("通報に失敗しました", "error"); }
};

// ── URLシェア ──
window.shareComment = async commentId => {
  const postId = window._currentCommentPostId || getState().currentDetailPostId || window._detailPostId;
  const post = getState().allPostsCache?.find(p => p.id === postId);
  const url = post 
    ? location.origin + clientBuildPostUrl(post) + (commentId ? `?comment=${commentId}` : "")
    : location.origin + "/post/" + encodeURIComponent(postId) + (commentId ? "?comment=" + encodeURIComponent(commentId) : "");
  if (navigator.share) { try { await navigator.share({ url }); } catch(e) {} }
  else { try { await navigator.clipboard.writeText(url); showToast("URLをコピーしました", "success"); } catch(e) { showToast(url, "info"); } }
};

// ── スクロール ──
window.scrollToComment = commentId => {
  const { allCommentsCache } = getState();
  const c = allCommentsCache?.find(x => String(x.id) === String(commentId));
  if (!c) return;
  if (c.replyToId) {
    _openThread(c.replyToId);
    setTimeout(() => {
      const tc = document.getElementById("thread-content");
      const el = document.getElementById("reply-" + commentId);
      if (el && tc) { tc.scrollTo({ top: Math.max(0, el.offsetTop - 60), behavior: "smooth" }); _flash(el); }
    }, 400);
  } else {
    const dv = document.getElementById("detail-view");
    const el = document.getElementById("comment-" + commentId);
    if (el && dv) { dv.scrollTo({ top: Math.max(0, el.offsetTop - 60), behavior: "smooth" }); _flash(el); }
  }
};

function _flash(el) {
  el.style.transition = "background-color .3s";
  el.style.backgroundColor = "#FEF08A";
  setTimeout(() => {
    el.style.backgroundColor = "";
    el.style.transition = "background-color 1s";
    setTimeout(() => { el.style.transition = ""; }, 1000);
  }, 2000);
}

// ── Firestoreリスナー初期化 ──
function initCommentListener(postId, targetCommentId) {
  let _target = targetCommentId || null;
  const q = query(
    collection(db, "artifacts", APP_ROOM_ID, "public", "data", "comments_" + postId),
    orderBy("timestamp", "asc")
  );
  const unsub = onSnapshot(q, snap => {
    const comments = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    setState({ allCommentsCache: comments });
    renderComments(comments, postId);
    if (_target) { setTimeout(() => { window.scrollToComment(_target); _target = null; }, 500); }
  });
  registerUnsubscribe("comments_" + postId, unsub);
}

// ── YouTube風コメント描画 ──
function renderComments(comments, postId) {
  const container = document.getElementById("detail-answers-container"); if (!container) return;
  const { isGuestMode, currentUser, allPostsCache } = getState();
  window._currentCommentPostId = postId;
  const post     = allPostsCache?.find(p => p.id === postId);
  const pinnedId = post?.pinnedCommentId || null;

  const topLevel = comments.filter(c => !c.replyToId);
  const replyMap = {};
  comments.filter(c => !!c.replyToId).forEach(r => {
    if (!replyMap[r.replyToId]) replyMap[r.replyToId] = [];
    replyMap[r.replyToId].push(r);
  });
  topLevel.sort((a, b) => {
    if (a.id === pinnedId) return -1;
    if (b.id === pinnedId) return  1;
    return (b.timestamp?.seconds || 0) - (a.timestamp?.seconds || 0);
  });

  const inputHtml = (!isGuestMode && currentUser)
    ? `<div style="padding:12px 0 16px;border-bottom:1px solid #eff3f4;margin-bottom:4px;">
        <div style="display:flex;gap:10px;align-items:center;">
          <div style="flex:1;min-width:0;">
            <textarea id="comment-input-top" rows="1"
              style="width:100%;border:none;border-bottom:1.5px solid #e0e0e0;outline:none;font-size:.9rem;font-family:inherit;resize:none;background:transparent;padding:4px 0;line-height:1.5;color:#0f0f0f;overflow:hidden;min-height:36px;"
              placeholder="コメントを追加…"
              oninput="this.style.height='auto';this.style.height=this.scrollHeight+'px';var b=document.getElementById('comment-top-submit');b.disabled=!this.value.trim();b.style.opacity=this.value.trim()?'1':'.4';"
              onkeydown="if((event.ctrlKey||event.metaKey)&&event.key==='Enter'){event.preventDefault();window._submitTopComment('${postId}');}">
            </textarea>
          </div>
          <button id="comment-top-submit" disabled onclick="window._submitTopComment('${postId}')"
            style="background:#2563eb;color:#fff;border:none;border-radius:10px;padding:7px 16px;font-size:.82rem;font-weight:700;font-family:inherit;cursor:pointer;flex-shrink:0;opacity:.4;">
            送信
          </button>
        </div>
      </div>`
    : isGuestMode
      ? `<div style="padding:10px 0 14px;border-bottom:1px solid #eff3f4;margin-bottom:4px;display:flex;align-items:center;justify-content:space-between;gap:12px;">
          <span style="font-size:.83rem;color:#9ca3af;">コメントするにはログインが必要です</span>
          <button onclick="window._requireLogin&&window._requireLogin('comment')"
            style="background:none;border:1.5px solid #f97316;color:#f97316;font-size:.78rem;font-weight:700;padding:6px 14px;border-radius:20px;cursor:pointer;font-family:inherit;white-space:nowrap;">
            ログイン
          </button>
        </div>`
      : "";

  function ytItem(c) {
    const rc      = (replyMap[c.id] || []).length;
    const isAI    = c.authorId === "ai-bot";
    const isPinned = c.id === pinnedId;
    const text    = c.text || "";
    const textHtml = text.length > TRUNCATE_LEN
      ? `<div class="yt-text" id="ytc-${c.id}" data-full="${escHtml(text)}" data-expanded="0">${escHtml(text.slice(0, TRUNCATE_LEN))}<button class="yt-read-more" onclick="window._ytToggleText('${c.id}')">...続きを読む</button></div>`
      : `<div class="yt-text">${escHtml(text)}</div>`;

    const replies = replyMap[c.id] || [];
    const repliesHtml = replies.length > 0
      ? `<button class="yt-replies-toggle" id="ytrtog-${c.id}" onclick="window._ytToggleReplies('${c.id}')">
           <i class="fa-solid fa-chevron-down"></i> ${replies.length}件の返信
         </button>
         <div class="yt-replies-list" id="ytr-${c.id}">
           ${replies.map(r => {
             const rt = r.text || "";
             return `<div class="yt-item" id="comment-${r.id}" style="padding:10px 0;">
               <div class="yt-header">
                 <span class="yt-name">${escHtml(r.authorName ?? "不明")}</span>
                 ${r.isAdmin ? '<span class="yt-badge yt-badge-admin">管理者</span>' : ""}
                 <span class="yt-time">${_relTime(r.timestamp)}</span>
               </div>
               ${rt.length > TRUNCATE_LEN
                 ? `<div class="yt-text" id="ytc-${r.id}" data-full="${escHtml(rt)}" data-expanded="0">${escHtml(rt.slice(0, TRUNCATE_LEN))}<button class="yt-read-more" onclick="window._ytToggleText('${r.id}')">...続きを読む</button></div>`
                 : `<div class="yt-text">${escHtml(rt)}</div>`}
               <div class="yt-actions">
                 <button class="yt-act" onclick="window._openThreadById('${c.id}')" title="返信">
                   <i class="fa-regular fa-comment"></i><span class="yt-act-reply">返信</span>
                 </button>
                 <button class="yt-act" onclick="window.shareComment('${r.id}')" title="シェア">
                   <i class="fa-solid fa-arrow-up-from-bracket"></i>
                 </button>
               </div>
               ${!isGuestMode ? `<button class="yt-more" onclick="window._ytMenu('${r.id}','${postId}')" title="メニュー"><i class="fa-solid fa-ellipsis-vertical"></i></button>` : ""}
             </div>`;
           }).join("")}
         </div>`
      : "";

    return `
      <div class="yt-item" id="comment-${c.id}">
        ${isPinned ? `<div class="yt-pinned-label"><i class="fa-solid fa-thumbtack"></i> 投稿者によって固定されています</div>` : ""}
        <div class="yt-header">
          <span class="yt-name">${escHtml(c.authorName ?? "不明なユーザー")}</span>
          ${isAI ? '<span class="yt-badge yt-badge-ai">🤖 AI</span>' : ""}
          ${c.isAdmin ? '<span class="yt-badge yt-badge-admin">管理者</span>' : ""}
          <span class="yt-time">${_relTime(c.timestamp)}</span>
        </div>
        ${textHtml}
        <div class="yt-actions">
          ${!isGuestMode || rc > 0 ? `
          <button class="yt-act" onclick="window._openThreadById('${c.id}')" title="${!isGuestMode ? '返信' : '返信を見る'}">
            <i class="fa-regular fa-comment"></i>
            ${rc > 0 ? `<span class="yt-reply-count">${rc}</span>` : ""}
            <span class="yt-act-reply">返信</span>
          </button>` : ""}
          <button class="yt-act" onclick="window.shareComment('${c.id}')" title="シェア">
            <i class="fa-solid fa-arrow-up-from-bracket"></i>
          </button>
        </div>
        ${repliesHtml}
        ${!isGuestMode ? `<button class="yt-more" onclick="window._ytMenu('${c.id}','${postId}')" title="メニュー"><i class="fa-solid fa-ellipsis-vertical"></i></button>` : ""}
      </div>`;
  }

  container.innerHTML = topLevel.length === 0
    ? inputHtml + `<div style="text-align:center;color:#aaa;font-size:.88rem;padding:24px 0;">まだコメントはありません</div>`
    : inputHtml + topLevel.map(ytItem).join("");
}

// ── 上部コメント入力から送信（@ai 対応）──
window._submitTopComment = async postId => {
  const ta   = document.getElementById("comment-input-top");
  const text = ta?.value?.trim(); if (!text) return;
  const { currentUser, isGuestMode, isAdmin, allPostsCache } = getState();
  if (isGuestMode || !currentUser) { window._requireLogin?.("comment"); return; }
  if (text.length > MAX_CHARS) { showToast(MAX_CHARS + "文字以内で入力してください", "error"); return; }
  const post = allPostsCache?.find(p => p.id === postId);
  if (post?.allowComment === false) { showToast("この投稿はコメントがオフです", "error"); return; }
  try {
    const today = new Date().toISOString().slice(0, 10);
    const ls = await getDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", "daily_comment_limits", currentUser.uid));
    const ld = ls.exists() ? ls.data() : null;
    if ((ld?.date === today ? (ld.count || 0) : 0) >= DAILY_LIMIT) {
      showToast("1日の上限（" + DAILY_LIMIT + "件）に達しました", "error"); return;
    }
  } catch(e) {}
  if (text.startsWith("@ai")) {
    const btn = document.getElementById("comment-top-submit");
    if (btn) { btn.disabled = true; btn.textContent = "送信中…"; }
    try {
      await _submitAiComment(postId, text, currentUser, !!isAdmin);
      if (ta) { ta.value = ""; ta.style.height = "auto"; ta.style.opacity = ".4"; }
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = "送信"; btn.style.opacity = ".4"; }
    }
    return;
  }
  const btn = document.getElementById("comment-top-submit");
  if (btn) { btn.disabled = true; btn.textContent = "送信中…"; }
  try {
    await addDoc(
      collection(db, "artifacts", APP_ROOM_ID, "public", "data", "comments_" + postId),
      { text, authorName: getState().fsDisplayName ?? currentUser.displayName ?? "匿名", authorId: currentUser.uid, isAdmin: !!isAdmin, likes: 0, timestamp: serverTimestamp() }
    );
    await updateDoc(
      doc(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId),
      { commentCount: increment(1) }
    ).catch(() => {});
    if (post?.authorId && post.authorId !== currentUser.uid) {
      writeNotification(post.authorId, {
        type: "comment",
        title: (currentUser.displayName ?? "誰か") + "さんがコメントしました",
        body: text.substring(0, 50),
        postId,
      });
    }
    if (ta) { ta.value = ""; ta.style.height = "auto"; }
    showToast("コメントを送信しました", "success");
  } catch(e) { showToast("送信失敗: " + e.message, "error"); }
  finally { if (btn) { btn.disabled = false; btn.textContent = "送信"; btn.style.opacity = ".4"; } }
};

// ── コメント送信（@ai対応）──
async function submitAnswer(postId) {
  const { currentUser, isGuestMode, isAdmin, allPostsCache } = getState();
  if (isGuestMode || !currentUser) { window._requireLogin?.("comment"); return; }
  const input = document.getElementById("comment-input");
  const text  = input?.value?.trim();
  if (!text) return;
  if (text.length > MAX_CHARS) { showToast(MAX_CHARS + "文字以内で入力してください", "error"); return; }
  const post = allPostsCache?.find(p => p.id === postId);
  if (post?.allowComment === false) { showToast("この投稿はコメントがオフです", "error"); return; }
  try {
    const today = new Date().toISOString().slice(0, 10);
    const ls = await getDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", "daily_comment_limits", currentUser.uid));
    const ld = ls.exists() ? ls.data() : null;
    if ((ld?.date === today ? (ld.count || 0) : 0) >= DAILY_LIMIT) {
      showToast("1日の上限（" + DAILY_LIMIT + "件）に達しました", "error"); return;
    }
  } catch(e) {}

  if (text.startsWith("@ai")) {
    await _submitAiComment(postId, text, currentUser, !!isAdmin);
    if (input) { input.value = ""; input.style.height = "auto"; }
    return;
  }

  try {
    await addDoc(
      collection(db, "artifacts", APP_ROOM_ID, "public", "data", "comments_" + postId),
      { text, authorName: getState().fsDisplayName ?? currentUser.displayName ?? "匿名", authorId: currentUser.uid, isAdmin: !!isAdmin, likes: 0, timestamp: serverTimestamp() }
    );
    await updateDoc(
      doc(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId),
      { commentCount: increment(1) }
    ).catch(() => {});
    if (post?.authorId && post.authorId !== currentUser.uid) {
      writeNotification(post.authorId, {
        type: "comment",
        title: (currentUser.displayName ?? "誰か") + "さんがコメントしました",
        body: text.substring(0, 50),
        postId,
      });
    }
    if (input) { input.value = ""; input.style.height = "auto"; }
    const counter = document.getElementById("comment-char-count");
    if (counter) { counter.textContent = "0 / " + MAX_CHARS; counter.classList.remove("over"); }
    showToast("コメントを送信しました", "success");
  } catch(e) { showToast("送信失敗: " + e.message, "error"); }
}
window.submitAnswer = submitAnswer;

async function _submitAiComment(postId, text, currentUser, isAdmin) {
  const aiQuestion = text.replace(/^@ai\s*/i, "").trim(); if (!aiQuestion) return;
  let userCommentId = null;
  try {
    showToast("コメントを送信しました", "success");
    const ref = await addDoc(
      collection(db, "artifacts", APP_ROOM_ID, "public", "data", "comments_" + postId),
      { text, authorName: getState().fsDisplayName ?? currentUser.displayName ?? "匿名", authorId: currentUser.uid, isAdmin, likes: 0, timestamp: serverTimestamp() }
    );
    userCommentId = ref.id;
    await updateDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId), { commentCount: increment(1) }).catch(() => {});
    const aiTitle = document.querySelector("#detail-content h1")?.textContent?.trim() ?? "";
    const aiBody  = document.getElementById("detail-content-text")?.innerText?.trim()?.substring(0, 500) ?? "";
    const aiRes   = await fetch(AI_GAS_URL, {
      method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action: "aiChat", context: `タイトル:"${aiTitle}"\n本文:"${aiBody}"`, question: aiQuestion }),
    });
    const aiData = await aiRes.json();
    await addDoc(
      collection(db, "artifacts", APP_ROOM_ID, "public", "data", "comments_" + postId),
      { text: "🤖 AI羊より\n" + String(aiData.result || "").replace(/\\n/g, "\n"),
        authorName: "AI羊", authorId: "ai-bot", isAdmin: false, likes: 0, timestamp: serverTimestamp(),
        replyTo: currentUser.displayName ?? "ユーザー", replyToId: userCommentId }
    );
    await updateDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId), { commentCount: increment(1) }).catch(() => {});
    showToast("🤖 AI が返信しました", "success");
  } catch(e) { showToast("AI応答エラー", "error"); }
}

// ============================================================
// 以下、オリジナルの detail.js コード
// ============================================================

const _sessionAnonCache = {};
function _getSessionAnonName(uid, postId) {
  const key = postId + "_" + uid;
  if (!_sessionAnonCache[key]) {
    const num = Math.floor(Math.random() * 9000) + 1000;
    _sessionAnonCache[key] = "匿名" + num;
  }
  return _sessionAnonCache[key];
}

function _resolveDisplayName(authorId, authorName, postId, postAuthorId, post, currentUserId) {
  const isClosed    = !!post.isClosed;
  const isAnonymous = post.isAnonymous !== false;
  const isOwn       = authorId === currentUserId;
  const isQ         = authorId === postAuthorId;
  const labels = [];
  if (isOwn) labels.push("あなた");
  if (isQ)   labels.push("質問者");
  const suffix = labels.length > 0 ? `（${labels.join("・")}）` : "";
  if (isOwn) return (authorName || "匿名") + suffix;
  if (isClosed || !isAnonymous) return (authorName || "匿名") + suffix;
  return _getSessionAnonName(authorId, postId) + suffix;
}

function _avatarHtml(uid, authorName, post, currentUserId, size) {
  const isClosed    = !!post.isClosed;
  const isAnonymous = post.isAnonymous !== false;
  const isOwn       = uid === currentUserId;
  const showReal    = isOwn || isClosed || !isAnonymous;
  const isClickable = (isClosed || isOwn);
  const href        = isClickable ? `href="mypage.html?uid=${_esc(uid)}"` : "";
  const cursor      = isClickable ? "cursor:pointer;" : "";
  const tag         = isClickable ? "a" : "div";
  const textDecor   = isClickable ? "text-decoration:none;" : "";

  if (size === "post") {
    if (showReal) { const col = _avatarColor(authorName || "?"); return `<${tag} ${href} class="fb-av" data-uid="${_esc(uid)}" style="background:${col};${cursor}${textDecor}">${_initial(authorName || "?")}</${tag}>`; }
    return `<div class="fb-av-anon"><i class="fa-solid fa-user" style="color:#9ca3af;font-size:.9rem;"></i></div>`;
  }
  if (size === "reply") {
    if (showReal) { const col = _avatarColor(authorName || "?"); return `<${tag} ${href} class="fbc-reply-av" data-uid="${_esc(uid)}" style="background:${col};${cursor}${textDecor}">${_initial(authorName || "?")}</${tag}>`; }
    return `<div class="fbc-reply-av-anon"><i class="fa-solid fa-user" style="color:#9ca3af;font-size:.55rem;"></i></div>`;
  }
  if (showReal) { const col = _avatarColor(authorName || "?"); return `<${tag} ${href} class="fbc-av" data-uid="${_esc(uid)}" style="background:${col};${cursor}${textDecor}">${_initial(authorName || "?")}</${tag}>`; }
  return `<div class="fbc-av-anon"><i class="fa-solid fa-user" style="color:#9ca3af;font-size:.65rem;"></i></div>`;
}

const _userCache = {};
async function _getUserData(uid) {
  if (!uid) return {};
  if (_userCache[uid]) return _userCache[uid];
  try {
    const snap = await getDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", "users", uid));
    _userCache[uid] = snap.exists() ? snap.data() : {};
  } catch(_) { _userCache[uid] = {}; }
  return _userCache[uid];
}
async function _loadAvatarsInContainer(container) {
  const avEls = container.querySelectorAll("[data-uid]");
  for (const el of avEls) {
    const uid = el.dataset.uid; if (!uid) continue;
    const ud = await _getUserData(uid);
    if (ud.iconImageUrl) {
      el.innerHTML = `<img src="${_esc(ud.iconImageUrl)}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`;
      el.style.background = "transparent";
    } else {
      const bc = (ud.barColor || ud.mainColor || "").startsWith("#") ? (ud.barColor || ud.mainColor) : null;
      if (bc) el.style.background = bc;
    }
  }
}

let _discussComments  = [];
let _discussPostId    = null;
let _discussPost      = null;
let _discussSortMode  = "new";
let _activeReplyId    = null;
let _editingCommentId = null;

function _esc(s) {
  return String(s ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
}

// タイムスタンプオブジェクト・ミリ秒どちらも受け取れる統一版
function _relTime(tsOrMs) {
  const ms = typeof tsOrMs === "number"
    ? tsOrMs
    : (tsOrMs?.toDate ? tsOrMs.toDate().getTime() : (tsOrMs?.seconds ? tsOrMs.seconds * 1000 : Date.now()));
  if (!ms) return "";
  const d = Date.now() - ms;
  if (d < 60000)       return "たった今";
  if (d < 3600000)     return Math.floor(d / 60000) + "分前";
  if (d < 86400000)    return Math.floor(d / 3600000) + "時間前";
  if (d < 86400000*30) return Math.floor(d / 86400000) + "日前";
  return new Date(ms).toLocaleDateString("ja-JP");
}

function _dateStr(ms) { return new Date(ms).toLocaleDateString("ja-JP"); }
function _initial(name) { return String(name || "?")[0].toUpperCase(); }
function _avatarColor(name) {
  const c = ["#7c3aed","#1d4ed8","#0369a1","#0f766e","#15803d","#b45309","#b91c1c","#7e22ce","#c2410c"];
  let h = 0; for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) & 0xffffffff;
  return c[Math.abs(h) % c.length];
}
function _commentTextHtml(c, isBubble = true) {
  const text = c.text || "";
  const id   = c.id;
  const cls  = isBubble ? "fbc-text" : "fbc-reply-text";
  if (text.length <= 46) return `<div class="${cls}" id="fct-${id}">${_esc(text)}</div>`;
  return `<div class="${cls}" id="fct-${id}" data-expanded="0">${_esc(text.slice(0,46))}…<button class="fbc-read-more" onclick="window._toggleReadMore('${id}')">続きを読む</button></div>`;
}

window.addEventListener("popstate", () => {
  const hasPostParam = new URLSearchParams(location.search).get("post");
  const hasNewUrlPost = location.pathname.match(/\/[^/]+\/[^/]+\/.+-[A-Za-z0-9]{15,24}\/?$/);
  if (!hasPostParam && !hasNewUrlPost) _hideDetailView();
});

function _hideDetailView() {
  const dv = document.getElementById("detail-view"), fab = document.getElementById("fab-btn");
  if (dv) { dv.classList.add("hidden"); dv.style.display = "none"; dv.classList.remove("discuss-mode"); }
  if (fab) fab.style.display = "";
  const tm = document.getElementById("comment-thread-modal");
  if (tm) { tm.classList.remove("open"); tm.style.display = "none"; }
  const im = document.getElementById("so-img-modal");
  if (im) im.style.display = "none";
  document.getElementById("report-modal")?.classList.add("hidden");
  document.getElementById("fbc-ctx-menu")?.remove();
  document.getElementById("admin-hide-comment-modal")?.remove();
  document.body.style.overflow = "";
  _discussComments = []; _discussPostId = null; _discussPost = null;
  _discussSortMode = "new"; _activeReplyId = null; _editingCommentId = null;
  updatePageSEO?.(null);
  setState({ currentDetailPostId: null, allCommentsCache: [] });
}

function _renderSkeleton() {
  const c = document.getElementById("detail-content"); if (!c) return;
  c.innerHTML = `<div style="padding:8px 0;"><span class="so-skeleton so-skel-badge"></span><span class="so-skeleton so-skel-title"></span>${[100,92,100,85,100,70,100,60].map(w => `<span class="so-skeleton so-skel-line" style="width:${w}%"></span>`).join("")}</div>`;
}

function _updateDetailMenu(post) {
  const dropdown = document.getElementById("detail-menu-dropdown"); if (!dropdown) return;
  ["detail-delete-btn","detail-anon-btn","detail-close-btn","detail-block-btn",
   "detail-admin-private-btn","detail-admin-ban-btn","detail-admin-sep"].forEach(id => {
    document.getElementById(id)?.remove();
  });
  const { currentUser, isAdmin } = getState();
  const isAuthor = !!(currentUser && post.authorId === currentUser.uid);
  if (post.style === "discuss" && isAuthor) {
    const makeBtn = (id, icon, label, color, onClick, disabled = false) => {
      const btn = document.createElement("button");
      btn.id = id;
      btn.style.cssText = `width:100%;text-align:left;padding:12px 16px;font-size:.85rem;font-weight:700;color:${color};background:none;border:none;border-top:1px solid #f5f5f5;cursor:${disabled ? "not-allowed" : "pointer"};display:flex;align-items:center;gap:8px;font-family:inherit;opacity:${disabled ? "0.5" : "1"};`;
      btn.innerHTML = `<i class="${icon}"></i> ${label}`;
      if (!disabled && onClick) btn.onclick = onClick;
      return btn;
    };
    if (post.isAnonymous === false) {
      dropdown.appendChild(makeBtn("detail-anon-btn","fa-solid fa-user","匿名化：OFF（再設定不可）","#9ca3af",null,true));
    } else {
      dropdown.appendChild(makeBtn("detail-anon-btn","fa-solid fa-user-secret","匿名化をOFFにする","#374151",
        () => { dropdown.classList.add("hidden"); window._toggleDiscussAnon(post.id); }));
    }
    if (!post.isClosed) {
      dropdown.appendChild(makeBtn("detail-close-btn","fa-solid fa-lock","質問を締め切る","#6d28d9",
        () => { dropdown.classList.add("hidden"); window._closeDiscussPost(post.id); }));
    }
    if (post.isClosed) {
      if (post.isPostBlocked) {
        dropdown.appendChild(makeBtn("detail-block-btn","fa-solid fa-ban","投稿ブロックを解除する","#ef4444",
          () => { dropdown.classList.add("hidden"); window._toggleDiscussBlock(post.id, true); }));
      } else {
        dropdown.appendChild(makeBtn("detail-block-btn","fa-regular fa-hand-paper","新規投稿をブロックする","#374151",
          () => { dropdown.classList.add("hidden"); window._toggleDiscussBlock(post.id, false); }));
      }
    }
  }
  if (isAuthor || isAdmin) {
    const btn = document.createElement("button");
    btn.id = "detail-delete-btn";
    btn.style.cssText = "width:100%;text-align:left;padding:12px 16px;font-size:.85rem;font-weight:700;color:#ef4444;background:none;border:none;border-top:1px solid #f5f5f5;cursor:pointer;display:flex;align-items:center;gap:8px;font-family:inherit;";
    btn.innerHTML = '<i class="fa-solid fa-trash"></i> この投稿を削除';
    btn.onclick = () => { dropdown.classList.add("hidden"); window.deleteDetailPost(post.id); };
    dropdown.appendChild(btn);
  }
  if (isAdmin) {
    const adminSep = document.createElement("div");
    adminSep.id = "detail-admin-sep";
    adminSep.style.cssText = "height:1px;background:#fee2e2;margin:4px 0;";
    dropdown.appendChild(adminSep);
    const forcedPrivate = post.adminLockedPrivate;
    const privBtn = document.createElement("button");
    privBtn.id = "detail-admin-private-btn";
    privBtn.style.cssText = "width:100%;text-align:left;padding:10px 16px;font-size:.83rem;font-weight:700;color:#b45309;background:#fffbeb;border:none;border-top:1px solid #fef3c7;cursor:pointer;display:flex;align-items:center;gap:8px;font-family:inherit;";
    privBtn.innerHTML = `<i class="fa-solid fa-eye-slash"></i> ${forcedPrivate ? "強制非公開を解除" : "強制非公開にする"}`;
    privBtn.onclick = () => { dropdown.classList.add("hidden"); window._adminForcePrivate(post, !forcedPrivate); };
    dropdown.appendChild(privBtn);
    const banBtn = document.createElement("button");
    banBtn.id = "detail-admin-ban-btn";
    banBtn.style.cssText = "width:100%;text-align:left;padding:10px 16px;font-size:.83rem;font-weight:700;color:#dc2626;background:#fef2f2;border:none;border-top:1px solid #fecaca;cursor:pointer;display:flex;align-items:center;gap:8px;font-family:inherit;";
    banBtn.innerHTML = '<i class="fa-solid fa-ban"></i> アカウントをBAN';
    banBtn.onclick = () => { dropdown.classList.add("hidden"); window._adminBanUser(post.authorId, post.authorName); };
    dropdown.appendChild(banBtn);
  }
}

window._adminForcePrivate = (post, makePrivate) => {
  if (!makePrivate) {
    if (!confirm(`「${post.text}」の強制非公開を解除しますか？`)) return;
    updateDoc(doc(db,"artifacts",APP_ROOM_ID,"public","data","problems",post.id), {
      adminLockedPrivate: false, isPrivate: false
    }).then(() => showToast("強制非公開を解除しました","success"))
      .catch(e => showToast("エラー: "+e.message,"error"));
    return;
  }
  _showAdminPrivateModal(post);
};

function _showAdminPrivateModal(post) {
  document.getElementById("admin-private-modal")?.remove();
  const REASONS = [
    { key:"copyright",  icon:"fa-copyright",            label:"著作権侵害",                   detail:"著作権保護コンテンツの無断使用が確認されました。" },
    { key:"spam",       icon:"fa-bullhorn",              label:"スパムや宣伝",                 detail:"宣伝・スパム目的の投稿と判断されました。" },
    { key:"harmful",    icon:"fa-triangle-exclamation",  label:"第三者を傷つける可能性のある投稿", detail:"他者を傷つける可能性があるコンテンツが含まれています。" },
  ];
  const modal = document.createElement("div");
  modal.id = "admin-private-modal";
  modal.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:9999;display:flex;align-items:flex-end;justify-content:center;";
  modal.innerHTML = `
    <div style="background:#fff;width:100%;max-width:480px;border-radius:20px 20px 0 0;padding:24px;max-height:85vh;overflow-y:auto;">
      <div style="font-size:1rem;font-weight:800;color:#111;margin-bottom:4px;display:flex;align-items:center;gap:8px;">
        <i class="fa-solid fa-eye-slash" style="color:#f59e0b;"></i> 強制非公開
      </div>
      <div style="font-size:.78rem;color:#9ca3af;margin-bottom:16px;">「${escHtml(post.text)}」を非公開にします。</div>
      <div style="font-size:.82rem;font-weight:700;color:#374151;margin-bottom:10px;">理由を選択</div>
      ${REASONS.map(r => `
        <label style="display:flex;align-items:flex-start;gap:10px;padding:12px;border:1.5px solid #e5e7eb;border-radius:10px;margin-bottom:8px;cursor:pointer;">
          <input type="radio" name="admin-private-reason" value="${r.key}" style="margin-top:3px;accent-color:#f97316;">
          <div>
            <div style="font-size:.85rem;font-weight:700;color:#111;"><i class="fa-solid ${r.icon}" style="color:#f59e0b;margin-right:4px;"></i>${r.label}</div>
            <div style="font-size:.75rem;color:#9ca3af;margin-top:2px;">${r.detail}</div>
          </div>
        </label>`).join("")}
      <div style="margin-top:8px;padding:10px;background:#f9fafb;border-radius:8px;font-size:.75rem;color:#9ca3af;line-height:1.6;">
        ※ 投稿者には通知が送られます。不服がある場合は異議申し立てができます。
      </div>
      <div style="display:flex;gap:8px;margin-top:16px;">
        <button onclick="document.getElementById('admin-private-modal').remove()"
          style="flex:1;padding:12px;border:1.5px solid #e5e7eb;border-radius:10px;font-weight:700;font-size:.85rem;background:#fff;cursor:pointer;">キャンセル</button>
        <button onclick="window._adminPrivateConfirm('${post.id}','${escHtml(post.authorId)}')"
          style="flex:1;padding:12px;background:#f59e0b;color:#fff;border:none;border-radius:10px;font-weight:700;font-size:.85rem;cursor:pointer;">非公開にする</button>
      </div>
    </div>`;
  document.body.appendChild(modal);
}

window._adminPrivateConfirm = async (postId, authorId) => {
  const reason = document.querySelector('input[name="admin-private-reason"]:checked')?.value;
  if (!reason) { showToast("理由を選択してください","error"); return; }
  const REASON_LABELS = { copyright:"著作権侵害", spam:"スパムや宣伝", harmful:"第三者を傷つける可能性のある投稿" };
  try {
    await updateDoc(doc(db,"artifacts",APP_ROOM_ID,"public","data","problems",postId), {
      adminLockedPrivate: true, isPrivate: true, adminPrivateReason: reason, adminPrivateAt: serverTimestamp(),
    });
    const { addDoc: _addDoc } = await import("https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js");
    await _addDoc(collection(db,"artifacts",APP_ROOM_ID,"public","data","notification_history",authorId,"items"), {
      title: `⚠️ 投稿が非公開になりました`,
      body: `理由：${REASON_LABELS[reason]}。不服がある場合は異議申し立てができます。`,
      type: "admin_private", postId, reason, isRead: false, canAppeal: true, timestamp: serverTimestamp(),
    });
    document.getElementById("admin-private-modal")?.remove();
    showToast(`強制非公開にしました（理由：${REASON_LABELS[reason]}）`,"success");
    setTimeout(() => window.openDetail?.(postId), 800);
  } catch(e) { showToast("エラー: "+e.message,"error"); }
};

window._adminBanUser = (uid, name) => {
  document.getElementById("admin-ban-modal")?.remove();
  const BAN_REASONS = ["警告を無視し続けた","スパムや宣伝目的である","荒らし行為"];
  const modal = document.createElement("div");
  modal.id = "admin-ban-modal";
  modal.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:9999;display:flex;align-items:flex-end;justify-content:center;";
  modal.innerHTML = `
    <div style="background:#fff;width:100%;max-width:480px;border-radius:20px 20px 0 0;padding:24px;max-height:85vh;overflow-y:auto;">
      <div style="font-size:1rem;font-weight:800;color:#dc2626;margin-bottom:4px;display:flex;align-items:center;gap:8px;"><i class="fa-solid fa-ban"></i> アカウントBAN</div>
      <div style="font-size:.78rem;color:#9ca3af;margin-bottom:16px;">「${escHtml(name)}」をBANします。相手に通知が送られます。</div>
      <div style="font-size:.82rem;font-weight:700;color:#374151;margin-bottom:10px;">BANの理由</div>
      ${BAN_REASONS.map(r => `
        <label style="display:flex;align-items:center;gap:10px;padding:10px 12px;border:1.5px solid #e5e7eb;border-radius:10px;margin-bottom:8px;cursor:pointer;">
          <input type="radio" name="admin-ban-reason" value="${r}" style="accent-color:#dc2626;">
          <span style="font-size:.85rem;font-weight:700;color:#111;">${r}</span>
        </label>`).join("")}
      <label style="display:flex;align-items:center;gap:10px;padding:10px 12px;border:1.5px solid #e5e7eb;border-radius:10px;margin-bottom:8px;cursor:pointer;">
        <input type="radio" name="admin-ban-reason" value="other" style="accent-color:#dc2626;">
        <span style="font-size:.85rem;font-weight:700;color:#111;">その他</span>
      </label>
      <textarea id="admin-ban-custom-reason" placeholder="その他の理由（任意）"
        style="width:100%;border:1.5px solid #e5e7eb;border-radius:10px;padding:10px;font-size:.83rem;resize:none;outline:none;height:72px;margin-top:4px;box-sizing:border-box;"></textarea>
      <div style="margin-top:8px;padding:10px;background:#fef2f2;border-radius:8px;font-size:.75rem;color:#9ca3af;line-height:1.6;">
        ※ BANされたユーザーには通知が届きます。100日以内に異議申し立てができます。
      </div>
      <div style="display:flex;gap:8px;margin-top:16px;">
        <button onclick="document.getElementById('admin-ban-modal').remove()"
          style="flex:1;padding:12px;border:1.5px solid #e5e7eb;border-radius:10px;font-weight:700;font-size:.85rem;background:#fff;cursor:pointer;">キャンセル</button>
        <button onclick="window._adminBanConfirm('${uid}','${escHtml(name)}')"
          style="flex:1;padding:12px;background:#dc2626;color:#fff;border:none;border-radius:10px;font-weight:700;font-size:.85rem;cursor:pointer;">BANする</button>
      </div>
    </div>`;
  document.body.appendChild(modal);
};

window._adminBanConfirm = async (uid, name) => {
  const radioReason  = document.querySelector('input[name="admin-ban-reason"]:checked')?.value;
  const customReason = document.getElementById("admin-ban-custom-reason")?.value?.trim();
  if (!radioReason) { showToast("理由を選択してください","error"); return; }
  const reason = radioReason === "other" ? (customReason || "その他") : radioReason;
  try {
    await updateDoc(doc(db,"artifacts",APP_ROOM_ID,"public","data","users",uid), {
      isBanned: true, banReason: reason, banAt: serverTimestamp(),
      banAppealDeadline: new Date(Date.now() + 100*24*60*60*1000),
    });
    await setDoc(doc(db,"artifacts",APP_ROOM_ID,"public","data","ban_records",uid), {
      uid, name, reason, bannedAt: serverTimestamp(),
      appealDeadline: new Date(Date.now() + 100*24*60*60*1000), status: "banned",
    });
    const { addDoc: _addDoc } = await import("https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js");
    await _addDoc(collection(db,"artifacts",APP_ROOM_ID,"public","data","notification_history",uid,"items"), {
      title: "⛔ アカウントがBANされました",
      body: `理由：${reason}。100日以内に異議申し立てができます。`,
      type: "ban", reason, isRead: false, canAppeal: true, timestamp: serverTimestamp(),
    });
    document.getElementById("admin-ban-modal")?.remove();
    showToast(`「${name}」をBANしました`, "success");
  } catch(e) { showToast("エラー: "+e.message, "error"); }
};

window.deleteDetailPost = async function(postId) {
  if (!postId) return;
  if (!confirm("この投稿を完全に削除しますか？\n※添付画像も削除されます。この操作は取り消せません。")) return;
  try {
    if (typeof window.deletePostWithImages === "function") await window.deletePostWithImages(postId);
    else await deleteDoc(doc(db,"artifacts",APP_ROOM_ID,"public","data","problems",postId));
    showToast("投稿を削除しました","success"); closeDetail();
    if (typeof window.renderTimeline === "function") window.renderTimeline();
  } catch(e) { showToast("削除に失敗しました: " + e.message, "error"); }
};

window._toggleDiscussAnon = async function(postId) {
  const { currentUser } = getState();
  if (!currentUser || _discussPost?.authorId !== currentUser.uid) return;
  if (_discussPost?.isAnonymous === false) { showToast("匿名化はすでにOFFです（再設定不可）","info"); return; }
  if (!confirm("匿名化をOFFにしますか？\n一度OFFにすると再設定できません。\n全員の本名・アイコンが表示されるようになります。")) return;
  try {
    await updateDoc(doc(db,"artifacts",APP_ROOM_ID,"public","data","problems",postId), { isAnonymous: false });
    _discussPost.isAnonymous = false;
    showToast("匿名化をOFFにしました","success");
    _updateDetailMenu(_discussPost);
    const notice = document.getElementById(`fb-anon-notice-${postId}`);
    if (notice) notice.innerHTML = "";
    _renderCommentsList(postId);
    _loadAvatarsInContainer(document.getElementById("detail-content"));
  } catch(e) { showToast("設定に失敗しました: " + e.message,"error"); }
};

function _renderAnonNotice(postId) {
  const listEl = document.getElementById(`fb-list-${postId}`); if (!listEl) return;
  let notice = document.getElementById(`fb-anon-notice-${postId}`);
  if (!notice) {
    notice = document.createElement("div");
    notice.id = `fb-anon-notice-${postId}`;
    listEl.parentElement.insertBefore(notice, listEl);
  }
  notice.innerHTML = `<div class="fb-anon-notice"><i class="fa-solid fa-user-secret fb-anon-notice-icon"></i><div>回答の評価が公平になるよう、このスレッドでは名前・アイコンを匿名表示にしています。<br><strong>あなた自身の投稿は、自分のページには自分の名前で表示されます</strong>（他の人には匿名表示）。</div></div>`;
}

window._toggleDiscussBlock = async function(postId, currentlyBlocked) {
  const { currentUser } = getState();
  if (!currentUser || _discussPost?.authorId !== currentUser.uid) return;
  const newVal = !currentlyBlocked;
  const msg = newVal ? "新規投稿をブロックしますか？\n以後、誰も新しい回答・返信ができなくなります。" : "投稿ブロックを解除しますか？\n再び回答・返信ができるようになります。";
  if (!confirm(msg)) return;
  try {
    await updateDoc(doc(db,"artifacts",APP_ROOM_ID,"public","data","problems",postId), { isPostBlocked: newVal });
    _discussPost.isPostBlocked = newVal;
    showToast(newVal ? "新規投稿をブロックしました" : "投稿ブロックを解除しました","success");
    await _renderDiscussDetail(postId, _discussPost);
  } catch(e) { showToast("設定に失敗しました: " + e.message,"error"); }
};

function _getCloseStatus(post, comments) {
  const topLevel   = comments.filter(c => !c.replyToId);
  const answerers  = new Set(topLevel.filter(c => c.authorId !== post.authorId).map(c => c.authorId));
  const totalLikes = topLevel.reduce((sum, c) => sum + (c.likes || 0), 0);
  const daysOld    = (Date.now() - (post.timestamp?.toDate?.().getTime() ?? Date.now())) / 86400000;
  return { userCount: answerers.size, totalLikes, daysOld: Math.floor(daysOld), canClose: answerers.size >= 5 && totalLikes >= 10 && daysOld >= 10 };
}

function _findChampions(comments) {
  const topLevel = comments.filter(c => !c.replyToId);
  if (!topLevel.length) return { likeChamp: null, insightChamp: null };
  const likeChamp    = topLevel.reduce((a, b) => (b.likes    || 0) > (a.likes    || 0) ? b : a);
  const insightChamp = topLevel.reduce((a, b) => (b.insights || 0) > (a.insights || 0) ? b : a);
  return { likeChamp: (likeChamp.likes||0) > 0 ? likeChamp : null, insightChamp: (insightChamp.insights||0) > 0 ? insightChamp : null };
}

export async function openDetail(postId, commentIdOverride) {
  if (!postId) return;
  const urlParams = new URLSearchParams(location.search);
  const targetCommentId = commentIdOverride ?? urlParams.get("comment") ?? null;
  const { listUid, listId } = getPlaylistContext();
  const detailParams = new URLSearchParams();
  if (targetCommentId) detailParams.set("comment", targetCommentId);
  if (listUid && listId) {
    detailParams.set("listUid", listUid);
    detailParams.set("listId", listId);
  }
  // The actual URL will be updated by updatePageSEO after post data is loaded.
  const tm = document.getElementById("comment-thread-modal");
  if (tm) { tm.classList.remove("open"); tm.style.display = "none"; }
  const im = document.getElementById("so-img-modal"); if (im) im.style.display = "none";
  document.getElementById("fbc-ctx-menu")?.remove();
  document.getElementById("admin-hide-comment-modal")?.remove();
  document.body.style.overflow = "";
  _discussComments = []; _discussPostId = null; _discussPost = null;
  _discussSortMode = "new"; _activeReplyId = null; _editingCommentId = null;
  const dv = document.getElementById("detail-view"), fab = document.getElementById("fab-btn");
  if (dv) { dv.scrollTop = 0; dv.classList.remove("hidden"); dv.style.display = "flex"; }
  if (fab) fab.style.display = "none";
  dv?.classList.remove("discuss-mode");
  setState({ currentDetailPostId: postId, currentPage: 0 });
  _renderSkeleton();
  if (listUid && listId) await loadPlaylist(listUid, listId);
  setCurrentPost(postId);
  const { allPostsCache, isAdmin, currentUser } = getState();
  let post = allPostsCache?.find(p => p.id === postId);
  if (!post) {
    for (let _retry = 0; _retry < 4; _retry++) {
      try {
        const snap = await getDoc(doc(db,"artifacts",APP_ROOM_ID,"public","data","problems",postId));
        if (snap.exists()) { post = { id: snap.id, ...snap.data() }; break; }
        break;
      } catch(err) {
        console.warn("[openDetail] getDoc失敗 retry=" + _retry, err?.message);
        // AppCheckトークン取得待ち（リロード直後は遅延が必要）
        const wait = _retry === 0 ? 1500 : 1000 * _retry;
        if (_retry < 3) await new Promise(r => setTimeout(r, wait));
      }
    }
  }
  if (!post || (post.isPrivate && post.authorId !== currentUser?.uid && !isAdmin)) {
    // デバッグ: トースト表示
    const { showToast: _st } = await import("./ui.js");
    _st?.("404: post=" + (post?"あり":"なし") + " id=" + postId, "error");
    show404View?.(); return;
  }
  // Update history state with the new URL format after post data is available
  const newPostUrl = clientBuildPostUrl(post);
  const detailQuery = detailParams.toString();
  window.history.pushState({}, "", `${newPostUrl}${detailQuery ? `?${detailQuery}` : ""}`);
  updatePageSEO?.(post); // This will set canonical and OGP meta tags
  window._detailPostId = postId;
  if (post.style === "discuss") {
    await _renderDiscussDetail(postId, post);
  } else {
    renderDetailContent(post);
    requestAnimationFrame(() => {
      initCommentListener(postId, targetCommentId);
      _initCommentInputArea(postId);
    });
  }
  requestAnimationFrame(() => {
    if (dv) dv.scrollTop = 0;
    if (isInPlaylist()) {
      const wrap = document.getElementById("detail-author-card-wrap");
      if (wrap) renderPlaylistNav(wrap, nextPostId => openDetail(nextPostId));
      else { const container = document.getElementById("detail-content"); if (container) renderPlaylistNav(container, nextPostId => openDetail(nextPostId)); }
    }
    _renderRelatedPosts(post);

    // SSR用の静的テキストを除去
    document.getElementById("ssr-seo")?.remove();

    // ★ パンくずをSSRから受け取って投稿末尾に挿入
    const breadcrumbHtml = window.__BREADCRUMB_HTML__;
    if (breadcrumbHtml) {
        const answersSection = document.getElementById("detail-answers-section");
        if (answersSection && answersSection.parentElement) {
            const breadcrumbEl = document.createElement("div");
            breadcrumbEl.innerHTML = breadcrumbHtml;
            answersSection.parentElement.insertBefore(breadcrumbEl, answersSection);
        }
        window.__BREADCRUMB_HTML__ = null;
    }

  });
}
window.openDetail = openDetail;

function _initCommentInputArea(postId) {
  const ta  = document.getElementById("comment-input");
  const cnt = document.getElementById("comment-char-count");
  if (!ta) return;
  ta.addEventListener("keydown", e => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); submitAnswer(postId); }
  });
  ta.addEventListener("input", () => {
    if (cnt) { cnt.textContent = `${ta.value.length} / ${MAX_CHARS}`; cnt.classList.toggle("over", ta.value.length > MAX_CHARS); }
    ta.classList.toggle("over", ta.value.length > MAX_CHARS);
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, 140) + "px";
  });
}

window._onCtaPostClick = () => {
  const { isGuestMode } = getState();
  if (isGuestMode) { window._requireLogin?.("post"); return; }
  window.location.href = "edit.html";
};

async function _renderRelatedPosts(post) {
  const wrap = document.getElementById("detail-related-posts"); if (!wrap) return;
  const tags = post.tags || [];
  if (tags.length === 0) { wrap.innerHTML = ""; return; }
  try {
    const col  = collection(db, "artifacts", APP_ROOM_ID, "public", "data", "problems");
    const q    = query(col, where("tags", "array-contains", tags[0]), limit(10));
    const snap = await getDocs(q);
    const related = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      .filter(p => p.id !== post.id && !p.isPrivate)
      .sort(() => Math.random() - 0.5).slice(0, 5);
    if (related.length === 0) { wrap.innerHTML = ""; return; }
    wrap.innerHTML = `<div class="so-related-wrap">
      <div class="so-related-header"><i class="fa-solid fa-thumbtack"></i> 関連する投稿</div>
      <div class="so-related-list">${related.map(p =>
        `<a class="so-related-item" href="${clientBuildPostUrl(p)}" onclick="event.preventDefault(); window.openDetail('${p.id}')" style="text-decoration:none; display:block;">
          <div class="so-related-title">${escHtml(p.text)}</div>
          <div class="so-related-meta">
            <span>${escHtml(p.authorName||"")}</span>
            ${(p.tags||[]).slice(0,2).map(t=>`<span class="so-related-tag">#${escHtml(t)}</span>`).join("")}
          </div>
        </a>`).join("")}
      </div></div>`;
  } catch(e) { wrap.innerHTML = ""; }
}

export function closeDetail() { _hideDetailView(); window.history.pushState({}, "", "/post/"); }
window.closeDetail = closeDetail;

async function _renderDiscussDetail(postId, post) {
  const dv = document.getElementById("detail-view"), dc = document.getElementById("detail-content");
  if (!dv || !dc) return;
  _discussPostId = postId; _discussPost = post;
  dv.classList.add("discuss-mode");
  const { currentUser, isGuestMode } = getState();
  const isClosed      = !!post.isClosed;
  const isAnonymous   = post.isAnonymous !== false;
  const isPostBlocked = !!post.isPostBlocked;
  const isAuthor      = !!(currentUser && post.authorId === currentUser.uid);
  const myUid         = currentUser?.uid || "";
  const pt            = post.timestamp?.toDate?.().getTime() ?? Date.now();
  const displayName   = _resolveDisplayName(post.authorId, post.authorName, postId, post.authorId, post, myUid);
  const authorAvHtml  = _avatarHtml(post.authorId, post.authorName, post, myUid, "post");
  const authorNameClickable = (isClosed || isAuthor) ? "clickable" : "";
  const authorHref          = (isClosed || isAuthor) ? `href="mypage.html?uid=${_esc(post.authorId)}"` : "";
  const likes  = post.likes || 0;
  const liked  = localStorage.getItem("liked_" + postId) === "true";
  const cc     = post.commentCount || 0;
  const body   = (post.explanation || "").replace(/<[^>]*>/g,"").replace(/\{\{[^}]*\}\}/g,"").trim();
  let imgHtml  = "";
  if (post.images?.length) {
    const src = typeof post.images[0] === "string" ? post.images[0] : post.images[0]?.src;
    if (src) imgHtml = `<img class="fb-img" src="${_esc(src)}" alt="" onclick="window._openImageModal&&window._openImageModal('${_esc(src)}')">`;
  }
  const tagsHtml = (post.tags || []).length > 0
    ? `<div class="fb-tags">${post.tags.map(t=>`<button class="fb-tag" data-hashtag="${_esc(t)}">#${_esc(t)}</button>`).join("")}</div>` : "";
  const closedBannerHtml  = isClosed ? `<div class="fb-closed-banner"><i class="fa-solid fa-circle-check" style="font-size:1rem;"></i> 解決済み — この質問は締め切られました</div>${_renderChampionBadges(post)}` : "";
  const blockedBannerHtml = isPostBlocked ? `<div class="fb-blocked-banner"><i class="fa-solid fa-ban"></i> 質問者により新規投稿がブロックされています</div>` : "";
  let inputAreaHtml = "";
  if (isPostBlocked) {
    inputAreaHtml = blockedBannerHtml;
  } else if (isGuestMode) {
    inputAreaHtml = `<div class="fb-login-prompt"><span class="fb-login-text">回答するにはログインが必要です</span><button class="fb-login-btn" onclick="selectGoogleLogin()"><i class="fab fa-google"></i> ログイン</button></div>`;
  } else {
    inputAreaHtml = `<div class="fb-input-wrap"><div class="fb-input-av" id="fb-my-av-${postId}" style="background:#9ca3af;">${_initial(currentUser?.displayName || "?")}</div><div class="fb-input-inner"><textarea id="fb-ta-${postId}" class="fb-input-ta" rows="1" placeholder="回答を追加..." oninput="this.style.height='auto';this.style.height=this.scrollHeight+'px';document.getElementById('fb-submit-${postId}').disabled=!this.value.trim();"></textarea><div class="fb-input-actions"><button class="fb-btn-cancel" onclick="var t=document.getElementById('fb-ta-${postId}');t.value='';t.style.height='auto';document.getElementById('fb-submit-${postId}').disabled=true;">キャンセル</button><button class="fb-btn-submit" id="fb-submit-${postId}" disabled onclick="window._submitDiscussAnswer('${postId}')">回答する</button></div></div></div>`;
  }
  dc.innerHTML = `
    <div class="fb-card">
      ${closedBannerHtml}
      <div class="fb-author-row">
        ${authorAvHtml}
        <div style="flex:1;min-width:0;">
          <a ${authorHref} class="fb-author-name ${authorNameClickable}" style="text-decoration:none;">${_esc(displayName)}</a>
          <div class="fb-post-time"><span>${_relTime(pt)}</span><span>·</span><i class="fa-solid fa-earth-asia" style="font-size:10px;"></i>
            ${isAnonymous ? '<span style="font-size:.68rem;color:#9ca3af;"><i class="fa-solid fa-user-secret"></i> 匿名</span>' : ""}
          </div>
        </div>
        ${!isGuestMode ? `<button onclick="window.openReportModal&&window.openReportModal('post','${_esc(postId)}')" style="background:none;border:none;cursor:pointer;color:#ccc;font-size:.75rem;padding:4px 8px;border-radius:8px;font-family:inherit;" title="通報"><i class="fa-solid fa-flag"></i></button>` : ""}
      </div>
      <div class="fb-question">${_esc(post.text || "")}</div>
      ${body ? `<div class="fb-body">${_esc(body)}</div>` : ""}
      ${imgHtml}${tagsHtml}
      <div class="fb-stats">
        <div class="fb-stats-likes" id="fb-likes-row-${postId}">${likes > 0 ? `<div class="fb-like-dot"><i class="fa-solid fa-thumbs-up" style="font-size:9px;"></i></div><span style="margin-left:4px;">${likes}</span>` : ""}</div>
        <span id="fb-cc-${postId}" class="fb-stats-cc">${cc > 0 ? cc + "件の回答" : ""}</span>
      </div>
      <div class="fb-actions">
        <button class="fb-action-btn${liked?" liked":""}" id="fb-like-btn-${postId}" onclick="window._fbLike('${postId}',this)">
          <i class="fa-${liked?"solid":"regular"} fa-thumbs-up" style="font-size:1rem;"></i>
          <span id="fb-like-label-${postId}">いいね${likes > 0 ? " · " + likes : ""}</span>
        </button>
        <button class="fb-action-btn" id="fb-answer-btn-${postId}" onclick="document.getElementById('fb-ta-${postId}')?.focus()" ${isPostBlocked?"disabled":""}>
          <i class="fa-regular fa-comment" style="font-size:1rem;"></i>
          <span>${isPostBlocked ? "投稿ブロック中" : "回答する"}</span>
        </button>
      </div>
    </div>
    <div class="fb-comments-wrap">
      <div class="fb-sort-tabs">
        <button class="fb-sort-tab active" data-mode="new" onclick="window._setDiscussSort('new')">新着順</button>
        <button class="fb-sort-tab" data-mode="popular" onclick="window._setDiscussSort('popular')">人気順</button>
      </div>
      <div id="fb-input-area-${postId}">${inputAreaHtml}</div>
      <div id="fb-anon-notice-${postId}"></div>
      <div id="fb-list-${postId}"><div style="text-align:center;padding:24px;color:#909090;font-size:.85rem;"><i class="fa-solid fa-spinner fa-spin"></i></div></div>
    </div>
    <div style="height:48px;"></div>`;
  _updateDetailMenu(post);
  if (currentUser && !isGuestMode) {
    _getUserData(myUid).then(ud => {
      const avEl = document.getElementById(`fb-my-av-${postId}`); if (!avEl) return;
      if (ud.iconImageUrl) { avEl.innerHTML = `<img src="${_esc(ud.iconImageUrl)}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`;avEl.style.background = "transparent"; }
      else { const bc = (ud.barColor||ud.mainColor||"").startsWith("#") ? (ud.barColor||ud.mainColor) : null; avEl.style.background = bc || _avatarColor(currentUser.displayName || "?"); }
    });
  }
  dc.querySelectorAll(".fb-tag").forEach(el => {
    el.addEventListener("click", () => {
      const tag = el.dataset.hashtag; if (!tag) return;
      setState({ searchQuery: "#" + tag });
      const inp = document.getElementById("search-input"); if (inp) inp.value = "#" + tag;
      closeDetail(); window.renderTimeline?.();
    });
  });
  try {
    const snap = await getDocs(query(collection(db,"artifacts",APP_ROOM_ID,"public","data","problems",postId,"comments"), orderBy("timestamp","asc")));
    _discussComments = snap.docs.map(d => ({ id: d.id, likes: 0, insights: 0, ...d.data() }));
  } catch(e) { console.warn("[Discuss]", e.message); }
  if (!isGuestMode && currentUser && !isPostBlocked) {
    const alreadyAnswered = _discussComments.some(c => !c.replyToId && c.authorId === currentUser.uid);
    if (alreadyAnswered) _setAnsweredState(postId);
  }
  if (isAnonymous) _renderAnonNotice(postId);
  _renderCommentsList(postId);

  // ★ SEO フッター (discuss モード)
  renderSeoFooter(post, dc);
  _loadAvatarsInContainer(dc);
}

function _renderChampionBadges(post) {
  const badges = [];
  if (post.likeChampName)    badges.push(`<div class="fb-champ-badge fb-champ-like"><i class="fa-solid fa-thumbs-up"></i> いいね大将: <strong>${_esc(post.likeChampName)}</strong></div>`);
  if (post.insightChampName) badges.push(`<div class="fb-champ-badge fb-champ-insight"><i class="fa-solid fa-lightbulb"></i> 分かる大将: <strong>${_esc(post.insightChampName)}</strong></div>`);
  return badges.length ? `<div class="fb-champion-wrap">${badges.join("")}</div>` : "";
}

function _setAnsweredState(postId) {
  const inputArea = document.getElementById(`fb-input-area-${postId}`);
  if (inputArea && !_discussPost?.isPostBlocked) {
    inputArea.innerHTML = `<div style="padding:12px 16px;font-size:.82rem;color:#1877f2;border-bottom:1px solid #e4e6eb;display:flex;align-items:center;gap:6px;font-weight:700;"><i class="fa-solid fa-circle-check"></i>回答済み — 各回答の「返信」から追加コメントができます</div>`;
  }
  const answerBtn = document.getElementById(`fb-answer-btn-${postId}`);
  if (answerBtn) { answerBtn.disabled = true; answerBtn.classList.add("liked"); answerBtn.innerHTML = '<i class="fa-solid fa-circle-check" style="font-size:1rem;"></i><span>回答済み</span>'; }
}

function _renderCommentsList(postId) {
  const listEl = document.getElementById(`fb-list-${postId}`); if (!listEl) return;
  const { currentUser } = getState();
  const myUid          = currentUser?.uid || "";
  const isClosed       = !!_discussPost?.isClosed;
  const likeChampId    = _discussPost?.likeChampId    || null;
  const insightChampId = _discussPost?.insightChampId || null;
  const SEVEN_DAYS_MS  = 7 * 24 * 60 * 60 * 1000;

  const topLevel = _discussComments.filter(c => !c.replyToId);
  const replyMap = {};
  _discussComments.filter(c => c.replyToId).forEach(r => {
    if (!replyMap[r.replyToId]) replyMap[r.replyToId] = [];
    replyMap[r.replyToId].push(r);
  });

  topLevel.sort((a, b) => {
    const aOwn = a.authorId === myUid ? 0 : 1, bOwn = b.authorId === myUid ? 0 : 1;
    if (aOwn !== bOwn) return aOwn - bOwn;
    if (_discussSortMode === "popular") return (b.likes || 0) - (a.likes || 0);
    return (a.timestamp?.seconds || 0) - (b.timestamp?.seconds || 0);
  });
  Object.values(replyMap).forEach(arr => arr.sort((a, b) => (a.timestamp?.seconds||0) - (b.timestamp?.seconds||0)));

  const visibleTopLevel = topLevel.filter(c => {
    if (!c.isDeleted) return true;
    const deletedMs = c.deletedAt?.toDate?.().getTime() ?? 0;
    return !deletedMs || Date.now() - deletedMs <= SEVEN_DAYS_MS;
  });

  if (visibleTopLevel.length === 0 && topLevel.length === 0) {
    listEl.innerHTML = `<div class="fb-empty-msg">まだ回答がありません。最初に回答してみましょう！</div>`;
    return;
  }
  if (visibleTopLevel.length === 0) {
    listEl.innerHTML = `<div class="fb-empty-msg">表示できる回答がありません。</div>`;
    return;
  }

  listEl.innerHTML = visibleTopLevel.map(c =>
    _commentItemHtml(c, replyMap[c.id] || [], postId, myUid, isClosed, likeChampId, insightChampId)
  ).join("");
  _loadAvatarsInContainer(listEl);
}

function _commentItemHtml(c, replies, postId, myUid, isClosed, likeChampId, insightChampId) {
  const id = c.id;
  const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
  const { isAdmin, isGuestMode } = getState();

  if (c.isDeleted) {
    const deletedMs = c.deletedAt?.toDate?.().getTime() ?? 0;
    if (deletedMs && Date.now() - deletedMs > SEVEN_DAYS_MS) return '';
    const repT = replies.length > 0
      ? `<button class="fbc-replies-toggle" id="frtog-${id}" onclick="window._toggleRepliesList('${id}')"><i class="fa-solid fa-chevron-down"></i> ${replies.length}件の返信</button>` : '';
    const repH = `<div class="fbc-replies-wrap"><div class="fbc-replies-list" id="frl-${id}"><div id="frl-items-${id}">${replies.map(r => _replyItemHtml(r, postId, myUid, isClosed)).join('')}</div></div></div>`;
    return `<div class="fbc-item" id="fci-${id}"><div class="fbc-deleted-placeholder"><i class="fa-solid fa-circle-minus" style="font-size:.72rem;flex-shrink:0;"></i>コメントは削除されました</div>${repT}${repH}</div>`;
  }

  if (c.isAdminHidden && !isAdmin) {
    return `<div class="fbc-item" id="fci-${id}"><div class="fbc-admin-hidden-notice"><i class="fa-solid fa-eye-slash" style="font-size:.75rem;flex-shrink:0;"></i>このコメントは管理者により非公開にされました</div></div>`;
  }

  const name      = _resolveDisplayName(c.authorId, c.authorName, postId, _discussPost?.authorId, _discussPost, myUid);
  const isOwn     = c.authorId === myUid;
  const t         = c.timestamp?.toDate?.().getTime() ?? Date.now();
  const likes     = c.likes    || 0;
  const insights  = c.insights || 0;
  const liked     = localStorage.getItem(`liked_comment_${id}`)     === "true";
  const insighted = localStorage.getItem(`insighted_comment_${id}`) === "true";
  const isBlocked = !!_discussPost?.isPostBlocked;

  const editedLabel       = c.isEdited ? `<span class="fbc-edited-label">（編集済み）</span>` : "";
  const likeChampBadge    = (isClosed && c.authorId === likeChampId)    ? '<span class="fbc-champ-tag fbc-champ-tag-like"><i class="fa-solid fa-thumbs-up"></i> いいね大将</span>'    : "";
  const insightChampBadge = (isClosed && c.authorId === insightChampId) ? '<span class="fbc-champ-tag fbc-champ-tag-insight"><i class="fa-solid fa-lightbulb"></i> 分かる大将</span>' : "";
  const adminHiddenBadge  = (c.isAdminHidden && isAdmin)
    ? `<span style="font-size:.6rem;background:#fee2e2;color:#dc2626;padding:1px 6px;border-radius:8px;font-weight:700;margin-left:4px;"><i class="fa-solid fa-eye-slash" style="font-size:.55rem;"></i> 非公開中</span>` : '';

  const nameClickable = (isClosed || isOwn) ? "clickable" : "";
  const nameHref      = (isClosed || isOwn) ? `href="mypage.html?uid=${_esc(c.authorId)}"` : "";
  const avHtml        = _avatarHtml(c.authorId, c.authorName, _discussPost, myUid, "comment");

  const text = c.text || "";
  const textHtml = text.length <= 100
    ? `<div class="fbc-text" id="fct-${id}">${_esc(text)}</div>`
    : `<div class="fbc-text" id="fct-${id}" data-expanded="0">${_esc(text.slice(0,100))}…<button class="fbc-read-more" onclick="window._toggleReadMore('${id}')">続きを読む</button></div>`;

  const repliesToggle = replies.length > 0
    ? `<button class="fbc-replies-toggle" id="frtog-${id}" onclick="window._toggleRepliesList('${id}')"><i class="fa-solid fa-chevron-down"></i> ${replies.length}件の返信</button>` : "";

  const repliesHtml = `
    <div class="fbc-replies-wrap">
      <div class="fbc-replies-list" id="frl-${id}">
        ${!isGuestMode && !isBlocked ? `
        <div class="fbc-reply-input-wrap" id="fri-${id}">
          <div class="fbc-reply-av" id="fri-av-${id}" style="background:#9ca3af;">${_initial(getState().currentUser?.displayName||"?")}</div>
          <div class="fbc-reply-inner">
            <textarea id="frta-${id}" class="fbc-reply-ta" rows="1" placeholder="ここにコメントを入力"
              oninput="this.style.height='auto';this.style.height=this.scrollHeight+'px';document.getElementById('frsub-${id}').disabled=!this.value.trim();"></textarea>
            <div class="fbc-reply-actions-row">
              <button class="fb-btn-cancel" onclick="window._closeReplyInput('${id}')">キャンセル</button>
              <button class="fb-btn-submit" id="frsub-${id}" disabled onclick="window._submitDiscussReply('${postId}','${id}')">返信する</button>
            </div>
          </div>
        </div>` : ""}
        <div id="frl-items-${id}">${replies.map(r => _replyItemHtml(r, postId, myUid, isClosed)).join("")}</div>
      </div>
    </div>`;

  return `<div class="fbc-item" id="fci-${id}">
    ${!isGuestMode ? `<button class="fbc-menu-btn" onclick="window._openCommentMenu('${postId}','${id}',event)" title="メニュー"><i class="fa-solid fa-ellipsis-vertical"></i></button>` : ""}
    <div class="fbc-row">
      ${avHtml}
      <div class="fbc-content">
        <div class="fbc-header">
          <a ${nameHref} class="fbc-name ${nameClickable}" style="text-decoration:none;">${_esc(name)}</a>
          ${likeChampBadge}${insightChampBadge}${adminHiddenBadge}
          <span class="fbc-time">${_relTime(t)}</span>
          ${editedLabel}
        </div>
        ${textHtml}
        <div class="fbc-actions">
          <button class="fbc-like-btn${liked?" liked":""}" id="fcl-${id}" onclick="window._likeComment('${postId}','${id}',this)">
            <span class="fbc-like-icon"><i class="fa-${liked?"solid":"regular"} fa-thumbs-up"></i></span>
            <span id="fcl-cnt-${id}" class="fbc-like-count">${likes>0?likes:""}</span>
          </button>
          <button class="fbc-insight-btn${insighted?" insighted":""}" id="fci-ins-${id}" onclick="window._insightComment('${postId}','${id}',this)">
            <span class="fbc-insight-icon"><i class="fa-${insighted?"solid":"regular"} fa-lightbulb"></i></span>
            <span id="fci-ins-cnt-${id}" class="fbc-insight-count">${insights>0?insights:""}</span>
          </button>
          ${!isGuestMode && !isBlocked ? `<button class="fbc-text-btn" id="fcrb-${id}" onclick="window._toggleReplyInput('${id}','${postId}')">返信</button>` : ""}
          ${isOwn && !isBlocked ? `<button class="fbc-text-btn" onclick="window._startEditComment('${postId}','${id}')">編集</button>` : ""}
        </div>
      </div>
    </div>
    ${repliesToggle}
    ${repliesHtml}
  </div>`;
}

function _replyItemHtml(r, postId, myUid, isClosed) {
  const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
  const { isAdmin, isGuestMode } = getState();

  if (r.isDeleted) {
    const deletedMs = r.deletedAt?.toDate?.().getTime() ?? 0;
    if (deletedMs && Date.now() - deletedMs > SEVEN_DAYS_MS) return '';
    return `<div class="fbc-reply-item" id="fci-${r.id}"><div class="fbc-deleted-placeholder" style="padding-left:0;"><i class="fa-solid fa-circle-minus" style="font-size:.68rem;flex-shrink:0;"></i>コメントは削除されました</div></div>`;
  }

  if (r.isAdminHidden && !isAdmin) {
    return `<div class="fbc-reply-item" id="fci-${r.id}"><div class="fbc-admin-hidden-notice"><i class="fa-solid fa-eye-slash" style="font-size:.72rem;flex-shrink:0;"></i>このコメントは管理者により非公開にされました</div></div>`;
  }

  const name      = _resolveDisplayName(r.authorId, r.authorName, postId, _discussPost?.authorId, _discussPost, myUid);
  const t         = r.timestamp?.toDate?.().getTime() ?? Date.now();
  const likes     = r.likes || 0;
  const liked     = localStorage.getItem(`liked_comment_${r.id}`) === "true";
  const isOwn     = r.authorId === myUid;
  const isBlocked = !!_discussPost?.isPostBlocked;

  const editedLabel   = r.isEdited ? `<span class="fbc-edited-label">（編集済み）</span>` : "";
  const nameClickable = (isClosed || isOwn) ? "clickable" : "";
  const nameHref      = (isClosed || isOwn) ? `href="mypage.html?uid=${_esc(r.authorId)}"` : "";
  const avHtml        = _avatarHtml(r.authorId, r.authorName, _discussPost, myUid, "reply");
  const adminHiddenBadge = (r.isAdminHidden && isAdmin)
    ? `<span style="font-size:.58rem;background:#fee2e2;color:#dc2626;padding:1px 5px;border-radius:8px;font-weight:700;margin-left:4px;"><i class="fa-solid fa-eye-slash" style="font-size:.5rem;"></i> 非公開中</span>` : '';

  const text = r.text || "";
  const textHtml = text.length <= 100
    ? `<div class="fbc-reply-text">${_esc(text)}</div>`
    : `<div class="fbc-reply-text" id="fct-${r.id}" data-expanded="0">${_esc(text.slice(0,100))}…<button class="fbc-read-more" onclick="window._toggleReadMore('${r.id}')">続きを読む</button></div>`;

  return `<div class="fbc-reply-item" id="fci-${r.id}">
    ${!isGuestMode ? `<button class="fbc-menu-btn" style="top:4px;" onclick="window._openCommentMenu('${postId}','${r.id}',event)" title="メニュー"><i class="fa-solid fa-ellipsis-vertical"></i></button>` : ""}
    <div class="fbc-reply-row">
      ${avHtml}
      <div class="fbc-reply-content">
        <div class="fbc-header">
          <a ${nameHref} class="fbc-reply-name ${nameClickable}" style="text-decoration:none;">${_esc(name)}</a>
          ${adminHiddenBadge}
          <span class="fbc-time">${_relTime(t)}</span>
          ${editedLabel}
        </div>
        ${textHtml}
        <div class="fbc-reply-actions">
          <button class="fbc-like-btn${liked?" liked":""}" id="fcl-${r.id}" onclick="window._likeComment('${postId}','${r.id}',this)">
            <span class="fbc-like-icon"><i class="fa-${liked?"solid":"regular"} fa-thumbs-up"></i></span>
            <span id="fcl-cnt-${r.id}" class="fbc-like-count">${likes>0?likes:""}</span>
          </button>
          ${isOwn && !isBlocked ? `<button class="fbc-text-btn" onclick="window._startEditComment('${postId}','${r.id}')">編集</button>` : ""}
        </div>
      </div>
    </div>
  </div>`;
}

window._setDiscussSort = mode => {
  _discussSortMode = mode;
  document.querySelectorAll(".fb-sort-tab").forEach(btn => btn.classList.toggle("active", btn.dataset.mode === mode));
  _renderCommentsList(_discussPostId);
};

window._toggleReadMore = commentId => {
  const c = _discussComments.find(x => x.id === commentId); if (!c) return;
  const el = document.getElementById(`fct-${commentId}`); if (!el) return;
  const isExp = el.dataset.expanded === "1";
  if (isExp) {
    el.innerHTML = _esc((c.text||"").slice(0,100)) + `…<button class="fbc-read-more" onclick="window._toggleReadMore('${commentId}')">続きを読む</button>`;
    el.dataset.expanded = "0";
  } else {
    el.innerHTML = _esc(c.text||"") + `<button class="fbc-read-more" onclick="window._toggleReadMore('${commentId}')">一部表示</button>`;
    el.dataset.expanded = "1";
  }
};

window._likeComment = async (postId, commentId, btn) => {
  const { isGuestMode } = getState();
  if (isGuestMode) { window._requireLogin?.("like"); return; }
  const key   = `liked_comment_${commentId}`;
  const liked = localStorage.getItem(key) === "true";
  const nv    = !liked;
  localStorage.setItem(key, String(nv));
  const c = _discussComments.find(x => x.id === commentId);
  if (c) c.likes = Math.max(0, (c.likes||0) + (nv?1:-1));
  const cnt  = document.getElementById(`fcl-cnt-${commentId}`);
  const icon = btn.querySelector("i");
  btn.className = `fbc-like-btn${nv?" liked":""}`;
  if (icon) icon.className = nv ? "fa-solid fa-thumbs-up" : "fa-regular fa-thumbs-up";
  if (cnt) cnt.textContent = (c && c.likes > 0) ? c.likes : "";
  try {
    await updateDoc(doc(db,"artifacts",APP_ROOM_ID,"public","data","problems",postId,"comments",commentId), { likes: increment(nv?1:-1) });
  } catch(e) {
    localStorage.setItem(key, String(liked));
    if (c) c.likes = Math.max(0,(c.likes||0)+(liked?1:-1));
    btn.className = `fbc-like-btn${liked?" liked":""}`;
    if (icon) icon.className = liked ? "fa-solid fa-thumbs-up" : "fa-regular fa-thumbs-up";
    if (cnt) cnt.textContent = (c && c.likes > 0) ? c.likes : "";
  }
};

window._insightComment = async (postId, commentId, btn) => {
  const { isGuestMode } = getState();
  if (isGuestMode) { window.showLoginWithReason?.("分かるを押すにはログインしましょう。"); return; }
  if (_discussPost?.isClosed) { showToast("締め切り後は変更できません","info"); return; }
  const key       = `insighted_comment_${commentId}`;
  const insighted = localStorage.getItem(key) === "true";
  const nv        = !insighted;
  localStorage.setItem(key, String(nv));
  const c = _discussComments.find(x => x.id === commentId);
  if (c) c.insights = Math.max(0, (c.insights||0) + (nv?1:-1));
  const cnt  = document.getElementById(`fci-ins-cnt-${commentId}`);
  const icon = btn.querySelector("i");
  btn.className = `fbc-insight-btn${nv?" insighted":""}`;
  if (icon) icon.className = nv ? "fa-solid fa-lightbulb" : "fa-regular fa-lightbulb";
  if (cnt) cnt.textContent = (c && c.insights > 0) ? c.insights : "";
  try {
    await updateDoc(doc(db,"artifacts",APP_ROOM_ID,"public","data","problems",postId,"comments",commentId), { insights: increment(nv?1:-1) });
  } catch(e) {
    localStorage.setItem(key, String(insighted));
    if (c) c.insights = Math.max(0,(c.insights||0)+(insighted?1:-1));
    btn.className = `fbc-insight-btn${insighted?" insighted":""}`;
    if (icon) icon.className = insighted ? "fa-solid fa-lightbulb" : "fa-regular fa-lightbulb";
    if (cnt) cnt.textContent = (c && c.insights > 0) ? c.insights : "";
  }
};

window._toggleRepliesList = commentId => {
  const listEl    = document.getElementById(`frl-${commentId}`);
  const toggleBtn = document.getElementById(`frtog-${commentId}`);
  if (!listEl) return;
  const isOpen = listEl.classList.toggle("open");
  if (toggleBtn) { const icon = toggleBtn.querySelector("i"); if (icon) icon.className = isOpen ? "fa-solid fa-chevron-up" : "fa-solid fa-chevron-down"; }
};

window._toggleReplyInput = (commentId, postId) => {
  if (_discussPost?.isPostBlocked) { showToast("投稿がブロックされています","info"); return; }
  const listEl   = document.getElementById(`frl-${commentId}`);
  const inputEl  = document.getElementById(`fri-${commentId}`);
  const replyBtn = document.getElementById(`fcrb-${commentId}`);
  if (!listEl) return;
  const isOpen = inputEl ? inputEl.classList.contains("open") : listEl.classList.contains("open");
  if (!isOpen) {
    listEl.classList.add("open");
    if (inputEl) inputEl.classList.add("open");
    if (_activeReplyId && _activeReplyId !== commentId) {
      document.getElementById(`frl-${_activeReplyId}`)?.classList.remove("open");
      document.getElementById(`fri-${_activeReplyId}`)?.classList.remove("open");
      const prevBtn = document.getElementById(`fcrb-${_activeReplyId}`);
      if (prevBtn) { const prevReplies = _discussComments.filter(c => c.replyToId === _activeReplyId).length; prevBtn.textContent = "返信" + (prevReplies > 0 ? ` (${prevReplies}件)` : ""); }
    }
    _activeReplyId = commentId;
    if (replyBtn) replyBtn.textContent = "非表示";
    const { currentUser } = getState();
    const avEl = document.getElementById(`fri-av-${commentId}`);
    if (avEl && currentUser?.uid) {
      _getUserData(currentUser.uid).then(ud => {
        if (ud.iconImageUrl) { avEl.innerHTML = `<img src="${_esc(ud.iconImageUrl)}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`;avEl.style.background = "transparent"; }
        else { avEl.style.background = currentUser.displayName ? _avatarColor(currentUser.displayName) : "#9ca3af"; avEl.textContent = currentUser.displayName ? _initial(currentUser.displayName) : "?"; }
      });
    }
    setTimeout(() => { const ta = document.getElementById(`frta-${commentId}`); if (ta) ta.focus(); }, 100);
  } else {
    listEl.classList.remove("open");
    if (inputEl) inputEl.classList.remove("open");
    _activeReplyId = null;
    if (replyBtn) { const replyCount = _discussComments.filter(c => c.replyToId === commentId).length; replyBtn.textContent = "返信" + (replyCount > 0 ? ` (${replyCount}件)` : ""); }
  }
};

window._closeReplyInput = commentId => {
  const listEl  = document.getElementById(`frl-${commentId}`);
  const inputEl = document.getElementById(`fri-${commentId}`);
  if (inputEl) inputEl.classList.remove("open");
  if (listEl)  listEl.classList.remove("open");
  const ta  = document.getElementById(`frta-${commentId}`);
  if (ta) { ta.value = ""; ta.style.height = "auto"; }
  const sub = document.getElementById(`frsub-${commentId}`);
  if (sub) sub.disabled = true;
  if (_activeReplyId === commentId) _activeReplyId = null;
  const replyBtn = document.getElementById(`fcrb-${commentId}`);
  if (replyBtn) { const replyCount = _discussComments.filter(c => c.replyToId === commentId).length; replyBtn.textContent = "返信" + (replyCount > 0 ? ` (${replyCount}件)` : ""); }
};

window._startEditComment = async (postId, commentId) => {
  const c = _discussComments.find(x => x.id === commentId); if (!c) return;
  const { currentUser } = getState();
  if (!currentUser || c.authorId !== currentUser.uid) { showToast("自分のコメントのみ編集できます","error"); return; }
  if (_editingCommentId && _editingCommentId !== commentId) window._cancelEditComment(_editingCommentId);
  _editingCommentId = commentId;
  const textEl = document.getElementById(`fct-${commentId}`); if (!textEl) return;
  textEl.outerHTML = `<div class="fbc-edit-wrap" id="fce-${commentId}"><textarea id="fceta-${commentId}" class="fbc-edit-ta" rows="2">${_esc(c.text||"")}</textarea><div class="fbc-edit-actions"><button class="fb-btn-cancel" onclick="window._cancelEditComment('${commentId}')">キャンセル</button><button class="fb-btn-submit" onclick="window._saveEditComment('${postId}','${commentId}')">保存</button></div></div>`;
  const ta = document.getElementById(`fceta-${commentId}`);
  if (ta) { ta.style.height="auto"; ta.style.height=ta.scrollHeight+"px"; ta.focus(); ta.setSelectionRange(ta.value.length,ta.value.length); }
};

window._cancelEditComment = commentId => {
  const c = _discussComments.find(x => x.id === commentId); if (!c) return;
  const el = document.getElementById(`fce-${commentId}`); if (!el) return;
  el.outerHTML = _commentTextHtml(c, !c.replyToId);
  _editingCommentId = null;
};

window._saveEditComment = async (postId, commentId) => {
  const ta = document.getElementById(`fceta-${commentId}`);
  const newText = ta?.value?.trim(); if (!newText) return;
  const c = _discussComments.find(x => x.id === commentId); if (!c) return;
  const { currentUser } = getState();
  if (!currentUser || c.authorId !== currentUser.uid) return;
  try {
    await updateDoc(doc(db,"artifacts",APP_ROOM_ID,"public","data","problems",postId,"comments",commentId), { text: newText, isEdited: true, editedAt: serverTimestamp() });
    c.text = newText; c.isEdited = true; c.editedAt = { toDate: () => new Date(), seconds: Math.floor(Date.now()/1000) };
    const el = document.getElementById(`fce-${commentId}`); if (!el) return;
    el.outerHTML = _commentTextHtml(c, !c.replyToId) + `<div class="fbc-edited"><i class="fa-solid fa-pencil" style="font-size:.65rem;"></i> ${_dateStr(Date.now())}に編集済み</div>`;
    _editingCommentId = null;
    showToast("編集しました","success");
  } catch(e) { showToast("編集に失敗しました: "+e.message,"error"); }
};

window._submitDiscussReply = async (postId, replyToId) => {
  if (_discussPost?.isPostBlocked) { showToast("投稿がブロックされています","info"); return; }
  const ta = document.getElementById(`frta-${replyToId}`);
  const text = ta?.value?.trim(); if (!text) return;
  const { currentUser } = getState();
  if (!currentUser) { showToast("ログインが必要です","error"); return; }
  const sub = document.getElementById(`frsub-${replyToId}`);
  if (sub) { sub.disabled = true; sub.textContent = "送信中..."; }
  try {
    const ref = await addDoc(collection(db,"artifacts",APP_ROOM_ID,"public","data","problems",postId,"comments"),
      { text, authorId: currentUser.uid, authorName: getState().fsDisplayName ?? currentUser.displayName ?? "匿名", timestamp: serverTimestamp(), replyToId, likes: 0, insights: 0, type: "reply" });
    const newReply = { id: ref.id, text, authorId: currentUser.uid, authorName: getState().fsDisplayName ?? currentUser.displayName ?? "匿名", timestamp: { seconds: Math.floor(Date.now()/1000), toDate: () => new Date() }, replyToId, likes: 0, insights: 0 };
    _discussComments.push(newReply);
    if (ta) { ta.value = ""; ta.style.height = "auto"; }
    const listEl  = document.getElementById(`frl-${replyToId}`);
    const itemsEl = document.getElementById(`frl-items-${replyToId}`);
    if (listEl && itemsEl) {
      const item = document.createElement("div");
      const { currentUser: cu } = getState();
      item.innerHTML = _replyItemHtml(newReply, postId, cu?.uid||"", !!_discussPost?.isClosed);
      itemsEl.appendChild(item.firstChild);
      _loadAvatarsInContainer(listEl);
    }
    showToast("返信しました！","success");
  } catch(e) { showToast("返信に失敗しました: "+e.message,"error"); }
  finally { if (sub) { sub.disabled = false; sub.textContent = "返信する"; } }
};

window._submitDiscussAnswer = async postId => {
  const { currentUser, isGuestMode } = getState();
  if (isGuestMode || !currentUser) { window._requireLogin?.("post"); return; }
  if (_discussPost?.isPostBlocked) { showToast("投稿がブロックされています","info"); return; }
  const alreadyAnswered = _discussComments.some(c => !c.replyToId && c.authorId === currentUser.uid);
  if (alreadyAnswered) { showToast("すでに回答済みです。返信から追加コメントができます。","error"); return; }
  const input = document.getElementById(`fb-ta-${postId}`);
  const text  = input?.value?.trim(); if (!text) { showToast("回答を入力してください","error"); return; }
  const btn   = document.getElementById(`fb-submit-${postId}`);
  if (btn) { btn.disabled = true; btn.textContent = "投稿中..."; }
  try {
    const ref = await addDoc(collection(db,"artifacts",APP_ROOM_ID,"public","data","problems",postId,"comments"),
      { text, authorId: currentUser.uid, authorName: getState().fsDisplayName ?? currentUser.displayName ?? "匿名", timestamp: serverTimestamp(), likes: 0, insights: 0, type: "answer" });
    await updateDoc(doc(db,"artifacts",APP_ROOM_ID,"public","data","problems",postId), { commentCount: increment(1) });
    _discussComments.push({ id: ref.id, text, authorId: currentUser.uid, authorName: getState().fsDisplayName ?? currentUser.displayName ?? "匿名", timestamp: { seconds: Math.floor(Date.now()/1000), toDate: () => new Date() }, likes: 0, insights: 0 });
    if (input) { input.value = ""; input.style.height = "auto"; }
    showToast("回答を投稿しました！","success");
    const cc   = _discussComments.filter(c => !c.replyToId).length;
    const ccEl = document.getElementById(`fb-cc-${postId}`); if (ccEl) ccEl.textContent = cc + "件の回答";
    _setAnsweredState(postId);
    _renderCommentsList(postId);
  } catch(e) { showToast("投稿に失敗しました: "+e.message,"error"); }
  finally    { if (btn) { btn.disabled = false; btn.textContent = "回答する"; } }
};

window._fbLike = async (postId, btn) => {
  const { isGuestMode } = getState();
  if (isGuestMode) { window._requireLogin?.("like"); return; }
  const key = "liked_" + postId, liked = localStorage.getItem(key) === "true", nv = !liked;
  localStorage.setItem(key, String(nv));
  btn.classList.toggle("liked", nv);
  const icon = btn.querySelector("i"); if (icon) icon.className = nv ? "fa-solid fa-thumbs-up" : "fa-regular fa-thumbs-up";
  try {
    await updateDoc(doc(db,"artifacts",APP_ROOM_ID,"public","data","problems",postId), { likes: increment(nv?1:-1) });
    const snap = await getDoc(doc(db,"artifacts",APP_ROOM_ID,"public","data","problems",postId));
    const nl   = snap.data()?.likes || 0;
    const label = document.getElementById(`fb-like-label-${postId}`); if (label) label.textContent = nl > 0 ? `いいね · ${nl}` : "いいね";
    const row   = document.getElementById(`fb-likes-row-${postId}`);
    if (row) row.innerHTML = nl > 0 ? `<div class="fb-like-dot"><i class="fa-solid fa-thumbs-up" style="font-size:9px;"></i></div><span style="margin-left:4px;">${nl}</span>` : "";
  } catch(e) {
    localStorage.setItem(key, String(liked)); btn.classList.toggle("liked", liked);
    const icon2 = btn.querySelector("i"); if (icon2) icon2.className = liked ? "fa-solid fa-thumbs-up" : "fa-regular fa-thumbs-up";
  }
};

window._closeDiscussPost = async function(postId) {
  const { currentUser } = getState();
  if (!currentUser || _discussPost?.authorId !== currentUser.uid) return;
  const st = _getCloseStatus(_discussPost, _discussComments);
  if (!st.canClose) {
    const msgs = [];
    if (st.userCount  < 5)  msgs.push(`・5人以上の回答（現在${st.userCount}人）`);
    if (st.totalLikes < 10) msgs.push(`・総いいね数10以上（現在${st.totalLikes}）`);
    if (st.daysOld    < 10) msgs.push(`・公開から10日以上（現在${st.daysOld}日）`);
    showToast("締め切り条件が未達成です:\n" + msgs.join("\n"), "error"); return;
  }
  if (!confirm("この質問を締め切りますか？\n・全員の名前が公開されます\n・いいね大将・分かる大将が確定します\n※取り消しはできません。")) return;
  const { likeChamp, insightChamp } = _findChampions(_discussComments);
  try {
    await updateDoc(doc(db,"artifacts",APP_ROOM_ID,"public","data","problems",postId),
      { isClosed: true, closedAt: serverTimestamp(), likeChampId: likeChamp?.authorId||null, likeChampName: likeChamp?.authorName||null, insightChampId: insightChamp?.authorId||null, insightChampName: insightChamp?.authorName||null });
    showToast("締め切りました！名前が公開されました","success");
    const snap = await getDoc(doc(db,"artifacts",APP_ROOM_ID,"public","data","problems",postId));
    if (snap.exists()) {
      _discussPost = { id: snap.id, ...snap.data() };
      const { allPostsCache } = getState();
      if (allPostsCache) { const idx = allPostsCache.findIndex(p => p.id === postId); if (idx >= 0) allPostsCache[idx] = _discussPost; }
      await _renderDiscussDetail(postId, _discussPost);
    }
  } catch(e) { showToast("締め切りに失敗しました: " + e.message,"error"); }
};

window._reportDiscussComment = function(postId, commentId) {
  if (typeof window.openReportModal === "function") {
    window.openReportModal("comment", commentId, postId);
  } else {
    window._reportComment(commentId, postId);
  }
};

function autoFormatMath(text) {
  if (!text) return "";
  let formatted = text;
  const saved = [];

  // 既存の $...$ を退避（二重変換防止）
  formatted = formatted.replace(/\$[^$\n]+\$/g, m => {
    saved.push(m);
    return '\x00M' + (saved.length - 1) + '\x00';
  });

  // {{...}} テンプレートタグを退避（ST・CH・PO・q など全て保護）
  formatted = formatted.replace(/\{\{[\s\S]*?\}\}/g, m => {
    saved.push(m);
    return '\x00M' + (saved.length - 1) + '\x00';
  });

  // HTML タグを退避（style属性内の数値などを保護）
  formatted = formatted.replace(/<[^>]+>/g, m => {
    saved.push(m);
    return '\x00M' + (saved.length - 1) + '\x00';
  });

  // √ 記号: √(x+1) → $\sqrt{x+1}$
  formatted = formatted.replace(/√\(([^)]+)\)/g, '$$\\sqrt{$1}$$');
  formatted = formatted.replace(/√([a-zA-Z0-9]+)/g, '$$\\sqrt{$1}$$');

  // (式)^(p/q): (x+1)^(1/3) → $\sqrt[3]{x+1}$、(x+1)^(1/2) → $\sqrt{x+1}$
  formatted = formatted.replace(/\(([^)]+)\)\^\((\d+)\/(\d+)\)/g, (_, b, p, q) => {
    if (p === '1') return q === '2' ? `$\\sqrt{${b}}$` : `$\\sqrt[${q}]{${b}}$`;
    return `$(${b})^{${p}/${q}}$`;
  });

  // base^(p/q): 2^(1/3) → $\sqrt[3]{2}$、x^(1/2) → $\sqrt{x}$
  formatted = formatted.replace(/([a-zA-Z0-9]+)\^\((\d+)\/(\d+)\)/g, (_, b, p, q) => {
    if (p === '1') return q === '2' ? `$\\sqrt{${b}}$` : `$\\sqrt[${q}]{${b}}$`;
    return `$${b}^{${p}/${q}}$`;
  });

  // (式)^n: (x-2)^2 → $(x-2)^{2}$
  formatted = formatted.replace(/\(([^)]+)\)\^(\d+)/g, '$$($1)^{$2}$$');

  // 文字^n: x^2 → $x^{2}$
  formatted = formatted.replace(/([a-zA-Z][a-zA-Z0-9]*)\^(\d+)/g, '$$$1^{$2}$$');

  // 数字^n: 2^3 → $2^{3}$
  formatted = formatted.replace(/(\d+)\^(\d+)/g, '$$$1^{$2}$$');

  // 分数: 2/3 → $\frac{2}{3}$
  formatted = formatted.replace(/\b(\d+)\/(\d+)\b/g, '$$\\frac{$1}{$2}$$');

  // 退避を全て復元
  formatted = formatted.replace(/\x00M(\d+)\x00/g, (_, i) => saved[+i]);
  return formatted;
}

function _processCommands(html, post, isLastPage = true) {
  if (!html) return "";
  let content = autoFormatMath(html);
  const conLabels = {};
  for (const m of content.matchAll(/\{\{CON\|([\s\S]*?)\}\}/g)) { m[1].split(",").forEach((lbl, i) => { const t = lbl.trim(); if (t) conLabels[i + 1] = t; }); }
  function _toPdf(url){if(!url)return url;const d=url.match(/drive\.google\.com\/uc\?.*?id=([a-zA-Z0-9_-]+)/);if(d)return`https://drive.google.com/file/d/${d[1]}/preview`;const v=url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);if(v)return`https://drive.google.com/file/d/${v[1]}/preview`;return url;}
  const pdfUrls = post.pdfUrls ?? (post.pdfUrl ? [{ url: post.pdfUrl, filename: post.pdfFilename ?? "添付PDF" }] : []);
  content = content.replace(/\{\{pdf:(\d+)\}\}/g, (_, n) => { const pdf=pdfUrls[parseInt(n)-1];if(!pdf)return"";const pv=_toPdf(pdf.url);return`<a href="${pv}" target="_blank" style="display:flex;align-items:center;gap:12px;padding:14px 16px;background:#fff;border:1px solid #e5e7eb;border-radius:12px;text-decoration:none;margin:8px 0;"><div style="width:44px;height:44px;background:#fee2e2;color:#ef4444;border-radius:10px;display:flex;align-items:center;justify-content:center;font-size:1.4rem;flex-shrink:0;"><i class="fa-solid fa-file-pdf"></i></div><div style="flex:1;min-width:0;"><div style="font-size:.88rem;font-weight:700;color:#374151;">${escHtml(pdf.filename)}</div><div style="font-size:.72rem;color:#9ca3af;margin-top:3px;">タップしてプレビュー</div></div><i class="fa-solid fa-arrow-up-right-from-square" style="color:#d1d5db;font-size:.85rem;"></i></a>`; });
  const images = post.images ?? []; const usedIdx = new Set();
  content = content.replace(/\{\{image:(\d+)(?::size:(\d+))?\}\}/g, (_, n, sz) => { const idx=parseInt(n)-1,img=images[idx];if(!img)return"";usedIdx.add(idx);const src=typeof img==="string"?img:img.src;const maxW=[20,40,60,80,100][Math.min((sz?parseInt(sz):3)-1,4)];return`<img src="${src}" style="max-width:${maxW}%;height:auto;border-radius:8px;margin:8px 0;border:1px solid #f0f0f0;display:block;cursor:zoom-in;" onclick="window._openImageModal('${src}')" loading="lazy">`; });
  const unused = images.filter((_,i) => !usedIdx.has(i));
  if (unused.length > 0 && isLastPage) content += unused.map(img => { const src=typeof img==="string"?img:img.src;return`<img src="${src}" style="max-width:100%;height:auto;border-radius:8px;margin:8px 0;border:1px solid #f0f0f0;display:block;cursor:zoom-in;" onclick="window._openImageModal('${src}')" loading="lazy">`; }).join("");
  if (!document.getElementById("so-img-modal")) { const m=document.createElement("div");m.id="so-img-modal";m.style.cssText="display:none;position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.9);align-items:center;justify-content:center;cursor:pointer;";m.onclick=()=>{m.style.display="none";document.body.style.overflow="";};m.innerHTML='<img id="so-img-modal-img" style="max-width:95vw;max-height:90vh;border-radius:8px;object-fit:contain;">';document.body.appendChild(m); }
  content = content.replace(/\{\{url_preview:([^}]+)\}\}/g, (_, pid) => { const p=getState().allPostsCache?.find(x=>x.id===pid);if(p)return`<a style="display:block;margin:6px 0;border:2px solid #3B82F6;border-radius:12px;overflow:hidden;cursor:pointer;background:#EFF6FF;text-decoration:none;" href="${clientBuildPostUrl(p)}" onclick="event.preventDefault();openDetail('${pid}')"><div style="padding:8px 12px;"><div style="font-size:.82rem;font-weight:700;color:#1D4ED8;">${escHtml(p.text)}</div></div></a>`;return`<div style="border:2px solid #3B82F6;border-radius:8px;padding:8px 12px;margin:6px 0;background:#EFF6FF;font-size:.8rem;color:#1D4ED8;">🔗 投稿リンク</div>`; });
  const ytR = /(?:https?:\/\/)?(?:www\.)?(?:youtube\.com\/(?:watch\?.*v=|embed\/|v\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})[^\s<]*/gi;
  content = content.replace(ytR, (_, id) => `<div style="max-width:480px;margin:16px auto;"><div style="position:relative;padding-bottom:56.25%;height:0;"><iframe style="position:absolute;top:0;left:0;width:100%;height:100%;border-radius:8px;" src="https://www.youtube.com/embed/${id}" frameborder="0" allowfullscreen></iframe></div></div>`);
  content = content.replace(/\{\{転送元([a-zA-Z0-9_]+):([^}]+)\}\}/g, (_, id, txt) => `<span onclick="window._scrollToTarget('target-${id}')" style="color:#2563eb;font-weight:700;text-decoration:underline;cursor:pointer;">${txt.trim()}</span>`);
  content = content.replace(/\{\{転送先([a-zA-Z0-9_]+):([^}]+)\}\}/g, (_, id, txt) => `<span id="target-${id}" style="font-weight:700;">${txt.trim()}</span>`);
  content = content.replace(/\{\{▲([^|]+)\|([\s\S]*?)\}\}/g, (_, title, body) => `<div class="so-collapsible-box"><div class="so-collapsible-header" onclick="this.nextElementSibling.classList.toggle('open');this.querySelector('.so-collapsible-icon').classList.toggle('open')"><span>${title.trim()}</span><i class="fa-solid fa-chevron-down so-collapsible-icon"></i></div><div class="so-collapsible-content"><div class="so-collapsible-inner">${body.trim()}</div></div></div>`);
  content = content.replace(/\{\{CON\|([^}]*)\}\}/g, (_, items) => { const labels=items.split(",").map(s=>s.trim()).filter(Boolean);return`<div class="so-con-box"><div class="so-con-title"><i class="fa-regular fa-file-lines"></i> Contents</div>${labels.map((label,i)=>`<div class="so-con-item" onclick="window._scrollToAnchor(${i+1})"><span style="color:#333;font-size:.72rem;">▶</span><span class="so-con-num">${i+1}</span><span>${label}</span></div>`).join("")}</div>`; });
  content = content.replace(/\{\{AN(\d+)\}\}/g, (_, num) => { const n=parseInt(num);return`<div class="so-an-header" id="an-anchor-${n}"><span class="so-an-num">${n}</span><span>${conLabels[n]||`セクション${n}`}</span></div>`; });
  content = content.replace(/\{\{CH\|([\s\S]*?)\}\}/g, (_, body) => `<div class="so-ch-wrap"><span class="so-ch-label"><span style="font-size:.9rem;color:#27ae60;">✓</span> check</span><div style="font-size:.85rem;line-height:1.65;color:#333;margin-top:4px;">${body.trim()}</div></div>`);
  content = content.replace(/\{\{PO\|([\s\S]*?)\}\}/g, (_, body) => `<div class="so-po-wrap"><span class="so-po-label"><i class="fa-solid fa-lightbulb"></i> points</span><div style="font-size:.85rem;line-height:1.65;color:#333;margin-top:4px;">${body.trim()}</div></div>`);
  content = content.replace(/\{\{ST\|([\s\S]*?)\}\}/g, (_, items) => { const steps=items.split(",").map(s=>s.trim()).filter(Boolean);return`<div class="so-st-wrap">${steps.map((step,i)=>`<div class="so-st-row"><div class="so-st-circle"><span class="so-st-label">STEP</span><span class="so-st-num">${i+1}</span></div><div class="so-st-content">${step}</div></div>`).join("")}</div>`; });
  content = content.replace(/\{\{[qQ]\|([\s\S]*?)\}\}/g, (_, body) => `<div class="so-q-wrap"><span class="so-q-label"><i class="fa-solid fa-book-open-reader"></i> 問題</span><div style="font-size:.9rem;line-height:1.7;color:#333;margin-top:4px;">${body.trim()}</div></div>`);

  // ── アイコン・吹き出し ──
  const iconFolders  = post.iconFolders  || [];
  const iconSettings = post.iconSettings || { showBubble: true, showName: true };
  content = content.replace(
    /\{\{icon(\d+)\.(\d+)\}\}([\s\S]*?)(?=(<br\s*\/?>|<\/div>|<div|\{\{icon|$))/g,
    (match, folderIdStr, imgIdxStr, speechText) => {
      const fId    = parseInt(folderIdStr);
      const iIdx   = parseInt(imgIdxStr);
      const folder = iconFolders.find(f => f.id === fId);
      const imgSrc = (folder && folder.images[iIdx])
        ? folder.images[iIdx]
        : 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><circle cx="20" cy="20" r="20" fill="%23ccc"/></svg>';
      const charName    = folder ? folder.name : `キャラ${fId}`;
      const cleanSpeech = speechText.replace(/^(<br\s*\/?>)+|(<br\s*\/?>)+$/g, '').trim();
      const nameHtml = iconSettings.showName
        ? `<span style="font-size:9px;color:#6b7280;margin-top:4px;width:56px;text-align:center;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-weight:700;display:block;">${_esc(charName)}</span>`
        : '';
      const bubbleHtml = iconSettings.showBubble
        ? `<div style="background:#f3f4f6;padding:10px 14px;border-radius:18px;border-top-left-radius:4px;font-size:.87rem;line-height:1.65;max-width:80%;word-break:break-word;box-shadow:0 1px 3px rgba(0,0,0,.07);">${cleanSpeech}</div>`
        : `<div style="padding:4px 0;font-size:.87rem;line-height:1.65;word-break:break-word;">${cleanSpeech}</div>`;
      return `<div style="display:flex;gap:12px;margin:16px 0;align-items:flex-start;">` +
        `<div style="flex-shrink:0;display:flex;flex-direction:column;align-items:center;">` +
        `<div style="width:56px;height:56px;border-radius:50%;overflow:hidden;border:1.5px solid #e5e7eb;box-shadow:0 1px 4px rgba(0,0,0,.1);">` +
        `<img src="${imgSrc}" style="width:100%;height:100%;object-fit:cover;display:block;" alt="${_esc(charName)}">` +
        `</div>` +
        nameHtml + `</div>` + bubbleHtml + `</div>`;
    }
  );

  content = content.replace(/\{\{page\d*\}\}/gi, '<hr style="border:none;border-top:1px dashed #ddd;margin:16px 0;">');
  // {{ST}} などタグ変換後のテキストノードにも数式フォーマットを適用
  content = content.replace(/(^|>)([^<]+)/g, (_, p, t) => p + (t.trim() ? autoFormatMath(t) : t));
  return content;
}

window._openImageModal = (src) => { const m=document.getElementById("so-img-modal"),i=document.getElementById("so-img-modal-img");if(!m||!i)return;i.src=src;m.style.display="flex";document.body.style.overflow="hidden"; };
window._scrollToTarget  = id  => { const el=document.getElementById(id),dv=document.getElementById("detail-view");if(el&&dv)dv.scrollTo({top:Math.max(0,el.offsetTop-60),behavior:"smooth"}); };
window._scrollToAnchor  = n   => { const el=document.getElementById(`an-anchor-${n}`),dv=document.getElementById("detail-view");if(el&&dv)dv.scrollTo({top:Math.max(0,el.offsetTop-60),behavior:"smooth"}); };

export function renderDetailContent(post) {
  const container = document.getElementById("detail-content"); if (!container) return;
  const { currentPage, isGuestMode } = getState();
  const pages = (post.explanation||"").split(/\{\{page\d*\}\}/gi).slice(0, 5);
  const isLastPage = currentPage === pages.length - 1;
  const content = _processCommands(pages[currentPage]??"", post, isLastPage);
  const isMathSubject = (post.subjects||[]).some(s => s === '算数' || s.includes('数学'));
  const gradeLabel = { elementary:"小学生", junior:"中学生", high:"高校生" }[post.category] ?? "応用";
  const colorKey   = { elementary:"elem", junior:"jun", high:"high" }[post.category] ?? "univ";
  const gc = { elem:"background:#fef9c3;", jun:"background:#dcfce7;", high:"background:#dbeafe;", univ:"background:#f3e8ff;" };
  const editedHtml = post.isEdited && post.editedAt ? `<span style="font-size:.72rem;color:#bbb;margin-left:8px;"><i class="fa-solid fa-pencil" style="font-size:.65rem;"></i> ${formatDate?.(post.editedAt)??""}に更新</span>` : "";
  container.innerHTML = `<div class="mb-6">
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:12px;flex-wrap:wrap;">
      <span class="so-grade-badge" style="font-size:.72rem;font-weight:700;padding:4px 12px;border-radius:20px;${gc[colorKey]}">${gradeLabel}</span>
      <span style="font-size:.75rem;color:#bbb;">${formatDate?.(post.timestamp)??""}</span>${editedHtml}
    </div>
    <a href="mypage.html?uid=${post.authorId}" style="display:flex;align-items:center;gap:6px;margin-bottom:14px;text-decoration:none;">
      <i class="fa-solid fa-circle-user" style="color:#ddd;font-size:1rem;"></i>
      <span style="font-size:.78rem;font-weight:700;color:#888;text-decoration:underline;text-decoration-color:#ddd;">${escHtml(post.authorName??"不明なユーザー")}</span>
      ${post.isAdmin?'<i class="fa-solid fa-circle-check" style="color:#3b82f6;font-size:.75rem;"></i>':""}
      <i class="fa-solid fa-chevron-right" style="font-size:.6rem;color:#ccc;margin-left:2px;"></i>
    </a>
    <h1 style="font-size:1.6rem;font-weight:800;color:#111;margin-bottom:12px;line-height:1.35;">${escHtml(post.text)}</h1>
    <div style="height:1px;background:#f0f0f0;margin-bottom:16px;"></div>
    <div id="detail-content-text" class="${isMathSubject?'so-math-font':''}" style="color:#222;line-height:1.75;margin-bottom:32px;">${content.trim()}</div>
    ${pages.length > 1 ? `
    <div style="display:flex;align-items:center;justify-content:center;gap:16px;padding:16px;margin:16px 0;background:#f5f5f5;border-radius:12px;" class="no-print">
      <button
        onclick="window.changePage(${currentPage - 1})"
        ${currentPage === 0 ? 'disabled' : ''}
        style="width:36px;height:36px;border-radius:50%;background:white;border:2px solid ${currentPage === 0 ? '#ccc' : '#FF6F00'};color:${currentPage === 0 ? '#ccc' : '#FF6F00'};display:flex;align-items:center;justify-content:center;cursor:${currentPage === 0 ? 'not-allowed' : 'pointer'};font-weight:bold;">
        <i class="fa-solid fa-chevron-left"></i>
      </button>
      <span style="font-size:0.875rem;font-weight:bold;color:#666;">
        ${currentPage + 1} / ${pages.length}
      </span>
      <button
        onclick="window.changePage(${currentPage + 1})"
        ${currentPage === pages.length - 1 ? 'disabled' : ''}
        style="width:36px;height:36px;border-radius:50%;background:white;border:2px solid ${currentPage === pages.length - 1 ? '#ccc' : '#FF6F00'};color:${currentPage === pages.length - 1 ? '#ccc' : '#FF6F00'};display:flex;align-items:center;justify-content:center;cursor:${currentPage === pages.length - 1 ? 'not-allowed' : 'pointer'};font-weight:bold;">
        <i class="fa-solid fa-chevron-right"></i>
      </button>
    </div>` : ''}
    <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;">${renderHashtagBadges?.(post.tags)??""}</div>
    ${(pages.length <= 1 || currentPage === pages.length - 1) ? `
    <div id="detail-author-card-wrap" style="margin-bottom:24px;"></div>
    <div id="detail-related-posts" style="margin-bottom:24px;"></div>
    <div id="detail-cta-section" style="margin:24px 0;padding:20px;background:linear-gradient(135deg,#fff7ed,#fff);border:1.5px solid #fed7aa;border-radius:16px;text-align:center;">
      <div style="font-size:.95rem;font-weight:700;color:#f97316;margin-bottom:6px;"><i class="fa-solid fa-pen-to-square"></i> あなただけの解説を投稿してみませんか？</div>
      <div style="font-size:.78rem;color:#9ca3af;margin-bottom:14px;line-height:1.6;">あなたの解説が誰かの役に立つかもしれません。</div>
      <button onclick="window._onCtaPostClick()" style="background:#f97316;color:#fff;font-weight:700;border:none;border-radius:10px;padding:10px 24px;font-size:.85rem;cursor:pointer;"><i class="fa-solid fa-plus"></i> 解説を投稿する</button>
    </div>
    <div id="detail-answers-section" class="no-print">
      <div class="so-answers-header"><span class="so-answers-title">コメント</span></div>
      <div id="detail-answers-container"><div style="text-align:center;color:#ccc;font-size:.82rem;padding:20px 0;">読み込み中…</div></div>
      <div id="private-chat-container"></div>
    </div>
    ` : ''}
  </div>`;
  tryRenderMath?.(container);
  _appendAuthorCard(post);
  _updateDetailMenu(post);
  if (document.getElementById("detail-answers-container")) {
    // ★ SEO フッター挿入（コメント欄の下）
    const answersSection = document.getElementById('detail-answers-section');
    if (answersSection?.parentElement) {
      renderSeoFooter(post, answersSection.parentElement);
    }

    renderComments(getState().allCommentsCache || [], post.id);
  }
}
window.renderDetailContent = renderDetailContent;

function _appendAuthorCard(post) {
  const placeholder = document.getElementById("detail-author-card-wrap"); if (!placeholder) return;
  placeholder.innerHTML = "";
  const shareRow = document.createElement("div"); shareRow.style.cssText = "display:flex;align-items:center;gap:10px;margin-bottom:16px;padding-top:16px;border-top:1px solid #f0f0f0;";
  const shareBtn = document.createElement("button"); shareBtn.style.cssText = "display:flex;align-items:center;gap:6px;padding:8px 16px;border-radius:20px;background:#f3f4f6;color:#555;border:none;cursor:pointer;font-size:.82rem;font-weight:700;font-family:inherit;";
  shareBtn.innerHTML = '<i class="fa-solid fa-arrow-up-from-bracket"></i> この投稿を共有'; shareBtn.onclick = () => window._doSharePost();
  shareRow.appendChild(shareBtn); placeholder.appendChild(shareRow);
  const card = document.createElement("div"); card.id = "detail-author-card"; card.style.cssText = "background:#f9fafb;border:1.5px solid #e5e7eb;border-radius:16px;padding:16px;display:flex;gap:14px;align-items:flex-start;";
  const iconDiv = document.createElement("a"); iconDiv.href = "mypage.html?uid=" + post.authorId; iconDiv.id = "detail-author-icon"; iconDiv.dataset.uid = post.authorId; iconDiv.style.cssText = "width:52px;height:52px;background:#e5e7eb;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:1.4rem;font-weight:800;color:#fff;cursor:pointer;flex-shrink:0;overflow:hidden;text-decoration:none;"; iconDiv.textContent = (post.authorName||"?")[0];
  const textDiv = document.createElement("div"); textDiv.style.cssText = "flex:1;min-width:0;";
  const nameDiv = document.createElement("a"); nameDiv.href = "mypage.html?uid=" + post.authorId; nameDiv.style.cssText = "font-weight:700;color:#111;font-size:.95rem;cursor:pointer;margin-bottom:6px;display:flex;align-items:center;gap:5px;text-decoration:none;"; nameDiv.appendChild(document.createTextNode(post.authorName || "不明なユーザー"));
  if (post.isAdmin) { const chk = document.createElement("i"); chk.className = "fa-solid fa-circle-check"; chk.style.cssText = "color:#3b82f6;font-size:.8rem;"; nameDiv.appendChild(chk); }
  const bioDiv = document.createElement("div"); bioDiv.id = "detail-author-bio"; bioDiv.style.cssText = "font-size:.82rem;color:#666;line-height:1.6;white-space:pre-wrap;margin-bottom:10px;"; bioDiv.textContent = "読み込み中…";
  const mypageBtn = document.createElement("a"); mypageBtn.href = "mypage.html?uid=" + post.authorId; mypageBtn.id = "detail-mypage-btn"; mypageBtn.style.cssText = "display:inline-block;padding:6px 16px;border-radius:20px;border:1.5px solid #f97316;background:#fff;color:#f97316;font-size:.78rem;font-weight:700;cursor:pointer;font-family:inherit;text-decoration:none;"; mypageBtn.innerHTML = '<i class="fa-solid fa-wifi" style="margin-right:4px;"></i>マイページを見る';
  textDiv.appendChild(nameDiv); textDiv.appendChild(bioDiv); textDiv.appendChild(mypageBtn);
  card.appendChild(iconDiv); card.appendChild(textDiv); placeholder.appendChild(card);
  import("https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js").then(m => m.getDoc(m.doc(db,"artifacts",APP_ROOM_ID,"public","data","users",post.authorId))).then(uSnap => {
    const cardEl=document.getElementById("detail-author-card"),bioEl=document.getElementById("detail-author-bio"),iconEl=document.getElementById("detail-author-icon"),mpBtn=document.getElementById("detail-mypage-btn");
    if (!cardEl||!bioEl) return;
    const ud = uSnap.exists() ? uSnap.data() : {};
    if (ud.bioPublic === false) { cardEl.parentElement.innerHTML = ""; return; }
    let barColor = (ud.barColor||ud.mainColor||"").startsWith("#") ? (ud.barColor||ud.mainColor) : "#f97316";
    let hx = barColor.slice(1); if (hx.length===3) hx=hx[0]+hx[0]+hx[1]+hx[1]+hx[2]+hx[2];
    const r2=parseInt(hx.slice(0,2),16),g2=parseInt(hx.slice(2,4),16),b2=parseInt(hx.slice(4,6),16);
    if (!isNaN(r2)) { cardEl.style.background=`rgba(${r2},${g2},${b2},0.1)`;cardEl.style.borderColor=`rgba(${r2},${g2},${b2},0.4)`;if(iconEl&&!ud.iconImageUrl)iconEl.style.background=`linear-gradient(135deg,rgba(${r2},${g2},${b2},0.6),${barColor})`;if(mpBtn){mpBtn.style.borderColor=barColor;mpBtn.style.color=barColor;} }
    if (ud.iconImageUrl && iconEl) { const img=document.createElement("img");img.src=ud.iconImageUrl;img.style.cssText="width:52px;height:52px;object-fit:cover;display:block;border-radius:50%;";iconEl.textContent="";iconEl.appendChild(img); }
    bioEl.textContent = ud.bio || "自己紹介はまだありません。";
  }).catch(() => { const b = document.getElementById("detail-author-bio"); if (b) b.textContent = ""; });
}

window.printDetail = () => {
  const content = document.getElementById("detail-content"); if (!content) return;
  const printWin = window.open("","_blank","width=800,height=600"); if (!printWin) { showToast("ポップアップをブロックされました","error"); return; }
  printWin.document.write("<!DOCTYPE html><html><head><meta charset='utf-8'><title>印刷</title><link rel='stylesheet' href='https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.css'><style>body{font-family:-apple-system,sans-serif;max-width:720px;margin:40px auto;color:#111;line-height:1.75;}h1{font-size:1.4rem;font-weight:800;margin-bottom:8px;}.no-print,#detail-answers-section,#detail-author-card-wrap,button{display:none!important;}img{max-width:100%;height:auto;border-radius:6px;}@media print{body{margin:20px;}}</style></head><body>" + content.innerHTML + "</body></html>");
  printWin.document.close(); printWin.focus(); setTimeout(() => printWin.print(), 600);
};

export function changePage(pageNum) {
  setState({ currentPage: pageNum });
  const { allPostsCache, currentDetailPostId } = getState();
  const post = allPostsCache?.find(p => p.id === currentDetailPostId);
  if (post) renderDetailContent(post);
  document.getElementById("detail-view")?.scrollTo(0, 0);
}
window.changePage = changePage;

const FURIGANA_GAS = "https://script.google.com/macros/s/AKfycbyS7Ii1RLQRMqu2xHHnxC6uZzyNcEUhKVgf2K7TU0lLbqTStvbrOKcqi3UWM_T6UC9p/exec";
const CACHE_TTL_MS = 72 * 60 * 60 * 1000;
window.applyFurigana = async () => {
  const btn=document.getElementById("detail-furigana-btn"),contentEl=document.getElementById("detail-content-text");if(!contentEl)return;
  const originalHTML=contentEl.innerHTML;if(!originalHTML.trim()){showToast("内容がありません","error");return;}
  if(!document.getElementById("furigana-style")){const style=document.createElement("style");style.id="furigana-style";style.textContent=`ruby{display:ruby;}rt{display:ruby-text;font-size:.5em;color:#888;line-height:1;}rp{display:none;}@keyframes rubyFlash{0%,100%{background:transparent}30%{background:#FEF08A}}.ruby-flash{animation:rubyFlash 1.2s ease-out;}`;document.head.appendChild(style);}
  const { currentDetailPostId } = getState();
  try { const cacheSnap=await getDoc(doc(db,"artifacts",APP_ROOM_ID,"public","data","furigana_cache",currentDetailPostId));if(cacheSnap.exists()){const d=cacheSnap.data();if(Date.now()-(d.timestamp?.toMillis?.()||0)<CACHE_TTL_MS&&d.html){contentEl.innerHTML=d.html;showToast("ふりがなを表示しました","success");if(btn){btn.innerHTML='<i class="fa-solid fa-language"></i> ふりがな済';btn.disabled=true;}return;}}} catch(_) {}
  if(btn){btn.innerHTML='<i class="fa-solid fa-spinner fa-spin"></i> 変換中…';btn.disabled=true;}
  const parts=[...originalHTML.matchAll(/.{1,600}/gs)].map(m=>m[0]);showToast(`${parts.length}ブロックに分けて変換します`,"info");let processed=originalHTML;
  try {
    for(let i=0;i<parts.length;i++){if(btn)btn.innerHTML=`<i class="fa-solid fa-spinner fa-spin"></i> ${i+1}/${parts.length} 変換中…`;try{const res=await fetch(FURIGANA_GAS,{method:"POST",body:JSON.stringify({action:"furigana",text:parts[i]})});const data=await res.json();if(data.error)throw new Error(data.message);const result=(data.result||parts[i]).replace(/^```[\w]*/gm,"").replace(/```$/gm,"").trim().replace(/<ruby>/g,'<ruby class="ruby-flash">');processed=processed.replace(parts[i],result);contentEl.innerHTML=processed;}catch(_){}}
    try{await setDoc(doc(db,"artifacts",APP_ROOM_ID,"public","data","furigana_cache",currentDetailPostId),{html:processed,timestamp:serverTimestamp(),postId:currentDetailPostId});}catch(_){}
    showToast("ふりがなを付けました","success");if(btn){btn.innerHTML='<i class="fa-solid fa-language"></i> ふりがな済';btn.disabled=true;}
  } catch(e){contentEl.innerHTML=originalHTML;showToast("ふりがな失敗: "+e.message,"error");if(btn){btn.innerHTML='<i class="fa-solid fa-language"></i> ふりがな';btn.disabled=false;}}
};

window._doSharePost = async function() {
  const pid = window._detailPostId; if (!pid) return;
  const post = getState().allPostsCache?.find(p => p.id === pid);
  const title = document.querySelector("#detail-content h1")?.textContent?.trim() ?? "";
  const url   = post ? window.location.origin + clientBuildPostUrl(post) : window.location.origin + "/share/" + pid;
  if (navigator.share) { try { await navigator.share({ title, url }); } catch(_) {} }
  else { try { await navigator.clipboard.writeText(url); showToast("URLをコピーしました","success"); } catch(_) { alert(url); } }
};

// ============================================================
// ★ 異議申し立て（appeal）
// ============================================================
const APPEAL_GAS_URL = "https://script.google.com/macros/s/AKfycbz70rN6yKSKXP9K00VfL0yodNheT71lzVR8MPynKJwu0ctVVrTLxWLa4y0XmY-nbSP8SA/exec";

window.openAppealModal = (type, targetId, reason) => {
  document.getElementById("appeal-modal")?.remove();
  const { currentUser } = getState();
  if (!currentUser) { showToast("ログインが必要です","error"); return; }
  const typeLabel = type === "ban" ? "アカウントBANへの異議申し立て" : "投稿の強制非公開への異議申し立て";
  const reasonHtml = reason
    ? `<div style="font-size:.75rem;color:#ef4444;background:#fef2f2;border:1px solid #fecaca;padding:8px 12px;border-radius:8px;margin-bottom:14px;"><i class="fa-solid fa-triangle-exclamation" style="margin-right:4px;"></i>処分理由: ${_esc(reason)}</div>`
    : "";
  const modal = document.createElement("div");
  modal.id = "appeal-modal";
  modal.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:9999;display:flex;align-items:flex-end;justify-content:center;";
  modal.innerHTML = `
    <div style="background:#fff;width:100%;max-width:480px;border-radius:20px 20px 0 0;padding:24px;max-height:85vh;overflow-y:auto;box-sizing:border-box;">
      <div style="font-size:1rem;font-weight:800;color:#111;margin-bottom:6px;display:flex;align-items:center;gap:8px;">
        <i class="fa-solid fa-scale-balanced" style="color:#6d28d9;"></i> 異議申し立て
      </div>
      <div style="font-size:.78rem;color:#9ca3af;margin-bottom:14px;">${typeLabel}</div>
      ${reasonHtml}
      <div style="font-size:.82rem;font-weight:700;color:#374151;margin-bottom:8px;">申し立て内容 <span style="font-weight:400;color:#9ca3af;">（10文字以上）</span></div>
      <textarea id="appeal-text"
        placeholder="申し立ての内容を詳しく記入してください。"
        style="width:100%;border:1.5px solid #e5e7eb;border-radius:10px;padding:12px;font-size:.83rem;resize:none;outline:none;height:120px;box-sizing:border-box;font-family:inherit;line-height:1.6;"
        oninput="const c=document.getElementById('appeal-char-cnt');if(c)c.textContent=this.value.length+' 文字';"></textarea>
      <div id="appeal-char-cnt" style="text-align:right;font-size:.7rem;color:#9ca3af;margin-top:4px;">0 文字</div>
      <div style="margin-top:10px;padding:10px;background:#f9fafb;border-radius:8px;font-size:.73rem;color:#9ca3af;line-height:1.6;">
        ※ 申し立ては管理者が確認します。虚偽の申し立ては対応が遅れる場合があります。
      </div>
      <div style="display:flex;gap:8px;margin-top:16px;">
        <button onclick="document.getElementById('appeal-modal').remove()"
          style="flex:1;padding:12px;border:1.5px solid #e5e7eb;border-radius:10px;font-weight:700;font-size:.85rem;background:#fff;cursor:pointer;font-family:inherit;">キャンセル</button>
        <button id="appeal-submit-btn" onclick="window._doSubmitAppeal('${_esc(type)}','${_esc(targetId)}')"
          style="flex:1;padding:12px;background:#6d28d9;color:#fff;border:none;border-radius:10px;font-weight:700;font-size:.85rem;cursor:pointer;font-family:inherit;">送信する</button>
      </div>
    </div>`;
  document.body.appendChild(modal);
};

window._doSubmitAppeal = async (type, targetId) => {
  const { currentUser } = getState();
  if (!currentUser) { showToast("ログインが必要です","error"); return; }
  const text = document.getElementById("appeal-text")?.value?.trim();
  if (!text || text.length < 10) { showToast("申し立て内容を10文字以上入力してください","error"); return; }
  const btn = document.getElementById("appeal-submit-btn");
  if (btn) { btn.disabled = true; btn.textContent = "送信中..."; }
  try {
    await setDoc(
      doc(db, "artifacts", APP_ROOM_ID, "public", "data", "appeal_records", currentUser.uid),
      { uid: currentUser.uid, displayName: currentUser.displayName ?? "不明", type, targetId, appealText: text, status: "pending", timestamp: serverTimestamp() },
      { merge: true }
    );
    if (type === "ban") {
      try { await updateDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", "ban_records", currentUser.uid), { status: "appealing", appealText: text, appealAt: serverTimestamp() }); } catch(_) {}
    }
    const postUrl = type === "post" ? `${location.origin}/post/${encodeURIComponent(targetId)}` : "N/A (Account BAN)";
    try {
      await fetch(APPEAL_GAS_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: "submitAppeal",
          uid: currentUser.uid,
          displayName: currentUser.displayName ?? "不明",
          userEmail: currentUser.email ?? "",
          type,
          targetId,
          postUrl,
          appealText: text
        })
      });
    } catch(_) {}
    document.getElementById("appeal-modal")?.remove();
    showToast("異議申し立てを送信しました。確認まで数日かかる場合があります。","success");
  } catch(e) {
    showToast("送信に失敗しました: " + e.message,"error");
    if (btn) { btn.disabled = false; btn.textContent = "送信する"; }
  }
};

// ============================================================
// ★ コンテキストメニュー（3点ボタン）
// ============================================================
window._openCommentMenu = (postId, commentId, event) => {
  event?.stopPropagation();
  document.getElementById("fbc-ctx-menu")?.remove();
  const { currentUser, isAdmin, isGuestMode } = getState();
  if (isGuestMode) return;
  const c = _discussComments.find(x => x.id === commentId);
  if (!c || c.isDeleted) return;
  const myUid      = currentUser?.uid || "";
  const isOwn      = c.authorId === myUid;
  const postedMs   = c.timestamp?.toDate?.().getTime() ?? Date.now();
  const elapsedSec = (Date.now() - postedMs) / 1000;
  const within15s  = isOwn && elapsedSec < 15;
  const items = [];
  if (isOwn && !c.isAdminHidden) {
    items.push({ label: within15s ? "削除（完全に消えます）" : "削除（跡が残ります）", icon: "fa-trash", cls: "danger", action: () => window._deleteComment(postId, commentId, within15s) });
  }
  if (!isOwn) {
    items.push({ label: "通報", icon: "fa-flag", cls: "", action: () => window._reportDiscussComment(postId, commentId) });
  }
  if (isAdmin) {
    if (items.length) items.push({ sep: true });
    if (!c.isAdminHidden) {
      items.push({ label: "非公開にする", icon: "fa-eye-slash", cls: "so-admin", action: () => window._adminHideComment(postId, commentId) });
    } else {
      items.push({ label: "非公開を解除", icon: "fa-eye", cls: "so-admin", action: () => window._adminUnhideComment(postId, commentId) });
    }
    items.push({ label: "強制削除（管理者）", icon: "fa-ban", cls: "danger", action: () => window._adminForceDeleteComment(postId, commentId) });
  }
  if (!items.filter(i => !i.sep).length) return;
  const menu = document.createElement("div");
  menu.id = "fbc-ctx-menu";
  menu.className = "fbc-ctx-menu";
  const triggerBtn = event.target.closest("button");
  const rect = triggerBtn.getBoundingClientRect();
  const rightOffset = Math.max(8, window.innerWidth - rect.right);
  const topOffset   = Math.min(rect.bottom + 4, window.innerHeight - 200);
  menu.style.cssText += `top:${topOffset}px;right:${rightOffset}px;`;
  items.forEach(item => {
    if (item.sep) { const sep = document.createElement("div"); sep.className = "fbc-ctx-sep"; menu.appendChild(sep); return; }
    const btn = document.createElement("button");
    btn.className = `fbc-ctx-item ${item.cls}`;
    btn.innerHTML = `<i class="fa-solid ${item.icon}"></i>${item.label}`;
    btn.onclick = () => { menu.remove(); item.action(); };
    menu.appendChild(btn);
  });
  document.body.appendChild(menu);
  const closeOnOutside = e => { if (!menu.contains(e.target)) { menu.remove(); document.removeEventListener("click", closeOnOutside); } };
  setTimeout(() => document.addEventListener("click", closeOnOutside), 0);
};

window._deleteComment = async (postId, commentId, isHard) => {
  const msg = isHard ? "完全に削除しますか？" : "削除しますか？（跡が残ります）";
  if (!confirm(msg)) return;
  try {
    if (isHard) {
      await deleteDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId, "comments", commentId));
      _discussComments = _discussComments.filter(x => x.id !== commentId);
    } else {
      await updateDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId, "comments", commentId), { isDeleted: true, deletedAt: serverTimestamp() });
      const c = _discussComments.find(x => x.id === commentId);
      if (c) { c.isDeleted = true; c.deletedAt = { toDate: () => new Date(), seconds: Math.floor(Date.now() / 1000) }; }
    }
    _renderCommentsList(postId);
    showToast("削除しました", "success");
  } catch(e) { showToast("削除失敗", "error"); }
};

window._adminHideComment = async (postId, commentId) => {
  const reason = prompt("非公開の理由を入力してください (spam, harmful, sexual, privacy, other)");
  if (!reason) return;
  try {
    await updateDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId, "comments", commentId),
      { isAdminHidden: true, adminHiddenAt: serverTimestamp(), adminHiddenReason: reason });
    const c = _discussComments.find(x => x.id === commentId);
    if (c) c.isAdminHidden = true;
    _renderCommentsList(_discussPostId);
    showToast("非公開にしました", "success");
  } catch(e) { showToast("失敗しました", "error"); }
};

window._adminUnhideComment = async (postId, commentId) => {
  if (!confirm("非公開を解除しますか？")) return;
  try {
    await updateDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId, "comments", commentId),
      { isAdminHidden: false, adminHiddenAt: null, adminHiddenReason: "" });
    const c = _discussComments.find(x => x.id === commentId);
    if (c) c.isAdminHidden = false;
    _renderCommentsList(_discussPostId);
    showToast("解除しました", "success");
  } catch(e) { showToast("失敗しました", "error"); }
};

window._adminForceDeleteComment = async (postId, commentId) => {
  if (!confirm("【管理者】完全に削除しますか？")) return;
  try {
    await deleteDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId, "comments", commentId));
    _discussComments = _discussComments.filter(x => x.id !== commentId);
    _renderCommentsList(_discussPostId);
    showToast("強制削除しました", "success");
  } catch(e) { showToast("失敗しました", "error"); }
};

window._adminHideCommentConfirm = async (postId, commentId) => {
  const reason = document.querySelector('input[name="ahc-reason"]:checked')?.value;
  if (!reason) { showToast("理由を選択してください", "error"); return; }
  try {
    await updateDoc(doc(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId, "comments", commentId),
      { isAdminHidden: true, adminHiddenAt: serverTimestamp(), adminHiddenReason: reason });
    const c = _discussComments.find(x => x.id === commentId);
    if (c) { c.isAdminHidden = true; c.adminHiddenReason = reason; }
    document.getElementById("admin-hide-comment-modal")?.remove();
    _renderCommentsList(_discussPostId);
    showToast(`コメントを非公開にしました`, "success");
  } catch(e) { showToast("失敗しました", "error"); }
};
