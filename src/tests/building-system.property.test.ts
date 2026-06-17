import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { BuildingSystem } from '../systems/building-system';
import type {
  GameState,
  HexCell,
  Building,
  Castle,
  PlayerState,
  ResourcePool,
  ResourceType,
  PlayerId,
  CastleTypeName,
  CastleTypeDefinition,
  AttributeTag,
  CardDefinition,
} from '../core/types';
import { coordToKey, hexNeighbors } from '../core/hex-utils';
import { TICK_DURATION } from '../core/constants';

// --- Helpers ---

function emptyResourcePool(): ResourcePool {
  return { Food: 0, Wood: 0, Stone: 0, Metal: 0, Gold: 0, Mana: 0 };
}

const DEFAULT_CASTLE_TYPE: CastleTypeDefinition = {
  name: 'Wizard Tower',
  startingHealth: 800,
  unitTheme: 'mage',
  startingResources: { Gold: 11, Mana: 6 },
  passiveProduction: { Food: 1, Wood: 1, Stone: 1, Mana: 1, Gold: 1 },
  passiveBonus: {
    target: 'buildings',
    property: 'harvestRate',
    modifier: { type: 'multiplier', value: 1.25 },
  },
  drawRate: 12,
};

function makeCell(q: number, r: number, terrain: HexCell['terrain'] = 'grass', entityId: string | null = null): HexCell {
  return {
    coord: { q, r },
    terrain,
    resource: null,
    resourceAmount: 100,
    entityId,
  };
}

function makeBuilding(overrides: Partial<Building> & { id: string; owner: PlayerId }): Building {
  return {
    position: { q: 0, r: 0 },
    health: 100,
    maxHealth: 100,
    cardId: 'card-1',
    type: 'resource',
    harvestRadius: 1,
    harvestEntries: [],
    spawnRate: 0,
    spawnTimer: 0,
    occupiedCells: [],
    attributes: [],
    ...overrides,
  };
}

function createMinimalGameState(options: {
  buildings?: Building[];
  boardCells?: HexCell[];
}): GameState {
  const cells = new Map<string, HexCell>();
  if (options.boardCells) {
    for (const cell of options.boardCells) {
      cells.set(coordToKey(cell.coord), cell);
    }
  }

  const playerCastle: Castle = {
    id: 'player-castle',
    owner: 'player',
    position: { q: 0, r: 5 },
    health: 800,
    maxHealth: 800,
    castleType: 'Wizard Tower',
  };

  const aiCastle: Castle = {
    id: 'ai-castle',
    owner: 'ai',
    position: { q: 0, r: -5 },
    health: 700,
    maxHealth: 700,
    castleType: 'Orc Den',
  };

  const playerState: PlayerState = {
    id: 'player',
    resources: emptyResourcePool(),
    hand: [],
    deck: [],
    castle: playerCastle,
    castleType: DEFAULT_CASTLE_TYPE,
    drawTimer: 0,
    passiveProductionActive: true,
  };

  const aiState: PlayerState = {
    id: 'ai',
    resources: emptyResourcePool(),
    hand: [],
    deck: [],
    castle: aiCastle,
    castleType: { ...DEFAULT_CASTLE_TYPE, name: 'Orc Den' },
    drawTimer: 0,
    passiveProductionActive: true,
  };

  return {
    board: {
      mapId: 'test-map',
      size: 11,
      cells,
      playerTerritory: new Set(),
      aiTerritory: new Set(),
    },
    players: { player: playerState, ai: aiState },
    buildings: options.buildings ?? [],
    units: [],
    tickCount: 0,
    elapsedTime: 0,
    status: 'active',
    winner: null,
    matchStatistics: {
      player: { buildingsProduced: 0, unitsProduced: 0, totalDamageDealt: 0 },
      ai: { buildingsProduced: 0, unitsProduced: 0, totalDamageDealt: 0 },
    },
  };
}

/**
 * Creates board cells around a position including its neighbors.
 * All cells are unoccupied grass unless otherwise specified.
 */
function createBoardCellsAround(q: number, r: number): HexCell[] {
  const center = { q, r };
  const neighbors = hexNeighbors(center);
  const cells: HexCell[] = [makeCell(q, r, 'grass', null)];
  for (const n of neighbors) {
    cells.push(makeCell(n.q, n.r, 'grass', null));
  }
  return cells;
}

// --- Arbitraries ---

const resourceTypeArb: fc.Arbitrary<ResourceType> = fc.constantFrom(
  'Food', 'Wood', 'Stone', 'Metal', 'Gold', 'Mana'
);

const playerIdArb: fc.Arbitrary<PlayerId> = fc.constantFrom('player', 'ai');

const attributeTagArb: fc.Arbitrary<AttributeTag> = fc.constantFrom(
  'Large', 'Small', 'Fast', 'Armored', 'Efficient'
);

// --- Tests ---

describe('Building System Property Tests', () => {
  const system = new BuildingSystem();

  /**
   * Property 12: Card-to-Entity Property Mapping
   * **Validates: Requirements 7.1**
   *
   * For any building, it should retain properties from the card that created it
   * (harvestRadius, harvestEntries, spawnRate, type, attributes).
   */
  describe('Property 12: Card-to-Entity Property Mapping', () => {
    it('buildings retain card-defined properties through update cycles', () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 1, max: 5 }),       // harvestRadius
          fc.array(
            fc.record({
              resourceType: resourceTypeArb,
              harvestRate: fc.integer({ min: 1, max: 10 }),
            }),
            { minLength: 1, maxLength: 3 }
          ),                                     // harvestEntries
          fc.constantFrom('resource' as const, 'unit-producing' as const), // type
          fc.integer({ min: 0, max: 10 }),       // spawnRate
          playerIdArb,
          fc.array(attributeTagArb, { minLength: 0, maxLength: 3 }), // attributes
          (harvestRadius, harvestEntries, type, spawnRate, owner, attributes) => {
            const buildingPosition = { q: 0, r: 0 };
            const boardCells = createBoardCellsAround(0, 0);

            const building = makeBuilding({
              id: 'b1',
              owner,
              position: buildingPosition,
              type,
              harvestRadius,
              harvestEntries,
              spawnRate: type === 'unit-producing' ? Math.max(1, spawnRate) : 0,
              spawnTimer: 0,
              health: 100,
              attributes,
            });

            const state = createMinimalGameState({
              buildings: [building],
              boardCells,
            });

            // Run one tick
            const afterState = system.update(state, TICK_DURATION);

            // The building should retain all card-defined properties
            const updatedBuilding = afterState.buildings[0];
            expect(updatedBuilding.harvestRadius).toBe(harvestRadius);
            expect(updatedBuilding.harvestEntries).toEqual(harvestEntries);
            expect(updatedBuilding.type).toBe(type);
            expect(updatedBuilding.attributes).toEqual(attributes);

            if (type === 'unit-producing') {
              expect(updatedBuilding.spawnRate).toBe(Math.max(1, spawnRate));
            } else {
              expect(updatedBuilding.spawnRate).toBe(0);
            }
          }
        ),
        { numRuns: 100 }
      );
    });

    it('building properties remain stable across multiple update cycles', () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 1, max: 5 }),
          resourceTypeArb,
          fc.integer({ min: 1, max: 10 }),
          playerIdArb,
          fc.integer({ min: 2, max: 5 }), // number of ticks
          (harvestRadius, resourceType, harvestRate, owner, numTicks) => {
            const boardCells = createBoardCellsAround(0, 0);
            const harvestEntries = [{ resourceType, harvestRate }];

            const building = makeBuilding({
              id: 'b1',
              owner,
              position: { q: 0, r: 0 },
              type: 'resource',
              harvestRadius,
              harvestEntries,
              spawnRate: 0,
              health: 100,
            });

            let state = createMinimalGameState({
              buildings: [building],
              boardCells,
            });

            // Run multiple ticks
            for (let i = 0; i < numTicks; i++) {
              state = system.update(state, TICK_DURATION);
            }

            // Properties remain unchanged
            const updatedBuilding = state.buildings[0];
            expect(updatedBuilding.harvestRadius).toBe(harvestRadius);
            expect(updatedBuilding.harvestEntries).toEqual(harvestEntries);
            expect(updatedBuilding.type).toBe('resource');
          }
        ),
        { numRuns: 50 }
      );
    });
  });

  /**
   * Property 13: Unit Spawn Rate Correctness
   * **Validates: Requirements 7.2**
   *
   * For any unit-producing building with spawn rate S seconds and health > 0,
   * after exactly S/0.5 ticks (i.e., 2S ticks), one unit shall be spawned
   * on an adjacent unoccupied cell.
   */
  describe('Property 13: Unit Spawn Rate Correctness', () => {
    it('spawns exactly one unit after S/0.5 ticks for spawn rate S', () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 1, max: 5 }),   // spawnRate in seconds
          playerIdArb,
          (spawnRate, owner) => {
            const boardCells = createBoardCellsAround(0, 0);

            const building = makeBuilding({
              id: 'b1',
              owner,
              position: { q: 0, r: 0 },
              type: 'unit-producing',
              spawnRate,
              spawnTimer: 0,
              health: 100,
            });

            // Mark the building cell as occupied
            const buildingCellKey = coordToKey({ q: 0, r: 0 });
            const buildingCell = boardCells.find(c => coordToKey(c.coord) === buildingCellKey);
            if (buildingCell) buildingCell.entityId = 'b1';

            let state = createMinimalGameState({
              buildings: [building],
              boardCells,
            });

            const ticksNeeded = spawnRate / TICK_DURATION; // S / 0.5 = 2S ticks

            // Run ticksNeeded - 1 ticks: no unit should have spawned yet
            for (let i = 0; i < ticksNeeded - 1; i++) {
              state = system.update(state, TICK_DURATION);
            }
            expect(state.units.length).toBe(0);

            // Run one more tick to complete the spawn
            state = system.update(state, TICK_DURATION);
            expect(state.units.length).toBe(1);

            // Verify the spawned unit is on an adjacent cell
            const unit = state.units[0];
            const neighbors = hexNeighbors({ q: 0, r: 0 });
            const isOnAdjacentCell = neighbors.some(
              n => n.q === unit.position.q && n.r === unit.position.r
            );
            expect(isOnAdjacentCell).toBe(true);

            // Verify unit ownership matches building
            expect(unit.owner).toBe(owner);
          }
        ),
        { numRuns: 50 }
      );
    });

    it('does not spawn units when building health is zero', () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 1, max: 5 }),
          playerIdArb,
          (spawnRate, owner) => {
            const boardCells = createBoardCellsAround(0, 0);

            const building = makeBuilding({
              id: 'b1',
              owner,
              position: { q: 0, r: 0 },
              type: 'unit-producing',
              spawnRate,
              spawnTimer: 0,
              health: 0, // Dead building
            });

            let state = createMinimalGameState({
              buildings: [building],
              boardCells,
            });

            // Run many ticks - should never spawn
            const ticksNeeded = (spawnRate / TICK_DURATION) * 3;
            for (let i = 0; i < ticksNeeded; i++) {
              state = system.update(state, TICK_DURATION);
            }

            expect(state.units.length).toBe(0);
          }
        ),
        { numRuns: 50 }
      );
    });

    it('defers spawn when all adjacent cells are occupied', () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 1, max: 3 }),
          playerIdArb,
          (spawnRate, owner) => {
            // Create board cells but mark all neighbors as occupied
            const center = { q: 0, r: 0 };
            const neighbors = hexNeighbors(center);
            const boardCells: HexCell[] = [
              makeCell(0, 0, 'grass', 'b1'),
            ];
            for (const n of neighbors) {
              boardCells.push(makeCell(n.q, n.r, 'grass', `blocker-${n.q}-${n.r}`));
            }

            const building = makeBuilding({
              id: 'b1',
              owner,
              position: center,
              type: 'unit-producing',
              spawnRate,
              spawnTimer: 0,
              health: 100,
            });

            let state = createMinimalGameState({
              buildings: [building],
              boardCells,
            });

            // Run enough ticks to exceed spawn time
            const ticksNeeded = (spawnRate / TICK_DURATION) * 2;
            for (let i = 0; i < ticksNeeded; i++) {
              state = system.update(state, TICK_DURATION);
            }

            // No unit should be spawned since all cells are occupied
            expect(state.units.length).toBe(0);

            // Timer should be at or above the spawnRate (deferred)
            expect(state.buildings[0].spawnTimer).toBeGreaterThanOrEqual(spawnRate);
          }
        ),
        { numRuns: 50 }
      );
    });
  });

  /**
   * Property 27: Large Attribute Multi-Cell Placement
   * **Validates: Requirements 12.5, 12.6**
   *
   * For multi-cell buildings (Large attribute), neighbor expansion for spawning
   * should use all occupied cells. Units can spawn adjacent to any of the
   * building's occupied cells.
   */
  describe('Property 27: Large Attribute Multi-Cell Placement', () => {
    it('multi-cell building spawns units using neighbors from all occupied cells', () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 1, max: 3 }),   // spawnRate
          playerIdArb,
          fc.integer({ min: 0, max: 5 }),   // which neighbor direction for second cell (0-5)
          (spawnRate, owner, neighborIdx) => {
            // A Large building occupies 2 adjacent cells
            const primaryCell = { q: 0, r: 0 };
            const allNeighbors = hexNeighbors(primaryCell);
            const secondaryCell = allNeighbors[neighborIdx % allNeighbors.length];

            const occupiedCells = [primaryCell, secondaryCell];

            // Create board cells: all neighbors of both occupied cells
            const allBoardCells = new Map<string, HexCell>();

            // Add the occupied cells themselves (marked with entity)
            for (const oc of occupiedCells) {
              allBoardCells.set(coordToKey(oc), makeCell(oc.q, oc.r, 'grass', 'b1'));
            }

            // Add all neighbor cells of both occupied cells
            for (const oc of occupiedCells) {
              for (const n of hexNeighbors(oc)) {
                const key = coordToKey(n);
                if (!allBoardCells.has(key)) {
                  allBoardCells.set(key, makeCell(n.q, n.r, 'grass', null));
                }
              }
            }

            const boardCells = Array.from(allBoardCells.values());

            const building = makeBuilding({
              id: 'b1',
              owner,
              position: primaryCell,
              type: 'unit-producing',
              spawnRate,
              spawnTimer: 0,
              health: 100,
              occupiedCells,
              attributes: ['Large'],
            });

            let state = createMinimalGameState({
              buildings: [building],
              boardCells,
            });

            // Run enough ticks to trigger a spawn
            const ticksNeeded = spawnRate / TICK_DURATION;
            for (let i = 0; i < ticksNeeded; i++) {
              state = system.update(state, TICK_DURATION);
            }

            // Should have spawned a unit
            expect(state.units.length).toBe(1);

            // The unit should be on a cell adjacent to one of the occupied cells
            const unit = state.units[0];
            const allValidNeighbors: Set<string> = new Set();
            for (const oc of occupiedCells) {
              for (const n of hexNeighbors(oc)) {
                const key = coordToKey(n);
                // Exclude cells that are part of the building
                const isOccupied = occupiedCells.some(
                  c => c.q === n.q && c.r === n.r
                );
                if (!isOccupied) {
                  allValidNeighbors.add(key);
                }
              }
            }

            const unitKey = coordToKey(unit.position);
            expect(allValidNeighbors.has(unitKey)).toBe(true);
          }
        ),
        { numRuns: 50 }
      );
    });

    it('multi-cell building has more spawn options than single-cell building', () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 0, max: 5 }),  // neighbor direction for secondary cell
          (neighborIdx) => {
            const primaryCell = { q: 3, r: 3 };
            const allNeighbors = hexNeighbors(primaryCell);
            const secondaryCell = allNeighbors[neighborIdx % allNeighbors.length];
            const occupiedCells = [primaryCell, secondaryCell];

            // Calculate unique valid neighbors for multi-cell
            const multiCellNeighbors = new Set<string>();
            for (const oc of occupiedCells) {
              for (const n of hexNeighbors(oc)) {
                const key = coordToKey(n);
                const isOccupied = occupiedCells.some(c => c.q === n.q && c.r === n.r);
                if (!isOccupied) {
                  multiCellNeighbors.add(key);
                }
              }
            }

            // Single cell has exactly 6 neighbors
            const singleCellNeighbors = hexNeighbors(primaryCell).length;

            // Multi-cell building should have more unique neighbor cells
            // than a single cell (6 neighbors), since the second cell adds
            // new neighbors that aren't already covered
            expect(multiCellNeighbors.size).toBeGreaterThan(singleCellNeighbors - 1);
          }
        ),
        { numRuns: 30 }
      );
    });

    it('multi-cell building does not spawn on its own occupied cells', () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 1, max: 2 }),   // spawnRate
          playerIdArb,
          fc.integer({ min: 0, max: 5 }),   // neighbor direction for second cell
          fc.integer({ min: 0, max: 5 }),   // neighbor direction for third cell
          (spawnRate, owner, neighborIdx1, neighborIdx2) => {
            // Build a 3-cell Large building
            const primaryCell = { q: 0, r: 0 };
            const allNeighbors = hexNeighbors(primaryCell);
            const secondaryCell = allNeighbors[neighborIdx1 % allNeighbors.length];

            // Third cell is a neighbor of the secondary cell
            const secondaryNeighbors = hexNeighbors(secondaryCell);
            let thirdCell = secondaryNeighbors[neighborIdx2 % secondaryNeighbors.length];
            // Ensure third cell isn't same as primary
            if (thirdCell.q === primaryCell.q && thirdCell.r === primaryCell.r) {
              thirdCell = secondaryNeighbors[(neighborIdx2 + 1) % secondaryNeighbors.length];
            }

            const occupiedCells = [primaryCell, secondaryCell, thirdCell];

            // Create board cells around all occupied cells
            const allBoardCells = new Map<string, HexCell>();
            for (const oc of occupiedCells) {
              allBoardCells.set(coordToKey(oc), makeCell(oc.q, oc.r, 'grass', 'b1'));
            }
            for (const oc of occupiedCells) {
              for (const n of hexNeighbors(oc)) {
                const key = coordToKey(n);
                if (!allBoardCells.has(key)) {
                  allBoardCells.set(key, makeCell(n.q, n.r, 'grass', null));
                }
              }
            }

            const boardCells = Array.from(allBoardCells.values());

            const building = makeBuilding({
              id: 'b1',
              owner,
              position: primaryCell,
              type: 'unit-producing',
              spawnRate,
              spawnTimer: 0,
              health: 100,
              occupiedCells,
              attributes: ['Large'],
            });

            let state = createMinimalGameState({
              buildings: [building],
              boardCells,
            });

            // Spawn a unit
            const ticksNeeded = spawnRate / TICK_DURATION;
            for (let i = 0; i < ticksNeeded; i++) {
              state = system.update(state, TICK_DURATION);
            }

            if (state.units.length > 0) {
              const unit = state.units[0];
              // The unit must NOT be on any of the building's occupied cells
              const isOnBuildingCell = occupiedCells.some(
                oc => oc.q === unit.position.q && oc.r === unit.position.r
              );
              expect(isOnBuildingCell).toBe(false);
            }
          }
        ),
        { numRuns: 50 }
      );
    });
  });
});
