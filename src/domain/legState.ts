import type { Match, Score } from './types';

export const LEG_TO = 6;
export const LEG_CAP = 10;
export const MAX_LOSSES = 30;

const isFiveFive = (m: Match) => !!m.start && m.start[0] === 5 && m.start[1] === 5;

/**
 * Starší simulace se zapisuje v setech (ga/gb = vyhrané sety 0..2). Od 18. 11. 2026 nese zápas simulace
 * BO formát a zapisuje se po legech jako ostatní zápasy; v setech zůstává simulace bez formátu
 * (klasický trénink, kolo zamčené před změnou).
 */
export const setScores = (m: Match): boolean => m.block === 'sim' && m.bestOf === undefined;

/** Stav na stole: odehrané góly + scénářový start. */
export function tableScore(m: Match, s: Score | undefined): [number, number] {
  const [sa, sb] = m.start ?? [0, 0];
  return [(s?.ga ?? 0) + sa, (s?.gb ?? 0) + sb];
}


/** Góly na vyhraný leg (BO formát, jinak 6). */
export const legTarget = (m: Match): number => m.legTo ?? LEG_TO;
/** Leg o 2 góly: scénář 5:5, nebo rozhodující leg s nastavením „o 2“. */
export const winsByTwo = (m: Match): boolean => isFiveFive(m) || !!m.winBy2;
const byTwo = winsByTwo;
/** Strop legu o 2 góly. */
export const legCap = (m: Match): number => (isFiveFive(m) ? LEG_CAP : (m.cap ?? LEG_CAP));

/** PRD 7.1: konec legu – do 6 (BO formát: do legTo); 5:5 a rozhodující leg o 2 se stropem; starší simulace do 2 setů. */
export function legOver(m: Match, s: Score | undefined): { over: boolean; winner: 'A' | 'B' | null } {
  const [a, b] = setScores(m) ? [s?.ga ?? 0, s?.gb ?? 0] : tableScore(m, s);
  let over: boolean;
  if (setScores(m)) over = a >= 2 || b >= 2;
  else if (byTwo(m)) over = (Math.max(a, b) >= legTarget(m) && Math.abs(a - b) >= 2) || Math.max(a, b) >= legCap(m);
  else over = Math.max(a, b) >= legTarget(m);
  return { over, winner: over ? (a > b ? 'A' : b > a ? 'B' : null) : null };
}

/**
 * Nejvyšší hodnota pole při ťukání: góly do 6 na stole (5:5 do stropu 10), sety starší simulace ≤ 2, ztráty ≤ 30.
 * Stejný strop dostane i databáze, takže dva telefony, které ťuknou poslední gól, neudělají 7:4.
 */
export function bumpLimit(m: Match, field: keyof Score): number {
  if (field === 'la' || field === 'lb') return MAX_LOSSES;
  if (setScores(m)) return 2;
  const offset = field === 'ga' ? (m.start?.[0] ?? 0) : (m.start?.[1] ?? 0);
  return (byTwo(m) ? legCap(m) : legTarget(m)) - offset;
}

/** 2ball (30. 11. 2026): jedna akce může dát 2 body (dva góly naráz) – zápis tlačítkem +2. */
export const twoPoints = (m: Match): boolean => m.discipline === 'twoBall';

/** Strop gólů strany při +2 ve 2ballu: leg do legTo jde ukončit o bod výš (7 : 5); rozhodující leg o 2 do stropu. */
export function twoLimit(m: Match, field: 'ga' | 'gb'): number {
  const offset = field === 'ga' ? (m.start?.[0] ?? 0) : (m.start?.[1] ?? 0);
  return (byTwo(m) ? legCap(m) : legTarget(m) + 1) - offset;
}

/**
 * Strop ťuknutí pro databázi (tap_score). U 2ballu i pro +1 strop o bod výš (30. 11. 2026): telefon, který ještě
 * nevidí 7 z +2 jiného telefonu, jinak 7 sníží na 6. Lokálně tlačítko +1 končí dál na konci legu (bumpLimit).
 */
export function tapMax(m: Match, field: keyof Score): number {
  return twoPoints(m) && (field === 'ga' || field === 'gb') ? twoLimit(m, field) : bumpLimit(m, field);
}

/**
 * +2 ve 2ballu: nový stav, kolik gólů přibylo (1–2, u stropu 1) a strop pro databázi (každý gól je jedno
 * ťuknutí se stejným stropem). Null: není 2ball, leg je dohraný, nebo už je na stropu.
 */
export function bumpTwo(m: Match, s: Score, field: 'ga' | 'gb'): { score: Score; goals: number; max: number } | null {
  if (!twoPoints(m) || legOver(m, s).over) return null;
  const max = twoLimit(m, field);
  const cur = s[field] ?? 0;
  const next = Math.min(max, cur + 2);
  if (next <= cur) return null;
  return { score: { ...s, ga: s.ga ?? 0, gb: s.gb ?? 0, [field]: next }, goals: next - cur, max };
}

/**
 * 2ball – zápis čísla na notebooku (30. 11. 2026): je stav možný? Nad legTo (7) se dá dostat jen přes +2,
 * tedy z rozehraného legu o 2 góly níž (5 → 7 proti nejvýš 5); 7 : 6 ani 7 proti 6+ nejde. Strop = twoLimit.
 * Rozhodující leg o 2 a ostatní zápasy beze změny (true).
 */
export function twoScoreOk(m: Match, s: Score): boolean {
  if (!twoPoints(m) || byTwo(m)) return true;
  return (['ga', 'gb'] as const).every((f) => {
    const v = s[f];
    if (v == null) return true;
    if (v > twoLimit(m, f)) return false;
    if (tableScore(m, { [f]: v })[f === 'ga' ? 0 : 1] <= legTarget(m)) return true;
    return !legOver(m, { ...s, [f]: v - 2 }).over;
  });
}

/**
 * Přičte/odečte ťuknutím; nejde pod 0 ani přes strop. Druhé pole dvojice (góly / ztráty)
 * dostane 0, aby se leg 6:0 počítal jako zapsaný (souhrn bere jen legy s oběma góly).
 */
export function bump(m: Match, s: Score, field: keyof Score, delta: number): Score {
  const next = Math.min(bumpLimit(m, field), Math.max(0, (s[field] ?? 0) + delta));
  const pair: (keyof Score)[] = field === 'ga' || field === 'gb' ? ['ga', 'gb'] : ['la', 'lb'];
  const out: Score = { ...s };
  for (const f of pair) out[f] = s[f] ?? 0;
  out[field] = next;
  return out;
}

/**
 * Předvyplnění při zápisu kliknutím: když jedna strana skončila na `v` (stav na stole),
 * jaký stav má vítěz? Do 6 → 6; 5:5 o 2 góly se stropem 10 → v + 2, nejvýš 10;
 * starší simulace → 2 sety. Když `v` samo je vítězné, vrací null (poraženého neznáme).
 */
export function winnerFor(m: Match, v: number): number | null {
  if (setScores(m)) return v < 2 ? 2 : null;
  if (byTwo(m)) return v >= legCap(m) ? null : Math.min(legCap(m), Math.max(legTarget(m), v + 2));
  return v < legTarget(m) ? legTarget(m) : null;
}

/** Daň za ztrátu: ztráta strany je hned gól soupeře – které gólové pole ztráta zvedne (jinak null). */
export function taxGoal(m: Match, field: keyof Score): 'ga' | 'gb' | null {
  if (!m.lossTax) return null;
  return field === 'la' ? 'gb' : field === 'lb' ? 'ga' : null;
}

/**
 * Kolik ztrát může strana reálně mít. U Daně je každá ztráta hned gól soupeře, takže nejvýš tolik,
 * kolik soupeři zbývá gólů do jeho stropu – jeho góly z mých ztrát se do toho nepočítají
 * (za 0:0 tedy 6). Jinak MAX_LOSSES.
 */
export function maxLosses(m: Match, s: Score, field: 'la' | 'lb'): number {
  const g = taxGoal(m, field);
  if (!g) return MAX_LOSSES;
  const fromPlay = Math.max(0, (s[g] ?? 0) - (s[field] ?? 0));
  return Math.max(0, bumpLimit(m, g) - fromPlay);
}

/**
 * Zápis počtu ztrát (notebook): u Daně se góly soupeře změní o stejný rozdíl (ztráta = jeho gól).
 * Druhé pole dvojice dostane 0 jako u ťukání; hodnota se drží v 0…maxLosses.
 */
export function setLosses(m: Match, s: Score, field: 'la' | 'lb', v: number): Score {
  const other = field === 'la' ? 'lb' : 'la';
  const next: Score = { ...s, [other]: s[other] ?? 0, [field]: Math.min(maxLosses(m, s, field), Math.max(0, v)) };
  const g = taxGoal(m, field);
  if (g) {
    next[g] = Math.max(0, (s[g] ?? 0) - (s[field] ?? 0)) + next[field]!;
    const og = g === 'ga' ? 'gb' : 'ga';
    next[og] = s[og] ?? 0;
  }
  return next;
}
