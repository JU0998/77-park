import { floorSheet, type BufFurniture } from '../core/sprite';

/** Glass and lower hull sit in front of the sleeper; leave the visor clear at eye level. */
export function sleepPod(): BufFurniture {
  const base = floorSheet(3, 2, 6);
  const front = floorSheet(3, 2, 0);
  const b = base.buf, f = front.buf;
  const dark = '#142539', steel = '#496783', pale = '#d4efef', light = '#78ffdf';
  b.shadow(24, 29, 22, 4);
  b.rect(5, -3, 38, 35, dark);
  b.rect(2, 0, 44, 30, dark);
  b.rect(1, 4, 46, 22, dark);
  b.rect(5, -2, 38, 31, steel);
  b.rect(4, 0, 40, 27, '#8caec8');
  b.rect(6, -2, 36, 3, pale);
  b.rect(7, 1, 34, 26, dark);
  b.rect(9, 4, 30, 18, '#22536c');
  b.rect(10, 6, 28, 18, '#307187');
  b.rect(13, 5, 22, 9, '#93cfce');
  b.rect(14, 4, 20, 7, pale);
  b.rect(14, 11, 20, 2, '#5b92a8');
  b.rect(10, 17, 28, 8, '#346281');
  b.rect(11, 16, 26, 2, '#60a7b0');
  b.rect(14, -1, 20, 4, dark);
  b.hline(17, 30, 0, light);
  for (const x of [3, 40]) {
    b.rect(x, 4, 5, 21, '#a4c2d7');
    b.rect(x + 1, 5, 3, 15, '#214461');
    b.vline(x + 2, 6, 18, light);
    f.rect(x, 21, 5, 7, pale);
    f.rect(x + 1, 23, 3, 4, steel);
  }
  f.rect(8, 3, 32, 21, 'rgba(79,239,238,0.12)');
  for (let i = 0; i < 3; i++) f.line(15 + i, 4, 8 + i, 11, 'rgba(209,255,255,0.36)');
  f.line(39, 12, 32, 19, '#82cad2');
  f.rect(7, 21, 34, 9, dark);
  f.rect(8, 22, 32, 5, pale);
  f.hline(9, 38, 27, steel);
  f.rect(16, 23, 16, 6, '#28465b');
  f.rect(18, 24, 9, 2, light);
  f.rect(29, 24, 2, 2, '#ffbd64');
  for (let x = 0; x < 3; x++) f.rect(10 + 2 * x, 24, 1, 3, steel);
  return { base, front };
}
