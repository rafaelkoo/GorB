-- Christmas monsters by ticket, not by chance (Rafael): the 4 Christmas tower monsters (35–38) no longer turn up at random.
-- Event quests (and new daily event quests) give Christmas tickets 🎟️; a ticket buys a fight against the Christmas monster
-- YOU pick (`xmas_fight`), matched to your strength, and you can catch it (1.5× easier during the event). Ends with the event.
--  * Daily event quests (`xmas_daily`): check in today → 1 ticket; win a tower fight today → 1 ticket.
--  * Each event quest now also gives 2 tickets.
-- The December monsters (24–31) still turn up on 30% of wild tower fights.
-- Applied by GitHub Actions. Safe to run more than once.

-- the ticket is an item (not for sale: shop_buy refuses kind 'event', the shop hides it)
insert into shop_items (id, en, zh, kind, price, val, sort, desc_en, desc_zh)
values ('xmas_ticket', 'Christmas Ticket', '聖誕飛', 'event', 0, null, 900, 'Fight a Christmas monster of your choice (Christmas event).', '揀一隻聖誕怪物嚟打（聖誕活動）。')
on conflict (id) do update set en = excluded.en, zh = excluded.zh, kind = excluded.kind, price = excluded.price, desc_en = excluded.desc_en, desc_zh = excluded.desc_zh;

create or replace function public.xmas_tower_snapshot(p_floor integer) returns jsonb language plpgsql volatile security definer set search_path to 'public' as $$
begin
  if public.xmas_live() and p_floor % 5 <> 0 and random() < 0.3 then
    return public.monster_snapshot(24 + floor(random() * 8)::int, public.tower_level(p_floor), public.tower_scale(p_floor), false) || jsonb_build_object('xmas', true);
  end if;
  return public.tower_snapshot(p_floor);
end $$;
revoke all on function public.xmas_tower_snapshot(integer) from public, anon, authenticated;

-- the event quests: as before, plus 2 tickets each
create or replace function public.xmas_quests(u uuid) returns jsonb language sql stable security definer set search_path to 'public' as $$
  with w as (select public.xmas_start() s, public.xmas_end() e)
  select jsonb_build_array(
    jsonb_build_object('id', 'catch3', 'need', 3, 'coins', 150, 'xp', 100, 'items', '{"ultra_ball": 1, "xmas_ticket": 2}'::jsonb,
      'have', (select count(*) from pets, w where user_id = u and species between 24 and 38 and caught_at >= w.s and caught_at < w.e)),
    jsonb_build_object('id', 'days12', 'need', 12, 'coins', 250, 'xp', 200, 'items', '{"streak_shield": 1, "xmas_ticket": 2}'::jsonb,
      'have', (select count(distinct (created_at at time zone 'Europe/London')::date) from checkins, w where user_id = u and created_at >= w.s and created_at < w.e)),
    jsonb_build_object('id', 'tower10', 'need', 10, 'coins', 100, 'xp', 80, 'items', '{"great_ball": 2, "xmas_ticket": 2}'::jsonb,
      'have', (select count(*) from battles, w where a = u and kind = 'tower' and status = 'done' and winner_side = 'a' and created_at >= w.s and created_at < w.e)),
    jsonb_build_object('id', 'raid5', 'need', 5, 'coins', 120, 'xp', 100, 'items', '{"steak": 1, "xmas_ticket": 2}'::jsonb,
      'have', (select count(*) from battles, w where a = u and kind = 'raid' and status = 'done' and created_at >= w.s and created_at < w.e)))
$$;
revoke all on function public.xmas_quests(uuid) from public, anon, authenticated;

-- today's event quests: one ticket each, every day of the event
create or replace function public.xmas_daily(u uuid) returns jsonb language sql stable security definer set search_path to 'public' as $$
  with d as (select (now() at time zone 'Europe/London')::date d)
  select jsonb_build_array(
    jsonb_build_object('id', 'checkin', 'need', 1, 'items', '{"xmas_ticket": 1}'::jsonb,
      'have', (select count(*) from checkins, d where user_id = u and (created_at at time zone 'Europe/London')::date = d.d),
      'claimed', exists (select 1 from rewards, d where user_id = u and ref = 'xmas:d:checkin:' || d.d)),
    jsonb_build_object('id', 'tower', 'need', 1, 'items', '{"xmas_ticket": 1}'::jsonb,
      'have', (select count(*) from battles, d where a = u and kind = 'tower' and status = 'done' and winner_side = 'a' and (created_at at time zone 'Europe/London')::date = d.d),
      'claimed', exists (select 1 from rewards, d where user_id = u and ref = 'xmas:d:tower:' || d.d)))
$$;
revoke all on function public.xmas_daily(uuid) from public, anon, authenticated;

create or replace function public.xmas_claim_daily(p_quest text) returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare u uuid := auth.uid(); d date := (now() at time zone 'Europe/London')::date; q jsonb;
begin
  if u is null then raise exception 'Not signed in'; end if;
  if not public.xmas_live() then raise exception 'The Christmas event is over'; end if;
  select x into q from jsonb_array_elements(public.xmas_daily(u)) x where x->>'id' = p_quest;
  if q is null then raise exception 'No such quest'; end if;
  if (q->>'have')::int < (q->>'need')::int then raise exception 'Not done yet today'; end if;
  insert into rewards (user_id, kind, ref, xp, coins, meta) values (u, 'xmas', 'xmas:d:' || p_quest || ':' || d, 0, 0, jsonb_build_object('items', q->'items'))
  on conflict do nothing;
  if not found then raise exception 'Already claimed today'; end if;
  perform public.give_items(u, q->'items');
  return jsonb_build_object('items', q->'items');
end $$;
grant execute on function public.xmas_claim_daily(text) to authenticated;

-- a Christmas ticket: fight the Christmas monster you pick, matched to you; catch it with your balls
create or replace function public.xmas_fight(p_species integer) returns uuid language plpgsql security definer set search_path to 'public' as $$
declare sp monsters; party jsonb; o jsonb; sb jsonb; bid uuid; first text; best numeric;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if not public.xmas_live() then raise exception 'The Christmas event is over'; end if;
  select id into bid from battles where a = auth.uid() and kind = 'lair' and status = 'active' limit 1;
  if bid is not null then return bid; end if;   -- finish the fight you're in first
  select * into sp from monsters where idx = p_species and idx between 35 and 38;
  if sp.idx is null then raise exception 'Pick one of the Christmas monsters'; end if;
  update user_items set qty = qty - 1 where user_id = auth.uid() and item = 'xmas_ticket' and qty > 0;
  if not found then raise exception 'No Christmas tickets left: finish a Christmas quest to get one'; end if;
  party := public.party_snapshot(auth.uid()); o := public.party_me(party);
  -- matched to you like the Boss Lair, a bit gentler (it's a wild monster, not a boss)
  best := greatest((o->>'atk')::numeric, (o->>'spd')::numeric, (o->>'tec')::numeric) * 0.6
        / greatest((sp.ratios->>'atk')::numeric, (sp.ratios->>'spd')::numeric, (sp.ratios->>'tec')::numeric);
  sb := public.monster_snapshot(sp.idx, (o->>'level')::int, 1, false) || jsonb_build_object('xmas', true,
    'hp',  round((o->>'hp')::numeric  * (sp.ratios->>'hp')::numeric * 0.9),
    'def', round((o->>'def')::numeric * (sp.ratios->>'def')::numeric * 0.8),
    'atk', round(best * (sp.ratios->>'atk')::numeric), 'spd', round(best * (sp.ratios->>'spd')::numeric), 'tec', round(best * (sp.ratios->>'tec')::numeric));
  sb := public.scale_for_party(sb, jsonb_array_length(party));
  first := case when (party->0->>'spd')::int >= (sb->>'spd')::int then 'a' else 'b' end;
  insert into battles (kind, a, species, pay, status, turn, snap, state, log, last_move_at)
  values ('lair', auth.uid(), sp.idx, 'xmas', 'active', case when first = 'a' then auth.uid() end, jsonb_build_object('a', party->0, 'b', sb, 'party', party),
          public.party_state0(party, sb), jsonb_build_array(jsonb_build_object('t', 'start', 'first', first)), now())
  returning id into bid;
  perform public.monster_turns(bid);
  return bid;
end $$;
grant execute on function public.xmas_fight(integer) to authenticated;

create or replace function public.xmas_status() returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare u uuid := auth.uid(); d date := (now() at time zone 'Europe/London')::date; q jsonb;
begin
  if u is null then raise exception 'Not signed in'; end if;
  select coalesce(jsonb_agg(x || jsonb_build_object('claimed', exists (select 1 from rewards where user_id = u and ref = 'xmas:q:' || (x->>'id')))), '[]')
    into q from jsonb_array_elements(public.xmas_quests(u)) x;
  return jsonb_build_object('live', public.xmas_live(), 'ends', public.xmas_end(), 'today', d,
    'checked_in', exists (select 1 from checkins where user_id = u and (created_at at time zone 'Europe/London')::date = d),
    'gift', (select meta from rewards where user_id = u and ref = 'xmas:gift:' || d),
    'quests', q,
    'daily', public.xmas_daily(u),
    'tickets', coalesce((select qty from user_items where user_id = u and item = 'xmas_ticket'), 0),
    'monsters', (select jsonb_agg(jsonb_build_object('idx', idx, 'en', en, 'zh', zh, 'type', type, 'have', exists (select 1 from pets where user_id = u and species = idx)) order by idx) from monsters where idx between 35 and 38));
end $$;;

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
end $$;;

CREATE OR REPLACE FUNCTION public.shop_buy(p_item text, p_qty integer DEFAULT 1)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare it shop_items;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select * into it from shop_items where id = p_item;
  if it.id is null or it.kind = 'event' or p_qty < 1 or p_qty > 20 then raise exception 'Can’t buy that'; end if;
  if not public.spend_coins(auth.uid(), it.price * p_qty, p_item || ' ×' || p_qty) then raise exception 'Not enough coins'; end if;
  insert into user_items (user_id, item, qty) values (auth.uid(), p_item, p_qty)
  on conflict (user_id, item) do update set qty = user_items.qty + p_qty;
  return jsonb_build_object('coins', public.coins_of(auth.uid()), 'qty', (select qty from user_items where user_id = auth.uid() and item = p_item));
end $function$;
