import { act, renderHook, waitFor } from '@testing-library/react';
import { useAppState } from './useAppState';
import { memoryRepository } from '../storage/memoryRepository';
import { lineupKey } from '../domain/league';
import type { LeagueSetup, PenaltyShot, Training } from '../domain/types';

const t: Training = { id: 't1', date: '2026-11-30', startTime: '18:00', soloResults: {}, simSplit: 'order', simTeams: null, format: 'custom', durationMin: 120, plan: {}, lockedRounds: [], mode: 'team', tables: 2, attendees: [], scores: {} };
const setupA: LeagueSetup = { length: 'full', home: ['a', 'b'], guest: ['c', 'd'], homeCaptain: 'a', guestCaptain: 'c', at: 1 } as LeagueSetup;
const setupB: LeagueSetup = { ...setupA, home: ['c', 'd'], guest: ['a', 'b'], homeCaptain: 'c', guestCaptain: 'a' };
const shot: PenaltyShot = { id: 's1', leg: 1, seq: 1, shooter: 'a', keeper: 'c', goal: true, at: 5 };

async function boot(training: Training = t, opts: Parameters<typeof memoryRepository>[1] = {}) {
  const repo = memoryRepository({ players: [], trainings: [training] }, opts);
  const hook = renderHook(() => useAppState(repo, { loadWaitMs: 30 }));
  await waitFor(() => expect(hook.result.current.status).toBe('ready'));
  return { repo, ...hook };
}
const cur = (r: { current: ReturnType<typeof useAppState> }) => r.current.data.trainings[0];
const online = () => act(() => void window.dispatchEvent(new Event('online')));
const withPen = (): Training => ({
  ...t,
  league: { ...setupA, penaltyFirst: 'home' },
  lineups: { [lineupKey('pen', 'home')]: { order: ['a', 'b'], confirmedAt: 1 }, [lineupKey('pen', 'guest')]: { order: ['c', 'd'], confirmedAt: 1 } },
});

describe('useAppState – liga', () => {
  it('saveLineup se hned projeví a po odeslání zůstane; cizí ozvěna nepřepíše čekající zápis', async () => {
    const { repo, result } = await boot({ ...t, league: setupA }, { failSaves: 1 });
    act(() => result.current.saveLineup('t1', '1-2', 'home', { keys: ['a', 'b'] }, false));
    expect(cur(result).lineups?.[lineupKey('1-2', 'home')]).toEqual({ keys: ['a', 'b'] });
    await waitFor(() => expect(result.current.saveState).toBe('retrying'));
    act(() => repo.emit().lineup('t1', lineupKey('1-2', 'home'), { keys: ['x', 'y'] }));
    expect(cur(result).lineups?.[lineupKey('1-2', 'home')]).toEqual({ keys: ['a', 'b'] });
    online();
    await waitFor(() => expect(result.current.saveState).toBe('idle'));
    expect(repo.snapshot().trainings[0].lineups?.[lineupKey('1-2', 'home')]).toMatchObject({ keys: ['a', 'b'] });
    expect(cur(result).lineups?.[lineupKey('1-2', 'home')]).toMatchObject({ keys: ['a', 'b'] });
  });

  it('saveLineup s potvrzením zapíše confirmedAt', async () => {
    const { result } = await boot({ ...t, league: setupA });
    act(() => result.current.saveLineup('t1', '1-2', 'guest', { keys: ['c', 'd'] }, true));
    expect(cur(result).lineups?.[lineupKey('1-2', 'guest')]?.confirmedAt).toEqual(expect.any(Number));
  });

  it('bez spojení tapPenalty čeká ve frontě a po obnovení se odešle jednou', async () => {
    const { repo, result } = await boot(withPen(), { failSaves: 1 });
    act(() => result.current.tapPenalty('t1', shot));
    expect(cur(result).penaltyShots).toEqual([shot]);
    await waitFor(() => expect(result.current.saveState).toBe('retrying'));
    expect(repo.snapshot().trainings[0].penaltyShots).toBeUndefined();
    online();
    await waitFor(() => expect(result.current.saveState).toBe('idle'));
    expect(repo.snapshot().trainings[0].penaltyShots).toEqual([shot]);
    expect(cur(result).penaltyShots).toHaveLength(1);
  });

  it('tapPenalty a undoPenalty bez spojení: po obnovení server střelu nemá', async () => {
    const { repo, result } = await boot(withPen(), { failSaves: 1 });
    act(() => result.current.tapPenalty('t1', shot));
    act(() => result.current.undoPenalty('t1', 's1'));
    expect(cur(result).penaltyShots).toBeUndefined();
    await waitFor(() => expect(result.current.saveState).toBe('retrying'));
    online();
    await waitFor(() => expect(result.current.saveState).toBe('idle'));
    expect(repo.snapshot().trainings[0].penaltyShots).toBeUndefined();
    expect(cur(result).penaltyShots).toBeUndefined();
  });

  it('dva klienti losují naráz: oba skončí se stejným league.home', async () => {
    const repo = memoryRepository({ players: [], trainings: [t] });
    const mk = async () => {
      const h = renderHook(() => useAppState(repo, { loadWaitMs: 30 }));
      await waitFor(() => expect(h.result.current.status).toBe('ready'));
      return h.result;
    };
    const a = await mk();
    const b = await mk();
    act(() => {
      a.current.setupLeague('t1', setupA);
      b.current.setupLeague('t1', setupB);
    });
    await waitFor(() => {
      expect(a.current.saveState).toBe('idle');
      expect(b.current.saveState).toBe('idle');
      expect(cur(a).league?.home).toEqual(cur(b).league?.home);
    });
    expect(cur(a).league?.home).toEqual(repo.snapshot().trainings[0].league?.home);
  });

  it('setLeagueTeams a setPenaltyFirst', async () => {
    const { repo, result } = await boot({ ...t, league: setupA });
    act(() => result.current.setLeagueTeams('t1', setupB));
    expect(cur(result).league?.home).toEqual(['c', 'd']);
    act(() => result.current.setPenaltyFirst('t1', 'guest'));
    act(() => result.current.setPenaltyFirst('t1', 'home'));
    expect(cur(result).league?.penaltyFirst).toBe('guest');
    await waitFor(() => expect(result.current.saveState).toBe('idle'));
    expect(repo.snapshot().trainings[0].league?.penaltyFirst).toBe('guest');
  });

  it('endLeague: odehrané = fáze potvrzené oběma, uloží se jednou; úprava týmů ukončení nesmaže (8. 12. 2026)', async () => {
    const lineups = { [lineupKey('1-2', 'guest')]: { keys: ['c', 'd'], confirmedAt: 1 }, [lineupKey('1-2', 'home')]: { keys: ['a', 'b'], confirmedAt: 1 }, [lineupKey('3-4', 'guest')]: { picks: {}, confirmedAt: 1 } };
    const { repo, result } = await boot({ ...t, league: setupA, lineups });
    act(() => result.current.endLeague('t1'));
    expect(cur(result).league?.endedAfter).toBe(1);
    act(() => result.current.endLeague('t1'));
    await waitFor(() => expect(result.current.saveState).toBe('idle'));
    expect(repo.snapshot().trainings[0].league?.endedAfter).toBe(1);
    act(() => result.current.setLeagueTeams('t1', setupB));
    expect(cur(result).league?.endedAfter).toBe(1);
  });
});

describe('useAppState – 2ball +2 (30. 11. 2026)', () => {
  const two = { id: 'sim|5|1|a+bvc+d', block: 'sim' as const, round: 5, table: 1, kind: 'doubles' as const, sideA: ['a', 'b'], sideB: ['c', 'd'], discipline: 'twoBall' as const, bestOf: 3, legTo: 6 };
  it('+2 = dvě události a jeden zápis se dvěma ťuknutími; leg skončí 7 : 3', async () => {
    const { repo, result } = await boot({ ...t, scores: { [two.id]: { ga: 5, gb: 3 } } });
    const spy = vi.spyOn(repo, 'tapScore');
    act(() => result.current.bumpScoreTwo('t1', two, 'ga'));
    expect(cur(result).scores[two.id]).toEqual({ ga: 7, gb: 3 });
    expect(cur(result).events).toHaveLength(2);
    expect(cur(result).events!.every((e) => e.kind === 'goal' && e.side === 'A' && e.delta === 1)).toBe(true);
    await waitFor(() => expect(result.current.saveState).toBe('idle'));
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][2]).toHaveLength(2);
    expect(spy.mock.calls[0][2].every((x) => x.field === 'ga' && x.delta === 1 && x.max === 7)).toBe(true);
    expect(repo.snapshot().trainings[0].scores[two.id]).toEqual({ ga: 7, gb: 3 });
    // dohraný leg už +2 nedostane
    act(() => result.current.bumpScoreTwo('t1', two, 'gb'));
    expect(cur(result).scores[two.id]).toEqual({ ga: 7, gb: 3 });
  });
});

describe('useAppState – 2ball: +1 ze zpožděného telefonu nesníží 7 (30. 11. 2026)', () => {
  const two = { id: 'sim|5|1|a+bvc+d', block: 'sim' as const, round: 5, table: 1, kind: 'doubles' as const, sideA: ['a', 'b'], sideB: ['c', 'd'], discipline: 'twoBall' as const, bestOf: 3, legTo: 6 };
  it('druhý telefon dal +2 (7 : 3), tento ještě vidí 5 : 3 a ťukne +1 → v databázi zůstane 7', async () => {
    const { repo, result } = await boot({ ...t, scores: { [two.id]: { ga: 5, gb: 3 } } });
    await repo.tapScore('t1', two.id, [
      { id: 'jiny1', at: 1, field: 'ga', delta: 1, max: 7 },
      { id: 'jiny2', at: 2, field: 'ga', delta: 1, max: 7 },
    ]);
    const spy = vi.spyOn(repo, 'tapScore');
    act(() => result.current.bumpScore('t1', two, 'ga', 1));
    await waitFor(() => expect(result.current.saveState).toBe('idle'));
    expect(spy.mock.calls[0][2][0].max).toBe(7);
    expect(repo.snapshot().trainings[0].scores[two.id]).toEqual({ ga: 7, gb: 3 });
  });
});
