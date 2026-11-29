import type { LeagueSide, PenaltyShot, PlayerId } from './types';

/** Jeden leg penalt: skóre, střely, náhlá smrt a vítěz (null = leg běží). */
export interface PenaltyLeg {
  no: number;
  first: LeagueSide;
  home: number;
  guest: number;
  shots: PenaltyShot[];
  suddenDeath: boolean;
  winner: LeagueSide | null;
}
/** Příští střela, která se má zapsat. */
export interface PenaltyTurn {
  leg: number;
  seq: number;
  side: LeagueSide;
  shooter: PlayerId;
  keeper: PlayerId;
}
export interface PenaltyState {
  legs: PenaltyLeg[];
  next: PenaltyTurn | null;
  winner: LeagueSide | null;
  legsWon: Record<LeagueSide, number>;
}

const other = (s: LeagueSide): LeagueSide => (s === 'home' ? 'guest' : 'home');

/** Kdo střílí střelu `seq` legu, který začíná `first`: v dvojici nejdřív začínající strana. */
function turnOf(order: Record<LeagueSide, PlayerId[]>, n: number, no: number, first: LeagueSide, seq: number): PenaltyTurn {
  const side = seq % 2 === 0 ? first : other(first);
  const pair = Math.floor(seq / 2) % n;
  return { leg: no, seq, side, shooter: order[side][pair], keeper: order[other(side)][pair] };
}

/** Vítěz legu po `shots.length` střelách, nebo null. Čistá funkce skóre. */
function legWinner(home: number, guest: number, count: number, first: LeagueSide, n: number): LeagueSide | null {
  const regular = 2 * n;
  if (count < regular) {
    // zbývající střely stran: začínající střílí na sudých seq
    const firstTaken = Math.ceil(count / 2);
    const secondTaken = Math.floor(count / 2);
    const rem = (side: LeagueSide) => n - (side === first ? firstTaken : secondTaken);
    if (home > guest + rem('guest')) return 'home';
    if (guest > home + rem('home')) return 'guest';
    return null;
  }
  // po řádné části a po každé dokončené dvojici náhlé smrti
  if (count % 2 === 0 && home !== guest) return home > guest ? 'home' : 'guest';
  return null;
}

/**
 * Stav penalt BO3 z uložených střel. `order` = střelci obou stran v pořadí,
 * počet střelců je velikost menšího pořadí. Střely se řadí podle (leg, seq);
 * střela, která není přesně další na řadě (duplikát, mezera), se ignoruje.
 */
export function penaltyState(order: Record<LeagueSide, PlayerId[]>, first: LeagueSide, shots: PenaltyShot[]): PenaltyState {
  const n = Math.min(order.home.length, order.guest.length);
  const sorted = [...shots].sort((a, b) => a.leg - b.leg || a.seq - b.seq);
  const legsWon: Record<LeagueSide, number> = { home: 0, guest: 0 };
  const legs: PenaltyLeg[] = [];
  let matchWinner: LeagueSide | null = null;

  const open = (no: number): PenaltyLeg => {
    const l: PenaltyLeg = { no, first: no % 2 === 1 ? first : other(first), home: 0, guest: 0, shots: [], suddenDeath: false, winner: null };
    legs.push(l);
    return l;
  };
  let cur = n > 0 ? open(1) : null;

  for (const shot of sorted) {
    if (!cur || matchWinner) break;
    if (shot.leg !== cur.no || shot.seq !== cur.shots.length) continue;
    const t = turnOf(order, n, cur.no, cur.first, shot.seq);
    cur.shots.push(shot);
    if (shot.goal) cur[t.side] += 1;
    const count = cur.shots.length;
    cur.winner = legWinner(cur.home, cur.guest, count, cur.first, n);
    cur.suddenDeath = count > 2 * n || (count === 2 * n && cur.winner === null);
    if (cur.winner) {
      legsWon[cur.winner] += 1;
      if (legsWon[cur.winner] >= 2) {
        matchWinner = cur.winner;
        cur = null;
      } else {
        cur = open(cur.no + 1);
      }
    }
  }

  const next = cur && !matchWinner ? turnOf(order, n, cur.no, cur.first, cur.shots.length) : null;
  return { legs, next, winner: matchWinner, legsWon };
}

/** Poslední zapsaná střela (nejvyšší leg, seq) – pro Zpět. */
export function lastShot(shots: PenaltyShot[]): PenaltyShot | null {
  let best: PenaltyShot | null = null;
  for (const s of shots) if (!best || s.leg > best.leg || (s.leg === best.leg && s.seq > best.seq)) best = s;
  return best;
}
