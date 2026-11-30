import { catalogRoundMin } from './ballTime';
import { applyCatalog, catalogForm, modernTemplate, validateDisciplineForm, validateTemplates } from './catalog';
import { catalogMins } from './disciplines';
import { SIM_FORMATS } from './matchFormat';
import { clubOffered, discipline, DISCIPLINES, leagueLengthOf } from './disciplines';
import { playable, selectable, SIM_FULL_MIN_PLAYERS, SIM_MIN_PLAYERS } from './plan';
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
    // v průvodci a šablonách jde úplná zvolit od 4 hráčů (pod 8 se hraje zkrácená)
    expect(selectable('simFull', 7)).toBe(true);
    expect(selectable('simFull', 3)).toBe(false);
    expect(selectable('twoBall', 8)).toBe(false);
    expect(selectable('simFull', undefined)).toBe(true);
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

describe('stará simulace v uložené šabloně', () => {
  const bo5 = SIM_FORMATS[1];
  const stored: TrainingTemplate = {
    id: 't', name: 'T', durationMin: 180, selection: ['normal', 'sim'], rounds: { normal: 2, sim: 1 },
    breaks: [{ after: 'sim', min: 10 }], formats: { sim: bo5 },
  };
  it('přeloží výběr, pauzy, kola i formáty na simShort', () => {
    const m = modernTemplate(stored);
    expect(m.selection).toEqual(['normal', 'simShort']);
    expect(m.breaks).toEqual([{ after: 'simShort', min: 10 }]);
    expect(m.rounds).toEqual({ normal: 2, simShort: 1 });
    expect(m.formats).toEqual({ simShort: bo5 });
    expect(stored.selection).toEqual(['normal', 'sim']); // vstup se nemění
  });
  it('nový trénink: pauza po simShort a formát BO5', () => {
    const t = newTraining('n', '2026-11-30', null, null, stored);
    expect(t.matchFormats?.simShort).toEqual(bo5);
    expect(t.matchFormats?.sim).toBeUndefined();
    expect(t.breaks).toEqual({ afterDisciplines: [{ after: 'simShort', min: 10 }] });
    const w = withTemplate(t, stored);
    expect(w.matchFormats?.simShort).toEqual(bo5);
    expect(w.breaks).toEqual({ afterDisciplines: [{ after: 'simShort', min: 10 }] });
  });
});

describe('kontrola délky kola', () => {
  it('běžná disciplína mimo 1–60 se odmítne, úplná liga s 120 projde', () => {
    expect(validateDisciplineForm({ ...catalogForm('normal'), min: 61 }, 'normal')).toMatch(/Délka kola/);
    expect(validateDisciplineForm({ ...catalogForm('normal'), min: 61 })).toMatch(/Délka kola/);
    expect(validateDisciplineForm({ ...catalogForm('simShort'), min: 120 }, 'simShort')).toMatch(/Délka kola/);
    expect(validateDisciplineForm(catalogForm('simFull'), 'simFull')).toBeNull();
    const tpls = [{ id: 's', name: 'K', durationMin: 60, selection: ['normal'] as TrainingTemplate['selection'] }];
    expect(validateTemplates(tpls, catalogMins())).toBeNull();
    expect(validateTemplates(tpls, { ...catalogMins(), normal: 61 })).toMatch(/Délka kola/);
    expect(validateTemplates(tpls, { ...catalogMins(), simFull: 181 })).toMatch(/Délka kola/);
  });
});
