import { Fragment } from 'react';
import { leagueOverview, type OverviewMatch, type OverviewPhase, type OverviewSlot } from '../../domain/leagueOverview';
import type { LeagueSetup, LeagueSide, PlayerId, Training } from '../../domain/types';
import { plural } from '../format';
import { useMobile } from '../useMobile';
import { choiceName } from './LeagueLineup';

interface Props {
  training: Training;
  setup: LeagueSetup;
  side: LeagueSide;
  phaseId: string;
  /** Klíče v rozepsaném zápisu (podle indexu klíče); bez nich naposledy potvrzené. */
  draftKeys?: (PlayerId | null)[];
  names: Record<PlayerId, string>;
}

const CHIP: Record<OverviewPhase['state'], { text: string; kind: string }> = {
  done: { text: 'Odehráno', kind: 'done' },
  playing: { text: 'Hraje se', kind: 'play' },
  now: { text: 'Píše se teď', kind: 'write' },
  next: { text: 'Další', kind: 'wait' },
};

/**
 * Celá simulace s tímto zápisem (8. 12. 2026, *rozhodnutí uživatele*, HTML návrh „cela-simulace“): pod zápisem
 * sestavy přehled všech zápasů – kdo z mé strany hraje který zápas podle klíčů, soupeř podle jeho potvrzených zápisů,
 * odehrané fáze s legy. Na notebooku rozbalený, na telefonu sbalený.
 */
export function LeagueOverview({ training, setup, side, phaseId, draftKeys, names }: Props) {
  const mobile = useMobile();
  const phases = leagueOverview(training, setup, side, phaseId, draftKeys);
  const nm = (p: PlayerId) => names[p] ?? '?';
  const mineB = side === 'guest' ? ' b' : '';
  const theirB = side === 'home' ? ' b' : '';
  const count = phases.reduce((n, p) => n + p.matches.length, 0);

  const slots = (xs: OverviewSlot[], b: string, mine: boolean) =>
    xs.map((s, i) => (
      // Oddělovač mimo nezalomitelný úsek: na telefonu se dvojice zalomí mezi hráči.
      <Fragment key={s.key}>
        {i > 0 && (mine || s.player ? ' + ' : ' ')}
        <span className="lg-pl">
          <span className={`lg-k${b}`}>{s.key}</span>
          {s.player && (mine ? <b className={s.changed ? 'chg' : undefined}>{nm(s.player)}</b> : nm(s.player))}
        </span>
      </Fragment>
    ));

  const row = (m: OverviewMatch, cur: boolean) => {
    if (m.kind === 'played')
      return (
        <li key={m.no} className="lg-om done">
          <span className="no">{m.no}</span>
          <span className="me">
            {m.mine.map(nm).join(' + ')}
            {m.discipline && <small> · {choiceName(m.discipline)}</small>}
          </span>
          <span className="vs">{m.games ? `${m.games[0]} : ${m.games[1]}` : '–'}</span>
          <span className="op">{m.theirs.map(nm).join(' + ')}</span>
        </li>
      );
    if (m.kind === 'pick') {
      const what = m.singles
        ? 'singl · vybírá se před fází'
        : m.chosen
          ? `${choiceName(m.chosen)} · vybírá se před fází`
          : `${m.choice!.map(choiceName).join(' / ')} · volí domácí`;
      return (
        <li key={m.no} className={`lg-om${cur ? ' cur' : ''}`}>
          <span className="no">{m.no}</span>
          <span className="pick">{what}</span>
        </li>
      );
    }
    return (
      <li key={m.no} className={`lg-om${cur ? ' cur' : ''}`}>
        <span className="no">{m.no}</span>
        <span className="me">{slots(m.mine, mineB, true)}</span>
        <span className="vs">proti</span>
        <span className="op">{slots(m.theirs, theirB, false)}</span>
      </li>
    );
  };

  return (
    <details className="lg-whole" open={!mobile}>
      <summary>
        Celá simulace s tímto zápisem <span>{count} {plural(count, 'zápas', 'zápasy', 'zápasů')}</span>
      </summary>
      {phases.map((p) => (
        <section key={p.id} aria-label={p.label}>
          <p className="lg-ph">
            {p.label} <span className={`lg-chip ${CHIP[p.state].kind}`}>{CHIP[p.state].text}</span>
          </p>
          <ul>{p.matches.map((m) => row(m, p.state === 'now'))}</ul>
        </section>
      ))}
      <p className="lg-whole-note">Další fáze podle klíčů, jak jsou teď. Střídat jde před každou fází.</p>
    </details>
  );
}
