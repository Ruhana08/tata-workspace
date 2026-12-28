-- Collaborative Data Workspace — Supabase / PostgreSQL Schema
-- Enforces role-based authorization (FR-028) & Private data isolation (FR-029, FR-040)

create extension if not exists "pgcrypto";

-- Profiles (auto-created on first auth login, FR-001)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  full_name text not null,
  phone text,
  business_name text,
  is_platform_owner boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create type public.project_visibility as enum ('Private', 'Restricted', 'Public');
create type public.member_role as enum ('Owner', 'Editor', 'Viewer');

-- Projects
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  table_name text not null,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  visibility public.project_visibility not null default 'Private',
  modal_amount numeric(14, 2),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Project Columns (dynamic schema, FR-010, FR-021..025)
create table if not exists public.project_columns (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  col_key text not null,
  label text not null,
  data_type text not null check (data_type in ('text', 'number', 'currency', 'date', 'select')),
  is_required boolean not null default false,
  select_options text[] not null default '{}',
  is_hidden boolean not null default false,
  is_mobile_primary boolean not null default false,
  sort_order integer not null default 0,
  unique (project_id, col_key)
);

-- Project Members & Roles (FR-027, FR-028)
create table if not exists public.project_members (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  invited_email text not null,
  display_name text not null,
  role public.member_role not null default 'Viewer',
  created_at timestamptz not null default now(),
  unique (project_id, invited_email)
);

-- Dynamic Records with optimistic concurrency version (FR-017)
create table if not exists public.project_records (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  version integer not null default 1,
  updated_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Activity Logs (FR-032, FR-033)
create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  actor_id uuid references public.profiles (id),
  actor_name text not null,
  action text not null,
  object_summary text not null,
  created_at timestamptz not null default now()
);

-- Reviews & Ratings (FR-038)
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete set null,
  author_name text not null,
  rating integer not null check (rating between 1 and 5),
  comment text not null,
  created_at timestamptz not null default now()
);

-- Contact Form Reports (FR-039)
create table if not exists public.support_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete set null,
  author_name text not null,
  category text not null,
  subject text not null,
  message text not null,
  status text not null default 'Baru',
  created_at timestamptz not null default now()
);

-- ==========================================================================
-- Row Level Security (Strict Private Data Isolation)
-- Platform Owners do NOT bypass project RLS!
-- ==========================================================================
alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.project_columns enable row level security;
alter table public.project_members enable row level security;
alter table public.project_records enable row level security;
alter table public.activity_logs enable row level security;
alter table public.reviews enable row level security;
alter table public.support_reports enable row level security;

create or replace function public.has_project_role(p_project_id uuid, allowed public.member_role[])
returns boolean language sql security definer stable as $$
  select exists (
    select 1 from public.projects p
    where p.id = p_project_id and p.owner_id = auth.uid()
  ) or exists (
    select 1 from public.project_members m
    where m.project_id = p_project_id
      and m.user_id = auth.uid()
      and m.role = any(allowed)
  );
$$;

create policy "profiles_self_select" on public.profiles
  for select using (id = auth.uid() or exists (
    select 1 from public.profiles me where me.id = auth.uid() and me.is_platform_owner = true
  ));

create policy "profiles_self_update" on public.profiles
  for update using (id = auth.uid());

create policy "projects_select" on public.projects
  for select using (
    visibility = 'Public'
    or owner_id = auth.uid()
    or public.has_project_role(id, array['Owner','Editor','Viewer']::public.member_role[])
  );

create policy "projects_insert" on public.projects
  for insert with check (owner_id = auth.uid());

create policy "projects_update_owner" on public.projects
  for update using (owner_id = auth.uid());

create policy "projects_delete_owner" on public.projects
  for delete using (owner_id = auth.uid());

create policy "records_select" on public.project_records
  for select using (
    exists (select 1 from public.projects p where p.id = project_id and p.visibility = 'Public')
    or public.has_project_role(project_id, array['Owner','Editor','Viewer']::public.member_role[])
  );

create policy "records_write_editor" on public.project_records
  for all using (
    public.has_project_role(project_id, array['Owner','Editor']::public.member_role[])
  )
  with check (
    public.has_project_role(project_id, array['Owner','Editor']::public.member_role[])
  );

create policy "columns_select" on public.project_columns
  for select using (
    exists (select 1 from public.projects p where p.id = project_id and p.visibility = 'Public')
    or public.has_project_role(project_id, array['Owner','Editor','Viewer']::public.member_role[])
  );

create policy "columns_manage_owner" on public.project_columns
  for all using (public.has_project_role(project_id, array['Owner']::public.member_role[]));

create policy "logs_select_members" on public.activity_logs
  for select using (
    public.has_project_role(project_id, array['Owner','Editor','Viewer']::public.member_role[])
  );

create policy "reviews_insert_auth" on public.reviews
  for insert with check (auth.uid() is not null);

create policy "reviews_select_owner" on public.reviews
  for select using (
    user_id = auth.uid() or exists (
      select 1 from public.profiles me where me.id = auth.uid() and me.is_platform_owner = true
    )
  );

create policy "reports_insert_auth" on public.support_reports
  for insert with check (auth.uid() is not null);

create policy "reports_select_owner" on public.support_reports
  for select using (
    user_id = auth.uid() or exists (
      select 1 from public.profiles me where me.id = auth.uid() and me.is_platform_owner = true
    )
  );

-- Enable Realtime on records & activity logs (FR-031)
-- alter publication supabase_realtime add table public.project_records;
-- alter publication supabase_realtime add table public.activity_logs;
