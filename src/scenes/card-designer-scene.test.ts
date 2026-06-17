import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  CardDesignerScene,
  createEmptyForm,
  formToCardDefinition,
  cardToFormState,
  CardFormState,
} from './card-designer-scene';
import type { SceneManager } from './scene-manager';
import type { StorageService } from '../storage/storage-service';
import type { ConfigLoader } from '../config/config-loader';
import type { CardDefinition, DeckDefinition, AttributeDefinition } from '../core/types';

// === Test Helpers ===

function makeSceneManager(): SceneManager {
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

function makeStorageService(cards: CardDefinition[] = [], decks: DeckDefinition[] = []): StorageService {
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
    saveDeck: vi.fn(),
    loadDecks: vi.fn(() => [...deckStore]),
    deleteDeck: vi.fn(),
    seedExampleData: vi.fn().mockResolvedValue(undefined),
    exportCards: vi.fn(() => '[]'),
    exportDecks: vi.fn(() => '[]'),
    importCards: vi.fn(),
    importDecks: vi.fn(),
  };
}

const testAttributes: AttributeDefinition[] = [
  {
    name: 'Large',
    tag: 'LRG',
    costModifier: { type: 'multiplier', value: 1.5 },
    effects: [
      { target: 'building', property: 'health', modifier: { type: 'multiplier', value: 1.5 } },
    ],
  },
  {
    name: 'Fast',
    tag: 'FST',
    costModifier: { type: 'multiplier', value: 1.3 },
    effects: [
      { target: 'unit', property: 'movementSpeed', modifier: { type: 'multiplier', value: 1.5 } },
    ],
  },
  {
    name: 'Armored',
    tag: 'ARM',
    costModifier: { type: 'multiplier', value: 2.0 },
    effects: [
      { target: 'both', property: 'health', modifier: { type: 'multiplier', value: 2.0 } },
    ],
  },
];

function makeConfigLoader(attributes: AttributeDefinition[] = testAttributes): ConfigLoader {
  return {
    loadAttributes: vi.fn(() => attributes),
    loadCastleTypes: vi.fn(() => []),
    loadMaps: vi.fn(() => []),
    loadAIDecks: vi.fn(() => []),
    initialize: vi.fn(),
  } as unknown as ConfigLoader;
}

function makeValidCard(overrides: Partial<CardDefinition> = {}): CardDefinition {
  return {
    id: 'card-1',
    name: 'Test Building',
    type: 'building',
    costType: 'Gold',
    costAmount: 10,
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

function fillFormForValidBuilding(scene: CardDesignerScene): void {
  scene.updateField('name', 'Gold Mine');
  scene.updateField('type', 'building');
  scene.updateField('costType', 'Gold');
  scene.updateField('costAmount', 5);
  scene.updateField('visualAppearance', 'mine-01');
  scene.updateField('harvestRadius', 2);
  scene.updateHarvestEntry(0, 'resourceType', 'Gold');
  scene.updateHarvestEntry(0, 'harvestRate', 3);
}

function fillFormForValidUnitProducer(scene: CardDesignerScene): void {
  scene.updateField('name', 'Barracks');
  scene.updateField('type', 'unit-producing');
  scene.updateField('costType', 'Wood');
  scene.updateField('costAmount', 8);
  scene.updateField('visualAppearance', 'barracks-01');
  scene.updateField('unitSpawnRate', 5);
  scene.updateField('unitHealth', 100);
  scene.updateField('unitAttackDamage', 10);
  scene.updateField('unitMovementSpeed', 2);
}

// === Tests ===

describe('CardDesignerScene', () => {
  let scene: CardDesignerScene;
  let sceneManager: SceneManager;
  let storageService: StorageService;
  let configLoader: ConfigLoader;

  beforeEach(() => {
    sceneManager = makeSceneManager();
    storageService = makeStorageService();
    configLoader = makeConfigLoader();
    scene = new CardDesignerScene(sceneManager, storageService, configLoader);
  });

  describe('Scene Lifecycle', () => {
    it('should load cards and attributes on enter', () => {
      scene.enter();
      expect(storageService.loadCards).toHaveBeenCalled();
      expect(configLoader.loadAttributes).toHaveBeenCalled();
    });

    it('should reset form on enter', () => {
      scene.updateField('name', 'something');
      scene.enter();
      expect(scene.getState().form.name).toBe('');
    });

    it('should clear delete confirmation on exit', () => {
      const card = makeValidCard();
      storageService = makeStorageService([card], [{ id: 'd1', name: 'Deck1', cardIds: ['card-1'], castleType: 'Wizard Tower' }]);
      scene = new CardDesignerScene(sceneManager, storageService, configLoader);
      scene.enter();
      scene.requestDeleteCard('card-1');
      expect(scene.getState().deleteConfirmation).not.toBeNull();
      scene.exit();
      expect(scene.getState().deleteConfirmation).toBeNull();
    });
  });

  describe('Form State Management', () => {
    beforeEach(() => {
      scene.enter();
    });

    it('should start with empty form', () => {
      const form = scene.getState().form;
      expect(form.id).toBeNull();
      expect(form.name).toBe('');
      expect(form.type).toBe('');
    });

    it('should update fields', () => {
      scene.updateField('name', 'My Card');
      expect(scene.getState().form.name).toBe('My Card');
    });

    it('should load a card into the form for editing', () => {
      const card = makeValidCard({ name: 'Existing Card' });
      storageService = makeStorageService([card]);
      scene = new CardDesignerScene(sceneManager, storageService, configLoader);
      scene.enter();

      scene.editCard('card-1');
      const form = scene.getState().form;
      expect(form.id).toBe('card-1');
      expect(form.name).toBe('Existing Card');
      expect(form.type).toBe('building');
    });

    it('should do nothing when editing a non-existent card', () => {
      scene.editCard('nonexistent');
      expect(scene.getState().form.id).toBeNull();
    });

    it('should reset form to empty state', () => {
      scene.updateField('name', 'something');
      scene.resetForm();
      expect(scene.getState().form.name).toBe('');
      expect(scene.getState().form.id).toBeNull();
    });
  });

  describe('Harvest Entries', () => {
    beforeEach(() => {
      scene.enter();
    });

    it('should start with one default harvest entry', () => {
      expect(scene.getState().form.harvestEntries).toHaveLength(1);
    });

    it('should add a harvest entry', () => {
      scene.addHarvestEntry();
      expect(scene.getState().form.harvestEntries).toHaveLength(2);
    });

    it('should remove a harvest entry by index', () => {
      scene.addHarvestEntry();
      scene.removeHarvestEntry(0);
      expect(scene.getState().form.harvestEntries).toHaveLength(1);
    });

    it('should not remove with invalid index', () => {
      scene.removeHarvestEntry(-1);
      scene.removeHarvestEntry(99);
      expect(scene.getState().form.harvestEntries).toHaveLength(1);
    });

    it('should update harvest entry fields', () => {
      scene.updateHarvestEntry(0, 'resourceType', 'Stone');
      scene.updateHarvestEntry(0, 'harvestRate', 7);
      expect(scene.getState().form.harvestEntries[0].resourceType).toBe('Stone');
      expect(scene.getState().form.harvestEntries[0].harvestRate).toBe(7);
    });
  });

  describe('Attribute Management', () => {
    beforeEach(() => {
      scene.enter();
    });

    it('should return available attributes from config', () => {
      expect(scene.getAvailableAttributes()).toHaveLength(3);
    });

    it('should toggle an attribute on', () => {
      scene.toggleAttribute('LRG');
      expect(scene.getState().form.selectedAttributes).toContain('LRG');
    });

    it('should toggle an attribute off', () => {
      scene.toggleAttribute('LRG');
      scene.toggleAttribute('LRG');
      expect(scene.getState().form.selectedAttributes).not.toContain('LRG');
    });

    it('should recalculate modified cost when attribute toggled', () => {
      scene.updateField('costAmount', 10);
      scene.toggleAttribute('LRG'); // 1.5x multiplier
      expect(scene.getState().modifiedCost).toBe(15); // 10 * 1.5 = 15
    });

    it('should apply multiple attribute cost modifiers sequentially', () => {
      scene.updateField('costAmount', 10);
      scene.toggleAttribute('LRG'); // 1.5x
      scene.toggleAttribute('ARM'); // 2.0x
      // 10 * 1.5 = 15, 15 * 2.0 = 30
      expect(scene.getState().modifiedCost).toBe(30);
    });

    it('should recalculate modified cost when cost amount changes', () => {
      scene.toggleAttribute('LRG'); // 1.5x
      scene.updateField('costAmount', 20);
      expect(scene.getState().modifiedCost).toBe(30); // 20 * 1.5
    });
  });

  describe('Card Validation and Save', () => {
    beforeEach(() => {
      scene.enter();
    });

    it('should reject save with empty form', () => {
      const result = scene.saveCard();
      expect(result).toBe(false);
      expect(scene.getState().validationErrors.length).toBeGreaterThan(0);
    });

    it('should save a valid building card', () => {
      fillFormForValidBuilding(scene);
      const result = scene.saveCard();
      expect(result).toBe(true);
      expect(scene.getState().validationErrors).toHaveLength(0);
      expect(scene.getState().cards).toHaveLength(1);
      expect(scene.getState().cards[0].name).toBe('Gold Mine');
    });

    it('should save a valid unit-producing card', () => {
      fillFormForValidUnitProducer(scene);
      const result = scene.saveCard();
      expect(result).toBe(true);
      expect(scene.getState().cards).toHaveLength(1);
      expect(scene.getState().cards[0].type).toBe('unit-producing');
    });

    it('should reject duplicate card names', () => {
      fillFormForValidBuilding(scene);
      scene.saveCard();

      fillFormForValidBuilding(scene);
      // Name is same "Gold Mine"
      const result = scene.saveCard();
      expect(result).toBe(false);
      expect(scene.getState().validationErrors[0]).toContain('already exists');
    });

    it('should allow editing a card without name uniqueness conflict', () => {
      fillFormForValidBuilding(scene);
      scene.saveCard();

      const card = scene.getState().cards[0];
      scene.editCard(card.id);
      scene.updateField('costAmount', 20);
      const result = scene.saveCard();
      expect(result).toBe(true);
    });

    it('should reset form after successful save', () => {
      fillFormForValidBuilding(scene);
      scene.saveCard();
      expect(scene.getState().form.name).toBe('');
      expect(scene.getState().form.id).toBeNull();
    });

    it('should clear validation errors on field update', () => {
      scene.saveCard(); // Will fail
      expect(scene.getState().validationErrors.length).toBeGreaterThan(0);
      scene.updateField('name', 'X');
      expect(scene.getState().validationErrors).toHaveLength(0);
    });

    it('should save selected attributes with the card', () => {
      fillFormForValidBuilding(scene);
      scene.toggleAttribute('LRG');
      scene.saveCard();
      expect(scene.getState().cards[0].attributes).toContain('LRG');
    });
  });

  describe('Card Deletion', () => {
    let card: CardDefinition;

    beforeEach(() => {
      card = makeValidCard();
      storageService = makeStorageService([card]);
      scene = new CardDesignerScene(sceneManager, storageService, configLoader);
      scene.enter();
    });

    it('should delete a card not used in any deck', () => {
      scene.requestDeleteCard('card-1');
      expect(scene.getState().cards).toHaveLength(0);
      expect(scene.getState().deleteConfirmation).toBeNull();
    });

    it('should show confirmation when card is used in decks', () => {
      const deck: DeckDefinition = { id: 'd1', name: 'My Deck', cardIds: ['card-1'], castleType: 'Wizard Tower' };
      storageService = makeStorageService([card], [deck]);
      scene = new CardDesignerScene(sceneManager, storageService, configLoader);
      scene.enter();

      scene.requestDeleteCard('card-1');
      const confirmation = scene.getState().deleteConfirmation;
      expect(confirmation).not.toBeNull();
      expect(confirmation!.cardName).toBe('Test Building');
      expect(confirmation!.deckNames).toContain('My Deck');
      // Card should still exist
      expect(scene.getState().cards).toHaveLength(1);
    });

    it('should delete card after confirmation', () => {
      const deck: DeckDefinition = { id: 'd1', name: 'My Deck', cardIds: ['card-1'], castleType: 'Wizard Tower' };
      storageService = makeStorageService([card], [deck]);
      scene = new CardDesignerScene(sceneManager, storageService, configLoader);
      scene.enter();

      scene.requestDeleteCard('card-1');
      scene.confirmDelete();
      expect(scene.getState().cards).toHaveLength(0);
      expect(scene.getState().deleteConfirmation).toBeNull();
    });

    it('should cancel deletion', () => {
      const deck: DeckDefinition = { id: 'd1', name: 'My Deck', cardIds: ['card-1'], castleType: 'Wizard Tower' };
      storageService = makeStorageService([card], [deck]);
      scene = new CardDesignerScene(sceneManager, storageService, configLoader);
      scene.enter();

      scene.requestDeleteCard('card-1');
      scene.cancelDelete();
      expect(scene.getState().cards).toHaveLength(1);
      expect(scene.getState().deleteConfirmation).toBeNull();
    });

    it('should reset form when currently editing the deleted card', () => {
      scene.editCard('card-1');
      expect(scene.getState().form.id).toBe('card-1');
      scene.requestDeleteCard('card-1');
      expect(scene.getState().form.id).toBeNull();
    });

    it('should do nothing when deleting a non-existent card', () => {
      scene.requestDeleteCard('nonexistent');
      expect(scene.getState().cards).toHaveLength(1);
    });
  });

  describe('Navigation', () => {
    it('should navigate back via scene manager', () => {
      scene.goBack();
      expect(sceneManager.goBack).toHaveBeenCalled();
    });
  });
});

describe('Helper Functions', () => {
  describe('createEmptyForm', () => {
    it('should create a form with null id and empty name', () => {
      const form = createEmptyForm();
      expect(form.id).toBeNull();
      expect(form.name).toBe('');
      expect(form.type).toBe('');
      expect(form.costType).toBe('');
      expect(form.selectedAttributes).toHaveLength(0);
    });
  });

  describe('formToCardDefinition', () => {
    it('should convert a filled form to a partial card definition', () => {
      const form: CardFormState = {
        id: 'card-123',
        name: 'Test',
        type: 'building',
        costType: 'Gold',
        costAmount: 10,
        visualAppearance: 'mine-01',
        harvestRadius: 2,
        harvestEntries: [{ resourceType: 'Gold', harvestRate: 3 }],
        unitSpawnRate: 0,
        unitHealth: 0,
        unitAttackDamage: 0,
        unitMovementSpeed: 0,
        selectedAttributes: ['LRG'],
      };

      const partial = formToCardDefinition(form);
      expect(partial.id).toBe('card-123');
      expect(partial.name).toBe('Test');
      expect(partial.type).toBe('building');
      expect(partial.costType).toBe('Gold');
      expect(partial.attributes).toEqual(['LRG']);
    });

    it('should set type to undefined when empty string', () => {
      const form = createEmptyForm();
      const partial = formToCardDefinition(form);
      expect(partial.type).toBeUndefined();
      expect(partial.costType).toBeUndefined();
    });
  });

  describe('cardToFormState', () => {
    it('should convert a card definition to form state', () => {
      const card: CardDefinition = {
        id: 'card-1',
        name: 'Gold Mine',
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
        attributes: ['LRG'],
      };

      const form = cardToFormState(card);
      expect(form.id).toBe('card-1');
      expect(form.name).toBe('Gold Mine');
      expect(form.type).toBe('building');
      expect(form.selectedAttributes).toEqual(['LRG']);
    });

    it('should default harvest entries to one entry when card has none', () => {
      const card: CardDefinition = {
        id: 'card-1',
        name: 'Barracks',
        type: 'unit-producing',
        costType: 'Wood',
        costAmount: 8,
        visualAppearance: 'barracks-01',
        harvestRadius: 0,
        harvestEntries: [],
        unitSpawnRate: 5,
        unitHealth: 100,
        unitAttackDamage: 10,
        unitMovementSpeed: 2,
        attributes: [],
      };

      const form = cardToFormState(card);
      expect(form.harvestEntries).toHaveLength(1);
    });
  });
});
