-- Christmas monsters (Rafael's art), for the Christmas event (1 Dec – 1 Jan):
--  34 Santa-Couch Krampus: every group's boss in Christmas week (week of 21 Dec), a catchable legend that CAN evolve
--     (Iron-Sleigh Krampus, its own signature move).
--  35–38 Gingerbread Loafer, Gift-Wrap Mimic, Tinsel Elf, Mulled-Wine Snowman: only turn up during the event, as one of the
--     surprise monsters on wild tower floors (30% of fights, alongside the December monsters). Caught ones stay for good.
--  The dex shows 34–38 while the event runs, and afterwards only the ones you've caught.
-- Applied by GitHub Actions. Safe to run more than once.

insert into moves (id, en, zh, type, stat, power, effect, effect_val, uses, req_kind, req_val, desc_en, desc_zh, sort) values
  ('eggnog_coma',      'Eggnog Coma',      '蛋酒昏迷',   'strength',  'atk', 80, 'lock',     1,    null, 'monster', 0, 'One more glass, then a three-hour nap.', '飲多杯，然後瞓三個鐘。', 540),
  ('hot_cocoa_sip',    'Hot Cocoa Sip',    '熱朱古力',   'normal',    'none', 0, 'heal',     0.3,  null, 'monster', 0, 'Too cosy to leave the sofa.', '太舒服，唔想離開梳化。', 541),
  ('ribbon_tangler',   'Ribbon Tangler',   '絲帶纏身',   'normal',    'atk', 45, 'lock',     1,    null, 'monster', 0, 'Three hours of unwrapping instead of legs.', '拆禮物拆咗三個鐘，冇練腳。', 542),
  ('fairy_light_snare','Fairy-Light Snare','燈串陷阱',   'climbing',  'tec', 50, 'flinch',   0.25, null, 'monster', 0, 'Tangled up until January.', '纏到一月先解得開。', 543),
  ('tipsy_melt',       'Tipsy Melt',       '微醺融化',   'endurance', 'spd', 50, 'crit',     0.2,  null, 'monster', 0, 'Too many parties, zero cardio.', '派對太多，零帶氧。', 544),
  ('iron_sleigh',      'Iron Sleigh',      '鋼鐵雪橇',   'strength',  'atk', 100,'recoil',   0.1,  2,    'monster', 0, 'A sleigh full of plates.', '成架雪橇都係槓片。', 545),
  ('candy_cane_clean', 'Candy-Cane Clean', '拐杖糖上膊', 'strength',  'atk', 85, 'crit',     0.2,  3,    'monster', 0, 'A candy-cane barbell, cleaned overhead.', '拐杖糖槓鈴，一下上膊。', 546),
  ('fresh_gear_slam',  'Fresh-Gear Slam',  '新裝備重擊', 'normal',    'atk', 80, 'flinch',   0.2,  3,    'monster', 0, 'New kit for Christmas, used at once.', '聖誕新裝備，即刻用。', 547),
  ('chimney_pull_up',  'Chimney Pull-Up',  '煙囪引體',   'climbing',  'tec', 85, 'crit',     0.2,  3,    'monster', 0, 'Up the chimney, one rep at a time.', '一下一下引上煙囪。', 548),
  ('cold_plunge',      'Cold Plunge',      '冰浴',       'endurance', 'none', 0, 'heal_buff',0.3,  2,    'monster', 0, 'An ice bath: heal, attack and defence up.', '浸冰浴：回血，攻擊同防禦都升。', 549)
on conflict (id) do update set en = excluded.en, zh = excluded.zh, type = excluded.type, stat = excluded.stat, power = excluded.power,
  effect = excluded.effect, effect_val = excluded.effect_val, uses = excluded.uses, desc_en = excluded.desc_en, desc_zh = excluded.desc_zh, sort = excluded.sort;

insert into monsters (idx, en, zh, type, hp, atk, def, spd, tec, moves, catch_rate, boss, raid, evo_en, evo_zh, sig_move, ratios) values
  (34, 'Santa-Couch Krampus', '聖誕懶鬼坎卜斯', 'strength',  100, 34, 26, 14, 18, '{eggnog_coma,second_helping,snack_breath,couch_sink}', 0, false, true, 'Iron-Sleigh Krampus', '鋼鐵雪橇坎卜斯', 'iron_sleigh', '{"hp": 1.45, "atk": 1.25, "def": 1.1, "spd": 0.6, "tec": 0.7}'),
  (35, 'Gingerbread Loafer',  '懶洋洋薑餅人',   'normal',    78, 22, 20, 14, 16, '{cushion_slam,hot_cocoa_sip,sugar_rush}',     0.4, false, false, 'Gingerbread Lifter', '鐵血薑餅人',   'candy_cane_clean', '{"hp": 1.3, "atk": 0.9, "def": 1.0, "spd": 0.7, "tec": 0.8}'),
  (36, 'Gift-Wrap Mimic',     '拆禮物怪',       'normal',    72, 24, 28, 12, 16, '{ribbon_tangler,bench_camp,doomscroll}',      0.4, false, false, 'Gym-Bag Knight',     '聖誕裝備騎士', 'fresh_gear_slam',  '{"hp": 1.15, "atk": 0.9, "def": 1.4, "spd": 0.6, "tec": 0.8}'),
  (37, 'Tinsel Elf',          '掛燈樹懶精靈',   'climbing',  56, 20, 15, 24, 30, '{fairy_light_snare,notif_ping,sugar_rush}', 0.4, false, false, 'Pull-Up Elf',        '單槓聖誕精靈', 'chimney_pull_up',  '{"hp": 0.9, "atk": 0.8, "def": 0.8, "spd": 1.1, "tec": 1.35}'),
  (38, 'Mulled-Wine Snowman', '微醺雪人',       'endurance', 60, 22, 18, 30, 16, '{tipsy_melt,alarm_blast,snooze}',            0.4, false, false, 'Ice-Bath Yeti',      '冰浴雪怪',     'cold_plunge',      '{"hp": 1.0, "atk": 0.9, "def": 0.9, "spd": 1.35, "tec": 0.8}')
on conflict (idx) do update set en = excluded.en, zh = excluded.zh, type = excluded.type, hp = excluded.hp, atk = excluded.atk, def = excluded.def,
  spd = excluded.spd, tec = excluded.tec, moves = excluded.moves, catch_rate = excluded.catch_rate, boss = excluded.boss, raid = excluded.raid,
  evo_en = excluded.evo_en, evo_zh = excluded.evo_zh, sig_move = excluded.sig_move, ratios = excluded.ratios;

-- surprise monsters on wild floors during the event: the 8 December ones and the 4 Christmas ones
create or replace function public.xmas_tower_snapshot(p_floor integer) returns jsonb language plpgsql volatile security definer set search_path to 'public' as $$
begin
  if public.xmas_live() and p_floor % 5 <> 0 and random() < 0.3 then
    return public.monster_snapshot((array[24, 25, 26, 27, 28, 29, 30, 31, 35, 36, 37, 38])[1 + floor(random() * 12)::int],
      public.tower_level(p_floor), public.tower_scale(p_floor), false) || jsonb_build_object('xmas', true);
  end if;
  return public.tower_snapshot(p_floor);
end $$;
revoke all on function public.xmas_tower_snapshot(integer) from public, anon, authenticated;

-- Christmas week (21–27 Dec): Krampus for every group. Otherwise as before (the Hotpot Cauldron from 7 Dec).
create or replace function public.raid_boss_idx(p_group uuid, p_week date) returns integer language sql immutable as $$
  select case when p_week = date '2026-12-21' then 34
    when p_week >= date '2026-12-07'
    then (array[18, 19, 20, 21, 22, 23, 33])[(extract(week from p_week)::int + abs(hashtext(p_group::text))) % 7 + 1]
    else 18 + (extract(week from p_week)::int + abs(hashtext(p_group::text))) % 6 end
$$;

-- December monsters are easier to catch during the event; the Christmas ones too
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
    * (case when public.xmas_live() and (sp.idx between 24 and 32 or sp.idx between 35 and 38) then 1.5 else 1 end) + 0.02);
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

CREATE OR REPLACE FUNCTION public.my_dex()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare u uuid := auth.uid(); normal int; boss int; evo int; dec int;
begin
  if u is null then return null; end if;
  select count(*) filter (where m.boss is false and m.idx < 24), count(*) filter (where m.boss and m.idx < 24), count(*) filter (where d.evolved),
         count(*) filter (where m.idx between 24 and 32)
    into normal, boss, evo, dec from pet_dex d join monsters m on m.idx = d.species where d.user_id = u;
  return jsonb_build_object(
    'species', (select jsonb_agg(jsonb_build_object('idx', m.idx, 'en', m.en, 'zh', m.zh, 'evo_en', m.evo_en, 'evo_zh', m.evo_zh, 'type', m.type, 'boss', m.boss,
        'caught', d.species is not null, 'evolved', coalesce(d.evolved, false), 'first', d.first_caught,
        'have', (select count(*) from pets p where p.user_id = u and p.species = m.idx), 'floors', public.species_floors(m.idx),
        'best_iv', (select max(((p.iv->>'hp')::numeric + (p.iv->>'atk')::numeric + (p.iv->>'def')::numeric + (p.iv->>'spd')::numeric + (p.iv->>'tec')::numeric) / 5)
                    from pets p where p.user_id = u and p.species = m.idx)) order by m.idx)
      from monsters m left join pet_dex d on d.species = m.idx and d.user_id = u where not m.raid and (m.idx < 24 or public.dec_live()) and (m.idx not between 34 and 38 or public.xmas_live() or d.species is not null)),
    'legend', (select jsonb_agg(jsonb_build_object('idx', m.idx, 'en', m.en, 'zh', m.zh, 'type', m.type, 'caught', d.species is not null, 'first', d.first_caught,
        'have', (select count(*) from pets p where p.user_id = u and p.species = m.idx)) order by m.idx)
      from monsters m left join pet_dex d on d.species = m.idx and d.user_id = u where m.raid and (m.idx < 24 or public.dec_live()) and (m.idx not between 34 and 38 or public.xmas_live() or d.species is not null)),
    'sets', jsonb_build_array(
      jsonb_build_object('id', 'normal', 'have', normal, 'need', 12, 'coins', 150, 'xp', 100, 'claimed', exists (select 1 from rewards where user_id = u and ref = 'dex:normal')),
      jsonb_build_object('id', 'boss', 'have', boss, 'need', 6, 'coins', 250, 'xp', 150, 'claimed', exists (select 1 from rewards where user_id = u and ref = 'dex:boss')),
      jsonb_build_object('id', 'evo', 'have', evo, 'need', 6, 'coins', 200, 'xp', 100, 'claimed', exists (select 1 from rewards where user_id = u and ref = 'dex:evo')))
      || case when public.dec_live() then jsonb_build_array(jsonb_build_object('id', 'dec', 'have', dec, 'need', 9, 'coins', 300, 'xp', 200, 'claimed', exists (select 1 from rewards where user_id = u and ref = 'dex:dec'))) else '[]'::jsonb end);
end $function$;

-- the "catch 3" quest counts the Christmas monsters too
create or replace function public.xmas_quests(u uuid) returns jsonb language sql stable security definer set search_path to 'public' as $$
  with w as (select public.xmas_start() s, public.xmas_end() e)
  select jsonb_build_array(
    jsonb_build_object('id', 'catch3', 'need', 3, 'coins', 150, 'xp', 100, 'items', '{"ultra_ball": 1}'::jsonb,
      'have', (select count(*) from pets, w where user_id = u and species between 24 and 38 and caught_at >= w.s and caught_at < w.e)),
    jsonb_build_object('id', 'days12', 'need', 12, 'coins', 250, 'xp', 200, 'items', '{"streak_shield": 1}'::jsonb,
      'have', (select count(distinct (created_at at time zone 'Europe/London')::date) from checkins, w where user_id = u and created_at >= w.s and created_at < w.e)),
    jsonb_build_object('id', 'tower10', 'need', 10, 'coins', 100, 'xp', 80, 'items', '{"great_ball": 2}'::jsonb,
      'have', (select count(*) from battles, w where a = u and kind = 'tower' and status = 'done' and winner_side = 'a' and created_at >= w.s and created_at < w.e)),
    jsonb_build_object('id', 'raid5', 'need', 5, 'coins', 120, 'xp', 100, 'items', '{"steak": 1}'::jsonb,
      'have', (select count(*) from battles, w where a = u and kind = 'raid' and status = 'done' and created_at >= w.s and created_at < w.e)))
$$;
revoke all on function public.xmas_quests(uuid) from public, anon, authenticated;
