// ============================================================
// utils.js — 共通ユーティリティ
// ============================================================

const SITE      = "https://skyseed-7ea9c.web.app";
const SITE_NAME = "StudyOrange（スタディオレンジ）";

// ── HTML エスケープ ──────────────────────────────────────────
export function escHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// ── 日付フォーマット ──────────────────────────────────────────
export function formatDate(ts) {
  if (!ts) return "";
  try {
    const d = ts.toDate ? ts.toDate() : new Date(ts.seconds ? ts.seconds * 1000 : ts);
    if (isNaN(d.getTime())) return "";
    const now  = Date.now();
    const diff = now - d.getTime();
    if (diff < 60_000)            return "たった今";
    if (diff < 3_600_000)         return `${Math.floor(diff / 60_000)}分前`;
    if (diff < 86_400_000)        return `${Math.floor(diff / 3_600_000)}時間前`;
    if (diff < 86_400_000 * 7)    return `${Math.floor(diff / 86_400_000)}日前`;
    return d.toLocaleDateString("ja-JP", { year: "numeric", month: "short", day: "numeric" });
  } catch { return ""; }
}

// ── ハッシュタグバッジ ────────────────────────────────────────
export function renderHashtagBadges(tags) {
  if (!tags?.length) return "";
  return tags.map(t =>
    `<span style="display:inline-block;background:#fff7ed;color:#f97316;
      border:1px solid #fed7aa;border-radius:20px;padding:3px 10px;
      font-size:.72rem;font-weight:700;margin:2px;cursor:pointer;"
      onclick="window._onHashtagClick&&window._onHashtagClick('${escHtml(t)}')">#${escHtml(t)}</span>`
  ).join("");
}

// ── ページ分割（{{page}} コマンド）─────────────────────────────
export function splitIntoPages(html) {
  if (!html) return [""];
  // {{page}} {{page1}} {{page2}} ... いずれでもページ区切りとして扱う
  const parts = html.split(/\{\{page\d*\}\}/i);
  return parts.length > 1 ? parts : [html];
}

// ── SEO メタタグ更新 ──────────────────────────────────────────
export function updatePageSEO(post) {
  if (!post) {
    // 投稿を閉じた時 → デフォルトに戻す
    document.title = SITE_NAME;
    _setMeta("description",    "小中高生のための学習コミュニティ。解説・問題・質問を共有しよう。");
    _setMeta("og:title",       SITE_NAME);
    _setMeta("og:description", "小中高生のための学習コミュニティ。解説・問題・質問を共有しよう。");
    _setMeta("og:url",         SITE + "/");
    _setMeta("og:type",        "website");
    _setCanonical(SITE + "/");
    return;
  }

  // postId が undefined/null の場合は何もしない（sitemap の undefined 問題と同じ原因を防ぐ）
  if (!post.id) return;

  const titleRaw = (post.text || "").trim().substring(0, 60);
  const bodyRaw  = ((post.explanation || post.body || "")
    .replace(/<[^>]*>/g, "")           // HTMLタグ除去
    .replace(/\{\{[^}]*\}\}/g, "")    // コマンド除去
    .replace(/\s+/g, " ")
    .trim()
    .substring(0, 120));
  const desc = bodyRaw || titleRaw;
  const url  = `${SITE}/?post=${post.id}`;

  const gradeLabel = { elementary:"小学生", junior:"中学生", high:"高校生" }[post.category] ?? "";
  const fullTitle  = gradeLabel
    ? `【${gradeLabel}】${titleRaw} - ${SITE_NAME}`
    : `${titleRaw} - ${SITE_NAME}`;

  document.title = fullTitle;
  _setMeta("description",    desc);
  _setMeta("og:title",       fullTitle);
  _setMeta("og:description", desc);
  _setMeta("og:url",         url);
  _setMeta("og:type",        "article");

  // 投稿者・公開日
  if (post.authorName) _setMeta("article:author", post.authorName);
  if (post.timestamp?.toDate) {
    try { _setMeta("article:published_time", post.timestamp.toDate().toISOString()); } catch {}
  }

  _setCanonical(url);
}

// ── メタタグ設定ヘルパー ──────────────────────────────────────
function _setMeta(nameOrProp, content) {
  if (!content) return;
  const isProp = nameOrProp.includes(":");
  let el = document.querySelector(
    isProp
      ? `meta[property="${nameOrProp}"]`
      : `meta[name="${nameOrProp}"]`
  );
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(isProp ? "property" : "name", nameOrProp);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

// ── canonical タグ設定 ────────────────────────────────────────
function _setCanonical(href) {
  let el = document.querySelector('link[rel="canonical"]');
  if (!el) {
    el = document.createElement("link");
    el.rel = "canonical";
    document.head.appendChild(el);
  }
  el.href = href;
}