import { balancedSplit } from './simulation';
import type { DisciplineId, LeagueLength, LeagueSetup, LeagueSide, PlayerId } from './types';

/** Definice zápasu ligy: podle klíčů (A–D / 1–4), nebo volba hráčů kapitánem. */
export type LeagueMatchDef =
  | { no: number; kind: 'keys'; homeKeys: number[]; guestKeys: number[] }
  | { no: number; kind: 'pick'; size: 1 | 2 | 4; singles?: true; choice?: [DisciplineId, DisciplineId] };

export interface LeaguePhase {
  id: string;
  label: string;
  matches: LeagueMatchDef[];
}

/** Id fáze penalty rozstřelu. */
export const PENALTY_PHASE = 'pen';

const keysMatch = (no: number, h: number[], g: number[]): LeagueMatchDef => ({ no, kind: 'keys', homeKeys: h, guestKeys: g });
const single = (no: number): LeagueMatchDef => ({ no, kind: 'pick', size: 1, singles: true });
const goalieOrSingles = (no: number): LeagueMatchDef => ({ no, kind: 'pick', size: 1, choice: ['goalieWar', 'singles'] });

const phase = (id: string, matches: LeagueMatchDef[]): LeaguePhase => ({
  id,
  label: matches.length > 1 ? `Zápasy ${matches[0].no}–${matches[matches.length - 1].no}` : `Zápas ${matches[0].no}`,
  matches,
});

/** Fáze ligy podle délky a počtu klíčů na tým. */
export function leaguePhases(length: LeagueLength, keys: 2 | 3 | 4): LeaguePhase[] {
  if (length === 'full') {
    return [
      phase('1-2', [keysMatch(1, [0, 1], [0, 1]), keysMatch(2, [2, 3], [2, 3])]),
      phase('3-4', [single(3), goalieOrSingles(4)]),
      phase('5', [{ no: 5, kind: 'pick', size: 2, choice: ['twoBall', 'fourOnFour'] }]),
      phase('6-7', [keysMatch(6, [0, 3], [0, 2]), keysMatch(7, [1, 2], [1, 3])]),
      phase('8-9', [keysMatch(8, [0, 2], [1, 2]), keysMatch(9, [1, 3], [0, 3])]),
      phase('10', [single(10)]),
    ];
  }
  if (keys === 2) {
    return [
      phase('1', [keysMatch(1, [0, 1], [0, 1])]),
      phase('2-3', [keysMatch(2, [0], [0]), keysMatch(3, [1], [1])]),
      phase('4', [goalieOrSingles(4)]),
    ];
  }
  const second = keys === 4 ? keysMatch(2, [2, 3], [2, 3]) : keysMatch(2, [2], [2]);
  return [phase('1-2', [keysMatch(1, [0, 1], [0, 1]), second]), phase('3-4', [single(3), goalieOrSingles(4)])];
}

/** Fáze, které se hrají: u ukončené simulace jen ty před ukončením (`endedAfter`, 8. 12. 2026). */
export function setupPhases(s: Pick<LeagueSetup, 'length' | 'home' | 'guest' | 'keys' | 'endedAfter'>): LeaguePhase[] {
  const all = leaguePhases(s.length, keysPerTeam(s));
  return s.endedAfter === undefined ? all : all.slice(0, s.endedAfter);
}

/** Počet klíčů na tým: min(domácí, hosté, 4), nejméně 2; u srovnaných týmů podle týmů při losu (`keys`). */
export function keysPerTeam(s: Pick<LeagueSetup, 'home' | 'guest' | 'keys'>): 2 | 3 | 4 {
  return s.keys ?? (Math.max(2, Math.min(s.home.length, s.guest.length, 4)) as 2 | 3 | 4);
}

/**
 * Počet střelců na penalty (30. 11. 2026, rozhodnutí uživatele): menší přítomný tým, nejvýš počet klíčů při losu.
 * Volá se na srovnaných týmech (reconcileSetup) – po odchodu hráče kratší strana pořadí doplní. Strana, která už
 * potvrdila delší pořadí, hraje dál: penaltyState páruje podle kratšího pořadí.
 */
export function penaltyShooters(s: Pick<LeagueSetup, 'home' | 'guest' | 'keys'>): number {
  return Math.max(1, Math.min(keysPerTeam(s), s.home.length, s.guest.length));
}

/** Úplná liga jen od 8 přítomných, jinak zkrácená. */
export function leagueLength(planned: LeagueLength, attendees: number): LeagueLength {
  return planned === 'full' && attendees >= 8 ? 'full' : 'short';
}

/** Rozdělení podle pořadí na vyrovnané týmy; kapitán = první v týmu. */
export function leagueTeams(ranked: PlayerId[]): { first: PlayerId[]; second: PlayerId[] } {
  const { A, B } = balancedSplit(ranked);
  return { first: A, second: B };
}

export function newSetup(length: LeagueLength, ranked: PlayerId[], homeIsFirst: boolean, at: number): LeagueSetup {
  const { first, second } = leagueTeams(ranked);
  const home = homeIsFirst ? first : second;
  const guest = homeIsFirst ? second : first;
  return { length, home, guest, homeCaptain: home[0], guestCaptain: guest[0], at };
}

/**
 * Srovná týmy s přítomnými: odchozí ven (kapitán zůstává v datech), noví do menšího týmu, při shodě k hostům.
 * Struktura fází a počet střelců zůstávají podle uložených týmů (`keys`, 30. 11. 2026): potvrzené zápasy si
 * nechají hráče i ID; srovnané týmy určují jen, koho jde vybrat (odchozí ne, noví jako náhradníci).
 */
export function reconcileSetup(s: LeagueSetup, attendees: PlayerId[]): LeagueSetup {
  const keys = keysPerTeam(s);
  const present = new Set(attendees);
  const home = s.home.filter((p) => present.has(p));
  const guest = s.guest.filter((p) => present.has(p));
  for (const p of attendees) {
    if (home.includes(p) || guest.includes(p)) continue;
    (home.length < guest.length ? home : guest).push(p);
  }
  return { ...s, home, guest, keys };
}

/**
 * Neplatné týmy ligy (30. 11. 2026, zrcadlí league_teams_ok v databázi): prázdný tým, kapitán mimo svůj tým,
 * hráč v obou týmech, hráč mimo přítomné. Null = v pořádku.
 */
export function leagueTeamsProblem(s: Pick<LeagueSetup, 'home' | 'guest' | 'homeCaptain' | 'guestCaptain'>, attendees: PlayerId[]): string | null {
  if (!s.home.length || !s.guest.length) return 'prázdný tým';
  if (!s.home.includes(s.homeCaptain) || !s.guest.includes(s.guestCaptain)) return 'kapitán mimo svůj tým';
  if (s.home.some((p) => s.guest.includes(p))) return 'hráč v obou týmech';
  const present = new Set(attendees);
  if ([...s.home, ...s.guest].some((p) => !present.has(p))) return 'hráč mimo přítomné';
  return null;
}

export const keyLabel = (side: LeagueSide, i: number): string => (side === 'home' ? 'ABCD'[i] : String(i + 1));

export const lineupKey = (phaseId: string, side: LeagueSide): string => `${phaseId}|${side}`;
