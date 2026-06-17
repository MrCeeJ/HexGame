import { HexCoord, HexBoard, HexCell, Entity, TerrainType } from '../core/types';
import { coordToKey } from '../core/hex-utils';
import { Graphics, Sprite, Texture, Assets } from 'pixi.js';

/**
 * Mapping from terrain type to image asset path.
 */
export const TERRAIN_TEXTURES: Record<TerrainType, string> = {
  grass: '/assets/Hex - Grass.webp',
  food: '/assets/Hex - Farm.webp',
  trees: '/assets/Hex - Grass.webp',
  stone: '/assets/Hex - Stone.webp',
  iron: '/assets/Hex - Steel.webp',
  'gold-vein': '/assets/Hex - Gold.webp',
  'mana-crystal': '/assets/Hex - Water.webp',
};

/**
 * Terrain color palette - distinct colors per terrain type.
 */
export const TERRAIN_COLORS: Record<TerrainType, number> = {
  grass: 0x4a8f4a,
  food: 0x8fad4a,
  trees: 0x2d6b2d,
  stone: 0x8f8f8f,
  iron: 0x5a5a5a,
  'gold-vein': 0xd4a017,
  'mana-crystal': 0x8f4abf,
};

/**
 * Territory shade overlays (applied additively/multiplicatively to base terrain).
 * Player territory gets a lighter shade; AI territory gets a darker shade.
 */
export const PLAYER_TERRITORY_TINT = 0x1a1a00; // added (lightens slightly)
export const AI_TERRITORY_TINT = 0x0d0d1a; // subtracted (darkens slightly)

/**
 * Configuration for the perspective-tilted hex renderer.
 */
export interface HexRendererConfig {
  /** Base hex size in pixels (at bottom of screen, scale = 1.0) */
  baseHexSize: number;
  /** Y-axis scale factor for tilt effect (0.6 - 0.7) */
  yScale: number;
  /** Size scale at the top row (0.7 means top hexes are 70% of base size) */
  topScale: number;
  /** Size scale at the bottom row (1.0 means full size) */
  bottomScale: number;
  /** Center offset of the board in screen pixels */
  offsetX: number;
  offsetY: number;
  /** Board size (used to calculate the row range for perspective scaling) */
  boardSize: number;
}

const DEFAULT_CONFIG: HexRendererConfig = {
  baseHexSize: 26,
  yScale: 0.65,
  topScale: 0.7,
  bottomScale: 1.0,
  offsetX: 0,
  offsetY: 350,
  boardSize: 15,
};

/**
 * Converts a hex axial coordinate to a "flat" screen position (no perspective yet).
 * Uses flat-top hex layout (points left/right, flat top/bottom):
 *   x = size * (3/2) * q
 *   y = size * sqrt(3) * r + (q is odd ? size * sqrt(3)/2 : 0)
 *
 * Columns are evenly spaced horizontally. Odd columns are shifted down
 * by half a hex height for proper tiling. Rows at the same r are horizontal.
 */
export function axialToPixelFlat(q: number, r: number, size: number): { x: number; y: number } {
  const x = size * (3 / 2) * q;
  const rowHeight = size * Math.sqrt(3);
  // Odd columns shift down by half a row height for hex tiling
  const yOffset = (q % 2 !== 0) ? rowHeight * 0.5 : 0;
  const y = rowHeight * r + yOffset;
  return { x, y };
}

/**
 * Computes the perspective scale factor for a given row position.
 * Rows are normalized based on board size: bottom row = bottomScale, top row = topScale.
 * The "row" here is the flat y-position before tilt.
 */
export function getScaleForRow(
  flatY: number,
  minFlatY: number,
  maxFlatY: number,
  topScale: number,
  bottomScale: number
): number {
  if (maxFlatY === minFlatY) return bottomScale;
  // Normalize: 0 = top (min flatY), 1 = bottom (max flatY)
  const t = (flatY - minFlatY) / (maxFlatY - minFlatY);
  return topScale + t * (bottomScale - topScale);
}

/**
 * HexRenderer - renders a hex board with tilted perspective projection.
 *
 * The perspective tilt is achieved by:
 * 1. Converting axial coords to flat pixel positions
 * 2. Scaling y-axis by yScale (compresses vertical space)
 * 3. Scaling hex size based on row: bottom rows (player) larger, top rows (AI) smaller
 *
 * This class exposes coordinate conversion methods that are independent of PixiJS
 * for testability, plus rendering methods that use a PIXI.Container.
 */
export class HexRenderer {
  private config: HexRendererConfig;
  private container: any; // PIXI.Container (typed as any to avoid import issues in tests)
  private minFlatY: number = 0;
  private maxFlatY: number = 0;
  private textureCache: Map<string, Texture> = new Map();
  private texturesLoaded: boolean = false;

  constructor(container: any, config?: Partial<HexRendererConfig>) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.container = container;
    this.computeYRange();
    this.loadTextures();
  }

  /**
   * Pre-load all terrain textures.
   */
  private async loadTextures(): Promise<void> {
    try {
      for (const [terrain, path] of Object.entries(TERRAIN_TEXTURES)) {
        const texture = await Assets.load(path);
        this.textureCache.set(terrain, texture);
      }
      this.texturesLoaded = true;
    } catch (e) {
      // Fallback to colored polygons if textures fail to load
      console.warn('[HexRenderer] Failed to load textures, using colored fallback:', e);
    }
  }

  /**
   * Precompute the min/max flat-Y values for the board to normalize perspective scaling.
   * For a rectangular board, iterate all cells in the q/r range without diamond filtering.
   */
  private computeYRange(): void {
    const size = this.config.boardSize;
    const hexSize = this.config.baseHexSize;

    // For a rectangular board of width `size`, q ranges from -floor(size/2) to floor(size/2)
    // Height is derived: r ranges from -floor((size-2)/2) to floor((size-2)/2) for a slightly shorter board
    // But we simply scan the full rectangular range to be safe
    const halfQ = Math.floor(size / 2);
    const halfR = Math.floor(size / 2);

    // Find actual min/max flat Y across all rectangular coordinates
    let minY = Infinity;
    let maxY = -Infinity;
    for (let q = -halfQ; q <= halfQ; q++) {
      for (let r = -halfR; r <= halfR; r++) {
        const flat = axialToPixelFlat(q, r, hexSize);
        if (flat.y < minY) minY = flat.y;
        if (flat.y > maxY) maxY = flat.y;
      }
    }
    this.minFlatY = minY;
    this.maxFlatY = maxY;
  }

  /**
   * Convert an axial hex coordinate to screen pixel position with perspective tilt.
   *
   * The perspective effect:
   * - Rows further away (top/AI) are smaller and closer together vertically
   * - Rows closer (bottom/player) are larger and more spread out
   * - The board is centered: q=0 aligns to the center for every row
   * - Alternating rows are staggered by half a hex width (natural hex tiling)
   */
  hexToScreen(coord: HexCoord): { x: number; y: number } {
    const { baseHexSize, yScale, topScale, bottomScale, offsetX, offsetY } = this.config;

    // Step 1: Flat-top hex position
    const flat = axialToPixelFlat(coord.q, coord.r, baseHexSize);

    // Step 2: Row-based scale factor (based on y position for perspective)
    const scale = getScaleForRow(flat.y, this.minFlatY, this.maxFlatY, topScale, bottomScale);

    // Step 3: Apply perspective scaling — x scales with row, centered on screen
    const screenX = flat.x * scale + offsetX;

    // Step 4: Apply y-axis compression and row-based scaling
    const screenY = flat.y * yScale * scale + offsetY;

    return { x: screenX, y: screenY };
  }

  /**
   * Convert screen pixel coordinates back to the nearest hex coordinate.
   * This is the reverse of hexToScreen - used for click/tap detection.
   *
   * Since the perspective transform is non-linear (scale depends on row),
   * we use an iterative approach: check all hexes in the board and find the closest.
   * For performance, we first do a rough estimate, then refine.
   */
  screenToHex(x: number, y: number): HexCoord {
    const { baseHexSize, yScale, topScale, bottomScale, offsetX, offsetY } = this.config;
    const halfQ = Math.floor(this.config.boardSize / 2);
    const halfR = Math.floor(this.config.boardSize / 2);

    // Remove offset
    const localX = x - offsetX;
    const localY = y - offsetY;

    // Iterate all cells in the rectangular range and find closest screen position
    let bestCoord: HexCoord = { q: 0, r: 0 };
    let bestDist = Infinity;

    for (let q = -halfQ; q <= halfQ; q++) {
      for (let r = -halfR; r <= halfR; r++) {
        const flat = axialToPixelFlat(q, r, baseHexSize);
        const scale = getScaleForRow(flat.y, this.minFlatY, this.maxFlatY, topScale, bottomScale);

        const sx = flat.x * scale;
        const sy = flat.y * yScale * scale;

        const dx = localX - sx;
        const dy = localY - sy;
        const dist = dx * dx + dy * dy;

        if (dist < bestDist) {
          bestDist = dist;
          bestCoord = { q, r };
        }
      }
    }

    return bestCoord;
  }

  /**
   * Get the scaled hex size at a given coordinate (used for rendering).
   */
  getHexSizeAt(coord: HexCoord): number {
    const { baseHexSize, topScale, bottomScale } = this.config;
    const flat = axialToPixelFlat(coord.q, coord.r, baseHexSize);
    const scale = getScaleForRow(flat.y, this.minFlatY, this.maxFlatY, topScale, bottomScale);
    return baseHexSize * scale;
  }

  /**
   * Render the full board state including terrain and territory shading.
   */
  renderBoard(board: HexBoard, entities: Entity[]): void {
    if (!this.container) return;

    // Clear and destroy previous children to prevent memory leaks
    const oldChildren = this.container.removeChildren?.() ?? [];
    for (const child of oldChildren) {
      child.destroy?.();
    }

    // Render each cell
    board.cells.forEach((cell: HexCell, _key: string) => {
      this.renderCell(cell, board);
    });
  }

  /**
   * Render a single hex cell with terrain texture or colored polygon fallback.
   */
  private renderCell(cell: HexCell, board: HexBoard): void {
    if (!this.container?.addChild) return;

    const screenPos = this.hexToScreen(cell.coord);
    const hexSize = this.getHexSizeAt(cell.coord);
    const key = coordToKey(cell.coord);

    // Try sprite-based rendering if textures are loaded
    const texture = this.textureCache.get(cell.terrain);
    if (texture && this.texturesLoaded) {
      const sprite = new Sprite(texture);
      sprite.anchor.set(0.5);
      sprite.position.set(screenPos.x, screenPos.y);
      // Scale the sprite to fit the hex cell size (doubled for larger visuals)
      const targetWidth = hexSize * 4;
      const targetHeight = hexSize * 4 * this.config.yScale;
      sprite.width = targetWidth;
      sprite.height = targetHeight;

      // Apply territory tinting
      const isPlayerTerritory = board.playerTerritory.has(key);
      const isAITerritory = board.aiTerritory.has(key);
      if (isAITerritory) {
        sprite.tint = 0xcccccc; // slightly darker for AI territory
      } else if (isPlayerTerritory) {
        sprite.tint = 0xffffff; // full brightness for player territory
      }

      this.container.addChild(sprite);
      return;
    }

    // Fallback: colored polygon rendering
    let color = TERRAIN_COLORS[cell.terrain] ?? TERRAIN_COLORS.grass;

    const isPlayerTerritory = board.playerTerritory.has(key);
    const isAITerritory = board.aiTerritory.has(key);

    if (isPlayerTerritory) {
      color = lightenColor(color, 0.15);
    } else if (isAITerritory) {
      color = darkenColor(color, 0.15);
    }

    const graphics = this.createGraphics();
    const points = this.getHexPoints(hexSize);
    graphics.poly(points);
    graphics.fill({ color });
    graphics.poly(points);
    graphics.stroke({ color: 0x333333, width: 1, alpha: 0.5 });
    graphics.position.set(screenPos.x, screenPos.y);

    this.container.addChild(graphics);
  }

  /**
   * Show placement preview overlay - highlight cells green (valid) or red (invalid).
   */
  showPlacementPreview(cells: HexCoord[], valid: boolean): void {
    if (!this.container?.addChild) return;

    const color = valid ? 0x00ff00 : 0xff0000;
    const fillAlpha = 0.3;

    for (const coord of cells) {
      const screenPos = this.hexToScreen(coord);
      const hexSize = this.getHexSizeAt(coord);

      const graphics = this.createGraphics();

      const points = this.getHexPoints(hexSize);
      // Fill with semi-transparent color
      graphics.poly(points);
      graphics.fill({ color, alpha: fillAlpha });
      // Stroke with more opaque border for visibility
      graphics.poly(points);
      graphics.stroke({ color, width: 2, alpha: 0.8 });

      graphics.position.set(screenPos.x, screenPos.y);

      this.container.addChild(graphics);
    }
  }

  /**
   * Generate flat-top hexagon points centered at (0,0).
   * Flat-top has vertices at 0°, 60°, 120°, 180°, 240°, 300°.
   * Points on left/right, flat edges on top/bottom.
   */
  private getHexPoints(size: number): number[] {
    const points: number[] = [];
    for (let i = 0; i < 6; i++) {
      const angle = (Math.PI / 3) * i; // no offset = flat-top
      points.push(size * Math.cos(angle));
      points.push(size * Math.sin(angle) * this.config.yScale);
    }
    return points;
  }

  /**
   * Create a PIXI.Graphics object.
   */
  private createGraphics(): Graphics {
    return new Graphics();
  }

  /** Expose config for testing */
  getConfig(): HexRendererConfig {
    return { ...this.config };
  }
}

/**
 * Lighten a hex color by a factor (0-1).
 */
export function lightenColor(color: number, factor: number): number {
  const r = Math.min(255, ((color >> 16) & 0xff) + Math.floor(255 * factor));
  const g = Math.min(255, ((color >> 8) & 0xff) + Math.floor(255 * factor));
  const b = Math.min(255, (color & 0xff) + Math.floor(255 * factor));
  return (r << 16) | (g << 8) | b;
}

/**
 * Darken a hex color by a factor (0-1).
 */
export function darkenColor(color: number, factor: number): number {
  const r = Math.max(0, ((color >> 16) & 0xff) - Math.floor(255 * factor));
  const g = Math.max(0, ((color >> 8) & 0xff) - Math.floor(255 * factor));
  const b = Math.max(0, (color & 0xff) - Math.floor(255 * factor));
  return (r << 16) | (g << 8) | b;
}
