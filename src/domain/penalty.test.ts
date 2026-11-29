import { describe, expect, it } from 'vitest';
import { lastShot, penaltyState } from './penalty';
import type { PenaltyShot } from './types';

const h = ['h0', 'h1', 'h2', 'h3'];
const g = ['g0', 'g1', 'g2', 'g3'];
const order = { home: h, guest: g };
/** Leg, který vyhraje začínající strana 3:1 po šesti střelách. */
const HOME_WINS = [true, false, true, true, true, false];
/** Leg začínaný hosty, který vyhrají domácí 3:1 po šesti střelách. */
const HOME_WINS_SECOND = [false, true, true, true, false, true];

/** Vyrobí střely legu podle výsledků (true = gól) v pořadí seq 0, 1, 2 … */
function leg(no: number, first: 'home' | 'guest', goals: boolean[], o = order): PenaltyShot[] {
  const n = Math.min(o.home.length, o.guest.length);
  return goals.map((goal, seq) => {
    const side = seq % 2 === 0 ? first : first === 'home' ? 'guest' : 'home';
    const other = side === 'home' ? 'guest' : 'home';
    const pair = Math.floor(seq / 2) % n;
    return { id: `${no}-${seq}`, leg: no, seq, shooter: o[side][pair], keeper: o[other][pair], goal, at: seq };
  });
}

describe('penaltyState', () => {
  it('první tah začíná domácí, druhý hosté', () => {
    const s = penaltyState(order, 'home', []);
    expect(s.next).toEqual({ leg: 1, seq: 0, side: 'home', shooter: 'h0', keeper: 'g0' });
    const s2 = penaltyState(order, 'home', leg(1, 'home', [true]));
    expect(s2.next).toEqual({ leg: 1, seq: 1, side: 'guest', shooter: 'g0', keeper: 'h0' });
  });

  it('předčasný konec: 3:1 po šesti střelách, hostům zbývá jedna', () => {
    const s = penaltyState(order, 'home', leg(1, 'home', HOME_WINS));
    expect(s.legs[0]).toMatchObject({ home: 3, guest: 1, winner: 'home', suddenDeath: false });
    expect(s.legsWon).toEqual({ home: 1, guest: 0 });
    expect(s.next).toMatchObject({ leg: 2, seq: 0, side: 'guest' });
  });

  it('vedení, které soupeř ještě může dorovnat, nekončí', () => {
    const s = penaltyState(order, 'home', leg(1, 'home', HOME_WINS.slice(0, 5)));
    expect(s.legs[0]).toMatchObject({ home: 3, guest: 1, winner: null });
    expect(s.next).toMatchObject({ seq: 5, side: 'guest' });
  });

  it('3:0 po pěti střelách už hosté nedorovnají', () => {
    const s = penaltyState(order, 'home', leg(1, 'home', [true, false, true, false, true]));
    expect(s.legs[0]).toMatchObject({ home: 3, guest: 0, winner: 'home' });
    expect(s.next).toMatchObject({ leg: 2, seq: 0, side: 'guest' });
  });

  it('vyrovnáno 2:2 po osmi střelách → náhlá smrt, pak gól / vedle rozhoduje', () => {
    const base = [true, true, true, true, false, false, false, false];
    const s = penaltyState(order, 'home', leg(1, 'home', base));
    expect(s.legs[0]).toMatchObject({ home: 2, guest: 2, suddenDeath: true, winner: null });
    expect(s.next).toMatchObject({ seq: 8, side: 'home', shooter: 'h0', keeper: 'g0' });
    const s2 = penaltyState(order, 'home', leg(1, 'home', [...base, true, false]));
    expect(s2.legs[0]).toMatchObject({ home: 3, guest: 2, winner: 'home' });
  });

  it('náhlá smrt gól / gól pokračuje další dvojicí', () => {
    const base = [true, true, true, true, false, false, false, false, true, true];
    const s = penaltyState(order, 'home', leg(1, 'home', base));
    expect(s.legs[0].winner).toBeNull();
    expect(s.next).toMatchObject({ seq: 10, side: 'home', shooter: 'h1', keeper: 'g1' });
  });

  it('náhlá smrt: uprostřed dvojice se nerozhoduje', () => {
    const base = [true, true, true, true, false, false, false, false, false];
    const s = penaltyState(order, 'home', leg(1, 'home', base));
    expect(s.legs[0].winner).toBeNull();
    expect(s.next).toMatchObject({ seq: 9, side: 'guest' });
  });

  it('leg 3 začíná first, po dvou vyhraných legech je vítěz', () => {
    // leg 1 vyhrají domácí, leg 2 (začínají hosté) hosté
    const s2 = penaltyState(order, 'home', [...leg(1, 'home', HOME_WINS), ...leg(2, 'guest', HOME_WINS)]);
    expect(s2.legsWon).toEqual({ home: 1, guest: 1 });
    expect(s2.next).toMatchObject({ leg: 3, seq: 0, side: 'home' });
    const s3 = penaltyState(order, 'home', [...leg(1, 'home', HOME_WINS), ...leg(2, 'guest', HOME_WINS), ...leg(3, 'home', HOME_WINS)]);
    expect(s3.winner).toBe('home');
    expect(s3.next).toBeNull();
    expect(s3.legsWon).toEqual({ home: 2, guest: 1 });
  });

  it('dva legy stejné strany končí zápas', () => {
    const s = penaltyState(order, 'home', [...leg(1, 'home', HOME_WINS), ...leg(2, 'guest', HOME_WINS_SECOND)]);
    expect(s.winner).toBe('home');
    expect(s.next).toBeNull();
    expect(s.legs).toHaveLength(2);
  });

  it('n = 2: řádná část má 4 střely', () => {
    const o = { home: ['a', 'b'], guest: ['c', 'd'] };
    const s = penaltyState(o, 'home', leg(1, 'home', [true, true, false, false], o));
    expect(s.legs[0]).toMatchObject({ home: 1, guest: 1, suddenDeath: true, winner: null });
    expect(s.next).toMatchObject({ seq: 4, shooter: 'a', keeper: 'c' });
    const s2 = penaltyState(o, 'home', leg(1, 'home', [true, true, false, false], o).slice(0, 3));
    expect(s2.legs[0].suddenDeath).toBe(false);
    const s3 = penaltyState(o, 'home', leg(1, 'home', [true, true, true, false], o));
    expect(s3.legs[0]).toMatchObject({ home: 2, guest: 1, winner: 'home' });
  });

  it('Zpět: bez poslední střely ukončeného legu se leg znovu otevře', () => {
    const shots = leg(1, 'home', HOME_WINS);
    const s = penaltyState(order, 'home', shots.slice(0, 5));
    expect(s.legs[0].winner).toBeNull();
    expect(s.next).toMatchObject({ leg: 1, seq: 5, side: 'guest', shooter: 'g2', keeper: 'h2' });
    expect(s.legsWon).toEqual({ home: 0, guest: 0 });
  });

  it('nezáleží na pořadí pole a ignoruje duplicitní nebo předčasné střely', () => {
    const shots = leg(1, 'home', HOME_WINS);
    const dup = { ...shots[2], id: 'dup', goal: false };
    const skip = { ...leg(1, 'home', Array(12).fill(true))[11] };
    const a = penaltyState(order, 'home', shots);
    const b = penaltyState(order, 'home', [skip, ...[...shots].reverse(), dup]);
    expect(b.legs[0]).toMatchObject({ home: 3, guest: 1, winner: 'home' });
    expect(b.next).toEqual(a.next);
  });
});

describe('lastShot', () => {
  it('vrací střelu s nejvyšším (leg, seq)', () => {
    const shots = [...leg(2, 'guest', [true, false]), ...leg(1, 'home', [true, false, true])];
    expect(lastShot(shots)).toMatchObject({ leg: 2, seq: 1 });
    expect(lastShot([])).toBeNull();
  });
});
