import { expect, it } from 'vitest';
import { demoReplay } from './demo-replay';
import { dayKey } from '../../../shared/timeline';

it('replays a bounded fictional shift even just after midnight', () => {
  const now = new Date(2026, 4, 1, 0, 1).getTime();
  const replay = demoReplay(now);
  expect(replay.day).toBe(dayKey(replay.from));
  expect(replay.day).toBe(dayKey(replay.to));
  expect(replay.to).toBeLessThanOrEqual(now);
  expect(replay.hasDemo).toBe(true);
  expect(replay.hasReal).toBe(false);
  replay.moveTo(replay.from);
  expect(replay.snapshot(replay.from, { includeDemo: true }).agents.length).toBeGreaterThan(0);
  expect(replay.records.length).toBeGreaterThan(1);
});
