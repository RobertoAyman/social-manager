-- ============================================================
-- قاعدة بيانات تطبيق مدير حسابات السوشيال ميديا (PWA)
-- انسخ هذا الكود بالكامل وشغّله مرة واحدة داخل Supabase -> SQL Editor
-- ============================================================

-- 1. جدول حسابات السوشيال ميديا
create table if not exists public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  page_id text default '',
  profile_pic text default '',
  rate_days numeric default 1,
  last_publish date,
  stories_status text default '',
  story_scheduled_until date,
  shooting_status text default '',
  material_left integer default 0,
  money_for_me numeric default 0,
  money_on_me numeric default 0,
  ad_balance numeric default 0,
  daily_ad_spend numeric default 0,
  ad_balance_date date default current_date,
  notes text default '',
  created_at timestamptz default now()
);

-- 2. جدول المهام اليومية (مع دعم الأرشفة الذكية)
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  task_date date default current_date,
  account_name text not null,
  type text not null,
  other_type text default '',
  details text default '',
  priority text default 'متوسط',
  status text default 'جديد',
  is_archived boolean default false,
  archived_at date,
  created_at timestamptz default now()
);

-- 3. جدول إعدادات المستخدم ورابط القراءة فقط
create table if not exists public.user_settings (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  fb_access_token text default '',
  last_fb_sync text default '',
  last_archive_date text default '',
  share_token text unique,
  updated_at timestamptz default now()
);

-- تفعيل الحماية وعزل بيانات كل مستخدم تلقائياً (Row Level Security)
alter table public.accounts enable row level security;
alter table public.tasks enable row level security;
alter table public.user_settings enable row level security;

drop policy if exists "accounts_owner_all" on public.accounts;
create policy "accounts_owner_all" on public.accounts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "tasks_owner_all" on public.tasks;
create policy "tasks_owner_all" on public.tasks
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "settings_owner_all" on public.user_settings;
create policy "settings_owner_all" on public.user_settings
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- فهارس لتسريع التحميل
create index if not exists idx_accounts_user on public.accounts(user_id);
create index if not exists idx_tasks_user_arch on public.tasks(user_id, is_archived, task_date desc);

-- دالة آمنة لرابط «القراءة فقط» (تخفي الماليات الشخصية ومفتاح فيسبوك وتمنع التعديل نهائياً)
create or replace function public.get_shared_dashboard(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_accounts jsonb;
  v_tasks jsonb;
begin
  if p_token is null or trim(p_token) = '' then
    return jsonb_build_object('ok', false, 'message', 'رابط غير صالح');
  end if;

  select user_id into v_uid
  from public.user_settings
  where share_token = trim(p_token)
  limit 1;

  if v_uid is null then
    return jsonb_build_object('ok', false, 'message', 'رابط القراءة فقط غير موجود أو تم إلغاؤه');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', a.id,
    'name', a.name,
    'profile_pic', a.profile_pic,
    'rate_days', a.rate_days,
    'last_publish', a.last_publish,
    'stories_status', a.stories_status,
    'story_scheduled_until', a.story_scheduled_until,
    'shooting_status', a.shooting_status,
    'material_left', a.material_left,
    'ad_balance', a.ad_balance,
    'daily_ad_spend', a.daily_ad_spend,
    'ad_balance_date', a.ad_balance_date,
    'notes', a.notes
  ) order by a.created_at asc), '[]'::jsonb)
  into v_accounts
  from public.accounts a
  where a.user_id = v_uid;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id,
    'task_date', t.task_date,
    'account_name', t.account_name,
    'type', t.type,
    'other_type', t.other_type,
    'details', t.details,
    'priority', t.priority,
    'status', t.status
  ) order by t.task_date desc, t.created_at desc), '[]'::jsonb)
  into v_tasks
  from public.tasks t
  where t.user_id = v_uid and coalesce(t.is_archived, false) = false;

  return jsonb_build_object(
    'ok', true,
    'accounts', v_accounts,
    'tasks', v_tasks
  );
end;
$$;

grant execute on function public.get_shared_dashboard(text) to anon, authenticated;
