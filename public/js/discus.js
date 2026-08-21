// js/discuss.js — 完全自己完結版
// detail.js / window.openDetail に依存しない
import {
    collection, query, where, getDocs, deleteDoc, doc, getDoc,
    addDoc, serverTimestamp, Timestamp, updateDoc, increment, orderBy
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { db } from "./firebase.js";
import { APP_ROOM_ID } from "./config.js";
import { getState, setState } from "./store.js";   // ★ setState も追加
import { showToast } from "./ui.js";
import { tryRenderMath } from "./ui.js";

// ─── ユーティリティ ──────────────────────────
function _esc(s) {
    return String(s ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;")
        .replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
}
function _relTime(ms) {
    const d = Date.now() - ms;
    if (d < 60000)       return "たった今";
    if (d < 3600000)     return Math.floor(d/60000)+"分前";
    if (d < 86400000)    return Math.floor(d/3600000)+"時間前";
    if (d < 86400000*30) return Math.floor(d/86400000)+"日前";
    return new Date(ms).toLocaleDateString("ja-JP");
}
function _init(name) { return String(name||"?")[0].toUpperCase(); }
function _color(name) {
    const c=["#7c3aed","#1d4ed8","#0369a1","#0f766e","#15803d","#b45309","#b91c1c","#7e22ce","#c2410c"];
    let h=0; for(let i=0;i<name.length;i++) h=(h*31+name.charCodeAt(i))&0xffffffff;
    return c[Math.abs(h)%c.length];
}

// ─── CSS ─────────────────────────────────────
;(function injectCSS() {
    if (document.getElementById("discuss-css")) return;
    const s = document.createElement("style");
    s.id = "discuss-css";
    s.textContent = `
.so-q-card{background:#fff;border-radius:14px;border:1px solid #e8e8e8;overflow:hidden;cursor:pointer;transition:box-shadow .18s,transform .18s}
.so-q-card:hover{box-shadow:0 4px 16px rgba(124,58,237,.12);transform:translateY(-1px)}

#detail-view.discuss-mode{background:#f0f2f5!important}
#detail-view.discuss-mode #detail-content{padding:0!important;max-width:100%!important;width:100%!important}

.fb-post{background:#fff;margin-bottom:8px}
.fb-post-header{display:flex;align-items:center;gap:10px;padding:14px 16px 10px}
.fb-av{width:40px;height:40px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#fff;font-size:16px;font-weight:700;flex-shrink:0;user-select:none}
.fb-author-name{font-size:.92rem;font-weight:700;color:#050505;line-height:1.2}
.fb-post-meta{font-size:.72rem;color:#65676b;display:flex;align-items:center;gap:4px;margin-top:2px}
.fb-post-q{padding:0 16px 4px;font-size:1rem;font-weight:700;color:#050505;line-height:1.5}
.fb-post-body{padding:4px 16px 12px;font-size:.92rem;line-height:1.65;color:#1c1e21;white-space:pre-wrap}
.fb-post-img{width:100%;display:block;max-height:420px;object-fit:contain;background:#f0f2f5;cursor:zoom-in}
.fb-post-tags{display:flex;flex-wrap:wrap;gap:6px;padding:8px 16px 10px}
.fb-post-tag{font-size:.7rem;color:#1877f2;background:#e7f3ff;padding:3px 10px;border-radius:20px;font-weight:600;cursor:pointer;border:none;font-family:inherit}
.fb-stats-bar{padding:6px 16px;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #e4e6eb}
.fb-stats-likes{display:flex;align-items:center;gap:4px;font-size:.82rem;color:#65676b}
.fb-like-icon{width:18px;height:18px;border-radius:50%;background:#1877f2;display:flex;align-items:center;justify-content:center;color:#fff;font-size:9px}
.fb-stats-cc{font-size:.82rem;color:#65676b}
.fb-action-bar{display:flex;border-bottom:1px solid #e4e6eb}
.fb-action-btn{flex:1;display:flex;align-items:center;justify-content:center;gap:6px;padding:8px 0;font-size:.87rem;font-weight:600;color:#65676b;cursor:pointer;background:none;border:none;font-family:inherit;transition:background .15s}
.fb-action-btn:hover{background:#f0f2f5}
.fb-action-btn.liked{color:#1877f2}
.yt-comments-wrap{background:#fff;padding-top:4px}
.yt-comments-hdr{padding:12px 16px 6px;display:flex;align-items:center;gap:8px}
.yt-comments-title{font-size:.95rem;font-weight:700;color:#0f0f0f}
.yt-comments-count{font-size:.88rem;color:#606060}
.yt-input-wrap{padding:8px 16px 12px;display:flex;gap:10px;align-items:flex-start}
.yt-input-av{width:32px;height:32px;border-radius:50%;flex-shrink:0;display:flex;align-items:center;justify-content:center;color:#fff;font-size:13px;font-weight:700;user-select:none}
.yt-input-inner{flex:1;min-width:0}
.yt-input-ta{width:100%;border:none;border-bottom:1.5px solid #e0e0e0;outline:none;font-size:.88rem;font-family:inherit;resize:none;background:transparent;padding:4px 0;line-height:1.5;color:#0f0f0f;overflow:hidden}
.yt-input-ta::placeholder{color:#909090}
.yt-input-ta:focus{border-bottom-color:#606060}
.yt-input-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:8px}
.yt-btn-cancel{background:none;border:none;font-size:.82rem;font-weight:600;color:#606060;cursor:pointer;padding:8px 14px;border-radius:20px;font-family:inherit}
.yt-btn-cancel:hover{background:#f0f2f5}
.yt-btn-submit{background:#065fd4;color:#fff;border:none;font-size:.82rem;font-weight:600;cursor:pointer;padding:8px 14px;border-radius:20px;font-family:inherit}
.yt-btn-submit:hover:not(:disabled){background:#0456bc}
.yt-btn-submit:disabled{background:#ccc;cursor:not-allowed}
.yt-comment{padding:10px 16px;display:flex;gap:10px}
.yt-comment-av{width:32px;height:32px;border-radius:50%;flex-shrink:0;display:flex;align-items:center;justify-content:center;color:#fff;font-size:13px;font-weight:700;user-select:none}
.yt-comment-body{flex:1;min-width:0}
.yt-comment-hdr{display:flex;align-items:baseline;gap:6px;flex-wrap:wrap;margin-bottom:3px}
.yt-comment-name{font-size:.82rem;font-weight:700;color:#0f0f0f}
.yt-comment-time{font-size:.75rem;color:#606060}
.yt-comment-text{font-size:.88rem;color:#0f0f0f;line-height:1.55;white-space:pre-wrap;word-break:break-word}
.yt-comment-acts{display:flex;align-items:center;gap:2px;margin-top:5px}
.yt-like-btn{background:none;border:none;cursor:pointer;padding:4px 8px;border-radius:20px;font-size:.78rem;color:#606060;font-family:inherit;display:flex;align-items:center;gap:3px}
.yt-like-btn:hover{background:#f0f2f5}
.yt-login-prompt{padding:16px;display:flex;align-items:center;justify-content:space-between;gap:12px;background:#fff}
.yt-login-text{font-size:.85rem;color:#606060}
.yt-login-btn{background:none;border:2px solid #065fd4;color:#065fd4;font-size:.82rem;font-weight:700;padding:7px 16px;border-radius:20px;cursor:pointer;font-family:inherit;white-space:nowrap}
.yt-login-btn:hover{background:#e8f0fc}
.yt-empty-msg{text-align:center;padding:32px 16px;color:#909090;font-size:.85rem}
    `;
    document.head.appendChild(s);
})();

// ─── 自動削除 ─────────────────────────────────
async function autoDeleteExpiredDiscuss() {
    try {
        const ago = Timestamp.fromDate(new Date(Date.now()-10*24*60*60*1000));
        const snap = await getDocs(query(
            collection(db,"artifacts",APP_ROOM_ID,"public","data","problems"),
            where("style","==","discuss"), where("timestamp","<=",ago)
        ));
        let n=0;
        for (const d of snap.docs) {
            if ((d.data().commentCount||0)===0) {
                await deleteDoc(doc(db,"artifacts",APP_ROOM_ID,"public","data","problems",d.id));
                n++;
            }
        }
        if(n>0) console.log("[Discuss] 自動削除:",n,"件");
    } catch(e){ console.warn("[Discuss] 自動削除:",e.message); }
}

// ══════════════════════════════════════════════════════════
// ★★★ discuss 専用の詳細オープン関数 ★★★
//
// detail.js / window.openDetail に一切依存しない。
// カードクリック時はこの関数だけ使う。
// ══════════════════════════════════════════════════════════
export async function _openDiscussPost(postId, isPopState = false) {
    const urlParams = new URLSearchParams(location.search);
    const targetCommentId = urlParams.get("comment") ?? null;

    // ── 履歴管理（detail.js と同期） ──────────────────
    if (!isPopState) {
        const newUrl = `/post/${encodeURIComponent(postId)}${targetCommentId ? `?comment=${encodeURIComponent(targetCommentId)}` : ""}`;
        if (urlParams.get("post") === postId) {
            window.history.replaceState({ postId }, "", newUrl);
        } else {
            window.history.pushState({ postId }, "", newUrl);
        }
    }
    // ────────────────────────────────────────────────────

    // detail-view を表示
    const dv  = document.getElementById("detail-view");
    const fab = document.getElementById("fab-btn");
    if (dv) {
        dv.scrollTop = 0;
        dv.classList.remove("hidden");
        dv.style.display = "flex";
    }
    if (fab) fab.style.display = "none";

    // Store 更新
    setState({ currentDetailPostId: postId, currentPage: 0 });

    // ローディング表示
    const dc = document.getElementById("detail-content");
    if (dc) {
        dc.innerHTML = `<div style="text-align:center;padding:56px 16px;color:#bbb;">
            <i class="fa-solid fa-spinner fa-spin" style="font-size:2rem;"></i>
        </div>`;
    }

    // 投稿データ取得
    const { allPostsCache } = getState();
    let post = allPostsCache?.find(p => p.id === postId);
    if (!post) {
        try {
            const snap = await getDoc(
                doc(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId)
            );
            if (snap.exists()) post = { id: snap.id, ...snap.data() };
        } catch(e) {
            console.warn("[Discuss] Firestore取得エラー:", e.message);
        }
    }

    if (!post) {
        if (dc) dc.innerHTML = `<div style="text-align:center;padding:40px;color:#c00;">投稿が見つかりませんでした</div>`;
        return;
    }

    // discuss でない投稿が来たら detail.js に委譲
    if (post.style !== "discuss") {
        if (typeof window.openDetail === "function") {
            window.openDetail(postId, isPopState); // ★ ここも引数を渡す
        }
        return;
    }

    await renderDiscussDetail(postId, post);
}

// ─── FB × YT 詳細UI ─────────────────────────
async function renderDiscussDetail(postId, post) {
    const dv = document.getElementById("detail-view");
    const dc = document.getElementById("detail-content");
    if (!dv || !dc) return;

    dv.classList.add("discuss-mode");

    const { currentUser, isGuestMode } = getState();
    const pt    = post.timestamp?.toDate?.().getTime() ?? Date.now();
    const an    = post.authorName || "匿名";
    const ac    = _color(an);
    const ai    = _init(an);
    const cc    = post.commentCount || 0;
    const likes = post.likes || 0;
    const liked = localStorage.getItem("liked_" + postId) === "true";
    const mn    = currentUser?.displayName || "";
    const mc    = mn ? _color(mn) : "#9ca3af";
    const mi    = mn ? _init(mn) : "?";
    const body  = (post.explanation || "").replace(/<[^>]*>/g, "").replace(/\{\{[^}]*\}\}/g, "").trim();

    let img = "";
    if (post.images?.length) {
        const s = typeof post.images[0] === "string" ? post.images[0] : post.images[0]?.src;
        if (s) img = `<img class="fb-post-img" src="${_esc(s)}" alt=""
            onclick="if(window._openImageModal)window._openImageModal('${_esc(s)}')">`;
    }
    const tags = (post.tags || []).map(t =>
        `<button class="fb-post-tag" data-hashtag="${_esc(t)}">#${_esc(t)}</button>`
    ).join("");

    dc.innerHTML = `
        <div class="fb-post">
            <div class="fb-post-header">
                <div class="fb-av" style="background:${ac}">${ai}</div>
                <div>
                    <div class="fb-author-name">${_esc(an)}</div>
                    <div class="fb-post-meta">
                        <span>${_relTime(pt)}</span><span>·</span>
                        <i class="fa-solid fa-earth-asia" style="font-size:10px;"></i>
                    </div>
                </div>
            </div>
            <div class="fb-post-q">${_esc(post.text || "")}</div>
            ${body ? `<div class="fb-post-body">${_esc(body)}</div>` : ""}
            ${img}
            ${tags ? `<div class="fb-post-tags">${tags}</div>` : ""}
            <div class="fb-stats-bar">
                <div class="fb-stats-likes">
                    ${likes > 0
                        ? `<div class="fb-like-icon"><i class="fa-solid fa-thumbs-up" style="font-size:9px;"></i></div>
                           <span style="margin-left:4px;">${likes}</span>`
                        : ""}
                </div>
                <span class="fb-stats-cc" id="fb-cc-${postId}">
                    ${cc > 0 ? cc + "件の回答" : ""}
                </span>
            </div>
            <div class="fb-action-bar">
                <button class="fb-action-btn${liked ? " liked" : ""}"
                    id="fb-like-btn-${postId}"
                    onclick="window._fbLike('${postId}',this)">
                    <i class="fa-${liked ? "solid" : "regular"} fa-thumbs-up"></i>
                    <span>いいね${likes > 0 ? " · " + likes : ""}</span>
                </button>
                <button class="fb-action-btn"
                    onclick="document.getElementById('yt-ta-${postId}')?.focus()">
                    <i class="fa-regular fa-comment"></i> 回答する
                </button>
            </div>
        </div>
        <div class="yt-comments-wrap">
            <div class="yt-comments-hdr">
                <span class="yt-comments-title">回答</span>
                <span class="yt-comments-count" id="yt-cc-${postId}">
                    ${cc > 0 ? cc + "件" : ""}
                </span>
            </div>
            ${!isGuestMode ? `
            <div class="yt-input-wrap">
                <div class="yt-input-av" style="background:${mc}">${mi}</div>
                <div class="yt-input-inner">
                    <textarea id="yt-ta-${postId}" class="yt-input-ta" rows="1"
                        placeholder="回答を追加..."
                        oninput="this.style.height='auto';this.style.height=this.scrollHeight+'px';
                                 document.getElementById('yt-submit-${postId}').disabled=!this.value.trim();">
                    </textarea>
                    <div class="yt-input-actions">
                        <button class="yt-btn-cancel" onclick="
                            var t=document.getElementById('yt-ta-${postId}');
                            t.value='';t.style.height='';
                            document.getElementById('yt-submit-${postId}').disabled=true;">
                            キャンセル
                        </button>
                        <button class="yt-btn-submit" id="yt-submit-${postId}" disabled
                            onclick="window.submitDiscussAnswer('${postId}')">
                            回答する
                        </button>
                    </div>
                </div>
            </div>
            ` : `
            <div class="yt-login-prompt">
                <span class="yt-login-text">回答するにはログインが必要です</span>
                <button class="yt-login-btn" onclick="selectGoogleLogin()">
                    <i class="fab fa-google"></i> ログイン
                </button>
            </div>`}
            <div id="yt-list-${postId}">
                <div style="text-align:center;padding:24px;color:#909090;font-size:.85rem;">
                    <i class="fa-solid fa-spinner fa-spin"></i>
                </div>
            </div>
        </div>
        <div style="height:48px;"></div>`;

    // ★ 標準のUI初期化を呼び出す (メニュー・削除ボタン・数式など)
    try {
        if (typeof window.updateDetailMenu === "function") window.updateDetailMenu(post);
        if (typeof window.initAuthorCard === "function") window.initAuthorCard(post);
        if (typeof tryRenderMath === "function") tryRenderMath(dc);
    } catch(e) { console.warn("[Discuss] UI Setup Skip:", e.message); }

    // タグクリック
    dc.querySelectorAll(".fb-post-tag").forEach(el => {
        el.addEventListener("click", () => {
            const tag = el.dataset.hashtag;
            if (!tag) return;
            const { setState: storeSetState } = getState();
            if (typeof setState === "function") setState({ searchQuery: "#" + tag });
            const inp = document.getElementById("search-input");
            if (inp) inp.value = "#" + tag;
            window.closeDetail?.();
            if (window.renderTimeline) window.renderTimeline();
        });
    });

    // コメント読み込み
    const list = document.getElementById(`yt-list-${postId}`);
    try {
        const snap = await getDocs(query(
            collection(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId, "comments"),
            orderBy("timestamp", "asc")
        ));
        if (snap.empty) {
            list.innerHTML = `<div class="yt-empty-msg">まだ回答がありません。最初に回答してみましょう！</div>`;
            return;
        }
        list.innerHTML = snap.docs.map(d => {
            const c = d.data();
            const t = c.timestamp?.toDate?.().getTime() ?? Date.now();
            const n = c.authorName || "匿名";
            const col = _color(n);
            const ini = _init(n);
            return `<div class="yt-comment">
                <div class="yt-comment-av" style="background:${col}">${ini}</div>
                <div class="yt-comment-body">
                    <div class="yt-comment-hdr">
                        <span class="yt-comment-name">${_esc(n)}</span>
                        <span class="yt-comment-time">${_relTime(t)}</span>
                    </div>
                    <div class="yt-comment-text">${_esc(c.text || "")}</div>
                    <div class="yt-comment-acts">
                        <button class="yt-like-btn"><i class="fa-regular fa-thumbs-up"></i></button>
                        <button class="yt-like-btn"><i class="fa-regular fa-thumbs-down"></i></button>
                    </div>
                </div>
            </div>`;
        }).join("");
    } catch(e) {
        list.innerHTML = `<div style="padding:16px;color:#c00;font-size:.8rem;">読み込み失敗: ${_esc(e.message)}</div>`;
    }
}

// ─── 回答投稿 ─────────────────────────────────
window.submitDiscussAnswer = async (postId) => {
    const input = document.getElementById(`yt-ta-${postId}`);
    const text  = input?.value?.trim();
    if (!text) { showToast("回答を入力してください", "error"); return; }
    const { currentUser } = getState();
    if (!currentUser) { showToast("ログインが必要です", "error"); return; }
    const btn = document.getElementById(`yt-submit-${postId}`);
    if (btn) { btn.disabled = true; btn.textContent = "投稿中..."; }
    try {
        await addDoc(
            collection(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId, "comments"),
            { text, authorId: currentUser.uid, authorName: getState().fsDisplayName ?? currentUser.displayName ?? "匿名",
              timestamp: serverTimestamp(), type: "answer" }
        );
        await updateDoc(
            doc(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId),
            { commentCount: increment(1) }
        );
        if (input) { input.value = ""; input.style.height = "auto"; }
        showToast("回答を投稿しました！", "success");
        const ccEl = document.getElementById(`yt-cc-${postId}`);
        const fbCc = document.getElementById(`fb-cc-${postId}`);
        const ncc  = (parseInt(ccEl?.textContent) || 0) + 1;
        if (ccEl) ccEl.textContent = ncc + "件";
        if (fbCc) fbCc.textContent = ncc + "件の回答";
        const list = document.getElementById(`yt-list-${postId}`);
        if (list) {
            list.querySelector(".yt-empty-msg")?.remove();
            const n   = currentUser.displayName || "あなた";
            const col = _color(n);
            const ini = _init(n);
            const item = document.createElement("div");
            item.className = "yt-comment";
            item.innerHTML = `
                <div class="yt-comment-av" style="background:${col}">${ini}</div>
                <div class="yt-comment-body">
                    <div class="yt-comment-hdr">
                        <span class="yt-comment-name">${_esc(n)}</span>
                        <span class="yt-comment-time">たった今</span>
                    </div>
                    <div class="yt-comment-text">${_esc(text)}</div>
                    <div class="yt-comment-acts">
                        <button class="yt-like-btn"><i class="fa-regular fa-thumbs-up"></i></button>
                        <button class="yt-like-btn"><i class="fa-regular fa-thumbs-down"></i></button>
                    </div>
                </div>`;
            list.appendChild(item);
        }
    } catch(e) {
        showToast("投稿に失敗しました: " + e.message, "error");
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = "回答する"; }
    }
};

window._fbLike = async (postId, btn) => {
    const key   = "liked_" + postId;
    const liked = localStorage.getItem(key) === "true";
    const nv    = !liked;
    localStorage.setItem(key, String(nv));
    btn.classList.toggle("liked", nv);
    const icon = btn.querySelector("i");
    if (icon) icon.className = nv ? "fa-solid fa-thumbs-up" : "fa-regular fa-thumbs-up";
    try {
        await updateDoc(
            doc(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId),
            { likes: increment(nv ? 1 : -1) }
        );
        const snap = await getDoc(
            doc(db, "artifacts", APP_ROOM_ID, "public", "data", "problems", postId)
        );
        const nl = snap.data()?.likes || 0;
        const sp = btn.querySelector("span");
        if (sp) sp.textContent = nl > 0 ? `いいね · ${nl}` : "いいね";
    } catch(e) {
        localStorage.setItem(key, String(liked));
        btn.classList.toggle("liked", liked);
    }
};

// ─── detail-view を閉じたとき discuss-mode をリセット ───
;(function setupCloseWatcher() {
    const dv = document.getElementById("detail-view");
    if (!dv) return;
    new MutationObserver(() => {
        if (dv.classList.contains("hidden")) {
            dv.classList.remove("discuss-mode");
        }
    }).observe(dv, { attributes: true, attributeFilter: ["class"] });
})();

// ─── 自動削除（5秒後）───────────────────────
setTimeout(() => {
    if (typeof autoDeleteExpiredDiscuss === "function") {
        autoDeleteExpiredDiscuss();
    }
}, 5000);

// ─── グローバル公開 ───────────────────────────
// window.renderDiscussDetail: URL直接アクセス時に detail.js から呼ばれる
// window.openDiscussPost:     外部から discuss 詳細を開きたい場合用
window.renderDiscussDetail      = renderDiscussDetail;
window.openDiscussPost          = _openDiscussPost;
window.autoDeleteExpiredDiscuss = autoDeleteExpiredDiscuss;
