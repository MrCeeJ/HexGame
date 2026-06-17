import { describe, it, expect } from 'vitest';
import { CombatSystem } from './combat-system';
import { GameState, PlayerState, Castle, HexBoard, ResourcePool, Unit, Building } from '../core/types';

function makeResourcePool(overrides: Partial<ResourcePool> = {}): ResourcePool {
  return { Food: 0, Wood: 0, Stone: 0, Metal: 0, Gold: 0, Mana: 0, ...overrides };
}

function makeCastle(owner: 'player' | 'ai', health: number, position = { q: 0, r: 0 }): Castle {
  return {
    id: `${owner}-castle`,
    owner,
    position,
    health,
    maxHealth: 1000,
    castleType: 'Wizard Tower',
  };
}

function makePlayerState(id: 'player' | 'ai', castleHealth: number, castlePos = { q: 0, r: 0 }): PlayerState {
  return {
    id,
    resources: makeResourcePool(),
    hand: [],
    deck: [],
    castle: makeCastle(id, castleHealth, castlePos),
    castleType: {
      name: 'Wizard Tower',
      startingHealth: 1000,
      unitTheme: 'mana',
      startingResources: {},
      passiveProduction: {},
      passiveBonus: { target: 'buildings', property: 'harvestRate', modifier: { type: 'multiplier', value: 1.25 } },
      drawRate: 12,
    },
    drawTimer: 0,
    passiveProductionActive: true,
  };
}

function makeUnit(overrides: Partial<Unit> = {}): Unit {
  return {
    id: 'unit-1',
    owner: 'player',
    position: { q: 0, r: 0 },
    health: 100,
    maxHealth: 100,
    buildingId: 'building-1',
    attackDamage: 10,
    movementSpeed: 1,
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
    owner: 'player',
    position: { q: 0, r: 0 },
    health: 200,
    maxHealth: 200,
    cardId: 'card-1',
    type: 'resource',
    harvestRadius: 2,
    harvestEntries: [],
    spawnRate: 0,
    spawnTimer: 0,
    occupiedCells: [{ q: 0, r: 0 }],
    attributes: [],
    ...overrides,
  };
}

function makeGameState(overrides: Partial<GameState> = {}): GameState {
  return {
    board: {
      mapId: 'test-map',
      size: 7,
      cells: new Map(),
      playerTerritory: new Set(),
      aiTerritory: new Set(),
    } as HexBoard,
    players: {
      player: makePlayerState('player', 1000, { q: 0, r: -5 }),
      ai: makePlayerState('ai', 1000, { q: 0, r: 5 }),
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
    ...overrides,
  };
}

describe('CombatSystem', () => {
  const system = new CombatSystem();
  const tickDelta = 0.5;

  describe('state guard', () => {
    it('should not modify state when game status is not active', () => {
      const state = makeGameState({ status: 'waiting-for-first-card' });
      const result = system.update(state, tickDelta);
      expect(result).toBe(state);
    });

    it('should not modify state when game status is ended', () => {
      const state = makeGameState({ status: 'ended', winner: 'player' });
      const result = system.update(state, tickDelta);
      expect(result).toBe(state);
    });
  });

  describe('unit vs unit mutual damage (Req 9.1)', () => {
    it('should apply mutual damage between adjacent enemy units', () => {
      const playerUnit = makeUnit({
        id: 'player-unit',
        owner: 'player',
        position: { q: 0, r: 0 },
        health: 100,
        attackDamage: 15,
        state: 'moving',
      });
      const aiUnit = makeUnit({
        id: 'ai-unit',
        owner: 'ai',
        position: { q: 1, r: 0 }, // adjacent
        health: 80,
        attackDamage: 10,
        state: 'moving',
      });

      const state = makeGameState({ units: [playerUnit, aiUnit] });
      const result = system.update(state, tickDelta);

      const resultPlayerUnit = result.units.find((u) => u.id === 'player-unit')!;
      const resultAiUnit = result.units.find((u) => u.id === 'ai-unit')!;

      // Player unit takes ai unit's damage
      expect(resultPlayerUnit.health).toBe(100 - 10);
      // AI unit takes player unit's damage
      expect(resultAiUnit.health).toBe(80 - 15);
    });

    it('should transition moving units to attacking when adjacent to enemies', () => {
      const playerUnit = makeUnit({
        id: 'player-unit',
        owner: 'player',
        position: { q: 0, r: 0 },
        state: 'moving',
      });
      const aiUnit = makeUnit({
        id: 'ai-unit',
        owner: 'ai',
        position: { q: 1, r: 0 }, // adjacent
        state: 'moving',
      });

      const state = makeGameState({ units: [playerUnit, aiUnit] });
      const result = system.update(state, tickDelta);

      const resultPlayerUnit = result.units.find((u) => u.id === 'player-unit')!;
      const resultAiUnit = result.units.find((u) => u.id === 'ai-unit')!;

      expect(resultPlayerUnit.state).toBe('attacking');
      expect(resultAiUnit.state).toBe('attacking');
    });
  });

  describe('unit vs building damage (Req 9.2)', () => {
    it('should apply unit damage to adjacent enemy building with no return damage', () => {
      const playerUnit = makeUnit({
        id: 'player-unit',
        owner: 'player',
        position: { q: 0, r: 0 },
        health: 100,
        attackDamage: 20,
        state: 'moving',
      });
      const aiBuilding = makeBuilding({
        id: 'ai-building',
        owner: 'ai',
        position: { q: 1, r: 0 },
        health: 200,
        occupiedCells: [{ q: 1, r: 0 }],
      });

      const state = makeGameState({
        units: [playerUnit],
        buildings: [aiBuilding],
      });
      const result = system.update(state, tickDelta);

      const resultUnit = result.units.find((u) => u.id === 'player-unit')!;
      const resultBuilding = result.buildings.find((b) => b.id === 'ai-building')!;

      // Building takes damage from unit
      expect(resultBuilding.health).toBe(200 - 20);
      // Unit takes no return damage from building
      expect(resultUnit.health).toBe(100);
    });
  });

  describe('destruction at zero health (Req 9.4)', () => {
    it('should remove units that reach zero health', () => {
      const playerUnit = makeUnit({
        id: 'player-unit',
        owner: 'player',
        position: { q: 0, r: 0 },
        health: 5,
        attackDamage: 10,
        state: 'moving',
      });
      const aiUnit = makeUnit({
        id: 'ai-unit',
        owner: 'ai',
        position: { q: 1, r: 0 },
        health: 100,
        attackDamage: 10, // Will kill player unit (5 - 10 = -5)
        state: 'moving',
      });

      const state = makeGameState({ units: [playerUnit, aiUnit] });
      const result = system.update(state, tickDelta);

      expect(result.units.find((u) => u.id === 'player-unit')).toBeUndefined();
      expect(result.units.find((u) => u.id === 'ai-unit')).toBeDefined();
    });

    it('should remove buildings that reach zero health', () => {
      const playerUnit = makeUnit({
        id: 'player-unit',
        owner: 'player',
        position: { q: 0, r: 0 },
        health: 100,
        attackDamage: 250, // More than building health
        state: 'moving',
      });
      const aiBuilding = makeBuilding({
        id: 'ai-building',
        owner: 'ai',
        position: { q: 1, r: 0 },
        health: 200,
        occupiedCells: [{ q: 1, r: 0 }],
      });

      const state = makeGameState({
        units: [playerUnit],
        buildings: [aiBuilding],
      });
      const result = system.update(state, tickDelta);

      expect(result.buildings.find((b) => b.id === 'ai-building')).toBeUndefined();
    });
  });

  describe('multiple attackers stacking (Req 9.6)', () => {
    it('should stack damage from multiple attackers independently', () => {
      const unit1 = makeUnit({
        id: 'player-unit-1',
        owner: 'player',
        position: { q: 0, r: 0 },
        attackDamage: 10,
        state: 'moving',
      });
      const unit2 = makeUnit({
        id: 'player-unit-2',
        owner: 'player',
        position: { q: 0, r: 1 },
        attackDamage: 15,
        state: 'moving',
      });
      const aiUnit = makeUnit({
        id: 'ai-unit',
        owner: 'ai',
        position: { q: 1, r: 0 }, // adjacent to both player units
        health: 100,
        attackDamage: 5,
        state: 'moving',
      });

      const state = makeGameState({ units: [unit1, unit2, aiUnit] });
      const result = system.update(state, tickDelta);

      const resultAiUnit = result.units.find((u) => u.id === 'ai-unit')!;
      // AI unit takes damage from both player units: 10 + 15 = 25
      expect(resultAiUnit.health).toBe(100 - 25);
    });
  });

  describe('target priority (Req 9.7)', () => {
    it('should target adjacent enemy units over adjacent enemy buildings', () => {
      const playerUnit = makeUnit({
        id: 'player-unit',
        owner: 'player',
        position: { q: 0, r: 0 },
        health: 100,
        attackDamage: 10,
        state: 'moving',
      });
      const aiUnit = makeUnit({
        id: 'ai-unit',
        owner: 'ai',
        position: { q: 1, r: 0 }, // adjacent
        health: 50,
        attackDamage: 5,
        state: 'moving',
      });
      const aiBuilding = makeBuilding({
        id: 'ai-building',
        owner: 'ai',
        position: { q: -1, r: 0 }, // also adjacent
        health: 200,
        occupiedCells: [{ q: -1, r: 0 }],
      });

      const state = makeGameState({
        units: [playerUnit, aiUnit],
        buildings: [aiBuilding],
      });
      const result = system.update(state, tickDelta);

      const resultPlayerUnit = result.units.find((u) => u.id === 'player-unit')!;
      // Player unit should target the enemy unit
      expect(resultPlayerUnit.targetId).toBe('ai-unit');
    });

    it('should target buildings when no enemy units are adjacent', () => {
      const playerUnit = makeUnit({
        id: 'player-unit',
        owner: 'player',
        position: { q: 0, r: 0 },
        health: 100,
        attackDamage: 10,
        state: 'moving',
      });
      const aiBuilding = makeBuilding({
        id: 'ai-building',
        owner: 'ai',
        position: { q: 1, r: 0 },
        health: 200,
        occupiedCells: [{ q: 1, r: 0 }],
      });

      const state = makeGameState({
        units: [playerUnit],
        buildings: [aiBuilding],
      });
      const result = system.update(state, tickDelta);

      const resultPlayerUnit = result.units.find((u) => u.id === 'player-unit')!;
      expect(resultPlayerUnit.targetId).toBe('ai-building');
      expect(resultPlayerUnit.state).toBe('attacking');
    });
  });

  describe('re-engagement (Req 9.8)', () => {
    it('should re-engage next adjacent enemy when current target is destroyed', () => {
      const playerUnit = makeUnit({
        id: 'player-unit',
        owner: 'player',
        position: { q: 0, r: 0 },
        health: 100,
        attackDamage: 100, // Enough to kill ai-unit-1
        state: 'attacking',
        targetId: 'ai-unit-1',
      });
      const aiUnit1 = makeUnit({
        id: 'ai-unit-1',
        owner: 'ai',
        position: { q: 1, r: 0 }, // adjacent, will die
        health: 5,
        attackDamage: 5,
        state: 'attacking',
        targetId: 'player-unit',
      });
      const aiUnit2 = makeUnit({
        id: 'ai-unit-2',
        owner: 'ai',
        position: { q: -1, r: 0 }, // also adjacent
        health: 80,
        attackDamage: 8,
        state: 'attacking',
        targetId: 'player-unit',
      });

      const state = makeGameState({ units: [playerUnit, aiUnit1, aiUnit2] });
      const result = system.update(state, tickDelta);

      // ai-unit-1 should be destroyed
      expect(result.units.find((u) => u.id === 'ai-unit-1')).toBeUndefined();

      // player unit should re-engage ai-unit-2
      const resultPlayerUnit = result.units.find((u) => u.id === 'player-unit')!;
      expect(resultPlayerUnit.state).toBe('attacking');
      expect(resultPlayerUnit.targetId).toBe('ai-unit-2');
    });

    it('should return to moving state when target destroyed and no adjacent enemies remain', () => {
      const playerUnit = makeUnit({
        id: 'player-unit',
        owner: 'player',
        position: { q: 0, r: 0 },
        health: 100,
        attackDamage: 100,
        state: 'attacking',
        targetId: 'ai-unit',
      });
      const aiUnit = makeUnit({
        id: 'ai-unit',
        owner: 'ai',
        position: { q: 1, r: 0 }, // adjacent, will die
        health: 5,
        attackDamage: 5,
        state: 'attacking',
        targetId: 'player-unit',
      });

      const state = makeGameState({ units: [playerUnit, aiUnit] });
      const result = system.update(state, tickDelta);

      // ai-unit destroyed
      expect(result.units.find((u) => u.id === 'ai-unit')).toBeUndefined();

      // player unit should go back to moving since no more adjacent enemies
      const resultPlayerUnit = result.units.find((u) => u.id === 'player-unit')!;
      expect(resultPlayerUnit.state).toBe('moving');
      expect(resultPlayerUnit.targetId).toBeNull();
    });
  });

  describe('castle as combat target', () => {
    it('should apply unit damage to adjacent enemy castle', () => {
      const playerUnit = makeUnit({
        id: 'player-unit',
        owner: 'player',
        position: { q: 0, r: 4 }, // adjacent to AI castle at (0, 5)
        health: 100,
        attackDamage: 50,
        state: 'moving',
      });

      const state = makeGameState({ units: [playerUnit] });
      const result = system.update(state, tickDelta);

      expect(result.players.ai.castle.health).toBe(1000 - 50);
      const resultUnit = result.units.find((u) => u.id === 'player-unit')!;
      expect(resultUnit.health).toBe(100); // No return damage from castle
    });
  });

  describe('non-adjacent units', () => {
    it('should not deal damage between non-adjacent enemy units', () => {
      const playerUnit = makeUnit({
        id: 'player-unit',
        owner: 'player',
        position: { q: 0, r: 0 },
        health: 100,
        attackDamage: 10,
        state: 'moving',
      });
      const aiUnit = makeUnit({
        id: 'ai-unit',
        owner: 'ai',
        position: { q: 3, r: 0 }, // NOT adjacent (distance 3)
        health: 100,
        attackDamage: 10,
        state: 'moving',
      });

      const state = makeGameState({ units: [playerUnit, aiUnit] });
      const result = system.update(state, tickDelta);

      const resultPlayerUnit = result.units.find((u) => u.id === 'player-unit')!;
      const resultAiUnit = result.units.find((u) => u.id === 'ai-unit')!;

      expect(resultPlayerUnit.health).toBe(100);
      expect(resultAiUnit.health).toBe(100);
      expect(resultPlayerUnit.state).toBe('moving');
    });
  });

  describe('totalDamageDealt tracking (Req 10.3)', () => {
    it('should increment totalDamageDealt for both players in unit-vs-unit combat', () => {
      const playerUnit = makeUnit({
        id: 'player-unit',
        owner: 'player',
        position: { q: 0, r: 0 },
        health: 100,
        attackDamage: 15,
        state: 'moving',
      });
      const aiUnit = makeUnit({
        id: 'ai-unit',
        owner: 'ai',
        position: { q: 1, r: 0 }, // adjacent
        health: 100,
        attackDamage: 10,
        state: 'moving',
      });

      const state = makeGameState({ units: [playerUnit, aiUnit] });
      const result = system.update(state, tickDelta);

      expect(result.matchStatistics.player.totalDamageDealt).toBe(15);
      expect(result.matchStatistics.ai.totalDamageDealt).toBe(10);
    });

    it('should increment totalDamageDealt for unit-vs-building combat', () => {
      const playerUnit = makeUnit({
        id: 'player-unit',
        owner: 'player',
        position: { q: 0, r: 0 },
        health: 100,
        attackDamage: 20,
        state: 'moving',
      });
      const aiBuilding = makeBuilding({
        id: 'ai-building',
        owner: 'ai',
        position: { q: 1, r: 0 },
        health: 200,
        occupiedCells: [{ q: 1, r: 0 }],
      });

      const state = makeGameState({
        units: [playerUnit],
        buildings: [aiBuilding],
      });
      const result = system.update(state, tickDelta);

      expect(result.matchStatistics.player.totalDamageDealt).toBe(20);
      expect(result.matchStatistics.ai.totalDamageDealt).toBe(0);
    });

    it('should accumulate totalDamageDealt across multiple ticks', () => {
      const playerUnit = makeUnit({
        id: 'player-unit',
        owner: 'player',
        position: { q: 0, r: 0 },
        health: 100,
        attackDamage: 10,
        state: 'moving',
      });
      const aiUnit = makeUnit({
        id: 'ai-unit',
        owner: 'ai',
        position: { q: 1, r: 0 },
        health: 100,
        attackDamage: 5,
        state: 'moving',
      });

      const state = makeGameState({
        units: [playerUnit, aiUnit],
        matchStatistics: {
          player: { buildingsProduced: 0, unitsProduced: 0, totalDamageDealt: 30 },
          ai: { buildingsProduced: 0, unitsProduced: 0, totalDamageDealt: 20 },
        },
      });
      const result = system.update(state, tickDelta);

      expect(result.matchStatistics.player.totalDamageDealt).toBe(30 + 10);
      expect(result.matchStatistics.ai.totalDamageDealt).toBe(20 + 5);
    });

    it('should track damage from multiple attackers stacking', () => {
      const unit1 = makeUnit({
        id: 'player-unit-1',
        owner: 'player',
        position: { q: 0, r: 0 },
        attackDamage: 10,
        state: 'moving',
      });
      const unit2 = makeUnit({
        id: 'player-unit-2',
        owner: 'player',
        position: { q: 0, r: 1 },
        attackDamage: 15,
        state: 'moving',
      });
      const aiUnit = makeUnit({
        id: 'ai-unit',
        owner: 'ai',
        position: { q: 1, r: 0 }, // adjacent to both player units
        health: 100,
        attackDamage: 5,
        state: 'moving',
      });

      const state = makeGameState({ units: [unit1, unit2, aiUnit] });
      const result = system.update(state, tickDelta);

      // Player dealt 10 + 15 = 25 total damage
      expect(result.matchStatistics.player.totalDamageDealt).toBe(25);
      expect(result.matchStatistics.ai.totalDamageDealt).toBe(5);
    });

    it('should not increment totalDamageDealt when no combat occurs', () => {
      const playerUnit = makeUnit({
        id: 'player-unit',
        owner: 'player',
        position: { q: 0, r: 0 },
        state: 'moving',
      });
      const aiUnit = makeUnit({
        id: 'ai-unit',
        owner: 'ai',
        position: { q: 5, r: 5 }, // far away
        state: 'moving',
      });

      const state = makeGameState({ units: [playerUnit, aiUnit] });
      const result = system.update(state, tickDelta);

      expect(result.matchStatistics.player.totalDamageDealt).toBe(0);
      expect(result.matchStatistics.ai.totalDamageDealt).toBe(0);
    });
  });
});
