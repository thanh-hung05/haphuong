-- ============================================================================
-- 001_initial_schema.sql
-- A Secret New Year Wish 2027 — Supabase PostgreSQL Schema, RLS & Storage
-- Run this entire script in Supabase Dashboard -> SQL Editor.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. TABLES
-- ----------------------------------------------------------------------------

-- A. site_admins: Explicit allowlist of admin users from auth.users
create table if not exists public.site_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- B. site_content: Private greeting card content (never publicly readable via anon)
create table if not exists public.site_content (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  recipient_name text not null default 'Hà Phương',
  sender_name text not null default 'Thanh Hưng',
  event_title text not null default 'HAPPY NEW YEAR 2027',
  event_date text not null default '01/01/2027',
  subtitle text not null default 'Một vũ trụ nhỏ được tạo nên chỉ để gửi đến một người đặc biệt.',
  greeting text not null default 'Gửi Hà Phương,',
  letter_body text not null,
  signature text not null default 'From: Thanh Hưng',
  secret_note_title text not null default 'Điều mình muốn nói nhất...',
  secret_note_body text not null default E'Hy vọng năm 2027 sẽ là một năm thật dịu dàng với Hà Phương.\n\nVà nếu có thể, mình cũng mong được trở thành một phần nhỏ trong những niềm vui của bạn. ❤️',
  music_source text not null default 'supabase' check (music_source in ('supabase', 'github')),
  music_bucket text not null default 'new-year-media',
  music_path text not null default 'music/happy-new-year.mp3',
  music_loop boolean not null default false,
  is_published boolean not null default true,
  updated_at timestamptz not null default now()
);

-- C. guest_replies: Messages sent by the recipient after unlocking
create table if not exists public.guest_replies (
  id uuid primary key default gen_random_uuid(),
  site_slug text not null default 'happy-new-year-2027',
  display_name text not null default 'Hà Phương',
  message text not null check (char_length(message) between 1 and 1000),
  status text not null default 'new' check (status in ('new', 'read', 'archived')),
  created_at timestamptz not null default now()
);

create index if not exists idx_guest_replies_created_at
  on public.guest_replies (created_at desc);

-- D. unlock_attempts: Server-side rate limiting for unlock & reply endpoints
create table if not exists public.unlock_attempts (
  id uuid primary key default gen_random_uuid(),
  identifier_hash text not null unique,
  failed_attempts integer not null default 0,
  first_attempt_at timestamptz not null default now(),
  last_attempt_at timestamptz not null default now(),
  blocked_until timestamptz null,
  expires_at timestamptz not null default (now() + interval '24 hours')
);

create index if not exists idx_unlock_attempts_expires_at
  on public.unlock_attempts (expires_at);

-- ----------------------------------------------------------------------------
-- 2. HELPER FUNCTIONS & TRIGGERS
-- ----------------------------------------------------------------------------

create or replace function public.is_site_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.site_admins
    where user_id = auth.uid()
  );
$$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_site_content_updated_at on public.site_content;
create trigger trg_site_content_updated_at
  before update on public.site_content
  for each row
  execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. ROW LEVEL SECURITY (RLS) ON ALL TABLES
-- ----------------------------------------------------------------------------

alter table public.site_admins enable row level security;
alter table public.site_content enable row level security;
alter table public.guest_replies enable row level security;
alter table public.unlock_attempts enable row level security;

-- site_admins policies: authenticated user can only check their own row
drop policy if exists "Admins can view own membership" on public.site_admins;
create policy "Admins can view own membership"
  on public.site_admins
  for select
  to authenticated
  using (auth.uid() = user_id);

-- site_content policies: ONLY verified admins (anon uses unlock-letter Edge Function)
drop policy if exists "Admins can select site_content" on public.site_content;
create policy "Admins can select site_content"
  on public.site_content
  for select
  to authenticated
  using (public.is_site_admin());

drop policy if exists "Admins can insert site_content" on public.site_content;
create policy "Admins can insert site_content"
  on public.site_content
  for insert
  to authenticated
  with check (public.is_site_admin());

drop policy if exists "Admins can update site_content" on public.site_content;
create policy "Admins can update site_content"
  on public.site_content
  for update
  to authenticated
  using (public.is_site_admin())
  with check (public.is_site_admin());

-- guest_replies policies: ONLY verified admins can read, update status, or delete
-- (Recipients insert via submit-reply Edge Function after unlockToken verification)
drop policy if exists "Admins can select guest_replies" on public.guest_replies;
create policy "Admins can select guest_replies"
  on public.guest_replies
  for select
  to authenticated
  using (public.is_site_admin());

drop policy if exists "Admins can update guest_replies" on public.guest_replies;
create policy "Admins can update guest_replies"
  on public.guest_replies
  for update
  to authenticated
  using (public.is_site_admin())
  with check (public.is_site_admin());

drop policy if exists "Admins can delete guest_replies" on public.guest_replies;
create policy "Admins can delete guest_replies"
  on public.guest_replies
  for delete
  to authenticated
  using (public.is_site_admin());

-- unlock_attempts policies: NO direct client access (Edge Functions use service_role)
drop policy if exists "No direct client access to unlock_attempts" on public.unlock_attempts;
create policy "No direct client access to unlock_attempts"
  on public.unlock_attempts
  for all
  to authenticated, anon
  using (false)
  with check (false);

-- ----------------------------------------------------------------------------
-- 4. DEFAULT SEED DATA (HAPPY NEW YEAR 2027 — HÀ PHƯƠNG)
-- ----------------------------------------------------------------------------

insert into public.site_content (
  slug,
  recipient_name,
  sender_name,
  event_title,
  event_date,
  subtitle,
  greeting,
  letter_body,
  signature,
  secret_note_title,
  secret_note_body,
  music_source,
  music_bucket,
  music_path,
  music_loop,
  is_published
) values (
  'happy-new-year-2027',
  'Hà Phương',
  'Thanh Hưng',
  'HAPPY NEW YEAR 2027',
  '01/01/2027',
  'Một vũ trụ nhỏ được tạo nên chỉ để gửi đến một người đặc biệt.',
  'Gửi Hà Phương,',
  E'Nhân dịp năm mới, Hưng chúc bn luôn xinh đẹp, rạng rỡ, tràn đầy năng lượng tích cực và đạt được thật nhiều kết quả trong học tập cũng như cuộc sống.\n\nMong rằng năm mới sẽ mang đến cho bn thật nhiều niềm vui, những cơ hội tuyệt vời và những điều tốt đẹp bất ngờ. Chúc mọi dự định mà bn đang ấp ủ đều sẽ trở thành hiện thực, mọi khó khăn đều sớm qua đi và mỗi ngày đều có thật nhiều lý do để mỉm cười.\n\nHy vọng rằng trong năm 2027, bn sẽ có thêm thật nhiều kỷ niệm đẹp, gặp được những người chân thành và luôn được yêu thương, trân trọng.\n\nVà có một điều nho nhỏ mình muốn gửi gắm: Mong rằng năm nay, mình sẽ có thêm nhiều cơ hội được trò chuyện, quan tâm và hiểu Hà Phương hơn. Biết đâu năm 2027 lại mang đến những điều thật đặc biệt thì sao? hihi\n\nChúc baby một năm mới thật tuyệt vời! ❤️\n\nHappy New Year 2027!',
  'From: Thanh Hưng',
  'Điều mình muốn nói nhất...',
  E'Hy vọng năm 2027 sẽ là một năm thật dịu dàng với Hà Phương.\n\nVà nếu có thể, mình cũng mong được trở thành một phần nhỏ trong những niềm vui của bạn. ❤️',
  'supabase',
  'new-year-media',
  'music/happy-new-year.mp3',
  false,
  true
)
on conflict (slug) do nothing;

-- ----------------------------------------------------------------------------
-- 5. SUPABASE STORAGE BUCKET & PRIVATE ACCESS POLICIES
-- ----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'new-year-media',
  'new-year-media',
  false,
  26214400, -- 25 MB max per file
  array['audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/ogg', 'audio/wav', 'image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Admins can read new-year-media" on storage.objects;
create policy "Admins can read new-year-media"
  on storage.objects
  for select
  to authenticated
  using (bucket_id = 'new-year-media' and public.is_site_admin());

drop policy if exists "Admins can upload to new-year-media" on storage.objects;
create policy "Admins can upload to new-year-media"
  on storage.objects
  for insert
  to authenticated
  with check (bucket_id = 'new-year-media' and public.is_site_admin());

drop policy if exists "Admins can update new-year-media" on storage.objects;
create policy "Admins can update new-year-media"
  on storage.objects
  for update
  to authenticated
  using (bucket_id = 'new-year-media' and public.is_site_admin())
  with check (bucket_id = 'new-year-media' and public.is_site_admin());

drop policy if exists "Admins can delete new-year-media" on storage.objects;
create policy "Admins can delete new-year-media"
  on storage.objects
  for delete
  to authenticated
  using (bucket_id = 'new-year-media' and public.is_site_admin());

-- ----------------------------------------------------------------------------
-- 6. REALTIME PUBLICATION FOR ADMIN DASHBOARD
-- ----------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'guest_replies'
  ) then
    alter publication supabase_realtime add table public.guest_replies;
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 7. HEALTH CHECK & ADMIN DATABASE OVERVIEW RPCS
-- ----------------------------------------------------------------------------
create or replace function public.health_check()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, storage
as $$
declare
  has_content_table boolean;
  has_replies_table boolean;
  has_admins_table boolean;
  has_attempts_table boolean;
  bucket_exists boolean;
  rls_count integer;
begin
  select to_regclass('public.site_content') is not null into has_content_table;
  select to_regclass('public.guest_replies') is not null into has_replies_table;
  select to_regclass('public.site_admins') is not null into has_admins_table;
  select to_regclass('public.unlock_attempts') is not null into has_attempts_table;

  select exists(
    select 1 from storage.buckets where id = 'new-year-media'
  ) into bucket_exists;

  select count(*)
  into rls_count
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relname in ('site_content', 'guest_replies', 'site_admins', 'unlock_attempts')
    and c.relrowsecurity = true;

  return jsonb_build_object(
    'ok', (has_content_table and has_replies_table and has_admins_table and has_attempts_table),
    'tables', jsonb_build_object(
      'site_content', has_content_table,
      'guest_replies', has_replies_table,
      'site_admins', has_admins_table,
      'unlock_attempts', has_attempts_table
    ),
    'rls_enabled_tables', rls_count,
    'storage_bucket_ready', bucket_exists,
    'checked_at', now()
  );
end;
$$;

revoke all on function public.health_check() from public;
grant execute on function public.health_check() to anon, authenticated;

create or replace function public.admin_db_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  content_count integer := 0;
  replies_count integer := 0;
  admins_count integer := 0;
  attempts_count integer := 0;
  blocked_count integer := 0;
  rls_map jsonb;
begin
  if not public.is_site_admin() then
    raise exception 'Unauthorized: admin privileges required' using errcode = '42501';
  end if;

  select count(*) into content_count from public.site_content;
  select count(*) into replies_count from public.guest_replies;
  select count(*) into admins_count from public.site_admins;
  select count(*) into attempts_count from public.unlock_attempts;
  select count(*) into blocked_count from public.unlock_attempts where blocked_until > now();

  select jsonb_object_agg(c.relname, c.relrowsecurity)
  into rls_map
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relname in ('site_content', 'guest_replies', 'site_admins', 'unlock_attempts');

  return jsonb_build_object(
    'ok', true,
    'counts', jsonb_build_object(
      'site_content', content_count,
      'guest_replies', replies_count,
      'site_admins', admins_count,
      'unlock_attempts', attempts_count,
      'active_blocks', blocked_count
    ),
    'rls', coalesce(rls_map, '{}'::jsonb),
    'checked_at', now()
  );
end;
$$;

revoke all on function public.admin_db_overview() from public;
grant execute on function public.admin_db_overview() to authenticated;
