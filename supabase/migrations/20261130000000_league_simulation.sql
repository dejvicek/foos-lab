-- Migrace 34 (30. 11. 2026): simulace ligy – týmy, sestavy po fázích a penalty rozstřel.
--  - sim_league: nastavení ligy tréninku (řádek na trénink). data = LeagueSetup bez `at` (čas změny je
--    updated_at; čas z telefonu se neukládá) – {length, home[], guest[], homeCaptain, guestCaptain, penaltyFirst?}.
--  - sim_lineups: sestava strany ve fázi (phase = ID fáze, 'pen' = pořadí na penalty; side home / guest).
--    data = Lineup bez confirmedAt a by ({keys?, picks?, choice?, order?}); kdo a kdy potvrdil jsou sloupce.
--  - penalty_shots: střela penalt; místo (leg, seq) a ID ze zařízení jsou jedinečné; leg od 1, seq od 0 (penalty.ts).
-- Zapisuje se jen přes funkce níže (každá jde bezpečně opakovat), čte každý přihlášený jako play_times.
--  - league_setup: první zápis platí, další vrátí uložený řádek (smí přítomný, zakladatel, admin).
--  - league_set_teams: přeskládání týmů – zakladatel / admin, jen dokud není žádná sestava potvrzená.
--  - Obě odmítnou (22023) neplatné týmy (league_teams_ok): prázdný tým, kapitán mimo svůj tým, hráč v obou
--    týmech, hráč mimo přítomné tréninku. Uložený řádek league_setup vrátí bez kontroly (první zápis platí).
--  - league_penalty_first: los, kdo začíná penalty – zapíše se jen poprvé.
--  - save_lineup: kapitán své strany (jen když trénuje), zakladatel, admin. Pořadí psaní: hosté potvrdí první,
--    domácí až po nich; ve fázi s volbou disciplíny (ID '3-4', '4', '5' – jediné fáze s volbou v úplné
--    i zkrácené lize) hosté nepotvrdí, dokud domácí nemají data->>'choice', a po potvrzení hostů domácí volbu
--    nezmění. Penalty ('pen') potvrzují obě strany nezávisle. Potvrzený řádek je finální: stejná data =
--    opakování (vrátí řádek beze změny), jiná data = 42501. Koncept (p_confirm = false) se přepisuje.
--  - tap_penalty / undo_penalty: kapitán, střelec z potvrzeného pořadí, zakladatel, admin. Ťuká se až po
--    potvrzení obou pořadí a losu. Zpět smaže jen poslední střelu tréninku (nejvyšší leg, pak seq).
-- Starší verze appky tabulky nezná a funguje dál. Dá se spustit opakovaně.

create table if not exists public.sim_league (
  training_id uuid primary key references public.trainings (id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.sim_lineups (
  training_id uuid not null references public.trainings (id) on delete cascade,
  phase text not null,
  side text not null check (side in ('home', 'guest')),
  data jsonb not null default '{}'::jsonb,
  confirmed_at timestamptz,
  by uuid,
  updated_at timestamptz not null default now(),
  primary key (training_id, phase, side)
);

create table if not exists public.penalty_shots (
  training_id uuid not null references public.trainings (id) on delete cascade,
  leg int not null check (leg >= 1),
  seq int not null check (seq >= 0),
  id uuid not null unique,
  shooter uuid not null,
  keeper uuid not null,
  goal boolean not null,
  at timestamptz not null,
  updated_at timestamptz not null default now(),
  primary key (training_id, leg, seq)
);

-- Čtení jako u play_times; přímý zápis žádný (žádná pravidla pro insert / update / delete).
do $$
declare
  tbl text;
begin
  foreach tbl in array array['sim_league', 'sim_lineups', 'penalty_shots'] loop
    execute format('alter table public.%I enable row level security', tbl);
    execute format('drop policy if exists "read" on public.%I', tbl);
    execute format(
      'create policy "read" on public.%I for select to authenticated using ((select public.current_player()) is not null)', tbl);
    execute format('drop trigger if exists touch_updated_at on public.%I', tbl);
    execute format(
      'create trigger touch_updated_at before insert or update on public.%I for each row execute function public.touch_updated_at()', tbl);
    begin
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

drop trigger if exists log_deleted on public.sim_league;
create trigger log_deleted after delete on public.sim_league for each row execute function public.log_deleted('training_id');
drop trigger if exists log_deleted on public.sim_lineups;
create trigger log_deleted after delete on public.sim_lineups for each row execute function public.log_deleted('training_id', 'phase', 'side');
drop trigger if exists log_deleted on public.penalty_shots;
create trigger log_deleted after delete on public.penalty_shots for each row execute function public.log_deleted('training_id', 'leg', 'seq');

-- ── Oprávnění (zrcadlí canWriteLineup / canTapPenalty v src/domain/my.ts) ──

create or replace function public.can_write_lineup(p_training uuid, p_side text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select public.is_admin() or public.is_creator(p_training) or (
      public.is_attendee(p_training)
      and public.current_player()::text = l.data ->> (case when p_side = 'home' then 'homeCaptain' else 'guestCaptain' end))
      from public.sim_league l where l.training_id = p_training), false)
$$;

create or replace function public.can_tap_penalty(p_training uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select public.is_admin() or public.is_creator(p_training)
      or public.current_player()::text in (l.data ->> 'homeCaptain', l.data ->> 'guestCaptain')
      or exists (select 1 from public.sim_lineups s
                  where s.training_id = p_training and s.phase = 'pen' and s.confirmed_at is not null
                    and coalesce(s.data -> 'order', '[]'::jsonb) ? public.current_player()::text)
      from public.sim_league l where l.training_id = p_training), false)
$$;

-- ── Liga ──

-- Platné týmy (zrcadlí leagueTeamsProblem v src/domain/league.ts): oba neprázdné, kapitán ve svém týmu,
-- nikdo v obou týmech, všichni přítomní tréninku.
create or replace function public.league_teams_ok(p_training uuid, p_data jsonb) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when jsonb_typeof(p_data -> 'home') = 'array' and jsonb_typeof(p_data -> 'guest') = 'array'
     and jsonb_typeof(p_data -> 'homeCaptain') = 'string' and jsonb_typeof(p_data -> 'guestCaptain') = 'string'
    then jsonb_array_length(p_data -> 'home') > 0 and jsonb_array_length(p_data -> 'guest') > 0
     and (p_data -> 'home') ? (p_data ->> 'homeCaptain')
     and (p_data -> 'guest') ? (p_data ->> 'guestCaptain')
     and not exists (select 1 from jsonb_array_elements(p_data -> 'home') h(v) where (p_data -> 'guest') @> jsonb_build_array(h.v))
     and not exists (
       select 1 from (select v from jsonb_array_elements(p_data -> 'home') h(v)
                      union all select v from jsonb_array_elements(p_data -> 'guest') g(v)) m
        where jsonb_typeof(m.v) <> 'string'
           or not exists (select 1 from public.trainings t
                           where t.id = p_training and (m.v #>> '{}') = any (t.attendees::text[])))
    else false end
$$;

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
  insert into public.sim_league (training_id, data) values (p_training, p_data - 'at' - 'penaltyFirst')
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
  insert into public.sim_league (training_id, data) values (p_training, p_data - 'at' - 'penaltyFirst')
  on conflict (training_id) do update
    set data = excluded.data || case when public.sim_league.data ? 'penaltyFirst'
                                     then jsonb_build_object('penaltyFirst', public.sim_league.data -> 'penaltyFirst')
                                     else '{}'::jsonb end
  returning * into res;
  return res;
end $$;

create or replace function public.league_penalty_first(p_training uuid, p_side text) returns public.sim_league
language plpgsql security definer set search_path = public as $$
declare
  res public.sim_league;
begin
  if p_side is null or p_side not in ('home', 'guest') then raise exception 'Neznámá strana' using errcode = '22023'; end if;
  if not public.can_tap_penalty(p_training) then
    raise exception 'Los penalt může zapsat jen kapitán, střelec, zakladatel nebo admin' using errcode = '42501';
  end if;
  update public.sim_league set data = data || jsonb_build_object('penaltyFirst', p_side)
   where training_id = p_training and not data ? 'penaltyFirst';
  select * into res from public.sim_league where training_id = p_training;
  return res;
end $$;

-- ── Sestavy ──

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
  if res.confirmed_at is not null then
    if res.data = d then return res; end if;
    raise exception 'Potvrzenou sestavu už nejde změnit' using errcode = '42501';
  end if;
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

-- ── Penalty ──

create or replace function public.tap_penalty(p_training uuid, p_id uuid, p_leg int, p_seq int,
  p_shooter uuid, p_keeper uuid, p_goal boolean, p_at timestamptz)
returns public.penalty_shots language plpgsql security definer set search_path = public as $$
declare
  res public.penalty_shots;
begin
  -- Střely a Zpět jednoho tréninku po sobě (zámek řádku ligy): Zpět nesmaže střelu, která mezitím přibyla.
  perform 1 from public.sim_league where training_id = p_training for update;
  if not public.can_tap_penalty(p_training) then
    raise exception 'Penalty ťuká jen kapitán, střelec, zakladatel nebo admin' using errcode = '42501';
  end if;
  if not exists (select 1 from public.sim_league where training_id = p_training and data ? 'penaltyFirst')
     or (select count(*) from public.sim_lineups
          where training_id = p_training and phase = 'pen' and confirmed_at is not null) < 2 then
    raise exception 'Penalty začnou po potvrzení obou pořadí a losu' using errcode = '42501';
  end if;
  if p_leg is null or p_leg < 1 or p_seq is null or p_seq < 0 or p_id is null
     or p_shooter is null or p_keeper is null or p_goal is null then
    raise exception 'Neplatná střela' using errcode = '22023';
  end if;
  insert into public.penalty_shots (training_id, leg, seq, id, shooter, keeper, goal, at)
  values (p_training, p_leg, p_seq, p_id, p_shooter, p_keeper, p_goal, least(coalesce(p_at, now()), now()))
  on conflict do nothing;
  select * into res from public.penalty_shots where training_id = p_training and leg = p_leg and seq = p_seq;
  if not found then
    select * into res from public.penalty_shots where training_id = p_training and id = p_id;
  end if;
  return res;
end $$;

create or replace function public.undo_penalty(p_training uuid, p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  -- Po sobě se střelami (tap_penalty): maže se opravdu poslední střela.
  perform 1 from public.sim_league where training_id = p_training for update;
  if not public.can_tap_penalty(p_training) then
    raise exception 'Penalty vrací jen kapitán, střelec, zakladatel nebo admin' using errcode = '42501';
  end if;
  delete from public.penalty_shots p
   where p.training_id = p_training and p.id = p_id
     and (p.leg, p.seq) = (select l.leg, l.seq from public.penalty_shots l
                            where l.training_id = p_training order by l.leg desc, l.seq desc limit 1);
end $$;

-- Kontrola týmů jen uvnitř funkcí ligy.
revoke execute on function public.league_teams_ok(uuid, jsonb) from public, anon, authenticated;
revoke execute on function
  public.league_setup(uuid, jsonb), public.league_set_teams(uuid, jsonb), public.league_penalty_first(uuid, text),
  public.save_lineup(uuid, text, text, jsonb, boolean),
  public.tap_penalty(uuid, uuid, int, int, uuid, uuid, boolean, timestamptz), public.undo_penalty(uuid, uuid)
  from public, anon;
grant execute on function
  public.can_write_lineup(uuid, text), public.can_tap_penalty(uuid),
  public.league_setup(uuid, jsonb), public.league_set_teams(uuid, jsonb), public.league_penalty_first(uuid, text),
  public.save_lineup(uuid, text, text, jsonb, boolean),
  public.tap_penalty(uuid, uuid, int, int, uuid, uuid, boolean, timestamptz), public.undo_penalty(uuid, uuid)
  to authenticated;

-- ── Dorovnání: changes_since (migrace 23) navíc s ligou, sestavami a penaltami ──
create or replace function public.changes_since(p_since timestamptz) returns jsonb
language plpgsql stable set search_path = public as $$
declare
  full_load boolean := p_since is null or p_since < now() - interval '60 days';
  since timestamptz := p_since - interval '30 seconds';
begin
  return jsonb_build_object(
    'full', full_load,
    'cursor', now(),
    'players', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.players x where full_load or x.updated_at > since),
    'trainings', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.trainings x where full_load or x.updated_at > since),
    'scores', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.scores x where full_load or x.updated_at > since),
    'solo_results', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.solo_results x where full_load or x.updated_at > since),
    'play_times', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.play_times x where full_load or x.updated_at > since),
    'sim_league', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.sim_league x where full_load or x.updated_at > since),
    'sim_lineups', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.sim_lineups x where full_load or x.updated_at > since),
    'penalty_shots', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.penalty_shots x where full_load or x.updated_at > since),
    'catalog', (select x.data from public.catalog x where x.id = 1 and (full_load or x.updated_at > since)),
    'deleted', (
      select coalesce(jsonb_agg(jsonb_build_object('tbl', x.tbl, 'key', x.key) order by x.id), '[]'::jsonb)
        from public.deleted_rows x where not full_load and x.deleted_at > since)
  );
end $$;

grant execute on function public.changes_since(timestamptz) to authenticated;
