import { GameState, Unit, PlayerId } from '../core/types';
import { hexDistance } from '../core/hex-utils';

/**
 * GameSystem interface for the movement system.
 */
interface GameSystem {
  update(state: GameState, tickDelta: number): GameState;
}

/**
 * MovementSystem advances unit positions along calculated paths at movement speed.
 *
 * For each unit in 'moving' state:
 * - Advances movementProgress by (movementSpeed * tickDelta) hex cells per tick
 * - When movementProgress >= 1.0, moves unit to next cell in path
 * - Transitions to 'idle' when path is exhausted
 * - Transitions to 'attacking' when adjacent to an enemy entity
 *
 * Validates: Requirements 8.2, 8.3
 */
export class MovementSystem implements GameSystem {
  update(state: GameState, tickDelta: number): GameState {
    const updatedUnits = state.units.map((unit) => {
      if (unit.state !== 'moving') {
        return unit;
      }

      // Units with empty path but 'moving' state should transition to 'idle'
      if (unit.path.length === 0) {
        return { ...unit, state: 'idle' as const, movementProgress: 0 };
      }

      // Advance movement
      let currentUnit: Unit = { ...unit, path: [...unit.path] };
      currentUnit.movementProgress += currentUnit.movementSpeed * tickDelta;

      // While we have enough progress to move to the next cell
      while (currentUnit.movementProgress >= 1.0 && currentUnit.path.length > 0) {
        // Move to next cell in path
        const nextCell = currentUnit.path.shift()!;
        currentUnit = {
          ...currentUnit,
          position: nextCell,
          path: currentUnit.path,
        };
        currentUnit.movementProgress -= 1.0;

        // If path is now empty, transition to 'idle'
        if (currentUnit.path.length === 0) {
          currentUnit = {
            ...currentUnit,
            state: 'idle' as const,
            movementProgress: 0,
          };
          break;
        }
      }

      // After movement, check if unit is now adjacent to an enemy
      if (this.isAdjacentToEnemy(currentUnit, state)) {
        currentUnit = {
          ...currentUnit,
          state: 'attacking' as const,
          movementProgress: 0,
        };
      }

      return currentUnit;
    });

    return { ...state, units: updatedUnits };
  }

  /**
   * Check if a unit is adjacent (hex distance == 1) to any enemy entity.
   * Enemies include: enemy units, enemy buildings, and enemy castle.
   */
  private isAdjacentToEnemy(unit: Unit, state: GameState): boolean {
    const enemyPlayerId: PlayerId = unit.owner === 'player' ? 'ai' : 'player';

    // Check enemy units
    for (const enemyUnit of state.units) {
      if (enemyUnit.owner === enemyPlayerId && enemyUnit.id !== unit.id) {
        if (hexDistance(unit.position, enemyUnit.position) === 1) {
          return true;
        }
      }
    }

    // Check enemy buildings
    for (const building of state.buildings) {
      if (building.owner === enemyPlayerId) {
        if (hexDistance(unit.position, building.position) === 1) {
          return true;
        }
      }
    }

    // Check enemy castle
    const enemyCastle = state.players[enemyPlayerId]?.castle;
    if (enemyCastle && enemyCastle.health > 0) {
      if (hexDistance(unit.position, enemyCastle.position) === 1) {
        return true;
      }
    }

    return false;
  }
}
