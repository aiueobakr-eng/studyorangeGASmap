// ===== StudyOrange Plus - Firebase Messaging Service Worker =====
// このファイルは public/ フォルダのルートに置いてください

importScripts("https://www.gstatic.com/firebasejs/11.6.1/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/11.6.1/firebase-messaging-compat.js");

firebase.initializeApp({
    apiKey: "AIzaSyDZxmTb1uQOutxzhyrkgQc_8rHcrqmGnFU",
    authDomain: "skyseed-7ea9c.firebaseapp.com",
    projectId: "skyseed-7ea9c",
    storageBucket: "skyseed-7ea9c.firebasestorage.app",
    messagingSenderId: "137778308922",
    appId: "1:137778308922:web:2cf39b48dfc0e3eb345203",
});

const messaging = firebase.messaging();

// バックグラウンド通知の受信処理
messaging.onBackgroundMessage((payload) => {
    console.log("バックグラウンド通知受信:", payload);

    const notificationTitle = payload.notification?.title || "StudyOrange Plus";
    const notificationOptions = {
        body: payload.notification?.body || "",
        icon: "/icon.png",
        badge: "/icon.png",
        data: payload.data,
        vibrate: [200, 100, 200],
        actions: [
            {
                action: "open",
                title: "投稿を見る",
            },
        ],
    };

    self.registration.showNotification(notificationTitle, notificationOptions);
});

// 通知クリック時にアプリを開く
self.addEventListener("notificationclick", (event) => {
    event.notification.close();
    const url = event.notification.data?.url || "https://skyseed-7ea9c.web.app/";
    event.waitUntil(
        clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
            // 既に開いているタブがあればそこに遷移
            for (const client of clientList) {
                if (client.url.includes("skyseed-7ea9c.web.app") && "focus" in client) {
                    client.navigate(url);
                    return client.focus();
                }
            }
            // なければ新しいタブで開く
            if (clients.openWindow) return clients.openWindow(url);
        })
    );
});