import type { CatalogData } from '../domain/catalog';
import type { SoloSlot } from '../domain/solo';
import type { LockedRound, MatchId, Player, PlayerId, Score, SimTeams, SoloKey, Training, PlayTime, GameEvent, LeagueSetup, LeagueSide, Lineup, PenaltyShot } from '../domain/types';

export interface AppData {
  players: Player[];
  /** Tréninky včetně skóre. */
  trainings: Training[];
  /** Katalog disciplín a štítků (úpravy admina); chybí = výchozí. */
  catalog?: CatalogData;
  /** Kurzor pro loadChanges (čas serveru v okamžiku načtení); chybí = úložiště změny neumí. */
  cursor?: string;
}

/**
 * Změny od minulého načtení: změněné (i nové) řádky a klíče smazaných. Skóre, výsledky cvičení a časy
 * utkání chodí po řádcích; `trainings` nese jen konfiguraci (se skóre a výsledky prázdnými).
 */
export interface Changes {
  /** Kurzor pro příští dotaz. */
  cursor: string;
  players: Player[];
  trainings: Training[];
  scores: { trainingId: string; matchId: MatchId; score: Score }[];
  solo: { trainingId: string; playerId: PlayerId; key: SoloKey; value: number; attempts: number | null }[];
  playTimes: { trainingId: string; itemId: string; time: PlayTime }[];
  /** Simulace ligy (migrace 34): nastavení, sestavy fází (klíč `fáze|strana`) a střely rozstřelu. */
  league: { trainingId: string; setup: LeagueSetup }[];
  lineups: { trainingId: string; key: string; lineup: Lineup }[];
  shots: { trainingId: string; shot: PenaltyShot }[];
  /** Jen když se katalog změnil. */
  catalog?: CatalogData;
  deleted: {
    players: PlayerId[];
    trainings: string[];
    scores: { trainingId: string; matchId: MatchId }[];
    solo: { trainingId: string; playerId: PlayerId; key: SoloKey }[];
    playTimes: { trainingId: string; itemId: string }[];
    league: string[];
    lineups: { trainingId: string; key: string }[];
    shots: { trainingId: string; leg: number; seq: number }[];
  };
}

/** Odpověď na dotaz o změny: změny, nebo znovu kompletní data (starý kurzor, úložiště změny neumí). */
export type Loaded = { changes: Changes } | { full: AppData };

/**
 * Jedno ťuknutí do skóre. `id` je zároveň ID události průběhu hry: databáze ťuknutí se stejným ID
 * podruhé nezapočítá, takže zápis jde po chybě sítě bezpečně opakovat.
 */
export interface ScoreTap {
  id: string;
  /** Kdy hráč ťukl (ms, hodiny zařízení). */
  at: number;
  field: keyof Score;
  delta: number;
  /** Strop pole (konec legu) – hlídá ho i databáze. */
  max: number;
}

/** Jeden pokus cvičení ✓ / ✗ (delta −1 = vrácení); `id` = ID události, stejně jako u ScoreTap. */
export interface DrillTap {
  id: string;
  at: number;
  /** Utkání (stůl) cvičení, ke kterému událost patří. */
  itemId: string;
  ok: boolean;
  delta: 1 | -1;
  /** O kolik se změní výsledek a počet pokusů. */
  dValue: number;
  dAttempts: number;
}

/** Výsledek cvičení hráče po zápisu; attempts null = zapsáno číslem (plný počet pokusů). */
export interface DrillResult {
  value: number;
  attempts: number | null;
}

export interface RemoteHandlers {
  score(trainingId: string, matchId: MatchId, s: Score | null): void;
  solo(trainingId: string, playerId: PlayerId, key: SoloKey, value: number | null, attempts?: number | null): void;
  training(t: Training | null, id: string): void;
  /** Spojení se (znovu) navázalo – zmeškané změny se musí dočíst. */
  resync(): void;
  /** Odběr živých změn je připojený (true) / odpojený (false) – appka ukáže, že data nemusí být aktuální. */
  live?(connected: boolean): void;
  /** Zahájení / konec utkání (null = smazáno). */
  playTime(trainingId: string, itemId: string, p: PlayTime | null): void;
  /** Nová událost hry (průběh). */
  event(trainingId: string, e: GameEvent): void;
  /** Nastavení ligy (null = smazáno). */
  league(trainingId: string, s: LeagueSetup | null): void;
  /** Sestava fáze, klíč `fáze|strana` (null = smazáno). */
  lineup(trainingId: string, key: string, l: Lineup | null): void;
  /** Střela rozstřelu; `deleted` = vrácená zpět. */
  shot(trainingId: string, shot: PenaltyShot, deleted: boolean): void;
}

export interface Repository {
  /**
   * Hráči, katalog a tréninky se skóre, výsledky cvičení a časy utkání – bez průběhu her (události).
   * Průběh je zdaleka největší a je potřeba jen u tréninku na obrazovce: loadEvents.
   */
  loadAll(): Promise<AppData>;
  /** Co se změnilo od `cursor` (z minulého loadAll / loadChanges) – dorovnání bez stahování všeho znovu. */
  loadChanges(cursor: string): Promise<Loaded>;
  /** Průběh her jednoho tréninku (události ťuknutí). */
  loadEvents(trainingId: string): Promise<GameEvent[]>;
  /** Všechno včetně průběhu všech her – pro zálohu. */
  loadBackup(): Promise<AppData>;
  savePlayer(p: Player): Promise<void>;
  deletePlayer(id: PlayerId): Promise<void>;
  /** Profilová fotka (data URL) nebo null = smazat; jen hráč sám nebo admin. savePlayer fotku nemění. */
  setAvatar(playerId: PlayerId, image: string | null): Promise<void>;
  /**
   * Uloží konfiguraci tréninku; skóre nemění. `expected` = verze, ze které úprava vycházela: když je
   * v úložišti jiná (trénink mezitím změnilo jiné zařízení), uložení se odmítne. Bez ní (nový trénink)
   * ukládá vždy. Vrací uloženou konfiguraci s novou verzí.
   */
  saveTraining(t: Training, expected?: number): Promise<Training>;
  /** Smaže trénink i jeho skóre. */
  deleteTraining(id: string): Promise<void>;
  /** Prázdné skóre řádek smaže, jinak upsert. */
  saveScore(trainingId: string, matchId: MatchId, s: Score): Promise<void>;
  /** Smaže skóre tréninku, jejichž match_id není v `keep`. */
  replaceScores(trainingId: string, keep: MatchId[]): Promise<void>;
  /** Výsledek sólové části; null řádek smaže. */
  saveSolo(trainingId: string, playerId: PlayerId, key: SoloKey, value: number | null): Promise<void>;
  /**
   * Ťuknutí do skóre (i víc najednou) včetně událostí průběhu hry – jeden zápis, v databázi atomicky,
   * výsledek v mezích 0…max. Ťuknutí se známým ID se nezapočítá podruhé. Vrací stav zápasu po zápisu.
   */
  tapScore(trainingId: string, matchId: MatchId, taps: ScoreTap[]): Promise<Score>;
  /** Pokusy cvičení ✓ / ✗ včetně událostí; stejná pravidla opakování jako tapScore. Vrací výsledek po zápisu. */
  tapDrill(trainingId: string, playerId: PlayerId, key: SoloKey, max: number, taps: DrillTap[]): Promise<DrillResult>;
  /** Živé změny od ostatních telefonů; vrací odhlášení. */
  subscribe(handlers: RemoteHandlers): () => void;
  /**
   * Celý řádek časů utkání (null nebo prázdné smaže). Přepisuje zahájení i konec – jen pro mazání
   * a opravy; běžné Zahájit / Ukončit jde přes startItem / endItem.
   */
  savePlayTime(trainingId: string, itemId: string, p: PlayTime | null): Promise<void>;
  /** Zahájení utkání: čas se zapíše, jen když ještě žádný není; konec nemění. Vrací časy po zápisu. */
  startItem(trainingId: string, itemId: string, at: number): Promise<PlayTime>;
  /**
   * Připravenost (migrace 31): přihlásí / odhlásí klíč (strana A / B, u cvičení hráč). Jakmile jsou připravení
   * všichni `keys`, utkání začne v čase posledního; po zahájení se nic nemění. Vrací časy po zápisu.
   */
  readyItem(trainingId: string, itemId: string, key: string, ready: boolean, keys: string[], at: number): Promise<PlayTime>;
  /** Konec utkání: konec (a chybějící zahájení) se zapíše, jen když ještě není. Vrací časy po zápisu. */
  endItem(trainingId: string, itemId: string, startedAt: number | undefined, endedAt: number): Promise<PlayTime>;
  /** Hráč zamkne odehraná kola (jen prodloužení) a případně týmy simulace – funkce na serveru. */
  lockRounds(trainingId: string, locked: LockedRound[], simTeams: SimTeams | null): Promise<void>;
  /** Smaže výsledky sólové části tréninku mimo `keep`. */
  replaceSolo(trainingId: string, keep: SoloSlot[]): Promise<void>;
  /** Simulace ligy (migrace 34): založí ligu; první zápis vyhrává – vrací uloženou (první) ligu. */
  setupLeague(trainingId: string, s: LeagueSetup): Promise<LeagueSetup>;
  /** Změna týmů a kapitánů; po prvním potvrzení sestavy server odmítne. */
  setLeagueTeams(trainingId: string, s: LeagueSetup): Promise<LeagueSetup>;
  /** Los rozstřelu: kdo střílí první; platí první zapsaný. */
  setPenaltyFirst(trainingId: string, side: LeagueSide): Promise<LeagueSetup>;
  /**
   * Ukončení simulace (migrace 35, zakladatel / admin): `phases` = počet fází potvrzených oběma stranami. Platí první
   * zápis; když mezitím přibyla potvrzená fáze, server odmítne jako zastaralý trénink (FL409).
   */
  endLeague(trainingId: string, phases: number): Promise<LeagueSetup>;
  /** Sestava fáze (rozpracovaná, nebo s `confirm` potvrzená – ta je pak neměnná). Vrací uloženou. */
  saveLineup(trainingId: string, phaseId: string, side: LeagueSide, l: Lineup, confirm: boolean): Promise<Lineup>;
  /** Střela rozstřelu; jedinečné je místo (leg, seq) i `id`, opakování nic nezdvojí. Vrací uloženou střelu. */
  tapPenalty(trainingId: string, shot: PenaltyShot): Promise<PenaltyShot>;
  /** Zpět: smaže střelu, jen je-li poslední; jinak nic. */
  undoPenalty(trainingId: string, shotId: string): Promise<void>;
  /** Katalog disciplín (jen admin); ukládá se celý. */
  saveCatalog(c: CatalogData): Promise<void>;
}
