import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../App';
import { memoryRepository } from '../../storage/memoryRepository';
import type { LeagueSetup, Mode, Player, TableCount, Training } from '../../domain/types';
import { leagueTeams, lineupKey } from '../../domain/league';
import type { Viewer } from '../../domain/my';
import { LeaguePanel } from './LeaguePanel';
import { openSettings, openTeams, saveSettings } from '../../test/wizard';
import { buildSchedule } from '../../domain/schedule';
import { queueOf, TRAINING_ITEM } from '../../domain/queue';

const players = (n: number): Player[] =>
  Array.from({ length: n }, (_, i) => ({ id: `id${i + 1}`, name: `H${i + 1}`, order: i, archived: false }));
const training = (n: number, mode: Mode, tables: TableCount): Training => ({
  id: 't1', date: '2026-10-31', startTime: '18:00', mode, tables,
  attendees: players(n).map((p) => p.id), scores: {}, soloResults: {}, simSplit: 'order', simTeams: null, format: 'classic', durationMin: 180, plan: {}, lockedRounds: [],
});
// Tužka je u každého stolu (19. 11. 2026); řádek kola = řádek s tužkou stolu 1.
const rowOf = (label: string) => screen.getAllByRole('button', { name: new RegExp(`^(Zapsat|Opravit|Zavřít): ${label}, stůl \\d+$`) })[0].closest('tr')!;

afterEach(() => vi.useRealTimers());

describe('tabulka tréninku', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 5, 12, 0)); // jiný den než trénink
    window.location.hash = '#/trainings/t1';
  });

  it('skutečné časy, rozbalení kola a zápis skóre', async () => {
    const user = userEvent.setup();
    const repo = memoryRepository({ players: players(8), trainings: [training(8, 'team', 4)] });
    render(<App repo={repo} />);
    await screen.findByRole('table', { name: 'Rozpis tréninku' });
    expect(within(rowOf('1. kolo')).getByText('19:00')).toBeInTheDocument();
    expect(within(rowOf('1. kolo')).getByRole('group', { name: 'H1 + H2 vs H3 + H4' })).toBeInTheDocument();

    // tužka u stolu (19. 11. 2026): nic není rozbalené samo
    expect(screen.queryByLabelText('Rozehrání s počítáním, stůl 1: H1')).toBeNull();

    await user.click(screen.getByRole('button', { name: /^(Zapsat|Opravit|Zavřít): 1. kolo, stůl 1$/ }));
    const cell = screen.getByRole('group', { name: '1. kolo, stůl 1' });
    // admin / organizátor utkání nezahajuje ani nepotvrzuje (18. 11. 2026): zapíše celkový výsledek
    expect(within(cell).queryByRole('button', { name: 'Zahájit' })).toBeNull();
    expect(within(cell).queryByRole('button', { name: /^Potvrdit/ })).toBeNull();
    await user.click(within(cell).getByRole('button', { name: '1. kolo, stůl 1: góly vlevo 6' }));
    await user.click(within(cell).getByRole('button', { name: '1. kolo, stůl 1: góly vpravo 2' }));
    expect(within(rowOf('1. kolo')).getByRole('group', { name: 'H1 + H2 vs H3 + H4 6:2' })).toBeInTheDocument();
    const first = within(screen.getByRole('table', { name: 'Souhrn tréninku' })).getAllByRole('row')[1];
    expect(first).toHaveTextContent('H1');
    expect(first).toHaveTextContent('+4');
    await vi.waitFor(() => expect(repo.snapshot().trainings[0].scores['league|1|1|id1+id2vid3+id4']).toEqual({ ga: 6, gb: 2 }));
  });

  it('zápis stanoviště: rotace 2, stůl 1 = H3 na pětce; nad max se nepřijme', async () => {
    const user = userEvent.setup();
    const repo = memoryRepository({ players: players(8), trainings: [training(8, 'team', 4)] });
    render(<App repo={repo} />);
    await screen.findByRole('table', { name: 'Rozpis tréninku' });
    await user.click(screen.getByRole('button', { name: /^(Zapsat|Opravit|Zavřít): Stanoviště, rotace 2, stůl 1$/ }));
    const input = screen.getByLabelText('Stanoviště, rotace 2, stůl 1: H3');
    await user.type(input, '3');
    await vi.waitFor(() => expect(repo.snapshot().trainings[0].soloResults).toEqual({ id3: { fiveBarControl: 3 } }));
    await user.clear(input);
    await user.type(input, '21'); // 20 sérií (11. 11. 2026)
    expect(input).toHaveValue(2);
    expect(rowOf('Stanoviště, rotace 2')).toHaveTextContent('zapsáno 1 z 8');
  });

  it('změna začátku posune časy', async () => {
    const user = userEvent.setup();
    render(<App repo={memoryRepository({ players: players(8), trainings: [training(8, 'team', 4)] })} />);
    await screen.findByRole('table', { name: 'Rozpis tréninku' });
    await openSettings(user, 'Kdy a kde');
    fireEvent.change(screen.getByLabelText('Začátek'), { target: { value: '17:30' } });
    await saveSettings(user);
    expect(within(rowOf('1. kolo')).getByText('18:30')).toBeInTheDocument();
  });

  it('tlačítko na vymazání všech skóre už není (2. 11. 2026)', async () => {
    const t = { ...training(8, 'team', 4), scores: { 'league|1|1|id1+id2vid3+id4': { ga: 6, gb: 2 } } };
    render(<App repo={memoryRepository({ players: players(8), trainings: [t] })} />);
    await screen.findByRole('table', { name: 'Rozpis tréninku' });
    expect(screen.queryByRole('button', { name: /Vymazat všechna skóre/ })).toBeNull();
  });

  it('po změně typu tréninku se otevřený zápis zavře (klíč řádku je pozice)', async () => {
    const user = userEvent.setup();
    render(<App repo={memoryRepository({ players: players(8), trainings: [training(8, 'team', 4)] })} />);
    await screen.findByRole('table', { name: 'Rozpis tréninku' });
    await user.click(screen.getByRole('button', { name: /^(Zapsat|Opravit|Zavřít): 2. kolo, stůl 1$/ }));
    await openSettings(user, 'Kdy a kde');
    await user.selectOptions(screen.getByLabelText('Typ tréninku'), 'single');
    await saveSettings(user);
    expect(screen.queryByRole('group', { name: /stůl 1$/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: /^(Zapsat|Opravit|Zavřít): Rozehrání: rozehrávka z dvojky, stůl 1$/ }));
    expect(screen.getByLabelText('Rozehrání: rozehrávka z dvojky, stůl 1: H1')).toBeInTheDocument();
  });

  it('Zeď: v kole 3 hraje zeď levá strana, v kole 4 pravá', async () => {
    const user = userEvent.setup();
    render(<App repo={memoryRepository({ players: players(8), trainings: [training(8, 'team', 4)] })} />);
    await screen.findByRole('table', { name: 'Rozpis tréninku' });
    await user.click(screen.getByRole('button', { name: /^(Zapsat|Opravit|Zavřít): 3. kolo, stůl 1$/ }));
    const c3 = screen.getByRole('group', { name: '3. kolo, stůl 1' });
    const sides3 = c3.querySelectorAll('.pick-a, .pick-b');
    expect(sides3[0]).toHaveTextContent('Zeď');
    expect(sides3[1]).not.toHaveTextContent('Zeď'); // „Láme zeď“ se od 20. 11. 2026 neukazuje
    await user.click(screen.getByRole('button', { name: /^(Zapsat|Opravit|Zavřít): 4. kolo, stůl 1$/ }));
    const sides4 = screen.getByRole('group', { name: '4. kolo, stůl 1' }).querySelectorAll('.pick-a, .pick-b');
    expect(sides4[0]).not.toHaveTextContent('Zeď');
    expect(sides4[1]).toHaveTextContent('Zeď');
  });

  it('start 0:3: zapisuje se stav na stole, uloží se odehrané góly', async () => {
    const user = userEvent.setup();
    const repo = memoryRepository({ players: players(8), trainings: [training(8, 'team', 4)] });
    render(<App repo={repo} />);
    await screen.findByRole('table', { name: 'Rozpis tréninku' });
    await user.click(screen.getByRole('button', { name: /^(Zapsat|Opravit|Zavřít): 5. kolo, stůl 1$/ }));
    const card = screen.getByRole('group', { name: '5. kolo, stůl 1' });
    expect(card).not.toHaveTextContent('začíná'); // kdo začíná s kolika, je vidět ze skóre (20. 11. 2026)
    // méně než start 3 nejde kliknout
    expect(within(card).getByRole('button', { name: '5. kolo, stůl 1: góly vpravo 2' })).toBeDisabled();
    await user.click(within(card).getByRole('button', { name: '5. kolo, stůl 1: góly vlevo 6' }));
    await user.click(within(card).getByRole('button', { name: '5. kolo, stůl 1: góly vpravo 4' }));
    expect(card).toHaveTextContent('odehráno 6 : 1');
    const id = repo.snapshot().trainings[0].attendees;
    await vi.waitFor(() => {
      const sc = Object.entries(repo.snapshot().trainings[0].scores).find(([k]) => k.startsWith('league|5|1|'));
      expect(sc?.[1]).toEqual({ ga: 6, gb: 1 });
    });
    expect(id).toHaveLength(8);
  });

  it('ztráty jen v Dani za ztrátu (18. 11. 2026), jinde ne ani u stolu s rozhodčím', async () => {
    const user = userEvent.setup();
    render(<App repo={memoryRepository({ players: players(9), trainings: [training(9, 'team', 4)] })} />);
    await screen.findByRole('table', { name: 'Rozpis tréninku' });
    await user.click(screen.getByRole('button', { name: /^(Zapsat|Opravit|Zavřít): 1. kolo, stůl 1$/ }));
    const t1 = screen.getByRole('group', { name: '1. kolo, stůl 1' });
    expect(within(t1).queryByLabelText('1. kolo, stůl 1: ztráty vlevo')).toBeNull();
    expect(t1).toHaveTextContent('Rozhodčí: H9');
    expect(t1).not.toHaveTextContent('čárkuje ztráty');
    // tužka otevře jen jeden stůl (19. 11. 2026)
    expect(screen.queryByRole('group', { name: '1. kolo, stůl 2' })).toBeNull();
    await user.click(screen.getByRole('button', { name: /^(Zapsat|Opravit|Zavřít): 1. kolo, stůl 2$/ }));
    expect(screen.queryByRole('group', { name: '1. kolo, stůl 1' })).toBeNull();
    const t2 = screen.getByRole('group', { name: '1. kolo, stůl 2' });
    expect(within(t2).queryByLabelText('1. kolo, stůl 2: ztráty vlevo')).toBeNull();
    expect(t2).not.toHaveTextContent('ztráty');
    await user.click(screen.getByRole('button', { name: /^(Zapsat|Opravit|Zavřít): 2. kolo, stůl 1$/ }));
    const d = screen.getByRole('group', { name: '2. kolo, stůl 1' });
    expect(within(d).getByLabelText('2. kolo, stůl 1: ztráty vlevo')).toBeInTheDocument();
    expect(d).toHaveTextContent('Daň za ztrátu: ztráta se hned počítá jako gól soupeře.');
  });

  it('týmy simulace: výchozí podle výkonu, zamknou se prvním výsledkem simulace', async () => {
    const user = userEvent.setup();
    const t = { ...training(8, 'team', 4), simSplit: 'performance' as const };
    const repo = memoryRepository({ players: players(8), trainings: [t] });
    render(<App repo={repo} />);
    await screen.findByRole('table', { name: 'Rozpis tréninku' });
    expect(screen.getByText('Tým A: H1, H4, H5, H8. Tým B: H2, H3, H6, H7.')).toBeInTheDocument();
    await openTeams(user);
    expect(screen.getByRole('radio', { name: 'Vyrovnaně podle výkonu v tréninku' })).toBeChecked();

    await user.click(screen.getByRole('button', { name: /^(Zapsat|Opravit|Zavřít): 1\. vlna, stůl 1$/ }));
    const sim = screen.getByRole('group', { name: '1. vlna, stůl 1' });
    await user.click(within(sim).getByRole('button', { name: '1. vlna, stůl 1: góly vlevo 2' }));
    await vi.waitFor(() => expect(repo.snapshot().trainings[0].simTeams).toEqual({ A: ['id1', 'id4', 'id5', 'id8'], B: ['id2', 'id3', 'id6', 'id7'] }));
    expect(screen.queryByText('Týmy pro simulaci', { selector: 'strong' })).toBeNull(); // simulace začala → týmy zamčené

    // výsledek ve scénářové lize už týmy nepřehází
    await user.click(screen.getByRole('button', { name: /^(Zapsat|Opravit|Zavřít): 1. kolo, stůl 2$/ }));
    await user.click(screen.getByRole('button', { name: '1. kolo, stůl 2: góly vlevo 0' }));
    await user.click(screen.getByRole('button', { name: '1. kolo, stůl 2: góly vpravo 6' }));
    expect(screen.getByText('Tým A: H1, H4, H5, H8. Tým B: H2, H3, H6, H7.')).toBeInTheDocument();
  });

  it('panel vždy ukáže oba týmy a dvě možnosti; vyrovnaně podle výkonu je pevné (bez úprav a bez Náhodně)', async () => {
    const user = userEvent.setup();
    render(<App repo={memoryRepository({ players: players(8), trainings: [{ ...training(8, 'team', 4), simSplit: 'performance' as const }] })} />);
    await screen.findByRole('table', { name: 'Rozpis tréninku' });
    // panel je v rozpisu u sekce Simulace ligového kola
    expect(screen.getByText('Týmy pro simulaci', { selector: 'strong' }).closest('tr')).toHaveClass('sim-setup-row');
    expect(screen.getByText('Týmy pro simulaci', { selector: 'strong' }).closest('tr')!.previousElementSibling).toHaveTextContent('Simulace ligového kola');
    await openTeams(user);
    const options = within(screen.getByRole('radiogroup', { name: 'Týmy pro simulaci' })).getAllByRole('radio');
    expect(options.map((o) => o.getAttribute('aria-label') ?? o.closest('label')?.textContent)).toEqual(['Vyrovnaně podle výkonu v tréninku', 'Ručně']);
    const a = screen.getByRole('list', { name: 'Tým A' });
    const b = screen.getByRole('list', { name: 'Tým B' });
    expect(within(a).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['1.H1', '2.H4', '3.H5', '4.H8']);
    expect(within(b).getAllByRole('listitem')).toHaveLength(4);
    expect(screen.queryByRole('button', { name: /Přesunout H1/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Náhodně' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Náhodné pořadí' })).toBeNull();
  });

  it('ruční týmy: převezmou se zobrazené a jde přesouvat hráče', async () => {
    const user = userEvent.setup();
    const repo = memoryRepository({ players: players(8), trainings: [{ ...training(8, 'team', 4), simSplit: 'performance' as const }] });
    render(<App repo={repo} />);
    await screen.findByRole('table', { name: 'Rozpis tréninku' });
    await openTeams(user);
    await user.click(screen.getByRole('radio', { name: 'Ručně' }));
    // ruční sestavení začne od týmů, které byly v rozpisu
    expect(screen.getByRole('button', { name: 'Přesunout H1 do týmu B' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Přesunout H1 do týmu B' }));
    await user.click(screen.getByRole('button', { name: 'Posunout H1 v týmu nahoru' }));
    expect(screen.getByText('Tým A: H4, H5, H8. Tým B: H2, H3, H6, H1, H7.')).toBeInTheDocument();
    await vi.waitFor(() =>
      expect(repo.snapshot().trainings[0]).toMatchObject({ simSplit: 'manual', simTeams: { A: ['id4', 'id5', 'id8'] } }),
    );
  });

  it('nápověda je všude stejná a sbalená: jedna rozbalovací „Nápověda“ pod kartami', async () => {
    const user = userEvent.setup();
    render(<App repo={memoryRepository({ players: players(8), trainings: [training(8, 'team', 4)] })} />);
    await screen.findByRole('table', { name: 'Rozpis tréninku' });
    expect(screen.queryByText('Vysvětlivky: stanoviště, pravidla a scénáře')).toBeNull();

    await user.click(screen.getByRole('button', { name: /^(Zapsat|Opravit|Zavřít): Stanoviště, rotace 1, stůl 1$/ }));
    let entry = screen.getByRole('group', { name: 'Stanoviště, rotace 1, stůl 1' }).closest<HTMLElement>('.block-entry')!;
    let help = entry.querySelector<HTMLDetailsElement>('details.help')!;
    expect(help.open).toBe(false);
    expect(help.querySelector('summary')).toHaveTextContent('Nápověda ke stanovištím');
    expect(entry.querySelector('.entry-card .help-item')).toBeNull();
    expect([...help.querySelectorAll('.help-item h4')].map((h) => h.textContent)).toEqual([
      'Stůl 1: Udržení míče na pětce',
      'Stůl 2: Penalta z místa',
      'Stůl 3: Rozehrávka ze zadních tyčí',
    ]);
    expect(help).toHaveTextContent('Teprve po třetím zastavení smí přihrát na trojku');

    await user.click(screen.getByRole('button', { name: /^(Zapsat|Opravit|Zavřít): 1. kolo, stůl 1$/ }));
    entry = screen.getByRole('group', { name: '1. kolo, stůl 1' }).closest<HTMLElement>('.block-entry')!;
    help = entry.querySelector<HTMLDetailsElement>('details.help')!;
    expect(help.open).toBe(false);
    // obecná pravidla u kola nejsou (27. 11. 2026), jsou na stránce Disciplíny
    expect(help.querySelector('summary')).toHaveTextContent(/^Nápověda: Normální leg$/);
    expect([...help.querySelectorAll('.help-item h4')].map((h) => h.textContent)).toEqual(['Normální leg']);
    expect(entry.querySelectorAll('details')).toHaveLength(1);
  });

  it('jedničky n=5: v kole 1 počítá H5', async () => {
    render(<App repo={memoryRepository({ players: players(5), trainings: [training(5, 'single', 2)] })} />);
    await screen.findByRole('table', { name: 'Rozpis tréninku' });
    expect(rowOf('1. kolo')).toHaveTextContent('H5');
  });

  it('n=8, t=4: kolo 1 má volné stoly 3 a 4 – prázdné, bez „volný“ (19. 11. 2026)', async () => {
    render(<App repo={memoryRepository({ players: players(8), trainings: [training(8, 'team', 4)] })} />);
    await screen.findByRole('table', { name: 'Rozpis tréninku' });
    expect(within(rowOf('1. kolo')).queryByText('volný')).toBeNull();
    expect(rowOf('1. kolo').querySelectorAll('td.free')).toHaveLength(2);
    expect([...rowOf('1. kolo').querySelectorAll('td.free')].every((td) => td.textContent === '')).toBe(true);
  });
});

describe('tabulka tréninku – stav kol podle skutečnosti', () => {
  const T0 = new Date(2026, 9, 31, 18, 0).getTime();
  const at = (min: number) => T0 + min * 60_000;
  /** ID utkání kola (fronta z rozpisu). */
  const idsOf = (t: Training, label: string) =>
    queueOf(buildSchedule(t)).flatMap((e) => (e.kind === 'item' && e.label === label ? [e.id] : []));

  it('podle hodin se nic nezvýrazňuje – trénink nezačal', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 31, 19, 21));
    window.location.hash = '#/trainings/t1';
    render(<App repo={memoryRepository({ players: players(8), trainings: [training(8, 'team', 4)] })} />);
    await screen.findByRole('table', { name: 'Rozpis tréninku' });
    // osa s čísly kol je vidět i před začátkem (18. 11. 2026), všechno „bude se hrát“
    expect(rowOf('3. kolo')).toHaveClass('st-upcoming');
    expect(within(rowOf('3. kolo')).getByRole('img', { name: '7. kolo – bude se hrát' })).toHaveTextContent('7');
    expect(document.querySelector('tr.st-playing')).toBeNull();
  });

  it('odehraná kola, hrané kolo (rozbalené, s dohranými stoly) a kola, která přijdou', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(at(30));
    window.location.hash = '#/trainings/t1';
    const base = training(8, 'team', 4);
    const playTimes: Training['playTimes'] = { [TRAINING_ITEM]: { startedAt: at(0) } };
    for (const label of ['Rozehrání s počítáním', 'Stanoviště, rotace 1', 'Stanoviště, rotace 2', 'Stanoviště, rotace 3', 'Stanoviště, rotace 4', '1. kolo'])
      for (const id of idsOf(base, label)) playTimes[id] = { startedAt: at(1), endedAt: at(2) };
    const [a, b] = idsOf(base, '2. kolo');
    playTimes[a] = { startedAt: at(20), endedAt: at(26) };
    playTimes[b] = { startedAt: at(21) };
    render(<App repo={memoryRepository({ players: players(8), trainings: [{ ...base, playTimes }] })} />);
    await screen.findByRole('table', { name: 'Rozpis tréninku' });
    // běžící trénink: odehraná kola sbalená do jednoho řádku (18. 11. 2026)
    expect(screen.queryByRole('button', { name: /^(Zapsat|Opravit|Zavřít): 1\. kolo, stůl 1$/ })).toBeNull();
    const fold = screen.getByRole('button', { name: /^Odehráno 5 kol/ });
    await userEvent.setup().click(fold);
    expect(rowOf('1. kolo')).toHaveClass('st-done');
    expect(within(rowOf('1. kolo')).getByRole('img', { name: '5. kolo – odehráno' })).toHaveTextContent('✓');
    expect(rowOf('2. kolo')).toHaveClass('st-playing');
    expect(rowOf('3. kolo')).toHaveClass('st-upcoming');
    expect(screen.queryByRole('group', { name: '2. kolo, stůl 1' })).toBeNull(); // nic se nerozbalí samo (19. 11. 2026)
  });
});

it('otazník u názvu kola rozbalí nápovědu pod řádkem kola (19. 11. 2026)', async () => {
  const user = userEvent.setup();
  window.location.hash = '#/trainings/t1';
  render(<App repo={memoryRepository({ players: players(8), trainings: [training(8, 'team', 4)] })} />);
  await screen.findByRole('table', { name: 'Rozpis tréninku' });
  await user.click(screen.getByRole('button', { name: 'Nápověda: 1. kolo' }));
  const box = screen.getByRole('region', { name: 'Nápověda: 1. kolo' });
  expect(box.closest('tr')).toHaveClass('help-row');
  expect(box.closest('tr')!.previousElementSibling).toBe(rowOf('1. kolo'));
});

it('nápověda kola je tahák disciplíny, bez štítků „Trénuje“ (27. 11. 2026)', async () => {
  const user = userEvent.setup();
  const t = { ...training(8, 'team', 4), format: 'custom' as const, plan: { penaltyKeeper: 2 } };
  window.location.hash = '#/trainings/t1';
  render(<App repo={memoryRepository({ players: players(8), trainings: [t] })} />);
  await screen.findByRole('table', { name: 'Rozpis tréninku' });
  const r1 = screen.getByRole('button', { name: /^(Zapsat|Opravit|Zavřít): 1\. kolo, stůl 1$/ });
  if (r1.getAttribute('aria-expanded') !== 'true') await user.click(r1); // bývá rozbalené jako výchozí
  const help = document.querySelector<HTMLDetailsElement>('details.help')!;
  expect(help.querySelector('summary')).toHaveTextContent(/^Nápověda: Penalta z místa proti brankáři$/);
  expect(within(help).getByRole('list', { name: 'Tahák' })).toHaveTextContent('Nastav míč na trojce → 3 dotyky → střela z místa.');
  expect(within(help).queryByRole('list', { name: 'Trénuje' })).toBeNull();
});

describe('BO formát v klubovém tréninku (12. 11. 2026)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 5, 12, 0));
    window.location.hash = '#/trainings/t1';
  });

  it('BO3 do 5: legy po sobě, po rozhodnutí konec; souhrn počítá každý leg', async () => {
    const user = userEvent.setup();
    const t: Training = {
      ...training(4, 'team', 2), format: 'custom', plan: { normal: 1 }, disciplineMin: { normal: 8 }, breaks: [],
      matchFormats: { normal: { bestOf: 3, legTo: 5 } },
    };
    const repo = memoryRepository({ players: players(4), trainings: [t] });
    render(<App repo={repo} />);
    await screen.findByRole('table', { name: 'Rozpis tréninku' });
    // formát vedle délky kola, název bez něj (19. 11. 2026)
    expect(screen.getByText('Normální leg')).toBeInTheDocument();
    expect(screen.getByText('24 min · BO3 do 5')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^(Zapsat|Opravit|Zavřít): 1. kolo, stůl 1$/ }));
    const cell = () => screen.getByRole('group', { name: '1. kolo, stůl 1' });
    const legs = () => within(cell()).getByRole('group', { name: 'Legy: 1. kolo, stůl 1' });
    const pick = (name: string) => user.click(within(cell()).getByRole('button', { name: `1. kolo, stůl 1, ${name}` }));
    expect(legs()).toHaveTextContent('BO3 · 0:0');
    // do 5: šestka se nenabízí
    expect(within(cell()).queryByRole('button', { name: '1. kolo, stůl 1, leg 1: góly vlevo 6' })).toBeNull();
    await pick('leg 1: góly vpravo 3'); // předvyplní 5:3
    expect(legs()).toHaveTextContent('BO3 · 1:0');
    await pick('leg 2: góly vlevo 4');
    expect(legs()).toHaveTextContent('BO3 · 1:1');
    await pick('leg 3: góly vpravo 1');
    // zapsaný výsledek utkání ukončí → odehrané kolo se sbalí; rozbalit
    const fold = screen.queryByRole('button', { name: /^Odehráno/ });
    if (fold && fold.getAttribute('aria-expanded') !== 'true') await user.click(fold);
    // výsledková tabule: legy ve sloupcích po stranách (5 4 5 / 3 5 1), za čarou 2 / 1
    const board = within(rowOf('1. kolo')).getByRole('group', { name: /vs .* 2:1$/ });
    expect([...board.querySelectorAll('.mb-sc')].map((x) => x.textContent)).toEqual(['5452', '3511']);
    expect(board.querySelector('.mb-nm.win')).toBeInTheDocument();
    // dohraný zápas: rozbalí se další kolo; oprava předchozího legu po otevření
    if (!screen.queryByRole('group', { name: '1. kolo, stůl 1' })) await user.click(screen.getByRole('button', { name: /^(Zapsat|Opravit|Zavřít): 1. kolo, stůl 1$/ }));
    expect(legs()).toHaveTextContent('BO3 · 2:1 · konec');
    await user.click(within(legs()).getByRole('button', { name: /^Leg 1/ }));
    expect(within(cell()).getByRole('button', { name: '1. kolo, stůl 1, leg 1: góly vpravo 3' })).toHaveAttribute('aria-pressed', 'true');
    await vi.waitFor(() => {
      const sc = repo.snapshot().trainings[0].scores;
      const mine = Object.keys(sc).filter((k) => k.startsWith('league|1|1|')).sort();
      expect(mine).toHaveLength(3);
      expect(mine[1]).toMatch(/#2$/);
    });
  });
});

describe('Rozpis – simulace ligy (30. 11. 2026)', () => {
  const ps = players(8);
  const ids = ps.map((p) => p.id);
  const { first, second } = leagueTeams(ids);
  const setup: LeagueSetup = { length: 'short', home: first, guest: second, homeCaptain: first[0], guestCaptain: second[0], at: 1 };
  const nameOf = (id: string) => ps.find((p) => p.id === id)!.name;
  const names = Object.fromEntries(ps.map((p) => [p.id, p.name]));
  const league = (over: Partial<Training> = {}): Training => ({
    id: 't1', date: '2026-10-31', startTime: '18:00', mode: 'team', tables: 2, attendees: ids, scores: {}, soloResults: {},
    simSplit: 'performance', simTeams: null, format: 'custom', durationMin: 40, plan: { simShort: 1 }, lockedRounds: [],
    createdBy: 'org', league: setup, lineups: {}, ...over,
  });
  const actions = () => ({ saveLineup: vi.fn(), tapPenalty: vi.fn(), undoPenalty: vi.fn(), setPenaltyFirst: vi.fn(), setLeagueTeams: vi.fn(), endLeague: vi.fn() });
  const panel = (t: Training, viewer: Viewer, a = actions()) => {
    const r = render(<LeaguePanel training={t} schedule={buildSchedule(t)} names={names} viewer={viewer} actions={a} />);
    return { a, ...r };
  };
  const organizer: Viewer = { playerId: 'org', isAdmin: false, isOrganizer: true };

  beforeEach(() => {
    window.location.hash = '#/trainings/t1';
  });

  it('admin v Rozpisu potvrdí sestavu za kapitána hostů; po prvním potvrzení zmizí „Upravit týmy“', async () => {
    const user = userEvent.setup();
    const repo = memoryRepository({ players: ps, trainings: [league()] });
    render(<App repo={repo} />);
    const box = await screen.findByRole('region', { name: 'Simulace ligy' });
    expect(within(box).getByText(`Tým ${nameOf(first[0])}`)).toBeInTheDocument();
    expect(within(box).getByText(`Tým ${nameOf(second[0])}`)).toBeInTheDocument();
    expect(screen.queryByText(/Tým A:/)).toBeNull(); // stará řádka týmů simulace ne
    const phaseRow = (label: string) => [...screen.getByRole('table', { name: 'Rozpis tréninku' }).querySelectorAll('tr')].find((r) => r.querySelector('.c-block')?.textContent?.replace(/\u00a0/g, ' ').includes(label))!;
    expect(within(phaseRow('Zápasy 1–2')).getByText('Píšou hosté')).toBeInTheDocument();
    expect(within(phaseRow('Zápasy 3–4')).getByText('Zápis před fází')).toBeInTheDocument();
    expect(within(box).getByRole('button', { name: 'Upravit týmy' })).toBeInTheDocument();
    await user.click(within(box).getByRole('button', { name: 'Zapsat za hosty' }));
    for (let k = 1; k <= 4; k++) await user.selectOptions(within(box).getByRole('combobox', { name: `Klíč ${k}` }), second[k - 1]);
    await user.click(within(box).getByRole('button', { name: 'Potvrdit zápis' }));
    await vi.waitFor(() => expect(repo.snapshot().trainings[0].lineups?.[lineupKey('1-2', 'guest')]?.confirmedAt).toBeTypeOf('number'));
    expect(repo.snapshot().trainings[0].lineups?.[lineupKey('1-2', 'guest')]?.keys).toEqual(second.slice(0, 4));
    expect(within(box).queryByRole('button', { name: 'Upravit týmy' })).toBeNull();
    expect(within(phaseRow('Zápasy 1–2')).getByText('Píšou domácí')).toBeInTheDocument();
  });

  it('organizátor: „Zapsat za domácí“ jen čeká na hosty; za hosty potvrdí zápis přes saveLineup', async () => {
    const user = userEvent.setup();
    const { a } = panel(league(), organizer);
    await user.click(screen.getByRole('button', { name: 'Zapsat za domácí' }));
    expect(screen.getByText('Čeká se na zápis hostů')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Zapsat za hosty' }));
    for (let k = 1; k <= 4; k++) await user.selectOptions(screen.getByRole('combobox', { name: `Klíč ${k}` }), second[k - 1]);
    await user.click(screen.getByRole('button', { name: 'Potvrdit zápis' }));
    expect(a.saveLineup).toHaveBeenCalledWith('t1', '1-2', 'guest', { keys: second.slice(0, 4) }, true);
  });

  it('celá simulace s tímto zápisem (8. 12. 2026): všechny zápasy, moji hráči podle klíčů v konceptu', async () => {
    const user = userEvent.setup();
    panel(league(), organizer);
    await user.click(screen.getByRole('button', { name: 'Zapsat za hosty' }));
    const whole = screen.getByText('Celá simulace s tímto zápisem').closest('details')!;
    expect(whole).toHaveTextContent('4 zápasy');
    const m1 = () => within(whole).getByRole('region', { name: 'Zápasy 1–2' }).querySelector('li')!;
    expect(within(whole).getByRole('region', { name: 'Zápasy 3–4' })).toHaveTextContent('singl · vybírá se před fází');
    expect(within(whole).getByRole('region', { name: 'Zápasy 3–4' })).toHaveTextContent('Goalie War / 1 na 1 · volí domácí');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Klíč 1' }), second[2]);
    expect(m1()).toHaveTextContent(nameOf(second[2]));
    expect(m1()).toHaveTextContent('proti');
    expect(m1()).not.toHaveTextContent(nameOf(first[0]));
  });

  it('organizátor upraví týmy (přesun hráče, kapitán) do prvního potvrzení', async () => {
    const user = userEvent.setup();
    const { a } = panel(league(), organizer);
    await user.click(screen.getByRole('button', { name: 'Upravit týmy' }));
    const moved = first.at(-1)!;
    await user.click(screen.getByRole('button', { name: `Přesunout ${nameOf(moved)} k hostům` }));
    await user.click(screen.getByRole('radio', { name: `Kapitán hostů: ${nameOf(second[1])}` }));
    await user.click(screen.getByRole('button', { name: 'Uložit týmy' }));
    expect(a.setLeagueTeams).toHaveBeenCalledWith('t1', {
      ...setup,
      home: first.slice(0, -1),
      guest: [...second, moved],
      guestCaptain: second[1],
    });
  });

  it('ukončení simulace (8. 12. 2026): hostům chybí hráč, organizátor po potvrzení simulaci ukončí', async () => {
    const user = userEvent.setup();
    const { a } = panel(league({ attendees: ids.filter((p) => p !== second[3]) }), organizer);
    expect(screen.getByRole('status')).toHaveTextContent('Hostům chybí hráči na zápasy 1–2: potřeba 4, přítomní 3. Simulaci můžeš ukončit.');
    await user.click(screen.getByRole('button', { name: 'Ukončit simulaci' }));
    const ask = screen.getByRole('group', { name: 'Ukončit simulaci' });
    expect(ask).toHaveTextContent('Zápasy bez potvrzeného zápisu se nehrají.');
    await user.click(within(ask).getByRole('button', { name: 'Zpět' }));
    expect(a.endLeague).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Ukončit simulaci' }));
    await user.click(within(screen.getByRole('group', { name: 'Ukončit simulaci' })).getByRole('button', { name: 'Ukončit simulaci' }));
    expect(a.endLeague).toHaveBeenCalledWith('t1');
  });

  it('ukončení simulace: hráč vidí upozornění bez tlačítka; po ukončení poznámka místo tlačítka', () => {
    const player: Viewer = { playerId: first[1], isAdmin: false };
    const { unmount } = panel(league({ attendees: ids.filter((p) => p !== second[3]) }), player);
    expect(screen.getByRole('status')).toHaveTextContent('Organizátor může simulaci ukončit.');
    expect(screen.queryByRole('button', { name: 'Ukončit simulaci' })).toBeNull();
    unmount();
    const lineups = { [lineupKey('1-2', 'guest')]: { keys: second.slice(0, 4), confirmedAt: 1 }, [lineupKey('1-2', 'home')]: { keys: first.slice(0, 4), confirmedAt: 1 } };
    const { unmount: u2 } = panel(league({ league: { ...setup, endedAfter: 1 }, lineups }), organizer);
    expect(screen.getByText('Simulace ukončena po zápase 2.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ukončit simulaci' })).toBeNull();
    expect(screen.queryByText(/^Zápis ·/)).toBeNull();
    u2();
    panel(league({ league: { ...setup, endedAfter: 0 } }), organizer);
    expect(screen.getByText('Simulace ukončena před prvním zápasem.')).toBeInTheDocument();
  });

  it('úprava týmů: tým s méně než 2 hráči nejde uložit', async () => {
    const user = userEvent.setup();
    const small = leagueTeams(ids.slice(0, 4));
    const t = league({ attendees: ids.slice(0, 4), league: { ...setup, home: small.first, guest: small.second, homeCaptain: small.first[0], guestCaptain: small.second[0] } });
    const { a } = panel(t, organizer);
    await user.click(screen.getByRole('button', { name: 'Upravit týmy' }));
    await user.click(screen.getByRole('button', { name: `Přesunout ${nameOf(small.second[1])} k domácím` }));
    await user.click(screen.getByRole('button', { name: 'Uložit týmy' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Každý tým potřebuje aspoň 2 hráče.');
    expect(a.setLeagueTeams).not.toHaveBeenCalled();
  });

  it('úprava týmů (30. 11. 2026): hráč přesunutý zpět do týmu bez kapitána dostane pásku', async () => {
    const user = userEvent.setup();
    const small = leagueTeams(ids.slice(0, 4));
    const t = league({ attendees: ids.slice(0, 4), league: { ...setup, home: small.first, guest: small.second, homeCaptain: small.first[0], guestCaptain: small.second[0] } });
    const { a } = panel(t, organizer);
    await user.click(screen.getByRole('button', { name: 'Upravit týmy' }));
    // domácí celí k hostům → domácí bez kapitána; dva zpět → první z nich kapitán
    for (const p of small.first) await user.click(screen.getByRole('button', { name: `Přesunout ${nameOf(p)} k hostům` }));
    for (const p of small.first) await user.click(screen.getByRole('button', { name: `Přesunout ${nameOf(p)} k domácím` }));
    expect(screen.getByRole('radio', { name: `Kapitán domácích: ${nameOf(small.first[0])}` })).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Uložit týmy' }));
    expect(a.setLeagueTeams).toHaveBeenCalledWith('t1', expect.objectContaining({ home: small.first, homeCaptain: small.first[0] }));
  });

  it('úprava týmů: kapitán mimo svůj tým (odešel) nejde uložit', async () => {
    const user = userEvent.setup();
    const { a } = panel(league({ attendees: ids.filter((p) => p !== first[0]) }), organizer);
    await user.click(screen.getByRole('button', { name: 'Upravit týmy' }));
    await user.click(screen.getByRole('button', { name: 'Uložit týmy' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Kapitán musí být ve svém týmu.');
    expect(a.setLeagueTeams).not.toHaveBeenCalled();
    await user.click(screen.getByRole('radio', { name: `Kapitán domácích: ${nameOf(first[1])}` }));
    await user.click(screen.getByRole('button', { name: 'Uložit týmy' }));
    expect(a.setLeagueTeams).toHaveBeenCalledWith('t1', expect.objectContaining({ homeCaptain: first[1] }));
  });

  it('hráč jen čte: týmy s kapitány, bez zápisu a úprav', () => {
    panel(league(), { playerId: first[2], isAdmin: false });
    const box = screen.getByRole('region', { name: 'Simulace ligy' });
    expect(within(box).getByText('Domácí')).toBeInTheDocument();
    expect(within(box).getByText('Hosté')).toBeInTheDocument();
    expect(within(box).queryByRole('button')).toBeNull();
  });

  it('před losem: náhled týmů a vysvětlení, kdy se losuje', () => {
    panel(league({ league: null }), organizer);
    const box = screen.getByRole('region', { name: 'Simulace ligy' });
    expect(box).toHaveTextContent('Týmy, kapitáni a domácí se určí losem, až skončí všechna utkání před simulací.');
    expect(within(box).queryByRole('button', { name: 'Upravit týmy' })).toBeNull();
  });
});
