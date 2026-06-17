import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fc from 'fast-check';
import { GameLoop, GameSystem } from '../core/game-loop';
import { playCard } from '../core/card-play';
import type {
  GameState,
  PlayerState,
  Castle,
  ResourcePool,
  ResourceType,
  CastleTypeName,
  CastleTypeDefinition,
  CardDefinition,
  HexCell,
} from '../core/types';
import { TICK_DURATION } from '../core/constants';
import { coordToKey } from '../core/hex-utils';

// --- Castle Type Definitions (matching design doc) ---

const CASTLE_TYPES: Record<CastleTypeName, CastleTypeDefinition> = {
  'Wizard Tower': {
    name: 'Wizard Tower',
    startingHealth: 800,
    unitTheme: 'mage',
    startingResources: { Gold: 11, Mana: 6 },
    passiveProduction: { Food: 1, Wood: 1, Stone: 1, Mana: 1, Gold: 1 },
    passiveBonus: {
      target: 'buildings',
      property: 'harvestRate',
      modifier: { type: 'multiplier', value: 1.25 },
    },
    drawRate: 12,
  },
  "Knight's Cathedral": {
    name: "Knight's Cathedral",
    startingHealth: 1200,
    unitTheme: 'knight',
    startingResources: { Gold: 10, Stone: 5 },
    passiveProduction: { Food: 2, Wood: 1, Stone: 2 },
    passiveBonus: {
      target: 'units',
      property: 'health',
      modifier: { type: 'multiplier', value: 1.25 },
    },
    drawRate: 10,
  },
  'Orc Den': {
    name: 'Orc Den',
    startingHealth: 700,
    unitTheme: 'orc',
    startingResources: { Gold: 15, Food: 5 },
    passiveProduction: { Food: 2, Wood: 2, Stone: 1 },
    passiveBonus: {
      target: 'units',
      property: 'attackDamage',
      modifier: { type: 'multiplier', value: 1.25 },
    },
    drawRate: 7,
  },
};

// --- Arbitraries ---

const castleTypeNameArb: fc.Arbitrary<CastleTypeName> = fc.constantFrom(
  'Wizard Tower', "Knight's Cathedral", 'Orc Den'
);

function emptyResourcePool(): ResourcePool {
  return { Food: 0, Wood: 0, Stone: 0, Metal: 0, Gold: 0, Mana: 0 };
}

/**
 * Creates the starting resource pool for a given castle type.
 */
function startingResourcesFor(castleType: CastleTypeDefinition): ResourcePool {
  const pool = emptyResourcePool();
  for (const [key, value] of Object.entries(castleType.startingResources)) {
    if (value !== undefined) {
      pool[key as ResourceType] = value;
    }
  }
  return pool;
}

/**
 * Creates a game state in 'waiting-for-first-card' status with the given castle types.
 * Includes board cells around both castle positions and a few cards in hand/deck.
 */
function createWaitingGameState(
  playerCastleTypeName: CastleTypeName,
  aiCastleTypeName: CastleTypeName
): GameState {
  const playerCastleDef = CASTLE_TYPES[playerCastleTypeName];
  const aiCastleDef = CASTLE_TYPES[aiCastleTypeName];

  const playerCastle: Castle = {
    id: 'player-castle',
    owner: 'player',
    position: { q: 0, r: 6 },
    health: playerCastleDef.startingHealth,
    maxHealth: playerCastleDef.startingHealth,
    castleType: playerCastleTypeName,
  };

  const aiCastle: Castle = {
    id: 'ai-castle',
    owner: 'ai',
    position: { q: 0, r: -6 },
    health: aiCastleDef.startingHealth,
    maxHealth: aiCastleDef.startingHealth,
    castleType: aiCastleTypeName,
  };

  // Create board cells around castle positions and neutral zone
  const cells = new Map<string, HexCell>();
  const playerTerritory = new Set<string>();
  const aiTerritory = new Set<string>();

  for (let q = -3; q <= 3; q++) {
    for (let r = -6; r <= 6; r++) {
      const key = coordToKey({ q, r });
      // Use gold-vein terrain so the default test card (Gold-harvesting building)
      // passes terrain validation.
      cells.set(key, {
        coord: { q, r },
        terrain: 'gold-vein',
        resource: 'Gold',
        resourceAmount: 100,
        entityId: null,
      });
      if (r > 0) playerTerritory.add(key);
      else if (r < 0) aiTerritory.add(key);
    }
  }

  // Mark castle cells as occupied
  const playerCastleKey = coordToKey({ q: 0, r: 6 });
  const aiCastleKey = coordToKey({ q: 0, r: -6 });
  const playerCell = cells.get(playerCastleKey)!;
  cells.set(playerCastleKey, { ...playerCell, entityId: 'player-castle' });
  const aiCell = cells.get(aiCastleKey)!;
  cells.set(aiCastleKey, { ...aiCell, entityId: 'ai-castle' });

  // Create a card in the player's hand (for transition test)
  const testCard: CardDefinition = {
    id: 'test-card-1',
    name: 'Test Building',
    type: 'building',
    costType: 'Gold',
    costAmount: 5,
    visualAppearance: 'mine-01',
    harvestRadius: 1,
    harvestEntries: [{ resourceType: 'Gold', harvestRate: 2 }],
    unitSpawnRate: 0,
    unitHealth: 0,
    unitAttackDamage: 0,
    unitMovementSpeed: 0,
    attributes: [],
  };

  const playerState: PlayerState = {
    id: 'player',
    resources: startingResourcesFor(playerCastleDef),
    hand: [testCard],
    deck: [],
    castle: playerCastle,
    castleType: playerCastleDef,
    drawTimer: 0,
    passiveProductionActive: true,
  };

  const aiState: PlayerState = {
    id: 'ai',
    resources: startingResourcesFor(aiCastleDef),
    hand: [],
    deck: [],
    castle: aiCastle,
    castleType: aiCastleDef,
    drawTimer: 0,
    passiveProductionActive: true,
  };

  return {
    board: {
      mapId: 'test-map',
      size: 7,
      cells,
      playerTerritory,
      aiTerritory,
    },
    players: { player: playerState, ai: aiState },
    buildings: [],
    units: [],
    tickCount: 0,
    elapsedTime: 0,
    status: 'waiting-for-first-card',
    winner: null,
    matchStatistics: {
      player: { buildingsProduced: 0, unitsProduced: 0, totalDamageDealt: 0 },
      ai: { buildingsProduced: 0, unitsProduced: 0, totalDamageDealt: 0 },
    },
  };
}

/**
 * A tracking system that records how many times update() was called.
 */
function createTrackingSystem(): { system: GameSystem; callCount: () => number } {
  let count = 0;
  return {
    system: {
      update(state: GameState, _tickDelta: number): GameState {
        count++;
        return state;
      },
    },
    callCount: () => count,
  };
}

// --- Tests ---

describe('Property 36: Simulation Paused in Waiting State', () => {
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

  /**
   * **Validates: Requirements 5.10**
   *
   * For any GameState with status 'waiting-for-first-card', after N simulated frames:
   * - tickCount remains 0
   * - elapsedTime remains 0
   * - Player resource pools equal Castle_Type starting resources (no accumulation)
   * - Draw timers have not advanced
   * - No units have been spawned
   */
  describe('simulation remains frozen while waiting-for-first-card', () => {
    it('tickCount and elapsedTime remain 0 after N frames for any castle type', () => {
      fc.assert(
        fc.property(
          castleTypeNameArb,
          castleTypeNameArb,
          fc.integer({ min: 1, max: 20 }), // N frames
          (playerCastleType, aiCastleType, numFrames) => {
            // Reset mocks for each property run
            rafCallbacks = [];
            rafId = 0;

            const state = createWaitingGameState(playerCastleType, aiCastleType);
            const { system, callCount } = createTrackingSystem();
            const loop = new GameLoop(state, [system]);

            vi.spyOn(performance, 'now').mockReturnValue(0);
            loop.start();

            // Simulate N frames, each advancing by one tick duration
            for (let i = 1; i <= numFrames; i++) {
              simulateFrame(i * TICK_DURATION * 1000);
            }

            const finalState = loop.getState();

            // tickCount must remain 0
            expect(finalState.tickCount).toBe(0);
            // elapsedTime must remain 0
            expect(finalState.elapsedTime).toBe(0);
            // No systems should have been called
            expect(callCount()).toBe(0);

            loop.stop();
          }
        ),
        { numRuns: 50 }
      );
    });

    it('player resource pools equal Castle_Type starting resources (no accumulation)', () => {
      fc.assert(
        fc.property(
          castleTypeNameArb,
          castleTypeNameArb,
          fc.integer({ min: 1, max: 10 }), // N frames
          (playerCastleType, aiCastleType, numFrames) => {
            rafCallbacks = [];
            rafId = 0;

            const state = createWaitingGameState(playerCastleType, aiCastleType);
            const playerCastleDef = CASTLE_TYPES[playerCastleType];
            const aiCastleDef = CASTLE_TYPES[aiCastleType];
            const expectedPlayerResources = startingResourcesFor(playerCastleDef);
            const expectedAiResources = startingResourcesFor(aiCastleDef);

            const loop = new GameLoop(state, []);

            vi.spyOn(performance, 'now').mockReturnValue(0);
            loop.start();

            // Simulate N frames
            for (let i = 1; i <= numFrames; i++) {
              simulateFrame(i * TICK_DURATION * 1000);
            }

            const finalState = loop.getState();

            // Player resources must not have changed from starting
            const allTypes: ResourceType[] = ['Food', 'Wood', 'Stone', 'Metal', 'Gold', 'Mana'];
            for (const rt of allTypes) {
              expect(finalState.players.player.resources[rt]).toBe(expectedPlayerResources[rt]);
              expect(finalState.players.ai.resources[rt]).toBe(expectedAiResources[rt]);
            }

            loop.stop();
          }
        ),
        { numRuns: 50 }
      );
    });

    it('draw timers have not advanced after N frames', () => {
      fc.assert(
        fc.property(
          castleTypeNameArb,
          castleTypeNameArb,
          fc.integer({ min: 1, max: 15 }),
          (playerCastleType, aiCastleType, numFrames) => {
            rafCallbacks = [];
            rafId = 0;

            const state = createWaitingGameState(playerCastleType, aiCastleType);
            const loop = new GameLoop(state, []);

            vi.spyOn(performance, 'now').mockReturnValue(0);
            loop.start();

            for (let i = 1; i <= numFrames; i++) {
              simulateFrame(i * TICK_DURATION * 1000);
            }

            const finalState = loop.getState();

            // Draw timers must remain at 0
            expect(finalState.players.player.drawTimer).toBe(0);
            expect(finalState.players.ai.drawTimer).toBe(0);

            loop.stop();
          }
        ),
        { numRuns: 50 }
      );
    });

    it('no units have been spawned after N frames', () => {
      fc.assert(
        fc.property(
          castleTypeNameArb,
          castleTypeNameArb,
          fc.integer({ min: 1, max: 15 }),
          (playerCastleType, aiCastleType, numFrames) => {
            rafCallbacks = [];
            rafId = 0;

            const state = createWaitingGameState(playerCastleType, aiCastleType);
            const loop = new GameLoop(state, []);

            vi.spyOn(performance, 'now').mockReturnValue(0);
            loop.start();

            for (let i = 1; i <= numFrames; i++) {
              simulateFrame(i * TICK_DURATION * 1000);
            }

            const finalState = loop.getState();

            // No units should exist
            expect(finalState.units).toHaveLength(0);

            loop.stop();
          }
        ),
        { numRuns: 50 }
      );
    });
  });

  /**
   * **Validates: Requirements 5.10**
   *
   * State transitions to 'active' only when player plays first card successfully.
   */
  describe('state transitions to active only on first card play', () => {
    it('playing a card transitions status from waiting-for-first-card to active', () => {
      fc.assert(
        fc.property(
          castleTypeNameArb,
          castleTypeNameArb,
          (playerCastleType, aiCastleType) => {
            const state = createWaitingGameState(playerCastleType, aiCastleType);
            const playerCastleDef = CASTLE_TYPES[playerCastleType];

            // Ensure the player has enough resources for the card (cost 5 Gold)
            // All castle types have at least 10 Gold in starting resources
            expect(state.players.player.resources.Gold).toBeGreaterThanOrEqual(5);

            // Before playing: status is 'waiting-for-first-card'
            expect(state.status).toBe('waiting-for-first-card');

            // Play the card on a valid cell in player territory
            const card = state.players.player.hand[0];
            const target = { q: 1, r: 1 }; // player territory (r > 0)

            const result = playCard(state, 'player', card, target);

            expect(result.success).toBe(true);
            if (result.success) {
              // Status should transition to 'active'
              expect(result.state.status).toBe('active');
            }
          }
        ),
        { numRuns: 50 }
      );
    });

    it('failed card play does not transition state (insufficient resources)', () => {
      fc.assert(
        fc.property(
          castleTypeNameArb,
          castleTypeNameArb,
          (playerCastleType, aiCastleType) => {
            const state = createWaitingGameState(playerCastleType, aiCastleType);

            // Deplete all Gold so the card play fails
            state.players.player.resources.Gold = 0;

            const card = state.players.player.hand[0];
            const target = { q: 1, r: 1 };

            const result = playCard(state, 'player', card, target);

            // Play should fail
            expect(result.success).toBe(false);
            // Status should remain 'waiting-for-first-card'
            expect(state.status).toBe('waiting-for-first-card');
          }
        ),
        { numRuns: 50 }
      );
    });

    it('failed card play does not transition state (invalid placement)', () => {
      fc.assert(
        fc.property(
          castleTypeNameArb,
          castleTypeNameArb,
          (playerCastleType, aiCastleType) => {
            const state = createWaitingGameState(playerCastleType, aiCastleType);

            const card = state.players.player.hand[0];
            // Target an occupied cell (player castle at 0,6)
            const target = { q: 0, r: 6 };

            const result = playCard(state, 'player', card, target);

            // Play should fail
            expect(result.success).toBe(false);
            // Status should remain 'waiting-for-first-card'
            expect(state.status).toBe('waiting-for-first-card');
          }
        ),
        { numRuns: 50 }
      );
    });
  });
});
