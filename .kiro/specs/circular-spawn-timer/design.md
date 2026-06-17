# Design Document: Circular Spawn Timer

## Overview

This feature replaces the existing linear spawn progress bar on unit-producing buildings with a circular stopwatch-style arc animation. The circular timer surrounds the building, drawing a clockwise arc from 12 o'clock. A dim background track ring is always visible for unit-producing buildings with health, and a bright owner-colored foreground arc fills to indicate spawn progress.

The change is localized to the `EntityRenderer` class in `src/rendering/entity-renderer.ts`.

## Architecture

### Component Modification

The implementation modifies a single component:

**EntityRenderer** (`src/rendering/entity-renderer.ts`)
- Remove: `drawSpawnProgressBar` method
- Add: `drawSpawnCircularTimer` method
- Modify: `renderEntityGraphic` to call the new method instead of the old one

No new files, classes, or modules are needed. The rendering logic is self-contained within the existing renderer.

### Data Flow

```
Building.spawnTimer / Building.spawnRate → spawnProgress (0-1)
    → computeRenderEntities (already computes this)
        → RenderedEntity.spawnProgress
            → renderEntityGraphic
                → drawSpawnCircularTimer(graphics, entitySize, spawnProgress, ownerColor)
```

The `spawnProgress` value is already computed and available in the `RenderedEntity` interface. The only change is how it's visually represented.

## Components and Interfaces

### Method Signature

```typescript
/**
 * Draw a circular spawn timer around a unit-producing building.
 * Background track: full circle, alpha 0.3, stroke-only.
 * Foreground arc: partial arc proportional to progress, alpha 1.0, stroke-only.
 */
private drawSpawnCircularTimer(
  graphics: Graphics,
  entitySize: number,
  spawnProgress: number,
  ownerColor: number
): void
```

### Parameters

| Parameter | Type | Description |
|-----------|------|-------------|
| `graphics` | `Graphics` | PixiJS v8 Graphics instance for the building entity |
| `entitySize` | `number` | Building visual radius (30px from `getEntitySize`) |
| `ownerColor` | `number` | Color from `BUILDING_COLORS` (0x2288aa for player, 0xaa4422 for AI) |
| `spawnProgress` | `number` | Value in [0, 1] representing spawn completion |

### Constants

```typescript
const TIMER_STROKE_WIDTH = 3;        // pixels
const TIMER_BG_ALPHA = 0.3;          // background track opacity
const TIMER_FG_ALPHA = 1.0;          // foreground arc opacity
const TIMER_START_ANGLE = -Math.PI / 2;  // 12 o'clock position
```

## Data Models

No new data models are introduced. The existing `RenderedEntity` interface already contains the `spawnProgress?: number` field (0–1 ratio) used by the circular timer. The `BUILDING_COLORS` record already maps `PlayerId` to the owner color used for both arcs.

### Relevant Existing Types

```typescript
// Already exists in entity-renderer.ts
export interface RenderedEntity {
  // ...existing fields...
  spawnProgress?: number; // 0-1 ratio for unit-producing buildings
}

// Already exists in entity-renderer.ts
export const BUILDING_COLORS: Record<PlayerId, number> = {
  player: 0x2288aa,
  ai: 0xaa4422,
};
```

## Implementation Details

### Arc Geometry

The timer is drawn using PixiJS v8's `Graphics.arc()` API:

```typescript
private drawSpawnCircularTimer(
  graphics: Graphics,
  entitySize: number,
  spawnProgress: number,
  ownerColor: number
): void {
  const cx = 0;  // centered on entity position (graphics is already positioned)
  const cy = 0;
  const radius = entitySize;  // 30px
  const startAngle = -Math.PI / 2;  // 12 o'clock
  const fullEndAngle = startAngle + 2 * Math.PI;  // full circle

  // Background track: always drawn as a full circle
  graphics.arc(cx, cy, radius, 0, 2 * Math.PI);
  graphics.stroke({ color: ownerColor, width: 3, alpha: 0.3 });

  // Foreground arc: drawn only when progress > 0
  if (spawnProgress > 0) {
    const endAngle = startAngle + (2 * Math.PI * spawnProgress);
    graphics.arc(cx, cy, radius, startAngle, endAngle);
    graphics.stroke({ color: ownerColor, width: 3, alpha: 1.0 });
  }
}
```

### Rendering Order

Within a single building's Graphics object:
1. Building shape (rectangle) — drawn first
2. Health bar — drawn above
3. **Background track** — drawn as full circle (always)
4. **Foreground arc** — drawn on top (only when progress > 0)

The background track is drawn before the foreground arc, ensuring the bright arc overlays the dim ring.

### Caller Modification

In `renderEntityGraphic`, replace the spawn progress bar call:

```typescript
// Before (remove):
if (entity.type === 'building' && entity.spawnProgress !== undefined) {
  this.drawSpawnProgressBar(graphics, hexSize, entity.spawnProgress);
}

// After (replace with):
if (entity.type === 'building' && entity.spawnProgress !== undefined) {
  const ownerColor = BUILDING_COLORS[entity.color === BUILDING_COLORS.player ? 'player' : 'ai'];
  this.drawSpawnCircularTimer(graphics, hexSize, entity.spawnProgress, entity.color);
}
```

Since `entity.color` already holds the `BUILDING_COLORS[owner]` value (set in `computeRenderEntities`), we pass it directly.

### Edge Cases

| Condition | Behavior |
|-----------|----------|
| `spawnProgress === 0` | Only background track visible, no foreground arc |
| `spawnProgress === 1` | Foreground arc is a complete circle (endAngle = startAngle + 2π) |
| `building.health === 0` | No `spawnProgress` computed, no timer drawn at all |
| `building.type === 'resource'` | No `spawnProgress` computed, no timer drawn |

### Method Removal

The `drawSpawnProgressBar` method is deleted entirely. No other code references it outside of the `renderEntityGraphic` caller within the same class.

## Error Handling

This feature has minimal error surface since:
- `spawnProgress` is already clamped to [0, 1] in `computeRenderEntities`
- `ownerColor` is derived from a fixed Record with only two keys
- PixiJS `Graphics.arc()` handles degenerate arcs (start === end) gracefully

No additional error handling is required.

## Testing Strategy

### Property-Based Tests
Property-based tests using `fast-check` (already in the project) will validate the six correctness properties below. These test the pure geometry and rendering parameter logic of `drawSpawnCircularTimer` by spying on PixiJS Graphics method calls (`.arc()`, `.stroke()`) and asserting correct parameters across 100+ random inputs.

### Unit Tests
- Verify `drawSpawnProgressBar` is no longer called (Requirement 4.1)
- Verify edge cases: spawnProgress = 0 (no foreground), spawnProgress = 1 (full circle)
- Verify that resource-only buildings and dead buildings do not render a timer

### Integration
- Visual verification in-game that the circular timer renders correctly on the hex board

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Arc end angle equals start angle plus 2π times progress

*For any* unit-producing building with spawnProgress p in (0, 1], the foreground arc end angle SHALL equal -π/2 + 2π × p, starting from the fixed start angle of -π/2.

**Validates: Requirements 1.2, 1.4**

### Property 2: Arc geometry uses building center and size as radius

*For any* unit-producing building with health > 0, both the background track and foreground arc SHALL be drawn centered at (0, 0) relative to the entity's Graphics object, with radius equal to the building's entity size (30px).

**Validates: Requirements 1.1, 2.1**

### Property 3: Arc color matches building owner

*For any* unit-producing building with an owner, the circular timer arcs SHALL use the color from BUILDING_COLORS corresponding to that owner (0x2288aa for player, 0xaa4422 for AI).

**Validates: Requirements 3.1, 3.2**

### Property 4: Background and foreground alpha differentiation

*For any* unit-producing building with spawnProgress > 0, the background track SHALL be drawn with alpha 0.3 and the foreground arc SHALL be drawn with alpha 1.0.

**Validates: Requirements 2.2, 3.3**

### Property 5: Stroke-only rendering with consistent width

*For any* circular timer arc (background or foreground), the arc SHALL be rendered with stroke width 3 pixels and no fill.

**Validates: Requirements 6.1, 6.2, 6.3**

### Property 6: Background track drawn before foreground arc

*For any* unit-producing building with spawnProgress > 0, the background track full-circle stroke call SHALL precede the foreground arc stroke call in the graphics draw sequence.

**Validates: Requirements 2.3**
