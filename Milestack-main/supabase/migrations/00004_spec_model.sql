-- ============================================================================
-- 00004_spec_model.sql
--
-- Target Postgres model for the escrow demo in lib/spec/store.ts. The demo
-- currently runs on an in-process store; when this migration is applied, the
-- store functions map to these tables one-to-one.
-- ============================================================================

do $$ begin
  create type public.provider_kind as enum ('github', 'figma');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.provider_rule as enum ('pr_merged', 'release_published', 'page_exists_with_version');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.spec_milestone_status as enum (
    'DRAFT', 'FUNDED', 'EVIDENCE_SUBMITTED', 'CHANGES_REQUESTED', 'RELEASED', 'DISPUTED', 'RESOLVED_SPLIT'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.spec_dispute_status as enum ('OPEN', 'RESOLVED_SPLIT', 'RESOLVED_FREELANCER', 'RESOLVED_CLIENT');
exception when duplicate_object then null; end $$;

-- profiles ------------------------------------------------------------------
create table if not exists public.profiles (
  id               uuid primary key references auth.users (id) on delete cascade,
  role             public.user_role not null,
  full_name        text,
  email            text not null,
  github_username  text,
  stripe_account_id text,
  created_at       timestamptz not null default now()
);

-- projects ------------------------------------------------------------------
create table if not exists public.escrow_projects (
  id                  uuid primary key default gen_random_uuid(),
  client_id           uuid not null references public.profiles (id),
  freelancer_id       uuid not null references public.profiles (id),
  title               text not null,
  description         text not null default '',
  github_repo         text not null,
  github_webhook_secret text,
  figma_file_key      text not null default '',
  total_amount_cents  integer not null check (total_amount_cents >= 0),
  status              public.project_status not null default 'draft',
  created_at          timestamptz not null default now()
);

-- milestones ----------------------------------------------------------------
create table if not exists public.escrow_milestones (
  id                    uuid primary key default gen_random_uuid(),
  project_id            uuid not null references public.escrow_projects (id) on delete cascade,
  title                 text not null,
  order_index           integer not null,
  amount_cents          integer not null check (amount_cents > 0),
  deadline              timestamptz,
  review_window_hours   integer not null default 72 check (review_window_hours between 1 and 720),
  criteria              jsonb not null,
  status                public.spec_milestone_status not null default 'DRAFT',
  submitted_at          timestamptz,
  auto_release_at       timestamptz,
  evidence_snapshot     jsonb,
  stripe_transfer_id    text,
  resolution_freelancer_pct integer,
  created_at            timestamptz not null default now(),
  unique (project_id, order_index)
);

create index if not exists escrow_milestones_project_idx on public.escrow_milestones (project_id);
create index if not exists escrow_milestones_auto_release_idx
  on public.escrow_milestones (auto_release_at) where status = 'EVIDENCE_SUBMITTED';

-- webhook_events — idempotency ledger for GitHub/Figma/Stripe deliveries.
create table if not exists public.webhook_events (
  event_id     text primary key,
  source       text not null,
  processed_at timestamptz not null default now()
);

-- disputes ------------------------------------------------------------------
create table if not exists public.escrow_disputes (
  id                      uuid primary key default gen_random_uuid(),
  milestone_id            uuid not null references public.escrow_milestones (id) on delete cascade,
  raised_by               uuid not null references public.profiles (id),
  reason                  text not null,
  proposed_freelancer_pct integer not null default 50 check (proposed_freelancer_pct between 0 and 100),
  ai_summary              jsonb,
  status                  public.spec_dispute_status not null default 'OPEN',
  final_freelancer_pct    integer check (final_freelancer_pct between 0 and 100),
  created_at              timestamptz not null default now()
);

create unique index if not exists escrow_disputes_one_open_per_milestone
  on public.escrow_disputes (milestone_id) where status = 'OPEN';

create table if not exists public.dispute_messages (
  id             uuid primary key default gen_random_uuid(),
  dispute_id     uuid not null references public.escrow_disputes (id) on delete cascade,
  sender_id      uuid not null references public.profiles (id),
  message        text not null,
  attachment_url text,
  created_at     timestamptz not null default now()
);

alter table public.profiles           enable row level security;
alter table public.escrow_projects    enable row level security;
alter table public.escrow_milestones  enable row level security;
alter table public.escrow_disputes    enable row level security;
alter table public.dispute_messages   enable row level security;

-- Members read their own project rows; money writes stay server-side.
create policy "profiles_self" on public.profiles for select to authenticated
  using (id = auth.uid());

create policy "escrow_projects_member" on public.escrow_projects for select to authenticated
  using (client_id = auth.uid() or freelancer_id = auth.uid());

create policy "escrow_milestones_member" on public.escrow_milestones for select to authenticated
  using (exists (
    select 1 from public.escrow_projects p
    where p.id = project_id and (p.client_id = auth.uid() or p.freelancer_id = auth.uid())
  ));

create policy "escrow_disputes_member" on public.escrow_disputes for select to authenticated
  using (exists (
    select 1 from public.escrow_milestones m
    join public.escrow_projects p on p.id = m.project_id
    where m.id = milestone_id and (p.client_id = auth.uid() or p.freelancer_id = auth.uid())
  ));

create policy "dispute_messages_member" on public.dispute_messages for select to authenticated
  using (exists (
    select 1 from public.escrow_disputes d
    join public.escrow_milestones m on m.id = d.milestone_id
    join public.escrow_projects p on p.id = m.project_id
    where d.id = dispute_id and (p.client_id = auth.uid() or p.freelancer_id = auth.uid())
  ));

alter publication supabase_realtime add table public.escrow_milestones;
