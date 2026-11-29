import { computeDelayLadder, delayStats, pauseId, pauseStates, queueOf, runQueue, shouldAutoStart, stalePlayTimes, TRAINING_ITEM, withPauseStarts, type QueueEntry } from './queue';
import { buildSchedule } from './schedule';
import type { PlayTimes, Training } from './types';
import { H } from '../test/fixtures';

const M = 60_000;
const T0 = 1_000_000 * M; // začátek tréninku
const at = (min: number) => T0 + min * M;
const item = (id: string, players: string[], table: number): QueueEntry => ({ kind: 'item', id, players, table, label: id, group: false });
const pause = (min: number): QueueEntry => ({ kind: 'pause', min, label: 'Pauza' });

describe('fronta utkání (aktivní utkání)', () => {
  it('trénink musí zahájit organizátor: do té doby nic není na řadě; plánované časy nehrají roli', () => {
    const q = [item('a', ['p1', 'p2'], 1), item('b', ['p3', 'p4'], 2)];
    let s = runQueue(q, {}, [1, 2], at(100));
    expect(s.get('a')).toMatchObject({ state: 'queued', activeAt: null, waitingFor: 'training' });
    s = runQueue(q, { [TRAINING_ITEM]: { startedAt: at(2) } }, [1, 2], at(3));
    expect(s.get('a')).toMatchObject({ state: 'ready', table: 1, activeAt: at(2) });
    expect(s.get('b')).toMatchObject({ state: 'ready', table: 2, activeAt: at(2) });
  });

  it('starší trénink bez zahájení: začal prvním zahájeným utkáním', () => {
    const q = [item('a', ['p1', 'p2'], 1), item('b', ['p3', 'p4'], 2)];
    const s = runQueue(q, { a: { startedAt: at(4) } }, [1, 2], at(6));
    expect(s.get('a')).toMatchObject({ state: 'playing', activeAt: at(4) });
    expect(s.get('b')).toMatchObject({ state: 'ready', activeAt: at(4) });
  });

  it('utkání čeká, dokud jeho hráč hraje; aktivní od konce předchozího', () => {
    const q = [item('a', ['p1', 'p2'], 1), item('b', ['p3', 'p4'], 2), item('c', ['p1', 'p3'], 1)];
    let s = runQueue(q, { a: { startedAt: at(1) } }, [1, 2], at(5));
    expect(s.get('a')!.state).toBe('playing');
    expect(s.get('c')).toMatchObject({ state: 'queued', activeAt: null, blockedBy: ['p1', 'p3'] });
    s = runQueue(q, { a: { startedAt: at(1), endedAt: at(9) }, b: { startedAt: at(2), endedAt: at(7) } }, [1, 2], at(10));
    expect(s.get('c')).toMatchObject({ state: 'ready', table: 1, activeAt: at(9) });
  });

  it('když je stůl z rozpisu obsazený a jiný volný, utkání dostane volný stůl', () => {
    const q = [item('a', ['p1', 'p2'], 1), item('b', ['p3', 'p4'], 2), item('c', ['p3', 'p4'], 1)];
    const s = runQueue(q, { a: { startedAt: at(0) }, b: { startedAt: at(0), endedAt: at(6) } }, [1, 2], at(8));
    expect(s.get('c')).toMatchObject({ state: 'ready', table: 2, activeAt: at(6) });
  });

  it('kdo má v pořadí dřívější neukončené utkání, nemůže hrát další', () => {
    const q = [item('a', ['p1', 'p2'], 1), item('b', ['p2', 'p3'], 2), item('c', ['p3', 'p4'], 2)];
    const s = runQueue(q, { [TRAINING_ITEM]: { startedAt: at(0) } }, [1, 2], at(1));
    expect(s.get('a')!.state).toBe('ready');
    expect(s.get('b')!.state).toBe('queued'); // p2 je ve vypsaném a
    expect(s.get('c')!.state).toBe('queued'); // p3 čeká na b
  });

  it('pauza začne sama, až skončí všechna utkání před ní (27. 11. 2026); po její délce se spustí další kolo', () => {
    const q = [item('a', ['p1', 'p2'], 1), item('b', ['p3', 'p4'], 2), pause(10), item('c', ['p1', 'p3'], 1)];
    const playing: PlayTimes = { [TRAINING_ITEM]: { startedAt: at(0) }, a: { startedAt: at(0), endedAt: at(8) }, b: { startedAt: at(0) } };
    let s = runQueue(q, playing, [1, 2], at(10));
    expect(s.get('c')).toMatchObject({ state: 'queued', activeAt: null, waitingFor: 'pause' });
    expect(pauseStates(q, playing, at(10))).toEqual([{ id: pauseId(0), min: 10, state: 'waiting' }]);

    const played: PlayTimes = { ...playing, b: { startedAt: at(0), endedAt: at(12) } };
    s = runQueue(q, played, [1, 2], at(15));
    expect(s.get('c')).toMatchObject({ state: 'queued', activeAt: at(22) });
    expect(pauseStates(q, played, at(15))).toEqual([{ id: pauseId(0), min: 10, state: 'running', endsAt: at(22) }]);
    expect(runQueue(q, played, [1, 2], at(23)).get('c')).toMatchObject({ state: 'ready', activeAt: at(22) });
    expect(pauseStates(q, played, at(23))[0].state).toBe('over');
  });

  it('pauza: ruční zahájení (starší tréninky) i Spustit další kolo hned mají přednost', () => {
    const q = [item('a', ['p1', 'p2'], 1), item('b', ['p3', 'p4'], 2), pause(10), item('c', ['p1', 'p3'], 1)];
    const played: PlayTimes = { [TRAINING_ITEM]: { startedAt: at(0) }, a: { startedAt: at(0), endedAt: at(8) }, b: { startedAt: at(0), endedAt: at(12) } };
    const paused = { ...played, [pauseId(0)]: { startedAt: at(13) } };
    expect(pauseStates(q, paused, at(15))).toEqual([{ id: pauseId(0), min: 10, state: 'running', endsAt: at(23) }]);
    expect(runQueue(q, paused, [1, 2], at(24)).get('c')).toMatchObject({ state: 'ready', activeAt: at(23) });
    const resumed = { ...played, [pauseId(0)]: { endedAt: at(16) } }; // Spustit další kolo hned
    expect(runQueue(q, resumed, [1, 2], at(17)).get('c')).toMatchObject({ state: 'ready', activeAt: at(16) });
    expect(pauseStates(q, resumed, at(17))[0].state).toBe('over');
    // Bez konce utkání před pauzou ji jde zahájit ručně (pojistka organizátora).
    const early = { [TRAINING_ITEM]: { startedAt: at(0) }, a: { startedAt: at(0) }, [pauseId(0)]: { startedAt: at(5) } };
    expect(pauseStates(q, early, at(6))[0]).toMatchObject({ state: 'running', endsAt: at(15) });
  });

  it('dvě pauzy: druhá počítá jen utkání mezi nimi; pauza hned po pauze navazuje na její konec', () => {
    const q = [item('a', ['p1', 'p2'], 1), pause(10), item('b', ['p1', 'p2'], 1), pause(5), pause(5), item('c', ['p1', 'p2'], 1)];
    const t: PlayTimes = { [TRAINING_ITEM]: { startedAt: at(0) }, a: { startedAt: at(0), endedAt: at(6) }, b: { startedAt: at(16), endedAt: at(30) } };
    expect(pauseStates(q, t, at(31)).map((p) => [p.state, p.endsAt])).toEqual([['over', undefined], ['running', at(35)], ['waiting', undefined]]);
    expect(pauseStates(q, t, at(36)).map((p) => [p.state, p.endsAt])).toEqual([['over', undefined], ['over', undefined], ['running', at(40)]]);
    expect(runQueue(q, t, [1], at(41)).get('c')).toMatchObject({ state: 'ready', activeAt: at(40) });
  });

  it('withPauseStarts: pauza, která začala sama, se počítá jako zahájená (pevná v rozpisu)', () => {
    const q = [item('a', ['p1', 'p2'], 1), pause(10), item('b', ['p1', 'p2'], 1), pause(5), item('c', ['p1', 'p2'], 1)];
    const t: PlayTimes = { [TRAINING_ITEM]: { startedAt: at(0) }, a: { startedAt: at(0), endedAt: at(6) } };
    expect(withPauseStarts(q, t, at(7))).toEqual({ ...t, [pauseId(0)]: { startedAt: at(6) } });
    expect(withPauseStarts(q, t, at(5))).toEqual(t); // ještě nezačala
    const manual = { ...t, [pauseId(0)]: { endedAt: at(7) } };
    expect(withPauseStarts(q, manual, at(8))).toEqual(manual); // zapsaná pauza zůstává, jak je
  });

  it('zahájené dřív, než by bylo aktivní: čekání 0', () => {
    const q = [item('a', ['p1', 'p2'], 1), item('c', ['p1', 'p3'], 1)];
    const s = runQueue(q, { c: { startedAt: at(3) } }, [1], at(5));
    expect(s.get('c')).toMatchObject({ state: 'playing', activeAt: at(3) });
  });

  it('fronta z rozpisu: zápasy i cvičení (skupina = utkání), pauzy; bez závěrečného zápisu', () => {
    const t: Training = {
      id: 't', date: '2026-11-02', startTime: '18:00', mode: 'team', tables: 4, attendees: H(8), scores: {}, soloResults: {},
      simSplit: 'order', simTeams: null, format: 'custom', durationMin: 60, plan: { warmupPasses: 1, normal: 2 }, lockedRounds: [],
      breaks: [{ after: 1, min: 10 }],
    };
    const q = queueOf(buildSchedule(t));
    expect(q.map((e) => e.kind)).toEqual(['item', 'item', 'item', 'item', 'pause', 'item', 'item', 'item', 'item']);
    const first = q[0] as Extract<QueueEntry, { kind: 'item' }>;
    expect(first.group).toBe(true);
    expect(first.id).toMatch(/^drill\|Kolo 1\|1\|/);
    expect(q.filter((e) => e.kind === 'item' && !e.group).every((e) => e.kind === 'item' && e.id.startsWith('league|'))).toBe(true);
    expect((q[4] as Extract<QueueEntry, { kind: 'pause' }>).min).toBe(10);
  });
});

describe('Zdržovači', () => {
  const q = [item('a', ['p1', 'p2'], 1), item('b', ['p3', 'p4'], 2), item('c', ['p1', 'p3'], 1)];
  const times: PlayTimes = {
    a: { startedAt: at(2), endedAt: at(10) }, // čekání 2, hra 8
    b: { startedAt: at(0), endedAt: at(6) }, // čekání 0, hra 6
    c: { startedAt: at(14), endedAt: at(20) }, // aktivní v 10 → čekání 4, hra 6
  };

  it('v tréninku: čekání a hra na hráče, řazeno podle průměrného čekání', () => {
    const rows = delayStats(q, runQueue(q, times, [1, 2], at(30)));
    expect(rows.map((r) => r.playerId)).toEqual(['p1', 'p2', 'p3', 'p4']);
    expect(rows[0]).toMatchObject({ items: 2, waitSum: 6 * M, waitAvg: 3 * M, playAvg: 7 * M });
    expect(rows.find((r) => r.playerId === 'p4')).toMatchObject({ items: 1, waitSum: 0 });
  });

  it('v žebříčku: období a Průměr / Celkem', () => {
    const tr = (id: string, date: string) => ({ id, date }) as Training;
    const ctx = () => ({ queue: q, states: runQueue(q, times, [1, 2], at(30)) });
    const two = [tr('x', '2026-10-01'), tr('y', '2026-10-30')];
    const all = computeDelayLadder(two, { kind: 'all' }, 'avg', '2026-10-31', ctx);
    expect(all[0]).toMatchObject({ playerId: 'p1', trainings: 2, items: 4, waitAvg: 3 * M });
    const form = computeDelayLadder(two, { kind: 'form' }, 'total', '2026-10-31', ctx);
    expect(form[0]).toMatchObject({ playerId: 'p1', trainings: 1, waitSum: 6 * M });
  });
});

describe('ukončený trénink (3. 11. 2026)', () => {
  it('konec tréninku = všechna utkání odehraná a pauzy skončily, i bez časů jednotlivých utkání (Zdržovači je nepočítají)', () => {
    const q = [item('a', ['p1', 'p2'], 1), pause(10), item('b', ['p1', 'p2'], 1)];
    const times: PlayTimes = { [TRAINING_ITEM]: { startedAt: at(0), endedAt: at(180) } };
    const s = runQueue(q, times, [1], at(300));
    expect([...s.values()].map((x) => x.state)).toEqual(['done', 'done']);
    expect(s.get('a')!.startedAt).toBeUndefined();
    expect(pauseStates(q, times, at(300)).map((p) => p.state)).toEqual(['over']);
    expect(delayStats(q, s)).toEqual([]);
  });
});

describe('přegenerování běžícího tréninku (10. 11. 2026)', () => {
  const custom = (n: number): Training => ({
    id: 't', date: '2026-11-10', startTime: '18:00', mode: 'team', tables: 1, attendees: H(n), scores: {}, soloResults: {},
    simSplit: 'order', simTeams: null, format: 'custom', durationMin: 120, plan: { normal: 3 }, lockedRounds: [], breaks: [],
  });
  it('časy utkání, která v novém rozpisu nejsou, jsou navíc; zahájení tréninku a platná utkání zůstanou', () => {
    const before = custom(4);
    const q = queueOf(buildSchedule(before)).flatMap((e) => (e.kind === 'item' ? [e.id] : []));
    const times: PlayTimes = { [TRAINING_ITEM]: { startedAt: 1 }, [q[0]]: { startedAt: 2, endedAt: 3 }, [pauseId(0)]: { startedAt: 4 } };
    expect(stalePlayTimes(times, buildSchedule(before))).toEqual([pauseId(0)]); // v rozpisu bez pauz pauza není
    const after = { ...before, attendees: H(5) };
    expect(stalePlayTimes(times, buildSchedule(after)).sort()).toEqual([q[0], pauseId(0)].sort());
    expect(stalePlayTimes(times, null).sort()).toEqual([q[0], pauseId(0)].sort());
    expect(stalePlayTimes(undefined, null)).toEqual([]);
  });
});

describe('shouldAutoStart – zahájení prvním ťuknutím (20. 11. 2026)', () => {
  it('jen nezahájené a neukončené utkání', () => {
    expect(shouldAutoStart(undefined)).toBe(true);
    expect(shouldAutoStart({ ready: { A: 5 } })).toBe(true); // jedna strana připravená, druhá ne – ťuká se → hraje se
    expect(shouldAutoStart({ startedAt: 1 })).toBe(false);
    expect(shouldAutoStart({ endedAt: 2 })).toBe(false);
  });
});

describe('brány fází simulace ligy', () => {
  const gate = (phaseId: string, open: boolean): QueueEntry => ({ kind: 'gate', phaseId, open });
  const start: PlayTimes = { [TRAINING_ITEM]: { startedAt: at(0) } };

  it('potvrzená fáze 1-2 hraje, nepotvrzená 3-4 a vše za ní čeká na zápis (lineup)', () => {
    const q = [gate('1-2', true), item('a', ['p1', 'p2'], 1), item('b', ['p3', 'p4'], 2), gate('3-4', false), item('c', ['p1', 'p3'], 1), item('d', ['p2', 'p4'], 2)];
    const s = runQueue(q, start, [1, 2], at(1));
    expect(s.get('a')!.state).toBe('ready');
    expect(s.get('b')!.state).toBe('ready');
    expect(s.get('c')).toMatchObject({ state: 'queued', activeAt: null, waitingFor: 'lineup' });
    expect(s.get('d')).toMatchObject({ state: 'queued', activeAt: null, waitingFor: 'lineup' });
  });

  it('obě fáze potvrzené: další fáze čeká na konec celé předchozí, pak je ready', () => {
    const q = [gate('1-2', true), item('a', ['p1', 'p2'], 1), item('b', ['p3', 'p4'], 2), gate('3-4', true), item('c', ['p5', 'p6'], 1)];
    let s = runQueue(q, { ...start, a: { startedAt: at(0), endedAt: at(8) }, b: { startedAt: at(0) } }, [1, 2], at(9));
    expect(s.get('c')).toMatchObject({ state: 'queued', activeAt: null });
    expect(s.get('c')!.waitingFor).toBeUndefined();
    s = runQueue(q, { ...start, a: { startedAt: at(0), endedAt: at(8) }, b: { startedAt: at(0), endedAt: at(11) } }, [1, 2], at(12));
    expect(s.get('c')).toMatchObject({ state: 'ready', activeAt: at(11) });
  });

  it('brány neovlivní pauzy', () => {
    const q = [gate('1-2', true), item('a', ['p1', 'p2'], 1), pause(10), gate('3-4', true), item('c', ['p3', 'p4'], 1)];
    const times: PlayTimes = { ...start, a: { startedAt: at(0), endedAt: at(8) } };
    expect(runQueue(q, times, [1, 2], at(10)).get('c')).toMatchObject({ state: 'queued', activeAt: at(18) });
    expect(pauseStates(q, times, at(10))).toEqual([{ id: pauseId(0), min: 10, state: 'running', endsAt: at(18) }]);
    expect(runQueue(q, times, [1, 2], at(19)).get('c')).toMatchObject({ state: 'ready', activeAt: at(18) });
  });
});
