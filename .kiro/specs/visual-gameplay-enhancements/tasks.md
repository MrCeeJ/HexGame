# Implementation Plan: Visual Gameplay Enhancements

## Overview

Implement three rendering-layer improvements: smooth unit movement animation via linear interpolation, a spawn progress indicator on unit-producing buildings, and terrain-aware placement validation for resource building cards. All changes are confined to the rendering layer and require no game logic modifications.

## Tasks

- [x] 1. Add terrain-to-resource utility and extend RenderedEntity interface
  - [x] 1.1 Create `terrainToResource()` utility function in `src/core/terrain-utils.ts`
    - Implement pure mapping function from TerrainType to ResourceType | null
    - Map: food→Food, trees→Wood, stone→Stone, iron→Metal, gold-vein→Gold, mana-crystal→Mana, grass→null
    - Export the function for use by PlacementPreview
    - _Requirements: 3.4_

  - [x] 1.2 Extend `RenderedEntity` interface with `spawnProgress` field in `src/rendering/entity-renderer.ts`
    - Add optional `spawnProgress?: number` field to the RenderedEntity interface
    - This will carry the 0-1 spawn ratio for unit-producing buildings to the render method
    - _Requirements: 2.1, 2.2_

- [x] 2. Implement smooth unit movement animation
  - [x] 2.1 Implement movement interpolation in `computeRenderEntities()` in `src/rendering/entity-renderer.ts`
    - For units in 'moving' state with non-empty path: compute interpolated screen position using `hexToScreen(unit.position)` and `hexToScreen(unit.path[0])` with `unit.movementProgress` as factor
    - Formula: screenX = current.x + (next.x - current.x) * movementProgress, screenY = current.y + (next.y - current.y) * movementProgress
    - For units in 'idle' or 'attacking' state, or with empty path: use exact `hexToScreen(unit.position)`
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6_

  - [x]* 2.2 Write property tests for movement interpolation in `src/rendering/entity-renderer.property.test.ts`
    - **Property 1: Movement interpolation produces correct screen position**
    - **Property 2: Non-moving units render at exact cell position**
    - **Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.5, 1.6**
    - Use fast-check with random HexCoord pairs (q,r in [-7,7]), random progress ∈ [0,1], random unit states

  - [x]* 2.3 Write unit tests for movement edge cases in `src/rendering/entity-renderer.test.ts`
    - Test unit with empty path in 'moving' state renders at exact position
    - Test movementProgress = 0 renders at current cell
    - Test movementProgress = 1 renders at destination cell
    - Test 'idle' and 'attacking' units ignore movementProgress
    - _Requirements: 1.1, 1.2, 1.3, 1.5, 1.6_

- [x] 3. Implement building spawn progress indicator
  - [x] 3.1 Add spawn progress computation to `computeRenderEntities()` in `src/rendering/entity-renderer.ts`
    - For buildings with `type === 'unit-producing'` and `health > 0` and `spawnRate > 0`: set `spawnProgress = clamp(spawnTimer / spawnRate, 0, 1)`
    - For resource buildings or buildings with spawnRate === 0: do not set spawnProgress
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.7_

  - [x] 3.2 Add `drawSpawnCircularTimer()` method to `EntityRenderer` and call it from `renderEntityGraphic()`
    - Draw circular background track (full circle, stroke-only, alpha 0.3) using owner color
    - Draw foreground arc proportional to spawnProgress (alpha 1.0, stroke-only) using owner color
    - Only render when `entity.type === 'building'` and `entity.spawnProgress !== undefined`
    - Radius set to 50% of entity size, starting angle at -π/2 (top)
    - _Requirements: 2.1, 2.5, 2.6, 2.7_

  - [x]* 3.3 Write property tests for spawn progress in `src/rendering/entity-renderer.property.test.ts`
    - **Property 3: Spawn bar presence determined by building type**
    - **Property 4: Spawn progress ratio is correctly clamped**
    - **Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.7**
    - Use fast-check with random buildings (type ∈ {'resource', 'unit-producing'}), random health, random spawnTimer/spawnRate

  - [x]* 3.4 Write unit tests for spawn progress rendering in `src/rendering/entity-renderer.test.ts`
    - Test circular timer rendered for unit-producing buildings with spawnProgress
    - Test circular timer not rendered for resource buildings
    - Test building with spawnRate = 0 does not render spawn indicator
    - Test spawnProgress correctly clamped when spawnTimer > spawnRate
    - _Requirements: 2.1, 2.5, 2.6, 2.7_

- [x] 4. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 5. Implement terrain-aware placement validation
  - [x] 5.1 Add `hasMatchingTerrainInRadius()` helper to `src/rendering/placement-preview.ts`
    - Implement function that checks if at least one hex cell within `harvestRadius` of a candidate coord has terrain matching any of the card's harvestEntries
    - Use `hexDistance()` from hex-utils to find cells within radius
    - Use `terrainToResource()` from terrain-utils to map cell terrain to resource type
    - Compare against card's harvestEntries resource types
    - _Requirements: 3.1, 3.4, 3.5, 3.7_

  - [x] 5.2 Modify `getValidPlacementCells()` in `src/rendering/placement-preview.ts` to apply terrain filter
    - After existing validation passes, check if card is a resource building (type === 'building' with non-empty harvestEntries)
    - If resource building: call `hasMatchingTerrainInRadius()` and exclude cells that don't match
    - If unit-producing building: skip terrain filtering entirely
    - Handle edge case: empty harvestEntries means no terrain constraint
    - _Requirements: 3.1, 3.2, 3.3, 3.5, 3.6, 3.7_

  - [x]* 5.3 Write property tests for terrain-aware placement in `src/rendering/placement-preview.property.test.ts`
    - **Property 5: Resource building placement requires matching terrain within harvest radius**
    - **Property 6: Terrain placement preserves existing validation rules (subset guarantee)**
    - **Property 7: Unit-producing cards bypass terrain filtering**
    - **Validates: Requirements 3.1, 3.2, 3.3, 3.5, 3.7**
    - Use fast-check with random boards (5-9 cells), random resource/unit-producing cards, random harvestRadius ∈ [1,3]

  - [x]* 5.4 Write unit tests for terrain-aware placement in `src/rendering/placement-preview.test.ts`
    - Test resource building with single harvest entry filters to matching terrain only
    - Test resource building with multiple harvest entries allows OR-matching
    - Test no matching terrain produces empty valid cell set
    - Test unit-producing card returns same results as before (regression)
    - Test harvestRadius = 0 checks only the placement cell itself
    - _Requirements: 3.1, 3.2, 3.3, 3.5, 3.6, 3.7_

- [x] 6. Integration wiring and final verification
  - [x] 6.1 Wire terrain-utils import into placement-preview and verify full integration
    - Ensure `terrainToResource` is imported correctly in placement-preview.ts
    - Ensure `hexDistance` is imported from hex-utils for radius calculation
    - Verify that the game-session-scene or game loop calls the updated rendering with no changes needed
    - _Requirements: 3.1, 3.2, 3.4_

  - [x]* 6.2 Write integration tests verifying end-to-end behavior
    - Test EntityRenderer with moving units produces interpolated positions
    - Test EntityRenderer with unit-producing buildings includes spawnProgress in output
    - Test PlacementPreview with resource card and board state filters correctly
    - _Requirements: 1.1, 2.1, 3.1_

- [x] 7. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation
- Property tests validate universal correctness properties from the design document
- Unit tests validate specific examples and edge cases
- All changes are confined to the rendering layer; no game logic modifications needed
- The `terrainToResource()` utility is in `src/core/terrain-utils.ts` to keep concerns separated
- The spawn progress indicator uses a circular timer (arc-based) rather than a rectangular bar

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2"] },
    { "id": 1, "tasks": ["2.1", "3.1"] },
    { "id": 2, "tasks": ["2.2", "2.3", "3.2"] },
    { "id": 3, "tasks": ["3.3", "3.4", "5.1"] },
    { "id": 4, "tasks": ["5.2"] },
    { "id": 5, "tasks": ["5.3", "5.4", "6.1"] },
    { "id": 6, "tasks": ["6.2"] }
  ]
}
```
