# Requirements Document

## Introduction

A real-time deckbuilding card game played on a hexagonal battlefield with a tilted perspective. Players design custom cards, build decks, and battle an AI opponent by placing structures that harvest resources, produce units, and fight to destroy the enemy castle. The game features simultaneous real-time play rather than turn-based mechanics.

## Glossary

- **Main_Menu**: The top-level navigation screen providing access to Card Designer, Deck Builder, and Play Game modes
- **Card_Designer**: The interface where players create and edit custom cards defining buildings, structures, or units
- **Deck_Builder**: The interface where players assemble previously designed cards into playable decks
- **Hex_Board**: The hexagonal grid battlefield where gameplay takes place, rendered with a tilted perspective
- **Hex_Cell**: A single hexagonal tile on the Hex_Board that can contain resources, buildings, or units
- **Card**: A playable game element that defines what object to place on the Hex_Board and its properties, optionally modified by one or more Attributes
- **Attribute**: A modifier applied to a Card that alters the properties of the Building or Unit it creates, defined by a name, tag, cost modifier, and effect
- **Map**: A pre-designed hexagonal board layout defined in an external data file (maps.json); specifies board size and the Terrain_Type assigned to every Hex_Cell
- **Terrain_Type**: The terrain classification of a Hex_Cell that determines what Resource (if any) can be harvested from that cell; valid types are: grass, food, trees, stone, iron, gold-vein, and mana-crystal
- **Map_Data_File**: The external JSON file (maps.json) that stores one or more Map definitions, enabling board layouts to be configured without code changes
- **Castle**: The starting structure placed by each player; provides an initial resource pool and passively produces Resources throughout the game as defined by its Castle_Type; its destruction triggers a loss condition
- **Castle_Type**: A selectable archetype defined in an external castle types data file (castle-types.json); determines the Castle starting health, unit visual theme, available unit roster, passive deck bonus, card draw rate, initial starting resource pool, and passive resource production rates
- **Building**: A stationary structure placed on a Hex_Cell by playing a Card; harvests one or more Resource types simultaneously (each at an individually defined rate) or produces Units
- **Unit**: A mobile entity spawned by a Building that automatically moves toward and attacks enemy entities
- **Resource**: A collectible material harvested from Hex_Cells or produced by Buildings, used to play Cards. The six Resource types are: Food, Wood, Stone, Metal, Gold, and Mana
- **Player**: The human participant controlling the bottom side of the Hex_Board
- **AI_Opponent**: The computer-controlled adversary playing from the top side of the Hex_Board
- **Deck**: A collection of Cards assembled by the player for use during a game session
- **Combat_System**: The subsystem governing automatic fights between Units and between Units and Buildings
- **Game_Session**: A single match instance from game start through to a win or loss outcome

## Requirements

### Requirement 1: Main Menu Navigation

**User Story:** As a player, I want a main menu with clear navigation options, so that I can access the card designer, deck builder, or start a game.

#### Acceptance Criteria

1. WHEN the application launches, THE Main_Menu SHALL display three navigation options: Card Designer, Deck Builder, and Play Game within 2 seconds of launch completion
2. WHEN the player selects Card Designer, THE Main_Menu SHALL navigate to the Card_Designer interface within 1 second
3. WHEN the player selects Deck Builder, THE Main_Menu SHALL navigate to the Deck_Builder interface within 1 second
4. WHEN the player selects Play Game, THE Main_Menu SHALL navigate to a deck selection screen that displays all saved Decks and allows the player to choose one before starting a Game_Session
5. WHILE the player is in any sub-interface (Card_Designer, Deck_Builder, or Game_Session), THE system SHALL display a persistent back navigation option that returns the player to the Main_Menu
6. IF the player selects Play Game and no saved Decks exist, THEN THE Main_Menu SHALL display a message indicating that at least one Deck must be created before starting a game, and SHALL remain on the Main_Menu

### Requirement 2: Card Design System

**User Story:** As a player, I want to design custom cards with configurable properties, so that I can define unique buildings and units for my strategy.

#### Acceptance Criteria

1. WHEN the player opens the Card_Designer, THE Card_Designer SHALL display fields for card name (1 to 30 characters), card type (Building or Unit-producing Building), resource cost type selected from the fixed set (Food, Wood, Stone, Metal, Gold, or Mana), resource cost amount (integer from 1 to 99), and visual appearance selected from a predefined set of building icons
2. WHEN the player configures a Building card, THE Card_Designer SHALL allow specifying the resource harvest radius (1 to 5 Hex_Cells) and one or more resource harvest entries, where each entry defines a resource type selected from the fixed set (Food, Wood, Stone, Metal, Gold, or Mana) and an individual harvest rate (1 to 10 Resources per second), enabling a single Building to harvest multiple Resource types simultaneously at different rates
3. WHEN the player configures a Unit-producing Building card, THE Card_Designer SHALL allow specifying the unit spawn rate (1 to 10 seconds per Unit), unit health (1 to 500), unit attack damage (1 to 100 per combat tick), and unit movement speed (1 to 5 Hex_Cells per second)
4. WHEN the player saves a Card, THE Card_Designer SHALL persist the Card definition for use in the Deck_Builder
5. IF the player attempts to save a Card with missing required fields, THEN THE Card_Designer SHALL display a validation error identifying the missing fields, where required fields are: card name, card type, resource cost type, resource cost amount, visual appearance, and all type-specific properties
6. WHEN the player opens the Card_Designer, THE Card_Designer SHALL display a list of previously created Cards available for editing or deletion
7. IF the player attempts to delete a Card that is currently included in one or more Decks, THEN THE Card_Designer SHALL display a warning indicating which Decks contain the Card and require confirmation before proceeding with deletion
8. THE Card_Designer SHALL enforce unique card names across all saved Cards and display a validation error if the player attempts to save a Card with a name already in use
9. WHEN the player configures a Card, THE Card_Designer SHALL allow selecting zero or more Attributes from the attributes data file to apply to the Card, displaying each selected Attribute tag on the Card preview
10. WHEN one or more Attributes are applied to a Card, THE Card_Designer SHALL recalculate and display the modified resource cost amount by applying each Attribute cost modifier to the base cost in the order the Attributes were added

### Requirement 3: Deck Building System

**User Story:** As a player, I want to assemble my designed cards into a deck and choose a castle type, so that I can prepare a cohesive strategy before starting a game.

#### Acceptance Criteria

1. WHEN the player opens the Deck_Builder, THE Deck_Builder SHALL display all Cards created in the Card_Designer as available for selection
2. WHEN the player adds a Card to a Deck, THE Deck_Builder SHALL update the Deck contents and display the current card count
3. WHEN the player removes a Card from a Deck, THE Deck_Builder SHALL remove the Card and update the display
4. THE Deck_Builder SHALL enforce a minimum deck size of 10 Cards and a maximum deck size of 30 Cards
5. WHEN the player saves a Deck, THE Deck_Builder SHALL persist the Deck for selection during game start
6. IF the player attempts to save a Deck with fewer than 10 Cards, THEN THE Deck_Builder SHALL display an error indicating the minimum deck size requirement
7. WHEN the player opens the Deck_Builder, THE Deck_Builder SHALL display a list of previously saved Decks available for editing or deletion
8. WHEN the player creates or edits a Deck, THE Deck_Builder SHALL require the player to select exactly one Castle_Type from the available Castle_Type options before the Deck can be saved
9. WHEN a Castle_Type is selected in the Deck_Builder, THE Deck_Builder SHALL display the Castle_Type passive bonus, draw rate, starting health, unit theme, starting resource pool, and passive production rates as a summary panel
10. IF the player attempts to save a Deck without selecting a Castle_Type, THEN THE Deck_Builder SHALL display an error indicating that a Castle_Type selection is required

### Requirement 4: Hex Board Rendering

**User Story:** As a player, I want a hexagonal battlefield with a tilted perspective, so that I can clearly see the game state and feel immersed in the battle.

#### Acceptance Criteria

1. WHEN a Game_Session begins, THE Hex_Board SHALL render the hexagonal grid using the board size and Terrain_Type layout defined by the loaded Map, with a tilted perspective where the bottom edge is closer to the viewer than the top edge
2. THE Hex_Board SHALL visually distinguish between the Player territory (bottom half) and the AI_Opponent territory (top half) using a distinct background shade or color for each territory region
3. WHEN a Building is placed on a Hex_Cell, THE Hex_Board SHALL render the Building visually on that cell within 500 milliseconds of the placement event
4. WHEN a Unit occupies a Hex_Cell, THE Hex_Board SHALL render the Unit on that cell with its current facing direction, visually layered in front of any Building on the same or adjacent cell so that both remain visible
5. THE Hex_Board SHALL display a Terrain_Type indicator on each Hex_Cell according to the loaded Map data, rendering each Terrain_Type (grass, food, trees, stone, iron, gold-vein, mana-crystal) with a distinct icon and color, where grass cells are visually differentiated as empty and all other terrain types display their corresponding Resource icon
6. WHILE a Game_Session is active, THE Hex_Board SHALL update the visual state at a minimum of 30 frames per second
7. WHEN a Building or Unit is destroyed, THE Hex_Board SHALL remove the entity visual from its Hex_Cell within 500 milliseconds of the destruction event

### Requirement 5: Real-Time Gameplay

**User Story:** As a player, I want to play cards in real time without waiting for turns, so that the game feels fast-paced and strategic.

#### Acceptance Criteria

1. WHILE a Game_Session is active, THE Player SHALL be able to play Cards from the hand at any time provided sufficient Resources are available
2. WHILE a Game_Session is active, THE AI_Opponent SHALL play Cards independently and simultaneously with the Player
3. WHEN the Player plays a Card and placement is valid, THE Game_Session SHALL deduct the Card resource cost amount from the matching Resource type in the Player resource pool before placing the Building, completing both operations within a single game tick
4. WHEN a Card is played, THE Game_Session SHALL place the corresponding Building on the selected Hex_Cell within 500 milliseconds
5. IF the Player attempts to play a Card without sufficient Resources of the required type, THEN THE Game_Session SHALL reject the action without deducting Resources and display an insufficient resources indicator specifying the missing Resource type for at least 2 seconds
6. IF the Player attempts to place a Building on an occupied Hex_Cell, THEN THE Game_Session SHALL reject the placement without deducting Resources and display an invalid placement indicator
7. WHILE a Game_Session is active, THE Game_Session SHALL draw Cards from the Deck into the Player hand at the draw rate defined by the Player selected Castle_Type, up to a maximum hand size of 7 Cards
8. IF the Player hand is at maximum capacity when a draw is scheduled, THEN THE Game_Session SHALL skip the draw and wait until the next draw interval
9. IF the Deck contains no remaining Cards when a draw is scheduled, THEN THE Game_Session SHALL skip the draw and display a deck empty indicator to the Player
10. WHILE the Player has not yet played a first Card during a Game_Session, THE Game_Session SHALL keep the simulation loop paused: the game timer SHALL not advance, Resources SHALL not accumulate beyond starting Resources, card draw timers SHALL not advance, and the AI_Opponent SHALL not take actions; the simulation loop SHALL begin on the game tick immediately following the Player playing a Card for the first time

### Requirement 6: Resource System

**User Story:** As a player, I want buildings to harvest resources from surrounding hexes, so that I can accumulate resources to play more cards.

#### Acceptance Criteria

1. WHEN a Building with harvest capability is placed, THE Resource_System SHALL begin harvesting each configured Resource type from Hex_Cells within the Building harvest radius at the individual harvest rate defined for that Resource type, processing all configured resource entries simultaneously
2. WHILE a Building is active and undestroyed, THE Resource_System SHALL continuously add harvested Resources of each configured type to the owning player resource pool at the respective individual harvest rate
3. THE Resource_System SHALL maintain a separate resource counter for each of the six Resource types (Food, Wood, Stone, Metal, Gold, and Mana) per player
4. THE Resource_System SHALL prevent harvesting a given Resource type from Hex_Cells whose Terrain_Type does not yield that Resource type as defined by the loaded Map; each resource entry in a Building configuration only harvests from cells whose Terrain_Type provides the matching Resource type within the harvest radius (food yields Food, trees yields Wood, stone yields Stone, iron yields Metal, gold-vein yields Gold, mana-crystal yields Mana, grass yields no Resource)
5. WHEN multiple Buildings harvest the same Resource type from the same Hex_Cell, THE Resource_System SHALL split the harvest of that Resource type proportionally between the Buildings competing for that cell
6. WHEN a Game_Session begins, THE Resource_System SHALL grant each player an initial starting resource pool as defined by the selected Castle_Type, which includes Gold and additional Resources to enable early-game card plays
7. WHILE a Game_Session is active, THE Resource_System SHALL continuously add Resources to each player resource pool at the passive production rates defined by the owning player selected Castle_Type (which may include any combination of Resource types), independent of any Buildings on the board

### Requirement 7: Building and Structure System

**User Story:** As a player, I want my cards to create buildings on the battlefield that produce resources or spawn units, so that I can build up my forces.

#### Acceptance Criteria

1. WHEN a Building Card is played, THE Game_Session SHALL create a Building entity on the target Hex_Cell with health, harvest radius, harvest resource entries (each specifying a Resource type and individual harvest rate), and production properties as defined by the Card
2. WHILE a Unit-producing Building has health greater than zero, THE Building SHALL spawn Units on an adjacent unoccupied Hex_Cell at the interval defined by the Card, selecting the adjacent cell closest to the nearest enemy entity
3. IF a player attempts to place a Building on a Hex_Cell that already contains a Building or Castle, or on a Hex_Cell within enemy territory, THEN THE Game_Session SHALL reject the placement
4. WHEN a Building health reaches zero, THE Game_Session SHALL destroy the Building, remove the entity from the Hex_Board, and cancel any in-progress unit spawn for that Building
5. WHILE a Building has health greater than zero, THE Hex_Board SHALL display the Building health bar above the Building visual
6. THE Building SHALL only be placed on Hex_Cells within the owning player territory or on Hex_Cells that are not within either player territory

### Requirement 8: Unit System

**User Story:** As a player, I want units to automatically move toward and engage enemies, so that I can focus on strategy and card placement.

#### Acceptance Criteria

1. WHEN a Unit is spawned by a Building, THE Unit SHALL automatically pathfind toward the nearest enemy entity (Unit or Building) using hex-based movement, selecting the enemy with the shortest path distance in Hex_Cells, and if multiple enemies are equidistant, prioritizing enemy Buildings over enemy Units
2. WHILE a Unit is moving, THE Unit SHALL traverse Hex_Cells at the movement speed defined by the spawning Card, measured in Hex_Cells per second (within a range of 0.5 to 5.0 Hex_Cells per second)
3. WHEN a Unit reaches a Hex_Cell adjacent (sharing a hex edge) to an enemy entity, THE Unit SHALL stop moving and begin attacking that entity
4. WHEN a Unit health reaches zero, THE Game_Session SHALL destroy the Unit and remove the entity from the Hex_Board
5. IF no enemy entities have a traversable path from the Unit current position, THEN THE Unit SHALL pathfind toward the enemy Castle
6. WHILE a Unit is active, THE Hex_Board SHALL display the Unit health bar above the Unit visual, showing current health as a proportion of maximum health
7. WHEN a Unit current target is destroyed or no longer exists, THE Unit SHALL select a new target within 0.5 seconds by re-evaluating the nearest enemy entity using the same targeting rules as initial spawn targeting

### Requirement 9: Combat System

**User Story:** As a player, I want units to automatically fight enemy units and buildings, so that combat resolves without manual intervention.

#### Acceptance Criteria

1. WHEN a Unit occupies a Hex_Cell directly neighboring an enemy Unit (within 1 hex distance), THE Combat_System SHALL apply the attack damage value of both Units to each other simultaneously at each combat tick
2. WHEN a Unit occupies a Hex_Cell directly neighboring an enemy Building (within 1 hex distance), THE Combat_System SHALL apply the Unit attack damage value to the Building at each combat tick, with the Building dealing no damage in return
3. THE Combat_System SHALL process combat ticks at a fixed interval of 0.5 seconds (the simulation tick rate)
4. WHEN a combat tick results in an entity reaching zero or fewer health points, THE Combat_System SHALL trigger destruction of that entity before the next combat tick is processed
5. WHILE a Unit is engaged in combat, THE Unit SHALL not move until the engaged enemy entity is destroyed or moves out of adjacency (no longer within 1 hex distance)
6. WHEN multiple Units are adjacent to the same enemy entity, THE Combat_System SHALL apply damage from each adjacent Unit independently during the same combat tick
7. WHEN a Unit adjacent to multiple enemy entities enters combat, THE Combat_System SHALL engage the nearest enemy Unit first; if no enemy Unit is adjacent, the Unit SHALL engage the nearest enemy Building
8. WHEN a Unit engaged enemy is destroyed and other enemy entities remain adjacent, THE Combat_System SHALL immediately re-engage the next enemy target according to the target selection priority without requiring the Unit to move

### Requirement 10: Win Condition

**User Story:** As a player, I want a clear win/loss condition based on castle destruction, so that games have a definitive outcome.

#### Acceptance Criteria

1. WHEN a Game_Session begins, THE Game_Session SHALL automatically place the Player Castle at the center of the bottom row (axial coordinate q=0, r=6) and the AI_Opponent Castle at the center of the top row (axial coordinate q=0, r=-6), without requiring player interaction for castle placement
2. WHEN a Castle health reaches zero, THE Game_Session SHALL immediately end the game and declare the opposing player as the winner
3. WHEN the game ends, THE Game_Session SHALL display a victory or defeat screen showing the match outcome (Victory, Defeat, or Draw) and a results table comparing both players with the following statistics: buildings produced (total buildings placed during the match), units produced (total units spawned during the match), total damage dealt (sum of all attack damage applied to enemy entities), and game length (elapsed time displayed as minutes and seconds)
4. THE results table on the victory or defeat screen SHALL display each statistic as a row with the Player value on the left, the statistic label in the center, and the AI_Opponent value on the right
5. THE victory or defeat screen SHALL highlight the winner row header or display a distinct indicator next to the winning player column
6. THE Castle SHALL have a starting health value determined by the owning player selected Castle_Type
7. THE Castle SHALL be targetable by enemy Units using the same combat rules as other Buildings
8. IF both Castles reach zero health during the same combat tick, THEN THE Game_Session SHALL declare the match a draw

### Requirement 11: AI Opponent

**User Story:** As a player, I want to play against an AI opponent that makes strategic decisions, so that I can enjoy the game in single-player mode.

#### Acceptance Criteria

1. WHEN a Game_Session begins, THE AI_Opponent SHALL select one Deck from a pool of at least 3 pre-built Decks; the AI_Opponent Castle is automatically placed at the center of the top row (axial coordinate q=0, r=-6)
2. WHILE a Game_Session is active, THE AI_Opponent SHALL evaluate available Cards and Resources to decide card placement at a decision interval between 3 and 5 seconds
3. WHILE the AI_Opponent resource pool is below 50 percent of the cost of the most expensive Card in its Deck, THE AI_Opponent SHALL prioritize placing resource-generating Buildings over Unit-producing Buildings
4. WHEN the AI_Opponent resource pool reaches or exceeds 50 percent of the cost of the most expensive Card in its Deck, THE AI_Opponent SHALL transition to prioritizing Unit-producing Buildings
5. WHEN the AI_Opponent places a resource-generating Building, THE AI_Opponent SHALL select a Hex_Cell that places at least 2 harvestable Resource nodes within the Building harvest radius
6. IF the AI_Opponent Castle health drops below 30 percent, THEN THE AI_Opponent SHALL prioritize placing Unit-producing Buildings within 2 Hex_Cells of the Castle
7. THE AI_Opponent SHALL operate within the same rules and constraints as the Player, with no access to the Player hand contents or undrawn Deck order

### Requirement 12: Card Attribute System

**User Story:** As a player, I want to apply attributes to my cards that modify building and unit properties, so that I can further customize my strategy by creating variations of cards with different strengths and trade-offs.

#### Acceptance Criteria

1. THE Game_Session SHALL load Attribute definitions from an attributes data file, where each Attribute defines a name (display name, 1 to 30 characters), a tag (short identifier, 1 to 10 characters, displayed on the Card in-game), a cost modifier (a multiplier or additive value applied to the Card base resource cost amount), and one or more effects specifying which properties are modified and by how much
2. WHEN an Attribute is applied to a Card, THE Game_Session SHALL modify the properties of the Building or Unit created by that Card according to the Attribute effect definitions
3. WHEN multiple Attributes are applied to a single Card, THE Game_Session SHALL apply all Attribute effects cumulatively to the resulting Building or Unit properties
4. THE attributes data file SHALL define at minimum the following Attributes:
   - Large: cost modifier of 1.5x multiplier, increases Building health by 50 percent, increases map size to occupy multiple adjacent Hex_Cells (2 to 3 cells)
   - Small: cost modifier of 0.7x multiplier, decreases Building health by 30 percent, decreases map size to occupy a single Hex_Cell with reduced visual footprint
   - Fast: cost modifier of 1.3x multiplier, increases Unit movement speed by 50 percent
   - Armored: cost modifier of 2.0x multiplier, increases Building or Unit health by 100 percent
   - Efficient: cost modifier of 1.4x multiplier, increases Building harvest rate by 50 percent
5. WHEN a Card with the Large Attribute is played, THE Game_Session SHALL place the Building across multiple adjacent Hex_Cells (2 to 3 cells) instead of a single Hex_Cell, and all occupied cells SHALL be treated as a single Building entity for targeting and destruction purposes
6. IF a Card with the Large Attribute cannot fit on the selected Hex_Cell due to adjacent cells being occupied or out of bounds, THEN THE Game_Session SHALL reject the placement and display an invalid placement indicator
7. WHEN a Card with Attributes is displayed in the Player hand or Deck_Builder, THE Card SHALL display each applied Attribute tag visually on the Card surface and show the modified resource cost amount reflecting all applied cost modifiers
8. IF an Attribute effect would reduce a property below zero (such as health), THEN THE Game_Session SHALL clamp the property value to a minimum of 1


### Requirement 13: Castle Type System

**User Story:** As a player, I want to choose a castle type that defines my unit theme, available units, passive bonuses, draw rate, castle health, starting resources, and passive resource production, so that I can adopt a playstyle that matches my strategic preference.

#### Acceptance Criteria

1. THE Game_Session SHALL load Castle_Type definitions from a castle types data file, where each Castle_Type defines a name, starting health, unit visual theme, starting resource pool, passive resource production rates, passive deck bonus (target, property, and modifier), and card draw rate
2. THE castle types data file SHALL define at minimum three Castle_Type options: Wizard Tower, Knight's Cathedral, and Orc Den
3. WHEN a Game_Session begins, THE Game_Session SHALL apply the selected Castle_Type starting health to the Player Castle entity
4. WHILE a Game_Session is active, THE Game_Session SHALL apply the Castle_Type passive bonus to ALL Cards in the owning player Deck, modifying the corresponding property of Buildings and Units created from those Cards
5. WHEN a Unit is spawned during a Game_Session, THE Unit SHALL use the visual theme associated with the owning player selected Castle_Type
6. THE castle types data file SHALL define the Wizard Tower Castle_Type with the following properties: starting health of 800, mana-themed visual style for Units, a passive bonus of +25 percent harvest rate to all Buildings, a card draw rate of 1 Card every 12 seconds, a starting resource pool of 11 Gold and 6 Mana, and passive production rates of 1 Food per second, 1 Wood per second, 1 Stone per second, 1 Mana per second, and 1 Gold per second
7. THE castle types data file SHALL define the Knight's Cathedral Castle_Type with the following properties: starting health of 1200, holy and armor-themed visual style for Units, a passive bonus of +25 percent health to all Units, a card draw rate of 1 Card every 10 seconds, a starting resource pool of 10 Gold and 5 Stone, and passive production rates of 2 Food per second, 1 Wood per second, and 2 Stone per second
8. THE castle types data file SHALL define the Orc Den Castle_Type with the following properties: starting health of 700, savage-themed visual style for Units, a passive bonus of +25 percent attack damage to all Units, a card draw rate of 1 Card every 7 seconds, a starting resource pool of 15 Gold and 5 Food, and passive production rates of 2 Food per second, 2 Wood per second, and 1 Stone per second
9. WHEN the Castle_Type passive bonus is applied to a Card, THE Game_Session SHALL calculate the final property value by applying the bonus additively to the base Card property value before any Attribute modifiers are applied
10. THE AI_Opponent SHALL select a Castle_Type from the available options when choosing a Deck at the start of a Game_Session, with each pre-built AI Deck having a pre-assigned Castle_Type
11. WHEN a Castle is destroyed, THE Resource_System SHALL immediately cease the passive resource production associated with that Castle for the owning player


### Requirement 14: Map Data System

**User Story:** As a player, I want the game to load hex map layouts from an external data file, so that maps are easily configurable and multiple battlefield layouts can be offered without code changes.

#### Acceptance Criteria

1. THE Game_Session SHALL load Map definitions from an external Map_Data_File (maps.json), where each Map defines a unique name (1 to 50 characters), board size (integer between 7 and 19 cells along each axis), and a Terrain_Type assignment for every Hex_Cell on the board
2. THE Map_Data_File SHALL define each Hex_Cell terrain using one of the seven valid Terrain_Type values: grass, food, trees, stone, iron, gold-vein, or mana-crystal
3. THE Map_Data_File SHALL map Terrain_Type values to Resource types as follows: food yields Food, trees yields Wood, stone yields Stone, iron yields Metal, gold-vein yields Gold, mana-crystal yields Mana, and grass yields no harvestable Resource
4. WHEN a Game_Session begins, THE Game_Session SHALL load the selected Map from the Map_Data_File and initialize the Hex_Board with the board size and Terrain_Type layout defined in that Map
5. THE Map_Data_File SHALL support defining multiple Map entries, allowing different battlefield layouts to be available for selection
6. WHEN the player selects Play Game and chooses a Deck, THE Game_Session SHALL present a map selection screen displaying all available Maps by name before starting the Game_Session
7. IF the Map_Data_File is missing or contains no valid Map definitions, THEN THE Game_Session SHALL fall back to a default procedurally generated board layout with random Terrain_Type distribution and log a warning
8. IF a Map definition contains an invalid Terrain_Type value or is missing terrain assignments for any Hex_Cell, THEN THE Game_Session SHALL reject that Map definition and exclude it from the available maps list
9. THE Map_Data_File SHALL define at minimum one Map entry suitable for gameplay, with a balanced distribution of Terrain_Types across both Player and AI_Opponent territories
