-- PostgreSQL's regex repetition bounds cannot exceed 255. Validate the UPI
-- local-part and total length separately instead of using {2,256}.
create or replace function public.users_update_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return new;
  end if;

  if new.id is distinct from old.id
     or new.email is distinct from old.email
     or new.created_at <> old.created_at then
    raise exception 'Only your name, GitHub username, UPI ID and role label can be edited.';
  end if;

  if new.role <> old.role
     and new.role <> (auth.jwt() -> 'user_metadata' ->> 'role')::public.user_role then
    raise exception 'Your role can only be set to the role chosen at sign-up.';
  end if;

  if new.upi_id is distinct from old.upi_id
     and new.upi_id is not null
     and (
       char_length(new.upi_id) > 256
       or new.upi_id !~ '^[a-zA-Z0-9._-]+@[a-zA-Z]+$'
       or char_length(split_part(new.upi_id, '@', 1)) < 2
       or char_length(split_part(new.upi_id, '@', 2)) not between 2 and 64
     ) then
    raise exception 'Invalid UPI ID — expected a VPA like name@bank.';
  end if;

  return new;
end;
$$;
