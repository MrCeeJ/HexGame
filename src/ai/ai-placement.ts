import {
  GameState,
  CardDefinition,
  PlayerId,
  HexCoord,
  ResourceType,
} from '../core/types';
import { hexesWithinRadius, hexDistance, coordToKey } from '../core/hex-utils';
import { TERRAIN_TO_RESOURCE } from '../core/constants';
import { isTerrainValidForCard } from '../core/terrain-validation';

/**
 * Determines if the AI castle health is below the emergency threshold (30%).
 * Validates: Requirement 11.6
 */
function isEmergencyMode(state: GameState): boolean {
  const aiPlayer = state.players.ai;
  return aiPlayer.castle.health < aiPlayer.castle.maxHealth * 0.3;
}

/**
 * Returns the set of coord keys that are occupied by buildings, castles, or units.
 */
function getOccupiedCells(state: GameState): Set<string> {
  const occupied = new Set<string>();

  // Buildings occupy cells
  for (const building of state.buildings) {
    for (const cell of building.occupiedCells) {
      occupied.add(coordToKey(cell));
    }
    occupied.add(coordToKey(building.position));
  }

  // Castles occupy cells
  for (const player of Object.values(state.players)) {
    occupied.add(coordToKey(player.castle.position));
  }

  return occupied;
}

/**
 * Counts the number of harvestable resource nodes within a given radius of a cell
 * that match any of the card's harvest entry resource types.
 */
function countMatchingResources(
  state: GameState,
  center: HexCoord,
  harvestRadius: number,
  targetResourceTypes: ResourceType[]
): number {
  const cellsInRange = hexesWithinRadius(center, harvestRadius);
  let count = 0;

  for (const coord of cellsInRange) {
    const key = coordToKey(coord);
    const cell = state.board.cells.get(key);
    if (!cell) continue;

    const cellResource = TERRAIN_TO_RESOURCE[cell.terrain];
    if (cellResource && targetResourceTypes.includes(cellResource)) {
      count++;
    }
  }

  return count;
}

/**
 * Finds the best placement cell for a resource building.
 * Selects cells in AI territory that have at least 2 harvestable resource nodes
 * within the card's harvestRadius matching the card's harvest entries resource types.
 * Picks the cell with the most matching resources.
 *
 * Validates: Requirement 11.5
 */
function findResourceBuildingPlacement(
  state: GameState,
  card: CardDefinition,
  occupiedCells: Set<string>
): HexCoord | null {
  const targetResourceTypes = card.harvestEntries.map((e) => e.resourceType);
  const harvestRadius = card.harvestRadius;

  let bestCell: HexCoord | null = null;
  let bestCount = 0;

  for (const key of state.board.aiTerritory) {
    if (occupiedCells.has(key)) continue;

    const cell = state.board.cells.get(key);
    if (!cell) continue;
    if (!isTerrainValidForCard(cell.terrain, card)) continue;

    const matchCount = countMatchingResources(
      state,
      cell.coord,
      harvestRadius,
      targetResourceTypes
    );

    // Must have at least 2 harvestable resource nodes
    if (matchCount >= 2 && matchCount > bestCount) {
      bestCount = matchCount;
      bestCell = cell.coord;
    }
  }

  return bestCell;
}

/**
 * Finds the best placement cell for a unit-producing building.
 * In normal mode: selects cells closest to enemy entities (front line).
 * In emergency mode: selects cells within 2 hex of the AI castle.
 *
 * Validates: Requirements 11.1, 11.6
 */
function findUnitBuildingPlacement(
  state: GameState,
  card: CardDefinition,
  occupiedCells: Set<string>
): HexCoord | null {
  const aiCastlePos = state.players.ai.castle.position;
  const emergency = isEmergencyMode(state);

  // Collect enemy entity positions for distance calculations
  const enemyPositions: HexCoord[] = [];
  for (const building of state.buildings) {
    if (building.owner === 'player') {
      enemyPositions.push(building.position);
    }
  }
  for (const unit of state.units) {
    if (unit.owner === 'player') {
      enemyPositions.push(unit.position);
    }
  }
  enemyPositions.push(state.players.player.castle.position);

  let bestCell: HexCoord | null = null;
  let bestScore = Infinity;

  for (const key of state.board.aiTerritory) {
    if (occupiedCells.has(key)) continue;

    const cell = state.board.cells.get(key);
    if (!cell) continue;
    if (!isTerrainValidForCard(cell.terrain, card)) continue;

    if (emergency) {
      // In emergency mode, only consider cells within 2 hex of AI castle
      const distToCastle = hexDistance(cell.coord, aiCastlePos);
      if (distToCastle > 2) continue;

      // Among valid cells, prefer those closest to enemies
      let minEnemyDist = Infinity;
      for (const enemyPos of enemyPositions) {
        const dist = hexDistance(cell.coord, enemyPos);
        if (dist < minEnemyDist) minEnemyDist = dist;
      }

      if (minEnemyDist < bestScore) {
        bestScore = minEnemyDist;
        bestCell = cell.coord;
      }
    } else {
      // Normal mode: find cells closest to enemy entities (front line)
      let minEnemyDist = Infinity;
      for (const enemyPos of enemyPositions) {
        const dist = hexDistance(cell.coord, enemyPos);
        if (dist < minEnemyDist) minEnemyDist = dist;
      }

      if (minEnemyDist < bestScore) {
        bestScore = minEnemyDist;
        bestCell = cell.coord;
      }
    }
  }

  return bestCell;
}

/**
 * Selects the best hex cell for the AI to place a building defined by the given card.
 *
 * For resource buildings: finds cells in AI territory with at least 2 harvestable
 * resource nodes within the card's harvestRadius. Picks the cell with the most
 * matching resources.
 *
 * For unit-producing buildings: finds cells closest to enemy entities (front line).
 * In emergency mode (castle health < 30%), finds cells within 2 hex of the AI castle.
 *
 * Excludes occupied cells and cells in enemy territory.
 * Returns null if no valid placement is found.
 *
 * Validates: Requirements 11.1, 11.5
 */
export function findBestPlacementCell(
  state: GameState,
  card: CardDefinition,
  playerId: PlayerId
): HexCoord | null {
  const occupiedCells = getOccupiedCells(state);

  if (card.type === 'building') {
    return findResourceBuildingPlacement(state, card, occupiedCells);
  } else if (card.type === 'unit-producing') {
    return findUnitBuildingPlacement(state, card, occupiedCells);
  }

  return null;
}
