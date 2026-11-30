import { describe, expect, it } from 'vitest';
import { trainingDone } from './finished';
import { leagueTeams, lineupKey } from './league';
import { legIds } from './matchFormat';
import { penaltyState } from './penalty';
import { queueOf, runQueue, TRAINING_ITEM } from './queue';
import { buildSchedule } from './schedule';
import type { Lineup, PenaltyShot, Training } from './types';
import { H } from '../test/fixtures';

const conf = (l: Lineup): Lineup => ({ ...l, confirmedAt: 1 });
const { first, second } = leagueTeams(H(8));
const setup = { length: 'short' as const, home: first, guest: second, homeCaptain: first[0], guestCaptain: second[0], at: 1 };
const NOW = 10_000_000;
const lineups = {
  [lineupKey('1-2', 'guest')]: conf({ keys: second.slice(0, 4) }),
  [lineupKey('1-2', 'home')]: conf({ keys: first.slice(0, 4) }),
  [lineupKey('3-4', 'home')]: conf({ choice: 'singles', picks: { 3: [first[0]], 4: [first[1]] } }),
  [lineupKey('3-4', 'guest')]: conf({ picks: { 3: [second[0]], 4: [second[1]] } }),
};
const base = (over: Partial<Training> = {}): Training => ({
  id: 'l', date: '2026-11-30', startTime: '18:00', mode: 'team', tables: 2, attendees: H(8), scores: {}, soloResults: {}, simSplit: 'performance', simTeams: null,
  format: 'custom', durationMin: 60, plan: { simShort: 1 }, lockedRounds: [], league: setup, lineups: {}, playTimes: { [TRAINING_ITEM]: { startedAt: 1 } }, ...over,
});

/** Všechna utkání ligy odehraná (časy) a zápasy vyhrané podle `winners`. */
function played(t: Training, winners: ('home' | 'guest')[]): Training {
  const s = buildSchedule(t);
  const ms = s.matches.filter((m) => m.block === 'sim').sort((a, b) => a.round - b.round);
  const scores = Object.fromEntries(ms.flatMap((m, i) => legIds(m).slice(0, 2).map((id) => [id, winners[i] === 'home' ? { ga: 6, gb: 2 } : { ga: 2, gb: 6 }])));
  const times = Object.fromEntries(queueOf(s).flatMap((e) => (e.kind === 'item' ? [[e.id, { startedAt: 100, endedAt: 200 }]] : [])));
  return { ...t, scores, playTimes: { ...t.playTimes, ...times } };
}
const done = (t: Training): boolean => {
  const s = buildSchedule(t);
  const queue = queueOf(s);
  return trainingDone(t, s, queue, runQueue(queue, t.playTimes ?? {}, [1, 2], NOW));
};

describe('trainingDone – dohraný trénink (30. 11. 2026)', () => {
  it('fáze ligy čeká na zápis: utkání nejsou, trénink není dohraný', () => {
    expect(done(base())).toBe(false);
    expect(done(base({ lineups: { [lineupKey('1-2', 'guest')]: conf({ keys: second.slice(0, 4) }) } }))).toBe(false);
  });

  it('rozhodnutá liga se všemi fázemi potvrzenými a odehranými je dohraná', () => {
    expect(done(played(base({ lineups }), ['home', 'home', 'home', 'guest']))).toBe(true);
  });

  it('remíza bez vítěze penalt dohraná není, s vítězem ano', () => {
    const pen = { ...lineups, [lineupKey('pen', 'home')]: conf({ order: first.slice(0, 4) }), [lineupKey('pen', 'guest')]: conf({ order: second.slice(0, 4) }) };
    const tie = played(base({ lineups: pen, league: { ...setup, penaltyFirst: 'home' } }), ['home', 'guest', 'home', 'guest']);
    expect(done(tie)).toBe(false);
    const order = { home: first.slice(0, 4), guest: second.slice(0, 4) };
    const shots: PenaltyShot[] = [];
    for (let st = penaltyState(order, 'home', shots); st.next; st = penaltyState(order, 'home', shots))
      shots.push({ id: `s${shots.length}`, leg: st.next.leg, seq: st.next.seq, shooter: st.next.shooter, keeper: st.next.keeper, goal: st.next.side === 'home', at: 1 });
    expect(done({ ...tie, penaltyShots: shots })).toBe(true);
  });

  it('ukončený trénink je dohraný vždy', () => {
    expect(done(base({ playTimes: { [TRAINING_ITEM]: { startedAt: 1, endedAt: 2 } } }))).toBe(true);
  });
});

describe('trainingDone – bez utkání', () => {
  it('trénink bez utkání i bez fází ligy nemá co hrát (jako dřív Moje hry / Trénink)', () => {
    const t = base({ plan: {}, league: null });
    expect(done(t)).toBe(true);
  });
});
