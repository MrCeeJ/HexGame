import { describe, it, expect } from 'vitest';
import { MovementSystem } from './movement-system';
import {
  GameState,
  Unit,
  HexBoard,
  HexCell,
  PlayerState,
  Castle,
  ResourcePool,
  CastleTypeDefinition,
  PlayerId,
  Building,
} from '../core/types';

function makeResourcePool(overrides: Partial<ResourcePool> = {}): ResourcePool {
  return { Food: 0, Wood: 0, Stone: 0, Metal: 0, Gold: 0, Mana: 0, ...overrides };
}

function makeCastleType(overrides: Partial<CastleTypeDefinition> = {}): CastleTypeDefinition {
  return {
    name: 'Wizard Tower',
    startingHealth: 800,
    unitTheme: 'mage',
    startingResources: {},
    passiveProduction: {},
    passiveBonus: { target: 'buildings', property: 'harvestRate', modifier: { type: 'multiplier', value: 1.0 } },
    drawRate: 12,
    ...overrides,
  };
}

function makeCastle(owner: PlayerId, position = { q: 0, r: owner === 'player' ? 5 : -5 }): Castle {
  return {
    id: `${owner}-castle`,
    owner,
    position,
    health: 800,
    maxHealth: 800,
    castleType: 'Wizard Tower',
  };
}

function makePlayerState(id: PlayerId, overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    id,
    resources: makeResourcePool(),
    hand: [],
    deck: [],
    castle: makeCastle(id),
    castleType: makeCastleType(),
    drawTimer: 0,
    passiveProductionActive: true,
    ...overrides,
  };
}

function makeBoard(cells: [number, number, string][]): HexBoard {
  const cellMap = new Map<string, HexCell>();
  for (const [q, r, terrain] of cells) {
    const key = `${q},${r}`;
    cellMap.set(key, {
      coord: { q, r },
      terrain: terrain as HexCell['terrain'],
      resource: null,
      resourceAmount: 100,
      entityId: null,
    });
  }
  return {
    mapId: 'test-map',
    size: 11,
    cells: cellMap,
    playerTerritory: new Set(),
    aiTerritory: new Set(),
  };
}

function makeUnit(overrides: Partial<Unit> = {}): Unit {
  return {
    id: 'unit-1',
    owner: 'player',
    position: { q: 0, r: 0 },
    health: 50,
    maxHealth: 50,
    buildingId: 'building-1',
    attackDamage: 10,
    movementSpeed: 2, // 2 hex cells per second
    targetId: null,
    path: [],
    movementProgress: 0,
    state: 'moving',
    castleType: 'Wizard Tower',
    attributes: [],
    ...overrides,
  };
}

function makeBuilding(overrides: Partial<Building> = {}): Building {
  return {
    id: 'building-1',
    owner: 'ai',
    position: { q: 3, r: 0 },
    health: 100,
    maxHealth: 100,
    cardId: 'card-1',
    type: 'resource',
    harvestRadius: 1,
    harvestEntries: [],
    spawnRate: 0,
    spawnTimer: 0,
    occupiedCells: [{ q: 3, r: 0 }],
    attributes: [],
    ...overrides,
  };
}

function makeGameState(overrides: Partial<GameState> = {}): GameState {
  return {
    board: makeBoard([]),
    players: {
      player: makePlayerState('player'),
      ai: makePlayerState('ai'),
    },
    buildings: [],
    units: [],
    tickCount: 1,
    elapsedTime: 0.5,
    status: 'active',
    winner: null,
    matchStatistics: {
      player: { buildingsProduced: 0, unitsProduced: 0, totalDamageDealt: 0 },
      ai: { buildingsProduced: 0, unitsProduced: 0, totalDamageDealt: 0 },
    },
    ...overrides,
  };
}

describe('MovementSystem', () => {
  const system = new MovementSystem();
  const tickDelta = 0.5;

  describe('basic movement along path', () => {
    it('advances movementProgress by movementSpeed * tickDelta', () => {
      const unit = makeUnit({
        position: { q: 0, r: 0 },
        movementSpeed: 2,
        path: [{ q: 1, r: 0 }, { q: 2, r: 0 }],
        movementProgress: 0,
      });
      const state = makeGameState({ units: [unit] });

      // tickDelta=0.5, speed=2 => progress += 1.0
      // progress reaches 1.0, move to first cell in path
      const result = system.update(state, tickDelta);
      const updatedUnit = result.units[0];

      // Should have moved to (1,0) and have remaining path [(2,0)]
      expect(updatedUnit.position).toEqual({ q: 1, r: 0 });
      expect(updatedUnit.path).toEqual([{ q: 2, r: 0 }]);
      expect(updatedUnit.movementProgress).toBe(0);
    });

    it('moves multiple cells when progress exceeds multiple steps', () => {
      const unit = makeUnit({
        position: { q: 0, r: 0 },
        movementSpeed: 4, // 4 cells/second
        path: [{ q: 1, r: 0 }, { q: 2, r: 0 }, { q: 3, r: 0 }],
        movementProgress: 0,
      });
      const state = makeGameState({ units: [unit] });

      // tickDelta=0.5, speed=4 => progress += 2.0
      // Should move 2 cells
      const result = system.update(state, tickDelta);
      const updatedUnit = result.units[0];

      expect(updatedUnit.position).toEqual({ q: 2, r: 0 });
      expect(updatedUnit.path).toEqual([{ q: 3, r: 0 }]);
      expect(updatedUnit.movementProgress).toBe(0);
    });

    it('carries over fractional progress between ticks', () => {
      const unit = makeUnit({
        position: { q: 0, r: 0 },
        movementSpeed: 3, // 3 cells/second
        path: [{ q: 1, r: 0 }, { q: 2, r: 0 }, { q: 3, r: 0 }],
        movementProgress: 0,
      });
      const state = makeGameState({ units: [unit] });

      // tickDelta=0.5, speed=3 => progress += 1.5
      // Moves 1 cell, remaining progress = 0.5
      const result = system.update(state, tickDelta);
      const updatedUnit = result.units[0];

      expect(updatedUnit.position).toEqual({ q: 1, r: 0 });
      expect(updatedUnit.path).toEqual([{ q: 2, r: 0 }, { q: 3, r: 0 }]);
      expect(updatedUnit.movementProgress).toBeCloseTo(0.5);
    });

    it('accumulates progress from previous tick', () => {
      const unit = makeUnit({
        position: { q: 0, r: 0 },
        movementSpeed: 1, // 1 cell/second
        path: [{ q: 1, r: 0 }],
        movementProgress: 0.7, // already had progress from previous tick
      });
      const state = makeGameState({ units: [unit] });

      // tickDelta=0.5, speed=1 => progress += 0.5 => total 1.2
      // Should move 1 cell, remaining = 0.2 BUT path empty => idle
      const result = system.update(state, tickDelta);
      const updatedUnit = result.units[0];

      expect(updatedUnit.position).toEqual({ q: 1, r: 0 });
      expect(updatedUnit.state).toBe('idle');
      expect(updatedUnit.movementProgress).toBe(0);
    });
  });

  describe('transition to idle when path exhausted', () => {
    it('transitions to idle when path becomes empty after movement', () => {
      const unit = makeUnit({
        position: { q: 0, r: 0 },
        movementSpeed: 2,
        path: [{ q: 1, r: 0 }],
        movementProgress: 0,
      });
      const state = makeGameState({ units: [unit] });

      const result = system.update(state, tickDelta);
      const updatedUnit = result.units[0];

      expect(updatedUnit.position).toEqual({ q: 1, r: 0 });
      expect(updatedUnit.state).toBe('idle');
      expect(updatedUnit.path).toEqual([]);
      expect(updatedUnit.movementProgress).toBe(0);
    });

    it('transitions to idle when moving state but path is already empty', () => {
      const unit = makeUnit({
        position: { q: 2, r: 0 },
        path: [],
        state: 'moving',
      });
      const state = makeGameState({ units: [unit] });

      const result = system.update(state, tickDelta);
      const updatedUnit = result.units[0];

      expect(updatedUnit.state).toBe('idle');
      expect(updatedUnit.movementProgress).toBe(0);
    });
  });

  describe('does not move units in non-moving states', () => {
    it('does not move units in idle state', () => {
      const unit = makeUnit({
        state: 'idle',
        position: { q: 0, r: 0 },
        path: [{ q: 1, r: 0 }],
      });
      const state = makeGameState({ units: [unit] });

      const result = system.update(state, tickDelta);
      const updatedUnit = result.units[0];

      expect(updatedUnit.position).toEqual({ q: 0, r: 0 });
      expect(updatedUnit.state).toBe('idle');
    });

    it('does not move units in attacking state', () => {
      const unit = makeUnit({
        state: 'attacking',
        position: { q: 0, r: 0 },
        path: [{ q: 1, r: 0 }],
      });
      const state = makeGameState({ units: [unit] });

      const result = system.update(state, tickDelta);
      const updatedUnit = result.units[0];

      expect(updatedUnit.position).toEqual({ q: 0, r: 0 });
      expect(updatedUnit.state).toBe('attacking');
    });
  });

  describe('transition to attacking when adjacent to enemy', () => {
    it('transitions to attacking when adjacent to an enemy unit', () => {
      const playerUnit = makeUnit({
        id: 'player-unit',
        owner: 'player',
        position: { q: 0, r: 0 },
        movementSpeed: 2,
        path: [{ q: 1, r: 0 }],
        movementProgress: 0,
      });
      const enemyUnit = makeUnit({
        id: 'enemy-unit',
        owner: 'ai',
        position: { q: 2, r: 0 },
        state: 'idle',
        path: [],
      });
      const state = makeGameState({ units: [playerUnit, enemyUnit] });

      const result = system.update(state, tickDelta);
      const updatedPlayerUnit = result.units[0];

      // After moving to (1,0), adjacent to enemy at (2,0) - distance 1
      expect(updatedPlayerUnit.position).toEqual({ q: 1, r: 0 });
      expect(updatedPlayerUnit.state).toBe('attacking');
      expect(updatedPlayerUnit.movementProgress).toBe(0);
    });

    it('transitions to attacking when adjacent to an enemy building', () => {
      const unit = makeUnit({
        position: { q: 0, r: 0 },
        movementSpeed: 2,
        path: [{ q: 1, r: 0 }, { q: 2, r: 0 }],
        movementProgress: 0,
      });
      const enemyBuilding = makeBuilding({
        owner: 'ai',
        position: { q: 2, r: 0 },
      });
      const state = makeGameState({ units: [unit], buildings: [enemyBuilding] });

      const result = system.update(state, tickDelta);
      const updatedUnit = result.units[0];

      // After moving to (1,0), adjacent to building at (2,0)
      expect(updatedUnit.position).toEqual({ q: 1, r: 0 });
      expect(updatedUnit.state).toBe('attacking');
    });

    it('transitions to attacking when adjacent to enemy castle', () => {
      const playerState = makePlayerState('player');
      const aiState = makePlayerState('ai', {
        castle: makeCastle('ai', { q: 2, r: 0 }),
      });
      const unit = makeUnit({
        position: { q: 0, r: 0 },
        movementSpeed: 2,
        path: [{ q: 1, r: 0 }],
        movementProgress: 0,
      });
      const state = makeGameState({
        units: [unit],
        players: { player: playerState, ai: aiState },
      });

      const result = system.update(state, tickDelta);
      const updatedUnit = result.units[0];

      expect(updatedUnit.position).toEqual({ q: 1, r: 0 });
      expect(updatedUnit.state).toBe('attacking');
    });

    it('does not transition to attacking when adjacent to friendly unit', () => {
      const unit1 = makeUnit({
        id: 'unit-1',
        owner: 'player',
        position: { q: 0, r: 0 },
        movementSpeed: 2,
        path: [{ q: 1, r: 0 }],
        movementProgress: 0,
      });
      const unit2 = makeUnit({
        id: 'unit-2',
        owner: 'player',
        position: { q: 2, r: 0 },
        state: 'idle',
        path: [],
      });
      const state = makeGameState({ units: [unit1, unit2] });

      const result = system.update(state, tickDelta);
      const updatedUnit = result.units[0];

      // Adjacent to friendly unit at (2,0) but should NOT attack
      expect(updatedUnit.position).toEqual({ q: 1, r: 0 });
      expect(updatedUnit.state).toBe('idle'); // path exhausted, goes idle
    });

    it('does not attack dead enemy castle', () => {
      const aiState = makePlayerState('ai', {
        castle: { ...makeCastle('ai', { q: 2, r: 0 }), health: 0 },
      });
      const unit = makeUnit({
        position: { q: 0, r: 0 },
        movementSpeed: 2,
        path: [{ q: 1, r: 0 }],
        movementProgress: 0,
      });
      const state = makeGameState({
        units: [unit],
        players: { player: makePlayerState('player'), ai: aiState },
      });

      const result = system.update(state, tickDelta);
      const updatedUnit = result.units[0];

      // Castle at (2,0) is dead, should not trigger attacking
      expect(updatedUnit.position).toEqual({ q: 1, r: 0 });
      expect(updatedUnit.state).toBe('idle'); // path is empty, transitions to idle
    });

    it('stops mid-path when becoming adjacent to enemy after partial movement', () => {
      const unit = makeUnit({
        position: { q: 0, r: 0 },
        movementSpeed: 4, // Fast unit
        path: [{ q: 1, r: 0 }, { q: 2, r: 0 }, { q: 3, r: 0 }],
        movementProgress: 0,
      });
      const enemyUnit = makeUnit({
        id: 'enemy-unit',
        owner: 'ai',
        position: { q: 3, r: 0 },
        state: 'idle',
        path: [],
      });
      const state = makeGameState({ units: [unit, enemyUnit] });

      // speed=4, tickDelta=0.5 => progress += 2.0, should move 2 cells
      // After moving to (2,0), adjacent to enemy at (3,0)
      const result = system.update(state, tickDelta);
      const updatedUnit = result.units[0];

      expect(updatedUnit.position).toEqual({ q: 2, r: 0 });
      expect(updatedUnit.state).toBe('attacking');
      expect(updatedUnit.movementProgress).toBe(0);
    });
  });
});
