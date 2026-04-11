// ============================================================
// store.js — アプリ全体の状態管理
// ============================================================

const _state = {
  currentUser:        null,
  isAdmin:            false,
  isGuestMode:        false,
  isVerifiedUser:     false,
  allPostsCache:      [],
  allCommentsCache:   [],
  activeFilters:      ["elementary", "junior", "high"],
  activeTypes:        ["normal", "workbook", "past_exam", "pdf_upload"],
  activeStyleFilter:  "all",
  searchQuery:        "",
  searchQNum:         "",
  searchPageNum:      "",
  currentSortBy:      "timestamp",
  currentSortOrder:   "desc",
  isGlobalMode:       false,
  currentDetailPostId: null,
  currentPage:        0,
  moderationTargetUid: null,
  moderationType:     null,
  subFollows:         [],
};

const _unsubscribers = {};

export function getState() {
  return { ..._state };
}

export function setState(partial) {
  Object.assign(_state, partial);
}

export function registerUnsubscribe(key, fn) {
  if (_unsubscribers[key]) _unsubscribers[key]();
  _unsubscribers[key] = fn;
}

export function unsubscribeAll() {
  Object.values(_unsubscribers).forEach(fn => { try { fn(); } catch (_) {} });
}

export function persistFilters() {
  try {
    localStorage.setItem("so_filters", JSON.stringify({
      activeFilters: _state.activeFilters,
      activeTypes:   _state.activeTypes,
    }));
  } catch (_) {}
}

export function persistStyleFilter() {
  try {
    localStorage.setItem("so_styleFilter", _state.activeStyleFilter);
  } catch (_) {}
}

export function loadPersistedFilters() {
  try {
    const raw = localStorage.getItem("so_filters");
    if (raw) {
      const { activeFilters, activeTypes } = JSON.parse(raw);
      if (activeFilters) _state.activeFilters = activeFilters;
      if (activeTypes)   _state.activeTypes   = activeTypes;
    }
    const sf = localStorage.getItem("so_styleFilter");
    if (sf) _state.activeStyleFilter = sf;
  } catch (_) {}
}