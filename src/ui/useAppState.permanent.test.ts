import type { Training } from '../domain/types';
import { memoryOutbox } from '../storage/outbox';
import { renderHook, waitFor, act } from '@testing-library/react';
import { useAppState } from './useAppState';
import { memoryRepository } from '../storage/memoryRepository';

describe('useAppState – trvalá chyba zápisu', () => {
  it('neblokuje frontu: zápis se zahodí, další projdou, data se znovu načtou a ukáže se chyba', async () => {
    const repo = memoryRepository({ players: [], trainings: [] }, { failPermanent: 1 });
    const { result } = renderHook(() => useAppState(repo));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    act(() => result.current.savePlayer({ id: 'a', name: 'Honza', archived: false, order: 0 }));
    act(() => result.current.savePlayer({ id: 'b', name: 'Petr', archived: false, order: 1 }));
    await waitFor(() => expect(result.current.saveState).toBe('idle'));
    expect(repo.snapshot().players.map((p) => p.name)).toEqual(['Petr']);
    await waitFor(() => expect(result.current.data.players.map((p) => p.name)).toEqual(['Petr']));
    expect(result.current.saveError).toMatch(/nepodařilo uložit/);
    act(() => result.current.dismissSaveError());
    expect(result.current.saveError).toBeNull();
  });
});

describe('useAppState – střela rozstřelu přepsaná z jiného zařízení', () => {
  it('místo obsazené cizí střelou: ťuknutí se neztratí potichu, ukáže se chyba a data se dorovnají', async () => {
    const t = { id: 't1', date: '2026-11-30', startTime: '18:00', soloResults: {}, simSplit: 'order', simTeams: null, format: 'custom', durationMin: 120, plan: {}, lockedRounds: [], mode: 'team', tables: 2, attendees: ['a', 'd'], scores: {} } as unknown as Training;
    const repo = memoryRepository({ players: [], trainings: [t] });
    const setup = { length: 'short' as const, home: ['a'], guest: ['d'], homeCaptain: 'a', guestCaptain: 'd', at: 1 };
    await repo.setupLeague('t1', setup);
    await repo.setPenaltyFirst('t1', 'home');
    await repo.saveLineup('t1', 'pen', 'home', { order: ['a'] }, true);
    await repo.saveLineup('t1', 'pen', 'guest', { order: ['d'] }, true);
    await repo.tapPenalty('t1', { id: 'cizi', leg: 1, seq: 1, shooter: 'a', keeper: 'd', goal: true, at: 1 });
    const outbox = memoryOutbox([{ at: Date.now(), op: { kind: 'tapPenalty', trainingId: 't1', shot: { id: 'moje', leg: 1, seq: 1, shooter: 'a', keeper: 'd', goal: false, at: 2 } } }]);
    const { result } = renderHook(() => useAppState(repo, { outbox }));
    await waitFor(() => expect(result.current.saveError).toMatch(/nepodařilo uložit/));
    await waitFor(() => expect(result.current.saveState).toBe('idle'));
    expect(result.current.data.trainings[0].penaltyShots!.map((s) => s.id)).toEqual(['cizi']);
  });
});
