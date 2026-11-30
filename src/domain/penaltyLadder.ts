import { resolveRange, MIN_TRAININGS, type LadderRange } from './ladder';
import { isClub } from './practice';
import { penaltyState } from './penalty';
import type { PenaltyShot, PlayerId, Training } from './types';

export interface PenaltyRow {
  playerId: PlayerId;
  shootouts: number;
  shots: number;
  goals: number;
  faced: number;
  saves: number;
  /** (góly + chycené) / (střely + čelené); null bez střel. */
  rate: number | null;
  /** Méně než MIN_TRAININGS rozstřelů – pod čarou. */
  low: boolean;
}

/** Platné střely tréninku: podle pořadí střelců (ignoruje duplikáty a mezery), bez sestav všechny uložené. */
function validShots(t: Training): PenaltyShot[] {
  const home = t.lineups?.['pen|home']?.order;
  const guest = t.lineups?.['pen|guest']?.order;
  if (!home?.length || !guest?.length) return t.penaltyShots ?? [];
  return penaltyState({ home, guest }, t.league?.penaltyFirst ?? 'home', t.penaltyShots ?? []).legs.flatMap((l) => l.shots);
}

/** Žebříček Simulace ligy – penalty (jen klubové tréninky v období). */
export function computePenaltyLadder(trainings: Training[], range: LadderRange, today: string): PenaltyRow[] {
  const r = resolveRange(range, today);
  const acc = new Map<PlayerId, PenaltyRow>();
  const row = (id: PlayerId): PenaltyRow => {
    let x = acc.get(id);
    if (!x) acc.set(id, (x = { playerId: id, shootouts: 0, shots: 0, goals: 0, faced: 0, saves: 0, rate: null, low: true }));
    return x;
  };
  for (const t of trainings) {
    if (!isClub(t) || (r.from !== null && t.date < r.from) || (r.to !== null && t.date > r.to)) continue;
    const shots = validShots(t);
    const shooters = new Set<PlayerId>();
    for (const s of shots) {
      const a = row(s.shooter);
      a.shots += 1;
      if (s.goal) a.goals += 1;
      shooters.add(s.shooter);
      const k = row(s.keeper);
      k.faced += 1;
      if (!s.goal) k.saves += 1;
    }
    for (const id of shooters) row(id).shootouts += 1;
  }
  const rows = [...acc.values()].map((x) => ({
    ...x,
    rate: x.shots + x.faced ? (x.goals + x.saves) / (x.shots + x.faced) : null,
    low: x.shootouts < MIN_TRAININGS,
  }));
  const rate = (x: PenaltyRow) => x.rate ?? -1;
  return rows.sort((a, b) => rate(b) - rate(a) || b.goals - a.goals || b.shootouts - a.shootouts);
}
