alter table public.milestones
  add column if not exists github_installation_id bigint
  check (github_installation_id > 0);

comment on column public.milestones.github_installation_id is
  'GitHub App installation ID learned from a verified webhook for this PR.';

create or replace function public.guard_milestone_github_installation_id()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    if tg_op = 'INSERT' and new.github_installation_id is not null then
      raise exception 'GitHub App installation IDs are managed by the server.';
    elsif tg_op = 'UPDATE'
      and new.github_installation_id is distinct from old.github_installation_id then
      raise exception 'GitHub App installation IDs are managed by the server.';
    end if;
  end if;
  return new;
end;
$$;

create trigger milestones_github_installation_guard
  before insert or update on public.milestones
  for each row execute function public.guard_milestone_github_installation_id();
