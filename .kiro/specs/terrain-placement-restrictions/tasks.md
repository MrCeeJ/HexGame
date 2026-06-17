# Implementation Plan: Terrain Placement Restrictions

## Overview

Add terrain-based placement restrictions so that unit-producing buildings can only be placed on grass hexes and resource-gathering buildings can only be placed on terrain that yields a matching resource. Enforced via a shared utility function called from playCard, placement preview, game session scene, and AI placement logic.

## Tasks

- [x] 1. Create terrain validation utility
  - [x] 1.1 Create `src/core/terrain-validation.ts` with `isTerrainValidForCard` function
    - Export a pure function that accepts `terrain: TerrainType` and `card: CardDefinition`
    - For `unit-producing` cards: return true only if terrain is `'grass'`
    - For `building` cards: return true only if `TERRAIN_TO_RESOURCE[terrain]` is non-null and matches at least one `card.harvestEntries[].resourceType`
    - Import `CardDefinition`, `TerrainType` from `./types` and `TERRAIN_TO_RESOURCE` from `./constants`
    - _Requirements: 1.1, 1.2, 1.3, 2.1, 2.2, 2.3, 2.4_

  - [x]* 1.2 Write property tests for `isTerrainValidForCard` in `src/core/terrain-validation.test.ts`
    - **Property 1: Unit-producing buildings require grass terrain**
    - **Property 2: Resource buildings require matching terrain**
    - **Property 3: Terrain validation is player-agnostic (structural — function has no player param)**
    - Use fast-check to generate arbitrary terrain types and card definitions
    - Minimum 100 iterations per property
    - **Validates: Requirements 1.1, 1.2, 1.3, 2.1, 2.2, 2.3, 2.4**

  - [x]* 1.3 Write unit tests for `isTerrainValidForCard` in `src/core/terrain-validation.test.ts`
    - Test unit-producing card on grass → true
    - Test unit-producing card on non-grass terrains (food, trees, stone, iron, gold-vein, mana-crystal) → false
    - Test resource building with single harvest entry on matching terrain → true
    - Test resource building with single harvest entry on non-matching terrain → false
    - Test multi-resource building on terrain matching one of multiple entries → true
    - Test resource building on grass → false (grass yields null)
    - Test resource building with empty harvestEntries → false for all terrains
    - _Requirements: 1.1, 1.2, 2.1, 2.2, 2.3_

- [x] 2. Integrate terrain check into core `playCard` validation
  - [x] 2.1 Modify `src/core/card-play.ts` to add terrain restriction check
    - Import `isTerrainValidForCard` from `./terrain-validation`
    - Insert terrain check AFTER the cell-existence check and BEFORE the occupied check
    - Return `{ success: false, reason: 'invalid_placement', message: 'Card "..." cannot be placed on ... terrain' }` on failure
    - _Requirements: 4.1, 4.2, 4.3_

  - [x]* 2.2 Write unit tests for terrain rejection in `src/core/card-play.test.ts`
    - Test that playCard rejects unit-producing card on non-grass terrain with `reason: 'invalid_placement'`
    - Test that playCard rejects resource building on mismatched terrain with `reason: 'invalid_placement'`
    - Test that playCard accepts unit-producing card on grass (existing validations still apply)
    - Test that terrain check runs before occupied/territory checks (per 4.3)
    - **Property 5: playCard rejects terrain-invalid placements**
    - **Validates: Requirements 4.1, 4.2, 4.3**

- [x] 3. Checkpoint
  - Ensure all tests pass, ask the user if questions arise.

- [x] 4. Integrate terrain filter into placement preview
  - [x] 4.1 Modify `src/rendering/placement-preview.ts` to add terrain filtering
    - Import `isTerrainValidForCard` from `'../core/terrain-validation'`
    - In `getValidPlacementCells`, add `if (!isTerrainValidForCard(cell.terrain, card)) return;` after the occupied check and before the Large attribute check
    - In `isCellValidForPlacement`, add the same terrain check so `getMultiCellPreview` respects restrictions
    - _Requirements: 3.1, 3.2, 3.3_

  - [x]* 4.2 Write unit tests for terrain filtering in `src/rendering/placement-preview.test.ts`
    - Test that getValidPlacementCells excludes cells with invalid terrain for unit-producing cards
    - Test that getValidPlacementCells excludes cells with invalid terrain for resource buildings
    - Test that an empty result is returned when no cells satisfy terrain restrictions
    - **Property 4: Placement preview only contains terrain-valid cells**
    - **Validates: Requirements 3.1, 3.2**

- [x] 5. Integrate terrain filter into game session scene
  - [x] 5.1 Modify `src/scenes/game-session-scene.ts` `computeValidPlacementCells`
    - Import `isTerrainValidForCard` from `'../core/terrain-validation'`
    - Update method signature to accept `card: CardDefinition` parameter
    - Add `if (!isTerrainValidForCard(cell.terrain, card)) return;` after the AI territory check
    - Update all call sites of `computeValidPlacementCells` to pass the selected card
    - _Requirements: 3.1, 3.2_

- [x] 6. Integrate terrain filter into AI placement logic
  - [x] 6.1 Modify `src/ai/ai-placement.ts` to add terrain validation
    - Import `isTerrainValidForCard` from `'../core/terrain-validation'`
    - In `findResourceBuildingPlacement`, add `if (!isTerrainValidForCard(cell.terrain, card)) continue;` after the cell existence check
    - In `findUnitBuildingPlacement`, add `card: CardDefinition` parameter and add `if (!isTerrainValidForCard(cell.terrain, card)) continue;` after the cell existence check
    - Update `findBestPlacementCell` to pass `card` to `findUnitBuildingPlacement`
    - _Requirements: 1.3, 2.4_

- [x] 7. Final checkpoint
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation
- Property tests validate universal correctness properties from the design document
- Unit tests validate specific examples and edge cases
- The `isTerrainValidForCard` function is player-agnostic by design (no player parameter), satisfying Requirements 1.3 and 2.4 structurally

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3"] },
    { "id": 2, "tasks": ["2.1", "4.1", "5.1", "6.1"] },
    { "id": 3, "tasks": ["2.2", "4.2"] }
  ]
}
```
