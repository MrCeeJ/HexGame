import { describe, it, expect } from 'vitest';
import { ConfigLoader, isValidMap, isValidTerrainType } from './config-loader';
import type { AttributeDefinition, CastleTypeDefinition, DeckDefinition } from '../core/types';

/**
 * Helper: generates a complete valid map with all cells for a given size.
 */
function generateValidMap(size: number, id = 'test-map', name = 'Test Map') {
  const half = Math.floor(size / 2);
  const terrains = ['grass', 'food', 'trees', 'stone', 'iron', 'gold-vein', 'mana-crystal'] as const;
  const cells: { coord: { q: number; r: number }; terrain: string }[] = [];

  let terrainIndex = 0;
  for (let q = -half; q <= half; q++) {
    for (let r = -half; r <= half; r++) {
      cells.push({
        coord: { q, r },
        terrain: terrains[terrainIndex % terrains.length],
      });
      terrainIndex++;
    }
  }

  return { id, name, size, cells };
}

describe('isValidTerrainType', () => {
  it('should accept all valid terrain types', () => {
    const validTerrains = ['grass', 'food', 'trees', 'stone', 'iron', 'gold-vein', 'mana-crystal'];
    for (const terrain of validTerrains) {
      expect(isValidTerrainType(terrain)).toBe(true);
    }
  });

  it('should reject invalid terrain types', () => {
    expect(isValidTerrainType('water')).toBe(false);
    expect(isValidTerrainType('lava')).toBe(false);
    expect(isValidTerrainType('')).toBe(false);
    expect(isValidTerrainType(null)).toBe(false);
    expect(isValidTerrainType(42)).toBe(false);
    expect(isValidTerrainType(undefined)).toBe(false);
  });
});

describe('isValidMap', () => {
  it('should accept a valid 7x7 map', () => {
    const map = generateValidMap(7);
    expect(isValidMap(map)).toBe(true);
  });

  it('should accept a valid 11x11 map', () => {
    const map = generateValidMap(11);
    expect(isValidMap(map)).toBe(true);
  });

  it('should accept a valid 19x19 map', () => {
    const map = generateValidMap(19);
    expect(isValidMap(map)).toBe(true);
  });

  it('should reject a map with size less than 7', () => {
    const map = generateValidMap(7);
    map.size = 5;
    expect(isValidMap(map)).toBe(false);
  });

  it('should reject a map with size greater than 19', () => {
    const map = generateValidMap(19);
    map.size = 21;
    expect(isValidMap(map)).toBe(false);
  });

  it('should reject a map with even size', () => {
    const map = generateValidMap(11);
    map.size = 10;
    expect(isValidMap(map)).toBe(false);
  });

  it('should reject a map with missing cells', () => {
    const map = generateValidMap(7);
    map.cells.pop(); // remove one cell
    expect(isValidMap(map)).toBe(false);
  });

  it('should reject a map with invalid terrain type', () => {
    const map = generateValidMap(7);
    map.cells[0].terrain = 'water'; // invalid terrain
    expect(isValidMap(map)).toBe(false);
  });

  it('should reject a map with duplicate coordinates', () => {
    const map = generateValidMap(7);
    // Replace last cell with a duplicate of the first
    map.cells[map.cells.length - 1] = { ...map.cells[0] };
    expect(isValidMap(map)).toBe(false);
  });

  it('should reject a map with coordinates out of range', () => {
    const map = generateValidMap(7);
    // Replace a cell with out-of-range coordinate
    map.cells[0] = { coord: { q: 10, r: 10 }, terrain: 'grass' };
    expect(isValidMap(map)).toBe(false);
  });

  it('should reject null/undefined/non-object', () => {
    expect(isValidMap(null)).toBe(false);
    expect(isValidMap(undefined)).toBe(false);
    expect(isValidMap('string')).toBe(false);
    expect(isValidMap(123)).toBe(false);
  });

  it('should reject a map with missing id', () => {
    const map = generateValidMap(7);
    (map as Record<string, unknown>).id = '';
    expect(isValidMap(map)).toBe(false);
  });

  it('should reject a map with name too long', () => {
    const map = generateValidMap(7);
    map.name = 'x'.repeat(51);
    expect(isValidMap(map)).toBe(false);
  });

  it('should reject a map with empty name', () => {
    const map = generateValidMap(7);
    map.name = '';
    expect(isValidMap(map)).toBe(false);
  });
});

describe('ConfigLoader', () => {
  describe('createFromData', () => {
    it('should load attributes from provided data', () => {
      const attributes: AttributeDefinition[] = [
        {
          name: 'Large',
          tag: 'LRG',
          costModifier: { type: 'multiplier', value: 1.5 },
          effects: [
            { target: 'building', property: 'health', modifier: { type: 'multiplier', value: 1.5 } },
          ],
        },
      ];

      const loader = ConfigLoader.createFromData({ attributes });
      expect(loader.loadAttributes()).toEqual(attributes);
    });

    it('should load castle types from provided data', () => {
      const castleTypes: CastleTypeDefinition[] = [
        {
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
      ];

      const loader = ConfigLoader.createFromData({ castleTypes });
      expect(loader.loadCastleTypes()).toEqual(castleTypes);
    });

    it('should load valid maps and reject invalid ones', () => {
      const validMap = generateValidMap(7, 'valid', 'Valid Map');
      const invalidMap = { id: 'bad', name: 'Bad Map', size: 7, cells: [] };

      const loader = ConfigLoader.createFromData({ maps: [validMap, invalidMap] });
      const loadedMaps = loader.loadMaps();

      expect(loadedMaps).toHaveLength(1);
      expect(loadedMaps[0].id).toBe('valid');
    });

    it('should load AI decks from provided data', () => {
      const aiDecks: DeckDefinition[] = [
        { id: 'ai-deck-1', name: 'AI Rush', cardIds: ['c1', 'c2'], castleType: 'Orc Den' },
      ];

      const loader = ConfigLoader.createFromData({ aiDecks });
      expect(loader.loadAIDecks()).toEqual(aiDecks);
    });

    it('should return empty arrays when no data provided', () => {
      const loader = ConfigLoader.createFromData({});
      expect(loader.loadAttributes()).toEqual([]);
      expect(loader.loadCastleTypes()).toEqual([]);
      expect(loader.loadMaps()).toEqual([]);
      expect(loader.loadAIDecks()).toEqual([]);
    });
  });

  describe('error handling', () => {
    it('should throw when accessing data before initialization', () => {
      const loader = new ConfigLoader();
      expect(() => loader.loadAttributes()).toThrow('[ConfigLoader] Not initialized');
      expect(() => loader.loadCastleTypes()).toThrow('[ConfigLoader] Not initialized');
      expect(() => loader.loadMaps()).toThrow('[ConfigLoader] Not initialized');
      expect(() => loader.loadAIDecks()).toThrow('[ConfigLoader] Not initialized');
    });
  });

  describe('map validation on load', () => {
    it('should exclude maps with invalid terrain types from the list', () => {
      const validMap = generateValidMap(7, 'valid', 'Valid');
      const invalidTerrainMap = generateValidMap(7, 'invalid', 'Invalid');
      invalidTerrainMap.cells[5].terrain = 'lava';

      const loader = ConfigLoader.createFromData({ maps: [validMap, invalidTerrainMap] });
      const maps = loader.loadMaps();

      expect(maps).toHaveLength(1);
      expect(maps[0].id).toBe('valid');
    });

    it('should exclude maps with missing cells from the list', () => {
      const validMap = generateValidMap(7, 'complete', 'Complete');
      const incompleteMap = generateValidMap(7, 'incomplete', 'Incomplete');
      incompleteMap.cells.splice(0, 3); // remove 3 cells

      const loader = ConfigLoader.createFromData({ maps: [validMap, incompleteMap] });
      const maps = loader.loadMaps();

      expect(maps).toHaveLength(1);
      expect(maps[0].id).toBe('complete');
    });
  });
});
