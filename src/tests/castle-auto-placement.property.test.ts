import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { initializeGameSession, GameSessionConfig } from '../core/game-session';
import { coordToKey } from '../core/hex-utils';
import type {
  CardDefinition,
  CastleTypeName,
  CastleTypeDefinition,
  DeckDefinition,
  HexCoord,
  MapDefinition,
  ResourceType,
  TerrainType,
} from '../core/types';

/**
 * Property 35: Castle Auto-Placement at Initialization
 *
 * **Validates: Requirements 10.1, 11.1**
 *
 * For any valid GameSessionConfig, after `initializeGameSession`:
 *   - Player castle position is (q=0, r=6)
 *   - AI castle position is (q=0, r=-6)
 *   - Both castle cells have `entityId` set to the respective castle id
 *   - GameState.status is 'waiting-for-first-card'
 */

// === Arbitraries (Generators) ===

const VALID_TERRAINS: TerrainType[] = [
  'grass', 'food', 'trees', 'stone', 'iron', 'gold-vein', 'mana-crystal',
];

const CASTLE_TYPE_NAMES: CastleTypeName[] = ['Wizard Tower', "Knight's Cathedral", 'Orc Den'];

const RESOURCE_TYPES: ResourceType[] = ['Food', 'Wood', 'Stone', 'Metal', 'Gold', 'Mana'];

const terrainArb: fc.Arbitrary<TerrainType> = fc.constantFrom(...VALID_TERRAINS);

const castleTypeNameArb: fc.Arbitrary<CastleTypeName> = fc.constantFrom(...CASTLE_TYPE_NAMES);

const resourceTypeArb: fc.Arbitrary<ResourceType> = fc.constantFrom(...RESOURCE_TYPES);

/** Generate a valid CastleTypeDefinition with varied properties */
const castleTypeArb: fc.Arbitrary<CastleTypeDefinition> = fc.record({
  name: castleTypeNameArb,
  startingHealth: fc.integer({ min: 100, max: 2000 }),
  unitTheme: fc.constantFrom('mage', 'knight', 'orc'),
  startingResources: fc.record({
    Food: fc.integer({ min: 0, max: 20 }),
    Wood: fc.integer({ min: 0, max: 20 }),
    Stone: fc.integer({ min: 0, max: 20 }),
    Metal: fc.integer({ min: 0, max: 20 }),
    Gold: fc.integer({ min: 0, max: 20 }),
    Mana: fc.integer({ min: 0, max: 20 }),
  }),
  passiveProduction: fc.record({
    Food: fc.integer({ min: 0, max: 5 }),
    Wood: fc.integer({ min: 0, max: 5 }),
    Stone: fc.integer({ min: 0, max: 5 }),
  }),
  passiveBonus: fc.record({
    target: fc.constantFrom('buildings', 'units') as fc.Arbitrary<'buildings' | 'units'>,
    property: fc.constantFrom('harvestRate', 'health', 'attackDamage'),
    modifier: fc.record({
      type: fc.constant('multiplier') as fc.Arbitrary<'multiplier'>,
      value: fc.double({ min: 1.0, max: 2.0, noNaN: true }),
    }),
  }),
  drawRate: fc.integer({ min: 5, max: 15 }),
});

/** Generate a valid CardDefinition */
const cardArb: fc.Arbitrary<CardDefinition> = fc.record({
  id: fc.uuid(),
  name: fc.string({ minLength: 1, maxLength: 30 }).filter(s => s.trim().length > 0),
  type: fc.constantFrom('building', 'unit-producing') as fc.Arbitrary<'building' | 'unit-producing'>,
  costType: resourceTypeArb,
  costAmount: fc.integer({ min: 1, max: 99 }),
  visualAppearance: fc.constantFrom('mine-01', 'farm-01', 'barracks-01', 'tower-01'),
  harvestRadius: fc.integer({ min: 1, max: 5 }),
  harvestEntries: fc.array(
    fc.record({
      resourceType: resourceTypeArb,
      harvestRate: fc.integer({ min: 1, max: 10 }),
    }),
    { minLength: 1, maxLength: 3 }
  ),
  unitSpawnRate: fc.integer({ min: 0, max: 10 }),
  unitHealth: fc.integer({ min: 0, max: 500 }),
  unitAttackDamage: fc.integer({ min: 0, max: 100 }),
  unitMovementSpeed: fc.integer({ min: 0, max: 5 }),
  attributes: fc.constant([] as string[]),
});

/**
 * Generate a map that always includes cells at (0, 6) and (0, -6) for castle placement.
 * Uses a rectangular grid from q: -7 to 7, r: -6 to 6 (15x13 = 195 cells).
 */
const mapWithCastleCellsArb: fc.Arbitrary<MapDefinition> = fc.record({
  id: fc.uuid(),
  name: fc.string({ minLength: 1, maxLength: 50 }).filter(s => s.trim().length > 0),
  size: fc.constant(15),
  cells: fc.func(terrainArb).map((terrainFn) => {
    const cells: { coord: HexCoord; terrain: TerrainType }[] = [];
    for (let q = -7; q <= 7; q++) {
      for (let r = -6; r <= 6; r++) {
        cells.push({
          coord: { q, r },
          terrain: terrainFn() as TerrainType,
        });
      }
    }
    return cells;
  }),
});

/**
 * Generate a full GameSessionConfig with arbitrary castle types, deck sizes, and maps.
 */
const gameSessionConfigArb: fc.Arbitrary<GameSessionConfig> = fc.tuple(
  castleTypeArb,
  castleTypeArb,
  fc.array(cardArb, { minLength: 10, maxLength: 30 }),
  mapWithCastleCellsArb
).map(([playerCastleType, aiCastleType, allCards, map]) => {
  // Build deck definitions from the generated cards
  const cardIds = allCards.map(c => c.id);
  const playerDeckSize = Math.min(cardIds.length, Math.max(10, Math.floor(cardIds.length * 0.8)));
  const aiDeckSize = Math.min(cardIds.length, Math.max(10, Math.floor(cardIds.length * 0.7)));

  const playerDeck: DeckDefinition = {
    id: 'player-deck',
    name: 'Player Deck',
    cardIds: cardIds.slice(0, playerDeckSize),
    castleType: playerCastleType.name,
  };

  const aiDeck: DeckDefinition = {
    id: 'ai-deck',
    name: 'AI Deck',
    cardIds: cardIds.slice(0, aiDeckSize),
    castleType: aiCastleType.name,
  };

  return {
    map,
    playerDeck,
    aiDeck,
    allCards,
    playerCastleType,
    aiCastleType,
  };
});

// === Property 35: Castle Auto-Placement at Initialization ===

describe('Property 35: Castle Auto-Placement at Initialization', () => {
  /**
   * Validates: Requirements 10.1, 11.1
   */

  it('player castle is always placed at (q=0, r=6)', () => {
    fc.assert(
      fc.property(
        gameSessionConfigArb,
        (config) => {
          const state = initializeGameSession(config);
          expect(state.players.player.castle.position).toEqual({ q: 0, r: 6 });
        }
      ),
      { numRuns: 100 }
    );
  });

  it('AI castle is always placed at (q=0, r=-6)', () => {
    fc.assert(
      fc.property(
        gameSessionConfigArb,
        (config) => {
          const state = initializeGameSession(config);
          expect(state.players.ai.castle.position).toEqual({ q: 0, r: -6 });
        }
      ),
      { numRuns: 100 }
    );
  });

  it('player castle cell has entityId set to the player castle id', () => {
    fc.assert(
      fc.property(
        gameSessionConfigArb,
        (config) => {
          const state = initializeGameSession(config);
          const playerCastleKey = coordToKey({ q: 0, r: 6 });
          const cell = state.board.cells.get(playerCastleKey);
          expect(cell).toBeDefined();
          expect(cell!.entityId).toBe(state.players.player.castle.id);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('AI castle cell has entityId set to the AI castle id', () => {
    fc.assert(
      fc.property(
        gameSessionConfigArb,
        (config) => {
          const state = initializeGameSession(config);
          const aiCastleKey = coordToKey({ q: 0, r: -6 });
          const cell = state.board.cells.get(aiCastleKey);
          expect(cell).toBeDefined();
          expect(cell!.entityId).toBe(state.players.ai.castle.id);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('game status is always waiting-for-first-card after initialization', () => {
    fc.assert(
      fc.property(
        gameSessionConfigArb,
        (config) => {
          const state = initializeGameSession(config);
          expect(state.status).toBe('waiting-for-first-card');
        }
      ),
      { numRuns: 100 }
    );
  });
});
