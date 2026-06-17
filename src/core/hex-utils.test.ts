import { describe, it, expect } from 'vitest';
import {
  hexDistance,
  hexNeighbors,
  hexRing,
  hexesWithinRadius,
  coordToKey,
  keyToCoord,
} from './hex-utils';

describe('hex-utils', () => {
  describe('hexDistance', () => {
    it('should return 0 for same coordinate', () => {
      expect(hexDistance({ q: 0, r: 0 }, { q: 0, r: 0 })).toBe(0);
      expect(hexDistance({ q: 3, r: -2 }, { q: 3, r: -2 })).toBe(0);
    });

    it('should return 1 for adjacent coordinates', () => {
      const center = { q: 0, r: 0 };
      expect(hexDistance(center, { q: 1, r: 0 })).toBe(1);
      expect(hexDistance(center, { q: -1, r: 0 })).toBe(1);
      expect(hexDistance(center, { q: 0, r: 1 })).toBe(1);
      expect(hexDistance(center, { q: 0, r: -1 })).toBe(1);
      expect(hexDistance(center, { q: 1, r: -1 })).toBe(1);
      expect(hexDistance(center, { q: -1, r: 1 })).toBe(1);
    });

    it('should be symmetric', () => {
      const a = { q: 2, r: -3 };
      const b = { q: -1, r: 4 };
      expect(hexDistance(a, b)).toBe(hexDistance(b, a));
    });

    it('should compute correct distance for non-trivial coords', () => {
      // dq=3, dr=3, dq+dr=6 → max(3, 3, 6) = 6
      expect(hexDistance({ q: 0, r: 0 }, { q: 3, r: 3 })).toBe(6);
      // dq=2, dr=1, dq+dr=3 → max(2, 1, 3) = 3
      expect(hexDistance({ q: 0, r: 0 }, { q: 2, r: 1 })).toBe(3);
      // dq=2, dr=-2, dq+dr=0 → max(2, 2, 0) = 2
      expect(hexDistance({ q: 0, r: 0 }, { q: 2, r: -2 })).toBe(2);
    });
  });

  describe('hexNeighbors', () => {
    it('should return exactly 6 neighbors', () => {
      expect(hexNeighbors({ q: 0, r: 0 })).toHaveLength(6);
    });

    it('should return all neighbors at distance 1', () => {
      const center = { q: 3, r: -2 };
      const neighbors = hexNeighbors(center);
      for (const n of neighbors) {
        expect(hexDistance(center, n)).toBe(1);
      }
    });

    it('should return the correct neighbor set for origin', () => {
      const neighbors = hexNeighbors({ q: 0, r: 0 });
      const expected = [
        { q: 1, r: 0 },
        { q: -1, r: 0 },
        { q: 0, r: 1 },
        { q: 0, r: -1 },
        { q: 1, r: -1 },
        { q: -1, r: 1 },
      ];
      expect(neighbors).toEqual(expect.arrayContaining(expected));
      expect(expected).toEqual(expect.arrayContaining(neighbors));
    });
  });

  describe('hexRing', () => {
    it('should return center for radius 0', () => {
      const ring = hexRing({ q: 2, r: 3 }, 0);
      expect(ring).toEqual([{ q: 2, r: 3 }]);
    });

    it('should return 6 hexes for radius 1', () => {
      expect(hexRing({ q: 0, r: 0 }, 1)).toHaveLength(6);
    });

    it('should return 6*radius hexes for radius > 0', () => {
      expect(hexRing({ q: 0, r: 0 }, 2)).toHaveLength(12);
      expect(hexRing({ q: 0, r: 0 }, 3)).toHaveLength(18);
      expect(hexRing({ q: 1, r: -1 }, 4)).toHaveLength(24);
    });

    it('should have all hexes at exactly the given distance from center', () => {
      const center = { q: 1, r: 1 };
      for (const radius of [1, 2, 3]) {
        const ring = hexRing(center, radius);
        for (const hex of ring) {
          expect(hexDistance(center, hex)).toBe(radius);
        }
      }
    });

    it('should return empty array for negative radius', () => {
      expect(hexRing({ q: 0, r: 0 }, -1)).toEqual([]);
    });

    it('should contain no duplicates', () => {
      const ring = hexRing({ q: 0, r: 0 }, 3);
      const keys = ring.map(coordToKey);
      expect(new Set(keys).size).toBe(keys.length);
    });
  });

  describe('hexesWithinRadius', () => {
    it('should return only center for radius 0', () => {
      expect(hexesWithinRadius({ q: 2, r: 3 }, 0)).toEqual([{ q: 2, r: 3 }]);
    });

    it('should return 7 hexes for radius 1 (center + 6 neighbors)', () => {
      expect(hexesWithinRadius({ q: 0, r: 0 }, 1)).toHaveLength(7);
    });

    it('should return 19 hexes for radius 2', () => {
      expect(hexesWithinRadius({ q: 0, r: 0 }, 2)).toHaveLength(19);
    });

    it('should include all hexes at distance <= radius', () => {
      const center = { q: 1, r: -1 };
      const radius = 3;
      const hexes = hexesWithinRadius(center, radius);
      for (const hex of hexes) {
        expect(hexDistance(center, hex)).toBeLessThanOrEqual(radius);
      }
    });

    it('should return empty array for negative radius', () => {
      expect(hexesWithinRadius({ q: 0, r: 0 }, -1)).toEqual([]);
    });

    it('should contain no duplicates', () => {
      const hexes = hexesWithinRadius({ q: 0, r: 0 }, 3);
      const keys = hexes.map(coordToKey);
      expect(new Set(keys).size).toBe(keys.length);
    });

    it('should equal the union of all rings from 0 to radius', () => {
      const center = { q: 0, r: 0 };
      const radius = 2;
      const disk = hexesWithinRadius(center, radius);
      const fromRings: Set<string> = new Set();
      for (let r = 0; r <= radius; r++) {
        for (const hex of hexRing(center, r)) {
          fromRings.add(coordToKey(hex));
        }
      }
      expect(disk).toHaveLength(fromRings.size);
      for (const hex of disk) {
        expect(fromRings.has(coordToKey(hex))).toBe(true);
      }
    });
  });

  describe('coordToKey / keyToCoord', () => {
    it('should produce "q,r" format', () => {
      expect(coordToKey({ q: 3, r: -2 })).toBe('3,-2');
      expect(coordToKey({ q: 0, r: 0 })).toBe('0,0');
    });

    it('should round-trip correctly', () => {
      const coords = [
        { q: 0, r: 0 },
        { q: 5, r: -3 },
        { q: -10, r: 7 },
      ];
      for (const coord of coords) {
        expect(keyToCoord(coordToKey(coord))).toEqual(coord);
      }
    });

    it('should parse key back to coord', () => {
      expect(keyToCoord('4,-1')).toEqual({ q: 4, r: -1 });
    });
  });
});
