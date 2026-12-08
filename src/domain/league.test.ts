import { describe, expect, it } from 'vitest';
import { keyLabel, keysPerTeam, leagueLength, leaguePhases, lineupKey, newSetup, reconcileSetup, setupPhases } from './league';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `h${i + 1}`);
const ph = (l: 'short' | 'full', k: 2 | 3 | 4) => leaguePhases(l, k);
const all = (l: 'short' | 'full', k: 2 | 3 | 4) => ph(l, k).flatMap((p) => p.matches);

describe('leaguePhases', () => {
  it('full 4', () => {
    expect(ph('full', 4).map((p) => p.id)).toEqual(['1-2', '3-4', '5', '6-7', '8-9', '10']);
    const m = all('full', 4);
    expect(m).toHaveLength(10);
    const k = (no: number) => m.find((x) => x.no === no) as any;
    expect([k(1).homeKeys, k(1).guestKeys]).toEqual([[0, 1], [0, 1]]);
    expect([k(2).homeKeys, k(2).guestKeys]).toEqual([[2, 3], [2, 3]]);
    expect([k(6).homeKeys, k(6).guestKeys]).toEqual([[0, 3], [0, 2]]);
    expect([k(7).homeKeys, k(7).guestKeys]).toEqual([[1, 2], [1, 3]]);
    expect([k(8).homeKeys, k(8).guestKeys]).toEqual([[0, 2], [1, 2]]);
    expect([k(9).homeKeys, k(9).guestKeys]).toEqual([[1, 3], [0, 3]]);
    expect(k(3)).toMatchObject({ kind: 'pick', size: 1, singles: true });
    expect(k(10)).toMatchObject({ kind: 'pick', size: 1, singles: true });
    expect(k(4)).toMatchObject({ size: 1, choice: ['goalieWar', 'singles'] });
    expect(k(5)).toMatchObject({ size: 2, choice: ['twoBall', 'fourOnFour'] });
  });
  it('short 4', () => {
    expect(ph('short', 4).map((p) => p.id)).toEqual(['1-2', '3-4']);
    expect(all('short', 4).map((x) => x.no)).toEqual([1, 2, 3, 4]);
    expect(all('short', 4)[3]).toMatchObject({ choice: ['goalieWar', 'singles'] });
  });
  it('short 3', () => {
    expect(ph('short', 3).map((p) => p.id)).toEqual(['1-2', '3-4']);
    expect(ph('short', 3)[0].matches).toEqual([
      { no: 1, kind: 'keys', homeKeys: [0, 1], guestKeys: [0, 1] },
      { no: 2, kind: 'keys', homeKeys: [2], guestKeys: [2] },
    ]);
    expect(ph('short', 3)[1].matches).toEqual(ph('short', 4)[1].matches);
  });
  it('short 2', () => {
    const p = ph('short', 2);
    expect(p.map((x) => x.id)).toEqual(['1', '2-3', '4']);
    expect(p[0].matches).toEqual([{ no: 1, kind: 'keys', homeKeys: [0, 1], guestKeys: [0, 1] }]);
    expect(p[1].matches).toEqual([
      { no: 2, kind: 'keys', homeKeys: [0], guestKeys: [0] },
      { no: 3, kind: 'keys', homeKeys: [1], guestKeys: [1] },
    ]);
    expect(p[2].matches[0]).toMatchObject({ no: 4, choice: ['goalieWar', 'singles'] });
  });
  it('počty zápasů', () => {
    for (const k of [2, 3, 4] as const) expect(all('short', k)).toHaveLength(4);
  });
});

describe('league helpers', () => {
  it('keysPerTeam', () => {
    expect(keysPerTeam({ home: ids(5), guest: ids(5) })).toBe(4);
    expect(keysPerTeam({ home: ids(3), guest: ids(2) })).toBe(2);
    expect(keysPerTeam({ home: ids(4), guest: ids(3) })).toBe(3);
  });
  it('leagueLength', () => {
    expect(leagueLength('full', 7)).toBe('short');
    expect(leagueLength('full', 8)).toBe('full');
  });
  it('newSetup', () => {
    const a = newSetup('short', ids(10), true, 1000);
    expect(a.home).toEqual(['h1', 'h4', 'h5', 'h8', 'h9']);
    expect(a.guest).toEqual(['h2', 'h3', 'h6', 'h7', 'h10']);
    expect([a.homeCaptain, a.guestCaptain, a.at]).toEqual(['h1', 'h2', 1000]);
    const b = newSetup('short', ids(10), false, 1);
    expect(b.home).toEqual(a.guest);
    expect(b.homeCaptain).toBe('h2');
    expect(b.guestCaptain).toBe('h1');
  });
  it('reconcileSetup: odchozí ven, nový do menšího, při shodě k hostům', () => {
    const s = newSetup('short', ids(10), true, 1);
    const r1 = reconcileSetup(s, ids(10).filter((p) => p !== 'h4').concat('x'));
    expect(r1.home).not.toContain('h4');
    expect(r1.home).toContain('x');
    const r2 = reconcileSetup(s, ids(10).concat('x'));
    expect(r2.guest).toContain('x');
    expect(r1.homeCaptain).toBe('h1');
  });
  it('labels', () => {
    expect(keyLabel('home', 3)).toBe('D');
    expect(keyLabel('guest', 0)).toBe('1');
    expect(lineupKey('1-2', 'home')).toBe('1-2|home');
  });
});

describe('setupPhases (8. 12. 2026)', () => {
  it('ukončená simulace má jen fáze před ukončením', () => {
    const s = { length: 'full' as const, home: ['a', 'b', 'c', 'd'], guest: ['e', 'f', 'g', 'h'] };
    expect(setupPhases(s).map((p) => p.id)).toEqual(['1-2', '3-4', '5', '6-7', '8-9', '10']);
    expect(setupPhases({ ...s, endedAfter: 2 }).map((p) => p.id)).toEqual(['1-2', '3-4']);
    expect(setupPhases({ ...s, endedAfter: 0 })).toEqual([]);
  });
});
