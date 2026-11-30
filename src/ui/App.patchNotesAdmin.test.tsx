import { render, screen, within } from '@testing-library/react';
import { App } from './App';
import { memoryRepository } from '../storage/memoryRepository';
import { memoryAuth } from '../storage/auth';
import { memorySeenVersion } from '../storage/prefs';
import { APP_VERSION } from '../storage/appVersion';
import type { PatchEntry } from './patchNotes';

// Poznámky s částí jen pro adminy (30. 11. 2026): běžící verze má jen adminské změny, starší obojí.
vi.mock('./components/PatchNotes', async (importOriginal) => {
  const mod = await importOriginal<typeof import('./components/PatchNotes')>();
  const { APP_VERSION: current } = await import('../storage/appVersion');
  const PATCH_NOTES: PatchEntry[] = [
    { version: current, date: '30. 11. 2026', body: '', admin: '- Výběr hráče v menu účtu.' },
    { version: '1.0.0', date: '10. 11. 2026', body: 'Shrnutí pro všechny.', admin: '- Tajná věc pro adminy.' },
  ];
  return { ...mod, PATCH_NOTES };
});

const players = [
  { id: 'a', name: 'Adam', archived: false, order: 0 },
  { id: 'p', name: 'Pavel', archived: false, order: 1 },
];
const authAs = (id: 'a' | 'p') =>
  memoryAuth({ players: players.map((x) => ({ id: x.id, name: x.name, isAdmin: x.id === 'a' })), signedIn: { playerId: id, isAdmin: id === 'a', mustChangePassword: false } });
const repo = () => memoryRepository({ players, trainings: [] });
const page = () => screen.getByRole('region', { name: 'Co je nového' });
const versions = () => within(page()).getAllByRole('heading', { level: 2 }).map((h) => h.querySelector('.pn-num')?.textContent);

beforeEach(() => {
  localStorage.clear();
  window.location.hash = '#/trainings';
});

describe('Co je nového: část „Pro adminy“ jen pro adminy (30. 11. 2026)', () => {
  it('admin: lišta Nová verze i pro verzi jen s adminskými změnami; stránka ukazuje část Pro adminy', async () => {
    const seen = memorySeenVersion('1.0.0');
    render(<App repo={repo()} auth={authAs('a')} seenVersion={seen} />);
    expect(await screen.findByText(`Appka má novou verzi ${APP_VERSION}.`)).toBeInTheDocument();
    window.location.hash = '#/patch-notes';
    await screen.findByRole('heading', { level: 1, name: 'Co je nového' });
    expect(versions()).toEqual([APP_VERSION, '1.0.0']);
    expect(within(page()).getAllByRole('heading', { level: 3, name: 'Pro adminy' }).length).toBeGreaterThan(0);
    expect(page()).toHaveTextContent('Výběr hráče v menu účtu.');
  });

  it('hráč: verze jen pro adminy se neukáže ani v liště, adminská část nikde', async () => {
    const seen = memorySeenVersion('1.0.0');
    render(<App repo={repo()} auth={authAs('p')} seenVersion={seen} />);
    await screen.findByRole('heading', { name: 'Tréninky' });
    expect(screen.queryByText(/Appka má novou verzi/)).toBeNull();
    expect(seen.current()).toBe(APP_VERSION); // nic nového → verze se jen zapamatuje
    window.location.hash = '#/patch-notes';
    await screen.findByRole('heading', { level: 1, name: 'Co je nového' });
    expect(versions()).toEqual(['1.0.0']);
    expect(page()).toHaveTextContent('Shrnutí pro všechny.');
    expect(page()).not.toHaveTextContent(/Pro adminy|Tajná věc/);
  });

  it('admin v pohledu hráče vidí to co hráč; lišta pro adminy počká, až se vrátí', async () => {
    localStorage.setItem('foosball-practice.view-as.v1', 'player:p');
    const seen = memorySeenVersion('1.0.0');
    render(<App repo={repo()} auth={authAs('a')} seenVersion={seen} />);
    await screen.findByRole('button', { name: 'Pohled: Pavel – zpět na admina' });
    expect(screen.queryByText(/Appka má novou verzi/)).toBeNull();
    expect(seen.current()).toBe('1.0.0');
    window.location.hash = '#/patch-notes';
    await screen.findByRole('heading', { level: 1, name: 'Co je nového' });
    expect(versions()).toEqual(['1.0.0']);
    expect(page()).not.toHaveTextContent(/Pro adminy|Tajná věc/);
  });

  it('bez přihlášení: jen část pro všechny', async () => {
    window.location.hash = '#/patch-notes';
    render(<App repo={repo()} auth={memoryAuth({ signedIn: null })} />);
    await screen.findByRole('heading', { level: 1, name: 'Co je nového' });
    expect(versions()).toEqual(['1.0.0']);
    expect(page()).not.toHaveTextContent(/Pro adminy|Tajná věc/);
  });
});
