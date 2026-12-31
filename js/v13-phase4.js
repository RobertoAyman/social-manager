// ============================================================================
// V13.2 — Phase 4 Module (V13.3 + V13.4 Unified):
//   1. Meta Deep Breakdowns (Hourly, Platform & Placement, Age & Gender)
//   2. Official Meta Ad Account Audit Log (/{act_id}/activities)
//   3. Sales vs Spend / True ROAS + Dual SVG Chart + A/B Change Markers
//   4. Monthly Snapshots Comparison + Competitor Ad Library Watchlist
//   5. What-If Budget & Saturation Simulator + Quick Ads VAT/FX Calculator
//   6. AI Morning Radio (60s Spoken Egyptian Podcast)
//   7. 1-Click Interactive HTML Slides Client Deck Generator
// ============================================================================

let MB_ACTIVE_ACC_ID = '';
let MB_ACTIVE_TAB = 'hourly';
const MB_MEM_CACHE = {};

function openMetaBreakdownsModal(accId, tab) {
  const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(accId || ACTIVE_CAMP_ID));
  if (!acc) return;
  MB_ACTIVE_ACC_ID = String(acc.id);
  MB_ACTIVE_TAB = tab || 'hourly';
  document.getElementById('mbTitle').textContent = `📊 تحليلات ميتا العميقة — ${acc.name}`;
  document.getElementById('mbSub').textContent = acc.adAccountId ? `حساب: ${acc.adAccountId}` : 'غير مربوط بـ Ad Account ID';
  document.getElementById('metaBreakdownsModal').classList.remove('hidden');
  loadMetaBreakdownTab(MB_ACTIVE_TAB, false);
}

function closeMetaBreakdownsModal() {
  const m = document.getElementById('metaBreakdownsModal');
  if (m) m.classList.add('hidden');
}

function extractBreakdownResults(row) {
  if (!row || !Array.isArray(row.actions)) return 0;
  const prio = ['onsite_conversion.messaging_conversation_started_7d', 'lead', 'onsite_conversion.lead_grouped', 'omni_purchase', 'purchase', 'link_click', 'post_engagement'];
  const map = {};
  row.actions.forEach(a => { map[a.action_type] = Number(a.value) || 0; });
  for (const k of prio) { if (map[k] > 0) return Math.round(map[k]); }
  return 0;
}

async function loadMetaBreakdownTab(tab, forceRefresh) {
  MB_ACTIVE_TAB = tab || 'hourly';
  document.querySelectorAll('#mbTabs .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.mbt === MB_ACTIVE_TAB));
  if (typeof refreshAllSlidingPills === 'function') requestAnimationFrame(refreshAllSlidingPills);

  const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(MB_ACTIVE_ACC_ID));
  const body = document.getElementById('mbBody');
  if (!acc || !body) return;
  const token = String((APP_DATA.settings && APP_DATA.settings.fb_access_token) || '').trim();
  if (!token || !acc.adAccountId) {
    body.innerHTML = '<div style="text-align:center; color:var(--muted); padding:22px;">اربط Meta Access Token و Ad Account ID للحساب أولاً.</div>';
    return;
  }
  const preset = (document.getElementById('mbPeriodSelect') || {}).value || 'last_7d';
  const cKey = `${acc.id}:${MB_ACTIVE_TAB}:${preset}`;
  if (!forceRefresh && MB_MEM_CACHE[cKey]) {
    body.innerHTML = MB_MEM_CACHE[cKey];
    return;
  }
  body.innerHTML = '<div style="text-align:center; color:var(--muted); padding:26px;"><span class="ai-spinner-inline"></span> جاري سحب البيانات المباشرة من Meta Graph API...</div>';

  const actId = acc.adAccountId.startsWith('act_') ? acc.adAccountId : ('act_' + acc.adAccountId);
  const cur = (acc.fbAdsReport && acc.fbAdsReport.currency) || 'EGP';
  try {
    if (MB_ACTIVE_TAB === 'audit') {
      const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(actId)}/activities?fields=event_type,translated_event_type,event_time,actor_name,object_name,extra_data&limit=35&access_token=${encodeURIComponent(token)}`;
      const json = await safeFetchJson(url);
      if (json.error) throw new Error(json.error.message || 'Meta API Error');
      const rows = Array.isArray(json.data) ? json.data : [];
      const htmlOut = rows.length ? rows.map(ev => {
        const dt = ev.event_time ? new Date(ev.event_time).toLocaleString('ar-EG', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
        const title = ev.translated_event_type || ev.event_type || 'تعديل';
        return `<div class="bd-row">
          <div style="display:flex; justify-content:space-between; gap:8px; flex-wrap:wrap;">
            <strong style="font-size:12.5px; color:var(--text);">📜 ${esc(title)}</strong>
            <span class="badge badge-muted">${esc(dt)}</span>
          </div>
          <div style="font-size:11.5px; color:var(--muted); margin-top:3px;">
            👤 <strong>${esc(ev.actor_name || 'النظام / ميتا')}</strong>${ev.object_name ? ` • 🎯 ${esc(ev.object_name)}` : ''}
          </div>
        </div>`;
      }).join('') : '<div style="text-align:center; color:var(--muted); padding:20px;">لا توجد تغييرات مسجّلة مؤخراً في سجل ميتا.</div>';
      MB_MEM_CACHE[cKey] = htmlOut;
      body.innerHTML = htmlOut;
      return;
    }

    const bdParam = MB_ACTIVE_TAB === 'hourly'
      ? 'hourly_stats_aggregated_by_advertiser_time_zone'
      : (MB_ACTIVE_TAB === 'placement' ? 'publisher_platform,platform_position' : 'age,gender');
    const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(actId)}/insights?date_preset=${encodeURIComponent(preset)}&breakdowns=${encodeURIComponent(bdParam)}&fields=spend,impressions,reach,ctr,actions&limit=60&access_token=${encodeURIComponent(token)}`;
    const json = await safeFetchJson(url);
    if (json.error) throw new Error(json.error.message || 'Meta API Error');
    const data = (Array.isArray(json.data) ? json.data : []).map(r => {
      const spend = Math.round((Number(r.spend) || 0) * 100) / 100;
      const results = extractBreakdownResults(r);
      const cpr = results > 0 ? Math.round((spend / results) * 100) / 100 : 0;
      let label = '';
      if (MB_ACTIVE_TAB === 'hourly') label = String(r.hourly_stats_aggregated_by_advertiser_time_zone || '').slice(0, 5) + ' — ' + String(r.hourly_stats_aggregated_by_advertiser_time_zone || '').slice(8, 13);
      else if (MB_ACTIVE_TAB === 'placement') label = `${r.publisher_platform || ''} • ${r.platform_position || ''}`;
      else label = `${r.age || ''} • ${r.gender === 'male' ? 'ذكور' : (r.gender === 'female' ? 'إناث' : (r.gender || 'الكل'))}`;
      return { label, spend, results, cpr, ctr: Number(r.ctr || 0), reach: Number(r.reach || 0) };
    }).filter(x => x.spend > 0 || x.results > 0);

    if (!data.length) {
      body.innerHTML = '<div style="text-align:center; color:var(--muted); padding:20px;">لا توجد بيانات صرف لهذه الفترة.</div>';
      return;
    }
    if (MB_ACTIVE_TAB !== 'hourly') data.sort((a, b) => b.spend - a.spend);
    const maxSpend = Math.max(1, ...data.map(x => x.spend));
    const withRes = data.filter(x => x.results > 0);
    const bestCpr = withRes.length ? Math.min(...withRes.map(x => x.cpr)) : 0;

    const htmlOut = data.map(d => {
      const pct = Math.max(3, Math.round((d.spend / maxSpend) * 100));
      const isBest = bestCpr > 0 && d.results > 0 && d.cpr <= bestCpr * 1.15;
      const isBurn = d.spend >= 40 && d.results === 0;
      return `<div class="bd-row ${isBest ? 'is-best' : (isBurn ? 'is-burn' : '')}">
        <div style="display:flex; justify-content:space-between; gap:8px; flex-wrap:wrap; align-items:center;">
          <strong style="font-size:12.5px; color:var(--text);">${esc(d.label)} ${isBest ? '<span class="badge badge-ok">🏆 الأرخص</span>' : ''}${isBurn ? '<span class="badge badge-danger">🔥 حرق</span>' : ''}</strong>
          <span style="font-size:12px; color:var(--muted);">صرف: <strong style="color:var(--text);">${d.spend.toLocaleString()} ${esc(cur)}</strong> • نتائج: <strong style="color:#5CE07B;">${d.results}</strong>${d.cpr > 0 ? ` • CPR: <strong style="color:#fcd34d;">${d.cpr}</strong>` : ''} • CTR ${d.ctr.toFixed(1)}%</span>
        </div>
        <div class="bd-bar-track"><div class="bd-bar-fill" style="width:${pct}%;"></div></div>
      </div>`;
    }).join('');
    MB_MEM_CACHE[cKey] = htmlOut;
    body.innerHTML = htmlOut;
  } catch (err) {
    body.innerHTML = `<div class="ai-output-box">❌ تعذّر السحب من ميتا: ${esc(err.message)}</div>`;
  }
}

let SR_ACTIVE_ACC_ID = '';
let SR_ACTIVE_TAB = 'sales';

function openSalesRoasModal(accId, tab) {
  const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(accId || ACTIVE_CAMP_ID));
  if (!acc) return;
  SR_ACTIVE_ACC_ID = String(acc.id);
  SR_ACTIVE_TAB = tab || 'sales';
  document.getElementById('srTitle').textContent = `💰 النمو والتحليل — ${acc.name}`;
  document.getElementById('srSub').textContent = 'المبيعات الحقيقية (True ROAS) • تعديلات A/B • مقارنة الشهور • رادار المنافسين';
  document.getElementById('salesRoasModal').classList.remove('hidden');
  setSalesRoasTab(SR_ACTIVE_TAB);
}

function closeSalesRoasModal() {
  const m = document.getElementById('salesRoasModal');
  if (m) m.classList.add('hidden');
}

function setSalesRoasTab(tab) {
  SR_ACTIVE_TAB = tab || 'sales';
  document.querySelectorAll('#srTabs .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.srt === SR_ACTIVE_TAB));
  if (typeof refreshAllSlidingPills === 'function') requestAnimationFrame(refreshAllSlidingPills);
  renderSalesRoasBody();
}

function buildRoasDualSvg(daysList, cur) {
  if (typeof buildAppleRoasCurveChart === 'function') {
    return buildAppleRoasCurveChart(daysList, cur);
  }
  return '';
}

function renderSalesRoasBody() {
  const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(SR_ACTIVE_ACC_ID));
  const body = document.getElementById('srBody');
  if (!acc || !body) return;
  const rep = acc.fbAdsReport || {};
  const meta = (rep._meta && typeof rep._meta === 'object') ? rep._meta : {};
  const cur = rep.currency || 'EGP';

  if (SR_ACTIVE_TAB === 'sales') {
    const salesLog = Array.isArray(meta.salesLog) ? meta.salesLog : [];
    const ym = String(APP_DATA.today || '').slice(0, 7);
    const monthSales = salesLog.filter(s => String(s.date || '').startsWith(ym)).reduce((sum, s) => sum + (Number(s.amount) || 0), 0);
    const monthSpend = Number((rep.periods && rep.periods.thisMonth && rep.periods.thisMonth.spend) || 0);
    const roasM = (monthSpend > 0 && monthSales > 0) ? (monthSales / monthSpend) : 0;

    const series = Array.isArray(rep.dailySeries) ? rep.dailySeries.slice(-10) : [];
    const salesByDate = {};
    salesLog.forEach(s => { salesByDate[s.date] = (salesByDate[s.date] || 0) + (Number(s.amount) || 0); });
    const chartDays = series.map(d => ({ date: d.date, spend: Number(d.spend || 0), sales: Number(salesByDate[d.date] || 0) }));

    body.innerHTML = `
      <div class="digest-kpi-grid">
        <div class="digest-kpi"><div class="lbl">مبيعات الشهر (${ym})</div><div class="val" style="color:#5CE07B;">${Math.round(monthSales).toLocaleString()}</div></div>
        <div class="digest-kpi"><div class="lbl">صرف ميتا الشهر</div><div class="val" style="color:#64B5FF;">${Math.round(monthSpend).toLocaleString()}</div></div>
        <div class="digest-kpi"><div class="lbl">True ROAS</div><div class="val" style="color:${roasM >= 3 ? '#5CE07B' : (roasM >= 1.5 ? '#FFB84D' : 'var(--muted)')};">${roasM > 0 ? roasM.toFixed(2) + 'x' : '—'}</div></div>
        <div class="digest-kpi"><div class="lbl">نسبة الصرف للمبيعات</div><div class="val">${monthSales > 0 ? Math.round((monthSpend / monthSales) * 100) + '%' : '—'}</div></div>
      </div>
      ${buildRoasDualSvg(chartDays, cur)}
      ${!IS_READONLY ? `<form onsubmit="submitBrandSaleEntry(event)" style="display:grid; grid-template-columns:repeat(auto-fit,minmax(130px,1fr)); gap:8px; margin-bottom:12px; padding:10px; border-radius:14px; background:rgba(255,255,255,0.03); border:1px solid var(--border);">
        <input type="date" id="srSaleDate" value="${esc(APP_DATA.today)}" required />
        <input type="number" id="srSaleAmount" min="1" step="1" placeholder="قيمة المبيعات (${esc(cur)})" required />
        <input type="text" id="srSaleBranch" placeholder="الفرع / المصدر (اختياري)" />
        <button type="submit" class="btn btn-ok btn-sm">+ تسجيل مبيعات</button>
      </form>` : ''}
      <div style="display:flex; flex-direction:column; gap:6px; max-height:220px; overflow-y:auto;">
        ${salesLog.length ? salesLog.slice(0, 30).map((s, idx) => `<div class="bd-row" style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:0;">
          <div>
            <strong style="color:#5CE07B;">+${Number(s.amount || 0).toLocaleString()} ${esc(cur)}</strong>
            <span class="badge badge-muted" style="margin-right:5px;">${esc(s.date)}</span>
            ${s.branch ? `<span class="badge badge-blue">${esc(s.branch)}</span>` : ''}
          </div>
          ${!IS_READONLY ? `<button type="button" class="btn btn-danger btn-xs" onclick="deleteBrandSaleEntry(${idx})">✕</button>` : ''}
        </div>`).join('') : '<div style="text-align:center; color:var(--muted); padding:12px;">سجّل مبيعات اليوم أو الأسبوع عشان يظهرلك الـ True ROAS الحقيقي جنب إنفاق ميتا.</div>'}
      </div>`;
  } else if (SR_ACTIVE_TAB === 'ab') {
    const markers = Array.isArray(meta.abMarkers) ? meta.abMarkers : [];
    body.innerHTML = `
      <p style="font-size:12px; color:var(--muted); margin:0 0 10px;">سجّل أي تعديل مهم عملته على الحملات — هيظهر كعلامة <strong>★</strong> فوق رسم الـ 14 يوم عشان تقيس تأثيره الفعلي بعينك.</p>
      ${!IS_READONLY ? `<form onsubmit="submitAbChangeMarker(event)" style="display:grid; grid-template-columns:repeat(auto-fit,minmax(140px,1fr)); gap:8px; margin-bottom:12px; padding:10px; border-radius:14px; background:rgba(191,90,242,0.08); border:1px solid rgba(191,90,242,0.28);">
        <input type="date" id="abMarkerDate" value="${esc(APP_DATA.today)}" required />
        <select id="abMarkerKind">
          <option value="تغيير كرياتيف">🎨 تغيير كرياتيف</option>
          <option value="رفع ميزانية">📈 رفع ميزانية</option>
          <option value="تعديل استهداف">🎯 تعديل استهداف</option>
          <option value="إطلاق عرض جديد">🔥 إطلاق عرض جديد</option>
        </select>
        <input type="text" id="abMarkerLabel" placeholder="تفصيلة قصيرة (مثلاً: ريلز الكواليس)" required />
        <button type="submit" class="btn btn-ai btn-sm">+ تسجيل علامة ★</button>
      </form>` : ''}
      <div style="display:flex; flex-direction:column; gap:6px;">
        ${markers.length ? markers.map((mk, idx) => `<div class="bd-row" style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:0;">
          <div><span class="ab-legend-chip">★ ${esc(mk.date)}</span> <strong style="font-size:12.5px; margin-right:6px;">${esc(mk.kind || '')}:</strong> <span style="font-size:12.5px; color:var(--muted);">${esc(mk.label)}</span></div>
          ${!IS_READONLY ? `<button type="button" class="btn btn-danger btn-xs" onclick="deleteAbChangeMarker(${idx})">✕</button>` : ''}
        </div>`).join('') : '<div style="text-align:center; color:var(--muted); padding:16px;">لا توجد علامات تعديل A/B مسجّلة بعد.</div>'}
      </div>`;
  } else if (SR_ACTIVE_TAB === 'months') {
    const snaps = Array.isArray(meta.monthlySnapshots) ? meta.monthlySnapshots : [];
    body.innerHTML = snaps.length ? `
      <div class="lb-table-wrap">
        <table class="lb-table">
          <thead><tr><th>الشهر</th><th>الصرف</th><th>النتائج</th><th>CPR</th><th>CTR</th><th>المبيعات</th><th>ROAS</th><th>متابعين FB/IG</th></tr></thead>
          <tbody>
            ${snaps.map(sn => `<tr>
              <td style="font-weight:800;">${esc(sn.ym)}</td>
              <td>${Number(sn.spend || 0).toLocaleString()} ${esc(sn.currency || cur)}</td>
              <td style="color:#5CE07B; font-weight:800;">${Number(sn.results || 0).toLocaleString()}</td>
              <td>${Number(sn.cpr || 0) > 0 ? sn.cpr : '—'}</td>
              <td>${Number(sn.ctr || 0).toFixed(2)}%</td>
              <td>${Number(sn.sales || 0) > 0 ? Number(sn.sales).toLocaleString() : '—'}</td>
              <td style="font-weight:800; color:#5CE07B;">${Number(sn.roas || 0) > 0 ? sn.roas + 'x' : '—'}</td>
              <td style="font-size:11px; color:var(--muted);">${fmtNum(sn.fbFollowers || 0)} / ${fmtNum(sn.igFollowers || 0)}</td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>
      <div style="font-size:11px; color:var(--muted); margin-top:8px;">🤖 يتم تحديث لقطة الشهر تلقائياً مع كل Meta Sync وتُحفظ ثابتة آخر كل شهر في GitHub Actions.</div>`
      : '<div style="text-align:center; color:var(--muted); padding:20px;">اعمل Meta Sync لحفظ لقطة الشهر الحالي والبدء في مقارنة الشهور.</div>';
  } else {
    const comps = Array.isArray(meta.competitors) ? meta.competitors : [];
    body.innerHTML = `
      <p style="font-size:12px; color:var(--muted); margin:0 0 10px;">أضف أهم منافسين البراند واضغط على أي واحد لفتح إعلاناته الشغالة الآن في <strong>Meta Ad Library (مصر)</strong> مباشرة.</p>
      ${!IS_READONLY ? `<form onsubmit="addBrandCompetitor(event)" style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:12px;">
        <input type="text" id="srCompName" placeholder="اسم المنافس (مثلاً: كرم الشام)" style="flex:1; min-width:170px;" required />
        <button type="submit" class="btn btn-primary btn-sm">+ إضافة منافس</button>
      </form>` : ''}
      <div style="display:flex; flex-direction:column; gap:7px;">
        ${comps.length ? comps.map((c, idx) => {
          const nm = typeof c === 'string' ? c : (c.name || '');
          const libUrl = `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=EG&q=${encodeURIComponent(nm)}&search_type=keyword_unordered`;
          return `<div class="bd-row" style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:0;">
            <strong style="font-size:13px;">🕵️ ${esc(nm)}</strong>
            <div style="display:flex; gap:6px;">
              <a class="btn btn-primary btn-xs" href="${libUrl}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">🔍 فتح Meta Ad Library</a>
              ${!IS_READONLY ? `<button type="button" class="btn btn-danger btn-xs" onclick="removeBrandCompetitor(${idx})">✕</button>` : ''}
            </div>
          </div>`;
        }).join('') : '<div style="text-align:center; color:var(--muted); padding:16px;">أضف أول منافس لمتابعة إعلاناته وعروضه بضغطة واحدة.</div>'}
      </div>`;
  }
}

async function submitBrandSaleEntry(e) {
  e.preventDefault();
  const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(SR_ACTIVE_ACC_ID));
  if (!acc) return;
  const date = (document.getElementById('srSaleDate') || {}).value || APP_DATA.today;
  const amount = Math.round(Number((document.getElementById('srSaleAmount') || {}).value) || 0);
  const branch = String((document.getElementById('srSaleBranch') || {}).value || '').trim();
  if (amount <= 0) return;
  const curLog = (acc.fbAdsReport && acc.fbAdsReport._meta && Array.isArray(acc.fbAdsReport._meta.salesLog)) ? acc.fbAdsReport._meta.salesLog.slice(0, 99) : [];
  curLog.unshift({ id: 'sl_' + Date.now(), date, amount, branch });
  curLog.sort((a, b) => String(b.date).localeCompare(String(a.date)));
  await updateBrandMetaFields(acc.id, { salesLog: curLog }, `💰 تم تسجيل مبيعات +${amount.toLocaleString()}`, 'sales', `تسجيل مبيعات ${amount.toLocaleString()}${branch ? ' (' + branch + ')' : ''}`);
  renderSalesRoasBody();
}

async function deleteBrandSaleEntry(idx) {
  const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(SR_ACTIVE_ACC_ID));
  if (!acc) return;
  const curLog = (acc.fbAdsReport && acc.fbAdsReport._meta && Array.isArray(acc.fbAdsReport._meta.salesLog)) ? acc.fbAdsReport._meta.salesLog.slice() : [];
  curLog.splice(idx, 1);
  await updateBrandMetaFields(acc.id, { salesLog: curLog }, 'تم حذف سجل المبيعات');
  renderSalesRoasBody();
}

async function submitAbChangeMarker(e) {
  e.preventDefault();
  const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(SR_ACTIVE_ACC_ID));
  if (!acc) return;
  const date = (document.getElementById('abMarkerDate') || {}).value || APP_DATA.today;
  const kind = (document.getElementById('abMarkerKind') || {}).value || 'تعديل';
  const label = String((document.getElementById('abMarkerLabel') || {}).value || '').trim();
  if (!label) return;
  const arr = (acc.fbAdsReport && acc.fbAdsReport._meta && Array.isArray(acc.fbAdsReport._meta.abMarkers)) ? acc.fbAdsReport._meta.abMarkers.slice(0, 39) : [];
  arr.unshift({ date, kind, label });
  await updateBrandMetaFields(acc.id, { abMarkers: arr }, '🏷️ تم تسجيل علامة A/B على الرسم البياني', 'ab', `تعديل A/B (${kind}): ${label}`);
  renderSalesRoasBody();
  if (typeof ACTIVE_CAMP_ID !== 'undefined' && String(ACTIVE_CAMP_ID) === String(acc.id)) renderCampaignsModal();
}

async function deleteAbChangeMarker(idx) {
  const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(SR_ACTIVE_ACC_ID));
  if (!acc) return;
  const arr = (acc.fbAdsReport && acc.fbAdsReport._meta && Array.isArray(acc.fbAdsReport._meta.abMarkers)) ? acc.fbAdsReport._meta.abMarkers.slice() : [];
  arr.splice(idx, 1);
  await updateBrandMetaFields(acc.id, { abMarkers: arr }, 'تم حذف العلامة');
  renderSalesRoasBody();
}

async function addBrandCompetitor(e) {
  e.preventDefault();
  const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(SR_ACTIVE_ACC_ID));
  const name = String((document.getElementById('srCompName') || {}).value || '').trim();
  if (!acc || !name) return;
  const arr = (acc.fbAdsReport && acc.fbAdsReport._meta && Array.isArray(acc.fbAdsReport._meta.competitors)) ? acc.fbAdsReport._meta.competitors.slice(0, 9) : [];
  arr.push({ name });
  await updateBrandMetaFields(acc.id, { competitors: arr }, `🕵️ تم إضافة المنافس "${name}"`);
  renderSalesRoasBody();
}

async function removeBrandCompetitor(idx) {
  const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(SR_ACTIVE_ACC_ID));
  if (!acc) return;
  const arr = (acc.fbAdsReport && acc.fbAdsReport._meta && Array.isArray(acc.fbAdsReport._meta.competitors)) ? acc.fbAdsReport._meta.competitors.slice() : [];
  arr.splice(idx, 1);
  await updateBrandMetaFields(acc.id, { competitors: arr }, 'تم حذف المنافس');
  renderSalesRoasBody();
}

let SIM_ACTIVE_ACC_ID = '';

function openAdsSimulatorModal(accId) {
  closeAllPopovers();
  const active = getActiveAccounts();
  const target = (accId && (APP_DATA.accounts || []).find(a => String(a.id) === String(accId))) || active.find(a => isTrackAds(a)) || active[0];
  SIM_ACTIVE_ACC_ID = target ? String(target.id) : '';
  document.getElementById('adsSimulatorModal').classList.remove('hidden');
  renderAdsSimulatorModal();
}

function closeAdsSimulatorModal() {
  const m = document.getElementById('adsSimulatorModal');
  if (m) m.classList.add('hidden');
}

function getSimBaseline(acc) {
  const rep = (acc && acc.fbAdsReport) || {};
  const cur = rep.currency || 'EGP';
  const p7 = (rep.periods && rep.periods.last7d) || {};
  const pM = (rep.periods && rep.periods.thisMonth) || {};
  const pT = (rep.periods && rep.periods.today) || {};
  const camps = Array.isArray(rep.campaigns) ? rep.campaigns : [];

  // Separate conversion/messages campaigns from Awareness (reach/perThousand) campaigns!
  const sumPeriod = (periodKey, awarenessOnly) => {
    let sp = 0, res = 0, label = '';
    camps.forEach(c => {
      const m = c && c[periodKey];
      if (!m) return;
      const isAw = Boolean(m.isAwareness || m.perThousand);
      if (awarenessOnly !== isAw) return;
      const cSp = Number(m.spend) || 0;
      const cRes = Number(m.results) || 0;
      if (cSp > 0 || cRes > 0) {
        sp += cSp;
        res += cRes;
        if (!label && m.resultLabel) label = m.resultLabel;
      }
    });
    return { sp, res, label };
  };

  let mode = 'results';
  let resultLabel = 'نتيجة';
  let sourceLabel = 'تقديري';
  let baseUnitCost = 25; // EGP per result (or per 1,000 reach if awareness-only)

  // Priority cascade: last7d -> thisMonth -> today (non-awareness first)
  const tryOrder = [
    { key: 'last7d', tag: 'آخر 7 أيام' },
    { key: 'thisMonth', tag: 'الشهر الحالي' },
    { key: 'today', tag: 'النهاردة' }
  ];
  let foundReal = false;
  for (const pr of tryOrder) {
    const s = sumPeriod(pr.key, false);
    if (s.sp > 0 && s.res > 0) {
      baseUnitCost = s.sp / s.res;
      resultLabel = s.label || 'نتيجة';
      sourceLabel = pr.tag;
      foundReal = true;
      break;
    }
  }
  if (!foundReal) {
    // Check awareness campaigns (cost per 1,000 reach/impressions)
    for (const pr of tryOrder) {
      const s = sumPeriod(pr.key, true);
      if (s.sp > 0 && s.res > 0) {
        mode = 'awareness';
        baseUnitCost = (s.sp / s.res) * 1000;
        resultLabel = s.label || 'ألف وصول';
        sourceLabel = pr.tag + ' (وعي/وصول)';
        foundReal = true;
        break;
      }
    }
  }

  const dayOfMonth = Math.max(1, Number(String(APP_DATA.today || '').slice(8, 10)) || 1);
  const rawDaily = Number(rep.totalDailyBudget) || (Number(p7.spend || 0) / 7) || (Number(pM.spend || 0) / dayOfMonth) || Number(pT.spend || 0) || Number(acc && acc.dailyAdSpend) || 300;
  const baseDaily = Math.max(50, Math.round(rawDaily / 10) * 10);
  const eb = acc ? getEffectiveBalanceInfo(acc) : { balance: 0 };
  const curBal = Math.max(0, Math.round(Number(eb.balance) || 0));

  return {
    cur, mode, resultLabel, sourceLabel, foundReal,
    baseDaily,
    baseUnitCost: Math.max(0.5, Math.round(baseUnitCost * 100) / 100),
    curBal
  };
}

function setSimScalePreset(mult) {
  const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(SIM_ACTIVE_ACC_ID));
  const base = getSimBaseline(acc);
  const target = Math.max(50, Math.round((base.baseDaily * Number(mult)) / 50) * 50);
  const slider = document.getElementById('simDailySlider');
  const numInp = document.getElementById('simDailyNum');
  if (slider) {
    if (target > Number(slider.max)) slider.max = String(Math.ceil(target * 1.25 / 100) * 100);
    slider.value = String(target);
  }
  if (numInp) numInp.value = String(target);
  recalcAdsSimulator();
}

function onSimDailyNumInput() {
  const numInp = document.getElementById('simDailyNum');
  const slider = document.getElementById('simDailySlider');
  if (!numInp) return;
  const v = Math.max(50, Math.round(Number(numInp.value) || 50));
  if (slider) {
    if (v > Number(slider.max)) slider.max = String(Math.ceil(v * 1.25 / 100) * 100);
    slider.value = String(v);
  }
  recalcAdsSimulator();
}

function onSimDailySliderInput() {
  const slider = document.getElementById('simDailySlider');
  const numInp = document.getElementById('simDailyNum');
  if (slider && numInp) numInp.value = slider.value;
  recalcAdsSimulator();
}

function renderAdsSimulatorModal() {
  const accs = getActiveAccounts();
  const acc = accs.find(a => String(a.id) === String(SIM_ACTIVE_ACC_ID)) || accs[0];
  if (acc) SIM_ACTIVE_ACC_ID = String(acc.id);
  const base = getSimBaseline(acc);
  const body = document.getElementById('simBody');
  if (!body) return;
  const maxDaily = Math.max(4000, Math.round((base.baseDaily * 5) / 100) * 100);
  const costLbl = base.mode === 'awareness' ? 'CPM المرجعي' : 'CPR المرجعي';
  body.innerHTML = `
    <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin-bottom:10px;">
      <label style="font-size:12px; color:var(--muted); font-weight:700;">البراند:</label>
      <select id="simAccSel" style="flex:1; min-width:170px;" onchange="SIM_ACTIVE_ACC_ID=this.value; renderAdsSimulatorModal();">
        ${accs.map(a => `<option value="${esc(a.id)}" ${acc && String(a.id) === String(acc.id) ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}
      </select>
      <span class="badge ${base.foundReal ? 'badge-blue' : 'badge-warn'}">${costLbl}: ${base.baseUnitCost} ${esc(base.cur)} (${esc(base.sourceLabel)})</span>
    </div>

    <div class="sim-slider-box">
      <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; margin-bottom:8px;">
        <span style="font-size:13px; font-weight:800; color:#64B5FF;">🎛️ محاكي الـ Scaling ومضاعفة الميزانية</span>
        <span style="font-size:11px; color:var(--muted);">الميزانية الحالية: <strong style="color:var(--text);">${base.baseDaily.toLocaleString()} ${esc(base.cur)}/يوم</strong></span>
      </div>

      <div class="chips" style="margin-bottom:10px;">
        <button type="button" class="chip" onclick="setSimScalePreset(1)">الحالي (1x)</button>
        <button type="button" class="chip" onclick="setSimScalePreset(1.25)">+25% (آمن)</button>
        <button type="button" class="chip" onclick="setSimScalePreset(1.5)">+50% (1.5x)</button>
        <button type="button" class="chip active" onclick="setSimScalePreset(2)">×2 (الضعف)</button>
        <button type="button" class="chip" onclick="setSimScalePreset(3)">×3 (توسّع قوي)</button>
      </div>

      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; font-size:12px;">
        <span>الميزانية اليومية المستهدفة:</span>
        <div style="display:flex; align-items:center; gap:6px;">
          <input type="number" id="simDailyNum" min="50" step="50" value="${base.baseDaily}" style="width:104px; padding:5px 8px; text-align:center; font-weight:800;" oninput="onSimDailyNumInput()" />
          <strong style="color:#64B5FF;" id="simScaleMultBadge">1.0x</strong>
        </div>
      </div>
      <input type="range" class="apple-range" id="simDailySlider" min="50" max="${maxDaily}" step="50" value="${base.baseDaily}" oninput="onSimDailySliderInput()" />

      <div style="display:flex; justify-content:space-between; align-items:center; font-size:12px; margin-top:8px;">
        <span>شحن إضافي (مع رصيدك الحالي ${base.curBal.toLocaleString()} ${esc(base.cur)}):</span>
        <strong id="simTopupVal">2,000 ${esc(base.cur)}</strong>
      </div>
      <input type="range" class="apple-range" id="simTopupSlider" min="0" max="50000" step="250" value="2000" oninput="recalcAdsSimulator()" />

      <div class="digest-kpi-grid" style="margin-top:12px; margin-bottom:6px;" id="simOutputGrid"></div>
      <div id="simVerdictHint" style="font-size:11.5px; color:var(--muted); line-height:1.6;"></div>
    </div>

    <div class="sim-slider-box" style="border-color:rgba(48,209,88,0.28);">
      <div style="font-size:13px; font-weight:800; color:#5CE07B; margin-bottom:8px;">💳 حاسبة الشحن والضريبة السريعة (VAT + فروق الكارت)</div>
      <div class="form-grid" style="gap:8px;">
        <div class="field"><label>صافي الصرف المطلوب (${esc(base.cur)})</label><input type="number" id="calcNetAmt" value="2000" min="100" oninput="recalcAdsTax()" /></div>
        <div class="field"><label>ضريبة ميتا VAT (%)</label><input type="number" id="calcVatPct" value="14" min="0" max="30" step="0.5" oninput="recalcAdsTax()" /></div>
        <div class="field"><label>عمولة / فرق كارت (%)</label><input type="number" id="calcCardPct" value="3" min="0" max="20" step="0.5" oninput="recalcAdsTax()" /></div>
      </div>
      <div id="calcTaxResult" style="margin-top:9px; font-size:12.5px; color:var(--text); padding:9px 11px; border-radius:11px; background:rgba(48,209,88,0.09); border:1px solid rgba(48,209,88,0.28);"></div>
    </div>`;
  recalcAdsSimulator();
  recalcAdsTax();
}

function recalcAdsSimulator() {
  const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(SIM_ACTIVE_ACC_ID));
  const base = getSimBaseline(acc);
  const sliderEl = document.getElementById('simDailySlider');
  const numEl = document.getElementById('simDailyNum');
  const daily = Math.max(50, Number((numEl && numEl.value) || (sliderEl && sliderEl.value) || base.baseDaily));
  const topup = Math.max(0, Number((document.getElementById('simTopupSlider') || {}).value) || 0);

  const scaleRatio = daily / Math.max(50, base.baseDaily);
  const multBadge = document.getElementById('simScaleMultBadge');
  if (multBadge) multBadge.textContent = `${scaleRatio.toFixed(2).replace(/\.00$/, '')}x`;
  const elT = document.getElementById('simTopupVal');
  if (elT) elT.textContent = `${topup.toLocaleString()} ${base.cur}`;

  // Realistic diminishing-returns saturation curve for Meta Ads scaling
  const satPenalty = scaleRatio > 1 ? (1 + 0.15 * Math.log2(scaleRatio)) : (1 - Math.min(0.08, (1 - scaleRatio) * 0.1));
  const projUnitCost = Math.max(0.5, Math.round(base.baseUnitCost * satPenalty * 100) / 100);
  const curDailyOut = base.mode === 'awareness'
    ? Math.round((base.baseDaily / base.baseUnitCost) * 1000)
    : Math.max(1, Math.round(base.baseDaily / base.baseUnitCost));
  const projDailyOut = base.mode === 'awareness'
    ? Math.round((daily / projUnitCost) * 1000)
    : Math.max(1, Math.round(daily / projUnitCost));
  const deltaOut = projDailyOut - curDailyOut;
  const totalBal = base.curBal + topup;
  const daysRun = daily > 0 ? Math.floor(totalBal / daily) : 0;
  const endDate = daysRun > 0 ? addDaysClient(APP_DATA.today, daysRun) : APP_DATA.today;
  const monthProjSpend = Math.round(daily * 30);

  const grid = document.getElementById('simOutputGrid');
  if (grid) {
    const outLabel = base.mode === 'awareness' ? 'وصول متوقع/يوم' : `${base.resultLabel} متوقعة/يوم`;
    const costTitle = base.mode === 'awareness' ? 'CPM متوقع' : 'CPR متوقع';
    grid.innerHTML = `
      <div class="digest-kpi"><div class="lbl">${esc(outLabel)}</div><div class="val" style="color:#5CE07B;">~${fmtNum(projDailyOut)}</div><div style="font-size:10px; color:${deltaOut >= 0 ? '#5CE07B' : '#FFB84D'}; margin-top:2px;">${deltaOut >= 0 ? '+' : ''}${fmtNum(deltaOut)} عن الحالي</div></div>
      <div class="digest-kpi"><div class="lbl">${costTitle} (بالتشبّع)</div><div class="val" style="color:#FFB84D;">${projUnitCost} ${esc(base.cur)}</div><div style="font-size:10px; color:var(--muted); margin-top:2px;">المرجعي: ${base.baseUnitCost}</div></div>
      <div class="digest-kpi"><div class="lbl">الرصيد يكفي</div><div class="val" style="color:#64B5FF;">${daysRun} يوم</div><div style="font-size:10px; color:var(--muted); margin-top:2px;">إجمالي: ${totalBal.toLocaleString()}</div></div>
      <div class="digest-kpi"><div class="lbl">تاريخ النفاد</div><div class="val" style="font-size:13px;">${esc(endDate)}</div><div style="font-size:10px; color:var(--muted); margin-top:2px;">شهرياً: ${fmtNum(monthProjSpend)}</div></div>`;
  }
  const hint = document.getElementById('simVerdictHint');
  if (hint) {
    const advice = scaleRatio >= 1.8
      ? '⚠️ مضاعفة الميزانية مرة واحدة بترفع الـ CPR وتدخل الحملة Learning تاني — الأفضل ترفع 25% كل 48 ساعة أو تعمل Duplicate للـ Ad Set.'
      : (scaleRatio >= 1.2 ? '✅ نسبة Scaling صحية وآمنة — ميتا هتحافظ على ثبات سعر النتيجة.' : 'ℹ️ ميزانية محافظة — مناسبة للاستقرار أو اختبار كرياتيف جديد.');
    hint.textContent = advice;
  }
}

function recalcAdsTax() {
  const net = Number((document.getElementById('calcNetAmt') || {}).value) || 0;
  const vat = Number((document.getElementById('calcVatPct') || {}).value) || 0;
  const card = Number((document.getElementById('calcCardPct') || {}).value) || 0;
  const vatAmt = Math.round(net * (vat / 100));
  const cardAmt = Math.round((net + vatAmt) * (card / 100));
  const total = net + vatAmt + cardAmt;
  const el = document.getElementById('calcTaxResult');
  if (el) {
    el.innerHTML = `إجمالي المطلوب من العميل: <strong style="color:#5CE07B; font-size:15px;">${total.toLocaleString()} EGP</strong> <span style="color:var(--muted);">(صافي ${net.toLocaleString()} + ضريبة ${vatAmt.toLocaleString()} + عمولة كارت ${cardAmt.toLocaleString()})</span>`;
  }
}

let RADIO_SCRIPT_TEXT = '';

function openMorningRadioModal() {
  closeAllPopovers();
  document.getElementById('morningRadioModal').classList.remove('hidden');
  const cached = getAiCache('morning_radio_' + APP_DATA.today, 8 * 3600000);
  if (cached) {
    RADIO_SCRIPT_TEXT = cached;
    document.getElementById('radioScriptBox').textContent = cached;
    document.getElementById('radioStatusText').textContent = 'النشرة جاهزة — اضغط ▶ تشغيل للاستماع';
  } else {
    generateMorningRadioScript(false);
  }
}

function closeMorningRadioModal() {
  stopMorningRadio();
  const m = document.getElementById('morningRadioModal');
  if (m) m.classList.add('hidden');
}

function buildFallbackRadioScript() {
  const active = getActiveAccounts();
  const crits = typeof collectCriticalAlerts === 'function' ? collectCriticalAlerts(true) : [];
  const openTasks = (APP_DATA.tasks || []).filter(t => t.status !== 'تم').length;
  const spend = Math.round(active.reduce((s, a) => s + (Number(a.fbAdSpendToday) || 0), 0));
  return [
    `صباح الفل! معاك نشرتك اليومية لـ ${active.length} براند نشط النهاردة.`,
    crits.length ? `عندنا ${crits.length} حاجات حرجة نبدأ بيها فوراً، أولهم: ${crits[0].title}.` : 'الحمد لله كل الإعلانات والأرصدة مستقرة ومفيش أي طوارئ دلوقتي.',
    `إجمالي صرف اليوم لحد دلوقتي ${spend} جنيه، وعندك ${openTasks} مهام مفتوحة.`,
    'يلا نبدأ بأخطر حساب في غرفة البراند ويومك سعيد وموفّق!'
  ].join(' ');
}

async function generateMorningRadioScript(autoPlay) {
  const box = document.getElementById('radioScriptBox');
  const st = document.getElementById('radioStatusText');
  if (st) st.textContent = '⏳ جاري تجهيز نشرة 60 ثانية بالمصري...';
  if (box) box.innerHTML = '<span class="ai-spinner-inline"></span> جاري كتابة النشرة الصوتية...';

  if (!getGeminiApiKey() || !navigator.onLine) {
    RADIO_SCRIPT_TEXT = buildFallbackRadioScript();
    if (box) box.textContent = RADIO_SCRIPT_TEXT;
    if (st) st.textContent = 'النشرة جاهزة (وضع سريع) — اضغط ▶ تشغيل';
    if (autoPlay) playMorningRadioAudio();
    return;
  }
  try {
    const digest = computeMorningDigest();
    const slips = collectProactiveSlips().slice(0, 3).map(s => s.msg);
    const prompt = `اكتب سكريبت نشرة صوتية مدتها 60 ثانية (حوالي 90 إلى 120 كلمة فقط) باللهجة المصرية الطبيعية الودودة كأنك صديق ومساعد ذكي بتكلّم مدير سوشيال ميديا الصبح وهو بيشرب قهوته.
ممنوع استخدام إيموجي أو نجوم أو رموز غريبة عشان هتتقري بالصوت مباشرة (TTS).
البيانات:
${JSON.stringify({ today: APP_DATA.today, activeBrands: getActiveAccounts().length, adIssues: (digest.adIssues || []).slice(0, 5), storiesNeed: (digest.storiesNeed || []).slice(0, 5), publishNeed: (digest.publishNeed || []).slice(0, 5), slips })}
اكتب الكلام السلس المتصل مباشرة.`;
    const txt = await callGeminiRaw(prompt, { maxTokens: 380, temperature: 0.65 });
    const clean = txt.replace(/[*#_•]/g, '').trim();
    RADIO_SCRIPT_TEXT = clean;
    setAiCache('morning_radio_' + APP_DATA.today, clean);
    if (box) box.textContent = clean;
    if (st) st.textContent = '✅ النشرة جاهزة — اضغط ▶ تشغيل';
    if (autoPlay) playMorningRadioAudio();
  } catch (err) {
    RADIO_SCRIPT_TEXT = buildFallbackRadioScript();
    if (box) box.textContent = RADIO_SCRIPT_TEXT;
    if (st) st.textContent = 'النشرة جاهزة — اضغط ▶ تشغيل';
  }
}

function playMorningRadioAudio() {
  if (!('speechSynthesis' in window)) {
    showToast('المتصفح لا يدعم القراءة الصوتية — يمكنك قراءة النشرة من الشاشة');
    return;
  }
  const text = RADIO_SCRIPT_TEXT || buildFallbackRadioScript();
  window.speechSynthesis.cancel();
  const utt = new SpeechSynthesisUtterance(text);
  utt.lang = 'ar-EG';
  utt.rate = Number((document.getElementById('radioSpeedSelect') || {}).value) || 1.15;
  const voices = window.speechSynthesis.getVoices() || [];
  const arVoice = voices.find(v => /ar-eg/i.test(v.lang)) || voices.find(v => /^ar/i.test(v.lang));
  if (arVoice) utt.voice = arVoice;

  const wave = document.getElementById('radioWaveBars');
  const st = document.getElementById('radioStatusText');
  const btn = document.getElementById('btnRadioPlay');
  utt.onstart = () => {
    if (wave) wave.classList.add('is-playing');
    if (st) st.textContent = '🔊 جاري تشغيل البودكاست الصباحي...';
    if (btn) btn.textContent = '⏸ إيقاف مؤقت';
  };
  utt.onend = utt.onerror = () => {
    if (wave) wave.classList.remove('is-playing');
    if (st) st.textContent = '✅ انتهت النشرة — يومك سعيد!';
    if (btn) btn.textContent = '▶ تشغيل تاني';
  };
  window.speechSynthesis.speak(utt);
}

function startOrToggleMorningRadio() {
  if (!('speechSynthesis' in window)) { showToast('المتصفح لا يدعم الصوت'); return; }
  if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
    window.speechSynthesis.pause();
    const wave = document.getElementById('radioWaveBars'); if (wave) wave.classList.remove('is-playing');
    const btn = document.getElementById('btnRadioPlay'); if (btn) btn.textContent = '▶ استكمال';
    return;
  }
  if (window.speechSynthesis.paused) {
    window.speechSynthesis.resume();
    const wave = document.getElementById('radioWaveBars'); if (wave) wave.classList.add('is-playing');
    const btn = document.getElementById('btnRadioPlay'); if (btn) btn.textContent = '⏸ إيقاف مؤقت';
    return;
  }
  playMorningRadioAudio();
}

function stopMorningRadio() {
  try { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); } catch (e) {}
  const wave = document.getElementById('radioWaveBars'); if (wave) wave.classList.remove('is-playing');
  const btn = document.getElementById('btnRadioPlay'); if (btn) btn.textContent = '▶ تشغيل النشرة';
}

function onRadioSpeedChange() {
  if ('speechSynthesis' in window && window.speechSynthesis.speaking) playMorningRadioAudio();
}

async function exportInteractiveClientDeck(accId) {
  const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(accId || ACTIVE_CAMP_ID));
  if (!acc) return;
  setLoading(true, `🎬 جاري تجهيز العرض التفاعلي للعميل "${acc.name}"...`);
  try {
    const rep = acc.fbAdsReport || {};
    const meta = (rep._meta && typeof rep._meta === 'object') ? rep._meta : {};
    const cur = rep.currency || 'EGP';
    const pM = (rep.periods && (rep.periods.thisMonth || rep.periods.last7d)) || { spend: 0, reach: 0, ctr: 0, frequency: 0 };
    const camps = Array.isArray(rep.campaigns) ? rep.campaigns : [];
    const totRes = camps.reduce((s, c) => s + Number((c.thisMonth && c.thisMonth.results) || (c.last7d && c.last7d.results) || 0), 0);
    const spendM = Number(pM.spend || 0);
    const cprM = totRes > 0 ? Math.round((spendM / totRes) * 100) / 100 : 0;

    let bestAd = null;
    camps.forEach(c => {
      (Array.isArray(c.ads) ? c.ads : []).forEach(ad => {
        const m = ad.thisMonth || ad.last7d || {};
        if (!bestAd || (Number(m.results || 0) > Number(bestAd.results || 0)) || (Number(m.spend || 0) > Number(bestAd.spend || 0) && Number(bestAd.results || 0) === 0)) {
          bestAd = { name: ad.name, thumb: ad.thumbnail || '', spend: Number(m.spend || 0), results: Number(m.results || 0), cpr: Number(m.cpr || 0), label: m.resultLabel || 'نتيجة' };
        }
      });
    });

    const ym = String(APP_DATA.today || '').slice(0, 7);
    const salesM = (Array.isArray(meta.salesLog) ? meta.salesLog : []).filter(s => String(s.date || '').startsWith(ym)).reduce((sum, s) => sum + (Number(s.amount) || 0), 0);
    const roasM = (spendM > 0 && salesM > 0) ? (salesM / spendM).toFixed(2) : '';

    let aiSummary = 'أداء مستقر ونمو متواصل في الوصول والنتائج خلال الفترة الحالية، مع تركيز الميزانية على أعلى الإعلانات كفاءة لتحقيق أفضل عائد.';
    let aiNextPlan = '1. التوسع التدريجي في الحملات الأعلى كفاءة.\n2. إطلاق كرياتيف جديد (ريلز + عروض مباشرة) للحفاظ على انخفاض تكلفة النتيجة.\n3. متابعة يومية لجودة الاستهداف والرسائل.';
    if (getGeminiApiKey() && navigator.onLine) {
      try {
        const p = `لعميل "${acc.name}" عن شهر ${ym}: صرف ${spendM} ${cur}، وصول ${pM.reach}، نتائج ${totRes}، CTR ${pM.ctr}%${roasM ? '، ROAS ' + roasM + 'x' : ''}.
ارجع بـ JSON Object فقط فيه حقلين بالعربي الاحترافي الشيك: {"summary":"ملخص تنفيذي مطمئن من سطرين","nextPlan":"3 نقاط قصيرة لخطة الشهر القادم مفصولة بسطر جديد"}`;
        const raw = await callGeminiRaw(p, { jsonMode: true, maxTokens: 450, temperature: 0.55 });
        const j = parseJsonLoose(raw);
        if (j && j.summary) aiSummary = j.summary;
        if (j && j.nextPlan) aiNextPlan = j.nextPlan;
      } catch (e) {}
    }

    const series = Array.isArray(rep.dailySeries) ? rep.dailySeries.slice(-14) : [];
    const maxS = Math.max(1, ...series.map(d => Number(d.spend) || 0));
    const barsSvg = series.map((d, i) => {
      const sp = Number(d.spend || 0);
      const h = Math.max(4, Math.round((sp / maxS) * 140));
      const x = 14 + i * 38;
      return `<g><rect x="${x}" y="${155 - h}" width="24" height="${h}" rx="6" fill="url(#gBar)"/><text x="${x + 12}" y="175" text-anchor="middle" fill="#94a3b8" font-size="10">${esc(String(d.date || '').slice(5))}</text></g>`;
    }).join('');

    const deckHtml = `<!DOCTYPE html>
<html lang="ar" dir="rtl"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>تقرير أداء ${esc(acc.name)} — ${esc(ym)}</title>
<style>
  *{box-sizing:border-box} body{margin:0;background:#05060a;color:#f5f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Tahoma,Arial,sans-serif;overflow:hidden}
  .deck{position:relative;width:100vw;height:100dvh}
  .slide{position:absolute;inset:0;padding:34px 24px 86px;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;opacity:0;transform:translateY(22px) scale(.98);pointer-events:none;transition:opacity .45s cubic-bezier(.22,1,.36,1),transform .45s cubic-bezier(.22,1,.36,1);background:radial-gradient(ellipse 80% 45% at 50% -10%,rgba(10,132,255,.22),transparent 65%),radial-gradient(ellipse 60% 40% at 90% 90%,rgba(191,90,242,.15),transparent 60%),#05060a}
  .slide.active{opacity:1;transform:none;pointer-events:auto}
  .card{width:100%;max-width:780px;background:rgba(22,24,33,.78);border:1px solid rgba(255,255,255,.12);border-radius:26px;padding:28px 24px;box-shadow:inset 0 1px 0 rgba(255,255,255,.12),0 24px 60px rgba(0,0,0,.55)}
  .pill{display:inline-block;padding:5px 14px;border-radius:999px;background:rgba(10,132,255,.18);border:1px solid rgba(10,132,255,.4);color:#64B5FF;font-size:12px;font-weight:800;margin-bottom:12px}
  h1{margin:0 0 10px;font-size:clamp(24px,4.5vw,42px);font-weight:900} h2{margin:0 0 14px;font-size:clamp(20px,3.2vw,30px);font-weight:800}
  .kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;margin-top:16px}
  .kpi{background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.09);border-radius:18px;padding:16px 12px}
  .kpi .l{font-size:12px;color:#9ca3af} .kpi .v{font-size:24px;font-weight:900;margin-top:4px;color:#fff}
  .nav{position:fixed;bottom:18px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:12px;padding:8px 14px;border-radius:999px;background:rgba(20,22,30,.88);border:1px solid rgba(255,255,255,.15);backdrop-filter:blur(16px)}
  .nav button{background:#0A84FF;color:#fff;border:none;border-radius:999px;padding:8px 16px;font-weight:800;cursor:pointer;font-size:13px}
  .nav button.sec{background:rgba(255,255,255,.1)}
  .thumb{width:130px;height:130px;border-radius:18px;object-fit:cover;border:2px solid rgba(255,255,255,.16);margin-bottom:12px}
</style></head><body>
<div class="deck">
  <section class="slide active"><div class="card">
    <div class="pill">تقرير الأداء الشهري • ${esc(ym)}</div>
    <h1>${esc(acc.name)}</h1>
    <p style="color:#cbd5e1;font-size:15px;line-height:1.8;max-width:580px;margin:10px auto 0">${esc(aiSummary)}</p>
    <div class="kpis">
      <div class="kpi"><div class="l">متابعين فيسبوك</div><div class="v" style="color:#64B5FF">${fmtNum(acc.fbFollowers || 0)}</div></div>
      <div class="kpi"><div class="l">متابعين إنستجرام</div><div class="v" style="color:#f472b6">${fmtNum(acc.igFollowers || 0)}</div></div>
      <div class="kpi"><div class="l">الحملات النشطة</div><div class="v" style="color:#5CE07B">${camps.filter(c => !c.isPaused).length}</div></div>
    </div>
  </div></section>
  <section class="slide"><div class="card">
    <div class="pill">أرقام الإعلانات • ${esc(ym)}</div>
    <h2>ملخص النتائج والإنفاق</h2>
    <div class="kpis">
      <div class="kpi"><div class="l">إجمالي الصرف</div><div class="v">${spendM.toLocaleString()} ${esc(cur)}</div></div>
      <div class="kpi"><div class="l">إجمالي الوصول</div><div class="v" style="color:#64B5FF">${fmtNum(pM.reach || 0)}</div></div>
      <div class="kpi"><div class="l">إجمالي النتائج</div><div class="v" style="color:#5CE07B">${totRes.toLocaleString()}</div></div>
      <div class="kpi"><div class="l">متوسط سعر النتيجة</div><div class="v" style="color:#fcd34d">${cprM || '—'}</div></div>
      <div class="kpi"><div class="l">نسبة النقر (CTR)</div><div class="v">${Number(pM.ctr || 0).toFixed(2)}%</div></div>
      ${roasM ? `<div class="kpi"><div class="l">العائد على الصرف (ROAS)</div><div class="v" style="color:#5CE07B">${roasM}x</div></div>` : ''}
    </div>
  </div></section>
  <section class="slide"><div class="card">
    <div class="pill">منحنى الأداء</div>
    <h2>تطور الإنفاق اليومي (آخر ${series.length} يوم)</h2>
    <svg viewBox="0 0 ${Math.max(320, series.length * 38 + 28)} 190" style="width:100%;max-height:220px"><defs><linearGradient id="gBar" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#0A84FF"/><stop offset="100%" stop-color="#BF5AF2"/></linearGradient></defs>${barsSvg}</svg>
  </div></section>
  ${bestAd ? `<section class="slide"><div class="card">
    <div class="pill">🏆 أفضل إعلان أداءً</div>
    ${bestAd.thumb ? `<img class="thumb" src="${esc(bestAd.thumb)}" alt="ad"/>` : ''}
    <h2>${esc(bestAd.name)}</h2>
    <div class="kpis">
      <div class="kpi"><div class="l">النتائج (${esc(bestAd.label)})</div><div class="v" style="color:#5CE07B">${bestAd.results.toLocaleString()}</div></div>
      <div class="kpi"><div class="l">الصرف</div><div class="v">${bestAd.spend.toLocaleString()} ${esc(cur)}</div></div>
      <div class="kpi"><div class="l">سعر النتيجة</div><div class="v" style="color:#fcd34d">${bestAd.cpr || '—'}</div></div>
    </div>
  </div></section>` : ''}
  <section class="slide"><div class="card">
    <div class="pill">🚀 الخطوة القادمة</div>
    <h2>خطة الشهر القادم</h2>
    <div style="text-align:right;font-size:16px;line-height:2;color:#e5e7eb;white-space:pre-line;max-width:600px;margin:14px auto 0">${esc(aiNextPlan)}</div>
  </div></section>
</div>
<div class="nav">
  <button class="sec" onclick="go(-1)">السابق</button>
  <span id="pg" style="font-size:12px;font-weight:800;color:#94a3b8">1 / 1</span>
  <button onclick="go(1)">التالي</button>
</div>
<script>
  const slides=[...document.querySelectorAll('.slide')]; let idx=0;
  function show(n){ idx=(n+slides.length)%slides.length; slides.forEach((s,i)=>s.classList.toggle('active',i===idx)); document.getElementById('pg').textContent=(idx+1)+' / '+slides.length; }
  function go(d){ show(idx+d); }
  show(0);
  document.addEventListener('keydown',e=>{ if(e.key==='ArrowLeft'||e.key==='ArrowDown') go(1); if(e.key==='ArrowRight'||e.key==='ArrowUp') go(-1); });
  let sx=0; document.addEventListener('touchstart',e=>{sx=e.touches[0].clientX},{passive:true});
  document.addEventListener('touchend',e=>{const dx=e.changedTouches[0].clientX-sx; if(dx<-45) go(1); if(dx>45) go(-1);},{passive:true});
</script></body></html>`;

    const blob = new Blob([deckHtml], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const aEl = document.createElement('a');
    aEl.href = url;
    aEl.download = `${acc.name.replace(/[^\w\u0600-\u06FF-]+/g, '_')}_Report_${APP_DATA.today}.html`;
    document.body.appendChild(aEl);
    aEl.click();
    aEl.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    setLoading(false);
    showToast(`🎬 تم تحميل العرض التفاعلي للعميل "${acc.name}" — افتحه أو ابعته للعميل مباشرة!`);
  } catch (err) {
    setLoading(false);
    showToast('❌ ' + err.message);
  }
}
