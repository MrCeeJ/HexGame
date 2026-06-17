# Requirements Document

## Introduction

Terrain-based building placement restrictions that constrain where buildings can be placed based on the building type and the terrain of the target hex cell. Unit-producing buildings are restricted to grass hexes, while resource-gathering buildings are restricted to hexes whose terrain matches at least one of the building harvest entry resource types. These restrictions apply equally to the Player and the AI_Opponent, and are enforced by filtering the placement preview to show only valid cells rather than displaying error messages for terrain violations.

## Glossary

- **Placement_Validator**: The subsystem responsible for determining whether a given Hex_Cell is a valid placement target for a specific Card, incorporating terrain restrictions alongside existing placement rules (occupied, enemy territory, Large fit)
- **Terrain_Restriction**: A rule that limits building placement to Hex_Cells whose Terrain_Type satisfies the requirements of the Card type being placed
- **Resource_Building**: A Card with type 'building' that has one or more harvest entries defining which Resource types the building gathers
- **Unit_Producing_Building**: A Card with type 'unit-producing' that spawns Units at a configured interval
- **Placement_Preview**: The visual overlay that highlights valid Hex_Cells where the selected Card can be placed, computed by the getValidPlacementCells function
- **TERRAIN_TO_RESOURCE**: The mapping defined in constants.ts that associates each Terrain_Type with a Resource type (or null for grass)
- **Multi_Resource_Building**: A Resource_Building whose harvest entries include two or more distinct Resource types

## Requirements

### Requirement 1: Unit-Producing Building Terrain Restriction

**User Story:** As a player, I want unit-producing buildings to only be placed on grass hexes, so that strategic terrain choices affect where I can build my army.

#### Acceptance Criteria

1. WHEN the Player selects a Unit_Producing_Building Card for placement, THE Placement_Validator SHALL classify a Hex_Cell as valid only if the Hex_Cell Terrain_Type is grass
2. WHEN the Player selects a Unit_Producing_Building Card for placement, THE Placement_Validator SHALL classify a Hex_Cell as invalid if the Hex_Cell Terrain_Type is any value other than grass (food, trees, stone, iron, gold-vein, or mana-crystal)
3. WHEN the AI_Opponent attempts to place a Unit_Producing_Building Card, THE Placement_Validator SHALL apply the same grass-only Terrain_Restriction as applied to the Player

### Requirement 2: Resource Building Terrain Restriction

**User Story:** As a player, I want resource-gathering buildings to only be placed on terrain that matches the resources they harvest, so that building placement requires thoughtful positioning near appropriate resource nodes.

#### Acceptance Criteria

1. WHEN the Player selects a Resource_Building Card with a single harvest entry for placement, THE Placement_Validator SHALL classify a Hex_Cell as valid only if the Hex_Cell Terrain_Type yields the same Resource type as the Card harvest entry resource type, as defined by the TERRAIN_TO_RESOURCE mapping
2. WHEN the Player selects a Multi_Resource_Building Card for placement, THE Placement_Validator SHALL classify a Hex_Cell as valid if the Hex_Cell Terrain_Type yields a Resource type that matches at least one of the Card harvest entry resource types
3. WHEN the Player selects a Resource_Building Card for placement, THE Placement_Validator SHALL classify a Hex_Cell as invalid if the Hex_Cell Terrain_Type yields no Resource type (grass) or yields a Resource type not present in any of the Card harvest entries
4. WHEN the AI_Opponent attempts to place a Resource_Building Card, THE Placement_Validator SHALL apply the same harvest-entry-based Terrain_Restriction as applied to the Player

### Requirement 3: Placement Preview Filtering

**User Story:** As a player, I want the placement preview to only highlight valid cells based on terrain restrictions, so that I can immediately see where my buildings can go without trial-and-error.

#### Acceptance Criteria

1. WHEN the Player selects a Card for placement, THE Placement_Preview SHALL display only Hex_Cells that satisfy all placement rules including the Terrain_Restriction, the unoccupied rule, the enemy territory rule, the resource sufficiency rule, and the Large attribute fit rule
2. WHEN no Hex_Cells satisfy all placement rules for the selected Card, THE Placement_Preview SHALL display no highlighted cells
3. THE Placement_Preview SHALL NOT display a separate error message or indicator when a Hex_Cell is excluded due to Terrain_Restriction; the absence of the cell from the preview serves as the sole feedback

### Requirement 4: Core Validation Enforcement

**User Story:** As a player, I want terrain restrictions enforced at the core validation level, so that no building can be placed on invalid terrain regardless of how placement is triggered.

#### Acceptance Criteria

1. WHEN the playCard function receives a placement request for a Unit_Producing_Building on a Hex_Cell with Terrain_Type other than grass, THE Placement_Validator SHALL reject the placement with reason 'invalid_placement'
2. WHEN the playCard function receives a placement request for a Resource_Building on a Hex_Cell whose Terrain_Type does not yield a Resource type matching any of the Card harvest entry resource types, THE Placement_Validator SHALL reject the placement with reason 'invalid_placement'
3. THE Placement_Validator SHALL evaluate the Terrain_Restriction after verifying that the target Hex_Cell exists on the board and before evaluating other placement rules (occupied check, enemy territory check, Large fit check)
