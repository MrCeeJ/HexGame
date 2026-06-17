/**
 * GameSessionScene - integrates the game loop, hex renderer, entity renderer,
 * and handles player interaction for card play.
 *
 * Manages:
 * - Game loop with all systems (resource, building, draw, pathfinding, movement, combat, AI, win condition)
 * - Hex board rendering with tilted perspective
 * - Entity rendering (buildings, units, castles)
 * - Player hand display (up to 7 cards) with attribute tags and modified costs
 * - Card play flow: select card → select hex → validate → place
 * - Resource pool counters for all 6 types
 * - Deck empty indicator
 * - "Play a card to begin!" waiting prompt during 'waiting-for-first-card' phase
 * - Transition from 'waiting-for-first-card' to 'active' on first successful card play
 *
 * Validates: Requirements 5.1, 5.4, 5.7, 5.9, 5.10, 10.1, 12.7
 */

import type { Scene, SceneManager } from './scene-manager';
import type { ConfigLoader } from '../config/config-loader';
import type {
  CardDefinition,
  GameState,
  HexCoord,
  ResourcePool,
  ResourceType,
  AttributeDefinition,
} from '../core/types';
import type { VictoryScene } from './victory-scene';
import { GameLoop } from '../core/game-loop';
import { GameSessionConfig, initializeGameSession } from '../core/game-session';
import { playCard, PlayResult } from '../core/card-play';
import { isTerrainValidForCard } from '../core/terrain-validation';
import { HexRenderer } from '../rendering/hex-renderer';
import { EntityRenderer } from '../rendering/entity-renderer';
import { PlacementPreview } from '../rendering/placement-preview';
import { ResourceSystem } from '../systems/resource-system';
import { BuildingSystem } from '../systems/building-system';
import { DrawSystem } from '../systems/draw-system';
import { PathfindingSystem } from '../systems/pathfinding-system';
import { MovementSystem } from '../systems/movement-system';
import { CombatSystem } from '../systems/combat-system';
import { WinConditionSystem } from '../systems/win-condition-system';
import { AISystem } from '../ai/ai-system';
import { Container, Application, Graphics, Text } from 'pixi.js';

/**
 * Represents the card play interaction state machine.
 */
export type CardPlayPhase =
  | { type: 'idle' }
  | { type: 'card-selected'; card: CardDefinition; handIndex: number }
  | { type: 'error'; reason: string; timer: number };

/**
 * UI state exposed for rendering and testing.
 */
export interface GameSessionUIState {
  hand: CardDefinition[];
  resources: ResourcePool;
  selectedCard: CardPlayPhase;
  deckEmpty: boolean;
  deckCount: number;
  validPlacementCells: HexCoord[];
  gameStatus: 'waiting-for-first-card' | 'active' | 'ended';
  attributes: AttributeDefinition[];
}

export class GameSessionScene implements Scene {
  private sceneManager: SceneManager;
  private configLoader: ConfigLoader;
  private sessionConfig: GameSessionConfig;
  private victoryScene: VictoryScene | null = null;

  private gameLoop: GameLoop | null = null;
  private hexRenderer: HexRenderer | null = null;
  private entityRenderer: EntityRenderer | null = null;
  private placementPreview: PlacementPreview | null = null;
  private gameState: GameState | null = null;
  private stageContainer: Container | null = null;

  private cardPlayPhase: CardPlayPhase = { type: 'idle' };
  private validPlacementCells: HexCoord[] = [];
  private errorDisplayTimer = 0;
  private attributes: AttributeDefinition[] = [];
  private uiContainer: Container | null = null;
  private handContainer: Container | null = null;
  private lastHandSignature: string = '';
  private lastSelectedIndex: number = -1;

  constructor(
    sceneManager: SceneManager,
    configLoader: ConfigLoader,
    sessionConfig: GameSessionConfig,
    victoryScene?: VictoryScene
  ) {
    this.sceneManager = sceneManager;
    this.configLoader = configLoader;
    this.sessionConfig = sessionConfig;
    this.victoryScene = victoryScene ?? null;
  }

  /**
   * Initialize game session: create state, systems, renderers, and start the game loop.
   */
  enter(): void {
    // Load attribute definitions for display
    this.attributes = this.configLoader.loadAttributes();

    // Initialize game state from config
    this.gameState = initializeGameSession(this.sessionConfig);

    // Set initial state (castles are auto-placed)
    this.cardPlayPhase = { type: 'idle' };
    this.validPlacementCells = [];
    this.errorDisplayTimer = 0;

    // Create renderers (PIXI containers)
    const hexContainer = this.createContainer();
    const entityContainer = this.createContainer();

    // Add containers to the PIXI stage so they render on screen
    if (typeof window !== 'undefined' && (window as any).__PIXI_APP__) {
      const app = (window as any).__PIXI_APP__ as Application;
      if (app.stage) {
        this.stageContainer = new Container();
        this.stageContainer.addChild(hexContainer);
        this.stageContainer.addChild(entityContainer);
        this.uiContainer = new Container();
        this.stageContainer.addChild(this.uiContainer);
        app.stage.addChild(this.stageContainer);
      }
    }

    this.hexRenderer = new HexRenderer(hexContainer, {
      boardSize: this.gameState.board.size,
      offsetX: (typeof window !== 'undefined' ? window.innerWidth : 800) / 2,
    });

    this.entityRenderer = new EntityRenderer(this.hexRenderer, entityContainer);

    // Initialize PlacementPreview for terrain-aware placement validation
    this.placementPreview = new PlacementPreview(this.hexRenderer);

    // Make the hex container interactive for click handling
    hexContainer.eventMode = 'static';
    hexContainer.hitArea = { contains: () => true }; // capture all clicks
    hexContainer.on('pointerdown', (e: any) => {
      const pos = e.global || e.data?.global;
      if (pos && this.hexRenderer) {
        const coord = this.hexRenderer.screenToHex(pos.x, pos.y);
        this.selectHex(coord);
      }
    });

    // Create all game systems
    const systems = [
      new ResourceSystem(),
      new BuildingSystem(),
      new DrawSystem(),
      new PathfindingSystem(),
      new MovementSystem(),
      new CombatSystem(),
      new AISystem(),
      new WinConditionSystem(),
    ];

    // Create and start game loop immediately.
    // The game loop's frame() method handles 'waiting-for-first-card' by skipping
    // simulation ticks while still running the render loop, so the board, castles,
    // and hand are visible from the start.
    this.gameLoop = new GameLoop(this.gameState, systems);
    this.gameLoop.onRender((state, _interpolation) => {
      this.gameState = state;
      this.renderFrame();
    });

    // Start the render/frame loop (requires browser APIs like requestAnimationFrame)
    if (typeof requestAnimationFrame !== 'undefined') {
      this.gameLoop.start();
    }
  }

  /**
   * Stop the game loop and clean up resources.
   */
  exit(): void {
    if (this.gameLoop) {
      this.gameLoop.stop();
      this.gameLoop = null;
    }
    // Remove container from stage
    if (this.stageContainer) {
      if (typeof window !== 'undefined' && (window as any).__PIXI_APP__) {
        const app = (window as any).__PIXI_APP__ as Application;
        if (app.stage) {
          app.stage.removeChild(this.stageContainer);
        }
      }
      this.stageContainer.destroy({ children: true });
      this.stageContainer = null;
    }
    this.hexRenderer = null;
    this.entityRenderer = null;
    this.placementPreview = null;
    this.gameState = null;
    this.cardPlayPhase = { type: 'idle' };
    this.validPlacementCells = [];
  }

  /**
   * Update scene logic each frame.
   */
  update(dt: number): void {
    if (!this.gameState) return;

    // Update error display timer
    if (this.cardPlayPhase.type === 'error') {
      this.cardPlayPhase = {
        ...this.cardPlayPhase,
        timer: this.cardPlayPhase.timer - dt,
      };
      if (this.cardPlayPhase.timer <= 0) {
        this.cardPlayPhase = { type: 'idle' };
      }
    }

    // Check if game has ended → transition to victory scene
    if (this.gameState.status === 'ended') {
      if (this.victoryScene && this.gameState.winner !== null) {
        this.victoryScene.setResult({
          winner: this.gameState.winner,
          elapsedTime: this.gameState.elapsedTime,
          matchStatistics: this.gameState.matchStatistics,
        });
      }
      this.sceneManager.switchTo('victory');
    }
  }

  /**
   * Render the game state.
   */
  render(): void {
    this.renderFrame();
  }

  // === Public interaction methods ===

  /**
   * Player selects a card from their hand to play.
   * Validates: Requirement 5.1 (card selection for play)
   */
  selectCard(handIndex: number): void {
    if (!this.gameState) return;
    if (this.gameState.status !== 'active' && this.gameState.status !== 'waiting-for-first-card') return;

    const hand = this.gameState.players.player.hand;
    if (handIndex < 0 || handIndex >= hand.length) return;

    const card = hand[handIndex];
    this.cardPlayPhase = { type: 'card-selected', card, handIndex };

    // Calculate valid placement cells for preview
    this.validPlacementCells = this.computeValidPlacementCells(card);

    // Show placement preview on hex renderer
    if (this.hexRenderer && this.validPlacementCells.length > 0) {
      this.hexRenderer.showPlacementPreview(this.validPlacementCells, true);
    }
  }

  /**
   * Deselect the currently selected card.
   */
  deselectCard(): void {
    this.cardPlayPhase = { type: 'idle' };
    this.validPlacementCells = [];
  }

  /**
   * Manually start the game (transition from 'waiting-for-first-card' to 'active').
   * Alternative to playing a card to begin.
   */
  startGame(): void {
    if (!this.gameState || this.gameState.status !== 'waiting-for-first-card') return;

    this.gameState = { ...this.gameState, status: 'active' };

    // Restart game loop with the active state
    if (this.gameLoop) {
      this.gameLoop.stop();
    }
    this.gameLoop = new GameLoop(this.gameState, [
      new ResourceSystem(),
      new BuildingSystem(),
      new DrawSystem(),
      new PathfindingSystem(),
      new MovementSystem(),
      new CombatSystem(),
      new AISystem(),
      new WinConditionSystem(),
    ]);
    this.gameLoop.onRender((state: GameState, _interpolation: number) => {
      this.gameState = state;
      this.renderFrame();
    });
    this.gameLoop.start();
  }

  /**
   * Player clicks a hex cell to place a card or castle.
   * Handles both castle placement phase and card play phase.
   */
  selectHex(coord: HexCoord): void {
    if (!this.gameState) return;

    // During waiting-for-first-card, don't handle hex click for placement separately
    // (card play will handle the state transition)

    // Card play phase
    if (this.cardPlayPhase.type === 'card-selected') {
      this.handleCardPlay(coord);
    }
  }

  /**
   * Convert screen coordinates to hex (delegates to hex renderer).
   */
  screenToHex(x: number, y: number): HexCoord | null {
    if (!this.hexRenderer) return null;
    return this.hexRenderer.screenToHex(x, y);
  }

  /**
   * Returns the current UI state for rendering or testing.
   */
  getUIState(): GameSessionUIState {
    if (!this.gameState) {
      return {
        hand: [],
        resources: { Food: 0, Wood: 0, Stone: 0, Metal: 0, Gold: 0, Mana: 0 },
        selectedCard: { type: 'idle' },
        deckEmpty: true,
        deckCount: 0,
        validPlacementCells: [],
        gameStatus: 'waiting-for-first-card',
        attributes: [],
      };
    }

    const player = this.gameState.players.player;
    return {
      hand: player.hand,
      resources: { ...player.resources },
      selectedCard: this.cardPlayPhase,
      deckEmpty: player.deck.length === 0,
      deckCount: player.deck.length,
      validPlacementCells: this.validPlacementCells,
      gameStatus: this.gameState.status,
      attributes: this.attributes,
    };
  }

  /**
   * Returns the current game state (for testing/inspection).
   */
  getGameState(): GameState | null {
    return this.gameState;
  }

  /**
   * Computes the modified cost for a card given its attributes.
   * Applies cost modifiers from attribute definitions sequentially.
   * Validates: Requirement 12.7
   */
  getModifiedCost(card: CardDefinition): number {
    let cost = card.costAmount;

    for (const attrTag of card.attributes) {
      const attrDef = this.attributes.find(
        (a) => a.tag === attrTag || a.name === attrTag
      );
      if (!attrDef) continue;

      if (attrDef.costModifier.type === 'multiplier') {
        cost = cost * attrDef.costModifier.value;
      } else {
        cost = cost + attrDef.costModifier.value;
      }
    }

    // Round and clamp to minimum of 1
    return Math.max(1, Math.round(cost));
  }

  /**
   * Returns formatted resource pool counters for UI display.
   */
  getResourceCounters(): { type: ResourceType; amount: number }[] {
    if (!this.gameState) return [];

    const resources = this.gameState.players.player.resources;
    const types: ResourceType[] = ['Food', 'Wood', 'Stone', 'Metal', 'Gold', 'Mana'];
    return types.map((type) => ({ type, amount: Math.floor(resources[type]) }));
  }

  // === Private methods ===

  /**
   * Handle card play: validate and execute placement.
   * Validates: Requirements 5.1, 5.4, 5.5, 5.6, 5.10
   */
  private handleCardPlay(coord: HexCoord): void {
    if (!this.gameState) return;
    if (this.cardPlayPhase.type !== 'card-selected') return;

    const { card } = this.cardPlayPhase;

    // Execute card play via playCard
    const result: PlayResult = playCard(this.gameState, 'player', card, coord);

    if (result.success) {
      // Update state and reset selection
      this.gameState = result.state;
      this.cardPlayPhase = { type: 'idle' };
      this.validPlacementCells = [];

      // Update the game loop's state reference.
      // The game loop already handles the 'waiting-for-first-card' → 'active' transition:
      // once status becomes 'active', the frame() method will begin accumulating time
      // and executing simulation ticks automatically.
      if (this.gameLoop) {
        this.gameLoop.stop();
        this.gameLoop = new GameLoop(this.gameState, [
          new ResourceSystem(),
          new BuildingSystem(),
          new DrawSystem(),
          new PathfindingSystem(),
          new MovementSystem(),
          new CombatSystem(),
          new AISystem(),
          new WinConditionSystem(),
        ]);
        this.gameLoop.onRender((state, _interpolation) => {
          this.gameState = state;
          this.renderFrame();
        });
        this.gameLoop.start();
      }
    } else {
      // Show error indicator for 2 seconds (Req 5.5)
      this.cardPlayPhase = {
        type: 'error',
        reason: result.message,
        timer: 2000,
      };
      this.validPlacementCells = [];

      // Show invalid placement preview
      if (this.hexRenderer) {
        this.hexRenderer.showPlacementPreview([coord], false);
      }
    }
  }

  /**
   * Compute valid placement cells for the currently selected card.
   * Delegates to PlacementPreview.getValidPlacementCells() which applies
   * terrain-aware filtering for resource buildings in addition to
   * existing placement rules (unoccupied, not enemy territory, sufficient resources).
   *
   * Validates: Requirements 3.1, 3.2, 3.4
   */
  private computeValidPlacementCells(card: CardDefinition): HexCoord[] {
    if (!this.gameState) return [];

    // Use PlacementPreview for full terrain-aware validation when available
    if (this.placementPreview) {
      return this.placementPreview.getValidPlacementCells(this.gameState, card, 'player');
    }

    // Fallback: basic validation without terrain-aware filtering
    const validCells: HexCoord[] = [];
    const board = this.gameState.board;

    board.cells.forEach((cell, _key) => {
      // Skip occupied cells
      if (cell.entityId !== null) return;

      // Skip AI territory
      const key = `${cell.coord.q},${cell.coord.r}`;
      if (board.aiTerritory.has(key)) return;

      // Skip cells that fail terrain restriction
      if (!isTerrainValidForCard(cell.terrain, card)) return;

      validCells.push(cell.coord);
    });

    return validCells;
  }

  /**
   * Render a single frame: hex board + entities + UI overlay.
   */
  private renderFrame(): void {
    if (!this.gameState || !this.hexRenderer || !this.entityRenderer) return;

    // Render hex board
    this.hexRenderer.renderBoard(this.gameState.board, [
      ...this.gameState.buildings,
      ...this.gameState.units,
    ]);

    // Re-render placement preview after renderBoard clears the hex container.
    // showPlacementPreview adds overlays to the hex container, so they must be
    // redrawn every frame after the board is re-rendered.
    if (this.cardPlayPhase.type === 'card-selected' && this.validPlacementCells.length > 0) {
      this.hexRenderer.showPlacementPreview(this.validPlacementCells, true);
    }

    // Render entities
    this.entityRenderer.renderEntities(
      this.gameState.buildings,
      this.gameState.units,
      {
        player: this.gameState.players.player.castle,
        ai: this.gameState.players.ai.castle,
      }
    );

    // Render UI overlay
    this.renderUI();
  }

  /**
   * Render the UI overlay: status text, hand display, resource counters.
   */
  private renderUI(): void {
    if (!this.uiContainer || !this.gameState) return;

    // Destroy old non-hand children to prevent memory leaks (Text objects hold GPU textures)
    const oldChildren = this.uiContainer.removeChildren();
    for (const child of oldChildren) {
      // Don't destroy the hand container — it's managed separately
      if (child !== this.handContainer) {
        child.destroy?.();
      }
    }

    // Re-add the persistent hand container (it was removed by removeChildren)
    if (this.handContainer) {
      this.uiContainer.addChild(this.handContainer);
    }

    const screenW = (typeof window !== 'undefined' ? window.innerWidth : 800);
    const screenH = (typeof window !== 'undefined' ? window.innerHeight : 600);

    // --- Waiting for First Card Phase: Show prompt + Start button ---
    if (this.gameState.status === 'waiting-for-first-card') {
      // Instruction text
      const instruction = new Text({
        text: 'Play a card or click Start to begin!',
        style: { fontFamily: 'Arial', fontSize: 20, fill: 0xffffff, align: 'center' },
      });
      instruction.anchor.set(0.5, 0);
      instruction.x = screenW / 2;
      instruction.y = 10;
      this.uiContainer.addChild(instruction);

      // Start button
      const startBtn = new Graphics();
      const btnWidth = 140;
      const btnHeight = 40;
      const btnX = screenW / 2 - btnWidth / 2;
      const btnY = 40;
      startBtn.roundRect(btnX, btnY, btnWidth, btnHeight, 8);
      startBtn.fill({ color: 0x336633 });
      startBtn.stroke({ color: 0x66aa66, width: 2 });
      startBtn.eventMode = 'static';
      startBtn.cursor = 'pointer';
      startBtn.on('pointerdown', () => this.startGame());
      this.uiContainer.addChild(startBtn);

      const startLabel = new Text({
        text: 'Start Game',
        style: { fontFamily: 'Arial', fontSize: 18, fill: 0xffffff, align: 'center' },
      });
      startLabel.anchor.set(0.5);
      startLabel.x = screenW / 2;
      startLabel.y = btnY + btnHeight / 2;
      this.uiContainer.addChild(startLabel);
    }

    // --- Active Game: Show hand + resources ---
    const player = this.gameState.players.player;

    // Resource counters (top bar)
    const resourceTypes: ResourceType[] = ['Food', 'Wood', 'Stone', 'Metal', 'Gold', 'Mana'];
    const resourceColors: Record<ResourceType, number> = {
      Food: 0x8fad4a, Wood: 0x2d6b2d, Stone: 0x8f8f8f,
      Metal: 0x5a5a5a, Gold: 0xd4a017, Mana: 0x8f4abf,
    };
    let resX = 10;
    for (const rt of resourceTypes) {
      const amount = Math.floor(player.resources[rt]);
      const label = new Text({
        text: `${rt}: ${amount}`,
        style: { fontFamily: 'Arial', fontSize: 14, fill: resourceColors[rt], align: 'left' },
      });
      label.x = resX;
      label.y = 8;
      this.uiContainer.addChild(label);
      resX += 110;
    }

    // Deck count
    const deckLabel = new Text({
      text: `Deck: ${player.deck.length}`,
      style: { fontFamily: 'Arial', fontSize: 14, fill: 0xaaaaaa, align: 'left' },
    });
    deckLabel.x = resX;
    deckLabel.y = 8;
    this.uiContainer.addChild(deckLabel);

    // --- Hand display (persistent container, only rebuild when hand changes) ---
    const hand = player.hand;
    const selectedIndex = this.cardPlayPhase.type === 'card-selected' ? this.cardPlayPhase.handIndex : -1;
    const handSignature = hand.map(c => c.id).join(',');

    if (handSignature !== this.lastHandSignature || selectedIndex !== this.lastSelectedIndex) {
      this.lastHandSignature = handSignature;
      this.lastSelectedIndex = selectedIndex;
      this.rebuildHandDisplay(hand, selectedIndex, screenW, screenH, resourceColors);
    }

    // Error message display
    if (this.cardPlayPhase.type === 'error') {
      const handY = screenH - 100;
      const errorText = new Text({
        text: this.cardPlayPhase.reason,
        style: { fontFamily: 'Arial', fontSize: 16, fill: 0xff4444, align: 'center' },
      });
      errorText.anchor.set(0.5);
      errorText.x = screenW / 2;
      errorText.y = handY - 30;
      this.uiContainer.addChild(errorText);
    }
  }

  /**
   * Rebuild the hand card display objects. Only called when hand content or selection changes.
   * Cards persist across frames so PixiJS event system can process clicks.
   */
  private rebuildHandDisplay(
    hand: CardDefinition[],
    selectedIndex: number,
    screenW: number,
    screenH: number,
    resourceColors: Record<ResourceType, number>
  ): void {
    // Destroy old hand container
    if (this.handContainer) {
      this.handContainer.destroy({ children: true });
      this.handContainer = null;
    }

    this.handContainer = new Container();
    this.uiContainer!.addChild(this.handContainer);

    const handY = screenH - 100;
    const cardWidth = 100;
    const cardHeight = 80;
    const cardSpacing = 10;
    const totalHandWidth = hand.length * (cardWidth + cardSpacing) - cardSpacing;
    const handStartX = (screenW - totalHandWidth) / 2;

    for (let i = 0; i < hand.length; i++) {
      const card = hand[i];
      const cardX = handStartX + i * (cardWidth + cardSpacing);

      // Card background
      const cardBg = new Graphics();
      const isSelected = selectedIndex === i;
      cardBg.roundRect(cardX, handY, cardWidth, cardHeight, 6);
      cardBg.fill({ color: isSelected ? 0x446644 : 0x2a2a4e });
      cardBg.stroke({ color: isSelected ? 0x88ff88 : 0x4444aa, width: 2 });
      this.handContainer.addChild(cardBg);

      // Make card clickable
      cardBg.eventMode = 'static';
      cardBg.cursor = 'pointer';
      const idx = i;
      cardBg.on('pointerdown', () => this.selectCard(idx));

      // Card name
      const cardName = new Text({
        text: card.name,
        style: { fontFamily: 'Arial', fontSize: 11, fill: 0xffffff, align: 'center', wordWrap: true, wordWrapWidth: cardWidth - 8 },
      });
      cardName.x = cardX + cardWidth / 2;
      cardName.y = handY + 8;
      cardName.anchor.set(0.5, 0);
      this.handContainer.addChild(cardName);

      // Card cost
      const cost = this.getModifiedCost(card);
      const costLabel = new Text({
        text: `${cost} ${card.costType}`,
        style: { fontFamily: 'Arial', fontSize: 10, fill: resourceColors[card.costType] || 0xcccccc, align: 'center' },
      });
      costLabel.x = cardX + cardWidth / 2;
      costLabel.y = handY + cardHeight - 20;
      costLabel.anchor.set(0.5, 0);
      this.handContainer.addChild(costLabel);

      // Card type indicator
      const typeLabel = new Text({
        text: card.type === 'building' ? '🏠' : '⚔️',
        style: { fontFamily: 'Arial', fontSize: 16, fill: 0xffffff, align: 'center' },
      });
      typeLabel.x = cardX + cardWidth / 2;
      typeLabel.y = handY + 35;
      typeLabel.anchor.set(0.5, 0);
      this.handContainer.addChild(typeLabel);
    }
  }

  /**
   * Create a PIXI Container (mock if not in browser context).
   */
  private createContainer(): Container {
    return new Container();
  }
}
