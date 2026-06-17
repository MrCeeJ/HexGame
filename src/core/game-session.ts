import {
  CardDefinition,
  Castle,
  CastleTypeDefinition,
  DeckDefinition,
  GameState,
  HexBoard,
  HexCell,
  HexCoord,
  MapDefinition,
  PlayerId,
  PlayerState,
  ResourcePool,
  ResourceType,
} from './types';
import { TERRAIN_TO_RESOURCE } from './constants';
import { coordToKey } from './hex-utils';

/**
 * Configuration for initializing a new game session.
 */
export interface GameSessionConfig {
  map: MapDefinition;
  playerDeck: DeckDefinition;
  aiDeck: DeckDefinition;
  allCards: CardDefinition[];
  playerCastleType: CastleTypeDefinition;
  aiCastleType: CastleTypeDefinition;
}

/**
 * Creates a default empty resource pool with all types at zero.
 */
function createEmptyResourcePool(): ResourcePool {
  return {
    Food: 0,
    Wood: 0,
    Stone: 0,
    Metal: 0,
    Gold: 0,
    Mana: 0,
  };
}

/**
 * Initializes a resource pool from a castle type's starting resources.
 * Sets specified resource types to their starting values; all others remain at 0.
 *
 * Validates: Requirements 6.6
 */
function initializeResources(castleType: CastleTypeDefinition): ResourcePool {
  const pool = createEmptyResourcePool();
  if (castleType.startingResources) {
    for (const [key, value] of Object.entries(castleType.startingResources)) {
      if (value !== undefined) {
        pool[key as ResourceType] = value;
      }
    }
  }
  return pool;
}

/**
 * Fisher-Yates shuffle algorithm. Returns a new shuffled array.
 */
function shuffleArray<T>(array: T[]): T[] {
  const result = [...array];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/**
 * Resolves card IDs from a deck definition to full CardDefinition objects.
 * IDs not found in allCards are silently skipped.
 */
function resolveCardIds(cardIds: string[], allCards: CardDefinition[]): CardDefinition[] {
  const cardMap = new Map<string, CardDefinition>();
  for (const card of allCards) {
    cardMap.set(card.id, card);
  }
  const resolved: CardDefinition[] = [];
  for (const id of cardIds) {
    const card = cardMap.get(id);
    if (card) {
      resolved.push(card);
    }
  }
  return resolved;
}

/**
 * Initializes the HexBoard from a MapDefinition.
 * Populates cells with terrain and resource derived from TERRAIN_TO_RESOURCE.
 * Splits territory: cells with r > 0 are player territory,
 * cells with r < 0 are AI territory, r === 0 row is neutral.
 *
 * Validates: Requirements 14.4
 */
function initializeBoard(map: MapDefinition): HexBoard {
  const cells = new Map<string, HexCell>();
  const playerTerritory = new Set<string>();
  const aiTerritory = new Set<string>();

  for (const cellDef of map.cells) {
    const key = coordToKey(cellDef.coord);
    const resource = TERRAIN_TO_RESOURCE[cellDef.terrain];

    const cell: HexCell = {
      coord: cellDef.coord,
      terrain: cellDef.terrain,
      resource: resource,
      resourceAmount: resource !== null ? 100 : 0, // default resource amount for harvestable cells
      entityId: null,
    };
    cells.set(key, cell);

    // Territory assignment based on row (r > 0 = player, r < 0 = AI, r === 0 = neutral)
    if (cellDef.coord.r > 0) {
      playerTerritory.add(key);
    } else if (cellDef.coord.r < 0) {
      aiTerritory.add(key);
    }
    // r === 0 is neutral (not added to either set)
  }

  return {
    mapId: map.id,
    size: map.size,
    cells,
    playerTerritory,
    aiTerritory,
  };
}

/**
 * Initializes a player state with deck, hand, resources, and a castle at the given position.
 *
 * Validates: Requirements 6.6, 10.1
 */
function initializePlayerState(
  playerId: PlayerId,
  deckDef: DeckDefinition,
  allCards: CardDefinition[],
  castleType: CastleTypeDefinition,
  castlePosition: HexCoord
): PlayerState {
  // Resolve and shuffle deck
  const resolvedCards = resolveCardIds(deckDef.cardIds, allCards);
  const shuffledDeck = shuffleArray(resolvedCards);

  // Draw initial hand (up to 5 cards)
  const handSize = Math.min(5, shuffledDeck.length);
  const hand = shuffledDeck.slice(0, handSize);
  const remainingDeck = shuffledDeck.slice(handSize);

  // Initialize resources from castle type starting resources
  const resources = initializeResources(castleType);

  // Create castle at the specified position
  const castle: Castle = {
    id: `${playerId}-castle`,
    owner: playerId,
    position: castlePosition,
    health: castleType.startingHealth,
    maxHealth: castleType.startingHealth,
    castleType: castleType.name,
  };

  return {
    id: playerId,
    resources,
    hand,
    deck: remainingDeck,
    castle,
    castleType,
    drawTimer: 0,
    passiveProductionActive: true,
  };
}

/**
 * Initializes a new game session.
 *
 * - Loads map and initializes hex board with terrain and territory
 * - Auto-places Player Castle at (q=0, r=6) and AI Castle at (q=0, r=-6)
 * - Marks both castle cells as occupied in the HexBoard
 * - Initializes player states with castle type starting resources
 * - Shuffles decks (Fisher-Yates) and resolves cardIds to CardDefinition objects
 * - Draws initial hand (up to 5 cards from deck)
 * - Sets game status to 'waiting-for-first-card'
 *
 * Validates: Requirements 6.6, 10.1, 11.1, 5.10, 14.4
 */
export function initializeGameSession(config: GameSessionConfig): GameState {
  const { map, playerDeck, aiDeck, allCards, playerCastleType, aiCastleType } = config;

  const board = initializeBoard(map);

  // Fixed castle positions
  const playerCastlePosition: HexCoord = { q: 0, r: 6 };
  const aiCastlePosition: HexCoord = { q: 0, r: -6 };

  const playerState = initializePlayerState('player', playerDeck, allCards, playerCastleType, playerCastlePosition);
  const aiState = initializePlayerState('ai', aiDeck, allCards, aiCastleType, aiCastlePosition);

  // Mark castle cells as occupied in the board
  const playerCastleKey = coordToKey(playerCastlePosition);
  const aiCastleKey = coordToKey(aiCastlePosition);

  const playerCell = board.cells.get(playerCastleKey);
  if (playerCell) {
    board.cells.set(playerCastleKey, { ...playerCell, entityId: playerState.castle.id });
  }

  const aiCell = board.cells.get(aiCastleKey);
  if (aiCell) {
    board.cells.set(aiCastleKey, { ...aiCell, entityId: aiState.castle.id });
  }

  return {
    board,
    players: {
      player: playerState,
      ai: aiState,
    },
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
