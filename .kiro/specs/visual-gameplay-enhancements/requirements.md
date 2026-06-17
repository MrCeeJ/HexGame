# Requirements Document

## Introduction

Visual and gameplay enhancements to the hex deckbuilder game that improve feedback and polish. This feature adds smooth unit movement animation (interpolating between hexes instead of jumping), a spawn progress bar on unit-producing buildings, and terrain-aware placement validation that highlights only hexes matching a resource building's harvest entries when the player selects a resource building card.

## Glossary

- **Entity_Renderer**: The rendering subsystem responsible for drawing buildings, units, and castles on the hex board each frame
- **Movement_System**: The game system that advances unit positions along calculated paths using movementProgress (0-1) for sub-cell interpolation
- **Building_System**: The game system that advances spawn timers on unit-producing buildings and creates units when the timer reaches the spawn rate threshold
- **Placement_Preview**: The rendering subsystem that highlights valid and invalid hex cells when the player selects a card for placement
- **Spawn_Progress_Bar**: A visual indicator rendered at the bottom of a unit-producing building showing the ratio of elapsed spawn time to total spawn rate
- **Movement_Animation**: The smooth visual interpolation of a unit between its current hex cell and next hex cell based on movementProgress
- **Harvest_Entry**: A configuration on a resource building card specifying a resource type and harvest rate; determines which terrain types are relevant for that building
- **Terrain_Highlight**: A placement preview overlay that marks hexes whose terrain type matches at least one of the selected resource building card's harvest entries

## Requirements

### Requirement 1: Smooth Unit Movement Animation

**User Story:** As a player, I want units to animate smoothly between hex cells instead of jumping instantly, so that movement feels polished and I can track unit positions during traversal.

#### Acceptance Criteria

1. WHILE a Unit movementProgress is between 0 and 1 (exclusive), THE Entity_Renderer SHALL render the Unit at a screen position linearly interpolated between the Unit current hex cell screen position and the next hex cell screen position, using movementProgress as the interpolation factor
2. WHEN a Unit movementProgress reaches 1.0, THE Entity_Renderer SHALL render the Unit at the exact screen position of the destination hex cell
3. WHEN a Unit movementProgress is 0, THE Entity_Renderer SHALL render the Unit at the exact screen position of the Unit current hex cell
4. THE Entity_Renderer SHALL compute interpolated positions using the HexRenderer hexToScreen function for both the current position and the next path cell, then applying linear interpolation: screenX = currentScreen.x + (nextScreen.x - currentScreen.x) * movementProgress, screenY = currentScreen.y + (nextScreen.y - currentScreen.y) * movementProgress
5. WHILE a Unit is in the moving state with a non-empty path, THE Entity_Renderer SHALL use the first entry in the Unit path array as the next hex cell for interpolation
6. WHILE a Unit is in the idle or attacking state, THE Entity_Renderer SHALL render the Unit at the exact screen position of the Unit current hex cell without interpolation

### Requirement 2: Building Spawn Progress Bar

**User Story:** As a player, I want to see a progress bar on unit-producing buildings showing how close they are to spawning the next unit, so that I can anticipate when reinforcements will arrive.

#### Acceptance Criteria

1. WHILE a Building has type unit-producing and health greater than zero, THE Entity_Renderer SHALL render a Spawn_Progress_Bar at the bottom of the Building visual
2. THE Entity_Renderer SHALL calculate the spawn progress ratio as spawnTimer divided by spawnRate, clamped between 0 and 1
3. WHEN the spawn progress ratio is 0, THE Spawn_Progress_Bar SHALL display as empty (zero fill width)
4. WHEN the spawn progress ratio is 1, THE Spawn_Progress_Bar SHALL display as full (fill width equals total bar width)
5. THE Spawn_Progress_Bar SHALL render with a distinct color from the health bar, using a blue fill (color value 0x3399ff) on a dark background (color value 0x222222)
6. THE Spawn_Progress_Bar SHALL have a width of 70 percent of the entity visual size and a height of 3 pixels, positioned 2 pixels below the bottom edge of the Building visual
7. THE Entity_Renderer SHALL not render a Spawn_Progress_Bar on Buildings with type resource (non-unit-producing buildings)

### Requirement 3: Resource Building Terrain-Aware Placement Validation

**User Story:** As a player, I want the placement preview to highlight only hexes that contain terrain matching my resource building's harvest entries, so that I can place buildings where they will actually generate resources.

#### Acceptance Criteria

1. WHEN the player selects a resource building Card from the hand, THE Placement_Preview SHALL highlight as valid only those hex cells whose terrain type yields a resource type matching at least one of the Card harvest entries
2. WHEN the player selects a resource building Card, THE Placement_Preview SHALL apply existing placement validation rules (cell unoccupied, not in enemy territory, sufficient resources) in addition to the terrain matching requirement
3. WHEN the player selects a unit-producing building Card from the hand, THE Placement_Preview SHALL apply only the existing placement validation rules without terrain filtering
4. THE Placement_Preview SHALL determine terrain matching by comparing each hex cell terrain type to the resource types in the Card harvest entries using the terrain-to-resource mapping (food yields Food, trees yields Wood, stone yields Stone, iron yields Metal, gold-vein yields Gold, mana-crystal yields Mana, grass yields no resource)
5. WHEN a resource building Card has multiple harvest entries with different resource types, THE Placement_Preview SHALL highlight as valid any hex cell whose terrain type matches at least one of the Card harvest entry resource types
6. WHEN no hex cells on the board have terrain matching any of the resource building Card harvest entries while also satisfying existing placement rules, THE Placement_Preview SHALL display an empty set of valid cells (no cells highlighted green)
7. THE Placement_Preview SHALL evaluate terrain matching by checking whether at least one hex cell within the Building harvest radius of the candidate placement cell contains the appropriate terrain type for at least one of the Card harvest entries
