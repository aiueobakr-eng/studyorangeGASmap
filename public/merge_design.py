#!/usr/bin/env python3
import sys
import re
import os

def main():
    # 入力ファイルの指定（引数がなければ index.html を探す）
    input_file = sys.argv[1] if len(sys.argv) > 1 else 'index.html'
    
    if not os.path.exists(input_file):
        print(f"❌ エラー: {input_file} が見つかりません。", file=sys.stderr)
        sys.exit(1)

    print(f"📂 {input_file} を読み込んでマージを開始します...", file=sys.stderr)

    with open(input_file, 'r', encoding='utf-8') as f:
        html = f.read()

    if not html:
        print("❌ エラー: 読み込んだファイルの中身が空です。", file=sys.stderr)
        sys.exit(1)

    # ── Step 1: CSS置き換え ──
    try:
        with open('studyorange_design.css', 'r', encoding='utf-8') as f:
            new_css = f.read()
        html = re.sub(r'<style>.*?</style>', lambda m: f'<style>\n{new_css}\n</style>', html, count=1, flags=re.DOTALL)
        print("✓ Step1: CSS置き換え完了", file=sys.stderr)
    except FileNotFoundError:
        print("⚠ Step1: studyorange_design.css がないのでスキップしました", file=sys.stderr)

    # ── Step 2: ヘッダー置き換え ──
    new_header = '''        <header id="main-header" class="sticky top-10 z-30 bg-white border-b border-gray-100 px-4 py-3 transition-transform duration-300 shadow-sm no-print relative" style="backdrop-filter:blur(8px);">
            <div class="flex justify-between items-center mb-3">
                <div class="flex items-center gap-2 cursor-pointer" onclick="resetSearch()">
                    <img src="icon.png" alt="study orange公式アイコン" class="w-7 h-7 rounded-full">
                    <h1 style="font-size:1rem;font-weight:700;color:#c04800;letter-spacing:-0.5px;display:flex;align-items:baseline;gap:3px;">
                        StudyOrange
                        <span style="font-size:0.5rem;border:1px solid #e8a060;color:#e65c00;border-radius:3px;padding:0 4px;font-weight:700;">Plus</span>
                    </h1>
                </div>
                <div class="flex items-center gap-3">
                    <span id="current-user-name" onclick="handleUserNameClick()" class="text-xs font-bold text-gray-700 bg-gray-100 px-3 py-1.5 rounded-full cursor-pointer hover:bg-gray-200 transition-colors">ゲスト</span>
                    <div id="user-dropdown" class="hidden absolute right-4 top-12 bg-white rounded-2xl shadow-xl border border-gray-100 z-[80] w-52 overflow-hidden animate-fade-in no-print">
                        <div class="py-1">
                            <button onclick="openAccountPage(); closeUserDropdown();" class="w-full px-4 py-3 text-sm font-bold text-gray-700 hover:bg-orange-50 transition-colors text-left">アカウント管理</button>
                            <button onclick="openMyArticlePage(); closeUserDropdown();" class="w-full px-4 py-3 text-sm font-bold text-gray-700 hover:bg-orange-50 transition-colors text-left">自分の記事</button>
                            <button onclick="openLikePage(); closeUserDropdown();" class="w-full px-4 py-3 text-sm font-bold text-gray-700 hover:bg-orange-50 transition-colors text-left">いいねした投稿</button>
                            <div class="border-t border-gray-100 my-1"></div>
                            <button onclick="toggleNotification(); closeUserDropdown();" id="dd-notif-btn" class="w-full px-4 py-3 text-sm font-bold text-gray-700 hover:bg-orange-50 transition-colors text-left flex items-center justify-between"><span>通知設定</span><span id="dd-notif-status" class="text-xs font-normal text-gray-400">非対応</span></button>
                            <div class="border-t border-gray-100 my-1"></div>
                            <button id="dd-mail-btn" onclick="openAdminMailModal(); closeUserDropdown();" class="hidden w-full px-4 py-3 text-sm font-bold text-orange-600 hover:bg-orange-50 transition-colors text-left flex items-center gap-2"><i class="fa-solid fa-paper-plane"></i> メール送信</button>
                            <div class="border-t border-gray-100 my-1"></div>
                            <button onclick="document.getElementById(\\'logout-btn\\').click(); closeUserDropdown();" class="w-full px-4 py-3 text-sm font-bold text-red-500 hover:bg-red-50 transition-colors text-left">ログアウト</button>
                        </div>
                    </div>
                    <span id="guest-mode-badge" class="hidden text-xs font-bold text-blue-600 bg-blue-50 px-2 py-1 rounded-full border border-blue-200"><i class="fa-solid fa-eye"></i> 閲覧のみ</span>
                    <button id="admin-gear-btn" onclick="openAdminModal()" class="text-gray-400 hover:text-gray-600 hidden"><i class="fa-solid fa-gear"></i></button>
                    <button id="logout-btn" class="hidden"></button>
                </div>
            </div>
            <div class="flex flex-col gap-2">
                <div class="relative" id="search-input-wrap">
                    <i class="fa-solid fa-magnifying-glass" style="position:absolute;left:12px;top:50%;transform:translateY(-50%);color:#bbb;font-size:0.75rem;pointer-events:none;z-index:1;"></i>
                    <input type="text" id="search-input" placeholder="何を調べますか？" autocomplete="off">
                    <div id="search-filter-icon" onclick="toggleFilterModal()" title="フィルター">
                        <div class="fi-bar"><div class="fi-l"></div><div class="fi-l"></div><div class="fi-l"></div></div>
                        <div class="fi-dot"></div>
                    </div>
                </div>
                <div class="flex gap-2">
                    <div class="flex bg-gray-100 p-1 rounded-xl flex-1">
                        <button onclick="setStyleFilter(\\'all\\')" id="style-filter-all" class="flex-1 py-1.5 rounded-lg text-xs font-bold transition-all bg-white text-orange-600 shadow-sm border border-gray-200">すべて</button>
                        <button onclick="setStyleFilter(\\'note\\')" id="style-filter-note" class="flex-1 py-1.5 rounded-lg text-xs font-bold transition-all text-gray-500 hover:bg-gray-200">解説</button>
                        <button onclick="setStyleFilter(\\'discuss\\')" id="style-filter-discuss" class="flex-1 py-1.5 rounded-lg text-xs font-bold transition-all text-gray-500 hover:bg-gray-200">議論</button>
                    </div>
                    <div class="flex bg-gray-100 p-1 rounded-xl shrink-0">
                        <button onclick="toggleSortMode()" id="sort-mode-btn" class="px-3 py-1.5 rounded-lg text-xs font-bold transition-all bg-white text-orange-600 shadow-sm border border-gray-200"><i class="fa-solid fa-clock"></i> 新着</button>
                        <button onclick="toggleSortOrder()" id="sort-order-btn" class="px-2 py-1.5 rounded-lg text-xs font-bold transition-all text-gray-500 hover:bg-gray-200 hidden ml-1"><i class="fa-solid fa-arrow-down-wide-short"></i></button>
                    </div>
                </div>
                <div id="workbook-search-tools" class="hidden">
                    <button onclick="openProbNumModal()" class="w-full py-2 rounded-lg bg-gray-50 text-gray-600 border border-gray-200 font-bold text-sm flex items-center justify-center gap-2 hover:bg-gray-100 transition-colors"><i class="fa-solid fa-list-ol"></i> 詳細絞り込み（問題番号・ページ）</button>
                </div>
            </div>
        </header>'''

    html = re.sub(r'<header id="main-header".*?</header>', lambda m: new_header, html, count=1, flags=re.DOTALL)
    print("✓ Step2: ヘッダー置き換え完了", file=sys.stderr)

    # ── Step 3: タイムラインの調整 ──
    html = html.replace('<div id="timeline" class="p-4 space-y-4 max-w-3xl mx-auto">', '<div id="timeline" class="p-3 max-w-3xl mx-auto">')
    print("✓ Step3: タイムライングリッド化完了", file=sys.stderr)

    # ── Step 4 & 5: JS関数置き換え ──
    try:
        with open('studyorange_card.js', 'r', encoding='utf-8') as f:
            card_js = f.read()
        
        # createPostCard
        func_match = re.search(r'(function createPostCard\(post\) \{.*?^\})', card_js, re.DOTALL | re.MULTILINE)
        if func_match:
            html = re.sub(r'function createPostCard\(post\) \{.*?^\}', lambda m: func_match.group(1), html, count=1, flags=re.DOTALL | re.MULTILINE)
            print("✓ Step4: createPostCard置き換え完了", file=sys.stderr)

        # updateLikeUI
        like_match = re.search(r'(const updateLikeUI = \(id, l\) =>.*?^};)', card_js, re.DOTALL | re.MULTILINE)
        if like_match:
            html = re.sub(r'const updateLikeUI = \(id, l\) =>.*?^};', lambda m: like_match.group(1), html, count=1, flags=re.DOTALL | re.MULTILINE)
            print("✓ Step5: updateLikeUI置き換え完了", file=sys.stderr)
    except FileNotFoundError:
        print("⚠ JSファイルがないため Step4, 5 をスキップしました", file=sys.stderr)

    # ── Step 6: フィルターJS追加 ──
    filter_js = """
// ★ 検索フィルターアイコン表示制御
(function() {
    const si = document.getElementById('search-input');
    const fi = document.getElementById('search-filter-icon');
    if (!si || !fi) return;
    si.addEventListener('input', () => {
        const hasValue = si.value.trim().length > 0;
        si.classList.toggle('has-value', hasValue);
        fi.classList.toggle('visible', hasValue);
    });
})();
"""
    if "renderTimeline(); });" in html:
        html = html.replace("renderTimeline(); });", "renderTimeline(); });\n" + filter_js)
        print("✓ Step6: 検索フィルターJS追加完了", file=sys.stderr)

    # 直接ファイルに保存する
    with open('new_index.html', 'w', encoding='utf-8') as f:
        f.write(html)
    
    print("\n✅ マージ完了！ 'new_index.html' が保存されました。", file=sys.stderr)

if __name__ == '__main__':
    main()
