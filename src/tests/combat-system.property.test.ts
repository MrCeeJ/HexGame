import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { CombatSystem } from '../systems/combat-system';
import type {
  GameState,
  HexBoard,
  HexCell,
  PlayerState,
  Building,
  Unit,
  Castle,
  ResourcePool,
  PlayerId,
  CastleTypeName,
  CastleTypeDefinition,
  HexCoord,
} from '../core/types';
import { coordToKey, hexNeighbors } from '../core/hex-utils';
import { TICK_DURATION } from '../core/constants';

// --- Helpers ---

function emptyResourcePool(): ResourcePool {
  return { Food: 0, Wood: 0, Stone: 0, Metal: 0, Gold: 0, Mana: 0 };
}

const DEFAULT_CASTLE_TYPE: CastleTypeDefinition = {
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
};

function makeUnit(overrides: Partial<Unit> & { id: string; owner: PlayerId }): Unit {
  return {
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

function makeBuilding(overrides: Partial<Building> & { id: string; owner: PlayerId }): Building {
  return {
    position: { q: 0, r: 0 },
    health: 100,
    maxHealth: 100,
    cardId: 'card-1',
    type: 'resource',
    harvestRadius: 1,
    harvestEntries: [],
    spawnRate: 0,
    spawnTimer: 0,
    occupiedCells: [{ q: 0, r: 0 }],
    attributes: [],
    ...overrides,
  };
}

function createMinimalGameState(options: {
  units?: Unit[];
  buildings?: Building[];
  playerCastlePosition?: HexCoord;
  aiCastlePosition?: HexCoord;
  playerCastleHealth?: number;
  aiCastleHealth?: number;
}): GameState {
  const playerCastle: Castle = {
    id: 'player-castle',
    owner: 'player',
    position: options.playerCastlePosition ?? { q: 0, r: 10 },
    health: options.playerCastleHealth ?? 800,
    maxHealth: 800,
    castleType: 'Wizard Tower',
  };

  const aiCastle: Castle = {
    id: 'ai-castle',
    owner: 'ai',
    position: options.aiCastlePosition ?? { q: 0, r: -10 },
    health: options.aiCastleHealth ?? 800,
    maxHealth: 800,
    castleType: 'Wizard Tower',
  };

  const playerState: PlayerState = {
    id: 'player',
    resources: emptyResourcePool(),
    hand: [],
    deck: [],
    castle: playerCastle,
    castleType: DEFAULT_CASTLE_TYPE,
    drawTimer: 0,
    passiveProductionActive: true,
  };

  const aiState: PlayerState = {
    id: 'ai',
    resources: emptyResourcePool(),
    hand: [],
    deck: [],
    castle: aiCastle,
    castleType: DEFAULT_CASTLE_TYPE,
    drawTimer: 0,
    passiveProductionActive: true,
  };

  return {
    board: {
      mapId: 'test-map',
      size: 11,
      cells: new Map<string, HexCell>(),
      playerTerritory: new Set(),
      aiTerritory: new Set(),
    },
    players: { player: playerState, ai: aiState },
    buildings: options.buildings ?? [],
    units: options.units ?? [],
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

// --- Arbitraries ---

/** Generates a positive attack damage value */
const attackDamageArb = fc.integer({ min: 1, max: 100 });

/** Generates a positive health value */
const healthArb = fc.integer({ min: 1, max: 500 });

/**
 * Generates a pair of adjacent hex positions.
 * Unit A is placed at a random position, Unit B at one of A's neighbors.
 */
const adjacentPositionPairArb = fc.integer({ min: -5, max: 5 }).chain((q) =>
  fc.integer({ min: -5, max: 5 }).chain((r) =>
    fc.integer({ min: 0, max: 5 }).map((dirIdx) => {
      const posA: HexCoord = { q, r };
      const neighbors = hexNeighbors(posA);
      const posB = neighbors[dirIdx];
      return { posA, posB };
    })
  )
);

// --- Tests ---

describe('Combat System Property Tests', () => {
  const system = new CombatSystem();

  /**
   * Property 18: Mutual Combat Damage (Unit vs Unit)
   * **Validates: Requirements 9.1, 9.5**
   *
   * For any two adjacent enemy units A and B, after one combat tick:
   * - A's health decreases by B's attackDamage
   * - B's health decreases by A's attackDamage
   * Damage is simultaneous.
   */
  describe('Property 18: Mutual Combat Damage (Unit vs Unit)', () => {
    it('adjacent enemy units deal mutual simultaneous damage', () => {
      fc.assert(
        fc.property(
          adjacentPositionPairArb,
          attackDamageArb,
          attackDamageArb,
          healthArb,
          healthArb,
          ({ posA, posB }, damageA, damageB, healthA, healthB) => {
            const unitA = makeUnit({
              id: 'unit-a',
              owner: 'player',
              position: posA,
              attackDamage: damageA,
              health: healthA,
              maxHealth: healthA,
              state: 'moving',
            });

            const unitB = makeUnit({
              id: 'unit-b',
              owner: 'ai',
              position: posB,
              attackDamage: damageB,
              health: healthB,
              maxHealth: healthB,
              state: 'moving',
            });

            const state = createMinimalGameState({ units: [unitA, unitB] });

            const result = system.update(state, TICK_DURATION);

            const resultUnitA = result.units.find((u) => u.id === 'unit-a');
            const resultUnitB = result.units.find((u) => u.id === 'unit-b');

            // Both units should have received damage (if they survived)
            if (healthA - damageB > 0) {
              expect(resultUnitA).toBeDefined();
              expect(resultUnitA!.health).toBe(healthA - damageB);
            }
            if (healthB - damageA > 0) {
              expect(resultUnitB).toBeDefined();
              expect(resultUnitB!.health).toBe(healthB - damageA);
            }
          }
        ),
        { numRuns: 200 }
      );
    });

    it('damage is simultaneous - both units take damage even if one would die', () => {
      fc.assert(
        fc.property(
          adjacentPositionPairArb,
          attackDamageArb,
          (positions, damage) => {
            // Both units have health equal to the other's damage (both die)
            const unitA = makeUnit({
              id: 'unit-a',
              owner: 'player',
              position: positions.posA,
              attackDamage: damage,
              health: damage,
              maxHealth: damage,
              state: 'moving',
            });

            const unitB = makeUnit({
              id: 'unit-b',
              owner: 'ai',
              position: positions.posB,
              attackDamage: damage,
              health: damage,
              maxHealth: damage,
              state: 'moving',
            });

            const state = createMinimalGameState({ units: [unitA, unitB] });
            const result = system.update(state, TICK_DURATION);

            // Both should be destroyed (health <= 0 means removal)
            const resultUnitA = result.units.find((u) => u.id === 'unit-a');
            const resultUnitB = result.units.find((u) => u.id === 'unit-b');
            expect(resultUnitA).toBeUndefined();
            expect(resultUnitB).toBeUndefined();
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  /**
   * Property 19: Asymmetric Combat Damage (Unit vs Building)
   * **Validates: Requirements 9.2**
   *
   * For any unit adjacent to an enemy building:
   * - Building health decreases by unit's attackDamage
   * - Unit health remains unchanged from that engagement (building deals no damage)
   */
  describe('Property 19: Asymmetric Combat Damage (Unit vs Building)', () => {
    it('unit damages building but building does not damage unit', () => {
      fc.assert(
        fc.property(
          adjacentPositionPairArb,
          attackDamageArb,
          healthArb,
          healthArb,
          ({ posA, posB }, unitDamage, unitHealth, buildingHealth) => {
            const unit = makeUnit({
              id: 'unit-1',
              owner: 'player',
              position: posA,
              attackDamage: unitDamage,
              health: unitHealth,
              maxHealth: unitHealth,
              state: 'moving',
            });

            const building = makeBuilding({
              id: 'building-1',
              owner: 'ai',
              position: posB,
              health: buildingHealth,
              maxHealth: buildingHealth,
              occupiedCells: [posB],
            });

            const state = createMinimalGameState({
              units: [unit],
              buildings: [building],
            });

            const result = system.update(state, TICK_DURATION);

            // Unit health should be unchanged (building deals no damage)
            const resultUnit = result.units.find((u) => u.id === 'unit-1');
            expect(resultUnit).toBeDefined();
            expect(resultUnit!.health).toBe(unitHealth);

            // Building should have taken unit's damage
            if (buildingHealth - unitDamage > 0) {
              const resultBuilding = result.buildings.find((b) => b.id === 'building-1');
              expect(resultBuilding).toBeDefined();
              expect(resultBuilding!.health).toBe(buildingHealth - unitDamage);
            } else {
              // Building destroyed
              const resultBuilding = result.buildings.find((b) => b.id === 'building-1');
              expect(resultBuilding).toBeUndefined();
            }
          }
        ),
        { numRuns: 200 }
      );
    });
  });

  /**
   * Property 20: Multi-Attacker Damage Stacking
   * **Validates: Requirements 9.6**
   *
   * For any entity adjacent to N attackers with damages [d1..dN],
   * entity health decreases by sum(d1..dN).
   */
  describe('Property 20: Multi-Attacker Damage Stacking', () => {
    it('multiple attackers stack damage independently on a single target', () => {
      fc.assert(
        fc.property(
          fc.integer({ min: -5, max: 5 }),  // target q
          fc.integer({ min: -5, max: 5 }),  // target r
          fc.array(attackDamageArb, { minLength: 2, maxLength: 5 }),
          healthArb,
          (tq, tr, damages, targetHealth) => {
            const targetPos: HexCoord = { q: tq, r: tr };
            const neighbors = hexNeighbors(targetPos);

            // Only use as many attackers as we have neighbor positions
            const numAttackers = Math.min(damages.length, neighbors.length);
            const actualDamages = damages.slice(0, numAttackers);

            // Target is an AI unit
            const targetUnit = makeUnit({
              id: 'target',
              owner: 'ai',
              position: targetPos,
              attackDamage: 5,
              health: targetHealth,
              maxHealth: targetHealth,
              state: 'moving',
            });

            // Create player attacker units at adjacent positions
            const attackers = actualDamages.map((damage, i) =>
              makeUnit({
                id: `attacker-${i}`,
                owner: 'player',
                position: neighbors[i],
                attackDamage: damage,
                health: 500, // High health so they survive counter-attack
                maxHealth: 500,
                state: 'moving',
              })
            );

            const state = createMinimalGameState({
              units: [targetUnit, ...attackers],
            });

            const result = system.update(state, TICK_DURATION);

            const totalDamage = actualDamages.reduce((sum, d) => sum + d, 0);
            // Also target attacks back at one attacker (mutual combat)
            // but the key property is total damage received by target
            const expectedTargetHealth = targetHealth - totalDamage;

            if (expectedTargetHealth > 0) {
              const resultTarget = result.units.find((u) => u.id === 'target');
              expect(resultTarget).toBeDefined();
              expect(resultTarget!.health).toBe(expectedTargetHealth);
            } else {
              // Target destroyed
              const resultTarget = result.units.find((u) => u.id === 'target');
              expect(resultTarget).toBeUndefined();
            }
          }
        ),
        { numRuns: 200 }
      );
    });

    it('multiple attackers stack damage on a building target', () => {
      fc.assert(
        fc.property(
          fc.integer({ min: -5, max: 5 }),
          fc.integer({ min: -5, max: 5 }),
          fc.array(attackDamageArb, { minLength: 2, maxLength: 5 }),
          healthArb,
          (tq, tr, damages, buildingHealth) => {
            const targetPos: HexCoord = { q: tq, r: tr };
            const neighbors = hexNeighbors(targetPos);

            const numAttackers = Math.min(damages.length, neighbors.length);
            const actualDamages = damages.slice(0, numAttackers);

            const building = makeBuilding({
              id: 'target-building',
              owner: 'ai',
              position: targetPos,
              health: buildingHealth,
              maxHealth: buildingHealth,
              occupiedCells: [targetPos],
            });

            const attackers = actualDamages.map((damage, i) =>
              makeUnit({
                id: `attacker-${i}`,
                owner: 'player',
                position: neighbors[i],
                attackDamage: damage,
                health: 500,
                maxHealth: 500,
                state: 'moving',
              })
            );

            const state = createMinimalGameState({
              units: attackers,
              buildings: [building],
            });

            const result = system.update(state, TICK_DURATION);

            const totalDamage = actualDamages.reduce((sum, d) => sum + d, 0);
            const expectedHealth = buildingHealth - totalDamage;

            if (expectedHealth > 0) {
              const resultBuilding = result.buildings.find((b) => b.id === 'target-building');
              expect(resultBuilding).toBeDefined();
              expect(resultBuilding!.health).toBe(expectedHealth);
            } else {
              const resultBuilding = result.buildings.find((b) => b.id === 'target-building');
              expect(resultBuilding).toBeUndefined();
            }
          }
        ),
        { numRuns: 200 }
      );
    });
  });

  /**
   * Property 21: Combat Target Priority
   * **Validates: Requirements 9.7**
   *
   * Adjacent enemy units are engaged over buildings.
   * When a unit is adjacent to both an enemy unit and an enemy building,
   * it targets the enemy unit first.
   */
  describe('Property 21: Combat Target Priority', () => {
    it('unit targets adjacent enemy unit over adjacent enemy building', () => {
      fc.assert(
        fc.property(
          fc.integer({ min: -3, max: 3 }),
          fc.integer({ min: -3, max: 3 }),
          attackDamageArb,
          healthArb,
          (q, r, unitDamage, buildingHealth) => {
            const unitPos: HexCoord = { q, r };
            const neighbors = hexNeighbors(unitPos);

            // Place enemy unit at first neighbor
            const enemyUnitPos = neighbors[0];
            // Place enemy building at second neighbor
            const enemyBuildingPos = neighbors[1];

            // Ensure enemy unit survives the hit so target stays valid after update
            const enemyUnitHealth = unitDamage + 1;
            // Enemy unit deals 5 damage, so player must survive that
            const unitHealth = 6;

            const playerUnit = makeUnit({
              id: 'player-unit',
              owner: 'player',
              position: unitPos,
              attackDamage: unitDamage,
              health: unitHealth,
              maxHealth: unitHealth,
              state: 'moving',
            });

            const enemyUnit = makeUnit({
              id: 'enemy-unit',
              owner: 'ai',
              position: enemyUnitPos,
              attackDamage: 5,
              health: enemyUnitHealth,
              maxHealth: enemyUnitHealth,
              state: 'moving',
            });

            const enemyBuilding = makeBuilding({
              id: 'enemy-building',
              owner: 'ai',
              position: enemyBuildingPos,
              health: buildingHealth,
              maxHealth: buildingHealth,
              occupiedCells: [enemyBuildingPos],
            });

            const state = createMinimalGameState({
              units: [playerUnit, enemyUnit],
              buildings: [enemyBuilding],
            });

            const result = system.update(state, TICK_DURATION);

            // The player unit should target the enemy unit (priority)
            const resultPlayerUnit = result.units.find((u) => u.id === 'player-unit');
            expect(resultPlayerUnit).toBeDefined();
            expect(resultPlayerUnit!.state).toBe('attacking');
            expect(resultPlayerUnit!.targetId).toBe('enemy-unit');

            // Enemy unit should have taken damage (it survives since health > unitDamage)
            const resultEnemyUnit = result.units.find((u) => u.id === 'enemy-unit');
            expect(resultEnemyUnit).toBeDefined();
            expect(resultEnemyUnit!.health).toBe(enemyUnitHealth - unitDamage);

            // Building health should remain unchanged (not targeted)
            const resultBuilding = result.buildings.find((b) => b.id === 'enemy-building');
            expect(resultBuilding).toBeDefined();
            expect(resultBuilding!.health).toBe(buildingHealth);
          }
        ),
        { numRuns: 200 }
      );
    });

    it('unit targets building when no adjacent enemy units exist', () => {
      fc.assert(
        fc.property(
          fc.integer({ min: -3, max: 3 }),
          fc.integer({ min: -3, max: 3 }),
          attackDamageArb,
          healthArb,
          (q, r, unitDamage, unitHealth) => {
            const unitPos: HexCoord = { q, r };
            const neighbors = hexNeighbors(unitPos);
            const buildingPos = neighbors[0];

            // Ensure building survives the hit
            const buildingHealth = unitDamage + 1;

            const playerUnit = makeUnit({
              id: 'player-unit',
              owner: 'player',
              position: unitPos,
              attackDamage: unitDamage,
              health: unitHealth,
              maxHealth: unitHealth,
              state: 'moving',
            });

            const enemyBuilding = makeBuilding({
              id: 'enemy-building',
              owner: 'ai',
              position: buildingPos,
              health: buildingHealth,
              maxHealth: buildingHealth,
              occupiedCells: [buildingPos],
            });

            const state = createMinimalGameState({
              units: [playerUnit],
              buildings: [enemyBuilding],
            });

            const result = system.update(state, TICK_DURATION);

            const resultUnit = result.units.find((u) => u.id === 'player-unit');
            expect(resultUnit).toBeDefined();
            expect(resultUnit!.state).toBe('attacking');
            expect(resultUnit!.targetId).toBe('enemy-building');

            // Building should have taken damage
            if (buildingHealth - unitDamage > 0) {
              const resultBuilding = result.buildings.find((b) => b.id === 'enemy-building');
              expect(resultBuilding).toBeDefined();
              expect(resultBuilding!.health).toBe(buildingHealth - unitDamage);
            }
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  /**
   * Property 14: Entity Destruction at Zero Health
   * **Validates: Requirements 9.4, 7.4, 8.4**
   *
   * Any entity reaching health <= 0 is removed before the next tick.
   * After a combat update, no entity with health <= 0 should remain in the state.
   */
  describe('Property 14: Entity Destruction at Zero Health', () => {
    it('units with health <= 0 after combat are removed from the game state', () => {
      fc.assert(
        fc.property(
          adjacentPositionPairArb,
          attackDamageArb,
          attackDamageArb,
          (positions, damageA, damageB) => {
            // Set health lower than opponent's damage to guarantee destruction
            const unitA = makeUnit({
              id: 'unit-a',
              owner: 'player',
              position: positions.posA,
              attackDamage: damageA,
              health: damageB, // exactly opponent's damage -> will reach 0
              maxHealth: damageB,
              state: 'moving',
            });

            const unitB = makeUnit({
              id: 'unit-b',
              owner: 'ai',
              position: positions.posB,
              attackDamage: damageB,
              health: damageA, // exactly opponent's damage -> will reach 0
              maxHealth: damageA,
              state: 'moving',
            });

            const state = createMinimalGameState({ units: [unitA, unitB] });
            const result = system.update(state, TICK_DURATION);

            // Both units should be destroyed (health reaches exactly 0)
            expect(result.units.find((u) => u.id === 'unit-a')).toBeUndefined();
            expect(result.units.find((u) => u.id === 'unit-b')).toBeUndefined();

            // General invariant: no entity in the result should have health <= 0
            for (const unit of result.units) {
              expect(unit.health).toBeGreaterThan(0);
            }
            for (const building of result.buildings) {
              expect(building.health).toBeGreaterThan(0);
            }
          }
        ),
        { numRuns: 200 }
      );
    });

    it('buildings with health <= 0 after combat are removed', () => {
      fc.assert(
        fc.property(
          adjacentPositionPairArb,
          attackDamageArb,
          ({ posA, posB }, unitDamage) => {
            // Building health = unitDamage so it will be destroyed in one hit
            const unit = makeUnit({
              id: 'unit-1',
              owner: 'player',
              position: posA,
              attackDamage: unitDamage,
              health: 500,
              maxHealth: 500,
              state: 'moving',
            });

            const building = makeBuilding({
              id: 'building-1',
              owner: 'ai',
              position: posB,
              health: unitDamage, // will be destroyed in one hit
              maxHealth: unitDamage,
              occupiedCells: [posB],
            });

            const state = createMinimalGameState({
              units: [unit],
              buildings: [building],
            });

            const result = system.update(state, TICK_DURATION);

            // Building should be destroyed (health reaches 0)
            expect(result.buildings.find((b) => b.id === 'building-1')).toBeUndefined();

            // General invariant: no building in result should have health <= 0
            for (const b of result.buildings) {
              expect(b.health).toBeGreaterThan(0);
            }
          }
        ),
        { numRuns: 100 }
      );
    });

    it('no entity with health <= 0 remains after any combat update', () => {
      fc.assert(
        fc.property(
          adjacentPositionPairArb,
          attackDamageArb,
          attackDamageArb,
          healthArb,
          healthArb,
          ({ posA, posB }, damageA, damageB, healthA, healthB) => {
            const unitA = makeUnit({
              id: 'unit-a',
              owner: 'player',
              position: posA,
              attackDamage: damageA,
              health: healthA,
              maxHealth: healthA,
              state: 'moving',
            });

            const unitB = makeUnit({
              id: 'unit-b',
              owner: 'ai',
              position: posB,
              attackDamage: damageB,
              health: healthB,
              maxHealth: healthB,
              state: 'moving',
            });

            const state = createMinimalGameState({ units: [unitA, unitB] });
            const result = system.update(state, TICK_DURATION);

            // Invariant: no surviving entity should have health <= 0
            for (const unit of result.units) {
              expect(unit.health).toBeGreaterThan(0);
            }
            for (const building of result.buildings) {
              expect(building.health).toBeGreaterThan(0);
            }
          }
        ),
        { numRuns: 200 }
      );
    });
  });
});
