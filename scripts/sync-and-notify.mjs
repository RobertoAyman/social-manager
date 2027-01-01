// ============================================================
// مدير السوشيال ميديا V14.3.3 — محرك المزامنة الساعية + إيميل Brevo + إشعارات Web Push
// يعمل تلقائياً عبر GitHub Actions (Node 20 ESM)
// ============================================================
import crypto from 'node:crypto';
import webpush from 'web-push';

function maskEmailForLog(email) {
  const s = String(email || '').trim();
  const at = s.indexOf('@');
  if (at <= 1) return '***';
  return s.slice(0, 2) + '***' + s.slice(at);
}
function shortUid(uid) {
  return String(uid || '').slice(0, 8);
}
function maskIdsInText(text) {
  // Never log full UUIDs (user/account/subscription ids) via error messages
  // that embed request paths like user_id=eq.<uuid>.
  return String(text || '').replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi,
    (m) => m.slice(0, 8) + '…');
}
function mergeMorningClaims(a, b) {
  const rank = (c) => (!c ? 0 : c.state === 'sent' ? 3 : c.state === 'claimed' ? 2 : 1);
  const out = {};
  const dates = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
  dates.forEach((d) => {
    out[d] = {};
    const channels = new Set([...Object.keys((a && a[d]) || {}), ...Object.keys((b && b[d]) || {})]);
    channels.forEach((ch) => {
      const ca = a && a[d] ? a[d][ch] : null;
      const cb = b && b[d] ? b[d][ch] : null;
      out[d][ch] = rank(cb) > rank(ca) ? cb
        : rank(ca) > rank(cb) ? ca
        : (String((cb && cb.at) || '') > String((ca && ca.at) || '') ? cb : ca);
    });
  });
  // Keep only the most recent 7 claim dates.
  const keep = Object.keys(out).sort().slice(-7);
  const pruned = {};
  keep.forEach((d) => { pruned[d] = out[d]; });
  return pruned;
}
function mergeAlertStores(latestObj, localObj, dirtyMetaKeys, todayStr) {
  // Merge two last_emergency_alerts stores without wiping concurrent updates:
  // date keys are unioned (keys deduped), _meta prefers the freshest DB copy
  // except keys this run explicitly changed (dirtyMetaKeys), and structured
  // fields (morning claims, backup month, AI briefs) merge semantically.
  const latest = (latestObj && typeof latestObj === 'object') ? latestObj : {};
  const local = (localObj && typeof localObj === 'object') ? localObj : {};
  const dirty = new Set(dirtyMetaKeys || []);
  const out = {};
  const minDate = todayStr ? addDaysStr(todayStr, -13) : '';
  const dateKeys = new Set([...Object.keys(latest), ...Object.keys(local)]
    .filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k) && (!minDate || k >= minDate)));
  dateKeys.forEach((d) => {
    out[d] = Array.from(new Set([
      ...(Array.isArray(latest[d]) ? latest[d] : []),
      ...(Array.isArray(local[d]) ? local[d] : [])
    ]));
  });
  const latestMeta = (latest._meta && typeof latest._meta === 'object') ? latest._meta : {};
  const localMeta = (local._meta && typeof local._meta === 'object') ? local._meta : {};
  const meta = { ...localMeta, ...latestMeta };
  dirty.forEach((k) => { if (k in localMeta) meta[k] = localMeta[k]; });
  ['morning_claims', 'alert_claims'].forEach((claimKey) => {
    if (latestMeta[claimKey] || localMeta[claimKey]) {
      meta[claimKey] = mergeMorningClaims(latestMeta[claimKey], localMeta[claimKey]);
      // A dirty local claim must win over a same-rank stale DB claim for its
      // channel (e.g. releasing a claim after a definitive send failure).
      if (dirty.has(claimKey) && localMeta[claimKey]) {
        Object.entries(localMeta[claimKey]).forEach(([d, chans]) => {
          meta[claimKey][d] = { ...(meta[claimKey][d] || {}), ...chans };
        });
      }
    }
  });
  if (latestMeta.backup_claim || localMeta.backup_claim) {
    const rankBk = (c) => (!c ? 0 : c.state === 'sent' ? 3 : c.state === 'claimed' ? 2 : 1);
    const a = latestMeta.backup_claim, b = localMeta.backup_claim;
    meta.backup_claim = dirty.has('backup_claim') && b ? b
      : (String((b && b.ym) || '') > String((a && a.ym) || '') ? b
        : String((a && a.ym) || '') > String((b && b.ym) || '') ? a
        : rankBk(b) > rankBk(a) ? b : a);
  }
  const bkLatest = String(latestMeta.last_auto_backup_ym || '');
  const bkLocal = String(localMeta.last_auto_backup_ym || '');
  if (bkLatest || bkLocal) meta.last_auto_backup_ym = bkLatest > bkLocal ? bkLatest : bkLocal;
  ['ai_daily_brief', 'ai_slow_decay'].forEach((k) => {
    const a = latestMeta[k], b = localMeta[k];
    if (a && b && !dirty.has(k)) {
      meta[k] = String(b.date || '') + String(b.time || '') > String(a.date || '') + String(a.time || '') ? b : a;
    }
  });
  if (Object.keys(meta).length) out._meta = meta;
  return out;
}
const ALLOWED_PUSH_HOSTS = [
  'fcm.googleapis.com', 'android.googleapis.com',
  'updates.push.services.mozilla.com', 'web.push.apple.com'
];
function isAllowedPushEndpoint(urlStr) {
  try {
    const u = new URL(String(urlStr || ''));
    if (u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase();
    if (h === 'localhost' || h === '127.0.0.1' || h === '::1' || /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)/.test(h)) return false;
    return ALLOWED_PUSH_HOSTS.includes(h) || h.endsWith('.push.apple.com') || h.endsWith('.notify.windows.com') || h.endsWith('.push.services.mozilla.com');
  } catch (e) { return false; }
}
function isMorningWindowEligible(mode, cairoHour, forceMorning) {
  if (forceMorning) return true;
  return cairoHour >= 9 && cairoHour <= 13;
}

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
    const ctrl = new AbortController();
    const tOut = setTimeout(() => ctrl.abort(), 25000);
    let res;
    try {
      res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(mdl)}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: promptText }] }],
          generationConfig: { temperature: 0.45, maxOutputTokens: maxTokens }
        }),
        signal: ctrl.signal
      });
    } finally { clearTimeout(tOut); }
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
  d.setUTCDate(d.getUTCDate() + Math.round(Number(days) || 0));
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
  const ctrl = new AbortController();
  const tOut = setTimeout(() => ctrl.abort(), 20000);
  let res;
  try {
    res = await fetch(`${SUPABASE_URL}${path}`, { method, headers, body, signal: ctrl.signal });
  } finally { clearTimeout(tOut); }
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch (_) {}
  if (!res.ok) {
    throw new Error(maskIdsInText(`Supabase ${method} ${path} failed (${res.status}): ${(json && (json.message || json.msg || json.error_description)) || text.slice(0, 200)}`));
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
        if (u && u.id) {
          map[u.id] = {
            email: String(u.email || '').trim(),
            // Supabase Auth admin API: email_confirmed_at is set only after
            // the address is actually confirmed (confirmed_at is the alias).
            emailConfirmedAt: u.email_confirmed_at || u.confirmed_at || null
          };
        }
      });
      if (users.length < 200) break;
      page++;
    }
  } catch (err) {
    console.warn('⚠️ Could not list Supabase auth users:', maskIdsInText(err.message));
  }
  return map;
}

function verifiedAuthEmail(authUsersMap, uid) {
  const rec = authUsersMap ? authUsersMap[uid] : null;
  if (!rec) return '';
  if (typeof rec === 'string') return ''; // legacy shape: confirmation unknown
  return (rec.email && rec.emailConfirmedAt) ? rec.email : '';
}
function authEmailRecord(authUsersMap, uid) {
  const rec = authUsersMap ? authUsersMap[uid] : null;
  return (rec && typeof rec === 'object') ? rec : { email: '', emailConfirmedAt: null };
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
function isSafeMetaGraphUrl(urlStr) {
  try {
    const u = new URL(String(urlStr || ''));
    return u.protocol === 'https:' && (u.hostname === 'graph.facebook.com' || u.hostname.endsWith('.facebook.com'));
  } catch (e) { return false; }
}
function sanitizeCurrency(cur) {
  const s = String(cur || '').trim().toUpperCase();
  return /^[A-Z]{3}$/.test(s) ? s : 'EGP';
}
function getFundsEmptyThreshold(currency) {
  const c = sanitizeCurrency(currency);
  if (c === 'USD' || c === 'EUR' || c === 'GBP' || c === 'KWD' || c === 'BHD' || c === 'OMR' || c === 'JOD') return 1;
  if (c === 'SAR' || c === 'AED' || c === 'QAR') return 5;
  return 20;
}
async function safeFetchJson(url, timeoutMs = 20000) {
  if (!isSafeMetaGraphUrl(url)) return { error: { message: 'Blocked non-Meta URL' } };
  const ctrl = new AbortController();
  const tOut = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    return await res.json();
  } catch (e) {
    return { error: { message: e && e.name === 'AbortError' ? 'Meta request timed out' : e.message } };
  } finally { clearTimeout(tOut); }
}
async function fetchMetaPaginated(firstUrl, maxPages = 4) {
  let curUrl = firstUrl, out = [], lastErr = null, truncated = false;
  for (let p = 0; p < maxPages && curUrl; p++) {
    const j = await safeFetchJson(curUrl);
    if (isTokenExpiredError(j)) return { error: j.error, tokenExpired: true, data: out };
    if (j && j.error) { lastErr = j.error; if (out.length) truncated = true; break; }
    if (j && Array.isArray(j.data)) out.push(...j.data);
    const nextU = (j && j.paging && j.paging.next) ? String(j.paging.next) : '';
    if (nextU && isSafeMetaGraphUrl(nextU)) {
      if (p === maxPages - 1) truncated = true;
      curUrl = nextU;
    } else { curUrl = ''; }
  }
  return { data: out, error: out.length ? null : lastErr, partialError: out.length ? lastErr : null, truncated };
}
async function sbFetchAllPaginated(basePath, pageSize = 500, maxPages = 100) {
  const out = [];
  const cap = pageSize * maxPages;
  const sep = basePath.includes('?') ? '&' : '?';
  const tableLabel = String(basePath).split('?')[0];
  for (let p = 0; p < maxPages; p++) {
    const rows = await sbReq(`${basePath}${sep}limit=${pageSize}&offset=${p * pageSize}`);
    if (!Array.isArray(rows)) {
      // Never silently treat a malformed/error payload as an empty table:
      // a backup built from it would look complete while missing data.
      throw new Error(`Paginated fetch returned non-array for ${tableLabel} (page ${p + 1})`);
    }
    if (!rows.length) return { rows: out, truncated: false };
    out.push(...rows.slice(0, Math.max(0, cap - out.length)));
    if (rows.length < pageSize) return { rows: out, truncated: false };
    if (out.length >= cap) {
      // Exactly at cap (e.g. 50,000): probe one extra row so an exact fit is
      // not falsely reported truncated, and a real overflow still is.
      const probe = await sbReq(`${basePath}${sep}limit=1&offset=${cap}`);
      if (!Array.isArray(probe)) {
        throw new Error(`Paginated fetch returned non-array for ${tableLabel} (cap probe)`);
      }
      return { rows: out, truncated: probe.length > 0 };
    }
  }
  return { rows: out, truncated: true };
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
  if (!Number.isFinite(num)) return null;
  const signed = isNeg ? -Math.abs(num) : num;
  return Math.round(signed * 100) / 100;
}

function parseFundingSourceFunds(fundingDetails, isPrepay, currency) {
  const res = { fundsBalance: null, fundingDisplayString: '', fundingType: 0, hasBalanceKeyword: false, confidence: 'none' };
  if (!fundingDetails || typeof fundingDetails !== 'object') return res;
  const raw = String(fundingDetails.display_string || '').trim();
  res.fundingType = Number(fundingDetails.type) || 0;
  res.fundingDisplayString = raw.slice(0, 140);

  const isValidDirect = (v) => (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v.trim())));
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

function collectVerifiedPostItems(resp, nowMs, opts = {}) {
  const items = [];
  if (!resp || resp.error || !Array.isArray(resp.data)) return items;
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
    items.push({ id: item.id ? String(item.id) : '', ms: Number.isNaN(ms) ? 0 : ms, date: dt });
  });
  return items;
}
function pickLatestPostDate(resp, nowMs, opts = {}) {
  const items = collectVerifiedPostItems(resp, nowMs, opts);
  let maxMs = 0, maxDate = '';
  items.forEach((it) => {
    if (it.date > maxDate || (it.date === maxDate && it.ms > maxMs)) { maxDate = it.date; maxMs = it.ms; }
  });
  return { ms: maxMs, date: maxDate, items };
}
// Material accounting (V14.3.3):
// - seenPostIds contains ONLY paid/baseline/historical ids. Unpaid ids live in
//   _meta.pendingMaterialPostIds (+ pendingMaterialDeduction count) so a refill
//   deducts the remainder exactly once, even if the post left the limit window.
// - The watermark is not advanced past the oldest unpaid post (belt-and-braces:
//   re-detection still works if pending were ever lost).
// - First migration (no seen/pending/watermark/baseline): only posts dated
//   TODAY are deducted, and only when prevLastPub < today (confidently new).
//   Same-day (prevLastPub == today), future, or missing prevLastPub: current
//   posts are baselined without deduction -- we cannot tell how many of
//   today's posts were already counted manually, and historical posts must
//   not be charged retroactively. Tradeoff: extra same-day posts published
//   before this first baseline are not deducted; everything after the
//   baseline watermark is.
function computeMaterialDeductionFromPosts(allVerifiedItems, prevSeenIdsArr, prevWatermarkMs, prevLastPub, currentMaterial, opts) {
  opts = opts || {};
  const todayStr = String(opts.today || '');
  const prevSeenRaw = (Array.isArray(prevSeenIdsArr) ? prevSeenIdsArr.map(String) : []).filter(Boolean);
  const prevPending = Array.from(new Set((Array.isArray(opts.prevPendingPostIds) ? opts.prevPendingPostIds.map(String) : []).filter(Boolean)));
  const prevPendingSet = new Set(prevPending);
  // Pending is authoritative: an id cannot be both paid (seen) and unpaid.
  const prevSeen = new Set(prevSeenRaw.filter(id => !prevPendingSet.has(id)));
  const wmMs = Number(prevWatermarkMs) || 0;
  const byId = new Map();
  (allVerifiedItems || []).forEach(it => {
    if (it && it.id && !byId.has(String(it.id))) byId.set(String(it.id), it);
  });
  let maxSeenMs = wmMs, oldestSeenMs = 0;
  byId.forEach(it => {
    if (it.ms > maxSeenMs) maxSeenMs = it.ms;
    if (it.ms > 0 && (!oldestSeenMs || it.ms < oldestSeenMs)) oldestSeenMs = it.ms;
  });
  const isFirstMigration = !prevSeenRaw.length && !prevPending.length && !(wmMs > 0) && !(Number(opts.prevBaselineAtMs) > 0);
  const candidateMap = new Map();
  prevPending.forEach(id => {
    const it = byId.get(id);
    candidateMap.set(id, { id, ms: it ? (Number(it.ms) || 0) : 0, date: it ? it.date : '', fromPending: true });
  });
  const baselineIds = [];
  byId.forEach((it, id) => {
    if (prevSeen.has(id) || candidateMap.has(id)) return;
    let eligible = false;
    if (isFirstMigration) {
      eligible = Boolean(todayStr && prevLastPub && prevLastPub < todayStr && it.date === todayStr);
    } else if (wmMs > 0) {
      eligible = Boolean(it.ms > wmMs || (it.ms === 0 && prevLastPub && it.date > prevLastPub));
    } else if (prevLastPub) {
      eligible = Boolean(it.date > prevLastPub);
    }
    if (eligible) candidateMap.set(id, { id, ms: Number(it.ms) || 0, date: it.date, fromPending: false });
    else baselineIds.push(id);
  });
  // Oldest debt first: previous pending, then chronological.
  const candidates = Array.from(candidateMap.values()).sort((a, b) =>
    (Number(b.fromPending) - Number(a.fromPending)) ||
    ((a.ms || Number.MAX_SAFE_INTEGER) - (b.ms || Number.MAX_SAFE_INTEGER)) ||
    String(a.date).localeCompare(String(b.date)) || a.id.localeCompare(b.id));
  const materialNum = Number(currentMaterial) || 0;
  const available = Math.floor(Math.max(0, materialNum));
  const paid = candidates.slice(0, available);
  const unpaid = candidates.slice(available);
  const deductCount = paid.length;
  const pendingPostIds = unpaid.map(x => x.id).slice(0, 1000);
  const pendingSet = new Set(pendingPostIds);
  const visibleSeenIds = [...paid.map(x => x.id), ...baselineIds]
    .filter(id => !pendingSet.has(id))
    .sort((a, b) => ((byId.get(b) && byId.get(b).ms) || 0) - ((byId.get(a) && byId.get(a).ms) || 0));
  const mergedSeenIds = Array.from(new Set([...visibleSeenIds, ...prevSeen]))
    .filter(id => !pendingSet.has(id)).slice(0, 250);
  let nextWatermarkMs = maxSeenMs || wmMs || (Number(opts.nowMs) || Date.now());
  const unpaidMs = unpaid.map(x => x.ms).filter(ms => ms > 0);
  if (unpaidMs.length) nextWatermarkMs = Math.max(wmMs, Math.min(nextWatermarkMs, Math.min(...unpaidMs) - 1));
  // Truncated post window: older unseen posts may exist below the oldest
  // fetched one; hold the watermark there so they are re-detected if they
  // enter the window later (seen ids above it are excluded anyway).
  if (opts.postsTruncated && oldestSeenMs > 0) {
    nextWatermarkMs = Math.max(wmMs, Math.min(nextWatermarkMs, oldestSeenMs - 1));
  }
  return {
    deductCount,
    nextMaterial: Math.max(0, materialNum - deductCount),
    mergedSeenIds,
    nextWatermarkMs,
    pendingPostIds,
    pendingMaterialDeduction: pendingPostIds.length,
    paidPostIds: paid.map(x => x.id),
    baselineAtMs: isFirstMigration ? (Number(opts.nowMs) || Date.now()) : (Number(opts.prevBaselineAtMs) || 0),
    isFirstMigration,
    newPostCount: candidates.filter(x => !x.fromPending).length,
    totalDueCount: candidates.length
  };
}
function mergeAlertsPreservingPrev(prevAlerts, freshAlerts, alertsComplete) {
  // Complete sync: fresh list is authoritative (resolved alerts disappear).
  // Partial sync: never let a partial fresh list wipe older alerts; merge
  // and dedupe by code+campaign/title, fresh entry wins on conflict.
  if (alertsComplete) return Array.isArray(freshAlerts) ? freshAlerts : [];
  const keyOf = a => String((a && a.code) || '') + '|' + String((a && (a.campId || a.title || a.text)) || '');
  const map = new Map();
  (Array.isArray(prevAlerts) ? prevAlerts : []).forEach(a => { if (a) map.set(keyOf(a), a); });
  (Array.isArray(freshAlerts) ? freshAlerts : []).forEach(a => { if (a) map.set(keyOf(a), a); });
  return Array.from(map.values()).slice(0, 50);
}
function mergeFbAdsMeta(dbMeta, localMeta) {
  // Re-read merge before write: concurrent syncs must not resurrect paid
  // material debt or drop pending debt / monthly snapshots / activity log.
  const db = (dbMeta && typeof dbMeta === 'object') ? dbMeta : {};
  const local = (localMeta && typeof localMeta === 'object') ? localMeta : {};
  const merged = Object.assign({}, db, local);
  const seenUnion = Array.from(new Set([
    ...(Array.isArray(local.seenPostIds) ? local.seenPostIds.map(String) : []),
    ...(Array.isArray(db.seenPostIds) ? db.seenPostIds.map(String) : [])
  ]));
  const seenSet = new Set(seenUnion);
  // Paid (seen on either side) wins over pending on the other side.
  const pendingUnion = Array.from(new Set([
    ...(Array.isArray(db.pendingMaterialPostIds) ? db.pendingMaterialPostIds.map(String) : []),
    ...(Array.isArray(local.pendingMaterialPostIds) ? local.pendingMaterialPostIds.map(String) : [])
  ])).filter(id => id && !seenSet.has(id)).slice(0, 1000);
  const pendingSet = new Set(pendingUnion);
  if (seenUnion.length || pendingUnion.length) {
    merged.seenPostIds = seenUnion.filter(id => !pendingSet.has(id)).slice(0, 250);
    merged.pendingMaterialPostIds = pendingUnion;
    merged.pendingMaterialDeduction = pendingUnion.length;
  }
  const wmDb = Number(db.materialWatermarkMs) || 0, wmLocal = Number(local.materialWatermarkMs) || 0;
  if (wmDb || wmLocal) {
    merged.materialWatermarkMs = pendingUnion.length
      ? (wmDb && wmLocal ? Math.min(wmDb, wmLocal) : (wmDb || wmLocal))
      : Math.max(wmDb, wmLocal);
  }
  const baseDb = Number(db.materialBaselineAtMs) || 0, baseLocal = Number(local.materialBaselineAtMs) || 0;
  if (baseDb || baseLocal) merged.materialBaselineAtMs = (baseDb && baseLocal) ? Math.min(baseDb, baseLocal) : (baseDb || baseLocal);
  const snapMap = new Map();
  [...(Array.isArray(db.monthlySnapshots) ? db.monthlySnapshots : []),
   ...(Array.isArray(local.monthlySnapshots) ? local.monthlySnapshots : [])].forEach(sn => {
    if (!sn || !sn.ym) return;
    const cur = snapMap.get(sn.ym);
    if (!cur) { snapMap.set(sn.ym, sn); return; }
    const score = x => (x.partial ? 0 : 1000000000) + (Number(x.spend) || 0) + (Number(x.results) || 0);
    if (score(sn) > score(cur) || (score(sn) === score(cur) && String(sn.updatedAt || '') > String(cur.updatedAt || ''))) snapMap.set(sn.ym, sn);
  });
  if (snapMap.size) merged.monthlySnapshots = Array.from(snapMap.values()).sort((a, b) => String(b.ym).localeCompare(String(a.ym))).slice(0, 12);
  const logSeen = new Set(), logs = [];
  [...(Array.isArray(local.activityLog) ? local.activityLog : []),
   ...(Array.isArray(db.activityLog) ? db.activityLog : [])].forEach(l => {
    if (!l) return;
    const k = [l.date, l.time, l.type, l.text].join('|');
    if (logSeen.has(k)) return;
    logSeen.add(k); logs.push(l);
  });
  if (logs.length) merged.activityLog = logs.slice(0, 50);
  return merged;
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
        { key: 'pubPosts', paginated: true, url: `https://graph.facebook.com/v21.0/${encPid}/published_posts?fields=id,created_time,is_published&limit=15&access_token=${encTk}` },
        { key: 'postsClean', paginated: true, url: `https://graph.facebook.com/v21.0/${encPid}/posts?fields=id,created_time,is_published&limit=15&access_token=${encTk}` },
        { key: 'feed', paginated: true, url: `https://graph.facebook.com/v21.0/${encPid}/feed?fields=id,created_time,is_published,from{id}&limit=15&access_token=${encTk}` },
        { key: 'reels', paginated: true, url: `https://graph.facebook.com/v21.0/${encPid}/video_reels?fields=id,created_time,permalink_url,published,status,scheduled_publish_time&limit=15&access_token=${encTk}` },
        { key: 'eng', url: `https://graph.facebook.com/v21.0/${encPid}/posts?fields=id,created_time,likes.summary(true),comments.summary(true),shares&limit=5&access_token=${encTk}` },
        { key: 'sched', url: `https://graph.facebook.com/v21.0/${encPid}/scheduled_posts?fields=scheduled_publish_time&limit=50&access_token=${encTk}` }
      );
    }
    if (ts) {
      reqDefs.push(
        { key: 'stories', url: `https://graph.facebook.com/v21.0/${encPid}/stories?fields=id,creation_time&limit=25&access_token=${encTk}` }
      );
    }

    const respsArr = await Promise.all(reqDefs.map((d) => d.paginated ? fetchMetaPaginated(d.url, 3) : safeFetchJson(d.url)));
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

      let photosJ = null;
      const candDates = [dPubPosts, dPosts, dFeed, dReels].filter(Boolean);
      if (!candDates.length) {
        photosJ = await safeFetchJson(`https://graph.facebook.com/v21.0/${encPid}/photos?type=uploaded&fields=id,created_time&limit=10&access_token=${encTk}`);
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
      }
      {
        const prevMetaMat = (rawAcc.fb_ads_report && rawAcc.fb_ads_report._meta && typeof rawAcc.fb_ads_report._meta === 'object') ? rawAcc.fb_ads_report._meta : {};
        const verifiedBgItems = [
          ...collectVerifiedPostItems(pubPostsJ, nowMs),
          ...collectVerifiedPostItems(postsCleanJ, nowMs),
          ...collectVerifiedPostItems(feedJ, nowMs, { onlyFromId: pageId }),
          ...collectVerifiedPostItems(reelsJ, nowMs, { reelMode: true, storyIdSet }),
          ...(photosJ ? collectVerifiedPostItems(photosJ, nowMs) : [])
        ];
        const prevPendingMat = Array.isArray(prevMetaMat.pendingMaterialPostIds) ? prevMetaMat.pendingMaterialPostIds : [];
        const postFetchOk = [pubPostsJ, postsCleanJ, feedJ, reelsJ].some((r) => r && !r.error);
        const firstMigCandidate = !(Array.isArray(prevMetaMat.seenPostIds) && prevMetaMat.seenPostIds.length)
          && !prevPendingMat.length && !(Number(prevMetaMat.materialWatermarkMs) > 0) && !(Number(prevMetaMat.materialBaselineAtMs) > 0);
        if (latestPub || prevPendingMat.length || (firstMigCandidate && postFetchOk)) {
          const postsTruncated = [pubPostsJ, postsCleanJ, feedJ, reelsJ].some((r) => r && (r.truncated || r.partialError));
          const matRes = computeMaterialDeductionFromPosts(verifiedBgItems, prevMetaMat.seenPostIds, prevMetaMat.materialWatermarkMs, prevLastPub, prevMat, {
            today: cairo.date, nowMs,
            prevPendingPostIds: prevPendingMat,
            prevBaselineAtMs: prevMetaMat.materialBaselineAtMs,
            postsTruncated
          });
          if (matRes.deductCount > 0) patch.material_left = matRes.nextMaterial;
          out._materialMetaDirty = true;
          out._mergedSeenPostIds = matRes.mergedSeenIds;
          out._nextMaterialWatermarkMs = matRes.nextWatermarkMs;
          out._pendingMaterialPostIds = matRes.pendingPostIds;
          out._materialBaselineAtMs = matRes.baselineAtMs;
          const matAfter = patch.material_left !== undefined ? patch.material_left : prevMat;
          if (matAfter <= 2 || matRes.pendingMaterialDeduction > 0) {
            out.emergencies.push({ key: `${rawAcc.id}:low_material`, text: `📦 ${name}: الماتريال المتبقية ${matAfter}${matRes.pendingMaterialDeduction > 0 ? ` (وفيه ${matRes.pendingMaterialDeduction} منشور لسه ما اتخصمش — محتاج refill)` : ''} — يحتاج تجهيز محتوى` });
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

    const since15d = addDaysStr(cairo.date, -14);
    const dailyTimeRange = encodeURIComponent(JSON.stringify({ since: since15d, until: cairo.date }));
    const adResps = await Promise.all([
      safeFetchJson(`https://graph.facebook.com/v21.0/${encAct}?fields=account_status,disable_reason,currency,balance,amount_spent,spend_cap,is_prepay_account,funding_source_details&access_token=${encMaster}`),
      safeFetchJson(`https://graph.facebook.com/v21.0/${encAct}/insights?date_preset=today&fields=spend,reach,impressions,frequency,ctr,cpm&access_token=${encMaster}`),
      safeFetchJson(`https://graph.facebook.com/v21.0/${encAct}/insights?date_preset=last_7d&fields=spend,reach,impressions,frequency,ctr,cpm&access_token=${encMaster}`),
      safeFetchJson(`https://graph.facebook.com/v21.0/${encAct}/insights?date_preset=this_month&fields=spend,reach,impressions,frequency,ctr,cpm&access_token=${encMaster}`),
      fetchMetaPaginated(`https://graph.facebook.com/v21.0/${encAct}/campaigns?effective_status=${campStatuses}&fields=${campFields}&limit=50&access_token=${encMaster}`, 4),
      fetchMetaPaginated(`https://graph.facebook.com/v21.0/${encAct}/ads?effective_status=${badAdStatuses}&fields=name,effective_status,issues_info,ad_review_feedback&limit=50&access_token=${encMaster}`, 3),
      safeFetchJson(`https://graph.facebook.com/v21.0/${encAct}/insights?time_range=${dailyTimeRange}&time_increment=1&fields=date_start,spend,reach,impressions,frequency,ctr,cpm&limit=20&access_token=${encMaster}`),
      fetchMetaPaginated(`https://graph.facebook.com/v21.0/${encAct}/ads?effective_status=${adStatuses}&fields=${adLevelFields}&limit=50&access_token=${encMaster}`, 4),
      fetchMetaPaginated(`https://graph.facebook.com/v21.0/${encAct}/insights?level=campaign&date_preset=today&fields=campaign_id,campaign_name,objective,${insFields}&limit=75&access_token=${encMaster}`, 4),
      fetchMetaPaginated(`https://graph.facebook.com/v21.0/${encAct}/insights?level=campaign&date_preset=last_7d&fields=campaign_id,campaign_name,objective,${insFields}&limit=75&access_token=${encMaster}`, 4),
      fetchMetaPaginated(`https://graph.facebook.com/v21.0/${encAct}/insights?level=campaign&date_preset=this_month&fields=campaign_id,campaign_name,objective,${insFields}&limit=75&access_token=${encMaster}`, 4)
    ]);
    if (adResps.some(isTokenExpiredError)) { out.tokenExpired = true; return out; }

    let [adAccJ, insTodayJ, ins7dJ, insMonthJ, campJ, badAdsJ, ins14dDailyJ, allAdsJ, campTodayInsJ, camp7dInsJ, campMonthInsJ] = adResps;
    if (campJ && campJ.error && !isTokenExpiredError(campJ)) {
      const fbCamp = await fetchMetaPaginated(`https://graph.facebook.com/v21.0/${encAct}/campaigns?effective_status=${campStatuses}&fields=id,name,objective,effective_status,daily_budget,lifetime_budget,start_time,stop_time&limit=50&access_token=${encMaster}`, 4);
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
      const fbAds = await fetchMetaPaginated(`https://graph.facebook.com/v21.0/${encAct}/ads?effective_status=${adStatuses}&fields=${adFieldsNoThumb}&limit=50&access_token=${encMaster}`, 4);
      if (isTokenExpiredError(fbAds)) { out.tokenExpired = true; return out; }
      if (fbAds && !fbAds.error) allAdsJ = fbAds;
    }

    if (!adAccJ.error || !insTodayJ.error || !campJ.error || !badAdsJ.error) {
      const prevGood = (rawAcc.fb_ads_report && typeof rawAcc.fb_ads_report === 'object') ? rawAcc.fb_ads_report : {};
      const sectionErrors = [];
      const adAccOk = Boolean(adAccJ && !adAccJ.error);
      const insTodayOk = Boolean(insTodayJ && !insTodayJ.error);
      const ins7dOk = Boolean(ins7dJ && !ins7dJ.error);
      const insMonthOk = Boolean(insMonthJ && !insMonthJ.error);
      const campOk = Boolean(campJ && !campJ.error);
      const badAdsOk = Boolean(badAdsJ && !badAdsJ.error);
      const allAdsOk = Boolean(allAdsJ && !allAdsJ.error);
      const dailyOk = Boolean(ins14dDailyJ && !ins14dDailyJ.error);
      const campInsTodayOk = Boolean(campTodayInsJ && !campTodayInsJ.error);
      const campIns7dOk = Boolean(camp7dInsJ && !camp7dInsJ.error);
      const campInsMonthOk = Boolean(campMonthInsJ && !campMonthInsJ.error);
      if (!adAccOk) sectionErrors.push('ad_account');
      if (!insTodayOk) sectionErrors.push('insights_today');
      if (!ins7dOk) sectionErrors.push('insights_7d');
      if (!insMonthOk) sectionErrors.push('insights_month');
      if (!campOk) sectionErrors.push('campaigns');
      if (!badAdsOk) sectionErrors.push('bad_ads');
      if (!allAdsOk) sectionErrors.push('all_ads');
      if (!dailyOk) sectionErrors.push('daily_15d');
      if (!campInsTodayOk) sectionErrors.push('camp_ins_today');
      if (!campIns7dOk) sectionErrors.push('camp_ins_7d');
      if (!campInsMonthOk) sectionErrors.push('camp_ins_month');
      const anyPagPartial = [
        ['campaigns', campJ], ['bad_ads', badAdsJ], ['all_ads', allAdsJ],
        ['camp_ins_today', campTodayInsJ], ['camp_ins_7d', camp7dInsJ], ['camp_ins_month', campMonthInsJ]
      ];
      anyPagPartial.forEach(([k, r]) => {
        if (r && (r.partialError || r.truncated) && !sectionErrors.includes(`${k}_truncated`)) sectionErrors.push(`${k}_truncated`);
      });
      const paginationTruncated = anyPagPartial.some(([, r]) => Boolean(r && (r.truncated || r.partialError)));
      const syncStatus = (sectionErrors.length || paginationTruncated) ? 'partial' : 'complete';
      const isTrunc = (r) => Boolean(r && (r.truncated || r.partialError));
      const campComplete = campOk && !isTrunc(campJ);
      const badAdsComplete = badAdsOk && !isTrunc(badAdsJ);
      const allAdsComplete = allAdsOk && !isTrunc(allAdsJ);
      const campInsTodayComplete = campInsTodayOk && !isTrunc(campTodayInsJ);
      const campIns7dComplete = campIns7dOk && !isTrunc(camp7dInsJ);
      const campInsMonthComplete = campInsMonthOk && !isTrunc(campMonthInsJ);
      const campaignsComplete = campComplete && campInsTodayComplete && campIns7dComplete && campInsMonthComplete && allAdsComplete;
      const alertsComplete = adAccOk && campComplete && badAdsComplete && campInsTodayComplete && campIns7dComplete;
      const prevCampById = {};
      (Array.isArray(prevGood.campaigns) ? prevGood.campaigns : []).forEach((pc) => { if (pc && pc.id) prevCampById[String(pc.id)] = pc; });

      const currency = (adAccOk && adAccJ.currency) ? sanitizeCurrency(adAccJ.currency) : sanitizeCurrency(prevGood.currency || 'EGP');
      const div = ZERO_DEC_CURRENCIES[currency] ? 1 : 100;
      const statusCode = (adAccOk && adAccJ.account_status) ? Number(adAccJ.account_status) : (Number(prevGood.accountStatusCode) || 1);
      const accountStatusAr = adAccOk ? mapAdAccountStatus(statusCode) : (prevGood.accountStatusAr || mapAdAccountStatus(statusCode));
      const disableReasonAr = adAccOk ? (adAccJ.disable_reason ? mapDisableReason(Number(adAccJ.disable_reason)) : '') : (prevGood.disableReasonAr || '');
      const metaBalance = adAccOk ? (adAccJ.balance ? Math.round((Number(adAccJ.balance) / div) * 100) / 100 : 0) : (Number(prevGood.metaBalance) || 0);
      const amountSpent = adAccOk ? (adAccJ.amount_spent ? Math.round((Number(adAccJ.amount_spent) / div) * 100) / 100 : 0) : (Number(prevGood.amountSpent) || 0);
      const spendCap = adAccOk ? (adAccJ.spend_cap ? Math.round((Number(adAccJ.spend_cap) / div) * 100) / 100 : 0) : (Number(prevGood.spendCap) || 0);
      const spendCapLeft = adAccOk ? (spendCap > 0 ? Math.max(0, Math.round((spendCap - amountSpent) * 100) / 100) : null) : (prevGood.spendCapLeft !== undefined ? prevGood.spendCapLeft : null);
      const isPrepayAccount = adAccOk ? ((adAccJ.is_prepay_account === true || adAccJ.is_prepay_account === false) ? adAccJ.is_prepay_account : null) : (prevGood.isPrepayAccount !== undefined ? prevGood.isPrepayAccount : null);
      const fundsInfo = (adAccOk && adAccJ.funding_source_details)
        ? parseFundingSourceFunds(adAccJ.funding_source_details, Boolean(isPrepayAccount), currency)
        : (adAccOk ? { fundsBalance: null, fundingDisplayString: '', fundingType: 0, hasBalanceKeyword: false } : { fundsBalance: (prevGood.fundsBalance !== undefined ? prevGood.fundsBalance : null), fundingDisplayString: prevGood.fundingDisplayString || '', fundingType: prevGood.fundingType || 0, hasBalanceKeyword: Boolean(prevGood.hasRealFunds) });
      const fundsBalance = fundsInfo.fundsBalance;

      const pToday = insTodayOk ? parseAccountSummaryInsight((insTodayJ.data && insTodayJ.data[0]) ? insTodayJ.data[0] : null) : ((prevGood.periods && prevGood.periods.today) || parseAccountSummaryInsight(null));
      const p7d = ins7dOk ? parseAccountSummaryInsight((ins7dJ.data && ins7dJ.data[0]) ? ins7dJ.data[0] : null) : ((prevGood.periods && prevGood.periods.last7d) || parseAccountSummaryInsight(null));
      const pMonth = insMonthOk ? parseAccountSummaryInsight((insMonthJ.data && insMonthJ.data[0]) ? insMonthJ.data[0] : null) : ((prevGood.periods && prevGood.periods.thisMonth) || parseAccountSummaryInsight(null));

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
      const yestRow = pastRows.find((r) => r.date === yestDate) || null;
      const prev7Rows = pastRows.length >= 14 ? pastRows.slice(-14, -7) : (pastRows.length > 7 ? pastRows.slice(0, pastRows.length - 7) : []);
      let prev7d = null;
      if (prev7Rows.length) {
        const pSp = Math.round(prev7Rows.reduce((accSum, x) => accSum + x.spend, 0) * 100) / 100;
        const pRe = prev7Rows.reduce((accSum, x) => accSum + x.reach, 0);
        const pCtr = Math.round((prev7Rows.reduce((accSum, x) => accSum + x.ctr, 0) / prev7Rows.length) * 100) / 100;
        prev7d = { spend: pSp, reach: pRe, ctr: pCtr };
      }
      const comparison = dailyOk ? ((yestRow || prev7d) ? { yesterday: yestRow, prev7d } : null) : (prevGood.comparison || null);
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
          const prevC = prevCampById[String(c.id)] || null;
          const cToday = (campInsTodayComplete || cTodayRow) ? parseCampaignInsight(cTodayRow, goalSpec) : ((prevC && prevC.today) || parseCampaignInsight(null, goalSpec));
          const c7d = (campIns7dComplete || c7dRow) ? parseCampaignInsight(c7dRow, goalSpec) : ((prevC && prevC.last7d) || parseCampaignInsight(null, goalSpec));
          const cMonth = (campInsMonthComplete || cMonthRow) ? parseCampaignInsight(cMonthRow, goalSpec) : ((prevC && prevC.thisMonth) || parseCampaignInsight(null, goalSpec));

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
          const endDate = minEndMs !== null ? isoToCairoDate(new Date(minEndMs).toISOString()) : '';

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
            (typeof fundsBalance === 'number' && !Number.isNaN(fundsBalance) && fundsBalance <= getFundsEmptyThreshold(currency))
          );
          const freshTodayMetrics = Boolean(campInsTodayOk && !(campTodayInsJ && (campTodayInsJ.truncated || campTodayInsJ.partialError)));
          const fresh7dMetrics = Boolean(campIns7dOk && !(camp7dInsJ && (camp7dInsJ.truncated || camp7dInsJ.partialError)));
          const silentStop = Boolean(freshTodayMetrics && adAccOk && !accountBlockedFromDelivery && !inRechargeGrace && cairo.hour >= 11 && eff === 'ACTIVE' && alreadyStarted && hasActiveAdSet && cToday.spend === 0);
          const zeroResultsBurn = Boolean(freshTodayMetrics && eff === 'ACTIVE' && !cToday.isAwareness && cToday.spend >= burnThreshold && cToday.results === 0);
          const fatigueFreq = (freshTodayMetrics && fresh7dMetrics)
            ? Math.max(Number(c7d.frequency) || 0, Number(cToday.frequency) || 0) : 0;
          const adFatigue = Boolean(freshTodayMetrics && fresh7dMetrics && eff === 'ACTIVE' && fatigueFreq >= 3.5);
          const cprSpikePct = (freshTodayMetrics && fresh7dMetrics && eff === 'ACTIVE' && !cToday.isAwareness && cToday.spend >= 20 && cToday.results >= 1 && c7d.results >= 3 && c7d.cpr > 0)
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
        if (fundsBalance <= getFundsEmptyThreshold(currency)) {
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

      const finalAlerts = mergeAlertsPreservingPrev(prevGood.alerts, alerts, alertsComplete);
      patch.fb_ad_spend_today = insTodayOk ? pToday.spend : (Number(rawAcc.fb_ad_spend_today) || 0);
      patch.fb_active_campaigns = campComplete ? activeCount : (Number(rawAcc.fb_active_campaigns) || 0);
      patch.fb_daily_budget = campComplete ? totalDailyBudget : (Number(rawAcc.fb_daily_budget) || 0);
      patch.fb_ad_issues_count = finalAlerts.length;
      patch.fb_ad_issues_text = finalAlerts.slice(0, 3).map((x) => x.text).join(' • ');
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
      if (campaignsComplete && Array.isArray(prevRep.campaigns) && prevRep.campaigns.length > 0 && Array.isArray(campaigns)) {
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
      const finalCampaigns = campaignsComplete ? campaigns
        : (Array.isArray(prevGood.campaigns) && prevGood.campaigns.length ? prevGood.campaigns : campaigns);
      const finalDailySeries = (ins14dDailyJ && !ins14dDailyJ.error) ? dailySeries : (Array.isArray(prevGood.dailySeries) ? prevGood.dailySeries : dailySeries);
      patch.fb_ads_report = {
        currency, accountStatusCode: statusCode, accountStatusAr, disableReasonAr,
        metaBalance, amountSpent, spendCap, spendCapLeft, isPrepayAccount,
        fundsBalance, hasRealFunds, fundingDisplayString: fundsInfo.fundingDisplayString, fundingType: fundsInfo.fundingType,
        totalDailyBudget: campComplete ? totalDailyBudget : (Number(prevGood.totalDailyBudget) || 0),
        totalLifetimeBudget: campComplete ? totalLifetimeBudget : (Number(prevGood.totalLifetimeBudget) || 0),
        pausedSpentCount: (campComplete && campInsMonthComplete) ? pausedSpentCount : (Number(prevGood.pausedSpentCount) || 0),
        periods: { today: pToday, last7d: p7d, thisMonth: pMonth },
        comparison, dailySeries: finalDailySeries,
        campaigns: finalCampaigns, alerts: finalAlerts, syncStatus, sectionErrors, paginationTruncated, syncedAt: `${cairo.date} ${cairo.time}`,
        _meta: (() => {
          const ymNow = String(cairo.date || '').slice(0, 7);
          const canWriteFullSnap = Boolean(insMonthOk && campComplete && campInsMonthComplete);
          const existingSnaps = Array.isArray(nextMeta.monthlySnapshots) ? nextMeta.monthlySnapshots : [];
          const prevCurSnap = existingSnaps.find((x) => x && x.ym === ymNow);
          const snapMonthRes = finalCampaigns.reduce((sumR, cc) => sumR + Number((cc.thisMonth && cc.thisMonth.results) || 0), 0);
          const canWritePartialSnap = Boolean(insMonthOk && (!prevCurSnap
            || (prevCurSnap.partial
              && Number(pMonth.spend || 0) >= Number(prevCurSnap.spend || 0)
              && snapMonthRes >= Number(prevCurSnap.results || 0))));
          if (ymNow && pMonth && (canWriteFullSnap || canWritePartialSnap)) {
            const snaps = existingSnaps.filter((x) => x && x.ym !== ymNow);
            const monthRes = snapMonthRes;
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
              partial: !canWriteFullSnap,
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

  if (out._materialMetaDirty) {
    const targetRep = patch.fb_ads_report || ((rawAcc.fb_ads_report && typeof rawAcc.fb_ads_report === 'object') ? { ...rawAcc.fb_ads_report } : {});
    const targetM = (targetRep._meta && typeof targetRep._meta === 'object') ? { ...targetRep._meta } : {};
    targetM.seenPostIds = out._mergedSeenPostIds || [];
    if (out._nextMaterialWatermarkMs) targetM.materialWatermarkMs = out._nextMaterialWatermarkMs;
    targetM.pendingMaterialPostIds = out._pendingMaterialPostIds || [];
    targetM.pendingMaterialDeduction = (out._pendingMaterialPostIds || []).length;
    if (out._materialBaselineAtMs) targetM.materialBaselineAtMs = out._materialBaselineAtMs;
    targetRep._meta = targetM;
    patch.fb_ads_report = targetRep;
  }
  if (patch.fb_ads_report) {
    try {
      const freshRows = await sbReq(`/rest/v1/accounts?id=eq.${encodeURIComponent(rawAcc.id)}&select=fb_ads_report`);
      const dbMeta = (Array.isArray(freshRows) && freshRows[0] && freshRows[0].fb_ads_report && freshRows[0].fb_ads_report._meta && typeof freshRows[0].fb_ads_report._meta === 'object')
        ? freshRows[0].fb_ads_report._meta : null;
      if (dbMeta) patch.fb_ads_report._meta = mergeFbAdsMeta(dbMeta, patch.fb_ads_report._meta || {});
    } catch (_) {}
  }

  if (Object.keys(patch).length > 0) {
    await updateAccountRow(rawAcc.id, patch);
  }

  const pubTodayNow = Boolean(patch.last_publish && patch.last_publish === cairo.date);
  const storyLiveNow = Boolean((patch.fb_live_stories_count && patch.fb_live_stories_count > 0) || (patch.ig_live_stories_count && patch.ig_live_stories_count > 0));
  if ((pubTodayNow || storyLiveNow) && rawAcc.user_id && name) {
    try {
      const yestStr = addDaysStr(cairo.date, -1);
      const openTasks = await sbReq(`/rest/v1/tasks?user_id=eq.${encodeURIComponent(rawAcc.user_id)}&account_name=eq.${encodeURIComponent(name)}&is_archived=eq.false&status=neq.${encodeURIComponent('تم')}&select=id,type,task_date`);
      const matchedIds = (Array.isArray(openTasks) ? openTasks : []).filter((t) => {
        const tdStr = t.task_date ? String(t.task_date).slice(0, 10) : '';
        if (!tdStr || tdStr > cairo.date || tdStr < yestStr) return false;
        return (pubTodayNow && t.type === 'نشر بوست') || (storyLiveNow && t.type === 'ستوريهات');
      }).map((t) => t.id);
      if (matchedIds.length) {
        const inClause = matchedIds.map((x) => encodeURIComponent(String(x))).join(',');
        await sbReq(`/rest/v1/tasks?id=in.(${inClause})`, {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: { status: 'تم' }
        });
      }
    } catch (e) {}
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
    console.warn(`⚠️ push_subscriptions query failed for ${shortUid(userId)}:`, maskIdsInText(err.message));
    return { sent: 0, skipped: 'table_error' };
  }
  if (!Array.isArray(subs) || !subs.length) return { sent: 0, skipped: 'no_subs' };

  let sent = 0;
  for (const s of subs) {
    if (!s || !s.endpoint || !s.p256dh || !s.auth || !isAllowedPushEndpoint(s.endpoint)) continue;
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
          console.log(`🧹 Cleaned expired push subscription ${shortUid(s.id)} (${status})`);
        } catch (_) {}
      } else {
        console.warn(`⚠️ Push send error (${status || 'net'}) for user ${shortUid(userId)}:`, maskIdsInText(err.message));
      }
    }
  }
  return { sent };
}

// ====== Digest Calculation (Matches App Logic 100%) ======
function buildDigestForUser(accountsRaw, tasksRaw, sideTasksRaw, settings, cairoDate) {
  const accounts = (accountsRaw || []).filter((raw) => !(raw && raw.fb_ads_report && raw.fb_ads_report._meta && raw.fb_ads_report._meta.isPaused)).map((raw) => {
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
      const hasFundsMeta = a.rep.fundsBalance !== null && a.rep.fundsBalance !== undefined && Number.isFinite(Number(a.rep.fundsBalance));
      if (hasFundsMeta) {
        const fv = Number(a.rep.fundsBalance);
        const dailyRef = Number(a.rep.totalDailyBudget || 0) > 0 ? Number(a.rep.totalDailyBudget) : a.dailySpend;
        if (fv <= getFundsEmptyThreshold(cur) || (dailyRef > 0 && fv <= dailyRef * 2)) {
          const alreadyMentioned = reasons.some((r) => String(r).includes('Funds'));
          if (!alreadyMentioned) reasons.push(`💰 رصيد Funds: ${fv.toLocaleString()} ${cur}`);
        }
      } else if (a.dailySpend > 0 && a.adDaysLeft !== null && a.adDaysLeft <= 2) {
        reasons.push(a.adDaysLeft <= 0 ? `💳 رصيد العميل خلص (0 ج.م)` : `💳 رصيد العميل يكفي ${a.adDaysLeft} يوم (${a.currentBal.toLocaleString()} ج.م)`);
      }
      if (reasons.length) {
        const isBalUrgent = hasFundsMeta ? (Number(a.rep.fundsBalance) <= getFundsEmptyThreshold(cur)) : (a.dailySpend > 0 && a.adDaysLeft <= 0);
        adIssues.push({ name: a.name, detail: reasons.join(' • '), urgent: a.alerts.some((x) => x.level === 'danger') || isBalUrgent });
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
          رسالة تلقائية الساعة 9:00 صباحاً (بتوقيت القاهرة) من نظام مدير السوشيال ميديا V14.3.3 — يمكنك إيقافها أو تغيير الإيميل من «⚙️ الإعدادات» داخل التطبيق.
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
    const err = new Error(`Brevo error (${res.status}): ${txt.slice(0, 220)}`);
    err.brevoHttpStatus = res.status; // Brevo answered: message was NOT accepted
    throw err;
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
  console.log(`⚡ SMM V14.3.3 Runner | MODE=${MODE} | Cairo=${cairo.date} ${cairo.time} (hour=${cairo.hour}) | FORCE_MORNING=${FORCE_MORNING}`);

  if (MODE === 'morning' && !isMorningWindowEligible(MODE, cairo.hour, FORCE_MORNING)) {
    console.log(`⏭️ Skipping morning run because Cairo hour is ${cairo.hour} (outside 9..13 recovery window).`);
    return;
  }

  const allSettings = await sbReq('/rest/v1/user_settings?select=*');
  if (!Array.isArray(allSettings) || !allSettings.length) {
    console.log('ℹ️ No user_settings rows found.');
    return;
  }

  const dayOfMonthGlobal = Number(String(cairo.date || '').slice(8, 10)) || 1;
  const needAuthEmails = isMorningWindowEligible(MODE, cairo.hour, FORCE_MORNING) || dayOfMonthGlobal <= 3;
  const authUsersMap = needAuthEmails ? await fetchAuthUsersMap() : {};

  for (const u of allSettings) {
    const uid = u.user_id;
    try {
      let hourlySyncedThisRun = false;
      let hourlyTokenExpired = false;
      if (MODE === 'hourly') {
        const res = await syncUserAccounts(u, cairo);
        if (!res.skipped) {
          hourlySyncedThisRun = true;
          hourlyTokenExpired = Boolean(res.tokenExpired);

        const prevAlertStore = (u.last_emergency_alerts && typeof u.last_emergency_alerts === 'object') ? u.last_emergency_alerts : {};
        const alertMeta = (prevAlertStore._meta && typeof prevAlertStore._meta === 'object') ? { ...prevAlertStore._meta } : {};
        const sentToday = Array.isArray(prevAlertStore[cairo.date]) ? prevAlertStore[cairo.date].slice() : [];
        const sentSet = new Set(sentToday);
        let alertsDirty = false;
        const alertMetaDirtyKeys = new Set();
        const markAlertMetaDirty = (k) => { alertMetaDirtyKeys.add(k); alertsDirty = true; };
        const refreshAlertStateFromDb = async () => {
          const curRow = await sbReq(`/rest/v1/user_settings?user_id=eq.${encodeURIComponent(uid)}&select=last_emergency_alerts`);
          const store = (Array.isArray(curRow) && curRow[0] && curRow[0].last_emergency_alerts && typeof curRow[0].last_emergency_alerts === 'object')
            ? curRow[0].last_emergency_alerts : null;
          if (store) {
            (Array.isArray(store[cairo.date]) ? store[cairo.date] : []).forEach((k) => {
              if (!sentSet.has(k)) { sentSet.add(k); sentToday.push(k); }
            });
            const dbMeta = (store._meta && typeof store._meta === 'object') ? store._meta : {};
            Object.keys(dbMeta).forEach((k) => {
              if (!alertMetaDirtyKeys.has(k)) alertMeta[k] = dbMeta[k];
            });
          }
          return store;
        };
        const saveAlertsStore = async () => {
          // Re-read and merge (all date keys + _meta) so concurrent runs /
          // frontend writes are not wiped. Throws on failure: callers that
          // claim before sending must not send if the claim was not saved.
          let latestObj = {};
          const curRow = await sbReq(`/rest/v1/user_settings?user_id=eq.${encodeURIComponent(uid)}&select=last_emergency_alerts`);
          if (Array.isArray(curRow) && curRow[0] && curRow[0].last_emergency_alerts && typeof curRow[0].last_emergency_alerts === 'object') {
            latestObj = curRow[0].last_emergency_alerts;
          }
          const payload = mergeAlertStores(latestObj,
            { [cairo.date]: sentToday.slice(), _meta: { ...alertMeta } },
            alertMetaDirtyKeys, cairo.date);
          await updateUserSettings(uid, { last_emergency_alerts: payload });
          sentToday.length = 0;
          (payload[cairo.date] || []).forEach((k) => sentToday.push(k));
          sentSet.clear();
          sentToday.forEach((k) => sentSet.add(k));
          if (payload._meta) Object.assign(alertMeta, payload._meta);
          alertMetaDirtyKeys.clear();
          alertsDirty = false;
          return payload;
        };
        // Claim-before-send for push alert keys: intent is persisted first, so
        // a later marker-save failure cannot cause a duplicate push next run
        // (the claim suppresses re-send). A claim older than 2h with no sent
        // marker is reclaimable (previous run likely crashed before sending).
        // Definitive non-send (sent=0) releases the claim for a later retry.
        const claimAlertKeys = async (keys) => {
          await refreshAlertStateFromDb();
          const claims = (alertMeta.alert_claims && typeof alertMeta.alert_claims === 'object') ? alertMeta.alert_claims : {};
          const todayClaims = (claims[cairo.date] && typeof claims[cairo.date] === 'object') ? claims[cairo.date] : {};
          const nowMsClaim = Date.now();
          const toClaim = (keys || []).filter((k) => {
            if (sentSet.has(k)) return false;
            const c = todayClaims[k];
            if (!c || c.state === 'released') return true;
            if (c.state === 'sent') return false;
            const atMs = Date.parse(c.at || '');
            return Number.isNaN(atMs) || (nowMsClaim - atMs) > 2 * 3600000;
          });
          if (!toClaim.length) return [];
          if (!alertMeta.alert_claims) alertMeta.alert_claims = {};
          if (!alertMeta.alert_claims[cairo.date]) alertMeta.alert_claims[cairo.date] = {};
          toClaim.forEach((k) => {
            alertMeta.alert_claims[cairo.date][k] = { state: 'claimed', at: new Date().toISOString() };
          });
          markAlertMetaDirty('alert_claims');
          await saveAlertsStore();
          return toClaim;
        };
        const settleAlertKeys = async (keys, sentOk) => {
          if (!keys || !keys.length) return;
          if (!alertMeta.alert_claims) alertMeta.alert_claims = {};
          if (!alertMeta.alert_claims[cairo.date]) alertMeta.alert_claims[cairo.date] = {};
          keys.forEach((k) => {
            alertMeta.alert_claims[cairo.date][k] = { state: sentOk ? 'sent' : 'released', at: new Date().toISOString() };
            if (sentOk && !sentSet.has(k)) { sentSet.add(k); sentToday.push(k); }
          });
          markAlertMetaDirty('alert_claims');
          try { await saveAlertsStore(); }
          catch (e) {
            // Claim already persisted: duplicate is suppressed even though
            // the sent marker could not be saved.
            console.warn(`⚠️ Alert marker save failed for user ${shortUid(uid)} (claim kept):`, maskIdsInText(e.message));
          }
        };

        if (res.tokenExpired) {
          console.warn(`⚠️ User ${shortUid(uid)}: Meta token expired.`);
          if (u.emergency_push_enabled !== false && !sentSet.has('token_expired')) {
            const claimedKeys = await claimAlertKeys(['token_expired']).catch(() => []);
            if (claimedKeys.length) {
            const pRes = await sendPushToUser(uid, {
              title: '⚠️ انتهت صلاحية توكن ميتا',
              body: 'المزامنة الساعية وقفت — افتح الإعدادات وجدّد Meta Access Token.',
              tag: 'smm-token-expired',
              target: 'settings',
              url: './?open=settings',
              requireInteraction: true
            });
            await settleAlertKeys(claimedKeys, pRes.sent > 0);
            }
          }
        } else {

        console.log(`✅ User ${shortUid(uid)}: synced ${res.synced} accounts (${res.emergencies.length} critical alerts).`);

        if (u.emergency_push_enabled !== false && alertMeta.token_saved_at && !sentSet.has('token_expiry_soon')) {
          const savedMs = Date.parse(`${String(alertMeta.token_saved_at).slice(0, 10)}T00:00:00Z`);
          const curMs = Date.parse(`${cairo.date}T00:00:00Z`);
          if (!Number.isNaN(savedMs) && !Number.isNaN(curMs)) {
            const ageDays = Math.floor((curMs - savedMs) / 86400000);
            if (ageDays >= 55) {
              const dLeft = Math.max(0, 60 - ageDays);
              const claimedKeys = await claimAlertKeys(['token_expiry_soon']).catch(() => []);
              if (claimedKeys.length) {
              const pRes = await sendPushToUser(uid, {
                title: '⏳ تنبيه تجديد Meta Access Token',
                body: dLeft > 0 ? `متبقي ${dLeft} يوم تقريباً على انتهاء التوكن — جدّده قبل توقف المزامنة.` : 'مرّ 60 يوم على التوكن — جدّده الآن من الإعدادات.',
                tag: 'smm-token-expiry-soon',
                target: 'settings',
                url: './?open=settings'
              });
              await settleAlertKeys(claimedKeys, pRes.sent > 0);
              }
            }
          }
        }

        const bgAiKey = ENV_GEMINI_API_KEY || String(alertMeta.gemini_api_key || '').trim();
        const bgAiModel = String(alertMeta.gemini_model || ENV_GEMINI_MODEL || DEFAULT_GEMINI_MODEL).trim();
        const bgAiEnabled = Boolean(bgAiKey && alertMeta.ai_background_enabled !== false);

        if (u.emergency_push_enabled !== false && res.emergencies.length) {
          const claimedKeys = await claimAlertKeys(
            res.emergencies.filter((em) => !sentSet.has(em.key)).map((em) => em.key)
          ).catch(() => []);
          const claimedKeySet = new Set(claimedKeys);
          const fresh = res.emergencies.filter((em) => claimedKeySet.has(em.key));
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
            await settleAlertKeys(claimedKeys, pRes.sent > 0);
            if (pRes.sent > 0) {
              console.log(`🔔 Sent emergency push to user ${shortUid(uid)} (${fresh.length} new alerts).`);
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
              markAlertMetaDirty('ai_daily_brief');
              console.log(`✨ Generated background AI Daily Brief for user ${shortUid(uid)}.`);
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
              console.log(`📦 Auto-archived ${oldIds.length} old completed tasks for user ${shortUid(uid)}.`);
            }
          } catch (e) {}
        }

        // V14.2.1: Background AI Slow-Decay Hunter at 9 PM Cairo (once per day)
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
                markAlertMetaDirty('ai_slow_decay');
                console.log(`📉 Generated background AI Slow-Decay report for user ${shortUid(uid)}.`);
                if (u.emergency_push_enabled !== false && !sentSet.has('slow_decay_push')) {
                  const firstLn = decTxt.split('\n').find((ln) => ln.trim().length > 4) || decTxt;
                  const claimedKeys = await claimAlertKeys(['slow_decay_push']).catch(() => []);
                  if (claimedKeys.length) {
                  const pRes = await sendPushToUser(uid, {
                    title: '📉 صائد التدهور البطيء (AI)',
                    body: firstLn.slice(0, 140),
                    tag: `smm-decay-${cairo.date}`,
                    target: 'decay',
                    url: './?open=decay'
                  });
                  await settleAlertKeys(claimedKeys, pRes.sent > 0);
                  }
                }
              }
            }
          } catch (e) {}
        }

                // V14.2.1: Monthly Auto-Backup JSON via Brevo (runs once per month on/after the 1st)
        const curYmBackup = String(cairo.date || '').slice(0, 7);
        const dayOfMonth = Number(String(cairo.date || '').slice(8, 10)) || 1;
        if (dayOfMonth <= 3 && curYmBackup && alertMeta.last_auto_backup_ym !== curYmBackup) {
          let backupClaimed = false;
          let backupEmailAttempted = false;
          try {
            // Backup contains full account data: ONLY a confirmed Auth email
            // (email_confirmed_at set). morning_email_to is unverified and is
            // never used for backup.
            const targetEmail = verifiedAuthEmail(authUsersMap, uid);
            const authRec = authEmailRecord(authUsersMap, uid);
            const prevBackupClaim = (alertMeta.backup_claim && typeof alertMeta.backup_claim === 'object') ? alertMeta.backup_claim : null;
            if (!targetEmail) {
              if (authRec.email) {
                console.warn(`⚠️ Auto-backup skipped for user ${shortUid(uid)}: Auth email ${maskEmailForLog(authRec.email)} is not confirmed yet.`);
              }
            } else if (prevBackupClaim && prevBackupClaim.ym === curYmBackup && prevBackupClaim.state !== 'released') {
              console.warn(`⚠️ Auto-backup for user ${shortUid(uid)} already claimed/sent for ${curYmBackup}; skipping to avoid duplicate.`);
            } else if (BREVO_API_KEY && BREVO_SENDER_EMAIL) {
              // Claim before fetching/sending: if the sent-marker save fails
              // after a successful email, the claim prevents a duplicate
              // full-backup email on the next run.
              alertMeta.backup_claim = { ym: curYmBackup, state: 'claimed', at: new Date().toISOString() };
              markAlertMetaDirty('backup_claim');
              await saveAlertsStore();
              backupClaimed = true;
              const [bkAccs, bkTasksActive, bkTasksArch, bkSide] = await Promise.all([
                sbFetchAllPaginated(`/rest/v1/accounts?user_id=eq.${encodeURIComponent(uid)}&select=*&order=created_at.asc,id.asc`),
                sbFetchAllPaginated(`/rest/v1/tasks?user_id=eq.${encodeURIComponent(uid)}&is_archived=eq.false&select=*&order=task_date.desc,id.asc`),
                sbFetchAllPaginated(`/rest/v1/tasks?user_id=eq.${encodeURIComponent(uid)}&is_archived=eq.true&select=*&order=archived_at.desc,id.asc`),
                sbFetchAllPaginated(`/rest/v1/side_tasks?user_id=eq.${encodeURIComponent(uid)}&select=*&order=created_at.desc,id.asc`)
              ]);
              const anyTruncated = Boolean(bkAccs.truncated || bkTasksActive.truncated || bkTasksArch.truncated || bkSide.truncated);
              if (anyTruncated) {
                console.warn(`⚠️ Auto-backup truncated for user ${shortUid(uid)} — NOT marking ${curYmBackup} as complete.`);
                alertMeta.backup_claim = { ym: curYmBackup, state: 'released', at: new Date().toISOString() };
                markAlertMetaDirty('backup_claim');
                await saveAlertsStore().catch(() => {});
                backupClaimed = false;
              } else {
                const bodyData = {
                  accounts: bkAccs.rows,
                  tasks: bkTasksActive.rows,
                  archivedTasks: bkTasksArch.rows,
                  sideTasks: bkSide.rows
                };
                const sha256Checksum = crypto.createHash('sha256').update(JSON.stringify(bodyData)).digest('hex');
                const backupObj = {
                  format: 'SMM_FULL_BACKUP',
                  schemaVersion: 1421,
                  appVersion: 'V14.3.3',
                  source: 'github_actions_auto_backup',
                  exportedAt: `${cairo.date} ${cairo.time}`,
                  manifest: {
                    createdAt: new Date().toISOString(),
                    formatVersion: '14.3.3',
                    truncated: false,
                    counts: {
                      accounts: bkAccs.rows.length,
                      tasks: bkTasksActive.rows.length,
                      archivedTasks: bkTasksArch.rows.length,
                      sideTasks: bkSide.rows.length
                    },
                    sha256Checksum
                  },
                  ...bodyData,
                  settings: {
                    burnThreshold: Number(u.burn_alert_threshold) || 50,
                    lastFbSync: u.last_fb_sync || '',
                    lastArchiveDate: u.last_archive_date || ''
                  }
                };
                const b64Json = Buffer.from(JSON.stringify(backupObj, null, 2), 'utf8').toString('base64');
                backupEmailAttempted = true;
                const bRes = await sendBrevoEmail(
                  targetEmail,
                  `💾 نسخة احتياطية شهرية تلقائية — Social Manager (${curYmBackup})`,
                  `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;padding:18px;background:#0b0c10;color:#f5f5f7;border-radius:14px;"><h2>💾 نسختك الاحتياطية الشهرية جاهزة (${curYmBackup})</h2><p>مرفق ملف JSON الكامل (${bkAccs.rows.length} حساب • ${bkTasksActive.rows.length} مهمة • ${bkTasksArch.rows.length} مؤرشفة • ${bkSide.rows.length} جانبية).<br/><small>SHA-256: ${sha256Checksum.slice(0, 16)}...</small></p></div>`,
                  `النسخة الاحتياطية الشهرية لـ Social Manager (${curYmBackup}) مرفقة كملف JSON.`,
                  [{ name: `social-manager-backup-${curYmBackup}.json`, content: b64Json }]
                );
                if (bRes.ok) {
                  alertMeta.last_auto_backup_ym = curYmBackup;
                  alertMeta.backup_claim = { ym: curYmBackup, state: 'sent', at: new Date().toISOString() };
                  markAlertMetaDirty('last_auto_backup_ym');
                  markAlertMetaDirty('backup_claim');
                  try { await saveAlertsStore(); }
                  catch (saveErr) {
                    console.warn(`⚠️ Auto-backup marker save failed for user ${shortUid(uid)} (claim kept, no duplicate):`, maskIdsInText(saveErr.message));
                  }
                  console.log(`💾 Sent monthly auto-backup JSON to ${maskEmailForLog(targetEmail)} (${curYmBackup}).`);
                } else {
                  alertMeta.backup_claim = { ym: curYmBackup, state: 'released', at: new Date().toISOString() };
                  markAlertMetaDirty('backup_claim');
                  await saveAlertsStore().catch(() => {});
                }
              }
            }
          } catch (e) {
            console.warn('⚠️ Auto-backup warning:', maskIdsInText(e.message));
            // Release the claim only when the email definitively was not
            // accepted (fetch failure, or Brevo HTTP error). Ambiguous
            // network failure after attempting keeps the claim.
            if (backupClaimed && (!backupEmailAttempted || e.brevoHttpStatus)) {
              alertMeta.backup_claim = { ym: curYmBackup, state: 'released', at: new Date().toISOString() };
              markAlertMetaDirty('backup_claim');
              await saveAlertsStore().catch(() => {});
            }
          }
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
            const claimedKeys = await claimAlertKeys(['eod_recap']).catch(() => []);
            if (claimedKeys.length) {
            const pRes = await sendPushToUser(uid, {
              title: `🌙 ملخص نهاية اليوم (${cairo.date})`,
              body: `مراجعة ${revCnt}/${accArr.length} • صرف ${totSpend.toLocaleString()} EGP • منجز ${doneToday} • مُرحّل ${openDue}`,
              tag: `smm-eod-${cairo.date}`,
              target: 'eod',
              url: './?open=eod'
            });
            await settleAlertKeys(claimedKeys, pRes.sent > 0);
            if (pRes.sent > 0) {
              console.log(`🌙 Sent EOD recap push to user ${shortUid(uid)}.`);
            }
            }
          } catch (e) {}
        }

        }
        if (alertsDirty) {
          await saveAlertsStore();
        }
        }
      }
      if (isMorningWindowEligible(MODE, cairo.hour, FORCE_MORNING)) {
        const wantsEmail = Boolean(u.morning_email_enabled);
        const wantsPush = u.morning_push_enabled !== false;
        if (!wantsEmail && !wantsPush) continue;

        // Re-read fresh markers before deciding (a concurrent run may have
        // already sent); the conditional claim below is the final authority.
        let freshMorningRow = null;
        try {
          const fRows = await sbReq(`/rest/v1/user_settings?user_id=eq.${encodeURIComponent(uid)}&select=last_morning_sent_date,last_morning_push_date,last_emergency_alerts`);
          if (Array.isArray(fRows) && fRows[0]) freshMorningRow = fRows[0];
        } catch (_) {}
        const sentDateSeen = freshMorningRow ? freshMorningRow.last_morning_sent_date : u.last_morning_sent_date;
        const pushDateSeen = freshMorningRow ? freshMorningRow.last_morning_push_date : u.last_morning_push_date;
        let needEmailNow = wantsEmail && (FORCE_MORNING || sentDateSeen !== cairo.date);
        let needPushNow = wantsPush && (FORCE_MORNING || pushDateSeen !== cairo.date);
        if (!needEmailNow && !needPushNow) {
          console.log(`⏭️ User ${shortUid(uid)}: morning digest already sent today (${cairo.date}).`);
          continue;
        }
        if (FORCE_MORNING) {
          console.log(`⚠️ FORCE_MORNING for user ${shortUid(uid)}: dedupe bypassed by explicit manual force.`);
        }

        let latestSettings = { ...u };
        if (hourlySyncedThisRun) {
          if (hourlyTokenExpired) latestSettings.fb_token_status = 'expired';
          else { latestSettings.fb_token_status = 'ok'; latestSettings.last_fb_sync = `${cairo.date} ${cairo.time}`; }
        } else if (u.fb_access_token && !wasSyncedRecently(u.last_fb_sync, cairo)) {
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

        // Morning claim-before-send: the per-channel date marker is written
        // FIRST via a conditional update (only if not already today), so a
        // marker-save failure can no longer cause a duplicate next run --
        // if the claim cannot be saved, we do not send at all. A definitive
        // non-send (Brevo HTTP error / not configured / push sent=0) releases
        // the marker for a later retry inside the window. An ambiguous
        // failure keeps the claim (no duplicate; FORCE_MORNING can resend).
        // Tradeoff: a crash between claim and send loses that channel today.
        const claimMorningChannel = async (column) => {
          const prevVal = column === 'last_morning_sent_date' ? sentDateSeen : pushDateSeen;
          const basePath = `/rest/v1/user_settings?user_id=eq.${encodeURIComponent(uid)}`;
          const path = FORCE_MORNING ? basePath
            : `${basePath}&or=(${column}.is.null,${column}.neq.${cairo.date})`;
          const rows = await sbReq(path, {
            method: 'PATCH',
            headers: { Prefer: 'return=representation' },
            body: { [column]: cairo.date, updated_at: new Date().toISOString() }
          });
          return { claimed: Array.isArray(rows) && rows.length > 0, prevVal: prevVal || null };
        };
        const releaseMorningChannel = async (column, prevVal) => {
          try {
            await sbReq(`/rest/v1/user_settings?user_id=eq.${encodeURIComponent(uid)}&${column}=eq.${cairo.date}`, {
              method: 'PATCH',
              headers: { Prefer: 'return=minimal' },
              body: { [column]: prevVal, updated_at: new Date().toISOString() }
            });
          } catch (_) {}
        };

        // AI brief + claim audit state live in last_emergency_alerts._meta;
        // every save re-reads and merges so concurrent alert updates survive.
        const freshAlertsObj = (freshMorningRow && freshMorningRow.last_emergency_alerts)
          ? freshMorningRow.last_emergency_alerts : u.last_emergency_alerts;
        const mAlertStore = (freshAlertsObj && typeof freshAlertsObj === 'object') ? { ...freshAlertsObj } : {};
        const mAlertMeta = (mAlertStore._meta && typeof mAlertStore._meta === 'object') ? { ...mAlertStore._meta } : {};
        const mDirtyKeys = new Set();
        const saveMorningMeta = async () => {
          let latestObj = {};
          const curRow = await sbReq(`/rest/v1/user_settings?user_id=eq.${encodeURIComponent(uid)}&select=last_emergency_alerts`);
          if (Array.isArray(curRow) && curRow[0] && curRow[0].last_emergency_alerts && typeof curRow[0].last_emergency_alerts === 'object') {
            latestObj = curRow[0].last_emergency_alerts;
          }
          const payload = mergeAlertStores(latestObj,
            { ...mAlertStore, _meta: { ...mAlertMeta } }, mDirtyKeys, cairo.date);
          await updateUserSettings(uid, { last_emergency_alerts: payload });
          Object.keys(mAlertStore).forEach((k) => delete mAlertStore[k]);
          Object.assign(mAlertStore, payload);
          if (payload._meta) Object.assign(mAlertMeta, payload._meta);
          mDirtyKeys.clear();
          return payload;
        };
        const setMorningClaimState = (channel, state) => {
          if (!mAlertMeta.morning_claims || typeof mAlertMeta.morning_claims !== 'object') mAlertMeta.morning_claims = {};
          if (!mAlertMeta.morning_claims[cairo.date]) mAlertMeta.morning_claims[cairo.date] = {};
          mAlertMeta.morning_claims[cairo.date][channel] = { state, at: new Date().toISOString() };
          mDirtyKeys.add('morning_claims');
        };

        const mAiKey = ENV_GEMINI_API_KEY || String(mAlertMeta.gemini_api_key || '').trim();
        const mAiModel = String(mAlertMeta.gemini_model || ENV_GEMINI_MODEL || DEFAULT_GEMINI_MODEL).trim();
        if (mAiKey && mAlertMeta.ai_background_enabled !== false) {
          const briefTxt = await generateBgExecutiveBrief(digest, mAiKey, mAiModel);
          if (briefTxt) {
            digest.aiBriefText = briefTxt;
            mAlertMeta.ai_daily_brief = { date: cairo.date, time: cairo.time, text: briefTxt };
            mDirtyKeys.add('ai_daily_brief');
            console.log(`✨ Generated 9AM AI Executive Brief for user ${shortUid(uid)}.`);
          }
        }

        if (needEmailNow) {
          // Prefer the confirmed Auth email (email_confirmed_at). The
          // free-form morning_email_to is unverified: it is only a fallback
          // when no confirmed Auth email exists, and is never used for backup.
          const verifiedEmail = verifiedAuthEmail(authUsersMap, uid);
          const alternateEmail = String(u.morning_email_to || '').trim();
          const targetEmail = verifiedEmail || alternateEmail;
          if (verifiedEmail && alternateEmail && alternateEmail.toLowerCase() !== verifiedEmail.toLowerCase()) {
            console.log(`ℹ️ Morning email for user ${shortUid(uid)}: using confirmed Auth email ${maskEmailForLog(verifiedEmail)} instead of unverified alternate ${maskEmailForLog(alternateEmail)}.`);
          }
          if (!targetEmail) {
            console.log(`ℹ️ Morning email skipped for user ${shortUid(uid)}: no confirmed Auth email and no alternate configured.`);
          } else {
            let claim = null;
            try { claim = await claimMorningChannel('last_morning_sent_date'); }
            catch (e) {
              console.warn(`⚠️ Morning email claim failed for user ${shortUid(uid)}; not sending to avoid duplicate:`, maskIdsInText(e.message));
            }
            if (claim && !claim.claimed) {
              console.log(`⏭️ User ${shortUid(uid)}: morning email already claimed/sent today.`);
            } else if (claim && claim.claimed) {
              setMorningClaimState('email', 'claimed');
              try {
                const emailObj = buildMorningEmailContent(digest);
                const eRes = await sendBrevoEmail(targetEmail, emailObj.subject, emailObj.htmlContent, emailObj.textContent);
                if (eRes.ok) {
                  setMorningClaimState('email', 'sent');
                  console.log(`📧 Sent 9AM Brevo email to ${maskEmailForLog(targetEmail)} (user ${shortUid(uid)}).`);
                } else {
                  setMorningClaimState('email', 'released');
                  await releaseMorningChannel('last_morning_sent_date', claim.prevVal);
                  console.log(`ℹ️ Brevo skipped for user ${shortUid(uid)}: ${eRes.skipped}`);
                }
              } catch (e) {
                if (e.brevoHttpStatus) {
                  setMorningClaimState('email', 'released');
                  await releaseMorningChannel('last_morning_sent_date', claim.prevVal);
                  console.warn(`⚠️ Morning email rejected by Brevo for user ${shortUid(uid)}; claim released:`, maskIdsInText(e.message));
                } else {
                  console.warn(`⚠️ Morning email outcome ambiguous for user ${shortUid(uid)}; claim kept to avoid duplicate:`, maskIdsInText(e.message));
                }
              }
            }
          }
        }

        if (needPushNow) {
          let claim = null;
          try { claim = await claimMorningChannel('last_morning_push_date'); }
          catch (e) {
            console.warn(`⚠️ Morning push claim failed for user ${shortUid(uid)}; not sending to avoid duplicate:`, maskIdsInText(e.message));
          }
          if (claim && !claim.claimed) {
            console.log(`⏭️ User ${shortUid(uid)}: morning push already claimed/sent today.`);
          } else if (claim && claim.claimed) {
            setMorningClaimState('push', 'claimed');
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
              setMorningClaimState('push', 'sent');
              console.log(`🔔 Sent 9AM Web Push to user ${shortUid(uid)} (${pRes.sent} device(s)).`);
            } else {
              setMorningClaimState('push', 'released');
              await releaseMorningChannel('last_morning_push_date', claim.prevVal);
              console.log(`ℹ️ Morning push not delivered for user ${shortUid(uid)} (${pRes.skipped || 'sent=0'}); claim released.`);
            }
          }
        }

        if (mDirtyKeys.size) {
          try { await saveMorningMeta(); }
          catch (e) {
            console.warn(`⚠️ Morning meta save failed for user ${shortUid(uid)} (channel markers already claimed):`, maskIdsInText(e.message));
          }
        }
      }
    } catch (err) {
      console.error(`❌ Error processing user ${shortUid(uid)}:`, maskIdsInText(err.message));
    }
    await sleep(300);
  }
}

if (process.env.SMM_DISABLE_AUTO_MAIN !== '1') {
  main().catch((err) => {
    console.error('❌ Fatal error:', maskIdsInText(err && err.message ? err.message : String(err)));
    process.exit(1);
  });
}
