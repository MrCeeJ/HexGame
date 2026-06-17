# Design Document: Hex Deckbuilder Game

## Overview

A real-time hex-based deckbuilder card game built with TypeScript and PixiJS. Players design custom cards, build decks, choose a castle type, and battle an AI opponent on a tilted hexagonal grid. The game uses a component-based architecture with a central game loop processing simultaneous actions from both the player and AI at fixed tick intervals.

The system is organized as a single-page web application with distinct scene states (Main Menu, Card Designer, Deck Builder, Deck Selection, Map Selection, Game Session, Victory Screen). The game session uses a fixed-timestep loop for deterministic simulation with PixiJS v8 (ESM-only, imported directly from `'pixi.js'`) providing hardware-accelerated 2D rendering of the hex board with pointy-top hexagons and tilted perspective projection.

### Key Design Decisions

1. **ECS-lite architecture**: Game entities (buildings, units, castles) are plain data objects managed by systems (combat, movement, resource). This keeps logic testable and decoupled from rendering.
2. **Fixed-timestep simulation**: The game loop runs at a 0.5-second (500ms) simulation tick, with a separate render loop at 60fps for smooth visuals and interpolation.
3. **Data-driven attributes**: Card attributes and castle types are loaded from JSON configuration files, making the game easily extensible without code changes.
4. **Scene-based navigation**: Each major UI mode is a discrete scene managed by a scene manager, ensuring clean state transitions and memory management.
5. **PixiJS v8 ESM-only**: The game uses PixiJS v8.6.6 which is ESM-only. There is no global `window.PIXI` namespace. All PixiJS classes (`Container`, `Graphics`, `Text`, `Application`) are imported directly from `'pixi.js'`. The v8 API uses `.poly()`, `.rect()`, `.roundRect()`, `.fill({ color })`, `.stroke({ color, width })`, `new Text({ text, style })`, `container.eventMode = 'static'`, `container.cursor = 'pointer'`.
6. **Pointy-top hex layout with perspective projection**: The board uses pointy-top hexagons so rows are horizontal. Rendering applies a per-row scale (top=0.7, bottom=1.0) with each row centered on screen, creating a tilted perspective effect.
7. **Rectangular hex grid**: The board is a 15×13 rectangular grid (q: -7 to 7, r: -6 to 6 = 195 cells) instead of a diamond shape. The map validator accepts rectangular boards.
8. **App reference via window global**: The PixiJS Application instance is stored at `(window as any).__PIXI_APP__` and accessed by all scenes for adding/removing containers from `app.stage`.
9. **Example data seeding**: On first launch, `storageService.seedExampleData()` fetches `example-cards.json` (18 cards) and `example-decks.json` (3 decks) from `/data/` and populates localStorage, giving new players immediate content to work with.

## Architecture

### High-Level System Diagram

```mermaid
graph TB
    subgraph Application
        SM[Scene Manager]
        GL[Game Loop]
        R[PixiJS Renderer]
    end

    subgraph Scenes
        MM[Main Menu Scene]
        CD[Card Designer Scene]
        DB[Deck Builder Scene]
        DS2[Deck Selection Scene]
        MS[Map Selection Scene]
        GS[Game Session Scene]
        VS[Victory Scene]
    end

    subgraph Game Systems
        RS[Resource System]
        BS[Building System]
        US[Unit System]
        CS[Combat System]
        PS[Pathfinding System]
        AI[AI Decision System]
        DS[Draw System]
    end

    subgraph Data Layer
        ST[Storage Service]
        CF[Config Loader]
        SS[Game State Store]
    end

    SM --> MM
    SM --> CD
    SM --> DB
    SM --> DS2
    SM --> MS
    SM --> GS
    SM --> VS
    GS --> GL
    GL --> RS
    GL --> BS
    GL --> US
    GL --> CS
    GL --> PS
    GL --> AI
    GL --> DS
    GL --> R
    CD --> ST
    DB --> ST
    CF --> SS
```

### Scene Lifecycle

```mermaid
stateDiagram-v2
    [*] --> MainMenu
    MainMenu --> CardDesigner: Select Card Designer
    MainMenu --> DeckBuilder: Select Deck Builder
    MainMenu --> DeckSelection: Select Play Game
    DeckSelection --> MapSelection: Choose Deck
    DeckSelection --> MainMenu: No Decks Exist
    MapSelection --> GameSession: Choose Map
    MapSelection --> DeckSelection: Back
    CardDesigner --> MainMenu: Back
    DeckBuilder --> MainMenu: Back
    GameSession --> VictoryScreen: Castle Destroyed (with MatchStatistics)
    VictoryScreen --> MainMenu: Continue

    state GameSession {
        [*] --> WaitingForFirstCard: Auto-place castles
        WaitingForFirstCard --> Active: Player plays first card
        Active --> [*]: Castle destroyed
    }
```

### Scene Rendering Pattern

Each scene follows a consistent PixiJS container lifecycle:

- **`container: Container | null`** — Each scene holds a reference to its root PixiJS Container.
- **`enter()`** — Calls `createUI()` which instantiates PixiJS display objects (Graphics, Text, etc.) and calls `app.stage.addChild(container)` to attach to the render tree.
- **`exit()`** — Calls `destroyUI()` which calls `container.destroy({ children: true })` to clean up all GPU resources and remove from stage.

The `app` reference is obtained from `(window as any).__PIXI_APP__`.

### Deck Selection Scene

When the player selects "Play Game" from the main menu, the Deck Selection Scene displays all saved decks as selectable items. Each deck entry shows the deck name and castle type. If no saved decks exist, a message is displayed indicating the player must create a deck first, and navigation stays on the main menu (Requirement 1.6). Selecting a deck advances to the Map Selection Scene.

### Map Selection Scene

After choosing a deck, the Map Selection Scene displays all available maps loaded from `maps.json` by name. Each map entry is a clickable option. Selecting a map initializes and starts the Game Session with the chosen deck and map. A back button returns the player to the Deck Selection Scene. If no valid maps are available (missing or invalid `maps.json`), the system falls back to a procedurally generated board (Requirement 14.7).

### Game Session UI Overlay

The game session scene maintains a `uiContainer` (separate from the board container) that renders HUD elements:

- **"Play a card to begin!" prompt** — Text prompt displayed during the `waiting-for-first-card` phase, informing the player that playing their first card will start the simulation.
- **Resource counters** — Displayed at the top of the screen showing all 6 resource types with color-coded labels.
- **Card hand display** — Rendered at the bottom of the screen as clickable card sprites showing name, cost, and type icon. Cards use `eventMode = 'static'` and `cursor = 'pointer'` for interaction.
- **Error messages** — Displayed when a placement fails (e.g., "Insufficient Gold", "Invalid placement").
- **Deck count indicator** — Shows remaining cards in the draw pile.

### Game Loop Architecture

The game session operates two loops:

1. **Simulation Loop** (fixed 0.5-second tick): Processes combat, resource harvesting, unit spawning, AI decisions, and card draws. Deterministic and order-independent within a tick. **Paused while status is `'waiting-for-first-card'`** — the timer does not advance, resources do not accumulate, AI does not act, and cards are not drawn. Begins on the tick immediately following the player's first successful card play.
2. **Render Loop** (requestAnimationFrame, ~60fps): Interpolates unit positions between ticks, renders the hex board, updates health bars, and handles UI input. Runs in all states (including `'waiting-for-first-card'`) so the player can see the board, their hand, and interact with placement.

### Victory Scene (Results Table)

When a game ends (castle destroyed or draw), the game session transitions to the Victory Scene, passing the final `MatchStatistics` and game outcome. The Victory Scene displays a results table comparing both players.

**Layout:**

```
┌────────────────────────────────────────────┐
│              VICTORY! / DEFEAT! / DRAW!     │  ← Title (green/red/yellow)
│                                            │
│  ★ Player        vs           AI           │  ← Winner indicator (★) on winning side
│  ─────────────────────────────────────────  │
│                                            │
│     3       Buildings Produced       5     │  ← Player value | Label | AI value
│    12       Units Produced           8     │
│  1450       Total Damage Dealt    1120     │
│  04:32      Game Length           04:32    │  ← mm:ss format
│                                            │
│              [ Continue ]                   │  ← Returns to main menu
└────────────────────────────────────────────┘
```

**Table structure:**
- Each row displays: Player value (left-aligned), statistic label (centered), AI value (right-aligned)
- Statistics shown: Buildings Produced, Units Produced, Total Damage Dealt, Game Length (minutes:seconds)
- A visual indicator (star icon, highlight, or color accent) marks the winning player's column header
- For a draw, no winner indicator is shown

**Data flow:**
1. Game systems (BuildingSystem, CombatSystem, card-play logic) increment counters in `GameState.matchStatistics` during gameplay
2. WinConditionSystem detects game end → sets `status: 'ended'` and `winner`
3. GameSessionScene reads final `matchStatistics` and `elapsedTime` from GameState
4. GameSessionScene calls `victoryScene.setResult(...)` with the complete result data
5. SceneManager transitions to VictoryScene which renders the results table

```mermaid
sequenceDiagram
    participant RL as Render Loop (60fps)
    participant SL as Simulation Loop (0.5s tick)
    participant GS as Game State

    loop Every frame
        RL->>GS: Read state + interpolation factor
        RL->>RL: Render hex board, entities, UI
        RL->>RL: Process player input
    end

    loop Every 0.5 seconds
        SL->>GS: Resource System: harvest resources + castle passive production
        SL->>GS: Building System: spawn units
        SL->>GS: Draw System: draw cards
        SL->>GS: AI System: make decisions
        SL->>GS: Pathfinding System: update paths
        SL->>GS: Combat System: apply damage
        SL->>GS: Destruction: remove dead entities
        SL->>GS: Win Condition: check castles
    end
```

## Components and Interfaces

### Core Interfaces

```typescript
// === Terrain & Map System ===

type TerrainType = 'grass' | 'food' | 'trees' | 'stone' | 'iron' | 'gold-vein' | 'mana-crystal';

interface MapDefinition {
  id: string;
  name: string;       // 1-50 characters
  size: number;       // columns along q-axis (e.g. 15); rows derived from cell data
  cells: { coord: HexCoord; terrain: TerrainType }[];
}

const TERRAIN_TO_RESOURCE: Record<TerrainType, ResourceType | null> = {
  'grass': null,
  'food': 'Food',
  'trees': 'Wood',
  'stone': 'Stone',
  'iron': 'Metal',
  'gold-vein': 'Gold',
  'mana-crystal': 'Mana',
};

// === Entity Types ===

interface HexCoord {
  q: number; // axial column
  r: number; // axial row
}

interface Entity {
  id: string;
  owner: PlayerId;
  position: HexCoord;
  health: number;
  maxHealth: number;
}

interface Building extends Entity {
  cardId: string;
  type: 'resource' | 'unit-producing';
  harvestRadius: number;
  harvestEntries: { resourceType: ResourceType; harvestRate: number }[]; // multiple resource types at different rates
  spawnRate: number; // seconds per unit (0 if resource-only)
  spawnTimer: number; // time accumulated toward next spawn
  occupiedCells: HexCoord[]; // multi-cell for Large attribute
  attributes: AttributeTag[];
}

interface Unit extends Entity {
  buildingId: string; // spawned from
  attackDamage: number;
  movementSpeed: number; // hex cells per second
  targetId: string | null;
  path: HexCoord[];
  movementProgress: number; // 0-1 between current and next hex
  state: 'moving' | 'attacking' | 'idle';
  castleType: CastleTypeName; // for visual theme
  attributes: AttributeTag[];
}

interface Castle extends Entity {
  castleType: CastleTypeName;
}

// === Resource System ===

type ResourceType = 'Food' | 'Wood' | 'Stone' | 'Metal' | 'Gold' | 'Mana';

interface ResourcePool {
  Food: number;
  Wood: number;
  Stone: number;
  Metal: number;
  Gold: number;
  Mana: number;
}

// === Card System ===

interface CardDefinition {
  id: string;
  name: string;
  type: 'building' | 'unit-producing';
  costType: ResourceType;
  costAmount: number;
  visualAppearance: string;
  // Building properties
  harvestRadius: number;
  harvestEntries: { resourceType: ResourceType; harvestRate: number }[]; // multiple resource types at different rates
  // Unit properties (only for unit-producing)
  unitSpawnRate: number;
  unitHealth: number;
  unitAttackDamage: number;
  unitMovementSpeed: number;
  // Attributes applied
  attributes: AttributeTag[];
}

interface DeckDefinition {
  id: string;
  name: string;
  cardIds: string[];
  castleType: CastleTypeName;
}

// === Attribute System ===

type AttributeTag = string; // e.g., 'Large', 'Fast', 'Armored'

interface AttributeDefinition {
  name: string;
  tag: AttributeTag;
  costModifier: { type: 'multiplier' | 'additive'; value: number };
  effects: AttributeEffect[];
}

interface AttributeEffect {
  target: 'building' | 'unit' | 'both';
  property: string; // e.g., 'health', 'movementSpeed', 'harvestRate'
  modifier: { type: 'multiplier' | 'additive'; value: number };
}

// === Castle Types ===

type CastleTypeName = 'Wizard Tower' | "Knight's Cathedral" | 'Orc Den';

interface CastleTypeDefinition {
  name: CastleTypeName;
  startingHealth: number;
  unitTheme: string;
  startingResources: Partial<ResourcePool>; // initial resources granted at game start
  passiveProduction: Partial<ResourcePool>; // resources per second while castle alive
  passiveBonus: {
    target: 'buildings' | 'units';
    property: string;
    modifier: { type: 'multiplier'; value: number };
  };
  drawRate: number; // seconds between card draws
}

// === Match Statistics ===

interface PlayerMatchStatistics {
  buildingsProduced: number;  // total buildings placed during the match
  unitsProduced: number;      // total units spawned during the match
  totalDamageDealt: number;   // sum of all attack damage applied to enemy entities
}

interface MatchStatistics {
  player: PlayerMatchStatistics;
  ai: PlayerMatchStatistics;
}

// === Game State ===

type PlayerId = 'player' | 'ai';

interface PlayerState {
  id: PlayerId;
  resources: ResourcePool;
  hand: CardDefinition[];
  deck: CardDefinition[]; // remaining draw pile
  castle: Castle;
  castleType: CastleTypeDefinition;
  drawTimer: number;
  passiveProductionActive: boolean; // true while castle alive; false after destruction
}

interface GameState {
  board: HexBoard;
  players: Record<PlayerId, PlayerState>;
  buildings: Building[];
  units: Unit[];
  tickCount: number;
  elapsedTime: number;
  status: 'waiting-for-first-card' | 'active' | 'ended';
  winner: PlayerId | 'draw' | null;
  matchStatistics: MatchStatistics; // tracks per-player stats for the results table
}

interface HexBoard {
  mapId: string; // id of the MapDefinition used to initialize this board
  size: number; // columns along q-axis, from MapDefinition
  cells: Map<string, HexCell>; // key = "q,r", initialized from MapDefinition cells
  playerTerritory: Set<string>; // hex coord keys
  aiTerritory: Set<string>;
}

interface HexCell {
  coord: HexCoord;
  terrain: TerrainType;                // determines what resource can be harvested
  resource: ResourceType | null;       // derived from terrain via TERRAIN_TO_RESOURCE
  resourceAmount: number;
  entityId: string | null; // building or castle occupying this cell
}
```

### System Interfaces

```typescript
// === Scene Manager ===

interface SceneManager {
  switchTo(scene: SceneName): void;
  getCurrentScene(): Scene;
}

interface Scene {
  enter(): void;
  exit(): void;
  update(dt: number): void;
  render(): void;
}

// === Game Systems (called each tick) ===

interface GameSystem {
  update(state: GameState, tickDelta: number): GameState;
}

// ResourceSystem: harvests resources from cells within building radii based on cell terrain type (using TERRAIN_TO_RESOURCE mapping); applies castle passive production (Food, Wood, Stone per tick while castle alive)
// BuildingSystem: advances spawn timers and creates units; increments matchStatistics[owner].unitsProduced on each successful spawn
// DrawSystem: advances draw timers and draws cards into hands
// PathfindingSystem: calculates/updates unit paths using A* on hex grid
// MovementSystem: advances unit positions along paths (sub-tick interpolation)
// CombatSystem: applies damage between adjacent enemy entities; increments matchStatistics[attacker.owner].totalDamageDealt by the damage amount applied each combat tick
// AISystem: evaluates and executes AI decisions
// WinConditionSystem: checks castle health and triggers end state

// === Match Statistics Tracking ===
// Statistics are accumulated during gameplay by the responsible systems:
//   - buildingsProduced: incremented by card-play logic when a Building entity is successfully placed (both player and AI placements)
//   - unitsProduced: incremented by BuildingSystem when a Unit is successfully spawned
//   - totalDamageDealt: incremented by CombatSystem each time a Unit applies attack damage to an enemy entity
// At game end, matchStatistics is passed to the VictoryScene for display in the results table.

// === Game Session Initialization ===

// initializeGameSession(deck, castleType, map, aiDeck, aiCastleType):
//   1. Loads map and initializes HexBoard with terrain cells
//   2. Auto-places Player Castle at (q=0, r=6) — center of bottom row
//   3. Auto-places AI Castle at (q=0, r=-6) — center of top row
//   4. Initializes player resource pools from Castle_Type starting resources
//   5. Shuffles decks and deals initial hands
//   6. Initializes matchStatistics with zeroed counters for both players
//   7. Sets GameState.status to 'waiting-for-first-card'
//   8. Returns fully initialized GameState (simulation loop paused until first card play)

// === Victory Scene ===

interface GameResult {
  winner: PlayerId | 'draw';
  elapsedTime: number;        // total game time in seconds
  matchStatistics: MatchStatistics; // per-player statistics for the results table
}

// === Storage Service ===

interface StorageService {
  saveCard(card: CardDefinition): void;
  loadCards(): CardDefinition[];
  deleteCard(id: string): void;
  saveDeck(deck: DeckDefinition): void;
  loadDecks(): DeckDefinition[];
  deleteDeck(id: string): void;
  exportCards(): string;            // Returns JSON string of all cards
  exportDecks(): string;            // Returns JSON string of all decks
  importCards(json: string): void;  // Replaces card store from JSON
  importDecks(json: string): void;  // Replaces deck store from JSON
  seedExampleData(): Promise<void>; // Fetches example-cards.json & example-decks.json on first launch
}

// === Config Loader ===

interface ConfigLoader {
  loadAttributes(): AttributeDefinition[];
  loadCastleTypes(): CastleTypeDefinition[];
  loadAIDecks(): DeckDefinition[];
  loadMaps(): MapDefinition[];
}
```

### Hex Board Rendering

```typescript
// === Hex Rendering with Pointy-Top Perspective Projection ===

interface HexRendererConfig {
  baseHexSize: number;   // Default: 26
  yScale: number;        // Default: 0.65 — vertical compression for tilt effect
  topScale: number;      // Default: 0.7 — scale for topmost row
  bottomScale: number;   // Default: 1.0 — scale for bottommost row
  offsetX: number;       // Default: 0 (overridden to window.innerWidth / 2 at runtime)
  offsetY: number;       // Default: 350
  boardSize: number;     // Default: 15 (columns)
}

interface HexRenderer {
  // Converts axial hex coord to screen pixel position with perspective tilt
  hexToScreen(coord: HexCoord): { x: number; y: number };
  // Converts screen pixel to nearest hex coord (for click detection)
  screenToHex(x: number, y: number): HexCoord;
  // Renders the full board state
  renderBoard(board: HexBoard, entities: Entity[]): void;
  // Highlight valid placement cells
  showPlacementPreview(cells: HexCoord[], valid: boolean): void;
}

// === Pointy-Top Hex Layout ===
// The board uses pointy-top hexagons so that cells at the same r value
// form horizontal rows (flat top and bottom edges):
//
// Hex center from axial coords (logical, before perspective):
//   x = size * (sqrt(3) * q + sqrt(3)/2 * r)
//   y = size * (3/2 * r)
//
// Hexagon vertices (pointy-top, 30° offset):
//   angle = (PI/3) * i + PI/6   for i in 0..5
//   vertex_x = center_x + size * cos(angle)
//   vertex_y = center_y + size * sin(angle)

// === Perspective Projection (centered rows) ===
// Each row is rendered with a scale that increases from top to bottom:
//   rowScale = lerp(topScale, bottomScale, normalizedY)
//     where topScale=0.7, bottomScale=1.0
//
// Screen position for a hex at (q, r):
//   colSpacing = sqrt(3) * baseHexSize
//   halfStagger = (r % 2 !== 0) ? colSpacing / 2 : 0
//   flatY = r * (3/2 * baseHexSize)
//   scale = lerp(topScale, bottomScale, normalizedRowPosition)
//   screenX = (q * colSpacing + halfStagger) * scale + offsetX
//   screenY = flatY * yScale * scale + offsetY
//   offsetX = window.innerWidth / 2  (centers each row horizontally)

// === Rectangular Board Layout ===
// The board is a 15×13 rectangular grid:
//   q ranges from -7 to +7 (15 columns)
//   r ranges from -6 to +6 (13 rows)
//   Total: 195 cells
// This replaces the earlier diamond-shaped layout.

// === Hex Interaction ===
// The hex container uses:
//   container.eventMode = 'static'
//   container.hitArea = { contains: () => true }  // full-stage hit detection
//   container.on('pointerdown', handler)
// The handler converts screen coords to hex via screenToHex() inverse projection.
```

## Data Models

### Persistence (localStorage)

Cards and decks are persisted to `localStorage` as JSON. On first launch, `storageService.seedExampleData()` fetches `/data/example-cards.json` (18 cards) and `/data/example-decks.json` (3 decks) and populates localStorage so new players have content immediately.

Import/export is supported via `exportCards()`, `exportDecks()`, `importCards(json)`, and `importDecks(json)` methods on StorageService.

```json
{
  "hex-deckbuilder:cards": [
    {
      "id": "uuid-1",
      "name": "Gold Mine",
      "type": "building",
      "costType": "Gold",
      "costAmount": 5,
      "visualAppearance": "mine-01",
      "harvestRadius": 2,
      "harvestEntries": [
        { "resourceType": "Gold", "harvestRate": 3 },
        { "resourceType": "Stone", "harvestRate": 1 }
      ],
      "unitSpawnRate": 0,
      "unitHealth": 0,
      "unitAttackDamage": 0,
      "unitMovementSpeed": 0,
      "attributes": ["Efficient"]
    }
  ],
  "hex-deckbuilder:decks": [
    {
      "id": "uuid-2",
      "name": "Gold Rush",
      "cardIds": ["uuid-1", "..."],
      "castleType": "Wizard Tower"
    }
  ]
}
```

### Attributes Data File (attributes.json)

```json
[
  {
    "name": "Large",
    "tag": "LRG",
    "costModifier": { "type": "multiplier", "value": 1.5 },
    "effects": [
      { "target": "building", "property": "health", "modifier": { "type": "multiplier", "value": 1.5 } },
      { "target": "building", "property": "occupiedCells", "modifier": { "type": "additive", "value": 2 } }
    ]
  },
  {
    "name": "Small",
    "tag": "SML",
    "costModifier": { "type": "multiplier", "value": 0.7 },
    "effects": [
      { "target": "building", "property": "health", "modifier": { "type": "multiplier", "value": 0.7 } }
    ]
  },
  {
    "name": "Fast",
    "tag": "FST",
    "costModifier": { "type": "multiplier", "value": 1.3 },
    "effects": [
      { "target": "unit", "property": "movementSpeed", "modifier": { "type": "multiplier", "value": 1.5 } }
    ]
  },
  {
    "name": "Armored",
    "tag": "ARM",
    "costModifier": { "type": "multiplier", "value": 2.0 },
    "effects": [
      { "target": "both", "property": "health", "modifier": { "type": "multiplier", "value": 2.0 } }
    ]
  },
  {
    "name": "Efficient",
    "tag": "EFF",
    "costModifier": { "type": "multiplier", "value": 1.4 },
    "effects": [
      { "target": "building", "property": "harvestRate", "modifier": { "type": "multiplier", "value": 1.5 } }
    ]
  }
]
```

### Castle Types Data File (castle-types.json)

```json
[
  {
    "name": "Wizard Tower",
    "startingHealth": 800,
    "unitTheme": "mage",
    "startingResources": { "Gold": 11, "Mana": 6 },
    "passiveProduction": { "Food": 1, "Wood": 1, "Stone": 1, "Mana": 1, "Gold": 1 },
    "passiveBonus": {
      "target": "buildings",
      "property": "harvestRate",
      "modifier": { "type": "multiplier", "value": 1.25 }
    },
    "drawRate": 12
  },
  {
    "name": "Knight's Cathedral",
    "startingHealth": 1200,
    "unitTheme": "knight",
    "startingResources": { "Gold": 10, "Stone": 5 },
    "passiveProduction": { "Food": 2, "Wood": 1, "Stone": 2 },
    "passiveBonus": {
      "target": "units",
      "property": "health",
      "modifier": { "type": "multiplier", "value": 1.25 }
    },
    "drawRate": 10
  },
  {
    "name": "Orc Den",
    "startingHealth": 700,
    "unitTheme": "orc",
    "startingResources": { "Gold": 15, "Food": 5 },
    "passiveProduction": { "Food": 2, "Wood": 2, "Stone": 1 },
    "passiveBonus": {
      "target": "units",
      "property": "attackDamage",
      "modifier": { "type": "multiplier", "value": 1.25 }
    },
    "drawRate": 7
  }
]
```

### Maps Data File (maps.json)

```json
[
  {
    "id": "map-greenfield",
    "name": "Greenfield Valley",
    "size": 11,
    "cells": [
      { "coord": { "q": 0, "r": 0 }, "terrain": "grass" },
      { "coord": { "q": 1, "r": 0 }, "terrain": "food" },
      { "coord": { "q": 2, "r": 0 }, "terrain": "trees" },
      { "coord": { "q": 3, "r": 0 }, "terrain": "stone" },
      { "coord": { "q": 4, "r": 0 }, "terrain": "iron" },
      { "coord": { "q": 5, "r": 0 }, "terrain": "gold-vein" },
      { "coord": { "q": 0, "r": 1 }, "terrain": "mana-crystal" },
      { "coord": { "q": 1, "r": 1 }, "terrain": "grass" },
      { "coord": { "q": 2, "r": 1 }, "terrain": "food" },
      { "coord": { "q": 3, "r": 1 }, "terrain": "trees" },
      { "coord": { "q": 4, "r": 1 }, "terrain": "stone" }
    ]
  }
]
```

*Note: The example above shows a subset of cells for illustration. A complete map definition must include terrain assignments for every cell in the rectangular grid (e.g., 15×13 = 195 cells for the default board with q: -7 to 7, r: -6 to 6). Maps are validated on load — any map with missing cells or invalid terrain types is excluded from the available maps list. The validator accepts rectangular boards and does not enforce odd-only sizes or square dimensions.*

### Hex Coordinate System

The board uses **axial coordinates** (q, r) with a **pointy-top** hex orientation. This enables efficient neighbor calculation, distance computation, and pathfinding. Rows at the same `r` value form horizontal lines.

```
Pointy-top hex center (logical, before perspective):
  x = size * (sqrt(3) * q + sqrt(3)/2 * r)
  y = size * (3/2 * r)

Neighbors of (q, r):
  (q+1, r), (q-1, r),
  (q, r+1), (q, r-1),
  (q+1, r-1), (q-1, r+1)

Distance: max(|dq|, |dr|, |dq+dr|)

Default board: rectangular 15×13 grid
  q: -7 to +7 (15 columns)
  r: -6 to +6 (13 rows)
  Total: 195 cells
```

Territory is split by row: cells with `r < midpoint` are AI territory, cells with `r > midpoint` are player territory, and the midpoint row is neutral.



## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Card Persistence Round-Trip

*For any* valid CardDefinition, saving it via the StorageService and then loading all cards should produce a list containing a CardDefinition equivalent to the original (all fields match).

**Validates: Requirements 2.4**

### Property 2: Card Validation Rejects Incomplete Cards

*For any* CardDefinition with one or more required fields missing or invalid (empty name, missing cost type, zero cost amount, missing type-specific properties), the card save validation function shall return an error identifying the missing fields and not persist the card.

**Validates: Requirements 2.5**

### Property 3: Card Name Uniqueness Enforcement

*For any* sequence of card save operations where two cards share the same name, the system shall reject the second save and the card store shall contain only one card with that name.

**Validates: Requirements 2.8**

### Property 4: Attribute Cost Modifier Calculation

*For any* CardDefinition with base cost C and a sequence of N Attributes with cost modifiers [m1, m2, ..., mN], the displayed modified cost shall equal the result of applying each modifier sequentially to the base cost (multipliers multiply, additives add), with the final result rounded to the nearest integer and clamped to a minimum of 1.

**Validates: Requirements 2.10, 12.2, 12.3**

### Property 5: Deck Size Invariant

*For any* DeckDefinition, saving shall succeed if and only if the card count is between 10 and 30 inclusive and a Castle_Type is selected. Adding a card to a deck with fewer than 30 cards increases the count by exactly 1; removing a card from a deck decreases the count by exactly 1.

**Validates: Requirements 3.2, 3.3, 3.4, 3.6**

### Property 6: Deck Persistence Round-Trip

*For any* valid DeckDefinition (10-30 cards, castle type selected), saving it via the StorageService and then loading all decks should produce a list containing a DeckDefinition equivalent to the original.

**Validates: Requirements 3.5**

### Property 7: Card Play Resource Gate

*For any* CardDefinition with cost type T and cost amount C, and any ResourcePool:
- If `pool[T] >= C`, playing the card SHALL succeed and `pool[T]` SHALL decrease by exactly C (other resource types unchanged).
- If `pool[T] < C`, playing the card SHALL be rejected with no change to the resource pool.

**Validates: Requirements 5.1, 5.3, 5.5**

### Property 8: Placement Validation

*For any* HexBoard state and target HexCoord, a building placement SHALL be rejected if:
- The target cell is already occupied by a Building or Castle, OR
- The target cell is within enemy territory.

Otherwise, placement SHALL succeed and the cell becomes occupied.

**Validates: Requirements 5.6, 7.3, 7.6**

### Property 9: Hand Size Invariant

*For any* game state over any number of simulation ticks, the player's hand size shall never exceed 7 cards. When the hand is at capacity, scheduled draws are skipped.

**Validates: Requirements 5.7, 5.8**

### Property 10: Resource Harvest Accumulation

*For any* active Building with harvest radius R and harvest entries [(T1, H1), (T2, H2), ...] placed on a board, after one simulation tick (0.5 seconds), for each harvest entry (Ti, Hi), the owning player's resource pool for type Ti shall increase by `(Hi * 0.5) * (Ki / total_harvesters_sharing_those_cells_for_Ti)` where Ki is the number of cells within radius R containing resource type Ti. Each harvest entry operates independently, and resource types not listed in any harvest entry shall remain unchanged.

**Validates: Requirements 6.1, 6.2, 6.3, 6.4, 6.5**

### Property 11: Resource Type Independence

*For any* harvest or card play operation affecting resource type T, all other five resource types in the player's pool shall remain unchanged.

**Validates: Requirements 6.3**

### Property 12: Card-to-Entity Property Mapping

*For any* CardDefinition played on a valid cell, the resulting Building entity shall have health, harvest radius, harvest entries (each with resource type and harvest rate), spawn rate, and all other Card-defined properties matching the CardDefinition values (after castle passive bonus and attribute modifications are applied).

**Validates: Requirements 7.1**

### Property 13: Unit Spawn Rate Correctness

*For any* Unit-producing Building with spawn rate S seconds and health > 0, after exactly S/0.5 (i.e., 2S) simulation ticks, exactly one Unit shall be spawned on an adjacent unoccupied cell. If no adjacent cell is unoccupied, the spawn shall be deferred until one becomes available.

**Validates: Requirements 7.2**

### Property 14: Entity Destruction at Zero Health

*For any* entity (Building, Unit, or Castle) whose health reaches zero or below during a combat tick, that entity shall be removed from the game state before the next tick is processed. Destroyed buildings cancel pending spawns; destroyed units are removed from the board.

**Validates: Requirements 7.4, 8.4, 9.4**

### Property 15: Unit Target Selection

*For any* Unit and set of enemy entities, the Unit shall target the enemy with the shortest hex path distance. If multiple enemies are equidistant, Buildings (including Castle) are prioritized over Units. When a target is destroyed, a new target shall be selected within 0.5 seconds following the same rules.

**Validates: Requirements 8.1, 8.7**

### Property 16: Unit Movement Speed

*For any* Unit with movement speed S (hex cells per second), after T seconds of uninterrupted movement, the Unit shall have traversed exactly floor(S × T) hex cells along its path (±1 cell for sub-tick interpolation).

**Validates: Requirements 8.2**

### Property 17: Unit Stops Adjacent to Enemy

*For any* Unit that reaches a hex cell adjacent to (sharing an edge with) an enemy entity, the Unit shall transition to 'attacking' state and cease movement until the adjacent enemy is destroyed or moves away.

**Validates: Requirements 8.3, 9.5**

### Property 18: Mutual Combat Damage (Unit vs Unit)

*For any* two enemy Units A and B occupying adjacent hex cells during a combat tick, Unit A's health shall decrease by B's attack damage AND Unit B's health shall decrease by A's attack damage, both applied simultaneously within the same tick.

**Validates: Requirements 9.1**

### Property 19: Asymmetric Combat Damage (Unit vs Building)

*For any* Unit adjacent to an enemy Building during a combat tick, the Building's health shall decrease by the Unit's attack damage, and the Unit's health shall remain unchanged from that engagement (buildings deal no return damage).

**Validates: Requirements 9.2**

### Property 20: Multi-Attacker Damage Stacking

*For any* enemy entity E adjacent to N friendly Units with attack damages [d1, d2, ..., dN], during a single combat tick, E's health shall decrease by the sum (d1 + d2 + ... + dN).

**Validates: Requirements 9.6**

### Property 21: Combat Target Priority

*For any* Unit adjacent to multiple enemy entities, the Unit shall engage the nearest enemy Unit first; if no enemy Unit is adjacent, it shall engage the nearest enemy Building. When the engaged target is destroyed and other enemies remain adjacent, re-engagement is immediate without requiring movement.

**Validates: Requirements 9.7, 9.8**

### Property 22: Win Condition

*For any* game state where exactly one Castle has health ≤ 0, the game shall end and the player owning the surviving Castle is declared winner. If both Castles reach zero health in the same tick, the result shall be a draw.

**Validates: Requirements 10.2, 10.6**

### Property 23: Castle Health from Type

*For any* Castle_Type selection, the Castle entity shall be initialized with the starting health value defined by that Castle_Type (Wizard Tower: 800, Knight's Cathedral: 1200, Orc Den: 700).

**Validates: Requirements 10.4, 13.2**

### Property 24: Castle Targetable as Building

*For any* Unit adjacent to an enemy Castle, combat damage shall be applied using the same rules as Unit-vs-Building combat (unit deals damage, castle deals no return damage).

**Validates: Requirements 10.5**

### Property 25: AI Strategy Threshold Behavior

*For any* AI game state:
- When the AI resource pool is below 50% of the most expensive card's cost, the AI shall prioritize placing resource-generating Buildings.
- When at or above 50%, the AI shall prioritize Unit-producing Buildings.
- When castle health is below 30%, the AI shall prioritize Unit-producing Buildings within 2 cells of its Castle.

**Validates: Requirements 11.3, 11.4, 11.6**

### Property 26: AI Resource Building Placement Quality

*For any* AI resource building placement decision, the selected Hex_Cell shall have at least 2 harvestable resource nodes within the building's harvest radius.

**Validates: Requirements 11.5**

### Property 27: Large Attribute Multi-Cell Placement

*For any* Card with the Large attribute played on a target cell, the resulting Building shall occupy 2-3 adjacent hex cells treated as a single entity. If any required adjacent cell is occupied or out of bounds, placement shall be rejected.

**Validates: Requirements 12.5, 12.6**

### Property 28: Property Value Clamping

*For any* combination of Attributes applied to a Card, if the cumulative effect would reduce any entity property (health, harvest rate, movement speed, attack damage) below zero, the final value shall be clamped to a minimum of 1.

**Validates: Requirements 12.8**

### Property 29: Passive Bonus Calculation Order

*For any* Card played during a Game_Session with a selected Castle_Type, the final entity property value shall be calculated as: `(base_value + castle_passive_bonus) × attribute_modifiers`. The castle bonus is applied additively to the base value BEFORE attribute multipliers are applied.

**Validates: Requirements 13.3, 13.8**

### Property 30: Attribute Data Loading Round-Trip

*For any* valid attributes JSON data file, loading via ConfigLoader shall produce AttributeDefinition objects whose name, tag, cost modifier, and effects exactly match the source file content.

**Validates: Requirements 12.1**

### Property 31: Castle Passive Production

*For any* game state where a player's Castle has health > 0, each simulation tick (0.5 seconds) shall increase that player's resource pools by the respective passive production rates defined by their Castle_Type multiplied by 0.5 (the tick duration) for each resource type listed in the passiveProduction definition. When a Castle is destroyed (health ≤ 0), the passive production for that player shall immediately cease and no further resources shall be added from passive production in subsequent ticks.

**Validates: Requirements 6.7, 13.5, 13.6, 13.7, 13.10**

### Property 32: Castle Starting Resources

*For any* Castle_Type selection, when a Game_Session begins, the owning player's resource pool shall be initialized with the starting resources defined by that Castle_Type (Wizard Tower: 11 Gold + 6 Mana; Knight's Cathedral: 10 Gold + 5 Stone; Orc Den: 15 Gold + 5 Food), with all other resource types starting at zero.

**Validates: Requirements 6.6, 13.5, 13.6, 13.7**

### Property 33: Map Data Loading

*For any* valid maps.json file containing one or more Map entries with valid structure (id, name of 1-50 characters, size between 7-19, and cells covering every coordinate with valid TerrainType values), loading via ConfigLoader.loadMaps() shall produce MapDefinition objects whose id, name, size, and cells array exactly match the source file content, with each cell's terrain value preserved.

**Validates: Requirements 14.1, 14.4, 14.5**

### Property 34: Terrain-to-Resource Mapping

*For any* HexCell with a terrain field set to a valid TerrainType, the derived resource field shall equal the value defined by the TERRAIN_TO_RESOURCE mapping: food→Food, trees→Wood, stone→Stone, iron→Metal, gold-vein→Gold, mana-crystal→Mana, and grass→null. No other resource value shall be assigned regardless of cell position or board state.

**Validates: Requirements 14.2, 14.3, 6.4**

### Property 35: Castle Auto-Placement at Initialization

*For any* newly initialized Game_Session, the Player Castle shall be placed at (q=0, r=6) and the AI Castle shall be placed at (q=0, r=-6) without any player interaction. Both castle positions shall be marked as occupied in the HexBoard, and the initial GameState.status shall be `'waiting-for-first-card'`.

**Validates: Requirements 10.1, 11.1**

### Property 36: Simulation Paused in Waiting State

*For any* GameState with status `'waiting-for-first-card'`, after any number of render frames: the tickCount shall remain at 0, elapsedTime shall remain at 0, player resource pools shall equal their Castle_Type starting resources (no accumulation), draw timers shall not advance, AI shall take no actions, and no units shall be spawned. The state shall transition to `'active'` only when the player successfully plays their first card.

**Validates: Requirements 5.10**

## Error Handling

### Input Validation Errors

| Context | Error Condition | Handling |
|---------|----------------|----------|
| Card Designer | Missing required fields | Display inline validation errors per field; prevent save |
| Card Designer | Duplicate card name | Display error below name field; prevent save |
| Card Designer | Numeric value out of range | Clamp to valid range and show warning |
| Deck Builder | Deck < 10 cards | Display error on save attempt; block save |
| Deck Builder | Deck > 30 cards | Prevent adding cards beyond 30 |
| Deck Builder | No castle type selected | Display error on save attempt; block save |
| Game Session | Insufficient resources | Flash resource counter red; show "Insufficient [Type]" tooltip for 2s |
| Game Session | Invalid placement (occupied) | Show red hex overlay; reject silently |
| Game Session | Invalid placement (enemy territory) | Show red hex overlay; reject silently |
| Game Session | Large building doesn't fit | Show red overlay on all required cells; reject |

### Runtime Errors

| Context | Error Condition | Handling |
|---------|----------------|----------|
| Storage | localStorage full | Display notification; suggest deleting unused cards/decks |
| Storage | Corrupted data on load | Fall back to empty state; log error; show notification |
| Config | Missing attributes.json | Load hardcoded defaults; log warning |
| Config | Missing castle-types.json | Load hardcoded defaults; log warning |
| Config | Missing or empty maps.json | Fall back to procedurally generated board; log warning |
| Config | Map with invalid terrain or missing cells | Exclude invalid map from available list; log warning |
| Pathfinding | No path exists | Unit targets castle directly (as per Req 8.5) |
| Pathfinding | Infinite loop detection | Abort after 1000 nodes explored; set unit idle |
| Game Loop | Frame drop below 30fps | Skip render interpolation; maintain simulation accuracy |
| AI | No valid placement found | AI skips turn and retries next decision interval |

### State Recovery

- Game state is not persisted mid-session (closing the browser ends the game)
- Card/deck data is saved immediately on every modification
- If game state becomes inconsistent (orphaned entity references), the game loop performs a cleanup pass each tick removing invalid references

## Testing Strategy

### Unit Tests

Unit tests verify specific scenarios and edge cases:

- **Card Designer**: Field validation, save/load, duplicate detection, attribute display
- **Deck Builder**: Add/remove cards, size constraints, castle type requirement
- **Hex Math**: Coordinate conversions, neighbor calculations, distance formulas
- **Scene Manager**: Transitions between scenes, back navigation
- **Config Loading**: Parse attributes.json, castle-types.json, maps.json, AI decks
- **Rendering**: Hex-to-screen and screen-to-hex coordinate transformations

### Property-Based Tests

Property-based tests verify universal properties across generated inputs. The project will use **fast-check** (TypeScript PBT library).

**Configuration:**
- Minimum 100 iterations per property test
- Each test tagged with: `Feature: hex-deckbuilder-game, Property {N}: {title}`

**Property tests cover:**
- Properties 1-36 as defined in the Correctness Properties section above
- Custom generators for: CardDefinition, DeckDefinition, HexCoord, ResourcePool, GameState, AttributeDefinition, CastleTypeDefinition, MapDefinition, TerrainType

**Key generators:**
- `arbCardDefinition()`: Generates valid cards with random names, types, costs, and properties within valid ranges
- `arbResourcePool()`: Generates resource pools with 0-999 of each type
- `arbHexBoard(size)`: Generates boards with terrain-based resource placement from MapDefinition
- `arbGameState()`: Composes boards, players, buildings, and units into valid game states
- `arbAttributeSequence()`: Generates 0-5 attributes for cumulative effect testing
- `arbMapDefinition(size)`: Generates valid map definitions with random terrain distribution across cells
- `arbTerrainType()`: Generates one of the 7 valid terrain type values

### Integration Tests

- **Full game tick**: Verify all systems execute in correct order within a tick
- **AI decision loop**: Verify AI makes valid decisions under various board states
- **Card play → building → unit → combat**: End-to-end entity lifecycle
- **Win condition flow**: Game initialization through castle destruction to victory screen

### Performance Tests

- **Render loop**: Maintain 30fps with 50+ entities on screen
- **Pathfinding**: A* on 19×19 board completes within 16ms per unit
- **Combat tick**: Process 100 combat pairs within 1ms
