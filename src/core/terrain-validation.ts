import { CardDefinition, TerrainType } from './types';
import { TERRAIN_TO_RESOURCE } from './constants';

/**
 * Determines if a hex cell's terrain is valid for placing the given card.
 *
 * Rules:
 * - Unit-producing buildings: valid only on 'grass' terrain
 * - Resource buildings: valid only if TERRAIN_TO_RESOURCE[terrain] matches
 *   at least one of the card's harvestEntries resource types
 *
 * This function is player-agnostic — terrain restrictions apply identically
 * to both 'player' and 'ai'.
 *
 * Validates: Requirements 1.1, 1.2, 1.3, 2.1, 2.2, 2.3, 2.4
 */
export function isTerrainValidForCard(
  terrain: TerrainType,
  card: CardDefinition
): boolean {
  if (card.type === 'unit-producing') {
    return terrain === 'grass';
  }

  // Resource building: terrain must yield a resource matching at least one harvest entry
  const terrainResource = TERRAIN_TO_RESOURCE[terrain];
  if (terrainResource === null) {
    return false; // grass yields no resource — invalid for resource buildings
  }

  return card.harvestEntries.some(
    (entry) => entry.resourceType === terrainResource
  );
}
