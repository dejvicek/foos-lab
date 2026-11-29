import { DISCIPLINES } from './disciplines';
import { disciplineDuration, disciplineFacts, disciplineTips, disciplineWho, MATCH_GENERAL_HELP, offeredDisciplines, disciplinePlaces } from './disciplineInfo';

describe('stránka Disciplíny – obsah', () => {
  it('nabízí jen nevyřazené disciplíny v pořadí rozpisu', () => {
    const ids = offeredDisciplines().map((d) => d.id);
    expect(ids).toEqual(DISCIPLINES.filter((d) => !d.retired).map((d) => d.id));
    expect(ids).not.toContain('setShooting');
    expect(ids).not.toContain('backRodsBuildUp');
    expect(ids).toContain('chain');
  });

  it('každá nabízená disciplína má tahák (27. 11. 2026)', () => {
    for (const d of offeredDisciplines()) expect(disciplineTips(d.id).length, d.id).toBeGreaterThan(0);
    // Start 0:3 bez Daně (18. 11. 2026)
    expect(disciplineTips('start03').map((l) => l.text).join(' ')).not.toMatch(/Daň|ztrát/);
    // Jedničky mají vlastní tahák (dlouhý text sdílely s Normálním legem)
    expect(disciplineTips('singles')).not.toEqual(disciplineTips('normal'));
  });

  it('délka, kdo hraje a podrobnosti jen z definice disciplíny', () => {
    // cvičení ve dvojici: 20 s × 2 × 20 pokusů = 14 min; sólo 20 s × 20 = 7 min; Rozcvička a Čistá desítka pevně
    expect(disciplineDuration('warmupPasses')).toEqual({ rounds: 1, min: 14 });
    expect(disciplineDuration('penaltyKeeper')).toEqual({ rounds: 2, min: 14 });
    expect(disciplineDuration('penaltySolo')).toEqual({ rounds: 2, min: 7 });
    expect(disciplineDuration('warmup')).toEqual({ rounds: 1, min: 9 });
    expect(disciplineDuration('streakShot3')).toEqual({ rounds: 1, min: 10 });
    expect(disciplineDuration('wall')).toEqual({ rounds: 2, min: 8 }); // doba míčku 40 s × 11 gólů
    // kdo hraje říkají panáčci (disciplinePlaces); ikona v řádku už jen u párového zápasu
    expect(disciplineWho('warmupPasses')).toBeNull();
    expect(disciplineWho('wall')?.icon).toBe('swap');
    expect(disciplineWho('normal')).toBeNull();
    expect(disciplineFacts('passWallLane')).toEqual(['2 kola po 20: ke zdi / po lajně', 'hraje se: solo']);
    expect(disciplineFacts('penaltyKeeper')).toEqual(['2 kola po 20 pokusech, variantu si určí hráč', 's bránícím soupeřem', 'hraje se: klubový trénink, duo']);
    expect(disciplineFacts('start45')).toEqual(['2 kola, strany si prohodí role', 'hraje se: klubový trénink, duo']);
    expect(disciplineDuration('chain')).toEqual({ rounds: 1, min: 20 }); // 30 s × 40 pokusů
    expect(disciplineFacts('chain')).toEqual(['s bránícím soupeřem', 'hraje se: klubový trénink, duo']);
    expect(disciplineFacts('singles')).toEqual(['jen singly', 'hraje se: klubový trénink, duo']);
    expect(disciplineFacts('simShort')).toEqual(['od 4 hráčů', 'hraje se: klubový trénink']);
    expect(disciplineFacts('simFull')).toEqual(['od 8 hráčů', 'hraje se: klubový trénink']);
    expect(disciplineFacts('twoBall')).toEqual(['hraje se jen v simulaci ligy', 'hraje se: ']);
  });

  it('obecná pravidla zápasů', () => {
    expect(MATCH_GENERAL_HELP.map((i) => i.name)).toEqual(['Každý gól se počítá', 'Role rozhodčího']);
  });

  it('kde se hraje (12. 11. 2026): klub / vlastní sám / vlastní ve dvou', () => {
    const p = (id: Parameters<typeof disciplinePlaces>[0]) => Object.entries(disciplinePlaces(id)).filter(([, v]) => v).map(([k]) => k);
    expect(p('warmup')).toEqual(['club', 'solo', 'duo']);
    expect(p('passWallLane')).toEqual(['solo']); // bez soupeře – jen solo
    expect(p('penaltyKeeper')).toEqual(['club', 'duo']);
    expect(p('penaltySolo')).toEqual(['solo']); // bez brankáře jen vlastní sám
    expect(p('backShotSolo')).toEqual(['solo']);
    expect(p('streakShot3')).toEqual(['solo', 'duo']);
    expect(p('normal')).toEqual(['club']); // v duu je to Jedničky
    expect(p('singles')).toEqual(['club', 'duo']);
    expect(p('simShort')).toEqual(['club']);
    expect(p('simFull')).toEqual(['club']);
    expect(p('sim')).toEqual([]); // vyřazená
    expect(p('twoBall')).toEqual([]); // jen uvnitř ligy
  });
});
