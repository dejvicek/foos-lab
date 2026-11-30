import { PENALTY_PHASE, keyLabel, keysPerTeam, leaguePhases, lineupKey } from './league';
import { penaltyState, type PenaltyState } from './penalty';
import { matchResult } from './simSheet';
import type { DisciplineId, LeagueSetup, LeagueSide, PlayerId, Schedule, Training } from './types';

/**
 * Ligový zápis simulace ligy: řádek na zápas v pořadí rozpisu a nakonec řádek penalt (jen při shodě bodů).
 * Domácí = tým A (písmena), hosté = tým B (čísla).
 */
export interface LeagueSheetRow {
  no: number;
  phaseId: string;
  label: string;
  discipline: DisciplineId | null;
  homeKeys?: string;
  guestKeys?: string;
  home: PlayerId[];
  guest: PlayerId[];
  /** writing = sestavy fáze ještě nejsou potvrzené, waiting = před losem, tieOnly = penalty, které se hrají jen při shodě. */
  state: 'done' | 'playing' | 'writing' | 'waiting' | 'tieOnly';
  points: [number, number] | null;
  games: [number, number] | null;
  legs: [number, number][];
}

export interface LeagueSheet {
  setup: LeagueSetup;
  rows: LeagueSheetRow[];
  points: [number, number];
  games: [number, number];
  penalty: PenaltyState | null;
  winner: LeagueSide | null;
  /** Všechny zápasy dohrané a body rovně: rozhodují penalty. */
  tie: boolean;
}

const keysOf = (side: LeagueSide, idx: number[]): string => idx.map((i) => keyLabel(side, i)).join(',');

export function leagueSheet(t: Training, schedule: Schedule): LeagueSheet | null {
  const setup = t.league;
  if (!setup) return null;
  const scores = t.scores ?? {};
  const phases = leaguePhases(setup.length, keysPerTeam(setup));
  const statusOf = new Map(
    schedule.sections.flatMap((s) => s.rows).flatMap((r) => (r.league ? [[r.league.phaseId, r.league.status] as const] : [])),
  );
  const points: [number, number] = [0, 0];
  const games: [number, number] = [0, 0];
  let done = 0;
  const rows: LeagueSheetRow[] = [];

  for (const phase of phases) {
    const status = statusOf.get(phase.id) ?? 'pending';
    for (const def of phase.matches) {
      const m = status === 'confirmed' ? schedule.matches.find((x) => x.block === 'sim' && x.round === def.no) : undefined;
      const keys = def.kind === 'keys' ? { homeKeys: keysOf('home', def.homeKeys), guestKeys: keysOf('guest', def.guestKeys) } : {};
      const base = { no: def.no, phaseId: phase.id, label: `Zápas ${def.no}`, ...keys };
      if (!m) {
        rows.push({ ...base, discipline: null, home: [], guest: [], state: status === 'pending' ? 'waiting' : 'writing', points: null, games: null, legs: [] });
        continue;
      }
      const r = matchResult(m, scores);
      // Potvrzené sestavy bez skóre: zápas je na řadě.
      const state = r.state === 'waiting' ? 'playing' : r.state;
      if (r.points) {
        points[0] += r.points[0];
        points[1] += r.points[1];
        done++;
      }
      if (r.games) {
        games[0] += r.games[0];
        games[1] += r.games[1];
      }
      rows.push({ ...base, discipline: m.discipline ?? null, home: m.sideA, guest: m.sideB, ...r, state });
    }
  }

  const tie = done === rows.length && points[0] === points[1];
  let penalty: PenaltyState | null = null;
  let winner: LeagueSide | null = null;
  let penRow: LeagueSheetRow = {
    no: setup.length === 'full' ? 11 : 5,
    phaseId: PENALTY_PHASE,
    label: 'Penalty',
    discipline: null,
    home: [],
    guest: [],
    state: 'tieOnly',
    points: null,
    games: null,
    legs: [],
  };

  if (tie) {
    const lh = t.lineups?.[lineupKey(PENALTY_PHASE, 'home')];
    const lg = t.lineups?.[lineupKey(PENALTY_PHASE, 'guest')];
    const confirmed = lh?.confirmedAt != null && lg?.confirmedAt != null;
    const order = { home: lh?.order ?? [], guest: lg?.order ?? [] };
    penalty = confirmed ? penaltyState(order, setup.penaltyFirst ?? 'home', t.penaltyShots ?? []) : null;
    const pw = penalty?.winner ?? null;
    if (pw) {
      points[pw === 'home' ? 0 : 1] += 1;
      winner = pw;
    }
    penRow = {
      ...penRow,
      // Pořadí se píše naslepo: jména až po potvrzení obou stran.
      home: confirmed ? order.home : [],
      guest: confirmed ? order.guest : [],
      state: pw ? 'done' : 'playing',
      points: pw ? (pw === 'home' ? [1, 0] : [0, 1]) : null,
      games: penalty ? [penalty.legsWon.home, penalty.legsWon.guest] : null,
      legs: penalty ? penalty.legs.filter((l) => l.shots.length).map((l): [number, number] => [l.home, l.guest]) : [],
    };
  } else if (done === rows.length) {
    winner = points[0] > points[1] ? 'home' : 'guest';
  }
  rows.push(penRow);
  return { setup, rows, points, games, penalty, winner, tie };
}
