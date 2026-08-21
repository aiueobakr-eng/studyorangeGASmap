// ================================================================
// StudyOrange Plus — Search  (js/search-patterns.js)  v4
//
// 【原因の特定】
//   window._cachedPosts は main.js から一切セットされていない。
//   投稿データは store.js の getState().allPostsCache に入っている。
//   → store.js / timeline.js を直接 import して使う。
//
// 機能:
//   ① ライブ検索ブロック（入力中は何もしない、Enter/虫眼鏡のみ）
//   ② 数式クエリ → allPostsCache の本文テキストを直接検索
//       完全一致: "1+1=" がそのまま本文に含まれる投稿
//       パターン一致: 数字→n 変換後に一致する投稿
//   ③ テキストクエリ → setState で searchQuery を更新しタイムライン絞り込み
// ================================================================

import { getState, setState } from "./store.js";
import { renderTimeline }     from "./timeline.js";
import { collection, getDocs, query, where } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { db } from "./firebase.js";
import { APP_ROOM_ID } from "./config.js";

// ── ユーティリティ ───────────────────────────────────────────────
const esc = s =>
  String(s ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** 数字をすべて n に置換  例: "3+2=" → "n+n=" */
function normMath(s) {
  return String(s).replace(/\d+(\.\d+)?/g, "n");
}

/** 数式クエリかどうか（数字＋演算子を含む） */
function isMath(s) {
  return /[0-9]/.test(s) && /[+\-×÷*/=<>]/.test(s);
}

/** {{q|...}} または {{Q|...}} の中身を抽出（負荷軽減のため、まずここを検索対象にする） */
function getProblemCommandText(html) {
  if (!html) return "";
  const matches = [...html.matchAll(/\{\{[qQ]\|([\s\S]*?)\}\}/g)];
  return matches.length > 0 ? matches.map(m => m[1]).join(" ") : toPlain(html);
}

/** HTML・テンプレートコマンドを除いたプレーンテキスト */
function toPlain(html) {
  return String(html ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\{\{[^}]*\}\}/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// ── メッセージエリア出力 ─────────────────────────────────────────
function setMsg(icon, title, body) {
  const area = document.getElementById("search-message-area");
  const txt  = document.getElementById("search-message-text");
  const sug  = document.getElementById("search-suggestions");
  if (!area) return;
  area.classList.remove("hidden");
  if (txt) txt.innerHTML = icon + "&nbsp;" + title;
  if (sug) sug.innerHTML = body;
}

// ── マッチカード描画 ─────────────────────────────────────────────
function card(post, label, color) {
  const title   = esc(post.text || "（タイトルなし）");
  const preview = esc(toPlain(post.explanation || "").substring(0, 80));
  const catCss  = {
    elementary: "background:#fef9c3;color:#92400e",
    junior:     "background:#dcfce7;color:#166534",
    high:       "background:#dbeafe;color:#1d4ed8"
  };
  const catLbl = { elementary:"小学生", junior:"中学生", high:"高校生" };
  const badge  = catCss[post.category]
    ? `<span style="font-size:.6rem;font-weight:700;padding:1px 7px;border-radius:20px;${catCss[post.category]};">${catLbl[post.category]}</span>`
    : "";

  return `
    <div onclick="if(window.openDetail)window.openDetail('${post.id}');else location.href='/post/${encodeURIComponent(post.id)}'"
      style="margin-top:8px;padding:12px 14px;background:#f9fafb;border-radius:10px;
             border:1px solid #e5e7eb;cursor:pointer;"
      onmouseover="this.style.boxShadow='0 2px 8px rgba(0,0,0,.09)'"
      onmouseout="this.style.boxShadow='none'">
      <div style="display:flex;align-items:center;gap:6px;margin-bottom:5px;flex-wrap:wrap;">
        <span style="font-size:.62rem;font-weight:700;background:${color};color:#fff;
                     padding:1px 8px;border-radius:20px;">${label}</span>
        ${badge}
        <span style="font-size:.82rem;font-weight:700;color:#111;">${title}</span>
      </div>
      ${preview
        ? `<div style="font-size:.74rem;color:#888;line-height:1.5;">${preview}…</div>`
        : ""}
    </div>`;
}

// ── allPostsCache を直接検索 ─────────────────────────────────────
// 全件検索用のキャッシュ
let _globalSearchCache = null;
let _isFetchingGlobal = false;

/** 全投稿を1回だけ取得（数式検索用） */
async function fetchAllPostsForSearch() {
  if (_globalSearchCache) return _globalSearchCache;
  if (_isFetchingGlobal) {
    while (_isFetchingGlobal) await new Promise(r => setTimeout(r, 100));
    return _globalSearchCache;
  }

  _isFetchingGlobal = true;
  try {
    // 非公開以外の全件を取得
    const q = query(
      collection(db, "artifacts", APP_ROOM_ID, "public", "data", "problems"),
      where("isPrivate", "==", false)
    );
    const snap = await getDocs(q);
    _globalSearchCache = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    return _globalSearchCache;
  } catch (e) {
    console.warn("[search] Fetch all failed:", e);
    return getState().allPostsCache || [];
  } finally {
    _isFetchingGlobal = false;
  }
}

function searchPosts(rawQuery, posts) {
  const exact      = rawQuery.trim();
  const normalized = normMath(exact);
  const leftSide   = normalized.includes("=")
    ? normalized.split("=")[0].trim() : null;

  const exactHits   = [];
  const similarHits = [];
  const seen        = new Set();

  for (const post of posts) {
    if (seen.has(post.id)) continue;

    // ★ 修正: 問題コマンド {{q|...}} の中身を優先的に抽出して検索対象にする
    const qText = getProblemCommandText(post.explanation || "");
    const fullText = (post.text || "") + " " + qText;

    // ① 完全一致: "1+1=" がそのまま含まれる
    if (fullText.includes(exact)) {
      seen.add(post.id);
      exactHits.push(post);
      continue;
    }

    // ② パターン一致: 数字を n に変換して比較 "n+n=" など
    const normText = normMath(fullText);
    if (normalized && normText.includes(normalized)) {
      seen.add(post.id);
      similarHits.push(post);
      continue;
    }

    // ③ 左辺のみ一致: "n+n" で "n+n=n" の投稿もヒット
    if (leftSide && normMath(fullText).includes(leftSide)) {
      seen.add(post.id);
      similarHits.push(post);
    }
  }

  return { exact: exactHits, similar: similarHits, total: posts.length };
}

// ── 数式検索結果を画面に表示 ────────────────────────────────────
async function showMathResult(rawQuery) {
  // リアルタイムで全件取得を開始
  const allPosts = await fetchAllPostsForSearch();
  
  const { exact, similar, total } = searchPosts(rawQuery, allPosts);

  if (total === 0) {
    // まだ投稿が読み込まれていない（タイムライン未表示など）
    setMsg(
      '<i class="fa-solid fa-circle-exclamation" style="color:#f97316;"></i>',
      "投稿を読み込み中です…",
      `<div style="font-size:.78rem;color:#aaa;">
         タイムラインが表示されてからもう一度Enterを押してください。
       </div>`
    );
    return;
  }

  if (exact.length > 0) {
    setMsg(
      '<i class="fa-solid fa-circle-check" style="color:#22c55e;"></i>',
      `同一問題が <b>${exact.length}</b> 件見つかりました！`,
      exact.map(p => card(p, "完全一致", "#22c55e")).join("")
    );
  } else if (similar.length > 0) {
    setMsg(
      '<i class="fa-solid fa-circle-exclamation" style="color:#f97316;"></i>',
      "同一問題はありませんでした。似ている問題を表示します。",
      `<div style="font-size:.78rem;font-weight:700;color:#555;margin-bottom:4px;">
         似ている問題（${similar.length}件）
       </div>`
      + similar.map(p => card(p, "パターン一致", "#f97316")).join("")
    );
  } else {
    setMsg(
      '<i class="fa-solid fa-circle-exclamation" style="color:#f97316;"></i>',
      `一致する問題はありませんでした。（全${total}件を検索済み）`,
      `<div style="font-size:.78rem;color:#aaa;">
         パターン <b style="color:#f97316;">${esc(normMath(rawQuery))}</b>
         に一致する問題が見つかりませんでした。
       </div>`
    );
  }
}

// ── 公開API（index.html の executeSearch から呼ばれる） ──────────
window._performRealtimeSearch = async function(rawQuery) {
  const q = rawQuery.trim();
  if (!q) {
    window.resetSearch?.();
    return;
  }

  if (isMath(q)) {
    // 数式クエリ: タイムラインは検索クエリなしで表示のまま
    // 検索ボックスの文字でタイムラインを誤フィルタしないよう
    // searchQuery は更新しない
    setMsg(
      '<i class="fa-solid fa-magnifying-glass" style="color:#f97316;"></i>',
      "検索中…", ""
    );
    await showMathResult(q);

  } else {
    // テキストクエリ: store の searchQuery を更新してタイムラインを絞り込む
    setState({ searchQuery: q.toLowerCase().trim() });
    setMsg(
      '<i class="fa-solid fa-magnifying-glass" style="color:#f97316;"></i>',
      `「${esc(q)}」の検索結果`, ""
    );
    renderTimeline();
  }
};

// ── ライブ検索の完全ブロック ─────────────────────────────────────
// main.js が登録する input イベントリスナーを
// キャプチャフェーズの stopImmediatePropagation で封じる。
// ※ capture フェーズはバブルフェーズより先に発火するため、
//    たとえ main.js がリスナーを先に登録していても封じられる。
document.addEventListener("DOMContentLoaded", () => {
  const inp = document.getElementById("search-input");
  if (!inp) return;

  // capture: true → バブルフェーズのリスナーより先に発火
  inp.addEventListener("input", e => {
    e.stopImmediatePropagation();
    // 何もしない → ライブ検索は起きない
  }, true /* capture */);

  inp.addEventListener("compositionend", e => {
    e.stopImmediatePropagation();
  }, true);
});
