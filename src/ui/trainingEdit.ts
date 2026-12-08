import { reconcileTeams } from '../domain/simulation';
import { stalePlayTimes } from '../domain/queue';
import { buildSchedule, canBuildSchedule } from '../domain/schedule';
import { lostEntries, pruneEntries, replan, type LostEntries } from '../domain/training';
import type { Training } from '../domain/types';
import { plural } from './format';
import type { AppStore } from './useAppState';

/** Co změna smaže: „skóre u N zápasů a M výsledků sólové části (a časy u K utkání)“, nebo null. */
function lossParts(lost: LostEntries, times = 0): string | null {
  const n = lost.scores.length;
  const m = lost.solo.length;
  const parts: string[] = [];
  if (n) parts.push(`skóre u ${n} ${plural(n, 'zápasu', 'zápasů', 'zápasů')}`);
  if (m) parts.push(`${m} ${plural(m, 'výsledek', 'výsledky', 'výsledků')} sólové části`);
  if (times) parts.push(`změřené časy u ${times} ${plural(times, 'utkání', 'utkání', 'utkání')}`);
  return parts.length ? parts.join(' a ') : null;
}

export function lossMessage(lost: LostEntries): string | null {
  const parts = lossParts(lost);
  return parts && `Změna smaže ${parts}. Pokračovat?`;
}

/** Mění se rozpis? (datum a začátek rozpis nemění, ukládají se přes saveTraining) */
export const configChanged = (a: Training, b: Training) =>
  a.mode !== b.mode ||
  a.tables !== b.tables ||
  a.attendees.join() !== b.attendees.join() ||
  a.simSplit !== b.simSplit ||
  JSON.stringify(a.simTeams) !== JSON.stringify(b.simTeams) ||
  a.durationMin !== b.durationMin ||
  JSON.stringify(a.plan) !== JSON.stringify(b.plan) ||
  // Obsahem: zamknutí při otevření úpravy dá nové pole i se stejnými koly (8. 12. 2026).
  JSON.stringify(a.lockedRounds) !== JSON.stringify(b.lockedRounds);

/** Jedna úprava nastavení: přeplánování kol a srovnání týmů simulace (PRD 4.6, 5.3). */
export function prepareEdit(before: Training, input: Training): Training {
  const changed = replan(before, input);
  if (changed.simSplit === 'manual')
    // Ruční týmy se jen srovnají s přítomnými.
    return changed.simTeams ? { ...changed, simTeams: reconcileTeams(changed.simTeams, changed.attendees) } : changed;
  // Změna sestavy odemkne zamčené týmy simulace (přepočítají se).
  if (configChanged(before, changed) && changed.simTeams === before.simTeams) return { ...changed, simTeams: null };
  return changed;
}

/** Uloží upravený trénink; když by změna smazala výsledky, zeptá se. Vrací, jestli se uložilo. */
export function commitEdit(store: AppStore, original: Training, next: Training, ask: (msg: string) => boolean = (m) => confirm(m)): boolean {
  const msg = lossMessage(lostEntries(original, next));
  if (msg && !ask(msg)) return false;
  if (configChanged(original, next)) store.updateTrainingConfig(pruneEntries(next));
  else store.saveTraining(next);
  return true;
}

/**
 * Úprava z průvodce nad aktuálním tréninkem (8. 12. 2026): nastavení z průvodce (kopie z otevření), výsledky, časy,
 * průběh her a liga z tréninku, jak je teď – co se zapsalo během úpravy, se nepřepíše ani nesmaže.
 */
export function withLatestEntries(latest: Training, wizard: Training): Training {
  const { scores, soloResults, soloAttempts, events, playTimes, league, lineups, penaltyShots } = latest;
  return { ...wizard, scores, soloResults, soloAttempts, events, playTimes, league, lineups, penaltyShots };
}

/**
 * Běžící trénink (8. 12. 2026, *rozhodnutí uživatele*, nahrazuje přegenerování celého rozpisu z 10. 11.): `edited`
 * nese zamčená kola až po poslední zahájené (`lockStarted`), přeplánuje se jen zbytek. Odehrané se nesmaže; ptá se
 * jen, kdyby přesto zmizely výsledky nebo časy (pojistka). Bez změny rozpisu se jen uloží. Vrací, jestli se uložilo.
 */
export function commitRunningEdit(store: AppStore, original: Training, edited: Training, ask: (msg: string) => boolean = (m) => confirm(m)): boolean {
  if (!configChanged(original, edited)) {
    store.saveTraining(edited);
    return true;
  }
  const next = pruneEntries(edited);
  const stale = stalePlayTimes(original.playTimes, canBuildSchedule(next) ? buildSchedule(next) : null);
  const parts = lossParts(lostEntries(original, next), stale.length);
  if (parts && !ask(`Smaže se ${parts}. Pokračovat?`)) return false;
  store.updateTrainingConfig(next);
  for (const id of stale) store.setPlayTime(original.id, id, null);
  return true;
}
