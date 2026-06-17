import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DeckBuilderScene } from './deck-builder-scene';
import type { SceneManager } from './scene-manager';
import type { StorageService } from '../storage/storage-service';
import { ConfigLoader } from '../config/config-loader';
import type {
  CardDefinition,
  CastleTypeDefinition,
  DeckDefinition,
} from '../core/types';
import { DECK_MIN, DECK_MAX } from '../core/constants';

function createMockSceneManager(): SceneManager {
  return {
    registerScene: vi.fn(),
    switchTo: vi.fn(),
    goBack: vi.fn(),
    getCurrentScene: vi.fn().mockReturnValue(null),
    getCurrentSceneName: vi.fn().mockReturnValue(null),
    update: vi.fn(),
    render: vi.fn(),
  };
}

function createMockCard(id: string, name = `Card ${id}`): CardDefinition {
  return {
    id,
    name,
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
  };
}

function createMockDeck(id = 'deck-1', cardCount = 10): DeckDefinition {
  return {
    id,
    name: `Deck ${id}`,
    cardIds: Array.from({ length: cardCount }, (_, i) => `card-${i}`),
    castleType: 'Wizard Tower',
  };
}

const MOCK_CASTLE_TYPES: CastleTypeDefinition[] = [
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
  {
    name: "Knight's Cathedral",
    startingHealth: 1200,
    unitTheme: 'knight',
    startingResources: { Gold: 10, Stone: 5 },
    passiveProduction: { Food: 2, Wood: 1, Stone: 2 },
    passiveBonus: {
      target: 'units',
      property: 'health',
      modifier: { type: 'multiplier', value: 1.25 },
    },
    drawRate: 10,
  },
  {
    name: 'Orc Den',
    startingHealth: 700,
    unitTheme: 'orc',
    startingResources: { Gold: 15, Food: 5 },
    passiveProduction: { Food: 2, Wood: 2, Stone: 1 },
    passiveBonus: {
      target: 'units',
      property: 'attackDamage',
      modifier: { type: 'multiplier', value: 1.25 },
    },
    drawRate: 7,
  },
];

function createMockStorageService(
  cards: CardDefinition[] = [],
  decks: DeckDefinition[] = []
): StorageService {
  const cardStore = [...cards];
  const deckStore = [...decks];

  return {
    saveCard: vi.fn((card: CardDefinition) => {
      const idx = cardStore.findIndex((c) => c.id === card.id);
      if (idx >= 0) cardStore[idx] = card;
      else cardStore.push(card);
    }),
    loadCards: vi.fn(() => [...cardStore]),
    deleteCard: vi.fn((id: string) => {
      const idx = cardStore.findIndex((c) => c.id === id);
      if (idx >= 0) cardStore.splice(idx, 1);
    }),
    saveDeck: vi.fn((deck: DeckDefinition) => {
      const idx = deckStore.findIndex((d) => d.id === deck.id);
      if (idx >= 0) deckStore[idx] = deck;
      else deckStore.push(deck);
    }),
    loadDecks: vi.fn(() => [...deckStore]),
    deleteDeck: vi.fn((id: string) => {
      const idx = deckStore.findIndex((d) => d.id === id);
      if (idx >= 0) deckStore.splice(idx, 1);
    }),
    seedExampleData: vi.fn().mockResolvedValue(undefined),
    exportCards: vi.fn(() => '[]'),
    exportDecks: vi.fn(() => '[]'),
    importCards: vi.fn(),
    importDecks: vi.fn(),
  };
}

function createConfigLoader(): ConfigLoader {
  return ConfigLoader.createFromData({
    castleTypes: MOCK_CASTLE_TYPES,
    attributes: [],
  });
}

describe('DeckBuilderScene', () => {
  let sceneManager: SceneManager;
  let storageService: StorageService;
  let configLoader: ConfigLoader;
  let scene: DeckBuilderScene;
  let cards: CardDefinition[];

  beforeEach(() => {
    cards = Array.from({ length: 15 }, (_, i) => createMockCard(`card-${i}`));
    sceneManager = createMockSceneManager();
    storageService = createMockStorageService(cards);
    configLoader = createConfigLoader();
    scene = new DeckBuilderScene(sceneManager, storageService, configLoader);
    scene.enter();
  });

  describe('enter()', () => {
    it('loads available cards from storage', () => {
      const state = scene.getState();
      expect(state.availableCards).toHaveLength(15);
    });

    it('loads castle types from config', () => {
      const state = scene.getState();
      expect(state.castleTypes).toHaveLength(3);
    });

    it('starts in list view', () => {
      expect(scene.getState().view).toBe('list');
    });

    it('starts with empty editor', () => {
      const editor = scene.getState().editor;
      expect(editor.name).toBe('');
      expect(editor.cardIds).toHaveLength(0);
      expect(editor.castleType).toBeNull();
    });

    it('clears previous errors', () => {
      // Force an error first
      scene.startNewDeck();
      scene.saveDeck(); // will fail validation
      expect(scene.getState().errors.length).toBeGreaterThan(0);

      scene.enter();
      expect(scene.getState().errors).toHaveLength(0);
    });
  });

  describe('exit()', () => {
    it('clears errors and messages', () => {
      scene.startNewDeck();
      scene.saveDeck();
      scene.exit();
      expect(scene.getState().errors).toHaveLength(0);
      expect(scene.getState().message).toBeNull();
    });
  });

  describe('view navigation', () => {
    it('startNewDeck switches to edit view', () => {
      scene.startNewDeck();
      expect(scene.getState().view).toBe('edit');
    });

    it('startNewDeck resets editor state', () => {
      scene.startNewDeck();
      scene.addCard('card-0');
      scene.setDeckName('Test');

      scene.startNewDeck();
      const editor = scene.getState().editor;
      expect(editor.name).toBe('');
      expect(editor.cardIds).toHaveLength(0);
    });

    it('cancelEdit returns to list view', () => {
      scene.startNewDeck();
      scene.cancelEdit();
      expect(scene.getState().view).toBe('list');
    });

    it('goBack calls sceneManager.goBack()', () => {
      scene.goBack();
      expect(sceneManager.goBack).toHaveBeenCalled();
    });
  });

  describe('editDeck()', () => {
    it('loads an existing deck into the editor', () => {
      const deck = createMockDeck('deck-1', 12);
      const svc = createMockStorageService(cards, [deck]);
      const sc = new DeckBuilderScene(sceneManager, svc, configLoader);
      sc.enter();

      sc.editDeck('deck-1');

      const editor = sc.getState().editor;
      expect(editor.id).toBe('deck-1');
      expect(editor.name).toBe('Deck deck-1');
      expect(editor.cardIds).toHaveLength(12);
      expect(editor.castleType).toBe('Wizard Tower');
    });

    it('switches to edit view', () => {
      const deck = createMockDeck('deck-1');
      const svc = createMockStorageService(cards, [deck]);
      const sc = new DeckBuilderScene(sceneManager, svc, configLoader);
      sc.enter();

      sc.editDeck('deck-1');
      expect(sc.getState().view).toBe('edit');
    });

    it('does nothing if deck not found', () => {
      scene.editDeck('nonexistent');
      expect(scene.getState().view).toBe('list');
    });
  });

  describe('addCard()', () => {
    it('adds a card to the editor deck', () => {
      scene.startNewDeck();
      scene.addCard('card-0');
      expect(scene.getState().editor.cardIds).toContain('card-0');
    });

    it('increments card count by exactly 1', () => {
      scene.startNewDeck();
      scene.addCard('card-0');
      expect(scene.getTotalCardCount()).toBe(1);
    });

    it('allows adding the same card multiple times', () => {
      scene.startNewDeck();
      scene.addCard('card-0');
      scene.addCard('card-0');
      expect(scene.getCardCount('card-0')).toBe(2);
    });

    it('does not exceed DECK_MAX', () => {
      scene.startNewDeck();
      for (let i = 0; i < DECK_MAX + 5; i++) {
        scene.addCard(`card-${i % 15}`);
      }
      expect(scene.getTotalCardCount()).toBe(DECK_MAX);
    });

    it('does not add non-existent cards', () => {
      scene.startNewDeck();
      scene.addCard('nonexistent-card');
      expect(scene.getTotalCardCount()).toBe(0);
    });
  });

  describe('removeCard()', () => {
    it('removes one instance of a card', () => {
      scene.startNewDeck();
      scene.addCard('card-0');
      scene.addCard('card-0');
      scene.removeCard('card-0');
      expect(scene.getCardCount('card-0')).toBe(1);
    });

    it('decreases total count by exactly 1', () => {
      scene.startNewDeck();
      scene.addCard('card-0');
      scene.addCard('card-1');
      scene.removeCard('card-0');
      expect(scene.getTotalCardCount()).toBe(1);
    });

    it('does nothing if card not in deck', () => {
      scene.startNewDeck();
      scene.addCard('card-0');
      scene.removeCard('card-99');
      expect(scene.getTotalCardCount()).toBe(1);
    });
  });

  describe('selectCastleType()', () => {
    it('sets the castle type in the editor', () => {
      scene.startNewDeck();
      scene.selectCastleType('Orc Den');
      expect(scene.getState().editor.castleType).toBe('Orc Den');
    });

    it('does nothing for invalid castle type name', () => {
      scene.startNewDeck();
      scene.selectCastleType('Invalid' as any);
      expect(scene.getState().editor.castleType).toBeNull();
    });
  });

  describe('getSelectedCastleTypeDetails()', () => {
    it('returns null when no castle type is selected', () => {
      scene.startNewDeck();
      expect(scene.getSelectedCastleTypeDetails()).toBeNull();
    });

    it('returns full castle type definition when selected', () => {
      scene.startNewDeck();
      scene.selectCastleType('Wizard Tower');
      const details = scene.getSelectedCastleTypeDetails();

      expect(details).not.toBeNull();
      expect(details!.name).toBe('Wizard Tower');
      expect(details!.startingHealth).toBe(800);
      expect(details!.unitTheme).toBe('mage');
      expect(details!.drawRate).toBe(12);
      expect(details!.passiveBonus.target).toBe('buildings');
      expect(details!.passiveBonus.property).toBe('harvestRate');
      expect(details!.startingResources).toEqual({ Gold: 11, Mana: 6 });
      expect(details!.passiveProduction).toEqual({
        Food: 1,
        Wood: 1,
        Stone: 1,
        Mana: 1,
        Gold: 1,
      });
    });

    it('returns correct details for Knights Cathedral', () => {
      scene.startNewDeck();
      scene.selectCastleType("Knight's Cathedral");
      const details = scene.getSelectedCastleTypeDetails();

      expect(details!.startingHealth).toBe(1200);
      expect(details!.drawRate).toBe(10);
    });
  });

  describe('saveDeck()', () => {
    function buildValidDeck(sc: DeckBuilderScene): void {
      sc.startNewDeck();
      sc.setDeckName('My Deck');
      for (let i = 0; i < DECK_MIN; i++) {
        sc.addCard(`card-${i % 15}`);
      }
      sc.selectCastleType('Wizard Tower');
    }

    it('saves a valid deck successfully', () => {
      buildValidDeck(scene);
      const result = scene.saveDeck();
      expect(result).toBe(true);
      expect(scene.getState().errors).toHaveLength(0);
    });

    it('returns to list view on successful save', () => {
      buildValidDeck(scene);
      scene.saveDeck();
      expect(scene.getState().view).toBe('list');
    });

    it('shows success message after save', () => {
      buildValidDeck(scene);
      scene.saveDeck();
      expect(scene.getState().message).toContain('saved successfully');
    });

    it('calls storageService.saveDeck on success', () => {
      buildValidDeck(scene);
      scene.saveDeck();
      expect(storageService.saveDeck).toHaveBeenCalled();
    });

    it('fails with errors when card count below minimum', () => {
      scene.startNewDeck();
      scene.setDeckName('Small Deck');
      scene.addCard('card-0');
      scene.selectCastleType('Wizard Tower');

      const result = scene.saveDeck();
      expect(result).toBe(false);
      expect(scene.getState().errors.length).toBeGreaterThan(0);
      expect(scene.getState().errors.some((e) => e.includes(`${DECK_MIN}`))).toBe(true);
    });

    it('fails with errors when no castle type selected', () => {
      scene.startNewDeck();
      scene.setDeckName('No Castle');
      for (let i = 0; i < DECK_MIN; i++) {
        scene.addCard(`card-${i % 15}`);
      }

      const result = scene.saveDeck();
      expect(result).toBe(false);
      expect(scene.getState().errors.some((e) => e.toLowerCase().includes('castle'))).toBe(
        true
      );
    });

    it('fails with errors when deck name is empty', () => {
      scene.startNewDeck();
      for (let i = 0; i < DECK_MIN; i++) {
        scene.addCard(`card-${i % 15}`);
      }
      scene.selectCastleType('Orc Den');

      const result = scene.saveDeck();
      expect(result).toBe(false);
      expect(scene.getState().errors.some((e) => e.toLowerCase().includes('name'))).toBe(
        true
      );
    });

    it('stays in edit view on validation failure', () => {
      scene.startNewDeck();
      scene.saveDeck();
      expect(scene.getState().view).toBe('edit');
    });

    it('refreshes saved decks list after save', () => {
      buildValidDeck(scene);
      scene.saveDeck();
      expect(storageService.loadDecks).toHaveBeenCalled();
    });
  });

  describe('deleteDeck()', () => {
    it('calls storageService.deleteDeck', () => {
      const deck = createMockDeck('deck-to-delete');
      const svc = createMockStorageService(cards, [deck]);
      const sc = new DeckBuilderScene(sceneManager, svc, configLoader);
      sc.enter();

      sc.deleteDeck('deck-to-delete');
      expect(svc.deleteDeck).toHaveBeenCalledWith('deck-to-delete');
    });

    it('refreshes the decks list after deletion', () => {
      const deck = createMockDeck('deck-1');
      const svc = createMockStorageService(cards, [deck]);
      const sc = new DeckBuilderScene(sceneManager, svc, configLoader);
      sc.enter();

      sc.deleteDeck('deck-1');
      expect(svc.loadDecks).toHaveBeenCalled();
    });

    it('shows deletion message', () => {
      scene.deleteDeck('some-deck');
      expect(scene.getState().message).toContain('deleted');
    });
  });

  describe('canAddCards()', () => {
    it('returns true when deck is below max', () => {
      scene.startNewDeck();
      expect(scene.canAddCards()).toBe(true);
    });

    it('returns false when deck is at max', () => {
      scene.startNewDeck();
      for (let i = 0; i < DECK_MAX; i++) {
        scene.addCard(`card-${i % 15}`);
      }
      expect(scene.canAddCards()).toBe(false);
    });
  });

  describe('meetsMinimumSize()', () => {
    it('returns false when below minimum', () => {
      scene.startNewDeck();
      scene.addCard('card-0');
      expect(scene.meetsMinimumSize()).toBe(false);
    });

    it('returns true when at minimum', () => {
      scene.startNewDeck();
      for (let i = 0; i < DECK_MIN; i++) {
        scene.addCard(`card-${i % 15}`);
      }
      expect(scene.meetsMinimumSize()).toBe(true);
    });
  });

  describe('update()', () => {
    it('decreases message timer over time', () => {
      scene.deleteDeck('x'); // triggers a message
      const initialTimer = scene.getState().messageTimer;
      scene.update(500);
      expect(scene.getState().messageTimer).toBe(initialTimer - 500);
    });

    it('clears message when timer expires', () => {
      scene.deleteDeck('x');
      scene.update(5000);
      expect(scene.getState().message).toBeNull();
      expect(scene.getState().messageTimer).toBe(0);
    });
  });

  describe('saved decks display (Requirement 3.7)', () => {
    it('loads saved decks on enter', () => {
      const deck1 = createMockDeck('deck-1');
      const deck2 = createMockDeck('deck-2');
      const svc = createMockStorageService(cards, [deck1, deck2]);
      const sc = new DeckBuilderScene(sceneManager, svc, configLoader);
      sc.enter();

      expect(sc.getState().savedDecks).toHaveLength(2);
    });
  });

  describe('available cards display (Requirement 3.1)', () => {
    it('displays all cards from storage', () => {
      expect(scene.getState().availableCards).toHaveLength(15);
      expect(scene.getState().availableCards[0].id).toBe('card-0');
    });
  });
});
