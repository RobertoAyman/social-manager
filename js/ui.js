    // ====== TAB 1: TODAY ======
    // ====== V8.2: Per-Account Tracking Helpers ======
    function isTrackPosts(a) { return !a || a.trackPosts !== false; }
    function isTrackStories(a) { return !a || a.trackStories !== false; }
    function isTrackAds(a) { return !a || a.trackAds !== false; }

    function trackScopeLabel(a) {
      const p = isTrackPosts(a), s = isTrackStories(a), d = isTrackAds(a);
      if (p && s && d) return '';
      const parts = [];
      if (p) parts.push('📝 بوستات');
      if (s) parts.push('📱 ستوري');
      if (d) parts.push('💳 إعلانات');
      if (!parts.length) return '📝 ملاحظات/مالية بس';
      if (parts.length === 1) return parts[0] + ' بس';
      return parts.join(' • ');
    }

    function trackBadgeHTML(a) {
      const lbl = trackScopeLabel(a);
      return lbl ? `<span class="badge badge-muted">${lbl}</span>` : '';
    }

    function applyTrackPreset(mode) {
      const p = (mode === 'all' || mode === 'content' || mode === 'posts');
      const s = (mode === 'all' || mode === 'content');
      const d = (mode === 'all' || mode === 'ads');
      document.getElementById('aTrackPosts').checked = p;
      document.getElementById('aTrackStories').checked = s;
      document.getElementById('aTrackAds').checked = d;
      updateAccountFormVisibility();
    }

    function updateAccountFormVisibility() {
      const p = document.getElementById('aTrackPosts').checked;
      const s = document.getElementById('aTrackStories').checked;
      const d = document.getElementById('aTrackAds').checked;

      document.getElementById('lblTrackPosts').classList.toggle('is-on', p);
      document.getElementById('lblTrackStories').classList.toggle('is-on', s);
      document.getElementById('lblTrackAds').classList.toggle('is-on', d);

      document.querySelectorAll('#accountForm .grp-posts').forEach(el => el.classList.toggle('hidden', !p));
      document.querySelectorAll('#accountForm .grp-stories').forEach(el => el.classList.toggle('hidden', !s));
      document.querySelectorAll('#accountForm .grp-ads').forEach(el => el.classList.toggle('hidden', !d));

      const rateInp = document.getElementById('aRate');
      if (rateInp) rateInp.required = p;

      const hint = document.getElementById('trackNoneHint');
      if (hint) hint.classList.toggle('hidden', p || s || d);

      const pAll = document.getElementById('presetTrackAll');
      const pAds = document.getElementById('presetTrackAds');
      const pCnt = document.getElementById('presetTrackContent');
      const pPst = document.getElementById('presetTrackPosts');
      if (pAll) pAll.classList.toggle('active', p && s && d);
      if (pAds) pAds.classList.toggle('active', !p && !s && d);
      if (pCnt) pCnt.classList.toggle('active', p && s && !d);
      if (pPst) pPst.classList.toggle('active', p && !s && !d);
    }

    // ====== V13.0: 1-Click Meta Deep Links + View Mode + Live Nav Badges ======
    const ACC_VIEW_KEY = 'SMM_ACC_VIEW_V9';
    let ACC_VIEW_MODE = 'compact';

    function loadAccViewMode() {
      try {
        const saved = localStorage.getItem(ACC_VIEW_KEY);
        if (saved === 'compact' || saved === 'detailed') ACC_VIEW_MODE = saved;
      } catch (e) {}
      syncAccViewButtons();
    }

    function setAccViewMode(mode) {
      ACC_VIEW_MODE = (mode === 'compact') ? 'compact' : 'detailed';
      try { localStorage.setItem(ACC_VIEW_KEY, ACC_VIEW_MODE); } catch (e) {}
      syncAccViewButtons();
      renderAccounts();
    }

    function syncAccViewButtons() {
      const bDet = document.getElementById('btnAccViewDetailed');
      const bCmp = document.getElementById('btnAccViewCompact');
      if (bDet) bDet.classList.toggle('active', ACC_VIEW_MODE === 'detailed');
      if (bCmp) bCmp.classList.toggle('active', ACC_VIEW_MODE === 'compact');
      const grid = document.getElementById('sub-acc-list');
      if (grid) grid.classList.toggle('is-compact', ACC_VIEW_MODE === 'compact');
    }

    function getMetaNumericActId(raw) {
      const s = String(raw || '').trim();
      if (!s) return '';
      return s.replace(/^act_/i, '').trim();
    }

    function metaQuickLinksHTML(acc, opts) {
      if (!acc) return '';
      opts = opts || {};
      const showAds = opts.ads !== false;
      const showSuite = opts.suite !== false;
      const showFb = opts.fb !== false;
      const showIg = opts.ig !== false;

      const links = [];
      const numAct = getMetaNumericActId(acc.adAccountId);
      const pid = String(acc.pageId || '').trim();
      const igUser = String(acc.igUsername || '').trim().replace(/^@+/, '');

      if (showAds && numAct) {
        const adsUrl = `https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${encodeURIComponent(numAct)}`;
        links.push(`<a class="meta-link-pill lnk-ads" href="${adsUrl}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()" title="فتح حساب الإعلانات مباشرة في Ads Manager">📊 Ads Manager</a>`);
      }
      if (showSuite && pid) {
        const suiteUrl = `https://business.facebook.com/latest/home?asset_id=${encodeURIComponent(pid)}`;
        links.push(`<a class="meta-link-pill lnk-suite" href="${suiteUrl}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()" title="فتح Meta Business Suite والجدولة لهذه الصفحة">🗓️ Business Suite</a>`);
      }
      if (showFb && pid) {
        const fbUrl = `https://www.facebook.com/${encodeURIComponent(pid)}`;
        links.push(`<a class="meta-link-pill lnk-fb" href="${fbUrl}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()" title="فتح صفحة فيسبوك">📘 فيسبوك</a>`);
      }
      if (showIg && igUser) {
        const igUrl = `https://www.instagram.com/${encodeURIComponent(igUser)}/`;
        links.push(`<a class="meta-link-pill lnk-ig" href="${igUrl}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()" title="فتح حساب إنستجرام">📸 إنستجرام</a>`);
      }
      if (!links.length) return '';
      return `<div class="meta-links-row">${links.join('')}</div>`;
    }

    function updateNavBadges(unreviewedCount, contentNeedCount, adAlertsCount, openTasksCount) {
      const setB = (id, count, cls) => {
        const el = document.getElementById(id);
        if (!el) return;
        const n = Number(count) || 0;
        el.textContent = n > 99 ? '99+' : String(n);
        el.classList.toggle('hidden', n <= 0);
        el.classList.remove('is-warn', 'is-accent');
        if (cls) el.classList.add(cls);
      };
      setB('navBadgeToday', unreviewedCount, 'is-accent');
      setB('navBadgeContent', contentNeedCount, 'is-warn');
      setB('navBadgeAds', adAlertsCount, '');
      setB('navBadgeAccounts', openTasksCount, 'is-accent');
    }

    function countAccountOpenTasks(accName) {
      if (!accName || !Array.isArray(APP_DATA.tasks)) return 0;
      return APP_DATA.tasks.filter(t => t.accountName === accName && t.status !== 'تم').length;
    }

    function renderKPIs() {
      const accs = typeof getActiveAccounts === 'function' ? getActiveAccounts() : APP_DATA.accounts;
      const total = accs.length;
      const reviewed = accs.filter(a => a.reviewedToday).length;
      const unreviewed = Math.max(0, total - reviewed);
      const adAlerts = accs.filter(a => {
        if (!isTrackAds(a)) return false;
        if (alertCount(a) > 0) return true;
        const eb = getEffectiveBalanceInfo(a);
        if (eb.isFunds) return eb.balance <= getFundsEmptyThreshold(eb.currency) || (eb.daysLeft !== null && eb.daysLeft <= 2);
        return a.dailyAdSpend > 0 && a.adDaysLeft !== null && a.adDaysLeft <= 2;
      }).length;
      const trackedAdsTotal = accs.filter(a => isTrackAds(a)).length;
      const safeAdsCnt = Math.max(0, trackedAdsTotal - adAlerts);
      const storiesNeed = accs.filter(a => isTrackStories(a) && a.stories !== 'متوقف' && (a.fbLiveStoriesCount === 0 || isStoryUrgent(a) || isStorySoon(a))).length;
      const pubDue = accs.filter(a => isTrackPosts(a) && (a.status === 'متأخر - انشر فوراً' || a.status === 'مطلوب النهاردة')).length;
      const contentNeed = accs.filter(a => (isTrackPosts(a) && (a.status === 'متأخر - انشر فوراً' || a.status === 'مطلوب النهاردة')) || (isTrackStories(a) && a.stories !== 'متوقف' && (a.fbLiveStoriesCount === 0 || isStoryUrgent(a) || isStorySoon(a)))).length;
      const openTasksCount = (APP_DATA.tasks || []).filter(t => t.status !== 'تم').length;
      const doneTasksCount = (APP_DATA.tasks || []).filter(t => t.status === 'تم').length;

      updateNavBadges(unreviewed, contentNeed, adAlerts, openTasksCount);
      const tBadge = document.getElementById('todayTasksBadge');
      const openSideCnt = IS_READONLY ? 0 : (APP_DATA.sideTasks || []).filter(s => !s.isDone).length;
      if (tBadge) tBadge.textContent = String(openTasksCount + openSideCnt);

      // Compute 3 Apple Activity Ring percentages
      const pctCheck = total > 0 ? Math.round((reviewed / total) * 100) : 0;
      const pctAdsSafe = trackedAdsTotal > 0 ? Math.round((safeAdsCnt / trackedAdsTotal) * 100) : 100;
      const totContentPool = Math.max(1, total);
      const pctContent = Math.max(0, Math.min(100, Math.round(((totContentPool - contentNeed) / totContentPool) * 100)));

      const ringDash = (r, pct) => {
        const c = 2 * Math.PI * r;
        const off = c * (1 - Math.max(0.03, Math.min(1, pct / 100)));
        return `stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}"`;
      };

      // Aggregate Today Spend & 7-Day Sparkline across all active brands
      let totalSpendToday = 0;
      const dayTotals = {};
      accs.forEach(a => {
        if (!isTrackAds(a)) return;
        const rep = a.fbAdsReport || {};
        const pT = rep.periods && rep.periods.today;
        totalSpendToday += Number((pT && pT.spend !== undefined) ? pT.spend : (a.fbAdSpendToday || 0));
        if (Array.isArray(rep.dailySeries)) {
          rep.dailySeries.slice(-7).forEach(d => {
            if (d && d.date) dayTotals[d.date] = (dayTotals[d.date] || 0) + (Number(d.spend) || 0);
          });
        }
      });
      const sparkKeys = Object.keys(dayTotals).sort().slice(-7);
      const sparkVals = sparkKeys.map(k => dayTotals[k]);
      const sparkSvg = typeof buildMiniSparklineSvg === 'function' ? buildMiniSparklineSvg(sparkVals) : '';

      const kpiEl = document.getElementById('kpiGrid');
      if (!kpiEl) return;
      kpiEl.className = 'bento-grid';
      kpiEl.innerHTML = `
        <div class="bento-card bento-rings clickable" onclick="setTodaySubTab('check')">
          <div class="bento-rings-svg">
            <svg viewBox="0 0 100 100" width="84" height="84" aria-hidden="true">
              <circle cx="50" cy="50" r="42" class="ring-track"/>
              <circle cx="50" cy="50" r="32" class="ring-track"/>
              <circle cx="50" cy="50" r="22" class="ring-track"/>
              <circle cx="50" cy="50" r="42" class="ring-fill ring-blue" ${ringDash(42, pctCheck)}/>
              <circle cx="50" cy="50" r="32" class="ring-fill ring-green" ${ringDash(32, pctAdsSafe)}/>
              <circle cx="50" cy="50" r="22" class="ring-fill ring-amber" ${ringDash(22, pctContent)}/>
            </svg>
          </div>
          <div class="bento-rings-info">
            <div class="bento-eyebrow">إنجاز اليوم</div>
            <div class="bento-ring-row"><span class="ring-dot blue"></span><span>المراجعة</span><strong>${reviewed}/${total}</strong></div>
            <div class="bento-ring-row"><span class="ring-dot green"></span><span>إعلانات آمنة</span><strong>${pctAdsSafe}%</strong></div>
            <div class="bento-ring-row"><span class="ring-dot amber"></span><span>محتوى مؤمّن</span><strong>${pctContent}%</strong></div>
          </div>
        </div>

        <div class="bento-card bento-spend clickable" onclick="switchTab('ads')">
          <div class="bento-top-row">
            <span class="bento-eyebrow">صرف اليوم</span>
            <span class="bento-chip">${total} براند</span>
          </div>
          <div class="bento-big-num">${Math.round(totalSpendToday).toLocaleString()} <span class="bento-cur">EGP</span></div>
          <div class="bento-spark-wrap">${sparkSvg}</div>
        </div>

        <div class="bento-card bento-mini clickable ${adAlerts > 0 ? 'is-danger' : 'is-ok'}" onclick="switchTab('ads')">
          <div class="bento-top-row">
            <span class="bento-eyebrow">تنبيهات الإعلانات</span>
            <span class="status-dot ${adAlerts > 0 ? 'danger' : 'ok'}"></span>
          </div>
          <div class="bento-mini-val">${adAlerts}</div>
          <div class="bento-mini-sub">${adAlerts > 0 ? 'تحتاج مراجعة أو شحن' : 'الحملات مستقرة'}</div>
        </div>

        <div class="bento-card bento-mini clickable ${(storiesNeed + pubDue) > 0 ? 'is-warn' : 'is-ok'}" onclick="switchTab('content')">
          <div class="bento-top-row">
            <span class="bento-eyebrow">النشر والستوري</span>
            <span class="status-dot ${(storiesNeed + pubDue) > 0 ? 'warn' : 'ok'}"></span>
          </div>
          <div class="bento-mini-val">${contentNeed}</div>
          <div class="bento-mini-sub">${pubDue} نشر • ${storiesNeed} ستوري</div>
        </div>`;
    }

    function setReviewFilter(f) {
      REVIEW_FILTER = f;
      document.getElementById('revFilterPending').classList.toggle('active', f === 'pending');
      document.getElementById('revFilterAll').classList.toggle('active', f === 'all');
      renderDailyReviewCard();
    }

    function renderDailyReviewCard() {
      const accs = typeof getActiveAccounts === 'function' ? getActiveAccounts() : APP_DATA.accounts, total = accs.length;
      const done = accs.filter(a => a.reviewedToday).length;
      const pct = total > 0 ? Math.round((done / total) * 100) : 0;
      document.getElementById('reviewCountBadge').textContent = `${done} / ${total} (${pct}%)`;
      const bar = document.getElementById('reviewProgressBar');
      bar.style.width = pct + '%'; bar.style.background = pct === 100 ? 'var(--ok)' : 'var(--accent)';

      let list = REVIEW_FILTER === 'pending' ? accs.filter(a => !a.reviewedToday) : accs.slice();
      list.sort((a, b) => (Number(a.reviewedToday) - Number(b.reviewedToday)) || (Number(isBrandPinned(b)) - Number(isBrandPinned(a))));
      const grid = document.getElementById('dailyReviewGrid');
      if (!list.length) {
        grid.innerHTML = total === 0
          ? `<div style="grid-column:1/-1; color:var(--muted); font-size:12.5px; text-align:center; padding:8px;">أضف حساباتك للبدء.</div>`
          : `<div style="grid-column:1/-1; color:#86efac; font-size:13px; font-weight:700; text-align:center; padding:10px;">اكتمل الفحص اليومي لجميع الحسابات (${total} / ${total}).</div>`;
        return;
      }
      grid.innerHTML = list.map(a => {
        const dots = [];
        const scopeLbl = trackScopeLabel(a);
        if (isTrackAds(a) && alertCount(a) > 0) dots.push('🚨 إعلان');
        if (isTrackStories(a) && a.fbLiveStoriesCount === 0 && a.stories !== 'متوقف') dots.push('🔴 ستوري');
        if (isTrackPosts(a) && a.status === 'متأخر - انشر فوراً') dots.push('📝 نشر');
        const dotLine = dots.length ? dots.join(' • ') : (scopeLbl ? `${scopeLbl} • 🟢 هادي` : '🟢 هادي');
        return `<div class="review-row ${a.reviewedToday ? 'reviewed' : ''}">
          <div class="acc-title-wrap" style="cursor:pointer; flex:1;" onclick="openAccountModal('${a.id}', 'summary')">
            ${avatarHTML(a, 'sm')}
            <div style="min-width:0;">
              <div style="font-weight:700; font-size:12.5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(a.name)}</div>
              <div class="status-dots">${dotLine}</div>
            </div>
          </div>
          ${reviewBtnHTML(a, true)}
        </div>`;
      }).join('');
    }

    function getEffectiveBalanceInfo(a) {
      const rep = (a && a.fbAdsReport) ? a.fbAdsReport : {};
      const cur = rep.currency || 'EGP';
      if (hasFundsBalance(rep)) {
        const bal = Number(rep.fundsBalance) || 0;
        const daily = Number(rep.totalDailyBudget || a.fbDailyBudget || a.dailyAdSpend || 0);
        const daysLeft = daily > 0 ? (bal <= 0 ? 0 : Math.max(0.1, Math.round((bal / daily) * 10) / 10)) : null;
        return { isFunds: true, balance: bal, daily, daysLeft, currency: cur };
      }
      return {
        isFunds: false,
        balance: Number(a.currentAdBalance) || 0,
        daily: Number(a.dailyAdSpend) || 0,
        daysLeft: a.adDaysLeft,
        currency: 'EGP'
      };
    }

    let ALERTS_BANNER_EXPANDED = false;
    let ALERTS_CRITICAL_ONLY = true;
    const CRITICAL_ALERT_CODES = new Set(['account_issue', 'funds_low', 'spend_cap', 'zero_results', 'silent_stop', 'ad_issue']);
    const ALERT_CODE_PRIORITY = { account_issue: 1, spend_cap: 2, funds_low: 3, silent_stop: 4, zero_results: 5, ad_issue: 6, cpr_spike: 7, ad_fatigue: 8, ending_soon: 9, learning_limited: 10 };

    function setAlertsCriticalOnly(flag) {
      ALERTS_CRITICAL_ONLY = Boolean(flag);
      ALERTS_BANNER_EXPANDED = false;
      renderCriticalAlertsBanner();
    }

    function collectCriticalAlerts(onlyCritical) {
      const critFilter = onlyCritical !== undefined ? Boolean(onlyCritical) : ALERTS_CRITICAL_ONLY;
      const list = [];
      if (!IS_READONLY && APP_DATA.settings && APP_DATA.settings.fb_token_status === 'expired') {
        list.push({ rank: 0, level: 'critical', title: 'Meta Access Token منتهي الصلاحية', detail: 'المزامنة التلقائية متوقفة — جدّد التوكن من الإعدادات.', action: "switchTab('settings')", actionLabel: 'تجديد التوكن', extraCount: 0 });
      } else if (!IS_READONLY) {
        const tkInfo = getTokenExpiryInfo();
        if (tkInfo && tkInfo.warn) {
          list.push({ rank: 0.5, level: 'warning', title: `Meta Access Token — متبقي ${tkInfo.daysLeft <= 0 ? 'أقل من يوم' : (tkInfo.daysLeft + ' يوم')} على انتهاء الـ 60 يوم`, detail: `آخر تحديث للتوكن: ${tkInfo.savedAt} — جدّده قبل توقف المزامنة.`, action: "switchTab('settings')", actionLabel: 'تجديد التوكن', extraCount: 0 });
        }
      }

      (APP_DATA.accounts || []).forEach(a => {
        if (typeof isBrandPaused === 'function' && isBrandPaused(a)) return;
        if (!isTrackAds(a)) return;
        const allAls = getAlerts(a);
        const brandAls = [];
        allAls.forEach(al => {
          const isCritCode = CRITICAL_ALERT_CODES.has(al.code);
          if (critFilter && !isCritCode) return;
          brandAls.push({
            rank: (al.level === 'danger' ? 0 : 10) + (ALERT_CODE_PRIORITY[al.code] || 15),
            level: al.level === 'danger' ? 'critical' : 'warning',
            title: `${a.name} — ${al.title || al.text}`,
            detail: al.detail || al.text || '',
            action: `openCampaignsModal('${a.id}')`,
            actionLabel: 'فتح الحملات'
          });
        });
        if (!hasFundsBalance(a.fbAdsReport || {}) && a.dailyAdSpend > 0 && a.adDaysLeft !== null && a.adDaysLeft <= 0) {
          brandAls.push({
            rank: 3,
            level: 'critical',
            title: `${a.name} — رصيد الإعلانات نفد (0 EGP)`,
            detail: 'الحملات معرّضة للتوقف الفوري — يحتاج شحن.',
            action: IS_READONLY ? `openAccountModal('${a.id}','summary')` : `promptRecharge('${a.id}')`,
            actionLabel: IS_READONLY ? 'عرض' : 'Top-up'
          });
        }
        if (!brandAls.length) return;
        brandAls.sort((x, y) => x.rank - y.rank);
        const primary = brandAls[0];
        primary.extraCount = brandAls.length - 1;
        list.push(primary);
      });

      list.sort((x, y) => (x.rank || 99) - (y.rank || 99));
      return list;
    }

    function toggleAlertsBannerExpanded() {
      ALERTS_BANNER_EXPANDED = !ALERTS_BANNER_EXPANDED;
      renderCriticalAlertsBanner();
    }

    function renderCriticalAlertsBanner() {
      const box = document.getElementById('criticalAlertsBanner');
      if (!box) return;
      const items = collectCriticalAlerts(ALERTS_CRITICAL_ONLY);
      const allCount = collectCriticalAlerts(false).length;
      if (!allCount) {
        box.classList.add('hidden');
        box.innerHTML = '';
        return;
      }
      const critCount = items.filter(x => x.level === 'critical').length;
      const visibleItems = ALERTS_BANNER_EXPANDED ? items : items.slice(0, 4);
      const remaining = items.length - 4;
      box.classList.remove('hidden');
      box.innerHTML = `
        <div class="alert-center-head">
          <div class="alert-center-title">
            <span class="sev-tag ${critCount > 0 ? 'critical' : 'warning'}">${critCount > 0 ? 'CRITICAL' : 'CLEAN'}</span>
            <span>${ALERTS_CRITICAL_ONLY ? 'التنبيهات الحرجة' : 'كل التنبيهات'} (${items.length})</span>
          </div>
          <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
            <div class="seg-tabs" style="padding:2px;">
              <button type="button" class="seg-btn ${ALERTS_CRITICAL_ONLY ? 'active' : ''}" style="padding:4px 9px; font-size:11px;" onclick="setAlertsCriticalOnly(true)">حرج فقط</button>
              <button type="button" class="seg-btn ${!ALERTS_CRITICAL_ONLY ? 'active' : ''}" style="padding:4px 9px; font-size:11px;" onclick="setAlertsCriticalOnly(false)">الكل (${allCount})</button>
            </div>
            <button type="button" class="btn btn-secondary btn-xs" onclick="switchTab('ads')">كل الإعلانات</button>
          </div>
        </div>
        ${visibleItems.length ? visibleItems.map(it => `<div class="alert-center-row ${it.level === 'warning' ? 'is-warn' : ''}">
          <div style="min-width:0; flex:1;">
            <div style="font-size:13px; font-weight:800; color:var(--text);">
              ${esc(it.title)}${it.extraCount > 0 ? `<span class="alert-extra-pill">+${it.extraCount} أخرى</span>` : ''}
            </div>
            ${it.detail ? `<div style="font-size:11.5px; color:var(--muted); margin-top:2px;">${esc(it.detail)}</div>` : ''}
          </div>
          <button type="button" class="btn ${it.level === 'critical' ? 'btn-danger' : 'btn-warn'} btn-xs" onclick="${it.action}">${esc(it.actionLabel)}</button>
        </div>`).join('') : `<div style="font-size:12px; color:#5CE07B; padding:6px 4px;">✅ لا توجد تنبيهات حرجة حالياً — (${allCount} ملاحظات تحسين اختيارية في «الكل»).</div>`}
        ${remaining > 0 ? `<button type="button" class="btn btn-secondary btn-xs" style="width:100%; margin-top:4px;" onclick="toggleAlertsBannerExpanded()">${ALERTS_BANNER_EXPANDED ? '▲ إخفاء الإضافي' : `▼ عرض باقي الحسابات (+${remaining})`}</button>` : ''}
      `;
    }

    // ====== V13.0: Pacing, Retainer, Health Score, Radar Matrix, Leaderboard, Command Palette & PNG Snapshot ======
    let RADAR_FILTER = 'all';
    let ADS_LB_VISIBLE = true;

    function daysUntilRetainer(dayOfMonth) {
      const d = Number(dayOfMonth) || 0;
      if (d < 1 || d > 31) return null;
      const now = new Date();
      const todayD = now.getDate();
      if (d >= todayD) return d - todayD;
      const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
      return (daysInMonth - todayD) + d;
    }

    function computeBudgetPacing(a) {
      const rep = a.fbAdsReport || {};
      const budget = Number(rep.totalDailyBudget || a.fbDailyBudget || 0);
      const spend = Number((rep.periods && rep.periods.today && rep.periods.today.spend !== undefined) ? rep.periods.today.spend : (a.fbAdSpendToday || 0));
      if (budget <= 0) return null;
      const now = new Date();
      const elapsedRatio = Math.max(0.08, (now.getHours() + now.getMinutes() / 60) / 24);
      const expected = budget * elapsedRatio;
      const pctOfBudget = Math.round((spend / budget) * 100);
      const ratioToExpected = expected > 0 ? (spend / expected) : 1;
      let status = 'ok', label = `متوازن ${pctOfBudget}%`;
      if (now.getHours() >= 10 && ratioToExpected < 0.5) { status = 'slow'; label = `بطيء ${pctOfBudget}%`; }
      else if (ratioToExpected > 1.45 && pctOfBudget >= 65) { status = 'fast'; label = `سريع ${pctOfBudget}%`; }
      return { status, label, pctOfBudget, spend, budget };
    }

    function computeAccountHealth(a) {
      let score = 100;
      const tp = isTrackPosts(a), ts = isTrackStories(a), td = isTrackAds(a);
      const rep = a.fbAdsReport || {};
      const als = td ? getAlerts(a) : [];
      const hasCritAds = als.some(x => x.level === 'danger');
      const hasWarnAds = als.some(x => x.level === 'warn');

      let adsState = td ? (hasCritAds ? 'danger' : (hasWarnAds ? 'warn' : 'ok')) : 'off';
      if (adsState === 'danger') score -= 40;
      else if (adsState === 'warn') score -= 18;

      let balState = 'off';
      if (td) {
        if (hasFundsBalance(rep)) {
          balState = getFundsState(a, rep);
        } else {
          balState = (a.dailyAdSpend > 0 && a.adDaysLeft !== null) ? (a.adDaysLeft <= 0 ? 'danger' : (a.adDaysLeft <= 2 ? 'warn' : 'ok')) : 'ok';
        }
        if (balState === 'danger') score -= 30;
        else if (balState === 'warn') score -= 14;
      }

      let storyState = 'off';
      if (ts && a.stories !== 'متوقف') {
        if (a.fbLiveStoriesCount === 0 || isStoryUrgent(a)) { storyState = 'danger'; score -= 18; }
        else if (isStorySoon(a)) { storyState = 'warn'; score -= 8; }
        else storyState = 'ok';
      }

      let pubState = 'off';
      if (tp) {
        if (a.status === 'متأخر - انشر فوراً') { pubState = 'danger'; score -= 15; }
        else if (a.status === 'مطلوب النهاردة') { pubState = 'warn'; score -= 6; }
        else pubState = 'ok';
      }

      score = Math.max(0, Math.min(100, score));
      const level = (score < 60 || adsState === 'danger' || balState === 'danger') ? 'danger' : (score < 90 ? 'warn' : 'ok');
      return { score, level, adsState, balState, storyState, pubState };
    }

    function setRadarFilter(f) {
      RADAR_FILTER = f || 'all';
      document.querySelectorAll('#radarFilterTabs .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.rf === RADAR_FILTER));
      renderRadarMatrix();
    }

    function renderRadarMatrix() {
      const wrap = document.getElementById('radarMatrixList');
      if (!wrap) return;
      const activeRadarAccs = typeof getActiveAccounts === 'function' ? getActiveAccounts() : (APP_DATA.accounts || []);
      let rows = activeRadarAccs.map(a => ({ acc: a, h: computeAccountHealth(a), pacing: isTrackAds(a) ? computeBudgetPacing(a) : null }));
      rows.sort((x, y) => (Number(isBrandPinned(y.acc)) - Number(isBrandPinned(x.acc))) || (x.h.score - y.h.score) || x.acc.name.localeCompare(y.acc.name, 'ar'));

      if (RADAR_FILTER === 'attention') rows = rows.filter(r => r.h.level !== 'ok');
      else if (RADAR_FILTER === 'healthy') rows = rows.filter(r => r.h.level === 'ok');

      const badge = document.getElementById('radarCountBadge');
      if (badge) badge.textContent = String(rows.length);

      if (!rows.length) {
        wrap.innerHTML = `<div style="text-align:center; color:var(--muted); padding:20px; font-size:13px;">لا توجد حسابات مطابقة لهذا الفلتر.</div>`;
        return;
      }

      const dotBtn = (label, state, onclickCode) => {
        if (state === 'off') return `<span class="radar-dot-btn is-off"><span class="status-dot muted"></span>${label}</span>`;
        return `<button type="button" class="radar-dot-btn" onclick="${onclickCode}"><span class="status-dot ${state}"></span>${label}</button>`;
      };

      wrap.innerHTML = rows.map(({ acc: a, h, pacing }) => {
        const rep = a.fbAdsReport || {};
        const cur = rep.currency || 'EGP';
        const rowCls = h.level === 'danger' ? 'is-crit' : (h.level === 'warn' ? 'is-warn' : 'is-ok');
        const spendToday = Number((rep.periods && rep.periods.today && rep.periods.today.spend !== undefined) ? rep.periods.today.spend : (a.fbAdSpendToday || 0));
        const _isPin = typeof isBrandPinned === 'function' && isBrandPinned(a);
        const _hasNote = Boolean(a.fbAdsReport && a.fbAdsReport._meta && a.fbAdsReport._meta.scratchpad && String(a.fbAdsReport._meta.scratchpad).trim());
        return `<div class="radar-row ${rowCls}">
          <div class="radar-brand" onclick="openBrandCommandRoom('${a.id}')" title="فتح غرفة عمليات البراند">
            ${avatarHTML(a, true)}
            <div style="min-width:0;">
              <div class="radar-name">${esc(a.name)} ${_isPin ? '<span class="vip-pin-badge">📌 VIP</span>' : ''}${_hasNote ? ' <span title="يوجد ملاحظة سريعة" style="font-size:11px;">📝</span>' : ''}</div>
              <div style="margin-top:2px; display:flex; gap:5px; align-items:center; flex-wrap:wrap;">
                <span class="radar-score ${h.level}">${h.score}%</span>
                ${isTrackAds(a) ? `<span style="font-size:11px; color:var(--muted);">${spendToday.toLocaleString()} ${esc(cur)}</span>` : ''}
                ${pacing ? `<span class="pacing-pill ${pacing.status}">${esc(pacing.label)}</span>` : ''}
              </div>
            </div>
          </div>
          <div class="radar-dots">
            ${dotBtn('إعلانات', h.adsState, `openCampaignsModal('${a.id}')`)}
            ${dotBtn('رصيد', h.balState, IS_READONLY ? `openAccountModal('${a.id}','summary')` : `promptRecharge('${a.id}')`)}
            ${dotBtn('ستوري', h.storyState, IS_READONLY ? `openAccountModal('${a.id}','summary')` : `openStoryModal('${a.id}')`)}
            ${dotBtn('نشر', h.pubState, IS_READONLY ? `openAccountModal('${a.id}','summary')` : `markPublished('${a.id}')`)}
          </div>
          <div class="radar-actions">
            ${!IS_READONLY && h.pubState === 'danger' ? `<button type="button" class="btn btn-ok btn-xs" title="تسجيل النشر اليوم" onclick="markPublished('${a.id}')">✓ نُشر</button>` : ''}
            ${isNeedsTopupReminder(a) ? `<button type="button" class="btn btn-warn btn-xs" title="نسخ رسالة تذكير شحن للعميل" onclick="copyClientTopupReminder('${a.id}')">💬 شحن</button>` : ''}
            ${!IS_READONLY && h.storyState === 'danger' ? `<button type="button" class="btn btn-purple btn-xs" title="جدولة ستوري +7 أيام" onclick="quickScheduleStory('${a.id}', 7)">+7d ستوري</button>` : ''}
            ${reviewBtnHTML(a, true)}
            ${accMenuBtnHTML(a.id)}
          </div>
        </div>`;
      }).join('');
    }

    function toggleAdsLeaderboard() {
      ADS_LB_VISIBLE = !ADS_LB_VISIBLE;
      const body = document.getElementById('adsLeaderboardBody');
      const btn = document.getElementById('btnToggleLeaderboard');
      if (body) body.classList.toggle('hidden', !ADS_LB_VISIBLE);
      if (btn) btn.textContent = ADS_LB_VISIBLE ? 'إخفاء الجدول' : 'إظهار الجدول';
    }

    function renderAdsLeaderboard(list) {
      const wrap = document.getElementById('adsLeaderboardWrap');
      const body = document.getElementById('adsLeaderboardBody');
      if (!wrap || !body) return;
      const active = (list || []).filter(a => a.adAccountId || a.fbAdSpendToday > 0 || a.dailyAdSpend > 0);
      if (active.length < 2) { wrap.classList.add('hidden'); return; }
      wrap.classList.remove('hidden');

      const ranked = active.map(a => {
        const rep = a.fbAdsReport || {};
        const pData = (rep.periods && rep.periods[ADS_PERIOD]) ? rep.periods[ADS_PERIOD] : { spend: a.fbAdSpendToday || 0, reach: 0, ctr: 0 };
        const pacing = computeBudgetPacing(a);
        return {
          a, cur: rep.currency || 'EGP',
          spend: Number(pData.spend || 0),
          reach: Number(pData.reach || 0),
          ctr: Number(pData.ctr || 0),
          activeCamps: Number(a.fbActiveCampaigns || 0),
          alerts: alertCount(a),
          pacing
        };
      }).sort((x, y) => y.spend - x.spend);

      body.classList.toggle('hidden', !ADS_LB_VISIBLE);
      body.innerHTML = `<div class="lb-table-wrap"><table class="lb-table">
        <thead><tr>
          <th>الحساب</th>
          <th>الإنفاق</th>
          <th>الوصول</th>
          <th>CTR</th>
          <th>وتيرة الصرف</th>
          <th>الحملات</th>
          <th>الحالة</th>
        </tr></thead>
        <tbody>
          ${ranked.map(r => `<tr onclick="openCampaignsModal('${r.a.id}')">
            <td style="font-weight:800;">${esc(r.a.name)}</td>
            <td style="font-weight:800; color:var(--text);">${r.spend.toLocaleString()} <span style="color:var(--muted); font-size:10.5px;">${esc(r.cur)}</span></td>
            <td>${fmtNum(r.reach)}</td>
            <td>${r.ctr.toFixed(2)}%</td>
            <td>${r.pacing ? `<span class="pacing-pill ${r.pacing.status}">${esc(r.pacing.label)}</span>` : '—'}</td>
            <td>${r.activeCamps}</td>
            <td>${r.alerts > 0 ? `<span class="badge badge-danger">${r.alerts} تنبيه</span>` : '<span class="badge badge-ok">مستقر</span>'}</td>
          </tr>`).join('')}
        </tbody>
      </table></div>`;
    }

    // ====== Command Palette (Ctrl+K) ======
    function openCommandPalette() {
      closeAllPopovers();
      const modal = document.getElementById('commandPaletteModal');
      const inp = document.getElementById('cmdPaletteInput');
      if (!modal) return;
      modal.classList.remove('hidden');
      if (inp) { inp.value = ''; setTimeout(() => inp.focus(), 40); }
      const aiBox = document.getElementById('cmdAiAnswerBox'); if (aiBox) { aiBox.classList.add('hidden'); aiBox.innerHTML = ''; }
      renderCommandPalette();
    }
    function closeCommandPalette() {
      const modal = document.getElementById('commandPaletteModal');
      if (modal) modal.classList.add('hidden');
    }
    function renderCommandPalette() {
      const wrap = document.getElementById('cmdPaletteResults');
      if (!wrap) return;
      const q = String((document.getElementById('cmdPaletteInput') && document.getElementById('cmdPaletteInput').value) || '').trim().toLowerCase();
      const rows = [];

      const globalCmds = [
        { name: 'Meta Sync — مزامنة كل الحسابات', kw: 'sync meta مزامنة تحديث', act: "closeCommandPalette(); syncFB();", editOnly: true },
        { name: '🎯 غرفة عمليات البراند — ابدأ جولة الحسابات بالترتيب', kw: 'command room focus غرفة عمليات براند تركيز', act: "closeCommandPalette(); openBrandCommandRoom();", editOnly: false },
        { name: '⚡ وضع التجميع السريع — Batching Mode (ستوري/نشر/إعلانات)', kw: 'batching تجميع ستوري نشر اعلانات', act: "closeCommandPalette(); openBatchingModal('stories');", editOnly: true },
        { name: '📦 جرد الماتريال الأسبوعي — Weekly Material Audit', kw: 'material audit جرد ماتريال تصوير', act: "closeCommandPalette(); openMaterialAuditModal();", editOnly: true },
        { name: '🎙️ البودكاست الصباحي — AI Morning Radio (60 ثانية)', kw: 'radio podcast بودكاست صوت صباحي', act: "closeCommandPalette(); openMorningRadioModal();", editOnly: true },
        { name: '🧮 المحاكي الذكي وحاسبة الميديا بايينج — What-If Simulator', kw: 'simulator calculator محاكي حاسبة ضريبة شحن', act: "closeCommandPalette(); openAdsSimulatorModal();", editOnly: false },
        { name: '🗓️ رادار المواسم والمناسبات المصرية — Seasons Radar', kw: 'seasons مواسم مناسبات رمضان عيد', act: "closeCommandPalette(); openSeasonsRadarModal();", editOnly: false },
        { name: '🎙️ أمر صوتي ذكي — Voice-to-Action', kw: 'voice mic صوت امر صوتي مايك', act: "closeCommandPalette(); openVoiceActionModal();", editOnly: true },
        { name: '📊 مقارنة السوق الداخلي — Cross-Brand Benchmark AI', kw: 'benchmark مقارنة السوق اداء', act: "closeCommandPalette(); runCrossBrandBenchmark();", editOnly: true },
        { name: '📉 صائد التدهور البطيء — Slow-Decay Hunter AI', kw: 'decay تدهور بطيء فحص حملات', act: "closeCommandPalette(); openSlowDecayHunterModal();", editOnly: true },
        { name: '⏱️ تحليل ربحية الوقت والباقات — Time vs Retainer ROI', kw: 'roi retainer وقت ربحية باقة ساعات', act: "closeCommandPalette(); openTimeRetainerRoiModal();", editOnly: true },
        { name: '✨ مهام بالكلام الطبيعي — AI Magic Task Parser', kw: 'ai magic task مهام ذكاء اصطناعي طبيعي', act: "closeCommandPalette(); openAiMagicTaskModal();", editOnly: true },
        { name: '✨ تحديث الملخص التنفيذي الصباحي — AI Daily Brief', kw: 'ai brief ملخص تنفيذي صباحي ذكاء', act: "closeCommandPalette(); generateAiExecutiveBrief(true);", editOnly: true },
        { name: '▶ بداية شغل — Work Session (3 تايمرات)', kw: 'work session بداية شغل تايمر timer', act: "closeCommandPalette(); openWorkSessionModal();", editOnly: true },
        { name: '📅 Weekly Digest — ملخص آخر 7 أيام', kw: 'weekly digest اسبوع اسبوعي ملخص', act: "closeCommandPalette(); openWeeklyDigestModal();", editOnly: false },
        { name: '🌙 ملخص نهاية اليوم — End-of-Day Recap', kw: 'eod recap نهاية اليوم مسائي ملخص', act: "closeCommandPalette(); openEodRecapModal();", editOnly: false },
                { name: 'Daily Brief — التقرير اليومي', kw: 'daily brief تقرير ملخص', act: "closeCommandPalette(); openMorningSummaryModal();", editOnly: false },
        { name: 'WhatsApp Report — تقرير واتساب', kw: 'whatsapp واتساب تقرير', act: "closeCommandPalette(); openWaBuilderModal();", editOnly: false },
        { name: 'Scan Meta Assets — فحص وربط الأصول', kw: 'scan meta assets فحص ربط', act: "closeCommandPalette(); openMetaScannerModal();", editOnly: true },
        { name: 'Smart Picker — اختيار عشوائي', kw: 'smart picker عجلة عشوائي', act: "closeCommandPalette(); openWheelModal();", editOnly: true }
      ].filter(c => (!c.editOnly || !IS_READONLY) && (!q || c.name.toLowerCase().includes(q) || c.kw.includes(q)));

      const accMatches = (APP_DATA.accounts || []).filter(a =>
        !q || String(a.name || '').toLowerCase().includes(q) || String(a.igUsername || '').toLowerCase().includes(q)
      ).slice(0, 8);

      accMatches.forEach(a => {
        const numAct = getMetaNumericActId(a.adAccountId);
        rows.push(`<div class="cmd-item">
          <div style="display:flex; align-items:center; gap:8px; min-width:0;">
            ${avatarHTML(a, true)}
            <span class="cmd-item-title">${esc(a.name)}</span>
          </div>
          <div class="cmd-item-acts">
            <button type="button" class="btn btn-secondary btn-xs" onclick="closeCommandPalette(); openAccountModal('${a.id}','summary');">Profile</button>
            ${isTrackAds(a) ? `<button type="button" class="btn btn-blue btn-xs" onclick="closeCommandPalette(); openCampaignsModal('${a.id}');">Ads</button>` : ''}
            ${!IS_READONLY && isTrackAds(a) ? `<button type="button" class="btn btn-warn btn-xs" onclick="closeCommandPalette(); promptRecharge('${a.id}');">Top-up</button>` : ''}
            ${!IS_READONLY && isTrackPosts(a) ? `<button type="button" class="btn btn-ok btn-xs" onclick="closeCommandPalette(); markPublished('${a.id}');">✓ نُشر</button>` : ''}
            ${!IS_READONLY ? `<button type="button" class="btn btn-purple btn-xs" onclick="closeCommandPalette(); openTimerForAccount('${a.id}');">Timer</button>` : ''}
            ${numAct ? `<a class="btn btn-secondary btn-xs" style="text-decoration:none;" target="_blank" rel="noopener noreferrer" href="https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${encodeURIComponent(numAct)}" onclick="closeCommandPalette()">Ads Mgr</a>` : ''}
          </div>
        </div>`);
      });

      globalCmds.forEach(c => {
        rows.push(`<div class="cmd-item" style="cursor:pointer;" onclick="${c.act}">
          <span class="cmd-item-title">${esc(c.name)}</span>
          <span class="badge badge-blue">أمر سريع</span>
        </div>`);
      });

      if (q.length >= 3 && !IS_READONLY) {
        rows.unshift(`<div class="cmd-item" style="cursor:pointer; border-color:rgba(191,90,242,0.42); background:rgba(191,90,242,0.08);" onclick="askMyDataWithAi()">
          <span class="cmd-item-title">✨ اسأل الداشبورد بالـ AI: «${esc(q)}»</span>
          <span class="ai-spark-pill">Ask My Data</span>
        </div>`);
      }
      wrap.innerHTML = rows.length ? rows.join('') : `<div style="text-align:center; color:var(--muted); padding:18px; font-size:13px;">لا توجد نتائج مطابقة.</div>`;
    }

    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && String(e.key || '').toLowerCase() === 'k') {
        e.preventDefault();
        openCommandPalette();
      } else if (e.key === 'Escape') {
        closeCommandPalette();
      }
    });

    // ====== Client Report Snapshot PNG Exporter (Canvas) ======
    function exportClientSnapshotPNG() {
      const a = APP_DATA.accounts.find(x => x.id === ACTIVE_CAMP_ID);
      if (!a) return;
      const rep = a.fbAdsReport || {};
      const cur = rep.currency || 'EGP';
      const pNames = { today: 'تقرير اليوم', last7d: 'تقرير آخر 7 أيام', thisMonth: 'تقرير الشهر الحالي' };
      const pTitle = pNames[CAMP_MODAL_PERIOD] || 'تقرير الحملات';
      const pData = (rep.periods && rep.periods[CAMP_MODAL_PERIOD]) ? rep.periods[CAMP_MODAL_PERIOD] : { spend: a.fbAdSpendToday || 0, reach: 0, ctr: 0 };
      const camps = (Array.isArray(rep.campaigns) ? rep.campaigns : [])
        .filter(c => Number(((c[CAMP_MODAL_PERIOD] || {}).spend) || 0) > 0 || !c.isPaused)
        .slice(0, 4);

      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 1080;
      const ctx = canvas.getContext('2d');

      const grad = ctx.createLinearGradient(0, 0, 1080, 1080);
      grad.addColorStop(0, '#090B10');
      grad.addColorStop(1, '#14161D');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1080, 1080);

      ctx.fillStyle = 'rgba(10, 132, 255, 0.14)';
      ctx.beginPath(); ctx.arc(940, 120, 260, 0, Math.PI * 2); ctx.fill();

      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.fillStyle = '#0A84FF';
      ctx.font = '700 28px Cairo, sans-serif';
      ctx.fillText(`SOCIAL MANAGER • ${pTitle}`, 1010, 92);

      ctx.fillStyle = '#F5F5F7';
      ctx.font = '800 54px Cairo, sans-serif';
      ctx.fillText(String(a.name || '').slice(0, 32), 1010, 165);

      ctx.fillStyle = '#8E8E93';
      ctx.font = '600 24px Cairo, sans-serif';
      ctx.fillText(`التاريخ: ${APP_DATA.today}  •  العملة: ${cur}`, 1010, 212);

      const kpis = [
        { lbl: 'إجمالي الإنفاق', val: `${Number(pData.spend || 0).toLocaleString()} ${cur}`, col: '#FFFFFF' },
        { lbl: 'إجمالي الوصول', val: fmtNum(pData.reach || 0), col: '#64B5FF' },
        { lbl: 'معدل النقر (CTR)', val: `${Number(pData.ctr || 0).toFixed(2)}%`, col: '#5CE07B' }
      ];
      kpis.forEach((k, idx) => {
        const w = 300, x = 710 - idx * 320, y = 260, hBox = 150;
        ctx.fillStyle = '#1C1C1E';
        ctx.strokeStyle = 'rgba(255,255,255,0.1)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.roundRect(x, y, w, hBox, 22); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#8E8E93';
        ctx.font = '700 24px Cairo, sans-serif';
        ctx.fillText(k.lbl, x + w - 24, y + 52);
        ctx.fillStyle = k.col;
        ctx.font = '800 38px Cairo, sans-serif';
        ctx.fillText(k.val, x + w - 24, y + 114);
      });

      ctx.fillStyle = '#F5F5F7';
      ctx.font = '800 30px Cairo, sans-serif';
      ctx.fillText('أبرز الحملات الإعلانية', 1010, 480);

      camps.forEach((c, idx) => {
        const m = c[CAMP_MODAL_PERIOD] || c.today || { spend: 0, results: 0, resultLabel: 'نتيجة', cpr: 0 };
        const y = 510 + idx * 124;
        ctx.fillStyle = '#1C1C1E';
        ctx.strokeStyle = 'rgba(255,255,255,0.08)';
        ctx.beginPath(); ctx.roundRect(70, y, 940, 106, 18); ctx.fill(); ctx.stroke();

        ctx.fillStyle = '#F5F5F7';
        ctx.font = '800 26px Cairo, sans-serif';
        ctx.fillText(String(c.name || '').slice(0, 42), 982, y + 42);

        ctx.fillStyle = '#AEAEB2';
        ctx.font = '600 22px Cairo, sans-serif';
        const cprStr = m.results > 0 ? `${Number(m.cpr || 0).toLocaleString()} ${cur}` : '—';
        ctx.fillText(`الإنفاق: ${Number(m.spend || 0).toLocaleString()} ${cur}   •   النتائج: ${Number(m.results || 0).toLocaleString()} ${m.resultLabel || 'نتيجة'}   •   سعر النتيجة: ${cprStr}`, 982, y + 82);
      });

      ctx.fillStyle = '#636366';
      ctx.font = '600 20px Cairo, sans-serif';
      ctx.fillText('Generated by Social Manager V13.0', 1010, 1038);

      const link = document.createElement('a');
      link.download = `report-${String(a.name || 'client').replace(/[^a-zA-Z0-9؀-ۿ]+/g, '-')}-${APP_DATA.today}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
      showToast('تم تحميل صورة التقرير (PNG) جاهزة للإرسال للعميل.');
    }

    function renderPriorityList() {
      const items = [];
      APP_DATA.accounts.forEach(a => {
        if (typeof isBrandPaused === 'function' && isBrandPaused(a)) return;
        if (isTrackAds(a) && !hasFundsBalance(a.fbAdsReport || {}) && a.dailyAdSpend > 0 && a.adDaysLeft !== null && a.adDaysLeft > 0 && a.adDaysLeft <= 2) {
          items.push({ rank: 2.5, level: 'warn', acc: a, title: `${esc(a.name)} — الرصيد يكفي ${formatDaysAr(a.adDaysLeft)}`, sub: `المتبقي للعميل: ${a.currentAdBalance.toLocaleString()} EGP`, accId: a.id, kind: 'recharge' });
        }
        const _rm = (a.fbAdsReport && a.fbAdsReport._meta) ? a.fbAdsReport._meta : {};
        if (_rm.retainerDay) {
          const dRet = daysUntilRetainer(Number(_rm.retainerDay));
          if (dRet !== null && dRet <= 3) {
            items.push({ rank: 2.8, level: dRet === 0 ? 'danger' : 'warn', acc: a, title: `${esc(a.name)} — موعد تجديد الباقة ${dRet === 0 ? 'اليوم' : ('خلال ' + dRet + ' يوم')}`, sub: _rm.retainerAmount ? `قيمة الباقة: ${Number(_rm.retainerAmount).toLocaleString()} EGP` : `يوم ${_rm.retainerDay} من الشهر`, accId: a.id, kind: 'publish' });
          }
        }
        if (isTrackStories(a) && a.stories !== 'متوقف' && (a.fbLiveStoriesCount === 0 || isStoryUrgent(a))) {
          const msg = a.fbLiveStoriesCount === 0 ? 'لا توجد قصة مباشرة على فيسبوك الآن' : a.storyAutoStatus;
          items.push({ rank: 3, level: 'danger', acc: a, title: `📱 ${esc(a.name)} — ${esc(msg)}`, sub: a.storyScheduledUntil ? `جدولة يدوية حتى: ${a.storyScheduledUntil}` : 'غير مجدول', accId: a.id, kind: 'story' });
        }
        if (isTrackPosts(a) && a.status === 'متأخر - انشر فوراً') {
          items.push({ rank: 3.5, level: 'danger', acc: a, title: `📝 ${esc(a.name)} — متأخر في النشر`, sub: `آخر نشر: ${a.lastPublish || '—'}${a.scheduledPostsCount > 0 ? ' | 📅 مجدول ' + a.scheduledPostsCount : ''}`, accId: a.id, kind: 'publish' });
        } else if (isTrackPosts(a) && a.status === 'مطلوب النهاردة') {
          items.push({ rank: 4.5, level: 'warn', acc: a, title: `📝 ${esc(a.name)} — مطلوب بوست النهاردة`, sub: `الماتريال المتبقية: ${a.materialLeft}`, accId: a.id, kind: 'publish' });
        }
      });
      APP_DATA.tasks.filter(t => t.status !== 'تم' && t.priority === 'عاجل').forEach(t => {
        const acc = APP_DATA.accounts.find(x => x.name === t.accountName) || null;
        items.push({ rank: 2, level: 'danger', acc: acc, title: `⚡ [${esc(t.accountName)}] ${esc(t.type)}`, sub: esc(t.details), taskId: t.id, kind: 'task' });
      });
      items.sort((a, b) => a.rank - b.rank);
      document.getElementById('priorityCount').textContent = String(items.length);
      const el = document.getElementById('priorityList');
      if (!items.length) { el.innerHTML = `<div style="color:var(--muted); font-size:13px; text-align:center; padding:12px;">لا توجد أولويات عاجلة حالياً — جميع الحسابات مستقرة.</div>`; return; }

      el.innerHTML = items.map(it => {
        let btn = '';
        if (it.kind === 'camps') btn = `<button class="btn btn-blue btn-sm" onclick="openCampaignsModal('${it.accId}')">📊 تقرير الحملات</button>`;
        else if (!IS_READONLY) {
          if (it.kind === 'recharge') btn = `<button class="btn btn-warn btn-sm" onclick="promptRecharge('${it.accId}')">💳 شحن</button>`;
          else if (it.kind === 'story') btn = `<button class="btn btn-purple btn-sm" onclick="openStoryModal('${it.accId}')">📱 ستوري</button>`;
          else if (it.kind === 'publish') btn = `<button class="btn btn-secondary btn-sm" onclick="openAccountModal('${it.accId}','summary')">فتح الأكونت</button>`;
          else if (it.kind === 'task') btn = `<button class="btn btn-ok btn-sm" onclick="finishTask('${it.taskId}')">✔ تم</button>`;
        }
        return `<div class="action-item ${it.level === 'danger' ? 'border-danger' : 'border-warn'}">
          <div class="acc-title-wrap" style="cursor:pointer;" onclick="${it.accId ? `openAccountModal('${it.accId}','summary')` : ''}">
            ${it.acc ? avatarHTML(it.acc, 'sm') : ''}
            <div><div style="font-weight:700; font-size:13.5px;">${it.title}</div><div style="font-size:11.5px; color:var(--muted);">${it.sub}</div></div>
          </div>
          ${btn}
        </div>`;
      }).join('');
    }

    function renderHomeOpenTasks() {
      const open = APP_DATA.tasks.filter(t => t.status !== 'تم').slice(0, 8);
      document.getElementById('homeOpenTasks').innerHTML = open.length
        ? open.map(t => taskRowHTML(t)).join('')
        : `<div style="color:var(--muted); font-size:12.5px; text-align:center; padding:8px;">لا توجد مهام مفتوحة حالياً.</div>`;
    }

    // ====== TAB 2: CONTENT & STORIES HUB ======
    function setContentFilter(f, btn) { CONTENT_FILTER = f; document.querySelectorAll('#contentFilterChips .chip').forEach(c => c.classList.remove('active')); btn.classList.add('active'); renderContentHub(); }
    function renderContentHub() {
      const q = (document.getElementById('contentSearch').value || '').trim().toLowerCase();
      let list = (typeof getActiveAccounts === 'function' ? getActiveAccounts() : APP_DATA.accounts).filter(a => isTrackPosts(a) || isTrackStories(a));
      if (CONTENT_FILTER === 'unreviewed') list = list.filter(a => !a.reviewedToday);
      else if (CONTENT_FILTER === 'overdue') list = list.filter(a => isTrackPosts(a) && (a.status === 'متأخر - انشر فوراً' || a.status === 'مطلوب النهاردة'));
      else if (CONTENT_FILTER === 'no-live') list = list.filter(a => isTrackStories(a) && a.fbLiveStoriesCount === 0 && a.stories !== 'متوقف');
      else if (CONTENT_FILTER === 'story-urgent') list = list.filter(a => isTrackStories(a) && (isStoryUrgent(a) || isStorySoon(a)));
      else if (CONTENT_FILTER === 'scheduled') list = list.filter(a => isTrackPosts(a) && a.scheduledPostsCount > 0);
      else if (CONTENT_FILTER === 'ok') list = list.filter(a => (!isTrackPosts(a) || a.status === 'تمام') && (!isTrackStories(a) || (a.fbLiveStoriesCount !== 0 && !isStoryUrgent(a))));
      if (q) list = list.filter(a => a.name.toLowerCase().includes(q));

      list.sort((a, b) => {
        const ra = (isTrackPosts(a) && a.status === 'متأخر - انشر فوراً' ? 0 : 2) + (isTrackStories(a) && a.fbLiveStoriesCount === 0 && a.stories !== 'متوقف' ? 0 : 2);
        const rb = (isTrackPosts(b) && b.status === 'متأخر - انشر فوراً' ? 0 : 2) + (isTrackStories(b) && b.fbLiveStoriesCount === 0 && b.stories !== 'متوقف' ? 0 : 2);
        return ra - rb;
      });

      const grid = document.getElementById('contentHubGrid');
      if (!list.length) { grid.innerHTML = `<div class="card" style="grid-column:1/-1; text-align:center; color:var(--muted);">لا توجد حسابات مطابقة للبحث أو الفلتر.</div>`; return; }

      grid.innerHTML = list.map(a => {
        const tp = isTrackPosts(a), ts = isTrackStories(a);
        const pubDanger = tp && a.status === 'متأخر - انشر فوراً';
        const storyDanger = ts && a.stories !== 'متوقف' && (a.fbLiveStoriesCount === 0 || isStoryUrgent(a));
        const warnState = (tp && a.status === 'مطلوب النهاردة') || (ts && isStorySoon(a));
        const stateCls = (pubDanger || storyDanger) ? 'state-danger' : (warnState ? 'state-warn' : 'state-ok');
        const pubBadge = pubDanger ? 'badge-danger' : (a.status === 'مطلوب النهاردة' ? 'badge-warn' : 'badge-ok');
        const hasEng = tp && (a.lastPostLikes > 0 || a.lastPostComments > 0 || a.lastPostShares > 0);

        const postsHtml = tp ? `<div class="sub-strip sec-posts">
            <div class="sec-head">
              <span>📝 البوستات والمحتوى</span>
              <span class="badge ${pubBadge}">${esc(a.status || 'غير محدد')}</span>
            </div>
            <div class="acc-kv-grid cols-3">
              <div class="acc-kv"><span class="acc-kv-lbl">آخر نشر</span><span class="acc-kv-val">${a.lastPublish || '—'}</span></div>
              <div class="acc-kv"><span class="acc-kv-lbl">النشر القادم</span><span class="acc-kv-val">${a.nextPublish || '—'}</span></div>
              <div class="acc-kv"><span class="acc-kv-lbl">المعدل</span><span class="acc-kv-val">${a.rateDays > 0 ? 'كل ' + a.rateDays + ' يوم' : '—'}</span></div>
              <div class="acc-kv"><span class="acc-kv-lbl">الماتريال</span><span class="acc-kv-val" style="color:${a.materialLeft <= 3 ? '#f87171' : 'var(--text)'};">${a.materialLeft}</span></div>
              <div class="acc-kv"><span class="acc-kv-lbl">التصوير</span><span class="acc-kv-val">${esc(a.shooting || '—')}</span></div>
              <div class="acc-kv"><span class="acc-kv-lbl">مجدول</span><span class="acc-kv-val" style="color:${a.scheduledPostsCount > 0 ? '#7dd3fc' : 'var(--muted)'};">${a.scheduledPostsCount > 0 ? a.scheduledPostsCount + (a.scheduledUntil ? ' (' + a.scheduledUntil + ')' : '') : '0'}</span></div>
            </div>
            ${hasEng ? `<div style="font-size:12px; color:var(--muted); border-top:1px solid rgba(148,163,184,0.16); padding-top:6px;">🔥 تفاعل آخر بوست: 👍 ${fmtNum(a.lastPostLikes)} • 💬 ${fmtNum(a.lastPostComments)} • 🔁 ${fmtNum(a.lastPostShares)}</div>` : ''}
          </div>` : '';

        const storiesHtml = ts ? `<div class="sub-strip sec-stories">
            <div class="sec-head">
              <span>📱 الاستوريهات (FB + IG)</span>
              ${storyBadgeHTML(a)}
            </div>
            <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
              ${liveStoriesBadgesHTML(a) || `<span style="font-size:12px; color:var(--muted);">لم يُفحص اللايف بعد</span>`}
              ${a.fbStoryCheckedAt ? `<span style="font-size:11px; color:var(--muted);">• فحص ${esc(a.fbStoryCheckedAt)}</span>` : ''}
            </div>
            <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; font-size:12.5px; color:var(--muted);">
              <span>جدولة يدوية حتى: <strong style="color:var(--text);">${a.storyScheduledUntil || 'غير محدد'}</strong></span>
              ${IS_READONLY ? '' : `<button class="btn btn-purple btn-xs" onclick="openStoryModal('${a.id}')">📱 تحديث الاستوري</button>`}
            </div>
          </div>` : '';

        const dotCls = (pubDanger || storyDanger) ? 'danger' : (warnState ? 'warn' : 'ok');

        return `<div class="item-card ${stateCls}">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <div class="acc-title-wrap" style="cursor:pointer; flex:1;" onclick="openAccountModal('${a.id}','summary')">
              ${avatarHTML(a)}
              <div style="min-width:0;">
                <div style="display:flex; align-items:center; gap:6px;">
                  <span class="status-dot ${dotCls}"></span>
                  <strong style="font-size:15px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(a.name)}</strong>
                </div>
                ${(!tp || !ts) ? `<div style="margin-top:3px;">${trackBadgeHTML(a)}</div>` : ''}
              </div>
            </div>
            <div style="display:flex; gap:6px; align-items:center;">${reviewBtnHTML(a, true)} ${accMenuBtnHTML(a.id)}</div>
          </div>
          ${postsHtml}
          ${storiesHtml}
          ${!IS_READONLY ? `<div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:8px; padding-top:8px; border-top:1px solid rgba(255,255,255,0.06);">
            ${tp ? `<button type="button" class="btn btn-ai btn-xs" style="flex:1;" onclick="openAiContentCalendar('${a.id}')">✨ خطة محتوى AI</button>` : ''}
            ${ts ? `<button type="button" class="btn btn-ai btn-xs" style="flex:1;" onclick="runAiStorySequence('${a.id}')">✨ سيكونس ستوري AI</button>` : ''}
          </div>` : ''}
        </div>`;
      }).join('');
    }

    async function quickUpdateStory(accId, mode, daysOrDate) {
      const acc = APP_DATA.accounts.find(a => a.id === accId); if (!acc) return;
      let target = APP_DATA.today;
      if (mode === 'addDays') {
        const base = (acc.storyScheduledUntil && acc.storyScheduledUntil >= APP_DATA.today) ? acc.storyScheduledUntil : APP_DATA.today;
        target = addDaysClient(base, daysOrDate);
      } else if (mode === 'exact') target = daysOrDate;
      setLoading(true);
      try {
        const { error } = await sb.from('accounts').update({ stories_status: 'تم النشر اليوم', story_scheduled_until: target }).eq('id', accId);
        if (error) throw error;
        const logCheck = document.getElementById('storiesAutoLogTask');
        if (!logCheck || logCheck.checked) {
          await sb.from('tasks').insert({
            task_date: APP_DATA.today, account_name: acc.name, type: 'ستوريهات',
            details: target === APP_DATA.today ? `تم نشر ستوريهات اليوم (${APP_DATA.today})` : `تمت جدولة الاستوريهات حتى تاريخ ${target}`,
            priority: 'عادي', status: 'تم'
          });
        }
        await loadAllData(); showToast(`📱 تم تحديث الاستوري حتى ${target}`);
      } catch (err) { setLoading(false); showToast(err.message); }
    }
    function promptExactStoryDate(accId) {
      const acc = APP_DATA.accounts.find(a => a.id === accId); if (!acc) return;
      const val = prompt(`تاريخ نهاية جدولة الاستوري لـ "${acc.name}" (YYYY-MM-DD):`, acc.storyScheduledUntil || addDaysClient(APP_DATA.today, 10));
      if (!val || !/^\d{4}-\d{2}-\d{2}$/.test(val.trim())) { if (val !== null) showToast('صيغة التاريخ: YYYY-MM-DD'); return; }
      quickUpdateStory(accId, 'exact', val.trim());
    }

    // ====== TAB 3: CLEAN ADS DASHBOARD + CAMPAIGNS REPORT MODAL ======
    function setAdsPeriod(p, btn) { ADS_PERIOD = p; document.querySelectorAll('#adsPeriodTabs .seg-btn').forEach(b => b.classList.remove('active-blue')); if (btn) btn.classList.add('active-blue'); renderAdsDashboard(); }
    function setAdsFilter(f, btn) { ADS_FILTER = f; document.querySelectorAll('#adsFilterChips .chip').forEach(c => c.classList.remove('active')); btn.classList.add('active'); renderAdsDashboard(); }

    // ====== V8.6: Meta Funds Display Helpers ======
    function hasFundsBalance(rep) {
      return Boolean(rep && rep.fundsBalance !== null && rep.fundsBalance !== undefined && isFinite(Number(rep.fundsBalance)));
    }

    function getFundsState(a, rep) {
      if (!hasFundsBalance(rep)) return 'muted';
      const val = Number(rep.fundsBalance);
      if (val <= 0) return 'danger';
      const dailyRef = Number(rep.totalDailyBudget || 0) > 0 ? Number(rep.totalDailyBudget) : Number(a && a.dailyAdSpend ? a.dailyAdSpend : 0);
      if (dailyRef > 0 && val <= dailyRef * 2) return 'warn';
      return 'ok';
    }

    function metaHeaderBalText(rep, cur) {
      if (rep.spendCap > 0 && rep.spendCapLeft !== null && rep.spendCapLeft !== undefined) {
        return `حد الصرف المتبقي: ${Number(rep.spendCapLeft).toLocaleString()} ${cur}`;
      }
      if (rep.metaBalance > 0) {
        const lbl = rep.isPrepayAccount === false ? 'مستحق ميتا (آجل)' : 'رصيد/مستحق ميتا';
        return `${lbl}: ${Number(rep.metaBalance).toLocaleString()} ${cur}`;
      }
      return '';
    }

    function fundsStripHTML(a, rep, cur) {
      if (hasFundsBalance(rep)) {
        const val = Number(rep.fundsBalance);
        const state = getFundsState(a, rep);
        const cls = state === 'danger' ? 'is-danger' : (state === 'warn' ? 'is-warn' : '');
        const dailyRef = Number(rep.totalDailyBudget || 0) > 0 ? Number(rep.totalDailyBudget) : Number(a && a.dailyAdSpend ? a.dailyAdSpend : 0);
        const estDays = (dailyRef > 0 && val > 0) ? Math.round((val / dailyRef) * 10) / 10 : null;
        const subHint = val <= 0
          ? 'خلص الرصيد — محتاج شحن'
          : (estDays !== null ? `يكفي ~${estDays} يوم` : (rep.fundingDisplayString ? rep.fundingDisplayString : ''));
        const tip = rep.fundingDisplayString ? ` title="${esc(rep.fundingDisplayString)}"` : '';
        return `<div class="funds-strip ${cls}"${tip}>
          <div style="display:flex; flex-direction:column; gap:1px; min-width:0;">
            <strong style="font-size:11.5px;">💰 رصيد Funds (ميتا)</strong>
            ${subHint ? `<span class="funds-sub">${esc(subHint)}</span>` : ''}
          </div>
          <span class="funds-val">${val.toLocaleString()} ${esc(cur)}</span>
        </div>`;
      }
      if (rep && rep.isPrepayAccount === true) {
        const extra = rep.fundingDisplayString ? ` (${esc(rep.fundingDisplayString)})` : '';
        return `<div class="funds-strip is-muted">
          <span>💰 رصيد Funds (ميتا): غير ظاهر في استجابة الـ API${extra}</span>
        </div>`;
      }
      return '';
    }

    function fundsBadgeHTML(a, rep, cur) {
      if (!hasFundsBalance(rep)) return '';
      const val = Number(rep.fundsBalance);
      const state = getFundsState(a, rep);
      const bCls = state === 'danger' ? 'badge-danger' : (state === 'warn' ? 'badge-warn' : 'badge-ok');
      const tip = rep.fundingDisplayString ? ` title="${esc(rep.fundingDisplayString)}"` : '';
      return `<span class="badge ${bCls}"${tip}>💰 Funds: ${val.toLocaleString()} ${esc(cur)}</span>`;
    }

    function renderAdsDashboard() {
      const q = (document.getElementById('adsSearch').value || '').trim().toLowerCase();
      let list = (typeof getActiveAccounts === 'function' ? getActiveAccounts() : APP_DATA.accounts).filter(a => isTrackAds(a));
      if (ADS_FILTER === 'active') list = list.filter(a => a.dailyAdSpend > 0 || a.adAccountId || a.fbActiveCampaigns > 0 || alertCount(a) > 0);
      else if (ADS_FILTER === 'issues') list = list.filter(a => alertCount(a) > 0);
      else if (ADS_FILTER === 'low-bal') list = list.filter(a => {
        const eb = getEffectiveBalanceInfo(a);
        if (eb.isFunds) return eb.balance <= getFundsEmptyThreshold(eb.currency) || (eb.daysLeft !== null && eb.daysLeft <= 2);
        return a.dailyAdSpend > 0 && a.adDaysLeft !== null && a.adDaysLeft <= 2;
      });
      else if (ADS_FILTER === 'unreviewed') list = list.filter(a => !a.reviewedToday && (a.dailyAdSpend > 0 || a.adAccountId));
      else if (ADS_FILTER === 'none') list = list.filter(a => (!a.dailyAdSpend || a.dailyAdSpend <= 0) && !a.adAccountId);
      if (q) list = list.filter(a => a.name.toLowerCase().includes(q));
      list.sort((a, b) => (Number(isBrandPinned(b)) - Number(isBrandPinned(a))) || (alertCount(b) - alertCount(a)) || (safeDays(getEffectiveBalanceInfo(a).daysLeft) - safeDays(getEffectiveBalanceInfo(b).daysLeft)));

      const grid = document.getElementById('adsDashboardGrid');
      if (!list.length) { grid.innerHTML = `<div class="card" style="grid-column:1/-1; text-align:center; color:var(--muted);">لا توجد حسابات في هذا القسم.</div>`; return; }

      const pNames = { today: 'النهاردة', last7d: 'آخر 7 أيام', thisMonth: 'الشهر الحالي' };
      const pName = pNames[ADS_PERIOD] || 'النهاردة';

      renderAdsLeaderboard(list);
      grid.innerHTML = list.map(a => {
        const rep = a.fbAdsReport || {};
        const cur = rep.currency || 'EGP';
        const als = getAlerts(a);
        const ac = alertCount(a);
        const allCamps = Array.isArray(rep.campaigns) ? rep.campaigns : [];
        const camps = ADS_PERIOD === 'today' ? allCamps.filter(c => !c.isPaused || Number((c.today || {}).spend || 0) > 0) : allCamps;
        const pData = (rep.periods && rep.periods[ADS_PERIOD]) ? rep.periods[ADS_PERIOD] : null;
        const hasMeta = Boolean(a.adAccountId || rep.currency || camps.length > 0 || a.fbAdSpendToday > 0 || hasFundsBalance(rep) || rep.isPrepayAccount === true);

        const ebTop = getEffectiveBalanceInfo(a);
        const balDanger = ebTop.isFunds
          ? (ebTop.balance <= getFundsEmptyThreshold(ebTop.currency))
          : (a.dailyAdSpend > 0 && a.adDaysLeft !== null && a.adDaysLeft <= 0);
        const balWarn = !balDanger && (ebTop.isFunds
          ? (ebTop.daysLeft !== null && ebTop.daysLeft <= 2)
          : (a.dailyAdSpend > 0 && a.adDaysLeft !== null && a.adDaysLeft <= 2));
        const stateCls = (als.some(x => x.level === 'danger') || balDanger)
          ? 'state-danger'
          : (ac > 0 || balWarn ? 'state-warn' : 'state-ok');

        const balBadge = ebTop.isFunds
          ? (ebTop.balance <= getFundsEmptyThreshold(ebTop.currency)
              ? `<span class="badge badge-danger">نفد الرصيد (${ebTop.balance.toLocaleString()} ${esc(ebTop.currency)})</span>`
              : (ebTop.daysLeft !== null
                  ? `<span class="badge ${ebTop.daysLeft <= 2 ? 'badge-warn' : 'badge-ok'}">${formatDaysAr(ebTop.daysLeft)}</span>`
                  : `<span class="badge badge-ok">متاح ${ebTop.balance.toLocaleString()} ${esc(ebTop.currency)}</span>`))
          : (a.dailyAdSpend > 0
              ? `<span class="badge ${a.adDaysLeft <= 0 ? 'badge-danger' : (a.adDaysLeft <= 2 ? 'badge-warn' : 'badge-ok')}">${formatDaysAr(a.adDaysLeft)}</span>`
              : `<span class="badge badge-muted">بدون صرف تقديري</span>`);

        const metaBalTxt = metaHeaderBalText(rep, cur);

        const topCampsHtml = camps.length ? `<div class="mini-camps-wrap">
          <div style="font-size:11.5px; color:var(--muted); font-weight:700;">📌 أبرز الحملات (${pName}):</div>
          ${camps.slice(0, 2).map(c => {
            const m = c[ADS_PERIOD] || c.today || { spend: 0, results: 0, resultLabel: 'نتيجة', cpr: 0, perThousand: false };
            const dot = (c.silentStop || c.statusCode === 'WITH_ISSUES' || c.statusCode === 'DISAPPROVED') ? '🔴' : ((c.zeroResultsBurn || c.endingSoon || c.statusCode === 'LEARNING_LIMITED') ? '🟡' : '🟢');
            const cprTxt = m.results > 0 ? `${Number(m.cpr || 0).toLocaleString()} ${esc(cur)}${m.perThousand ? '/ألف' : ''}` : '—';
            return `<div class="mini-camp-row" style="cursor:pointer;" onclick="openCampaignsModal('${a.id}')">
              <span class="mini-camp-name">${dot} ${esc(c.name)}</span>
              <span class="mini-camp-stats">
                <strong style="color:var(--accent);">${Number(m.results || 0).toLocaleString()} ${esc(m.resultLabel || 'نتيجة')}</strong>
                <span>•</span>
                <strong style="color:#fcd34d;">${cprTxt}</strong>
              </span>
            </div>`;
          }).join('')}
          ${camps.length > 2 ? `<div style="font-size:11px; color:#93c5fd; cursor:pointer; font-weight:700;" onclick="openCampaignsModal('${a.id}')">+ ${camps.length - 2} حملات أخرى — افتح التقرير الكامل ⬅</div>` : ''}
        </div>` : '';

        const dotCls = stateCls === 'state-danger' ? 'danger' : (stateCls === 'state-warn' ? 'warn' : 'ok');

        return `<div class="item-card ${stateCls}">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <div class="acc-title-wrap" style="cursor:pointer; flex:1;" onclick="openAccountModal('${a.id}','summary')">
              ${avatarHTML(a)}
              <div style="min-width:0;">
                <div style="display:flex; align-items:center; gap:6px;">
                  <span class="status-dot ${dotCls}"></span>
                  <strong style="font-size:15px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(a.name)}</strong>
                </div>
                <div style="margin-top:3px; display:flex; gap:5px; flex-wrap:wrap;">${balBadge} ${allCamps.some(c => c.adFatigue) ? '<span class="badge badge-warn">Ad Fatigue</span>' : ''} ${(() => { const pc = computeBudgetPacing(a); return pc ? `<span class="pacing-pill ${pc.status}">${esc(pc.label)}</span>` : ''; })()}</div>
              </div>
            </div>
            <div style="display:flex; gap:6px; align-items:center;">${reviewBtnHTML(a, true)} ${accMenuBtnHTML(a.id)}</div>
          </div>

          ${ac > 0 ? `<div class="alert-pill" onclick="openCampaignsModal('${a.id}')"><span>${ac} تنبيه — ${esc((als[0] && als[0].title) || a.fbAdIssuesText)}</span><span>التفاصيل</span></div>` : ''}

          ${(() => {
            const eb = getEffectiveBalanceInfo(a);
            const endTxt = (eb.daily > 0 && eb.daysLeft !== null) ? expectedEndDate(APP_DATA.today, eb.daysLeft) : '—';
            return `<div class="stat-box-3">
              <div><div class="stat-lbl">${eb.isFunds ? 'الميزانية/يوم' : 'الصرف اليومي'}</div><div class="stat-val">${Number(eb.daily).toLocaleString()}</div></div>
              <div><div class="stat-lbl">${eb.isFunds ? 'Meta Funds' : 'رصيد العميل'}</div><div class="stat-val" style="color:${eb.isFunds ? 'var(--ok)' : 'var(--accent)'};">${Number(eb.balance).toLocaleString()}</div></div>
              <div><div class="stat-lbl">تاريخ النفاد</div><div class="stat-val" style="font-size:12px;">${endTxt}</div></div>
            </div>`;
          })()}

          ${hasMeta ? `<div class="meta-box">
            <div style="display:flex; justify-content:space-between; align-items:center; font-size:12px; flex-wrap:wrap; gap:6px;">
              <strong style="color:var(--muted);">Meta Ads • ${pName}${rep.accountStatusAr ? ' • ' + esc(rep.accountStatusAr) : ''}</strong>
              ${metaBalTxt ? `<span style="color:var(--muted); font-size:11px;">${esc(metaBalTxt)}</span>` : ''}
            </div>
            ${fundsStripHTML(a, rep, cur)}
            <div class="stat-box-4">
              <div><div class="stat-lbl">الإنفاق</div><div class="stat-val">${Number(pData ? pData.spend : a.fbAdSpendToday).toLocaleString()} <span style="font-size:10px; color:var(--muted);">${esc(cur)}</span></div></div>
              <div><div class="stat-lbl">الوصول</div><div class="stat-val">${fmtNum(pData ? pData.reach : 0)}</div></div>
              <div><div class="stat-lbl">حملات نشطة</div><div class="stat-val" style="color:var(--accent);">${a.fbActiveCampaigns}</div></div>
              <div><div class="stat-lbl">الميزانية/يوم</div><div class="stat-val">${Number(rep.totalDailyBudget || a.fbDailyBudget || 0).toLocaleString()} <span style="font-size:10px; color:var(--muted);">${esc(cur)}</span></div></div>
            </div>
            ${topCampsHtml}
          </div>` : ''}

          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            ${hasMeta ? `<button class="btn btn-blue btn-sm" style="flex:1;" onclick="openCampaignsModal('${a.id}')">تحليل الحملات والإعلانات (${camps.length})</button>` : ''}
            ${isNeedsTopupReminder(a) ? `<button type="button" class="btn btn-warn btn-sm" onclick="copyClientTopupReminder('${a.id}')">💬 تذكير شحن</button>` : ''}
          </div>
        </div>`;
      }).join('');
    }

    let CAMP_SHOW_PAUSED = false;

    function openCampaignsModal(accId) {
      ACTIVE_CAMP_ID = accId;
      CAMP_MODAL_PERIOD = ADS_PERIOD;
      CAMP_SHOW_PAUSED = (CAMP_MODAL_PERIOD === 'thisMonth' || CAMP_MODAL_PERIOD === 'last7d');
      startAutoDwellTracker(accId);
      renderCampaignsModal();
      document.getElementById('campaignsModal').classList.remove('hidden');
    }
    function closeCampaignsModal() {
      stopAutoDwellTracker();
      document.getElementById('campaignsModal').classList.add('hidden');
    }
    function setCampModalPeriod(p) {
      CAMP_MODAL_PERIOD = p;
      CAMP_SHOW_PAUSED = (p === 'thisMonth' || p === 'last7d');
      renderCampaignsModal();
    }
    function setCampShowPaused(show) {
      CAMP_SHOW_PAUSED = Boolean(show);
      renderCampaignsModal();
    }
    function campStatusBadgeHTML(c) {
      if (c.isPaused || c.statusCode === 'PAUSED') return `<span class="badge badge-muted">⏸️ متوقفة</span>`;
      if (c.statusCode === 'WITH_ISSUES' || c.statusCode === 'DISAPPROVED') return `<span class="badge badge-danger">🚨 ${esc(c.statusAr)}</span>`;
      if (c.statusCode === 'LEARNING_LIMITED') return `<span class="badge badge-warn">📉 ${esc(c.statusAr)}</span>`;
      if (c.statusCode === 'LEARNING') return `<span class="badge badge-blue">🧠 ${esc(c.statusAr)}</span>`;
      if (c.statusCode === 'IN_PROCESS' || c.statusCode === 'PENDING_REVIEW') return `<span class="badge badge-warn">⏳ ${esc(c.statusAr)}</span>`;
      return `<span class="badge badge-ok">🟢 ${esc(c.statusAr || 'شغالة')}</span>`;
    }
    function calcDeltaBadgeHTML(curVal, prevVal, invertGood) {
      const c = Number(curVal) || 0, p = Number(prevVal) || 0;
      if (p <= 0 && c <= 0) return '<span class="delta-pill flat">—</span>';
      if (p <= 0 && c > 0) return '<span class="delta-pill up">جديد</span>';
      const pct = Math.round(((c - p) / p) * 100);
      if (pct === 0) return '<span class="delta-pill flat">0%</span>';
      const isUp = pct > 0;
      const cls = invertGood ? (isUp ? 'down' : 'up') : (isUp ? 'up' : 'down');
      return `<span class="delta-pill ${cls}">${isUp ? '▲ +' : '▼ '}${pct}%</span>`;
    }
    function freqColor(freq) {
      const f = Number(freq) || 0;
      if (f >= 3.5) return '#f87171';
      if (f >= 2.5) return '#fbbf24';
      return '#86efac';
    }
    function renderTrendAndChartHTML(rep, cur, period, pData) {
      const comp = rep.comparison || null;
      const series = Array.isArray(rep.dailySeries) ? rep.dailySeries : [];
      if (!comp && !series.length) return '';

      let deltaHtml = '';
      if (comp && period === 'today' && comp.yesterday) {
        const y = comp.yesterday;
        deltaHtml = `<div class="trend-head"><span>📈 مقارنة اليوم بامبارح (${esc(y.date || 'أمس')})</span><span style="font-size:11px; color:var(--muted);">صرف امبارح: ${Number(y.spend || 0).toLocaleString()} ${esc(cur)}</span></div>
        <div class="delta-grid">
          <div class="delta-box"><div class="delta-lbl">الصرف</div><div class="delta-val">${Number(pData.spend || 0).toLocaleString()}</div>${calcDeltaBadgeHTML(pData.spend, y.spend, false)}</div>
          <div class="delta-box"><div class="delta-lbl">الوصول</div><div class="delta-val">${fmtNum(pData.reach || 0)}</div>${calcDeltaBadgeHTML(pData.reach, y.reach, false)}</div>
          <div class="delta-box"><div class="delta-lbl">CTR</div><div class="delta-val">${Number(pData.ctr || 0).toFixed(2)}%</div>${calcDeltaBadgeHTML(pData.ctr, y.ctr, false)}</div>
          <div class="delta-box"><div class="delta-lbl">التكرار (Freq)</div><div class="delta-val" style="color:${freqColor(pData.frequency)};">${Number(pData.frequency || 0).toFixed(2)}</div><span class="delta-pill flat">امبارح: ${Number(y.frequency || 0).toFixed(2)}</span></div>
        </div>`;
      } else if (comp && period === 'last7d' && comp.prev7d) {
        const pr = comp.prev7d;
        deltaHtml = `<div class="trend-head"><span>📈 مقارنة آخر 7 أيام بالـ 7 أيام اللي قبلهم</span><span style="font-size:11px; color:var(--muted);">السابق: ${Number(pr.spend || 0).toLocaleString()} ${esc(cur)}</span></div>
        <div class="delta-grid">
          <div class="delta-box"><div class="delta-lbl">الصرف (7 أيام)</div><div class="delta-val">${Number(pData.spend || 0).toLocaleString()}</div>${calcDeltaBadgeHTML(pData.spend, pr.spend, false)}</div>
          <div class="delta-box"><div class="delta-lbl">الوصول</div><div class="delta-val">${fmtNum(pData.reach || 0)}</div>${calcDeltaBadgeHTML(pData.reach, pr.reach, false)}</div>
          <div class="delta-box"><div class="delta-lbl">CTR</div><div class="delta-val">${Number(pData.ctr || 0).toFixed(2)}%</div>${calcDeltaBadgeHTML(pData.ctr, pr.ctr, false)}</div>
          <div class="delta-box"><div class="delta-lbl">التكرار (Freq)</div><div class="delta-val" style="color:${freqColor(pData.frequency)};">${Number(pData.frequency || 0).toFixed(2)}</div><span class="delta-pill flat">${Number(pData.frequency || 0) >= 3.5 ? '⚠️ مرتفع' : 'طبيعي'}</span></div>
        </div>`;
      }

      let chartHtml = '';
      if (series.length) {
        const abList = (rep && rep._meta && Array.isArray(rep._meta.abMarkers)) ? rep._meta.abMarkers : [];
        if (typeof buildAppleStocksAreaChart === 'function') {
          chartHtml = buildAppleStocksAreaChart(series, cur, abList, 'campStock_' + String(ACTIVE_CAMP_ID || 'x'));
        }
      }

      if (!deltaHtml && !chartHtml) return '';
      return `<div class="trend-card">${deltaHtml}${chartHtml}</div>`;
    }

    function renderCampaignAdsBreakdownHTML(c, cur, period) {
      const ads = Array.isArray(c.ads) ? c.ads : [];
      if (!ads.length) return '';

      const items = ads.map(ad => {
        const m = ad[period] || ad.today || { spend: 0, results: 0, resultLabel: 'نتيجة', cpr: 0, reach: 0, ctr: 0, frequency: 0, perThousand: false };
        return { ad, m };
      }).filter(x => x.ad.status === 'ACTIVE' || Number(x.m.spend || 0) > 0);

      if (!items.length) return '';
      items.sort((a, b) => (Number(b.m.spend || 0) - Number(a.m.spend || 0)));

      let bestId = '', worstId = '';
      const withSpend = items.filter(x => Number(x.m.spend || 0) > 0);
      if (withSpend.length >= 2) {
        const withRes = withSpend.filter(x => Number(x.m.results || 0) > 0 && Number(x.m.cpr || 0) > 0);
        if (withRes.length) {
          withRes.sort((a, b) => Number(a.m.cpr) - Number(b.m.cpr));
          bestId = withRes[0].ad.id;
        }
        const zeroResBurn = withSpend.filter(x => Number(x.m.results || 0) === 0).sort((a, b) => Number(b.m.spend) - Number(a.m.spend));
        if (zeroResBurn.length) {
          worstId = zeroResBurn[0].ad.id;
        } else if (withRes.length >= 2) {
          worstId = withRes[withRes.length - 1].ad.id;
        }
        if (worstId === bestId) worstId = '';
      }

      const rowsHtml = items.map(({ ad, m }) => {
        const isBest = Boolean(bestId && ad.id === bestId);
        const isWorst = Boolean(worstId && ad.id === worstId);
        const cls = isBest ? 'is-best' : (isWorst ? 'is-worst' : '');
        const cprTxt = m.results > 0 ? `${Number(m.cpr || 0).toLocaleString()} ${esc(cur)}${m.perThousand ? '/ألف' : ''}` : '—';
        const thumbHtml = ad.thumbnail
          ? `<img class="ad-thumb" src="${esc(ad.thumbnail)}" loading="lazy" onerror="this.outerHTML='<span class=\'ad-thumb-fallback\'>🎨</span>'" />`
          : `<span class="ad-thumb-fallback">🎨</span>`;
        const stBadge = ad.status === 'ACTIVE'
          ? '<span class="badge badge-ok" style="font-size:10px; padding:1px 6px;">نشط</span>'
          : (ad.status === 'PAUSED' ? '<span class="badge badge-muted" style="font-size:10px; padding:1px 6px;">متوقف</span>' : `<span class="badge badge-danger" style="font-size:10px; padding:1px 6px;">${esc(ad.status)}</span>`);
        const rankBadge = isBest
          ? '<span class="badge badge-ok" style="font-size:10px; padding:1px 6px;">🏆 الأفضل</span>'
          : (isWorst ? '<span class="badge badge-danger" style="font-size:10px; padding:1px 6px;">⚠️ الأضعف</span>' : '');
        const freqVal = Number(m.frequency || 0);
        return `<div class="ad-item-row ${cls}">
          ${thumbHtml}
          <div class="ad-item-body">
            <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
              <span class="ad-item-name">${esc(ad.name)}</span>
              ${rankBadge} ${stBadge}
            </div>
            <div class="ad-item-metrics">
              <span>الصرف: <strong>${Number(m.spend || 0).toLocaleString()} ${esc(cur)}</strong></span>
              <span>النتائج: <strong style="color:var(--accent);">${Number(m.results || 0).toLocaleString()} ${esc(m.resultLabel || 'نتيجة')}</strong></span>
              <span>السعر: <strong style="color:#fcd34d;">${cprTxt}</strong></span>
              <span>CTR: <strong>${Number(m.ctr || 0).toFixed(1)}%</strong></span>
              ${freqVal > 0 ? `<span>التكرار: <strong style="color:${freqColor(freqVal)};">${freqVal.toFixed(2)}</strong></span>` : ''}
              ${Number(m.hookRate || 0) > 0 ? `<span class="video-rate-pill ${m.hookRate >= 25 ? 'good' : (m.hookRate < 15 ? 'low' : '')}">🪝 Hook ${Number(m.hookRate).toFixed(1)}%</span>` : ''}
              ${Number(m.holdRate || 0) > 0 ? `<span class="video-rate-pill ${m.holdRate >= 15 ? 'good' : ''}">🎬 Hold ${Number(m.holdRate).toFixed(1)}%</span>` : ''}
            </div>
          </div>
        </div>`;
      }).join('');

      return `<details class="ad-breakdown-box">
        <summary><span>🎨 الإعلانات داخل الحملة (${items.length}) — اضغط لمقارنة الكرياتيف</span><span>▼</span></summary>
        <div class="ad-breakdown-list">${rowsHtml}</div>
      </details>`;
    }

    function renderCampaignsModal() {
      const a = APP_DATA.accounts.find(x => x.id === ACTIVE_CAMP_ID); if (!a) return;
      const rep = a.fbAdsReport || {};
      const cur = rep.currency || 'EGP';
      const pData = (rep.periods && rep.periods[CAMP_MODAL_PERIOD]) ? rep.periods[CAMP_MODAL_PERIOD] : { spend: a.fbAdSpendToday, reach: 0, ctr: 0, frequency: 0 };
      const allCamps = Array.isArray(rep.campaigns) ? rep.campaigns : [];
      const activeCamps = allCamps.filter(c => !c.isPaused);
      const pausedCamps = allCamps.filter(c => c.isPaused);
      const als = getAlerts(a);

      document.getElementById('campModalAvatar').innerHTML = avatarHTML(a);
      document.getElementById('campModalTitle').textContent = '📊 تقرير حملات: ' + a.name;
      const subExtra = [];
      if (hasFundsBalance(rep) && rep.spendCap > 0 && rep.spendCapLeft !== null && rep.spendCapLeft !== undefined) {
        subExtra.push(`حد الصرف المتبقي: ${Number(rep.spendCapLeft).toLocaleString()} ${cur}`);
      }
      if (rep.fundingDisplayString) subExtra.push(rep.fundingDisplayString);
      document.getElementById('campModalSub').textContent = `${a.adAccountId || ''} • الحالة: ${rep.accountStatusAr || 'نشط'} • العملة: ${cur}${subExtra.length ? ' • ' + subExtra.join(' • ') : ''}`;
      document.getElementById('campModalReviewWrap').innerHTML = reviewBtnHTML(a, false);
      document.getElementById('campModalSyncedAt').textContent = rep.syncedAt ? ('آخر سحب: ' + rep.syncedAt) : '';
      const qlEl = document.getElementById('campModalQuickLinks');
      if (qlEl) qlEl.innerHTML = metaQuickLinksHTML(a, { ads: true, suite: true, fb: false, ig: false });
      document.querySelectorAll('#campModalPeriodTabs .seg-btn').forEach(b => b.classList.toggle('active-blue', b.dataset.period === CAMP_MODAL_PERIOD));

      let balLbl = rep.isPrepayAccount === false ? 'مستحق ميتا (آجل)' : 'رصيد/مستحق ميتا';
      let balVal = rep.metaBalance || 0;
      let balColor = '#fcd34d';
      if (hasFundsBalance(rep)) {
        balLbl = '💰 رصيد Funds (ميتا)';
        balVal = Number(rep.fundsBalance);
        const fState = getFundsState(a, rep);
        balColor = fState === 'danger' ? '#f87171' : (fState === 'warn' ? '#fcd34d' : '#5eead4');
      } else if (rep.spendCap > 0 && rep.spendCapLeft !== null && rep.spendCapLeft !== undefined) {
        balLbl = 'متبقي حد الصرف';
        balVal = rep.spendCapLeft;
      }
      document.getElementById('campModalSummary').innerHTML = `
        <div><div class="stat-lbl">إجمالي الصرف</div><div class="stat-val" style="color:#fff;">${Number(pData.spend || 0).toLocaleString()} ${esc(cur)}</div></div>
        <div><div class="stat-lbl">الوصول</div><div class="stat-val">${fmtNum(pData.reach || 0)}</div></div>
        <div><div class="stat-lbl">الميزانية/يوم</div><div class="stat-val" style="color:var(--accent);">${Number(rep.totalDailyBudget || 0).toLocaleString()} ${esc(cur)}</div></div>
        <div><div class="stat-lbl">${balLbl}</div><div class="stat-val" style="color:${balColor};">${Number(balVal).toLocaleString()} ${esc(cur)}</div></div>`;

      const trendEl = document.getElementById('campModalTrendBox');
      if (trendEl) trendEl.innerHTML = renderTrendAndChartHTML(rep, cur, CAMP_MODAL_PERIOD, pData);

      const bgDiag = (rep && rep._meta && rep._meta.aiLastAlertDiagnosis && rep._meta.aiLastAlertDiagnosis.summary) ? rep._meta.aiLastAlertDiagnosis : null;
      const bgDiagEl = document.getElementById('campModalBgDiagWrap');
      if (bgDiagEl) {
        bgDiagEl.innerHTML = bgDiag
          ? `<div class="ai-diag-inline" style="margin-bottom:10px;"><strong>✨ تشخيص AI التلقائي في الخلفية (${esc(bgDiag.date || '')} ${esc(bgDiag.time || '')}):</strong><br/>${esc(bgDiag.summary)}</div>`
          : '';
      }
      const graceHtml = (typeof isBrandInRechargeGrace === 'function' && isBrandInRechargeGrace(a))
        ? `<div class="grace-pill">⏳ جاري استئناف الصرف بعد الشحن — تنبيهات «التوقف الصامت» موقوفة تلقائياً لمدة 3 ساعات.</div>`
        : '';
      document.getElementById('campModalAlerts').innerHTML = graceHtml + (als.length
        ? `<div style="display:flex; flex-direction:column; gap:6px;">` + als.map((al, idx) => `<div class="${al.level === 'danger' ? 'alert-pill' : 'warn-pill'}" style="cursor:default; display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
            <span>${esc(al.text)}</span>
            <div style="display:flex; gap:5px; flex-wrap:wrap;">
              ${(!IS_READONLY && al.code === 'silent_stop') ? `<button type="button" class="btn btn-secondary btn-xs" data-act="snooze-ss" data-acc-id="${esc(a.id)}" data-camp-key="${esc(String(al.campId || idx))}">🔕 تجاهل لليوم</button>` : ''}
              ${!IS_READONLY ? `<button type="button" class="btn btn-ai btn-xs" onclick="runAiRootCause('${a.id}', ${idx})">✨ شخّص السبب</button>` : ''}
            </div>
          </div>`).join('') + `</div>`
        : '');

      const toggleWrap = document.getElementById('campPausedToggleWrap');
      if (toggleWrap) {
        toggleWrap.classList.toggle('hidden', pausedCamps.length === 0);
        const bAct = document.getElementById('btnCampFilterActive');
        const bAll = document.getElementById('btnCampFilterAll');
        const hint = document.getElementById('campFilterHint');
        if (bAct) { bAct.classList.toggle('active', !CAMP_SHOW_PAUSED); bAct.textContent = `🟢 النشطة فقط (${activeCamps.length})`; }
        if (bAll) { bAll.classList.toggle('active', CAMP_SHOW_PAUSED); bAll.textContent = `📊 شامل المتوقفة (${allCamps.length})`; }
        if (hint) hint.textContent = `${pausedCamps.length} حملة متوقفة صرفت هذا الشهر`;
      }

      const camps = CAMP_SHOW_PAUSED
        ? allCamps.filter(c => !c.isPaused || Number(((c[CAMP_MODAL_PERIOD] || {}).spend) || 0) > 0)
        : activeCamps;

      if (!camps.length) {
        document.getElementById('campModalList').innerHTML = `<div style="text-align:center; color:var(--muted); padding:20px; font-size:13px;">لا توجد حملات في هذه الفترة حالياً.</div>`;
        return;
      }

      document.getElementById('campModalList').innerHTML = camps.map(c => {
        const m = c[CAMP_MODAL_PERIOD] || c.today || { spend: 0, results: 0, resultLabel: 'نتيجة', cpr: 0, reach: 0, ctr: 0, frequency: 0, perThousand: false };
        const hasDanger = !c.isPaused && (c.silentStop || c.statusCode === 'WITH_ISSUES' || c.statusCode === 'DISAPPROVED');
        const hasWarn = !c.isPaused && (c.zeroResultsBurn || c.endingSoon || c.adFatigue || c.statusCode === 'LEARNING_LIMITED');
        const cls = c.isPaused ? 'camp-paused' : (hasDanger ? 'camp-danger' : (hasWarn ? 'camp-warn' : 'camp-ok'));
        let budgetTxt = '—';
        if (c.dailyBudget > 0) budgetTxt = `${Number(c.dailyBudget || 0).toLocaleString()} ${esc(cur)}/يوم (${c.budgetMode || 'يومي'})`;
        else if (c.lifetimeBudget > 0) budgetTxt = `${Number(c.lifetimeBudget || 0).toLocaleString()} ${esc(cur)} (${c.budgetMode || 'إجمالي'})`;
        const cprText = m.results > 0 ? `${Number(m.cpr || 0).toLocaleString()} ${esc(cur)}${m.perThousand ? ' / ألف' : ''}` : '—';
        const endBadge = c.endingSoon ? `<span class="badge badge-warn">⏰ ينتهي خلال ${Number(c.hoursLeft) || 0} ساعة</span>` : (c.endDate ? `<span class="badge badge-muted">حتى ${esc(c.endDate)}</span>` : '');
        const flags = [];
        if (c.silentStop) flags.push(`<span class="badge badge-danger">🔇 توقف صامت</span>`);
        if (c.zeroResultsBurn) flags.push(`<span class="badge badge-warn">🔥 صرف بدون نتائج</span>`);
        if (c.adFatigue) flags.push(`<span class="badge badge-warn">😵 إرهاق إعلاني (تكرار ${Number(c.fatigueFreq || m.frequency || 0).toFixed(1)})</span>${!IS_READONLY ? ` <button type="button" class="btn btn-ai btn-xs" data-act="ai-creative" data-acc-id="${esc(a.id)}" data-camp-id="${esc(c.id)}">✨ زوايا كرياتيف</button>` : ''}`);
        if (c.cprSpike) flags.push(`<span class="badge badge-danger">📈 ارتفاع CPR (+${Number(c.cprSpikePct || 0)}%)</span>`);
        const freqVal = Number(m.frequency || 0);
        if (Number(m.hookRate || 0) > 0) flags.push(`<span class="video-rate-pill ${m.hookRate >= 25 ? 'good' : (m.hookRate < 15 ? 'low' : '')}">🪝 Hook ${Number(m.hookRate).toFixed(1)}%</span>`);
        if (Number(m.holdRate || 0) > 0) flags.push(`<span class="video-rate-pill ${m.holdRate >= 15 ? 'good' : ''}">🎬 Hold ${Number(m.holdRate).toFixed(1)}%</span>`);
        if (Number(m.avgWatchSec || 0) > 0) flags.push(`<span class="badge badge-muted">⏱ متوسط مشاهدة ${Number(m.avgWatchSec).toFixed(1)}ث</span>`);

        return `<div class="camp-card ${cls}">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; flex-wrap:wrap;">
            <div style="min-width:0; flex:1;">
              <div style="font-weight:800; font-size:14px; word-break:break-word;">${esc(c.name)}</div>
              <div style="font-size:11.5px; color:var(--muted); margin-top:2px;">🎯 ${esc(c.goalAr || 'عام')} • 💰 ${esc(budgetTxt)}</div>
            </div>
            <div style="display:flex; gap:5px; flex-wrap:wrap;">${campStatusBadgeHTML(c)} ${endBadge}</div>
          </div>
          ${flags.length ? `<div style="display:flex; gap:5px; flex-wrap:wrap;">${flags.join('')}</div>` : ''}
          <div class="stat-box-4">
            <div><div class="stat-lbl">الصرف</div><div class="stat-val">${Number(m.spend || 0).toLocaleString()} ${esc(cur)}</div></div>
            <div><div class="stat-lbl">النتائج (${esc(m.resultLabel || 'نتيجة')})</div><div class="stat-val" style="color:var(--accent);">${Number(m.results || 0).toLocaleString()}</div></div>
            <div><div class="stat-lbl">سعر النتيجة</div><div class="stat-val" style="color:#fcd34d;">${cprText}</div></div>
            <div><div class="stat-lbl">الوصول / CTR / تكرار</div><div class="stat-val" style="font-size:12.5px;">${fmtNum(m.reach || 0)} • ${Number(m.ctr || 0).toFixed(1)}%${freqVal > 0 ? ` • <span style="color:${freqColor(freqVal)};">${freqVal.toFixed(1)}</span>` : ''}</div></div>
          </div>
          ${renderCampaignAdsBreakdownHTML(c, cur, CAMP_MODAL_PERIOD)}
        </div>`;
      }).join('');
    }

    function copyTextSafe(text, customMsg) {
      const okMsg = customMsg || '📋 تم نسخ تقرير الواتساب بنجاح!';
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => showToast(okMsg)).catch(() => fallbackCopy(text, okMsg));
      } else fallbackCopy(text, okMsg);
    }
    function fallbackCopy(text, customMsg) {
      const okMsg = customMsg || '📋 تم نسخ تقرير الواتساب بنجاح!';
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.focus(); ta.select();
      try { document.execCommand('copy'); showToast(okMsg); }
      catch (e) { prompt('انسخ التقرير يدوياً:', text); }
      document.body.removeChild(ta);
    }
    // ====== V8.6: Multi-Account WhatsApp Report Builder ======
    const WA_LAST_SEL_KEY = 'SMM_WA_LAST_SEL_V85';
    let WA_SELECTED_KEYS = new Set();
    let WA_PERIOD = 'today';
    let WA_PREVIEW_OPEN = false;

    function getWaAccKey(a) {
      return String(a && a.id !== undefined ? a.id : '');
    }

    function getSavedWaKeys() {
      try {
        const raw = JSON.parse(localStorage.getItem(WA_LAST_SEL_KEY) || '[]');
        if (!Array.isArray(raw)) return [];
        const validSet = new Set(APP_DATA.accounts.map(getWaAccKey));
        return raw.map(String).filter(k => validSet.has(k));
      } catch (e) {
        return [];
      }
    }

    function saveWaKeys(keysArr) {
      try {
        localStorage.setItem(WA_LAST_SEL_KEY, JSON.stringify(keysArr));
      } catch (e) {}
    }

    function openWaBuilderModal() {
      WA_SELECTED_KEYS.clear();
      WA_PREVIEW_OPEN = false;
      WA_PERIOD = (typeof ADS_PERIOD !== 'undefined' && ADS_PERIOD) ? ADS_PERIOD : 'today';
      const sInp = document.getElementById('waSearch');
      if (sInp) sInp.value = '';
      const prevEl = document.getElementById('waPreviewText');
      if (prevEl) { prevEl.classList.add('hidden'); prevEl.value = ''; }
      const pBtn = document.getElementById('waPreviewToggleBtn');
      if (pBtn) pBtn.textContent = '👁️ معاينة';

      document.querySelectorAll('#waPeriodTabs .seg-btn').forEach(b => {
        b.classList.toggle('active-blue', b.dataset.period === WA_PERIOD);
      });

      const lastKeys = getSavedWaKeys();
      const lastChip = document.getElementById('waLastSelChip');
      if (lastChip) {
        lastChip.classList.toggle('hidden', lastKeys.length === 0);
        if (lastKeys.length > 0) lastChip.textContent = `↺ آخر تحديد (${lastKeys.length})`;
      }

      renderWaChecklist();
      document.getElementById('waBuilderModal').classList.remove('hidden');
    }

    function closeWaBuilderModal() {
      document.getElementById('waBuilderModal').classList.add('hidden');
    }

    function getWaFilteredAccounts() {
      const sInp = document.getElementById('waSearch');
      const q = (sInp ? sInp.value : '').trim().toLowerCase();
      if (!q) return APP_DATA.accounts.slice();
      return APP_DATA.accounts.filter(a =>
        (a.name && a.name.toLowerCase().includes(q)) ||
        (a.igUsername && a.igUsername.toLowerCase().includes(q))
      );
    }

    function getWaSelectedAccounts() {
      return APP_DATA.accounts.filter(a => WA_SELECTED_KEYS.has(getWaAccKey(a)));
    }

    function updateWaSummaryUI() {
      const cnt = getWaSelectedAccounts().length;
      const badge = document.getElementById('waSelectedBadge');
      if (badge) badge.textContent = `${cnt} محدد`;
      const btn = document.getElementById('waCopyMainBtn');
      if (btn) btn.textContent = cnt > 0 ? `📋 نسخ تقرير الواتساب (${cnt})` : '📋 نسخ تقرير الواتساب';
      if (WA_PREVIEW_OPEN) updateWaPreviewBox();
    }

    function onWaAccToggle(chk) {
      if (!chk) return;
      const k = String(chk.dataset.accKey || '');
      if (!k) return;
      if (chk.checked) WA_SELECTED_KEYS.add(k);
      else WA_SELECTED_KEYS.delete(k);
      const row = chk.closest('.wa-acc-row');
      if (row) row.classList.toggle('is-checked', chk.checked);
      updateWaSummaryUI();
    }

    function waSelectPreset(mode) {
      if (mode === 'none') {
        WA_SELECTED_KEYS.clear();
      } else if (mode === 'visible') {
        getWaFilteredAccounts().forEach(a => WA_SELECTED_KEYS.add(getWaAccKey(a)));
      } else if (mode === 'today') {
        WA_SELECTED_KEYS.clear();
        APP_DATA.accounts.filter(a =>
          (isTrackAds(a) && alertCount(a) > 0) ||
          (isTrackPosts(a) && (a.status === 'متأخر - انشر فوراً' || a.status === 'مطلوب النهاردة')) ||
          (isTrackStories(a) && a.stories !== 'متوقف' && (isStoryUrgent(a) || a.fbLiveStoriesCount === 0))
        ).forEach(a => WA_SELECTED_KEYS.add(getWaAccKey(a)));
      } else if (mode === 'unreviewed') {
        WA_SELECTED_KEYS.clear();
        APP_DATA.accounts.filter(a => !a.reviewedToday).forEach(a => WA_SELECTED_KEYS.add(getWaAccKey(a)));
      } else if (mode === 'last') {
        WA_SELECTED_KEYS.clear();
        getSavedWaKeys().forEach(k => WA_SELECTED_KEYS.add(k));
      }
      renderWaChecklist();
    }

    function setWaPeriod(p) {
      WA_PERIOD = p;
      document.querySelectorAll('#waPeriodTabs .seg-btn').forEach(b => {
        b.classList.toggle('active-blue', b.dataset.period === p);
      });
      if (WA_PREVIEW_OPEN) updateWaPreviewBox();
    }

    function onWaOptionChange() {
      if (WA_PREVIEW_OPEN) updateWaPreviewBox();
    }

    function renderWaChecklist() {
      const wrap = document.getElementById('waAccountsChecklist');
      if (!wrap) return;
      const list = getWaFilteredAccounts();
      if (!list.length) {
        wrap.innerHTML = `<div style="color:var(--muted); font-size:12.5px; text-align:center; padding:16px;">${APP_DATA.accounts.length ? 'لا يوجد حساب مطابق للبحث.' : 'لا توجد أكونتات مضافة بعد.'}</div>`;
        updateWaSummaryUI();
        return;
      }

      wrap.innerHTML = list.map(a => {
        const key = getWaAccKey(a);
        const checked = WA_SELECTED_KEYS.has(key);
        const tags = [];
        const scopeLbl = trackScopeLabel(a);
        if (scopeLbl) tags.push(esc(scopeLbl));
        if (isTrackAds(a) && alertCount(a) > 0) tags.push(`🚨 ${alertCount(a)} تنبيه`);
        const rep = a.fbAdsReport || {};
        if (isTrackAds(a) && hasFundsBalance(rep)) tags.push(`💰 Funds: ${Number(rep.fundsBalance).toLocaleString()}`);
        if (isTrackStories(a) && a.stories !== 'متوقف' && a.fbLiveStoriesCount === 0) tags.push('🔴 مفيش ستوري');
        if (isTrackPosts(a) && a.status === 'متأخر - انشر فوراً') tags.push('📝 نشر متأخر');
        else if (isTrackPosts(a) && a.status === 'مطلوب النهاردة') tags.push('📝 نشر اليوم');
        if (a.reviewedToday) tags.push('✅ روجع');
        return `<label class="wa-acc-row ${checked ? 'is-checked' : ''}">
          <input type="checkbox" data-acc-key="${esc(key)}" ${checked ? 'checked' : ''} onchange="onWaAccToggle(this)" />
          ${avatarHTML(a, 'sm')}
          <div class="wa-acc-meta">
            <div class="wa-acc-name">${esc(a.name)}</div>
            <div class="wa-acc-sub">${tags.length ? tags.join(' • ') : '🟢 جاهز'}</div>
          </div>
        </label>`;
      }).join('');
      updateWaSummaryUI();
    }

    function getWaOptions() {
      return {
        social: document.getElementById('waOptSocial') ? document.getElementById('waOptSocial').checked : true,
        content: document.getElementById('waOptContent') ? document.getElementById('waOptContent').checked : true,
        ads: document.getElementById('waOptAds') ? document.getElementById('waOptAds').checked : true,
        tasks: document.getElementById('waOptTasks') ? document.getElementById('waOptTasks').checked : true
      };
    }

    function buildWaAccountSection(a, period, opts) {
      const lines = [];
      const tp = isTrackPosts(a), ts = isTrackStories(a), td = isTrackAds(a);
      const revTxt = a.reviewedToday ? `✅ تمت المراجعة اليوم${a.reviewedTime ? ' (' + a.reviewedTime + ')' : ''}` : 'Pending Check';
      lines.push(`🏢 *${a.name}*`);
      lines.push(`• المراجعة اليومية: ${revTxt}`);
      const scopeParts = [];
      if (tp) scopeParts.push('بوستات');
      if (ts) scopeParts.push('ستوريهات');
      if (td) scopeParts.push('إعلانات');
      if (!(tp && ts && td)) {
        lines.push(`• نطاق المتابعة: ${scopeParts.length ? scopeParts.join(' + ') : 'ملاحظات/مالية فقط'}`);
      }

      // Social & engagement
      if (opts.social) {
        const socialLines = [];
        if (a.pageId) socialLines.push(`• Facebook Page ID: ${a.pageId}`);
        if (a.fbFollowers > 0) socialLines.push(`• متابعي فيسبوك: ${Number(a.fbFollowers).toLocaleString()}`);
        if (a.igUsername || a.igFollowers > 0 || a.igLastPublish) {
          const igParts = [];
          if (a.igUsername) igParts.push('@' + a.igUsername);
          if (a.igFollowers > 0) igParts.push(`${Number(a.igFollowers).toLocaleString()} متابع`);
          if (a.igLastPublish) igParts.push(`آخر نشر: ${a.igLastPublish}`);
          socialLines.push(`• إنستجرام: ${igParts.join(' | ')}`);
        }
        if (tp && (a.lastPostLikes > 0 || a.lastPostComments > 0 || a.lastPostShares > 0)) {
          socialLines.push(`• تفاعل آخر بوست: 👍 ${Number(a.lastPostLikes).toLocaleString()} | 💬 ${Number(a.lastPostComments).toLocaleString()} | 🔁 ${Number(a.lastPostShares).toLocaleString()}`);
        }
        if (socialLines.length) {
          lines.push(``, `👥 *بيانات الصفحة والمتابعين:*`);
          socialLines.forEach(l => lines.push(l));
        }
      }

      // Content & Stories
      if (opts.content && (tp || ts)) {
        if (tp) {
          lines.push(``, `📝 *النشر والمحتوى:*`);
          lines.push(`• حالة النشر: ${a.status || 'غير محدد'}`);
          if (a.rateDays > 0) lines.push(`• معدل النشر: كل ${a.rateDays} يوم`);
          lines.push(`• آخر نشر: ${a.lastPublish || '—'} | القادم: ${a.nextPublish || '—'}`);
          lines.push(`• الماتريال المتبقية: ${a.materialLeft} | حالة التصوير: ${a.shooting || '—'}`);
          if (a.scheduledPostsCount > 0) {
            lines.push(`• البوستات المجدولة: ${a.scheduledPostsCount} بوست${a.scheduledUntil ? ' (حتى ' + a.scheduledUntil + ')' : ''}`);
          } else {
            lines.push(`• البوستات المجدولة: 0`);
          }
        }
        if (ts) {
          lines.push(``, `📱 *الاستوريهات:*`);
          const stStatus = a.storyAutoStatus || a.stories || 'غير مجدول';
          lines.push(`• الحالة: ${stStatus}`);
          lines.push(`• مجدول يدوياً حتى: ${a.storyScheduledUntil || 'غير محدد'}`);
          if (a.fbLiveStoriesCount !== null && a.fbLiveStoriesCount !== undefined) {
            lines.push(`• ستوري فيسبوك لايف: ${a.fbLiveStoriesCount}${a.fbStoryCheckedAt ? ' (فحص: ' + a.fbStoryCheckedAt + ')' : ''}`);
          }
          if (a.igLiveStoriesCount !== null && a.igLiveStoriesCount !== undefined) {
            lines.push(`• ستوري إنستجرام لايف: ${a.igLiveStoriesCount}`);
          }
        }
      }

      // Ads & Campaigns
      if (opts.ads && td) {
        const rep = a.fbAdsReport || {};
        const cur = rep.currency || 'EGP';
        const camps = Array.isArray(rep.campaigns) ? rep.campaigns : [];
        const als = getAlerts(a);
        const pNames = { today: 'اليوم', last7d: 'آخر 7 أيام', thisMonth: 'الشهر الحالي' };
        const pLabel = pNames[period] || 'اليوم';
        const pData = (rep.periods && rep.periods[period]) ? rep.periods[period] : { spend: (period === 'today' ? (a.fbAdSpendToday || 0) : 0), reach: 0, impressions: 0, ctr: 0, cpm: 0 };
        const hasMeta = Boolean(a.adAccountId || rep.currency || camps.length > 0 || a.fbAdSpendToday > 0 || hasFundsBalance(rep) || rep.isPrepayAccount === true);
        const hasClientBal = Boolean(a.dailyAdSpend > 0 || a.currentAdBalance > 0 || a.adBalance > 0);

        if (hasMeta || hasClientBal || als.length > 0 || a.fbAdIssuesText) {
          lines.push(``, `💳 *الإعلانات الممولة:*`);
          if (a.adAccountId) lines.push(`• Ad Account ID: ${a.adAccountId}`);
          if (hasClientBal) {
            lines.push(`• رصيد العميل المتبقي: ${Number(a.currentAdBalance || 0).toLocaleString()} ج.م`);
            if (a.dailyAdSpend > 0) {
              lines.push(`• الصرف اليومي التقديري: ${Number(a.dailyAdSpend).toLocaleString()} ج.م | يكفي: ${formatDaysAr(a.adDaysLeft)} (فصل متوقع: ${expectedEndDate(APP_DATA.today, a.adDaysLeft)})`);
            }
          }
          if (hasMeta) {
            if (rep.accountStatusAr) {
              lines.push(`• حالة حساب ميتا: ${rep.accountStatusAr}${rep.disableReasonAr ? ' — ' + rep.disableReasonAr : ''}`);
            }
            lines.push(`• إجمالي الصرف (${pLabel}): ${Number(pData.spend || 0).toLocaleString()} ${cur}`);
            lines.push(`• الوصول: ${Number(pData.reach || 0).toLocaleString()} | الظهور: ${Number(pData.impressions || 0).toLocaleString()} | CTR: ${Number(pData.ctr || 0).toFixed(2)}%`);
            lines.push(`• الحملات النشطة: ${Number(a.fbActiveCampaigns || 0)} | الميزانية اليومية: ${Number(rep.totalDailyBudget || a.fbDailyBudget || 0).toLocaleString()} ${cur}`);
            if (hasFundsBalance(rep)) {
              const fVal = Number(rep.fundsBalance);
              const dailyRef = Number(rep.totalDailyBudget || 0) > 0 ? Number(rep.totalDailyBudget) : Number(a.dailyAdSpend || 0);
              const fDays = (dailyRef > 0 && fVal > 0) ? ` (~${Math.round((fVal / dailyRef) * 10) / 10} يوم)` : '';
              lines.push(`• 💰 رصيد Funds المتاح (ميتا): *${fVal.toLocaleString()} ${cur}*${fDays}`);
            } else if (rep.isPrepayAccount === true) {
              lines.push(`• 💰 رصيد Funds (ميتا): غير ظاهر في استجابة الـ API`);
            }
            if (rep.spendCap > 0 && rep.spendCapLeft !== null && rep.spendCapLeft !== undefined) {
              lines.push(`• حد الصرف المتبقي: ${Number(rep.spendCapLeft).toLocaleString()} ${cur} (من أصل ${Number(rep.spendCap).toLocaleString()} ${cur})`);
            }
            if (rep.metaBalance > 0) {
              const mLbl = rep.isPrepayAccount === false ? 'مستحق ميتا (آجل)' : 'رصيد/مستحق ميتا';
              lines.push(`• ${mLbl}: ${Number(rep.metaBalance).toLocaleString()} ${cur}`);
            }
            if (rep.syncedAt) lines.push(`• آخر سحب من ميتا: ${rep.syncedAt}`);
          }
          if (als.length) {
            lines.push(`• 🚨 تنبيهات الإعلانات (${als.length}):`);
            als.forEach(al => lines.push(`  - ${al.text || al.title || ''}`));
          } else if (a.fbAdIssuesText) {
            lines.push(`• 🚨 تنبيهات الإعلانات: ${a.fbAdIssuesText}`);
          }
          if (camps.length) {
            lines.push(`• 📊 الحملات (${camps.length}):`);
            camps.forEach((c, idx) => {
              const m = c[period] || c.today || { spend: 0, results: 0, resultLabel: 'نتيجة', cpr: 0, reach: 0, ctr: 0, perThousand: false };
              const cprTxt = m.results > 0 ? `${Number(m.cpr || 0).toLocaleString()} ${esc(cur)}${m.perThousand ? ' / ألف' : ''}` : '—';
              let bTxt = '—';
              if (c.dailyBudget > 0) bTxt = `${Number(c.dailyBudget).toLocaleString()} ${cur}/يوم${c.budgetMode ? ' (' + c.budgetMode + ')' : ''}`;
              else if (c.lifetimeBudget > 0) bTxt = `${Number(c.lifetimeBudget).toLocaleString()} ${cur}${c.budgetMode ? ' (' + c.budgetMode + ')' : ''}`;
              const flags = [];
              if (c.silentStop) flags.push('توقف صامت');
              if (c.zeroResultsBurn) flags.push('صرف بدون نتائج');
              if (c.endingSoon) flags.push(`ينتهي خلال ${Number(c.hoursLeft) || 0} ساعة`);
              lines.push(`  ${idx + 1}. *${c.name}* — ${c.statusAr || c.statusCode || ''} (${c.goalAr || 'عام'})`);
              lines.push(`     الميزانية: ${bTxt}${c.endDate ? ' | حتى: ' + c.endDate : ''}`);
              lines.push(`     الصرف: ${Number(m.spend || 0).toLocaleString()} ${cur} | النتائج: ${Number(m.results || 0).toLocaleString()} ${m.resultLabel || 'نتيجة'} | سعر النتيجة: ${cprTxt}`);
              lines.push(`     الوصول: ${Number(m.reach || 0).toLocaleString()} | CTR: ${Number(m.ctr || 0).toFixed(1)}%${flags.length ? ' | تنبيه: ' + flags.join('، ') : ''}`);
            });
          }
        }
      }

      // Tasks, Notes & Financials
      if (opts.tasks) {
        const openTasks = (APP_DATA.tasks || []).filter(t => t.accountName === a.name && t.status !== 'تم');
        if (openTasks.length) {
          lines.push(``, `📌 *المهام المفتوحة (${openTasks.length}):*`);
          openTasks.forEach(t => {
            const tLabel = (t.type === 'نشاط آخر' && t.otherType) ? t.otherType : t.type;
            lines.push(`• [${t.status} | ${t.priority}] ${tLabel}: ${t.details}${t.date ? ' (' + t.date + ')' : ''}`);
          });
        }
        if (!IS_READONLY && (Number(a.moneyForMe) !== 0 || Number(a.moneyOnMe) !== 0)) {
          lines.push(``, `💼 *الماليات:* ليا ${Number(a.moneyForMe || 0).toLocaleString()} ج.م | عليا ${Number(a.moneyOnMe || 0).toLocaleString()} ج.م`);
        }
        if (a.notes) {
          lines.push(``, `🗒️ *ملاحظات:* ${a.notes}`);
        }
      }

      return lines.join('\n');
    }

    function buildFullWaReport(accounts, period, opts) {
      if (!accounts.length) return '';
      const pNames = { today: 'اليوم', last7d: 'آخر 7 أيام', thisMonth: 'الشهر الحالي' };
      const pLabel = pNames[period] || 'اليوم';
      const header = accounts.length === 1
        ? [`📋 *تقرير حساب: ${accounts[0].name}*`, `🗓️ التاريخ: ${APP_DATA.today}${opts.ads ? ' | الإعلانات: ' + pLabel : ''}`]
        : [`📋 *تقرير حسابات السوشيال ميديا (${accounts.length} أكونت)*`, `🗓️ التاريخ: ${APP_DATA.today}${opts.ads ? ' | الإعلانات: ' + pLabel : ''}`];

      const sections = accounts.map(a => buildWaAccountSection(a, period, opts));
      return header.join('\n') + '\n\n' + sections.join('\n\n━━━━━━━━━━━━━━━━━━\n\n');
    }

    function updateWaPreviewBox() {
      const el = document.getElementById('waPreviewText');
      if (!el) return;
      const selected = getWaSelectedAccounts();
      el.value = selected.length ? buildFullWaReport(selected, WA_PERIOD, getWaOptions()) : 'اختار أكونت واحد على الأقل عشان تظهر المعاينة.';
    }

    function toggleWaPreview() {
      const el = document.getElementById('waPreviewText');
      const btn = document.getElementById('waPreviewToggleBtn');
      if (!el) return;
      WA_PREVIEW_OPEN = !WA_PREVIEW_OPEN;
      el.classList.toggle('hidden', !WA_PREVIEW_OPEN);
      if (btn) btn.textContent = WA_PREVIEW_OPEN ? '🙈 إخفاء المعاينة' : '👁️ معاينة';
      if (WA_PREVIEW_OPEN) updateWaPreviewBox();
    }

    function copyWaBuilderReport() {
      const selected = getWaSelectedAccounts();
      if (!selected.length) {
        showToast('اختار أكونت واحد على الأقل الأول');
        return;
      }
      const txt = buildFullWaReport(selected, WA_PERIOD, getWaOptions());
      saveWaKeys(selected.map(getWaAccKey));
      copyTextSafe(txt, `📋 تم نسخ تقرير الواتساب (${selected.length} أكونت)!`);
      closeWaBuilderModal();
    }

    function copyWhatsAppReport() {
      const a = APP_DATA.accounts.find(x => x.id === ACTIVE_CAMP_ID); if (!a) return;
      const rep = a.fbAdsReport || {};
      const cur = rep.currency || 'EGP';
      const pNames = { today: 'اليوم', last7d: 'آخر 7 أيام', thisMonth: 'الشهر الحالي' };
      const pLabel = pNames[CAMP_MODAL_PERIOD] || 'اليوم';
      const pData = (rep.periods && rep.periods[CAMP_MODAL_PERIOD]) ? rep.periods[CAMP_MODAL_PERIOD] : { spend: a.fbAdSpendToday || 0, reach: 0 };
      const camps = Array.isArray(rep.campaigns) ? rep.campaigns : [];

      const lines = [
        `📊 *تقرير الإعلانات — ${a.name}*`,
        `🗓️ الفترة: ${pLabel} (${APP_DATA.today})`,
        ``,
        `💰 إجمالي الصرف: *${Number(pData.spend || 0).toLocaleString()} ${cur}*`,
        `👀 إجمالي الوصول: *${Number(pData.reach || 0).toLocaleString()}*`
      ];
      if (hasFundsBalance(rep)) {
        lines.push(`💳 رصيد Funds المتاح (ميتا): *${Number(rep.fundsBalance).toLocaleString()} ${cur}*`);
      }
      if (camps.length) {
        lines.push(``, `📌 *تفاصيل الحملات:*`);
        camps.forEach((c, idx) => {
          const m = c[CAMP_MODAL_PERIOD] || c.today || { spend: 0, results: 0, resultLabel: 'نتيجة', cpr: 0, perThousand: false };
          const cprTxt = m.results > 0 ? `${Number(m.cpr || 0).toLocaleString()} ${esc(cur)}${m.perThousand ? ' / ألف' : ''}` : '—';
          lines.push(`${idx + 1}. *${c.name}* (${c.goalAr || 'إعلان'})`);
          lines.push(`   • الصرف: ${Number(m.spend || 0).toLocaleString()} ${cur}`);
          lines.push(`   • النتائج: ${Number(m.results || 0).toLocaleString()} ${m.resultLabel || 'نتيجة'}`);
          lines.push(`   • سعر النتيجة: ${cprTxt}`);
        });
      }
      copyTextSafe(lines.join('\n'));
    }

    // ====== TAB 4: ACCOUNTS & TASKS ======
    function setAccFilter(f, btn) { ACC_FILTER = f; document.querySelectorAll('#accFilterChips .chip').forEach(c => c.classList.remove('active')); btn.classList.add('active'); renderAccounts(); }
    function renderAccounts() {
      const q = (document.getElementById('accSearch').value || '').trim().toLowerCase();
      const pausedCnt = (APP_DATA.accounts || []).filter(a => typeof isBrandPaused === 'function' && isBrandPaused(a)).length;
      const pChip = document.getElementById('accPausedChip');
      if (pChip) pChip.textContent = `⏸ المتوقفة (${pausedCnt})`;

      let list = APP_DATA.accounts.slice();
      if (ACC_FILTER === 'paused') {
        list = list.filter(a => typeof isBrandPaused === 'function' && isBrandPaused(a));
      } else {
        list = list.filter(a => !(typeof isBrandPaused === 'function' && isBrandPaused(a)));
        if (ACC_FILTER === 'pinned') list = list.filter(a => typeof isBrandPinned === 'function' && isBrandPinned(a));
        else if (ACC_FILTER === 'unreviewed') list = list.filter(a => !a.reviewedToday);
        else if (ACC_FILTER === 'reviewed') list = list.filter(a => a.reviewedToday);
        else if (ACC_FILTER === 'ad-issues') list = list.filter(a => isTrackAds(a) && alertCount(a) > 0);
        else if (ACC_FILTER === 'overdue') list = list.filter(a => isTrackPosts(a) && a.status === 'متأخر - انشر فوراً');
      }
      if (q) list = list.filter(a => a.name.toLowerCase().includes(q) || (a.igUsername && a.igUsername.toLowerCase().includes(q)));
      list.sort((a, b) => (Number(isBrandPinned(b)) - Number(isBrandPinned(a))) || a.name.localeCompare(b.name, 'ar'));

      const grid = document.getElementById('sub-acc-list');
      syncAccViewButtons();
      if (!list.length) { grid.innerHTML = `<div class="card" style="grid-column:1/-1; text-align:center; color:var(--muted);">لا توجد حسابات مطابقة للبحث أو الفلتر.</div>`; return; }

      grid.innerHTML = list.map(a => {
        const tp = isTrackPosts(a), ts = isTrackStories(a), td = isTrackAds(a);
        const rep = a.fbAdsReport || {};
        const cur = rep.currency || 'EGP';
        const ac = alertCount(a);
        const camps = Array.isArray(rep.campaigns) ? rep.campaigns : [];
        const openTasks = countAccountOpenTasks(a.name);

        const ebAcc = td ? getEffectiveBalanceInfo(a) : null;
        const accBalDanger = Boolean(ebAcc && (ebAcc.isFunds ? ebAcc.balance <= getFundsEmptyThreshold(ebAcc.currency) : (a.dailyAdSpend > 0 && a.adDaysLeft !== null && a.adDaysLeft <= 0)));
        const accBalWarn = Boolean(ebAcc && !accBalDanger && (ebAcc.isFunds ? (ebAcc.daysLeft !== null && ebAcc.daysLeft <= 2) : (a.dailyAdSpend > 0 && a.adDaysLeft !== null && a.adDaysLeft <= 2)));
        const isDanger = (td && (ac > 0 || accBalDanger))
          || (tp && a.status === 'متأخر - انشر فوراً')
          || (ts && a.stories !== 'متوقف' && (a.fbLiveStoriesCount === 0 || isStoryUrgent(a)));
        const isWarn = (tp && a.status === 'مطلوب النهاردة')
          || (ts && isStorySoon(a))
          || (td && accBalWarn);
        const stateCls = isDanger ? 'state-danger' : (isWarn ? 'state-warn' : 'state-ok');
        const pubCls = a.status === 'متأخر - انشر فوراً' ? 'badge-danger' : (a.status === 'مطلوب النهاردة' ? 'badge-warn' : 'badge-ok');

        const pills = [];
        if (typeof isBrandPinned === 'function' && isBrandPinned(a)) pills.push('<span class="vip-pin-badge">📌 VIP</span>');
        if (typeof isBrandPaused === 'function' && isBrandPaused(a)) pills.push('<span class="badge badge-muted">⏸ متوقف مؤقتاً</span>');
        const scopeBadge = trackBadgeHTML(a);
        if (scopeBadge) pills.push(scopeBadge);
        if (a.fbFollowers > 0) pills.push(`<span class="badge badge-blue">👥 FB: ${fmtNum(a.fbFollowers)}</span>`);
        if (a.igUsername) pills.push(`<span class="badge badge-pink">📸 @${esc(a.igUsername)} (${fmtNum(a.igFollowers)})</span>`);
        if (openTasks > 0) pills.push(`<span class="badge badge-warn">📌 ${openTasks} مهمة مفتوحة</span>`);
        if (tp && (a.lastPostLikes > 0 || a.lastPostComments > 0 || a.lastPostShares > 0)) {
          pills.push(`<span class="badge badge-muted">👍 ${fmtNum(a.lastPostLikes)} • 💬 ${fmtNum(a.lastPostComments)} • 🔁 ${fmtNum(a.lastPostShares)}</span>`);
        }

        const quickLinks = metaQuickLinksHTML(a);

        if (ACC_VIEW_MODE === 'compact') {
          const metaCells = [];
          if (tp) metaCells.push(`<div class="acc-kv"><span class="acc-kv-lbl">النشر</span><span class="acc-kv-val"><span class="badge ${pubCls}">${esc(a.status || '—')}</span></span></div>`);
          if (ts) metaCells.push(`<div class="acc-kv"><span class="acc-kv-lbl">الاستوري</span><span class="acc-kv-val">${storyBadgeHTML(a)}</span></div>`);
          if (td) metaCells.push(`<div class="acc-kv"><span class="acc-kv-lbl">المتبقي للعميل</span><span class="acc-kv-val" style="color:var(--accent);">${a.currentAdBalance.toLocaleString()} ج.م</span></div>`);
          if (td && hasFundsBalance(rep)) metaCells.push(`<div class="acc-kv"><span class="acc-kv-lbl">رصيد Funds</span><span class="acc-kv-val" style="color:#5eead4;">${Number(rep.fundsBalance).toLocaleString()} ${esc(cur)}</span></div>`);
          if (!IS_READONLY) metaCells.push(`<div class="acc-kv"><span class="acc-kv-lbl">مستحقات / التزامات</span><span class="acc-kv-val">${a.moneyForMe.toLocaleString()} / ${a.moneyOnMe.toLocaleString()}</span></div>`);

          const dotCls = isDanger ? 'danger' : (isWarn ? 'warn' : 'ok');
          return `<div class="item-card ${stateCls}" style="cursor:pointer;" onclick="openAccountModal('${a.id}','summary')">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
              <div class="acc-title-wrap" style="flex:1;">${avatarHTML(a)}<span class="status-dot ${dotCls}"></span><strong style="font-size:15px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(a.name)}</strong></div>
              <div style="display:flex; gap:6px; align-items:center;">${reviewBtnHTML(a, true)} ${accMenuBtnHTML(a.id)}</div>
            </div>
            ${pills.length ? `<div style="display:flex; gap:5px; flex-wrap:wrap;">${pills.join('')}</div>` : ''}
            <div class="acc-kv-grid">${metaCells.join('')}</div>
          </div>`;
        }

        const postsSec = tp ? `<div class="sub-strip sec-posts">
          <div class="sec-head">
            <span>📝 النشر والمحتوى</span>
            <span class="badge ${pubCls}">${esc(a.status || 'غير محدد')}</span>
          </div>
          <div class="acc-kv-grid cols-3">
            <div class="acc-kv"><span class="acc-kv-lbl">آخر نشر</span><span class="acc-kv-val">${a.lastPublish || '—'}</span></div>
            <div class="acc-kv"><span class="acc-kv-lbl">القادم</span><span class="acc-kv-val">${a.nextPublish || '—'}</span></div>
            <div class="acc-kv"><span class="acc-kv-lbl">المعدل</span><span class="acc-kv-val">${a.rateDays > 0 ? 'كل ' + a.rateDays + ' يوم' : '—'}</span></div>
            <div class="acc-kv"><span class="acc-kv-lbl">الماتريال</span><span class="acc-kv-val" style="color:${a.materialLeft <= 3 ? '#f87171' : 'var(--text)'};">${a.materialLeft}</span></div>
            <div class="acc-kv"><span class="acc-kv-lbl">التصوير</span><span class="acc-kv-val">${esc(a.shooting || '—')}</span></div>
            <div class="acc-kv"><span class="acc-kv-lbl">مجدول</span><span class="acc-kv-val" style="color:${a.scheduledPostsCount > 0 ? '#7dd3fc' : 'var(--muted)'};">${a.scheduledPostsCount > 0 ? a.scheduledPostsCount + (a.scheduledUntil ? ' (' + a.scheduledUntil + ')' : '') : '0'}</span></div>
          </div>
        </div>` : '';

        const storiesSec = ts ? `<div class="sub-strip sec-stories">
          <div class="sec-head">
            <span>📱 الاستوريهات</span>
            ${storyBadgeHTML(a)}
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
            ${liveStoriesBadgesHTML(a) || `<span style="font-size:12px; color:var(--muted);">لم يُفحص اللايف بعد</span>`}
            ${a.fbStoryCheckedAt ? `<span style="font-size:11px; color:var(--muted);">(${esc(a.fbStoryCheckedAt)})</span>` : ''}
          </div>
          <div style="font-size:12px; color:var(--muted);">جدولة يدوية حتى: <strong style="color:var(--text);">${a.storyScheduledUntil || 'غير محدد'}</strong></div>
        </div>` : '';

        const adsSec = td ? `<div class="sub-strip sec-ads">
          <div class="sec-head">
            <span>💳 الإعلانات الممولة</span>
            ${ac > 0 ? `<span class="badge badge-danger" onclick="event.stopPropagation(); openCampaignsModal('${a.id}');">🚨 ${ac} تنبيه</span>` : `<span class="badge badge-blue">${a.fbActiveCampaigns} حملة نشطة</span>`}
          </div>
          ${fundsStripHTML(a, rep, cur)}
          <div class="acc-kv-grid cols-3">
            <div class="acc-kv"><span class="acc-kv-lbl">${ebAcc && ebAcc.isFunds ? 'Meta Funds' : 'المتبقي للعميل'}</span><span class="acc-kv-val" style="color:${ebAcc && ebAcc.isFunds ? 'var(--ok)' : 'var(--accent)'};">${(ebAcc ? ebAcc.balance : a.currentAdBalance).toLocaleString()}</span></div>
            <div class="acc-kv"><span class="acc-kv-lbl">${ebAcc && ebAcc.isFunds ? 'الميزانية/يوم' : 'الصرف/يوم'}</span><span class="acc-kv-val">${(ebAcc ? ebAcc.daily : a.dailyAdSpend).toLocaleString()}</span></div>
            <div class="acc-kv"><span class="acc-kv-lbl">تاريخ الفصل</span><span class="acc-kv-val" style="font-size:12px;">${ebAcc && ebAcc.daily > 0 && ebAcc.daysLeft !== null ? expectedEndDate(APP_DATA.today, ebAcc.daysLeft) : '—'}</span></div>
            <div class="acc-kv"><span class="acc-kv-lbl">صرف اليوم (ميتا)</span><span class="acc-kv-val">${Number(a.fbAdSpendToday || 0).toLocaleString()} ${esc(cur)}</span></div>
            <div class="acc-kv"><span class="acc-kv-lbl">الميزانية/يوم</span><span class="acc-kv-val">${Number(rep.totalDailyBudget || a.fbDailyBudget || 0).toLocaleString()} ${esc(cur)}</span></div>
            <div class="acc-kv"><span class="acc-kv-lbl">الحالة</span><span class="acc-kv-val" style="font-size:12px;">${esc(rep.accountStatusAr || (a.adAccountId ? 'مربوط' : 'يدوي'))}</span></div>
          </div>
        </div>` : '';

        const finNotesSec = (!IS_READONLY || a.notes) ? `<div class="sub-strip sec-fin">
          ${!IS_READONLY ? `<div class="acc-kv-grid">
            <div class="acc-kv"><span class="acc-kv-lbl">المستحقات</span><span class="acc-kv-val" style="color:#86efac;">${a.moneyForMe.toLocaleString()} ج.م</span></div>
            <div class="acc-kv"><span class="acc-kv-lbl">الالتزامات</span><span class="acc-kv-val" style="color:#fca5a5;">${a.moneyOnMe.toLocaleString()} ج.م</span></div>
          </div>` : ''}
          ${a.notes ? `<div style="font-size:12.5px; color:var(--text); ${!IS_READONLY ? 'border-top:1px solid rgba(148,163,184,0.16); padding-top:6px;' : ''}">🗒️ ${esc(a.notes)}</div>` : ''}
        </div>` : '';

        const dotCls = isDanger ? 'danger' : (isWarn ? 'warn' : 'ok');
        return `<div class="item-card ${stateCls}" style="cursor:pointer;" onclick="openAccountModal('${a.id}','summary')">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <div class="acc-title-wrap" style="flex:1;">${avatarHTML(a)}<span class="status-dot ${dotCls}"></span><strong style="font-size:15.5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(a.name)}</strong></div>
            <div style="display:flex; gap:6px; align-items:center;">${reviewBtnHTML(a, true)} ${accMenuBtnHTML(a.id)}</div>
          </div>
          ${pills.length ? `<div style="display:flex; gap:6px; flex-wrap:wrap;">${pills.join('')}</div>` : ''}
          ${postsSec}
          ${storiesSec}
          ${adsSec}
          ${finNotesSec}
        </div>`;
      }).join('');
    }

    function setTaskListFilter(f, btn) { TASK_FILTER = f; document.querySelectorAll('#taskFilterTabs .seg-btn').forEach(b => b.classList.remove('active')); btn.classList.add('active'); renderAllTasks(); }
    function renderAllTasks() {
      let list = APP_DATA.tasks;
      if (TASK_FILTER === 'open') list = list.filter(t => t.status !== 'تم');
      else if (TASK_FILTER === 'done') list = list.filter(t => t.status === 'تم');
      document.getElementById('allTasksList').innerHTML = list.length ? list.slice(0, 60).map(t => taskRowHTML(t)).join('') : `<div style="color:var(--muted); font-size:13px; text-align:center; padding:14px;">لا توجد مهام في هذا القسم.</div>`;
    }
    function taskRowHTML(t) {
      const label = (t.type === 'نشاط آخر' && t.otherType) ? t.otherType : t.type;
      const cls = t.status === 'تم' ? 'badge-ok' : (t.priority === 'عاجل' ? 'badge-danger' : 'badge-warn');
      const acts = IS_READONLY ? '' : `<div style="display:flex; gap:5px;">${t.status !== 'تم' ? `<button class="btn btn-ok btn-xs" onclick="finishTask('${t.id}')">✔</button>` : ''}<button class="btn btn-danger btn-xs" onclick="removeTask('${t.id}')">🗑️</button></div>`;
      const swAttrs = (!IS_READONLY && t.id) ? ` data-swipe-kind="task" data-swipe-id="${esc(t.id)}" data-swipe-done="${t.status === 'تم' ? '1' : '0'}"` : '';
      return `<div class="action-item swipeable-row"${swAttrs}>
        <div>
          <div style="font-weight:700; font-size:13px;"><span class="badge ${cls}">${esc(t.status)}</span> ${esc(t.accountName)} — <span style="color:var(--accent);">${esc(label)}</span></div>
          <div style="font-size:11.5px; color:var(--muted); margin-top:2px;">${esc(t.details)} (${t.date})</div>
        </div>
        ${acts}
      </div>`;
    }

    function onTaskTypeChange() {
      const v = document.getElementById('tType').value;
      document.getElementById('otherActivityWrap').classList.toggle('hidden', v !== 'نشاط آخر');
      document.getElementById('storyScheduleTaskWrap').classList.toggle('hidden', v !== 'ستوريهات');
    }
    function fillTaskStoryDays(days) { document.getElementById('tStoryUntil').value = addDaysClient(APP_DATA.today, days); document.getElementById('tStatus').value = 'تم'; }
    async function submitTask(e) {
      e.preventDefault();
      const accountName = document.getElementById('tAccount').value; if (!accountName) return;
      const date = document.getElementById('tDate').value || APP_DATA.today;
      const type = document.getElementById('tType').value;
      const storyUntil = type === 'ستوريهات' ? document.getElementById('tStoryUntil').value : '';
      let details = document.getElementById('tDetails').value.trim();
      if (storyUntil && !details.includes(storyUntil)) details += (details ? ' — ' : '') + 'مجدول حتى ' + storyUntil;
      const otherType = type === 'نشاط آخر' ? document.getElementById('tOtherType').value.trim() : '';
      const priority = document.getElementById('tPriority').value;
      const status = document.getElementById('tStatus').value;
      const updPub = document.getElementById('tUpdatePublish').checked;
      const taskPayload = { task_date: date, account_name: accountName, type, other_type: otherType, details, priority, status };
      const acc = APP_DATA.accounts.find(a => a.name === accountName);
      const accUpd = {};
      if (acc) {
        if (updPub) accUpd.last_publish = date;
        if (storyUntil) { accUpd.stories_status = 'تم النشر اليوم'; accUpd.story_scheduled_until = storyUntil; }
      }
      const applyLocalTask = () => {
        APP_DATA.tasks.unshift(normalizeTask(Object.assign({ id: 'local_' + Date.now() }, taskPayload)));
        if (acc && Object.keys(accUpd).length) {
          if (accUpd.last_publish) acc.lastPublish = accUpd.last_publish;
          if (accUpd.story_scheduled_until) { acc.stories = accUpd.stories_status; acc.storyScheduledUntil = accUpd.story_scheduled_until; }
        }
        document.getElementById('taskForm').reset(); document.getElementById('tDate').value = APP_DATA.today; onTaskTypeChange();
        if (typeof saveOfflineSnapshot === 'function') saveOfflineSnapshot();
        renderAll();
        switchTab('today');
      };
      if (!navigator.onLine && typeof enqueueOfflineAction === 'function') {
        applyLocalTask();
        enqueueOfflineAction({ kind: 'insert_task', payload: taskPayload, accId: acc ? acc.id : '', accUpd, label: `مهمة جديدة: ${accountName}` });
        return;
      }
      setLoading(true);
      if (!taskPayload.client_op_id && typeof makeClientOpId === 'function') {
        taskPayload.client_op_id = makeClientOpId() + ':task';
      }
      try {
        const { error } = await sb.from('tasks').insert(taskPayload);
        if (error && !(String(error.code) === '23505' && /client_op_id/i.test(String(error.message || '') + String(error.details || '')))) throw error;
        if (acc && Object.keys(accUpd).length) await sb.from('accounts').update(accUpd).eq('id', acc.id);
        document.getElementById('taskForm').reset(); document.getElementById('tDate').value = APP_DATA.today; onTaskTypeChange();
        await loadAllData(); showToast('✅ تم تسجيل النشاط'); switchTab('today');
      } catch (err) {
        setLoading(false);
        if (typeof isOfflineNetworkError === 'function' && isOfflineNetworkError(err) && typeof enqueueOfflineAction === 'function') {
          applyLocalTask();
          enqueueOfflineAction({ kind: 'insert_task', payload: taskPayload, accId: acc ? acc.id : '', accUpd, label: `مهمة جديدة: ${accountName}` });
        } else { showToast(err.message); }
      }
    }

    // ====== ACCOUNT PROFILE MODAL ======
    function openAccountModal(accId, initialTab, autoOpenQuickTask) {
      const acc = accId ? APP_DATA.accounts.find(a => a.id === accId) : null;
      if (IS_READONLY && !acc) return;
      ACTIVE_ACC_MODAL_ID = accId || '';
      if (acc) startAutoDwellTracker(acc.id);

      document.getElementById('modalAvatarWrap').innerHTML = acc ? avatarHTML(acc) : '';
      document.getElementById('modalTitle').textContent = acc ? acc.name : 'إضافة أكونت جديد';
      document.getElementById('modalReviewBtnWrap').innerHTML = acc ? reviewBtnHTML(acc, false) : '';
      document.getElementById('modalTabSwitchWrap').classList.toggle('hidden', !acc || IS_READONLY);

      if (acc) {
        const rep = acc.fbAdsReport || {};
        const cur = rep.currency || 'EGP';
        const camps = Array.isArray(rep.campaigns) ? rep.campaigns : [];
        const ac = alertCount(acc);
        const tp = isTrackPosts(acc), ts = isTrackStories(acc), td = isTrackAds(acc);
        const canSyncAcc = (acc.pageId && (tp || ts)) || (acc.adAccountId && td) || Boolean(acc.pageId);
        const scopeBadge = trackBadgeHTML(acc);
        const quickLinks = metaQuickLinksHTML(acc);

        document.getElementById('modalSummaryBody').innerHTML = `
          ${(td && ac > 0) ? `<div class="alert-pill" style="margin-bottom:12px;" onclick="closeAccountModal(); openCampaignsModal('${acc.id}');"><span>${ac} تنبيه إعلاني — فتح تقرير الحملات</span><span>Ads</span></div>` : ''}

          <div class="ap-group">
            <div class="ap-group-head"><span>معلومات الحساب</span>${scopeBadge || '<span class="badge badge-ok">Full Track</span>'}</div>
            ${acc.fbFollowers > 0 ? `<div class="ap-row"><span class="ap-row-lbl">Facebook Followers</span><span class="ap-row-val">${acc.fbFollowers.toLocaleString()}</span></div>` : ''}
            ${acc.igUsername ? `<div class="ap-row"><span class="ap-row-lbl">Instagram</span><span class="ap-row-val">@${esc(acc.igUsername)} • ${acc.igFollowers.toLocaleString()}</span></div>` : ''}
            ${(tp && (acc.lastPostLikes > 0 || acc.lastPostComments > 0 || acc.lastPostShares > 0)) ? `<div class="ap-row"><span class="ap-row-lbl">تفاعل آخر بوست</span><span class="ap-row-val">👍 ${acc.lastPostLikes.toLocaleString()}  💬 ${acc.lastPostComments.toLocaleString()}  🔁 ${acc.lastPostShares.toLocaleString()}</span></div>` : ''}
          </div>

          ${tp ? `<div class="ap-group">
            <div class="ap-group-head"><span>Content & Publishing</span><span class="badge ${acc.status === 'متأخر - انشر فوراً' ? 'badge-danger' : (acc.status === 'مطلوب النهاردة' ? 'badge-warn' : 'badge-ok')}">${esc(pubStatusDisplay(acc.status))}</span></div>
            <div class="ap-row"><span class="ap-row-lbl">آخر نشر</span><span class="ap-row-val">${acc.lastPublish || '—'}</span></div>
            <div class="ap-row"><span class="ap-row-lbl">النشر القادم</span><span class="ap-row-val">${acc.nextPublish || '—'}</span></div>
            <div class="ap-row"><span class="ap-row-lbl">المعدل</span><span class="ap-row-val ar">${acc.rateDays > 0 ? 'كل ' + acc.rateDays + ' يوم' : '—'}</span></div>
            <div class="ap-row"><span class="ap-row-lbl">الماتريال المتبقية</span><span class="ap-row-val" style="color:${acc.materialLeft <= 3 ? 'var(--danger)' : 'var(--text)'};">${acc.materialLeft}</span></div>
            <div class="ap-row"><span class="ap-row-lbl">حالة التصوير</span><span class="ap-row-val ar">${esc(acc.shooting || '—')}</span></div>
            <div class="ap-row"><span class="ap-row-lbl">البوستات المجدولة</span><span class="ap-row-val">${acc.scheduledPostsCount > 0 ? acc.scheduledPostsCount + (acc.scheduledUntil ? ' (' + acc.scheduledUntil + ')' : '') : '0'}</span></div>
          </div>` : ''}

          ${ts ? `<div class="ap-group">
            <div class="ap-group-head"><span>Stories</span>${storyBadgeHTML(acc)}</div>
            <div class="ap-row"><span class="ap-row-lbl">الحالة المباشرة</span><span class="ap-row-val ar">${liveStoriesBadgesHTML(acc) || 'لم يُفحص بعد'}${acc.fbStoryCheckedAt ? ' • ' + esc(acc.fbStoryCheckedAt) : ''}</span></div>
            <div class="ap-row"><span class="ap-row-lbl">جدولة يدوية حتى</span><span class="ap-row-val">${acc.storyScheduledUntil || 'غير محدد'}</span></div>
          </div>` : ''}

          ${td ? (() => {
            const eb = getEffectiveBalanceInfo(acc);
            const endTxt = (eb.daily > 0 && eb.daysLeft !== null) ? expectedEndDate(APP_DATA.today, eb.daysLeft) : '—';
            return `<div class="ap-group">
              <div class="ap-group-head"><span>Ads & Balance</span><span class="badge badge-blue">${acc.fbActiveCampaigns} Active</span></div>
              <div class="ap-row"><span class="ap-row-lbl">${eb.isFunds ? 'Meta Funds (الرصيد الفعلي)' : 'رصيد العميل المتبقي'}</span><span class="ap-row-val" style="color:${eb.isFunds ? 'var(--ok)' : 'var(--accent)'};">${Number(eb.balance).toLocaleString()} ${esc(eb.currency)}</span></div>
              <div class="ap-row"><span class="ap-row-lbl">${eb.isFunds ? 'الميزانية اليومية' : 'الصرف اليومي التقديري'}</span><span class="ap-row-val">${Number(eb.daily).toLocaleString()} ${esc(eb.currency)}</span></div>
              <div class="ap-row"><span class="ap-row-lbl">تاريخ النفاد المتوقع</span><span class="ap-row-val">${endTxt}</span></div>
              <div class="ap-row"><span class="ap-row-lbl">صرف اليوم (Meta)</span><span class="ap-row-val">${Number(acc.fbAdSpendToday || 0).toLocaleString()} ${esc(cur)}</span></div>
            </div>`;
          })() : ''}

          ${(!IS_READONLY || acc.notes) ? `<div class="ap-group">
            <div class="ap-group-head"><span>Finance & Notes</span></div>
            ${!IS_READONLY ? `<div class="ap-row"><span class="ap-row-lbl">المستحقات</span><span class="ap-row-val" style="color:var(--ok);">${acc.moneyForMe.toLocaleString()} EGP</span></div>
            <div class="ap-row"><span class="ap-row-lbl">الالتزامات</span><span class="ap-row-val" style="color:var(--danger);">${acc.moneyOnMe.toLocaleString()} EGP</span></div>` : ''}
            ${(() => {
            const _m = (rep && rep._meta) ? rep._meta : {};
            const rd = Number(_m.retainerDay || 0), ra = Number(_m.retainerAmount || 0);
            if (!rd && !ra) return '';
            const dLeft = rd ? daysUntilRetainer(rd) : null;
            return `<div class="ap-row"><span class="ap-row-lbl">تجديد الباقة الشهرية</span><span class="ap-row-val ar">${rd ? ('يوم ' + rd + ' من كل شهر' + (dLeft !== null ? ' (متبقي ' + dLeft + ' يوم)' : '')) : ''}${ra ? (' • ' + ra.toLocaleString() + ' EGP') : ''}</span></div>`;
          })()}
            ${acc.notes ? `<div class="ap-row"><span class="ap-row-lbl">ملاحظات</span><span class="ap-row-val ar">${esc(acc.notes)}</span></div>` : ''}
          </div>` : ''}
          ${(() => {
            const bb = (rep && rep._meta && rep._meta.brandBrain) ? rep._meta.brandBrain : null;
            if (!bb || (!bb.niche && !bb.audience && !bb.tone && !bb.usp && !bb.avoid)) return '';
            return `<div class="ap-group">
              <div class="ap-group-head"><span>🧠 Brand Brain</span><span class="ai-spark-pill">AI Context</span></div>
              ${bb.niche ? `<div class="ap-row"><span class="ap-row-lbl">المجال</span><span class="ap-row-val ar">${esc(bb.niche)}</span></div>` : ''}
              ${bb.audience ? `<div class="ap-row"><span class="ap-row-lbl">الجمهور</span><span class="ap-row-val ar">${esc(bb.audience)}</span></div>` : ''}
              ${bb.tone ? `<div class="ap-row"><span class="ap-row-lbl">نبرة الصوت</span><span class="ap-row-val ar">${esc(bb.tone)}</span></div>` : ''}
              ${bb.usp ? `<div class="ap-row"><span class="ap-row-lbl">المميزات</span><span class="ap-row-val ar">${esc(bb.usp)}</span></div>` : ''}
              ${bb.avoid ? `<div class="ap-row"><span class="ap-row-lbl">ممنوعات</span><span class="ap-row-val ar">${esc(bb.avoid)}</span></div>` : ''}
            </div>`;
          })()}
          ${(() => {
            const logs = (rep && rep._meta && Array.isArray(rep._meta.activityLog)) ? rep._meta.activityLog : [];
            if (!logs.length) return '';
            return `<div class="ap-group">
              <div class="ap-group-head"><span>Activity & Billing Log</span><span class="badge badge-muted">${logs.length}</span></div>
              ${logs.slice(0, 10).map(lg => `<div class="act-log-row">
                <span style="color:var(--text);">${esc(lg.text)}</span>
                <span class="act-log-time">${esc(lg.date)} ${esc(lg.time || '')}</span>
              </div>`).join('')}
            </div>`;
          })()}

          <div class="profile-action-bar">
            ${(td && (acc.adAccountId || camps.length > 0)) ? `<button class="btn btn-blue btn-sm" style="flex:1;" onclick="closeAccountModal(); openCampaignsModal('${acc.id}');">تحليل الحملات (${camps.length})</button>` : ''}
            ${IS_READONLY ? '' : `${canSyncAcc ? `<button class="btn btn-secondary btn-sm" onclick="syncSingleAccount('${acc.id}', 'account')">Meta Sync</button>` : ''}<button class="btn btn-primary btn-sm" onclick="openTimerForAccount('${acc.id}')">Focus Timer</button>${ts ? `<button class="btn btn-purple btn-sm" onclick="openStoryModal('${acc.id}')">Stories</button>` : ''}${td ? `<button class="btn btn-warn btn-sm" onclick="closeAccountModal(); promptRecharge('${acc.id}');">Top-up</button>` : ''}${isNeedsTopupReminder(acc) ? `<button type="button" class="btn btn-ok btn-sm" onclick="copyClientTopupReminder('${acc.id}')">💬 تذكير شحن</button>` : ''}`}
          </div>`;

        const linked = APP_DATA.tasks.filter(t => t.accountName === acc.name);
        document.getElementById('accountTasksList').innerHTML = linked.length ? linked.slice(0, 10).map(t => taskRowHTML(t)).join('') : `<div style="font-size:12px; color:var(--muted);">لا توجد مهام مسجلة.</div>`;
      }

      if (!IS_READONLY) {
        document.getElementById('aId').value = acc ? acc.id : '';
        document.getElementById('aName').value = acc ? acc.name : '';
        document.getElementById('aPageId').value = acc ? acc.pageId : '';
        document.getElementById('aAdAccountId').value = acc ? acc.adAccountId : '';
        document.getElementById('aRate').value = acc ? acc.rateDays : 1;
        document.getElementById('aLastPub').value = acc ? acc.lastPublish : '';
        document.getElementById('aStories').value = acc ? acc.stories : '';
        document.getElementById('aStoryUntil').value = acc ? acc.storyScheduledUntil : '';
        document.getElementById('aShooting').value = acc ? acc.shooting : '';
        document.getElementById('aMaterial').value = acc ? acc.materialLeft : 0;
        document.getElementById('aAdBal').value = acc ? acc.currentAdBalance : 0;
        document.getElementById('aDailySpend').value = acc ? acc.dailyAdSpend : 0;
        document.getElementById('aOrigBal').value = acc ? acc.currentAdBalance : 0;
        document.getElementById('aOrigSpend').value = acc ? acc.dailyAdSpend : 0;
        document.getElementById('aForMe').value = acc ? acc.moneyForMe : 0;
        document.getElementById('aOnMe').value = acc ? acc.moneyOnMe : 0;
        document.getElementById('aNotes').value = acc ? acc.notes : '';
        const _rm = (acc && acc.fbAdsReport && acc.fbAdsReport._meta) ? acc.fbAdsReport._meta : {};
        const elRd = document.getElementById('aRetainerDay'); if (elRd) elRd.value = _rm.retainerDay || '';
        const elRa = document.getElementById('aRetainerAmount'); if (elRa) elRa.value = _rm.retainerAmount || '';
        const _bb = (_rm && _rm.brandBrain && typeof _rm.brandBrain === 'object') ? _rm.brandBrain : {};
        const _setV = (eid, val) => { const x = document.getElementById(eid); if (x) x.value = val || ''; };
        _setV('aBrainNiche', _bb.niche);
        _setV('aBrainAudience', _bb.audience);
        _setV('aBrainTone', _bb.tone);
        _setV('aBrainUsp', _bb.usp);
        _setV('aBrainAvoid', _bb.avoid);
        _setV('aDriveUrl', _rm.driveUrl || '');
        const _compArr = Array.isArray(_rm.competitors) ? _rm.competitors : [];
        _setV('aCompetitors', _compArr.map(c => typeof c === 'string' ? c : (c.name || '')).filter(Boolean).join(', '));
        const elPin = document.getElementById('aIsPinned'); if (elPin) elPin.checked = Boolean(_rm.isPinned);
        const elPau = document.getElementById('aIsPaused'); if (elPau) elPau.checked = Boolean(_rm.isPaused);
        const elCmdBtn = document.getElementById('btnOpenCmdRoomFromModal'); if (elCmdBtn) elCmdBtn.classList.toggle('hidden', !acc);
        document.getElementById('aTrackPosts').checked = acc ? isTrackPosts(acc) : true;
        document.getElementById('aTrackStories').checked = acc ? isTrackStories(acc) : true;
        document.getElementById('aTrackAds').checked = acc ? isTrackAds(acc) : true;
        updateAccountFormVisibility();
        document.getElementById('btnDelAcc').classList.toggle('hidden', !acc);
      }
      setAccountModalTab(!acc ? 'edit' : (initialTab || 'summary'));
      toggleQuickTaskForm(Boolean(acc && !IS_READONLY && autoOpenQuickTask));
      document.getElementById('accountModal').classList.remove('hidden');
      if (acc && !IS_READONLY && autoOpenQuickTask) {
        setTimeout(() => {
          const dt = document.getElementById('qtDetails');
          if (dt) { dt.scrollIntoView({ behavior: 'smooth', block: 'center' }); dt.focus(); }
        }, 120);
      }
    }
    function setAccountModalTab(tab) {
      const isEdit = tab === 'edit' && !IS_READONLY;
      document.getElementById('mTabSummaryBtn').classList.toggle('active', !isEdit);
      document.getElementById('mTabEditBtn').classList.toggle('active', isEdit);
      document.getElementById('mPaneSummary').classList.toggle('hidden', isEdit);
      document.getElementById('accountForm').classList.toggle('hidden', !isEdit);
    }
    function closeAccountModal() { stopAutoDwellTracker(); document.getElementById('accountModal').classList.add('hidden'); }

    async function submitAccount(e) {
      e.preventDefault();
      const id = document.getElementById('aId').value;
      const newBal = Number(document.getElementById('aAdBal').value) || 0;
      const newSpend = Number(document.getElementById('aDailySpend').value) || 0;
      const resetClock = !id || newBal !== Number(document.getElementById('aOrigBal').value) || newSpend !== Number(document.getElementById('aOrigSpend').value);
      const row = {
        name: document.getElementById('aName').value.trim(),
        page_id: document.getElementById('aPageId').value.trim(),
        ad_account_id: document.getElementById('aAdAccountId').value.trim(),
        rate_days: Number(document.getElementById('aRate').value) || 1,
        last_publish: document.getElementById('aLastPub').value || null,
        stories_status: document.getElementById('aStories').value,
        story_scheduled_until: document.getElementById('aStoryUntil').value || null,
        shooting_status: document.getElementById('aShooting').value,
        material_left: Number(document.getElementById('aMaterial').value) || 0,
        daily_ad_spend: newSpend,
        money_for_me: Number(document.getElementById('aForMe').value) || 0,
        money_on_me: Number(document.getElementById('aOnMe').value) || 0,
        notes: document.getElementById('aNotes').value.trim(),
        track_posts: document.getElementById('aTrackPosts').checked,
        track_stories: document.getElementById('aTrackStories').checked,
        track_ads: document.getElementById('aTrackAds').checked
      };
      if (resetClock) { row.ad_balance = newBal; row.ad_balance_date = APP_DATA.today; }
      const rDay = Number((document.getElementById('aRetainerDay') && document.getElementById('aRetainerDay').value) || 0) || 0;
      const rAmt = Number((document.getElementById('aRetainerAmount') && document.getElementById('aRetainerAmount').value) || 0) || 0;
      const existingAcc = id ? APP_DATA.accounts.find(x => x.id === id) : null;
      const existingRep = (existingAcc && existingAcc.fbAdsReport && typeof existingAcc.fbAdsReport === 'object') ? Object.assign({}, existingAcc.fbAdsReport) : {};
      const existingMeta = (existingRep._meta && typeof existingRep._meta === 'object') ? Object.assign({}, existingRep._meta) : {};
      existingMeta.retainerDay = (rDay >= 1 && rDay <= 31) ? rDay : 0;
      existingMeta.retainerAmount = rAmt > 0 ? rAmt : 0;
      const _getV = (eid) => String((document.getElementById(eid) && document.getElementById(eid).value) || '').trim();
      const bbObj = {
        niche: _getV('aBrainNiche'),
        audience: _getV('aBrainAudience'),
        tone: _getV('aBrainTone'),
        usp: _getV('aBrainUsp'),
        avoid: _getV('aBrainAvoid')
      };
      if (bbObj.niche || bbObj.audience || bbObj.tone || bbObj.usp || bbObj.avoid) {
        existingMeta.brandBrain = bbObj;
      } else {
        delete existingMeta.brandBrain;
      }
      const dUrlRaw = _getV('aDriveUrl');
      if (dUrlRaw) {
        const cleanDrive = sanitizeExternalUrl(dUrlRaw);
        if (!cleanDrive) { showToast('⚠️ رابط Drive غير صالح — يجب أن يبدأ بـ https://'); return; }
        existingMeta.driveUrl = cleanDrive;
      } else { delete existingMeta.driveUrl; }
      const compRaw = _getV('aCompetitors');
      const compList = compRaw ? compRaw.split(/[،,]+/).map(x => x.trim()).filter(Boolean).slice(0, 6).map(name => ({ name })) : [];
      if (compList.length) existingMeta.competitors = compList; else delete existingMeta.competitors;
      existingMeta.isPinned = Boolean(document.getElementById('aIsPinned') && document.getElementById('aIsPinned').checked);
      existingMeta.isPaused = Boolean(document.getElementById('aIsPaused') && document.getElementById('aIsPaused').checked);
      existingRep._meta = existingMeta;
      row.fb_ads_report = existingRep;
      setLoading(true);
      try {
        const res = id ? await sb.from('accounts').update(row).eq('id', id) : await sb.from('accounts').insert(row);
        if (res.error) throw res.error;
        closeAccountModal(); await loadAllData(); showToast('✅ تم حفظ التعديلات');
      } catch (err) { setLoading(false); showToast(err.message); }
    }

    function buildUpdatedReportWithLog(acc, type, text) {
      const rep = (acc && acc.fbAdsReport && typeof acc.fbAdsReport === 'object') ? Object.assign({}, acc.fbAdsReport) : {};
      const meta = (rep._meta && typeof rep._meta === 'object') ? Object.assign({}, rep._meta) : {};
      const logs = Array.isArray(meta.activityLog) ? meta.activityLog.slice(0, 39) : [];
      const nowTime = new Date().toTimeString().slice(0, 5);
      logs.unshift({ date: APP_DATA.today, time: nowTime, type, text });
      meta.activityLog = logs;
      rep._meta = meta;
      return rep;
    }
    async function promptRecharge(accId) {
      const acc = APP_DATA.accounts.find(a => a.id === accId); if (!acc) return;
      const val = prompt(`مبلغ الشحن لـ "${acc.name}" (المتبقي الآن: ${acc.currentAdBalance.toLocaleString()} EGP):`);
      if (!val || isNaN(Number(val)) || Number(val) <= 0) return;
      const amt = Number(val);
      const before = Math.max(0, acc.currentAdBalance);
      const after = before + amt;
      setLoading(true);
      try {
        const rep = buildUpdatedReportWithLog(acc, 'topup', `شحن رصيد +${amt.toLocaleString()} EGP (${before.toLocaleString()} ← ${after.toLocaleString()})`);
        rep._meta.lastRechargedAtMs = Date.now();
        const { error } = await sb.from('accounts').update({ ad_balance: after, ad_balance_date: APP_DATA.today, fb_ads_report: rep }).eq('id', accId);
        if (error) throw error;
        await loadAllData(); showToast(`تم شحن +${amt.toLocaleString()} EGP`);
      } catch (err) { setLoading(false); showToast(err.message); }
    }
    async function promptEditDailySpend(accId) {
      const acc = APP_DATA.accounts.find(a => a.id === accId); if (!acc) return;
      const val = prompt(`الصرف اليومي التقديري لـ "${acc.name}":`, acc.dailyAdSpend);
      if (val === null || val.trim() === '' || isNaN(Number(val)) || Number(val) < 0) return;
      const nVal = Number(val);
      setLoading(true);
      try {
        const rep = buildUpdatedReportWithLog(acc, 'spend', `تعديل الصرف اليومي: ${acc.dailyAdSpend.toLocaleString()} ← ${nVal.toLocaleString()} EGP`);
        const { error } = await sb.from('accounts').update({ ad_balance: Math.max(0, acc.currentAdBalance), daily_ad_spend: nVal, ad_balance_date: APP_DATA.today, fb_ads_report: rep }).eq('id', accId);
        if (error) throw error;
        await loadAllData(); showToast('تم تحديث الصرف اليومي');
      } catch (err) { setLoading(false); showToast(err.message); }
    }
    async function markPublished(accId) {
      const acc = APP_DATA.accounts.find(a => a.id === accId); if (!acc) return;
      const newMat = Math.max(0, (acc.materialLeft || 0) - 1);
      const rep = buildUpdatedReportWithLog(acc, 'publish', `تسجيل نشر اليوم (الماتريال المتبقية: ${newMat})`);
      const patch = { last_publish: APP_DATA.today, material_left: newMat, fb_ads_report: rep };
      const applyLocal = () => {
        acc.lastPublish = APP_DATA.today;
        acc.materialLeft = newMat;
        acc.status = 'تمام';
        acc.fbAdsReport = normalizeAdsReport(rep);
        if (typeof saveOfflineSnapshot === 'function') saveOfflineSnapshot();
        renderAll();
      };
      if (!navigator.onLine && typeof enqueueOfflineAction === 'function') {
        applyLocal();
        enqueueOfflineAction({ kind: 'account_patch', accId, patch, label: `تسجيل نشر "${acc.name}"` });
        return;
      }
      setLoading(true);
      try {
        const { error } = await sb.from('accounts').update(patch).eq('id', accId);
        if (error) throw error;
        await loadAllData(); showToast(`تم تسجيل النشر اليوم لـ ${acc.name}`);
      } catch (err) {
        setLoading(false);
        if (typeof isOfflineNetworkError === 'function' && isOfflineNetworkError(err) && typeof enqueueOfflineAction === 'function') {
          applyLocal();
          enqueueOfflineAction({ kind: 'account_patch', accId, patch, label: `تسجيل نشر "${acc.name}"` });
        } else { showToast(err.message); }
      }
    }
    async function quickScheduleStory(accId, days) {
      const acc = APP_DATA.accounts.find(a => a.id === accId); if (!acc) return;
      const targetDate = addDaysClient(APP_DATA.today, Number(days) || 7);
      setLoading(true);
      try {
        const rep = buildUpdatedReportWithLog(acc, 'story', `جدولة ستوريهات حتى ${targetDate} (+${days} أيام)`);
        const { error } = await sb.from('accounts').update({ stories_status: 'مجدول', story_scheduled_until: targetDate, fb_ads_report: rep }).eq('id', accId);
        if (error) throw error;
        await loadAllData(); showToast(`تم جدولة Stories لـ ${acc.name} حتى ${targetDate}`);
      } catch (err) { setLoading(false); showToast(err.message); }
    }
    async function confirmDeleteAccount() {
      const id = document.getElementById('aId').value; if (!confirm('متأكد من حذف الأكونت؟')) return;
      setLoading(true);
      try { const { error } = await sb.from('accounts').delete().eq('id', id); if (error) throw error; closeAccountModal(); await loadAllData(); showToast('🗑️ تم الحذف'); }
      catch (err) { setLoading(false); showToast(err.message); }
    }
    async function finishTask(taskId) {
      const tObj = (APP_DATA.tasks || []).find(x => String(x.id) === String(taskId));
      const applyLocal = () => {
        if (tObj) tObj.status = 'تم';
        if (typeof saveOfflineSnapshot === 'function') saveOfflineSnapshot();
        renderAll();
      };
      if ((!navigator.onLine || String(taskId).startsWith('local_')) && typeof enqueueOfflineAction === 'function') {
        applyLocal();
        if (!String(taskId).startsWith('local_')) enqueueOfflineAction({ kind: 'finish_task', taskId, label: 'إتمام مهمة' });
        else showToast('✔ تم تعليم المهمة محلياً');
        return;
      }
      setLoading(true);
      try { const { error } = await sb.from('tasks').update({ status: 'تم' }).eq('id', taskId); if (error) throw error; if (typeof triggerHaptic === 'function') triggerHaptic(12); await loadAllData(); showToast('✔ تم'); }
      catch (err) {
        setLoading(false);
        if (typeof isOfflineNetworkError === 'function' && isOfflineNetworkError(err) && typeof enqueueOfflineAction === 'function') {
          applyLocal();
          enqueueOfflineAction({ kind: 'finish_task', taskId, label: 'إتمام مهمة' });
        } else { showToast(err.message); }
      }
    }
    async function removeTask(taskId) {
      setLoading(true);
      try { const { error } = await sb.from('tasks').delete().eq('id', taskId); if (error) throw error; await loadAllData(); showToast('🗑️ تم الحذف'); }
      catch (err) { setLoading(false); showToast(err.message); }
    }

    // ====== Settings, Share Link, Archive, CSV ======
    function renderSettings() {
      const s = APP_DATA.settings || {};
      document.getElementById('tokenStatusLabel').textContent = s.fb_access_token ? '✅ محفوظ ومربوط' : '⚠️ غير مضاف';
      document.getElementById('lastSyncLabel').textContent = s.last_fb_sync || 'لم تتم بعد';
      const btEl = document.getElementById('sBurnThreshold');
      if (btEl) btEl.value = (Number(s.burn_alert_threshold) > 0) ? Number(s.burn_alert_threshold) : 50;
      const baseUrl = window.location.origin + window.location.pathname;
      const shInp = document.getElementById('shareLinkInput');
      if (shInp) {
        const _sh = getLastGeneratedShareUrl(); if (_sh) shInp.value = _sh;
        else shInp.value = '';
      }
      const eligible = APP_DATA.tasks.filter(t => t.status === 'تم' && t.date && diffDays(t.date, APP_DATA.today) >= 30).length;
      document.getElementById('archiveEligibleBadge').textContent = eligible + ' جاهز';
      renderTokenExpiryWarning();
      renderAiSettings();
      renderNotificationSettings();
    }

    // ====== V13.0: Morning Summary Modal + Brevo Email + Web Push Subscriptions ======
    function getVapidPublicKey() {
      const cfg = window.APP_CONFIG || {};
      return String(cfg.VAPID_PUBLIC_KEY || '').trim();
    }

    function urlBase64ToUint8Array(base64String) {
      const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
      const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
      const rawData = window.atob(base64);
      const outputArray = new Uint8Array(rawData.length);
      for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
      return outputArray;
    }

    function detectDeviceLabel() {
      const ua = navigator.userAgent || '';
      if (/Android/i.test(ua)) return 'موبايل Android';
      if (/iPhone|iPad|iPod/i.test(ua)) return 'جهاز iOS';
      if (/Windows/i.test(ua)) return 'كمبيوتر Windows';
      if (/Mac/i.test(ua)) return 'جهاز Mac';
      return 'متصفح ويب';
    }

    let LAST_PUSH_STATUS_CHECK_AT = 0;
    function getSwReadyWithTimeout(ms) {
      return Promise.race([
        navigator.serviceWorker.ready,
        new Promise((_, rej) => setTimeout(() => rej(new Error('SW ready timeout')), ms || 3500))
      ]);
    }
    async function renderNotificationSettings(forceCheck) {
      if (IS_READONLY || !CURRENT_USER) return;
      const s = APP_DATA.settings || {};
      const chkPush = document.getElementById('chkMorningPush');
      const chkEm = document.getElementById('chkEmergencyPush');
      if (chkPush) chkPush.checked = s.morning_push_enabled !== false;
      if (chkEm) chkEm.checked = s.emergency_push_enabled !== false;

      const vapidKey = getVapidPublicKey();
      const vapidWarn = document.getElementById('vapidMissingWarn');
      if (vapidWarn) vapidWarn.classList.toggle('hidden', Boolean(vapidKey));

      const settingsTab = document.getElementById('tab-settings');
      const isSettingsVisible = Boolean(settingsTab && !settingsTab.classList.contains('hidden'));
      if (forceCheck || (isSettingsVisible && (Date.now() - LAST_PUSH_STATUS_CHECK_AT) > 45000)) {
        LAST_PUSH_STATUS_CHECK_AT = Date.now();
        await refreshPushDeviceStatus();
      }
    }

    async function refreshPushDeviceStatus() {
      const btn = document.getElementById('btnToggleDevicePush');
      const hint = document.getElementById('pushDeviceStatusHint');
      const badge = document.getElementById('pushDevicesBadge');
      if (!btn || !hint) return;

      let count = 0;
      try {
        const { data, error } = await sb.from('push_subscriptions').select('id,endpoint,device_label').eq('user_id', CURRENT_USER.id);
        if (!error && Array.isArray(data)) count = data.length;
      } catch (e) {}
      if (badge) {
        badge.textContent = count > 0 ? `${count} جهاز مفعّل` : '0 جهاز مفعّل';
        badge.className = count > 0 ? 'badge badge-ok' : 'badge badge-muted';
      }

      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
        btn.disabled = true;
        btn.textContent = '🚫 غير مدعوم على هذا المتصفح';
        hint.textContent = 'حالة هذا الجهاز: المتصفح الحالي لا يدعم إشعارات Web Push (على آيفون يجب تثبيت التطبيق على الشاشة الرئيسية أولاً).';
        return;
      }

      btn.disabled = false;
      try {
        const reg = await getSwReadyWithTimeout(4000);
        const sub = await reg.pushManager.getSubscription();
        if (sub && Notification.permission === 'granted') {
          btn.className = 'btn btn-danger btn-sm';
          btn.textContent = 'Disable Push on Device';
          hint.textContent = `حالة هذا الجهاز: ✅ مفعّل (${detectDeviceLabel()}) — سيصلك إشعار الصبح الساعة 9 وطوارئ الإعلانات.`;
        } else {
          btn.className = 'btn btn-ok btn-sm';
          btn.textContent = 'Enable Push on Device';
          hint.textContent = Notification.permission === 'denied'
            ? 'حالة هذا الجهاز: 🚫 الإشعارات محظورة من إعدادات المتصفح — اسمح بالإشعارات للموقع ثم اضغط تفعيل.'
            : 'حالة هذا الجهاز: غير مفعّل بعد — اضغط تفعيل واسمح بالإشعارات.';
        }
      } catch (e) {
        hint.textContent = 'حالة هذا الجهاز: تعذّر فحص حالة الـ Service Worker.';
      }
    }

    async function saveNotificationPrefs(silentToast) {
      if (IS_READONLY || !CURRENT_USER) return;
      const pushEnabled = Boolean(document.getElementById('chkMorningPush') && document.getElementById('chkMorningPush').checked);
      const emEnabled = Boolean(document.getElementById('chkEmergencyPush') && document.getElementById('chkEmergencyPush').checked);
      if (!silentToast) setLoading(true);
      try {
        await upsertSettings({
          morning_push_enabled: pushEnabled,
          emergency_push_enabled: emEnabled
        });
        APP_DATA.settings = Object.assign({}, APP_DATA.settings, {
          morning_push_enabled: pushEnabled,
          emergency_push_enabled: emEnabled
        });
        renderNotificationSettings();
        showToast('✅ تم حفظ إعدادات الإشعارات');
      } catch (err) {
        const msg = (err && err.message) ? err.message : String(err);
        showToast('خطأ في الحفظ: ' + msg);
      } finally {
        if (!silentToast) setLoading(false);
      }
    }

    async function toggleDevicePush() {
      if (IS_READONLY || !CURRENT_USER) return;
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
        showToast('هذا المتصفح لا يدعم إشعارات Push');
        return;
      }
      setLoading(true, 'Syncing اشتراك إشعارات الجهاز...');
      try {
        const reg = await getSwReadyWithTimeout(4000);
        const existing = await reg.pushManager.getSubscription();
        if (existing) {
          const ep = existing.endpoint;
          try { await existing.unsubscribe(); } catch (e) {}
          await sb.from('push_subscriptions').delete().eq('user_id', CURRENT_USER.id).eq('endpoint', ep);
          await refreshPushDeviceStatus();
          showToast('🔕 تم إيقاف الإشعارات على هذا الجهاز');
          return;
        }

        const vapidKey = getVapidPublicKey();
        if (!vapidKey) {
          showToast('⚠️ أضف VAPID_PUBLIC_KEY داخل config.js أولاً');
          return;
        }

        const perm = await Notification.requestPermission();
        if (perm !== 'granted') {
          await refreshPushDeviceStatus();
          showToast('⚠️ يجب السماح بالإشعارات من المتصفح أولاً');
          return;
        }

        const sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidKey)
        });
        const subJson = sub.toJSON();
        const { error } = await sb.from('push_subscriptions').upsert({
          user_id: CURRENT_USER.id,
          endpoint: subJson.endpoint,
          p256dh: (subJson.keys && subJson.keys.p256dh) || '',
          auth: (subJson.keys && subJson.keys.auth) || '',
          device_label: detectDeviceLabel(),
          user_agent: (navigator.userAgent || '').slice(0, 180),
          updated_at: new Date().toISOString()
        }, { onConflict: 'user_id,endpoint' });
        if (error) throw error;

        await upsertSettings({
          morning_push_enabled: Boolean(document.getElementById('chkMorningPush') ? document.getElementById('chkMorningPush').checked : true),
          emergency_push_enabled: Boolean(document.getElementById('chkEmergencyPush') ? document.getElementById('chkEmergencyPush').checked : true)
        });
        await refreshPushDeviceStatus();
        showToast('🔔 تم تفعيل إشعارات هذا الجهاز بنجاح!');
      } catch (err) {
        const msg = (err && err.message) ? err.message : String(err);
        const hint = msg.includes('push_subscriptions') ? ' — شغّل ملف supabase_update_v9.3.sql في Supabase الأول!' : '';
        showToast('خطأ في تفعيل الإشعارات: ' + msg + hint);
      } finally {
        setLoading(false);
      }
    }

    async function sendLocalTestNotification() {
      if (!('Notification' in window) || !('serviceWorker' in navigator)) {
        showToast('المتصفح لا يدعم الإشعارات');
        return;
      }
      const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
      if (perm !== 'granted') {
        showToast('⚠️ اسمح بالإشعارات في المتصفح أولاً');
        return;
      }
      try {
        const reg = await getSwReadyWithTimeout(4000);
        await reg.showNotification('☀️ إشعار تجريبي — مدير السوشيال V13.0', {
          body: 'مبروك! إشعارات الجهاز شغالة تمام — اضغط هنا لفتح ملخص صباحك.',
          icon: './icon-192.png',
          badge: './icon-192.png',
          dir: 'rtl',
          lang: 'ar',
          tag: 'smm-test',
          data: { target: 'morning', url: './?open=morning' }
        });
        showToast('✅ تم إرسال الإشعار التجريبي الآن');
      } catch (err) {
        showToast('تعذّر إرسال الإشعار التجريبي: ' + err.message);
      }
    }

    function computeMorningDigest() {
      const accs = APP_DATA.accounts || [];
      const adIssues = [], storiesNeed = [], publishNeed = [], lowMaterial = [];

      accs.forEach(a => {
        const tp = isTrackPosts(a), ts = isTrackStories(a), td = isTrackAds(a);
        const rep = a.fbAdsReport || {};
        const cur = rep.currency || 'EGP';
        const als = getAlerts(a);

        if (td) {
          const reasons = [];
          if (als.length) als.slice(0, 2).forEach(al => reasons.push(al.title || al.text));
          else if (a.fbAdIssuesText) reasons.push(a.fbAdIssuesText);
          if (hasFundsBalance(rep)) {
            const fv = Number(rep.fundsBalance);
            const dailyRef = Number(rep.totalDailyBudget || 0) > 0 ? Number(rep.totalDailyBudget) : a.dailyAdSpend;
            if (fv <= getFundsEmptyThreshold(cur) || (dailyRef > 0 && fv <= dailyRef * 2)) {
              if (!reasons.some(r => String(r).includes('Funds'))) reasons.push(`💰 Funds: ${fv.toLocaleString()} ${cur}`);
            }
          } else if (a.dailyAdSpend > 0 && a.adDaysLeft !== null && a.adDaysLeft <= 2) {
            reasons.push(a.adDaysLeft <= 0 ? '💳 رصيد العميل خلص (0 ج.م)' : `💳 رصيد العميل يكفي ${formatDaysAr(a.adDaysLeft)} (${a.currentAdBalance.toLocaleString()} ج.م)`);
          }
          if (reasons.length) adIssues.push({ acc: a, detail: reasons.join(' • ') });
        }

        if (ts && a.stories !== 'متوقف') {
          const stReasons = [];
          if (a.fbLiveStoriesCount === 0) stReasons.push('No Live Story الآن');
          if (!a.storyScheduledUntil) stReasons.push('غير مجدول يدوياً');
          else if (a.storyDaysLeft < 0) stReasons.push(`الجدولة انتهت (${a.storyScheduledUntil})`);
          else if (a.storyDaysLeft === 0) stReasons.push('آخر يوم في الجدولة النهاردة');
          else if (a.storyDaysLeft === 1) stReasons.push('فاضل يوم واحد في الجدولة');
          if (stReasons.length) storiesNeed.push({ acc: a, detail: stReasons.join(' • ') });
        }

        if (tp) {
          if (a.status === 'متأخر - انشر فوراً' || a.status === 'مطلوب النهاردة') {
            publishNeed.push({ acc: a, status: a.status, lastPub: a.lastPublish || '—', material: a.materialLeft });
          }
          if (a.materialLeft <= 3 || a.shooting === 'مطلوب تصوير') {
            lowMaterial.push({ acc: a, material: a.materialLeft, shooting: a.shooting || '—' });
          }
        }
      });

      const openTasks = (APP_DATA.tasks || []).filter(t => t.status !== 'تم');
      const starredSide = IS_READONLY ? [] : (APP_DATA.sideTasks || []).filter(s => !s.isDone && s.isStarred);

      return {
        today: APP_DATA.today,
        lastSync: (APP_DATA.settings && APP_DATA.settings.last_fb_sync) || '',
        tokenExpired: !IS_READONLY && Boolean(APP_DATA.settings && APP_DATA.settings.fb_token_status === 'expired'),
        adIssues, storiesNeed, publishNeed, lowMaterial, openTasks, starredSide
      };
    }

    function openMorningSummaryModal() {
      const d = computeMorningDigest();
      document.getElementById('morningModalSub').textContent = `تاريخ اليوم: ${d.today}${d.lastSync ? ' • آخر مزامنة: ' + d.lastSync : ''}`;

      const parts = [];
      if (d.tokenExpired) {
        parts.push(`<div class="alert-pill" style="margin-bottom:10px;" onclick="closeMorningSummaryModal(); switchTab('settings');"><span>⚠️ انتهت صلاحية Meta Access Token — اضغط لتجديده من الإعدادات</span><span>⚙️ تجديد</span></div>`);
      }

      parts.push(`<div class="stat-box-4" style="margin-bottom:12px;">
        <div><div class="stat-lbl">🚨 الإعلانات</div><div class="stat-val" style="color:${d.adIssues.length ? '#f87171' : '#4ade80'};">${d.adIssues.length}</div></div>
        <div><div class="stat-lbl">📱 الستوري</div><div class="stat-val" style="color:${d.storiesNeed.length ? '#38bdf8' : '#4ade80'};">${d.storiesNeed.length}</div></div>
        <div><div class="stat-lbl">📝 النشر</div><div class="stat-val" style="color:${d.publishNeed.length ? '#fbbf24' : '#4ade80'};">${d.publishNeed.length}</div></div>
        <div><div class="stat-lbl">📌 مهام مفتوحة</div><div class="stat-val" style="color:var(--accent);">${d.openTasks.length}</div></div>
      </div>`);

      if (d.adIssues.length) {
        parts.push(`<div class="morning-sec m-danger">
          <div class="morning-sec-title"><span>🚨 تنبيهات الإعلانات والأرصدة (${d.adIssues.length})</span><button type="button" class="btn btn-secondary btn-xs" onclick="closeMorningSummaryModal(); switchTab('ads');">فتح الإعلانات</button></div>
          ${d.adIssues.map(x => `<div class="morning-row"><span><strong>${esc(x.acc.name)}:</strong> ${esc(x.detail)}</span><button type="button" class="btn btn-blue btn-xs" onclick="closeMorningSummaryModal(); openCampaignsModal('${x.acc.id}');">الحملات</button></div>`).join('')}
        </div>`);
      }

      if (d.storiesNeed.length) {
        parts.push(`<div class="morning-sec m-purple">
          <div class="morning-sec-title"><span>📱 الاستوريهات المطلوبة (${d.storiesNeed.length})</span><button type="button" class="btn btn-secondary btn-xs" onclick="closeMorningSummaryModal(); switchTab('content');">فتح المحتوى</button></div>
          ${d.storiesNeed.map(x => `<div class="morning-row"><span><strong>${esc(x.acc.name)}:</strong> ${esc(x.detail)}</span>${IS_READONLY ? '' : `<button type="button" class="btn btn-purple btn-xs" onclick="closeMorningSummaryModal(); openStoryModal('${x.acc.id}');">ستوري</button>`}</div>`).join('')}
        </div>`);
      }

      if (d.publishNeed.length) {
        parts.push(`<div class="morning-sec m-warn">
          <div class="morning-sec-title"><span>📝 النشر المتأخر والمطلوب اليوم (${d.publishNeed.length})</span></div>
          ${d.publishNeed.map(x => `<div class="morning-row"><span><strong>${esc(x.acc.name)}</strong> — ${esc(x.status)} <span style="color:var(--muted);">(آخر نشر: ${x.lastPub} | ماتريال: ${x.material})</span></span><button type="button" class="btn btn-secondary btn-xs" onclick="closeMorningSummaryModal(); openAccountModal('${x.acc.id}','summary');">فتح</button></div>`).join('')}
        </div>`);
      }

      if (d.lowMaterial.length) {
        parts.push(`<div class="morning-sec m-accent">
          <div class="morning-sec-title"><span>🎬 تنبيه الماتريال والتصوير (${d.lowMaterial.length})</span></div>
          ${d.lowMaterial.map(x => `<div class="morning-row"><span><strong>${esc(x.acc.name)}:</strong> ماتريال ${x.material} — التصوير: ${esc(x.shooting)}</span></div>`).join('')}
        </div>`);
      }

      if (d.starredSide.length || d.openTasks.length) {
        const rows = [];
        d.starredSide.forEach(s => rows.push(`<div class="morning-row"><span>★ <strong>${esc(s.title)}</strong> <span class="badge badge-warn">مهمة جانبية</span></span></div>`));
        d.openTasks.slice(0, 8).forEach(t => rows.push(`<div class="morning-row"><span>• <span class="badge ${t.priority === 'عاجل' ? 'badge-danger' : 'badge-muted'}">${esc(t.priority)}</span> <strong>${esc(t.accountName)}</strong>: ${esc(t.details)}</span></div>`));
        parts.push(`<div class="morning-sec m-accent"><div class="morning-sec-title"><span>📌 المهام المطلوبة اليوم</span></div>${rows.join('')}</div>`);
      }

      if (!d.adIssues.length && !d.storiesNeed.length && !d.publishNeed.length && !d.openTasks.length && !d.starredSide.length) {
        parts.push(`<div class="morning-sec m-accent" style="text-align:center; color:#86efac; font-weight:700; padding:18px;">🎉 كل حساباتك تمام ولا توجد تنبيهات النهاردة!</div>`);
      }

      document.getElementById('morningModalBody').innerHTML = parts.join('');
      document.getElementById('morningSummaryModal').classList.remove('hidden');
    }

    function closeMorningSummaryModal() {
      document.getElementById('morningSummaryModal').classList.add('hidden');
    }

    function copyMorningDigestText() {
      const d = computeMorningDigest();
      const lines = [
        `☀️ *Daily Brief — ${d.today}*`,
        `🚨 إعلانات: ${d.adIssues.length} | 📱 ستوري: ${d.storiesNeed.length} | 📝 نشر: ${d.publishNeed.length} | 📌 مهام: ${d.openTasks.length}`
      ];
      if (d.adIssues.length) {
        lines.push('', '🚨 *تنبيهات الإعلانات والأرصدة:*');
        d.adIssues.forEach(x => lines.push(`• *${x.acc.name}:* ${x.detail}`));
      }
      if (d.storiesNeed.length) {
        lines.push('', '📱 *الاستوريهات المطلوبة:*');
        d.storiesNeed.forEach(x => lines.push(`• *${x.acc.name}:* ${x.detail}`));
      }
      if (d.publishNeed.length) {
        lines.push('', '📝 *النشر المتأخر / اليوم:*');
        d.publishNeed.forEach(x => lines.push(`• *${x.acc.name}:* ${x.status} (آخر نشر: ${x.lastPub})`));
      }
      if (d.starredSide.length) {
        lines.push('', '★ *أهم المهام الجانبية:*');
        d.starredSide.forEach(s => lines.push(`• ${s.title}`));
      }
      if (d.openTasks.length) {
        lines.push('', `📌 *المهام المفتوحة (${d.openTasks.length}):*`);
        d.openTasks.slice(0, 8).forEach(t => lines.push(`• [${t.priority}] *${t.accountName}:* ${t.details}`));
      }
      copyTextSafe(lines.join('\n'), '📋 تم نسخ Daily Brief للواتساب!');
    }
    async function upsertSettings(patch) {
      const { error } = await sb.from('user_settings').upsert({ user_id: CURRENT_USER.id, ...patch, updated_at: new Date().toISOString() });
      if (error) throw error;
    }
    let LAST_GENERATED_SHARE_OBJ = null;
    let SHARE_LINK_GEN_ID = 0;
    function clearLastGeneratedShareUrl() {
      LAST_GENERATED_SHARE_OBJ = null;
      const inp = document.getElementById('shareLinkInput');
      if (inp) inp.value = '';
    }
    function getLastGeneratedShareUrl() {
      const uid = CURRENT_USER ? String(CURRENT_USER.id) : '';
      return (LAST_GENERATED_SHARE_OBJ && LAST_GENERATED_SHARE_OBJ.uid === uid) ? LAST_GENERATED_SHARE_OBJ.url : '';
    }
    async function generateShareLink() {
      // Clear the previous link up front: if generation fails ambiguously
      // (e.g. the server created/revoked links but the response was lost),
      // a stale, possibly-revoked URL must never stay visible or copyable.
      const myGen = ++SHARE_LINK_GEN_ID;
      clearLastGeneratedShareUrl();
      setLoading(true);
      try {
        const baseUrl = window.location.origin + window.location.pathname;
        const rpcRes = await sb.rpc('create_share_link', { p_days: 30, p_scope: 'dashboard' });
        if (myGen !== SHARE_LINK_GEN_ID) return;
        if (rpcRes.error || !rpcRes.data || !rpcRes.data.ok || !rpcRes.data.token) {
          throw new Error((rpcRes.error && rpcRes.error.message) || (rpcRes.data && rpcRes.data.message) || 'تأكد من تشغيل database/supabase_full_schema.sql على Supabase أولاً لتفعيل روابط المشاركة المشفّرة');
        }
        const shareUrl = `${baseUrl}?share=${encodeURIComponent(rpcRes.data.token)}`;
        LAST_GENERATED_SHARE_OBJ = { uid: CURRENT_USER ? String(CURRENT_USER.id) : '', url: shareUrl };
        const inp = document.getElementById('shareLinkInput');
        if (inp) inp.value = shareUrl;
        setLoading(false);
        // A clipboard failure must not be treated as generation failure.
        try { copyTextSafe(shareUrl); } catch (_) {}
        showToast('🔗 تم توليد ونسخ رابط مشاركة مشفّر (صالح 30 يوم — احتفظ به الآن لأنه يُخزّن كـ Hash فقط)');
      } catch (err) {
        if (myGen !== SHARE_LINK_GEN_ID) return;
        clearLastGeneratedShareUrl();
        setLoading(false);
        showToast('⚠️ ' + err.message);
      }
    }
    async function revokeShareLink() {
      if (!confirm('إيقاف جميع روابط القراءة فقط الحالية؟')) return;
      const myGen = ++SHARE_LINK_GEN_ID;
      clearLastGeneratedShareUrl();
      setLoading(true);
      try {
        const rpcRes = await sb.rpc('revoke_share_links');
        if (rpcRes.error) throw rpcRes.error;
        if (myGen !== SHARE_LINK_GEN_ID) return;
        clearLastGeneratedShareUrl();
        await loadAllData();
        showToast('🚫 تم إيقاف جميع روابط المشاركة');
      } catch (err) {
        if (myGen !== SHARE_LINK_GEN_ID) return;
        // Ambiguous failure: links may already be revoked server-side.
        clearLastGeneratedShareUrl();
        setLoading(false);
        showToast(err.message);
      }
    }
    function copyShareLink() {
      const inp = document.getElementById('shareLinkInput');
      const val = inp ? inp.value : '';
      const current = getLastGeneratedShareUrl();
      if (!val || !current || val !== current) {
        clearLastGeneratedShareUrl();
        showToast('اضغط «توليد الرابط» أولاً');
        return;
      }
      copyTextSafe(val);
    }
    async function saveFbToken() {
      const token = document.getElementById('sToken').value.trim(); if (!token) { showToast('الصق الـ Token أولاً'); return; }
      setLoading(true);
      try {
        const prevAlerts = (APP_DATA.settings && APP_DATA.settings.last_emergency_alerts && typeof APP_DATA.settings.last_emergency_alerts === 'object')
          ? Object.assign({}, APP_DATA.settings.last_emergency_alerts) : {};
        const prevMeta = (prevAlerts._meta && typeof prevAlerts._meta === 'object') ? Object.assign({}, prevAlerts._meta) : {};
        prevMeta.token_saved_at = APP_DATA.today;
        prevAlerts._meta = prevMeta;
        try { localStorage.setItem('smm_fb_token_saved_at', APP_DATA.today); } catch (e) {}
        await upsertSettings({ fb_access_token: token, fb_token_status: 'ok', last_sync_error: '', last_emergency_alerts: prevAlerts });
        document.getElementById('sToken').value = '';
        document.getElementById('tokenExpiredBanner').classList.add('hidden');
        await loadAllData(); showToast('✅ تم حفظ الـ Token');
      } catch (err) { setLoading(false); showToast(err.message); }
    }
    async function saveBurnThresholdUI() {
      const num = Number(document.getElementById('sBurnThreshold').value);
      if (isNaN(num) || num <= 0) { showToast('أدخل رقماً صحيحاً أكبر من 0'); return; }
      setLoading(true);
      try { await upsertSettings({ burn_alert_threshold: Math.round(num) }); await loadAllData(); showToast(`✅ تم حفظ حد تنبيه الصرف بدون نتائج (${Math.round(num)})`); }
      catch (err) { setLoading(false); showToast(err.message); }
    }


document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const act = btn.dataset.act;
  if (act === 'snooze-ss') {
    snoozeSilentStopToday(btn.dataset.accId, btn.dataset.campKey);
  } else if (act === 'ai-creative') {
    runAiCreativeRefresh(btn.dataset.accId, btn.dataset.campId || '');
  }
});
