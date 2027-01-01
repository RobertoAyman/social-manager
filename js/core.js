
    let sb = null;
    let CURRENT_USER = null;
    let IS_READONLY = false;
    let SHARE_TOKEN_PARAM = null;
    let AUTH_MODE = 'login';
    let DEFERRED_PROMPT = null;

    let APP_DATA = {
      today: getLocalToday(),
      accounts: [],
      tasks: [],
      sideTasks: [],
      archivedTasks: [],
      settings: { fb_access_token: '', last_fb_sync: '', last_archive_date: '', share_token: '', burn_alert_threshold: 50 }
    };

    let REVIEW_FILTER = 'pending', CONTENT_FILTER = 'all', ADS_FILTER = 'active', ADS_PERIOD = 'today';
    let ACC_SUBTAB = 'list', ACC_FILTER = 'all', TASK_FILTER = 'open';
    let ACTIVE_CAMP_ID = '', CAMP_MODAL_PERIOD = 'today', ACTIVE_ACC_MODAL_ID = '', ACTIVE_STORY_ID = '';
    let WHEEL_SCOPE = 'today', WHEEL_ITEMS = [], WHEEL_ROTATION = 0, WHEEL_SPINNING = false, WHEEL_WINNER = null;
    const WHEEL_COLORS = ['#0f766e','#1d4ed8','#7c3aed','#be185d','#b45309','#047857','#4338ca','#9333ea','#c2410c','#0e7490'];
    const ZERO_DEC_CURRENCIES = { BIF:1, CLP:1, DJF:1, GNF:1, JPY:1, KMF:1, KRW:1, MGA:1, PYG:1, RWF:1, UGX:1, VND:1, VUV:1, XAF:1, XOF:1, XPF:1 };

    // ====== PWA Install ======
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
    }
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault(); DEFERRED_PROMPT = e;
      document.getElementById('btnInstallTop').classList.remove('hidden');
      document.getElementById('btnInstallSettings').classList.remove('hidden');
    });
    async function triggerInstall() {
      if (!DEFERRED_PROMPT) { showToast('التطبيق مثبّت بالفعل أو اضغط قائمة المتصفح ← تثبيت التطبيق'); return; }
      DEFERRED_PROMPT.prompt();
      const { outcome } = await DEFERRED_PROMPT.userChoice;
      if (outcome === 'accepted') {
        showToast('✅ تم تثبيت التطبيق بنجاح!');
        document.getElementById('btnInstallTop').classList.add('hidden');
        document.getElementById('btnInstallSettings').classList.add('hidden');
      }
      DEFERRED_PROMPT = null;
    }

    // ====== Helpers ======
    const BUSINESS_TIMEZONE = 'Africa/Cairo';
    function getLocalToday() {
      try {
        const parts = new Intl.DateTimeFormat('en-CA', {
          timeZone: BUSINESS_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit'
        }).formatToParts(new Date());
        const map = {};
        parts.forEach(p => { map[p.type] = p.value; });
        if (map.year && map.month && map.day) return `${map.year}-${map.month}-${map.day}`;
      } catch (e) {}
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
    function diffDays(fromStr, toStr) {
      if (!fromStr || !toStr) return 0;
      return Math.round((new Date(toStr + 'T00:00:00').getTime() - new Date(fromStr + 'T00:00:00').getTime()) / 86400000);
    }
    function addDaysClient(dateStr, days) {
      const d = new Date((dateStr || APP_DATA.today || getLocalToday()) + 'T00:00:00');
      d.setDate(d.getDate() + Math.round(Number(days) || 0));
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
    function setLoading(show, msg) {
      const el = document.getElementById('loader');
      if (!el) return;
      const txtEl = document.getElementById('loaderText');
      if (msg) {
        const cleanMsg = String(msg).replace(/^[⏳🔄]+\s*/u, '').trim() || 'جاري التحميل...';
        if (txtEl) txtEl.textContent = cleanMsg;
        else el.textContent = cleanMsg;
      }
      el.classList.toggle('hidden', !show);
    }
    let TOAST_TIMER = null;
    function showToast(msg) {
      const t = document.getElementById('toast');
      if (!t) return;
      t.textContent = msg;
      t.classList.remove('hidden');
      t.classList.remove('toast-pop');
      void t.offsetWidth;
      t.classList.add('toast-pop');
      if (TOAST_TIMER) clearTimeout(TOAST_TIMER);
      TOAST_TIMER = setTimeout(() => { t.classList.add('hidden'); t.classList.remove('toast-pop'); }, 4500);
    }
    function esc(s) { return String(s || '').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m])); }
    function fmtNum(n) { const v = Number(n) || 0; if (v >= 1000000) return (v / 1000000).toFixed(1).replace(/\.0$/, '') + 'M'; return v >= 1000 ? (v / 1000).toFixed(1).replace(/\.0$/, '') + 'K' : v.toLocaleString(); }
    function safeDays(v) { return (v !== null && v !== undefined) ? v : 9999; }
    function formatDaysAr(d) { if (d === null || d === undefined) return '—'; if (d <= 0) return 'نفد الرصيد'; if (d < 1) return 'أقل من يوم'; if (d === 1) return 'يوم واحد'; if (d === 2) return 'يومين'; return d + ' يوم'; }
    function expectedEndDate(todayStr, daysLeft) { if (!todayStr || daysLeft === null || daysLeft === undefined) return '—'; if (daysLeft <= 0) return 'نفد الرصيد'; if (daysLeft < 1) return 'اليوم (أقل من يوم)'; return addDaysClient(todayStr, Math.floor(daysLeft)); }
    function isStoryUrgent(a) { return a.storyAutoStatus === 'فاضي - جدول فوراً' || a.storyAutoStatus === 'غير مجدول'; }
    function isStorySoon(a) { return a.storyAutoStatus === 'آخر يوم النهاردة' || a.storyAutoStatus === 'فاضل يوم واحد'; }
    const FUNDS_EMPTY_THRESHOLD = 20;
    function getFundsEmptyThreshold(currency) {
      const c = sanitizeCurrency(currency);
      if (c === 'USD' || c === 'EUR' || c === 'GBP' || c === 'KWD' || c === 'BHD' || c === 'OMR' || c === 'JOD') return 1;
      if (c === 'SAR' || c === 'AED' || c === 'QAR') return 5;
      return FUNDS_EMPTY_THRESHOLD;
    }
    function sanitizeCurrency(cur) {
      const s = String(cur || '').trim().toUpperCase();
      return /^[A-Z]{3}$/.test(s) ? s : 'EGP';
    }
    function sanitizeExternalUrl(rawUrl, opts) {
      const s = String(rawUrl || '').trim();
      if (!s) return '';
      try {
        const u = new URL(s);
        if (u.protocol !== 'https:') return '';
        if (opts && opts.driveOnly) {
          const host = u.hostname.toLowerCase();
          const okHost = host === 'drive.google.com' || host === 'docs.google.com' || host.endsWith('.google.com') || host === '1drv.ms' || host === 'dropbox.com' || host.endsWith('.dropbox.com');
          if (!okHost) return '';
        }
        return u.href;
      } catch (e) { return ''; }
    }
    function isSafeMetaGraphUrl(urlStr) {
      try {
        const u = new URL(String(urlStr || ''));
        return u.protocol === 'https:' && (u.hostname === 'graph.facebook.com' || u.hostname.endsWith('.facebook.com'));
      } catch (e) { return false; }
    }
    function isAccountBlockedFromDelivery(rep) {
      if (!rep || typeof rep !== 'object') return false;
      const st = Number(rep.accountStatusCode || 1);
      const capEmpty = rep.spendCapLeft !== null && rep.spendCapLeft !== undefined && Number(rep.spendCapLeft) <= 0;
      const fundsEmpty = hasFundsBalance(rep) && (rep.hasRealFunds !== false) && Number(rep.fundsBalance) <= getFundsEmptyThreshold(rep.currency);
      return Boolean(st !== 1 || capEmpty || fundsEmpty);
    }
    function getAlerts(a) {
      const rep = a && a.fbAdsReport;
      const raw = (rep && Array.isArray(rep.alerts)) ? rep.alerts : [];
      if (!raw.length) return [];
      const blocked = isAccountBlockedFromDelivery(rep);
      const fundsExist = hasFundsBalance(rep);
      const fundsEmpty = fundsExist && (rep.hasRealFunds !== false) && Number(rep.fundsBalance) <= getFundsEmptyThreshold(rep.currency);
      const capEmpty = rep.spendCapLeft !== null && rep.spendCapLeft !== undefined && Number(rep.spendCapLeft) <= 0;
      const out = [];
      const adIssues = [];
      raw.forEach(al => {
        if (!al) return;
        if (al.code === 'silent_stop') {
          if (blocked) return;
          if (typeof isBrandInRechargeGrace === 'function' && isBrandInRechargeGrace(a)) return;
          if (typeof isSilentStopSnoozedToday === 'function' && isSilentStopSnoozedToday(a.id, al.campId || al.title)) return;
        }
        if (al.code === 'funds_low' && al.level !== 'danger' && (fundsEmpty || blocked)) return;
        if (al.code === 'spend_cap' && al.level !== 'danger' && (capEmpty || blocked || fundsExist)) return;
        if (al.code === 'ad_issue') { adIssues.push(al); return; }
        out.push(al);
      });
      if (adIssues.length === 1) {
        out.push(adIssues[0]);
      } else if (adIssues.length > 1) {
        out.push({
          level: 'danger',
          code: 'ad_issue',
          title: `🚨 ${adIssues.length} إعلانات مرفوضة أو بها مشاكل`,
          detail: adIssues.slice(0, 2).map(x => x.title || x.text).join(' • '),
          text: `🚨 ${adIssues.length} إعلانات مرفوضة أو بها مشاكل — راجع Ads Manager`
        });
      }
      return out;
    }
    function alertCount(a) {
      const rep = a && a.fbAdsReport;
      if (rep && Array.isArray(rep.alerts)) return getAlerts(a).length;
      return a.fbAdIssuesCount || 0;
    }

    function storyBadgeHTML(a) {
      const st = a.storyAutoStatus || 'غير مجدول';
      if (st === 'متوقف') return '<span class="badge badge-muted">Paused</span>';
      if (isStoryUrgent(a)) return `<span class="badge badge-danger">${esc(st)}</span>`;
      if (isStorySoon(a)) return `<span class="badge badge-warn">${esc(st)}</span>`;
      return `<span class="badge badge-ok">${esc(st)}</span>`;
    }
    function liveStoriesBadgesHTML(a) {
      let html = '';
      if (a.fbLiveStoriesCount !== null && a.fbLiveStoriesCount !== undefined) {
        html += a.fbLiveStoriesCount > 0 ? `<span class="badge badge-ok">FB Live (${a.fbLiveStoriesCount})</span>` : `<span class="badge badge-danger">FB Empty</span>`;
      }
      if (a.igLiveStoriesCount !== null && a.igLiveStoriesCount !== undefined) {
        html += a.igLiveStoriesCount > 0 ? ` <span class="badge badge-pink">IG Live (${a.igLiveStoriesCount})</span>` : ` <span class="badge badge-muted">IG Empty</span>`;
      }
      return html;
    }
    function avatarHTML(acc, size) {
      const cls = size === 'sm' ? 'avatar-sm' : (size === 'lg' ? 'avatar-lg' : '');
      const ch = esc((acc && acc.name ? acc.name.trim().charAt(0) : '?').toUpperCase());
      if (acc && acc.profilePic && /^https:\/\//i.test(String(acc.profilePic))) return `<img class="avatar ${cls}" src="${esc(acc.profilePic)}" alt="${esc(acc.name || 'Account')}" onerror="this.outerHTML='<span class=\\'avatar-fallback ${cls}\\'>${ch}</span>'" />`;
      return `<span class="avatar-fallback ${cls}">${ch}</span>`;
    }
    function pubStatusDisplay(st) {
      if (st === 'متأخر - انشر فوراً') return 'Overdue';
      if (st === 'مطلوب النهاردة') return 'Due Today';
      if (st === 'تمام') return 'Active';
      return st || '—';
    }
    function accMenuBtnHTML(accId) {
      return `<button type="button" class="apple-icon-btn sm" onclick="openAccActionMenu(event, '${accId}')" title="خيارات الحساب" aria-label="خيارات"><svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.5" fill="currentColor" stroke="none"/></svg></button>`;
    }
    function reviewBtnHTML(acc, stopProp) {
      if (IS_READONLY) {
        return acc.reviewedToday ? `<span class="badge badge-ok">Checked ${esc(acc.reviewedTime)}</span>` : `<span class="badge badge-muted">Pending</span>`;
      }
      const sp = stopProp ? 'event.stopPropagation();' : '';
      const label = acc.reviewedToday ? (`✓ Checked` + (acc.reviewedTime ? ` ${acc.reviewedTime}` : '')) : 'Check';
      return `<button type="button" class="review-btn ${acc.reviewedToday ? 'done' : ''}" onclick="${sp} toggleReview('${acc.id}')">${label}</button>`;
    }

    // ====== V13.0: Apple Frosted Popover Menus Engine ======
    function closeAllPopovers() {
      const p1 = document.getElementById('topbarPopover');
      const p2 = document.getElementById('accActionPopover');
      if (p1) p1.classList.add('hidden');
      if (p2) p2.classList.add('hidden');
    }

    function positionPopoverNear(popEl, anchorEl) {
      if (!popEl || !anchorEl) return;
      popEl.classList.remove('hidden');
      const rect = anchorEl.getBoundingClientRect();
      const pw = popEl.offsetWidth || 236;
      const ph = popEl.offsetHeight || 220;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      let left = rect.left;
      if (left + pw > vw - 12) left = vw - pw - 12;
      if (left < 12) left = 12;
      let top = rect.bottom + 8;
      if (top + ph > vh - 16) top = Math.max(12, rect.top - ph - 8);
      popEl.style.left = left + 'px';
      popEl.style.top = top + 'px';
    }

    function toggleTopbarMenu(ev) {
      if (ev) ev.stopPropagation();
      const pop = document.getElementById('topbarPopover');
      const accPop = document.getElementById('accActionPopover');
      if (accPop) accPop.classList.add('hidden');
      if (!pop) return;
      if (!pop.classList.contains('hidden')) { pop.classList.add('hidden'); return; }
      positionPopoverNear(pop, ev ? ev.currentTarget : document.getElementById('topbarMenuBtn'));
    }

    function openAccActionMenu(ev, accId) {
      if (ev) ev.stopPropagation();
      const acc = APP_DATA.accounts.find(a => a.id === accId);
      if (!acc) return;
      const topPop = document.getElementById('topbarPopover');
      if (topPop) topPop.classList.add('hidden');
      const pop = document.getElementById('accActionPopover');
      if (!pop) return;

      const tp = isTrackPosts(acc), ts = isTrackStories(acc), td = isTrackAds(acc);
      const rep = acc.fbAdsReport || {};
      const camps = Array.isArray(rep.campaigns) ? rep.campaigns : [];
      const numAct = getMetaNumericActId(acc.adAccountId);
      const pid = String(acc.pageId || '').trim();
      const igUser = String(acc.igUsername || '').trim().replace(/^@+/, '');

      const pinned = typeof isBrandPinned === 'function' && isBrandPinned(acc);
      const paused = typeof isBrandPaused === 'function' && isBrandPaused(acc);
      const items = [
        `<div class="apple-pop-section">${esc(acc.name)}${pinned ? ' • 📌 VIP' : ''}${paused ? ' • ⏸ متوقف' : ''}</div>`,
        `<button type="button" class="apple-pop-item is-accent" onclick="closeAllPopovers(); openBrandCommandRoom('${acc.id}');"><span class="apple-pop-item-left"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/></svg><span>🎯 غرفة عمليات البراند</span></span><span class="apple-pop-sub">Focus</span></button>`,
        `<button type="button" class="apple-pop-item" onclick="closeAllPopovers(); openAccountModal('${acc.id}','summary');"><span class="apple-pop-item-left"><svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M6 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2"/></svg><span>ملف الحساب</span></span><span class="apple-pop-sub">Profile</span></button>`
      ];

      if (td && (acc.adAccountId || camps.length > 0)) {
        items.push(`<button type="button" class="apple-pop-item is-accent" onclick="closeAllPopovers(); openCampaignsModal('${acc.id}');"><span class="apple-pop-item-left"><svg viewBox="0 0 24 24"><path d="M3 3v18h18"/><path d="M7 14l4-4 3 3 5-6"/></svg><span>تقرير الحملات (${camps.length})</span></span><span class="apple-pop-sub">Ads</span></button>`);
      }

      if (!IS_READONLY) {
        items.push(`<button type="button" class="apple-pop-item" onclick="closeAllPopovers(); openTimerForAccount('${acc.id}');"><span class="apple-pop-item-left"><svg viewBox="0 0 24 24"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 1.5M9 2h6"/></svg><span>Focus Timer</span></span><span class="apple-pop-sub">مؤقت</span></button>`);
        if (ts) items.push(`<button type="button" class="apple-pop-item" onclick="closeAllPopovers(); openStoryModal('${acc.id}');"><span class="apple-pop-item-left"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/></svg><span>تحديث Stories</span></span><span class="apple-pop-sub">جدولة</span></button>`);
        if (td) {
          items.push(`<button type="button" class="apple-pop-item" onclick="closeAllPopovers(); promptRecharge('${acc.id}');"><span class="apple-pop-item-left"><svg viewBox="0 0 24 24"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/></svg><span>شحن رصيد الإعلانات</span></span><span class="apple-pop-sub">Top-up</span></button>`);
          items.push(`<button type="button" class="apple-pop-item" onclick="closeAllPopovers(); promptEditDailySpend('${acc.id}');"><span class="apple-pop-item-left"><svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg><span>تعديل الصرف اليومي</span></span><span class="apple-pop-sub">Budget</span></button>`);
        }
        items.push(`<button type="button" class="apple-pop-item" onclick="closeAllPopovers(); openAccountModal('${acc.id}','edit');"><span class="apple-pop-item-left"><svg viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg><span>تعديل بيانات الحساب</span></span><span class="apple-pop-sub">Edit</span></button>`);
        items.push(`<button type="button" class="apple-pop-item" onclick="closeAllPopovers(); toggleBrandPin('${acc.id}');"><span class="apple-pop-item-left"><svg viewBox="0 0 24 24"><path d="M12 2l3 7h7l-5.5 4.5L18.5 21 12 16.5 5.5 21l2-7.5L2 9h7z"/></svg><span>${pinned ? 'إلغاء تثبيت VIP' : '📌 تثبيت كـ VIP'}</span></span><span class="apple-pop-sub">Pin</span></button>`);
        items.push(`<button type="button" class="apple-pop-item" onclick="closeAllPopovers(); toggleBrandPaused('${acc.id}');"><span class="apple-pop-item-left"><svg viewBox="0 0 24 24"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg><span>${paused ? '▶ استئناف البراند' : '⏸ إيقاف مؤقت / أرشفة'}</span></span><span class="apple-pop-sub">${paused ? 'Resume' : 'Pause'}</span></button>`);
      }

      const extLinks = [];
      if (numAct) extLinks.push(`<a class="apple-pop-item" href="https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${encodeURIComponent(numAct)}" target="_blank" rel="noopener noreferrer" onclick="closeAllPopovers()"><span class="apple-pop-item-left"><svg viewBox="0 0 24 24"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg><span>Ads Manager</span></span><span class="apple-pop-sub">Meta</span></a>`);
      if (pid) extLinks.push(`<a class="apple-pop-item" href="https://business.facebook.com/latest/home?asset_id=${encodeURIComponent(pid)}" target="_blank" rel="noopener noreferrer" onclick="closeAllPopovers()"><span class="apple-pop-item-left"><svg viewBox="0 0 24 24"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg><span>Business Suite</span></span><span class="apple-pop-sub">Meta</span></a>`);
      if (pid) extLinks.push(`<a class="apple-pop-item" href="https://www.facebook.com/${encodeURIComponent(pid)}" target="_blank" rel="noopener noreferrer" onclick="closeAllPopovers()"><span class="apple-pop-item-left"><svg viewBox="0 0 24 24"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg><span>Facebook Page</span></span><span class="apple-pop-sub">FB</span></a>`);
      if (igUser) extLinks.push(`<a class="apple-pop-item" href="https://www.instagram.com/${encodeURIComponent(igUser)}/" target="_blank" rel="noopener noreferrer" onclick="closeAllPopovers()"><span class="apple-pop-item-left"><svg viewBox="0 0 24 24"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg><span>Instagram</span></span><span class="apple-pop-sub">@${esc(igUser)}</span></a>`);

      if (extLinks.length) {
        items.push(`<div class="apple-pop-divider"></div><div class="apple-pop-section">روابط ميتا</div>`);
        items.push(...extLinks);
      }

      pop.innerHTML = items.join('');
      positionPopoverNear(pop, ev ? ev.currentTarget : document.body);
    }

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.apple-popover') && !e.target.closest('.apple-icon-btn')) {
        closeAllPopovers();
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeAllPopovers();
    });

    function normalizeFundsDigits(s) {
      const map = { '٠':'0','١':'1','٢':'2','٣':'3','٤':'4','٥':'5','٦':'6','٧':'7','٨':'8','٩':'9','۰':'0','۱':'1','۲':'2','۳':'3','۴':'4','۵':'5','۶':'6','۷':'7','۸':'8','۹':'9','٬':',','٫':'.' };
      return String(s || '').replace(/[٠-٩۰-۹٬٫]/g, ch => map[ch] !== undefined ? map[ch] : ch);
    }

    function parseFundsNumberToken(tok) {
      let raw = String(tok || '')
        .replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069\u061C\uFEFF]/g, '')
        .replace(/\u00A0/g, ' ')
        .trim()
        .replace(/\u2212/g, '-');
      if (!raw) return null;
      // Only explicit leading minus sign is negative (NEVER parentheses, since Meta wraps positive balances in "(EGP 1,500.00)")
      const isNeg = /^-\s*\d/.test(raw);
      let t = raw.replace(/[^\d.,\s]/g, '').replace(/\s+/g, ' ').trim();
      t = t.replace(/^[.,\s]+|[.,\s]+$/g, '');
      if (!t || !/\d/.test(t)) return null;
      t = t.replace(/(?<=\d)\s+(?=\d{3}(?:\D|$))/g, '').replace(/\s+/g, '');
      const lastC = t.lastIndexOf(',');
      const lastD = t.lastIndexOf('.');
      if (lastC >= 0 && lastD >= 0) {
        if (lastC > lastD) t = t.replace(/\./g, '').replace(/,/g, '.');
        else t = t.replace(/,/g, '');
      } else if (lastC >= 0) {
        const parts = t.split(',');
        if (parts.length === 2 && (parts[1].length === 1 || parts[1].length === 2)) t = parts[0] + '.' + parts[1];
        else t = parts.join('');
      } else if ((t.match(/\./g) || []).length > 1) {
        t = t.replace(/\./g, '');
      }
      const num = parseFloat(t);
      if (!isFinite(num)) return null;
      const signed = isNeg ? -Math.abs(num) : num;
      return Math.round(signed * 100) / 100;
    }

    function parseFundingSourceFunds(fundingDetails, isPrepay, currency) {
      const res = { fundsBalance: null, fundingDisplayString: '', fundingType: 0, hasBalanceKeyword: false, confidence: 'none' };
      if (!fundingDetails || typeof fundingDetails !== 'object') return res;
      const raw = String(fundingDetails.display_string || '').trim();
      res.fundingType = Number(fundingDetails.type) || 0;
      res.fundingDisplayString = raw.slice(0, 140);

      const isValidDirect = (v) => (typeof v === 'number' && isFinite(v)) || (typeof v === 'string' && v.trim() !== '' && isFinite(Number(v.trim())));
      if (isValidDirect(fundingDetails.available_balance)) {
        res.fundsBalance = Math.round(Number(fundingDetails.available_balance) * 100) / 100;
        res.hasBalanceKeyword = true;
        res.confidence = 'direct';
        return res;
      }
      if (isPrepay === true && isValidDirect(fundingDetails.balance)) {
        res.fundsBalance = Math.round(Number(fundingDetails.balance) * 100) / 100;
        res.hasBalanceKeyword = true;
        res.confidence = 'direct_prepay';
        return res;
      }
      if (!raw) return res;

      // Strip invisible RTL/LTR BiDi marks, normalize NBSP, convert ONLY Unicode minus (\u2212) to '-'
      const norm = normalizeFundsDigits(raw)
        .replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069\u061C\uFEFF]/g, '')
        .replace(/\u00A0/g, ' ')
        .replace(/\u2212/g, '-');
      const low = norm.toLowerCase();
      const balRe = /(available\s*(?:balance|funds)?|balance|prepaid\s*(?:funds|balance)|funds|credit\s*balance|رصيد|متاح|المتاح|مسبق\s*الدفع|محفظة|أموال|بقيمة)/i;
      const cardLimitRe = /\b(?:card\s*limit|credit\s*limit|spending\s*limit|account\s*limit|threshold)\b|(?:حد\s*البطاقة|حد\s*الصرف|الحد\s*الائتماني)/i;
      const cardRe = /(\*{1,}|•{2,}|·{2,}|xxxx|\bvisa\b|\bmaster\s*card\b|\bamex\b|\bdiscover\b|\bpaypal\b|\bending\b|فيزا|ماستر|بطاقة|تنتهي)/i;
      const allCurPat = '(?:egp|usd|sar|aed|eur|gbp|kwd|qar|bhd|omr|jod|lyd|mad|dzd|tnd|try|ج\\.م|جنيه|ر\\.س|د\\.إ|د\\.ك|[$£€])';
      const hasBal = balRe.test(low);
      res.hasBalanceKeyword = hasBal;

      if (cardLimitRe.test(low) && !hasBal) return res;

      const curCode = currency ? sanitizeCurrency(currency).toLowerCase() : '';
      const curAliasMap = { egp: ['egp', 'ج.م', 'جنيه'], usd: ['usd', '$'], eur: ['eur', '€'], gbp: ['gbp', '£'], sar: ['sar', 'ر.س'], aed: ['aed', 'د.إ'], kwd: ['kwd', 'د.ك'] };
      const curAliases = curCode ? (curAliasMap[curCode] || [curCode]) : [];
      const curAliasEsc = curAliases.map(a => a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
      const acctCurPat = curAliasEsc.length ? '(?:' + curAliasEsc.join('|') + ')' : '';
      const hasAcctCur = acctCurPat ? new RegExp(acctCurPat, 'i').test(low) : false;
      const hasAnyCur = new RegExp(allCurPat, 'i').test(low);

      if (curCode && hasAnyCur && !hasAcctCur) return res;

      const hasCard = cardRe.test(low);
      if (hasCard && !hasBal) return res;
      if (!hasBal && !(isPrepay && (hasAcctCur || (!curCode && hasAnyCur)))) return res;

      let cleaned = norm
        .replace(/(?:\*+|•+|·+|xxxx)\s*\d+/gi, ' ')
        .replace(/(?:ending\s*(?:in)?|تنتهي\s*(?:بـ|ب)?)\s*[\d*•]+/gi, ' ')
        .replace(/\b\d{1,2}\s*\/\s*\d{2,4}\b/g, ' ');
      if (hasBal) {
        const strippedSec = cleaned
          .replace(/\([^)]*(?:coupon|voucher|promo|threshold|card\s*limit|credit\s*limit|spending\s*limit|كوبون|قسيمة|حد\s*الصرف)[^)]*\)/gi, ' ')
          .replace(/(?:,|;|\|)\s*(?:coupon|voucher|promo|threshold|card\s*limit|credit\s*limit|spending\s*limit|كوبون|قسيمة|حد\s*الصرف)[^,;|)]*/gi, ' ')
          .replace(/\b(?:coupon|voucher|promo|threshold|card\s*limit|credit\s*limit|spending\s*limit)\b[^,;|)]*/gi, ' ');
        if (/\d/.test(strippedSec)) cleaned = strippedSec;
      }

      const numPat = '(-?\\d[\\d.,\\s]*\\d|-?\\d)';
      // Currency before number: "-EGP 500" or "(-EGP 500)" -> negative; "(EGP 500)" or " - EGP 500" -> POSITIVE!
      const matchCurBefore = (pat) => {
        const m = cleaned.match(new RegExp('(?:^|[\\s:(])(-)?' + pat + '\\s*' + numPat, 'i'));
        if (!m) return null;
        const sign = m[1] === '-' ? '-' : '';
        const tok = (sign && !String(m[2]).startsWith('-')) ? (sign + m[2]) : m[2];
        return parseFundsNumberToken(tok);
      };
      // Number before currency: "(-50 EGP)" or "-50 ج.م" -> negative; "(500 EGP)" or " - 500 ج.م" -> POSITIVE!
      const matchCurAfter = (pat) => {
        const m = cleaned.match(new RegExp('(?:^|[\\s:(])' + numPat + '\\s*' + pat, 'i'));
        return m ? parseFundsNumberToken(m[1]) : null;
      };

      if (acctCurPat) {
        const v1 = matchCurBefore(acctCurPat);
        if (v1 !== null) { res.fundsBalance = v1; res.confidence = 'exact_currency'; return res; }
        const v2 = matchCurAfter(acctCurPat);
        if (v2 !== null) { res.fundsBalance = v2; res.confidence = 'exact_currency'; return res; }
      }
      if (!curCode) {
        const v3 = matchCurBefore(allCurPat);
        if (v3 !== null) { res.fundsBalance = v3; res.confidence = 'currency'; return res; }
        const v4 = matchCurAfter(allCurPat);
        if (v4 !== null) { res.fundsBalance = v4; res.confidence = 'currency'; return res; }
      }
      const parenMatches = cleaned.match(/\(([^)]+)\)/g) || [];
      for (let pi = 0; pi < parenMatches.length; pi++) {
        const pStr = parenMatches[pi];
        if (new RegExp(allCurPat, 'i').test(pStr) || balRe.test(pStr)) {
          const numM = pStr.match(new RegExp(numPat));
          if (numM) {
            const val = parseFundsNumberToken(numM[0]);
            if (val !== null) { res.fundsBalance = val; res.confidence = 'paren'; return res; }
          }
        }
      }
      const allNums = cleaned.match(new RegExp(numPat, 'g')) || [];
      for (let ni = allNums.length - 1; ni >= 0; ni--) {
        const val = parseFundsNumberToken(allNums[ni]);
        if (val !== null) { res.fundsBalance = val; res.confidence = 'fallback'; return res; }
      }
      return res;
    }

    function normalizeAdsReport(raw) {
      let obj = raw;
      if (typeof raw === 'string' && raw.trim()) { try { obj = JSON.parse(raw); } catch (e) { obj = {}; } }
      if (!obj || typeof obj !== 'object') obj = {};
      const normCur = obj.currency ? sanitizeCurrency(obj.currency) : '';
      let normFunds = (obj.fundsBalance === null || obj.fundsBalance === undefined || obj.fundsBalance === '' || !isFinite(Number(obj.fundsBalance))) ? null : Number(obj.fundsBalance);
      let normAlerts = Array.isArray(obj.alerts) ? obj.alerts : [];
      if (normFunds !== null && normFunds < 0 && obj.fundingDisplayString) {
        const healed = parseFundingSourceFunds({ display_string: String(obj.fundingDisplayString) }, obj.isPrepayAccount === true, normCur || 'EGP');
        if (healed && healed.fundsBalance !== null && healed.fundsBalance >= 0) {
          normFunds = healed.fundsBalance;
          if (normFunds > getFundsEmptyThreshold(normCur || 'EGP')) {
            normAlerts = normAlerts.filter(al => !(al && al.code === 'funds_low' && al.level === 'danger'));
          }
        }
      }
      return Object.assign({}, obj, {
        currency: normCur,
        accountStatusCode: Number(obj.accountStatusCode) || 0,
        accountStatusAr: obj.accountStatusAr ? String(obj.accountStatusAr) : '',
        disableReasonAr: obj.disableReasonAr ? String(obj.disableReasonAr) : '',
        metaBalance: Number(obj.metaBalance) || 0,
        amountSpent: Number(obj.amountSpent) || 0,
        spendCap: Number(obj.spendCap) || 0,
        spendCapLeft: (obj.spendCapLeft === null || obj.spendCapLeft === undefined) ? null : Number(obj.spendCapLeft),
        isPrepayAccount: (obj.isPrepayAccount === true || obj.isPrepayAccount === false) ? obj.isPrepayAccount : null,
        fundsBalance: normFunds,
        hasRealFunds: (obj.hasRealFunds === true || obj.hasRealFunds === false) ? obj.hasRealFunds : null,
        fundingDisplayString: obj.fundingDisplayString ? String(obj.fundingDisplayString) : '',
        fundingType: Number(obj.fundingType) || 0,
        totalDailyBudget: Number(obj.totalDailyBudget) || 0,
        totalLifetimeBudget: Number(obj.totalLifetimeBudget) || 0,
        periods: obj.periods || { today: null, last7d: null, thisMonth: null },
        comparison: (obj.comparison && typeof obj.comparison === 'object') ? obj.comparison : null,
        dailySeries: Array.isArray(obj.dailySeries) ? obj.dailySeries : [],
        pausedSpentCount: Number(obj.pausedSpentCount) || 0,
        campaigns: Array.isArray(obj.campaigns) ? obj.campaigns : [],
        alerts: normAlerts,
        syncStatus: obj.syncStatus || 'complete',
        sectionErrors: Array.isArray(obj.sectionErrors) ? obj.sectionErrors : [],
        syncedAt: obj.syncedAt || '',
        _meta: (obj._meta && typeof obj._meta === 'object') ? obj._meta : {}
      });
    }

    function enrichAccount(raw, todayStr) {
      const rate = parseFloat(raw.rate_days) || 0;
      const lastPub = raw.last_publish ? String(raw.last_publish).slice(0, 10) : '';
      const nextPub = (lastPub && rate > 0) ? addDaysClient(lastPub, rate) : '';
      let status = '';
      if (nextPub) {
        if (nextPub < todayStr) status = 'متأخر - انشر فوراً';
        else if (nextPub === todayStr) status = 'مطلوب النهاردة';
        else status = 'تمام';
      }

      const baseBal = Number(raw.ad_balance) || 0;
      const dailySpend = Number(raw.daily_ad_spend) || 0;
      const balDate = raw.ad_balance_date ? String(raw.ad_balance_date).slice(0, 10) : todayStr;
      let currentBal = baseBal;
      if (dailySpend > 0 && balDate) {
        const elapsed = Math.max(0, diffDays(balDate, todayStr));
        currentBal = Math.max(0, Math.round((baseBal - elapsed * dailySpend) * 100) / 100);
      }
      const adDaysLeft = dailySpend > 0 ? (currentBal <= 0 ? 0 : Math.round((currentBal / dailySpend) * 10) / 10) : null;

      const stories = raw.stories_status || '';
      const until = raw.story_scheduled_until ? String(raw.story_scheduled_until).slice(0, 10) : '';
      const storyDaysLeft = (stories === 'متوقف' || !until) ? null : diffDays(todayStr, until);
      let storyAutoStatus = 'غير مجدول';
      if (stories === 'متوقف') storyAutoStatus = 'متوقف';
      else if (!until) storyAutoStatus = 'غير مجدول';
      else if (storyDaysLeft < 0) storyAutoStatus = 'فاضي - جدول فوراً';
      else if (storyDaysLeft === 0) storyAutoStatus = 'آخر يوم النهاردة';
      else if (storyDaysLeft === 1) storyAutoStatus = 'فاضل يوم واحد';
      else storyAutoStatus = 'متأمن (' + storyDaysLeft + ' يوم)';

      const lastReviewRaw = String(raw.last_review_at || '').trim();
      const reviewedToday = Boolean(lastReviewRaw && lastReviewRaw.slice(0, 10) === todayStr);
      const reviewedTime = reviewedToday && lastReviewRaw.length >= 16 ? lastReviewRaw.slice(11, 16) : '';

      return {
        id: raw.id,
        name: raw.name || '',
        pageId: raw.page_id || '',
        adAccountId: raw.ad_account_id || '',
        profilePic: raw.profile_pic || '',
        rateDays: rate,
        lastPublish: lastPub,
        nextPublish: nextPub,
        status: status,
        stories: stories,
        storyScheduledUntil: until,
        storyDaysLeft: storyDaysLeft,
        storyAutoStatus: storyAutoStatus,
        shooting: raw.shooting_status || '',
        materialLeft: Number(raw.material_left) || 0,
        moneyForMe: Number(raw.money_for_me) || 0,
        moneyOnMe: Number(raw.money_on_me) || 0,
        adBalance: baseBal,
        currentAdBalance: currentBal,
        dailyAdSpend: dailySpend,
        adBalanceDate: balDate,
        adDaysLeft: adDaysLeft,
        notes: raw.notes || '',
        fbFollowers: Number(raw.fb_followers) || 0,
        fbLiveStoriesCount: (raw.fb_live_stories_count === null || raw.fb_live_stories_count === undefined) ? null : Number(raw.fb_live_stories_count),
        fbStoryCheckedAt: raw.fb_story_checked_at || '',
        scheduledPostsCount: Number(raw.scheduled_posts_count) || 0,
        scheduledUntil: raw.scheduled_until ? String(raw.scheduled_until).slice(0, 10) : '',
        lastPostLikes: Number(raw.last_post_likes) || 0,
        lastPostComments: Number(raw.last_post_comments) || 0,
        lastPostShares: Number(raw.last_post_shares) || 0,
        igId: raw.ig_id || '',
        igUsername: raw.ig_username || '',
        igFollowers: Number(raw.ig_followers) || 0,
        igLiveStoriesCount: (raw.ig_live_stories_count === null || raw.ig_live_stories_count === undefined) ? null : Number(raw.ig_live_stories_count),
        igLastPublish: raw.ig_last_publish ? String(raw.ig_last_publish).slice(0, 10) : '',
        fbAdSpendToday: Number(raw.fb_ad_spend_today) || 0,
        fbActiveCampaigns: Number(raw.fb_active_campaigns) || 0,
        fbDailyBudget: Number(raw.fb_daily_budget) || 0,
        fbAdIssuesCount: Number(raw.fb_ad_issues_count) || 0,
        fbAdIssuesText: raw.fb_ad_issues_text || '',
        fbAdsReport: normalizeAdsReport(raw.fb_ads_report),
        lastReview: lastReviewRaw,
        reviewedToday: reviewedToday,
        reviewedTime: reviewedTime,
        trackPosts: raw.track_posts !== false,
        trackStories: raw.track_stories !== false,
        trackAds: raw.track_ads !== false
      };
    }

    // ====== Init & Supabase Auth ======
    function getSupabaseCreds() {
      const cfg = window.APP_CONFIG || {};
      const url = (cfg.SUPABASE_URL && !cfg.SUPABASE_URL.includes('YOUR_PROJECT_ID')) ? cfg.SUPABASE_URL : (localStorage.getItem('SMM_SB_URL') || '');
      const key = (cfg.SUPABASE_ANON_KEY && !cfg.SUPABASE_ANON_KEY.includes('YOUR_SUPABASE_ANON_KEY')) ? cfg.SUPABASE_ANON_KEY : (localStorage.getItem('SMM_SB_KEY') || '');
      return { url: url.trim(), key: key.trim() };
    }
    function isServiceRoleKey(keyStr) {
      const k = String(keyStr || '').trim();
      if (k.startsWith('sb_secret_')) return true;
      const parts = k.split('.');
      if (parts.length === 3) {
        try {
          const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
          if (payload && String(payload.role || '').toLowerCase() === 'service_role') return true;
        } catch (e) {}
      }
      return false;
    }
    function saveTempSupabaseConfig() {
      const rawUrl = document.getElementById('setupUrl').value.trim().replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, '');
      const key = document.getElementById('setupKey').value.trim();
      let validHost = false;
      try {
        const u = new URL(rawUrl);
        validHost = u.protocol === 'https:' && (/^[a-z0-9-]+\.supabase\.co$/i.test(u.hostname) || /^[a-z0-9-]+\.supabase\.in$/i.test(u.hostname));
      } catch (e) {}
      if (!validHost) { showToast('⚠️ يجب أن يكون الرابط https://YOUR_PROJECT.supabase.co'); return; }
      if (key.length < 20) { showToast('⚠️ تأكد من نسخ Supabase Anon Key بشكل صحيح'); return; }
      if (isServiceRoleKey(key)) { showToast('🚨 ممنوع وضع Service Role / Secret Key في المتصفح — استخدم Anon Public Key فقط!'); return; }
      localStorage.setItem('SMM_SB_URL', rawUrl); localStorage.setItem('SMM_SB_KEY', key); location.reload();
    }

    let LAST_DATA_LOADED_AT = 0;
    let PENDING_OPEN_TARGET = '';

    function handleDeepOpenTarget(target) {
      if (!target) return;
      if (target === 'morning') openMorningSummaryModal();
      else if (target === 'eod') openEodRecapModal();
      else if (target === 'weekly') openWeeklyDigestModal();
      else if (target === 'work' && !IS_READONLY) openWorkSessionModal();
      else if (target === 'decay' && !IS_READONLY) openSlowDecayHunterModal();
      else if (target === 'roi' && !IS_READONLY) openTimeRetainerRoiModal();
      else if (target === 'voice' && !IS_READONLY) openVoiceActionModal();
      else if (target === 'ads') switchTab('ads');
      else if (target === 'content') switchTab('content');
      else if (target === 'accounts') switchTab('accounts');
      else if (target === 'settings' && !IS_READONLY) switchTab('settings');
    }

    function hasAnyOpenModal() {
      const ids = ['campaignsModal','accountModal','wheelModal','archiveModal','storyModal','timerModal','timerDoneModal','waBuilderModal','jsonImportModal','morningSummaryModal','metaScannerModal','commandPaletteModal','workSessionModal','weeklyDigestModal','eodRecapModal','aiStudioModal','aiMagicTaskModal','voiceActionModal','timeRoiModal','passwordRecoveryModal','brandCommandRoomModal','batchingModal','seasonsRadarModal','materialAuditModal','metaBreakdownsModal','salesRoasModal','adsSimulatorModal','morningRadioModal','appleActionSheet'];
      return ids.some(id => {
        const el = document.getElementById(id);
        return el && !el.classList.contains('hidden');
      });
    }

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', (ev) => {
        if (ev && ev.data && ev.data.type === 'OPEN_NOTIFICATION_TARGET') {
          handleDeepOpenTarget(ev.data.target);
        }
      });
    }

    window.addEventListener('DOMContentLoaded', async () => {
      loadAccViewMode();
      const creds = getSupabaseCreds();
      if (!creds.url || !creds.key) { document.getElementById('setupScreen').classList.remove('hidden'); return; }
      if (!window.supabase || typeof window.supabase.createClient !== 'function') {
        document.getElementById('setupScreen').classList.remove('hidden');
        showToast('⚠️ تعذّر تحميل مكتبة Supabase — تحقق من الاتصال بالإنترنت وأعد المحاولة');
        return;
      }
      if (typeof pruneExpiredAiCache === 'function') pruneExpiredAiCache();
      sb = window.supabase.createClient(creds.url, creds.key);

      const params = new URLSearchParams(window.location.search);
      SHARE_TOKEN_PARAM = params.get('share');
      PENDING_OPEN_TARGET = String(params.get('open') || '').trim().toLowerCase();

      if (SHARE_TOKEN_PARAM) {
        IS_READONLY = true;
        enterReadOnlyUI();
        await loadAllData();
        if (PENDING_OPEN_TARGET) { handleDeepOpenTarget(PENDING_OPEN_TARGET); PENDING_OPEN_TARGET = ''; }
        return;
      }

      const isRecoveryUrl = String(window.location.hash || '').includes('type=recovery') || params.get('type') === 'recovery';

      sb.auth.onAuthStateChange(async (event, session) => {
        if (IS_READONLY) return;
        if (event === 'PASSWORD_RECOVERY' && session && session.user) {
          CURRENT_USER = session.user;
          showMainApp();
          loadFocusState();
          initWorkSessionState();
          if (!LAST_DATA_LOADED_AT) { await loadAllData(); }
          openPasswordRecoveryModal();
          return;
        }
        // V13.0: Ignore INITIAL_SESSION & silent TOKEN_REFRESHED to prevent double loads or interrupting modals
        if (event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') {
          if (session && session.user) CURRENT_USER = session.user;
          return;
        }
        if (event === 'SIGNED_IN' && session && session.user) {
          const prevUid = CURRENT_USER ? CURRENT_USER.id : '';
          CURRENT_USER = session.user;
          showMainApp();
          loadFocusState();
          if (prevUid !== session.user.id || !LAST_DATA_LOADED_AT) {
            await loadAllData();
            if (PENDING_OPEN_TARGET) { handleDeepOpenTarget(PENDING_OPEN_TARGET); PENDING_OPEN_TARGET = ''; }
          }
        } else if (event === 'SIGNED_OUT' || !session) {
          CURRENT_USER = null;
          LAST_DATA_LOADED_AT = 0;
          document.getElementById('appShell').classList.add('hidden');
          document.getElementById('authScreen').classList.remove('hidden');
        }
      });

      const { data: { session } } = await sb.auth.getSession();
      if (session && session.user) {
        CURRENT_USER = session.user;
        showMainApp();
        loadFocusState();
        initWorkSessionState();
        await loadAllData();
        runBackgroundAutoArchiveIfNeeded();
        if (isRecoveryUrl) {
          openPasswordRecoveryModal();
        } else if (PENDING_OPEN_TARGET) {
          handleDeepOpenTarget(PENDING_OPEN_TARGET); PENDING_OPEN_TARGET = '';
        }
      } else {
        document.getElementById('authScreen').classList.remove('hidden');
      }
    });

    function setAuthMode(mode) {
      AUTH_MODE = mode;
      document.getElementById('modeLoginBtn').classList.toggle('active', mode === 'login');
      document.getElementById('modeSignupBtn').classList.toggle('active', mode === 'signup');
      document.getElementById('authSubmitBtn').textContent = mode === 'login' ? 'دخول' : 'إنشاء حساب جديد';
      document.getElementById('authSubtitle').textContent = mode === 'login' ? 'سجّل دخولك للوصول لمساحة عملك الخاصة' : 'أنشئ حساباً جديداً واحصل على مساحة عمل مستقلة تماماً';
      document.getElementById('authMsg').textContent = '';
      const fpWrap = document.getElementById('forgotPasswordWrap');
      if (fpWrap) fpWrap.classList.toggle('hidden', mode !== 'login');
      const pwInp = document.getElementById('authPassword');
      if (pwInp) pwInp.setAttribute('autocomplete', mode === 'login' ? 'current-password' : 'new-password');
    }
    async function handleAuthSubmit(e) {
      e.preventDefault();
      const email = document.getElementById('authEmail').value.trim();
      const password = document.getElementById('authPassword').value;
      const msgEl = document.getElementById('authMsg'); msgEl.textContent = '';
      setLoading(true);
      try {
        if (AUTH_MODE === 'login') {
          const { error } = await sb.auth.signInWithPassword({ email, password });
          if (error) throw error;
        } else {
          const { data, error } = await sb.auth.signUp({ email, password });
          if (error) throw error;
          if (!data.session) { msgEl.style.color = '#86efac'; msgEl.textContent = '✅ تم إنشاء الحساب! افحص بريدك لتأكيده ثم سجّل الدخول.'; }
        }
      } catch (err) { msgEl.style.color = '#fca5a5'; msgEl.textContent = err.message; }
      finally { setLoading(false); }
    }
    function clearSensitiveLocalState() {
      try {
        const uid = CURRENT_USER && CURRENT_USER.id ? String(CURRENT_USER.id) : '';
        const toRemove = ['smm_gemini_api_key', 'smm_offline_snapshot_v13', 'smm_offline_queue_v13', 'smm_auto_dwell_v1261', 'smm_brand_opened_v132'];
        if (uid) {
          toRemove.push(`smm_offline_snapshot_v14_${uid}`, `smm_offline_queue_v14_${uid}`, `smm_offline_dlq_v14_${uid}`, `smm_offline_dlq_overflow_v14_${uid}`);
        }
        for (let k = localStorage.length - 1; k >= 0; k--) {
          const key = localStorage.key(k);
          if (!key) continue;
          if (toRemove.includes(key) || key.startsWith('smm_ai_cache_') || key.startsWith('smm_offline_snapshot_v14_')) {
            localStorage.removeItem(key);
          }
        }
      } catch (e) {}
      if (typeof clearLastGeneratedShareUrl === 'function') clearLastGeneratedShareUrl();
    }
    async function logout() {
      clearSensitiveLocalState();
      try { if (sb) await sb.auth.signOut(); } catch (e) {}
      location.reload();
    }
    function showMainApp() {
      document.getElementById('authScreen').classList.add('hidden');
      document.getElementById('appShell').classList.remove('hidden');
      document.getElementById('userEmailBadge').textContent = CURRENT_USER ? CURRENT_USER.email : '';
      const pwUserEl = document.getElementById('sPwUserEmail'); if (pwUserEl) pwUserEl.value = CURRENT_USER ? (CURRENT_USER.email || '') : '';
    }
    function enterReadOnlyUI() {
      document.getElementById('authScreen').classList.add('hidden');
      document.getElementById('appShell').classList.remove('hidden');
      document.getElementById('readOnlyBadge').classList.remove('hidden');
      document.getElementById('mainNavBar').classList.add('cols-4');
      document.querySelectorAll('.edit-only').forEach(el => el.classList.add('hidden'));
    }

    // ====== Load Data (V14.2.1: Paginated + Generation Guard + Safe Snapshot) ======
    let LOAD_GEN_ID = 0;

    async function fetchPaginatedCore(table, opts) {
      const pageSize = (opts && opts.pageSize) || 500;
      const maxPages = (opts && opts.maxPages) || 20;
      const buildQuery = () => {
        let q = sb.from(table).select('*');
        if (opts && opts.eq) opts.eq.forEach(pair => { q = q.eq(pair[0], pair[1]); });
        if (opts && opts.orderList) {
          opts.orderList.forEach(o => { q = q.order(o[0], { ascending: Boolean(o[1]) }); });
        }
        return q.order('id', { ascending: true });
      };
      let from = 0, out = [];
      for (let step = 0; step < maxPages; step++) {
        const { data, error } = await buildQuery().range(from, from + pageSize - 1);
        if (error) return { data: null, error, truncated: false };
        if (!data || !data.length) break;
        out = out.concat(data);
        if (data.length < pageSize) break;
        from += pageSize;
      }
      let truncated = false;
      if (out.length >= pageSize * maxPages) {
        // Exactly at the cap may still be complete: probe one extra row
        // instead of falsely flagging (or silently assuming) truncation.
        const probe = await buildQuery().range(pageSize * maxPages, pageSize * maxPages);
        truncated = Boolean(probe.error || (probe.data && probe.data.length));
      }
      return { data: out, error: null, truncated };
    }

    async function loadAllData(silent) {
      const myGen = ++LOAD_GEN_ID;
      const expectedUid = CURRENT_USER ? String(CURRENT_USER.id) : '';
      const useSkeleton = !silent && (!APP_DATA.accounts || !APP_DATA.accounts.length) && typeof showBootSkeleton === 'function';
      if (useSkeleton) showBootSkeleton();
      else if (!silent) setLoading(true);
      try {
        APP_DATA.today = getLocalToday();
        if (!IS_READONLY && navigator.onLine && typeof flushOfflineQueue === 'function') {
          await flushOfflineQueue(true);
        }
        if (myGen !== LOAD_GEN_ID) return;
        let loadComplete = true;
        if (IS_READONLY) {
          const { data, error } = await sb.rpc('get_shared_dashboard', { p_token: SHARE_TOKEN_PARAM });
          if (myGen !== LOAD_GEN_ID) return;
          if (error) throw error;
          if (!data || !data.ok) { showToast(data ? data.message : 'رابط غير صالح'); APP_DATA.accounts = []; APP_DATA.tasks = []; }
          else {
            APP_DATA.accounts = (data.accounts || []).map(a => enrichAccount(a, APP_DATA.today));
            APP_DATA.tasks = (data.tasks || []).map(normalizeTask);
            APP_DATA.settings = { last_fb_sync: data.last_fb_sync || '' };
          }
        } else {
          const [accRes, taskRes, archRes, setRes, sideRes] = await Promise.all([
            fetchPaginatedCore('accounts', { orderList: [['created_at', true]], pageSize: 500, maxPages: 10 }),
            fetchPaginatedCore('tasks', { eq: [['is_archived', false]], orderList: [['task_date', false], ['created_at', false]], pageSize: 500, maxPages: 20 }),
            fetchPaginatedCore('tasks', { eq: [['is_archived', true]], orderList: [['archived_at', false]], pageSize: 500, maxPages: 4 }),
            sb.from('user_settings').select('*').eq('user_id', CURRENT_USER.id).maybeSingle(),
            fetchPaginatedCore('side_tasks', { orderList: [['created_at', false]], pageSize: 500, maxPages: 10 })
          ]);
          if (myGen !== LOAD_GEN_ID || (CURRENT_USER && String(CURRENT_USER.id) !== expectedUid)) return;
          if (accRes.error) throw accRes.error;
          if (taskRes.error) throw taskRes.error;
          // Stage every section first; never commit a mixed generation
          // (fresh accounts/tasks beside stale archived/settings/side).
          const failedSections = [];
          if (archRes.error) { failedSections.push('المهام المؤرشفة'); console.warn('archived tasks load error:', archRes.error.message); }
          if (setRes.error) { failedSections.push('الإعدادات'); console.warn('settings load error:', setRes.error.message); }
          if (sideRes.error) { failedSections.push('المهام الجانبية'); console.warn('side_tasks load error:', sideRes.error.message); }
          const truncatedSections = [];
          if (accRes.truncated) truncatedSections.push('الحسابات');
          if (taskRes.truncated) truncatedSections.push('المهام');
          if (archRes.truncated) truncatedSections.push('المهام المؤرشفة');
          if (sideRes.truncated) truncatedSections.push('المهام الجانبية');
          if (failedSections.length || truncatedSections.length) loadComplete = false;

          const hasPrevData = Boolean(
            (APP_DATA.accounts && APP_DATA.accounts.length) ||
            (APP_DATA.tasks && APP_DATA.tasks.length) ||
            (APP_DATA.archivedTasks && APP_DATA.archivedTasks.length) ||
            (APP_DATA.sideTasks && APP_DATA.sideTasks.length) ||
            (APP_DATA.settings && (APP_DATA.settings.fb_access_token || APP_DATA.settings.last_fb_sync))
          );
          if (failedSections.length && hasPrevData) {
            // Keep the previous consistent generation untouched and do not
            // snapshot; the staged partial result is discarded as a whole.
            APP_DATA._loadIncomplete = { at: Date.now(), failedSections, truncatedSections };
            if (!silent) showToast(`⚠️ تعذّر تحديث (${failedSections.join('، ')}) — يتم عرض آخر نسخة متسقة بدون خلط بيانات قديمة وجديدة`);
            renderAll();
            return;
          }
          APP_DATA.accounts = (accRes.data || []).map(a => enrichAccount(a, APP_DATA.today));
          APP_DATA.tasks = (taskRes.data || []).map(normalizeTask);
          // On a first load a failed section becomes explicitly empty/default
          // rather than retaining whatever happened to be in memory.
          APP_DATA.archivedTasks = archRes.error ? [] : (archRes.data || []).map(normalizeTask);
          APP_DATA.settings = setRes.error
            ? { fb_access_token: '', last_fb_sync: '', last_archive_date: '', share_token: '', burn_alert_threshold: 50 }
            : (setRes.data || { fb_access_token: '', last_fb_sync: '', last_archive_date: '', share_token: '', burn_alert_threshold: 50 });
          APP_DATA.sideTasks = sideRes.error ? [] : (sideRes.data || []).map(s => ({
            id: s.id,
            dueDate: s.due_date ? String(s.due_date).slice(0, 10) : APP_DATA.today,
            title: s.title || '',
            isStarred: Boolean(s.is_starred),
            isDone: Boolean(s.is_done),
            completedAt: s.completed_at ? String(s.completed_at).slice(0, 10) : ''
          }));
          if (loadComplete) {
            delete APP_DATA._loadIncomplete;
          } else {
            APP_DATA._loadIncomplete = { at: Date.now(), failedSections, truncatedSections };
            if (failedSections.length) showToast(`⚠️ تحميل غير مكتمل: تعذّر جلب (${failedSections.join('، ')})`);
            if (truncatedSections.length) showToast(`⚠️ تنبيه: تم اقتطاع سجلات (${truncatedSections.join('، ')}) لتجاوز حد التحميل المبدئي`);
          }
        }
        LAST_DATA_LOADED_AT = Date.now();
        // Snapshot only a complete, single-generation load.
        if (!IS_READONLY && loadComplete && typeof saveOfflineSnapshot === 'function') saveOfflineSnapshot();
        clearAppError();
        renderAll();
      } catch (err) {
        if (myGen !== LOAD_GEN_ID) return;
        const offlineHit = !IS_READONLY && typeof isOfflineNetworkError === 'function' && isOfflineNetworkError(err) && typeof loadOfflineSnapshot === 'function' && loadOfflineSnapshot();
        if (offlineHit) {
          renderAll();
          if (typeof renderOfflinePill === 'function') renderOfflinePill();
          if (!silent) showToast('📡 وضع الأوفلاين: تم تحميل آخر نسخة محفوظة على جهازك');
        } else if (!silent) {
          showToast('خطأ في تحميل البيانات: ' + err.message);
          showAppError('⚠️ فشل تحميل البيانات من Supabase', err);
        }
      } finally {
        if (myGen === LOAD_GEN_ID && !silent) setLoading(false);
      }
    }

    // ====== Restored in V14.2.2 (deleted in V14.2.1, still referenced by UI) ======
    function showAppError(title, errObj) {
      const msg = (errObj && errObj.stack) ? (errObj.message + '\n' + String(errObj.stack).split('\n').slice(0, 3).join('\n'))
        : (errObj && errObj.message ? errObj.message : String(errObj || 'Unknown error'));
      try {
        setLoading(false);
        const tl = document.getElementById('todayLabel');
        if (tl && tl.textContent.indexOf('جاري التحميل') >= 0) tl.textContent = '⚠️ تعذّر تحميل البيانات';
        const box = document.getElementById('appErrorBox');
        const tEl = document.getElementById('appErrorTitle');
        const mEl = document.getElementById('appErrorMsg');
        if (tEl) tEl.textContent = title || '⚠️ حصل خطأ';
        if (mEl) mEl.textContent = msg;
        if (box) box.classList.remove('hidden');
      } catch (e) {}
    }
    function clearAppError() {
      const box = document.getElementById('appErrorBox');
      if (box) box.classList.add('hidden');
    }
    function copyAppError() {
      const mEl = document.getElementById('appErrorMsg');
      const txt = mEl ? mEl.textContent : '';
      if (!txt) return;
      if (typeof copyTextSafe === 'function') copyTextSafe(txt);
      else prompt('انسخ الخطأ:', txt);
    }
    if (!window.__SMM_GLOBAL_ERROR_HANDLERS__) {
      window.__SMM_GLOBAL_ERROR_HANDLERS__ = true;
      window.addEventListener('error', (ev) => {
        showAppError('⚠️ خطأ JavaScript داخل التطبيق', (ev && ev.error) || (ev && ev.message) || 'خطأ غير معروف');
      });
      window.addEventListener('unhandledrejection', (ev) => {
        showAppError('⚠️ خطأ غير معالج في التطبيق', (ev && ev.reason) || 'Unhandled rejection');
      });
    }

    function normalizeTask(t) {
      t = (t && typeof t === 'object') ? t : {};
      return {
        id: t.id,
        date: t.task_date ? String(t.task_date).slice(0, 10) : '',
        accountName: t.account_name || '',
        type: t.type || '',
        otherType: t.other_type || '',
        details: t.details || '',
        priority: t.priority || 'متوسط',
        status: t.status || 'جديد'
      };
    }

    // ====== Instant Daily Review Toggle ======
    async function toggleReview(accId) {
      if (IS_READONLY) return;
      const acc = APP_DATA.accounts.find(a => a.id === accId);
      if (!acc) return;
      const nextState = !acc.reviewedToday;
      const nowTime = new Date().toTimeString().slice(0, 5);
      const val = nextState ? (APP_DATA.today + ' ' + nowTime) : '';

      acc.reviewedToday = nextState;
      acc.reviewedTime = nextState ? nowTime : '';
      acc.lastReview = val;
      renderAll();
      const accModalEl = document.getElementById('accountModal');
      const accReviewWrap = document.getElementById('modalReviewBtnWrap');
      if (ACTIVE_ACC_MODAL_ID === accId && accModalEl && accReviewWrap && !accModalEl.classList.contains('hidden')) {
        accReviewWrap.innerHTML = reviewBtnHTML(acc, false);
      }
      const campModalEl = document.getElementById('campaignsModal');
      const campReviewWrap = document.getElementById('campModalReviewWrap');
      if (ACTIVE_CAMP_ID === accId && campModalEl && campReviewWrap && !campModalEl.classList.contains('hidden')) {
        campReviewWrap.innerHTML = reviewBtnHTML(acc, false);
      }
      if (typeof triggerHaptic === 'function') triggerHaptic(nextState ? [10, 30, 14] : 8);
      showToast(nextState ? `✅ تمت مراجعة "${acc.name}" اليوم` : `↩️ تم إلغاء مراجعة "${acc.name}"`);
      if (nextState) {
        if (typeof scheduleAutoWheelAfterReview === 'function') scheduleAutoWheelAfterReview();
      } else if (typeof AUTO_WHEEL_TIMEOUT !== 'undefined' && AUTO_WHEEL_TIMEOUT) {
        clearTimeout(AUTO_WHEEL_TIMEOUT);
        AUTO_WHEEL_TIMEOUT = null;
      }

      if (!navigator.onLine && typeof enqueueOfflineAction === 'function') {
        enqueueOfflineAction({ kind: 'review', accId, val, label: `مراجعة "${acc.name}"` });
        return;
      }
      try {
        const { error } = await sb.from('accounts').update({ last_review_at: val }).eq('id', accId);
        if (error) throw error;
      } catch (err) {
        if (typeof isOfflineNetworkError === 'function' && isOfflineNetworkError(err) && typeof enqueueOfflineAction === 'function') {
          enqueueOfflineAction({ kind: 'review', accId, val, label: `مراجعة "${acc.name}"` });
        } else {
          showToast('خطأ في حفظ المراجعة: ' + err.message);
        }
      }
    }

    async function confirmResetReviews() {
      if (IS_READONLY || !CURRENT_USER) return;
      if (!confirm('تصفير حالة المراجعة اليومية لجميع الأكونتات؟')) return;
      setLoading(true);
      try {
        const { error } = await sb.from('accounts').update({ last_review_at: '' }).eq('user_id', CURRENT_USER.id);
        if (error) throw error;
        await loadAllData();
        showToast('🔄 تم تصفير مراجعات اليوم');
      } catch (err) { setLoading(false); showToast(err.message); }
    }

    // ====== Navigation ======
    function triggerPaneEnter(el) {
      if (!el) return;
      el.classList.remove('v13-pane-enter');
      void el.offsetWidth;
      el.classList.add('v13-pane-enter');
    }
    function switchTab(tabId) {
      ['today', 'content', 'ads', 'accounts', 'settings'].forEach(id => {
        const el = document.getElementById('tab-' + id);
        if (el) {
          const isTarget = id === tabId;
          el.classList.toggle('hidden', !isTarget);
          if (isTarget) triggerPaneEnter(el);
        }
      });
      document.querySelectorAll('.nav-btn').forEach(b => { const on = b.dataset.tab === tabId; b.classList.toggle('active', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
      window.scrollTo({ top: 0, behavior: 'smooth' });
      if (typeof refreshAllSlidingPills === 'function') requestAnimationFrame(refreshAllSlidingPills);
    }
    let TODAY_SUBTAB = 'radar';
    let TASKS_HUB_TAB = 'account';

    function setTodaySubTab(sub) {
      TODAY_SUBTAB = sub || 'radar';
      document.querySelectorAll('#todaySubTabs .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.tsub === TODAY_SUBTAB));
      ['radar', 'priority', 'check', 'tasks'].forEach(k => {
        const el = document.getElementById('today-pane-' + k);
        if (el) {
          const isTarget = k === TODAY_SUBTAB;
          el.classList.toggle('hidden', !isTarget);
          if (isTarget) triggerPaneEnter(el);
        }
      });
      if (typeof refreshAllSlidingPills === 'function') requestAnimationFrame(refreshAllSlidingPills);
    }
    function setTasksHubTab(tab) {
      TASKS_HUB_TAB = (tab === 'side') ? 'side' : 'account';
      document.querySelectorAll('#tasksHubSubTabs .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.tk === TASKS_HUB_TAB));
      const accPane = document.getElementById('sub-acc-tasks');
      const sidePane = document.getElementById('sub-acc-side-tasks');
      if (accPane) { accPane.classList.toggle('hidden', TASKS_HUB_TAB !== 'account'); if (TASKS_HUB_TAB === 'account') triggerPaneEnter(accPane); }
      if (sidePane) { sidePane.classList.toggle('hidden', TASKS_HUB_TAB !== 'side'); if (TASKS_HUB_TAB === 'side') triggerPaneEnter(sidePane); }
      if (typeof refreshAllSlidingPills === 'function') requestAnimationFrame(refreshAllSlidingPills);
    }
    function toggleAddTaskCard(forceState) {
      const box = document.getElementById('sub-acc-add-task');
      if (!box) return;
      const show = (typeof forceState === 'boolean') ? forceState : box.classList.contains('hidden');
      box.classList.toggle('hidden', !show);
      if (show) box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    function openAddTaskTab() {
      switchTab('today');
      setTodaySubTab('tasks');
      toggleAddTaskCard(true);
    }
    function setAccSubTab(sub) {
      if (sub === 'tasks') { switchTab('today'); setTodaySubTab('tasks'); setTasksHubTab('account'); }
      else if (sub === 'side-tasks') { switchTab('today'); setTodaySubTab('tasks'); setTasksHubTab('side'); }
      else if (sub === 'add-task') { openAddTaskTab(); }
      else { switchTab('accounts'); }
    }


    function renderAll() {
      const lastSyncTop = (APP_DATA.settings && APP_DATA.settings.last_fb_sync) ? (' • آخر مزامنة: ' + APP_DATA.settings.last_fb_sync) : '';
      document.getElementById('todayLabel').textContent = 'تاريخ اليوم: ' + APP_DATA.today + lastSyncTop;
      const isTokExp = !IS_READONLY && Boolean(APP_DATA.settings && APP_DATA.settings.fb_token_status === 'expired');
      const topPill = document.getElementById('topTokenExpiredPill');
      if (topPill) topPill.classList.toggle('hidden', !isTokExp);
      const expBan = document.getElementById('tokenExpiredBanner');
      if (expBan && !IS_READONLY) expBan.classList.toggle('hidden', !isTokExp);
      const td = document.getElementById('tDate'); if (td && !td.value) td.value = APP_DATA.today;
      renderKPIs(); renderCriticalAlertsBanner(); renderAiDailyBriefCard(); renderRadarMatrix(); renderDailyReviewCard(); renderPriorityList(); renderHomeOpenTasks();
      if (typeof renderSeasonsRadarBanner === 'function') renderSeasonsRadarBanner();
      if (typeof renderAiCopilotCard === 'function') renderAiCopilotCard();
      if (typeof renderMaterialAuditNudge === 'function') renderMaterialAuditNudge();
      if (typeof updateDynamicIsland === 'function') updateDynamicIsland();
      if (typeof refreshOpenPhase2Views === 'function') refreshOpenPhase2Views();
      renderContentHub(); renderAdsDashboard(); renderAccounts(); renderAllTasks();
      renderSideTasks();
      if (!IS_READONLY) syncWheelPrefCheckboxes();
      if (typeof FOCUS_STATE !== 'undefined' && FOCUS_STATE && FOCUS_STATE.active && !FOCUS_STATE.minimized) renderFocusFullScreenMeta(true);
      if (!IS_READONLY) {
        const sel = document.getElementById('tAccount');
        if (sel) sel.innerHTML = APP_DATA.accounts.length ? APP_DATA.accounts.map(a => `<option value="${esc(a.name)}">${esc(a.name)}</option>`).join('') : `<option value="">— أضف أكونت الأول —</option>`;
        renderSettings();
      }
    }


    // V13.0: Auth Security UX — Eye Toggle, Forgot Password, Recovery & Change Password
    // ============================================================
    function togglePasswordVisibility(inputId, btnEl) {
      const inp = document.getElementById(inputId);
      if (!inp) return;
      const isHidden = inp.type === 'password';
      inp.type = isHidden ? 'text' : 'password';
      if (btnEl) btnEl.classList.toggle('is-shown', isHidden);
    }

    function resetPasswordVisibility(inputId) {
      const inp = document.getElementById(inputId);
      if (!inp) return;
      inp.type = 'password';
      const wrap = inp.closest('.pw-input-wrap');
      const btn = wrap ? wrap.querySelector('.pw-toggle-btn') : null;
      if (btn) btn.classList.remove('is-shown');
    }

    async function handleForgotPassword() {
      const emailEl = document.getElementById('authEmail');
      const msgEl = document.getElementById('authMsg');
      const email = emailEl ? emailEl.value.trim() : '';
      if (!email) {
        if (msgEl) {
          msgEl.style.color = '#fbbf24';
          msgEl.textContent = '⚠️ اكتب بريدك الإلكتروني أولاً ثم اضغط «نسيت كلمة المرور؟»';
        }
        if (emailEl) emailEl.focus();
        return;
      }
      if (msgEl) msgEl.textContent = '';
      setLoading(true, 'جاري إرسال رابط استعادة كلمة المرور...');
      try {
        const redirectUrl = window.location.origin + window.location.pathname;
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: redirectUrl });
        if (error) throw error;
        if (msgEl) {
          msgEl.style.color = '#86efac';
          msgEl.textContent = `✅ تم إرسال رابط استعادة كلمة المرور إلى ${email} — افتح بريدك واضغط على الرابط لتعيين كلمة مرور جديدة.`;
        }
      } catch (err) {
        if (msgEl) {
          msgEl.style.color = '#fca5a5';
          msgEl.textContent = '❌ تعذّر الإرسال: ' + err.message;
        }
      } finally {
        setLoading(false);
      }
    }

    function openPasswordRecoveryModal() {
      if (IS_READONLY) return;
      const m = document.getElementById('passwordRecoveryModal');
      if (!m) return;
      const p1 = document.getElementById('recNewPassword');
      const p2 = document.getElementById('recConfirmPassword');
      const msg = document.getElementById('recPwMsg');
      if (p1) p1.value = '';
      if (p2) p2.value = '';
      if (msg) msg.textContent = '';
      resetPasswordVisibility('recNewPassword');
      resetPasswordVisibility('recConfirmPassword');
      m.classList.remove('hidden');
      if (p1) setTimeout(() => p1.focus(), 60);
    }

    function closePasswordRecoveryModal() {
      const m = document.getElementById('passwordRecoveryModal');
      if (m) m.classList.add('hidden');
      if (window.location.hash && window.location.hash.includes('type=recovery')) {
        try { history.replaceState(null, '', window.location.pathname + window.location.search); } catch (e) {}
      }
    }

    async function handleRecoveryPasswordSubmit(e) {
      e.preventDefault();
      const p1 = (document.getElementById('recNewPassword') || {}).value || '';
      const p2 = (document.getElementById('recConfirmPassword') || {}).value || '';
      const msg = document.getElementById('recPwMsg');
      if (msg) msg.textContent = '';
      if (p1.length < 6) {
        if (msg) { msg.style.color = '#fca5a5'; msg.textContent = 'كلمة المرور يجب أن تكون 6 أحرف على الأقل.'; }
        return;
      }
      if (p1 !== p2) {
        if (msg) { msg.style.color = '#fca5a5'; msg.textContent = 'كلمتا المرور غير متطابقتين.'; }
        return;
      }
      setLoading(true, 'جاري حفظ كلمة المرور الجديدة...');
      try {
        const { error } = await sb.auth.updateUser({ password: p1 });
        if (error) throw error;
        closePasswordRecoveryModal();
        showToast('✅ تم تحديث كلمة المرور بنجاح!');
      } catch (err) {
        if (msg) { msg.style.color = '#fca5a5'; msg.textContent = '❌ ' + err.message; }
      } finally {
        setLoading(false);
      }
    }

    async function handleChangePasswordFromSettings(e) {
      if (e) e.preventDefault();
      if (IS_READONLY) return;
      const inp1 = document.getElementById('sNewPassword');
      const inp2 = document.getElementById('sConfirmPassword');
      const msg = document.getElementById('sPwMsg');
      const p1 = inp1 ? inp1.value : '';
      const p2 = inp2 ? inp2.value : '';
      if (msg) msg.textContent = '';
      if (p1.length < 6) {
        if (msg) { msg.style.color = '#fca5a5'; msg.textContent = '6 أحرف على الأقل.'; }
        return;
      }
      if (p1 !== p2) {
        if (msg) { msg.style.color = '#fca5a5'; msg.textContent = 'كلمتا المرور غير متطابقتين.'; }
        return;
      }
      setLoading(true, 'جاري تحديث كلمة المرور...');
      try {
        const { error } = await sb.auth.updateUser({ password: p1 });
        if (error) throw error;
        if (inp1) inp1.value = '';
        if (inp2) inp2.value = '';
        resetPasswordVisibility('sNewPassword');
        resetPasswordVisibility('sConfirmPassword');
        if (msg) { msg.style.color = '#86efac'; msg.textContent = '✅ تم تغيير كلمة المرور بنجاح'; }
        showToast('🔐 تم تحديث كلمة المرور بنجاح!');
      } catch (err) {
        if (msg) { msg.style.color = '#fca5a5'; msg.textContent = '❌ ' + err.message; }
        showToast('❌ ' + err.message);
      } finally {
        setLoading(false);
      }
    }

  

// P1-5: Safe Midnight Rollover Watcher (Africa/Cairo — works in Read-only too, never interrupts open modals)
let PENDING_MIDNIGHT_REFRESH = false;
function checkMidnightRollover() {
  try {
    if (!APP_DATA || !APP_DATA.today) return;
    const nowDay = getLocalToday();
    if (nowDay && nowDay !== APP_DATA.today) {
      if (typeof hasAnyOpenModal === 'function' && hasAnyOpenModal()) {
        PENDING_MIDNIGHT_REFRESH = true;
        return;
      }
      PENDING_MIDNIGHT_REFRESH = false;
      APP_DATA.today = nowDay;
      if (typeof loadAllData === 'function' && (CURRENT_USER || IS_READONLY)) loadAllData(true);
    } else if (PENDING_MIDNIGHT_REFRESH && !(typeof hasAnyOpenModal === 'function' && hasAnyOpenModal())) {
      PENDING_MIDNIGHT_REFRESH = false;
      APP_DATA.today = nowDay;
      if (typeof loadAllData === 'function' && (CURRENT_USER || IS_READONLY)) loadAllData(true);
    }
  } catch (e) {}
}
setInterval(() => { if (!document.hidden) checkMidnightRollover(); }, 60000);
