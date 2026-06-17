/**
 * MapSelectionScene displays all available maps for selection.
 * After the player chooses a map, navigates to the game session scene.
 *
 * Flow: Main Menu → Deck Selection → Map Selection → Game Session
 *
 * Validates: Requirements 1.4, 14.6
 */

import { Container, Graphics, Text, Application } from 'pixi.js';
import type { MapDefinition } from '../core/types';
import type { ConfigLoader } from '../config/config-loader';
import type { Scene, SceneManager } from './scene-manager';

export class MapSelectionScene implements Scene {
  private sceneManager: SceneManager;
  private configLoader: ConfigLoader;
  private maps: MapDefinition[] = [];
  private selectedMap: MapDefinition | null = null;
  private container: Container | null = null;

  constructor(sceneManager: SceneManager, configLoader: ConfigLoader) {
    this.sceneManager = sceneManager;
    this.configLoader = configLoader;
  }

  enter(): void {
    this.maps = this.configLoader.loadMaps();
    this.selectedMap = null;
    this.createUI();
  }

  exit(): void {
    this.destroyUI();
  }

  update(_dt: number): void {
    // No continuous updates needed for a selection screen
  }

  render(): void {
    // Rendering handled by PixiJS display objects
  }

  /**
   * Returns the list of available maps loaded on enter.
   */
  getMaps(): MapDefinition[] {
    return this.maps;
  }

  /**
   * Selects a map by its ID and navigates to the game session scene.
   * If the map ID is not found, does nothing.
   */
  selectMap(mapId: string): void {
    const map = this.maps.find((m) => m.id === mapId);
    if (!map) return;

    this.selectedMap = map;
    this.sceneManager.switchTo('game-session');
  }

  /**
   * Returns the currently selected map, or null if none has been selected.
   */
  getSelectedMap(): MapDefinition | null {
    return this.selectedMap;
  }

  private createUI(): void {
    try {
      if (typeof window !== 'undefined' && (window as any).__PIXI_APP__) {
        const app = (window as any).__PIXI_APP__ as Application;
        this.createPixiUI(app);
      }
    } catch {
      // Graceful fallback for testing
    }
  }

  private createPixiUI(app: Application): void {
    const container = new Container();
    this.container = container;

    const screenWidth = app.screen.width;

    // Title
    const title = new Text({
      text: 'Select a Map',
      style: {
        fontFamily: 'Arial',
        fontSize: 42,
        fill: 0xffffff,
        align: 'center',
      },
    });
    title.anchor.set(0.5);
    title.x = screenWidth / 2;
    title.y = 60;
    container.addChild(title);

    // Back button
    const backBtn = new Container();
    backBtn.eventMode = 'static';
    backBtn.cursor = 'pointer';

    const backBg = new Graphics();
    backBg.roundRect(0, 0, 120, 40, 6);
    backBg.fill({ color: 0x663333 });
    backBtn.addChild(backBg);

    const backLabel = new Text({
      text: '← Back',
      style: {
        fontFamily: 'Arial',
        fontSize: 18,
        fill: 0xffffff,
        align: 'center',
      },
    });
    backLabel.anchor.set(0.5);
    backLabel.x = 60;
    backLabel.y = 20;
    backBtn.addChild(backLabel);

    backBtn.x = 20;
    backBtn.y = 20;
    backBtn.on('pointerdown', () => {
      this.sceneManager.switchTo('deck-selection');
    });
    container.addChild(backBtn);

    // Map list
    const startY = 130;
    const itemHeight = 70;
    const itemWidth = 400;
    const itemX = screenWidth / 2 - itemWidth / 2;

    if (this.maps.length === 0) {
      const emptyText = new Text({
        text: 'No maps available.',
        style: {
          fontFamily: 'Arial',
          fontSize: 20,
          fill: 0xaaaaaa,
          align: 'center',
        },
      });
      emptyText.anchor.set(0.5);
      emptyText.x = screenWidth / 2;
      emptyText.y = startY + 40;
      container.addChild(emptyText);
    } else {
      for (let i = 0; i < this.maps.length; i++) {
        const map = this.maps[i];
        const itemContainer = new Container();
        itemContainer.eventMode = 'static';
        itemContainer.cursor = 'pointer';

        const bg = new Graphics();
        bg.roundRect(0, 0, itemWidth, itemHeight - 10, 8);
        bg.fill({ color: 0x2a4e2a });
        bg.stroke({ width: 2, color: 0x44aa44 });
        itemContainer.addChild(bg);

        const nameText = new Text({
          text: map.name,
          style: {
            fontFamily: 'Arial',
            fontSize: 22,
            fill: 0xffffff,
          },
        });
        nameText.x = 16;
        nameText.y = 10;
        itemContainer.addChild(nameText);

        const sizeText = new Text({
          text: `Size: ${map.size}×${map.size}`,
          style: {
            fontFamily: 'Arial',
            fontSize: 14,
            fill: 0xbbbbbb,
          },
        });
        sizeText.x = 16;
        sizeText.y = 36;
        itemContainer.addChild(sizeText);

        itemContainer.x = itemX;
        itemContainer.y = startY + i * itemHeight;
        itemContainer.on('pointerdown', () => {
          this.selectMap(map.id);
        });

        container.addChild(itemContainer);
      }
    }

    app.stage.addChild(container);
  }

  private destroyUI(): void {
    if (this.container) {
      this.container.destroy({ children: true });
    }
    this.container = null;
  }
}
