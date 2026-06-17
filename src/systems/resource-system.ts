import { GameState, Building, ResourceType, PlayerId } from '../core/types';
import { hexesWithinRadius, coordToKey } from '../core/hex-utils';
import { TERRAIN_TO_RESOURCE } from '../core/constants';

/**
 * ResourceSystem harvests resources from terrain cells within building radii
 * and applies castle passive production each tick.
 *
 * Validates: Requirements 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7
 */
export class ResourceSystem {
  update(state: GameState, tickDelta: number): GameState {
    // Step 1: Harvest resources from buildings
    state = this.harvestResources(state, tickDelta);

    // Step 2: Apply castle passive production
    state = this.applyPassiveProduction(state, tickDelta);

    // Step 3: Check for castle destruction and disable passive production
    state = this.checkCastleDestruction(state);

    return state;
  }

  /**
   * For each building, iterate its harvestEntries independently.
   * For each harvest entry, find matching terrain cells within radius,
   * then split proportionally when multiple buildings compete for the same cell/resource type.
   */
  private harvestResources(state: GameState, tickDelta: number): GameState {
    // Build a map of cell+resourceType -> list of buildings harvesting that combination
    // Key: "q,r|ResourceType", Value: array of { building, harvestRate }
    const cellResourceCompetitors = new Map<string, { owner: PlayerId; harvestRate: number }[]>();

    for (const building of state.buildings) {
      if (building.health <= 0) continue;

      const cellsInRadius = hexesWithinRadius(building.position, building.harvestRadius);

      for (const entry of building.harvestEntries) {
        for (const cellCoord of cellsInRadius) {
          const key = coordToKey(cellCoord);
          const cell = state.board.cells.get(key);
          if (!cell) continue;

          // Check if this cell's terrain yields the resource type this entry is harvesting
          const cellResource = TERRAIN_TO_RESOURCE[cell.terrain];
          if (cellResource !== entry.resourceType) continue;

          const competitorKey = `${key}|${entry.resourceType}`;
          if (!cellResourceCompetitors.has(competitorKey)) {
            cellResourceCompetitors.set(competitorKey, []);
          }
          cellResourceCompetitors.get(competitorKey)!.push({
            owner: building.owner,
            harvestRate: entry.harvestRate,
          });
        }
      }
    }

    // Now distribute resources: for each cell+resourceType, split proportionally
    // among all buildings competing for that cell
    for (const [competitorKey, competitors] of cellResourceCompetitors) {
      const resourceType = competitorKey.split('|')[1] as ResourceType;
      const totalCompetitors = competitors.length;

      for (const competitor of competitors) {
        const harvestAmount = (competitor.harvestRate * tickDelta) / totalCompetitors;
        state.players[competitor.owner].resources[resourceType] += harvestAmount;
      }
    }

    return state;
  }

  /**
   * Apply castle passive production for each player whose castle is still alive.
   * Adds passiveProduction rates * tickDelta to the player's resource pool.
   */
  private applyPassiveProduction(state: GameState, tickDelta: number): GameState {
    for (const playerId of ['player', 'ai'] as PlayerId[]) {
      const playerState = state.players[playerId];

      if (!playerState.passiveProductionActive) continue;

      const passiveProduction = playerState.castleType.passiveProduction;

      for (const [resourceType, rate] of Object.entries(passiveProduction)) {
        if (rate !== undefined && rate > 0) {
          playerState.resources[resourceType as ResourceType] += rate * tickDelta;
        }
      }
    }

    return state;
  }

  /**
   * Check if any castle has been destroyed (health <= 0) and disable passive production.
   */
  private checkCastleDestruction(state: GameState): GameState {
    for (const playerId of ['player', 'ai'] as PlayerId[]) {
      const playerState = state.players[playerId];

      if (playerState.passiveProductionActive && playerState.castle.health <= 0) {
        playerState.passiveProductionActive = false;
      }
    }

    return state;
  }
}
