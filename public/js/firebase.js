// ============================================================
// firebase.js — Firebase初期化・全サービスをここからexport
// ============================================================
import { initializeApp }                           from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { initializeAppCheck, ReCaptchaV3Provider } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app-check.js";
import { getAuth }                                 from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { getFirestore }                            from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { getStorage }                              from "https://www.gstatic.com/firebasejs/11.6.1/firebase-storage.js";
import { getMessaging }                            from "https://www.gstatic.com/firebasejs/11.6.1/firebase-messaging.js";
import { getFunctions }                            from "https://www.gstatic.com/firebasejs/11.6.1/firebase-functions.js";
import { FIREBASE_CONFIG, RECAPTCHA_SITE_KEY }     from "./config.js";

// ── アプリ初期化（シングルトン）──
const app = initializeApp(FIREBASE_CONFIG);

// ── AppCheck（reCAPTCHA v3）──
initializeAppCheck(app, {
  provider: new ReCaptchaV3Provider(RECAPTCHA_SITE_KEY),
  isTokenAutoRefreshEnabled: true,
});

// ── 各サービス ──
export const auth      = getAuth(app);
export const db        = getFirestore(app);
export const storage   = getStorage(app);
export const functions = getFunctions(app, "us-central1");

/** FCMはブラウザ非対応環境でも落ちないよう try/catch */
let _messaging = null;
try {
  _messaging = getMessaging(app);
} catch (e) {
  console.warn("[Firebase] FCM初期化スキップ:", e.message);
}
export const messaging = _messaging;