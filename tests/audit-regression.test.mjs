// ============================================================================
// Social Manager V14.2.2 — Behavioral Security & Regression Test Suite
// التشغيل: npm test   (node --test tests/audit-regression.test.mjs)
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';

const readRel = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const coreCode = readRel('../js/core.js');
const metaCode = readRel('../js/meta.js');
const syncCode = readRel('../scripts/sync-and-notify.mjs');
const sqlCode = readRel('../database/supabase_full_schema.sql');
const swCode = readRel('../sw.js');
const aiCode = readRel('../js/ai.js');
const uiCode = readRel('../js/ui.js');
const indexCode = readRel('../index.html');
const configCode = readRel('../config.js');
const readmeCode = readRel('../README.md');
const pkg = JSON.parse(readRel('../package.json'));
const manifest = JSON.parse(readRel('../manifest.json'));
// ملفات JS المحمّلة فعليًا من index.html (بنفس ترتيب التحميل) لفحص الـ handlers المولّدة
const jsFiles = [...indexCode.matchAll(/<script\s+src="(js\/[\w.-]+\.js)(?:\?[^"]*)?"/g)].map(m => m[1]);
const jsSources = jsFiles.map(f => [f, readRel('../' + f)]);

function extractFn(src, name) {
  const idx = src.indexOf(`function ${name}(`);
  assert.ok(idx >= 0, `Function ${name} not found`);
  let i = src.indexOf('{', idx);
  let depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(idx, i + 1); }
  }
  throw new Error(`Unclosed function ${name}`);
}

const coreSb = { URL, Intl, console, RegExp, Number, String, Math, Array, Object, Boolean, Date, Set, Map, isFinite, parseFloat, APP_DATA: { today: '2026-12-31' } };
vm.runInNewContext([
  'const FUNDS_EMPTY_THRESHOLD = 20;',
  'const BUSINESS_TIMEZONE = "Africa/Cairo";',
  extractFn(coreCode, 'getLocalToday'),
  extractFn(coreCode, 'addDaysClient'),
  extractFn(coreCode, 'sanitizeCurrency'),
  extractFn(coreCode, 'getFundsEmptyThreshold'),
  extractFn(coreCode, 'sanitizeExternalUrl'),
  extractFn(coreCode, 'isSafeMetaGraphUrl'),
  extractFn(coreCode, 'normalizeFundsDigits'),
  extractFn(coreCode, 'parseFundsNumberToken'),
  extractFn(coreCode, 'parseFundingSourceFunds'),
  extractFn(coreCode, 'esc'),
  extractFn(metaCode, 'parseIsoMs'),
  extractFn(metaCode, 'tsToLocalDate'),
  extractFn(metaCode, 'isoToLocalDate'),
  extractFn(metaCode, 'isPublishedReelItem'),
  extractFn(metaCode, 'collectVerifiedPostItems'),
  extractFn(metaCode, 'pickLatestPostDate'),
  extractFn(metaCode, 'computeMaterialDeductionFromPosts')
].join('\n'), coreSb);

const syncSb = { URL, Intl, console, RegExp, Number, String, Math, Array, Object, Boolean, Date, Set, Map, isFinite, parseFloat };
vm.runInNewContext([
  "const ALLOWED_PUSH_HOSTS = ['fcm.googleapis.com','android.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com'];",
  extractFn(syncCode, 'isAllowedPushEndpoint'),
  extractFn(syncCode, 'isMorningWindowEligible'),
  extractFn(syncCode, 'addDaysStr'),
  extractFn(syncCode, 'sanitizeCurrency'),
  extractFn(syncCode, 'getFundsEmptyThreshold'),
  extractFn(syncCode, 'normalizeFundsDigits'),
  extractFn(syncCode, 'parseFundsNumberToken'),
  extractFn(syncCode, 'parseFundingSourceFunds'),
  extractFn(syncCode, 'computeMaterialDeductionFromPosts')
].join('\n'), syncSb);

const FUNDS_CORPUS = [
  ['Available balance EGP 1,500.00', { display_string: 'Available balance EGP 1,500.00' }, true, 'EGP', 1500],
  ['Trailing comma', { display_string: 'Funds available: EGP 1,500.00, expires soon' }, true, 'EGP', 1500],
  ['Arabic digits', { display_string: 'رصيد متاح ١٬٥٠٠٫٥٠ ج.م' }, true, 'EGP', 1500.5],
  ['Negative after currency', { display_string: 'Available balance EGP -50' }, true, 'EGP', -50],
  ['Negative before currency', { display_string: 'Available balance -EGP 500' }, true, 'EGP', -500],
  ['Unicode minus', { display_string: 'Available balance EGP \u221275.50' }, true, 'EGP', -75.5],
  ['Accounting parens', { display_string: 'Available balance (EGP 250)' }, true, 'EGP', -250],
  ['EU format EUR', { display_string: 'Balance: 1.500,50 EUR' }, true, 'EUR', 1500.5],
  ['Space thousands', { display_string: 'Balance: 2 450.75 EGP' }, true, 'EGP', 2450.75],
  ['Single dot decimal rule', { display_string: 'Available balance EGP 1.500' }, true, 'EGP', 1.5],
  ['Visa card only -> null', { display_string: 'Visa ending in 1234' }, false, 'EGP', null],
  ['Pure Prepaid Card Limit -> null', { display_string: 'Prepaid Card Limit 5000 EGP' }, true, 'EGP', null],
  ['Arabic spending limit -> null', { display_string: 'حد الصرف 5000 ج.م' }, true, 'EGP', null],
  ['Balance + threshold -> 500', { display_string: 'Available balance EGP 500, threshold EGP 20' }, true, 'EGP', 500],
  ['Balance + card limit -> 500', { display_string: 'Available balance EGP 500, card limit EGP 5000' }, true, 'EGP', 500],
  ['Balance 0 + coupon -> 0', { display_string: 'Available balance: EGP 0.00 (Coupon: EGP 500)' }, true, 'EGP', 0],
  ['available_balance null falls through', { available_balance: null, display_string: 'Available balance EGP 750.00' }, true, 'EGP', 750],
  ['available_balance boolean true ignored', { available_balance: true, display_string: 'Available balance EGP 420' }, true, 'EGP', 420],
  ['generic balance ignored when not prepay', { balance: 999, display_string: 'Visa ending in 1234' }, false, 'EGP', null],
  ['foreign currency mismatch -> null', { display_string: 'Available balance USD 100' }, true, 'EGP', null]
];

test('P1-1: Frontend & Backend Funds Parser 20-case behavioral parity', () => {
  for (const [label, details, isPrepay, cur, expected] of FUNDS_CORPUS) {
    assert.equal(coreSb.parseFundingSourceFunds(details, isPrepay, cur).fundsBalance, expected, `core.js failed: ${label}`);
    assert.equal(syncSb.parseFundingSourceFunds(details, isPrepay, cur).fundsBalance, expected, `sync.mjs failed: ${label}`);
  }
});

test('P0-3: Same-day multiple posts deduct accurately & remain idempotent on re-sync', () => {
  const day = '2026-12-31';
  const t0 = Date.parse('2026-12-30T20:00:00Z');
  const p1 = { id: 'post_1', ms: Date.parse('2026-12-31T10:00:00Z'), date: day };
  const p2 = { id: 'post_2', ms: Date.parse('2026-12-31T12:00:00Z'), date: day };
  const p3 = { id: 'post_3', ms: Date.parse('2026-12-31T15:00:00Z'), date: day };

  const r1 = coreSb.computeMaterialDeductionFromPosts([p1], ['post_old'], t0, '2026-12-30', 10);
  assert.equal(r1.deductCount, 1);
  assert.equal(r1.nextMaterial, 9);
  assert.ok(r1.mergedSeenIds.includes('post_1'));

  const r2 = coreSb.computeMaterialDeductionFromPosts([p1, p2, p3], r1.mergedSeenIds, r1.nextWatermarkMs, day, r1.nextMaterial);
  assert.equal(r2.deductCount, 2);
  assert.equal(r2.nextMaterial, 7);

  const r3 = coreSb.computeMaterialDeductionFromPosts([p1, p2, p3], r2.mergedSeenIds, r2.nextWatermarkMs, day, r2.nextMaterial);
  assert.equal(r3.deductCount, 0);
  assert.equal(r3.nextMaterial, 7);

  // حالة الرصيد صفر ثم إعادة التعبئة مغطاة في اختبار V14.2.2 المخصص أدناه:
  // المنشور غير المدفوع لا يجوز أن يُحفظ كأنه مدفوع (كان هذا هو فقد V14.2.1).
});

test('P0-1: Morning window accepts 9..13 recovery hours and rejects 8/14 unless forced', () => {
  assert.equal(syncSb.isMorningWindowEligible('hourly', 8, false), false);
  assert.equal(syncSb.isMorningWindowEligible('hourly', 9, false), true);
  assert.equal(syncSb.isMorningWindowEligible('hourly', 10, false), true);
  assert.equal(syncSb.isMorningWindowEligible('hourly', 11, false), true);
  assert.equal(syncSb.isMorningWindowEligible('morning', 11, false), true);
  assert.equal(syncSb.isMorningWindowEligible('morning', 14, false), false);
  assert.equal(syncSb.isMorningWindowEligible('morning', 14, true), true);
});

test('P1-8: Push endpoint allowlist permits known web push services and blocks localhost/arbitrary hosts', () => {
  assert.equal(syncSb.isAllowedPushEndpoint('https://fcm.googleapis.com/fcm/send/abc'), true);
  assert.equal(syncSb.isAllowedPushEndpoint('https://web.push.apple.com/Q123'), true);
  assert.equal(syncSb.isAllowedPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/xyz'), true);
  assert.equal(syncSb.isAllowedPushEndpoint('https://127.0.0.1/hook'), false);
  assert.equal(syncSb.isAllowedPushEndpoint('https://169.254.169.254/latest/meta-data'), false);
  assert.equal(syncSb.isAllowedPushEndpoint('https://evil.example.com/push'), false);
  assert.equal(syncSb.isAllowedPushEndpoint('http://fcm.googleapis.com/fcm/send/abc'), false);
});

test('P1-5 & H6: Date math parity and URL sanitization', () => {
  assert.equal(coreSb.addDaysClient('2026-12-01', 1.6), syncSb.addDaysStr('2026-12-01', 1.6));
  assert.equal(coreSb.sanitizeCurrency('<script>'), 'EGP');
  assert.equal(coreSb.sanitizeExternalUrl('javascript:alert(1)'), '');
  assert.equal(coreSb.sanitizeExternalUrl('https://drive.google.com/drive/folders/abc'), 'https://drive.google.com/drive/folders/abc');
});

test('P0-1, P0-4, P0-5: Critical contract guarantees in SQL, SW, UI & Script', () => {
  assert.ok(!aiCode.includes('?key=') && !syncCode.includes('?key='), 'No Gemini API key in URL query');
  assert.ok(sqlCode.includes('REVOKE ALL ON FUNCTION public.get_shared_dashboard(text) FROM PUBLIC'), 'Function EXECUTE revoked from PUBLIC');
  assert.ok(sqlCode.includes('public.smm_sanitize_period'), 'Share RPC uses inner periods allowlist');
  assert.ok(sqlCode.includes('public.smm_sanitize_daily_series'), 'Share RPC uses inner dailySeries allowlist');
  assert.ok(sqlCode.includes('chk_push_endpoint_allowlist_v1421'), 'Push endpoint allowlist constraint present');
  assert.ok(!uiCode.includes('await upsertSettings({ share_token: token })'), 'No plaintext share fallback');
  assert.ok(syncCode.includes('isMorningWindowEligible'), 'Unified morning window helper active');
  assert.ok(syncCode.includes('sha256Checksum'), 'Auto-backup includes manifest SHA-256 checksum');
  assert.ok(swCode.includes('icon-maskable-192.png'), 'SW precaches dedicated maskable icons');
});

// ============================================================================
// V14.2.2 — Regression tests for the V14.2.1 re-audit
// ============================================================================

// --- helpers: تعريفات الدوال ونداءات inline handlers ---
function definedNames(src) {
  const names = new Set();
  const patterns = [
    /(?:^|[^\w$])(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/g,
    /(?:window|globalThis)\.([A-Za-z_$][\w$]*)\s*=/g,
    /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:function\b|\()/g,
    /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?[A-Za-z_$][\w$]*\s*=>/g,
    /(?:^|[;\n{}]\s*)([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?function\b/gm
  ];
  for (const re of patterns) for (const m of src.matchAll(re)) names.add(m[1]);
  return names;
}

const NON_HANDLER_CALLS = new Set([
  'if', 'for', 'while', 'switch', 'catch', 'return', 'typeof', 'function',
  'alert', 'confirm', 'prompt', 'parseInt', 'parseFloat', 'Number', 'String',
  'Boolean', 'encodeURIComponent', 'decodeURIComponent', 'setTimeout', 'setInterval'
]);

function inlineHandlerCalls(src) {
  const calls = new Map();
  const attrRe = /\bon[a-z]+\s*=\s*(\\?"|\\?')/gi;
  for (const m of src.matchAll(attrRe)) {
    const quote = m[1].slice(-1);
    const start = m.index + m[0].length;
    const end = src.indexOf(quote, start);
    if (end < 0) continue;
    const body = src.slice(start, end);
    for (const c of body.matchAll(/(?<![\w$.])([A-Za-z_$][\w$]*)\s*\(/g)) {
      if (!NON_HANDLER_CALLS.has(c[1])) calls.set(c[1], (calls.get(c[1]) || 0) + 1);
    }
  }
  return calls;
}

test('V14.2.2 Regression: critical functions deleted in V14.2.1 are defined in core.js', () => {
  const critical = [
    'switchTab', 'normalizeTask', 'setTodaySubTab', 'setTasksHubTab',
    'toggleAddTaskCard', 'toggleReview', 'confirmResetReviews',
    'showAppError', 'clearAppError', 'copyAppError'
  ];
  const coreDefs = definedNames(coreCode);
  const missing = critical.filter(name => !coreDefs.has(name));
  assert.deepEqual(missing, [], `Critical functions missing from js/core.js: ${missing.join(', ')}`);
});

test('V14.2.2 Regression: every inline handler in index.html and generated JS is defined somewhere', () => {
  assert.ok(jsFiles.length >= 8, `Expected app JS files loaded from index.html, got: ${jsFiles.join(', ')}`);
  const allDefs = new Set();
  for (const [, src] of jsSources) for (const n of definedNames(src)) allDefs.add(n);
  for (const n of definedNames(indexCode)) allDefs.add(n);

  const missing = new Map();
  const collect = (label, src) => {
    for (const [name, count] of inlineHandlerCalls(src)) {
      if (!allDefs.has(name)) missing.set(name, `${label} x${count}`);
    }
  };
  collect('index.html', indexCode);
  for (const [file, src] of jsSources) collect(file, src);

  assert.deepEqual(
    [...missing.entries()].map(([n, where]) => `${n} (${where})`),
    [],
    'Inline handlers with no definition (would throw ReferenceError at runtime)'
  );
});

// --- Material: insufficient balance / refill / idempotency (behavioral) ---
function unpaidIdsOf(result, postIds) {
  const out = new Set();
  const collect = (v) => {
    if (Array.isArray(v)) v.forEach(collect);
    else if (v && typeof v === 'object') Object.values(v).forEach(collect);
    else if (postIds.includes(String(v))) out.add(String(v));
  };
  for (const [key, value] of Object.entries(result || {})) {
    if (/pending|unpaid|deferred/i.test(key)) collect(value);
  }
  return [...out];
}

function assertMaterialInsufficientContract(compute, label) {
  const day = '2026-12-31';
  const t0 = Date.parse('2026-12-30T20:00:00Z');
  const posts = [
    { id: 'post_1', ms: Date.parse('2026-12-31T10:00:00Z'), date: day },
    { id: 'post_2', ms: Date.parse('2026-12-31T12:00:00Z'), date: day },
    { id: 'post_3', ms: Date.parse('2026-12-31T15:00:00Z'), date: day }
  ];
  const ids = posts.map(p => p.id);

  // رصيد 1 وثلاثة منشورات جديدة: يُخصم 1 فقط، والباقي لا يضيع
  const r1 = compute(posts, ['post_old'], t0, '2026-12-30', 1);
  assert.equal(r1.deductCount, 1, `${label}: partial deduction must deduct available balance`);
  assert.equal(r1.nextMaterial, 0, `${label}: balance must reach zero, not negative`);
  const unpaid = unpaidIdsOf(r1, ids);
  const seenNew = ids.filter(id => (r1.mergedSeenIds || []).includes(id));
  assert.ok(
    unpaid.length === 2 || seenNew.length <= 1,
    `${label}: unpaid posts must be tracked as pending/unpaid or left out of mergedSeenIds ` +
    `(seenNew=${seenNew.join(',') || 'none'}, unpaid=${unpaid.join(',') || 'none'})`
  );

  // بعد إعادة التعبئة يُخصم الباقي (2) — إما مباشرة عبر seen/watermark،
  // أو عبر إعادة تشغيل الـ pending/unpaid ids التي يتتبعها التنفيذ
  let r2 = compute(posts, r1.mergedSeenIds, r1.nextWatermarkMs, day, 10);
  if (r2.deductCount !== 2 && unpaid.length === 2) {
    r2 = compute(
      posts.filter(p => unpaid.includes(p.id)),
      (r1.mergedSeenIds || []).filter(id => !unpaid.includes(id)),
      t0, day, 10
    );
  }
  assert.equal(r2.deductCount, 2, `${label}: after refill the remaining 2 posts must be deducted`);
  assert.equal(r2.nextMaterial, 8, `${label}: refill deduction must debit exactly the remainder`);

  // إعادة المزامنة بعد اكتمال الخصم: لا خصم مكرر
  const seenAfter = [...new Set([...(r1.mergedSeenIds || []), ...(r2.mergedSeenIds || [])])];
  const wmAfter = Math.max(Number(r1.nextWatermarkMs) || 0, Number(r2.nextWatermarkMs) || 0);
  const r3 = compute(posts, seenAfter, wmAfter, day, r2.nextMaterial);
  assert.equal(r3.deductCount, 0, `${label}: re-sync after full deduction must be idempotent`);
  assert.equal(r3.nextMaterial, 8, `${label}: idempotent re-sync must not change balance`);

  // رصيد صفر ثم إعادة تعبئة: المنشور الواحد يُخصم بعد التعبئة لا قبلها ولا يضيع
  const rz = compute([posts[0]], [], t0, '2026-12-30', 0);
  assert.equal(rz.deductCount, 0, `${label}: zero balance must not deduct`);
  const rzUnpaid = unpaidIdsOf(rz, ids);
  assert.ok(
    rzUnpaid.includes('post_1') || !(rz.mergedSeenIds || []).includes('post_1'),
    `${label}: zero-balance post must be pending/unpaid or left unseen, not saved as paid`
  );
  let rz2 = compute([posts[0]], rz.mergedSeenIds, rz.nextWatermarkMs, day, 5);
  if (rz2.deductCount !== 1 && rzUnpaid.includes('post_1')) {
    rz2 = compute([posts[0]], (rz.mergedSeenIds || []).filter(id => id !== 'post_1'), t0, day, 5);
  }
  assert.equal(rz2.deductCount, 1, `${label}: after refill from zero the pending post must be deducted`);
  assert.equal(rz2.nextMaterial, 4, `${label}: refill-from-zero deduction amount`);
}

test('V14.2.2 P0-3: Material insufficient balance does not lose unpaid posts (meta.js)', () => {
  assertMaterialInsufficientContract(coreSb.computeMaterialDeductionFromPosts, 'meta.js');
});

test('V14.2.2 P0-3: Material insufficient balance does not lose unpaid posts (sync script parity)', () => {
  assertMaterialInsufficientContract(syncSb.computeMaterialDeductionFromPosts, 'sync-and-notify.mjs');
});

test('V14.2.2 P0-3 contract: unpaid material posts are tracked (pending/unpaid/deferred) or left unseen in both implementations', () => {
  const trackingRe = /(pending|unpaid|deferred)[A-Za-z]*(post|material)|(post|material)[A-Za-z]*(pending|unpaid|deferred)/i;
  const day = '2026-12-31';
  const posts = [
    { id: 'post_1', ms: Date.parse('2026-12-31T10:00:00Z'), date: day },
    { id: 'post_2', ms: Date.parse('2026-12-31T12:00:00Z'), date: day }
  ];
  for (const [label, compute, src] of [
    ['meta.js', coreSb.computeMaterialDeductionFromPosts, metaCode],
    ['sync-and-notify.mjs', syncSb.computeMaterialDeductionFromPosts, syncCode]
  ]) {
    const r = compute(posts, [], Date.parse('2026-12-30T20:00:00Z'), '2026-12-30', 1);
    const seenNew = posts.filter(p => (r.mergedSeenIds || []).includes(p.id)).length;
    assert.ok(
      trackingRe.test(src) || seenNew <= 1,
      `${label}: expected pending/unpaid/deferred material tracking or unpaid ids left out of mergedSeenIds`
    );
  }
});

// --- SQL: dailySeries cap, helper revokes, safe VALIDATE ---
test('V14.2.2 P0-4 SQL: dailySeries is capped and helper EXECUTE is revoked while RPC grants remain', () => {
  const sanitizeStart = sqlCode.indexOf('CREATE OR REPLACE FUNCTION public.smm_sanitize_daily_series');
  assert.ok(sanitizeStart >= 0, 'smm_sanitize_daily_series must exist');
  const sanitizeBody = sqlCode.slice(sanitizeStart, sqlCode.indexOf('$$;', sanitizeStart));
  assert.match(sanitizeBody, /LIMIT\s+(90|180)\b/, 'dailySeries sanitize must cap element count (90/180)');
  assert.match(sanitizeBody, /WITH ORDINALITY/i, 'dailySeries cap must keep the most recent elements by ordinality');
  assert.match(sanitizeBody, /ORDER BY\s+\w+\.ord/i, 'dailySeries output must preserve chronological order');

  // helpers: لا تنفيذ مباشر من PUBLIC/anon، وsanitize/trigger أيضًا لا من authenticated
  for (const fn of [
    'public.smm_sanitize_period(jsonb)',
    'public.smm_sanitize_daily_series(jsonb)',
    'public.smm_set_updated_at()'
  ]) {
    assert.ok(
      sqlCode.includes(`REVOKE ALL ON FUNCTION ${fn} FROM PUBLIC, anon, authenticated`),
      `${fn} EXECUTE must be revoked from PUBLIC, anon, authenticated`
    );
  }
  for (const fn of ['public.smm_safe_numeric(text, numeric)', 'public.smm_safe_int(text, integer)']) {
    assert.ok(
      sqlCode.includes(`REVOKE ALL ON FUNCTION ${fn} FROM PUBLIC, anon`),
      `${fn} EXECUTE must be revoked from PUBLIC and anon`
    );
    // import_workspace_replace (SECURITY INVOKER) تحتاجها لـ authenticated
    assert.ok(
      sqlCode.includes(`GRANT EXECUTE ON FUNCTION ${fn} TO authenticated`),
      `${fn} must stay executable by authenticated for the SECURITY INVOKER import RPC`
    );
  }

  // RPCs: إعادة ضبط ثم منح المقصود فقط (المشاركة تبقى تعمل لـ anon بالتوكن)
  assert.ok(sqlCode.includes('REVOKE ALL ON FUNCTION public.get_shared_dashboard(text) FROM PUBLIC, anon, authenticated'));
  assert.ok(sqlCode.includes('GRANT EXECUTE ON FUNCTION public.get_shared_dashboard(text) TO anon, authenticated'));
  assert.ok(sqlCode.includes('GRANT EXECUTE ON FUNCTION public.create_share_link(integer, text) TO authenticated'));
  assert.ok(sqlCode.includes('GRANT EXECUTE ON FUNCTION public.revoke_share_links() TO authenticated'));
  assert.ok(sqlCode.includes('GRANT EXECUTE ON FUNCTION public.merge_account_meta(uuid, jsonb, text[]) TO authenticated'));
  assert.ok(sqlCode.includes('GRANT EXECUTE ON FUNCTION public.import_workspace_replace(jsonb, jsonb, jsonb) TO authenticated'));
  assert.match(sqlCode, /get_shared_dashboard[\s\S]*?SECURITY DEFINER/, 'share RPC stays SECURITY DEFINER so revoked helpers still work inside it');
});

test('V14.2.2 P0-4 SQL: legacy NOT VALID constraints get a safe VALIDATE attempt that cannot fail the migration', () => {
  for (const con of [
    'chk_accounts_nonneg_v1421', 'chk_side_tasks_title_v1421', 'chk_user_settings_v1421',
    'chk_push_endpoint_allowlist_v1421', 'chk_share_links_scope_v1421'
  ]) {
    assert.ok(sqlCode.includes(con), `constraint ${con} must be present`);
    assert.ok((sqlCode.match(new RegExp(con, 'g')) || []).length >= 2,
      `constraint ${con} must appear in both creation and VALIDATE attempt`);
  }
  assert.match(sqlCode, /VALIDATE CONSTRAINT/, 'migration must attempt VALIDATE CONSTRAINT');
  assert.match(sqlCode, /EXCEPTION WHEN others THEN[\s\S]*?RAISE WARNING/,
    'VALIDATE failure on legacy rows must be caught and warned, not fail the whole migration');
});

// --- الشكل محفوظ: CSS لم يتغير بايتًا واحدًا ---
test('V14.2.2: css/app.css is byte-identical to the audited V14.2.1 stylesheet', () => {
  const css = fs.readFileSync(new URL('../css/app.css', import.meta.url));
  const hash = crypto.createHash('sha256').update(css).digest('hex');
  assert.equal(hash, 'aa59c350dcdc85972a0a6e14514d1d890d189815e412e2d3262ce66d8b07d194',
    'css/app.css changed — layout/tabs must stay identical in V14.2.2');
});

// --- استعادة لغة تصميم Apple (V14.3.2) ---
test('V14.3.2: Apple Design Edition restored (OLED Dark #0A84FF + Apple Light #F2F2F7/#007AFF)', () => {
  const appCss = readRel('../css/app.css');
  assert.ok(appCss.includes('--accent: #0A84FF;'), 'Dark mode Apple Blue #0A84FF must be present');
  assert.ok(appCss.includes('--bg: #F2F2F7;') && appCss.includes('--accent: #007AFF;'), 'Apple Light Mode #F2F2F7 & #007AFF must be present');
  assert.ok(indexCode.includes('family=Inter:wght@400;500;600;700;800'), 'Inter + Cairo Apple typography must be loaded');
  assert.ok(!indexCode.includes('design-system.css') && !indexCode.includes('design-system.js'), 'Teal design-system override must not be loaded');
  assert.ok(!swCode.includes('design-system.css') && !swCode.includes('design-system.js'), 'SW must not precache removed design-system override');
  for (const tab of ['today', 'content', 'ads', 'accounts', 'settings']) {
    assert.ok(indexCode.includes(`id="tab-${tab}"`) && indexCode.includes(`data-tab="${tab}"`), `tab ${tab} must exist`);
  }
});

// --- اتساق الإصدار 14.3.2 ---
test('V14.3.2: version is consistent across package, manifest, UI, cache, config and README', () => {
  assert.equal(pkg.version, '14.3.2');
  assert.match(manifest.description, /V14\.3\.2/);
  assert.match(indexCode, /<title>[^<]*V14\.3\.2<\/title>/);
  assert.ok(indexCode.includes('css/app.css?v=14.3.2'), 'index cache-bust must be 14.3.2');
  assert.ok(swCode.includes("const CACHE_NAME = 'smm-pwa-v14-3-2'"), 'SW cache name must be v14-3-2');
  assert.ok(swCode.includes('./css/app.css?v=14.3.2'), 'SW precache asset versions must be 14.3.2');
  assert.match(configCode, /V14\.3\.2/);
  assert.match(readmeCode, /V14\.3\.2/);
  for (const [label, src] of [
    ['index.html', indexCode], ['sw.js', swCode], ['config.js', configCode]
  ]) {
    assert.ok(!src.includes('14.3.1') && !src.includes('14.2.2'), `${label} must not carry stale version strings`);
  }
});
