// ============================================================================
// V13.2 — Phase 3 Module:
//   1. Smart Silent Stop (3-Hour Recharge Grace Period + Snooze for Today)
//   2. Weekly Material Audit (Batch Inventory + Days Runway + Shooting Tasks)
//   3. Proactive AI Co-Pilot & Slip Detector (Human Partner Experience)
// ============================================================================

const SS_SNOOZE_KEY = 'smm_silent_stop_snooze_v132';
const COPILOT_DISMISS_KEY = 'smm_copilot_dismiss_v132';
const MAT_AUDIT_DATE_KEY = 'smm_last_mat_audit_date_v132';

function isBrandInRechargeGrace(acc) {
  const ts = acc && acc.fbAdsReport && acc.fbAdsReport._meta && Number(acc.fbAdsReport._meta.lastRechargedAtMs || 0);
  if (!ts) return false;
  return (Date.now() - ts) < (3 * 3600000);
}

function getSilentStopSnoozeMap() {
  try {
    const raw = JSON.parse(localStorage.getItem(SS_SNOOZE_KEY) || '{}');
    const today = APP_DATA.today || getLocalToday();
    if (raw && raw.date === today && raw.keys) return raw.keys;
  } catch (e) {}
  return {};
}

function isSilentStopSnoozedToday(accId, campKey) {
  const map = getSilentStopSnoozeMap();
  return Boolean(map[`${accId}:${campKey}`]);
}

function snoozeSilentStopToday(accId, campKey) {
  const today = APP_DATA.today || getLocalToday();
  const map = getSilentStopSnoozeMap();
  map[`${accId}:${campKey}`] = true;
  try { localStorage.setItem(SS_SNOOZE_KEY, JSON.stringify({ date: today, keys: map })); } catch (e) {}
  renderAll();
  if (typeof ACTIVE_CAMP_ID !== 'undefined' && String(ACTIVE_CAMP_ID) === String(accId)) {
    const m = document.getElementById('campaignsModal');
    if (m && !m.classList.contains('hidden')) renderCampaignsModal();
  }
  showToast('🔕 تم تجاهل تنبيه التوقف الصامت لهذه الحملة حتى نهاية اليوم');
}

function getLastMaterialAuditDate() {
  const meta = typeof getAiMetaFromSettings === 'function' ? getAiMetaFromSettings() : {};
  if (meta.last_material_audit_date) return String(meta.last_material_audit_date);
  try { return String(localStorage.getItem(MAT_AUDIT_DATE_KEY) || ''); } catch (e) { return ''; }
}

function renderMaterialAuditNudge() {
  const box = document.getElementById('materialAuditNudge');
  if (!box || IS_READONLY) return;
  const last = getLastMaterialAuditDate();
  const today = APP_DATA.today || getLocalToday();
  const daysSince = last ? diffDays(last, today) : 99;
  const lowCnt = getActiveAccounts().filter(a => isTrackPosts(a) && (Number(a.materialLeft) || 0) <= 2).length;
  if (daysSince < 7 && lowCnt === 0) {
    box.classList.add('hidden');
    return;
  }
  box.classList.remove('hidden');
  box.innerHTML = `<span>📦 ${daysSince >= 7 ? (last ? `فات ${daysSince} يوم على آخر جرد ماتريال` : 'معملتش جرد ماتريال أسبوعي لسه') : `عندك ${lowCnt} براندات الماتريال فيها 2 أو أقل`} — اضغط للجرد السريع.</span>
    <span class="badge badge-warn">افتح الجرد</span>`;
}

function openMaterialAuditModal() {
  if (IS_READONLY) return;
  closeAllPopovers();
  const list = getActiveAccounts().filter(a => isTrackPosts(a));
  list.sort((a, b) => ((Number(a.materialLeft) || 0) - (Number(b.materialLeft) || 0)) || (Number(isBrandPinned(b)) - Number(isBrandPinned(a))));
  const last = getLastMaterialAuditDate();
  const sub = document.getElementById('matAuditSub');
  if (sub) sub.textContent = last ? `آخر جرد معتمد: ${last} • عدّل الأرقام واضغط اعتماد الجرد` : 'اضبط رصيد الماتريال الفعلي وحالة التصوير لكل براند مرة واحدة في الأسبوع';
  const body = document.getElementById('matAuditBody');
  if (body) {
    body.innerHTML = list.length ? `
      <div class="lb-table-wrap">
        <table class="lb-table">
          <thead><tr><th>البراند</th><th>المعدل</th><th>الرصيد الفعلي</th><th>يكفي</th><th>حالة التصوير</th></tr></thead>
          <tbody>
            ${list.map(a => {
              const mat = Math.max(0, Number(a.materialLeft) || 0);
              const rate = Math.max(0.5, Number(a.rateDays) || 1);
              const runway = Math.round(mat * rate);
              const rColor = runway <= 4 ? 'var(--danger)' : (runway <= 10 ? '#FFB84D' : '#5CE07B');
              return `<tr data-audit-acc="${esc(a.id)}">
                <td style="font-weight:800;">${esc(a.name)} ${isBrandPinned(a) ? '<span class="vip-pin-badge">📌</span>' : ''}</td>
                <td style="font-size:11.5px; color:var(--muted);">كل ${rate} يوم</td>
                <td>
                  <div style="display:flex; align-items:center; gap:4px;">
                    <button type="button" class="btn btn-secondary btn-xs" onclick="stepAuditMat('${a.id}', -1, ${rate})">-</button>
                    <input type="number" min="0" id="audMat_${a.id}" data-orig="${mat}" class="roi-inline-input" style="width:58px;" value="${mat}" oninput="refreshAuditRunway('${a.id}', ${rate})" />
                    <button type="button" class="btn btn-secondary btn-xs" onclick="stepAuditMat('${a.id}', 1, ${rate})">+</button>
                    <button type="button" class="btn btn-secondary btn-xs" onclick="stepAuditMat('${a.id}', 5, ${rate})">+5</button>
                  </div>
                </td>
                <td id="audRun_${a.id}" style="font-weight:800; color:${rColor}; white-space:nowrap;">${runway} يوم</td>
                <td>
                  <select id="audShoot_${a.id}" data-orig="${esc(a.shooting || '')}" style="padding:5px 7px; font-size:11.5px; min-width:112px;">
                    <option value="تم التصوير" ${a.shooting === 'تم التصوير' ? 'selected' : ''}>تم التصوير</option>
                    <option value="جاري التجهيز" ${a.shooting === 'جاري التجهيز' ? 'selected' : ''}>جاري التجهيز</option>
                    <option value="مطلوب تصوير" ${(a.shooting === 'مطلوب تصوير' || (!a.shooting && mat <= 2)) ? 'selected' : ''}>مطلوب تصوير</option>
                    <option value="لا يحتاج" ${a.shooting === 'لا يحتاج' ? 'selected' : ''}>لا يحتاج</option>
                    <option value="جاهز" ${a.shooting === 'جاهز' ? 'selected' : ''}>جاهز</option>
                  </select>
                </td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>` : '<div style="text-align:center; color:var(--muted); padding:20px;">لا توجد حسابات بمتابعة محتوى.</div>';
  }
  document.getElementById('materialAuditModal').classList.remove('hidden');
}

function closeMaterialAuditModal() {
  const m = document.getElementById('materialAuditModal');
  if (m) m.classList.add('hidden');
}

function stepAuditMat(accId, delta, rate) {
  const inp = document.getElementById('audMat_' + accId);
  if (!inp) return;
  const next = Math.max(0, (Number(inp.value) || 0) + delta);
  inp.value = next;
  refreshAuditRunway(accId, rate);
}

function refreshAuditRunway(accId, rate) {
  const inp = document.getElementById('audMat_' + accId);
  const cell = document.getElementById('audRun_' + accId);
  const shootSel = document.getElementById('audShoot_' + accId);
  if (!inp || !cell) return;
  const mat = Math.max(0, Number(inp.value) || 0);
  const runway = Math.round(mat * (Number(rate) || 1));
  cell.textContent = `${runway} يوم`;
  cell.style.color = runway <= 4 ? 'var(--danger)' : (runway <= 10 ? '#FFB84D' : '#5CE07B');
  if (shootSel && mat <= 2) shootSel.value = 'مطلوب تصوير';
}

async function commitWeeklyMaterialAudit() {
  if (IS_READONLY) return;
  const rows = Array.from(document.querySelectorAll('#matAuditBody tr[data-audit-acc]'));
  const updates = [];
  rows.forEach(tr => {
    const id = tr.dataset.auditAcc;
    const inp = document.getElementById('audMat_' + id);
    const sel = document.getElementById('audShoot_' + id);
    if (!inp || !sel) return;
    const newMat = Math.max(0, Math.round(Number(inp.value) || 0));
    const origMat = Number(inp.dataset.orig || 0);
    const newShoot = sel.value;
    const origShoot = sel.dataset.orig || '';
    if (newMat !== origMat || newShoot !== origShoot) {
      updates.push({ id, newMat, newShoot });
    }
  });
  const today = APP_DATA.today || getLocalToday();
  setLoading(true, `اعتماد الجرد الأسبوعي (${updates.length} تعديل)...`);
  try {
    for (const u of updates) {
      const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(u.id));
      if (!acc) continue;
      const rep = buildUpdatedReportWithLog(acc, 'material', `جرد ماتريال أسبوعي: ${u.newMat} (${u.newShoot})`);
      const patch = { material_left: u.newMat, shooting_status: u.newShoot, fb_ads_report: rep };
      if (!navigator.onLine && typeof enqueueOfflineAction === 'function') {
        acc.materialLeft = u.newMat; acc.shooting = u.newShoot; acc.fbAdsReport = normalizeAdsReport(rep);
        enqueueOfflineAction({ kind: 'account_patch', accId: acc.id, patch, label: `جرد "${acc.name}"` });
      } else {
        const { error } = await sb.from('accounts').update(patch).eq('id', acc.id);
        if (error) throw error;
      }
    }
    try { localStorage.setItem(MAT_AUDIT_DATE_KEY, today); } catch (e) {}
    const prevAlerts = (APP_DATA.settings && APP_DATA.settings.last_emergency_alerts && typeof APP_DATA.settings.last_emergency_alerts === 'object')
      ? Object.assign({}, APP_DATA.settings.last_emergency_alerts) : {};
    const prevMeta = (prevAlerts._meta && typeof prevAlerts._meta === 'object') ? Object.assign({}, prevAlerts._meta) : {};
    prevMeta.last_material_audit_date = today;
    prevAlerts._meta = prevMeta;
    if (navigator.onLine) await upsertSettings({ last_emergency_alerts: prevAlerts });
    closeMaterialAuditModal();
    if (navigator.onLine) await loadAllData();
    else { setLoading(false); saveOfflineSnapshot(); renderAll(); }
    showToast(`📦 تم اعتماد الجرد الأسبوعي بنجاح (${updates.length} حساب تم تحديثهم)`);
  } catch (err) { setLoading(false); showToast('❌ ' + err.message); }
}

async function createShootingTasksFromAudit() {
  if (IS_READONLY) return;
  const rows = Array.from(document.querySelectorAll('#matAuditBody tr[data-audit-acc]'));
  const needed = [];
  rows.forEach(tr => {
    const id = tr.dataset.auditAcc;
    const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(id));
    const inp = document.getElementById('audMat_' + id);
    const sel = document.getElementById('audShoot_' + id);
    if (!acc || !inp) return;
    const mat = Number(inp.value) || 0;
    if (mat <= 2 || (sel && sel.value === 'مطلوب تصوير')) needed.push({ acc, mat });
  });
  if (!needed.length) { showToast('🎉 مفيش حسابات محتاجة تصوير حالياً!'); return; }
  setLoading(true, `إنشاء ${needed.length} مهمة تصوير...`);
  try {
    const taskRows = needed.map(x => ({
      task_date: APP_DATA.today,
      account_name: x.acc.name,
      type: 'تصوير',
      details: `جرد الماتريال الأسبوعي: متبقي ${x.mat} فقط — مطلوب تنسيق يوم تصوير جديد`,
      priority: x.mat === 0 ? 'عاجل' : 'متوسط',
      status: 'جديد'
    }));
    const { error } = await sb.from('tasks').insert(taskRows);
    if (error) throw error;
    await loadAllData(true);
    setLoading(false);
    showToast(`🎬 تم إنشاء ${taskRows.length} مهمة تصوير في جدول مهامك!`);
  } catch (err) { setLoading(false); showToast('❌ ' + err.message); }
}

function copyMaterialAuditWhatsApp() {
  const list = getActiveAccounts().filter(a => isTrackPosts(a));
  const lines = [`📦 *جرد الماتريال الأسبوعي (${APP_DATA.today})*`, ''];
  const urgent = [], ok = [];
  list.forEach(a => {
    const inp = document.getElementById('audMat_' + a.id);
    const sel = document.getElementById('audShoot_' + a.id);
    const mat = inp ? (Number(inp.value) || 0) : (Number(a.materialLeft) || 0);
    const shoot = sel ? sel.value : (a.shooting || '—');
    const runway = Math.round(mat * Math.max(0.5, Number(a.rateDays) || 1));
    const ln = `• *${a.name}*: ${mat} ماتريال (يكفي ~${runway} يوم) — ${shoot}`;
    if (mat <= 2 || runway <= 4) urgent.push(ln); else ok.push(ln);
  });
  if (urgent.length) { lines.push('🚨 *محتاج تصوير قريباً:*', ...urgent, ''); }
  if (ok.length) { lines.push('🟢 *مستقر:*', ...ok); }
  const txt = lines.join('\n');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(txt).then(() => showToast('📋 تم نسخ ملخص جرد الماتريال للواتساب'));
  } else prompt('انسخ الملخص:', txt);
}

function getCopilotDismissedKeys() {
  try {
    const raw = JSON.parse(localStorage.getItem(COPILOT_DISMISS_KEY) || '{}');
    const today = APP_DATA.today || getLocalToday();
    if (raw && raw.date === today && raw.keys) return raw.keys;
  } catch (e) {}
  return {};
}

function dismissCopilotSlip(slipKey) {
  const today = APP_DATA.today || getLocalToday();
  const keys = getCopilotDismissedKeys();
  keys[slipKey] = true;
  try { localStorage.setItem(COPILOT_DISMISS_KEY, JSON.stringify({ date: today, keys })); } catch (e) {}
  renderAiCopilotCard();
}

function collectProactiveSlips() {
  const active = getActiveAccounts();
  const today = APP_DATA.today || getLocalToday();
  const dismissed = getCopilotDismissedKeys();
  let openedMap = {};
  try { openedMap = JSON.parse(localStorage.getItem('smm_brand_opened_v132') || '{}'); } catch (e) {}

  const slips = [];
  active.forEach(a => {
    const meta = (a.fbAdsReport && a.fbAdsReport._meta) ? a.fbAdsReport._meta : {};
    if (meta.scratchpad && String(meta.scratchpad).trim() && meta.scratchpadAt) {
      const sDate = String(meta.scratchpadAt).slice(0, 10);
      const age = sDate ? diffDays(sDate, today) : 0;
      const key = `scratch:${a.id}`;
      if (age >= 2 && !dismissed[key]) {
        slips.push({
          rank: 1, urgent: true, key, accId: a.id, accName: a.name, kind: 'scratchpad',
          noteText: String(meta.scratchpad).trim(),
          msg: `📝 نوتة "${a.name}" بقالها ${age} أيام: «${String(meta.scratchpad).trim().slice(0, 68)}» — لسه مستني رد؟`
        });
      }
    }
    const lastRevDate = a.lastReview ? String(a.lastReview).slice(0, 10) : '';
    const lastOpenDate = openedMap[String(a.id)] || '';
    const bestTouch = [lastRevDate, lastOpenDate].filter(Boolean).sort().pop() || '';
    if (bestTouch) {
      const gap = diffDays(bestTouch, today);
      const key = `neglect:${a.id}`;
      if (gap >= 3 && !dismissed[key]) {
        slips.push({
          rank: 2, urgent: false, key, accId: a.id, accName: a.name, kind: 'neglect',
          msg: `👀 بقالك ${gap} أيام مفتحتش "${a.name}" — بصّة سريعة تطمّن على الإعلانات والستوري.`
        });
      }
    }
    if (meta.retainerDay) {
      const dLeft = daysUntilRetainer(Number(meta.retainerDay));
      const key = `retainer:${a.id}`;
      if (dLeft !== null && dLeft <= 3 && !dismissed[key]) {
        slips.push({
          rank: 1.5, urgent: true, key, accId: a.id, accName: a.name, kind: 'retainer',
          msg: `💼 تجديد باقة "${a.name}" ${dLeft === 0 ? 'النهاردة' : ('بعد ' + dLeft + ' أيام')} — جهّزله عرض الأداء قبل ما تكلمه.`
        });
      }
    }
    if (isTrackPosts(a)) {
      const runway = Math.round((Number(a.materialLeft) || 0) * Math.max(0.5, Number(a.rateDays) || 1));
      const key = `runway:${a.id}`;
      if (runway <= 4 && !dismissed[key]) {
        slips.push({
          rank: 2.5, urgent: runway <= 2, key, accId: a.id, accName: a.name, kind: 'material',
          msg: `🎬 ماتريال "${a.name}" تكفي ${runway <= 0 ? '0 أيام (خلّصت)' : (runway + ' أيام بس')} — الحق نسّق التصوير.`
        });
      }
    }
  });

  const lastAud = getLastMaterialAuditDate();
  const audDays = lastAud ? diffDays(lastAud, today) : 14;
  if (audDays >= 7 && !dismissed['weekly_audit']) {
    slips.push({
      rank: 3, urgent: false, key: 'weekly_audit', accId: '', accName: '', kind: 'audit',
      msg: `📦 ${lastAud ? `عدّى ${audDays} أيام على آخر جرد ماتريال` : 'لسه معملتش جرد الماتريال الأسبوعي'} — 60 ثانية وتأمن الأسبوع كله.`
    });
  }

  slips.sort((a, b) => a.rank - b.rank);
  return slips;
}

function startCopilotTop3Triage() {
  const active = getActiveAccounts().map(a => ({ acc: a, h: computeAccountHealth(a) }));
  active.sort((x, y) => (x.h.score - y.h.score) || (Number(isBrandPinned(y.acc)) - Number(isBrandPinned(x.acc))));
  const top3 = active.slice(0, 3).map(x => String(x.acc.id));
  if (!top3.length) { showToast('كل حساباتك تمام!'); return; }
  openBrandCommandRoom(top3[0], top3);
  showToast('🎯 فتحنالك أخطر 3 حسابات بالترتيب — خلّصهم واحد ورا التاني');
}

async function generateCopilotFollowupMsg(accId, noteText) {
  const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(accId));
  if (!acc) return;
  const resolvedNote = String(noteText || (acc.fbAdsReport && acc.fbAdsReport._meta && acc.fbAdsReport._meta.scratchpad) || '').trim();
  openAiStudioShell(`💬 رسالة متابعة شيك — ${acc.name}`, 'جاهزة للنسخ والإرسال على واتساب', '', () => generateCopilotFollowupMsg(accId, noteText));
  try {
    const prompt = `اكتب رسالة واتساب قصيرة وشيك بالمصري اللطيف لصاحب براند "${acc.name}" تذكّره فيها بالموضوع التالي بدون إحراج أو إلحاح:
"${resolvedNote || 'متابعة آخر التفاصيل والماتريال'}"
${getBrandBrainText(acc)}
اكتب الرسالة مباشرة جاهزة للنسخ (3 سطور بالكتير).`;
    const txt = await callGeminiRaw(prompt, { maxTokens: 280, temperature: 0.65 });
    setAiStudioText(txt);
  } catch (err) { setAiStudioText('❌ ' + err.message); }
}

function renderAiCopilotCard() {
  const box = document.getElementById('aiCopilotCard');
  if (!box) return;
  if (IS_READONLY || !APP_DATA.accounts || !APP_DATA.accounts.length) {
    box.classList.add('hidden');
    return;
  }
  const slips = collectProactiveSlips();
  const hr = new Date().getHours();
  const active = getActiveAccounts();
  const unrev = active.filter(a => !a.reviewedToday).length;
  const openTasks = (APP_DATA.tasks || []).filter(t => t.status !== 'تم').length;
  const critCount = typeof collectCriticalAlerts === 'function' ? collectCriticalAlerts(true).length : 0;

  let greet = 'صباح الفل يا بطل';
  if (hr >= 12 && hr < 17) greet = 'مساء النشاط — خلينا نلمّ نص اليوم';
  else if (hr >= 17) greet = 'مساء الخير — تقفيل يوم رايق';

  let moodLine = '';
  if (critCount >= 3 || openTasks >= 8) {
    moodLine = `النهاردة فيه شوية ضغط (${critCount} حرج • ${openTasks} مهام). رأيي نبدأ بأخطر 3 حسابات في غرفة البراند ونقفلهم الأول.`;
  } else if (slips.length) {
    moodLine = `أخدت بالي من ${slips.length} حاجات خفية ممكن تقع وسط الزحمة — لمّيتهم لك هنا:`;
  } else {
    moodLine = `مفيش حاجة واقعة منك دلوقتي (${active.length - unrev}/${active.length} مراجعة اليوم). لو جاهز كمل جولة البراندات أو اسمع البودكاست السريع.`;
  }

  box.classList.remove('hidden');
  box.innerHTML = `
    <div class="copilot-head">
      <div class="copilot-greeting">
        <span class="ai-spark-pill">🤝 شريكك الذكي</span>
        <span>${esc(greet)}</span>
      </div>
      <div style="display:flex; gap:6px; flex-wrap:wrap;">
        <button type="button" class="btn btn-primary btn-xs" onclick="startCopilotTop3Triage()">🎯 ابدأ بأخطر 3 حسابات</button>
        <button type="button" class="btn btn-ai btn-xs" onclick="openMorningRadioModal()">🎙️ اسمع النشرة</button>
      </div>
    </div>
    <div style="font-size:12.5px; color:#E5E5EA; line-height:1.65;">${esc(moodLine)}</div>
    ${slips.slice(0, 3).map(s => `<div class="copilot-slip-row ${s.urgent ? 'is-urgent' : ''}">
      <span style="font-size:12px; color:var(--text); flex:1; min-width:180px;">${esc(s.msg)}</span>
      <div style="display:flex; gap:5px; flex-wrap:wrap;">
        ${s.kind === 'audit' ? `<button type="button" class="btn btn-primary btn-xs" onclick="openMaterialAuditModal()">📦 افتح الجرد</button>` : ''}
        ${s.accId ? `<button type="button" class="btn btn-secondary btn-xs" onclick="openBrandCommandRoom('${s.accId}')">🎯 افتح</button>` : ''}
        ${s.kind === 'scratchpad' ? `<button type="button" class="btn btn-ai btn-xs" onclick="generateCopilotFollowupMsg('${s.accId}')">💬 رسالة تذكير</button>` : ''}
        ${s.kind === 'retainer' ? `<button type="button" class="btn btn-primary btn-xs" onclick="exportInteractiveClientDeck('${s.accId}')">🎬 عرض للعميل</button>` : ''}
        <button type="button" class="btn btn-secondary btn-xs" data-copilot-dismiss="${esc(s.key)}" title="إخفاء لليوم">✓</button>
      </div>
    </div>`).join('')}`;
}

document.addEventListener('click', (e) => {
  const dBtn = e.target.closest('[data-copilot-dismiss]');
  if (dBtn) dismissCopilotSlip(dBtn.dataset.copilotDismiss);
});
