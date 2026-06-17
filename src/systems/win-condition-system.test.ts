import { describe, it, expect } from 'vitest';
import { WinConditionSystem } from './win-condition-system';
import { GameState, PlayerState, Castle, HexBoard, ResourcePool } from '../core/types';

function makeResourcePool(overrides: Partial<ResourcePool> = {}): ResourcePool {
  return { Food: 0, Wood: 0, Stone: 0, Metal: 0, Gold: 0, Mana: 0, ...overrides };
}

function makeCastle(owner: 'player' | 'ai', health: number): Castle {
  return {
    id: `${owner}-castle`,
    owner,
    position: { q: 0, r: 0 },
    health,
    maxHealth: 1000,
    castleType: 'Wizard Tower',
  };
}

function makePlayerState(id: 'player' | 'ai', castleHealth: number): PlayerState {
  return {
    id,
    resources: makeResourcePool(),
    hand: [],
    deck: [],
    castle: makeCastle(id, castleHealth),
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
      player: makePlayerState('player', 1000),
      ai: makePlayerState('ai', 1000),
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

describe('WinConditionSystem', () => {
  const system = new WinConditionSystem();
  const tickDelta = 0.5;

  it('should not modify state when game status is not active', () => {
    const state = makeGameState({ status: 'waiting-for-first-card' });
    const result = system.update(state, tickDelta);
    expect(result).toBe(state);
    expect(result.status).toBe('waiting-for-first-card');
    expect(result.winner).toBeNull();
  });

  it('should not modify state when game status is ended', () => {
    const state = makeGameState({ status: 'ended', winner: 'player' });
    const result = system.update(state, tickDelta);
    expect(result).toBe(state);
    expect(result.status).toBe('ended');
  });

  it('should not end game when both castles have positive health', () => {
    const state = makeGameState();
    const result = system.update(state, tickDelta);
    expect(result).toBe(state);
    expect(result.status).toBe('active');
    expect(result.winner).toBeNull();
  });

  it('should declare AI winner when player castle health reaches zero', () => {
    const state = makeGameState();
    state.players.player.castle.health = 0;
    const result = system.update(state, tickDelta);
    expect(result.status).toBe('ended');
    expect(result.winner).toBe('ai');
  });

  it('should declare AI winner when player castle health is below zero', () => {
    const state = makeGameState();
    state.players.player.castle.health = -50;
    const result = system.update(state, tickDelta);
    expect(result.status).toBe('ended');
    expect(result.winner).toBe('ai');
  });

  it('should declare player winner when AI castle health reaches zero', () => {
    const state = makeGameState();
    state.players.ai.castle.health = 0;
    const result = system.update(state, tickDelta);
    expect(result.status).toBe('ended');
    expect(result.winner).toBe('player');
  });

  it('should declare player winner when AI castle health is below zero', () => {
    const state = makeGameState();
    state.players.ai.castle.health = -100;
    const result = system.update(state, tickDelta);
    expect(result.status).toBe('ended');
    expect(result.winner).toBe('player');
  });

  it('should declare draw when both castles reach zero health simultaneously', () => {
    const state = makeGameState();
    state.players.player.castle.health = 0;
    state.players.ai.castle.health = 0;
    const result = system.update(state, tickDelta);
    expect(result.status).toBe('ended');
    expect(result.winner).toBe('draw');
  });

  it('should declare draw when both castles have negative health', () => {
    const state = makeGameState();
    state.players.player.castle.health = -25;
    state.players.ai.castle.health = -10;
    const result = system.update(state, tickDelta);
    expect(result.status).toBe('ended');
    expect(result.winner).toBe('draw');
  });

  it('should not end game when castles have very low but positive health', () => {
    const state = makeGameState();
    state.players.player.castle.health = 1;
    state.players.ai.castle.health = 1;
    const result = system.update(state, tickDelta);
    expect(result).toBe(state);
    expect(result.status).toBe('active');
    expect(result.winner).toBeNull();
  });
});
