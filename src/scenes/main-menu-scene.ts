/**
 * Main Menu Scene - displays navigation options for Card Designer, Deck Builder, and Play Game.
 * Checks for existing decks before allowing Play Game navigation.
 */

import { Container, Graphics, Text, Application } from 'pixi.js';
import type { Scene, SceneManager } from './scene-manager';
import type { StorageService } from '../storage/storage-service';

export interface MainMenuButton {
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  onClick: () => void;
}

export interface MainMenuState {
  buttons: MainMenuButton[];
  message: string | null;
  messageTimer: number;
}

export class MainMenuScene implements Scene {
  private sceneManager: SceneManager;
  private storageService: StorageService;
  private state: MainMenuState;
  private container: Container | null = null;

  constructor(sceneManager: SceneManager, storageService: StorageService) {
    this.sceneManager = sceneManager;
    this.storageService = storageService;

    const buttonWidth = 240;
    const buttonHeight = 50;
    const startY = 200;
    const spacing = 70;
    const centerX = 400; // center of 800px canvas

    this.state = {
      buttons: [
        {
          label: 'Card Designer',
          x: centerX - buttonWidth / 2,
          y: startY,
          width: buttonWidth,
          height: buttonHeight,
          onClick: () => this.handleCardDesigner(),
        },
        {
          label: 'Deck Builder',
          x: centerX - buttonWidth / 2,
          y: startY + spacing,
          width: buttonWidth,
          height: buttonHeight,
          onClick: () => this.handleDeckBuilder(),
        },
        {
          label: 'Play Game',
          x: centerX - buttonWidth / 2,
          y: startY + spacing * 2,
          width: buttonWidth,
          height: buttonHeight,
          onClick: () => this.handlePlayGame(),
        },
      ],
      message: null,
      messageTimer: 0,
    };
  }

  enter(): void {
    this.state.message = null;
    this.state.messageTimer = 0;
    this.createUI();
  }

  exit(): void {
    this.destroyUI();
    this.state.message = null;
    this.state.messageTimer = 0;
  }

  update(dt: number): void {
    if (this.state.message && this.state.messageTimer > 0) {
      this.state.messageTimer -= dt;
      if (this.state.messageTimer <= 0) {
        this.state.message = null;
        this.state.messageTimer = 0;
      }
    }
  }

  render(): void {
    // Rendering handled by PixiJS display objects when available
  }

  /** Get the current state for testing purposes */
  getState(): MainMenuState {
    return this.state;
  }

  /** Handle button click by label - useful for testing */
  handleButtonClick(label: string): void {
    const button = this.state.buttons.find((b) => b.label === label);
    if (button) {
      button.onClick();
    }
  }

  private handleCardDesigner(): void {
    this.sceneManager.switchTo('card-designer');
  }

  private handleDeckBuilder(): void {
    this.sceneManager.switchTo('deck-builder');
  }

  private handlePlayGame(): void {
    const decks = this.storageService.loadDecks();
    if (decks.length > 0) {
      this.sceneManager.switchTo('deck-selection');
    } else {
      this.state.message = 'Please create a deck first before starting a game.';
      this.state.messageTimer = 3000; // show for 3 seconds
    }
  }

  private createUI(): void {
    // PixiJS UI creation - gracefully handled when not in a browser/PixiJS context
    try {
      if (typeof window !== 'undefined' && (window as any).__PIXI_APP__) {
        const app = (window as any).__PIXI_APP__ as Application;
        this.createPixiUI(app);
      }
    } catch {
      // Graceful fallback for testing - UI state is still managed via this.state
    }
  }

  private createPixiUI(app: Application): void {
    const container = new Container();
    this.container = container;

    // Title
    const title = new Text({
      text: 'Hex Deckbuilder',
      style: {
        fontFamily: 'Arial',
        fontSize: 48,
        fill: 0xffffff,
        align: 'center',
      },
    });
    title.anchor.set(0.5);
    title.x = app.screen.width / 2;
    title.y = 100;
    container.addChild(title);

    // Create buttons
    const centerX = app.screen.width / 2;
    for (const btn of this.state.buttons) {
      const buttonContainer = new Container();
      buttonContainer.eventMode = 'static';
      buttonContainer.cursor = 'pointer';

      const bg = new Graphics();
      bg.roundRect(0, 0, btn.width, btn.height, 8);
      bg.fill({ color: 0x333366 });
      buttonContainer.addChild(bg);

      const label = new Text({
        text: btn.label,
        style: {
          fontFamily: 'Arial',
          fontSize: 20,
          fill: 0xffffff,
          align: 'center',
        },
      });
      label.anchor.set(0.5);
      label.x = btn.width / 2;
      label.y = btn.height / 2;
      buttonContainer.addChild(label);

      buttonContainer.x = centerX - btn.width / 2;
      buttonContainer.y = btn.y;
      buttonContainer.on('pointerdown', () => btn.onClick());

      container.addChild(buttonContainer);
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
