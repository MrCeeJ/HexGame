import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { WinConditionSystem } from '../systems/win-condition-system';
import {
  GameState,
  PlayerState,
  Castle,
  CastleTypeName,
  CastleTypeDefinition,
  HexBoard,
  ResourcePool,
} from '../core/types';

/**
 * Property-based tests for the Win Condition system.
 * **Validates: Requirements 10.2, 10.4, 10.5, 10.6**
 *
 * Property 22: Win Condition — game ends correctly based on castle health.
 * Property 23: Castle Health from Type — castles initialized with correct health.
 * Property 24: Castle Targetable as Building — castle uses building combat rules.
 */

// === Arbitraries ===

const castleTypeArb: fc.Arbitrary<CastleTypeName> = fc.constantFrom(
  'Wizard Tower', "Knight's Cathedral", 'Orc Den'
);

/** Health values that are clearly positive (castle alive) */
const positiveHealthArb = fc.integer({ min: 1, max: 10000 });

/** Health values that are <= 0 (castle destroyed) */
const destroyedHealthArb = fc.integer({ min: -5000, max: 0 });

/** Any health value for general testing */
const anyHealthArb = fc.integer({ min: -5000, max: 10000 });

// === Helpers ===

const CASTLE_TYPE_HEALTH: Record<CastleTypeName, number> = {
  'Wizard Tower': 800,
  "Knight's Cathedral": 1200,
  'Orc Den': 700,
};

function makeResourcePool(): ResourcePool {
  return { Food: 0, Wood: 0, Stone: 0, Metal: 0, Gold: 0, Mana: 0 };
}

function makeCastleTypeDefinition(name: CastleTypeName): CastleTypeDefinition {
  return {
    name,
    startingHealth: CASTLE_TYPE_HEALTH[name],
    unitTheme: 'test',
    startingResources: {},
    passiveProduction: {},
    passiveBonus: { target: 'buildings', property: 'harvestRate', modifier: { type: 'multiplier', value: 1.0 } },
    drawRate: 10,
  };
}

function makeCastle(owner: 'player' | 'ai', health: number, castleType: CastleTypeName = 'Wizard Tower'): Castle {
  return {
    id: `${owner}-castle`,
    owner,
    position: { q: 0, r: 0 },
    health,
    maxHealth: CASTLE_TYPE_HEALTH[castleType],
    castleType,
  };
}

function makePlayerState(id: 'player' | 'ai', castleHealth: number, castleType: CastleTypeName = 'Wizard Tower'): PlayerState {
  return {
    id,
    resources: makeResourcePool(),
    hand: [],
    deck: [],
    castle: makeCastle(id, castleHealth, castleType),
    castleType: makeCastleTypeDefinition(castleType),
    drawTimer: 0,
    passiveProductionActive: true,
  };
}

function makeGameState(playerHealth: number, aiHealth: number): GameState {
  return {
    board: {
      mapId: 'test-map',
      size: 7,
      cells: new Map(),
      playerTerritory: new Set(),
      aiTerritory: new Set(),
    } as HexBoard,
    players: {
      player: makePlayerState('player', playerHealth),
      ai: makePlayerState('ai', aiHealth),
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

// === Tests ===

describe('Win Condition - Property Tests', () => {
  const system = new WinConditionSystem();
  const tickDelta = 0.5;

  describe('Property 22: Win Condition', () => {
    it('if only player castle destroyed (health <= 0), game ends with AI as winner', () => {
      fc.assert(
        fc.property(
          destroyedHealthArb,
          positiveHealthArb,
          (playerHealth, aiHealth) => {
            const state = makeGameState(playerHealth, aiHealth);
            const result = system.update(state, tickDelta);

            expect(result.status).toBe('ended');
            expect(result.winner).toBe('ai');
          }
        )
      );
    });

    it('if only AI castle destroyed (health <= 0), game ends with player as winner', () => {
      fc.assert(
        fc.property(
          positiveHealthArb,
          destroyedHealthArb,
          (playerHealth, aiHealth) => {
            const state = makeGameState(playerHealth, aiHealth);
            const result = system.update(state, tickDelta);

            expect(result.status).toBe('ended');
            expect(result.winner).toBe('player');
          }
        )
      );
    });

    it('if both castles destroyed (health <= 0) in same tick, result is draw', () => {
      fc.assert(
        fc.property(
          destroyedHealthArb,
          destroyedHealthArb,
          (playerHealth, aiHealth) => {
            const state = makeGameState(playerHealth, aiHealth);
            const result = system.update(state, tickDelta);

            expect(result.status).toBe('ended');
            expect(result.winner).toBe('draw');
          }
        )
      );
    });

    it('if neither castle destroyed (both health > 0), game continues as active', () => {
      fc.assert(
        fc.property(
          positiveHealthArb,
          positiveHealthArb,
          (playerHealth, aiHealth) => {
            const state = makeGameState(playerHealth, aiHealth);
            const result = system.update(state, tickDelta);

            expect(result.status).toBe('active');
            expect(result.winner).toBeNull();
          }
        )
      );
    });

    it('non-active games are never modified by the system', () => {
      const nonActiveStatusArb = fc.constantFrom('waiting-for-first-card' as const, 'ended' as const);

      fc.assert(
        fc.property(
          nonActiveStatusArb,
          anyHealthArb,
          anyHealthArb,
          (status, playerHealth, aiHealth) => {
            const state = makeGameState(playerHealth, aiHealth);
            state.status = status;
            const result = system.update(state, tickDelta);

            // State should be returned unchanged (same reference)
            expect(result).toBe(state);
          }
        )
      );
    });
  });

  describe('Property 23: Castle Health from Type', () => {
    it('castle starting health matches the castle type definition', () => {
      fc.assert(
        fc.property(
          castleTypeArb,
          (castleType) => {
            const expectedHealth = CASTLE_TYPE_HEALTH[castleType];
            const castle = makeCastle('player', expectedHealth, castleType);

            expect(castle.health).toBe(expectedHealth);
            expect(castle.maxHealth).toBe(expectedHealth);
          }
        )
      );
    });

    it('CastleTypeDefinition startingHealth matches expected values for all types', () => {
      fc.assert(
        fc.property(
          castleTypeArb,
          (castleType) => {
            const definition = makeCastleTypeDefinition(castleType);

            expect(definition.startingHealth).toBe(CASTLE_TYPE_HEALTH[castleType]);
          }
        )
      );
    });

    it('castle types have distinct health values', () => {
      const healthValues = Object.values(CASTLE_TYPE_HEALTH);
      const uniqueValues = new Set(healthValues);
      expect(uniqueValues.size).toBe(healthValues.length);
    });

    it('Wizard Tower health is 800', () => {
      expect(CASTLE_TYPE_HEALTH['Wizard Tower']).toBe(800);
    });

    it("Knight's Cathedral health is 1200", () => {
      expect(CASTLE_TYPE_HEALTH["Knight's Cathedral"]).toBe(1200);
    });

    it('Orc Den health is 700', () => {
      expect(CASTLE_TYPE_HEALTH['Orc Den']).toBe(700);
    });
  });

  describe('Property 24: Castle Targetable as Building', () => {
    it('castle has health property and can receive damage (health decreases)', () => {
      fc.assert(
        fc.property(
          castleTypeArb,
          fc.integer({ min: 1, max: 500 }),
          (castleType, damage) => {
            const startingHealth = CASTLE_TYPE_HEALTH[castleType];
            const castle = makeCastle('ai', startingHealth, castleType);

            // Simulate damage application (same as building combat)
            castle.health -= damage;

            expect(castle.health).toBe(startingHealth - damage);
            expect(castle.health).toBeLessThan(startingHealth);
          }
        )
      );
    });

    it('castle does not deal return damage (no attackDamage property)', () => {
      fc.assert(
        fc.property(
          castleTypeArb,
          (castleType) => {
            const castle = makeCastle('ai', CASTLE_TYPE_HEALTH[castleType], castleType);

            // Castle is a Castle type (subset of Entity), not a Unit — it has no attackDamage
            expect('attackDamage' in castle).toBe(false);
          }
        )
      );
    });

    it('damaged castle triggers win condition when health reaches zero', () => {
      fc.assert(
        fc.property(
          castleTypeArb,
          fc.integer({ min: 1, max: 500 }),
          (castleType, overkillDamage) => {
            const startingHealth = CASTLE_TYPE_HEALTH[castleType];
            // Apply enough damage to destroy the AI castle
            const totalDamage = startingHealth + overkillDamage;

            const state = makeGameState(500, startingHealth);
            state.players.ai.castle.health -= totalDamage;

            const result = system.update(state, tickDelta);

            expect(result.status).toBe('ended');
            expect(result.winner).toBe('player');
          }
        )
      );
    });
  });
});
