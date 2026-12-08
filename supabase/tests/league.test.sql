-- Migrace 34: simulace ligy (sim_league, sim_lineups, penalty_shots a funkce zápisu).
begin;
select t.seed();
\set T '''20000000-0000-0000-0000-000000000001'''
\set ORG '''10000000-0000-0000-0000-000000000002'''
\set A '''10000000-0000-0000-0000-000000000003'''
\set B '''10000000-0000-0000-0000-000000000004'''
\set X '''10000000-0000-0000-0000-000000000005'''
\set Y '''10000000-0000-0000-0000-000000000006'''
\set S1 '''{"length": "short", "home": ["10000000-0000-0000-0000-000000000003", "10000000-0000-0000-0000-000000000005"], "guest": ["10000000-0000-0000-0000-000000000004", "10000000-0000-0000-0000-000000000006"], "homeCaptain": "10000000-0000-0000-0000-000000000003", "guestCaptain": "10000000-0000-0000-0000-000000000004", "at": 1000}'''
\set S2 '''{"length": "short", "home": ["10000000-0000-0000-0000-000000000004", "10000000-0000-0000-0000-000000000006"], "guest": ["10000000-0000-0000-0000-000000000003", "10000000-0000-0000-0000-000000000005"], "homeCaptain": "10000000-0000-0000-0000-000000000004", "guestCaptain": "10000000-0000-0000-0000-000000000003", "at": 2000}'''
\set G12 '''{"keys": ["10000000-0000-0000-0000-000000000004", "10000000-0000-0000-0000-000000000006"]}'''
\set H12 '''{"keys": ["10000000-0000-0000-0000-000000000003", "10000000-0000-0000-0000-000000000005"]}'''

-- Šestý hráč Y; přítomní A, B, X, Y (domácí A + X, hosté B + Y; kapitáni A a B).
insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000006', 'u6@test');
insert into public.players (id, name, sort_order) values (:Y, 'Hrac Y', 5);
insert into public.accounts (player_id, user_id) values (:Y, 'a0000000-0000-0000-0000-000000000006');
update public.trainings set attendees = attendees || array[:X::uuid, :Y::uuid] where id = :T;

set local role authenticated;

-- ── Neplatné týmy se neuloží (22023): kapitán mimo tým, překryv, prázdný tým, hráč mimo přítomné ──
select t.as_player(:X);
select t.fails('založení: kapitán domácích mimo domácí', format('select public.league_setup(%L, %L)', :T, jsonb_set(:S1::jsonb, '{homeCaptain}', '"10000000-0000-0000-0000-000000000004"')), '22023');
select t.fails('založení: kapitán hostů mimo hosty', format('select public.league_setup(%L, %L)', :T, jsonb_set(:S1::jsonb, '{guestCaptain}', '"10000000-0000-0000-0000-000000000005"')), '22023');
select t.fails('založení: hráč v obou týmech', format('select public.league_setup(%L, %L)', :T, jsonb_set(:S1::jsonb, '{guest}', '["10000000-0000-0000-0000-000000000004", "10000000-0000-0000-0000-000000000005"]')), '22023');
select t.fails('založení: prázdný tým', format('select public.league_setup(%L, %L)', :T, jsonb_set(jsonb_set(:S1::jsonb, '{guest}', '[]'), '{guestCaptain}', '""')), '22023');
select t.fails('založení: hráč mimo přítomné', format('select public.league_setup(%L, %L)', :T, jsonb_set(:S1::jsonb, '{home}', '["10000000-0000-0000-0000-000000000003", "10000000-0000-0000-0000-000000000005", "10000000-0000-0000-0000-000000000002"]')), '22023');
select t.eq('neplatné týmy ligu nezaloží', (select count(*) from public.sim_league where training_id = :T), 0::bigint);

-- ── Založení ligy: první zápis platí ──────────────────────
select t.eq('přítomný založí ligu', (select r.data -> 'home' ->> 0 from public.league_setup(:T, :S1) r), '10000000-0000-0000-0000-000000000003');
select t.eq('čas z telefonu se do dat neukládá', (select data ? 'at' from public.sim_league where training_id = :T), false);
select t.as_player(:B);
select t.eq('druhé založení s jinými domácími vrátí první', (select r.data ->> 'homeCaptain' from public.league_setup(:T, :S2) r), '10000000-0000-0000-0000-000000000003');
select t.eq('ligový řádek je jen jeden', (select count(*) from public.sim_league where training_id = :T), 1::bigint);
select t.fails('přímý insert do sim_lineups ne', $q$insert into public.sim_lineups (training_id, phase, side, data)
  values ('20000000-0000-0000-0000-000000000001', '1-2', 'home', '{}')$q$, '42501');

-- ── Týmy mění jen zakladatel / admin, dokud není nic potvrzené ──
select t.fails('kapitán týmy nemění', $q$select public.league_set_teams('20000000-0000-0000-0000-000000000001', '{"length": "short", "home": [], "guest": [], "homeCaptain": "10000000-0000-0000-0000-000000000003", "guestCaptain": "10000000-0000-0000-0000-000000000004"}')$q$, '42501');
select t.as_player(:ORG);
select t.fails('týmy: kapitán domácích mimo domácí', format('select public.league_set_teams(%L, %L)', :T, jsonb_set(:S1::jsonb, '{homeCaptain}', '"10000000-0000-0000-0000-000000000006"')), '22023');
select t.fails('týmy: kapitán hostů mimo hosty', format('select public.league_set_teams(%L, %L)', :T, jsonb_set(:S1::jsonb, '{guestCaptain}', '"10000000-0000-0000-0000-000000000003"')), '22023');
select t.fails('týmy: hráč v obou týmech', format('select public.league_set_teams(%L, %L)', :T, jsonb_set(:S1::jsonb, '{home}', '["10000000-0000-0000-0000-000000000003", "10000000-0000-0000-0000-000000000005", "10000000-0000-0000-0000-000000000006"]')), '22023');
select t.fails('týmy: prázdný tým', format('select public.league_set_teams(%L, %L)', :T, jsonb_set(jsonb_set(:S1::jsonb, '{home}', '[]'), '{homeCaptain}', '""')), '22023');
select t.fails('týmy: hráč mimo přítomné', format('select public.league_set_teams(%L, %L)', :T, jsonb_set(:S1::jsonb, '{guest}', '["10000000-0000-0000-0000-000000000004", "10000000-0000-0000-0000-000000000006", "10000000-0000-0000-0000-000000000001"]')), '22023');
select t.eq('neplatné týmy nic nezmění', (select data -> 'home' from public.sim_league where training_id = :T), (:S1::jsonb) -> 'home');
select t.eq('zakladatel přeskládá týmy',
  (select r.data -> 'home' ->> 0 from public.league_set_teams(:T, jsonb_set(:S1::jsonb, '{home}', '["10000000-0000-0000-0000-000000000005", "10000000-0000-0000-0000-000000000003"]')) r),
  '10000000-0000-0000-0000-000000000005');

-- ── Sestavy: hosté první, potvrzená je finální ────────────
select t.as_player(:A);
select t.fails('domácí nepotvrdí před hosty', $q$select public.save_lineup('20000000-0000-0000-0000-000000000001', '1-2', 'home',
  '{"keys": ["10000000-0000-0000-0000-000000000003", "10000000-0000-0000-0000-000000000005"]}', true)$q$, '42501');
select t.eq('domácí smí psát koncept', (select r.confirmed_at is null from public.save_lineup(:T, '1-2', 'home', :H12, false) r), true);
-- Migrace 35: stejný koncept znovu řádek nepřepíše (nová verze řádku = nové ctid), jiný ano.
create temp table draft_row on commit drop as select ctid::text c from public.sim_lineups where training_id = :T and phase = '1-2' and side = 'home';
select public.save_lineup(:T, '1-2', 'home', :H12, false);
select t.eq('stejný koncept znovu řádek nepřepíše',
  (select ctid::text from public.sim_lineups where training_id = :T and phase = '1-2' and side = 'home'), (select c from draft_row));
select public.save_lineup(:T, '1-2', 'home', '{"keys": ["10000000-0000-0000-0000-000000000005", "10000000-0000-0000-0000-000000000003"]}', false);
select t.eq('jiný koncept se uloží',
  (select data -> 'keys' ->> 0 from public.sim_lineups where training_id = :T and phase = '1-2' and side = 'home'), '10000000-0000-0000-0000-000000000005');
select public.save_lineup(:T, '1-2', 'home', :H12, false);
select t.fails('kapitán domácích nepíše za hosty', $q$select public.save_lineup('20000000-0000-0000-0000-000000000001', '1-2', 'guest', '{}', false)$q$, '42501');
select t.as_player(:X);
select t.fails('hráč mimo kapitány nepíše sestavu', $q$select public.save_lineup('20000000-0000-0000-0000-000000000001', '1-2', 'home', '{}', false)$q$, '42501');
select t.fails('neznámá strana', $q$select public.save_lineup('20000000-0000-0000-0000-000000000001', '1-2', 'away', '{}', false)$q$, '22023');

select t.as_player(:B);
select t.eq('hosté potvrdí', (select r.confirmed_at is not null and r.by = :B from public.save_lineup(:T, '1-2', 'guest', :G12, true) r), true);
create temp table first_confirm on commit drop as select confirmed_at from public.sim_lineups where training_id = :T and phase = '1-2' and side = 'guest';
select t.eq('opakované potvrzení se stejnými daty vrátí řádek beze změny',
  (select r.confirmed_at from public.save_lineup(:T, '1-2', 'guest', :G12, true) r), (select confirmed_at from first_confirm));
select t.eq('opakování konceptu se stejnými daty potvrzený řádek nezmění',
  (select r.confirmed_at from public.save_lineup(:T, '1-2', 'guest', :G12, false) r), (select confirmed_at from first_confirm));
select t.fails('potvrzenou sestavu nejde změnit', $q$select public.save_lineup('20000000-0000-0000-0000-000000000001', '1-2', 'guest',
  '{"keys": ["10000000-0000-0000-0000-000000000006", "10000000-0000-0000-0000-000000000004"]}', false)$q$, '42501');

select t.as_player(:A);
select t.eq('po potvrzení hostů domácí potvrdí', (select r.confirmed_at is not null from public.save_lineup(:T, '1-2', 'home', :H12, true) r), true);

select t.as_player(:ORG);
select t.fails('týmy po prvním potvrzení nejdou změnit', $q$select public.league_set_teams('20000000-0000-0000-0000-000000000001',
  '{"length": "short", "home": [], "guest": [], "homeCaptain": "10000000-0000-0000-0000-000000000003", "guestCaptain": "10000000-0000-0000-0000-000000000004"}')$q$, '42501');

-- ── Fáze s volbou: domácí volí → hosté → domácí ───────────
select t.as_player(:B);
select t.fails('hosté nepotvrdí, dokud domácí nezvolí', $q$select public.save_lineup('20000000-0000-0000-0000-000000000001', '3-4', 'guest',
  '{"picks": {"3": ["10000000-0000-0000-0000-000000000004"], "4": ["10000000-0000-0000-0000-000000000006"]}}', true)$q$, '42501');
select t.as_player(:A);
select public.save_lineup(:T, '3-4', 'home', '{"choice": "goalieWar"}', false);
select t.as_player(:B);
select t.eq('po volbě domácích hosté potvrdí', (select r.confirmed_at is not null from public.save_lineup(:T, '3-4', 'guest',
  '{"picks": {"3": ["10000000-0000-0000-0000-000000000004"], "4": ["10000000-0000-0000-0000-000000000006"]}}', true) r), true);
select t.as_player(:A);
select t.fails('po potvrzení hostů domácí volbu nemění', $q$select public.save_lineup('20000000-0000-0000-0000-000000000001', '3-4', 'home',
  '{"choice": "singles"}', false)$q$, '42501');
select t.eq('domácí potvrdí se stejnou volbou', (select r.data ->> 'choice' from public.save_lineup(:T, '3-4', 'home',
  '{"choice": "goalieWar", "picks": {"3": ["10000000-0000-0000-0000-000000000003"], "4": ["10000000-0000-0000-0000-000000000005"]}}', true) r), 'goalieWar');

-- ── Migrace 35: ukončení simulace (zakladatel / admin), pak už jen penalty ──
select t.as_player(:X);
select t.fails('hráč simulaci neukončí', $q$select public.league_end('20000000-0000-0000-0000-000000000001', 2)$q$, '42501');
select t.as_player(:ORG);
select t.fails('ukončení se zastaralým počtem fází se odmítne', $q$select public.league_end('20000000-0000-0000-0000-000000000001', 1)$q$, 'FL409');
select t.fails('záporný počet fází ne', $q$select public.league_end('20000000-0000-0000-0000-000000000001', -1)$q$, '22023');
select t.eq('zakladatel ukončí po dvou fázích', (select r.data ->> 'endedAfter' from public.league_end(:T, 2) r), '2');
select t.eq('druhé ukončení vrátí první', (select r.data ->> 'endedAfter' from public.league_end(:T, 7) r), '2');
select t.fails('po ukončení sestava další fáze ne', $q$select public.save_lineup('20000000-0000-0000-0000-000000000001', '5', 'home', '{}', false)$q$, '42501');
select t.eq('ukončení zůstane i s losem penalt', (select data ? 'endedAfter' from public.sim_league where training_id = :T), true);

-- ── Penalty ───────────────────────────────────────────────
select t.eq('pořadí na penalty potvrdí domácí nezávisle na hostech',
  (select r.confirmed_at is not null from public.save_lineup(:T, 'pen', 'home', '{"order": ["10000000-0000-0000-0000-000000000005"]}', true) r), true);
select t.fails('ťukat nejde před potvrzením obou pořadí', $q$select public.tap_penalty('20000000-0000-0000-0000-000000000001',
  'b0000000-0000-0000-0000-000000000001', 1, 0, '10000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000004', true, now())$q$, '42501');
select t.as_player(:B);
select public.save_lineup(:T, 'pen', 'guest', '{"order": ["10000000-0000-0000-0000-000000000004"]}', true);
select t.fails('ťukat nejde bez losu, kdo začíná', $q$select public.tap_penalty('20000000-0000-0000-0000-000000000001',
  'b0000000-0000-0000-0000-000000000001', 1, 0, '10000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000004', true, now())$q$, '42501');

select t.as_player(:Y);
select t.fails('hráč mimo pořadí a kapitány los nezapíše', $q$select public.league_penalty_first('20000000-0000-0000-0000-000000000001', 'home')$q$, '42501');
select t.as_player(:X);
select t.fails('los bez strany ne', $q$select public.league_penalty_first('20000000-0000-0000-0000-000000000001', null)$q$, '22023');
select t.eq('střelec z potvrzeného pořadí zapíše los', (select r.data ->> 'penaltyFirst' from public.league_penalty_first(:T, 'guest') r), 'guest');
select t.as_player(:A);
select t.eq('los se zapíše jen poprvé', (select r.data ->> 'penaltyFirst' from public.league_penalty_first(:T, 'home') r), 'guest');

select t.as_player(:X);
select t.eq('střelec ťukne', (select r.goal from public.tap_penalty(:T, 'b0000000-0000-0000-0000-000000000001', 1, 0, :X, :B, true, '2026-11-30T10:00:00Z') r), true);
select t.eq('stejné místo s jiným ID vrátí uloženou střelu',
  (select r.id from public.tap_penalty(:T, 'b0000000-0000-0000-0000-000000000002', 1, 0, :X, :B, false, now()) r), 'b0000000-0000-0000-0000-000000000001'::uuid);
select public.tap_penalty(:T, 'b0000000-0000-0000-0000-000000000001', 1, 0, :X, :B, true, '2026-11-30T10:00:00Z');
select t.fails('záporné seq neprojde', $q$select public.tap_penalty('20000000-0000-0000-0000-000000000001',
  'b0000000-0000-0000-0000-000000000008', 1, -1, '10000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000004', true, now())$q$, '22023');
select t.fails('leg 0 neprojde', $q$select public.tap_penalty('20000000-0000-0000-0000-000000000001',
  'b0000000-0000-0000-0000-000000000008', 0, 0, '10000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000004', true, now())$q$, '22023');
select t.eq('na místě je jedna střela', (select count(*) from public.penalty_shots where training_id = :T), 1::bigint);
select t.as_player(:Y);
select t.fails('hráč mimo pořadí neťuká', $q$select public.tap_penalty('20000000-0000-0000-0000-000000000001',
  'b0000000-0000-0000-0000-000000000009', 1, 1, '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000005', true, now())$q$, '42501');
select t.as_player(:B);
select public.tap_penalty(:T, 'b0000000-0000-0000-0000-000000000003', 1, 1, :B, :X, false, now());
select t.eq('čas z budoucnosti se ořízne', (select at <= now() from public.tap_penalty(:T, 'b0000000-0000-0000-0000-000000000004', 2, 0, :X, :B, true, now() + interval '1 hour')), true);

select public.undo_penalty(:T, 'b0000000-0000-0000-0000-000000000003');
select t.eq('zpět jiné než poslední střely nic nesmaže', (select count(*) from public.penalty_shots where training_id = :T), 3::bigint);
select public.undo_penalty(:T, 'b0000000-0000-0000-0000-000000000004');
select t.eq('zpět smaže poslední střelu', (select count(*) from public.penalty_shots where training_id = :T), 2::bigint);
select public.undo_penalty(:T, 'b0000000-0000-0000-0000-000000000004');
select t.eq('opakované zpět nic dalšího nesmaže', (select count(*) from public.penalty_shots where training_id = :T), 2::bigint);
select t.as_player(:Y);
select t.fails('hráč mimo pořadí nevrací', $q$select public.undo_penalty('20000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000003')$q$, '42501');

-- ── Dorovnání a živý odběr ────────────────────────────────
create temp table full_load on commit drop as select public.changes_since(null) as j;
select t.eq('changes_since: liga', (select jsonb_array_length(j -> 'sim_league') from full_load), 1);
select t.eq('changes_since: sestavy', (select jsonb_array_length(j -> 'sim_lineups') from full_load), 6);
select t.eq('changes_since: penalty', (select jsonb_array_length(j -> 'penalty_shots') from full_load), 2);
select t.eq('smazaná střela je v deleted_rows', (select key from public.deleted_rows where tbl = 'penalty_shots'),
  jsonb_build_object('training_id', :T, 'leg', 2, 'seq', 0));
reset role;
select t.eq('tabulky v živém odběru', (select count(*) from pg_publication_tables
  where pubname = 'supabase_realtime' and tablename in ('sim_league', 'sim_lineups', 'penalty_shots')), 3::bigint);

-- ── Souběh: zápisy ligy jednoho tréninku po sobě (zámek řádku sim_league před kontrolami) ──
select t.eq('tap_penalty nejdřív zamkne ligu', (select position('for update' in d) between 1 and position('can_tap_penalty' in d)
  from pg_get_functiondef('public.tap_penalty(uuid, uuid, int, int, uuid, uuid, boolean, timestamptz)'::regprocedure) d), true);
select t.eq('undo_penalty nejdřív zamkne ligu', (select position('for update' in d) between 1 and position('can_tap_penalty' in d)
  from pg_get_functiondef('public.undo_penalty(uuid, uuid)'::regprocedure) d), true);
select t.eq('save_lineup kontroluje práva až po zámku', (select position('for update' in d) between 1 and position('can_write_lineup' in d)
  from pg_get_functiondef('public.save_lineup(uuid, text, text, jsonb, boolean)'::regprocedure) d), true);

-- ── Kapitán, který netrénuje, sestavu nepíše; penalty ťuká dál ──
update public.trainings set attendees = array_remove(attendees, :A::uuid) where id = :T;
set local role authenticated;
select t.as_player(:A);
select t.fails('kapitán mimo přítomné sestavu nepíše', $q$select public.save_lineup('20000000-0000-0000-0000-000000000001', '2-3', 'home', '{}', false)$q$, '42501');
select t.eq('kapitán mimo přítomné penalty ťuká', public.can_tap_penalty(:T), true);

-- ── Migrace 35: pomocné kontroly práv jen pro přihlášené ──
select t.eq('can_write_lineup bez přihlášení ne', has_function_privilege('anon', 'public.can_write_lineup(uuid, text)', 'execute'), false);
select t.eq('can_tap_penalty bez přihlášení ne', has_function_privilege('anon', 'public.can_tap_penalty(uuid)', 'execute'), false);
select t.eq('can_tap_penalty přihlášený smí', has_function_privilege('authenticated', 'public.can_tap_penalty(uuid)', 'execute'), true);

rollback;
