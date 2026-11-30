import { lineupKey, PENALTY_PHASE, reconcileSetup } from './league';
import { currentPhase, phaseStatus } from './lineup';
import { penaltiesPending } from './finished';
import type { Cell, LeagueSide, Match, Player, PlayerId, Schedule, ScheduleRow, Training } from './types';

export interface Viewer {
  playerId: PlayerId | null;
  isAdmin: boolean;
  /** Organizátor (10. 11. 2026): zakládá tréninky a spravuje ty své. */
  isOrganizer?: boolean;
}

/** Kdo se dívá: organizátor podle soupisky (změna adminem platí hned, archivovaný organizátorem není). */
export function viewerOf(playerId: PlayerId | null, isAdmin: boolean, players: Player[]): Viewer {
  const p = players.find((x) => x.id === playerId);
  return { playerId, isAdmin, isOrganizer: !!p?.organizer && !p.archived };
}

/** Admin se může dívat jako jiná role (23. 11. 2026, *rozhodnutí uživatele*): jen zobrazení, databáze ho dál zná jako admina. */
export type ViewAsRole = 'admin' | 'organizer' | 'player';
/** … nebo jako konkrétní hráč ze soupisky (30. 11. 2026, *pokyn uživatele*): appka se chová, jako by byl přihlášený on. */
export type ViewAs = ViewAsRole | { player: PlayerId };

/** Pohled jako zvolená role – jen snižuje oprávnění a jen adminovi; kdo admin není, zůstává beze změny. */
export function viewAsRole(v: Viewer, as: ViewAsRole): Viewer {
  if (!v.isAdmin || as === 'admin') return v;
  return { ...v, isAdmin: false, isOrganizer: as === 'organizer' };
}

/** Hráč, za kterého se admin dívá – jen aktivní hráč soupisky; jinak null. */
export function viewAsPlayer(as: ViewAs, players: Player[]): Player | null {
  if (typeof as === 'string') return null;
  return players.find((p) => p.id === as.player && !p.archived) ?? null;
}

/** Platný pohled: hráč, který už na soupisce není nebo je archivovaný, → zpět admin (uložená volba zůstane). */
export const effectiveViewAs = (as: ViewAs, players: Player[]): ViewAs => (typeof as === 'string' || viewAsPlayer(as, players) ? as : 'admin');

/**
 * Kdo se dívá při pohledu „jako“: role jen sníží oprávnění, konkrétní hráč = jeho id, bez admina, organizátor podle
 * soupisky. Jen pro admina; databáze ho dál zná jako admina, takže zápisy procházejí.
 */
export function viewerAs(v: Viewer, as: ViewAs, players: Player[]): Viewer {
  if (typeof as === 'string') return viewAsRole(v, as);
  const p = v.isAdmin ? viewAsPlayer(as, players) : null;
  return p ? { playerId: p.id, isAdmin: false, isOrganizer: !!p.organizer } : v;
}

/** Zakládat tréninky smí jen admin a organizátor (10. 11. 2026, zrcadlí politiku „insert“ v databázi). */
export const canCreateTraining = (v: Viewer): boolean => v.isAdmin || (!!v.isOrganizer && v.playerId !== null);

export interface Assignment {
  row: ScheduleRow;
  role: 'play' | 'referee' | 'wait';
  /** Stůl (1…), u kterého hráč hraje nebo rozhoduje. */
  table?: number;
  match?: Match;
  group?: Extract<Cell, { type: 'group' }>;
}

/** Všechna hrací kola rozpisu a co v nich daný hráč dělá (PRD 4.7 „Můj stůl“). */
export function myAssignments(s: Schedule, playerId: PlayerId): Assignment[] {
  const out: Assignment[] = [];
  for (const sec of s.sections)
    for (const row of sec.rows) {
      if (row.kind === 'break') continue;
      let a: Assignment = { row, role: 'wait' };
      row.cells.forEach((c, j) => {
        if (!c) return;
        if (c.type === 'match') {
          if ([...c.match.sideA, ...c.match.sideB].includes(playerId)) a = { row, role: 'play', table: j + 1, match: c.match };
          else if (c.match.referee === playerId && a.role === 'wait') a = { row, role: 'referee', table: j + 1, match: c.match };
        } else if (c.players.includes(playerId)) a = { row, role: 'play', table: j + 1, group: c };
      });
      out.push(a);
    }
  return out;
}

const attends = (v: Viewer, t: Training) => v.playerId !== null && t.attendees.includes(v.playerId);

/** Admin, nebo organizátor, který trénink založil: nastavení, mazání a zápis všech výsledků (zrcadlí is_creator). */
export const canManage = (v: Viewer, t: Training): boolean => v.isAdmin || (!!v.isOrganizer && !!t.createdBy && t.createdBy === v.playerId);

/** Smí zapsat skóre zápasu? (zrcadlí can_write_score v databázi) */
export function canWriteMatch(v: Viewer, m: Match, t: Training): boolean {
  if (canManage(v, t)) return true;
  if (!attends(v, t)) return false;
  if ([...m.sideA, ...m.sideB].includes(v.playerId!)) return true;
  return t.format === 'custom' && m.referee === v.playerId;
}

/** Smí psát sestavu strany ligy? Kapitán strany, který trénuje, nebo canManage (zrcadlí can_write_lineup). */
export function canWriteLineup(v: Viewer, t: Training, side: LeagueSide): boolean {
  if (!t.league) return false;
  if (canManage(v, t)) return true;
  const captain = side === 'home' ? t.league.homeCaptain : t.league.guestCaptain;
  return v.playerId !== null && v.playerId === captain && attends(v, t);
}

/**
 * Musí teď přihlášený zapsat něco za svou stranu simulace ligy (30. 11. 2026, tečka u Moje hry)? Kapitán strany, nebo
 * canManage, který v ní hraje: volba disciplíny (domácí první), zápis aktuální fáze (hosté → domácí), nebo po remíze
 * pořadí na penalty. Null = nic nečeká (nebo čeká soupeř).
 */
export function lineupTurn(v: Viewer, t: Training, s: Schedule): 'choice' | 'lineup' | 'penalty' | null {
  if (!t.league || !v.playerId) return null;
  const setup = reconcileSetup(t.league, t.attendees);
  const side: LeagueSide | null = setup.home.includes(v.playerId) ? 'home' : setup.guest.includes(v.playerId) ? 'guest' : null;
  if (!side || !canWriteLineup(v, t, side)) return null;
  const lineups = t.lineups ?? {};
  if (penaltiesPending(t, s)) return lineups[lineupKey(PENALTY_PHASE, side)]?.confirmedAt != null ? null : 'penalty';
  const cur = currentPhase(setup, lineups);
  if (!cur || lineups[lineupKey(cur.id, side)]?.confirmedAt != null) return null;
  const st = phaseStatus(cur, lineups);
  if (st === 'choice') return side === 'home' ? 'choice' : null;
  return (st === 'home') === (side === 'home') ? 'lineup' : null;
}

/** Smí ťukat penalty? canManage, kapitán, nebo hráč z potvrzeného pořadí (zrcadlí can_tap_penalty). */
export function canTapPenalty(v: Viewer, t: Training): boolean {
  if (!t.league) return false;
  if (canManage(v, t)) return true;
  if (v.playerId === null) return false;
  if (v.playerId === t.league.homeCaptain || v.playerId === t.league.guestCaptain) return true;
  return (['home', 'guest'] as const).some((side) => {
    const l = t.lineups?.[lineupKey(PENALTY_PHASE, side)];
    return l?.confirmedAt != null && !!l.order?.includes(v.playerId!);
  });
}

/**
 * Smí přihlásit připravenost (18. 11. 2026, zrcadlí can_mark_ready)? Zápas: hráč své strany, rozhodčí
 * a organizátor kteroukoli stranu. Cvičení: hráč za sebe i za spoluhráče ze skupiny u stolu (20. 11. 2026,
 * *rozhodnutí uživatele*; jeden telefon u stolu stačí), organizátor za kohokoli.
 */
export function canMarkReady(v: Viewer, t: Training, e: { match?: Match; players: PlayerId[] }, key: string): boolean {
  if (canManage(v, t)) return true;
  if (!attends(v, t)) return false;
  if (!e.match) return e.players.includes(v.playerId!) && e.players.includes(key);
  const side = key === 'A' ? e.match.sideA : key === 'B' ? e.match.sideB : null;
  if (!side) return false;
  return side.includes(v.playerId!) || (t.format === 'custom' && e.match.referee === v.playerId);
}

/** Smí zapsat výsledek cvičení hráče `playerId` ve skupině `group`? (zrcadlí can_write_solo) */
export function canWriteSolo(v: Viewer, group: PlayerId[], playerId: PlayerId, t: Training): boolean {
  if (canManage(v, t)) return true;
  if (!attends(v, t)) return false;
  if (playerId === v.playerId) return true;
  return t.format === 'custom' && group.includes(v.playerId!);
}
