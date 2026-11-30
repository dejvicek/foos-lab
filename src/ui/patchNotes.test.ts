import { compareVersions, notesFor, notesSince, parseChangelog } from './patchNotes';
import changelog from '../../CHANGELOG.md?raw';

const md = `# Změny

Úvod, který se neukazuje.

## 1.2.0 – 12. 11. 2026

Shrnutí.

- **Nové**: věc

## 1.1.0 – 11. 11. 2026

- jedna

## 1.0.0 – 10. 11. 2026

- první
`;

describe('patch notes z CHANGELOG.md (20. 11. 2026)', () => {
  it('rozdělí záznamy podle verzí s datem, bez úvodu', () => {
    const e = parseChangelog(md);
    expect(e.map((x) => [x.version, x.date])).toEqual([
      ['1.2.0', '12. 11. 2026'],
      ['1.1.0', '11. 11. 2026'],
      ['1.0.0', '10. 11. 2026'],
    ]);
    expect(e[0].body).toBe('Shrnutí.\n\n- **Nové**: věc');
  });

  it('porovnání verzí po číslech, ne jako text', () => {
    expect(compareVersions('1.10.0', '1.9.0')).toBeGreaterThan(0);
    expect(compareVersions('1.2.0', '1.2.0')).toBe(0);
    expect(compareVersions('0.9.9', '1.0.0')).toBeLessThan(0);
  });

  it('od naposledy viděné verze: všechny novější až po běžící, nejnovější nahoře', () => {
    const e = parseChangelog(md);
    expect(notesSince(e, '1.0.0', '1.2.0').map((x) => x.version)).toEqual(['1.2.0', '1.1.0']);
    expect(notesSince(e, '1.1.0', '1.1.0')).toEqual([]); // už viděl
    expect(notesSince(e, '1.2.0', '1.1.0')).toEqual([]); // zařízení se vrátilo ke starší verzi
    // Nevydané změny (běžící verze bez záznamu) se nepřeskočí, ale nic neukazují.
    expect(notesSince(e, '1.0.0', '1.1.0').map((x) => x.version)).toEqual(['1.1.0']);
  });

  it('zařízení, které ještě nic nevidělo: jen záznam běžící verze', () => {
    const e = parseChangelog(md);
    expect(notesSince(e, null, '1.2.0').map((x) => x.version)).toEqual(['1.2.0']);
    expect(notesSince(e, null, '1.3.0')).toEqual([]);
  });

  it('skutečný CHANGELOG.md: každá vydaná verze má datum', () => {
    const e = parseChangelog(changelog);
    expect(e.length).toBeGreaterThanOrEqual(4);
    for (const x of e) {
      expect(x.version).toMatch(/^\d+\.\d+\.\d+$/);
      expect(x.date).toMatch(/^\d{1,2}\. \d{1,2}\. \d{4}$/);
      expect(x.body.length + (x.admin?.length ?? 0)).toBeGreaterThan(0);
    }
    expect(e.map((x) => x.version)).toContain('1.0.0');
  });
});

const withAdmin = `## 1.3.0 – 14. 11. 2026

Shrnutí pro všechny.

- věc pro hráče

**Pro adminy**
- Šablony mají nové pole.

Odstavec pro adminy.

## 1.2.1 – 13. 11. 2026

**Pro adminy**
- jen adminská oprava

## 1.2.0 – 12. 11. 2026

**Pro admina**
- starší nadpis zůstává pro všechny
`;

describe('část „Pro adminy“ jen pro adminy (30. 11. 2026)', () => {
  it('od řádku **Pro adminy** do konce záznamu je část pro adminy, zbytek pro všechny', () => {
    const e = parseChangelog(withAdmin);
    expect(e[0].body).toBe('Shrnutí pro všechny.\n\n- věc pro hráče');
    expect(e[0].admin).toBe('- Šablony mají nové pole.\n\nOdstavec pro adminy.');
    expect(e[1].body).toBe('');
    expect(e[1].admin).toBe('- jen adminská oprava');
    // jiný nadpis (starší „Pro admina“) je obyčejná skupina pro všechny
    expect(e[2].body).toBe('**Pro admina**\n- starší nadpis zůstává pro všechny');
    expect(e[2].admin).toBeUndefined();
  });

  it('hráč: bez části pro adminy a bez verzí, které jsou jen pro adminy; admin vidí vše', () => {
    const e = parseChangelog(withAdmin);
    const players = notesFor(e, false);
    expect(players.map((x) => x.version)).toEqual(['1.3.0', '1.2.0']);
    expect(players[0].admin).toBeUndefined();
    expect(notesFor(e, true)).toEqual(e);
    // lišta „Nová verze“ se hráči kvůli verzi jen pro adminy neukáže
    expect(notesSince(notesFor(e, false), '1.2.0', '1.2.1')).toEqual([]);
    expect(notesSince(notesFor(e, true), '1.2.0', '1.2.1').map((x) => x.version)).toEqual(['1.2.1']);
  });
});

