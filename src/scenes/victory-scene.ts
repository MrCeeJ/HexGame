/**
 * Victory Scene - displays match result (win/loss/draw) and a results table
 * comparing player vs AI statistics. Provides a Continue button to return to the main menu.
 */

import { Container, Graphics, Text, Application } from 'pixi.js';
import type { Scene, SceneManager } from './scene-manager';
import type { PlayerId, MatchStatistics } from '../core/types';

export interface GameResult {
  winner: PlayerId | 'draw';
  elapsedTime: number; // seconds
  matchStatistics: MatchStatistics;
}

export interface ResultRow {
  label: string;
  playerValue: string;
  aiValue: string;
}

export interface VictoryButton {
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  onClick: () => void;
}

export interface VictoryState {
  result: GameResult | null;
  title: string;
  rows: ResultRow[];
  buttons: VictoryButton[];
}

/**
 * Formats elapsed time in seconds to mm:ss format.
 */
export function formatElapsedTime(seconds: number): string {
  const totalSeconds = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return `${mm}:${ss}`;
}

export class VictoryScene implements Scene {
  private sceneManager: SceneManager;
  private state: VictoryState;
  private container: Container | null = null;

  constructor(sceneManager: SceneManager) {
    this.sceneManager = sceneManager;

    const buttonWidth = 240;
    const buttonHeight = 50;
    const centerX = 400;

    this.state = {
      result: null,
      title: '',
      rows: [],
      buttons: [
        {
          label: 'Continue',
          x: centerX - buttonWidth / 2,
          y: 500,
          width: buttonWidth,
          height: buttonHeight,
          onClick: () => this.handleContinue(),
        },
      ],
    };
  }

  /**
   * Configure the result to display before entering the scene.
   */
  setResult(result: GameResult): void {
    this.state.result = result;
    this.state.title = this.resolveTitle(result.winner);
    this.state.rows = this.buildResultRows(result);
  }

  enter(): void {
    this.createUI();
  }

  exit(): void {
    this.destroyUI();
  }

  update(_dt: number): void {
    // No dynamic updates needed for the victory screen
  }

  render(): void {
    // Rendering handled by PixiJS display objects
  }

  /** Get the current state for testing purposes */
  getState(): VictoryState {
    return this.state;
  }

  /** Handle button click by label - useful for testing */
  handleButtonClick(label: string): void {
    const button = this.state.buttons.find((b) => b.label === label);
    if (button) {
      button.onClick();
    }
  }

  private resolveTitle(winner: GameResult['winner']): string {
    switch (winner) {
      case 'player':
        return 'Victory!';
      case 'ai':
        return 'Defeat!';
      case 'draw':
        return 'Draw!';
    }
  }

  private buildResultRows(result: GameResult): ResultRow[] {
    const { matchStatistics, elapsedTime } = result;
    const p = matchStatistics.player;
    const a = matchStatistics.ai;

    return [
      {
        label: 'Buildings Produced',
        playerValue: String(p.buildingsProduced),
        aiValue: String(a.buildingsProduced),
      },
      {
        label: 'Units Produced',
        playerValue: String(p.unitsProduced),
        aiValue: String(a.unitsProduced),
      },
      {
        label: 'Total Damage Dealt',
        playerValue: String(p.totalDamageDealt),
        aiValue: String(a.totalDamageDealt),
      },
      {
        label: 'Game Length',
        playerValue: formatElapsedTime(elapsedTime),
        aiValue: formatElapsedTime(elapsedTime),
      },
    ];
  }

  private handleContinue(): void {
    this.sceneManager.switchTo('main-menu');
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

    const screenW = app.screen.width;
    const centerX = screenW / 2;

    // Title
    const titleColor = this.state.result?.winner === 'player' ? 0x44ff44 :
                        this.state.result?.winner === 'ai' ? 0xff4444 : 0xffff44;
    const title = new Text({
      text: this.state.title,
      style: {
        fontFamily: 'Arial',
        fontSize: 56,
        fill: titleColor,
        align: 'center',
      },
    });
    title.anchor.set(0.5);
    title.x = centerX;
    title.y = 60;
    container.addChild(title);

    // Column headers: ★ Player   vs   AI ★
    const winner = this.state.result?.winner;
    const playerHeader = winner === 'player' ? '★ Player' : 'Player';
    const aiHeader = winner === 'ai' ? 'AI ★' : 'AI';

    const headerY = 130;
    const leftColX = centerX - 200;
    const rightColX = centerX + 200;

    const playerHeaderText = new Text({
      text: playerHeader,
      style: {
        fontFamily: 'Arial',
        fontSize: 28,
        fill: winner === 'player' ? 0xffdd44 : 0xffffff,
        align: 'left',
      },
    });
    playerHeaderText.anchor.set(0.5);
    playerHeaderText.x = leftColX;
    playerHeaderText.y = headerY;
    container.addChild(playerHeaderText);

    const vsText = new Text({
      text: 'vs',
      style: {
        fontFamily: 'Arial',
        fontSize: 22,
        fill: 0x999999,
        align: 'center',
      },
    });
    vsText.anchor.set(0.5);
    vsText.x = centerX;
    vsText.y = headerY;
    container.addChild(vsText);

    const aiHeaderText = new Text({
      text: aiHeader,
      style: {
        fontFamily: 'Arial',
        fontSize: 28,
        fill: winner === 'ai' ? 0xffdd44 : 0xffffff,
        align: 'right',
      },
    });
    aiHeaderText.anchor.set(0.5);
    aiHeaderText.x = rightColX;
    aiHeaderText.y = headerY;
    container.addChild(aiHeaderText);

    // Separator line
    const separator = new Graphics();
    separator.rect(centerX - 250, headerY + 30, 500, 2);
    separator.fill({ color: 0x555555 });
    container.addChild(separator);

    // Result rows
    const startY = headerY + 70;
    const rowSpacing = 45;

    for (let i = 0; i < this.state.rows.length; i++) {
      const row = this.state.rows[i];
      const rowY = startY + i * rowSpacing;

      // Player value (left)
      const playerVal = new Text({
        text: row.playerValue,
        style: {
          fontFamily: 'Arial',
          fontSize: 22,
          fill: 0xcccccc,
          align: 'center',
        },
      });
      playerVal.anchor.set(0.5);
      playerVal.x = leftColX;
      playerVal.y = rowY;
      container.addChild(playerVal);

      // Label (center)
      const label = new Text({
        text: row.label,
        style: {
          fontFamily: 'Arial',
          fontSize: 20,
          fill: 0x888888,
          align: 'center',
        },
      });
      label.anchor.set(0.5);
      label.x = centerX;
      label.y = rowY;
      container.addChild(label);

      // AI value (right)
      const aiVal = new Text({
        text: row.aiValue,
        style: {
          fontFamily: 'Arial',
          fontSize: 22,
          fill: 0xcccccc,
          align: 'center',
        },
      });
      aiVal.anchor.set(0.5);
      aiVal.x = rightColX;
      aiVal.y = rowY;
      container.addChild(aiVal);
    }

    // Continue button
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
      this.container = null;
    }
  }
}
