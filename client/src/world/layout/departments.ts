import type { Department } from '../../../../shared/hermes-departments';
import type { FloorKind, WallPattern } from '../../art/api';
import { TILE } from '../constants';
import type { AreaBuilder } from './builder';

interface Plan {
  floor: FloorKind;
  pattern: WallPattern;
  wall: string;
  trim: string;
  mat: string;
  left: boolean; // equipment bay on left; keep the middle two tiles clear
  stationY: number;
  consoleY: number;
  desks: [number, number, number]; // stagger the three pairs, inside to outside
  chair: string;
}

const plans: Record<Department, Plan> = {
  command: { floor: 'concrete', pattern: 'stripes', wall: '#405476', trim: '#c79449', mat: '#304569', left: true, stationY: 4, consoleY: 9, desks: [6,5,6], chair: 'blue' },
  security: { floor: 'carpet', pattern: 'brick', wall: '#324856', trim: '#159587', mat: '#285052', left: false, stationY: 3, consoleY: 8, desks: [5,5,5], chair: 'black' },
  robotics: { floor: 'concrete', pattern: 'tiles', wall: '#a2bcc6', trim: '#b85e26', mat: '#576873', left: false, stationY: 6, consoleY: 3, desks: [6,5,4], chair: 'red' },
  archive: { floor: 'wood', pattern: 'wood_panel', wall: '#bf935d', trim: '#704538', mat: '#657a60', left: true, stationY: 3, consoleY: 8, desks: [5,5,5], chair: 'green' },
  voice: { floor: 'carpet', pattern: 'stripes', wall: '#476685', trim: '#347a9c', mat: '#385680', left: false, stationY: 4, consoleY: 9, desks: [6,6,5], chair: 'gray' },
  music: { floor: 'wood', pattern: 'brick', wall: '#78466b', trim: '#ae487b', mat: '#713967', left: true, stationY: 6, consoleY: 3, desks: [4,5,6], chair: 'red' },
  game: { floor: 'carpet', pattern: 'tiles', wall: '#413b70', trim: '#40839b', mat: '#493678', left: false, stationY: 4, consoleY: 9, desks: [5,6,5], chair: 'black' },
  bionics: { floor: 'tile_white', pattern: 'glass', wall: '#b2aecf', trim: '#8265b4', mat: '#756ca1', left: true, stationY: 4, consoleY: 9, desks: [5,6,5], chair: 'blue' },
};

/** The shell, doors, switches and depth sorting stay identical to ordinary offices. */
export function departmentInterior(b: AreaBuilder, kind: Department, seed: number, individual: boolean): void {
  const p = plans[kind];
  const north = b.area.side === 'north';
  const x = p.left ? 1 : 10;
  const cx = p.left ? 3.5 : 12.5;
  const workX = p.left ? 9 : 1;
  const light = p.left ? 6 : 9;
  const board = p.left ? 13.5 : 2.5;
  for (const w of b.area.walls) w.style = { ...w.style, base: p.wall, trim: p.trim, pattern: p.pattern };
  if (kind === 'game') b.floor('carpet', 0, 0, 16, 12, seed, '#292d50', '#302f58');
  else b.floor(p.floor, 0, 0, 16, 12, seed, p.trim, p.mat);
  b.rug(x - 0.25, p.stationY - 0.45, 5.5, 4, p.mat, seed);
  b.rug(workX - 0.25, 3, 6.5, 5.75, p.mat, seed + 1);
  b.rug(6.85, north ? 9.7 : 2, 2.3, 1.15, p.trim, seed + 2);
  b.wall('dept_wall', cx, kind);
  b.area.signId = b.wall('sign', north ? 8 : p.left ? 10.5 : 5.5);
  b.wall('whiteboard', board);
  b.spot('whiteboard', Math.floor(board), 2, 'up');
  b.wall('light_switch', light + 0.5, 'on', north ? { ly: 12, on: 'south' } : {});
  b.spot('switch', light, north ? 10 : 2, north ? 'down' : 'up');
  if (north) b.wall('clock', p.left ? 10.5 : 5.5);

  b.furn('dept_station', x, p.stationY, kind);
  const consoleX = p.left ? 2 : 10;
  b.furn('dept_console', consoleX, p.consoleY, kind);
  for (const offset of [0, 3]) b.seat('stool', 'stool', consoleX + offset, p.consoleY + 1, 'up');
  for (const offset of [1, 3]) b.seat('stool', 'stool', x + offset, p.stationY + 3, 'up');
  for (const i of [0, 1, 2]) {
    const dx = p.left ? workX + i * 2 : workX + (2 - i) * 2;
    const y = p.desks[i];
    const rank = [2,0,4][i];
    const front = b.furn('desk', dx, y + 1, kind, { seat: `S${i}` });
    b.seat('desk', 'office_chair', dx, y + 2, 'up', p.chair, { dx: TILE / 2, deskId: front, rank: individual ? rank / 2 : rank, side: 'S' });
    if (!individual) {
      const back = b.furn('desk_back', dx, y, kind, { seat: `N${i}` });
      b.seat('desk', 'office_chair_front', dx, y - 1, 'down', p.chair, { dx: TILE / 2, deskId: back, rank: rank + 1, side: 'N' });
    }
    b.spot('stand', dx, 9, 'up');
  }
  if (kind === 'archive') {
    b.furn('bookshelf', 9, 10);
    b.spot('shelf', 10, 9, 'down');
    b.furn('printer', 11, 10);
    for (const dx of [12,13,14]) b.furn('filing_cabinet', dx, 10);
  } else if (kind === 'robotics' || kind === 'security') {
    for (const dx of [1,2,3]) b.furn('binder_shelf', dx, 10);
    b.furn('filing_cabinet', 4, 10);
  } else {
    b.furn('plant_tall', workX + 5, 10, kind === 'bionics' ? 'bonsai' : 'palm');
    b.furn('floor_lamp', workX, 10);
  }
}
