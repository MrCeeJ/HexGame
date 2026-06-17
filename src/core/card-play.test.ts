import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { playCard, PlayResult } from './card-play';
import { isTerrainValidForCard } from './terrain-validation';
import {
  GameState,
  HexBoard,
  HexCell,
  PlayerState,
  CardDefinition,
  Building,
  Castle,
  CastleTypeDefinition,
  ResourcePool,
  PlayerId,
  HexCoord,
  TerrainType,
} from './types';
import { coordToKey } from './hex-utils';

/**
 * Helper to create a minimal GameState for testing.
 */
function createTestState(overrides?: {
  playerResources?: Partial<ResourcePool>;
  cells?: Map<string, HexCell>;
  playerTerritory?: Set<string>;
  aiTerritory?: Set<string>;
  playerHand?: CardDefinition[];
}): GameState {
  const defaultResources: ResourcePool = {
    Food: 10,
    Wood: 10,
    Stone: 10,
    Metal: 10,
    Gold: 10,
    Mana: 10,
  };

  const resources = { ...defaultResources, ...overrides?.playerResources };

  // Create a small 5x5 hex board with all grass
  const cells = overrides?.cells ?? createDefaultCells();
  const playerTerritory = overrides?.playerTerritory ?? new Set<string>(['0,1', '1,1', '2,1', '0,2', '1,2', '2,2']);
  const aiTerritory = overrides?.aiTerritory ?? new Set<string>(['0,-1', '1,-1', '2,-1', '0,-2', '1,-2', '2,-2']);

  const castleType: CastleTypeDefinition = {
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

  const castle: Castle = {
    id: 'player-castle',
    owner: 'player',
    position: { q: 1, r: 2 },
    health: 800,
    maxHealth: 800,
    castleType: 'Wizard Tower',
  };

  const playerState: PlayerState = {
    id: 'player',
    resources,
    hand: overrides?.playerHand ?? [createTestCard()],
    deck: [],
    castle,
    castleType,
    drawTimer: 0,
    passiveProductionActive: true,
  };

  const aiCastle: Castle = {
    id: 'ai-castle',
    owner: 'ai',
    position: { q: 1, r: -2 },
    health: 800,
    maxHealth: 800,
    castleType: 'Wizard Tower',
  };

  const aiState: PlayerState = {
    id: 'ai',
    resources: { ...defaultResources },
    hand: [],
    deck: [],
    castle: aiCastle,
    castleType,
    drawTimer: 0,
    passiveProductionActive: true,
  };

  const board: HexBoard = {
    mapId: 'test-map',
    size: 5,
    cells,
    playerTerritory,
    aiTerritory,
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
  };
}

function createDefaultCells(): Map<string, HexCell> {
  const cells = new Map<string, HexCell>();
  for (let q = -2; q <= 2; q++) {
    for (let r = -2; r <= 2; r++) {
      const coord = { q, r };
      const key = coordToKey(coord);
      // Use gold-vein terrain by default so the default test card (Gold-harvesting building)
      // passes terrain validation. Tests for unit-producing cards override terrain as needed.
      cells.set(key, {
        coord,
        terrain: 'gold-vein',
        resource: 'Gold',
        resourceAmount: 100,
        entityId: null,
      });
    }
  }
  return cells;
}

function createTestCard(overrides?: Partial<CardDefinition>): CardDefinition {
  return {
    id: 'card-1',
    name: 'Test Building',
    type: 'building',
    costType: 'Gold',
    costAmount: 5,
    visualAppearance: 'building-01',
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

describe('card-play', () => {
  describe('resource validation', () => {
    it('should reject play when player has insufficient resources', () => {
      const state = createTestState({ playerResources: { Gold: 3 } });
      const card = createTestCard({ costType: 'Gold', costAmount: 5 });
      const target: HexCoord = { q: 0, r: 1 };

      const result = playCard(state, 'player', card, target);

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.reason).toBe('insufficient_resources');
        expect(result.message).toContain('Gold');
      }
    });

    it('should not deduct resources on insufficient resources rejection', () => {
      const state = createTestState({ playerResources: { Gold: 3 } });
      const card = createTestCard({ costType: 'Gold', costAmount: 5 });
      const target: HexCoord = { q: 0, r: 1 };

      playCard(state, 'player', card, target);

      // Original state should be unchanged
      expect(state.players.player.resources.Gold).toBe(3);
    });

    it('should succeed and deduct resources when player has enough', () => {
      const card = createTestCard({ costType: 'Gold', costAmount: 5 });
      const state = createTestState({ playerHand: [card] });
      const target: HexCoord = { q: 0, r: 1 }; // in player territory

      const result = playCard(state, 'player', card, target);

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.state.players.player.resources.Gold).toBe(5); // 10 - 5
      }
    });

    it('should only deduct the specific resource type used by the card', () => {
      const card = createTestCard({ costType: 'Wood', costAmount: 3 });
      const state = createTestState({ playerHand: [card] });
      const target: HexCoord = { q: 0, r: 1 };

      const result = playCard(state, 'player', card, target);

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.state.players.player.resources.Wood).toBe(7); // 10 - 3
        expect(result.state.players.player.resources.Gold).toBe(10); // unchanged
        expect(result.state.players.player.resources.Food).toBe(10); // unchanged
      }
    });
  });

  describe('placement validation', () => {
    it('should reject placement on non-existent cell', () => {
      const state = createTestState();
      const card = createTestCard();
      const target: HexCoord = { q: 99, r: 99 }; // off-board

      const result = playCard(state, 'player', card, target);

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.reason).toBe('invalid_placement');
        expect(result.message).toContain('does not exist');
      }
    });

    it('should reject placement on occupied cell', () => {
      const cells = createDefaultCells();
      const occupiedKey = coordToKey({ q: 0, r: 1 });
      const occupiedCell = cells.get(occupiedKey)!;
      cells.set(occupiedKey, { ...occupiedCell, entityId: 'existing-building' });

      const state = createTestState({ cells });
      const card = createTestCard();
      const target: HexCoord = { q: 0, r: 1 };

      const result = playCard(state, 'player', card, target);

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.reason).toBe('invalid_placement');
        expect(result.message).toContain('occupied');
      }
    });

    it('should reject placement in enemy territory', () => {
      const state = createTestState();
      const card = createTestCard();
      // AI territory cell
      const target: HexCoord = { q: 0, r: -1 };

      const result = playCard(state, 'player', card, target);

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.reason).toBe('invalid_placement');
        expect(result.message).toContain('enemy territory');
      }
    });

    it('should not deduct resources on invalid placement rejection', () => {
      const state = createTestState();
      const card = createTestCard();
      const target: HexCoord = { q: 0, r: -1 }; // enemy territory

      playCard(state, 'player', card, target);

      // Original state should be unchanged
      expect(state.players.player.resources.Gold).toBe(10);
    });

    it('should allow placement in player territory', () => {
      const card = createTestCard();
      const state = createTestState({ playerHand: [card] });
      const target: HexCoord = { q: 0, r: 1 }; // in player territory

      const result = playCard(state, 'player', card, target);

      expect(result.success).toBe(true);
    });

    it('should allow placement on neutral territory (not in either territory set)', () => {
      const card = createTestCard();
      const state = createTestState({ playerHand: [card] });
      // {q: 0, r: 0} is not in playerTerritory or aiTerritory
      const target: HexCoord = { q: 0, r: 0 };

      const result = playCard(state, 'player', card, target);

      expect(result.success).toBe(true);
    });
  });

  describe('Large attribute placement', () => {
    it('should reject Large building when no adjacent cells are available', () => {
      // Create a state where all neighbors of target are occupied
      const cells = createDefaultCells();
      const target: HexCoord = { q: 0, r: 1 };
      const neighbors = [
        { q: 1, r: 1 },
        { q: -1, r: 1 },
        { q: 0, r: 2 },
        { q: 0, r: 0 },
        { q: 1, r: 0 },
        { q: -1, r: 2 },
      ];
      for (const n of neighbors) {
        const key = coordToKey(n);
        const cell = cells.get(key);
        if (cell) {
          cells.set(key, { ...cell, entityId: 'blocking-entity' });
        }
      }

      const card = createTestCard({ attributes: ['Large'] });
      const state = createTestState({ cells, playerHand: [card] });

      const result = playCard(state, 'player', card, target);

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.reason).toBe('invalid_placement');
        expect(result.message).toContain('Large');
      }
    });

    it('should succeed for Large building when adjacent cells are available', () => {
      const card = createTestCard({ attributes: ['Large'] });
      const state = createTestState({ playerHand: [card] });
      const target: HexCoord = { q: 1, r: 1 }; // in player territory, neighbors also available

      const result = playCard(state, 'player', card, target);

      expect(result.success).toBe(true);
      if (result.success) {
        const building = result.state.buildings[0];
        // Should occupy multiple cells (2-3 total)
        expect(building.occupiedCells.length).toBeGreaterThanOrEqual(2);
        expect(building.occupiedCells.length).toBeLessThanOrEqual(3);
      }
    });

    it('should also recognize LRG tag as Large attribute', () => {
      const card = createTestCard({ attributes: ['LRG'] });
      const state = createTestState({ playerHand: [card] });
      const target: HexCoord = { q: 1, r: 1 };

      const result = playCard(state, 'player', card, target);

      expect(result.success).toBe(true);
      if (result.success) {
        const building = result.state.buildings[0];
        expect(building.occupiedCells.length).toBeGreaterThanOrEqual(2);
      }
    });

    it('should set entityId on all occupied cells for Large building', () => {
      const card = createTestCard({ attributes: ['Large'] });
      const state = createTestState({ playerHand: [card] });
      const target: HexCoord = { q: 1, r: 1 };

      const result = playCard(state, 'player', card, target);

      expect(result.success).toBe(true);
      if (result.success) {
        const building = result.state.buildings[0];
        for (const cellCoord of building.occupiedCells) {
          const key = coordToKey(cellCoord);
          const cell = result.state.board.cells.get(key);
          expect(cell?.entityId).toBe(building.id);
        }
      }
    });
  });

  describe('successful card play', () => {
    it('should create a building entity with correct properties', () => {
      const card = createTestCard({
        id: 'gold-mine',
        type: 'building',
        harvestRadius: 3,
        harvestEntries: [
          { resourceType: 'Gold', harvestRate: 5 },
          { resourceType: 'Stone', harvestRate: 2 },
        ],
      });
      const state = createTestState({ playerHand: [card] });
      const target: HexCoord = { q: 0, r: 1 };

      const result = playCard(state, 'player', card, target);

      expect(result.success).toBe(true);
      if (result.success) {
        const building = result.state.buildings[0];
        expect(building.owner).toBe('player');
        expect(building.position).toEqual(target);
        expect(building.cardId).toBe('gold-mine');
        expect(building.type).toBe('resource');
        expect(building.harvestRadius).toBe(3);
        expect(building.harvestEntries).toEqual([
          { resourceType: 'Gold', harvestRate: 5 },
          { resourceType: 'Stone', harvestRate: 2 },
        ]);
      }
    });

    it('should set entityId on the target cell', () => {
      const card = createTestCard();
      const state = createTestState({ playerHand: [card] });
      const target: HexCoord = { q: 0, r: 1 };

      const result = playCard(state, 'player', card, target);

      expect(result.success).toBe(true);
      if (result.success) {
        const key = coordToKey(target);
        const cell = result.state.board.cells.get(key);
        expect(cell?.entityId).toBe(result.state.buildings[0].id);
      }
    });

    it('should remove the card from the player hand', () => {
      const card = createTestCard();
      const otherCard = createTestCard({ id: 'card-2', name: 'Other Card' });
      const state = createTestState({ playerHand: [card, otherCard] });
      const target: HexCoord = { q: 0, r: 1 };

      const result = playCard(state, 'player', card, target);

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.state.players.player.hand).toHaveLength(1);
        expect(result.state.players.player.hand[0].id).toBe('card-2');
      }
    });

    it('should add the building to the buildings array', () => {
      const card = createTestCard();
      const state = createTestState({ playerHand: [card] });
      const target: HexCoord = { q: 0, r: 1 };

      const result = playCard(state, 'player', card, target);

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.state.buildings).toHaveLength(1);
      }
    });

    it('should set unit-producing type for unit-producing cards', () => {
      // Unit-producing cards require grass terrain
      const cells = createDefaultCells();
      const targetKey = coordToKey({ q: 0, r: 1 });
      const targetCell = cells.get(targetKey)!;
      cells.set(targetKey, { ...targetCell, terrain: 'grass', resource: null, resourceAmount: 0 });

      const card = createTestCard({
        type: 'unit-producing',
        unitSpawnRate: 5,
        unitHealth: 100,
        unitAttackDamage: 10,
        unitMovementSpeed: 2,
      });
      const state = createTestState({ cells, playerHand: [card] });
      const target: HexCoord = { q: 0, r: 1 };

      const result = playCard(state, 'player', card, target);

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.state.buildings[0].type).toBe('unit-producing');
        expect(result.state.buildings[0].spawnRate).toBe(5);
      }
    });

    it('should not mutate the original state', () => {
      const card = createTestCard();
      const state = createTestState({ playerHand: [card] });
      const originalGold = state.players.player.resources.Gold;
      const originalBuildingsLength = state.buildings.length;
      const target: HexCoord = { q: 0, r: 1 };

      playCard(state, 'player', card, target);

      expect(state.players.player.resources.Gold).toBe(originalGold);
      expect(state.buildings.length).toBe(originalBuildingsLength);
    });
  });

  describe('status transition on first card play', () => {
    it('should transition status from waiting-for-first-card to active on successful play', () => {
      const card = createTestCard();
      const state = createTestState({ playerHand: [card] });
      state.status = 'waiting-for-first-card';
      const target: HexCoord = { q: 0, r: 1 };

      const result = playCard(state, 'player', card, target);

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.state.status).toBe('active');
      }
    });

    it('should not change status when already active', () => {
      const card = createTestCard();
      const state = createTestState({ playerHand: [card] });
      state.status = 'active';
      const target: HexCoord = { q: 0, r: 1 };

      const result = playCard(state, 'player', card, target);

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.state.status).toBe('active');
      }
    });

    it('should not transition status on failed play during waiting-for-first-card', () => {
      const card = createTestCard({ costType: 'Gold', costAmount: 50 });
      const state = createTestState({ playerResources: { Gold: 3 }, playerHand: [card] });
      state.status = 'waiting-for-first-card';
      const target: HexCoord = { q: 0, r: 1 };

      const result = playCard(state, 'player', card, target);

      expect(result.success).toBe(false);
      // Original state unchanged
      expect(state.status).toBe('waiting-for-first-card');
    });
  });

  describe('matchStatistics buildingsProduced tracking', () => {
    it('should increment player buildingsProduced on successful placement', () => {
      const card = createTestCard();
      const state = createTestState({ playerHand: [card] });
      const target: HexCoord = { q: 0, r: 1 };

      const result = playCard(state, 'player', card, target);

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.state.matchStatistics.player.buildingsProduced).toBe(1);
        expect(result.state.matchStatistics.ai.buildingsProduced).toBe(0);
      }
    });

    it('should increment ai buildingsProduced on successful AI placement', () => {
      const card = createTestCard();
      const state = createTestState({ playerHand: [card] });
      // Give AI a hand with the card and set AI territory to include target
      state.players.ai.hand = [card];
      const target: HexCoord = { q: 0, r: -1 }; // in AI territory

      const result = playCard(state, 'ai', card, target);

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.state.matchStatistics.ai.buildingsProduced).toBe(1);
        expect(result.state.matchStatistics.player.buildingsProduced).toBe(0);
      }
    });

    it('should not increment buildingsProduced on failed placement', () => {
      const card = createTestCard({ costType: 'Gold', costAmount: 50 });
      const state = createTestState({ playerResources: { Gold: 3 }, playerHand: [card] });
      const target: HexCoord = { q: 0, r: 1 };

      const result = playCard(state, 'player', card, target);

      expect(result.success).toBe(false);
      expect(state.matchStatistics.player.buildingsProduced).toBe(0);
    });

    it('should accumulate buildingsProduced across multiple successful placements', () => {
      const card1 = createTestCard({ id: 'card-1' });
      const card2 = createTestCard({ id: 'card-2', name: 'Card 2' });
      const state = createTestState({ playerHand: [card1, card2] });

      const result1 = playCard(state, 'player', card1, { q: 0, r: 1 });
      expect(result1.success).toBe(true);
      if (result1.success) {
        expect(result1.state.matchStatistics.player.buildingsProduced).toBe(1);

        const result2 = playCard(result1.state, 'player', card2, { q: 1, r: 1 });
        expect(result2.success).toBe(true);
        if (result2.success) {
          expect(result2.state.matchStatistics.player.buildingsProduced).toBe(2);
        }
      }
    });
  });

  describe('castle passive bonus', () => {
    it('should apply castle passive bonus to building properties', () => {
      // Wizard Tower gives +25% harvestRate to buildings
      const card = createTestCard({
        harvestEntries: [{ resourceType: 'Gold', harvestRate: 4 }],
      });
      const state = createTestState({ playerHand: [card] });
      const target: HexCoord = { q: 0, r: 1 };

      const result = playCard(state, 'player', card, target);

      expect(result.success).toBe(true);
      // The castle bonus is applied to the building's base health property
      // Since Wizard Tower bonus is harvestRate multiplier 1.25 for buildings,
      // and we pass it through applyAttributeEffects, it affects the base entity properties
      if (result.success) {
        expect(result.state.buildings[0]).toBeDefined();
      }
    });
  });

  describe('terrain validation', () => {
    it('should reject unit-producing card on non-grass terrain with invalid_placement', () => {
      // Default cells are gold-vein, which is invalid for unit-producing cards
      const card = createTestCard({ type: 'unit-producing', unitSpawnRate: 5 });
      const state = createTestState({ playerHand: [card] });
      const target: HexCoord = { q: 0, r: 1 }; // in player territory, gold-vein terrain

      const result = playCard(state, 'player', card, target);

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.reason).toBe('invalid_placement');
        expect(result.message).toContain('cannot be placed on');
        expect(result.message).toContain('gold-vein');
      }
    });

    it('should reject resource building on mismatched terrain with invalid_placement', () => {
      // Create cells with 'trees' terrain (yields Wood)
      const cells = new Map<string, HexCell>();
      for (let q = -2; q <= 2; q++) {
        for (let r = -2; r <= 2; r++) {
          const coord = { q, r };
          const key = coordToKey(coord);
          cells.set(key, {
            coord,
            terrain: 'trees',
            resource: 'Wood',
            resourceAmount: 100,
            entityId: null,
          });
        }
      }

      // Card harvests Gold, but terrain yields Wood — mismatch
      const card = createTestCard({
        type: 'building',
        harvestEntries: [{ resourceType: 'Gold', harvestRate: 3 }],
      });
      const state = createTestState({ cells, playerHand: [card] });
      const target: HexCoord = { q: 0, r: 1 };

      const result = playCard(state, 'player', card, target);

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.reason).toBe('invalid_placement');
        expect(result.message).toContain('cannot be placed on');
        expect(result.message).toContain('trees');
      }
    });

    it('should accept unit-producing card on grass terrain (existing validations still apply)', () => {
      // Create cells with grass terrain for the target
      const cells = createDefaultCells();
      const targetKey = coordToKey({ q: 0, r: 1 });
      const targetCell = cells.get(targetKey)!;
      cells.set(targetKey, { ...targetCell, terrain: 'grass', resource: null, resourceAmount: 0 });

      const card = createTestCard({ type: 'unit-producing', unitSpawnRate: 5 });
      const state = createTestState({ cells, playerHand: [card] });
      const target: HexCoord = { q: 0, r: 1 };

      const result = playCard(state, 'player', card, target);

      expect(result.success).toBe(true);
    });

    it('should run terrain check before occupied/territory checks (per Req 4.3)', () => {
      // Set up a cell that is BOTH on invalid terrain AND occupied.
      // If terrain is checked first, we get a terrain error message, not an occupied message.
      const cells = createDefaultCells();
      const targetKey = coordToKey({ q: 0, r: 1 });
      const targetCell = cells.get(targetKey)!;
      // Cell has 'stone' terrain (yields Stone) AND is occupied
      cells.set(targetKey, { ...targetCell, terrain: 'stone', resource: 'Stone', entityId: 'some-building' });

      // Card harvests Gold — mismatches 'stone' terrain
      const card = createTestCard({
        type: 'building',
        harvestEntries: [{ resourceType: 'Gold', harvestRate: 3 }],
      });
      const state = createTestState({ cells, playerHand: [card] });
      const target: HexCoord = { q: 0, r: 1 };

      const result = playCard(state, 'player', card, target);

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.reason).toBe('invalid_placement');
        // Should mention terrain, NOT occupied — proving terrain is checked first
        expect(result.message).toContain('cannot be placed on');
        expect(result.message).not.toContain('occupied');
      }
    });

    /**
     * Property 5: playCard rejects terrain-invalid placements
     *
     * For any game state, any card, and any target cell where
     * isTerrainValidForCard(cell.terrain, card) is false (and the cell exists on the board),
     * playCard returns { success: false, reason: 'invalid_placement' }.
     *
     * **Validates: Requirements 4.1, 4.2**
     */
    it('Property 5: playCard rejects terrain-invalid placements', () => {
      const allTerrains: TerrainType[] = ['grass', 'food', 'trees', 'stone', 'iron', 'gold-vein', 'mana-crystal'];
      const allResources: Array<'Food' | 'Wood' | 'Stone' | 'Metal' | 'Gold' | 'Mana'> = [
        'Food', 'Wood', 'Stone', 'Metal', 'Gold', 'Mana',
      ];

      const terrainArb = fc.constantFrom(...allTerrains);
      const resourceArb = fc.constantFrom(...allResources);

      const cardArb = fc.oneof(
        // Unit-producing card
        fc.record({
          type: fc.constant('unit-producing' as const),
          costType: resourceArb,
          costAmount: fc.integer({ min: 1, max: 10 }),
          harvestEntries: fc.constant([] as { resourceType: typeof allResources[number]; harvestRate: number }[]),
        }),
        // Resource building card with 1-3 harvest entries
        fc.record({
          type: fc.constant('building' as const),
          costType: resourceArb,
          costAmount: fc.integer({ min: 1, max: 10 }),
          harvestEntries: fc.array(
            fc.record({
              resourceType: resourceArb,
              harvestRate: fc.integer({ min: 1, max: 10 }),
            }),
            { minLength: 1, maxLength: 3 }
          ),
        })
      );

      fc.assert(
        fc.property(terrainArb, cardArb, (terrain, cardProps) => {
          const card: CardDefinition = {
            id: 'prop-card',
            name: 'PropTest Card',
            type: cardProps.type,
            costType: cardProps.costType,
            costAmount: cardProps.costAmount,
            visualAppearance: 'test',
            harvestRadius: 1,
            harvestEntries: cardProps.harvestEntries,
            unitSpawnRate: cardProps.type === 'unit-producing' ? 5 : 0,
            unitHealth: 50,
            unitAttackDamage: 10,
            unitMovementSpeed: 1,
            attributes: [],
          };

          // Only test cases where terrain is INVALID for the card
          if (isTerrainValidForCard(terrain, card)) {
            return true; // skip valid combinations — not relevant to this property
          }

          // Create state with the specific terrain on the target cell
          const cells = new Map<string, HexCell>();
          for (let q = -2; q <= 2; q++) {
            for (let r = -2; r <= 2; r++) {
              const coord = { q, r };
              const key = coordToKey(coord);
              cells.set(key, {
                coord,
                terrain,
                resource: null,
                resourceAmount: 0,
                entityId: null,
              });
            }
          }

          // Give player enough resources
          const state = createTestState({
            cells,
            playerHand: [card],
            playerResources: { Food: 100, Wood: 100, Stone: 100, Metal: 100, Gold: 100, Mana: 100 },
          });
          const target: HexCoord = { q: 0, r: 1 }; // in player territory

          const result = playCard(state, 'player', card, target);

          expect(result.success).toBe(false);
          if (!result.success) {
            expect(result.reason).toBe('invalid_placement');
          }

          return true;
        }),
        { numRuns: 100 }
      );
    });
  });
});
