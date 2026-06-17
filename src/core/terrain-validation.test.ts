import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { isTerrainValidForCard } from './terrain-validation';
import { CardDefinition, TerrainType, ResourceType } from './types';
import { TERRAIN_TO_RESOURCE } from './constants';

// Helper to create a minimal unit-producing card
function makeUnitProducingCard(overrides: Partial<CardDefinition> = {}): CardDefinition {
  return {
    id: 'unit-card-1',
    name: 'Barracks',
    type: 'unit-producing',
    costType: 'Food',
    costAmount: 10,
    visualAppearance: 'barracks',
    harvestRadius: 0,
    harvestEntries: [],
    unitSpawnRate: 5,
    unitHealth: 50,
    unitAttackDamage: 10,
    unitMovementSpeed: 1,
    attributes: [],
    ...overrides,
  };
}

// Helper to create a minimal resource building card
function makeResourceBuildingCard(
  harvestEntries: CardDefinition['harvestEntries'],
  overrides: Partial<CardDefinition> = {}
): CardDefinition {
  return {
    id: 'res-card-1',
    name: 'Lumber Mill',
    type: 'building',
    costType: 'Wood',
    costAmount: 5,
    visualAppearance: 'lumber-mill',
    harvestRadius: 1,
    harvestEntries,
    unitSpawnRate: 0,
    unitHealth: 0,
    unitAttackDamage: 0,
    unitMovementSpeed: 0,
    attributes: [],
    ...overrides,
  };
}

describe('isTerrainValidForCard - unit tests', () => {
  describe('unit-producing cards', () => {
    it('should return true for unit-producing card on grass', () => {
      const card = makeUnitProducingCard();
      expect(isTerrainValidForCard('grass', card)).toBe(true);
    });

    const nonGrassTerrains: TerrainType[] = ['food', 'trees', 'stone', 'iron', 'gold-vein', 'mana-crystal'];

    nonGrassTerrains.forEach((terrain) => {
      it(`should return false for unit-producing card on ${terrain}`, () => {
        const card = makeUnitProducingCard();
        expect(isTerrainValidForCard(terrain, card)).toBe(false);
      });
    });
  });

  describe('resource building cards - single harvest entry', () => {
    it('should return true for Wood-harvesting building on trees terrain', () => {
      const card = makeResourceBuildingCard([{ resourceType: 'Wood', harvestRate: 1 }]);
      expect(isTerrainValidForCard('trees', card)).toBe(true);
    });

    it('should return true for Food-harvesting building on food terrain', () => {
      const card = makeResourceBuildingCard([{ resourceType: 'Food', harvestRate: 1 }]);
      expect(isTerrainValidForCard('food', card)).toBe(true);
    });

    it('should return true for Stone-harvesting building on stone terrain', () => {
      const card = makeResourceBuildingCard([{ resourceType: 'Stone', harvestRate: 1 }]);
      expect(isTerrainValidForCard('stone', card)).toBe(true);
    });

    it('should return true for Metal-harvesting building on iron terrain', () => {
      const card = makeResourceBuildingCard([{ resourceType: 'Metal', harvestRate: 1 }]);
      expect(isTerrainValidForCard('iron', card)).toBe(true);
    });

    it('should return true for Gold-harvesting building on gold-vein terrain', () => {
      const card = makeResourceBuildingCard([{ resourceType: 'Gold', harvestRate: 1 }]);
      expect(isTerrainValidForCard('gold-vein', card)).toBe(true);
    });

    it('should return true for Mana-harvesting building on mana-crystal terrain', () => {
      const card = makeResourceBuildingCard([{ resourceType: 'Mana', harvestRate: 1 }]);
      expect(isTerrainValidForCard('mana-crystal', card)).toBe(true);
    });

    it('should return false for Wood-harvesting building on stone terrain (non-matching)', () => {
      const card = makeResourceBuildingCard([{ resourceType: 'Wood', harvestRate: 1 }]);
      expect(isTerrainValidForCard('stone', card)).toBe(false);
    });

    it('should return false for Food-harvesting building on iron terrain (non-matching)', () => {
      const card = makeResourceBuildingCard([{ resourceType: 'Food', harvestRate: 1 }]);
      expect(isTerrainValidForCard('iron', card)).toBe(false);
    });
  });

  describe('resource building cards - multi-resource', () => {
    it('should return true when terrain matches one of multiple harvest entries', () => {
      const card = makeResourceBuildingCard([
        { resourceType: 'Wood', harvestRate: 1 },
        { resourceType: 'Stone', harvestRate: 2 },
      ]);
      // trees → Wood, which matches the first entry
      expect(isTerrainValidForCard('trees', card)).toBe(true);
    });

    it('should return true when terrain matches the second harvest entry', () => {
      const card = makeResourceBuildingCard([
        { resourceType: 'Wood', harvestRate: 1 },
        { resourceType: 'Stone', harvestRate: 2 },
      ]);
      // stone → Stone, which matches the second entry
      expect(isTerrainValidForCard('stone', card)).toBe(true);
    });

    it('should return false when terrain does not match any harvest entry', () => {
      const card = makeResourceBuildingCard([
        { resourceType: 'Wood', harvestRate: 1 },
        { resourceType: 'Stone', harvestRate: 2 },
      ]);
      // iron → Metal, which matches neither Wood nor Stone
      expect(isTerrainValidForCard('iron', card)).toBe(false);
    });
  });

  describe('resource building cards - grass terrain', () => {
    it('should return false for resource building on grass (grass yields null)', () => {
      const card = makeResourceBuildingCard([{ resourceType: 'Food', harvestRate: 1 }]);
      expect(isTerrainValidForCard('grass', card)).toBe(false);
    });

    it('should return false for multi-resource building on grass', () => {
      const card = makeResourceBuildingCard([
        { resourceType: 'Wood', harvestRate: 1 },
        { resourceType: 'Stone', harvestRate: 2 },
        { resourceType: 'Gold', harvestRate: 3 },
      ]);
      expect(isTerrainValidForCard('grass', card)).toBe(false);
    });
  });

  describe('resource building cards - empty harvestEntries', () => {
    const allTerrains: TerrainType[] = ['grass', 'food', 'trees', 'stone', 'iron', 'gold-vein', 'mana-crystal'];

    allTerrains.forEach((terrain) => {
      it(`should return false for building with empty harvestEntries on ${terrain}`, () => {
        const card = makeResourceBuildingCard([]);
        expect(isTerrainValidForCard(terrain, card)).toBe(false);
      });
    });
  });
});

// === Arbitraries for property-based tests ===

const allTerrainTypes: TerrainType[] = ['grass', 'food', 'trees', 'stone', 'iron', 'gold-vein', 'mana-crystal'];
const allResourceTypes: ResourceType[] = ['Food', 'Wood', 'Stone', 'Metal', 'Gold', 'Mana'];

const arbTerrainType: fc.Arbitrary<TerrainType> = fc.constantFrom(...allTerrainTypes);
const arbResourceType: fc.Arbitrary<ResourceType> = fc.constantFrom(...allResourceTypes);

const arbHarvestEntry: fc.Arbitrary<{ resourceType: ResourceType; harvestRate: number }> = fc.record({
  resourceType: arbResourceType,
  harvestRate: fc.integer({ min: 1, max: 10 }),
});

const arbUnitProducingCard: fc.Arbitrary<CardDefinition> = fc.record({
  id: fc.string({ minLength: 1, maxLength: 10 }),
  name: fc.string({ minLength: 1, maxLength: 20 }),
  type: fc.constant('unit-producing' as const),
  costType: arbResourceType,
  costAmount: fc.integer({ min: 1, max: 100 }),
  visualAppearance: fc.string({ minLength: 1, maxLength: 10 }),
  harvestRadius: fc.constant(0),
  harvestEntries: fc.constant([]),
  unitSpawnRate: fc.integer({ min: 1, max: 20 }),
  unitHealth: fc.integer({ min: 1, max: 200 }),
  unitAttackDamage: fc.integer({ min: 1, max: 50 }),
  unitMovementSpeed: fc.integer({ min: 1, max: 5 }),
  attributes: fc.constant([] as string[]),
});

const arbResourceBuildingCard: fc.Arbitrary<CardDefinition> = fc.record({
  id: fc.string({ minLength: 1, maxLength: 10 }),
  name: fc.string({ minLength: 1, maxLength: 20 }),
  type: fc.constant('building' as const),
  costType: arbResourceType,
  costAmount: fc.integer({ min: 1, max: 100 }),
  visualAppearance: fc.string({ minLength: 1, maxLength: 10 }),
  harvestRadius: fc.integer({ min: 1, max: 3 }),
  harvestEntries: fc.array(arbHarvestEntry, { minLength: 1, maxLength: 4 }),
  unitSpawnRate: fc.constant(0),
  unitHealth: fc.constant(0),
  unitAttackDamage: fc.constant(0),
  unitMovementSpeed: fc.constant(0),
  attributes: fc.constant([] as string[]),
});

const arbCardDefinition: fc.Arbitrary<CardDefinition> = fc.oneof(arbUnitProducingCard, arbResourceBuildingCard);

// === Property-Based Tests ===

describe('isTerrainValidForCard - property tests', () => {
  /**
   * Property 1: Unit-producing buildings require grass terrain
   *
   * For any unit-producing card and any terrain type, isTerrainValidForCard
   * returns true if and only if the terrain is 'grass'.
   *
   * **Validates: Requirements 1.1, 1.2**
   */
  it('Property 1: unit-producing buildings are valid only on grass terrain', () => {
    fc.assert(
      fc.property(arbTerrainType, arbUnitProducingCard, (terrain, card) => {
        const result = isTerrainValidForCard(terrain, card);
        if (terrain === 'grass') {
          expect(result).toBe(true);
        } else {
          expect(result).toBe(false);
        }
      }),
      { numRuns: 100 }
    );
  });

  /**
   * Property 2: Resource buildings require matching terrain
   *
   * For any resource building card with one or more harvest entries and any terrain type,
   * isTerrainValidForCard returns true if and only if TERRAIN_TO_RESOURCE[terrain] is
   * non-null and equals at least one of the card's harvestEntries[].resourceType values.
   *
   * **Validates: Requirements 2.1, 2.2, 2.3**
   */
  it('Property 2: resource buildings are valid only on terrain whose resource matches a harvest entry', () => {
    fc.assert(
      fc.property(arbTerrainType, arbResourceBuildingCard, (terrain, card) => {
        const result = isTerrainValidForCard(terrain, card);
        const terrainResource = TERRAIN_TO_RESOURCE[terrain];

        if (terrainResource === null) {
          // Grass yields no resource — always invalid for resource buildings
          expect(result).toBe(false);
        } else {
          const hasMatchingEntry = card.harvestEntries.some(
            (entry) => entry.resourceType === terrainResource
          );
          expect(result).toBe(hasMatchingEntry);
        }
      }),
      { numRuns: 100 }
    );
  });

  /**
   * Property 3: Terrain validation is player-agnostic (structural)
   *
   * The function signature accepts only terrain and card — there is no player parameter.
   * For any card and any terrain type, calling the function produces a deterministic
   * boolean result that does not depend on any external player context.
   *
   * **Validates: Requirements 1.3, 2.4**
   */
  it('Property 3: terrain validation is player-agnostic — result depends only on terrain and card', () => {
    fc.assert(
      fc.property(arbTerrainType, arbCardDefinition, (terrain, card) => {
        // Structural property: function has exactly 2 parameters (terrain, card)
        expect(isTerrainValidForCard.length).toBe(2);

        // Deterministic: calling twice with same inputs yields same result
        const result1 = isTerrainValidForCard(terrain, card);
        const result2 = isTerrainValidForCard(terrain, card);
        expect(result1).toBe(result2);

        // Result is always a boolean
        expect(typeof result1).toBe('boolean');
      }),
      { numRuns: 100 }
    );
  });
});
