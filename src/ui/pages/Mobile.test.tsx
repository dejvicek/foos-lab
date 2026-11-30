import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../App';
import { memoryRepository } from '../../storage/memoryRepository';
import type { Player, Training } from '../../domain/types';

const players: Player[] = Array.from({ length: 8 }, (_, i) => ({ id: `id${i + 1}`, name: `H${i + 1}`, order: i, archived: false }));
const training: Training = {
  id: 't1', date: '2026-10-31', startTime: '18:00', mode: 'team', tables: 4,
  attendees: players.map((p) => p.id), scores: {}, soloResults: {}, simSplit: 'order', simTeams: null, format: 'classic', durationMin: 180, plan: {}, lockedRounds: [],
};

const original = window.matchMedia;
beforeEach(() => {
  window.matchMedia = ((q: string) => ({ matches: q.includes('max-width: 767px'), media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  window.matchMedia = original;
  vi.useRealTimers();
});

/** Žebříček a profil počítají formu za 28 dní od dneška – den testu je pevný, trénink 1. 11. 2026 je ve formě. */
const pinToday = () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 5, 12, 0));
};

describe('telefon', () => {
  it('celý rozpis jsou karty kol místo široké tabulky', async () => {
    window.location.hash = '#/trainings/t1';
    render(<App repo={memoryRepository({ players, trainings: [training] })} />);
    const cards = await screen.findByLabelText('Rozpis tréninku');
    expect(screen.queryByRole('table', { name: 'Rozpis tréninku' })).toBeNull();
    // dlaždice kola ukazuje vždy všechny stoly (19. 11. 2026)
    const tile = within(cards).getByRole('article', { name: /^1\. kolo, / });
    expect(tile).toHaveTextContent('Stůl 1');
    expect(tile).toHaveTextContent('Stůl 2');
  });
});

describe('telefon – žebříček', () => {
  beforeEach(pinToday);
  it('žebříček jen to hlavní (19. 11. 2026): #, hráč, Výhry % a G±; v Celkem L+/L− a G±', async () => {
    const t: Training = { ...training, date: '2026-11-01', scores: { 'league|1|1|id1+id2vid3+id4': { ga: 6, gb: 2 } } };
    window.location.hash = '#/ladder';
    render(<App repo={memoryRepository({ players, trainings: [t] })} />);
    const table = await screen.findByRole('table', { name: 'Žebříček' });
    expect(screen.getByText(/Pro umístění je potřeba zúčastnit se aspoň 3 tréninků/)).toBeInTheDocument();
    const heads = () => within(screen.getByRole('table', { name: 'Žebříček' })).getAllByRole('columnheader').map((h) => h.textContent?.replace(/[↕▲▼]/g, '').trim());
    expect(heads()).toEqual(['#', 'Hráč', 'Výhry %', 'G±\u00a0⌀']);
    const row = within(table).getAllByRole('row')[1];
    expect(within(row).getByTitle('1 ze 3 tréninků')).toBeInTheDocument(); // 1 trénink → pod čárou
    await userEvent.setup().click(screen.getByRole('button', { name: 'Celkem' }));
    expect(heads()).toEqual(['#', 'Hráč', 'L+/L−', 'G±']);
    // zápasy podle disciplín: na telefonu vyhrané / prohrané v jednom sloupci (20. 11. 2026)
    const d = screen.getAllByRole('table').find((x) => x.getAttribute('aria-label') !== 'Žebříček')!;
    expect(within(d).getAllByRole('columnheader').map((h) => h.textContent?.replace(/[↕▲▼]/g, '').trim())).toEqual(['#', 'Hráč', 'Z+/Z−', 'L+/L−', 'G±']); // Celkem
    expect(within(d).getAllByRole('row')[1]).toHaveTextContent('1 / 01 / 0');
  });
});

describe('telefon – profil hráče (20. 11. 2026)', () => {
  beforeEach(pinToday);
  it('umístění jako řádky, „Málo dat“ sbalené; tréninky jako seznam s krátkým datem a G±', async () => {
    const t: Training = { ...training, date: '2026-11-01', scores: { 'league|1|1|id1+id2vid3+id4': { ga: 6, gb: 2 } } };
    window.location.hash = '#/ladder/player/id1';
    render(<App repo={memoryRepository({ players, trainings: [t] })} />);
    const places = await screen.findByRole('region', { name: 'Umístění v žebříčcích' });
    // 1 trénink → všechno pod čarou, sbalené do jednoho řádku
    const toggle = within(places).getByRole('button', { name: /^Málo dat \(\d+\): Zápasy/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await userEvent.setup().click(toggle);
    expect(within(places).getByRole('button', { name: /Zápasy.*málo dat/ })).toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'Tréninky hráče' });
    expect(within(list).getByRole('button')).toHaveTextContent(/^1\. 11\.\s*Týmový\+4L\+ 1 · L− 0$/);
    expect(screen.queryByRole('table', { name: 'Tréninky hráče' })).toBeNull();
  });
});

describe('telefon – nastavení tréninku', () => {
  it('nastavení je průvodce v krocích „Krok N z 2“; úprava otevře plán', async () => {
    const custom: Training = { ...training, format: 'custom', durationMin: 180, plan: { normal: 4, sim: 1 } };
    window.location.hash = '#/trainings/t1';
    render(<App repo={memoryRepository({ players, trainings: [custom] })} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Upravit nastavení' }));
    expect(screen.getByText('Krok 2 z 2 · Kdy, kde a disciplíny')).toBeInTheDocument();
    expect(screen.getByLabelText('Začátek')).toHaveValue('18:00');
    await user.click(screen.getByRole('button', { name: '‹ Zpět' }));
    expect(screen.getByText('Krok 1 z 2 · Přítomní')).toBeInTheDocument();
  });
});
