import { describe, it, expect } from 'vitest';
import { PathfindingSystem } from './pathfinding-system';
import type { GameState, HexBoard, HexCell, PlayerState, Castle, Building, Unit, PlayerId, ResourcePool } from '../core/types';
import { coordToKey } from '../core/hex-utils';

/**
 * Unit tests for the PathfindingSystem.
 *
 * Validates: Requirements 8.1, 8.5
 */

// === Test Helpers ===

function makeResourcePool(overrides: Partial<ResourcePool> = {}): ResourcePool {
  return { Food: 0, Wood: 0, Stone: 0, Metal: 0, Gold: 0, Mana: 0, ...overrides };
}

function makeCastle(owner: PlayerId, position: { q: number; r: number }, id = `castle-${owner}`): Castle {
  return {
    id,
    owner,
    position,
    health: 1000,
    maxHealth: 1000,
    castleType: 'Wizard Tower',
  };
}

function makeUnit(
  owner: PlayerId,
  position: { q: number; r: number },
  overrides: Partial<Unit> = {}
): Unit {
  return {
    id: `unit-${owner}-${position.q}-${position.r}`,
    owner,
    position,
    health: 100,
    maxHealth: 100,
    buildingId: 'building-1',
    attackDamage: 10,
    movementSpeed: 1,
    targetId: null,
    path: [],
    movementProgress: 0,
    state: 'idle',
    castleType: 'Wizard Tower',
    attributes: [],
    ...overrides,
  };
}

function makeBuilding(
  owner: PlayerId,
  position: { q: number; r: number },
  overrides: Partial<Building> = {}
): Building {
  return {
    id: `building-${owner}-${position.q}-${position.r}`,
    owner,
    position,
    health: 200,
    maxHealth: 200,
    cardId: 'card-1',
    type: 'resource',
    harvestRadius: 2,
    harvestEntries: [],
    spawnRate: 0,
    spawnTimer: 0,
    occupiedCells: [position],
    attributes: [],
    ...overrides,
  };
}

function makeBoard(size: number, occupiedCells: Map<string, string> = new Map()): HexBoard {
  const cells = new Map<string, HexCell>();
  const half = Math.floor(size / 2);

  for (let q = -half; q <= half; q++) {
    for (let r = -half; r <= half; r++) {
      const key = coordToKey({ q, r });
      cells.set(key, {
        coord: { q, r },
        terrain: 'grass',
        resource: null,
        resourceAmount: 0,
        entityId: occupiedCells.get(key) || null,
      });
    }
  }

  return {
    mapId: 'test-map',
    size,
    cells,
    playerTerritory: new Set(),
    aiTerritory: new Set(),
  };
}

function makeGameState(overrides: Partial<GameState> = {}): GameState {
  const playerCastle = makeCastle('player', { q: 0, r: 5 });
  const aiCastle = makeCastle('ai', { q: 0, r: -5 });

  const occupiedCells = new Map<string, string>();
  occupiedCells.set(coordToKey(playerCastle.position), playerCastle.id);
  occupiedCells.set(coordToKey(aiCastle.position), aiCastle.id);

  const board = makeBoard(11, occupiedCells);

  const playerState: PlayerState = {
    id: 'player',
    resources: makeResourcePool(),
    hand: [],
    deck: [],
    castle: playerCastle,
    castleType: {
      name: 'Wizard Tower',
      startingHealth: 800,
      unitTheme: 'mage',
      startingResources: {},
      passiveProduction: {},
      passiveBonus: { target: 'buildings', property: 'harvestRate', modifier: { type: 'multiplier', value: 1.25 } },
      drawRate: 12,
    },
    drawTimer: 0,
    passiveProductionActive: true,
  };

  const aiState: PlayerState = {
    id: 'ai',
    resources: makeResourcePool(),
    hand: [],
    deck: [],
    castle: aiCastle,
    castleType: {
      name: 'Wizard Tower',
      startingHealth: 800,
      unitTheme: 'mage',
      startingResources: {},
      passiveProduction: {},
      passiveBonus: { target: 'buildings', property: 'harvestRate', modifier: { type: 'multiplier', value: 1.25 } },
      drawRate: 12,
    },
    drawTimer: 0,
    passiveProductionActive: true,
  };

  return {
    board,
    players: { player: playerState, ai: aiState },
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
    ...overrides,
  };
}

// === Tests ===

describe('PathfindingSystem', () => {
  const system = new PathfindingSystem();

  describe('target selection', () => {
    it('should target the nearest enemy entity', () => {
      const unit = makeUnit('player', { q: 0, r: 0 });
      const nearBuilding = makeBuilding('ai', { q: 0, r: -2 });
      const farBuilding = makeBuilding('ai', { q: 0, r: -4 });

      const occupiedCells = new Map<string, string>();
      occupiedCells.set(coordToKey(nearBuilding.position), nearBuilding.id);
      occupiedCells.set(coordToKey(farBuilding.position), farBuilding.id);
      occupiedCells.set('0,5', 'castle-player');
      occupiedCells.set('0,-5', 'castle-ai');

      const state = makeGameState({
        board: makeBoard(11, occupiedCells),
        buildings: [nearBuilding, farBuilding],
        units: [unit],
      });

      const result = system.update(state, 0.5);
      const updatedUnit = result.units[0];

      expect(updatedUnit.targetId).toBe(nearBuilding.id);
      expect(updatedUnit.state).toBe('moving');
      expect(updatedUnit.path.length).toBeGreaterThan(0);
    });

    it('should prefer Buildings over Units when equidistant', () => {
      const unit = makeUnit('player', { q: 0, r: 0 });
      // Place building and enemy unit at same distance (2 hex away)
      const enemyBuilding = makeBuilding('ai', { q: 2, r: 0 });
      const enemyUnit = makeUnit('ai', { q: -2, r: 0 }, { id: 'enemy-unit-1' });

      const occupiedCells = new Map<string, string>();
      occupiedCells.set(coordToKey(enemyBuilding.position), enemyBuilding.id);
      occupiedCells.set('0,5', 'castle-player');
      occupiedCells.set('0,-5', 'castle-ai');

      const state = makeGameState({
        board: makeBoard(11, occupiedCells),
        buildings: [enemyBuilding],
        units: [unit, enemyUnit],
      });

      const result = system.update(state, 0.5);
      const updatedUnit = result.units[0];

      // Should prefer building over unit
      expect(updatedUnit.targetId).toBe(enemyBuilding.id);
    });

    it('should fall back to enemy castle if no other enemies', () => {
      const unit = makeUnit('player', { q: 0, r: 0 });

      const occupiedCells = new Map<string, string>();
      occupiedCells.set('0,5', 'castle-player');
      occupiedCells.set('0,-5', 'castle-ai');

      const state = makeGameState({
        board: makeBoard(11, occupiedCells),
        buildings: [],
        units: [unit],
      });

      const result = system.update(state, 0.5);
      const updatedUnit = result.units[0];

      expect(updatedUnit.targetId).toBe('castle-ai');
      expect(updatedUnit.state).toBe('moving');
    });
  });

  describe('A* pathfinding', () => {
    it('should compute a valid path to a cell adjacent to the target', () => {
      const unit = makeUnit('player', { q: 0, r: 0 });
      const enemyBuilding = makeBuilding('ai', { q: 0, r: -3 });

      const occupiedCells = new Map<string, string>();
      occupiedCells.set(coordToKey(enemyBuilding.position), enemyBuilding.id);
      occupiedCells.set('0,5', 'castle-player');
      occupiedCells.set('0,-5', 'castle-ai');

      const state = makeGameState({
        board: makeBoard(11, occupiedCells),
        buildings: [enemyBuilding],
        units: [unit],
      });

      const result = system.update(state, 0.5);
      const updatedUnit = result.units[0];

      expect(updatedUnit.path.length).toBe(2); // Should be 2 steps (0,0 -> 0,-1 -> 0,-2)
      // Last step should be adjacent to the target
      const lastStep = updatedUnit.path[updatedUnit.path.length - 1];
      const dx = Math.abs(lastStep.q - enemyBuilding.position.q);
      const dr = Math.abs(lastStep.r - enemyBuilding.position.r);
      const ds = Math.abs((lastStep.q + lastStep.r) - (enemyBuilding.position.q + enemyBuilding.position.r));
      const dist = Math.max(dx, dr, ds);
      expect(dist).toBe(1);
    });

    it('should navigate around obstacles', () => {
      const unit = makeUnit('player', { q: 0, r: 0 });
      // Place a wall of buildings blocking the direct path
      const blocker1 = makeBuilding('player', { q: -1, r: -1 }, { id: 'blocker-1' });
      const blocker2 = makeBuilding('player', { q: 0, r: -1 }, { id: 'blocker-2' });
      const blocker3 = makeBuilding('player', { q: 1, r: -1 }, { id: 'blocker-3' });
      const enemyBuilding = makeBuilding('ai', { q: 0, r: -3 });

      const occupiedCells = new Map<string, string>();
      occupiedCells.set(coordToKey(blocker1.position), blocker1.id);
      occupiedCells.set(coordToKey(blocker2.position), blocker2.id);
      occupiedCells.set(coordToKey(blocker3.position), blocker3.id);
      occupiedCells.set(coordToKey(enemyBuilding.position), enemyBuilding.id);
      occupiedCells.set('0,5', 'castle-player');
      occupiedCells.set('0,-5', 'castle-ai');

      const state = makeGameState({
        board: makeBoard(11, occupiedCells),
        buildings: [blocker1, blocker2, blocker3, enemyBuilding],
        units: [unit],
      });

      const result = system.update(state, 0.5);
      const updatedUnit = result.units[0];

      // Should still find a path (going around the blockers)
      expect(updatedUnit.state).toBe('moving');
      expect(updatedUnit.path.length).toBeGreaterThan(2);
    });

    it('should set unit to idle when path cannot be found (1000+ nodes)', () => {
      // Create a very small board where the target is completely walled off
      const unit = makeUnit('player', { q: 0, r: 0 });
      const enemyBuilding = makeBuilding('ai', { q: 0, r: -3 });

      // Wall off the enemy building completely
      const blockers: Building[] = [
        makeBuilding('player', { q: -1, r: -2 }, { id: 'b1' }),
        makeBuilding('player', { q: 0, r: -2 }, { id: 'b2' }),
        makeBuilding('player', { q: 1, r: -3 }, { id: 'b3' }),
        makeBuilding('player', { q: -1, r: -3 }, { id: 'b4' }),
        makeBuilding('player', { q: 0, r: -4 }, { id: 'b5' }),
        makeBuilding('player', { q: 1, r: -4 }, { id: 'b6' }),
      ];

      const occupiedCells = new Map<string, string>();
      occupiedCells.set(coordToKey(enemyBuilding.position), enemyBuilding.id);
      for (const b of blockers) {
        occupiedCells.set(coordToKey(b.position), b.id);
      }
      occupiedCells.set('0,5', 'castle-player');
      occupiedCells.set('0,-5', 'castle-ai');

      const state = makeGameState({
        board: makeBoard(11, occupiedCells),
        buildings: [...blockers, enemyBuilding],
        units: [unit],
      });

      const result = system.update(state, 0.5);
      const updatedUnit = result.units[0];

      // Should be idle since no path available (either walled off or 1000 node limit)
      expect(updatedUnit.state).toBe('idle');
      expect(updatedUnit.path).toEqual([]);
    });

    it('should not change units in attacking state', () => {
      const unit = makeUnit('player', { q: 0, r: 0 }, {
        state: 'attacking',
        targetId: 'some-target',
        path: [],
      });

      const state = makeGameState({
        units: [unit],
      });

      const result = system.update(state, 0.5);
      const updatedUnit = result.units[0];

      expect(updatedUnit.state).toBe('attacking');
      expect(updatedUnit.targetId).toBe('some-target');
    });
  });

  describe('path correctness', () => {
    it('should produce a path where each step is adjacent to the previous', () => {
      const unit = makeUnit('player', { q: 0, r: 0 });
      const enemyBuilding = makeBuilding('ai', { q: 3, r: -2 });

      const occupiedCells = new Map<string, string>();
      occupiedCells.set(coordToKey(enemyBuilding.position), enemyBuilding.id);
      occupiedCells.set('0,5', 'castle-player');
      occupiedCells.set('0,-5', 'castle-ai');

      const state = makeGameState({
        board: makeBoard(11, occupiedCells),
        buildings: [enemyBuilding],
        units: [unit],
      });

      const result = system.update(state, 0.5);
      const updatedUnit = result.units[0];

      // Verify each step is adjacent to the previous
      let prev = unit.position;
      for (const step of updatedUnit.path) {
        const dq = Math.abs(step.q - prev.q);
        const dr = Math.abs(step.r - prev.r);
        const ds = Math.abs((step.q + step.r) - (prev.q + prev.r));
        const dist = Math.max(dq, dr, ds);
        expect(dist).toBe(1);
        prev = step;
      }
    });

    it('should return empty path when unit is already adjacent to target', () => {
      const unit = makeUnit('player', { q: 0, r: -2 }); // already adjacent to enemy
      const enemyBuilding = makeBuilding('ai', { q: 0, r: -3 });

      const occupiedCells = new Map<string, string>();
      occupiedCells.set(coordToKey(enemyBuilding.position), enemyBuilding.id);
      occupiedCells.set('0,5', 'castle-player');
      occupiedCells.set('0,-5', 'castle-ai');

      const state = makeGameState({
        board: makeBoard(11, occupiedCells),
        buildings: [enemyBuilding],
        units: [unit],
      });

      const result = system.update(state, 0.5);
      const updatedUnit = result.units[0];

      // Unit is at 0,-2 which is adjacent to 0,-3 - path should be empty
      expect(updatedUnit.path).toEqual([]);
      expect(updatedUnit.targetId).toBe(enemyBuilding.id);
    });
  });
});
