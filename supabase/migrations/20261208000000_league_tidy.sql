-- Migrace 35 (8. 12. 2026): ukončení simulace ligy a úklid.
-- 0) league_end: organizátor (zakladatel) nebo admin simulaci ukončí (*rozhodnutí uživatele 8. 12. 2026*, když
--    tým nemá dost hráčů na další fázi). Do dat ligy se zapíše `endedAfter` = počet fází se zápisy potvrzenými
--    oběma stranami; další fáze se nehrají, sestavy na ně už nejdou uložit (penalty při remíze ano). První zápis
--    platí; když mezitím někdo potvrdil další fázi, ukončení se odmítne (FL409 jako u zastaralého tréninku) a appka načte nový stav.
-- 1) save_lineup: opakovaný koncept se stejnými daty řádek nepřepíše (neposouvá updated_at, nerozešle změnu
--    ostatním telefonům). Jinak beze změny proti migraci 34.
-- 2) Pomocné kontroly práv can_write_lineup / can_tap_penalty smí volat jen přihlášený (funkce ligy je volají
--    uvnitř sebe; bez přihlášení vracely jen false).
-- Starší verze appky ukončení neznají (COMPAT 9 je pošle obnovit). Dá se spustit opakovaně.

create or replace function public.save_lineup(p_training uuid, p_phase text, p_side text, p_data jsonb, p_confirm boolean)
returns public.sim_lineups language plpgsql security definer set search_path = public as $$
declare
  res public.sim_lineups;
  d jsonb := coalesce(p_data, '{}'::jsonb) - 'confirmedAt' - 'by';
  home public.sim_lineups;
  guest public.sim_lineups;
  choice_phase boolean := p_phase in ('3-4', '4', '5');
begin
  if p_side is null or p_side not in ('home', 'guest') then raise exception 'Neznámá strana' using errcode = '22023'; end if;
  if p_phase is null or p_phase = '' then raise exception 'Neznámá fáze' using errcode = '22023'; end if;
  -- Zápisy sestav jednoho tréninku po sobě (pořadí psaní hosté → domácí); práva až pod zámkem,
  -- aby souběžná úprava týmů nezměnila kapitána mezi kontrolou a zápisem.
  perform 1 from public.sim_league where training_id = p_training for update;
  if not public.can_write_lineup(p_training, p_side) then
    raise exception 'Sestavu strany píše jen její kapitán, zakladatel nebo admin' using errcode = '42501';
  end if;
  select * into res from public.sim_lineups where training_id = p_training and phase = p_phase and side = p_side;
  if p_phase <> 'pen' and exists (select 1 from public.sim_league where training_id = p_training and data ? 'endedAfter') then
    raise exception 'Simulace je ukončená, další fáze se nehrají' using errcode = '42501';
  end if;
  if res.confirmed_at is not null then
    if res.data = d then return res; end if;
    raise exception 'Potvrzenou sestavu už nejde změnit' using errcode = '42501';
  end if;
  -- Stejný koncept znovu (dvojí odeslání z fronty, uložení beze změny): řádek nechat, ať se nerozesílá změna.
  if found and not p_confirm and res.data = d then return res; end if;
  if p_phase <> 'pen' then
    select * into home from public.sim_lineups where training_id = p_training and phase = p_phase and side = 'home';
    select * into guest from public.sim_lineups where training_id = p_training and phase = p_phase and side = 'guest';
    if p_side = 'home' and p_confirm and guest.confirmed_at is null then
      raise exception 'Domácí potvrzují až po hostech' using errcode = '42501';
    end if;
    if p_side = 'guest' and p_confirm and choice_phase and coalesce(home.data ->> 'choice', '') = '' then
      raise exception 'Hosté potvrzují až po volbě domácích' using errcode = '42501';
    end if;
    if p_side = 'home' and choice_phase and guest.confirmed_at is not null
       and (d ->> 'choice') is distinct from (home.data ->> 'choice') then
      raise exception 'Po potvrzení hostů už volbu změnit nejde' using errcode = '42501';
    end if;
  end if;
  insert into public.sim_lineups (training_id, phase, side, data, confirmed_at, by)
  values (p_training, p_phase, p_side, d,
          case when p_confirm then now() end, case when p_confirm then public.current_player() end)
  on conflict (training_id, phase, side) do update
    set data = excluded.data, confirmed_at = excluded.confirmed_at, by = excluded.by
  returning * into res;
  return res;
end $$;

-- ── Ukončení simulace ──

create or replace function public.league_end(p_training uuid, p_phases int) returns public.sim_league
language plpgsql security definer set search_path = public as $$
declare
  res public.sim_league;
  played int;
begin
  if not (public.is_admin() or public.is_creator(p_training)) then
    raise exception 'Simulaci může ukončit jen zakladatel nebo admin' using errcode = '42501';
  end if;
  if p_phases is null or p_phases < 0 then raise exception 'Neplatný počet fází' using errcode = '22023'; end if;
  select * into res from public.sim_league where training_id = p_training for update;
  if not found then raise exception 'Simulace ještě nemá týmy' using errcode = '42501'; end if;
  if res.data ? 'endedAfter' then return res; end if;
  select count(*) into played from (
    select phase from public.sim_lineups
     where training_id = p_training and phase <> 'pen' and confirmed_at is not null
     group by phase having count(*) = 2) f;
  if played <> p_phases then
    raise exception 'Simulace se mezitím změnila' using errcode = 'FL409';
  end if;
  update public.sim_league set data = data || jsonb_build_object('endedAfter', p_phases)
   where training_id = p_training returning * into res;
  return res;
end $$;

-- Založení a úprava týmů `endedAfter` nepřepíší (zapisuje ho jen league_end); jinak beze změny proti migraci 34.
create or replace function public.league_setup(p_training uuid, p_data jsonb) returns public.sim_league
language plpgsql security definer set search_path = public as $$
declare
  res public.sim_league;
begin
  if not (public.is_admin() or public.is_creator(p_training) or public.is_attendee(p_training)) then
    raise exception 'Ligu může založit jen hráč tréninku, zakladatel nebo admin' using errcode = '42501';
  end if;
  if jsonb_typeof(p_data) is distinct from 'object' or not p_data ?& array['length', 'home', 'guest', 'homeCaptain', 'guestCaptain'] then
    raise exception 'Neplatné nastavení ligy' using errcode = '22023';
  end if;
  select * into res from public.sim_league where training_id = p_training;
  if found then return res; end if;
  if not public.league_teams_ok(p_training, p_data) then
    raise exception 'Neplatné týmy ligy' using errcode = '22023';
  end if;
  insert into public.sim_league (training_id, data) values (p_training, p_data - 'at' - 'penaltyFirst' - 'endedAfter')
  on conflict (training_id) do nothing;
  select * into res from public.sim_league where training_id = p_training;
  return res;
end $$;
create or replace function public.league_set_teams(p_training uuid, p_data jsonb) returns public.sim_league
language plpgsql security definer set search_path = public as $$
declare
  res public.sim_league;
begin
  if not (public.is_admin() or public.is_creator(p_training)) then
    raise exception 'Týmy může měnit jen zakladatel nebo admin' using errcode = '42501';
  end if;
  if jsonb_typeof(p_data) is distinct from 'object' or not p_data ?& array['length', 'home', 'guest', 'homeCaptain', 'guestCaptain'] then
    raise exception 'Neplatné nastavení ligy' using errcode = '22023';
  end if;
  perform 1 from public.sim_league where training_id = p_training for update;
  if exists (select 1 from public.sim_lineups where training_id = p_training and confirmed_at is not null) then
    raise exception 'Po potvrzení první sestavy už týmy měnit nejde' using errcode = '42501';
  end if;
  if not public.league_teams_ok(p_training, p_data) then
    raise exception 'Neplatné týmy ligy' using errcode = '22023';
  end if;
  insert into public.sim_league (training_id, data) values (p_training, p_data - 'at' - 'penaltyFirst' - 'endedAfter')
  on conflict (training_id) do update
    set data = excluded.data || jsonb_strip_nulls(jsonb_build_object(
      'penaltyFirst', public.sim_league.data -> 'penaltyFirst', 'endedAfter', public.sim_league.data -> 'endedAfter'))
  returning * into res;
  return res;
end $$;

revoke execute on function public.league_end(uuid, int) from public, anon;
grant execute on function public.league_end(uuid, int) to authenticated;
revoke execute on function public.can_write_lineup(uuid, text), public.can_tap_penalty(uuid) from public, anon;
grant execute on function public.can_write_lineup(uuid, text), public.can_tap_penalty(uuid) to authenticated;
