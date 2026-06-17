import { Building, Unit, Castle, PlayerId, CastleTypeName, HexCoord } from '../core/types';
import { HexRenderer } from './hex-renderer';
import { Graphics } from 'pixi.js';

/**
 * Unit theme color palette - maps castle type unit theme to a display color.
 * Requirement 13.4: Apply castle type unit theme to unit visuals.
 */
export const UNIT_THEME_COLORS: Record<string, number> = {
  mage: 0x3366ff,   // blue
  knight: 0xc0c0c0, // silver
  orc: 0xcc3300,    // red
};

/**
 * Building display colors per owner.
 */
export const BUILDING_COLORS: Record<PlayerId, number> = {
  player: 0x2288aa,
  ai: 0xaa4422,
};

/**
 * Castle display colors per owner.
 */
export const CASTLE_COLORS: Record<PlayerId, number> = {
  player: 0xffd700,
  ai: 0x8b0000,
};

/**
 * Circular spawn timer constants.
 */
export const TIMER_STROKE_WIDTH = 3;
export const TIMER_BG_ALPHA = 0.3;
export const TIMER_FG_ALPHA = 1.0;
export const TIMER_START_ANGLE = -Math.PI / 2;

/**
 * Health bar color thresholds.
 * Returns a color on the green→red gradient based on health ratio.
 */
export function getHealthBarColor(ratio: number): number {
  // ratio: 0 (dead) to 1 (full health)
  const clamped = Math.max(0, Math.min(1, ratio));
  // Interpolate from red (0xff0000) to green (0x00ff00)
  const r = Math.round(255 * (1 - clamped));
  const g = Math.round(255 * clamped);
  return (r << 16) | (g << 8) | 0;
}

/**
 * Describes a rendered entity for testing/inspection purposes.
 */
export interface RenderedEntity {
  id: string;
  type: 'building' | 'unit' | 'castle';
  screenX: number;
  screenY: number;
  color: number;
  label: string;
  healthRatio: number;
  healthBarColor: number;
  facingAngle?: number; // radians, only for units
  drawOrder: number; // higher = rendered later (on top)
  spawnProgress?: number; // 0-1 ratio for unit-producing buildings
}

/**
 * Computes the facing angle (in radians) from a unit's position toward its
 * target or next path step. Returns 0 if no direction is determinable.
 */
export function computeFacingAngle(unit: Unit, hexRenderer: HexRenderer): number {
  let targetCoord: HexCoord | null = null;

  // Use next path step if available
  if (unit.path.length > 0) {
    targetCoord = unit.path[0];
  }

  if (!targetCoord) return 0;

  const from = hexRenderer.hexToScreen(unit.position);
  const to = hexRenderer.hexToScreen(targetCoord);

  const dx = to.x - from.x;
  const dy = to.y - from.y;

  return Math.atan2(dy, dx);
}

/**
 * Resolves the unit theme string for a given castle type from the castles record.
 */
export function getUnitThemeForCastleType(castleType: CastleTypeName): string {
  switch (castleType) {
    case 'Wizard Tower':
      return 'mage';
    case "Knight's Cathedral":
      return 'knight';
    case 'Orc Den':
      return 'orc';
    default:
      return 'mage';
  }
}

/**
 * EntityRenderer - renders buildings, units, and castles on the hex board.
 *
 * Uses the HexRenderer for coordinate conversion (hex → screen).
 * Provides a logical rendering layer that can be tested without PixiJS,
 * plus actual PIXI rendering methods for the game.
 *
 * Requirements:
 * - 4.3: Render buildings on cells within 500ms of placement
 * - 4.4: Render units with facing direction, layered in front of buildings
 * - 4.7: Remove entity visuals within 500ms of destruction
 * - 7.5: Display building health bars
 * - 8.6: Display unit health bars (current/max proportion)
 * - 13.4: Apply castle type unit theme to unit visuals
 */
export class EntityRenderer {
  private hexRenderer: HexRenderer;
  private container: any; // PIXI.Container (typed as any for test compatibility)

  constructor(hexRenderer: HexRenderer, container: any) {
    this.hexRenderer = hexRenderer;
    this.container = container;
  }

  /**
   * Compute all entity render descriptors (logic layer, testable without PIXI).
   * Buildings are rendered first (lower draw order), then units on top.
   */
  computeRenderEntities(
    buildings: Building[],
    units: Unit[],
    castles: Record<PlayerId, Castle>
  ): RenderedEntity[] {
    const rendered: RenderedEntity[] = [];
    let drawOrder = 0;

    // Layer 0: Castles (rendered below buildings)
    for (const [owner, castle] of Object.entries(castles) as [PlayerId, Castle][]) {
      const screen = this.hexRenderer.hexToScreen(castle.position);
      const healthRatio = castle.maxHealth > 0 ? castle.health / castle.maxHealth : 0;

      rendered.push({
        id: castle.id,
        type: 'castle',
        screenX: screen.x,
        screenY: screen.y,
        color: CASTLE_COLORS[owner],
        label: castle.castleType,
        healthRatio,
        healthBarColor: getHealthBarColor(healthRatio),
        drawOrder: drawOrder++,
      });
    }

    // Layer 1: Buildings (rendered below units per requirement 4.4)
    for (const building of buildings) {
      const screen = this.hexRenderer.hexToScreen(building.position);
      const healthRatio = building.maxHealth > 0 ? building.health / building.maxHealth : 0;

      // Compute spawn progress for unit-producing buildings (Requirements 2.1, 2.2, 2.3, 2.4, 2.7)
      let spawnProgress: number | undefined;
      if (building.type === 'unit-producing' && building.health > 0 && building.spawnRate > 0) {
        spawnProgress = Math.min(Math.max(building.spawnTimer / building.spawnRate, 0), 1);
      }

      rendered.push({
        id: building.id,
        type: 'building',
        screenX: screen.x,
        screenY: screen.y,
        color: BUILDING_COLORS[building.owner],
        label: building.cardId, // will display visual appearance from card
        healthRatio,
        healthBarColor: getHealthBarColor(healthRatio),
        drawOrder: drawOrder++,
        ...(spawnProgress !== undefined && { spawnProgress }),
      });
    }

    // Layer 2: Units (rendered in front of buildings per requirement 4.4)
    for (const unit of units) {
      const healthRatio = unit.maxHealth > 0 ? unit.health / unit.maxHealth : 0;
      const theme = getUnitThemeForCastleType(unit.castleType);
      const color = UNIT_THEME_COLORS[theme] ?? UNIT_THEME_COLORS.mage;
      const facingAngle = computeFacingAngle(unit, this.hexRenderer);

      // Compute screen position with interpolation for moving units
      let screenX: number;
      let screenY: number;

      if (unit.state === 'moving' && unit.path.length > 0) {
        // Interpolate between current position and next path cell
        const currentScreen = this.hexRenderer.hexToScreen(unit.position);
        const nextScreen = this.hexRenderer.hexToScreen(unit.path[0]);
        screenX = currentScreen.x + (nextScreen.x - currentScreen.x) * unit.movementProgress;
        screenY = currentScreen.y + (nextScreen.y - currentScreen.y) * unit.movementProgress;
      } else {
        // Idle, attacking, or moving with empty path: exact cell position
        const screen = this.hexRenderer.hexToScreen(unit.position);
        screenX = screen.x;
        screenY = screen.y;
      }

      rendered.push({
        id: unit.id,
        type: 'unit',
        screenX,
        screenY,
        color,
        label: theme,
        healthRatio,
        healthBarColor: getHealthBarColor(healthRatio),
        facingAngle,
        drawOrder: drawOrder++,
      });
    }

    return rendered;
  }

  /**
   * Main render method - renders all entities to the PIXI container.
   * Clears previous entities and re-draws based on current state.
   *
   * This should be called every render frame or on state change to meet
   * the 500ms placement/destruction rendering requirement (4.3, 4.7).
   */
  renderEntities(
    buildings: Building[],
    units: Unit[],
    castles: Record<PlayerId, Castle>
  ): void {
    if (!this.container) return;

    // Clear and destroy previous entity graphics to prevent memory leaks
    const oldChildren = this.container.removeChildren?.() ?? [];
    for (const child of oldChildren) {
      child.destroy?.();
    }

    const entities = this.computeRenderEntities(buildings, units, castles);

    // Render in draw order (buildings behind units)
    for (const entity of entities) {
      this.renderEntityGraphic(entity);
    }
  }

  /**
   * Render a single entity graphic to the container.
   */
  private renderEntityGraphic(entity: RenderedEntity): void {
    if (!this.container?.addChild) return;

    const graphics = this.createGraphics();

    const hexSize = this.getEntitySize(entity);

    if (entity.type === 'castle') {
      this.drawCastle(graphics, hexSize, entity.color);
    } else if (entity.type === 'building') {
      this.drawBuilding(graphics, hexSize, entity.color);
    } else {
      this.drawUnit(graphics, hexSize, entity.color, entity.facingAngle ?? 0);
    }

    // Draw health bar above entity
    this.drawHealthBar(graphics, hexSize, entity.healthRatio, entity.healthBarColor);

    // Draw circular spawn timer around building
    if (entity.type === 'building' && entity.spawnProgress !== undefined) {
      this.drawSpawnCircularTimer(graphics, hexSize, entity.spawnProgress, entity.color);
    }

    // Position on screen
    graphics.position.set(entity.screenX, entity.screenY);

    this.container.addChild(graphics);
  }

  /**
   * Draw a castle graphic (large diamond shape).
   */
  private drawCastle(graphics: Graphics, size: number, color: number): void {
    const s = size * 0.8;
    graphics.poly([0, -s, s, 0, 0, s, -s, 0]);
    graphics.fill({ color });
    graphics.poly([0, -s, s, 0, 0, s, -s, 0]);
    graphics.stroke({ color: 0x000000, width: 2 });
  }

  /**
   * Draw a building graphic (colored rectangle).
   */
  private drawBuilding(graphics: Graphics, size: number, color: number): void {
    const w = size * 0.6;
    const h = size * 0.5;
    graphics.rect(-w / 2, -h / 2, w, h);
    graphics.fill({ color });
    graphics.rect(-w / 2, -h / 2, w, h);
    graphics.stroke({ color: 0x000000, width: 1, alpha: 0.8 });
  }

  /**
   * Draw a unit graphic (directional triangle based on facing angle).
   */
  private drawUnit(graphics: Graphics, size: number, color: number, facingAngle: number): void {
    const r = size * 0.3;
    const points: number[] = [];
    for (let i = 0; i < 3; i++) {
      const angle = facingAngle + (Math.PI * 2 * i) / 3 - Math.PI / 2;
      points.push(r * Math.cos(angle));
      points.push(r * Math.sin(angle));
    }
    graphics.poly(points);
    graphics.fill({ color });
    graphics.poly(points);
    graphics.stroke({ color: 0x000000, width: 1, alpha: 0.8 });
  }

  /**
   * Draw a health bar above the entity.
   */
  private drawHealthBar(
    graphics: Graphics,
    entitySize: number,
    healthRatio: number,
    barColor: number
  ): void {
    const barWidth = entitySize * 0.9;
    const barHeight = 6;
    const barY = -(entitySize * 0.5) - barHeight - 4;

    // Border/outline for visibility against any background
    graphics.rect(-barWidth / 2 - 1, barY - 1, barWidth + 2, barHeight + 2);
    graphics.fill({ color: 0x000000 });

    // Background (dark gray)
    graphics.rect(-barWidth / 2, barY, barWidth, barHeight);
    graphics.fill({ color: 0x333333 });

    // Health fill
    const fillWidth = barWidth * Math.max(0, Math.min(1, healthRatio));
    if (fillWidth > 0) {
      graphics.rect(-barWidth / 2, barY, fillWidth, barHeight);
      graphics.fill({ color: barColor });
    }
  }



  /**
   * Draw a circular spawn timer around a unit-producing building.
   * Background track: full circle, alpha 0.3, stroke-only.
   * Foreground arc: partial arc proportional to progress, alpha 1.0, stroke-only.
   */
  drawSpawnCircularTimer(
    graphics: Graphics,
    entitySize: number,
    spawnProgress: number,
    ownerColor: number
  ): void {
    const cx = 0;
    const cy = 0;
    const radius = entitySize * 0.5;

    // Background track: always drawn as a full circle
    graphics.arc(cx, cy, radius, 0, 2 * Math.PI);
    graphics.stroke({ color: ownerColor, width: TIMER_STROKE_WIDTH, alpha: TIMER_BG_ALPHA });

    // Foreground arc: drawn only when progress > 0
    if (spawnProgress > 0) {
      const endAngle = TIMER_START_ANGLE + (2 * Math.PI * spawnProgress);
      graphics.arc(cx, cy, radius, TIMER_START_ANGLE, endAngle);
      graphics.stroke({ color: ownerColor, width: TIMER_STROKE_WIDTH, alpha: TIMER_FG_ALPHA });
    }
  }

  /**
   * Get the visual size for an entity based on its type and hex position.
   */
  private getEntitySize(entity: RenderedEntity): number {
    // Use a default reference coord for sizing; in a more complete
    // implementation this would use the actual hex coord
    return 30; // fixed size for simplicity; could scale with hex size
  }

  /**
   * Create a PIXI.Graphics object.
   */
  private createGraphics(): Graphics {
    return new Graphics();
  }
}
