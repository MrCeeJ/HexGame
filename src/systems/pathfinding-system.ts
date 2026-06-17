import { GameState, HexCoord, Unit, Building, Castle, PlayerId, Entity } from '../core/types';
import { hexDistance, hexNeighbors, coordToKey } from '../core/hex-utils';

/**
 * GameSystem interface for the pathfinding system.
 */
interface GameSystem {
  update(state: GameState, tickDelta: number): GameState;
}

/**
 * A node in the A* open set.
 */
interface AStarNode {
  coord: HexCoord;
  g: number; // cost from start
  f: number; // g + heuristic
  parent: AStarNode | null;
}

/**
 * PathfindingSystem calculates and updates unit paths using A* on the hex grid.
 *
 * For each unit in 'moving' or 'idle' state:
 * 1. Determine the target enemy entity (nearest by hex distance, Buildings preferred over Units if equidistant)
 * 2. Fall back to enemy Castle if no other enemies found
 * 3. Run A* from unit position to a cell adjacent to the target
 * 4. If 1000+ nodes explored without finding path, set unit to 'idle'
 *
 * Validates: Requirements 8.1, 8.5
 */
export class PathfindingSystem implements GameSystem {
  private static readonly MAX_NODES = 1000;

  update(state: GameState, _tickDelta: number): GameState {
    const updatedUnits = state.units.map((unit) => {
      if (unit.state !== 'moving' && unit.state !== 'idle') {
        return unit;
      }

      const enemyPlayerId: PlayerId = unit.owner === 'player' ? 'ai' : 'player';
      const target = this.selectTarget(unit, enemyPlayerId, state);

      if (!target) {
        // No enemy target exists at all - stay idle
        return { ...unit, state: 'idle' as const, targetId: null, path: [] };
      }

      // Find a goal cell: an unoccupied cell adjacent to the target
      const goalCells = this.getAdjacentGoalCells(target, state, unit.position);

      if (goalCells.length === 0) {
        // No reachable adjacent cell to target
        return { ...unit, state: 'idle' as const, targetId: target.id, path: [] };
      }

      // Run A* to the closest goal cell
      const occupiedCells = this.buildOccupancySet(state, target.id);
      const path = this.astar(unit.position, goalCells, occupiedCells, state);

      if (path === null) {
        // Pathfinding aborted (1000+ nodes) or no path found
        return { ...unit, state: 'idle' as const, targetId: target.id, path: [] };
      }

      return {
        ...unit,
        state: 'moving' as const,
        targetId: target.id,
        path,
      };
    });

    return { ...state, units: updatedUnits };
  }

  /**
   * Select the target for a unit. Finds the nearest enemy entity by hex distance.
   * If multiple enemies are equidistant, prioritize Buildings over Units.
   * Falls back to enemy Castle if no other enemies have a path.
   */
  private selectTarget(
    unit: Unit,
    enemyPlayerId: PlayerId,
    state: GameState
  ): Entity | null {
    const enemyBuildings = state.buildings.filter((b) => b.owner === enemyPlayerId);
    const enemyUnits = state.units.filter((u) => u.owner === enemyPlayerId && u.id !== unit.id);
    const enemyCastle = state.players[enemyPlayerId]?.castle;

    // Collect all enemy entities with their distances
    const candidates: { entity: Entity; distance: number; priority: number }[] = [];

    // Buildings get priority 0 (highest)
    for (const building of enemyBuildings) {
      const dist = hexDistance(unit.position, building.position);
      candidates.push({ entity: building, distance: dist, priority: 0 });
    }

    // Units get priority 1 (lower)
    for (const enemyUnit of enemyUnits) {
      const dist = hexDistance(unit.position, enemyUnit.position);
      candidates.push({ entity: enemyUnit, distance: dist, priority: 1 });
    }

    // Sort: first by distance (ascending), then by priority (Buildings before Units)
    candidates.sort((a, b) => {
      if (a.distance !== b.distance) return a.distance - b.distance;
      return a.priority - b.priority;
    });

    // Return the nearest enemy entity, or fall back to castle
    if (candidates.length > 0) {
      return candidates[0].entity;
    }

    // Fall back to enemy castle (Requirement 8.5)
    if (enemyCastle && enemyCastle.health > 0) {
      return enemyCastle;
    }

    return null;
  }

  /**
   * Get valid adjacent cells around a target that the unit can move to.
   * Sorted by distance to the unit's current position (closest first).
   */
  private getAdjacentGoalCells(
    target: Entity,
    state: GameState,
    unitPosition: HexCoord
  ): HexCoord[] {
    const neighbors = hexNeighbors(target.position);
    const validGoals: HexCoord[] = [];

    for (const neighbor of neighbors) {
      const key = coordToKey(neighbor);
      const cell = state.board.cells.get(key);

      // Cell must exist on the board
      if (!cell) continue;

      // Cell must not be occupied by another entity (buildings/castles block)
      if (cell.entityId && cell.entityId !== target.id) continue;

      validGoals.push(neighbor);
    }

    // Sort goals by distance to unit (prefer closer goals)
    validGoals.sort((a, b) => hexDistance(unitPosition, a) - hexDistance(unitPosition, b));

    return validGoals;
  }

  /**
   * Build a set of occupied cell keys that are impassable.
   * Cells with buildings/castles are impassable unless they belong to the target.
   */
  private buildOccupancySet(state: GameState, targetId: string): Set<string> {
    const occupied = new Set<string>();

    // Mark cells occupied by buildings
    for (const building of state.buildings) {
      if (building.id === targetId) continue;
      for (const cell of building.occupiedCells) {
        occupied.add(coordToKey(cell));
      }
      occupied.add(coordToKey(building.position));
    }

    // Mark cells occupied by castles
    for (const playerId of ['player', 'ai'] as PlayerId[]) {
      const castle = state.players[playerId]?.castle;
      if (castle && castle.id !== targetId) {
        occupied.add(coordToKey(castle.position));
      }
    }

    return occupied;
  }

  /**
   * A* pathfinding on hex grid.
   * Returns the path (excluding the start position) or null if no path found / aborted.
   *
   * Aborts after exploring MAX_NODES (1000) nodes.
   */
  private astar(
    start: HexCoord,
    goals: HexCoord[],
    occupied: Set<string>,
    state: GameState
  ): HexCoord[] | null {
    if (goals.length === 0) return null;

    const goalSet = new Set(goals.map(coordToKey));

    // Use the closest goal for heuristic
    const primaryGoal = goals[0];

    const startKey = coordToKey(start);

    // Check if we're already at the goal
    if (goalSet.has(startKey)) {
      return [];
    }

    const openList: AStarNode[] = [];
    const closedSet = new Set<string>();
    const gScores = new Map<string, number>();

    const startNode: AStarNode = {
      coord: start,
      g: 0,
      f: hexDistance(start, primaryGoal),
      parent: null,
    };

    openList.push(startNode);
    gScores.set(startKey, 0);

    let nodesExplored = 0;

    while (openList.length > 0) {
      if (nodesExplored >= PathfindingSystem.MAX_NODES) {
        return null; // Abort: too many nodes explored
      }

      // Find node with lowest f score
      let lowestIndex = 0;
      for (let i = 1; i < openList.length; i++) {
        if (openList[i].f < openList[lowestIndex].f) {
          lowestIndex = i;
        }
      }

      const current = openList[lowestIndex];
      openList.splice(lowestIndex, 1);

      const currentKey = coordToKey(current.coord);

      if (closedSet.has(currentKey)) {
        continue;
      }

      closedSet.add(currentKey);
      nodesExplored++;

      // Check if we reached a goal
      if (goalSet.has(currentKey)) {
        return this.reconstructPath(current);
      }

      // Expand neighbors
      const neighbors = hexNeighbors(current.coord);

      for (const neighbor of neighbors) {
        const neighborKey = coordToKey(neighbor);

        // Skip if already explored
        if (closedSet.has(neighborKey)) continue;

        // Skip if occupied (impassable)
        if (occupied.has(neighborKey) && !goalSet.has(neighborKey)) continue;

        // Skip if not on the board
        if (!state.board.cells.has(neighborKey)) continue;

        const tentativeG = current.g + 1;

        const existingG = gScores.get(neighborKey);
        if (existingG !== undefined && tentativeG >= existingG) {
          continue;
        }

        gScores.set(neighborKey, tentativeG);

        const h = Math.min(...goals.map((g) => hexDistance(neighbor, g)));
        const neighborNode: AStarNode = {
          coord: neighbor,
          g: tentativeG,
          f: tentativeG + h,
          parent: current,
        };

        openList.push(neighborNode);
      }
    }

    return null; // No path found
  }

  /**
   * Reconstruct path from A* goal node back to start.
   * Returns the path excluding the start position.
   */
  private reconstructPath(node: AStarNode): HexCoord[] {
    const path: HexCoord[] = [];
    let current: AStarNode | null = node;

    while (current !== null && current.parent !== null) {
      path.unshift(current.coord);
      current = current.parent;
    }

    return path;
  }
}
