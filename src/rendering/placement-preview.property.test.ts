import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { PlacementPreview, hasMatchingTerrainInRadius } from './placement-preview';
import { HexRenderer } from './hex-renderer';
import {
  GameState,
  CardDefinition,
  HexCoord,
  HexBoard,
  HexCell,
  PlayerState,
  ResourcePool,
  PlayerId,
  TerrainType,
  ResourceType,
  Castle,
  CastleTypeDefinition,
  MatchStatistics,
} from '../core/types';
import { coordToKey } from '../core/hex-utils';
import { terrainToResource } from '../core/terrain-utils';

/**
 * Feature: visual-gameplay-enhancements
 * Property tests for terrain-aware placement validation in PlacementPreview.
 *
 * Validates: Requirements 3.1, 3.2, 3.3, 3.5, 3.7
 */

// --- Helpers ---

function mockContainer() {
  return {
    removeChildren: () => [],
    addChild: () => {},
  };
}

function createHexRenderer() {
  return new HexRenderer(mockContainer(), {
    baseHexSize: 40,
    offsetX: 400,
    offsetY: 350,
    boardSize: 11,
  });
}

// --- Arbitraries ---

/** All terrain types available in the game */
const ALL_TERRAINS: TerrainType[] = ['grass', 'food', 'trees', 'stone', 'iron', 'gold-vein', 'mana-crystal'];

/** Resource-yielding terrain types (excludes grass) */
const RESOURCE_TERRAINS: TerrainType[] = ['food', 'trees', 'stone', 'iron', 'gold-vein', 'mana-crystal'];

/** All resource types */
const ALL_RESOURCES: ResourceType[] = ['Food', 'Wood', 'Stone', 'Metal', 'Gold', 'Mana'];

/** Arbitrary terrain type */
const arbTerrain: fc.Arbitrary<TerrainType> = fc.constantFrom(...ALL_TERRAINS);

/** Arbitrary resource type */
const arbResourceType: fc.Arbitrary<ResourceType> = fc.constantFrom(...ALL_RESOURCES);

/** Arbitrary HexCoord within a reasonable range */
const arbHexCoord: fc.Arbitrary<HexCoord> = fc.record({
  q: fc.integer({ min: -4, max: 4 }),
  r: fc.integer({ min: -4, max: 4 }),
});

/** Arbitrary harvest radius in [1, 3] */
const arbHarvestRadius = fc.integer({ min: 1, max: 3 });

/** Arbitrary harvest entry */
const arbHarvestEntry: fc.Arbitrary<{ resourceType: ResourceType; harvestRate: number }> = fc.record({
  resourceType: arbResourceType,
  harvestRate: fc.integer({ min: 1, max: 5 }),
});

/** Generate a random board with 5-9 unique cells */
const arbBoard: fc.Arbitrary<{ cells: HexCell[]; coords: HexCoord[] }> = fc
  .integer({ min: 5, max: 9 })
  .chain((numCells) =>
    fc.tuple(
      fc.uniqueArray(
        fc.tuple(
          fc.integer({ min: -3, max: 3 }),
          fc.integer({ min: -3, max: 3 })
        ),
        { minLength: numCells, maxLength: numCells, comparator: (a, b) => a[0] === b[0] && a[1] === b[1] }
      ),
      fc.array(arbTerrain, { minLength: numCells, maxLength: numCells })
    ).map(([coordPairs, terrains]) => {
      const coords: HexCoord[] = coordPairs.map(([q, r]) => ({ q, r }));
      const cells: HexCell[] = coords.map((coord, i) => ({
        coord,
        terrain: terrains[i],
        resource: terrainToResource(terrains[i]),
        resourceAmount: 0,
        entityId: null,
      }));
      return { cells, coords };
    })
  );

/** Generate a resource building card (non-empty harvestEntries) */
const arbResourceCard: fc.Arbitrary<CardDefinition> = fc.tuple(
  fc.array(arbHarvestEntry, { minLength: 1, maxLength: 3 }),
  arbHarvestRadius,
  fc.constantFrom<ResourceType>('Food', 'Wood', 'Stone', 'Metal', 'Gold', 'Mana'),
  fc.integer({ min: 1, max: 5 })
).map(([harvestEntries, harvestRadius, costType, costAmount]) => ({
  id: 'resource-card',
  name: 'Resource Building',
  type: 'building' as const,
  costType,
  costAmount,
  visualAppearance: 'building-01',
  harvestRadius,
  harvestEntries,
  unitSpawnRate: 0,
  unitHealth: 0,
  unitAttackDamage: 0,
  unitMovementSpeed: 0,
  attributes: [],
}));

/** Generate a unit-producing card (empty harvestEntries) */
const arbUnitProducingCard: fc.Arbitrary<CardDefinition> = fc.tuple(
  fc.constantFrom<ResourceType>('Food', 'Wood', 'Stone', 'Metal', 'Gold', 'Mana'),
  fc.integer({ min: 1, max: 5 })
).map(([costType, costAmount]) => ({
  id: 'unit-card',
  name: 'Unit Building',
  type: 'unit-producing' as const,
  costType,
  costAmount,
  visualAppearance: 'barracks-01',
  harvestRadius: 0,
  harvestEntries: [],
  unitSpawnRate: 10,
  unitHealth: 50,
  unitAttackDamage: 10,
  unitMovementSpeed: 2,
  attributes: [],
}));

/** Build a GameState from cells with enough resources for any card */
function buildGameState(cells: HexCell[], costType: ResourceType, costAmount: number): GameState {
  const cellMap = new Map<string, HexCell>();
  for (const cell of cells) {
    cellMap.set(coordToKey(cell.coord), cell);
  }

  const board: HexBoard = {
    mapId: 'test-map',
    size: 11,
    cells: cellMap,
    playerTerritory: new Set<string>(),
    aiTerritory: new Set<string>(),
  };

  // Give the player enough resources to always afford the card
  const resources: ResourcePool = {
    Food: 100,
    Wood: 100,
    Stone: 100,
    Metal: 100,
    Gold: 100,
    Mana: 100,
  };

  const castle: Castle = {
    id: 'player-castle',
    owner: 'player',
    position: { q: 0, r: 10 },
    health: 1000,
    maxHealth: 1000,
    castleType: 'Wizard Tower',
  };

  const castleType: CastleTypeDefinition = {
    name: 'Wizard Tower',
    startingHealth: 800,
    unitTheme: 'mage',
    startingResources: { Gold: 11, Mana: 6 },
    passiveProduction: { Food: 1, Wood: 1, Stone: 1, Mana: 1, Gold: 1 },
    passiveBonus: { target: 'buildings', property: 'harvestRate', modifier: { type: 'multiplier', value: 1.25 } },
    drawRate: 12,
  };

  const playerState: PlayerState = {
    id: 'player',
    resources,
    hand: [],
    deck: [],
    castle,
    castleType,
    drawTimer: 0,
    passiveProductionActive: true,
  };

  const aiCastle: Castle = {
    id: 'ai-castle',
    owner: 'ai',
    position: { q: 0, r: -10 },
    health: 1000,
    maxHealth: 1000,
    castleType: 'Orc Den',
  };

  const aiCastleType: CastleTypeDefinition = {
    name: 'Orc Den',
    startingHealth: 700,
    unitTheme: 'orc',
    startingResources: { Gold: 15, Food: 5 },
    passiveProduction: { Food: 2, Wood: 2, Stone: 1 },
    passiveBonus: { target: 'units', property: 'attackDamage', modifier: { type: 'multiplier', value: 1.25 } },
    drawRate: 7,
  };

  const aiState: PlayerState = {
    id: 'ai',
    resources: { Food: 0, Wood: 0, Stone: 0, Metal: 0, Gold: 0, Mana: 0 },
    hand: [],
    deck: [],
    castle: aiCastle,
    castleType: aiCastleType,
    drawTimer: 0,
    passiveProductionActive: true,
  };

  const matchStatistics: MatchStatistics = {
    player: { buildingsProduced: 0, unitsProduced: 0, totalDamageDealt: 0 },
    ai: { buildingsProduced: 0, unitsProduced: 0, totalDamageDealt: 0 },
  };

  return {
    board,
    players: { player: playerState, ai: aiState },
    buildings: [],
    units: [],
    tickCount: 0,
    elapsedTime: 0,
    status: 'active',
    winner: null,
    matchStatistics,
  };
}

// --- Property Tests ---

describe('Feature: visual-gameplay-enhancements — Terrain-Aware Placement', () => {
  describe('Property 5: Resource building placement requires matching terrain within harvest radius', () => {
    /**
     * For any resource building card and for any candidate hex cell that passes
     * existing placement rules, the cell is valid for placement if and only if
     * at least one hex cell within the card's harvestRadius distance contains a
     * terrain type whose mapped resource matches at least one of the card's
     * harvestEntries resource types.
     *
     * **Validates: Requirements 3.1, 3.5, 3.7**
     */
    it('cell is valid iff matching terrain exists within harvest radius', () => {
      const hexRenderer = createHexRenderer();
      const preview = new PlacementPreview(hexRenderer, mockContainer(), mockContainer());

      fc.assert(
        fc.property(
          arbBoard,
          arbResourceCard,
          ({ cells, coords }, card) => {
            const state = buildGameState(cells, card.costType, card.costAmount);
            const validCells = preview.getValidPlacementCells(state, card, 'player');
            const validKeys = new Set(validCells.map(coordToKey));

            // For each cell on the board, verify the terrain-aware rule
            for (const cell of cells) {
              const key = coordToKey(cell.coord);

              // Check if the cell passes basic terrain validation (isTerrainValidForCard)
              // Resource buildings can only be placed on terrain that matches their harvest entries
              const terrainResource = terrainToResource(cell.terrain);
              const matchesCellTerrain = terrainResource !== null &&
                card.harvestEntries.some(e => e.resourceType === terrainResource);

              // If the cell's own terrain doesn't allow this card type (via isTerrainValidForCard),
              // it should not be in the valid set regardless
              if (!matchesCellTerrain) {
                expect(validKeys.has(key)).toBe(false);
                continue;
              }

              // Cell passes isTerrainValidForCard, now check hasMatchingTerrainInRadius
              const hasMatching = hasMatchingTerrainInRadius(
                cell.coord,
                card.harvestRadius,
                card.harvestEntries,
                state.board
              );

              // The cell should be in validCells iff hasMatchingTerrainInRadius is true
              expect(validKeys.has(key)).toBe(hasMatching);
            }
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  describe('Property 6: Terrain placement preserves existing validation rules (subset guarantee)', () => {
    /**
     * For any resource building card, the set of valid placement cells SHALL be
     * a subset of the cells that would be valid under existing placement rules alone
     * (cell exists, unoccupied, not enemy territory, sufficient resources).
     *
     * **Validates: Requirements 3.2**
     */
    it('terrain-filtered cells are a subset of basic-valid cells', () => {
      const hexRenderer = createHexRenderer();
      const preview = new PlacementPreview(hexRenderer, mockContainer(), mockContainer());

      fc.assert(
        fc.property(
          arbBoard,
          arbResourceCard,
          ({ cells }, card) => {
            const state = buildGameState(cells, card.costType, card.costAmount);

            // Get the actual terrain-filtered result
            const terrainFiltered = preview.getValidPlacementCells(state, card, 'player');
            const terrainFilteredKeys = new Set(terrainFiltered.map(coordToKey));

            // Compute the "basic valid" cells without terrain filtering:
            // cell exists, unoccupied, not in enemy territory, sufficient resources
            const basicValidKeys = new Set<string>();
            for (const cell of cells) {
              const key = coordToKey(cell.coord);
              const inEnemyTerritory = state.board.aiTerritory.has(key);
              const occupied = cell.entityId !== null;
              const hasResources = state.players['player'].resources[card.costType] >= card.costAmount;

              if (!inEnemyTerritory && !occupied && hasResources) {
                basicValidKeys.add(key);
              }
            }

            // Terrain-filtered set must be a subset of basic-valid set
            for (const key of terrainFilteredKeys) {
              expect(basicValidKeys.has(key)).toBe(true);
            }
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  describe('Property 7: Unit-producing cards bypass terrain filtering', () => {
    /**
     * For any unit-producing building card, the set of valid placement cells SHALL
     * equal the set produced by existing placement validation rules (no terrain
     * filtering applied).
     *
     * **Validates: Requirements 3.3**
     */
    it('unit-producing cards get all grass cells that pass basic validation', () => {
      const hexRenderer = createHexRenderer();
      const preview = new PlacementPreview(hexRenderer, mockContainer(), mockContainer());

      fc.assert(
        fc.property(
          arbBoard,
          arbUnitProducingCard,
          ({ cells }, card) => {
            const state = buildGameState(cells, card.costType, card.costAmount);

            const validCells = preview.getValidPlacementCells(state, card, 'player');
            const validKeys = new Set(validCells.map(coordToKey));

            // For unit-producing cards, terrain validation restricts to 'grass' only
            // (via isTerrainValidForCard). No additional terrain harvest-radius filtering applies.
            // Compute expected: cells that are grass, unoccupied, not enemy territory, sufficient resources
            const expectedKeys = new Set<string>();
            for (const cell of cells) {
              const key = coordToKey(cell.coord);
              const inEnemyTerritory = state.board.aiTerritory.has(key);
              const occupied = cell.entityId !== null;
              const hasResources = state.players['player'].resources[card.costType] >= card.costAmount;
              const isGrass = cell.terrain === 'grass';

              if (!inEnemyTerritory && !occupied && hasResources && isGrass) {
                expectedKeys.add(key);
              }
            }

            // Valid cells should exactly equal the expected set (no terrain harvest filtering)
            expect(validKeys.size).toBe(expectedKeys.size);
            for (const key of validKeys) {
              expect(expectedKeys.has(key)).toBe(true);
            }
            for (const key of expectedKeys) {
              expect(validKeys.has(key)).toBe(true);
            }
          }
        ),
        { numRuns: 100 }
      );
    });
  });
});
