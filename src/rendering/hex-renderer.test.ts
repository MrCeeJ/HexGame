import { describe, it, expect } from 'vitest';
import {
  HexRenderer,
  axialToPixelFlat,
  getScaleForRow,
  lightenColor,
  darkenColor,
  TERRAIN_COLORS,
} from './hex-renderer';

describe('axialToPixelFlat', () => {
  it('returns origin for (0,0)', () => {
    const result = axialToPixelFlat(0, 0, 40);
    expect(result.x).toBe(0);
    expect(result.y).toBe(0);
  });

  it('produces positive x for positive q', () => {
    const result = axialToPixelFlat(1, 0, 40);
    expect(result.x).toBeGreaterThan(0);
  });

  it('produces positive y for positive r', () => {
    const result = axialToPixelFlat(0, 1, 40);
    expect(result.y).toBeGreaterThan(0);
  });

  it('scales linearly with hex size', () => {
    const a = axialToPixelFlat(2, 3, 20);
    const b = axialToPixelFlat(2, 3, 40);
    expect(b.x).toBeCloseTo(a.x * 2, 5);
    expect(b.y).toBeCloseTo(a.y * 2, 5);
  });
});

describe('getScaleForRow', () => {
  it('returns bottomScale when flatY equals maxFlatY', () => {
    const scale = getScaleForRow(100, 0, 100, 0.7, 1.0);
    expect(scale).toBeCloseTo(1.0);
  });

  it('returns topScale when flatY equals minFlatY', () => {
    const scale = getScaleForRow(0, 0, 100, 0.7, 1.0);
    expect(scale).toBeCloseTo(0.7);
  });

  it('returns midpoint for middle row', () => {
    const scale = getScaleForRow(50, 0, 100, 0.7, 1.0);
    expect(scale).toBeCloseTo(0.85);
  });

  it('returns bottomScale when min equals max', () => {
    const scale = getScaleForRow(50, 50, 50, 0.7, 1.0);
    expect(scale).toBe(1.0);
  });
});

describe('HexRenderer', () => {
  const mockContainer = {
    removeChildren: () => {},
    addChild: () => {},
  };

  describe('hexToScreen', () => {
    it('maps origin hex to offset position', () => {
      const renderer = new HexRenderer(mockContainer, {
        baseHexSize: 28,
        offsetX: 400,
        offsetY: 320,
        boardSize: 15,
      });
      const result = renderer.hexToScreen({ q: 0, r: 0 });
      // Origin hex flat position is (0, 0), so screen = (0*scale + offsetX, 0*yScale*scale + offsetY)
      expect(result.x).toBe(400);
      expect(result.y).toBe(320);
    });

    it('hexes to the right have larger x', () => {
      const renderer = new HexRenderer(mockContainer, { boardSize: 15 });
      const left = renderer.hexToScreen({ q: -1, r: 0 });
      const right = renderer.hexToScreen({ q: 1, r: 0 });
      expect(right.x).toBeGreaterThan(left.x);
    });

    it('hexes toward top (negative r) have smaller y', () => {
      const renderer = new HexRenderer(mockContainer, { boardSize: 15 });
      const top = renderer.hexToScreen({ q: 0, r: -3 });
      const bottom = renderer.hexToScreen({ q: 0, r: 3 });
      expect(top.y).toBeLessThan(bottom.y);
    });

    it('bottom hexes appear larger (more spread) than top hexes', () => {
      const renderer = new HexRenderer(mockContainer, { boardSize: 15 });
      // Compare x-spacing at bottom vs top for same q-offset
      const bottomLeft = renderer.hexToScreen({ q: -1, r: 5 });
      const bottomRight = renderer.hexToScreen({ q: 1, r: 5 });
      const topLeft = renderer.hexToScreen({ q: -1, r: -5 });
      const topRight = renderer.hexToScreen({ q: 1, r: -5 });

      const bottomSpacing = bottomRight.x - bottomLeft.x;
      const topSpacing = topRight.x - topLeft.x;

      expect(bottomSpacing).toBeGreaterThan(topSpacing);
    });
  });

  describe('screenToHex', () => {
    it('returns (0,0) for the offset position', () => {
      const renderer = new HexRenderer(mockContainer, {
        offsetX: 400,
        offsetY: 320,
        boardSize: 15,
      });
      const result = renderer.screenToHex(400, 320);
      expect(result.q).toBe(0);
      expect(result.r).toBe(0);
    });

    it('is inverse of hexToScreen for valid hex coordinates', () => {
      const renderer = new HexRenderer(mockContainer, { boardSize: 15 });
      const testCoords = [
        { q: 0, r: 0 },
        { q: 1, r: -1 },
        { q: -2, r: 1 },
        { q: 3, r: -2 },
        { q: -1, r: 3 },
      ];

      for (const coord of testCoords) {
        const screen = renderer.hexToScreen(coord);
        const result = renderer.screenToHex(screen.x, screen.y);
        expect(result.q).toBe(coord.q);
        expect(result.r).toBe(coord.r);
      }
    });

    it('snaps to nearest hex for off-center clicks', () => {
      const renderer = new HexRenderer(mockContainer, { boardSize: 15 });
      const center = renderer.hexToScreen({ q: 2, r: -1 });
      // Offset by a small amount - should still snap to same hex
      const result = renderer.screenToHex(center.x + 5, center.y + 3);
      expect(result.q).toBe(2);
      expect(result.r).toBe(-1);
    });
  });

  describe('getHexSizeAt', () => {
    it('returns larger size for bottom hexes', () => {
      const renderer = new HexRenderer(mockContainer, { boardSize: 15 });
      const bottomSize = renderer.getHexSizeAt({ q: 0, r: 6 });
      const topSize = renderer.getHexSizeAt({ q: 0, r: -6 });
      expect(bottomSize).toBeGreaterThan(topSize);
    });

    it('returns base size times scale factor', () => {
      const renderer = new HexRenderer(mockContainer, {
        baseHexSize: 28,
        boardSize: 15,
        topScale: 0.7,
        bottomScale: 1.0,
      });
      const centerSize = renderer.getHexSizeAt({ q: 0, r: 0 });
      // Center should be between 28*0.7 and 28*1.0
      expect(centerSize).toBeGreaterThanOrEqual(19.6);
      expect(centerSize).toBeLessThanOrEqual(28);
    });
  });
});

describe('lightenColor', () => {
  it('does not exceed 255 per channel', () => {
    const result = lightenColor(0xffffff, 0.5);
    const r = (result >> 16) & 0xff;
    const g = (result >> 8) & 0xff;
    const b = result & 0xff;
    expect(r).toBeLessThanOrEqual(255);
    expect(g).toBeLessThanOrEqual(255);
    expect(b).toBeLessThanOrEqual(255);
  });

  it('increases channel values', () => {
    const original = 0x4a8f4a; // grass color
    const lightened = lightenColor(original, 0.15);
    const origR = (original >> 16) & 0xff;
    const newR = (lightened >> 16) & 0xff;
    expect(newR).toBeGreaterThan(origR);
  });
});

describe('darkenColor', () => {
  it('does not go below 0 per channel', () => {
    const result = darkenColor(0x000000, 0.5);
    const r = (result >> 16) & 0xff;
    const g = (result >> 8) & 0xff;
    const b = result & 0xff;
    expect(r).toBeGreaterThanOrEqual(0);
    expect(g).toBeGreaterThanOrEqual(0);
    expect(b).toBeGreaterThanOrEqual(0);
  });

  it('decreases channel values', () => {
    const original = 0x4a8f4a;
    const darkened = darkenColor(original, 0.15);
    const origR = (original >> 16) & 0xff;
    const newR = (darkened >> 16) & 0xff;
    expect(newR).toBeLessThan(origR);
  });
});

describe('TERRAIN_COLORS', () => {
  it('has a color for every terrain type', () => {
    const terrainTypes: string[] = [
      'grass',
      'food',
      'trees',
      'stone',
      'iron',
      'gold-vein',
      'mana-crystal',
    ];
    for (const terrain of terrainTypes) {
      expect(TERRAIN_COLORS[terrain as keyof typeof TERRAIN_COLORS]).toBeDefined();
      expect(typeof TERRAIN_COLORS[terrain as keyof typeof TERRAIN_COLORS]).toBe('number');
    }
  });

  it('has distinct colors for each terrain type', () => {
    const values = Object.values(TERRAIN_COLORS);
    const unique = new Set(values);
    expect(unique.size).toBe(values.length);
  });
});
