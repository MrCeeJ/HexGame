import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MainMenuScene } from './main-menu-scene';
import type { SceneManager } from './scene-manager';
import type { StorageService } from '../storage/storage-service';
import type { DeckDefinition } from '../core/types';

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

function createMockDeck(id = 'deck-1'): DeckDefinition {
  return {
    id,
    name: 'Test Deck',
    cardIds: Array.from({ length: 10 }, (_, i) => `card-${i}`),
    castleType: 'Wizard Tower',
  };
}

describe('MainMenuScene', () => {
  let sceneManager: SceneManager;
  let storageService: StorageService;
  let scene: MainMenuScene;

  beforeEach(() => {
    sceneManager = createMockSceneManager();
    storageService = createMockStorageService();
    scene = new MainMenuScene(sceneManager, storageService);
  });

  describe('initialization', () => {
    it('creates three navigation buttons', () => {
      const state = scene.getState();
      expect(state.buttons).toHaveLength(3);
      expect(state.buttons[0].label).toBe('Card Designer');
      expect(state.buttons[1].label).toBe('Deck Builder');
      expect(state.buttons[2].label).toBe('Play Game');
    });

    it('starts with no message displayed', () => {
      const state = scene.getState();
      expect(state.message).toBeNull();
    });
  });

  describe('enter()', () => {
    it('clears any previous message on enter', () => {
      // Trigger a message first
      scene.handleButtonClick('Play Game');
      expect(scene.getState().message).not.toBeNull();

      scene.enter();
      expect(scene.getState().message).toBeNull();
    });
  });

  describe('exit()', () => {
    it('clears message and timer on exit', () => {
      scene.handleButtonClick('Play Game');
      scene.exit();
      expect(scene.getState().message).toBeNull();
      expect(scene.getState().messageTimer).toBe(0);
    });
  });

  describe('Card Designer button', () => {
    it('navigates to card-designer scene on click', () => {
      scene.handleButtonClick('Card Designer');
      expect(sceneManager.switchTo).toHaveBeenCalledWith('card-designer');
    });
  });

  describe('Deck Builder button', () => {
    it('navigates to deck-builder scene on click', () => {
      scene.handleButtonClick('Deck Builder');
      expect(sceneManager.switchTo).toHaveBeenCalledWith('deck-builder');
    });
  });

  describe('Play Game button', () => {
    it('navigates to deck-selection when decks exist', () => {
      const deckStorageService = createMockStorageService([createMockDeck()]);
      const menuScene = new MainMenuScene(sceneManager, deckStorageService);

      menuScene.handleButtonClick('Play Game');

      expect(sceneManager.switchTo).toHaveBeenCalledWith('deck-selection');
    });

    it('navigates to deck-selection when multiple decks exist', () => {
      const deckStorageService = createMockStorageService([
        createMockDeck('deck-1'),
        createMockDeck('deck-2'),
      ]);
      const menuScene = new MainMenuScene(sceneManager, deckStorageService);

      menuScene.handleButtonClick('Play Game');

      expect(sceneManager.switchTo).toHaveBeenCalledWith('deck-selection');
    });

    it('shows message when no decks exist', () => {
      scene.handleButtonClick('Play Game');

      expect(sceneManager.switchTo).not.toHaveBeenCalled();
      const state = scene.getState();
      expect(state.message).toBe('Please create a deck first before starting a game.');
    });

    it('does not navigate when no decks exist', () => {
      scene.handleButtonClick('Play Game');
      expect(sceneManager.switchTo).not.toHaveBeenCalled();
    });

    it('sets a message timer when showing the no-decks message', () => {
      scene.handleButtonClick('Play Game');
      expect(scene.getState().messageTimer).toBeGreaterThan(0);
    });
  });

  describe('update()', () => {
    it('decreases message timer over time', () => {
      scene.handleButtonClick('Play Game');
      const initialTimer = scene.getState().messageTimer;

      scene.update(1000);

      expect(scene.getState().messageTimer).toBe(initialTimer - 1000);
    });

    it('clears message when timer expires', () => {
      scene.handleButtonClick('Play Game');

      scene.update(5000); // More than the 3000ms timer

      expect(scene.getState().message).toBeNull();
      expect(scene.getState().messageTimer).toBe(0);
    });

    it('does nothing when no message is displayed', () => {
      scene.update(1000);
      expect(scene.getState().message).toBeNull();
    });
  });

  describe('handleButtonClick', () => {
    it('does nothing for unknown button labels', () => {
      scene.handleButtonClick('Unknown');
      expect(sceneManager.switchTo).not.toHaveBeenCalled();
      expect(scene.getState().message).toBeNull();
    });
  });
});
