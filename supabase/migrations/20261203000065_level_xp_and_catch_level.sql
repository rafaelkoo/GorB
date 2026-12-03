-- Level matters:
--  * Beating a monster above your level gives more XP: +15% for each level it's above you, up to double. Tower floors
--    (first clear and replays), Boss Lair wins, and pet XP (each pet against its own level). Lower-level monsters give the usual.
--  * A caught pet keeps the level it was fought at (1–20) instead of starting at level 1.
-- Applied by GitHub Actions. Safe to run more than once.

create or replace function public.level_bonus(p_mine integer, p_theirs integer) returns numeric language sql immutable as $$
  select least(2, 1 + 0.15 * greatest(0, coalesce(p_theirs, 0) - coalesce(p_mine, p_theirs, 0)))::numeric
$$;

-- you against the monster in a fight: your own level (not a pet's) when you fight with a team
create or replace function public.battle_level_bonus(bt battles) returns numeric language sql stable as $$
  select public.level_bonus(coalesce((public.party_me(bt.snap->'party')->>'level')::int, (bt.snap->'a'->>'level')::int), (bt.snap->'b'->>'level')::int)
$$;

CREATE OR REPLACE FUNCTION public.tower_finish(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare bt battles; fx int; fc int;
begin
  select * into bt from battles where id = p_id;
  if bt.winner_side is distinct from 'a' then return; end if;
  -- more XP for beating a monster above your level (+15% a level, up to double)
  fx := round((20 + 4 * bt.floor + (case when bt.floor % 5 = 0 then 30 else 0 end)) * public.battle_level_bonus(bt));
  fc := 5 + bt.floor + (case when bt.floor % 5 = 0 then 15 else 0 end);
  if coalesce((bt.state->>'replay')::boolean, false) then
    insert into rewards (user_id, kind, ref, xp, coins, meta)
    values (bt.a, 'tower', 'tower-replay:' || p_id, round(fx * 0.3), greatest(1, round(fc * 0.3)), jsonb_build_object('floor', bt.floor, 'replay', true, 'level_bonus', public.battle_level_bonus(bt)))
    on conflict do nothing;
    return;
  end if;
  update profiles set tower_floor = greatest(tower_floor, bt.floor) where id = bt.a;
  insert into rewards (user_id, kind, ref, xp, coins, meta)
  values (bt.a, 'tower', 'tower:' || bt.floor, fx, fc, jsonb_build_object('floor', bt.floor, 'level_bonus', public.battle_level_bonus(bt)))
  on conflict do nothing;
end $function$;

CREATE OR REPLACE FUNCTION public.lair_finish(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare bt battles;
begin
  select * into bt from battles where id = p_id;
  if bt.winner_side is distinct from 'a' or bt.state ? 'caught' then return; end if;
  insert into rewards (user_id, kind, ref, xp, coins, meta) values (bt.a, 'lair', 'lair:' || p_id, round(20 * public.battle_level_bonus(bt)), 15, jsonb_build_object('species', bt.species, 'level_bonus', public.battle_level_bonus(bt)))
  on conflict do nothing;
end $function$;

CREATE OR REPLACE FUNCTION public.pet_fight_xp()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare amt int; ready jsonb;
begin
  if new.kind not in ('tower', 'lair', 'raid') or old.status <> 'active' or new.status <> 'done' or new.snap->'party' is null then return new; end if;
  if (new.log->-1->>'t') = 'flee' then return new; end if;
  amt := case when new.winner_side = 'a' then 20 else 5 end;
  -- each pet's share grows with how far the monster is above that pet's own level (+15% a level, up to double)
  with gain as (
    select p.id, least(p.xp + round(amt * public.level_bonus(public.pet_level(p.xp), (new.snap->'b'->>'level')::int)), public.pet_level_xp(20)) as nxp, p.xp as oxp
    from pets p where p.user_id = new.a and p.id in (select (x->>'pet')::uuid from jsonb_array_elements(new.snap->'party') x where x ? 'pet')),
  up as (
    update pets p set xp = g.nxp from gain g where p.id = g.id
    returning p.id, p.species, p.nickname, p.xp, g.oxp, p.gym_days, p.evolved, p.keep_form, p.evo_skip_level)
  -- pets that just levelled up into being able to evolve (or levelled again while you said "not now")
  select coalesce(jsonb_agg(jsonb_build_object('pet', id, 'species', species, 'name', nickname, 'level', public.pet_level(xp))), '[]'::jsonb) into ready
  from up where species in (select idx from monsters where evo_en is not null) and not evolved and not keep_form and gym_days >= 20 and public.pet_level(xp) >= 10
    and public.pet_level(xp) > public.pet_level(oxp) and public.pet_level(xp) > evo_skip_level;
  new.state := new.state || jsonb_build_object('pet_xp', amt, 'evo_ready', ready);
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.battle_item(p_id uuid, p_item text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare bt battles; it shop_items; st jsonb; ev jsonb; sp monsters; frac numeric; chance numeric; amt int; pid uuid; iv jsonb; ok boolean; gb jsonb; gfrac numeric;
begin
  select * into bt from battles where id = p_id for update;
  if bt.id is null or bt.status <> 'active' or bt.turn is distinct from auth.uid() or bt.kind not in ('tower', 'lair', 'raid') then raise exception 'You can’t use items now'; end if;
  select * into it from shop_items where id = p_item;
  if it.id is null or not exists (select 1 from user_items where user_id = auth.uid() and item = p_item and qty > 0) then raise exception 'You don’t have that'; end if;
  st := bt.state;
  if bt.kind = 'raid' and it.kind <> 'ball' then raise exception 'Only balls in the group boss fight'; end if;
  if bt.kind = 'raid' and coalesce((st->>'threw')::boolean, false) then raise exception 'One ball per attack'; end if;
  if it.kind = 'potion' then
    if coalesce((st->>'items')::int, 0) >= 2 then raise exception 'Only 2 drinks a fight'; end if;
    amt := least((st->'max'->>'a')::int - (st->'hp'->>'a')::int, round((st->'max'->>'a')::int * it.val));
    st := jsonb_set(jsonb_set(st, '{hp,a}', to_jsonb((st->'hp'->>'a')::int + amt)), '{items}', to_jsonb(coalesce((st->>'items')::int, 0) + 1));
    ev := jsonb_build_object('t', 'item', 'who', 'a', 'item', p_item, 'heal', amt);
    update user_items set qty = qty - 1 where user_id = auth.uid() and item = p_item;
    update battles set state = st, turn = null, log = log || ev, updated_at = now(), last_move_at = now() where id = p_id;
    return jsonb_build_array(ev) || public.monster_turns(p_id);
  end if;
  -- a ball
  select * into sp from monsters where idx = (bt.snap->'b'->>'monster')::int;
  frac := (st->'hp'->>'b')::numeric / greatest(1, (st->'max'->>'b')::numeric);
  if bt.kind = 'raid' then
    -- the group boss: one ball per attack, tiny odds that rise as the group wears it down. Catching it
    -- doesn't end the boss: it ends your attack (your damage counts) and the boss fights on for everyone.
    gb := public.group_boss(bt.group_id);
    gfrac := greatest(0, (gb->>'hp')::numeric - (gb->>'dmg')::numeric) / greatest(1, (gb->>'hp')::numeric);
    chance := 0.002 * it.val * (1 + 6.5 * (1 - gfrac));   -- 0.2% × ball at full HP, up to 1.5% × ball as the group wears it down
    if exists (select 1 from catch_test where user_id = auth.uid()) then chance := 1; end if;   -- testing: always caught
    st := st || jsonb_build_object('threw', true);
  else
  chance := least(0.95, sp.catch_rate * it.val * (1 - frac) * 1.6 * (case when (bt.snap->'b'->>'elite')::boolean then 0.7 else 1 end)
    -- your first of a boss species is easier to catch
    * (case when sp.boss and not exists (select 1 from pets where user_id = auth.uid() and species = sp.idx) then 1.5 else 1 end) + 0.02);
  end if;
  ok := random() < chance;
  update user_items set qty = qty - 1 where user_id = auth.uid() and item = p_item;
  if ok then
    iv := jsonb_build_object('hp', round((random() * 0.4 - 0.2)::numeric, 3), 'atk', round((random() * 0.4 - 0.2)::numeric, 3), 'def', round((random() * 0.4 - 0.2)::numeric, 3),
      'spd', round((random() * 0.4 - 0.2)::numeric, 3), 'tec', round((random() * 0.4 - 0.2)::numeric, 3));
    -- a caught pet keeps the level it was fought at (1–20)
    insert into pets (user_id, species, iv, caught_in, xp) values (auth.uid(), sp.idx, iv, bt.kind,
      public.pet_level_xp(least(20, greatest(1, coalesce((bt.snap->'b'->>'level')::int, 1))))) returning id into pid;
    ev := jsonb_build_object('t', 'catch', 'who', 'a', 'item', p_item, 'ok', true, 'pet', pid, 'iv', iv, 'level', least(20, greatest(1, coalesce((bt.snap->'b'->>'level')::int, 1))), 'species', sp.idx, 'chance', round(chance, 3));
    update battles set state = jsonb_set(st, '{caught}', to_jsonb(pid)), status = 'done', winner_side = 'a', winner = bt.a, turn = null,
      log = log || ev, updated_at = now(), last_move_at = now() where id = p_id;
    if bt.kind = 'tower' then perform public.tower_finish(p_id); end if;
    if bt.kind = 'raid' then perform public.raid_finish(p_id); end if;   -- your damage so far still counts
    return jsonb_build_array(ev);
  end if;
  ev := jsonb_build_object('t', 'catch', 'who', 'a', 'item', p_item, 'ok', false, 'chance', round(chance, 3));
  update battles set state = st, turn = null, log = log || ev, updated_at = now(), last_move_at = now() where id = p_id;
  return jsonb_build_array(ev) || public.monster_turns(p_id);
end $function$;
