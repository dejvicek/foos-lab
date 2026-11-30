import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { LeagueLineup, LeagueStatus, type LeagueActions } from './LeagueLineup';
import { MyTable } from './MyTable';
import { leaguePhases, leagueTeams, lineupKey } from '../../domain/league';
import { buildSchedule } from '../../domain/schedule';
import type { LeagueSetup, Lineup, Training } from '../../domain/types';
import { H } from '../../test/fixtures';

const { first, second } = leagueTeams(H(10));
const setup: LeagueSetup = { length: 'short', home: first, guest: second, homeCaptain: first[0], guestCaptain: second[0], at: 1 };
const conf = (l: Lineup): Lineup => ({ ...l, confirmedAt: 1, by: 'x' });
const SURNAMES = ['Hanžlík', 'Vocetka', 'Lavička', 'Bui', 'Vršecký', 'Vávra', 'Kysela', 'Kníže', 'Smutný', 'Skalický'];
const names = Object.fromEntries([...first, ...second].map((p, i) => [p, SURNAMES[i]]));
const [phase12, phase34] = leaguePhases('short', 4);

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

const actions = () => ({
  saveLineup: vi.fn(),
  tapPenalty: vi.fn(),
  undoPenalty: vi.fn(),
  setPenaltyFirst: vi.fn(),
}) satisfies LeagueActions;

describe('LeagueLineup – zápis kapitána', () => {
  it('kapitán hostů ve fázi 1–2 vybírá hráče na klíče 1–4 a potvrdí zápis', () => {
    render(<LeagueLineup training={training()} setup={setup} side="guest" phase={phase12} names={names} actions={actions()} />);
    for (const k of ['1', '2', '3', '4']) expect(screen.getByRole('combobox', { name: `Klíč ${k}` })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Potvrdit zápis' })).toBeInTheDocument();
  });

  it('kapitán domácích před potvrzením hostů jen čeká, bez formuláře', () => {
    // nepotvrzený koncept hostů se nikdy nezobrazí (zápis naslepo)
    const t = training({ lineups: { [lineupKey('1-2', 'guest')]: { keys: second.slice(0, 4) } } });
    render(<LeagueLineup training={t} setup={setup} side="home" phase={phase12} names={names} actions={actions()} />);
    expect(screen.getByText('Čeká se na zápis hostů')).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByText(names[second[0]])).toBeNull();
  });

  it('domácí vidí potvrzenou sestavu hostů a potvrzením začne fázi', async () => {
    const user = userEvent.setup();
    const a = actions();
    const t = training({ lineups: { [lineupKey('1-2', 'guest')]: conf({ keys: second.slice(0, 4) }) } });
    render(<LeagueLineup training={t} setup={setup} side="home" phase={phase12} names={names} actions={a} />);
    const locked = screen.getByRole('region', { name: 'Sestava hostů' });
    for (const p of second.slice(0, 4)) expect(locked).toHaveTextContent(names[p]);
    for (const [i, k] of ['A', 'B', 'C', 'D'].entries()) await user.selectOptions(screen.getByRole('combobox', { name: `Klíč ${k}` }), first[i]);
    await user.click(screen.getByRole('button', { name: 'Potvrdit a začít fázi' }));
    expect(a.saveLineup).toHaveBeenCalledWith('l', '1-2', 'home', expect.objectContaining({ keys: first.slice(0, 4) }), true);
  });

  it('hráč za dva klíče: „Kysela už hrál za jiný klíč.“ a nic se neuloží', async () => {
    const user = userEvent.setup();
    const a = actions();
    render(<LeagueLineup training={training()} setup={setup} side="guest" phase={phase12} names={names} actions={a} />);
    const kysela = second.find((p) => names[p] === 'Kysela')!;
    const others = second.filter((p) => p !== kysela);
    await user.selectOptions(screen.getByRole('combobox', { name: 'Klíč 1' }), kysela);
    await user.selectOptions(screen.getByRole('combobox', { name: 'Klíč 2' }), kysela);
    await user.selectOptions(screen.getByRole('combobox', { name: 'Klíč 3' }), others[0]);
    await user.selectOptions(screen.getByRole('combobox', { name: 'Klíč 4' }), others[1]);
    await user.click(screen.getByRole('button', { name: 'Potvrdit zápis' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Kysela už hrál za jiný klíč.');
    expect(a.saveLineup).not.toHaveBeenCalled();
  });

  it('neúplný zápis: „Obsaď všechny klíče a zápasy.“', async () => {
    const user = userEvent.setup();
    const a = actions();
    render(<LeagueLineup training={training()} setup={setup} side="guest" phase={phase12} names={names} actions={a} />);
    await user.click(screen.getByRole('button', { name: 'Potvrdit zápis' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Obsaď všechny klíče a zápasy.');
    expect(a.saveLineup).not.toHaveBeenCalled();
  });

  it('fáze s volbou: domácí volí disciplínu, hosté čekají na volbu', async () => {
    const user = userEvent.setup();
    const a = actions();
    const lineups = { [lineupKey('1-2', 'guest')]: conf({ keys: second.slice(0, 4) }), [lineupKey('1-2', 'home')]: conf({ keys: first.slice(0, 4) }) };
    const { unmount } = render(<LeagueLineup training={training({ lineups })} setup={setup} side="guest" phase={phase34} names={names} actions={a} />);
    expect(screen.getByText('Čeká se na volbu domácích')).toBeInTheDocument();
    unmount();
    render(<LeagueLineup training={training({ lineups })} setup={setup} side="home" phase={phase34} names={names} actions={a} />);
    await user.click(screen.getByRole('button', { name: /Goalie War/ }));
    await user.click(screen.getByRole('button', { name: 'Potvrdit volbu' }));
    expect(a.saveLineup).toHaveBeenCalledWith('l', '3-4', 'home', expect.objectContaining({ choice: 'goalieWar' }), false);
  });

  it('klíče další fáze jsou předvyplněné z minulé (úplná liga)', () => {
    const full: LeagueSetup = { ...setup, length: 'full' };
    const lineups = {
      [lineupKey('1-2', 'guest')]: conf({ keys: second.slice(0, 4) }),
      [lineupKey('1-2', 'home')]: conf({ keys: first.slice(0, 4) }),
      [lineupKey('3-4', 'home')]: conf({ choice: 'singles', picks: { 3: [first[0]], 4: [first[1]] } }),
      [lineupKey('3-4', 'guest')]: conf({ picks: { 3: [second[0]], 4: [second[1]] } }),
      [lineupKey('5', 'home')]: conf({ choice: 'twoBall', picks: { 5: [first[0], first[1]] } }),
      [lineupKey('5', 'guest')]: conf({ picks: { 5: [second[0], second[1]] } }),
    };
    const p67 = leaguePhases('full', 4).find((p) => p.id === '6-7')!;
    render(<LeagueLineup training={training({ league: full, lineups })} setup={full} side="guest" phase={p67} names={names} actions={actions()} />);
    expect(screen.getByRole('combobox', { name: 'Klíč 2' })).toHaveValue(second[1]);
    expect(screen.getByText(/Náhradník/)).toHaveTextContent(names[second[4]]);
  });
});

describe('LeagueLineup – organizátor / admin píše za kapitána (30. 11. 2026)', () => {
  const org = 'org';
  it('za hosty: „Zápis za hosty (kapitán Vávra)“ místo „Tvůj zápis“; kapitán má dál „Tvůj zápis“', () => {
    const { unmount } = render(<LeagueLineup training={training()} setup={setup} side="guest" phase={phase12} names={names} actions={actions()} viewerId={org} />);
    expect(screen.getByText('Zápis za hosty (kapitán Vávra) · hosté píšou první')).toBeInTheDocument();
    expect(screen.queryByText(/Tvůj zápis/)).toBeNull();
    unmount();
    render(<LeagueLineup training={training()} setup={setup} side="guest" phase={phase12} names={names} actions={actions()} viewerId={second[0]} />);
    expect(screen.getByText('Tvůj zápis · hosté píšou první')).toBeInTheDocument();
  });

  it('za domácí po hostech: „Zápis za domácí (kapitán Hanžlík) · hosté potvrdili“, ne „teď ty“', () => {
    const t = training({ lineups: { [lineupKey('1-2', 'guest')]: conf({ keys: second.slice(0, 4) }) } });
    render(<LeagueLineup training={t} setup={setup} side="home" phase={phase12} names={names} actions={actions()} viewerId={org} />);
    expect(screen.getByText('Zápis za domácí (kapitán Hanžlík) · hosté potvrdili')).toBeInTheDocument();
    expect(screen.queryByText(/teď ty/)).toBeNull();
  });

  it('volba disciplíny za domácí: „volba za domácí (kapitán Hanžlík)“, ne „ty volíš“', () => {
    const lineups = { [lineupKey('1-2', 'guest')]: conf({ keys: second.slice(0, 4) }), [lineupKey('1-2', 'home')]: conf({ keys: first.slice(0, 4) }) };
    render(<LeagueLineup training={training({ lineups })} setup={setup} side="home" phase={phase34} names={names} actions={actions()} viewerId={org} />);
    expect(screen.getByText('Zápas 4 · volba za domácí (kapitán Hanžlík), hosté pak píšou')).toBeInTheDocument();
    expect(screen.queryByText(/ty volíš/)).toBeNull();
  });

  it('potvrzená sestava: „Sestava hostů“ místo „Tvoje sestava“; kapitán „Tvoje sestava“', () => {
    const t = training({ lineups: { [lineupKey('1-2', 'guest')]: conf({ keys: second.slice(0, 4) }) } });
    const { unmount } = render(<LeagueLineup training={t} setup={setup} side="guest" phase={phase12} names={names} actions={actions()} viewerId={org} />);
    expect(screen.getByRole('region', { name: 'Sestava hostů' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Tvoje sestava' })).toBeNull();
    unmount();
    render(<LeagueLineup training={t} setup={setup} side="guest" phase={phase12} names={names} actions={actions()} viewerId={second[0]} />);
    expect(screen.getByRole('region', { name: 'Tvoje sestava' })).toBeInTheDocument();
  });

  it('Moje hry: admin, který hraje za hosty a není kapitán, má proužek „● Zápis za hosty (kapitán Vávra)“', () => {
    const me = second[3];
    render(
      <MyTable
        schedule={buildSchedule(training())}
        training={training()}
        names={names}
        playerId={me}
        since={null}
        onScore={() => {}}
        onSolo={() => {}}
        canMatch={() => false}
        canSolo={() => false}
        viewer={{ playerId: me, isAdmin: true }}
        league={actions()}
      />,
    );
    expect(screen.getByText('● Zápis za hosty (kapitán Vávra)')).toBeInTheDocument();
    expect(screen.queryByText(/Tvůj zápis/)).toBeNull();
  });
});

describe('LeagueStatus – ostatní hráči', () => {
  it('„Píše se zápis“ a kdo už potvrdil', () => {
    const t = training({ lineups: { [lineupKey('1-2', 'guest')]: conf({ keys: second.slice(0, 4) }) } });
    render(<LeagueStatus training={t} setup={setup} phase={phase12} names={names} />);
    expect(screen.getByText('Píše se zápis')).toBeInTheDocument();
    const guests = screen.getByText(/^Hosté/).closest('div')!;
    expect(within(guests).getByText('✓ potvrzeno')).toBeInTheDocument();
    const home = screen.getByText(/^Domácí/).closest('div')!;
    expect(within(home).queryByText('✓ potvrzeno')).toBeNull();
  });
});

describe('Moje hry – fáze simulace ligy', () => {
  const props = (t: Training, me: string) => ({
    schedule: buildSchedule(t),
    training: t,
    names,
    playerId: me,
    since: null,
    onScore() {},
    onSolo() {},
    canMatch: () => false,
    canSolo: () => false,
    viewer: { playerId: me, isAdmin: false },
    league: actions(),
  });

  it('ne-kapitán vidí „Píše se zápis“ a žádné Připraven', () => {
    const t = training({ lineups: { [lineupKey('1-2', 'guest')]: conf({ keys: second.slice(0, 4) }) } });
    render(<MyTable {...props(t, second[3])} />);
    expect(screen.getByText('Píše se zápis')).toBeInTheDocument();
    expect(screen.getByText('✓ potvrzeno')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Připraven/ })).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('kapitán hostů má v Moje hry formulář zápisu', () => {
    render(<MyTable {...props(training(), second[0])} />);
    expect(screen.getByRole('combobox', { name: 'Klíč 1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Potvrdit zápis' })).toBeInTheDocument();
  });
});

describe('čekání na zápis', () => {
  it('utkání za nepotvrzenou fází: „Čeká se na zápis“', async () => {
    const { waitText } = await import('./Timing');
    expect(waitText({ id: 'x', table: null, activeAt: null, state: 'queued', waitingFor: 'lineup' })).toBe('Čeká se na zápis');
  });
});

describe('hlavička fáze ligy bez sestav', () => {
  it('neříká „Toto kolo nehraješ.“, dokud nejsou sestavy potvrzené', () => {
    render(
      <MyTable
        schedule={buildSchedule(training())}
        training={training()}
        names={names}
        playerId={second[3]}
        since={null}
        onScore={() => {}}
        onSolo={() => {}}
        canMatch={() => false}
        canSolo={() => false}
      />,
    );
    expect(screen.queryByText('Toto kolo nehraješ.')).toBeNull();
    expect(screen.getByText('Píše se zápis')).toBeInTheDocument();
  });
});
