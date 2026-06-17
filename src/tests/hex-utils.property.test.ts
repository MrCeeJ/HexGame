import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { hexDistance, hexNeighbors, coordToKey, keyToCoord } from '../core/hex-utils';
import { HexCoord } from '../core/types';

/**
 * Property tests for hex coordinate utilities.
 * **Validates: Requirements 8.2**
 *
 * Property 16: Unit Movement Speed — distance correctness underpins movement.
 * The hex distance function must satisfy metric space axioms to ensure
 * unit pathfinding and movement speed calculations are correct.
 */

const hexCoordArb = fc.record({
  q: fc.integer({ min: -50, max: 50 }),
  r: fc.integer({ min: -50, max: 50 }),
});

describe('Hex Coordinate Utilities - Property Tests', () => {
  describe('Property 16: Unit Movement Speed (distance correctness)', () => {
    it('distance is symmetric: hexDistance(a, b) === hexDistance(b, a)', () => {
      fc.assert(
        fc.property(hexCoordArb, hexCoordArb, (a: HexCoord, b: HexCoord) => {
          expect(hexDistance(a, b)).toBe(hexDistance(b, a));
        })
      );
    });

    it('distance to self is zero: hexDistance(a, a) === 0', () => {
      fc.assert(
        fc.property(hexCoordArb, (a: HexCoord) => {
          expect(hexDistance(a, a)).toBe(0);
        })
      );
    });

    it('triangle inequality: hexDistance(a, c) <= hexDistance(a, b) + hexDistance(b, c)', () => {
      fc.assert(
        fc.property(hexCoordArb, hexCoordArb, hexCoordArb, (a: HexCoord, b: HexCoord, c: HexCoord) => {
          expect(hexDistance(a, c)).toBeLessThanOrEqual(hexDistance(a, b) + hexDistance(b, c));
        })
      );
    });

    it('neighbors are at distance 1: every neighbor of a coord is exactly distance 1 away', () => {
      fc.assert(
        fc.property(hexCoordArb, (coord: HexCoord) => {
          const neighbors = hexNeighbors(coord);
          for (const neighbor of neighbors) {
            expect(hexDistance(coord, neighbor)).toBe(1);
          }
        })
      );
    });

    it('coordToKey/keyToCoord round-trip: keyToCoord(coordToKey(coord)) deep equals coord', () => {
      fc.assert(
        fc.property(hexCoordArb, (coord: HexCoord) => {
          const roundTripped = keyToCoord(coordToKey(coord));
          expect(roundTripped).toEqual(coord);
        })
      );
    });
  });
});
