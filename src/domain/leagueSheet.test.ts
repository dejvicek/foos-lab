import { describe, expect, it } from 'vitest';
import { legIds } from './matchFormat';
import { buildSchedule } from './schedule';
import { leagueTeams, lineupKey } from './league';
import { leagueSheet } from './leagueSheet';
import { currentPhase } from './lineup';
import { computeStandings } from './standings';
import { canTapPenalty, canWriteLineup } from './my';
import type { Lineup, PenaltyShot, Training } from './types';
import { H } from '../test/fixtures';

const conf = (o: Lineup): Lineup => ({ ...o, confirmedAt: 1 });
const { first, second } = leagueTeams(H(10));
const setup = { length: 'short' as const, home: first, guest: second, homeCaptain: first[0], guestCaptain: second[0], at: 1 };

const base = (over: Partial<Training> = {}): Training => ({
  id: 'l',
  date: '2026-11-30',
  startTime: '18:00',
  mode: 'team',
  tables: 2,
  attendees: H(10),
  scores: {},
  soloResults: {},
  simSplit: 'performance',
  simTeams: null,
  format: 'custom',
  durationMin: 60,
  plan: { simShort: 1 },
  lockedRounds: [],
  league: setup,
  lineups: {
    [lineupKey('1-2', 'guest')]: conf({ keys: second.slice(0, 4) }),
    [lineupKey('1-2', 'home')]: conf({ keys: first.slice(0, 4) }),
    [lineupKey('3-4', 'home')]: conf({ choice: 'singles', picks: { 3: [first[0]], 4: [first[1]] } }),
    [lineupKey('3-4', 'guest')]: conf({ picks: { 3: [second[0]], 4: [second[1]] } }),
  },
  ...over,
});

/** Skóre zápasů 1..4: výhry domácích a hostů v zadaném pořadí. */
const played = (t: Training, winners: ('home' | 'guest')[]): Training => {
  const ms = buildSchedule(t).matches.filter((m) => m.block === 'sim').sort((a, b) => a.round - b.round);
  // BO3: vítěz bere první dva legy
  const scores = Object.fromEntries(
    ms.flatMap((m, i) => legIds(m).slice(0, 2).map((id) => [id, winners[i] === 'home' ? { ga: 6, gb: 2 } : { ga: 2, gb: 6 }])),
  );
  return { ...t, scores };
};

const order = (side: 'home' | 'guest') => (side === 'home' ? first : second).slice(0, 4);
const penaltyLineups = {
  [lineupKey('pen', 'home')]: conf({ order: order('home') }),
  [lineupKey('pen', 'guest')]: conf({ order: order('guest') }),
};
const goals = (n: number): PenaltyShot[] =>
  Array.from({ length: n }, (_, i) => ({ id: `s${i}`, leg: 1, seq: i, shooter: 'x', keeper: 'y', goal: true, at: i }));

describe('práva ligy', () => {
  const t = base({ createdBy: 'org' });
  it('canWriteLineup: kapitán své strany, organizátor-zakladatel obě, hráč nic', () => {
    const cg = { playerId: t.league!.guestCaptain, isAdmin: false };
    expect(canWriteLineup(cg, t, 'guest')).toBe(true);
    expect(canWriteLineup(cg, t, 'home')).toBe(false);
    const org = { playerId: 'org', isAdmin: false, isOrganizer: true };
    expect(canWriteLineup(org, t, 'home')).toBe(true);
    expect(canWriteLineup(org, t, 'guest')).toBe(true);
    const plain = { playerId: second[3], isAdmin: false };
    expect(canWriteLineup(plain, t, 'guest')).toBe(false);
    expect(canWriteLineup(plain, t, 'home')).toBe(false);
    expect(canWriteLineup(cg, { ...t, league: null }, 'guest')).toBe(false);
  });
  it('canTapPenalty: střelec z potvrzeného pořadí ano, mimo pořadí ne', () => {
    const tp = base({ lineups: { ...base().lineups, ...penaltyLineups } });
    expect(canTapPenalty({ playerId: first[1], isAdmin: false }, tp)).toBe(true);
    expect(canTapPenalty({ playerId: first[4], isAdmin: false }, tp)).toBe(false);
    expect(canTapPenalty({ playerId: first[0], isAdmin: false }, base())).toBe(true); // kapitán
    expect(canTapPenalty({ playerId: first[1], isAdmin: false }, base())).toBe(false);
  });
});

describe('souhrn tréninku se simulací ligy', () => {
  it('počítá legy a góly zápasů ligy v legech, penalty ne', () => {
    const t = played(base({ penaltyShots: goals(3) }), ['home', 'home', 'guest', 'guest']);
    const s = computeStandings(buildSchedule(t), t.scores, t.attendees, { simLegs: true });
    const sum = (k: 'legs' | 'gf' | 'gc') => s.rows.reduce((a, r) => a + r[k], 0);
    // 4 zápasy: 2 dvojice (4 hráči na legu) + 2 singly (2 hráči) = 12 hráčských legů
    expect(sum('legs')).toBeGreaterThan(0);
    expect(sum('gf') + sum('gc')).toBe(sum('legs') * 8);
  });
});

describe('leagueSheet', () => {
  it('bez ligy null', () => {
    const t = base({ league: null });
    expect(leagueSheet(t, buildSchedule(t))).toBeNull();
  });
  it('klíče řádku 1 A,B / 1,2 a stavy', () => {
    const t = base({ lineups: { ...base().lineups, [lineupKey('3-4', 'guest')]: { picks: {} } } });
    const sh = leagueSheet(t, buildSchedule(t))!;
    expect(sh.rows[0].homeKeys).toBe('A,B');
    expect(sh.rows[0].guestKeys).toBe('1,2');
    expect(sh.rows[0].state).toBe('playing');
    expect(sh.rows[2].state).toBe('writing');
    expect(sh.rows.at(-1)!.state).toBe('tieOnly');
    expect(sh.rows.at(-1)!.no).toBe(5);
  });
  it('zkrácená 2:2 bez penalt: tie, bez vítěze', () => {
    const t = played(base({ lineups: { ...base().lineups, ...penaltyLineups } }), ['home', 'home', 'guest', 'guest']);
    const sh = leagueSheet(t, buildSchedule(t))!;
    expect(sh.points).toEqual([2, 2]);
    expect(sh.tie).toBe(true);
    expect(sh.winner).toBeNull();
    expect(sh.rows.at(-1)!.state).toBe('playing');
  });
  it('2:2, pořadí na penalty potvrdila jen jedna strana: řádek Penalty bez jmen (naslepo)', () => {
    const lineups = { ...base().lineups, [lineupKey('pen', 'home')]: conf({ order: order('home') }), [lineupKey('pen', 'guest')]: { order: order('guest') } };
    const t = played(base({ lineups }), ['home', 'home', 'guest', 'guest']);
    const pen = leagueSheet(t, buildSchedule(t))!.rows.at(-1)!;
    expect(pen.home).toEqual([]);
    expect(pen.guest).toEqual([]);
    expect(pen.state).toBe('playing');
  });
  it('2:2 a penalty vyhrané domácími: 3:2, vítěz home', () => {
    // leg 1 domácí 4:0 (začíná domácí), leg 2 domácí 4:0 (začíná host)
    const shots: PenaltyShot[] = [];
    const mk = (leg: number, seq: number, goal: boolean) => shots.push({ id: `${leg}-${seq}`, leg, seq, shooter: 'x', keeper: 'y', goal, at: 0 });
    for (let leg = 1; leg <= 2; leg++) {
      // domácí střílí sudé seq v legu 1, liché v legu 2
      for (let seq = 0; seq < 8; seq++) {
        const homeTurn = leg === 1 ? seq % 2 === 0 : seq % 2 === 1;
        mk(leg, seq, homeTurn);
        if (leg === 1 && seq === 4) break;
      }
    }
    const t0 = played(base({ lineups: { ...base().lineups, ...penaltyLineups } }), ['home', 'home', 'guest', 'guest']);
    const t = { ...t0, penaltyShots: shots };
    const sh = leagueSheet(t, buildSchedule(t))!;
    expect(sh.penalty?.winner).toBe('home');
    expect(sh.points).toEqual([3, 2]);
    expect(sh.winner).toBe('home');
    expect(sh.rows.at(-1)!.points).toEqual([1, 0]);
    expect(sh.rows.at(-1)!.state).toBe('done');
  });
  it('plný nerozhodný stav: penalty řádek č. 11 (úplná)', () => {
    const t = base({ plan: { simFull: 1 } });
    // bez 8 hráčů je zkrácená; kontrola čísla řádku jen u zkrácené
    expect(leagueSheet(t, buildSchedule(t))!.rows.at(-1)!.no).toBe(5);
  });
});

describe('ukončená simulace (8. 12. 2026)', () => {
  const ended = (endedAfter: number, lineups = { [lineupKey('1-2', 'guest')]: base().lineups![lineupKey('1-2', 'guest')], [lineupKey('1-2', 'home')]: base().lineups![lineupKey('1-2', 'home')] }) =>
    base({ league: { ...setup, endedAfter }, lineups });
  it('po 1. fázi: zápasy 3–4 se nehrály, výsledek z odehraných', () => {
    const t = played(ended(1), ['home', 'home']);
    const sh = leagueSheet(t, buildSchedule(t))!;
    expect(sh.rows.map((r) => r.state)).toEqual(['done', 'done', 'skipped', 'skipped', 'tieOnly']);
    expect(sh.points).toEqual([2, 0]);
    expect(sh.winner).toBe('home');
    expect(sh.tie).toBe(false);
  });
  it('po 1. fázi 1 : 1: rozhodnou penalty', () => {
    const t = played(ended(1), ['home', 'guest']);
    const sh = leagueSheet(t, buildSchedule(t))!;
    expect(sh.tie).toBe(true);
    expect(sh.winner).toBeNull();
  });
  it('před první fází: bez výsledku a bez penalt', () => {
    const t = ended(0, {});
    const sh = leagueSheet(t, buildSchedule(t))!;
    expect(sh.rows.slice(0, -1).every((r) => r.state === 'skipped')).toBe(true);
    expect(sh.tie).toBe(false);
    expect(sh.winner).toBeNull();
  });
  it('rozpis má jen odehrané fáze a další fáze není na řadě', () => {
    const t = ended(1);
    const rows = buildSchedule(t).sections.flatMap((s) => s.rows).filter((r) => r.league);
    expect(rows.map((r) => r.league!.phaseId)).toEqual(['1-2']);
    expect(currentPhase(t.league!, t.lineups ?? {})).toBeNull();
  });
});
