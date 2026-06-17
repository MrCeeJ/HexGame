import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { ConfigLoader, isValidMap, isValidTerrainType } from '../config/config-loader';
import { TERRAIN_TO_RESOURCE } from '../core/constants';
import type { AttributeDefinition, AttributeEffect, TerrainType, MapDefinition } from '../core/types';

/**
 * Property-based tests for config loading and terrain mapping.
 *
 * Validates: Requirements 12.1, 14.1, 14.2, 14.3, 14.4, 14.5
 */

// === Arbitraries (Generators) ===

const VALID_TERRAINS: TerrainType[] = [
  'grass', 'food', 'trees', 'stone', 'iron', 'gold-vein', 'mana-crystal',
];

const RESOURCE_TYPES = ['Food', 'Wood', 'Stone', 'Metal', 'Gold', 'Mana'] as const;

const terrainArb = fc.constantFrom(...VALID_TERRAINS);

const modifierTypeArb = fc.constantFrom('multiplier', 'additive') as fc.Arbitrary<'multiplier' | 'additive'>;

const effectTargetArb = fc.constantFrom('building', 'unit', 'both') as fc.Arbitrary<'building' | 'unit' | 'both'>;

const attributeEffectArb: fc.Arbitrary<AttributeEffect> = fc.record({
  target: effectTargetArb,
  property: fc.constantFrom('health', 'movementSpeed', 'harvestRate', 'attackDamage', 'occupiedCells'),
  modifier: fc.record({
    type: modifierTypeArb,
    value: fc.double({ min: 0.1, max: 5.0, noNaN: true }),
  }),
});

const attributeDefinitionArb: fc.Arbitrary<AttributeDefinition> = fc.record({
  name: fc.string({ minLength: 1, maxLength: 30 }).filter(s => s.trim().length > 0),
  tag: fc.string({ minLength: 1, maxLength: 10 }).filter(s => s.trim().length > 0),
  costModifier: fc.record({
    type: modifierTypeArb,
    value: fc.double({ min: 0.1, max: 5.0, noNaN: true }),
  }),
  effects: fc.array(attributeEffectArb, { minLength: 1, maxLength: 5 }),
});

/** Generate a valid odd size between 7 and 19 */
const validMapSizeArb = fc.constantFrom(7, 9, 11, 13, 15, 17, 19);

/** Generate a complete set of cells for a given size */
function validCellsArb(size: number) {
  const half = Math.floor(size / 2);
  const coords: { q: number; r: number }[] = [];
  for (let q = -half; q <= half; q++) {
    for (let r = -half; r <= half; r++) {
      coords.push({ q, r });
    }
  }
  // For each coord, generate a random terrain type
  return fc.tuple(...coords.map(() => terrainArb)).map(terrains =>
    coords.map((coord, i) => ({ coord, terrain: terrains[i] }))
  );
}

/** Generate a valid MapDefinition */
const validMapArb: fc.Arbitrary<MapDefinition> = validMapSizeArb.chain(size =>
  fc.record({
    id: fc.string({ minLength: 1, maxLength: 20 }).filter(s => s.trim().length > 0),
    name: fc.string({ minLength: 1, maxLength: 50 }).filter(s => s.trim().length > 0),
    size: fc.constant(size),
    cells: validCellsArb(size),
  })
);

// === Property 30: Attribute Data Loading Round-Trip ===

describe('Property 30: Attribute Data Loading Round-Trip', () => {
  /**
   * Validates: Requirements 12.1
   *
   * For any valid array of AttributeDefinition objects, creating a ConfigLoader
   * from that data and calling loadAttributes() should return objects whose name,
   * tag, costModifier, and effects exactly match the input.
   */
  it('loading attributes via ConfigLoader preserves all fields', () => {
    fc.assert(
      fc.property(
        fc.array(attributeDefinitionArb, { minLength: 0, maxLength: 10 }),
        (attributes) => {
          const loader = ConfigLoader.createFromData({ attributes });
          const loaded = loader.loadAttributes();

          expect(loaded.length).toBe(attributes.length);

          for (let i = 0; i < attributes.length; i++) {
            expect(loaded[i].name).toBe(attributes[i].name);
            expect(loaded[i].tag).toBe(attributes[i].tag);
            expect(loaded[i].costModifier.type).toBe(attributes[i].costModifier.type);
            expect(loaded[i].costModifier.value).toBe(attributes[i].costModifier.value);
            expect(loaded[i].effects.length).toBe(attributes[i].effects.length);

            for (let j = 0; j < attributes[i].effects.length; j++) {
              expect(loaded[i].effects[j].target).toBe(attributes[i].effects[j].target);
              expect(loaded[i].effects[j].property).toBe(attributes[i].effects[j].property);
              expect(loaded[i].effects[j].modifier.type).toBe(attributes[i].effects[j].modifier.type);
              expect(loaded[i].effects[j].modifier.value).toBe(attributes[i].effects[j].modifier.value);
            }
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});

// === Property 33: Map Data Loading ===

describe('Property 33: Map Data Loading', () => {
  /**
   * Validates: Requirements 14.1, 14.4, 14.5
   *
   * For any valid map with id, name (1-50 chars), size (odd 7-19), and cells covering
   * all coordinates with valid terrain types, creating a ConfigLoader from that data
   * and calling loadMaps() should return the map with preserved structure.
   */
  it('valid maps are loaded with preserved structure', () => {
    fc.assert(
      fc.property(
        validMapArb,
        (map) => {
          const loader = ConfigLoader.createFromData({ maps: [map] });
          const loaded = loader.loadMaps();

          expect(loaded.length).toBe(1);
          const loadedMap = loaded[0];

          expect(loadedMap.id).toBe(map.id);
          expect(loadedMap.name).toBe(map.name);
          expect(loadedMap.size).toBe(map.size);
          expect(loadedMap.cells.length).toBe(map.cells.length);

          // Verify each cell's terrain is preserved
          for (let i = 0; i < map.cells.length; i++) {
            expect(loadedMap.cells[i].coord.q).toBe(map.cells[i].coord.q);
            expect(loadedMap.cells[i].coord.r).toBe(map.cells[i].coord.r);
            expect(loadedMap.cells[i].terrain).toBe(map.cells[i].terrain);
          }
        }
      ),
      { numRuns: 50 }
    );
  });

  it('invalid maps with missing cells are filtered out', () => {
    fc.assert(
      fc.property(
        validMapSizeArb,
        fc.string({ minLength: 1, maxLength: 20 }).filter(s => s.trim().length > 0),
        fc.string({ minLength: 1, maxLength: 50 }).filter(s => s.trim().length > 0),
        (size, id, name) => {
          // Create map with fewer cells than expected (remove some)
          const half = Math.floor(size / 2);
          const cells: { coord: { q: number; r: number }; terrain: TerrainType }[] = [];
          // Only add half the expected cells
          let count = 0;
          const maxCells = Math.floor((size * size) / 2);
          for (let q = -half; q <= half && count < maxCells; q++) {
            for (let r = -half; r <= half && count < maxCells; r++) {
              cells.push({ coord: { q, r }, terrain: 'grass' });
              count++;
            }
          }

          const invalidMap = { id, name, size, cells };
          const loader = ConfigLoader.createFromData({ maps: [invalidMap] });
          const loaded = loader.loadMaps();

          // Invalid map should be filtered out
          expect(loaded.length).toBe(0);
        }
      ),
      { numRuns: 30 }
    );
  });

  it('maps with invalid terrain types are filtered out', () => {
    fc.assert(
      fc.property(
        validMapSizeArb,
        fc.string({ minLength: 1, maxLength: 20 }).filter(s => s.trim().length > 0),
        fc.string({ minLength: 1, maxLength: 50 }).filter(s => s.trim().length > 0),
        (size, id, name) => {
          const half = Math.floor(size / 2);
          const cells: { coord: { q: number; r: number }; terrain: string }[] = [];
          for (let q = -half; q <= half; q++) {
            for (let r = -half; r <= half; r++) {
              // Use an invalid terrain type for the first cell
              const terrain = (q === -half && r === -half) ? 'invalid-terrain' : 'grass';
              cells.push({ coord: { q, r }, terrain });
            }
          }

          const invalidMap = { id, name, size, cells };
          const loader = ConfigLoader.createFromData({ maps: [invalidMap] });
          const loaded = loader.loadMaps();

          // Map with invalid terrain should be filtered out
          expect(loaded.length).toBe(0);
        }
      ),
      { numRuns: 30 }
    );
  });
});

// === Property 34: Terrain-to-Resource Mapping ===

describe('Property 34: Terrain-to-Resource Mapping', () => {
  /**
   * Validates: Requirements 14.2, 14.3
   *
   * For any TerrainType value, TERRAIN_TO_RESOURCE[terrain] must equal the expected
   * resource: food→Food, trees→Wood, stone→Stone, iron→Metal, gold-vein→Gold,
   * mana-crystal→Mana, grass→null.
   */
  const EXPECTED_MAPPING: Record<TerrainType, string | null> = {
    'grass': null,
    'food': 'Food',
    'trees': 'Wood',
    'stone': 'Stone',
    'iron': 'Metal',
    'gold-vein': 'Gold',
    'mana-crystal': 'Mana',
  };

  it('every valid terrain type maps to its expected resource', () => {
    fc.assert(
      fc.property(
        terrainArb,
        (terrain) => {
          const resource = TERRAIN_TO_RESOURCE[terrain];
          const expected = EXPECTED_MAPPING[terrain];
          expect(resource).toBe(expected);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('TERRAIN_TO_RESOURCE covers exactly all valid terrain types', () => {
    const mappingKeys = Object.keys(TERRAIN_TO_RESOURCE).sort();
    const validTerrains = [...VALID_TERRAINS].sort();
    expect(mappingKeys).toEqual(validTerrains);
  });

  it('all terrain types are recognized by isValidTerrainType', () => {
    fc.assert(
      fc.property(
        terrainArb,
        (terrain) => {
          expect(isValidTerrainType(terrain)).toBe(true);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('non-terrain strings are rejected by isValidTerrainType', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 30 }).filter(s => !VALID_TERRAINS.includes(s as TerrainType)),
        (invalidTerrain) => {
          expect(isValidTerrainType(invalidTerrain)).toBe(false);
        }
      ),
      { numRuns: 100 }
    );
  });
});
