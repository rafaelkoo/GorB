-- Group boss finishing zone: if the group boss had 10% HP or less left before your attack, how well you fight counts
-- double (up to 120 on top of the 70 for showing up, reaching the max at damage equal to your HP instead of twice it).
-- Saved on the battle as state.finish. Applied by GitHub Actions. Safe to run more than once.

CREATE OR REPLACE FUNCTION public.raid_finish(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare bt battles; gb jsonb; kill boolean; dealt int; m numeric; perf numeric; counts int; team_hp int; pets int; bonus numeric;
begin
  select * into bt from battles where id = p_id;
  dealt := greatest(0, (bt.state->'max'->>'b')::int - (bt.state->'hp'->>'b')::int);
  -- measured against YOUR HP (a raid is 8 moves whoever makes them), so stronger trainers score more
  team_hp := coalesce((public.party_me(bt.snap->'party')->>'hp')::int, (bt.state->'max'->>'a')::int);
  pets := greatest(0, coalesce(jsonb_array_length(bt.snap->'party'), 1) - 1);
  -- +10% a pet, +15% for an evolved one
  bonus := 1 + 0.1 * pets + 0.05 * (select count(*) from jsonb_array_elements(bt.snap->'party') x where (x->>'evolved')::boolean);
  -- the finishing zone: when the group boss had 10% or less left before this attack, fighting well counts double
  -- (up to 120 instead of 60, and it fills twice as fast), so a strong last hit can finish it off
  gb := public.group_boss(bt.group_id, bt.week);
  kill := coalesce((gb->>'hp')::numeric, 0) > 0 and ((gb->>'hp')::numeric - (gb->>'dmg')::numeric) <= 0.1 * (gb->>'hp')::numeric;
  perf := case when kill then least(2, dealt / greatest(1, 1.0 * team_hp)) else least(1, dealt / greatest(1, 2.0 * team_hp)) end;
  m := public.underdog_mult(bt.group_id, bt.a);
  counts := round((70 + 60 * perf) * bonus * m);
  update battles set state = state || jsonb_build_object('dealt', dealt, 'finish', kill, 'perf', round(perf, 2), 'mult', m, 'pets', pets, 'team_bonus', bonus, 'evolved_pets', (select count(*) from jsonb_array_elements(bt.snap->'party') x where (x->>'evolved')::boolean), 'counts', counts, 'coins', 5 + counts / 20) where id = p_id;
  insert into rewards (user_id, kind, ref, xp, coins, meta)
  values (bt.a, 'raid', 'raid:' || p_id, 10, 5 + counts / 20, jsonb_build_object('group', bt.group_id, 'counts', counts))
  on conflict do nothing;
end $function$;

-- Fix: the group boss's HP only took (70 + 60 × perf) × underdog from each attack and left out the pet bonus
-- (+10% a pet, +15% an evolved one) that raid_finish works out and the battle screen's bar showed. Now it counts,
-- for this week's attacks too.
create or replace function public.raid_counts(p_state jsonb, p_group uuid, p_user uuid) returns integer
language sql stable security definer set search_path to 'public' as $$
  select round((70 + 60 * coalesce((p_state->>'perf')::numeric, 0)) * coalesce((p_state->>'team_bonus')::numeric, 1)
    * public.underdog_mult(p_group, p_user))::int
$$;
