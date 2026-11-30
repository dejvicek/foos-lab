import { applyCatalog } from './catalog';
import { DEFAULT_DISCIPLINES } from './disciplines';
import { offeredDisciplines } from './disciplineInfo';
import { cleanTips, defaultTips, setTipOverrides, tipsOf, validateTips } from './tips';

describe('tahák disciplíny (27. 11. 2026)', () => {
  afterEach(() => applyCatalog({}));

  it('každá nabízená disciplína má krátký tahák: nejvýš 4 hlavní řádky, řádek nejvýš 110 znaků, doplněk nikdy první', () => {
    for (const d of offeredDisciplines()) {
      const tips = tipsOf(d.id);
      expect(tips, d.id).not.toBeNull();
      expect(tips!.filter((l) => l.kind !== 'sub').length, d.id).toBeLessThanOrEqual(4);
      expect(tips![0].kind, d.id).not.toBe('sub');
      for (const l of tips!) expect(l.text.length, `${d.id}: ${l.text}`).toBeLessThanOrEqual(110);
    }
  });

  it('vyřazené disciplíny tahák nemají (zůstávají jim dlouhé vysvětlivky)', () => {
    // Stará simulace si tahák nechává: sim bloky (explain.ts) se na ni dál odkazují, než je nahradí ligové disciplíny.
    for (const d of DEFAULT_DISCIPLINES.filter((x) => x.retired && x.id !== 'sim')) expect(tipsOf(d.id), d.id).toBeNull();
  });

  it('Udržení míče na pětce: 3× rozehrát na 3 dotyky, dvakrát na střed, potřetí projít', () => {
    expect(tipsOf('fiveBarControl')![0]).toEqual({ kind: 'go', text: '3× rozehraj na 3 dotyky. Dvakrát vrať míč na střed, potřetí projdi na trojku.' });
  });

  it('úprava z katalogu má přednost; prázdná úprava = výchozí', () => {
    setTipOverrides({ wall: [{ kind: 'go', text: 'Drž míč.' }] });
    expect(tipsOf('wall')).toEqual([{ kind: 'go', text: 'Drž míč.' }]);
    setTipOverrides({ wall: [] });
    expect(tipsOf('wall')).toEqual(defaultTips('wall'));
  });

  it('výchozí tahák se vrací jako kopie', () => {
    defaultTips('normal')[0].text = 'změněno';
    expect(tipsOf('normal')![0].text).toBe('Leg do 6 bez dalších pravidel.');
  });

  it('cleanTips: z úložiště jen platné řádky s textem', () => {
    expect(cleanTips(null)).toBeUndefined();
    expect(cleanTips([])).toBeUndefined();
    expect(cleanTips([{ kind: 'go', text: '  Hraj.  ' }, { kind: 'xx', text: 'Ne.' }, { kind: 'ok', text: ' ' }, { kind: 'warn' }, 'text'])).toEqual([{ kind: 'go', text: 'Hraj.' }]);
  });

  it('validateTips: aspoň jeden řádek, žádný prázdný, doplněk ne první', () => {
    expect(validateTips([])).toBe('Tahák potřebuje aspoň jeden řádek.');
    expect(validateTips([{ kind: 'go', text: 'Hraj.' }, { kind: 'ok', text: ' ' }])).toBe('Řádek taháku nesmí být prázdný.');
    expect(validateTips([{ kind: 'sub', text: 'Pětka.' }])).toBe('Doplněk nemůže být první řádek.');
    expect(validateTips(defaultTips('lossTax'))).toBeNull();
  });
});

describe('2ball: tahák k zápisu (30. 11. 2026)', () => {
  it('2 body se zapisují tlačítkem +2, ne dvojím ťuknutím', () => {
    expect(defaultTips('twoBall').at(-1)).toEqual({ kind: 'rec', text: '2 body = tlačítko +2.' });
  });
});
