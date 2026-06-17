import { describe, it, expect, vi } from 'vitest';
import { createSceneManager, Scene, SceneName } from './scene-manager.ts';

function createMockScene(): Scene {
  return {
    enter: vi.fn(),
    exit: vi.fn(),
    update: vi.fn(),
    render: vi.fn(),
  };
}

describe('SceneManager', () => {
  describe('registerScene', () => {
    it('registers a scene without error', () => {
      const manager = createSceneManager();
      const scene = createMockScene();
      expect(() => manager.registerScene('main-menu', scene)).not.toThrow();
    });
  });

  describe('switchTo', () => {
    it('calls enter() on the new scene', () => {
      const manager = createSceneManager();
      const scene = createMockScene();
      manager.registerScene('main-menu', scene);

      manager.switchTo('main-menu');

      expect(scene.enter).toHaveBeenCalledTimes(1);
    });

    it('calls exit() on the current scene before entering the new one', () => {
      const manager = createSceneManager();
      const menuScene = createMockScene();
      const designerScene = createMockScene();
      manager.registerScene('main-menu', menuScene);
      manager.registerScene('card-designer', designerScene);

      manager.switchTo('main-menu');
      manager.switchTo('card-designer');

      expect(menuScene.exit).toHaveBeenCalledTimes(1);
      expect(designerScene.enter).toHaveBeenCalledTimes(1);
    });

    it('calls exit() before enter() in the correct order', () => {
      const manager = createSceneManager();
      const callOrder: string[] = [];

      const menuScene: Scene = {
        enter: () => callOrder.push('menu-enter'),
        exit: () => callOrder.push('menu-exit'),
        update: vi.fn(),
        render: vi.fn(),
      };
      const designerScene: Scene = {
        enter: () => callOrder.push('designer-enter'),
        exit: () => callOrder.push('designer-exit'),
        update: vi.fn(),
        render: vi.fn(),
      };

      manager.registerScene('main-menu', menuScene);
      manager.registerScene('card-designer', designerScene);

      manager.switchTo('main-menu');
      manager.switchTo('card-designer');

      expect(callOrder).toEqual(['menu-enter', 'menu-exit', 'designer-enter']);
    });

    it('throws when switching to an unregistered scene', () => {
      const manager = createSceneManager();
      expect(() => manager.switchTo('card-designer')).toThrow(
        'Scene "card-designer" is not registered.'
      );
    });

    it('updates the current scene reference', () => {
      const manager = createSceneManager();
      const scene = createMockScene();
      manager.registerScene('deck-builder', scene);

      manager.switchTo('deck-builder');

      expect(manager.getCurrentScene()).toBe(scene);
      expect(manager.getCurrentSceneName()).toBe('deck-builder');
    });
  });

  describe('goBack', () => {
    it('returns to the previous scene', () => {
      const manager = createSceneManager();
      const menuScene = createMockScene();
      const designerScene = createMockScene();
      manager.registerScene('main-menu', menuScene);
      manager.registerScene('card-designer', designerScene);

      manager.switchTo('main-menu');
      manager.switchTo('card-designer');
      manager.goBack();

      expect(manager.getCurrentScene()).toBe(menuScene);
      expect(manager.getCurrentSceneName()).toBe('main-menu');
    });

    it('calls exit() on current and enter() on previous when going back', () => {
      const manager = createSceneManager();
      const menuScene = createMockScene();
      const designerScene = createMockScene();
      manager.registerScene('main-menu', menuScene);
      manager.registerScene('card-designer', designerScene);

      manager.switchTo('main-menu');
      manager.switchTo('card-designer');

      // Reset mocks to track only the goBack calls
      menuScene.enter.mockClear();
      designerScene.exit.mockClear();

      manager.goBack();

      expect(designerScene.exit).toHaveBeenCalledTimes(1);
      expect(menuScene.enter).toHaveBeenCalledTimes(1);
    });

    it('does nothing when history is empty', () => {
      const manager = createSceneManager();
      const scene = createMockScene();
      manager.registerScene('main-menu', scene);
      manager.switchTo('main-menu');

      // No previous scene to go back to
      manager.goBack();

      expect(manager.getCurrentScene()).toBe(scene);
      expect(manager.getCurrentSceneName()).toBe('main-menu');
    });

    it('supports multiple levels of back navigation', () => {
      const manager = createSceneManager();
      const menuScene = createMockScene();
      const deckSelScene = createMockScene();
      const mapSelScene = createMockScene();
      manager.registerScene('main-menu', menuScene);
      manager.registerScene('deck-selection', deckSelScene);
      manager.registerScene('map-selection', mapSelScene);

      manager.switchTo('main-menu');
      manager.switchTo('deck-selection');
      manager.switchTo('map-selection');

      manager.goBack();
      expect(manager.getCurrentSceneName()).toBe('deck-selection');

      manager.goBack();
      expect(manager.getCurrentSceneName()).toBe('main-menu');

      // Can't go further back
      manager.goBack();
      expect(manager.getCurrentSceneName()).toBe('main-menu');
    });

    it('goBack does not push to history (avoids infinite loops)', () => {
      const manager = createSceneManager();
      const menuScene = createMockScene();
      const designerScene = createMockScene();
      manager.registerScene('main-menu', menuScene);
      manager.registerScene('card-designer', designerScene);

      manager.switchTo('main-menu');
      manager.switchTo('card-designer');
      manager.goBack();

      // After going back to main-menu, there should be no more history
      manager.goBack();
      expect(manager.getCurrentSceneName()).toBe('main-menu');
    });
  });

  describe('getCurrentScene', () => {
    it('returns null when no scene has been activated', () => {
      const manager = createSceneManager();
      expect(manager.getCurrentScene()).toBeNull();
      expect(manager.getCurrentSceneName()).toBeNull();
    });
  });

  describe('update', () => {
    it('forwards update(dt) to the current scene', () => {
      const manager = createSceneManager();
      const scene = createMockScene();
      manager.registerScene('game-session', scene);
      manager.switchTo('game-session');

      manager.update(16.67);

      expect(scene.update).toHaveBeenCalledWith(16.67);
    });

    it('does nothing when no scene is active', () => {
      const manager = createSceneManager();
      expect(() => manager.update(16.67)).not.toThrow();
    });
  });

  describe('render', () => {
    it('forwards render() to the current scene', () => {
      const manager = createSceneManager();
      const scene = createMockScene();
      manager.registerScene('victory', scene);
      manager.switchTo('victory');

      manager.render();

      expect(scene.render).toHaveBeenCalledTimes(1);
    });

    it('does nothing when no scene is active', () => {
      const manager = createSceneManager();
      expect(() => manager.render()).not.toThrow();
    });
  });

  describe('lifecycle integration', () => {
    it('full navigation flow: menu → designer → back → deck-builder', () => {
      const manager = createSceneManager();
      const callLog: string[] = [];

      const scenes: Record<string, Scene> = {};
      for (const name of ['main-menu', 'card-designer', 'deck-builder'] as SceneName[]) {
        scenes[name] = {
          enter: () => callLog.push(`${name}:enter`),
          exit: () => callLog.push(`${name}:exit`),
          update: () => callLog.push(`${name}:update`),
          render: () => callLog.push(`${name}:render`),
        };
        manager.registerScene(name, scenes[name]);
      }

      manager.switchTo('main-menu');
      manager.switchTo('card-designer');
      manager.goBack();
      manager.switchTo('deck-builder');

      expect(callLog).toEqual([
        'main-menu:enter',
        'main-menu:exit',
        'card-designer:enter',
        'card-designer:exit',
        'main-menu:enter',
        'main-menu:exit',
        'deck-builder:enter',
      ]);
    });
  });
});
