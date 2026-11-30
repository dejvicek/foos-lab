import { describe, expect, it } from 'vitest';
import { computePenaltyLadder } from './penaltyLadder';
import { training } from '../test/fixtures';
import type { PenaltyShot, Training } from './types';

const shot = (id: string, seq: number, shooter: string, keeper: string, goal: boolean): PenaltyShot => ({ id, leg: 1, seq, shooter, keeper, goal, at: 0 });

/** Rozstřel 1 na 1: A (domácí) střílí na B a B na A, střídavě. */
function withPenalties(t: Training, results: [boolean, boolean][]): Training {
  const shots: PenaltyShot[] = [];
  results.forEach(([a, b], i) => {
    shots.push(shot(`${t.id}-a${i}`, 2 * i, 'A', 'B', a));
    shots.push(shot(`${t.id}-b${i}`, 2 * i + 1, 'B', 'A', b));
  });
  return {
    ...t,
    league: { length: 'short', home: ['A'], guest: ['B'], homeCaptain: 'A', guestCaptain: 'B', penaltyFirst: 'home', at: 0 },
    lineups: { 'pen|home': { order: ['A'] }, 'pen|guest': { order: ['B'] } },
    penaltyShots: shots,
  };
}

const today = '2026-10-31';
const form = { kind: 'form' } as const;

describe('computePenaltyLadder', () => {
  it('sečte střely a zákroky přes tréninky a spočte úspěšnost', () => {
    // A: 4 střely (3 góly), čelí 4 střelám B, 2 chytí (B dá 2 góly)
    const t1 = withPenalties(training('t1', '2026-10-20', 'team', ['A', 'B']), [[true, true], [true, false]]);
    const t2 = withPenalties(training('t2', '2026-10-25', 'team', ['A', 'B']), [[true, true], [false, false]]);
    const rows = computePenaltyLadder([t1, t2], form, today);
    const a = rows.find((r) => r.playerId === 'A')!;
    expect(a).toMatchObject({ shootouts: 2, shots: 4, goals: 3, faced: 4, saves: 2, rate: 0.625, low: true });
    expect(rows.find((r) => r.playerId === 'B')).toMatchObject({ goals: 2, saves: 1, rate: 3 / 8 });
    expect(rows[0].playerId).toBe('A');
  });

  it('vlastní trénink a tréninky mimo období se nepočítají', () => {
    const own = { ...withPenalties(training('p', '2026-10-20', 'team', ['A', 'B']), [[true, true]]), format: 'practice' as const };
    const old = withPenalties(training('o', '2026-01-02', 'team', ['A', 'B']), [[true, true]]);
    expect(computePenaltyLadder([own, old], form, today)).toEqual([]);
    expect(computePenaltyLadder([old], { kind: 'all' }, today)).toHaveLength(2);
  });

  it('low = méně než 3 rozstřely, od 3 je hráč nad čarou a řadí se podle úspěšnosti, pak gólů', () => {
    const ts = ['2026-10-05', '2026-10-10', '2026-10-20'].map((d, i) => withPenalties(training(`t${i}`, d, 'team', ['A', 'B']), [[true, false]]));
    const rows = computePenaltyLadder(ts, form, today);
    expect(rows.map((r) => r.low)).toEqual([false, false]);
    expect(rows[0].rate).toBe(1);
  });
});
