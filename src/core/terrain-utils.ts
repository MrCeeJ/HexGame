import { ResourceType, TerrainType } from './types';

/**
 * Maps a terrain type to its corresponding resource type.
 * Returns null for terrain that yields no resource (grass).
 *
 * Mapping:
 *   food → Food, trees → Wood, stone → Stone,
 *   iron → Metal, gold-vein → Gold, mana-crystal → Mana,
 *   grass → null
 *
 * Validates: Requirement 3.4
 */
export function terrainToResource(terrain: TerrainType): ResourceType | null {
  const mapping: Record<TerrainType, ResourceType | null> = {
    'grass': null,
    'food': 'Food',
    'trees': 'Wood',
    'stone': 'Stone',
    'iron': 'Metal',
    'gold-vein': 'Gold',
    'mana-crystal': 'Mana',
  };
  return mapping[terrain];
}
