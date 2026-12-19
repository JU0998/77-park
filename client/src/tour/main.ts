import './locale';
import * as art from '../art';
import { WORDMARK } from '../ui/icons';
import { DEFAULT_WORLD_OPTIONS, type WorldOptions } from '../world/api';
import { Camera } from '../world/camera';
import { TILE } from '../world/constants';
import { Overlay } from '../world/render/overlay';
import { Renderer } from '../world/render/renderer';
import { Sim } from '../world/sim/sim';
import { scene, team } from './scene';

const canvas = document.querySelector('canvas')!;
const heading = document.querySelector('h1')!;
const status = document.querySelector('output')!;
const pause = document.querySelector<HTMLButtonElement>('#pause')!;
const nav = document.querySelector('nav')!;
document.querySelector('#brand')!.innerHTML = WORDMARK;
const options: WorldOptions = { ...DEFAULT_WORLD_OPTIONS, showNames: false, bubbles: 'none',
  liveliness: 'calm', theme: 'none', daylight: 'day' };
const camera = new Camera();
const selection = { agent: null, room: null, hover: null };
const labels = [...team.map(t => t[0]), '会议室', '睡眠舱'];
const number = (i: number) => String(i + 1).padStart(2, '0');
let current = 0;
let paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
let now = Date.now(), turn = 0, nextTurn = 0;
let sim: Sim, renderer: Renderer, overlay: Overlay;

function draw(dt: number) {
  renderer.frame(now, dt, options, selection);
  overlay.draw(now, options, selection);
}

function speak() {
  const s = scene('meeting', now, turn++);
  sim.applySnapshot(s, now);
  const line = s.meeting!.speakers[0];
  status.textContent = `${line.name}：${line.text}`;
  // Slow frames cap physics time, but dialogue follows the browser clock.
  nextTurn = performance.now() + 4000;
}

function select(index: number) {
  current = index;
  buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === index)));
  document.querySelector('#number')!.textContent = `${number(index)} / ${labels.length}`;
  heading.textContent = labels[index];
  canvas.setAttribute('aria-label', labels[index]);
  const mode = index === team.length ? 'meeting' : index > team.length ? 'dorm' : 'work';
  const snap = scene(mode, now);
  // A fresh simulation keeps the tour deterministic even when jumping straight to rest.
  sim = new Sim(art, () => options, null);
  sim.applySnapshot(snap, now);
  renderer = new Renderer(canvas, art, sim, camera);
  overlay = new Overlay(renderer.ctx, sim, renderer, camera);
  const rect = mode === 'work' ? sim.rooms.get(snap.rooms[index].id)!.layout.rect
    : sim.building.core.find(a => a.kind === mode)!.rect;
  camera.setView(canvas.width, canvas.height, 1);
  camera.zoom = 3;
  camera.x = (rect.x + rect.w / 2) * TILE;
  camera.y = (rect.y + rect.h / 2) * TILE;
  // Pre-roll walking in simulated time, never bypassing the real bed reservation logic.
  const steps = mode === 'dorm' ? 60 * 30 : 15;
  for (let i = 0; i < steps; i++) sim.update(1 / 30, now += 1000 / 30);
  if (mode === 'meeting') {
    turn = 0;
    speak();
  } else if (mode === 'dorm') {
    const count = snap.agents.filter(a => sim.podSleepMs(a.id) !== null).length;
    status.textContent = `${count} 位智能体正在睡觉 · 选择办公室查看工作场景`;
  } else {
    const [, name, task] = team[index];
    status.textContent = `${name} · ${task}`;
  }
  renderer.sync('none');
  draw(0);
}

const buttons = labels.map((label, i) => {
  const button = document.createElement('button');
  const n = document.createElement('small');
  n.textContent = number(i);
  n.setAttribute('aria-hidden', 'true');
  button.setAttribute('aria-label', label);
  button.append(n, label);
  button.onclick = () => select(i);
  nav.append(button);
  return button;
});
document.addEventListener('keydown', e => {
  if (e.altKey || e.metaKey || e.ctrlKey || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  e.preventDefault();
  const i = (current + (e.key === 'ArrowLeft' ? -1 : 1) + labels.length) % labels.length;
  select(i);
  buttons[i].focus({ preventScroll: true });
});
let last = 0, frameId = 0;
function animate(time: number) {
  if (paused) return;
  if (time - last >= 1000 / 30) {
    const dt = Math.min((time - last) / 1000, 0.06);
    last = time;
    sim.update(dt, now += dt * 1000);
    if (current === team.length && time >= nextTurn) speak();
    draw(dt);
  }
  frameId = requestAnimationFrame(animate);
}
select(team.length - 1);
pause.textContent = paused ? '继续' : '暂停';
pause.onclick = () => {
  paused = !paused;
  pause.textContent = paused ? '继续' : '暂停';
  if (paused) cancelAnimationFrame(frameId);
  else {
    nextTurn = performance.now() + 4000;
    frameId = requestAnimationFrame(animate);
  }
};
if (!paused) frameId = requestAnimationFrame(animate);
