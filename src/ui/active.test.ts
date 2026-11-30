import { activeFor } from './active';
import type { Training } from '../domain/types';
import { buildSchedule } from '../domain/schedule';
import { queueOf } from '../domain/queue';

const t = (over: Partial<Training> = {}): Training => ({
  id: 't1', date: '2026-11-02', startTime: '18:00', mode: 'team', tables: 2, attendees: ['a', 'b', 'c', 'd'],
  scores: {}, soloResults: {}, simSplit: 'order', simTeams: null, format: 'custom', durationMin: 60, plan: { normal: 2 }, lockedRounds: [], breaks: [], ...over,
});
const NOW = new Date(2026, 10, 2, 18, 30).getTime();
const ids = queueOf(buildSchedule(t())).flatMap((e) => (e.kind === 'item' ? [e.id] : []));

describe('běžící trénink pro hráče (Živě / Moje hry)', () => {
  it('nezahájený trénink ani trénink, kde nejsem, není aktivní', () => {
    expect(activeFor([t()], 'a', NOW)).toBeNull();
    expect(activeFor([t({ playTimes: { training: { startedAt: NOW - 60_000 } } })], 'x', NOW)).toBeNull();
  });

  it('zahájený trénink, kde jsem: aktivní; moje hra = utkání na řadě nebo rozehrané', () => {
    const a = activeFor([t({ playTimes: { training: { startedAt: NOW - 60_000 } } })], 'a', NOW)!;
    expect(a.training.id).toBe('t1');
    expect(a.myTurn).toBe(true); // 1. kolo čeká na zahájení
    const playing = activeFor([t({ playTimes: { training: { startedAt: NOW - 60_000 }, [ids[0]]: { startedAt: NOW - 30_000 } } })], 'a', NOW)!;
    expect(playing.myTurn).toBe(false); // hraje, nečeká na zahájení
    expect(playing.myGame).toBe(true);
  });

  it('dohraný trénink ani zahájený před víc než 12 h není aktivní; z více běžících ten naposledy zahájený', () => {
    const done = t({ playTimes: { training: { startedAt: NOW - 3_600_000 }, [ids[0]]: { startedAt: NOW - 3_000_000, endedAt: NOW - 2_900_000 }, [ids[1]]: { startedAt: NOW - 2_800_000, endedAt: NOW - 2_700_000 } } });
    expect(activeFor([done], 'a', NOW)).toBeNull();
    expect(activeFor([t({ playTimes: { training: { startedAt: NOW - 13 * 3_600_000 } } })], 'a', NOW)).toBeNull();
    const older = t({ id: 'old', playTimes: { training: { startedAt: NOW - 600_000 } } });
    const newer = t({ id: 'new', playTimes: { training: { startedAt: NOW - 60_000 } } });
    expect(activeFor([older, newer], 'a', NOW)!.training.id).toBe('new');
  });
});

describe('organizátor, který nehraje', () => {
  it('vidí běžící trénink (Živě), ale nemá Moje hry', () => {
    const run = t({ createdBy: 'org', playTimes: { training: { startedAt: NOW - 60_000 } } });
    const a = activeFor([run], 'org', NOW)!;
    expect(a.training.id).toBe('t1');
    expect(a.plays).toBe(false);
    expect(a.myGame).toBe(false);
    expect(activeFor([run], 'a', NOW)!.plays).toBe(true);
    expect(activeFor([run], 'cizi', NOW)).toBeNull();
  });
});

describe('simulace ligy čeká na zápis (30. 11. 2026)', () => {
  it('trénink bez utkání, jen s nepotvrzenou fází ligy, běží dál (kapitán píše zápis v Moje hry)', async () => {
    const { leagueTeams } = await import('../domain/league');
    const { runningTraining } = await import('./active');
    const players = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    const { first, second } = leagueTeams(players);
    const league = t({
      attendees: players,
      plan: { simShort: 1 },
      league: { length: 'short', home: first, guest: second, homeCaptain: first[0], guestCaptain: second[0], at: 1 },
      playTimes: { training: { startedAt: NOW - 60_000 } },
    });
    expect(activeFor([league], 'a', NOW)?.training.id).toBe('t1');
    expect(runningTraining([league], NOW)?.id).toBe('t1');
    // ukončený trénink už ne
    const ended = { ...league, playTimes: { training: { startedAt: NOW - 60_000, endedAt: NOW - 1000 } } };
    expect(activeFor([ended], 'a', NOW)).toBeNull();
  });
});

describe('simulace ligy: remíza čeká na penalty (30. 11. 2026)', () => {
  it('remíza bez vítěze penalt běží dál a „Tvůj trénink“ se ještě neukáže', async () => {
    const { leagueTeams, lineupKey } = await import('../domain/league');
    const { legIds } = await import('../domain/matchFormat');
    const { runningTraining, myFinishedToday } = await import('./active');
    const players = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    const { first, second } = leagueTeams(players);
    const conf = (l: object) => ({ ...l, confirmedAt: 1 });
    const t0 = t({
      date: '2026-11-02',
      attendees: players,
      plan: { simShort: 1 },
      league: { length: 'short', home: first, guest: second, homeCaptain: first[0], guestCaptain: second[0], at: 1 },
      lineups: {
        [lineupKey('1-2', 'guest')]: conf({ keys: second.slice(0, 4) }),
        [lineupKey('1-2', 'home')]: conf({ keys: first.slice(0, 4) }),
        [lineupKey('3-4', 'home')]: conf({ choice: 'singles', picks: { 3: [first[0]], 4: [first[1]] } }),
        [lineupKey('3-4', 'guest')]: conf({ picks: { 3: [second[0]], 4: [second[1]] } }),
      },
    });
    const s = buildSchedule(t0);
    const ms = s.matches.filter((m) => m.block === 'sim').sort((x, y) => x.round - y.round);
    const w = ['home', 'guest', 'home', 'guest'];
    const scores = Object.fromEntries(ms.flatMap((m, i) => legIds(m).slice(0, 2).map((id) => [id, w[i] === 'home' ? { ga: 6, gb: 2 } : { ga: 2, gb: 6 }])));
    const times = Object.fromEntries(queueOf(s).flatMap((e) => (e.kind === 'item' ? [[e.id, { startedAt: NOW - 50_000, endedAt: NOW - 40_000 }]] : [])));
    const tie = { ...t0, scores, playTimes: { training: { startedAt: NOW - 60_000 }, ...times } };
    expect(runningTraining([tie], NOW)?.id).toBe('t1');
    expect(activeFor([tie], 'a', NOW)?.training.id).toBe('t1');
    expect(myFinishedToday([tie], 'a', NOW)).toBeNull();
  });
});

describe('kapitán je na řadě se zápisem – tečka u Moje hry (30. 11. 2026)', () => {
  const players = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const conf = (l: object) => ({ ...l, confirmedAt: 1 });
  const league = async (over: Partial<Training> = {}) => {
    const { leagueTeams } = await import('../domain/league');
    const { first, second } = leagueTeams(players);
    return {
      first,
      second,
      t: t({
        attendees: players,
        plan: { simShort: 1 },
        league: { length: 'short', home: first, guest: second, homeCaptain: first[0], guestCaptain: second[0], at: 1 },
        playTimes: { training: { startedAt: NOW - 60_000 } },
        ...over,
      }),
    };
  };

  it('kapitán hostů na řadě se zápisem 1. fáze; kapitán domácích a ostatní ne', async () => {
    const { first, second, t: tr } = await league();
    expect(activeFor([tr], second[0], NOW)!.myWrite).toBe(true);
    expect(activeFor([tr], first[0], NOW)!.myWrite).toBe(false);
    expect(activeFor([tr], second[1], NOW)!.myWrite).toBe(false);
  });

  it('po potvrzení hostů je na řadě kapitán domácích; potvrzený zápis už tečku nedává', async () => {
    const { lineupKey } = await import('../domain/league');
    const { first, second, t: tr } = await league();
    const guests = { ...tr, lineups: { [lineupKey('1-2', 'guest')]: conf({ keys: second.slice(0, 4) }) } };
    expect(activeFor([guests], first[0], NOW)!.myWrite).toBe(true);
    expect(activeFor([guests], second[0], NOW)!.myWrite).toBe(false);
  });

  it('fáze s volbou: nejdřív volí domácí', async () => {
    const { lineupKey } = await import('../domain/league');
    const { first, second, t: tr } = await league();
    const p12 = { [lineupKey('1-2', 'guest')]: conf({ keys: second.slice(0, 4) }), [lineupKey('1-2', 'home')]: conf({ keys: first.slice(0, 4) }) };
    const choice = { ...tr, lineups: p12 };
    expect(activeFor([choice], first[0], NOW)!.myWrite).toBe(true);
    expect(activeFor([choice], second[0], NOW)!.myWrite).toBe(false);
  });

  it('admin, který hraje a není kapitán, píše za svou stranu → tečka; bez práva ne', async () => {
    const { second, t: tr } = await league();
    expect(activeFor([tr], second[1], NOW, { playerId: second[1], isAdmin: true })!.myWrite).toBe(true);
    expect(activeFor([tr], second[1], NOW, { playerId: second[1], isAdmin: false })!.myWrite).toBe(false);
  });

  it('remíza: kapitán má tečku, dokud nepotvrdí pořadí na penalty', async () => {
    const { lineupKey } = await import('../domain/league');
    const { legIds } = await import('../domain/matchFormat');
    const { first, second, t: t0 } = await league({
      lineups: {
        [lineupKey('1-2', 'guest')]: conf({ keys: ['b', 'c', 'f', 'g'] }),
        [lineupKey('1-2', 'home')]: conf({ keys: ['a', 'd', 'e', 'h'] }),
        [lineupKey('3-4', 'home')]: conf({ choice: 'singles', picks: { 3: ['a'], 4: ['d'] } }),
        [lineupKey('3-4', 'guest')]: conf({ picks: { 3: ['b'], 4: ['c'] } }),
      },
    });
    expect([first, second].map((x) => [...x].sort())).toEqual([['a', 'd', 'e', 'h'], ['b', 'c', 'f', 'g']]);
    const s = buildSchedule(t0);
    const ms = s.matches.filter((m) => m.block === 'sim').sort((x, y) => x.round - y.round);
    const w = ['home', 'guest', 'home', 'guest'];
    const scores = Object.fromEntries(ms.flatMap((m, i) => legIds(m).slice(0, 2).map((id) => [id, w[i] === 'home' ? { ga: 6, gb: 2 } : { ga: 2, gb: 6 }])));
    const times = Object.fromEntries(queueOf(s).flatMap((e) => (e.kind === 'item' ? [[e.id, { startedAt: NOW - 50_000, endedAt: NOW - 40_000 }]] : [])));
    const tie = { ...t0, scores, playTimes: { training: { startedAt: NOW - 60_000 }, ...times } };
    expect(activeFor([tie], first[0], NOW)!.myWrite).toBe(true);
    expect(activeFor([tie], second[0], NOW)!.myWrite).toBe(true);
    const homeDone = { ...tie, lineups: { ...tie.lineups, [lineupKey('pen', 'home')]: conf({ order: first.slice(0, 4) }) } };
    expect(activeFor([homeDone], first[0], NOW)!.myWrite).toBe(false);
    expect(activeFor([homeDone], second[0], NOW)!.myWrite).toBe(true);
  });
});
