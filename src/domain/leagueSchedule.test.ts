import { describe, expect, it } from 'vitest';
import { buildSchedule } from './schedule';
import { leagueMatches, validateLineup } from './lineup';
import { PENALTY_PHASE, keysPerTeam, leaguePhases, leagueTeams, lineupKey, newSetup, penaltyShooters, reconcileSetup } from './league';
import { legIds } from './matchFormat';
import { drawLeague, leagueDrawDue, leagueRanking, leagueSetupOf } from './leagueSchedule';
import { leagueSheet } from './leagueSheet';
import { lockThrough } from './customSchedule';
import { queueOf, runQueue, TRAINING_ITEM } from './queue';
import { roundDiscipline } from './explain';
import type { Lineup, Training } from './types';
import { H } from '../test/fixtures';

const base = (n: number, over: Partial<Training> = {}): Training => ({
  id: 'l',
  date: '2026-11-30',
  startTime: '18:00',
  mode: 'team',
  tables: 2,
  attendees: H(n),
  scores: {},
  soloResults: {},
  simSplit: 'performance',
  simTeams: null,
  format: 'custom',
  durationMin: 40,
  plan: { simShort: 1 },
  lockedRounds: [],
  ...over,
});
const rowsOf = (t: Training) => buildSchedule(t).sections.flatMap((s) => s.rows).filter((r) => r.kind !== 'break');
const conf = (o: Lineup): Lineup => ({ ...o, confirmedAt: 1 });
const drawn = (n: number) => {
  const { first, second } = leagueTeams(H(n));
  return { length: 'short' as const, home: first, guest: second, homeCaptain: first[0], guestCaptain: second[0], at: 1 };
};
const withLineups = (n: number): Training => {
  const l = drawn(n);
  return base(n, {
    league: l,
    lineups: {
      [lineupKey('1-2', 'guest')]: conf({ keys: l.guest.slice(0, 4) }),
      [lineupKey('1-2', 'home')]: conf({ keys: l.home.slice(0, 4) }),
    },
  });
};

const PHASE = 20;
describe('rozpis simulace ligy', () => {
  it('před losem: řádek na fázi, pending, prázdné buňky, týmy z náhledu', () => {
    const t = base(10);
    const rows = rowsOf(t);
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.league)).toEqual([
      { phaseId: '1-2', status: 'pending' },
      { phaseId: '3-4', status: 'pending' },
    ]);
    expect(rows.every((r) => r.discipline === 'simShort' && r.kind === 'matches' && r.cells.every((c) => c === null))).toBe(true);
    expect(new Set(rows.map((r) => r.roundNo)).size).toBe(1);
    expect(rows[1].time - rows[0].time).toBe(PHASE);
    const { first, second } = leagueTeams(H(10));
    expect(buildSchedule(t).teams).toEqual({ A: first, B: second });
    expect(roundDiscipline(rows[0])).toBe('simShort');
  });

  it('s potvrzenými sestavami: zápasy na stolech 1 a 2 s ID z leagueMatches, další fáze volba', () => {
    const t = withLineups(10);
    const rows = rowsOf(t);
    const ms = leagueMatches(t, t.league!);
    expect(ms).toHaveLength(2);
    const cells = rows[0].cells.map((c) => (c?.type === 'match' ? c.match : null));
    expect(cells.map((m) => m?.id)).toEqual(ms.map((m) => m.id));
    expect(cells.map((m) => m?.table)).toEqual([1, 2]);
    expect(rows[0].league).toEqual({ phaseId: '1-2', status: 'confirmed' });
    expect(rows[1].league?.status).toBe('choice');
    expect(buildSchedule(t).matches.map((m) => m.id)).toEqual(ms.map((m) => m.id));
    expect(rows[1].time).toBeGreaterThan(rows[0].time);
  });

  it('Review Focus 2: změna skóre po losu nemění týmy ani zápasy', () => {
    const t = withLineups(10);
    const s1 = buildSchedule(t);
    const ids = s1.matches.map((m) => m.id);
    const scores = { [ids[0]]: { ga: 6, gb: 0 }, [ids[1]]: { ga: 0, gb: 6 } };
    const s2 = buildSchedule({ ...t, scores });
    expect(s2.teams).toEqual({ A: t.league!.home, B: t.league!.guest });
    expect(s2.matches.map((m) => m.id)).toEqual(ids);
  });

  it('Review Focus 1: nově příchozí je náhradník menšího týmu, zápasy beze změny', () => {
    const t = withLineups(10);
    const ids = buildSchedule(t).matches.map((m) => m.id);
    const s = buildSchedule({ ...t, attendees: [...t.attendees, 'x'] });
    expect(s.matches.map((m) => m.id)).toEqual(ids);
    const row = s.sections.flatMap((x) => x.rows).find((r) => r.league?.phaseId === '1-2')!;
    expect(row.waiting).toContain('x');
    expect(s.teams!.B).toContain('x'); // při shodě k hostům
  });

  it('simFull se 7 přítomnými: zkrácená struktura a vysvětlení v pravidle', () => {
    const rows = rowsOf(base(7, { plan: { simFull: 1 }, durationMin: 120 }));
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.discipline === 'simFull')).toBe(true);
    expect(rows[1].time - rows[0].time).toBe(20); // 120 / 6 podle plánované disciplíny
    expect(rows[0].rule).toContain('hraje se zkrácená, úplná potřebuje 8 hráčů');
  });

  it('starší simulace plan.sim: vlny beze změny', () => {
    const rows = rowsOf(base(8, { plan: { sim: 1 }, durationMin: 40 }));
    expect(rows.map((r) => r.label)).toEqual(['1. vlna', '2. vlna']);
    expect(rows.every((r) => r.discipline === 'sim' && !r.league)).toBe(true);
  });
});

describe('los ligy a zamykání kol (Task 12)', () => {
  const mixed = (n: number, over: Partial<Training> = {}) => base(n, { plan: { normal: 1, simShort: 1 }, durationMin: 80, ...over });
  const items = (t: Training) => queueOf(buildSchedule(t)).filter((e) => e.kind === 'item');
  const states = (t: Training) => runQueue(queueOf(buildSchedule(t)), t.playTimes ?? {}, [1, 2], 10_000_000);
  /** Trénink zahájený v 1 000 000 a všechna utkání před simulací dohraná. */
  const played = (t: Training): Training => {
    const playTimes: Training['playTimes'] = { [TRAINING_ITEM]: { startedAt: 1_000_000 } };
    for (const e of items(t)) playTimes[e.id] = { startedAt: 1_000_000, endedAt: 2_000_000 };
    return { ...t, playTimes };
  };
  const due = (t: Training) => leagueDrawDue(t, queueOf(buildSchedule(t)), states(t));

  it('los je na řadě až po dohrání všech utkání před simulací (a jen bez uloženého losu)', () => {
    const t = mixed(8);
    expect(due(t)).toBe(false); // nezahájený
    const started: Training = { ...t, playTimes: { [TRAINING_ITEM]: { startedAt: 1_000_000 } } };
    expect(due(started)).toBe(false); // utkání před simulací ještě běží
    const done = played(t);
    expect(due(done)).toBe(true);
    expect(due({ ...done, league: drawn(8) })).toBe(false);
    expect(due(played(base(8, { plan: { normal: 1 }, durationMin: 40 })))).toBe(false); // bez ligy
    expect(due(played(base(8, { plan: { normal: 1, sim: 1 }, durationMin: 80 })))).toBe(false); // stará simulace
  });

  it('trénink jen se simulací: los hned po zahájení', () => {
    const t = base(8);
    expect(due(t)).toBe(false);
    expect(due({ ...t, playTimes: { [TRAINING_ITEM]: { startedAt: 1 } } })).toBe(true);
  });

  it('drawLeague: týmy podle souhrnu utkání před simulací, domácí podle losu, délka podle přítomných', () => {
    const t = played(mixed(8));
    const s = buildSchedule(t);
    const before = s.matches.filter((m) => m.block === 'league');
    // Vítězové prvního kola nahoru v pořadí.
    const scores = Object.fromEntries(before.map((m) => [m.id, { ga: 6, gb: 0 }]));
    const ts = { ...t, scores };
    const ranked = leagueRanking(ts, before);
    expect(drawLeague(ts, buildSchedule(ts), true, 42)).toEqual(newSetup('short', ranked, true, 42));
    expect(drawLeague(ts, buildSchedule(ts), false, 42)).toEqual(newSetup('short', ranked, false, 42));
    const full = base(8, { plan: { simFull: 1 }, durationMin: 120 });
    expect(drawLeague(full, buildSchedule(full), true, 1).length).toBe('full');
    const fullFew = base(7, { plan: { simFull: 1 }, durationMin: 120 });
    expect(drawLeague(fullFew, buildSchedule(fullFew), true, 1).length).toBe('short');
  });

  it('zápis výsledku ligy nezamyká řádky ligy: kolo ligy v lockedRounds bez řádků, rozpis beze změny', () => {
    const t = { ...withLineups(10), plan: { normal: 1, simShort: 1 }, durationMin: 80 };
    const s = buildSchedule(t);
    const leagueRound = s.sections.flatMap((x) => x.rows).find((r) => r.league)!.roundNo!;
    const locked = lockThrough(s, [], leagueRound);
    expect(locked.map((l) => l.discipline)).toEqual(['normal', 'simShort']);
    expect(locked[0].rows.length).toBeGreaterThan(0);
    expect(locked[1].rows).toEqual([]);
    const again = buildSchedule({ ...t, lockedRounds: locked });
    expect(again.matches.map((m) => m.id)).toEqual(s.matches.map((m) => m.id));
    expect(again.sections.flatMap((x) => x.rows).filter((r) => r.league).map((r) => r.league)).toEqual(
      s.sections.flatMap((x) => x.rows).filter((r) => r.league).map((r) => r.league),
    );
  });
});

describe('simulace ligy: název sekce (30. 11. 2026)', () => {
  it('sekce ligy se jmenuje podle disciplíny, stará simulace beze změny', () => {
    const short = buildSchedule(base(8)).sections.find((s) => s.id === 'sim')!;
    expect(short.title).toBe('Simulace ligy – zkrácená');
    const full = buildSchedule(base(8, { plan: { simFull: 1 }, durationMin: 120 })).sections.find((s) => s.id === 'sim')!;
    expect(full.title).toBe('Simulace ligy – úplná');
    const old = buildSchedule(base(8, { plan: { sim: 1 } })).sections.find((s) => s.id === 'sim')!;
    expect(old.title).toBe('Simulace ligového kola');
  });
});

describe('simulace ligy: změna přítomných po losu (30. 11. 2026)', () => {
  /** Los z H(n), potvrzená první fáze (klíče podle velikosti týmů při losu). */
  const drawnWithFirst = (n: number): Training => {
    const l = drawn(n);
    const k = keysPerTeam(l);
    const first = leaguePhases(l.length, k)[0];
    return base(n, {
      league: l,
      lineups: {
        [lineupKey(first.id, 'guest')]: conf({ keys: l.guest.slice(0, k) }),
        [lineupKey(first.id, 'home')]: conf({ keys: l.home.slice(0, k) }),
      },
    });
  };
  const sim = (t: Training) => buildSchedule(t).matches.filter((m) => m.block === 'sim').map((m) => ({ id: m.id, kind: m.kind, a: m.sideA, b: m.sideB }));
  const phaseIds = (t: Training) => rowsOf(t).filter((r) => r.league).map((r) => r.league!.phaseId);
  const sheetMatches = (t: Training) =>
    leagueSheet(t, buildSchedule(t))!
      .rows.filter((r) => r.home.length && r.phaseId !== 'pen')
      .map((r) => ({ no: r.no, a: r.home, b: r.guest }));
  const scheduleMatches = (t: Training) => buildSchedule(t).matches.filter((m) => m.block === 'sim').map((m) => ({ no: m.round, a: m.sideA, b: m.sideB }));

  const cases: [string, number, (t: Training) => Training][] = [
    ['8 → 7 (host odejde)', 8, (t) => ({ ...t, attendees: t.attendees.filter((p) => p !== t.league!.guest[3]) })],
    ['7 → 8 (přijde nový)', 7, (t) => ({ ...t, attendees: [...t.attendees, 'X'] })],
    ['6 → 5 (domácí odejde)', 6, (t) => ({ ...t, attendees: t.attendees.filter((p) => p !== t.league!.home[2]) })],
    ['4 → 5 (přijde nový)', 4, (t) => ({ ...t, attendees: [...t.attendees, 'X'] })],
  ];
  it.each(cases)('%s: potvrzené zápasy beze změny, fáze stejné, Souhrn = rozpis', (_name, n, change) => {
    const t = drawnWithFirst(n);
    const before = sim(t);
    expect(before.length).toBeGreaterThan(0);
    const t2 = change(t);
    expect(sim(t2)).toEqual(before);
    expect(phaseIds(t2)).toEqual(phaseIds(t));
    expect(sheetMatches(t2)).toEqual(scheduleMatches(t2));
    expect(sheetMatches(t2)).toEqual(scheduleMatches(t));
  });

  it('počet střelců na penalty podle týmů při losu, nový hráč jde vybrat jako náhradník', () => {
    const t = { ...drawnWithFirst(7), attendees: [...H(7), 'X'] };
    const setup = leagueSetupOf(t, []);
    // Nový hráč jde do menšího týmu (3 : 4 → 4 : 4).
    const side = setup.home.includes('X') ? 'home' : 'guest';
    const team = side === 'home' ? setup.home : setup.guest;
    expect(team).toHaveLength(4);
    expect(team).toContain('X');
    expect(keysPerTeam(setup)).toBe(3);
    expect(validateLineup(setup, {}, PENALTY_PHASE, side, { order: team.slice(0, 3) })).toBeNull();
    expect(validateLineup(setup, {}, PENALTY_PHASE, side, { order: team.slice(0, 4) })).toEqual({ code: 'orderCount' });
    expect(validateLineup(setup, {}, PENALTY_PHASE, side, { order: ['X', ...team.filter((p) => p !== 'X').slice(0, 2)] })).toBeNull();
  });
});

describe('penalty po odchodu hráče (30. 11. 2026, rozhodnutí uživatele: varianta A)', () => {
  /** Los z 8, všechny fáze zkrácené potvrzené, remíza 2 : 2; potom odejde jeden host. */
  const tieThenLeave = (): Training => {
    const l = drawn(8);
    const t0 = base(8, {
      league: { ...l, penaltyFirst: 'home' },
      lineups: {
        [lineupKey('1-2', 'guest')]: conf({ keys: l.guest.slice(0, 4) }),
        [lineupKey('1-2', 'home')]: conf({ keys: l.home.slice(0, 4) }),
        [lineupKey('3-4', 'home')]: conf({ choice: 'singles', picks: { 3: [l.home[0]], 4: [l.home[1]] } }),
        [lineupKey('3-4', 'guest')]: conf({ picks: { 3: [l.guest[0]], 4: [l.guest[1]] } }),
        // Domácí potvrdili pořadí 4 střelců ještě před odchodem.
        [lineupKey(PENALTY_PHASE, 'home')]: conf({ order: l.home.slice(0, 4) }),
      },
    });
    const ms = buildSchedule(t0).matches.filter((m) => m.block === 'sim').sort((a, b) => a.round - b.round);
    const won = ['home', 'guest', 'home', 'guest'];
    const scores = Object.fromEntries(ms.flatMap((m, i) => legIds(m).slice(0, 2).map((id) => [id, won[i] === 'home' ? { ga: 6, gb: 2 } : { ga: 2, gb: 6 }])));
    return { ...t0, scores, attendees: t0.attendees.filter((p) => p !== l.guest[3]) };
  };

  it('počet střelců = menší přítomný tým, nejvýš podle klíčů', () => {
    const t = tieThenLeave();
    const setup = leagueSetupOf(t, []);
    expect(keysPerTeam(setup)).toBe(4);
    expect(penaltyShooters(setup)).toBe(3);
    expect(penaltyShooters({ ...setup, home: setup.home.slice(0, 2), guest: setup.guest })).toBe(2);
    expect(penaltyShooters(reconcileSetup(drawn(7), [...H(7), 'X']))).toBe(3); // nový hráč počet nezvýší
  });

  it('8 → 7 po losu, remíza: kratší strana potvrdí 3 střelce; potvrzené pořadí 4 druhé strany hraje 3 dvojice', () => {
    const t = tieThenLeave();
    const setup = leagueSetupOf(t, []);
    const guests = setup.guest;
    expect(guests).toHaveLength(3);
    expect(validateLineup(setup, t.lineups!, PENALTY_PHASE, 'guest', { order: guests })).toBeNull();
    expect(validateLineup(setup, t.lineups!, PENALTY_PHASE, 'guest', { order: guests.slice(0, 2) })).toEqual({ code: 'orderCount' });
    const t2 = { ...t, lineups: { ...t.lineups, [lineupKey(PENALTY_PHASE, 'guest')]: conf({ order: guests }) } };
    const s = buildSchedule(t2);
    expect(leagueSheet(t2, s)!.tie).toBe(true);
    // Domácí dávají, hosté ne – 1. leg začínají domácí, 2. leg hosté; 3 dvojice = 6 střel na leg.
    const leg = (no: number, homeOdd: boolean) =>
      Array.from({ length: 6 }, (_, i) => ({ id: `${no}-${i}`, leg: no, seq: i, shooter: 'x', keeper: 'y', goal: (i % 2 === 1) === homeOdd, at: no * 10 + i }));
    const pen = leagueSheet({ ...t2, penaltyShots: [...leg(1, false), ...leg(2, true)] }, s)!.penalty!;
    expect(pen.legs[0].shots.length).toBeLessThanOrEqual(6);
    expect(pen.winner).toBe('home');
    expect(pen.legsWon).toEqual({ home: 2, guest: 0 });
  });
});
