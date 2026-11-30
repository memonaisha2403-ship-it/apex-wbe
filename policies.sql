-- Row Level Security, grants and storage rules. Safe to re-run.

-- An administrator has a row in admin_users AND has replaced the initial password.
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admin_users
                 where user_id = auth.uid() and must_change_password = false);
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated, service_role;

-- The "must change password" flag can only be cleared by a real password change in Supabase Auth.
create or replace function public.on_admin_password_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.admin_users set must_change_password = false where user_id = new.id;
  return new;
end $$;
drop trigger if exists apex_password_changed on auth.users;
create trigger apex_password_changed after update of encrypted_password on auth.users
  for each row when (old.encrypted_password is distinct from new.encrypted_password)
  execute function public.on_admin_password_change();

-- Atomic rate limit: 5 submissions per sender per hour, 60 per hour overall.
create or replace function public.register_submission(p_ip_hash text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(727001);
  delete from public.submission_log where created_at < now() - interval '1 day';
  if (select count(*) from public.submission_log where ip_hash = p_ip_hash and created_at > now() - interval '1 hour') >= 5
     or (select count(*) from public.submission_log where created_at > now() - interval '1 hour') >= 60 then
    return false;
  end if;
  insert into public.submission_log (ip_hash) values (p_ip_hash);
  return true;
end $$;
revoke all on function public.register_submission(text) from public, anon, authenticated;
grant execute on function public.register_submission(text) to service_role;

-- Least-privilege grants (RLS still applies on top of these).
do $$ declare t text; begin
  foreach t in array array['admin_users','services','pricing_packages','gallery','quote_requests','contact_messages','website_settings','submission_log'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
  foreach t in array array['services','pricing_packages','gallery','website_settings'] loop
    execute format('grant select on public.%I to anon, authenticated', t);
    execute format('grant insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
grant select on public.admin_users to authenticated;
grant select, delete on public.quote_requests, public.contact_messages to authenticated;
grant update (status, admin_notes) on public.quote_requests, public.contact_messages to authenticated;

drop policy if exists "own admin row" on public.admin_users;
create policy "own admin row" on public.admin_users for select to authenticated using (user_id = auth.uid());

do $$ declare t text; begin
  foreach t in array array['services','pricing_packages','gallery'] loop
    execute format('drop policy if exists "public read" on public.%I', t);
    execute format('drop policy if exists "admin write" on public.%I', t);
    execute format('create policy "public read" on public.%I for select to anon, authenticated using (enabled or public.is_admin())', t);
    execute format('create policy "admin write" on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
  foreach t in array array['quote_requests','contact_messages'] loop
    execute format('drop policy if exists "admin only" on public.%I', t);
    execute format('create policy "admin only" on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
end $$;
-- No insert policy for anon on inquiries: the submit-form Edge Function is the only public way in.

drop policy if exists "public read" on public.website_settings;
drop policy if exists "admin write" on public.website_settings;
create policy "public read" on public.website_settings for select to anon, authenticated using (true);
create policy "admin write" on public.website_settings for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Storage: public-read image bucket, admin-only writes, raster images up to 5 MB.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "apex media admin read" on storage.objects;
drop policy if exists "apex media admin insert" on storage.objects;
drop policy if exists "apex media admin update" on storage.objects;
drop policy if exists "apex media admin delete" on storage.objects;
create policy "apex media admin read" on storage.objects for select to authenticated using (bucket_id = 'media' and public.is_admin());
create policy "apex media admin insert" on storage.objects for insert to authenticated with check (bucket_id = 'media' and public.is_admin());
create policy "apex media admin update" on storage.objects for update to authenticated using (bucket_id = 'media' and public.is_admin()) with check (bucket_id = 'media' and public.is_admin());
create policy "apex media admin delete" on storage.objects for delete to authenticated using (bucket_id = 'media' and public.is_admin());
