-- ============================================================================
-- 002_health_and_admin_rpc.sql
-- Adds safe health_check() RPC (for TEST SERVER CONNECTION) and
-- admin_db_overview() RPC (for Database Management tab in Server Control Center).
-- Safe to run after 001_initial_schema.sql.
-- ============================================================================

-- 1. Public-safe health check RPC (returns only boolean service readiness flags,
--    zero private letter content, zero replies, zero credentials).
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

-- 2. Admin-only Database overview RPC (enforces public.is_site_admin() on server)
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
