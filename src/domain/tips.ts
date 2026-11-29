/**
 * Tahák (27. 11. 2026, *rozhodnutí uživatele*): nápověda disciplíny jako pár krátkých řádků s ikonou –
 * hráč ji otevře, když neví, jak se disciplína hraje. Ukazuje se pod otazníkem kola (Moje hry, rozpis)
 * i na stránce Disciplíny; admin ji upravuje v katalogu (catalog.ts, `tips`).
 * Co ukazuje karta kola (délka, pokusy, do 6, rozhodčí, štítky Zeď / start), v taháku není.
 */
import type { DisciplineId } from './types';

/** Druh řádku: ▶ co děláš, ✓ co se počítá, ! pozor, ⇄ střídání, ✎ co zapsat; `sub` = doplněk předchozího řádku. */
export type TipKind = 'go' | 'ok' | 'warn' | 'swap' | 'rec' | 'sub';

export interface TipLine {
  kind: TipKind;
  text: string;
}

export const TIP_KINDS: readonly { id: TipKind; symbol: string; label: string }[] = [
  { id: 'go', symbol: '▶', label: 'Co děláš' },
  { id: 'ok', symbol: '✓', label: 'Počítá se' },
  { id: 'warn', symbol: '!', label: 'Pozor' },
  { id: 'swap', symbol: '⇄', label: 'Střídání' },
  { id: 'rec', symbol: '✎', label: 'Zápis' },
  { id: 'sub', symbol: '·', label: 'Doplněk' },
];

const KINDS = new Set<string>(TIP_KINDS.map((k) => k.id));
const t = (kind: TipKind, text: string): TipLine => ({ kind, text });
const RECORD_START = t('rec', 'Zapiš stav na stole, start appka odečte.');

/** Výchozí taháky nabízených disciplín. Vyřazené (a stanoviště starých tréninků) mají dál dlouhé vysvětlivky (content.ts). */
export const DEFAULT_TIPS: Partial<Record<DisciplineId, readonly TipLine[]>> = {
  warmup: [t('go', 'Cvičíš sám na své straně s vlastním míčem.'), t('go', 'Timer ukazuje cvik a čas. Před každým cvikem máš 5 s.'), t('rec', 'Nic se nezapisuje.')],
  warmupPasses: [t('go', 'Přihraj z pětky na trojku. Soupeř brání pětkou.'), t('ok', 'Trojka míč přijme pod kontrolou.'), t('swap', 'Po 20 pokusech si role vyměníte.')],
  passWallLane: [t('go', 'Přihraj z pětky na trojku. 1. kolo ke zdi, 2. kolo po lajně.'), t('ok', 'Trojka míč přijme pod kontrolou.')],
  fiveBarControl: [
    t('go', '3× rozehraj na 3 dotyky. Dvakrát vrať míč na střed, potřetí projdi na trojku.'),
    t('ok', 'Gól ze série.'),
    t('warn', 'Soupeř brání pětkou. Ztráta sérii ukončí.'),
    t('swap', 'Po 20 sériích si role vyměníte.'),
  ],
  penaltyKeeper: [
    t('go', 'Nastav míč na trojce → 3 dotyky → střela z místa.'),
    t('go', 'Každé kolo jedna varianta podle tebe, např. stahovačka krátká / dlouhá.'),
    t('warn', 'Celý pokus do 15 s. Soupeř brání brankou a dvojkou.'),
    t('swap', 'Po 20 střelách se vystřídáte.'),
  ],
  penaltySolo: [
    t('go', 'Nastav míč na trojce → 3 dotyky → střela z místa.'),
    t('go', 'Každé kolo jedna varianta podle tebe, např. stahovačka krátká / dlouhá.'),
    t('warn', 'Celý pokus do 15 s.'),
  ],
  backShotKeeper: [t('go', 'Střela z dvojky z nastaveného míče. Soupeř brání.'), t('go', 'Každé kolo jedna varianta podle tebe.'), t('swap', 'Po 20 střelách se vystřídáte.')],
  backShotSolo: [t('go', 'Střela z dvojky z nastaveného míče, nikdo nebrání.'), t('go', 'Každé kolo jedna varianta podle tebe.')],
  clearing: [
    t('go', 'Z branky nebo dvojky dostaň míč za soupeřovu pětku.'),
    t('warn', 'Soupeř brání trojkou a pětkou.'),
    t('go', 'Každé kolo jedna varianta podle tebe.'),
    t('swap', 'Po 20 pokusech se vystřídáte.'),
  ],
  looseBall: [
    t('go', 'Partner ti posílá míč odrazem, kutálením nebo nepřesnou přihrávkou. 1. kolo po zdi, 2. kolo středem.'),
    t('ok', 'Zastavíš ho pod kontrolou v brance nebo na dvojce.'),
    t('swap', 'Po 20 pokusech se vystřídáte.'),
  ],
  chain: [
    t('go', 'Dvojka → pětka → trojka → gól. Soupeř brání.'),
    t('warn', 'Míč zpět na tyč, ze které jsi přihrával = neúspěch.'),
    t('swap', 'Ve dvojici se střídáte, každý má 20 pokusů.'),
  ],
  streakShot3: [t('go', 'Pořád stejná střela z trojky, např. stahovačka do dlouhého rohu.'), t('ok', '10 gólů po sobě, co nejrychleji.'), t('warn', 'Vedle = série jede od nuly.')],
  streakPass5: [
    t('go', 'Pořád stejná přihrávka z pětky na trojku, např. ke zdi.'),
    t('ok', '10 po sobě, které trojka přijme pod kontrolou. Co nejrychleji.'),
    t('warn', 'Nepovedená = série jede od nuly.'),
  ],
  streakShot2: [t('go', 'Pořád stejná střela z dvojky.'), t('ok', '10 gólů po sobě, co nejrychleji.'), t('warn', 'Vedle = série jede od nuly.')],
  streakPass2: [
    t('go', 'Pořád stejná přihrávka z dvojky na pětku.'),
    t('ok', '10 po sobě, které pětka přijme pod kontrolou. Co nejrychleji.'),
    t('warn', 'Nepovedená = série jede od nuly.'),
  ],
  normal: [t('go', 'Leg do 6 bez dalších pravidel.')],
  lossTax: [
    t('warn', 'Ztráta = gól soupeře.'),
    t('sub', 'Pětka: soupeř ti vezme míč dřív, než vystřelíš.'),
    t('sub', 'Branka a dvojka: míč zastavený aspoň 1 s skončí u soupeře bez tvé střely.'),
    t('sub', 'Neplatí: odražený míč hned po bloku.'),
    t('rec', 'Ztráty čárkuje rozhodčí.'),
  ],
  wall: [t('go', 'Strana se štítkem Zeď nesmí riskovat: drží míč, nespěchá, střílí jen z jistoty.'), t('go', 'Druhá strana ji musí prolomit.')],
  start03: [t('go', 'Leg začíná 0:3. Nehraj odevzdaně.'), RECORD_START],
  start44: [t('go', 'Leg začíná 4:4.'), RECORD_START],
  start45: [t('go', 'Leg začíná 4:5. Vepředu stačí gól, pozadu se ubraň a dej dva.'), RECORD_START],
  start55: [t('go', 'Leg začíná 5:5. Vyhrává náskok 2 gólů, nejvýš do 10.'), RECORD_START],
  singles: [t('go', 'Leg do 6 jeden na jednoho, bez dalších pravidel.')],
  goalieWar: [t('go', 'Hraje se jen brankou a dvojkou, pětka a trojka se nepoužívají.')],
  penalty6: [t('go', 'Jeden střílí z trojky z nastaveného míče, druhý brání brankou a dvojkou.'), t('swap', 'Po každé střele se role prohodí.')],
  simShort: [t('go', 'Kapitáni napíšou zápis, hosté první. Fáze začne, až potvrdí oba.'), t('ok', 'Bod za vyhraný zápas. Při 2 : 2 rozhodnou penalty.'), t('rec', 'Zápis i skóre v Moje hry.')],
  simFull: [
    t('go', 'Ligový zápis po fázích: 1+2, 3+4, 5, 6+7, 8+9, 10.'),
    t('warn', 'Hráč hraje jen za jeden klíč a nejvýš jeden singl.'),
    t('swap', 'Střídá se jen před fází.'),
    t('ok', 'Při 5 : 5 rozhodnou penalty.'),
  ],
  twoBall: [
    t('go', '2 na 2 se dvěma míčky, podávají oba obránci naráz.'),
    t('ok', 'Gól a druhý míček zastavený (STOP) = 1 bod, dva góly = 2 body, góly obou stran = nic.'),
    t('warn', 'Míček nesmí stát déle než 1 s, z hrany se nestřílí.'),
    t('rec', '2 body = ťukni dvakrát.'),
  ],
  fourOnFour: [t('go', '4 na 4, každou tyč drží jeden hráč.'), t('warn', 'Druhou rukou se nedotýkej stolu ani spoluhráče – ztráta míče.')],
  sim: [t('go', 'Dva týmy s pevnou nominací, zápasy na víc legů podle formátu kola.'), t('warn', 'Rozhodující leg o 2 góly se stropem.'), t('ok', 'Vyhrává tým s víc vyhranými zápasy.')],
};

/** Taháky upravené v katalogu (nastavuje applyCatalog). */
let TIP_OVERRIDES: Partial<Record<DisciplineId, TipLine[]>> = {};

export function setTipOverrides(o: Partial<Record<DisciplineId, TipLine[]>>): void {
  TIP_OVERRIDES = o;
}

/** Výchozí tahák disciplíny (kopie); vyřazená nemá žádný. */
export const defaultTips = (id: DisciplineId): TipLine[] => (DEFAULT_TIPS[id] ?? []).map((l) => ({ ...l }));

/** Tahák disciplíny (katalog, jinak výchozí); null = disciplína tahák nemá (vyřazená). */
export function tipsOf(id: DisciplineId): TipLine[] | null {
  const own = TIP_OVERRIDES[id];
  if (own?.length) return own;
  return DEFAULT_TIPS[id] ? defaultTips(id) : null;
}

/** Řádky taháku z úložiště: jen platný druh a neprázdný text; nic platného = undefined. */
export function cleanTips(x: unknown): TipLine[] | undefined {
  if (!Array.isArray(x)) return undefined;
  const out = x
    .filter((l): l is TipLine => !!l && typeof l === 'object' && KINDS.has((l as TipLine).kind) && typeof (l as TipLine).text === 'string')
    .map((l) => ({ kind: l.kind, text: l.text.trim() }))
    .filter((l) => l.text);
  return out.length ? out : undefined;
}

/** Kontrola taháku v editoru: aspoň jeden řádek, žádný prázdný, doplněk nesmí být první. */
export function validateTips(lines: readonly TipLine[]): string | null {
  if (!lines.length) return 'Tahák potřebuje aspoň jeden řádek.';
  if (lines.some((l) => !l.text.trim())) return 'Řádek taháku nesmí být prázdný.';
  if (lines[0].kind === 'sub') return 'Doplněk nemůže být první řádek.';
  return null;
}
