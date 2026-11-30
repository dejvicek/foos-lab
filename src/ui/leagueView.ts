import { keysPerTeam, leaguePhases, reconcileSetup, type LeagueMatchDef, type LeaguePhase } from '../domain/league';
import { currentPhase, phaseStatus } from '../domain/lineup';
import type { LeagueSheetRow } from '../domain/leagueSheet';
import { choiceName } from './components/LeagueLineup';
import type { DisciplineId, LeagueSetup, PhaseStatus, PlayerId, Training } from '../domain/types';

/** Štítek stavu fáze / zápasu ligy (návrh „Zápis o utkání“): barva podle druhu. */
export type ChipKind = 'done' | 'play' | 'write' | 'wait';
export interface Chip {
  text: string;
  kind: ChipKind;
}

const WRITING: Record<'choice' | 'guest' | 'home', string> = { choice: 'Volí domácí', guest: 'Píšou hosté', home: 'Píšou domácí' };

/** Týmy ligy srovnané s přítomnými; null před losem. */
export const leagueSetup = (t: Training): LeagueSetup | null => (t.league ? reconcileSetup(t.league, t.attendees) : null);

export const phasesOf = (s: LeagueSetup): LeaguePhase[] => leaguePhases(s.length, keysPerTeam(s));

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
