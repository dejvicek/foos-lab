import { render, screen } from '@testing-library/react';
import { BlockEntry } from './BlockEntry';
import type { Match, ScheduleRow, Training } from '../../domain/types';

/** Hlavička karty zápasu: dvojice / singl / 4 na 4 (30. 11. 2026). */
const t: Training = {
  id: 't', date: '2026-11-30', startTime: '18:00', mode: 'team', tables: 2, attendees: [], scores: {}, soloResults: {},
  simSplit: 'performance', simTeams: null, format: 'custom', durationMin: 120, plan: {}, lockedRounds: [],
};
const m = (kind: Match['kind'], n: number, table: number): Match => ({
  id: `sim|5|${table}|${kind}`, block: 'sim', round: 5, table, kind, discipline: 'simFull',
  sideA: Array.from({ length: n }, (_, i) => `a${i}`), sideB: Array.from({ length: n }, (_, i) => `b${i}`),
});
const row: ScheduleRow = {
  kind: 'matches', label: 'Zápas 5', time: 0, waiting: [], discipline: 'simFull',
  cells: [{ type: 'match', match: m('quads', 4, 1) }, { type: 'match', match: m('doubles', 2, 2) }],
};

describe('BlockEntry – hlavička karty zápasu', () => {
  it('4 na 4 není „singl“; dvojice beze změny', () => {
    render(<BlockEntry row={row} waitingLabel="Čeká" training={t} names={{}} onScore={() => {}} onSolo={() => {}} noHelp />);
    expect(screen.getByRole('group', { name: 'Zápas 5, stůl 1' }).querySelector('.entry-head')).toHaveTextContent(/^Stůl 1, 4 na 4/);
    expect(screen.getByRole('group', { name: 'Zápas 5, stůl 2' }).querySelector('.entry-head')).toHaveTextContent(/^Stůl 2, dvojice/);
  });
});
