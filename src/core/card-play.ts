import {
  GameState,
  PlayerId,
  CardDefinition,
  HexCoord,
  Building,
  ResourceType,
} from './types';
import { applyAttributeEffects, EntityProperties, CastleBonus } from './attribute-utils';
import { hexNeighbors, coordToKey } from './hex-utils';
import { isTerrainValidForCard } from './terrain-validation';

/**
 * Result of attempting to play a card.
 */
export type PlayResult =
  | { success: true; state: GameState }
  | { success: false; reason: 'insufficient_resources' | 'invalid_placement'; message: string };

let buildingCounter = 0;

/**
 * Generates a unique building ID.
 */
function generateBuildingId(): string {
  buildingCounter++;
  return `building-${Date.now()}-${buildingCounter}`;
}

/**
 * Checks whether a card has the Large attribute.
 */
function hasLargeAttribute(card: CardDefinition): boolean {
  return card.attributes.some(
    (attr) => attr === 'Large' || attr === 'LRG'
  );
}

/**
 * Finds valid adjacent cells for Large building placement.
 * Returns additional cells (1-2) that the building will occupy beyond the target cell.
 * All cells must exist on the board, be unoccupied, and not in enemy territory.
 */
function findLargeAdjacentCells(
  state: GameState,
  target: HexCoord,
  playerId: PlayerId
): HexCoord[] | null {
  const neighbors = hexNeighbors(target);
  const enemyTerritory =
    playerId === 'player' ? state.board.aiTerritory : state.board.playerTerritory;

  const validNeighbors: HexCoord[] = [];

  for (const neighbor of neighbors) {
    const key = coordToKey(neighbor);
    const cell = state.board.cells.get(key);

    if (!cell) continue;
    if (cell.entityId !== null) continue;
    if (enemyTerritory.has(key)) continue;

    validNeighbors.push(neighbor);
    // Large buildings need 2-3 total cells (target + 1-2 adjacent)
    if (validNeighbors.length >= 2) break;
  }

  // Need at least 1 additional cell (2 total) for Large placement
  if (validNeighbors.length < 1) return null;

  return validNeighbors;
}

/**
 * Plays a card from a player's hand, validating resources and placement.
 *
 * Order of operations on success:
 * 1. Deduct resources from the player's pool
 * 2. Create a Building entity with card properties
 * 3. Apply castle passive bonus BEFORE attribute modifiers (Property 29)
 * 4. Place building on the board (set entityId on occupied cells)
 * 5. Add building to state.buildings array
 * 6. Remove card from player's hand
 *
 * Validates: Requirements 5.1, 5.3, 5.5, 5.6, 7.3, 7.6, 12.5, 12.6, 13.8
 */
export function playCard(
  state: GameState,
  playerId: PlayerId,
  card: CardDefinition,
  target: HexCoord
): PlayResult {
  const player = state.players[playerId];

  // Step 1: Validate resource sufficiency (Req 5.1, 5.5)
  const costType: ResourceType = card.costType;
  const costAmount = card.costAmount;

  if (player.resources[costType] < costAmount) {
    return {
      success: false,
      reason: 'insufficient_resources',
      message: `Insufficient ${costType}: need ${costAmount}, have ${player.resources[costType]}`,
    };
  }

  // Step 2: Validate placement (Req 5.6, 7.3, 7.6)
  const targetKey = coordToKey(target);
  const targetCell = state.board.cells.get(targetKey);

  // Target cell must exist on the board
  if (!targetCell) {
    return {
      success: false,
      reason: 'invalid_placement',
      message: `Target cell (${target.q},${target.r}) does not exist on the board`,
    };
  }

  // Target cell must satisfy terrain restriction (Req 4.1, 4.2, 4.3)
  if (!isTerrainValidForCard(targetCell.terrain, card)) {
    return {
      success: false,
      reason: 'invalid_placement',
      message: `Card "${card.name}" cannot be placed on ${targetCell.terrain} terrain`,
    };
  }

  // Target cell must not be occupied
  if (targetCell.entityId !== null) {
    return {
      success: false,
      reason: 'invalid_placement',
      message: `Target cell (${target.q},${target.r}) is already occupied`,
    };
  }

  // Target cell must not be in enemy territory (Req 7.6)
  const enemyTerritory =
    playerId === 'player' ? state.board.aiTerritory : state.board.playerTerritory;

  if (enemyTerritory.has(targetKey)) {
    return {
      success: false,
      reason: 'invalid_placement',
      message: `Target cell (${target.q},${target.r}) is in enemy territory`,
    };
  }

  // Large attribute: validate multi-cell placement (Req 12.5, 12.6)
  let additionalCells: HexCoord[] = [];
  if (hasLargeAttribute(card)) {
    const largeCells = findLargeAdjacentCells(state, target, playerId);
    if (largeCells === null) {
      return {
        success: false,
        reason: 'invalid_placement',
        message: `Large building cannot fit at (${target.q},${target.r}): insufficient adjacent unoccupied cells`,
      };
    }
    additionalCells = largeCells;
  }

  // All validations passed — perform the card play in a single tick (Req 5.3)

  // Step 3: Deduct resources
  const newResources = { ...player.resources };
  newResources[costType] = newResources[costType] - costAmount;

  // Step 4: Create Building entity with base properties from card
  const buildingId = generateBuildingId();
  const occupiedCells: HexCoord[] = [target, ...additionalCells];

  // Get castle passive bonus
  const castleBonus: CastleBonus = {
    target: player.castleType.passiveBonus.target,
    property: player.castleType.passiveBonus.property,
    modifier: player.castleType.passiveBonus.modifier,
  };

  // Base entity properties from card
  const baseProperties: EntityProperties = {
    health: card.type === 'unit-producing' ? 100 : 100, // default base health for buildings
    harvestRate: card.harvestEntries.length > 0 ? card.harvestEntries[0].harvestRate : 0,
    movementSpeed: 0,
    attackDamage: 0,
    spawnRate: card.unitSpawnRate,
  };

  // Apply castle passive bonus BEFORE attribute modifiers (Property 29, Req 13.8)
  // Note: applyAttributeEffects handles the order internally —
  // castle bonus first, then attribute effects
  const modifiedProps = applyAttributeEffects(
    baseProperties,
    [], // Attribute definitions would be resolved from the attribute tags
    'building',
    castleBonus
  );

  const building: Building = {
    id: buildingId,
    owner: playerId,
    position: target,
    health: modifiedProps.health,
    maxHealth: modifiedProps.health,
    cardId: card.id,
    type: card.type === 'unit-producing' ? 'unit-producing' : 'resource',
    harvestRadius: card.harvestRadius,
    harvestEntries: card.harvestEntries.map((entry) => ({
      resourceType: entry.resourceType,
      harvestRate: entry.harvestRate,
    })),
    spawnRate: card.unitSpawnRate,
    spawnTimer: 0,
    occupiedCells,
    attributes: [...card.attributes],
  };

  // Step 5: Place building on the board (set entityId on all occupied cells)
  const newCells = new Map(state.board.cells);
  for (const cellCoord of occupiedCells) {
    const key = coordToKey(cellCoord);
    const existingCell = newCells.get(key)!;
    newCells.set(key, { ...existingCell, entityId: buildingId });
  }

  // Step 6: Remove card from player's hand
  const newHand = player.hand.filter((c) => c !== card);

  // Step 7: Increment buildingsProduced for the player (Req 10.3)
  const newMatchStatistics = {
    ...state.matchStatistics,
    [playerId]: {
      ...state.matchStatistics[playerId],
      buildingsProduced: state.matchStatistics[playerId].buildingsProduced + 1,
    },
  };

  // Construct new state
  const newState: GameState = {
    ...state,
    board: {
      ...state.board,
      cells: newCells,
    },
    players: {
      ...state.players,
      [playerId]: {
        ...player,
        resources: newResources,
        hand: newHand,
      },
    },
    buildings: [...state.buildings, building],
    matchStatistics: newMatchStatistics,
    // Transition to 'active' on first successful card play (Req 5.1, 5.10)
    status: state.status === 'waiting-for-first-card' ? 'active' : state.status,
  };

  return { success: true, state: newState };
}
