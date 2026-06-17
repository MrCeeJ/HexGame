import {
  HexCoord,
  GameState,
  CardDefinition,
  PlayerId,
  ResourceType,
  HexBoard,
} from '../core/types';
import { coordToKey, hexNeighbors, hexDistance } from '../core/hex-utils';
import { terrainToResource } from '../core/terrain-utils';
import { isTerrainValidForCard } from '../core/terrain-validation';
import { HexRenderer } from './hex-renderer';
import { Graphics, Container } from 'pixi.js';

/**
 * Checks if at least one hex cell within the given radius of the center coord
 * has terrain that maps to a resource type matching any of the provided harvestEntries.
 *
 * Uses hexDistance() to determine which cells are within the radius, and
 * terrainToResource() to map each cell's terrain to a resource type for comparison.
 *
 * Validates: Requirements 3.1, 3.4, 3.5, 3.7
 */
export function hasMatchingTerrainInRadius(
  center: HexCoord,
  radius: number,
  harvestEntries: { resourceType: ResourceType; harvestRate: number }[],
  board: HexBoard
): boolean {
  // Build set of resource types we're looking for
  const targetResources = new Set<ResourceType>(
    harvestEntries.map((entry) => entry.resourceType)
  );

  // Iterate over all cells on the board and check those within radius
  for (const [, cell] of board.cells) {
    if (hexDistance(center, cell.coord) <= radius) {
      const resource = terrainToResource(cell.terrain);
      if (resource !== null && targetResources.has(resource)) {
        return true;
      }
    }
  }

  return false;
}

/**
 * PlacementPreview - manages placement preview overlays and validation
 * for card placement on the hex board.
 *
 * Validates: Requirements 5.5, 5.6, 12.6
 *
 * Rendering uses simple overlay containers; validation logic is pure
 * and testable without PixiJS.
 */
export class PlacementPreview {
  private renderer: HexRenderer;
  private overlayContainer: any; // PIXI.Container or mock
  private errorContainer: any; // PIXI.Container or mock
  private errorTimeout: ReturnType<typeof setTimeout> | null = null;
  private previewActive: boolean = false;

  constructor(renderer: HexRenderer, overlayContainer?: any, errorContainer?: any) {
    this.renderer = renderer;
    this.overlayContainer = overlayContainer ?? this.createContainer();
    this.errorContainer = errorContainer ?? this.createContainer();
  }

  /**
   * Show placement preview overlay: highlight cells green (valid) or red (invalid).
   * Green = valid placement cells, Red = invalid placement cells.
   */
  showPreview(cells: HexCoord[], valid: boolean): void {
    this.hidePreview();
    this.previewActive = true;

    const color = valid ? 0x00ff00 : 0xff0000;
    const alpha = valid ? 0.3 : 0.4;

    for (const coord of cells) {
      const screenPos = this.renderer.hexToScreen(coord);
      const hexSize = this.renderer.getHexSizeAt(coord);

      const graphics = this.createGraphics();
      const points = this.getHexPoints(hexSize);

      graphics.beginFill?.(color, alpha);
      graphics.drawPolygon?.(points);
      graphics.endFill?.();

      // Add border for visibility
      graphics.lineStyle?.(2, color, 0.8);
      graphics.drawPolygon?.(points);

      this.setPosition(graphics, screenPos.x, screenPos.y);
      this.overlayContainer.addChild?.(graphics);
    }
  }

  /**
   * Clear all preview highlights from the overlay container.
   */
  hidePreview(): void {
    this.previewActive = false;
    const oldChildren = this.overlayContainer.removeChildren?.() ?? [];
    for (const child of oldChildren) {
      child.destroy?.();
    }
  }

  /**
   * Display an error tooltip/indicator that auto-hides after the specified duration.
   * Used for insufficient resources (flash red, 2-second tooltip) and invalid placement.
   *
   * @param message - The error message to display
   * @param duration - Duration in milliseconds before auto-hide (default: 2000ms)
   */
  showError(message: string, duration: number = 2000): void {
    // Clear any existing error timeout
    if (this.errorTimeout !== null) {
      clearTimeout(this.errorTimeout);
      this.errorTimeout = null;
    }

    this.errorContainer.removeChildren?.();

    // Create error indicator (red flash background + text)
    const errorGraphics = this.createGraphics();
    errorGraphics.beginFill?.(0xff0000, 0.6);
    errorGraphics.drawRoundedRect?.(-120, -20, 240, 40, 8);
    errorGraphics.endFill?.();

    // Position error at top-center of overlay area
    this.setPosition(errorGraphics, 0, 0);
    this.errorContainer.addChild?.(errorGraphics);

    // Create text element if available
    const textElement = this.createText(message);
    if (textElement) {
      this.setPosition(textElement, 0, 0);
      this.errorContainer.addChild?.(textElement);
    }

    // Store the message as a data property for testing
    this.errorContainer._errorMessage = message;
    this.errorContainer._visible = true;

    // Auto-hide after duration
    this.errorTimeout = setTimeout(() => {
      this.errorContainer.removeChildren?.();
      this.errorContainer._visible = false;
      this.errorContainer._errorMessage = null;
      this.errorTimeout = null;
    }, duration);
  }

  /**
   * Determine which cells are valid for placement of a given card.
   * A cell is valid if:
   * - The cell exists on the board
   * - The cell is unoccupied (no entity)
   * - The cell is not in enemy territory
   * - The player has sufficient resources to play the card
   *
   * For Large attribute cards, also checks that adjacent cells needed are available.
   */
  getValidPlacementCells(
    state: GameState,
    card: CardDefinition,
    playerId: PlayerId
  ): HexCoord[] {
    const validCells: HexCoord[] = [];
    const hasLargeAttribute = card.attributes.includes('Large');
    const hasSufficientResources = this.checkResources(state, card, playerId);

    // If player doesn't have enough resources, no cells are valid
    if (!hasSufficientResources) {
      return [];
    }

    const enemyId: PlayerId = playerId === 'player' ? 'ai' : 'player';
    const enemyTerritory = enemyId === 'ai' ? state.board.aiTerritory : state.board.playerTerritory;

    // Check each cell on the board
    state.board.cells.forEach((cell, key) => {
      // Must not be in enemy territory
      if (enemyTerritory.has(key)) {
        return;
      }

      // Must be unoccupied
      if (cell.entityId !== null) {
        return;
      }

      // Must satisfy terrain restriction
      if (!isTerrainValidForCard(cell.terrain, card)) {
        return;
      }

      // Terrain-aware placement filter for resource buildings (Requirements 3.1, 3.2, 3.3, 3.5, 3.6, 3.7)
      // Resource buildings (type === 'building' with non-empty harvestEntries) must have
      // at least one cell within harvestRadius that has matching terrain.
      // Unit-producing buildings skip this filter entirely.
      if (card.type === 'building' && card.harvestEntries.length > 0) {
        const matchesTerrainRequirement = hasMatchingTerrainInRadius(
          cell.coord,
          card.harvestRadius,
          card.harvestEntries,
          state.board
        );
        if (!matchesTerrainRequirement) {
          return; // skip this cell — no matching terrain within harvest radius
        }
      }

      if (hasLargeAttribute) {
        // For Large cards, check that at least 1-2 adjacent cells are also available
        const adjacentCells = hexNeighbors(cell.coord);
        const availableAdjacent = adjacentCells.filter((adj) => {
          const adjKey = coordToKey(adj);
          const adjCell = state.board.cells.get(adjKey);
          return adjCell !== undefined && adjCell.entityId === null && !enemyTerritory.has(adjKey);
        });

        // Large buildings need at least 1 additional cell (2 total, up to 3)
        if (availableAdjacent.length >= 1) {
          validCells.push(cell.coord);
        }
      } else {
        validCells.push(cell.coord);
      }
    });

    return validCells;
  }

  /**
   * Handle Large attribute multi-cell preview.
   * Returns the cells the building would occupy (target + best adjacent cells)
   * and whether the placement is valid.
   *
   * For Large attribute cards, the preview shows all cells the building would occupy:
   * target cell + 1-2 adjacent cells (selecting the best available adjacent cells).
   */
  getMultiCellPreview(
    target: HexCoord,
    card: CardDefinition,
    state: GameState,
    playerId: PlayerId
  ): { cells: HexCoord[]; valid: boolean } {
    const hasLargeAttribute = card.attributes.includes('Large');

    // Non-Large cards just occupy the target cell
    if (!hasLargeAttribute) {
      const valid = this.isCellValidForPlacement(target, state, playerId, card);
      return { cells: [target], valid };
    }

    // Large attribute: target + adjacent cells (2-3 total)
    const enemyId: PlayerId = playerId === 'player' ? 'ai' : 'player';
    const enemyTerritory = enemyId === 'ai' ? state.board.aiTerritory : state.board.playerTerritory;

    const targetKey = coordToKey(target);
    const targetCell = state.board.cells.get(targetKey);

    // Check if target cell itself is valid
    if (!targetCell || targetCell.entityId !== null || enemyTerritory.has(targetKey)) {
      return { cells: [target], valid: false };
    }

    // Check resources
    if (!this.checkResources(state, card, playerId)) {
      return { cells: [target], valid: false };
    }

    // Find available adjacent cells
    const adjacentCoords = hexNeighbors(target);
    const availableAdjacent: HexCoord[] = [];

    for (const adj of adjacentCoords) {
      const adjKey = coordToKey(adj);
      const adjCell = state.board.cells.get(adjKey);
      if (adjCell && adjCell.entityId === null && !enemyTerritory.has(adjKey)) {
        availableAdjacent.push(adj);
      }
    }

    // Large buildings occupy 2-3 cells total
    // Need at least 1 additional cell beyond the target
    if (availableAdjacent.length === 0) {
      // Can't fit - show all intended cells as invalid
      const intendedCells = [target, ...adjacentCoords.slice(0, 1)];
      return { cells: intendedCells, valid: false };
    }

    // Select up to 2 additional adjacent cells (for 2-3 total)
    const additionalCells = availableAdjacent.slice(0, 2);
    const occupiedCells = [target, ...additionalCells];

    return { cells: occupiedCells, valid: true };
  }

  /**
   * Check if a specific cell is valid for placement.
   */
  private isCellValidForPlacement(
    coord: HexCoord,
    state: GameState,
    playerId: PlayerId,
    card: CardDefinition
  ): boolean {
    const key = coordToKey(coord);
    const cell = state.board.cells.get(key);

    // Cell must exist on the board
    if (!cell) {
      return false;
    }

    // Cell must be unoccupied
    if (cell.entityId !== null) {
      return false;
    }

    // Must satisfy terrain restriction
    if (!isTerrainValidForCard(cell.terrain, card)) {
      return false;
    }

    // Cell must not be in enemy territory
    const enemyId: PlayerId = playerId === 'player' ? 'ai' : 'player';
    const enemyTerritory = enemyId === 'ai' ? state.board.aiTerritory : state.board.playerTerritory;
    if (enemyTerritory.has(key)) {
      return false;
    }

    // Must have sufficient resources
    if (!this.checkResources(state, card, playerId)) {
      return false;
    }

    return true;
  }

  /**
   * Check if the player has sufficient resources to play the card.
   */
  private checkResources(state: GameState, card: CardDefinition, playerId: PlayerId): boolean {
    const playerState = state.players[playerId];
    return playerState.resources[card.costType] >= card.costAmount;
  }

  /** Whether a preview is currently shown */
  isPreviewActive(): boolean {
    return this.previewActive;
  }

  // --- Rendering helpers (PixiJS-compatible, graceful fallback for tests) ---

  private createContainer(): Container {
    return new Container();
  }

  private createGraphics(): Graphics {
    return new Graphics();
  }

  private createText(message: string): any {
    if (typeof (globalThis as any).PIXI !== 'undefined') {
      return new (globalThis as any).PIXI.Text(message, {
        fontFamily: 'Arial',
        fontSize: 14,
        fill: 0xffffff,
        align: 'center',
      });
    }
    return { text: message, x: 0, y: 0, position: { x: 0, y: 0 } };
  }

  private setPosition(obj: any, x: number, y: number): void {
    if (obj.position) {
      obj.position.x = x;
      obj.position.y = y;
    } else if (obj.x !== undefined) {
      obj.x = x;
      obj.y = y;
    }
  }

  private getHexPoints(size: number): number[] {
    const yScale = this.renderer.getConfig().yScale;
    const points: number[] = [];
    for (let i = 0; i < 6; i++) {
      const angle = (Math.PI / 3) * i;
      points.push(size * Math.cos(angle));
      points.push(size * Math.sin(angle) * yScale);
    }
    return points;
  }
}
