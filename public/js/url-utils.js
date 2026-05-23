// ============================================================
// url-utils.js — 投稿URLの生成・解析（クライアント側）
// ============================================================

export const GRADE_SLUG = {
    high:       "high",
    junior:     "junior",
    elementary: "elementary",
};

export const SUBJECT_SLUG = {
    "数学":      "math",    "数学Ⅰ":    "math",   "数学Ⅱ・B": "math",
    "算数":      "arithmetic",
    "英語":      "english",
    "国語":      "japanese", "古文":     "classical",
    "理科":      "science",  "物理":     "physics",
    "化学":      "chemistry","生物":     "biology",
    "社会":      "social",   "地理":     "geography",
    "歴史":      "history",  "情報":     "informatics",
};

export const SUBJECT_LABEL = Object.fromEntries(
    Object.entries(SUBJECT_SLUG).map(([ja, en]) => [en, ja])
);

export const GRADE_LABEL = {
    high: "高校生", junior: "中学生", elementary: "小学生", other: "その他"
};

// 投稿オブジェクト → URL生成
export function buildPostUrl(post) {
    const grade   = GRADE_SLUG[post.category]         || "other";
    const subject = SUBJECT_SLUG[post.subjects?.[0]]  || "general";
    const titleSlug = (post.text || "無題")
        .slice(0, 40)
        .replace(/[\s　]+/g, "-")
        .replace(/[/\\?#&=+%[\]{}|^`<>'"]/g, "")
        .replace(/-+/g, "-")
        .replace(/^-|-$/g, "");
    return `/${grade}/${subject}/${titleSlug}-${post.id}`;
}

// URL → postId 抽出（Firebase IDは20文字英数字）
export function extractPostIdFromUrl(pathname) {
    const match = pathname.match(/([A-Za-z0-9]{15,24})$/);
    return match ? match[1] : null;
}

// URL → パンくずデータ
export function buildBreadcrumbs(pathname, postTitle) {
    const parts = pathname.split("/").filter(Boolean);
    const crumbs = [{ label: "ホーム", href: "/" }];
    if (parts[0] && GRADE_LABEL[parts[0]]) {
        crumbs.push({ label: GRADE_LABEL[parts[0]], href: `/${parts[0]}/` });
    }
    if (parts[1] && SUBJECT_LABEL[parts[1]]) {
        crumbs.push({ label: SUBJECT_LABEL[parts[1]], href: `/${parts[0]}/${parts[1]}/` });
    }
    if (parts[2] && postTitle) {
        crumbs.push({ label: postTitle, href: null });
    }
    return crumbs;
}
