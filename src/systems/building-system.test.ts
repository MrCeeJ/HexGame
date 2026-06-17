import { describe, it, expect } from 'vitest';
import { BuildingSystem } from './building-system';
import {
  GameState,
  Building,
  Unit,
  HexBoard,
  HexCell,
  PlayerState,
  Castle,
  ResourcePool,
  CastleTypeDefinition,
  PlayerId,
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
    passiveBonus: { target: 'buildings', property: 'harvestRate', modifier: { type: 'multiplier', value: 1.25 } },
    drawRate: 12,
    ...overrides,
  };
}

function makeCastle(owner: PlayerId, position = { q: 0, r: owner === 'player' ? 5 : -5 }, health = 800): Castle {
  return {
    id: `${owner}-castle`,
    owner,
    position,
    health,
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

function makeBoard(cells: [number, number, string, string | null][]): HexBoard {
  const cellMap = new Map<string, HexCell>();
  for (const [q, r, terrain, entityId] of cells) {
    const key = `${q},${r}`;
    cellMap.set(key, {
      coord: { q, r },
      terrain: terrain as HexCell['terrain'],
      resource: null,
      resourceAmount: 100,
      entityId: entityId ?? null,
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

function makeBuilding(overrides: Partial<Building> = {}): Building {
  return {
    id: 'building-1',
    owner: 'player',
    position: { q: 0, r: 0 },
    health: 100,
    maxHealth: 100,
    cardId: 'card-1',
    type: 'unit-producing',
    harvestRadius: 1,
    harvestEntries: [],
    spawnRate: 5,
    spawnTimer: 0,
    occupiedCells: [{ q: 0, r: 0 }],
    attributes: [],
    ...overrides,
  };
}

function makeUnit(overrides: Partial<Unit> = {}): Unit {
  return {
    id: 'unit-1',
    owner: 'player',
    position: { q: 1, r: 0 },
    health: 100,
    maxHealth: 100,
    buildingId: 'building-1',
    attackDamage: 10,
    movementSpeed: 2,
    targetId: null,
    path: [],
    movementProgress: 0,
    state: 'idle',
    castleType: 'Wizard Tower',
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

describe('BuildingSystem', () => {
  const system = new BuildingSystem();
  const tickDelta = 0.5;

  describe('spawn timer advancement', () => {
    it('advances spawnTimer by tickDelta each update', () => {
      const building = makeBuilding({ spawnTimer: 0, spawnRate: 5 });
      const board = makeBoard([[0, 0, 'grass', 'building-1']]);
      const state = makeGameState({ board, buildings: [building] });

      system.update(state, tickDelta);

      expect(building.spawnTimer).toBe(0.5);
    });

    it('accumulates spawnTimer across multiple ticks', () => {
      const building = makeBuilding({ spawnTimer: 4.0, spawnRate: 5 });
      // Provide neighbor cells so spawn doesn't happen
      const board = makeBoard([
        [0, 0, 'grass', 'building-1'],
        // no free neighbors
      ]);
      const state = makeGameState({ board, buildings: [building] });

      system.update(state, tickDelta);

      // Timer is at 4.5 now, below spawnRate 5
      expect(building.spawnTimer).toBe(4.5);
    });

    it('does not advance timer for resource-only buildings', () => {
      const building = makeBuilding({ type: 'resource', spawnTimer: 0, spawnRate: 0 });
      const board = makeBoard([[0, 0, 'grass', 'building-1']]);
      const state = makeGameState({ board, buildings: [building] });

      system.update(state, tickDelta);

      expect(building.spawnTimer).toBe(0);
    });

    it('does not advance timer for dead buildings', () => {
      const building = makeBuilding({ health: 0, spawnTimer: 3 });
      const board = makeBoard([[0, 0, 'grass', 'building-1']]);
      const state = makeGameState({ board, buildings: [building] });

      system.update(state, tickDelta);

      expect(building.spawnTimer).toBe(3);
    });
  });

  describe('unit spawning', () => {
    it('spawns a unit when spawnTimer reaches spawnRate', () => {
      const building = makeBuilding({ spawnTimer: 4.5, spawnRate: 5 });
      const board = makeBoard([
        [0, 0, 'grass', 'building-1'],
        [1, 0, 'grass', null], // free neighbor
      ]);
      // Place enemy castle so we have a target direction
      const state = makeGameState({ board, buildings: [building] });
      state.players.ai.castle = makeCastle('ai', { q: 5, r: -5 });

      const result = system.update(state, tickDelta);

      expect(result.units.length).toBe(1);
      expect(result.units[0].position).toEqual({ q: 1, r: 0 });
      expect(result.units[0].owner).toBe('player');
      expect(result.units[0].state).toBe('idle');
      expect(result.units[0].buildingId).toBe('building-1');
    });

    it('resets spawnTimer preserving overflow after spawn', () => {
      const building = makeBuilding({ spawnTimer: 4.7, spawnRate: 5 });
      const board = makeBoard([
        [0, 0, 'grass', 'building-1'],
        [1, 0, 'grass', null],
      ]);
      const state = makeGameState({ board, buildings: [building] });

      system.update(state, tickDelta);

      // 4.7 + 0.5 = 5.2, after spawn: 5.2 - 5 = 0.2
      expect(building.spawnTimer).toBeCloseTo(0.2);
    });

    it('does not reset timer when no adjacent unoccupied cell is available', () => {
      const building = makeBuilding({ spawnTimer: 4.5, spawnRate: 5 });
      // All neighbors are occupied or don't exist on board
      const board = makeBoard([
        [0, 0, 'grass', 'building-1'],
        [1, 0, 'grass', 'other-entity'],
        [-1, 0, 'grass', 'other-entity'],
        [0, 1, 'grass', 'other-entity'],
        [0, -1, 'grass', 'other-entity'],
        [1, -1, 'grass', 'other-entity'],
        [-1, 1, 'grass', 'other-entity'],
      ]);
      const state = makeGameState({ board, buildings: [building] });

      const result = system.update(state, tickDelta);

      expect(result.units.length).toBe(0);
      // Timer should still have advanced but not been reset
      expect(building.spawnTimer).toBe(5.0);
    });

    it('spawns unit on adjacent cell closest to nearest enemy', () => {
      const building = makeBuilding({
        spawnTimer: 4.5,
        spawnRate: 5,
        position: { q: 0, r: 0 },
        occupiedCells: [{ q: 0, r: 0 }],
      });
      const board = makeBoard([
        [0, 0, 'grass', 'building-1'],
        [1, 0, 'grass', null],   // distance to enemy at (3,0) = 2
        [-1, 0, 'grass', null],  // distance to enemy at (3,0) = 4
        [0, 1, 'grass', null],   // distance to enemy at (3,0) = 3
      ]);
      const state = makeGameState({ board, buildings: [building] });
      // Place an enemy building closer than the castle
      const enemyBuilding = makeBuilding({
        id: 'enemy-building',
        owner: 'ai',
        position: { q: 3, r: 0 },
        type: 'resource',
        spawnRate: 0,
      });
      state.buildings.push(enemyBuilding);

      const result = system.update(state, tickDelta);

      expect(result.units.length).toBe(1);
      // Cell (1,0) is closest to enemy at (3,0)
      expect(result.units[0].position).toEqual({ q: 1, r: 0 });
    });

    it('sets unit properties correctly', () => {
      const building = makeBuilding({
        spawnTimer: 4.5,
        spawnRate: 5,
        owner: 'player',
        attributes: ['Fast'],
      });
      const board = makeBoard([
        [0, 0, 'grass', 'building-1'],
        [1, 0, 'grass', null],
      ]);
      const state = makeGameState({ board, buildings: [building] });
      state.players.player.castleType = makeCastleType({ name: 'Orc Den' });

      const result = system.update(state, tickDelta);

      const unit = result.units[0];
      expect(unit.health).toBe(100);
      expect(unit.maxHealth).toBe(100);
      expect(unit.attackDamage).toBe(10);
      expect(unit.movementSpeed).toBe(2);
      expect(unit.castleType).toBe('Orc Den');
      expect(unit.attributes).toEqual(['Fast']);
    });

    it('marks spawn cell as occupied after spawn', () => {
      const building = makeBuilding({ spawnTimer: 4.5, spawnRate: 5 });
      const board = makeBoard([
        [0, 0, 'grass', 'building-1'],
        [1, 0, 'grass', null],
      ]);
      const state = makeGameState({ board, buildings: [building] });

      const result = system.update(state, tickDelta);

      const cell = result.board.cells.get('1,0');
      expect(cell!.entityId).not.toBeNull();
    });

    it('increments unitsProduced in matchStatistics on spawn', () => {
      const building = makeBuilding({ spawnTimer: 4.5, spawnRate: 5, owner: 'player' });
      const board = makeBoard([
        [0, 0, 'grass', 'building-1'],
        [1, 0, 'grass', null],
      ]);
      const state = makeGameState({ board, buildings: [building] });

      expect(state.matchStatistics.player.unitsProduced).toBe(0);
      system.update(state, tickDelta);
      expect(state.matchStatistics.player.unitsProduced).toBe(1);
    });

    it('increments unitsProduced for the correct player (AI)', () => {
      const building = makeBuilding({ id: 'ai-building', spawnTimer: 4.5, spawnRate: 5, owner: 'ai', position: { q: 0, r: -2 }, occupiedCells: [{ q: 0, r: -2 }] });
      const board = makeBoard([
        [0, -2, 'grass', 'ai-building'],
        [1, -2, 'grass', null],
      ]);
      const state = makeGameState({ board, buildings: [building] });

      expect(state.matchStatistics.ai.unitsProduced).toBe(0);
      system.update(state, tickDelta);
      expect(state.matchStatistics.ai.unitsProduced).toBe(1);
    });
  });

  describe('multi-cell (Large) buildings', () => {
    it('considers neighbors of all occupied cells for spawn', () => {
      // Building occupies (0,0) and (1,0), so neighbors include cells adjacent to both
      const building = makeBuilding({
        spawnTimer: 4.5,
        spawnRate: 5,
        position: { q: 0, r: 0 },
        occupiedCells: [{ q: 0, r: 0 }, { q: 1, r: 0 }],
        attributes: ['Large'],
      });
      const board = makeBoard([
        [0, 0, 'grass', 'building-1'],
        [1, 0, 'grass', 'building-1'],
        [2, 0, 'grass', null],   // neighbor of (1,0), closest to enemy at (5,0)
        [-1, 0, 'grass', null],  // neighbor of (0,0), farther from enemy
      ]);
      const state = makeGameState({ board, buildings: [building] });
      state.players.ai.castle = makeCastle('ai', { q: 5, r: 0 });

      const result = system.update(state, tickDelta);

      expect(result.units.length).toBe(1);
      // (2,0) should be chosen since it's closest to the enemy castle at (5,0)
      expect(result.units[0].position).toEqual({ q: 2, r: 0 });
    });

    it('does not spawn on cells occupied by the building itself', () => {
      const building = makeBuilding({
        spawnTimer: 4.5,
        spawnRate: 5,
        position: { q: 0, r: 0 },
        occupiedCells: [{ q: 0, r: 0 }, { q: 1, r: 0 }],
      });
      // Only cell available is (2,0) — cell (1,0) is the building's own cell
      const board = makeBoard([
        [0, 0, 'grass', 'building-1'],
        [1, 0, 'grass', 'building-1'],
        [2, 0, 'grass', null],
      ]);
      const state = makeGameState({ board, buildings: [building] });

      const result = system.update(state, tickDelta);

      expect(result.units.length).toBe(1);
      expect(result.units[0].position).toEqual({ q: 2, r: 0 });
    });
  });

  describe('edge cases', () => {
    it('does not spawn when building has spawnRate of 0', () => {
      const building = makeBuilding({ spawnRate: 0, spawnTimer: 10 });
      const board = makeBoard([
        [0, 0, 'grass', 'building-1'],
        [1, 0, 'grass', null],
      ]);
      const state = makeGameState({ board, buildings: [building] });

      const result = system.update(state, tickDelta);

      expect(result.units.length).toBe(0);
    });

    it('handles no buildings gracefully', () => {
      const state = makeGameState({ buildings: [] });

      const result = system.update(state, tickDelta);

      expect(result.units.length).toBe(0);
    });

    it('handles multiple buildings spawning in same tick', () => {
      const building1 = makeBuilding({
        id: 'building-1',
        spawnTimer: 4.5,
        spawnRate: 5,
        position: { q: 0, r: 0 },
        occupiedCells: [{ q: 0, r: 0 }],
      });
      const building2 = makeBuilding({
        id: 'building-2',
        spawnTimer: 4.5,
        spawnRate: 5,
        position: { q: 3, r: 0 },
        occupiedCells: [{ q: 3, r: 0 }],
      });
      const board = makeBoard([
        [0, 0, 'grass', 'building-1'],
        [1, 0, 'grass', null],
        [3, 0, 'grass', 'building-2'],
        [4, 0, 'grass', null],
      ]);
      const state = makeGameState({ board, buildings: [building1, building2] });

      const result = system.update(state, tickDelta);

      expect(result.units.length).toBe(2);
    });
  });
});
