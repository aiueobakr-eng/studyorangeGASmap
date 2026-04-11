// ===== StudyOrange Plus - script.js =====
// ※ このファイルは type="module" として読み込んでください

import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAuth, signInWithPopup, GoogleAuthProvider, onAuthStateChanged, updateProfile, signOut } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { getFirestore, collection, addDoc, onSnapshot, query, orderBy, serverTimestamp, doc, updateDoc, limit, increment, Timestamp, setDoc, deleteDoc, getDoc, getDocs, where } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { getStorage, ref, uploadString, getDownloadURL, deleteObject } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-storage.js";
 
const firebaseConfig = { apiKey: "AIzaSyDZxmTb1uQOutxzhyrkgQc_8rHcrqmGnFU", authDomain: "skyseed-7ea9c.firebaseapp.com", projectId: "skyseed-7ea9c", storageBucket: "skyseed-7ea9c.firebasestorage.app", messagingSenderId: "137778308922", appId: "1:137778308922:web:2cf39b48dfc0e3eb345203", measurementId: "G-MPHNSYR821" };
const APP_ROOM_ID = 'study-orange-default';
const GAS_URL = "https://script.google.com/macros/s/AKfycbyWp5vxxVeduV2ftXbh4_VXNpwh-RtKG3ibn2ctNl9Wej7OhG333CA5ee80tufecvNi/exec";
 
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const storage = getStorage(app);
const googleProvider = new GoogleAuthProvider();
 
document.getElementById('footer-app-id').textContent = APP_ROOM_ID;
 
let currentUser = null;
let isAdmin = false;
let isGuestMode = false;

// ★ タブレット用：エラーをトーストで表示する
window.onerror = function(msg, url, line, col, error) {
    window.showToast("Script Error: " + msg + " (L" + line + ")", "error");
};

// ★ キャッシュされたログイン情報でローディング中からUI更新（チラつき防止）
//(function() {
    try {
        const cached = JSON.parse(localStorage.getItem('studyOrange_cachedUser') || 'null');
        if (cached && cached.displayName) {
            const nameEl = document.getElementById('current-user-name');
            if (nameEl) {
                nameEl.textContent = cached.displayName;
                nameEl.className = "text-xs font-bold text-gray-700 bg-gray-100 px-3 py-1.5 rounded-full cursor-pointer hover:bg-gray-200 transition-colors";
            }
        }
    } catch(e) {}
//})();
let allPostsCache = [];
let searchQuery = '';
let searchQNum = '';
let searchPageNum = '';
let searchModalMode = 'number';
let selectedImages = [];
let currentDetailPostId = null;
let allCommentsCache = [];
let isGlobalMode = false;
let currentPostMode = 'normal';
let activeStyleFilter = localStorage.getItem('studyOrange_styleFilter') || 'all';
let currentSortBy = 'timestamp';
let currentSortOrder = 'desc';
let scheduledDowntime = null;
let timelineUnsubscribe = null;
let currentDetailUnsubscribe = null;
let activeFilters = JSON.parse(localStorage.getItem('studyOrange_filters') || '["elementary","junior","high","univ"]');
let activeTypes = JSON.parse(localStorage.getItem('studyOrange_types') || '["normal","workbook","past_exam"]');
let moderationTargetUid = null;
let moderationTargetName = null;
let moderationType = null;
let currentProfileUid = null;
let currentProfileTab = 'my-posts';
let profilePostsSortBy = 'timestamp';
let pendingPostId = null;
let currentPage = 0;
let reportTargetType = null;
let reportTargetId = null;
let reportPostId = null;
let selectedReportReason = null;
let pageBreakCounter = 1;
let postHashtags = [];
 
let postIconFolders = [];
let postIconSettings = { showBubble: true, showName: true };
 
let linkCommandState = { type: 'source' };
 
const reportReasons = [
    { value: 'spam', label: 'スパム・宣伝・広告' },
    { value: 'inappropriate', label: '不適切・有害なコンテンツ' },
    { value: 'harassment', label: 'ハラスメント・嫌がらせ' },
    { value: 'copyright', label: '著作権侵害・盗作', postOnly: true },
    { value: 'misinformation', label: '誤情報・デマ' },
    { value: 'other', label: 'その他' }
];
 
if (window.visualViewport) {
    const adjustViewport = () => {
        const screen = document.getElementById('post-form-screen');
        if (screen && !screen.classList.contains('hidden')) {
            screen.style.height = `${window.visualViewport.height}px`;
            screen.style.top = `${window.visualViewport.offsetTop}px`;
            const toolbar = document.getElementById('editor-toolbar');
            if (toolbar) toolbar.style.transform = 'none';
        }
    };
    window.visualViewport.addEventListener('resize', adjustViewport);
    window.visualViewport.addEventListener('scroll', adjustViewport);
}
 
// ★ HTMLエスケープ（XSS対策）
function escHtml(str) {
    return String(str == null ? '' : str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

window.showToast = (m, t = 'info') => {
    const e = document.createElement('div');
    e.className = `fixed top-14 right-4 z-[90] px-4 py-3 rounded shadow-lg text-xs font-bold ${t === 'error' ? 'bg-red-600' : t === 'success' ? 'bg-green-600' : 'bg-gray-800'} text-white animate-fade-in`;
    e.innerHTML = m;
    document.body.appendChild(e);
    setTimeout(() => e.remove(), 3000);
};
 
window.closeDowntimeAlert = () => {
    const alertEl = document.getElementById('downtime-alert');
    alertEl.classList.add('hidden');
    alertEl.classList.remove('flex');
    alertEl.dataset.dismissed = 'true';
};
 
const formatDate = (ts) => {
    if (!ts) return '';
    const d = ts.toDate ? ts.toDate() : new Date(ts.seconds * 1000);
    return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
};
 
const getFlagEmoji = (r) => r === 'JP' ? '🇯🇵' : (r === 'US' ? '🇺🇸' : '🌐');
const guessRegion = () => 'JP';
 
window.likePost = async (id) => {
    if (isGuestMode) { showLoginRequired('いいねするにはログインが必要です'); return; }
    const k = `liked_${id}`;
    const l = localStorage.getItem(k) === 'true';
    localStorage.setItem(k, !l);
    // ★ allPostsCache をローカルで即時更新（onSnapshot再描画でも数値が維持される）
    const cachedPost = allPostsCache.find(p => p.id === id);
    if (cachedPost) cachedPost.likes = Math.max(0, (cachedPost.likes || 0) + (l ? -1 : 1));
    updateLikeUI(id, !l);
    await updateDoc(doc(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'problems', id), { likes: increment(l ? -1 : 1) });
};
 
const updateLikeUI = (id, l) => {
    const b = document.getElementById(`like-btn-${id}`);
    if (b) {
        b.querySelector('i').className = l ? 'fa-solid fa-heart' : 'fa-regular fa-heart';
        b.classList.toggle('text-pink-500', l);
        // ★ タイムラインカードの数字も即時更新
        const countSpan = document.getElementById(`like-count-${id}`);
        if (countSpan) {
            const cur = parseInt(countSpan.textContent) || 0;
            countSpan.textContent = l ? cur + 1 : Math.max(0, cur - 1);
        }
    }
    if (currentDetailPostId === id) {
        const db2 = document.getElementById('detail-like-btn');
        if (db2) {
            db2.querySelector('i').className = l ? 'fa-solid fa-heart' : 'fa-regular fa-heart';
            db2.className = `flex items-center gap-2 px-4 py-2 rounded-full transition-colors text-sm font-bold ${l ? 'bg-pink-100 text-pink-600' : 'bg-gray-100 text-gray-500'} ${isGuestMode ? 'opacity-50 cursor-not-allowed' : ''}`;
            const dc = document.getElementById('detail-like-count');
            if (dc) dc.innerText = l ? parseInt(dc.innerText) + 1 : Math.max(0, parseInt(dc.innerText) - 1);
        }
    }
};
 
async function handlePrivateAiChat(postId, p) {
    const c = document.getElementById('private-chat-container');
    c.innerHTML += `<div class="flex justify-end"><div class="bg-blue-50 text-blue-800 p-2 rounded-lg text-sm max-w-[80%] mb-2">${p}</div></div>`;
    const id = 'ai-' + Date.now();
    c.innerHTML += `<div class="flex justify-start"><div id="${id}" class="bg-gray-100 text-gray-600 p-2 rounded-lg text-sm max-w-[80%] mb-2">考え中...</div></div>`;
    try {
        const post = allPostsCache.find(x => x.id === postId);
        const res = await fetch(GAS_URL, {
            method: 'POST',
            body: JSON.stringify({
                action: "aiChat",
                context: `タイトル: "${post.text}"、本文: "${(post.explanation || '').replace(/<[^>]*>/g, '').substring(0, 500)}"`,
                question: p
            })
        });
        const d = await res.json();
        if (d.error) throw new Error(d.message);
        document.getElementById(id).innerText = d.result || "応答できませんでした";
    } catch(e) { document.getElementById(id).innerText = "エラー: " + e.message; }
}
 
window.toggleSortMode = () => {
    if (currentSortBy === 'timestamp') { currentSortBy = 'deviation'; document.getElementById('sort-mode-btn').innerHTML = '<i class="fa-solid fa-chart-line"></i> 偏差値'; document.getElementById('sort-order-btn').classList.remove('hidden'); }
    else { currentSortBy = 'timestamp'; document.getElementById('sort-mode-btn').innerHTML = '<i class="fa-solid fa-clock"></i> 新着'; document.getElementById('sort-order-btn').classList.add('hidden'); }
    renderTimeline();
};
window.toggleSortOrder = () => { currentSortOrder = currentSortOrder === 'desc' ? 'asc' : 'desc'; renderTimeline(); };
window.toggleGlobalMode = () => {
    isGlobalMode = !isGlobalMode;
    document.getElementById('global-mode-status').textContent = isGlobalMode ? "ON" : "OFF";
    document.getElementById('global-mode-status').classList.toggle('hidden');
    renderTimeline();
};
window.toggleFilterModal = () => document.getElementById('filter-modal').classList.toggle('hidden');
window.toggleAllTypes = (c) => document.querySelectorAll('input[name="filter-type"]').forEach(e => e.checked = c);
window.saveFilterSettings = () => {
    activeFilters = Array.from(document.querySelectorAll('input[name="filter-cat"]:checked')).map(e => e.value);
    activeTypes = Array.from(document.querySelectorAll('input[name="filter-type"]:checked')).map(e => e.value);
    localStorage.setItem('studyOrange_filters', JSON.stringify(activeFilters));
    localStorage.setItem('studyOrange_types', JSON.stringify(activeTypes));
    toggleFilterModal(); updateFilterUI(); renderTimeline();
};
window.updateFilterUI = () => {
    document.querySelectorAll('input[name="filter-cat"]').forEach(e => { e.checked = activeFilters.includes(e.value); });
    document.querySelectorAll('input[name="filter-type"]').forEach(e => { e.checked = activeTypes.includes(e.value); });
    document.getElementById('filter-active-dot').classList.toggle('hidden', activeFilters.length === 4 && activeTypes.length === 3);
};
window.setStyleFilter = (m) => { activeStyleFilter = m; localStorage.setItem('studyOrange_styleFilter', m); updateStyleFilterUI(); renderTimeline(); };
window.updateStyleFilterUI = () => {
    ['all', 'note', 'discuss'].forEach(m => document.getElementById(`style-filter-${m}`).className = m === activeStyleFilter
        ? "flex-1 py-1.5 rounded-lg text-xs font-bold transition-all bg-white text-orange-600 shadow-sm border border-gray-200"
        : "flex-1 py-1.5 rounded-lg text-xs font-bold transition-all text-gray-500 hover:bg-gray-200");
};
window.resetSearch = () => { document.getElementById('search-input').value = ''; searchQuery = ''; renderTimeline(); };
 
window.switchSearchModalMode = (m) => {
    searchModalMode = m;
    document.getElementById('btn-search-mode-num').className = m === 'number' ? "flex-1 py-1.5 rounded-md text-xs font-bold bg-white text-orange-600 shadow-sm" : "flex-1 py-1.5 rounded-md text-xs font-bold text-gray-500 hover:bg-white/50";
    document.getElementById('btn-search-mode-page').className = m === 'page' ? "flex-1 py-1.5 rounded-md text-xs font-bold bg-white text-orange-600 shadow-sm" : "flex-1 py-1.5 rounded-md text-xs font-bold text-gray-500 hover:bg-white/50";
    renderProbNumList();
};
window.openProbNumModal = () => { document.getElementById('prob-num-modal').classList.remove('hidden'); switchSearchModalMode('number'); };
window.clearDetailSearch = () => { searchQNum = ''; searchPageNum = ''; renderTimeline(); document.getElementById('prob-num-modal').classList.add('hidden'); };
window.renderProbNumList = () => {
    const l = document.getElementById('prob-num-list');
    l.innerHTML = '';
    const vals = new Set();
    allPostsCache.filter(p => activeTypes.includes('workbook') && p.postType === 'workbook').forEach(p => {
        if (searchModalMode === 'number') { if (p.questionNumber) vals.add(String(p.questionNumber)); }
        else { if (p.pageNumber) vals.add(String(p.pageNumber)); }
    });
    Array.from(vals).sort((a, b) => (parseInt(a) || 0) - (parseInt(b) || 0)).forEach(v => {
        const b = document.createElement('button');
        b.className = "py-2 px-1 bg-orange-50 text-orange-800 border border-orange-200 rounded font-bold text-sm hover:bg-orange-100 truncate";
        b.textContent = searchModalMode === 'number' ? `No.${v}` : `p.${v}`;
        b.onclick = () => {
            if (searchModalMode === 'number') { searchQNum = v; searchPageNum = ''; }
            else { searchPageNum = v; searchQNum = ''; }
            document.getElementById('prob-num-modal').classList.add('hidden');
            renderTimeline();
        };
        l.appendChild(b);
    });
};
 
window.openImageModal = (s) => { document.getElementById('modal-img').src = s; document.getElementById('image-modal').classList.remove('hidden'); };
window.closeImageModal = () => { document.getElementById('image-modal').classList.add('hidden'); };
 
document.getElementById('search-input').addEventListener('input', e => { searchQuery = e.target.value.toLowerCase(); renderTimeline(); });
 
window.loginFromDetail = () => {
    try {
        pendingPostId = currentDetailPostId;
        document.getElementById('detail-view').classList.add('hidden');
        document.getElementById('app-screen').classList.add('hidden');
        const loginScreen = document.getElementById('login-method-screen');
        loginScreen.classList.remove('hidden');
        loginScreen.classList.add('flex'); // ★ flexクラスを付与しないと表示されない問題の修正
    } catch (e) {
        showToast("ログイン画面表示エラー: " + e.message, "error");
    }
};
 
window.openReportModal = (type, targetId, postId = null) => {
    if (isGuestMode) { showLoginRequired('通報するにはログインが必要です'); return; }
    reportTargetType = type; reportTargetId = targetId; reportPostId = postId; selectedReportReason = null;
    document.getElementById('report-modal-title').textContent = type === 'post' ? '投稿を通報' : 'コメントを通報';
    const reasonsList = document.getElementById('report-reasons-list');
    const reasonsToShow = type === 'post' ? reportReasons : reportReasons.filter(r => !r.postOnly);
    reasonsList.innerHTML = reasonsToShow.map((reason) => `
        <label class="flex items-center gap-3 p-3 rounded-lg border-2 border-gray-200 cursor-pointer hover:border-orange-300 transition-colors">
            <input type="radio" name="report-reason" value="${reason.value}" onchange="selectReportReason('${reason.value}')" class="w-4 h-4 accent-orange-500">
            <span class="text-sm font-medium text-gray-700">${reason.label}</span>
        </label>
    `).join('');
    document.getElementById('report-other-input').classList.add('hidden');
    document.getElementById('report-other-text').value = '';
    document.getElementById('report-modal').classList.remove('hidden');
};
window.selectReportReason = (reason) => { selectedReportReason = reason; document.getElementById('report-other-input').classList.toggle('hidden', reason !== 'other'); };
window.closeReportModal = () => { document.getElementById('report-modal').classList.add('hidden'); };
window.submitReport = async () => {
    if (isGuestMode) { showToast("ゲストは通報できません", "error"); return; }
    const userStatus = await checkUserStatus(currentUser.uid);
    if (userStatus.isBanned || (userStatus.penaltyUntil && calculateRemainingDays(userStatus.penaltyUntil) > 0)) { showToast("ペナルティ中は通報できません", "error"); return; }
    if (!selectedReportReason) { showToast("理由を選択してください", "error"); return; }
    let reason = reportReasons.find(r => r.value === selectedReportReason)?.label || selectedReportReason;
    if (selectedReportReason === 'other') {
        const otherText = document.getElementById('report-other-text').value.trim();
        if (!otherText) { showToast("詳細を入力してください", "error"); return; }
        reason = `その他: ${otherText}`;
    }
    try {
        const GAS_URL = "https://script.google.com/macros/s/AKfycbz70rN6yKSKXP9K00VfL0yodNheT71lzVR8MPynKJwu0ctVVrTLxWLa4y0XmY-nbSP8SA/exec";
        const postUrl = window.location.origin + window.location.pathname + "?post=" + (reportTargetType === 'post' ? reportTargetId : reportPostId);
        let targetData = {};
        if (reportTargetType === 'post') { const post = allPostsCache.find(p => p.id === reportTargetId); if (post) targetData = { postId: reportTargetId, postText: post.text, authorName: post.authorName }; }
        else { const comment = allCommentsCache.find(c => c.id === reportTargetId); if (comment) targetData = { postId: reportPostId, commentId: reportTargetId, commentText: comment.text, authorName: comment.authorName }; }
        const response = await fetch(GAS_URL, { method: "POST", body: JSON.stringify({ action: reportTargetType === 'post' ? "reportPost" : "reportComment", ...targetData, reason, postUrl }) });
        const data = await response.json();
        if (data.error) throw new Error(data.message);
        closeReportModal();
        const tm = document.createElement('div');
        tm.className = "fixed inset-0 z-[80] bg-black/50 flex items-center justify-center p-4 animate-fade-in";
        tm.innerHTML = `<div class="bg-white rounded-2xl shadow-xl p-8 max-w-md text-center animate-fade-in"><div class="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4"><i class="fa-solid fa-check text-green-600 text-2xl"></i></div><h3 class="font-bold text-xl text-gray-800 mb-3">ご報告いただき、ありがとうございます。</h3><p class="text-sm text-gray-600 leading-relaxed mb-6">StudyOrangeは、すべてのユーザーにとって素晴らしい体験ができる安心の場であるよう全力を尽くしています。</p><button onclick="this.closest('div[class*=fixed]').remove()" class="px-6 py-2.5 bg-orange-500 text-white rounded-lg font-bold hover:bg-orange-600 transition-colors">閉じる</button></div>`;
        document.body.appendChild(tm);
        setTimeout(() => tm.remove(), 5000);
    } catch (error) { showToast("通報の送信に失敗しました", "error"); }
};
 
async function compressImage(file, maxWidth = 1200, quality = 0.8) {
    return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement('canvas');
                let width = img.width, height = img.height;
                if (width > maxWidth) { height = (height * maxWidth) / width; width = maxWidth; }
                canvas.width = width; canvas.height = height;
                canvas.getContext('2d').drawImage(img, 0, 0, width, height);
                canvas.toBlob((blob) => {
                    const r = new FileReader();
                    r.onload = (e) => resolve(e.target.result);
                    r.readAsDataURL(blob);
                }, 'image/jpeg', quality);
            };
            img.src = e.target.result;
        };
        reader.readAsDataURL(file);
    });
}
 
// ★ Storage に画像をアップロードしてURLを返す
async function uploadImageToStorage(base64Data, path) {
    const storageRef = ref(storage, path);
    // base64のデータ部分だけを取り出す
    const base64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
    const mimeMatch = base64Data.match(/^data:([^;]+)/);
    const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
    await uploadString(storageRef, base64, 'base64', { contentType: mime });
    return await getDownloadURL(storageRef);
}

// Storage URLかbase64かを判定（後方互換）
function isStorageUrl(str) {
    return str && (str.startsWith('http://') || str.startsWith('https://'));
}

// Storage の画像を削除（URLから）
async function deleteStorageImage(url) {
    if (!url || !isStorageUrl(url)) return; // base64はスキップ
    try {
        // URLからpathを取得
        const decodedUrl = decodeURIComponent(url);
        const match = decodedUrl.match(/\/o\/(.+?)\?/);
        if (match) {
            const path = match[1];
            await deleteObject(ref(storage, path));
        }
    } catch(e) { console.warn('Storage削除失敗（既に存在しない可能性）:', e); }
}

async function extractTextFromImage(base64Image) {
    try {
        const base64Data = base64Image.split(',')[1];
        const response = await fetch(GAS_URL, { method: 'POST', body: JSON.stringify({ action: "readImage", image: base64Data }) });
        const data = await response.json();
        if (data.error === "RATE_LIMIT") throw new Error(data.message);
        if (data.error) throw new Error("サーバーエラー: " + data.message);
        let text = data.result || "";
        text = text.replace(/\\\(/g, '$').replace(/\\\)/g, '$').replace(/\\\[/g, '$$').replace(/\\\]/g, '$$');
        text = text
            .replace(/\^([0-9])/g, (_, n) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[n])
            .replace(/_([0-9])/g, (_, n) => '₀₁₂₃₄₅₆₇₈₉'[n])
            .replace(/\\times/g, '×').replace(/\\div/g, '÷').replace(/\\pm/g, '±')
            .replace(/\\leq/g, '≤').replace(/\\geq/g, '≥').replace(/\\neq/g, '≠')
            .replace(/\\approx/g, '≈').replace(/\\infty/g, '∞')
            .replace(/\\rightarrow/g, '→').replace(/\\leftarrow/g, '←')
            .replace(/\\Rightarrow/g, '⇒').replace(/\\Leftrightarrow/g, '⇔')
            .replace(/\\alpha/g, 'α').replace(/\\beta/g, 'β').replace(/\\theta/g, 'θ')
            .replace(/\\pi/g, 'π').replace(/\\mu/g, 'μ').replace(/\\sigma/g, 'σ')
            .replace(/\\omega/g, 'ω').replace(/\\Delta/g, 'Δ').replace(/\\Sigma/g, 'Σ');
        return text;
    } catch (e) { throw e; }
}
 
window.handleImageSelect = async (e) => {
    const files = Array.from(e.target.files);
    if (!files.length) return;
    showToast("画像を圧縮・アップロード中...", "info");
    for (const file of files) {
        if (selectedImages.length >= 10) { showToast("画像は最大10枚までです", "error"); break; }
        try {
            const compressed = await compressImage(file);
            if (currentUser && !isGuestMode) {
                // ★ Storageにアップロード
                const path = `posts/${currentUser.uid}/${Date.now()}_${Math.random().toString(36).slice(2)}.jpg`;
                const url = await uploadImageToStorage(compressed, path);
                selectedImages.push({ src: url, size: 3, id: Date.now() + Math.random() });
            } else {
                // 未ログイン時はbase64のまま（実際には投稿できないが編集中のプレビュー用）
                selectedImages.push({ src: compressed, size: 3, id: Date.now() + Math.random() });
            }
        } catch (err) { showToast("アップロードに失敗しました: " + err.message, "error"); }
    }
    renderImagePreviews();
    saveDraft();
    showToast("画像を追加しました", "success");
    e.target.value = '';
};
 
window.renderImagePreviews = () => {
    const container = document.getElementById('image-preview-area');
    container.innerHTML = selectedImages.map((img, i) => `
        <div class="relative shrink-0 w-32 flex flex-col gap-1 bg-white p-2 rounded-lg border border-gray-200">
            <div class="w-28 h-28 rounded-lg bg-gray-100 bg-cover bg-center" style="background-image: url('${img.src}')"></div>
            <div class="flex items-center gap-1 text-[10px]">
                <span class="text-gray-500">サイズ:</span>
                <input type="range" min="1" max="5" value="${img.size}" onchange="updateImageSize(${i}, this.value)" oninput="updateImageSizeDisplay(${i}, this.value)" class="flex-1 h-1 accent-orange-500">
                <span id="size-display-${i}" class="text-orange-600 font-bold w-3">${img.size}</span>
            </div>
            <div class="flex gap-1">
                <button onclick="extractAndInsertText(${i}, event)" class="flex-1 bg-blue-50 text-blue-600 rounded px-2 py-1 text-[9px] font-bold hover:bg-blue-100"><i class="fa-solid fa-font"></i></button>
                <button onclick="insertImageAtCursor(${i})" class="flex-1 bg-green-50 text-green-600 rounded px-2 py-1 text-[9px] font-bold hover:bg-green-100"><i class="fa-solid fa-arrow-down"></i></button>
                <button onclick="removeImage(${i})" class="bg-red-500 text-white rounded px-2 py-1 text-[9px] font-bold hover:bg-red-600"><i class="fa-solid fa-xmark"></i></button>
            </div>
        </div>
    `).join('');
};
 
window.updateImageSizeDisplay = (index, size) => { const d = document.getElementById(`size-display-${index}`); if (d) d.textContent = size; };
window.updateImageSize = (index, size) => { selectedImages[index].size = parseInt(size); saveDraft(); };
window.removeImage = (index) => { selectedImages.splice(index, 1); renderImagePreviews(); saveDraft(); };
 
window.extractAndInsertText = async (index, event) => {
    const img = selectedImages[index];
    const e = event || window.event;
    let btn = null, originalHTML = '<i class="fa-solid fa-font"></i>';
    if (e && e.target) { btn = e.target.closest('button'); if (btn) originalHTML = btn.innerHTML; }
    try {
        if (btn) { btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>'; btn.disabled = true; }
        const text = await extractTextFromImage(img.src);
        const editor = document.getElementById('explanation-text');
        const selection = window.getSelection();
        if (selection && selection.rangeCount > 0) {
            const range = selection.getRangeAt(0);
            if (editor.contains(range.commonAncestorContainer)) { range.insertNode(document.createTextNode("\n" + text + "\n")); }
            else { editor.innerText += "\n" + text + "\n"; }
        } else { editor.innerText += "\n" + text + "\n"; }
        saveDraft();
        showToast("文字を抽出しました", "success");
    } catch (err) { showToast("文字抽出に失敗: " + err.message, "error"); }
    finally { if (btn) { btn.innerHTML = originalHTML; btn.disabled = false; } }
};
 
window.insertImageAtCursor = (index) => {
    const img = selectedImages[index];
    const editor = document.getElementById('explanation-text');
    const imageTag = `{{image:${index + 1}:size:${img.size}}}`;
    const selection = window.getSelection();
    if (selection.rangeCount > 0 && editor.contains(selection.anchorNode)) { const range = selection.getRangeAt(0); range.insertNode(document.createTextNode(imageTag)); }
    else { editor.innerHTML += imageTag; }
    saveDraft();
    showToast("画像を挿入しました", "success");
};
let linkTapState = {};
 
window.handleLinkTap = (id, el) => {
    if (!linkTapState[id]) {
        el.innerHTML = `<span style="background:#f97316;color:white;border-radius:3px;font-size:10px;padding:1px 4px;font-size:inherit!important;margin-right:2px;">先</span>${el.dataset.text}`;
        linkTapState[id] = true;
        setTimeout(() => {
            if (linkTapState[id]) {
                el.innerHTML = `<span style="background:#2563eb;color:white;border-radius:3px;font-size:10px;padding:1px 4px;font-size:inherit!important;margin-right:2px;">元</span>${el.dataset.text}`;
                linkTapState[id] = false;
            }
        }, 3000);
    } else {
        linkTapState[id] = false;
        el.innerHTML = `<span style="background:#2563eb;color:white;border-radius:3px;font-size:10px;padding:1px 4px;font-size:inherit!important;margin-right:2px;">元</span>${el.dataset.text}`;
        scrollToTarget('target-' + id);
    }
};
 
window.insertTransferTags = () => {
    const editor = document.getElementById('explanation-text');
    const currentContent = editor.innerText || editor.textContent || '';
    let maxId = 0;
    const matches = currentContent.match(/\{\{転送[元先](\d+):/g);
    if (matches) { matches.forEach(m => { const num = parseInt(m.match(/\d+/)[0]); if (num > maxId) maxId = num; }); }
    const nextId = maxId + 1;
    const selection = window.getSelection();
    let tag = '';
    if (linkCommandState.type === 'source') {
        tag = `{{転送元${nextId}:ここをタップ}}`;
        linkCommandState.type = 'target';
        document.getElementById('link-btn-text').textContent = `リンク(先${nextId})`;
    } else {
        const targetId = maxId === 0 ? 1 : maxId;
        tag = `{{転送先${targetId}:ここに着く}}`;
        linkCommandState.type = 'source';
        document.getElementById('link-btn-text').textContent = `リンク(元${targetId + 1})`;
    }
    if (selection && selection.rangeCount > 0 && editor.contains(selection.anchorNode)) {
        selection.getRangeAt(0).insertNode(document.createTextNode(tag));
    } else { editor.innerHTML += tag; }
    saveDraft();
    showToast("リンクタグを挿入しました", "success");
};

// ★ scrollToAnchor: CON目次クリック時にAN見出しへスクロール
window.scrollToAnchor = (n) => {
    const target = document.getElementById('an-anchor-' + n);
    const container = document.getElementById('detail-view');
    if (target && container) {
        const targetPos = target.offsetTop - 60;
        container.scrollTo({ top: Math.max(0, targetPos), behavior: 'smooth' });
        const origBg = target.style.background;
        target.style.transition = 'background 0.6s';
        target.style.background = 'linear-gradient(135deg, #FF6F00 0%, #FF8F00 100%)';
        setTimeout(() => { target.style.background = origBg; target.style.transition = ''; }, 1600);
    }
};
 
window.scrollToTarget = (id) => {
    const target = document.getElementById(id);
    const container = document.getElementById('detail-view');
    if (target && container) {
        const targetPos = target.offsetTop - (container.clientHeight / 2) + (target.clientHeight / 2);
        container.scrollTo({ top: Math.max(0, targetPos), behavior: 'smooth' });
        const originalBg = target.style.backgroundColor;
        target.style.transition = 'background-color 0.5s';
        target.style.backgroundColor = '#FEF08A';
        setTimeout(() => { target.style.backgroundColor = originalBg; target.style.transition = ''; }, 1500);
    }
};
 
window.insertCollapsible = () => {
    const editor = document.getElementById('explanation-text');
    const tag = '{{▲タイトル|ここに内容を入力}}';
    const selection = window.getSelection();
    if (selection.rangeCount > 0 && editor.contains(selection.anchorNode)) { selection.getRangeAt(0).insertNode(document.createTextNode(tag)); }
    else { editor.innerHTML += tag; }
    saveDraft();
};
 
window.insertPageBreak = () => {
    const editor = document.getElementById('explanation-text');
    const currentContent = editor.innerText || editor.textContent || '';
    let maxPageNum = 0;
    const pageMatchesList = currentContent.match(/\{\{page(\d+)\}\}/g);
    if (pageMatchesList) {
        pageMatchesList.forEach(m => { const num = parseInt(m.match(/\d+/)[0]); if (num > maxPageNum) maxPageNum = num; });
    }
    const pages = currentContent.split(/\{\{page\d+\}\}/);
    const charCount = (pages[pages.length - 1] || '').replace(/<[^>]*>/g, '').length;
    if (charCount < 300) { showToast(`⚠️ 現在のページは${charCount}文字です。300文字以上必要です。`, "error"); return; }
    const nextNum = maxPageNum + 1;
    const pageTag = `{{page${nextNum}}}`;
    const selection = window.getSelection();
    if (selection.rangeCount > 0 && editor.contains(selection.anchorNode)) { selection.getRangeAt(0).insertNode(document.createTextNode(pageTag)); }
    else { editor.innerHTML += pageTag; }
    saveDraft();
    updatePageCountDisplay();
    showToast("ページ区切りを追加しました", "success");
};
 
window.updatePageCountDisplay = () => {
    const editor = document.getElementById('explanation-text');
    const display = document.getElementById('page-count-display');
    if (!display || !editor) return;
    const raw = editor.innerText || editor.textContent || '';
    const pages = raw.split(/\{\{page\d+\}\}/);
    if (pages.length <= 1) { display.textContent = `${raw.replace(/<[^>]*>/g, '').length}文字`; return; }
    const counts = pages.map((p, i) => `P${i+1}:${p.replace(/<[^>]*>/g, '').length}文字`);
    display.textContent = counts.join(' / ');
};
 
// ★ 蛍光ペン: foreColor と同じ execCommand 方式
const hlColorMap = { pink: '#fce7f3', blue: '#dbeafe', green: '#dcfce7' };
let activeHighlightColor = null;
function updateHLButtonUI() {}
function getHLStyle(c) { return ''; }

window.insertHighlight = (color) => {
    const editor = document.getElementById('explanation-text');
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
        showToast('テキストを選択してから押してください', 'info');
        editor.focus(); return;
    }
    if (!editor.contains(sel.getRangeAt(0).commonAncestorContainer)) { editor.focus(); return; }
    document.execCommand('hiliteColor', false, hlColorMap[color]);
    saveDraft(); editor.focus();
};
 
// selectionchange removed
 
window.handleHashtagInput = (e) => { if (e.key === 'Enter') { e.preventDefault(); addHashtag(); } };
window.addHashtag = () => {
    const input = document.getElementById('hashtag-input');
    let val = input.value.trim().replace(/^#+/, '');
    if (!val) return;
    if (postHashtags.length >= 15) { showToast('ハッシュタグは最大15個です', 'error'); return; }
    if (postHashtags.includes(val)) { showToast('既に追加されています', 'error'); return; }
    postHashtags.push(val); input.value = ''; renderHashtagListForm(); saveDraft();
};
window.removeHashtag = (index) => { postHashtags.splice(index, 1); renderHashtagListForm(); saveDraft(); };
function renderHashtagListForm() {
    const container = document.getElementById('hashtag-list');
    if (!container) return;
    if (postHashtags.length === 0) { container.innerHTML = '<span class="text-xs text-gray-400">タグがありません</span>'; return; }
    container.innerHTML = postHashtags.map((tag, i) => `
        <span class="inline-flex items-center gap-1 bg-orange-100 text-orange-700 text-xs font-bold px-2 py-0.5 rounded-full">
            #${tag} <button type="button" onclick="removeHashtag(${i})" class="text-orange-400 hover:text-red-500 leading-none">×</button>
        </span>
    `).join('');
}
function renderHashtagBadges(tags, clickable = true) {
    if (!tags || tags.length === 0) return '';
    return tags.map(tag => {
        const t = tag.startsWith('#') ? tag : '#' + tag;
        const cleanTag = tag.replace('#', '');
        if (clickable) return `<span class="hashtag" onclick="event.stopPropagation(); searchHashtag('${escHtml(cleanTag)}')">${escHtml(t)}</span>`;
        return `<span class="inline-block bg-orange-50 text-orange-600 text-[11px] font-bold px-2 py-0.5 rounded-full">${t}</span>`;
    }).join(' ');
}
window.searchHashtag = (tag) => {
    const cleanTag = tag.replace('#', '');
    document.getElementById('search-input').value = '#' + cleanTag;
    searchQuery = '#' + cleanTag.toLowerCase();
    closeDetail(); renderTimeline();
};
 
function processUrlPreviews(text) {
    const urlPattern = /https?:\/\/skyseed-7ea9c\.web\.app[^\s]*/g;
    return text.replace(urlPattern, (url) => {
        const postIdMatch = url.match(/\?post=([a-zA-Z0-9]+)/);
        if (postIdMatch) return `{{url_preview:${postIdMatch[1]}}}`;
        return url;
    });
}
function renderUrlPreview(postId) {
    const post = allPostsCache.find(p => p.id === postId);
    if (!post) return '';
    const authorInitial = post.authorName?.[0] || '?';
    const titleText = post.text || '（タイトルなし）';
    const plainText = (post.explanation || '').replace(/<[^>]*>/g, '').replace(/\{\{[^}]+\}\}/g, '').substring(0, 50);
    const postUrl = window.location.origin + window.location.pathname + '?post=' + postId;
    const catLabel = post.category === 'elementary' ? '小学生' : post.category === 'junior' ? '中学生' : post.category === 'high' ? '高校生' : '応用';
    const catClass = post.category === 'elementary' ? 'cat-elem' : post.category === 'junior' ? 'cat-junior' : post.category === 'high' ? 'cat-high' : 'cat-univ';
    const devVal = post.difficultyLevel === 'none' ? 0 : (parseInt(post.deviationValue) || 50);
    const devDisplay = devVal === 0 ? '∅' : `SS${devVal}`;
    const diffColor = devVal === 0 ? '#9CA3AF' : devVal <= 45 ? '#16A34A' : devVal >= 56 ? '#DC2626' : '#2563EB';
    return `<div style="white-space:normal;margin:6px 0"><a class="url-preview-card" href="${postUrl}" target="_blank" rel="noopener noreferrer"><div class="url-preview-inner"><div class="url-preview-header"><div class="url-preview-avatar">${authorInitial}</div><span style="font-size:0.7rem;font-weight:bold;color:#374151;">${post.authorName}</span><span style="font-size:0.62rem;color:#9CA3AF;">${formatDate(post.timestamp)}</span><span class="cat-badge ${catClass}" style="font-size:0.6rem;padding:1px 5px;">${catLabel}</span><span style="font-size:0.62rem;font-weight:bold;border:1px solid ${diffColor};color:${diffColor};padding:1px 4px;border-radius:4px;">${devDisplay}</span></div><div class="url-preview-title">${titleText}</div>${plainText ? `<div class="url-preview-desc">${plainText}...</div>` : ''}</div></a></div>`;
}
 
const processTextWithImages = (text, images, iconFolders = [], iconSettings = { showBubble: true, showName: true }) => {
    if (!text) return { content: "", unusedIndices: [], pages: [] };
    let used = new Set();
    let content = text;

    // ── CON タグのラベルを事前抽出 (AN レンダリングで使用) ──
    const conLabels = {};
    if (text) {
        const conScan = text.match(/\{\{CON\|([^}]*)\}\}/);
        if (conScan) {
            conScan[1].split(',').forEach((lbl, idx) => {
                const t = lbl.trim();
                if (t) conLabels[idx + 1] = t;
            });
        }
    }

    content = content.replace(/\{\{url_preview:([^}]+)\}\}/g, (match, postId) => renderUrlPreview(postId));
    
    // ★ YouTubeの埋め込み
    const ytRegex = /(?:https?:\/\/)?(?:www\.)?(?:youtube\.com\/(?:watch\?.*v=|embed\/|v\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})[^\s<]*/gi;
    content = content.replace(ytRegex, '<div style="max-width: 480px; margin: 16px auto;"><div style="position: relative; padding-bottom: 56.25%; height: 0;"><iframe style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; border-radius: 8px;" src="https://www.youtube.com/embed/$1" frameborder="0" allowfullscreen></iframe></div></div>');

    content = content.replace(/\{\{転送元([a-zA-Z0-9_]+):([^}]+)\}\}/g, (match, id, txt) => `<span onclick="scrollToTarget('target-${id}')" style="color:#2563eb; font-weight:bold; text-decoration:underline; cursor:pointer; font-size:inherit!important;" class="hover:text-orange-500 transition-colors">${txt.trim()}</span>`);
    content = content.replace(/\{\{転送先([a-zA-Z0-9_]+):([^}]+)\}\}/g, (match, id, txt) => `<span id="target-${id}" style="font-weight:bold; font-size:inherit!important;">${txt.trim()}</span>`);
    content = content.replace(/\{\{▲([^|]+)\|([^}]+)\}\}/g, (match, title, body) => `<div class="collapsible-box"><div class="collapsible-header"><span>${title.trim()}</span><i class="fa-solid fa-chevron-down collapsible-icon"></i></div><div class="collapsible-content"><div class="collapsible-content-inner">${body.trim()}</div></div></div>`);

    // ── CON: 目次ボックス ──
    content = content.replace(/\{\{CON\|([^}]*)\}\}/g, (match, items) => {
        const labels = items.split(',').map(s => s.trim()).filter(Boolean);
        const rows = labels.map((label, i) =>
            `<div class="con-item" onclick="scrollToAnchor(${i+1})"><span style="color:#333;font-size:0.72rem;">&#9658;</span><span class="con-item-num">${i+1}</span><span>${label}</span></div>`
        ).join('');
        return `<div class="con-box"><div class="con-box-title"><i class="fa-regular fa-file-lines"></i>&nbsp;Contents</div>${rows}</div>`;
    });

    // ── AN: セクション見出し ──
    content = content.replace(/\{\{AN(\d+)\}\}/g, (match, num) => {
        const n = parseInt(num);
        const label = conLabels[n] || `セクション${n}`;
        return `<div class="an-section-header" id="an-anchor-${n}"><span class="an-section-num">${n}</span><span>${label}</span></div>`;
    });

    // ── CH: チェックボックス ──
    content = content.replace(/\{\{CH\|([\s\S]*?)\}\}/g, (match, body) => {
        return `<div class="ch-box-wrap"><span class="ch-box-label"><span style="font-size:0.9rem;font-weight:bold;color:#27ae60;">&#10003;</span>&nbsp;check</span><div style="font-size:0.85rem;line-height:1.65;color:#333;margin-top:2px;">${body.trim()}</div></div>`;
    });

    // ── PO: ポイントボックス ──
    content = content.replace(/\{\{PO\|([\s\S]*?)\}\}/g, (match, body) => {
        return `<div class="po-box-wrap"><span class="po-box-label"><i class="fa-solid fa-lightbulb"></i>&nbsp;points</span><div style="font-size:0.85rem;line-height:1.65;color:#333;margin-top:2px;">${body.trim()}</div></div>`;
    });

    // ── ST: ステップ表示 ──
    content = content.replace(/\{\{ST\|([^}]*)\}\}/g, (match, items) => {
        const steps = items.split(',').map(s => s.trim()).filter(Boolean);
        const rows = steps.map((step, i) =>
            `<div class="st-item-row"><div class="st-circle"><span class="st-circle-label">STEP</span><span class="st-circle-num">${i+1}</span></div><div class="st-content">${step}</div></div>`
        ).join('');
        return `<div class="st-wrap">${rows}</div>`;
    });
    
    content = content.replace(/\{\{icon(\d+)\.(\d+)\}\}([\s\S]*?)(?=(<br>|<\/div>|<div|\{\{icon|$))/g, (match, folderIdStr, imgIdxStr, speechText) => {
        const fId = parseInt(folderIdStr); const iIdx = parseInt(imgIdxStr);
        const folder = iconFolders.find(f => f.id === fId);
        const imgSrc = folder && folder.images[iIdx] ? folder.images[iIdx] : 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><circle cx="20" cy="20" r="20" fill="%23ccc"/></svg>';
        const charName = folder ? folder.name : `キャラ${fId}`;
        const nameHtml = iconSettings.showName ? `<span class="text-[9px] text-gray-500 mt-1 w-12 text-center overflow-hidden whitespace-nowrap text-ellipsis font-bold">${charName}</span>` : '';
        const cleanSpeech = speechText.replace(/^<br>|<br>$/g, '').trim();
        const bubbleHtml = iconSettings.showBubble
            ? `<div class="bg-gray-100 p-3 rounded-2xl rounded-tl-sm text-sm leading-relaxed relative max-w-[80%] break-words shadow-sm">${cleanSpeech}</div>`
            : `<div class="p-1 text-sm leading-relaxed break-words">${cleanSpeech}</div>`;
        return `<div class="flex gap-3 my-4 items-start"><div class="shrink-0 flex flex-col items-center"><img src="${imgSrc}" class="w-16 h-16 rounded-full object-cover border border-gray-200 shadow-sm" alt="${charName}">${nameHtml}</div>${bubbleHtml}</div>`;
    });
    
    content = content.replace(/\{\{image:(\d+)(?::size:(\d+))?\}\}/g, (match, imgNum, sizeStr) => {
        const index = parseInt(imgNum) - 1; const size = sizeStr ? parseInt(sizeStr) : 3;
        if (images && images[index]) {
            used.add(index); const imgSrc = images[index].src || images[index];
            return `<img src="${imgSrc}" onclick="openImageModal('${imgSrc}')" class="img-size-${size} h-auto rounded-lg my-2 border border-gray-100 cursor-zoom-in mx-auto block">`;
        }
        return '';
    });
    let unused = [];
    if (images) images.forEach((_, i) => { if (!used.has(i)) unused.push(i); });
    const pages = splitIntoPages(content);
    return { content, unusedIndices: unused, pages };
};
 
async function checkUserStatus(uid) {
    try {
        const userDoc = await getDoc(doc(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'users', uid));
        if (!userDoc.exists()) return { isBanned: false, penaltyUntil: null };
        const data = userDoc.data();
        return { isBanned: data.isBanned || false, penaltyUntil: data.penaltyUntil || null, penaltyDays: data.penaltyDays || 0 };
    } catch(e) { return { isBanned: false, penaltyUntil: null }; }
}
function calculateRemainingDays(penaltyUntil) {
    if (!penaltyUntil) return 0;
    const until = penaltyUntil.toDate ? penaltyUntil.toDate() : new Date(penaltyUntil);
    return Math.ceil((until - new Date()) / (1000 * 60 * 60 * 24));
}
 
window.openProfileModal = async (uid = null) => {
    if (isGuestMode) { pendingPostId = currentDetailPostId; document.getElementById('app-screen').classList.add('hidden'); document.getElementById('login-method-screen').classList.remove('hidden'); return; }
    const targetUid = uid || (currentUser ? currentUser.uid : null);
    if (!targetUid) return;
    currentProfileUid = targetUid;
    const isOwnProfile = targetUid === (currentUser ? currentUser.uid : null);
    try {
        const userDoc = await getDoc(doc(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'users', targetUid));
        const userData = userDoc.exists() ? userDoc.data() : {};
        let userName = userData.displayName;
        if (!userName) { const posts = allPostsCache.filter(p => p.authorId === targetUid); userName = posts[0]?.authorName || 'ユーザー'; }
        document.getElementById('profile-name').textContent = userName;
        document.getElementById('profile-avatar').textContent = userName[0] || 'U';
        const nameChangeSection = document.getElementById('name-change-section');
        const bioSection = document.getElementById('bio-edit-section');
        if (isOwnProfile) {
            nameChangeSection.classList.remove('hidden');
            bioSection.classList.remove('hidden');
            document.getElementById('profile-bio-input').value = userData.bio || '';
            const lastChange = userData.lastNameChange ? userData.lastNameChange.toDate() : null;
            const canChange = !lastChange || (new Date() - lastChange) > 30 * 24 * 60 * 60 * 1000;
            if (canChange) {
                document.getElementById('name-change-warning').textContent = '名前は月に1回まで変更できます。';
                document.getElementById('name-change-warning').className = "text-xs text-gray-500 mb-2";
                document.getElementById('new-name-input').disabled = false;
            } else {
                const nextDate = new Date(lastChange.getTime() + 30 * 24 * 60 * 60 * 1000);
                document.getElementById('name-change-warning').textContent = `次回変更可能日: ${nextDate.toLocaleDateString()}`;
                document.getElementById('name-change-warning').className = "text-xs text-red-500 mb-2 font-bold";
                document.getElementById('new-name-input').disabled = true;
            }
        } else { nameChangeSection.classList.add('hidden'); bioSection.classList.add('hidden'); }
        const nameHistory = userData.nameHistory || [];
        const historyList = document.getElementById('name-history-list');
        historyList.innerHTML = nameHistory.length === 0 ? '<p class="text-gray-400">履歴なし</p>' :
            nameHistory.slice(0, 3).map(h => `<div class="flex justify-between"><span>${h.name}</span><span class="text-gray-400">${h.timestamp ? h.timestamp.toDate().toLocaleString() : '日付不明'}</span></div>`).join('');
        currentProfileTab = 'my-posts'; profilePostsSortBy = 'timestamp';
        switchProfileTab('my-posts');
        document.getElementById('profile-modal').classList.remove('hidden');
    } catch(e) { showToast("プロフィール読み込みエラー", "error"); }
};
window.closeProfileModal = () => { document.getElementById('profile-modal').classList.add('hidden'); currentProfileUid = null; };
 
window.saveProfileBio = async () => {
    const bio = document.getElementById('profile-bio-input').value.trim();
    if (bio.length > 300) { showToast("300文字以内で入力してください", "error"); return; }
    try {
        await updateDoc(doc(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'users', currentUser.uid), { bio: bio });
        showToast("自己紹介を保存しました！", "success");
    } catch(e) { showToast("保存に失敗しました", "error"); }
};
 
window.changeUserName = async () => {
    const newName = document.getElementById('new-name-input').value.trim();
    if (!newName || newName.length > 12) { showToast("名前は1〜12文字で入力してください", "error"); return; }
    const btn = document.querySelector('#name-change-section button');
    if (btn) { btn.disabled = true; btn.textContent = "変更中..."; }
    try {
        const userRef = doc(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'users', currentUser.uid);
        const userDoc = await getDoc(userRef);
        const userData = userDoc.exists() ? userDoc.data() : {};
        const lastChange = userData.lastNameChange ? userData.lastNameChange.toDate() : null;
        if (lastChange && (new Date() - lastChange) <= 30 * 24 * 60 * 60 * 1000) { showToast("名前変更は月に1回までです", "error"); if (btn) { btn.disabled = false; btn.textContent = "変更"; } return; }
        showToast("名前と過去の投稿を更新中...", "info");
        const postsQuery = query(collection(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'problems'), where('authorId', '==', currentUser.uid));
        const postsSnapshot = await getDocs(postsQuery);
        const updatePromises = [];
        postsSnapshot.forEach(docSnap => { updatePromises.push(updateDoc(docSnap.ref, { authorName: newName })); });
        for (const post of allPostsCache) {
            const commentsQuery = query(collection(db, 'artifacts', APP_ROOM_ID, 'public', 'data', `comments_${post.id}`), where('authorId', '==', currentUser.uid));
            const commentsSnapshot = await getDocs(commentsQuery);
            commentsSnapshot.forEach(docSnap => { updatePromises.push(updateDoc(docSnap.ref, { authorName: newName })); });
        }
        await Promise.all(updatePromises);
        const nameHistory = userData.nameHistory || []; nameHistory.unshift({ name: currentUser.displayName, timestamp: Timestamp.now() });
        await updateProfile(currentUser, { displayName: newName });
        await setDoc(userRef, { displayName: newName, lastNameChange: serverTimestamp(), nameHistory: nameHistory.slice(0, 3) }, { merge: true });
        document.getElementById('current-user-name').textContent = newName; document.getElementById('new-name-input').value = ''; closeProfileModal(); showToast("名前を変更しました", "success");
    } catch(e) { showToast("名前変更に失敗しました", "error"); console.error(e); } finally { if (btn) { btn.disabled = false; btn.textContent = "変更"; } }
};
 
window.switchProfileTab = (tab) => {
    currentProfileTab = tab;
    document.getElementById('tab-my-posts').className = tab === 'my-posts' ? 'flex-1 py-2 rounded-lg bg-orange-100 text-orange-600 font-bold text-sm' : 'flex-1 py-2 rounded-lg bg-gray-100 text-gray-600 font-bold text-sm';
    document.getElementById('tab-liked-posts').className = tab === 'liked-posts' ? 'flex-1 py-2 rounded-lg bg-orange-100 text-orange-600 font-bold text-sm' : 'flex-1 py-2 rounded-lg bg-gray-100 text-gray-600 font-bold text-sm';
    document.getElementById('my-posts-container').classList.toggle('hidden', tab !== 'my-posts');
    document.getElementById('liked-posts-container').classList.toggle('hidden', tab !== 'liked-posts');
    renderProfilePosts();
};
window.switchPostsSortBy = (sortBy) => {
    profilePostsSortBy = sortBy;
    document.getElementById('sort-posts-time').className = sortBy === 'timestamp' ? 'flex-1 py-2 rounded-lg bg-orange-100 text-orange-600 font-bold text-sm' : 'flex-1 py-2 rounded-lg bg-gray-100 text-gray-600 font-bold text-sm';
    document.getElementById('sort-posts-popular').className = sortBy === 'likes' ? 'flex-1 py-2 rounded-lg bg-orange-100 text-orange-600 font-bold text-sm' : 'flex-1 py-2 rounded-lg bg-gray-100 text-gray-600 font-bold text-sm';
    renderProfilePosts();
};
function renderProfilePosts() {
    const container = currentProfileTab === 'my-posts' ? document.getElementById('my-posts-container') : document.getElementById('liked-posts-container');
    let posts = currentProfileTab === 'my-posts' ? allPostsCache.filter(p => p.authorId === currentProfileUid) : allPostsCache.filter(p => localStorage.getItem(`liked_${p.id}`) === 'true');
    posts.sort((a, b) => profilePostsSortBy === 'timestamp' ? (b.timestamp?.seconds || 0) - (a.timestamp?.seconds || 0) : (b.likes || 0) - (a.likes || 0));
    if (posts.length === 0) { container.innerHTML = '<div class="text-center py-8 text-gray-400 text-sm">投稿がありません</div>'; return; }
    const isOwnProfile = currentProfileUid === (currentUser ? currentUser.uid : null);
    container.innerHTML = posts.map(post => {
        const editBtn = (isOwnProfile && currentProfileTab === 'my-posts') ? `<button onclick="editPost('${post.id}')" class="text-blue-500 hover:text-blue-600 text-xs"><i class="fa-solid fa-pencil"></i></button>` : '';
        const deleteBtn = (isOwnProfile && currentProfileTab === 'my-posts') ? `<button onclick="deleteUserPost('${post.id}')" class="text-red-500 hover:text-red-600 text-xs ml-2"><i class="fa-solid fa-trash"></i></button>` : '';
        return `<div class="bg-white p-3 rounded-lg border border-gray-100 hover:shadow-sm transition-shadow"><div class="flex items-center justify-between mb-2"><h4 onclick="openDetail('${post.id}'); closeProfileModal();" class="font-bold text-sm text-gray-800 cursor-pointer hover:text-orange-600 flex-1 truncate">${escHtml(post.text)}</h4><div class="flex shrink-0">${editBtn}${deleteBtn}</div></div><div class="flex items-center gap-2 text-xs text-gray-400"><span>${formatDate(post.timestamp)}</span><span class="flex items-center gap-1"><i class="fa-solid fa-heart text-pink-400"></i> ${post.likes || 0}</span></div></div>`;
    }).join('');
}
window.editPost = async (postId) => {
    const post = allPostsCache.find(p => p.id === postId);
    if (!post || post.authorId !== (currentUser ? currentUser.uid : null)) { showToast("編集権限がありません", "error"); return; }
    closeProfileModal(); document.getElementById('edit-post-id').value = postId; document.getElementById('problem-text').value = post.text || ''; document.getElementById('explanation-text').innerHTML = post.explanation || '';
    const catRadio = document.querySelector(`input[name="category"][value="${post.category}"]`); if (catRadio) catRadio.checked = true;
    const styleRadio = document.querySelector(`input[name="postStyle"][value="${post.style}"]`); if (styleRadio) styleRadio.checked = true;
    const diffRadio = document.querySelector(`input[name="difficulty"][value="${post.difficultyLevel || 'normal'}"]`); if (diffRadio) diffRadio.checked = true;
    if (post.postType) {
        switchPostMode(post.postType);
        if (post.postType === 'past_exam') document.getElementById('school-name-input').value = post.schoolName || '';
        else if (post.postType === 'workbook') { document.getElementById('workbook-name-input').value = post.workbookName || ''; document.getElementById('question-number-input').value = post.questionNumber || ''; document.getElementById('page-number-input').value = post.pageNumber || ''; }
    }
    if (post.deviationValue) { document.getElementById('deviation-slider').value = post.deviationValue; updateDeviationFromSlider(post.deviationValue); }
    selectedImages = (post.images || []).map((img, i) => typeof img === 'string' ? { src: img, size: 3, id: Date.now() + i } : img);
    postHashtags = post.tags || []; postIconFolders = post.iconFolders || []; postIconSettings = post.iconSettings || { showBubble: true, showName: true };
    document.getElementById('icon-setting-bubble').checked = postIconSettings.showBubble; document.getElementById('icon-setting-name').checked = postIconSettings.showName;
    renderHashtagListForm(); renderImagePreviews(); renderToolbarIconBadges(); openPostForm(true);
};
window.deleteUserPost = async (postId) => {
    const post = allPostsCache.find(p => p.id === postId);
    if (!post || post.authorId !== (currentUser ? currentUser.uid : null)) { showToast("削除権限がありません", "error"); return; }
    if (!confirm("この投稿を削除しますか？")) return;
    try {
        const commentsRef = collection(db, 'artifacts', APP_ROOM_ID, 'public', 'data', `comments_${postId}`);
        const commentsSnapshot = await getDocs(commentsRef); const deletePromises = []; commentsSnapshot.forEach((d) => { deletePromises.push(deleteDoc(d.ref)); }); await Promise.all(deletePromises);
        // ★ Storage画像を削除
        for (const img of (post.images || [])) {
            await deleteStorageImage(typeof img === 'string' ? img : img.src);
        }
        await deleteDoc(doc(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'problems', postId));
        showToast("投稿とコメントを削除しました", "success"); renderProfilePosts();
    } catch(e) { showToast("削除に失敗しました", "error"); }
};
window.openModerationModal = (uid, name) => {
    moderationTargetUid = uid; moderationTargetName = name; moderationType = null;
    document.getElementById('moderation-target-name').textContent = name; document.getElementById('moderation-target-uid').textContent = `uid: ${uid}`;
    document.getElementById('penalty-input-area').classList.add('hidden'); document.getElementById('ban-confirm-area').classList.add('hidden');
    document.getElementById('moderation-execute-btn').disabled = true; document.getElementById('moderation-modal').classList.remove('hidden');
};
window.closeModerationModal = () => { document.getElementById('moderation-modal').classList.add('hidden'); };
window.selectModerationType = (type) => {
    moderationType = type; document.getElementById('moderation-execute-btn').disabled = false;
    document.getElementById('mod-btn-penalty').className = type === 'penalty' ? "w-full py-3 rounded-xl border-2 border-orange-300 bg-orange-50 text-orange-700 font-bold text-sm hover:bg-orange-100 transition-colors flex items-center justify-center gap-2" : "w-full py-3 rounded-xl border-2 border-gray-300 bg-white text-gray-600 font-bold text-sm hover:bg-gray-50 transition-colors flex items-center justify-center gap-2";
    document.getElementById('mod-btn-ban').className = type === 'ban' ? "w-full py-3 rounded-xl border-2 border-red-300 bg-red-50 text-red-700 font-bold text-sm hover:bg-red-100 transition-colors flex items-center justify-center gap-2" : "w-full py-3 rounded-xl border-2 border-gray-300 bg-white text-gray-600 font-bold text-sm hover:bg-gray-50 transition-colors flex items-center justify-center gap-2";
    document.getElementById('penalty-input-area').classList.toggle('hidden', type !== 'penalty'); document.getElementById('ban-confirm-area').classList.toggle('hidden', type !== 'ban');
};
window.executeModerationAction = async () => {
    if (!moderationTargetUid || !moderationType) return;
    const btn = document.getElementById('moderation-execute-btn'); btn.disabled = true; btn.textContent = '処理中...';
    try {
        if (moderationType === 'penalty') {
            const days = parseInt(document.getElementById('penalty-days-input').value);
            if (days < 1 || days > 999) { showToast("日数は1〜999で設定してください", "error"); return; }
            const until = new Date(); until.setDate(until.getDate() + days);
            await setDoc(doc(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'users', moderationTargetUid), { isBanned: false, penaltyUntil: Timestamp.fromDate(until), penaltyDays: days, updatedAt: serverTimestamp() }, { merge: true });
            showToast(`${moderationTargetName}に${days}日間のペナルティーを設定しました`, "success");
        } else if (moderationType === 'ban') {
            if (!confirm(`本当に${moderationTargetName}を永久BANしますか？`)) return;
            await setDoc(doc(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'users', moderationTargetUid), { isBanned: true, penaltyUntil: null, penaltyDays: 0, bannedAt: serverTimestamp() }, { merge: true });
            showToast(`${moderationTargetName}を永久BANしました`, "success");
        }
        closeModerationModal();
    } catch(e) { showToast("処理に失敗しました: " + e.message, "error"); } finally { btn.disabled = false; btn.textContent = '実行'; }
};
 
onAuthStateChanged(auth, async (user) => {
    // ★ 認証状態確定 → ローディング非表示
    const loadingEl = document.getElementById('loading-screen');
    if (loadingEl) { loadingEl.style.opacity = '0'; loadingEl.style.transition = 'opacity 0.2s'; setTimeout(() => loadingEl.classList.add('hidden'), 200); }

    if (user && !isGuestMode) {
        currentUser = user;
        // ★ ログイン情報をlocalStorageにキャッシュ（次回起動高速化）
        try { localStorage.setItem('studyOrange_cachedUser', JSON.stringify({ uid: user.uid, displayName: user.displayName })); } catch(e) {}
        try { const idTokenResult = await user.getIdTokenResult(); isAdmin = !!idTokenResult.claims.admin; document.getElementById('admin-gear-btn').classList.toggle('hidden', !isAdmin); } catch (e) { isAdmin = false; }
        if (user.displayName) {
            document.getElementById('current-user-name').textContent = user.displayName;
            document.getElementById('current-user-name').className = "text-xs font-bold text-gray-700 bg-gray-100 px-3 py-1.5 rounded-full cursor-pointer hover:bg-gray-200 transition-colors";
            document.getElementById('guest-mode-badge').classList.add('hidden');
            showAppScreen();
            if (pendingPostId) { setTimeout(() => { openDetail(pendingPostId); pendingPostId = null; }, 500); }
        } else {
            document.getElementById('login-method-screen').classList.add('hidden');
            document.getElementById('auth-screen').classList.remove('hidden'); document.getElementById('auth-screen').classList.add('flex');
        }
    } else if (!isGuestMode) {
        // ★ 未ログインでも即タイムライン表示
        localStorage.removeItem('studyOrange_cachedUser');
        selectGuestMode();
        const loadingEl = document.getElementById('loading-screen');
        if (loadingEl) { loadingEl.style.opacity = '0'; setTimeout(() => loadingEl.classList.add('hidden'), 200); }
    }
});
 
window.selectGoogleLogin = async () => {
    try {
        const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
        if (isMobile) {
            await signInWithRedirect(auth, googleProvider);
        } else {
            try {
                await signInWithPopup(auth, googleProvider);
                window.location.reload();
            } catch (err) {
                await signInWithRedirect(auth, googleProvider);
            }
        }
    } catch (e) {
        if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') {
            showToast("ログイン失敗: " + (e.message || e.code), "error");
        }
    }
};
window.selectGuestMode = () => {
    isGuestMode = true; isAdmin = false; currentUser = { displayName: "ゲスト", uid: "guest-" + Date.now() };
    document.getElementById('current-user-name').textContent = "ログイン"; document.getElementById('current-user-name').className = "text-xs font-bold text-white bg-orange-500 px-3 py-1.5 rounded-full cursor-pointer hover:bg-orange-600 transition-colors";
    document.getElementById('guest-mode-badge').classList.add('hidden');
    document.getElementById('fab-btn').style.display = ''; // ★ FABは表示
    document.getElementById('admin-gear-btn').classList.add('hidden');
    showAppScreen();
    if (pendingPostId) { setTimeout(() => { openDetail(pendingPostId); }, 500); }
};
window.backToMethodSelection = () => {
    document.getElementById('auth-screen').classList.add('hidden'); document.getElementById('auth-screen').classList.remove('flex');
    const ls = document.getElementById('login-method-screen'); ls.classList.remove('hidden'); ls.classList.add('flex');
    if (currentUser && !isGuestMode) signOut(auth);
};
function showAppScreen() {
    document.getElementById('login-method-screen').classList.add('hidden'); document.getElementById('auth-screen').classList.add('hidden'); document.getElementById('auth-screen').classList.remove('flex'); document.getElementById('app-screen').classList.remove('hidden');
    updateFilterUI(); updateStyleFilterUI(); initTimelineListener(); initSystemListener();
}
 
document.getElementById('login-form').addEventListener('submit', async(e) => {
    e.preventDefault(); const name = document.getElementById('username-input').value.trim(); if (!name) return;
    const btn = e.target.querySelector('button'); btn.disabled = true; btn.textContent = "処理中...";
    try {
        if (currentUser && !isGuestMode) {
            await updateProfile(currentUser, { displayName: name });
            await setDoc(doc(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'users', currentUser.uid), { displayName: name, createdAt: serverTimestamp(), lastNameChange: serverTimestamp(), nameHistory: [{ name, timestamp: Timestamp.now() }] }, { merge: true });
            document.getElementById('current-user-name').textContent = name; document.getElementById('current-user-name').className = "text-xs font-bold text-gray-700 bg-gray-100 px-3 py-1.5 rounded-full cursor-pointer hover:bg-gray-200 transition-colors";
            showAppScreen();
            if (pendingPostId) { setTimeout(() => { openDetail(pendingPostId); pendingPostId = null; }, 500); }
        }
    } catch(err) { showToast(err.message, 'error'); } finally { btn.disabled = false; btn.textContent = "ラボに入る"; }
});
 
window.submitPost = async () => {
    if (!currentUser || isGuestMode) { showToast("ゲストは投稿不可", 'error'); return; }
    if (isDowntimeRestricted()) { showToast("メンテ中は投稿不可", 'error'); return; }
    // ★ 1日7投稿制限: Firestoreのカウンタードキュメントで管理
    // （サーバー時刻ベース・端末日付変更では突破不可）
    const isEditMode = !!document.getElementById('edit-post-id').value;
    if (!isEditMode) {
        try {
            const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
            const limitRef = doc(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'daily_limits', currentUser.uid);
            const limitSnap = await getDoc(limitRef);
            const limitData = limitSnap.exists() ? limitSnap.data() : null;
            const todayCount = (limitData && limitData.date === today) ? (limitData.count || 0) : 0;
            if (todayCount >= 7) {
                showToast('1日の投稿上限（7件）に達しました。明日またお試しください。', 'error');
                return;
            }
        } catch(e) { /* カウント取得失敗時はスルーして続行 */ }
    }
    // ★ 詳細設定の確認ダイアログ
    const _cat = document.querySelector('input[name="category"]:checked')?.value;
    const _catLabel = _cat === 'elementary' ? '小学生' : _cat === 'junior' ? '中学生' : _cat === 'high' ? '高校生' : '応用・難問';
    const _style = document.querySelector('input[name="postStyle"]:checked')?.value;
    const _styleLabel = _style === 'note' ? '解説' : '議論';
    const _diff = document.querySelector('input[name="difficulty"]:checked')?.value;
    const _diffLabel = _diff === 'basic' ? '基礎' : _diff === 'normal' ? '普通' : _diff === 'advanced' ? '応用' : _diff === 'hard' ? '難問' : _diff === 'none' ? 'なし' : 'カスタム';
    const _dev = document.getElementById('deviation-slider').value;
    const _devText = _diff === 'none' ? '∅' : `SS${_dev}`;
    const _type = currentPostMode === 'past_exam' ? '過去問' : currentPostMode === 'workbook' ? '問題集' : '問題ブログ';
    const _tags = postHashtags.length ? postHashtags.map(t => '#' + t).join(' ') : 'なし';
    const _confirmed = confirm(`【投稿前の確認】\n\nタイプ: ${_type}\nスタイル: ${_styleLabel}\n対象学年: ${_catLabel}\nレベル: ${_diffLabel}（${_devText}）\nハッシュタグ: ${_tags}\n\nこの内容で公開しますか？`);
    if (!_confirmed) return;
    const userStatus = await checkUserStatus(currentUser.uid);
    if (userStatus.isBanned) { showToast("アカウント停止中", 'error'); return; }
    if (userStatus.penaltyUntil && calculateRemainingDays(userStatus.penaltyUntil) > 0) { showToast(`ペナルティー期間中です（残り${calculateRemainingDays(userStatus.penaltyUntil)}日）`, 'error'); return; }
    const text = document.getElementById('problem-text').value.trim();
    let explanation = document.getElementById('explanation-text').innerHTML.trim();
    if (!text || explanation === '' || explanation === '<br>') { showToast("タイトルと本文を入力してください", "error"); return; }
    const schoolName = document.getElementById('school-name-input').value.trim(); const workbookName = document.getElementById('workbook-name-input').value.trim(); const questionNumber = document.getElementById('question-number-input').value.trim(); const pageNumber = document.getElementById('page-number-input').value.trim();
    if (currentPostMode === 'past_exam' && !schoolName) { showToast("設定から「学校名・年度」を入力してください", "error"); openPostSettings(); return; }
    if (currentPostMode === 'workbook' && (!workbookName || !pageNumber || !questionNumber)) { showToast("設定から「問題集の情報」をすべて入力してください", "error"); openPostSettings(); return; }
    const btn = document.getElementById('submit-btn'); btn.disabled = true; btn.textContent = 'AI審査中...';
    try {
        const editPostId = document.getElementById('edit-post-id').value;
        const category = document.querySelector('input[name="category"]:checked').value; const style = document.querySelector('input[name="postStyle"]:checked').value; const difficultyLevel = document.querySelector('input[name="difficulty"]:checked').value; const deviationValue = document.getElementById('deviation-slider').value;
        const authorLang = navigator.language; const authorRegion = guessRegion(); const tags = [...postHashtags];
        explanation = processUrlPreviews(explanation);
        let plainTextForCheck = (text + "\n" + explanation.replace(/<[^>]*>/g, '')).substring(0, 1000);
        if (plainTextForCheck.trim()) {
            try {
                const checkResponse = await fetch(GAS_URL, { method: "POST", body: JSON.stringify({ action: "checkText", text: plainTextForCheck }) });
                const checkData = await checkResponse.json();
                if (checkData.isSafe === false) { showToast("🚨投稿ブロック: " + checkData.reason, 'error'); return; }
            } catch (aiError) { showToast("AI通信エラーのため、審査をスキップしました", 'info'); }
        }
        btn.textContent = '保存処理中...';
        if (editPostId) {
            await updateDoc(doc(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'problems', editPostId), { text, explanation, category, style, postType: currentPostMode, schoolName: currentPostMode === 'past_exam' ? schoolName : null, workbookName: currentPostMode === 'workbook' ? workbookName : null, questionNumber: currentPostMode === 'workbook' ? questionNumber : null, pageNumber: currentPostMode === 'workbook' ? pageNumber : null, difficultyLevel, deviationValue, images: selectedImages, tags, iconFolders: postIconFolders, iconSettings: postIconSettings, isEdited: true, editedAt: serverTimestamp() });
            showToast("投稿を上書き保存しました", 'success');
        } else {
            await addDoc(collection(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'problems'), { text, explanation, category, style, postType: currentPostMode, schoolName: currentPostMode === 'past_exam' ? schoolName : null, workbookName: currentPostMode === 'workbook' ? workbookName : null, questionNumber: currentPostMode === 'workbook' ? questionNumber : null, pageNumber: currentPostMode === 'workbook' ? pageNumber : null, difficultyLevel, deviationValue, images: selectedImages, tags, iconFolders: postIconFolders, iconSettings: postIconSettings, authorId: currentUser.uid, authorName: currentUser.displayName, authorLang, authorRegion, isAdmin, adminRank: 5, likes: 0, timestamp: serverTimestamp() });
            showToast("投稿しました", 'success');
            // ★ 投稿成功後にカウンターを更新（新規投稿のみ）
            if (!isEditMode) {
                try {
                    const today = new Date().toISOString().slice(0, 10);
                    const limitRef = doc(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'daily_limits', currentUser.uid);
                    const limitSnap = await getDoc(limitRef);
                    const limitData = limitSnap.exists() ? limitSnap.data() : null;
                    const todayCount = (limitData && limitData.date === today) ? (limitData.count || 0) : 0;
                    await setDoc(limitRef, { date: today, count: todayCount + 1, uid: currentUser.uid }, { merge: false });
                } catch(e) { /* カウンター更新失敗は無視 */ }
            }
        }
        clearDraft(); closePostForm();
    } catch (err) { showToast("送信エラー: " + err.message, 'error'); } finally { btn.disabled = false; btn.textContent = '公開する'; }
};
 
window.submitAnswer = async (postId) => {
    if (isGuestMode) { showLoginRequired('コメントするにはログインが必要です'); return; }
    const input = document.getElementById('comment-input'); const text = input.value.trim(); if (!text) return;
    if (isDowntimeRestricted()) { showToast("メンテ中はコメント不可", "error"); return; }
    const userStatus = await checkUserStatus(currentUser.uid);
    if (userStatus.isBanned) return;
    if (userStatus.penaltyUntil && calculateRemainingDays(userStatus.penaltyUntil) > 0) { showToast(`ペナルティー中（残り${calculateRemainingDays(userStatus.penaltyUntil)}日）`, 'error'); return; }
    // ★ コメント1日20件制限（専用コレクション・Firestoreルールでも保護）
    try {
        const today = new Date().toISOString().slice(0, 10);
        const climitRef = doc(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'daily_comment_limits', currentUser.uid);
        const climitSnap = await getDoc(climitRef);
        const climitData = climitSnap.exists() ? climitSnap.data() : null;
        const todayComments = (climitData && climitData.date === today) ? (climitData.count || 0) : 0;
        if (todayComments >= 20) {
            showToast('1日のコメント上限（20件）に達しました。明日またお試しください。', 'error');
            return;
        }
    } catch(e) { /* カウント失敗時はスルー */ }
    if (text.startsWith('@ai')) { handlePrivateAiChat(postId, text.replace('@ai', '').trim()); input.value = ''; return; }
    try {
        showToast("AIがコメントを審査中...", "info");
        try {
            const checkResponse = await fetch(GAS_URL, { method: "POST", body: JSON.stringify({ action: "checkText", text: text.substring(0, 1000) }) });
            const checkData = await checkResponse.json();
            if (checkData.isSafe === false) { showToast("🚨コメントブロック: " + checkData.reason, 'error'); return; }
        } catch (aiError) { showToast("AI通信エラーのため、審査をスキップしました", 'info'); }
        await addDoc(collection(db, 'artifacts', APP_ROOM_ID, 'public', 'data', `comments_${postId}`), { text, authorName: currentUser.displayName, authorId: currentUser.uid, isAdmin, likes: 0, timestamp: serverTimestamp() });
        input.value = ''; showToast("コメントを送信しました", "success");
        // ★ コメントカウンターを更新（専用コレクション）
        try {
            const today = new Date().toISOString().slice(0, 10);
            const climitRef = doc(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'daily_comment_limits', currentUser.uid);
            const climitSnap = await getDoc(climitRef);
            const climitData = climitSnap.exists() ? climitSnap.data() : null;
            const todayCount = (climitData && climitData.date === today) ? (climitData.count || 0) : 0;
            await setDoc(climitRef, { date: today, count: todayCount + 1, uid: currentUser.uid }, { merge: false });
        } catch(e) { /* カウンター更新失敗は無視 */ }
    } catch(e) { showToast("送信失敗: " + e.message, 'error'); }
};
window.deleteComment = async (postId, commentId) => {
    if (!isAdmin) { showToast("管理者のみ削除可能", "error"); return; }
    if (!confirm("このコメントを削除しますか？")) return;
    try { await deleteDoc(doc(db, 'artifacts', APP_ROOM_ID, 'public', 'data', `comments_${postId}`, commentId)); showToast("コメントを削除しました", "success"); } catch(e) { showToast("削除失敗: " + e.message, "error"); }
};
function renderComments() {
    const container = document.getElementById('detail-answers-container');
    if (!container) return;
    if (!allCommentsCache || allCommentsCache.length === 0) { container.innerHTML = '<div class="text-center py-4 text-gray-400 text-xs">まだコメントがありません</div>'; return; }
    container.innerHTML = allCommentsCache.map(comment => {
        const verifiedBadge = comment.isAdmin ? `<i class="fa-solid fa-circle-check text-blue-500 ml-1"></i>` : '';
        const deleteBtn = isAdmin ? `<button onclick="deleteComment('${currentDetailPostId}', '${comment.id}')" class="text-red-400 hover:text-red-600 text-xs ml-1"><i class="fa-solid fa-trash"></i></button>` : '';
        const moderationBtn = isAdmin ? `<button onclick="openModerationModal('${comment.authorId}', '${comment.authorName}')" class="text-yellow-500 hover:text-yellow-600 text-xs ml-1"><i class="fa-solid fa-triangle-exclamation"></i></button>` : '';
        const reportBtn = !isGuestMode ? `<button onclick="openReportModal('comment', '${comment.id}', '${currentDetailPostId}')" class="text-red-500 hover:text-red-600 text-xs ml-auto"><i class="fa-solid fa-flag"></i></button>` : '';
        return `<div class="bg-white p-3 rounded-lg border border-gray-100"><div class="flex items-center gap-2 mb-2"><div onclick="openProfileModal('${comment.authorId}')" class="w-6 h-6 rounded-full bg-gray-200 flex items-center justify-center text-xs font-bold cursor-pointer hover:bg-gray-300">${escHtml(comment.authorName?.[0] || '?')}</div><span onclick="openProfileModal('${comment.authorId}')" class="text-xs font-bold text-gray-700 cursor-pointer hover:text-orange-600">${escHtml(comment.authorName)} ${verifiedBadge}</span><span class="text-[10px] text-gray-400">${formatDate(comment.timestamp)}</span>${moderationBtn}${deleteBtn}${reportBtn}</div><p class="text-sm text-gray-800 whitespace-pre-wrap">${escHtml(comment.text)}</p></div>`;
    }).join('');
    try { renderMathInElement(container, { delimiters: [{ left: '$', right: '$', display: false }] }); } catch(e) {}
}
 
window.openAdminModal = () => {
    document.getElementById('admin-modal').classList.remove('hidden');
    if (isAdmin) {
        document.getElementById('admin-login-view').classList.add('hidden'); document.getElementById('admin-panel-view').classList.remove('hidden');
        document.getElementById('current-app-id-display').textContent = APP_ROOM_ID; calculateUsage();
    } else { document.getElementById('admin-login-view').classList.remove('hidden'); document.getElementById('admin-panel-view').classList.add('hidden'); }
};
window.verifyAdmin = () => {
    const pwd = document.getElementById('admin-password').value;
    if (pwd === 'orange' || pwd === 'admin') {
        document.getElementById('admin-login-view').classList.add('hidden'); document.getElementById('admin-panel-view').classList.remove('hidden');
        document.getElementById('current-app-id-display').textContent = APP_ROOM_ID; showToast("認証成功"); calculateUsage();
    } else { showToast("パスワードが違います", "error"); }
};
window.closeAdminModal = () => document.getElementById('admin-modal').classList.add('hidden');
window.deletePost = async (postId) => {
    if (!confirm("本当に削除しますか？")) return;
    try {
        const post = allPostsCache.find(p => p.id === postId);
        const commentsRef = collection(db, 'artifacts', APP_ROOM_ID, 'public', 'data', `comments_${postId}`);
        const commentsSnapshot = await getDocs(commentsRef); const deletePromises = []; commentsSnapshot.forEach((d) => { deletePromises.push(deleteDoc(d.ref)); }); await Promise.all(deletePromises);
        // ★ Storage画像を削除
        if (post) {
            for (const img of (post.images || [])) {
                await deleteStorageImage(typeof img === 'string' ? img : img.src);
            }
        }
        await deleteDoc(doc(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'problems', postId));
        closeDetail(); showToast("完全に削除しました", "success");
    } catch(e) { showToast("削除失敗: " + e.message, "error"); }
};
window.updatePostRank = async (postId, rank) => {
    try { await updateDoc(doc(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'problems', postId), { adminRank: parseInt(rank) }); showToast(`ランクを${rank}に更新`, "success"); const post = allPostsCache.find(p => p.id === postId); if (post) post.adminRank = parseInt(rank); } catch(e) { showToast("更新失敗", "error"); }
};
 
function updatePageSEO(post = null) {
    const BASE_URL = 'https://skyseed-7ea9c.web.app';
    const baseTitle = "StudyOrange Plus - 探究と議論の学習ラボ";
    const baseDesc = "小・中・高の勉強を人とAIで解決！「studyOrange」は、全ての人に平等な教育を届けるための次世代学習コミュニティです。";
    const setAttr = (id, attr, val) => { const el = document.getElementById(id); if (el) el.setAttribute(attr, val); };
    if (post) {
        const plainText = (post.explanation || '').replace(/<[^>]*>/g, '').replace(/\{\{[^}]+\}\}/g, '').replace(/\s+/g, ' ').trim().substring(0, 160);
        const postUrl = BASE_URL + '/?post=' + post.id;
        const title = post.text + ' | StudyOrange Plus';
        const desc = plainText || baseDesc;
        const catLabel = post.category === 'elementary' ? '小学生' : post.category === 'junior' ? '中学生' : post.category === 'high' ? '高校生' : '応用・難問';
        const keywords = [(post.tags || []).join(','), catLabel, '勉強', '解説', post.postType === 'past_exam' ? '過去問' : post.postType === 'workbook' ? '問題集' : ''].filter(Boolean).join(',');
        document.title = title;
        setAttr('meta-description', 'content', desc); setAttr('og-title', 'content', title); setAttr('og-description', 'content', desc); setAttr('og-url', 'content', postUrl); setAttr('twitter-title', 'content', title); setAttr('twitter-description', 'content', desc); setAttr('canonical-url', 'href', postUrl);
        const jsonLd = { "@context": "https://schema.org", "@type": "Article", "headline": post.text, "description": desc, "keywords": keywords, "url": postUrl, "author": { "@type": "Person", "name": post.authorName || "StudyOrangeユーザー" }, "publisher": { "@type": "Organization", "name": "StudyOrange Plus", "url": BASE_URL, "logo": BASE_URL + "/icon.png" }, "datePublished": post.timestamp?.toDate ? post.timestamp.toDate().toISOString() : new Date().toISOString(), "dateModified": post.editedAt?.toDate ? post.editedAt.toDate().toISOString() : (post.timestamp?.toDate ? post.timestamp.toDate().toISOString() : new Date().toISOString()), "educationalLevel": catLabel, "about": { "@type": "Thing", "name": post.text }, "inLanguage": "ja" };
        const script = document.getElementById('json-ld-script'); if (script) script.textContent = JSON.stringify(jsonLd);
    } else {
        document.title = baseTitle;
        setAttr('meta-description', 'content', baseDesc); setAttr('og-title', 'content', baseTitle); setAttr('og-description', 'content', baseDesc); setAttr('og-url', 'content', BASE_URL); setAttr('twitter-title', 'content', baseTitle); setAttr('twitter-description', 'content', baseDesc); setAttr('canonical-url', 'href', BASE_URL);
        const script = document.getElementById('json-ld-script'); if (script) script.textContent = JSON.stringify({ "@context": "https://schema.org", "@type": "WebSite", "name": "StudyOrange Plus", "url": BASE_URL, "description": baseDesc, "inLanguage": "ja", "potentialAction": { "@type": "SearchAction", "target": BASE_URL + "/?search={search_term_string}", "query-input": "required name=search_term_string" } });
    }
}
 
function renderTimeline() {
    const container = document.getElementById('timeline');
    const myLang = navigator.language.slice(0, 2);
    const wbTools = document.getElementById('workbook-search-tools');
    if (activeTypes.includes('workbook') && activeTypes.length === 1 && searchQuery) wbTools.classList.remove('hidden'); else wbTools.classList.add('hidden');
    let filtered = allPostsCache.filter(p => {
        if (!activeFilters.includes(p.category)) return false;
        if (!activeTypes.includes(p.postType || 'normal')) return false;
        if (activeStyleFilter !== 'all' && p.style !== activeStyleFilter) return false;
        if (searchQuery) {
            if (searchQuery.startsWith('#')) {
                const tag = searchQuery.substring(1).toLowerCase();
                const hasTag = (p.tags || []).some(t => t.toLowerCase().includes(tag));
                if (!hasTag) return false;
            } else {
                const content = (p.text + (p.explanation || "") + (p.schoolName || "") + (p.workbookName || "")).toLowerCase();
                if (!content.includes(searchQuery)) return false;
            }
        }
        // 非公開（isPrivate）または公開設定が public でない場合は、投稿者本人以外には表示しない
        const isOwnPost = currentUser && p.authorId === currentUser.uid;
        if (!isOwnPost) {
            if (p.isPrivate === true || (p.visibility && p.visibility !== 'public')) return false;
        }

        if (searchQNum && String(p.questionNumber) !== String(searchQNum)) return false;
        if (searchPageNum && String(p.pageNumber) !== String(searchPageNum)) return false;
        if (!isGlobalMode) { const pl = p.authorLang ? p.authorLang.slice(0, 2) : 'ja'; if (pl !== myLang) return false; }
        return true;
    });
    filtered.sort((a, b) => {
        if (currentSortBy === 'timestamp') { return currentSortOrder === 'desc' ? (b.timestamp?.seconds || 0) - (a.timestamp?.seconds || 0) : (a.timestamp?.seconds || 0) - (b.timestamp?.seconds || 0); }
        else if (currentSortBy === 'deviation') { const dA = parseInt(a.deviationValue) || 50, dB = parseInt(b.deviationValue) || 50; return currentSortOrder === 'desc' ? dB - dA : dA - dB; }
        else { const scoreA = (a.likes || 0) + ((a.adminRank || 5) - 5) * 30, scoreB = (b.likes || 0) + ((b.adminRank || 5) - 5) * 30; return scoreB - scoreA; }
    });
    container.innerHTML = filtered.length ? '' : '<div class="text-center py-10 text-gray-400 text-sm">投稿が見つかりません。</div>';
    filtered.forEach(post => container.appendChild(createPostCard(post)));
    try { renderMathInElement(container, { delimiters: [{ left: '$', right: '$', display: false }] }); } catch(e) {}
}
 
function createPostCard(post) {
    const div = document.createElement('div');
    div.className = "bg-white p-4 rounded-xl shadow-sm border border-gray-100 hover:shadow-md transition-shadow cursor-pointer group";
    div.onclick = () => openDetail(post.id);
    const verifiedBadge = post.isAdmin ? `<i class="fa-solid fa-circle-check text-blue-500 ml-1"></i>` : '';
    const moderationBtn = isAdmin ? `<button onclick="event.stopPropagation(); openModerationModal('${post.authorId}', '${post.authorName}')" class="text-yellow-500 hover:text-yellow-600 text-xs ml-1"><i class="fa-solid fa-triangle-exclamation"></i></button>` : '';
    const devVal = post.difficultyLevel === 'none' ? 0 : (parseInt(post.deviationValue) || 50);
    const diffColor = devVal === 0 ? 'text-gray-400' : (devVal <= 45 ? 'text-green-600' : (devVal >= 56 ? 'text-red-600' : 'text-blue-600'));
    const devDisplay = devVal === 0 ? '∅' : `SS${devVal}`;
    const images = post.images || [];
    const thumbs = images.length ? `<div class="flex gap-2 mt-2 overflow-hidden">${images.slice(0, 4).map(img => { const src = typeof img === 'string' ? img : img.src; return `<div class="w-16 h-16 rounded-lg bg-gray-100 bg-cover bg-center border border-gray-100 shrink-0" style="background-image: url('${src}')"></div>`; }).join('')}${images.length > 4 ? `<div class="w-16 h-16 rounded-lg bg-gray-100 flex items-center justify-center text-xs font-bold text-gray-500 border border-gray-100">+${images.length - 4}</div>` : ''}</div>` : '';
    const hashtagsDisplay = renderHashtagBadges(post.tags || [], true);
    let plainEx = (post.explanation || '').replace(/<[^>]*>/g, '').replace(/\{\{image:\d+(?::size:\d+)?\}\}/g, ' [画像] ').replace(/\{\{▲[^}]+\}\}/g, ' [開閉] ').replace(/\{\{page\d+\}\}/g, '').replace(/\{\{見出し[:|][^}]+\}\}/g, '').replace(/\{\{icon[\s\S]*?\}\}/g, ' [会話] ');
    div.innerHTML = `
        <div class="flex items-center gap-2 mb-2">
            <div onclick="event.stopPropagation(); openProfileModal('${post.authorId}')" class="w-6 h-6 rounded-full bg-gray-200 flex items-center justify-center text-xs text-gray-600 font-bold overflow-hidden cursor-pointer hover:bg-gray-300">${escHtml(post.authorName?.[0] || '?')}</div>
            <span onclick="event.stopPropagation(); openProfileModal('${post.authorId}')" class="text-xs font-bold text-gray-700 flex items-center cursor-pointer hover:text-orange-600">${escHtml(post.authorName)} ${verifiedBadge}</span>
            ${moderationBtn}
            <span class="text-[10px] bg-gray-50 border px-1 rounded text-gray-400">${getFlagEmoji(post.authorRegion)}</span>
            <span class="text-[10px] text-gray-400">${formatDate(post.timestamp)}</span>
            <span class="cat-badge ${post.category === 'elementary' ? 'cat-elem' : post.category === 'junior' ? 'cat-junior' : post.category === 'high' ? 'cat-high' : 'cat-univ'}">${post.category}</span>
            <span class="text-[10px] font-bold ${diffColor} border border-current px-1 rounded ml-1">${devDisplay}</span>
            <span class="text-[10px] px-2 py-0.5 rounded-full ${post.style === 'note' ? 'style-note' : 'style-discuss'} ml-auto">${post.style === 'note' ? '<i class="fa-solid fa-file-pen"></i>' : '<i class="fa-solid fa-comments"></i>'}</span>
        </div>
        <h3 class="font-bold text-blue-900 text-base mb-1 line-clamp-1 group-hover:text-orange-600 transition-colors">
            ${post.postType === 'past_exam' ? '<span class="text-[10px] bg-teal-100 text-teal-700 px-2 py-0.5 rounded font-bold mr-1">過去問</span>' : post.postType === 'workbook' ? '<span class="text-[10px] bg-blue-100 text-blue-700 px-2 py-0.5 rounded font-bold mr-1">問題集</span>' : ''}
            ${post.text}
        </h3>
        ${hashtagsDisplay ? `<div class="mb-2 flex flex-wrap gap-1">${hashtagsDisplay}</div>` : ''}
        ${post.workbookName ? `<div class="text-[10px] text-gray-500 mb-1 font-bold"><i class="fa-solid fa-book"></i> ${escHtml(post.workbookName)}</div>` : ''}
        ${plainEx ? `<div class="text-xs text-gray-500 line-clamp-2">${plainEx}</div>` : ''}
        ${thumbs}
        <div class="flex items-center gap-3 mt-3 pt-2 border-t border-gray-50 text-xs text-gray-400">
            <button id="like-btn-${post.id}" onclick="event.stopPropagation(); likePost('${post.id}')" class="flex items-center gap-1 hover:text-pink-500 transition-colors ${localStorage.getItem('liked_' + post.id) === 'true' ? 'text-pink-500' : ''} ${isGuestMode ? 'opacity-50 cursor-not-allowed' : ''}">
                <i class="${localStorage.getItem('liked_' + post.id) === 'true' ? 'fa-solid' : 'fa-regular'} fa-heart"></i> <span id="like-count-${post.id}">${post.likes || 0}</span>
            </button>
            <span class="ml-auto text-orange-400 font-bold group-hover:underline">詳しく見る</span>
        </div>`;
    return div;
}
 
function renderDetailView(post) {
    const container = document.getElementById('detail-content');
    const imagesSrc = (post.images || []).map(img => typeof img === 'string' ? img : img.src);
    const { content: processedExplanation, unusedIndices, pages } = processTextWithImages(post.explanation, imagesSrc, post.iconFolders || [], post.iconSettings || { showBubble: true, showName: true });
    const verifiedBadge = post.isAdmin ? `<i class="fa-solid fa-circle-check text-blue-500 ml-1"></i>` : '';
    const moderationBtn = isAdmin ? `<button onclick="openModerationModal('${post.authorId}', '${post.authorName}')" class="text-yellow-500 hover:text-yellow-600 text-sm"><i class="fa-solid fa-triangle-exclamation"></i></button>` : '';
    const editedBadge = post.isEdited && post.editedAt ? `<div class="text-xs text-gray-400 bg-gray-50 px-3 py-1 rounded mb-2 flex items-center gap-2"><i class="fa-solid fa-pencil"></i> 編集済み (${formatDate(post.editedAt)})</div>` : '';
    let adminControls = '';
    if (isAdmin) {
        const r = post.adminRank || 5;
        adminControls = `<div class="mt-6 p-4 bg-red-50 border border-red-100 rounded-xl"><h4 class="text-xs font-bold text-red-800 mb-2"><i class="fa-solid fa-shield-halved"></i> 管理者メニュー</h4><div class="mb-3"><label class="block text-[10px] font-bold text-gray-500 mb-1">ランク (現在: ${r})</label><div class="flex items-center gap-2"><input type="range" min="1" max="10" value="${r}" step="1" onchange="updatePostRank('${post.id}', this.value)" class="w-full accent-red-500 h-2 bg-red-200 rounded-lg appearance-none cursor-pointer"><span class="text-xs font-bold w-6 text-center">${r}</span></div></div><button onclick="deletePost('${post.id}')" class="w-full py-2 bg-white border border-red-300 text-red-600 rounded-lg text-xs font-bold hover:bg-red-600 hover:text-white transition-colors shadow-sm"><i class="fa-solid fa-trash"></i> 削除</button></div>`;
    }
    const hashtagsDisplay = (post.tags && post.tags.length > 0) ? `<div class="mb-4 flex flex-wrap gap-2">${renderHashtagBadges(post.tags, true)}</div>` : '';
    const hasPages = pages && pages.length > 1;
    const currentPageContent = hasPages ? pages[currentPage] : processedExplanation;
    container.innerHTML = `
        <div class="mb-6">
            ${editedBadge}
            <div class="flex items-center gap-3 mb-4">
                <div onclick="openProfileModal('${post.authorId}')" class="w-10 h-10 rounded-full bg-gray-200 flex items-center justify-center text-gray-600 font-bold text-lg cursor-pointer hover:bg-gray-300">${escHtml(post.authorName?.[0] || '?')}</div>
                <div>
                    <div onclick="openProfileModal('${post.authorId}')" class="font-bold text-gray-800 text-sm flex items-center gap-2 cursor-pointer hover:text-orange-600">${escHtml(post.authorName)} ${verifiedBadge} ${moderationBtn}</div>
                    <div class="text-xs text-gray-400 flex items-center gap-2"><span>${formatDate(post.timestamp)}</span><span class="bg-gray-100 px-2 py-0.5 rounded-full font-bold">${post.category}</span></div>
                </div>
                <span class="ml-auto text-xs px-3 py-1 rounded-full ${post.style === 'note' ? 'style-note' : 'style-discuss'}">${post.style === 'note' ? '解説' : '議論'}</span>
            </div>
            <h1 class="text-xl font-bold text-blue-900 mb-4 leading-relaxed border-b border-gray-100 pb-2">${escHtml(post.text)}</h1>
            ${hashtagsDisplay}
            <div id="detail-content-text" class="text-gray-800 leading-loose text-base whitespace-pre-wrap mb-4 font-normal">${currentPageContent}</div>
            ${hasPages ? `
                <div class="page-navigation">
                    <button class="page-nav-btn" ${currentPage === 0 ? 'disabled' : ''} onclick="changePage(${currentPage - 1})"><i class="fa-solid fa-chevron-left"></i></button>
                    <div class="page-indicator">${currentPage + 1} / ${pages.length}</div>
                    <button class="page-nav-btn" ${currentPage === pages.length - 1 ? 'disabled' : ''} onclick="changePage(${currentPage + 1})"><i class="fa-solid fa-chevron-right"></i></button>
                </div>
            ` : ''}
            ${imagesSrc && unusedIndices.length && currentPage === 0 ? `<div class="mt-4 pt-4 border-t border-gray-100"><p class="text-xs text-gray-400 mb-2">添付画像</p><div class="grid grid-cols-2 gap-2">${unusedIndices.map(i => `<img src="${imagesSrc[i]}" onclick="openImageModal('${imagesSrc[i]}')" class="w-full h-40 object-cover rounded-lg border border-gray-100 cursor-zoom-in">`).join('')}</div></div>` : ''}
            ${adminControls}
            
            ${(hasPages && currentPage === pages.length - 1) || !hasPages ? `
            <div class="mt-10 p-5 bg-orange-50/50 rounded-2xl border border-orange-100 flex gap-4 items-start shadow-sm">
                <div onclick="openProfileModal('${post.authorId}')" class="w-14 h-14 shrink-0 rounded-full bg-gradient-to-br from-orange-200 to-orange-300 flex items-center justify-center text-orange-800 font-bold text-2xl cursor-pointer hover:scale-105 transition-transform shadow-sm">${post.authorName?.[0] || '?'}</div>
                <div class="flex-1">
                    <h4 onclick="openProfileModal('${post.authorId}')" class="font-bold text-gray-800 cursor-pointer hover:text-orange-600 text-base">${escHtml(post.authorName)} ${verifiedBadge}</h4>
                    <p id="detail-author-bio" class="text-sm text-gray-600 mt-2 whitespace-pre-wrap leading-relaxed">読み込み中...</p>
                </div>
            </div>
            
            <div id="detail-actions-area" class="flex items-center gap-4 mt-8 pt-4 border-t border-gray-100 no-print">
                <button id="detail-like-btn" onclick="likePost('${post.id}')" class="flex items-center gap-2 px-4 py-2 rounded-full ${localStorage.getItem('liked_' + post.id) === 'true' ? 'bg-pink-100 text-pink-600' : 'bg-gray-100 text-gray-500'} hover:bg-pink-50 transition-colors text-sm font-bold ${isGuestMode ? 'opacity-50 cursor-not-allowed' : ''}">
                    <i class="${localStorage.getItem('liked_' + post.id) === 'true' ? 'fa-solid' : 'fa-regular'} fa-heart"></i>
                    <span id="detail-like-count">${post.likes || 0}</span> <span>いいね</span>
                </button>
                ${!isGuestMode ? `<button onclick="openReportModal('post', '${post.id}')" class="flex items-center gap-2 px-4 py-2 rounded-full bg-red-50 text-red-500 hover:bg-red-100 transition-colors text-sm font-bold ml-auto"><i class="fa-solid fa-flag"></i> 通報する</button>` : ''}
            </div>
            ` : ''}
        </div>
        ${(hasPages && currentPage === pages.length - 1) || !hasPages ? `
        <div id="detail-answers-section" class="mt-8 bg-gray-50 rounded-xl p-4 no-print">
            <div class="flex justify-between items-center mb-4 border-b border-gray-200 pb-2"><h3 class="font-bold text-gray-500 text-sm">コメント</h3></div>
            <div id="detail-answers-container" class="space-y-4 mb-4"><div class="text-center py-4 text-gray-400 text-xs">コメント読み込み中...</div></div>
            <div id="private-chat-container" class="space-y-4 mb-4"></div>
            <div class="mt-4 pt-4 border-t border-gray-200">
                ${isGuestMode ? '<div class="text-center text-gray-400 text-xs py-2">※ ゲストモードではコメントできません</div>' :
                `<textarea id="comment-input" rows="2" placeholder="コメントを入力... (@ai でAIと会話)" class="w-full p-3 rounded-lg bg-white border border-gray-300 focus:ring-2 focus:ring-orange-200 outline-none text-sm mb-2"></textarea>
                <div class="flex justify-end"><button onclick="submitAnswer('${post.id}')" class="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-bold shadow hover:bg-blue-700 transition-colors"><i class="fa-regular fa-paper-plane"></i> 送信</button></div>`}
            </div>
        </div>
        ` : ''}
    `;
    container.querySelectorAll('.collapsible-header').forEach(header => {
        header.addEventListener('click', function() {
            this.nextElementSibling.classList.toggle('open'); this.querySelector('.collapsible-icon').classList.toggle('open');
        });
    });
    try { renderMathInElement(container, { delimiters: [{ left: '$', right: '$', display: false }] }); } catch(e) {}
}
 
window.changePage = (newPage) => { currentPage = newPage; const post = allPostsCache.find(p => p.id === currentDetailPostId); if (post) { renderDetailView(post); document.getElementById('detail-view').scrollTo({ top: 0, behavior: 'smooth' }); } };
 
const initTimelineListener = () => {
    if (timelineUnsubscribe) timelineUnsubscribe();
    const q = query(collection(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'problems'), orderBy('timestamp', 'desc'), limit(50));
    timelineUnsubscribe = onSnapshot(q, 
        (s) => { allPostsCache = s.docs.map(d => ({ id: d.id, ...d.data() })); renderTimeline(); },
        (err) => { 
            console.error("タイムライン取得エラー:", err);
            showToast("タイムライン取得エラー: " + err.message, "error"); // ★ エラー原因を検証可能に
            if (err.code === 'permission-denied') {
                document.getElementById('timeline').innerHTML = '<div class="text-center py-10 text-gray-500 text-sm">セッションが切れました。またはアクセス権限がありません。<br><button onclick="window.handleUserNameClick()" class="mt-4 px-4 py-2 bg-orange-500 text-white rounded font-bold">ログインし直す</button></div>';
            }
        }
    );
};
const initSystemListener = () => {
    onSnapshot(doc(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'system', 'downtime'), (s) => { scheduledDowntime = s.exists() ? s.data().scheduledAt : null; updateDowntimeUI(); });
    setInterval(updateDowntimeUI, 1000);
};
 
window.openDetail = async (id) => {
    if (!id) return;
    currentDetailPostId = id; currentPage = 0; pageBreakCounter = 1;
    
    let post = allPostsCache.find(p => p.id === id);
    
    // キャッシュにない場合は直接取得を試みる（ディープリンク対策）
    if (!post) {
        try {
            const docSnap = await getDoc(doc(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'problems', id));
            if (docSnap.exists()) {
                post = { id: docSnap.id, ...docSnap.data() };
            }
        } catch (e) {
            window.showToast("記事の取得に失敗しました", "error");
        }
    }

    if (post) {
        const dv = document.getElementById('detail-view');
        dv.classList.remove('hidden'); 
        dv.style.display = 'block'; // 強制表示
        dv.scrollTop = 0;
        renderDetailView(post);
        requestAnimationFrame(() => { dv.scrollTop = 0; });
        const loginBtn = document.getElementById('detail-login-btn'); if (loginBtn) { loginBtn.classList.toggle('hidden', !isGuestMode); }
        window.history.pushState({ path: '?post=' + id }, '', window.location.pathname + '?post=' + id);
        updatePageSEO(post);
        getDoc(doc(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'users', post.authorId)).then(uDoc => {
            const bioEl = document.getElementById('detail-author-bio');
            if(bioEl) bioEl.textContent = (uDoc.exists() && uDoc.data().bio) ? uDoc.data().bio : "自己紹介はまだありません。";
        }).catch(err => {
            console.error("プロフィール読み込みエラー:", err);
            showToast("プロフィール読込エラー: " + err.message, "error"); // ★ エラー原因を検証可能に
        });
        if (currentDetailUnsubscribe) currentDetailUnsubscribe();
        const q = query(collection(db, 'artifacts', APP_ROOM_ID, 'public', 'data', `comments_${id}`), orderBy('timestamp', 'desc'), limit(50));
        currentDetailUnsubscribe = onSnapshot(q, 
            (s) => { allCommentsCache = s.docs.map(d => ({ id: d.id, ...d.data() })); renderComments(); },
            (err) => { 
                console.error("コメント取得エラー:", err); 
                showToast("コメント取得エラー: " + err.message, "error"); // ★ エラー原因を検証可能に
            }
        );
    } else {
        showToast("投稿データが見つかりません。再読み込みしてください。", "error");
    }
};
window.closeDetail = () => {
    document.getElementById('detail-view').classList.add('hidden');
    if (currentDetailUnsubscribe) currentDetailUnsubscribe();
    currentDetailPostId = null; currentPage = 0; pageBreakCounter = 1;
    if (window.history.length > 1 && document.referrer.includes(window.location.host)) { window.history.back(); }
    else { window.history.replaceState({}, '', window.location.pathname); document.getElementById('app-screen').classList.remove('hidden'); }
    updatePageSEO();
};
 
window.openPostForm = (isEditMode = false) => {
    if (isGuestMode) { showLoginRequired('投稿するにはログインが必要です'); return; }
    document.getElementById('app-screen').classList.add('hidden');
    document.getElementById('post-form-screen').classList.remove('hidden');
    window.history.pushState({ path: '?edit=true' }, '', '?edit=true');
    if (!isEditMode) { document.getElementById('edit-post-id').value = ''; loadDraft(); loadIconFoldersFromFirestore(); }
};
window.closePostForm = () => {
    // プレビューモードをリセット
    if (isPreviewMode) {
        isPreviewMode = false;
        const wrapper = document.getElementById('editor-slide-wrapper');
        const btn = document.getElementById('preview-toggle-btn');
        const toolbar = document.getElementById('editor-toolbar');
        if (wrapper) wrapper.style.transform = 'translateX(0)';
        if (btn) btn.innerHTML = '<i class="fa-solid fa-play text-orange-500" style="font-size:0.65rem;"></i> プレビュー';
        if (toolbar) toolbar.classList.remove('hidden');
    }
    document.getElementById('post-form-screen').classList.add('hidden');
    document.getElementById('app-screen').classList.remove('hidden');
    document.getElementById('image-panel').classList.add('translate-y-full');
    if(window.location.pathname === '/article') { window.history.back(); }
};
 
window.openPostSettings = () => { document.getElementById('post-settings-modal').classList.remove('hidden'); };
window.closePostSettings = () => { document.getElementById('post-settings-modal').classList.add('hidden'); };
window.toggleImagePanel = () => { const panel = document.getElementById('image-panel'); panel.classList.toggle('translate-y-full'); };
 
const loadDraft = () => {
    const d = JSON.parse(localStorage.getItem('studyOrange_draft') || '{}');
    if (d.title) document.getElementById('problem-text').value = d.title;
    if (d.body) document.getElementById('explanation-text').innerHTML = d.body;
    if (d.mode) switchPostMode(d.mode);
    if (d.images) { selectedImages = d.images; renderImagePreviews(); }
    if (d.tags) { postHashtags = d.tags; renderHashtagListForm(); }
    if (d.iconFolders) { postIconFolders = d.iconFolders; }
    if (d.iconSettings) { postIconSettings = d.iconSettings; document.getElementById('icon-setting-bubble').checked = d.iconSettings.showBubble; document.getElementById('icon-setting-name').checked = d.iconSettings.showName; }
    renderToolbarIconBadges();
};
const clearDraft = () => {
    localStorage.removeItem('studyOrange_draft'); document.getElementById('post-form').reset();
    document.getElementById('explanation-text').innerHTML = ''; document.getElementById('problem-text').value = ''; document.getElementById('edit-post-id').value = '';
    selectedImages = []; pageBreakCounter = 1; postHashtags = []; postIconFolders = []; postIconSettings = { showBubble: true, showName: true }; isPreviewMode = false;
    renderHashtagListForm(); renderImagePreviews(); renderToolbarIconBadges();
};
 
window.switchPostMode = (m) => {
    currentPostMode = m;
    ['normal', 'workbook', 'past_exam'].forEach(mode => { const btn = document.getElementById(`tab-${mode}`); if (btn) btn.className = m === mode ? 'flex-1 py-1.5 rounded text-xs font-bold transition-all bg-white text-orange-600 shadow-sm' : 'flex-1 py-1.5 rounded text-xs font-bold transition-all text-gray-500 hover:bg-gray-50'; });
    document.getElementById('mode-fields-past_exam').classList.toggle('hidden', m !== 'past_exam'); document.getElementById('mode-fields-workbook').classList.toggle('hidden', m !== 'workbook'); saveDraft();
};
window.handleDifficultyChange = (v) => {
    document.getElementById('custom-deviation-area').classList.toggle('hidden', v !== 'custom');
    const devMap = { basic: 30, normal: 50, advanced: 55, hard: 65, none: 0, custom: 50 }; const devValue = devMap[v] || 50;
    document.getElementById('deviation-slider').value = devValue; document.getElementById('slider-value-display').textContent = devValue;
    document.getElementById('deviation-display-label').textContent = v === 'none' ? 'レベル: なし' : `偏差値: ${devValue}`; saveDraft();
};
window.updateDeviationFromSlider = (v) => { document.getElementById('slider-value-display').textContent = v; document.getElementById('deviation-display-label').textContent = `偏差値: ${v}`; saveDraft(); };
window.saveDraft = () => {
    try {
        localStorage.setItem('studyOrange_draft', JSON.stringify({ title: document.getElementById('problem-text').value, body: document.getElementById('explanation-text').innerHTML, mode: currentPostMode, images: selectedImages, tags: postHashtags, iconFolders: postIconFolders, iconSettings: postIconSettings }));
        document.getElementById('save-status').textContent = '保存済'; setTimeout(() => { const s = document.getElementById('save-status'); if(s) s.textContent = '自動保存中'; }, 2000);
    } catch(e) {}
};
// ★ ログインモーダルを閉じる
window.closeLoginScreen = () => {
    const screen = document.getElementById('login-method-screen');
    screen.classList.add('hidden');
    screen.classList.remove('flex');
    document.getElementById('app-screen').classList.remove('hidden');
    if (window.location.search.includes('login=')) {
        window.history.replaceState({}, '', '/');
    }
};

// ★ ユーザードロップダウン
window.closeUserDropdown = () => {
    const dd = document.getElementById('user-dropdown');
    if (dd) dd.classList.add('hidden');
};
document.addEventListener('click', (e) => {
    const dd = document.getElementById('user-dropdown');
    if (dd && !dd.classList.contains('hidden') &&
        !e.target.closest('#user-dropdown') && !e.target.closest('#current-user-name')) {
        dd.classList.add('hidden');
    }
});

// ★ handleUserNameClick: ログイン済みはドロップダウン、ゲストはログイン画面
window.handleUserNameClick = () => {
    try {
        if (isGuestMode) {
            const screen = document.getElementById('login-method-screen');
            const appScreen = document.getElementById('app-screen');
            if (!screen || !appScreen) return;
            
            window.history.pushState({}, '', '/?login=1');
            appScreen.classList.add('hidden');
            appScreen.style.display = 'none';
            screen.classList.remove('hidden');
            screen.classList.add('flex');
            screen.style.display = 'flex';
        } else {
            const dd = document.getElementById('user-dropdown');
            if (dd) dd.classList.toggle('hidden');
        }
    } catch (e) {
        showToast("ログイン画面表示エラー: " + e.message, "error");
    }
};

// ★ アカウント管理ページ
window.openAccountPage = async () => {
    window.history.pushState({}, '', '?page=account');
    const page = document.getElementById('account-page');
    page.classList.remove('hidden'); page.classList.add('flex');
    if (!currentUser) return;
    try {
        const uDoc = await getDoc(doc(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'users', currentUser.uid));
        const data = uDoc.exists() ? uDoc.data() : {};
        document.getElementById('account-bio-input').value = data.bio || '';
        document.getElementById('account-bio-counter').textContent = (data.bio || '').length + ' / 300';
        const lastChange = data.lastNameChange ? data.lastNameChange.toDate() : null;
        const canChange = !lastChange || (new Date() - lastChange) > 30 * 24 * 60 * 60 * 1000;
        const warn = document.getElementById('account-name-warning');
        if (canChange) {
            warn.textContent = '月に1回まで変更できます。'; warn.className = 'text-xs text-gray-400 mb-3';
            document.getElementById('account-name-input').disabled = false;
        } else {
            const nd = new Date(lastChange.getTime() + 30 * 24 * 60 * 60 * 1000);
            warn.textContent = `次回変更可能日: ${nd.toLocaleDateString()}`; warn.className = 'text-xs text-red-500 mb-3 font-bold';
            document.getElementById('account-name-input').disabled = true;
        }
        const hist = data.nameHistory || [];
        document.getElementById('account-name-history').innerHTML = hist.length === 0
            ? '<p class="text-gray-300">履歴なし</p>'
            : hist.slice(0, 5).map(h => `<div class="flex justify-between py-1 border-b border-gray-50"><span class="font-bold">${h.name}</span><span class="text-gray-400">${h.timestamp ? h.timestamp.toDate().toLocaleString() : '日付不明'}</span></div>`).join('');
    } catch(e) {}
};
window.closeAccountPage = () => {
    document.getElementById('account-page').classList.add('hidden');
    document.getElementById('account-page').classList.remove('flex');
    if (window.location.search.includes('page=account')) window.history.back();
};
window.changeUserNameFromAccount = async () => {
    const newName = document.getElementById('account-name-input').value.trim();
    if (!newName || newName.length > 12) { showToast('名前は1〜12文字で入力してください', 'error'); return; }
    const btn = document.querySelector('#account-page button[onclick="changeUserNameFromAccount()"]');
    if (btn) { btn.disabled = true; btn.textContent = '変更中...'; }
    try {
        const userRef = doc(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'users', currentUser.uid);
        const uDoc = await getDoc(userRef); const uData = uDoc.exists() ? uDoc.data() : {};
        const lastChange = uData.lastNameChange ? uData.lastNameChange.toDate() : null;
        if (lastChange && (new Date() - lastChange) <= 30 * 24 * 60 * 60 * 1000) { showToast('名前変更は月に1回までです', 'error'); return; }
        showToast('名前と投稿を更新中...', 'info');
        const postsQ = query(collection(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'problems'), where('authorId', '==', currentUser.uid));
        const postsSnap = await getDocs(postsQ);
        const ups = [];
        postsSnap.forEach(d => ups.push(updateDoc(d.ref, { authorName: newName })));
        for (const p of allPostsCache) {
            const cq = query(collection(db, 'artifacts', APP_ROOM_ID, 'public', 'data', `comments_${p.id}`), where('authorId', '==', currentUser.uid));
            const cs = await getDocs(cq); cs.forEach(d => ups.push(updateDoc(d.ref, { authorName: newName })));
        }
        await Promise.all(ups);
        const hist = uData.nameHistory || []; hist.unshift({ name: currentUser.displayName, timestamp: Timestamp.now() });
        await updateProfile(currentUser, { displayName: newName });
        await setDoc(userRef, { displayName: newName, lastNameChange: serverTimestamp(), nameHistory: hist.slice(0, 5) }, { merge: true });
        try { localStorage.setItem('studyOrange_cachedUser', JSON.stringify({ uid: currentUser.uid, displayName: newName })); } catch(e) {}
        document.getElementById('current-user-name').textContent = newName;
        document.getElementById('account-name-input').value = '';
        showToast('名前を変更しました', 'success'); openAccountPage();
    } catch(e) { showToast('変更失敗: ' + e.message, 'error'); }
    finally { if (btn) { btn.disabled = false; btn.textContent = '変更'; } }
};
window.saveAccountBio = async () => {
    const bio = document.getElementById('account-bio-input').value.trim();
    if (bio.length > 300) { showToast('300文字以内で入力してください', 'error'); return; }
    try { await updateDoc(doc(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'users', currentUser.uid), { bio }); showToast('自己紹介を保存しました', 'success'); } catch(e) { showToast('保存失敗', 'error'); }
};

// ★ 自分の記事ページ
let myArticleSortBy = 'timestamp', myArticleOrder = 'desc';
window.openMyArticlePage = () => {
    window.history.pushState({}, '', '?page=myarticle');
    const page = document.getElementById('myarticle-page');
    page.classList.remove('hidden'); page.classList.add('flex');
    renderMyArticleList();
};
window.closeMyArticlePage = () => {
    document.getElementById('myarticle-page').classList.add('hidden');
    document.getElementById('myarticle-page').classList.remove('flex');
    if (window.location.search.includes('page=myarticle')) window.history.back();
};
window.setMyArticleSort = (s) => {
    myArticleSortBy = s;
    document.getElementById('ma-sort-time').className = s === 'timestamp' ? 'px-3 py-1.5 rounded-lg text-xs font-bold bg-white text-orange-600 shadow-sm' : 'px-3 py-1.5 rounded-lg text-xs font-bold text-gray-500 hover:bg-gray-200';
    document.getElementById('ma-sort-likes').className = s === 'likes' ? 'px-3 py-1.5 rounded-lg text-xs font-bold bg-white text-orange-600 shadow-sm' : 'px-3 py-1.5 rounded-lg text-xs font-bold text-gray-500 hover:bg-gray-200';
    renderMyArticleList();
};
window.setMyArticleOrder = (o) => {
    myArticleOrder = o;
    document.getElementById('ma-order-desc').className = o === 'desc' ? 'px-3 py-1.5 rounded-lg text-xs font-bold bg-white text-orange-600 shadow-sm' : 'px-3 py-1.5 rounded-lg text-xs font-bold text-gray-500 hover:bg-gray-200';
    document.getElementById('ma-order-asc').className = o === 'asc' ? 'px-3 py-1.5 rounded-lg text-xs font-bold bg-white text-orange-600 shadow-sm' : 'px-3 py-1.5 rounded-lg text-xs font-bold text-gray-500 hover:bg-gray-200';
    renderMyArticleList();
};
function renderMyArticleList() {
    const uid = currentUser ? currentUser.uid : null;
    let posts = allPostsCache.filter(p => p.authorId === uid);
    posts.sort((a, b) => {
        const va = myArticleSortBy === 'likes' ? (a.likes || 0) : (a.timestamp?.seconds || 0);
        const vb = myArticleSortBy === 'likes' ? (b.likes || 0) : (b.timestamp?.seconds || 0);
        return myArticleOrder === 'desc' ? vb - va : va - vb;
    });
    const c = document.getElementById('myarticle-list');
    if (!posts.length) { c.innerHTML = '<div class="text-center py-12 text-gray-400 text-sm"><i class="fa-solid fa-pen-to-square text-3xl mb-3 text-gray-200 block"></i>投稿がありません</div>'; return; }
    c.innerHTML = posts.map(p => `<div class="bg-white border border-gray-100 rounded-xl p-4 shadow-sm hover:shadow-md transition-shadow cursor-pointer" onclick="closeMyArticlePage(); openDetail('${p.id}')"><h3 class="font-bold text-blue-900 text-sm mb-2 line-clamp-2">${p.text}</h3><div class="flex items-center gap-3 text-xs text-gray-400"><span>${formatDate(p.timestamp)}</span><span class="flex items-center gap-1"><i class="fa-solid fa-heart text-pink-400"></i>${p.likes || 0}</span><span class="ml-auto px-2 py-0.5 rounded-full ${p.style === 'note' ? 'style-note' : 'style-discuss'}">${p.style === 'note' ? '解説' : '議論'}</span></div></div>`).join('');
}

// ★ いいねした投稿ページ
let likeSortBy = 'timestamp', likeOrder = 'desc';
window.openLikePage = () => {
    window.history.pushState({}, '', '?page=like');
    const page = document.getElementById('like-page');
    page.classList.remove('hidden'); page.classList.add('flex');
    renderLikeList();
};
window.closeLikePage = () => {
    document.getElementById('like-page').classList.add('hidden');
    document.getElementById('like-page').classList.remove('flex');
    if (window.location.search.includes('page=like')) window.history.back();
};
window.setLikeSort = (s) => {
    likeSortBy = s;
    document.getElementById('lk-sort-time').className = s === 'timestamp' ? 'px-3 py-1.5 rounded-lg text-xs font-bold bg-white text-orange-600 shadow-sm' : 'px-3 py-1.5 rounded-lg text-xs font-bold text-gray-500 hover:bg-gray-200';
    document.getElementById('lk-sort-likes').className = s === 'likes' ? 'px-3 py-1.5 rounded-lg text-xs font-bold bg-white text-orange-600 shadow-sm' : 'px-3 py-1.5 rounded-lg text-xs font-bold text-gray-500 hover:bg-gray-200';
    renderLikeList();
};
window.setLikeOrder = (o) => {
    likeOrder = o;
    document.getElementById('lk-order-desc').className = o === 'desc' ? 'px-3 py-1.5 rounded-lg text-xs font-bold bg-white text-orange-600 shadow-sm' : 'px-3 py-1.5 rounded-lg text-xs font-bold text-gray-500 hover:bg-gray-200';
    document.getElementById('lk-order-asc').className = o === 'asc' ? 'px-3 py-1.5 rounded-lg text-xs font-bold bg-white text-orange-600 shadow-sm' : 'px-3 py-1.5 rounded-lg text-xs font-bold text-gray-500 hover:bg-gray-200';
    renderLikeList();
};
function renderLikeList() {
    let posts = allPostsCache.filter(p => localStorage.getItem(`liked_${p.id}`) === 'true');
    posts.sort((a, b) => {
        const va = likeSortBy === 'likes' ? (a.likes || 0) : (a.timestamp?.seconds || 0);
        const vb = likeSortBy === 'likes' ? (b.likes || 0) : (b.timestamp?.seconds || 0);
        return likeOrder === 'desc' ? vb - va : va - vb;
    });
    const c = document.getElementById('like-list');
    if (!posts.length) { c.innerHTML = '<div class="text-center py-12 text-gray-400 text-sm"><i class="fa-solid fa-heart text-3xl mb-3 text-gray-200 block"></i>いいねした投稿がありません</div>'; return; }
    c.innerHTML = posts.map(p => `<div class="bg-white border border-gray-100 rounded-xl p-4 shadow-sm hover:shadow-md transition-shadow cursor-pointer" onclick="closeLikePage(); openDetail('${p.id}')"><div class="flex items-center gap-2 mb-2"><div class="w-5 h-5 rounded-full bg-gray-200 flex items-center justify-center text-[10px] font-bold text-gray-600">${p.authorName?.[0] || '?'}</div><span class="text-xs font-bold text-gray-600">${p.authorName}</span><span class="text-[10px] text-gray-400 ml-auto">${formatDate(p.timestamp)}</span></div><h3 class="font-bold text-blue-900 text-sm mb-2 line-clamp-2">${p.text}</h3><div class="flex items-center gap-3 text-xs"><span class="flex items-center gap-1 text-pink-500 font-bold"><i class="fa-solid fa-heart"></i>${p.likes || 0}</span><span class="ml-auto px-2 py-0.5 rounded-full ${p.style === 'note' ? 'style-note' : 'style-discuss'}">${p.style === 'note' ? '解説' : '議論'}</span></div></div>`).join('');
}

// ★ ログイン必須モーダル
window.showLoginRequired = (msg = 'この機能を使うにはログインが必要です') => {
    document.getElementById('login-required-msg').textContent = msg;
    document.getElementById('login-required-modal').classList.remove('hidden');
};
window.closeLoginRequired = () => {
    document.getElementById('login-required-modal').classList.add('hidden');
};

// ★ プレビュー
let isPreviewMode = false;
window.togglePreviewMode = () => {
    isPreviewMode = !isPreviewMode;
    const wrapper = document.getElementById('editor-slide-wrapper');
    const btn = document.getElementById('preview-toggle-btn');
    const toolbar = document.getElementById('editor-toolbar');
    const imagePanel = document.getElementById('image-panel');
    if (isPreviewMode) {
        const title = document.getElementById('problem-text').value.trim() || '（タイトルなし）';
        const rawHtml = document.getElementById('explanation-text').innerHTML;
        const imagesSrc = selectedImages.map(img => img.src || img);
        const { content } = processTextWithImages(rawHtml, imagesSrc, postIconFolders, postIconSettings);
        const container = document.getElementById('preview-content');
        container.innerHTML = `<h1 class="text-xl font-bold text-blue-900 mb-4 pb-2 border-b border-gray-100">${title}</h1><div class="leading-loose whitespace-pre-wrap">${content}</div>`;
        container.querySelectorAll('.collapsible-header').forEach(h => {
            h.addEventListener('click', function() { this.nextElementSibling.classList.toggle('open'); this.querySelector('.collapsible-icon').classList.toggle('open'); });
        });
        try { renderMathInElement(container, { delimiters: [{ left: '$', right: '$', display: false }] }); } catch(e) {}
        wrapper.style.transform = 'translateX(-50%)';
        btn.innerHTML = '<i class="fa-solid fa-pencil text-orange-500" style="font-size:0.65rem;"></i> 編集';
        toolbar.classList.add('hidden');
        imagePanel.classList.add('translate-y-full');
        imagePanel.style.display = 'none';
    } else {
        wrapper.style.transform = 'translateX(0)';
        btn.innerHTML = '<i class="fa-solid fa-play text-orange-500" style="font-size:0.65rem;"></i> プレビュー';
        toolbar.classList.remove('hidden');
        imagePanel.style.display = '';
    }
};

// ★ 他人プロフィール全画面
let currentUProfileUid = null;
let currentUProfileTab = 'posts';

window.openUserProfilePage = async (uid) => {
    if (!uid) return;
    currentUProfileUid = uid;
    currentUProfileTab = 'posts';
    const page = document.getElementById('user-profile-page');
    page.classList.remove('hidden'); page.classList.add('flex');
    document.getElementById('uprofile-posts-list').classList.remove('hidden');
    document.getElementById('uprofile-likes-list').classList.add('hidden');
    document.getElementById('uprofile-tab-posts').className = 'flex-1 py-3 text-sm font-bold text-orange-600 border-b-2 border-orange-500';
    document.getElementById('uprofile-tab-likes').className = 'flex-1 py-3 text-sm font-bold text-gray-400 border-b-2 border-transparent';
    window.history.pushState({}, '', '?profile=' + uid);

    const localPosts = allPostsCache.filter(p => p.authorId === uid);
    const localName = localPosts[0]?.authorName || '...';
    document.getElementById('uprofile-header-name').textContent = localName;
    document.getElementById('uprofile-name').textContent = localName;
    document.getElementById('uprofile-avatar').textContent = (localName[0] || '?').toUpperCase();
    document.getElementById('uprofile-bio').textContent = '読み込み中...';
    renderUProfilePosts();

    try {
        const uDoc = await getDoc(doc(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'users', uid));
        const data = uDoc.exists() ? uDoc.data() : {};
        const name = data.displayName || localName;
        document.getElementById('uprofile-header-name').textContent = name;
        document.getElementById('uprofile-name').textContent = name;
        document.getElementById('uprofile-avatar').textContent = (name[0] || '?').toUpperCase();
        document.getElementById('uprofile-bio').textContent = data.bio || '自己紹介はまだありません。';
    } catch(e) {}
};

window.openUserProfileByUserId = async (uid) => {
    if (uid) await openUserProfilePage(uid);
};

window.closeUserProfilePage = () => {
    const page = document.getElementById('user-profile-page');
    page.classList.add('hidden'); page.classList.remove('flex');
    currentUProfileUid = null;
    if (window.location.search.includes('profile=')) {
        // ★ history.back() を使わず、URLだけ元に戻してdetailを再初期化
        if (currentDetailPostId) {
            // 投稿詳細を見ていた場合: コメントリスナーとbioを再起動
            
            window.history.replaceState({}, '', '?post=' + currentDetailPostId);
            reinitDetailView(currentDetailPostId);
        } else {
            window.history.replaceState({}, '', '/');
        }
    }
};

window.switchUProfileTab = (tab) => {
    currentUProfileTab = tab;
    const pBtn = document.getElementById('uprofile-tab-posts');
    const lBtn = document.getElementById('uprofile-tab-likes');
    const pList = document.getElementById('uprofile-posts-list');
    const lList = document.getElementById('uprofile-likes-list');
    if (tab === 'posts') {
        pBtn.className = 'flex-1 py-3 text-sm font-bold text-orange-600 border-b-2 border-orange-500';
        lBtn.className = 'flex-1 py-3 text-sm font-bold text-gray-400 border-b-2 border-transparent';
        pList.classList.remove('hidden'); lList.classList.add('hidden');
    } else {
        lBtn.className = 'flex-1 py-3 text-sm font-bold text-orange-600 border-b-2 border-orange-500';
        pBtn.className = 'flex-1 py-3 text-sm font-bold text-gray-400 border-b-2 border-transparent';
        lList.classList.remove('hidden'); pList.classList.add('hidden');
    }
    renderUProfilePosts();
};

function renderUProfilePosts() {
    if (currentUProfileTab === 'posts') {
        const posts = allPostsCache.filter(p => p.authorId === currentUProfileUid)
            .sort((a, b) => (b.timestamp?.seconds||0) - (a.timestamp?.seconds||0));
        const c = document.getElementById('uprofile-posts-list');
        if (!c) return;
        if (!posts.length) { c.innerHTML = '<div class="text-center py-12 text-gray-400 text-sm">投稿がありません</div>'; return; }
        c.innerHTML = posts.map(p => `<div class="bg-white border border-gray-100 rounded-xl p-4 shadow-sm hover:shadow-md transition-shadow cursor-pointer" onclick="closeUserProfilePage(); openDetail('${p.id}')"><h3 class="font-bold text-blue-900 text-sm mb-2 line-clamp-2">${escHtml(p.text)}</h3><div class="flex items-center gap-3 text-xs text-gray-400"><span>${formatDate(p.timestamp)}</span><span class="flex items-center gap-1"><i class="fa-solid fa-heart text-pink-400"></i>${p.likes||0}</span><span class="ml-auto px-2 py-0.5 rounded-full ${p.style==='note'?'style-note':'style-discuss'}">${p.style==='note'?'解説':'議論'}</span></div></div>`).join('');
    } else {
        const posts = allPostsCache.filter(p => localStorage.getItem('liked_'+p.id) === 'true' && p.authorId === currentUProfileUid)
            .sort((a, b) => (b.timestamp?.seconds||0) - (a.timestamp?.seconds||0));
        const c = document.getElementById('uprofile-likes-list');
        if (!c) return;
        if (!posts.length) { c.innerHTML = '<div class="text-center py-12 text-gray-400 text-sm">いいねした投稿がありません</div>'; return; }
        c.innerHTML = posts.map(p => `<div class="bg-white border border-gray-100 rounded-xl p-4 shadow-sm hover:shadow-md transition-shadow cursor-pointer" onclick="closeUserProfilePage(); openDetail('${p.id}')"><h3 class="font-bold text-blue-900 text-sm mb-2 line-clamp-2">${escHtml(p.text)}</h3><div class="flex items-center gap-3 text-xs text-gray-400"><span>${formatDate(p.timestamp)}</span><span class="flex items-center gap-1 text-pink-500 font-bold"><i class="fa-solid fa-heart"></i>${p.likes||0}</span></div></div>`).join('');
    }
}

// ★ openProfileModal を上書き: 自分→アカウント管理, 他人→全画面プロフィール
window.openProfileModal = async (uid = null) => {
    if (isGuestMode) {
        window.history.pushState({}, '', '/?login=1');
        const screen = document.getElementById('login-method-screen');
        screen.classList.remove('hidden'); screen.classList.add('flex');
        return;
    }
    const targetUid = uid || (currentUser ? currentUser.uid : null);
    if (!targetUid) return;
    const isOwn = targetUid === (currentUser ? currentUser.uid : null);
    if (isOwn) {
        openAccountPage();
    } else {
        openUserProfilePage(targetUid);
    }
};

// ★ プロフィールページから戻った時の詳細復元（history操作なし）
function reinitDetailView(id) {
    const post = allPostsCache.find(p => p.id === id);
    if (!post) return;
    // bio再読み込み
    getDoc(doc(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'users', post.authorId)).then(uDoc => {
        const bioEl = document.getElementById('detail-author-bio');
        if (bioEl) bioEl.textContent = (uDoc.exists() && uDoc.data().bio) ? uDoc.data().bio : '自己紹介はまだありません。';
    }).catch(err => {
        console.error("プロフィール読み込みエラー:", err);
    });
    // コメントリスナー再起動
    if (currentDetailUnsubscribe) currentDetailUnsubscribe();
    const q = query(collection(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'comments_' + id), orderBy('timestamp', 'desc'), limit(50));
    currentDetailUnsubscribe = onSnapshot(q, 
        (s) => {
            allCommentsCache = s.docs.map(d => ({ id: d.id, ...d.data() }));
            renderComments();
        },
        (err) => { console.error("コメント取得エラー:", err); }
    );
}

// ★ Enterキーでハイライトspanの継承を防ぐ
window.handleEditorKeydown = (e) => {
    if (e.key === 'Enter') {
        const selection = window.getSelection();
        if (!selection || selection.rangeCount === 0) return;
        const range = selection.getRangeAt(0);
        let node = range.startContainer;
        if (node.nodeType === 3) node = node.parentNode;
        const hl = node?.closest?.('[data-highlight]');
        if (!hl) return;

        // カーソルがハイライトspan内にある → Enterの前にspanの外へカーソルを出す
        e.preventDefault();

        // spanの直後にテキストノードを挿入してカーソルをそこへ
        const afterSpan = document.createTextNode('\u200B'); // ゼロ幅スペース（改行後すぐ削除）
        hl.parentNode.insertBefore(afterSpan, hl.nextSibling);
        const newRange = document.createRange();
        newRange.setStartAfter(hl);
        newRange.collapse(true);
        selection.removeAllRanges();
        selection.addRange(newRange);

        // ゼロ幅スペースをすぐ削除してから改行を挿入
        document.execCommand('delete', false, null);
        document.execCommand('insertParagraph', false, null);
        updatePageCountDisplay();
        saveDraft();
    }
};

window.execCmd = (c, v) => { document.execCommand(c, false, v); saveDraft(); };
window.printArticle = () => { window.print(); };
window.closeAiPreview = () => { document.getElementById('ai-preview-modal').classList.add('hidden'); };
window.confirmAiAction = () => { closeAiPreview(); };
window.applyFurigana = () => { showToast("ふりがな機能は開発中です", "info"); };

// ★ 新機能: ツールバー挿入関数
window.insertConTag = () => {
    const editor = document.getElementById('explanation-text');
    const tag = '{{CON|目次1,目次2,目次3}}';
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editor.contains(sel.anchorNode)) { sel.getRangeAt(0).insertNode(document.createTextNode(tag)); }
    else { editor.innerHTML += tag; }
    saveDraft(); showToast("目次タグを挿入しました", "success");
};
window.insertAnTag = () => {
    const editor = document.getElementById('explanation-text');
    const cur = editor.innerText || editor.textContent || '';
    let maxNum = 0;
    (cur.match(/\{\{AN(\d+)\}\}/g) || []).forEach(m => { const n = parseInt(m.match(/\d+/)[0]); if (n > maxNum) maxNum = n; });
    const tag = '{{AN' + (maxNum + 1) + '}}';
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editor.contains(sel.anchorNode)) { sel.getRangeAt(0).insertNode(document.createTextNode(tag)); }
    else { editor.innerHTML += tag; }
    saveDraft(); showToast('アンカー ' + tag + ' を挿入しました', "success");
};
window.insertChTag = () => {
    const editor = document.getElementById('explanation-text');
    const tag = '{{CH|ここにチェック内容を入力}}';
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editor.contains(sel.anchorNode)) { sel.getRangeAt(0).insertNode(document.createTextNode(tag)); }
    else { editor.innerHTML += tag; }
    saveDraft(); showToast("チェックボックスタグを挿入しました", "success");
};
window.insertPoTag = () => {
    const editor = document.getElementById('explanation-text');
    const tag = '{{PO|ここにポイントを入力}}';
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editor.contains(sel.anchorNode)) { sel.getRangeAt(0).insertNode(document.createTextNode(tag)); }
    else { editor.innerHTML += tag; }
    saveDraft(); showToast("ポイントタグを挿入しました", "success");
};
window.insertStTag = () => {
    const editor = document.getElementById('explanation-text');
    const tag = '{{ST|ステップ1の内容,ステップ2の内容,ステップ3の内容}}';
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editor.contains(sel.anchorNode)) { sel.getRangeAt(0).insertNode(document.createTextNode(tag)); }
    else { editor.innerHTML += tag; }
    saveDraft(); showToast("STEPタグを挿入しました", "success");
};
 
window.setDowntime = async () => {
    const v = document.getElementById('downtime-input').value; if (!v) { showToast("日時を選択してください", "error"); return; }
    try { await setDoc(doc(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'system', 'downtime'), { scheduledAt: Timestamp.fromDate(new Date(v)), updatedAt: serverTimestamp() }); showToast("ダウンタイムを設定しました", "success"); const adminEl = document.getElementById('downtime-status-admin'); if (adminEl) adminEl.textContent = `現在: ${new Date(v).toLocaleString('ja-JP')}`; } catch(e) { showToast("設定失敗: " + e.message, "error"); }
};
window.clearDowntime = async () => {
    try { await setDoc(doc(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'system', 'downtime'), { scheduledAt: null, updatedAt: serverTimestamp() }); showToast("ダウンタイムを解除しました", "success"); const adminEl = document.getElementById('downtime-status-admin'); if (adminEl) adminEl.textContent = "現在: 設定なし"; } catch(e) { showToast("解除失敗: " + e.message, "error"); }
};
const updateDowntimeUI = () => {
    const alertEl = document.getElementById('downtime-alert'); const normalEl = document.getElementById('downtime-alert-normal'); const soonEl = document.getElementById('downtime-alert-soon'); const adminStatus = document.getElementById('downtime-status-admin');
    if (scheduledDowntime) {
        const targetDate = scheduledDowntime.toDate(); const diff = targetDate - new Date();
        const mo = targetDate.getMonth() + 1; const d = targetDate.getDate(); const hh = targetDate.getHours(); const mm = String(targetDate.getMinutes()).padStart(2, '0');
        const timeStr = `${hh}:${mm}`; const fullStr = `${mo}月${d}日 ${timeStr}`;
        if (adminStatus) adminStatus.textContent = `現在: ${targetDate.toLocaleString('ja-JP')}`;
        if (diff <= 0) { alertEl.classList.remove('hidden'); alertEl.classList.add('flex'); normalEl.classList.add('hidden'); soonEl.classList.remove('hidden'); document.getElementById('downtime-msg-soon').textContent = `現在メンテナンス中です（${timeStr} 開始）`; }
        else if (diff < 3600000) { alertEl.classList.remove('hidden'); alertEl.classList.add('flex'); normalEl.classList.add('hidden'); soonEl.classList.remove('hidden'); document.getElementById('downtime-msg-soon').textContent = `まもなくダウンタイムが ${timeStr} から始まります`; }
        else {
            if (!alertEl.dataset.dismissed) { alertEl.classList.remove('hidden'); alertEl.classList.add('flex'); }
            normalEl.classList.remove('hidden'); soonEl.classList.add('hidden'); document.getElementById('downtime-msg-normal').textContent = `ダウンタイムは ${fullStr} から入ります。`;
        }
    } else { alertEl.classList.add('hidden'); alertEl.classList.remove('flex'); alertEl.dataset.dismissed = ''; if (adminStatus) adminStatus.textContent = "現在: 設定なし"; }
};
const isDowntimeRestricted = () => { if (!scheduledDowntime) return false; return (scheduledDowntime.toDate() - new Date()) < 600000; };
const calculateUsage = () => { document.getElementById('admin-post-count').textContent = allPostsCache.length + "件"; document.getElementById('admin-est-usage').textContent = (allPostsCache.length * 0.01).toFixed(2) + "MB"; };
window.checkQuotaAndNotify = () => { alert("容量正常"); };
window.debugFetchAllPosts = () => { initTimelineListener(); };
 
async function saveIconFoldersToFirestore() {
    if (!currentUser || isGuestMode) return;
    try { await setDoc(doc(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'users', currentUser.uid), { iconFolders: postIconFolders }, { merge: true }); }
    catch(e) { console.error("アイコン保存失敗:", e); }
}
async function loadIconFoldersFromFirestore() {
    if (!currentUser || isGuestMode) return;
    try {
        const userDoc = await getDoc(doc(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'users', currentUser.uid));
        if (userDoc.exists() && userDoc.data().iconFolders) { postIconFolders = userDoc.data().iconFolders; renderToolbarIconBadges(); }
    } catch(e) { console.error("アイコン読込失敗:", e); }
}
window.openIconManager = () => { renderIconFoldersManager(); document.getElementById('icon-manager-modal').classList.remove('hidden'); };
window.closeIconManager = () => { document.getElementById('icon-manager-modal').classList.add('hidden'); renderToolbarIconBadges(); };
window.saveIconSettings = () => { postIconSettings.showBubble = document.getElementById('icon-setting-bubble').checked; postIconSettings.showName = document.getElementById('icon-setting-name').checked; saveDraft(); };
window.addIconFolder = () => {
    const input = document.getElementById('new-icon-folder-name');
    const name = input.value.trim();
    if (!name) return;
    const nextId = postIconFolders.length > 0 ? Math.max(...postIconFolders.map(f => f.id)) + 1 : 1;
    postIconFolders.push({ id: nextId, name: name, images: [] });
    input.value = ''; renderIconFoldersManager(); saveDraft(); saveIconFoldersToFirestore();
};
window.addIconImage = async (inputElem, folderId) => {
    const folder = postIconFolders.find(f => f.id === folderId);
    if (!folder) return;
    if (folder.images.length >= 5) { showToast("1つのフォルダには最大5枚までです", "error"); return; }
    const file = inputElem.files[0];
    if (!file) return;
    showToast("画像を圧縮・アップロード中...", "info");
    try {
        const compressed = await compressImage(file, 300, 0.8);
        if (currentUser && !isGuestMode) {
            const path = `icons/${currentUser.uid}/${Date.now()}_${Math.random().toString(36).slice(2)}.jpg`;
            const url = await uploadImageToStorage(compressed, path);
            folder.images.push(url);
        } else {
            folder.images.push(compressed);
        }
        renderIconFoldersManager(); saveDraft(); await saveIconFoldersToFirestore(); showToast("アイコンを追加しました", "success");
    } catch(e) { showToast("追加失敗: " + e.message, "error"); }
};
window.deleteIconFolder = (id) => {
    if(!confirm("このキャラクターを削除しますか？")) return;
    postIconFolders = postIconFolders.filter(f => f.id !== id);
    renderIconFoldersManager(); saveDraft(); saveIconFoldersToFirestore();
};
window.deleteIconImage = (folderId, imgIndex) => {
    const folder = postIconFolders.find(f => f.id === folderId);
    if(folder) { folder.images.splice(imgIndex, 1); renderIconFoldersManager(); saveDraft(); saveIconFoldersToFirestore(); }
};
function renderIconFoldersManager() {
    const list = document.getElementById('icon-folders-list');
    if (postIconFolders.length === 0) { list.innerHTML = '<p class="text-sm text-gray-400 text-center py-4">キャラクターが追加されていません</p>'; return; }
    list.innerHTML = postIconFolders.map(f => `
        <div class="border border-orange-200 rounded-xl p-3 bg-white shadow-sm">
            <div class="flex justify-between items-center mb-3">
                <span class="font-bold text-orange-800 text-sm"><i class="fa-solid fa-folder"></i> ${f.name}</span>
                <button onclick="deleteIconFolder(${f.id})" class="text-red-400 hover:text-red-600 text-xs"><i class="fa-solid fa-trash"></i> 削除</button>
            </div>
            <div class="flex gap-2 overflow-x-auto pb-1">
                ${f.images.map((img, idx) => `
                    <div class="relative shrink-0">
                        <img src="${img}" class="w-12 h-12 rounded-full object-cover border border-gray-200">
                        <span class="absolute -bottom-1 -right-1 bg-gray-800 text-white text-[8px] px-1 rounded-full border border-white">${f.id}.${idx}</span>
                        <button onclick="deleteIconImage(${f.id}, ${idx})" class="absolute -top-1 -right-1 bg-red-500 text-white rounded-full w-4 h-4 flex items-center justify-center text-[8px]">×</button>
                    </div>
                `).join('')}
                ${f.images.length < 5 ? `
                <label class="w-12 h-12 rounded-full border-2 border-dashed border-orange-300 flex items-center justify-center text-orange-400 hover:bg-orange-50 cursor-pointer shrink-0">
                    <i class="fa-solid fa-plus"></i><input type="file" accept="image/*" class="hidden" onchange="addIconImage(this, ${f.id})">
                </label>` : ''}
            </div>
        </div>
    `).join('');
}
let activeVariantMenu = null;
function renderToolbarIconBadges() {
    const container = document.getElementById('toolbar-icon-folders');
    if(!container) return;
    container.innerHTML = postIconFolders.map(f => `
        <div class="flex items-center bg-gray-100 rounded-full border border-gray-200 shadow-sm cursor-pointer">
            <button type="button" onclick="insertIconTag(${f.id}, 0)" class="px-2 py-1 text-[10px] font-bold text-gray-700 hover:text-orange-600 rounded-l-full">${f.name}</button>
            <button type="button" onclick="toggleVariantMenu(${f.id})" class="px-1 py-1 text-[8px] text-gray-500 border-l border-gray-200 hover:bg-gray-200 rounded-r-full"><i class="fa-solid fa-caret-up"></i></button>
        </div>
    `).join('');
}
window.toggleVariantMenu = (folderId) => {
    const menu = document.getElementById('icon-variant-menu');
    if (activeVariantMenu === folderId) { menu.classList.add('hidden'); activeVariantMenu = null; return; }
    const folder = postIconFolders.find(f => f.id === folderId);
    if (!folder) return;
    if (folder.images.length === 0) { menu.innerHTML = '<span class="text-[10px] text-gray-400 px-2 py-1">画像がありません</span>'; }
    else {
        menu.innerHTML = folder.images.map((img, idx) => `
            <img src="${img}" onclick="insertIconTag(${folderId}, ${idx}); document.getElementById('icon-variant-menu').classList.add('hidden'); activeVariantMenu = null;" class="w-10 h-10 rounded-full object-cover cursor-pointer hover:ring-2 hover:ring-orange-400" title="差分 ${idx}">
        `).join('');
    }
    menu.classList.remove('hidden'); menu.classList.add('flex'); activeVariantMenu = folderId;
};
document.addEventListener('click', (e) => {
    if (!e.target.closest('#icon-variant-menu') && !e.target.closest('#toolbar-icon-folders')) {
        const menu = document.getElementById('icon-variant-menu');
        if (menu && !menu.classList.contains('hidden')) { menu.classList.add('hidden'); activeVariantMenu = null; }
    }
});
window.insertIconTag = (folderId, imgIdx) => {
    const editor = document.getElementById('explanation-text');
    const tag = `\n{{icon${folderId}.${imgIdx}}} セリフを入力\n`;
    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0 && editor.contains(selection.anchorNode)) { selection.getRangeAt(0).insertNode(document.createTextNode(tag)); }
    else { editor.innerHTML += tag; }
    saveDraft(); showToast(`アイコンを挿入しました`, "success");
};

function splitIntoPages(content) {
    const pageMatches = content.match(/\{\{page\d+\}\}/g);
    if (!pageMatches || pageMatches.length === 0) return [content];
    const pages = [];
    let lastIndex = 0;
    pageMatches.forEach((match) => {
        const matchIndex = content.indexOf(match, lastIndex);
        pages.push(content.substring(lastIndex, matchIndex));
        lastIndex = matchIndex + match.length;
    });
    if (lastIndex < content.length) pages.push(content.substring(lastIndex));
    return pages.slice(0, 5);
}
 
window.exportData = async () => {
    showToast("エクスポート中... (コメントも取得します)", "info");
    try {
        const exportObj = { version: "2.1", exportedAt: new Date().toISOString(), posts: [] };
        for (const post of allPostsCache) {
            const postData = { ...post };
            try { const commentsSnap = await getDocs(collection(db, 'artifacts', APP_ROOM_ID, 'public', 'data', `comments_${post.id}`)); postData._comments = commentsSnap.docs.map(d => ({ id: d.id, ...d.data() })); } catch(e) { postData._comments = []; }
            exportObj.posts.push(postData);
        }
        const b = new Blob([JSON.stringify(exportObj, null, 2)], { type: "application/json" }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `studyorange_full_backup_${new Date().toISOString().slice(0,10)}.json`; a.click(); showToast("エクスポート完了", "success");
    } catch(e) { showToast("エクスポート失敗: " + e.message, "error"); }
};
window.importData = (i) => {
    const f = i.files[0]; if (!f) return;
    const r = new FileReader();
    r.onload = async (e) => {
        try {
            const parsed = JSON.parse(e.target.result);
            const posts = Array.isArray(parsed) ? parsed : (parsed.posts || []);
            const statusEl = document.getElementById('import-status');
            if (statusEl) statusEl.textContent = `${posts.length}件を復元中...`;
            for (const p of posts) {
                if (p && p.id) await setDoc(doc(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'problems', p.id), p);
            }
            location.reload();
        } catch(err) { showToast('インポート失敗: ' + err.message, 'error'); }
    };
    r.readAsText(f);
};
 
document.getElementById('logout-btn').addEventListener('click', () => { 
    localStorage.removeItem('studyOrange_cachedUser');
    if (isGuestMode) location.reload(); else signOut(auth).then(() => location.reload()); 
});
 
window.addEventListener('DOMContentLoaded', async () => {
    const urlParams = new URLSearchParams(window.location.search);
    const postId = urlParams.get('post'); const isEdit = urlParams.get('edit');
    const profileUid = urlParams.get('profile');
    if (profileUid) { setTimeout(() => openUserProfilePage(profileUid), 800); return; }
    if (postId) {
        pendingPostId = postId;
        try {
            const docSnap = await getDoc(doc(db, 'artifacts', APP_ROOM_ID, 'public', 'data', 'problems', postId));
            if (docSnap.exists()) {
                const postData = { id: docSnap.id, ...docSnap.data() };
                if (!allPostsCache.find(p => p.id === postId)) allPostsCache.push(postData);
                if (currentUser && !isGuestMode) {
                    renderDetailView(postData); document.getElementById('detail-view').classList.remove('hidden'); updatePageSEO(postData);
                    const q = query(collection(db, 'artifacts', APP_ROOM_ID, 'public', 'data', `comments_${postId}`), orderBy('timestamp', 'desc'), limit(50));
                    currentDetailUnsubscribe = onSnapshot(q, (s) => { allCommentsCache = s.docs.map(d => ({ id: d.id, ...d.data() })); renderComments(); });
                }
            }
        } catch (e) { 
            console.error("URLからの記事取得に失敗:", e); 
            showToast("URLからの記事取得エラー: " + e.message, "error"); // ★ 初期表示のエラーを検証可能に
        }
    } else if (isEdit && currentUser && !isGuestMode) { openPostForm(); }
});
 
// ★ iOS BFCache対策：タブ復帰時に画面が崩れる問題を修正
window.addEventListener('pageshow', (e) => {
    if (e.persisted) {
        window.location.reload();
    }
});

window.addEventListener('popstate', () => {
    const urlParams = new URLSearchParams(window.location.search);
    const postId = urlParams.get('post'); const isEdit = urlParams.get('edit');
    // ★ ?profile=uid ルーティング
    const profileUid = urlParams.get('profile');
    if (profileUid) { openUserProfilePage(profileUid); return; }
    // プロフィールページを閉じる
    const pp = document.getElementById('user-profile-page');
    if (pp && !pp.classList.contains('hidden')) { pp.classList.add('hidden'); pp.classList.remove('flex'); }
    if (postId) {
        const post = allPostsCache.find(p => p.id === postId);
        if (post) { renderDetailView(post); document.getElementById('detail-view').classList.remove('hidden'); updatePageSEO(post); }
    } else { document.getElementById('detail-view').classList.add('hidden'); updatePageSEO(); }
    if (isEdit) {
        document.getElementById('app-screen').classList.add('hidden');
        document.getElementById('post-form-screen').classList.remove('hidden');
    } else {
        document.getElementById('app-screen').classList.remove('hidden');
        document.getElementById('post-form-screen').classList.add('hidden');
        document.getElementById('image-panel').classList.add('translate-y-full');
    }
});