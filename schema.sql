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
