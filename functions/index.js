const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");

initializeApp();
const db = getFirestore();
const APP_ROOM_ID = "study-orange-default";

// ★ 通知履歴を保存し、5件超えたら古いものを削除
async function saveNotifHistory(roomId, userId, title, body, postId, type) {
    try {
        const colRef = db.collection(`artifacts/${roomId}/public/data/notification_history/${userId}/items`);
        await colRef.add({
            title,
            body,
            postId: postId || null,
            type,
            isRead: false,
            timestamp: FieldValue.serverTimestamp(),
        });
        const snap = await colRef.orderBy('timestamp', 'desc').get();
        if (snap.size > 5) {
            const toDelete = snap.docs.slice(5);
            const batch = db.batch();
            toDelete.forEach(d => batch.delete(d.ref));
            await batch.commit();
        }
    } catch(e) {
        console.error("通知履歴保存失敗:", e);
    }
}

exports.onNewComment = onDocumentCreated(
    "artifacts/{roomId}/public/data/{commentCollection}/{commentId}",
    async (event) => {
        const { roomId, commentCollection } = event.params;
        if (!commentCollection.startsWith("comments_")) return null;
        const postId = commentCollection.replace("comments_", "");
        const commentData = event.data?.data();
        if (!commentData) return null;
        const commenterName = commentData.authorName || "誰か";
        const commentText = (commentData.text || "").substring(0, 50);
        const commentAuthorId = commentData.authorId;
        try {
            const postSnap = await db.doc(`artifacts/${roomId}/public/data/problems/${postId}`).get();
            if (!postSnap.exists) return null;
            const postData = postSnap.data();
            const postAuthorId = postData.authorId;
            const postTitle = (postData.text || "").substring(0, 40);
            if (postAuthorId === commentAuthorId) return null;

            const title = `💬 ${commenterName}さんがコメントしました`;
            const body = `「${postTitle}」に: ${commentText}`;

            await saveNotifHistory(roomId, postAuthorId, title, body, postId, 'comment');

            const userSnap = await db.doc(`artifacts/${roomId}/public/data/users/${postAuthorId}`).get();
            if (!userSnap.exists) return null;
            const fcmToken = userSnap.data()?.fcmToken;
            if (!fcmToken) return null;
            await getMessaging().send({
                token: fcmToken,
                webpush: {
                    fcmOptions: { link: `https://skyseed-7ea9c.web.app/?post=${postId}` },
                    notification: {
                        title, body,
                        icon: "https://skyseed-7ea9c.web.app/icon.png",
                        badge: "https://skyseed-7ea9c.web.app/icon.png",
                    },
                },
            });
        } catch (err) {
            if (err.code === "messaging/registration-token-not-registered") {
                try { await db.doc(`artifacts/${roomId}/public/data/users/${postData?.authorId}`).update({ fcmToken: FieldValue.delete() }); } catch(e) {}
            }
            console.error("通知送信失敗:", err);
        }
        return null;
    }
);

exports.onPostLiked = onDocumentCreated(
    "artifacts/{roomId}/public/data/like_notifications/{notifId}",
    async (event) => {
        const data = event.data?.data();
        if (!data) return null;
        const { postId, likerName, postAuthorId } = data;
        const roomId = event.params.roomId;
        try {
            const title = `❤️ ${likerName}さんがいいねしました`;
            const body = "投稿を確認してみましょう";

            await saveNotifHistory(roomId, postAuthorId, title, body, postId, 'like');

            const userSnap = await db.doc(`artifacts/${roomId}/public/data/users/${postAuthorId}`).get();
            const fcmToken = userSnap.data()?.fcmToken;
            if (!fcmToken) return null;
            await getMessaging().send({
                token: fcmToken,
                webpush: {
                    fcmOptions: { link: `https://skyseed-7ea9c.web.app/?post=${postId}` },
                    notification: { title, body, icon: "https://skyseed-7ea9c.web.app/icon.png" },
                },
            });
            await event.data.ref.delete();
        } catch (err) { console.error("いいね通知失敗:", err); }
        return null;
    }
);

exports.registerFcmToken = onCall(async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "ログインが必要です");
    const { token } = request.data;
    if (!token || typeof token !== "string") throw new HttpsError("invalid-argument", "トークンが無効です");
    await db.doc(`artifacts/${APP_ROOM_ID}/public/data/users/${request.auth.uid}`).set({ fcmToken: token }, { merge: true });
    return { success: true };
});
