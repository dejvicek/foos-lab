import { render, screen } from '@testing-library/react';
import { legIds } from '../domain/matchFormat';
import { buildSchedule } from '../domain/schedule';
import { leagueTeams, lineupKey } from '../domain/league';
import { leagueSheet } from '../domain/leagueSheet';
import type { Lineup, Match, Training } from '../domain/types';
import { flatRows, rowKey } from './now';
import { collapsedDone } from './scheduleView';
import type { RoundStatus } from './roundState';
import { RoundCards } from './components/RoundCards';
import { TrainingTable } from './components/TrainingTable';
import { LeaguePanel } from './components/LeaguePanel';
import { H } from '../test/fixtures';

/**
 * Remíza 2 : 2 v simulaci ligy (30. 11. 2026): všechny zápasy jsou odehrané, ale penalty ještě rozhodují –
 * sekce simulace i panel ligy (pořadí na penalty, ťukání) musí v Rozpisu zůstat vidět.
 */
const conf = (o: Lineup): Lineup => ({ ...o, confirmedAt: 1 });
const { first, second } = leagueTeams(H(8));
const t0: Training = {
  id: 'l', date: '2026-11-30', startTime: '18:00', mode: 'team', tables: 2, attendees: H(8), scores: {}, soloResults: {},
  simSplit: 'performance', simTeams: null, format: 'custom', durationMin: 60, plan: { normal: 1, simShort: 1 }, lockedRounds: [],
  league: { length: 'short', home: first, guest: second, homeCaptain: first[0], guestCaptain: second[0], at: 1 },
  lineups: {
    [lineupKey('1-2', 'guest')]: conf({ keys: second.slice(0, 4) }),
    [lineupKey('1-2', 'home')]: conf({ keys: first.slice(0, 4) }),
    [lineupKey('3-4', 'home')]: conf({ choice: 'singles', picks: { 3: [first[0]], 4: [first[1]] } }),
    [lineupKey('3-4', 'guest')]: conf({ picks: { 3: [second[0]], 4: [second[1]] } }),
  },
};
const tied = (): Training => {
  const ms = buildSchedule(t0).matches.filter((m) => m.block === 'sim').sort((a, b) => a.round - b.round);
  const winners = ['home', 'guest', 'home', 'guest'];
  const scores = Object.fromEntries(ms.flatMap((m, i) => legIds(m).slice(0, 2).map((id) => [id, winners[i] === 'home' ? { ga: 6, gb: 2 } : { ga: 2, gb: 6 }])));
  return { ...t0, scores };
};
const t = tied();
const s = buildSchedule(t);
const allDone = new Map<string, RoundStatus>(flatRows(s).map((r) => [rowKey(r), { state: 'done', done: 1, total: 1, cells: [] }]));
const leagueKeys = flatRows(s).filter((r) => s.sections[r.section].rows[r.row].league).map(rowKey);

describe('penalty po remíze zůstanou v Rozpisu vidět', () => {
  it('collapsedDone: s nerozhodnutými penaltami se fáze ligy nesbalí', () => {
    expect(leagueKeys.length).toBeGreaterThan(0);
    const folded = collapsedDone(s, allDone, true, true);
    for (const k of leagueKeys) expect(folded.has(k)).toBe(false);
    expect(folded.size).toBeGreaterThan(0); // kolo před simulací se sbalí
    expect(leagueKeys.every((k) => collapsedDone(s, allDone, true).has(k))).toBe(true);
  });

  const props = {
    schedule: s, training: t, names: Object.fromEntries(H(8).map((p) => [p, p])), rounds: allDone, running: true,
    expanded: null, onToggle: () => {}, onScore: () => {}, onSolo: () => {}, canMatch: (_m: Match) => true, canSolo: () => true,
    simSetup: <div>PANEL LIGY</div>,
  };
  it('notebook (tabulka): panel ligy je vidět', () => {
    render(<TrainingTable {...props} />);
    expect(screen.getByText('PANEL LIGY')).toBeInTheDocument();
  });
  it('telefon (dlaždice): panel ligy je vidět', () => {
    render(<RoundCards {...props} />);
    expect(screen.getByText('PANEL LIGY')).toBeInTheDocument();
  });
  const pen = { [lineupKey('pen', 'home')]: conf({ order: first.slice(0, 4) }), [lineupKey('pen', 'guest')]: conf({ order: second.slice(0, 4) }) };
  // Domácí dávají, hosté ne: 1. leg začínají domácí (sudé střely), 2. leg hosté (liché střely domácích).
  const leg = (no: number, homeOdd: boolean) =>
    Array.from({ length: 5 }, (_, i) => ({ id: `s${no}-${i}`, leg: no, seq: i, shooter: 'x', keeper: 'y', goal: (i % 2 === 1) === homeOdd, at: no * 10 + i }));
  const done = { ...t, lineups: { ...t.lineups, ...pen }, league: { ...t.league!, penaltyFirst: 'home' as const }, penaltyShots: [...leg(1, false), ...leg(2, true)] };
  it('po rozhodnutých penaltách se liga sbalí jako ostatní', () => {
    expect(leagueSheet(done, s)!.penalty?.winner).toBe('home');
    render(<RoundCards {...props} training={done} />);
    expect(screen.queryByText('PANEL LIGY')).toBeNull();
  });

  // Po penaltách zůstane výsledek v Rozpisu (30. 11. 2026): sbalený řádek odehraných kol ukáže skóre zápasů
  // včetně bodu za penalty, legy penalt a vítěze.
  const result = () => screen.getByText('Vyhrál Tým H1').closest('p')!;
  it.each([
    ['notebook (tabulka)', TrainingTable],
    ['telefon (dlaždice)', RoundCards],
  ] as const)('%s: sbalený řádek ukáže výsledek ligy s penaltami', (_, View) => {
    render(<View {...props} training={done} />);
    expect(screen.queryByText('PANEL LIGY')).toBeNull();
    expect(result()).toHaveTextContent('Simulace ligy: Tým H1 3 : 2 Tým H2 · Penalty 2 : 0 (3:0, 2:0) · Vyhrál Tým H1');
  });
  it.each([
    ['notebook (tabulka)', TrainingTable],
    ['telefon (dlaždice)', RoundCards],
  ] as const)('%s: dohraný trénink (nic se nesbalí) – výsledek v panelu ligy', (_, View) => {
    const actions = { saveLineup() {}, tapPenalty() {}, undoPenalty() {}, setPenaltyFirst() {}, setLeagueTeams() {}, endLeague() {} };
    const panel = <LeaguePanel training={done} schedule={s} names={props.names} viewer={{ playerId: 'H3', isAdmin: false }} actions={actions} />;
    render(<View {...props} training={done} running={false} simSetup={panel} />);
    expect(result()).toHaveTextContent('Výsledek: Tým H1 3 : 2 Tým H2 · Penalty 2 : 0 (3:0, 2:0) · Vyhrál Tým H1');
  });
  it('telefon: penalty i vítěz se nezalomí uvnitř (nezalomitelné úseky), skóre drží čísla u dvojtečky', () => {
    render(<RoundCards {...props} training={done} />);
    const segs = [...result().querySelectorAll('.lg-seg')].map((e) => e.textContent);
    expect(segs).toEqual(['Penalty 2 : 0 (3:0, 2:0)', 'Vyhrál Tým H1']);
    expect(result().textContent).toContain('3 : 2');
  });
  it('dokud penalty nerozhodly, výsledek v řádku není', () => {
    render(<RoundCards {...props} />);
    expect(screen.queryByText(/^Vyhrál/)).toBeNull();
  });
});
