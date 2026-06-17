import { HexCoord } from './types';

/**
 * The six axial direction vectors for hex neighbors.
 * Order: E, W, SE, NW, NE, SW
 */
const HEX_DIRECTIONS: readonly HexCoord[] = [
  { q: 1, r: 0 },
  { q: -1, r: 0 },
  { q: 0, r: 1 },
  { q: 0, r: -1 },
  { q: 1, r: -1 },
  { q: -1, r: 1 },
];

/**
 * Calculates the hex distance between two axial coordinates.
 * Uses the formula: max(|dq|, |dr|, |dq + dr|)
 *
 * Validates: Requirements 8.1, 8.2
 */
export function hexDistance(a: HexCoord, b: HexCoord): number {
  const dq = b.q - a.q;
  const dr = b.r - a.r;
  return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr));
}

/**
 * Returns the six neighboring hex coordinates of the given coordinate.
 *
 * Validates: Requirements 6.1
 */
export function hexNeighbors(coord: HexCoord): HexCoord[] {
  return HEX_DIRECTIONS.map((dir) => ({
    q: coord.q + dir.q,
    r: coord.r + dir.r,
  }));
}

/**
 * Returns all hex coordinates forming a ring at the given radius from center.
 * A ring at radius 0 returns only the center itself.
 * A ring at radius R contains exactly 6*R hexes (for R > 0).
 *
 * Uses the standard cube-coordinate ring walk algorithm:
 * start at center + (-radius, +radius), then traverse 6 edges.
 *
 * Validates: Requirements 8.1
 */
export function hexRing(center: HexCoord, radius: number): HexCoord[] {
  if (radius < 0) {
    return [];
  }

  if (radius === 0) {
    return [{ q: center.q, r: center.r }];
  }

  const results: HexCoord[] = [];

  // Start at the corner: center + (-radius, +radius)
  let current: HexCoord = {
    q: center.q - radius,
    r: center.r + radius,
  };

  // Walk directions for traversing the 6 ring edges (radius steps each)
  const ringWalkDirs: readonly HexCoord[] = [
    { q: 1, r: 0 },
    { q: 1, r: -1 },
    { q: 0, r: -1 },
    { q: -1, r: 0 },
    { q: -1, r: 1 },
    { q: 0, r: 1 },
  ];

  for (const dir of ringWalkDirs) {
    for (let step = 0; step < radius; step++) {
      results.push({ q: current.q, r: current.r });
      current = {
        q: current.q + dir.q,
        r: current.r + dir.r,
      };
    }
  }

  return results;
}

/**
 * Returns all hex coordinates within the given radius of center (inclusive).
 * This is the filled disk: all hexes with distance <= radius from center.
 *
 * Validates: Requirements 6.1
 */
export function hexesWithinRadius(center: HexCoord, radius: number): HexCoord[] {
  if (radius < 0) {
    return [];
  }

  const results: HexCoord[] = [];

  for (let dq = -radius; dq <= radius; dq++) {
    for (let dr = Math.max(-radius, -dq - radius); dr <= Math.min(radius, -dq + radius); dr++) {
      results.push({ q: center.q + dq, r: center.r + dr });
    }
  }

  return results;
}

/**
 * Converts a HexCoord to a string key for use in Maps/Sets.
 * Format: "q,r"
 */
export function coordToKey(coord: HexCoord): string {
  return `${coord.q},${coord.r}`;
}

/**
 * Converts a string key back to a HexCoord.
 * Expected format: "q,r"
 */
export function keyToCoord(key: string): HexCoord {
  const [q, r] = key.split(',').map(Number);
  return { q, r };
}
