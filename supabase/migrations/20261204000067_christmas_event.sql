-- Christmas event, 1 Dec 2026 – 1 Jan 2027 (London; over at 00:00 on 2 Jan). The December monsters stay afterwards.
--  * Daily present: the first time you open it on a day you've checked in (`xmas_gift`): coins, balls or food; Christmas Day is big.
--  * Event quests (`xmas_status`, `xmas_claim`): catch 3 December monsters, 12 gym days, win 10 tower fights, hit the group boss 5 times.
--  * Boosts while it's on: a wild tower floor has a 30% chance of a December monster instead (`xmas_tower_snapshot`),
--    December monsters are 1.5× easier to catch, tower coins +50%.
-- Applied by GitHub Actions. Safe to run more than once.

alter table public.rewards drop constraint if exists rewards_kind_check;
alter table public.rewards add constraint rewards_kind_check check (kind = any (array['chest', 'comeback', 'summon', 'boss', 'quest', 'season', 'battle', 'spend', 'tower', 'raid', 'lair', 'pet', 'dex', 'xmas']));

create or replace function public.xmas_start() returns timestamptz language sql immutable as $$ select timestamptz '2026-12-01 00:00 Europe/London' $$;
create or replace function public.xmas_end() returns timestamptz language sql immutable as $$ select timestamptz '2027-01-02 00:00 Europe/London' $$;
create or replace function public.xmas_live() returns boolean language sql stable as $$ select now() >= public.xmas_start() and now() < public.xmas_end() $$;

-- a wild floor during the event: 30% of fights meet a random December tower monster at that floor's strength
create or replace function public.xmas_tower_snapshot(p_floor integer) returns jsonb language plpgsql volatile security definer set search_path to 'public' as $$
begin
  if public.xmas_live() and p_floor % 5 <> 0 and random() < 0.3 then
    return public.monster_snapshot(24 + floor(random() * 8)::int, public.tower_level(p_floor), public.tower_scale(p_floor), false) || jsonb_build_object('xmas', true);
  end if;
  return public.tower_snapshot(p_floor);
end $$;
revoke all on function public.xmas_tower_snapshot(integer) from public, anon, authenticated;

create or replace function public.xmas_quests(u uuid) returns jsonb language sql stable security definer set search_path to 'public' as $$
  with w as (select public.xmas_start() s, public.xmas_end() e)
  select jsonb_build_array(
    jsonb_build_object('id', 'catch3', 'need', 3, 'coins', 150, 'xp', 100, 'items', '{"ultra_ball": 1}'::jsonb,
      'have', (select count(*) from pets, w where user_id = u and species between 24 and 33 and caught_at >= w.s and caught_at < w.e)),
    jsonb_build_object('id', 'days12', 'need', 12, 'coins', 250, 'xp', 200, 'items', '{"streak_shield": 1}'::jsonb,
      'have', (select count(distinct (created_at at time zone 'Europe/London')::date) from checkins, w where user_id = u and created_at >= w.s and created_at < w.e)),
    jsonb_build_object('id', 'tower10', 'need', 10, 'coins', 100, 'xp', 80, 'items', '{"great_ball": 2}'::jsonb,
      'have', (select count(*) from battles, w where a = u and kind = 'tower' and status = 'done' and winner_side = 'a' and created_at >= w.s and created_at < w.e)),
    jsonb_build_object('id', 'raid5', 'need', 5, 'coins', 120, 'xp', 100, 'items', '{"steak": 1}'::jsonb,
      'have', (select count(*) from battles, w where a = u and kind = 'raid' and status = 'done' and created_at >= w.s and created_at < w.e)))
$$;
revoke all on function public.xmas_quests(uuid) from public, anon, authenticated;

create or replace function public.xmas_status() returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare u uuid := auth.uid(); d date := (now() at time zone 'Europe/London')::date; q jsonb;
begin
  if u is null then raise exception 'Not signed in'; end if;
  select coalesce(jsonb_agg(x || jsonb_build_object('claimed', exists (select 1 from rewards where user_id = u and ref = 'xmas:q:' || (x->>'id')))), '[]')
    into q from jsonb_array_elements(public.xmas_quests(u)) x;
  return jsonb_build_object('live', public.xmas_live(), 'ends', public.xmas_end(), 'today', d,
    'checked_in', exists (select 1 from checkins where user_id = u and (created_at at time zone 'Europe/London')::date = d),
    'gift', (select meta from rewards where user_id = u and ref = 'xmas:gift:' || d),
    'quests', q);
end $$;
grant execute on function public.xmas_status() to authenticated;

-- give items from {"item": qty}
create or replace function public.give_items(u uuid, p_items jsonb) returns void language sql security definer set search_path to 'public' as $$
  insert into user_items (user_id, item, qty) select u, key, value::int from jsonb_each_text(p_items)
  on conflict (user_id, item) do update set qty = user_items.qty + excluded.qty
$$;
revoke all on function public.give_items(uuid, jsonb) from public, anon, authenticated;

create or replace function public.xmas_claim(p_quest text) returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare u uuid := auth.uid(); q jsonb;
begin
  if u is null then raise exception 'Not signed in'; end if;
  if now() >= public.xmas_end() + interval '7 days' then raise exception 'The Christmas event is over'; end if;   -- a week to claim after it ends
  select x into q from jsonb_array_elements(public.xmas_quests(u)) x where x->>'id' = p_quest;
  if q is null then raise exception 'No such quest'; end if;
  if (q->>'have')::int < (q->>'need')::int then raise exception 'Not done yet (% of %)', q->>'have', q->>'need'; end if;
  insert into rewards (user_id, kind, ref, xp, coins, meta) values (u, 'xmas', 'xmas:q:' || p_quest, (q->>'xp')::int, (q->>'coins')::int, jsonb_build_object('items', q->'items'))
  on conflict do nothing;
  if not found then raise exception 'Already claimed'; end if;
  perform public.give_items(u, q->'items');
  return jsonb_build_object('xp', q->'xp', 'coins', q->'coins', 'items', q->'items');
end $$;
grant execute on function public.xmas_claim(text) to authenticated;

-- today's present: once a day, on a day you've checked in
create or replace function public.xmas_gift() returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare u uuid := auth.uid(); d date := (now() at time zone 'Europe/London')::date; r numeric := random(); c int := 0; it jsonb := '{}'; g jsonb;
begin
  if u is null then raise exception 'Not signed in'; end if;
  if not public.xmas_live() then raise exception 'The Christmas event is over'; end if;
  if not exists (select 1 from checkins where user_id = u and (created_at at time zone 'Europe/London')::date = d) then
    raise exception 'Check in at the gym today to open today’s present'; end if;
  if d = date '2026-12-25' then c := 100; it := '{"ultra_ball": 2, "steak": 1}';
  elsif d = date '2027-01-01' then c := 60; it := '{"great_ball": 2}';
  elsif r < 0.4 then c := 15 + floor(random() * 21)::int;
  elsif r < 0.7 then it := '{"ball": 2}';
  elsif r < 0.85 then it := '{"protein_bar": 2}';
  elsif r < 0.95 then it := '{"great_ball": 1}';
  else c := 60; it := '{"steak": 1}'; end if;
  g := jsonb_build_object('coins', c, 'items', it, 'day', d);
  insert into rewards (user_id, kind, ref, xp, coins, meta) values (u, 'xmas', 'xmas:gift:' || d, 0, c, g) on conflict do nothing;
  if not found then raise exception 'You’ve already opened today’s present'; end if;
  perform public.give_items(u, it);
  return g;
end $$;
grant execute on function public.xmas_gift() to authenticated;

CREATE OR REPLACE FUNCTION public.tower_fight(p_floor integer DEFAULT NULL::integer)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare p profiles; f int; party jsonb; sb jsonb; bid uuid; first text;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select id into bid from battles where a = auth.uid() and kind = 'tower' and status = 'active' limit 1;
  if bid is not null then return bid; end if;
  perform public.daily_tickets(auth.uid());
  select * into p from profiles where id = auth.uid() for update;
  if p.tickets < 1 then raise exception 'No tickets left. You get 3 free tomorrow, or 3 more when you check in at the gym.'; end if;
  f := p.tower_floor + 1;
  if p_floor is not null and p_floor <> f then
    if p_floor < 1 or p_floor > p.tower_floor then raise exception 'You can replay floors you’ve cleared'; end if;
    f := p_floor;
  end if;
  party := public.party_snapshot(auth.uid());
  sb := public.scale_for_party(public.xmas_tower_snapshot(f), jsonb_array_length(party));
  first := case when (party->0->>'spd')::int >= (sb->>'spd')::int then 'a' else 'b' end;
  update profiles set tickets = tickets - 1 where id = auth.uid();
  insert into battles (kind, a, floor, status, turn, snap, state, log, last_move_at)
  values ('tower', auth.uid(), f, 'active', case when first = 'a' then auth.uid() end, jsonb_build_object('a', party->0, 'b', sb, 'party', party),
          public.party_state0(party, sb) || jsonb_build_object('replay', f <= p.tower_floor), jsonb_build_array(jsonb_build_object('t', 'start', 'first', first)), now())
  returning id into bid;
  perform public.monster_turns(bid);
  return bid;
end $function$;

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
  fc := round((5 + bt.floor + (case when bt.floor % 5 = 0 then 15 else 0 end)) * (case when public.xmas_live() then 1.5 else 1 end));   -- Christmas: +50% coins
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
    * (case when sp.boss and not exists (select 1 from pets where user_id = auth.uid() and species = sp.idx) then 1.5 else 1 end)
    -- Christmas: December monsters are easier to catch
    * (case when public.xmas_live() and sp.idx between 24 and 32 then 1.5 else 1 end) + 0.02);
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
