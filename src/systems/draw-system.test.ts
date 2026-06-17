import { describe, it, expect } from 'vitest';
import { DrawSystem } from './draw-system';
import { GameState, PlayerState, PlayerId, CastleTypeDefinition, CardDefinition } from '../core/types';
import { MAX_HAND_SIZE } from '../core/constants';

function createMockCard(id: string): CardDefinition {
  return {
    id,
    name: `Card ${id}`,
    type: 'building',
    costType: 'Wood',
    costAmount: 5,
    visualAppearance: 'default',
    harvestRadius: 1,
    harvestEntries: [],
    unitSpawnRate: 0,
    unitHealth: 0,
    unitAttackDamage: 0,
    unitMovementSpeed: 0,
    attributes: [],
  };
}

function createMockCastleType(drawRate: number): CastleTypeDefinition {
  return {
    name: 'Wizard Tower',
    startingHealth: 100,
    unitTheme: 'wizard',
    startingResources: {},
    passiveProduction: {},
    passiveBonus: {
      target: 'buildings',
      property: 'harvestRate',
      modifier: { type: 'multiplier', value: 1.25 },
    },
    drawRate,
  };
}

function createMockPlayerState(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    id: 'player',
    resources: { Food: 0, Wood: 0, Stone: 0, Metal: 0, Gold: 0, Mana: 0 },
    hand: [],
    deck: [],
    castle: { id: 'castle-1', owner: 'player', position: { q: 0, r: 0 }, health: 100, maxHealth: 100, castleType: 'Wizard Tower' },
    castleType: createMockCastleType(10),
    drawTimer: 0,
    passiveProductionActive: true,
    ...overrides,
  };
}

function createMockGameState(overrides: Partial<GameState> = {}): GameState {
  return {
    board: { mapId: 'test', size: 7, cells: new Map(), playerTerritory: new Set(), aiTerritory: new Set() },
    players: {
      player: createMockPlayerState(),
      ai: createMockPlayerState({ id: 'ai' }),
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

describe('DrawSystem', () => {
  const system = new DrawSystem();

  describe('timer advancement', () => {
    it('advances drawTimer by tickDelta each update', () => {
      const state = createMockGameState();
      state.players.player.drawTimer = 0;

      const result = system.update(state, 2);

      // Timer was 0, drawRate is 10, tickDelta is 2 => timer becomes 2
      expect(result.players.player.drawTimer).toBe(2);
    });

    it('accumulates timer across multiple ticks', () => {
      const state = createMockGameState();
      state.players.player.drawTimer = 5;

      const result = system.update(state, 3);

      expect(result.players.player.drawTimer).toBe(8);
    });
  });

  describe('card drawing', () => {
    it('draws a card when timer reaches drawRate', () => {
      const state = createMockGameState();
      const card = createMockCard('c1');
      state.players.player.deck = [card];
      state.players.player.drawTimer = 9;

      const result = system.update(state, 1); // timer hits 10, drawRate is 10

      expect(result.players.player.hand).toHaveLength(1);
      expect(result.players.player.hand[0]).toEqual(card);
      expect(result.players.player.deck).toHaveLength(0);
      expect(result.players.player.drawTimer).toBe(0);
    });

    it('preserves timer overflow after drawing', () => {
      const state = createMockGameState();
      state.players.player.deck = [createMockCard('c1')];
      state.players.player.drawTimer = 8;

      const result = system.update(state, 5); // timer becomes 13, drawRate is 10 => overflow 3

      expect(result.players.player.hand).toHaveLength(1);
      expect(result.players.player.drawTimer).toBe(3);
    });

    it('draws multiple cards if enough time has passed', () => {
      const state = createMockGameState();
      state.players.player.castleType = createMockCastleType(5);
      state.players.player.deck = [createMockCard('c1'), createMockCard('c2'), createMockCard('c3')];
      state.players.player.drawTimer = 0;

      const result = system.update(state, 12); // 12/5 = 2 draws with 2 overflow

      expect(result.players.player.hand).toHaveLength(2);
      expect(result.players.player.deck).toHaveLength(1);
      expect(result.players.player.drawTimer).toBe(2);
    });

    it('draws first card from deck (FIFO order)', () => {
      const state = createMockGameState();
      const card1 = createMockCard('c1');
      const card2 = createMockCard('c2');
      state.players.player.deck = [card1, card2];
      state.players.player.drawTimer = 9;

      const result = system.update(state, 1);

      expect(result.players.player.hand[0]).toEqual(card1);
      expect(result.players.player.deck[0]).toEqual(card2);
    });
  });

  describe('skip conditions', () => {
    it('skips draw when hand is at max capacity', () => {
      const state = createMockGameState();
      state.players.player.hand = Array.from({ length: MAX_HAND_SIZE }, (_, i) => createMockCard(`h${i}`));
      state.players.player.deck = [createMockCard('c1')];
      state.players.player.drawTimer = 9;

      const result = system.update(state, 1);

      expect(result.players.player.hand).toHaveLength(MAX_HAND_SIZE);
      expect(result.players.player.deck).toHaveLength(1); // card stays in deck
      expect(result.players.player.drawTimer).toBe(0); // timer still resets
    });

    it('skips draw when deck is empty', () => {
      const state = createMockGameState();
      state.players.player.deck = [];
      state.players.player.drawTimer = 9;

      const result = system.update(state, 1);

      expect(result.players.player.hand).toHaveLength(0);
      expect(result.players.player.drawTimer).toBe(0); // timer still resets
    });
  });

  describe('game status guard', () => {
    it('does not advance timer when game is not active', () => {
      const state = createMockGameState({ status: 'waiting-for-first-card' });
      state.players.player.drawTimer = 5;
      state.players.player.deck = [createMockCard('c1')];

      const result = system.update(state, 10);

      expect(result.players.player.drawTimer).toBe(5);
      expect(result.players.player.hand).toHaveLength(0);
    });

    it('does not draw when game has ended', () => {
      const state = createMockGameState({ status: 'ended' });
      state.players.player.drawTimer = 9;
      state.players.player.deck = [createMockCard('c1')];

      const result = system.update(state, 1);

      expect(result.players.player.drawTimer).toBe(9);
      expect(result.players.player.hand).toHaveLength(0);
    });
  });

  describe('both players', () => {
    it('processes both player and AI independently', () => {
      const state = createMockGameState();
      state.players.player.deck = [createMockCard('p1')];
      state.players.player.drawTimer = 9;
      state.players.player.castleType = createMockCastleType(10);

      state.players.ai.deck = [createMockCard('a1')];
      state.players.ai.drawTimer = 6;
      state.players.ai.castleType = createMockCastleType(7); // Orc Den rate

      const result = system.update(state, 1);

      // Player: timer was 9+1=10 >= 10 => draw
      expect(result.players.player.hand).toHaveLength(1);
      expect(result.players.player.drawTimer).toBe(0);

      // AI: timer was 6+1=7 >= 7 => draw
      expect(result.players.ai.hand).toHaveLength(1);
      expect(result.players.ai.drawTimer).toBe(0);
    });
  });
});
