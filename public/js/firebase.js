// ============================================================
// firebase.js — Firebase初期化・全サービスをここからexport
// ============================================================
import { initializeApp }                           from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { initializeAppCheck, ReCaptchaV3Provider } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app-check.js";
import { getAuth }                                 from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { getFirestore }                            from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { getStorage }                              from "https://www.gstatic.com/firebasejs/11.6.1/firebase-storage.js";
import { getFunctions }                            from "https://www.gstatic.com/firebasejs/11.6.1/firebase-functions.js";
import { FIREBASE_CONFIG, RECAPTCHA_SITE_KEY }     from "./config.js";

// ── アプリ初期化 ──
// authDomain を .web.app に統一することでiOSのITP対策
// （Google Cloud Console の承認済みリダイレクトURIに
//   https://skyseed-7ea9c.web.app/__/auth/handler を登録済みであること）
const _config = {
  ...FIREBASE_CONFIG,
  authDomain: "skyseed-7ea9c.web.app",
};

const app = initializeApp(_config);

// ── AppCheck ──
try {
  initializeAppCheck(app, {
    provider: new ReCaptchaV3Provider(RECAPTCHA_SITE_KEY),
    isTokenAutoRefreshEnabled: true,
  });
} catch (e) {
  console.warn("[Firebase] AppCheck初期化スキップ:", e.message);
}

// ── 各サービス ──
export const auth      = getAuth(app);
export const db        = getFirestore(app);
export const storage   = getStorage(app);
export const functions = getFunctions(app, "us-central1");

// ── appをexport（notification.jsなどが動的importで参照）──
export { app };

// ※ FCM（messaging）はtop-level awaitを避けるため
//    notification.jsで動的importして初期化します