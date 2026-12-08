export type PlayerId = string;
export type MatchId = string;
export type Mode = 'team' | 'single';
export type TableCount = 1 | 2 | 3 | 4;

export interface Player {
  id: PlayerId;
  name: string;
  archived: boolean;
  order: number;
  /** Organizátor (10. 11. 2026): smí zakládat tréninky a spravovat ty své; nastavuje admin. */
  organizer?: boolean;
  /** Profilová fotka (21. 11. 2026): výřez 160 × 160 jako data URL (WebP / JPEG); chybí = písmeno. Zapisuje se jen přes setAvatar. */
  avatar?: string;
}

/** Skóre zápasu: ga/gb góly (u starší simulace bez BO formátu sety 0..2), la/lb ztráty. */
export interface Score {
  ga?: number | null;
  gb?: number | null;
  la?: number | null;
  lb?: number | null;
}

export type SoloMetric =
  | 'warmupPasses'
  | 'passWallLane'
  | 'fiveBarControl'
  | 'fiveBarSolo'
  | 'setShooting'
  | 'penaltyKeeper'
  | 'penaltySolo'
  | 'backShotKeeper'
  | 'backShotSolo'
  | 'clearing'
  | 'looseBall'
  | 'backRodsBuildUp'
  | 'chain'
  | 'streakShot3'
  | 'streakPass5'
  | 'streakShot2'
  | 'streakPass2';
/** Klíč výsledku: `metrika` (klasický trénink) nebo `metrika@kolo` (konfigurovatelný). */
export type SoloKey = string;
/** Výsledky sólové části: hráč → klíč → hodnota (PRD 5.8, 6). */
export type SoloResults = Record<PlayerId, Record<SoloKey, number>>;

/** Jak rozdělit přítomné na týmy simulace ligového kola. */
export type SimSplit = 'performance' | 'order' | 'manual';
export interface SimTeams {
  A: PlayerId[];
  B: PlayerId[];
}

/** 'practice' = vlastní trénink hráče sám / ve dvou (PRD 5.11). */
export type TrainingFormat = 'classic' | 'custom' | 'practice';
export type DisciplineId =
  | SoloMetric
  | 'warmup'
  | 'normal'
  | 'lossTax'
  | 'wall'
  | 'start03'
  | 'start44'
  | 'start45'
  | 'start55'
  | 'singles'
  | 'goalieWar'
  | 'penalty6'
  | 'sim'
  | 'simShort'
  | 'simFull'
  | 'twoBall'
  | 'fourOnFour';
export interface LockedRound {
  discipline: DisciplineId;
  /** Řádky kola (simulace má 2 vlny). */
  rows: ScheduleRow[];
}

export interface Training {
  id: string;
  date: string; // YYYY-MM-DD
  /** Skutečný čas začátku 'HH:MM'. */
  startTime: string;
  mode: Mode;
  tables: TableCount;
  /** Přítomní v nominačním pořadí. */
  attendees: PlayerId[];
  scores: Record<MatchId, Score>;
  soloResults: SoloResults;
  /** Výchozí 'performance': vyrovnaně podle výkonu ve scénářové lize tohoto tréninku. */
  simSplit: SimSplit;
  /** Ruční týmy, nebo zamčené týmy (od prvního zapsaného výsledku simulace); jinak null. */
  simTeams: SimTeams | null;
  /** 'classic' = pevná struktura PRD 4.1–4.3, 'custom' = disciplíny PRD 4.6, 'practice' = vlastní trénink 5.11. */
  format: TrainingFormat;
  /** Délka tréninku v minutách (custom). */
  durationMin: number;
  /** Počet kol každé disciplíny (custom). */
  plan: Partial<Record<DisciplineId, number>>;
  /** Zamčená (odehraná) kola – jejich sestavy se už nemění (custom). */
  lockedRounds: LockedRound[];
  /** Vlastní pauzy (konfigurovatelný trénink); chybí / null = automaticky 10 min po každé hodině. */
  breaks?: Breaks;
  /** Odehrané pokusy cvičení (stejné klíče jako soloResults); chybí = zapsáno číslem = plný počet. */
  soloAttempts?: SoloResults;
  /** Události her (průběh, PRD 4.9); chybí = nic neťukáno. */
  events?: GameEvent[];
  /** Zahájení a konce utkání (Zdržovači); chybí = nic neměřeno. */
  playTimes?: PlayTimes;
  /** Pořadí disciplín (ze šablony, 9. 11. 2026); chybí = pořadí katalogu. */
  disciplineOrder?: DisciplineId[] | null;
  /** Délky kol disciplín (snímek katalogu při založení / úpravě); chybí = výchozí z kódu (PRD 4.6). */
  disciplineMin?: Partial<Record<DisciplineId, number>> | null;
  /**
   * Verze nastavení v úložišti (roste s každou změnou nastavení). Uložení pošle verzi, ze které úprava
   * vycházela – když ji mezitím změnilo jiné zařízení, uložení se odmítne. Chybí = ještě neuloženo.
   */
  version?: number;
  /**
   * Doba míčku v sekundách pro zápasy a simulaci (snímek katalogu při založení / úpravě, goalTime.ts, 18. 11. 2026):
   * délka kola = doba míčku × nejvíc gólů ve formátu. Chybí = délka kola z `disciplineMin` jako dřív.
   */
  ballSec?: Partial<Record<DisciplineId, number>> | null;
  /** BO formát zápasových disciplín (matchFormat.ts); chybí = BO1 do 6. */
  matchFormats?: Partial<Record<DisciplineId, { bestOf: number; legTo: number; finalWinBy2?: boolean; cap?: number }>> | null;
  /** Hráč, který trénink založil – má u něj práva admina (PRD 4.7); null = starší trénink. */
  createdBy?: PlayerId | null;
  notes?: string;
  /** Simulace ligy: týmy, kapitáni a délka (league.ts); chybí / null = trénink bez ligy. */
  league?: LeagueSetup | null;
  /** Sestavy fází; klíč `${phaseId}|${side}` (lineupKey). */
  lineups?: Record<string, Lineup>;
  /** Penalty rozstřel ligy. */
  penaltyShots?: PenaltyShot[];
}

export type LeagueLength = 'short' | 'full';
export type LeagueSide = 'home' | 'guest';
export interface LeagueSetup {
  length: LeagueLength;
  home: PlayerId[];
  guest: PlayerId[];
  homeCaptain: PlayerId;
  guestCaptain: PlayerId;
  penaltyFirst?: LeagueSide;
  /**
   * Simulace ukončená organizátorem / adminem (8. 12. 2026): počet fází, které se odehrály (zápisy potvrzené
   * oběma stranami). Další fáze se nehrají; výsledek je z odehraných zápasů, při remíze penalty.
   */
  endedAfter?: number;
  at: number;
  /**
   * Počet klíčů (struktura fází a počet střelců) podle týmů při losu / poslední úpravě týmů. Jen v paměti:
   * doplní ho reconcileSetup, aby změna přítomných po losu nepřepsala potvrzené zápasy; neukládá se.
   */
  keys?: 2 | 3 | 4;
}
export interface Lineup {
  keys?: (PlayerId | null)[];
  picks?: Record<number, PlayerId[]>;
  choice?: DisciplineId;
  order?: PlayerId[];
  confirmedAt?: number;
  by?: PlayerId;
}
export interface PenaltyShot {
  id: string;
  leg: number;
  seq: number;
  shooter: PlayerId;
  keeper: PlayerId;
  goal: boolean;
  at: number;
}
/** 'choice' = domácí ještě nezvolil disciplínu. */
export type PhaseStatus = 'choice' | 'guest' | 'home' | 'confirmed';

export type Block = 'league' | 'sim';
export type MatchKind = 'doubles' | 'singles' | 'quads';

export interface Match {
  id: MatchId;
  block: Block;
  round: number;
  table: number;
  kind: MatchKind;
  sideA: PlayerId[];
  sideB: PlayerId[];
  /** Rozhodčí u stolu (čekající hráči popořadě ke stolům 1, 2, …). */
  referee?: PlayerId;
  /** Zapisují se ztráty: jen v Dani za ztrátu (18. 11. 2026); starší tréninky se srovnají v buildSchedule. */
  trackLosses?: boolean;
  /** Kolo s Daní za ztrátu. */
  lossTax?: boolean;
  /** Strana, která hraje Zeď. */
  wall?: 'A' | 'B';
  /** Scénářový start [levá, pravá]; zapisují se jen odehrané góly. */
  start?: [number, number];
  /** Disciplína kola (konfigurovatelný trénink). */
  discipline?: DisciplineId;
  /** BO formát (matchFormat.ts): nejvyšší počet legů; chybí = 1. */
  bestOf?: number;
  /** Gólů na vyhraný leg; chybí = 6. */
  legTo?: number;
  /** Rozhodující leg o 2 góly se stropem `cap`. */
  finalWinBy2?: boolean;
  cap?: number;
  /** Jen u legu (legOf): číslo legu a jestli se hraje o 2 góly. */
  legNo?: number;
  winBy2?: boolean;
}

export type Cell =
  | { type: 'group'; players: PlayerId[]; station?: string; metric?: SoloMetric; soloRound?: number; discipline?: DisciplineId }
  | { type: 'match'; match: Match };

/** Zahájení a konec utkání (ms od epochy) – Zdržovači (PRD 4.8). */
export interface PlayTime {
  startedAt?: number;
  endedAt?: number;
  /**
   * Připravenost (18. 11. 2026, PRD 4.8): kdy se kdo přihlásil „Připraven“ – u zápasu strana `A` / `B`,
   * u cvičení ID hráče. Utkání začne (`startedAt`), až jsou připravení všichni. Chybí = nikdo.
   */
  ready?: Record<string, number>;
}
/** Klíč: ID zápasu, u cvičení `drill|kolo|stůl|hráči`. */
export type PlayTimes = Record<string, PlayTime>;

/**
 * Událost hry (PRD 4.9): jedno ťuknutí s časem. Seznam se jen doplňuje; „Zpět“ = stejná událost s delta −1,
 * která zruší poslední odpovídající. Zápas: goal / loss se stranou A/B; cvičení: hit / miss s hráčem.
 */
export interface GameEvent {
  id: string;
  itemId: string;
  at: number;
  kind: 'goal' | 'loss' | 'hit' | 'miss';
  side?: 'A' | 'B';
  playerId?: PlayerId;
  delta: 1 | -1;
}

/** Pauza: po kolika kolech (1 = po kole 1) a jak dlouhá v minutách. */
export interface BreakDef {
  after: number;
  min: number;
}

/** Pauza šablony tréninku (9. 11. 2026): po posledním kole disciplíny `after`, délka v min. */
export interface TemplateBreak {
  after: DisciplineId;
  min: number;
}

/** Pauzy ze šablony: v tréninku se dopočítají z pořadí kol (po poslední kole dané disciplíny). */
export interface DisciplineBreaks {
  afterDisciplines: TemplateBreak[];
}

/**
 * Pauzy tréninku: pole = vlastní (po N. kole); DisciplineBreaks = ze šablony, po disciplínách;
 * null / chybí = starší výchozí 10 min po každé sekci.
 */
export type Breaks = BreakDef[] | DisciplineBreaks | null;

export interface ScheduleRow {
  /** Pauza: index v seznamu pauz tréninku (jen konfigurovatelný trénink). */
  breakIndex?: number;
  /** Pořadové číslo hracího kola (konfigurovatelný trénink). */
  roundNo?: number;
  /** Disciplína kola (konfigurovatelný trénink). */
  discipline?: DisciplineId;
  time: number; // minuty od začátku tréninku
  label: string;
  rule?: string;
  kind: 'groups' | 'matches' | 'break';
  cells: (Cell | null)[];
  waiting: PlayerId[];
  /** Popisek mimo stůl pro tento řádek (přebíjí sekci), např. Rozcvička „Čeká“. */
  waitingLabel?: string;
  /** Fáze simulace ligy: id fáze a stav sestav ('pending' = ještě není los). */
  league?: { phaseId: string; status: PhaseStatus | 'pending' };
}

export interface ScheduleSection {
  id: 'solo' | 'league' | 'sim' | 'singles' | 'drills' | 'matches';
  title: string;
  subtitle?: string;
  waitingLabel: string;
  rows: ScheduleRow[];
}

export interface ScheduleSummary {
  stationGroups: number;
  doublesPerRound: number;
  singlesPerRound: number;
  waitingPerRound: number;
  simDoubles: number;
  simSingles: number;
}

export interface Schedule {
  mode: Mode;
  tables: TableCount;
  sections: ScheduleSection[];
  matches: Match[];
  teams: { A: PlayerId[]; B: PlayerId[] } | null;
  summary: ScheduleSummary;
}
