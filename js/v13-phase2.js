// ============================================================================
// V13.1 — Phase 2 Module:
//   1. VIP Pin & Paused/Archived Brand Status
//   2. Brand Command Room (Full-Screen Focus) + Account-by-Account Flow
//   3. Sticky Scratchpad ("وقفت فين آخر مرة") + 1-Click Workspace Launcher
//   4. Batching Mode (Stories / Publishing / Ads Review)
//   5. Egyptian Seasons Radar (10-Day Advance Prep + AI Ideas)
// ============================================================================

// ====== 1. VIP Pin & Paused Brand Helpers ======
function isBrandPinned(acc) {
  return Boolean(acc && acc.fbAdsReport && acc.fbAdsReport._meta && acc.fbAdsReport._meta.isPinned);
}

function isBrandPaused(acc) {
  return Boolean(acc && acc.fbAdsReport && acc.fbAdsReport._meta && acc.fbAdsReport._meta.isPaused);
}

function getActiveAccounts() {
  return (APP_DATA.accounts || []).filter(a => !isBrandPaused(a));
}

function getPausedAccounts() {
  return (APP_DATA.accounts || []).filter(a => isBrandPaused(a));
}

async function updateBrandMetaFields(accId, metaPatch, toastMsg, logType, logText) {
  if (IS_READONLY) return false;
  const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(accId));
  if (!acc) return false;
  const rep = logType
    ? buildUpdatedReportWithLog(acc, logType, logText || '')
    : ((acc.fbAdsReport && typeof acc.fbAdsReport === 'object') ? Object.assign({}, acc.fbAdsReport) : {});
  const meta = (rep._meta && typeof rep._meta === 'object') ? Object.assign({}, rep._meta) : {};
  Object.keys(metaPatch).forEach(k => {
    if (metaPatch[k] === undefined || metaPatch[k] === null || metaPatch[k] === '') delete meta[k];
    else meta[k] = metaPatch[k];
  });
  rep._meta = meta;
  acc.fbAdsReport = normalizeAdsReport(rep);
  if (typeof saveOfflineSnapshot === 'function') saveOfflineSnapshot();
  renderAll();

  const patch = { fb_ads_report: rep };
  if (!navigator.onLine && typeof enqueueOfflineAction === 'function') {
    enqueueOfflineAction({ kind: 'account_patch', accId: acc.id, patch, label: toastMsg || acc.name });
    return true;
  }
  try {
    const setObj = {}, removeKeys = [];
    Object.keys(metaPatch).forEach(k => {
      if (metaPatch[k] === undefined || metaPatch[k] === null || metaPatch[k] === '') removeKeys.push(k);
      else setObj[k] = metaPatch[k];
    });
    if (logType && Array.isArray(meta.activityLog)) setObj.activityLog = meta.activityLog;
    const rpcRes = await sb.rpc('merge_account_meta', { p_account_id: acc.id, p_meta_patch: setObj, p_remove_keys: removeKeys });
    if (rpcRes.error) {
      const { error } = await sb.from('accounts').update(patch).eq('id', acc.id);
      if (error) throw error;
    }
    if (toastMsg) showToast(toastMsg);
    return true;
  } catch (err) {
    if (typeof isOfflineNetworkError === 'function' && isOfflineNetworkError(err) && typeof enqueueOfflineAction === 'function') {
      enqueueOfflineAction({ kind: 'account_patch', accId: acc.id, patch, label: toastMsg || acc.name });
      return true;
    }
    showToast('❌ ' + err.message);
    return false;
  }
}

async function toggleBrandPin(accId) {
  const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(accId));
  if (!acc) return;
  const next = !isBrandPinned(acc);
  await updateBrandMetaFields(accId, { isPinned: next }, next ? `📌 تم تثبيت "${acc.name}" كـ VIP` : `تم إلغاء تثبيت "${acc.name}"`);
}

async function toggleBrandPaused(accId) {
  const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(accId));
  if (!acc) return;
  const next = !isBrandPaused(acc);
  await updateBrandMetaFields(
    accId,
    { isPaused: next },
    next ? `⏸ تم إيقاف "${acc.name}" مؤقتاً (مخفي من الرادار والتنبيهات)` : `▶ تم استئناف "${acc.name}" وعاد للرادار`,
    'status',
    next ? 'وضع الحساب في حالة متوقف مؤقتاً' : 'استئناف متابعة الحساب'
  );
}

// ====== 2. Brand Command Room + Account-by-Account Flow + Sticky Scratchpad + 1-Click Launcher ======
let BCR_ACTIVE_ID = '';
let BCR_FLOW_IDS = [];
let BCR_SCRATCH_TIMER = null;

function buildBrandCommandFlowOrder(startAccId) {
  const active = getActiveAccounts().map(a => ({ acc: a, h: computeAccountHealth(a) }));
  // Priority flow: Unreviewed first -> VIP pinned first -> lowest health score first
  active.sort((x, y) =>
    (Number(x.acc.reviewedToday) - Number(y.acc.reviewedToday)) ||
    (Number(isBrandPinned(y.acc)) - Number(isBrandPinned(x.acc))) ||
    (x.h.score - y.h.score) ||
    x.acc.name.localeCompare(y.acc.name, 'ar')
  );
  const ids = active.map(x => String(x.acc.id));
  if (startAccId && !ids.includes(String(startAccId))) {
    ids.unshift(String(startAccId));
  }
  return ids;
}

function openBrandCommandRoom(accId, customFlowIds) {
  closeAllPopovers();
  BCR_FLOW_IDS = (Array.isArray(customFlowIds) && customFlowIds.length)
    ? customFlowIds.map(String)
    : buildBrandCommandFlowOrder(accId);
  if (!BCR_FLOW_IDS.length) {
    showToast('لا توجد حسابات نشطة حالياً.');
    return;
  }
  BCR_ACTIVE_ID = accId ? String(accId) : BCR_FLOW_IDS[0];
  if (typeof startAutoDwellTracker === 'function') startAutoDwellTracker(BCR_ACTIVE_ID);
  renderBrandCommandRoom();
  document.getElementById('brandCommandRoomModal').classList.remove('hidden');
}

function closeBrandCommandRoom() {
  if (BCR_SCRATCH_TIMER) {
    clearTimeout(BCR_SCRATCH_TIMER);
    BCR_SCRATCH_TIMER = null;
    flushBcrScratchpadNow();
  }
  if (typeof stopAutoDwellTracker === 'function') stopAutoDwellTracker();
  BCR_ACTIVE_ID = '';
  const m = document.getElementById('brandCommandRoomModal');
  if (m) m.classList.add('hidden');
}

function stepBrandCommandRoom(dir) {
  if (!BCR_FLOW_IDS.length) return;
  if (BCR_SCRATCH_TIMER) {
    clearTimeout(BCR_SCRATCH_TIMER);
    BCR_SCRATCH_TIMER = null;
    flushBcrScratchpadNow();
  }
  const curIdx = BCR_FLOW_IDS.indexOf(String(BCR_ACTIVE_ID));
  const nextIdx = (curIdx < 0) ? 0 : ((curIdx + dir + BCR_FLOW_IDS.length) % BCR_FLOW_IDS.length);
  BCR_ACTIVE_ID = BCR_FLOW_IDS[nextIdx];
  if (typeof stopAutoDwellTracker === 'function') stopAutoDwellTracker();
  if (typeof startAutoDwellTracker === 'function') startAutoDwellTracker(BCR_ACTIVE_ID);
  renderBrandCommandRoom();
  const body = document.getElementById('bcrBody');
  if (body) body.scrollTop = 0;
}

function getBrandWorkspaceLinks(acc) {
  const links = [];
  const numAct = getMetaNumericActId(acc.adAccountId);
  const pid = String(acc.pageId || '').trim();
  const igUser = String(acc.igUsername || '').trim().replace(/^@+/, '');
  const driveUrl = String((acc.fbAdsReport && acc.fbAdsReport._meta && acc.fbAdsReport._meta.driveUrl) || '').trim();
  if (numAct) links.push({ label: 'Ads Manager', icon: '📊', url: `https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${encodeURIComponent(numAct)}` });
  if (pid) links.push({ label: 'Business Suite', icon: '💼', url: `https://business.facebook.com/latest/home?asset_id=${encodeURIComponent(pid)}` });
  if (pid) links.push({ label: 'Facebook Page', icon: '📘', url: `https://www.facebook.com/${encodeURIComponent(pid)}` });
  if (igUser) links.push({ label: '@' + igUser, icon: '📸', url: `https://www.instagram.com/${encodeURIComponent(igUser)}/` });
  const safeDrive = typeof sanitizeExternalUrl === 'function' ? sanitizeExternalUrl(driveUrl) : (/^https:\/\//i.test(driveUrl) ? driveUrl : '');
  if (safeDrive) links.push({ label: 'Drive / الماتريال', icon: '📁', url: safeDrive });
  return links;
}

function launchBrandWorkspace(accId) {
  const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(accId));
  if (!acc) return;
  const links = getBrandWorkspaceLinks(acc);
  if (!links.length) {
    showToast('أضف Page ID أو Ad Account ID أو رابط Drive للحساب أولاً');
    return;
  }
  let opened = 0;
  links.forEach(l => {
    if (!/^https:\/\//i.test(String(l.url || ''))) return;
    const w = window.open(l.url, '_blank', 'noopener,noreferrer');
    if (w) opened++;
  });
  if (opened === links.length) {
    showToast(`🚀 تم فتح ${opened} تبويبات لمساحة شغل "${acc.name}"`);
  } else {
    showToast(`🚀 تم فتح ${opened} من ${links.length} — اسمح بالنوافذ المنبثقة (Pop-ups) للموقع أو اضغط على الروابط السريعة بالأسفل`);
  }
}

async function promptSetBrandDriveUrl(accId) {
  const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(accId));
  if (!acc) return;
  const cur = String((acc.fbAdsReport && acc.fbAdsReport._meta && acc.fbAdsReport._meta.driveUrl) || '');
  const val = prompt(`رابط فولدر الماتريال (Google Drive https://...) لـ "${acc.name}":`, cur);
  if (val === null) return;
  const trimmed = val.trim();
  if (trimmed) {
    const cleanUrl = typeof sanitizeExternalUrl === 'function' ? sanitizeExternalUrl(trimmed) : '';
    if (!cleanUrl) { showToast('⚠️ رابط غير صالح — يجب أن يبدأ بـ https://'); return; }
    await updateBrandMetaFields(accId, { driveUrl: cleanUrl }, '📁 تم حفظ رابط فولدر الماتريال');
  } else {
    await updateBrandMetaFields(accId, { driveUrl: '' }, 'تم مسح رابط Drive');
  }
}

function onBcrScratchpadInput(accId) {
  const st = document.getElementById('bcrScratchStatus');
  if (st) st.textContent = '⏳ جاري الحفظ...';
  if (BCR_SCRATCH_TIMER) clearTimeout(BCR_SCRATCH_TIMER);
  BCR_SCRATCH_TIMER = setTimeout(() => {
    BCR_SCRATCH_TIMER = null;
    flushBcrScratchpadNow(accId);
  }, 700);
}

async function flushBcrScratchpadNow(targetId) {
  const id = String(targetId || BCR_ACTIVE_ID || '');
  const ta = document.getElementById('bcrScratchInput');
  if (!id || !ta || IS_READONLY) return;
  const txt = ta.value;
  const acc = (APP_DATA.accounts || []).find(a => String(a.id) === id);
  if (!acc) return;
  const prev = String((acc.fbAdsReport && acc.fbAdsReport._meta && acc.fbAdsReport._meta.scratchpad) || '');
  if (txt === prev) {
    const st = document.getElementById('bcrScratchStatus');
    if (st) st.textContent = '✓ محفوظ';
    return;
  }
  const nowStamp = `${APP_DATA.today} ${new Date().toTimeString().slice(0, 5)}`;
  const ok = await updateBrandMetaFields(id, { scratchpad: txt, scratchpadAt: txt.trim() ? nowStamp : '' }, '');
  const st = document.getElementById('bcrScratchStatus');
  if (st) st.textContent = ok ? `✓ محفوظ (${nowStamp.slice(11)})` : '⚠️ تعذّر الحفظ';
}

async function quickAdjustBrandMaterial(accId, delta) {
  if (IS_READONLY) return;
  const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(accId));
  if (!acc) return;
  const nextMat = Math.max(0, (Number(acc.materialLeft) || 0) + delta);
  const nextShoot = nextMat > 2 ? 'جاهز' : (nextMat <= 2 ? 'مطلوب تصوير' : acc.shooting);
  const rep = buildUpdatedReportWithLog(acc, 'material', `تعديل سريع للماتريال (${delta > 0 ? '+' + delta : delta}) ← ${nextMat}`);
  const patch = { material_left: nextMat, shooting_status: nextShoot, fb_ads_report: rep };
  acc.materialLeft = nextMat;
  acc.shooting = nextShoot;
  acc.fbAdsReport = normalizeAdsReport(rep);
  if (typeof saveOfflineSnapshot === 'function') saveOfflineSnapshot();
  renderAll();
  if (!navigator.onLine && typeof enqueueOfflineAction === 'function') {
    enqueueOfflineAction({ kind: 'account_patch', accId: acc.id, patch, label: `ماتريال "${acc.name}" ← ${nextMat}` });
    return;
  }
  try {
    const { error } = await sb.from('accounts').update(patch).eq('id', acc.id);
    if (error) throw error;
    showToast(`🎬 ماتريال "${acc.name}": ${nextMat}`);
  } catch (err) {
    if (typeof isOfflineNetworkError === 'function' && isOfflineNetworkError(err) && typeof enqueueOfflineAction === 'function') {
      enqueueOfflineAction({ kind: 'account_patch', accId: acc.id, patch, label: `ماتريال "${acc.name}" ← ${nextMat}` });
    } else showToast(err.message);
  }
}

async function submitBcrQuickTask(e, accId) {
  e.preventDefault();
  if (IS_READONLY) return;
  const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(accId));
  const inp = document.getElementById('bcrQuickTaskInput');
  const sel = document.getElementById('bcrQuickTaskType');
  const details = (inp ? inp.value : '').trim();
  if (!acc || !details) return;
  const payload = {
    task_date: APP_DATA.today,
    account_name: acc.name,
    type: (sel && sel.value) || 'متابعة',
    details,
    priority: 'متوسط',
    status: 'جديد'
  };
  if (inp) inp.value = '';
  const applyLocal = () => {
    APP_DATA.tasks.unshift(normalizeTask(Object.assign({ id: 'local_' + Date.now() }, payload)));
    if (typeof saveOfflineSnapshot === 'function') saveOfflineSnapshot();
    renderAll();
  };
  if (!navigator.onLine && typeof enqueueOfflineAction === 'function') {
    applyLocal();
    enqueueOfflineAction({ kind: 'insert_task', payload, accId: '', accUpd: {}, label: `مهمة: ${acc.name}` });
    return;
  }
  try {
    const { error } = await sb.from('tasks').insert(payload);
    if (error) throw error;
    await loadAllData(true);
    showToast(`✅ أُضيفت المهمة لـ "${acc.name}"`);
  } catch (err) {
    if (typeof isOfflineNetworkError === 'function' && isOfflineNetworkError(err) && typeof enqueueOfflineAction === 'function') {
      applyLocal();
      enqueueOfflineAction({ kind: 'insert_task', payload, accId: '', accUpd: {}, label: `مهمة: ${acc.name}` });
    } else showToast(err.message);
  }
}

function addBrandToWorkSessionQuick(accId) {
  const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(accId));
  if (!acc || IS_READONLY) return;
  if (typeof loadWorkSessionStorage === 'function') loadWorkSessionStorage();
  if (typeof WS_STATE !== 'undefined') {
    WS_STATE.queue.unshift({
      id: 'ws_bcr_' + Date.now(),
      title: `متابعة وشغل ${acc.name}`,
      accId: String(acc.id),
      mode: 'countdown',
      durationMs: 25 * 60000,
      elapsedBeforeMs: 0,
      startedAt: Date.now(),
      paused: false,
      finished: false
    });
    if (typeof saveWorkSessionStorage === 'function') saveWorkSessionStorage();
    if (typeof renderWorkSessionModal === 'function') renderWorkSessionModal();
    showToast(`▶ تمت إضافة "${acc.name}" في أول طابور «بداية شغل» (25 د)`);
  }
}

function renderBrandCommandRoom() {
  const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(BCR_ACTIVE_ID));
  if (!acc) return;
  const rep = acc.fbAdsReport || {};
  const meta = (rep._meta && typeof rep._meta === 'object') ? rep._meta : {};
  const cur = rep.currency || 'EGP';
  const h = computeAccountHealth(acc);
  const tp = isTrackPosts(acc), ts = isTrackStories(acc), td = isTrackAds(acc);
  const pinned = isBrandPinned(acc), paused = isBrandPaused(acc);
  const idx = BCR_FLOW_IDS.indexOf(String(acc.id));

  document.getElementById('bcrAvatar').innerHTML = avatarHTML(acc, '');
  document.getElementById('bcrTitle').textContent = acc.name;
  const hBadge = document.getElementById('bcrHealthBadge');
  if (hBadge) { hBadge.className = `radar-score ${h.level}`; hBadge.textContent = `${h.score}%`; }
  document.getElementById('bcrPinBadge').classList.toggle('hidden', !pinned);
  document.getElementById('bcrPausedBadge').classList.toggle('hidden', !paused);
  document.getElementById('bcrFlowPos').textContent = `${idx >= 0 ? idx + 1 : 1} / ${Math.max(1, BCR_FLOW_IDS.length)}`;
  document.getElementById('bcrReviewWrap').innerHTML = reviewBtnHTML(acc, false);

  const subParts = [];
  if (acc.fbFollowers > 0) subParts.push(`FB ${fmtNum(acc.fbFollowers)}`);
  if (acc.igUsername) subParts.push(`@${acc.igUsername} (${fmtNum(acc.igFollowers)})`);
  if (meta.brandBrain && meta.brandBrain.niche) subParts.push(meta.brandBrain.niche);
  document.getElementById('bcrSub').textContent = subParts.join(' • ') || 'غرفة التركيز الكامل على البراند';

  const links = getBrandWorkspaceLinks(acc);
  const pT = (rep.periods && rep.periods.today) || {};
  const p7 = (rep.periods && rep.periods.last7d) || {};
  const spendToday = Number(pT.spend !== undefined ? pT.spend : (acc.fbAdSpendToday || 0));
  const spend7d = Number(p7.spend || 0);
  const eb = getEffectiveBalanceInfo(acc);
  const als = getAlerts(acc);
  const openTasks = (APP_DATA.tasks || []).filter(t => t.accountName === acc.name && t.status !== 'تم');
  const scratchVal = String(meta.scratchpad || '');
  const scratchAt = String(meta.scratchpadAt || '');

  const body = document.getElementById('bcrBody');
  if (!body) return;
  body.innerHTML = `
    <!-- Sticky Scratchpad -->
    <div class="bcr-scratchpad">
      <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:6px;">
        <strong style="font-size:12.5px; color:#FFD60A;">📝 نوتة «وقفت فين آخر مرة» (Sticky Scratchpad)</strong>
        <span id="bcrScratchStatus" style="font-size:11px; color:var(--muted);">${scratchAt ? 'آخر حفظ: ' + esc(scratchAt) : 'حفظ تلقائي أثناء الكتابة'}</span>
      </div>
      <textarea id="bcrScratchInput" ${IS_READONLY ? 'readonly' : ''} placeholder="اكتب هنا فين وقفت آخر مرة مع البراند (مثلاً: مستني العميل يبعت الأسعار، فيديو الريلز في الريندر...)" oninput="onBcrScratchpadInput('${acc.id}')">${esc(scratchVal)}</textarea>
    </div>

    <!-- 1-Click Workspace Launcher -->
    <div class="bcr-launcher-bar">
      <button type="button" class="btn btn-primary btn-xs" onclick="launchBrandWorkspace('${acc.id}')">🚀 فتح مساحة الشغل بضغطة (${links.length})</button>
      ${links.map(l => `<a class="btn btn-secondary btn-xs" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">${l.icon} ${esc(l.label)}</a>`).join('')}
      ${!IS_READONLY ? `<button type="button" class="btn btn-secondary btn-xs" onclick="promptSetBrandDriveUrl('${acc.id}')">${meta.driveUrl ? '✏️ تعديل Drive' : '+ رابط Drive'}</button>` : ''}
      ${!IS_READONLY ? `<button type="button" class="btn btn-secondary btn-xs" style="margin-right:auto;" onclick="toggleBrandPin('${acc.id}')">${pinned ? 'إلغاء VIP' : '📌 تثبيت VIP'}</button>` : ''}
      ${!IS_READONLY ? `<button type="button" class="btn btn-secondary btn-xs" onclick="toggleBrandPaused('${acc.id}')">${paused ? '▶ استئناف' : '⏸ إيقاف مؤقت'}</button>` : ''}
    </div>

    <div class="bcr-grid">
      <!-- Panel 1: Ads & Balance -->
      <div class="bcr-panel">
        <div class="bcr-panel-head">
          <span class="bcr-panel-title">💳 الإعلانات والرصيد</span>
          <span class="badge ${als.length ? 'badge-danger' : 'badge-ok'}">${als.length ? als.length + ' تنبيه' : 'مستقر'}</span>
        </div>
        ${td ? `
          <div class="bcr-kpi-strip">
            <div class="bcr-kpi"><div class="lbl">صرف اليوم</div><div class="val">${spendToday.toLocaleString()} ${esc(cur)}</div></div>
            <div class="bcr-kpi"><div class="lbl">آخر 7 أيام</div><div class="val" style="color:#64B5FF;">${spend7d.toLocaleString()}</div></div>
            <div class="bcr-kpi"><div class="lbl">${eb.isFunds ? 'Meta Funds' : 'الرصيد'}</div><div class="val" style="color:${eb.balance <= 20 ? 'var(--danger)' : '#5CE07B'};">${Number(eb.balance || 0).toLocaleString()}</div></div>
          </div>
          ${als.length ? `<div style="display:flex; flex-direction:column; gap:5px; margin-bottom:10px;">${als.slice(0, 3).map(al => `<div class="${al.level === 'danger' ? 'alert-pill' : 'warn-pill'}" style="cursor:default; font-size:11.5px; padding:6px 9px;">${esc(al.title || al.text)}</div>`).join('')}</div>` : ''}
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <button type="button" class="btn btn-primary btn-xs" onclick="openCampaignsModal('${acc.id}')">📊 الحملات</button>
            ${!IS_READONLY ? `<button type="button" class="btn btn-ok btn-xs" onclick="openSalesRoasModal('${acc.id}','sales')">💰 المبيعات/ROAS</button>` : ''}
            <button type="button" class="btn btn-purple btn-xs" onclick="openAdsSimulatorModal('${acc.id}')">🧮 المحاكي</button>
            <button type="button" class="btn btn-secondary btn-xs" onclick="openSalesRoasModal('${acc.id}','competitors')">🕵️ المنافسين</button>
            <button type="button" class="btn btn-secondary btn-xs" onclick="exportInteractiveClientDeck('${acc.id}')">🎬 عرض للعميل</button>
            ${!IS_READONLY ? `<button type="button" class="btn btn-ai btn-xs" onclick="runAiMediaBuyer('${acc.id}')">✨ AI</button>` : ''}
            ${!IS_READONLY ? `<button type="button" class="btn btn-secondary btn-xs" onclick="promptRecharge('${acc.id}')">💳 شحن</button>` : ''}
          </div>
        ` : `<div style="font-size:12px; color:var(--muted);">متابعة الإعلانات غير مفعّلة لهذا الحساب.</div>`}
      </div>

      <!-- Panel 2: Content, Stories & Material -->
      <div class="bcr-panel">
        <div class="bcr-panel-head">
          <span class="bcr-panel-title">📝 المحتوى والستوري والماتريال</span>
          ${tp ? `<span class="badge ${acc.status === 'متأخر - انشر فوراً' ? 'badge-danger' : (acc.status === 'مطلوب النهاردة' ? 'badge-warn' : 'badge-ok')}">${esc(pubStatusDisplay(acc.status))}</span>` : ''}
        </div>
        <div class="bcr-kpi-strip">
          <div class="bcr-kpi"><div class="lbl">آخر نشر</div><div class="val" style="font-size:12px;">${esc(acc.lastPublish || '—')}</div></div>
          <div class="bcr-kpi"><div class="lbl">النشر القادم</div><div class="val" style="font-size:12px;">${esc(acc.nextPublish || '—')}</div></div>
          <div class="bcr-kpi"><div class="lbl">الماتريال</div><div class="val" style="color:${acc.materialLeft <= 2 ? 'var(--danger)' : '#5CE07B'};">${acc.materialLeft}</div></div>
        </div>
        ${ts ? `<div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center; margin-bottom:10px; font-size:12px;">${liveStoriesBadgesHTML(acc)} ${storyBadgeHTML(acc)}</div>` : ''}
        ${!IS_READONLY ? `<div style="display:flex; gap:6px; flex-wrap:wrap;">
          ${tp ? `<button type="button" class="btn btn-ok btn-xs" onclick="markPublished('${acc.id}')">✔ نُشر اليوم</button>` : ''}
          ${ts ? `<button type="button" class="btn btn-primary btn-xs" onclick="openStoryModal('${acc.id}')">📱 جدولة ستوري</button>` : ''}
          ${tp ? `<button type="button" class="btn btn-secondary btn-xs" onclick="quickAdjustBrandMaterial('${acc.id}', -1)">-1 ماتريال</button><button type="button" class="btn btn-secondary btn-xs" onclick="quickAdjustBrandMaterial('${acc.id}', 1)">+1</button><button type="button" class="btn btn-secondary btn-xs" onclick="quickAdjustBrandMaterial('${acc.id}', 5)">+5</button>` : ''}
          ${tp ? `<button type="button" class="btn btn-ai btn-xs" onclick="openAiContentCalendar('${acc.id}')">✨ أفكار AI</button>` : ''}
        </div>` : ''}
      </div>
    </div>

    <!-- Panel 3: Brand Tasks & Focus Timers -->
    <div class="bcr-panel">
      <div class="bcr-panel-head">
        <span class="bcr-panel-title">📌 مهام البراند والمؤقت (${openTasks.length} مفتوحة)</span>
        ${!IS_READONLY ? `<div style="display:flex; gap:6px; flex-wrap:wrap;">
          <button type="button" class="btn btn-purple btn-xs" onclick="openTimerForAccount('${acc.id}')">⏱ مؤقت التركيز</button>
          <button type="button" class="btn btn-secondary btn-xs" onclick="addBrandToWorkSessionQuick('${acc.id}')">▶ ضيف لبداية شغل</button>
          <button type="button" class="btn btn-secondary btn-xs" onclick="openAccountModal('${acc.id}','edit')">✏️ تعديل الحساب</button>
        </div>` : ''}
      </div>
      ${!IS_READONLY ? `<form onsubmit="submitBcrQuickTask(event, '${acc.id}')" style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:10px;">
        <select id="bcrQuickTaskType" style="width:120px;">
          <option value="متابعة">متابعة</option>
          <option value="نشر بوست">نشر بوست</option>
          <option value="ستوريهات">ستوريهات</option>
          <option value="تصوير">تصوير</option>
          <option value="مونتاج">مونتاج</option>
          <option value="تصميم">تصميم</option>
          <option value="إعلانات ممولة">إعلانات</option>
        </select>
        <input type="text" id="bcrQuickTaskInput" placeholder="أضف مهمة سريعة لـ ${esc(acc.name)} واضغط Enter..." style="flex:1; min-width:180px;" required />
        <button type="submit" class="btn btn-primary btn-sm">+ إضافة</button>
      </form>` : ''}
      <div style="display:flex; flex-direction:column; gap:6px;">
        ${openTasks.length ? openTasks.map(t => taskRowHTML(t)).join('') : '<div style="font-size:12px; color:var(--muted); text-align:center; padding:10px;">🎉 لا توجد مهام مفتوحة على هذا البراند.</div>'}
      </div>
    </div>`;
}

// ====== 3. Batching Mode (Stories / Publishing / Ads Review) ======
let BATCHING_MODE = 'stories';

function openBatchingModal(mode) {
  if (IS_READONLY) return;
  closeAllPopovers();
  BATCHING_MODE = mode || 'stories';
  document.getElementById('batchingModal').classList.remove('hidden');
  setBatchingMode(BATCHING_MODE);
}

function closeBatchingModal() {
  const m = document.getElementById('batchingModal');
  if (m) m.classList.add('hidden');
}

function setBatchingMode(mode) {
  BATCHING_MODE = mode || 'stories';
  document.querySelectorAll('#batchingModeTabs .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.bmode === BATCHING_MODE));
  renderBatchingBody();
  if (typeof refreshAllSlidingPills === 'function') requestAnimationFrame(refreshAllSlidingPills);
}

async function batchQuickStory(accId, days) {
  if (IS_READONLY) return;
  const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(accId));
  if (!acc) return;
  const until = addDaysClient(APP_DATA.today, Number(days) || 0);
  const patch = { stories_status: days > 0 ? 'مجدول' : 'تم النشر اليوم', story_scheduled_until: until };
  acc.stories = patch.stories_status;
  acc.storyScheduledUntil = until;
  if (typeof saveOfflineSnapshot === 'function') saveOfflineSnapshot();
  renderAll();
  if (!navigator.onLine && typeof enqueueOfflineAction === 'function') {
    enqueueOfflineAction({ kind: 'story_update', accId: acc.id, patch, logPayload: null, label: `ستوري "${acc.name}" حتى ${until}` });
    return;
  }
  try {
    const { error } = await sb.from('accounts').update(patch).eq('id', acc.id);
    if (error) throw error;
    await loadAllData(true);
    showToast(`📱 تم تأمين ستوري "${acc.name}" حتى ${until}`);
  } catch (err) {
    if (typeof isOfflineNetworkError === 'function' && isOfflineNetworkError(err) && typeof enqueueOfflineAction === 'function') {
      enqueueOfflineAction({ kind: 'story_update', accId: acc.id, patch, logPayload: null, label: `ستوري "${acc.name}"` });
    } else showToast(err.message);
  }
}

function renderBatchingBody() {
  const body = document.getElementById('batchingBody');
  if (!body) return;
  const active = getActiveAccounts();

  if (BATCHING_MODE === 'stories') {
    const list = active.filter(a => isTrackStories(a) && a.stories !== 'متوقف');
    list.sort((a, b) => {
      const ua = (a.fbLiveStoriesCount === 0 || isStoryUrgent(a)) ? 0 : (isStorySoon(a) ? 1 : 2);
      const ub = (b.fbLiveStoriesCount === 0 || isStoryUrgent(b)) ? 0 : (isStorySoon(b) ? 1 : 2);
      return (ua - ub) || (Number(isBrandPinned(b)) - Number(isBrandPinned(a)));
    });
    body.innerHTML = list.length ? list.map(a => {
      const urg = a.fbLiveStoriesCount === 0 || isStoryUrgent(a);
      const soon = !urg && isStorySoon(a);
      return `<div class="batch-row ${urg ? 'is-urgent' : (soon ? 'is-warn' : '')}">
        <div class="acc-title-wrap" style="flex:1; min-width:160px; cursor:pointer;" onclick="closeBatchingModal(); openBrandCommandRoom('${a.id}');">
          ${avatarHTML(a, 'sm')}
          <div style="min-width:0;">
            <div style="font-weight:800; font-size:13px;">${esc(a.name)} ${isBrandPinned(a) ? '<span class="vip-pin-badge">📌</span>' : ''}</div>
            <div style="margin-top:3px; display:flex; gap:5px; flex-wrap:wrap;">${liveStoriesBadgesHTML(a)} ${storyBadgeHTML(a)}</div>
          </div>
        </div>
        <div style="display:flex; gap:5px; flex-wrap:wrap;">
          <button type="button" class="btn btn-ok btn-xs" onclick="batchQuickStory('${a.id}', 0)">اليوم</button>
          <button type="button" class="btn btn-secondary btn-xs" onclick="batchQuickStory('${a.id}', 3)">+3د</button>
          <button type="button" class="btn btn-primary btn-xs" onclick="batchQuickStory('${a.id}', 7)">+7د</button>
          <button type="button" class="btn btn-secondary btn-xs" onclick="openStoryModal('${a.id}')">📅</button>
        </div>
      </div>`;
    }).join('') : '<div style="text-align:center; color:var(--muted); padding:20px;">لا توجد حسابات بمتابعة ستوري.</div>';
  } else if (BATCHING_MODE === 'publish') {
    const list = active.filter(a => isTrackPosts(a));
    const rank = (a) => a.status === 'متأخر - انشر فوراً' ? 0 : (a.status === 'مطلوب النهاردة' ? 1 : (a.materialLeft <= 2 ? 2 : 3));
    list.sort((a, b) => (rank(a) - rank(b)) || (Number(isBrandPinned(b)) - Number(isBrandPinned(a))));
    body.innerHTML = list.length ? list.map(a => {
      const urg = a.status === 'متأخر - انشر فوراً';
      const warn = a.status === 'مطلوب النهاردة' || a.materialLeft <= 2;
      return `<div class="batch-row ${urg ? 'is-urgent' : (warn ? 'is-warn' : '')}">
        <div class="acc-title-wrap" style="flex:1; min-width:160px; cursor:pointer;" onclick="closeBatchingModal(); openBrandCommandRoom('${a.id}');">
          ${avatarHTML(a, 'sm')}
          <div style="min-width:0;">
            <div style="font-weight:800; font-size:13px;">${esc(a.name)} ${isBrandPinned(a) ? '<span class="vip-pin-badge">📌</span>' : ''}</div>
            <div style="font-size:11.5px; color:var(--muted); margin-top:2px;">${esc(pubStatusDisplay(a.status))} • آخر نشر: ${esc(a.lastPublish || '—')} • ماتريال: <strong style="color:${a.materialLeft <= 2 ? 'var(--danger)' : 'var(--text)'};">${a.materialLeft}</strong></div>
          </div>
        </div>
        <div style="display:flex; gap:5px; flex-wrap:wrap;">
          <button type="button" class="btn btn-ok btn-xs" onclick="markPublished('${a.id}')">✔ نُشر اليوم</button>
          <button type="button" class="btn btn-secondary btn-xs" onclick="quickAdjustBrandMaterial('${a.id}', 5)">+5 ماتريال</button>
        </div>
      </div>`;
    }).join('') : '<div style="text-align:center; color:var(--muted); padding:20px;">لا توجد حسابات بمتابعة نشر.</div>';
  } else {
    const list = active.filter(a => isTrackAds(a) && (a.adAccountId || a.dailyAdSpend > 0 || a.fbActiveCampaigns > 0));
    list.sort((a, b) => (alertCount(b) - alertCount(a)) || (Number(isBrandPinned(b)) - Number(isBrandPinned(a))));
    body.innerHTML = list.length ? list.map(a => {
      const ac = alertCount(a);
      const eb = getEffectiveBalanceInfo(a);
      const cur = (a.fbAdsReport && a.fbAdsReport.currency) || 'EGP';
      return `<div class="batch-row ${ac > 0 ? 'is-urgent' : (eb.balance <= 20 ? 'is-warn' : '')}">
        <div class="acc-title-wrap" style="flex:1; min-width:160px; cursor:pointer;" onclick="openCampaignsModal('${a.id}')">
          ${avatarHTML(a, 'sm')}
          <div style="min-width:0;">
            <div style="font-weight:800; font-size:13px;">${esc(a.name)} ${ac > 0 ? `<span class="badge badge-danger">${ac} تنبيه</span>` : '<span class="badge badge-ok">تمام</span>'}</div>
            <div style="font-size:11.5px; color:var(--muted); margin-top:2px;">صرف اليوم: ${(a.fbAdSpendToday || 0).toLocaleString()} ${esc(cur)} • ${eb.isFunds ? 'Funds' : 'الرصيد'}: ${Number(eb.balance || 0).toLocaleString()}</div>
          </div>
        </div>
        <div style="display:flex; gap:5px; flex-wrap:wrap; align-items:center;">
          <button type="button" class="btn btn-primary btn-xs" onclick="openCampaignsModal('${a.id}')">📊 الحملات</button>
          ${reviewBtnHTML(a, true)}
        </div>
      </div>`;
    }).join('') : '<div style="text-align:center; color:var(--muted); padding:20px;">لا توجد حسابات إعلانية نشطة.</div>';
  }
}

// ====== 4. Egyptian Seasons Radar (10-Day Prep Alerts + AI Ideas + Quick Task) ======
const EGYPT_SEASONS_CALENDAR = [
  { id: 'new_year_27', date: '2027-01-01', name: '🎉 رأس السنة الميلادية 2027', tag: 'مطاعم • كافيهات • فنادق • هدايا', prep: 'جهّز عروض ليلة رأس السنة وبوكسات العائلات قبلها بـ 5 أيام وفعّل حملات الوصول بدري.' },
  { id: 'midyear_27', date: '2027-01-24', name: '🧳 إجازة نصف العام', tag: 'خروجات • مطاعم • ترفيه', prep: 'ركّز على عروض الصحاب والعائلات والريلز الخفيفة للخروجات.' },
  { id: 'valentine_27', date: '2027-02-14', name: '❤️ عيد الحب (Valentine)', tag: 'هدايا • مطاعم • ملابس • كافيهات', prep: 'صوّر أفكار هدايا وعروض ثنائية (Couple Offers) واطلق رسائل الحجز قبلها بأسبوع.' },
  { id: 'ramadan_27', date: '2027-02-18', name: '🌙 شهر رمضان المبارك 2027', tag: 'كل المجالات — ذروة السوق', prep: 'موسم السنة الأهم! صوّر منيو الفطار والسحور، وجدول حملات ما قبل الفطار وساعات السهر من بدري.' },
  { id: 'eid_fitr_27', date: '2027-03-20', name: '🕌 عيد الفطر المبارك', tag: 'ملابس • مطاعم • حلويات • فنادق', prep: 'عروض لبس العيد في العشر الأواخر، وبوستات تهنئة وحجوزات خروجات أيام العيد.' },
  { id: 'mothers_day_27', date: '2027-03-21', name: '💐 عيد الأم', tag: 'هدايا • أزياء • مطاعم • أثاث', prep: 'فيديوهات عاطفية قصيرة وعروض باكدجات الهدايا بتوصيل سريع.' },
  { id: 'sham_nessim_27', date: '2027-05-03', name: '🌸 شم النسيم', tag: 'مطاعم • خروجات • فنادق', prep: 'بوستات خفيفة وعروض التجمعات العائلية والديليفري.' },
  { id: 'eid_adha_27', date: '2027-05-27', name: '🐑 عيد الأضحى المبارك', tag: 'مطاعم • ملابس • سفر • فنادق', prep: 'حملات اللمة والمشويات وعروض المصايف وإجازة العيد.' },
  { id: 'summer_27', date: '2027-06-15', name: '☀️ انطلاق موسم الصيف', tag: 'مشروبات • ملابس صيفي • كافيهات', prep: 'كرياتيف بألوان صيفية ومنعشة وريلز سريعة.' },
  { id: 'back_school_27', date: '2027-09-20', name: '🎒 العودة للمدارس والجامعات', tag: 'ملابس • تكنولوجيا • مطاعم طلبة', prep: 'عروض للطلبة واللانش بوكس والوجبات السريعة.' },
  { id: 'black_friday_27', date: '2027-11-26', name: '🏷️ الجمعة البيضاء (White/Black Friday)', tag: 'تجزئة • إلكترونيات • أزياء • أثاث', prep: 'جهّز قائمة العروض القوية وحملة Teaser قبلها بـ 7 أيام عشان تكلفة الإعلان بتعلى جداً.' },
  { id: 'christmas_27', date: '2027-12-25', name: '🎄 الكريسماس وتصفيات آخر السنة', tag: 'كل المجالات', prep: 'تصفيات نهاية العام + أجواء احتفالية + باكدجات هدايا.' }
];

function getUpcomingSeasonsList() {
  const today = APP_DATA.today || getLocalToday();
  return EGYPT_SEASONS_CALENDAR.map(s => {
    const daysLeft = diffDays(today, s.date);
    return Object.assign({}, s, { daysLeft });
  }).filter(s => s.daysLeft >= -2 && s.daysLeft <= 120).sort((a, b) => a.daysLeft - b.daysLeft);
}

function renderSeasonsRadarBanner() {
  const box = document.getElementById('seasonsRadarBanner');
  if (!box) return;
  const upcoming = getUpcomingSeasonsList();
  const soon = upcoming.filter(s => s.daysLeft <= 10);
  if (!soon.length) {
    box.classList.add('hidden');
    return;
  }
  const top = soon[0];
  const lbl = top.daysLeft <= 0 ? 'شغّال الآن!' : `متبقي ${top.daysLeft} ${top.daysLeft === 1 ? 'يوم' : 'أيام'}`;
  box.classList.remove('hidden');
  box.innerHTML = `
    <div style="min-width:0; flex:1;">
      <div style="font-size:12.5px; font-weight:800; color:var(--text);">
        🗓️ تنبيه موسم قريب: ${esc(top.name)} <span class="badge badge-warn" style="margin-right:4px;">${esc(lbl)}</span>
      </div>
      <div style="font-size:11.5px; color:var(--muted); margin-top:2px;">${esc(top.prep)}</div>
    </div>
    <button type="button" class="btn btn-warn btn-xs" onclick="openSeasonsRadarModal()">فتح رادار المواسم</button>`;
}

function openSeasonsRadarModal() {
  closeAllPopovers();
  const sel = document.getElementById('seasonsBrandSelect');
  if (sel) {
    const accs = getActiveAccounts();
    sel.innerHTML = `<option value="">عام (كل الحسابات)</option>` + accs.map(a => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('');
  }
  const body = document.getElementById('seasonsRadarBody');
  const list = getUpcomingSeasonsList();
  if (body) {
    body.innerHTML = list.length ? list.map(s => {
      const isSoon = s.daysLeft <= 10;
      const badgeTxt = s.daysLeft <= 0 ? '🔥 الآن' : (isSoon ? `⏰ بعد ${s.daysLeft} يوم` : `بعد ${s.daysLeft} يوم`);
      return `<div class="season-card ${isSoon ? 'is-soon' : ''}">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; margin-bottom:5px;">
          <strong style="font-size:13.5px; color:var(--text);">${esc(s.name)}</strong>
          <div style="display:flex; gap:5px; align-items:center;">
            <span class="badge badge-muted">${esc(s.date)}</span>
            <span class="badge ${isSoon ? 'badge-warn' : 'badge-blue'}">${esc(badgeTxt)}</span>
          </div>
        </div>
        <div style="font-size:11px; color:#64B5FF; font-weight:700; margin-bottom:4px;">🎯 ${esc(s.tag)}</div>
        <div style="font-size:12px; color:var(--muted); line-height:1.6; margin-bottom:9px;">${esc(s.prep)}</div>
        ${!IS_READONLY ? `<div style="display:flex; gap:6px; flex-wrap:wrap;">
          <button type="button" class="btn btn-ai btn-xs" data-season-ai="${esc(s.id)}">✨ أفكار حملة للموسم بالـ AI</button>
          <button type="button" class="btn btn-secondary btn-xs" data-season-task="${esc(s.id)}">+ أضف مهمة تجهيز</button>
        </div>` : ''}
      </div>`;
    }).join('') : '<div style="text-align:center; color:var(--muted); padding:20px;">لا توجد مواسم مجدولة خلال الـ 120 يوم القادمة.</div>';
  }
  document.getElementById('seasonsRadarModal').classList.remove('hidden');
}

function closeSeasonsRadarModal() {
  const m = document.getElementById('seasonsRadarModal');
  if (m) m.classList.add('hidden');
}

async function addSeasonPrepTask(seasonId) {
  if (IS_READONLY) return;
  const s = EGYPT_SEASONS_CALENDAR.find(x => x.id === seasonId);
  if (!s) return;
  const accId = (document.getElementById('seasonsBrandSelect') || {}).value || '';
  const acc = accId ? (APP_DATA.accounts || []).find(a => String(a.id) === String(accId)) : null;
  const payload = {
    task_date: APP_DATA.today,
    account_name: acc ? acc.name : 'عام',
    type: 'تصوير',
    details: `تجهيز موسم ${s.name} (${s.date}) — ${s.prep}`,
    priority: 'عاجل',
    status: 'جديد'
  };
  if (!navigator.onLine && typeof enqueueOfflineAction === 'function') {
    APP_DATA.tasks.unshift(normalizeTask(Object.assign({ id: 'local_' + Date.now() }, payload)));
    if (typeof saveOfflineSnapshot === 'function') saveOfflineSnapshot();
    renderAll();
    enqueueOfflineAction({ kind: 'insert_task', payload, accId: '', accUpd: {}, label: `تجهيز ${s.name}` });
    return;
  }
  setLoading(true, 'إضافة مهمة تجهيز الموسم...');
  try {
    const { error } = await sb.from('tasks').insert(payload);
    if (error) throw error;
    await loadAllData(true);
    setLoading(false);
    showToast(`✅ تم إضافة مهمة تجهيز ${s.name} لجدول مهامك`);
  } catch (err) { setLoading(false); showToast(err.message); }
}

async function runAiSeasonCampaignIdeas(seasonId) {
  const s = EGYPT_SEASONS_CALENDAR.find(x => x.id === seasonId);
  if (!s) return;
  const accId = (document.getElementById('seasonsBrandSelect') || {}).value || '';
  const acc = accId ? (APP_DATA.accounts || []).find(a => String(a.id) === String(accId)) : null;
  closeSeasonsRadarModal();
  const brandTitle = acc ? acc.name : 'كل حساباتك';
  openAiStudioShell(`🗓️ خطة موسم ${s.name}`, `مخصصة لـ: ${brandTitle} (${s.date})`, '', () => runAiSeasonCampaignIdeas(seasonId));
  try {
    const brandCtx = acc ? getBrandBrainText(acc) : `الحسابات النشطة: ${getActiveAccounts().map(a => a.name).join('، ')}`;
    const prompt = `أنت Creative Strategist وMedia Buyer في مصر.
عايزين نستعد بدري لموسم: "${s.name}" بتاريخ ${s.date}.
البراند المستهدف: ${brandTitle}.
${brandCtx}

اعطني خطة سريعة ومركزة بالمصري الاحترافي:
1. 💡 3 أفكار عروض / محتوى ريلز تبيع فعلاً في الموسم ده.
2. 📅 جدول تجهيز سريع (إمتى نصوّر، إمتى نبدأ Teaser، وإمتى نطلق الإعلان).
3. 🎯 زاوية الإعلان الممول اللي تجيب أرخص رسائل قبل زحمة المنافسين.`;
    const txt = await callGeminiRaw(prompt, { maxTokens: 900, temperature: 0.7 });
    setAiStudioText(txt);
  } catch (err) { setAiStudioText('❌ ' + err.message); }
}

// Keep open Command Room or Batching synced automatically whenever renderAll() runs
function refreshOpenPhase2Views() {
  const bcr = document.getElementById('brandCommandRoomModal');
  if (bcr && !bcr.classList.contains('hidden') && BCR_ACTIVE_ID) {
    // Preserve active scratchpad textarea value if user is typing in it
    const activeEl = document.activeElement;
    const isTypingScratch = activeEl && activeEl.id === 'bcrScratchInput';
    if (!isTypingScratch) renderBrandCommandRoom();
  }
  const bm = document.getElementById('batchingModal');
  if (bm && !bm.classList.contains('hidden')) {
    renderBatchingBody();
  }
}

document.addEventListener('click', (e) => {
  const aiBtn = e.target.closest('[data-season-ai]');
  if (aiBtn) { runAiSeasonCampaignIdeas(aiBtn.dataset.seasonAi); return; }
  const tBtn = e.target.closest('[data-season-task]');
  if (tBtn) { addSeasonPrepTask(tBtn.dataset.seasonTask); }
});
