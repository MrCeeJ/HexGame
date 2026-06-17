import { describe, it, expect } from 'vitest';
import { initializeGameSession, GameSessionConfig } from './game-session';
import {
  CardDefinition,
  CastleTypeDefinition,
  DeckDefinition,
  MapDefinition,
  HexCoord,
  ResourceType,
} from './types';
import { TERRAIN_TO_RESOURCE } from './constants';
import { coordToKey } from './hex-utils';

function createMockCard(id: string, overrides: Partial<CardDefinition> = {}): CardDefinition {
  return {
    id,
    name: `Card ${id}`,
    type: 'building',
    costType: 'Wood',
    costAmount: 5,
    visualAppearance: 'default',
    harvestRadius: 1,
    harvestEntries: [{ resourceType: 'Wood', harvestRate: 2 }],
    unitSpawnRate: 0,
    unitHealth: 0,
    unitAttackDamage: 0,
    unitMovementSpeed: 0,
    attributes: [],
    ...overrides,
  };
}

function createMockCastleType(
  name: 'Wizard Tower' | "Knight's Cathedral" | 'Orc Den' = 'Wizard Tower',
  overrides: Partial<CastleTypeDefinition> = {}
): CastleTypeDefinition {
  return {
    name,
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
    ...overrides,
  };
}

function createMockMap(size: number = 15): MapDefinition {
  const cells: { coord: HexCoord; terrain: 'grass' | 'food' | 'trees' | 'stone' | 'iron' | 'gold-vein' | 'mana-crystal' }[] = [];
  const halfR = Math.floor(size / 2); // size=15 -> halfR=7, r from -7 to 7
  const halfQ = Math.floor(size / 2);
  for (let r = -halfR; r <= halfR; r++) {
    for (let q = -halfQ; q <= halfQ; q++) {
      let terrain: 'grass' | 'food' | 'trees' = 'grass';
      const absR = Math.abs(r);
      if (absR % 3 === 1) terrain = 'food';
      if (absR % 3 === 2) terrain = 'trees';
      cells.push({ coord: { q, r }, terrain });
    }
  }
  return {
    id: 'test-map',
    name: 'Test Map',
    size,
    cells,
  };
}

function createMockConfig(overrides: Partial<GameSessionConfig> = {}): GameSessionConfig {
  const allCards = Array.from({ length: 10 }, (_, i) => createMockCard(`card-${i}`));
  const cardIds = allCards.map((c) => c.id);

  return {
    map: createMockMap(),
    playerDeck: { id: 'player-deck', name: 'Player Deck', cardIds, castleType: 'Wizard Tower' },
    aiDeck: { id: 'ai-deck', name: 'AI Deck', cardIds, castleType: "Knight's Cathedral" },
    allCards,
    playerCastleType: createMockCastleType('Wizard Tower'),
    aiCastleType: createMockCastleType("Knight's Cathedral", {
      startingHealth: 1200,
      startingResources: { Gold: 10, Stone: 5 },
    }),
    ...overrides,
  };
}

describe('initializeGameSession', () => {
  describe('board initialization', () => {
    it('creates hex board from map definition', () => {
      const config = createMockConfig();
      const state = initializeGameSession(config);

      expect(state.board.mapId).toBe('test-map');
      expect(state.board.size).toBe(15);
      expect(state.board.cells.size).toBe(225); // 15x15
    });

    it('derives cell resource from terrain using TERRAIN_TO_RESOURCE', () => {
      const map: MapDefinition = {
        id: 'terrain-test',
        name: 'Terrain Test',
        size: 15,
        cells: [
          { coord: { q: 0, r: 0 }, terrain: 'grass' },
          { coord: { q: 1, r: 0 }, terrain: 'food' },
          { coord: { q: 2, r: 0 }, terrain: 'trees' },
          { coord: { q: 3, r: 0 }, terrain: 'stone' },
          { coord: { q: -1, r: 0 }, terrain: 'iron' },
          { coord: { q: -2, r: 0 }, terrain: 'gold-vein' },
          { coord: { q: -3, r: 0 }, terrain: 'mana-crystal' },
          // Include castle cells so initialization doesn't break
          { coord: { q: 0, r: 6 }, terrain: 'grass' },
          { coord: { q: 0, r: -6 }, terrain: 'grass' },
        ],
      };
      const config = createMockConfig({ map });
      const state = initializeGameSession(config);

      expect(state.board.cells.get('0,0')?.resource).toBeNull();
      expect(state.board.cells.get('1,0')?.resource).toBe('Food');
      expect(state.board.cells.get('2,0')?.resource).toBe('Wood');
      expect(state.board.cells.get('3,0')?.resource).toBe('Stone');
      expect(state.board.cells.get('-1,0')?.resource).toBe('Metal');
      expect(state.board.cells.get('-2,0')?.resource).toBe('Gold');
      expect(state.board.cells.get('-3,0')?.resource).toBe('Mana');
    });

    it('uses coordToKey format for cell map keys', () => {
      const config = createMockConfig();
      const state = initializeGameSession(config);

      expect(state.board.cells.has('0,0')).toBe(true);
      expect(state.board.cells.has('3,3')).toBe(true);
    });
  });

  describe('territory splitting', () => {
    it('assigns cells with r > 0 as player territory', () => {
      const config = createMockConfig();
      const state = initializeGameSession(config);

      // r=1,2,3 should be player territory
      expect(state.board.playerTerritory.has('0,1')).toBe(true);
      expect(state.board.playerTerritory.has('0,2')).toBe(true);
      expect(state.board.playerTerritory.has('0,3')).toBe(true);
    });

    it('assigns cells with r < 0 as AI territory', () => {
      const config = createMockConfig();
      const state = initializeGameSession(config);

      // r=-1,-2,-3 should be AI territory
      expect(state.board.aiTerritory.has('0,-1')).toBe(true);
      expect(state.board.aiTerritory.has('0,-2')).toBe(true);
      expect(state.board.aiTerritory.has('0,-3')).toBe(true);
    });

    it('r=0 row is neutral (not in either territory)', () => {
      const config = createMockConfig();
      const state = initializeGameSession(config);

      // r=0 should be neutral
      expect(state.board.playerTerritory.has('0,0')).toBe(false);
      expect(state.board.aiTerritory.has('0,0')).toBe(false);
    });
  });

  describe('player state initialization', () => {
    it('initializes player resources from castle type starting resources', () => {
      const config = createMockConfig();
      const state = initializeGameSession(config);

      // Wizard Tower: Gold 11, Mana 6, others 0
      expect(state.players.player.resources.Gold).toBe(11);
      expect(state.players.player.resources.Mana).toBe(6);
      expect(state.players.player.resources.Food).toBe(0);
      expect(state.players.player.resources.Wood).toBe(0);
      expect(state.players.player.resources.Stone).toBe(0);
      expect(state.players.player.resources.Metal).toBe(0);
    });

    it('initializes AI resources from AI castle type starting resources', () => {
      const config = createMockConfig();
      const state = initializeGameSession(config);

      // Knight's Cathedral: Gold 10, Stone 5, others 0
      expect(state.players.ai.resources.Gold).toBe(10);
      expect(state.players.ai.resources.Stone).toBe(5);
      expect(state.players.ai.resources.Food).toBe(0);
      expect(state.players.ai.resources.Wood).toBe(0);
      expect(state.players.ai.resources.Metal).toBe(0);
      expect(state.players.ai.resources.Mana).toBe(0);
    });

    it('sets castle health from castle type', () => {
      const config = createMockConfig();
      const state = initializeGameSession(config);

      expect(state.players.player.castle.health).toBe(800);
      expect(state.players.player.castle.maxHealth).toBe(800);
      expect(state.players.ai.castle.health).toBe(1200);
      expect(state.players.ai.castle.maxHealth).toBe(1200);
    });

    it('sets castle type name on castle entity', () => {
      const config = createMockConfig();
      const state = initializeGameSession(config);

      expect(state.players.player.castle.castleType).toBe('Wizard Tower');
      expect(state.players.ai.castle.castleType).toBe("Knight's Cathedral");
    });

    it('sets passiveProductionActive to true', () => {
      const config = createMockConfig();
      const state = initializeGameSession(config);

      expect(state.players.player.passiveProductionActive).toBe(true);
      expect(state.players.ai.passiveProductionActive).toBe(true);
    });
  });

  describe('castle auto-placement', () => {
    it('auto-places player castle at (q=0, r=6)', () => {
      const config = createMockConfig();
      const state = initializeGameSession(config);

      expect(state.players.player.castle.position).toEqual({ q: 0, r: 6 });
    });

    it('auto-places AI castle at (q=0, r=-6)', () => {
      const config = createMockConfig();
      const state = initializeGameSession(config);

      expect(state.players.ai.castle.position).toEqual({ q: 0, r: -6 });
    });

    it('marks player castle cell as occupied', () => {
      const config = createMockConfig();
      const state = initializeGameSession(config);

      const cell = state.board.cells.get('0,6');
      expect(cell?.entityId).toBe('player-castle');
    });

    it('marks AI castle cell as occupied', () => {
      const config = createMockConfig();
      const state = initializeGameSession(config);

      const cell = state.board.cells.get('0,-6');
      expect(cell?.entityId).toBe('ai-castle');
    });
  });

  describe('deck and hand initialization', () => {
    it('draws up to 5 cards into initial hand', () => {
      const config = createMockConfig();
      const state = initializeGameSession(config);

      expect(state.players.player.hand).toHaveLength(5);
      expect(state.players.ai.hand).toHaveLength(5);
    });

    it('remaining cards stay in deck', () => {
      const config = createMockConfig();
      const state = initializeGameSession(config);

      // 10 cards total, 5 drawn => 5 remain
      expect(state.players.player.deck).toHaveLength(5);
      expect(state.players.ai.deck).toHaveLength(5);
    });

    it('draws fewer than 5 if deck has fewer cards', () => {
      const allCards = [createMockCard('c1'), createMockCard('c2'), createMockCard('c3')];
      const config = createMockConfig({
        allCards,
        playerDeck: { id: 'pd', name: 'P', cardIds: ['c1', 'c2', 'c3'], castleType: 'Wizard Tower' },
      });
      const state = initializeGameSession(config);

      expect(state.players.player.hand).toHaveLength(3);
      expect(state.players.player.deck).toHaveLength(0);
    });

    it('resolves card IDs to full CardDefinition objects', () => {
      const config = createMockConfig();
      const state = initializeGameSession(config);

      // All hand cards should have full CardDefinition properties
      for (const card of state.players.player.hand) {
        expect(card).toHaveProperty('id');
        expect(card).toHaveProperty('name');
        expect(card).toHaveProperty('type');
        expect(card).toHaveProperty('costType');
        expect(card).toHaveProperty('costAmount');
      }
    });

    it('skips unresolvable card IDs silently', () => {
      const allCards = [createMockCard('c1')];
      const config = createMockConfig({
        allCards,
        playerDeck: { id: 'pd', name: 'P', cardIds: ['c1', 'nonexistent'], castleType: 'Wizard Tower' },
      });
      const state = initializeGameSession(config);

      // Only c1 is resolvable, so hand + deck = 1 card total
      expect(state.players.player.hand.length + state.players.player.deck.length).toBe(1);
    });
  });

  describe('game status', () => {
    it('initializes with waiting-for-first-card status', () => {
      const config = createMockConfig();
      const state = initializeGameSession(config);

      expect(state.status).toBe('waiting-for-first-card');
    });

    it('initializes with empty buildings and units', () => {
      const config = createMockConfig();
      const state = initializeGameSession(config);

      expect(state.buildings).toHaveLength(0);
      expect(state.units).toHaveLength(0);
    });

    it('initializes tick count and elapsed time at 0', () => {
      const config = createMockConfig();
      const state = initializeGameSession(config);

      expect(state.tickCount).toBe(0);
      expect(state.elapsedTime).toBe(0);
    });

    it('initializes winner as null', () => {
      const config = createMockConfig();
      const state = initializeGameSession(config);

      expect(state.winner).toBeNull();
    });

    it('initializes matchStatistics with zeroed counters for both player and ai', () => {
      const config = createMockConfig();
      const state = initializeGameSession(config);

      expect(state.matchStatistics).toEqual({
        player: { buildingsProduced: 0, unitsProduced: 0, totalDamageDealt: 0 },
        ai: { buildingsProduced: 0, unitsProduced: 0, totalDamageDealt: 0 },
      });
    });
  });
});
