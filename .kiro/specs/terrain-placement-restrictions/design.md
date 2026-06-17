# Design Document: Terrain Placement Restrictions

## Overview

This feature adds terrain-based placement restrictions to building placement. Unit-producing buildings can only be placed on grass hexes, while resource-gathering buildings can only be placed on hexes whose terrain yields a resource matching at least one of the building's harvest entries. The restriction is enforced at three layers: a shared utility function, the core `playCard` validation, and the placement preview filters (both in the game session scene and the standalone `PlacementPreview` class). The AI placement logic also respects these restrictions.

## Architecture

The design introduces a single pure utility function `isTerrainValidForCard` that encapsulates all terrain restriction logic. This function is called from every placement path, ensuring consistent enforcement:

```
┌─────────────────────────┐
│  isTerrainValidForCard  │  ← New utility (src/core/terrain-validation.ts)
└────────┬────────────────┘
         │ used by
    ┌────┼────────────────────────────────┐
    │    │                                │
    ▼    ▼                                ▼
┌────────────┐  ┌──────────────────┐  ┌───────────────────┐
│  playCard  │  │ getValidPlacement│  │  AI placement     │
│ (core)     │  │ Cells (preview)  │  │  (ai-placement)   │
└────────────┘  └──────────────────┘  └───────────────────┘
```

## Components and Interfaces

### 1. Terrain Validation Utility

**File:** `src/core/terrain-validation.ts`

A new module exporting a pure function that determines whether a given terrain type is valid for a given card definition.

```typescript
import { CardDefinition, TerrainType } from './types';
import { TERRAIN_TO_RESOURCE } from './constants';

/**
 * Determines if a hex cell's terrain is valid for placing the given card.
 *
 * Rules:
 * - Unit-producing buildings: valid only on 'grass' terrain
 * - Resource buildings: valid only if TERRAIN_TO_RESOURCE[terrain] matches
 *   at least one of the card's harvestEntries resource types
 *
 * This function is player-agnostic — terrain restrictions apply identically
 * to both 'player' and 'ai'.
 *
 * Validates: Requirements 1.1, 1.2, 1.3, 2.1, 2.2, 2.3, 2.4
 */
export function isTerrainValidForCard(
  terrain: TerrainType,
  card: CardDefinition
): boolean {
  if (card.type === 'unit-producing') {
    return terrain === 'grass';
  }

  // Resource building: terrain must yield a resource matching at least one harvest entry
  const terrainResource = TERRAIN_TO_RESOURCE[terrain];
  if (terrainResource === null) {
    return false; // grass yields no resource — invalid for resource buildings
  }

  return card.harvestEntries.some(
    (entry) => entry.resourceType === terrainResource
  );
}
```

### 2. Core Validation Integration (playCard)

**File:** `src/core/card-play.ts`

The `playCard` function gains a terrain check inserted **after** the cell-existence check and **before** the occupied/territory checks, as required by 4.3.

```typescript
import { isTerrainValidForCard } from './terrain-validation';

// Inside playCard, after verifying targetCell exists:

// Step 2b: Validate terrain restriction (Req 4.1, 4.2, 4.3)
if (!isTerrainValidForCard(targetCell.terrain, card)) {
  return {
    success: false,
    reason: 'invalid_placement',
    message: `Card "${card.name}" cannot be placed on ${targetCell.terrain} terrain`,
  };
}

// ... existing occupied check, enemy territory check, Large fit check follow
```

### 3. Placement Preview Integration (PlacementPreview class)

**File:** `src/rendering/placement-preview.ts`

The `getValidPlacementCells` method adds a terrain filter inside its `forEach` loop, before the Large attribute check:

```typescript
import { isTerrainValidForCard } from '../core/terrain-validation';

// Inside getValidPlacementCells, after enemy territory and occupied checks:

// Must satisfy terrain restriction
if (!isTerrainValidForCard(cell.terrain, card)) {
  return;
}

// ... existing Large attribute check follows
```

The `isCellValidForPlacement` private method also gains the same check so that `getMultiCellPreview` respects terrain restrictions.

### 4. Game Session Scene Integration

**File:** `src/scenes/game-session-scene.ts`

The `computeValidPlacementCells` method adds a terrain filter. Since this method currently has no `card` parameter, it must be updated to accept the selected card:

```typescript
import { isTerrainValidForCard } from '../core/terrain-validation';

private computeValidPlacementCells(card: CardDefinition): HexCoord[] {
  if (!this.gameState) return [];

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
```

### 5. AI Placement Integration

**File:** `src/ai/ai-placement.ts`

Both `findResourceBuildingPlacement` and `findUnitBuildingPlacement` add terrain filtering in their cell iteration loops:

```typescript
import { isTerrainValidForCard } from '../core/terrain-validation';

// In findResourceBuildingPlacement, inside the for loop:
const cell = state.board.cells.get(key);
if (!cell) continue;
if (!isTerrainValidForCard(cell.terrain, card)) continue;

// In findUnitBuildingPlacement, receives the card parameter:
function findUnitBuildingPlacement(
  state: GameState,
  card: CardDefinition,
  occupiedCells: Set<string>
): HexCoord | null {
  // ... inside the for loop:
  const cell = state.board.cells.get(key);
  if (!cell) continue;
  if (!isTerrainValidForCard(cell.terrain, card)) continue;
  // ...
}
```

The `findBestPlacementCell` export passes the card to `findUnitBuildingPlacement`:

```typescript
export function findBestPlacementCell(
  state: GameState,
  card: CardDefinition,
  playerId: PlayerId
): HexCoord | null {
  const occupiedCells = getOccupiedCells(state);

  if (card.type === 'building') {
    return findResourceBuildingPlacement(state, card, occupiedCells);
  } else if (card.type === 'unit-producing') {
    return findUnitBuildingPlacement(state, card, occupiedCells);
  }

  return null;
}
```

### 6. Interfaces

#### New Export

```typescript
// src/core/terrain-validation.ts
export function isTerrainValidForCard(terrain: TerrainType, card: CardDefinition): boolean;
```

#### Modified Signatures

```typescript
// src/scenes/game-session-scene.ts
private computeValidPlacementCells(card: CardDefinition): HexCoord[];

// src/ai/ai-placement.ts (internal, no public API change)
function findUnitBuildingPlacement(
  state: GameState,
  card: CardDefinition,
  occupiedCells: Set<string>
): HexCoord | null;
```

## Data Models

No new data types are introduced. The feature leverages existing types:

- `CardDefinition.type` — distinguishes `'unit-producing'` from `'building'`
- `CardDefinition.harvestEntries[].resourceType` — the resource types a building harvests
- `HexCell.terrain` — the terrain type of a cell
- `TERRAIN_TO_RESOURCE` mapping — converts terrain to its resource (or null)

## Testing Strategy

- **Unit tests**: Verify specific terrain/card combinations, edge cases like empty harvest entries, and validation ordering (4.3)
- **Property tests (fast-check)**: Verify universal terrain restriction properties across all terrain types and randomly generated card definitions. Minimum 100 iterations per property test.
- Test files: `src/core/terrain-validation.test.ts` (unit + property tests for the utility), additions to `src/core/card-play.test.ts` (playCard terrain rejection), additions to `src/rendering/placement-preview.test.ts` (preview filtering)

## Error Handling

- **playCard rejection:** Returns `{ success: false, reason: 'invalid_placement', message: '...' }` with a descriptive message naming the card and terrain type. This is consistent with existing invalid_placement responses.
- **Placement preview:** Invalid-terrain cells are silently excluded from the result array. No error message is shown (Requirement 3.3).
- **AI placement:** If no valid cell exists after terrain filtering, `findBestPlacementCell` returns `null`, and the AI skips the card play (existing behavior for null returns).

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Unit-producing buildings require grass terrain

For any unit-producing card and any terrain type, `isTerrainValidForCard` returns true if and only if the terrain is `'grass'`.

**Validates: Requirements 1.1, 1.2**

### Property 2: Resource buildings require matching terrain

For any resource building card with one or more harvest entries and any terrain type, `isTerrainValidForCard` returns true if and only if `TERRAIN_TO_RESOURCE[terrain]` is non-null and equals at least one of the card's `harvestEntries[].resourceType` values.

**Validates: Requirements 2.1, 2.2, 2.3**

### Property 3: Terrain validation is player-agnostic

For any card and any terrain type, the result of terrain validation is independent of the player identity — the function signature accepts only terrain and card, making player-agnosticism structural.

**Validates: Requirements 1.3, 2.4**

### Property 4: Placement preview only contains terrain-valid cells

For any game state, any card, and any player, every cell returned by `getValidPlacementCells` satisfies `isTerrainValidForCard(cell.terrain, card) === true`.

**Validates: Requirements 3.1, 3.2**

### Property 5: playCard rejects terrain-invalid placements

For any game state, any card, and any target cell where `isTerrainValidForCard(cell.terrain, card)` is false (and the cell exists on the board), `playCard` returns `{ success: false, reason: 'invalid_placement' }`.

**Validates: Requirements 4.1, 4.2**
