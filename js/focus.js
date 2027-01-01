    // ====== Archive, CSV, Backup ======
    async function runArchiveNow(minDays) {
      if (!confirm(minDays === 0 ? 'أرشفة كل المهام المكتملة؟' : 'أرشفة المهام المكتملة (+30 يوم)؟')) return;
      const targets = APP_DATA.tasks.filter(t => t.status === 'تم' && (minDays === 0 || (t.date && diffDays(t.date, APP_DATA.today) >= minDays)));
      if (!targets.length) { showToast('لا توجد مهام مطابقة للأرشفة'); return; }
      setLoading(true);
      try {
        const ids = targets.map(t => t.id);
        const { error } = await sb.from('tasks').update({ is_archived: true, archived_at: APP_DATA.today }).in('id', ids);
        if (error) throw error;
        await upsertSettings({ last_archive_date: APP_DATA.today + ' ' + new Date().toTimeString().slice(0, 5) });
        await loadAllData(); showToast(`🗄️ تم أرشفة ${ids.length} مهمة`);
      } catch (err) { setLoading(false); showToast(err.message); }
    }
    function openArchiveModal() {
      const list = APP_DATA.archivedTasks || [];
      document.getElementById('archiveListContainer').innerHTML = list.map(t => `<div class="action-item"><div><strong>${esc(t.accountName)}</strong> — ${esc(t.type)}<div style="font-size:12px; color:var(--muted);">${esc(t.details)} (${t.date})</div></div></div>`).join('') || '<div style="color:var(--muted); text-align:center;">لا توجد مهام مؤرشفة.</div>';
      document.getElementById('archiveModal').classList.remove('hidden');
    }
    function closeArchiveModal() { document.getElementById('archiveModal').classList.add('hidden'); }

    function parseCSV(text) {
      const rows = []; let row = [], cur = '', inQ = false;
      for (let i = 0; i < text.length; i++) {
        const c = text[i], n = text[i + 1];
        if (inQ) { if (c === '"' && n === '"') { cur += '"'; i++; } else if (c === '"') inQ = false; else cur += c; }
        else {
          if (c === '"') inQ = true;
          else if (c === ',') { row.push(cur.trim()); cur = ''; }
          else if (c === '\n' || c === '\r') { if (c === '\r' && n === '\n') i++; row.push(cur.trim()); if (row.some(x => x !== '')) rows.push(row); row = []; cur = ''; }
          else cur += c;
        }
      }
      if (cur !== '' || row.length) { row.push(cur.trim()); if (row.some(x => x !== '')) rows.push(row); }
      return rows;
    }
    function cleanDateInput(s) {
      if (!s) return null;
      const m = String(s).trim().match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
      return m ? `${m[1]}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}` : null;
    }
    async function importAccountsFromCSV() {
      const input = document.getElementById('csvImportFile');
      if (!input.files || !input.files[0]) { showToast('اختر ملف CSV أولاً'); return; }
      if (input.files[0].size > 2 * 1024 * 1024) { showToast('⚠️ حجم ملف CSV أكبر من 2 ميجا'); return; }
      const rows = parseCSV(await input.files[0].text());
      if (rows.length < 2) { showToast('الملف فارغ'); return; }
      if (rows.length > 501) { showToast('⚠️ الحد الأقصى للاستيراد 500 حساب في ملف CSV واحد'); return; }
      const headers = rows[0].map(h => h.trim());
      const adAccIdx = headers.findIndex(h => h.toLowerCase().includes('ad account') || h.includes('الحساب الإعلاني'));
      const parseCsvNum = (v) => {
        const n = parseFundsNumberToken(normalizeFundsDigits(String(v || '')));
        return n !== null ? n : 0;
      };
      const existingNames = new Set((APP_DATA.accounts || []).map(a => String(a.name || '').trim().toLowerCase()));
      const toInsert = [];
      for (let i = 1; i < rows.length; i++) {
        const r = rows[i], name = (r[1] || '').trim();
        if (!name || existingNames.has(name.toLowerCase())) continue;
        existingNames.add(name.toLowerCase());
        const pic = (r[21] || '').trim();
        toInsert.push({
          name, page_id: (r[2] || '').trim(), ad_account_id: adAccIdx >= 0 ? (r[adAccIdx] || '').trim() : '',
          rate_days: Math.max(0.5, parseCsvNum(r[3]) || 1), last_publish: cleanDateInput(r[4]),
          stories_status: (r[7] || '').trim(), shooting_status: (r[8] || '').trim(),
          material_left: Math.max(0, Math.round(parseCsvNum(r[9]))), money_for_me: parseCsvNum(r[10]), money_on_me: parseCsvNum(r[11]),
          ad_balance: Math.max(0, parseCsvNum(r[16]) || parseCsvNum(r[12])), notes: (r[13] || '').trim(),
          daily_ad_spend: Math.max(0, parseCsvNum(r[14])), ad_balance_date: cleanDateInput(r[15]) || APP_DATA.today,
          story_scheduled_until: cleanDateInput(r[19]), profile_pic: /^https:\/\//i.test(pic) ? pic : ''
        });
      }
      if (!toInsert.length) { showToast('لم يتم العثور على حسابات صالحة'); return; }
      setLoading(true);
      try { const { error } = await sb.from('accounts').insert(toInsert); if (error) throw error; input.value = ''; await loadAllData(); showToast(`✅ تم استيراد ${toInsert.length} حساب`); }
      catch (err) { setLoading(false); showToast('خطأ في الاستيراد: ' + err.message); }
    }
    // ====== V8.6: Full JSON Export/Import Preview & Helpers ======
    let PENDING_JSON_BACKUP = null;

    function triggerDownloadJson(filename, jsonText) {
      const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => { try { URL.revokeObjectURL(url); } catch (e) {} }, 1500);
    }

    function normalizeJsonDateClient(val) {
      if (!val) return '';
      const m = String(val).trim().match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
      return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : '';
    }

    function boolFromAnyClient(val, fallback) {
      if (val === true || val === false) return val;
      if (val === null || val === undefined || val === '') return Boolean(fallback);
      const s = String(val).trim().toLowerCase();
      if (s === 'نعم' || s === 'true' || s === '1' || s === 'yes' || s === 'on') return true;
      if (s === 'لا' || s === 'false' || s === '0' || s === 'no' || s === 'off') return false;
      return Boolean(fallback);
    }

    function onJiModeChange() {
      const checked = document.querySelector('input[name="jiMode"]:checked');
      const mode = checked ? checked.value : 'replace';
      const rLbl = document.getElementById('jiModeReplaceLbl');
      const mLbl = document.getElementById('jiModeMergeLbl');
      if (rLbl) rLbl.classList.toggle('is-selected', mode === 'replace');
      if (mLbl) mLbl.classList.toggle('is-selected', mode === 'merge');
    }

    function closeJsonImportModal() {
      document.getElementById('jsonImportModal').classList.add('hidden');
      PENDING_JSON_BACKUP = null;
    }

    async function sha256HexClient(text) {
      if (typeof crypto === 'undefined' || !crypto.subtle || typeof TextEncoder === 'undefined') return '';
      const dig = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
      return Array.from(new Uint8Array(dig)).map(b => b.toString(16).padStart(2, '0')).join('');
    }

    // Verify manifest/counts/checksum (when present) against the RAW arrays
    // in the file, before preview filtering — that is what export hashed.
    // Returns { ok, error, status, truncated } where status is one of
    // 'checksum' | 'counts' | 'legacy' | 'unverifiable'.
    async function validateBackupManifest(parsed) {
      const raw = {
        accounts: Array.isArray(parsed.accounts) ? parsed.accounts : [],
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
        archivedTasks: Array.isArray(parsed.archivedTasks) ? parsed.archivedTasks : [],
        sideTasks: Array.isArray(parsed.sideTasks) ? parsed.sideTasks : []
      };
      const manifest = (parsed.manifest && typeof parsed.manifest === 'object') ? parsed.manifest : null;
      if (!manifest) return { ok: true, status: 'legacy', truncated: false };
      const truncated = manifest.truncated === true;
      let status = 'counts';
      if (manifest.counts && typeof manifest.counts === 'object') {
        for (const k of Object.keys(raw)) {
          if (manifest.counts[k] === undefined) continue;
          if (!Number.isInteger(Number(manifest.counts[k])) || Number(manifest.counts[k]) !== raw[k].length) {
            return { ok: false, status, truncated, error: `عدد سجلات (${k}) في الملف (${raw[k].length}) لا يطابق الـ Manifest (${manifest.counts[k]}) — الملف تالف أو معدّل` };
          }
        }
      }
      const expected = String(manifest.sha256Checksum || '').trim().toLowerCase();
      if (expected) {
        if (!/^[0-9a-f]{64}$/.test(expected)) {
          return { ok: false, status, truncated, error: 'قيمة SHA-256 في الـ Manifest غير صالحة — الملف تالف أو معدّل' };
        }
        let actual = '';
        try { actual = await sha256HexClient(JSON.stringify(raw)); } catch (e) { actual = ''; }
        if (!actual) return { ok: true, status: 'unverifiable', truncated };
        if (actual !== expected) {
          return { ok: false, status, truncated, error: 'بصمة SHA-256 لا تطابق محتوى الملف — الملف تالف أو معدّل، تم رفض الاستيراد' };
        }
        status = 'checksum';
      }
      return { ok: true, status, truncated };
    }

    async function openJsonImportPreview(parsed) {
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.accounts)) {
        showToast('⚠️ الملف ده مش نسخة احتياطية صالحة (لا توجد قائمة accounts)');
        return;
      }
      const manifestCheck = await validateBackupManifest(parsed);
      if (!manifestCheck.ok) {
        PENDING_JSON_BACKUP = null;
        showToast('🚫 ' + manifestCheck.error);
        return;
      }
      const accs = parsed.accounts.filter(a => a && String(a.name || '').trim());
      const tasks = Array.isArray(parsed.tasks) ? parsed.tasks.filter(t => t && (String(t.accountName || t.account_name || '').trim() || String(t.details || '').trim())) : [];
      const arch = Array.isArray(parsed.archivedTasks) ? parsed.archivedTasks.filter(t => t && (String(t.accountName || t.account_name || '').trim() || String(t.details || '').trim())) : [];
      const side = Array.isArray(parsed.sideTasks) ? parsed.sideTasks.filter(s => s && String(s.title || '').trim()) : [];
      const settings = (parsed.settings && typeof parsed.settings === 'object') ? parsed.settings : {};
      const hasTok = Boolean(settings.fbAccessToken && String(settings.fbAccessToken).trim() && String(settings.fbAccessToken).trim() !== 'محفوظ في Script Properties');

      PENDING_JSON_BACKUP = {
        format: parsed.format || 'LEGACY_JSON',
        schemaVersion: parsed.schemaVersion || 0,
        source: parsed.source || 'غير معروف',
        exportedAt: parsed.exportedAt || '',
        today: parsed.today || APP_DATA.today,
        accounts: accs,
        tasks: tasks,
        archivedTasks: arch,
        sideTasks: side,
        settings: settings,
        manifestStatus: manifestCheck.status,
        manifestTruncated: manifestCheck.truncated
      };

      const srcLabel = PENDING_JSON_BACKUP.source === 'google_sheets' ? 'Google Sheets' : (PENDING_JSON_BACKUP.source === 'github_pwa' ? 'GitHub + Supabase' : 'ملف JSON قديم');
      const expDate = PENDING_JSON_BACKUP.exportedAt ? String(PENDING_JSON_BACKUP.exportedAt).slice(0, 16).replace('T', ' ') : '—';
      document.getElementById('jiSourceMeta').textContent = `المصدر: ${srcLabel} • تاريخ التصدير: ${expDate}`;

      document.getElementById('jiStatsGrid').innerHTML = `
        <div class="json-stat-box"><div class="json-stat-num">${accs.length}</div><div class="json-stat-lbl">أكونت</div></div>
        <div class="json-stat-box"><div class="json-stat-num">${tasks.length}</div><div class="json-stat-lbl">مهمة يومية</div></div>
        <div class="json-stat-box"><div class="json-stat-num">${arch.length}</div><div class="json-stat-lbl">مهمة مؤرشفة</div></div>
        <div class="json-stat-box"><div class="json-stat-num">${side.length}</div><div class="json-stat-lbl">مهمة جانبية</div></div>`;

      const badges = [];
      if (parsed.format === 'SMM_FULL_BACKUP') badges.push('<span class="badge badge-ok">✅ نسخة كاملة V13.0</span>');
      else badges.push('<span class="badge badge-warn">⚠️ نسخة احتياطية قديمة (قد تنقصها بعض الحقول)</span>');
      if (manifestCheck.status === 'checksum') badges.push('<span class="badge badge-ok">🔒 بصمة SHA-256 والعدد متطابقان</span>');
      else if (manifestCheck.status === 'counts') badges.push('<span class="badge badge-ok">🔒 عدد السجلات مطابق للـ Manifest</span>');
      else if (manifestCheck.status === 'unverifiable') badges.push('<span class="badge badge-warn">⚠️ تعذّر التحقق من بصمة SHA-256 في هذا المتصفح</span>');
      else badges.push('<span class="badge badge-warn">⚠️ لا يوجد Manifest للتحقق من سلامة الملف</span>');
      if (manifestCheck.truncated) badges.push('<span class="badge badge-warn">⚠️ نسخة مقتطعة عند التصدير (بيانات ناقصة)</span>');
      if (settings.burnThreshold) badges.push(`<span class="badge badge-muted">حد التنبيه: ${Number(settings.burnThreshold)}</span>`);
      if (hasTok) badges.push('<span class="badge badge-blue">🔐 يتضمن Meta Access Token</span>');
      document.getElementById('jiExtraBadges').innerHTML = badges.join('');
      const optW = document.getElementById('jiImportTokenOptWrap');
      const optC = document.getElementById('chkImportTokenOptIn');
      if (optW) optW.classList.toggle('hidden', !hasTok);
      if (optC) optC.checked = false;

      const rInput = document.querySelector('input[name="jiMode"][value="replace"]');
      if (rInput) rInput.checked = true;
      onJiModeChange();
      document.getElementById('jsonImportModal').classList.remove('hidden');
    }

    async function onPickJsonFile(input) {
      if (!input || !input.files || !input.files[0]) return;
      const f = input.files[0];
      if (f.size > 5 * 1024 * 1024) { showToast('⚠️ حجم ملف JSON أكبر من 5 ميجا (الحد الأقصى المسموح)'); return; }
      try {
        const text = await f.text();
        const parsed = JSON.parse(text);
        const accCnt = Array.isArray(parsed.accounts) ? parsed.accounts.length : 0;
        const taskCnt = (Array.isArray(parsed.tasks) ? parsed.tasks.length : 0) + (Array.isArray(parsed.archivedTasks) ? parsed.archivedTasks.length : 0);
        const sideCnt = Array.isArray(parsed.sideTasks) ? parsed.sideTasks.length : 0;
        if (accCnt > 500 || taskCnt > 10000 || sideCnt > 10000) { showToast('⚠️ الملف يتجاوز الحدود الآمنة للاستيراد (500 حساب / 10,000 مهمة / 10,000 مهمة جانبية)'); return; }
        await openJsonImportPreview(parsed);
      } catch (e) {
        showToast('⚠️ تعذّر قراءة ملف JSON: تأكد إنه ملف سليم');
      }
    }

    function triggerJsonImportPreview() {
      const inp = document.getElementById('jsonImportFile');
      if (!inp || !inp.files || !inp.files[0]) {
        showToast('اختار ملف .json الأول');
        return;
      }
      onPickJsonFile(inp);
    }

    async function fetchAllSbRows(table, opts) {
      const pageSize = 500;
      const maxPages = 40;
      const buildQuery = () => {
        let q = sb.from(table).select('*');
        if (opts && opts.eq) {
          opts.eq.forEach(pair => { q = q.eq(pair[0], pair[1]); });
        }
        if (opts && opts.orderCol) q = q.order(opts.orderCol, { ascending: Boolean(opts.asc) }).order('id', { ascending: true });
        return q;
      };
      let from = 0;
      let out = [];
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
        // Exactly 20,000 rows may be complete: probe one extra row.
        const probe = await buildQuery().range(pageSize * maxPages, pageSize * maxPages);
        truncated = Boolean(probe.error || (probe.data && probe.data.length));
      }
      return { data: out, error: null, truncated };
    }

    async function insertSbInChunks(table, rows, chunkSize) {
      const size = chunkSize || 100;
      for (let i = 0; i < rows.length; i += size) {
        const chunk = rows.slice(i, i + size);
        const { error } = await sb.from(table).insert(chunk);
        if (error) throw error;
      }
    }

    function mapBackupAccountToDb(acc, today) {
      const rawBaseBal = (acc.adBalance !== undefined && acc.adBalance !== null && acc.adBalance !== '')
        ? acc.adBalance
        : (acc.ad_balance !== undefined ? acc.ad_balance : (acc.currentAdBalance || 0));
      const baseBal = Number(rawBaseBal);
      const dailySpend = Number(acc.dailyAdSpend !== undefined ? acc.dailyAdSpend : acc.daily_ad_spend);
      const fbLiveRaw = (acc.fbLiveStoriesCount !== undefined) ? acc.fbLiveStoriesCount : acc.fb_live_stories_count;
      const igLiveRaw = (acc.igLiveStoriesCount !== undefined) ? acc.igLiveStoriesCount : acc.ig_live_stories_count;
      const repRaw = (acc.fbAdsReport && typeof acc.fbAdsReport === 'object')
        ? acc.fbAdsReport
        : ((acc.fb_ads_report && typeof acc.fb_ads_report === 'object') ? acc.fb_ads_report : {});

      return {
        name: String(acc.name || '').trim(),
        page_id: String(acc.pageId !== undefined ? acc.pageId : (acc.page_id || '')).trim(),
        ad_account_id: String(acc.adAccountId !== undefined ? acc.adAccountId : (acc.ad_account_id || '')).trim(),
        profile_pic: String(acc.profilePic !== undefined ? acc.profilePic : (acc.profile_pic || '')).trim(),
        rate_days: parseFloat(acc.rateDays !== undefined ? acc.rateDays : acc.rate_days) || 1,
        last_publish: normalizeJsonDateClient(acc.lastPublish !== undefined ? acc.lastPublish : acc.last_publish) || null,
        stories_status: String(acc.stories !== undefined ? acc.stories : (acc.stories_status || '')).trim(),
        story_scheduled_until: normalizeJsonDateClient(acc.storyScheduledUntil !== undefined ? acc.storyScheduledUntil : acc.story_scheduled_until) || null,
        shooting_status: String(acc.shooting !== undefined ? acc.shooting : (acc.shooting_status || '')).trim(),
        material_left: Math.round(Number(acc.materialLeft !== undefined ? acc.materialLeft : acc.material_left) || 0),
        money_for_me: Number(acc.moneyForMe !== undefined ? acc.moneyForMe : acc.money_for_me) || 0,
        money_on_me: Number(acc.moneyOnMe !== undefined ? acc.moneyOnMe : acc.money_on_me) || 0,
        ad_balance: isFinite(baseBal) ? baseBal : 0,
        daily_ad_spend: isFinite(dailySpend) ? dailySpend : 0,
        ad_balance_date: normalizeJsonDateClient(acc.adBalanceDate !== undefined ? acc.adBalanceDate : acc.ad_balance_date) || today,
        notes: String(acc.notes || '').trim(),
        fb_followers: Math.round(Number(acc.fbFollowers !== undefined ? acc.fbFollowers : acc.fb_followers) || 0),
        fb_live_stories_count: (fbLiveRaw === null || fbLiveRaw === undefined || fbLiveRaw === '') ? null : Math.round(Number(fbLiveRaw) || 0),
        fb_story_checked_at: String(acc.fbStoryCheckedAt !== undefined ? acc.fbStoryCheckedAt : (acc.fb_story_checked_at || '')).trim(),
        scheduled_posts_count: Math.round(Number(acc.scheduledPostsCount !== undefined ? acc.scheduledPostsCount : acc.scheduled_posts_count) || 0),
        scheduled_until: normalizeJsonDateClient(acc.scheduledUntil !== undefined ? acc.scheduledUntil : acc.scheduled_until) || null,
        last_post_likes: Math.round(Number(acc.lastPostLikes !== undefined ? acc.lastPostLikes : acc.last_post_likes) || 0),
        last_post_comments: Math.round(Number(acc.lastPostComments !== undefined ? acc.lastPostComments : acc.last_post_comments) || 0),
        last_post_shares: Math.round(Number(acc.lastPostShares !== undefined ? acc.lastPostShares : acc.last_post_shares) || 0),
        ig_id: String(acc.igId !== undefined ? acc.igId : (acc.ig_id || '')).trim(),
        ig_username: String(acc.igUsername !== undefined ? acc.igUsername : (acc.ig_username || '')).trim(),
        ig_followers: Math.round(Number(acc.igFollowers !== undefined ? acc.igFollowers : acc.ig_followers) || 0),
        ig_live_stories_count: (igLiveRaw === null || igLiveRaw === undefined || igLiveRaw === '') ? null : Math.round(Number(igLiveRaw) || 0),
        ig_last_publish: normalizeJsonDateClient(acc.igLastPublish !== undefined ? acc.igLastPublish : acc.ig_last_publish) || null,
        fb_ad_spend_today: Number(acc.fbAdSpendToday !== undefined ? acc.fbAdSpendToday : acc.fb_ad_spend_today) || 0,
        fb_active_campaigns: Math.round(Number(acc.fbActiveCampaigns !== undefined ? acc.fbActiveCampaigns : acc.fb_active_campaigns) || 0),
        fb_daily_budget: Number(acc.fbDailyBudget !== undefined ? acc.fbDailyBudget : acc.fb_daily_budget) || 0,
        fb_ad_issues_count: Math.round(Number(acc.fbAdIssuesCount !== undefined ? acc.fbAdIssuesCount : acc.fb_ad_issues_count) || 0),
        fb_ad_issues_text: String(acc.fbAdIssuesText !== undefined ? acc.fbAdIssuesText : (acc.fb_ad_issues_text || '')).trim(),
        fb_ads_report: normalizeAdsReport(repRaw),
        last_review_at: String(acc.lastReview !== undefined ? acc.lastReview : (acc.last_review_at || '')).trim(),
        track_posts: boolFromAnyClient(acc.trackPosts !== undefined ? acc.trackPosts : acc.track_posts, true),
        track_stories: boolFromAnyClient(acc.trackStories !== undefined ? acc.trackStories : acc.track_stories, true),
        track_ads: boolFromAnyClient(acc.trackAds !== undefined ? acc.trackAds : acc.track_ads, true)
      };
    }

    async function exportBackupJSON() {
      const chk = document.getElementById('chkExportIncludeToken');
      const includeToken = Boolean(chk && chk.checked);
      setLoading(true, '⏳ جاري تجهيز ملف JSON بكل بياناتك من Supabase...');
      try {
        const [accRes, taskRes, archRes, sideRes, setRes] = await Promise.all([
          fetchAllSbRows('accounts', { orderCol: 'created_at', asc: true }),
          fetchAllSbRows('tasks', { eq: [['is_archived', false]], orderCol: 'created_at', asc: true }),
          fetchAllSbRows('tasks', { eq: [['is_archived', true]], orderCol: 'created_at', asc: true }),
          fetchAllSbRows('side_tasks', { orderCol: 'created_at', asc: true }),
          sb.from('user_settings').select('*').eq('user_id', CURRENT_USER.id).maybeSingle()
        ]);
        if (accRes.error) throw accRes.error;
        if (taskRes.error) throw taskRes.error;
        if (archRes.error) throw archRes.error;
        // Never swallow a side_tasks failure into an apparently-complete
        // backup with zero side tasks.
        if (sideRes.error) throw new Error('تعذّر تصدير المهام الجانبية (side_tasks): ' + (sideRes.error.message || sideRes.error) + ' — لم يتم إنشاء نسخة ناقصة');
        if (setRes.error) throw setRes.error;
        const truncatedSections = [];
        if (accRes.truncated) truncatedSections.push('الحسابات');
        if (taskRes.truncated) truncatedSections.push('المهام');
        if (archRes.truncated) truncatedSections.push('المهام المؤرشفة');
        if (sideRes.truncated) truncatedSections.push('المهام الجانبية');
        if (truncatedSections.length) {
          setLoading(false);
          if (!confirm(`⚠️ تنبيه: تجاوزت أقسام (${truncatedSections.join('، ')}) حد 20,000 صف وسيتم اقتطاعها في هذه النسخة.\n\nالنسخة ستُعلَّم كمقتطعة في الـ Manifest. هل تريد التنزيل رغم ذلك؟`)) {
            showToast('تم إلغاء التصدير المقتطع');
            return;
          }
          setLoading(true, '⏳ جاري تجهيز ملف JSON بكل بياناتك من Supabase...');
        }

        const today = APP_DATA.today || getLocalToday();
        const accounts = (accRes.data || []).map(a => ({
          externalId: String(a.id || ''),
          name: a.name || '',
          pageId: a.page_id || '',
          adAccountId: a.ad_account_id || '',
          profilePic: a.profile_pic || '',
          rateDays: parseFloat(a.rate_days) || 1,
          lastPublish: a.last_publish ? String(a.last_publish).slice(0, 10) : '',
          stories: a.stories_status || '',
          storyScheduledUntil: a.story_scheduled_until ? String(a.story_scheduled_until).slice(0, 10) : '',
          shooting: a.shooting_status || '',
          materialLeft: Number(a.material_left) || 0,
          moneyForMe: Number(a.money_for_me) || 0,
          moneyOnMe: Number(a.money_on_me) || 0,
          adBalance: Number(a.ad_balance) || 0,
          dailyAdSpend: Number(a.daily_ad_spend) || 0,
          adBalanceDate: a.ad_balance_date ? String(a.ad_balance_date).slice(0, 10) : today,
          notes: a.notes || '',
          fbFollowers: Number(a.fb_followers) || 0,
          fbLiveStoriesCount: (a.fb_live_stories_count === null || a.fb_live_stories_count === undefined) ? null : Number(a.fb_live_stories_count),
          fbStoryCheckedAt: a.fb_story_checked_at || '',
          scheduledPostsCount: Number(a.scheduled_posts_count) || 0,
          scheduledUntil: a.scheduled_until ? String(a.scheduled_until).slice(0, 10) : '',
          lastPostLikes: Number(a.last_post_likes) || 0,
          lastPostComments: Number(a.last_post_comments) || 0,
          lastPostShares: Number(a.last_post_shares) || 0,
          igId: a.ig_id || '',
          igUsername: a.ig_username || '',
          igFollowers: Number(a.ig_followers) || 0,
          igLiveStoriesCount: (a.ig_live_stories_count === null || a.ig_live_stories_count === undefined) ? null : Number(a.ig_live_stories_count),
          igLastPublish: a.ig_last_publish ? String(a.ig_last_publish).slice(0, 10) : '',
          fbAdSpendToday: Number(a.fb_ad_spend_today) || 0,
          fbActiveCampaigns: Number(a.fb_active_campaigns) || 0,
          fbDailyBudget: Number(a.fb_daily_budget) || 0,
          fbAdIssuesCount: Number(a.fb_ad_issues_count) || 0,
          fbAdIssuesText: a.fb_ad_issues_text || '',
          fbAdsReport: normalizeAdsReport(a.fb_ads_report),
          lastReview: String(a.last_review_at || '').trim(),
          trackPosts: a.track_posts !== false,
          trackStories: a.track_stories !== false,
          trackAds: a.track_ads !== false
        }));

        const tasks = (taskRes.data || []).map(t => ({
          externalId: String(t.id || ''),
          date: t.task_date ? String(t.task_date).slice(0, 10) : '',
          accountName: t.account_name || '',
          type: t.type || '',
          otherType: t.other_type || '',
          details: t.details || '',
          priority: t.priority || 'متوسط',
          status: t.status || 'جديد'
        }));

        const archivedTasks = (archRes.data || []).map(t => ({
          externalId: String(t.id || ''),
          date: t.task_date ? String(t.task_date).slice(0, 10) : '',
          accountName: t.account_name || '',
          type: t.type || '',
          otherType: t.other_type || '',
          details: t.details || '',
          priority: t.priority || 'متوسط',
          status: t.status || 'تم',
          archivedAt: t.archived_at ? String(t.archived_at).slice(0, 10) : today
        }));

        const sideTasks = (!sideRes.error && Array.isArray(sideRes.data)) ? sideRes.data.map(s => ({
          externalId: String(s.id || ''),
          dueDate: s.due_date ? String(s.due_date).slice(0, 10) : today,
          title: s.title || '',
          isStarred: Boolean(s.is_starred),
          isDone: Boolean(s.is_done),
          completedAt: s.completed_at ? String(s.completed_at).slice(0, 10) : ''
        })) : [];

        const sData = (setRes && setRes.data) ? setRes.data : (APP_DATA.settings || {});
        const tokVal = (includeToken && sData.fb_access_token) ? String(sData.fb_access_token).trim() : '';
        const bodyForHash = JSON.stringify({ accounts, tasks, archivedTasks, sideTasks });
        let sha256Checksum = '';
        try { sha256Checksum = await sha256HexClient(bodyForHash); } catch (_) { sha256Checksum = ''; }
        const payload = {
          format: 'SMM_FULL_BACKUP',
          schemaVersion: 1421,
          appVersion: 'V14.3.0',
          source: 'github_pwa',
          manifest: {
            createdAt: new Date().toISOString(),
            formatVersion: '14.3.0',
            truncated: Boolean(accRes.truncated || taskRes.truncated || archRes.truncated || sideRes.truncated),
            counts: { accounts: accounts.length, tasks: tasks.length, archivedTasks: archivedTasks.length, sideTasks: sideTasks.length },
            sha256Checksum
          },
          exportedAt: new Date().toISOString(),
          today,
          includesToken: Boolean(tokVal),
          accounts,
          tasks,
          archivedTasks,
          sideTasks,
          settings: {
            burnThreshold: Number(sData.burn_alert_threshold) > 0 ? Number(sData.burn_alert_threshold) : 50,
            lastFbSync: String(sData.last_fb_sync || ''),
            lastArchiveDate: String(sData.last_archive_date || '')
          }
        };
        if (tokVal) payload.settings.fbAccessToken = tokVal;

        setLoading(false);
        triggerDownloadJson(`smm-full-backup-${today}.json`, JSON.stringify(payload, null, 2));
        showToast(`💾 تم تنزيل JSON: ${accounts.length} أكونت | ${tasks.length} مهمة | ${archivedTasks.length} مؤرشفة | ${sideTasks.length} جانبية${sha256Checksum ? '' : ' | ⚠️ بدون بصمة SHA-256 (غير متاحة في هذا المتصفح)'}`);
      } catch (err) {
        setLoading(false);
        showToast('خطأ التصدير: ' + err.message);
      }
    }

    async function confirmRunJsonImport() {
      if (!PENDING_JSON_BACKUP) return;
      const checked = document.querySelector('input[name="jiMode"]:checked');
      const mode = checked ? checked.value : 'replace';
      const data = PENDING_JSON_BACKUP;
      if (data.manifestTruncated && !confirm('⚠️ هذه النسخة عُلّمت كمقتطعة عند التصدير (بيانات ناقصة). هل تريد الاستيراد رغم ذلك؟')) return;
      if (data.manifestStatus === 'unverifiable' && !confirm('⚠️ تعذّر التحقق من بصمة SHA-256 لهذا الملف في هذا المتصفح. هل تريد الاستيراد رغم ذلك؟')) return;
      if (mode === 'replace') {
        if (!confirm(`متأكد من الاستبدال الكامل؟ هيتم مسح كل البيانات الحالية في حسابك على Supabase واستبدالها بـ ${data.accounts.length} أكونت و${data.tasks.length} مهمة من الملف.`)) return;
      }
      closeJsonImportModal();
      const today = APP_DATA.today || getLocalToday();
      setLoading(true, '⏳ جاري استيراد ملف JSON إلى Supabase...');

      let accAdded = 0, accUpdated = 0, tasksAdded = 0, archAdded = 0, sideAdded = 0;
      let sideWarn = '';
      try {
        if (mode === 'replace') {
          const accRows = data.accounts.map(a => {
            const m = mapBackupAccountToDb(a, today);
            if (m.fb_ads_report && m.fb_ads_report._meta && m.fb_ads_report._meta.driveUrl) {
              const safeD = sanitizeExternalUrl(m.fb_ads_report._meta.driveUrl);
              if (safeD) m.fb_ads_report._meta.driveUrl = safeD;
              else delete m.fb_ads_report._meta.driveUrl;
            }
            return m;
          });
          const taskRows = data.tasks.map(t => ({
            task_date: normalizeJsonDateClient(t.date || t.task_date) || today,
            account_name: String(t.accountName || t.account_name || '').trim(),
            type: String(t.type || '').trim(),
            other_type: String(t.otherType || t.other_type || '').trim(),
            details: String(t.details || '').trim(),
            priority: String(t.priority || 'متوسط').trim(),
            status: String(t.status || 'جديد').trim(),
            is_archived: false,
            archived_at: null
          }));
          const archRows = data.archivedTasks.map(t => ({
            task_date: normalizeJsonDateClient(t.date || t.task_date) || today,
            account_name: String(t.accountName || t.account_name || '').trim(),
            type: String(t.type || '').trim(),
            other_type: String(t.otherType || t.other_type || '').trim(),
            details: String(t.details || '').trim(),
            priority: String(t.priority || 'متوسط').trim(),
            status: String(t.status || 'تم').trim(),
            is_archived: true,
            archived_at: normalizeJsonDateClient(t.archivedAt || t.archived_at) || today
          }));
          const sideRows = data.sideTasks.map(s => ({
            title: String(s.title || '').trim(),
            due_date: normalizeJsonDateClient(s.dueDate || s.due_date) || today,
            is_starred: boolFromAnyClient(s.isStarred !== undefined ? s.isStarred : s.is_starred, false),
            is_done: boolFromAnyClient(s.isDone !== undefined ? s.isDone : s.is_done, false),
            completed_at: normalizeJsonDateClient(s.completedAt || s.completed_at) || null
          })).filter(x => x.title);

          const rpcRep = await sb.rpc('import_workspace_replace', {
            p_accounts: accRows,
            p_tasks: taskRows.concat(archRows),
            p_side_tasks: sideRows
          });
          if (!rpcRep.error && rpcRep.data && rpcRep.data.ok) {
            accAdded = accRows.length;
            tasksAdded = taskRows.length;
            archAdded = archRows.length;
            sideAdded = sideRows.length;
          } else {
            throw new Error((rpcRep.error && rpcRep.error.message) ? ('فشل الاستيراد الذري — لم يتم مسح أي بيانات: ' + rpcRep.error.message + ' (تأكد من تشغيل database/supabase_full_schema.sql)') : 'تعذّر تنفيذ الاستيراد الذري');
          }
        } else {
          // Merge mode
          const exAccRes = await fetchAllSbRows('accounts', { orderCol: 'created_at', asc: true });
          if (exAccRes.error) throw exAccRes.error;
          const byName = {}, byPage = {};
          (exAccRes.data || []).forEach(ea => {
            const nm = String(ea.name || '').trim().toLowerCase();
            const pid = String(ea.page_id || '').trim();
            if (nm) byName[nm] = ea.id;
            if (pid) byPage[pid] = ea.id;
          });

          const newAccs = [];
          for (let i = 0; i < data.accounts.length; i++) {
            const mapped = mapBackupAccountToDb(data.accounts[i], today);
            if (!mapped.name) continue;
            const matchId = byName[mapped.name.toLowerCase()] || (mapped.page_id ? byPage[mapped.page_id] : '');
            if (matchId) {
              const { error } = await sb.from('accounts').update(mapped).eq('id', matchId);
              if (error) throw error;
              accUpdated++;
            } else {
              newAccs.push(mapped);
            }
          }
          if (newAccs.length) {
            await insertSbInChunks('accounts', newAccs, 50);
            accAdded = newAccs.length;
          }

          const tKey = (d, a, tp, dt) => [d, a.toLowerCase(), tp.toLowerCase(), dt.toLowerCase()].join('|');
          const exTaskRes = await fetchAllSbRows('tasks', { orderCol: 'created_at', asc: true });
          if (exTaskRes.error) throw exTaskRes.error;
          const seenActive = {}, seenArch = {};
          (exTaskRes.data || []).forEach(et => {
            const k = tKey(et.task_date ? String(et.task_date).slice(0, 10) : '', String(et.account_name || '').trim(), String(et.type || '').trim(), String(et.details || '').trim());
            if (et.is_archived) seenArch[k] = true;
            else seenActive[k] = true;
          });

          const newTasks = [];
          data.tasks.forEach(t => {
            const dt = normalizeJsonDateClient(t.date || t.task_date) || today;
            const an = String(t.accountName || t.account_name || '').trim();
            const tp = String(t.type || '').trim();
            const det = String(t.details || '').trim();
            const k = tKey(dt, an, tp, det);
            if (seenActive[k]) return;
            seenActive[k] = true;
            newTasks.push({
              task_date: dt, account_name: an, type: tp,
              other_type: String(t.otherType || t.other_type || '').trim(),
              details: det, priority: String(t.priority || 'متوسط').trim(), status: String(t.status || 'جديد').trim(),
              is_archived: false, archived_at: null
            });
          });
          if (newTasks.length) {
            await insertSbInChunks('tasks', newTasks, 100);
            tasksAdded = newTasks.length;
          }

          const newArch = [];
          data.archivedTasks.forEach(t => {
            const dt = normalizeJsonDateClient(t.date || t.task_date) || today;
            const an = String(t.accountName || t.account_name || '').trim();
            const tp = String(t.type || '').trim();
            const det = String(t.details || '').trim();
            const k = tKey(dt, an, tp, det);
            if (seenArch[k]) return;
            seenArch[k] = true;
            newArch.push({
              task_date: dt, account_name: an, type: tp,
              other_type: String(t.otherType || t.other_type || '').trim(),
              details: det, priority: String(t.priority || 'متوسط').trim(), status: String(t.status || 'تم').trim(),
              is_archived: true, archived_at: normalizeJsonDateClient(t.archivedAt || t.archived_at) || today
            });
          });
          if (newArch.length) {
            await insertSbInChunks('tasks', newArch, 100);
            archAdded = newArch.length;
          }

          if (data.sideTasks.length) {
            const exSideRes = await fetchAllSbRows('side_tasks', { orderCol: 'created_at', asc: true });
            if (exSideRes.error) {
              sideWarn = ' | ⚠️ شغّل supabase_update_v9.3.sql لاستيراد المهام الجانبية';
            } else {
              const seenSide = {};
              (exSideRes.data || []).forEach(es => {
                seenSide[(es.due_date ? String(es.due_date).slice(0, 10) : '') + '|' + String(es.title || '').trim().toLowerCase()] = true;
              });
              const newSide = [];
              data.sideTasks.forEach(s => {
                const title = String(s.title || '').trim();
                const dd = normalizeJsonDateClient(s.dueDate || s.due_date) || today;
                const k = dd + '|' + title.toLowerCase();
                if (!title || seenSide[k]) return;
                seenSide[k] = true;
                newSide.push({
                  title, due_date: dd,
                  is_starred: boolFromAnyClient(s.isStarred !== undefined ? s.isStarred : s.is_starred, false),
                  is_done: boolFromAnyClient(s.isDone !== undefined ? s.isDone : s.is_done, false),
                  completed_at: normalizeJsonDateClient(s.completedAt || s.completed_at) || null
                });
              });
              if (newSide.length) {
                await insertSbInChunks('side_tasks', newSide, 100);
                sideAdded = newSide.length;
              }
            }
          }
        }

        // Settings update (never wipe existing token if omitted/empty)
        if (data.settings) {
          const sPatch = {};
          const bt = Number(data.settings.burnThreshold);
          if (isFinite(bt) && bt > 0) sPatch.burn_alert_threshold = Math.round(bt);
          if (data.settings.lastFbSync) sPatch.last_fb_sync = String(data.settings.lastFbSync);
          if (data.settings.lastArchiveDate) sPatch.last_archive_date = String(data.settings.lastArchiveDate);
          const tokOptIn = Boolean(document.getElementById('chkImportTokenOptIn') && document.getElementById('chkImportTokenOptIn').checked);
          const tok = String(data.settings.fbAccessToken || '').trim();
          if (tokOptIn && tok && tok !== 'محفوظ في Script Properties') sPatch.fb_access_token = tok;
          if (Object.keys(sPatch).length) await upsertSettings(sPatch);
        }

        const inp = document.getElementById('jsonImportFile');
        if (inp) inp.value = '';
        await loadAllData();
        const modeLbl = mode === 'replace' ? 'استبدال كامل' : 'دمج ذكي';
        showToast(`✅ تم استيراد JSON (${modeLbl}): ${accAdded} جديد${accUpdated ? ' + ' + accUpdated + ' محدّث' : ''} | ${tasksAdded} مهمة | ${archAdded} مؤرشفة | ${sideAdded} جانبية${sideWarn}`);
      } catch (err) {
        setLoading(false);
        const rawMsg = (err && err.message) ? err.message : String(err);
        const hint = (rawMsg.includes('track_posts') || rawMsg.includes('track_stories') || rawMsg.includes('track_ads') || rawMsg.includes('PGRST204'))
          ? ' — شغّل ملف supabase_update_v9.3.sql في Supabase الأول!'
          : '';
        showToast('خطأ الاستيراد: ' + rawMsg + hint);
      }
    }


    // ====== Spin Wheel ======
    // ====== Spin Wheel V8.3 (Remembers Last Scope + Auto-Open After Daily Review) ======
    const WHEEL_SCOPE_KEY = 'SMM_WHEEL_SCOPE_V83';
    const WHEEL_AUTO_OPEN_KEY = 'SMM_AUTO_WHEEL_AFTER_REVIEW_V83';
    const WHEEL_SKIP_REV_KEY = 'SMM_WHEEL_SKIP_REV_V83';
    const VALID_WHEEL_SCOPES = ['unreviewed', 'today', 'stories', 'all'];
    const WHEEL_SCOPE_LABELS = {
      unreviewed: 'لم يُراجع اليوم',
      today: 'شغل النهاردة',
      stories: 'الاستوريهات',
      all: 'الكل'
    };
    let AUTO_WHEEL_TIMEOUT = null;

    function getSavedWheelScope() {
      try {
        const s = localStorage.getItem(WHEEL_SCOPE_KEY);
        if (s && VALID_WHEEL_SCOPES.includes(s)) return s;
      } catch (e) {}
      return null;
    }
    function saveWheelScope(scope) {
      if (!VALID_WHEEL_SCOPES.includes(scope)) return;
      WHEEL_SCOPE = scope;
      try { localStorage.setItem(WHEEL_SCOPE_KEY, scope); } catch (e) {}
    }
    function getAutoWheelAfterReview() {
      try {
        const v = localStorage.getItem(WHEEL_AUTO_OPEN_KEY);
        if (v === '0' || v === 'false') return false;
      } catch (e) {}
      return true;
    }
    function setAutoWheelAfterReview(enabled) {
      const val = Boolean(enabled);
      try { localStorage.setItem(WHEEL_AUTO_OPEN_KEY, val ? '1' : '0'); } catch (e) {}
      syncWheelPrefCheckboxes();
    }
    function getWheelSkipReviewed() {
      try {
        const v = localStorage.getItem(WHEEL_SKIP_REV_KEY);
        if (v === '0' || v === 'false') return false;
      } catch (e) {}
      return true;
    }
    function setWheelSkipReviewed(enabled) {
      const val = Boolean(enabled);
      try { localStorage.setItem(WHEEL_SKIP_REV_KEY, val ? '1' : '0'); } catch (e) {}
      syncWheelPrefCheckboxes();
      WHEEL_WINNER = null;
      const resBox = document.getElementById('wheelResultBox');
      if (resBox) resBox.classList.add('hidden');
      refreshWheelItems();
    }
    function syncWheelPrefCheckboxes() {
      const autoOn = getAutoWheelAfterReview();
      const skipOn = getWheelSkipReviewed();
      const c1 = document.getElementById('chkWheelAutoOpen');
      const c2 = document.getElementById('chkSettingsAutoWheel');
      const c3 = document.getElementById('chkWheelSkipRev');
      if (c1) c1.checked = autoOn;
      if (c2) c2.checked = autoOn;
      if (c3) c3.checked = skipOn;
    }
    function resolvePreferredWheelScope() {
      const saved = getSavedWheelScope();
      if (saved) return saved;
      // First-time default before user ever picks a chip
      if (getWheelCandidates('today', true).length > 0) return 'today';
      return 'unreviewed';
    }
    function scheduleAutoWheelAfterReview() {
      if (IS_READONLY || !getAutoWheelAfterReview()) return;
      if (AUTO_WHEEL_TIMEOUT) clearTimeout(AUTO_WHEEL_TIMEOUT);
      AUTO_WHEEL_TIMEOUT = setTimeout(() => {
        AUTO_WHEEL_TIMEOUT = null;
        if (IS_READONLY || !getAutoWheelAfterReview() || WHEEL_SPINNING) return;
        // Hide underlying modals & minimize full-screen focus timer so wheel is cleanly visible
        if (typeof FOCUS_STATE !== 'undefined' && FOCUS_STATE && FOCUS_STATE.active && !FOCUS_STATE.minimized) {
          setFocusMinimized(true);
        }
        const accModal = document.getElementById('accountModal');
        if (accModal && !accModal.classList.contains('hidden')) closeAccountModal();
        const campModal = document.getElementById('campaignsModal');
        if (campModal && !campModal.classList.contains('hidden')) closeCampaignsModal();
        openWheelModal(undefined, true);
      }, 260);
    }

    function getWheelCandidates(scope, skipRevOverride) {
      const skipRev = (typeof skipRevOverride === 'boolean') ? skipRevOverride : getWheelSkipReviewed();
      let base = [];
      if (scope === 'all') {
        base = APP_DATA.accounts.slice();
      } else if (scope === 'unreviewed') {
        return APP_DATA.accounts.filter(a => !a.reviewedToday);
      } else if (scope === 'stories') {
        base = APP_DATA.accounts.filter(a => isTrackStories(a) && a.stories !== 'متوقف' && (isStoryUrgent(a) || isStorySoon(a) || a.fbLiveStoriesCount === 0));
      } else {
        base = APP_DATA.accounts.filter(a => (isTrackAds(a) && alertCount(a) > 0) || (isTrackPosts(a) && (a.status === 'متأخر - انشر فوراً' || a.status === 'مطلوب النهاردة')) || (isTrackStories(a) && a.stories !== 'متوقف' && (isStoryUrgent(a) || a.fbLiveStoriesCount === 0)));
      }
      if (skipRev) return base.filter(a => !a.reviewedToday);
      return base;
    }
    function openWheelModal(scope, isAutoAfterReview) {
      if (WHEEL_SPINNING) return;
      const targetScope = (scope && VALID_WHEEL_SCOPES.includes(scope))
        ? scope
        : resolvePreferredWheelScope();
      if (scope && VALID_WHEEL_SCOPES.includes(scope)) {
        saveWheelScope(scope);
      } else {
        WHEEL_SCOPE = targetScope;
      }
      WHEEL_WINNER = null;
      syncWheelPrefCheckboxes();
      document.getElementById('wheelResultBox').classList.add('hidden');
      document.querySelectorAll('#wheelScopeChips .chip').forEach(c => c.classList.toggle('active', c.dataset.scope === WHEEL_SCOPE));
      refreshWheelItems(Boolean(isAutoAfterReview));
      document.getElementById('wheelModal').classList.remove('hidden');
    }
    function closeWheelModal() { if (!WHEEL_SPINNING) document.getElementById('wheelModal').classList.add('hidden'); }
    function setWheelScope(s, btn) {
      if (WHEEL_SPINNING) return;
      saveWheelScope(s);
      WHEEL_WINNER = null;
      document.getElementById('wheelResultBox').classList.add('hidden');
      document.querySelectorAll('#wheelScopeChips .chip').forEach(c => c.classList.toggle('active', c.dataset.scope === s));
      if (btn) btn.classList.add('active');
      refreshWheelItems(false);
    }
    function refreshWheelItems(isAutoAfterReview) {
      WHEEL_ITEMS = getWheelCandidates(WHEEL_SCOPE);
      const countEl = document.getElementById('wheelCountHint');
      const scopeLabel = WHEEL_SCOPE_LABELS[WHEEL_SCOPE] || WHEEL_SCOPE;
      if (countEl) {
        if (WHEEL_ITEMS.length > 0) {
          const skipTxt = (WHEEL_SCOPE !== 'unreviewed' && getWheelSkipReviewed()) ? ' (بدون اللي اتراجع اليوم)' : '';
          countEl.textContent = `القسم: ${scopeLabel} • متبقي ${WHEEL_ITEMS.length} حساب${skipTxt}`;
        } else {
          countEl.textContent = `القسم: ${scopeLabel} • 0 حسابات`;
        }
      }
      const emptyEl = document.getElementById('wheelEmptyMsg');
      const stageEl = document.getElementById('wheelStageWrap');
      emptyEl.classList.toggle('hidden', WHEEL_ITEMS.length > 0);
      stageEl.classList.toggle('hidden', WHEEL_ITEMS.length === 0);

      if (WHEEL_ITEMS.length > 0) {
        drawWheel(WHEEL_ROTATION);
      } else {
        const emptyTxtEl = document.getElementById('wheelEmptyText');
        const emptyActsEl = document.getElementById('wheelEmptyActions');
        const totalInScopeAll = getWheelCandidates(WHEEL_SCOPE, false).length;
        const unrevCount = getWheelCandidates('unreviewed', true).length;
        if (emptyTxtEl) {
          if (isAutoAfterReview && WHEEL_SCOPE !== 'all' && totalInScopeAll > 0) {
            emptyTxtEl.textContent = `🎉 ممتاز! راجعت كل حسابات "${scopeLabel}" النهاردة.`;
          } else if (WHEEL_SCOPE !== 'unreviewed' && getWheelSkipReviewed() && totalInScopeAll > 0) {
            emptyTxtEl.textContent = `🎉 كل حسابات "${scopeLabel}" (${totalInScopeAll}) تمت مراجعتها اليوم!`;
          } else {
            emptyTxtEl.textContent = `لا توجد حسابات في قسم "${scopeLabel}" حالياً.`;
          }
        }
        if (emptyActsEl) {
          const btns = [];
          if (WHEEL_SCOPE !== 'unreviewed' && getWheelSkipReviewed() && totalInScopeAll > 0) {
            btns.push(`<button type="button" class="btn btn-secondary btn-xs" onclick="setWheelSkipReviewed(false)">إظهارهم تاني (${totalInScopeAll})</button>`);
          }
          if (WHEEL_SCOPE !== 'unreviewed' && unrevCount > 0) {
            btns.push(`<button type="button" class="btn btn-primary btn-xs" onclick="setWheelScope('unreviewed')">📋 لم يُراجع اليوم (${unrevCount})</button>`);
          }
          if (WHEEL_SCOPE !== 'all' && APP_DATA.accounts.length > 0) {
            btns.push(`<button type="button" class="btn btn-secondary btn-xs" onclick="setWheelScope('all')">📁 الكل (${APP_DATA.accounts.length})</button>`);
          }
          emptyActsEl.innerHTML = btns.join('');
        }
      }
    }
    function drawWheel(rot) {
      const c = document.getElementById('wheelCanvas'), ctx = c.getContext('2d'), cx = c.width / 2, cy = c.height / 2, r = cx - 10, n = WHEEL_ITEMS.length, arc = (2 * Math.PI) / n;
      ctx.clearRect(0, 0, c.width, c.height);
      for (let i = 0; i < n; i++) {
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, r, rot + i * arc, rot + (i + 1) * arc); ctx.closePath();
        ctx.fillStyle = WHEEL_COLORS[i % WHEEL_COLORS.length]; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#0b1120'; ctx.stroke();
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot + i * arc + arc / 2); ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff';
        ctx.font = 'bold ' + (n > 14 ? 17 : 20) + 'px Cairo';
        ctx.fillText(WHEEL_ITEMS[i].name.slice(0, 14), r - 20, 0); ctx.restore();
      }
    }
    function spinWheel() {
      if (WHEEL_SPINNING || !WHEEL_ITEMS.length) return;
      WHEEL_SPINNING = true; document.getElementById('wheelResultBox').classList.add('hidden');
      const start = WHEEL_ROTATION, target = start + (5 + Math.random() * 3) * 2 * Math.PI + Math.random() * 2 * Math.PI, t0 = performance.now();
      function step(now) {
        const t = Math.min(1, (now - t0) / 3600);
        WHEEL_ROTATION = start + (target - start) * (1 - Math.pow(1 - t, 3));
        drawWheel(WHEEL_ROTATION);
        if (t < 1) requestAnimationFrame(step);
        else {
          WHEEL_SPINNING = false;
          const n = WHEEL_ITEMS.length, arc = (2 * Math.PI) / n;
          const rel = (((-Math.PI / 2 - WHEEL_ROTATION) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
          WHEEL_WINNER = WHEEL_ITEMS[Math.floor(rel / arc) % n];
          document.getElementById('wheelWinnerAvatar').innerHTML = avatarHTML(WHEEL_WINNER, 'lg');
          document.getElementById('wheelWinnerName').textContent = '🎉 ' + WHEEL_WINNER.name;
          const meta = [];
          if (!WHEEL_WINNER.reviewedToday) meta.push('Pending Check اليوم');
          if (isTrackPosts(WHEEL_WINNER) && WHEEL_WINNER.status) meta.push('النشر: ' + WHEEL_WINNER.status);
          if (isTrackAds(WHEEL_WINNER) && alertCount(WHEEL_WINNER) > 0) meta.push('🚨 ' + alertCount(WHEEL_WINNER) + ' تنبيه إعلاني');
          document.getElementById('wheelWinnerMeta').textContent = meta.join(' • ') || 'جاهز تبدأ شغل عليه!';
          document.getElementById('wheelResultBox').classList.remove('hidden');
        }
      }
      requestAnimationFrame(step);
    }
    function openWinnerAccount(mode) {
      if (!WHEEL_WINNER) return;
      const id = WHEEL_WINNER.id;
      const name = WHEEL_WINNER.name;
      closeWheelModal();
      const openTask = (mode === true || mode === 'task');
      openAccountModal(id, 'summary', openTask);
      if (mode === 'timer') {
        setTimeout(() => openTimerModal('account', id, name), 140);
      }
    }

    // ====== Quick Task inside Account Profile ======
    function toggleQuickTaskForm(forceState) {
      const form = document.getElementById('quickTaskForm');
      if (!form || IS_READONLY) return;
      const show = (typeof forceState === 'boolean') ? forceState : form.classList.contains('hidden');
      form.classList.toggle('hidden', !show);
      if (show) {
        form.reset();
        const qtDate = document.getElementById('qtDate');
        if (qtDate) qtDate.value = APP_DATA.today;
        onQuickTaskTypeChange();
        setTimeout(() => { const el = document.getElementById('qtDetails'); if (el) el.focus(); }, 60);
      }
    }

    function onQuickTaskTypeChange() {
      const v = document.getElementById('qtType').value;
      const wrap = document.getElementById('qtOtherWrap');
      const inp = document.getElementById('qtOtherType');
      if (wrap) wrap.classList.toggle('hidden', v !== 'نشاط آخر');
      if (inp) { inp.required = (v === 'نشاط آخر'); if (v !== 'نشاط آخر') inp.value = ''; }
    }

    async function submitQuickTask(e) {
      e.preventDefault();
      const acc = APP_DATA.accounts.find(a => a.id === ACTIVE_ACC_MODAL_ID);
      if (!acc) return;
      const type = document.getElementById('qtType').value;
      const details = document.getElementById('qtDetails').value.trim();
      if (!details) return;
      const payload = {
        task_date: document.getElementById('qtDate').value || APP_DATA.today,
        account_name: acc.name,
        type: type,
        other_type: type === 'نشاط آخر' ? document.getElementById('qtOtherType').value.trim() : '',
        details: details,
        priority: document.getElementById('qtPriority').value,
        status: document.getElementById('qtStatus').value
      };
      const applyLocal = () => {
        APP_DATA.tasks.unshift(normalizeTask(Object.assign({ id: 'local_' + Date.now() }, payload)));
        toggleQuickTaskForm(false);
        if (typeof saveOfflineSnapshot === 'function') saveOfflineSnapshot();
        renderAll();
        if (!document.getElementById('accountModal').classList.contains('hidden')) openAccountModal(acc.id, 'summary', false);
      };
      if (!navigator.onLine && typeof enqueueOfflineAction === 'function') {
        applyLocal();
        enqueueOfflineAction({ kind: 'insert_task', payload, accId: '', accUpd: {}, label: `مهمة سريعة: ${acc.name}` });
        return;
      }
      setLoading(true);
      try {
        const { error } = await sb.from('tasks').insert(payload);
        if (error) throw error;
        toggleQuickTaskForm(false);
        await loadAllData();
        if (!document.getElementById('accountModal').classList.contains('hidden')) {
          openAccountModal(acc.id, 'summary', false);
        }
        showToast('✅ تمت إضافة المهمة لـ "' + acc.name + '"');
      } catch (err) {
        setLoading(false);
        if (typeof isOfflineNetworkError === 'function' && isOfflineNetworkError(err) && typeof enqueueOfflineAction === 'function') {
          applyLocal();
          enqueueOfflineAction({ kind: 'insert_task', payload, accId: '', accUpd: {}, label: `مهمة سريعة: ${acc.name}` });
        } else { showToast(err.message); }
      }
    }

    // ====== Story Days Modal ======
    function openStoryModal(accId) {
      if (IS_READONLY) return;
      const acc = APP_DATA.accounts.find(a => a.id === accId);
      if (!acc) return;
      ACTIVE_STORY_ID = accId;
      startAutoDwellTracker(accId);
      document.getElementById('smTitle').textContent = '📱 ستوري: ' + acc.name;
      document.getElementById('smSub').textContent = acc.storyScheduledUntil
        ? ('الجدولة الحالية حتى: ' + acc.storyScheduledUntil)
        : 'غير مجدول حالياً';
      const defaultDays = 7;
      document.getElementById('smDays').value = defaultDays;
      document.getElementById('smExactDate').value = addDaysClient(APP_DATA.today, defaultDays);
      const autoLogEl = document.getElementById('storiesAutoLogTask');
      document.getElementById('smLogTask').checked = autoLogEl ? autoLogEl.checked : true;
      document.getElementById('storyModal').classList.remove('hidden');
      setTimeout(() => {
        const inp = document.getElementById('smDays');
        if (inp) { inp.focus(); inp.select(); }
      }, 60);
    }

    function closeStoryModal() {
      document.getElementById('storyModal').classList.add('hidden');
    }

    function setStoryModalDays(days) {
      document.getElementById('smDays').value = days;
      onStoryDaysInput();
    }

    function onStoryDaysInput() {
      const raw = document.getElementById('smDays').value;
      const d = Math.max(0, Math.min(365, parseInt(raw, 10) || 0));
      document.getElementById('smExactDate').value = addDaysClient(APP_DATA.today, d);
    }

    function onStoryExactDateChange() {
      const dt = document.getElementById('smExactDate').value;
      if (!dt || !APP_DATA.today) return;
      const diff = Math.max(0, diffDays(APP_DATA.today, dt));
      document.getElementById('smDays').value = diff;
    }

    async function submitStoryModal(e) {
      e.preventDefault();
      const acc = APP_DATA.accounts.find(a => a.id === ACTIVE_STORY_ID);
      if (!acc) return;
      const target = document.getElementById('smExactDate').value || APP_DATA.today;
      const logTask = document.getElementById('smLogTask').checked;
      closeStoryModal();
      const patch = { stories_status: 'تم النشر اليوم', story_scheduled_until: target };
      const logPayload = logTask ? {
        task_date: APP_DATA.today,
        account_name: acc.name,
        type: 'ستوريهات',
        details: target === APP_DATA.today ? `تم نشر ستوريهات اليوم (${APP_DATA.today})` : `تمت جدولة الاستوريهات حتى تاريخ ${target}`,
        priority: 'عادي',
        status: 'تم'
      } : null;
      const applyLocal = () => {
        acc.stories = 'تم النشر اليوم';
        acc.storyScheduledUntil = target;
        if (logPayload) APP_DATA.tasks.unshift(normalizeTask(Object.assign({ id: 'local_' + Date.now() }, logPayload)));
        if (typeof saveOfflineSnapshot === 'function') saveOfflineSnapshot();
        renderAll();
      };
      if (!navigator.onLine && typeof enqueueOfflineAction === 'function') {
        applyLocal();
        enqueueOfflineAction({ kind: 'story_update', accId: acc.id, patch, logPayload, label: `ستوري "${acc.name}"` });
        return;
      }
      setLoading(true);
      try {
        const { error } = await sb.from('accounts').update(patch).eq('id', acc.id);
        if (error) throw error;
        if (logPayload) await sb.from('tasks').insert(logPayload);
        await loadAllData();
        if (!document.getElementById('accountModal').classList.contains('hidden') && ACTIVE_ACC_MODAL_ID === acc.id) {
          openAccountModal(acc.id, 'summary', false);
        }
        showToast(target === APP_DATA.today ? '✅ تم تسجيل ستوري اليوم' : ('✅ تمت جدولة الاستوري حتى ' + target));
      } catch (err) {
        setLoading(false);
        if (typeof isOfflineNetworkError === 'function' && isOfflineNetworkError(err) && typeof enqueueOfflineAction === 'function') {
          applyLocal();
          enqueueOfflineAction({ kind: 'story_update', accId: acc.id, patch, logPayload, label: `ستوري "${acc.name}"` });
        } else { showToast(err.message); }
      }
    }

    // ====== V7: SIDE TASKS & FOCUS TIMER ======
    const FOCUS_STORAGE_KEY = 'SMM_FOCUS_TIMER_V7';
    const FOCUS_STATS_KEY = 'SMM_FOCUS_STATS_V7';
    const ORIG_DOC_TITLE = document.title;
    let SIDE_FILTER = 'open';
    let SIDE_ADD_STAR_HOME = false;
    let SIDE_ADD_STAR_FULL = false;
    let PENDING_TIMER_TARGET = null;
    let FOCUS_STATE = null;
    let FOCUS_INTERVAL = null;

    function openSideTasksTab() {
      switchTab('today');
      setTodaySubTab('tasks');
      setTasksHubTab('side');
    }

    function toggleSideAddStar(ctx) {
      if (ctx === 'home') {
        SIDE_ADD_STAR_HOME = !SIDE_ADD_STAR_HOME;
        const b = null;
        if (b) { b.classList.toggle('starred', SIDE_ADD_STAR_HOME); b.textContent = SIDE_ADD_STAR_HOME ? '★' : '☆'; }
      } else {
        SIDE_ADD_STAR_FULL = !SIDE_ADD_STAR_FULL;
        const b = document.getElementById('sideStarFullBtn');
        if (b) { b.classList.toggle('starred', SIDE_ADD_STAR_FULL); b.textContent = SIDE_ADD_STAR_FULL ? '★' : '☆'; }
      }
    }

    function setSideFilter(f, btn) {
      SIDE_FILTER = f;
      document.querySelectorAll('#sideFilterChips .chip').forEach(c => c.classList.remove('active'));
      if (btn) btn.classList.add('active');
      renderSideTasks();
    }

    function getSideTasksList() {
      return Array.isArray(APP_DATA.sideTasks) ? APP_DATA.sideTasks : [];
    }

    function countStarredPendingSide() {
      return getSideTasksList().filter(t => !t.isDone && t.isStarred).length;
    }

    function sideTaskRowHTML(t) {
      const isOverdue = !t.isDone && t.dueDate && t.dueDate < APP_DATA.today;
      const cls = t.isDone ? 'is-done' : (isOverdue ? 'is-overdue' : (t.isStarred ? 'is-starred' : ''));
      const keyArg = `'${t.id}'`;
      const meta = [];
      if (isOverdue) meta.push(`<span class="badge badge-danger" style="padding:1px 7px; font-size:10px;">مؤجلة من ${esc(t.dueDate)}</span>`);
      else if (t.isStarred && !t.isDone) meta.push(`<span class="badge badge-warn" style="padding:1px 7px; font-size:10px;">★ أولوية اليوم</span>`);
      else if (t.dueDate && !t.isDone) meta.push(`<span>${esc(t.dueDate)}</span>`);
      if (t.isDone && t.completedAt) meta.push(`<span>تمت ${esc(t.completedAt)}</span>`);
      return `<div class="side-row swipeable-row ${cls}" data-swipe-kind="side" data-swipe-id="${esc(t.id)}" data-swipe-done="${t.isDone ? '1' : '0'}">
        <button type="button" class="side-check ${t.isDone ? 'done' : ''}" onclick="toggleSideDone(${keyArg})" title="${t.isDone ? 'إرجاع لمفتوحة' : 'تمت المهمة'}">${t.isDone ? '✓' : ''}</button>
        <div class="side-body">
          <div class="side-title">${esc(t.title)}</div>
          ${meta.length ? `<div class="side-meta">${meta.join('')}</div>` : ''}
        </div>
        <div class="side-actions">
          ${t.isDone ? '' : `<button type="button" class="icon-btn sm ${t.isStarred ? 'starred' : ''}" onclick="toggleSideStar(${keyArg})" title="تمييز ضمن أهم 3 للنهاردة">${t.isStarred ? '★' : '☆'}</button>`}
          ${t.isDone ? '' : `<button type="button" class="icon-btn sm" onclick="openTimerForSideTask(${keyArg})" title="تشغيل مؤقت التركيز">⏱</button>`}
          <button type="button" class="icon-btn sm" onclick="deleteSideTaskUI(${keyArg})" title="حذف">🗑️</button>
        </div>
      </div>`;
    }

    function renderSideTasks() {
      if (IS_READONLY) return;
      const all = getSideTasksList();
      const open = all.filter(t => !t.isDone);
      const starredPending = open.filter(t => t.isStarred);
      const overduePending = open.filter(t => t.dueDate && t.dueDate < APP_DATA.today);
      const done = all.filter(t => t.isDone);



      const fb = document.getElementById('fullSideStarBadge');
      const fc = document.getElementById('btnClearDoneSide');
      const fl = document.getElementById('fullSideTasksList');
      if (fb) fb.textContent = `★ ${starredPending.length} / 3`;
      if (fc) fc.classList.toggle('hidden', done.length === 0);
      if (fl) {
        let view = all.slice();
        if (SIDE_FILTER === 'open') view = open.slice();
        else if (SIDE_FILTER === 'starred') view = starredPending.slice();
        else if (SIDE_FILTER === 'overdue') view = overduePending.slice();
        else if (SIDE_FILTER === 'done') view = done.slice();
        view.sort((a, b) => {
          if (a.isDone !== b.isDone) return Number(a.isDone) - Number(b.isDone);
          if (a.isStarred !== b.isStarred) return Number(b.isStarred) - Number(a.isStarred);
          const oa = (!a.isDone && a.dueDate && a.dueDate < APP_DATA.today) ? 1 : 0;
          const ob = (!b.isDone && b.dueDate && b.dueDate < APP_DATA.today) ? 1 : 0;
          return ob - oa;
        });
        fl.innerHTML = view.length
          ? view.map(sideTaskRowHTML).join('')
          : `<div style="color:var(--muted); font-size:12.5px; text-align:center; padding:14px;">لا توجد مهام في هذا القسم.</div>`;
      }
    }

    // ====== Focus Timer Logic V8 (Full-Screen + Wall-Clock + Wake Lock) ======
    let FOCUS_WAKELOCK = null;
    let LAST_FF_META_KEY = '';

    function getTodayKeyLocal() {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    }
    function getTodayFocusMinutes() {
      try {
        const raw = JSON.parse(localStorage.getItem(FOCUS_STATS_KEY) || '{}');
        if (raw && raw.date === (APP_DATA.today || getTodayKeyLocal())) return Number(raw.minutes) || 0;
      } catch (e) {}
      return 0;
    }
    function addTodayFocusMinutes(mins) {
      if (!mins || mins <= 0) return;
      const key = APP_DATA.today || getTodayKeyLocal();
      const total = Math.round((getTodayFocusMinutes() + mins) * 10) / 10;
      try { localStorage.setItem(FOCUS_STATS_KEY, JSON.stringify({ date: key, minutes: total })); } catch (e) {}
    }
    function formatClock(ms) {
      const totalSec = Math.max(0, Math.round(ms / 1000));
      const h = Math.floor(totalSec / 3600);
      const m = Math.floor((totalSec % 3600) / 60);
      const s = totalSec % 60;
      if (h > 0) return `${h}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
      return `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
    }
    function saveFocusState() {
      try {
        if (FOCUS_STATE) localStorage.setItem(FOCUS_STORAGE_KEY, JSON.stringify(FOCUS_STATE));
        else localStorage.removeItem(FOCUS_STORAGE_KEY);
      } catch (e) {}
    }
    function loadFocusState() {
      if (IS_READONLY) return;
      try {
        const raw = JSON.parse(localStorage.getItem(FOCUS_STORAGE_KEY) || 'null');
        if (raw && raw.active) {
          FOCUS_STATE = raw;
          if (typeof FOCUS_STATE.minimized !== 'boolean') FOCUS_STATE.minimized = false;
          ensureFocusTick();
          updateFocusBarUI();
          syncWakeLock();
        }
      } catch (e) {}
    }
    async function syncWakeLock() {
      const needLock = Boolean(
        FOCUS_STATE && FOCUS_STATE.active && !FOCUS_STATE.minimized && !FOCUS_STATE.paused &&
        !(FOCUS_STATE.mode === 'countdown' && FOCUS_STATE.finishedNotified) &&
        document.visibilityState === 'visible'
      );
      if (needLock) {
        if (!FOCUS_WAKELOCK && navigator.wakeLock && navigator.wakeLock.request) {
          try {
            FOCUS_WAKELOCK = await navigator.wakeLock.request('screen');
            FOCUS_WAKELOCK.addEventListener('release', () => { FOCUS_WAKELOCK = null; });
          } catch (e) { FOCUS_WAKELOCK = null; }
        }
      } else if (FOCUS_WAKELOCK) {
        try { await FOCUS_WAKELOCK.release(); } catch (e) {}
        FOCUS_WAKELOCK = null;
      }
    }
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        if (FOCUS_STATE && FOCUS_STATE.active) {
          tickFocusTimer();
          syncWakeLock();
        }
        if (CURRENT_USER && !IS_READONLY && LAST_DATA_LOADED_AT && (Date.now() - LAST_DATA_LOADED_AT > 15 * 60 * 1000) && !hasAnyOpenModal()) {
          loadAllData(true);
        }
      }
    });
    function exitNativeFullscreenIfAny() {
      try {
        if (document.fullscreenElement && document.exitFullscreen) {
          document.exitFullscreen().catch(() => {});
        }
      } catch (e) {}
    }
    function toggleNativeFullscreen() {
      try {
        const el = document.documentElement;
        if (!document.fullscreenElement) {
          if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
        } else if (document.exitFullscreen) {
          document.exitFullscreen().catch(() => {});
        }
      } catch (e) {}
    }
    document.addEventListener('fullscreenchange', () => {
      const b = document.getElementById('ffNativeFsBtn');
      if (b) b.textContent = document.fullscreenElement ? '🗗' : '⛶';
    });
    document.addEventListener('keydown', (e) => {
      if (!FOCUS_STATE || !FOCUS_STATE.active || FOCUS_STATE.minimized) return;
      const topOpen = ['timerDoneModal','storyModal','timerModal'].some(id => {
        const el = document.getElementById(id);
        return el && !el.classList.contains('hidden');
      });
      if (topOpen) return;
      if (e.key === 'Escape') {
        setFocusMinimized(true);
      } else if (e.code === 'Space' && (e.target === document.body || e.target.id === 'focusFullScreen')) {
        e.preventDefault();
        toggleFocusPause();
      }
    });

    function playFocusChime() {
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (Ctx) {
          const ctx = new Ctx();
          [523.25, 659.25, 783.99].forEach((freq, idx) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.value = freq;
            gain.gain.setValueAtTime(0.001, ctx.currentTime + idx * 0.16);
            gain.gain.exponentialRampToValueAtTime(0.14, ctx.currentTime + idx * 0.16 + 0.03);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.16 + 0.45);
            osc.connect(gain); gain.connect(ctx.destination);
            osc.start(ctx.currentTime + idx * 0.16);
            osc.stop(ctx.currentTime + idx * 0.16 + 0.46);
          });
        }
      } catch (e) {}
      try { if (navigator.vibrate) navigator.vibrate([180, 90, 180]); } catch (e) {}
    }

    function openTimerForAccount(accKey) {
      if (IS_READONLY) return;
      const acc = APP_DATA.accounts.find(a => String(a.id) === String(accKey));
      if (!acc) return;
      openTimerModal('account', acc.id, acc.name);
    }
    function openTimerForSideTask(taskKey) {
      if (IS_READONLY) return;
      const t = getSideTasksList().find(x => String(x.id) === String(taskKey));
      if (!t) return;
      openTimerModal('side_task', t.id, t.title);
    }
    function openTimerModal(targetType, targetId, targetTitle) {
      if (IS_READONLY) return;
      PENDING_TIMER_TARGET = { targetType, targetId, targetTitle };
      document.getElementById('tmTargetLabel').textContent = (targetType === 'account' ? '📁 أكونت: ' : '📝 مهمة: ') + targetTitle;
      document.getElementById('tmTodayTotalBadge').textContent = `Focus Today: ${Math.round(getTodayFocusMinutes())} د`;
      document.getElementById('timerModal').classList.remove('hidden');
    }
    function closeTimerModal() {
      document.getElementById('timerModal').classList.add('hidden');
    }
    function confirmReplaceActiveTimer() {
      if (FOCUS_STATE && FOCUS_STATE.active) {
        return confirm(`فيه مؤقت شغال حالياً على "${FOCUS_STATE.targetTitle}". تحب توقفه وتبدأ مؤقت جديد؟`);
      }
      return true;
    }
    function submitCustomTimer(e) {
      e.preventDefault();
      const mins = parseInt(document.getElementById('tmCustomMins').value, 10);
      if (!mins || mins < 1) return;
      startFocusCountdown(Math.min(360, mins));
    }
    function startFocusCountdown(mins) {
      if (!PENDING_TIMER_TARGET || !confirmReplaceActiveTimer()) return;
      const now = Date.now();
      const durMs = mins * 60000;
      FOCUS_STATE = {
        active: true,
        mode: 'countdown',
        minimized: false,
        targetType: PENDING_TIMER_TARGET.targetType,
        targetId: PENDING_TIMER_TARGET.targetId,
        targetTitle: PENDING_TIMER_TARGET.targetTitle,
        durationMs: durMs,
        startedAtMs: now,
        endTimeMs: now + durMs,
        paused: false,
        remainingMs: durMs,
        finishedNotified: false
      };
      LAST_FF_META_KEY = '';
      closeTimerModal();
      saveFocusState();
      ensureFocusTick();
      updateFocusBarUI();
      syncWakeLock();
    }
    function startFocusStopwatch() {
      if (!PENDING_TIMER_TARGET || !confirmReplaceActiveTimer()) return;
      const now = Date.now();
      FOCUS_STATE = {
        active: true,
        mode: 'stopwatch',
        minimized: false,
        targetType: PENDING_TIMER_TARGET.targetType,
        targetId: PENDING_TIMER_TARGET.targetId,
        targetTitle: PENDING_TIMER_TARGET.targetTitle,
        startedAtMs: now,
        paused: false,
        elapsedMs: 0,
        finishedNotified: false
      };
      LAST_FF_META_KEY = '';
      closeTimerModal();
      saveFocusState();
      ensureFocusTick();
      updateFocusBarUI();
      syncWakeLock();
    }
    function setFocusMinimized(isMin) {
      if (!FOCUS_STATE || !FOCUS_STATE.active) return;
      FOCUS_STATE.minimized = Boolean(isMin);
      if (isMin) exitNativeFullscreenIfAny();
      else LAST_FF_META_KEY = '';
      saveFocusState();
      updateFocusBarUI();
      syncWakeLock();
    }

    function ensureFocusTick() {
      if (FOCUS_INTERVAL) clearInterval(FOCUS_INTERVAL);
      FOCUS_INTERVAL = setInterval(tickFocusTimer, 500);
    }
    function getFocusCurrentMs() {
      if (!FOCUS_STATE) return 0;
      const now = Date.now();
      if (FOCUS_STATE.mode === 'countdown') {
        return FOCUS_STATE.paused ? Math.max(0, FOCUS_STATE.remainingMs) : Math.max(0, FOCUS_STATE.endTimeMs - now);
      }
      return FOCUS_STATE.paused ? (FOCUS_STATE.elapsedMs || 0) : ((FOCUS_STATE.elapsedMs || 0) + (now - FOCUS_STATE.startedAtMs));
    }
    function getFocusWorkedMs() {
      if (!FOCUS_STATE) return 0;
      if (FOCUS_STATE.mode === 'stopwatch') return getFocusCurrentMs();
      return Math.max(0, (FOCUS_STATE.durationMs || 0) - getFocusCurrentMs());
    }
    function tickFocusTimer() {
      if (!FOCUS_STATE || !FOCUS_STATE.active) {
        clearInterval(FOCUS_INTERVAL); FOCUS_INTERVAL = null;
        document.title = ORIG_DOC_TITLE;
        syncWakeLock();
        return;
      }
      updateFocusBarUI();
      if (FOCUS_STATE.mode === 'countdown' && !FOCUS_STATE.paused && !FOCUS_STATE.finishedNotified) {
        if (getFocusCurrentMs() <= 0) {
          FOCUS_STATE.finishedNotified = true;
          FOCUS_STATE.paused = true;
          FOCUS_STATE.remainingMs = 0;
          FOCUS_STATE.minimized = false;
          LAST_FF_META_KEY = '';
          saveFocusState();
          updateFocusBarUI();
          syncWakeLock();
          playFocusChime();
          openTimerDoneModal(true);
        }
      }
    }

    function renderFocusFullScreenMeta(force) {
      const avatarSlot = document.getElementById('ffAvatarSlot');
      const targetNameEl = document.getElementById('ffTargetName');
      const metaEl = document.getElementById('ffTargetMeta');
      const shortcutsEl = document.getElementById('ffShortcuts');
      if (!avatarSlot || !targetNameEl || !metaEl || !shortcutsEl || !FOCUS_STATE) return;

      let acc = null, metaKey = '';
      if (FOCUS_STATE.targetType === 'account') {
        acc = APP_DATA.accounts.find(a => String(a.id) === String(FOCUS_STATE.targetId)) || null;
        if (acc) {
          const rep = acc.fbAdsReport || {};
          const hasAds = Boolean(acc.adAccountId || (Array.isArray(rep.campaigns) && rep.campaigns.length > 0));
          metaKey = [acc.id, acc.name, acc.profilePic || '', isTrackPosts(acc), isTrackStories(acc), isTrackAds(acc), alertCount(acc), acc.fbLiveStoriesCount, acc.stories, acc.status, acc.reviewedToday, acc.reviewedTime || '', hasAds].join('|');
        } else {
          metaKey = 'acc-missing|' + FOCUS_STATE.targetId + '|' + FOCUS_STATE.targetTitle;
        }
      } else {
        metaKey = 'side|' + FOCUS_STATE.targetId + '|' + FOCUS_STATE.targetTitle;
      }

      if (!force && metaKey === LAST_FF_META_KEY) return;
      LAST_FF_META_KEY = metaKey;

      if (FOCUS_STATE.targetType === 'account') {
        if (acc) {
          avatarSlot.innerHTML = avatarHTML(acc, 'lg');
          targetNameEl.textContent = acc.name;
          const pills = [];
          const ac = alertCount(acc);
          if (trackScopeLabel(acc)) pills.push(trackBadgeHTML(acc));
          if (isTrackAds(acc) && ac > 0) pills.push(`<span class="badge badge-danger">🚨 ${ac} تنبيه إعلاني</span>`);
          if (isTrackStories(acc) && acc.fbLiveStoriesCount === 0 && acc.stories !== 'متوقف') pills.push(`<span class="badge badge-danger">No Live Story</span>`);
          if (isTrackPosts(acc) && acc.status === 'متأخر - انشر فوراً') pills.push(`<span class="badge badge-danger">📝 نشر متأخر</span>`);
          else if (isTrackPosts(acc) && acc.status === 'مطلوب النهاردة') pills.push(`<span class="badge badge-warn">📝 مطلوب بوست اليوم</span>`);
          if (acc.reviewedToday) pills.push(`<span class="badge badge-ok">✅ تمت المراجعة اليوم</span>`);
          metaEl.innerHTML = pills.join('');

          const rep = acc.fbAdsReport || {};
          const hasAds = Boolean(acc.adAccountId || (Array.isArray(rep.campaigns) && rep.campaigns.length > 0));
          const btns = [
            `<button type="button" class="btn btn-secondary btn-sm" onclick="openAccountFromFocus()">📂 البروفايل</button>`,
            (isTrackAds(acc) && hasAds) ? `<button type="button" class="btn btn-blue btn-sm" onclick="openCampaignsFromFocus()">📊 الحملات</button>` : '',
            isTrackStories(acc) ? `<button type="button" class="btn btn-purple btn-sm" onclick="openStoryModal('${acc.id}')">📱 ستوري</button>` : '',
            reviewBtnHTML(acc, false)
          ];
          shortcutsEl.innerHTML = btns.filter(Boolean).join('');
        } else {
          avatarSlot.innerHTML = `<span class="avatar-fallback avatar-lg">📁</span>`;
          targetNameEl.textContent = FOCUS_STATE.targetTitle;
          metaEl.innerHTML = '';
          shortcutsEl.innerHTML = '';
        }
      } else {
        avatarSlot.innerHTML = `<span class="avatar-fallback avatar-lg" style="background:rgba(245,158,11,0.18); color:#fcd34d; border-color:rgba(245,158,11,0.45);">📝</span>`;
        targetNameEl.textContent = FOCUS_STATE.targetTitle;
        metaEl.innerHTML = `<span class="badge badge-warn">مهمة جانبية</span>`;
        shortcutsEl.innerHTML = `<button type="button" class="btn btn-secondary btn-sm" onclick="openSideTasksFromFocus()">📝 قائمة المهام الجانبية</button>`;
      }
    }

    function openAccountFromFocus() {
      if (!FOCUS_STATE || FOCUS_STATE.targetType !== 'account') return;
      const tid = FOCUS_STATE.targetId;
      setFocusMinimized(true);
      openAccountModal(tid, 'summary');
    }
    function openCampaignsFromFocus() {
      if (!FOCUS_STATE || FOCUS_STATE.targetType !== 'account') return;
      const tid = FOCUS_STATE.targetId;
      setFocusMinimized(true);
      openCampaignsModal(tid);
    }
    function openSideTasksFromFocus() {
      setFocusMinimized(true);
      openSideTasksTab();
    }

    function updateFocusBarUI() {
      const bar = document.getElementById('focusTimerBar');
      const full = document.getElementById('focusFullScreen');
      if (!bar || !full) return;

      if (!FOCUS_STATE || !FOCUS_STATE.active || IS_READONLY) {
        bar.classList.add('hidden');
        full.classList.add('hidden');
        document.body.classList.remove('has-focus-bar', 'has-focus-full');
        document.title = ORIG_DOC_TITLE;
        return;
      }

      const currentMs = getFocusCurrentMs();
      const isDone = FOCUS_STATE.mode === 'countdown' && FOCUS_STATE.finishedNotified && currentMs <= 0;
      const isPaused = Boolean(FOCUS_STATE.paused && !isDone);
      const clockTxt = formatClock(currentMs);
      const displayClock = FOCUS_STATE.mode === 'stopwatch' ? ('+' + clockTxt) : clockTxt;
      const prefix = FOCUS_STATE.targetType === 'account' ? '📁 ' : '📝 ';

      document.title = isDone ? ('Session Complete — ' + ORIG_DOC_TITLE) : `⏱ ${clockTxt} — ${FOCUS_STATE.targetTitle}`;

      const natBtn = document.getElementById('ffNativeFsBtn');
      if (natBtn) {
        natBtn.classList.toggle('hidden', !document.documentElement.requestFullscreen);
        natBtn.textContent = document.fullscreenElement ? '🗗' : '⛶';
      }

      if (!FOCUS_STATE.minimized) {
        bar.classList.add('hidden');
        full.classList.remove('hidden');
        document.body.classList.remove('has-focus-bar');
        document.body.classList.add('has-focus-full');

        full.classList.toggle('is-paused', isPaused);
        full.classList.toggle('is-done', isDone);

        const stTxt = isDone ? 'خلص الوقت!' : (isPaused ? 'Paused' : (FOCUS_STATE.mode === 'stopwatch' ? 'Stopwatch' : 'Focusing'));
        document.getElementById('ffStatusText').textContent = stTxt;
        document.getElementById('ffTodayTotalBadge').textContent = `Focus Today: ${Math.round(getTodayFocusMinutes())} د`;

        const ffClockEl = document.getElementById('ffClock');
        ffClockEl.textContent = displayClock;
        ffClockEl.classList.toggle('is-hours', clockTxt.length > 5);

        const pWrap = document.getElementById('ffProgressWrap');
        const pFill = document.getElementById('ffProgressFill');
        const subNote = document.getElementById('ffSubNote');
        if (FOCUS_STATE.mode === 'countdown') {
          pWrap.classList.remove('hidden');
          const dur = Math.max(1, FOCUS_STATE.durationMs || 1);
          const pct = Math.min(100, Math.max(0, (currentMs / dur) * 100));
          pFill.style.width = pct + '%';
          const totalMins = Math.round(dur / 60000);
          subNote.textContent = isDone
            ? 'انتهت جلسة التركيز — اختار تكمل +5 د أو تقفل المراجعة'
            : `المدة الإجمالية: ${totalMins} دقيقة`;
        } else {
          pWrap.classList.add('hidden');
          subNote.textContent = isPaused ? 'العدّاد التصاعدي Paused' : 'بيحسب وقت شغلك الفعلي تصاعدياً';
        }

        const ffPauseBtn = document.getElementById('ffPauseBtn');
        ffPauseBtn.textContent = isDone ? '➕ +5 د' : (isPaused ? 'Resume' : 'Pause');
        document.getElementById('ffPlus5Btn').classList.toggle('hidden', FOCUS_STATE.mode !== 'countdown' || isDone);

        renderFocusFullScreenMeta(false);
      } else {
        full.classList.add('hidden');
        bar.classList.remove('hidden');
        document.body.classList.remove('has-focus-full');
        document.body.classList.add('has-focus-bar');

        bar.classList.toggle('is-paused', isPaused);
        bar.classList.toggle('is-done', isDone);
        document.getElementById('fbTargetName').textContent = prefix + FOCUS_STATE.targetTitle;
        document.getElementById('fbClock').textContent = displayClock;
        document.getElementById('fbPauseBtn').textContent = isPaused || isDone ? '▶️' : '⏸';
        document.getElementById('fbPlus5Btn').classList.toggle('hidden', FOCUS_STATE.mode !== 'countdown');
      }
    }

    function toggleFocusPause() {
      if (!FOCUS_STATE) return;
      const now = Date.now();
      if (FOCUS_STATE.mode === 'countdown' && FOCUS_STATE.finishedNotified && getFocusCurrentMs() <= 0) {
        addFocusMinutes(5); return;
      }
      if (FOCUS_STATE.paused) {
        FOCUS_STATE.paused = false;
        if (FOCUS_STATE.mode === 'countdown') FOCUS_STATE.endTimeMs = now + Math.max(0, FOCUS_STATE.remainingMs);
        else FOCUS_STATE.startedAtMs = now;
      } else {
        FOCUS_STATE.paused = true;
        if (FOCUS_STATE.mode === 'countdown') FOCUS_STATE.remainingMs = Math.max(0, FOCUS_STATE.endTimeMs - now);
        else FOCUS_STATE.elapsedMs = (FOCUS_STATE.elapsedMs || 0) + (now - FOCUS_STATE.startedAtMs);
      }
      saveFocusState(); updateFocusBarUI(); syncWakeLock();
    }
    function addFocusMinutes(mins) {
      if (!FOCUS_STATE || FOCUS_STATE.mode !== 'countdown') return;
      const addMs = mins * 60000;
      const now = Date.now();
      FOCUS_STATE.durationMs = (FOCUS_STATE.durationMs || 0) + addMs;
      FOCUS_STATE.finishedNotified = false;
      if (FOCUS_STATE.paused) {
        FOCUS_STATE.remainingMs = Math.max(0, FOCUS_STATE.remainingMs) + addMs;
        FOCUS_STATE.paused = false;
        FOCUS_STATE.endTimeMs = now + FOCUS_STATE.remainingMs;
      } else {
        FOCUS_STATE.endTimeMs = Math.max(now, FOCUS_STATE.endTimeMs) + addMs;
      }
      document.getElementById('timerDoneModal').classList.add('hidden');
      saveFocusState(); ensureFocusTick(); updateFocusBarUI(); syncWakeLock();
      showToast(`+${mins} د زيادة على "${FOCUS_STATE.targetTitle}"`);
    }
    function onFocusBarClick() {
      setFocusMinimized(false);
    }
    function finishFocusEarly() {
      if (!FOCUS_STATE) return;
      if (!FOCUS_STATE.paused) toggleFocusPause();
      openTimerDoneModal(false);
    }
    function cancelFocusTimer() {
      if (!FOCUS_STATE) return;
      const workedMs = getFocusWorkedMs();
      if (workedMs >= 15000 && !confirm('إيقاف المؤقت الحالي؟ (لو اشتغلت دقيقتين أو أكتر هيتسجل وقتك تلقائياً للبراند)')) return;
      const mins = Math.round((workedMs / 60000) * 10) / 10;
      if (mins >= 2) {
        addTodayFocusMinutes(mins);
        if (FOCUS_STATE.targetType === 'account' && FOCUS_STATE.targetId && typeof logAutoAccountMinutes === 'function') {
          logAutoAccountMinutes(FOCUS_STATE.targetId, mins, 'وقت فعلي من Focus Timer');
        }
      }
      exitNativeFullscreenIfAny();
      FOCUS_STATE = null; LAST_FF_META_KEY = ''; saveFocusState(); updateFocusBarUI(); syncWakeLock();
    }
    function openTimerDoneModal(isTimeUp) {
      if (!FOCUS_STATE) return;
      document.getElementById('tdmHeading').textContent = isTimeUp ? 'خلص الوقت!' : 'إنهاء جلسة التركيز';
      const prefix = FOCUS_STATE.targetType === 'account' ? '📁 أكونت: ' : '📝 مهمة: ';
      document.getElementById('tdmTargetName').textContent = prefix + FOCUS_STATE.targetTitle;
      document.getElementById('tdmElapsedText').textContent = formatClock(getFocusWorkedMs());

      const btns = [];
      if (FOCUS_STATE.mode === 'countdown') {
        btns.push(`<button type="button" class="btn btn-purple" onclick="addFocusMinutes(5)">+5 د زيادة</button>`);
      }
      if (FOCUS_STATE.targetType === 'account') {
        const acc = APP_DATA.accounts.find(a => String(a.id) === String(FOCUS_STATE.targetId));
        if (acc && !acc.reviewedToday) {
          btns.push(`<button type="button" class="btn btn-primary" onclick="closeTimerDoneModal(true)">Done + مراجعة اليوم</button>`);
        }
        btns.push(`<button type="button" class="btn btn-secondary" onclick="closeTimerDoneModal(false)">إنهاء التايمر فقط</button>`);
      } else {
        const st = getSideTasksList().find(t => String(t.id) === String(FOCUS_STATE.targetId));
        if (st && !st.isDone) {
          btns.push(`<button type="button" class="btn btn-primary" onclick="closeTimerDoneModal(true)">Done المهمة</button>`);
        }
        btns.push(`<button type="button" class="btn btn-secondary" onclick="closeTimerDoneModal(false)">إنهاء التايمر فقط</button>`);
      }
      document.getElementById('tdmActions').innerHTML = btns.join('');
      document.getElementById('timerDoneModal').classList.remove('hidden');
    }
    function closeTimerDoneModal(markComplete) {
      document.getElementById('timerDoneModal').classList.add('hidden');
      if (!FOCUS_STATE) return;
      const workedMins = Math.round((getFocusWorkedMs() / 60000) * 10) / 10;
      if (workedMins >= 0.2) addTodayFocusMinutes(workedMins);
      const tType = FOCUS_STATE.targetType, tId = FOCUS_STATE.targetId;
      if (tType === 'account' && tId && workedMins >= 0.5) {
        logAutoAccountMinutes(tId, workedMins, 'جلسة Focus Timer');
      }
      exitNativeFullscreenIfAny();
      FOCUS_STATE = null; LAST_FF_META_KEY = ''; saveFocusState(); updateFocusBarUI(); syncWakeLock();
      if (markComplete) {
        if (tType === 'account') {
          const acc = APP_DATA.accounts.find(a => String(a.id) === String(tId));
          if (acc && !acc.reviewedToday) toggleReview(acc.id);
        } else if (tType === 'side_task') {
          const st = getSideTasksList().find(t => String(t.id) === String(tId));
          if (st && !st.isDone) toggleSideDone(st.id);
        }
      }
    }

    async function submitSideTask(e, ctx) {
      e.preventDefault();
      const inp = document.getElementById(ctx === 'home' ? 'sideInputHome' : 'sideInputFull');
      const title = (inp ? inp.value : '').trim();
      if (!title) return;
      let isStar = ctx === 'home' ? SIDE_ADD_STAR_HOME : SIDE_ADD_STAR_FULL;
      if (isStar && countStarredPendingSide() >= 3) {
        isStar = false;
        showToast('عندك 3 مهام بأولوية اليوم بالفعل — اتضافت في القائمة العادية.');
      }
      inp.value = '';
      if (ctx === 'home' && SIDE_ADD_STAR_HOME) toggleSideAddStar('home');
      if (ctx === 'full' && SIDE_ADD_STAR_FULL) toggleSideAddStar('full');
      const sPayload = { title, due_date: APP_DATA.today, is_starred: isStar, is_done: false };
      const applyLocalSide = () => {
        if (!Array.isArray(APP_DATA.sideTasks)) APP_DATA.sideTasks = [];
        APP_DATA.sideTasks.unshift({ id: 'local_' + Date.now(), dueDate: APP_DATA.today, title, isStarred: isStar, isDone: false, completedAt: '' });
        if (typeof saveOfflineSnapshot === 'function') saveOfflineSnapshot();
        renderSideTasks();
      };
      if (!navigator.onLine && typeof enqueueOfflineAction === 'function') {
        applyLocalSide();
        enqueueOfflineAction({ kind: 'insert_side_task', payload: sPayload, label: `مهمة جانبية: ${title.slice(0, 24)}` });
        return;
      }
      if (!sPayload.client_op_id && typeof makeClientOpId === 'function') {
        sPayload.client_op_id = makeClientOpId() + ':side';
      }
      try {
        const { data, error } = await sb.from('side_tasks').insert(sPayload).select().single();
        if (error && !(String(error.code) === '23505' && /client_op_id/i.test(String(error.message || '') + String(error.details || '')))) throw error;
        if (!data) { await loadAllData(true); return; }
        if (!Array.isArray(APP_DATA.sideTasks)) APP_DATA.sideTasks = [];
        APP_DATA.sideTasks.unshift({
          id: data.id, dueDate: String(data.due_date || APP_DATA.today).slice(0, 10),
          title: data.title, isStarred: Boolean(data.is_starred), isDone: false, completedAt: ''
        });
        renderSideTasks();
        showToast('✅ اتضافت المهمة الجانبية');
      } catch (err) {
        if (typeof isOfflineNetworkError === 'function' && isOfflineNetworkError(err) && typeof enqueueOfflineAction === 'function') {
          applyLocalSide();
          enqueueOfflineAction({ kind: 'insert_side_task', payload: sPayload, label: `مهمة جانبية: ${title.slice(0, 24)}` });
        } else { showToast('تأكد من تشغيل supabase_update_v9.3.sql: ' + err.message); }
      }
    }

    async function toggleSideDone(id) {
      const t = getSideTasksList().find(x => x.id === id); if (!t) return;
      const next = !t.isDone;
      t.isDone = next; t.completedAt = next ? APP_DATA.today : '';
      renderSideTasks();
      if ((!navigator.onLine || String(id).startsWith('local_')) && typeof enqueueOfflineAction === 'function') {
        if (typeof saveOfflineSnapshot === 'function') saveOfflineSnapshot();
        if (!String(id).startsWith('local_')) enqueueOfflineAction({ kind: 'side_done', id, isDone: next, completedAt: next ? APP_DATA.today : null, label: 'تحديث مهمة جانبية' });
        return;
      }
      try {
        const { error } = await sb.from('side_tasks').update({ is_done: next, completed_at: next ? APP_DATA.today : null }).eq('id', id);
        if (error) throw error;
      } catch (err) {
        if (typeof isOfflineNetworkError === 'function' && isOfflineNetworkError(err) && typeof enqueueOfflineAction === 'function') {
          if (typeof saveOfflineSnapshot === 'function') saveOfflineSnapshot();
          enqueueOfflineAction({ kind: 'side_done', id, isDone: next, completedAt: next ? APP_DATA.today : null, label: 'تحديث مهمة جانبية' });
        } else { t.isDone = !next; renderSideTasks(); showToast(err.message); }
      }
    }

    async function toggleSideStar(id) {
      const t = getSideTasksList().find(x => x.id === id); if (!t || t.isDone) return;
      const next = !t.isStarred;
      if (next && countStarredPendingSide() >= 3) {
        showToast('عندك 3 مهام بأولوية اليوم بالفعل — خلّص واحدة أو شيل نجمتها الأول');
        return;
      }
      t.isStarred = next;
      renderSideTasks();
      try {
        const { error } = await sb.from('side_tasks').update({ is_starred: next }).eq('id', id);
        if (error) throw error;
      } catch (err) { t.isStarred = !next; renderSideTasks(); showToast(err.message); }
    }

    async function deleteSideTaskUI(id) {
      if (!confirm('حذف المهمة الجانبية دي؟')) return;
      try {
        const { error } = await sb.from('side_tasks').delete().eq('id', id);
        if (error) throw error;
        APP_DATA.sideTasks = getSideTasksList().filter(x => x.id !== id);
        renderSideTasks();
        showToast('🗑️ تم حذف المهمة');
      } catch (err) { showToast(err.message); }
    }

    async function clearDoneSideTasks() {
      if (!confirm('حذف كل المهام الجانبية المكتملة؟')) return;
      setLoading(true);
      try {
        const { error } = await sb.from('side_tasks').delete().eq('user_id', CURRENT_USER.id).eq('is_done', true);
        if (error) throw error;
        APP_DATA.sideTasks = getSideTasksList().filter(x => !x.isDone);
        renderSideTasks();
        setLoading(false);
        showToast('🧹 تم حذف المهام المكتملة');
      } catch (err) { setLoading(false); showToast(err.message); }
    }


    // ============================================================
    // V13.0: Work Session ("بداية شغل"), Smart Top-up WA, Token Expiry,
    //        Background Auto-Archive, Weekly Digest & End-of-Day Recap
    // ============================================================
    const WS_STORAGE_KEY = 'smm_work_session_v113';
    let WS_STATE = { active: [], queue: [] };
    let WS_TICK_INT = null;

    function loadWorkSessionStorage() {
      try {
        const raw = JSON.parse(localStorage.getItem(WS_STORAGE_KEY) || 'null');
        if (raw && Array.isArray(raw.active) && Array.isArray(raw.queue)) {
          WS_STATE = { active: raw.active.slice(0, 3), queue: raw.queue };
        }
      } catch (e) { WS_STATE = { active: [], queue: [] }; }
    }
    function saveWorkSessionStorage() {
      try { localStorage.setItem(WS_STORAGE_KEY, JSON.stringify(WS_STATE)); } catch (e) {}
    }

    function getWsSlotCurrentMs(slot, nowMs) {
      const base = Number(slot.elapsedBeforeMs || 0) + (slot.paused ? 0 : Math.max(0, nowMs - Number(slot.startedAt || nowMs)));
      if (slot.mode === 'countdown') {
        const dur = Math.max(60000, Number(slot.durationMs || 1500000));
        return Math.max(0, dur - base);
      }
      return base;
    }
    function getWsSlotElapsedMs(slot, nowMs) {
      const raw = Number(slot.elapsedBeforeMs || 0) + (slot.paused ? 0 : Math.max(0, nowMs - Number(slot.startedAt || nowMs)));
      if (slot.mode === 'countdown') return Math.min(Number(slot.durationMs || raw), raw);
      return raw;
    }

    function initWorkSessionState() {
      if (IS_READONLY) return;
      loadWorkSessionStorage();
      updateWorkSessionTick();
      ensureWsTicker();
    }

    function ensureWsTicker() {
      if (WS_TICK_INT) clearInterval(WS_TICK_INT);
      WS_TICK_INT = setInterval(updateWorkSessionTick, 1000);
    }

    function updateWorkSessionTick() {
      if (IS_READONLY) return;
      const nowMs = Date.now();
      let newlyDone = false;
      WS_STATE.active.forEach(slot => {
        if (slot.mode === 'countdown' && !slot.paused && !slot.finished) {
          if (getWsSlotCurrentMs(slot, nowMs) <= 0) {
            slot.finished = true;
            slot.paused = true;
            slot.elapsedBeforeMs = Number(slot.durationMs || 0);
            newlyDone = true;
          }
        }
      });
      if (newlyDone) {
        saveWorkSessionStorage();
        playFocusChime();
        showToast('⏰ انتهى أحد تايمرات «بداية شغل»!');
      }
      renderWorkSessionTopbarAndBar(nowMs);
      const modal = document.getElementById('workSessionModal');
      if (modal && !modal.classList.contains('hidden')) {
        if (newlyDone) renderWorkSessionModal();
        else refreshWsLiveClocks(nowMs);
      }
    }

    function refreshWsLiveClocks(nowMs) {
      WS_STATE.active.forEach(slot => {
        const el = document.getElementById('wsClock_' + slot.id);
        if (el) el.textContent = formatClock(getWsSlotCurrentMs(slot, nowMs));
      });
    }

    function renderWorkSessionTopbarAndBar(nowMs) {
      const topBtn = document.getElementById('wsTopbarBtn');
      const topLbl = document.getElementById('wsTopbarLabel');
      const bar = document.getElementById('workSessionBar');
      const cnt = WS_STATE.active.length;
      if (topBtn && topLbl) {
        topBtn.classList.toggle('is-running', cnt > 0);
        topLbl.textContent = cnt > 0 ? `شغال (${cnt})` : 'بداية شغل';
      }
      if (typeof updateDynamicIsland === 'function') updateDynamicIsland();
      if (!bar) return;
      const modalOpen = document.getElementById('workSessionModal') && !document.getElementById('workSessionModal').classList.contains('hidden');
      if (!cnt || modalOpen) {
        bar.classList.add('hidden');
        return;
      }
      bar.classList.remove('hidden');
      bar.innerHTML = WS_STATE.active.map(slot => {
        const cls = slot.finished ? 'is-done' : (slot.paused ? 'is-paused' : '');
        const clk = formatClock(getWsSlotCurrentMs(slot, nowMs));
        return `<span class="ws-float-pill ${cls}"><span class="ws-float-name">${esc(slot.title)}</span><span>${clk}</span></span>`;
      }).join('');
    }

    function openWorkSessionModal() {
      if (IS_READONLY) return;
      closeAllPopovers();
      loadWorkSessionStorage();
      populateWsSelectors();
      const m = document.getElementById('workSessionModal');
      if (m) m.classList.remove('hidden');
      renderWorkSessionModal();
      renderWorkSessionTopbarAndBar(Date.now());
    }
    function closeWorkSessionModal() {
      const m = document.getElementById('workSessionModal');
      if (m) m.classList.add('hidden');
      renderWorkSessionTopbarAndBar(Date.now());
    }

    function populateWsSelectors() {
      const accSel = document.getElementById('wsAccountSelect');
      if (accSel) {
        const accs = APP_DATA.accounts || [];
        accSel.innerHTML = accs.length
          ? accs.map(a => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('')
          : '<option value="">لا توجد حسابات</option>';
      }
      const taskSel = document.getElementById('wsTaskSelect');
      if (taskSel) {
        const opts = [];
        (APP_DATA.tasks || []).filter(t => t.status !== 'تم').forEach(t => {
          opts.push(`<option value="task:${esc(t.id)}">[${esc(t.accountName || 'عام')}] ${esc(t.details || t.type || 'مهمة')}</option>`);
        });
        (APP_DATA.sideTasks || []).filter(t => !t.isDone).forEach(t => {
          opts.push(`<option value="side:${esc(t.id)}">[جانبية] ${esc(t.title)}</option>`);
        });
        taskSel.innerHTML = opts.length ? opts.join('') : '<option value="">لا توجد مهام مفتوحة</option>';
      }
      onWsSourceTypeChange();
      onWsTimerModeChange();
    }

    function onWsSourceTypeChange() {
      const src = (document.getElementById('wsSourceType') || {}).value || 'account';
      const aw = document.getElementById('wsAccountWrap');
      const tw = document.getElementById('wsTaskWrap');
      if (aw) aw.classList.toggle('hidden', src !== 'account');
      if (tw) tw.classList.toggle('hidden', src !== 'task');
    }
    function onWsTimerModeChange() {
      const md = (document.getElementById('wsTimerMode') || {}).value || 'countdown';
      const mw = document.getElementById('wsMinutesWrap');
      if (mw) mw.classList.toggle('hidden', md !== 'countdown');
    }
    function setWsQuickMins(m) {
      const sel = document.getElementById('wsTimerMode');
      const inp = document.getElementById('wsMinutesInput');
      if (sel) sel.value = 'countdown';
      if (inp) inp.value = String(m);
      onWsTimerModeChange();
    }

    function addWsItem(startNow) {
      const src = (document.getElementById('wsSourceType') || {}).value || 'account';
      const customTxt = String((document.getElementById('wsCustomTitle') || {}).value || '').trim();
      const mode = (document.getElementById('wsTimerMode') || {}).value || 'countdown';
      const mins = Math.max(1, Math.min(360, Number((document.getElementById('wsMinutesInput') || {}).value) || 25));

      let title = customTxt;
      let accId = '';
      if (src === 'account') {
        accId = String((document.getElementById('wsAccountSelect') || {}).value || '');
        const acc = (APP_DATA.accounts || []).find(a => String(a.id) === accId);
        if (!acc && !title) { showToast('اختر حساباً أو اكتب اسم المهمة'); return; }
        title = acc ? (customTxt ? `${acc.name} — ${customTxt}` : acc.name) : customTxt;
      } else if (src === 'task') {
        const val = String((document.getElementById('wsTaskSelect') || {}).value || '');
        if (!val && !title) { showToast('لا توجد مهمة محددة'); return; }
        if (val.startsWith('task:')) {
          const t = (APP_DATA.tasks || []).find(x => String(x.id) === val.slice(5));
          if (t) {
            const acc = (APP_DATA.accounts || []).find(a => a.name === t.accountName);
            accId = acc ? String(acc.id) : '';
            title = customTxt || `${t.accountName ? t.accountName + ' — ' : ''}${t.details || t.type}`;
          }
        } else if (val.startsWith('side:')) {
          const st = (APP_DATA.sideTasks || []).find(x => String(x.id) === val.slice(5));
          if (st) title = customTxt || st.title;
        }
      }
      if (!title) { showToast('اكتب عنوان المهمة أولاً'); return; }

      const item = {
        id: 'ws_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        title, accId, mode,
        durationMs: mode === 'countdown' ? mins * 60000 : 0,
        elapsedBeforeMs: 0, startedAt: Date.now(), paused: false, finished: false
      };

      if (startNow) {
        if (WS_STATE.active.length >= 3) {
          WS_STATE.queue.unshift(item);
          showToast('الحد الأقصى 3 تايمرات شغالة سوا — تمت إضافتها أول طابور الانتظار');
        } else {
          WS_STATE.active.push(item);
        }
      } else {
        WS_STATE.queue.push(item);
      }

      const ct = document.getElementById('wsCustomTitle');
      if (ct) ct.value = '';
      saveWorkSessionStorage();
      renderWorkSessionModal();
      renderWorkSessionTopbarAndBar(Date.now());
    }

    function startWsFromQueue(id) {
      if (WS_STATE.active.length >= 3) {
        showToast('أقصى عدد شغال في نفس الوقت هو 3 تايمرات — خلّص أو قفّل واحد الأول.');
        return;
      }
      const idx = WS_STATE.queue.findIndex(x => x.id === id);
      if (idx < 0) return;
      const item = WS_STATE.queue.splice(idx, 1)[0];
      item.startedAt = Date.now();
      item.elapsedBeforeMs = 0;
      item.paused = false;
      item.finished = false;
      WS_STATE.active.push(item);
      saveWorkSessionStorage();
      renderWorkSessionModal();
      renderWorkSessionTopbarAndBar(Date.now());
    }

    function moveWsQueue(id, dir) {
      const idx = WS_STATE.queue.findIndex(x => x.id === id);
      if (idx < 0) return;
      const target = idx + dir;
      if (target < 0 || target >= WS_STATE.queue.length) return;
      const tmp = WS_STATE.queue[idx];
      WS_STATE.queue[idx] = WS_STATE.queue[target];
      WS_STATE.queue[target] = tmp;
      saveWorkSessionStorage();
      renderWorkSessionModal();
    }

    function removeWsQueue(id) {
      WS_STATE.queue = WS_STATE.queue.filter(x => x.id !== id);
      saveWorkSessionStorage();
      renderWorkSessionModal();
    }

    function clearWorkQueue() {
      if (!WS_STATE.queue.length) return;
      WS_STATE.queue = [];
      saveWorkSessionStorage();
      renderWorkSessionModal();
    }

    function toggleWsSlotPause(id) {
      const slot = WS_STATE.active.find(x => x.id === id);
      if (!slot || slot.finished) return;
      const nowMs = Date.now();
      if (slot.paused) {
        slot.startedAt = nowMs;
        slot.paused = false;
      } else {
        slot.elapsedBeforeMs = Number(slot.elapsedBeforeMs || 0) + Math.max(0, nowMs - Number(slot.startedAt || nowMs));
        slot.paused = true;
      }
      saveWorkSessionStorage();
      renderWorkSessionModal();
      renderWorkSessionTopbarAndBar(nowMs);
    }

    function extendWsSlot(id, addMins) {
      const slot = WS_STATE.active.find(x => x.id === id);
      if (!slot || slot.mode !== 'countdown') return;
      slot.durationMs = Number(slot.durationMs || 0) + addMins * 60000;
      if (slot.finished) {
        slot.finished = false;
        slot.paused = false;
        slot.startedAt = Date.now();
      }
      saveWorkSessionStorage();
      renderWorkSessionModal();
      renderWorkSessionTopbarAndBar(Date.now());
    }

    function cancelWsSlot(id) {
      const slot = WS_STATE.active.find(x => x.id === id);
      if (slot) {
        const mins = Math.round((getWsSlotElapsedMs(slot, Date.now()) / 60000) * 10) / 10;
        if (mins >= 2) {
          addTodayFocusMinutes(mins);
          if (slot.accId && typeof logAutoAccountMinutes === 'function') {
            logAutoAccountMinutes(slot.accId, mins, `وقت فعلي من «بداية شغل»: ${slot.title}`);
          }
        }
      }
      WS_STATE.active = WS_STATE.active.filter(x => x.id !== id);
      saveWorkSessionStorage();
      renderWorkSessionModal();
      renderWorkSessionTopbarAndBar(Date.now());
    }

    async function completeWsSlot(id) {
      const idx = WS_STATE.active.findIndex(x => x.id === id);
      if (idx < 0) return;
      const slot = WS_STATE.active[idx];
      const elapsedMins = Math.max(1, Math.round(getWsSlotElapsedMs(slot, Date.now()) / 60000));
      addTodayFocusMinutes(elapsedMins);
      WS_STATE.active.splice(idx, 1);
      saveWorkSessionStorage();
      renderWorkSessionModal();
      renderWorkSessionTopbarAndBar(Date.now());

      if (slot.accId && !IS_READONLY) {
        const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(slot.accId));
        if (acc) {
          try {
            const rep = buildUpdatedReportWithLog(acc, 'work', `جلسة «بداية شغل» مكتملة (${elapsedMins} دقيقة): ${slot.title}`);
            const ym = String(APP_DATA.today || '').slice(0, 7) || new Date().toISOString().slice(0, 7);
            if (!rep._meta.workMinutesLog || typeof rep._meta.workMinutesLog !== 'object') rep._meta.workMinutesLog = {};
            rep._meta.workMinutesLog[ym] = Math.round((Number(rep._meta.workMinutesLog[ym]) || 0) + elapsedMins);
            await sb.from('accounts').update({ fb_ads_report: rep }).eq('id', acc.id);
            acc.fbAdsReport = normalizeAdsReport(rep);
          } catch (e) {}
        }
      }
      showToast(`✅ تم إنجاز "${slot.title}" (+${elapsedMins} دقيقة تركيز)`);
    }

    // Optional Auto-Fill Queue (strictly user-triggered!)
    function autoFillWorkQueue() {
      const existingKeys = new Set([
        ...WS_STATE.active.map(x => `${x.accId}:${x.title}`),
        ...WS_STATE.queue.map(x => `${x.accId}:${x.title}`)
      ]);
      const candidates = [];
      (APP_DATA.accounts || []).forEach(a => {
        if (isTrackAds(a) && alertCount(a) > 0) {
          candidates.push({ title: `${a.name} — متابعة تنبيهات الإعلانات`, accId: String(a.id), mode: 'countdown', mins: 20 });
        }
      });
      (APP_DATA.accounts || []).forEach(a => {
        if (isTrackPosts(a) && (a.status === 'متأخر - انشر فوراً' || a.status === 'مطلوب النهاردة')) {
          candidates.push({ title: `${a.name} — تجهيز ونشر بوست اليوم`, accId: String(a.id), mode: 'countdown', mins: 30 });
        } else if (isTrackStories(a) && a.stories !== 'متوقف' && (a.fbLiveStoriesCount === 0 || isStoryUrgent(a))) {
          candidates.push({ title: `${a.name} — تجهيز وجدولة ستوري`, accId: String(a.id), mode: 'countdown', mins: 15 });
        }
      });
      (APP_DATA.tasks || []).filter(t => t.status !== 'تم').slice(0, 6).forEach(t => {
        const acc = (APP_DATA.accounts || []).find(a => a.name === t.accountName);
        candidates.push({
          title: `${t.accountName ? t.accountName + ' — ' : ''}${t.details || t.type}`,
          accId: acc ? String(acc.id) : '',
          mode: 'countdown', mins: 25
        });
      });

      let added = 0;
      candidates.forEach(c => {
        const key = `${c.accId}:${c.title}`;
        if (existingKeys.has(key) || added >= 8) return;
        existingKeys.add(key);
        WS_STATE.queue.push({
          id: 'ws_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6) + '_' + added,
          title: c.title, accId: c.accId, mode: c.mode,
          durationMs: c.mins * 60000, elapsedBeforeMs: 0, startedAt: Date.now(), paused: false, finished: false
        });
        added++;
      });
      saveWorkSessionStorage();
      renderWorkSessionModal();
      showToast(added ? `✨ تم تجهيز ${added} عنصر في طابور الانتظار` : 'لا توجد أولويات إضافية جديدة لإضافتها.');
    }

    function renderWorkSessionModal() {
      const nowMs = Date.now();
      const fBadge = document.getElementById('wsFocusTodayBadge');
      if (fBadge) fBadge.textContent = `تركيز اليوم: ${Math.round(getTodayFocusMinutes())} د`;
      const aBadge = document.getElementById('wsActiveCountBadge');
      if (aBadge) aBadge.textContent = `${WS_STATE.active.length} / 3`;
      const qBadge = document.getElementById('wsQueueCountBadge');
      if (qBadge) qBadge.textContent = String(WS_STATE.queue.length);

      const slotsEl = document.getElementById('wsActiveSlots');
      if (slotsEl) {
        if (!WS_STATE.active.length) {
          slotsEl.innerHTML = `<div class="ws-empty-slots">لا يوجد شغل مفتوح حالياً — اضغط <strong>▶ ابدأ فوراً</strong> بالأعلى أو اختر عنصر من طابور الانتظار (يمكنك تشغيل حتى 3 تايمرات في نفس الوقت).</div>`;
        } else {
          slotsEl.innerHTML = `<div class="ws-slots-grid">${WS_STATE.active.map(slot => {
            const cls = slot.finished ? 'is-done' : (slot.paused ? 'is-paused' : 'is-running');
            const modeLbl = slot.finished ? '⏰ انتهى الوقت!' : (slot.mode === 'countdown' ? (slot.paused ? 'متوقف مؤقتاً' : 'عد تنازلي') : (slot.paused ? 'متوقف مؤقتاً' : 'عدّاد مفتوح'));
            return `<div class="ws-slot ${cls}">
              <div class="ws-slot-head">
                <div class="ws-slot-title">${esc(slot.title)}</div>
                <button type="button" class="icon-btn sm" onclick="cancelWsSlot('${slot.id}')" title="إلغاء">×</button>
              </div>
              <div>
                <div class="ws-slot-clock" id="wsClock_${slot.id}">${formatClock(getWsSlotCurrentMs(slot, nowMs))}</div>
                <div class="ws-slot-meta">${modeLbl}</div>
              </div>
              <div class="ws-slot-acts">
                ${!slot.finished ? `<button type="button" class="btn btn-secondary btn-xs" onclick="toggleWsSlotPause('${slot.id}')">${slot.paused ? '▶ استكمال' : '⏸ إيقاف'}</button>` : ''}
                ${slot.mode === 'countdown' ? `<button type="button" class="btn btn-secondary btn-xs" onclick="extendWsSlot('${slot.id}', 5)">+5 د</button>` : ''}
                <button type="button" class="btn btn-ok btn-xs" onclick="completeWsSlot('${slot.id}')">✓ خلّصت</button>
                ${slot.accId ? `<button type="button" class="btn btn-blue btn-xs" onclick="closeWorkSessionModal(); openAccountModal('${slot.accId}','summary');">الحساب</button>` : ''}
              </div>
            </div>`;
          }).join('')}</div>`;
        }
      }

      const qEl = document.getElementById('wsQueueList');
      if (qEl) {
        if (!WS_STATE.queue.length) {
          qEl.innerHTML = `<div style="text-align:center; color:var(--muted); padding:14px; font-size:12px;">طابور الانتظار فاضي — أضف شغلك بالترتيب أو اضغط «✨ تجهيز يومي تلقائي» لو حابب.</div>`;
        } else {
          qEl.innerHTML = WS_STATE.queue.map((item, idx) => {
            const durTxt = item.mode === 'countdown' ? `${Math.round((item.durationMs || 0) / 60000)} د` : 'مفتوح';
            return `<div class="ws-q-row">
              <div class="ws-q-left">
                <span class="ws-q-num">${idx + 1}</span>
                <div style="min-width:0;">
                  <div class="ws-q-title">${esc(item.title)}</div>
                  <div style="font-size:11px; color:var(--muted);">${item.mode === 'countdown' ? '⏱ عد تنازلي' : '⏱ عدّاد مفتوح'} • ${durTxt}</div>
                </div>
              </div>
              <div class="ws-q-acts">
                <button type="button" class="btn btn-primary btn-xs" onclick="startWsFromQueue('${item.id}')">▶ ابدأ</button>
                <button type="button" class="icon-btn sm" onclick="moveWsQueue('${item.id}', -1)" title="أعلى">▲</button>
                <button type="button" class="icon-btn sm" onclick="moveWsQueue('${item.id}', 1)" title="أسفل">▼</button>
                <button type="button" class="icon-btn sm" onclick="removeWsQueue('${item.id}')" title="حذف">×</button>
              </div>
            </div>`;
          }).join('');
        }
      }
    }

    // ====== Smart Top-up WhatsApp Reminder for Clients ======
    function isNeedsTopupReminder(a) {
      if (!a || !isTrackAds(a)) return false;
      const eb = getEffectiveBalanceInfo(a);
      if (eb.isFunds) return eb.balance <= 0 || (eb.daysLeft !== null && eb.daysLeft <= 2);
      return eb.daily > 0 && eb.daysLeft !== null && eb.daysLeft <= 2;
    }

    function buildClientTopupMessage(a) {
      const eb = getEffectiveBalanceInfo(a);
      const balStr = `${Number(eb.balance || 0).toLocaleString()} ${eb.currency || 'EGP'}`;
      const statusTxt = eb.balance <= 0
        ? 'الرصيد الإعلاني وصل لـ 0 حالياً والحملات متوقفة لحين الشحن.'
        : (eb.daysLeft !== null && eb.daysLeft <= 1
          ? `الرصيد المتبقي حالياً ${balStr} ويكفي تقريباً أقل من يوم واحد.`
          : `الرصيد المتبقي حالياً ${balStr} ويكفي تقريباً ${Math.max(1, Math.round(eb.daysLeft || 1))} يوم فقط.`);
      return [
        `مساء الخير يا فندم 👋`,
        `تنبيه بخصوص رصيد إعلانات *${a.name}*:`,
        statusTxt,
        `نرجو شحن الرصيد في أقرب وقت عشان الحملات تفضل شغالة بدون توقف وبنفس الأداء ✅`
      ].join('\n');
    }

    function copyClientTopupReminder(accId) {
      const a = (APP_DATA.accounts || []).find(x => String(x.id) === String(accId));
      if (!a) return;
      const msg = buildClientTopupMessage(a);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(msg).then(() => showToast(`💬 تم نسخ رسالة تذكير شحن "${a.name}" للواتساب`)).catch(() => prompt('انسخ الرسالة:', msg));
      } else {
        prompt('انسخ الرسالة:', msg);
      }
    }

    // ====== Token Expiry Reminder (55+ days / 5 days before 60-day expiry) ======
    function getTokenExpiryInfo() {
      const s = APP_DATA.settings || {};
      if (!s.fb_access_token) return null;
      const savedFromDb = (s.last_emergency_alerts && s.last_emergency_alerts._meta && s.last_emergency_alerts._meta.token_saved_at) ? String(s.last_emergency_alerts._meta.token_saved_at) : '';
      let savedAt = savedFromDb;
      if (!savedAt) {
        try { savedAt = localStorage.getItem('smm_fb_token_saved_at') || ''; } catch (e) {}
      }
      if (!savedAt) return null;
      const ageDays = diffDays(savedAt, APP_DATA.today);
      const daysLeft = 60 - ageDays;
      return { savedAt, ageDays, daysLeft, warn: ageDays >= 55 };
    }

    function renderTokenExpiryWarning() {
      const el = document.getElementById('tokenExpiryWarnBanner');
      if (!el) return;
      const info = getTokenExpiryInfo();
      if (!info || !info.warn || (APP_DATA.settings && APP_DATA.settings.fb_token_status === 'expired')) {
        el.classList.add('hidden');
        return;
      }
      el.classList.remove('hidden');
      el.textContent = info.daysLeft <= 0
        ? `⏳ مرّ ${info.ageDays} يوم على حفظ Meta Token (تاريخ الحفظ: ${info.savedAt}) — يُنصح بتجديده الآن قبل توقف المزامنة.`
        : `⏳ تنبيه: Meta Token متبقي عليه ${info.daysLeft} يوم تقريباً (آخر تحديث: ${info.savedAt}) — جدّده قبل ما يفصل.`;
    }

    // ====== Background Auto-Archive (+30 days, silent once per day) ======
    let AUTO_ARCHIVE_CHECKED_TODAY = false;
    async function runBackgroundAutoArchiveIfNeeded() {
      if (IS_READONLY || !CURRENT_USER || AUTO_ARCHIVE_CHECKED_TODAY) return;
      AUTO_ARCHIVE_CHECKED_TODAY = true;
      const lastArch = String((APP_DATA.settings && APP_DATA.settings.last_archive_date) || '');
      if (lastArch.startsWith(APP_DATA.today)) return;
      const targets = (APP_DATA.tasks || []).filter(t => t.status === 'تم' && t.date && diffDays(t.date, APP_DATA.today) >= 30);
      if (!targets.length) return;
      try {
        const ids = targets.map(t => t.id);
        const { error } = await sb.from('tasks').update({ is_archived: true, archived_at: APP_DATA.today }).in('id', ids);
        if (!error) {
          await upsertSettings({ last_archive_date: APP_DATA.today + ' ' + new Date().toTimeString().slice(0, 5) });
          await loadAllData(true);
          showToast(`📦 أرشفة تلقائية: تم أرشفة ${ids.length} مهمة مكتملة (+30 يوم)`);
        }
      } catch (e) {}
    }

    // ====== Weekly Digest Modal (Last 7 Days Across All Active Brands) ======
    function openWeeklyDigestModal() {
      closeAllPopovers();
      const m = document.getElementById('weeklyDigestModal');
      if (!m) return;
      m.classList.remove('hidden');
      renderWeeklyDigestModal();
    }
    function closeWeeklyDigestModal() {
      const m = document.getElementById('weeklyDigestModal');
      if (m) m.classList.add('hidden');
    }
    function getWeeklyDigestData() {
      const rows = (APP_DATA.accounts || []).filter(a => isTrackAds(a) && (a.adAccountId || a.fbAdSpendToday > 0 || a.dailyAdSpend > 0)).map(a => {
        const rep = a.fbAdsReport || {};
        const p7 = (rep.periods && rep.periods.last7d) ? rep.periods.last7d : { spend: 0, reach: 0, impressions: 0, ctr: 0 };
        const camps = Array.isArray(rep.campaigns) ? rep.campaigns : [];
        let totalResults = 0;
        camps.forEach(c => { totalResults += Number((c.last7d && c.last7d.results) || 0); });
        return {
          a, cur: rep.currency || 'EGP',
          spend: Number(p7.spend || 0),
          reach: Number(p7.reach || 0),
          impressions: Number(p7.impressions || 0),
          ctr: Number(p7.ctr || 0),
          results: totalResults,
          activeCamps: Number(a.fbActiveCampaigns || 0)
        };
      }).sort((x, y) => y.spend - x.spend);
      const totSpend = Math.round(rows.reduce((sum, r) => sum + r.spend, 0) * 100) / 100;
      const totReach = rows.reduce((sum, r) => sum + r.reach, 0);
      const totResults = rows.reduce((sum, r) => sum + r.results, 0);
      const avgCtr = rows.length ? Math.round((rows.reduce((sum, r) => sum + r.ctr, 0) / rows.length) * 100) / 100 : 0;
      return { rows, totSpend, totReach, totResults, avgCtr };
    }
    function renderWeeklyDigestModal() {
      const d = getWeeklyDigestData();
      const sub = document.getElementById('weeklyDigestSub');
      if (sub) sub.textContent = `ملخص آخر 7 أيام حتى ${APP_DATA.today} • ${d.rows.length} حساب إعلاني`;
      const body = document.getElementById('weeklyDigestBody');
      if (!body) return;
      if (!d.rows.length) {
        body.innerHTML = `<div style="text-align:center; color:var(--muted); padding:20px;">لا توجد بيانات إعلانية متاحة لآخر 7 أيام — اضغط Meta Sync أولاً.</div>`;
        return;
      }
      body.innerHTML = `
        <div class="digest-kpi-grid">
          <div class="digest-kpi"><div class="lbl">إجمالي إنفاق 7 أيام</div><div class="val">${d.totSpend.toLocaleString()}</div></div>
          <div class="digest-kpi"><div class="lbl">إجمالي الوصول</div><div class="val" style="color:#64B5FF;">${fmtNum(d.totReach)}</div></div>
          <div class="digest-kpi"><div class="lbl">إجمالي النتائج</div><div class="val" style="color:#5CE07B;">${d.totResults.toLocaleString()}</div></div>
          <div class="digest-kpi"><div class="lbl">متوسط CTR</div><div class="val">${d.avgCtr.toFixed(2)}%</div></div>
        </div>
        <div class="lb-table-wrap">
          <table class="lb-table">
            <thead><tr>
              <th>البراند</th><th>إنفاق 7 أيام</th><th>الوصول</th><th>النتائج</th><th>CTR</th><th>تقرير العميل</th>
            </tr></thead>
            <tbody>
              ${d.rows.map(r => `<tr>
                <td style="font-weight:800;">${esc(r.a.name)}</td>
                <td style="font-weight:800;">${r.spend.toLocaleString()} <span style="font-size:10px; color:var(--muted);">${esc(r.cur)}</span></td>
                <td>${fmtNum(r.reach)}</td>
                <td style="color:#5CE07B; font-weight:800;">${r.results.toLocaleString()}</td>
                <td>${r.ctr.toFixed(2)}%</td>
                <td style="display:flex; gap:5px; align-items:center;"><button type="button" class="btn btn-ok btn-xs" onclick="event.stopPropagation(); copyWeeklyBrandReport('${r.a.id}')">💬 نسخ</button>${!IS_READONLY ? `<button type="button" class="btn btn-ai btn-xs" onclick="event.stopPropagation(); closeWeeklyDigestModal(); openAiClientReport('${r.a.id}', 'last7d');">✨ صياغة AI</button>` : ''}<button type="button" class="btn btn-primary btn-xs" onclick="event.stopPropagation(); exportInteractiveClientDeck('${r.a.id}');">🎬 عرض</button></td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>`;
    }
    function copyWeeklyBrandReport(accId) {
      const d = getWeeklyDigestData();
      const r = d.rows.find(x => String(x.a.id) === String(accId));
      if (!r) return;
      const lines = [
        `📊 *ملخص أداء آخر 7 أيام — ${r.a.name}*`,
        `التاريخ: حتى ${APP_DATA.today}`,
        `━━━━━━━━━━━━━━`,
        `💰 إجمالي الإنفاق: ${r.spend.toLocaleString()} ${r.cur}`,
        `👥 إجمالي الوصول: ${r.reach.toLocaleString()}`,
        `🎯 إجمالي النتائج: ${r.results.toLocaleString()}`,
        `📈 معدل النقر (CTR): ${r.ctr.toFixed(2)}%`
      ];
      const txt = lines.join('\n');
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(() => showToast(`💬 تم نسخ التقرير الأسبوعي لـ "${r.a.name}"`));
      } else prompt('انسخ التقرير:', txt);
    }
    function copyWeeklyDigestAll() {
      const d = getWeeklyDigestData();
      const lines = [
        `📅 *Weekly Digest — ملخص آخر 7 أيام (${APP_DATA.today})*`,
        `إجمالي الإنفاق: ${d.totSpend.toLocaleString()} | الوصول: ${fmtNum(d.totReach)} | النتائج: ${d.totResults.toLocaleString()}`,
        `━━━━━━━━━━━━━━`,
        ...d.rows.map(r => `• *${r.a.name}*: ${r.spend.toLocaleString()} ${r.cur} | وصول ${fmtNum(r.reach)} | نتائج ${r.results.toLocaleString()} | CTR ${r.ctr.toFixed(2)}%`)
      ];
      const txt = lines.join('\n');
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(() => showToast('📋 تم نسخ الملخص الأسبوعي الشامل'));
      } else prompt('انسخ الملخص:', txt);
    }

    // ====== End-of-Day Recap Modal ======
    function openEodRecapModal() {
      closeAllPopovers();
      const m = document.getElementById('eodRecapModal');
      if (!m) return;
      m.classList.remove('hidden');
      renderEodRecapModal();
    }
    function closeEodRecapModal() {
      const m = document.getElementById('eodRecapModal');
      if (m) m.classList.add('hidden');
    }
    function computeEodRecapData() {
      const accs = APP_DATA.accounts || [];
      const reviewed = accs.filter(a => a.reviewedToday).length;
      const spendToday = Math.round(accs.reduce((sum, a) => sum + Number(a.fbAdSpendToday || 0), 0) * 100) / 100;
      const focusMins = Math.round(getTodayFocusMinutes());
      const doneTasks = (APP_DATA.tasks || []).filter(t => t.status === 'تم' && t.date === APP_DATA.today).length;
      const carryOver = [];
      accs.forEach(a => {
        if (isTrackPosts(a) && (a.status === 'متأخر - انشر فوراً' || a.status === 'مطلوب النهاردة')) carryOver.push(`📝 نشر متأخر: ${a.name}`);
        if (isTrackStories(a) && a.stories !== 'متوقف' && (a.fbLiveStoriesCount === 0 || isStoryUrgent(a))) carryOver.push(`📱 ستوري محتاج متابعة: ${a.name}`);
      });
      (APP_DATA.tasks || []).filter(t => t.status !== 'تم' && t.date && t.date <= APP_DATA.today).slice(0, 6).forEach(t => {
        carryOver.push(`📌 مهمة مفتوحة: ${t.accountName ? t.accountName + ' — ' : ''}${t.details || t.type}`);
      });
      return { totalAccs: accs.length, reviewed, spendToday, focusMins, doneTasks, carryOver };
    }
    function renderEodRecapModal() {
      const d = computeEodRecapData();
      const sub = document.getElementById('eodRecapSub');
      if (sub) sub.textContent = `ملخص يوم ${APP_DATA.today}`;
      const body = document.getElementById('eodRecapBody');
      if (!body) return;
      body.innerHTML = `
        <div class="digest-kpi-grid">
          <div class="digest-kpi"><div class="lbl">الحسابات المراجعة</div><div class="val" style="color:#5CE07B;">${d.reviewed} / ${d.totalAccs}</div></div>
          <div class="digest-kpi"><div class="lbl">صرف الإعلانات اليوم</div><div class="val">${d.spendToday.toLocaleString()}</div></div>
          <div class="digest-kpi"><div class="lbl">دقائق تركيز اليوم</div><div class="val" style="color:#64B5FF;">${d.focusMins} د</div></div>
          <div class="digest-kpi"><div class="lbl">مهام منجزة اليوم</div><div class="val">${d.doneTasks}</div></div>
        </div>
        <div class="ap-group">
          <div class="ap-group-head"><span>المُرحّل لبكرة</span><span class="badge ${d.carryOver.length ? 'badge-warn' : 'badge-ok'}">${d.carryOver.length}</span></div>
          ${d.carryOver.length
            ? d.carryOver.slice(0, 12).map(x => `<div class="act-log-row"><span>${esc(x)}</span></div>`).join('')
            : `<div class="act-log-row" style="color:#5CE07B;">🎉 مفيش حاجة متأخرة — قفّلت يومك على نضافة!</div>`}
        </div>`;
    }
    function copyEodRecapText() {
      const d = computeEodRecapData();
      const lines = [
        `🌙 *ملخص نهاية اليوم (${APP_DATA.today})*`,
        `✅ الحسابات المراجعة: ${d.reviewed} / ${d.totalAccs}`,
        `💰 إجمالي صرف الإعلانات اليوم: ${d.spendToday.toLocaleString()} EGP`,
        `⏱ تركيز بداية شغل: ${d.focusMins} دقيقة`,
        `📌 المهام المنجزة اليوم: ${d.doneTasks}`,
        d.carryOver.length ? `\n🔄 المُرحّل لبكرة (${d.carryOver.length}):\n` + d.carryOver.slice(0, 8).map(x => `• ${x}`).join('\n') : `\n🎉 لا توجد عناصر متأخرة لبكرة.`
      ];
      const txt = lines.join('\n');
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(() => showToast('📋 تم نسخ ملخص نهاية اليوم'));
      } else prompt('انسخ الملخص:', txt);
    }


    // ============================================================
