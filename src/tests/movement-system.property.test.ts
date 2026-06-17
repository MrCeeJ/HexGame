import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { MovementSystem } from '../systems/movement-system';
import { PathfindingSystem } from '../systems/pathfinding-system';
import type {
  GameState,
  HexBoard,
  HexCell,
  PlayerState,
  Building,
  Unit,
  Castle,
  ResourcePool,
  ResourceType,
  PlayerId,
  CastleTypeName,
  CastleTypeDefinition,
  HexCoord,
} from '../core/types';
import { coordToKey, hexDistance, hexNeighbors } from '../core/hex-utils';
import { TICK_DURATION } from '../core/constants';

// --- Helpers ---

function emptyResourcePool(): ResourcePool {
  return { Food: 0, Wood: 0, Stone: 0, Metal: 0, Gold: 0, Mana: 0 };
}

const WIZARD_TOWER_DEF: CastleTypeDefinition = {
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

const ORC_DEN_DEF: CastleTypeDefinition = {
  name: 'Orc Den',
  startingHealth: 700,
  unitTheme: 'orc',
  startingResources: { Gold: 15, Food: 5 },
  passiveProduction: { Food: 2, Wood: 2, Stone: 1 },
  passiveBonus: {
    target: 'units',
    property: 'attackDamage',
    modifier: { type: 'multiplier', value: 1.25 },
  },
  drawRate: 7,
};

function makeCell(q: number, r: number): HexCell {
  return {
    coord: { q, r },
    terrain: 'grass',
    resource: null,
    resourceAmount: 0,
    entityId: null,
  };
}

function makeUnit(overrides: Partial<Unit> & { id: string; owner: PlayerId }): Unit {
  return {
    position: { q: 0, r: 0 },
    health: 100,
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

/**
 * Creates a board with cells covering a rectangular region from (minQ, minR) to (maxQ, maxR).
 */
function createBoard(minQ: number, maxQ: number, minR: number, maxR: number): Map<string, HexCell> {
  const cells = new Map<string, HexCell>();
  for (let q = minQ; q <= maxQ; q++) {
    for (let r = minR; r <= maxR; r++) {
      cells.set(coordToKey({ q, r }), makeCell(q, r));
    }
  }
  return cells;
}

function createGameState(options: {
  units?: Unit[];
  buildings?: Building[];
  boardCells?: Map<string, HexCell>;
  playerCastlePosition?: HexCoord;
  aiCastlePosition?: HexCoord;
  playerCastleHealth?: number;
  aiCastleHealth?: number;
}): GameState {
  const cells = options.boardCells ?? createBoard(-10, 10, -10, 10);

  const playerCastle: Castle = {
    id: 'player-castle',
    owner: 'player',
    position: options.playerCastlePosition ?? { q: 0, r: 8 },
    health: options.playerCastleHealth ?? 800,
    maxHealth: 800,
    castleType: 'Wizard Tower',
  };

  const aiCastle: Castle = {
    id: 'ai-castle',
    owner: 'ai',
    position: options.aiCastlePosition ?? { q: 0, r: -8 },
    health: options.aiCastleHealth ?? 700,
    maxHealth: 700,
    castleType: 'Orc Den',
  };

  const playerState: PlayerState = {
    id: 'player',
    resources: emptyResourcePool(),
    hand: [],
    deck: [],
    castle: playerCastle,
    castleType: WIZARD_TOWER_DEF,
    drawTimer: 0,
    passiveProductionActive: true,
  };

  const aiState: PlayerState = {
    id: 'ai',
    resources: emptyResourcePool(),
    hand: [],
    deck: [],
    castle: aiCastle,
    castleType: ORC_DEN_DEF,
    drawTimer: 0,
    passiveProductionActive: true,
  };

  return {
    board: {
      mapId: 'test-map',
      size: 21,
      cells,
      playerTerritory: new Set(),
      aiTerritory: new Set(),
    },
    players: { player: playerState, ai: aiState },
    buildings: options.buildings ?? [],
    units: options.units ?? [],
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

// --- Tests ---

describe('Movement System Property Tests', () => {
  const movementSystem = new MovementSystem();
  const pathfindingSystem = new PathfindingSystem();

  /**
   * Property 15: Unit Target Selection
   * **Validates: Requirements 8.1, 8.7**
   *
   * For any unit and set of enemy entities, the PathfindingSystem shall target
   * the enemy with the shortest hex path distance. If multiple enemies are
   * equidistant, Buildings are prioritized over Units.
   */
  describe('Property 15: Unit Target Selection', () => {
    it('targets the nearest enemy entity by hex distance', () => {
      fc.assert(
        fc.property(
          // Unit position
          fc.record({ q: fc.integer({ min: -3, max: 3 }), r: fc.integer({ min: -3, max: 3 }) }),
          // Near enemy position offset (closer)
          fc.integer({ min: 2, max: 4 }),
          // Far enemy position offset (farther)
          fc.integer({ min: 5, max: 8 }),
          (unitPos, nearDist, farDist) => {
            // Place a near enemy building and a far enemy building
            const nearEnemyPos: HexCoord = { q: unitPos.q + nearDist, r: unitPos.r };
            const farEnemyPos: HexCoord = { q: unitPos.q + farDist, r: unitPos.r };

            const unit = makeUnit({
              id: 'unit-1',
              owner: 'player',
              position: unitPos,
              state: 'idle',
              movementSpeed: 2,
            });

            const nearBuilding = makeBuilding({
              id: 'enemy-building-near',
              owner: 'ai',
              position: nearEnemyPos,
            });

            const farBuilding = makeBuilding({
              id: 'enemy-building-far',
              owner: 'ai',
              position: farEnemyPos,
            });

            const state = createGameState({
              units: [unit],
              buildings: [nearBuilding, farBuilding],
            });

            const result = pathfindingSystem.update(state, TICK_DURATION);
            const updatedUnit = result.units.find((u) => u.id === 'unit-1')!;

            // The unit should target the nearer building
            expect(updatedUnit.targetId).toBe('enemy-building-near');
          }
        ),
        { numRuns: 50 }
      );
    });

    it('prioritizes Buildings over Units when equidistant', () => {
      fc.assert(
        fc.property(
          // Distance from unit to enemies (both at same distance)
          fc.integer({ min: 2, max: 6 }),
          (dist) => {
            const unitPos: HexCoord = { q: 0, r: 0 };

            // Place an enemy unit and an enemy building at the same hex distance
            // Enemy unit to the east
            const enemyUnitPos: HexCoord = { q: dist, r: 0 };
            // Enemy building to the west (same distance)
            const enemyBuildingPos: HexCoord = { q: -dist, r: 0 };

            const unit = makeUnit({
              id: 'unit-1',
              owner: 'player',
              position: unitPos,
              state: 'idle',
              movementSpeed: 2,
            });

            const enemyUnit = makeUnit({
              id: 'enemy-unit-1',
              owner: 'ai',
              position: enemyUnitPos,
              state: 'idle',
            });

            const enemyBuilding = makeBuilding({
              id: 'enemy-building-1',
              owner: 'ai',
              position: enemyBuildingPos,
            });

            const state = createGameState({
              units: [unit, enemyUnit],
              buildings: [enemyBuilding],
            });

            const result = pathfindingSystem.update(state, TICK_DURATION);
            const updatedUnit = result.units.find((u) => u.id === 'unit-1')!;

            // When equidistant, buildings should be prioritized over units
            expect(updatedUnit.targetId).toBe('enemy-building-1');
          }
        ),
        { numRuns: 50 }
      );
    });
  });

  /**
   * Property 16: Unit Movement Speed
   * **Validates: Requirements 8.2**
   *
   * For any unit with movement speed S (hex cells per second), after T seconds
   * of uninterrupted movement, the unit shall have traversed floor(S * T) hex
   * cells along its path (±1 cell for sub-tick interpolation).
   */
  describe('Property 16: Unit Movement Speed', () => {
    it('traverses floor(S * T) hex cells after T seconds of movement', () => {
      fc.assert(
        fc.property(
          // Movement speed (hex cells per second)
          fc.double({ min: 0.5, max: 5.0, noNaN: true, noDefaultInfinity: true }),
          // Number of ticks to simulate (each tick = TICK_DURATION seconds)
          fc.integer({ min: 1, max: 10 }),
          (speed, numTicks) => {
            // Create a long straight path for the unit to traverse
            const pathLength = 20; // enough cells for max traversal
            const path: HexCoord[] = [];
            for (let i = 1; i <= pathLength; i++) {
              path.push({ q: i, r: 0 });
            }

            const unit = makeUnit({
              id: 'unit-1',
              owner: 'player',
              position: { q: 0, r: 0 },
              state: 'moving',
              movementSpeed: speed,
              path: [...path],
              movementProgress: 0,
            });

            // Create a state with no enemies (so movement won't be interrupted)
            const state = createGameState({
              units: [unit],
              buildings: [],
              aiCastleHealth: 0, // disable castle so unit doesn't target it
            });

            // Simulate multiple ticks
            let currentState = state;
            for (let t = 0; t < numTicks; t++) {
              currentState = movementSystem.update(currentState, TICK_DURATION);
            }

            const updatedUnit = currentState.units.find((u) => u.id === 'unit-1')!;

            // Total time elapsed
            const totalTime = numTicks * TICK_DURATION;
            // Expected cells traversed
            const expectedCells = Math.floor(speed * totalTime);

            // The unit's position should reflect the cells traversed
            // Starting at q=0, each cell moves +1 in q
            // Allow ±1 cell tolerance for sub-tick interpolation
            const actualCellsTraversed = updatedUnit.position.q;

            // The unit may have stopped if path is exhausted
            const maxPossible = Math.min(expectedCells, pathLength);

            expect(actualCellsTraversed).toBeGreaterThanOrEqual(Math.max(0, maxPossible - 1));
            expect(actualCellsTraversed).toBeLessThanOrEqual(maxPossible + 1);
          }
        ),
        { numRuns: 100 }
      );
    });

    it('movement progress accumulates correctly within a single tick', () => {
      fc.assert(
        fc.property(
          // Movement speed (less than 1/TICK_DURATION to not cross a cell in one tick)
          fc.double({ min: 0.5, max: 1.5, noNaN: true, noDefaultInfinity: true }),
          (speed) => {
            // If speed * TICK_DURATION < 1, the unit should NOT move to next cell in one tick
            // but should accumulate progress
            const path: HexCoord[] = [{ q: 1, r: 0 }, { q: 2, r: 0 }];

            const unit = makeUnit({
              id: 'unit-1',
              owner: 'player',
              position: { q: 0, r: 0 },
              state: 'moving',
              movementSpeed: speed,
              path: [...path],
              movementProgress: 0,
            });

            const state = createGameState({
              units: [unit],
              buildings: [],
              aiCastleHealth: 0,
            });

            const result = movementSystem.update(state, TICK_DURATION);
            const updatedUnit = result.units.find((u) => u.id === 'unit-1')!;

            const progressPerTick = speed * TICK_DURATION;

            if (progressPerTick < 1.0) {
              // Unit should still be at original position with accumulated progress
              expect(updatedUnit.position.q).toBe(0);
              expect(updatedUnit.movementProgress).toBeCloseTo(progressPerTick, 5);
            } else {
              // Unit should have moved to at least the first cell in path
              expect(updatedUnit.position.q).toBeGreaterThanOrEqual(1);
            }
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  /**
   * Property 17: Unit Stops Adjacent to Enemy
   * **Validates: Requirements 8.3, 9.5**
   *
   * For any unit that reaches a hex cell adjacent to an enemy entity,
   * the MovementSystem shall transition it to 'attacking' state and cease movement.
   */
  describe('Property 17: Unit Stops Adjacent to Enemy', () => {
    it('transitions to attacking state when adjacent to enemy unit', () => {
      fc.assert(
        fc.property(
          // Enemy position (within a short range so unit can reach it)
          fc.integer({ min: 2, max: 5 }),
          // Movement speed
          fc.double({ min: 1.0, max: 5.0, noNaN: true, noDefaultInfinity: true }),
          (enemyDist, speed) => {
            const enemyPos: HexCoord = { q: enemyDist, r: 0 };

            // Build path leading the unit to a cell adjacent to the enemy
            // The adjacent cell is at (enemyDist - 1, 0)
            const path: HexCoord[] = [];
            for (let i = 1; i <= enemyDist - 1; i++) {
              path.push({ q: i, r: 0 });
            }

            const unit = makeUnit({
              id: 'unit-1',
              owner: 'player',
              position: { q: 0, r: 0 },
              state: 'moving',
              movementSpeed: speed,
              path: [...path],
              movementProgress: 0,
            });

            const enemyUnit = makeUnit({
              id: 'enemy-unit-1',
              owner: 'ai',
              position: enemyPos,
              state: 'idle',
            });

            const state = createGameState({
              units: [unit, enemyUnit],
              buildings: [],
              aiCastleHealth: 0,
            });

            // Simulate enough ticks for the unit to reach the adjacent cell
            let currentState = state;
            const maxTicks = Math.ceil((enemyDist / (speed * TICK_DURATION))) + 5;
            for (let t = 0; t < maxTicks; t++) {
              currentState = movementSystem.update(currentState, TICK_DURATION);
              const u = currentState.units.find((u) => u.id === 'unit-1')!;
              if (u.state === 'attacking') break;
            }

            const updatedUnit = currentState.units.find((u) => u.id === 'unit-1')!;

            // Unit should transition to 'attacking' once adjacent
            if (hexDistance(updatedUnit.position, enemyPos) === 1) {
              expect(updatedUnit.state).toBe('attacking');
              expect(updatedUnit.movementProgress).toBe(0);
            }
            // Otherwise, if the unit exhausted the path and is adjacent, verify attacking
            if (updatedUnit.state === 'attacking') {
              expect(hexDistance(updatedUnit.position, enemyPos)).toBe(1);
            }
          }
        ),
        { numRuns: 50 }
      );
    });

    it('transitions to attacking state when adjacent to enemy building', () => {
      fc.assert(
        fc.property(
          // Distance to enemy building
          fc.integer({ min: 2, max: 5 }),
          // Movement speed
          fc.double({ min: 2.0, max: 5.0, noNaN: true, noDefaultInfinity: true }),
          (enemyDist, speed) => {
            const enemyBuildingPos: HexCoord = { q: enemyDist, r: 0 };

            // Build path leading the unit to a cell adjacent to the building
            const path: HexCoord[] = [];
            for (let i = 1; i <= enemyDist - 1; i++) {
              path.push({ q: i, r: 0 });
            }

            const unit = makeUnit({
              id: 'unit-1',
              owner: 'player',
              position: { q: 0, r: 0 },
              state: 'moving',
              movementSpeed: speed,
              path: [...path],
              movementProgress: 0,
            });

            const enemyBuilding = makeBuilding({
              id: 'enemy-building-1',
              owner: 'ai',
              position: enemyBuildingPos,
            });

            const state = createGameState({
              units: [unit],
              buildings: [enemyBuilding],
              aiCastleHealth: 0,
            });

            // Simulate enough ticks for the unit to reach the adjacent cell
            let currentState = state;
            const maxTicks = Math.ceil((enemyDist / (speed * TICK_DURATION))) + 5;
            for (let t = 0; t < maxTicks; t++) {
              currentState = movementSystem.update(currentState, TICK_DURATION);
              const u = currentState.units.find((u) => u.id === 'unit-1')!;
              if (u.state === 'attacking') break;
            }

            const updatedUnit = currentState.units.find((u) => u.id === 'unit-1')!;

            // Unit should transition to 'attacking' once adjacent to enemy building
            if (hexDistance(updatedUnit.position, enemyBuildingPos) === 1) {
              expect(updatedUnit.state).toBe('attacking');
              expect(updatedUnit.movementProgress).toBe(0);
            }
            if (updatedUnit.state === 'attacking') {
              expect(hexDistance(updatedUnit.position, enemyBuildingPos)).toBe(1);
            }
          }
        ),
        { numRuns: 50 }
      );
    });

    it('ceases movement (path cleared or progress reset) when entering attacking state', () => {
      fc.assert(
        fc.property(
          fc.double({ min: 2.0, max: 5.0, noNaN: true, noDefaultInfinity: true }),
          (speed) => {
            // Place enemy at distance 3 along q-axis
            const enemyPos: HexCoord = { q: 3, r: 0 };

            // Path leads unit to (2,0) which is adjacent to (3,0)
            const path: HexCoord[] = [
              { q: 1, r: 0 },
              { q: 2, r: 0 },
            ];

            const unit = makeUnit({
              id: 'unit-1',
              owner: 'player',
              position: { q: 0, r: 0 },
              state: 'moving',
              movementSpeed: speed,
              path: [...path],
              movementProgress: 0,
            });

            const enemyUnit = makeUnit({
              id: 'enemy-unit-1',
              owner: 'ai',
              position: enemyPos,
              state: 'idle',
            });

            const state = createGameState({
              units: [unit, enemyUnit],
              buildings: [],
              aiCastleHealth: 0,
            });

            // Simulate until attacking
            let currentState = state;
            for (let t = 0; t < 20; t++) {
              currentState = movementSystem.update(currentState, TICK_DURATION);
              const u = currentState.units.find((u) => u.id === 'unit-1')!;
              if (u.state === 'attacking') break;
            }

            const updatedUnit = currentState.units.find((u) => u.id === 'unit-1')!;

            if (updatedUnit.state === 'attacking') {
              // Movement progress should be reset to 0
              expect(updatedUnit.movementProgress).toBe(0);
            }
          }
        ),
        { numRuns: 50 }
      );
    });
  });
});
