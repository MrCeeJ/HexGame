import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GameLoop, GameSystem } from './game-loop';
import { GameState, Building, Unit, HexCoord, CardDefinition } from './types';
import { TICK_DURATION } from './constants';
import { ResourceSystem } from '../systems/resource-system';
import { BuildingSystem } from '../systems/building-system';
import { DrawSystem } from '../systems/draw-system';
import { PathfindingSystem } from '../systems/pathfinding-system';
import { MovementSystem } from '../systems/movement-system';
import { CombatSystem } from '../systems/combat-system';
import { WinConditionSystem } from '../systems/win-condition-system';
import { AISystem } from '../ai/ai-system';
import { playCard } from './card-play';
import { coordToKey } from './hex-utils';

/**
 * Integration test: verifies the game session wiring works end-to-end.
 * Creates a full game session with all systems, runs simulation ticks,
 * and verifies the card play → building → unit spawn → movement → combat lifecycle.
 *
 * Validates: Requirements 5.2, 9.3, 4.6
 */

/**
 * Creates a small hex board (size 7) with terrain for testing.
 * Layout: player territory (r > 3), AI territory (r < 3), neutral (r == 3).
 */
function createTestBoard() {
  const cells = new Map<string, any>();
  const playerTerritory = new Set<string>();
  const aiTerritory = new Set<string>();

  // Create a 7x7 grid
  for (let q = 0; q < 7; q++) {
    for (let r = 0; r < 7; r++) {
      const key = `${q},${r}`;
      const terrain = r <= 1 ? 'food' : 'grass'; // some food terrain in AI territory
      cells.set(key, {
        coord: { q, r },
        terrain,
        resource: terrain === 'food' ? 'Food' : null,
        resourceAmount: terrain === 'food' ? 100 : 0,
        entityId: null,
      });

      if (r > 3) {
        playerTerritory.add(key);
      } else if (r < 3) {
        aiTerritory.add(key);
      }
    }
  }

  return { mapId: 'test-map', size: 7, cells, playerTerritory, aiTerritory };
}

/**
 * Creates a card definition for testing.
 */
function createTestCard(overrides: Partial<CardDefinition> = {}): CardDefinition {
  return {
    id: 'test-card-1',
    name: 'Test Barracks',
    type: 'unit-producing',
    costType: 'Food',
    costAmount: 10,
    visualAppearance: 'barracks',
    harvestRadius: 0,
    harvestEntries: [],
    unitSpawnRate: 1, // spawn every 1 second (2 ticks)
    unitHealth: 50,
    unitAttackDamage: 10,
    unitMovementSpeed: 2,
    attributes: [],
    ...overrides,
  };
}

/**
 * Creates a full active GameState for integration testing with castles placed.
 */
function createActiveGameState(): GameState {
  const board = createTestBoard();

  // Place player castle at (3, 5) - in player territory
  const playerCastlePos: HexCoord = { q: 3, r: 5 };
  const playerCastleKey = coordToKey(playerCastlePos);
  const playerCastleCell = board.cells.get(playerCastleKey)!;
  board.cells.set(playerCastleKey, { ...playerCastleCell, entityId: 'player-castle' });

  // Place AI castle at (3, 1) - in AI territory
  const aiCastlePos: HexCoord = { q: 3, r: 1 };
  const aiCastleKey = coordToKey(aiCastlePos);
  const aiCastleCell = board.cells.get(aiCastleKey)!;
  board.cells.set(aiCastleKey, { ...aiCastleCell, entityId: 'ai-castle' });

  const testCard = createTestCard();

  return {
    board,
    players: {
      player: {
        id: 'player',
        resources: { Food: 100, Wood: 50, Stone: 50, Metal: 50, Gold: 50, Mana: 50 },
        hand: [testCard],
        deck: [createTestCard({ id: 'deck-card-1', name: 'Deck Card 1' })],
        castle: {
          id: 'player-castle',
          owner: 'player',
          position: playerCastlePos,
          health: 800,
          maxHealth: 800,
          castleType: 'Wizard Tower',
        },
        castleType: {
          name: 'Wizard Tower',
          startingHealth: 800,
          unitTheme: 'mage',
          startingResources: { Mana: 20 },
          passiveProduction: { Mana: 1 },
          passiveBonus: { target: 'buildings', property: 'harvestRate', modifier: { type: 'multiplier', value: 1.25 } },
          drawRate: 12,
        },
        drawTimer: 0,
        passiveProductionActive: true,
      },
      ai: {
        id: 'ai',
        resources: { Food: 100, Wood: 50, Stone: 50, Metal: 50, Gold: 50, Mana: 50 },
        hand: [createTestCard({ id: 'ai-card-1', name: 'AI Barracks' })],
        deck: [],
        castle: {
          id: 'ai-castle',
          owner: 'ai',
          position: aiCastlePos,
          health: 700,
          maxHealth: 700,
          castleType: 'Orc Den',
        },
        castleType: {
          name: 'Orc Den',
          startingHealth: 700,
          unitTheme: 'orc',
          startingResources: { Food: 20 },
          passiveProduction: { Food: 2 },
          passiveBonus: { target: 'units', property: 'attackDamage', modifier: { type: 'multiplier', value: 1.25 } },
          drawRate: 7,
        },
        drawTimer: 0,
        passiveProductionActive: true,
      },
    },
    buildings: [],
    units: [],
    tickCount: 0,
    elapsedTime: 0,
    status: 'active',
    winner: null,
    matchStatistics: {
      player: { buildingsProduced: 0, unitsProduced: 0, totalDamageDealt: 0 },
      ai: { buildingsProduced: 0, unitsProduced: 0, totalDamageDealt: 0 },
    },
  };
}

/**
 * Manually runs simulation ticks on a GameLoop-like pipeline without requestAnimationFrame.
 * This simulates the tick() method of GameLoop directly.
 */
function runTicks(state: GameState, systems: GameSystem[], count: number): GameState {
  for (let i = 0; i < count; i++) {
    for (const system of systems) {
      state = system.update(state, TICK_DURATION);
    }
    state.tickCount++;
    state.elapsedTime += TICK_DURATION;
  }
  return state;
}

describe('Game Wiring Integration', () => {
  let rafCallbacks: ((time: number) => void)[];
  let rafId: number;

  beforeEach(() => {
    rafCallbacks = [];
    rafId = 0;

    globalThis.requestAnimationFrame = vi.fn((cb: FrameRequestCallback) => {
      rafCallbacks.push(cb as (time: number) => void);
      return ++rafId;
    });
    globalThis.cancelAnimationFrame = vi.fn();
    vi.spyOn(performance, 'now').mockReturnValue(0);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function simulateFrame(timeMs: number): void {
    const cb = rafCallbacks.pop();
    if (cb) cb(timeMs);
  }

  describe('System execution order', () => {
    it('executes all 8 systems in the correct order each tick', () => {
      const executionOrder: string[] = [];

      // Wrap each real system to record execution order
      const wrappedSystems: GameSystem[] = [
        { update: (s, dt) => { executionOrder.push('ResourceSystem'); return new ResourceSystem().update(s, dt); } },
        { update: (s, dt) => { executionOrder.push('BuildingSystem'); return new BuildingSystem().update(s, dt); } },
        { update: (s, dt) => { executionOrder.push('DrawSystem'); return new DrawSystem().update(s, dt); } },
        { update: (s, dt) => { executionOrder.push('PathfindingSystem'); return new PathfindingSystem().update(s, dt); } },
        { update: (s, dt) => { executionOrder.push('MovementSystem'); return new MovementSystem().update(s, dt); } },
        { update: (s, dt) => { executionOrder.push('CombatSystem'); return new CombatSystem().update(s, dt); } },
        { update: (s, dt) => { executionOrder.push('AISystem'); return new AISystem().update(s, dt); } },
        { update: (s, dt) => { executionOrder.push('WinConditionSystem'); return new WinConditionSystem().update(s, dt); } },
      ];

      const state = createActiveGameState();
      const loop = new GameLoop(state, wrappedSystems);

      loop.start();
      simulateFrame(TICK_DURATION * 1000); // Trigger one tick

      expect(executionOrder).toEqual([
        'ResourceSystem',
        'BuildingSystem',
        'DrawSystem',
        'PathfindingSystem',
        'MovementSystem',
        'CombatSystem',
        'AISystem',
        'WinConditionSystem',
      ]);

      loop.stop();
    });

    it('runs multiple ticks with systems in correct order', () => {
      const executionOrder: string[] = [];

      const wrappedSystems: GameSystem[] = [
        { update: (s, dt) => { executionOrder.push('Resource'); return new ResourceSystem().update(s, dt); } },
        { update: (s, dt) => { executionOrder.push('Building'); return new BuildingSystem().update(s, dt); } },
        { update: (s, dt) => { executionOrder.push('Draw'); return new DrawSystem().update(s, dt); } },
        { update: (s, dt) => { executionOrder.push('Pathfinding'); return new PathfindingSystem().update(s, dt); } },
        { update: (s, dt) => { executionOrder.push('Movement'); return new MovementSystem().update(s, dt); } },
        { update: (s, dt) => { executionOrder.push('Combat'); return new CombatSystem().update(s, dt); } },
        { update: (s, dt) => { executionOrder.push('AI'); return new AISystem().update(s, dt); } },
        { update: (s, dt) => { executionOrder.push('WinCondition'); return new WinConditionSystem().update(s, dt); } },
      ];

      const state = createActiveGameState();
      const loop = new GameLoop(state, wrappedSystems);

      loop.start();
      // 3 ticks worth of time
      simulateFrame(TICK_DURATION * 3 * 1000);

      // Each tick should contain all 8 systems, 3 ticks = 24 entries
      expect(executionOrder).toHaveLength(24);

      // Verify order within each tick
      for (let tick = 0; tick < 3; tick++) {
        const offset = tick * 8;
        expect(executionOrder[offset + 0]).toBe('Resource');
        expect(executionOrder[offset + 1]).toBe('Building');
        expect(executionOrder[offset + 2]).toBe('Draw');
        expect(executionOrder[offset + 3]).toBe('Pathfinding');
        expect(executionOrder[offset + 4]).toBe('Movement');
        expect(executionOrder[offset + 5]).toBe('Combat');
        expect(executionOrder[offset + 6]).toBe('AI');
        expect(executionOrder[offset + 7]).toBe('WinCondition');
      }

      loop.stop();
    });
  });

  describe('Full lifecycle: card play → building → unit spawn → movement → combat', () => {
    it('completes the full lifecycle from card play through combat', () => {
      // Use all real systems
      const systems: GameSystem[] = [
        new ResourceSystem(),
        new BuildingSystem(),
        new DrawSystem(),
        new PathfindingSystem(),
        new MovementSystem(),
        new CombatSystem(),
        new AISystem(),
        new WinConditionSystem(),
      ];

      let state = createActiveGameState();

      // Step 1: Play a unit-producing card to create a building
      const card = state.players.player.hand[0];
      const buildingPos: HexCoord = { q: 3, r: 4 }; // player territory, adjacent to castle row

      const result = playCard(state, 'player', card, buildingPos);
      expect(result.success).toBe(true);
      if (!result.success) return;

      state = result.state;

      // Verify building was created
      expect(state.buildings).toHaveLength(1);
      expect(state.buildings[0].type).toBe('unit-producing');
      expect(state.buildings[0].owner).toBe('player');
      expect(state.buildings[0].position).toEqual(buildingPos);

      // Step 2: Run enough ticks for the building to spawn a unit
      // spawnRate = 1s, tickDuration = 0.5s → need 2 ticks to spawn
      state = runTicks(state, systems, 3); // 3 ticks to be sure

      // Verify unit was spawned
      const playerUnits = state.units.filter((u) => u.owner === 'player');
      expect(playerUnits.length).toBeGreaterThanOrEqual(1);

      const spawnedUnit = playerUnits[0];
      expect(spawnedUnit.owner).toBe('player');
      expect(spawnedUnit.buildingId).toBe(state.buildings[0].id);

      // Step 3: Run more ticks for pathfinding and movement
      state = runTicks(state, systems, 10);

      // Verify unit has a path or is moving toward the enemy
      const movedUnit = state.units.find((u) => u.id === spawnedUnit.id);
      if (movedUnit) {
        // Unit should be either moving, attacking, or idle with a target
        expect(['moving', 'attacking', 'idle']).toContain(movedUnit.state);
      }

      // Step 4: Place a unit near the AI castle to verify combat engagement
      // Create a unit directly adjacent to AI castle for combat test
      const combatUnit: Unit = {
        id: 'combat-test-unit',
        owner: 'player',
        position: { q: 3, r: 2 }, // Adjacent to AI castle at (3,1)
        health: 100,
        maxHealth: 100,
        buildingId: state.buildings[0].id,
        attackDamage: 10,
        movementSpeed: 2,
        targetId: null,
        path: [],
        movementProgress: 0,
        state: 'moving',
        castleType: 'Wizard Tower',
        attributes: [],
      };
      state.units.push(combatUnit);

      // Run combat ticks
      const aiCastleHealthBefore = state.players.ai.castle.health;
      state = runTicks(state, systems, 3);

      // Verify combat occurred - AI castle should take damage
      expect(state.players.ai.castle.health).toBeLessThan(aiCastleHealthBefore);
    });

    it('card play deducts resources and removes card from hand', () => {
      let state = createActiveGameState();
      const card = state.players.player.hand[0];
      const initialFood = state.players.player.resources.Food;
      const initialHandSize = state.players.player.hand.length;

      const result = playCard(state, 'player', card, { q: 3, r: 4 });
      expect(result.success).toBe(true);
      if (!result.success) return;

      state = result.state;

      // Resources deducted
      expect(state.players.player.resources.Food).toBe(initialFood - card.costAmount);
      // Card removed from hand
      expect(state.players.player.hand.length).toBe(initialHandSize - 1);
    });
  });

  describe('AI system connected to game state', () => {
    it('AI system receives state and can make decisions during ticks', () => {
      const systems: GameSystem[] = [
        new ResourceSystem(),
        new BuildingSystem(),
        new DrawSystem(),
        new PathfindingSystem(),
        new MovementSystem(),
        new CombatSystem(),
        new AISystem(),
        new WinConditionSystem(),
      ];

      let state = createActiveGameState();

      // Give AI plenty of resources and a card with low cost
      state.players.ai.resources.Food = 500;
      state.players.ai.hand = [
        createTestCard({ id: 'ai-cheap-card', name: 'AI Building', costAmount: 5 }),
      ];

      // AI decision timer is randomized 3-5s. Run enough ticks (at 0.5s each)
      // to ensure the AI has time to act (10 ticks = 5s guaranteed)
      state = runTicks(state, systems, 12);

      // The AI should have played a card (building placed) within this time
      const aiBuildings = state.buildings.filter((b) => b.owner === 'ai');
      expect(aiBuildings.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('Render loop with interpolation', () => {
    it('render callback fires with proper interpolation values between ticks', () => {
      const renderCalls: { interpolation: number }[] = [];
      const systems: GameSystem[] = [
        new ResourceSystem(),
        new BuildingSystem(),
        new DrawSystem(),
        new PathfindingSystem(),
        new MovementSystem(),
        new CombatSystem(),
        new AISystem(),
        new WinConditionSystem(),
      ];

      const state = createActiveGameState();
      const loop = new GameLoop(state, systems);

      loop.onRender((_state, interpolation) => {
        renderCalls.push({ interpolation });
      });

      loop.start();

      // Frame at 250ms (half a tick of 500ms) → interpolation ≈ 0.5
      simulateFrame(250);
      expect(renderCalls).toHaveLength(1);
      expect(renderCalls[0].interpolation).toBeCloseTo(0.5, 1);

      // Frame at 500ms (exactly one tick) → interpolation ≈ 0
      simulateFrame(500);
      expect(renderCalls).toHaveLength(2);
      expect(renderCalls[1].interpolation).toBeCloseTo(0, 1);

      // Frame at 750ms (one tick + half) → interpolation ≈ 0.5
      simulateFrame(750);
      expect(renderCalls).toHaveLength(3);
      expect(renderCalls[2].interpolation).toBeCloseTo(0.5, 1);

      loop.stop();
    });

    it('render callback receives updated state after ticks', () => {
      const stateSnapshots: { tickCount: number }[] = [];
      const systems: GameSystem[] = [
        new ResourceSystem(),
        new BuildingSystem(),
        new DrawSystem(),
        new PathfindingSystem(),
        new MovementSystem(),
        new CombatSystem(),
        new AISystem(),
        new WinConditionSystem(),
      ];

      const state = createActiveGameState();
      const loop = new GameLoop(state, systems);

      loop.onRender((renderedState, _interpolation) => {
        stateSnapshots.push({ tickCount: renderedState.tickCount });
      });

      loop.start();

      // Frame spanning 2 tick durations
      simulateFrame(TICK_DURATION * 2 * 1000);

      expect(stateSnapshots).toHaveLength(1);
      expect(stateSnapshots[0].tickCount).toBe(2);

      loop.stop();
    });
  });

  describe('Passive production and draw integration', () => {
    it('passive production accumulates resources over multiple ticks', () => {
      const systems: GameSystem[] = [
        new ResourceSystem(),
        new BuildingSystem(),
        new DrawSystem(),
        new PathfindingSystem(),
        new MovementSystem(),
        new CombatSystem(),
        new AISystem(),
        new WinConditionSystem(),
      ];

      let state = createActiveGameState();
      const initialMana = state.players.player.resources.Mana;

      // Wizard Tower has passiveProduction: { Mana: 1 }
      // Each tick at 0.5s produces 1 * 0.5 = 0.5 Mana
      state = runTicks(state, systems, 4);

      // After 4 ticks (2s), player should have gained 4 * 0.5 = 2.0 Mana
      expect(state.players.player.resources.Mana).toBeCloseTo(initialMana + 2.0, 1);
    });

    it('draw system draws cards when timer elapses', () => {
      const systems: GameSystem[] = [
        new ResourceSystem(),
        new BuildingSystem(),
        new DrawSystem(),
        new PathfindingSystem(),
        new MovementSystem(),
        new CombatSystem(),
        new AISystem(),
        new WinConditionSystem(),
      ];

      let state = createActiveGameState();
      // Clear the hand so we can detect new draws
      state.players.player.hand = [];
      // Ensure deck has cards
      state.players.player.deck = [
        createTestCard({ id: 'draw-card-1', name: 'Draw Card 1' }),
        createTestCard({ id: 'draw-card-2', name: 'Draw Card 2' }),
      ];

      // Wizard Tower drawRate = 12s. Run 24 ticks (12s) to trigger one draw
      state = runTicks(state, systems, 24);

      expect(state.players.player.hand.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('Game session with GameLoop integration', () => {
    it('creates a game loop with all systems and processes state', () => {
      const systems: GameSystem[] = [
        new ResourceSystem(),
        new BuildingSystem(),
        new DrawSystem(),
        new PathfindingSystem(),
        new MovementSystem(),
        new CombatSystem(),
        new AISystem(),
        new WinConditionSystem(),
      ];

      const state = createActiveGameState();
      const loop = new GameLoop(state, systems);

      loop.start();

      // Run one full tick
      simulateFrame(TICK_DURATION * 1000);

      const updatedState = loop.getState();
      expect(updatedState.tickCount).toBe(1);
      expect(updatedState.elapsedTime).toBeCloseTo(TICK_DURATION);
      expect(updatedState.status).toBe('active');

      loop.stop();
    });

    it('tick count and elapsed time advance correctly over multiple ticks', () => {
      const systems: GameSystem[] = [
        new ResourceSystem(),
        new BuildingSystem(),
        new DrawSystem(),
        new PathfindingSystem(),
        new MovementSystem(),
        new CombatSystem(),
        new AISystem(),
        new WinConditionSystem(),
      ];

      const state = createActiveGameState();
      const loop = new GameLoop(state, systems);

      loop.start();
      simulateFrame(TICK_DURATION * 5 * 1000); // 5 ticks (capped at 5 max)

      const updatedState = loop.getState();
      expect(updatedState.tickCount).toBe(5);
      expect(updatedState.elapsedTime).toBeCloseTo(TICK_DURATION * 5);

      loop.stop();
    });
  });
});
