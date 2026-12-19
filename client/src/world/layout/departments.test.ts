import { expect, it } from 'vitest';
import { FURNITURE, type RoomTheme } from '../../art/api';
import { setCoreLayout } from '../constants';
import { assembleBuilding } from './building';
import { columnsFor } from './geometry';
import { layoutProjectRoom } from './room';

const theme: RoomTheme = {
  carpet: '#4f6d8f',
  carpet2: '#486685',
  wall: { base: '#e6e2da', trim: '#9a8f80', pattern: 'plain' },
  accent: '#3f7fd8',
  deskVariant: 'wood',
  chairVariant: 'black',
};
const names = ['调度大厅','防护中枢','智造车间','档案馆','配音棚','音乐工坊','仿生实验室','像素游乐场'];
for (const mode of ['full','compact','individual'] as const) it(`distinct equipment, clear doors and reachable jobs: ${mode}`, () => {
  setCoreLayout(mode);
  try {
    for (const slot of [0,1]) {
      const layouts = new Set<string>();
      const styles = new Set<string>();
      for (const label of names) {
        const a = layoutProjectRoom({ id: `/hermes/${label}`, slot, seed: 3 }, theme);
        const station = a.furniture.find(f => f.kind === 'dept_station');
        expect(station?.variant, label).toBeTruthy();
        styles.add(station!.variant!);
        expect(a.wallItems.find(w => w.kind === 'dept_wall')?.variant).toBe(station!.variant);
        expect(a.furniture.find(f => f.kind === 'dept_console')?.variant).toBe(station!.variant);
        const jobs = a.furniture.filter(f => f.kind === 'desk' || f.kind === 'desk_back');
        expect(jobs.every(f => f.variant === station!.variant)).toBe(true);
        expect(jobs).toHaveLength(mode === 'individual' ? 3 : 6);
        layouts.add(JSON.stringify(a.furniture.filter(f => f.kind.startsWith('dept_') || f.kind === 'desk').map(f => [f.tx,f.ty])));
        const { grid } = assembleBuilding(columnsFor([slot]), [a]);
        const reachable = grid.reachableFrom(a.door!.x, a.door!.y);
        const occupied = new Set<number>();
        for (const f of a.furniture) {
          const { w,h } = FURNITURE[f.kind].footprint;
          for (let y=f.ty; y<f.ty+h; y++) for(let x=f.tx;x<f.tx+w;x++) {
            expect(x >= a.rect.x+1 && x < a.rect.x+15 && y >= a.rect.y+2 && y < a.rect.y+11).toBe(true);
            expect(occupied.has(y*grid.w+x), `${label}: ${f.kind} overlaps`).toBe(false);
            occupied.add(y*grid.w+x);
          }
        }
        for(const sp of a.spots) expect(reachable[sp.ty*grid.w+sp.tx], `${label}: ${sp.kind}`).toBe(1);
        for(let y=a.rect.y+2;y<a.rect.y+11;y++) for(let x=a.rect.x+1;x<a.rect.x+15;x++)
          if(grid.walkable(x,y)) expect(reachable[y*grid.w+x], `${label}: ${x},${y}`).toBe(1);
      }
      expect(styles.size).toBe(names.length);
      expect(layouts.size).toBe(names.length);
    }
  } finally { setCoreLayout('full'); }
});

it('recognizes example department labels and keeps unrelated rooms ordinary', () => {
  for(const [name, expected] of [['防护中枢','security'],['音乐工坊','music'],['像素游乐场','game'],['/work/像素游乐场',undefined],['像素游乐场测试',undefined],['/work/仿生实验室',undefined],['/hermes/constructor',undefined]]) {
    const id = name!.startsWith('/') ? name! : `/hermes/${name}`;
    const a = layoutProjectRoom({ id, slot: 0, seed: 0 }, theme);
    expect(a.furniture.find(f => f.kind === 'dept_station')?.variant).toBe(expected);
  }
});

it('keeps the old equipment and seat geometry while a department moves', () => {
  const layout = (id: string) => layoutProjectRoom({ id, slot: 1, seed: 23 }, theme);
  const signature = (id: string) => layout(id).furniture.map(f => [f.kind, f.variant, f.tx, f.ty]);
  expect(signature('/hermes/仿生实验室#mudança1')).toEqual(signature('/hermes/仿生实验室'));
});
