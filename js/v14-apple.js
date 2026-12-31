// ============================================================================
// V14.0 — Apple Design Edition Engine:
//   1. SF Symbols Iconography Helper
//   2. Apple Light / OLED Dark Mode Engine (persisted + meta theme-color sync)
//   3. Haptic Tactile Feedback (navigator.vibrate)
//   4. Boot Skeleton Shimmer Loading
//   5. Dynamic Island Unified Live Pill (Focus + Work Session + Dwell + Offline)
//   6. iOS Frosted Action Sheet (Decluttered Campaigns Modal)
//   7. Apple Stocks Smooth Bezier Area Charts + Interactive Touch/Mouse Scrubbing
// ============================================================================

const THEME_STORAGE_KEY = 'smm_apple_theme_v14';

// ====== 1. SF Symbols Thin-Stroke SVG Factory ======
function sfIcon(name) {
  const paths = {
    sparkles: '<path d="M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8z"/>',
    sliders: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
    chart: '<path d="M3 3v18h18"/><path d="M7 14l4-4 3 3 5-6"/>',
    clock: '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/>',
    wallet: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
    tag: '<path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
    eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
    calc: '<rect x="4" y="2" width="16" height="20" rx="2"/><line x1="8" y1="6" x2="16" y2="6"/><line x1="8" y1="11" x2="10" y2="11"/><line x1="14" y1="11" x2="16" y2="11"/><line x1="8" y1="16" x2="10" y2="16"/><line x1="14" y1="16" x2="16" y2="16"/>',
    deck: '<rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/>',
    scroll: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/>',
    bulb: '<path d="M9 18h6"/><path d="M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z"/>',
    trend: '<polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/>'
  };
  return `<svg class="sf-svg" viewBox="0 0 24 24" aria-hidden="true">${paths[name] || paths.sparkles}</svg>`;
}

// ====== 2. Haptic Tactile Feedback ======
function triggerHaptic(pattern) {
  try {
    if (navigator && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern || 8);
    }
  } catch (e) {}
}

// ====== 3. Apple Light / OLED Dark Mode Engine ======
function getSavedAppTheme() {
  try { return localStorage.getItem(THEME_STORAGE_KEY) === 'light' ? 'light' : 'dark'; }
  catch (e) { return 'dark'; }
}

function setAppTheme(theme, silent) {
  const mode = theme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', mode);
  try { localStorage.setItem(THEME_STORAGE_KEY, mode); } catch (e) {}
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', mode === 'light' ? '#F2F2F7' : '#000000');

  const sun = document.getElementById('themeIconSun');
  const moon = document.getElementById('themeIconMoon');
  if (sun) sun.classList.toggle('hidden', mode !== 'dark');
  if (moon) moon.classList.toggle('hidden', mode === 'dark');

  document.querySelectorAll('#themeModeSeg .seg-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.themeOpt === mode);
  });
  if (typeof refreshAllSlidingPills === 'function') requestAnimationFrame(refreshAllSlidingPills);
  if (!silent) {
    triggerHaptic(8);
    showToast(mode === 'light' ? 'Apple Light Mode' : 'OLED Dark Mode');
  }
}

function toggleAppTheme() {
  const cur = document.documentElement.getAttribute('data-theme') || getSavedAppTheme();
  setAppTheme(cur === 'light' ? 'dark' : 'light');
}

// Apply saved theme immediately on script parse to avoid flash
setAppTheme(getSavedAppTheme(), true);

// ====== 4. Boot Skeleton Shimmer Loading ======
function showBootSkeleton() {
  const kpi = document.getElementById('kpiGrid');
  if (kpi) {
    kpi.className = 'bento-grid';
    kpi.innerHTML = `
      <div class="bento-card skel-card"><div class="skel-circle"></div><div style="flex:1;"><div class="skel-line w60"></div><div class="skel-line w80"></div><div class="skel-line w50"></div></div></div>
      <div class="bento-card skel-card"><div class="skel-line w40"></div><div class="skel-line h28 w70"></div><div class="skel-line w90"></div></div>
      <div class="bento-card skel-card"><div class="skel-line w50"></div><div class="skel-line h28 w40"></div></div>
      <div class="bento-card skel-card"><div class="skel-line w50"></div><div class="skel-line h28 w40"></div></div>`;
  }
  const rad = document.getElementById('radarMatrixList');
  if (rad) {
    rad.innerHTML = [1, 2, 3, 4].map(() => `
      <div class="skel-row">
        <div class="skel-avatar"></div>
        <div style="flex:1;"><div class="skel-line w40"></div><div class="skel-line w70"></div></div>
      </div>`).join('');
  }
}

// ====== 5. Dynamic Island Unified Live Pill ======
let DI_ACTION_MODE = '';

function updateDynamicIsland() {
  const pill = document.getElementById('dynamicIslandPill');
  const dot = document.getElementById('diDot');
  const lbl = document.getElementById('diLabel');
  const met = document.getElementById('diMetric');
  if (!pill || !dot || !lbl || !met) return;

  const shell = document.getElementById('appShell');
  if (!shell || shell.classList.contains('hidden')) {
    pill.classList.add('hidden');
    return;
  }

  // Priority 1: Active Focus Timer (when minimized)
  if (typeof FOCUS_STATE !== 'undefined' && FOCUS_STATE && FOCUS_STATE.active && FOCUS_STATE.minimized) {
    DI_ACTION_MODE = 'focus';
    pill.classList.remove('hidden');
    dot.className = 'di-dot is-blue';
    lbl.textContent = String(FOCUS_STATE.targetTitle || 'تركيز').slice(0, 18);
    met.textContent = typeof formatClock === 'function' ? formatClock(getFocusCurrentMs()) : '';
    return;
  }

  // Priority 2: Active Work Session ("بداية شغل")
  if (typeof WS_STATE !== 'undefined' && Array.isArray(WS_STATE.active) && WS_STATE.active.length > 0) {
    const wsModal = document.getElementById('workSessionModal');
    const wsOpen = wsModal && !wsModal.classList.contains('hidden');
    if (!wsOpen) {
      DI_ACTION_MODE = 'worksession';
      const first = WS_STATE.active[0];
      pill.classList.remove('hidden');
      dot.className = 'di-dot is-green';
      lbl.textContent = WS_STATE.active.length > 1 ? `بداية شغل (${WS_STATE.active.length})` : String(first.title || 'بداية شغل').slice(0, 18);
      met.textContent = typeof formatClock === 'function' ? formatClock(getWsSlotCurrentMs(first, Date.now())) : '';
      return;
    }
  }

  // Priority 3: Offline / Pending Queue
  const offQ = typeof getOfflineQueue === 'function' ? getOfflineQueue() : [];
  if (!navigator.onLine || offQ.length > 0) {
    DI_ACTION_MODE = 'offline';
    pill.classList.remove('hidden');
    dot.className = !navigator.onLine ? 'di-dot is-amber' : 'di-dot is-blue';
    lbl.textContent = !navigator.onLine ? 'وضع الأوفلاين' : 'مزامنة محفوظة';
    met.textContent = offQ.length ? `${offQ.length} محفوظ` : 'محلي';
    return;
  }

  // Priority 4: Live Brand Auto-Dwell (when Command Room or Campaigns open)
  if (typeof AUTO_DWELL_SESSION !== 'undefined' && AUTO_DWELL_SESSION) {
    const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(AUTO_DWELL_SESSION.accId));
    const sec = Math.max(0, Math.floor((Date.now() - AUTO_DWELL_SESSION.totalStartedAt) / 1000));
    if (sec >= 3 && acc) {
      DI_ACTION_MODE = 'dwell';
      pill.classList.remove('hidden');
      dot.className = 'di-dot is-green';
      lbl.textContent = String(acc.name || '').slice(0, 16);
      met.textContent = `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
      return;
    }
  }

  DI_ACTION_MODE = '';
  pill.classList.add('hidden');
}

function handleDynamicIslandClick() {
  triggerHaptic(8);
  if (DI_ACTION_MODE === 'focus' && typeof setFocusMinimized === 'function') {
    setFocusMinimized(false);
  } else if (DI_ACTION_MODE === 'worksession' && typeof openWorkSessionModal === 'function') {
    openWorkSessionModal();
  } else if (DI_ACTION_MODE === 'offline' && typeof handleOfflinePillClick === 'function') {
    handleOfflinePillClick();
  } else if (DI_ACTION_MODE === 'dwell' && typeof openTimeRetainerRoiModal === 'function') {
    openTimeRetainerRoiModal();
  }
}

// ====== 6. iOS Frosted Action Sheet Engine ======
let IOS_AS_ACTIONS = [];

function openAppleActionSheet(title, subtitle, items) {
  triggerHaptic(8);
  IOS_AS_ACTIONS = Array.isArray(items) ? items : [];
  const tEl = document.getElementById('iosAsTitle');
  const sEl = document.getElementById('iosAsSub');
  const lEl = document.getElementById('iosAsList');
  if (tEl) tEl.textContent = title || '';
  if (sEl) {
    sEl.textContent = subtitle || '';
    sEl.classList.toggle('hidden', !subtitle);
  }
  if (lEl) {
    lEl.innerHTML = IOS_AS_ACTIONS.map((it, idx) => `
      <button type="button" class="ios-as-row ${it.accent ? 'is-accent' : ''}" onclick="execAppleActionSheetItem(${idx})">
        <span class="ios-as-icon">${sfIcon(it.icon || 'sparkles')}</span>
        <span class="ios-as-text">
          <strong>${esc(it.label)}</strong>
          ${it.sub ? `<small>${esc(it.sub)}</small>` : ''}
        </span>
      </button>`).join('');
  }
  const sheet = document.getElementById('appleActionSheet');
  if (sheet) sheet.classList.remove('hidden');
}

function closeAppleActionSheet() {
  const sheet = document.getElementById('appleActionSheet');
  if (sheet) sheet.classList.add('hidden');
}

function execAppleActionSheetItem(idx) {
  const it = IOS_AS_ACTIONS[idx];
  closeAppleActionSheet();
  triggerHaptic(10);
  if (it && typeof it.onClick === 'function') it.onClick();
}

function openCampaignAiActionSheet(accId) {
  const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(accId));
  if (!acc) return;
  openAppleActionSheet(`ذكاء اصطناعي — ${acc.name}`, 'تحليلات وقرارات فورية مبنية على أرقام حسابك', [
    { icon: 'trend', label: 'تحليل واتخاذ قرار (Scale / Pause)', sub: 'توصيات فورية بالأرقام لأقوى وأضعف حملة', accent: true, onClick: () => runAiMediaBuyer(acc.id) },
    { icon: 'wallet', label: 'توزيع الميزانية الذكي', sub: 'تقسيمة عملية بين الوعي والرسائل والاختبار', onClick: () => openAiBudgetAllocator(acc.id) },
    { icon: 'chart', label: 'تحليل أنماط الـ 14 يوم', sub: 'أقوى وأضعف أيام الأسبوع في الصرف والتكلفة', onClick: () => runAiPatternDetector(acc.id) },
    { icon: 'scroll', label: 'صياغة تقرير للعميل', sub: 'رسمي / ودي / مصري شيك جاهز للواتساب', onClick: () => openAiClientReport(acc.id, CAMP_MODAL_PERIOD) },
    { icon: 'bulb', label: 'أفكار كرياتيف وزوايا جديدة', sub: 'تجديد الإعلانات وعلاج الإرهاق الإعلاني', onClick: () => runAiCreativeRefresh(acc.id, '') }
  ]);
}

function openCampaignToolsActionSheet(accId) {
  const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(accId));
  if (!acc) return;
  const items = [
    { icon: 'clock', label: 'تفصيلات الأداء (ساعة / منصة / سن)', sub: 'بيانات لايف من Meta Graph API', accent: true, onClick: () => openMetaBreakdownsModal(acc.id, 'hourly') },
    { icon: 'scroll', label: 'سجل تغييرات ميتا الرسمي', sub: 'مين عدّل الميزانية أو أوقف حملة وبالدقيقة', onClick: () => openMetaBreakdownsModal(acc.id, 'audit') },
    { icon: 'calc', label: 'محاكي الـ Scaling وحاسبة الضريبة', sub: 'توقّع النتائج بالتشبّع + ضريبة 14% وفرق الكارت', onClick: () => openAdsSimulatorModal(acc.id) },
    { icon: 'calendar', label: 'مقارنة أداء الشهور', sub: 'أرشيف اللقطات الشهرية الثابتة', onClick: () => openSalesRoasModal(acc.id, 'months') },
    { icon: 'eye', label: 'رادار المنافسين (Ad Library)', sub: 'متابعة إعلانات وعروض أهم منافسي البراند', onClick: () => openSalesRoasModal(acc.id, 'competitors') }
  ];
  if (!IS_READONLY) {
    items.splice(2, 0,
      { icon: 'wallet', label: 'المبيعات الحقيقية والـ True ROAS', sub: 'ربط صرف ميتا بالمبيعات الفعلية للبراند', accent: true, onClick: () => openSalesRoasModal(acc.id, 'sales') },
      { icon: 'tag', label: 'تسجيل علامة تعديل A/B', sub: 'تظهر كعلامة ★ فوق منحنى الـ 14 يوم', onClick: () => openSalesRoasModal(acc.id, 'ab') }
    );
  }
  openAppleActionSheet(`تحليل وأدوات — ${acc.name}`, 'أدوات متقدمة لقياس الأداء وتوقّع النمو', items);
}

// ====== 7. Apple Stocks Smooth Bezier Area Curves + Interactive Scrubbing ======
const STOCK_CHART_STORE = {};

function buildSmoothBezierPath(pts) {
  if (!pts.length) return '';
  if (pts.length === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

function buildMiniSparklineSvg(vals) {
  const arr = (Array.isArray(vals) && vals.length >= 2) ? vals : [0, 0];
  const W = 160, H = 34, pad = 4;
  const maxV = Math.max(1, ...arr);
  const pts = arr.map((v, i) => ({
    x: pad + (i / (arr.length - 1)) * (W - pad * 2),
    y: H - pad - ((Math.max(0, Number(v) || 0) / maxV) * (H - pad * 2))
  }));
  const lineD = buildSmoothBezierPath(pts);
  const areaD = `${lineD} L ${pts[pts.length - 1].x.toFixed(1)} ${H} L ${pts[0].x.toFixed(1)} ${H} Z`;
  const last = pts[pts.length - 1];
  return `<svg viewBox="0 0 ${W} ${H}" class="bento-spark-svg" aria-hidden="true">
    <defs><linearGradient id="sparkGradV14" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#0A84FF" stop-opacity="0.38"/><stop offset="100%" stop-color="#0A84FF" stop-opacity="0"/></linearGradient></defs>
    <path d="${areaD}" fill="url(#sparkGradV14)"/>
    <path d="${lineD}" fill="none" stroke="#0A84FF" stroke-width="2" stroke-linecap="round"/>
    <circle cx="${last.x.toFixed(1)}" cy="${last.y.toFixed(1)}" r="3" fill="#0A84FF"/>
  </svg>`;
}

function buildAppleStocksAreaChart(series, cur, abMarkers, chartId) {
  const W = 560, H = 164, padL = 14, padR = 14, padT = 20, padB = 26;
  const safeId = String(chartId || 'st').replace(/[^a-zA-Z0-9_]/g, '_');
  const maxV = Math.max(1, ...series.map(d => Number(d.spend) || 0));
  const abByDate = {};
  (Array.isArray(abMarkers) ? abMarkers : []).forEach(mk => {
    if (!mk || !mk.date) return;
    if (!abByDate[mk.date]) abByDate[mk.date] = [];
    abByDate[mk.date].push(mk);
  });

  const pts = series.map((d, i) => {
    const sp = Number(d.spend) || 0;
    const x = series.length === 1 ? W / 2 : padL + (i / (series.length - 1)) * (W - padL - padR);
    const y = padT + (1 - sp / maxV) * (H - padT - padB);
    return { x, y, sp, d, mks: abByDate[d.date] || [] };
  });

  const lineD = buildSmoothBezierPath(pts);
  const areaD = pts.length >= 2
    ? `${lineD} L ${pts[pts.length - 1].x.toFixed(1)} ${H - padB} L ${pts[0].x.toFixed(1)} ${H - padB} Z`
    : '';

  const shownMarkers = [];
  const pinsSvg = pts.map(p => {
    if (!p.mks.length) return '';
    p.mks.forEach(m => shownMarkers.push(m));
    return `<g><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="5.5" fill="#BF5AF2" stroke="#0c0e14" stroke-width="2"/><text x="${p.x.toFixed(1)}" y="${(p.y - 9).toFixed(1)}" text-anchor="middle" fill="#E9D5FF" font-size="9" font-weight="800">★</text></g>`;
  }).join('');

  const xLabels = pts.map((p, idx) => {
    const show = idx === 0 || idx === pts.length - 1 || idx === Math.floor(pts.length / 2);
    if (!show) return '';
    const lbl = p.d.date === APP_DATA.today ? 'اليوم' : String(p.d.date || '').slice(5);
    return `<text x="${p.x.toFixed(1)}" y="${H - 7}" text-anchor="middle" fill="var(--muted)" font-size="10" font-weight="700">${esc(lbl)}</text>`;
  }).join('');

  STOCK_CHART_STORE[safeId] = { mode: 'spend', cur, W, H, padB, pts };
  const last = pts[pts.length - 1];
  const abLegend = shownMarkers.length ? `<div class="ab-legend-row">${shownMarkers.slice(0, 5).map(mk => `<span class="ab-legend-chip">★ ${esc(mk.date.slice(5))}: ${esc(mk.label)}</span>`).join('')}</div>` : '';

  return `<div class="stocks-chart-box">
    <div class="stocks-chart-hud">
      <span class="stocks-chart-title">منحنى الصرف اليومي (${series.length} يوم)</span>
      <span class="stocks-chart-readout" id="hud_${safeId}">${esc(last.d.date === APP_DATA.today ? 'اليوم' : last.d.date)} • <strong>${last.sp.toLocaleString()} ${esc(cur)}</strong> • CTR ${Number(last.d.ctr || 0).toFixed(1)}%</span>
    </div>
    <div class="stocks-svg-wrap" data-stock-scrub="${safeId}" onpointermove="scrubStockChart(event, '${safeId}')" onpointerdown="scrubStockChart(event, '${safeId}')">
      <svg viewBox="0 0 ${W} ${H}" class="stocks-svg">
        <defs>
          <linearGradient id="area_${safeId}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#0A84FF" stop-opacity="0.34"/>
            <stop offset="100%" stop-color="#0A84FF" stop-opacity="0"/>
          </linearGradient>
        </defs>
        <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="var(--hairline)" stroke-width="1"/>
        ${areaD ? `<path d="${areaD}" fill="url(#area_${safeId})"/>` : ''}
        <path d="${lineD}" fill="none" stroke="#0A84FF" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
        ${pinsSvg}
        <line id="xline_${safeId}" x1="${last.x.toFixed(1)}" y1="${padT}" x2="${last.x.toFixed(1)}" y2="${H - padB}" stroke="rgba(10,132,255,0.55)" stroke-dasharray="3 3" stroke-width="1.2"/>
        <circle id="xdot_${safeId}" cx="${last.x.toFixed(1)}" cy="${last.y.toFixed(1)}" r="5" fill="#0A84FF" stroke="#ffffff" stroke-width="2"/>
        ${xLabels}
      </svg>
    </div>
    <div style="font-size:10.5px; color:var(--muted); margin-top:4px; text-align:center;">اسحب صباعك أو الماوس فوق المنحنى لقراءة تفاصيل كل يوم</div>
    ${abLegend}
  </div>`;
}

function buildAppleRoasCurveChart(daysList, cur) {
  if (!daysList || !daysList.length) return '';
  const W = 560, H = 164, padL = 14, padR = 14, padT = 20, padB = 26;
  const safeId = 'roas_' + String(SR_ACTIVE_ACC_ID || 'x').replace(/[^a-zA-Z0-9_]/g, '_');
  const maxV = Math.max(10, ...daysList.map(d => Math.max(d.spend, d.sales)));
  const ptsSpend = daysList.map((d, i) => ({
    x: daysList.length === 1 ? W / 2 : padL + (i / (daysList.length - 1)) * (W - padL - padR),
    y: padT + (1 - d.spend / maxV) * (H - padT - padB),
    val: d.spend, d
  }));
  const ptsSales = daysList.map((d, i) => ({
    x: daysList.length === 1 ? W / 2 : padL + (i / (daysList.length - 1)) * (W - padL - padR),
    y: padT + (1 - d.sales / maxV) * (H - padT - padB),
    val: d.sales, d
  }));
  const dSp = buildSmoothBezierPath(ptsSpend);
  const dSl = buildSmoothBezierPath(ptsSales);
  const aSl = ptsSales.length >= 2 ? `${dSl} L ${ptsSales[ptsSales.length - 1].x.toFixed(1)} ${H - padB} L ${ptsSales[0].x.toFixed(1)} ${H - padB} Z` : '';
  const xLabels = ptsSpend.map((p, idx) => {
    const show = idx === 0 || idx === ptsSpend.length - 1 || idx === Math.floor(ptsSpend.length / 2);
    return show ? `<text x="${p.x.toFixed(1)}" y="${H - 7}" text-anchor="middle" fill="var(--muted)" font-size="10" font-weight="700">${esc(String(p.d.date || '').slice(5))}</text>` : '';
  }).join('');

  STOCK_CHART_STORE[safeId] = { mode: 'roas', cur, W, H, padB, pts: ptsSales, ptsSpend };
  const lastSl = ptsSales[ptsSales.length - 1];
  const lastSp = ptsSpend[ptsSpend.length - 1];
  const lastRoas = lastSp.val > 0 && lastSl.val > 0 ? (lastSl.val / lastSp.val).toFixed(2) + 'x' : '—';

  return `<div class="stocks-chart-box" style="margin:10px 0;">
    <div class="stocks-chart-hud">
      <span class="stocks-chart-title">المبيعات مقابل صرف ميتا</span>
      <span class="stocks-chart-readout" id="hud_${safeId}">${esc(lastSl.d.date.slice(5))} • مبيعات <strong style="color:#30D158;">${lastSl.val.toLocaleString()}</strong> • صرف <strong style="color:#0A84FF;">${lastSp.val.toLocaleString()}</strong> • ROAS ${lastRoas}</span>
    </div>
    <div class="stocks-svg-wrap" data-stock-scrub="${safeId}" onpointermove="scrubStockChart(event, '${safeId}')" onpointerdown="scrubStockChart(event, '${safeId}')">
      <svg viewBox="0 0 ${W} ${H}" class="stocks-svg">
        <defs>
          <linearGradient id="area_${safeId}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#30D158" stop-opacity="0.30"/>
            <stop offset="100%" stop-color="#30D158" stop-opacity="0"/>
          </linearGradient>
        </defs>
        ${aSl ? `<path d="${aSl}" fill="url(#area_${safeId})"/>` : ''}
        <path d="${dSp}" fill="none" stroke="#0A84FF" stroke-width="2.2" stroke-dasharray="4 3" stroke-linecap="round"/>
        <path d="${dSl}" fill="none" stroke="#30D158" stroke-width="2.6" stroke-linecap="round"/>
        <line id="xline_${safeId}" x1="${lastSl.x.toFixed(1)}" y1="${padT}" x2="${lastSl.x.toFixed(1)}" y2="${H - padB}" stroke="rgba(48,209,88,0.55)" stroke-dasharray="3 3" stroke-width="1.2"/>
        <circle id="xdot_${safeId}" cx="${lastSl.x.toFixed(1)}" cy="${lastSl.y.toFixed(1)}" r="5" fill="#30D158" stroke="#ffffff" stroke-width="2"/>
        ${xLabels}
      </svg>
    </div>
  </div>`;
}

function scrubStockChart(ev, safeId) {
  const st = STOCK_CHART_STORE[safeId];
  if (!st || !st.pts || !st.pts.length) return;
  const wrap = ev.currentTarget;
  if (!wrap) return;
  const rect = wrap.getBoundingClientRect();
  const relX = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * st.W;
  let bestIdx = 0, bestDist = Infinity;
  st.pts.forEach((p, idx) => {
    const dist = Math.abs(p.x - relX);
    if (dist < bestDist) { bestDist = dist; bestIdx = idx; }
  });
  const p = st.pts[bestIdx];
  const xl = document.getElementById('xline_' + safeId);
  const xd = document.getElementById('xdot_' + safeId);
  const hud = document.getElementById('hud_' + safeId);
  if (xl) { xl.setAttribute('x1', p.x.toFixed(1)); xl.setAttribute('x2', p.x.toFixed(1)); }
  if (xd) { xd.setAttribute('cx', p.x.toFixed(1)); xd.setAttribute('cy', p.y.toFixed(1)); }
  if (hud) {
    if (st.mode === 'roas') {
      const spP = st.ptsSpend[bestIdx];
      const roasTxt = (spP && spP.val > 0 && p.val > 0) ? (p.val / spP.val).toFixed(2) + 'x' : '—';
      hud.innerHTML = `${esc(p.d.date.slice(5))} • مبيعات <strong style="color:#30D158;">${p.val.toLocaleString()}</strong> • صرف <strong style="color:#0A84FF;">${spP.val.toLocaleString()}</strong> • ROAS ${roasTxt}`;
    } else {
      const mkTxt = p.mks && p.mks.length ? ` • ★ ${esc(p.mks[0].label)}` : '';
      hud.innerHTML = `${esc(p.d.date === APP_DATA.today ? 'اليوم' : p.d.date)} • <strong>${p.sp.toLocaleString()} ${esc(st.cur)}</strong> • وصول ${fmtNum(p.d.reach || 0)} • CTR ${Number(p.d.ctr || 0).toFixed(1)}%${mkTxt}`;
    }
  }
}

document.addEventListener('DOMContentLoaded', () => {
  setAppTheme(getSavedAppTheme(), true);
  setInterval(updateDynamicIsland, 1000);
});
