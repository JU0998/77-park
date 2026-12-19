import { describe, expect, it } from 'vitest';
import { studios } from './studios';

const variants = ['archive', 'voice', 'music', 'bionics', 'game'];
for (const [kind, width, top, foot] of [
  ['dept_station', 80, -16, 48], ['dept_wall', 80, -32, 0], ['dept_console', 64, -16, 16],
] as const) {
  describe(kind, () => {
    it.each(variants)('%s stays centered and inside its mount', variant => {
      const { ax, ay, buf } = studios(kind, variant).base;
      expect([ax - buf.ox, ay - buf.oy]).toEqual([width / 2, foot]);
      const box = buf.bounds()!;
      expect(box.x).toBeGreaterThanOrEqual(buf.ox);
      expect(box.x + box.w).toBeLessThanOrEqual(buf.ox + width);
      expect(Math.abs(box.x + box.w / 2 - ax)).toBeLessThanOrEqual(0.5);
      expect(box.y - buf.oy).toBeGreaterThanOrEqual(top);
      expect(box.y + box.h).toBeLessThanOrEqual(ay);
      expect(box.w).toBeGreaterThan(width * 0.8);
      expect(box.h).toBeGreaterThan((foot - top) * 0.7);
    });
    it('has distinct shapes, not just recolors', () => {
      const masks = variants.map(v => studios(kind, v).base.buf.data.filter((_, i) => i % 4 === 3));
      for (const [i, mask] of masks.entries()) for (const other of masks.slice(i + 1)) {
        expect(mask.filter((alpha, k) => (alpha > 128) !== (other[k] > 128)).length).toBeGreaterThan(width);
      }
    });
  });
}
