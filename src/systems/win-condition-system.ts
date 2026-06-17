import { GameState } from '../core/types';

/**
 * WinConditionSystem checks castle health each tick and ends the game
 * when one or both castles are destroyed.
 *
 * Validates: Requirements 10.2, 10.5, 10.6
 */
export class WinConditionSystem {
  update(state: GameState, _tickDelta: number): GameState {
    // Only check when game is active
    if (state.status !== 'active') {
      return state;
    }

    const playerCastleHealth = state.players.player.castle.health;
    const aiCastleHealth = state.players.ai.castle.health;

    const playerDestroyed = playerCastleHealth <= 0;
    const aiDestroyed = aiCastleHealth <= 0;

    // Both castles destroyed in the same tick: draw (Requirement 10.6)
    if (playerDestroyed && aiDestroyed) {
      return {
        ...state,
        status: 'ended',
        winner: 'draw',
      };
    }

    // Player castle destroyed: AI wins (Requirement 10.2)
    if (playerDestroyed) {
      return {
        ...state,
        status: 'ended',
        winner: 'ai',
      };
    }

    // AI castle destroyed: Player wins (Requirement 10.2)
    if (aiDestroyed) {
      return {
        ...state,
        status: 'ended',
        winner: 'player',
      };
    }

    // Neither castle destroyed, game continues
    return state;
  }
}
