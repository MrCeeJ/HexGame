import { describe, it, expect, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import { LocalStorageService } from '../storage/storage-service';
import type { CardDefinition, DeckDefinition, ResourceType, CastleTypeName } from '../core/types';

// Mock localStorage for Node test environment
const localStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: (key: string) => store[key] ?? null,
    setItem: (key: string, value: string) => { store[key] = value; },
    removeItem: (key: string) => { delete store[key]; },
    clear: () => { store = {}; },
  };
})();
Object.defineProperty(globalThis, 'localStorage', { value: localStorageMock });

// --- Arbitraries ---

const resourceTypeArb: fc.Arbitrary<ResourceType> = fc.constantFrom(
  'Food', 'Wood', 'Stone', 'Metal', 'Gold', 'Mana'
);

const castleTypeArb: fc.Arbitrary<CastleTypeName> = fc.constantFrom(
  'Wizard Tower', "Knight's Cathedral", 'Orc Den'
);

const harvestEntryArb = fc.record({
  resourceType: resourceTypeArb,
  harvestRate: fc.integer({ min: 1, max: 10 }),
});

const cardDefinitionArb: fc.Arbitrary<CardDefinition> = fc.record({
  id: fc.uuid(),
  name: fc.string({ minLength: 1, maxLength: 30 }).filter(s => s.trim().length > 0),
  type: fc.constantFrom('building' as const, 'unit-producing' as const),
  costType: resourceTypeArb,
  costAmount: fc.integer({ min: 1, max: 99 }),
  visualAppearance: fc.string({ minLength: 1, maxLength: 20 }),
  harvestRadius: fc.integer({ min: 1, max: 5 }),
  harvestEntries: fc.array(harvestEntryArb, { minLength: 1, maxLength: 3 }),
  unitSpawnRate: fc.integer({ min: 0, max: 10 }),
  unitHealth: fc.integer({ min: 0, max: 500 }),
  unitAttackDamage: fc.integer({ min: 0, max: 100 }),
  unitMovementSpeed: fc.integer({ min: 0, max: 5 }),
  attributes: fc.array(fc.string({ minLength: 1, maxLength: 10 }), { minLength: 0, maxLength: 3 }),
});

const deckDefinitionArb: fc.Arbitrary<DeckDefinition> = fc.record({
  id: fc.uuid(),
  name: fc.string({ minLength: 1, maxLength: 30 }).filter(s => s.trim().length > 0),
  cardIds: fc.array(fc.uuid(), { minLength: 10, maxLength: 30 }),
  castleType: castleTypeArb,
});

// --- Tests ---

describe('Storage Service Property Tests', () => {
  let storage: LocalStorageService;

  beforeEach(() => {
    localStorageMock.clear();
    storage = new LocalStorageService();
  });

  /**
   * Property 1: Card Persistence Round-Trip
   * **Validates: Requirements 2.4**
   *
   * For any valid CardDefinition, saving it via saveCard and then calling
   * loadCards should produce a list containing a CardDefinition equivalent
   * to the original (all fields match).
   */
  it('Property 1: Card Persistence Round-Trip', () => {
    fc.assert(
      fc.property(cardDefinitionArb, (card) => {
        localStorageMock.clear();
        const service = new LocalStorageService();

        service.saveCard(card);
        const loaded = service.loadCards();

        expect(loaded).toHaveLength(1);
        const loadedCard = loaded.find(c => c.id === card.id);
        expect(loadedCard).toBeDefined();
        expect(loadedCard).toEqual(card);
      }),
      { numRuns: 100 }
    );
  });

  /**
   * Property 6: Deck Persistence Round-Trip
   * **Validates: Requirements 3.5**
   *
   * For any valid DeckDefinition (with 10-30 cardIds and a castle type),
   * saving it via saveDeck and then calling loadDecks should produce a list
   * containing a DeckDefinition equivalent to the original.
   */
  it('Property 6: Deck Persistence Round-Trip', () => {
    fc.assert(
      fc.property(deckDefinitionArb, (deck) => {
        localStorageMock.clear();
        const service = new LocalStorageService();

        service.saveDeck(deck);
        const loaded = service.loadDecks();

        expect(loaded).toHaveLength(1);
        const loadedDeck = loaded.find(d => d.id === deck.id);
        expect(loadedDeck).toBeDefined();
        expect(loadedDeck).toEqual(deck);
      }),
      { numRuns: 100 }
    );
  });
});
