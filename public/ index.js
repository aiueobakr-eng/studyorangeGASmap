// ===== StudyOrange Plus - Cloud Functions =====
const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");

initializeApp();
const db = getFirestore();
const APP_ROOM_ID = "study-orange-default";

// ─────────────────────────────────────────────
// ① 新しいコメントが投稿されたらプッシュ通知を送る
// ─────────────────────────────────────────────
exports.onNewComment = onDocumentCreated(
    "artifacts/{roomId}/public/data/{commentCollection}/{commentId}",
    async (event) => {
        const { roomId, commentCollection, commentId } = event.params;

        // comments_ で始まるコレクションのみ処理
        if (!commentCollection.startsWith("comments_")) return null;

        const postId = commentCollection.replace("comments_", "");
        const commentData = event.data?.data();
        if (!commentData) return null;

        const commenterName = commentData.authorName || "誰か";
        const commentText = (commentData.text || "").substring(0, 50);
        const commentAuthorId = commentData.authorId;

        try {
            // 投稿データを取得して投稿者を特定
            const postSnap = await db
                .doc(`artifacts/${roomId}/public/data/problems/${postId}`)
                .get();
            if (!postSnap.exists) return null;

            const postData = postSnap.data();
            const postAuthorId = postData.authorId;
            const postTitle = (postData.text || "").substring(0, 40);

            // 自分のコメントには通知しない
            if (postAuthorId === commentAuthorId) return null;

            // 投稿者のFCMトークンを取得
            const userSnap = await db
                .doc(`artifacts/${roomId}/public/data/users/${postAuthorId}`)
                .get();
            if (!userSnap.exists) return null;

            const fcmToken = userSnap.data()?.fcmToken;
            if (!fcmToken) return null;

            // プッシュ通知を送信
            const message = {
                token: fcmToken,
                notification: {
                    title: `${commenterName}さんがコメントしました`,
                    body: commentText || "コメントを確認してください",
                },
                data: {
                    postId: postId,
                    url: `https://skyseed-7ea9c.web.app/?post=${postId}`,
                },
                webpush: {
                    fcmOptions: {
                        link: `https://skyseed-7ea9c.web.app/?post=${postId}`,
                    },
                    notification: {
                        title: `💬 ${commenterName}さんがコメントしました`,
                        body: `「${postTitle}」に: ${commentText}`,
                        icon: "https://skyseed-7ea9c.web.app/icon.png",
                        badge: "https://skyseed-7ea9c.web.app/icon.png",
                        vibrate: [200, 100, 200],
                    },
                },
            };

            await getMessaging().send(message);
            console.log(`通知送信成功: ${postAuthorId} ← ${commenterName}`);
        } catch (err) {
            // トークンが無効な場合はFirestoreから削除
            if (
                err.code === "messaging/registration-token-not-registered" ||
                err.code === "messaging/invalid-registration-token"
            ) {
                console.log("無効なトークンを削除:", err.message);
                try {
                    await db
                        .doc(`artifacts/${roomId}/public/data/users/${postData?.authorId}`)
                        .update({ fcmToken: FieldValue.delete() });
                } catch (e) {}
            } else {
                console.error("通知送信失敗:", err);
            }
        }
        return null;
    }
);

// ─────────────────────────────────────────────
// ② いいねされたらプッシュ通知を送る
// ─────────────────────────────────────────────
exports.onPostLiked = onDocumentCreated(
    "artifacts/{roomId}/public/data/like_notifications/{notifId}",
    async (event) => {
        const data = event.data?.data();
        if (!data) return null;

        const { postId, likerName, postAuthorId } = data;

        try {
            const userSnap = await db
                .doc(`artifacts/${event.params.roomId}/public/data/users/${postAuthorId}`)
                .get();
            const fcmToken = userSnap.data()?.fcmToken;
            if (!fcmToken) return null;

            await getMessaging().send({
                token: fcmToken,
                webpush: {
                    fcmOptions: {
                        link: `https://skyseed-7ea9c.web.app/?post=${postId}`,
                    },
                    notification: {
                        title: `❤️ ${likerName}さんがいいねしました`,
                        body: "投稿を確認してみましょう",
                        icon: "https://skyseed-7ea9c.web.app/icon.png",
                    },
                },
            });

            // 通知ドキュメントは用済みなので削除
            await event.data.ref.delete();
        } catch (err) {
            console.error("いいね通知失敗:", err);
        }
        return null;
    }
);

// ─────────────────────────────────────────────
// ③ FCMトークン登録（クライアントから呼び出す）
// ─────────────────────────────────────────────
exports.registerFcmToken = onCall(async (request) => {
    if (!request.auth) {
        throw new HttpsError("unauthenticated", "ログインが必要です");
    }

    const { token } = request.data;
    if (!token || typeof token !== "string") {
        throw new HttpsError("invalid-argument", "トークンが無効です");
    }

    await db
        .doc(`artifacts/${APP_ROOM_ID}/public/data/users/${request.auth.uid}`)
        .set({ fcmToken: token }, { merge: true });

    return { success: true };
});