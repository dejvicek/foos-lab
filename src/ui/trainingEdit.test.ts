import { buildSchedule } from '../domain/schedule';
import { lockStarted } from '../domain/lockStarted';
import { queueOf } from '../domain/queue';
import { soloKey } from '../domain/solo';
import type { Training } from '../domain/types';
import { commitRunningEdit, withLatestEntries } from './trainingEdit';
import { entryKeep } from '../domain/training';
import type { AppStore } from './useAppState';
import { H } from '../test/fixtures';

const base: Training = {
  id: 't1', date: '2026-12-03', startTime: '19:00', mode: 'team', tables: 2, attendees: H(4), scores: {}, soloResults: {},
  simSplit: 'performance', simTeams: null, format: 'custom', durationMin: 180, plan: { warmupPasses: 4 }, lockedRounds: [],
};
/** 3. 12. 2026: 4 kola Přihrávek odehraná (výsledky a časy). */
const played = (): Training => {
  const items = queueOf(buildSchedule(base)).flatMap((e) => (e.kind === 'item' ? [e] : []));
  const soloResults: Training['soloResults'] = {};
  const playTimes: Training['playTimes'] = { training: { startedAt: 1 } };
  items.forEach((e, k) => {
    const round = Number(e.label.split('.')[0]);
    for (const p of e.players) (soloResults[p] ??= {})[soloKey('warmupPasses', round)] = 10;
    playTimes[e.id] = { startedAt: 10 + k, endedAt: 20 + k };
  });
  return { ...base, soloResults, playTimes };
};
const store = () => ({ saveTraining: vi.fn(), updateTrainingConfig: vi.fn(), setPlayTime: vi.fn() });

describe('commitRunningEdit (8. 12. 2026)', () => {
  it('3. 12.: přidaná simulace ligy za 4 odehraná kola – bez ptaní, kola i výsledky zůstanou', () => {
    const original = played();
    const edited = { ...lockStarted(original), plan: { warmupPasses: 4, simShort: 1 } };
    const s = store();
    const ask = vi.fn(() => true);
    expect(commitRunningEdit(s as unknown as AppStore, original, edited, ask)).toBe(true);
    expect(ask).not.toHaveBeenCalled();
    const saved = s.updateTrainingConfig.mock.calls[0][0] as Training;
    expect(saved.lockedRounds).toHaveLength(4);
    expect(saved.soloResults).toEqual(original.soloResults);
    expect(s.setPlayTime).not.toHaveBeenCalled();
    expect(buildSchedule(saved).sections.map((x) => x.id)).toEqual(['drills', 'sim']);
  });
  it('pojistka: bez zamčených kol by se ztratily výsledky – zeptá se; po zamítnutí nic neuloží', () => {
    const original = played();
    const edited = { ...original, plan: { warmupPasses: 1 } };
    const s = store();
    const ask = vi.fn(() => false);
    expect(commitRunningEdit(s as unknown as AppStore, original, edited, ask)).toBe(false);
    expect(ask).toHaveBeenCalledWith(expect.stringMatching(/^Smaže se .*Pokračovat\?$/));
    expect(s.updateTrainingConfig).not.toHaveBeenCalled();
  });
  it('beze změny rozpisu jen uloží', () => {
    const original = lockStarted(played());
    const s = store();
    expect(commitRunningEdit(s as unknown as AppStore, original, { ...original, date: '2026-12-04' })).toBe(true);
    expect(s.saveTraining).toHaveBeenCalled();
    expect(s.updateTrainingConfig).not.toHaveBeenCalled();
  });
});

describe('oprava po kontrole (8. 12. 2026)', () => {
  it('withLatestEntries: nastavení z průvodce, výsledky, časy a liga z aktuálního tréninku', () => {
    const opened = lockStarted(played());
    const latest = { ...played(), scores: { x: { ga: 1, gb: 0 } }, playTimes: { ...played().playTimes, y: { startedAt: 99 } } };
    const wizard = { ...opened, plan: { warmupPasses: 4, simShort: 1 }, startTime: '19:30' };
    const m = withLatestEntries(latest, wizard);
    expect(m.plan).toEqual({ warmupPasses: 4, simShort: 1 });
    expect(m.startTime).toBe('19:30');
    expect(m.scores).toEqual({ x: { ga: 1, gb: 0 } });
    expect(m.playTimes?.y).toEqual({ startedAt: 99 });
    expect(m.lockedRounds).toBe(wizard.lockedRounds);
  });
  it('zamčená kola se porovnávají obsahem: jen začátek = uložení bez mazání', () => {
    const original = lockStarted(played());
    const s = store();
    const edited = { ...original, lockedRounds: original.lockedRounds.map((l) => ({ ...l })), startTime: '19:30' };
    expect(commitRunningEdit(s as unknown as AppStore, original, edited)).toBe(true);
    expect(s.saveTraining).toHaveBeenCalled();
    expect(s.updateTrainingConfig).not.toHaveBeenCalled();
  });
  it('entryKeep: ponechá všechna místa rozpisu (i legy a výsledky, které zařízení ještě nemá)', () => {
    const t = { ...base, plan: { warmupPasses: 1, normal: 1 }, matchFormats: { normal: { bestOf: 3, legTo: 6 } } } as Training;
    const k = entryKeep(t);
    const m = buildSchedule(t).matches[0];
    expect(k.scores).toEqual(expect.arrayContaining([m.id, `${m.id}#2`, `${m.id}#3`]));
    expect(k.solo.length).toBe(4);
  });
});
