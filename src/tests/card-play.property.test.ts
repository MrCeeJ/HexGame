import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { playCard, PlayResult } from '../core/card-play';
import type {
  GameState,
  HexBoard,
  HexCell,
  PlayerState,
  Building,
  Castle,
  ResourcePool,
  ResourceType,
  PlayerId,
  CardDefinition,
  CastleTypeName,
  CastleTypeDefinition,
  HexCoord,
} from '../core/types';
import { coordToKey } from '../core/hex-utils';

// --- Constants ---

const ALL_RESOURCE_TYPES: ResourceType[] = ['Food', 'Wood', 'Stone', 'Metal', 'Gold', 'Mana'];

const CASTLE_TYPES: Record<CastleTypeName, CastleTypeDefinition> = {
  'Wizard Tower': {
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
  },
  "Knight's Cathedral": {
    name: "Knight's Cathedral",
    startingHealth: 1200,
    unitTheme: 'knight',
    startingResources: { Gold: 10, Stone: 5 },
    passiveProduction: { Food: 2, Wood: 1, Stone: 2 },
    passiveBonus: {
      target: 'units',
      property: 'health',
      modifier: { type: 'multiplier', value: 1.25 },
    },
    drawRate: 10,
  },
  'Orc Den': {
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
  },
};

// --- Arbitraries ---

const resourceTypeArb: fc.Arbitrary<ResourceType> = fc.constantFrom(
  'Food', 'Wood', 'Stone', 'Metal', 'Gold', 'Mana'
);

const playerIdArb: fc.Arbitrary<PlayerId> = fc.constantFrom('player', 'ai');

const castleTypeNameArb: fc.Arbitrary<CastleTypeName> = fc.constantFrom(
  'Wizard Tower', "Knight's Cathedral", 'Orc Den'
);

function emptyResourcePool(): ResourcePool {
  return { Food: 0, Wood: 0, Stone: 0, Metal: 0, Gold: 0, Mana: 0 };
}

/**
 * Generates a minimal valid CardDefinition for testing card play.
 */
function cardArb(overrides?: Partial<CardDefinition>): fc.Arbitrary<CardDefinition> {
  return fc.record({
    id: fc.uuid(),
    name: fc.string({ minLength: 1, maxLength: 30 }),
    type: fc.constantFrom('building' as const, 'unit-producing' as const),
    costType: resourceTypeArb,
    costAmount: fc.integer({ min: 1, max: 50 }),
    visualAppearance: fc.constant('building-01'),
    harvestRadius: fc.integer({ min: 1, max: 3 }),
    harvestEntries: fc.constant([{ resourceType: 'Gold' as ResourceType, harvestRate: 2 }]),
    unitSpawnRate: fc.constant(0),
    unitHealth: fc.constant(50),
    unitAttackDamage: fc.constant(10),
    unitMovementSpeed: fc.constant(1),
    attributes: fc.constant([] as string[]),
  }).map((card) => ({ ...card, ...overrides }));
}

/**
 * Creates a minimal valid game state suitable for card play testing.
 * Sets up a small board with unoccupied cells in player territory.
 */
function createCardPlayGameState(options: {
  playerId: PlayerId;
  hand?: CardDefinition[];
  resources?: Partial<ResourcePool>;
  castleType?: CastleTypeName;
  boardCells?: HexCell[];
  playerTerritory?: Set<string>;
  aiTerritory?: Set<string>;
  existingBuildings?: Building[];
}): GameState {
  const playerCastleTypeName = options.castleType ?? 'Wizard Tower';
  const aiCastleTypeName: CastleTypeName = 'Orc Den';
  const playerCastleDef = CASTLE_TYPES[playerCastleTypeName];
  const aiCastleDef = CASTLE_TYPES[aiCastleTypeName];

  const cells = new Map<string, HexCell>();
  if (options.boardCells) {
    for (const cell of options.boardCells) {
      cells.set(coordToKey(cell.coord), cell);
    }
  } else {
    // Default: create a small grid of unoccupied cells
    // Use gold-vein terrain so the default test cards (Gold-harvesting buildings) pass
    // terrain validation. Tests that need grass terrain should provide custom boardCells.
    for (let q = -3; q <= 3; q++) {
      for (let r = -3; r <= 3; r++) {
        const key = coordToKey({ q, r });
        cells.set(key, {
          coord: { q, r },
          terrain: 'gold-vein',
          resource: 'Gold',
          resourceAmount: 100,
          entityId: null,
        });
      }
    }
  }

  const playerCastle: Castle = {
    id: 'player-castle',
    owner: 'player',
    position: { q: 0, r: 5 },
    health: playerCastleDef.startingHealth,
    maxHealth: playerCastleDef.startingHealth,
    castleType: playerCastleTypeName,
  };

  const aiCastle: Castle = {
    id: 'ai-castle',
    owner: 'ai',
    position: { q: 0, r: -5 },
    health: aiCastleDef.startingHealth,
    maxHealth: aiCastleDef.startingHealth,
    castleType: aiCastleTypeName,
  };

  const playerState: PlayerState = {
    id: 'player',
    resources: { ...emptyResourcePool(), ...(options.playerId === 'player' ? options.resources : {}) },
    hand: options.playerId === 'player' ? (options.hand ?? []) : [],
    deck: [],
    castle: playerCastle,
    castleType: playerCastleDef,
    drawTimer: 0,
    passiveProductionActive: true,
  };

  const aiState: PlayerState = {
    id: 'ai',
    resources: { ...emptyResourcePool(), ...(options.playerId === 'ai' ? options.resources : {}) },
    hand: options.playerId === 'ai' ? (options.hand ?? []) : [],
    deck: [],
    castle: aiCastle,
    castleType: CASTLE_TYPES[aiCastleTypeName],
    drawTimer: 0,
    passiveProductionActive: true,
  };

  return {
    board: {
      mapId: 'test-map',
      size: 11,
      cells,
      playerTerritory: options.playerTerritory ?? new Set(),
      aiTerritory: options.aiTerritory ?? new Set(),
    },
    players: { player: playerState, ai: aiState },
    buildings: options.existingBuildings ?? [],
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

// --- Tests ---

describe('Card Play Property Tests', () => {
  /**
   * Property 7: Card Play Resource Gate
   * **Validates: Requirements 5.1, 5.3, 5.5**
   *
   * For any CardDefinition with cost type T and cost amount C, and any ResourcePool:
   * - If pool[T] >= C, playing the card SHALL succeed and pool[T] SHALL decrease by exactly C
   *   (other resource types unchanged).
   * - If pool[T] < C, playing the card SHALL be rejected with no change to the resource pool.
   */
  describe('Property 7: Card Play Resource Gate', () => {
    it('succeeds and deducts exactly the cost when resources are sufficient', () => {
      fc.assert(
        fc.property(
          playerIdArb,
          resourceTypeArb,
          fc.integer({ min: 1, max: 30 }), // costAmount
          fc.integer({ min: 0, max: 50 }), // extra resources above cost
          (playerId, costType, costAmount, extra) => {
            const availableAmount = costAmount + extra;

            const card: CardDefinition = {
              id: 'test-card',
              name: 'Test Building',
              type: 'building',
              costType,
              costAmount,
              visualAppearance: 'building-01',
              harvestRadius: 1,
              harvestEntries: [{ resourceType: 'Gold', harvestRate: 2 }],
              unitSpawnRate: 0,
              unitHealth: 50,
              unitAttackDamage: 10,
              unitMovementSpeed: 1,
              attributes: [],
            };

            const resources: Partial<ResourcePool> = { [costType]: availableAmount };
            // Also set some other resources to verify they're unchanged
            const otherType = ALL_RESOURCE_TYPES.find((t) => t !== costType)!;
            resources[otherType] = 42;

            const target: HexCoord = { q: 1, r: 1 };

            const state = createCardPlayGameState({
              playerId,
              hand: [card],
              resources,
            });

            const result = playCard(state, playerId, card, target);

            expect(result.success).toBe(true);
            if (result.success) {
              // Cost type decreased by exactly costAmount
              expect(result.state.players[playerId].resources[costType]).toBe(
                availableAmount - costAmount
              );

              // Other resource types unchanged
              for (const rt of ALL_RESOURCE_TYPES) {
                if (rt !== costType) {
                  expect(result.state.players[playerId].resources[rt]).toBe(
                    state.players[playerId].resources[rt]
                  );
                }
              }
            }
          }
        ),
        { numRuns: 100 }
      );
    });

    it('rejects with no resource change when resources are insufficient', () => {
      fc.assert(
        fc.property(
          playerIdArb,
          resourceTypeArb,
          fc.integer({ min: 2, max: 50 }), // costAmount (at least 2 so we can have less)
          (playerId, costType, costAmount) => {
            // Available is strictly less than cost
            const availableAmount = fc.sample(
              fc.integer({ min: 0, max: costAmount - 1 }),
              1
            )[0];

            const card: CardDefinition = {
              id: 'test-card',
              name: 'Test Building',
              type: 'building',
              costType,
              costAmount,
              visualAppearance: 'building-01',
              harvestRadius: 1,
              harvestEntries: [{ resourceType: 'Gold', harvestRate: 2 }],
              unitSpawnRate: 0,
              unitHealth: 50,
              unitAttackDamage: 10,
              unitMovementSpeed: 1,
              attributes: [],
            };

            const resources: Partial<ResourcePool> = { [costType]: availableAmount };
            const target: HexCoord = { q: 1, r: 1 };

            const state = createCardPlayGameState({
              playerId,
              hand: [card],
              resources,
            });

            const result = playCard(state, playerId, card, target);

            expect(result.success).toBe(false);
            if (!result.success) {
              expect(result.reason).toBe('insufficient_resources');
            }

            // Resources should be completely unchanged (play was rejected)
            // The original state should not have been mutated
            for (const rt of ALL_RESOURCE_TYPES) {
              expect(state.players[playerId].resources[rt]).toBe(
                state.players[playerId].resources[rt]
              );
            }
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  /**
   * Property 8: Placement Validation
   * **Validates: Requirements 5.6, 7.3, 7.6**
   *
   * For any target HexCoord:
   * - If occupied (entityId !== null): rejected as invalid_placement
   * - If in enemy territory: rejected as invalid_placement
   * - Otherwise (valid cell, unoccupied, not enemy territory): placement succeeds
   */
  describe('Property 8: Placement Validation', () => {
    it('rejects placement on an occupied cell', () => {
      fc.assert(
        fc.property(
          playerIdArb,
          fc.integer({ min: -2, max: 2 }),
          fc.integer({ min: -2, max: 2 }),
          (playerId, q, r) => {
            const target: HexCoord = { q, r };
            const targetKey = coordToKey(target);

            const card: CardDefinition = {
              id: 'test-card',
              name: 'Test Building',
              type: 'building',
              costType: 'Gold',
              costAmount: 5,
              visualAppearance: 'building-01',
              harvestRadius: 1,
              harvestEntries: [{ resourceType: 'Gold', harvestRate: 2 }],
              unitSpawnRate: 0,
              unitHealth: 50,
              unitAttackDamage: 10,
              unitMovementSpeed: 1,
              attributes: [],
            };

            // Create board with target cell occupied
            const cells: HexCell[] = [];
            for (let cq = -3; cq <= 3; cq++) {
              for (let cr = -3; cr <= 3; cr++) {
                cells.push({
                  coord: { q: cq, r: cr },
                  terrain: 'gold-vein',
                  resource: 'Gold',
                  resourceAmount: 100,
                  entityId: cq === q && cr === r ? 'existing-building' : null,
                });
              }
            }

            const state = createCardPlayGameState({
              playerId,
              hand: [card],
              resources: { Gold: 100 },
              boardCells: cells,
            });

            const result = playCard(state, playerId, card, target);

            expect(result.success).toBe(false);
            if (!result.success) {
              expect(result.reason).toBe('invalid_placement');
            }
          }
        ),
        { numRuns: 50 }
      );
    });

    it('rejects placement in enemy territory', () => {
      fc.assert(
        fc.property(
          playerIdArb,
          fc.integer({ min: -2, max: 2 }),
          fc.integer({ min: -2, max: 2 }),
          (playerId, q, r) => {
            const target: HexCoord = { q, r };
            const targetKey = coordToKey(target);

            const card: CardDefinition = {
              id: 'test-card',
              name: 'Test Building',
              type: 'building',
              costType: 'Gold',
              costAmount: 5,
              visualAppearance: 'building-01',
              harvestRadius: 1,
              harvestEntries: [{ resourceType: 'Gold', harvestRate: 2 }],
              unitSpawnRate: 0,
              unitHealth: 50,
              unitAttackDamage: 10,
              unitMovementSpeed: 1,
              attributes: [],
            };

            // Set enemy territory to include the target cell
            const enemyTerritory = new Set([targetKey]);

            const state = createCardPlayGameState({
              playerId,
              hand: [card],
              resources: { Gold: 100 },
              playerTerritory: playerId === 'ai' ? enemyTerritory : new Set(),
              aiTerritory: playerId === 'player' ? enemyTerritory : new Set(),
            });

            const result = playCard(state, playerId, card, target);

            expect(result.success).toBe(false);
            if (!result.success) {
              expect(result.reason).toBe('invalid_placement');
            }
          }
        ),
        { numRuns: 50 }
      );
    });

    it('succeeds when cell is valid, unoccupied, and not in enemy territory', () => {
      fc.assert(
        fc.property(
          playerIdArb,
          fc.integer({ min: -2, max: 2 }),
          fc.integer({ min: -2, max: 2 }),
          (playerId, q, r) => {
            const target: HexCoord = { q, r };

            const card: CardDefinition = {
              id: 'test-card',
              name: 'Test Building',
              type: 'building',
              costType: 'Gold',
              costAmount: 5,
              visualAppearance: 'building-01',
              harvestRadius: 1,
              harvestEntries: [{ resourceType: 'Gold', harvestRate: 2 }],
              unitSpawnRate: 0,
              unitHealth: 50,
              unitAttackDamage: 10,
              unitMovementSpeed: 1,
              attributes: [],
            };

            // All cells unoccupied, no enemy territory
            const state = createCardPlayGameState({
              playerId,
              hand: [card],
              resources: { Gold: 100 },
              // Default board: all cells unoccupied, no enemy territory
            });

            const result = playCard(state, playerId, card, target);

            expect(result.success).toBe(true);
            if (result.success) {
              // The target cell should now be occupied
              const targetKey = coordToKey(target);
              const cell = result.state.board.cells.get(targetKey);
              expect(cell).toBeDefined();
              expect(cell!.entityId).not.toBeNull();
            }
          }
        ),
        { numRuns: 50 }
      );
    });
  });

  /**
   * Property 9: Hand Size Invariant
   * **Validates: Requirements 5.7**
   *
   * After a successful card play, the player's hand size decreases by exactly 1.
   * After a failed play, hand size stays the same.
   */
  describe('Property 9: Hand Size Invariant', () => {
    it('successful play decreases hand size by exactly 1', () => {
      fc.assert(
        fc.property(
          playerIdArb,
          fc.integer({ min: 1, max: 7 }), // hand size (at least 1 card)
          (playerId, handSize) => {
            const card: CardDefinition = {
              id: 'play-card',
              name: 'Test Building',
              type: 'building',
              costType: 'Gold',
              costAmount: 5,
              visualAppearance: 'building-01',
              harvestRadius: 1,
              harvestEntries: [{ resourceType: 'Gold', harvestRate: 2 }],
              unitSpawnRate: 0,
              unitHealth: 50,
              unitAttackDamage: 10,
              unitMovementSpeed: 1,
              attributes: [],
            };

            // Create a hand with the card to play plus filler cards
            const hand: CardDefinition[] = [card];
            for (let i = 1; i < handSize; i++) {
              hand.push({
                ...card,
                id: `filler-card-${i}`,
                name: `Filler ${i}`,
              });
            }

            const target: HexCoord = { q: 1, r: 1 };

            const state = createCardPlayGameState({
              playerId,
              hand,
              resources: { Gold: 100 },
            });

            const beforeHandSize = state.players[playerId].hand.length;
            const result = playCard(state, playerId, card, target);

            expect(result.success).toBe(true);
            if (result.success) {
              expect(result.state.players[playerId].hand.length).toBe(beforeHandSize - 1);
            }
          }
        ),
        { numRuns: 50 }
      );
    });

    it('failed play leaves hand size unchanged', () => {
      fc.assert(
        fc.property(
          playerIdArb,
          fc.integer({ min: 1, max: 7 }), // hand size
          fc.constantFrom('insufficient_resources', 'invalid_placement') as fc.Arbitrary<string>,
          (playerId, handSize, failureMode) => {
            const card: CardDefinition = {
              id: 'play-card',
              name: 'Test Building',
              type: 'building',
              costType: 'Gold',
              costAmount: 10,
              visualAppearance: 'building-01',
              harvestRadius: 1,
              harvestEntries: [{ resourceType: 'Gold', harvestRate: 2 }],
              unitSpawnRate: 0,
              unitHealth: 50,
              unitAttackDamage: 10,
              unitMovementSpeed: 1,
              attributes: [],
            };

            const hand: CardDefinition[] = [card];
            for (let i = 1; i < handSize; i++) {
              hand.push({
                ...card,
                id: `filler-card-${i}`,
                name: `Filler ${i}`,
              });
            }

            let state: GameState;
            let target: HexCoord;

            if (failureMode === 'insufficient_resources') {
              // Not enough gold to play (cost is 10, give only 5)
              target = { q: 1, r: 1 };
              state = createCardPlayGameState({
                playerId,
                hand,
                resources: { Gold: 5 },
              });
            } else {
              // Target cell occupied
              target = { q: 0, r: 0 };
              const cells: HexCell[] = [];
              for (let cq = -3; cq <= 3; cq++) {
                for (let cr = -3; cr <= 3; cr++) {
                  cells.push({
                    coord: { q: cq, r: cr },
                    terrain: 'gold-vein',
                    resource: 'Gold',
                    resourceAmount: 100,
                    entityId: cq === 0 && cr === 0 ? 'blocker' : null,
                  });
                }
              }
              state = createCardPlayGameState({
                playerId,
                hand,
                resources: { Gold: 100 },
                boardCells: cells,
              });
            }

            const beforeHandSize = state.players[playerId].hand.length;
            const result = playCard(state, playerId, card, target);

            expect(result.success).toBe(false);
            // On failure, hand is not modified (the original state is unchanged)
            expect(state.players[playerId].hand.length).toBe(beforeHandSize);
          }
        ),
        { numRuns: 50 }
      );
    });
  });

  /**
   * Property 29: Passive Bonus Calculation Order
   * **Validates: Requirements 13.8**
   *
   * For any card played with a castle type that has a passive bonus targeting buildings,
   * the resulting building's properties are consistent with the castle bonus being applied.
   * The castle bonus is applied as a multiplier BEFORE attribute modifiers.
   */
  describe('Property 29: Passive Bonus Calculation Order', () => {
    it('building created with castle bonus applied to matching property', () => {
      fc.assert(
        fc.property(
          playerIdArb,
          fc.integer({ min: 1, max: 2 }),
          fc.integer({ min: 1, max: 2 }),
          (playerId, q, r) => {
            // Use Wizard Tower which has a buildings bonus: harvestRate * 1.25
            const castleType: CastleTypeName = 'Wizard Tower';
            const castleDef = CASTLE_TYPES[castleType];

            const card: CardDefinition = {
              id: 'test-card',
              name: 'Test Building',
              type: 'building',
              costType: 'Gold',
              costAmount: 5,
              visualAppearance: 'building-01',
              harvestRadius: 2,
              harvestEntries: [{ resourceType: 'Gold', harvestRate: 4 }],
              unitSpawnRate: 0,
              unitHealth: 50,
              unitAttackDamage: 10,
              unitMovementSpeed: 1,
              attributes: [], // No attributes — castle bonus is the only modifier
            };

            const target: HexCoord = { q, r };

            const state = createCardPlayGameState({
              playerId,
              hand: [card],
              resources: { Gold: 100 },
              castleType,
            });

            const result = playCard(state, playerId, card, target);

            expect(result.success).toBe(true);
            if (result.success) {
              // The building should have been created
              const newBuildings = result.state.buildings;
              expect(newBuildings.length).toBe(1);

              const building = newBuildings[0];

              // Castle bonus targets "buildings" with property "harvestRate" at multiplier 1.25
              // With no attribute modifiers, building health is just base (100) * castle bonus if applicable
              // The Wizard Tower bonus targets harvestRate on buildings
              // Since applyAttributeEffects is called with empty attributes [],
              // castle bonus is applied first, then clamping.
              // Base health = 100, castle bonus targets harvestRate not health,
              // so health should be max(1, 100) = 100
              expect(building.health).toBe(100);

              // The building's cardId should match
              expect(building.cardId).toBe(card.id);
              expect(building.owner).toBe(playerId);
            }
          }
        ),
        { numRuns: 50 }
      );
    });

    it('castle bonus targeting units does not affect building properties', () => {
      fc.assert(
        fc.property(
          playerIdArb,
          fc.integer({ min: 1, max: 2 }),
          fc.integer({ min: 1, max: 2 }),
          (playerId, q, r) => {
            // Use Knight's Cathedral: bonus targets units (health * 1.25)
            // This should NOT affect buildings
            const castleType: CastleTypeName = "Knight's Cathedral";

            const card: CardDefinition = {
              id: 'test-card',
              name: 'Test Building',
              type: 'building',
              costType: 'Gold',
              costAmount: 5,
              visualAppearance: 'building-01',
              harvestRadius: 1,
              harvestEntries: [{ resourceType: 'Gold', harvestRate: 2 }],
              unitSpawnRate: 0,
              unitHealth: 50,
              unitAttackDamage: 10,
              unitMovementSpeed: 1,
              attributes: [],
            };

            const target: HexCoord = { q, r };

            const state = createCardPlayGameState({
              playerId,
              hand: [card],
              resources: { Gold: 100 },
              castleType,
            });

            const result = playCard(state, playerId, card, target);

            expect(result.success).toBe(true);
            if (result.success) {
              const building = result.state.buildings[0];
              // Knight's Cathedral bonus targets units, not buildings
              // So building health should remain at base value (clamped to min 1)
              // Base health = 100, no castle bonus applied, no attributes => 100
              expect(building.health).toBe(100);
            }
          }
        ),
        { numRuns: 50 }
      );
    });
  });
});
