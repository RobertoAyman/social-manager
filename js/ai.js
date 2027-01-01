    // V13.0: Gemini AI Core Engine + 12 Approved Pro Features
    //        (Background-Synced Executive Brief + On-Demand AI Suite)
    // ============================================================
    const AI_CACHE_PREFIX = 'smm_ai_cache_v12_';
    let AI_LAST_RERUN = null;
    let AI_LAST_TEXT = '';
    let AI_MAGIC_PARSED = [];

    function getAiMetaFromSettings() {
      const s = APP_DATA.settings || {};
      const alerts = (s.last_emergency_alerts && typeof s.last_emergency_alerts === 'object') ? s.last_emergency_alerts : {};
      return (alerts._meta && typeof alerts._meta === 'object') ? alerts._meta : {};
    }
    function getGeminiApiKey() {
      if (IS_READONLY) return '';
      const meta = getAiMetaFromSettings();
      if (meta.gemini_api_key) return String(meta.gemini_api_key).trim();
      try { return String(localStorage.getItem('smm_gemini_api_key') || '').trim(); } catch (e) { return ''; }
    }
    const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
    const GEMINI_FALLBACK_CHAIN = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash', 'gemini-1.5-flash'];
    function normalizeGeminiModelName(m) {
      const clean = String(m || '').trim().replace(/^models\//i, '');
      return clean || DEFAULT_GEMINI_MODEL;
    }
    function getGeminiModel() {
      const meta = getAiMetaFromSettings();
      if (meta.gemini_model) return normalizeGeminiModelName(meta.gemini_model);
      try { return normalizeGeminiModelName(localStorage.getItem('smm_gemini_model') || DEFAULT_GEMINI_MODEL); } catch (e) { return DEFAULT_GEMINI_MODEL; }
    }
    function isAiBackgroundEnabled() {
      const meta = getAiMetaFromSettings();
      return meta.ai_background_enabled !== false;
    }

    function renderAiSettings() {
      if (IS_READONLY) return;
      const key = getGeminiApiKey();
      const model = getGeminiModel();
      const bgOn = isAiBackgroundEnabled();
      const stLbl = document.getElementById('aiKeyStatusLabel');
      const stBadge = document.getElementById('aiStatusBadge');
      const modSel = document.getElementById('sGeminiModel');
      const bgChk = document.getElementById('chkAiBackground');
      if (stLbl) stLbl.textContent = key ? '✅ محفوظ ومربوط' : '⚠️ غير مضاف';
      if (stBadge) stBadge.textContent = key ? (bgOn ? 'مفعّل + خلفية' : 'مفعّل') : 'غير مفعّل';
      if (modSel) {
        if (!Array.from(modSel.options).some(o => o.value === model)) {
          const opt = document.createElement('option');
          opt.value = model; opt.textContent = model;
          modSel.appendChild(opt);
        }
        modSel.value = model;
      }
      if (bgChk) bgChk.checked = bgOn;
    }

    async function saveAiSettings() {
      if (IS_READONLY) return;
      const keyInp = document.getElementById('sGeminiKey');
      const newKey = keyInp ? keyInp.value.trim() : '';
      const model = normalizeGeminiModelName((document.getElementById('sGeminiModel') || {}).value || DEFAULT_GEMINI_MODEL);
      const bgOn = Boolean((document.getElementById('chkAiBackground') || {}).checked);
      const prevAlerts = (APP_DATA.settings && APP_DATA.settings.last_emergency_alerts && typeof APP_DATA.settings.last_emergency_alerts === 'object')
        ? Object.assign({}, APP_DATA.settings.last_emergency_alerts) : {};
      const prevMeta = (prevAlerts._meta && typeof prevAlerts._meta === 'object') ? Object.assign({}, prevAlerts._meta) : {};
      const finalKey = newKey || prevMeta.gemini_api_key || getGeminiApiKey();
      if (!finalKey) { showToast('الصق Gemini API Key أولاً'); return; }
      prevMeta.gemini_api_key = finalKey;
      prevMeta.gemini_model = model;
      prevMeta.ai_background_enabled = bgOn;
      prevAlerts._meta = prevMeta;
      try {
        localStorage.setItem('smm_gemini_api_key', finalKey);
        localStorage.setItem('smm_gemini_model', model);
      } catch (e) {}
      setLoading(true, 'حفظ إعدادات Gemini AI...');
      try {
        await upsertSettings({ last_emergency_alerts: prevAlerts });
        if (keyInp) keyInp.value = '';
        await loadAllData();
        showToast('✨ تم حفظ إعدادات Gemini AI (وتفعيل العمل في الخلفية)');
      } catch (err) { setLoading(false); showToast(err.message); }
    }

    async function fetchAvailableGeminiModels() {
      const key = (document.getElementById('sGeminiKey') && document.getElementById('sGeminiKey').value.trim()) || getGeminiApiKey();
      if (!key) { showToast('أضف Gemini API Key أولاً'); return; }
      setLoading(true, 'جاري جلب الموديلات المتاحة لمفتاحك...');
      try {
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const tOut = ctrl ? setTimeout(() => ctrl.abort(), 15000) : null;
        let res;
        try {
          res = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
            headers: { 'x-goog-api-key': key },
            signal: ctrl ? ctrl.signal : undefined
          });
        } finally { if (tOut) clearTimeout(tOut); }
        const data = await res.json();
        if (!res.ok || data.error) throw new Error((data && data.error && data.error.message) || ('HTTP ' + res.status));
        const list = (Array.isArray(data.models) ? data.models : [])
          .filter(m => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
          .map(m => String(m.name || '').replace(/^models\//i, ''))
          .filter(n => /^gemini-/i.test(n) && !/embedding|imagen|veo|aqa|tts/i.test(n));
        const modSel = document.getElementById('sGeminiModel');
        if (modSel && list.length) {
          const curVal = modSel.value;
          modSel.innerHTML = list.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
          const preferred = list.find(n => n === curVal) || list.find(n => n === DEFAULT_GEMINI_MODEL) || list.find(n => /flash-lite/i.test(n)) || list.find(n => /flash/i.test(n)) || list[0];
          modSel.value = preferred;
        }
        setLoading(false);
        showToast(`✅ تم تحديث القائمة بـ ${list.length} موديل متاح لمفتاحك`);
      } catch (err) {
        setLoading(false);
        showToast('❌ تعذّر جلب الموديلات: ' + err.message);
      }
    }

    async function testGeminiConnection() {
      const key = (document.getElementById('sGeminiKey') && document.getElementById('sGeminiKey').value.trim()) || getGeminiApiKey();
      if (!key) { showToast('أضف Gemini API Key أولاً'); return; }
      const selMod = normalizeGeminiModelName((document.getElementById('sGeminiModel') || {}).value || getGeminiModel());
      setLoading(true, `جاري اختبار الاتصال بـ ${selMod}...`);
      try {
        const txt = await callGeminiRaw('رد بكلمة واحدة فقط: متصل', { apiKey: key, model: selMod, maxTokens: 30, temperature: 0.1 });
        setLoading(false);
        showToast(`✅ Gemini AI متصل وشغال (${getGeminiModel()}): ` + txt.slice(0, 40));
      } catch (err) {
        setLoading(false);
        showToast('❌ فشل اتصال Gemini: ' + err.message);
      }
    }

    function pruneExpiredAiCache() {
      try {
        const now = Date.now();
        for (let k = localStorage.length - 1; k >= 0; k--) {
          const key = localStorage.key(k);
          if (!key || !key.startsWith(AI_CACHE_PREFIX)) continue;
          try {
            const parsed = JSON.parse(localStorage.getItem(key) || 'null');
            if (!parsed || !parsed.ts || (now - parsed.ts) > 24 * 3600000) localStorage.removeItem(key);
          } catch (_) { localStorage.removeItem(key); }
        }
      } catch (e) {}
    }
    function clearAiCache() {
      try {
        Object.keys(localStorage).forEach(k => { if (k.startsWith(AI_CACHE_PREFIX)) localStorage.removeItem(k); });
      } catch (e) {}
      showToast('🧹 تم مسح كاش تحليلات الـ AI');
    }

    function getAiCache(cacheKey, maxAgeMs) {
      try {
        const raw = JSON.parse(localStorage.getItem(AI_CACHE_PREFIX + cacheKey) || 'null');
        if (raw && raw.ts && (Date.now() - raw.ts) <= (maxAgeMs || 3600000)) return raw.data;
      } catch (e) {}
      return null;
    }
    function setAiCache(cacheKey, data) {
      try {
        const entries = [];
        for (let k = 0; k < localStorage.length; k++) {
          const key = localStorage.key(k);
          if (key && key.startsWith(AI_CACHE_PREFIX)) {
            try {
              const obj = JSON.parse(localStorage.getItem(key) || 'null');
              entries.push({ key, ts: (obj && obj.ts) || 0 });
            } catch (_) { entries.push({ key, ts: 0 }); }
          }
        }
        if (entries.length >= 30) {
          entries.sort((a, b) => a.ts - b.ts);
          entries.slice(0, entries.length - 29).forEach(e => localStorage.removeItem(e.key));
        }
        localStorage.setItem(AI_CACHE_PREFIX + cacheKey, JSON.stringify({ ts: Date.now(), data }));
      } catch (e) {}
    }

    async function callGeminiRaw(promptText, opts) {
      const o = opts || {};
      const apiKey = o.apiKey || getGeminiApiKey();
      if (!apiKey) {
        showToast('أضف Gemini API Key في الإعدادات أولاً');
        switchTab('settings');
        throw new Error('Gemini API Key غير مضاف');
      }
      const initialModel = normalizeGeminiModelName(o.model || getGeminiModel() || DEFAULT_GEMINI_MODEL);
      const tryOnce = async (mdl) => {
        const rawProxy = String((window.APP_CONFIG && window.APP_CONFIG.EDGE_PROXY_URL) || '').trim();
        let edgeProxy = '';
        if (rawProxy) {
          try {
            const pu = new URL(rawProxy);
            if (pu.protocol === 'https:' && (/^[a-z0-9-]+\.supabase\.co$/i.test(pu.hostname) || /^[a-z0-9-]+\.supabase\.in$/i.test(pu.hostname)) && pu.pathname.startsWith('/functions/v1/')) {
              edgeProxy = pu.origin + pu.pathname.replace(/\/+$/, '');
            }
          } catch (_) {}
        }
        const url = edgeProxy
          ? `${edgeProxy}?service=gemini&model=${encodeURIComponent(mdl)}`
          : `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(mdl)}:generateContent`;
        const body = {
          contents: [{ role: 'user', parts: [{ text: promptText }] }],
          generationConfig: {
            temperature: o.temperature !== undefined ? o.temperature : 0.55,
            maxOutputTokens: o.maxTokens || 1400
          }
        };
        if (o.jsonMode) body.generationConfig.responseMimeType = 'application/json';
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        if (o.signal && ctrl) { if (o.signal.aborted) ctrl.abort(); else o.signal.addEventListener('abort', () => ctrl.abort(), { once: true }); }
        const tOut = ctrl ? setTimeout(() => ctrl.abort(), 28000) : null;
        let res;
        try {
          const hdrs = { 'Content-Type': 'application/json' };
          if (edgeProxy && sb) {
            const { data: sess } = await sb.auth.getSession();
            if (sess && sess.session && sess.session.access_token) hdrs['Authorization'] = 'Bearer ' + sess.session.access_token;
          } else {
            hdrs['x-goog-api-key'] = apiKey;
          }
          res = await fetch(url, { method: 'POST', headers: hdrs, body: JSON.stringify(body), signal: ctrl ? ctrl.signal : undefined });
        } finally { if (tOut) clearTimeout(tOut); }
        const data = await res.json();
        if (!res.ok || data.error) {
          const errMsg = (data && data.error && data.error.message) ? data.error.message : ('HTTP ' + res.status);
          const err = new Error(errMsg);
          err.status = res.status;
          throw err;
        }
        const text = (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts)
          ? data.candidates[0].content.parts.map(p => p.text || '').join('\n').trim()
          : '';
        if (!text) throw new Error('لم يرجع الـ AI بأي محتوى.');
        return text;
      };

      try {
        return await tryOnce(initialModel);
      } catch (err) {
        const msg = String((err && err.message) || '');
        const isModelErr = /no longer available|not found|is not supported|deprecated/i.test(msg) || err.status === 404;
        if (!isModelErr) throw err;
        const sugM = msg.match(/models\/(gemini-[a-z0-9.\-]+)/i);
        const candidates = [];
        if (sugM && sugM[1] && sugM[1] !== initialModel) candidates.push(sugM[1]);
        GEMINI_FALLBACK_CHAIN.forEach(m => { if (m !== initialModel && !candidates.includes(m)) candidates.push(m); });
        let lastErr = err;
        for (const fb of candidates) {
          try {
            const out = await tryOnce(fb);
            try { localStorage.setItem('smm_gemini_model', fb); } catch (e) {}
            const modSel = document.getElementById('sGeminiModel');
            if (modSel) {
              if (!Array.from(modSel.options).some(opt => opt.value === fb)) {
                const opt = document.createElement('option'); opt.value = fb; opt.textContent = fb; modSel.appendChild(opt);
              }
              modSel.value = fb;
            }
            return out;
          } catch (e2) { lastErr = e2; }
        }
        throw lastErr;
      }
    }

    function parseJsonLoose(raw) {
      let txt = String(raw || '').trim();
      txt = txt.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
      try { return JSON.parse(txt); } catch (e) {
        const m = txt.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
        if (m) return JSON.parse(m[1]);
        throw new Error('صيغة JSON غير صالحة من الـ AI');
      }
    }

    function getBrandBrainText(acc) {
      const bb = (acc && acc.fbAdsReport && acc.fbAdsReport._meta && acc.fbAdsReport._meta.brandBrain) ? acc.fbAdsReport._meta.brandBrain : {};
      const lines = [];
      if (bb.niche) lines.push(`المجال: ${bb.niche}`);
      if (bb.audience) lines.push(`الجمهور: ${bb.audience}`);
      if (bb.tone) lines.push(`النبرة: ${bb.tone}`);
      if (bb.usp) lines.push(`المميزات: ${bb.usp}`);
      if (bb.avoid) lines.push(`ممنوعات: ${bb.avoid}`);
      return lines.length ? ('هوية البراند (Brand Brain):\n' + lines.join(' | ')) : 'هوية البراند: غير محددة (اعتمد على اسم البراند وسياق الأرقام).';
    }

    function buildAccountAdsContext(acc) {
      const rep = acc.fbAdsReport || {};
      const cur = rep.currency || 'EGP';
      const pT = (rep.periods && rep.periods.today) || {};
      const p7 = (rep.periods && rep.periods.last7d) || {};
      const pM = (rep.periods && rep.periods.thisMonth) || {};
      const camps = (Array.isArray(rep.campaigns) ? rep.campaigns : []).slice(0, 12).map(c => ({
        name: c.name, status: c.statusAr, goal: c.goalAr, dailyBudget: c.dailyBudget,
        today: c.today ? { spend: c.today.spend, results: c.today.results, cpr: c.today.cpr, ctr: c.today.ctr, freq: c.today.frequency } : {},
        last7d: c.last7d ? { spend: c.last7d.spend, results: c.last7d.results, cpr: c.last7d.cpr, ctr: c.last7d.ctr, freq: c.last7d.frequency } : {},
        flags: [c.silentStop ? 'توقف صامت' : '', c.zeroResultsBurn ? 'صرف بدون نتائج' : '', c.adFatigue ? 'إرهاق إعلاني' : '', c.cprSpike ? `ارتفاع CPR +${c.cprSpikePct}%` : ''].filter(Boolean)
      }));
      return JSON.stringify({
        brand: acc.name, currency: cur, todayDate: APP_DATA.today,
        fundsBalance: rep.fundsBalance, dailyBudgetTotal: rep.totalDailyBudget,
        summaryToday: pT, summaryLast7d: p7, summaryThisMonth: pM,
        alerts: getAlerts(acc).map(x => x.text),
        campaigns: camps
      });
    }

    // ====== AI Studio Universal Modal Helpers ======
    function openAiStudioShell(title, sub, controlsHtml, rerunFn) {
      AI_LAST_RERUN = rerunFn || null;
      AI_LAST_TEXT = '';
      document.getElementById('aiStudioTitle').textContent = title;
      document.getElementById('aiStudioSub').textContent = sub || '';
      document.getElementById('aiStudioControls').innerHTML = controlsHtml || '';
      document.getElementById('aiStudioRefreshBtn').classList.toggle('hidden', !rerunFn);
      document.getElementById('aiStudioCopyBtn').classList.add('hidden');
      document.getElementById('aiStudioBody').innerHTML = `<div class="ai-output-box" style="text-align:center; color:var(--muted); padding:26px;"><span class="ai-spinner-inline"></span> جاري التحليل بواسطة Gemini AI...</div>`;
      document.getElementById('aiStudioModal').classList.remove('hidden');
    }
    function closeAiStudioModal() {
      const m = document.getElementById('aiStudioModal');
      if (m) m.classList.add('hidden');
    }
    function setAiStudioText(text, cacheTag) {
      AI_LAST_TEXT = String(text || '');
      document.getElementById('aiStudioCopyBtn').classList.toggle('hidden', !AI_LAST_TEXT);
      document.getElementById('aiStudioBody').innerHTML = `${cacheTag ? `<div style="font-size:11px; color:var(--muted); margin-bottom:6px;">${esc(cacheTag)}</div>` : ''}<div class="ai-output-box">${esc(AI_LAST_TEXT)}</div>`;
    }
    function rerunLastAiStudio() {
      if (typeof AI_LAST_RERUN === 'function') AI_LAST_RERUN(true);
    }
    function copyAiStudioOutput() {
      if (!AI_LAST_TEXT) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(AI_LAST_TEXT).then(() => showToast('📋 تم نسخ نتيجة الـ AI'));
      } else prompt('انسخ النص:', AI_LAST_TEXT);
    }

    // ====== Feature #15: AI Executive Daily Brief (Background-Synced + On-Demand) ======
    function renderAiDailyBriefCard() {
      const box = document.getElementById('aiDailyBriefCard');
      if (!box) return;
      if (IS_READONLY) { box.classList.add('hidden'); return; }
      const meta = getAiMetaFromSettings();
      const bgBrief = (meta.ai_daily_brief && meta.ai_daily_brief.text) ? meta.ai_daily_brief : null;
      const localBrief = getAiCache('daily_brief_' + APP_DATA.today, 12 * 3600000);
      const activeBrief = (bgBrief && bgBrief.date === APP_DATA.today) ? bgBrief : (localBrief || bgBrief);
      const hasKey = Boolean(getGeminiApiKey());

      if (!activeBrief && !hasKey) {
        box.classList.add('hidden');
        return;
      }
      box.classList.remove('hidden');
      if (activeBrief && activeBrief.text) {
        const srcLbl = (bgBrief && bgBrief.text === activeBrief.text)
          ? `🤖 تم التوليد تلقائياً في الخلفية (${activeBrief.date || ''} ${activeBrief.time || ''})`
          : `✨ تحديث مباشر (${activeBrief.time || APP_DATA.today})`;
        box.innerHTML = `
          <div class="ai-brief-head">
            <div class="ai-brief-title"><span class="ai-spark-pill">✨ AI Daily Brief</span><span>الملخص التنفيذي ليومك</span></div>
            <button type="button" class="btn btn-ai btn-xs" onclick="generateAiExecutiveBrief(true)">🔄 تحديث</button>
          </div>
          <div class="ai-brief-body">${esc(activeBrief.text)}</div>
          <div class="ai-brief-meta"><span>${esc(srcLbl)}</span></div>`;
      } else {
        box.innerHTML = `
          <div class="ai-brief-head" style="margin-bottom:0;">
            <div class="ai-brief-title"><span class="ai-spark-pill">✨ AI Daily Brief</span><span>الملخص التنفيذي الصباحي جاهز</span></div>
            <button type="button" class="btn btn-ai btn-xs" onclick="generateAiExecutiveBrief(true)">✨ ولّد ملخص اليوم الآن</button>
          </div>`;
      }
    }

    async function generateAiExecutiveBrief(forceRefresh) {
      if (IS_READONLY) return;
      const box = document.getElementById('aiDailyBriefCard');
      if (box) {
        box.classList.remove('hidden');
        box.innerHTML = `<div class="ai-brief-head"><div class="ai-brief-title"><span class="ai-spark-pill">✨ AI Daily Brief</span><span>جاري قراءة حساباتك وتلخيص يومك...</span></div><span class="ai-spinner-inline"></span></div>`;
      }
      try {
        const digest = computeMorningDigest();
        const summaryObj = {
          today: APP_DATA.today,
          totalAccounts: (APP_DATA.accounts || []).length,
          adIssues: (digest.adIssues || []).slice(0, 10),
          storiesNeed: (digest.storiesNeed || []).slice(0, 8),
          publishNeed: (digest.publishNeed || []).slice(0, 8),
          urgentTasks: (digest.openTasks || []).filter(t => t.priority === 'عاجل').slice(0, 6).map(t => `${t.accountName}: ${t.details || t.type}`)
        };
        const prompt = `أنت مساعد تنفيذي خبير لمدير سوشيال ميديا وميديا باير محترف في مصر.
بناءً على بيانات اليوم التالية (JSON):
${JSON.stringify(summaryObj)}

اكتب ملخصاً تنفيذياً مركزاً جداً في 3 سطور فقط باللهجة المصرية الاحترافية (بدون مقدمات أو حشو):
1. 🚨 أهم خطر تبدأ بيه فوراً: (اسم البراند والسبب في سطر)
2. 🚀 أكبر أولوية أو فرصة النهاردة: (في سطر)
3. ⏳ إيه اللي ممكن يتأجل أو يتجمع سوا: (في سطر)`;
        const text = await callGeminiRaw(prompt, { maxTokens: 350, temperature: 0.45 });
        const nowTime = new Date().toTimeString().slice(0, 5);
        const briefObj = { date: APP_DATA.today, time: nowTime, text };
        setAiCache('daily_brief_' + APP_DATA.today, briefObj);
        const prevAlerts = (APP_DATA.settings && APP_DATA.settings.last_emergency_alerts && typeof APP_DATA.settings.last_emergency_alerts === 'object')
          ? Object.assign({}, APP_DATA.settings.last_emergency_alerts) : {};
        const prevMeta = (prevAlerts._meta && typeof prevAlerts._meta === 'object') ? Object.assign({}, prevAlerts._meta) : {};
        prevMeta.ai_daily_brief = briefObj;
        prevAlerts._meta = prevMeta;
        APP_DATA.settings.last_emergency_alerts = prevAlerts;
        upsertSettings({ last_emergency_alerts: prevAlerts }).catch(() => {});
        renderAiDailyBriefCard();
      } catch (err) {
        renderAiDailyBriefCard();
        showToast('تعذّر توليد الملخص: ' + err.message);
      }
    }

    // ====== Feature #1: AI Media Buyer (Scale / Pause / Optimize) ======
    async function runAiMediaBuyer(accId, forceRefresh) {
      const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(accId));
      if (!acc) return;
      const cKey = `mb_${acc.id}_${APP_DATA.today}`;
      openAiStudioShell(`✨ AI Media Buyer — ${acc.name}`, 'تحليل الحملات واتخاذ 3 قرارات تنفيذية', '', (f) => runAiMediaBuyer(accId, f));
      if (!forceRefresh) {
        const cached = getAiCache(cKey, 3600000);
        if (cached) { setAiStudioText(cached, '⚡ من الكاش الذكي (اضغط تحديث لتحليل جديد)'); return; }
      }
      try {
        const prompt = `أنت Senior Media Buyer خبير في Meta Ads.
${getBrandBrainText(acc)}
بيانات الحساب الإعلاني (JSON):
${buildAccountAdsContext(acc)}

اعمل تحليل سريع ومباشر باللهجة المصرية الاحترافية في 3 أقسام واضحة ومختصرة جداً بالأرقام:
1. 📈 حملات تعملها Scale (تزود ميزانيتها) وليه؟
2. 🛑 حملات توقفها أو تعدّلها فوراً وليه؟
3. 🎯 أهم خطوة عملية واحدة ترفع الأداء خلال 24 ساعة.
لو مفيش حملة تستاهل Scale قول بصراحة.`;
        const txt = await callGeminiRaw(prompt, { maxTokens: 900 });
        setAiCache(cKey, txt);
        setAiStudioText(txt);
      } catch (err) { setAiStudioText('❌ ' + err.message); }
    }

    // ====== Feature #2: AI Root-Cause Diagnostics ======
    async function runAiRootCause(accId, alertIdx) {
      const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(accId));
      if (!acc) return;
      const als = getAlerts(acc);
      const targetAlert = als[alertIdx] || als[0];
      if (!targetAlert) return;
      openAiStudioShell(`🔍 تشخيص السبب الجذري — ${acc.name}`, targetAlert.text || targetAlert.title, '', () => runAiRootCause(accId, alertIdx));
      try {
        const prompt = `أنت خبير تشخيص أعطال Meta Ads.
التنبيه الحالي: "${targetAlert.text || targetAlert.title}" (${targetAlert.detail || ''})
${getBrandBrainText(acc)}
بيانات الحساب (JSON):
${buildAccountAdsContext(acc)}

جاوب بشكل عملي ومباشر بالمصري الاحترافي:
- 🎯 السبب الجذري الأرجح (هل الكرياتيف، الجمهور، التكرار، الميزانية، ولا الحساب؟)
- 🛠️ 3 خطوات إصلاح فورية بالترتيب جوه Ads Manager.`;
        const txt = await callGeminiRaw(prompt, { maxTokens: 700 });
        setAiStudioText(txt);
      } catch (err) { setAiStudioText('❌ ' + err.message); }
    }

    // ====== Feature #3: AI Budget Allocator ======
    function openAiBudgetAllocator(accId) {
      const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(accId));
      if (!acc) return;
      const cur = (acc.fbAdsReport && acc.fbAdsReport.currency) || 'EGP';
      const controls = `<div style="display:flex; gap:8px; flex-wrap:wrap; align-items:flex-end;">
        <div class="field" style="flex:1; min-width:150px;"><label>الميزانية المتاحة (${esc(cur)})</label><input type="number" id="aiBudAmount" min="100" value="5000" /></div>
        <div class="field" style="min-width:130px;"><label>المدة</label><select id="aiBudPeriod"><option value="أسبوع (7 أيام)">أسبوع (7 أيام)</option><option value="أسبوعين (14 يوم)">أسبوعين (14 يوم)</option><option value="شهر (30 يوم)">شهر (30 يوم)</option></select></div>
        <button type="button" class="btn btn-ai btn-sm" onclick="runAiBudgetAllocator('${acc.id}')">✨ احسب التوزيع</button>
      </div>`;
      openAiStudioShell(`💰 موزّع الميزانية الذكي — ${acc.name}`, 'توزيع الميزانية بين Awareness و Messages/Conversions بناءً على أرقام حسابك', controls, null);
      document.getElementById('aiStudioBody').innerHTML = `<div class="ai-output-box" style="color:var(--muted); text-align:center;">اكتب الميزانية المتاحة واضغط <strong>✨ احسب التوزيع</strong>.</div>`;
    }
    async function runAiBudgetAllocator(accId) {
      const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(accId));
      if (!acc) return;
      const amt = Number((document.getElementById('aiBudAmount') || {}).value) || 5000;
      const per = (document.getElementById('aiBudPeriod') || {}).value || 'أسبوع (7 أيام)';
      const cur = (acc.fbAdsReport && acc.fbAdsReport.currency) || 'EGP';
      document.getElementById('aiStudioBody').innerHTML = `<div class="ai-output-box" style="text-align:center; color:var(--muted); padding:24px;"><span class="ai-spinner-inline"></span> جاري حساب أفضل توزيع ميزانية...</div>`;
      try {
        const prompt = `أنت Media Buyer استراتيجي.
الميزانية المتاحة: ${amt} ${cur} لمدة ${per}.
${getBrandBrainText(acc)}
أداء الحساب الفعلي (JSON):
${buildAccountAdsContext(acc)}

اعمل خطة توزيع ميزانية عملية بالمصري الاحترافي:
1. تقسيمة النسب والمبالغ (Awareness / Messages / Retargeting أو الاختبار) + الصرف اليومي المقترح لكل قسم.
2. توقع تقريبي واقعي للنتائج والوصول بناءً على أرقام الحساب الفعلية.
3. نصيحة واحدة لتجنب حرق الميزانية.`;
        const txt = await callGeminiRaw(prompt, { maxTokens: 850 });
        setAiStudioText(txt);
      } catch (err) { setAiStudioText('❌ ' + err.message); }
    }

    // ====== Feature #4: AI Pattern Detector (14-Day Series) ======
    async function runAiPatternDetector(accId, forceRefresh) {
      const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(accId));
      if (!acc) return;
      const rep = acc.fbAdsReport || {};
      const series = Array.isArray(rep.dailySeries) ? rep.dailySeries : [];
      openAiStudioShell(`📈 رادار أنماط الـ 14 يوم — ${acc.name}`, 'تحليل أيام الذروة والأيام الهادئة في الأداء', '', (f) => runAiPatternDetector(accId, f));
      if (series.length < 3) {
        setAiStudioText('لا توجد بيانات يومية كافية (مطلوب 3 أيام على الأقل في dailySeries) — اعمل Meta Sync أولاً.');
        return;
      }
      const cKey = `pat_${acc.id}_${APP_DATA.today}`;
      if (!forceRefresh) {
        const cached = getAiCache(cKey, 3600000);
        if (cached) { setAiStudioText(cached, '⚡ من الكاش الذكي'); return; }
      }
      const dayAr = ['الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];
      const enrichedSeries = series.map(d => {
        const dt = new Date(String(d.date) + 'T12:00:00');
        return Object.assign({}, d, { dayName: isNaN(dt.getTime()) ? '' : dayAr[dt.getDay()] });
      });
      try {
        const prompt = `أنت محلل بيانات إعلانية خبير. حلل سلسلة أداء آخر ${enrichedSeries.length} يوم لحساب "${acc.name}":
${JSON.stringify(enrichedSeries)}

اعطني خلاصة مركزة جداً بالمصري الاحترافي:
1. 🔥 أفضل أيام الأسبوع في الأداء (أعلى CTR وأفضل كفاءة) — ترفع فيها البادجيت.
2. 💤 أضعف أيام الأسبوع — تهدّي فيها الصرف.
3. 📊 ملاحظة واضحة على اتجاه الصرف والـ Frequency وهل الأداء في صعود ولا هبوط.`;
        const txt = await callGeminiRaw(prompt, { maxTokens: 750 });
        setAiCache(cKey, txt);
        setAiStudioText(txt);
      } catch (err) { setAiStudioText('❌ ' + err.message); }
    }

    // ====== Feature #5: AI Client Report Writer (Formal / Friendly / Egyptian Chic) ======
    function openAiClientReport(accId, period) {
      const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(accId));
      if (!acc) return;
      const per = period || 'last7d';
      const controls = `<div style="display:flex; gap:8px; flex-wrap:wrap; align-items:flex-end;">
        <div class="field" style="flex:1; min-width:140px;"><label>الفترة</label>
          <select id="aiRepPeriod">
            <option value="today" ${per === 'today' ? 'selected' : ''}>النهاردة</option>
            <option value="last7d" ${per === 'last7d' ? 'selected' : ''}>آخر 7 أيام</option>
            <option value="thisMonth" ${per === 'thisMonth' ? 'selected' : ''}>الشهر الحالي</option>
          </select>
        </div>
        <div class="field" style="flex:1; min-width:140px;"><label>النبرة (Tone)</label>
          <select id="aiRepTone">
            <option value="مصري شيك واحترافي (مناسب للواتساب)">مصري شيك</option>
            <option value="رسمي واحترافي باللغة العربية البيضاء">رسمي</option>
            <option value="ودود ومشجع وقريب من العميل">ودود</option>
          </select>
        </div>
        <button type="button" class="btn btn-ai btn-sm" onclick="runAiClientReport('${acc.id}')">✨ اكتب التقرير</button>
      </div>`;
      openAiStudioShell(`📝 كاتب تقرير العميل — ${acc.name}`, 'تقرير واتساب احترافي بالأرقام + خطة الخطوة الجاية', controls, () => runAiClientReport(accId));
      runAiClientReport(accId);
    }
    async function runAiClientReport(accId) {
      const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(accId));
      if (!acc) return;
      const per = (document.getElementById('aiRepPeriod') || {}).value || 'last7d';
      const tone = (document.getElementById('aiRepTone') || {}).value || 'مصري شيك واحترافي';
      const pLbl = { today: 'اليوم', last7d: 'آخر 7 أيام', thisMonth: 'الشهر الحالي' }[per] || 'آخر 7 أيام';
      document.getElementById('aiStudioBody').innerHTML = `<div class="ai-output-box" style="text-align:center; color:var(--muted); padding:24px;"><span class="ai-spinner-inline"></span> جاري صياغة رسالة احترافية للعميل...</div>`;
      try {
        const prompt = `اكتب رسالة تقرير واتساب جاهزة للإرسال لصاحب براند "${acc.name}" عن أداء فترة (${pLbl}).
النبرة المطلوبة: ${tone}.
${getBrandBrainText(acc)}
الأرقام الفعلية (JSON):
${buildAccountAdsContext(acc)}

القواعد:
- ابدأ بتحية لطيفة مناسبة.
- اعرض أهم الأرقام بشكل مرتب وسهل القراءة (استخدم *للخط العريض* في واتساب).
- اشرح الإنجاز بلغة بيزنس تطمّن العميل (بدون ذكر أي تنبيهات داخلية سلبية تسبب قلق).
- اختم بخطة قصيرة من سطرين للفترة الجاية.
- اكتب الرسالة مباشرة جاهزة للنسخ بدون أي كلام قبلها أو بعدها.`;
        const txt = await callGeminiRaw(prompt, { maxTokens: 900, temperature: 0.65 });
        setAiStudioText(txt);
      } catch (err) { setAiStudioText('❌ ' + err.message); }
    }

    // ====== Feature #12: AI Creative Refresh Angles ======
    async function runAiCreativeRefresh(accId, campId) {
      const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(accId));
      if (!acc) return;
      const camps = (acc.fbAdsReport && Array.isArray(acc.fbAdsReport.campaigns)) ? acc.fbAdsReport.campaigns : [];
      const camp = campId ? camps.find(c => String(c.id) === String(campId)) : camps.find(c => c.adFatigue) || camps[0];
      const campName = camp ? camp.name : acc.name;
      openAiStudioShell(`🎨 زوايا كرياتيف جديدة — ${acc.name}`, `كسر الإرهاق الإعلاني لحملة: ${campName}`, '', () => runAiCreativeRefresh(accId, campId));
      try {
        const prompt = `أنت Creative Director خبير في إعلانات السوشيال ميديا في مصر.
الحملة: "${campName}" للبراند "${acc.name}" بتعاني من إرهاق إعلاني (Ad Fatigue) ومحتاجة كرياتيف جديد يكسر ملل الجمهور.
${getBrandBrainText(acc)}

اقترح 3 زوايا كرياتيف مختلفة تماماً عن بعض (مثلاً: زاوية مقارنة، UGC/تجربة عميل، عرض مباشر أو Behind the scenes):
لكل زاوية اكتب:
- الفكرة والزاوية البصرية (فيديو أو تصميم)
- الـ Hook لأول 3 ثواني
- ليه الزاوية دي هتوقف السكرول.`;
        const txt = await callGeminiRaw(prompt, { maxTokens: 950, temperature: 0.8 });
        setAiStudioText(txt);
      } catch (err) { setAiStudioText('❌ ' + err.message); }
    }

    // ====== Feature #11: AI Story Sequence Builder ======
    async function runAiStorySequence(accId) {
      const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(accId));
      if (!acc) return;
      openAiStudioShell(`📱 سيكونس 4 ستوريهات — ${acc.name}`, 'جاهز للتنفيذ خلال دقائق (تفاعل ← عرض ← سوشيال بروف ← CTA)', '', () => runAiStorySequence(accId));
      try {
        const prompt = `أنت خبير سوشيال ميديا ومحتوى ستوريهات في مصر.
صمّم سيكونس جاهز من 4 ستوريهات مترابطة لبراند "${acc.name}" يتنفّذ النهاردة.
${getBrandBrainText(acc)}

قسّمهم بوضوح:
1. ستوري 1 (سؤال / Poll تفاعلي يجذب الانتباه)
2. ستوري 2 (عرض المنتج أو الخدمة بشكل مشوّق)
3. ستوري 3 (سوشيال بروف / تجربة عميل / كواليس)
4. ستوري 4 (CTA مباشر للرسائل أو الطلب)
لكل ستوري اكتب: [الشكل/التصوير] + [النص اللي يتكتب على الستوري] + [الاستيكر المقترح].`;
        const txt = await callGeminiRaw(prompt, { maxTokens: 950, temperature: 0.78 });
        setAiStudioText(txt);
      } catch (err) { setAiStudioText('❌ ' + err.message); }
    }

    // ====== Feature #9: AI Content Calendar (+ 1-Click Add to Tasks) ======
    let AI_CAL_ITEMS = [];
    let AI_CAL_ACC_NAME = '';
    function openAiContentCalendar(accId) {
      const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(accId));
      if (!acc) return;
      AI_CAL_ACC_NAME = acc.name;
      const controls = `<div style="display:flex; gap:8px; flex-wrap:wrap; align-items:flex-end;">
        <div class="field" style="flex:1; min-width:140px;"><label>مدة الخطة</label>
          <select id="aiCalSpan">
            <option value="7">أسبوع واحد (7 أيام)</option>
            <option value="14">أسبوعين (14 يوم)</option>
          </select>
        </div>
        <div class="field" style="flex:2; min-width:180px;"><label>مناسبة أو عرض خاص (اختياري)</label>
          <input type="text" id="aiCalGoal" placeholder="مثلاً: عروض نهاية السنة / منتج جديد..." />
        </div>
        <button type="button" class="btn btn-ai btn-sm" onclick="runAiContentCalendar('${acc.id}')">✨ ولّد الخطة</button>
      </div>`;
      openAiStudioShell(`📅 خطة المحتوى بالـ AI — ${acc.name}`, `معدل النشر الحالي: كل ${acc.rateDays || 1} يوم • حوّل أي فكرة لمهمة بضغطة واحدة`, controls, null);
      runAiContentCalendar(accId);
    }
    async function runAiContentCalendar(accId) {
      const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(accId));
      if (!acc) return;
      const span = Number((document.getElementById('aiCalSpan') || {}).value) || 7;
      const extraGoal = String((document.getElementById('aiCalGoal') || {}).value || '').trim();
      const count = Math.max(3, Math.min(8, Math.round(span / Math.max(1, Number(acc.rateDays) || 2))));
      document.getElementById('aiStudioBody').innerHTML = `<div class="ai-output-box" style="text-align:center; color:var(--muted); padding:24px;"><span class="ai-spinner-inline"></span> جاري توليد ${count} أفكار محتوى مخصصة لـ ${esc(acc.name)}...</div>`;
      try {
        const prompt = `أنت Content Strategist محترف.
اعمل خطة محتوى من ${count} منشورات (تنوع بين ريلز وبوستات وكاروسيل) لبراند "${acc.name}" خلال الـ ${span} أيام الجاية بداية من تاريخ ${APP_DATA.today}.
${getBrandBrainText(acc)}
${extraGoal ? 'هدف / مناسبة إضافية: ' + extraGoal : ''}

ارجع بـ JSON Array فقط بالبنية دي بالظبط:
[{"date":"YYYY-MM-DD","format":"ريلز أو بوست أو كاروسيل","title":"عنوان الفكرة","angle":"شرح مختصر في سطر للتنفيذ والـ CTA"}]`;
        const raw = await callGeminiRaw(prompt, { jsonMode: true, maxTokens: 1200, temperature: 0.75 });
        const arr = parseJsonLoose(raw);
        if (!Array.isArray(arr) || !arr.length) throw new Error('لم يتم توليد أفكار صالحة.');
        AI_CAL_ITEMS = arr;
        AI_LAST_TEXT = arr.map((x, i) => `${i + 1}. [${x.date}] (${x.format}) ${x.title} — ${x.angle}`).join('\n');
        document.getElementById('aiStudioCopyBtn').classList.remove('hidden');
        document.getElementById('aiStudioBody').innerHTML = arr.map((it, idx) => `
          <div class="ai-cal-card">
            <div class="ai-cal-head">
              <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
                <span class="badge badge-blue">${esc(it.date || APP_DATA.today)}</span>
                <span class="badge badge-purple">${esc(it.format || 'بوست')}</span>
                <strong style="font-size:13px; color:var(--text);">${esc(it.title)}</strong>
              </div>
              <button type="button" class="btn btn-ok btn-xs" id="btnAddCalTask_${idx}" onclick="addCalIdeaToTasks(${idx})">+ حوّلها لمهمة</button>
            </div>
            <div style="font-size:12px; color:var(--muted); line-height:1.6;">${esc(it.angle)}</div>
          </div>`).join('');
      } catch (err) { setAiStudioText('❌ ' + err.message); }
    }
    async function addCalIdeaToTasks(idx) {
      const it = AI_CAL_ITEMS[idx];
      if (!it || IS_READONLY) return;
      const btn = document.getElementById('btnAddCalTask_' + idx);
      if (btn) { btn.disabled = true; btn.textContent = '...'; }
      try {
        const { error } = await sb.from('tasks').insert({
          task_date: (it.date && /^\d{4}-\d{2}-\d{2}$/.test(it.date)) ? it.date : APP_DATA.today,
          account_name: AI_CAL_ACC_NAME,
          type: 'نشر بوست',
          details: `[${it.format || 'محتوى'}] ${it.title} — ${it.angle || ''}`,
          priority: 'متوسط',
          status: 'جديد'
        });
        if (error) throw error;
        if (btn) btn.textContent = '✓ أُضيفت';
        await loadAllData(true);
        showToast('✅ تمت إضافة الفكرة لجدول المهام');
      } catch (err) {
        if (btn) { btn.disabled = false; btn.textContent = '+ حوّلها لمهمة'; }
        showToast(err.message);
      }
    }

    // ====== Feature #13: AI Magic Task Parser (Natural Language -> Tasks) ======
    function openAiMagicTaskModal() {
      if (IS_READONLY) return;
      closeAllPopovers();
      AI_MAGIC_PARSED = [];
      const inp = document.getElementById('aiMagicInput');
      const prev = document.getElementById('aiMagicPreview');
      const saveBtn = document.getElementById('btnSaveMagicTasks');
      if (inp) inp.value = '';
      if (prev) prev.innerHTML = '';
      if (saveBtn) saveBtn.classList.add('hidden');
      document.getElementById('aiMagicTaskModal').classList.remove('hidden');
      if (inp) setTimeout(() => inp.focus(), 50);
    }
    function closeAiMagicTaskModal() {
      const m = document.getElementById('aiMagicTaskModal');
      if (m) m.classList.add('hidden');
    }
    async function parseMagicTasksWithAi() {
      const txt = String((document.getElementById('aiMagicInput') || {}).value || '').trim();
      if (!txt) { showToast('اكتب الكلام الأول'); return; }
      const prev = document.getElementById('aiMagicPreview');
      const saveBtn = document.getElementById('btnSaveMagicTasks');
      if (saveBtn) saveBtn.classList.add('hidden');
      if (prev) prev.innerHTML = `<div class="ai-output-box" style="text-align:center; color:var(--muted);"><span class="ai-spinner-inline"></span> جاري فهم النص وتقسيم المهام...</div>`;
      try {
        const accNames = (APP_DATA.accounts || []).map(a => a.name);
        const prompt = `حوّل النص التالي إلى قائمة مهام منظمة (JSON Array فقط).
تاريخ اليوم هو: ${APP_DATA.today}.
قائمة أسماء الحسابات الموجودة في النظام (طابق أقرب اسم منها لو ذُكر، وإلا اكتب "عام"):
${JSON.stringify(accNames)}

النص:
"${txt}"

ارجع بـ JSON Array فقط بالبنية دي:
[{"accountName":"اسم الحساب من القائمة أو عام","type":"نشر بوست أو ستوريهات أو إعلانات أو تصميم أو مونتاج أو متابعة","details":"تفاصيل المهمة بوضوح","date":"YYYY-MM-DD","priority":"عاجل أو متوسط أو عادي"}]`;
        const raw = await callGeminiRaw(prompt, { jsonMode: true, maxTokens: 900, temperature: 0.25 });
        const arr = parseJsonLoose(raw);
        if (!Array.isArray(arr) || !arr.length) throw new Error('لم يتم استخراج مهام من النص.');
        AI_MAGIC_PARSED = arr;
        if (prev) {
          prev.innerHTML = arr.map((t, i) => `
            <label class="ai-magic-item">
              <input type="checkbox" id="aiMagChk_${i}" checked style="margin-top:4px; width:16px; height:16px;" />
              <div style="flex:1; min-width:0;">
                <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap; margin-bottom:3px;">
                  <strong style="font-size:13px; color:var(--text);">${esc(t.accountName || 'عام')}</strong>
                  <span class="badge badge-blue">${esc(t.type || 'متابعة')}</span>
                  <span class="badge ${t.priority === 'عاجل' ? 'badge-danger' : 'badge-muted'}">${esc(t.priority || 'متوسط')}</span>
                  <span class="badge badge-muted">${esc(t.date || APP_DATA.today)}</span>
                </div>
                <div style="font-size:12.5px; color:var(--muted);">${esc(t.details)}</div>
              </div>
            </label>`).join('');
        }
        if (saveBtn) saveBtn.classList.remove('hidden');
      } catch (err) {
        if (prev) prev.innerHTML = `<div class="ai-output-box">❌ ${esc(err.message)}</div>`;
      }
    }
    async function saveParsedMagicTasks() {
      const selected = AI_MAGIC_PARSED.filter((_, i) => {
        const chk = document.getElementById('aiMagChk_' + i);
        return !chk || chk.checked;
      });
      if (!selected.length) { showToast('اختر مهمة واحدة على الأقل'); return; }
      setLoading(true, 'حفظ المهام...');
      try {
        const rows = selected.map(t => ({
          task_date: (t.date && /^\d{4}-\d{2}-\d{2}$/.test(t.date)) ? t.date : APP_DATA.today,
          account_name: String(t.accountName || 'عام').trim(),
          type: String(t.type || 'متابعة').trim(),
          details: String(t.details || '').trim(),
          priority: ['عاجل', 'متوسط', 'عادي'].includes(t.priority) ? t.priority : 'متوسط',
          status: 'جديد'
        }));
        const { error } = await sb.from('tasks').insert(rows);
        if (error) throw error;
        closeAiMagicTaskModal();
        await loadAllData();
        showToast(`✅ تم حفظ ${rows.length} مهمة بنجاح!`);
      } catch (err) { setLoading(false); showToast(err.message); }
    }

    // ====== Feature #14: AI Work Session Planner (inside "بداية شغل") ======
    async function planWorkSessionWithAi() {
      if (IS_READONLY) return;
      setLoading(true, '🧠 الـ AI بيرتّب طابور «بداية شغل» بأذكى أولوية...');
      try {
        const snapshot = {
          today: APP_DATA.today,
          accounts: (APP_DATA.accounts || []).map(a => ({
            id: a.id, name: a.name, alerts: alertCount(a),
            postStatus: isTrackPosts(a) ? a.status : 'off',
            storyUrgent: isTrackStories(a) && a.stories !== 'متوقف' && (a.fbLiveStoriesCount === 0 || isStoryUrgent(a))
          })),
          openTasks: (APP_DATA.tasks || []).filter(t => t.status !== 'تم').slice(0, 10).map(t => ({ acc: t.accountName, details: t.details || t.type, prio: t.priority }))
        };
        const prompt = `أنت مخطط إنتاجية لمدير سوشيال ميديا.
رتّب أهم 5 إلى 7 مهام يبدأ بيها دلوقتي في مساحة «بداية شغل» بناءً على الحالة الحالية (JSON):
${JSON.stringify(snapshot)}

ارجع بـ JSON Object فقط بالبنية دي:
{"parallelTip":"جملة قصيرة تقول أنهي مهمتين يقدر يشغّلهم سوا بالتوازي دلوقتي","items":[{"title":"عنوان المهمة واضح","accId":"id الحساب لو مرتبط بحساب أو فارغ","mins":25,"mode":"countdown"}]}
استخدم أوقات واقعية بين 10 و 45 دقيقة.`;
        const raw = await callGeminiRaw(prompt, { jsonMode: true, maxTokens: 900, temperature: 0.4 });
        const parsed = parseJsonLoose(raw);
        const items = Array.isArray(parsed.items) ? parsed.items : [];
        let added = 0;
        const existingKeys = new Set([
          ...WS_STATE.active.map(x => `${x.accId}:${x.title}`),
          ...WS_STATE.queue.map(x => `${x.accId}:${x.title}`)
        ]);
        items.forEach((it, idx) => {
          const title = String(it.title || '').trim();
          const accId = String(it.accId || '');
          if (!title) return;
          const k = `${accId}:${title}`;
          if (existingKeys.has(k)) return;
          existingKeys.add(k);
          const mins = Math.max(5, Math.min(120, Number(it.mins) || 25));
          WS_STATE.queue.push({
            id: 'ws_ai_' + Date.now() + '_' + idx,
            title, accId, mode: it.mode === 'stopwatch' ? 'stopwatch' : 'countdown',
            durationMs: mins * 60000, elapsedBeforeMs: 0, startedAt: Date.now(), paused: false, finished: false
          });
          added++;
        });
        saveWorkSessionStorage();
        renderWorkSessionModal();
        setLoading(false);
        const tip = parsed.parallelTip ? ` • 💡 ${parsed.parallelTip}` : '';
        showToast(`🧠 تم تجهيز ${added} مهام بالـ AI${tip}`);
      } catch (err) {
        setLoading(false);
        showToast('❌ ' + err.message);
      }
    }


    // ============================================================
    // V13.0: Voice-to-Action (Multimodal Audio), Ask My Data (Ctrl+K),
    //        Cross-Brand Benchmark, Slow-Decay Hunter & Time vs Retainer ROI
    // ============================================================
    let VOICE_RECORDER = null;
    let VOICE_CHUNKS = [];
    let VOICE_STREAM = null;
    let VOICE_PARSED_ACTIONS = [];

    async function callGeminiMultimodal(partsArray, opts) {
      const o = opts || {};
      const apiKey = o.apiKey || getGeminiApiKey();
      if (!apiKey) {
        showToast('أضف Gemini API Key في الإعدادات أولاً');
        switchTab('settings');
        throw new Error('Gemini API Key غير مضاف');
      }
      const initialModel = normalizeGeminiModelName(o.model || getGeminiModel() || DEFAULT_GEMINI_MODEL);
      const tryOnce = async (mdl) => {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(mdl)}:generateContent`;
        const body = {
          contents: [{ role: 'user', parts: partsArray }],
          generationConfig: {
            temperature: o.temperature !== undefined ? o.temperature : 0.25,
            maxOutputTokens: o.maxTokens || 1200
          }
        };
        if (o.jsonMode) body.generationConfig.responseMimeType = 'application/json';
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        if (o.signal && ctrl) { if (o.signal.aborted) ctrl.abort(); else o.signal.addEventListener('abort', () => ctrl.abort(), { once: true }); }
        const tOut = ctrl ? setTimeout(() => ctrl.abort(), 35000) : null;
        let res;
        try {
          res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
            body: JSON.stringify(body),
            signal: ctrl ? ctrl.signal : undefined
          });
        } finally { if (tOut) clearTimeout(tOut); }
        const data = await res.json();
        if (!res.ok || data.error) {
          const err = new Error((data && data.error && data.error.message) || ('HTTP ' + res.status));
          err.status = res.status;
          throw err;
        }
        const text = (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts)
          ? data.candidates[0].content.parts.map(p => p.text || '').join('\n').trim()
          : '';
        if (!text) throw new Error('لم يرجع الـ AI بأي استجابة.');
        return text;
      };
      try {
        return await tryOnce(initialModel);
      } catch (err) {
        const msg = String((err && err.message) || '');
        if (!(/no longer available|not found|is not supported|deprecated/i.test(msg) || err.status === 404)) throw err;
        const sugM = msg.match(/models\/(gemini-[a-z0-9.\-]+)/i);
        const candidates = [];
        if (sugM && sugM[1] && sugM[1] !== initialModel) candidates.push(sugM[1]);
        GEMINI_FALLBACK_CHAIN.forEach(m => { if (m !== initialModel && !candidates.includes(m)) candidates.push(m); });
        let lastErr = err;
        for (const fb of candidates) {
          try { return await tryOnce(fb); } catch (e2) { lastErr = e2; }
        }
        throw lastErr;
      }
    }

    // ====== Feature 2A: Voice-to-Action ======
    let VOICE_CANCELLED = false;
    let VOICE_GEN_ID = 0;
    let VOICE_FETCH_CTRL = null;
    let VOICE_MAX_TIMER = null;
    function isCurrentVoiceGen(gen) {
      return !VOICE_CANCELLED && gen === VOICE_GEN_ID;
    }
    function cancelVoiceSession() {
      // Invalidate every callback captured by the previous session first,
      // then abort its fetch and stop its recorder/stream. A late onstop
      // from that session will see a stale generation and do nothing.
      VOICE_CANCELLED = true;
      VOICE_GEN_ID++;
      try { if (VOICE_FETCH_CTRL) VOICE_FETCH_CTRL.abort(); } catch (_) {}
      VOICE_FETCH_CTRL = null;
      stopVoiceStreamQuietly();
    }
    function openVoiceActionModal() {
      if (IS_READONLY) return;
      cancelVoiceSession();
      closeAllPopovers();
      VOICE_PARSED_ACTIONS = [];
      const st = document.getElementById('voiceRecStatus');
      const pv = document.getElementById('voiceActionPreview');
      const ex = document.getElementById('btnExecVoiceActions');
      const tf = document.getElementById('voiceTextFallback');
      if (st) st.textContent = 'اضغط على المايك وابدأ الكلام';
      if (pv) pv.innerHTML = '';
      if (ex) ex.classList.add('hidden');
      if (tf) tf.value = '';
      VOICE_CANCELLED = false;
      VOICE_GEN_ID++;
      document.getElementById('voiceActionModal').classList.remove('hidden');
    }
    function closeVoiceActionModal() {
      cancelVoiceSession();
      const m = document.getElementById('voiceActionModal');
      if (m) m.classList.add('hidden');
    }
    function stopVoiceStreamQuietly() {
      if (VOICE_MAX_TIMER) { clearTimeout(VOICE_MAX_TIMER); VOICE_MAX_TIMER = null; }
      const recorder = VOICE_RECORDER;
      const stream = VOICE_STREAM;
      VOICE_RECORDER = null;
      VOICE_STREAM = null;
      VOICE_CHUNKS = [];
      try { if (recorder && recorder.state === 'recording') recorder.stop(); } catch (e) {}
      try { if (stream) stream.getTracks().forEach(t => t.stop()); } catch (e) {}
      const btn = document.getElementById('btnVoiceMic');
      if (btn) btn.classList.remove('is-recording');
    }

    async function toggleVoiceRecording() {
      const btn = document.getElementById('btnVoiceMic');
      const st = document.getElementById('voiceRecStatus');
      if (VOICE_RECORDER && VOICE_RECORDER.state === 'recording') {
        const recorder = VOICE_RECORDER;
        recorder.stop();
        if (btn) btn.classList.remove('is-recording');
        if (st) st.textContent = '⏳ جاري إرسال التسجيل لـ Gemini AI وفهم الأوامر...';
        return;
      }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
        showToast('المتصفح لا يدعم تسجيل المايك — استخدم خانة الكتابة أو مايك الكيبورد بالأسفل');
        return;
      }
      const myVoiceGen = ++VOICE_GEN_ID;
      VOICE_CANCELLED = false;
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!isCurrentVoiceGen(myVoiceGen)) {
          try { stream.getTracks().forEach(t => t.stop()); } catch (_) {}
          return;
        }
        // Session-local recorder/stream/chunks: callbacks below close over
        // these (and myVoiceGen), never over the mutable globals, so a
        // reopened modal can never receive the previous session's audio.
        const chunks = [];
        const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : (MediaRecorder.isTypeSupported('audio/mp4') ? 'audio/mp4' : '');
        const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
        VOICE_STREAM = stream;
        VOICE_CHUNKS = chunks;
        VOICE_RECORDER = recorder;
        recorder.ondataavailable = (e) => {
          if (!isCurrentVoiceGen(myVoiceGen)) return;
          if (e.data && e.data.size > 0) chunks.push(e.data);
        };
        recorder.onstop = async () => {
          try { stream.getTracks().forEach(t => t.stop()); } catch (e) {}
          if (!isCurrentVoiceGen(myVoiceGen)) return;
          if (VOICE_MAX_TIMER) { clearTimeout(VOICE_MAX_TIMER); VOICE_MAX_TIMER = null; }
          if (VOICE_RECORDER === recorder) VOICE_RECORDER = null;
          if (VOICE_STREAM === stream) VOICE_STREAM = null;
          if (VOICE_CHUNKS === chunks) VOICE_CHUNKS = [];
          const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
          if (blob.size < 300) {
            if (st) st.textContent = 'التسجيل قصير جداً — جرّب مرة تانية';
            return;
          }
          if (blob.size > 5 * 1024 * 1024) {
            if (st) st.textContent = '⚠️ حجم التسجيل أكبر من 5 ميجا — سجّل رسالة أقصر';
            return;
          }
          await processVoiceBlobWithGemini(blob, myVoiceGen);
        };
        recorder.start();
        const maxTimer = setTimeout(() => {
          if (!isCurrentVoiceGen(myVoiceGen)) return;
          if (recorder.state === 'recording') {
            recorder.stop();
            showToast('⏱ وصل التسجيل للحد الأقصى (60 ثانية) — جاري التحليل...');
          }
        }, 60000);
        VOICE_MAX_TIMER = maxTimer;
        if (btn) btn.classList.add('is-recording');
        if (st) st.textContent = '🔴 جاري التسجيل... اضغط تاني للإيقاف والتنفيذ';
      } catch (err) {
        if (isCurrentVoiceGen(myVoiceGen)) showToast('لم يتم السماح بالمايك: ' + err.message);
      }
    }

    function buildVoiceActionSystemPrompt() {
      const accList = (APP_DATA.accounts || []).map(a => ({ id: String(a.id), name: a.name }));
      return `أنت مساعد تنفيذي ذكي لمدير سوشيال ميديا. استخرج كل الأوامر العملية من الصوت أو النص (باللهجة المصرية).
تاريخ اليوم: ${APP_DATA.today}.
قائمة الحسابات الموجودة (طابق أقرب حساب واكتب الـ id والاسم الصح):
${JSON.stringify(accList)}

أنواع الأوامر المسموحة فقط:
1. "topup": شحن رصيد إعلانات لحساب (amount رقم موجب)
2. "material": تحديث أو إضافة ماتريال لحساب (value رقم، وmode إما "add" لو قال أضف/معانا جديدة أو "set" لو قال بقوا إجمالي)
3. "publish": تسجيل نشر بوست اليوم لحساب
4. "story": جدولة ستوريهات لحساب (days رقم أيام، مثلاً 7 أو 0 للنهاردة)
5. "task": إضافة مهمة جديدة (accountName، taskType، details، date بصيغة YYYY-MM-DD، priority: عاجل/متوسط/عادي)
6. "retainer": تحديد أو تعديل قيمة الباقة الشهرية لحساب (amount رقم موجب بالجنيه)

ارجع بـ JSON Object فقط بالبنية دي:
{"transcript":"ملخص الكلام اللي اتقال","actions":[{"action":"topup|material|publish|story|task|retainer","accId":"id أو فارغ","accountName":"اسم الحساب أو عام","summary":"وصف واضح بالعربي للأمر","amount":0,"value":0,"mode":"add","days":7,"taskType":"متابعة","details":"","date":"${APP_DATA.today}","priority":"متوسط"}]}`;
    }

    async function processVoiceBlobWithGemini(blob, gen) {
      const myGen = (typeof gen === 'number') ? gen : VOICE_GEN_ID;
      if (!isCurrentVoiceGen(myGen)) return;
      const pv = document.getElementById('voiceActionPreview');
      const st = document.getElementById('voiceRecStatus');
      const ex = document.getElementById('btnExecVoiceActions');
      if (ex) ex.classList.add('hidden');
      if (pv) pv.innerHTML = `<div class="ai-output-box" style="text-align:center; color:var(--muted);"><span class="ai-spinner-inline"></span> Gemini بيسمع الفويس وبيجهّز الأوامر...</div>`;
      try {
        const b64 = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(String(reader.result || '').split(',')[1] || '');
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });
        if (!isCurrentVoiceGen(myGen)) return;
        const cleanMime = String(blob.type || 'audio/webm').split(';')[0];
        try { if (VOICE_FETCH_CTRL) VOICE_FETCH_CTRL.abort(); } catch (_) {}
        const fetchCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        VOICE_FETCH_CTRL = fetchCtrl;
        const raw = await callGeminiMultimodal([
          { text: buildVoiceActionSystemPrompt() },
          { inlineData: { mimeType: cleanMime, data: b64 } }
        ], { jsonMode: true, maxTokens: 1200, temperature: 0.2, signal: fetchCtrl ? fetchCtrl.signal : undefined });
        if (!isCurrentVoiceGen(myGen)) return;
        renderVoiceParsedResult(parseJsonLoose(raw), myGen);
        if (st) st.textContent = '✅ تم فهم التسجيل — راجع الأوامر واضغط تنفيذ';
      } catch (err) {
        if (!isCurrentVoiceGen(myGen)) return;
        if (st) st.textContent = 'اضغط على المايك للتجربة مرة أخرى';
        if (pv) pv.innerHTML = `<div class="ai-output-box">❌ ${esc(err.message)}</div>`;
      }
    }

    async function parseVoiceTextFallback() {
      const txt = String((document.getElementById('voiceTextFallback') || {}).value || '').trim();
      if (!txt) { showToast('اكتب الأمر أولاً أو سجّل صوت'); return; }
      const pv = document.getElementById('voiceActionPreview');
      const ex = document.getElementById('btnExecVoiceActions');
      if (ex) ex.classList.add('hidden');
      if (pv) pv.innerHTML = `<div class="ai-output-box" style="text-align:center; color:var(--muted);"><span class="ai-spinner-inline"></span> جاري تحليل الأوامر...</div>`;
      // A new analysis supersedes any in-flight voice/text session.
      const myGen = ++VOICE_GEN_ID;
      VOICE_CANCELLED = false;
      try {
        try { if (VOICE_FETCH_CTRL) VOICE_FETCH_CTRL.abort(); } catch (_) {}
        const fetchCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        VOICE_FETCH_CTRL = fetchCtrl;
        const raw = await callGeminiRaw(buildVoiceActionSystemPrompt() + `\n\nالنص:\n"${txt}"`, { jsonMode: true, maxTokens: 1100, temperature: 0.2, signal: fetchCtrl ? fetchCtrl.signal : undefined });
        if (!isCurrentVoiceGen(myGen)) return;
        renderVoiceParsedResult(parseJsonLoose(raw), myGen);
      } catch (err) {
        if (!isCurrentVoiceGen(myGen)) return;
        if (pv) pv.innerHTML = `<div class="ai-output-box">❌ ${esc(err.message)}</div>`;
      }
    }

    function renderVoiceParsedResult(obj, gen) {
      if (typeof gen === 'number' && !isCurrentVoiceGen(gen)) return;
      const pv = document.getElementById('voiceActionPreview');
      const ex = document.getElementById('btnExecVoiceActions');
      const acts = (obj && Array.isArray(obj.actions)) ? obj.actions : [];
      VOICE_PARSED_ACTIONS = acts;
      if (!acts.length) {
        if (pv) pv.innerHTML = `<div class="ai-output-box">لم يتم استخراج أوامر واضحة.${obj && obj.transcript ? '\nالنص المفهوم: ' + esc(obj.transcript) : ''}</div>`;
        return;
      }
      const typeLabel = { topup: '💳 شحن رصيد', material: '🎬 ماتريال', publish: '📝 نشر اليوم', story: '📱 جدولة ستوري', task: '📌 مهمة جديدة', retainer: '💼 باقة شهرية' };
      const html = (obj.transcript ? `<div style="font-size:12px; color:var(--muted); margin-bottom:8px;">🗣️ <em>"${esc(obj.transcript)}"</em></div>` : '') +
        acts.map((act, idx) => `<label class="voice-act-card">
          <input type="checkbox" id="vActChk_${idx}" checked style="margin-top:4px; width:16px; height:16px;" />
          <div style="flex:1; min-width:0;">
            <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap; margin-bottom:3px;">
              <span class="badge badge-blue">${esc(typeLabel[act.action] || act.action)}</span>
              <strong style="font-size:13px; color:var(--text);">${esc(act.accountName || 'عام')}</strong>
            </div>
            <div style="font-size:12.5px; color:var(--muted);">${esc(act.summary || act.details || '')}</div>
          </div>
        </label>`).join('');
      if (pv) pv.innerHTML = html;
      if (ex) ex.classList.remove('hidden');
    }

    async function executeParsedVoiceActions() {
      const execGen = VOICE_GEN_ID;
      const chosen = VOICE_PARSED_ACTIONS.filter((_, i) => {
        const c = document.getElementById('vActChk_' + i);
        return !c || c.checked;
      });
      if (!chosen.length) { showToast('اختر أمراً واحداً على الأقل'); return; }
      setLoading(true, `جاري تنفيذ ${chosen.length} أمر صوتي...`);
      let okCount = 0;
      try {
        for (const act of chosen) {
          const acc = (APP_DATA.accounts || []).find(a =>
            (act.accId && String(a.id) === String(act.accId)) ||
            (act.accountName && a.name.toLowerCase() === String(act.accountName).toLowerCase())
          );
          if (act.action === 'topup' && acc && Number(act.amount) > 0) {
            const amt = Number(act.amount);
            const after = Math.max(0, acc.currentAdBalance) + amt;
            const rep = buildUpdatedReportWithLog(acc, 'topup', `شحن بأمر صوتي +${amt.toLocaleString()} EGP`);
            rep._meta.lastRechargedAtMs = Date.now();
            const { error } = await sb.from('accounts').update({ ad_balance: after, ad_balance_date: APP_DATA.today, fb_ads_report: rep }).eq('id', acc.id);
            if (!error) okCount++;
          } else if (act.action === 'material' && acc) {
            const val = Math.max(0, Number(act.value) || 0);
            const nextMat = act.mode === 'set' ? val : ((acc.materialLeft || 0) + val);
            const rep = buildUpdatedReportWithLog(acc, 'material', `تحديث ماتريال بأمر صوتي ← ${nextMat}`);
            const { error } = await sb.from('accounts').update({ material_left: nextMat, shooting_status: nextMat > 2 ? 'جاهز' : acc.shooting, fb_ads_report: rep }).eq('id', acc.id);
            if (!error) okCount++;
          } else if (act.action === 'publish' && acc) {
            const nextMat = Math.max(0, (acc.materialLeft || 0) - 1);
            const rep = buildUpdatedReportWithLog(acc, 'publish', `تسجيل نشر اليوم بأمر صوتي (الماتريال: ${nextMat})`);
            const { error } = await sb.from('accounts').update({ last_publish: APP_DATA.today, material_left: nextMat, fb_ads_report: rep }).eq('id', acc.id);
            if (!error) okCount++;
          } else if (act.action === 'story' && acc) {
            const days = Math.max(0, Number(act.days) || 0);
            const until = addDaysClient(APP_DATA.today, days);
            const rep = buildUpdatedReportWithLog(acc, 'story', `جدولة ستوري بأمر صوتي حتى ${until}`);
            const { error } = await sb.from('accounts').update({ stories_status: days > 0 ? 'مجدول' : 'تم النشر اليوم', story_scheduled_until: until, fb_ads_report: rep }).eq('id', acc.id);
            if (!error) okCount++;
          } else if (act.action === 'retainer' && acc && Number(act.amount) >= 0) {
            const amt = Math.round(Number(act.amount) || 0);
            const rep = buildUpdatedReportWithLog(acc, 'retainer', `تحديث قيمة الباقة الشهرية بأمر صوتي: ${amt.toLocaleString()} EGP`);
            rep._meta.retainerAmount = amt;
            const { error } = await sb.from('accounts').update({ fb_ads_report: rep }).eq('id', acc.id);
            if (!error) okCount++;
          } else if (act.action === 'task') {
            const { error } = await sb.from('tasks').insert({
              task_date: (act.date && /^\d{4}-\d{2}-\d{2}$/.test(act.date)) ? act.date : APP_DATA.today,
              account_name: acc ? acc.name : String(act.accountName || 'عام'),
              type: String(act.taskType || 'متابعة'),
              details: String(act.details || act.summary || '').trim(),
              priority: ['عاجل', 'متوسط', 'عادي'].includes(act.priority) ? act.priority : 'متوسط',
              status: 'جديد'
            });
            if (!error) okCount++;
          }
        }
        // Only close if this is still the same modal session; a reopened
        // modal belongs to a newer generation and must stay open.
        if (execGen === VOICE_GEN_ID) closeVoiceActionModal();
        await loadAllData();
        showToast(`✅ تم تنفيذ ${okCount} من ${chosen.length} أمر صوتي بنجاح!`);
      } catch (err) {
        setLoading(false);
        showToast('❌ ' + err.message);
      }
    }

    // ====== Feature 2B: Ask My Data (inside Ctrl+K Command Palette) ======
    async function askMyDataWithAi(customQ) {
      if (IS_READONLY) return;
      const inp = document.getElementById('cmdPaletteInput');
      const box = document.getElementById('cmdAiAnswerBox');
      const q = String(customQ !== undefined ? customQ : (inp ? inp.value : '')).trim();
      if (!q) { showToast('اكتب سؤالك في خانة البحث أولاً'); return; }
      if (box) {
        box.classList.remove('hidden');
        box.innerHTML = `<span class="ai-spinner-inline"></span> جاري قراءة بيانات كل حساباتك والإجابة...`;
      }
      try {
        const snapshot = {
          today: APP_DATA.today,
          accounts: (APP_DATA.accounts || []).map(a => {
            const rep = a.fbAdsReport || {};
            const meta = (rep._meta && typeof rep._meta === 'object') ? rep._meta : {};
            const p7 = (rep.periods && rep.periods.last7d) || {};
            const pM = (rep.periods && rep.periods.thisMonth) || {};
            const camps = Array.isArray(rep.campaigns) ? rep.campaigns : [];
            const res7 = camps.reduce((sum, c) => sum + Number((c.last7d && c.last7d.results) || 0), 0);
            const resM = camps.reduce((sum, c) => sum + Number((c.thisMonth && c.thisMonth.results) || 0), 0);
            return {
              name: a.name, niche: (meta.brandBrain && meta.brandBrain.niche) || '',
              currency: rep.currency || 'EGP',
              funds: rep.fundsBalance, spendToday: a.fbAdSpendToday || 0,
              spend7d: p7.spend || 0, results7d: res7, ctr7d: p7.ctr || 0,
              spendMonth: pM.spend || 0, resultsMonth: resM,
              activeCamps: a.fbActiveCampaigns || 0, alertsCount: alertCount(a),
              postStatus: a.status, materialLeft: a.materialLeft || 0,
              retainerDay: meta.retainerDay || 0, retainerAmount: meta.retainerAmount || 0,
              moneyForMe: a.moneyForMe || 0, moneyOnMe: a.moneyOnMe || 0
            };
          }),
          openTasksCount: (APP_DATA.tasks || []).filter(t => t.status !== 'تم').length
        };
        const prompt = `أنت محلل بيانات ذكي متصل مباشرة بقاعدة بيانات مدير السوشيال ميديا.
أجب عن سؤال المستخدم بدقة شديدة وبالأرقام الحقيقية فقط من JSON التالي (بالمصري الاحترافي ومختصر جداً):
السؤال: "${q}"

البيانات:
${JSON.stringify(snapshot)}`;
        const ans = await callGeminiRaw(prompt, { maxTokens: 600, temperature: 0.25 });
        if (box) box.textContent = '✨ ' + ans;
      } catch (err) {
        if (box) box.textContent = '❌ ' + err.message;
      }
    }

    // ====== Feature 3A: Cross-Brand Benchmark (Agency-Level AI) ======
    async function runCrossBrandBenchmark(forceRefresh) {
      if (IS_READONLY) return;
      const cKey = `bench_${APP_DATA.today}`;
      openAiStudioShell('📊 مقارنة السوق الداخلي (Cross-Brand Benchmark)', 'مقارنة أداء حساباتك ببعضها حسب المجال وتحديد الفائزين والمتأخرين', '', (f) => runCrossBrandBenchmark(f));
      if (!forceRefresh) {
        const cached = getAiCache(cKey, 3600000);
        if (cached) { setAiStudioText(cached, '⚡ من الكاش الذكي (اضغط تحديث لتحليل جديد)'); return; }
      }
      const activeAccs = (APP_DATA.accounts || []).filter(a => isTrackAds(a) && (a.adAccountId || a.fbAdSpendToday > 0)).map(a => {
        const rep = a.fbAdsReport || {};
        const bb = (rep._meta && rep._meta.brandBrain) || {};
        const p7 = (rep.periods && rep.periods.last7d) || {};
        const camps = Array.isArray(rep.campaigns) ? rep.campaigns : [];
        const res7 = camps.reduce((sum, c) => sum + Number((c.last7d && c.last7d.results) || 0), 0);
        const cpr7 = res7 > 0 ? Math.round(((Number(p7.spend) || 0) / res7) * 100) / 100 : null;
        return {
          name: a.name, niche: bb.niche || 'غير محدد', currency: rep.currency || 'EGP',
          spend7d: p7.spend || 0, reach7d: p7.reach || 0, ctr7d: p7.ctr || 0, freq7d: p7.frequency || 0,
          results7d: res7, avgCpr7d: cpr7, activeCamps: a.fbActiveCampaigns || 0
        };
      });
      if (activeAccs.length < 2) {
        setAiStudioText('مطلوب حسابين إعلانيين نشطين على الأقل لعمل مقارنة Benchmark — اعمل Meta Sync أولاً.');
        return;
      }
      try {
        const prompt = `أنت Performance Director تدير محفظة عملاء في مصر.
دي بيانات آخر 7 أيام لكل الحسابات الإعلانية عندك (JSON):
${JSON.stringify(activeAccs)}

اعمل تقرير Cross-Brand Benchmark احترافي ومختصر بالمصري:
1. 🏆 متوسط السوق الداخلي في محفظتك (متوسط CTR و CPR) — ولو فيه مجالات متشابهة (زي مطاعم/تجزئة) قارنهم ببعض.
2. 🌟 أعلى 2 براندات كفاءة وأداء وليه؟
3. ⚠️ أكتر براندات أداؤها أقل من متوسط محفظتك ومحتاجة تدخّل، وإيه الخطوة العملية لكل واحد.`;
        const txt = await callGeminiRaw(prompt, { maxTokens: 1000, temperature: 0.45 });
        setAiCache(cKey, txt);
        setAiStudioText(txt);
      } catch (err) { setAiStudioText('❌ ' + err.message); }
    }

    // ====== Feature 3B: Slow-Decay Hunter (Background + On-Demand) ======
    function openSlowDecayHunterModal() {
      if (IS_READONLY) return;
      const meta = getAiMetaFromSettings();
      const bgDecay = (meta.ai_slow_decay && meta.ai_slow_decay.text) ? meta.ai_slow_decay : null;
      openAiStudioShell('📉 صائد التدهور البطيء (Slow-Decay Hunter)', 'اكتشاف الحملات اللي أداؤها بيتراجع تدريجياً قبل ما تحرق الميزانية', '', () => runSlowDecayHunterNow(true));
      if (bgDecay && bgDecay.date === APP_DATA.today) {
        setAiStudioText(bgDecay.text, `🤖 تم الرصد تلقائياً في الخلفية (${bgDecay.date} ${bgDecay.time || ''}) — اضغط 🔄 لفحص فوري الآن`);
      } else {
        runSlowDecayHunterNow(false);
      }
    }

    async function runSlowDecayHunterNow(forceRefresh) {
      const cKey = `decay_${APP_DATA.today}`;
      if (!forceRefresh) {
        const cached = getAiCache(cKey, 3600000);
        if (cached) { setAiStudioText(cached, '⚡ من الكاش الذكي'); return; }
      }
      document.getElementById('aiStudioBody').innerHTML = `<div class="ai-output-box" style="text-align:center; color:var(--muted); padding:24px;"><span class="ai-spinner-inline"></span> جاري فحص منحنى آخر 7 أيام لكل الحسابات بحثاً عن التدهور البطيء...</div>`;
      const seriesPayload = (APP_DATA.accounts || []).filter(a => isTrackAds(a) && a.fbAdsReport && Array.isArray(a.fbAdsReport.dailySeries) && a.fbAdsReport.dailySeries.length >= 4).map(a => {
        const rep = a.fbAdsReport;
        const last7 = rep.dailySeries.slice(-7);
        const activeCamps = (Array.isArray(rep.campaigns) ? rep.campaigns : []).filter(c => !c.isPaused).slice(0, 5).map(c => ({
          name: c.name, cprToday: (c.today && c.today.cpr) || 0, cpr7d: (c.last7d && c.last7d.cpr) || 0,
          ctrToday: (c.today && c.today.ctr) || 0, ctr7d: (c.last7d && c.last7d.ctr) || 0, freq7d: (c.last7d && c.last7d.frequency) || 0
        }));
        return { name: a.name, currency: rep.currency || 'EGP', dailyLast7: last7, activeCamps };
      });
      if (!seriesPayload.length) {
        setAiStudioText('لا توجد بيانات يومية كافية (مطلوب 4 أيام على الأقل) — اعمل Meta Sync أولاً.');
        return;
      }
      try {
        const prompt = `أنت محلل مخاطر إعلانات (Slow-Decay Hunter).
افحص سلاسل آخر 7 أيام لكل براند في البيانات التالية (JSON):
${JSON.stringify(seriesPayload)}

مهمتك: تلقط التدهور البطيء التدريجي (زي نزول CTR عدة أيام ورا بعض، أو ارتفاع Frequency تدريجياً، أو ارتفاع CPR اليوم عن متوسط 7 أيام بشكل مستمر) حتى لو لسه مضربش إنذار طوارئ!
اكتب التقرير بالمصري الاحترافي ومختصر:
- 🟡 الحسابات/الحملات اللي فيها بوادر تدهور بطيء (اذكر الأرقام الدالة + التدخل الوقائي المقترح).
- 🟢 لو كل الحسابات مستقرة ومفيش تدهور تدريجي، قول كده بوضوح.`;
        const txt = await callGeminiRaw(prompt, { maxTokens: 900, temperature: 0.35 });
        setAiCache(cKey, txt);
        setAiStudioText(txt);
      } catch (err) { setAiStudioText('❌ ' + err.message); }
    }

    // ====== Feature 3C: 100% Automatic Time vs Retainer ROI (V13.0) ======
    let AUTO_DWELL_SESSION = null;
    let AUTO_DWELL_INTERVAL = null;
    const AUTO_DWELL_LOCAL_KEY = 'smm_auto_dwell_v1261';
    const BRAND_OPENED_LOCAL_KEY = 'smm_brand_opened_v132';

    function loadLocalAutoDwellMap() {
      try {
        const raw = JSON.parse(localStorage.getItem(AUTO_DWELL_LOCAL_KEY) || '{}');
        return (raw && typeof raw === 'object') ? raw : {};
      } catch (e) { return {}; }
    }
    function saveLocalAutoDwellMap(mapObj) {
      try { localStorage.setItem(AUTO_DWELL_LOCAL_KEY, JSON.stringify(mapObj)); } catch (e) {}
    }
    function markBrandOpenedToday(accId) {
      if (!accId) return;
      try {
        const map = JSON.parse(localStorage.getItem(BRAND_OPENED_LOCAL_KEY) || '{}');
        map[String(accId)] = APP_DATA.today || getLocalToday();
        localStorage.setItem(BRAND_OPENED_LOCAL_KEY, JSON.stringify(map));
      } catch (e) {}
    }
    function updateLiveDwellBadges() {
      const b1 = document.getElementById('bcrLiveTimerBadge');
      const b2 = document.getElementById('campLiveTimerBadge');
      if (!AUTO_DWELL_SESSION) {
        if (b1) b1.classList.add('hidden');
        if (b2) b2.classList.add('hidden');
        return;
      }
      const totalSec = Math.max(0, Math.floor((Date.now() - AUTO_DWELL_SESSION.totalStartedAt) / 1000));
      const mm = String(Math.floor(totalSec / 60)).padStart(2, '0');
      const ss = String(totalSec % 60).padStart(2, '0');
      const txt = `⏱ ${mm}:${ss}`;
      if (b1) { b1.textContent = txt; b1.classList.remove('hidden'); }
      if (b2) { b2.textContent = txt; b2.classList.remove('hidden'); }
      if (typeof updateDynamicIsland === 'function') updateDynamicIsland();
    }

    function startAutoDwellTracker(accId) {
      if (IS_READONLY || !accId) return;
      markBrandOpenedToday(accId);
      if (AUTO_DWELL_SESSION && String(AUTO_DWELL_SESSION.accId) === String(accId)) {
        updateLiveDwellBadges();
        return;
      }
      if (AUTO_DWELL_SESSION) stopAutoDwellTracker();
      const now = Date.now();
      AUTO_DWELL_SESSION = { accId: String(accId), totalStartedAt: now, lastFlushAt: now };
      updateLiveDwellBadges();
      if (AUTO_DWELL_INTERVAL) clearInterval(AUTO_DWELL_INTERVAL);
      AUTO_DWELL_INTERVAL = setInterval(() => {
        if (!AUTO_DWELL_SESSION) { clearInterval(AUTO_DWELL_INTERVAL); AUTO_DWELL_INTERVAL = null; return; }
        updateLiveDwellBadges();
        const sinceFlushSec = Math.floor((Date.now() - AUTO_DWELL_SESSION.lastFlushAt) / 1000);
        if (sinceFlushSec >= 60) {
          AUTO_DWELL_SESSION.lastFlushAt = Date.now();
          const addM = Math.min(5, Math.round((sinceFlushSec / 60) * 10) / 10);
          logAutoAccountMinutes(AUTO_DWELL_SESSION.accId, addM, '');
        }
      }, 1000);
    }

    function stopAutoDwellTracker() {
      if (AUTO_DWELL_INTERVAL) { clearInterval(AUTO_DWELL_INTERVAL); AUTO_DWELL_INTERVAL = null; }
      if (!AUTO_DWELL_SESSION || IS_READONLY) { AUTO_DWELL_SESSION = null; updateLiveDwellBadges(); return; }
      const { accId, lastFlushAt } = AUTO_DWELL_SESSION;
      AUTO_DWELL_SESSION = null;
      updateLiveDwellBadges();
      const elapsedSec = Math.floor((Date.now() - lastFlushAt) / 1000);
      if (elapsedSec < 15) return;
      const mins = Math.min(45, Math.max(0.5, Math.round((elapsedSec / 60) * 2) / 2));
      logAutoAccountMinutes(accId, mins, '');
    }

    async function logAutoAccountMinutes(accId, addMins, logReason) {
      if (IS_READONLY || !accId || !addMins || addMins <= 0) return;
      const ym = String(APP_DATA.today || new Date().toISOString().slice(0, 10)).slice(0, 7);
      // Save immediately to localStorage as instant resilient store
      const localMap = loadLocalAutoDwellMap();
      const lKey = `${ym}:${accId}`;
      localMap[lKey] = Math.round(((Number(localMap[lKey]) || 0) + addMins) * 10) / 10;
      saveLocalAutoDwellMap(localMap);

      const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(accId));
      if (!acc) return;
      try {
        const rep = logReason
          ? buildUpdatedReportWithLog(acc, 'work', `${logReason} (${Math.round(addMins)} دقيقة)`)
          : ((acc.fbAdsReport && typeof acc.fbAdsReport === 'object') ? Object.assign({}, acc.fbAdsReport) : {});
        const meta = (rep._meta && typeof rep._meta === 'object') ? Object.assign({}, rep._meta) : {};
        if (!meta.workMinutesLog || typeof meta.workMinutesLog !== 'object') meta.workMinutesLog = {};
        meta.workMinutesLog[ym] = Math.round(((Number(meta.workMinutesLog[ym]) || 0) + addMins) * 10) / 10;
        rep._meta = meta;
        acc.fbAdsReport = normalizeAdsReport(rep);
        // Silent background sync to Supabase
        sb.from('accounts').update({ fb_ads_report: rep }).eq('id', acc.id).then(() => {}).catch(() => {});
      } catch (e) {}
    }

    // Flush active dwell session if user switches away / closes tab
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && AUTO_DWELL_SESSION) stopAutoDwellTracker();
    });

    function estimateTaskMinutesByType(t) {
      const hay = `${t.type || ''} ${t.otherType || ''} ${t.details || ''}`.toLowerCase();
      if (/(مونتاج|فيديو|ريل|reel|video|edit|تصوير|shoot)/i.test(hay)) return 45;
      if (/(تصميم|ديزاين|بوستر|منيو|design|carousel|كاروسيل)/i.test(hay)) return 30;
      if (/(إعلان|حمل|ميتا|ads|campaign|شحن|تقرير|report)/i.test(hay)) return 20;
      if (/(نشر|بوست|ستوري|story|post|جدول)/i.test(hay)) return 15;
      return 12;
    }

    function getAccountMonthWorkBreakdown(acc, ym) {
      const rep = (acc && acc.fbAdsReport && typeof acc.fbAdsReport === 'object') ? acc.fbAdsReport : {};
      const meta = (rep._meta && typeof rep._meta === 'object') ? rep._meta : {};

      // 1. Tracked minutes (Timers + Work Session + Auto Dwell)
      let trackedMins = 0;
      if (meta.workMinutesLog && Number(meta.workMinutesLog[ym]) > 0) {
        trackedMins = Number(meta.workMinutesLog[ym]);
      } else {
        const logs = Array.isArray(meta.activityLog) ? meta.activityLog : [];
        logs.forEach(lg => {
          if (lg && lg.type === 'work' && String(lg.date || '').startsWith(ym)) {
            const m = String(lg.text || '').match(/\((\d+)\s*دقيقة\)/);
            if (m) trackedMins += Number(m[1]) || 0;
          }
        });
      }
      const localMap = loadLocalAutoDwellMap();
      const localVal = Number(localMap[`${ym}:${acc.id}`] || 0);
      if (localVal > trackedMins) trackedMins = localVal;

      // 2. Auto-estimated effort from completed tasks & real activity this month
      let autoEffortMins = 0;
      const allTasks = [...(APP_DATA.tasks || []), ...(APP_DATA.archivedTasks || [])];
      const matchedTasks = allTasks.filter(t => t && t.status === 'تم' && t.accountName === acc.name && String(t.date || '').startsWith(ym));
      matchedTasks.forEach(t => { autoEffortMins += estimateTaskMinutesByType(t); });

      // Count publish / story / topup / campaign actions logged in activityLog this month (avoid double-counting tasks)
      const logs = Array.isArray(meta.activityLog) ? meta.activityLog : [];
      let actionOps = 0;
      logs.forEach(lg => {
        if (!lg || !String(lg.date || '').startsWith(ym)) return;
        if (lg.type === 'publish') { autoEffortMins += 15; actionOps++; }
        else if (lg.type === 'story') { autoEffortMins += 10; actionOps++; }
        else if (lg.type === 'topup') { autoEffortMins += 8; actionOps++; }
      });

      // Baseline active account management effort (only if account had real activity/ads/publish this month)
      const hadPublishThisMonth = Boolean(acc.lastPublish && String(acc.lastPublish).startsWith(ym));
      const hadAdsThisMonth = Boolean(isTrackAds(acc) && ((rep.periods && rep.periods.thisMonth && Number(rep.periods.thisMonth.spend) > 0) || acc.fbActiveCampaigns > 0));
      if (hadAdsThisMonth) autoEffortMins += Math.min(90, Math.max(20, (Number(acc.fbActiveCampaigns) || 1) * 15));
      if (hadPublishThisMonth && matchedTasks.length === 0 && actionOps === 0) autoEffortMins += 20;
      if (acc.reviewedToday) autoEffortMins += 5;

      const totalMins = Math.round((trackedMins + autoEffortMins) * 10) / 10;
      return {
        trackedMins: Math.round(trackedMins),
        autoEffortMins: Math.round(autoEffortMins),
        totalMins: Math.round(totalMins),
        tasksDoneCount: matchedTasks.length
      };
    }

    function computeTimeRetainerRoiRows() {
      const ym = String(APP_DATA.today || '').slice(0, 7);
      return (APP_DATA.accounts || []).map(a => {
        const meta = (a.fbAdsReport && a.fbAdsReport._meta) ? a.fbAdsReport._meta : {};
        const retainer = Number(meta.retainerAmount || 0);
        const brk = getAccountMonthWorkBreakdown(a, ym);
        const mins = brk.totalMins;
        const hrs = Math.round((mins / 60) * 100) / 100;
        const egpPerHr = (retainer > 0 && hrs > 0) ? Math.round(retainer / hrs) : null;
        return { acc: a, retainer, mins, trackedMins: brk.trackedMins, autoEffortMins: brk.autoEffortMins, tasksDoneCount: brk.tasksDoneCount, hrs, egpPerHr, ym };
      }).sort((x, y) => (y.retainer - x.retainer) || (y.mins - x.mins));
    }

    async function saveInlineRetainerAmount(accId, inputEl) {
      if (IS_READONLY || !accId || !inputEl) return;
      const acc = (APP_DATA.accounts || []).find(a => String(a.id) === String(accId));
      if (!acc) return;
      const val = Math.max(0, Math.round(Number(inputEl.value) || 0));
      const curVal = Number((acc.fbAdsReport && acc.fbAdsReport._meta && acc.fbAdsReport._meta.retainerAmount) || 0);
      if (val === curVal) return;
      try {
        const rep = (acc.fbAdsReport && typeof acc.fbAdsReport === 'object') ? Object.assign({}, acc.fbAdsReport) : {};
        const meta = (rep._meta && typeof rep._meta === 'object') ? Object.assign({}, rep._meta) : {};
        meta.retainerAmount = val;
        rep._meta = meta;
        const { error } = await sb.from('accounts').update({ fb_ads_report: rep }).eq('id', acc.id);
        if (error) throw error;
        acc.fbAdsReport = normalizeAdsReport(rep);
        inputEl.classList.add('is-saved');
        setTimeout(() => {
          const m = document.getElementById('timeRoiModal');
          if (m && !m.classList.contains('hidden')) renderTimeRetainerRoiBody();
        }, 220);
        showToast(`💾 تم حفظ باقة "${acc.name}": ${val.toLocaleString()} EGP/شهر`);
      } catch (err) {
        showToast('❌ تعذّر حفظ الباقة: ' + err.message);
      }
    }

    function openTimeRetainerRoiModal() {
      if (IS_READONLY) return;
      closeAllPopovers();
      renderTimeRetainerRoiBody();
      document.getElementById('timeRoiModal').classList.remove('hidden');
    }

    function renderTimeRetainerRoiBody() {
      const rows = computeTimeRetainerRoiRows();
      const ym = String(APP_DATA.today || '').slice(0, 7);
      const totRetainer = rows.reduce((sum, r) => sum + r.retainer, 0);
      const totMins = rows.reduce((sum, r) => sum + r.mins, 0);
      const totHrs = Math.round((totMins / 60) * 10) / 10;
      const avgRate = (totRetainer > 0 && totHrs > 0) ? Math.round(totRetainer / totHrs) : 0;

      const sub = document.getElementById('timeRoiSub');
      if (sub) sub.textContent = `شهر ${ym} • حساب تلقائي للوقت (التايمر + التصفح + مهامك وحملاتك)`;
      const body = document.getElementById('timeRoiBody');
      if (body) {
        body.innerHTML = `
          <div class="digest-kpi-grid">
            <div class="digest-kpi"><div class="lbl">إجمالي الباقات المسجّلة</div><div class="val">${totRetainer.toLocaleString()}</div></div>
            <div class="digest-kpi"><div class="lbl">إجمالي وقت الشهر (أوتوماتيك)</div><div class="val" style="color:#64B5FF;">${totHrs} س</div></div>
            <div class="digest-kpi"><div class="lbl">متوسط العائد/ساعة</div><div class="val" style="color:#5CE07B;">${avgRate ? avgRate.toLocaleString() + ' EGP' : '—'}</div></div>
            <div class="digest-kpi"><div class="lbl">حسابات بباقة مسجلة</div><div class="val">${rows.filter(r => r.retainer > 0).length} / ${rows.length}</div></div>
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:9px; font-size:11.5px; color:var(--muted);">
            <span>⚡ الوقت بيتحسب تلقائياً — اكتب قيمة الباقة مرة واحدة هنا (تتحفظ أوتوماتيك لكل الشهور) أو ملّيها بالصوت:</span>
            <button type="button" class="btn btn-ai btn-xs" onclick="closeTimeRetainerRoiModal(); openVoiceActionModal();">🎙️ إملاء الباقات بالصوت</button>
          </div>
          <div class="lb-table-wrap" style="margin-bottom:10px;">
            <table class="lb-table">
              <thead><tr><th>البراند</th><th>الباقة الشهرية (EGP)</th><th>الوقت التلقائي</th><th>العائد / ساعة</th></tr></thead>
              <tbody>
                ${rows.map(r => `<tr>
                  <td style="font-weight:800; cursor:pointer;" onclick="closeTimeRetainerRoiModal(); openAccountModal('${r.acc.id}','summary');">${esc(r.acc.name)}</td>
                  <td>
                    <input type="number" min="0" step="100" class="roi-inline-input"
                      value="${r.retainer > 0 ? r.retainer : ''}"
                      placeholder="اكتب الباقة"
                      onblur="saveInlineRetainerAmount('${r.acc.id}', this)"
                      onkeydown="if(event.key==='Enter'){ this.blur(); }" />
                  </td>
                  <td>
                    <div style="font-weight:800;">${r.mins > 0 ? `${r.mins} د (${r.hrs} س)` : '<span style="color:var(--muted);">0 د</span>'}</div>
                    ${r.mins > 0 ? `<div class="roi-time-sub">${r.trackedMins ? `⏱ ${r.trackedMins}د فعلي` : ''}${r.trackedMins && r.autoEffortMins ? ' + ' : ''}${r.autoEffortMins ? `⚡ ${r.autoEffortMins}د نشاط` : ''}</div>` : ''}
                  </td>
                  <td style="font-weight:800; color:${r.egpPerHr ? (r.egpPerHr >= avgRate ? '#5CE07B' : '#FFB84D') : 'var(--muted)'};">${r.egpPerHr ? r.egpPerHr.toLocaleString() + ' EGP/س' : '—'}</td>
                </tr>`).join('')}
              </tbody>
            </table>
          </div>
          <div style="font-size:11px; color:var(--muted);">🤖 كل فتح لحملات أو بروفايل براند أو جلسة تايمر أو مهمة منجزة بيتسجّل وقتها تلقائياً هنا شهرياً.</div>`;
      }
    }

    function closeTimeRetainerRoiModal() {
      const m = document.getElementById('timeRoiModal');
      if (m) m.classList.add('hidden');
    }

    async function runAiTimeRetainerAnalysis() {
      const rows = computeTimeRetainerRoiRows();
      closeTimeRetainerRoiModal();
      openAiStudioShell('⏱️ تحليل ربحية الوقت والباقات (AI ROI)', 'تقييم التوازن بين مجهودك الفعلي وقيمة باقة كل عميل', '', () => runAiTimeRetainerAnalysis());
      const compact = rows.map(r => ({
        brand: r.acc.name, retainerEGP: r.retainer, totalWorkedMinutes: r.mins,
        trackedTimerAndDwellMins: r.trackedMins, autoEffortFromTasksAndAdsMins: r.autoEffortMins,
        effectiveEgpPerHour: r.egpPerHr, alerts: alertCount(r.acc), rateDays: r.acc.rateDays
      }));
      try {
        const prompt = `أنت مستشار بيزنس لمدير سوشيال ميديا ووكالة تسويق صغيرة في مصر.
دي بيانات الباقات الشهرية مقابل دقايق الشغل المحسوبة تلقائياً هذا الشهر (JSON):
${JSON.stringify(compact)}

اعطني تحليل ربحي صريح وعملي بالمصري:
1. 💰 أكتر العملاء ربحية ومريحين في الوقت.
2. ⚠️ العملاء اللي بياخدوا وقت/مجهود أكبر من باقتهم (أو محتاجين إعادة تسعير/تنظيم شغل).
3. 🎯 2 خطوات عملية لزيادة عائد الساعة الشهر الجاي.
(لو لسه في عملاء باقتهم 0، نبّهني باختصار أكتب باقتهم مرة واحدة).`;
        const txt = await callGeminiRaw(prompt, { maxTokens: 850, temperature: 0.45 });
        setAiStudioText(txt);
      } catch (err) { setAiStudioText('❌ ' + err.message); }
    }

    // ============================================================
