-- ============================================================================
-- Social Manager V14.2.2 — Hardened Full Supabase Database Schema (Idempotent)
-- شغّل هذا الملف بالكامل في: Supabase Dashboard -> SQL Editor -> Run
-- آمن على قاعدة بيانات جديدة أو لترقية قاعدة بيانات قائمة
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 0. دوال التحويل الآمن من JSONB (تمنع تعطل الـ RPC عند وجود قيم نصية تالفة)
CREATE OR REPLACE FUNCTION public.smm_safe_numeric(p_val text, p_default numeric DEFAULT 0)
RETURNS numeric LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $$
BEGIN
  IF p_val IS NULL OR trim(p_val) = '' THEN RETURN p_default; END IF;
  RETURN trim(p_val)::numeric;
EXCEPTION WHEN others THEN
  RETURN p_default;
END;
$$;

CREATE OR REPLACE FUNCTION public.smm_safe_int(p_val text, p_default integer DEFAULT 0)
RETURNS integer LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $$
BEGIN
  IF p_val IS NULL OR trim(p_val) = '' THEN RETURN p_default; END IF;
  RETURN round(trim(p_val)::numeric)::integer;
EXCEPTION WHEN others THEN
  RETURN p_default;
END;
$$;

-- 1. جدول الحسابات (accounts)
CREATE TABLE IF NOT EXISTS public.accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  page_id text DEFAULT '',
  ad_account_id text DEFAULT '',
  profile_pic text DEFAULT '',
  rate_days numeric DEFAULT 1,
  last_publish date,
  stories_status text DEFAULT '',
  story_scheduled_until date,
  shooting_status text DEFAULT '',
  material_left integer DEFAULT 0,
  money_for_me numeric DEFAULT 0,
  money_on_me numeric DEFAULT 0,
  ad_balance numeric DEFAULT 0,
  daily_ad_spend numeric DEFAULT 0,
  ad_balance_date date,
  notes text DEFAULT '',
  fb_followers integer DEFAULT 0,
  fb_live_stories_count integer,
  fb_story_checked_at text DEFAULT '',
  scheduled_posts_count integer DEFAULT 0,
  scheduled_until date,
  last_post_likes integer DEFAULT 0,
  last_post_comments integer DEFAULT 0,
  last_post_shares integer DEFAULT 0,
  ig_id text DEFAULT '',
  ig_username text DEFAULT '',
  ig_followers integer DEFAULT 0,
  ig_live_stories_count integer,
  ig_last_publish date,
  fb_ad_spend_today numeric DEFAULT 0,
  fb_active_campaigns integer DEFAULT 0,
  fb_daily_budget numeric DEFAULT 0,
  fb_ad_issues_count integer DEFAULT 0,
  fb_ad_issues_text text DEFAULT '',
  fb_ads_report jsonb DEFAULT '{}'::jsonb,
  last_review_at text DEFAULT '',
  track_posts boolean NOT NULL DEFAULT true,
  track_stories boolean NOT NULL DEFAULT true,
  track_ads boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS page_id text DEFAULT '';
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS ad_account_id text DEFAULT '';
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS profile_pic text DEFAULT '';
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS rate_days numeric DEFAULT 1;
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS last_publish date;
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS stories_status text DEFAULT '';
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS story_scheduled_until date;
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS shooting_status text DEFAULT '';
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS material_left integer DEFAULT 0;
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS money_for_me numeric DEFAULT 0;
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS money_on_me numeric DEFAULT 0;
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS ad_balance numeric DEFAULT 0;
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS daily_ad_spend numeric DEFAULT 0;
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS ad_balance_date date;
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS notes text DEFAULT '';
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS fb_followers integer DEFAULT 0;
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS fb_live_stories_count integer;
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS fb_story_checked_at text DEFAULT '';
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS scheduled_posts_count integer DEFAULT 0;
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS scheduled_until date;
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS last_post_likes integer DEFAULT 0;
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS last_post_comments integer DEFAULT 0;
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS last_post_shares integer DEFAULT 0;
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS ig_id text DEFAULT '';
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS ig_username text DEFAULT '';
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS ig_followers integer DEFAULT 0;
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS ig_live_stories_count integer;
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS ig_last_publish date;
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS fb_ad_spend_today numeric DEFAULT 0;
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS fb_active_campaigns integer DEFAULT 0;
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS fb_daily_budget numeric DEFAULT 0;
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS fb_ad_issues_count integer DEFAULT 0;
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS fb_ad_issues_text text DEFAULT '';
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS fb_ads_report jsonb DEFAULT '{}'::jsonb;
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS last_review_at text DEFAULT '';
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS track_posts boolean NOT NULL DEFAULT true;
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS track_stories boolean NOT NULL DEFAULT true;
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS track_ads boolean NOT NULL DEFAULT true;
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_accounts_user_id ON public.accounts(user_id);

-- 2. جدول المهام (tasks)
CREATE TABLE IF NOT EXISTS public.tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  account_id uuid REFERENCES public.accounts(id) ON DELETE SET NULL,
  client_op_id text,
  task_date date NOT NULL DEFAULT CURRENT_DATE,
  account_name text NOT NULL DEFAULT '',
  type text NOT NULL DEFAULT 'متابعة',
  other_type text DEFAULT '',
  details text DEFAULT '',
  priority text DEFAULT 'متوسط',
  status text DEFAULT 'جديد',
  is_archived boolean NOT NULL DEFAULT false,
  archived_at date,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS account_id uuid REFERENCES public.accounts(id) ON DELETE SET NULL;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS client_op_id text;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS other_type text DEFAULT '';
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS priority text DEFAULT 'متوسط';
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS status text DEFAULT 'جديد';
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS is_archived boolean NOT NULL DEFAULT false;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS archived_at date;

CREATE INDEX IF NOT EXISTS idx_tasks_user_archived ON public.tasks(user_id, is_archived, task_date DESC);
CREATE INDEX IF NOT EXISTS idx_tasks_account_id ON public.tasks(account_id) WHERE account_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_tasks_user_client_op_uniq ON public.tasks(user_id, client_op_id) WHERE client_op_id IS NOT NULL AND client_op_id <> '';

-- 3. جدول المهام الجانبية (side_tasks)
CREATE TABLE IF NOT EXISTS public.side_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  client_op_id text,
  title text NOT NULL,
  due_date date NOT NULL DEFAULT CURRENT_DATE,
  is_starred boolean NOT NULL DEFAULT false,
  is_done boolean NOT NULL DEFAULT false,
  completed_at date,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.side_tasks ADD COLUMN IF NOT EXISTS client_op_id text;
ALTER TABLE public.side_tasks ADD COLUMN IF NOT EXISTS due_date date NOT NULL DEFAULT CURRENT_DATE;
ALTER TABLE public.side_tasks ADD COLUMN IF NOT EXISTS is_starred boolean NOT NULL DEFAULT false;
ALTER TABLE public.side_tasks ADD COLUMN IF NOT EXISTS is_done boolean NOT NULL DEFAULT false;
ALTER TABLE public.side_tasks ADD COLUMN IF NOT EXISTS completed_at date;

CREATE INDEX IF NOT EXISTS idx_side_tasks_user_id ON public.side_tasks(user_id, is_done, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_side_tasks_user_client_op_uniq ON public.side_tasks(user_id, client_op_id) WHERE client_op_id IS NOT NULL AND client_op_id <> '';

-- 4. جدول الإعدادات (user_settings)
CREATE TABLE IF NOT EXISTS public.user_settings (
  user_id uuid PRIMARY KEY DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  fb_access_token text DEFAULT '',
  fb_token_status text DEFAULT '',
  last_fb_sync text DEFAULT '',
  last_sync_error text DEFAULT '',
  last_archive_date text DEFAULT '',
  share_token text DEFAULT '',
  burn_alert_threshold numeric DEFAULT 50,
  morning_email_enabled boolean DEFAULT false,
  morning_email_to text DEFAULT '',
  morning_push_enabled boolean DEFAULT true,
  emergency_push_enabled boolean DEFAULT true,
  last_morning_sent_date text DEFAULT '',
  last_morning_push_date text DEFAULT '',
  last_emergency_alerts jsonb DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_settings ADD COLUMN IF NOT EXISTS fb_access_token text DEFAULT '';
ALTER TABLE public.user_settings ADD COLUMN IF NOT EXISTS fb_token_status text DEFAULT '';
ALTER TABLE public.user_settings ADD COLUMN IF NOT EXISTS last_fb_sync text DEFAULT '';
ALTER TABLE public.user_settings ADD COLUMN IF NOT EXISTS last_sync_error text DEFAULT '';
ALTER TABLE public.user_settings ADD COLUMN IF NOT EXISTS last_archive_date text DEFAULT '';
ALTER TABLE public.user_settings ADD COLUMN IF NOT EXISTS share_token text DEFAULT '';
ALTER TABLE public.user_settings ADD COLUMN IF NOT EXISTS burn_alert_threshold numeric DEFAULT 50;
ALTER TABLE public.user_settings ADD COLUMN IF NOT EXISTS morning_email_enabled boolean DEFAULT false;
ALTER TABLE public.user_settings ADD COLUMN IF NOT EXISTS morning_email_to text DEFAULT '';
ALTER TABLE public.user_settings ADD COLUMN IF NOT EXISTS morning_push_enabled boolean DEFAULT true;
ALTER TABLE public.user_settings ADD COLUMN IF NOT EXISTS emergency_push_enabled boolean DEFAULT true;
ALTER TABLE public.user_settings ADD COLUMN IF NOT EXISTS last_morning_sent_date text DEFAULT '';
ALTER TABLE public.user_settings ADD COLUMN IF NOT EXISTS last_morning_push_date text DEFAULT '';
ALTER TABLE public.user_settings ADD COLUMN IF NOT EXISTS last_emergency_alerts jsonb DEFAULT '{}'::jsonb;
ALTER TABLE public.user_settings ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

UPDATE public.user_settings SET share_token = '' WHERE share_token IS NOT NULL AND share_token <> '';

-- 5. جدول اشتراكات إشعارات الأجهزة (push_subscriptions)
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint text NOT NULL,
  p256dh text NOT NULL DEFAULT '',
  auth text NOT NULL DEFAULT '',
  device_label text DEFAULT '',
  user_agent text DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT push_subscriptions_user_endpoint_unique UNIQUE (user_id, endpoint)
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user_id ON public.push_subscriptions(user_id);

-- 6. جدول روابط المشاركة المشفّرة (share_links — H2 / P0-4)
CREATE TABLE IF NOT EXISTS public.share_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  scope text NOT NULL DEFAULT 'dashboard',
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_share_links_user_id ON public.share_links(user_id);

-- 7. ترحيل قيود الجداول القائمة والجديدة بأمان
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_accounts_nonneg_v1421') THEN
    ALTER TABLE public.accounts ADD CONSTRAINT chk_accounts_nonneg_v1421
      CHECK (length(trim(name)) > 0 AND length(name) <= 180 AND rate_days > 0 AND material_left >= 0 AND ad_balance >= 0 AND daily_ad_spend >= 0) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_side_tasks_title_v1421') THEN
    ALTER TABLE public.side_tasks ADD CONSTRAINT chk_side_tasks_title_v1421
      CHECK (length(trim(title)) > 0 AND length(title) <= 500) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_user_settings_v1421') THEN
    ALTER TABLE public.user_settings ADD CONSTRAINT chk_user_settings_v1421
      CHECK (burn_alert_threshold > 0 AND COALESCE(share_token, '') = '') NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_push_endpoint_allowlist_v1421') THEN
    ALTER TABLE public.push_subscriptions ADD CONSTRAINT chk_push_endpoint_allowlist_v1421
      CHECK (
        length(endpoint) <= 2048
        AND endpoint ~ '^https://(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com|[a-z0-9-]+\.push\.services\.mozilla\.com)/'
      ) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_share_links_scope_v1421') THEN
    ALTER TABLE public.share_links ADD CONSTRAINT chk_share_links_scope_v1421
      CHECK (scope IN ('dashboard', 'content', 'ads')) NOT VALID;
  END IF;
END;
$$;

-- 7b. V14.2.2: محاولة VALIDATE للقيود القديمة (NOT VALID) بطريقة آمنة.
-- كل قيد يُحاول التحقق منه على حدة: إن نجح أصبح مُتحققًا منه بالكامل، وإن فشل
-- بسبب صفوف قديمة مخالفة يُسجَّل WARNING واضح ويبقى القيد NOT VALID (ومع ذلك
-- يظل مُلزمًا لأي إدخال/تحديث جديد) دون إفشال بقية الترحيل. أصلح الصفوف
-- المخالفة ثم أعد تشغيل هذا الملف لإتمام التحقق. راجع مخرجات SQL Editor بحثًا
-- عن WARNING بعد التشغيل؛ وجودها يعني أن التحقق لم يكتمل بعد.
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT * FROM (VALUES
      ('accounts', 'chk_accounts_nonneg_v1421'),
      ('side_tasks', 'chk_side_tasks_title_v1421'),
      ('user_settings', 'chk_user_settings_v1421'),
      ('push_subscriptions', 'chk_push_endpoint_allowlist_v1421'),
      ('share_links', 'chk_share_links_scope_v1421')
    ) AS t(tbl, con)
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint c
      JOIN pg_class rel ON rel.oid = c.conrelid
      JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
      WHERE nsp.nspname = 'public' AND rel.relname = r.tbl AND c.conname = r.con
    ) THEN
      RAISE WARNING 'V14.2.2: constraint % on public.% not found; skipping VALIDATE', r.con, r.tbl;
      CONTINUE;
    END IF;
    BEGIN
      EXECUTE format('ALTER TABLE public.%I VALIDATE CONSTRAINT %I', r.tbl, r.con);
      RAISE NOTICE 'V14.2.2: constraint % on public.% validated', r.con, r.tbl;
    EXCEPTION WHEN others THEN
      RAISE WARNING 'V14.2.2: constraint % on public.% could NOT be validated (legacy rows violate it); it remains NOT VALID but is still enforced for new/updated rows. Fix the legacy rows, then re-run this file. Error: %', r.con, r.tbl, SQLERRM;
    END;
  END LOOP;
END;
$$;

-- 8. Triggers
CREATE OR REPLACE FUNCTION public.smm_set_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END;
$$;

DROP TRIGGER IF EXISTS trg_accounts_updated_at ON public.accounts;
CREATE TRIGGER trg_accounts_updated_at BEFORE UPDATE ON public.accounts FOR EACH ROW EXECUTE FUNCTION public.smm_set_updated_at();
DROP TRIGGER IF EXISTS trg_user_settings_updated_at ON public.user_settings;
CREATE TRIGGER trg_user_settings_updated_at BEFORE UPDATE ON public.user_settings FOR EACH ROW EXECUTE FUNCTION public.smm_set_updated_at();
DROP TRIGGER IF EXISTS trg_push_subs_updated_at ON public.push_subscriptions;
CREATE TRIGGER trg_push_subs_updated_at BEFORE UPDATE ON public.push_subscriptions FOR EACH ROW EXECUTE FUNCTION public.smm_set_updated_at();

-- 9. P0 & P0-4 — تنظيف السياسات وسحب الصلاحيات الزائدة
DO $$
DECLARE pol record;
BEGIN
  FOR pol IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('accounts', 'tasks', 'side_tasks', 'user_settings', 'push_subscriptions', 'share_links')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', pol.policyname, pol.schemaname, pol.tablename);
  END LOOP;
END;
$$;

ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.side_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.share_links ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.accounts, public.tasks, public.side_tasks, public.user_settings, public.push_subscriptions, public.share_links FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.accounts, public.tasks, public.side_tasks, public.user_settings, public.push_subscriptions TO authenticated;
GRANT SELECT, DELETE ON public.share_links TO authenticated;

CREATE POLICY "accounts_owner_all" ON public.accounts FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "tasks_owner_all" ON public.tasks FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "side_tasks_owner_all" ON public.side_tasks FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "user_settings_owner_all" ON public.user_settings FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "push_subscriptions_owner_all" ON public.push_subscriptions FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "share_links_owner_read" ON public.share_links FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "share_links_owner_delete" ON public.share_links FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- 10. Share Link RPCs
CREATE OR REPLACE FUNCTION public.create_share_link(p_days integer DEFAULT 30, p_scope text DEFAULT 'dashboard')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_raw text;
  v_hash text;
  v_exp timestamptz;
  v_scope text := lower(trim(COALESCE(p_scope, 'dashboard')));
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('ok', false, 'message', 'يجب تسجيل الدخول أولاً'); END IF;
  IF v_scope NOT IN ('dashboard', 'content', 'ads') THEN v_scope := 'dashboard'; END IF;
  v_raw := encode(gen_random_bytes(24), 'hex');
  v_hash := encode(digest(v_raw, 'sha256'), 'hex');
  v_exp := now() + make_interval(days => GREATEST(1, LEAST(90, COALESCE(p_days, 30))));

  UPDATE public.share_links SET revoked_at = now() WHERE user_id = v_uid AND revoked_at IS NULL;
  INSERT INTO public.share_links (user_id, token_hash, scope, expires_at) VALUES (v_uid, v_hash, v_scope, v_exp);

  RETURN jsonb_build_object('ok', true, 'token', v_raw, 'scope', v_scope, 'expires_at', v_exp);
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_share_links()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('ok', false, 'message', 'غير مصرّح'); END IF;
  UPDATE public.share_links SET revoked_at = now() WHERE user_id = v_uid AND revoked_at IS NULL;
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- 11. Share Allowlist Helpers & get_shared_dashboard
CREATE OR REPLACE FUNCTION public.smm_sanitize_period(p_obj jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $$
BEGIN
  IF p_obj IS NULL OR jsonb_typeof(p_obj) <> 'object' THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'spend', public.smm_safe_numeric(p_obj->>'spend', 0),
    'reach', public.smm_safe_int(p_obj->>'reach', 0),
    'impressions', public.smm_safe_int(p_obj->>'impressions', 0),
    'ctr', public.smm_safe_numeric(p_obj->>'ctr', 0),
    'cpm', public.smm_safe_numeric(p_obj->>'cpm', 0)
  );
END;
$$;

-- V14.2.2: حد أقصى لطول dailySeries في مخرجات المشاركة: أحدث 90 عنصرًا فقط
-- (بترتيبها الزمني الأصلي)، حتى لا يتضخم رد الـ RPC بلا حد مهما كبرت البيانات
-- المخزنة. العناصر غير الـ object تُستبعد قبل أخذ الأحدث.
CREATE OR REPLACE FUNCTION public.smm_sanitize_daily_series(p_arr jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $$
BEGIN
  IF p_arr IS NULL OR jsonb_typeof(p_arr) <> 'array' THEN RETURN '[]'::jsonb; END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'date', left(COALESCE(recent.el->>'date', ''), 10),
        'spend', public.smm_safe_numeric(recent.el->>'spend', 0),
        'reach', public.smm_safe_int(recent.el->>'reach', 0),
        'ctr', public.smm_safe_numeric(recent.el->>'ctr', 0)
      ) ORDER BY recent.ord
    )
    FROM (
      SELECT el, ord
      FROM jsonb_array_elements(p_arr) WITH ORDINALITY AS t(el, ord)
      WHERE jsonb_typeof(el) = 'object'
      ORDER BY ord DESC
      LIMIT 90
    ) AS recent
  ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_shared_dashboard(p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  v_user_id uuid;
  v_scope text := 'dashboard';
  v_last_sync text := '';
  v_accounts jsonb := '[]'::jsonb;
  v_tasks jsonb := '[]'::jsonb;
  v_clean text := trim(COALESCE(p_token, ''));
  v_hash text;
BEGIN
  IF length(v_clean) < 32 THEN RETURN jsonb_build_object('ok', false, 'message', 'رابط مشاركة غير صالح'); END IF;
  v_hash := encode(digest(v_clean, 'sha256'), 'hex');

  SELECT sl.user_id, sl.scope INTO v_user_id, v_scope
  FROM public.share_links sl
  WHERE sl.token_hash = v_hash
    AND sl.revoked_at IS NULL
    AND sl.expires_at > now()
  LIMIT 1;

  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'message', 'الرابط غير صالح أو منتهي الصلاحية');
  END IF;

  SELECT COALESCE(last_fb_sync, '') INTO v_last_sync FROM public.user_settings WHERE user_id = v_user_id LIMIT 1;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', a.id,
      'name', a.name,
      'page_id', '',
      'ad_account_id', '',
      'profile_pic', a.profile_pic,
      'rate_days', CASE WHEN v_scope IN ('dashboard', 'content') THEN a.rate_days ELSE 0 END,
      'last_publish', CASE WHEN v_scope IN ('dashboard', 'content') THEN a.last_publish ELSE null END,
      'stories_status', CASE WHEN v_scope IN ('dashboard', 'content') THEN a.stories_status ELSE '' END,
      'story_scheduled_until', CASE WHEN v_scope IN ('dashboard', 'content') THEN a.story_scheduled_until ELSE null END,
      'shooting_status', CASE WHEN v_scope IN ('dashboard', 'content') THEN a.shooting_status ELSE '' END,
      'material_left', CASE WHEN v_scope IN ('dashboard', 'content') THEN a.material_left ELSE 0 END,
      'money_for_me', 0,
      'money_on_me', 0,
      'ad_balance', 0,
      'daily_ad_spend', 0,
      'ad_balance_date', null,
      'notes', '',
      'fb_followers', CASE WHEN v_scope IN ('dashboard', 'content') THEN a.fb_followers ELSE 0 END,
      'fb_live_stories_count', CASE WHEN v_scope IN ('dashboard', 'content') THEN a.fb_live_stories_count ELSE null END,
      'fb_story_checked_at', CASE WHEN v_scope IN ('dashboard', 'content') THEN a.fb_story_checked_at ELSE '' END,
      'scheduled_posts_count', CASE WHEN v_scope IN ('dashboard', 'content') THEN a.scheduled_posts_count ELSE 0 END,
      'scheduled_until', CASE WHEN v_scope IN ('dashboard', 'content') THEN a.scheduled_until ELSE null END,
      'last_post_likes', CASE WHEN v_scope IN ('dashboard', 'content') THEN a.last_post_likes ELSE 0 END,
      'last_post_comments', CASE WHEN v_scope IN ('dashboard', 'content') THEN a.last_post_comments ELSE 0 END,
      'last_post_shares', CASE WHEN v_scope IN ('dashboard', 'content') THEN a.last_post_shares ELSE 0 END,
      'ig_id', '',
      'ig_username', CASE WHEN v_scope IN ('dashboard', 'content') THEN a.ig_username ELSE '' END,
      'ig_followers', CASE WHEN v_scope IN ('dashboard', 'content') THEN a.ig_followers ELSE 0 END,
      'ig_live_stories_count', CASE WHEN v_scope IN ('dashboard', 'content') THEN a.ig_live_stories_count ELSE null END,
      'ig_last_publish', CASE WHEN v_scope IN ('dashboard', 'content') THEN a.ig_last_publish ELSE null END,
      'fb_ad_spend_today', CASE WHEN v_scope IN ('dashboard', 'ads') THEN a.fb_ad_spend_today ELSE 0 END,
      'fb_active_campaigns', CASE WHEN v_scope IN ('dashboard', 'ads') THEN a.fb_active_campaigns ELSE 0 END,
      'fb_daily_budget', CASE WHEN v_scope IN ('dashboard', 'ads') THEN a.fb_daily_budget ELSE 0 END,
      'fb_ad_issues_count', 0,
      'fb_ad_issues_text', '',
      'fb_ads_report', CASE
        WHEN v_scope IN ('dashboard', 'ads') AND a.fb_ads_report IS NOT NULL AND jsonb_typeof(a.fb_ads_report) = 'object'
        THEN jsonb_build_object(
          'currency', CASE WHEN COALESCE(a.fb_ads_report->>'currency', '') ~ '^[A-Za-z]{3}$' THEN upper(a.fb_ads_report->>'currency') ELSE 'EGP' END,
          'accountStatusCode', public.smm_safe_int(a.fb_ads_report->>'accountStatusCode', 1),
          'accountStatusAr', left(COALESCE(a.fb_ads_report->>'accountStatusAr', ''), 60),
          'totalDailyBudget', public.smm_safe_numeric(a.fb_ads_report->>'totalDailyBudget', 0),
          'periods', jsonb_build_object(
            'today', public.smm_sanitize_period(a.fb_ads_report->'periods'->'today'),
            'last7d', public.smm_sanitize_period(a.fb_ads_report->'periods'->'last7d'),
            'thisMonth', public.smm_sanitize_period(a.fb_ads_report->'periods'->'thisMonth')
          ),
          'dailySeries', public.smm_sanitize_daily_series(a.fb_ads_report->'dailySeries'),
          'syncedAt', left(COALESCE(a.fb_ads_report->>'syncedAt', ''), 30),
          'campaigns', '[]'::jsonb,
          'alerts', '[]'::jsonb
        )
        ELSE '{}'::jsonb
      END,
      'last_review_at', a.last_review_at,
      'track_posts', CASE WHEN v_scope IN ('dashboard', 'content') THEN a.track_posts ELSE false END,
      'track_stories', CASE WHEN v_scope IN ('dashboard', 'content') THEN a.track_stories ELSE false END,
      'track_ads', CASE WHEN v_scope IN ('dashboard', 'ads') THEN a.track_ads ELSE false END
    ) ORDER BY a.created_at ASC
  ), '[]'::jsonb)
  INTO v_accounts
  FROM public.accounts a
  WHERE a.user_id = v_user_id
    AND lower(COALESCE(a.fb_ads_report->'_meta'->>'isPaused', 'false')) <> 'true';

  IF v_scope IN ('dashboard', 'content') THEN
    SELECT COALESCE(jsonb_agg(
      jsonb_build_object(
        'id', t.id, 'task_date', t.task_date, 'account_name', t.account_name,
        'type', t.type, 'other_type', t.other_type, 'details', '',
        'priority', t.priority, 'status', t.status
      ) ORDER BY t.task_date DESC, t.created_at DESC
    ), '[]'::jsonb)
    INTO v_tasks FROM public.tasks t WHERE t.user_id = v_user_id AND t.is_archived = false;
  END IF;

  RETURN jsonb_build_object('ok', true, 'scope', v_scope, 'last_fb_sync', v_last_sync, 'accounts', v_accounts, 'tasks', v_tasks);
END;
$$;

-- 12. Atomic _meta Merge
CREATE OR REPLACE FUNCTION public.merge_account_meta(p_account_id uuid, p_meta_patch jsonb, p_remove_keys text[] DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_rep jsonb; v_meta jsonb; v_k text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  SELECT COALESCE(fb_ads_report, '{}'::jsonb) INTO v_rep FROM public.accounts WHERE id = p_account_id AND user_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Account not found'; END IF;
  v_meta := COALESCE(v_rep->'_meta', '{}'::jsonb) || COALESCE(p_meta_patch, '{}'::jsonb);
  IF p_remove_keys IS NOT NULL THEN FOREACH v_k IN ARRAY p_remove_keys LOOP v_meta := v_meta - v_k; END LOOP; END IF;
  v_rep := jsonb_set(v_rep, '{_meta}', v_meta, true);
  UPDATE public.accounts SET fb_ads_report = v_rep WHERE id = p_account_id AND user_id = v_uid;
  RETURN jsonb_build_object('ok', true, '_meta', v_meta);
END;
$$;

-- 13. Transactional Workspace Import
CREATE OR REPLACE FUNCTION public.import_workspace_replace(p_accounts jsonb, p_tasks jsonb, p_side_tasks jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_acc_cnt int := 0; v_task_cnt int := 0; v_side_cnt int := 0;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF jsonb_typeof(COALESCE(p_accounts, '[]'::jsonb)) <> 'array' OR jsonb_array_length(COALESCE(p_accounts, '[]'::jsonb)) > 500 THEN
    RAISE EXCEPTION 'Invalid or oversized accounts payload (max 500)';
  END IF;
  IF jsonb_typeof(COALESCE(p_tasks, '[]'::jsonb)) <> 'array' OR jsonb_array_length(COALESCE(p_tasks, '[]'::jsonb)) > 10000 THEN
    RAISE EXCEPTION 'Invalid or oversized tasks payload (max 10000)';
  END IF;
  IF jsonb_typeof(COALESCE(p_side_tasks, '[]'::jsonb)) <> 'array' OR jsonb_array_length(COALESCE(p_side_tasks, '[]'::jsonb)) > 2000 THEN
    RAISE EXCEPTION 'Invalid or oversized side_tasks payload (max 2000)';
  END IF;
  IF octet_length(COALESCE(p_accounts::text, '')) + octet_length(COALESCE(p_tasks::text, '')) + octet_length(COALESCE(p_side_tasks::text, '')) > 5242880 THEN
    RAISE EXCEPTION 'Total import payload exceeds 5MB limit';
  END IF;

  DELETE FROM public.accounts WHERE user_id = v_uid;
  DELETE FROM public.tasks WHERE user_id = v_uid;
  DELETE FROM public.side_tasks WHERE user_id = v_uid;

  INSERT INTO public.accounts (
    user_id, name, page_id, ad_account_id, profile_pic, rate_days, last_publish,
    stories_status, story_scheduled_until, shooting_status, material_left,
    money_for_me, money_on_me, ad_balance, daily_ad_spend, ad_balance_date, notes,
    fb_followers, fb_live_stories_count, fb_story_checked_at, scheduled_posts_count,
    scheduled_until, last_post_likes, last_post_comments, last_post_shares,
    ig_id, ig_username, ig_followers, ig_live_stories_count, ig_last_publish,
    fb_ad_spend_today, fb_active_campaigns, fb_daily_budget, fb_ad_issues_count,
    fb_ad_issues_text, fb_ads_report, last_review_at, track_posts, track_stories, track_ads
  )
  SELECT
    v_uid, left(COALESCE(NULLIF(trim(x->>'name'), ''), 'Unnamed'), 180), left(COALESCE(x->>'page_id', ''), 80), left(COALESCE(x->>'ad_account_id', ''), 80),
    left(COALESCE(x->>'profile_pic', ''), 1024), GREATEST(0.5, public.smm_safe_numeric(x->>'rate_days', 1)), NULLIF(x->>'last_publish', '')::date,
    left(COALESCE(x->>'stories_status', ''), 80), NULLIF(x->>'story_scheduled_until', '')::date, left(COALESCE(x->>'shooting_status', ''), 80),
    GREATEST(0, public.smm_safe_int(x->>'material_left', 0)), public.smm_safe_numeric(x->>'money_for_me', 0),
    public.smm_safe_numeric(x->>'money_on_me', 0), GREATEST(0, public.smm_safe_numeric(x->>'ad_balance', 0)),
    GREATEST(0, public.smm_safe_numeric(x->>'daily_ad_spend', 0)), NULLIF(x->>'ad_balance_date', '')::date,
    left(COALESCE(x->>'notes', ''), 4000), public.smm_safe_int(x->>'fb_followers', 0), NULLIF(x->>'fb_live_stories_count', '')::integer,
    left(COALESCE(x->>'fb_story_checked_at', ''), 40), public.smm_safe_int(x->>'scheduled_posts_count', 0), NULLIF(x->>'scheduled_until', '')::date,
    public.smm_safe_int(x->>'last_post_likes', 0), public.smm_safe_int(x->>'last_post_comments', 0),
    public.smm_safe_int(x->>'last_post_shares', 0), left(COALESCE(x->>'ig_id', ''), 80), left(COALESCE(x->>'ig_username', ''), 120),
    public.smm_safe_int(x->>'ig_followers', 0), NULLIF(x->>'ig_live_stories_count', '')::integer, NULLIF(x->>'ig_last_publish', '')::date,
    public.smm_safe_numeric(x->>'fb_ad_spend_today', 0), public.smm_safe_int(x->>'fb_active_campaigns', 0),
    public.smm_safe_numeric(x->>'fb_daily_budget', 0), public.smm_safe_int(x->>'fb_ad_issues_count', 0),
    left(COALESCE(x->>'fb_ad_issues_text', ''), 1000), COALESCE(x->'fb_ads_report', '{}'::jsonb), left(COALESCE(x->>'last_review_at', ''), 40),
    COALESCE((x->>'track_posts')::boolean, true), COALESCE((x->>'track_stories')::boolean, true), COALESCE((x->>'track_ads')::boolean, true)
  FROM jsonb_array_elements(COALESCE(p_accounts, '[]'::jsonb)) AS x;
  GET DIAGNOSTICS v_acc_cnt = ROW_COUNT;

  INSERT INTO public.tasks (user_id, account_id, task_date, account_name, type, other_type, details, priority, status, is_archived, archived_at)
  SELECT
    v_uid,
    (SELECT a.id FROM public.accounts a WHERE a.user_id = v_uid AND lower(trim(a.name)) = lower(trim(COALESCE(x->>'account_name', ''))) LIMIT 1),
    COALESCE(NULLIF(x->>'task_date', '')::date, CURRENT_DATE), left(COALESCE(x->>'account_name', ''), 180),
    left(COALESCE(NULLIF(x->>'type', ''), 'متابعة'), 80), left(COALESCE(x->>'other_type', ''), 120), left(COALESCE(x->>'details', ''), 3000),
    left(COALESCE(NULLIF(x->>'priority', ''), 'متوسط'), 40), left(COALESCE(NULLIF(x->>'status', ''), 'جديد'), 40),
    COALESCE((x->>'is_archived')::boolean, false), NULLIF(x->>'archived_at', '')::date
  FROM jsonb_array_elements(COALESCE(p_tasks, '[]'::jsonb)) AS x;
  GET DIAGNOSTICS v_task_cnt = ROW_COUNT;

  INSERT INTO public.side_tasks (user_id, title, due_date, is_starred, is_done, completed_at)
  SELECT
    v_uid, left(trim(x->>'title'), 500), COALESCE(NULLIF(x->>'due_date', '')::date, CURRENT_DATE),
    COALESCE((x->>'is_starred')::boolean, false), COALESCE((x->>'is_done')::boolean, false), NULLIF(x->>'completed_at', '')::date
  FROM jsonb_array_elements(COALESCE(p_side_tasks, '[]'::jsonb)) AS x
  WHERE length(trim(COALESCE(x->>'title', ''))) > 0;
  GET DIAGNOSTICS v_side_cnt = ROW_COUNT;

  RETURN jsonb_build_object('ok', true, 'accounts', v_acc_cnt, 'tasks', v_task_cnt, 'side_tasks', v_side_cnt);
END;
$$;

-- 14. Strict Function Execute Grants (V14.2.2)
-- أولًا: سحب EXECUTE من الدوال المساعدة (helpers) حتى لا تُستدعى مباشرة عبر
-- PostgREST. دوال sanitize تُستدعى فقط من داخل get_shared_dashboard وهي
-- SECURITY DEFINER، فتعمل بصلاحيات مالكها ولا تحتاج أي Grant للمستدعي.
-- دالة الـ trigger لا تحتاج EXECUTE لدى من يُطلق الـ trigger.
-- أما smm_safe_numeric/smm_safe_int فتُستخدم أيضًا داخل
-- import_workspace_replace وهي SECURITY INVOKER، لذلك يبقى EXECUTE لها
-- لـ authenticated فقط (وهي دوال تحويل نقية بلا أي وصول لبيانات) ويُسحب من
-- PUBLIC و anon. إن حُوّلت import_workspace_replace يومًا إلى SECURITY DEFINER
-- بعد مراجعة أمنية، يمكن عندها سحبها من authenticated أيضًا.
REVOKE ALL ON FUNCTION public.smm_sanitize_period(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.smm_sanitize_daily_series(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.smm_set_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.smm_safe_numeric(text, numeric) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.smm_safe_int(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.smm_safe_numeric(text, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.smm_safe_int(text, integer) TO authenticated;

-- ثانيًا: إعادة ضبط صلاحيات الـ RPCs من الصفر (يسحب أي Grants مباشرة قديمة
-- لـ anon/authenticated من عمليات نشر سابقة، لا PUBLIC فقط) ثم منح المقصود فقط.
REVOKE ALL ON FUNCTION public.create_share_link(integer, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.revoke_share_links() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_shared_dashboard(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.merge_account_meta(uuid, jsonb, text[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.import_workspace_replace(jsonb, jsonb, jsonb) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.create_share_link(integer, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_share_links() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_shared_dashboard(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.merge_account_meta(uuid, jsonb, text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.import_workspace_replace(jsonb, jsonb, jsonb) TO authenticated;
