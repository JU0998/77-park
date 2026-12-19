import type { PixelBuf } from '../core/pixbuf';

const ink = '#15152f', shell = '#393560', rim = '#7269af', snow = '#fff7e9';
const cyan = '#4ef6ed', pink = '#ff589d', sun = '#ffca4a', lavender = '#c2abff';

// The same little antenna bot appears on the marquee and in the level editor.
function bot(b: PixelBuf, x: number, y: number) {
  b.stamp(['...g...', '...w...', '.wwwww.', 'wiiiiiw', 'wiciciw', '.wwwww.', '..p.p..'], x, y,
    { g: sun, w: snow, i: ink, c: cyan, p: pink });
}

function marquee(b: PixelBuf) {
  // Floating controller silhouette, with speed stripes on either side.
  for (let i = 0; i < 3; i++) {
    const y = -18 + i * 4;
    b.rect(2 + i * 4, y, 15 - i * 2, 2, cyan);
    b.rect(63 - i * 2, y, 15 - i * 2, 2, pink);
  }
  b.rect(39, -27, 2, 6, lavender);
  b.rect(38, -30, 4, 4, sun);
  b.rect(22, -22, 36, 14, ink);
  b.rect(24, -24, 32, 2, lavender);
  for (const x of [20, 46]) {
    const c = x === 20 ? cyan : pink;
    b.rect(x, -20, 14, 14, ink);
    b.rect(x + 2, -6, 10, 3, c);
    b.rect(x + 2, -22, 12, 2, c);
    b.rect(x, -20, 2, 14, c);
    b.rect(x + 12, -20, 2, 14, c);
  }
  b.rect(32, -20, 16, 11, ink);
  b.rect(34, -10, 12, 2, lavender);
  b.rect(26, -17, 3, 9, snow); b.rect(23, -14, 9, 3, snow);
  for (const [x, y, c] of [[49,-14,cyan],[52,-17,sun],[55,-14,pink],[52,-11,lavender]] as const) b.rect(x,y,2,2,c);
  b.rect(33, -21, 14, 11, snow);
  b.rect(34, -20, 12, 8, ink);
  for (const x of [36, 42]) b.rect(x, -18, 2, 4, cyan);
  b.hline(38, 41, -11, ink);
}

function cabinet(b: PixelBuf, x: number, racing: boolean) {
  const c = racing ? pink : cyan;
  b.rect(x + 2, -12, 31, 56, ink);
  b.rect(x + 3, -14, 29, 2, rim);
  b.rect(x + 1, -11, 33, 8, c);
  b.rect(x + 3, -10, 29, 6, ink);
  // Machine number and chevrons on the illuminated header.
  for (const dx of [5, 10, 23, 28]) {
    b.line(x+dx,-9,x+dx+2,-7,c); b.line(x+dx+2,-7,x+dx,-5,c);
  }
  b.stamp(racing ? ['###','..#','###','#..','###'] : ['.#.','##.','.#.','.#.','###'], x+16,-9,{'#':snow});
  b.rect(x + 3, -3, 29, 23, shell);
  b.rect(x + 5, -2, 25, 21, ink);
  b.rect(x + 6, 0, 23, 17, racing ? '#5b327d' : '#234b83');
  if (racing) {
    b.ellipse(x+17,6,5,5,sun);
    b.hline(x+12,x+22,6,pink);
    for (let i=0; i<10; i++) {
      b.hline(x+15-i,x+19+i,7+i,ink);
      for (const dx of [15-i,19+i]) b.set(x+dx,7+i,i%3 ? pink : snow);
    }
    b.stamp(['..yyy..','.yiiiy.','yyyyyyy','ryyyyyr','i.....i'], x+14,11,{y:sun,i:ink,r:pink});
  } else {
    for (const [dx,y] of [[8,2],[22,4],[14,6],[25,12],[9,9]]) b.set(x+dx,y,snow);
    bot(b,x+11,3);
    for (const [dx,y] of [[6,12],[20,8]]) {
      b.rect(x+dx,y,9,3,shell); b.hline(x+dx,x+dx+8,y,cyan);
    }
    b.rect(x+23,1,2,3,sun);
  }
  // Projecting control shelf, ball stick, buttons, coin return and lit kick strip.
  b.rect(x,20,35,9,rim); b.rect(x,28,35,2,c);
  b.rect(x+3,21,29,6,shell);
  b.rect(x+6,24,8,2,ink); b.rect(x+9,19,2,6,snow);
  b.ellipse(x+10,19,3,3,'#c42d61'); b.ellipse(x+10,18,2,2,pink); b.set(x+9,17,snow);
  for (let i=0; i<3; i++) b.rect(x+18+i*5,24-i,3,2,[cyan,sun,pink][i]);
  b.rect(x+4,31,27,11,shell);
  b.rect(x+13,32,9,8,ink); b.rect(x+15,34,5,2,sun); b.hline(x+16,x+18,38,rim);
  for (const dx of [5,28]) b.rect(x+dx,31,2,11,c);
  b.hline(x+4,x+30,43,c);
}

function playtest(b: PixelBuf) {
  // Large preview between two near-field speakers. Tile palette on the left.
  b.rect(2,2,60,11,shell); b.rect(2,2,60,6,rim); b.hline(2,61,8,pink);
  b.rect(11,-15,42,19,ink); b.rect(13,-13,38,15,'#285c90');
  b.hline(13,50,-13,cyan); b.rect(13,-12,8,14,shell);
  for (let i=0;i<6;i++) b.rect(14+i%2*3,-11+Math.floor(i/2)*4,2,3,[cyan,pink,sun,lavender,snow,rim][i]);
  for (const [x,y] of [[21,-2],[31,-5],[41,-8]]) {
    b.rect(x,y,9,2,ink); b.hline(x,x+8,y,cyan);
  }
  bot(b,22,-9); b.vline(45,-12,-9,snow); b.rect(46,-12,4,2,pink);
  for (const x of [2,54]) {
    b.rect(x,-8,8,13,ink); b.rect(x+3,-7,2,2,sun);
    b.ellipse(x+4,0,3,3,rim); b.ellipse(x+4,0,2,2,ink); b.set(x+4,0,cyan);
  }
  for (const x of [13,40]) {
    b.stamp(['.www...www.','wwwwwwwwwww','wwiwwwwwpww','wiiiwwwcwww','wwiww.wwwww','www.....www'],x,4,
      {w:snow,i:ink,p:pink,c:cyan});
  }
  b.rect(27,9,10,4,ink); b.hline(29,34,10,cyan);
}

export function arcade(b: PixelBuf, kind: 'dept_station' | 'dept_wall' | 'dept_console') {
  if (kind === 'dept_wall') return marquee(b);
  if (kind === 'dept_console') return playtest(b);
  cabinet(b, 2, false);
  cabinet(b, 43, true);
}
