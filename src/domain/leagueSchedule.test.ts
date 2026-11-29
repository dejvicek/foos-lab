import { describe, expect, it } from 'vitest';
import { buildSchedule } from './schedule';
import { leagueMatches } from './lineup';
import { leagueTeams, lineupKey } from './league';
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
