# Implementation Plan: Hex Deckbuilder Game

## Overview

A real-time hex-based deckbuilder card game built with TypeScript and PixiJS. Implementation follows an incremental approach: core data structures and utilities first, then game systems, then scenes and rendering, then AI and integration. Each task builds on the previous to ensure no orphaned code.

## Tasks

- [x] 1. Set up project structure, core types, and configuration loading
  - [x] 1.1 Initialize project with TypeScript, PixiJS, and fast-check
    - Create `package.json` with dependencies: pixi.js, fast-check (dev), vitest (dev), typescript
    - Create `tsconfig.json` with strict mode, ES2020 target, DOM lib
    - Create directory structure: `src/`, `src/core/`, `src/systems/`, `src/scenes/`, `src/config/`, `src/storage/`, `src/rendering/`, `src/ai/`, `src/tests/`, `public/`, `public/data/`
    - Create `index.html` with PixiJS canvas mount point
    - Create `src/main.ts` entry point that initializes PixiJS Application
    - _Requirements: 1.1, 4.6_

  - [x] 1.2 Define core type interfaces and constants
    - Create `src/core/types.ts` with all interfaces: HexCoord, Entity, Building, Unit, Castle, ResourcePool, ResourceType, CardDefinition, DeckDefinition, TerrainType, MapDefinition, HexCell, HexBoard, GameState, PlayerState, PlayerId
    - Create `src/core/constants.ts` with TERRAIN_TO_RESOURCE mapping, MAX_HAND_SIZE (7), TICK_DURATION (0.5), DECK_MIN (10), DECK_MAX (30), CARD_NAME_MAX (30)
    - _Requirements: 6.3, 6.4, 14.2, 14.3_

  - [x] 1.3 Implement hex coordinate utilities
    - Create `src/core/hex-utils.ts` with: `hexDistance(a, b)`, `hexNeighbors(coord)`, `hexRing(center, radius)`, `hexesWithinRadius(center, radius)`, `coordToKey(coord)`, `keyToCoord(key)`
    - Implement axial coordinate math: distance = max(|dq|, |dr|, |dq+dr|)
    - _Requirements: 8.1, 8.2, 6.1_

  - [x] 1.4 Write property tests for hex coordinate utilities
    - **Property 16: Unit Movement Speed** (distance correctness underpins movement)
    - **Validates: Requirements 8.2**
    - Test: distance is symmetric, distance(a,a)=0, triangle inequality holds, neighbors are at distance 1

  - [x] 1.5 Create configuration loader and data files
    - Create `public/data/attributes.json` with Large, Small, Fast, Armored, Efficient definitions
    - Create `public/data/castle-types.json` with Wizard Tower, Knight's Cathedral, Orc Den
    - Create `public/data/maps.json` with at least one balanced map (Greenfield Valley, size 11)
    - Create `src/config/config-loader.ts` implementing ConfigLoader interface: `loadAttributes()`, `loadCastleTypes()`, `loadMaps()`, `loadAIDecks()`
    - Add validation: reject maps with invalid terrain types or missing cells, exclude from list
    - _Requirements: 12.1, 13.1, 13.2, 14.1, 14.5, 14.7, 14.8_

  - [x] 1.6 Write property tests for config loading and terrain mapping
    - **Property 30: Attribute Data Loading Round-Trip**
    - **Property 33: Map Data Loading**
    - **Property 34: Terrain-to-Resource Mapping**
    - **Validates: Requirements 12.1, 14.1, 14.2, 14.3, 14.4, 14.5**

  - [x] 1.7 Implement storage service for cards and decks
    - Create `src/storage/storage-service.ts` implementing StorageService interface
    - Use localStorage keys: `hex-deckbuilder:cards`, `hex-deckbuilder:decks`
    - Implement: `saveCard`, `loadCards`, `deleteCard`, `saveDeck`, `loadDecks`, `deleteDeck`
    - Handle corrupted data gracefully (fall back to empty state, log error)
    - _Requirements: 2.4, 3.5_

  - [x] 1.8 Write property tests for storage service
    - **Property 1: Card Persistence Round-Trip**
    - **Property 6: Deck Persistence Round-Trip**
    - **Validates: Requirements 2.4, 3.5**

- [x] 2. Implement card and deck validation logic
  - [x] 2.1 Implement card validation functions
    - Create `src/core/card-validation.ts` with `validateCard(card): ValidationResult`
    - Validate: name (1-30 chars, unique), type, costType, costAmount (1-99), visual appearance
    - Validate type-specific fields: harvestRadius (1-5), harvestEntries (each with resourceType and rate 1-10), spawnRate (1-10), unitHealth (1-500), unitAttackDamage (1-100), unitMovementSpeed (1-5)
    - Return list of missing/invalid fields on failure
    - _Requirements: 2.1, 2.2, 2.3, 2.5, 2.8_

  - [x] 2.2 Write property tests for card validation
    - **Property 2: Card Validation Rejects Incomplete Cards**
    - **Property 3: Card Name Uniqueness Enforcement**
    - **Validates: Requirements 2.5, 2.8**

  - [x] 2.3 Implement attribute cost modifier calculation
    - Create `src/core/attribute-utils.ts` with `calculateModifiedCost(baseCost, attributes): number`
    - Apply cost modifiers sequentially in order added (multipliers multiply, additives add)
    - Round to nearest integer, clamp minimum to 1
    - Implement `applyAttributeEffects(baseProperties, attributes, castleBonus): ModifiedProperties`
    - Clamp all property values to minimum of 1
    - _Requirements: 2.10, 12.2, 12.3, 12.8_

  - [x] 2.4 Write property tests for attribute calculations
    - **Property 4: Attribute Cost Modifier Calculation**
    - **Property 28: Property Value Clamping**
    - **Validates: Requirements 2.10, 12.2, 12.3, 12.8**

  - [x] 2.5 Implement deck validation functions
    - Create `src/core/deck-validation.ts` with `validateDeck(deck): ValidationResult`
    - Validate: card count 10-30, castle type selected, all cardIds exist in storage
    - _Requirements: 3.4, 3.6, 3.8, 3.10_

  - [x] 2.6 Write property tests for deck validation
    - **Property 5: Deck Size Invariant**
    - **Validates: Requirements 3.2, 3.3, 3.4, 3.6**

- [x] 3. Checkpoint - Core foundation verification
  - Ensure all tests pass, ask the user if questions arise.

- [x] 4. Implement game systems (simulation tick logic)
  - [x] 4.1 Implement resource system
    - Create `src/systems/resource-system.ts` implementing GameSystem interface
    - Harvest resources from cells within building radius based on terrain type and harvest entries
    - Each harvest entry operates independently on matching terrain cells
    - Split harvest proportionally when multiple buildings compete for same cell/resource type
    - Apply castle passive production (per-tick accumulation while castle alive)
    - Cease passive production immediately when castle destroyed
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7_

  - [x] 4.2 Write property tests for resource system
    - **Property 10: Resource Harvest Accumulation**
    - **Property 11: Resource Type Independence**
    - **Property 31: Castle Passive Production**
    - **Property 32: Castle Starting Resources**
    - **Validates: Requirements 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7**

  - [x] 4.3 Implement building system
    - Create `src/systems/building-system.ts` implementing GameSystem interface
    - Advance spawn timers for unit-producing buildings
    - Spawn units on adjacent unoccupied cell closest to nearest enemy when timer completes
    - Cancel in-progress spawns when building destroyed
    - Handle Large attribute multi-cell buildings as single entity
    - _Requirements: 7.1, 7.2, 7.4_

  - [x] 4.4 Write property tests for building system
    - **Property 12: Card-to-Entity Property Mapping**
    - **Property 13: Unit Spawn Rate Correctness**
    - **Property 27: Large Attribute Multi-Cell Placement**
    - **Validates: Requirements 7.1, 7.2, 12.5, 12.6**

  - [x] 4.5 Implement pathfinding system
    - Create `src/systems/pathfinding-system.ts` implementing GameSystem interface
    - Implement A* pathfinding on hex grid
    - Calculate paths toward nearest enemy entity (shortest hex distance)
    - Prioritize Buildings over Units when equidistant
    - Fall back to targeting enemy Castle if no path to other enemies
    - Abort after 1000 nodes explored (set unit idle)
    - _Requirements: 8.1, 8.5_

  - [x] 4.6 Implement unit movement system
    - Create `src/systems/movement-system.ts` implementing GameSystem interface
    - Advance unit positions along calculated paths at movement speed
    - Track movementProgress (0-1) for interpolation between cells
    - Stop unit when adjacent to an enemy entity (transition to 'attacking')
    - _Requirements: 8.2, 8.3_

  - [x] 4.7 Write property tests for unit targeting and movement
    - **Property 15: Unit Target Selection**
    - **Property 16: Unit Movement Speed**
    - **Property 17: Unit Stops Adjacent to Enemy**
    - **Validates: Requirements 8.1, 8.2, 8.3, 8.7**

  - [x] 4.8 Implement combat system
    - Create `src/systems/combat-system.ts` implementing GameSystem interface
    - Apply mutual damage between adjacent enemy units (simultaneous)
    - Apply unit damage to adjacent enemy buildings (building deals no return damage)
    - Stack damage from multiple attackers independently
    - Trigger destruction at zero health before next tick
    - Handle target priority: adjacent units first, then buildings
    - Re-engage immediately when engaged target destroyed and other enemies adjacent
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8_

  - [x] 4.9 Write property tests for combat system
    - **Property 18: Mutual Combat Damage (Unit vs Unit)**
    - **Property 19: Asymmetric Combat Damage (Unit vs Building)**
    - **Property 20: Multi-Attacker Damage Stacking**
    - **Property 21: Combat Target Priority**
    - **Property 14: Entity Destruction at Zero Health**
    - **Validates: Requirements 9.1, 9.2, 9.4, 9.5, 9.6, 9.7, 9.8, 7.4, 8.4**

  - [x] 4.10 Implement draw system
    - Create `src/systems/draw-system.ts` implementing GameSystem interface
    - Advance draw timers based on castle type draw rate
    - Draw cards from deck into hand (max hand size 7)
    - Skip draw if hand at capacity or deck empty
    - _Requirements: 5.7, 5.8, 5.9_

  - [x] 4.11 Implement win condition system
    - Create `src/systems/win-condition-system.ts` implementing GameSystem interface
    - Check castle health each tick
    - End game when castle reaches zero health
    - Handle simultaneous destruction (draw condition)
    - _Requirements: 10.2, 10.5, 10.6_

  - [x] 4.12 Write property tests for win condition
    - **Property 22: Win Condition**
    - **Property 23: Castle Health from Type**
    - **Property 24: Castle Targetable as Building**
    - **Validates: Requirements 10.2, 10.4, 10.5, 10.6**

  - [x] 4.13 Implement card play logic and placement validation
    - Create `src/core/card-play.ts` with `playCard(state, playerId, card, target): PlayResult`
    - Validate resource sufficiency (reject if insufficient, no deduction)
    - Validate placement (reject if occupied, enemy territory, Large doesn't fit)
    - Deduct resources and place building in single tick on success
    - Apply castle passive bonus BEFORE attribute modifiers
    - _Requirements: 5.1, 5.3, 5.5, 5.6, 7.3, 7.6, 12.5, 12.6, 13.8_

  - [x] 4.14 Write property tests for card play logic
    - **Property 7: Card Play Resource Gate**
    - **Property 8: Placement Validation**
    - **Property 9: Hand Size Invariant**
    - **Property 29: Passive Bonus Calculation Order**
    - **Validates: Requirements 5.1, 5.3, 5.5, 5.6, 7.3, 13.8**

- [x] 5. Checkpoint - Game systems verification
  - Ensure all tests pass, ask the user if questions arise.

- [x] 6. Implement game loop and session management
  - [x] 6.1 Implement game loop with fixed timestep
    - Create `src/core/game-loop.ts` with simulation loop (0.5s tick) and render loop (60fps via requestAnimationFrame)
    - Execute systems in order: Resource → Building → Draw → AI → Pathfinding → Movement → Combat → Destruction → Win Condition
    - Track tickCount and elapsedTime
    - Handle frame drops: skip render interpolation, maintain simulation accuracy
    - _Requirements: 4.6, 5.2, 9.3_

  - [x] 6.2 Implement game session initialization
    - Create `src/core/game-session.ts` with session setup logic
    - Load map, initialize hex board with terrain from MapDefinition
    - Initialize player states with castle type starting resources
    - Set up deck shuffle and initial hand draw
    - Handle castle placement phase ('placing-castles' → 'active' state transition)
    - _Requirements: 6.6, 10.1, 14.4_

- [x] 7. Implement AI opponent
  - [x] 7.1 Create AI decision system
    - Create `src/ai/ai-system.ts` implementing GameSystem interface
    - Evaluate available cards and resources at 3-5 second decision interval
    - Implement strategy threshold: prioritize resource buildings when below 50% of most expensive card cost
    - Transition to unit-producing buildings when at/above 50%
    - Emergency mode: prioritize unit buildings within 2 cells of castle when health < 30%
    - Operate within same rules as player (no cheating, no access to player hand/deck)
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.6, 11.7_

  - [x] 7.2 Implement AI placement intelligence
    - Add placement logic: select cells with at least 2 harvestable resource nodes within radius for resource buildings
    - Create pre-built AI decks (at least 3) with pre-assigned castle types
    - Store AI decks as configuration data
    - _Requirements: 11.1, 11.5_

  - [x] 7.3 Write property tests for AI strategy
    - **Property 25: AI Strategy Threshold Behavior**
    - **Property 26: AI Resource Building Placement Quality**
    - **Validates: Requirements 11.3, 11.4, 11.5, 11.6**

- [x] 8. Checkpoint - Core game logic verification
  - Ensure all tests pass, ask the user if questions arise.

- [x] 9. Implement hex board rendering
  - [x] 9.1 Implement hex renderer with tilted perspective
    - Create `src/rendering/hex-renderer.ts` implementing HexRenderer interface
    - Implement `hexToScreen(coord)` with perspective tilt (y-scale 0.6-0.7, size scaling bottom=1.0x to top=0.7x)
    - Implement `screenToHex(x, y)` for click detection (reverse projection)
    - Render terrain with distinct icons/colors per TerrainType (grass=empty, others show resource icon)
    - Distinguish player territory (bottom) from AI territory (top) with background shade
    - _Requirements: 4.1, 4.2, 4.5_

  - [x] 9.2 Implement entity rendering and health bars
    - Create `src/rendering/entity-renderer.ts`
    - Render buildings on placed cells with visual appearance from card
    - Render units with facing direction, layered in front of buildings
    - Display health bars above buildings and units (current/max proportion)
    - Render within 500ms of placement/destruction events
    - Apply castle type unit theme to unit visuals
    - _Requirements: 4.3, 4.4, 4.7, 7.5, 8.6, 13.4_

  - [x] 9.3 Implement placement preview and interaction
    - Add placement preview overlay: highlight valid cells green, invalid cells red
    - Handle Large attribute multi-cell preview
    - Show insufficient resources indicator (flash red, 2-second tooltip)
    - Show invalid placement indicator (red hex overlay)
    - _Requirements: 5.5, 5.6, 12.6_

- [x] 10. Implement UI scenes
  - [x] 10.1 Implement scene manager
    - Create `src/scenes/scene-manager.ts` implementing SceneManager interface
    - Manage scene lifecycle: enter(), exit(), update(dt), render()
    - Support clean state transitions and memory cleanup
    - Implement back navigation (persistent across all sub-interfaces)
    - _Requirements: 1.1, 1.2, 1.3, 1.5_

  - [x] 10.2 Implement main menu scene
    - Create `src/scenes/main-menu-scene.ts`
    - Display three navigation options: Card Designer, Deck Builder, Play Game
    - Navigate to Card Designer, Deck Builder, or Deck Selection on click
    - Show "create a deck first" message if no decks exist when Play Game selected
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.6_

  - [x] 10.3 Implement card designer scene
    - Create `src/scenes/card-designer-scene.ts`
    - Display form fields: name, type, cost type, cost amount, visual appearance
    - Show type-specific fields: harvest radius, harvest entries (resource type + rate), spawn rate, unit health, attack, speed
    - Display list of previously created cards for editing/deletion
    - Integrate card validation with inline error display
    - Support attribute selection (0 or more from attributes data) with tag display on preview
    - Show modified cost when attributes applied
    - Warn before deleting cards used in decks
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10_

  - [x] 10.4 Implement deck builder scene
    - Create `src/scenes/deck-builder-scene.ts`
    - Display all cards available for selection
    - Add/remove cards with count display (enforce 10-30 range)
    - Castle type selection with summary panel (bonus, draw rate, health, theme, starting resources, passive production)
    - Save/load deck list, edit and delete decks
    - Validate before save: card count, castle type required
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10_

  - [x] 10.5 Implement map selection and deck selection scenes
    - Create `src/scenes/deck-selection-scene.ts` showing all saved decks for selection
    - Create `src/scenes/map-selection-scene.ts` displaying all available maps by name
    - Navigate: Main Menu → Deck Selection → Map Selection → Game Session
    - _Requirements: 1.4, 14.6_

  - [x] 10.6 Implement game session scene
    - Create `src/scenes/game-session-scene.ts`
    - Integrate game loop, hex renderer, entity renderer
    - Display player hand (up to 7 cards) with attribute tags and modified costs
    - Handle card play interaction: select card → select hex → validate → place
    - Show resource pool counters for all 6 types
    - Display deck empty indicator when applicable
    - Show castle placement phase UI
    - _Requirements: 5.1, 5.4, 5.7, 5.9, 10.1, 12.7_

  - [x] 10.7 Implement victory/defeat screen
    - Create `src/scenes/victory-scene.ts`
    - Display win/loss/draw result
    - Show match summary: elapsed time, buildings placed, units spawned
    - Provide "Continue" button to return to Main Menu
    - _Requirements: 10.2, 10.3_

- [x] 11. Checkpoint - Full integration verification
  - Ensure all tests pass, ask the user if questions arise.

- [x] 12. Final integration and wiring
  - [x] 12.1 Wire all scenes into scene manager and entry point
    - Update `src/main.ts` to initialize PixiJS, load configs, create scene manager, register all scenes
    - Wire scene transitions: Main Menu ↔ Card Designer, Main Menu ↔ Deck Builder, Main Menu → Deck Selection → Map Selection → Game Session → Victory → Main Menu
    - Ensure back navigation works from all sub-interfaces
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_

  - [x] 12.2 Wire game session with all systems
    - Connect game session initialization to game loop
    - Wire all systems into tick execution order
    - Connect player input to card play logic
    - Connect AI system to game state
    - Verify render loop interpolation between ticks
    - _Requirements: 5.2, 9.3, 4.6_

  - [x] 12.3 Write integration tests for full game tick
    - Test full tick execution: all systems run in order, state is consistent after tick
    - Test card play → building → unit spawn → movement → combat → destruction lifecycle
    - Test win condition flow from castle placement through destruction
    - _Requirements: 5.2, 9.3, 10.2_

- [x] 13. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 14. Refactor game session to auto-place castles and use new status flow
  - [x] 14.1 Update `GameState.status` type and `initializeGameSession` to auto-place castles
    - In `src/core/types.ts`, change the `status` field type from `'placing-castles' | 'active' | 'ended'` to `'waiting-for-first-card' | 'active' | 'ended'`
    - In `src/core/game-session.ts`, update `initializeGameSession` to:
      - Auto-place Player Castle at `(q=0, r=6)` and AI Castle at `(q=0, r=-6)` during initialization (no placeholder positions)
      - Mark both castle cells as occupied in the HexBoard (`entityId` set to castle id)
      - Set initial `GameState.status` to `'waiting-for-first-card'` (replace `'placing-castles'`)
    - Remove the `placeCastle` function (no longer needed)
    - Remove the `startGame` function (state transition now happens on first card play)
    - Update `initializePlayerState` to accept the castle position directly instead of using placeholder `{q: -1, r: -1}`
    - _Requirements: 10.1, 11.1, 5.10_

  - [x] 14.2 Update game loop to pause simulation during `'waiting-for-first-card'`
    - In `src/core/game-loop.ts`, modify the `tick()` method to skip system execution when `state.status === 'waiting-for-first-card'`
    - The render loop must continue running in all states (no changes to `frame()` render callback)
    - When paused: `tickCount` stays at 0, `elapsedTime` stays at 0, no systems execute
    - The accumulator should not accumulate time while status is `'waiting-for-first-card'` (or ticks are simply not processed)
    - _Requirements: 5.10_

  - [x] 14.3 Update card play logic to transition state on first card
    - In `src/core/card-play.ts`, modify `playCard` to detect when `state.status === 'waiting-for-first-card'` and the play is successful
    - On successful first card play: set `state.status` to `'active'` in the returned state
    - Subsequent card plays during `'active'` status behave as before (no status change)
    - _Requirements: 5.1, 5.10_

  - [x] 14.4 Update game session scene to remove castle placement UI and add waiting prompt
    - In `src/scenes/game-session-scene.ts`:
      - Remove `handleCastlePlacement` method and `placeAICastle` method
      - Remove `castlePlacement` state tracking (the `type: 'waiting-for-player' | 'waiting-for-ai' | 'complete'` flow)
      - In `enter()`, initialize the game loop immediately after `initializeGameSession` (since castles are auto-placed)
      - Start the game loop's render cycle immediately on enter (so the board, castles, and hand are visible)
      - Do NOT call `gameLoop.start()` for the simulation tick until status transitions to `'active'` (or have the game loop itself skip ticks based on status, per task 14.2)
      - In `renderUI()`, replace the `'placing-castles'` branch with a `'waiting-for-first-card'` branch that displays: "Play a card to begin!" centered prompt
      - During `'waiting-for-first-card'`, still render the hand, resource counters, and board (player can interact with card selection and placement)
      - In `handleCardPlay`, after a successful play while in `'waiting-for-first-card'`, update local `gameState` with the new status and ensure the game loop begins ticking
    - _Requirements: 5.10, 10.1_

  - [x] 14.5 Update existing tests for game-session, game-loop, and game-session-scene
    - Update `src/core/game-session.test.ts`:
      - Remove tests for `placeCastle` and `startGame` functions
      - Add tests verifying `initializeGameSession` auto-places castles at `(q=0, r=6)` and `(q=0, r=-6)`
      - Add tests verifying initial status is `'waiting-for-first-card'`
      - Verify castle cells are marked as occupied in the board
    - Update `src/core/game-loop.test.ts`:
      - Add test verifying no ticks execute when status is `'waiting-for-first-card'`
      - Add test verifying ticks resume when status is `'active'`
    - Update `src/scenes/game-session-scene.test.ts`:
      - Remove tests for castle placement interaction
      - Add tests verifying the "Play a card to begin!" prompt renders during waiting state
      - Add tests verifying card play triggers state transition
    - _Requirements: 10.1, 5.10_

  - [x] 14.6 Write property test for Castle Auto-Placement (Property 35)
    - **Property 35: Castle Auto-Placement at Initialization**
    - **Validates: Requirements 10.1, 11.1**
    - For any valid GameSessionConfig, after `initializeGameSession`:
      - Player castle position is `(q=0, r=6)`
      - AI castle position is `(q=0, r=-6)`
      - Both castle cells have `entityId` set to the respective castle id
      - `GameState.status` is `'waiting-for-first-card'`

  - [x] 14.7 Write property test for Simulation Paused in Waiting State (Property 36)
    - **Property 36: Simulation Paused in Waiting State**
    - **Validates: Requirements 5.10**
    - For any GameState with status `'waiting-for-first-card'`, after N simulated frames:
      - `tickCount` remains 0
      - `elapsedTime` remains 0
      - Player resource pools equal Castle_Type starting resources (no accumulation)
      - Draw timers have not advanced
      - No units have been spawned
    - State transitions to `'active'` only when player plays first card successfully

- [x] 15. Checkpoint - Castle auto-placement and waiting state verification
  - Ensure all tests pass, ask the user if questions arise.

- [x] 16. Implement match statistics tracking and battle end results table
  - [x] 16.1 Add `MatchStatistics` interfaces and `GameState.matchStatistics` field
    - In `src/core/types.ts`, add `PlayerMatchStatistics` interface with fields: `buildingsProduced: number`, `unitsProduced: number`, `totalDamageDealt: number`
    - Add `MatchStatistics` interface with fields: `player: PlayerMatchStatistics`, `ai: PlayerMatchStatistics`
    - Add `matchStatistics: MatchStatistics` field to the `GameState` interface
    - _Requirements: 10.3, 10.4_

  - [x] 16.2 Update `initializeGameSession` to initialize zeroed `matchStatistics`
    - In `src/core/game-session.ts`, update `initializeGameSession` to set `matchStatistics` with zeroed counters for both `player` and `ai` (`buildingsProduced: 0`, `unitsProduced: 0`, `totalDamageDealt: 0`)
    - _Requirements: 10.3_

  - [x] 16.3 Update `card-play.ts` to increment `buildingsProduced` on successful placement
    - In `src/core/card-play.ts`, after a successful card play that places a Building entity, increment `state.matchStatistics[playerId].buildingsProduced` by 1
    - This applies to both player and AI placements
    - _Requirements: 10.3_

  - [x] 16.4 Update `BuildingSystem` to increment `unitsProduced` on spawn
    - In `src/systems/building-system.ts`, when a Unit is successfully spawned, increment `state.matchStatistics[building.owner].unitsProduced` by 1
    - _Requirements: 10.3_

  - [x] 16.5 Update `CombatSystem` to increment `totalDamageDealt` on damage application
    - In `src/systems/combat-system.ts`, each time a Unit applies attack damage to an enemy entity, increment `state.matchStatistics[attacker.owner].totalDamageDealt` by the damage amount applied
    - _Requirements: 10.3_

  - [x] 16.6 Update `game-session-scene.ts` to pass `matchStatistics` to victory scene on game end
    - In `src/scenes/game-session-scene.ts`, when the game ends (status becomes `'ended'`), read `matchStatistics` and `elapsedTime` from the final `GameState`
    - Call `victoryScene.setResult({ winner, elapsedTime, matchStatistics })` with the complete `GameResult` data before transitioning to the victory scene
    - _Requirements: 10.3, 10.4_

  - [x] 16.7 Update `victory-scene.ts` to render the results table
    - In `src/scenes/victory-scene.ts`, update the victory scene to accept a `GameResult` object via `setResult()`
    - Render a results table with columns: Player (left) vs AI (right), with statistic labels centered
    - Rows: Buildings Produced, Units Produced, Total Damage Dealt, Game Length (formatted as mm:ss)
    - Display a winner indicator (star icon or highlight) next to the winning player's column header
    - For a draw, show no winner indicator
    - Keep the existing "Continue" button to return to Main Menu
    - _Requirements: 10.3, 10.4, 10.5_

  - [ ]* 16.8 Write unit tests for match statistics tracking
    - In `src/core/card-play.test.ts`, add test verifying `buildingsProduced` increments on successful card play
    - In `src/systems/building-system.test.ts`, add test verifying `unitsProduced` increments on unit spawn
    - In `src/systems/combat-system.test.ts`, add test verifying `totalDamageDealt` increments by correct damage amount
    - In `src/core/game-session.test.ts`, add test verifying `matchStatistics` is initialized with zeroed counters
    - _Requirements: 10.3_

  - [ ]* 16.9 Write unit tests for victory scene results table rendering
    - In `src/scenes/victory-scene.test.ts`, add tests verifying:
      - Results table renders all four statistics rows (Buildings Produced, Units Produced, Total Damage Dealt, Game Length)
      - Player values appear on left, AI values on right
      - Winner indicator is displayed for the winning player
      - No winner indicator is shown for a draw
      - Game length is formatted as mm:ss
    - _Requirements: 10.3, 10.4, 10.5_

- [x] 17. Checkpoint - Match statistics and results table verification
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation
- Property tests validate universal correctness properties from the design document (36 properties)
- Unit tests validate specific examples and edge cases
- The game uses TypeScript with PixiJS for rendering and fast-check for property-based testing
- All data files (attributes.json, castle-types.json, maps.json) are created in task 1.5
- localStorage persistence is implemented in task 1.7
- The AI operates under the same constraints as the player (no cheating)
- Tasks 14.x address the castle auto-placement refactor and waiting-for-first-card state
- Tasks 16.x add match statistics tracking and the battle end results table feature

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.5"] },
    { "id": 2, "tasks": ["1.3", "1.7"] },
    { "id": 3, "tasks": ["1.4", "1.6", "1.8"] },
    { "id": 4, "tasks": ["2.1", "2.5"] },
    { "id": 5, "tasks": ["2.2", "2.3", "2.6"] },
    { "id": 6, "tasks": ["2.4"] },
    { "id": 7, "tasks": ["4.1", "4.5", "4.10", "4.11", "4.13"] },
    { "id": 8, "tasks": ["4.2", "4.3", "4.6", "4.8", "4.12", "4.14"] },
    { "id": 9, "tasks": ["4.4", "4.7", "4.9"] },
    { "id": 10, "tasks": ["6.1", "6.2"] },
    { "id": 11, "tasks": ["7.1", "7.2"] },
    { "id": 12, "tasks": ["7.3"] },
    { "id": 13, "tasks": ["9.1"] },
    { "id": 14, "tasks": ["9.2", "9.3"] },
    { "id": 15, "tasks": ["10.1"] },
    { "id": 16, "tasks": ["10.2", "10.3", "10.4", "10.5"] },
    { "id": 17, "tasks": ["10.6", "10.7"] },
    { "id": 18, "tasks": ["12.1", "12.2"] },
    { "id": 19, "tasks": ["12.3"] },
    { "id": 20, "tasks": ["14.1"] },
    { "id": 21, "tasks": ["14.2", "14.3"] },
    { "id": 22, "tasks": ["14.4"] },
    { "id": 23, "tasks": ["14.5", "14.6", "14.7"] },
    { "id": 24, "tasks": ["16.1"] },
    { "id": 25, "tasks": ["16.2", "16.3", "16.4", "16.5"] },
    { "id": 26, "tasks": ["16.6", "16.7"] },
    { "id": 27, "tasks": ["16.8", "16.9"] }
  ]
}
```
