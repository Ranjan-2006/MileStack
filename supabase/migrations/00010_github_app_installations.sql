-- Maps logged-in MileStack users to GitHub App installations.
-- Installation IDs on milestones remain server-managed by 00009.
create table if not exists public.github_app_installations (
  id                    uuid primary key default gen_random_uuid(),
  user_id               uuid not null references public.users (id) on delete cascade,
  installation_id       bigint not null check (installation_id > 0),
  account_login         text,
  account_type          text,
  repository_selection  text,
  suspended_at          timestamptz,
  created_at             timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (user_id, installation_id)
);

create index github_app_installations_user_idx
  on public.github_app_installations (user_id);

alter table public.github_app_installations enable row level security;

create policy "github_app_installations_select_own"
  on public.github_app_installations for select
  to authenticated
  using (user_id = auth.uid());

grant select on public.github_app_installations to authenticated;
