import { legIds, matchState } from './matchFormat';
import { setScores } from './legState';
import type { MatchId, PlayerId, Schedule, Score } from './types';

/** Celé číslo ≥ 0, jinak null (prázdné, záporné, text, desetinné). */
export function parseScoreValue(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).trim());
  return Number.isInteger(n) && n >= 0 ? n : null;
}

export interface StatLine {
  legs: number;
  wins: number;
  gf: number;
  gc: number;
  loss: number;
  lossLegs: number;
  simM: number;
  simW: number;
}

export const emptyStat = (): StatLine => ({ legs: 0, wins: 0, gf: 0, gc: 0, loss: 0, lossLegs: 0, simM: 0, simW: 0 });

export interface StandingRow extends StatLine {
  playerId: PlayerId;
  diff: number;
}

export interface Standings {
  rows: StandingRow[];
  legsDone: number;
  sim: { teamA: number; teamB: number; played: number } | null;
}

/** Řazení PRD 5.5: rozdíl → výhry → góly+ → simW. */
export function compareStat(a: StatLine & { diff: number }, b: StatLine & { diff: number }): number {
  return b.diff - a.diff || b.wins - a.wins || b.gf - a.gf || b.simW - a.simW;
}

export interface StandingsOptions {
  /**
   * Legy simulace (formát v legech) jdou jako ligové do legů, výher a gólů – souhrn tréninku a Tvůj trénink
   * (26. 11. 2026, *rozhodnutí uživatele*). Bez volby (žebříček) se simulace počítá jen jako dohraný zápas.
   * Starší simulace v setech góly nemá, počítá se jen zápas.
   */
  simLegs?: boolean;
}

/** PRD 5.5: souhrn jednoho tréninku. */
export function computeStandings(
  schedule: Schedule,
  scores: Record<MatchId, Score>,
  attendees: PlayerId[],
  { simLegs = false }: StandingsOptions = {},
): Standings {
  // Přítomní + kdokoli ze zápasů (hráč, který odešel, zůstává se svými zamčenými zápasy).
  const everyone = [...attendees];
  for (const m of schedule.matches) for (const p of [...m.sideA, ...m.sideB]) if (!everyone.includes(p)) everyone.push(p);
  const stats = new Map<PlayerId, StatLine>(everyone.map((p) => [p, emptyStat()]));
  let legsDone = 0;
  const sim = { teamA: 0, teamB: 0, played: 0 };

  // Simulace v legech (18. 11. 2026): počítá se dohraný zápas – výhra týmu, ne legy ani góly (jako dřív sety).
  for (const m of schedule.matches) {
    if (m.block !== 'sim' || setScores(m)) continue;
    const st = matchState(m, scores);
    if (!st.over) continue;
    for (const p of [...m.sideA, ...m.sideB]) {
      const x = stats.get(p);
      if (!x) continue;
      x.simM++;
      if (st.winner === (m.sideA.includes(p) ? 'A' : 'B')) x.simW++;
    }
    sim.played++;
    if (st.winner === 'A') sim.teamA++;
    else if (st.winner === 'B') sim.teamB++;
  }

  // BO formát: každý odehraný leg se počítá zvlášť (legy, výhry, góly), jako dřív jeden leg na zápas.
  // Simulace v legech jen se simLegs, a pak jako liga (zápas už je ve simM / simW výše).
  for (const m of schedule.matches) for (const id of m.block === 'sim' && !setScores(m) && !simLegs ? [] : legIds(m)) {
    const s = scores[id];
    if (!s) continue;
    const ga = parseScoreValue(s.ga);
    const gb = parseScoreValue(s.gb);
    if (ga === null || gb === null) continue;
    // Ztráty jen u Daně za ztrátu (18. 11. 2026); starší ztráty jinde se nepočítají.
    const la = m.trackLosses ? parseScoreValue(s.la) : null;
    const lb = m.trackLosses ? parseScoreValue(s.lb) : null;

    const add = (players: PlayerId[], gf: number, gc: number, l: number | null) => {
      for (const p of players) {
        const x = stats.get(p);
        if (!x) continue;
        if (setScores(m)) {
          x.simM++;
          if (gf > gc) x.simW++;
        } else {
          x.legs++;
          x.gf += gf;
          x.gc += gc;
          if (gf > gc) x.wins++;
          if (l !== null) {
            x.loss += l;
            x.lossLegs++;
          }
        }
      }
    };
    add(m.sideA, ga, gb, la);
    add(m.sideB, gb, ga, lb);

    if (setScores(m)) {
      sim.played++;
      if (ga > gb) sim.teamA++;
      else if (gb > ga) sim.teamB++;
    } else {
      legsDone++;
    }
  }

  const rows: StandingRow[] = everyone.map((p) => {
    const x = stats.get(p)!;
    return { playerId: p, ...x, diff: x.gf - x.gc };
  });
  rows.sort(compareStat); // Array.prototype.sort je stabilní → shoda = pořadí přítomných

  return { rows, legsDone, sim: schedule.mode === 'team' ? sim : null };
}
