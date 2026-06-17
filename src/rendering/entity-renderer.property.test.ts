import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { EntityRenderer } from './entity-renderer';
import { HexRenderer } from './hex-renderer';
import { Unit, PlayerId, Castle, CastleTypeName, HexCoord } from '../core/types';

/**
 * Feature: visual-gameplay-enhancements
 * Property tests for movement interpolation in EntityRenderer.
 *
 * Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.5, 1.6
 */

// --- Helpers ---

/** Create a mock container (no PIXI dependency) */
function mockContainer() {
  return {
    removeChildren: () => [],
    addChild: () => {},
  };
}

/** Create a HexRenderer with deterministic test config */
function createHexRenderer() {
  return new HexRenderer(mockContainer(), {
    baseHexSize: 40,
    offsetX: 400,
    offsetY: 350,
    boardSize: 11,
  });
}

/** Arbitrary HexCoord with q,r in [-7, 7] */
const arbHexCoord: fc.Arbitrary<HexCoord> = fc.record({
  q: fc.integer({ min: -7, max: 7 }),
  r: fc.integer({ min: -7, max: 7 }),
});

/** Arbitrary movementProgress in [0, 1] */
const arbProgress = fc.double({ min: 0, max: 1, noNaN: true });

/** Arbitrary castle type */
const arbCastleType: fc.Arbitrary<CastleTypeName> = fc.constantFrom(
  'Wizard Tower',
  "Knight's Cathedral",
  'Orc Den'
);

/** Arbitrary non-moving unit state */
const arbNonMovingState: fc.Arbitrary<'idle' | 'attacking'> = fc.constantFrom('idle', 'attacking');

/** Create a unit with given params for testing */
function makeUnit(overrides: Partial<Unit>): Unit {
  return {
    id: 'test-unit',
    owner: 'player' as PlayerId,
    position: { q: 0, r: 0 },
    health: 50,
    maxHealth: 100,
    buildingId: 'building-1',
    attackDamage: 10,
    movementSpeed: 2,
    targetId: null,
    path: [],
    movementProgress: 0,
    state: 'idle',
    castleType: 'Wizard Tower',
    attributes: [],
    ...overrides,
  };
}

// --- Property Tests ---

describe('Feature: visual-gameplay-enhancements', () => {
  describe('Property 1: Movement interpolation produces correct screen position', () => {
    /**
     * For any unit in the 'moving' state with a non-empty path, and for any
     * movementProgress value in [0, 1], the rendered screen position SHALL equal
     * hexToScreen(unit.position) + (hexToScreen(unit.path[0]) - hexToScreen(unit.position)) * movementProgress.
     *
     * **Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.5**
     */
    it('interpolated screen position equals linear interpolation formula', () => {
      const hexRenderer = createHexRenderer();
      const renderer = new EntityRenderer(hexRenderer, mockContainer());

      fc.assert(
        fc.property(
          arbHexCoord,
          arbHexCoord,
          arbProgress,
          arbCastleType,
          (currentPos, nextPos, progress, castleType) => {
            const unit = makeUnit({
              position: currentPos,
              path: [nextPos],
              movementProgress: progress,
              state: 'moving',
              castleType,
            });

            const result = renderer.computeRenderEntities([], [unit], {} as Record<PlayerId, Castle>);
            expect(result).toHaveLength(1);

            const rendered = result[0];

            // Compute expected interpolated position
            const currentScreen = hexRenderer.hexToScreen(currentPos);
            const nextScreen = hexRenderer.hexToScreen(nextPos);
            const expectedX = currentScreen.x + (nextScreen.x - currentScreen.x) * progress;
            const expectedY = currentScreen.y + (nextScreen.y - currentScreen.y) * progress;

            expect(rendered.screenX).toBeCloseTo(expectedX, 5);
            expect(rendered.screenY).toBeCloseTo(expectedY, 5);
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  describe('Property 2: Non-moving units render at exact cell position', () => {
    /**
     * For any unit in the 'idle' or 'attacking' state, regardless of movementProgress
     * value, the rendered screen position SHALL equal exactly hexToScreen(unit.position).
     *
     * **Validates: Requirements 1.6**
     */
    it('non-moving units render at exact hexToScreen(position)', () => {
      const hexRenderer = createHexRenderer();
      const renderer = new EntityRenderer(hexRenderer, mockContainer());

      fc.assert(
        fc.property(
          arbHexCoord,
          arbProgress,
          arbNonMovingState,
          arbCastleType,
          // Include a random path to verify it's ignored for non-moving states
          fc.array(arbHexCoord, { minLength: 0, maxLength: 3 }),
          (position, progress, state, castleType, path) => {
            const unit = makeUnit({
              position,
              path,
              movementProgress: progress,
              state,
              castleType,
            });

            const result = renderer.computeRenderEntities([], [unit], {} as Record<PlayerId, Castle>);
            expect(result).toHaveLength(1);

            const rendered = result[0];

            // Expected: exact screen position of the unit's current cell
            const expectedScreen = hexRenderer.hexToScreen(position);

            expect(rendered.screenX).toBe(expectedScreen.x);
            expect(rendered.screenY).toBe(expectedScreen.y);
          }
        ),
        { numRuns: 100 }
      );
    });
  });
});

import { Building, ResourceType } from '../core/types';

// --- Additional Helpers for Properties 3 & 4 ---

/** Arbitrary building type */
const arbBuildingType: fc.Arbitrary<'resource' | 'unit-producing'> = fc.constantFrom('resource', 'unit-producing');

/** Arbitrary health value [0, 200] */
const arbHealth = fc.integer({ min: 0, max: 200 });

/** Arbitrary spawnTimer [0, 100] */
const arbSpawnTimer = fc.double({ min: 0, max: 100, noNaN: true });

/** Arbitrary spawnRate (0, 50] - strictly positive */
const arbSpawnRate = fc.double({ min: 0.01, max: 50, noNaN: true });

/** Create a building with given params for testing */
function makeBuilding(overrides: Partial<Building>): Building {
  return {
    id: 'test-building',
    owner: 'player' as PlayerId,
    position: { q: 0, r: 0 },
    health: 100,
    maxHealth: 100,
    cardId: 'card-barracks',
    type: 'unit-producing',
    harvestRadius: 2,
    harvestEntries: [] as { resourceType: ResourceType; harvestRate: number }[],
    spawnRate: 10,
    spawnTimer: 5,
    occupiedCells: [{ q: 0, r: 0 }],
    attributes: [],
    ...overrides,
  };
}

describe('Feature: visual-gameplay-enhancements — Spawn Progress Bar', () => {
  describe('Property 3: Spawn bar presence determined by building type', () => {
    /**
     * For any building, the spawn progress bar is present in the render output
     * if and only if the building has `type === 'unit-producing'` and `health > 0`.
     *
     * **Validates: Requirements 2.1, 2.7**
     */
    it('spawnProgress is present iff type is unit-producing and health > 0', () => {
      const hexRenderer = createHexRenderer();
      const renderer = new EntityRenderer(hexRenderer, mockContainer());

      fc.assert(
        fc.property(
          arbBuildingType,
          arbHealth,
          arbSpawnTimer,
          arbSpawnRate,
          arbHexCoord,
          (type, health, spawnTimer, spawnRate, position) => {
            const building = makeBuilding({
              type,
              health,
              maxHealth: 200,
              spawnTimer,
              spawnRate,
              position,
            });

            const result = renderer.computeRenderEntities([building], [], {} as Record<PlayerId, Castle>);
            expect(result).toHaveLength(1);

            const rendered = result[0];
            const shouldHaveSpawnBar = type === 'unit-producing' && health > 0 && spawnRate > 0;

            if (shouldHaveSpawnBar) {
              expect(rendered.spawnProgress).toBeDefined();
              expect(typeof rendered.spawnProgress).toBe('number');
            } else {
              expect(rendered.spawnProgress).toBeUndefined();
            }
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  describe('Property 4: Spawn progress ratio is correctly clamped', () => {
    /**
     * For any unit-producing building with spawnRate > 0, the spawn progress ratio
     * SHALL equal clamp(spawnTimer / spawnRate, 0, 1), where clamp restricts the
     * value to the [0, 1] range.
     *
     * **Validates: Requirements 2.2, 2.3, 2.4**
     */
    it('spawnProgress equals clamp(spawnTimer / spawnRate, 0, 1)', () => {
      const hexRenderer = createHexRenderer();
      const renderer = new EntityRenderer(hexRenderer, mockContainer());

      fc.assert(
        fc.property(
          arbSpawnTimer,
          arbSpawnRate,
          arbHexCoord,
          arbHealth.filter(h => h > 0), // health must be > 0 to get a spawn bar
          (spawnTimer, spawnRate, position, health) => {
            const building = makeBuilding({
              type: 'unit-producing',
              health,
              maxHealth: 200,
              spawnTimer,
              spawnRate,
              position,
            });

            const result = renderer.computeRenderEntities([building], [], {} as Record<PlayerId, Castle>);
            expect(result).toHaveLength(1);

            const rendered = result[0];

            // Expected: clamp(spawnTimer / spawnRate, 0, 1)
            const rawRatio = spawnTimer / spawnRate;
            const expectedProgress = Math.min(Math.max(rawRatio, 0), 1);

            expect(rendered.spawnProgress).toBeDefined();
            expect(rendered.spawnProgress).toBeCloseTo(expectedProgress, 10);
            // Verify clamping: always in [0, 1]
            expect(rendered.spawnProgress!).toBeGreaterThanOrEqual(0);
            expect(rendered.spawnProgress!).toBeLessThanOrEqual(1);
          }
        ),
        { numRuns: 100 }
      );
    });
  });
});
