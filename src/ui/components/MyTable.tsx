import { useEffect, useState } from 'react';
import { TrainingRecap } from './TrainingRecap';
import { matchState } from '../../domain/matchFormat';
import { rowKind, trainingProgress } from '../../domain/progress';
import { MyTimeline, RoundTileHead, roundName } from './RoundHeader';
import { CompactCell, Names } from './TrainingTable';
import { TableNo } from './TableNo';
import { flatRows, rowKey } from '../now';
import { pauseRows, type RoundStatus } from '../roundState';
import { keepLast, rowGoal, rowMinutes, rowName } from '../scheduleView';
import { canWriteLineup, myAssignments, type Assignment, type Viewer } from '../../domain/my';
import type { LeagueSide, Match, MatchId, PlayerId, Schedule, Score, SoloKey, Training } from '../../domain/types';
import { keysPerTeam, leaguePhases, lineupKey, reconcileSetup } from '../../domain/league';
import { currentPhase, phaseStatus } from '../../domain/lineup';
import { leagueSheet } from '../../domain/leagueSheet';
import { LeagueLineup, LeagueStatus, actsFor, writeForText, type LeagueActions } from './LeagueLineup';
import { PenaltyShootout } from './PenaltyShootout';
import { BlockEntry, GameProgress, hasRoundHelp, RoundHelp, type TapEntry, type TapSolo } from './BlockEntry';
import { ReadyMirror, type ReadySlot } from './ScoreMirror';
import type { ItemTiming } from './Timing';
import { drillItemId, readyKeys, type ItemState, type PauseState } from '../../domain/queue';
import { drillCount } from '../../domain/drillTap';
import { soloKey, soloMetric } from '../../domain/solo';
import { warmupState } from '../../domain/warmup';
import { fmtDur } from '../queue';

interface Props {
  schedule: Schedule;
  training: Training;
  names: Record<PlayerId, string>;
  playerId: PlayerId;
  /** Minuty od začátku tréninku, null = trénink není dnes. */
  since: number | null;
  onScore(id: MatchId, s: Score): void;
  onSolo(playerId: PlayerId, key: SoloKey, value: number | null): void;
  canMatch(m: Match): boolean;
  canSolo(group: PlayerId[], playerId: PlayerId): boolean;
  /** Telefon: ťukací zrcadlo; notebook: čísla na kliknutí. */
  tap?: TapEntry;
  /** Zdržovači: Zahájit / Ukončit; skóre až po zahájení. */
  timing?: ItemTiming;
  onTapSolo?: TapSolo;
  /** Nejbližší pauza, která ještě neskončila (lišta Další kolo: čeká se na pauzu / odpočet). */
  pause?: PauseState | null;
  /** Stav kol podle skutečnosti: barvy osy (odehraná plně) nezávisle na zobrazeném kole (19. 11. 2026). */
  rounds?: Map<string, RoundStatus> | null;
  /** Kdo se dívá (práva zápisu sestavy a penalt simulace ligy); chybí = hráč bez dalších práv. */
  viewer?: Viewer;
  /** Zápisy simulace ligy (sestavy, penalty); chybí = jen stav zápisu. */
  league?: LeagueActions;
}

function missing(a: Assignment, t: Training): boolean {
  if (a.match) {
    if ((a.match.bestOf ?? 1) > 1) return !matchState(a.match, t.scores).over;
    const s = t.scores[a.match.id];
    return s?.ga === undefined || s?.ga === null || s?.gb === undefined || s?.gb === null;
  }
  return false;
}

/** Výchozí kolo: dnes podle hodin, jinak první moje kolo bez zapsaného výsledku. */
function initialIndex(list: Assignment[], since: number | null, t: Training): number {
  if (since !== null) {
    let idx = 0;
    list.forEach((a, i) => {
      if (a.row.time <= since) idx = i;
    });
    return idx;
  }
  const i = list.findIndex((a) => a.role !== 'wait' && missing(a, t));
  return i < 0 ? 0 : i;
}

/**
 * PRD 4.7 Moje hry (19. 11. 2026, *rozhodnutí uživatele*, návrh „Moje hry od Připraven po další utkání“):
 * pořád stejná kostra – časová osa (▼ zobrazené kolo, zlatě orámované kolo, které je na řadě) → lišta „Další kolo“
 * (jen u dohraného kola) → karta kola jako v Rozpisu se stavovým proužkem → akční zóna (jediné místo s tlačítky).
 * Po konci zůstává otevřené dohrané kolo (výsledek, Průběh); další kolo nabídne lišta.
 */
export function MyTable(props: Props) {
  const { schedule, training, names, playerId, since, timing } = props;
  const list = myAssignments(schedule, playerId);
  const segs = trainingProgress(schedule, training.durationMin);
  const now = timing?.now ?? Date.now();
  const itemOf = (x: Assignment) =>
    x.role === 'wait' ? null : x.match ? x.match.id : x.group && x.table ? drillItemId(x.row, x.table, x.group.players) : null;
  const stOf = (x: Assignment | undefined): ItemState | undefined => {
    const id = x ? itemOf(x) : null;
    return id ? timing?.state(id) : undefined;
  };
  const ended = (x: Assignment | undefined) => stOf(x)?.endedAt !== undefined;
  const activeIdx = list.findIndex((x) => stOf(x)?.state === 'ready' || stOf(x)?.state === 'playing');
  const own = list.map((x, k) => ({ k, s: stOf(x) })).filter((x) => x.s);
  const lastEnded = [...own].reverse().find((x) => x.s!.endedAt !== undefined)?.k ?? -1;
  const firstOpen = own.find((x) => x.s!.endedAt === undefined)?.k ?? -1;
  // Simulace ligy (30. 11. 2026): fáze bez potvrzených sestav nemá utkání – kapitán píše zápis, ostatní vidí stav.
  const viewer = props.viewer ?? { playerId, isAdmin: false };
  const setup = training.league ? reconcileSetup(training.league, training.attendees) : null;
  const phases = setup ? leaguePhases(setup.length, keysPerTeam(setup)) : [];
  const mySide: LeagueSide | null = setup ? (setup.home.includes(playerId) ? 'home' : setup.guest.includes(playerId) ? 'guest' : null) : null;
  const writeSide = mySide && canWriteLineup(viewer, training, mySide) ? mySide : null;
  // Organizátor / admin, který hraje a není kapitán, píše za kapitána své strany (30. 11. 2026).
  const actingFor = !!setup && !!writeSide && actsFor(setup, writeSide, playerId);
  const writeLabel = actingFor ? writeForText(setup!, writeSide!, names) : 'Tvůj zápis';
  const phaseOf = (row: Assignment['row']) =>
    setup && row.league && row.league.status !== 'confirmed' && row.league.status !== 'pending' ? (phases.find((p) => p.id === row.league!.phaseId) ?? null) : null;
  const curPhase = setup ? currentPhase(setup, training.lineups ?? {}) : null;
  const lineupIdx = curPhase ? list.findIndex((x) => x.row.league?.phaseId === curPhase.id) : -1;
  // Zápis je teď to hlavní, když před ním nemám neskončenou hru.
  const lineupNow = lineupIdx >= 0 && (firstOpen < 0 || lineupIdx < firstOpen);
  /** Je na řadě zápis strany (volba domácích → hosté → domácí)? */
  const myTurn = (row: Assignment['row']) => {
    const ph = phaseOf(row);
    if (!ph || !writeSide || ph.id !== curPhase?.id || training.lineups?.[lineupKey(ph.id, writeSide)]?.confirmedAt != null) return false;
    const st = phaseStatus(ph, training.lineups ?? {});
    return st === 'choice' || st === 'home' ? writeSide === 'home' : writeSide === 'guest';
  };
  // Otevřít: hra na řadě / rozehraná, jinak poslední dohrané kolo (další nabídne lišta), jinak zápis sestavy, jinak první moje kolo.
  const startIdx = () =>
    activeIdx >= 0
      ? activeIdx
      : lastEnded >= 0
        ? lastEnded
        : lineupNow
          ? lineupIdx
          : firstOpen >= 0 && timing
            ? firstOpen
            : initialIndex(list, since, training);
  const [idx, setIdx] = useState(startIdx);
  const [fix, setFix] = useState(false);
  // Nápověda kola pod řádkem se stolem (otazník v hlavičce, 19. 11. 2026).
  const [help, setHelp] = useState(false);
  // Nápověda karty Další kolo (otazník v její hlavičce, 19. 11. 2026).
  const [nextHelp, setNextHelp] = useState(false);
  // Během běžící pauzy je ▼ nad pauzou, dokud si hráč na ose nevybere kolo (pamatuje se ID pauzy, další pauza zase od pauzy).
  const [pickedIn, setPickedIn] = useState<string | null>(null);
  const activeId = activeIdx >= 0 ? itemOf(list[activeIdx]) : null;
  // Další hra je na řadě: přepnout na ni – ne však z dohraného kola (tam ji nabídne lišta Další kolo).
  useEffect(() => {
    if (activeIdx >= 0) setIdx((cur) => (ended(list[cur]) && cur < activeIdx ? cur : activeIdx));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);
  if (!list.length) return <p className="note">V tomhle rozpisu nemáš žádné kolo.</p>;
  const i = Math.min(idx, list.length - 1);
  const a = list[i];
  const go = (j: number) => {
    setPickedIn(props.pause?.id ?? null);
    setFix(false);
    setHelp(false);
    setNextHelp(false);
    setIdx(j);
  };
  const sec = schedule.sections.find((x) => x.rows.includes(a.row));
  const myItemId = itemOf(a);
  const ist = stOf(a);
  const myRow = {
    ...a.row,
    cells: a.row.cells.map((c, j) => (a.table !== undefined && j === a.table - 1 ? c : null)),
    waiting: a.role === 'wait' ? a.row.waiting : [],
  };
  const minutes = rowMinutes(schedule, training.format === 'custom' ? training.durationMin : undefined);
  const keyOf = (row: Assignment['row']) => {
    const ref = flatRows(schedule).find((r) => schedule.sections[r.section].rows[r.row] === row);
    return ref ? rowKey(ref) : '';
  };
  const secOf = (row: Assignment['row']) => schedule.sections.find((x) => x.rows.includes(row));
  // Další kolo: první moje neskončené kolo po zobrazeném, nebo fáze ligy, která čeká na zápis.
  const nextIdx = list.findIndex((x, k) => k > i && ((stOf(x) && !ended(x)) || k === lineupIdx));
  const lineupPhase = phaseOf(a.row);
  // Odehraná kola na ose (plná barva) podle skutečnosti, ne podle zobrazeného kola (19. 11. 2026, *rozhodnutí uživatele*):
  // kde hraju / cvičím, hned po konci mého utkání; Volno, až je dohrané celé kolo.
  const roundDone = (row: Assignment['row']) => {
    const mine = list.find((x) => x.row === row);
    return mine && itemOf(mine) ? ended(mine) : props.rounds?.get(keyOf(row))?.state === 'done';
  };
  const played = new Set(segs.filter((x) => x.kind === 'round' && roundDone(x.row)).map((x) => x.index!));
  const nm = (ids: PlayerId[]) => ids.map((p) => names[p] ?? '?').join(' + ');

  /** Proč další utkání ještě nejde hrát (lišta Další kolo i proužek čekajícího kola). */
  const waitWhy = (x: Assignment, s: ItemState): { text: string; left?: number } => {
    if (s.waitingFor === 'training') return { text: 'Trénink ještě nezačal' };
    if (s.waitingFor === 'lineup') return { text: 'Čeká se na zápis' };
    // Pauza začne sama po dohrání utkání před ní (27. 11. 2026); odpočet ukazuje lišta pauzy (varianta C), tady jen „Po pauze“.
    if (s.waitingFor === 'pause' || (props.pause && afterPause(x))) return { text: 'Po pauze' };
    if (s.blockedBy?.length) {
      const mine = x.match ? (x.match.sideA.includes(playerId) ? x.match.sideA : x.match.sideB) : [];
      const opp = s.blockedBy.every((p) => !mine.includes(p)) && !!x.match;
      return { text: `Čeká se na ${opp ? 'soupeře' : 'hráče'} (${nm(s.blockedBy)})` };
    }
    return { text: 'Čeká se na stůl' };
  };

  /**
   * Kolo je v rozpisu až za pauzou, která je na řadě (props.pause). Podle pořadí řádků, ne podle `activeAt`: to je null,
   * když kolo po pauze čeká i na hráče z jiného kola po pauze – karta Pauza pak chyběla (bug 27. 11. 2026).
   */
  function afterPause(x: Assignment): boolean {
    const p = props.pause;
    if (!p) return false;
    const k = Number(p.id.split('|')[1]);
    const key = [...pauseRows(schedule)].find(([, j]) => j === k)?.[0];
    if (key === undefined) return false;
    const refs = flatRows(schedule);
    const at = refs.findIndex((r) => rowKey(r) === key);
    return refs.findIndex((r) => schedule.sections[r.section].rows[r.row] === x.row) > at;
  }

  /** Je výsledek dohraný (leg / všechny pokusy / Rozcvička doběhla)? */
  const over = (x: Assignment, s: ItemState | undefined): boolean => {
    if (x.match) return matchState(x.match, training.scores).over;
    const c = x.group;
    if (!c) return false;
    if (c.discipline === 'warmup') return s?.startedAt !== undefined && warmupState((now - s.startedAt) / 1000).done;
    if (!c.metric) return false;
    const def = soloMetric(c.metric);
    const key = soloKey(c.metric, c.soloRound);
    return c.players.every((p) => drillCount({ value: training.soloResults[p]?.[key], attempts: training.soloAttempts?.[p]?.[key] }, def).done);
  };

  // Připravenost: strany zápasu / hráči cvičení, za které smím hlásit.
  const slots = (() => {
    if (!myItemId || !timing?.canReady) return [];
    const players = a.match ? [...a.match.sideA, ...a.match.sideB] : (a.group?.players ?? []);
    const raw = a.match ? [{ key: 'A', label: nm(a.match.sideA) }, { key: 'B', label: nm(a.match.sideB) }] : players.map((p) => ({ key: p, label: names[p] ?? '?' }));
    return raw.filter((x) => timing.canReady!(x.key, { match: a.match, players }));
  })();
  const ready = (key: string, on: boolean) => {
    if (!myItemId || !timing?.ready) return;
    const players = a.match ? [...a.match.sideA, ...a.match.sideB] : (a.group?.players ?? []);
    timing.ready(myItemId, key, on, readyKeys({ match: a.match, players }));
  };

  const isEnded = ist?.endedAt !== undefined;
  const started = ist?.startedAt !== undefined;
  const isOver = !isEnded && started && over(a, ist);
  const isReady = !started && !isEnded && ist?.state === 'ready';

  // Výsledek dohraného zápasu z pohledu hráče.
  const verdict = (() => {
    const m = a.match;
    if (!m || a.role !== 'play') return '';
    const w = matchState(m, training.scores).winner;
    if (!w) return '';
    return w === (m.sideA.includes(playerId) ? 'A' : 'B') ? ' · vyhráli jste' : ' · prohráli jste';
  })();

  const fixLink = (
    <button type="button" className="link" onClick={() => setFix(!fix)}>
      {fix ? 'Hotovo' : 'Opravit'}
    </button>
  );
  /** Stavový proužek karty (19. 11. 2026): Na řadě · Hraje se · Dohráno · důvod čekání. */
  const strip = (() => {
    if (lineupPhase)
      return myTurn(a.row) ? (
        <div className="c-state live turn" role="status">
          <span>● {writeLabel}</span>
        </div>
      ) : (
        <div className="c-state wait" role="status">
          <span>Čeká se na zápis sestav</span>
        </div>
      );
    if (a.role === 'wait' || !ist) return null;
    if (isEnded)
      return (
        <div className="c-state ok" role="status">
          <span>✓ Dohráno{verdict}</span>
          {fixLink}
        </div>
      );
    if (isOver)
      return (
        <div className="c-state live" role="status">
          <span>Dohráno</span>
          {fixLink}
        </div>
      );
    if (started)
      return (
        <div className="c-state live play" role="status">
          <span>● Hraje se</span>
          <span className="count">{fmtDur(now - ist.startedAt!)}</span>
        </div>
      );
    // Kdo je připravený, ukazuje zrcadlo Připraven? pod kartou (23. 11. 2026) – proužek už jen stav.
    if (isReady)
      return (
        <div className="c-state live turn" role="status">
          <span>● Na řadě</span>
        </div>
      );
    const w = waitWhy(a, ist);
    return (
      <div className="c-state wait" role="status">
        <span>{w.text}</span>
        {w.left !== undefined && <span className="count">{fmtDur(Math.max(0, w.left))}</span>}
      </div>
    );
  })();

  /** Řádek stolu jako v dlaždici Rozpisu: velké číslo stolu + zápas / hráči, nebo Volno. */
  const tableRows = (x: Assignment) => {
    const xs = secOf(x.row);
    return (
      <div className="tile-rows">
        {x.role === 'wait' ? (
          <div className="tile-line">
            <span className="tile-row">
              <b>Volno</b>
              <span>
                {x.row.waiting.length ? <Names ids={x.row.waiting} names={names} me={playerId} sep=", " /> : null}
                {xs?.id === 'drills' && !x.row.waitingLabel && ' · počítáš'}
              </span>
            </span>
          </div>
        ) : (
          x.table !== undefined &&
          x.row.cells[x.table - 1] && (
            <div className="tile-line">
              <span className="tile-row">
                <TableNo n={x.table} mine />
                <span>
                  <CompactCell cell={x.row.cells[x.table - 1]!} t={training} names={names} me={playerId} roundName={rowName(x.row, xs?.id)} noLive itemId={itemOf(x) ?? undefined} />
                </span>
              </span>
            </div>
          )
        )}
      </div>
    );
  };

  /**
   * Pauza (27. 11. 2026, *rozhodnutí uživatele*, varianta C „Lišta“): odpočet ukazuje lišta pod hlavičkou na všech
   * stránkách (PauseBanner); Moje hry zůstávají jako mimo pauzu – karta Další kolo jen řekne „Po pauze“ a na ose je
   * běžící pauza vyšší dílek (aktuální), dokud na ni moje další kolo čeká.
   */
  const pz = props.pause ?? null;
  const nx = nextIdx >= 0 ? list[nextIdx] : undefined;
  const nxs = nx ? stOf(nx) : undefined;
  const nextAfterPause = !!pz && !!nx && !!nxs && nxs.startedAt === undefined && (nxs.waitingFor === 'pause' || afterPause(nx));
  const pauseLive = nextAfterPause && pz!.state === 'running';
  // Pauza na ose: první pauza před mým dalším kolem.
  const livePause = (() => {
    if (!pauseLive) return undefined;
    const to = segs.findIndex((x) => x.kind === 'round' && x.row === nx!.row);
    for (let j = to - 1; j >= 0; j--) if (segs[j].kind === 'break') return j;
    return undefined;
  })();

  /**
   * Karta Další kolo (jen u dohraného kola) jako karta kola (19. 11. 2026, *rozhodnutí uživatele*): hlavička a stůl
   * jako v Rozpisu, čárkovaný rám v barvě druhu kola (na řadě plně, čeká světle); proužek Na řadě → Otevřít, jinak důvod.
   */
  const nextBar = (() => {
    if (!(isEnded || (a.role === 'wait' && nextIdx >= 0)) || nextIdx < 0 || lineupPhase) return null;
    const nx = list[nextIdx];
    const s = stOf(nx);
    const head = (
      <>
        <span className="next-k">Další kolo</span>
        <RoundTileHead
          a={nx}
          name={keepLast(rowName(nx.row, secOf(nx.row)?.id))}
          format={rowGoal(nx.row)}
          min={minutes.get(keyOf(nx.row))}
          startTime={training.startTime}
          me={playerId}
          help={hasRoundHelp(nx.row) ? { open: nextHelp, onToggle: () => setNextHelp(!nextHelp) } : undefined}
        />
      </>
    );
    // Fáze ligy bez potvrzených sestav: kapitán na řadě otevře zápis, ostatní čekají.
    if (!s) {
      const turn = myTurn(nx.row);
      return (
        <article
          className={`round-card next-bar ${turn ? 'ready' : 'wait'} rk-${rowKind(nx.row)}`}
          aria-label={`Další kolo: ${nx.row.label}, ${rowName(nx.row, secOf(nx.row)?.id)}`}
          onClick={turn ? (e) => !(e.target as HTMLElement).closest('button, a') && go(nextIdx) : undefined}
        >
          {head}
          {turn ? (
            <div className="c-state live" role="status">
              <span>● {actingFor ? writeLabel : 'Tvůj zápis sestavy'}</span>
              <button type="button" className="c-go" onClick={() => go(nextIdx)} aria-label={`Otevřít zápis: ${nx.row.label}`}>
                Otevřít <span aria-hidden="true">›</span>
              </button>
            </div>
          ) : (
            <div className="c-state wait" role="status">
              <b>Čeká se na zápis</b>
            </div>
          )}
          {nextHelp && (
            <div className="my-help help" role="region" aria-label="Nápověda: Další kolo">
              <RoundHelp row={nx.row} untitledMain />
            </div>
          )}
        </article>
      );
    }
    const up = s.state === 'ready' || s.state === 'playing';
    const w = up ? null : waitWhy(nx, s);
    return (
      <article
        className={`round-card next-bar ${up ? 'ready' : 'wait'} rk-${rowKind(nx.row)}`}
        aria-label={`Další kolo: ${nx.row.label}, ${rowName(nx.row, secOf(nx.row)?.id)}`}
        // Kolo na řadě otevře ťuknutí kamkoli na kartu (tlačítka v ní – nápověda, Otevřít – dělají své).
        onClick={up ? (e) => !(e.target as HTMLElement).closest('button, a') && go(nextIdx) : undefined}
      >
        {head}
        {tableRows(nx)}
        {up ? (
          <div className="c-state live" role="status">
            <span>● Na řadě{s.table !== null ? ` · stůl ${s.table}` : ''}</span>
            {/* Výrazné tlačítko místo odkazu (27. 11. 2026, *rozhodnutí uživatele*); ťuknout jde i kamkoli na kartu. */}
            <button type="button" className="c-go" onClick={() => go(nextIdx)} aria-label={`Otevřít ${nx.row.label}: ${roundName(nx)}`}>
              Otevřít <span aria-hidden="true">›</span>
            </button>
          </div>
        ) : (
          <div className="c-state wait" role="status">
            <b>{w!.text}</b>
            {w!.left !== undefined && <span className="count">{fmtDur(Math.max(0, w!.left))}</span>}
          </div>
        )}
        {nextHelp && (
          <div className="my-help help" role="region" aria-label="Nápověda: Další kolo">
            <RoundHelp row={nx.row} untitledMain />
          </div>
        )}
      </article>
    );
  })();

  /**
   * Hraju zápas fáze N a na řadě je zápis mé strany na fázi N+1 (30. 11. 2026): krátká karta pod zápasem otevře zápis.
   * Psát dopředu jde, fáze N+1 začne až po konci fáze N (brána ve frontě). Na řadě = stejné pořadí jako proužek zápisu.
   */
  const lineupHint =
    !!a.row.league && !lineupPhase && started && !isEnded && lineupIdx >= 0 && lineupIdx !== i && myTurn(list[lineupIdx].row) ? (
      <aside className={`round-card next-bar ready lineup-hint rk-${rowKind(list[lineupIdx].row)}`} aria-label="Zápis na další fázi">
        <div className="c-state live">
          <span>● Napiš zápis na další fázi</span>
          <button type="button" className="c-go" onClick={() => go(lineupIdx)} aria-label={`Otevřít zápis: ${list[lineupIdx].row.label}`}>
            Otevřít <span aria-hidden="true">›</span>
          </button>
        </div>
      </aside>
    ) : null;

  // Penalty při remíze po posledním zápase (30. 11. 2026); po rozhodnutí jen u fází ligy.
  const sheet = setup ? leagueSheet(training, schedule) : null;
  const penaltyCard =
    setup && sheet?.tie && props.league && (!sheet.penalty?.winner || !!a.row.league) ? (
      <PenaltyShootout training={training} setup={setup} side={writeSide} viewer={viewer} names={names} actions={props.league} score={[sheet.points[0], sheet.points[1]]} />
    ) : null;

  const entry = (
    <BlockEntry
      row={myRow}
      waitingLabel={sec?.waitingLabel ?? 'Mimo stůl'}
      training={training}
      names={names}
      onScore={props.onScore}
      onSolo={props.onSolo}
      canMatch={props.canMatch}
      canSolo={props.canSolo}
      tap={props.tap}
      timing={timing}
      onTapSolo={props.onTapSolo}
      timelineOpen
      noHelp
      bare
      fix={fix}
    />
  );
  /** Akční zóna (19. 11. 2026): Připraven → zápis → Potvrdit konec → Průběh; oprava přes „Opravit“ v proužku. */
  const zone = (() => {
    if (lineupPhase) {
      // Zápis píše jen aktuální fáze; pozdější fáze počkají na potvrzení předchozí.
      if (lineupPhase.id !== curPhase?.id)
        return (
          <div className="my-zone">
            <p className="note">Zápis přijde na řadu po potvrzení předchozí fáze.</p>
          </div>
        );
      return (
        <div className="my-zone">
          {writeSide && props.league ? (
            <LeagueLineup key={`${lineupPhase.id}|${writeSide}`} training={training} setup={setup!} side={writeSide} phase={lineupPhase} names={names} actions={props.league} viewerId={playerId} />
          ) : (
            <LeagueStatus training={training} setup={setup!} phase={lineupPhase} names={names} />
          )}
        </div>
      );
    }
    if (a.role === 'wait' || !ist || !myItemId) return null;
    const left = timing?.autoEndIn?.(myItemId) ?? null;
    const confirmEnd = (
      <>
        <button type="button" className="big-action" onClick={() => timing?.end(myItemId)}>
          Potvrdit konec
        </button>
        {left !== null && <p className="note">Utkání skončí samo za {Math.ceil(left / 1000)} s.</p>}
      </>
    );
    // Oprava výsledku: zápis; u dohraného, ještě nepotvrzeného i Potvrdit konec s odpočtem.
    if (fix)
      return (
        <div className="my-zone">
          {entry}
          {isOver && confirmEnd}
        </div>
      );
    if (isEnded)
      return a.table !== undefined ? (
        <div className="my-zone">
          <GameProgress row={a.row} table={a.table} training={training} names={names} />
        </div>
      ) : null;
    if (isOver)
      return (
        <div className="my-zone">
          {/* Notebook: výběr skóre zůstává (6 gólů vlevo je dohráno, ale soupeřovy góly se teprve vybírají). */}
          {!props.tap && entry}
          {confirmEnd}
          {/* Průběh hned po dohrání, ne až po potvrzení konce (23. 11. 2026, *rozhodnutí uživatele*). */}
          {a.table !== undefined && <GameProgress row={a.row} table={a.table} training={training} names={names} />}
        </div>
      );
    if (started)
      return (
        <div className="my-zone play">
          {entry}
          <button type="button" className="ghost end-early" onClick={() => timing?.end(myItemId)}>
            Potvrdit konec
          </button>
        </div>
      );
    // Připraven? jako první stav zrcadla (23. 11. 2026, varianta K1): všechny strany / hráči, moje ťukací.
    if (isReady && slots.length) {
      const all: ReadySlot[] = a.match
        ? (['A', 'B'] as const).map((k) => {
            const ids = k === 'A' ? a.match!.sideA : a.match!.sideB;
            return { key: k, label: nm(ids), ids, can: slots.some((x) => x.key === k), ready: ist.ready?.[k] !== undefined };
          })
        : (a.group?.players ?? []).map((p) => ({ key: p, label: names[p] ?? '?', ids: [p], can: slots.some((x) => x.key === p), ready: ist.ready?.[p] !== undefined }));
      return (
        <div className="my-zone">
          <ReadyMirror slots={all} match={!!a.match} me={playerId} onToggle={ready} />
        </div>
      );
    }
    return null;
  })();

  return (
    <section className={`my-table${started && !isEnded && !isOver && !fix ? ' playing' : ''}`} aria-label="Moje kolo">
      <MyTimeline
        segs={segs}
        livePause={livePause}
        // ▼ nad běžící pauzou, dokud si hráč nevybere kolo (27. 11. 2026, *rozhodnutí uživatele*).
        pauseCurrent={livePause !== undefined && pickedIn !== pz?.id}
        current={livePause !== undefined && pickedIn !== pz?.id ? -1 : i}
        played={played}
        // Vyšší dílek = aktuální kolo: na řadě / rozehrané plnou barvou, jinak moje další kolo, které na něco čeká,
        // světle jako neodehrané (19. 11. 2026, *rozhodnutí uživatele*).
        active={pauseLive ? undefined : activeIdx >= 0 ? activeIdx : lineupNow ? lineupIdx : firstOpen >= 0 ? firstOpen : undefined}
        activeWaits={activeIdx < 0}
        activeOnTurn={activeIdx >= 0 && stOf(list[activeIdx])?.state === 'ready'}
        startTime={training.startTime}
        onPick={(j) => go(j)}
        prev={{ disabled: i === 0, onClick: () => go(i - 1) }}
        next={{ disabled: i === list.length - 1, onClick: () => go(i + 1) }}
      />
      {penaltyCard}
      {nextBar}
      {/* Po mém posledním kole „Tvůj trénink“ (20. 11. 2026). */}
      {nextIdx < 0 && own.length > 0 && own.every((x) => x.s!.endedAt !== undefined) && <TrainingRecap training={training} playerId={playerId} />}
      {/* Kolo jako dlaždice v Rozpisu: hlavička, můj stůl (velké číslo + zápas) a stavový proužek. */}
      <article className={`round-card my-card mine-row rk-${rowKind(a.row)}${a.role === 'wait' || !ist || isEnded || isOver ? '' : started ? ' st-play' : isReady ? ' st-turn' : ''}`} aria-label={`${a.row.label}, ${rowName(a.row, sec?.id)}`}>
        <RoundTileHead
          a={a}
          name={keepLast(rowName(a.row, sec?.id))}
          format={rowGoal(a.row)}
          min={minutes.get(keyOf(a.row))}
          startTime={training.startTime}
          me={playerId}
          help={hasRoundHelp(a.row) ? { open: help, onToggle: () => setHelp(!help) } : undefined}
        />
        {!lineupPhase && tableRows(a)}
        {strip}
        {help && (
          <div className="my-help help" role="region" aria-label="Nápověda">
            <RoundHelp row={a.row} untitledMain />
          </div>
        )}
      </article>
      {zone}
      {lineupHint}
    </section>
  );
}
