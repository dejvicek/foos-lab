import { leagueSheet } from './leagueSheet';
import { TRAINING_ITEM, type ItemState, type QueueEntry } from './queue';
import type { Schedule, Training } from './types';

/**
 * Simulace ligy ještě nemá všechna utkání (30. 11. 2026): fáze čeká na zápis sestav (nebo na los týmů),
 * nebo po remíze chybí vítěz penalt. Kdo v ní hraje, se teprve rozhodne.
 */
export function leaguePending(t: Training, s: Schedule, queue: QueueEntry[]): boolean {
  if (queue.some((e) => e.kind === 'gate' && !e.open)) return true;
  return penaltiesPending(t, s);
}

/** Simulace ligy skončila remízou a penalty ještě nemají vítěze (zápasy jsou všechny odehrané). */
export function penaltiesPending(t: Training, s: Schedule): boolean {
  const sheet = t.league ? leagueSheet(t, s) : null;
  return !!sheet?.tie && !sheet.penalty?.winner;
}

/**
 * Trénink je dohraný (30. 11. 2026): všechna utkání skončila a simulace ligy nečeká na zápis sestav ani na penalty.
 * Fáze bez potvrzených sestav (i před losem týmů) ještě nemá utkání, proto nestačí „všechna utkání dohraná“.
 * Ukončený trénink (organizátor) je dohraný vždy; trénink bez utkání i bez fází ligy nemá co hrát – dohraný.
 */
export function trainingDone(t: Training, s: Schedule, queue: QueueEntry[], states: Map<string, ItemState>): boolean {
  if (t.playTimes?.[TRAINING_ITEM]?.endedAt !== undefined) return true;
  if (!queue.every((e) => e.kind !== 'item' || states.get(e.id)?.state === 'done')) return false;
  return !leaguePending(t, s, queue);
}
