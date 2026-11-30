import { defaultPrefs, loadPrefs, loadViewAs, savePrefs, saveViewAs } from './prefs';

describe('prefs', () => {
  beforeEach(() => localStorage.clear());
  it('výchozí: forma + průměr', () => {
    expect(loadPrefs()).toEqual({ ladderRange: { kind: 'form' }, ladderView: 'avg', ladderPart: 'matches' });
  });
  it('uloží a načte', () => {
    savePrefs({ ladderRange: { kind: 'custom', from: '2026-10-01', to: '2026-10-31' }, ladderView: 'total', ladderPart: 'solo' });
    expect(loadPrefs()).toEqual({ ladderRange: { kind: 'custom', from: '2026-10-01', to: '2026-10-31' }, ladderView: 'total', ladderPart: 'solo' });
  });
  it('podčást Cvičení se pamatuje, neplatná se zahodí', () => {
    savePrefs({ ladderRange: { kind: 'form' }, ladderView: 'avg', ladderPart: 'delays', ladderDrills: 'practice' });
    expect(loadPrefs().ladderDrills).toBe('practice');
    localStorage.setItem('foosball-practice.prefs.v1', JSON.stringify({ ladderRange: { kind: 'form' }, ladderView: 'avg', ladderPart: 'solo', ladderDrills: 'x' }));
    expect(loadPrefs()).toEqual({ ladderRange: { kind: 'form' }, ladderView: 'avg', ladderPart: 'solo' });
  });
  it('nečitelná data → výchozí', () => {
    localStorage.setItem('foosball-practice.prefs.v1', '{rozbité');
    expect(loadPrefs()).toEqual(defaultPrefs());
  });
});

describe('pohled admina „jako“ v zařízení', () => {
  beforeEach(() => localStorage.clear());
  it('role i konkrétní hráč se pamatují; admin = nic uloženého', () => {
    expect(loadViewAs()).toBe('admin');
    saveViewAs('organizer');
    expect(loadViewAs()).toBe('organizer');
    saveViewAs({ player: 'p-7' });
    expect(loadViewAs()).toEqual({ player: 'p-7' });
    saveViewAs('admin');
    expect(loadViewAs()).toBe('admin');
    expect(localStorage.getItem('foosball-practice.view-as.v1')).toBeNull();
  });
  it('nečitelná hodnota → admin', () => {
    localStorage.setItem('foosball-practice.view-as.v1', 'player:');
    expect(loadViewAs()).toBe('admin');
    localStorage.setItem('foosball-practice.view-as.v1', 'nesmysl');
    expect(loadViewAs()).toBe('admin');
  });
});
