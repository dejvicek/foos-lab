import { describe, expect, it } from 'vitest';
import { keysPerTeam, leaguePhases, lineupKey } from './league';
import { canConfirm, currentPhase, keyHolders, leagueMatches, penaltyStatus, phaseNeed, phaseStatus, pickSize, validateLineup } from './lineup';
import type { LeagueSetup, Lineup, Training } from './types';

const home = ['h1', 'h2', 'h3', 'h4', 'h9'];
const guest = ['g1', 'g2', 'g3', 'g4', 'g9'];
const setup: LeagueSetup = { length: 'full', home, guest, homeCaptain: 'h1', guestCaptain: 'g1', at: 0 };
const phases = leaguePhases('full', 4);
const P = (id: string) => phases.find((p) => p.id === id)!;
const L = (o: Lineup): Lineup => o;
const conf = (o: Lineup): Lineup => ({ ...o, confirmedAt: 1 });
const k = (p: string, s: 'home' | 'guest') => lineupKey(p, s);

describe('pořadí psaní', () => {
  it('hosté první, domácí po nich', () => {
    expect(phaseStatus(P('1-2'), {})).toBe('guest');
    expect(canConfirm(setup, {}, '1-2', 'home')).toBe(false);
    expect(canConfirm(setup, {}, '1-2', 'guest')).toBe(true);
    const g = { [k('1-2', 'guest')]: conf({ keys: ['g1', 'g2', 'g3', 'g4'] }) };
    expect(phaseStatus(P('1-2'), g)).toBe('home');
    expect(canConfirm(setup, g, '1-2', 'home')).toBe(true);
    const both = { ...g, [k('1-2', 'home')]: conf({ keys: ['h1', 'h2', 'h3', 'h4'] }) };
    expect(phaseStatus(P('1-2'), both)).toBe('confirmed');
    expect(canConfirm(setup, both, '1-2', 'home')).toBe(false);
    expect(currentPhase(setup, both)?.id).toBe('3-4');
  });
  it('fáze s volbou čeká na domácí', () => {
    expect(phaseStatus(P('3-4'), {})).toBe('choice');
    expect(canConfirm(setup, {}, '3-4', 'guest')).toBe(false);
    const l = { [k('3-4', 'home')]: L({ choice: 'singles' }) };
    expect(phaseStatus(P('3-4'), l)).toBe('guest');
    expect(canConfirm(setup, l, '3-4', 'guest')).toBe(true);
  });
  it('penalty naslepo', () => {
    expect(canConfirm(setup, {}, 'pen', 'home')).toBe(true);
    expect(canConfirm(setup, {}, 'pen', 'guest')).toBe(true);
    expect(penaltyStatus({ [k('pen', 'home')]: conf({ order: ['h1'] }) })).toBe('blind');
    expect(penaltyStatus({ [k('pen', 'home')]: conf({}), [k('pen', 'guest')]: conf({}) })).toBe('confirmed');
    expect(canConfirm(setup, { [k('pen', 'home')]: conf({}) }, 'pen', 'home')).toBe(false);
  });
});

describe('validateLineup', () => {
  const first = { [k('1-2', 'home')]: conf({ keys: ['h1', 'h2', 'h3', 'h4'] }) };
  it('klíče', () => {
    expect(validateLineup(setup, first, '6-7', 'home', { keys: ['h4', 'h2', 'h3', 'h1'] })).toMatchObject({ code: 'twoKeys' });
    expect(validateLineup(setup, first, '6-7', 'home', { keys: ['h1', 'h2', 'h3', 'h9'] })).toBeNull();
    expect(validateLineup(setup, first, '6-7', 'home', { keys: ['h1', 'h2', 'h3', 'h1'] })).toEqual({ code: 'twoKeys', player: 'h1' });
    const swapped = { ...first, [k('6-7', 'home')]: conf({ keys: ['h1', 'h2', 'h3', 'h9'] }) };
    expect(validateLineup(setup, swapped, '8-9', 'home', { keys: ['h1', 'h2', 'h3', 'h4'] })).toBeNull();
    expect(validateLineup(setup, {}, '1-2', 'home', { keys: ['h1', 'h2', null, 'h4'] })).toEqual({ code: 'missing' });
  });
  it('singly jen v zápasech 3 a 10', () => {
    const l3 = { [k('3-4', 'home')]: conf({ choice: 'goalieWar', picks: { 3: ['h9'], 4: ['h2'] } }) };
    expect(validateLineup(setup, {}, '3-4', 'home', { choice: 'goalieWar', picks: { 3: ['h9'], 4: ['h2'] } })).toBeNull();
    expect(validateLineup(setup, l3, '10', 'home', { picks: { 10: ['h9'] } })).toEqual({ code: 'twoSingles', player: 'h9' });
    expect(validateLineup(setup, {}, '3-4', 'home', { choice: 'goalieWar', picks: { 3: ['h2'], 4: ['h9'] } })).toBeNull();
    const l = { [k('3-4', 'home')]: conf({ choice: 'goalieWar', picks: { 3: ['h2'], 4: ['h9'] } }) };
    expect(validateLineup(setup, l, '10', 'home', { picks: { 10: ['h9'] } })).toBeNull();
  });
  it('host dědí volbu domácích; bez volby chybí', () => {
    const l = { [k('3-4', 'home')]: L({ choice: 'goalieWar' }) };
    expect(validateLineup(setup, l, '3-4', 'guest', { picks: { 3: ['g1'], 4: ['g2'] } })).toBeNull();
    expect(validateLineup(setup, {}, '3-4', 'guest', { picks: { 3: ['g1'], 4: ['g2'] } })).toEqual({ code: 'missing' });
    expect(validateLineup(setup, {}, '3-4', 'home', { picks: { 3: ['h1'], 4: ['h2'] } })).toEqual({ code: 'missing' });
  });
  it('zkrácená liga se 2 klíči', () => {
    const s2: LeagueSetup = { ...setup, length: 'short', home: ['h1', 'h2'], guest: ['g1', 'g2'] };
    expect(validateLineup(s2, {}, '1', 'home', { keys: ['h1', 'h2'] })).toBeNull();
    expect(validateLineup(s2, {}, '2-3', 'home', { keys: ['h1', 'h2'] })).toBeNull();
    expect(validateLineup(s2, {}, '2-3', 'home', { keys: ['h1', 'h1'] })).toMatchObject({ code: 'twoKeys' });
  });
  it('fáze a tým', () => {
    expect(validateLineup(setup, {}, '3-4', 'home', { choice: 'singles', picks: { 3: ['h2'], 4: ['h2'] } })).toMatchObject({ code: 'samePhase', player: 'h2' });
    expect(validateLineup(setup, {}, '3-4', 'home', { choice: 'singles', picks: { 3: ['g2'], 4: ['h2'] } })).toEqual({ code: 'notInTeam', player: 'g2' });
  });
  it('penalty', () => {
    expect(validateLineup(setup, {}, 'pen', 'home', { order: ['h1', 'h2', 'h3'] })).toMatchObject({ code: 'orderCount' });
    expect(validateLineup(setup, {}, 'pen', 'home', { order: ['h1', 'h2', 'h3', 'h3'] })).toMatchObject({ code: 'order' });
    expect(validateLineup(setup, {}, 'pen', 'home', { order: ['h1', 'h2', 'h3', 'h4'] })).toBeNull();
  });
  it('potvrzená je finální', () => {
    expect(validateLineup(setup, first, '1-2', 'home', { keys: ['h1', 'h2', 'h3', 'h4'] })).toMatchObject({ code: 'confirmed' });
  });
});

describe('keyHolders / pickSize', () => {
  it('předvyplní z minulých fází', () => {
    const l = { [k('1-2', 'home')]: conf({ keys: ['h1', 'h2', 'h3', 'h4'] }), [k('6-7', 'home')]: conf({ keys: ['h1', 'h2', 'h3', 'h9'] }) };
    expect(keyHolders(setup, l, 'home', '8-9')).toEqual(['h1', 'h2', 'h3', 'h9']);
    expect(keyHolders(setup, l, 'home', '6-7')).toEqual(['h1', 'h2', 'h3', 'h4']);
    expect(keyHolders(setup, {}, 'guest', '1-2')).toEqual([null, null, null, null]);
  });
  it('pickSize', () => {
    const d = P('5').matches[0];
    expect(pickSize(d, 'twoBall')).toBe(2);
    expect(pickSize(d, 'fourOnFour')).toBe(4);
    expect(pickSize(P('3-4').matches[1], 'goalieWar')).toBe(1);
    expect(keysPerTeam(setup)).toBe(4);
  });
});

describe('leagueMatches', () => {
  const tr = (lineups: Record<string, Lineup>) => ({ matchFormats: { simFull: { bestOf: 5, legTo: 5, finalWinBy2: true, cap: 8 } }, lineups }) as unknown as Training;
  it('jen potvrzené fáze', () => {
    const l = { [k('1-2', 'home')]: conf({ keys: ['h1', 'h2', 'h3', 'h4'] }), [k('1-2', 'guest')]: conf({ keys: ['g1', 'g2', 'g3', 'g4'] }) };
    const m = leagueMatches(tr(l), setup);
    expect(m).toHaveLength(2);
    expect(m[0]).toMatchObject({ id: 'sim|1|1|h1+h2vg1+g2', block: 'sim', round: 1, table: 1, kind: 'doubles', discipline: 'simFull', bestOf: 5 });
    expect(m[1]).toMatchObject({ id: 'sim|2|2|h3+h4vg3+g4', table: 2 });
    expect(leagueMatches(tr({ [k('1-2', 'home')]: conf({ keys: ['h1', 'h2', 'h3', 'h4'] }) }), setup)).toHaveLength(0);
  });
  it.each(['goalieWar', 'singles'] as const)('fáze 3-4 s volbou %s: zápas 3 zůstane simFull, 4 má volbu', (c) => {
    const l = {
      [k('3-4', 'home')]: conf({ choice: c, picks: { 3: ['h9'], 4: ['h2'] } }),
      [k('3-4', 'guest')]: conf({ picks: { 3: ['g9'], 4: ['g2'] } }),
    };
    const m = leagueMatches(tr(l), setup);
    expect(m.map((x) => x.discipline)).toEqual(['simFull', c]);
    expect(m.every((x) => x.kind === 'singles')).toBe(true);
  });
  it('4 na 4 má vlastní formát', () => {
    const l = {
      [k('5', 'home')]: conf({ choice: 'fourOnFour', picks: { 5: ['h1', 'h2', 'h3', 'h4'] } }),
      [k('5', 'guest')]: conf({ picks: { 5: ['g1', 'g2', 'g3', 'g4'] } }),
    };
    const m = leagueMatches(tr(l), setup);
    expect(m).toHaveLength(1);
    expect(m[0]).toMatchObject({ kind: 'quads', discipline: 'fourOnFour', bestOf: 3, legTo: 6, finalWinBy2: true, cap: 10 });
    expect(m[0].sideA).toHaveLength(4);
  });
});

describe('phaseNeed (8. 12. 2026)', () => {
  it('různí hráči na fázi; bez volby menší disciplína', () => {
    const [p12, p34, p5, , , p10] = leaguePhases('full', 4);
    expect(phaseNeed(p12)).toBe(4);
    expect(phaseNeed(p34)).toBe(2);
    expect(phaseNeed(p5)).toBe(2);
    expect(phaseNeed(p5, 'fourOnFour')).toBe(4);
    expect(phaseNeed(p10)).toBe(1);
    expect(phaseNeed(leaguePhases('short', 3)[0])).toBe(3);
  });
});
