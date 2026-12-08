import { SIM_FORMATS, formatOf, withFormat } from './matchFormat';
import { PENALTY_PHASE, lineupKey, penaltyShooters, setupPhases, type LeagueMatchDef, type LeaguePhase } from './league';
import { matchId } from './schedule';
import type { DisciplineId, LeagueSetup, LeagueSide, Lineup, Match, MatchKind, PhaseStatus, PlayerId, Training } from './types';

type Lineups = Record<string, Lineup>;

export type LineupError = {
  code: 'missing' | 'notInTeam' | 'samePhase' | 'twoKeys' | 'twoSingles' | 'orderCount' | 'order' | 'confirmed';
  player?: PlayerId;
};

const confirmed = (l?: Lineup): boolean => l?.confirmedAt != null;
const hasChoice = (p: LeaguePhase): boolean => p.matches.some((m) => m.kind === 'pick' && m.choice);
const phasesOf = (s: LeagueSetup): LeaguePhase[] => setupPhases(s);
const teamOf = (s: LeagueSetup, side: LeagueSide): PlayerId[] => (side === 'home' ? s.home : s.guest);

/** Stav fáze v pořadí psaní: volba domácích → hosté → domácí → potvrzeno. */
export function phaseStatus(phase: LeaguePhase, lineups: Lineups): PhaseStatus {
  const h = lineups[lineupKey(phase.id, 'home')];
  const g = lineups[lineupKey(phase.id, 'guest')];
  if (confirmed(h) && confirmed(g)) return 'confirmed';
  if (hasChoice(phase) && !h?.choice) return 'choice';
  return confirmed(g) ? 'home' : 'guest';
}

/** Penalty: pořadí obou stran se píše naslepo, dokud nejsou potvrzena obě. */
export function penaltyStatus(lineups: Lineups): 'blind' | 'confirmed' {
  return confirmed(lineups[lineupKey(PENALTY_PHASE, 'home')]) && confirmed(lineups[lineupKey(PENALTY_PHASE, 'guest')]) ? 'confirmed' : 'blind';
}

/** První nepotvrzená fáze zápasů; null, když jsou všechny potvrzené. */
export function currentPhase(setup: LeagueSetup, lineups: Lineups): LeaguePhase | null {
  return phasesOf(setup).find((p) => phaseStatus(p, lineups) !== 'confirmed') ?? null;
}

/** Může strana sestavu potvrdit? Potvrzená je finální. */
export function canConfirm(setup: LeagueSetup, lineups: Lineups, phaseId: string, side: LeagueSide): boolean {
  if (confirmed(lineups[lineupKey(phaseId, side)])) return false;
  if (phaseId === PENALTY_PHASE) return true;
  const phase = phasesOf(setup).find((p) => p.id === phaseId);
  if (!phase) return false;
  if (side === 'guest') return !hasChoice(phase) || !!lineups[lineupKey(phaseId, 'home')]?.choice;
  return confirmed(lineups[lineupKey(phaseId, 'guest')]);
}

/** Počet hráčů na straně: dle zvolené disciplíny (2ball 2, 4 na 4 4, Goalie War / singl 1). */
export function pickSize(def: LeagueMatchDef, choice?: DisciplineId): number {
  if (def.kind === 'keys') return def.homeKeys.length;
  if (choice === 'twoBall') return 2;
  if (choice === 'fourOnFour') return 4;
  if (choice === 'goalieWar' || choice === 'singles') return 1;
  return def.size;
}

/**
 * Kolik různých hráčů strana potřebuje na fázi (8. 12. 2026): hráč hraje ve fázi nejvýš jeden zápas. Dokud domácí
 * nezvolili disciplínu, počítá se ta menší (2ball 2, Goalie War / singl 1).
 */
export function phaseNeed(phase: LeaguePhase, choice?: DisciplineId): number {
  return phase.matches.reduce(
    (n, def) => n + (def.kind === 'pick' && def.choice && !choice ? Math.min(...def.choice.map((c) => pickSize(def, c))) : pickSize(def, choice)),
    0,
  );
}

/** Hráči strany v zápase podle sestavy (klíče, nebo volba). */
function playersOf(def: LeagueMatchDef, side: LeagueSide, l: Lineup | undefined): (PlayerId | null | undefined)[] {
  if (def.kind === 'keys') return (side === 'home' ? def.homeKeys : def.guestKeys).map((i) => l?.keys?.[i]);
  return l?.picks?.[def.no] ?? [];
}

export function validateLineup(setup: LeagueSetup, lineups: Lineups, phaseId: string, side: LeagueSide, draft: Lineup): LineupError | null {
  if (confirmed(lineups[lineupKey(phaseId, side)])) return { code: 'confirmed' };
  const team = teamOf(setup, side);

  if (phaseId === PENALTY_PHASE) {
    const order = draft.order ?? [];
    if (order.length !== penaltyShooters(setup)) return { code: 'orderCount' };
    const out = order.find((p) => !team.includes(p));
    if (out) return { code: 'notInTeam', player: out };
    const dup = order.find((p, i) => order.indexOf(p) !== i);
    return dup ? { code: 'order', player: dup } : null;
  }

  const phase = phasesOf(setup).find((p) => p.id === phaseId);
  if (!phase) return { code: 'missing' };
  const choice = side === 'home' ? draft.choice : lineups[lineupKey(phaseId, 'home')]?.choice;

  // úplnost a členství v týmu (klíčový konflikt má přednost před samePhase)
  const seen: PlayerId[] = [];
  for (const def of phase.matches) {
    if (def.kind === 'pick' && def.choice && !choice) return { code: 'missing' };
    const need = def.kind === 'keys' ? def.homeKeys.length : pickSize(def, choice);
    const ps = playersOf(def, side, draft);
    if (ps.length !== need || ps.some((p) => !p)) return { code: 'missing' };
    for (const p of ps as PlayerId[]) {
      if (!team.includes(p)) return { code: 'notInTeam', player: p };
      seen.push(p);
    }
  }

  // klíče napříč celým zápasem: hráč nejvýš na jednom
  const keyOf = new Map<PlayerId, number>();
  const rows = [...Object.entries(lineups).filter(([key]) => key.endsWith(`|${side}`) && key !== lineupKey(phaseId, side)).map(([, l]) => l), draft];
  for (const l of rows) {
    for (const [i, p] of (l.keys ?? []).entries()) {
      if (!p) continue;
      if (keyOf.has(p) && keyOf.get(p) !== i) return { code: 'twoKeys', player: p };
      keyOf.set(p, i);
    }
  }

  // stejný hráč ve dvou zápasech (nebo dvakrát v jednom) jedné fáze
  const dup = seen.find((p, i) => seen.indexOf(p) !== i);
  if (dup) return { code: 'samePhase', player: dup };

  // singly (zápasy se singles: true): hráč nejvýš jednou
  const singles: PlayerId[] = [];
  for (const ph of phasesOf(setup)) {
    const l = ph.id === phaseId ? draft : lineups[lineupKey(ph.id, side)];
    if (!l || (ph.id !== phaseId && !confirmed(l))) continue;
    for (const def of ph.matches) {
      if (def.kind !== 'pick' || !def.singles) continue;
      for (const p of l.picks?.[def.no] ?? []) {
        if (singles.includes(p)) return { code: 'twoSingles', player: p };
        singles.push(p);
      }
    }
  }
  return null;
}

/** Předvyplnění klíčů: poslední držitelé z potvrzených fází před danou fází. */
export function keyHolders(setup: LeagueSetup, lineups: Lineups, side: LeagueSide, beforePhase: string): (PlayerId | null)[] {
  const phases = phasesOf(setup);
  const count = Math.max(...phases.flatMap((p) => p.matches.flatMap((m) => (m.kind === 'keys' ? (side === 'home' ? m.homeKeys : m.guestKeys) : []))), 1) + 1;
  const out: (PlayerId | null)[] = Array.from({ length: count }, () => null);
  for (const p of phases) {
    if (p.id === beforePhase) break;
    const l = lineups[lineupKey(p.id, side)];
    if (!confirmed(l)) continue;
    (l!.keys ?? []).forEach((pl, i) => {
      if (pl && i < count) out[i] = pl;
    });
  }
  return out;
}

/** Zápasy potvrzených fází; stůl = pořadí zápasu ve fázi, domácí = strana A. */
export function leagueMatches(t: Training, setup: LeagueSetup): Match[] {
  const lineups = t.lineups ?? {};
  const base: DisciplineId = setup.length === 'full' ? 'simFull' : 'simShort';
  const out: Match[] = [];
  for (const phase of phasesOf(setup)) {
    if (phaseStatus(phase, lineups) !== 'confirmed') continue;
    const h = lineups[lineupKey(phase.id, 'home')];
    const g = lineups[lineupKey(phase.id, 'guest')];
    phase.matches.forEach((def, idx) => {
      const a = playersOf(def, 'home', h) as PlayerId[];
      const b = playersOf(def, 'guest', g) as PlayerId[];
      const choice = def.kind === 'pick' && def.choice ? h?.choice : undefined;
      const kind: MatchKind = a.length === 1 ? 'singles' : a.length === 4 ? 'quads' : 'doubles';
      const own = choice === 'twoBall' || choice === 'fourOnFour';
      const m: Match = {
        id: matchId('sim', def.no, idx + 1, a, b),
        block: 'sim',
        round: def.no,
        table: idx + 1,
        kind,
        sideA: a,
        sideB: b,
        discipline: choice ?? base,
      };
      out.push(withFormat(m, own ? SIM_FORMATS[0] : formatOf(t.matchFormats, base)));
    });
  }
  return out;
}
