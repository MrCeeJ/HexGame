import { Application } from 'pixi.js';
import { createSceneManager } from './scenes/scene-manager';
import type { Scene, SceneManager } from './scenes/scene-manager';
import { ConfigLoader } from './config/config-loader';
import { LocalStorageService } from './storage/storage-service';
import { MainMenuScene } from './scenes/main-menu-scene';
import { CardDesignerScene } from './scenes/card-designer-scene';
import { DeckBuilderScene } from './scenes/deck-builder-scene';
import { DeckSelectionScene } from './scenes/deck-selection-scene';
import { MapSelectionScene } from './scenes/map-selection-scene';
import { GameSessionScene } from './scenes/game-session-scene';
import { VictoryScene } from './scenes/victory-scene';
import type { GameSessionConfig } from './core/game-session';

/**
 * GameSessionProxy acts as a lazy factory for GameSessionScene.
 * Since the game session requires runtime configuration (selected deck, map, etc.),
 * this proxy resolves those dependencies from prior scenes when entered,
 * then delegates all Scene methods to the real GameSessionScene.
 */
class GameSessionProxy implements Scene {
  private sceneManager: SceneManager;
  private configLoader: ConfigLoader;
  private storageService: LocalStorageService;
  private deckSelectionScene: DeckSelectionScene;
  private mapSelectionScene: MapSelectionScene;
  private victoryScene: VictoryScene;
  private realScene: GameSessionScene | null = null;

  constructor(
    sceneManager: SceneManager,
    configLoader: ConfigLoader,
    storageService: LocalStorageService,
    deckSelectionScene: DeckSelectionScene,
    mapSelectionScene: MapSelectionScene,
    victoryScene: VictoryScene
  ) {
    this.sceneManager = sceneManager;
    this.configLoader = configLoader;
    this.storageService = storageService;
    this.deckSelectionScene = deckSelectionScene;
    this.mapSelectionScene = mapSelectionScene;
    this.victoryScene = victoryScene;
  }

  enter(): void {
    const selectedDeck = this.deckSelectionScene.getSelectedDeck();
    const selectedMap = this.mapSelectionScene.getSelectedMap();

    if (!selectedDeck || !selectedMap) {
      console.error('[GameSessionProxy] Missing deck or map selection. Returning to main menu.');
      this.sceneManager.switchTo('main-menu');
      return;
    }

    // Load all cards and castle types from storage/config
    const allCards = this.storageService.loadCards();
    const castleTypes = this.configLoader.loadCastleTypes();
    const aiDecks = this.configLoader.loadAIDecks();

    // Resolve player castle type from the deck definition
    const playerCastleType = castleTypes.find((ct) => ct.name === selectedDeck.castleType);
    if (!playerCastleType) {
      console.error('[GameSessionProxy] Player castle type not found:', selectedDeck.castleType);
      this.sceneManager.switchTo('main-menu');
      return;
    }

    // Pick an AI deck (first available, or build a fallback)
    const aiDeck = aiDecks.length > 0 ? aiDecks[0] : selectedDeck;

    // Pick AI castle type (different from player if possible, else same)
    const aiCastleType =
      castleTypes.find((ct) => ct.name !== selectedDeck.castleType) ?? playerCastleType;

    const sessionConfig: GameSessionConfig = {
      map: selectedMap,
      playerDeck: selectedDeck,
      aiDeck,
      allCards,
      playerCastleType,
      aiCastleType,
    };

    this.realScene = new GameSessionScene(this.sceneManager, this.configLoader, sessionConfig, this.victoryScene);
    this.realScene.enter();
  }

  exit(): void {
    if (this.realScene) {
      this.realScene.exit();
      this.realScene = null;
    }
  }

  update(dt: number): void {
    if (this.realScene) {
      this.realScene.update(dt);
    }
  }

  render(): void {
    if (this.realScene) {
      this.realScene.render();
    }
  }
}

/**
 * Main entry point - initializes PixiJS, loads config, creates scene manager,
 * registers all scenes, and starts the game loop.
 */
async function initGame(): Promise<void> {
  // Initialize PixiJS Application
  const app = new Application();

  await app.init({
    background: '#1a1a2e',
    resizeTo: window,
    antialias: true,
  });

  const container = document.getElementById('game-canvas');
  if (!container) {
    throw new Error('Game canvas container not found');
  }

  container.appendChild(app.canvas);

  // Store app reference for scene UI rendering
  (window as unknown as { __PIXI_APP__: Application }).__PIXI_APP__ = app;

  // Initialize ConfigLoader (loads all JSON data files)
  const configLoader = new ConfigLoader();
  await configLoader.initialize();

  // Create storage service and seed example data on first launch
  const storageService = new LocalStorageService();
  await storageService.seedExampleData();

  // Create scene manager
  const sceneManager = createSceneManager();

  // Create scene instances
  const mainMenuScene = new MainMenuScene(sceneManager, storageService);
  const cardDesignerScene = new CardDesignerScene(sceneManager, storageService, configLoader);
  const deckBuilderScene = new DeckBuilderScene(sceneManager, storageService, configLoader);
  const deckSelectionScene = new DeckSelectionScene(sceneManager, storageService);
  const mapSelectionScene = new MapSelectionScene(sceneManager, configLoader);
  const victoryScene = new VictoryScene(sceneManager);

  // Game session uses a proxy that resolves runtime config on enter
  const gameSessionProxy = new GameSessionProxy(
    sceneManager,
    configLoader,
    storageService,
    deckSelectionScene,
    mapSelectionScene,
    victoryScene
  );

  // Register all scenes
  sceneManager.registerScene('main-menu', mainMenuScene);
  sceneManager.registerScene('card-designer', cardDesignerScene);
  sceneManager.registerScene('deck-builder', deckBuilderScene);
  sceneManager.registerScene('deck-selection', deckSelectionScene);
  sceneManager.registerScene('map-selection', mapSelectionScene);
  sceneManager.registerScene('game-session', gameSessionProxy);
  sceneManager.registerScene('victory', victoryScene);

  // Start at main menu
  sceneManager.switchTo('main-menu');

  // Game loop: update + render each frame
  let lastTime = performance.now();

  app.ticker.add(() => {
    const now = performance.now();
    const dt = now - lastTime;
    lastTime = now;

    sceneManager.update(dt);
    sceneManager.render();
  });
}

initGame().catch((err) => {
  console.error('Failed to initialize game:', err);
  // Show error on screen
  const errDiv = document.createElement('div');
  errDiv.style.cssText = 'color:red;font-size:20px;padding:20px;';
  errDiv.textContent = 'Failed to initialize: ' + (err?.message || err);
  document.body.appendChild(errDiv);
});
