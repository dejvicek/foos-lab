import { memoryRepository } from './memoryRepository';
import { StorageError } from './errors';
import type { Training } from '../domain/types';

const t: Training = { id: 't1', date: '2026-10-31', startTime: '18:00', soloResults: {}, simSplit: 'order', simTeams: null, format: 'classic', durationMin: 180, plan: {}, lockedRounds: [], mode: 'team', tables: 4, attendees: [], scores: {} };

describe('memoryRepository', () => {
  it('uloží a načte hráče', async () => {
    const repo = memoryRepository();
    await repo.savePlayer({ id: 'a', name: 'A', archived: false, order: 0 });
    expect((await repo.loadAll()).players).toEqual([{ id: 'a', name: 'A', archived: false, order: 0 }]);
  });

  it('saveTraining nemění skóre; saveScore s prázdným skóre řádek smaže', async () => {
    const repo = memoryRepository();
    await repo.saveTraining(t);
    await repo.saveScore('t1', 'm1', { ga: 6, gb: 1 });
    await repo.saveTraining({ ...t, scores: {} });
    expect((await repo.loadAll()).trainings[0].scores).toEqual({ m1: { ga: 6, gb: 1 } });
    await repo.saveScore('t1', 'm1', { ga: null, gb: null });
    expect((await repo.loadAll()).trainings[0].scores).toEqual({});
  });

  it('replaceScores nechá jen vyjmenované zápasy', async () => {
    const repo = memoryRepository();
    await repo.saveTraining(t);
    await repo.saveScore('t1', 'a', { ga: 1 });
    await repo.saveScore('t1', 'b', { ga: 2 });
    await repo.replaceScores('t1', ['a']);
    expect(repo.snapshot().trainings[0].scores).toEqual({ a: { ga: 1 } });
  });

  it('saveSolo uloží a null smaže; replaceSolo nechá jen vyjmenované', async () => {
    const repo = memoryRepository();
    await repo.saveTraining(t);
    await repo.saveSolo('t1', 'a', 'fiveBarControl', 2);
    await repo.saveSolo('t1', 'a', 'setShooting', 11);
    await repo.saveSolo('t1', 'b', 'chain', 4);
    await repo.saveSolo('t1', 'a', 'setShooting', null);
    expect(repo.snapshot().trainings[0].soloResults).toEqual({ a: { fiveBarControl: 2 }, b: { chain: 4 } });
    await repo.replaceSolo('t1', [{ playerId: 'a', metric: 'fiveBarControl', key: 'fiveBarControl' }]);
    expect(repo.snapshot().trainings[0].soloResults).toEqual({ a: { fiveBarControl: 2 } });
  });

  it('saveTraining nemění výsledky sólové části', async () => {
    const repo = memoryRepository();
    await repo.saveTraining(t);
    await repo.saveSolo('t1', 'a', 'chain', 4);
    await repo.saveTraining({ ...t, startTime: '17:00' });
    expect(repo.snapshot().trainings[0]).toMatchObject({ startTime: '17:00', soloResults: { a: { chain: 4 } } });
  });

  it('deleteTraining smaže i skóre', async () => {
    const repo = memoryRepository();
    await repo.saveTraining(t);
    await repo.saveScore('t1', 'a', { ga: 1 });
    await repo.deleteTraining('t1');
    expect(repo.snapshot().trainings).toEqual([]);
  });

  it('vrací kopie, ne sdílené objekty', async () => {
    const repo = memoryRepository({ players: [{ id: 'a', name: 'A', archived: false, order: 0 }], trainings: [] });
    const data = await repo.loadAll();
    data.players[0].name = 'změna';
    expect(repo.snapshot().players[0].name).toBe('A');
  });

  it('failLoad a failSaves simulují výpadek', async () => {
    await expect(memoryRepository(undefined, { failLoad: true }).loadAll()).rejects.toThrow();
    const repo = memoryRepository(undefined, { failSaves: 1 });
    await expect(repo.savePlayer({ id: 'a', name: 'A', archived: false, order: 0 })).rejects.toThrow();
    await expect(repo.savePlayer({ id: 'a', name: 'A', archived: false, order: 0 })).resolves.toBeUndefined();
    expect(repo.snapshot().players).toHaveLength(1);
  });
});

describe('memoryRepository – zápisy, které jde opakovat', () => {
  const goal = (id: string, field: 'ga' | 'gb' | 'la' | 'lb' = 'ga', delta = 1, max = 6) => ({ id, at: 1000, field, delta, max });

  it('tapScore přičte, soupeři doplní 0, zapíše událost a vrátí výsledný stav', async () => {
    const repo = memoryRepository({ players: [], trainings: [t] });
    expect(await repo.tapScore('t1', 'm1', [goal('e1')])).toEqual({ ga: 1, gb: 0 });
    expect(repo.snapshot().trainings[0].events).toEqual([{ id: 'e1', itemId: 'm1', at: 1000, kind: 'goal', side: 'A', delta: 1 }]);
  });

  it('tapScore se stejným ID se podruhé nezapočítá (opakovaný zápis po chybě sítě)', async () => {
    const repo = memoryRepository({ players: [], trainings: [t] });
    await repo.tapScore('t1', 'm1', [goal('e1')]);
    expect(await repo.tapScore('t1', 'm1', [goal('e1')])).toEqual({ ga: 1, gb: 0 });
    expect(repo.snapshot().trainings[0].events).toHaveLength(1);
  });

  it('tapScore: víc ťuknutí najednou (ztráta + gól soupeře), strop a nula', async () => {
    const repo = memoryRepository({ players: [], trainings: [t] });
    expect(await repo.tapScore('t1', 'm1', [goal('e1', 'lb', 1, 30), goal('e2', 'ga')])).toEqual({ ga: 1, gb: 0, la: 0, lb: 1 });
    expect(await repo.tapScore('t1', 'm1', [goal('e3', 'gb', 1, 1), goal('e4', 'gb', 1, 1), goal('e5', 'la', -1, 30)])).toEqual({ ga: 1, gb: 1, la: 0, lb: 1 });
    expect(repo.snapshot().trainings[0].events?.find((e) => e.id === 'e1')).toMatchObject({ kind: 'loss', side: 'B' });
  });

  it('tapDrill přičte pokus i výsledek, opakování se nezapočítá, přes plný počet nepustí', async () => {
    const repo = memoryRepository({ players: [], trainings: [t] });
    const hit = (id: string, delta: 1 | -1 = 1) => ({ id, at: 1000, itemId: 'drill|x', ok: true, delta, dValue: delta, dAttempts: delta });
    const miss = (id: string) => ({ id, at: 1000, itemId: 'drill|x', ok: false, delta: 1 as const, dValue: 0, dAttempts: 1 });
    expect(await repo.tapDrill('t1', 'p1', 'penaltySolo@1', 3, [hit('d1')])).toEqual({ value: 1, attempts: 1 });
    expect(await repo.tapDrill('t1', 'p1', 'penaltySolo@1', 3, [hit('d1')])).toEqual({ value: 1, attempts: 1 });
    expect(await repo.tapDrill('t1', 'p1', 'penaltySolo@1', 3, [miss('d2'), hit('d3'), hit('d4')])).toEqual({ value: 2, attempts: 3 });
    expect(repo.snapshot().trainings[0].events?.map((e) => e.id)).toEqual(['d1', 'd2', 'd3']);
    expect(repo.snapshot().trainings[0].events?.[1]).toEqual({ id: 'd2', itemId: 'drill|x', at: 1000, kind: 'miss', playerId: 'p1', delta: 1 });
    expect(await repo.tapDrill('t1', 'p1', 'penaltySolo@1', 3, [hit('d5', -1)])).toEqual({ value: 1, attempts: 2 });
  });

  it('startItem / endItem zapíšou čas, jen když ještě není', async () => {
    const repo = memoryRepository({ players: [], trainings: [t] });
    expect(await repo.startItem('t1', 'm1', 1000)).toEqual({ startedAt: 1000 });
    expect(await repo.startItem('t1', 'm1', 1500)).toEqual({ startedAt: 1000 });
    expect(await repo.endItem('t1', 'm1', undefined, 2000)).toEqual({ startedAt: 1000, endedAt: 2000 });
    // Opožděné zahájení dohrané utkání znovu neotevře; druhý konec čas nezmění.
    expect(await repo.startItem('t1', 'm1', 2500)).toEqual({ startedAt: 1000, endedAt: 2000 });
    expect(await repo.endItem('t1', 'm1', undefined, 3000)).toEqual({ startedAt: 1000, endedAt: 2000 });
    // Konec nezahájeného utkání doplní zahájení; pauza spuštěná bez zahájení ho nemá.
    expect(await repo.endItem('t1', 'm2', 4000, 5000)).toEqual({ startedAt: 4000, endedAt: 5000 });
    expect(await repo.endItem('t1', 'pause|0', undefined, 6000)).toEqual({ endedAt: 6000 });
  });

  it('loseResponses: zápis proběhne, ale skončí chybou sítě', async () => {
    const repo = memoryRepository({ players: [], trainings: [t] }, { loseResponses: 1 });
    await expect(repo.tapScore('t1', 'm1', [goal('e1')])).rejects.toThrow();
    expect(repo.snapshot().trainings[0].scores).toEqual({ m1: { ga: 1, gb: 0 } });
  });
});

describe('memoryRepository – načítání po částech', () => {
  const goal = { id: 'e1', at: 1000, field: 'ga' as const, delta: 1, max: 6 };

  it('loadAll průběh her nenačítá; loadEvents ho vrátí pro jeden trénink; loadBackup vrací všechno', async () => {
    const repo = memoryRepository({ players: [], trainings: [t, { ...t, id: 't2', scores: {} }] });
    await repo.tapScore('t1', 'm1', [goal]);
    await repo.tapScore('t2', 'm1', [{ ...goal, id: 'e2' }]);
    const all = await repo.loadAll();
    expect(all.trainings.map((x) => x.events)).toEqual([undefined, undefined]);
    expect(all.trainings[0].scores).toEqual({ m1: { ga: 1, gb: 0 } });
    expect((await repo.loadEvents('t1')).map((e) => e.id)).toEqual(['e1']);
    expect(await repo.loadEvents('neexistuje')).toEqual([]);
    expect((await repo.loadBackup()).trainings.map((x) => x.events?.map((e) => e.id))).toEqual([['e1'], ['e2']]);
  });

  it('po přihlášení k odběru ohlásí připojení (jako Realtime) a počítá načtení', async () => {
    const repo = memoryRepository({ players: [], trainings: [t] });
    let joined = 0;
    const off = repo.subscribe({ score() {}, solo() {}, training() {}, playTime() {}, event() {}, league() {}, lineup() {}, shot() {}, resync: () => joined++ });
    await Promise.resolve();
    expect(joined).toBe(1);
    off();
    expect(repo.loads()).toBe(0);
    await repo.loadAll();
    expect(repo.loads()).toBe(1);
  });

  it('hold / release: načtení vezme stav hned, ale vrátí ho až po uvolnění', async () => {
    const repo = memoryRepository({ players: [], trainings: [t] });
    repo.hold();
    let done = false;
    const p = repo.loadAll().then((d) => {
      done = true;
      return d;
    });
    await repo.saveScore('t1', 'm1', { ga: 3, gb: 0 }); // zápis po pořízení snímku
    await Promise.resolve();
    expect(done).toBe(false);
    repo.release();
    expect((await p).trainings[0].scores).toEqual({});
  });
});

describe('memoryRepository – verze nastavení tréninku', () => {
  it('saveTraining vrací verzi; úprava se správnou verzí ji zvedne, se zastaralou se odmítne', async () => {
    const repo = memoryRepository();
    expect((await repo.saveTraining(t)).version).toBe(1);
    expect((await repo.saveTraining({ ...t, tables: 3 }, 1)).version).toBe(2);
    await expect(repo.saveTraining({ ...t, tables: 2 }, 1)).rejects.toMatchObject({ permanent: true, userMessage: 'trénink mezitím změnil někdo jiný' });
    expect(repo.snapshot().trainings[0].tables).toBe(3);
    expect((await repo.saveTraining({ ...t, tables: 2 })).version).toBe(3); // bez očekávané verze projde
  });

  it('zamčení kol ani uložení beze změny verzi nemění', async () => {
    const repo = memoryRepository();
    await repo.saveTraining(t);
    await repo.lockRounds('t1', [], null);
    expect((await repo.saveTraining(t, 1)).version).toBe(1);
    expect((await repo.loadAll()).trainings[0].version).toBe(1);
  });

  it('úprava smazaného tréninku ho nezaloží znovu', async () => {
    const repo = memoryRepository();
    await repo.saveTraining(t);
    await repo.deleteTraining('t1');
    await expect(repo.saveTraining({ ...t, tables: 2 }, 1)).rejects.toMatchObject({ permanent: true });
    expect(repo.snapshot().trainings).toEqual([]);
  });
});

describe('simulace ligy (migrace 34)', () => {
  const setup = { length: 'short' as const, home: ['a', 'b', 'c'], guest: ['d', 'e', 'f'], homeCaptain: 'a', guestCaptain: 'd', at: 1 };
  const lineup = { keys: ['a', 'b'] };
  const fresh = async () => {
    const repo = memoryRepository();
    await repo.saveTraining({ ...t, attendees: ['a', 'b', 'c', 'd', 'e', 'f'] });
    return repo;
  };
  const shot = (seq: number, id = `s${seq}`) => ({ id, leg: 1, seq, shooter: 'a', keeper: 'd', goal: true, at: seq });

  it('dvojí setupLeague vrátí první; trénink po loadAll nese liga, sestavy i střely', async () => {
    const repo = await fresh();
    await repo.setupLeague('t1', setup);
    const again = await repo.setupLeague('t1', { ...setup, home: ['x', 'y', 'z'], homeCaptain: 'x' });
    expect(again.home).toEqual(['a', 'b', 'c']);
    await repo.saveLineup('t1', 'pen', 'home', { order: ['a'] }, true);
    await repo.saveLineup('t1', 'pen', 'guest', { order: ['d'] }, true);
    await repo.setPenaltyFirst('t1', 'guest');
    await repo.tapPenalty('t1', shot(1));
    const tr = (await repo.loadAll()).trainings[0];
    expect(tr.league).toMatchObject({ home: ['a', 'b', 'c'], penaltyFirst: 'guest' });
    expect(Object.keys(tr.lineups!).sort()).toEqual(['pen|guest', 'pen|home']);
    expect(tr.penaltyShots).toHaveLength(1);
  });

  it('saveTraining liga, sestavy a střely nemění ani nemaže', async () => {
    const repo = await fresh();
    await repo.setupLeague('t1', setup);
    await repo.saveTraining({ ...t, notes: 'x' });
    expect(repo.snapshot().trainings[0].league).toMatchObject({ homeCaptain: 'a' });
  });

  it('setPenaltyFirst: první los platí', async () => {
    const repo = await fresh();
    await repo.setupLeague('t1', setup);
    await repo.setPenaltyFirst('t1', 'home');
    expect((await repo.setPenaltyFirst('t1', 'guest')).penaltyFirst).toBe('home');
  });

  it('endLeague (migrace 35): zastaralý počet fází odmítne jako zastaralý trénink, pak platí první; další fáze ne, penalty ano', async () => {
    const repo = await fresh();
    await repo.setupLeague('t1', setup);
    await repo.saveLineup('t1', '1-2', 'guest', { keys: ['d', 'e'] }, true);
    await repo.saveLineup('t1', '1-2', 'home', lineup, true);
    await expect(repo.endLeague('t1', 0)).rejects.toMatchObject({ permanent: true, code: 'FL409' });
    expect((await repo.endLeague('t1', 1)).endedAfter).toBe(1);
    expect((await repo.endLeague('t1', 5)).endedAfter).toBe(1);
    await expect(repo.saveLineup('t1', '2-3', 'guest', { keys: [] }, false)).rejects.toMatchObject({ permanent: true });
    await repo.saveLineup('t1', 'pen', 'home', { order: ['a'] }, true);
  });

  it('saveLineup domácích před hosty odmítne StorageError; hosté pak domácí projdou', async () => {
    const repo = await fresh();
    await repo.setupLeague('t1', setup);
    await expect(repo.saveLineup('t1', '1-2', 'home', lineup, true)).rejects.toMatchObject({ permanent: true });
    await repo.saveLineup('t1', '1-2', 'home', lineup, false); // rozpracovaná jde
    await repo.saveLineup('t1', '1-2', 'guest', { keys: ['d', 'e'] }, true);
    const home = await repo.saveLineup('t1', '1-2', 'home', lineup, true);
    expect(home.confirmedAt).toBeDefined();
  });

  it('potvrzená sestava je finální; stejná data se jen vrátí', async () => {
    const repo = await fresh();
    await repo.setupLeague('t1', setup);
    const first = await repo.saveLineup('t1', '1-2', 'guest', { keys: ['d', 'e'] }, true);
    expect(await repo.saveLineup('t1', '1-2', 'guest', { keys: ['d', 'e'] }, true)).toEqual(first);
    await expect(repo.saveLineup('t1', '1-2', 'guest', { keys: ['d', 'f'] }, true)).rejects.toBeInstanceOf(StorageError);
  });

  it('hosté ve fázi s volbou nepotvrdí, dokud domácí nemají volbu', async () => {
    const repo = await fresh();
    await repo.setupLeague('t1', { ...setup, length: 'full' });
    await expect(repo.saveLineup('t1', '5', 'guest', { picks: {} }, true)).rejects.toBeInstanceOf(StorageError);
    await repo.saveLineup('t1', '5', 'home', { choice: 'twoBall' as never }, false);
    await expect(repo.saveLineup('t1', '5', 'guest', { picks: {} }, true)).resolves.toBeDefined();
  });

  it('týmy nejdou měnit po prvním potvrzení; předtím ano a los zůstane', async () => {
    const repo = await fresh();
    await repo.setupLeague('t1', setup);
    await repo.setPenaltyFirst('t1', 'home');
    const changed = await repo.setLeagueTeams('t1', { ...setup, homeCaptain: 'b' });
    expect(changed).toMatchObject({ homeCaptain: 'b', penaltyFirst: 'home' });
    await repo.saveLineup('t1', '1-2', 'guest', { keys: ['d', 'e'] }, true);
    await expect(repo.setLeagueTeams('t1', setup)).rejects.toMatchObject({ permanent: true });
  });

  describe('neplatné týmy odmítne jako databáze (22023)', () => {
    const bad: [string, Partial<typeof setup>][] = [
      ['kapitán domácích mimo domácí', { homeCaptain: 'd' }],
      ['kapitán hostů mimo hosty', { guestCaptain: 'a' }],
      ['hráč v obou týmech', { guest: ['d', 'e', 'c'] }],
      ['prázdný tým', { guest: [], guestCaptain: '' }],
      ['hráč mimo přítomné', { home: ['a', 'b', 'c', 'x'] }],
    ];
    it.each(bad)('setupLeague: %s', async (_, over) => {
      const repo = await fresh();
      await expect(repo.setupLeague('t1', { ...setup, ...over })).rejects.toMatchObject({ permanent: true, code: '22023' });
      expect(repo.snapshot().trainings[0].league).toBeUndefined();
    });
    it.each(bad)('setLeagueTeams: %s', async (_, over) => {
      const repo = await fresh();
      await repo.setupLeague('t1', setup);
      await expect(repo.setLeagueTeams('t1', { ...setup, ...over })).rejects.toMatchObject({ permanent: true, code: '22023' });
      expect(repo.snapshot().trainings[0].league).toMatchObject({ home: ['a', 'b', 'c'], guest: ['d', 'e', 'f'] });
    });
    it('uložená liga se při dalším setupLeague vrátí i s neplatnými daty (první zápis platí)', async () => {
      const repo = await fresh();
      await repo.setupLeague('t1', setup);
      await expect(repo.setupLeague('t1', { ...setup, homeCaptain: 'd' })).resolves.toMatchObject({ homeCaptain: 'a' });
    });
  });

  it('tapPenalty: stejné místo i ID dvakrát = jedna střela; bez losu a potvrzených pořadí nejde', async () => {
    const repo = await fresh();
    await repo.setupLeague('t1', setup);
    await expect(repo.tapPenalty('t1', shot(1))).rejects.toBeInstanceOf(StorageError);
    await repo.setPenaltyFirst('t1', 'home');
    await expect(repo.tapPenalty('t1', shot(1))).rejects.toBeInstanceOf(StorageError);
    await repo.saveLineup('t1', 'pen', 'home', { order: ['a'] }, true);
    await repo.saveLineup('t1', 'pen', 'guest', { order: ['d'] }, true);
    await repo.tapPenalty('t1', shot(2));
    await repo.tapPenalty('t1', shot(1));
    const same = await repo.tapPenalty('t1', shot(1, 'jine-id'));
    expect(same.id).toBe('s1');
    await repo.tapPenalty('t1', shot(3, 's1'));
    expect(repo.snapshot().trainings[0].penaltyShots!.map((s) => s.seq)).toEqual([1, 2]);
  });

  it('tapPenalty: první střela legu má seq 0 (jako doména a databáze), záporné seq ani leg 0 neprojdou', async () => {
    const repo = await fresh();
    await repo.setupLeague('t1', setup);
    await repo.setPenaltyFirst('t1', 'home');
    await repo.saveLineup('t1', 'pen', 'home', { order: ['a'] }, true);
    await repo.saveLineup('t1', 'pen', 'guest', { order: ['d'] }, true);
    await repo.tapPenalty('t1', shot(0, 's0'));
    await expect(repo.tapPenalty('t1', shot(-1, 'sx'))).rejects.toMatchObject({ permanent: true });
    await expect(repo.tapPenalty('t1', { ...shot(2, 'sy'), leg: 0 })).rejects.toMatchObject({ permanent: true });
    expect(repo.snapshot().trainings[0].penaltyShots!.map((s) => s.seq)).toEqual([0]);
  });

  it('undoPenalty smaže jen poslední střelu', async () => {
    const repo = await fresh();
    await repo.setupLeague('t1', setup);
    await repo.setPenaltyFirst('t1', 'home');
    await repo.saveLineup('t1', 'pen', 'home', { order: ['a'] }, true);
    await repo.saveLineup('t1', 'pen', 'guest', { order: ['d'] }, true);
    await repo.tapPenalty('t1', shot(1));
    await repo.tapPenalty('t1', shot(2));
    await repo.undoPenalty('t1', 's1');
    expect(repo.snapshot().trainings[0].penaltyShots).toHaveLength(2);
    await repo.undoPenalty('t1', 's2');
    await repo.undoPenalty('t1', 's2');
    expect(repo.snapshot().trainings[0].penaltyShots!.map((s) => s.id)).toEqual(['s1']);
  });

  it('setupLeague: los nezapisuje a čas je z úložiště; saveLineup nevěří klientovu `by`; neznámá fáze projde', async () => {
    const repo = await fresh();
    const l = await repo.setupLeague('t1', { ...setup, penaltyFirst: 'guest', at: 5 });
    expect(l.penaltyFirst).toBeUndefined();
    expect(l.at).not.toBe(5);
    const g = await repo.saveLineup('t1', 'x-9', 'guest', { keys: ['d'], by: 'podvod', confirmedAt: 1 }, true);
    expect(g.by).toBeUndefined();
    expect(g.confirmedAt).not.toBe(1);
    await expect(repo.saveLineup('t1', 'x-9', 'home', { keys: ['a'] }, true)).resolves.toBeDefined();
  });

  it('domácí nezmění volbu po potvrzení hostů', async () => {
    const repo = await fresh();
    await repo.setupLeague('t1', { ...setup, length: 'full' });
    await repo.saveLineup('t1', '5', 'home', { choice: 'twoBall' as never }, false);
    await repo.saveLineup('t1', '5', 'guest', { picks: {} }, true);
    await expect(repo.saveLineup('t1', '5', 'home', { choice: 'goalieWar' as never }, false)).rejects.toBeInstanceOf(StorageError);
    await expect(repo.saveLineup('t1', '5', 'home', { choice: 'twoBall' as never, picks: {} }, true)).resolves.toBeDefined();
  });
});
