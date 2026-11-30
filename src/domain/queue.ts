import { resolveRange, type LadderRange, type LadderView } from './ladder';
import type { DisciplineId, Match, PlayerId, PlayTime, PlayTimes, Schedule, ScheduleRow, Training } from './types';

/**
 * Aktivní utkání a Zdržovači (PRD 4.8). Fronta = pořadí z rozpisu; utkání je aktivní, když jsou
 * všichni jeho hráči volní a je volný stůl. Plánované časy rozpisu se nepoužívají; začátek tréninku
 * je první zahájení. Čas v ms (epoch); „teď“ dodává volající, doména nečte hodiny.
 */
export type QueueEntry =
  | { kind: 'item'; id: string; players: PlayerId[]; table: number; label: string; group: boolean; match?: Match; discipline?: DisciplineId }
  | { kind: 'pause'; min: number; label: string }
  /** Brána před fází simulace ligy: otevřená = obě sestavy potvrzené (`open`); jinak fáze čeká na zápis sestav. */
  | { kind: 'gate'; phaseId: string; open: boolean };

export type ItemStateKind = 'queued' | 'ready' | 'playing' | 'done';

export interface ItemState {
  id: string;
  /** Stůl, na kterém se utkání hraje / je vypsané (může se lišit od rozpisu). */
  table: number | null;
  /** Kdy se utkání stalo aktivním (null = zatím nelze určit). */
  activeAt: number | null;
  startedAt?: number;
  endedAt?: number;
  /** Kdo je připravený a odkdy (strana A / B, u cvičení hráč). */
  ready?: Record<string, number>;
  state: ItemStateKind;
  /** U neaktivního utkání: hráči, kteří ještě hrají / čekají na dřívější utkání. */
  blockedBy?: PlayerId[];
  /** Čeká na zahájení tréninku (organizátor), nebo na pauzu (začne sama po dohrání utkání před ní). */
  waitingFor?: 'training' | 'pause' | 'lineup';
}

/**
 * ID utkání ve cvičení: kolo, stůl a hráči skupiny (hráči v ID kvůli právům zápisu jako u zápasů).
 * Kolo je v ID ve stálém tvaru „Kolo N“ (tak se ukládalo před přejmenováním na „N. kolo“),
 * u klasických řádků bez čísla kola jejich název.
 */
export const drillItemId = (row: Pick<ScheduleRow, 'label' | 'roundNo'>, table: number, players: PlayerId[]) =>
  `drill|${row.roundNo !== undefined ? `Kolo ${row.roundNo}` : row.label}|${table}|${players.join('+')}`;

/** Fronta utkání z rozpisu: kolo po kole, stůl po stole; pauzy jako přehrady; závěrečný zápis se nepočítá. */
export function queueOf(s: Schedule): QueueEntry[] {
  const rows = s.sections.flatMap((sec) => sec.rows);
  const out: QueueEntry[] = [];
  rows.forEach((row, i) => {
    if (row.league) out.push({ kind: 'gate', phaseId: row.league.phaseId, open: row.league.status === 'confirmed' });
    if (row.kind === 'break') {
      if (row.label === 'Pauza') out.push({ kind: 'pause', min: Math.max(0, (rows[i + 1]?.time ?? row.time) - row.time), label: row.label });
      return;
    }
    row.cells.forEach((c, j) => {
      if (!c) return;
      if (c.type === 'match')
        out.push({ kind: 'item', id: c.match.id, players: [...c.match.sideA, ...c.match.sideB], table: j + 1, label: row.label, group: false, match: c.match });
      else if (c.players.length)
        out.push({ kind: 'item', id: drillItemId(row, j + 1, c.players), players: c.players, table: j + 1, label: row.label, group: true, discipline: c.discipline });
    });
  });
  return out;
}

/**
 * Projde frontu v pořadí a určí, kdy se které utkání stalo aktivním a na kterém stole.
 * Stůl z rozpisu má přednost, jiný volný stůl jen když utkání pustí na hru dřív.
 */
export function runQueue(queue: QueueEntry[], times: PlayTimes, tables: number[], nowMs: number): Map<string, ItemState> {
  const out = new Map<string, ItemState>();
  // Ukončený trénink (konec u zahájení tréninku): vše odehrané, i bez časů jednotlivých utkání.
  if (times[TRAINING_ITEM]?.endedAt !== undefined) {
    for (const e of queue) {
      if (e.kind !== 'item') continue;
      const tm = times[e.id] ?? {};
      out.set(e.id, { id: e.id, table: e.table, activeAt: null, ...(tm.startedAt !== undefined ? { startedAt: tm.startedAt } : {}), ...(tm.endedAt !== undefined ? { endedAt: tm.endedAt } : {}), state: 'done' });
    }
    return out;
  }
  const origin = trainingStart(queue, times);
  const startMs = origin ?? nowMs;
  // null = obsazený / zaneprázdněný na neurčito
  const tableFree = new Map<number, number | null>(tables.map((t) => [t, startMs]));
  const playerFree = new Map<PlayerId, number | null>();
  // Odkdy smí utkání začít: zahájení tréninku, po pauze její konec / ruční spuštění kola.
  let barrier: number | null = origin;
  let waitingFor: 'training' | 'pause' | 'lineup' | undefined = origin === null ? 'training' : undefined;
  let k = 0;
  const ends = pauseEnds(queue, times);
  // Položky od poslední brány (= předchozí fáze ligy): konec posledního a zda všechny skončily.
  let seenGate = false;
  let sinceEnd = 0;
  let sinceDone = true;

  for (const e of queue) {
    if (e.kind === 'gate') {
      if (barrier !== null) {
        if (!e.open) {
          // Sestavy nejsou potvrzené: vše za bránou čeká na zápis (jako nezačatá pauza).
          barrier = null;
          waitingFor = 'lineup';
        } else if (seenGate) {
          // Fáze začne nejdřív po konci všech utkání předchozí fáze; dokud některé nekončí, čeká bez důvodu
          // (waitingFor zůstává nenastavené – Moje hry ukáže jen „čeká na hráče“).
          if (sinceDone) barrier = Math.max(barrier, sinceEnd);
          else {
            barrier = null;
            waitingFor = undefined;
          }
        }
      }
      seenGate = true;
      sinceEnd = 0;
      sinceDone = true;
      continue;
    }
    if (e.kind === 'pause') {
      const end = ends[k++];
      if (barrier !== null) {
        barrier = end;
        waitingFor = end === null ? 'pause' : undefined;
      }
      continue;
    }
    const tm = times[e.id] ?? {};
    const busy = e.players.filter((p) => playerFree.get(p) === null);
    const pf = busy.length ? null : Math.max(startMs, ...e.players.map((p) => playerFree.get(p) ?? startMs));

    // Kdy a kde by utkání mohlo začít.
    let table: number | null = null;
    let activeAt: number | null = null;
    if (barrier !== null && pf !== null) {
      const base = Math.max(barrier, pf);
      const when = (t: number) => {
        const f = tableFree.get(t);
        return f === null || f === undefined ? null : Math.max(base, f);
      };
      const planned = tableFree.has(e.table) ? when(e.table) : null;
      let best: { t: number; at: number } | null = planned !== null ? { t: e.table, at: planned } : null;
      for (const t of tables) {
        const w = when(t);
        if (w !== null && (best === null || w < best.at)) best = { t, at: w };
      }
      if (best) ({ t: table, at: activeAt } = best);
    }

    let state: ItemStateKind;
    if (tm.startedAt !== undefined) {
      // Zahájené: čekání nejvýš do zahájení (kdo začal dřív, nečekal).
      activeAt = activeAt === null ? tm.startedAt : Math.min(activeAt, tm.startedAt);
      table = table ?? e.table;
      state = tm.endedAt !== undefined ? 'done' : 'playing';
    } else if (activeAt !== null) state = activeAt <= nowMs ? 'ready' : 'queued';
    else state = 'queued';

    const end = tm.startedAt !== undefined && tm.endedAt !== undefined ? tm.endedAt : null;
    if (end === null) sinceDone = false;
    else sinceEnd = Math.max(sinceEnd, end);
    // Vypsané / hrané utkání drží stůl i hráče do konce; neaktivní drží hráče (pořadí se nepřeskakuje).
    if (table !== null && (activeAt !== null || tm.startedAt !== undefined)) tableFree.set(table, end);
    for (const p of e.players) playerFree.set(p, end);

    out.set(e.id, {
      id: e.id,
      table: activeAt !== null || tm.startedAt !== undefined ? table : null,
      activeAt,
      ...(tm.ready && Object.keys(tm.ready).length ? { ready: tm.ready } : {}),
      ...(tm.startedAt !== undefined ? { startedAt: tm.startedAt } : {}),
      ...(tm.endedAt !== undefined ? { endedAt: tm.endedAt } : {}),
      state,
      ...(state === 'queued' && activeAt === null && busy.length ? { blockedBy: busy } : {}),
      ...(state === 'queued' && activeAt === null && barrier === null && waitingFor ? { waitingFor } : {}),
    });
  }
  return out;
}

/**
 * Zahájit utkání prvním ťuknutím (20. 11. 2026, *rozhodnutí uživatele*): jen když ještě nezačalo ani neskončilo.
 * Klubový zápas, gól nebo ztráta se stranou (ne Zpět); čas začátku = čas ťuknutí.
 */
export const shouldAutoStart = (p: PlayTime | undefined): boolean => p?.startedAt === undefined && p?.endedAt === undefined;

/**
 * Připravenost (18. 11. 2026, *rozhodnutí uživatele*): místo Zahájit dá každá strana zápasu „Připraven“
 * (hráč strany, rozhodčí, organizátor), u cvičení každý hráč za sebe. Utkání začne, až jsou připravení
 * všichni – zahájení = poslední připravenost; teprve pak jde zapisovat skóre.
 */
export const readyKeys = (e: Pick<Extract<QueueEntry, { kind: 'item' }>, 'match' | 'players'>): string[] => (e.match ? ['A', 'B'] : [...e.players]);

/** Klíč připravenosti hráče v utkání: strana zápasu, u cvičení hráč sám. */
export const readyKeyOf = (e: Pick<Extract<QueueEntry, { kind: 'item' }>, 'match'>, p: PlayerId): string => (e.match ? (e.match.sideA.includes(p) ? 'A' : 'B') : p);

/**
 * Přihlášení / odhlášení připravenosti (stejně jako funkce ready_item v databázi): po zahájení se nic nemění;
 * čas první připravenosti zůstává; jakmile jsou připravení všichni (`keys`), utkání začne v čase posledního.
 */
export function markReady(pt: PlayTime | undefined, key: string, on: boolean, keys: string[], at: number): PlayTime {
  const cur = pt ?? {};
  if (cur.startedAt !== undefined) return cur;
  const ready = { ...cur.ready };
  if (on) ready[key] = ready[key] ?? at;
  else delete ready[key];
  const all = keys.length > 0 && keys.every((k) => ready[k] !== undefined);
  const { ready: _r, ...rest } = cur;
  return { ...rest, ...(Object.keys(ready).length ? { ready } : {}), ...(all ? { startedAt: Math.max(...keys.map((k) => ready[k])) } : {}) };
}

/** Zahájení tréninku (organizátor); klíč v časech utkání. */
export const TRAINING_ITEM = 'training';
/** Pauza k (0 = první pauza ve frontě): zahájení pauzy / ruční spuštění dalšího kola. */
export const pauseId = (k: number) => `pause|${k}`;

/**
 * Časy utkání, která v rozpisu nemají místo (po přegenerování běžícího tréninku, 10. 11. 2026):
 * zahájení tréninku zůstává, utkání a pauzy jen ty, které v novém rozpisu jsou.
 */
export function stalePlayTimes(times: PlayTimes | undefined, s: Schedule | null): string[] {
  const queue = s ? queueOf(s) : [];
  const ids = new Set([TRAINING_ITEM, ...queue.flatMap((e) => (e.kind === 'item' ? [e.id] : []))]);
  queue.filter((e) => e.kind === 'pause').forEach((_, k) => ids.add(pauseId(k)));
  return Object.keys(times ?? {}).filter((id) => !ids.has(id));
}

/** Kdy trénink začal: zahájení organizátorem, u staršího tréninku první zahájené utkání; jinak null. */
function trainingStart(queue: QueueEntry[], times: PlayTimes): number | null {
  const t = times[TRAINING_ITEM]?.startedAt;
  if (t !== undefined) return t;
  const first = Math.min(...queue.flatMap((e) => (e.kind === 'item' && times[e.id]?.startedAt !== undefined ? [times[e.id].startedAt!] : [])));
  return Number.isFinite(first) ? first : null;
}

/**
 * Začátek a konec každé pauzy ve frontě (27. 11. 2026, *rozhodnutí uživatele*): pauza začne sama, jakmile skončí
 * všechna utkání mezi ní a předchozí pauzou (začátek = konec posledního z nich; pauza hned po pauze navazuje na její
 * konec). Nic se nezapisuje – všechna zařízení to spočítají stejně. Ruční zápis má přednost: `pause|k` started_at
 * (starší tréninky, pojistka organizátora) a ended_at (Spustit další kolo hned). null = pauza ještě nezačala.
 */
function pauseTimes(queue: QueueEntry[], times: PlayTimes): { start: number | null; end: number | null }[] {
  const out: { start: number | null; end: number | null }[] = [];
  let prevEnd: number | null = trainingStart(queue, times);
  let last: number | null = null;
  let open = false;
  let any = false;
  for (const e of queue) {
    if (e.kind === 'gate') continue;
    if (e.kind === 'item') {
      any = true;
      const end = times[e.id]?.endedAt;
      if (end === undefined) open = true;
      else last = last === null ? end : Math.max(last, end);
      continue;
    }
    const p = times[pauseId(out.length)];
    const auto = open ? null : any ? last : prevEnd;
    const start = p?.startedAt ?? auto;
    const end = p?.endedAt ?? (start === null ? null : start + e.min * 60_000);
    out.push({ start, end });
    prevEnd = end;
    last = null;
    open = false;
    any = false;
  }
  return out;
}

const pauseEnds = (queue: QueueEntry[], times: PlayTimes): (number | null)[] => pauseTimes(queue, times).map((x) => x.end);

/**
 * Časy utkání doplněné o začátky pauz, které začaly samy (nejsou zapsané): pro pravidla nad zápisy pauz
 * („zahájená pauza se nehýbe“, breaks.ts), aby platila i pro pauzu, která začala po dohrání kola.
 */
export function withPauseStarts(queue: QueueEntry[], times: PlayTimes, nowMs: number): PlayTimes {
  const out: PlayTimes = { ...times };
  pauseTimes(queue, times).forEach(({ start }, k) => {
    const id = pauseId(k);
    if (start !== null && start <= nowMs && out[id] === undefined) out[id] = { startedAt: start };
  });
  return out;
}

export interface PauseState {
  id: string;
  min: number;
  /** waiting = čeká na dohrání utkání před ní, running = běží, over = skončila / další kolo spuštěno */
  state: 'waiting' | 'running' | 'over';
  endsAt?: number;
}

/** Stav pauz tréninku v pořadí fronty. */
export function pauseStates(queue: QueueEntry[], times: PlayTimes, nowMs: number): PauseState[] {
  let k = 0;
  const ended = times[TRAINING_ITEM]?.endedAt !== undefined;
  const pt = pauseTimes(queue, times);
  return queue.flatMap((e): PauseState[] => {
    if (e.kind !== 'pause') return [];
    const { start, end } = pt[k];
    const id = pauseId(k++);
    if (ended || (end !== null && end <= nowMs)) return [{ id, min: e.min, state: 'over' as const }];
    // Ještě nezačala: utkání před ní se dohrávají, nebo navazuje na pauzu, která ještě běží.
    if (end === null || start === null || start > nowMs) return [{ id, min: e.min, state: 'waiting' as const }];
    return [{ id, min: e.min, state: 'running' as const, endsAt: end }];
  });
}

export interface DelayRow {
  playerId: PlayerId;
  /** Utkání se změřeným čekáním (zahájená). */
  items: number;
  waitSum: number;
  waitAvg: number;
  /** Utkání se změřenou hrou (zahájená i ukončená). */
  playN: number;
  playSum: number;
  playAvg: number | null;
}

interface Acc {
  items: number;
  waitSum: number;
  playN: number;
  playSum: number;
  trainings: number;
}

function accumulate(acc: Map<PlayerId, Acc>, queue: QueueEntry[], states: Map<string, ItemState>) {
  const seen = new Set<PlayerId>();
  for (const e of queue) {
    if (e.kind !== 'item') continue;
    const s = states.get(e.id);
    if (!s || s.startedAt === undefined || s.activeAt === null) continue;
    const play = s.endedAt !== undefined ? Math.max(0, s.endedAt - s.startedAt) : null;
    for (const p of e.players) {
      // Čekání do vlastní připravenosti (strana / hráč, 18. 11. 2026); bez ní do zahájení jako dřív.
      const readyAt = s.ready?.[readyKeyOf(e, p)];
      const wait = Math.max(0, Math.min(readyAt ?? s.startedAt, s.startedAt) - s.activeAt);
      const a = acc.get(p) ?? { items: 0, waitSum: 0, playN: 0, playSum: 0, trainings: 0 };
      a.items++;
      a.waitSum += wait;
      if (play !== null) {
        a.playN++;
        a.playSum += play;
      }
      if (!seen.has(p)) {
        a.trainings++;
        seen.add(p);
      }
      acc.set(p, a);
    }
  }
}

const toRow = (playerId: PlayerId, a: Acc): DelayRow & { trainings: number } => ({
  playerId,
  trainings: a.trainings,
  items: a.items,
  waitSum: a.waitSum,
  waitAvg: a.waitSum / a.items,
  playN: a.playN,
  playSum: a.playSum,
  playAvg: a.playN ? a.playSum / a.playN : null,
});

const byWait = (key: 'waitAvg' | 'waitSum') => (x: DelayRow, y: DelayRow) =>
  y[key] - x[key] || (x.playerId < y.playerId ? -1 : x.playerId > y.playerId ? 1 : 0);

/** Zdržovači jednoho tréninku: kdo čekal nejdéle, než zahájil (průměr na utkání). */
export function delayStats(queue: QueueEntry[], states: Map<string, ItemState>): DelayRow[] {
  const acc = new Map<PlayerId, Acc>();
  accumulate(acc, queue, states);
  return [...acc].map(([p, a]) => toRow(p, a)).sort(byWait('waitAvg'));
}

export interface DelayLadderRow extends DelayRow {
  trainings: number;
}

/** Zdržovači v žebříčku: tréninky v období; Průměr řadí podle čekání na utkání, Celkem podle součtu. */
export function computeDelayLadder(
  trainings: Training[],
  range: LadderRange,
  view: LadderView,
  today: string,
  ctx: (t: Training) => { queue: QueueEntry[]; states: Map<string, ItemState> } | null,
): DelayLadderRow[] {
  const r = resolveRange(range, today);
  const acc = new Map<PlayerId, Acc>();
  for (const t of trainings) {
    if (t.format === 'practice') continue; // vlastní trénink (5.11) nemá utkání ani čekání
    if ((r.from && t.date < r.from) || (r.to && t.date > r.to)) continue;
    const c = ctx(t);
    if (c) accumulate(acc, c.queue, c.states);
  }
  return [...acc].map(([p, a]) => toRow(p, a)).sort(byWait(view === 'avg' ? 'waitAvg' : 'waitSum'));
}

/** Trénink už začal: zahájený organizátorem, nebo už se nějaké utkání / pauza zahájilo či potvrdilo. */
export const trainingStarted = (t: Pick<Training, 'playTimes'>): boolean =>
  Object.values(t.playTimes ?? {}).some((p) => p.startedAt !== undefined || p.endedAt !== undefined);
