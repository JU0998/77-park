import { expect, it } from 'vitest';
import { DEPARTMENTS } from '../../../../shared/hermes-departments';
import { renderFurniture } from './index';

it('keeps the game level preview separate from the live code screen', () => {
  const { base } = renderFurniture('desk', 'game', 0, 1);
  const screen = base.rects?.screen;
  if (!screen) throw new Error('Missing live code screen');
  expect(screen.w).toBeLessThan(16);
  expect(screen.x + screen.w).toBeLessThanOrEqual(base.ax);
  expect(base.rects?.screen2).toBeUndefined();
});

it('each real workstation has distinct front and rear art and keeps its live screen', () => {
  for (const kind of ['desk', 'desk_back'] as const) {
    const images = DEPARTMENTS.map(d => {
      const { base } = renderFurniture(kind, d, 0, 1);
      if (kind === 'desk') expect(base.rects?.screen).toBeDefined();
      return Array.from(base.buf.data).join(',');
    });
    expect(new Set(images).size).toBe(DEPARTMENTS.length);
  }
});
