import { useEffect, useRef, useState } from 'react';
import { Avatars } from './Avatar';
import { PlayerSelect, SIDE_NAME, SIDE_OF, SIDE_WORD, actsFor, lineupErrorText, otherSide, type LeagueActions } from './LeagueLineup';
import { PENALTY_PHASE, lineupKey, penaltyShooters } from '../../domain/league';
import { penaltyStatus, validateLineup } from '../../domain/lineup';
import { lastShot, penaltyState } from '../../domain/penalty';
import { canTapPenalty, type Viewer } from '../../domain/my';
import type { LeagueSetup, LeagueSide, Lineup, PlayerId, Training } from '../../domain/types';
import { newUuid } from '../ids';

interface Props {
  training: Training;
  setup: LeagueSetup;
  /** Strana, jejíž pořadí střelců tohle zařízení píše (kapitán, organizátor); null = jen sleduje. */
  side: LeagueSide | null;
  viewer: Viewer;
  names: Record<PlayerId, string>;
  actions: LeagueActions;
  /** Body po posledním zápase (remíza) – do nadpisu. */
  score?: [number, number];
}

const confirmed = (l?: Lineup): boolean => l?.confirmedAt != null;

/**
 * Penalty simulace ligy (návrh „Penalty“): pořadí střelců naslepo → po potvrzení obou los, kdo v 1. legu začíná
 * (UI hodí mincí jednou, platí první uložený) → zrcadlo Gól / Vedle s ↶ Zpět, pruh legů BO3, náhlá smrt.
 */
export function PenaltyShootout({ training, setup, side, viewer, names, actions, score }: Props) {
  const lineups = training.lineups ?? {};
  const n = penaltyShooters(setup);
  const status = penaltyStatus(lineups);
  const own = side ? lineups[lineupKey(PENALTY_PHASE, side)] : undefined;
  const canTap = canTapPenalty(viewer, training);
  const first = setup.penaltyFirst ?? training.league?.penaltyFirst;
  const nm = (p: PlayerId) => names[p] ?? '?';
  // Organizátor / admin píše za kapitána: „Pořadí střelců hostů“ místo „Tvoje pořadí“ (30. 11. 2026).
  const acting = !!side && actsFor(setup, side, viewer.playerId);
  const orderTitle = side && acting ? `Pořadí střelců ${SIDE_OF[side]}` : 'Pořadí střelců';

  // Los: první zařízení s právem ťukat, které penalty ukáže, hodí mincí jednou (platí první zápis v databázi).
  const tossed = useRef(false);
  const needToss = status === 'confirmed' && !first && canTap;
  useEffect(() => {
    if (!needToss || tossed.current) return;
    tossed.current = true;
    actions.setPenaltyFirst(training.id, Math.random() < 0.5 ? 'home' : 'guest');
  }, [needToss, actions, training.id]);

  const [order, setOrder] = useState<(PlayerId | null)[]>(() => Array.from({ length: n }, (_, i) => own?.order?.[i] ?? null));
  const [tried, setTried] = useState(false);
  const kicker = <p className="lg-kicker">{score ? `Remíza ${score[0]} : ${score[1]} · rozhodnou penalty` : 'Rozhodnou penalty'}</p>;

  if (status === 'blind') {
    const state = (s: LeagueSide) => (confirmed(lineups[lineupKey(PENALTY_PHASE, s)]) ? '✓ potvrzeno' : 'píšou…');
    const check = (s: LeagueSide) => (
      <div key={s}>
        <span>{SIDE_NAME[s]}</span>
        <span className={confirmed(lineups[lineupKey(PENALTY_PHASE, s)]) ? 'ok' : ''}>{state(s)}</span>
      </div>
    );
    // Pořadí píše kapitán své strany; soupeřovo pořadí se nezobrazí, dokud nepotvrdí oba.
    if (side && !confirmed(own)) {
      const team = side === 'home' ? setup.home : setup.guest;
      const l: Lineup = { order: order.filter((p): p is PlayerId => !!p) };
      const err = validateLineup(setup, lineups, PENALTY_PHASE, side, l);
      const showErr = err && (tried || (err.code !== 'orderCount' && err.code !== 'missing'));
      const confirm = () => {
        setTried(true);
        if (!err) actions.saveLineup(training.id, PENALTY_PHASE, side, l, true);
      };
      return (
        <div className="league-card" role="region" aria-label="Penalty">
          {kicker}
          <p className="lg-big">{orderTitle}</p>
          <div className="lg-slots">
            {order.map((p, i) => (
              <div key={i} className="lg-slot">
                <span className="lg-ord">{i + 1}.</span>
                <PlayerSelect
                  label={`Střelec ${i + 1}.`}
                  value={p}
                  team={team}
                  names={names}
                  onChange={(v) => setOrder(order.map((x, j) => (j === i ? v : x)))}
                />
              </div>
            ))}
          </div>
          <p className="lg-subs">{n} hráči z celého týmu, i náhradník</p>
          {showErr && (
            <p className="error" role="alert">
              {lineupErrorText(err!, names, n)}
            </p>
          )}
          <button type="button" className="lg-go" onClick={confirm}>
            Potvrdit pořadí
          </button>
          <div className="lg-checks">{check(otherSide(side))}</div>
        </div>
      );
    }
    return (
      <div className="league-card" role="region" aria-label="Penalty">
        {kicker}
        <p className="lg-big">Pořadí střelců</p>
        {side && own?.order && (
          <ol className="lg-pairs" aria-label={acting ? orderTitle : 'Tvoje pořadí'}>
            {own.order.map((p, i) => (
              <li key={p}>
                {i + 1}. <b>{nm(p)}</b>
              </li>
            ))}
          </ol>
        )}
        <div className="lg-checks">{(['guest', 'home'] as const).map(check)}</div>
        <p className="lg-state wait">Až potvrdí oba, appka hodí mincí, kdo začíná.</p>
      </div>
    );
  }

  const orders = { home: lineups[lineupKey(PENALTY_PHASE, 'home')]!.order ?? [], guest: lineups[lineupKey(PENALTY_PHASE, 'guest')]!.order ?? [] };
  if (!first)
    return (
      <div className="league-card" role="region" aria-label="Penalty">
        {kicker}
        <div className="lg-coin">
          <span className="lg-coin-face" aria-hidden="true">
            LOS
          </span>
          <p className="lg-big">{canTap ? 'Losuje se, kdo začíná…' : 'Čeká se na los'}</p>
        </div>
      </div>
    );

  const shots = training.penaltyShots ?? [];
  const st = penaltyState(orders, first, shots);
  const cur = st.legs[st.legs.length - 1];
  const prevLeg = st.legs.length > 1 && cur && !cur.shots.length ? st.legs[st.legs.length - 2] : null;
  const pairs = Math.min(orders.home.length, orders.guest.length);
  const shown = cur ? (cur.suddenDeath ? cur.shots.slice(2 * pairs) : cur.shots) : [];
  const next = st.next;
  const last = lastShot(shots);
  const tap = (goal: boolean) => {
    if (!next) return;
    actions.tapPenalty(training.id, { id: newUuid(), leg: next.leg, seq: next.seq, shooter: next.shooter, keeper: next.keeper, goal, at: Date.now() });
  };
  const second = otherSide(first);

  return (
    <div className="league-card" role="region" aria-label="Penalty">
      <p className="lg-kicker">{st.winner ? 'Penalty' : `Penalty · ${cur?.no ?? 1}. leg`}</p>
      <div className="lg-coin">
        <span className="lg-coin-face" aria-hidden="true">
          LOS
        </span>
        <div>
          <p className="lg-big">{`Začínají ${SIDE_WORD[first]}`}</p>
          <p className="lg-kicker">
            1. leg střílí první {SIDE_WORD[first]}, 2. leg {SIDE_WORD[second]}, 3. leg {SIDE_WORD[first]}
          </p>
        </div>
      </div>
      <div className="lg-legs" aria-label="Legy">
        {[1, 2, 3].map((no) => {
          const l = st.legs[no - 1];
          const live = !!l && !l.winner && !st.winner;
          return (
            <div key={no} className={`lg-leg${l?.winner ? ` win-${l.winner}` : ''}${live ? ' cur' : ''}`}>
              <span>{no}. leg</span>
              <b>{l && (l.shots.length || l.winner) ? `${l.home} : ${l.guest}` : '–'}</b>
            </div>
          );
        })}
      </div>
      {!shots.length && (
        <ol className="lg-vs">
          {Array.from({ length: pairs }, (_, i) => (
            <li key={i}>
              <b>
                {i + 1} {nm(orders.home[i])}
              </b>
              <span className="mid">:</span>
              <span>
                {nm(orders.guest[i])} {i + 1}
              </span>
            </li>
          ))}
        </ol>
      )}
      {prevLeg?.winner && (
        <p className="lg-state go">
          {prevLeg.no}. leg vyhráli {SIDE_WORD[prevLeg.winner]} {prevLeg.home} : {prevLeg.guest}
        </p>
      )}
      {cur?.suddenDeath && !cur.winner && (
        <>
          <p className="lg-kicker">
            {cur.no}. leg · {cur.home} : {cur.guest} po všech dvojicích
          </p>
          <p className="lg-big">Náhlá smrt</p>
        </>
      )}
      {shown.length > 0 && (
        <ol className="lg-shots">
          {shown.map((s) => (
            <li key={s.id}>
              <span className="n">{s.seq % 2 === 0 ? (Math.floor(s.seq / 2) % pairs) + 1 : ''}</span>
              <span>
                {nm(s.shooter)} střílí, {nm(s.keeper)} chytá
              </span>
              <span className={`mk ${s.goal ? 'g' : 'x'}`} aria-label={s.goal ? 'gól' : 'vedle'}>
                {s.goal ? '✓' : '✗'}
              </span>
            </li>
          ))}
        </ol>
      )}
      {st.winner && (
        <p className="lg-state go" role="status">
          Penalty vyhráli {SIDE_WORD[st.winner]} {st.legsWon.home} : {st.legsWon.guest}
        </p>
      )}
      {next && (
        <p className="lg-next">
          Na řadě: <b>{nm(next.shooter)}</b> střílí, {nm(next.keeper)} chytá
        </p>
      )}
      {canTap && (next || last) && (
        <div className="mirror pen-mirror">
          {next && (
            <div className={`mirror-half side-${next.side === 'home' ? 'a' : 'b'}`} role="group" aria-label={`Střílí ${nm(next.shooter)}`}>
              <div className="mirror-who">
                <Avatars ids={[next.shooter]} size="l" />
                <strong>{nm(next.shooter)}</strong>
                <small>
                  {SIDE_NAME[next.side]} · chytá {nm(next.keeper)}
                </small>
              </div>
              <div className="pen-tap">
                <button type="button" className="mirror-goal" onClick={() => tap(true)}>
                  Gól
                </button>
                <button type="button" className="drill-fail" onClick={() => tap(false)}>
                  Vedle / chytil
                </button>
              </div>
            </div>
          )}
          <div className="mirror-bar">
            <button type="button" className="pill" disabled={!last} onClick={() => last && actions.undoPenalty(training.id, last.id)}>
              ↶ Zpět
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
