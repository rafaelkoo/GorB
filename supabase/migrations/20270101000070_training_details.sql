-- New training details (redesign, Jan 2027). Safe to run more than once.
--  * set kinds (to failure, drop set) and "reps left in the tank"
--  * warm-up sets, kept apart from workout_sets on purpose: rankings, PRs, XP, quests and the boss all
--    count workout_sets, so a warm-up can never count towards any of them
--  * private notes per exercise, body measurements and progress photos
--  * the game can be switched off (on for everyone here today, off for people who join later)
--  * body parts for the new library exercises, so the game stats know what they train

alter table public.workout_sets add column if not exists kind text;
alter table public.workout_sets add column if not exists rir smallint;
alter table public.workout_sets drop constraint if exists workout_sets_kind_ok;
alter table public.workout_sets add constraint workout_sets_kind_ok check (kind is null or kind in ('fail', 'drop'));
alter table public.workout_sets drop constraint if exists workout_sets_rir_ok;
alter table public.workout_sets add constraint workout_sets_rir_ok check (rir is null or rir between 0 and 3);

-- [{"e": exercise id, "kg": 40, "reps": 8}, …] for that day
alter table public.workouts add column if not exists warmups jsonb not null default '[]'::jsonb;
alter table public.workouts drop constraint if exists workouts_warmups_ok;
alter table public.workouts add constraint workouts_warmups_ok check (jsonb_typeof(warmups) = 'array' and pg_column_size(warmups) < 20000);

-- same rows as before plus kind and rir (the return type changes, so it has to be dropped first)
drop function if exists public.lift_history(uuid);
create function public.lift_history(p_user uuid)
returns table (performed_on date, exercise_id text, set_no int, weight_kg numeric, reps int, kind text, rir smallint)
language sql stable security definer set search_path = public as $$
  select w.performed_on, s.exercise_id, s.set_no, s.weight_kg, s.reps, s.kind, s.rir
  from workouts w join workout_sets s on s.workout_id = w.id
  where w.user_id = p_user and public.shares_group(p_user)
  order by w.performed_on, s.exercise_id, s.set_no;
$$;
revoke all on function public.lift_history(uuid) from public, anon;
grant execute on function public.lift_history(uuid) to authenticated;

-- ---------- private things: only ever yours, no sharing switch ----------
create table if not exists public.exercise_notes (
  user_id uuid not null references public.profiles (id) on delete cascade,
  exercise_id text not null check (char_length(exercise_id) between 1 and 40),
  note text not null check (char_length(note) between 1 and 200),
  updated_at timestamptz not null default now(),
  primary key (user_id, exercise_id)
);
create table if not exists public.body_measures (
  user_id uuid not null references public.profiles (id) on delete cascade,
  part text not null check (part in ('waist', 'chest', 'arm', 'thigh', 'hips', 'shoulders')),
  logged_on date not null default current_date,
  cm numeric(5, 1) not null check (cm between 10 and 250),
  primary key (user_id, part, logged_on)
);
create table if not exists public.progress_photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  path text not null unique check (split_part(path, '/', 1) = user_id::text),
  taken_on date not null default current_date,
  created_at timestamptz not null default now()
);
create index if not exists progress_photos_user_idx on public.progress_photos (user_id, taken_on);

alter table public.exercise_notes enable row level security;
alter table public.body_measures enable row level security;
alter table public.progress_photos enable row level security;
drop policy if exists "own notes" on public.exercise_notes;
create policy "own notes" on public.exercise_notes for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "own measures" on public.body_measures;
create policy "own measures" on public.body_measures for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "own progress photos" on public.progress_photos;
create policy "own progress photos" on public.progress_photos for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.exercise_notes, public.body_measures, public.progress_photos from anon;
grant select, insert, update, delete on public.exercise_notes, public.body_measures, public.progress_photos to authenticated;

-- a separate private bucket: nobody else in the group can open these, unlike check-in photos
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('progress', 'progress', false, 2097152, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "own progress files" on storage.objects;
create policy "own progress files" on storage.objects for all to authenticated
  using (bucket_id = 'progress' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'progress' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------- game switch ----------
-- everyone already here gets true; the default then flips so new people start without it
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'game_on') then
    alter table public.profiles add column game_on boolean not null default true;
    alter table public.profiles alter column game_on set default false;
  end if;
end $$;

-- ---------- body parts of the new library exercises ----------
insert into public.exercise_cat (id, cat) values
  ('db_bench','chest'), ('db_fly','chest'), ('inc_db_fly','chest'), ('dec_db_press','chest'), ('db_pullover','chest'), ('chest_press_mach','chest'),
  ('smith_bench','chest'), ('smith_incline','chest'), ('bb_incline','chest'), ('cable_press','chest'), ('high_cable_fly','chest'), ('inc_pushup','chest'),
  ('dec_pushup','chest'), ('diamond_pushup','chest'), ('band_press','chest'), ('bb_row','back'), ('pendlay_row','back'), ('rack_pull','back'),
  ('db_chest_row','back'), ('db_shrug','back'), ('assist_pullup','back'), ('mach_row','back'), ('high_row_mach','back'), ('one_arm_cable_row','back'),
  ('rev_pulldown','back'), ('one_arm_pulldown','back'), ('chinup','back'), ('inverted_row','back'), ('superman','back'), ('band_row','back'),
  ('front_squat','legs'), ('bb_lunge','legs'), ('box_squat','legs'), ('db_rdl','legs'), ('walk_lunge','legs'), ('db_squat','legs'),
  ('leg_ext','legs'), ('seated_leg_curl','legs'), ('abductor','legs'), ('smith_squat','legs'), ('hip_thrust_mach','legs'), ('cable_kickback_leg','legs'),
  ('cable_abduction','legs'), ('bw_squat','legs'), ('wall_sit','legs'), ('sl_bridge','legs'), ('kb_swing','legs'), ('kb_goblet','legs'),
  ('band_walk','legs'), ('seated_db_press','shoulders'), ('front_raise','shoulders'), ('bent_lateral','shoulders'), ('shoulder_press_mach','shoulders'), ('lateral_mach','shoulders'),
  ('cable_front_raise','shoulders'), ('cable_upright','shoulders'), ('push_press','shoulders'), ('pike_pushup','shoulders'), ('kb_press','shoulders'), ('band_pull_apart','shoulders'),
  ('ez_curl','arms'), ('ez_overhead','arms'), ('inc_hammer','arms'), ('db_overhead','arms'), ('zottman','arms'), ('rope_hammer','arms'),
  ('one_arm_pushdown','arms'), ('curl_mach','arms'), ('tri_mach','arms'), ('bench_dip','arms'), ('side_plank','core'), ('mtn_climber','core'),
  ('bicycle_crunch','core'), ('hang_knee','core'), ('v_up','core'), ('bird_dog','core'), ('crunch_mach','core'), ('cable_side_bend','core'),
  ('turkish_getup','core')
on conflict (id) do update set cat = excluded.cat;
