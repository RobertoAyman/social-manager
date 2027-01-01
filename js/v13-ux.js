// ============================================================================
// V14.1 — Hardened UX & Offline Engine:
//   - User-Scoped Secret-Free Offline Snapshot (H7)
//   - Idempotent Offline Queue with Cross-Tab Lock, Dead-Letter Queue & Quota Guard (H10)
//   - Safe touchcancel Handling (L1) & Global Escape Modal Close (M22)
// ============================================================================

const OFFLINE_LOCK_KEY = 'smm_oq_lock_v14';
let OFFLINE_FLUSHING = false;

function getOfflineOwnerId() {
  return (CURRENT_USER && CURRENT_USER.id) ? String(CURRENT_USER.id) : '';
}
function getOfflineQueueKey() {
  const uid = getOfflineOwnerId();
  return uid ? `smm_offline_queue_v14_${uid}` : '';
}
function getOfflineDlqKey() {
  const uid = getOfflineOwnerId();
  return uid ? `smm_offline_dlq_v14_${uid}` : '';
}
const OFFLINE_DLQ_MAX = 30;
function getOfflineDlqOverflowKey() {
  const uid = getOfflineOwnerId();
  return uid ? `smm_offline_dlq_overflow_v14_${uid}` : '';
}
// Overflow marker: DLQ entries dropped past the cap are counted here so the
// loss is visible (pill + dialog) instead of silent. Cleared only when the
// user explicitly retries or clears the DLQ.
function getDeadLetterOverflow() {
  const key = getOfflineDlqOverflowKey();
  if (!key) return { droppedCount: 0, lastDroppedAt: 0 };
  try {
    const obj = JSON.parse(localStorage.getItem(key) || 'null');
    if (obj && Number(obj.droppedCount) > 0) {
      return { droppedCount: Math.floor(Number(obj.droppedCount)), lastDroppedAt: Number(obj.lastDroppedAt) || 0 };
    }
  } catch (e) {}
  return { droppedCount: 0, lastDroppedAt: 0 };
}
function addDeadLetterOverflow(dropped) {
  const n = Math.floor(Number(dropped) || 0);
  if (n <= 0) return getDeadLetterOverflow();
  const cur = getDeadLetterOverflow();
  const next = { droppedCount: cur.droppedCount + n, lastDroppedAt: Date.now() };
  safeLsSet(getOfflineDlqOverflowKey(), JSON.stringify(next));
  return next;
}
function clearDeadLetterOverflow() {
  const key = getOfflineDlqOverflowKey();
  if (key) { try { localStorage.removeItem(key); } catch (e) {} }
}
function getOfflineSnapKey() {
  const uid = getOfflineOwnerId();
  return uid ? `smm_offline_snapshot_v14_${uid}` : '';
}

function isOfflineNetworkError(err) {
  if (!navigator.onLine) return true;
  const msg = String((err && err.message) || err || '').toLowerCase();
  return /failed to fetch|networkerror|load failed|network request failed|fetch failed|offline|err_internet_disconnected|aborted|timeout/i.test(msg);
}

function safeLsSet(key, valStr) {
  if (!key) return false;
  try {
    localStorage.setItem(key, valStr);
    return true;
  } catch (e) {
    console.warn('localStorage write failed (quota):', e.message);
    return false;
  }
}

function getOfflineQueue() {
  const key = getOfflineQueueKey();
  if (!key) return [];
  try {
    const arr = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch (e) { return []; }
}

function setOfflineQueue(arr) {
  const key = getOfflineQueueKey();
  const ok = safeLsSet(key, JSON.stringify(Array.isArray(arr) ? arr : []));
  renderOfflinePill();
  return ok;
}

function pushToDeadLetterQueue(item, errMsg) {
  const key = getOfflineDlqKey();
  if (!key) return false;
  try {
    const dlq = JSON.parse(localStorage.getItem(key) || '[]');
    const arr = Array.isArray(dlq) ? dlq : [];
    arr.unshift(Object.assign({}, item, { failedAt: Date.now(), error: String(errMsg || 'unknown').slice(0, 200) }));
    let kept = arr.slice(0, OFFLINE_DLQ_MAX);
    let dropped = arr.length - kept.length;
    let saved = safeLsSet(key, JSON.stringify(kept));
    if (!saved && kept.length > 10) {
      // Quota pressure: keep the newest 10 and count the rest as overflow
      // rather than losing the whole DLQ write silently.
      dropped += kept.length - 10;
      kept = kept.slice(0, 10);
      saved = safeLsSet(key, JSON.stringify(kept));
    }
    if (!saved) {
      dropped += 1;
      const ov = addDeadLetterOverflow(dropped);
      showToast(`⚠️ تعذّر حفظ عملية متعثرة في سجل الأخطاء (مساحة التخزين) — إجمالي المفقود المسجل: ${ov.droppedCount}`);
      renderOfflinePill();
      return false;
    }
    if (dropped > 0) {
      const ov = addDeadLetterOverflow(dropped);
      showToast(`⚠️ سجل العمليات المتعثرة ممتلئ (${OFFLINE_DLQ_MAX}) — تم تجاوز ${ov.droppedCount} عملية قديمة؛ اضغط كبسولة الحالة للمراجعة`);
    }
    renderOfflinePill();
    return true;
  } catch (e) {
    console.warn('DLQ write failed:', e && e.message);
    return false;
  }
}

function stripSecretsForSnapshot(settingsObj) {
  const s = (settingsObj && typeof settingsObj === 'object') ? Object.assign({}, settingsObj) : {};
  delete s.fb_access_token;
  delete s.share_token;
  if (s.last_emergency_alerts && typeof s.last_emergency_alerts === 'object') {
    const lea = Object.assign({}, s.last_emergency_alerts);
    if (lea._meta && typeof lea._meta === 'object') {
      const lm = Object.assign({}, lea._meta);
      delete lm.gemini_api_key;
      lea._meta = lm;
    }
    s.last_emergency_alerts = lea;
  }
  return s;
}

function saveOfflineSnapshot() {
  if (IS_READONLY) return;
  const key = getOfflineSnapKey();
  if (!key) return;
  const snap = {
    schemaVersion: 1421,
    ownerId: getOfflineOwnerId(),
    savedAt: Date.now(),
    today: APP_DATA.today,
    accounts: APP_DATA.accounts || [],
    tasks: APP_DATA.tasks || [],
    archivedTasks: (APP_DATA.archivedTasks || []).slice(0, 80),
    sideTasks: APP_DATA.sideTasks || [],
    settings: stripSecretsForSnapshot(APP_DATA.settings)
  };
  safeLsSet(key, JSON.stringify(snap));
}

function loadOfflineSnapshot() {
  const key = getOfflineSnapKey();
  if (!key) return false;
  try {
    const snap = JSON.parse(localStorage.getItem(key) || 'null');
    if (!snap || !Array.isArray(snap.accounts)) return false;
    if (snap.schemaVersion !== 1421) return false;
    if (!snap.ownerId || snap.ownerId !== getOfflineOwnerId()) return false;
    if (!snap.savedAt || snap.savedAt > Date.now() + 60000 || (Date.now() - snap.savedAt) > 7 * 86400000) return false;
    APP_DATA.today = getLocalToday();
    // Recalculate time-sensitive derived fields (adDaysLeft, status, storyAutoStatus) for current day
    APP_DATA.accounts = snap.accounts.map(a => {
      if (!a) return a;
      const elapsed = (a.dailyAdSpend > 0 && a.adBalanceDate) ? Math.max(0, diffDays(a.adBalanceDate, APP_DATA.today)) : 0;
      const curBal = a.dailyAdSpend > 0 ? Math.max(0, Math.round((Number(a.adBalance || 0) - elapsed * Number(a.dailyAdSpend)) * 100) / 100) : Number(a.adBalance || 0);
      const daysLeft = a.dailyAdSpend > 0 ? (curBal <= 0 ? 0 : Math.round((curBal / Number(a.dailyAdSpend)) * 10) / 10) : null;
      const revToday = Boolean(a.lastReview && String(a.lastReview).slice(0, 10) === APP_DATA.today);
      return Object.assign({}, a, { currentAdBalance: curBal, adDaysLeft: daysLeft, reviewedToday: revToday });
    });
    APP_DATA.tasks = Array.isArray(snap.tasks) ? snap.tasks : [];
    APP_DATA.archivedTasks = Array.isArray(snap.archivedTasks) ? snap.archivedTasks : [];
    APP_DATA.sideTasks = Array.isArray(snap.sideTasks) ? snap.sideTasks : [];
    APP_DATA.settings = Object.assign({}, APP_DATA.settings || {}, stripSecretsForSnapshot(snap.settings));
    return true;
  } catch (e) { return false; }
}

function renderOfflinePill() {
  const pill = document.getElementById('offlineQueuePill');
  if (!pill) return;
  const q = getOfflineQueue();
  const offline = !navigator.onLine;
  const dlqCnt = getDeadLetterQueue().length;
  const overflowCnt = getDeadLetterOverflow().droppedCount;
  const dlqTotal = dlqCnt + overflowCnt;
  // The capsule stays visible and clickable whenever a DLQ/overflow exists,
  // in every connectivity state, so it is always reachable.
  if (!offline && !q.length && !dlqTotal && !OFFLINE_FLUSHING) {
    pill.classList.add('hidden');
    pill.classList.remove('is-syncing');
    return;
  }
  pill.classList.remove('hidden');
  const dlqSuffix = dlqTotal ? ` • ⚠️ ${dlqTotal} متعثرة` : '';
  if (OFFLINE_FLUSHING) {
    pill.classList.add('is-syncing');
    pill.textContent = `🔄 مزامنة (${q.length})...${dlqSuffix}`;
  } else if (offline) {
    pill.classList.remove('is-syncing');
    pill.textContent = (q.length ? `📡 أوفلاين • ${q.length} محفوظ` : '📡 أوفلاين') + dlqSuffix;
  } else if (q.length) {
    pill.classList.add('is-syncing');
    pill.textContent = `☁️ رفع ${q.length} عمليات${dlqSuffix}`;
  } else if (dlqTotal) {
    pill.classList.remove('is-syncing');
    pill.textContent = overflowCnt
      ? `⚠️ ${dlqCnt} عملية متعثرة (+${overflowCnt} تجاوزت السجل)`
      : `⚠️ ${dlqCnt} عملية متعثرة`;
  }
  pill.title = dlqTotal
    ? 'حالة الاتصال وطابور الأوفلاين — اضغط لمراجعة العمليات المتعثرة وإعادة المحاولة'
    : 'حالة الاتصال وطابور الأوفلاين';
  if (typeof updateDynamicIsland === 'function') updateDynamicIsland();
}

function makeClientOpId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return 'oq_' + Date.now() + '_' + Math.random().toString(36).slice(2, 10);
}

function enqueueOfflineAction(action) {
  const uid = getOfflineOwnerId();
  if (!uid) { showToast('⚠️ سجّل دخولك أولاً لحفظ التغييرات'); return false; }
  const q = getOfflineQueue();
  const item = Object.assign({
    qid: makeClientOpId(),
    ownerId: uid,
    queuedAt: Date.now()
  }, action);
  q.push(item);
  const saved = setOfflineQueue(q);
  if (!saved) {
    showToast('⚠️ مساحة التخزين المحلي ممتلئة — تعذّر حفظ العملية أوفلاين!');
    return false;
  }
  showToast(`📡 محفوظ أوفلاين (${action.label || 'عملية'}) — هيترفع تلقائياً أول ما النت يرجع`);
  return true;
}

function getDeadLetterQueue() {
  const key = getOfflineDlqKey();
  if (!key) return [];
  try {
    const arr = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch (e) { return []; }
}
function retryDeadLetterQueue() {
  const dlq = getDeadLetterQueue();
  if (!dlq.length) return 0;
  const q = getOfflineQueue();
  const queuedIds = new Set(q.map(x => x && x.qid).filter(Boolean));
  let moved = 0;
  dlq.forEach(item => {
    if (item && item.qid && queuedIds.has(item.qid)) return; // already re-queued
    const clean = Object.assign({}, item);
    delete clean.failedAt; delete clean.error;
    q.push(clean);
    moved++;
  });
  // Never clear the DLQ before the queue save is confirmed.
  const queueSaved = setOfflineQueue(q);
  if (!queueSaved) {
    showToast('⚠️ تعذّر حفظ طابور إعادة المحاولة (مساحة التخزين المحلي) — العمليات المتعثرة ما زالت محفوظة في سجل الأخطاء');
    renderOfflinePill();
    return 0;
  }
  const dlqCleared = safeLsSet(getOfflineDlqKey(), '[]');
  if (!dlqCleared) {
    showToast('⚠️ تم نقل العمليات لطابور إعادة المحاولة لكن تعذّر مسح سجل الأخطاء — قد تظهر مكررة ولن تُنفّذ مرتين بفضل معرّف العملية');
  } else {
    clearDeadLetterOverflow();
  }
  renderOfflinePill();
  // moved may be 0 when every item was already queued; that is still success.
  return dlq.length;
}
async function handleOfflinePillClick() {
  const q = getOfflineQueue();
  const dlq = getDeadLetterQueue();
  const overflow = getDeadLetterOverflow();
  const overflowNote = overflow.droppedCount
    ? `\n⚠️ وهناك ${overflow.droppedCount} عملية قديمة تجاوزت حد السجل (${OFFLINE_DLQ_MAX}) ولم تعد قابلة لإعادة المحاولة.`
    : '';
  if (!navigator.onLine) {
    if (dlq.length || overflow.droppedCount) {
      const preview = dlq.slice(0, 3).map(x => `• ${x.label || x.kind}: ${x.error || 'خطأ'}`).join('\n');
      alert(`📡 لا يوجد اتصال حالياً.\nيوجد ${dlq.length} عملية متعثرة في سجل الأخطاء (DLQ)${preview ? ':\n' + preview : ''}${overflowNote}\n\nإعادة المحاولة متاحة فور عودة الإنترنت بالضغط على كبسولة الحالة.`);
      return;
    }
    showToast(q.length
      ? `📡 لا يوجد اتصال — عندك ${q.length} عملية محفوظة بأمان وهتترفع تلقائياً مع عودة الإنترنت.`
      : '📡 أنت تعمل حالياً بدون إنترنت — أي مهمة أو نشر هيتحفظ محلياً ويترفع لاحقاً.');
    return;
  }
  if (dlq.length || overflow.droppedCount) {
    const preview = dlq.slice(0, 3).map(x => `• ${x.label || x.kind}: ${x.error || 'خطأ'}`).join('\n');
    if (dlq.length && confirm(`يوجد ${dlq.length} عملية متعثرة في سجل الأخطاء (DLQ):\n${preview}${overflowNote}\n\nاضغط OK لإعادة المحاولة الآن، أو Cancel لمسحها.`)) {
      const moved = retryDeadLetterQueue();
      if (!moved) return; // queue save failed; DLQ preserved, already toasted
      const synced = await flushOfflineQueue(false);
      if (synced > 0) await loadAllData(true);
    } else if (confirm(`هل أنت متأكد من مسح سجل العمليات المتعثرة (${dlq.length})${overflow.droppedCount ? ' وعدّاد التجاوز (' + overflow.droppedCount + ')' : ''}؟`)) {
      if (safeLsSet(getOfflineDlqKey(), '[]')) clearDeadLetterOverflow();
      else showToast('⚠️ تعذّر مسح سجل العمليات المتعثرة');
      renderOfflinePill();
      if (q.length) {
        const synced = await flushOfflineQueue(false);
        if (synced > 0) await loadAllData(true);
      }
    }
    return;
  }
  if (q.length) {
    const synced = await flushOfflineQueue(false);
    if (synced > 0) await loadAllData(true);
  }
}

async function executeQueuedAction(item) {
  if (!item || !item.kind) throw new Error('Invalid offline queue item');
  if (item.ownerId && item.ownerId !== getOfflineOwnerId()) throw new Error('Owner mismatch');
  if (item.kind === 'review') {
    const { error } = await sb.from('accounts').update({ last_review_at: item.val }).eq('id', item.accId);
    if (error) throw error;
  } else if (item.kind === 'insert_task') {
    if (!item._step1Done) {
      const p1 = Object.assign({ client_op_id: String(item.qid) + ':task' }, item.payload);
      const { error } = await sb.from('tasks').insert(p1);
      const isClientOpDup = Boolean(error && String(error.code) === '23505' && /client_op_id/i.test(String(error.message || '') + String(error.details || '')));
      if (error && !isClientOpDup) throw error;
      item._step1Done = true;
    }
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
    if (!item._step1Done) {
      const { error } = await sb.from('accounts').update(item.patch).eq('id', item.accId);
      if (error) throw error;
      item._step1Done = true;
    }
    if (item.logPayload) {
      const pLog = Object.assign({ client_op_id: String(item.qid) + ':stlog' }, item.logPayload);
      const { error: e2 } = await sb.from('tasks').insert(pLog);
      const isClientOpDup2 = Boolean(e2 && String(e2.code) === '23505' && /client_op_id/i.test(String(e2.message || '') + String(e2.details || '')));
      if (e2 && !isClientOpDup2) throw e2;
    }
  } else if (item.kind === 'insert_side_task') {
    const pSide = Object.assign({ client_op_id: String(item.qid) + ':side' }, item.payload);
    const { error } = await sb.from('side_tasks').insert(pSide);
    const isClientOpDup3 = Boolean(error && String(error.code) === '23505' && /client_op_id/i.test(String(error.message || '') + String(error.details || '')));
    if (error && !isClientOpDup3) throw error;
  } else if (item.kind === 'side_done') {
    const { error } = await sb.from('side_tasks').update({ is_done: item.isDone, completed_at: item.completedAt }).eq('id', item.id);
    if (error) throw error;
  } else if (item.kind === 'postpone_side_task') {
    const { error } = await sb.from('side_tasks').update({ due_date: item.newDate }).eq('id', item.id);
    if (error) throw error;
  } else {
    throw new Error('Unknown offline action kind: ' + item.kind);
  }
}

function acquireOfflineTabLock() {
  const myId = makeClientOpId();
  try {
    const raw = JSON.parse(localStorage.getItem(OFFLINE_LOCK_KEY) || 'null');
    if (raw && raw.expiresAt && raw.expiresAt > Date.now()) return '';
    localStorage.setItem(OFFLINE_LOCK_KEY, JSON.stringify({ id: myId, expiresAt: Date.now() + 25000 }));
    return myId;
  } catch (e) { return myId; }
}
function releaseOfflineTabLock(lockId) {
  if (!lockId) return;
  try {
    const raw = JSON.parse(localStorage.getItem(OFFLINE_LOCK_KEY) || 'null');
    if (raw && raw.id === lockId) localStorage.removeItem(OFFLINE_LOCK_KEY);
  } catch (e) {}
}

async function flushOfflineQueue(silent) {
  if (IS_READONLY || OFFLINE_FLUSHING || !navigator.onLine || !sb || !CURRENT_USER) return 0;
  const initialQ = getOfflineQueue();
  if (!initialQ.length) { renderOfflinePill(); return 0; }
  const lockId = acquireOfflineTabLock();
  if (!lockId) return 0;

  OFFLINE_FLUSHING = true;
  renderOfflinePill();
  const processedIds = new Set();
  const updatedPartial = {};
  let synced = 0, failedPermanent = 0;

  try {
    for (let i = 0; i < initialQ.length; i++) {
      const item = initialQ[i];
      try {
        await executeQueuedAction(item);
        processedIds.add(item.qid);
        synced++;
      } catch (err) {
        if (isOfflineNetworkError(err)) {
          if (item._step1Done) updatedPartial[item.qid] = item;
          break;
        }
        processedIds.add(item.qid);
        failedPermanent++;
        pushToDeadLetterQueue(item, err.message);
        console.warn('Offline queue moved to DLQ:', item.kind, err.message);
      }
    }
  } finally {
    const liveQ = getOfflineQueue();
    const nextQ = liveQ
      .filter(x => !processedIds.has(x.qid))
      .map(x => updatedPartial[x.qid] || x);
    OFFLINE_FLUSHING = false;
    if (!setOfflineQueue(nextQ)) {
      showToast('⚠️ تعذّر تحديث طابور الأوفلاين محلياً — قد تُعاد محاولة عمليات منجزة، وهي محمية بمعرّف عملية فريد');
    }
    releaseOfflineTabLock(lockId);
  }

  if (!silent) {
    if (synced > 0 && failedPermanent === 0) showToast(`☁️ تمت مزامنة ${synced} عملية محفوظة أوفلاين بنجاح!`);
    else if (failedPermanent > 0) showToast(`⚠️ تمت مزامنة ${synced} عملية، وفشلت ${failedPermanent} عملية (محفوظة في سجل الأخطاء)`);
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
  const cancelSwipe = () => {
    if (!tracking || !swipeRow) return;
    swipeRow.classList.remove('is-swiping', 'swipe-done-hint', 'swipe-postpone-hint');
    swipeRow.style.transform = '';
    tracking = false; swipeRow = null; lockedHorizontal = false; curDx = 0;
  };
  document.addEventListener('touchend', finishSwipe, { passive: true });
  document.addEventListener('touchcancel', cancelSwipe, { passive: true });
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
  const cancelPtr = () => {
    ptrPulling = false; ptrDist = 0;
    if (!ptrBusy) hidePtrIndicator();
  };
  document.addEventListener('touchend', endPtr, { passive: true });
  document.addEventListener('touchcancel', cancelPtr, { passive: true });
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
  const cancelDrag = () => {
    if (!dragSheet) return;
    dragSheet.style.transition = ''; dragSheet.style.transform = '';
    if (dragBackdrop) { dragBackdrop.style.transition = ''; dragBackdrop.style.opacity = ''; }
    dragSheet = null; dragBackdrop = null; dragging = false; curDy = 0;
  };
  document.addEventListener('touchend', endDrag, { passive: true });
  document.addEventListener('touchcancel', cancelDrag, { passive: true });
}

document.addEventListener('DOMContentLoaded', () => {
  initSheetDragToDismiss();
});


// M22: Global Escape Key Handler to Close Topmost Open Modal
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  const openModals = Array.from(document.querySelectorAll('.modal-backdrop:not(.hidden)'));
  if (!openModals.length) return;
  openModals.sort((a, b) => (Number(b.style.zIndex || getComputedStyle(b).zIndex) || 0) - (Number(a.style.zIndex || getComputedStyle(a).zIndex) || 0));
  const topModal = openModals[0];
  if (!topModal) return;
  if (topModal.id === 'appleActionSheet' && typeof closeAppleActionSheet === 'function') closeAppleActionSheet();
  else if (topModal.id === 'brandCommandRoomModal' && typeof closeBrandCommandRoom === 'function') closeBrandCommandRoom();
  else if (topModal.id === 'passwordRecoveryModal' && typeof closePasswordRecoveryModal === 'function') closePasswordRecoveryModal();
  else if (typeof topModal.onclick === 'function') topModal.onclick({ target: topModal });
  else topModal.classList.add('hidden');
});
