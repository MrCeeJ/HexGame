import {
  GameState,
  Building,
  Unit,
  PlayerId,
  HexCoord,
  Entity,
} from '../core/types';
import { hexNeighbors, hexDistance, coordToKey } from '../core/hex-utils';

/**
 * BuildingSystem advances spawn timers for unit-producing buildings
 * and spawns units on adjacent unoccupied cells closest to the nearest enemy.
 *
 * Validates: Requirements 7.1, 7.2, 7.4
 */
export class BuildingSystem {
  update(state: GameState, tickDelta: number): GameState {
    const newUnits: Unit[] = [];

    for (const building of state.buildings) {
      // Skip dead buildings or resource-only buildings
      if (building.health <= 0) continue;
      if (building.type !== 'unit-producing') continue;
      if (building.spawnRate <= 0) continue;

      // Advance spawn timer
      building.spawnTimer += tickDelta;

      // Check if spawn threshold reached
      if (building.spawnTimer >= building.spawnRate) {
        const spawnCell = this.findSpawnCell(state, building);

        if (spawnCell) {
          // Reset timer preserving overflow
          building.spawnTimer -= building.spawnRate;

          const unit = this.createUnit(state, building, spawnCell);
          newUnits.push(unit);

          // Increment unitsProduced statistic for the building owner
          state.matchStatistics[building.owner].unitsProduced += 1;

          // Mark the cell as occupied by the new unit
          const cellKey = coordToKey(spawnCell);
          const cell = state.board.cells.get(cellKey);
          if (cell) {
            cell.entityId = unit.id;
          }
        }
        // If no spawn cell available, don't reset timer (defer spawn)
      }
    }

    // Add newly spawned units to state
    if (newUnits.length > 0) {
      state.units = [...state.units, ...newUnits];
    }

    return state;
  }

  /**
   * Finds the best adjacent unoccupied cell for spawning a unit.
   * Picks the neighbor closest to the nearest enemy entity.
   */
  private findSpawnCell(state: GameState, building: Building): HexCoord | null {
    // Get all cells occupied by this building (handles Large multi-cell buildings)
    const buildingCells = building.occupiedCells.length > 0
      ? building.occupiedCells
      : [building.position];

    // Collect all neighbor cells from all occupied cells of the building
    const neighborSet = new Map<string, HexCoord>();
    for (const cell of buildingCells) {
      for (const neighbor of hexNeighbors(cell)) {
        const key = coordToKey(neighbor);
        // Don't include cells that are part of the building itself
        const isBuildingCell = buildingCells.some(
          (bc) => bc.q === neighbor.q && bc.r === neighbor.r
        );
        if (!isBuildingCell && !neighborSet.has(key)) {
          neighborSet.set(key, neighbor);
        }
      }
    }

    // Filter to only cells that exist on the board and are unoccupied
    const validCells: HexCoord[] = [];
    for (const [key, coord] of neighborSet) {
      const cell = state.board.cells.get(key);
      if (cell && cell.entityId === null) {
        validCells.push(coord);
      }
    }

    if (validCells.length === 0) return null;

    // Find the nearest enemy entity to the building
    const nearestEnemy = this.findNearestEnemy(state, building);

    if (!nearestEnemy) {
      // No enemies found, pick any valid cell
      return validCells[0];
    }

    // Pick the valid cell closest to the nearest enemy
    let bestCell = validCells[0];
    let bestDistance = hexDistance(bestCell, nearestEnemy.position);

    for (let i = 1; i < validCells.length; i++) {
      const dist = hexDistance(validCells[i], nearestEnemy.position);
      if (dist < bestDistance) {
        bestDistance = dist;
        bestCell = validCells[i];
      }
    }

    return bestCell;
  }

  /**
   * Finds the nearest enemy entity (building, unit, or castle) to the given building.
   */
  private findNearestEnemy(state: GameState, building: Building): Entity | null {
    const enemyId: PlayerId = building.owner === 'player' ? 'ai' : 'player';
    let nearest: Entity | null = null;
    let nearestDist = Infinity;

    // Check enemy castle
    const enemyCastle = state.players[enemyId].castle;
    if (enemyCastle.health > 0) {
      const dist = hexDistance(building.position, enemyCastle.position);
      if (dist < nearestDist) {
        nearestDist = dist;
        nearest = enemyCastle;
      }
    }

    // Check enemy buildings
    for (const b of state.buildings) {
      if (b.owner !== enemyId || b.health <= 0) continue;
      const dist = hexDistance(building.position, b.position);
      if (dist < nearestDist) {
        nearestDist = dist;
        nearest = b;
      }
    }

    // Check enemy units
    for (const u of state.units) {
      if (u.owner !== enemyId || u.health <= 0) continue;
      const dist = hexDistance(building.position, u.position);
      if (dist < nearestDist) {
        nearestDist = dist;
        nearest = u;
      }
    }

    return nearest;
  }

  /**
   * Creates a new Unit entity from a building spawn.
   */
  private createUnit(state: GameState, building: Building, position: HexCoord): Unit {
    const owner = building.owner;
    const playerState = state.players[owner];

    return {
      id: this.generateId(),
      owner,
      position,
      health: 100,
      maxHealth: 100,
      buildingId: building.id,
      attackDamage: 10,
      movementSpeed: 2,
      targetId: null,
      path: [],
      movementProgress: 0,
      state: 'idle',
      castleType: playerState.castleType.name,
      attributes: [...building.attributes],
    };
  }

  /**
   * Generates a unique ID for a new unit.
   */
  private generateId(): string {
    return `unit-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  }
}
