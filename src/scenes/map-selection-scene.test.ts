import { describe, it, expect, vi } from 'vitest';
import { MapSelectionScene } from './map-selection-scene';
import type { MapDefinition } from '../core/types';
import type { ConfigLoader } from '../config/config-loader';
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

function createMockConfigLoader(maps: MapDefinition[] = []): ConfigLoader {
  return {
    loadAttributes: vi.fn().mockReturnValue([]),
    loadCastleTypes: vi.fn().mockReturnValue([]),
    loadMaps: vi.fn().mockReturnValue(maps),
    loadAIDecks: vi.fn().mockReturnValue([]),
    initialize: vi.fn().mockResolvedValue(undefined),
  } as unknown as ConfigLoader;
}

function createTestMap(id: string, name: string): MapDefinition {
  return {
    id,
    name,
    size: 7,
    cells: [],
  };
}

describe('MapSelectionScene', () => {
  describe('enter', () => {
    it('loads maps from config loader on enter', () => {
      const maps = [createTestMap('map-1', 'Greenfield Valley'), createTestMap('map-2', 'Iron Peaks')];
      const configLoader = createMockConfigLoader(maps);
      const sceneManager = createMockSceneManager();
      const scene = new MapSelectionScene(sceneManager, configLoader);

      scene.enter();

      expect(configLoader.loadMaps).toHaveBeenCalledTimes(1);
      expect(scene.getMaps()).toEqual(maps);
    });

    it('resets selected map on enter', () => {
      const maps = [createTestMap('map-1', 'Greenfield Valley')];
      const configLoader = createMockConfigLoader(maps);
      const sceneManager = createMockSceneManager();
      const scene = new MapSelectionScene(sceneManager, configLoader);

      scene.enter();
      scene.selectMap('map-1');
      scene.enter();

      expect(scene.getSelectedMap()).toBeNull();
    });
  });

  describe('selectMap', () => {
    it('stores the selected map and navigates to game-session', () => {
      const maps = [createTestMap('map-1', 'Greenfield Valley'), createTestMap('map-2', 'Iron Peaks')];
      const configLoader = createMockConfigLoader(maps);
      const sceneManager = createMockSceneManager();
      const scene = new MapSelectionScene(sceneManager, configLoader);

      scene.enter();
      scene.selectMap('map-2');

      expect(scene.getSelectedMap()).toEqual(maps[1]);
      expect(sceneManager.switchTo).toHaveBeenCalledWith('game-session');
    });

    it('does nothing when map ID is not found', () => {
      const maps = [createTestMap('map-1', 'Greenfield Valley')];
      const configLoader = createMockConfigLoader(maps);
      const sceneManager = createMockSceneManager();
      const scene = new MapSelectionScene(sceneManager, configLoader);

      scene.enter();
      scene.selectMap('nonexistent');

      expect(scene.getSelectedMap()).toBeNull();
      expect(sceneManager.switchTo).not.toHaveBeenCalled();
    });
  });

  describe('getSelectedMap', () => {
    it('returns null when no map has been selected', () => {
      const configLoader = createMockConfigLoader([]);
      const sceneManager = createMockSceneManager();
      const scene = new MapSelectionScene(sceneManager, configLoader);

      expect(scene.getSelectedMap()).toBeNull();
    });
  });

  describe('getMaps', () => {
    it('returns empty array when no maps are available', () => {
      const configLoader = createMockConfigLoader([]);
      const sceneManager = createMockSceneManager();
      const scene = new MapSelectionScene(sceneManager, configLoader);

      scene.enter();

      expect(scene.getMaps()).toEqual([]);
    });
  });

  describe('Scene interface', () => {
    it('implements exit without errors', () => {
      const configLoader = createMockConfigLoader([]);
      const sceneManager = createMockSceneManager();
      const scene = new MapSelectionScene(sceneManager, configLoader);

      expect(() => scene.exit()).not.toThrow();
    });

    it('implements update without errors', () => {
      const configLoader = createMockConfigLoader([]);
      const sceneManager = createMockSceneManager();
      const scene = new MapSelectionScene(sceneManager, configLoader);

      expect(() => scene.update(16.67)).not.toThrow();
    });

    it('implements render without errors', () => {
      const configLoader = createMockConfigLoader([]);
      const sceneManager = createMockSceneManager();
      const scene = new MapSelectionScene(sceneManager, configLoader);

      expect(() => scene.render()).not.toThrow();
    });
  });
});
