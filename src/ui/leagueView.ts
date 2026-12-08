import { reconcileSetup, setupPhases, type LeagueMatchDef, type LeaguePhase } from '../domain/league';
import { currentPhase, phaseStatus } from '../domain/lineup';
import { leagueSheet, type LeagueSheetRow } from '../domain/leagueSheet';
import { choiceName } from './components/LeagueLineup';
import type { DisciplineId, LeagueSetup, PhaseStatus, PlayerId, Schedule, Training } from '../domain/types';

/** Štítek stavu fáze / zápasu ligy (návrh „Zápis o utkání“): barva podle druhu. */
export type ChipKind = 'done' | 'play' | 'write' | 'wait';
export interface Chip {
  text: string;
  kind: ChipKind;
}

const WRITING: Record<'choice' | 'guest' | 'home', string> = { choice: 'Volí domácí', guest: 'Píšou hosté', home: 'Píšou domácí' };

/** Týmy ligy srovnané s přítomnými; null před losem. */
export const leagueSetup = (t: Training): LeagueSetup | null => (t.league ? reconcileSetup(t.league, t.attendees) : null);

export const phasesOf = (s: LeagueSetup): LeaguePhase[] => setupPhases(s);

/**
 * Stav nepotvrzené fáze: aktuální fáze ukazuje, kdo teď píše (volí domácí / píšou hosté / píšou domácí),
 * pozdější „Zápis před fází“, před losem „Před losem týmů“. Potvrzená fáze štítek nemá (hraje se podle rozpisu).
 */
export function phaseChip(t: Training, phaseId: string, status: PhaseStatus | 'pending'): Chip | null {
  if (status === 'confirmed') return null;
  const setup = leagueSetup(t);
  if (status === 'pending' || !setup) return { text: 'Před losem týmů', kind: 'wait' };
  if (currentPhase(setup, t.lineups ?? {})?.id !== phaseId) return { text: 'Zápis před fází', kind: 'wait' };
  return { text: WRITING[status], kind: 'write' };
}

/** Stav řádku ligového zápisu. */
export function sheetChip(t: Training, r: LeagueSheetRow): Chip {
  if (r.state === 'done') return { text: 'Odehráno', kind: 'done' };
  if (r.state === 'playing') return { text: 'Hraje se', kind: 'play' };
  if (r.state === 'tieOnly') return { text: 'Jen při remíze', kind: 'wait' };
  if (r.state === 'skipped') return { text: 'Nehrálo se', kind: 'wait' };
  const setup = leagueSetup(t);
  const phase = setup ? phasesOf(setup).find((p) => p.id === r.phaseId) : undefined;
  const status = r.state === 'waiting' || !phase ? 'pending' : phaseStatus(phase, t.lineups ?? {});
  return phaseChip(t, r.phaseId, status) ?? { text: 'Hraje se', kind: 'play' };
}

/** Druh zápasu pod číslem: singl, zvolená disciplína; čtyřhra podle klíčů bez popisku. */
export function matchKindLabel(def: LeagueMatchDef | undefined, choice: DisciplineId | undefined): string {
  if (!def || def.kind !== 'pick') return '';
  if (def.singles) return 'Singl';
  if (def.choice) return choice ? choiceName(choice) : '';
  return '';
}

/** Tým se jmenuje po kapitánovi („Tým Hanžlík“). */
export const teamName = (captain: PlayerId, names: Record<PlayerId, string>): string => `Tým ${names[captain] ?? '?'}`;

/**
 * Výsledek dohrané simulace ligy na jeden řádek (sbalená odehraná kola v Rozpisu, 30. 11. 2026): body za zápasy
 * domácí : hosté včetně bodu za penalty, legy penalt a vítěz. Null, dokud liga nemá vítěze.
 */
export function leagueResult(t: Training, schedule: Schedule, names: Record<PlayerId, string>): { score: string; penalty: string | null; winner: string } | null {
  const sh = t.league ? leagueSheet(t, schedule) : null;
  if (!sh?.winner) return null;
  const home = teamName(sh.setup.homeCaptain, names);
  const guest = teamName(sh.setup.guestCaptain, names);
  const pen = sh.rows.find((r) => r.phaseId === 'pen');
  const penalty =
    sh.penalty?.winner && pen?.games ? `Penalty ${pen.games[0]} : ${pen.games[1]} (${pen.legs.map(([a, b]) => `${a}:${b}`).join(', ')})` : null;
  return {
    score: `${home} ${sh.points[0]} : ${sh.points[1]} ${guest}`,
    penalty,
    winner: `Vyhrál ${sh.winner === 'home' ? home : guest}`,
  };
}
