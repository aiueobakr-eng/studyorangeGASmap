// ============================================================
// ui.js — UIユーティリティ（トースト・モーダル・DOM操作）
// ============================================================

// ── トースト通知 ──

/**
 * トースト通知を表示する
 * @param {string} message
 * @param {"info"|"success"|"error"} type
 * @param {number} duration ms
 */
export function showToast(message, type = "info", duration = 3000) {
  const bgMap = { error: "bg-red-600", success: "bg-green-600", info: "bg-gray-800" };
  const el = document.createElement("div");
  el.className = `fixed top-14 right-4 z-[9999] px-4 py-3 rounded shadow-lg text-xs font-bold ${bgMap[type] ?? bgMap.info} text-white animate-fade-in pointer-events-auto`;
  el.innerHTML = message;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), duration);
  return el;
}

// ── モーダル開閉 ──

export function openModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.remove("hidden");
  el.classList.add("flex");
}

export function closeModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.add("hidden");
  el.classList.remove("flex");
}

export function toggleModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  if (el.classList.contains("hidden")) openModal(id); else closeModal(id);
}

// ── ページ遷移UI ──

export function showPage(pageId) {
  const el = document.getElementById(pageId);
  if (!el) return;
  el.classList.remove("hidden");
  el.classList.add("flex");
}

export function hidePage(pageId) {
  const el = document.getElementById(pageId);
  if (!el) return;
  el.classList.add("hidden");
  el.classList.remove("flex");
}

// ── トグルスイッチ ──

export function updateToggleUI(btnId, dotId, isOn) {
  const btn = document.getElementById(btnId);
  const dot = document.getElementById(dotId);
  if (!btn || !dot) return;
  if (isOn) {
    btn.classList.replace("bg-gray-200", "bg-orange-500");
    dot.style.transform = "translateX(24px)";
  } else {
    btn.classList.replace("bg-orange-500", "bg-gray-200");
    dot.style.transform = "translateX(0)";
  }
}

// ── スクロール ──

export function scrollToElement(container, targetEl, offset = 60) {
  if (!targetEl || !container) return;
  const pos = targetEl.offsetTop - offset;
  container.scrollTo({ top: Math.max(0, pos), behavior: "smooth" });
}

export function highlightElement(el, color = "#FEF08A", duration = 1500) {
  if (!el) return;
  const orig = el.style.backgroundColor;
  el.style.transition = "background-color 0.5s";
  el.style.backgroundColor = color;
  setTimeout(() => { el.style.backgroundColor = orig; el.style.transition = ""; }, duration);
}

// ── collapsible（開閉ボックス）──

export function bindCollapsibles(container) {
  container.querySelectorAll(".collapsible-header").forEach((header) => {
    // 重複bindを防ぐ
    if (header.dataset.bound) return;
    header.dataset.bound = "1";
    header.addEventListener("click", () => {
      header.nextElementSibling?.classList.toggle("open");
      header.querySelector(".collapsible-icon")?.classList.toggle("open");
    });
  });
}

// ── PDFフォルダ開閉 ──

export function togglePdfFolder(headerEl) {
  const body = headerEl.nextElementSibling;
  if (!body) return;
  body.classList.toggle("hidden");
  const icon = headerEl.querySelector("i.fa-chevron-down");
  if (icon) icon.style.transform = body.classList.contains("hidden") ? "" : "rotate(180deg)";
}

// ── KaTeX レンダリング（利用可能な場合のみ） ──

export function tryRenderMath(container) {
  try {
    if (typeof renderMathInElement === "function") {
      renderMathInElement(container, {
        delimiters: [{ left: "$", right: "$", display: false }],
      });
    }
  } catch (_) {}
}

// ── 404ビュー ──

export function show404View() {
  const dv  = document.getElementById("detail-view");
  const fab = document.getElementById("fab-btn");
  if (dv)  { dv.scrollTop = 0; dv.classList.remove("hidden"); }
  if (fab) fab.style.display = "none";

  const container = document.getElementById("detail-content");
  if (!container) return;
  container.innerHTML = `
    <div class="text-center py-20 px-4">
      <div class="w-20 h-20 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-6">
        <i class="fa-solid fa-file-circle-xmark text-3xl text-gray-400"></i>
      </div>
      <h1 class="text-2xl font-bold text-gray-800 mb-2">ページが見つかりません</h1>
      <p class="text-sm text-gray-500 mb-8 leading-relaxed">
        お探しの投稿は削除されたか、<br>非公開に設定されているためアクセスできません。
      </p>
      <button id="btn-close-404" class="px-6 py-3 bg-orange-500 text-white rounded-xl font-bold hover:bg-orange-600 shadow-sm transition-colors flex items-center justify-center gap-2 mx-auto">
        <i class="fa-solid fa-arrow-left"></i> トップページに戻る
      </button>
    </div>`;
}

// ── ダウンタイムアラート ──

export function closeDowntimeAlert() {
  const el = document.getElementById("downtime-alert");
  if (!el) return;
  el.classList.add("hidden");
  el.classList.remove("flex");
  el.dataset.dismissed = "true";
}

export function updateDowntimeUI(scheduledDowntime) {
  const alertEl  = document.getElementById("downtime-alert");
  const normalEl = document.getElementById("downtime-alert-normal");
  const soonEl   = document.getElementById("downtime-alert-soon");
  const adminEl  = document.getElementById("downtime-status-admin");

  if (!scheduledDowntime) {
    alertEl?.classList.add("hidden");
    alertEl?.classList.remove("flex");
    if (alertEl) alertEl.dataset.dismissed = "";
    if (adminEl) adminEl.textContent = "現在: 設定なし";
    return;
  }

  const target = scheduledDowntime.toDate();
  const diff   = target - new Date();
  const mo     = target.getMonth() + 1;
  const d      = target.getDate();
  const hh     = target.getHours();
  const mm     = String(target.getMinutes()).padStart(2, "0");
  const timeStr = `${hh}:${mm}`;
  const fullStr = `${mo}月${d}日 ${timeStr}`;

  if (adminEl) adminEl.textContent = `現在: ${target.toLocaleString("ja-JP")}`;

  if (diff <= 0) {
    alertEl?.classList.remove("hidden");
    alertEl?.classList.add("flex");
    normalEl?.classList.add("hidden");
    soonEl?.classList.remove("hidden");
    const msgEl = document.getElementById("downtime-msg-soon");
    if (msgEl) msgEl.textContent = `現在メンテナンス中です（${timeStr} 開始）`;
  } else if (diff < 3_600_000) {
    alertEl?.classList.remove("hidden");
    alertEl?.classList.add("flex");
    normalEl?.classList.add("hidden");
    soonEl?.classList.remove("hidden");
    const msgEl = document.getElementById("downtime-msg-soon");
    if (msgEl) msgEl.textContent = `まもなくダウンタイムが ${timeStr} から始まります`;
  } else {
    if (!alertEl?.dataset.dismissed) {
      alertEl?.classList.remove("hidden");
      alertEl?.classList.add("flex");
    }
    normalEl?.classList.remove("hidden");
    soonEl?.classList.add("hidden");
    const msgEl = document.getElementById("downtime-msg-normal");
    if (msgEl) msgEl.textContent = `ダウンタイムは ${fullStr} から入ります。`;
  }
}

// ── PWAバナー ──

let _deferredInstallPrompt = null;

export function setDeferredInstallPrompt(e) { _deferredInstallPrompt = e; }

export function showPWABanner(type) {
  const banner = document.getElementById("pwa-banner");
  const msg    = document.getElementById("pwa-banner-msg");
  const btn    = document.getElementById("pwa-install-btn");
  if (!banner) return;
  if (type === "ios") {
    if (msg) msg.textContent = "Safari の 共有ボタン →「ホーム画面に追加」でアプリになります";
    if (btn) btn.style.display = "none";
  } else {
    if (msg) msg.textContent = "ホーム画面に追加するとアプリとして起動できます";
    if (btn) btn.style.display = "";
  }
  banner.classList.remove("hidden");
}

export function dismissPWABanner() {
  document.getElementById("pwa-banner")?.classList.add("hidden");
  localStorage.setItem("pwa_dismissed", "true");
}

export async function installPWA() {
  if (!_deferredInstallPrompt) return;
  _deferredInstallPrompt.prompt();
  await _deferredInstallPrompt.userChoice;
  _deferredInstallPrompt = null;
  dismissPWABanner();
}

export function checkIOSInstall() {
  const isIOS       = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const isStandalone = window.navigator.standalone === true;
  const dismissed   = localStorage.getItem("pwa_dismissed");
  if (isIOS && !isStandalone && !dismissed) setTimeout(() => showPWABanner("ios"), 3000);
}
