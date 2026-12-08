import { lockThrough } from './customSchedule';
import { baseMatchId } from './matchFormat';
import { drillItemId } from './queue';
import { buildSchedule } from './schedule';
import { soloKey } from './solo';
import type { Schedule, Training } from './types';

/**
 * Nejvyšší číslo kola, ve kterém něco začalo (8. 12. 2026): utkání nebo cvičení má čas zahájení či hlášení
 * Připraven, zápas skóre (i v dalším legu), skupina cvičení výsledek, nebo je to kolo simulace ligy po losu.
 * 0 = nic. Úprava běžícího tréninku zamkne kola až po toto (PRD 4.6).
 */
export function startedRound(t: Training, s: Schedule): number {
  const times = t.playTimes ?? {};
  const began = (id: string) => {
    const x = times[id];
    return !!x && (x.startedAt !== undefined || x.endedAt !== undefined || Object.keys(x.ready ?? {}).length > 0);
  };
  const scored = new Set(Object.keys(t.scores).map(baseMatchId));
  let last = 0;
  for (const row of s.sections.flatMap((sec) => sec.rows)) {
    const no = row.roundNo;
    if (no === undefined || no <= last) continue;
    if (row.league && t.league) {
      last = no;
      continue;
    }
    const hit = row.cells.some((c, j) => {
      if (!c) return false;
      if (c.type === 'match') return began(c.match.id) || scored.has(c.match.id);
      if (!c.players.length) return false;
      if (began(drillItemId(row, j + 1, c.players))) return true;
      const metric = c.metric;
      return !!metric && c.players.some((p) => t.soloResults[p]?.[soloKey(metric, c.soloRound)] !== undefined);
    });
    if (hit) last = no;
  }
  return last;
}

/** Konfigurovatelný trénink se zamčenými koly až po poslední zahájené; jinak beze změny. */
export function lockStarted(t: Training): Training {
  if (t.format !== 'custom') return t;
  const s = buildSchedule(t);
  const no = startedRound(t, s);
  const locked = lockThrough(s, t.lockedRounds, no);
  return locked === t.lockedRounds ? t : { ...t, lockedRounds: locked };
}
