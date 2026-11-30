import { EXPLANATIONS, type ExplanationItem, type ExplanationPart } from './content';
import { DEFAULT_DISCIPLINES, discipline, DISCIPLINES } from './disciplines';
import { tipsOf, type TipLine } from './tips';
import type { DisciplineId, ScheduleRow } from './types';

/** Texty nápověd upravené v katalogu (podle názvu vysvětlivky; nastavuje applyCatalog). */
let HELP_OVERRIDES: Record<string, ExplanationPart[]> = {};

export function setHelpOverrides(h: Record<string, ExplanationPart[]>): void {
  HELP_OVERRIDES = h;
}

/** Nadpis vysvětlivky: když admin disciplínu s touto vysvětlivkou přejmenoval, její nový název; jinak název vysvětlivky. */
export function explanationTitle(name: string): string {
  const d = DISCIPLINES.find((x) => x.explain === name);
  const renamed = d && d.name !== DEFAULT_DISCIPLINES.find((x) => x.id === d.id)!.name;
  return renamed ? d.name : name;
}

/** Vysvětlivka podle názvu (content.ts, případně s textem z katalogu); null, když chybí. */
const findExplanation = (name: string): ExplanationItem | null => {
  for (const g of EXPLANATIONS) {
    const it = g.items.find((i) => i.name === name);
    if (it) return HELP_OVERRIDES[name] ? { ...it, parts: HELP_OVERRIDES[name] } : it;
  }
  return null;
};

/** Vysvětlivka podle názvu (content.ts, případně s textem z katalogu). */
export const explanation = (name: string): ExplanationItem => {
  const it = findExplanation(name);
  if (!it) throw new Error(`Chybí vysvětlivka „${name}“`);
  return it;
};

/** Pravidlo podle čísla kola scénářové ligy (1–7). */
const ROUND_RULE = ['Normální leg', 'Daň za ztrátu', 'Zeď', 'Zeď', 'Start 0:3', 'Start 4:4', 'Start 5:5, o 2 góly, strop 10'];

export interface BlockExplanations {
  /** Texty k celému bloku (pravidlo kola, řetězec, …). */
  main: ExplanationItem[];
  /** Vysvětlivka ke každému stolu (stanoviště), index = stůl − 1. */
  perTable: (ExplanationItem | null)[];
}

/**
 * Tahák kola (27. 11. 2026): podle disciplíny kola, simulace podle bloku. Null = blok bez taháku
 * (stanoviště a pravidla kol klasického tréninku, vyřazené disciplíny) – ten má dlouhé vysvětlivky.
 */
export function roundTips(row: ScheduleRow): TipLine[] | null {
  const id = roundDiscipline(row);
  return id ? tipsOf(id) : null;
}

/** Disciplína kola (zápas, cvičení, simulace); klasický trénink a stanoviště žádnou nemají. */
export function roundDiscipline(row: ScheduleRow): DisciplineId | null {
  const match = row.cells.find((c) => c?.type === 'match');
  if (match?.type === 'match') return match.match.discipline ?? (match.match.block === 'sim' ? 'sim' : null);
  // Fáze ligy před losem / před potvrzením sestav nemá zápasy – disciplínu nese řádek.
  if (row.league) return row.discipline ?? null;
  const group = row.cells.find((c) => c?.type === 'group');
  return group?.type === 'group' ? (group.discipline ?? null) : null;
}

/**
 * Které dlouhé vysvětlivky (PRD 4.4–4.5) patří k danému bloku rozpisu. Obecná pravidla (Každý gól se počítá,
 * Role rozhodčího) u kola od 27. 11. 2026 nejsou – jsou jednou na stránce Disciplíny.
 */
export function explanationsFor(row: ScheduleRow): BlockExplanations {
  const out: BlockExplanations = { main: [], perTable: row.cells.map(() => null) };
  if (row.league) {
    // Fáze simulace ligy (30. 11. 2026): vysvětlivka každé disciplíny fáze (simulace, Goalie war, 2ball …), před
    // potvrzením sestav disciplína řádku. Chybějící text rozpis neshodí – fáze se píše za běhu tréninku.
    const ids = row.cells.flatMap((c) => (c?.type === 'match' && c.match.discipline ? [c.match.discipline] : []));
    if (!ids.length && row.discipline) ids.push(row.discipline);
    for (const id of new Set(ids)) {
      const it = findExplanation(discipline(id).explain);
      if (it && !out.main.some((x) => x.name === it.name)) out.main.push(it);
    }
    return out;
  }
  const match = row.cells.find((c) => c?.type === 'match');
  if (match?.type === 'match' && match.match.discipline && match.match.discipline !== 'sim') {
    const def = discipline(match.match.discipline);
    out.main.push(explanation(def.explain));
    return out;
  }
  if (match?.type === 'match') {
    if (match.match.block === 'sim') {
      out.main.push(explanation('Simulace ligového kola'));
    } else {
      out.main.push(explanation(ROUND_RULE[match.match.round - 1]));
    }
    return out;
  }
  const group = row.cells.find((c) => c?.type === 'group');
  if (group?.type === 'group' && group.discipline) {
    // Konfigurovatelný trénink: všechny stoly dělají totéž cvičení → jedna nápověda.
    out.main.push(explanation(discipline(group.discipline).explain));
    return out;
  }
  row.cells.forEach((c, j) => {
    if (c?.type === 'group' && c.station) out.perTable[j] = explanation(c.station);
  });
  const metric = row.cells.find((c) => c?.type === 'group' && !c.station && c.metric);
  if (metric?.type === 'group') {
    if (metric.metric === 'chain') out.main.push(explanation('Řetězec (trénink jedniček)'));
    if (metric.metric === 'backRodsBuildUp') out.main.push(explanation('Rozehrávka ze zadních tyčí'));
  }
  return out;
}
