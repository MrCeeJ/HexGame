# Requirements Document

## Introduction

Replace the existing linear spawn progress bar on unit-producing buildings with a circular stopwatch-style fill animation. The circular timer surrounds the building perimeter, drawing a clockwise arc from the 12 o'clock position. A dim background track ring is always visible, with a bright player-colored foreground arc indicating spawn progress. When the arc completes a full circle, the unit spawns and the timer resets.

## Glossary

- **Circular_Timer**: The circular arc-based spawn progress indicator drawn around a unit-producing building, replacing the previous linear progress bar.
- **Background_Track**: A dim, always-visible ring drawn around the building perimeter that serves as the track behind the foreground arc.
- **Foreground_Arc**: The bright, player-colored arc drawn on top of the Background_Track that fills clockwise to indicate spawn progress.
- **Entity_Renderer**: The rendering subsystem responsible for drawing buildings, units, and castles on the hex board.
- **Spawn_Progress**: A value from 0 to 1 calculated as building.spawnTimer divided by building.spawnRate, representing how close a unit-producing building is to spawning its next unit.
- **Building_Size**: The visual radius of a building entity, used as the radius for the Circular_Timer arcs.
- **BUILDING_COLORS**: The color mapping that assigns player-owned buildings the color 0x2288aa and AI-owned buildings the color 0xaa4422.

## Requirements

### Requirement 1: Circular Timer Arc Geometry

**User Story:** As a player, I want the spawn timer to surround the building as a circular arc, so that I can see progress at a glance without obscuring the building itself.

#### Acceptance Criteria

1. WHEN the Entity_Renderer draws a unit-producing building with Spawn_Progress greater than 0, THE Entity_Renderer SHALL draw the Foreground_Arc centered on the building screen position with a radius equal to the Building_Size.
2. THE Entity_Renderer SHALL draw the Foreground_Arc starting at the 12 o'clock position (angle of negative pi divided by 2 radians) and progressing clockwise.
3. WHEN Spawn_Progress equals 0, THE Entity_Renderer SHALL draw only the Background_Track with no Foreground_Arc visible.
4. WHEN Spawn_Progress equals 1, THE Entity_Renderer SHALL draw the Foreground_Arc as a complete 360-degree circle.

### Requirement 2: Background Track Ring

**User Story:** As a player, I want a dim ring always visible around unit-producing buildings, so that I can identify which buildings produce units even when spawn progress is at zero.

#### Acceptance Criteria

1. WHILE a building is a unit-producing type with health greater than 0, THE Entity_Renderer SHALL draw the Background_Track as a full 360-degree ring centered on the building screen position with a radius equal to the Building_Size.
2. THE Entity_Renderer SHALL draw the Background_Track with reduced opacity (alpha of 0.3) using the building owner color from BUILDING_COLORS.
3. THE Entity_Renderer SHALL draw the Background_Track behind the Foreground_Arc in the rendering order.

### Requirement 3: Player-Colored Foreground Arc

**User Story:** As a player, I want the spawn arc colored by team ownership, so that I can quickly identify which buildings belong to which player.

#### Acceptance Criteria

1. WHEN the building owner is "player", THE Entity_Renderer SHALL draw the Foreground_Arc using the color 0x2288aa from BUILDING_COLORS.
2. WHEN the building owner is "ai", THE Entity_Renderer SHALL draw the Foreground_Arc using the color 0xaa4422 from BUILDING_COLORS.
3. THE Entity_Renderer SHALL draw the Foreground_Arc at full opacity (alpha of 1.0).

### Requirement 4: Linear Progress Bar Removal

**User Story:** As a developer, I want the old linear spawn progress bar removed, so that the codebase has a single clear spawn indicator and no visual duplication.

#### Acceptance Criteria

1. THE Entity_Renderer SHALL NOT call drawSpawnProgressBar for any building entity.
2. THE Entity_Renderer SHALL use the Circular_Timer as the sole visual indicator of Spawn_Progress on unit-producing buildings.

### Requirement 5: Timer Reset on Spawn

**User Story:** As a player, I want the circular timer to visually reset when a unit spawns, so that I get clear feedback that a spawn event occurred.

#### Acceptance Criteria

1. WHEN Spawn_Progress resets to 0 after reaching 1, THE Entity_Renderer SHALL draw the Circular_Timer with no Foreground_Arc and only the Background_Track visible.

### Requirement 6: Arc Stroke Rendering

**User Story:** As a player, I want the arc drawn with a visible stroke width, so that the timer is clearly readable against the game board.

#### Acceptance Criteria

1. THE Entity_Renderer SHALL draw the Foreground_Arc using the PixiJS Graphics arc method with a stroke width of 3 pixels.
2. THE Entity_Renderer SHALL draw the Background_Track using the PixiJS Graphics arc method with a stroke width of 3 pixels.
3. THE Entity_Renderer SHALL render both arcs without fill, using stroke-only rendering.
