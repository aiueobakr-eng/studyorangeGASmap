// ============================================================
// detail.js — 投稿詳細ビューの制御
// doc8ベース + discuss FB風UI（全機能版）
// ============================================================
import {
  doc, getDoc, setDoc, updateDoc,
  collection, getDocs, query, orderBy,
  addDoc, increment, deleteDoc,
  serverTimestamp, where, Timestamp,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { db }                 from "./firebase.js";
import { APP_ROOM_ID }        from "./config.js";
import { getState, setState } from "./store.js";
import { showToast, tryRenderMath, show404View } from "./ui.js";
import { escHtml, formatDate, renderHashtagBadges, splitIntoPages, updatePageSEO } from "./utils.js";
import { initCommentListener, initCommentInput, submitAnswer } from "./comment.js";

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
    .so-con-item:last-child{border-bottom:none;}.so-con-item:hover{color:#FF6F00;}.so-con-num{color:#aaa;font-size:.72rem;min-width:18px;}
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
    .so-url-preview{display:block;margin:6px 0;border:2px solid #3B82F6;border-radius:12px;overflow:hidden;cursor:pointer;transition:all .2s;background:#EFF6FF;text-decoration:none;}
    .so-url-preview:hover{border-color:#1D4ED8;box-shadow:0 2px 8px rgba(59,130,246,.3);transform:translateY(-1px);}
    .so-url-preview-inner{padding:8px 12px;}.so-url-preview-title{font-size:.82rem;font-weight:700;color:#1D4ED8;}
    #detail-answers-section{margin-top:32px;background:#f9fafb;border-radius:14px;padding:16px;}
    .so-answers-header{display:flex;justify-content:space-between;align-items:center;padding-bottom:10px;margin-bottom:12px;border-bottom:1px solid #e5e7eb;}
    .so-answers-title{font-size:.85rem;font-weight:700;color:#666;}
    .so-new-comment-area{margin-top:14px;padding-top:14px;border-top:1px solid #e5e7eb;}
    .so-cmnt-send-btn{background:#2563eb;color:#fff;border:none;border-radius:10px;padding:8px 18px;font-size:.82rem;font-weight:700;font-family:inherit;cursor:pointer;transition:background .15s;}
    .so-cmnt-send-btn:hover{background:#1d4ed8;}

    /* ── FB discuss UI ── */
    #detail-view.discuss-mode{background:#f0f2f5 !important;}
    #detail-view.discuss-mode #detail-content{padding:0 !important;max-width:100% !important;width:100% !important;}
    .fb-card{background:#fff;margin-bottom:1px;}
    .fb-author-row{display:flex;align-items:center;gap:10px;padding:14px 16px 6px;}
    .fb-av{width:40px;height:40px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#fff;font-size:1rem;font-weight:700;flex-shrink:0;user-select:none;overflow:hidden;cursor:pointer;}
    .fb-av img{width:100%;height:100%;object-fit:cover;border-radius:50%;}
    .fb-author-name{font-size:.92rem;font-weight:700;color:#050505;line-height:1.2;cursor:pointer;}
    .fb-author-name:hover{text-decoration:underline;}
    .fb-post-time{font-size:.72rem;color:#65676b;margin-top:2px;display:flex;align-items:center;gap:4px;}
    .fb-question{padding:4px 16px 10px;font-size:1.02rem;font-weight:700;color:#050505;line-height:1.55;}
    .fb-body{padding:0 16px 10px;font-size:.9rem;color:#1c1e21;line-height:1.65;white-space:pre-wrap;}
    .fb-img{width:100%;display:block;max-height:420px;object-fit:contain;background:#f0f2f5;cursor:zoom-in;}
    .fb-tags{display:flex;flex-wrap:wrap;gap:6px;padding:6px 16px 10px;}
    .fb-tag{font-size:.72rem;color:#1877f2;background:#e7f3ff;padding:3px 10px;border-radius:20px;font-weight:600;cursor:pointer;border:none;font-family:inherit;}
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

    /* コメントバブル */
    .fbc-item{padding:6px 0;}
    .fbc-row{display:flex;gap:8px;align-items:flex-start;padding:0 16px;}
    .fbc-av{width:32px;height:32px;border-radius:50%;flex-shrink:0;display:flex;align-items:center;justify-content:center;color:#fff;font-size:.8rem;font-weight:700;user-select:none;overflow:hidden;cursor:pointer;}
    .fbc-av img{width:100%;height:100%;object-fit:cover;border-radius:50%;}
    .fbc-av:hover{opacity:.85;}
    .fbc-bubble{background:#f0f2f5;border-radius:18px;padding:8px 12px;min-width:0;flex:1;}
    .fbc-name{font-size:.82rem;font-weight:700;color:#050505;margin-bottom:2px;cursor:pointer;display:inline-block;}
    .fbc-name:hover{text-decoration:underline;}
    .fbc-text{font-size:.88rem;color:#050505;line-height:1.45;white-space:pre-wrap;word-break:break-word;}
    .fbc-edited{font-size:.72rem;color:#65676b;margin-top:2px;}
    .fbc-read-more{background:none;border:none;cursor:pointer;font-size:.82rem;font-weight:700;color:#65676b;padding:0 2px;font-family:inherit;display:inline;}
    .fbc-read-more:hover{text-decoration:underline;}

    /* コメントアクション */
    .fbc-actions{display:flex;align-items:center;gap:4px;padding:3px 0 0 40px;flex-wrap:wrap;}
    .fbc-like-btn{background:none;border:none;cursor:pointer;font-size:.82rem;font-weight:700;color:#65676b;padding:4px 8px;border-radius:16px;font-family:inherit;display:flex;align-items:center;gap:5px;transition:background .15s;}
    .fbc-like-btn:hover{background:#e4e6eb;}
    .fbc-like-btn.liked{color:#1877f2;}
    .fbc-like-btn.liked .fbc-like-icon{background:#1877f2;color:#fff;}
    .fbc-like-icon{width:16px;height:16px;border-radius:50%;background:#e4e6eb;display:flex;align-items:center;justify-content:center;font-size:8px;transition:background .15s;}
    .fbc-text-btn{background:none;border:none;cursor:pointer;font-size:.82rem;font-weight:700;color:#65676b;padding:4px 8px;border-radius:16px;font-family:inherit;transition:background .15s;}
    .fbc-text-btn:hover{background:#e4e6eb;color:#050505;}
    .fbc-time{font-size:.73rem;color:#65676b;padding:4px 4px;}

    /* 編集入力 */
    .fbc-edit-wrap{margin-top:6px;}
    .fbc-edit-ta{width:100%;background:#fff;border:1.5px solid #1877f2;border-radius:12px;padding:8px 12px;font-size:.88rem;font-family:inherit;outline:none;resize:none;line-height:1.4;overflow:hidden;}
    .fbc-edit-actions{display:flex;justify-content:flex-end;gap:6px;margin-top:6px;}

    /* 返信セクション */
    .fbc-replies-wrap{padding:4px 16px 0 48px;}
    .fbc-replies-list{display:none;}
    .fbc-replies-list.open{display:block;}
    .fbc-reply-item{padding:4px 0;}
    .fbc-reply-row{display:flex;gap:6px;align-items:flex-start;}
    .fbc-reply-av{width:28px;height:28px;border-radius:50%;flex-shrink:0;display:flex;align-items:center;justify-content:center;color:#fff;font-size:.72rem;font-weight:700;user-select:none;overflow:hidden;cursor:pointer;}
    .fbc-reply-av img{width:100%;height:100%;object-fit:cover;border-radius:50%;}
    .fbc-reply-av:hover{opacity:.85;}
    .fbc-reply-bubble{background:#f0f2f5;border-radius:18px;padding:7px 12px;min-width:0;flex:1;}
    .fbc-reply-name{font-size:.78rem;font-weight:700;color:#050505;margin-bottom:1px;cursor:pointer;display:inline-block;}
    .fbc-reply-name:hover{text-decoration:underline;}
    .fbc-reply-text{font-size:.85rem;color:#050505;line-height:1.4;white-space:pre-wrap;word-break:break-word;}
    .fbc-reply-actions{display:flex;align-items:center;gap:4px;padding:2px 0 0 34px;}
    .fbc-reply-input-wrap{display:none;gap:8px;align-items:flex-start;padding:6px 0;}
    .fbc-reply-input-wrap.open{display:flex;}
    .fbc-reply-inner{flex:1;min-width:0;}
    .fbc-reply-ta{width:100%;background:#f0f2f5;border:none;border-radius:18px;padding:8px 12px;font-size:.85rem;font-family:inherit;outline:none;resize:none;line-height:1.4;overflow:hidden;}
    .fbc-reply-ta:focus{background:#e4e6eb;}
    .fbc-reply-actions-row{display:flex;justify-content:flex-end;gap:8px;margin-top:4px;}
    .own-badge{font-size:.65rem;background:#e7f3ff;color:#1877f2;border-radius:10px;padding:1px 6px;font-weight:700;margin-left:4px;vertical-align:middle;}
  `;
  document.head.appendChild(s);
})();

// ── ユーザーキャッシュ ──────────────────────────────────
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

// アバター要素を非同期で更新
async function _loadAvatarsInContainer(container) {
  const avEls = container.querySelectorAll("[data-uid]");
  for (const el of avEls) {
    const uid = el.dataset.uid;
    if (!uid) continue;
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

// ── Discuss 状態 ────────────────────────────────────────
let _discussComments = [];
let _discussPostId   = null;
let _discussSortMode = "new";
let _activeReplyId   = null;
let _editingCommentId = null;

// ── ユーティリティ ──────────────────────────────────────
function _esc(s) {
  return String(s??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
}
function _relTime(ms) {
  const d = Date.now() - ms;
  if (d < 60000)       return "たった今";
  if (d < 3600000)     return Math.floor(d/60000) + "分前";
  if (d < 86400000)    return Math.floor(d/3600000) + "時間前";
  if (d < 86400000*30) return Math.floor(d/86400000) + "日前";
  return new Date(ms).toLocaleDateString("ja-JP");
}
function _dateStr(ms) { return new Date(ms).toLocaleDateString("ja-JP"); }
function _initial(name) { return String(name||"?")[0].toUpperCase(); }
function _avatarColor(name) {
  const c=["#7c3aed","#1d4ed8","#0369a1","#0f766e","#15803d","#b45309","#b91c1c","#7e22ce","#c2410c"];
  let h=0; for(let i=0;i<name.length;i++) h=(h*31+name.charCodeAt(i))&0xffffffff;
  return c[Math.abs(h)%c.length];
}
function _commentTextHtml(c, isBubble=true) {
  const text = c.text || "";
  const id   = c.id;
  const cls  = isBubble ? "fbc-text" : "fbc-reply-text";
  if (text.length <= 46) return `<div class="${cls}" id="fct-${id}">${_esc(text)}</div>`;
  return `<div class="${cls}" id="fct-${id}" data-expanded="0">${_esc(text.slice(0,46))}…<button class="fbc-read-more" onclick="window._toggleReadMore('${id}')">続きを読む</button></div>`;
}

// ── ブラウザ「戻る」対応 ────────────────────────────────
window.addEventListener("popstate", () => {
  if (!new URLSearchParams(location.search).get("post")) _hideDetailView();
});

function _hideDetailView() {
  const dv=document.getElementById("detail-view"), fab=document.getElementById("fab-btn");
  if (dv) { dv.classList.add("hidden"); dv.style.display="none"; dv.classList.remove("discuss-mode"); }
  if (fab) fab.style.display="";
  const tm=document.getElementById("comment-thread-modal");
  if (tm) { tm.classList.remove("open"); tm.style.display="none"; }
  const im=document.getElementById("so-img-modal");
  if (im) im.style.display="none";
  document.getElementById("report-modal")?.classList.add("hidden");
  document.body.style.overflow="";
  _discussComments=[]; _discussPostId=null; _discussSortMode="new"; _activeReplyId=null; _editingCommentId=null;
  updatePageSEO?.(null);
  setState({ currentDetailPostId:null, allCommentsCache:[] });
}

function _renderSkeleton() {
  const c=document.getElementById("detail-content"); if(!c) return;
  c.innerHTML=`<div style="padding:8px 0;"><span class="so-skeleton so-skel-badge"></span><span class="so-skeleton so-skel-title"></span>${[100,92,100,85,100,70,100,60].map(w=>`<span class="so-skeleton so-skel-line" style="width:${w}%"></span>`).join("")}</div>`;
}

function _updateDeleteButton(post) {
  const dropdown=document.getElementById("detail-menu-dropdown"); if(!dropdown) return;
  document.getElementById("detail-delete-btn")?.remove();
  const {currentUser,isAdmin}=getState();
  if (!(currentUser&&post.authorId===currentUser.uid)&&!isAdmin) return;
  const btn=document.createElement("button");
  btn.id="detail-delete-btn";
  btn.style.cssText="width:100%;text-align:left;padding:12px 16px;font-size:.85rem;font-weight:700;color:#ef4444;background:none;border:none;border-top:1px solid #f5f5f5;cursor:pointer;display:flex;align-items:center;gap:8px;font-family:inherit;";
  btn.innerHTML='<i class="fa-solid fa-trash"></i> この投稿を削除';
  btn.onclick=()=>{ document.getElementById("detail-menu-dropdown")?.classList.add("hidden"); window.deleteDetailPost(post.id); };
  dropdown.appendChild(btn);
}

window.deleteDetailPost=async function(postId){
  if(!postId) return;
  if(!confirm("この投稿を完全に削除しますか？\n※添付画像も削除されます。この操作は取り消せません。")) return;
  const btn=document.getElementById("detail-delete-btn");
  if(btn){btn.disabled=true;btn.innerHTML='<i class="fa-solid fa-spinner fa-spin"></i> 削除中…';}
  try{
    if(typeof window.deletePostWithImages==="function") await window.deletePostWithImages(postId);
    else await deleteDoc(doc(db,"artifacts",APP_ROOM_ID,"public","data","problems",postId));
    showToast("投稿を削除しました","success"); closeDetail();
    if(typeof window.renderTimeline==="function") window.renderTimeline();
  }catch(e){
    showToast("削除に失敗しました: "+e.message,"error");
    if(btn){btn.disabled=false;btn.innerHTML='<i class="fa-solid fa-trash"></i> この投稿を削除';}
  }
};

// ══════════════════════════════════════════════════════════
// ── 投稿詳細を開く ────────────────────────────────────
// ══════════════════════════════════════════════════════════
export async function openDetail(postId) {
  if(!postId) return;
  const urlParams=new URLSearchParams(location.search);
  const targetCommentId=urlParams.get("comment")??null;
  window.history.pushState({},"",`/?post=${postId}${targetCommentId?`&comment=${targetCommentId}`:""}`);

  const tm=document.getElementById("comment-thread-modal");
  if(tm){tm.classList.remove("open");tm.style.display="none";}
  const im=document.getElementById("so-img-modal"); if(im) im.style.display="none";
  document.body.style.overflow="";
  _discussComments=[]; _discussPostId=null; _discussSortMode="new"; _activeReplyId=null; _editingCommentId=null;

  const dv=document.getElementById("detail-view"), fab=document.getElementById("fab-btn");
  if(dv){dv.scrollTop=0;dv.classList.remove("hidden");dv.style.display="flex";}
  if(fab) fab.style.display="none";
  dv?.classList.remove("discuss-mode");
  setState({currentDetailPostId:postId,currentPage:0});
  _renderSkeleton();

  const {allPostsCache,isAdmin,currentUser}=getState();
  let post=allPostsCache?.find(p=>p.id===postId);
  if(!post){
    try{
      const snap=await getDoc(doc(db,"artifacts",APP_ROOM_ID,"public","data","problems",postId));
      if(snap.exists()) post={id:snap.id,...snap.data()};
    }catch(_){}
  }
  if(!post||(post.isPrivate&&post.authorId!==currentUser?.uid&&!isAdmin)){show404View?.();return;}

  updatePageSEO?.(post);
  window._detailPostId=postId;

  if(post.style==="discuss"){
    await _renderDiscussDetail(postId,post);
  }else{
    renderDetailContent(post);
    requestAnimationFrame(()=>{initCommentListener(postId,targetCommentId);initCommentInput(postId);});
  }
}
window.openDetail=openDetail;

export function closeDetail(){
  _hideDetailView();
  window.history.pushState({},"","/");
}
window.closeDetail=closeDetail;

// ══════════════════════════════════════════════════════════
// ── Discuss FB風UI ────────────────────────────────────
// ══════════════════════════════════════════════════════════
async function _renderDiscussDetail(postId, post) {
  const dv=document.getElementById("detail-view"), dc=document.getElementById("detail-content");
  if(!dv||!dc) return;
  _discussPostId=postId;
  dv.classList.add("discuss-mode");

  const {currentUser,isGuestMode}=getState();
  const pt=post.timestamp?.toDate?.().getTime()??Date.now();
  const an=post.authorName||"匿名";
  const ac=_avatarColor(an);
  const ai=_initial(an);
  const cc=post.commentCount||0;
  const likes=post.likes||0;
  const liked=localStorage.getItem("liked_"+postId)==="true";
  const mn=currentUser?.displayName||"";
  const mc=mn?_avatarColor(mn):"#9ca3af";
  const mi=mn?_initial(mn):"?";
  const myUid=currentUser?.uid||"";

  const body=(post.explanation||"").replace(/<[^>]*>/g,"").replace(/\{\{[^}]*\}\}/g,"").trim();
  let imgHtml="";
  if(post.images?.length){
    const src=typeof post.images[0]==="string"?post.images[0]:post.images[0]?.src;
    if(src) imgHtml=`<img class="fb-img" src="${_esc(src)}" alt="" onclick="window._openImageModal&&window._openImageModal('${_esc(src)}')">`;
  }
  const tagsHtml=(post.tags||[]).length>0?`<div class="fb-tags">${post.tags.map(t=>`<button class="fb-tag" data-hashtag="${_esc(t)}">#${_esc(t)}</button>`).join("")}</div>`:"";

  // 投稿者アバターを後で更新するためのHTML
  const postAuthorAvHtml=`<div class="fb-av" data-uid="${_esc(post.authorId)}" style="background:${ac}" onclick="window.location.href='mypage.html?uid=${_esc(post.authorId)}';">${ai}</div>`;

  dc.innerHTML=`
    <div class="fb-card">
      <div class="fb-author-row">
        ${postAuthorAvHtml}
        <div>
          <div class="fb-author-name" onclick="window.location.href='mypage.html?uid=${_esc(post.authorId)}'">${_esc(an)}</div>
          <div class="fb-post-time"><span>${_relTime(pt)}</span><span>·</span><i class="fa-solid fa-earth-asia" style="font-size:10px;"></i></div>
        </div>
      </div>
      <div class="fb-question">${_esc(post.text||"")}</div>
      ${body?`<div class="fb-body">${_esc(body)}</div>`:""}
      ${imgHtml}${tagsHtml}
      <div class="fb-stats">
        <div class="fb-stats-likes" id="fb-likes-row-${postId}">
          ${likes>0?`<div class="fb-like-dot"><i class="fa-solid fa-thumbs-up" style="font-size:9px;"></i></div><span style="margin-left:4px;">${likes}</span>`:""}
        </div>
        <span id="fb-cc-${postId}" class="fb-stats-cc">${cc>0?cc+"件の回答":""}</span>
      </div>
      <div class="fb-actions">
        <button class="fb-action-btn${liked?" liked":""}" id="fb-like-btn-${postId}" onclick="window._fbLike('${postId}',this)">
          <i class="fa-${liked?"solid":"regular"} fa-thumbs-up" style="font-size:1rem;"></i>
          <span id="fb-like-label-${postId}">いいね${likes>0?" · "+likes:""}</span>
        </button>
        <button class="fb-action-btn" id="fb-answer-btn-${postId}" onclick="document.getElementById('fb-ta-${postId}')?.focus()">
          <i class="fa-regular fa-comment" style="font-size:1rem;"></i>
          <span id="fb-answer-label-${postId}">回答する</span>
        </button>
      </div>
    </div>

    <div class="fb-comments-wrap">
      <div class="fb-sort-tabs">
        <button class="fb-sort-tab active" data-mode="new" onclick="window._setDiscussSort('new')">新着順</button>
        <button class="fb-sort-tab" data-mode="popular" onclick="window._setDiscussSort('popular')">人気順</button>
      </div>
      <div id="fb-input-area-${postId}">
        ${!isGuestMode?`
        <div class="fb-input-wrap">
          <div class="fb-input-av" data-uid="${_esc(myUid)}" style="background:${mc}" id="fb-my-av-${postId}">${mi}</div>
          <div class="fb-input-inner">
            <textarea id="fb-ta-${postId}" class="fb-input-ta" rows="1" placeholder="回答を追加..."
              oninput="this.style.height='auto';this.style.height=this.scrollHeight+'px';
                       document.getElementById('fb-submit-${postId}').disabled=!this.value.trim();">
            </textarea>
            <div class="fb-input-actions">
              <button class="fb-btn-cancel" onclick="var t=document.getElementById('fb-ta-${postId}');t.value='';t.style.height='auto';document.getElementById('fb-submit-${postId}').disabled=true;">キャンセル</button>
              <button class="fb-btn-submit" id="fb-submit-${postId}" disabled onclick="window._submitDiscussAnswer('${postId}')">回答する</button>
            </div>
          </div>
        </div>`:`<div class="fb-login-prompt"><span class="fb-login-text">回答するにはログインが必要です</span><button class="fb-login-btn" onclick="selectGoogleLogin()"><i class="fab fa-google"></i> ログイン</button></div>`}
      </div>
      <div id="fb-list-${postId}"><div style="text-align:center;padding:24px;color:#909090;font-size:.85rem;"><i class="fa-solid fa-spinner fa-spin"></i></div></div>
    </div>
    <div style="height:48px;"></div>`;

  _updateDeleteButton(post);

  dc.querySelectorAll(".fb-tag").forEach(el=>{
    el.addEventListener("click",()=>{
      const tag=el.dataset.hashtag; if(!tag) return;
      setState({searchQuery:"#"+tag});
      const inp=document.getElementById("search-input"); if(inp) inp.value="#"+tag;
      closeDetail(); window.renderTimeline?.();
    });
  });

  // コメント取得
  try{
    const snap=await getDocs(query(
      collection(db,"artifacts",APP_ROOM_ID,"public","data","problems",postId,"comments"),
      orderBy("timestamp","asc")
    ));
    _discussComments=snap.docs.map(d=>({id:d.id,likes:0,...d.data()}));
  }catch(e){ console.warn("[Discuss]",e.message); }

  // 回答済みチェック
  if(!isGuestMode&&currentUser){
    const alreadyAnswered=_discussComments.some(c=>!c.replyToId&&c.authorId===currentUser.uid);
    if(alreadyAnswered) _setAnsweredState(postId);
  }

  // 投稿者アバター非同期ロード
  _loadAvatarsInContainer(dc);

  _renderCommentsList(postId);
}

// 回答済み状態にする
function _setAnsweredState(postId) {
  const inputArea=document.getElementById(`fb-input-area-${postId}`);
  if(inputArea){
    inputArea.innerHTML=`<div style="padding:12px 16px;font-size:.82rem;color:#65676b;border-bottom:1px solid #e4e6eb;display:flex;align-items:center;gap:6px;">
      <i class="fa-solid fa-circle-check" style="color:#1877f2;"></i>
      回答済みです。各回答の「返信」から追加コメントができます。
    </div>`;
  }
  const answerBtn=document.getElementById(`fb-answer-btn-${postId}`);
  if(answerBtn){
    answerBtn.disabled=true;
    answerBtn.innerHTML='<i class="fa-solid fa-circle-check" style="font-size:1rem;color:#1877f2;"></i><span style="color:#1877f2;">回答済み</span>';
  }
}

// ── コメント一覧描画 ──────────────────────────────────
function _renderCommentsList(postId) {
  const listEl=document.getElementById(`fb-list-${postId}`); if(!listEl) return;
  const {currentUser}=getState();
  const myUid=currentUser?.uid||"";

  const topLevel=_discussComments.filter(c=>!c.replyToId);
  const replyMap={};
  _discussComments.filter(c=>c.replyToId).forEach(r=>{
    if(!replyMap[r.replyToId]) replyMap[r.replyToId]=[];
    replyMap[r.replyToId].push(r);
  });

  // ソート：自分のコメントを最上位に、その後ソート
  topLevel.sort((a,b)=>{
    const aOwn=a.authorId===myUid?0:1, bOwn=b.authorId===myUid?0:1;
    if(aOwn!==bOwn) return aOwn-bOwn;
    if(_discussSortMode==="popular") return (b.likes||0)-(a.likes||0);
    return (a.timestamp?.seconds||0)-(b.timestamp?.seconds||0);
  });
  Object.values(replyMap).forEach(arr=>arr.sort((a,b)=>(a.timestamp?.seconds||0)-(b.timestamp?.seconds||0)));

  if(topLevel.length===0){
    listEl.innerHTML=`<div class="fb-empty-msg">まだ回答がありません。最初に回答してみましょう！</div>`;
    return;
  }
  listEl.innerHTML=topLevel.map(c=>_commentItemHtml(c,replyMap[c.id]||[],postId,myUid)).join("");
  _loadAvatarsInContainer(listEl);
}

// ── コメント1件HTML ──────────────────────────────────
function _commentItemHtml(c, replies, postId, myUid) {
  const id=c.id, n=c.authorName||"匿名", col=_avatarColor(n), ini=_initial(n);
  const t=c.timestamp?.toDate?.().getTime()??Date.now();
  const likes=c.likes||0;
  const liked=localStorage.getItem(`liked_comment_${id}`)===true||localStorage.getItem(`liked_comment_${id}`)==="true";
  const isOwn=c.authorId===myUid;
  const ownBadge=isOwn?'<span class="own-badge">自分</span>':"";
  const editedHtml=c.isEdited&&c.editedAt
    ?`<div class="fbc-edited"><i class="fa-solid fa-pencil" style="font-size:.65rem;"></i> ${_dateStr(c.editedAt?.toDate?.().getTime()??Date.now())}に編集済み</div>`
    :"";
  const replyCount=replies.length;
  const {isGuestMode}=getState();

  const repliesHtml=`
    <div class="fbc-replies-wrap">
      <div class="fbc-replies-list" id="frl-${id}">
        ${replies.map(r=>_replyItemHtml(r,postId,myUid)).join("")}
        ${!isGuestMode?`
        <div class="fbc-reply-input-wrap" id="fri-${id}">
          <div class="fbc-reply-av" data-uid="${_esc(myUid)}" style="background:#9ca3af;" id="fri-av-${id}">?</div>
          <div class="fbc-reply-inner">
            <textarea id="frta-${id}" class="fbc-reply-ta" rows="1" placeholder="返信を入力..."
              oninput="this.style.height='auto';this.style.height=this.scrollHeight+'px';
                       document.getElementById('frsub-${id}').disabled=!this.value.trim();">
            </textarea>
            <div class="fbc-reply-actions-row">
              <button class="fb-btn-cancel" onclick="window._closeReplyInput('${id}')">キャンセル</button>
              <button class="fb-btn-submit" id="frsub-${id}" disabled onclick="window._submitDiscussReply('${postId}','${id}')">返信する</button>
            </div>
          </div>
        </div>`:""}
      </div>
    </div>`;

  return `<div class="fbc-item" id="fci-${id}">
    <div class="fbc-row">
      <div class="fbc-av" data-uid="${_esc(c.authorId)}" style="background:${col}" onclick="window.location.href='mypage.html?uid=${_esc(c.authorId)}'">${ini}</div>
      <div style="flex:1;min-width:0;">
        <div class="fbc-bubble">
          <span class="fbc-name" onclick="window.location.href='mypage.html?uid=${_esc(c.authorId)}'">${_esc(n)}</span>${ownBadge}
          ${_commentTextHtml(c,true)}
          ${editedHtml}
        </div>
        <div class="fbc-actions">
          <button class="fbc-like-btn${liked?" liked":""}" id="fcl-${id}" onclick="window._likeComment('${postId}','${id}',this)">
            <div class="fbc-like-icon"><i class="fa-solid fa-thumbs-up" style="font-size:8px;"></i></div>
            <span id="fcl-cnt-${id}">${liked?"いいね！":"いいね"}${likes>0?" · "+likes:""}</span>
          </button>
          ${!isGuestMode?`<button class="fbc-text-btn" onclick="window._toggleReplyInput('${id}','${postId}')">返信${replyCount>0?" ("+replyCount+"件)":""}</button>`:""}
          ${replyCount>0&&isGuestMode?`<button class="fbc-text-btn" onclick="window._toggleRepliesList('${id}')">返信を見る (${replyCount}件)</button>`:""}
          ${isOwn?`<button class="fbc-text-btn" onclick="window._startEditComment('${postId}','${id}')">編集</button>`:""}
          <span class="fbc-time">${_relTime(t)}</span>
        </div>
      </div>
    </div>
    ${repliesHtml}
  </div>`;
}

// ── 返信1件HTML ──────────────────────────────────────
function _replyItemHtml(r, postId, myUid) {
  const n=r.authorName||"匿名", col=_avatarColor(n), ini=_initial(n);
  const t=r.timestamp?.toDate?.().getTime()??Date.now();
  const likes=r.likes||0;
  const liked=localStorage.getItem(`liked_comment_${r.id}`)==="true";
  const isOwn=r.authorId===myUid;
  const editedHtml=r.isEdited&&r.editedAt
    ?`<div class="fbc-edited" style="font-size:.72rem;color:#65676b;margin-top:2px;"><i class="fa-solid fa-pencil" style="font-size:.65rem;"></i> ${_dateStr(r.editedAt?.toDate?.().getTime()??Date.now())}に編集済み</div>`:"";
  return `<div class="fbc-reply-item" id="fci-${r.id}">
    <div class="fbc-reply-row">
      <div class="fbc-reply-av" data-uid="${_esc(r.authorId)}" style="background:${col}" onclick="window.location.href='mypage.html?uid=${_esc(r.authorId)}'">${ini}</div>
      <div style="flex:1;min-width:0;">
        <div class="fbc-reply-bubble">
          <span class="fbc-reply-name" onclick="window.location.href='mypage.html?uid=${_esc(r.authorId)}'">${_esc(n)}</span>${isOwn?'<span class="own-badge">自分</span>':""}
          ${_commentTextHtml(r,false)}
          ${editedHtml}
        </div>
        <div class="fbc-reply-actions">
          <button class="fbc-like-btn${liked?" liked":""}" id="fcl-${r.id}" onclick="window._likeComment('${postId}','${r.id}',this)">
            <div class="fbc-like-icon"><i class="fa-solid fa-thumbs-up" style="font-size:8px;"></i></div>
            <span id="fcl-cnt-${r.id}">${liked?"いいね！":"いいね"}${likes>0?" · "+likes:""}</span>
          </button>
          ${isOwn?`<button class="fbc-text-btn" onclick="window._startEditComment('${postId}','${r.id}')">編集</button>`:""}
          <span class="fbc-time">${_relTime(t)}</span>
        </div>
      </div>
    </div>
  </div>`;
}

// ── ソート変更 ──────────────────────────────────────
window._setDiscussSort=(mode)=>{
  _discussSortMode=mode;
  document.querySelectorAll(".fb-sort-tab").forEach(btn=>btn.classList.toggle("active",btn.dataset.mode===mode));
  _renderCommentsList(_discussPostId);
};

// ── 続きを読む ────────────────────────────────────────
window._toggleReadMore=(commentId)=>{
  const c=_discussComments.find(x=>x.id===commentId); if(!c) return;
  const el=document.getElementById(`fct-${commentId}`); if(!el) return;
  const isExp=el.dataset.expanded==="1";
  if(isExp){
    el.innerHTML=_esc((c.text||"").slice(0,46))+`…<button class="fbc-read-more" onclick="window._toggleReadMore('${commentId}')">続きを読む</button>`;
    el.dataset.expanded="0";
  }else{
    el.innerHTML=_esc(c.text||"")+`<button class="fbc-read-more" onclick="window._toggleReadMore('${commentId}')">一部表示</button>`;
    el.dataset.expanded="1";
  }
};

// ── コメントいいね ────────────────────────────────────
window._likeComment=async(postId,commentId,btn)=>{
  const key=`liked_comment_${commentId}`;
  const liked=localStorage.getItem(key)==="true";
  const nv=!liked;
  localStorage.setItem(key,String(nv));
  const c=_discussComments.find(x=>x.id===commentId);
  if(c) c.likes=Math.max(0,(c.likes||0)+(nv?1:-1));
  const cnt=document.getElementById(`fcl-cnt-${commentId}`);
  const icon=btn.querySelector(".fbc-like-icon");
  btn.className=`fbc-like-btn${nv?" liked":""}`;
  if(icon) icon.className=`fbc-like-icon`; // CSS handles liked state
  if(cnt) cnt.textContent=(nv?"いいね！":"いいね")+(c&&c.likes>0?" · "+c.likes:"");
  try{
    await updateDoc(doc(db,"artifacts",APP_ROOM_ID,"public","data","problems",postId,"comments",commentId),{likes:increment(nv?1:-1)});
  }catch(e){
    localStorage.setItem(key,String(liked));
    if(c) c.likes=Math.max(0,(c.likes||0)+(liked?1:-1));
    btn.className=`fbc-like-btn${liked?" liked":""}`;
    if(cnt) cnt.textContent=(liked?"いいね！":"いいね")+(c&&c.likes>0?" · "+c.likes:"");
  }
};

// ── 返信リストの表示切替 ──────────────────────────────
window._toggleRepliesList=(commentId)=>{
  const el=document.getElementById(`frl-${commentId}`); if(!el) return;
  el.classList.toggle("open");
};

// ── 返信入力の開閉 ────────────────────────────────────
window._toggleReplyInput=(commentId,postId)=>{
  const listEl=document.getElementById(`frl-${commentId}`);
  const inputEl=document.getElementById(`fri-${commentId}`);
  if(!listEl||!inputEl) return;

  const isOpen=listEl.classList.contains("open");
  if(!isOpen){
    // 開く
    listEl.classList.add("open");
    inputEl.classList.add("open");
    // 他の入力を閉じる
    if(_activeReplyId&&_activeReplyId!==commentId){
      document.getElementById(`fri-${_activeReplyId}`)?.classList.remove("open");
    }
    _activeReplyId=commentId;
    // アバター設定
    const {currentUser}=getState();
    const avEl=document.getElementById(`fri-av-${commentId}`);
    if(avEl&&currentUser?.uid){
      _getUserData(currentUser.uid).then(ud=>{
        if(ud.iconImageUrl){
          avEl.innerHTML=`<img src="${_esc(ud.iconImageUrl)}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`;
          avEl.style.background="transparent";
        } else {
          avEl.style.background=currentUser.displayName?_avatarColor(currentUser.displayName):"#9ca3af";
          avEl.textContent=currentUser.displayName?_initial(currentUser.displayName):"?";
        }
      });
    }
    document.getElementById(`frta-${commentId}`)?.focus();
  } else {
    // 入力だけ閉じる（リストは開いたまま）
    inputEl.classList.remove("open");
    _activeReplyId=null;
  }
};

window._closeReplyInput=(commentId)=>{
  const el=document.getElementById(`fri-${commentId}`);
  if(el) el.classList.remove("open");
  const ta=document.getElementById(`frta-${commentId}`);
  if(ta){ta.value="";ta.style.height="auto";}
  const sub=document.getElementById(`frsub-${commentId}`);
  if(sub) sub.disabled=true;
  if(_activeReplyId===commentId) _activeReplyId=null;
};

// ── 編集開始 ──────────────────────────────────────────
window._startEditComment=async(postId,commentId)=>{
  const c=_discussComments.find(x=>x.id===commentId); if(!c) return;
  const {currentUser}=getState();
  if(!currentUser||c.authorId!==currentUser.uid){ showToast("自分のコメントのみ編集できます","error"); return; }

  // 別の編集中を閉じる
  if(_editingCommentId&&_editingCommentId!==commentId) window._cancelEditComment(_editingCommentId);
  _editingCommentId=commentId;

  const textEl=document.getElementById(`fct-${commentId}`); if(!textEl) return;
  // テキスト要素をフォームに差し替え
  textEl.outerHTML=`
    <div class="fbc-edit-wrap" id="fce-${commentId}">
      <textarea id="fceta-${commentId}" class="fbc-edit-ta" rows="2">${_esc(c.text||"")}</textarea>
      <div class="fbc-edit-actions">
        <button class="fb-btn-cancel" onclick="window._cancelEditComment('${commentId}')">キャンセル</button>
        <button class="fb-btn-submit" onclick="window._saveEditComment('${postId}','${commentId}')">保存</button>
      </div>
    </div>`;
  const ta=document.getElementById(`fceta-${commentId}`);
  if(ta){ta.style.height="auto";ta.style.height=ta.scrollHeight+"px";ta.focus();ta.setSelectionRange(ta.value.length,ta.value.length);}
};

window._cancelEditComment=(commentId)=>{
  const c=_discussComments.find(x=>x.id===commentId); if(!c) return;
  const el=document.getElementById(`fce-${commentId}`); if(!el) return;
  el.outerHTML=_commentTextHtml(c,!c.replyToId);
  _editingCommentId=null;
};

window._saveEditComment=async(postId,commentId)=>{
  const ta=document.getElementById(`fceta-${commentId}`);
  const newText=ta?.value?.trim(); if(!newText) return;
  const c=_discussComments.find(x=>x.id===commentId); if(!c) return;
  const {currentUser}=getState();
  if(!currentUser||c.authorId!==currentUser.uid) return;

  try{
    await updateDoc(
      doc(db,"artifacts",APP_ROOM_ID,"public","data","problems",postId,"comments",commentId),
      {text:newText,isEdited:true,editedAt:serverTimestamp()}
    );
    c.text=newText; c.isEdited=true; c.editedAt={toDate:()=>new Date(),seconds:Math.floor(Date.now()/1000)};

    const el=document.getElementById(`fce-${commentId}`); if(!el) return;
    const editedHtml=`<div class="fbc-edited"><i class="fa-solid fa-pencil" style="font-size:.65rem;"></i> ${_dateStr(Date.now())}に編集済み</div>`;
    el.outerHTML=_commentTextHtml(c,!c.replyToId)+editedHtml;
    _editingCommentId=null;
    showToast("編集しました","success");
  }catch(e){
    showToast("編集に失敗しました: "+e.message,"error");
  }
};

// ── 返信投稿 ──────────────────────────────────────────
window._submitDiscussReply=async(postId,replyToId)=>{
  const ta=document.getElementById(`frta-${replyToId}`);
  const text=ta?.value?.trim(); if(!text) return;
  const {currentUser}=getState();
  if(!currentUser){showToast("ログインが必要です","error");return;}

  const sub=document.getElementById(`frsub-${replyToId}`);
  if(sub){sub.disabled=true;sub.textContent="送信中...";}

  try{
    const ref=await addDoc(
      collection(db,"artifacts",APP_ROOM_ID,"public","data","problems",postId,"comments"),
      {text,authorId:currentUser.uid,authorName:currentUser.displayName??"匿名",timestamp:serverTimestamp(),replyToId,likes:0,type:"reply"}
    );
    const newReply={id:ref.id,text,authorId:currentUser.uid,authorName:currentUser.displayName??"匿名",
      timestamp:{seconds:Math.floor(Date.now()/1000),toDate:()=>new Date()},replyToId,likes:0};
    _discussComments.push(newReply);

    if(ta){ta.value="";ta.style.height="auto";}

    // 返信リストに追加
    const listEl=document.getElementById(`frl-${replyToId}`);
    const inputEl=document.getElementById(`fri-${replyToId}`);
    if(listEl&&inputEl){
      const myUid=currentUser.uid;
      const item=document.createElement("div");
      item.innerHTML=_replyItemHtml(newReply,postId,myUid);
      listEl.insertBefore(item.firstChild,inputEl);
      _loadAvatarsInContainer(listEl);
    }
    showToast("返信しました！","success");
  }catch(e){
    showToast("返信に失敗しました: "+e.message,"error");
  }finally{
    if(sub){sub.disabled=false;sub.textContent="返信する";}
  }
};

// ── メイン回答投稿（1人1回） ────────────────────────
window._submitDiscussAnswer=async(postId)=>{
  const {currentUser}=getState();
  if(!currentUser){showToast("ログインが必要です","error");return;}
  const alreadyAnswered=_discussComments.some(c=>!c.replyToId&&c.authorId===currentUser.uid);
  if(alreadyAnswered){showToast("すでに回答済みです。返信から追加コメントができます。","error");return;}
  const input=document.getElementById(`fb-ta-${postId}`);
  const text=input?.value?.trim(); if(!text){showToast("回答を入力してください","error");return;}
  const btn=document.getElementById(`fb-submit-${postId}`);
  if(btn){btn.disabled=true;btn.textContent="投稿中...";}
  try{
    const ref=await addDoc(
      collection(db,"artifacts",APP_ROOM_ID,"public","data","problems",postId,"comments"),
      {text,authorId:currentUser.uid,authorName:currentUser.displayName??"匿名",timestamp:serverTimestamp(),likes:0,type:"answer"}
    );
    await updateDoc(doc(db,"artifacts",APP_ROOM_ID,"public","data","problems",postId),{commentCount:increment(1)});
    _discussComments.push({id:ref.id,text,authorId:currentUser.uid,authorName:currentUser.displayName??"匿名",
      timestamp:{seconds:Math.floor(Date.now()/1000),toDate:()=>new Date()},likes:0});
    if(input){input.value="";input.style.height="auto";}
    showToast("回答を投稿しました！","success");
    const cc=_discussComments.filter(c=>!c.replyToId).length;
    const ccEl=document.getElementById(`fb-cc-${postId}`); if(ccEl) ccEl.textContent=cc+"件の回答";
    _setAnsweredState(postId);
    _renderCommentsList(postId);
  }catch(e){showToast("投稿に失敗しました: "+e.message,"error");}
  finally{if(btn){btn.disabled=false;btn.textContent="回答する";}}
};

// ── 投稿いいね ────────────────────────────────────────
window._fbLike=async(postId,btn)=>{
  const key="liked_"+postId, liked=localStorage.getItem(key)==="true", nv=!liked;
  localStorage.setItem(key,String(nv));
  btn.classList.toggle("liked",nv);
  const icon=btn.querySelector("i"); if(icon) icon.className=nv?"fa-solid fa-thumbs-up":"fa-regular fa-thumbs-up";
  try{
    await updateDoc(doc(db,"artifacts",APP_ROOM_ID,"public","data","problems",postId),{likes:increment(nv?1:-1)});
    const snap=await getDoc(doc(db,"artifacts",APP_ROOM_ID,"public","data","problems",postId));
    const nl=snap.data()?.likes||0;
    const label=document.getElementById(`fb-like-label-${postId}`); if(label) label.textContent=nl>0?`いいね · ${nl}`:"いいね";
    const row=document.getElementById(`fb-likes-row-${postId}`);
    if(row) row.innerHTML=nl>0?`<div class="fb-like-dot"><i class="fa-solid fa-thumbs-up" style="font-size:9px;"></i></div><span style="margin-left:4px;">${nl}</span>`:"";
  }catch(e){
    localStorage.setItem(key,String(liked)); btn.classList.toggle("liked",liked);
    const icon2=btn.querySelector("i"); if(icon2) icon2.className=liked?"fa-solid fa-thumbs-up":"fa-regular fa-thumbs-up";
  }
};

// ── 自動削除 ──────────────────────────────────────────
setTimeout(async()=>{
  try{
    const ago=Timestamp.fromDate(new Date(Date.now()-10*24*60*60*1000));
    const snap=await getDocs(query(collection(db,"artifacts",APP_ROOM_ID,"public","data","problems"),where("style","==","discuss"),where("timestamp","<=",ago)));
    let n=0;
    for(const d of snap.docs){ if((d.data().commentCount||0)===0){await deleteDoc(doc(db,"artifacts",APP_ROOM_ID,"public","data","problems",d.id));n++;} }
    if(n>0) console.log("[Discuss] 自動削除:",n,"件");
  }catch(e){console.warn("[Discuss] 自動削除:",e.message);}
},5000);

// ══════════════════════════════════════════════════════════
// ── 通常投稿（doc8ベース） ───────────────────────────
// ══════════════════════════════════════════════════════════
function _processCommands(html,post){
  if(!html) return "";
  let content=html;
  const conLabels={};
  const conMatch=content.match(/\{\{CON\|([^}]*)\}\}/);
  if(conMatch) conMatch[1].split(",").forEach((lbl,i)=>{const t=lbl.trim();if(t)conLabels[i+1]=t;});
  function _toPdf(url){if(!url)return url;const d=url.match(/drive\.google\.com\/uc\?.*?id=([a-zA-Z0-9_-]+)/);if(d)return`https://drive.google.com/file/d/${d[1]}/preview`;const v=url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);if(v)return`https://drive.google.com/file/d/${v[1]}/preview`;return url;}
  const pdfUrls=post.pdfUrls??(post.pdfUrl?[{url:post.pdfUrl,filename:post.pdfFilename??"添付PDF"}]:[]);
  content=content.replace(/\{\{pdf:(\d+)\}\}/g,(_,n)=>{const pdf=pdfUrls[parseInt(n)-1];if(!pdf)return"";const pv=_toPdf(pdf.url);return`<a href="${pv}" target="_blank" style="display:flex;align-items:center;gap:12px;padding:14px 16px;background:#fff;border:1px solid #e5e7eb;border-radius:12px;text-decoration:none;margin:8px 0;transition:background .15s;" onmouseover="this.style.background='#fff1f2'" onmouseout="this.style.background='#fff'"><div style="width:44px;height:44px;background:#fee2e2;color:#ef4444;border-radius:10px;display:flex;align-items:center;justify-content:center;font-size:1.4rem;flex-shrink:0;"><i class="fa-solid fa-file-pdf"></i></div><div style="flex:1;min-width:0;"><div style="font-size:.88rem;font-weight:700;color:#374151;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escHtml(pdf.filename)}</div><div style="font-size:.72rem;color:#9ca3af;margin-top:3px;">タップしてプレビュー表示</div></div><i class="fa-solid fa-arrow-up-right-from-square" style="color:#d1d5db;font-size:.85rem;flex-shrink:0;"></i></a>`;});
  content=content.replace(/\{\{pdf\}\}/g,()=>{if(pdfUrls.length>0){const items=pdfUrls.map(pdf=>{const pv=_toPdf(pdf.url);return`<a href="${pv}" target="_blank" style="display:flex;align-items:center;gap:10px;padding:12px;background:#fff;border:1px solid #f0f0f0;border-radius:10px;text-decoration:none;margin-bottom:8px;transition:background .15s;" onmouseover="this.style.background='#fff1f2'" onmouseout="this.style.background='#fff'"><div style="width:36px;height:36px;background:#fee2e2;color:#ef4444;border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:1.1rem;flex-shrink:0;"><i class="fa-solid fa-file-pdf"></i></div><span style="font-size:.82rem;font-weight:600;color:#374151;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escHtml(pdf.filename)}</span><i class="fa-solid fa-arrow-up-right-from-square" style="color:#d1d5db;font-size:.75rem;flex-shrink:0;"></i></a>`;}).join("");return`<div style="background:#fff;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden;margin:16px 0;"><div style="background:#fff1f2;padding:12px 16px;display:flex;justify-content:space-between;align-items:center;cursor:pointer;font-weight:700;color:#b91c1c;" onclick="this.nextElementSibling.style.display=this.nextElementSibling.style.display==='none'?'block':'none'"><span><i class="fa-solid fa-folder-open"></i> 添付PDF（${pdfUrls.length}件）</span><i class="fa-solid fa-chevron-down" style="font-size:.8rem;"></i></div><div style="padding:12px;display:none;">${items}</div></div>`;}return`<div style="margin:16px 0;padding:16px;border:2px dashed #fca5a5;background:#fff1f2;text-align:center;border-radius:12px;color:#dc2626;font-weight:700;"><i class="fa-solid fa-file-pdf" style="font-size:1.5rem;margin-bottom:8px;display:block;"></i>PDFは公開後にここに表示されます</div>`;});
  const images=post.images??[];const usedIdx=new Set();
  content=content.replace(/\{\{image:(\d+)(?::size:(\d+))?\}\}/g,(_,n,sz)=>{const idx=parseInt(n)-1,img=images[idx];if(!img)return"";usedIdx.add(idx);const src=typeof img==="string"?img:img.src;const maxW=[20,40,60,80,100][Math.min((sz?parseInt(sz):3)-1,4)];return`<img src="${src}" style="max-width:${maxW}%;height:auto;border-radius:8px;margin:8px 0;border:1px solid #f0f0f0;display:block;cursor:zoom-in;" onclick="window._openImageModal('${src}')" loading="lazy">`;});
  const unused=images.filter((_,i)=>!usedIdx.has(i));
  if(unused.length>0) content+=unused.map(img=>{const src=typeof img==="string"?img:img.src;return`<img src="${src}" style="max-width:100%;height:auto;border-radius:8px;margin:8px 0;border:1px solid #f0f0f0;display:block;cursor:zoom-in;" onclick="window._openImageModal('${src}')" loading="lazy">`;}).join("");
  const iconFolders=post.iconFolders??[];const iconSettings=post.iconSettings??{showBubble:true,showName:true};
  content=content.replace(/\{\{icon(\d+)\.(\d+)\}\}([\s\S]*?)(?=<br>|<\/div>|<div|\{\{icon|$)/g,(_,fId,iIdx,sp)=>{const folder=iconFolders.find(f=>f.id===parseInt(fId));const imgSrc=folder?.images?.[parseInt(iIdx)]??"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='40' height='40'><circle cx='20' cy='20' r='20' fill='%23ccc'/></svg>";const cn=folder?.name??`キャラ${fId}`;const cs=sp.replace(/^<br>|<br>$/g,"").trim();const nh=iconSettings.showName?`<span style="font-size:.6rem;color:#888;margin-top:4px;display:block;text-align:center;max-width:64px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:700;">${escHtml(cn)}</span>`:"";const bh=iconSettings.showBubble?`<div style="background:#f3f4f6;padding:12px 14px;border-radius:16px 16px 16px 4px;font-size:.88rem;line-height:1.6;max-width:80%;word-break:break-word;box-shadow:0 1px 3px rgba(0,0,0,.08);">${cs}</div>`:`<div style="font-size:.88rem;line-height:1.6;word-break:break-word;">${cs}</div>`;return`<div style="display:flex;gap:12px;margin:16px 0;align-items:flex-start;"><div style="flex-shrink:0;display:flex;flex-direction:column;align-items:center;"><img src="${imgSrc}" style="width:56px;height:56px;border-radius:50%;object-fit:cover;border:2px solid #e5e7eb;box-shadow:0 1px 4px rgba(0,0,0,.1);" alt="${escHtml(cn)}">${nh}</div>${bh}</div>`;});
  if(!document.getElementById("so-img-modal")){const m=document.createElement("div");m.id="so-img-modal";m.style.cssText="display:none;position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.9);align-items:center;justify-content:center;cursor:pointer;";m.onclick=()=>{m.style.display="none";document.body.style.overflow="";};m.innerHTML='<img id="so-img-modal-img" style="max-width:95vw;max-height:90vh;border-radius:8px;object-fit:contain;">';document.body.appendChild(m);}
  content=content.replace(/\{\{url_preview:([^}]+)\}\}/g,(_,pid)=>{const p=getState().allPostsCache?.find(x=>x.id===pid);if(p)return`<a class="so-url-preview" href="/?post=${pid}" onclick="event.preventDefault();openDetail('${pid}')"><div class="so-url-preview-inner"><div class="so-url-preview-title">${escHtml(p.text)}</div></div></a>`;return`<div style="border:2px solid #3B82F6;border-radius:8px;padding:8px 12px;margin:6px 0;background:#EFF6FF;font-size:.8rem;color:#1D4ED8;">🔗 投稿リンク</div>`;});
  const ytR=/(?:https?:\/\/)?(?:www\.)?(?:youtube\.com\/(?:watch\?.*v=|embed\/|v\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})[^\s<]*/gi;
  content=content.replace(ytR,(_,id)=>`<div style="max-width:480px;margin:16px auto;"><div style="position:relative;padding-bottom:56.25%;height:0;"><iframe style="position:absolute;top:0;left:0;width:100%;height:100%;border-radius:8px;" src="https://www.youtube.com/embed/${id}" frameborder="0" allowfullscreen></iframe></div></div>`);
  content=content.replace(/\{\{転送元([a-zA-Z0-9_]+):([^}]+)\}\}/g,(_,id,txt)=>`<span onclick="window._scrollToTarget('target-${id}')" style="color:#2563eb;font-weight:700;text-decoration:underline;cursor:pointer;">${txt.trim()}</span>`);
  content=content.replace(/\{\{転送先([a-zA-Z0-9_]+):([^}]+)\}\}/g,(_,id,txt)=>`<span id="target-${id}" style="font-weight:700;">${txt.trim()}</span>`);
  content=content.replace(/\{\{▲([^|]+)\|([^}]+)\}\}/g,(_,title,body)=>`<div class="so-collapsible-box"><div class="so-collapsible-header" onclick="this.nextElementSibling.classList.toggle('open');this.querySelector('.so-collapsible-icon').classList.toggle('open')"><span>${title.trim()}</span><i class="fa-solid fa-chevron-down so-collapsible-icon"></i></div><div class="so-collapsible-content"><div class="so-collapsible-inner">${body.trim()}</div></div></div>`);
  content=content.replace(/\{\{CON\|([^}]*)\}\}/g,(_,items)=>{const labels=items.split(",").map(s=>s.trim()).filter(Boolean);return`<div class="so-con-box"><div class="so-con-title"><i class="fa-regular fa-file-lines"></i> Contents</div>${labels.map((label,i)=>`<div class="so-con-item" onclick="window._scrollToAnchor(${i+1})"><span style="color:#333;font-size:.72rem;">▶</span><span class="so-con-num">${i+1}</span><span>${label}</span></div>`).join("")}</div>`;});
  content=content.replace(/\{\{AN(\d+)\}\}/g,(_,num)=>{const n=parseInt(num);return`<div class="so-an-header" id="an-anchor-${n}"><span class="so-an-num">${n}</span><span>${conLabels[n]||`セクション${n}`}</span></div>`;});
  content=content.replace(/\{\{CH\|([\s\S]*?)\}\}/g,(_,body)=>`<div class="so-ch-wrap"><span class="so-ch-label"><span style="font-size:.9rem;color:#27ae60;">✓</span> check</span><div style="font-size:.85rem;line-height:1.65;color:#333;margin-top:4px;">${body.trim()}</div></div>`);
  content=content.replace(/\{\{PO\|([\s\S]*?)\}\}/g,(_,body)=>`<div class="so-po-wrap"><span class="so-po-label"><i class="fa-solid fa-lightbulb"></i> points</span><div style="font-size:.85rem;line-height:1.65;color:#333;margin-top:4px;">${body.trim()}</div></div>`);
  content=content.replace(/\{\{ST\|([^}]*)\}\}/g,(_,items)=>{const steps=items.split(",").map(s=>s.trim()).filter(Boolean);return`<div class="so-st-wrap">${steps.map((step,i)=>`<div class="so-st-row"><div class="so-st-circle"><span class="so-st-label">STEP</span><span class="so-st-num">${i+1}</span></div><div class="so-st-content">${step}</div></div>`).join("")}</div>`;});
  content=content.replace(/\{\{[qQ]\|([\s\S]*?)\}\}/g,(_,body)=>`<div class="so-q-wrap"><span class="so-q-label"><i class="fa-solid fa-book-open-reader"></i> 問題</span><div style="font-size:.9rem;line-height:1.7;color:#333;margin-top:4px;">${body.trim()}</div></div>`);
  content=content.replace(/\{\{page\d*\}\}/gi,'<hr style="border:none;border-top:1px dashed #ddd;margin:16px 0;">');
  return content;
}

window._openImageModal=(src)=>{const m=document.getElementById("so-img-modal"),i=document.getElementById("so-img-modal-img");if(!m||!i)return;i.src=src;m.style.display="flex";document.body.style.overflow="hidden";};
window._scrollToTarget=(id)=>{const el=document.getElementById(id),dv=document.getElementById("detail-view");if(el&&dv)dv.scrollTo({top:Math.max(0,el.offsetTop-60),behavior:"smooth"});};
window._scrollToAnchor=(n)=>{const el=document.getElementById(`an-anchor-${n}`),dv=document.getElementById("detail-view");if(el&&dv)dv.scrollTo({top:Math.max(0,el.offsetTop-60),behavior:"smooth"});};

export function renderDetailContent(post){
  const container=document.getElementById("detail-content"); if(!container) return;
  const{currentPage,isGuestMode}=getState();
  const pages=splitIntoPages?.(post.explanation||"")??[post.explanation??""];
  const content=_processCommands(pages[currentPage]??"",post);
  const gradeLabel={elementary:"小学生",junior:"中学生",high:"高校生"}[post.category]??"応用";
  const colorKey={elementary:"elem",junior:"jun",high:"high"}[post.category]??"univ";
  const gc={elem:"background:#fef9c3;color:#92400e;",jun:"background:#dcfce7;color:#166534;",high:"background:#dbeafe;color:#1d4ed8;",univ:"background:#f3e8ff;color:#6b21a8;"};
  const editedHtml=post.isEdited&&post.editedAt?`<span style="font-size:.72rem;color:#bbb;margin-left:8px;"><i class="fa-solid fa-pencil" style="font-size:.65rem;"></i> ${formatDate?.(post.editedAt)??""}に更新</span>`:"";
  const commentInputHtml=isGuestMode?`<div style="text-align:center;font-size:.8rem;color:#aaa;padding:12px 0;">コメントするには<a href="#" onclick="document.getElementById('login-required-modal')?.classList.remove('hidden');return false;" style="color:#f97316;font-weight:700;">ログイン</a>が必要です</div>`:`<div class="so-new-comment-area"><textarea id="comment-input" rows="2" class="so-cmnt-textarea" placeholder="コメントを入力… (@ai でAIと会話、Ctrl+Enterで送信)"></textarea><div class="so-cmnt-toolbar"><span class="so-char-count" id="comment-char-count">0 / 500</span><button onclick="submitAnswer('${post.id}')" class="so-cmnt-send-btn"><i class="fa-regular fa-paper-plane"></i> 送信</button></div></div>`;
  container.innerHTML=`<div class="mb-6"><div style="display:flex;align-items:center;gap:10px;margin-bottom:12px;flex-wrap:wrap;"><span style="font-size:.72rem;font-weight:700;padding:4px 12px;border-radius:20px;${gc[colorKey]}">${gradeLabel}</span><span style="font-size:.75rem;color:#bbb;">${formatDate?.(post.timestamp)??""}</span>${editedHtml}</div><div style="display:flex;align-items:center;gap:6px;margin-bottom:14px;cursor:pointer;" onclick="window.location.href='mypage.html?uid=${post.authorId}'"><i class="fa-solid fa-circle-user" style="color:#ddd;font-size:1rem;"></i><span style="font-size:.78rem;font-weight:700;color:#888;text-decoration:underline;text-decoration-color:#ddd;">${escHtml(post.authorName??"不明なユーザー")}</span>${post.isAdmin?'<i class="fa-solid fa-circle-check" style="color:#3b82f6;font-size:.75rem;"></i>':""}<i class="fa-solid fa-chevron-right" style="font-size:.6rem;color:#ccc;margin-left:2px;"></i></div><h1 style="font-size:1.6rem;font-weight:800;color:#111;margin-bottom:12px;line-height:1.35;">${escHtml(post.text)}</h1><div style="height:1px;background:#f0f0f0;margin-bottom:16px;"></div><div id="detail-content-text" style="color:#222;line-height:1.75;margin-bottom:32px;margin-top:0;">${content.trim()}</div><div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;">${renderHashtagBadges?.(post.tags)??""}</div><div id="detail-author-card-wrap" style="margin-bottom:24px;"></div><div id="detail-answers-section" class="no-print"><div class="so-answers-header"><span class="so-answers-title">コメント</span></div><div id="detail-answers-container"><div style="text-align:center;color:#ccc;font-size:.82rem;padding:20px 0;">読み込み中…</div></div><div id="private-chat-container"></div>${commentInputHtml}</div></div>`;
  tryRenderMath?.(container);
  _appendAuthorCard(post);
  _updateDeleteButton(post);
}
window.renderDetailContent=renderDetailContent;

function _appendAuthorCard(post){
  const placeholder=document.getElementById("detail-author-card-wrap"); if(!placeholder) return;
  placeholder.innerHTML="";
  const shareRow=document.createElement("div"); shareRow.style.cssText="display:flex;align-items:center;gap:10px;margin-bottom:16px;padding-top:16px;border-top:1px solid #f0f0f0;";
  const shareBtn=document.createElement("button"); shareBtn.style.cssText="display:flex;align-items:center;gap:6px;padding:8px 16px;border-radius:20px;background:#f3f4f6;color:#555;border:none;cursor:pointer;font-size:.82rem;font-weight:700;font-family:inherit;";
  shareBtn.innerHTML='<i class="fa-solid fa-arrow-up-from-bracket"></i> この投稿を共有'; shareBtn.onclick=()=>window._doSharePost(); shareRow.appendChild(shareBtn); placeholder.appendChild(shareRow);
  const card=document.createElement("div"); card.id="detail-author-card"; card.style.cssText="background:#f9fafb;border:1.5px solid #e5e7eb;border-radius:16px;padding:16px;display:flex;gap:14px;align-items:flex-start;";
  const iconDiv=document.createElement("div"); iconDiv.id="detail-author-icon"; iconDiv.dataset.uid=post.authorId; iconDiv.style.cssText="width:52px;height:52px;background:#e5e7eb;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:1.4rem;font-weight:800;color:#fff;cursor:pointer;flex-shrink:0;overflow:hidden;"; iconDiv.textContent=(post.authorName||"?")[0]; iconDiv.onclick=()=>{window.location.href="mypage.html?uid="+post.authorId;};
  const textDiv=document.createElement("div"); textDiv.style.cssText="flex:1;min-width:0;";
  const nameDiv=document.createElement("div"); nameDiv.style.cssText="font-weight:700;color:#111;font-size:.95rem;cursor:pointer;margin-bottom:6px;display:flex;align-items:center;gap:5px;"; nameDiv.onclick=()=>{window.location.href="mypage.html?uid="+post.authorId;}; nameDiv.appendChild(document.createTextNode(post.authorName||"不明なユーザー"));
  if(post.isAdmin){const chk=document.createElement("i");chk.className="fa-solid fa-circle-check";chk.style.cssText="color:#3b82f6;font-size:.8rem;";nameDiv.appendChild(chk);}
  const bioDiv=document.createElement("div"); bioDiv.id="detail-author-bio"; bioDiv.style.cssText="font-size:.82rem;color:#666;line-height:1.6;white-space:pre-wrap;margin-bottom:10px;"; bioDiv.textContent="読み込み中…";
  const mypageBtn=document.createElement("button"); mypageBtn.id="detail-mypage-btn"; mypageBtn.style.cssText="padding:6px 16px;border-radius:20px;border:1.5px solid #e5e7eb;background:#fff;color:#555;font-size:.78rem;font-weight:700;cursor:pointer;font-family:inherit;"; mypageBtn.innerHTML='<i class="fa-solid fa-wifi" style="margin-right:4px;"></i>マイページを見る'; mypageBtn.onclick=()=>{window.location.href="mypage.html?uid="+post.authorId;};
  textDiv.appendChild(nameDiv);textDiv.appendChild(bioDiv);textDiv.appendChild(mypageBtn);card.appendChild(iconDiv);card.appendChild(textDiv);placeholder.appendChild(card);
  import("https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js").then(m=>m.getDoc(m.doc(db,"artifacts",APP_ROOM_ID,"public","data","users",post.authorId))).then(uSnap=>{
    const cardEl=document.getElementById("detail-author-card"),bioEl=document.getElementById("detail-author-bio"),iconEl=document.getElementById("detail-author-icon"),mpBtn=document.getElementById("detail-mypage-btn");
    if(!cardEl||!bioEl) return;
    const ud=uSnap.exists()?uSnap.data():{};
    if(ud.bioPublic===false){cardEl.parentElement.innerHTML="";return;}
    let barColor=(ud.barColor||ud.mainColor||"").startsWith("#")?(ud.barColor||ud.mainColor):"#f97316";
    let hx=barColor.slice(1);if(hx.length===3)hx=hx[0]+hx[0]+hx[1]+hx[1]+hx[2]+hx[2];
    const r=parseInt(hx.slice(0,2),16),g=parseInt(hx.slice(2,4),16),b=parseInt(hx.slice(4,6),16);
    if(!isNaN(r)){cardEl.style.background=`rgba(${r},${g},${b},0.1)`;cardEl.style.borderColor=`rgba(${r},${g},${b},0.4)`;if(iconEl&&!ud.iconImageUrl)iconEl.style.background=`linear-gradient(135deg,rgba(${r},${g},${b},0.6),${barColor})`;if(mpBtn){mpBtn.style.borderColor=barColor;mpBtn.style.color=barColor;}}
    if(ud.iconImageUrl&&iconEl){const img=document.createElement("img");img.src=ud.iconImageUrl;img.style.cssText="width:52px;height:52px;object-fit:cover;display:block;border-radius:50%;";iconEl.textContent="";iconEl.appendChild(img);}
    bioEl.textContent=ud.bio||"自己紹介はまだありません。";
  }).catch(()=>{const b=document.getElementById("detail-author-bio");if(b)b.textContent="";});
}

window.printDetail=()=>{
  const content=document.getElementById("detail-content");if(!content)return;
  const printWin=window.open("","_blank","width=800,height=600");if(!printWin){showToast("ポップアップをブロックされました","error");return;}
  printWin.document.write("<!DOCTYPE html><html><head><meta charset='utf-8'><title>印刷</title><link rel='stylesheet' href='https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.css'><style>body{font-family:-apple-system,sans-serif;max-width:720px;margin:40px auto;color:#111;line-height:1.75;}h1{font-size:1.4rem;font-weight:800;margin-bottom:8px;}.no-print,#detail-answers-section,#detail-author-card-wrap,button{display:none!important;}img{max-width:100%;height:auto;border-radius:6px;}@media print{body{margin:20px;}}</style></head><body>"+content.innerHTML+"</body></html>");
  printWin.document.close();printWin.focus();setTimeout(()=>printWin.print(),600);
};

export function changePage(pageNum){
  setState({currentPage:pageNum});
  const{allPostsCache,currentDetailPostId}=getState();
  const post=allPostsCache?.find(p=>p.id===currentDetailPostId);
  if(post)renderDetailContent(post);
  document.getElementById("detail-view")?.scrollTo(0,0);
}
window.changePage=changePage;

const FURIGANA_GAS="https://script.google.com/macros/s/AKfycbyS7Ii1RLQRMqu2xHHnxC6uZzyNcEUhKVgf2K7TU0lLbqTStvbrOKcqi3UWM_T6UC9p/exec";
const CACHE_TTL_MS=72*60*60*1000;
window.applyFurigana=async()=>{
  const btn=document.getElementById("detail-furigana-btn"),contentEl=document.getElementById("detail-content-text");if(!contentEl)return;
  const originalHTML=contentEl.innerHTML;if(!originalHTML.trim()){showToast("内容がありません","error");return;}
  if(!document.getElementById("furigana-style")){const style=document.createElement("style");style.id="furigana-style";style.textContent=`ruby{display:ruby;}rt{display:ruby-text;font-size:.5em;color:#888;line-height:1;}rp{display:none;}@keyframes rubyFlash{0%,100%{background:transparent}30%{background:#FEF08A}}.ruby-flash{animation:rubyFlash 1.2s ease-out;}`;document.head.appendChild(style);}
  const{currentDetailPostId}=getState();
  try{const cacheSnap=await getDoc(doc(db,"artifacts",APP_ROOM_ID,"public","data","furigana_cache",currentDetailPostId));if(cacheSnap.exists()){const d=cacheSnap.data();if(Date.now()-(d.timestamp?.toMillis?.()||0)<CACHE_TTL_MS&&d.html){contentEl.innerHTML=d.html;showToast("ふりがなを表示しました","success");if(btn){btn.innerHTML='<i class="fa-solid fa-language"></i> ふりがな済';btn.disabled=true;}return;}}}catch(_){}
  if(btn){btn.innerHTML='<i class="fa-solid fa-spinner fa-spin"></i> 変換中…';btn.disabled=true;}
  const parts=[...originalHTML.matchAll(/.{1,600}/gs)].map(m=>m[0]);showToast(`${parts.length}ブロックに分けて変換します`,"info");let processed=originalHTML;
  try{
    for(let i=0;i<parts.length;i++){if(btn)btn.innerHTML=`<i class="fa-solid fa-spinner fa-spin"></i> ${i+1}/${parts.length} 変換中…`;try{const res=await fetch(FURIGANA_GAS,{method:"POST",body:JSON.stringify({action:"furigana",text:parts[i]})});const data=await res.json();if(data.error)throw new Error(data.message);const result=(data.result||parts[i]).replace(/^```[\w]*/gm,"").replace(/```$/gm,"").trim().replace(/<ruby>/g,'<ruby class="ruby-flash">');processed=processed.replace(parts[i],result);contentEl.innerHTML=processed;}catch(_){}}
    try{await setDoc(doc(db,"artifacts",APP_ROOM_ID,"public","data","furigana_cache",currentDetailPostId),{html:processed,timestamp:serverTimestamp(),postId:currentDetailPostId});}catch(_){}
    showToast("ふりがなを付けました","success");if(btn){btn.innerHTML='<i class="fa-solid fa-language"></i> ふりがな済';btn.disabled=true;}
  }catch(e){contentEl.innerHTML=originalHTML;showToast("ふりがな失敗: "+e.message,"error");if(btn){btn.innerHTML='<i class="fa-solid fa-language"></i> ふりがな';btn.disabled=false;}}
};

window.submitAnswer=submitAnswer;
window._doSharePost=async function(){
  const pid=window._detailPostId;if(!pid)return;
  const title=document.querySelector("#detail-content h1")?.textContent?.trim()??"";
  const url=window.location.origin+"/share/"+pid;
  if(navigator.share){try{await navigator.share({title,url});}catch(_){}}
  else{try{await navigator.clipboard.writeText(url);showToast("URLをコピーしました","success");}catch(_){alert(url);}}
};