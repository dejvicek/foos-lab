import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TrainingSummary } from './StandingsView';
import { buildSchedule } from '../../domain/schedule';
import { matchState } from '../../domain/matchFormat';
import type { Lineup, Score, Training } from '../../domain/types';
import { leagueTeams, lineupKey } from '../../domain/league';
import { H } from '../../test/fixtures';

const custom = (plan: Training['plan']): Training => ({
  id: 'c', date: '2026-11-18', startTime: '18:00', mode: 'team', tables: 4, attendees: H(8), scores: {}, soloResults: {},
  simSplit: 'order', simTeams: null, format: 'custom', durationMin: 120, plan, lockedRounds: [],
});
const names = Object.fromEntries(H(8).map((p) => [p, p]));
/** styles.css jako text – Vitest vrací importované CSS prázdné (i s ?raw). */
type Node = { getBuiltinModule(m: 'node:fs'): { readFileSync(p: string, enc: 'utf8'): string }; cwd(): string };
const proc = (globalThis as unknown as { process: Node }).process;
const css = proc.getBuiltinModule('node:fs').readFileSync(`${proc.cwd()}/src/ui/styles.css`, 'utf8');

describe('Souhrn tréninku nahoře (19. 11. 2026)', () => {
  it('bez nadpisu; přepínač Pořadí / Simulace, když trénink simulaci má; Simulace = stav týmů a výhry hráčů', async () => {
    const t = custom({ normal: 1, sim: 1 });
    const s = buildSchedule(t);
    const sim = s.matches.find((m) => m.block === 'sim')!;
    const normal = s.matches.find((m) => m.block !== 'sim')!;
    // Dohrát první zápas simulace pro tým A (po legech podle formátu).
    const scores: Record<string, Score> = { [normal.id]: { ga: 6, gb: 2 } };
    for (let n = 1; !matchState(sim, scores).over && n < 6; n++) scores[n === 1 ? sim.id : `${sim.id}#${n}`] = { ga: 6, gb: 1 };
    render(<TrainingSummary schedule={s} scores={scores} attendees={t.attendees} names={names} delays={[]} />);
    const box = screen.getByRole('region', { name: 'Souhrn' });
    expect(within(box).queryByRole('heading', { name: 'Souhrn' })).toBeNull();
    const seg = within(box).getByRole('group', { name: 'Souhrn' });
    expect(within(seg).getAllByRole('button').map((b) => b.textContent)).toEqual(['Pořadí', 'Simulace']);
    expect(within(box).getByRole('table', { name: 'Souhrn tréninku' })).not.toHaveTextContent('Simulace');
    expect(within(box).getByRole('table', { name: 'Souhrn tréninku' })).not.toHaveTextContent('Ztráty'); // ztráty se v Pořadí neukazují
    await userEvent.setup().click(within(seg).getByRole('button', { name: 'Simulace' }));
    // ligový zápis: skóre týmů nahoře, řádek na zápas s Body a Hrami, vítěz tučně, Celkově
    expect(within(box).getByText('1 : 0')).toBeInTheDocument();
    const table = within(box).getByRole('table', { name: 'Simulace' });
    expect(within(table).getByText('1. vlna')).toBeInTheDocument();
    const first = within(table).getAllByRole('row')[2];
    expect(first.querySelector('.sim-no')).toHaveAttribute('title', 'Dvojice');
    expect(first).toHaveTextContent(`1${sim.sideA.join(', ')}A,B:1,2${sim.sideB.join(', ')}2:06:16:11:01:0`);
    expect(within(first).getByLabelText('Legy 6:1, 6:1')).toBeInTheDocument();
    expect(first.querySelector('.win.a')).toHaveTextContent(sim.sideA.join(', '));
    expect(within(table).getAllByRole('row').at(-1)).toHaveTextContent('Celkově2:01:0');
  });

  it('Pořadí jednotně se Zdržovači (19. 11. 2026): hned za jménem Rozdíl, pak L+ / L− a G+ / G−; řadit klikem na záhlaví', async () => {
    const t = custom({ normal: 2 });
    const s = buildSchedule(t);
    // první kolo dohrané, ostatní nehrané
    const scores = Object.fromEntries(s.matches.filter((m) => m.round === 1).map((m) => [m.id, { ga: 6, gb: 2 }]));
    render(<TrainingSummary schedule={s} scores={scores} attendees={t.attendees} names={names} delays={[]} />);
    const table = screen.getByRole('table', { name: 'Souhrn tréninku' });
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent?.replace(/[↕▲▼]/g, '').trim())).toEqual(['#', 'Hráč', 'G±', 'L+', 'L−', 'G+', 'G−']);
    // L+ / L− = vyhrané / prohrané legy (19. 11. 2026): vítěz 1 / 0, poražený 0 / 1
    const cells = (i: number) => [...within(table).getAllByRole('row')[i].querySelectorAll('td')].slice(3, 5).map((c) => c.textContent);
    expect(cells(1)).toEqual(['1', '0']);
    expect(cells(within(table).getAllByRole('row').findIndex((r) => r.textContent?.includes('−4')))).toEqual(['0', '1']);
    expect(within(table).getAllByRole('row')[1]).toHaveTextContent('+4');
    // medaile jako v žebříčku: první tři, první řádek podbarvený; kdo neodehrál, bez medaile
    expect(within(table).getAllByTitle(/\. místo$/).map((m) => m.title)).toEqual(['1. místo', '2. místo', '3. místo']);
    expect(within(table).getAllByRole('row')[1]).toHaveClass('top-1');
    await userEvent.setup().click(within(table).getByRole('button', { name: /G±/ }));
    expect(within(table).getByRole('columnheader', { name: /G±/ })).toHaveAttribute('aria-sort', 'descending');
  });

  it('bez simulace a bez čekání: jen pořadí, bez přepínače', () => {
    const t = custom({ normal: 1 });
    const s = buildSchedule(t);
    render(<TrainingSummary schedule={s} scores={{ [s.matches[0].id]: { ga: 6, gb: 2 } }} attendees={t.attendees} names={names} delays={[]} />);
    expect(screen.queryByRole('group', { name: 'Souhrn' })).toBeNull();
    expect(screen.getByRole('table', { name: 'Souhrn tréninku' })).toBeInTheDocument();
  });
});

describe('barva rozdílu v Pořadí (19. 11. 2026)', () => {
  it('zelená od +10 za trénink, zlatá jiný plus, červená minus', () => {
    const t = custom({ normal: 3 });
    const s = buildSchedule(t);
    const leg = s.matches.filter((m) => m.block !== 'sim');
    // všechny zápasy 6:0 pro stranu A → kdo hrál dvakrát vlevo, má +12
    const scores: Record<string, Score> = Object.fromEntries(leg.map((m) => [m.id, { ga: 6, gb: 0 }]));
    render(<TrainingSummary schedule={s} scores={scores} attendees={t.attendees} names={names} delays={[]} />);
    const table = screen.getByRole('table', { name: 'Souhrn tréninku' });
    const cells = [...table.querySelectorAll('tbody tr')].map((r) => r.querySelectorAll('td')[2]);
    for (const c of cells) {
      const v = Number(c.textContent!.replace('−', '-').replace('+', ''));
      expect(c).toHaveClass(v >= 10 ? 'great' : v > 0 ? 'pos' : v < 0 ? 'neg' : 'n');
    }
    expect(cells.some((c) => c.classList.contains('great'))).toBe(true);
  });

  it('moje jméno zlatě v Pořadí i Zdržovačích tréninku (20. 11. 2026)', async () => {
    const t = custom({ normal: 2 });
    const s = buildSchedule(t);
    const scores = Object.fromEntries(s.matches.filter((m) => m.round === 1).map((m) => [m.id, { ga: 6, gb: 2 }]));
    const delays = [{ playerId: 'H1', items: 1, waitSum: 60_000, waitAvg: 60_000, playAvg: null, playN: 0, playSum: 0 }, { playerId: 'H2', items: 1, waitSum: 0, waitAvg: 0, playAvg: null, playN: 0, playSum: 0 }];
    render(<TrainingSummary schedule={s} scores={scores} attendees={t.attendees} names={names} delays={delays} me="H1" />);
    const table = screen.getByRole('table', { name: 'Souhrn tréninku' });
    expect(table.querySelectorAll('.me-name')).toHaveLength(1);
    expect(table.querySelector('.me-name')).toHaveTextContent('H1');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Zdržovači' }));
    const delay = screen.getByRole('table', { name: 'Zdržovači' });
    expect(delay.querySelectorAll('.me-name')).toHaveLength(1);
    expect(delay.querySelector('.me-name')).toHaveTextContent('H1');
  });
});

describe('Souhrn → Simulace ligy (30. 11. 2026): ligový zápis', () => {
  const SURNAMES = ['Hanžlík', 'Vocetka', 'Lavička', 'Bui', 'Vršecký', 'Vávra', 'Kysela', 'Kníže', 'Smutný', 'Skalický'];
  const { first, second } = leagueTeams(H(10));
  const lnames = Object.fromEntries([...first, ...second].map((p, i) => [p, SURNAMES[i]]));
  const conf = (l: Lineup): Lineup => ({ ...l, confirmedAt: 1, by: 'x' });
  const league = (over: Partial<Training> = {}): Training => ({
    ...custom({ simShort: 1 }),
    attendees: H(10),
    tables: 2,
    durationMin: 40,
    league: { length: 'short', home: first, guest: second, homeCaptain: first[0], guestCaptain: second[0], at: 1 },
    lineups: {
      [lineupKey('1-2', 'guest')]: conf({ keys: second.slice(0, 4) }),
      [lineupKey('1-2', 'home')]: conf({ keys: first.slice(0, 4) }),
      [lineupKey('3-4', 'home')]: { choice: 'goalieWar' },
    },
    ...over,
  });
  const show = async (t: Training) => {
    const s = buildSchedule(t);
    render(<TrainingSummary schedule={s} training={t} scores={t.scores} attendees={t.attendees} names={lnames} delays={[]} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Simulace' }));
    return s;
  };

  it('kapitáni v záhlaví, tým po kapitánovi, klíče malým písmem, stav fáze „Píšou hosté“, řádek Penalty „Jen při remíze“', async () => {
    const base = league();
    const m1 = buildSchedule(base).matches.find((m) => m.round === 1)!;
    const t = { ...base, scores: { [m1.id]: { ga: 6, gb: 4 }, [`${m1.id}#2`]: { ga: 6, gb: 3 } } };
    await show(t);
    const box = screen.getByRole('region', { name: 'Zápis o utkání' });
    expect(within(box).getByText('Domácí · kapitán Hanžlík')).toBeInTheDocument();
    expect(within(box).getByText('Hosté · kapitán Vávra')).toBeInTheDocument();
    expect(within(box).getByText('Tým Hanžlík')).toBeInTheDocument();
    expect(within(box).getByText('Tým Vávra')).toBeInTheDocument();
    expect(within(box).getByText('1 : 0')).toBeInTheDocument();
    expect(within(box).getByText('odehráno 1 z 4')).toBeInTheDocument();
    const table = within(box).getByRole('table', { name: 'Zápis o utkání' });
    const rowOf = (no: string) => within(table).getAllByRole('row').find((r) => r.querySelector('.lg-no b')?.textContent === no)!;
    const r1 = rowOf('1');
    expect(r1.querySelector('.home sub')).toHaveTextContent('A,B');
    expect(r1.querySelector('.guest sub')).toHaveTextContent('1,2');
    expect(r1.querySelector('.home')).toHaveTextContent('Hanžlík, Vocetka');
    expect(r1).toHaveTextContent('2:0');
    expect(within(r1).getByText('Odehráno')).toBeInTheDocument();
    expect(within(rowOf('2')).getByText('Hraje se')).toBeInTheDocument();
    expect(within(rowOf('3')).getByText('Píšou hosté')).toBeInTheDocument();
    expect(rowOf('3')).toHaveTextContent('Singl');
    expect(rowOf('4')).toHaveTextContent('Goalie War');
    expect(within(table).getByText(/Fáze 3 \+ 4/)).toHaveTextContent('domácí zvolili Goalie War');
    const pen = rowOf('5');
    expect(pen).toHaveTextContent('Penalty');
    expect(within(pen).getByText('Jen při remíze')).toBeInTheDocument();
    expect(within(table).getAllByRole('row').at(-1)).toHaveTextContent('Celkově1:0');
  });

  it('nepotvrzené pořadí na penalty se v zápisu nezobrazí (naslepo)', async () => {
    const base = league({
      lineups: {
        ...league().lineups,
        [lineupKey('3-4', 'guest')]: conf({ picks: { 3: [second[1]], 4: [second[2]] } }),
        [lineupKey('3-4', 'home')]: conf({ choice: 'goalieWar', picks: { 3: [first[1]], 4: [first[2]] } }),
      },
    });
    const ms = buildSchedule(base).matches;
    // 2 : 2 – domácí vyhrají zápasy 1 a 3, hosté 2 a 4
    const scores: Record<string, Score> = {};
    for (const m of ms) {
      const homeWins = m.round === 1 || m.round === 3;
      for (let n = 1; !matchState(m, scores).over && n < 6; n++) scores[n === 1 ? m.id : `${m.id}#${n}`] = homeWins ? { ga: 6, gb: 1 } : { ga: 1, gb: 6 };
    }
    const t = { ...base, scores, lineups: { ...base.lineups, [lineupKey('pen', 'home')]: conf({ order: first.slice(0, 4) }) } };
    await show(t);
    const box = screen.getByRole('region', { name: 'Zápis o utkání' });
    expect(within(box).getByText('remíza 2 : 2 · rozhodnou penalty')).toBeInTheDocument();
    const pen = within(box).getAllByRole('row').find((r) => r.querySelector('.lg-no b')?.textContent === '5')!;
    expect(pen).not.toHaveTextContent('Hanžlík');
    expect(within(pen).getByText('Hraje se')).toBeInTheDocument();
  });

  it('starší trénink se simulací ve vlnách ukazuje dnešní zápis beze změny', async () => {
    const t = custom({ normal: 1, sim: 1 });
    const s = buildSchedule(t);
    const sim = s.matches.find((m) => m.block === 'sim')!;
    const scores: Record<string, Score> = { [sim.id]: { ga: 6, gb: 1 } };
    render(<TrainingSummary schedule={s} training={{ ...t, scores }} scores={scores} attendees={t.attendees} names={names} delays={[]} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Simulace' }));
    const table = screen.getByRole('table', { name: 'Simulace' });
    expect(within(table).getByText('1. vlna')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Zápis o utkání' })).toBeNull();
    expect(screen.getByText('Tým A')).toBeInTheDocument();
    expect(within(table).getByText('hraje se')).toHaveClass('sim-live');
  });

  it('štítek „hraje se“ se na telefonu (380 px) neořízne: v úzkém sloupci Body se zalomí', () => {
    // jsdom neumí rozvržení – pravidlo pro telefon musí štítku dovolit zalomení a nesmí ho ořezat.
    const phone = css.slice(css.indexOf('/* Telefon: domácí a hosté pod sebou'));
    const rule = phone.slice(0, phone.indexOf('}', phone.indexOf('.sim-live')) + 1);
    expect(rule).toMatch(/\.sim-live\s*\{[^}]*white-space:\s*normal/);
    // ligový zápis: tabulka se na telefonu posouvá ve vlastním kontejneru, štítky stavu se nezalamují ani neořezávají
    expect(css).toMatch(/\.lg-sheet table\s*\{[^}]*min-width:/);
  });
});
