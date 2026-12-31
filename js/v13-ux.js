// ============================================================================
// V13.0 — Phase 1 UX Module:
//   1. Offline Queue Engine & Local Snapshot Cache (Zero-Loss Offline Mode)
//   2. Mobile Gestures: Pull-to-Refresh + Swipe Actions on Tasks (Done / Postpone)
//   3. 60fps Sliding Pill for Segmented Tabs + Modal Scroll Lock
// ============================================================================

const OFFLINE_QUEUE_KEY = 'smm_offline_queue_v13';
const OFFLINE_SNAP_KEY = 'smm_offline_snapshot_v13';
let OFFLINE_FLUSHING = false;

function isOfflineNetworkError(err) {
  if (!navigator.onLine) return true;
  const msg = String((err && err.message) || err || '').toLowerCase();
  return /failed to fetch|networkerror|load failed|network request failed|fetch failed|offline|err_internet_disconnected/i.test(msg);
}

function getOfflineQueue() {
  try {
    const arr = JSON.parse(localStorage.getItem(OFFLINE_QUEUE_KEY) || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch (e) { return []; }
}

function setOfflineQueue(arr) {
  try { localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(Array.isArray(arr) ? arr : [])); } catch (e) {}
  renderOfflinePill();
}

function saveOfflineSnapshot() {
  if (IS_READONLY) return;
  try {
    const snap = {
      savedAt: Date.now(),
      today: APP_DATA.today,
      accounts: APP_DATA.accounts || [],
      tasks: APP_DATA.tasks || [],
      archivedTasks: (APP_DATA.archivedTasks || []).slice(0, 80),
      sideTasks: APP_DATA.sideTasks || [],
      settings: APP_DATA.settings || {}
    };
    localStorage.setItem(OFFLINE_SNAP_KEY, JSON.stringify(snap));
  } catch (e) {}
}

function loadOfflineSnapshot() {
  try {
    const snap = JSON.parse(localStorage.getItem(OFFLINE_SNAP_KEY) || 'null');
    if (!snap || !Array.isArray(snap.accounts)) return false;
    APP_DATA.today = getLocalToday();
    APP_DATA.accounts = snap.accounts;
    APP_DATA.tasks = Array.isArray(snap.tasks) ? snap.tasks : [];
    APP_DATA.archivedTasks = Array.isArray(snap.archivedTasks) ? snap.archivedTasks : [];
    APP_DATA.sideTasks = Array.isArray(snap.sideTasks) ? snap.sideTasks : [];
    APP_DATA.settings = snap.settings || APP_DATA.settings || {};
    return true;
  } catch (e) { return false; }
}

function renderOfflinePill() {
  const pill = document.getElementById('offlineQueuePill');
  if (!pill) return;
  const q = getOfflineQueue();
  const offline = !navigator.onLine;
  if (!offline && !q.length && !OFFLINE_FLUSHING) {
    pill.classList.add('hidden');
    pill.classList.remove('is-syncing');
    return;
  }
  pill.classList.remove('hidden');
  if (OFFLINE_FLUSHING) {
    pill.classList.add('is-syncing');
    pill.textContent = `🔄 مزامنة (${q.length})...`;
  } else if (offline) {
    pill.classList.remove('is-syncing');
    pill.textContent = q.length ? `📡 أوفلاين • ${q.length} محفوظ` : '📡 أوفلاين';
  } else {
    pill.classList.add('is-syncing');
    pill.textContent = `☁️ رفع ${q.length} عمليات`;
  }
  if (typeof updateDynamicIsland === 'function') updateDynamicIsland();
}

function enqueueOfflineAction(action) {
  const q = getOfflineQueue();
  q.push(Object.assign({ qid: 'oq_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6), queuedAt: Date.now() }, action));
  setOfflineQueue(q);
  showToast(`📡 محفوظ أوفلاين (${action.label || 'عملية'}) — هيترفع تلقائياً أول ما النت يرجع`);
}

async function handleOfflinePillClick() {
  const q = getOfflineQueue();
  if (!navigator.onLine) {
    showToast(q.length
      ? `📡 لا يوجد اتصال — عندك ${q.length} عملية محفوظة بأمان وهتترفع تلقائياً مع عودة الإنترنت.`
      : '📡 أنت تعمل حالياً بدون إنترنت — أي مهمة أو نشر هيتحفظ محلياً ويترفع لاحقاً.');
    return;
  }
  if (q.length) {
    const synced = await flushOfflineQueue(false);
    if (synced > 0) await loadAllData(true);
  }
}

async function executeQueuedAction(item) {
  if (!item || !item.kind) return;
  if (item.kind === 'review') {
    const { error } = await sb.from('accounts').update({ last_review_at: item.val }).eq('id', item.accId);
    if (error) throw error;
  } else if (item.kind === 'insert_task') {
    const { error } = await sb.from('tasks').insert(item.payload);
    if (error) throw error;
    if (item.accId && item.accUpd && Object.keys(item.accUpd).length) {
      const { error: e2 } = await sb.from('accounts').update(item.accUpd).eq('id', item.accId);
      if (e2) throw e2;
    }
  } else if (item.kind === 'finish_task') {
    const { error } = await sb.from('tasks').update({ status: 'تم' }).eq('id', item.taskId);
    if (error) throw error;
  } else if (item.kind === 'postpone_task') {
    const { error } = await sb.from('tasks').update({ task_date: item.newDate }).eq('id', item.taskId);
    if (error) throw error;
  } else if (item.kind === 'account_patch') {
    const { error } = await sb.from('accounts').update(item.patch).eq('id', item.accId);
    if (error) throw error;
  } else if (item.kind === 'story_update') {
    const { error } = await sb.from('accounts').update(item.patch).eq('id', item.accId);
    if (error) throw error;
    if (item.logPayload) {
      const { error: e2 } = await sb.from('tasks').insert(item.logPayload);
      if (e2) throw e2;
    }
  } else if (item.kind === 'insert_side_task') {
    const { error } = await sb.from('side_tasks').insert(item.payload);
    if (error) throw error;
  } else if (item.kind === 'side_done') {
    const { error } = await sb.from('side_tasks').update({ is_done: item.isDone, completed_at: item.completedAt }).eq('id', item.id);
    if (error) throw error;
  } else if (item.kind === 'postpone_side_task') {
    const { error } = await sb.from('side_tasks').update({ due_date: item.newDate }).eq('id', item.id);
    if (error) throw error;
  }
}

async function flushOfflineQueue(silent) {
  if (IS_READONLY || OFFLINE_FLUSHING || !navigator.onLine || !sb || !CURRENT_USER) return 0;
  const q = getOfflineQueue();
  if (!q.length) { renderOfflinePill(); return 0; }
  OFFLINE_FLUSHING = true;
  renderOfflinePill();
  const remaining = [];
  let synced = 0;
  for (let i = 0; i < q.length; i++) {
    const item = q[i];
    try {
      await executeQueuedAction(item);
      synced++;
    } catch (err) {
      if (isOfflineNetworkError(err)) {
        remaining.push(item, ...q.slice(i + 1));
        break;
      }
      console.warn('Offline queue item skipped:', item.kind, err.message);
    }
  }
  OFFLINE_FLUSHING = false;
  setOfflineQueue(remaining);
  if (synced > 0 && !silent) {
    showToast(`☁️ تمت مزامنة ${synced} عملية محفوظة أوفلاين بنجاح!`);
  }
  return synced;
}

window.addEventListener('online', async () => {
  renderOfflinePill();
  if (!IS_READONLY && CURRENT_USER) {
    const synced = await flushOfflineQueue(false);
    if (synced > 0) await loadAllData(true);
    else showToast('🌐 عاد الاتصال بالإنترنت');
  }
});

window.addEventListener('offline', () => {
  renderOfflinePill();
  showToast('📡 انقطع الاتصال — يمكنك الاستمرار في العمل وكل تعديلاتك هتتحفظ محلياً');
});

async function postponeTaskToTomorrow(taskId) {
  if (IS_READONLY) return;
  const t = (APP_DATA.tasks || []).find(x => String(x.id) === String(taskId));
  if (!t || t.status === 'تم') return;
  const baseDate = (t.date && t.date >= APP_DATA.today) ? t.date : APP_DATA.today;
  const newDate = addDaysClient(baseDate, 1);
  const applyLocal = () => {
    t.date = newDate;
    saveOfflineSnapshot();
    renderAll();
  };
  if (!navigator.onLine || String(taskId).startsWith('local_')) {
    applyLocal();
    if (!String(taskId).startsWith('local_')) enqueueOfflineAction({ kind: 'postpone_task', taskId, newDate, label: `تأجيل مهمة إلى ${newDate}` });
    else showToast(`📅 تم تأجيل المهمة إلى ${newDate}`);
    return;
  }
  try {
    const { error } = await sb.from('tasks').update({ task_date: newDate }).eq('id', taskId);
    if (error) throw error;
    applyLocal();
    showToast(`📅 تم تأجيل المهمة إلى ${newDate}`);
  } catch (err) {
    if (isOfflineNetworkError(err)) {
      applyLocal();
      enqueueOfflineAction({ kind: 'postpone_task', taskId, newDate, label: `تأجيل مهمة إلى ${newDate}` });
    } else showToast(err.message);
  }
}

async function postponeSideTaskToTomorrow(id) {
  if (IS_READONLY) return;
  const t = getSideTasksList().find(x => String(x.id) === String(id));
  if (!t || t.isDone) return;
  const baseDate = (t.dueDate && t.dueDate >= APP_DATA.today) ? t.dueDate : APP_DATA.today;
  const newDate = addDaysClient(baseDate, 1);
  const applyLocal = () => {
    t.dueDate = newDate;
    saveOfflineSnapshot();
    renderSideTasks();
  };
  if (!navigator.onLine || String(id).startsWith('local_')) {
    applyLocal();
    if (!String(id).startsWith('local_')) enqueueOfflineAction({ kind: 'postpone_side_task', id, newDate, label: `تأجيل مهمة جانبية إلى ${newDate}` });
    else showToast(`📅 تم تأجيل المهمة إلى ${newDate}`);
    return;
  }
  try {
    const { error } = await sb.from('side_tasks').update({ due_date: newDate }).eq('id', id);
    if (error) throw error;
    applyLocal();
    showToast(`📅 تم تأجيل المهمة إلى ${newDate}`);
  } catch (err) {
    if (isOfflineNetworkError(err)) {
      applyLocal();
      enqueueOfflineAction({ kind: 'postpone_side_task', id, newDate, label: `تأجيل مهمة جانبية إلى ${newDate}` });
    } else showToast(err.message);
  }
}

function initTaskSwipeGestures() {
  let swipeRow = null;
  let startX = 0, startY = 0, curDx = 0;
  let tracking = false, lockedHorizontal = false;
  const THRESHOLD = 74;

  document.addEventListener('touchstart', (e) => {
    if (IS_READONLY || !e.touches || e.touches.length !== 1) return;
    if (e.target.closest('button, input, select, textarea, a')) return;
    const row = e.target.closest('.swipeable-row[data-swipe-kind]');
    if (!row || row.dataset.swipeDone === '1') return;
    swipeRow = row;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    curDx = 0;
    tracking = true;
    lockedHorizontal = false;
  }, { passive: true });

  document.addEventListener('touchmove', (e) => {
    if (!tracking || !swipeRow || !e.touches || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - startX;
    const dy = e.touches[0].clientY - startY;
    if (!lockedHorizontal) {
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) {
        tracking = false; swipeRow = null; return;
      }
      if (Math.abs(dx) > 12) {
        lockedHorizontal = true;
        swipeRow.classList.add('is-swiping');
      } else return;
    }
    curDx = Math.max(-120, Math.min(120, dx));
    swipeRow.style.transform = `translate3d(${curDx}px, 0, 0)`;
    swipeRow.classList.toggle('swipe-done-hint', curDx >= THRESHOLD);
    swipeRow.classList.toggle('swipe-postpone-hint', curDx <= -THRESHOLD);
  }, { passive: true });

  const finishSwipe = () => {
    if (!tracking || !swipeRow) return;
    const row = swipeRow;
    const dx = curDx;
    const kind = row.dataset.swipeKind;
    const id = row.dataset.swipeId;
    tracking = false; swipeRow = null; lockedHorizontal = false; curDx = 0;
    row.classList.remove('is-swiping', 'swipe-done-hint', 'swipe-postpone-hint');
    row.style.transform = '';
    if (dx >= THRESHOLD && id) {
      if (typeof triggerHaptic === 'function') triggerHaptic([10, 25, 12]);
      if (kind === 'task') finishTask(id);
      else if (kind === 'side') toggleSideDone(id);
    } else if (dx <= -THRESHOLD && id) {
      if (typeof triggerHaptic === 'function') triggerHaptic(10);
      if (kind === 'task') postponeTaskToTomorrow(id);
      else if (kind === 'side') postponeSideTaskToTomorrow(id);
    }
  };
  document.addEventListener('touchend', finishSwipe, { passive: true });
  document.addEventListener('touchcancel', finishSwipe, { passive: true });
}

function getPageScrollTop() {
  return Math.max(window.scrollY || 0, document.documentElement ? (document.documentElement.scrollTop || 0) : 0, document.body ? (document.body.scrollTop || 0) : 0);
}

function hidePtrIndicator() {
  const ind = document.getElementById('ptrIndicator');
  if (ind) {
    ind.classList.remove('is-visible', 'is-loading', 'is-ready');
    ind.style.transform = '';
  }
}

function initPullToRefresh() {
  let ptrStartX = 0, ptrStartY = 0, ptrPulling = false, ptrDist = 0, ptrBusy = false;
  const TRIGGER_DIST = 78;

  window.addEventListener('scroll', () => {
    if (!ptrBusy && (ptrPulling || getPageScrollTop() > 2)) {
      ptrPulling = false;
      ptrDist = 0;
      hidePtrIndicator();
    }
  }, { passive: true });

  document.addEventListener('touchstart', (e) => {
    if (ptrBusy || !e.touches || e.touches.length !== 1) return;
    if (getPageScrollTop() > 1) return;
    if (e.target.closest('.topbar, .nav-bar, .chips, .modal-backdrop, input, select, textarea')) return;
    if (typeof hasAnyOpenModal === 'function' && hasAnyOpenModal()) return;
    const shell = document.getElementById('appShell');
    if (!shell || shell.classList.contains('hidden')) return;
    ptrStartX = e.touches[0].clientX;
    ptrStartY = e.touches[0].clientY;
    ptrDist = 0;
    ptrPulling = true;
  }, { passive: true });

  document.addEventListener('touchmove', (e) => {
    if (!ptrPulling || ptrBusy || !e.touches || e.touches.length !== 1) return;
    const dx = Math.abs(e.touches[0].clientX - ptrStartX);
    const dy = e.touches[0].clientY - ptrStartY;
    // Cancel cleanly & HIDE indicator if scrolling down/horizontally or page scrolled
    if (dy <= 0 || getPageScrollTop() > 1 || dx > dy * 0.75) {
      ptrPulling = false;
      ptrDist = 0;
      hidePtrIndicator();
      return;
    }
    if (dy < 26) return;
    ptrDist = Math.min(115, (dy - 20) * 0.55);
    const ind = document.getElementById('ptrIndicator');
    const txt = document.getElementById('ptrText');
    if (ind) {
      ind.classList.add('is-visible');
      ind.classList.toggle('is-ready', ptrDist >= TRIGGER_DIST);
      ind.style.transform = `translate(-50%, ${Math.round(ptrDist - 36)}px)`;
    }
    if (txt) txt.textContent = ptrDist >= TRIGGER_DIST ? '↻ افلت للتحديث الآن' : '↓ اسحب للتحديث';
  }, { passive: true });

  const endPtr = async () => {
    if (!ptrPulling) {
      if (!ptrBusy) hidePtrIndicator();
      return;
    }
    const shouldRefresh = ptrDist >= TRIGGER_DIST && !ptrBusy && getPageScrollTop() <= 1;
    ptrPulling = false; ptrDist = 0;
    if (!shouldRefresh) {
      hidePtrIndicator();
      return;
    }
    ptrBusy = true;
    const ind = document.getElementById('ptrIndicator');
    const txt = document.getElementById('ptrText');
    if (ind) {
      ind.classList.add('is-visible', 'is-loading');
      ind.classList.remove('is-ready');
      ind.style.transform = 'translate(-50%, 14px)';
    }
    if (txt) txt.textContent = 'جاري التحديث...';
    try {
      await loadAllData(true);
      showToast('✨ تم تحديث البيانات');
    } catch (e) {}
    finally {
      ptrBusy = false;
      hidePtrIndicator();
    }
  };
  document.addEventListener('touchend', endPtr, { passive: true });
  document.addEventListener('touchcancel', endPtr, { passive: true });
}

let MODAL_Z_COUNTER = 80;

function updateSlidingPill(container) {
  if (!container || !container.offsetParent) return;
  const activeBtn = container.querySelector('.seg-btn.active, .seg-btn.active-blue');
  if (!activeBtn) return;
  // Skip multi-row wrapped seg-tabs
  if (container.offsetHeight > activeBtn.offsetHeight * 1.65) {
    container.classList.remove('has-slider');
    const oldP = container.querySelector(':scope > .seg-slider-pill');
    if (oldP) oldP.remove();
    return;
  }
  let pill = container.querySelector(':scope > .seg-slider-pill');
  if (!pill) {
    pill = document.createElement('span');
    pill.className = 'seg-slider-pill';
    container.prepend(pill);
  }
  container.classList.add('has-slider');
  pill.classList.toggle('is-blue', activeBtn.classList.contains('active-blue'));
  // RTL & horizontal-scroll safe positioning via BoundingClientRect
  const cRect = container.getBoundingClientRect();
  const bRect = activeBtn.getBoundingClientRect();
  const relLeft = (bRect.left - cRect.left) + container.scrollLeft;
  pill.style.width = `${Math.round(bRect.width)}px`;
  pill.style.transform = `translate3d(${Math.round(relLeft)}px, 0, 0)`;
}

function refreshAllSlidingPills() {
  document.querySelectorAll('.seg-tabs').forEach(updateSlidingPill);
}

function bringModalToFront(modalEl) {
  if (!modalEl) return;
  MODAL_Z_COUNTER += 2;
  modalEl.style.zIndex = String(MODAL_Z_COUNTER);
}

function syncModalBodyScrollLock() {
  const open = (typeof hasAnyOpenModal === 'function') && hasAnyOpenModal();
  document.body.classList.toggle('modal-open', Boolean(open));
  if (!open) MODAL_Z_COUNTER = 80;
}

document.addEventListener('DOMContentLoaded', () => {
  initTaskSwipeGestures();
  initPullToRefresh();
  renderOfflinePill();
  setTimeout(refreshAllSlidingPills, 140);
  window.addEventListener('resize', () => requestAnimationFrame(refreshAllSlidingPills));

  document.addEventListener('click', (e) => {
    const segBtn = e.target.closest('.seg-btn');
    if (segBtn) {
      try { segBtn.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' }); } catch (_) {}
      requestAnimationFrame(refreshAllSlidingPills);
    }
    setTimeout(syncModalBodyScrollLock, 30);
  });

  // Dynamic Z-Index Stacking + Body Scroll Lock whenever ANY modal opens/closes
  const modalObserver = new MutationObserver((mutations) => {
    mutations.forEach(mut => {
      const el = mut.target;
      if (!el || !el.classList) return;
      const isHidden = el.classList.contains('hidden');
      if (!isHidden) {
        bringModalToFront(el);
      } else {
        el.style.zIndex = '';
      }
    });
    syncModalBodyScrollLock();
    setTimeout(() => requestAnimationFrame(refreshAllSlidingPills), 40);
  });
  document.querySelectorAll('.modal-backdrop').forEach(m => {
    modalObserver.observe(m, { attributes: true, attributeFilter: ['class'] });
  });
});


// ============================================================================
// V14.0 — Interactive Drag-to-Dismiss Bottom Sheets on Mobile (< 768px)
// ============================================================================
function initSheetDragToDismiss() {
  let dragSheet = null, dragBackdrop = null;
  let startY = 0, startTime = 0, curDy = 0, dragging = false;

  document.addEventListener('touchstart', (e) => {
    if (window.innerWidth > 767 || !e.touches || e.touches.length !== 1) return;
    const sheet = e.target.closest('.modal, .ios-as-wrap');
    if (!sheet) return;
    const backdrop = sheet.closest('.modal-backdrop');
    if (!backdrop || backdrop.classList.contains('hidden') || backdrop.classList.contains('bcr-backdrop')) return;
    if (e.target.closest('input, textarea, select, [data-stock-scrub]')) return;
    // Allow drag if scrolled to very top OR grabbing the top 64px header handle zone
    const rect = sheet.getBoundingClientRect();
    const relY = e.touches[0].clientY - rect.top;
    if (sheet.scrollTop > 2 && relY > 68) return;
    dragSheet = sheet;
    dragBackdrop = backdrop;
    startY = e.touches[0].clientY;
    startTime = Date.now();
    curDy = 0;
    dragging = false;
  }, { passive: true });

  document.addEventListener('touchmove', (e) => {
    if (!dragSheet || !e.touches || e.touches.length !== 1) return;
    const dy = e.touches[0].clientY - startY;
    if (!dragging) {
      if (dy < 10) {
        if (dy < -8) { dragSheet = null; dragBackdrop = null; }
        return;
      }
      if (dragSheet.scrollTop > 2) { dragSheet = null; dragBackdrop = null; return; }
      dragging = true;
      dragSheet.style.transition = 'none';
      dragBackdrop.style.transition = 'none';
    }
    curDy = Math.max(0, dy);
    dragSheet.style.transform = `translate3d(0, ${curDy}px, 0)`;
    const fade = Math.max(0.25, 1 - (curDy / 420));
    dragBackdrop.style.opacity = String(fade);
  }, { passive: true });

  const endDrag = () => {
    if (!dragSheet) return;
    const sheet = dragSheet;
    const backdrop = dragBackdrop;
    const wasDragging = dragging;
    const dy = curDy;
    const dt = Math.max(1, Date.now() - startTime);
    const vel = dy / dt;
    dragSheet = null; dragBackdrop = null; dragging = false; curDy = 0;

    if (!wasDragging) return;
    const shouldClose = dy > 95 || (dy > 45 && vel > 0.55);
    if (shouldClose) {
      if (typeof triggerHaptic === 'function') triggerHaptic(8);
      sheet.style.transition = 'transform 200ms cubic-bezier(0.32, 0.72, 0, 1)';
      backdrop.style.transition = 'opacity 200ms ease';
      sheet.style.transform = 'translate3d(0, 100%, 0)';
      backdrop.style.opacity = '0';
      setTimeout(() => {
        sheet.style.transition = '';
        sheet.style.transform = '';
        backdrop.style.transition = '';
        backdrop.style.opacity = '';
        // Trigger backdrop click handler cleanly so each modal runs its own close cleanup
        if (backdrop.id === 'appleActionSheet' && typeof closeAppleActionSheet === 'function') closeAppleActionSheet();
        else if (typeof backdrop.onclick === 'function') backdrop.onclick({ target: backdrop });
        else backdrop.classList.add('hidden');
      }, 190);
    } else {
      sheet.style.transition = 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)';
      backdrop.style.transition = 'opacity 220ms ease';
      sheet.style.transform = '';
      backdrop.style.opacity = '';
      setTimeout(() => {
        sheet.style.transition = '';
        backdrop.style.transition = '';
      }, 270);
    }
  };
  document.addEventListener('touchend', endDrag, { passive: true });
  document.addEventListener('touchcancel', endDrag, { passive: true });
}

document.addEventListener('DOMContentLoaded', () => {
  initSheetDragToDismiss();
});
