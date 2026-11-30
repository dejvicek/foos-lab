import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../App';
import { memoryRepository } from '../../storage/memoryRepository';
import type { Lineup, Player, Training } from '../../domain/types';
import { leagueTeams, lineupKey } from '../../domain/league';
import { discView, next } from '../../test/wizard';
import { DEFAULT_CATALOG } from '../../test/fixtures';

const players = (n: number): Player[] =>
  Array.from({ length: n }, (_, i) => ({ id: `id${i + 1}`, name: `H${i + 1}`, order: i, archived: false }));

/** Nový trénink průvodcem: n přítomných; `stop` = zůstat na kroku Disciplíny, jinak zahájit. */
async function newTraining(n = 8, stop?: 'disc') {
  const user = userEvent.setup();
  const repo = memoryRepository({ players: players(n), trainings: [], catalog: DEFAULT_CATALOG });
  window.location.hash = '#/trainings';
  render(<App repo={repo} />);
  await user.click(await screen.findByRole('button', { name: 'Klubový trénink' }));
  for (let i = 1; i <= n; i++) await user.click(screen.getByRole('checkbox', { name: `H${i}` }));
  await next(user);
  if (stop) return { user, repo };
  while (screen.queryByRole('button', { name: /^Další:/ })) await next(user);
  await user.click(screen.getByRole('button', { name: 'Zahájit trénink' }));
  await screen.findByRole('table', { name: 'Rozpis tréninku' });
  return { user, repo };
}
const preview = () => screen.getByRole('list', { name: 'Náhled plánu' });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 5, 12, 0));
});
afterEach(() => vi.useRealTimers());

describe('konfigurovatelný trénink v UI', () => {
  it('nový trénink: délka, disciplíny, naplánovaný čas; kolo = jedna disciplína', async () => {
    const { user, repo } = await newTraining(8, 'disc');
    expect(screen.getByRole('heading', { name: 'Kdy, kde a disciplíny' })).toBeInTheDocument();
    expect(screen.getByText(/^Naplánováno \d:\d\d z 3:00$/)).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Řetězec' })).not.toBeChecked(); // volitelná (10. 11. 2026)
    expect(screen.queryByRole('checkbox', { name: 'Rozehrávka ze zadních tyčí' })).toBeNull();
    expect(screen.getByRole('checkbox', { name: 'Penalta z místa proti brankáři' })).toBeChecked();
    expect(screen.queryByRole('checkbox', { name: 'Penalta z místa (20 střel)' })).toBeNull();
    expect(screen.getByRole('checkbox', { name: 'Zeď' })).toBeChecked();
    // náhled plánu (Kolo po kole): kolo = jedna disciplína
    await discView(user, 'Kolo po kole');
    expect(within(preview()).getAllByRole('listitem')[0]).toHaveTextContent('1. koloPřihrávky na pětce');
    expect(screen.getByLabelText('Délka tréninku')).toHaveValue('180');
    expect(screen.queryByLabelText('Typ tréninku')).toBeNull();
    while (screen.queryByRole('button', { name: /^Další:/ })) await next(user);
    await user.click(screen.getByRole('button', { name: 'Zahájit trénink' }));
    expect(await screen.findByRole('button', { name: /^(Zapsat|Opravit|Zavřít): 1\. kolo, stůl 1$/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^(Zapsat|Opravit|Zavřít): 1\. kolo, stůl 1$/ }).closest('tr')).toHaveTextContent('Přihrávky na pětce');
    await vi.waitFor(() => expect(repo.snapshot().trainings[0]).toMatchObject({ format: 'custom', durationMin: 180 }));
  });

  it('odškrtnutí disciplíny a +/− mění plán a čas', async () => {
    const { user } = await newTraining(8, 'disc');
    await discView(user, 'Kolo po kole');
    expect(preview()).toHaveTextContent('Zápasy 1–2');
    await discView(user, 'Plán disciplín');
    await user.click(screen.getByRole('checkbox', { name: 'Simulace ligy – zkrácená' }));
    await discView(user, 'Kolo po kole');
    expect(preview()).not.toHaveTextContent('Zápasy 1–2');
    const rows = within(preview()).getAllByRole('listitem').length;
    await discView(user, 'Plán disciplín');
    const before = screen.getByText(/^Naplánováno/).textContent;
    const count = () => Number(screen.getByRole('status', { name: 'Počet kol: Zeď' }).textContent!.replace('×', ''));
    const n = count();
    await user.click(screen.getByRole('button', { name: 'Přidat kolo: Zeď' }));
    expect(screen.getByText(/^Naplánováno/).textContent).not.toBe(before);
    expect(count()).toBe(n + 2); // Zeď po dvou kolech (obě strany)
    await discView(user, 'Kolo po kole');
    expect(within(preview()).getAllByRole('listitem').length).toBe(rows + 2); // náhled se přepočítá
  });

  it('zápis výsledku zamkne kola; nastavení běžícího tréninku jde otevřít (uložení přegeneruje rozpis)', async () => {
    const { user, repo } = await newTraining(8);
    await user.click(screen.getByRole('button', { name: /^(Zapsat|Opravit|Zavřít): 6\. kolo, stůl 1$/ }));
    const card = screen.getAllByRole('group').find((g) => g.getAttribute('aria-label')?.startsWith('6. kolo, stůl 1'))!;
    fireEvent.click(within(card).getByRole('button', { name: '6. kolo, stůl 1: góly vlevo 6' }));
    await vi.waitFor(() => expect(repo.snapshot().trainings[0].lockedRounds).toHaveLength(6));
    expect(screen.getByRole('button', { name: 'Upravit nastavení' })).toBeInTheDocument();
  });

  /** Kolo zápasů a simulace ligy: los a sestavy fáze 1–2 potvrzené (místo zápisu kapitánů). */
  const leagueApp = () => {
    const ps = players(8);
    const { first, second } = leagueTeams(ps.map((p) => p.id));
    const conf = (keys: string[]): Lineup => ({ keys, confirmedAt: 1, by: 'x' });
    const t: Training = {
      id: 'lt', date: '2026-11-05', startTime: '12:00', mode: 'team', tables: 2, attendees: ps.map((p) => p.id), scores: {}, soloResults: {},
      simSplit: 'performance', simTeams: null, format: 'custom', durationMin: 80, plan: { normal: 1, simShort: 1 }, lockedRounds: [],
      league: { length: 'short', home: first, guest: second, homeCaptain: first[0], guestCaptain: second[0], at: 1 },
      lineups: { [lineupKey('1-2', 'guest')]: conf(second.slice(0, 4)), [lineupKey('1-2', 'home')]: conf(first.slice(0, 4)) },
    };
    const repo = memoryRepository({ players: ps, trainings: [t], catalog: DEFAULT_CATALOG });
    window.location.hash = '#/trainings/lt';
    render(<App repo={repo} />);
    return { user: userEvent.setup(), repo };
  };

  it('první výsledek simulace ligy zamkne kola před ní jedním uložením; kolo ligy bez řádků, týmy simulace se nezamykají (jsou v losu)', async () => {
    const { user, repo } = leagueApp();
    await user.click(await screen.findByRole('button', { name: /^(Zapsat|Opravit|Zavřít): Zápasy 1–2, stůl 1$/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Zápasy 1–2, stůl 1, leg 1: góly vlevo 2' }));
    await vi.waitFor(() => {
      const t = repo.snapshot().trainings[0];
      expect(Object.keys(t.scores).some((k) => k.startsWith('sim|1|1|'))).toBe(true);
      expect(t.lockedRounds.map((l) => l.discipline)).toEqual(['normal', 'simShort']);
    });
    const t = repo.snapshot().trainings[0];
    expect(t.lockedRounds[1].rows).toEqual([]);
    expect(t.simTeams).toBeNull();
  });

  it('simulace ligy se zapisuje po legech: BO3 do 6, předvyplnění vítěze, další leg', async () => {
    const { user, repo } = leagueApp();
    await user.click(await screen.findByRole('button', { name: /^(Zapsat|Opravit|Zavřít): Zápasy 1–2, stůl 1$/ }));
    expect(screen.getByRole('button', { name: 'Zápasy 1–2, stůl 1, leg 1: góly vlevo 6' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Zápasy 1–2, stůl 1, leg 1: góly vpravo 4' }));
    await vi.waitFor(() => {
      const t = repo.snapshot().trainings[0];
      const id = Object.keys(t.scores).find((k) => k.startsWith('sim|1|1|'))!;
      expect(t.scores[id]).toMatchObject({ ga: 6, gb: 4 });
    });
    expect(await screen.findByRole('button', { name: 'Zápasy 1–2, stůl 1, leg 2: góly vlevo 6' })).toBeInTheDocument();
  });

  it('simulace BO5 do 5 zvolená v průvodci: uloží se do tréninku jako formát simShort', async () => {
    const { user, repo } = await newTraining(8, 'disc');
    const pick = screen.getByRole('combobox', { name: 'Formát zápasu: Simulace ligy – zkrácená' });
    expect(pick).toHaveValue('3');
    await user.selectOptions(pick, '5');
    while (screen.queryByRole('button', { name: /^Další:/ })) await next(user);
    await user.click(screen.getByRole('button', { name: 'Zahájit trénink' }));
    await screen.findByRole('table', { name: 'Rozpis tréninku' });
    expect(repo.snapshot().trainings[0].matchFormats?.simShort).toEqual({ bestOf: 5, legTo: 5, finalWinBy2: true, cap: 8 });
  });

  it('průvodce nabízí simulaci ligy zkrácenou a úplnou, ne starou simulaci ligového kola ani 2ball a 4 na 4', async () => {
    await newTraining(8, 'disc');
    expect(screen.getByRole('checkbox', { name: 'Simulace ligy – zkrácená' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Simulace ligy – úplná' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Simulace ligového kola' })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: '2ball' })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: '4 na 4' })).toBeNull();
    expect(screen.queryByText('Úplná simulace potřebuje 8 hráčů, hraje se zkrácená.')).toBeNull();
  });

  it('úplná simulace se 7 přítomnými: jde zvolit, průvodce upozorní, že se hraje zkrácená', async () => {
    const { user } = await newTraining(7, 'disc');
    const full = screen.getByRole('checkbox', { name: 'Simulace ligy – úplná' });
    expect(full).toBeEnabled();
    await user.click(full);
    expect(screen.getByText('Úplná simulace potřebuje 8 hráčů, hraje se zkrácená.')).toBeInTheDocument();
  });

  it('klubový trénink aspoň pro 4 hráče (12. 11. 2026): s méně dál nejde; při 4 je simulace', async () => {
    const user = userEvent.setup();
    const repo = memoryRepository({ players: players(4), trainings: [], catalog: DEFAULT_CATALOG });
    window.location.hash = '#/trainings';
    render(<App repo={repo} />);
    await user.click(await screen.findByRole('button', { name: 'Klubový trénink' }));
    await user.click(screen.getByRole('checkbox', { name: 'H1' }));
    await user.click(screen.getByRole('checkbox', { name: 'H2' }));
    expect(screen.getByText(/Ještě chybí 2 hráči do minima 4/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Další:/ })).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: 'H3' }));
    await user.click(screen.getByRole('checkbox', { name: 'H4' }));
    expect(screen.queryByText(/Ještě chybí/)).toBeNull();
    await next(user);
    expect(screen.getByRole('checkbox', { name: 'Simulace ligy – zkrácená' })).toBeChecked();
    await discView(user, 'Kolo po kole');
    expect(preview()).toHaveTextContent('Zápas 1');
  });
});
