import { arcade } from './arcade';
import { ramp, type Ramp } from '../core/color';
import type { PixelBuf } from '../core/pixbuf';
import { floorSheet, wallSheet, type BufFurniture } from '../core/sprite';
import { M, book, contact, frontFace, glass, papers, topFace, woodGrain } from './kit';

type Kind = 'dept_station' | 'dept_wall' | 'dept_console';
const honey = ramp('#b17c40'), pine = ramp('#396256'), lake = ramp('#31576d');
const berry = ramp('#963c67'), lilac = ramp('#9993bf');
const ink = '#222637', ivory = '#fff2cc', gold = '#efc86e', ice = '#98fff2', pink = '#ff77ac';

function block(b: PixelBuf, x: number, y: number, w: number, depth: number, face: number, m: Ramp) {
  topFace(b, x, y, w, depth, m);
  frontFace(b, x, y + depth, w, face, m);
}

function scroll(b: PixelBuf, x: number, y: number) {
  b.rect(x, y, 12, 5, '#cfa875');
  b.rect(x, y + 1, 12, 2, ivory);
  b.rect(x + 5, y, 2, 5, '#af6149');
  b.ellipse(x + 12, y + 2.5, 2, 2.6, gold);
  b.set(x + 12, y + 2, '#805331');
}

function archive(b: PixelBuf, kind: Kind) {
  if (kind === 'dept_wall') {
    for (const y of [-29, -16]) {
      for (let i = 0; i < 14; i++) {
        const x = 4 + 5 * i, h = 6 + (i * 7 + y + 30) % 5;
        book(b, x, y + 10 - h, 4, h, [pine.base, '#a46943', '#d7a951', '#597468'][i % 4]);
        b.rect(x + 1, y + 6, 2, 2, ivory);
      }
      block(b, 2, y + 10, 76, 2, 2, honey);
    }
    return;
  }
  if (kind === 'dept_console') {
    for (const x of [5, 54]) block(b, x, 5, 5, 3, 6, honey);
    block(b, 2, -2, 60, 8, 4, honey);
    woodGrain(b, 3, -2, 58, 7, honey, 6);
    papers(b, 43, -2, 12, 5);
    block(b, 8, -5, 28, 8, 3, pine);
    b.rect(14, -14, 17, 10, ivory);
    for (let i = 0; i < 3; i++) b.rect(16, -12 + i * 2, 10 - i * 2, 1, '#9e987f');
    b.rect(8, -6, 27, 2, ink);
    for (let i = 0; i < 7; i++) for (let j = 0; j < 2; j++) b.rect(10 + i * 3 + j, -2 + j * 2, 2, 1, ivory);
    b.rect(16, 3, 11, 1, gold);
    scroll(b, 44, -7);
    return;
  }
  block(b, 2, -4, 48, 5, 43, honey);
  block(b, 51, 13, 27, 7, 24, pine);
  const digits = [['.x.', 'xx.', '.x.', 'xxx'], ['xxx', '..x', 'xx.', 'xxx'], ['xxx', '.xx', '..x', 'xxx'], ['x.x', 'xxx', '..x', '..x']];
  for (let j = 0; j < 4; j++) for (let i = 0; i < 3; i++) {
    const x = 5 + i * 15, y = 3 + j * 10;
    frontFace(b, x, y, 13, 9, (i + j) % 3 ? honey : pine);
    b.hline(x, x + 11, y, '#d6ab68');
    b.rect(x + 1, y + 2, 5, 5, '#e4c68c');
    b.stamp(digits[(i + j) % 4], x + 2, y + 2, { x: '#654a3d' });
    b.rect(x + 8, y + 4, 4, 2, '#654a3d');
    b.rect(x + 8, y + 4, 3, 1, gold);
  }
  for (const y of [22, 32]) {
    b.rect(54, y, 21, 9, '#303f3b');
    scroll(b, 56, y + 2);
  }
  papers(b, 54, 12, 16, 5);
  scroll(b, 60, 8);
  scroll(b, 6, -8);
  b.rect(33, -10, 2, 8, gold);
  b.ellipse(34, -3, 5, 1.5, '#846034');
  b.ellipse(34, -11, 9, 3.5, pine.base);
  b.hline(27, 40, -10, '#ffe2a1');
}

function faders(b: PixelBuf, x: number, y: number, count: number, accent: string) {
  for (let i = 0; i < count; i++) {
    const xx = x + i * 4;
    b.rect(xx, y, 2, 2, i % 3 ? accent : ivory);
    b.vline(xx + 1, y + 4, y + 10, ink);
    b.rect(xx, y + 4 + i * 3 % 6, 3, 2, '#c8d2d7');
  }
}

function voice(b: PixelBuf, kind: Kind) {
  if (kind === 'dept_wall') {
    block(b, 2, -26, 76, 3, 20, lake);
    block(b, 11, -30, 58, 3, 24, lake);
    b.rect(14, -26, 52, 20, '#163448');
    for (let x = 16; x < 65; x += 2) {
      const h = 1 + Math.round(7 * Math.abs(Math.sin(x * 0.21) * Math.sin(x * 0.58)));
      b.vline(x, -16 - h, -16 + h, ice);
      b.set(x, -25, '#487383');
    }
    for (const x of [5, 72]) for (let y = -20; y < -6; y += 3) b.rect(x, y, 3, 1, '#80a7b4');
    return;
  }
  if (kind === 'dept_console') {
    block(b, 2, -5, 60, 14, 5, lake);
    for (const x of [5, 47]) {
      block(b, x, -13, 12, 2, 10, M.graphite);
      b.rect(x + 2, -9, 8, 5, '#c8e8c9');
      b.line(x + 5, -5, x + 8, -8, '#965a46');
    }
    faders(b, 18, -5, 7, ice);
    for (const x of [9, 54]) b.ellipse(x, 4, 3, 2.5, ink);
    return;
  }
  block(b, 3, 30, 74, 10, 5, lake);
  block(b, 5, -13, 70, 4, 40, lake);
  b.rect(8, -8, 64, 36, '#123748');
  glass(b, 20, -8, 38, 34, { alpha: 0.08, period: 20 });
  for (const start of [8, 60]) for (let x = start; x < start + 12; x += 4) {
    b.rect(x, -8, 3, 36, '#253846');
    for (let y = -7; y < 26; y += 5) b.line(x, y + 2, x + 2, y, '#47606d', 2);
  }
  b.ellipse(34, 35, 11, 3, ink);
  b.rect(33, 13, 3, 22, '#8aa9b1');
  b.rect(28, 12, 13, 3, lake.hi);
  for (const x of [27, 40]) b.rect(x, 3, 2, 11, '#98c6c4');
  b.ellipse(34.5, -1, 5.5, 5, '#dde5d8');
  b.rect(29, -1, 11, 9, '#bacac6');
  for (let y = -2; y < 5; y += 2) b.rect(30, y, 9, 1, '#576e75');
  b.rect(31, 7, 7, 4, lake.hi);
  b.line(42, 14, 48, 10, ink, 2);
  b.ellipse(48, 5, 5, 7, '#9bc8d1');
  b.ellipse(48, 5, 4, 6, '#223646');
  for (let y = 2; y < 9; y += 2) b.rect(46, y, 4, 1, '#365365');
  b.ellipse(60, 33, 8, 7, ink);
  b.ellipse(60, 33, 6, 5, lake.lt);
  for (const x of [52, 64]) block(b, x, 32, 4, 2, 5, M.graphite);
  b.line(61, 39, 69, 40, ink);
}

function speaker(b: PixelBuf, x: number) {
  block(b, x, -8, 17, 5, 35, M.graphite);
  b.rect(x + 2, -1, 13, 31, '#323142');
  for (const [y, r] of [[6, 4], [21, 6]]) {
    b.ellipse(x + 8.5, y, r, r, '#a65a80');
    b.ellipse(x + 8.5, y, r - 1, r - 1, ink);
    b.ellipse(x + 8, y, r / 2, r / 2, '#6f647a');
    b.set(x + 7, y - 1, '#c2b5b7');
  }
}

function music(b: PixelBuf, kind: Kind) {
  if (kind === 'dept_wall') {
    for (let i = 0; i < 3; i++) {
      const x = 2 + i * 26, y = i === 1 ? -30 : -25;
      block(b, x, y, 24, 2, -y - 5, berry);
      b.rect(x + 2, y + 3, 20, -y - 10, '#302137');
      for (let j = 0; j < 6; j++) {
        const h = 2 + (j * 5 + i * 3) % (i === 1 ? 9 : 6);
        for (let k = 0; k < h; k++) b.rect(x + 3 + j * 3, -9 - k * 2, 2, 1, k < 3 ? '#ba6cac' : pink);
        b.rect(x + 3 + j * 3, -11 - h * 2, 2, 1, gold);
      }
    }
    return;
  }
  if (kind === 'dept_console') {
    block(b, 4, -7, 56, 16, 3, berry);
    for (const x of [2, 58]) block(b, x, -9, 4, 17, 6, honey);
    b.rect(8, -5, 16, 11, ink);
    for (let i = 0; i < 8; i++) b.rect(9 + i % 4 * 4, -4 + Math.floor(i / 4) * 5, 3, 4, i % 3 ? pink : gold);
    faders(b, 27, -5, 7, pink);
    b.rect(16, 9, 20, 1, '#db80aa');
    return;
  }
  speaker(b, 2); speaker(b, 61);
  // The guitar leans behind the keys, leaving its waist and neck exposed.
  b.line(34, 16, 45, -9, '#7d513e', 4);
  b.line(36, 16, 47, -9, gold);
  block(b, 45, -14, 5, 3, 5, honey);
  for (const y of [-12, -9]) b.rect(44, y, 8, 1, ivory);
  b.ellipse(32, 16, 6, 6, berry.lt);
  b.ellipse(29, 23, 8, 7, berry.base);
  b.line(28, 23, 36, 9, ivory, 2);
  b.rect(26, 23, 6, 2, ink);
  for (const x of [9, 66]) block(b, x, 36, 5, 3, 6, M.graphite);
  block(b, 5, 24, 70, 13, 4, berry);
  b.rect(8, 26, 8, 3, ink);
  for (let i = 0; i < 5; i++) b.rect(18 + i * 4, 26, 2, 2, gold);
  for (let i = 0; i < 21; i++) {
    const x = 9 + i * 3;
    b.rect(x, 30, 3, 7, '#b4aab2'); b.rect(x, 30, 2, 6, '#fff8e9');
    if (i % 7 !== 2 && i % 7 !== 6) b.rect(x + 2, 30, 2, 4, ink);
  }
}

function bionics(b: PixelBuf, kind: Kind) {
  if (kind === 'dept_wall') {
    block(b, 3, -23, 74, 2, 16, lilac);
    for (const x of [9, 58]) {
      b.rect(x, -18, 12, 9, '#494a70');
      for (let i = 0; i < 3; i++) b.rect(x + 2, -16 + 2 * i, 7 - i * 2, 1, ice);
    }
    b.ellipse(40, -16, 19, 15, lilac.hi);
    b.ellipse(40, -16, 16, 13, '#34445f');
    const hemisphere = ['.....vvv.', '...vvccvv', '..vvvvcvv', '.vvccvvvs', '.vcvvvccs', 'vvvvcvvvs', 'vccvcvvcs', 'vvvccvcvs', '.vvvvvcvs', '.vccvvvvs', '..vvcvccs', '...vvvcvs', '....vvvvs', '......vvs'];
    for (const right of [false, true]) {
      b.stamp(hemisphere, right ? 40 : 31, -23, { v: '#a2a5d2', c: '#626b98', s: ice }, right);
    }
    b.hline(25, 54, -14, 'rgba(120,255,240,0.38)');
    return;
  }
  if (kind === 'dept_console') {
    for (const x of [5, 51]) block(b, x, 5, 8, 3, 6, lilac);
    block(b, 2, -1, 60, 7, 3, M.white);
    for (let i = 0; i < 4; i++) {
      const x = 33 + i * 6, y = -11 + i % 2 * 2;
      b.rect(x, y, 4, 12, '#a5d1d8');
      b.rect(x, y + 5, 4, 6, i % 2 ? '#9585bf' : '#5fb5bf');
      b.rect(x, y + 1, 1, 8, '#edfffb'); b.rect(x - 1, y, 6, 1, lilac.lt);
    }
    b.rect(31, -2, 26, 2, lilac.dk);
    b.ellipse(16, 0, 8, 4, lilac.dk);
    b.ellipse(16, -3, 7, 6, '#a4dbe3');
    b.rect(14, -13, 4, 8, '#a4dbe3'); b.rect(13, -14, 6, 2, lilac.hi);
    b.ellipse(16, -2, 6, 3, '#68b7bb'); b.rect(12, -6, 2, 3, '#effff8');
    return;
  }
  block(b, 2, 32, 76, 7, 6, lilac);
  b.ellipse(32, 32, 22, 6, lilac.dk);
  b.rect(10, -7, 44, 39, '#93bbc9');
  b.rect(13, -7, 38, 39, '#4d778c');
  b.ellipse(32, 31, 19, 4, '#658b9d');
  b.rect(18, -6, 2, 35, '#81a4b6'); b.rect(45, -6, 2, 35, '#81a4b6');
  b.stamp([
    '......ssss......', '.....swwwvs.....', '.....wddddv.....', '.....dccccd.....', '......vwwv......', '.......dd.......',
    '..ssvvwvvwvvss..', '.swvwwwwwwwwvws.', '.wvdsvwccwvsdvw.', '.vvd.svccvs.dvv.', '..dd..wvvw..dd..',
    '.sww..dwwd..wws.', '.wvv..vddv..vvw.', '.vvs.swwwws.svv.', '.dd..vvddvv..dd.', '.dd..wwssww..dd.',
    '.....wvd.dvw....', '.....wvd.dvw....', '.....vvd.dvv....', '.....dcc.ccd....', '.....vvd.dvv....',
    '.....wwd.dww....', '.....wwd.dww....', '.....vvd.dvv....', '....svvd.dvvs...', '....dddd.dddd...',
  ], 24, -2, { s: '#bcb9dd', w: '#f4f4fa', v: '#9393af', d: '#393a57', c: ice });
  b.ellipse(32, -8, 22, 6, lilac.base);
  b.ellipse(32, -10, 20, 4, M.white.lt);
  b.ellipse(32, -10, 12, 2, '#82ccdb');
  b.line(16, 5, 22, -1, '#d3f1f3'); b.line(41, 28, 49, 20, '#b7e4ec');
  b.hline(16, 48, 34, ice);
  block(b, 56, 26, 17, 6, 5, M.white);
  for (const [x0, y0, x1, y1] of [[62, 26, 70, 12], [70, 12, 59, 2], [59, 2, 52, 8]]) {
    b.line(x0, y0, x1, y1, lilac.dk, 4); b.line(x0, y0, x1, y1, M.white.lt, 2);
    b.ellipse(x0 + 1, y0 + 1, 3, 3, lilac.dk); b.set(x0, y0, ice);
  }
  b.line(53, 8, 49, 8, ink); b.line(54, 10, 51, 12, ink);
  b.rect(55, 40, 15, 2, lilac.dk); b.rect(56, 40, 8, 1, ice);
}

export function studios(kind: 'dept_station' | 'dept_wall' | 'dept_console', variant: string): BufFurniture {
  const wall = kind === 'dept_wall', station = kind === 'dept_station';
  const base = wall ? wallSheet(5) : station ? floorSheet(5, 3, 16) : floorSheet(4, 1, 16);
  const paint = variant === 'game' ? arcade : variant === 'bionics' ? bionics : variant === 'music' ? music : variant === 'voice' ? voice : archive;
  paint(base.buf, kind);
  base.buf.outline();
  if (!wall) contact(base.buf, 2, station ? 43 : 12, station ? 76 : 60, station ? 4 : 3);
  return { base };
}
