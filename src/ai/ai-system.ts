import { GameState, CardDefinition, HexCoord } from '../core/types';
import { GameSystem } from '../core/game-loop';
import { playCard } from '../core/card-play';
import { hexDistance } from '../core/hex-utils';

/**
 * Priority levels for card selection strategy.
 */
type CardPriority = 'resource' | 'unit-producing';

/**
 * AISystem implements the GameSystem interface to manage AI opponent decisions.
 *
 * Decision logic:
 * - Timer: randomized 3-5 second interval between decisions
 * - Strategy threshold: prioritize resource buildings when resources < 50% of most expensive card cost
 * - Transition to unit-producing buildings when resources >= 50%
 * - Emergency mode: when castle health < 30%, prioritize unit-producing buildings near castle (within 2 cells)
 *
 * The AI uses the same playCard function as the player — no special access to
 * player hand, deck, or any hidden information.
 *
 * Validates: Requirements 11.1, 11.2, 11.3, 11.4, 11.6, 11.7
 */
export class AISystem implements GameSystem {
  private decisionTimer: number;
  private decisionInterval: number;

  constructor() {
    this.decisionTimer = 0;
    this.decisionInterval = this.randomizeInterval();
  }

  /**
   * Called each simulation tick. Accumulates time and triggers a decision
   * when the decision interval has elapsed.
   */
  update(state: GameState, tickDelta: number): GameState {
    // Only act during active game state
    if (state.status !== 'active') {
      return state;
    }

    const aiState = state.players.ai;

    // Don't act if castle is destroyed
    if (aiState.castle.health <= 0) {
      return state;
    }

    // Accumulate decision timer
    this.decisionTimer += tickDelta;

    // Check if it's time to make a decision
    if (this.decisionTimer < this.decisionInterval) {
      return state;
    }

    // Reset timer with a new randomized interval
    this.decisionTimer = 0;
    this.decisionInterval = this.randomizeInterval();

    // No cards in hand — nothing to do
    if (aiState.hand.length === 0) {
      return state;
    }

    // Determine strategy priority
    const priority = this.determineStrategy(state);

    // Select the best card to play based on priority
    const selectedCard = this.selectCard(state, priority);

    if (!selectedCard) {
      return state;
    }

    // Find a target cell for placement (delegates to placement logic)
    const targetCell = this.selectTargetCell(state, selectedCard);

    if (!targetCell) {
      return state;
    }

    // Attempt to play the card using the same playCard function as the player
    const result = playCard(state, 'ai', selectedCard, targetCell);

    if (result.success) {
      return result.state;
    }

    // If play failed, just return unchanged state — AI will try again next interval
    return state;
  }

  /**
   * Generates a random decision interval between 3 and 5 seconds.
   */
  private randomizeInterval(): number {
    return 3 + Math.random() * 2;
  }

  /**
   * Determines the AI strategy priority based on current resources and castle health.
   *
   * - Emergency: castle health < 30% → prioritize unit-producing buildings
   * - Resource phase: resources < 50% of most expensive card → prioritize resource buildings
   * - Attack phase: resources >= 50% → prioritize unit-producing buildings
   */
  private determineStrategy(state: GameState): CardPriority {
    const aiState = state.players.ai;
    const castle = aiState.castle;

    // Emergency mode: castle health below 30%
    if (castle.health < castle.maxHealth * 0.3) {
      return 'unit-producing';
    }

    // Find the most expensive card in the AI's hand
    const mostExpensiveCard = this.getMostExpensiveCard(aiState.hand);

    if (!mostExpensiveCard) {
      return 'resource';
    }

    // Calculate strategy threshold: 50% of the most expensive card's cost
    const threshold = mostExpensiveCard.costAmount * 0.5;

    // Check if AI has enough resources of that card's cost type
    const currentResources = aiState.resources[mostExpensiveCard.costType];

    if (currentResources < threshold) {
      return 'resource';
    }

    return 'unit-producing';
  }

  /**
   * Finds the most expensive card in the given hand by costAmount.
   */
  private getMostExpensiveCard(hand: CardDefinition[]): CardDefinition | null {
    if (hand.length === 0) return null;

    let mostExpensive = hand[0];
    for (let i = 1; i < hand.length; i++) {
      if (hand[i].costAmount > mostExpensive.costAmount) {
        mostExpensive = hand[i];
      }
    }
    return mostExpensive;
  }

  /**
   * Selects the best card to play from the AI's hand based on priority.
   * Tries to pick the highest-cost affordable card matching the priority type.
   * Falls back to any affordable card if no matching type is available.
   */
  private selectCard(state: GameState, priority: CardPriority): CardDefinition | null {
    const aiState = state.players.ai;
    const hand = aiState.hand;

    // Filter cards the AI can afford
    const affordableCards = hand.filter(
      (card) => aiState.resources[card.costType] >= card.costAmount
    );

    if (affordableCards.length === 0) {
      return null;
    }

    // Map priority to card type
    const targetType = priority === 'resource' ? 'building' : 'unit-producing';

    // Filter by priority type
    const priorityCards = affordableCards.filter((card) => card.type === targetType);

    // Sort by cost descending — play the most expensive affordable card
    const sortedCards = priorityCards.length > 0 ? priorityCards : affordableCards;
    sortedCards.sort((a, b) => b.costAmount - a.costAmount);

    return sortedCards[0];
  }

  /**
   * Selects a target cell for placement.
   *
   * - In emergency mode (castle health < 30%), prioritize cells within 2 hexes of castle
   * - For resource buildings, prefer cells with harvestable nodes (delegated to task 7.2)
   * - For unit-producing buildings, prefer cells near enemy territory
   *
   * This is a basic implementation that finds any valid unoccupied cell in AI territory.
   * Enhanced placement intelligence is implemented in task 7.2.
   */
  private selectTargetCell(state: GameState, card: CardDefinition): HexCoord | null {
    const aiState = state.players.ai;
    const castle = aiState.castle;
    const isEmergency = castle.health < castle.maxHealth * 0.3;

    // Collect all valid placement cells (AI territory or neutral, unoccupied)
    const validCells: HexCoord[] = [];

    for (const [key, cell] of state.board.cells) {
      // Must not be occupied
      if (cell.entityId !== null) continue;

      // Must not be in player territory
      if (state.board.playerTerritory.has(key)) continue;

      validCells.push(cell.coord);
    }

    if (validCells.length === 0) {
      return null;
    }

    // Emergency mode: filter to cells within 2 hexes of castle
    if (isEmergency) {
      const emergencyCells = validCells.filter(
        (coord) => hexDistance(coord, castle.position) <= 2
      );

      if (emergencyCells.length > 0) {
        return emergencyCells[Math.floor(Math.random() * emergencyCells.length)];
      }
      // If no emergency cells available, fall through to normal placement
    }

    // Default: pick a random valid cell from AI territory or neutral
    // Priority given to AI territory cells
    const aiTerritoryCells = validCells.filter((coord) =>
      state.board.aiTerritory.has(`${coord.q},${coord.r}`)
    );

    const candidateCells = aiTerritoryCells.length > 0 ? aiTerritoryCells : validCells;
    return candidateCells[Math.floor(Math.random() * candidateCells.length)];
  }
}
