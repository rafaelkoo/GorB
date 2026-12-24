-- Food photo estimates (the food-photo Edge Function). Only a count is kept: the photo itself is never stored.
-- Nobody can read or write this from the app; the function uses the service role.
create table if not exists public.food_photo_uses (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  used_on date not null default (now() at time zone 'Europe/London')::date,
  created_at timestamptz not null default now()
);
create index if not exists food_photo_uses_day_idx on public.food_photo_uses (used_on, user_id);
alter table public.food_photo_uses enable row level security;
revoke all on public.food_photo_uses from anon, authenticated;

-- takes one go if there is one left. The lock stops two photos sent together from both taking the last one.
-- Returns how many you have left today, -1 when today's are used up, -2 when everyone's month is used up.
create or replace function public.food_photo_take(p_user uuid, p_day_max int, p_month_max int)
returns int language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'Europe/London')::date; n int;
begin
  perform pg_advisory_xact_lock(hashtext('food_photo'));
  select count(*) into n from food_photo_uses where used_on = d and user_id = p_user;
  if n >= p_day_max then return -1; end if;
  if (select count(*) from food_photo_uses where used_on >= date_trunc('month', d)::date) >= p_month_max then return -2; end if;
  insert into food_photo_uses (user_id) values (p_user);
  return p_day_max - n - 1;
end $$;
-- gives the go back when the AI didn't answer
create or replace function public.food_photo_return(p_user uuid)
returns void language sql security definer set search_path = public as $$
  delete from food_photo_uses where id = (select max(id) from food_photo_uses where user_id = p_user and used_on = (now() at time zone 'Europe/London')::date);
$$;
revoke all on function public.food_photo_take(uuid, int, int), public.food_photo_return(uuid) from public, anon, authenticated;
grant execute on function public.food_photo_take(uuid, int, int), public.food_photo_return(uuid) to service_role;
grant select, insert, delete on public.food_photo_uses to service_role;
