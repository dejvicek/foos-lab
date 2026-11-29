import { catalogRoundMin } from './ballTime';
import { applyCatalog } from './catalog';
import { clubOffered, discipline, DISCIPLINES, leagueLengthOf } from './disciplines';
import { playable, SIM_FULL_MIN_PLAYERS, SIM_MIN_PLAYERS } from './plan';
import { newTraining, withTemplate } from './training';
import { tipsOf } from './tips';
import type { TrainingTemplate } from './catalog';

afterEach(() => applyCatalog({}));

const tpl = (selection: TrainingTemplate['selection']): TrainingTemplate => ({ id: 't', name: 'T', durationMin: 180, selection });

describe('ligová simulace – disciplíny', () => {
  it('zkrácená a úplná jsou simulace, stará je vyřazená', () => {
    expect(discipline('simShort')).toMatchObject({ kind: 'sim', name: 'Simulace ligy – zkrácená', min: 40 });
    expect(discipline('simFull')).toMatchObject({ kind: 'sim', name: 'Simulace ligy – úplná', min: 120 });
    expect(discipline('sim').retired).toBe(true);
  });
  it('2ball a 4 na 4 jsou jen ligové, bez nabídky v šabloně', () => {
    for (const id of ['twoBall', 'fourOnFour'] as const) {
      expect(discipline(id).leagueOnly).toBe(true);
      expect(clubOffered(discipline(id))).toBe(false);
    }
    expect(discipline('twoBall').name).toBe('2ball');
    expect(discipline('fourOnFour').name).toBe('4 na 4');
    expect(clubOffered(discipline('simShort'))).toBe(true);
    expect(clubOffered(discipline('sim'))).toBe(false);
  });
  it('délka ligy', () => {
    expect(leagueLengthOf('simShort')).toBe('short');
    expect(leagueLengthOf('simFull')).toBe('full');
    expect(leagueLengthOf('sim')).toBeNull();
    expect(leagueLengthOf('normal')).toBeNull();
  });
  it('délky kol v katalogu', () => {
    expect(catalogRoundMin('simShort')).toBe(catalogRoundMin('sim'));
    expect(catalogRoundMin('simFull')).toBe(3 * catalogRoundMin('simShort'));
  });
  it('minimum hráčů', () => {
    expect(SIM_FULL_MIN_PLAYERS).toBe(8);
    expect(playable('simShort', SIM_MIN_PLAYERS)).toBe(true);
    expect(playable('simShort', 3)).toBe(false);
    expect(playable('simFull', 7)).toBe(false);
    expect(playable('simFull', 8)).toBe(true);
  });
  it('taháky', () => {
    for (const id of ['simShort', 'simFull', 'twoBall', 'fourOnFour'] as const) expect(tipsOf(id)).not.toBeNull();
  });
  it('šablona se sim zakládá zkrácenou simulaci', () => {
    const t = newTraining('n', '2026-11-30', null, null, tpl(['normal', 'sim']));
    expect(t.plan.simShort).toBe(1);
    expect(t.plan.sim).toBeUndefined();
    expect(t.disciplineOrder).toEqual(['normal', 'simShort']);
    const w = withTemplate(t, tpl(['sim']));
    expect(w.plan.simShort).toBe(1);
    expect(w.plan.sim).toBeUndefined();
    expect(w.disciplineOrder).toEqual(['simShort']);
  });
  it('žádná ligová disciplína není v DISCIPLINES dvakrát', () => {
    expect(new Set(DISCIPLINES.map((d) => d.id)).size).toBe(DISCIPLINES.length);
  });
});
