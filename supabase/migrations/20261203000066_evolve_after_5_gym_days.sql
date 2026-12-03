-- Evolving needs 5 gym days with the pet in your team (was 20). Still level 10.
-- Applied by GitHub Actions. Safe to run more than once.

CREATE OR REPLACE FUNCTION public.evolve_pet(p_pet uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare pt pets;
begin
  select * into pt from pets where id = p_pet and user_id = auth.uid() for update;
  if pt.id is null then raise exception 'Not your pet'; end if;
  if pt.evolved then raise exception 'Already evolved'; end if;
  if (select evo_en from monsters where idx = pt.species) is null then raise exception 'Legendary pets don’t evolve: at level 20 they learn their ultimate'; end if;
  if public.pet_level(pt.xp) < 10 then raise exception 'It needs to be level 10'; end if;
  if pt.gym_days < 5 then raise exception 'It needs 5 gym days in your team (it has %)', pt.gym_days; end if;
  update pets set evolved = true where id = p_pet;
  insert into pet_dex (user_id, species, evolved) values (auth.uid(), pt.species, true)
  on conflict (user_id, species) do update set evolved = true;
  return jsonb_build_object('evolved', true, 'species', pt.species);
end $function$;

CREATE OR REPLACE FUNCTION public.my_pets()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me jsonb;
begin
  if auth.uid() is null then return '[]'::jsonb; end if;
  me := public.fighter_snapshot(auth.uid());
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'species', p.species, 'nickname', p.nickname, 'slot', p.slot, 'iv', p.iv,
      'caught_at', p.caught_at, 'boss', m.boss, 'type', m.type, 'xp', p.xp, 'level', public.pet_level(p.xp),
      'xp_from', public.pet_level_xp(public.pet_level(p.xp)), 'xp_to', case when public.pet_level(p.xp) < 20 then public.pet_level_xp(public.pet_level(p.xp) + 1) end,
      'extra_move', p.extra_move, 'release', public.release_value(p.id), 'evolved', p.evolved, 'gym_days', p.gym_days, 'keep_form', p.keep_form, 'sig_move', m.sig_move, 'legend', m.raid, 'ultimate', public.ultimate_move(m.type),
      'evo_ready', m.evo_en is not null and not p.evolved and public.pet_level(p.xp) >= 10 and p.gym_days >= 5,
      'evo_prompt', m.evo_en is not null and not p.evolved and not p.keep_form and public.pet_level(p.xp) >= 10 and p.gym_days >= 5 and public.pet_level(p.xp) > p.evo_skip_level, 'snap', public.pet_snapshot(p.id, me)) order by p.slot nulls last, p.caught_at desc)
    from pets p join monsters m on m.idx = p.species where p.user_id = auth.uid()), '[]'::jsonb);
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
  from up where species in (select idx from monsters where evo_en is not null) and not evolved and not keep_form and gym_days >= 5 and public.pet_level(xp) >= 10
    and public.pet_level(xp) > public.pet_level(oxp) and public.pet_level(xp) > evo_skip_level;
  new.state := new.state || jsonb_build_object('pet_xp', amt, 'evo_ready', ready);
  return new;
end $function$;
