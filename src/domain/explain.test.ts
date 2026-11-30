import { DISCIPLINES } from './disciplines';
import { explanationsFor, roundTips } from './explain';
import { MATCH_GENERAL_HELP } from './disciplineInfo';
import { defaultTips } from './tips';
import { EXPLANATIONS } from './content';
import { buildSchedule } from './schedule';
import { H } from '../test/fixtures';
import { keysPerTeam, leaguePhases, leagueTeams, lineupKey } from './league';
import { pickSize } from './lineup';
import type { DisciplineId, Lineup, Training } from './types';

const team = buildSchedule({ mode: 'team', tables: 4, attendees: H(13) });
const custom = buildSchedule({ mode: 'team', tables: 4, attendees: H(8), format: 'custom', plan: { warmupPasses: 1, chain: 1, start03: 1, singles: 1, goalieWar: 1, penalty6: 1 }, lockedRounds: [] });
const single = buildSchedule({ mode: 'single', tables: 2, attendees: H(5) });
const drills = buildSchedule({ mode: 'team', tables: 2, attendees: H(4), format: 'custom', plan: { warmup: 1, passWallLane: 2, penaltyKeeper: 2, penaltySolo: 2, backShotKeeper: 2, backShotSolo: 2, clearing: 2, looseBall: 2, streakShot3: 1, streakPass5: 1, streakShot2: 1, streakPass2: 1 }, lockedRounds: [] });
const ending = buildSchedule({ mode: 'team', tables: 2, attendees: H(4), format: 'custom', plan: { start45: 2 }, lockedRounds: [] });
const rowByLabel = (s: typeof team, label: string) => s.sections.flatMap((x) => x.rows).find((r) => r.label === label)!;
const names = (items: { name: string }[]) => items.map((i) => i.name);

describe('vysvětlivky u bloků', () => {
  it('kolo 3: Zeď; obecná pravidla u kola nejsou (27. 11. 2026)', () => {
    const e = explanationsFor(rowByLabel(team, '3. kolo'));
    expect(names(e.main)).toEqual(['Zeď']);
    expect(e).not.toHaveProperty('general');
  });
  it('kolo 5: Start 0:3 (bez Daně od 18. 11. 2026)', () => {
    expect(names(explanationsFor(rowByLabel(team, '5. kolo')).main)).toEqual(['Start 0:3']);
  });
  it('stanoviště: u každého stolu jeho stanoviště', () => {
    const e = explanationsFor(rowByLabel(team, 'Stanoviště, rotace 1'));
    expect(e.perTable.map((x) => x?.name)).toEqual(['Udržení míče na pětce', 'Penalta z místa', 'Rozehrávka ze zadních tyčí', undefined]);
  });
  it('jedničky: rozehrání a řetězec', () => {
    expect(names(explanationsFor(rowByLabel(single, 'Rozehrání: rozehrávka z dvojky')).main)).toEqual(['Rozehrávka ze zadních tyčí']);
    expect(names(explanationsFor(rowByLabel(single, 'Řetězec (střídání po 10 pokusech)')).main)).toEqual(['Řetězec (trénink jedniček)']);
  });
  it('konfigurovatelný trénink: nápověda podle disciplíny kola, cvičení jednou za kolo', () => {
    const r = custom.sections.flatMap((x) => x.rows).filter((x) => x.kind !== 'break');
    expect(names(explanationsFor(r[0]).main)).toEqual(['Přihrávky na pětce']);
    expect(explanationsFor(r[0]).perTable.every((x) => x === null)).toBe(true);
    expect(names(explanationsFor(r[1]).main)).toEqual(['Řetězec']);
    expect(names(explanationsFor(r[2]).main)).toEqual(['Start 0:3']);
    expect(names(explanationsFor(r[3]).main)).toEqual(['Normální leg']);
  });

  it('Start 4:5: u kola jeho pravidlo', () => {
    const r = ending.sections.flatMap((x) => x.rows).filter((x) => x.kind !== 'break');
    expect(names(explanationsFor(r[0]).main)).toEqual(['Start 4:5']);
  });

  it('tahák kola (27. 11. 2026): kolo s disciplínou má její tahák, simulace tahák simulace, klasický trénink a stanoviště ne', () => {
    const r = custom.sections.flatMap((x) => x.rows).filter((x) => x.kind !== 'break');
    expect(roundTips(r[0])).toEqual(defaultTips('warmupPasses'));
    expect(roundTips(r[2])).toEqual(defaultTips('start03'));
    expect(roundTips(rowByLabel(team, '3. kolo'))).toBeNull();
    expect(roundTips(rowByLabel(team, 'Stanoviště, rotace 1'))).toBeNull();
    const sim = team.sections.flatMap((x) => x.rows).find((x) => x.cells.some((c) => c?.type === 'match' && c.match.block === 'sim'))!;
    expect(roundTips(sim)).toEqual(defaultTips('sim'));
  });

  it('kritérium 8: nabízené disciplíny mají tahák, ostatní texty vysvětlivek jsou u nějakého bloku nebo na stránce Disciplíny', () => {
    const shown = new Set<string>(MATCH_GENERAL_HELP.map((i) => i.name)); // obecná pravidla: stránka Disciplíny
    for (const s of [team, single, custom, ending, drills])
      for (const row of s.sections.flatMap((x) => x.rows)) {
        if (roundTips(row)) continue;
        const e = explanationsFor(row);
        [...e.main, ...e.perTable].forEach((i) => i && shown.add(i.name));
      }
    // Nabízené disciplíny mají místo dlouhého textu tahák (tips.test.ts); dlouhé zbývají starým blokům.
    // Stará simulace (vyřazená) má u bloku taky tahák – její dlouhý text zůstává kvůli úpravám admina (30. 11. 2026).
    const tipped = new Set(DISCIPLINES.filter((d) => (!d.retired || d.id === 'sim') && defaultTips(d.id).length).map((d) => d.explain));
    const legacy = EXPLANATIONS.flatMap((g) => g.items.map((i) => i.name)).filter((n) => !tipped.has(n) || shown.has(n));
    expect(legacy.every((n) => shown.has(n)), legacy.filter((n) => !shown.has(n)).join(', ')).toBe(true);
  });
});

describe('simulace ligy: vysvětlivky (30. 11. 2026)', () => {
  const leagueT = (n: number, length: 'short' | 'full', lineups?: Record<string, Lineup>, drawnLeague = true): Training => {
    const { first, second } = leagueTeams(H(n));
    const league = { length, home: first, guest: second, homeCaptain: first[0], guestCaptain: second[0], at: 1 };
    return {
      id: 'l', date: '2026-11-30', startTime: '18:00', mode: 'team', tables: 2, attendees: H(n), scores: {}, soloResults: {},
      simSplit: 'performance', simTeams: null, format: 'custom', durationMin: length === 'full' ? 120 : 40,
      plan: length === 'full' ? { simFull: 1 } : { simShort: 1 }, lockedRounds: [],
      ...(drawnLeague ? { league, lineups: lineups ?? {} } : {}),
    };
  };
  /** Všechny fáze potvrzené; volba domácích podle `choice` (fáze → disciplína). */
  const allConfirmed = (n: number, length: 'short' | 'full', choice: Record<string, DisciplineId>): Training => {
    const t = leagueT(n, length);
    const s = t.league!;
    const lineups: Record<string, Lineup> = {};
    for (const ph of leaguePhases(s.length, keysPerTeam(s)))
      for (const side of ['home', 'guest'] as const) {
        const team = side === 'home' ? s.home : s.guest;
        const picks: Record<number, string[]> = {};
        for (const def of ph.matches) if (def.kind === 'pick') picks[def.no] = team.slice(0, pickSize(def, choice[ph.id]));
        lineups[lineupKey(ph.id, side)] = { keys: team.slice(0, 4), picks, ...(side === 'home' && choice[ph.id] ? { choice: choice[ph.id] } : {}), confirmedAt: 1 };
      }
    return { ...t, lineups };
  };
  const leagueRowsOf = (t: Training) => buildSchedule(t).sections.flatMap((x) => x.rows).filter((r) => r.league);

  const cases: [string, Training][] = [];
  for (const n of [4, 6, 8]) {
    cases.push([`zkrácená ${n} před losem`, leagueT(n, 'short', undefined, false)]);
    cases.push([`zkrácená ${n} po losu bez sestav`, leagueT(n, 'short')]);
    const choicePhase = n === 4 ? '4' : '3-4';
    for (const c of ['goalieWar', 'singles'] as const) cases.push([`zkrácená ${n}, volba ${c}`, allConfirmed(n, 'short', { [choicePhase]: c })]);
  }
  cases.push(['úplná před losem', leagueT(8, 'full', undefined, false)]);
  cases.push(['úplná po losu bez sestav', leagueT(8, 'full')]);
  for (const a of ['goalieWar', 'singles'] as const)
    for (const b of ['twoBall', 'fourOnFour'] as const) cases.push([`úplná, volba ${a} + ${b}`, allConfirmed(8, 'full', { '3-4': a, '5': b })]);

  it.each(cases)('%s: každý řádek ligy má vysvětlivku a nic nespadne', (_name, t) => {
    const rows = leagueRowsOf(t);
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      const e = explanationsFor(r);
      expect(e.main.length, r.league!.phaseId).toBeGreaterThan(0);
      expect(names(e.main)).not.toContain('Simulace ligového kola');
    }
  });

  it('2ball a 4 na 4 mají vlastní vysvětlivku, simulace ligy podle délky', () => {
    const t = allConfirmed(8, 'full', { '3-4': 'goalieWar', '5': 'twoBall' });
    const five = leagueRowsOf(t).find((r) => r.league!.phaseId === '5')!;
    expect(names(explanationsFor(five).main)).toEqual(['2ball']);
    const t4 = allConfirmed(8, 'full', { '3-4': 'goalieWar', '5': 'fourOnFour' });
    expect(names(explanationsFor(leagueRowsOf(t4).find((r) => r.league!.phaseId === '5')!).main)).toEqual(['4 na 4']);
    expect(names(explanationsFor(leagueRowsOf(t4)[0]).main)).toEqual(['Simulace ligy – úplná']);
    expect(names(explanationsFor(leagueRowsOf(leagueT(8, 'short'))[0]).main)).toEqual(['Simulace ligy – zkrácená']);
  });

  it('stará simulace dál vysvětlivku „Simulace ligového kola“', () => {
    const sim = team.sections.flatMap((x) => x.rows).find((x) => x.cells.some((c) => c?.type === 'match' && c.match.block === 'sim'))!;
    expect(names(explanationsFor(sim).main)).toEqual(['Simulace ligového kola']);
  });
});
