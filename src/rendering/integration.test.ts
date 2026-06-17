import { describe, it, expect } from 'vitest';
import { EntityRenderer } from './entity-renderer';
import { PlacementPreview } from './placement-preview';
import { HexRenderer } from './hex-renderer';
import {
  Building,
  Unit,
  Castle,
  PlayerId,
  GameState,
  CardDefinition,
  HexBoard,
  HexCell,
  PlayerState,
  ResourcePool,
} from '../core/types';
import { coordToKey } from '../core/hex-utils';

// --- Shared Helpers ---

function mockContainer() {
  return {
    removeChildren: () => [],
    addChild: () => {},
  };
}

function createHexRenderer() {
  return new HexRenderer(mockContainer(), {
    baseHexSize: 40,
    offsetX: 400,
    offsetY: 350,
    boardSize: 11,
  });
}

function makeBuilding(overrides: Partial<Building> = {}): Building {
  return {
    id: 'building-1',
    owner: 'player',
    position: { q: 0, r: 0 },
    health: 80,
    maxHealth: 100,
    cardId: 'card-farm',
    type: 'resource',
    harvestRadius: 2,
    harvestEntries: [{ resourceType: 'Food', harvestRate: 3 }],
    spawnRate: 0,
    spawnTimer: 0,
    occupiedCells: [{ q: 0, r: 0 }],
    attributes: [],
    ...overrides,
  };
}

function makeUnit(overrides: Partial<Unit> = {}): Unit {
  return {
    id: 'unit-1',
    owner: 'player',
    position: { q: 1, r: 0 },
    health: 50,
    maxHealth: 100,
    buildingId: 'building-1',
    attackDamage: 10,
    movementSpeed: 2,
    targetId: null,
    path: [{ q: 2, r: 0 }],
    movementProgress: 0,
    state: 'moving',
    castleType: 'Wizard Tower',
    attributes: [],
    ...overrides,
  };
}

function makeCastles(): Record<PlayerId, Castle> {
  return {
    player: {
      id: 'castle-player',
      owner: 'player',
      position: { q: 0, r: 4 },
      health: 800,
      maxHealth: 800,
      castleType: 'Wizard Tower',
    },
    ai: {
      id: 'castle-ai',
      owner: 'ai',
      position: { q: 0, r: -4 },
      health: 1200,
      maxHealth: 1200,
      castleType: "Knight's Cathedral",
    },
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

function createTestGameState(overrides: {
  board?: HexBoard;
  playerResources?: Partial<ResourcePool>;
}): GameState {
  const board = overrides.board ?? createTestBoard([
    createTestCell(0, 0),
    createTestCell(1, 0),
    createTestCell(0, 1),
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

// --- Integration Tests ---

describe('Integration: EntityRenderer + moving units (Requirement 1.1)', () => {
  it('produces correctly interpolated screen position at movementProgress=0.5', () => {
    const hexRenderer = createHexRenderer();
    const renderer = new EntityRenderer(hexRenderer, mockContainer());

    const fromCoord = { q: 1, r: 0 };
    const toCoord = { q: 3, r: -1 };

    const unit = makeUnit({
      state: 'moving',
      position: fromCoord,
      path: [toCoord],
      movementProgress: 0.5,
    });

    const result = renderer.computeRenderEntities([], [unit], {} as Record<PlayerId, Castle>);

    // Compute expected interpolated position
    const fromScreen = hexRenderer.hexToScreen(fromCoord);
    const toScreen = hexRenderer.hexToScreen(toCoord);
    const expectedX = fromScreen.x + (toScreen.x - fromScreen.x) * 0.5;
    const expectedY = fromScreen.y + (toScreen.y - fromScreen.y) * 0.5;

    expect(result).toHaveLength(1);
    expect(result[0].screenX).toBeCloseTo(expectedX, 5);
    expect(result[0].screenY).toBeCloseTo(expectedY, 5);
  });

  it('interpolates correctly at movementProgress=0.25', () => {
    const hexRenderer = createHexRenderer();
    const renderer = new EntityRenderer(hexRenderer, mockContainer());

    const fromCoord = { q: -2, r: 3 };
    const toCoord = { q: -1, r: 3 };

    const unit = makeUnit({
      state: 'moving',
      position: fromCoord,
      path: [toCoord],
      movementProgress: 0.25,
    });

    const result = renderer.computeRenderEntities([], [unit], {} as Record<PlayerId, Castle>);

    const fromScreen = hexRenderer.hexToScreen(fromCoord);
    const toScreen = hexRenderer.hexToScreen(toCoord);
    const expectedX = fromScreen.x + (toScreen.x - fromScreen.x) * 0.25;
    const expectedY = fromScreen.y + (toScreen.y - fromScreen.y) * 0.25;

    expect(result[0].screenX).toBeCloseTo(expectedX, 5);
    expect(result[0].screenY).toBeCloseTo(expectedY, 5);
  });

  it('interpolates correctly at movementProgress=0.75', () => {
    const hexRenderer = createHexRenderer();
    const renderer = new EntityRenderer(hexRenderer, mockContainer());

    const fromCoord = { q: 0, r: -2 };
    const toCoord = { q: 1, r: -2 };

    const unit = makeUnit({
      state: 'moving',
      position: fromCoord,
      path: [toCoord],
      movementProgress: 0.75,
    });

    const result = renderer.computeRenderEntities([], [unit], {} as Record<PlayerId, Castle>);

    const fromScreen = hexRenderer.hexToScreen(fromCoord);
    const toScreen = hexRenderer.hexToScreen(toCoord);
    const expectedX = fromScreen.x + (toScreen.x - fromScreen.x) * 0.75;
    const expectedY = fromScreen.y + (toScreen.y - fromScreen.y) * 0.75;

    expect(result[0].screenX).toBeCloseTo(expectedX, 5);
    expect(result[0].screenY).toBeCloseTo(expectedY, 5);
  });

  it('renders multiple moving units each with their own interpolated positions', () => {
    const hexRenderer = createHexRenderer();
    const renderer = new EntityRenderer(hexRenderer, mockContainer());

    const unit1 = makeUnit({
      id: 'unit-1',
      state: 'moving',
      position: { q: 0, r: 0 },
      path: [{ q: 1, r: 0 }],
      movementProgress: 0.3,
    });
    const unit2 = makeUnit({
      id: 'unit-2',
      state: 'moving',
      position: { q: 2, r: -1 },
      path: [{ q: 3, r: -1 }],
      movementProgress: 0.8,
    });

    const result = renderer.computeRenderEntities([], [unit1, unit2], {} as Record<PlayerId, Castle>);

    // Unit 1
    const from1 = hexRenderer.hexToScreen({ q: 0, r: 0 });
    const to1 = hexRenderer.hexToScreen({ q: 1, r: 0 });
    const u1 = result.find((e) => e.id === 'unit-1')!;
    expect(u1.screenX).toBeCloseTo(from1.x + (to1.x - from1.x) * 0.3, 5);
    expect(u1.screenY).toBeCloseTo(from1.y + (to1.y - from1.y) * 0.3, 5);

    // Unit 2
    const from2 = hexRenderer.hexToScreen({ q: 2, r: -1 });
    const to2 = hexRenderer.hexToScreen({ q: 3, r: -1 });
    const u2 = result.find((e) => e.id === 'unit-2')!;
    expect(u2.screenX).toBeCloseTo(from2.x + (to2.x - from2.x) * 0.8, 5);
    expect(u2.screenY).toBeCloseTo(from2.y + (to2.y - from2.y) * 0.8, 5);
  });
});

describe('Integration: EntityRenderer + unit-producing buildings (Requirement 2.1)', () => {
  it('includes spawnProgress=0.5 for building with spawnTimer=5, spawnRate=10', () => {
    const hexRenderer = createHexRenderer();
    const renderer = new EntityRenderer(hexRenderer, mockContainer());

    const building = makeBuilding({
      type: 'unit-producing',
      health: 100,
      maxHealth: 100,
      spawnRate: 10,
      spawnTimer: 5,
    });

    const result = renderer.computeRenderEntities([building], [], {} as Record<PlayerId, Castle>);

    expect(result).toHaveLength(1);
    expect(result[0].spawnProgress).toBeDefined();
    expect(result[0].spawnProgress).toBeCloseTo(0.5);
  });

  it('includes spawnProgress=0.75 for building with spawnTimer=9, spawnRate=12', () => {
    const hexRenderer = createHexRenderer();
    const renderer = new EntityRenderer(hexRenderer, mockContainer());

    const building = makeBuilding({
      type: 'unit-producing',
      health: 50,
      maxHealth: 100,
      spawnRate: 12,
      spawnTimer: 9,
    });

    const result = renderer.computeRenderEntities([building], [], {} as Record<PlayerId, Castle>);

    expect(result[0].spawnProgress).toBeCloseTo(0.75);
  });

  it('does not include spawnProgress for resource buildings', () => {
    const hexRenderer = createHexRenderer();
    const renderer = new EntityRenderer(hexRenderer, mockContainer());

    const building = makeBuilding({
      type: 'resource',
      health: 80,
      maxHealth: 100,
      spawnRate: 0,
      spawnTimer: 0,
    });

    const result = renderer.computeRenderEntities([building], [], {} as Record<PlayerId, Castle>);

    expect(result[0].spawnProgress).toBeUndefined();
  });

  it('correctly outputs spawnProgress alongside interpolated moving units', () => {
    const hexRenderer = createHexRenderer();
    const renderer = new EntityRenderer(hexRenderer, mockContainer());

    const building = makeBuilding({
      id: 'barracks-1',
      type: 'unit-producing',
      health: 100,
      maxHealth: 100,
      spawnRate: 10,
      spawnTimer: 5,
      position: { q: 0, r: 0 },
    });

    const unit = makeUnit({
      id: 'unit-1',
      state: 'moving',
      position: { q: 1, r: 0 },
      path: [{ q: 2, r: 0 }],
      movementProgress: 0.5,
    });

    const result = renderer.computeRenderEntities([building], [unit], {} as Record<PlayerId, Castle>);

    // Building has spawnProgress
    const buildingEntity = result.find((e) => e.id === 'barracks-1')!;
    expect(buildingEntity.spawnProgress).toBeCloseTo(0.5);

    // Unit has interpolated position
    const unitEntity = result.find((e) => e.id === 'unit-1')!;
    const fromScreen = hexRenderer.hexToScreen({ q: 1, r: 0 });
    const toScreen = hexRenderer.hexToScreen({ q: 2, r: 0 });
    const expectedX = fromScreen.x + (toScreen.x - fromScreen.x) * 0.5;
    const expectedY = fromScreen.y + (toScreen.y - fromScreen.y) * 0.5;
    expect(unitEntity.screenX).toBeCloseTo(expectedX, 5);
    expect(unitEntity.screenY).toBeCloseTo(expectedY, 5);
  });
});

describe('Integration: PlacementPreview + resource card + terrain board (Requirement 3.1)', () => {
  it('filters placement cells based on terrain matching within harvest radius', () => {
    const hexRenderer = createHexRenderer();
    const overlayContainer = mockContainer();
    const errorContainer = mockContainer();
    const preview = new PlacementPreview(hexRenderer, overlayContainer, errorContainer);

    // Board with mixed terrains:
    // (0,0) gold-vein, (1,0) gold-vein, (0,1) food, (-1,0) trees
    const cells = [
      createTestCell(0, 0, null, 'gold-vein'),
      createTestCell(1, 0, null, 'gold-vein'),
      createTestCell(0, 1, null, 'food'),
      createTestCell(-1, 0, null, 'trees'),
    ];
    const board = createTestBoard(cells, ['0,0', '1,0', '0,1', '-1,0'], []);
    const state = createTestGameState({ board, playerResources: { Gold: 10 } });

    // Resource card that harvests Gold
    const card = createTestCard({
      costAmount: 5,
      harvestRadius: 2,
      harvestEntries: [{ resourceType: 'Gold', harvestRate: 2 }],
    });

    const result = preview.getValidPlacementCells(state, card, 'player');
    const keys = result.map((c) => coordToKey(c));

    // Only gold-vein cells are valid (isTerrainValidForCard restricts to gold-vein for Gold)
    expect(keys).toContain('0,0');
    expect(keys).toContain('1,0');
    // food/trees cells don't match Gold harvest entry
    expect(keys).not.toContain('0,1');
    expect(keys).not.toContain('-1,0');
  });

  it('handles multiple harvest entries with OR-matching across terrain types', () => {
    const hexRenderer = createHexRenderer();
    const preview = new PlacementPreview(hexRenderer, mockContainer(), mockContainer());

    // Board with food, trees, and stone terrain
    const cells = [
      createTestCell(0, 0, null, 'food'),
      createTestCell(1, 0, null, 'trees'),
      createTestCell(0, 1, null, 'stone'),
      createTestCell(-1, 0, null, 'gold-vein'),
    ];
    const board = createTestBoard(cells, ['0,0', '1,0', '0,1', '-1,0'], []);
    const state = createTestGameState({ board, playerResources: { Gold: 10 } });

    // Card harvests both Food and Wood (OR-matching)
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

    // food→Food matches, trees→Wood matches
    expect(keys).toContain('0,0');
    expect(keys).toContain('1,0');
    // stone→Stone does not match Food or Wood; gold-vein→Gold does not match
    expect(keys).not.toContain('0,1');
    expect(keys).not.toContain('-1,0');
  });

  it('unit-producing card bypasses terrain filtering entirely', () => {
    const hexRenderer = createHexRenderer();
    const preview = new PlacementPreview(hexRenderer, mockContainer(), mockContainer());

    // Board with grass and non-grass cells
    const cells = [
      createTestCell(0, 0, null, 'grass'),
      createTestCell(1, 0, null, 'grass'),
      createTestCell(0, 1, null, 'food'),
      createTestCell(-1, 0, null, 'trees'),
    ];
    const board = createTestBoard(cells, ['0,0', '1,0', '0,1', '-1,0'], []);
    const state = createTestGameState({ board, playerResources: { Gold: 10 } });

    // Unit-producing card
    const card = createTestCard({
      type: 'unit-producing',
      costAmount: 5,
      harvestEntries: [],
      harvestRadius: 0,
    });

    const result = preview.getValidPlacementCells(state, card, 'player');
    const keys = result.map((c) => coordToKey(c));

    // Unit-producing only valid on grass (isTerrainValidForCard rule), no terrain harvest filter
    expect(keys).toContain('0,0');
    expect(keys).toContain('1,0');
    // Non-grass rejected by isTerrainValidForCard, NOT by terrain harvest filter
    expect(keys).not.toContain('0,1');
    expect(keys).not.toContain('-1,0');
  });

  it('respects existing placement rules (occupied, enemy territory) alongside terrain filter', () => {
    const hexRenderer = createHexRenderer();
    const preview = new PlacementPreview(hexRenderer, mockContainer(), mockContainer());

    const cells = [
      createTestCell(0, 0, null, 'gold-vein'),         // valid terrain, unoccupied, player territory
      createTestCell(1, 0, 'building-x', 'gold-vein'), // valid terrain, BUT occupied
      createTestCell(0, 1, null, 'gold-vein'),         // valid terrain, unoccupied, AI territory
      createTestCell(-1, 0, null, 'gold-vein'),        // valid terrain, unoccupied, player territory
    ];
    const board = createTestBoard(cells, ['0,0', '-1,0'], ['0,1']);
    const state = createTestGameState({ board, playerResources: { Gold: 10 } });

    const card = createTestCard({
      costAmount: 5,
      harvestRadius: 2,
      harvestEntries: [{ resourceType: 'Gold', harvestRate: 2 }],
    });

    const result = preview.getValidPlacementCells(state, card, 'player');
    const keys = result.map((c) => coordToKey(c));

    // Only unoccupied cells not in enemy territory with matching terrain are valid
    expect(keys).toContain('0,0');
    expect(keys).toContain('-1,0');
    expect(keys).not.toContain('1,0');  // occupied
    expect(keys).not.toContain('0,1');  // enemy territory
  });
});
