import { DISCIPLINES, discipline } from './disciplines';
import { autoPlan, drillRoundsNeeded, fillPlan, planSequence, planTimeline, plannedMinutes } from './plan';
import { DEFAULT_SELECTION } from '../test/fixtures';

describe('katalog disciplín', () => {
  it('cvičení, zápasy včetně Jedniček a simulace v pořadí PRD 4.6', () => {
    expect(DISCIPLINES.map((d) => d.id)).toEqual([
      'warmup', 'warmupPasses', 'passWallLane', 'fiveBarControl', 'setShooting', 'penaltyKeeper', 'penaltySolo', 'backShotKeeper', 'backShotSolo',
      'clearing', 'looseBall', 'backRodsBuildUp', 'chain', 'streakShot3', 'streakPass5', 'streakShot2', 'streakPass2',
      'normal', 'lossTax', 'wall', 'start03', 'start44', 'start45', 'start55', 'singles', 'goalieWar', 'penalty6', 'simShort', 'simFull', 'sim', 'twoBall', 'fourOnFour',
    ]);
    expect(discipline('start03')).toMatchObject({ kind: 'match', min: 5, start: [0, 3], name: 'Start 0:3' });
    expect(discipline('start03').lossTax).toBeUndefined();
    expect(discipline('lossTax')).toMatchObject({ lossTax: true, clubOnly: true });
    expect(discipline('singles')).toMatchObject({ kind: 'match', min: 8, singlesOnly: true });
    expect(discipline('simShort')).toMatchObject({ kind: 'sim', min: 40 });
  });
});

describe('časový plán', () => {
  it('cvičení má tolik kol, aby se všichni vystřídali', () => {
    expect(drillRoundsNeeded(13, 4)).toBe(2);
    expect(drillRoundsNeeded(13, 2)).toBe(4);
    expect(drillRoundsNeeded(8, 4)).toBe(1);
  });

  it('pořadí: cvičení, zápasy, simulace; kola stejné disciplíny za sebou', () => {
    expect(planSequence({ wall: 2, warmupPasses: 1, sim: 1, normal: 1 })).toEqual(['warmupPasses', 'normal', 'wall', 'wall', 'sim']);
  });

  it('časová osa: přechod 1 min, výchozí pauza 10 min po každé sekci, Zápis na konci už ne (9. 11. 2026)', () => {
    // jen zápasy = jedna sekce → žádná pauza
    expect(planTimeline(['normal', 'normal', 'normal']).items.map((i) => i.kind)).toEqual(['round', 'round', 'round']);
    const tl = planTimeline(['warmupPasses', 'normal', 'normal', 'sim']);
    expect(tl.items.map((i) => i.kind)).toEqual(['round', 'break', 'round', 'round', 'break', 'round']);
    expect(tl.items[1]).toMatchObject({ kind: 'break', start: 9, min: 10 });
    expect(tl.items[2]).toMatchObject({ start: 19 });
    expect(tl.items.at(-1)).toMatchObject({ kind: 'round', start: 19 + 18 + 10, min: 40 });
    expect(tl.total).toBe(19 + 18 + 10 + 41);
  });

  it('kritérium 18: n=8, 4 stoly, 3:00, výchozí výběr se vejde a naplní čas', () => {
    const plan = autoPlan(DEFAULT_SELECTION, 180, 8, 4);
    const used = plannedMinutes(plan);
    expect(used).toBeLessThanOrEqual(180);
    expect(used).toBeGreaterThan(165);
    expect(plan).toMatchObject({ warmupPasses: 1, fiveBarControl: 1, penaltyKeeper: 2, sim: 1 });
    expect(plan.setShooting).toBeUndefined();
    expect(plan.chain).toBeUndefined(); // Řetězec je volitelný
    expect(plan.backRodsBuildUp).toBeUndefined();
    expect(plan.wall! % 2).toBe(0); // párová kola
    expect(plan.start03! % 2).toBe(0);
    expect(plan.normal).toBeGreaterThanOrEqual(1);
  });

  it('doplňuje jen zápasy, dokola v pořadí katalogu', () => {
    const plan = autoPlan(['normal', 'wall', 'start44'], 60, 8, 4);
    // 1 kolo každého (Zeď po dvou); dál dokola normal (+1), wall (+2), start44 (+1) …
    expect(plannedMinutes(plan)).toBeLessThanOrEqual(60);
    expect(plan.normal! - plan.wall! / 2).toBeGreaterThanOrEqual(0);
    expect(plan.normal! - plan.wall! / 2).toBeLessThanOrEqual(1);
  });

  it('respektuje minimum zamčených kol', () => {
    expect(autoPlan(['normal'], 60, 8, 4, { wall: 2 }).wall).toBe(2);
  });

  it('13 hráčů na 4 stolech: každé cvičení 2 kola', () => {
    expect(autoPlan(['setShooting', 'normal'], 120, 13, 4).setShooting).toBe(2);
  });
});

it('délky kol startů (2. 11. 2026): Start 4:4 5 min, Start 5:5 6 min', () => {
  expect(discipline('start44').min).toBe(5);
  expect(discipline('start55').min).toBe(6);
  expect(discipline('start03').min).toBe(5);
});

it('Start 4:5 (2. 11. 2026): koncovka pozadu o gól, 5 min, bez Daně, vždy 2 kola s prohozenými stranami', () => {
  expect(discipline('start45')).toMatchObject({ kind: 'match', name: 'Start 4:5', min: 5, start: [4, 5], paired: true });
  expect(discipline('start45').lossTax).toBeFalsy();
  // nabízí se, ale ve výchozím výběru není – výchozí 3:00 by se nevešla (minima 189 min)
  expect(DEFAULT_SELECTION).not.toContain('start45');
  expect(discipline('start45').retired).toBeFalsy();
});

describe('úplná simulace pod 8 hráči (30. 11. 2026)', () => {
  it('plannedMinutes počítá její minuty i se 7 přítomnými, jako je rezervuje rozpis', () => {
    const base = plannedMinutes({ normal: 1 }, 7, []);
    expect(plannedMinutes({ normal: 1, simFull: 1 }, 7, [])).toBeGreaterThan(base + 100);
    expect(plannedMinutes({ normal: 1, simFull: 1 }, 7, [])).toBe(plannedMinutes({ normal: 1, simFull: 1 }, 8, []));
    expect(plannedMinutes({ normal: 1, simFull: 1 }, 3, [])).toBe(plannedMinutes({ normal: 1 }, 3, [])); // pod 4 se nehraje
  });
  it('fillPlan se simFull a 7 hráči nepřekročí délku tréninku', () => {
    const filled = fillPlan({ normal: 1, lossTax: 1, simFull: 1 }, 180, 7, []);
    expect(plannedMinutes(filled, 7, [])).toBeLessThanOrEqual(180);
    expect(filled.simFull).toBe(1);
  });
});

describe('doplnit kola, když zbývá čas (2. 11. 2026)', () => {
  it('zápasy: přidá kola vybraných zápasů dokola, dokud se vejdou; nic nepřetáhne', () => {
    const plan = { normal: 1, lossTax: 1 };
    const filled = fillPlan(plan, 120, 8, []);
    expect(plannedMinutes(filled, 8, [])).toBeLessThanOrEqual(120);
    expect(plannedMinutes(filled, 8, [])).toBeGreaterThan(120 - 9);
    expect(filled.normal! + filled.lossTax!).toBeGreaterThan(2);
    expect(Math.abs(filled.normal! - filled.lossTax!)).toBeLessThanOrEqual(1);
  });

  it('bez zápasů: doplní cvičení, dvouvariantní po dvou kolech', () => {
    const plan = { looseBall: 2, penaltyKeeper: 2, fiveBarControl: 1 };
    const before = plannedMinutes(plan, 4, []);
    const filled = fillPlan(plan, 90, 4, []);
    expect(plannedMinutes(filled, 4, [])).toBeGreaterThan(before);
    expect(plannedMinutes(filled, 4, [])).toBeLessThanOrEqual(90);
    expect(filled.looseBall! % 2).toBe(0);
    expect(filled.penaltyKeeper! % 2).toBe(0);
  });

  it('párové zápasy po dvou; když se nic nevejde, plán zůstane', () => {
    expect(fillPlan({ wall: 2 }, 60, 8, []).wall! % 2).toBe(0);
    const full = { normal: 5 };
    expect(fillPlan(full, 50, 8, [])).toEqual(full);
  });
});
