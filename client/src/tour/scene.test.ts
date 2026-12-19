import { expect, it } from 'vitest';
import { departmentFor, DEPARTMENTS } from '../../../shared/hermes-departments';
import { scene } from './scene';

it('uses every department exactly once and only simulated agents', () => {
  const s = scene('work', Date.now());
  expect(s.meta.demo).toBe(true);
  expect(s.rooms.map(r => departmentFor(r.id))).toEqual(DEPARTMENTS);
  expect(s.agents.map(a => a.roomId)).toEqual(s.rooms.map(r => r.id));
  expect(s.agents.every(a => a.status === 'working')).toBe(true);
});
it('rotates speakers in a simulated meeting; the rest scene has no active meeting', () => {
  const now = 180000;
  const m = scene('meeting', now, 1).meeting;
  expect(m?.status).toBe('discussing');
  expect(m?.participants).toHaveLength(8);
  expect(m?.speakers[0].profile).toBe(m?.participants[1].profile);
  const rest = scene('dorm', now);
  expect(rest.meeting).toBeUndefined();
  expect(rest.agents.every(a => a.status === 'idle' && now - a.statusSince >= 120000)).toBe(true);
});
