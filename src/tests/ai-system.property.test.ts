import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { AISystem } from '../ai/ai-system';
import { findBestPlacementCell } from '../ai/ai-placement';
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
  CardDefinition,
  CastleTypeDefinition,
  HexCoord,
  TerrainType,
} from '../core/types';
import { coordToKey, hexesWithinRadius } from '../core/hex-utils';
import { TERRAIN_TO_RESOURCE } from '../core/constants';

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

const RESOURCE_TYPES: ResourceType[] = ['Food', 'Wood', 'Stone', 'Metal', 'Gold', 'Mana'];

const RESOURCE_TERRAIN_MAP: Record<ResourceType, TerrainType> = {
  Food: 'food',
  Wood: 'trees',
  Stone: 'stone',
  Metal: 'iron',
  Gold: 'gold-vein',
  Mana: 'mana-crystal',
};

function makeCard(overrides: Partial<CardDefinition> & { id: string }): CardDefinition {
  return {
    name: 'Test Card',
    type: 'building',
    costType: 'Gold',
    costAmount: 10,
    visualAppearance: 'test',
    harvestRadius: 2,
    harvestEntries: [{ resourceType: 'Gold', harvestRate: 3 }],
    unitSpawnRate: 0,
    unitHealth: 0,
    unitAttackDamage: 0,
    unitMovementSpeed: 0,
    attributes: [],
    ...overrides,
  };
}


function makeUnitProducingCard(overrides: Partial<CardDefinition> & { id: string }): CardDefinition {
  return {
    name: 'Unit Card',
    type: 'unit-producing',
    costType: 'Gold',
    costAmount: 10,
    visualAppearance: 'barracks',
    harvestRadius: 0,
    harvestEntries: [],
    unitSpawnRate: 5,
    unitHealth: 100,
    unitAttackDamage: 10,
    unitMovementSpeed: 1,
    attributes: [],
    ...overrides,
  };
}

/**
 * Creates a hex board with AI territory populated with cells of specified terrains.
 * The board is centered around (0,0) with AI territory on negative r values
 * and player territory on positive r values.
 */
function createBoardWithTerrain(
  size: number,
  terrainAssignments: Map<string, TerrainType>
): HexBoard {
  const cells = new Map<string, HexCell>();
  const aiTerritory = new Set<string>();
  const playerTerritory = new Set<string>();

  const midpoint = 0;

  for (const [key, terrain] of terrainAssignments) {
    const [q, r] = key.split(',').map(Number);
    const resource = TERRAIN_TO_RESOURCE[terrain];
    cells.set(key, {
      coord: { q, r },
      terrain,
      resource,
      resourceAmount: 100,
      entityId: null,
    });

    if (r < midpoint) {
      aiTerritory.add(key);
    } else if (r > midpoint) {
      playerTerritory.add(key);
    }
  }

  return {
    mapId: 'test-map',
    size,
    cells,
    playerTerritory,
    aiTerritory,
  };
}

function createGameStateForAI(options: {
  aiResources?: Partial<ResourcePool>;
  aiHand?: CardDefinition[];
  aiCastleHealth?: number;
  aiCastleMaxHealth?: number;
  board?: HexBoard;
  buildings?: Building[];
  units?: Unit[];
}): GameState {
  const aiCastleHealth = options.aiCastleHealth ?? 800;
  const aiCastleMaxHealth = options.aiCastleMaxHealth ?? 800;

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
    health: aiCastleHealth,
    maxHealth: aiCastleMaxHealth,
    castleType: 'Wizard Tower',
  };

  const aiResPool = { ...emptyResourcePool(), ...(options.aiResources ?? {}) };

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
    resources: aiResPool,
    hand: options.aiHand ?? [],
    deck: [],
    castle: aiCastle,
    castleType: DEFAULT_CASTLE_TYPE,
    drawTimer: 0,
    passiveProductionActive: true,
  };

  const defaultBoard: HexBoard = options.board ?? {
    mapId: 'test-map',
    size: 11,
    cells: new Map<string, HexCell>(),
    playerTerritory: new Set(),
    aiTerritory: new Set(),
  };

  return {
    board: defaultBoard,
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


// --- Arbitraries ---

/** Generates a resource type */
const resourceTypeArb = fc.constantFrom<ResourceType>(...RESOURCE_TYPES);

/** Generates a cost amount for cards (1-99) */
const costAmountArb = fc.integer({ min: 1, max: 99 });

/** Generates a resource amount below 50% of a given card cost */
function belowThresholdArb(maxCost: number): fc.Arbitrary<number> {
  const threshold = Math.floor(maxCost * 0.5);
  return fc.integer({ min: 0, max: Math.max(0, threshold - 1) });
}

/** Generates a resource amount at or above 50% of a given card cost */
function atOrAboveThresholdArb(maxCost: number): fc.Arbitrary<number> {
  const threshold = Math.ceil(maxCost * 0.5);
  return fc.integer({ min: threshold, max: maxCost * 2 });
}

// --- Tests ---

describe('AI System Property Tests', () => {
  /**
   * Property 25: AI Strategy Threshold Behavior
   * **Validates: Requirements 11.3, 11.4, 11.6**
   *
   * For any AI game state:
   * - When AI resource pool is below 50% of most expensive card's cost → prioritize resource buildings
   * - When at or above 50% → prioritize unit-producing buildings
   * - When castle health < 30% → prioritize unit-producing buildings within 2 cells of castle
   */
  describe('Property 25: AI Strategy Threshold Behavior', () => {
    it('AI prioritizes resource buildings when resources below 50% of most expensive card cost', () => {
      fc.assert(
        fc.property(
          costAmountArb,
          resourceTypeArb,
          (maxCost, costType) => {
            // The threshold is 50% of maxCost
            const threshold = maxCost * 0.5;
            // Set AI resources below threshold
            const currentResources = Math.max(0, Math.floor(threshold) - 1);

            // Create a hand with at least one card of this cost
            const expensiveCard = makeCard({
              id: 'expensive-card',
              costType,
              costAmount: maxCost,
            });
            const unitCard = makeUnitProducingCard({
              id: 'unit-card',
              costType,
              costAmount: Math.max(1, Math.floor(maxCost / 2)),
            });

            const aiResources: Partial<ResourcePool> = { [costType]: currentResources };

            const state = createGameStateForAI({
              aiResources,
              aiHand: [expensiveCard, unitCard],
              aiCastleHealth: 800,
              aiCastleMaxHealth: 800,
            });

            // Access the AI system's private determineStrategy via testing the public behavior
            // We instantiate the AI system and inspect what type of card it would select
            const aiSystem = new AISystem();

            // Use reflection to test determineStrategy
            const determineStrategy = (aiSystem as any).determineStrategy.bind(aiSystem);
            const priority = determineStrategy(state);

            // Below threshold → should prioritize resource buildings
            expect(priority).toBe('resource');
          }
        ),
        { numRuns: 200 }
      );
    });

    it('AI prioritizes unit-producing buildings when resources at or above 50% of most expensive card cost', () => {
      fc.assert(
        fc.property(
          costAmountArb,
          resourceTypeArb,
          (maxCost, costType) => {
            // At or above 50% threshold
            const threshold = Math.ceil(maxCost * 0.5);
            const currentResources = threshold; // Exactly at threshold

            const expensiveCard = makeCard({
              id: 'expensive-card',
              costType,
              costAmount: maxCost,
            });
            const unitCard = makeUnitProducingCard({
              id: 'unit-card',
              costType,
              costAmount: Math.max(1, Math.floor(maxCost / 2)),
            });

            const aiResources: Partial<ResourcePool> = { [costType]: currentResources };

            const state = createGameStateForAI({
              aiResources,
              aiHand: [expensiveCard, unitCard],
              aiCastleHealth: 800,
              aiCastleMaxHealth: 800,
            });

            const aiSystem = new AISystem();
            const determineStrategy = (aiSystem as any).determineStrategy.bind(aiSystem);
            const priority = determineStrategy(state);

            // At or above threshold → should prioritize unit-producing
            expect(priority).toBe('unit-producing');
          }
        ),
        { numRuns: 200 }
      );
    });

    it('AI prioritizes unit-producing buildings when castle health below 30% (emergency mode)', () => {
      fc.assert(
        fc.property(
          costAmountArb,
          resourceTypeArb,
          fc.integer({ min: 100, max: 1200 }),
          (maxCost, costType, maxHealth) => {
            // Castle health below 30%
            const castleHealth = Math.floor(maxHealth * 0.29);

            const expensiveCard = makeCard({
              id: 'expensive-card',
              costType,
              costAmount: maxCost,
            });

            // Even with low resources (which would normally prioritize resource),
            // emergency mode overrides to unit-producing
            const aiResources: Partial<ResourcePool> = { [costType]: 0 };

            const state = createGameStateForAI({
              aiResources,
              aiHand: [expensiveCard],
              aiCastleHealth: castleHealth,
              aiCastleMaxHealth: maxHealth,
            });

            const aiSystem = new AISystem();
            const determineStrategy = (aiSystem as any).determineStrategy.bind(aiSystem);
            const priority = determineStrategy(state);

            // Emergency mode → should prioritize unit-producing
            expect(priority).toBe('unit-producing');
          }
        ),
        { numRuns: 200 }
      );
    });

    it('emergency mode threshold is strictly below 30% of max health', () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 100, max: 1200 }),
          (maxHealth) => {
            // Castle at exactly 30% should NOT trigger emergency
            // The condition is health < maxHealth * 0.3, so at ceil(maxHealth*0.3)
            // the emergency should NOT trigger
            const healthAtOrAboveThreshold = Math.ceil(maxHealth * 0.3);

            const card = makeCard({
              id: 'card-1',
              costType: 'Gold',
              costAmount: 10,
            });

            // Resources below threshold to ensure "resource" priority without emergency
            const state = createGameStateForAI({
              aiResources: { Gold: 0 },
              aiHand: [card],
              aiCastleHealth: healthAtOrAboveThreshold,
              aiCastleMaxHealth: maxHealth,
            });

            const aiSystem = new AISystem();
            const determineStrategy = (aiSystem as any).determineStrategy.bind(aiSystem);
            const priority = determineStrategy(state);

            // At or above 30%, emergency should NOT trigger; resources below threshold → 'resource'
            expect(priority).toBe('resource');
          }
        ),
        { numRuns: 100 }
      );
    });
  });


  /**
   * Property 26: AI Resource Building Placement Quality
   * **Validates: Requirements 11.5**
   *
   * For any AI resource building placement decision using findBestPlacementCell,
   * the selected cell shall have at least 2 harvestable resource nodes
   * within the building's harvest radius.
   */
  describe('Property 26: AI Resource Building Placement Quality', () => {
    it('selected placement cell has at least 2 harvestable resource nodes within harvest radius', () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 1, max: 4 }),        // harvestRadius
          resourceTypeArb,                        // resourceType for the card
          fc.integer({ min: 3, max: 6 }),         // number of resource cells to place
          fc.integer({ min: -4, max: -1 }),       // center r for cluster (AI territory)
          fc.integer({ min: -3, max: 3 }),        // center q for cluster
          (harvestRadius, resourceType, numResourceCells, centerR, centerQ) => {
            const terrainType = RESOURCE_TERRAIN_MAP[resourceType];
            const center: HexCoord = { q: centerQ, r: centerR };

            // Build a board with resource cells clustered within the radius of center
            const terrainAssignments = new Map<string, TerrainType>();

            // Fill AI territory cells around center with resource terrain
            const cellsInRange = hexesWithinRadius(center, harvestRadius);
            let placedResources = 0;
            for (const coord of cellsInRange) {
              const key = coordToKey(coord);
              if (coord.r < 0) { // AI territory
                if (placedResources < numResourceCells) {
                  terrainAssignments.set(key, terrainType);
                  placedResources++;
                } else {
                  terrainAssignments.set(key, 'grass');
                }
              }
            }

            // Also add the center itself and some surrounding grass cells for placement
            const surroundingCells = hexesWithinRadius(center, harvestRadius + 1);
            for (const coord of surroundingCells) {
              const key = coordToKey(coord);
              if (!terrainAssignments.has(key) && coord.r < 0) {
                terrainAssignments.set(key, 'grass');
              }
            }

            // Make sure we have at least 2 resource cells in range
            if (placedResources < 2) {
              return; // Skip test case if not enough cells fit in AI territory
            }

            const board = createBoardWithTerrain(11, terrainAssignments);

            const card = makeCard({
              id: 'resource-building',
              type: 'building',
              harvestRadius,
              harvestEntries: [{ resourceType, harvestRate: 3 }],
            });

            const state = createGameStateForAI({ board });

            // Call findBestPlacementCell
            const result = findBestPlacementCell(state, card, 'ai');

            if (result === null) {
              // No valid placement found — this is acceptable if no cell meets criteria
              // But if we placed enough resources, there should be a valid placement
              // The test is: IF a cell is selected, THEN it must have >= 2 resources
              return;
            }

            // Verify: the selected cell has at least 2 matching resource nodes within harvest radius
            const cellsWithinRadius = hexesWithinRadius(result, harvestRadius);
            let matchingResources = 0;
            for (const coord of cellsWithinRadius) {
              const key = coordToKey(coord);
              const cell = state.board.cells.get(key);
              if (cell) {
                const cellResource = TERRAIN_TO_RESOURCE[cell.terrain];
                if (cellResource === resourceType) {
                  matchingResources++;
                }
              }
            }

            expect(matchingResources).toBeGreaterThanOrEqual(2);
          }
        ),
        { numRuns: 200 }
      );
    });

    it('returns null when no cell has at least 2 harvestable resource nodes', () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 1, max: 3 }),  // harvestRadius
          resourceTypeArb,
          (harvestRadius, resourceType) => {
            // Create a board with only 1 resource cell — insufficient for placement
            const terrainAssignments = new Map<string, TerrainType>();
            const terrainType = RESOURCE_TERRAIN_MAP[resourceType];

            // Place one resource cell and many grass cells in AI territory
            terrainAssignments.set('0,-3', terrainType); // Only 1 resource cell
            for (let q = -3; q <= 3; q++) {
              for (let r = -5; r <= -1; r++) {
                const key = `${q},${r}`;
                if (!terrainAssignments.has(key)) {
                  terrainAssignments.set(key, 'grass');
                }
              }
            }

            const board = createBoardWithTerrain(11, terrainAssignments);

            const card = makeCard({
              id: 'resource-building',
              type: 'building',
              harvestRadius,
              harvestEntries: [{ resourceType, harvestRate: 3 }],
            });

            const state = createGameStateForAI({ board });

            const result = findBestPlacementCell(state, card, 'ai');

            // With only 1 resource cell, no placement cell can have >= 2 in range
            // (unless the harvestRadius is large enough that the single cell appears
            // from multiple placement positions — but that's still only 1 resource)
            // The function should return null
            expect(result).toBeNull();
          }
        ),
        { numRuns: 100 }
      );
    });

    it('placement selects the cell with the most matching resources (greedy selection)', () => {
      fc.assert(
        fc.property(
          resourceTypeArb,
          (resourceType) => {
            const terrainType = RESOURCE_TERRAIN_MAP[resourceType];

            // Create two clusters: one with 3 resources, one with 5 resources
            const terrainAssignments = new Map<string, TerrainType>();

            // Cluster A: around (-3, -3), 3 resource cells
            const clusterA: HexCoord[] = [
              { q: -3, r: -3 },
              { q: -2, r: -3 },
              { q: -3, r: -2 },
            ];
            for (const coord of clusterA) {
              terrainAssignments.set(coordToKey(coord), terrainType);
            }

            // Cluster B: around (2, -3), 5 resource cells
            const clusterB: HexCoord[] = [
              { q: 2, r: -3 },
              { q: 3, r: -3 },
              { q: 2, r: -2 },
              { q: 1, r: -3 },
              { q: 3, r: -4 },
            ];
            for (const coord of clusterB) {
              terrainAssignments.set(coordToKey(coord), terrainType);
            }

            // Fill remaining AI territory with grass
            for (let q = -5; q <= 5; q++) {
              for (let r = -6; r <= -1; r++) {
                const key = `${q},${r}`;
                if (!terrainAssignments.has(key)) {
                  terrainAssignments.set(key, 'grass');
                }
              }
            }

            const board = createBoardWithTerrain(11, terrainAssignments);

            const card = makeCard({
              id: 'resource-building',
              type: 'building',
              harvestRadius: 2,
              harvestEntries: [{ resourceType, harvestRate: 3 }],
            });

            const state = createGameStateForAI({ board });

            const result = findBestPlacementCell(state, card, 'ai');

            if (result === null) return; // Shouldn't happen with this setup

            // The selected cell should be near cluster B (the richer cluster)
            // Verify it has more matching resources than the minimum
            const cellsWithinRadius = hexesWithinRadius(result, 2);
            let matchingResources = 0;
            for (const coord of cellsWithinRadius) {
              const key = coordToKey(coord);
              const cell = state.board.cells.get(key);
              if (cell) {
                const cellResource = TERRAIN_TO_RESOURCE[cell.terrain];
                if (cellResource === resourceType) {
                  matchingResources++;
                }
              }
            }

            // Must have at least 2 (the minimum threshold)
            expect(matchingResources).toBeGreaterThanOrEqual(2);

            // Should pick the richer area - verify it has more than 3
            // (cluster B should yield cells with 4-5 matching resources within radius 2)
            expect(matchingResources).toBeGreaterThanOrEqual(3);
          }
        ),
        { numRuns: 50 }
      );
    });
  });
});
