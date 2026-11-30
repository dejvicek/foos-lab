import { roundRule } from './RoundHeader';
import type { Assignment } from '../../domain/my';
import type { Match, ScheduleRow } from '../../domain/types';

const row = { kind: 'matches', label: '5. kolo', time: 0, cells: [], waiting: [] } as unknown as ScheduleRow;
const match = (x: Partial<Match>): Match => ({ id: 'm', block: 'league', round: 5, table: 1, kind: 'doubles', sideA: ['a', 'b'], sideB: ['c', 'd'], ...x });
const play = (m: Match): Assignment => ({ row, role: 'play', table: 1, match: m });

describe('roundRule – pravidlo kola z pohledu hráče', () => {
  it('scénářový start: kdo začíná s kolika, se neříká – je to vidět ze skóre (20. 11. 2026)', () => {
    expect(roundRule(play(match({ start: [0, 3] })), 'a')).toBe('');
    expect(roundRule(play(match({ start: [4, 5] })), 'c')).toBe('');
  });

  it('Zeď: kdo drží, ukazuje štítek u jména strany – věta se neopakuje (23. 11. 2026); Daň za ztrátu dál', () => {
    expect(roundRule(play(match({ wall: 'A' })), 'a')).toBe('');
    expect(roundRule(play(match({ wall: 'A' })), 'c')).toBe('');
    expect(roundRule(play(match({ lossTax: true })), 'a')).toBe('Ztráta = gól soupeře, ztráty čárkuje rozhodčí.');
  });
});

describe('roundRule – simulace ligy (30. 11. 2026)', () => {
  it('fáze ligy bez starého názvu „Simulace ligového kola“; stará simulace beze změny', () => {
    const lrow = { ...row, discipline: 'simFull', rule: 'Simulace ligy – úplná, 120 min', league: { phaseId: '5', status: 'confirmed' } } as ScheduleRow;
    const m = match({ block: 'sim', discipline: 'twoBall' });
    expect(roundRule({ row: lrow, role: 'play', table: 1, match: m }, 'a')).toBe('Simulace ligy – úplná, 120 min.');
    const orow = { ...row, rule: 'BO3 do 6' } as ScheduleRow;
    expect(roundRule({ row: orow, role: 'play', table: 1, match: match({ block: 'sim' }) }, 'a')).toBe('Simulace ligového kola, BO3 do 6.');
  });
});
