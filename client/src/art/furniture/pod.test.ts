import { expect, it } from 'vitest';
import { FURNITURE } from '../api';
import { renderFurniture } from './index';

it('reserves one 3×2 pod with a clear face behind the glass and a raised front lip', () => {
  expect(FURNITURE.sleep_pod).toMatchObject({ footprint: { w: 3, h: 2 }, blocks: true });
  const { base, front } = renderFurniture('sleep_pod');
  expect(base.buf.countOpaque()).toBeGreaterThan(700);
  expect(front).toBeDefined();
  expect(front!.buf.alpha(front!.ax, front!.ay - 18)).toBeLessThan(80);
  expect(front!.buf.alpha(front!.ax, front!.ay - 3)).toBe(255);
});
