-- What a Supabase project already has before our first migration: its roles, logins (auth) and photo storage.
-- Only for the local test database (npm run dev). Never run this in Supabase.
begin;

create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;

create schema extensions;
create schema auth;
create schema storage;
create schema local_dev;
grant usage on schema public, extensions, auth, storage to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

create table auth.users (
  id                  uuid primary key default gen_random_uuid(),
  email               text not null unique,
  encrypted_password  text,
  email_confirmed_at  timestamptz,
  invited_at          timestamptz,
  last_sign_in_at     timestamptz,
  raw_app_meta_data   jsonb not null default '{"provider":"email","providers":["email"]}',
  raw_user_meta_data  jsonb not null default '{}',
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create table auth.refresh_tokens (
  token       text primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  session_id  uuid not null,
  created_at  timestamptz not null default now()
);
create table auth.email_links (
  token       text primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  type        text not null,
  expires_at  timestamptz not null default now() + interval '1 day'
);

create function auth.jwt() returns jsonb language sql stable
  as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
create function auth.role() returns text language sql stable as $$ select auth.jwt() ->> 'role' $$;

create table storage.buckets (
  id                  text primary key,
  name                text not null unique,
  public              boolean not null default false,
  file_size_limit     bigint,
  allowed_mime_types  text[],
  created_at          timestamptz not null default now()
);
create table storage.objects (
  id          uuid primary key default gen_random_uuid(),
  bucket_id   text not null references storage.buckets (id),
  name        text not null,
  owner       uuid,
  metadata    jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (bucket_id, name)
);
alter table storage.buckets enable row level security;
alter table storage.objects enable row level security;
grant all on storage.buckets, storage.objects to anon, authenticated, service_role;

-- which migrations this local database has had
create table local_dev.migrations (name text primary key, hash text not null, run_at timestamptz not null default now());

commit;
