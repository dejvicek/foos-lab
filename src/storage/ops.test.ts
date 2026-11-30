import { configOf, mergeHead, opKey, pendingKey, runOp, type Op } from './ops';
import { memoryRepository } from './memoryRepository';
import type { Training } from '../domain/types';

const goal = (id: string, matchId = 'm1', trainingId = 't1'): Op => ({ kind: 'tapScore', trainingId, matchId, taps: [{ id, at: 1, field: 'ga', delta: 1, max: 6 }] });
const hit = (id: string, playerId = 'p1', key = 'chain@1'): Op => ({ kind: 'tapDrill', trainingId: 't1', playerId, key, max: 20, taps: [{ id, at: 1, itemId: 'drill|x', ok: true, delta: 1, dValue: 1, dAttempts: 1 }] });
const ids = (op: Op) => (op.kind === 'tapScore' || op.kind === 'tapDrill' ? op.taps.map((t) => t.id) : []);

describe('mergeHead – ťuknutí čekající ve frontě odejdou jedním zápisem', () => {
  it('spojí ťuknutí do téhož zápasu, která jdou hned po sobě', () => {
    const { op, count } = mergeHead([goal('a'), goal('b'), goal('c'), goal('d', 'm2'), goal('e')]);
    expect(count).toBe(3);
    expect(ids(op)).toEqual(['a', 'b', 'c']);
  });

  it('nepřeskakuje jiný zápis – pořadí fronty se zachová', () => {
    const start: Op = { kind: 'startItem', trainingId: 't1', itemId: 'm1', at: 5 };
    expect(mergeHead([goal('a'), start, goal('b')]).count).toBe(1);
    expect(mergeHead([goal('a'), goal('b', 'm1', 't2')]).count).toBe(1);
  });

  it('spojí pokusy téhož hráče v témže cvičení', () => {
    const { op, count } = mergeHead([hit('a'), hit('b'), hit('c', 'p2'), hit('d')]);
    expect(count).toBe(2);
    expect(ids(op)).toEqual(['a', 'b']);
    expect(mergeHead([hit('a'), hit('b', 'p1', 'chain@2')]).count).toBe(1);
  });

  it('ostatní zápisy jdou po jednom', () => {
    const save: Op = { kind: 'savePlayer', player: { id: 'a', name: 'A', archived: false, order: 0 } };
    expect(mergeHead([save, save])).toEqual({ op: save, count: 1 });
  });

  it('vstupní zápisy nemění', () => {
    const a = goal('a');
    mergeHead([a, goal('b')]);
    expect(ids(a)).toEqual(['a']);
  });
});

describe('ťuknutí se zahájením (20. 11. 2026)', () => {
  it('spojená ťuknutí si nechají nejdřívější zahájení', () => {
    const a: Op = { kind: 'tapScore', trainingId: 't1', matchId: 'm1', taps: [{ id: 'a', at: 5, field: 'ga', delta: 1, max: 6 }], start: { itemId: 'm1', at: 5 } };
    const merged = mergeHead([a, goal('b')]);
    expect(merged.count).toBe(2);
    expect(merged.op).toMatchObject({ start: { itemId: 'm1', at: 5 } });
    expect(mergeHead([goal('c'), goal('d')]).op).not.toHaveProperty('start');
  });

  it('runOp: po přičtení zahájí zápas časem ťuknutí; už zahájený si začátek nechá', async () => {
    const t = { id: 't1', date: '2026-11-20', startTime: '18:00', soloResults: {}, simSplit: 'order', simTeams: null, format: 'custom', durationMin: 120, plan: {}, lockedRounds: [], mode: 'team', tables: 2, attendees: [], scores: {} } as unknown as Training;
    const repo = memoryRepository({ players: [], trainings: [t] });
    await runOp(repo, { kind: 'tapScore', trainingId: 't1', matchId: 'm1#2', taps: [{ id: 'x', at: 1000, field: 'ga', delta: 1, max: 6 }], start: { itemId: 'm1', at: 1000 } });
    expect(repo.snapshot().trainings[0].playTimes).toEqual({ m1: { startedAt: 1000 } });
    await runOp(repo, { kind: 'tapScore', trainingId: 't1', matchId: 'm1', taps: [{ id: 'y', at: 2000, field: 'ga', delta: 1, max: 6 }], start: { itemId: 'm1', at: 2000 } });
    expect(repo.snapshot().trainings[0].playTimes).toEqual({ m1: { startedAt: 1000 } });
  });
});

describe('setAvatar – fotka hráče', () => {
  const honza = { id: 'p1', name: 'Honza', archived: false, order: 0 };

  it('nastaví a smaže fotku; úprava hráče ji nepřepíše', async () => {
    const repo = memoryRepository({ players: [honza], trainings: [] });
    await runOp(repo, { kind: 'setAvatar', playerId: 'p1', image: 'data:image/webp;base64,AA==' });
    await runOp(repo, { kind: 'savePlayer', player: { ...honza, name: 'Honzík' } });
    expect((await repo.loadAll()).players[0]).toEqual({ ...honza, name: 'Honzík', avatar: 'data:image/webp;base64,AA==' });
    await runOp(repo, { kind: 'setAvatar', playerId: 'p1', image: null });
    expect((await repo.loadAll()).players[0]).toEqual({ ...honza, name: 'Honzík' });
  });

  it('jde opakovat se stejným výsledkem', async () => {
    const repo = memoryRepository({ players: [honza], trainings: [] });
    const op: Op = { kind: 'setAvatar', playerId: 'p1', image: 'data:image/webp;base64,AA==' };
    await runOp(repo, op);
    await runOp(repo, op);
    expect((await repo.loadAll()).players[0].avatar).toBe('data:image/webp;base64,AA==');
  });

  it('patří k hráčům (ozvěna soupisky nepřepíše čekající fotku)', () => {
    expect(opKey({ kind: 'setAvatar', playerId: 'p1', image: null })).toBe('players');
  });
});

describe('simulace ligy (migrace 34)', () => {
  const setup = { length: 'short' as const, home: ['a', 'b'], guest: ['d'], homeCaptain: 'a', guestCaptain: 'd', at: 1 };
  const t = { id: 't1', date: '2026-11-30', startTime: '18:00', soloResults: {}, simSplit: 'order', simTeams: null, format: 'custom', durationMin: 120, plan: {}, lockedRounds: [], mode: 'team', tables: 2, attendees: ['a', 'b', 'd'], scores: {} } as unknown as Training;
  const shot = { id: 's1', leg: 1, seq: 1, shooter: 'a', keeper: 'd', goal: true, at: 5 };

  it('opKey: liga, sestava a střely mají každá svůj klíč; střely se nespojují', () => {
    expect(opKey({ kind: 'setupLeague', trainingId: 't1', setup })).toBe(pendingKey.league('t1'));
    expect(opKey({ kind: 'setPenaltyFirst', trainingId: 't1', side: 'home' })).toBe(pendingKey.league('t1'));
    expect(opKey({ kind: 'saveLineup', trainingId: 't1', phaseId: '1-2', side: 'home', lineup: {}, confirm: false })).toBe(pendingKey.lineup('t1', '1-2|home'));
    const tap: Op = { kind: 'tapPenalty', trainingId: 't1', shot };
    expect(opKey(tap)).toBe(pendingKey.shots('t1'));
    expect(opKey({ kind: 'undoPenalty', trainingId: 't1', shotId: 's1' })).toBe(pendingKey.shots('t1'));
    expect(mergeHead([tap, { ...tap, shot: { ...shot, id: 's2', seq: 2 } }]).count).toBe(1);
  });

  it('configOf liga, sestavy a střely do saveTraining nepošle', () => {
    const c = configOf({ ...t, league: setup, lineups: { 'pen|home': {} }, penaltyShots: [shot] });
    expect(c).not.toHaveProperty('league');
    expect(c).not.toHaveProperty('lineups');
    expect(c).not.toHaveProperty('penaltyShots');
  });

  it('runOp: výsledky druhů zápisu; tapPenalty zopakovaný se stejným id nic nezdvojí', async () => {
    const repo = memoryRepository({ players: [], trainings: [t] });
    expect(await runOp(repo, { kind: 'setupLeague', trainingId: 't1', setup })).toMatchObject({ kind: 'league', setup: { homeCaptain: 'a' } });
    expect(await runOp(repo, { kind: 'setLeagueTeams', trainingId: 't1', setup: { ...setup, homeCaptain: 'b' } })).toMatchObject({ kind: 'league', setup: { homeCaptain: 'b' } });
    expect(await runOp(repo, { kind: 'setPenaltyFirst', trainingId: 't1', side: 'home' })).toMatchObject({ kind: 'league', setup: { penaltyFirst: 'home' } });
    expect(await runOp(repo, { kind: 'saveLineup', trainingId: 't1', phaseId: 'pen', side: 'home', lineup: { order: ['a'] }, confirm: true })).toMatchObject({ kind: 'lineup', key: 'pen|home' });
    await runOp(repo, { kind: 'saveLineup', trainingId: 't1', phaseId: 'pen', side: 'guest', lineup: { order: ['d'] }, confirm: true });
    const tap: Op = { kind: 'tapPenalty', trainingId: 't1', shot };
    expect(await runOp(repo, tap)).toMatchObject({ kind: 'shot', shot: { id: 's1' } });
    await runOp(repo, tap);
    expect(repo.snapshot().trainings[0].penaltyShots).toHaveLength(1);
    await runOp(repo, { kind: 'undoPenalty', trainingId: 't1', shotId: 's1' });
    expect(repo.snapshot().trainings[0].penaltyShots).toBeUndefined();
  });
});
