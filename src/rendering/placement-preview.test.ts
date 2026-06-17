import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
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
} from '../core/types';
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

function createTestCell(q: number, r: number, entityId: string | null = null): HexCell {
  return {
    coord: { q, r },
    terrain: 'grass',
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
});
