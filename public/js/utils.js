// ============================================================
// utils.js — 汎用ユーティリティ
// ============================================================

export function escHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function formatDate(ts) {
  if (!ts) return "";
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  const now = new Date();
  const diff = now - d;
  if (diff < 60_000)           return "たった今";
  if (diff < 3_600_000)        return `${Math.floor(diff / 60_000)}分前`;
  if (diff < 86_400_000)       return `${Math.floor(diff / 3_600_000)}時間前`;
  if (diff < 7 * 86_400_000)   return `${Math.floor(diff / 86_400_000)}日前`;
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

export function renderHashtagBadges(tags) {
  if (!tags?.length) return "";
  return tags.map(t =>
    `<span class="hashtag bg-orange-50 text-orange-500 px-2 py-0.5 rounded-full text-xs" data-hashtag="${escHtml(t)}">#${escHtml(t)}</span>`
  ).join("");
}

// ★ 元のロジック（文字数ベース）を維持
export function splitIntoPages(html, maxLen = 3000) {
  if (!html || html.length <= maxLen) return [html || ""];
  const pages = [];
  let i = 0;
  while (i < html.length) {
    pages.push(html.slice(i, i + maxLen));
    i += maxLen;
  }
  return pages;
}

// ★ SEO更新（元のシンプルな実装 + メタタグ対応を追加）
export function updatePageSEO(post) {
  if (post) {
    document.title = `${post.text} — StudyOrange Plus`;
    // メタタグ更新（idがある場合のみ）
    const metaDesc = document.getElementById("meta-description");
    if (metaDesc && post.explanation) {
      const desc = post.explanation.replace(/<[^>]*>/g, "").substring(0, 120);
      metaDesc.setAttribute("content", desc);
    }
    const ogTitle = document.getElementById("og-title");
    if (ogTitle) ogTitle.setAttribute("content", `${post.text} — StudyOrange Plus`);
    const ogUrl = document.getElementById("og-url");
    if (ogUrl) ogUrl.setAttribute("content", `https://skyseed-7ea9c.web.app/post/${encodeURIComponent(post.id)}`);
    const canon = document.getElementById("canonical-link") || document.querySelector('link[rel="canonical"]');
    if (canon) canon.href = `https://skyseed-7ea9c.web.app/post/${encodeURIComponent(post.id)}`;
  } else {
    document.title = "StudyOrange Plus - 探究と議論の学習ラボ";
    const metaDesc = document.getElementById("meta-description");
    if (metaDesc) metaDesc.setAttribute("content", "小中高生のための学習コミュニティ。解説・問題・質問を共有しよう。");
    const ogTitle = document.getElementById("og-title");
    if (ogTitle) ogTitle.setAttribute("content", "StudyOrange Plus - 探究と議論の学習ラボ");
    const canon = document.getElementById("canonical-link") || document.querySelector('link[rel="canonical"]');
    if (canon) canon.href = "https://skyseed-7ea9c.web.app/";
  }
}

// ★ 元から存在した関数（削除していたため復元）
export function calculateRemainingDays(penaltyUntil) {
  const target = penaltyUntil?.toDate ? penaltyUntil.toDate() : new Date(penaltyUntil);
  const diff = target - new Date();
  return Math.max(1, Math.ceil(diff / 86_400_000));
}

export async function compressImage(file, maxWidth = 1200) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const scale = Math.min(1, maxWidth / img.width);
        canvas.width  = img.width  * scale;
        canvas.height = img.height * scale;
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.8).split(",")[1]);
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
