-- For a calorie target that fits the person: how active ordinary days are, and how long a gym visit lasts.
-- They live in food_settings because that table is private to you (body_profiles can be shared with groups).
alter table public.food_settings add column if not exists activity text check (activity in ('sit', 'feet', 'labour'));
alter table public.food_settings add column if not exists gym_minutes smallint check (gym_minutes between 15 and 240);
