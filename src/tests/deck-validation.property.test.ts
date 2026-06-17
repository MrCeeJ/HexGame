import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { validateDeck } from '../core/deck-validation';
import type { DeckDefinition, CastleTypeName } from '../core/types';
import { DECK_MIN, DECK_MAX } from '../core/constants';

// --- Arbitraries ---

const castleTypeArb: fc.Arbitrary<CastleTypeName> = fc.constantFrom(
  'Wizard Tower', "Knight's Cathedral", 'Orc Den'
);

const validCardIdArb = fc.uuid();

/**
 * Generates a pool of existing card IDs and a DeckDefinition that references
 * only IDs from that pool.
 */
function validDeckWithPool(cardCount: { min: number; max: number }) {
  return fc.array(validCardIdArb, { minLength: 30, maxLength: 50 }).chain((pool) =>
    fc.record({
      id: fc.uuid(),
      name: fc.string({ minLength: 1, maxLength: 30 }).filter(s => s.trim().length > 0),
      cardIds: fc.array(fc.constantFrom(...pool), { minLength: cardCount.min, maxLength: cardCount.max }),
      castleType: castleTypeArb,
    }).map((deck) => ({ deck: deck as DeckDefinition, pool }))
  );
}

/**
 * Generates a deck with an invalid/missing castle type.
 */
function deckWithInvalidCastleType(cardCount: { min: number; max: number }) {
  return fc.array(validCardIdArb, { minLength: 30, maxLength: 50 }).chain((pool) =>
    fc.record({
      id: fc.uuid(),
      name: fc.string({ minLength: 1, maxLength: 30 }).filter(s => s.trim().length > 0),
      cardIds: fc.array(fc.constantFrom(...pool), { minLength: cardCount.min, maxLength: cardCount.max }),
      castleType: fc.constantFrom('' as CastleTypeName, 'InvalidType' as CastleTypeName, 'Dragon Keep' as CastleTypeName),
    }).map((deck) => ({ deck: deck as DeckDefinition, pool }))
  );
}

// --- Tests ---

describe('Deck Validation Property Tests', () => {
  /**
   * Property 5: Deck Size Invariant
   * **Validates: Requirements 3.2, 3.3, 3.4, 3.6**
   *
   * For any DeckDefinition:
   * - Saving shall succeed (valid=true) if and only if the card count is between
   *   10 and 30 inclusive AND a Castle_Type is selected AND all cardIds exist
   *   AND name is non-empty.
   * - A deck with fewer than 10 cards shall always be rejected.
   * - A deck with more than 30 cards shall always be rejected.
   */
  describe('Property 5: Deck Size Invariant', () => {
    it('valid decks with 10-30 cards, valid castle type, all IDs existing, and non-empty name should always be valid', () => {
      fc.assert(
        fc.property(
          validDeckWithPool({ min: DECK_MIN, max: DECK_MAX }),
          ({ deck, pool }) => {
            const result = validateDeck(deck, pool);
            expect(result.valid).toBe(true);
            expect(result.errors).toHaveLength(0);
          }
        ),
        { numRuns: 100 }
      );
    });

    it('decks with fewer than 10 cards shall always be rejected', () => {
      fc.assert(
        fc.property(
          validDeckWithPool({ min: 0, max: DECK_MIN - 1 }),
          ({ deck, pool }) => {
            const result = validateDeck(deck, pool);
            expect(result.valid).toBe(false);
            expect(result.errors.length).toBeGreaterThan(0);
            expect(result.errors.some(e => e.toLowerCase().includes('at least'))).toBe(true);
          }
        ),
        { numRuns: 100 }
      );
    });

    it('decks with more than 30 cards shall always be rejected', () => {
      fc.assert(
        fc.property(
          validDeckWithPool({ min: DECK_MAX + 1, max: DECK_MAX + 20 }),
          ({ deck, pool }) => {
            const result = validateDeck(deck, pool);
            expect(result.valid).toBe(false);
            expect(result.errors.length).toBeGreaterThan(0);
            expect(result.errors.some(e => e.toLowerCase().includes('at most'))).toBe(true);
          }
        ),
        { numRuns: 100 }
      );
    });

    it('decks with missing/invalid castle type shall always be rejected', () => {
      fc.assert(
        fc.property(
          deckWithInvalidCastleType({ min: DECK_MIN, max: DECK_MAX }),
          ({ deck, pool }) => {
            const result = validateDeck(deck, pool);
            expect(result.valid).toBe(false);
            expect(result.errors.length).toBeGreaterThan(0);
            expect(result.errors.some(e =>
              e.toLowerCase().includes('castle type')
            )).toBe(true);
          }
        ),
        { numRuns: 100 }
      );
    });
  });
});
