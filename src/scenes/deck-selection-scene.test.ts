import { describe, it, expect, vi } from 'vitest';
import { DeckSelectionScene } from './deck-selection-scene';
import type { DeckDefinition } from '../core/types';
import type { StorageService } from '../storage/storage-service';
import type { SceneManager } from './scene-manager';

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

function createMockStorageService(decks: DeckDefinition[] = []): StorageService {
  return {
    saveCard: vi.fn(),
    loadCards: vi.fn().mockReturnValue([]),
    deleteCard: vi.fn(),
    saveDeck: vi.fn(),
    loadDecks: vi.fn().mockReturnValue(decks),
    deleteDeck: vi.fn(),
    seedExampleData: vi.fn().mockResolvedValue(undefined),
    exportCards: vi.fn().mockReturnValue('[]'),
    exportDecks: vi.fn().mockReturnValue('[]'),
    importCards: vi.fn(),
    importDecks: vi.fn(),
  };
}

function createTestDeck(id: string, name: string): DeckDefinition {
  return {
    id,
    name,
    cardIds: ['card-1', 'card-2', 'card-3', 'card-4', 'card-5', 'card-6', 'card-7', 'card-8', 'card-9', 'card-10'],
    castleType: 'Wizard Tower',
  };
}

describe('DeckSelectionScene', () => {
  describe('enter', () => {
    it('loads decks from storage service on enter', () => {
      const decks = [createTestDeck('d1', 'Rush Deck'), createTestDeck('d2', 'Economy Deck')];
      const storage = createMockStorageService(decks);
      const sceneManager = createMockSceneManager();
      const scene = new DeckSelectionScene(sceneManager, storage);

      scene.enter();

      expect(storage.loadDecks).toHaveBeenCalledTimes(1);
      expect(scene.getDecks()).toEqual(decks);
    });

    it('resets selected deck on enter', () => {
      const decks = [createTestDeck('d1', 'Rush Deck')];
      const storage = createMockStorageService(decks);
      const sceneManager = createMockSceneManager();
      const scene = new DeckSelectionScene(sceneManager, storage);

      scene.enter();
      scene.selectDeck('d1');
      scene.enter();

      expect(scene.getSelectedDeck()).toBeNull();
    });
  });

  describe('selectDeck', () => {
    it('stores the selected deck and navigates to map-selection', () => {
      const decks = [createTestDeck('d1', 'Rush Deck'), createTestDeck('d2', 'Economy Deck')];
      const storage = createMockStorageService(decks);
      const sceneManager = createMockSceneManager();
      const scene = new DeckSelectionScene(sceneManager, storage);

      scene.enter();
      scene.selectDeck('d2');

      expect(scene.getSelectedDeck()).toEqual(decks[1]);
      expect(sceneManager.switchTo).toHaveBeenCalledWith('map-selection');
    });

    it('does nothing when deck ID is not found', () => {
      const decks = [createTestDeck('d1', 'Rush Deck')];
      const storage = createMockStorageService(decks);
      const sceneManager = createMockSceneManager();
      const scene = new DeckSelectionScene(sceneManager, storage);

      scene.enter();
      scene.selectDeck('nonexistent');

      expect(scene.getSelectedDeck()).toBeNull();
      expect(sceneManager.switchTo).not.toHaveBeenCalled();
    });
  });

  describe('getSelectedDeck', () => {
    it('returns null when no deck has been selected', () => {
      const storage = createMockStorageService([]);
      const sceneManager = createMockSceneManager();
      const scene = new DeckSelectionScene(sceneManager, storage);

      expect(scene.getSelectedDeck()).toBeNull();
    });
  });

  describe('getDecks', () => {
    it('returns empty array when no decks exist', () => {
      const storage = createMockStorageService([]);
      const sceneManager = createMockSceneManager();
      const scene = new DeckSelectionScene(sceneManager, storage);

      scene.enter();

      expect(scene.getDecks()).toEqual([]);
    });
  });

  describe('Scene interface', () => {
    it('implements exit without errors', () => {
      const storage = createMockStorageService([]);
      const sceneManager = createMockSceneManager();
      const scene = new DeckSelectionScene(sceneManager, storage);

      expect(() => scene.exit()).not.toThrow();
    });

    it('implements update without errors', () => {
      const storage = createMockStorageService([]);
      const sceneManager = createMockSceneManager();
      const scene = new DeckSelectionScene(sceneManager, storage);

      expect(() => scene.update(16.67)).not.toThrow();
    });

    it('implements render without errors', () => {
      const storage = createMockStorageService([]);
      const sceneManager = createMockSceneManager();
      const scene = new DeckSelectionScene(sceneManager, storage);

      expect(() => scene.render()).not.toThrow();
    });
  });
});
