-- Run AFTER setup-all.sql and AFTER adding the user in Supabase:
--   Authentication > Users > Add user > Create new user (tick "Auto Confirm User").
-- No password is stored in this file. The admin must choose a new password at first sign-in.
do $$
declare uid uuid;
begin
  select id into uid from auth.users where lower(email) = 'apexprocleaningedm@gmail.com';
  if uid is null then
    raise exception 'User not found. First add apexprocleaningedm@gmail.com under Authentication > Users.';
  end if;
  update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where id = uid;
  insert into public.admin_users (user_id, email, must_change_password)
  values (uid, 'apexprocleaningedm@gmail.com', true)
  on conflict (user_id) do update set must_change_password = true;
end $$;

select email, must_change_password, 'ADMIN READY' as result from public.admin_users;
