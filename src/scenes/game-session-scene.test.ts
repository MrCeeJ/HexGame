import { describe, it, expect, beforeEach } from 'vitest';
import { GameSessionScene } from './game-session-scene';
import { ConfigLoader } from '../config/config-loader';
import type { SceneManager } from './scene-manager';
import type {
  CardDefinition,
  CastleTypeDefinition,
  DeckDefinition,
  MapDefinition,
  HexCoord,
} from '../core/types';
import { GameSessionConfig } from '../core/game-session';

/**
 * Create a valid map for testing.
 * Size 11 means coords range from -5 to 5.
 * Territory split: midpoint = floor(11/2) = 5
 *   r > 5 → player territory (empty in standard coords)
 *   r < 5 → AI territory (r = -5 to 4)
 *   r = 5 → neutral
 *
 * NOTE: With standard axial coords for size 11, player territory is empty
 * because max r = 5 and player territory requires r > 5.
 * We use size 9 (coords -4 to 4, midpoint = 4) so:
 *   r > 4 → player territory (empty)
 *   r < 4 → AI territory (r = -4 to 3)
 *
 * For territory testing we use a custom map with offset coords to
 * produce valid territories.
 *
 * Actually, let's use the existing territory logic as-is: the map size
 * determines the midpoint. We test with actual behavior.
 */
function createTestMap(): MapDefinition {
  // Use size 15 with coords -7 to 7 to accommodate castle positions at (0,6) and (0,-6)
  const cells: { coord: HexCoord; terrain: any }[] = [];
  for (let q = -7; q <= 7; q++) {
    for (let r = -7; r <= 7; r++) {
      cells.push({ coord: { q, r }, terrain: 'grass' });
    }
  }
  // Add some resource cells in AI territory
  cells.find(c => c.coord.q === 0 && c.coord.r === -4)!.terrain = 'food';
  cells.find(c => c.coord.q === 1 && c.coord.r === -3)!.terrain = 'trees';
  // Add food terrain in player territory so Food-harvesting buildings can be placed
  cells.find(c => c.coord.q === 1 && c.coord.r === 1)!.terrain = 'food';
  cells.find(c => c.coord.q === 2 && c.coord.r === 1)!.terrain = 'food';
  cells.find(c => c.coord.q === -1 && c.coord.r === 2)!.terrain = 'food';
  cells.find(c => c.coord.q === 0 && c.coord.r === 3)!.terrain = 'food';

  return {
    id: 'test-map',
    name: 'Test Map',
    size: 15,
    cells,
  };
}

function createTestCard(id: string, costAmount = 5): CardDefinition {
  return {
    id,
    name: `Card ${id}`,
    type: 'building',
    costType: 'Gold',
    costAmount,
    visualAppearance: 'mine-01',
    harvestRadius: 2,
    harvestEntries: [{ resourceType: 'Food', harvestRate: 2 }],
    unitSpawnRate: 0,
    unitHealth: 0,
    unitAttackDamage: 0,
    unitMovementSpeed: 0,
    attributes: [],
  };
}

function createTestDeck(): DeckDefinition {
  const cardIds: string[] = [];
  for (let i = 0; i < 15; i++) {
    cardIds.push(`card-${i}`);
  }
  return {
    id: 'test-deck',
    name: 'Test Deck',
    cardIds,
    castleType: 'Wizard Tower',
  };
}

function createAllCards(): CardDefinition[] {
  const cards: CardDefinition[] = [];
  for (let i = 0; i < 15; i++) {
    cards.push(createTestCard(`card-${i}`, 5));
  }
  return cards;
}

const wizardTower: CastleTypeDefinition = {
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

function createMockSceneManager(): SceneManager & { lastSwitchedTo: string | null } {
  return {
    lastSwitchedTo: null,
    registerScene() {},
    switchTo(name: string) {
      this.lastSwitchedTo = name;
    },
    goBack() {},
    getCurrentScene() { return null; },
    getCurrentSceneName() { return null; },
    update() {},
    render() {},
  };
}

function createTestSessionConfig(): GameSessionConfig {
  return {
    map: createTestMap(),
    playerDeck: createTestDeck(),
    aiDeck: createTestDeck(),
    allCards: createAllCards(),
    playerCastleType: wizardTower,
    aiCastleType: wizardTower,
  };
}

describe('GameSessionScene', () => {
  let scene: GameSessionScene;
  let sceneManager: ReturnType<typeof createMockSceneManager>;
  let configLoader: ConfigLoader;

  beforeEach(() => {
    sceneManager = createMockSceneManager();
    configLoader = ConfigLoader.createFromData({
      attributes: [
        {
          name: 'Large',
          tag: 'LRG',
          costModifier: { type: 'multiplier', value: 1.5 },
          effects: [{ target: 'building', property: 'health', modifier: { type: 'multiplier', value: 1.5 } }],
        },
        {
          name: 'Efficient',
          tag: 'EFF',
          costModifier: { type: 'multiplier', value: 1.4 },
          effects: [{ target: 'building', property: 'harvestRate', modifier: { type: 'multiplier', value: 1.5 } }],
        },
      ],
      castleTypes: [wizardTower],
      maps: [createTestMap()],
    });

    scene = new GameSessionScene(sceneManager, configLoader, createTestSessionConfig());
  });

  describe('enter()', () => {
    it('should initialize game state on enter', () => {
      scene.enter();
      const state = scene.getGameState();
      expect(state).not.toBeNull();
      expect(state!.status).toBe('waiting-for-first-card');
    });

    it('should set initial game status to waiting-for-first-card (castles auto-placed)', () => {
      scene.enter();
      const ui = scene.getUIState();
      expect(ui.gameStatus).toBe('waiting-for-first-card');
    });

    it('should initialize player hand from deck', () => {
      scene.enter();
      const ui = scene.getUIState();
      expect(ui.hand.length).toBeGreaterThan(0);
      expect(ui.hand.length).toBeLessThanOrEqual(7);
    });

    it('should load attribute definitions', () => {
      scene.enter();
      const ui = scene.getUIState();
      expect(ui.attributes.length).toBe(2);
    });

    it('should auto-place castles at fixed positions', () => {
      scene.enter();
      const state = scene.getGameState()!;
      expect(state.players.player.castle.position).toEqual({ q: 0, r: 6 });
      expect(state.players.ai.castle.position).toEqual({ q: 0, r: -6 });
    });
  });

  describe('exit()', () => {
    it('should clean up state on exit', () => {
      scene.enter();
      scene.exit();
      expect(scene.getGameState()).toBeNull();
    });

    it('should reset card play phase', () => {
      scene.enter();
      scene.exit();
      const ui = scene.getUIState();
      expect(ui.selectedCard.type).toBe('idle');
    });
  });

  describe('Waiting for First Card Phase', () => {
    it('should start in waiting-for-first-card status', () => {
      scene.enter();
      const state = scene.getGameState()!;
      expect(state.status).toBe('waiting-for-first-card');
      const ui = scene.getUIState();
      expect(ui.gameStatus).toBe('waiting-for-first-card');
    });

    it('should allow card selection during waiting-for-first-card', () => {
      scene.enter();
      const state = scene.getGameState()!;
      if (state.players.player.hand.length > 0) {
        scene.selectCard(0);
        const ui = scene.getUIState();
        expect(ui.selectedCard.type).toBe('card-selected');
      }
    });
  });

  describe('Resource Display', () => {
    it('should return resource counters for all 6 types', () => {
      scene.enter();
      const counters = scene.getResourceCounters();
      expect(counters.length).toBe(6);
      const types = counters.map(c => c.type);
      expect(types).toContain('Food');
      expect(types).toContain('Wood');
      expect(types).toContain('Stone');
      expect(types).toContain('Metal');
      expect(types).toContain('Gold');
      expect(types).toContain('Mana');
    });

    it('should show starting resources from castle type', () => {
      scene.enter();
      const ui = scene.getUIState();
      // Wizard Tower starts with 11 Gold and 6 Mana
      expect(ui.resources.Gold).toBe(11);
      expect(ui.resources.Mana).toBe(6);
    });
  });

  describe('Hand Display', () => {
    it('should show hand with up to MAX_HAND_SIZE cards', () => {
      scene.enter();
      const ui = scene.getUIState();
      expect(ui.hand.length).toBeLessThanOrEqual(7);
    });

    it('should show deck count', () => {
      scene.enter();
      const ui = scene.getUIState();
      // Initial hand is 5, deck is 15 - 5 = 10
      expect(ui.deckCount).toBe(10);
    });

    it('should indicate when deck is empty', () => {
      scene.enter();
      const ui = scene.getUIState();
      // With 15 cards and 5 drawn, deck is not empty
      expect(ui.deckEmpty).toBe(false);
    });
  });

  describe('Card Selection', () => {
    beforeEach(() => {
      scene.enter();
      // Game is in waiting-for-first-card state, cards can still be selected
    });

    it('should allow selecting a card from hand during waiting-for-first-card', () => {
      const state = scene.getGameState();
      if (state && state.players.player.hand.length > 0) {
        scene.selectCard(0);
        const ui = scene.getUIState();
        expect(ui.selectedCard.type).toBe('card-selected');
      }
    });

    it('should compute valid placement cells when card is selected', () => {
      const state = scene.getGameState();
      if (state && state.players.player.hand.length > 0) {
        scene.selectCard(0);
        const ui = scene.getUIState();
        expect(ui.validPlacementCells.length).toBeGreaterThan(0);
      }
    });

    it('should ignore invalid hand index', () => {
      scene.selectCard(-1);
      const ui = scene.getUIState();
      expect(ui.selectedCard.type).toBe('idle');

      scene.selectCard(99);
      expect(scene.getUIState().selectedCard.type).toBe('idle');
    });

    it('should allow deselecting a card', () => {
      const state = scene.getGameState();
      if (state && state.players.player.hand.length > 0) {
        scene.selectCard(0);
        scene.deselectCard();
        const ui = scene.getUIState();
        expect(ui.selectedCard.type).toBe('idle');
        expect(ui.validPlacementCells.length).toBe(0);
      }
    });
  });

  describe('Modified Cost Calculation', () => {
    it('should return base cost when no attributes', () => {
      scene.enter();
      const card = createTestCard('test', 10);
      expect(scene.getModifiedCost(card)).toBe(10);
    });

    it('should apply multiplier attribute cost modifier', () => {
      scene.enter();
      const card: CardDefinition = {
        ...createTestCard('test', 10),
        attributes: ['Large'],
      };
      // Large = 1.5x multiplier → 10 * 1.5 = 15
      expect(scene.getModifiedCost(card)).toBe(15);
    });

    it('should apply multiple attribute cost modifiers sequentially', () => {
      scene.enter();
      const card: CardDefinition = {
        ...createTestCard('test', 10),
        attributes: ['Large', 'EFF'],
      };
      // Large 1.5x then Efficient 1.4x: 10 * 1.5 * 1.4 = 21
      expect(scene.getModifiedCost(card)).toBe(21);
    });

    it('should clamp minimum cost to 1', () => {
      scene.enter();
      const card: CardDefinition = {
        ...createTestCard('test', 1),
        attributes: [],
      };
      expect(scene.getModifiedCost(card)).toBeGreaterThanOrEqual(1);
    });
  });

  describe('Game End Transition', () => {
    it('should transition to victory scene when game ends', () => {
      scene.enter();
      // Manually set game state to ended
      const state = scene.getGameState();
      if (state) {
        (state as any).status = 'ended';
        (state as any).winner = 'player';
        scene.update(16); // one frame
        expect(sceneManager.lastSwitchedTo).toBe('victory');
      }
    });
  });

  describe('Update - Error Timer', () => {
    it('should clear error after timer expires', () => {
      scene.enter();
      // Manually set error state
      (scene as any).cardPlayPhase = { type: 'error', reason: 'test error', timer: 100 };
      scene.update(50);
      expect(scene.getUIState().selectedCard.type).toBe('error');
      scene.update(60);
      expect(scene.getUIState().selectedCard.type).toBe('idle');
    });
  });
});
