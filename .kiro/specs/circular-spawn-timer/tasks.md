# Implementation Plan: Circular Spawn Timer

## Overview

Replace the linear spawn progress bar on unit-producing buildings with a circular stopwatch-style arc animation in `src/rendering/entity-renderer.ts`. The implementation removes `drawSpawnProgressBar`, adds `drawSpawnCircularTimer` using PixiJS v8 `Graphics.arc()`, and updates `renderEntityGraphic` to call the new method.

## Tasks

- [x] 1. Implement circular spawn timer method and wire it up
  - [x] 1.1 Add `drawSpawnCircularTimer` method to `EntityRenderer`
    - Add constants: `TIMER_STROKE_WIDTH = 3`, `TIMER_BG_ALPHA = 0.3`, `TIMER_FG_ALPHA = 1.0`, `TIMER_START_ANGLE = -Math.PI / 2`
    - Implement `drawSpawnCircularTimer(graphics, entitySize, spawnProgress, ownerColor)` method
    - Draw background track as full circle at center (0,0) with radius = entitySize, stroke-only, alpha 0.3, owner color
    - Draw foreground arc from -π/2 to -π/2 + 2π×spawnProgress, stroke-only, alpha 1.0, owner color (only when spawnProgress > 0)
    - Use PixiJS v8 `Graphics.arc()` with stroke width 3px, no fill
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 2.3, 3.1, 3.2, 3.3, 5.1, 6.1, 6.2, 6.3_

  - [x] 1.2 Replace `drawSpawnProgressBar` call with `drawSpawnCircularTimer` in `renderEntityGraphic`
    - Update the building spawn rendering block to call `drawSpawnCircularTimer` passing `entity.color` as ownerColor
    - Pass `hexSize` as entitySize and `entity.spawnProgress` as spawnProgress
    - _Requirements: 4.2_

  - [x] 1.3 Remove `drawSpawnProgressBar` method
    - Delete the entire `drawSpawnProgressBar` method from `EntityRenderer`
    - Remove the associated JSDoc comments
    - _Requirements: 4.1, 4.2_

- [ ] 2. Testing
  - [ ]* 2.1 Write property test: Arc end angle equals start angle plus 2π times progress
    - **Property 1: Arc end angle equals start angle plus 2π times progress**
    - **Validates: Requirements 1.2, 1.4**
    - Use fast-check to generate arbitrary spawnProgress in (0, 1]
    - Spy on `Graphics.arc()` and verify endAngle === -π/2 + 2π × spawnProgress

  - [ ]* 2.2 Write property test: Arc geometry uses building center and size as radius
    - **Property 2: Arc geometry uses building center and size as radius**
    - **Validates: Requirements 1.1, 2.1**
    - Use fast-check to generate arbitrary entitySize values
    - Spy on `Graphics.arc()` and verify cx=0, cy=0, radius=entitySize for both arcs

  - [ ]* 2.3 Write property test: Arc color matches building owner
    - **Property 3: Arc color matches building owner**
    - **Validates: Requirements 3.1, 3.2**
    - Use fast-check to generate arbitrary owner (player/ai)
    - Spy on `Graphics.stroke()` and verify color matches BUILDING_COLORS[owner]

  - [ ]* 2.4 Write property test: Background and foreground alpha differentiation
    - **Property 4: Background and foreground alpha differentiation**
    - **Validates: Requirements 2.2, 3.3**
    - Use fast-check to generate arbitrary spawnProgress > 0
    - Verify first stroke call has alpha 0.3 and second has alpha 1.0

  - [ ]* 2.5 Write property test: Stroke-only rendering with consistent width
    - **Property 5: Stroke-only rendering with consistent width**
    - **Validates: Requirements 6.1, 6.2, 6.3**
    - Use fast-check to generate arbitrary inputs
    - Verify all stroke calls use width=3 and no fill calls are made for the timer arcs

  - [ ]* 2.6 Write property test: Background track drawn before foreground arc
    - **Property 6: Background track drawn before foreground arc**
    - **Validates: Requirements 2.3**
    - Use fast-check to generate arbitrary spawnProgress > 0
    - Verify background stroke call index < foreground stroke call index in the call sequence

  - [ ]* 2.7 Write unit tests for edge cases
    - Test spawnProgress = 0 draws only background track (no foreground arc call)
    - Test spawnProgress = 1 draws foreground arc as full circle
    - Test that `drawSpawnProgressBar` no longer exists on the class
    - _Requirements: 1.3, 1.4, 4.1_

- [x] 3. Final checkpoint
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Single file modification: `src/rendering/entity-renderer.ts`
- Existing tests in `entity-renderer.test.ts` and `entity-renderer.property.test.ts` may need updates to reflect the method rename
- Run tests with `npx vitest run`
- Property tests use `fast-check` (already in project)
- The `RenderedEntity.spawnProgress` and `BUILDING_COLORS` already exist — no data model changes needed

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["1.3"] },
    { "id": 3, "tasks": ["2.1", "2.2", "2.3", "2.4", "2.5", "2.6", "2.7"] }
  ]
}
```
