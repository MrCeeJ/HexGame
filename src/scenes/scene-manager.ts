/**
 * Scene Manager - manages scene lifecycle and navigation.
 * Supports clean state transitions, memory cleanup, and back navigation.
 */

export type SceneName =
  | 'main-menu'
  | 'card-designer'
  | 'deck-builder'
  | 'deck-selection'
  | 'map-selection'
  | 'game-session'
  | 'victory';

export interface Scene {
  enter(): void;
  exit(): void;
  update(dt: number): void;
  render(): void;
}

export interface SceneManager {
  registerScene(name: SceneName, scene: Scene): void;
  switchTo(name: SceneName): void;
  goBack(): void;
  getCurrentScene(): Scene | null;
  getCurrentSceneName(): SceneName | null;
  update(dt: number): void;
  render(): void;
}

export function createSceneManager(): SceneManager {
  const registry = new Map<SceneName, Scene>();
  let currentSceneName: SceneName | null = null;
  let currentScene: Scene | null = null;
  const history: SceneName[] = [];

  return {
    registerScene(name: SceneName, scene: Scene): void {
      registry.set(name, scene);
    },

    switchTo(name: SceneName): void {
      const nextScene = registry.get(name);
      if (!nextScene) {
        throw new Error(`Scene "${name}" is not registered.`);
      }

      if (currentScene) {
        currentScene.exit();
      }

      // Push the previous scene to history for back navigation
      if (currentSceneName !== null) {
        history.push(currentSceneName);
      }

      currentSceneName = name;
      currentScene = nextScene;
      currentScene.enter();
    },

    goBack(): void {
      if (history.length === 0) {
        return;
      }

      const previousName = history.pop()!;
      const previousScene = registry.get(previousName);
      if (!previousScene) {
        throw new Error(`Scene "${previousName}" is not registered.`);
      }

      if (currentScene) {
        currentScene.exit();
      }

      currentSceneName = previousName;
      currentScene = previousScene;
      currentScene.enter();
    },

    getCurrentScene(): Scene | null {
      return currentScene;
    },

    getCurrentSceneName(): SceneName | null {
      return currentSceneName;
    },

    update(dt: number): void {
      if (currentScene) {
        currentScene.update(dt);
      }
    },

    render(): void {
      if (currentScene) {
        currentScene.render();
      }
    },
  };
}
