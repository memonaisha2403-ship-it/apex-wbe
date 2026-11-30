-- Paste ALL of this into the Supabase SQL Editor and press Run. Safe to run again.
-- Apex Pro Cleaning Services: database schema.
-- Run order: 1) schema.sql  2) policies.sql  3) seed.sql   (Supabase SQL Editor)

create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  must_change_password boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.services (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (char_length(title) between 1 and 120),
  summary text not null default '' check (char_length(summary) <= 300),
  description text not null default '' check (char_length(description) <= 4000),
  inclusions text[] not null default '{}',
  image_url text not null default '',
  enabled boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.pricing_packages (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  description text not null default '' check (char_length(description) <= 600),
  inclusions text[] not null default '{}',
  tiers jsonb not null default '[]' check (jsonb_typeof(tiers) = 'array'),  -- [{"label":"2 Bedroom","price":169}]
  custom_quote boolean not null default false,
  enabled boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.gallery (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 120),
  description text not null default '' check (char_length(description) <= 600),
  category text not null default 'General' check (char_length(category) between 1 and 60),
  before_url text not null default '',
  after_url text not null check (after_url <> ''),
  illustrative boolean not null default false,
  enabled boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.quote_requests (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null check (char_length(name) between 2 and 100),
  phone text not null check (char_length(phone) between 7 and 30),
  email text not null check (char_length(email) <= 200 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  property_type text not null check (char_length(property_type) <= 60),
  service text not null check (char_length(service) <= 120),
  bedrooms text not null default '' check (char_length(bedrooms) <= 30),
  property_size text not null default '' check (char_length(property_size) <= 60),
  preferred_date date,
  preferred_time text not null default '' check (char_length(preferred_time) <= 40),
  location text not null check (char_length(location) between 2 and 200),
  requirements text not null default '' check (char_length(requirements) <= 3000),
  status text not null default 'new' check (status in ('new','pending','completed','closed')),
  admin_notes text not null default '' check (char_length(admin_notes) <= 5000),
  email_status text not null default 'not_sent'
);

create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null check (char_length(name) between 2 and 100),
  phone text not null default '' check (char_length(phone) <= 30),
  email text not null check (char_length(email) <= 200 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  message text not null check (char_length(message) between 5 and 3000),
  status text not null default 'new' check (status in ('new','pending','completed','closed')),
  admin_notes text not null default '' check (char_length(admin_notes) <= 5000),
  email_status text not null default 'not_sent'
);

create table if not exists public.website_settings (
  key text primary key check (key in ('company','homepage','seo')),
  value jsonb not null default '{}',
  updated_at timestamptz not null default now()
);

-- Rate-limit ledger for public form submissions (stores a salted hash, never the raw IP).
create table if not exists public.submission_log (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  created_at timestamptz not null default now()
);
create index if not exists submission_log_idx on public.submission_log (ip_hash, created_at);
create index if not exists quote_requests_created_idx on public.quote_requests (created_at desc);

create or replace function public.touch_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

do $$ declare t text; begin
  foreach t in array array['services','pricing_packages','gallery','quote_requests','contact_messages','website_settings'] loop
    execute format('drop trigger if exists touch on public.%I', t);
    execute format('create trigger touch before update on public.%I for each row execute function public.touch_updated_at()', t);
  end loop;
end $$;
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
-- Initial website content. Safe to re-run: existing rows are never overwritten.
insert into public.services (slug,title,summary,description,inclusions,image_url,sort_order) values ('residential-cleaning','Residential Cleaning','Routine cleaning that keeps your home fresh, orderly and comfortable.','Scheduled or one-time cleaning for houses, townhouses, apartments and condos across the Edmonton area. We focus on the rooms you use most and agree the scope with you before we start.',array['Dusting and wiping surfaces','Vacuuming and mopping floors','Kitchen cleaning','Bathroom cleaning and sanitizing','General tidy-up']::text[],'assets/images/service-residential.jpg',1) on conflict (slug) do nothing;
insert into public.services (slug,title,summary,description,inclusions,image_url,sort_order) values ('commercial-cleaning','Commercial Cleaning','Cleaning for offices and retail spaces, planned around your business hours.','A clean workplace supports productivity and makes a strong first impression. We clean offices, retail premises and common areas on a recurring or one-time basis, with a quotation based on your site.',array['Offices and retail spaces','Common areas and washrooms','Dusting and sanitizing','Flexible scheduling','Custom quotation for your site']::text[],'assets/images/service-commercial.jpg',2) on conflict (slug) do nothing;
insert into public.services (slug,title,summary,description,inclusions,image_url,sort_order) values ('move-in-move-out-cleaning','Move-In / Move-Out Cleaning','Top-to-bottom cleaning for a fresh start or a clean handover.','Detailed cleaning for tenants, homeowners, landlords and property managers before keys change hands, including the areas that are easiest to reach when a home is empty.',array['Everything in deep cleaning','Inside fridge, oven and cabinets','Windowsills and tracks','Detailed floor cleaning']::text[],'assets/images/service-move.jpg',3) on conflict (slug) do nothing;
insert into public.services (slug,title,summary,description,inclusions,image_url,sort_order) values ('post-construction-cleaning','Post-Construction Cleaning','Removal of construction dust and residue so the finished space is ready to use.','After a build or renovation, fine dust settles on every surface. We clear it from surfaces, glass, cabinetry and floors so the space can be handed over or occupied.',array['Dust removal from all surfaces','Window and glass cleaning','Cabinet and fixture cleaning','Floor wiping']::text[],'assets/images/service-post-construction.jpg',4) on conflict (slug) do nothing;
insert into public.services (slug,title,summary,description,inclusions,image_url,sort_order) values ('deep-cleaning','Deep Cleaning','A more thorough clean for the whole home, with attention to built-up grime.','Ideal for a first visit, seasonal cleaning or preparing for guests. Deep cleaning covers everything in a regular clean and adds detailed work in kitchens, bathrooms and high-touch areas.',array['Everything in regular cleaning','Detailed kitchen and bathroom cleaning','Baseboards, doors and light switches','Cabinet exteriors']::text[],'assets/images/service-deep.jpg',5) on conflict (slug) do nothing;
insert into public.services (slug,title,summary,description,inclusions,image_url,sort_order) values ('airbnb-cleaning','Airbnb & Short-Term Rental Cleaning','Turnover cleaning that gets your rental ready for the next guest.','Cleaning between stays for hosts of short-term rentals. Tell us your check-out and check-in times and your preparation checklist, and we will quote the turnover to match.',array['Kitchen and bathroom cleaning','Linen change when fresh linens are provided','Floors vacuumed and mopped','Surfaces dusted and high-touch points wiped','Garbage removal from the unit']::text[],'assets/images/service-airbnb.jpg',6) on conflict (slug) do nothing;
insert into public.services (slug,title,summary,description,inclusions,image_url,sort_order) values ('janitorial-services','Janitorial Services','Ongoing janitorial care for workplaces and shared facilities.','Scheduled janitorial service that keeps your facility consistently presentable. The visit frequency and task list are set to suit the building and its traffic.',array['Washroom cleaning and sanitizing','Garbage and recycling removal','Floor sweeping and mopping','Common area upkeep','Daily, weekly or custom schedules']::text[],'assets/images/service-janitorial.jpg',7) on conflict (slug) do nothing;
insert into public.services (slug,title,summary,description,inclusions,image_url,sort_order) values ('floor-care','Floor Care','Machine cleaning and maintenance for hard floors.','Care for hard floors in commercial and residential properties. The right method depends on the floor material and condition, so we confirm it before quoting.',array['Floor condition assessment','Machine scrubbing','Buffing and polishing where suitable','Edge and corner detailing']::text[],'assets/images/service-floor-care.jpg',8) on conflict (slug) do nothing;
insert into public.pricing_packages (name,description,inclusions,tiers,custom_quote,sort_order) select 'Regular Cleaning','For maintaining a clean and comfortable home.',array['Dusting and wiping surfaces','Vacuuming and mopping','Kitchen and bathroom cleaning','Tidy-up and fresh finish']::text[],'[{"label": "2 Bedroom", "price": 169}, {"label": "3 Bedroom", "price": 219}, {"label": "4 Bedroom", "price": 269}]'::jsonb,false,1 where not exists (select 1 from public.pricing_packages where name='Regular Cleaning');
insert into public.pricing_packages (name,description,inclusions,tiers,custom_quote,sort_order) select 'Deep Cleaning','A more thorough clean for your entire home.',array['Everything in regular cleaning','Detailed kitchen and bathroom cleaning','Baseboards, doors and light switches','Cabinet exteriors']::text[],'[{"label": "2 Bedroom", "price": 269}, {"label": "3 Bedroom", "price": 329}, {"label": "4 Bedroom", "price": 329}]'::jsonb,false,2 where not exists (select 1 from public.pricing_packages where name='Deep Cleaning');
insert into public.pricing_packages (name,description,inclusions,tiers,custom_quote,sort_order) select 'Move-In / Move-Out','Detailed top-to-bottom cleaning for a move.',array['Everything in deep cleaning','Inside fridge, oven and cabinets','Windowsills and tracks','Detailed floor cleaning']::text[],'[{"label": "2 Bedroom", "price": 329}, {"label": "3 Bedroom", "price": 419}, {"label": "4 Bedroom", "price": 519}]'::jsonb,false,3 where not exists (select 1 from public.pricing_packages where name='Move-In / Move-Out');
insert into public.pricing_packages (name,description,inclusions,tiers,custom_quote,sort_order) select 'Commercial','Recurring cleaning quoted to your premises.',array['Offices and retail spaces','Common areas and washrooms','Dusting and sanitizing','Flexible scheduling']::text[],'[]'::jsonb,true,4 where not exists (select 1 from public.pricing_packages where name='Commercial');
insert into public.gallery (title,description,category,before_url,after_url,illustrative,sort_order) select 'Open-plan office','Desks, floors and surfaces: cluttered compared with cleaned and organized.','Office','assets/images/ba-office-before.jpg','assets/images/ba-office-after.jpg',true,1 where not exists (select 1 from public.gallery where title='Open-plan office');
insert into public.gallery (title,description,category,before_url,after_url,illustrative,sort_order) select 'Commercial washroom','Counters, fixtures, stalls and tile floors.','Washroom','assets/images/ba-washroom-before.jpg','assets/images/ba-washroom-after.jpg',true,2 where not exists (select 1 from public.gallery where title='Commercial washroom');
insert into public.gallery (title,description,category,before_url,after_url,illustrative,sort_order) select 'Hard floor restoration','Dull, scuffed flooring compared with a polished finish.','Floor Care','assets/images/ba-floor-before.jpg','assets/images/ba-floor-after.jpg',true,3 where not exists (select 1 from public.gallery where title='Hard floor restoration');
insert into public.website_settings (key,value) values ('company','{"name": "Apex Pro Cleaning Services Inc.", "tagline": "Cleaning Beyond Expectation", "phone": "+1 (825) 865-6315", "email": "apexprocleaningedm@gmail.com", "service_area": "Edmonton & Surrounding Areas, Alberta", "instagram_handle": "@apexprocleaning.edmonton", "instagram_url": "https://www.instagram.com/apexprocleaning.edmonton/", "facebook_name": "Apex Pro cleaning services", "facebook_url": "", "logo_url": "assets/logo/logo-wordmark.png", "currency_label": ""}'::jsonb) on conflict (key) do nothing;
insert into public.website_settings (key,value) values ('homepage','{"hero_heading": "A CLEANER SPACE. A HIGHER STANDARD.", "hero_description": "Professional residential and commercial cleaning solutions designed to create cleaner, healthier and more welcoming environments.", "hero_image": "assets/images/hero-team.jpg", "values": [{"title": "Professional & Trusted", "text": "Courteous, respectful conduct in your home or workplace."}, {"title": "Reliable Service", "text": "Clear arrangements and a schedule that suits you."}, {"title": "Attention to Detail", "text": "We do not just clean. We care about how the space is left."}, {"title": "Non-Toxic Cleaning", "text": "Eco-friendly products chosen with families, pets and the environment in mind."}, {"title": "Safe & Hygienic Spaces", "text": "A cleaner space for healthier everyday living."}], "sections": [{"id": "values", "enabled": true}, {"id": "services", "enabled": true}, {"id": "packages", "enabled": true}, {"id": "transformations", "enabled": true}, {"id": "contact", "enabled": true}]}'::jsonb) on conflict (key) do nothing;
insert into public.website_settings (key,value) values ('seo','{}'::jsonb) on conflict (key) do nothing;
