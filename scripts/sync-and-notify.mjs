// ============================================================
// مدير السوشيال ميديا V14.0 — محرك المزامنة الساعية + إيميل Brevo + إشعارات Web Push
// يعمل تلقائياً عبر GitHub Actions (Node 20 ESM)
// ============================================================
import webpush from 'web-push';

const MODE = String(process.env.MODE || 'hourly').trim().toLowerCase();
const FORCE_MORNING = String(process.env.FORCE_MORNING || 'false').trim().toLowerCase() === 'true';
const SUPABASE_URL = String(process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
const SUPABASE_SERVICE_ROLE_KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const BREVO_API_KEY = String(process.env.BREVO_API_KEY || '').trim();
const ENV_GEMINI_API_KEY = String(process.env.GEMINI_API_KEY || '').trim();
const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
const GEMINI_FALLBACK_CHAIN = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash', 'gemini-1.5-flash'];
function normalizeGeminiModel(m) {
  const clean = String(m || '').trim().replace(/^models\//i, '');
  return clean || DEFAULT_GEMINI_MODEL;
}
const ENV_GEMINI_MODEL = normalizeGeminiModel(process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL);

async function callGeminiBackground(promptText, apiKey, modelName, maxTokens = 420) {
  const key = String(apiKey || ENV_GEMINI_API_KEY || '').trim();
  if (!key) return '';
  const tryCall = async (mdl) => {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(mdl)}:generateContent?key=${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: promptText }] }],
        generationConfig: { temperature: 0.45, maxOutputTokens: maxTokens }
      })
    });
    const data = await res.json();
    if (!res.ok || data.error) {
      const msg = data && data.error ? data.error.message : String(res.status);
      return { ok: false, msg, status: res.status };
    }
    const text = (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts)
      ? data.candidates[0].content.parts.map((p) => p.text || '').join('\n').trim()
      : '';
    return { ok: true, text };
  };

  try {
    const model = normalizeGeminiModel(modelName || ENV_GEMINI_MODEL);
    const first = await tryCall(model);
    if (first.ok) return first.text;
    const sugM = String(first.msg || '').match(/models\/(gemini-[a-z0-9.\-]+)/i);
    const cands = [];
    if (sugM && sugM[1] && sugM[1] !== model) cands.push(sugM[1]);
    for (const m of GEMINI_FALLBACK_CHAIN) { if (m !== model && !cands.includes(m)) cands.push(m); }
    for (const fb of cands) {
      const retry = await tryCall(fb);
      if (retry.ok) return retry.text;
    }
    console.warn('⚠️ Background Gemini warning:', first.msg);
    return '';
  } catch (err) {
    console.warn('⚠️ Background Gemini network error:', err.message);
    return '';
  }
}

async function generateBgExecutiveBrief(digest, apiKey, modelName) {
  const compact = {
    today: digest.today,
    totalAccounts: digest.totalAccounts,
    adIssues: (digest.adIssues || []).slice(0, 10).map((x) => `${x.name}: ${x.detail}`),
    storiesNeed: (digest.storiesNeed || []).slice(0, 8).map((x) => `${x.name}: ${x.detail}`),
    publishNeed: (digest.publishNeed || []).slice(0, 8).map((x) => `${x.name} (${x.status})`),
    urgentTasks: (digest.urgentTasks || []).slice(0, 6).map((t) => `${t.account_name || 'عام'}: ${t.details || t.type}`)
  };
  const prompt = `أنت مساعد تنفيذي خبير لمدير سوشيال ميديا وميديا باير في مصر.
بناءً على ملخص اليوم (JSON):
${JSON.stringify(compact)}

اكتب ملخصاً تنفيذياً مركزاً في 3 سطور فقط باللهجة المصرية الاحترافية (بدون مقدمات):
1. 🚨 أهم خطر تبدأ بيه فوراً: ...
2. 🚀 أكبر أولوية النهاردة: ...
3. ⏳ إيه اللي يتأجل أو يتجمع سوا: ...`;
  return callGeminiBackground(prompt, apiKey, modelName, 360);
}
const BREVO_SENDER_EMAIL = String(process.env.BREVO_SENDER_EMAIL || '').trim();
const BREVO_SENDER_NAME = String(process.env.BREVO_SENDER_NAME || 'مدير السوشيال').trim();
const VAPID_PUBLIC_KEY = String(process.env.VAPID_PUBLIC_KEY || '').trim();
const VAPID_PRIVATE_KEY = String(process.env.VAPID_PRIVATE_KEY || '').trim();
const VAPID_SUBJECT = String(process.env.VAPID_SUBJECT || (BREVO_SENDER_EMAIL ? `mailto:${BREVO_SENDER_EMAIL}` : 'mailto:notifications@socialmanager.app')).trim();
const APP_URL = String(process.env.APP_URL || '').trim().replace(/\/+$/, '');

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('❌ Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in GitHub Secrets.');
  process.exit(1);
}

const PUSH_READY = Boolean(VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY);
if (PUSH_READY) {
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
}

const ZERO_DEC_CURRENCIES = { BIF:1, CLP:1, DJF:1, GNF:1, JPY:1, KMF:1, KRW:1, MGA:1, PYG:1, RWF:1, UGX:1, VND:1, VUV:1, XAF:1, XOF:1, XPF:1 };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ====== Cairo Time Helpers (Auto DST / Standard Time) ======
function getCairoNow() {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
  const parts = {};
  fmt.formatToParts(now).forEach((p) => { parts[p.type] = p.value; });
  const hourNum = Number(parts.hour === '24' ? '0' : parts.hour);
  const hh = String(hourNum).padStart(2, '0');
  const mm = String(parts.minute || '00').padStart(2, '0');
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${hh}:${mm}`,
    hour: hourNum,
    minute: Number(mm),
    ms: now.getTime()
  };
}

function tsToCairoDate(d) {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });
  const parts = {};
  fmt.formatToParts(d).forEach((p) => { parts[p.type] = p.value; });
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function parseIsoMs(iso) {
  if (!iso) return NaN;
  const s = String(iso).trim().replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
  const ms = Date.parse(s);
  return Number.isNaN(ms) ? NaN : ms;
}

function isoToCairoDate(iso) {
  if (!iso) return '';
  const ms = parseIsoMs(iso);
  if (!Number.isNaN(ms)) return tsToCairoDate(new Date(ms));
  const m = String(iso).trim().match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : '';
}

function diffDays(d1, d2) {
  if (!d1 || !d2) return 0;
  const a = new Date(d1 + 'T00:00:00Z');
  const b = new Date(d2 + 'T00:00:00Z');
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

function addDaysStr(dateStr, days) {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + Math.floor(Number(days) || 0));
  return d.toISOString().slice(0, 10);
}

function escHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ====== Supabase REST Admin Helpers ======
async function sbReq(path, opts = {}) {
  const method = opts.method || 'GET';
  const headers = {
    apikey: SUPABASE_SERVICE_ROLE_KEY,
    ...(SUPABASE_SERVICE_ROLE_KEY.startsWith('sb_secret_') ? {} : { Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}` }),
    ...(opts.headers || {})
  };
  let body;
  if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  const res = await fetch(`${SUPABASE_URL}${path}`, { method, headers, body });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch (_) {}
  if (!res.ok) {
    throw new Error(`Supabase ${method} ${path} failed (${res.status}): ${(json && (json.message || json.msg || json.error_description)) || text.slice(0, 200)}`);
  }
  return json;
}

async function fetchAuthUsersMap() {
  const map = {};
  try {
    let page = 1;
    for (let i = 0; i < 10; i++) {
      const resp = await sbReq(`/auth/v1/admin/users?page=${page}&per_page=200`);
      const users = (resp && Array.isArray(resp.users)) ? resp.users : [];
      users.forEach((u) => {
        if (u && u.id) map[u.id] = u.email || '';
      });
      if (users.length < 200) break;
      page++;
    }
  } catch (err) {
    console.warn('⚠️ Could not list Supabase auth users:', err.message);
  }
  return map;
}

async function updateUserSettings(userId, patch) {
  return sbReq(`/rest/v1/user_settings?user_id=eq.${encodeURIComponent(userId)}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: { ...patch, updated_at: new Date().toISOString() }
  });
}

async function updateAccountRow(accId, patch) {
  return sbReq(`/rest/v1/accounts?id=eq.${encodeURIComponent(accId)}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: patch
  });
}

// ====== Meta Graph API Helpers (Exact V9.2 Accuracy) ======
async function safeFetchJson(url) {
  try {
    const res = await fetch(url);
    return await res.json();
  } catch (e) {
    return { error: { message: e.message } };
  }
}

function isTokenExpiredError(resp) {
  if (!resp || !resp.error) return false;
  const code = Number(resp.error.code);
  const sub = Number(resp.error.error_subcode);
  const msg = String(resp.error.message || '');
  if (code === 190 || sub === 463 || sub === 467) return true;
  return /session has expired|expired|invalid oauth|error validating access token/i.test(msg);
}

async function fetchAllPageTokens(masterToken) {
  const tokens = {};
  let nextUrl = `https://graph.facebook.com/v21.0/me/accounts?fields=id,access_token&limit=100&access_token=${encodeURIComponent(masterToken)}`;
  for (let p = 0; p < 5 && nextUrl; p++) {
    const resp = await safeFetchJson(nextUrl);
    if (isTokenExpiredError(resp)) return { tokenExpired: true, tokens };
    if (resp && Array.isArray(resp.data)) {
      resp.data.forEach((pg) => {
        if (pg && pg.id && pg.access_token) tokens[String(pg.id)] = pg.access_token;
      });
    }
    nextUrl = (resp && resp.paging && resp.paging.next) ? resp.paging.next : '';
  }
  return { tokenExpired: false, tokens };
}

function normalizeFundsDigits(s) {
  const map = { '٠':'0','١':'1','٢':'2','٣':'3','٤':'4','٥':'5','٦':'6','٧':'7','٨':'8','٩':'9','۰':'0','۱':'1','۲':'2','۳':'3','۴':'4','۵':'5','۶':'6','۷':'7','۸':'8','۹':'9','٬':',','٫':'.' };
  return String(s || '').replace(/[٠-٩۰-۹٬٫]/g, (ch) => (map[ch] !== undefined ? map[ch] : ch));
}

function parseFundsNumberToken(tok) {
  let t = String(tok || '').replace(/[^\d.,]/g, '');
  if (!t || !/\d/.test(t)) return null;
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
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 100) / 100;
}

function parseFundingSourceFunds(fundingDetails, isPrepay, currency) {
  const res = { fundsBalance: null, fundingDisplayString: '', fundingType: 0, hasBalanceKeyword: false };
  if (!fundingDetails || typeof fundingDetails !== 'object') return res;
  const raw = String(fundingDetails.display_string || '').trim();
  res.fundingType = Number(fundingDetails.type) || 0;
  res.fundingDisplayString = raw.slice(0, 140);
  if (!raw) return res;

  const norm = normalizeFundsDigits(raw);
  const low = norm.toLowerCase();
  const balRe = /(available|balance|prepaid|funds|credit\s*balance|رصيد|متاح|المتاح|مسبق|مدفوع|محفظة|أموال|بقيمة)/i;
  const cardRe = /(\*+|•{2,}|·{2,}|xxxx|\bvisa\b|\bmaster\s*card\b|\bamex\b|\bdiscover\b|\bpaypal\b|\bending\b|فيزا|ماستر|بطاقة|تنتهي)/i;
  const hasBal = balRe.test(low);
  res.hasBalanceKeyword = hasBal;
  const hasCard = cardRe.test(low);
  const curCode = String(currency || '').trim().toLowerCase();
  const hasCur = Boolean(
    (curCode && low.indexOf(curCode) >= 0) ||
    /(\b(?:egp|usd|sar|aed|eur|gbp|kwd|qar|bhd|omr|jod|lyd|mad|dzd|tnd|try)\b|ج\.م|ر\.س|د\.إ|د\.ك|[$£€])/i.test(low)
  );
  if (hasCard && !hasBal) return res;
  if (!hasBal && !(isPrepay && hasCur)) return res;

  const cleaned = norm
    .replace(/(?:\*+|•+|·+|xxxx)\s*\d+/gi, ' ')
    .replace(/\b\d{1,2}\s*\/\s*\d{2,4}\b/g, ' ');

  const parenMatches = cleaned.match(/\(([^)]+)\)/g) || [];
  for (let pi = 0; pi < parenMatches.length; pi++) {
    const numM = parenMatches[pi].match(/\d[\d.,]*/);
    if (numM) {
      const val = parseFundsNumberToken(numM[0]);
      if (val !== null) { res.fundsBalance = val; return res; }
    }
  }
  const allNums = cleaned.match(/\d[\d.,]*/g) || [];
  for (let ni = allNums.length - 1; ni >= 0; ni--) {
    const val = parseFundsNumberToken(allNums[ni]);
    if (val !== null) { res.fundsBalance = val; return res; }
  }
  return res;
}

function isPublishedReelItem(item, storyIdSet) {
  if (!item) return false;
  if (item.published === false || item.is_published === false) return false;
  if (item.scheduled_publish_time) return false;
  if (storyIdSet && item.id && storyIdSet[String(item.id)]) return false;
  const pl = String(item.permalink_url || '').toLowerCase();
  if (pl && (pl.indexOf('/stories/') >= 0 || pl.indexOf('/ads/') >= 0)) return false;
  const st = item.status;
  if (st && typeof st === 'object') {
    const vs = String(st.video_status || '').toLowerCase();
    if (vs && vs !== 'ready') return false;
    const pp = st.publishing_phase;
    if (pp && typeof pp === 'object') {
      const pStatus = String(pp.publish_status || '').toLowerCase();
      if (pStatus && pStatus !== 'published') return false;
      const phStatus = String(pp.status || '').toLowerCase();
      if (phStatus && phStatus !== 'complete') return false;
    }
  }
  const hasReelPermalink = Boolean(pl && (pl.indexOf('/reel/') >= 0 || pl.indexOf('/reels/') >= 0));
  if (pl && !hasReelPermalink && pl.indexOf('/videos/') < 0) return false;
  if (item.published === true) return true;
  if (st && st.publishing_phase && String(st.publishing_phase.publish_status || '').toLowerCase() === 'published') return true;
  if (hasReelPermalink && st && String(st.video_status || '').toLowerCase() === 'ready') return true;
  return false;
}

function pickLatestPostDate(resp, nowMs, opts = {}) {
  let maxMs = 0, maxDate = '';
  if (!resp || resp.error || !Array.isArray(resp.data)) return { ms: 0, date: '' };
  resp.data.forEach((item) => {
    if (!item) return;
    if (item.is_published === false || item.published === false) return;
    if (item.scheduled_publish_time) return;
    const pl = String(item.permalink_url || '').toLowerCase();
    if (pl && pl.indexOf('/stories/') >= 0) return;
    if (opts.onlyFromId && (!item.from || String(item.from.id) !== String(opts.onlyFromId))) return;
    if (opts.reelMode && !isPublishedReelItem(item, opts.storyIdSet)) return;
    const rawTime = item.created_time || '';
    if (!rawTime) return;
    const ms = parseIsoMs(rawTime);
    if (!Number.isNaN(ms) && ms > nowMs + 3600000) return;
    const dt = isoToCairoDate(rawTime);
    if (!dt) return;
    if (dt > maxDate || (dt === maxDate && !Number.isNaN(ms) && ms > maxMs)) {
      maxDate = dt;
      maxMs = Number.isNaN(ms) ? 0 : ms;
    }
  });
  return { ms: maxMs, date: maxDate };
}

function pickNewestEngagementPost(resp, nowMs) {
  if (!resp || resp.error || !Array.isArray(resp.data) || !resp.data.length) return null;
  let best = null, bestMs = -1;
  resp.data.forEach((p) => {
    if (!p) return;
    const ms = parseIsoMs(p.created_time || '');
    if (!Number.isNaN(ms) && ms > nowMs + 3600000) return;
    const score = Number.isNaN(ms) ? 0 : ms;
    if (!best || score > bestMs) { best = p; bestMs = score; }
  });
  return best;
}

function mapAdAccountStatus(code) {
  const m = { 1:'نشط', 2:'معطّل (DISABLED)', 3:'رصيد غير مسدّد (UNSETTLED)', 7:'قيد المراجعة', 8:'تسوية معلّقة', 9:'فترة سماح للدفع', 100:'جاري الإغلاق', 101:'مغلق' };
  return m[code] || ('حالة: ' + code);
}

function mapDisableReason(code) {
  const m = { 0:'', 1:'مخالفة سياسات الإعلانات', 2:'تقييد عنوان IP', 3:'فشل الدفع / مشكلة في البطاقة', 4:'حساب مغلق', 5:'مراجعة سياسات مستمرة', 6:'مخالفة شروط الخدمة', 7:'مراجعة أمان مؤقتة', 8:'طلب إعادة تفعيل', 9:'حساب غير نشط' };
  return m[code] || '';
}

function detectCampaignGoal(objective, adsets) {
  const activeSets = (adsets || []).filter((a) => a.effective_status === 'ACTIVE');
  const pool = activeSets.length ? activeSets : (adsets || []);
  let optGoal = '', destType = '';
  if (pool.length) {
    const gc = {}, dc = {};
    pool.forEach((a) => {
      if (a.optimization_goal) gc[a.optimization_goal] = (gc[a.optimization_goal] || 0) + 1;
      if (a.destination_type) dc[a.destination_type] = (dc[a.destination_type] || 0) + 1;
    });
    optGoal = String(Object.keys(gc).sort((a, b) => gc[b] - gc[a])[0] || '').toUpperCase();
    destType = String(Object.keys(dc).sort((a, b) => dc[b] - dc[a])[0] || '').toUpperCase();
  }
  const obj = String(objective || '').toUpperCase();
  if (optGoal === 'CONVERSATIONS' || optGoal === 'REPLIES' || destType === 'MESSENGER' || destType === 'WHATSAPP' || destType === 'INSTAGRAM_DIRECT' || obj === 'MESSAGES') {
    let lbl = 'رسالة', goalAr = 'رسائل';
    if (destType === 'WHATSAPP') { lbl = 'رسالة واتساب'; goalAr = 'رسائل واتساب'; }
    else if (destType === 'INSTAGRAM_DIRECT') { lbl = 'رسالة IG'; goalAr = 'رسائل إنستجرام'; }
    else if (destType === 'MESSENGER') { lbl = 'رسالة ماسنجر'; goalAr = 'رسائل ماسنجر'; }
    return { key:'CONVERSATIONS', goalAr, resultLabel:lbl, actionKeys:['onsite_conversion.messaging_conversation_started_7d','messaging_conversation_started_7d','onsite_conversion.total_messaging_connection','onsite_conversion.messaging_first_reply'], perThousand:false, isAwareness:false };
  }
  if (optGoal === 'POST_ENGAGEMENT' || obj === 'POST_ENGAGEMENT') return { key:'POST_ENGAGEMENT', goalAr:'تفاعل على البوست', resultLabel:'تفاعل', actionKeys:['post_engagement','page_engagement'], perThousand:false, isAwareness:false };
  if (optGoal === 'PAGE_LIKES') return { key:'PAGE_LIKES', goalAr:'إعجاب بالصفحة', resultLabel:'إعجاب', actionKeys:['like','page_engagement'], perThousand:false, isAwareness:false };
  if (optGoal === 'THRUPLAY' || optGoal === 'TWO_SECOND_CONTINUOUS_VIDEO_VIEWS' || obj === 'VIDEO_VIEWS') return { key:'THRUPLAY', goalAr:'مشاهدات فيديو (ThruPlay)', resultLabel:'مشاهدة', actionKeys:['video_thruplay_watched_actions','video_view'], useThruplayField:(optGoal === 'THRUPLAY'), perThousand:false, isAwareness:false };
  if (optGoal === 'LEAD_GENERATION' || optGoal === 'QUALITY_LEAD' || obj === 'OUTCOME_LEADS' || obj === 'LEAD_GENERATION') return { key:'LEAD_GENERATION', goalAr:'عملاء محتملين (Leads)', resultLabel:'ليد', actionKeys:['lead','onsite_conversion.lead_grouped','offsite_conversion.fb_pixel_lead'], perThousand:false, isAwareness:false };
  if (optGoal === 'OFFSITE_CONVERSIONS' || optGoal === 'VALUE' || obj === 'OUTCOME_SALES' || obj === 'CONVERSIONS' || obj === 'PRODUCT_CATALOG_SALES') return { key:'SALES', goalAr:'مبيعات / تحويلات', resultLabel:'شراء', actionKeys:['omni_purchase','purchase','offsite_conversion.fb_pixel_purchase','onsite_web_purchase','lead','offsite_conversion.fb_pixel_lead'], perThousand:false, isAwareness:false };
  if (optGoal === 'LANDING_PAGE_VIEWS') return { key:'LANDING_PAGE_VIEWS', goalAr:'زيارات صفحة', resultLabel:'زيارة', actionKeys:['landing_page_view','omni_landing_page_view','link_click'], perThousand:false, isAwareness:false };
  if (optGoal === 'LINK_CLICKS' || obj === 'LINK_CLICKS' || obj === 'OUTCOME_TRAFFIC') return { key:'LINK_CLICKS', goalAr:'زيارات / نقرات رابط', resultLabel:'نقرة', actionKeys:['link_click','landing_page_view'], perThousand:false, isAwareness:false };
  if (optGoal === 'VISIT_INSTAGRAM_PROFILE' || optGoal === 'PROFILE_VISIT') return { key:'PROFILE_VISIT', goalAr:'زيارات البروفايل', resultLabel:'زيارة بروفايل', actionKeys:['ig_profile_visit','link_click'], perThousand:false, isAwareness:false };
  if (optGoal === 'IMPRESSIONS') return { key:'IMPRESSIONS', goalAr:'ظهور (CPM)', resultLabel:'ظهور', actionKeys:[], perThousand:true, useImpressions:true, isAwareness:true };
  if (optGoal === 'REACH' || optGoal === 'AD_RECALL_LIFT' || obj === 'OUTCOME_AWARENESS' || obj === 'REACH' || obj === 'BRAND_AWARENESS') return { key:'REACH', goalAr:'وصول / وعي', resultLabel:'وصول', actionKeys:[], perThousand:true, useImpressions:false, isAwareness:true };
  return { key:'POST_ENGAGEMENT', goalAr:'تفاعل / رسائل', resultLabel:'تفاعل', actionKeys:['post_engagement','onsite_conversion.messaging_conversation_started_7d','page_engagement','link_click'], perThousand:false, isAwareness:false };
}

function parseAccountSummaryInsight(row) {
  if (!row) return { spend:0, reach:0, impressions:0, frequency:0, ctr:0, cpm:0 };
  return {
    spend: Math.round((Number(row.spend) || 0) * 100) / 100,
    reach: Number(row.reach) || 0,
    impressions: Number(row.impressions) || 0,
    frequency: Math.round((Number(row.frequency) || 0) * 100) / 100,
    ctr: Math.round((Number(row.ctr) || 0) * 100) / 100,
    cpm: Math.round((Number(row.cpm) || 0) * 100) / 100
  };
}

function parseCampaignInsight(row, goalSpec) {
  const empty = { spend:0, reach:0, impressions:0, frequency:0, ctr:0, results:0, resultLabel:goalSpec.resultLabel, cpr:0, perThousand:Boolean(goalSpec.perThousand), isAwareness:Boolean(goalSpec.isAwareness), hookRate:0, holdRate:0, avgWatchSec:0 };
  if (!row) return empty;
  const spend = Math.round((Number(row.spend) || 0) * 100) / 100;
  const reach = Number(row.reach) || 0;
  const impressions = Number(row.impressions) || 0;
  const frequency = Math.round((Number(row.frequency) || 0) * 100) / 100;
  const ctr = Math.round((Number(row.ctr) || 0) * 100) / 100;
  const cpm = Math.round((Number(row.cpm) || 0) * 100) / 100;
  const sumActArr = (arr) => Array.isArray(arr) ? arr.reduce((accS, v) => accS + (Number(v && v.value) || 0), 0) : 0;
  const actMap = {}, cpaMap = {};
  if (Array.isArray(row.actions)) row.actions.forEach((a) => { actMap[a.action_type] = Number(a.value) || 0; });
  if (Array.isArray(row.cost_per_action_type)) row.cost_per_action_type.forEach((a) => { cpaMap[a.action_type] = Number(a.value) || 0; });
  const views3s = Number(actMap['video_view'] || 0) || sumActArr(row.video_play_actions);
  const thruPlays = sumActArr(row.video_thruplay_watched_actions) || sumActArr(row.video_p75_watched_actions) || sumActArr(row.video_p50_watched_actions);
  const hookRate = (impressions >= 100 && views3s > 0) ? Math.min(100, Math.round((views3s / impressions) * 1000) / 10) : 0;
  const holdRate = (views3s >= 30 && thruPlays > 0) ? Math.min(100, Math.round((thruPlays / views3s) * 1000) / 10) : 0;
  const avgWatchSec = Math.round(sumActArr(row.video_avg_time_watched_actions) * 10) / 10;
  if (goalSpec.perThousand) {
    const resCount = goalSpec.useImpressions ? impressions : reach;
    const cpr = resCount > 0 ? (goalSpec.useImpressions && cpm > 0 ? cpm : Math.round(((spend / resCount) * 1000) * 100) / 100) : 0;
    return { spend, reach, impressions, frequency, ctr, results:resCount, resultLabel:goalSpec.resultLabel, cpr, perThousand:true, isAwareness:true, hookRate, holdRate, avgWatchSec };
  }

  let results = 0, matchedKey = '', label = goalSpec.resultLabel;
  if (goalSpec.useThruplayField && Array.isArray(row.video_thruplay_watched_actions) && row.video_thruplay_watched_actions.length) {
    let tp = 0;
    row.video_thruplay_watched_actions.forEach((v) => { tp += Number(v.value) || 0; });
    if (tp > 0) { results = Math.round(tp); matchedKey = 'video_thruplay_watched_actions'; }
  }
  if (results === 0 && Array.isArray(goalSpec.actionKeys)) {
    for (let i = 0; i < goalSpec.actionKeys.length; i++) {
      const k = goalSpec.actionKeys[i];
      if (actMap[k] > 0) {
        results = Math.round(actMap[k]);
        matchedKey = k;
        if (goalSpec.key === 'SALES' && k.includes('lead')) label = 'ليد';
        break;
      }
    }
  }
  let cpr = 0;
  if (matchedKey && cpaMap[matchedKey] > 0) cpr = Math.round(cpaMap[matchedKey] * 100) / 100;
  else if (results > 0) cpr = Math.round((spend / results) * 100) / 100;
  return { spend, reach, impressions, frequency, ctr, results, resultLabel:label, cpr, perThousand:false, isAwareness:false, hookRate, holdRate, avgWatchSec };
}

function extractAdIssueReason(ad) {
  if (Array.isArray(ad.issues_info) && ad.issues_info.length > 0) return ad.issues_info[0].error_summary || ad.issues_info[0].error_message || '';
  if (ad.ad_review_feedback && ad.ad_review_feedback.global) {
    const vals = Object.values(ad.ad_review_feedback.global).filter(Boolean);
    if (vals.length) return String(vals[0]).slice(0, 120);
  }
  return '';
}

// ====== Sync One Account (Exact V9.2 Rules) ======
async function syncOneAccount(rawAcc, pageTokens, masterToken, cairo, burnThreshold) {
  const out = { syncedPage: 0, adsSynced: 0, tokenExpired: false, emergencies: [] };
  const patch = {};
  const name = String(rawAcc.name || '').trim();
  const pageId = String(rawAcc.page_id || '').trim();
  const adAccountId = String(rawAcc.ad_account_id || '').trim();
  const tp = rawAcc.track_posts !== false;
  const ts = rawAcc.track_stories !== false;
  const td = rawAcc.track_ads !== false;
  const prevLastPub = rawAcc.last_publish ? String(rawAcc.last_publish).slice(0, 10) : '';
  const prevMat = Number(rawAcc.material_left) || 0;
  const curStories = String(rawAcc.stories_status || '').trim();
  const curStoryUntil = rawAcc.story_scheduled_until ? String(rawAcc.story_scheduled_until).slice(0, 10) : '';

  if (pageId) {
    let tk = pageTokens[pageId] || '';
    if (!tk && (tp || ts)) {
      const directPg = await safeFetchJson(`https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}?fields=access_token&access_token=${encodeURIComponent(masterToken)}`);
      if (isTokenExpiredError(directPg)) { out.tokenExpired = true; return out; }
      if (directPg && directPg.access_token) { tk = directPg.access_token; pageTokens[pageId] = tk; }
      else tk = masterToken;
    }
    if (!tk) tk = masterToken;

    const encTk = encodeURIComponent(tk);
    const encPid = encodeURIComponent(pageId);
    const nowMs = Date.now();

    const reqDefs = [
      { key: 'info', url: `https://graph.facebook.com/v21.0/${encPid}?fields=followers_count,fan_count,instagram_business_account{id,username,followers_count}&access_token=${encTk}` },
      { key: 'pic', url: `https://graph.facebook.com/v21.0/${encPid}/picture?type=large&redirect=false&access_token=${encTk}` }
    ];
    if (tp) {
      reqDefs.push(
        { key: 'pubPosts', url: `https://graph.facebook.com/v21.0/${encPid}/published_posts?fields=id,created_time,is_published&limit=15&access_token=${encTk}` },
        { key: 'postsClean', url: `https://graph.facebook.com/v21.0/${encPid}/posts?fields=id,created_time,is_published&limit=15&access_token=${encTk}` },
        { key: 'feed', url: `https://graph.facebook.com/v21.0/${encPid}/feed?fields=id,created_time,is_published,from{id}&limit=15&access_token=${encTk}` },
        { key: 'reels', url: `https://graph.facebook.com/v21.0/${encPid}/video_reels?fields=id,created_time,permalink_url,published,status,scheduled_publish_time&limit=15&access_token=${encTk}` },
        { key: 'eng', url: `https://graph.facebook.com/v21.0/${encPid}/posts?fields=id,created_time,likes.summary(true),comments.summary(true),shares&limit=5&access_token=${encTk}` },
        { key: 'sched', url: `https://graph.facebook.com/v21.0/${encPid}/scheduled_posts?fields=scheduled_publish_time&limit=50&access_token=${encTk}` }
      );
    }
    if (ts) {
      reqDefs.push(
        { key: 'stories', url: `https://graph.facebook.com/v21.0/${encPid}/stories?fields=id,creation_time&limit=25&access_token=${encTk}` }
      );
    }

    const respsArr = await Promise.all(reqDefs.map((d) => safeFetchJson(d.url)));
    if (respsArr.some(isTokenExpiredError)) { out.tokenExpired = true; return out; }
    const rm = {};
    reqDefs.forEach((d, idx) => { rm[d.key] = respsArr[idx]; });

    if (rm.pic && rm.pic.data && rm.pic.data.url) patch.profile_pic = rm.pic.data.url;
    if (rm.info && !rm.info.error) {
      const flw = rm.info.followers_count !== undefined ? rm.info.followers_count : rm.info.fan_count;
      if (flw !== undefined) patch.fb_followers = Number(flw) || 0;
    }

    if (tp) {
      let pubPostsJ = rm.pubPosts || {}, postsCleanJ = rm.postsClean || {}, feedJ = rm.feed || {};
      let reelsJ = rm.reels || {};
      const engJ = rm.eng || {}, schedJ = rm.sched || {};

      const storyIdSet = {};
      if (rm.stories && !rm.stories.error && Array.isArray(rm.stories.data)) {
        rm.stories.data.forEach((st) => { if (st && st.id) storyIdSet[String(st.id)] = true; });
      }

      if (pubPostsJ && pubPostsJ.error && Number(pubPostsJ.error.code) === 100) {
        const fbPub = await safeFetchJson(`https://graph.facebook.com/v21.0/${encPid}/published_posts?fields=id,created_time&limit=15&access_token=${encTk}`);
        if (isTokenExpiredError(fbPub)) { out.tokenExpired = true; return out; }
        if (fbPub && !fbPub.error) pubPostsJ = fbPub;
      }
      if (postsCleanJ && postsCleanJ.error && Number(postsCleanJ.error.code) === 100) {
        const fbPosts = await safeFetchJson(`https://graph.facebook.com/v21.0/${encPid}/posts?fields=id,created_time&limit=15&access_token=${encTk}`);
        if (isTokenExpiredError(fbPosts)) { out.tokenExpired = true; return out; }
        if (fbPosts && !fbPosts.error) postsCleanJ = fbPosts;
      }
      if (reelsJ && reelsJ.error && Number(reelsJ.error.code) === 100) {
        const fbReels = await safeFetchJson(`https://graph.facebook.com/v21.0/${encPid}/video_reels?fields=id,created_time,permalink_url,status&limit=15&access_token=${encTk}`);
        if (isTokenExpiredError(fbReels)) { out.tokenExpired = true; return out; }
        if (fbReels && !fbReels.error) reelsJ = fbReels;
      }

      const dPubPosts = pickLatestPostDate(pubPostsJ, nowMs).date;
      const dPosts = pickLatestPostDate(postsCleanJ, nowMs).date;
      const dFeed = pickLatestPostDate(feedJ, nowMs, { onlyFromId: pageId }).date;
      const dReels = pickLatestPostDate(reelsJ, nowMs, { reelMode: true, storyIdSet }).date;

      const candDates = [dPubPosts, dPosts, dFeed, dReels].filter(Boolean);
      if (!candDates.length) {
        const photosJ = await safeFetchJson(`https://graph.facebook.com/v21.0/${encPid}/photos?type=uploaded&fields=id,created_time&limit=10&access_token=${encTk}`);
        if (isTokenExpiredError(photosJ)) { out.tokenExpired = true; return out; }
        const phDate = pickLatestPostDate(photosJ, nowMs).date;
        if (phDate) candDates.push(phDate);
      }

      let latestPub = '';
      candDates.forEach((d) => { if (d && (!latestPub || d > latestPub)) latestPub = d; });

      const engPost = pickNewestEngagementPost(engJ, nowMs);
      if (engPost) {
        patch.last_post_likes = (engPost.likes && engPost.likes.summary && engPost.likes.summary.total_count) ? Number(engPost.likes.summary.total_count) : 0;
        patch.last_post_comments = (engPost.comments && engPost.comments.summary && engPost.comments.summary.total_count) ? Number(engPost.comments.summary.total_count) : 0;
        patch.last_post_shares = (engPost.shares && engPost.shares.count) ? Number(engPost.shares.count) : 0;
      }

      if (latestPub) {
        if (latestPub !== prevLastPub) patch.last_publish = latestPub;
        out.syncedPage = 1;
        if (prevLastPub && latestPub > prevLastPub && prevMat > 0) {
          patch.material_left = Math.max(0, prevMat - 1);
          if (patch.material_left <= 2) {
            out.emergencies.push({ key: `${rawAcc.id}:low_material`, text: `📦 ${name}: الماتريال المتبقية وصلت ${patch.material_left} فقط — يحتاج تجهيز محتوى` });
          }
        }
      }

      if (!schedJ.error && Array.isArray(schedJ.data)) {
        patch.scheduled_posts_count = schedJ.data.length;
        let maxTs = 0;
        schedJ.data.forEach((sp) => { const tsNum = Number(sp.scheduled_publish_time) || 0; if (tsNum > maxTs) maxTs = tsNum; });
        patch.scheduled_until = maxTs > 0 ? tsToCairoDate(new Date(maxTs * 1000)) : null;
      }
    }

    if (ts && rm.stories && !rm.stories.error && Array.isArray(rm.stories.data)) {
      const cnt = rm.stories.data.length;
      patch.fb_live_stories_count = cnt;
      patch.fb_story_checked_at = cairo.time;
      if (cnt > 0 && curStories !== 'متوقف' && (!curStoryUntil || curStoryUntil < cairo.date)) {
        patch.stories_status = 'تم النشر اليوم';
        patch.story_scheduled_until = cairo.date;
      }
    }

    if (rm.info && rm.info.instagram_business_account && rm.info.instagram_business_account.id && (tp || ts)) {
      const ig = rm.info.instagram_business_account;
      patch.ig_id = String(ig.id);
      if (ig.username) patch.ig_username = ig.username;
      if (ig.followers_count !== undefined) patch.ig_followers = Number(ig.followers_count) || 0;
      const igDefs = [];
      if (ts) igDefs.push({ key: 'igStories', url: `https://graph.facebook.com/v21.0/${encodeURIComponent(ig.id)}/stories?fields=id,timestamp&limit=25&access_token=${encTk}` });
      if (tp) igDefs.push({ key: 'igMedia', url: `https://graph.facebook.com/v21.0/${encodeURIComponent(ig.id)}/media?fields=timestamp&limit=5&access_token=${encTk}` });
      if (igDefs.length) {
        const igResps = await Promise.all(igDefs.map((d) => safeFetchJson(d.url)));
        const irm = {};
        igDefs.forEach((d, idx) => { irm[d.key] = igResps[idx]; });
        if (irm.igStories && !irm.igStories.error && Array.isArray(irm.igStories.data)) patch.ig_live_stories_count = irm.igStories.data.length;
        if (irm.igMedia && !irm.igMedia.error && Array.isArray(irm.igMedia.data)) {
          let igMax = '';
          irm.igMedia.data.forEach((m) => {
            const dt = m && m.timestamp ? isoToCairoDate(m.timestamp) : '';
            if (dt && (!igMax || dt > igMax)) igMax = dt;
          });
          if (igMax) patch.ig_last_publish = igMax;
        }
      }
    }
  }

  if (adAccountId && td) {
    const actId = adAccountId.startsWith('act_') ? adAccountId : ('act_' + adAccountId);
    const encAct = encodeURIComponent(actId);
    const encMaster = encodeURIComponent(masterToken);
    const insFields = 'spend,reach,impressions,frequency,ctr,cpm,actions,cost_per_action_type,video_thruplay_watched_actions,video_play_actions,video_p25_watched_actions,video_p50_watched_actions,video_p75_watched_actions,video_p95_watched_actions,video_avg_time_watched_actions';
    const campFields = encodeURIComponent(
      'id,name,objective,effective_status,daily_budget,lifetime_budget,start_time,stop_time,' +
      'adsets.limit(20){id,effective_status,optimization_goal,destination_type,daily_budget,lifetime_budget,start_time,end_time,learning_stage_info}'
    );
    const adLevelFields = encodeURIComponent(
      'id,name,campaign_id,effective_status,creative{thumbnail_url},' +
      `insights.date_preset(today).as(insights_today){${insFields}},` +
      `insights.date_preset(last_7d).as(insights_7d){${insFields}},` +
      `insights.date_preset(this_month).as(insights_month){${insFields}}`
    );
    const campStatuses = encodeURIComponent('["ACTIVE","IN_PROCESS","WITH_ISSUES","PENDING_REVIEW"]');
    const adStatuses = encodeURIComponent('["ACTIVE","DISAPPROVED","WITH_ISSUES"]');
    const badAdStatuses = encodeURIComponent('["DISAPPROVED","WITH_ISSUES"]');

    const adResps = await Promise.all([
      safeFetchJson(`https://graph.facebook.com/v21.0/${encAct}?fields=account_status,disable_reason,currency,balance,amount_spent,spend_cap,is_prepay_account,funding_source_details&access_token=${encMaster}`),
      safeFetchJson(`https://graph.facebook.com/v21.0/${encAct}/insights?date_preset=today&fields=spend,reach,impressions,frequency,ctr,cpm&access_token=${encMaster}`),
      safeFetchJson(`https://graph.facebook.com/v21.0/${encAct}/insights?date_preset=last_7d&fields=spend,reach,impressions,frequency,ctr,cpm&access_token=${encMaster}`),
      safeFetchJson(`https://graph.facebook.com/v21.0/${encAct}/insights?date_preset=this_month&fields=spend,reach,impressions,frequency,ctr,cpm&access_token=${encMaster}`),
      safeFetchJson(`https://graph.facebook.com/v21.0/${encAct}/campaigns?effective_status=${campStatuses}&fields=${campFields}&limit=40&access_token=${encMaster}`),
      safeFetchJson(`https://graph.facebook.com/v21.0/${encAct}/ads?effective_status=${badAdStatuses}&fields=name,effective_status,issues_info,ad_review_feedback&limit=20&access_token=${encMaster}`),
      safeFetchJson(`https://graph.facebook.com/v21.0/${encAct}/insights?date_preset=last_14d&time_increment=1&fields=date_start,spend,reach,impressions,frequency,ctr,cpm&limit=16&access_token=${encMaster}`),
      safeFetchJson(`https://graph.facebook.com/v21.0/${encAct}/ads?effective_status=${adStatuses}&fields=${adLevelFields}&limit=40&access_token=${encMaster}`),
      safeFetchJson(`https://graph.facebook.com/v21.0/${encAct}/insights?level=campaign&date_preset=today&fields=campaign_id,campaign_name,objective,${insFields}&limit=50&access_token=${encMaster}`),
      safeFetchJson(`https://graph.facebook.com/v21.0/${encAct}/insights?level=campaign&date_preset=last_7d&fields=campaign_id,campaign_name,objective,${insFields}&limit=50&access_token=${encMaster}`),
      safeFetchJson(`https://graph.facebook.com/v21.0/${encAct}/insights?level=campaign&date_preset=this_month&fields=campaign_id,campaign_name,objective,${insFields}&limit=50&access_token=${encMaster}`)
    ]);
    if (adResps.some(isTokenExpiredError)) { out.tokenExpired = true; return out; }

    let [adAccJ, insTodayJ, ins7dJ, insMonthJ, campJ, badAdsJ, ins14dDailyJ, allAdsJ, campTodayInsJ, camp7dInsJ, campMonthInsJ] = adResps;
    if (campJ && campJ.error && !isTokenExpiredError(campJ)) {
      const fbCamp = await safeFetchJson(`https://graph.facebook.com/v21.0/${encAct}/campaigns?effective_status=${campStatuses}&fields=id,name,objective,effective_status,daily_budget,lifetime_budget,start_time,stop_time&limit=40&access_token=${encMaster}`);
      if (isTokenExpiredError(fbCamp)) { out.tokenExpired = true; return out; }
      if (fbCamp && !fbCamp.error) campJ = fbCamp;
    }
    if (adAccJ && adAccJ.error && !isTokenExpiredError(adAccJ)) {
      const em = String((adAccJ.error && adAccJ.error.message) || '').toLowerCase();
      if (em.includes('funding_source_details') || em.includes('is_prepay_account') || Number(adAccJ.error.code) === 100) {
        const fallbackAcc = await safeFetchJson(`https://graph.facebook.com/v21.0/${encAct}?fields=account_status,disable_reason,currency,balance,amount_spent,spend_cap&access_token=${encMaster}`);
        if (isTokenExpiredError(fallbackAcc)) { out.tokenExpired = true; return out; }
        if (fallbackAcc && !fallbackAcc.error) adAccJ = fallbackAcc;
      }
    }
    if (allAdsJ && allAdsJ.error && Number(allAdsJ.error.code) === 100) {
      const adFieldsNoThumb = encodeURIComponent(
        'id,name,campaign_id,effective_status,' +
        `insights.date_preset(today).as(insights_today){${insFields}},` +
        `insights.date_preset(last_7d).as(insights_7d){${insFields}},` +
        `insights.date_preset(this_month).as(insights_month){${insFields}}`
      );
      const fbAds = await safeFetchJson(`https://graph.facebook.com/v21.0/${encAct}/ads?effective_status=${adStatuses}&fields=${adFieldsNoThumb}&limit=60&access_token=${encMaster}`);
      if (isTokenExpiredError(fbAds)) { out.tokenExpired = true; return out; }
      if (fbAds && !fbAds.error) allAdsJ = fbAds;
    }

    if (!adAccJ.error || !insTodayJ.error || !campJ.error || !badAdsJ.error) {
      const currency = (!adAccJ.error && adAccJ.currency) ? String(adAccJ.currency) : 'EGP';
      const div = ZERO_DEC_CURRENCIES[currency] ? 1 : 100;
      const statusCode = (!adAccJ.error && adAccJ.account_status) ? Number(adAccJ.account_status) : 1;
      const accountStatusAr = mapAdAccountStatus(statusCode);
      const disableReasonAr = (!adAccJ.error && adAccJ.disable_reason) ? mapDisableReason(Number(adAccJ.disable_reason)) : '';
      const metaBalance = (!adAccJ.error && adAccJ.balance) ? Math.round((Number(adAccJ.balance) / div) * 100) / 100 : 0;
      const amountSpent = (!adAccJ.error && adAccJ.amount_spent) ? Math.round((Number(adAccJ.amount_spent) / div) * 100) / 100 : 0;
      const spendCap = (!adAccJ.error && adAccJ.spend_cap) ? Math.round((Number(adAccJ.spend_cap) / div) * 100) / 100 : 0;
      const spendCapLeft = spendCap > 0 ? Math.max(0, Math.round((spendCap - amountSpent) * 100) / 100) : null;
      const isPrepayAccount = (!adAccJ.error && (adAccJ.is_prepay_account === true || adAccJ.is_prepay_account === false)) ? adAccJ.is_prepay_account : null;
      const fundsInfo = (!adAccJ.error && adAccJ.funding_source_details)
        ? parseFundingSourceFunds(adAccJ.funding_source_details, Boolean(isPrepayAccount), currency)
        : { fundsBalance: null, fundingDisplayString: '', fundingType: 0, hasBalanceKeyword: false };
      const fundsBalance = fundsInfo.fundsBalance;

      const pToday = parseAccountSummaryInsight((!insTodayJ.error && insTodayJ.data && insTodayJ.data[0]) ? insTodayJ.data[0] : null);
      const p7d = parseAccountSummaryInsight((!ins7dJ.error && ins7dJ.data && ins7dJ.data[0]) ? ins7dJ.data[0] : null);
      const pMonth = parseAccountSummaryInsight((!insMonthJ.error && insMonthJ.data && insMonthJ.data[0]) ? insMonthJ.data[0] : null);

      const rawDaily = (!ins14dDailyJ.error && Array.isArray(ins14dDailyJ.data)) ? ins14dDailyJ.data.map((r) => ({
        date: String(r.date_start || '').slice(0, 10),
        spend: Math.round((Number(r.spend) || 0) * 100) / 100,
        reach: Number(r.reach) || 0,
        impressions: Number(r.impressions) || 0,
        ctr: Math.round((Number(r.ctr) || 0) * 100) / 100,
        frequency: Math.round((Number(r.frequency) || 0) * 100) / 100
      })).filter((r) => Boolean(r.date)).sort((a, b) => a.date.localeCompare(b.date)) : [];

      const yestDate = addDaysStr(cairo.date, -1);
      const pastRows = rawDaily.filter((r) => r.date < cairo.date);
      const yestRow = pastRows.find((r) => r.date === yestDate) || (pastRows.length ? pastRows[pastRows.length - 1] : null);
      const prev7Rows = pastRows.length > 7 ? pastRows.slice(0, pastRows.length - 7) : [];
      let prev7d = null;
      if (prev7Rows.length) {
        const pSp = Math.round(prev7Rows.reduce((accSum, x) => accSum + x.spend, 0) * 100) / 100;
        const pRe = prev7Rows.reduce((accSum, x) => accSum + x.reach, 0);
        const pCtr = Math.round((prev7Rows.reduce((accSum, x) => accSum + x.ctr, 0) / prev7Rows.length) * 100) / 100;
        prev7d = { spend: pSp, reach: pRe, ctr: pCtr };
      }
      const comparison = (yestRow || prev7d) ? { yesterday: yestRow, prev7d } : null;
      const dailySeries = pastRows.slice(-6).map((r) => ({ date: r.date, spend: r.spend, reach: r.reach, ctr: r.ctr }));
      dailySeries.push({ date: cairo.date, spend: pToday.spend, reach: pToday.reach, ctr: pToday.ctr });

      const adsByCampaign = {};
      if (!allAdsJ.error && Array.isArray(allAdsJ.data)) {
        allAdsJ.data.forEach((ad) => {
          if (!ad || !ad.campaign_id) return;
          const cid = String(ad.campaign_id);
          if (!adsByCampaign[cid]) adsByCampaign[cid] = [];
          adsByCampaign[cid].push(ad);
        });
      }

      const nowMs = Date.now();
      const alerts = [];
      if (statusCode !== 1) {
        const msg = `🚨 الحساب الإعلاني: ${accountStatusAr}${disableReasonAr ? ' — ' + disableReasonAr : ''}`;
        alerts.push({ level: 'danger', code: 'account_issue', title: 'مشكلة في الحساب الإعلاني', detail: msg, text: msg });
        out.emergencies.push({ key: `${rawAcc.id}:account_issue:${statusCode}`, text: `${name}: ${accountStatusAr}` });
      }
      if (!badAdsJ.error && Array.isArray(badAdsJ.data)) {
        badAdsJ.data.forEach((ad) => {
          const st = ad.effective_status === 'DISAPPROVED' ? 'مرفوض' : 'فيه مشكلة';
          const reason = extractAdIssueReason(ad);
          const txt = `🚨 إعلان "${ad.name}" (${st})${reason ? ': ' + reason : ''}`;
          alerts.push({ level: 'danger', code: 'ad_issue', title: `إعلان ${st}: ${ad.name}`, detail: reason || 'راجع الإعلان في Ads Manager', text: txt });
          out.emergencies.push({ key: `${rawAcc.id}:ad_issue:${ad.name}`, text: `${name}: إعلان "${ad.name}" (${st})` });
        });
      }

      const campaigns = [];
      let totalDailyBudget = 0, totalLifetimeBudget = 0, activeCount = 0, pausedSpentCount = 0;

      if (!campJ.error && Array.isArray(campJ.data)) {
        campJ.data.forEach((c) => {
          const eff = String(c.effective_status || 'ACTIVE');
          const isPaused = eff === 'PAUSED';
          const adsets = (c.adsets && Array.isArray(c.adsets.data)) ? c.adsets.data : [];
          const goalSpec = detectCampaignGoal(c.objective, adsets);

          const cTodayRow = (campTodayInsJ && !campTodayInsJ.error && Array.isArray(campTodayInsJ.data)) ? campTodayInsJ.data.find((r) => String(r.campaign_id) === String(c.id)) : null;
          const c7dRow = (camp7dInsJ && !camp7dInsJ.error && Array.isArray(camp7dInsJ.data)) ? camp7dInsJ.data.find((r) => String(r.campaign_id) === String(c.id)) : null;
          const cMonthRow = (campMonthInsJ && !campMonthInsJ.error && Array.isArray(campMonthInsJ.data)) ? campMonthInsJ.data.find((r) => String(r.campaign_id) === String(c.id)) : null;
          const cToday = parseCampaignInsight(cTodayRow, goalSpec);
          const c7d = parseCampaignInsight(c7dRow, goalSpec);
          const cMonth = parseCampaignInsight(cMonthRow, goalSpec);

          if (isPaused && cMonth.spend <= 0 && c7d.spend <= 0 && cToday.spend <= 0) return;
          if (isPaused) pausedSpentCount++;
          if (eff === 'ACTIVE') activeCount++;

          let dailyB = 0, lifeB = 0, budgetMode = '';
          if (Number(c.daily_budget) > 0) { dailyB = Number(c.daily_budget) / div; budgetMode = 'يومي CBO'; }
          else if (Number(c.lifetime_budget) > 0) { lifeB = Number(c.lifetime_budget) / div; budgetMode = 'إجمالي CBO'; }
          else {
            adsets.forEach((as) => {
              const ae = String(as.effective_status || '');
              if (!isPaused && (ae === 'PAUSED' || ae === 'ARCHIVED' || ae === 'DELETED')) return;
              if (Number(as.daily_budget) > 0) dailyB += Number(as.daily_budget) / div;
              if (Number(as.lifetime_budget) > 0) lifeB += Number(as.lifetime_budget) / div;
            });
            if (dailyB > 0 && lifeB > 0) budgetMode = 'مختلط ABO';
            else if (dailyB > 0) budgetMode = 'يومي ABO';
            else if (lifeB > 0) budgetMode = 'إجمالي ABO';
          }
          dailyB = Math.round(dailyB * 100) / 100;
          lifeB = Math.round(lifeB * 100) / 100;
          if (eff === 'ACTIVE') { totalDailyBudget += dailyB; totalLifetimeBudget += lifeB; }

          let stCode = eff;
          let stAr = isPaused ? 'متوقفة' : (eff === 'ACTIVE' ? 'شغالة' : (eff === 'WITH_ISSUES' ? 'فيها مشكلة' : (eff === 'IN_PROCESS' || eff === 'PENDING_REVIEW' ? 'قيد المراجعة' : eff)));
          if (eff === 'ACTIVE') {
            const hasFail = adsets.some((as) => as.effective_status === 'ACTIVE' && as.learning_stage_info && as.learning_stage_info.status === 'FAIL');
            const hasLearn = adsets.some((as) => as.effective_status === 'ACTIVE' && as.learning_stage_info && as.learning_stage_info.status === 'LEARNING');
            if (hasFail) { stCode = 'LEARNING_LIMITED'; stAr = 'تعلم محدود'; }
            else if (hasLearn) { stCode = 'LEARNING'; stAr = 'مرحلة التعلم'; }
          }

          let minEndMs = null;
          if (!isPaused && c.stop_time) { const t = Date.parse(c.stop_time); if (!Number.isNaN(t) && t > nowMs) minEndMs = t; }
          if (!isPaused) adsets.forEach((as) => { if (as.effective_status === 'ACTIVE' && as.end_time) { const t = Date.parse(as.end_time); if (!Number.isNaN(t) && t > nowMs && (minEndMs === null || t < minEndMs)) minEndMs = t; } });
          const hoursLeft = minEndMs !== null ? Math.max(1, Math.round((minEndMs - nowMs) / 3600000)) : null;
          const endingSoon = Boolean(eff === 'ACTIVE' && hoursLeft !== null && hoursLeft <= 24);
          const endDate = minEndMs !== null ? new Date(minEndMs).toISOString().slice(0, 10) : '';

          const startMs = c.start_time ? Date.parse(c.start_time) : 0;
          const alreadyStarted = !startMs || Number.isNaN(startMs) || startMs <= nowMs - 3600000;
          const prevRepPre = (rawAcc.fb_ads_report && typeof rawAcc.fb_ads_report === 'object') ? rawAcc.fb_ads_report : {};
          const prevMetaPre = (prevRepPre._meta && typeof prevRepPre._meta === 'object') ? prevRepPre._meta : {};
          const prevFundsPre = (prevRepPre.fundsBalance !== null && prevRepPre.fundsBalance !== undefined) ? Number(prevRepPre.fundsBalance) : null;
          const justRecharged = Boolean(fundsBalance !== null && prevFundsPre !== null && Number.isFinite(prevFundsPre) && (Number(fundsBalance) - prevFundsPre) >= 50);
          const inRechargeGrace = justRecharged || Boolean(prevMetaPre.lastRechargedAtMs && (nowMs - Number(prevMetaPre.lastRechargedAtMs)) < 3 * 3600000);
          const hasActiveAdSet = !adsets.length || adsets.some((as) => {
            if (String(as.effective_status || '') !== 'ACTIVE') return false;
            const aStart = as.start_time ? Date.parse(as.start_time) : 0;
            return !aStart || Number.isNaN(aStart) || aStart <= nowMs - 1800000;
          });
          const accountBlockedFromDelivery = Boolean(
            statusCode !== 1 ||
            (spendCapLeft !== null && spendCapLeft <= 0) ||
            (typeof fundsBalance === 'number' && !Number.isNaN(fundsBalance) && fundsBalance <= 20)
          );
          const silentStop = Boolean(!accountBlockedFromDelivery && !inRechargeGrace && cairo.hour >= 11 && eff === 'ACTIVE' && alreadyStarted && hasActiveAdSet && cToday.spend === 0);
          const zeroResultsBurn = Boolean(eff === 'ACTIVE' && !cToday.isAwareness && cToday.spend >= burnThreshold && cToday.results === 0);
          const fatigueFreq = Math.max(Number(c7d.frequency) || 0, Number(cToday.frequency) || 0);
          const adFatigue = Boolean(eff === 'ACTIVE' && fatigueFreq >= 3.5);
          const cprSpikePct = (eff === 'ACTIVE' && !cToday.isAwareness && cToday.spend >= 20 && cToday.results >= 1 && c7d.results >= 3 && c7d.cpr > 0)
            ? Math.round(((cToday.cpr - c7d.cpr) / c7d.cpr) * 100) : 0;
          const cprSpike = Boolean(cprSpikePct >= 30);

          if (silentStop) {
            alerts.push({ level:'danger', code:'silent_stop', title:`🔇 توقف صامت: ${c.name}`, detail:'الحملة نشطة لكن صرفها اليوم = 0', text:`🔇 حملة "${c.name}" نشطة لكن صرفها اليوم 0 (توقف صامت)` });
            if (cairo.hour >= 11) {
              out.emergencies.push({ key: `${rawAcc.id}:silent_stop:${c.id}`, text: `${name}: توقف صامت لحملة "${c.name}"` });
            }
          }
          if (zeroResultsBurn) {
            alerts.push({ level:'warn', code:'zero_results', title:`🔥 صرف بدون نتائج: ${c.name}`, detail:`صرفت ${cToday.spend} ${currency} اليوم بدون أي ${cToday.resultLabel} (الحد: ${burnThreshold})`, text:`🔥 حملة "${c.name}" صرفت ${cToday.spend} ${currency} اليوم بدون ${cToday.resultLabel}` });
            out.emergencies.push({ key: `${rawAcc.id}:zero_results:${c.id}`, text: `${name}: صرف بدون نتائج (${cToday.spend} ${currency}) لحملة "${c.name}"` });
          }
          if (adFatigue) alerts.push({ level:'warn', code:'ad_fatigue', title:`😵 إرهاق إعلاني (${fatigueFreq.toFixed(1)}): ${c.name}`, detail:`التكرار وصل ${fatigueFreq.toFixed(2)} — يفضّل تجديد الكرياتيف`, text:`😵 إرهاق إعلاني لحملة "${c.name}" (التكرار ${fatigueFreq.toFixed(1)} — غيّر الكرياتيف)` });
          if (cprSpike) {
            alerts.push({ level:'warn', code:'cpr_spike', title:`📈 ارتفاع CPR (+${cprSpikePct}%): ${c.name}`, detail:`سعر النتيجة اليوم ${cToday.cpr} ${currency} مقابل متوسط 7 أيام ${c7d.cpr} ${currency}`, text:`📈 ارتفاع مفاجئ في سعر النتيجة (+${cprSpikePct}%) لحملة "${c.name}"` });
            out.emergencies.push({ key: `${rawAcc.id}:cpr_spike:${c.id}`, text: `${name}: ارتفاع CPR (+${cprSpikePct}%) لحملة "${c.name}"` });
          }
          if (endingSoon) alerts.push({ level:'warn', code:'ending_soon', title:`⏰ تنتهي خلال ${hoursLeft} ساعة: ${c.name}`, detail:`تنتهي يوم ${endDate}`, text:`⏰ حملة "${c.name}" هتنتهي خلال ${hoursLeft} ساعة (${endDate})` });
          if (stCode === 'LEARNING_LIMITED') alerts.push({ level:'warn', code:'learning_limited', title:`📉 تعلم محدود: ${c.name}`, detail:'Learning Limited', text:`📉 حملة "${c.name}" في حالة تعلم محدود` });

          const rawAds = adsByCampaign[String(c.id)] || [];
          const campAds = rawAds.map((ad) => {
            const aToday = parseCampaignInsight((ad.insights_today && ad.insights_today.data && ad.insights_today.data[0]) ? ad.insights_today.data[0] : null, goalSpec);
            const a7d = parseCampaignInsight((ad.insights_7d && ad.insights_7d.data && ad.insights_7d.data[0]) ? ad.insights_7d.data[0] : null, goalSpec);
            const aMonth = parseCampaignInsight((ad.insights_month && ad.insights_month.data && ad.insights_month.data[0]) ? ad.insights_month.data[0] : null, goalSpec);
            return {
              id: ad.id,
              name: ad.name || 'إعلان',
              status: String(ad.effective_status || 'ACTIVE'),
              thumbnail: (ad.creative && ad.creative.thumbnail_url) ? String(ad.creative.thumbnail_url) : '',
              today: aToday, last7d: a7d, thisMonth: aMonth
            };
          }).filter((x) => x.status === 'ACTIVE' || x.thisMonth.spend > 0 || x.last7d.spend > 0 || x.today.spend > 0)
            .sort((a, b) => (b.thisMonth.spend - a.thisMonth.spend) || (b.today.spend - a.today.spend))
            .slice(0, 15);

          campaigns.push({ id:c.id, name:c.name, isPaused, goalAr:goalSpec.goalAr, statusCode:stCode, statusAr:stAr, dailyBudget:dailyB, lifetimeBudget:lifeB, budgetMode, endDate, hoursLeft, endingSoon, silentStop, zeroResultsBurn, adFatigue, fatigueFreq, cprSpike, cprSpikePct, today:cToday, last7d:c7d, thisMonth:cMonth, ads:campAds });
        });
      }

      const seenCampIds = new Set(campaigns.map((x) => String(x.id)));
      if (campMonthInsJ && !campMonthInsJ.error && Array.isArray(campMonthInsJ.data)) {
        campMonthInsJ.data.forEach((row) => {
          const cid = String(row.campaign_id || '');
          if (!cid || seenCampIds.has(cid)) return;
          const sp = Number(row.spend) || 0;
          if (sp <= 0) return;
          const goalSpec = detectCampaignGoal(row.objective || '', []);
          const cTodayRow = (campTodayInsJ && !campTodayInsJ.error && Array.isArray(campTodayInsJ.data)) ? campTodayInsJ.data.find((r) => String(r.campaign_id) === cid) : null;
          const c7dRow = (camp7dInsJ && !camp7dInsJ.error && Array.isArray(camp7dInsJ.data)) ? camp7dInsJ.data.find((r) => String(r.campaign_id) === cid) : null;
          const cToday = parseCampaignInsight(cTodayRow, goalSpec);
          const c7d = parseCampaignInsight(c7dRow, goalSpec);
          const cMonth = parseCampaignInsight(row, goalSpec);
          pausedSpentCount++;
          seenCampIds.add(cid);
          campaigns.push({
            id: cid, name: row.campaign_name || ('حملة ' + cid), isPaused: true,
            goalAr: goalSpec.goalAr, statusCode: 'PAUSED', statusAr: 'متوقفة',
            dailyBudget: 0, lifetimeBudget: 0, budgetMode: '', endDate: '', hoursLeft: null,
            endingSoon: false, silentStop: false, zeroResultsBurn: false,
            adFatigue: false, fatigueFreq: 0, cprSpike: false, cprSpikePct: 0,
            today: cToday, last7d: c7d, thisMonth: cMonth, ads: []
          });
        });
      }

            campaigns.sort((a, b) => (Number(Boolean(a.isPaused)) - Number(Boolean(b.isPaused))) || (Number((b.thisMonth || {}).spend || 0) - Number((a.thisMonth || {}).spend || 0)));

      totalDailyBudget = Math.round(totalDailyBudget * 100) / 100;
      totalLifetimeBudget = Math.round(totalLifetimeBudget * 100) / 100;

      const hasRealFunds = Boolean(fundsBalance !== null && (isPrepayAccount === true || fundsInfo.hasBalanceKeyword));
      if (spendCap > 0 && spendCapLeft !== null) {
        if (spendCapLeft <= 0) {
          alerts.push({ level:'danger', code:'spend_cap', title:'🚨 الحساب الإعلاني فصل (وصل لحد الصرف)', detail:`الحد الأقصى: ${spendCap.toLocaleString()} ${currency} — ارفع أو صفّر حد الصرف في ميتا`, text:`🚨 الحساب الإعلاني فصل بسبب الوصول لحد الصرف (${spendCap.toLocaleString()} ${currency})` });
          out.emergencies.push({ key: `${rawAcc.id}:spend_cap:0`, text: `${name}: الحساب الإعلاني فصل (وصل لحد الصرف)` });
        } else if (!hasRealFunds && totalDailyBudget > 0 && spendCapLeft <= totalDailyBudget * 2) {
          alerts.push({ level:'warn', code:'spend_cap', title:'⚠️ حد الصرف في ميتا قرب يخلص', detail:`متبقي ${spendCapLeft} ${currency}`, text:`⚠️ حد الصرف في ميتا قرب يخلص (متبقي ${spendCapLeft} ${currency})` });
        }
      }
      if (hasRealFunds) {
        if (fundsBalance <= 20) {
          alerts.push({ level:'danger', code:'funds_low', title:'🚨 رصيد Funds خلص!', detail:`${Number(fundsBalance).toLocaleString()} ${currency}`, text:`🚨 رصيد Funds في ميتا خلص (${Number(fundsBalance).toLocaleString()} ${currency})` });
          out.emergencies.push({ key: `${rawAcc.id}:funds_zero`, text: `${name}: رصيد Funds خلص (${Number(fundsBalance).toLocaleString()} ${currency})` });
        } else if (totalDailyBudget > 0 && fundsBalance <= totalDailyBudget * 2) {
          const estDays = Math.round((fundsBalance / totalDailyBudget) * 10) / 10;
          alerts.push({ level:'warn', code:'funds_low', title:'⚠️ رصيد Funds قرب يخلص', detail:`متبقي ${fundsBalance.toLocaleString()} ${currency} (~${estDays} يوم)`, text:`⚠️ رصيد Funds في ميتا قرب يخلص (متبقي ${fundsBalance.toLocaleString()} ${currency})` });
          if (estDays <= 1) {
            out.emergencies.push({ key: `${rawAcc.id}:funds_low_1d`, text: `${name}: رصيد Funds يكفي ${estDays} يوم فقط (${fundsBalance.toLocaleString()} ${currency})` });
          }
        }
      }

      patch.fb_ad_spend_today = pToday.spend;
      patch.fb_active_campaigns = activeCount;
      patch.fb_daily_budget = totalDailyBudget;
      patch.fb_ad_issues_count = alerts.length;
      patch.fb_ad_issues_text = alerts.slice(0, 3).map((x) => x.text).join(' • ');
      const prevRep = (rawAcc.fb_ads_report && typeof rawAcc.fb_ads_report === 'object') ? rawAcc.fb_ads_report : {};
      const nextMeta = (prevRep._meta && typeof prevRep._meta === 'object') ? { ...prevRep._meta } : {};
      const nextLogs = Array.isArray(nextMeta.activityLog) ? nextMeta.activityLog.slice(0, 44) : [];
      const pushAutoLog = (type, text) => {
        nextLogs.unshift({ date: cairo.date, time: cairo.time, type, text });
      };
      if (fundsBalance !== null && prevRep.fundsBalance !== null && prevRep.fundsBalance !== undefined && Number.isFinite(Number(prevRep.fundsBalance))) {
        const prevF = Number(prevRep.fundsBalance);
        const curF = Number(fundsBalance);
        const sameCur = !prevRep.currency || prevRep.currency === currency;
        if (sameCur && (curF - prevF) >= 50) {
          const diffAmt = Math.round((curF - prevF) * 100) / 100;
          pushAutoLog('topup', `شحن تلقائي مرصود في Meta Funds (+${diffAmt.toLocaleString()} ${currency}: ${prevF.toLocaleString()} ← ${curF.toLocaleString()})`);
          nextMeta.lastRechargedAtMs = Date.now();
        }
      }
      if (Array.isArray(prevRep.campaigns) && prevRep.campaigns.length > 0 && Array.isArray(campaigns)) {
        const prevCampMap = {};
        prevRep.campaigns.forEach((pc) => { if (pc && pc.id) prevCampMap[String(pc.id)] = pc; });
        const curCampMap = {};
        campaigns.forEach((cc) => { if (cc && cc.id) curCampMap[String(cc.id)] = cc; });
        campaigns.forEach((cc) => {
          const prevC = prevCampMap[String(cc.id)];
          if (!prevC && cc.statusCode === 'ACTIVE') {
            pushAutoLog('campaign', `حملة جديدة نشطة: "${cc.name}"`);
          } else if (prevC && prevC.statusCode !== cc.statusCode) {
            if (cc.statusCode === 'WITH_ISSUES' || cc.statusCode === 'DISAPPROVED') {
              pushAutoLog('campaign', `تنبيه حملة (${cc.statusAr}): "${cc.name}"`);
            } else if (prevC.statusCode === 'ACTIVE' && cc.isPaused) {
              pushAutoLog('campaign', `توقّفت حملة كانت نشطة: "${cc.name}"`);
            } else if (prevC.isPaused && cc.statusCode === 'ACTIVE') {
              pushAutoLog('campaign', `تم إعادة تشغيل حملة: "${cc.name}"`);
            }
          }
        });
        prevRep.campaigns.forEach((pc) => {
          if (pc && pc.statusCode === 'ACTIVE' && !curCampMap[String(pc.id)]) {
            pushAutoLog('campaign', `توقّفت حملة كانت نشطة: "${pc.name}"`);
          }
        });
      }
      nextMeta.activityLog = nextLogs.slice(0, 50);
      patch.fb_ads_report = {
        currency, accountStatusCode: statusCode, accountStatusAr, disableReasonAr,
        metaBalance, amountSpent, spendCap, spendCapLeft, isPrepayAccount,
        fundsBalance, fundingDisplayString: fundsInfo.fundingDisplayString, fundingType: fundsInfo.fundingType,
        totalDailyBudget, totalLifetimeBudget, pausedSpentCount,
        periods: { today: pToday, last7d: p7d, thisMonth: pMonth },
        comparison, dailySeries,
        campaigns, alerts, syncedAt: `${cairo.date} ${cairo.time}`,
        _meta: (() => {
          const ymNow = String(cairo.date || '').slice(0, 7);
          if (ymNow && pMonth) {
            const snaps = Array.isArray(nextMeta.monthlySnapshots) ? nextMeta.monthlySnapshots.filter((x) => x && x.ym !== ymNow) : [];
            const monthRes = campaigns.reduce((sumR, cc) => sumR + Number((cc.thisMonth && cc.thisMonth.results) || 0), 0);
            const salesArr = Array.isArray(nextMeta.salesLog) ? nextMeta.salesLog.filter((sl) => String(sl.date || '').startsWith(ymNow)) : [];
            const mSales = Math.round(salesArr.reduce((sumS, sl) => sumS + (Number(sl.amount) || 0), 0) * 100) / 100;
            const mSpend = Number(pMonth.spend || 0);
            snaps.push({
              ym: ymNow, currency, spend: mSpend, reach: Number(pMonth.reach || 0),
              results: monthRes, ctr: Number(pMonth.ctr || 0),
              cpr: monthRes > 0 ? Math.round((mSpend / monthRes) * 100) / 100 : 0,
              sales: mSales, roas: (mSpend > 0 && mSales > 0) ? Math.round((mSales / mSpend) * 100) / 100 : 0,
              fbFollowers: Number(patch.fb_followers || rawAcc.fb_followers || 0),
              igFollowers: Number(patch.ig_followers || rawAcc.ig_followers || 0),
              updatedAt: cairo.date
            });
            snaps.sort((x, y) => String(y.ym).localeCompare(String(x.ym)));
            nextMeta.monthlySnapshots = snaps.slice(0, 12);
          }
          return nextMeta;
        })()
      };
      out.adsSynced = 1;
    }
  }

  const pubTodayNow = Boolean(patch.last_publish && patch.last_publish === cairo.date);
  const storyLiveNow = Boolean((patch.fb_live_stories_count && patch.fb_live_stories_count > 0) || (patch.ig_live_stories_count && patch.ig_live_stories_count > 0));
  if ((pubTodayNow || storyLiveNow) && rawAcc.user_id && name) {
    try {
      const openTasks = await sbReq(`/rest/v1/tasks?user_id=eq.${encodeURIComponent(rawAcc.user_id)}&account_name=eq.${encodeURIComponent(name)}&is_archived=eq.false&status=neq.${encodeURIComponent('تم')}&select=id,type,other_type,details,task_date`);
      const pubRe = /(نشر|بوست|محتوى|ريل|فيديو|post|reel)/i;
      const stRe = /(ستوري|قصص|story|stories)/i;
      const matchedIds = (Array.isArray(openTasks) ? openTasks : []).filter((t) => {
        const tdStr = t.task_date ? String(t.task_date).slice(0, 10) : '';
        if (tdStr && tdStr > cairo.date) return false;
        const hay = `${t.type || ''} ${t.other_type || ''} ${t.details || ''}`;
        return (pubTodayNow && pubRe.test(hay)) || (storyLiveNow && stRe.test(hay));
      }).map((t) => t.id);
      if (matchedIds.length) {
        const inClause = matchedIds.map((x) => encodeURIComponent(String(x))).join(',');
        await sbReq(`/rest/v1/tasks?id=in.(${inClause})`, {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: { status: 'تم' }
        });
        const repObj = patch.fb_ads_report || ((rawAcc.fb_ads_report && typeof rawAcc.fb_ads_report === 'object') ? { ...rawAcc.fb_ads_report } : {});
        const mObj = (repObj._meta && typeof repObj._meta === 'object') ? { ...repObj._meta } : {};
        const lArr = Array.isArray(mObj.activityLog) ? mObj.activityLog.slice(0, 48) : [];
        lArr.unshift({ date: cairo.date, time: cairo.time, type: 'auto_task', text: `إغلاق تلقائي لـ ${matchedIds.length} مهمة بعد رصد التنفيذ في المزامنة` });
        mObj.activityLog = lArr;
        repObj._meta = mObj;
        patch.fb_ads_report = repObj;
      }
    } catch (e) {}
  }

  if (Object.keys(patch).length > 0) {
    await updateAccountRow(rawAcc.id, patch);
  }
  return out;
}

// ====== Web Push Sender (Multi-Device + Auto-Cleanup 404/410) ======
async function sendPushToUser(userId, payload) {
  if (!PUSH_READY) return { sent: 0, skipped: 'vapid_missing' };
  let subs = [];
  try {
    subs = await sbReq(`/rest/v1/push_subscriptions?user_id=eq.${encodeURIComponent(userId)}&select=*`);
  } catch (err) {
    console.warn(`⚠️ push_subscriptions query failed for ${userId}:`, err.message);
    return { sent: 0, skipped: 'table_error' };
  }
  if (!Array.isArray(subs) || !subs.length) return { sent: 0, skipped: 'no_subs' };

  let sent = 0;
  for (const s of subs) {
    const subscription = {
      endpoint: s.endpoint,
      keys: { p256dh: s.p256dh, auth: s.auth }
    };
    try {
      await webpush.sendNotification(subscription, JSON.stringify(payload), { TTL: 3600 });
      sent++;
    } catch (err) {
      const status = Number(err && err.statusCode);
      if (status === 404 || status === 410) {
        try {
          await sbReq(`/rest/v1/push_subscriptions?id=eq.${encodeURIComponent(s.id)}`, {
            method: 'DELETE',
            headers: { Prefer: 'return=minimal' }
          });
          console.log(`🧹 Cleaned expired push subscription ${s.id} (${status})`);
        } catch (_) {}
      } else {
        console.warn(`⚠️ Push send error (${status || 'net'}) for user ${userId}:`, err.message);
      }
    }
  }
  return { sent };
}

// ====== Digest Calculation (Matches App Logic 100%) ======
function buildDigestForUser(accountsRaw, tasksRaw, sideTasksRaw, settings, cairoDate) {
  const accounts = (accountsRaw || []).map((raw) => {
    const rate = parseFloat(raw.rate_days) || 0;
    const lastPub = raw.last_publish ? String(raw.last_publish).slice(0, 10) : '';
    const nextPub = (lastPub && rate > 0) ? addDaysStr(lastPub, rate) : '';
    let status = '';
    if (nextPub) {
      if (nextPub < cairoDate) status = 'متأخر - انشر فوراً';
      else if (nextPub === cairoDate) status = 'مطلوب النهاردة';
      else status = 'تمام';
    }
    const baseBal = Number(raw.ad_balance) || 0;
    const dailySpend = Number(raw.daily_ad_spend) || 0;
    const balDate = raw.ad_balance_date ? String(raw.ad_balance_date).slice(0, 10) : cairoDate;
    let currentBal = baseBal;
    if (dailySpend > 0 && balDate) {
      const elapsed = Math.max(0, diffDays(balDate, cairoDate));
      currentBal = Math.max(0, Math.round((baseBal - elapsed * dailySpend) * 100) / 100);
    }
    const adDaysLeft = dailySpend > 0 ? (currentBal <= 0 ? 0 : Math.round((currentBal / dailySpend) * 10) / 10) : null;

    const stories = raw.stories_status || '';
    const until = raw.story_scheduled_until ? String(raw.story_scheduled_until).slice(0, 10) : '';
    const storyDaysLeft = (stories === 'متوقف' || !until) ? null : diffDays(cairoDate, until);
    const rep = (raw.fb_ads_report && typeof raw.fb_ads_report === 'object') ? raw.fb_ads_report : {};
    const alerts = Array.isArray(rep.alerts) ? rep.alerts : [];
    const reviewedToday = Boolean(raw.last_review_at && String(raw.last_review_at).slice(0, 10) === cairoDate);

    return {
      id: raw.id,
      name: raw.name || '',
      trackPosts: raw.track_posts !== false,
      trackStories: raw.track_stories !== false,
      trackAds: raw.track_ads !== false,
      status, lastPub, nextPub,
      materialLeft: Number(raw.material_left) || 0,
      shooting: raw.shooting_status || '',
      stories, storyUntil: until, storyDaysLeft,
      fbLiveStories: (raw.fb_live_stories_count === null || raw.fb_live_stories_count === undefined) ? null : Number(raw.fb_live_stories_count),
      igLiveStories: (raw.ig_live_stories_count === null || raw.ig_live_stories_count === undefined) ? null : Number(raw.ig_live_stories_count),
      currentBal, dailySpend, adDaysLeft,
      rep, alerts,
      alertCount: alerts.length || Number(raw.fb_ad_issues_count) || 0,
      adIssuesText: raw.fb_ad_issues_text || '',
      reviewedToday
    };
  });

  const adIssues = [];
  const storiesNeed = [];
  const publishNeed = [];
  const lowMaterial = [];

  accounts.forEach((a) => {
    if (a.trackAds) {
      const reasons = [];
      if (a.alerts.length) a.alerts.slice(0, 2).forEach((al) => reasons.push(al.title || al.text));
      else if (a.adIssuesText) reasons.push(a.adIssuesText);
      const cur = a.rep.currency || 'EGP';
      if (a.rep.fundsBalance !== null && a.rep.fundsBalance !== undefined && Number.isFinite(Number(a.rep.fundsBalance))) {
        const fv = Number(a.rep.fundsBalance);
        const dailyRef = Number(a.rep.totalDailyBudget || 0) > 0 ? Number(a.rep.totalDailyBudget) : a.dailySpend;
        if (fv <= 0 || (dailyRef > 0 && fv <= dailyRef * 2)) {
          const alreadyMentioned = reasons.some((r) => String(r).includes('Funds'));
          if (!alreadyMentioned) reasons.push(`💰 رصيد Funds: ${fv.toLocaleString()} ${cur}`);
        }
      }
      if (a.dailySpend > 0 && a.adDaysLeft !== null && a.adDaysLeft <= 2) {
        reasons.push(a.adDaysLeft <= 0 ? `💳 رصيد العميل خلص (0 ج.م)` : `💳 رصيد العميل يكفي ${a.adDaysLeft} يوم (${a.currentBal.toLocaleString()} ج.م)`);
      }
      if (reasons.length) {
        adIssues.push({ name: a.name, detail: reasons.join(' • '), urgent: a.alerts.some((x) => x.level === 'danger') || (a.dailySpend > 0 && a.adDaysLeft <= 0) });
      }
    }

    if (a.trackStories && a.stories !== 'متوقف') {
      const stReasons = [];
      if (a.fbLiveStories === 0) stReasons.push('🔴 مفيش ستوري لايف الآن');
      if (!a.storyUntil) stReasons.push('غير مجدول يدوياً');
      else if (a.storyDaysLeft < 0) stReasons.push(`الجدولة انتهت (${a.storyUntil})`);
      else if (a.storyDaysLeft === 0) stReasons.push('آخر يوم في الجدولة النهاردة');
      else if (a.storyDaysLeft === 1) stReasons.push('فاضل يوم واحد في الجدولة');
      if (stReasons.length) storiesNeed.push({ name: a.name, detail: stReasons.join(' • '), urgent: a.fbLiveStories === 0 || (a.storyDaysLeft !== null && a.storyDaysLeft < 0) });
    }

    if (a.trackPosts) {
      if (a.status === 'متأخر - انشر فوراً' || a.status === 'مطلوب النهاردة') {
        publishNeed.push({ name: a.name, status: a.status, lastPub: a.lastPub || '—', nextPub: a.nextPub || '—', material: a.materialLeft });
      }
      if (a.materialLeft <= 3 || a.shooting === 'مطلوب تصوير') {
        lowMaterial.push({ name: a.name, material: a.materialLeft, shooting: a.shooting || '—' });
      }
    }
  });

  const openTasks = (tasksRaw || []).filter((t) => t.status !== 'تم' && !t.is_archived);
  const urgentTasks = openTasks.filter((t) => t.priority === 'عاجل');
  const openSideTasks = (sideTasksRaw || []).filter((s) => !s.is_done);
  const starredSide = openSideTasks.filter((s) => s.is_starred);

  return {
    today: cairoDate,
    totalAccounts: accounts.length,
    reviewedCount: accounts.filter((a) => a.reviewedToday).length,
    tokenExpired: settings.fb_token_status === 'expired',
    lastSync: settings.last_fb_sync || '',
    adIssues,
    storiesNeed,
    publishNeed,
    lowMaterial,
    openTasks,
    urgentTasks,
    starredSide,
    openSideCount: openSideTasks.length
  };
}

// ====== Brevo Dark/Light-Safe HTML + Plain-Text Email Builder ======
function buildMorningEmailContent(d) {
  const appLink = APP_URL ? `${APP_URL}/?open=morning` : '';
  const totalIssues = d.adIssues.length + d.storiesNeed.length + d.publishNeed.length;
  const subject = totalIssues > 0
    ? `☀️ ملخص صباحك (${d.today}) — ${d.adIssues.length} إعلانات • ${d.storiesNeed.length} ستوري • ${d.publishNeed.length} نشر`
    : `☀️ صباح الخير (${d.today}) — كل حساباتك مستقرة اليوم!`;

  const renderSection = (title, accentColor, bgTint, itemsHtml) => `
    <tr><td style="padding:0 20px 14px;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#ffffff; border:1px solid #e2e8f0; border-right:4px solid ${accentColor}; border-radius:10px; overflow:hidden;">
        <tr><td style="background-color:${bgTint}; padding:10px 14px; font-size:15px; font-weight:700; color:#0f172a; border-bottom:1px solid #e2e8f0;">${title}</td></tr>
        <tr><td style="padding:10px 14px; font-size:13.5px; color:#1e293b; line-height:1.7;">${itemsHtml}</td></tr>
      </table>
    </td></tr>`;

  let sectionsHtml = '';

  if (d.aiBriefText) {
    const aiHtml = escHtml(d.aiBriefText).replace(/\n/g, '<br/>');
    sectionsHtml += renderSection('✨ الملخص التنفيذي الذكي (Gemini AI)', '#9333ea', '#faf5ff', `<div style="font-weight:600; color:#3b0764;">${aiHtml}</div>`);
  }

  if (d.tokenExpired) {
    sectionsHtml += `
    <tr><td style="padding:0 20px 14px;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#fef2f2; border:1px solid #fecaca; border-right:4px solid #ef4444; border-radius:10px;">
        <tr><td style="padding:12px 14px; font-size:13.5px; color:#991b1b; font-weight:700;">
          ⚠️ انتهت صلاحية Meta Access Token! المزامنة الساعية متوقفة حالياً — افتح الإعدادات في التطبيق وجدّد التوكن عشان الأرقام تتحدّث أوتوماتيك.
        </td></tr>
      </table>
    </td></tr>`;
  }

  if (d.adIssues.length) {
    const html = d.adIssues.map((x) => `<div style="padding:5px 0; border-bottom:1px solid #f1f5f9;"><strong style="color:${x.urgent ? '#b91c1c' : '#b45309'};">• ${escHtml(x.name)}:</strong> ${escHtml(x.detail)}</div>`).join('');
    sectionsHtml += renderSection(`🚨 تنبيهات الإعلانات والأرصدة (${d.adIssues.length})`, '#ef4444', '#fef2f2', html);
  }

  if (d.storiesNeed.length) {
    const html = d.storiesNeed.map((x) => `<div style="padding:5px 0; border-bottom:1px solid #f1f5f9;"><strong style="color:#0369a1;">• ${escHtml(x.name)}:</strong> ${escHtml(x.detail)}</div>`).join('');
    sectionsHtml += renderSection(`📱 الاستوريهات المطلوبة (${d.storiesNeed.length})`, '#0ea5e9', '#f0f9ff', html);
  }

  if (d.publishNeed.length) {
    const html = d.publishNeed.map((x) => `<div style="padding:5px 0; border-bottom:1px solid #f1f5f9;"><strong style="color:#b45309;">• ${escHtml(x.name)}</strong> — ${escHtml(x.status)} <span style="color:#64748b;">(آخر نشر: ${escHtml(x.lastPub)} | ماتريال: ${x.material})</span></div>`).join('');
    sectionsHtml += renderSection(`📝 النشر المتأخر والمطلوب اليوم (${d.publishNeed.length})`, '#f59e0b', '#fffbeb', html);
  }

  if (d.lowMaterial.length) {
    const html = d.lowMaterial.map((x) => `<div style="padding:4px 0;">• <strong>${escHtml(x.name)}:</strong> ماتريال متبقية ${x.material} — التصوير: ${escHtml(x.shooting)}</div>`).join('');
    sectionsHtml += renderSection(`🎬 تنبيه الماتريال والتصوير (${d.lowMaterial.length})`, '#8b5cf6', '#f5f3ff', html);
  }

  if (d.openTasks.length || d.starredSide.length) {
    const parts = [];
    if (d.starredSide.length) {
      parts.push(`<div style="margin-bottom:8px;"><strong style="color:#b45309;">★ أهم المهام الجانبية اليوم:</strong></div>` +
        d.starredSide.map((s) => `<div style="padding:3px 0;">★ ${escHtml(s.title)}</div>`).join(''));
    }
    if (d.openTasks.length) {
      const topTasks = d.urgentTasks.length ? d.urgentTasks.slice(0, 6) : d.openTasks.slice(0, 6);
      parts.push(`<div style="margin-top:6px;"><strong>مهام الأكونتات المفتوحة (${d.openTasks.length}):</strong></div>` +
        topTasks.map((t) => `<div style="padding:3px 0;">• [${escHtml(t.priority || 'متوسط')}] <strong>${escHtml(t.account_name || '')}</strong>: ${escHtml(t.details || '')}</div>`).join(''));
    }
    sectionsHtml += renderSection('📌 المهام المطلوبة اليوم', '#14b8a6', '#f0fdfa', parts.join(''));
  }

  if (!sectionsHtml) {
    sectionsHtml = renderSection('🎉 كل حاجة تمام النهاردة!', '#22c55e', '#f0fdf4', 'مفيش أي تنبيهات إعلانية أو نشر متأخر أو ستوري فاضية حالياً. يوم شغل سعيد!');
  }

  const htmlContent = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="light" />
  <meta name="supported-color-schemes" content="light" />
</head>
<body style="margin:0; padding:0; background-color:#f1f5f9; font-family:Tahoma, Arial, sans-serif; direction:rtl; text-align:right;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f1f5f9; padding:20px 8px;">
    <tr><td align="center">
      <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px; width:100%; background-color:#f8fafc; border-radius:16px; overflow:hidden; border:1px solid #cbd5e1;">
        <!-- Header -->
        <tr><td style="background-color:#0f172a; padding:22px 20px; color:#f8fafc;">
          <div style="font-size:20px; font-weight:800; color:#ffffff;">☀️ ملخص صباحك — مدير السوشيال</div>
          <div style="font-size:12.5px; color:#94a3b8; margin-top:4px;">التاريخ: ${escHtml(d.today)}${d.lastSync ? ' • آخر مزامنة تلقائية: ' + escHtml(d.lastSync) : ''}</div>
        </td></tr>

        <!-- KPI Strip -->
        <tr><td style="padding:16px 20px 14px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="6" style="table-layout:fixed;">
            <tr>
              <td align="center" style="background-color:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:10px 4px;">
                <div style="font-size:11px; color:#64748b;">الإعلانات</div>
                <div style="font-size:20px; font-weight:800; color:${d.adIssues.length ? '#dc2626' : '#16a34a'};">${d.adIssues.length}</div>
              </td>
              <td align="center" style="background-color:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:10px 4px;">
                <div style="font-size:11px; color:#64748b;">الستوري</div>
                <div style="font-size:20px; font-weight:800; color:${d.storiesNeed.length ? '#0284c7' : '#16a34a'};">${d.storiesNeed.length}</div>
              </td>
              <td align="center" style="background-color:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:10px 4px;">
                <div style="font-size:11px; color:#64748b;">النشر</div>
                <div style="font-size:20px; font-weight:800; color:${d.publishNeed.length ? '#d97706' : '#16a34a'};">${d.publishNeed.length}</div>
              </td>
              <td align="center" style="background-color:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:10px 4px;">
                <div style="font-size:11px; color:#64748b;">المهام</div>
                <div style="font-size:20px; font-weight:800; color:#0d9488;">${d.openTasks.length}</div>
              </td>
            </tr>
          </table>
        </td></tr>

        ${sectionsHtml}

        ${appLink ? `<tr><td align="center" style="padding:8px 20px 22px;">
          <a href="${escHtml(appLink)}" style="display:inline-block; background-color:#0d9488; color:#ffffff; text-decoration:none; font-weight:700; font-size:14px; padding:12px 26px; border-radius:10px;">⚡ فتح لوحة التحكم الآن</a>
        </td></tr>` : ''}

        <tr><td style="padding:12px 20px; background-color:#e2e8f0; font-size:11px; color:#475569; text-align:center;">
          رسالة تلقائية الساعة 9:00 صباحاً (بتوقيت القاهرة) من نظام مدير السوشيال ميديا V14.0 — يمكنك إيقافها أو تغيير الإيميل من «⚙️ الإعدادات» داخل التطبيق.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  const textLines = [
    `☀️ ملخص صباحك — مدير السوشيال (${d.today})`,
    `الإعلانات: ${d.adIssues.length} | الستوري: ${d.storiesNeed.length} | النشر: ${d.publishNeed.length} | المهام المفتوحة: ${d.openTasks.length}`,
    ''
  ];
  if (d.tokenExpired) textLines.push('⚠️ تحذير: انتهت صلاحية Meta Access Token — جدده من الإعدادات.', '');
  if (d.adIssues.length) {
    textLines.push('🚨 تنبيهات الإعلانات والأرصدة:');
    d.adIssues.forEach((x) => textLines.push(`- ${x.name}: ${x.detail}`));
    textLines.push('');
  }
  if (d.storiesNeed.length) {
    textLines.push('📱 الاستوريهات المطلوبة:');
    d.storiesNeed.forEach((x) => textLines.push(`- ${x.name}: ${x.detail}`));
    textLines.push('');
  }
  if (d.publishNeed.length) {
    textLines.push('📝 النشر المتأخر / اليوم:');
    d.publishNeed.forEach((x) => textLines.push(`- ${x.name}: ${x.status} (آخر نشر: ${x.lastPub})`));
    textLines.push('');
  }
  if (d.starredSide.length) {
    textLines.push('★ أهم المهام الجانبية:');
    d.starredSide.forEach((s) => textLines.push(`- ${s.title}`));
    textLines.push('');
  }
  if (appLink) textLines.push(`فتح التطبيق: ${appLink}`);

  return { subject, htmlContent, textContent: textLines.join('\n') };
}

async function sendBrevoEmail(toEmail, subject, htmlContent, textContent, attachments) {
  if (!BREVO_API_KEY || !BREVO_SENDER_EMAIL) {
    return { ok: false, skipped: 'brevo_not_configured' };
  }
  const bodyPayload = {
    sender: { name: BREVO_SENDER_NAME, email: BREVO_SENDER_EMAIL },
    to: [{ email: toEmail }],
    subject,
    htmlContent,
    textContent
  };
  if (Array.isArray(attachments) && attachments.length) bodyPayload.attachment = attachments;
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': BREVO_API_KEY,
      'Content-Type': 'application/json',
      Accept: 'application/json'
    },
    body: JSON.stringify(bodyPayload)
  });
  const txt = await res.text();
  if (!res.ok) {
    throw new Error(`Brevo error (${res.status}): ${txt.slice(0, 220)}`);
  }
  return { ok: true };
}

// ====== Sync Helper for a Single User ======
async function syncUserAccounts(uSettings, cairo) {
  const masterToken = String(uSettings.fb_access_token || '').trim();
  if (!masterToken) return { skipped: true, emergencies: [], tokenExpired: false };

  const accounts = await sbReq(`/rest/v1/accounts?user_id=eq.${encodeURIComponent(uSettings.user_id)}&select=*&order=created_at.asc`);
  const targets = (accounts || []).filter((a) => a.page_id || (a.ad_account_id && a.track_ads !== false));
  if (!targets.length) return { skipped: false, synced: 0, emergencies: [], tokenExpired: false };

  const tkRes = await fetchAllPageTokens(masterToken);
  if (tkRes.tokenExpired) {
    await updateUserSettings(uSettings.user_id, {
      fb_token_status: 'expired',
      last_sync_error: `انتهت صلاحية التوكن (${cairo.date} ${cairo.time})`
    });
    return { skipped: false, synced: 0, emergencies: [], tokenExpired: true };
  }

  const burnThreshold = Number(uSettings.burn_alert_threshold) > 0 ? Number(uSettings.burn_alert_threshold) : 50;
  const allEmergencies = [];
  let syncedCount = 0;

  for (const acc of targets) {
    const out = await syncOneAccount(acc, tkRes.tokens, masterToken, cairo, burnThreshold);
    if (out.tokenExpired) {
      await updateUserSettings(uSettings.user_id, {
        fb_token_status: 'expired',
        last_sync_error: `انتهت صلاحية التوكن (${cairo.date} ${cairo.time})`
      });
      return { skipped: false, synced: syncedCount, emergencies: allEmergencies, tokenExpired: true };
    }
    if (out.syncedPage || out.adsSynced) syncedCount++;
    if (out.emergencies && out.emergencies.length) allEmergencies.push(...out.emergencies);
    await sleep(250);
  }

  await updateUserSettings(uSettings.user_id, {
    last_fb_sync: `${cairo.date} ${cairo.time}`,
    fb_token_status: 'ok',
    last_sync_error: ''
  });
  return { skipped: false, synced: syncedCount, emergencies: allEmergencies, tokenExpired: false };
}

function wasSyncedRecently(lastSyncStr, cairo) {
  if (!lastSyncStr || !String(lastSyncStr).startsWith(cairo.date)) return false;
  const m = String(lastSyncStr).match(/(\d{2}):(\d{2})/);
  if (!m) return false;
  const prevMins = Number(m[1]) * 60 + Number(m[2]);
  const curMins = cairo.hour * 60 + cairo.minute;
  return curMins >= prevMins && (curMins - prevMins) <= 12;
}

// ====== Main Entrypoint ======
async function main() {
  const cairo = getCairoNow();
  console.log(`⚡ SMM V14.0 Runner | MODE=${MODE} | Cairo=${cairo.date} ${cairo.time} (hour=${cairo.hour}) | FORCE_MORNING=${FORCE_MORNING}`);

  if (MODE === 'morning' && !FORCE_MORNING && cairo.hour !== 9) {
    console.log(`⏭️ Skipping morning run because Cairo hour is ${cairo.hour}, not 9 AM (DST/Standard guard).`);
    return;
  }

  const allSettings = await sbReq('/rest/v1/user_settings?select=*');
  if (!Array.isArray(allSettings) || !allSettings.length) {
    console.log('ℹ️ No user_settings rows found.');
    return;
  }

  const authUsersMap = MODE === 'morning' ? await fetchAuthUsersMap() : {};

  for (const u of allSettings) {
    const uid = u.user_id;
    try {
      if (MODE === 'hourly') {
        const res = await syncUserAccounts(u, cairo);
        if (res.skipped) continue;

        const prevAlertStore = (u.last_emergency_alerts && typeof u.last_emergency_alerts === 'object') ? u.last_emergency_alerts : {};
        const alertMeta = (prevAlertStore._meta && typeof prevAlertStore._meta === 'object') ? { ...prevAlertStore._meta } : {};
        const sentToday = Array.isArray(prevAlertStore[cairo.date]) ? prevAlertStore[cairo.date].slice() : [];
        const sentSet = new Set(sentToday);
        let alertsDirty = false;
        const saveAlertsStore = async () => {
          const payload = { [cairo.date]: sentToday };
          if (Object.keys(alertMeta).length) payload._meta = alertMeta;
          await updateUserSettings(uid, { last_emergency_alerts: payload });
          alertsDirty = false;
        };

        if (res.tokenExpired) {
          console.warn(`⚠️ User ${uid}: Meta token expired.`);
          if (u.emergency_push_enabled !== false && !sentSet.has('token_expired')) {
            const pRes = await sendPushToUser(uid, {
              title: '⚠️ انتهت صلاحية توكن ميتا',
              body: 'المزامنة الساعية وقفت — افتح الإعدادات وجدّد Meta Access Token.',
              tag: 'smm-token-expired',
              target: 'settings',
              url: './?open=settings',
              requireInteraction: true
            });
            if (pRes.sent > 0) {
              sentToday.push('token_expired');
              await saveAlertsStore();
            }
          }
          continue;
        }

        console.log(`✅ User ${uid}: synced ${res.synced} accounts (${res.emergencies.length} critical alerts).`);

        if (u.emergency_push_enabled !== false && alertMeta.token_saved_at && !sentSet.has('token_expiry_soon')) {
          const savedMs = Date.parse(`${String(alertMeta.token_saved_at).slice(0, 10)}T00:00:00Z`);
          const curMs = Date.parse(`${cairo.date}T00:00:00Z`);
          if (!Number.isNaN(savedMs) && !Number.isNaN(curMs)) {
            const ageDays = Math.floor((curMs - savedMs) / 86400000);
            if (ageDays >= 55) {
              const dLeft = Math.max(0, 60 - ageDays);
              const pRes = await sendPushToUser(uid, {
                title: '⏳ تنبيه تجديد Meta Access Token',
                body: dLeft > 0 ? `متبقي ${dLeft} يوم تقريباً على انتهاء التوكن — جدّده قبل توقف المزامنة.` : 'مرّ 60 يوم على التوكن — جدّده الآن من الإعدادات.',
                tag: 'smm-token-expiry-soon',
                target: 'settings',
                url: './?open=settings'
              });
              if (pRes.sent > 0) { sentToday.push('token_expiry_soon'); sentSet.add('token_expiry_soon'); alertsDirty = true; }
            }
          }
        }

        const bgAiKey = ENV_GEMINI_API_KEY || String(alertMeta.gemini_api_key || '').trim();
        const bgAiModel = String(alertMeta.gemini_model || ENV_GEMINI_MODEL || DEFAULT_GEMINI_MODEL).trim();
        const bgAiEnabled = Boolean(bgAiKey && alertMeta.ai_background_enabled !== false);

        if (u.emergency_push_enabled !== false && res.emergencies.length) {
          const fresh = res.emergencies.filter((em) => !sentSet.has(em.key));
          if (fresh.length) {
            let aiTipSuffix = '';
            // Background AI Root-Cause Diagnosis for top critical alert
            if (bgAiEnabled) {
              try {
                const topEm = fresh[0];
                const accIdPart = String(topEm.key || '').split(':')[0];
                const diagPrompt = `أنت خبير Meta Ads. ظهر التنبيه الطارئ ده الآن: "${topEm.text}".
اكتب تشخيص السبب الأرجح وخطوة الإصلاح الفورية في جملتين قصيرتين جداً بالمصري الاحترافي (أقصى حد 220 حرف).`;
                const diagTxt = await callGeminiBackground(diagPrompt, bgAiKey, bgAiModel, 180);
                if (diagTxt) {
                  aiTipSuffix = `\n✨ AI: ${diagTxt.slice(0, 140)}`;
                  if (accIdPart) {
                    const accRows = await sbReq(`/rest/v1/accounts?id=eq.${encodeURIComponent(accIdPart)}&select=id,fb_ads_report`);
                    if (Array.isArray(accRows) && accRows[0]) {
                      const repObj = (accRows[0].fb_ads_report && typeof accRows[0].fb_ads_report === 'object') ? { ...accRows[0].fb_ads_report } : {};
                      const mObj = (repObj._meta && typeof repObj._meta === 'object') ? { ...repObj._meta } : {};
                      mObj.aiLastAlertDiagnosis = { date: cairo.date, time: cairo.time, alertTitle: topEm.text, summary: diagTxt };
                      repObj._meta = mObj;
                      await updateAccountRow(accIdPart, { fb_ads_report: repObj });
                    }
                  }
                }
              } catch (e) {}
            }
            const body = (fresh.length === 1
              ? fresh[0].text
              : `${fresh[0].text} (+${fresh.length - 1} تنبيهات طارئة أخرى)`) + aiTipSuffix;
            const pRes = await sendPushToUser(uid, {
              title: `🚨 طوارئ وتنبيهات (${fresh.length})`,
              body,
              tag: 'smm-emergency',
              target: 'ads',
              url: './?open=ads',
              requireInteraction: true
            });
            if (pRes.sent > 0) {
              fresh.forEach((em) => { sentToday.push(em.key); sentSet.add(em.key); });
              alertsDirty = true;
              console.log(`🔔 Sent emergency push to user ${uid} (${fresh.length} new alerts).`);
            }
          }
        }

        // Background AI Daily Executive Brief (auto-refreshed once per day in background after 8 AM Cairo)
        if (bgAiEnabled && cairo.hour >= 8 && (!alertMeta.ai_daily_brief || alertMeta.ai_daily_brief.date !== cairo.date)) {
          try {
            const [accsBg, tasksBg, sideBg] = await Promise.all([
              sbReq(`/rest/v1/accounts?user_id=eq.${encodeURIComponent(uid)}&select=*&order=created_at.asc`),
              sbReq(`/rest/v1/tasks?user_id=eq.${encodeURIComponent(uid)}&is_archived=eq.false&select=*&order=task_date.desc`),
              sbReq(`/rest/v1/side_tasks?user_id=eq.${encodeURIComponent(uid)}&is_done=eq.false&select=*&order=created_at.desc`).catch(() => [])
            ]);
            const digBg = buildDigestForUser(accsBg, tasksBg, sideBg, u, cairo.date);
            const briefTxt = await generateBgExecutiveBrief(digBg, bgAiKey, bgAiModel);
            if (briefTxt) {
              alertMeta.ai_daily_brief = { date: cairo.date, time: cairo.time, text: briefTxt };
              alertsDirty = true;
              console.log(`✨ Generated background AI Daily Brief for user ${uid}.`);
            }
          } catch (e) {}
        }

        if (!String(u.last_archive_date || '').startsWith(cairo.date)) {
          try {
            const doneTasks = await sbReq(`/rest/v1/tasks?user_id=eq.${encodeURIComponent(uid)}&is_archived=eq.false&status=eq.${encodeURIComponent('تم')}&select=id,task_date`);
            const curMs = Date.parse(`${cairo.date}T00:00:00Z`);
            const oldIds = (Array.isArray(doneTasks) ? doneTasks : []).filter((t) => {
              const tdStr = t.task_date ? String(t.task_date).slice(0, 10) : '';
              if (!tdStr) return false;
              const tMs = Date.parse(`${tdStr}T00:00:00Z`);
              return !Number.isNaN(tMs) && Math.floor((curMs - tMs) / 86400000) >= 30;
            }).map((t) => t.id);
            if (oldIds.length) {
              const inClause = oldIds.map((x) => encodeURIComponent(String(x))).join(',');
              await sbReq(`/rest/v1/tasks?id=in.(${inClause})`, {
                method: 'PATCH',
                headers: { Prefer: 'return=minimal' },
                body: { is_archived: true, archived_at: cairo.date }
              });
              await updateUserSettings(uid, { last_archive_date: `${cairo.date} ${cairo.time}` });
              console.log(`📦 Auto-archived ${oldIds.length} old completed tasks for user ${uid}.`);
            }
          } catch (e) {}
        }

        // V14.0: Background AI Slow-Decay Hunter at 9 PM Cairo (once per day)
        if (bgAiEnabled && cairo.hour === 21 && (!alertMeta.ai_slow_decay || alertMeta.ai_slow_decay.date !== cairo.date)) {
          try {
            const accsDecay = await sbReq(`/rest/v1/accounts?user_id=eq.${encodeURIComponent(uid)}&select=id,name,track_ads,fb_ads_report`);
            const payload = (Array.isArray(accsDecay) ? accsDecay : [])
              .filter((a) => a.track_ads !== false && a.fb_ads_report && Array.isArray(a.fb_ads_report.dailySeries) && a.fb_ads_report.dailySeries.length >= 4)
              .map((a) => ({
                name: a.name,
                currency: a.fb_ads_report.currency || 'EGP',
                dailyLast7: a.fb_ads_report.dailySeries.slice(-7),
                activeCamps: (Array.isArray(a.fb_ads_report.campaigns) ? a.fb_ads_report.campaigns : [])
                  .filter((c) => !c.isPaused).slice(0, 4)
                  .map((c) => ({ name: c.name, cprToday: (c.today && c.today.cpr) || 0, cpr7d: (c.last7d && c.last7d.cpr) || 0, freq7d: (c.last7d && c.last7d.frequency) || 0 }))
              }));
            if (payload.length) {
              const decPrompt = `أنت محلل مخاطر إعلانات (Slow-Decay Hunter).
افحص سلاسل آخر 7 أيام لكل براند (JSON):
${JSON.stringify(payload)}
لخّص بالمصري الاحترافي في 3-4 سطور بس: هل فيه أي براند أو حملة فيها تدهور تدريجي بطيء (نزول CTR متتالي أو ارتفاع Frequency/CPR تدريجي) قبل ما تحرق ميزانية؟ ولو مفيش اكتب إن الأداء مستقر.`;
              const decTxt = await callGeminiBackground(decPrompt, bgAiKey, bgAiModel, 380);
              if (decTxt) {
                alertMeta.ai_slow_decay = { date: cairo.date, time: cairo.time, text: decTxt };
                alertsDirty = true;
                console.log(`📉 Generated background AI Slow-Decay report for user ${uid}.`);
                if (u.emergency_push_enabled !== false && !sentSet.has('slow_decay_push')) {
                  const firstLn = decTxt.split('\n').find((ln) => ln.trim().length > 4) || decTxt;
                  const pRes = await sendPushToUser(uid, {
                    title: '📉 صائد التدهور البطيء (AI)',
                    body: firstLn.slice(0, 140),
                    tag: `smm-decay-${cairo.date}`,
                    target: 'decay',
                    url: './?open=decay'
                  });
                  if (pRes.sent > 0) { sentToday.push('slow_decay_push'); sentSet.add('slow_decay_push'); }
                }
              }
            }
          } catch (e) {}
        }

                // V14.0: Monthly Auto-Backup JSON via Brevo (runs once per month on/after the 1st)
        const curYmBackup = String(cairo.date || '').slice(0, 7);
        const dayOfMonth = Number(String(cairo.date || '').slice(8, 10)) || 1;
        if (dayOfMonth <= 3 && curYmBackup && alertMeta.last_auto_backup_ym !== curYmBackup) {
          try {
            const targetEmail = String(u.morning_email_to || authUsersMap[uid] || '').trim();
            if (targetEmail && BREVO_API_KEY && BREVO_SENDER_EMAIL) {
              const [bkAccs, bkTasks, bkSide] = await Promise.all([
                sbReq(`/rest/v1/accounts?user_id=eq.${encodeURIComponent(uid)}&select=*&order=created_at.asc`),
                sbReq(`/rest/v1/tasks?user_id=eq.${encodeURIComponent(uid)}&select=*&order=task_date.desc&limit=500`),
                sbReq(`/rest/v1/side_tasks?user_id=eq.${encodeURIComponent(uid)}&select=*&order=created_at.desc&limit=200`).catch(() => [])
              ]);
              const backupObj = {
                version: 'V14.0',
                exportedAt: `${cairo.date} ${cairo.time}`,
                accounts: bkAccs || [],
                tasks: bkTasks || [],
                sideTasks: bkSide || []
              };
              const b64Json = Buffer.from(JSON.stringify(backupObj, null, 2), 'utf8').toString('base64');
              const bRes = await sendBrevoEmail(
                targetEmail,
                `💾 نسخة احتياطية شهرية تلقائية — Social Manager (${curYmBackup})`,
                `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;padding:18px;background:#0b0c10;color:#f5f5f7;border-radius:14px;"><h2>💾 نسختك الاحتياطية الشهرية جاهزة (${curYmBackup})</h2><p>مرفق ملف JSON الكامل لكل حساباتك (${(bkAccs || []).length} حساب) والمهام وبيانات Brand Brain وسجل المبيعات واللقطات الشهرية.</p></div>`,
                `النسخة الاحتياطية الشهرية لـ Social Manager (${curYmBackup}) مرفقة كملف JSON.`,
                [{ name: `social-manager-backup-${curYmBackup}.json`, content: b64Json }]
              );
              if (bRes.ok) {
                alertMeta.last_auto_backup_ym = curYmBackup;
                alertsDirty = true;
                console.log(`💾 Sent monthly auto-backup JSON to ${targetEmail} (${curYmBackup}).`);
              }
            }
          } catch (e) { console.warn('⚠️ Auto-backup warning:', e.message); }
        }

                if (u.morning_push_enabled !== false && cairo.hour === 22 && !sentSet.has('eod_recap')) {
          try {
            const [accsEod, tasksEod] = await Promise.all([
              sbReq(`/rest/v1/accounts?user_id=eq.${encodeURIComponent(uid)}&select=id,name,last_review_at,fb_ad_spend_today`),
              sbReq(`/rest/v1/tasks?user_id=eq.${encodeURIComponent(uid)}&is_archived=eq.false&select=id,status,task_date`)
            ]);
            const accArr = Array.isArray(accsEod) ? accsEod : [];
            const taskArr = Array.isArray(tasksEod) ? tasksEod : [];
            const revCnt = accArr.filter((a) => String(a.last_review_at || '').slice(0, 10) === cairo.date).length;
            const totSpend = Math.round(accArr.reduce((sum, a) => sum + (Number(a.fb_ad_spend_today) || 0), 0));
            const doneToday = taskArr.filter((t) => t.status === 'تم' && String(t.task_date || '').slice(0, 10) === cairo.date).length;
            const openDue = taskArr.filter((t) => t.status !== 'تم' && String(t.task_date || '').slice(0, 10) <= cairo.date).length;
            const pRes = await sendPushToUser(uid, {
              title: `🌙 ملخص نهاية اليوم (${cairo.date})`,
              body: `مراجعة ${revCnt}/${accArr.length} • صرف ${totSpend.toLocaleString()} EGP • منجز ${doneToday} • مُرحّل ${openDue}`,
              tag: `smm-eod-${cairo.date}`,
              target: 'eod',
              url: './?open=eod'
            });
            if (pRes.sent > 0) {
              sentToday.push('eod_recap');
              sentSet.add('eod_recap');
              alertsDirty = true;
              console.log(`🌙 Sent EOD recap push to user ${uid}.`);
            }
          } catch (e) {}
        }

        if (alertsDirty) {
          await saveAlertsStore();
        }
      } else if (MODE === 'morning') {
        const wantsEmail = Boolean(u.morning_email_enabled);
        const wantsPush = u.morning_push_enabled !== false;
        if (!wantsEmail && !wantsPush) continue;

        const needEmailNow = wantsEmail && (FORCE_MORNING || u.last_morning_sent_date !== cairo.date);
        const needPushNow = wantsPush && (FORCE_MORNING || u.last_morning_push_date !== cairo.date);
        if (!needEmailNow && !needPushNow) {
          console.log(`⏭️ User ${uid}: morning digest already sent today (${cairo.date}).`);
          continue;
        }

        // Fresh sync before 9 AM digest if not synced in last 12 minutes
        let latestSettings = { ...u };
        if (u.fb_access_token && !wasSyncedRecently(u.last_fb_sync, cairo)) {
          const sRes = await syncUserAccounts(u, cairo);
          if (sRes.tokenExpired) latestSettings.fb_token_status = 'expired';
          else if (!sRes.skipped) {
            latestSettings.fb_token_status = 'ok';
            latestSettings.last_fb_sync = `${cairo.date} ${cairo.time}`;
          }
        }

        const [accs, tasks, sideTasks] = await Promise.all([
          sbReq(`/rest/v1/accounts?user_id=eq.${encodeURIComponent(uid)}&select=*&order=created_at.asc`),
          sbReq(`/rest/v1/tasks?user_id=eq.${encodeURIComponent(uid)}&is_archived=eq.false&select=*&order=task_date.desc`),
          sbReq(`/rest/v1/side_tasks?user_id=eq.${encodeURIComponent(uid)}&is_done=eq.false&select=*&order=created_at.desc`).catch(() => [])
        ]);

        const digest = buildDigestForUser(accs, tasks, sideTasks, latestSettings, cairo.date);
        const patchAfter = {};

        // Background AI Executive Daily Brief for 9 AM Email + Push + Dashboard
        const mAlertStore = (u.last_emergency_alerts && typeof u.last_emergency_alerts === 'object') ? { ...u.last_emergency_alerts } : {};
        const mAlertMeta = (mAlertStore._meta && typeof mAlertStore._meta === 'object') ? { ...mAlertStore._meta } : {};
        const mAiKey = ENV_GEMINI_API_KEY || String(mAlertMeta.gemini_api_key || '').trim();
        const mAiModel = String(mAlertMeta.gemini_model || ENV_GEMINI_MODEL || DEFAULT_GEMINI_MODEL).trim();
        if (mAiKey && mAlertMeta.ai_background_enabled !== false) {
          const briefTxt = await generateBgExecutiveBrief(digest, mAiKey, mAiModel);
          if (briefTxt) {
            digest.aiBriefText = briefTxt;
            mAlertMeta.ai_daily_brief = { date: cairo.date, time: cairo.time, text: briefTxt };
            mAlertStore._meta = mAlertMeta;
            patchAfter.last_emergency_alerts = mAlertStore;
            console.log(`✨ Generated 9AM AI Executive Brief for user ${uid}.`);
          }
        }

        if (needEmailNow) {
          const targetEmail = String(u.morning_email_to || authUsersMap[uid] || '').trim();
          if (targetEmail) {
            const emailObj = buildMorningEmailContent(digest);
            const eRes = await sendBrevoEmail(targetEmail, emailObj.subject, emailObj.htmlContent, emailObj.textContent);
            if (eRes.ok) {
              patchAfter.last_morning_sent_date = cairo.date;
              console.log(`📧 Sent 9AM Brevo email to ${targetEmail} (user ${uid}).`);
            } else {
              console.log(`ℹ️ Brevo skipped for user ${uid}: ${eRes.skipped}`);
            }
          }
        }

        if (needPushNow) {
          const parts = [];
          if (digest.tokenExpired) parts.push('⚠️ التوكن منتهي');
          if (digest.adIssues.length) parts.push(`🚨 ${digest.adIssues.length} إعلانات`);
          if (digest.storiesNeed.length) parts.push(`📱 ${digest.storiesNeed.length} ستوري`);
          if (digest.publishNeed.length) parts.push(`📝 ${digest.publishNeed.length} نشر`);
          if (digest.openTasks.length) parts.push(`📌 ${digest.openTasks.length} مهام`);
          const aiFirstLine = digest.aiBriefText ? String(digest.aiBriefText).split('\n').find((ln) => ln.trim().length > 4) || '' : '';
          const basePush = parts.length ? parts.join(' • ') : '🎉 كل حساباتك تمام النهاردة!';
          const pushBody = aiFirstLine ? `${basePush}\n✨ ${aiFirstLine.slice(0, 120)}` : `${basePush} اضغط لفتح ملخص صباحك.`;
          const pRes = await sendPushToUser(uid, {
            title: `☀️ ملخص صباحك (${cairo.date})`,
            body: pushBody,
            tag: `smm-morning-${cairo.date}`,
            target: 'morning',
            url: './?open=morning'
          });
          if (pRes.sent > 0) {
            patchAfter.last_morning_push_date = cairo.date;
            console.log(`🔔 Sent 9AM Web Push to user ${uid} (${pRes.sent} device(s)).`);
          }
        }

        if (Object.keys(patchAfter).length) {
          await updateUserSettings(uid, patchAfter);
        }
      }
    } catch (err) {
      console.error(`❌ Error processing user ${uid}:`, err.message);
    }
    await sleep(300);
  }
}

main().catch((err) => {
  console.error('❌ Fatal error:', err);
  process.exit(1);
});
