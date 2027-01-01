// ============================================================================
// Supabase Edge Function Proxy Template — V14.2.1 (Optional Phase 3 — Gemini Text Only)
// تنبيه صريح: هذا القالب معطّل افتراضياً (EDGE_PROXY_URL = '')، ولا يُنصح بنشره
// لخدمة متعددة المستخدمين إلا بعد ربط Rate Limit وQuota بجدول قاعدة بيانات دائم.
// ============================================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const ALLOWED_MODELS = new Set(['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash']);
const MAX_BODY_BYTES = 128 * 1024;
const MAX_OUTPUT_TOKENS = 2048;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQ = 15;
const userHits = new Map<string, number[]>();

function corsHeaders(req: Request) {
  const allowedOrigin = Deno.env.get('ALLOWED_ORIGIN') || '';
  const reqOrigin = req.headers.get('Origin') || '';
  const origin = (allowedOrigin && reqOrigin === allowedOrigin) ? reqOrigin : (allowedOrigin || 'null');
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin'
  };
}

function checkRateLimit(uid: string): boolean {
  const now = Date.now();
  const arr = (userHits.get(uid) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (arr.length >= RATE_MAX_REQ) return false;
  arr.push(now);
  userHits.set(uid, arr);
  return true;
}

Deno.serve(async (req) => {
  const CORS = corsHeaders(req);
  const jsonRes = (obj: unknown, status = 200) => new Response(JSON.stringify(obj), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return jsonRes({ error: 'Method not allowed' }, 405);

  const cl = Number(req.headers.get('content-length') || 0);
  if (cl > MAX_BODY_BYTES) return jsonRes({ error: 'Payload too large' }, 413);

  try {
    const authHeader = req.headers.get('Authorization') || '';
    const sb = createClient(
      Deno.env.get('SUPABASE_URL') || '',
      Deno.env.get('SUPABASE_ANON_KEY') || '',
      { global: { headers: { Authorization: authHeader } } }
    );
    const { data: { user }, error: authErr } = await sb.auth.getUser();
    if (authErr || !user) return jsonRes({ error: 'Unauthorized' }, 401);
    if (!checkRateLimit(user.id)) return jsonRes({ error: 'Rate limit exceeded' }, 429);

    const url = new URL(req.url);
    if (url.searchParams.get('service') !== 'gemini') return jsonRes({ error: 'Unsupported service' }, 400);
    const model = String(url.searchParams.get('model') || 'gemini-2.5-flash').trim();
    if (!ALLOWED_MODELS.has(model)) return jsonRes({ error: 'Model not permitted' }, 400);

    const rawText = await req.text();
    if (new TextEncoder().encode(rawText).length > MAX_BODY_BYTES) return jsonRes({ error: 'Payload exceeds 128KB' }, 413);

    let bodyObj: Record<string, unknown>;
    try { bodyObj = JSON.parse(rawText); } catch { return jsonRes({ error: 'Invalid JSON body' }, 400); }
    if (bodyObj.tools || bodyObj.toolConfig || bodyObj.systemInstruction) {
      return jsonRes({ error: 'Disallowed fields in payload' }, 400);
    }
    const contents = Array.isArray(bodyObj.contents) ? bodyObj.contents : [];
    if (!contents.length || contents.length > 2) return jsonRes({ error: 'Invalid contents array' }, 400);
    for (const c of contents) {
      const parts = (c && typeof c === 'object' && Array.isArray((c as Record<string, unknown>).parts)) ? (c as Record<string, unknown>).parts as Array<Record<string, unknown>> : [];
      if (!parts.length || parts.length > 4) return jsonRes({ error: 'Too many parts' }, 400);
      for (const p of parts) {
        if (p.fileData || p.functionCall || p.functionResponse) return jsonRes({ error: 'Disallowed part type' }, 400);
      }
    }
    const genCfg = (bodyObj.generationConfig && typeof bodyObj.generationConfig === 'object') ? bodyObj.generationConfig as Record<string, unknown> : {};
    genCfg.maxOutputTokens = Math.min(MAX_OUTPUT_TOKENS, Math.max(64, Number(genCfg.maxOutputTokens) || 1200));
    const sanitizedPayload = JSON.stringify({ contents, generationConfig: genCfg });

    const apiKey = Deno.env.get('GEMINI_API_KEY') || '';
    if (!apiKey) return jsonRes({ error: 'Service misconfigured' }, 503);

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 25_000);
    try {
      const upstream = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: sanitizedPayload,
        signal: ctrl.signal
      });
      const txt = await upstream.text();
      if (!upstream.ok) return jsonRes({ error: 'Upstream AI request failed', status: upstream.status }, upstream.status >= 500 ? 502 : upstream.status);
      return new Response(txt, { status: 200, headers: { ...CORS, 'Content-Type': 'application/json' } });
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return jsonRes({ error: 'Internal proxy error' }, 500);
  }
});
