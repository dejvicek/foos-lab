import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from './App';
import { memoryRepository } from '../storage/memoryRepository';
import { memoryAuth } from '../storage/auth';
import { buildSchedule } from '../domain/schedule';
import { leagueTeams, lineupKey } from '../domain/league';
import type { Lineup, Player, Training } from '../domain/types';

/**
 * Kapitán se dozví, že je na řadě se zápisem (30. 11. 2026): tečka u Moje hry v navigaci a během vlastního zápasu
 * fáze N karta „Napiš zápis na další fázi“, která otevře zápis fáze N+1.
 */
const players: Player[] = Array.from({ length: 8 }, (_, i) => ({ id: `id${i + 1}`, name: `H${i + 1}`, order: i, archived: false }));
const ids = players.map((p) => p.id);
const { first, second } = leagueTeams(ids);
const conf = (l: Lineup): Lineup => ({ ...l, confirmedAt: 1 });
const at = (h: number, m: number) => new Date(2026, 10, 30, h, m).getTime();
const base: Training = {
  id: 't1', date: '2026-11-30', startTime: '18:00', mode: 'team', tables: 2, attendees: ids, scores: {}, soloResults: {},
  simSplit: 'performance', simTeams: null, format: 'custom', durationMin: 60, plan: { simShort: 1 }, lockedRounds: [],
  league: { length: 'short', home: first, guest: second, homeCaptain: first[0], guestCaptain: second[0], at: 1 },
  playTimes: { training: { startedAt: at(18, 0) } },
};
const p12 = { [lineupKey('1-2', 'guest')]: conf({ keys: second.slice(0, 4) }), [lineupKey('1-2', 'home')]: conf({ keys: first.slice(0, 4) }) };

const original = window.matchMedia;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 30, 18, 10));
  window.matchMedia = ((q: string) => ({ matches: q.includes('max-width: 767px'), media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  window.matchMedia = original;
  vi.useRealTimers();
});

const open = (t: Training, me: string, hash = '#/trainings') => {
  window.location.hash = hash;
  const auth = memoryAuth({ players: players.map((p) => ({ id: p.id, name: p.name })), signedIn: { playerId: me, isAdmin: false, mustChangePassword: false } });
  render(<App repo={memoryRepository({ players, trainings: [t] })} auth={auth} />);
};

describe('tečka u Moje hry: kapitán je na řadě se zápisem', () => {
  it('kapitán hostů má tečku', async () => {
    open(base, second[0]);
    expect(await screen.findByRole('button', { name: 'Moje hry – jsi na řadě' })).toBeInTheDocument();
  });
  it('hráč, který zápis nepíše, tečku nemá', async () => {
    open(base, second[1]);
    expect(await screen.findByRole('button', { name: 'Moje hry' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Moje hry – jsi na řadě' })).toBeNull();
  });
});

describe('během zápasu fáze N: „Napiš zápis na další fázi“', () => {
  // Zápas 1 (klíče AB : 12) hraje kapitán hostů; domácí už zvolili disciplínu fáze 3–4 → píšou hosté.
  const match1 = buildSchedule({ ...base, lineups: p12 } as Training).matches.find((m) => m.block === 'sim' && m.round === 1)!;
  const playing = (lineups: Training['lineups']): Training => ({
    ...base,
    lineups: { ...p12, ...lineups },
    playTimes: { training: { startedAt: at(18, 0) }, [match1.id]: { startedAt: at(18, 5) } },
  });

  it('kapitán hostů hraje zápas 1 a je na řadě se zápisem fáze 3–4: karta otevře zápis', async () => {
    expect(match1.sideB).toContain(second[0]);
    open(playing({ [lineupKey('3-4', 'home')]: { choice: 'singles' } }), second[0], '#/my-games');
    const mine = await screen.findByRole('region', { name: 'Moje kolo' });
    const hint = within(mine).getByRole('complementary', { name: 'Zápis na další fázi' });
    expect(hint).toHaveTextContent('Napiš zápis na další fázi');
    expect(within(mine).queryByRole('button', { name: 'Potvrdit zápis' })).toBeNull();
    await userEvent.setup().click(within(hint).getByRole('button', { name: /^Otevřít zápis/ }));
    expect(within(mine).getByRole('button', { name: 'Potvrdit zápis' })).toBeInTheDocument();
    expect(within(mine).queryByRole('complementary', { name: 'Zápis na další fázi' })).toBeNull();
  });

  it('dokud domácí nezvolili disciplínu, kapitán hostů kartu nemá (není na řadě); po potvrzení také ne', async () => {
    open(playing({}), second[0], '#/my-games');
    const mine = await screen.findByRole('region', { name: 'Moje kolo' });
    expect(within(mine).queryByRole('complementary', { name: 'Zápis na další fázi' })).toBeNull();
  });

  it('potvrzený zápis další fáze kartu nemá', async () => {
    open(playing({ [lineupKey('3-4', 'home')]: { choice: 'singles' }, [lineupKey('3-4', 'guest')]: conf({ picks: { 3: [second[2]], 4: [second[3]] } }) }), second[0], '#/my-games');
    const mine = await screen.findByRole('region', { name: 'Moje kolo' });
    expect(within(mine).queryByRole('complementary', { name: 'Zápis na další fázi' })).toBeNull();
  });
});
