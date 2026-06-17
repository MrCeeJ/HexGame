import { describe, it, expect, beforeEach } from 'vitest';
import { AISystem } from './ai-system';
import { hexDistance } from '../core/hex-utils';
import {
  GameState,
  HexBoard,
  HexCell,
  PlayerState,
  Castle,
  ResourcePool,
  CastleTypeDefinition,
  CardDefinition,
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
    passiveProduction: { Food: 1, Wood: 1, Stone: 1 },
    passiveBonus: { target: 'buildings', property: 'harvestRate', modifier: { type: 'multiplier', value: 1.25 } },
    drawRate: 12,
    ...overrides,
  };
}

function makeCastle(owner: PlayerId, health = 800, maxHealth = 800): Castle {
  return {
    id: `${owner}-castle`,
    owner,
    position: { q: 0, r: owner === 'player' ? 5 : -5 },
    health,
    maxHealth,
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

function makeCard(overrides: Partial<CardDefinition> = {}): CardDefinition {
  return {
    id: 'card-1',
    name: 'Test Card',
    type: 'building',
    costType: 'Gold',
    costAmount: 10,
    visualAppearance: 'mine-01',
    harvestRadius: 2,
    harvestEntries: [{ resourceType: 'Gold', harvestRate: 3 }],
    unitSpawnRate: 0,
    unitHealth: 0,
    unitAttackDamage: 0,
    unitMovementSpeed: 0,
    attributes: [],
    ...overrides,
  };
}

function makeBoard(cells: [number, number, string][], aiTerritory?: Set<string>): HexBoard {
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
    playerTerritory: new Set<string>(),
    aiTerritory: aiTerritory ?? new Set<string>(),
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

describe('AISystem', () => {
  let system: AISystem;
  const tickDelta = 0.5;

  beforeEach(() => {
    system = new AISystem();
  });

  describe('decision timer', () => {
    it('does not act until the decision interval has elapsed', () => {
      // Set up a state where the AI has cards and resources
      const aiTerritory = new Set(['0,-5', '1,-5', '2,-5']);
      const board = makeBoard(
        [[0, -5, 'grass'], [1, -5, 'grass'], [2, -5, 'grass']],
        aiTerritory
      );
      const card = makeCard({ costAmount: 5 });
      const state = makeGameState({
        board,
        players: {
          player: makePlayerState('player'),
          ai: makePlayerState('ai', {
            hand: [card],
            resources: makeResourcePool({ Gold: 20 }),
          }),
        },
      });

      // After just one tick (0.5s), AI should NOT have played a card
      // because the minimum interval is 3 seconds
      const result = system.update(state, tickDelta);
      expect(result.players.ai.hand.length).toBe(1);
    });

    it('acts after sufficient time has elapsed (3-5 seconds)', () => {
      const aiTerritory = new Set(['0,-5', '1,-5', '2,-5']);
      const board = makeBoard(
        [[0, -5, 'gold-vein'], [1, -5, 'gold-vein'], [2, -5, 'gold-vein']],
        aiTerritory
      );
      const card = makeCard({ costAmount: 5 });
      const state = makeGameState({
        board,
        players: {
          player: makePlayerState('player'),
          ai: makePlayerState('ai', {
            hand: [card],
            resources: makeResourcePool({ Gold: 20 }),
          }),
        },
      });

      // Accumulate enough time to guarantee a decision (6 seconds covers the max 5s interval)
      let currentState = state;
      for (let i = 0; i < 12; i++) {
        currentState = system.update(currentState, tickDelta);
      }

      // After 6 seconds (12 ticks at 0.5s), the AI should have played a card
      expect(currentState.players.ai.hand.length).toBe(0);
    });
  });

  describe('strategy determination', () => {
    it('does nothing when game is not active', () => {
      const state = makeGameState({ status: 'waiting-for-first-card' });
      const result = system.update(state, 10); // large tick to bypass timer
      expect(result).toEqual(state);
    });

    it('does nothing when AI has no cards in hand', () => {
      const state = makeGameState({
        players: {
          player: makePlayerState('player'),
          ai: makePlayerState('ai', { hand: [] }),
        },
      });

      // Accumulate enough time
      let currentState = state;
      for (let i = 0; i < 12; i++) {
        currentState = system.update(currentState, tickDelta);
      }

      expect(currentState.players.ai.hand.length).toBe(0);
    });

    it('prioritizes resource buildings when resources below 50% threshold', () => {
      // Most expensive card costs 20 Gold, so threshold = 10
      // AI has 5 Gold (below threshold)
      const aiTerritory = new Set(['0,-5', '1,-5', '2,-5', '3,-5']);
      const board = makeBoard(
        [[0, -5, 'gold-vein'], [1, -5, 'gold-vein'], [2, -5, 'gold-vein'], [3, -5, 'gold-vein']],
        aiTerritory
      );

      const resourceCard = makeCard({
        id: 'resource-card',
        name: 'Resource Building',
        type: 'building',
        costType: 'Gold',
        costAmount: 5,
      });
      const unitCard = makeCard({
        id: 'unit-card',
        name: 'Unit Building',
        type: 'unit-producing',
        costType: 'Gold',
        costAmount: 5,
      });
      const expensiveCard = makeCard({
        id: 'expensive-card',
        name: 'Expensive Card',
        type: 'building',
        costType: 'Gold',
        costAmount: 20,
      });

      const state = makeGameState({
        board,
        players: {
          player: makePlayerState('player'),
          ai: makePlayerState('ai', {
            hand: [resourceCard, unitCard, expensiveCard],
            resources: makeResourcePool({ Gold: 5 }), // below 50% of 20 = 10
          }),
        },
      });

      // Run enough ticks for AI to make a decision
      let currentState = state;
      for (let i = 0; i < 12; i++) {
        currentState = system.update(currentState, tickDelta);
      }

      // AI should have played the resource card (type: 'building'), not the unit card
      const playedCards = state.players.ai.hand.filter(
        (card) => !currentState.players.ai.hand.some((c) => c.id === card.id)
      );
      // The AI should have played one card
      expect(playedCards.length).toBe(1);
      // It should be the resource card (since resources are below threshold)
      expect(playedCards[0].type).toBe('building');
    });

    it('prioritizes unit-producing buildings when resources at/above 50% threshold', () => {
      const aiTerritory = new Set(['0,-5', '1,-5', '2,-5', '3,-5']);
      const board = makeBoard(
        [[0, -5, 'grass'], [1, -5, 'grass'], [2, -5, 'grass'], [3, -5, 'grass']],
        aiTerritory
      );

      const resourceCard = makeCard({
        id: 'resource-card',
        name: 'Resource Building',
        type: 'building',
        costType: 'Gold',
        costAmount: 5,
      });
      const unitCard = makeCard({
        id: 'unit-card',
        name: 'Unit Building',
        type: 'unit-producing',
        costType: 'Gold',
        costAmount: 5,
        unitSpawnRate: 3,
        unitHealth: 50,
        unitAttackDamage: 10,
        unitMovementSpeed: 2,
      });

      const state = makeGameState({
        board,
        players: {
          player: makePlayerState('player'),
          ai: makePlayerState('ai', {
            hand: [resourceCard, unitCard],
            resources: makeResourcePool({ Gold: 10 }), // at 50% of most expensive (unitCard: 5) = 2.5, so 10 >= 2.5
          }),
        },
      });

      let currentState = state;
      for (let i = 0; i < 12; i++) {
        currentState = system.update(currentState, tickDelta);
      }

      const playedCards = state.players.ai.hand.filter(
        (card) => !currentState.players.ai.hand.some((c) => c.id === card.id)
      );
      expect(playedCards.length).toBe(1);
      expect(playedCards[0].type).toBe('unit-producing');
    });

    it('enters emergency mode when castle health is below 30%', () => {
      // Castle at 20% health (160/800) - emergency mode
      const castlePos = { q: 0, r: -5 };
      const aiTerritory = new Set(['0,-5', '1,-5', '0,-4', '1,-4', '2,-5']);
      const board = makeBoard(
        [
          [0, -5, 'grass'],
          [1, -5, 'grass'],
          [0, -4, 'grass'],
          [1, -4, 'grass'],
          [2, -5, 'grass'],
        ],
        aiTerritory
      );
      // Mark castle cell as occupied
      board.cells.get('0,-5')!.entityId = 'ai-castle';

      const unitCard = makeCard({
        id: 'unit-card',
        name: 'Unit Building',
        type: 'unit-producing',
        costType: 'Gold',
        costAmount: 5,
        unitSpawnRate: 3,
        unitHealth: 50,
        unitAttackDamage: 10,
        unitMovementSpeed: 2,
      });

      const state = makeGameState({
        board,
        players: {
          player: makePlayerState('player'),
          ai: makePlayerState('ai', {
            hand: [unitCard],
            resources: makeResourcePool({ Gold: 20 }),
            castle: {
              id: 'ai-castle',
              owner: 'ai',
              position: castlePos,
              health: 160, // 20% of 800
              maxHealth: 800,
              castleType: 'Wizard Tower',
            },
          }),
        },
      });

      let currentState = state;
      for (let i = 0; i < 12; i++) {
        currentState = system.update(currentState, tickDelta);
      }

      // AI should have played the unit card
      expect(currentState.players.ai.hand.length).toBe(0);

      // The building should be placed within 2 cells of the castle
      if (currentState.buildings.length > 0) {
        const building = currentState.buildings[currentState.buildings.length - 1];
        const dist = hexDistance(building.position, castlePos);
        expect(dist).toBeLessThanOrEqual(2);
      }
    });
  });

  describe('card selection', () => {
    it('does not play cards it cannot afford', () => {
      const aiTerritory = new Set(['0,-5']);
      const board = makeBoard([[0, -5, 'grass']], aiTerritory);

      const expensiveCard = makeCard({
        id: 'expensive-card',
        costType: 'Gold',
        costAmount: 100,
      });

      const state = makeGameState({
        board,
        players: {
          player: makePlayerState('player'),
          ai: makePlayerState('ai', {
            hand: [expensiveCard],
            resources: makeResourcePool({ Gold: 5 }), // can't afford 100
          }),
        },
      });

      let currentState = state;
      for (let i = 0; i < 12; i++) {
        currentState = system.update(currentState, tickDelta);
      }

      // Card should still be in hand since AI can't afford it
      expect(currentState.players.ai.hand.length).toBe(1);
    });

    it('plays the most expensive affordable card of the priority type', () => {
      const aiTerritory = new Set(['0,-5', '1,-5', '2,-5']);
      const board = makeBoard(
        [[0, -5, 'gold-vein'], [1, -5, 'gold-vein'], [2, -5, 'gold-vein']],
        aiTerritory
      );

      const cheapResource = makeCard({
        id: 'cheap-resource',
        name: 'Cheap Resource',
        type: 'building',
        costType: 'Gold',
        costAmount: 3,
      });
      const expensiveResource = makeCard({
        id: 'expensive-resource',
        name: 'Expensive Resource',
        type: 'building',
        costType: 'Gold',
        costAmount: 8,
      });

      const state = makeGameState({
        board,
        players: {
          player: makePlayerState('player'),
          ai: makePlayerState('ai', {
            hand: [cheapResource, expensiveResource],
            resources: makeResourcePool({ Gold: 3 }), // below 50% of 8 = 4, so resource priority
          }),
        },
      });

      let currentState = state;
      for (let i = 0; i < 12; i++) {
        currentState = system.update(currentState, tickDelta);
      }

      // Should play cheapResource since it can't afford expensiveResource
      const playedCards = state.players.ai.hand.filter(
        (card) => !currentState.players.ai.hand.some((c) => c.id === card.id)
      );
      expect(playedCards.length).toBe(1);
      expect(playedCards[0].id).toBe('cheap-resource');
    });
  });

  describe('placement', () => {
    it('does not place buildings in player territory', () => {
      const playerTerritory = new Set(['0,5', '1,5']);
      const aiTerritory = new Set(['0,-5']);
      const cellMap = new Map<string, HexCell>();

      // Only player territory cells available except one AI territory cell
      for (const [q, r] of [[0, 5], [1, 5], [0, -5]] as [number, number][]) {
        const key = `${q},${r}`;
        cellMap.set(key, {
          coord: { q, r },
          terrain: 'grass',
          resource: null,
          resourceAmount: 100,
          entityId: null,
        });
      }

      const board: HexBoard = {
        mapId: 'test-map',
        size: 11,
        cells: cellMap,
        playerTerritory,
        aiTerritory,
      };

      const card = makeCard({ costAmount: 5 });
      const state = makeGameState({
        board,
        players: {
          player: makePlayerState('player'),
          ai: makePlayerState('ai', {
            hand: [card],
            resources: makeResourcePool({ Gold: 20 }),
          }),
        },
      });

      let currentState = state;
      for (let i = 0; i < 12; i++) {
        currentState = system.update(currentState, tickDelta);
      }

      // AI should have placed building only in AI territory
      if (currentState.buildings.length > 0) {
        const building = currentState.buildings[currentState.buildings.length - 1];
        const key = `${building.position.q},${building.position.r}`;
        expect(playerTerritory.has(key)).toBe(false);
      }
    });

    it('only makes one play per decision interval', () => {
      const aiTerritory = new Set(['0,-5', '1,-5', '2,-5', '3,-5', '4,-5']);
      const board = makeBoard(
        [[0, -5, 'grass'], [1, -5, 'grass'], [2, -5, 'grass'], [3, -5, 'grass'], [4, -5, 'grass']],
        aiTerritory
      );

      const cards = Array.from({ length: 5 }, (_, i) =>
        makeCard({ id: `card-${i}`, name: `Card ${i}`, costAmount: 2 })
      );

      const state = makeGameState({
        board,
        players: {
          player: makePlayerState('player'),
          ai: makePlayerState('ai', {
            hand: cards,
            resources: makeResourcePool({ Gold: 100 }),
          }),
        },
      });

      // Advance exactly enough ticks for one decision (max 5s = 10 ticks)
      // but also make sure only one card is played per interval
      let currentState = state;
      // First decision cycle: advance enough to trigger once
      for (let i = 0; i < 10; i++) {
        currentState = system.update(currentState, tickDelta);
      }

      // Should have played at most 1 card in first 5 seconds
      const cardsPlayed = 5 - currentState.players.ai.hand.length;
      expect(cardsPlayed).toBeLessThanOrEqual(1);
    });
  });
});
