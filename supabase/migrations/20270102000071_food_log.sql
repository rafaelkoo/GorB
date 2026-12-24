-- Food log (Food tab). Safe to run more than once. Everything here is private: no groupmate can read it,
-- and nothing in rankings, quests or the game looks at it.
create table if not exists public.my_foods (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  serving_g numeric(6, 1) not null check (serving_g > 0 and serving_g <= 3000),
  kcal numeric(6, 1) not null check (kcal between 0 and 5000),          -- these four are for one serving
  protein numeric(5, 1) not null default 0 check (protein between 0 and 500),
  carbs numeric(5, 1) not null default 0 check (carbs between 0 and 1000),
  fat numeric(5, 1) not null default 0 check (fat between 0 and 500),
  created_at timestamptz not null default now()
);
create index if not exists my_foods_user_idx on public.my_foods (user_id);

-- what you ate: the numbers are stored with the entry, so changing a food later never rewrites the past
create table if not exists public.food_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null default current_date,
  meal text not null check (meal in ('breakfast', 'lunch', 'dinner', 'snack')),
  name text not null check (char_length(name) between 1 and 80),
  food_id text check (char_length(food_id) <= 60),
  grams numeric(6, 1) check (grams is null or (grams > 0 and grams <= 5000)),
  kcal numeric(6, 1) not null check (kcal between 0 and 10000),
  protein numeric(5, 1) not null default 0 check (protein between 0 and 1000),
  carbs numeric(5, 1) not null default 0 check (carbs between 0 and 2000),
  fat numeric(5, 1) not null default 0 check (fat between 0 and 1000),
  source text not null default 'search' check (source in ('search', 'own', 'quick', 'photo')),
  created_at timestamptz not null default now()
);
create index if not exists food_entries_user_day_idx on public.food_entries (user_id, day);

alter table public.my_foods enable row level security;
alter table public.food_entries enable row level security;
drop policy if exists "own foods" on public.my_foods;
create policy "own foods" on public.my_foods for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "own food entries" on public.food_entries;
create policy "own food entries" on public.food_entries for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.my_foods, public.food_entries from anon;
grant select, insert, update, delete on public.my_foods, public.food_entries to authenticated;

-- your own daily targets, and whether the Food tab shows. Kept in a private table rather than on
-- body_profiles or profiles, which groupmates can sometimes read.
create table if not exists public.food_settings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  show_tab boolean not null default true,
  kcal_target int check (kcal_target is null or kcal_target between 1200 and 6000),
  protein_target int check (protein_target is null or protein_target between 30 and 400),
  updated_at timestamptz not null default now()
);
-- everyone here today starts with the tab on; people who join later have no row, which means off
do $$ begin
  if not exists (select 1 from public.food_settings) then
    insert into public.food_settings (user_id) select id from public.profiles on conflict do nothing;
  end if;
end $$;
alter table public.food_settings enable row level security;
drop policy if exists "own food settings" on public.food_settings;
create policy "own food settings" on public.food_settings for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.food_settings from anon;
grant select, insert, update, delete on public.food_settings to authenticated;
