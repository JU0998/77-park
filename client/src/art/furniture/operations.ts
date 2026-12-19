import { ramp, type Ramp } from '../core/color';
import type { PixelBuf } from '../core/pixbuf';
import { floorSheet, wallSheet, type BufFurniture } from '../core/sprite';
import { frontFace, topFace, keyboard, M } from './kit';

const navy = ramp('#293f64'), black = ramp('#343e48'), porcelain = ramp('#c5dcda');
const ink = '#172634', gold = '#e1ab58', ivory = '#fff1bf', aqua = '#81f6ee';
const green = '#a8f582', pine = '#194439', orange = '#ed7938', teal = '#277887';

function casework(b: PixelBuf, x: number, y: number, w: number, top: number, face: number, m: Ramp) {
  topFace(b, x, y, w, top, m);
  frontFace(b, x, y + top, w, face, m);
}

function ring(b: PixelBuf, x: number, y: number, rx: number, ry: number, color: string) {
  let px = x + rx, py = y;
  for (let i = 1; i <= 40; i++) {
    const t = i * Math.PI / 20, nx = x + rx * Math.cos(t), ny = y + ry * Math.sin(t);
    b.line(px, py, nx, ny, color);
    px = nx; py = ny;
  }
}

const land = [
  '..xxx.xx......xxx..', '.xxxxxx...xx.xxxxxx', 'xxxxx.....xxxxxxxxx', '.xxx......xxx.xxxx.',
  '...xx.....xxxx..x..', '....xxx....xx...x..', '.....xxx...x.....xx', '.....xx.........xxx', '.....x.............',
];

function waypoint(b: PixelBuf, x: number, y: number) {
  b.stamp(['..h..', '.g.g.', 'g.h.g', '.g.g.', '..g..'], x - 2, y - 2, { g: gold, h: ivory });
}

function projection(b: PixelBuf) {
  for (const x of [12, 56]) casework(b, x, 30, 12, 3, 11, navy);
  b.ellipse(40, 34, 32, 10, navy.dk);
  b.ellipse(40, 31, 35, 10, gold);
  for (let y = 30; y >= 23; y--) b.ellipse(40, y, 37, 11, y === 23 ? navy.hi : navy.base);
  b.ellipse(40, 22, 36, 11, navy.lt);
  ring(b, 39.5, 22, 31, 8, gold);
  b.ellipse(40, 22, 23, 6, '#14374d');
  ring(b, 40, 22, 19, 4, '#53cfdb');
  for (const x of [20, 26, 54, 60]) b.line(x, 21, (x + 40) / 2, 8, 'rgba(81,222,247,0.35)');
  for (const x of [10, 62]) { b.rect(x, 32, 8, 2, ink); b.hline(x + 1, x + 5, 32, gold); }
  b.stamp(['ggg...ggg', '.ggg.ggg.', '..ggggg..', '...hhh...'], 35, 33, { g: gold, h: ivory });
  b.ellipse(40, 0, 15, 15, '#17517e');
  b.ellipse(38, -2, 12, 12, '#217ba0');
  b.stamp(land, 29, -6, { x: '#7ee6d9' });
  ring(b, 39.5, -0.5, 14.5, 14.5, '#66d7eb');
  ring(b, 39.5, -0.5, 7, 14, '#47b5c7');
  ring(b, 39.5, -0.5, 14, 4, '#53bcd4');
  b.line(33, -8, 47, 4, '#bfdcba');
  waypoint(b, 33, -8); waypoint(b, 47, 4);
}

function commandWall(b: PixelBuf) {
  casework(b, 4, -28, 72, 3, 21, navy);
  casework(b, 14, -30, 52, 2, 25, navy);
  b.rect(17, -27, 46, 20, '#163653');
  for (let x = 18; x < 63; x += 6) b.vline(x, -26, -8, '#27506a');
  for (let y = -25; y < -7; y += 5) b.hline(18, 61, y, '#27506a');
  land.forEach((row, y) => [...row].forEach((p, x) => {
    if (p === 'x') b.rect(20 + x * 2, -26 + y * 2, 2, 2, '#408f9c');
  }));
  b.line(26, -20, 39, -12, '#d6d59b'); b.line(39, -12, 53, -22, '#d6d59b');
  waypoint(b, 26, -20); waypoint(b, 53, -22);
  for (const x of [6, 68]) {
    b.rect(x, -24, 6, 16, ink);
    for (let i = 0; i < 5; i++) b.hline(x + 1, x + 4 - i % 3, -22 + 2 * i, i === 0 ? gold : '#60a1bd');
  }
  b.hline(21, 58, -5, gold);
}

// Each camera looks into a different unoccupied part of the building.
const feeds = [
  ['t..........t', '.h........h.', '..h..sss.h..', '...hhsssh...', '....h..sh...', '...hsssssh..', '..h.......h.', '.h.........h'],
  ['t....s.....t', '.....s......', '....hhh...h.', '....sss..sh.', '.hhhhhh..sh.', '.sssssshhsh.', '.sssssssssh.', '.hhhhhhhhhh.'],
  ['t..........t', '.hss.hss.hs.', '.s.s.s.s.ss.', '.hhh.hhh.hh.', '.s.s.s.s.ss.', '.hhh.hhh.hh.', '.s.s.s.s.ss.', 'hhhhhhhhhhhh'],
  ['t....h.....t', '.....h......', '..hhhhhhh...', '..s..s..s...', '..shhshhs...', '..s..s..s...', '..shhshhs...', '.hhhhhhhhh..'],
  ['t..........t', '........hhh.', '......hhhss.', '....hhhsssh.', '..hhhssshh..', '.hhssshh....', '.ssshh......', '.hhh........'],
  ['t..........t', '..h......h..', '..h..hhh.h..', '..hhhh.s.h..', '..h..h.s.h..', '..h..hhh.h..', '.hhhhhhhhhh.', 'hs........sh'],
];
function feed(b: PixelBuf, x: number, y: number, n: number) {
  b.rect(x - 1, y - 1, 14, 10, '#101e23'); b.rect(x, y, 12, 8, pine);
  b.stamp(feeds[n], x, y, { t: green, h: n % 2 ? '#72bda0' : '#84cd86', s: '#3f7965' });
  b.set(x + 1, y, '#fadb9c');
}

function cctvStation(b: PixelBuf) {
  casework(b, 8, 18, 64, 11, 14, black);
  for (const x of [9, 57]) {
    b.rect(x, 29, 14, 11, ink);
    for (let y = 30; y <= 38; y += 3) { b.hline(x + 1, x + 12, y, black.lt); b.set(x + 2, y, green); }
  }
  casework(b, 15, -14, 50, 3, 32, black);
  for (let i = 0; i < 9; i++) feed(b, 19 + i % 3 * 15, -9 + Math.floor(i / 3) * 10, (i + Math.floor(i / 3)) % 6);
  for (const x of [2, 65]) {
    casework(b, x, -4, 13, 4, 28, black);
    for (let y = 2; y <= 23; y += 5) {
      b.rect(x + 2, y, 9, 3, ink); b.hline(x + 3, x + 7, y, '#586777'); b.set(x + 9, y + 1, green);
    }
    b.rect(x + 3, -6, 7, 2, ink); b.rect(x + 4, -9, 5, 3, '#c74d45'); b.rect(x + 5, -10, 2, 3, '#ffbf86');
  }
  keyboard(b, 29, 24, 21, 'light');
  b.rect(30, 32, 20, 6, ink); b.hline(31, 45, 33, '#79c699'); b.set(48, 35, green);
}

function securityWall(b: PixelBuf) {
  for (let col = 0; col < 5; col++) {
    const x = 2 + col * 15, y = -30 + Math.abs(col - 2) * 2;
    casework(b, x, y, 16, 2, 23, black);
    feed(b, x + 2, y + 4, col); feed(b, x + 2, y + 14, (col + 3) % 6);
    b.set(x + 13, y + 23, green);
  }
}

const armor = { d: ink, s: '#527280', b: '#a0c0c2', w: '#eff8ed', o: orange, c: aqua, t: teal };
function assembly(b: PixelBuf) {
  casework(b, 3, 22, 74, 13, 7, porcelain);
  b.rect(7, 24, 66, 8, '#536e7a');
  for (let x = 9; x < 71; x += 5) b.line(x, 31, x + 3, 25, '#76909a');
  b.ellipse(40, 26, 16, 5, ink); b.ellipse(40, 24, 16, 5, '#7398a0');
  for (const x of [6, 63]) {
    casework(b, x, 37, 11, 2, 5, M.steelDark);
    b.rect(x, 34, 10, 3, orange); for (const dx of [1, 6]) b.line(x + dx, 36, x + dx + 2, 34, ink);
  }
  b.stamp([
    '..........b....b..........','.........wwbbbbws.........','.........wbbwwbbs.........',
    '.........dcccccdd.........','..........ssddss..........','..wwwbb...dsssd...bbwww...',
    '.wbbwwwbwwwbbwwwwbwwwbbw..','.wobbbbswwwwwwbwwsbbbobs..','.soddddbbbccccbbbsdddos...',
    '..sd..dsbbtccstbbs..ds...','..sb..dswbbssbbss...bs...','..wwb..dswwoowss...bww...',
    '..wbs...dssossd....bws...','..sbs....ddddd.....bbs...','..dds...bsbtbsb....dds...',
    '.......wwbbdbbww.........','.......wbbsdssbw.........','.......bbsd.dsbw.........',
    '.......oodd..doo.........','......wwbs...sbbw........','......wbbs...sbbw........',
    '......wtts...sttw........','......wbsd...dsbw........','.....wwwbs...sbwww.......',
    '....sbbbsd...dsbbbs......','....ddddd....dddddd......',
  ], 27, -3, armor);
  for (const right of [false, true]) {
    const x = (u: number) => right ? 79 - u : u;
    const elbow = right ? -10 : -5, tool = right ? 0 : 6;
    b.ellipse(x(12), 24, 8, 4, ink); b.ellipse(x(12), 21, 7, 4, porcelain.base);
    const link = (a: number, y: number, z: number, v: number) => {
      b.line(x(a) - 3, y - 2, x(z) - 3, v - 2, '#85462f', 6);
      b.line(x(a) - 2, y - 2, x(z) - 2, v - 2, orange, 4);
      b.line(x(a) - 2, y - 2, x(z) - 2, v - 2, '#ffcd83');
    };
    link(12, 20, 7, elbow); link(7, elbow, 23, tool - 6);
    for (const [u, v] of [[12, 19], [7, elbow], [23, tool - 6]]) {
      b.ellipse(x(u), v, 4, 4, ink); b.ellipse(x(u), v - 1, 2.6, 2.6, '#8da5a7'); b.set(x(u) - 1, v - 2, '#e5ffee');
    }
    b.line(x(23), tool - 6, x(28), tool, ink, 2); b.line(x(27), tool, x(31), tool + 2, aqua);
  }
  b.rect(29, 36, 22, 4, teal); b.hline(31, 43, 37, aqua);
}

function chip(b: PixelBuf, x: number, y: number, w: number, h: number) {
  for (let i = 1; i < w; i += 3) b.vline(x + i, y - 2, y + h + 1, '#c1e8d9');
  for (let i = 1; i < h; i += 3) b.hline(x - 2, x + w + 1, y + i, '#c1e8d9');
  b.rect(x, y, w, h, ink); b.rect(x + 2, y + 2, w - 4, h - 4, teal); b.set(x + 1, y + 1, orange);
}
function blueprint(b: PixelBuf) {
  casework(b, 4, -29, 72, 3, 23, porcelain);
  b.rect(7, -25, 66, 19, '#165669');
  for (let i = 0; i < 4; i++) {
    for (const side of [0, 1]) {
      const x = (u: number) => side ? 79 - u : u;
      const y = -22 + i * 4, a = 11 + i * 3, z = 17 + i * 3;
      b.hline(x(a), x(z), y, '#65c2bd'); b.line(x(z), y, x(z + 3), y + 2, '#65c2bd');
      b.hline(x(z + 3), x(34), y + 2, '#65c2bd'); b.rect(x(a), y - 1, 2, 2, aqua);
    }
  }
  chip(b, 32, -21, 16, 11);
  for (const x of [2, 74]) { casework(b, x, -31, 4, 3, 25, M.steelDark); b.rect(x, -27, 4, 4, orange); }
}

function consoleDesk(b: PixelBuf, m: Ramp) {
  for (const x of [6, 51]) casework(b, x, 5, 7, 3, 6, m);
  casework(b, 2, -2, 60, 8, 4, m);
}
function dispatch(b: PixelBuf) {
  consoleDesk(b, navy); b.hline(4, 59, 6, gold);
  casework(b, 21, -13, 25, 2, 12, navy); b.rect(23, -10, 21, 8, '#13374b');
  b.line(24, -4, 31, -8, aqua); b.line(31, -8, 40, -5, gold); b.rect(39, -6, 3, 2, ivory);
  keyboard(b, 22, 1, 21, 'light');
  b.stamp(['..dddddddddd..', '.gggggggggghh.', 'gggd......dhhh', 'ddd........ddd'], 5, -3, { d: ink, g: gold, h: ivory });
  for (let i = 0; i < 3; i++) { b.vline(49 + i * 4, -1, 4, ink); b.rect(48 + i * 4, 2 - i, 3, 1, gold); }
}
function watchDesk(b: PixelBuf) {
  consoleDesk(b, black);
  for (const [x, y, n] of [[6, -12, 0], [22, -14, 4]]) {
    casework(b, x, y, 16, 2, 12, black); feed(b, x + 2, y + 3, n);
  }
  for (let i = 0; i < 6; i++) { b.rect(8 + i * 4, 2, 3, 2, ink); b.set(8 + i * 4, 2, green); }
  b.ellipse(50, 2, 7, 3, ink); b.ellipse(50, 1, 5, 2, '#7a9592');
  b.line(50, 0, 53, -6, ink, 2); b.ellipse(54, -7, 3, 3, '#43835d'); b.rect(52, -9, 2, 2, green);
}
function solderDesk(b: PixelBuf) {
  consoleDesk(b, porcelain); b.rect(22, -3, 20, 9, '#408d86'); chip(b, 27, -3, 9, 6);
  b.ellipse(12, 1, 6, 3, ink); b.rect(7, -6, 10, 7, '#95a7af');
  for (const y of [-7, -4, -1]) b.ellipse(12, y, 6, 2, y === -4 ? porcelain.hi : teal);
  b.ellipse(12, -7, 2, 1, ink); b.line(16, -1, 26, 1, '#f6e1b7');
  casework(b, 45, -13, 13, 3, 12, M.steelDark); b.rect(47, -9, 9, 5, ink); b.hline(48, 53, -7, aqua);
  b.line(55, -2, 58, 1, ink); b.line(58, 1, 54, 4, ink); b.hline(45, 54, 4, ink);
  b.line(46, 3, 41, -2, orange, 3); b.line(41, -2, 36, -4, ink); b.set(36, -4, ivory);
}

export function operations(kind: 'dept_station' | 'dept_wall' | 'dept_console', variant: string): BufFurniture {
  const station = kind === 'dept_station', wall = kind === 'dept_wall';
  const base = wall ? wallSheet(5) : station ? floorSheet(5, 3, 16) : floorSheet(4, 1, 16);
  const b = base.buf;
  const draw = variant === 'security' ? (wall ? securityWall : station ? cctvStation : watchDesk)
    : variant === 'robotics' ? (wall ? blueprint : station ? assembly : solderDesk)
    : (wall ? commandWall : station ? projection : dispatch);
  draw(b); b.outline();
  if (!wall) b.shadow(station ? 40 : 32, station ? 42 : 13, station ? 35 : 29, station ? 5 : 3);
  return { base };
}
