import { computeStandings } from './standings';
import { keysPerTeam, leagueLength, leaguePhases, newSetup, reconcileSetup } from './league';
import { leagueMatches, phaseStatus } from './lineup';
import { TRAINING_ITEM, type ItemState, type QueueEntry } from './queue';
import type { Cell, LeagueSetup, Match, PlayerId, Schedule, ScheduleRow, TableCount, Training } from './types';

/** Pořadí přítomných podle souhrnu tréninku (jako simTeamsFor v režimu performance) – jen pro náhled týmů před losem. */
export function leagueRanking(t: Training, leagueMatches: Match[]): PlayerId[] {
  const partial = { mode: 'team', matches: leagueMatches } as Parameters<typeof computeStandings>[0];
  return computeStandings(partial, t.scores ?? {}, t.attendees).rows.map((r) => r.playerId);
}

/**
 * Týmy ligy: po losu uložené (srovnané s přítomnými, kapitáni a týmy se se skóre nemění),
 * před losem náhled z pořadí (domácí = první tým).
 */
export function leagueSetupOf(t: Training, ranked: PlayerId[]): LeagueSetup {
  if (t.league) return reconcileSetup(t.league, t.attendees);
  const planned = (t.plan?.simFull ?? 0) > 0 ? 'full' : 'short';
  const length = planned === 'full' && t.attendees.length >= 8 ? 'full' : 'short';
  return newSetup(length, ranked, true, 0);
}

/** Zápasy rozpisu před první fází ligy (z nich se počítá pořadí pro týmy). */
const matchesBeforeLeague = (s: Schedule): Match[] => {
  const out: Match[] = [];
  for (const row of s.sections.flatMap((x) => x.rows)) {
    if (row.league) break;
    for (const c of row.cells) if (c?.type === 'match' && c.match.block === 'league') out.push(c.match);
  }
  return out;
};

/**
 * Los ligy je na řadě (spec 29. 11. 2026): trénink má simulaci ligy, los ještě neproběhl, trénink je zahájený
 * a všechna utkání před první fází ligy skončila. Los (domácí, čas) dodá volající – doména nečte hodiny ani náhodu.
 */
export function leagueDrawDue(t: Training, queue: QueueEntry[], states: Map<string, ItemState>): boolean {
  if (t.league) return false;
  const gate = queue.findIndex((e) => e.kind === 'gate');
  if (gate < 0) return false;
  const started = t.playTimes?.[TRAINING_ITEM]?.startedAt !== undefined || [...states.values()].some((x) => x.startedAt !== undefined);
  if (!started) return false;
  return queue.slice(0, gate).every((e) => e.kind !== 'item' || states.get(e.id)?.state === 'done');
}

/** Týmy, kapitáni a domácí ligy z pořadí po utkáních před simulací; délka podle plánu a přítomných. */
export function drawLeague(t: Training, s: Schedule, homeIsFirst: boolean, at: number): LeagueSetup {
  const planned = (t.plan?.simFull ?? 0) > 0 ? 'full' : 'short';
  return newSetup(leagueLength(planned, t.attendees.length), leagueRanking(t, matchesBeforeLeague(s)), homeIsFirst, at);
}

/** Řádek na fázi ligy; zápasy jen potvrzených fází (jinak prázdné buňky), před losem všechny fáze `pending`. */
export function leagueRows(t: Training, setup: LeagueSetup, start: number, phaseMin: number, tables: TableCount): ScheduleRow[] {
  const lineups = t.lineups ?? {};
  const drawn = !!t.league;
  const matches = drawn ? leagueMatches(t, setup) : [];
  const team = [...setup.home, ...setup.guest];
  return leaguePhases(setup.length, keysPerTeam(setup)).map((phase, i) => {
    const nos = new Set(phase.matches.map((d) => d.no));
    const ms = matches.filter((m) => nos.has(m.round));
    const playing = new Set(ms.flatMap((m) => [...m.sideA, ...m.sideB]));
    const cells: (Cell | null)[] = Array.from({ length: tables }, (_, j) => (ms[j] ? { type: 'match' as const, match: ms[j] } : null));
    return {
      discipline: setup.length === 'full' ? 'simFull' : 'simShort',
      time: start + i * phaseMin,
      label: phase.label,
      kind: 'matches' as const,
      cells,
      waiting: ms.length ? team.filter((p) => !playing.has(p)) : [],
      league: { phaseId: phase.id, status: drawn ? phaseStatus(phase, lineups) : ('pending' as const) },
    };
  });
}
