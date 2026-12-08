import { useState } from 'react';
import { currentPhase, phaseNeed, phaseStatus } from '../../domain/lineup';
import { lineupKey, setupPhases } from '../../domain/league';
import { leagueSheet } from '../../domain/leagueSheet';
import { canManage, type Viewer } from '../../domain/my';
import type { LeagueSetup, LeagueSide, PlayerId, Schedule, Training } from '../../domain/types';
import { leagueResult, leagueSetup, phaseChip, teamName } from '../leagueView';
import { LeagueLineup, SIDE_NAME, type LeagueActions } from './LeagueLineup';
import { PenaltyShootout } from './PenaltyShootout';

export type LeaguePanelActions = LeagueActions & { setLeagueTeams(trainingId: string, s: LeagueSetup): void; endLeague(trainingId: string): void };

interface Props {
  training: Training;
  schedule: Schedule;
  names: Record<PlayerId, string>;
  viewer: Viewer;
  actions: LeaguePanelActions;
}

const nm = (names: Record<PlayerId, string>, p: PlayerId) => names[p] ?? '?';

/**
 * Výsledek dohrané simulace ligy na jeden řádek (30. 11. 2026): „Tým Hanžlík 3 : 2 Tým Vávra · Penalty 2 : 1 (3:2, 1:2, 4:3)
 * · Vyhrál Tým Hanžlík“ – v panelu ligy a v řádku sbalených odehraných kol. Nic, dokud liga nemá vítěze.
 */
export function LeagueResult({ training, schedule, names, label, className }: { training: Training; schedule: Schedule; names: Record<PlayerId, string>; label: string; className: string }) {
  const r = leagueResult(training, schedule, names);
  if (!r) return null;
  // Zalomit jen mezi celky (30. 11. 2026): penalty a vítěz drží pohromadě, skóre zápasů nerozdělí „3 : 2“.
  const score = r.score.replace(/(\d+) : (\d+)/, '$1 : $2');
  return (
    <p className={className}>
      {label}: {score}
      {r.penalty && (
        <>
          {' · '}
          <span className="lg-seg">{r.penalty}</span>
        </>
      )}
      {' · '}
      <b className="lg-seg">{r.winner}</b>
    </p>
  );
}

const SHORT_OF: Record<LeagueSide, string> = { home: 'Domácím', guest: 'Hostům' };

/**
 * Ukončení simulace (8. 12. 2026, *rozhodnutí uživatele*): organizátor / admin může simulaci ukončit, např. když
 * týmu chybí hráči na další fázi. Upozornění na chybějící hráče vidí všichni, tlačítko jen organizátor a admin.
 */
function LeagueEnd({ training: t, setup, manage, onEnd }: { training: Training; setup: LeagueSetup; manage: boolean; onEnd(): void }) {
  const [asking, setAsking] = useState(false);
  const lineups = t.lineups ?? {};
  if (t.league?.endedAfter !== undefined) {
    const played = setupPhases(setup).flatMap((p) => p.matches);
    return <p className="note lg-ended">{played.length ? `Simulace ukončena po zápase ${played[played.length - 1].no}.` : 'Simulace ukončena před prvním zápasem.'}</p>;
  }
  const cur = currentPhase(setup, lineups);
  if (!cur) return null;
  const need = phaseNeed(cur, lineups[lineupKey(cur.id, 'home')]?.choice);
  const short = (['guest', 'home'] as const).filter((s) => (s === 'home' ? setup.home : setup.guest).length < need);
  return (
    <div className="lg-end">
      {short.map((s) => (
        <p key={s} className="note lg-short" role="status">
          {SHORT_OF[s]} chybí hráči na {cur.label.toLowerCase()}: potřeba {need}, přítomní {(s === 'home' ? setup.home : setup.guest).length}.
          {manage ? ' Simulaci můžeš ukončit.' : ' Organizátor může simulaci ukončit.'}
        </p>
      ))}
      {manage && !asking && (
        <button type="button" className="ghost" onClick={() => setAsking(true)}>
          Ukončit simulaci
        </button>
      )}
      {manage && asking && (
        <div className="lg-edit" role="group" aria-label="Ukončit simulaci">
          <p className="note">Zápasy bez potvrzeného zápisu se nehrají. Výsledek se spočítá z odehraných, při remíze rozhodnou penalty.</p>
          <div className="actions-row">
            <button
              type="button"
              onClick={() => {
                setAsking(false);
                onEnd();
              }}
            >
              Ukončit simulaci
            </button>
            <button type="button" className="ghost" onClick={() => setAsking(false)}>
              Zpět
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Tým v záhlaví sekce (návrh „Týmy a kapitáni“): domácí / hosté, tým po kapitánovi, hráči s K u kapitána. */
function TeamCard({ role, side, team, captain, names }: { role: string; side: LeagueSide; team: PlayerId[]; captain: PlayerId; names: Record<PlayerId, string> }) {
  return (
    <div className={`lg-team ${side === 'home' ? 'a' : 'b'}`}>
      <div className="lg-team-h">
        <i className={`tl-dot side-${side === 'home' ? 'a' : 'b'}`} />
        <div>
          <div className="lg-role">{role}</div>
          <h3>{teamName(captain, names)}</h3>
        </div>
      </div>
      <ul>
        {team.map((p) => (
          <li key={p}>
            {nm(names, p)}
            {p === captain && (
              <span className="lg-cap" title="Kapitán">
                K
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Úprava týmů (admin, organizátor) do potvrzení prvního zápisu: přesun hráče, kapitán. */
function TeamsEditor({ league, setup, names, onSave, onCancel }: { league: LeagueSetup; setup: LeagueSetup; names: Record<PlayerId, string>; onSave(s: LeagueSetup): void; onCancel(): void }) {
  const [teams, setTeams] = useState({ home: setup.home, guest: setup.guest, homeCaptain: setup.homeCaptain, guestCaptain: setup.guestCaptain });
  const [error, setError] = useState<string | null>(null);
  const capKey = { home: 'homeCaptain', guest: 'guestCaptain' } as const;
  const move = (p: PlayerId, from: LeagueSide) => {
    const to: LeagueSide = from === 'home' ? 'guest' : 'home';
    const rest = teams[from].filter((x) => x !== p);
    const target = [...teams[to], p];
    setTeams({
      ...teams,
      [from]: rest,
      [to]: target,
      // Přesunutý kapitán předá pásku prvnímu, kdo v týmu zůstal.
      [capKey[from]]: teams[capKey[from]] === p ? (rest[0] ?? '') : teams[capKey[from]],
      // Tým bez kapitána (vyprázdněný, kapitán odešel) dostane za kapitána prvního hráče (30. 11. 2026).
      [capKey[to]]: teams[to].includes(teams[capKey[to]]) ? teams[capKey[to]] : target[0],
    });
    setError(null);
  };
  const save = () => {
    const min = league.length === 'full' ? 4 : 2;
    if (teams.home.length < min || teams.guest.length < min)
      return setError(min === 4 ? 'Úplná simulace potřebuje v každém týmu aspoň 4 hráče.' : 'Každý tým potřebuje aspoň 2 hráče.');
    if (!teams.home.includes(teams.homeCaptain) || !teams.guest.includes(teams.guestCaptain)) return setError('Kapitán musí být ve svém týmu.');
    onSave({ ...league, ...teams });
  };
  const column = (side: LeagueSide) => (
    <fieldset className="lg-edit-team">
      <legend>{SIDE_NAME[side]}</legend>
      <ul>
        {teams[side].map((p) => (
          <li key={p}>
            <label>
              <input
                type="radio"
                name={`cap-${side}`}
                checked={teams[capKey[side]] === p}
                aria-label={`Kapitán ${side === 'home' ? 'domácích' : 'hostů'}: ${nm(names, p)}`}
                onChange={() => {
                  setTeams({ ...teams, [capKey[side]]: p });
                  setError(null);
                }}
              />
              {nm(names, p)}
            </label>
            <button type="button" className="link" aria-label={`Přesunout ${nm(names, p)} ${side === 'home' ? 'k hostům' : 'k domácím'}`} onClick={() => move(p, side)}>
              {side === 'home' ? 'k hostům →' : '← k domácím'}
            </button>
          </li>
        ))}
      </ul>
    </fieldset>
  );
  return (
    <div className="lg-edit" role="group" aria-label="Upravit týmy">
      <p className="note">Kolečko = kapitán. Týmy jdou měnit jen do potvrzení prvního zápisu.</p>
      <div className="lg-teams">
        {column('home')}
        {column('guest')}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="actions-row">
        <button type="button" onClick={save}>
          Uložit týmy
        </button>
        <button type="button" className="ghost" onClick={onCancel}>
          Zrušit
        </button>
      </div>
    </div>
  );
}

/**
 * Sekce simulace ligy v Rozpisu (30. 11. 2026): týmy s kapitány (před losem náhled), stav zápisu aktuální fáze.
 * Admin a organizátor tréninku píšou za kapitány (`LeagueLineup`, i pořadí na penalty) a do potvrzení prvního
 * zápisu smí upravit týmy. Hráč jen čte.
 */
export function LeaguePanel({ training: t, schedule, names, viewer, actions }: Props) {
  const manage = canManage(viewer, t);
  const setup = leagueSetup(t);
  const [writeSide, setWriteSide] = useState<LeagueSide | null>(null);
  const [penSide, setPenSide] = useState<LeagueSide | null>(null);
  const [editing, setEditing] = useState(false);
  const lineups = t.lineups ?? {};

  if (!setup) {
    const teams = schedule.teams;
    return (
      <div className="league-panel" role="region" aria-label="Simulace ligy">
        <p className="note">Týmy, kapitáni a domácí se určí losem, až skončí všechna utkání před simulací. Zatím náhled podle souhrnu tréninku:</p>
        {teams && (
          <div className="lg-teams">
            <TeamCard role="Náhled" side="home" team={teams.A} captain={teams.A[0]} names={names} />
            <TeamCard role="Náhled" side="guest" team={teams.B} captain={teams.B[0]} names={names} />
          </div>
        )}
      </div>
    );
  }

  const anyConfirmed = Object.values(lineups).some((l) => l.confirmedAt != null);
  const cur = currentPhase(setup, lineups);
  const chip = cur ? phaseChip(t, cur.id, phaseStatus(cur, lineups)) : null;
  const sheet = leagueSheet(t, schedule);
  const toggle = (side: LeagueSide) => setWriteSide(writeSide === side ? null : side);

  return (
    <div className="league-panel" role="region" aria-label="Simulace ligy">
      <div className="lg-teams">
        <TeamCard role="Domácí" side="home" team={setup.home} captain={setup.homeCaptain} names={names} />
        <TeamCard role="Hosté" side="guest" team={setup.guest} captain={setup.guestCaptain} names={names} />
      </div>
      <LeagueResult training={t} schedule={schedule} names={names} label="Výsledek" className="lg-result" />
      {manage && !anyConfirmed && !editing && (
        <button type="button" className="ghost lg-edit-btn" onClick={() => setEditing(true)}>
          Upravit týmy
        </button>
      )}
      {manage && !anyConfirmed && editing && (
        <TeamsEditor
          league={t.league!}
          setup={setup}
          names={names}
          onCancel={() => setEditing(false)}
          onSave={(s) => {
            actions.setLeagueTeams(t.id, s);
            setEditing(false);
          }}
        />
      )}
      {cur && (
        <div className="lg-write">
          <p className="lg-write-h">
            <b>Zápis · {cur.label}</b>
            {chip && <span className={`lg-chip ${chip.kind}`}>{chip.text}</span>}
          </p>
          {manage && (
            <div className="lg-write-for">
              {(['guest', 'home'] as const).map((side) => (
                <button key={side} type="button" className="ghost" aria-pressed={writeSide === side} onClick={() => toggle(side)}>
                  Zapsat za {side === 'home' ? 'domácí' : 'hosty'}
                </button>
              ))}
            </div>
          )}
          {manage && writeSide && (
            <LeagueLineup key={`${cur.id}|${writeSide}`} training={t} setup={setup} side={writeSide} phase={cur} names={names} actions={actions} viewerId={viewer.playerId} />
          )}
        </div>
      )}
      <LeagueEnd training={t} setup={setup} manage={manage} onEnd={() => actions.endLeague(t.id)} />
      {manage && sheet?.tie && !sheet.penalty?.winner && (
        <div className="lg-write">
          <div className="lg-write-for">
            {(['guest', 'home'] as const).map((side) => (
              <button key={side} type="button" className="ghost" aria-pressed={penSide === side} onClick={() => setPenSide(penSide === side ? null : side)}>
                Pořadí na penalty za {side === 'home' ? 'domácí' : 'hosty'}
              </button>
            ))}
          </div>
          <PenaltyShootout key={penSide ?? '-'} training={t} setup={setup} side={penSide} viewer={viewer} names={names} actions={actions} score={[sheet.points[0], sheet.points[1]]} />
        </div>
      )}
    </div>
  );
}
