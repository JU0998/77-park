import { describe, expect, it } from 'vitest';
import { operations } from './operations';

const departments = ['command', 'security', 'robotics'];
const sheets = [
  ['dept_station', 80, -16, 48],
  ['dept_wall', 80, -32, 0],
  ['dept_console', 64, -16, 16],
] as const;

for (const [kind, width, top, bottom] of sheets) {
  describe(kind, () => {
    it.each(departments)('%s respeita a âncora e a área visível', variant => {
      const { buf, ax, ay } = operations(kind, variant).base;
      expect([ax - buf.ox, ay - buf.oy]).toEqual([width / 2, bottom]);
      const box = buf.bounds()!;
      expect(box.x).toBeGreaterThanOrEqual(buf.ox);
      expect(box.x + box.w).toBeLessThanOrEqual(buf.ox + width);
      expect(Math.abs(box.x + box.w / 2 - ax)).toBeLessThanOrEqual(1);
      expect(box.y).toBeGreaterThanOrEqual(buf.oy + top);
      expect(box.y + box.h).toBeLessThanOrEqual(ay);
      expect(box.w).toBeGreaterThan(width * 0.8);
      expect(box.h).toBeGreaterThan((bottom - top) * 0.7);
    });
    it('distingue departamentos pela silhueta, não só pela cor', () => {
      const masks = departments.map(v => operations(kind, v).base.buf.data.filter((_, i) => i % 4 === 3).map(a => Number(a >= 160)));
      for (const [i, mask] of masks.entries()) {
        for (const other of masks.slice(i + 1)) expect(mask.filter((a, k) => a !== other[k]).length).toBeGreaterThan(width);
      }
    });
  });
}
