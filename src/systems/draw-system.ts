import { GameState, PlayerId } from '../core/types';
import { MAX_HAND_SIZE } from '../core/constants';

/**
 * DrawSystem advances draw timers for each player and draws cards
 * from the deck into the hand when the timer fires.
 *
 * Validates: Requirements 5.7, 5.8, 5.9
 */
export class DrawSystem {
  update(state: GameState, tickDelta: number): GameState {
    if (state.status !== 'active') {
      return state;
    }

    for (const playerId of ['player', 'ai'] as PlayerId[]) {
      const playerState = state.players[playerId];
      const drawRate = playerState.castleType.drawRate;

      // Advance draw timer
      playerState.drawTimer += tickDelta;

      // Check if draw timer has reached the draw rate threshold
      while (playerState.drawTimer >= drawRate) {
        // Reset timer preserving overflow
        playerState.drawTimer -= drawRate;

        // Draw a card if hand is not full and deck has cards
        if (playerState.hand.length < MAX_HAND_SIZE && playerState.deck.length > 0) {
          const card = playerState.deck.shift()!;
          playerState.hand.push(card);
        }
        // Otherwise skip the draw (requirement 5.8, 5.9)
      }
    }

    return state;
  }
}
