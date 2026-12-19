import { DemoSimulator } from '../../../shared/demo/simulator';
import { compactSnapshot, dayKey, dayStart, keyframeOf } from '../../../shared/timeline';
import { TimelineReplay } from './timeline';

// A separate simulated shift, never the visitor's messages or the live server timeline.
export function demoReplay(now = Date.now()): TimelineReplay {
  const duration = 30 * 60_000;
  const midnight = dayStart(dayKey(now));
  const end = now - midnight >= duration ? now : midnight - 1;
  const start = end - duration;
  const sim = new DemoSimulator({ seed: 77, sessions: 6, idPrefix: 'demo:' }, start);
  const records = [];
  for (let at = start; at <= end; at += 1_000) {
    sim.tick(at);
    if ((at - start) % 10_000 === 0) records.push(keyframeOf(compactSnapshot(sim.snapshot(at)), at, 10_000));
  }
  return new TimelineReplay(dayKey(end), records);
}
