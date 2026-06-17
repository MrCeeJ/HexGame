/**
 * DeckSelectionScene displays all saved decks for selection.
 * After the player chooses a deck, navigates to the map selection scene.
 *
 * Flow: Main Menu → Deck Selection → Map Selection → Game Session
 *
 * Validates: Requirements 1.4, 14.6
 */

import { Container, Graphics, Text, Application } from 'pixi.js';
import type { DeckDefinition } from '../core/types';
import type { StorageService } from '../storage/storage-service';
import type { Scene, SceneManager } from './scene-manager';

export class DeckSelectionScene implements Scene {
  private sceneManager: SceneManager;
  private storageService: StorageService;
  private decks: DeckDefinition[] = [];
  private selectedDeck: DeckDefinition | null = null;
  private container: Container | null = null;

  constructor(sceneManager: SceneManager, storageService: StorageService) {
    this.sceneManager = sceneManager;
    this.storageService = storageService;
  }

  enter(): void {
    this.decks = this.storageService.loadDecks();
    this.selectedDeck = null;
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
   * Returns the list of available decks loaded on enter.
   */
  getDecks(): DeckDefinition[] {
    return this.decks;
  }

  /**
   * Selects a deck by its ID and navigates to the map selection scene.
   * If the deck ID is not found, does nothing.
   */
  selectDeck(deckId: string): void {
    const deck = this.decks.find((d) => d.id === deckId);
    if (!deck) return;

    this.selectedDeck = deck;
    this.sceneManager.switchTo('map-selection');
  }

  /**
   * Returns the currently selected deck, or null if none has been selected.
   */
  getSelectedDeck(): DeckDefinition | null {
    return this.selectedDeck;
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
      text: 'Select a Deck',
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
      this.sceneManager.switchTo('main-menu');
    });
    container.addChild(backBtn);

    // Deck list
    const startY = 130;
    const itemHeight = 70;
    const itemWidth = 400;
    const itemX = screenWidth / 2 - itemWidth / 2;

    if (this.decks.length === 0) {
      const emptyText = new Text({
        text: 'No decks found. Create a deck first!',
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
      for (let i = 0; i < this.decks.length; i++) {
        const deck = this.decks[i];
        const itemContainer = new Container();
        itemContainer.eventMode = 'static';
        itemContainer.cursor = 'pointer';

        const bg = new Graphics();
        bg.roundRect(0, 0, itemWidth, itemHeight - 10, 8);
        bg.fill({ color: 0x2a2a4e });
        bg.stroke({ width: 2, color: 0x4444aa });
        itemContainer.addChild(bg);

        const nameText = new Text({
          text: deck.name,
          style: {
            fontFamily: 'Arial',
            fontSize: 22,
            fill: 0xffffff,
          },
        });
        nameText.x = 16;
        nameText.y = 10;
        itemContainer.addChild(nameText);

        const castleText = new Text({
          text: `Castle: ${deck.castleType}`,
          style: {
            fontFamily: 'Arial',
            fontSize: 14,
            fill: 0xbbbbbb,
          },
        });
        castleText.x = 16;
        castleText.y = 36;
        itemContainer.addChild(castleText);

        itemContainer.x = itemX;
        itemContainer.y = startY + i * itemHeight;
        itemContainer.on('pointerdown', () => {
          this.selectDeck(deck.id);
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
