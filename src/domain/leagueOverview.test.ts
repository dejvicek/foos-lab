import { describe, expect, it } from 'vitest';
import { leagueTeams, lineupKey } from './league';
import { leagueMatches } from './lineup';
import { legIds } from './matchFormat';
import { leagueOverview } from './leagueOverview';
import type { LeagueSetup, Lineup, Training } from './types';
import { H } from '../test/fixtures';

const conf = (o: Lineup): Lineup => ({ ...o, confirmedAt: 1 });
const { first, second } = leagueTeams(H(10));
const setup: LeagueSetup = { length: 'full', home: first, guest: second, homeCaptain: first[0], guestCaptain: second[0], at: 1 };
const base = (over: Partial<Training> = {}): Training => ({
  id: 'l', date: '2026-12-08', startTime: '18:00', mode: 'team', tables: 2, attendees: H(10), scores: {}, soloResults: {},
  simSplit: 'performance', simTeams: null, format: 'custom', durationMin: 180, plan: { simFull: 1 }, lockedRounds: [], league: setup, lineups: {}, ...over,
});
const G = second.slice(0, 4);
const Hm = first.slice(0, 4);

describe('leagueOverview (8. 12. 2026)', () => {
  it('hosté píšou 1. fázi: všech 10 zápasů, klíče podle konceptu, soupeř bez jmen', () => {
    const o = leagueOverview(base(), setup, 'guest', '1-2', G);
    expect(o.map((p) => [p.id, p.state])).toEqual([['1-2', 'now'], ['3-4', 'next'], ['5', 'next'], ['6-7', 'next'], ['8-9', 'next'], ['10', 'next']]);
    expect(o.flatMap((p) => p.matches.map((m) => m.no))).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const m6 = o[3].matches[0];
    expect(m6).toMatchObject({ kind: 'keys', mine: [{ key: '1', player: G[0] }, { key: '3', player: G[2] }], theirs: [{ key: 'A', player: null }, { key: 'D', player: null }] });
    expect(o[1].matches[1]).toMatchObject({ kind: 'pick', singles: false, choice: ['goalieWar', 'singles'], chosen: null });
    expect(o[5].matches[0]).toMatchObject({ kind: 'pick', singles: true });
  });

  it('domácí píšou 6–7 po odehraných fázích: výsledky, jména soupeře, střídání označené', () => {
    const lineups = {
      [lineupKey('1-2', 'guest')]: conf({ keys: G }), [lineupKey('1-2', 'home')]: conf({ keys: Hm }),
      [lineupKey('3-4', 'home')]: conf({ choice: 'singles', picks: { 3: [first[4]], 4: [first[1]] } }), [lineupKey('3-4', 'guest')]: conf({ picks: { 3: [second[4]], 4: [second[0]] } }),
      [lineupKey('5', 'home')]: conf({ choice: 'twoBall', picks: { 5: [first[0], first[2]] } }), [lineupKey('5', 'guest')]: conf({ picks: { 5: [second[1], second[2]] } }),
      [lineupKey('6-7', 'guest')]: conf({ keys: [G[0], G[1], G[2], second[4]] }),
    };
    let t = base({ lineups });
    const m1 = leagueMatches(t, setup).find((m) => m.round === 1)!;
    t = { ...t, scores: Object.fromEntries(legIds(m1).slice(0, 2).map((id) => [id, { ga: 6, gb: 2 }])) };
    const draft = [Hm[0], Hm[1], Hm[2], first[4]];
    const o = leagueOverview(t, setup, 'home', '6-7', draft);
    expect(o.map((p) => p.state)).toEqual(['playing', 'playing', 'playing', 'now', 'next', 'next']);
    expect(o[0].matches[0]).toMatchObject({ kind: 'played', no: 1, mine: [Hm[0], Hm[1]], theirs: [G[0], G[1]], games: [2, 0], over: true });
    expect(o[2].matches[0]).toMatchObject({ kind: 'played', discipline: 'twoBall' });
    expect(o[3].matches[0]).toMatchObject({ kind: 'keys', mine: [{ key: 'A', player: Hm[0], changed: false }, { key: 'D', player: first[4], changed: true }], theirs: [{ key: '1', player: G[0] }, { key: '3', player: G[2] }] });
    expect(o[4].matches[1]).toMatchObject({ kind: 'keys', mine: [{ key: 'B' }, { key: 'D', player: first[4], changed: true }], theirs: [{ key: '1', player: G[0] }, { key: '4', player: second[4] }] });
  });

  it('pohled hostů na odehraný zápas: hosté první, legy obráceně', () => {
    const lineups = { [lineupKey('1-2', 'guest')]: conf({ keys: G }), [lineupKey('1-2', 'home')]: conf({ keys: Hm }) };
    let t = base({ lineups });
    const m1 = leagueMatches(t, setup).find((m) => m.round === 1)!;
    t = { ...t, scores: Object.fromEntries(legIds(m1).slice(0, 2).map((id) => [id, { ga: 6, gb: 2 }])) };
    const o = leagueOverview(t, setup, 'guest', '3-4');
    expect(o[0].matches[0]).toMatchObject({ kind: 'played', mine: [G[0], G[1]], theirs: [Hm[0], Hm[1]], games: [0, 2] });
  });

  it('ukončená simulace: jen hrané fáze', () => {
    const lineups = { [lineupKey('1-2', 'guest')]: conf({ keys: G }), [lineupKey('1-2', 'home')]: conf({ keys: Hm }) };
    const s = { ...setup, endedAfter: 1 };
    expect(leagueOverview(base({ league: s, lineups }), s, 'guest', '3-4').map((p) => p.id)).toEqual(['1-2']);
  });
});
