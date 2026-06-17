import { DeckDefinition, CastleTypeName } from './types';
import { DECK_MIN, DECK_MAX } from './constants';

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

const VALID_CASTLE_TYPES: CastleTypeName[] = [
  'Wizard Tower',
  "Knight's Cathedral",
  'Orc Den',
];

/**
 * Validates a deck definition against all deck rules.
 * Validates: Requirements 3.4, 3.6, 3.8, 3.10
 */
export function validateDeck(
  deck: DeckDefinition,
  existingCardIds: string[]
): ValidationResult {
  const errors: string[] = [];

  // Validate deck name is non-empty
  if (!deck.name || deck.name.trim().length === 0) {
    errors.push('Deck name must not be empty');
  }

  // Validate card count within bounds (Requirement 3.4, 3.6)
  if (deck.cardIds.length < DECK_MIN) {
    errors.push(
      `Deck must contain at least ${DECK_MIN} cards, but has ${deck.cardIds.length}`
    );
  }
  if (deck.cardIds.length > DECK_MAX) {
    errors.push(
      `Deck must contain at most ${DECK_MAX} cards, but has ${deck.cardIds.length}`
    );
  }

  // Validate castle type is selected and valid (Requirement 3.8, 3.10)
  if (!deck.castleType) {
    errors.push('A castle type must be selected');
  } else if (!VALID_CASTLE_TYPES.includes(deck.castleType)) {
    errors.push(
      `Invalid castle type "${deck.castleType}". Must be one of: ${VALID_CASTLE_TYPES.join(', ')}`
    );
  }

  // Validate all card IDs exist in storage
  const existingSet = new Set(existingCardIds);
  const invalidCardIds = deck.cardIds.filter((id) => !existingSet.has(id));
  if (invalidCardIds.length > 0) {
    errors.push(
      `Deck contains cards that do not exist: ${invalidCardIds.join(', ')}`
    );
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
