// ============================================================
// config.js — Firebase設定・定数定義
// ============================================================
export const FIREBASE_CONFIG = {
  apiKey:            "AIzaSyDZxmTb1uQOutxzhyrkgQc_8rHcrqmGnFU",
  authDomain:        "skyseed-7ea9c.firebaseapp.com",
  projectId:         "skyseed-7ea9c",
  storageBucket:     "skyseed-7ea9c.firebasestorage.app",
  messagingSenderId: "137778308922",
  appId:             "1:137778308922:web:2cf39b48dfc0e3eb345203",
  measurementId:     "G-MPHNSYR821",
};

export const APP_ROOM_ID = "study-orange-default";

/** AIテキスト審査・OCR用GAS */
export const GAS_URL =
  "https://script.google.com/macros/s/AKfycbyWp5vxxVeduV2ftXbh4_VXNpwh-RtKG3ibn2ctNl9Wej7OhG333CA5ee80tufecvNi/exec";

/** ★★★ 追加: 画像アップロード・削除用GAS（uploadImage / deleteImage / deleteFile / deletePdf） ★★★ */
export const IMAGE_GAS_URL =
  "https://script.google.com/macros/s/AKfycbwhzOS8-ig8wRCgJVvCyh8iO8zV0WpUQ5ckYSlFrQWWJqAuXaQqjNosvFwWqRLinDdqFQ/exec";

/** PDFアップロード専用GAS（uploadPdf） */
export const UPLOAD_GAS_URL =
  "https://script.google.com/macros/s/AKfycbzZS7TAVQWOuM_YisyasfBF9zAstLq-0q5d-tQ4AvPv2sFsCXwxMuYsXfFfj7QPhUbttA/exec";

export const AI_CHAT_GAS_URL =
  "https://script.google.com/macros/s/AKfycbyXSPFqWFeB2RN-4dVI2hdF8w9hfn504XHwq8YV3QlaLEkIi_kiZrUZ28SHPmKHfgJg2w/exec";

export const FURIGANA_GAS_URL =
  "https://script.google.com/macros/s/AKfycbyS7Ii1RLQRMqu2xHHnxC6uZzyNcEUhKVgf2K7TU0lLbqTStvbrOKcqi3UWM_T6UC9p/exec";

export const VAPID_KEY =
  "BKjFcv0AtB9yR35HnoPAsScX_2upKKcGyCO8DSd6ssBJHqrzRZMBzmB_KCtets21TWF0DrIztKoiQSXb05SIEqk";

export const RECAPTCHA_SITE_KEY = "6LfPmpMsAAAAAKM0_9440ZZ_oU7YxHkTr7DPQCis";

export const BASE_URL = "https://skyseed-7ea9c.web.app";

/** タイムライン1回の取得上限 */
export const TIMELINE_LIMIT = 50;

/** 1日の投稿上限 */
export const DAILY_POST_LIMIT = 7;

/** 1日のコメント上限 */
export const DAILY_COMMENT_LIMIT = 20;

/** 通報理由マスター */
export const REPORT_REASONS = [
  { value: "spam",           label: "スパム・宣伝・広告" },
  { value: "inappropriate",  label: "不適切・有害なコンテンツ" },
  { value: "harassment",     label: "ハラスメント・嫌がらせ" },
  { value: "copyright",      label: "著作権侵害・盗作", postOnly: true },
  { value: "misinformation", label: "誤情報・デマ" },
  { value: "other",          label: "その他" },
];

/** 偏差値デフォルトマッピング */
export const DEVIATION_MAP = {
  basic:   30,
  normal:  50,
  advanced:55,
  hard:    65,
  none:     0,
  custom:  50,
};