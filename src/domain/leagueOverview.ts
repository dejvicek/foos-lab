import { keyLabel, setupPhases } from './league';
import { keyHolders, leagueMatches, phaseStatus } from './lineup';
import { matchResult } from './simSheet';
import type { DisciplineId, LeagueSetup, LeagueSide, PlayerId, Training } from './types';

export interface OverviewSlot {
  key: string;
  player: PlayerId | null;
  /** Můj klíč: jiný hráč než naposledy potvrzený držitel (střídání). */
  changed?: boolean;
}

export type OverviewMatch =
  | { no: number; kind: 'keys'; mine: OverviewSlot[]; theirs: OverviewSlot[] }
  | { no: number; kind: 'pick'; singles: boolean; choice: [DisciplineId, DisciplineId] | null; chosen: DisciplineId | null }
  /** Fáze s potvrzenými sestavami: hráči obou stran a legy (moje strana první). */
  | { no: number; kind: 'played'; mine: PlayerId[]; theirs: PlayerId[]; games: [number, number] | null; discipline: DisciplineId | null; over: boolean };

export interface OverviewPhase {
  id: string;
  label: string;
  /** done = potvrzená a dohraná, playing = potvrzená, hraje se, now = právě se píše, next = později. */
  state: 'done' | 'playing' | 'now' | 'next';
  matches: OverviewMatch[];
}

const other = (s: LeagueSide): LeagueSide => (s === 'home' ? 'guest' : 'home');

/**
 * Celá simulace při zápisu sestavy (8. 12. 2026, *rozhodnutí uživatele*, návrh „Celá simulace s tímto zápisem“):
 * všechny fáze z pohledu strany `side`. Zápasy na klíče ukazují moje hráče podle klíčů v konceptu (`draftKeys`,
 * jinak naposledy potvrzených), soupeře jen podle jeho potvrzených zápisů (naslepo nic navíc); potvrzené fáze hráče
 * a legy. Pozdější fáze předpokládají, že se nestřídá.
 */
export function leagueOverview(t: Training, setup: LeagueSetup, side: LeagueSide, phaseId: string, draftKeys?: (PlayerId | null)[]): OverviewPhase[] {
  const lineups = t.lineups ?? {};
  const scores = t.scores ?? {};
  const before = keyHolders(setup, lineups, side, phaseId);
  const mineNow = keyHolders(setup, lineups, side, '').map((p, i) => draftKeys?.[i] ?? p);
  const theirs = keyHolders(setup, lineups, other(side), '');
  const played = leagueMatches(t, setup);
  const homeIsMine = side === 'home';

  return setupPhases(setup).map((phase): OverviewPhase => {
    const confirmed = phaseStatus(phase, lineups) === 'confirmed';
    const homeChoice = lineups[`${phase.id}|home`]?.choice;
    const matches = phase.matches.map((def): OverviewMatch => {
      const m = confirmed ? played.find((x) => x.round === def.no) : undefined;
      if (m) {
        const r = matchResult(m, scores);
        const games = r.games && (homeIsMine ? r.games : ([r.games[1], r.games[0]] as [number, number]));
        return {
          no: def.no,
          kind: 'played',
          mine: homeIsMine ? m.sideA : m.sideB,
          theirs: homeIsMine ? m.sideB : m.sideA,
          games: r.state === 'waiting' ? null : games,
          discipline: def.kind === 'pick' && def.choice ? (homeChoice ?? null) : null,
          over: r.state === 'done',
        };
      }
      if (def.kind === 'pick') return { no: def.no, kind: 'pick', singles: !!def.singles, choice: def.choice ?? null, chosen: def.choice ? (homeChoice ?? null) : null };
      const myKeys = homeIsMine ? def.homeKeys : def.guestKeys;
      const opKeys = homeIsMine ? def.guestKeys : def.homeKeys;
      return {
        no: def.no,
        kind: 'keys',
        mine: myKeys.map((i) => ({ key: keyLabel(side, i), player: mineNow[i] ?? null, changed: !!before[i] && !!mineNow[i] && mineNow[i] !== before[i] })),
        theirs: opKeys.map((i) => ({ key: keyLabel(other(side), i), player: theirs[i] ?? null })),
      };
    });
    const state = confirmed ? (matches.every((x) => x.kind === 'played' && x.over) ? 'done' : 'playing') : phase.id === phaseId ? 'now' : 'next';
    return { id: phase.id, label: phase.label, state, matches };
  });
}
