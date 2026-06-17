import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fc from 'fast-check';
import { PlacementPreview } from './placement-preview';
import { HexRenderer } from './hex-renderer';
import {
  GameState,
  CardDefinition,
  HexCoord,
  HexBoard,
  HexCell,
  PlayerState,
  ResourcePool,
  PlayerId,
  TerrainType,
  ResourceType,
} from '../core/types';
import { isTerrainValidForCard } from '../core/terrain-validation';
import { coordToKey } from '../core/hex-utils';

// --- Test Helpers ---

function createMockContainer() {
  return {
    removeChildren: vi.fn(),
    addChild: vi.fn(),
    _errorMessage: null as string | null,
    _visible: false,
  };
}

function createMockRenderer(): HexRenderer {
  const mockContainer = { removeChildren: () => {}, addChild: () => {} };
  return new HexRenderer(mockContainer, { boardSize: 11 });
}

function createDefaultResources(overrides: Partial<ResourcePool> = {}): ResourcePool {
  return {
    Food: 0,
    Wood: 0,
    Stone: 0,
    Metal: 0,
    Gold: 10,
    Mana: 0,
    ...overrides,
  };
}

function createTestCard(overrides: Partial<CardDefinition> = {}): CardDefinition {
  return {
    id: 'test-card-1',
    name: 'Test Building',
    type: 'building',
    costType: 'Gold',
    costAmount: 5,
    visualAppearance: 'building-01',
    harvestRadius: 2,
    harvestEntries: [{ resourceType: 'Gold', harvestRate: 2 }],
    unitSpawnRate: 0,
    unitHealth: 0,
    unitAttackDamage: 0,
    unitMovementSpeed: 0,
    attributes: [],
    ...overrides,
  };
}

function createTestBoard(
  cells: HexCell[],
  playerTerritory: string[] = [],
  aiTerritory: string[] = []
): HexBoard {
  const cellMap = new Map<string, HexCell>();
  for (const cell of cells) {
    cellMap.set(coordToKey(cell.coord), cell);
  }
  return {
    mapId: 'test-map',
    size: 11,
    cells: cellMap,
    playerTerritory: new Set(playerTerritory),
    aiTerritory: new Set(aiTerritory),
  };
}

function createTestCell(q: number, r: number, entityId: string | null = null, terrain: string = 'gold-vein'): HexCell {
  return {
    coord: { q, r },
    terrain: terrain as any,
    resource: null,
    resourceAmount: 0,
    entityId,
  };
}

function createTestGameState(overrides: {
  board?: HexBoard;
  playerResources?: Partial<ResourcePool>;
}): GameState {
  const board = overrides.board ?? createTestBoard([
    createTestCell(0, 0),
    createTestCell(1, 0),
    createTestCell(0, 1),
    createTestCell(-1, 1),
    createTestCell(1, -1),
    createTestCell(-1, 0),
    createTestCell(0, -1),
  ]);

  const playerState: PlayerState = {
    id: 'player',
    resources: createDefaultResources(overrides.playerResources),
    hand: [],
    deck: [],
    castle: { id: 'player-castle', owner: 'player', position: { q: 0, r: 4 }, health: 1000, maxHealth: 1000, castleType: 'Wizard Tower' },
    castleType: {
      name: 'Wizard Tower',
      startingHealth: 800,
      unitTheme: 'mage',
      startingResources: { Gold: 11, Mana: 6 },
      passiveProduction: { Food: 1, Wood: 1, Stone: 1, Mana: 1, Gold: 1 },
      passiveBonus: { target: 'buildings', property: 'harvestRate', modifier: { type: 'multiplier', value: 1.25 } },
      drawRate: 12,
    },
    drawTimer: 0,
    passiveProductionActive: true,
  };

  const aiState: PlayerState = {
    id: 'ai',
    resources: createDefaultResources(),
    hand: [],
    deck: [],
    castle: { id: 'ai-castle', owner: 'ai', position: { q: 0, r: -4 }, health: 1000, maxHealth: 1000, castleType: 'Orc Den' },
    castleType: {
      name: 'Orc Den',
      startingHealth: 700,
      unitTheme: 'orc',
      startingResources: { Gold: 15, Food: 5 },
      passiveProduction: { Food: 2, Wood: 2, Stone: 1 },
      passiveBonus: { target: 'units', property: 'attackDamage', modifier: { type: 'multiplier', value: 1.25 } },
      drawRate: 7,
    },
    drawTimer: 0,
    passiveProductionActive: true,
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

// --- Tests ---

describe('PlacementPreview', () => {
  let renderer: HexRenderer;
  let overlayContainer: ReturnType<typeof createMockContainer>;
  let errorContainer: ReturnType<typeof createMockContainer>;
  let preview: PlacementPreview;

  beforeEach(() => {
    vi.useFakeTimers();
    renderer = createMockRenderer();
    overlayContainer = createMockContainer();
    errorContainer = createMockContainer();
    preview = new PlacementPreview(renderer, overlayContainer, errorContainer);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('showPreview', () => {
    it('highlights valid cells with green overlay', () => {
      const cells: HexCoord[] = [{ q: 0, r: 0 }, { q: 1, r: 0 }];
      preview.showPreview(cells, true);

      expect(overlayContainer.addChild).toHaveBeenCalledTimes(2);
      expect(preview.isPreviewActive()).toBe(true);
    });

    it('highlights invalid cells with red overlay', () => {
      const cells: HexCoord[] = [{ q: 0, r: 0 }];
      preview.showPreview(cells, false);

      expect(overlayContainer.addChild).toHaveBeenCalledTimes(1);
      expect(preview.isPreviewActive()).toBe(true);
    });

    it('clears previous preview before showing new one', () => {
      preview.showPreview([{ q: 0, r: 0 }], true);
      preview.showPreview([{ q: 1, r: 0 }], false);

      // removeChildren called once for initial hidePreview in constructor-like call,
      // then once more when showing new preview
      expect(overlayContainer.removeChildren).toHaveBeenCalled();
    });
  });

  describe('hidePreview', () => {
    it('clears overlay container', () => {
      preview.showPreview([{ q: 0, r: 0 }], true);
      preview.hidePreview();

      expect(overlayContainer.removeChildren).toHaveBeenCalled();
      expect(preview.isPreviewActive()).toBe(false);
    });
  });

  describe('showError', () => {
    it('displays error message in error container', () => {
      preview.showError('Insufficient Gold!', 2000);

      expect(errorContainer.addChild).toHaveBeenCalled();
      expect(errorContainer._errorMessage).toBe('Insufficient Gold!');
      expect(errorContainer._visible).toBe(true);
    });

    it('auto-hides after specified duration', () => {
      preview.showError('Insufficient Gold!', 2000);

      expect(errorContainer._visible).toBe(true);

      vi.advanceTimersByTime(2000);

      expect(errorContainer._visible).toBe(false);
      expect(errorContainer._errorMessage).toBe(null);
    });

    it('clears previous error when showing new one', () => {
      preview.showError('First error', 2000);
      preview.showError('Second error', 2000);

      expect(errorContainer._errorMessage).toBe('Second error');
      expect(errorContainer.removeChildren).toHaveBeenCalled();
    });

    it('uses default 2-second duration', () => {
      preview.showError('Error!');

      expect(errorContainer._visible).toBe(true);

      vi.advanceTimersByTime(1999);
      expect(errorContainer._visible).toBe(true);

      vi.advanceTimersByTime(1);
      expect(errorContainer._visible).toBe(false);
    });
  });

  describe('getValidPlacementCells', () => {
    it('returns empty array when player has insufficient resources', () => {
      const state = createTestGameState({ playerResources: { Gold: 2 } });
      const card = createTestCard({ costAmount: 5, costType: 'Gold' });

      const result = preview.getValidPlacementCells(state, card, 'player');

      expect(result).toEqual([]);
    });

    it('returns unoccupied non-enemy cells when player has resources', () => {
      const cells = [
        createTestCell(0, 0),
        createTestCell(1, 0),
        createTestCell(0, 1),
      ];
      const board = createTestBoard(cells, ['0,0', '1,0', '0,1'], []);
      const state = createTestGameState({ board, playerResources: { Gold: 10 } });
      const card = createTestCard({ costAmount: 5 });

      const result = preview.getValidPlacementCells(state, card, 'player');

      expect(result.length).toBe(3);
    });

    it('excludes cells in enemy territory', () => {
      const cells = [
        createTestCell(0, 0),
        createTestCell(1, 0),
        createTestCell(0, -1),
      ];
      // 0,-1 is in AI territory
      const board = createTestBoard(cells, ['0,0', '1,0'], ['0,-1']);
      const state = createTestGameState({ board, playerResources: { Gold: 10 } });
      const card = createTestCard({ costAmount: 5 });

      const result = preview.getValidPlacementCells(state, card, 'player');

      const keys = result.map((c) => coordToKey(c));
      expect(keys).not.toContain('0,-1');
      expect(result.length).toBe(2);
    });

    it('excludes occupied cells', () => {
      const cells = [
        createTestCell(0, 0, 'building-1'), // occupied
        createTestCell(1, 0),
        createTestCell(0, 1),
      ];
      const board = createTestBoard(cells, ['0,0', '1,0', '0,1'], []);
      const state = createTestGameState({ board, playerResources: { Gold: 10 } });
      const card = createTestCard({ costAmount: 5 });

      const result = preview.getValidPlacementCells(state, card, 'player');

      const keys = result.map((c) => coordToKey(c));
      expect(keys).not.toContain('0,0');
      expect(result.length).toBe(2);
    });

    it('handles Large attribute - requires adjacent available cells', () => {
      // Create a hex cluster where center has available neighbors
      const cells = [
        createTestCell(0, 0),
        createTestCell(1, 0),
        createTestCell(0, 1),
        createTestCell(-1, 1),
        createTestCell(1, -1),
        createTestCell(-1, 0),
        createTestCell(0, -1),
      ];
      const board = createTestBoard(
        cells,
        ['0,0', '1,0', '0,1', '-1,1', '1,-1', '-1,0', '0,-1'],
        []
      );
      const state = createTestGameState({ board, playerResources: { Gold: 20 } });
      const card = createTestCard({ costAmount: 8, attributes: ['Large'] });

      const result = preview.getValidPlacementCells(state, card, 'player');

      // All cells have at least 1 valid adjacent cell, so all should be valid
      expect(result.length).toBeGreaterThan(0);
    });

    it('Large attribute - excludes cells with no available adjacent cells', () => {
      // Single isolated cell with no neighbors on the board
      const cells = [createTestCell(5, 5)];
      const board = createTestBoard(cells, ['5,5'], []);
      const state = createTestGameState({ board, playerResources: { Gold: 20 } });
      const card = createTestCard({ costAmount: 8, attributes: ['Large'] });

      const result = preview.getValidPlacementCells(state, card, 'player');

      // No valid cells because the isolated cell has no adjacent cells on the board
      expect(result.length).toBe(0);
    });

    describe('terrain-aware placement', () => {
      it('resource building with single harvest entry filters to matching terrain only', () => {
        // Board has food terrain cells and non-food terrain cells
        // Resource building harvesting Food should only be valid on food terrain cells
        // that also have food terrain within harvestRadius
        const cells = [
          createTestCell(0, 0, null, 'food'),      // food terrain - valid for Food harvest
          createTestCell(1, 0, null, 'food'),      // food terrain - valid for Food harvest
          createTestCell(0, 1, null, 'trees'),     // trees terrain - NOT valid for Food harvest
          createTestCell(-1, 1, null, 'gold-vein'), // gold-vein terrain - NOT valid for Food harvest
        ];
        const board = createTestBoard(cells, ['0,0', '1,0', '0,1', '-1,1'], []);
        const state = createTestGameState({ board, playerResources: { Gold: 10 } });
        const card = createTestCard({
          costAmount: 5,
          harvestRadius: 2,
          harvestEntries: [{ resourceType: 'Food', harvestRate: 3 }],
        });

        const result = preview.getValidPlacementCells(state, card, 'player');
        const keys = result.map((c) => coordToKey(c));

        // Only food terrain cells should be valid (isTerrainValidForCard requires matching terrain)
        expect(keys).toContain('0,0');
        expect(keys).toContain('1,0');
        expect(keys).not.toContain('0,1');   // trees terrain doesn't match Food
        expect(keys).not.toContain('-1,1');  // gold-vein terrain doesn't match Food
      });

      it('resource building with multiple harvest entries allows OR-matching', () => {
        // Card harvests both Food and Wood
        // Both food and trees terrain cells should be valid
        const cells = [
          createTestCell(0, 0, null, 'food'),       // food terrain - matches Food harvest entry
          createTestCell(1, 0, null, 'trees'),      // trees terrain - matches Wood harvest entry
          createTestCell(0, 1, null, 'stone'),      // stone terrain - matches neither
          createTestCell(-1, 0, null, 'gold-vein'), // gold-vein - matches neither
        ];
        const board = createTestBoard(cells, ['0,0', '1,0', '0,1', '-1,0'], []);
        const state = createTestGameState({ board, playerResources: { Gold: 10 } });
        const card = createTestCard({
          costAmount: 5,
          harvestRadius: 2,
          harvestEntries: [
            { resourceType: 'Food', harvestRate: 3 },
            { resourceType: 'Wood', harvestRate: 2 },
          ],
        });

        const result = preview.getValidPlacementCells(state, card, 'player');
        const keys = result.map((c) => coordToKey(c));

        // food terrain matches Food entry, trees terrain matches Wood entry
        expect(keys).toContain('0,0');
        expect(keys).toContain('1,0');
        // stone terrain matches neither Food nor Wood
        expect(keys).not.toContain('0,1');
        expect(keys).not.toContain('-1,0');
      });

      it('no matching terrain produces empty valid cell set', () => {
        // Board has only grass cells, resource card looking for Gold
        // isTerrainValidForCard will reject grass for resource buildings
        const cells = [
          createTestCell(0, 0, null, 'grass'),
          createTestCell(1, 0, null, 'grass'),
          createTestCell(0, 1, null, 'grass'),
        ];
        const board = createTestBoard(cells, ['0,0', '1,0', '0,1'], []);
        const state = createTestGameState({ board, playerResources: { Gold: 10 } });
        const card = createTestCard({
          costAmount: 5,
          harvestRadius: 2,
          harvestEntries: [{ resourceType: 'Gold', harvestRate: 2 }],
        });

        const result = preview.getValidPlacementCells(state, card, 'player');

        expect(result).toEqual([]);
      });

      it('unit-producing card returns same results as before (regression)', () => {
        // Unit-producing cards should bypass terrain filtering entirely
        // They are valid on grass terrain only (from isTerrainValidForCard)
        const cells = [
          createTestCell(0, 0, null, 'grass'),
          createTestCell(1, 0, null, 'grass'),
          createTestCell(0, 1, null, 'food'),
          createTestCell(-1, 1, null, 'trees'),
        ];
        const board = createTestBoard(cells, ['0,0', '1,0', '0,1', '-1,1'], []);
        const state = createTestGameState({ board, playerResources: { Gold: 10 } });
        const card = createTestCard({
          type: 'unit-producing',
          costAmount: 5,
          harvestEntries: [],
          harvestRadius: 0,
        });

        const result = preview.getValidPlacementCells(state, card, 'player');
        const keys = result.map((c) => coordToKey(c));

        // Unit-producing only goes on grass — no terrain harvest filtering applied
        expect(keys).toContain('0,0');
        expect(keys).toContain('1,0');
        // Non-grass cells rejected by isTerrainValidForCard
        expect(keys).not.toContain('0,1');
        expect(keys).not.toContain('-1,1');
        expect(result.length).toBe(2);
      });

      it('harvestRadius = 0 checks only the placement cell itself', () => {
        // With harvestRadius = 0, only the placement cell's own terrain is checked
        // for matching harvest entries (via hasMatchingTerrainInRadius)
        // The center cell at (0,0) is gold-vein and matches Gold harvest entry
        // The neighbor at (1,0) is food and does NOT match Gold harvest entry
        const cells = [
          createTestCell(0, 0, null, 'gold-vein'),  // matches Gold - valid
          createTestCell(1, 0, null, 'food'),       // doesn't match Gold - invalid (even though neighbor has gold)
          createTestCell(0, 1, null, 'gold-vein'),  // matches Gold - valid
        ];
        const board = createTestBoard(cells, ['0,0', '1,0', '0,1'], []);
        const state = createTestGameState({ board, playerResources: { Gold: 10 } });
        const card = createTestCard({
          costAmount: 5,
          harvestRadius: 0,
          harvestEntries: [{ resourceType: 'Gold', harvestRate: 2 }],
        });

        const result = preview.getValidPlacementCells(state, card, 'player');
        const keys = result.map((c) => coordToKey(c));

        // With radius=0, only cells whose own terrain matches are valid
        expect(keys).toContain('0,0');    // gold-vein → Gold matches
        expect(keys).toContain('0,1');    // gold-vein → Gold matches
        // food terrain doesn't match Gold, and radius=0 means no neighbors checked
        expect(keys).not.toContain('1,0');
        expect(result.length).toBe(2);
      });
    });
  });

  describe('getMultiCellPreview', () => {
    it('returns single cell for non-Large cards', () => {
      const state = createTestGameState({ playerResources: { Gold: 10 } });
      const card = createTestCard({ costAmount: 5, attributes: [] });
      const target: HexCoord = { q: 0, r: 0 };

      const result = preview.getMultiCellPreview(target, card, state, 'player');

      expect(result.cells).toEqual([target]);
      expect(result.valid).toBe(true);
    });

    it('returns multiple cells for Large cards with available neighbors', () => {
      const cells = [
        createTestCell(0, 0),
        createTestCell(1, 0),
        createTestCell(0, 1),
        createTestCell(-1, 1),
      ];
      const board = createTestBoard(cells, ['0,0', '1,0', '0,1', '-1,1'], []);
      const state = createTestGameState({ board, playerResources: { Gold: 20 } });
      const card = createTestCard({ costAmount: 8, attributes: ['Large'] });

      const result = preview.getMultiCellPreview({ q: 0, r: 0 }, card, state, 'player');

      expect(result.cells.length).toBeGreaterThanOrEqual(2);
      expect(result.cells.length).toBeLessThanOrEqual(3);
      expect(result.valid).toBe(true);
      // Target should always be included
      expect(result.cells[0]).toEqual({ q: 0, r: 0 });
    });

    it('returns invalid when Large card target cell is occupied', () => {
      const cells = [
        createTestCell(0, 0, 'existing-building'),
        createTestCell(1, 0),
      ];
      const board = createTestBoard(cells, ['0,0', '1,0'], []);
      const state = createTestGameState({ board, playerResources: { Gold: 20 } });
      const card = createTestCard({ costAmount: 8, attributes: ['Large'] });

      const result = preview.getMultiCellPreview({ q: 0, r: 0 }, card, state, 'player');

      expect(result.valid).toBe(false);
    });

    it('returns invalid when Large card has no available adjacent cells', () => {
      // Only target cell exists, no neighbors on board
      const cells = [createTestCell(5, 5)];
      const board = createTestBoard(cells, ['5,5'], []);
      const state = createTestGameState({ board, playerResources: { Gold: 20 } });
      const card = createTestCard({ costAmount: 8, attributes: ['Large'] });

      const result = preview.getMultiCellPreview({ q: 5, r: 5 }, card, state, 'player');

      expect(result.valid).toBe(false);
    });

    it('returns invalid when target cell is in enemy territory', () => {
      const cells = [
        createTestCell(0, -3),
        createTestCell(1, -3),
      ];
      const board = createTestBoard(cells, [], ['0,-3', '1,-3']);
      const state = createTestGameState({ board, playerResources: { Gold: 20 } });
      const card = createTestCard({ costAmount: 8, attributes: ['Large'] });

      const result = preview.getMultiCellPreview({ q: 0, r: -3 }, card, state, 'player');

      expect(result.valid).toBe(false);
    });

    it('returns invalid when player has insufficient resources', () => {
      const cells = [
        createTestCell(0, 0),
        createTestCell(1, 0),
        createTestCell(0, 1),
      ];
      const board = createTestBoard(cells, ['0,0', '1,0', '0,1'], []);
      const state = createTestGameState({ board, playerResources: { Gold: 2 } });
      const card = createTestCard({ costAmount: 8, attributes: ['Large'] });

      const result = preview.getMultiCellPreview({ q: 0, r: 0 }, card, state, 'player');

      expect(result.valid).toBe(false);
    });

    it('returns valid=false for non-Large card on non-existent cell', () => {
      const state = createTestGameState({ playerResources: { Gold: 10 } });
      const card = createTestCard({ costAmount: 5, attributes: [] });

      const result = preview.getMultiCellPreview({ q: 99, r: 99 }, card, state, 'player');

      expect(result.valid).toBe(false);
    });
  });

  describe('terrain filtering in getValidPlacementCells', () => {
    /**
     * Unit tests validating that the terrain restriction filter in getValidPlacementCells
     * excludes cells with invalid terrain for both unit-producing and resource building cards.
     *
     * Validates: Requirements 3.1, 3.2
     */

    it('excludes cells with invalid terrain for unit-producing cards', () => {
      // Unit-producing cards can only be placed on grass terrain
      const cells = [
        createTestCell(0, 0, null, 'grass'),        // valid for unit-producing
        createTestCell(1, 0, null, 'food'),         // invalid - not grass
        createTestCell(0, 1, null, 'trees'),        // invalid - not grass
        createTestCell(-1, 1, null, 'stone'),       // invalid - not grass
        createTestCell(1, -1, null, 'iron'),        // invalid - not grass
        createTestCell(-1, 0, null, 'gold-vein'),   // invalid - not grass
        createTestCell(0, -1, null, 'mana-crystal'),// invalid - not grass
      ];
      const allKeys = cells.map(c => coordToKey(c.coord));
      const board = createTestBoard(cells, allKeys, []);
      const state = createTestGameState({ board, playerResources: { Gold: 10 } });
      const card = createTestCard({
        type: 'unit-producing',
        costAmount: 5,
        harvestEntries: [],
        harvestRadius: 0,
      });

      const result = preview.getValidPlacementCells(state, card, 'player');
      const resultKeys = result.map(c => coordToKey(c));

      // Only the grass cell should be valid
      expect(resultKeys).toContain('0,0');
      expect(resultKeys).not.toContain('1,0');
      expect(resultKeys).not.toContain('0,1');
      expect(resultKeys).not.toContain('-1,1');
      expect(resultKeys).not.toContain('1,-1');
      expect(resultKeys).not.toContain('-1,0');
      expect(resultKeys).not.toContain('0,-1');
      expect(result.length).toBe(1);
    });

    it('excludes cells with invalid terrain for resource buildings', () => {
      // Resource building with Wood harvest entry can only be placed on trees terrain
      const cells = [
        createTestCell(0, 0, null, 'trees'),        // valid - trees → Wood matches
        createTestCell(1, 0, null, 'trees'),        // valid - trees → Wood matches
        createTestCell(0, 1, null, 'food'),         // invalid - food → Food, doesn't match Wood
        createTestCell(-1, 1, null, 'grass'),       // invalid - grass → null
        createTestCell(1, -1, null, 'iron'),        // invalid - iron → Metal, doesn't match Wood
        createTestCell(-1, 0, null, 'gold-vein'),   // invalid - gold-vein → Gold, doesn't match Wood
      ];
      const allKeys = cells.map(c => coordToKey(c.coord));
      const board = createTestBoard(cells, allKeys, []);
      const state = createTestGameState({ board, playerResources: { Gold: 10 } });
      const card = createTestCard({
        type: 'building',
        costAmount: 5,
        harvestRadius: 2,
        harvestEntries: [{ resourceType: 'Wood', harvestRate: 3 }],
      });

      const result = preview.getValidPlacementCells(state, card, 'player');
      const resultKeys = result.map(c => coordToKey(c));

      // Only trees terrain cells should be valid
      expect(resultKeys).toContain('0,0');
      expect(resultKeys).toContain('1,0');
      expect(resultKeys).not.toContain('0,1');
      expect(resultKeys).not.toContain('-1,1');
      expect(resultKeys).not.toContain('1,-1');
      expect(resultKeys).not.toContain('-1,0');
      expect(result.length).toBe(2);
    });

    it('returns empty result when no cells satisfy terrain restrictions', () => {
      // All cells are stone terrain, but card requires Food (food terrain)
      const cells = [
        createTestCell(0, 0, null, 'stone'),
        createTestCell(1, 0, null, 'stone'),
        createTestCell(0, 1, null, 'iron'),
        createTestCell(-1, 1, null, 'gold-vein'),
      ];
      const allKeys = cells.map(c => coordToKey(c.coord));
      const board = createTestBoard(cells, allKeys, []);
      const state = createTestGameState({ board, playerResources: { Gold: 10 } });
      const card = createTestCard({
        type: 'building',
        costAmount: 5,
        harvestRadius: 2,
        harvestEntries: [{ resourceType: 'Food', harvestRate: 3 }],
      });

      const result = preview.getValidPlacementCells(state, card, 'player');

      expect(result).toEqual([]);
    });

    describe('Property 4: Placement preview only contains terrain-valid cells', () => {
      /**
       * For any game state, any card, and any player, every cell returned by
       * getValidPlacementCells satisfies isTerrainValidForCard(cell.terrain, card) === true.
       *
       * **Validates: Requirements 3.1, 3.2**
       */

      const ALL_TERRAINS: TerrainType[] = ['grass', 'food', 'trees', 'stone', 'iron', 'gold-vein', 'mana-crystal'];
      const ALL_RESOURCES: ResourceType[] = ['Food', 'Wood', 'Stone', 'Metal', 'Gold', 'Mana'];

      const arbTerrain = fc.constantFrom<TerrainType>(...ALL_TERRAINS);
      const arbResourceType = fc.constantFrom<ResourceType>(...ALL_RESOURCES);

      const arbHarvestEntry = fc.record({
        resourceType: arbResourceType,
        harvestRate: fc.integer({ min: 1, max: 5 }),
      });

      /** Generate a card (either unit-producing or resource building) */
      const arbCard: fc.Arbitrary<CardDefinition> = fc.oneof(
        // Resource building
        fc.tuple(
          fc.array(arbHarvestEntry, { minLength: 1, maxLength: 3 }),
          fc.integer({ min: 0, max: 3 }),
          arbResourceType,
          fc.integer({ min: 1, max: 5 }),
        ).map(([harvestEntries, harvestRadius, costType, costAmount]) => ({
          id: 'resource-card',
          name: 'Resource Building',
          type: 'building' as const,
          costType,
          costAmount,
          visualAppearance: 'building-01',
          harvestRadius,
          harvestEntries,
          unitSpawnRate: 0,
          unitHealth: 0,
          unitAttackDamage: 0,
          unitMovementSpeed: 0,
          attributes: [] as string[],
        })),
        // Unit-producing building
        fc.tuple(
          arbResourceType,
          fc.integer({ min: 1, max: 5 }),
        ).map(([costType, costAmount]) => ({
          id: 'unit-card',
          name: 'Unit Building',
          type: 'unit-producing' as const,
          costType,
          costAmount,
          visualAppearance: 'barracks-01',
          harvestRadius: 0,
          harvestEntries: [] as { resourceType: ResourceType; harvestRate: number }[],
          unitSpawnRate: 10,
          unitHealth: 50,
          unitAttackDamage: 10,
          unitMovementSpeed: 2,
          attributes: [] as string[],
        })),
      );

      /** Generate a board with 3-8 unique cells of random terrains */
      const arbBoardCells = fc.integer({ min: 3, max: 8 }).chain((numCells) =>
        fc.tuple(
          fc.uniqueArray(
            fc.tuple(
              fc.integer({ min: -3, max: 3 }),
              fc.integer({ min: -3, max: 3 }),
            ),
            { minLength: numCells, maxLength: numCells, comparator: (a, b) => a[0] === b[0] && a[1] === b[1] }
          ),
          fc.array(arbTerrain, { minLength: numCells, maxLength: numCells }),
        ).map(([coordPairs, terrains]) =>
          coordPairs.map(([q, r], i): HexCell => ({
            coord: { q, r },
            terrain: terrains[i],
            resource: null,
            resourceAmount: 0,
            entityId: null,
          }))
        )
      );

      const arbPlayerId = fc.constantFrom<PlayerId>('player', 'ai');

      it('every returned cell satisfies isTerrainValidForCard', () => {
        fc.assert(
          fc.property(
            arbBoardCells,
            arbCard,
            arbPlayerId,
            (cells, card, playerId) => {
              const allKeys = cells.map(c => coordToKey(c.coord));
              const board = createTestBoard(cells, allKeys, []);
              // Provide abundant resources so resource checks don't interfere
              const state = createTestGameState({
                board,
                playerResources: { Food: 100, Wood: 100, Stone: 100, Metal: 100, Gold: 100, Mana: 100 },
              });
              // Also ensure the AI player has resources (for when playerId === 'ai')
              state.players.ai.resources = { Food: 100, Wood: 100, Stone: 100, Metal: 100, Gold: 100, Mana: 100 };

              const validCells = preview.getValidPlacementCells(state, card, playerId);

              // Every returned cell must satisfy terrain validation
              for (const coord of validCells) {
                const key = coordToKey(coord);
                const cell = state.board.cells.get(key);
                expect(cell).toBeDefined();
                expect(isTerrainValidForCard(cell!.terrain, card)).toBe(true);
              }
            }
          ),
          { numRuns: 200 }
        );
      });
    });
  });
});
