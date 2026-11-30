import { useMemo } from 'react';
import { pauseStates } from '../../domain/queue';
import { buildSchedule } from '../../domain/schedule';
import type { Training } from '../../domain/types';
import { clockOf } from '../dates';
import { fmtDur, trainingQueue, useTick } from '../queue';
import { currentPause } from './FlowBar';

/** Poslední minuta pauzy: lišta zezlátne. */
const SOON_MS = 60_000;

/**
 * Lišta pauzy pod hlavičkou appky (27. 11. 2026, *rozhodnutí uživatele*, varianta C „Lišta“): na všech stránkách,
 * dokud pauza běžícího tréninku, kterého se účastním, neskončí. Pauza na řadě (utkání před ní se dohrávají):
 * „Pauza N min – začne, až se dohrají všechna utkání před ní“; běží: „Pauza do H:MM“ a odpočet; poslední minutu zlatě.
 * Pauza začne sama po dohrání utkání před ní (queue.ts), lišta jen ukazuje stav.
 */
export function PauseBanner({ training }: { training: Training | null }) {
  const schedule = useMemo(() => (training ? buildSchedule(training) : null), [training]);
  // Bez běžící pauzy stačí občas (začátek pauzy přinese změna dat); během pauzy odpočet po sekundě.
  const probe = training && schedule ? pauseStates(trainingQueue(training, Date.now(), schedule).queue, training.playTimes ?? {}, Date.now()) : [];
  const running = probe.some((p) => p.state === 'running');
  const now = useTick(running ? 1000 : 15_000, !!training);
  if (!training || !schedule) return null;
  const at = Math.max(now, Date.now());
  const { queue, states } = trainingQueue(training, at, schedule);
  const p = currentPause(queue, states, pauseStates(queue, training.playTimes ?? {}, at));
  if (!p) return null;
  if (p.state === 'waiting')
    return (
      <div className="pause-banner pre" role="status">
        <span className="pb-what">
          <span>
            <span className="pb-ic" aria-hidden="true">
              ❚❚{' '}
            </span>
            <b className="pb-word">Pauza</b> {p.min} min
          </span>
          <small>začne, až se dohrají všechna utkání před ní</small>
        </span>
      </div>
    );
  if (p.state !== 'running' || p.endsAt === undefined) return null;
  const left = Math.max(0, p.endsAt - at);
  const soon = left <= SOON_MS;
  return (
    <div className={`pause-banner${soon ? ' soon' : ''}`} role="timer" aria-label={`Pauza do ${clockOf(p.endsAt)}, zbývá ${fmtDur(left)}`}>
      <span className="pb-what">
        <span>
          <span className="pb-ic" aria-hidden="true">
            ❚❚{' '}
          </span>
          <b className="pb-word">Pauza</b>
          {soon ? ' končí' : ''}
        </span>
        <small>do {clockOf(p.endsAt)}</small>
      </span>
      <span className="pb-count">{fmtDur(left)}</span>
    </div>
  );
}
