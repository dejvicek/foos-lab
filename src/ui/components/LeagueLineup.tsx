import { useState } from 'react';
import { discipline } from '../../domain/disciplines';
import { keyLabel, lineupKey, penaltyShooters, type LeagueMatchDef, type LeaguePhase } from '../../domain/league';
import { keyHolders, phaseStatus, pickSize, validateLineup, type LineupError } from '../../domain/lineup';
import type { DisciplineId, LeagueSetup, LeagueSide, Lineup, PenaltyShot, PlayerId, Training } from '../../domain/types';

/** Zápisy ligy (stejné podpisy jako akce AppStore). */
export interface LeagueActions {
  saveLineup(trainingId: string, phaseId: string, side: LeagueSide, l: Lineup, confirm: boolean): void;
  tapPenalty(trainingId: string, shot: PenaltyShot): void;
  undoPenalty(trainingId: string, shotId: string): void;
  setPenaltyFirst(trainingId: string, side: LeagueSide): void;
}

export const SIDE_NAME: Record<LeagueSide, string> = { home: 'Domácí', guest: 'Hosté' };
/** „vyhráli domácí“, „začínají hosté“. */
export const SIDE_WORD: Record<LeagueSide, string> = { home: 'domácí', guest: 'hosté' };
/** „Čeká se na zápis domácích / hostů“, „Sestava hostů“. */
export const SIDE_OF: Record<LeagueSide, string> = { home: 'domácích', guest: 'hostů' };
export const otherSide = (s: LeagueSide): LeagueSide => (s === 'home' ? 'guest' : 'home');

const captainOf = (s: Pick<LeagueSetup, 'homeCaptain' | 'guestCaptain'>, side: LeagueSide): PlayerId => (side === 'home' ? s.homeCaptain : s.guestCaptain);
/**
 * Píše přihlášený za stranu, jejíž není kapitán (organizátor / admin za kapitána, 30. 11. 2026)? Bez známého
 * přihlášeného (undefined) se počítá s kapitánem – dosavadní texty.
 */
export const actsFor = (s: Pick<LeagueSetup, 'homeCaptain' | 'guestCaptain'>, side: LeagueSide, viewerId: PlayerId | null | undefined): boolean =>
  viewerId !== undefined && viewerId !== captainOf(s, side);
/** „Zápis za hosty (kapitán Vávra)“. */
export const writeForText = (s: Pick<LeagueSetup, 'homeCaptain' | 'guestCaptain'>, side: LeagueSide, names: Record<PlayerId, string>): string =>
  `Zápis za ${side === 'home' ? 'domácí' : 'hosty'} (kapitán ${names[captainOf(s, side)] ?? '?'})`;

/** Volba disciplíny ve fázi (návrh simulace ligy): název a krátký popis dlaždice. */
const CHOICE: Partial<Record<DisciplineId, { name: string; what: string }>> = {
  goalieWar: { name: 'Goalie War', what: 'jen branka a dvojka' },
  singles: { name: '1 na 1', what: 'singl' },
  twoBall: { name: '2ball', what: '2 hráči' },
  fourOnFour: { name: '4 na 4', what: '4 hráči' },
};
export const choiceName = (id: DisciplineId): string => CHOICE[id]?.name ?? discipline(id).name;

/** Chyba zápisu česky (validateLineup); `n` = počet střelců penalt. */
export function lineupErrorText(e: LineupError, names: Record<PlayerId, string>, n: number): string {
  const who = e.player ? (names[e.player] ?? '?') : 'Hráč';
  switch (e.code) {
    case 'missing':
      return 'Obsaď všechny klíče a zápasy.';
    case 'notInTeam':
      return 'Hráč není v tvém týmu.';
    case 'samePhase':
      return 'Hráč nemůže hrát dva zápasy v jedné fázi.';
    case 'twoKeys':
      return `${who} už hrál za jiný klíč.`;
    case 'twoSingles':
      return `${who} už hrál singl.`;
    case 'orderCount':
      return `Vyber ${n} střelce.`;
    case 'order':
      return 'Každý střelec jen jednou.';
    case 'confirmed':
      return 'Zápis už je potvrzený.';
  }
}

const confirmed = (l?: Lineup): boolean => l?.confirmedAt != null;

/** Výběr hráče týmu (prázdné = „Vyber hráče“). */
export function PlayerSelect({
  label,
  value,
  team,
  names,
  onChange,
}: {
  label: string;
  value: PlayerId | null | undefined;
  team: PlayerId[];
  names: Record<PlayerId, string>;
  onChange(p: PlayerId | null): void;
}) {
  return (
    <select aria-label={label} className={value ? '' : 'empty'} value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">Vyber hráče</option>
      {team.map((p) => (
        <option key={p} value={p}>
          {names[p] ?? '?'}
        </option>
      ))}
    </select>
  );
}

/** Klíče strany, které fáze používá (A–D / 1–4 jako indexy). */
const phaseKeys = (phase: LeaguePhase, side: LeagueSide): number[] =>
  [...new Set(phase.matches.flatMap((m) => (m.kind === 'keys' ? (side === 'home' ? m.homeKeys : m.guestKeys) : [])))].sort((a, b) => a - b);

const keysOf = (m: Extract<LeagueMatchDef, { kind: 'keys' }>, side: LeagueSide) => (side === 'home' ? m.homeKeys : m.guestKeys);

/** Hráči strany v zápase podle sestavy. */
function playersIn(def: LeagueMatchDef, side: LeagueSide, l: Lineup | undefined): PlayerId[] {
  if (def.kind === 'keys') return keysOf(def, side).map((i) => l?.keys?.[i]).filter((p): p is PlayerId => !!p);
  return (l?.picks?.[def.no] ?? []).filter(Boolean);
}

/** Popis zápasu s výběrem hráčů: singl, zvolená disciplína. */
function pickWhat(def: LeagueMatchDef, choice: DisciplineId | undefined): string {
  if (def.kind !== 'pick') return 'čtyřhra';
  if (def.singles) return 'singl';
  if (def.choice) return choice ? choiceName(choice) : 'volí domácí';
  return '';
}

const nm = (ids: PlayerId[], names: Record<PlayerId, string>) => ids.map((p) => names[p] ?? '?').join(' + ');

/** Potvrzená sestava strany po zápasech (šedě; u soupeře jen potvrzená – zápis naslepo). */
function LockedLineup({ phase, side, l, choice, names, label }: { phase: LeaguePhase; side: LeagueSide; l: Lineup; choice?: DisciplineId; names: Record<PlayerId, string>; label: string }) {
  return (
    <div className="lg-locked" role="region" aria-label={label}>
      {phase.matches.map((def) => {
        const ps = playersIn(def, side, l);
        const what = pickWhat(def, choice);
        return (
          <div key={def.no} className="lg-row">
            <span className={`lg-key${side === 'guest' ? ' b' : ''}`}>{side === 'home' ? 'D' : 'H'}</span>
            <span>
              Zápas {def.no}: <b>{nm(ps, names)}</b>
              {def.kind === 'keys' ? ` (${keysOf(def, side).map((i) => keyLabel(side, i)).join(', ')})` : what ? ` (${what})` : ''}
            </span>
          </div>
        );
      })}
    </div>
  );
}

interface Props {
  training: Training;
  /** Týmy srovnané s přítomnými (reconcileSetup). */
  setup: LeagueSetup;
  /** Strana, jejíž zápis se píše (kapitán; organizátor a admin kteroukoli). */
  side: LeagueSide;
  phase: LeaguePhase;
  names: Record<PlayerId, string>;
  actions: LeagueActions;
  /** Přihlášený hráč: když není kapitánem strany (organizátor, admin), texty říkají, za koho píše. */
  viewerId?: PlayerId | null;
}

/**
 * Zápis sestavy jedné fáze simulace ligy (návrh „Zápis jedné fáze v Moje hry“): domácí volí disciplínu → hosté píšou
 * první → domácí vidí potvrzené hosty a píšou. Soupeřův nepotvrzený zápis se nikdy nezobrazí (naslepo jen v UI).
 */
export function LeagueLineup({ training, setup, side, phase, names, actions, viewerId }: Props) {
  const acting = actsFor(setup, side, viewerId);
  const lineups = training.lineups ?? {};
  const status = phaseStatus(phase, lineups);
  const own = lineups[lineupKey(phase.id, side)];
  const opp = lineups[lineupKey(phase.id, otherSide(side))];
  const homeChoice = lineups[lineupKey(phase.id, 'home')]?.choice;
  const team = side === 'home' ? setup.home : setup.guest;
  const keyIdx = phaseKeys(phase, side);
  const prev = keyIdx.length ? keyHolders(setup, lineups, side, phase.id) : [];
  const choiceDef = phase.matches.find((m): m is Extract<LeagueMatchDef, { kind: 'pick' }> => m.kind === 'pick' && !!m.choice);
  const picksDefs = phase.matches.filter((m): m is Extract<LeagueMatchDef, { kind: 'pick' }> => m.kind === 'pick');
  const [draft, setDraft] = useState<Lineup>(() => ({
    ...(keyIdx.length ? { keys: own?.keys ?? prev } : {}),
    picks: own?.picks ?? {},
    ...(own?.choice ? { choice: own.choice } : {}),
  }));
  const [tried, setTried] = useState(false);
  const choice = side === 'home' ? (draft.choice ?? homeChoice) : homeChoice;
  const kicker = <p className="lg-kicker">Simulace ligy · {phase.label}</p>;

  // Potvrzeno: vlastní sestava a na koho se čeká.
  if (confirmed(own))
    return (
      <div className="league-card" role="region" aria-label="Zápis sestavy">
        {kicker}
        <p className="lg-big">✓ Zápis potvrzený</p>
        {status === 'confirmed' && confirmed(opp) && <LockedLineup phase={phase} side={otherSide(side)} l={opp!} choice={choice} names={names} label={`Sestava ${SIDE_OF[otherSide(side)]}`} />}
        <LockedLineup phase={phase} side={side} l={own!} choice={choice} names={names} label={acting ? `Sestava ${SIDE_OF[side]}` : 'Tvoje sestava'} />
        <p className="lg-state">{status === 'confirmed' ? 'Fáze může začít.' : `Čeká se na zápis ${SIDE_OF[otherSide(side)]}`}</p>
      </div>
    );

  // Volba disciplíny: domácí volí, hosté čekají.
  if (status === 'choice' && choiceDef) {
    if (side === 'guest')
      return (
        <div className="league-card" role="region" aria-label="Zápis sestavy">
          {kicker}
          <p className="lg-state wait">Čeká se na volbu domácích</p>
        </div>
      );
    const others = phase.matches.filter((m) => m !== choiceDef);
    return (
      <div className="league-card" role="region" aria-label="Volba disciplíny">
        <p className="lg-kicker">
          Zápas {choiceDef.no} · {acting ? `volba za domácí (kapitán ${names[setup.homeCaptain] ?? '?'})` : 'ty volíš'}, hosté pak píšou
        </p>
        <p className="lg-big">
          Co se bude hrát {choiceDef.no === 4 ? 've' : 'v'} {choiceDef.no}. zápase?
        </p>
        <div className="lg-choice">
          {choiceDef.choice!.map((id) => (
            <button key={id} type="button" className="lg-opt" aria-pressed={draft.choice === id} onClick={() => setDraft({ ...draft, choice: id })}>
              <b>{choiceName(id)}</b>
              <span>{CHOICE[id]?.what}</span>
            </button>
          ))}
        </div>
        <button type="button" className="lg-go" disabled={!draft.choice} onClick={() => actions.saveLineup(training.id, phase.id, 'home', { choice: draft.choice }, false)}>
          Potvrdit volbu
        </button>
        {others.map((m) => (
          <p key={m.no} className="lg-state wait">
            Zápas {m.no} je {pickWhat(m, undefined)}, ten se nevolí.
          </p>
        ))}
      </div>
    );
  }

  // Domácí píšou až po potvrzení hostů.
  if (side === 'home' && !confirmed(opp))
    return (
      <div className="league-card" role="region" aria-label="Zápis sestavy">
        {kicker}
        {choiceDef && choice && (
          <p className="lg-row">
            Zápas {choiceDef.no}: zvolili jste <b>{choiceName(choice)}</b>
          </p>
        )}
        <p className="lg-state wait">Čeká se na zápis hostů</p>
      </div>
    );

  const sizeOf = (def: Extract<LeagueMatchDef, { kind: 'pick' }>) => pickSize(def, def.choice ? choice : undefined);
  const clean = (): Lineup => ({
    ...(keyIdx.length ? { keys: draft.keys } : {}),
    ...(picksDefs.length
      ? { picks: Object.fromEntries(picksDefs.map((d) => [d.no, Array.from({ length: sizeOf(d) }, (_, j) => draft.picks?.[d.no]?.[j] ?? '')])) }
      : {}),
    ...(side === 'home' && choiceDef && choice ? { choice } : {}),
  });
  const err = validateLineup(setup, lineups, phase.id, side, clean());
  const showErr = err && (tried || err.code !== 'missing');
  const setKey = (i: number, p: PlayerId | null) => {
    const keys = [...(draft.keys ?? [])];
    while (keys.length <= i) keys.push(null);
    keys[i] = p;
    setDraft({ ...draft, keys });
  };
  const setPick = (no: number, j: number, size: number, p: PlayerId | null) => {
    const cur = Array.from({ length: size }, (_, k) => draft.picks?.[no]?.[k] ?? '');
    cur[j] = p ?? '';
    setDraft({ ...draft, picks: { ...draft.picks, [no]: cur } });
  };
  const confirm = () => {
    setTried(true);
    const l = clean();
    if (validateLineup(setup, lineups, phase.id, side, l)) return;
    actions.saveLineup(training.id, phase.id, side, l, true);
  };
  const onKeys = new Set(keyIdx.map((i) => draft.keys?.[i]).filter(Boolean));
  const subs = team.filter((p) => !onKeys.has(p));
  const keyMatches = phase.matches.filter((m): m is Extract<LeagueMatchDef, { kind: 'keys' }> => m.kind === 'keys');

  return (
    <div className="league-card" role="region" aria-label="Zápis sestavy">
      <p className="lg-kicker">
        {acting
          ? `${writeForText(setup, side, names)} · ${side === 'guest' ? 'hosté píšou první' : 'hosté potvrdili'}`
          : side === 'guest'
            ? 'Tvůj zápis · hosté píšou první'
            : 'Hosté potvrdili · teď ty'}
      </p>
      {side === 'home' && <LockedLineup phase={phase} side="guest" l={opp!} choice={choice} names={names} label="Sestava hostů" />}
      {keyIdx.length > 0 && (
        <div className="lg-slots">
          {keyIdx.map((i) => {
            const was = prev[i];
            const now = draft.keys?.[i] ?? null;
            return (
              <div key={i} className="lg-slot">
                <span className={`lg-key${side === 'guest' ? ' b' : ''}`}>{keyLabel(side, i)}</span>
                {was && now !== was && (
                  <span className="lg-was">
                    <s>{names[was] ?? '?'}</s> →
                  </span>
                )}
                <PlayerSelect label={`Klíč ${keyLabel(side, i)}`} value={now} team={team} names={names} onChange={(p) => setKey(i, p)} />
              </div>
            );
          })}
          {subs.length > 0 && (
            <p className="lg-subs">
              {subs.length > 1 ? 'Náhradníci' : 'Náhradník'}: {subs.map((p) => names[p] ?? '?').join(', ')}
            </p>
          )}
          <div className="lg-pairs">
            {keyMatches.map((m) => (
              <div key={m.no}>
                Zápas {m.no}: <b>{keysOf(m, side).map((i) => keyLabel(side, i)).join(' + ')}</b> proti {keysOf(m, otherSide(side)).map((i) => keyLabel(otherSide(side), i)).join(' + ')}
              </div>
            ))}
          </div>
        </div>
      )}
      {picksDefs.map((def) => {
        const size = sizeOf(def);
        return (
          <div key={def.no} className="lg-match">
            <div className="lg-match-h">
              <span>
                Zápas {def.no} · {pickWhat(def, choice)}
              </span>
              {def.choice && side === 'guest' && <span>zvolili domácí</span>}
            </div>
            {Array.from({ length: size }, (_, j) => (
              <div key={j} className="lg-slot">
                <span className={`lg-key${side === 'guest' ? ' b' : ''}`}>{side === 'home' ? 'D' : 'H'}</span>
                <PlayerSelect
                  label={size > 1 ? `Zápas ${def.no}, hráč ${j + 1}` : `Zápas ${def.no}`}
                  value={draft.picks?.[def.no]?.[j] || null}
                  team={team}
                  names={names}
                  onChange={(p) => setPick(def.no, j, size, p)}
                />
              </div>
            ))}
          </div>
        );
      })}
      {picksDefs.length > 0 && <p className="lg-subs">Hraje kdokoli z týmu, jeden hráč nejvýš jeden zápas ve fázi.</p>}
      {showErr && (
        <p className="error" role="alert">
          {lineupErrorText(err!, names, penaltyShooters(setup))}
        </p>
      )}
      <button type="button" className="lg-go" onClick={confirm}>
        {side === 'home' ? 'Potvrdit a začít fázi' : 'Potvrdit zápis'}
      </button>
    </div>
  );
}

/** Stav zápisu pro hráče, který nepíše (návrh „Co mezitím vidí ostatní“): kdo už potvrdil. */
export function LeagueStatus({ training, setup, phase, names }: { training: Training; setup: LeagueSetup; phase: LeaguePhase; names: Record<PlayerId, string> }) {
  const lineups = training.lineups ?? {};
  const status = phaseStatus(phase, lineups);
  const state = (side: LeagueSide) => {
    if (confirmed(lineups[lineupKey(phase.id, side)])) return '✓ potvrzeno';
    if (status === 'choice') return side === 'home' ? 'volí…' : 'čeká…';
    return 'píše…';
  };
  return (
    <div className="league-card" role="region" aria-label="Zápis sestavy">
      <p className="lg-kicker">Simulace ligy · {phase.label}</p>
      <p className="lg-big">Píše se zápis</p>
      <div className="lg-checks">
        {(['guest', 'home'] as const).map((side) => (
          <div key={side}>
            <span>
              {SIDE_NAME[side]} ({names[side === 'home' ? setup.homeCaptain : setup.guestCaptain] ?? '?'})
            </span>
            <span className={confirmed(lineups[lineupKey(phase.id, side)]) ? 'ok' : ''}>{state(side)}</span>
          </div>
        ))}
      </div>
      <p className="lg-state wait">Až potvrdí oba, uvidíš, jestli hraješ.</p>
    </div>
  );
}
