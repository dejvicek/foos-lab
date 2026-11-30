import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { DrillMirror, ScoreMirror, StreakMirror } from './ScoreMirror';
import { streakState } from '../../domain/streak';
import { bump } from '../../domain/legState';
import { tapDrill, type DrillValue } from '../../domain/drillTap';
import { soloMetric } from '../../domain/solo';
import type { Match, Score } from '../../domain/types';
import { TrainingsProvider } from '../records';
import { newPractice } from '../../domain/practice';
import { setAttempts, setSolo } from '../../domain/training';

const names = { a: 'Milan', b: 'David K', c: 'Lavi', d: 'Luky', r: 'Osky' };
const base: Match = { id: 'league|7|2|a+bvc+d', block: 'league', round: 7, table: 2, kind: 'doubles', sideA: ['a', 'b'], sideB: ['c', 'd'] };

function Harness({ match = base, initial = {}, disabled = false, log = [] as [keyof Score, number][] }) {
  const [s, setS] = useState<Score>(initial);
  return (
    <ScoreMirror
      match={match}
      score={s}
      names={names}
      me="a"
      disabled={disabled}
      onBump={(f, d) => {
        log.push([f, d]);
        setS((cur) => bump(match, cur, f, d));
      }}
    />
  );
}

const goal = (side: 'vlevo' | 'vpravo') => screen.getByRole('button', { name: new RegExp(`^Gól ${side}`) });

describe('ScoreMirror', () => {
  it('ťuknutí do pole strany přičte gól, strany jsou levá a pravá jako u stolu', async () => {
    const user = userEvent.setup();
    const log: [keyof Score, number][] = [];
    render(<Harness log={log} />);
    expect(screen.getByText('Milan + David K')).toBeInTheDocument();
    await user.click(goal('vlevo'));
    await user.click(goal('vlevo'));
    await user.click(goal('vpravo'));
    expect(log).toEqual([['ga', 1], ['ga', 1], ['gb', 1]]);
    expect(goal('vlevo')).toHaveTextContent('2');
    expect(goal('vpravo')).toHaveTextContent('1');
  });

  it('ztráty jen u stolu, kde se zapisují', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<Harness />);
    expect(screen.queryByRole('button', { name: /^Ztráta vlevo/ })).toBeNull();
    unmount();
    const log: [keyof Score, number][] = [];
    render(<Harness match={{ ...base, trackLosses: true, referee: 'r' }} log={log} />);
    await user.click(screen.getByRole('button', { name: /^Ztráta vpravo/ }));
    expect(log).toEqual([['lb', 1]]);
    expect(screen.getByRole('button', { name: /^Ztráta vpravo/ })).toHaveTextContent('1');
  });

  it('Zpět vrátí poslední vlastní ťuknutí', async () => {
    const user = userEvent.setup();
    const log: [keyof Score, number][] = [];
    render(<Harness match={{ ...base, trackLosses: true }} log={log} />);
    const undo = screen.getByRole('button', { name: /Zpět/ });
    expect(undo).toBeDisabled();
    await user.click(goal('vlevo'));
    await user.click(screen.getByRole('button', { name: /^Ztráta vpravo/ }));
    await user.click(undo);
    await user.click(undo);
    expect(log).toEqual([['ga', 1], ['lb', 1], ['lb', -1], ['ga', -1]]);
    expect(undo).toBeDisabled();
  });

  it('scénářový start: pole ukazují stav na stole, ukládají se odehrané góly', async () => {
    const user = userEvent.setup();
    const log: [keyof Score, number][] = [];
    render(<Harness match={{ ...base, start: [0, 3] }} log={log} />);
    expect(goal('vlevo')).toHaveTextContent('0');
    expect(goal('vpravo')).toHaveTextContent('3');
    await user.click(goal('vpravo'));
    expect(goal('vpravo')).toHaveTextContent('4');
    expect(log).toEqual([['gb', 1]]);
  });

  it('konec legu: ukáže výsledek, další góly nejdou, Opravit zápis odemkne', async () => {
    const user = userEvent.setup();
    const log: [keyof Score, number][] = [];
    render(<Harness initial={{ ga: 5, gb: 4 }} log={log} />);
    await user.click(goal('vlevo'));
    expect(screen.getByText(/Leg dohrán 6 : 4/)).toBeInTheDocument();
    expect(goal('vlevo')).toBeDisabled();
    expect(goal('vpravo')).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Opravit' }));
    await user.click(screen.getByRole('button', { name: 'Ubrat gól vpravo' }));
    expect(log).toEqual([['ga', 1], ['gb', -1]]);
    expect(goal('vpravo')).not.toBeDisabled();
  });

  it('ztráta na stropu 30 nejde ťuknout a nepřidá se do Zpět', () => {
    render(<Harness match={{ ...base, trackLosses: true }} initial={{ la: 30 }} />);
    expect(screen.getByRole('button', { name: /^Ztráta vlevo/ })).toBeDisabled();
  });

  it('po Opravit se Zpět vynuluje (nevrátí víc, než bylo ťuknuto)', async () => {
    const user = userEvent.setup();
    const log: [keyof Score, number][] = [];
    render(<Harness initial={{ ga: 3, gb: 1 }} log={log} />);
    await user.click(goal('vlevo'));
    await user.click(screen.getByRole('button', { name: 'Opravit' }));
    expect(screen.getByRole('button', { name: /Zpět/ })).toBeDisabled();
  });

  it('5:5 končí až při rozdílu 2', async () => {
    const user = userEvent.setup();
    render(<Harness match={{ ...base, start: [5, 5] }} initial={{ ga: 1 }} />);
    expect(screen.queryByText(/Leg dohrán/)).toBeNull();
    await user.click(goal('vlevo'));
    expect(screen.getByText(/Leg dohrán 7 : 5/)).toBeInTheDocument();
  });

  it('simulace: ťuknutí = set, konec při 2 setech', async () => {
    const user = userEvent.setup();
    render(<Harness match={{ ...base, id: 'sim|1|1|x', block: 'sim' }} />);
    expect(screen.getAllByText('ťukni = set')).toHaveLength(2);
    await user.click(goal('vpravo'));
    await user.click(goal('vpravo'));
    expect(screen.getByText(/dohrán 0 : 2/)).toBeInTheDocument();
  });

  it('kdo u stolu není, vidí stav jen ke čtení', () => {
    render(<Harness disabled initial={{ ga: 2 }} />);
    expect(goal('vlevo')).toBeDisabled();
    expect(goal('vlevo')).toHaveTextContent('2');
    expect(screen.getByText(/Zapisují hráči a rozhodčí/)).toBeInTheDocument();
  });
});

describe('DrillMirror – pokusy', () => {
  const def = soloMetric('looseBall'); // míče pod kontrolou z 20
  function DrillHarness({ log = [] as [string, boolean, number][], disabledFor = [] as string[], init = { a: { value: 7, attempts: 19 } } as Record<string, DrillValue> }) {
    const [v, setV] = useState<Record<string, DrillValue>>(init);
    return (
      <DrillMirror
        players={['a', 'c', 'd']}
        def={def}
        values={v}
        names={names}
        canSolo={(p) => !disabledFor.includes(p)}
        onTap={(p, ok, d) => {
          log.push([p, ok, d]);
          setV((cur) => {
            const next = tapDrill(cur[p] ?? {}, def, ok, d);
            return next ? { ...cur, [p]: next } : cur;
          });
        }}
      />
    );
  }

  it('každý hráč skupiny (i trojice) má ✓ a ✗; ťuknutí přičte pokus, Zpět ho vrátí', async () => {
    const user = userEvent.setup();
    const log: [string, boolean, number][] = [];
    render(<DrillHarness log={log} />);
    expect(screen.getAllByRole('button', { name: /^pod kontrolou:/ })).toHaveLength(3);
    const lavi = screen.getByRole('group', { name: 'Lavi' });
    expect(lavi).toHaveTextContent('pokus 0 / 20');
    await user.click(within(lavi).getByRole('button', { name: 'pod kontrolou: Lavi' }));
    await user.click(within(lavi).getByRole('button', { name: 'nezachycený: Lavi' }));
    expect(lavi).toHaveTextContent('pokus 2 / 20');
    expect(lavi).toHaveTextContent('1');
    await user.click(screen.getByRole('button', { name: /Zpět/ }));
    expect(log).toEqual([['c', true, 1], ['c', false, 1], ['c', false, -1]]);
  });

  it('po posledním pokusu „Všechny pokusy“ a ✓ / ✗ zmizí (Zpět zůstává)', async () => {
    const user = userEvent.setup();
    render(<DrillHarness />);
    const milan = screen.getByRole('group', { name: 'Milan' });
    await user.click(within(milan).getByRole('button', { name: 'pod kontrolou: Milan' }));
    expect(milan).toHaveTextContent('Všechny pokusy: 8 z 20');
    expect(within(milan).queryByRole('button', { name: /: Milan$/ })).toBeNull();
  });

  it('za hráče, za kterého nesmím, jen ke čtení', () => {
    render(<DrillHarness disabledFor={['d']} />);
    expect(within(screen.getByRole('group', { name: 'Luky' })).getByRole('button', { name: 'pod kontrolou: Luky' })).toBeDisabled();
  });
});

describe('ScoreMirror – Daň za ztrátu', () => {
  const tax: Match = { ...base, lossTax: true, trackLosses: true };
  const loss = (side: 'vlevo' | 'vpravo') => screen.getByRole('button', { name: new RegExp(`^Ztráta ${side}`) });

  it('ťuknutá ztráta je hned gól soupeře; Zpět vrátí obojí', async () => {
    const user = userEvent.setup();
    const log: [keyof Score, number][] = [];
    render(<Harness match={tax} log={log} />);
    await user.click(loss('vlevo'));
    expect(log).toEqual([['la', 1], ['gb', 1]]);
    expect(goal('vpravo')).toHaveTextContent('1');
    expect(loss('vlevo')).toHaveTextContent('1');
    await user.click(screen.getByRole('button', { name: '↶ Zpět' }));
    expect(log.slice(2)).toEqual([['gb', -1], ['la', -1]]);
    expect(goal('vpravo')).toHaveTextContent('0');
    expect(loss('vlevo')).toHaveTextContent('0');
  });

  it('ztráta za stavu 5 soupeře dohraje leg', async () => {
    const user = userEvent.setup();
    render(<Harness match={tax} initial={{ ga: 3, gb: 5, la: 1, lb: 0 }} />);
    await user.click(loss('vlevo'));
    expect(screen.getByRole('status')).toHaveTextContent('Leg dohrán 3 : 6');
  });

  it('Opravit: −1 ztráta ubere i gól soupeře; gól soupeře nejde pod počet ztrát', async () => {
    const user = userEvent.setup();
    const log: [keyof Score, number][] = [];
    render(<Harness match={tax} initial={{ ga: 2, gb: 2, la: 2, lb: 0 }} log={log} />);
    await user.click(screen.getByRole('button', { name: 'Opravit' }));
    expect(screen.getByRole('button', { name: 'Ubrat gól vpravo' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Ubrat ztrátu vlevo' }));
    expect(log).toEqual([['la', -1], ['gb', -1]]);
    expect(goal('vpravo')).toHaveTextContent('1');
  });
});

describe('StreakMirror – Čistá desítka', () => {
  const def = soloMetric('streakPass5');
  const T0 = 1_000_000;
  const hit = (i: number, ok = true) => ({ id: `e${i}`, itemId: 'x', at: T0 + i * 1000, kind: ok ? ('hit' as const) : ('miss' as const), playerId: 'a', delta: 1 as const });

  it('série po sobě, po limitu kola (klubový trénink) už ťukat nejde', () => {
    const s = streakState([hit(1), hit(2), hit(3, false), hit(4)], 'a', 'x', T0, 10);
    const { rerender } = render(
      <StreakMirror players={['a']} def={def} states={{ a: s }} names={{ a: 'Lavi' }} now={T0 + 60_000} limitSec={600} canSolo={() => true} onTap={() => {}} />,
    );
    const lavi = screen.getByRole('group', { name: 'Lavi' });
    expect(lavi).toHaveTextContent('1z 10 po sobě');
    expect(lavi).toHaveTextContent('pokus 4 · 1:00');
    expect(within(lavi).getByRole('button', { name: 'nepovedená: Lavi' })).toHaveTextContent('znovu od 0');
    rerender(<StreakMirror players={['a']} def={def} states={{ a: s }} names={{ a: 'Lavi' }} now={T0 + 601_000} limitSec={600} canSolo={() => true} onTap={() => {}} />);
    expect(lavi).toHaveTextContent('Čas kola vypršel – nesplněno');
    expect(within(lavi).queryByRole('button', { name: 'povedená: Lavi' })).toBeNull();
  });

  it('splněno: čas a Zpět vrací poslední povedený', async () => {
    const user = userEvent.setup();
    const taps: [string, boolean, number][] = [];
    const s = streakState(Array.from({ length: 10 }, (_, i) => hit(i + 1)), 'a', 'x', T0, 10);
    render(<StreakMirror players={['a']} def={def} states={{ a: s }} names={{ a: 'Lavi' }} now={T0} limitSec={null} canSolo={() => true} onTap={(p, ok, d) => taps.push([p, ok, d])} />);
    expect(screen.getByRole('group', { name: 'Lavi' })).toHaveTextContent('Splněno za 0:10');
    await user.click(screen.getByRole('button', { name: 'Zpět: Lavi' }));
    expect(taps).toEqual([['a', true, -1]]);
  });
});

describe('rekordy po dohrané sérii (20. 11. 2026)', () => {
  const def = soloMetric('penaltySolo');
  const series = (id: string, v: number, attempts?: number) =>
    attempts === undefined ? setSolo(newPractice(id, '2026-11-10', '17:30', 'a', null), 'a', 'penaltySolo@1', v) : setAttempts(setSolo(newPractice(id, '2026-11-10', '17:30', 'a', null), 'a', 'penaltySolo@1', v), 'a', 'penaltySolo@1', attempts);
  const mirror = (value: number, attempts = 20) => (
    <DrillMirror players={['a']} def={def} values={{ a: { value, attempts } }} names={{ a: 'Lavi' }} canSolo={() => true} onTap={() => {}} series={{ trainingId: 'now', key: 'penaltySolo@1' }} />
  );
  it('nový osobní rekord s předchozím maximem; slabší série připomene maximum', () => {
    const ts = [series('old', 14), series('now', 15)];
    const { rerender } = render(<TrainingsProvider trainings={ts}>{mirror(15)}</TrainingsProvider>);
    expect(screen.getByText('Nový osobní rekord (dosud 14 z 20)')).toBeInTheDocument();
    rerender(<TrainingsProvider trainings={[series('old', 14), series('now', 11)]}>{mirror(11)}</TrainingsProvider>);
    expect(screen.getByText('Tvoje maximum: 14 z 20')).toBeInTheDocument();
  });
  it('nedohraná série ani bez provideru nic neukazuje', () => {
    const { container, rerender } = render(mirror(15));
    expect(container.querySelector('.record-line')).toBeNull();
    rerender(<TrainingsProvider trainings={[series('old', 14), series('now', 9, 12)]}>{mirror(9, 12)}</TrainingsProvider>);
    expect(container.querySelector('.record-line')).toBeNull();
  });
});

describe('ScoreMirror – 2ball +2 (30. 11. 2026)', () => {
  const twoBall: Match = { ...base, block: 'sim', discipline: 'twoBall', bestOf: 3, legTo: 6 };
  function TwoHarness({ log }: { log: string[] }) {
    const [s, setS] = useState<Score>({ ga: 5, gb: 3 });
    return (
      <ScoreMirror
        match={twoBall}
        score={s}
        names={names}
        disabled={false}
        onBump={(f, d) => {
          log.push(`${f}${d > 0 ? '+' : ''}${d}`);
          setS((cur) => bump(twoBall, cur, f, d));
        }}
        onBumpTwo={(f) => {
          log.push(`${f}+2`);
          setS((cur) => ({ ...cur, [f]: (cur[f] ?? 0) + 2 }));
        }}
      />
    );
  }
  it('tlačítko +2 u každé strany: 5 : 3 → 7 : 3, Zpět vrátí oba body', async () => {
    const user = userEvent.setup();
    const log: string[] = [];
    render(<TwoHarness log={log} />);
    expect(screen.getByRole('button', { name: /^Dva body vpravo/ })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: /^Dva body vlevo/ }));
    expect(log).toEqual(['ga+2']);
    expect(goal('vlevo')).toHaveTextContent('7');
    expect(screen.getByRole('status')).toHaveTextContent('Leg dohrán 7 : 3');
    await user.click(screen.getByRole('button', { name: /Zpět/ }));
    expect(log).toEqual(['ga+2', 'ga-1', 'ga-1']);
    expect(goal('vlevo')).toHaveTextContent('5');
  });
  it('jiný zápas tlačítko +2 nemá', () => {
    render(<Harness />);
    expect(screen.queryByRole('button', { name: /^Dva body/ })).toBeNull();
  });
});
