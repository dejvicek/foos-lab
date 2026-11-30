import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { PenaltyShootout } from './PenaltyShootout';
import type { LeagueActions } from './LeagueLineup';
import { MyTable } from './MyTable';
import { leagueTeams, lineupKey } from '../../domain/league';
import { legIds } from '../../domain/matchFormat';
import { buildSchedule } from '../../domain/schedule';
import type { LeagueSetup, Lineup, PenaltyShot, Training } from '../../domain/types';
import { H } from '../../test/fixtures';

const { first, second } = leagueTeams(H(10));
const setup: LeagueSetup = { length: 'short', home: first, guest: second, homeCaptain: first[0], guestCaptain: second[0], at: 1 };
const conf = (l: Lineup): Lineup => ({ ...l, confirmedAt: 1, by: 'x' });
const SURNAMES = ['Hanžlík', 'Vocetka', 'Lavička', 'Bui', 'Vršecký', 'Vávra', 'Kysela', 'Kníže', 'Smutný', 'Skalický'];
const names = Object.fromEntries([...first, ...second].map((p, i) => [p, SURNAMES[i]]));
const homeOrder = first.slice(0, 4);
const guestOrder = second.slice(0, 4);

const training = (over: Partial<Training> = {}): Training => ({
  id: 'l',
  date: '2026-11-30',
  startTime: '18:00',
  mode: 'team',
  tables: 2,
  attendees: H(10),
  scores: {},
  soloResults: {},
  simSplit: 'performance',
  simTeams: null,
  format: 'custom',
  durationMin: 60,
  plan: { simShort: 1 },
  lockedRounds: [],
  league: setup,
  lineups: {},
  ...over,
});
const both = { [lineupKey('pen', 'home')]: conf({ order: homeOrder }), [lineupKey('pen', 'guest')]: conf({ order: guestOrder }) };

const actions = () => ({
  saveLineup: vi.fn(),
  tapPenalty: vi.fn(),
  undoPenalty: vi.fn(),
  setPenaltyFirst: vi.fn(),
}) satisfies LeagueActions;
const captain = { playerId: first[0], isAdmin: false };

describe('PenaltyShootout', () => {
  it('pořadí naslepo: soupeřovo pořadí není vidět ani potvrzené, dokud nepotvrdí oba', () => {
    const t = training({ lineups: { [lineupKey('pen', 'guest')]: conf({ order: guestOrder }) } });
    render(<PenaltyShootout training={t} setup={setup} side="home" viewer={captain} names={names} actions={actions()} />);
    expect(screen.getByText('Pořadí střelců')).toBeInTheDocument();
    for (const k of ['1.', '2.', '3.', '4.']) expect(screen.getByRole('combobox', { name: `Střelec ${k}` })).toBeInTheDocument();
    expect(screen.getByText('✓ potvrzeno')).toBeInTheDocument();
    for (const p of guestOrder) expect(screen.queryByText(new RegExp(names[p]))).toBeNull();
  });

  it('organizátor / admin píše za kapitána: „Pořadí střelců hostů“, po potvrzení ne „Tvoje pořadí“', () => {
    const admin = { playerId: 'org', isAdmin: true };
    const { unmount } = render(<PenaltyShootout training={training()} setup={setup} side="guest" viewer={admin} names={names} actions={actions()} />);
    expect(screen.getByText('Pořadí střelců hostů')).toBeInTheDocument();
    unmount();
    const t = training({ lineups: { [lineupKey('pen', 'guest')]: conf({ order: guestOrder }) } });
    const r = render(<PenaltyShootout training={t} setup={setup} side="guest" viewer={admin} names={names} actions={actions()} />);
    expect(screen.getByRole('list', { name: 'Pořadí střelců hostů' })).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Tvoje pořadí' })).toBeNull();
    r.unmount();
    render(<PenaltyShootout training={t} setup={setup} side="guest" viewer={{ playerId: second[0], isAdmin: false }} names={names} actions={actions()} />);
    expect(screen.getByRole('list', { name: 'Tvoje pořadí' })).toBeInTheDocument();
  });

  it('potvrzení pořadí uloží sestavu penalt', async () => {
    const user = userEvent.setup();
    const a = actions();
    render(<PenaltyShootout training={training()} setup={setup} side="home" viewer={captain} names={names} actions={a} />);
    for (const [i, p] of homeOrder.entries()) await user.selectOptions(screen.getByRole('combobox', { name: `Střelec ${i + 1}.` }), p);
    await user.click(screen.getByRole('button', { name: 'Potvrdit pořadí' }));
    expect(a.saveLineup).toHaveBeenCalledWith('l', 'pen', 'home', { order: homeOrder }, true);
  });

  it('chybné pořadí: „Každý střelec jen jednou.“', async () => {
    const user = userEvent.setup();
    const a = actions();
    render(<PenaltyShootout training={training()} setup={setup} side="home" viewer={captain} names={names} actions={a} />);
    for (const i of [0, 1, 2, 3]) await user.selectOptions(screen.getByRole('combobox', { name: `Střelec ${i + 1}.` }), homeOrder[i === 3 ? 0 : i]);
    await user.click(screen.getByRole('button', { name: 'Potvrdit pořadí' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Každý střelec jen jednou.');
    expect(a.saveLineup).not.toHaveBeenCalled();
  });

  it('po potvrzení obou bez losu hodí mincí jednou a bez losu se neťuká', () => {
    const a = actions();
    const t = training({ lineups: both });
    const { rerender } = render(<PenaltyShootout training={t} setup={setup} side="home" viewer={captain} names={names} actions={a} />);
    rerender(<PenaltyShootout training={t} setup={setup} side="home" viewer={captain} names={names} actions={a} />);
    expect(a.setPenaltyFirst).toHaveBeenCalledTimes(1);
    expect(a.setPenaltyFirst.mock.calls[0][0]).toBe('l');
    expect(['home', 'guest']).toContain(a.setPenaltyFirst.mock.calls[0][1]);
    expect(screen.queryByRole('button', { name: 'Gól' })).toBeNull();
  });

  it('ťuknutí Gól zapíše střelu dalšího střelce na brankáře soupeře', async () => {
    const user = userEvent.setup();
    const a = actions();
    const s = { ...setup, penaltyFirst: 'guest' as const };
    const t = training({ league: s, lineups: both });
    const { container } = render(<PenaltyShootout training={t} setup={s} side="home" viewer={captain} names={names} actions={a} />);
    expect(screen.getByText('Začínají hosté')).toBeInTheDocument();
    expect(screen.getByText(/Na řadě/)).toHaveTextContent(`Na řadě: ${names[guestOrder[0]]} střílí, ${names[homeOrder[0]]} chytá`);
    await user.click(screen.getByRole('button', { name: 'Gól' }));
    expect(a.tapPenalty).toHaveBeenCalledWith('l', expect.objectContaining({ leg: 1, seq: 0, shooter: guestOrder[0], keeper: homeOrder[0], goal: true }));
    const shot = a.tapPenalty.mock.calls[0][1] as PenaltyShot;
    expect(shot.id).toMatch(/^[0-9a-f-]{36}$/);
    // telefon: stejné třídy jako ostatní zrcadla (poloviny se vejdou na 380 px)
    expect(container.querySelector('.mirror .mirror-goal')).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'Vedle / chytil' }));
    expect(a.tapPenalty).toHaveBeenLastCalledWith('l', expect.objectContaining({ goal: false }));
  });

  it('↶ Zpět vrátí poslední střelu', async () => {
    const user = userEvent.setup();
    const a = actions();
    const s = { ...setup, penaltyFirst: 'home' as const };
    const shots: PenaltyShot[] = [
      { id: 's0', leg: 1, seq: 0, shooter: homeOrder[0], keeper: guestOrder[0], goal: true, at: 1 },
      { id: 's1', leg: 1, seq: 1, shooter: guestOrder[0], keeper: homeOrder[0], goal: false, at: 2 },
    ];
    render(<PenaltyShootout training={training({ league: s, lineups: both, penaltyShots: shots })} setup={s} side="home" viewer={captain} names={names} actions={a} />);
    expect(screen.getByText(/Na řadě/)).toHaveTextContent(`${names[homeOrder[1]]} střílí, ${names[guestOrder[1]]} chytá`);
    await user.click(screen.getByRole('button', { name: '↶ Zpět' }));
    expect(a.undoPenalty).toHaveBeenCalledWith('l', 's1');
  });

  it('náhlá smrt po rovnosti všech dvojic', () => {
    const s = { ...setup, penaltyFirst: 'home' as const };
    const shots: PenaltyShot[] = Array.from({ length: 8 }, (_, i) => ({ id: `s${i}`, leg: 1, seq: i, shooter: 'x', keeper: 'y', goal: true, at: i }));
    render(<PenaltyShootout training={training({ league: s, lineups: both, penaltyShots: shots })} setup={s} side={null} viewer={captain} names={names} actions={actions()} />);
    expect(screen.getByText('Náhlá smrt')).toBeInTheDocument();
  });

  it('hráč bez práva neťuká', () => {
    const s = { ...setup, penaltyFirst: 'home' as const };
    const plain = { playerId: first[4], isAdmin: false };
    render(<PenaltyShootout training={training({ league: s, lineups: both })} setup={s} side={null} viewer={plain} names={names} actions={actions()} />);
    expect(screen.getByText(/Na řadě/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Gól' })).toBeNull();
  });
});

describe('Moje hry – penalty při remíze', () => {
  it('po remíze 2 : 2 ukáže kapitánovi pořadí střelců', () => {
    const lineups = {
      [lineupKey('1-2', 'guest')]: conf({ keys: second.slice(0, 4) }),
      [lineupKey('1-2', 'home')]: conf({ keys: first.slice(0, 4) }),
      [lineupKey('3-4', 'home')]: conf({ choice: 'singles', picks: { 3: [first[0]], 4: [first[1]] } }),
      [lineupKey('3-4', 'guest')]: conf({ picks: { 3: [second[0]], 4: [second[1]] } }),
    };
    const t0 = training({ lineups });
    const ms = buildSchedule(t0).matches.filter((m) => m.block === 'sim').sort((a, b) => a.round - b.round);
    const winners = ['home', 'guest', 'home', 'guest'];
    const scores = Object.fromEntries(ms.flatMap((m, i) => legIds(m).slice(0, 2).map((id) => [id, winners[i] === 'home' ? { ga: 6, gb: 2 } : { ga: 2, gb: 6 }])));
    const t = { ...t0, scores };
    render(
      <MyTable
        schedule={buildSchedule(t)}
        training={t}
        names={names}
        playerId={first[0]}
        since={null}
        onScore={() => {}}
        onSolo={() => {}}
        canMatch={() => false}
        canSolo={() => false}
        viewer={captain}
        league={actions()}
      />,
    );
    expect(screen.getByText(/Remíza 2 : 2/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Potvrdit pořadí' })).toBeInTheDocument();
  });
});

describe('PenaltyShootout – menší přítomný tým (30. 11. 2026)', () => {
  it('po odchodu hosta (4 : 3 přítomní) píšou hosté 3 střelce', async () => {
    const user = userEvent.setup();
    // Los z 8 (4 : 4, 4 klíče), pak odešel host → srovnané týmy 4 : 3.
    const s8 = leagueTeams(H(8));
    const present = H(8).filter((p) => p !== s8.second[3]);
    const st: LeagueSetup = { ...setup, home: s8.first, guest: s8.second.filter((p) => p !== s8.second[3]), keys: 4, homeCaptain: s8.first[0], guestCaptain: s8.second[0] };
    const a = actions();
    render(<PenaltyShootout training={training({ attendees: present })} setup={st} side="guest" viewer={captain} names={names} actions={a} />);
    expect(screen.getAllByRole('combobox', { name: /^Střelec / })).toHaveLength(3);
    await user.click(screen.getByRole('button', { name: /Potvrdit/ }));
    expect(screen.getByText('Vyber 3 střelce.')).toBeInTheDocument();
  });
});
