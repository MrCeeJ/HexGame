import { describe, it, expect } from 'vitest';
import { validateDeck } from './deck-validation';
import { DeckDefinition } from './types';

function makeDeck(overrides: Partial<DeckDefinition> = {}): DeckDefinition {
  return {
    id: 'deck-1',
    name: 'Test Deck',
    cardIds: Array.from({ length: 10 }, (_, i) => `card-${i}`),
    castleType: 'Wizard Tower',
    ...overrides,
  };
}

const ALL_CARD_IDS = Array.from({ length: 30 }, (_, i) => `card-${i}`);

describe('deck-validation', () => {
  describe('valid decks', () => {
    it('should accept a deck with 10 cards', () => {
      const deck = makeDeck({ cardIds: ALL_CARD_IDS.slice(0, 10) });
      const result = validateDeck(deck, ALL_CARD_IDS);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should accept a deck with 30 cards', () => {
      const deck = makeDeck({ cardIds: ALL_CARD_IDS.slice(0, 30) });
      const result = validateDeck(deck, ALL_CARD_IDS);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should accept all valid castle types', () => {
      for (const castleType of ['Wizard Tower', "Knight's Cathedral", 'Orc Den'] as const) {
        const deck = makeDeck({ castleType });
        const result = validateDeck(deck, ALL_CARD_IDS);
        expect(result.valid).toBe(true);
      }
    });
  });

  describe('card count validation', () => {
    it('should reject a deck with fewer than 10 cards', () => {
      const deck = makeDeck({ cardIds: ['card-0', 'card-1'] });
      const result = validateDeck(deck, ALL_CARD_IDS);
      expect(result.valid).toBe(false);
      expect(result.errors).toContainEqual(
        expect.stringContaining('at least 10')
      );
    });

    it('should reject a deck with more than 30 cards', () => {
      const cardIds = Array.from({ length: 31 }, (_, i) => `card-${i}`);
      const existingIds = [...cardIds];
      const deck = makeDeck({ cardIds });
      const result = validateDeck(deck, existingIds);
      expect(result.valid).toBe(false);
      expect(result.errors).toContainEqual(
        expect.stringContaining('at most 30')
      );
    });

    it('should reject an empty deck', () => {
      const deck = makeDeck({ cardIds: [] });
      const result = validateDeck(deck, ALL_CARD_IDS);
      expect(result.valid).toBe(false);
      expect(result.errors).toContainEqual(
        expect.stringContaining('at least 10')
      );
    });
  });

  describe('castle type validation', () => {
    it('should reject an invalid castle type', () => {
      const deck = makeDeck({ castleType: 'Invalid Castle' as any });
      const result = validateDeck(deck, ALL_CARD_IDS);
      expect(result.valid).toBe(false);
      expect(result.errors).toContainEqual(
        expect.stringContaining('Invalid castle type')
      );
    });

    it('should reject missing castle type', () => {
      const deck = makeDeck({ castleType: '' as any });
      const result = validateDeck(deck, ALL_CARD_IDS);
      expect(result.valid).toBe(false);
      expect(result.errors).toContainEqual(
        expect.stringContaining('castle type must be selected')
      );
    });
  });

  describe('card existence validation', () => {
    it('should reject a deck with non-existent card IDs', () => {
      const deck = makeDeck({
        cardIds: ['card-0', 'card-1', 'missing-1', 'missing-2', ...ALL_CARD_IDS.slice(2, 10)],
      });
      const result = validateDeck(deck, ALL_CARD_IDS);
      expect(result.valid).toBe(false);
      expect(result.errors).toContainEqual(
        expect.stringContaining('do not exist')
      );
      expect(result.errors[0]).toContain('missing-1');
      expect(result.errors[0]).toContain('missing-2');
    });

    it('should accept a deck where all cards exist', () => {
      const deck = makeDeck();
      const result = validateDeck(deck, ALL_CARD_IDS);
      expect(result.valid).toBe(true);
    });
  });

  describe('deck name validation', () => {
    it('should reject an empty deck name', () => {
      const deck = makeDeck({ name: '' });
      const result = validateDeck(deck, ALL_CARD_IDS);
      expect(result.valid).toBe(false);
      expect(result.errors).toContainEqual(
        expect.stringContaining('name must not be empty')
      );
    });

    it('should reject a whitespace-only deck name', () => {
      const deck = makeDeck({ name: '   ' });
      const result = validateDeck(deck, ALL_CARD_IDS);
      expect(result.valid).toBe(false);
      expect(result.errors).toContainEqual(
        expect.stringContaining('name must not be empty')
      );
    });
  });

  describe('multiple errors', () => {
    it('should return all errors when multiple validations fail', () => {
      const deck: DeckDefinition = {
        id: 'deck-bad',
        name: '',
        cardIds: ['nonexistent'],
        castleType: 'Bad Type' as any,
      };
      const result = validateDeck(deck, ALL_CARD_IDS);
      expect(result.valid).toBe(false);
      // Should have errors for: name, card count, castle type, and card existence
      expect(result.errors.length).toBeGreaterThanOrEqual(4);
    });
  });
});
