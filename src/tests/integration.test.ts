import { describe, it, expect } from 'vitest';
import { GameState, HexCoord, Unit, CardDefinition, PlayerId } from '../core/types';
import { TICK_DURATION } from '../core/constants';
import { coordToKey } from '../core/hex-utils';
import { ResourceSystem } from '../systems/resource-system';
import { BuildingSystem } from '../systems/building-system';
import { DrawSystem } from '../systems/draw-system';
import { PathfindingSystem } from '../systems/pathfinding-system';
import { MovementSystem } from '../systems/movement-system';
import { CombatSystem } from '../systems/combat-system';
import { WinConditionSystem } from '../systems/win-condition-system';
import { AISystem } from '../ai/ai-system';
import { GameSystem } from '../core/game-loop';
import { playCard } from '../core/card-play';

/**
 * Integration tests for full game tick and win condition flows.
 *
 * Validates: Requirements 5.2, 9.3, 10.2
 */

// === Test Utilities ===

function createTestBoard() {
  const cells = new Map<string, any>();
  const playerTerritory = new Set<string>();
  const aiTerritory = new Set<string>();

  for (let q = 0; q < 7; q++) {
    for (let r = 0; r < 7; r++) {
      const key = `${q},${r}`;
      const terrain = r <= 1 ? 'food' : 'grass';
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
    unitSpawnRate: 1,
    unitHealth: 50,
    unitAttackDamage: 10,
    unitMovementSpeed: 2,
    attributes: [],
    ...overrides,
  };
}

function createActiveGameState(): GameState {
  const board = createTestBoard();

  const playerCastlePos: HexCoord = { q: 3, r: 5 };
  const playerCastleKey = coordToKey(playerCastlePos);
  const playerCastleCell = board.cells.get(playerCastleKey)!;
  board.cells.set(playerCastleKey, { ...playerCastleCell, entityId: 'player-castle' });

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

function allSystems(): GameSystem[] {
  return [
    new ResourceSystem(),
    new BuildingSystem(),
    new DrawSystem(),
    new PathfindingSystem(),
    new MovementSystem(),
    new CombatSystem(),
    new AISystem(),
    new WinConditionSystem(),
  ];
}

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

/**
 * Creates a player unit positioned adjacent to the AI castle, already in attacking state.
 * The unit is pre-engaged with the AI castle (simulating arrival after movement).
 */
function createUnitAdjacentToAiCastle(id: string, attackDamage: number): Unit {
  return {
    id,
    owner: 'player',
    position: { q: 3, r: 2 }, // adjacent to AI castle at (3,1)
    health: 200,
    maxHealth: 200,
    buildingId: 'test-building',
    attackDamage,
    movementSpeed: 2,
    targetId: 'ai-castle',
    path: [],
    movementProgress: 0,
    state: 'attacking',
    castleType: 'Wizard Tower',
    attributes: [],
  };
}

/**
 * Creates an AI unit positioned adjacent to the player castle, already in attacking state.
 * The unit is pre-engaged with the player castle (simulating arrival after movement).
 */
function createUnitAdjacentToPlayerCastle(id: string, attackDamage: number): Unit {
  return {
    id,
    owner: 'ai',
    position: { q: 3, r: 4 }, // adjacent to player castle at (3,5)
    health: 200,
    maxHealth: 200,
    buildingId: 'test-ai-building',
    attackDamage,
    movementSpeed: 2,
    targetId: 'player-castle',
    path: [],
    movementProgress: 0,
    state: 'attacking',
    castleType: 'Orc Den',
    attributes: [],
  };
}

// === Tests ===

describe('Integration: Win Condition Flow', () => {
  it('player units destroy AI castle → game ends with winner=player', () => {
    const systems = allSystems();
    let state = createActiveGameState();

    // Set AI castle to low health so it can be destroyed quickly
    state.players.ai.castle.health = 25;

    // Place a strong player unit adjacent to the AI castle
    state.units.push(createUnitAdjacentToAiCastle('player-unit-1', 10));

    // Disable AI from playing cards (empty hand & deck) to keep test predictable
    state.players.ai.hand = [];
    state.players.ai.deck = [];

    // Run ticks - combat deals 10 damage per tick, castle has 25 HP → destroyed in 3 ticks
    state = runTicks(state, systems, 5);

    expect(state.status).toBe('ended');
    expect(state.winner).toBe('player');
    expect(state.players.ai.castle.health).toBeLessThanOrEqual(0);
  });

  it('AI units destroy player castle → game ends with winner=ai', () => {
    const systems = allSystems();
    let state = createActiveGameState();

    // Set player castle to low health
    state.players.player.castle.health = 20;

    // Place a strong AI unit adjacent to the player castle
    state.units.push(createUnitAdjacentToPlayerCastle('ai-unit-1', 10));

    // Disable AI card play
    state.players.ai.hand = [];
    state.players.ai.deck = [];

    // Run ticks - 10 damage per tick, 20 HP → destroyed in 2 ticks
    state = runTicks(state, systems, 4);

    expect(state.status).toBe('ended');
    expect(state.winner).toBe('ai');
    expect(state.players.player.castle.health).toBeLessThanOrEqual(0);
  });

  it('both castles destroyed in the same tick → game ends with draw', () => {
    const systems = allSystems();
    let state = createActiveGameState();

    // Set both castles to the same low HP so they die in the same tick
    state.players.player.castle.health = 10;
    state.players.ai.castle.health = 10;

    // Place units adjacent to each enemy castle with enough damage to kill in 1 tick
    state.units.push(createUnitAdjacentToAiCastle('player-unit-1', 15));
    state.units.push(createUnitAdjacentToPlayerCastle('ai-unit-1', 15));

    // Disable AI card play
    state.players.ai.hand = [];
    state.players.ai.deck = [];

    // Run a single tick - both castles should take lethal damage simultaneously
    state = runTicks(state, systems, 2);

    expect(state.status).toBe('ended');
    expect(state.winner).toBe('draw');
    expect(state.players.player.castle.health).toBeLessThanOrEqual(0);
    expect(state.players.ai.castle.health).toBeLessThanOrEqual(0);
  });
});

describe('Integration: Complete Game Flow from Castle Placement Through Game End', () => {
  it('full flow: card play → building → unit spawn → movement → combat → castle destruction', () => {
    const systems = allSystems();
    let state = createActiveGameState();

    // Lower AI castle health so the test completes in reasonable ticks
    state.players.ai.castle.health = 30;

    // Disable AI from interfering with the test
    state.players.ai.hand = [];
    state.players.ai.deck = [];

    // Step 1: Play a unit-producing card
    const card = state.players.player.hand[0];
    const buildingPos: HexCoord = { q: 3, r: 4 };

    const result = playCard(state, 'player', card, buildingPos);
    expect(result.success).toBe(true);
    if (!result.success) return;
    state = result.state;

    expect(state.buildings).toHaveLength(1);
    expect(state.buildings[0].owner).toBe('player');

    // Step 2: Run ticks to spawn units (spawnRate=1s → every 2 ticks)
    state = runTicks(state, systems, 4);

    const playerUnits = state.units.filter((u) => u.owner === 'player');
    expect(playerUnits.length).toBeGreaterThanOrEqual(1);

    // Step 3: Run many ticks to allow units to path toward and attack the AI castle.
    // Distance from building at (3,4) to AI castle at (3,1) is 3 hexes.
    // Units spawn adjacent to building, then need to traverse ~2-3 hexes.
    // Movement speed is 2 cells/s. At 0.5s ticks, that's 1 cell/tick.
    // Plus combat time: 30 HP / 10 dmg = 3 ticks to destroy.
    // Total: spawn + movement + combat ≈ 10-15 ticks conservatively. Use 40 to be safe.
    state = runTicks(state, systems, 40);

    // The game should have ended with the player winning
    expect(state.status).toBe('ended');
    expect(state.winner).toBe('player');
  });

  it('game stops processing combat after ending', () => {
    const systems = allSystems();
    let state = createActiveGameState();

    // End the game immediately
    state.players.ai.castle.health = 5;
    state.units.push(createUnitAdjacentToAiCastle('player-unit-1', 10));

    // Run enough ticks to end the game
    state = runTicks(state, systems, 2);
    expect(state.status).toBe('ended');

    // Record castle health after game ended
    const healthAfterEnd = state.players.ai.castle.health;

    // Run more ticks - nothing should change since game is ended
    state = runTicks(state, systems, 5);
    expect(state.players.ai.castle.health).toBe(healthAfterEnd);
    expect(state.status).toBe('ended');
  });
});
