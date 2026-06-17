import { ResourceType, TerrainType } from './types';

/**
 * Maps each terrain type to the resource it yields.
 * Grass yields no resource (null), all others yield their corresponding ResourceType.
 * Validates: Requirements 6.4, 14.2, 14.3
 */
export const TERRAIN_TO_RESOURCE: Record<TerrainType, ResourceType | null> = {
  'grass': null,
  'food': 'Food',
  'trees': 'Wood',
  'stone': 'Stone',
  'iron': 'Metal',
  'gold-vein': 'Gold',
  'mana-crystal': 'Mana',
};

/** Maximum number of cards a player can hold in hand. Validates: Requirement 5.7 */
export const MAX_HAND_SIZE = 7;

/** Duration of a single simulation tick in seconds. Validates: Requirement 9.3 */
export const TICK_DURATION = 0.5;

/** Minimum number of cards allowed in a deck. Validates: Requirement 3.4 */
export const DECK_MIN = 10;

/** Maximum number of cards allowed in a deck. Validates: Requirement 3.4 */
export const DECK_MAX = 30;

/** Maximum length for a card name in characters. Validates: Requirement 2.1 */
export const CARD_NAME_MAX = 30;
