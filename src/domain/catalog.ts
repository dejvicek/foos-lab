/**
 * Katalog disciplín (9. 11. 2026): admin upravuje názvy, délky kol, volitelnost, štítky a nápovědy
 * disciplín a spravuje sadu štítků. V úložišti jsou jen rozdíly proti výchozím hodnotám z kódu.
 * Délka kola platí pro nové tréninky (a při úpravě nezahájeného) – trénink si ji uloží (roundMin).
 */
import type { ExplanationPart } from './content';
import { cleanFormats, type MatchFormats } from './matchFormat';
import { ballDef, catalogBallSec, MAX_BALL_SEC, MIN_BALL_SEC, roundMinutes, usesBalls, validBallSec } from './ballTime';
import { catalogMins, DEFAULT_DISCIPLINES, drillInPairs, leagueLengthOf, setDisciplines, type DisciplineDef, type DisciplineMins } from './disciplines';
import { setHelpOverrides } from './explain';
import { cleanTips, defaultTips, setTipOverrides, validateTips, type TipLine } from './tips';
import { DEFAULT_SKILLS, setSkills, type Skill, type SkillDef } from './skills';
import { BREAK_OPTIONS, DEFAULT_DURATION, defaultMatchRounds, drillRoundsNeeded, DURATION_OPTIONS, manualPlan, planSequence, planTimeline, playablePlan, type Plan, type TimelineItem } from './plan';
import type { Breaks, DisciplineId, TemplateBreak } from './types';

export interface DisciplineEdit {
  name?: string;
  min?: number;
  /** Doba míčku v sekundách (zápasy a simulace, 18. 11. 2026); chybí = výchozí. */
  ballSec?: number;
  skills?: Skill[];
  /**
   * Odstavce dlouhé nápovědy (Cíl / Provedení / …) z doby před tahákem; u sdílené jen u vlastníka.
   * Od 27. 11. 2026 se needitují – zůstávají kvůli starším verzím appky.
   */
  help?: ExplanationPart[];
  /** Tahák (27. 11. 2026): řádky s ikonou; chybí = výchozí z kódu (tips.ts). */
  tips?: TipLine[];
}

/** Šablona tréninku: délka a vybrané disciplíny; první šablona = výchozí pro nový trénink. */
export interface TrainingTemplate {
  id: string;
  name: string;
  durationMin: number;
  selection: DisciplineId[];
  /** Počet kol zápasů (jinak 1, párové 2); cvičení podle počtu hráčů, simulace 1. */
  rounds?: Plan;
  /** Pauzy po disciplínách. */
  breaks?: TemplateBreak[];
  /** BO formát zápasů (12. 11. 2026); chybí = BO1 do 6. */
  formats?: MatchFormats;
}

export interface CatalogData {
  disciplines?: Partial<Record<DisciplineId, DisciplineEdit>>;
  /** Šablony tréninku; chybí = jedna „Výchozí“ (nevolitelné disciplíny, 3:00). */
  templates?: TrainingTemplate[];
  /** Celá sada štítků, když ji admin upravil; chybí = výchozí. */
  skills?: SkillDef[];
}

export const MIN_ROUND = 1;
export const MAX_ROUND = 60;

/** Úplná liga má výchozích 120 min (3× zkrácená), proto pro ni platí vyšší strop; ostatní MAX_ROUND. */
const maxRound = (id?: DisciplineId): number => (id && leagueLengthOf(id) === 'full' ? 3 * MAX_ROUND : MAX_ROUND);
const validMin = (m: unknown, id?: DisciplineId): m is number => typeof m === 'number' && Number.isInteger(m) && m >= MIN_ROUND && m <= maxRound(id);
const def0 = (id: DisciplineId) => DEFAULT_DISCIPLINES.find((d) => d.id === id)!;

/** Kdo nápovědu vlastní: první disciplína se stejnou vysvětlivkou (Jedničky sdílí text s Normálním legem). */
export const helpOwner = (id: DisciplineId): DisciplineId => DEFAULT_DISCIPLINES.find((d) => d.explain === def0(id).explain)!.id;

export function resolveCatalog(data: CatalogData): {
  disciplines: DisciplineDef[];
  skills: readonly SkillDef[];
  help: Record<string, ExplanationPart[]>;
  tips: Partial<Record<DisciplineId, TipLine[]>>;
} {
  const skills = data.skills?.length ? data.skills : DEFAULT_SKILLS;
  const known = new Set(skills.map((s) => s.id));
  const help: Record<string, ExplanationPart[]> = {};
  const tips: Partial<Record<DisciplineId, TipLine[]>> = {};
  const disciplines = DEFAULT_DISCIPLINES.map((d) => {
    const e = data.disciplines?.[d.id] ?? {};
    if (e.help?.length && helpOwner(d.id) === d.id) help[d.explain] = e.help;
    const own = cleanTips(e.tips);
    if (own) tips[d.id] = own;
    const name = e.name?.trim();
    return {
      ...d,
      ...(name ? { name } : {}),
      ...(validMin(e.min, d.id) ? { min: e.min } : {}),
      ...(ballDef(d) && validBallSec(e.ballSec) ? { ballSec: e.ballSec } : {}),
      ...(d.skills || e.skills ? { skills: (e.skills ?? d.skills ?? []).filter((s) => known.has(s)) } : {}),
    };
  });
  return { disciplines, skills, help, tips };
}

/** Uložené šablony z katalogu; bez nich žádná (nový trénink pak nemá nic vybráno, 10. 11. 2026). */
/** Přeloží klíč `sim` na `simShort` v záznamu (kola, formáty); existující `simShort` má přednost. */
function renameSim<T>(r: Partial<Record<DisciplineId, T>> | undefined): Partial<Record<DisciplineId, T>> | undefined {
  if (!r || !('sim' in r)) return r;
  const { sim, ...rest } = r;
  return { ...(sim !== undefined ? { simShort: sim } : {}), ...rest };
}

/**
 * Stará simulace v uložené šabloně = zkrácená simulace ligy: výběr, pauzy po disciplíně, kola i formáty
 * (uložený katalog se nemění, mapuje se při čtení).
 */
export function modernTemplate(t: TrainingTemplate): TrainingTemplate {
  const uses = t.selection.includes('sim') || t.breaks?.some((b) => b.after === 'sim') || (t.rounds && 'sim' in t.rounds) || (t.formats && 'sim' in t.formats);
  if (!uses) return t;
  const { rounds, formats, breaks, ...rest } = t;
  const r = renameSim(rounds);
  const f = renameSim(formats);
  return {
    ...rest,
    selection: [...new Set(t.selection.map((id) => (id === 'sim' ? 'simShort' : id)))],
    ...(r ? { rounds: r } : {}),
    ...(f ? { formats: f } : {}),
    ...(breaks ? { breaks: breaks.map((b) => (b.after === 'sim' ? { ...b, after: 'simShort' as const } : b)) } : {}),
  };
}
export const trainingTemplates = (data: CatalogData): TrainingTemplate[] => (data.templates ?? []).map(modernTemplate);

/** Prázdná šablona – začátek editoru šablon, když ještě žádná uložená není. */
export const blankTemplate = (id: string): TrainingTemplate => ({ id, name: 'Výchozí', durationMin: DEFAULT_DURATION, selection: [] });

let TEMPLATES: TrainingTemplate[] = trainingTemplates({});
/** Aktuální šablony (nastavuje applyCatalog); první je výchozí pro nový trénink. */
export const currentTemplates = (): TrainingTemplate[] => TEMPLATES;

/** Nastaví katalog jako aktuální (discipline(), SKILLS, explanation(), šablony). Prázdný = výchozí. */
export function applyCatalog(data: CatalogData | null | undefined): void {
  const c = resolveCatalog(data ?? {});
  setSkills(c.skills);
  setDisciplines(c.disciplines);
  setHelpOverrides(c.help);
  setTipOverrides(c.tips);
  TEMPLATES = trainingTemplates(data ?? {});
}

/** Kola šablony pro daný počet hráčů a stolů – přesně podle šablony, nic se nedoplňuje (9. 11. 2026). */
export const templatePlan = (t: TrainingTemplate, players: number, tables: number): Plan => manualPlan(t.selection, players, tables, t.rounds);

/** Pauzy tréninku podle šablony: po disciplínách, nebo žádné. */
export const templateBreaks = (t: TrainingTemplate): Breaks => (t.breaks?.length ? { afterDisciplines: t.breaks.map((b) => ({ ...b })) } : []);

/** Časová osa šablony (kola v pořadí šablony, pauzy) pro daný počet hráčů a stolů. */
export function templateTimeline(t: TrainingTemplate, players: number, tables: number, mins: DisciplineMins = catalogMins()): { items: TimelineItem[]; total: number } {
  const plan = playablePlan(templatePlan(t, players, tables), players);
  return planTimeline(planSequence(plan, t.selection), templateBreaks(t), roundMinutes(mins, t.formats, catalogBallSec()));
}

/** Kolik kol disciplína v šabloně má: cvičení podle hráčů a stolů (× 2 varianty), zápas podle šablony, simulace 1. */
export function templateRounds(id: DisciplineId, players: number, tables: number, rounds?: Plan): number {
  const d = DEFAULT_DISCIPLINES.find((x) => x.id === id)!;
  if (d.kind === 'drill') return drillRoundsNeeded(players, tables) * (drillInPairs(d) ? 2 : 1);
  if (d.kind === 'match') return (rounds?.[id] ?? 0) > 0 ? rounds![id]! : defaultMatchRounds(id);
  return 1;
}

/** Šablona, které trénink odpovídá (stejná délka a výběr), jinak null. */
export function matchingTemplate(templates: TrainingTemplate[], durationMin: number, selection: DisciplineId[]): TrainingTemplate | null {
  const key = (xs: DisciplineId[]) => xs.map((id) => (id === 'sim' ? 'simShort' : id)).sort().join(); // stará simulace = zkrácená
  return templates.find((t) => t.durationMin === durationMin && key(t.selection) === key(selection)) ?? null;
}

/** Uloží šablony a délky kol (u disciplín jen rozdíly proti výchozím). */
export function saveTemplates(data: CatalogData, templates: TrainingTemplate[], mins: DisciplineMins): CatalogData {
  let out: CatalogData = {
    ...data,
    templates: templates.map(({ formats, ...t }) => {
      const f = cleanFormats(formats);
      return { ...t, name: t.name.trim(), selection: [...t.selection], ...(f ? { formats: f } : {}) };
    }),
  };
  for (const d of DEFAULT_DISCIPLINES) {
    const m = mins[d.id];
    if (m === undefined || usesBalls(d.id)) continue; // zápasy, simulace a cvičení s pokusy: délka z doby míčku
    const { min: _, ...rest } = out.disciplines?.[d.id] ?? {};
    out = withEntry(out, d.id, m === d.min ? rest : { ...rest, min: m });
  }
  return out;
}

/** Přidá šablonu na konec (výchozí zůstává první); délky kol katalogu se nemění. Vrací nový katalog, nebo chybu. */
export function addTemplate(data: CatalogData, template: TrainingTemplate): CatalogData | { error: string } {
  const templates = [...trainingTemplates(data), template];
  const mins = catalogMins();
  const error = validateTemplates(templates, mins);
  return error ? { error } : saveTemplates(data, templates, mins);
}

export function validateTemplates(templates: TrainingTemplate[], mins: DisciplineMins): string | null {
  if (!templates.length) return 'Musí zůstat aspoň jedna šablona.';
  const seen = new Set<string>();
  for (const t of templates) {
    const n = t.name.trim();
    if (!n) return 'Šablona musí mít název.';
    if (seen.has(n.toLocaleLowerCase('cs'))) return `Šablona „${n}“ už existuje.`;
    seen.add(n.toLocaleLowerCase('cs'));
    if (!t.selection.length) return `Šablona „${n}“ nemá žádnou disciplínu.`;
    if (!DURATION_OPTIONS.includes(t.durationMin)) return `Délka šablony „${n}“ musí být 1:00–4:00 po 15 min.`;
    for (const b of t.breaks ?? []) if (!BREAK_OPTIONS.includes(b.min)) return `Pauza v šabloně „${n}“ musí být 5–30 min po 5.`;
    for (const [id, k] of Object.entries(t.rounds ?? {}) as [DisciplineId, number][]) {
      const paired = defaultMatchRounds(id) === 2;
      if (!Number.isInteger(k) || k < 1 || k > 20 || (paired && k % 2)) return `Počet kol v šabloně „${n}“ musí být 1–20 (párové po dvou).`;
    }
  }
  for (const d of DEFAULT_DISCIPLINES) {
    const m = mins[d.id];
    if (m !== undefined && !validMin(m, d.id))
      return `Délka kola musí být ${MIN_ROUND}–${MAX_ROUND} minut (${resolveCatalog({}).disciplines.find((x) => x.id === d.id)!.name}).`;
  }
  return null;
}

/** Formulář úpravy disciplíny – co admin edituje. */
export interface DisciplineForm {
  name: string;
  /** Délka kola (cvičení); u zápasů a simulace se nepoužívá – počítá se z doby míčku. */
  min: number;
  /** Doba míčku v sekundách (zápasy a simulace); null = výchozí. */
  ballSec: number | null;
  skills: Skill[];
  /** Tahák (řádky s ikonou). */
  tips: TipLine[];
}

/** Aktuální hodnoty disciplíny (výchozí + katalog) do formuláře. */
export function catalogForm(id: DisciplineId, data: CatalogData = {}): DisciplineForm {
  const c = resolveCatalog(data);
  const d = c.disciplines.find((x) => x.id === id)!;
  return {
    name: d.name,
    min: d.min,
    ballSec: d.ballSec ?? null,
    skills: [...(d.skills ?? [])],
    tips: (c.tips[id] ?? defaultTips(id)).map((l) => ({ ...l })),
  };
}

export function validateDisciplineForm(f: DisciplineForm, id?: DisciplineId): string | null {
  if (!f.name.trim()) return 'Název nesmí být prázdný.';
  if (!validMin(f.min, id)) return `Délka kola musí být ${MIN_ROUND}–${MAX_ROUND} minut.`;
  if (f.ballSec !== null && !validBallSec(f.ballSec)) return `Doba míčku musí být ${MIN_BALL_SEC}–${MAX_BALL_SEC} s (celé sekundy).`;
  return validateTips(f.tips);
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function withEntry(data: CatalogData, id: DisciplineId, e: DisciplineEdit): CatalogData {
  const disciplines = { ...data.disciplines };
  if (Object.keys(e).length) disciplines[id] = e;
  else delete disciplines[id];
  const { disciplines: _, ...rest } = data;
  return Object.keys(disciplines).length ? { ...rest, disciplines } : rest;
}

/** Uloží formulář: u disciplíny jen rozdíly proti výchozím (tahák taky); dřívější dlouhá nápověda zůstane, jak byla. */
export function saveDiscipline(data: CatalogData, id: DisciplineId, f: DisciplineForm): CatalogData {
  const d = def0(id);
  const e: DisciplineEdit = {};
  if (f.name.trim() !== d.name) e.name = f.name.trim();
  // Zápasy a simulace (18. 11. 2026): délka kola se počítá z doby míčku, ruční délka se už neukládá.
  if (usesBalls(id)) {
    if (f.ballSec !== null) e.ballSec = f.ballSec;
  } else if (f.min !== d.min) e.min = f.min;
  if (!same(f.skills, d.skills ?? [])) e.skills = [...f.skills];
  const tips = f.tips.map((l) => ({ kind: l.kind, text: l.text.trim() }));
  if (!same(tips, defaultTips(id))) e.tips = tips;
  const oldHelp = data.disciplines?.[id]?.help;
  if (oldHelp) e.help = oldHelp;
  return withEntry(data, id, e);
}

/** Obnovit výchozí: smaže úpravy disciplíny (vlastní nápovědu taky; sdílenou u vlastníka nechá). */
export const resetDiscipline = (data: CatalogData, id: DisciplineId): CatalogData => withEntry(data, id, {});

/** Uloží sadu štítků; shodná s výchozí se neukládá. */
export function saveSkills(data: CatalogData, list: readonly SkillDef[]): CatalogData {
  const { skills: _, ...rest } = data;
  const clean = list.map((s) => ({ ...s, name: s.name.trim() }));
  return same(clean, DEFAULT_SKILLS) ? rest : { ...rest, skills: clean };
}

export function validateSkills(list: readonly SkillDef[]): string | null {
  const seen = new Set<string>();
  for (const s of list) {
    const n = s.name.trim();
    if (!n) return 'Štítek musí mít název.';
    const k = n.toLocaleLowerCase('cs');
    if (seen.has(k)) return `Štítek „${n}“ už existuje.`;
    seen.add(k);
  }
  return null;
}
