import type { Department } from '../../../../shared/hermes-departments';
import { floorSheet, rectAt, type BufFurniture } from '../core/sprite';

const finish: Record<Department, [string,string,string]> = {
  command: ['#435674','#253452','#ffc660'], security: ['#344754','#1a2834','#5bfcca'],
  archive: ['#dc9d62','#87553d','#f8ddae'], robotics: ['#beced4','#536477','#ff9146'],
  bionics: ['#e9e4fb','#7778ae','#abffe8'], voice: ['#476086','#293453','#68d4ff'], music: ['#674165','#332941','#ff8ec6'],
  game: ['#544071','#302441','#56efd1'],
};

/** Keep the 2×1 desk contract and the existing animated screen/seat anchors. */
export function workstation(d: Department, back: boolean, seed: number): BufFurniture {
  const base = floorSheet(2, 1, 18);
  const b = base.buf;
  const [top, trim, neon] = finish[d];
  const ink = '#1b2537', white = '#f4f8ef';
  b.rect(2, 1, 28, 13, trim);
  b.clearRect(9, 9, 14, 6);
  b.rect(1, -4, 30, 11, top);
  b.hline(2,29,-4,white);
  b.hline(1,30,7,ink);
  b.hline(3,28,6,neon);
  for (const x of [3,24]) {
    b.rect(x,9,5,4,ink);
    b.hline(x + 1,x + 3,10,neon);
  }
  function display(x: number, w: number, y: number, live = true) {
    b.rect(x + Math.floor(w / 2) - 1, -4, 3, 6, trim);
    b.rect(x, y, w, 10, ink);
    b.rect(x + 1,y + 1,w - 2,8,back ? trim : '#173b56');
    if (back) {
      b.hline(x+2,x+w-3,y+2,top);
      b.hline(x+3,x+w-4,y+6,neon);
    } else if (live) {
      if (d !== 'game') for (let i=0;i<w-4;i+=2) b.vline(x+2+i,y+7-(i+seed)%5,y+7,neon);
      base.rects = { ...base.rects, [base.rects ? 'screen2' : 'screen']: rectAt(base,x+1,y+1,w-2,8) };
    }
  }
  const y = back ? -7 : -13;
  if (d === 'security') { display(2,14,y); display(16,14,y); }
  else if (d === 'game') { display(1,15,y); display(17,14,y,false); }
  else display(d === 'command' ? 3 : 7, d === 'command' ? 26 : 18, y);
  if (!back && d !== 'game') {
    b.rect(8,1,16,4,ink);
    for(let i=9;i<24;i+=2) b.rect(i,2,1,2,white);
  }
  switch (d) {
    case 'game': {
      const pal = { c: neon, p: '#ff65ad', y: '#ffd069', v: top, k: ink, w: white };
      if (back) {
        b.stamp(['...y...', '...c...', '.ccccc.', 'cckckcc', '.ccccc.', '..p.p..'], 20,y+1,pal);
      } else {
        b.stamp(['ppp.ccccc', '', '..yyy.cc', '', '..cc.pppp', '', 'ww'], 3,y+2,pal);
        b.stamp([
          '.........yy.',
          '.....p...y..',
          '....wp...y..',
          '.....pp.cccc',
          '........vvvv',
          '....ccc...vv',
          'ccc.vvv.....',
          'vvv..v......',
        ], 18,y+1,pal);
        b.rect(4,1,16,5,ink);
        b.stamp(['c.c.c.p.p.y.y.', '.c.c.p.p.y.y.y', '....cccccc....'], 5,2,pal);
        b.stamp(['.kkkkk.', 'kkckkpk', 'kccckyk', 'kk...kk'], 23,1,pal);
      }
      break;
    }
    case 'music':
      b.rect(4,1,24,5,white);
      for(const x of [6,9,15,18,21,27]) b.rect(x,1,2,3,ink);
      break;
    case 'voice':
      b.rect(3,-8,2,12,ink); b.rect(2,-10,4,7,trim); b.rect(3,-9,2,4,neon);
      b.rect(26,-6,4,10,ink); b.ellipse(28,0,1,2,neon); break;
    case 'archive':
      for (let i=0;i<3;i++) { b.rect(21+i,1-i*2,7,5,white); b.hline(22+i,26+i,4-i*2,'#ac9877'); }
      b.rect(2,-3,4,7,'#496855'); b.rect(3,-6,2,4,'#d75b37'); break;
    case 'robotics':
      b.rect(22,-1,8,6,'#166251'); b.rect(24,0,4,4,ink);
      for (const x of [2,5,8]) b.line(x,5,x+2,2,'#e67728'); break;
    case 'bionics':
      for (const x of [2,5,26]) { b.rect(x,-6,2,9,white); b.rect(x,-3,2,5,x===2 ? '#e384cc' : '#30c7cd'); }
      b.hline(1,8,2,trim); break;
    case 'command':
      b.rect(2,0,5,5,ink); b.ellipse(4,2,2,2,neon); b.ellipse(4,2,1,1,trim);
      for (const x of [25,28]) b.rect(x,1,2,3,x===25 ? '#f96644' : neon); break;
    case 'security':
      b.rect(25,-2,2,7,ink); b.ellipse(26,-2,2,2,'#e55a4d'); break;
  }
  b.outline();
  b.shadow(16,14,16,2);
  return { base };
}
