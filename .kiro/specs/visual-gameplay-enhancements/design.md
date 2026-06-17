# Design Document: Visual Gameplay Enhancements

## Overview

This feature adds three visual and gameplay polish improvements to the hex deckbuilder game:

1. **Smooth Unit Movement Animation** — Units interpolate between hex cells during movement instead of teleporting, using the existing `movementProgress` (0–1) value already tracked by `MovementSystem`.
2. **Building Spawn Progress Bar** — Unit-producing buildings display a blue progress bar showing how close they are to spawning the next unit, calculated from `spawnTimer / spawnRate`.
3. **Terrain-Aware Placement Validation** — When a player selects a resource building card, the placement preview highlights only hexes where at least one cell within the building's harvest radius contains terrain matching the card's harvest entries.

All three features modify the rendering/preview layer and require no changes to game logic or simulation systems.

## Architecture

```mermaid
graph TD
    subgraph GameSystems["Game Systems (unchanged)"]
        MS[MovementSystem]
        BS[BuildingSystem]
    end

    subgraph RenderingLayer["Rendering Layer (modified)"]
        ER[EntityRenderer]
        PP[PlacementPreview]
        HR[HexRenderer]
    end

    MS -->|"unit.movementProgress, unit.path"| ER
    BS -->|"building.spawnTimer, building.spawnRate"| ER
    HR -->|hexToScreen| ER
    HR -->|hexToScreen, getHexSizeAt| PP

    ER -->|"interpolated screen positions"| Canvas
    ER -->|"spawn progress bars"| Canvas
    PP -->|"terrain-filtered valid cells"| Canvas
```

**Key architectural decision:** All changes are confined to the rendering layer. The `MovementSystem` and `BuildingSystem` already produce the data needed (movementProgress, spawnTimer/spawnRate). We only change how that data is *displayed*.

### Change Summary

| Component | Change Type | Description |
|-----------|------------|-------------|
| `EntityRenderer.computeRenderEntities()` | Modified | Add interpolation logic for moving units |
| `EntityRenderer` (render methods) | Modified | Add spawn progress bar rendering for unit-producing buildings |
| `RenderedEntity` interface | Extended | Add `spawnProgress?: number` field |
| `PlacementPreview.getValidPlacementCells()` | Modified | Add terrain-matching filter for resource building cards |
| New: `terrainToResource()` utility | Added | Pure mapping function from TerrainType to ResourceType |

## Components and Interfaces

### Modified: `RenderedEntity` Interface

```typescript
export interface RenderedEntity {
  id: string;
  type: 'building' | 'unit' | 'castle';
  screenX: number;
  screenY: number;
  color: number;
  label: string;
  healthRatio: number;
  healthBarColor: number;
  facingAngle?: number;
  drawOrder: number;
  spawnProgress?: number; // NEW: 0-1 ratio for unit-producing buildings
}
```

### Modified: `EntityRenderer.computeRenderEntities()`

The unit rendering section changes from directly using `hexToScreen(unit.position)` to conditionally interpolating:

```typescript
// For units in 'moving' state with a non-empty path:
//   currentScreen = hexToScreen(unit.position)
//   nextScreen = hexToScreen(unit.path[0])
//   screenX = currentScreen.x + (nextScreen.x - currentScreen.x) * unit.movementProgress
//   screenY = currentScreen.y + (nextScreen.y - currentScreen.y) * unit.movementProgress
//
// For units in 'idle' or 'attacking' state (or empty path):
//   screenX = hexToScreen(unit.position).x
//   screenY = hexToScreen(unit.position).y
```

### New: Spawn Progress Bar Rendering

Added to `EntityRenderer.renderEntityGraphic()` for buildings:

```typescript
// After drawing the building shape and health bar:
if (entity.type === 'building' && entity.spawnProgress !== undefined) {
  drawSpawnProgressBar(graphics, entitySize, entity.spawnProgress);
}
```

The spawn bar uses:
- Fill color: `0x3399ff` (blue)
- Background color: `0x222222` (dark gray)
- Width: 70% of entity visual size
- Height: 3px
- Position: 2px below the building visual bottom edge

### New: `terrainToResource()` Utility Function

```typescript
export function terrainToResource(terrain: TerrainType): ResourceType | null {
  const mapping: Record<TerrainType, ResourceType | null> = {
    'grass': null,
    'food': 'Food',
    'trees': 'Wood',
    'stone': 'Stone',
    'iron': 'Metal',
    'gold-vein': 'Gold',
    'mana-crystal': 'Mana',
  };
  return mapping[terrain];
}
```

This is a pure function placed in `src/core/hex-utils.ts` (or a new `src/core/terrain-utils.ts`).

### Modified: `PlacementPreview.getValidPlacementCells()`

For resource building cards (`card.type === 'building'` with non-empty `harvestEntries`), an additional terrain filter is applied:

```typescript
// After existing validation (cell exists, unoccupied, not enemy territory, sufficient resources):
if (isResourceBuildingCard(card)) {
  // Check if any cell within harvestRadius of the candidate cell
  // has terrain matching at least one harvest entry resource type
  const matchesTerrainRequirement = hasMatchingTerrainInRadius(
    candidateCoord,
    card.harvestRadius,
    card.harvestEntries,
    state.board
  );
  if (!matchesTerrainRequirement) return; // skip this cell
}
```

#### Helper: `hasMatchingTerrainInRadius()`

```typescript
function hasMatchingTerrainInRadius(
  center: HexCoord,
  radius: number,
  harvestEntries: { resourceType: ResourceType; harvestRate: number }[],
  board: HexBoard
): boolean {
  // Get all cells within 'radius' hex distance of center
  // For each cell, check if terrainToResource(cell.terrain) matches
  // any harvestEntry.resourceType
  // Return true if at least one cell matches
}
```

Uses `hexDistance()` from `hex-utils.ts` to find cells within radius.

## Data Models

### Existing Data (No Changes)

The feature relies entirely on existing data structures:

| Field | Type | Source | Used For |
|-------|------|--------|----------|
| `Unit.movementProgress` | `number` (0-1) | MovementSystem | Interpolation factor |
| `Unit.path` | `HexCoord[]` | PathfindingSystem | Next cell target (path[0]) |
| `Unit.state` | `'moving' \| 'attacking' \| 'idle'` | MovementSystem | Determines if interpolation applies |
| `Unit.position` | `HexCoord` | MovementSystem | Current cell position |
| `Building.spawnTimer` | `number` | BuildingSystem | Elapsed spawn time |
| `Building.spawnRate` | `number` | CardDefinition | Total time per spawn |
| `Building.type` | `'resource' \| 'unit-producing'` | CardDefinition | Determines if spawn bar shows |
| `CardDefinition.harvestEntries` | `{ resourceType, harvestRate }[]` | Card data | Terrain matching |
| `CardDefinition.harvestRadius` | `number` | Card data | Spatial search radius |
| `HexCell.terrain` | `TerrainType` | MapDefinition | Terrain-to-resource lookup |

### New Computed Values (Ephemeral, per-frame)

| Value | Computation | Lifetime |
|-------|------------|----------|
| Interpolated screen position | `lerp(hexToScreen(pos), hexToScreen(path[0]), progress)` | Single render frame |
| Spawn progress ratio | `clamp(spawnTimer / spawnRate, 0, 1)` | Single render frame |
| Terrain-valid cell set | `existingValid ∩ terrainMatching` | While card is selected |

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Movement interpolation produces correct screen position

*For any* unit in the 'moving' state with a non-empty path, and *for any* movementProgress value in [0, 1], the rendered screen position SHALL equal `hexToScreen(unit.position) + (hexToScreen(unit.path[0]) - hexToScreen(unit.position)) * movementProgress`.

**Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.5**

### Property 2: Non-moving units render at exact cell position

*For any* unit in the 'idle' or 'attacking' state, regardless of movementProgress value, the rendered screen position SHALL equal exactly `hexToScreen(unit.position)`.

**Validates: Requirements 1.6**

### Property 3: Spawn progress bar presence determined by building type

*For any* building, the spawn progress bar is present in the render output if and only if the building has `type === 'unit-producing'` and `health > 0`.

**Validates: Requirements 2.1, 2.7**

### Property 4: Spawn progress ratio is correctly clamped

*For any* unit-producing building with spawnRate > 0, the spawn progress ratio SHALL equal `clamp(spawnTimer / spawnRate, 0, 1)`, where clamp restricts the value to the [0, 1] range.

**Validates: Requirements 2.2, 2.3, 2.4**

### Property 5: Resource building placement requires matching terrain within harvest radius

*For any* resource building card and *for any* candidate hex cell that passes existing placement rules, the cell is valid for placement if and only if at least one hex cell within the card's harvestRadius distance contains a terrain type whose mapped resource matches at least one of the card's harvestEntries resource types.

**Validates: Requirements 3.1, 3.5, 3.7**

### Property 6: Terrain placement preserves existing validation rules

*For any* resource building card, the set of valid placement cells SHALL be a subset of the cells that would be valid under existing placement rules alone (cell exists, unoccupied, not enemy territory, sufficient resources).

**Validates: Requirements 3.2**

### Property 7: Unit-producing cards bypass terrain filtering

*For any* unit-producing building card, the set of valid placement cells SHALL equal the set produced by existing placement validation rules (no terrain filtering applied).

**Validates: Requirements 3.3**

## Error Handling

| Scenario | Handling |
|----------|----------|
| Unit in 'moving' state but `path` is empty | Render at `hexToScreen(unit.position)` (treat as idle positioning). This matches MovementSystem behavior which transitions to 'idle' when path is exhausted. |
| `spawnRate` is 0 on a unit-producing building | Do not render spawn bar (division by zero guard). Skip the bar entirely. |
| `hexToScreen()` returns coordinates off-screen | No special handling needed — PixiJS clips naturally. Coordinates are still computed correctly. |
| Card has empty `harvestEntries` array | Treat as no terrain requirement (all existing-valid cells remain valid). A resource building with no harvest entries has no terrain constraint. |
| `harvestRadius` is 0 | Only the placement cell itself is checked for terrain match. |
| Terrain type not found in mapping | `terrainToResource()` returns `null`; cell does not match any harvest entry. |

## Testing Strategy

### Property-Based Tests (fast-check)

Each correctness property is implemented as a property-based test with minimum 100 iterations using `fast-check`.

**Test file:** `src/rendering/entity-renderer.property.test.ts`

| Test | Property | Generator Strategy |
|------|----------|-------------------|
| Movement interpolation | Property 1 | Random HexCoord pairs (q,r in [-7,7]), random progress ∈ [0,1] |
| Non-moving exact position | Property 2 | Random HexCoord, random state ∈ {'idle', 'attacking'}, random progress |
| Spawn bar presence | Property 3 | Random buildings with type ∈ {'resource', 'unit-producing'}, random health |
| Spawn ratio clamping | Property 4 | Random spawnTimer ∈ [0, 100], random spawnRate ∈ (0, 50] |

**Test file:** `src/rendering/placement-preview.property.test.ts`

| Test | Property | Generator Strategy |
|------|----------|-------------------|
| Terrain matching in radius | Property 5 | Random boards (5-9 cells), random resource cards with 1-3 harvest entries, random harvestRadius ∈ [1,3] |
| Subset of existing valid | Property 6 | Same as above; verify result ⊆ existing valid cells |
| Unit-producing bypass | Property 7 | Random unit-producing cards, random board states |

**Configuration:**
- Minimum 100 iterations per property
- Each test tagged: `Feature: visual-gameplay-enhancements, Property {N}: {title}`

### Unit Tests (Example-Based)

**Test file:** `src/rendering/entity-renderer.test.ts` (extend existing)

- Spawn bar color values are `0x3399ff` fill / `0x222222` background
- Spawn bar dimensions: 70% width, 3px height, 2px below bottom edge
- Terrain-to-resource mapping covers all 7 terrain types correctly
- Edge case: unit with empty path in 'moving' state renders at position
- Edge case: building with spawnRate = 0 does not render spawn bar

**Test file:** `src/rendering/placement-preview.test.ts` (extend existing)

- Resource building with single harvest entry filters to matching terrain only
- Resource building with multiple harvest entries allows OR-matching
- No matching terrain produces empty valid cell set
- Unit-producing card returns same results as before (regression)
- harvestRadius = 0 checks only the placement cell itself

### Integration Points

- `EntityRenderer` + `HexRenderer`: Verify `hexToScreen` is called correctly for interpolation
- `PlacementPreview` + board state: Verify terrain filter interacts correctly with territory/occupancy checks
