-- Apply once in the Supabase SQL Editor. The function can delete only the
-- authenticated caller and requires a newly created session (10 minutes).
begin;
create or replace function public.delete_own_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  current_session uuid;
begin
  if caller is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  begin
    current_session := (auth.jwt() ->> 'session_id')::uuid;
  exception when invalid_text_representation then
    raise exception 'Recent authentication required' using errcode = '42501';
  end;
  if current_session is null or not exists (
    select 1 from auth.sessions s
    where s.id = current_session and s.user_id = caller
      and s.created_at >= pg_catalog.now() - interval '10 minutes'
  ) then
    raise exception 'Recent authentication required' using errcode = '42501';
  end if;
  delete from auth.users where id = caller;
  if not found then
    raise exception 'Account does not exist';
  end if;
end;
$$;
revoke all on function public.delete_own_account() from public, anon;
grant execute on function public.delete_own_account() to authenticated;
commit;
