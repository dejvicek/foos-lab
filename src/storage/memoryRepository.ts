import { isEmptyScore } from '../domain/training';
import { STALE_TRAINING, StorageError } from './errors';
import { penaltyStatus } from '../domain/lineup';
import { PENALTY_PHASE, leagueTeamsProblem, lineupKey } from '../domain/league';
import { lastShot } from '../domain/penalty';
import type { GameEvent, LeagueSetup, Lineup, PenaltyShot, PlayTime, Score, Training } from '../domain/types';
import { markReady } from '../domain/queue';
import type { AppData, RemoteHandlers, Repository } from './repository';

const copy = <T>(v: T): T => structuredClone(v);

/** Nastavení tréninku, jehož změna zvedá verzi (klíče seřazené – porovnává se text). */
function settingsOf(t: Training): string {
  const { scores: _s, soloResults: _r, soloAttempts: _a, events: _e, playTimes: _p, lockedRounds: _l, simTeams: _t, version: _v, league: _g, lineups: _u, penaltyShots: _h, ...rest } = t;
  return JSON.stringify(Object.fromEntries(Object.entries(rest).sort(([a], [b]) => (a < b ? -1 : 1))));
}

/** Repozitář v paměti – pro testy a vývoj bez sítě. */
export function memoryRepository(
  initial?: AppData,
  /**
   * `loseResponses`: zápis proběhne, ale skončí chybou sítě (ztracená odpověď serveru).
   * `silentSubscribe`: odběr se nikdy neohlásí jako připojený (Realtime nedostupný).
   */
  opts: { failLoad?: boolean; failSaves?: number; failPermanent?: number; loseResponses?: number; silentSubscribe?: boolean } = {},
): Repository & {
  snapshot(): AppData;
  emit(): RemoteHandlers;
  subscribers(): number;
  /** Kolikrát se načítala všechna data (loadAll). */
  loads(): number;
  /** Kolik zápisů úložiště dostalo (včetně nepovedených). */
  writes(): number;
  /** Testy: načítání od teď selhává / zase funguje (výpadek spojení). */
  failLoads(fail: boolean): void;
  /** Testy: další načtení vezmou stav hned, ale vrátí ho až po release() (pomalé spojení). */
  hold(): void;
  release(): void;
} {
  let data: AppData = copy(initial ?? { players: [], trainings: [] });
  let failSaves = opts.failSaves ?? 0;
  let failPermanent = opts.failPermanent ?? 0;
  let loseResponses = opts.loseResponses ?? 0;
  let loads = 0;
  let writes = 0;
  let failLoad = !!opts.failLoad;
  let gate: Promise<void> | null = null;
  let open: (() => void) | null = null;

  const write = async (fn: () => void) => {
    writes++;
    if (failPermanent > 0) {
      failPermanent--;
      throw new StorageError('Simulovaná trvalá chyba', true, 'server změnu odmítl');
    }
    if (failSaves > 0) {
      failSaves--;
      throw new Error('Simulovaná chyba zápisu');
    }
    fn();
    if (loseResponses > 0) {
      loseResponses--;
      throw new Error('Simulovaná ztracená odpověď');
    }
  };

  const training = (id: string) => data.trainings.find((t) => t.id === id);
  const trainingOr = (id: string): Training => {
    const t = training(id);
    if (!t) throw new StorageError('Trénink neexistuje', true, 'trénink už neexistuje');
    return t;
  };
  const denied = (why: string) => new StorageError(`Zápis odmítnut: ${why}`, true, 'server změnu odmítl');
  /** Jako league_teams_ok v databázi: neplatné týmy = 22023. */
  const checkTeams = (t: Training, s: LeagueSetup) => {
    const why = leagueTeamsProblem(s, t.attendees);
    if (why) throw new StorageError(`Neplatné týmy ligy: ${why}`, true, 'neplatná hodnota', '22023');
  };
  const listeners = new Set<RemoteHandlers>();
  const fanOut: RemoteHandlers = {
    score: (...a) => listeners.forEach((l) => l.score(...a)),
    solo: (...a) => listeners.forEach((l) => l.solo(...a)),
    training: (...a) => listeners.forEach((l) => l.training(...a)),
    resync: () => listeners.forEach((l) => l.resync()),
    playTime: (...a) => listeners.forEach((l) => l.playTime(...a)),
    event: (...a) => listeners.forEach((l) => l.event(...a)),
    league: (...a) => listeners.forEach((l) => l.league(...a)),
    lineup: (...a) => listeners.forEach((l) => l.lineup(...a)),
    shot: (...a) => listeners.forEach((l) => l.shot(...a)),
    live: (...a) => listeners.forEach((l) => l.live?.(...a)),
  };

  return {
    snapshot: () => copy(data),
    /** Testy: simulace změny z jiného telefonu (do úložiště nic nezapíše). */
    emit: () => fanOut,
    subscribers: () => listeners.size,
    loads: () => loads,
    writes: () => writes,
    failLoads: (fail) => {
      failLoad = fail;
    },
    hold: () => {
      gate = new Promise((r) => (open = r));
    },
    release: () => {
      open?.();
      gate = null;
      open = null;
    },
    async loadAll() {
      loads++;
      if (failLoad) throw new Error('Simulovaná chyba načtení');
      const snap = copy(data);
      if (gate) await gate;
      return { ...snap, trainings: snap.trainings.map(({ events: _, ...rest }) => rest) };
    },
    // Úložiště v paměti změny nesleduje: na dotaz o změny vrací znovu všechno.
    async loadChanges() {
      return { full: await this.loadAll() };
    },
    async loadEvents(trainingId) {
      if (failLoad) throw new Error('Simulovaná chyba načtení');
      return copy(training(trainingId)?.events ?? []);
    },
    async loadBackup() {
      if (failLoad) throw new Error('Simulovaná chyba načtení');
      return copy(data);
    },
    savePlayer: (p) =>
      write(() => {
        // Jako v databázi: úprava hráče fotku nemění (ta jde přes setAvatar).
        const { avatar: _a, ...rest } = copy(p);
        const i = data.players.findIndex((x) => x.id === p.id);
        data.players = i < 0 ? [...data.players, rest] : data.players.map((x) => (x.id === p.id ? { ...rest, ...(x.avatar ? { avatar: x.avatar } : {}) } : x));
      }),
    setAvatar: (playerId, image) =>
      write(() => {
        data.players = data.players.map((x) => {
          if (x.id !== playerId) return x;
          const { avatar: _a, ...rest } = x;
          return image ? { ...rest, avatar: image } : rest;
        });
      }),
    saveCatalog: (c) =>
      write(() => {
        data.catalog = copy(c);
      }),
    deletePlayer: (id) =>
      write(() => {
        data.players = data.players.filter((p) => p.id !== id);
      }),
    saveTraining: (t, expected) =>
      write(() => {
        const existing = training(t.id);
        if (expected !== undefined && !existing) throw new StorageError('Trénink neexistuje', true, 'trénink už neexistuje');
        if (expected !== undefined && (existing?.version ?? 1) !== expected) throw new StorageError('Zastaralá verze', true, 'trénink mezitím změnil někdo jiný');
        const next = { ...copy(t), scores: existing ? existing.scores : {}, soloResults: existing ? existing.soloResults : {} };
        if (existing?.playTimes) next.playTimes = existing.playTimes;
        else delete next.playTimes;
        if (existing?.events) next.events = existing.events;
        else delete next.events;
        // Liga, sestavy a střely se ukládají zvlášť (jako časy utkání) – uložení tréninku je nemění.
        if (existing?.league) next.league = existing.league;
        else delete next.league;
        if (existing?.lineups) next.lineups = existing.lineups;
        else delete next.lineups;
        if (existing?.penaltyShots) next.penaltyShots = existing.penaltyShots;
        else delete next.penaltyShots;
        // Verze roste jen se změnou nastavení – ne se zamčením kol a týmů simulace (jako v databázi).
        next.version = !existing ? 1 : (existing.version ?? 1) + (settingsOf(existing) === settingsOf(next) ? 0 : 1);
        data.trainings = existing ? data.trainings.map((x) => (x.id === t.id ? next : x)) : [...data.trainings, next];
      }).then(() => copy(training(t.id)!)),
    deleteTraining: (id) =>
      write(() => {
        data.trainings = data.trainings.filter((t) => t.id !== id);
      }),
    saveScore: (trainingId, matchId, s) =>
      write(() => {
        const t = training(trainingId);
        if (!t) throw new Error('Trénink neexistuje');
        if (isEmptyScore(s)) delete t.scores[matchId];
        else t.scores[matchId] = copy(s);
      }),
    saveSolo: (trainingId, playerId, key, value) =>
      write(() => {
        const t = training(trainingId);
        if (!t) throw new StorageError('Trénink neexistuje', true, 'trénink už neexistuje');
        const mine = { ...t.soloResults[playerId] };
        if (value === null) delete mine[key];
        else mine[key] = value;
        if (Object.keys(mine).length) t.soloResults[playerId] = mine;
        else delete t.soloResults[playerId];        if (t.soloAttempts?.[playerId]?.[key] !== undefined) {
          const att = { ...t.soloAttempts[playerId] };
          delete att[key];
          t.soloAttempts = { ...t.soloAttempts, [playerId]: att };
          if (!Object.keys(att).length) delete t.soloAttempts[playerId];
          if (!Object.keys(t.soloAttempts).length) delete t.soloAttempts;
        }
      }),
    replaceSolo: (trainingId, keep) =>
      write(() => {
        const t = training(trainingId);
        if (!t) return;
        const k = new Set(keep.map((x) => `${x.playerId}::${x.key}`));
        const next: typeof t.soloResults = {};
        for (const [p, metrics] of Object.entries(t.soloResults)) {
          const kept = Object.fromEntries(Object.entries(metrics).filter(([m]) => k.has(`${p}::${m}`)));
          if (Object.keys(kept).length) next[p] = kept;
        }
        t.soloResults = next;
      }),
    tapScore: (trainingId, matchId, taps) =>
      write(() => {
        const t = training(trainingId);
        if (!t) throw new StorageError('Trénink neexistuje', true, 'trénink už neexistuje');
        for (const tap of taps) {
          if (t.events?.some((x) => x.id === tap.id)) continue; // už započítáno (opakovaný zápis)
          const goal = tap.field === 'ga' || tap.field === 'gb';
          const e: GameEvent = { id: tap.id, itemId: matchId, at: tap.at, kind: goal ? 'goal' : 'loss', side: tap.field === 'ga' || tap.field === 'la' ? 'A' : 'B', delta: tap.delta < 0 ? -1 : 1 };
          t.events = [...(t.events ?? []), e];
          const cur = t.scores[matchId] ?? {};
          const pair = goal ? (['ga', 'gb'] as const) : (['la', 'lb'] as const);
          const next = { ...cur, [pair[0]]: cur[pair[0]] ?? 0, [pair[1]]: cur[pair[1]] ?? 0 };
          t.scores[matchId] = { ...next, [tap.field]: Math.min(tap.max, Math.max(0, (cur[tap.field] ?? 0) + tap.delta)) };
        }
      }).then((): Score => copy(training(trainingId)?.scores[matchId] ?? {})),
    tapDrill: (trainingId, playerId, key, max, taps) =>
      write(() => {
        const t = training(trainingId);
        if (!t) throw new StorageError('Trénink neexistuje', true, 'trénink už neexistuje');
        const had = t.soloResults[playerId]?.[key];
        let value = had ?? 0;
        let att = t.soloAttempts?.[playerId]?.[key] ?? (had !== undefined ? max : 0);
        for (const tap of taps) {
          // Stejné meze jako tap_drill v databázi: přes plný počet ne, vracet jen to, co je.
          if (tap.dAttempts > 0 && att >= max) continue;
          if (tap.dValue < 0 && value <= 0) continue;
          if (tap.dAttempts < 0 && tap.dValue === 0 && att - value <= 0) continue;
          if (t.events?.some((x) => x.id === tap.id)) continue; // už započítáno (opakovaný zápis)
          t.events = [...(t.events ?? []), { id: tap.id, itemId: tap.itemId, at: tap.at, kind: tap.ok ? 'hit' : 'miss', playerId, delta: tap.delta }];
          value += tap.dValue;
          att += tap.dAttempts;
        }
        t.soloResults[playerId] = { ...t.soloResults[playerId], [key]: value };
        t.soloAttempts = { ...t.soloAttempts, [playerId]: { ...t.soloAttempts?.[playerId], [key]: att } };
      }).then(() => {
        const t = training(trainingId);
        return { value: t?.soloResults[playerId]?.[key] ?? 0, attempts: t?.soloAttempts?.[playerId]?.[key] ?? null };
      }),
    savePlayTime: (trainingId, itemId, p) =>
      write(() => {
        const t = training(trainingId);
        if (!t) throw new StorageError('Trénink neexistuje', true, 'trénink už neexistuje');
        const times = { ...t.playTimes };
        if (!p || (p.startedAt === undefined && p.endedAt === undefined && !p.ready)) delete times[itemId];
        else times[itemId] = copy(p);
        if (Object.keys(times).length) t.playTimes = times;
        else delete t.playTimes;
      }),
    startItem: (trainingId, itemId, at) =>
      write(() => {
        const t = training(trainingId);
        if (!t) throw new StorageError('Trénink neexistuje', true, 'trénink už neexistuje');
        const cur = t.playTimes?.[itemId] ?? {};
        t.playTimes = { ...t.playTimes, [itemId]: { ...cur, startedAt: cur.startedAt ?? at } };
      }).then((): PlayTime => copy(training(trainingId)?.playTimes?.[itemId] ?? {})),
    readyItem: (trainingId, itemId, key, ready, keys, at) =>
      write(() => {
        const t = training(trainingId);
        if (!t) throw new StorageError('Trénink neexistuje', true, 'trénink už neexistuje');
        const next = markReady(t.playTimes?.[itemId], key, ready, keys, at);
        const times = { ...t.playTimes, [itemId]: next };
        if (!Object.keys(next).length) delete times[itemId]; // nikdo připravený, nic nezačalo
        if (Object.keys(times).length) t.playTimes = times;
        else delete t.playTimes;
      }).then((): PlayTime => copy(training(trainingId)?.playTimes?.[itemId] ?? {})),
    endItem: (trainingId, itemId, startedAt, endedAt) =>
      write(() => {
        const t = training(trainingId);
        if (!t) throw new StorageError('Trénink neexistuje', true, 'trénink už neexistuje');
        const cur = t.playTimes?.[itemId] ?? {};
        const started = cur.startedAt ?? startedAt;
        t.playTimes = { ...t.playTimes, [itemId]: { ...cur, ...(started !== undefined ? { startedAt: started } : {}), endedAt: cur.endedAt ?? endedAt } };
      }).then((): PlayTime => copy(training(trainingId)?.playTimes?.[itemId] ?? {})),
    setupLeague: (trainingId, s) =>
      write(() => {
        const t = trainingOr(trainingId);
        if (!t.league) {
          checkTeams(t, s);
          // První zápis vyhrává; los píše jen setPenaltyFirst, čas je z úložiště (jako updated_at v databázi).
          const { penaltyFirst: _p, keys: _k, endedAfter: _e, ...rest } = copy(s);
          t.league = { ...rest, at: Date.now() };
        }
      }).then((): LeagueSetup => copy(training(trainingId)!.league!)),
    setLeagueTeams: (trainingId, s) =>
      write(() => {
        const t = trainingOr(trainingId);
        if (Object.values(t.lineups ?? {}).some((l) => l.confirmedAt != null)) throw denied('týmy už nejdou měnit, sestava je potvrzená');
        checkTeams(t, s);
        const keep = t.league?.penaltyFirst;
        const ended = t.league?.endedAfter;
        const { penaltyFirst: _p, keys: _k, endedAfter: _e, ...rest } = copy(s);
        t.league = { ...rest, ...(keep ? { penaltyFirst: keep } : {}), ...(ended !== undefined ? { endedAfter: ended } : {}) };
      }).then((): LeagueSetup => copy(training(trainingId)!.league!)),
    setPenaltyFirst: (trainingId, side) =>
      write(() => {
        const t = trainingOr(trainingId);
        if (!t.league) throw denied('liga není založená');
        if (!t.league.penaltyFirst) t.league = { ...t.league, penaltyFirst: side };
      }).then((): LeagueSetup => copy(training(trainingId)!.league!)),
    endLeague: (trainingId, phases) =>
      write(() => {
        const t = trainingOr(trainingId);
        if (!t.league) throw denied('liga není založená');
        if (t.league.endedAfter !== undefined) return;
        const both = new Map<string, number>();
        for (const [key, l] of Object.entries(t.lineups ?? {})) {
          const phase = key.slice(0, key.lastIndexOf('|'));
          if (phase !== PENALTY_PHASE && l.confirmedAt != null) both.set(phase, (both.get(phase) ?? 0) + 1);
        }
        const played = [...both.values()].filter((n) => n === 2).length;
        if (played !== phases) throw new StorageError('Simulace se mezitím změnila', true, 'trénink mezitím změnil někdo jiný', STALE_TRAINING);
        t.league = { ...t.league, endedAfter: phases };
      }).then((): LeagueSetup => copy(training(trainingId)!.league!)),
    saveLineup: (trainingId, phaseId, side, l, confirm) =>
      write(() => {
        const t = trainingOr(trainingId);
        if (!t.league) throw denied('liga není založená');
        if (phaseId !== PENALTY_PHASE && t.league.endedAfter !== undefined) throw denied('simulace je ukončená');
        const key = lineupKey(phaseId, side);
        const cur = t.lineups?.[key];
        const data = ({ confirmedAt: _c, by: _b, ...rest }: Lineup) => JSON.stringify(Object.fromEntries(Object.entries(rest).sort(([a], [b]) => (a < b ? -1 : 1))));
        if (cur?.confirmedAt != null) {
          // Potvrzená sestava je finální; stejná data jen vrátí (opakovaný zápis).
          if (data(cur) !== data(l)) throw denied('sestava je potvrzená');
          return;
        }
        // Pravidla jako save_lineup: fáze volby poznává databáze podle id; pořadí fází se nehlídá.
        const choicePhase = ['3-4', '4', '5'].includes(phaseId);
        if (phaseId !== 'pen') {
          const guest = t.lineups?.[lineupKey(phaseId, 'guest')];
          const home = t.lineups?.[lineupKey(phaseId, 'home')];
          if (confirm && side === 'home' && guest?.confirmedAt == null) throw denied('domácí nepotvrdí před hosty');
          if (confirm && side === 'guest' && choicePhase && !home?.choice) throw denied('domácí ještě nezvolili disciplínu');
          if (side === 'home' && choicePhase && guest?.confirmedAt != null && (home?.choice ?? undefined) !== l.choice) throw denied('volbu už nejde změnit, hosté potvrdili');
        }
        // Potvrzení a autora píše úložiště; klient je neurčuje (paměť neví, kdo píše).
        const { confirmedAt: _c, by: _b, ...rest } = copy(l);
        t.lineups = { ...t.lineups, [key]: confirm ? { ...rest, confirmedAt: Date.now() } : rest };
      }).then((): Lineup => copy(training(trainingId)!.lineups![lineupKey(phaseId, side)])),
    tapPenalty: (trainingId, shot) =>
      write(() => {
        const t = trainingOr(trainingId);
        if (!t.league?.penaltyFirst) throw denied('není los rozstřelu');
        if (penaltyStatus(t.lineups ?? {}) !== 'confirmed') throw denied('pořadí rozstřelu není potvrzené');
        // Jako tap_penalty: leg od 1, seq od 0 (první střela legu = 0, penalty.ts).
        if (!Number.isInteger(shot.leg) || shot.leg < 1 || !Number.isInteger(shot.seq) || shot.seq < 0) throw denied('neplatná střela');
        const shots = t.penaltyShots ?? [];
        if (shots.some((x) => x.id === shot.id || (x.leg === shot.leg && x.seq === shot.seq))) return; // už zapsáno
        t.penaltyShots = [...shots, copy(shot)].sort((a, b) => a.leg - b.leg || a.seq - b.seq);
      }).then((): PenaltyShot => copy(training(trainingId)!.penaltyShots!.find((x) => x.leg === shot.leg && x.seq === shot.seq) ?? training(trainingId)!.penaltyShots!.find((x) => x.id === shot.id)!)),
    undoPenalty: (trainingId, shotId) =>
      write(() => {
        const t = trainingOr(trainingId);
        const last = lastShot(t.penaltyShots ?? []);
        if (!last || last.id !== shotId) return; // jen poslední střela; opakování nic nemění
        const rest = (t.penaltyShots ?? []).filter((x) => x.id !== shotId);
        if (rest.length) t.penaltyShots = rest;
        else delete t.penaltyShots;
      }),
    subscribe: (h) => {
      listeners.add(h);
      // Jako Realtime: po připojení odběru se ohlásí (appka pak načte / dorovná data).
      if (!opts.silentSubscribe) void Promise.resolve().then(() => listeners.has(h) && h.resync());
      return () => {
        listeners.delete(h);
      };
    },
    lockRounds: (trainingId, locked, simTeams) =>
      write(() => {
        const t = training(trainingId);
        if (!t) throw new StorageError('Trénink neexistuje', true, 'trénink už neexistuje');
        t.lockedRounds = copy(locked);
        t.simTeams = t.simTeams ?? copy(simTeams);
      }),
    replaceScores: (trainingId, keep) =>
      write(() => {
        const t = training(trainingId);
        if (!t) return;
        const k = new Set(keep);
        t.scores = Object.fromEntries(Object.entries(t.scores).filter(([id]) => k.has(id)));
      }),
  };
}
