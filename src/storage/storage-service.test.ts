import { describe, it, expect, beforeEach, vi } from 'vitest';
import { LocalStorageService } from './storage-service';
import type { CardDefinition, DeckDefinition } from '../core/types';

// Mock localStorage for node test environment
const localStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: vi.fn((key: string) => store[key] ?? null),
    setItem: vi.fn((key: string, value: string) => {
      store[key] = value;
    }),
    removeItem: vi.fn((key: string) => {
      delete store[key];
    }),
    clear: vi.fn(() => {
      store = {};
    }),
    get length() {
      return Object.keys(store).length;
    },
    key: vi.fn((index: number) => Object.keys(store)[index] ?? null),
  };
})();

Object.defineProperty(globalThis, 'localStorage', { value: localStorageMock });

function makeCard(overrides: Partial<CardDefinition> = {}): CardDefinition {
  return {
    id: 'card-1',
    name: 'Test Card',
    type: 'building',
    costType: 'Gold',
    costAmount: 5,
    visualAppearance: 'mine-01',
    harvestRadius: 2,
    harvestEntries: [{ resourceType: 'Gold', harvestRate: 3 }],
    unitSpawnRate: 0,
    unitHealth: 0,
    unitAttackDamage: 0,
    unitMovementSpeed: 0,
    attributes: [],
    ...overrides,
  };
}

function makeDeck(overrides: Partial<DeckDefinition> = {}): DeckDefinition {
  return {
    id: 'deck-1',
    name: 'Test Deck',
    cardIds: Array.from({ length: 10 }, (_, i) => `card-${i}`),
    castleType: 'Wizard Tower',
    ...overrides,
  };
}

describe('LocalStorageService', () => {
  let service: LocalStorageService;

  beforeEach(() => {
    localStorageMock.clear();
    vi.clearAllMocks();
    service = new LocalStorageService();
  });

  describe('Cards', () => {
    it('should return empty array when no cards are saved', () => {
      expect(service.loadCards()).toEqual([]);
    });

    it('should save and load a card', () => {
      const card = makeCard();
      service.saveCard(card);
      const loaded = service.loadCards();
      expect(loaded).toHaveLength(1);
      expect(loaded[0]).toEqual(card);
    });

    it('should update an existing card with the same id', () => {
      const card = makeCard();
      service.saveCard(card);

      const updated = makeCard({ name: 'Updated Card' });
      service.saveCard(updated);

      const loaded = service.loadCards();
      expect(loaded).toHaveLength(1);
      expect(loaded[0].name).toBe('Updated Card');
    });

    it('should add a new card when id does not exist', () => {
      service.saveCard(makeCard({ id: 'card-1' }));
      service.saveCard(makeCard({ id: 'card-2', name: 'Second Card' }));

      const loaded = service.loadCards();
      expect(loaded).toHaveLength(2);
    });

    it('should delete a card by id', () => {
      service.saveCard(makeCard({ id: 'card-1' }));
      service.saveCard(makeCard({ id: 'card-2', name: 'Second' }));

      service.deleteCard('card-1');

      const loaded = service.loadCards();
      expect(loaded).toHaveLength(1);
      expect(loaded[0].id).toBe('card-2');
    });

    it('should handle deleting a non-existent card gracefully', () => {
      service.saveCard(makeCard({ id: 'card-1' }));
      service.deleteCard('non-existent');

      const loaded = service.loadCards();
      expect(loaded).toHaveLength(1);
    });

    it('should handle corrupted JSON gracefully', () => {
      localStorageMock.setItem('hex-deckbuilder:cards', 'not valid json{{{');
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const loaded = service.loadCards();
      expect(loaded).toEqual([]);
      expect(consoleSpy).toHaveBeenCalled();

      consoleSpy.mockRestore();
    });

    it('should handle non-array JSON gracefully', () => {
      localStorageMock.setItem('hex-deckbuilder:cards', JSON.stringify({ not: 'an array' }));

      const loaded = service.loadCards();
      expect(loaded).toEqual([]);
    });
  });

  describe('Decks', () => {
    it('should return empty array when no decks are saved', () => {
      expect(service.loadDecks()).toEqual([]);
    });

    it('should save and load a deck', () => {
      const deck = makeDeck();
      service.saveDeck(deck);
      const loaded = service.loadDecks();
      expect(loaded).toHaveLength(1);
      expect(loaded[0]).toEqual(deck);
    });

    it('should update an existing deck with the same id', () => {
      const deck = makeDeck();
      service.saveDeck(deck);

      const updated = makeDeck({ name: 'Updated Deck' });
      service.saveDeck(updated);

      const loaded = service.loadDecks();
      expect(loaded).toHaveLength(1);
      expect(loaded[0].name).toBe('Updated Deck');
    });

    it('should add a new deck when id does not exist', () => {
      service.saveDeck(makeDeck({ id: 'deck-1' }));
      service.saveDeck(makeDeck({ id: 'deck-2', name: 'Second Deck' }));

      const loaded = service.loadDecks();
      expect(loaded).toHaveLength(2);
    });

    it('should delete a deck by id', () => {
      service.saveDeck(makeDeck({ id: 'deck-1' }));
      service.saveDeck(makeDeck({ id: 'deck-2', name: 'Second' }));

      service.deleteDeck('deck-1');

      const loaded = service.loadDecks();
      expect(loaded).toHaveLength(1);
      expect(loaded[0].id).toBe('deck-2');
    });

    it('should handle deleting a non-existent deck gracefully', () => {
      service.saveDeck(makeDeck({ id: 'deck-1' }));
      service.deleteDeck('non-existent');

      const loaded = service.loadDecks();
      expect(loaded).toHaveLength(1);
    });

    it('should handle corrupted JSON gracefully', () => {
      localStorageMock.setItem('hex-deckbuilder:decks', '{{invalid json');
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const loaded = service.loadDecks();
      expect(loaded).toEqual([]);
      expect(consoleSpy).toHaveBeenCalled();

      consoleSpy.mockRestore();
    });

    it('should handle non-array JSON gracefully', () => {
      localStorageMock.setItem('hex-deckbuilder:decks', JSON.stringify('just a string'));

      const loaded = service.loadDecks();
      expect(loaded).toEqual([]);
    });
  });
});
