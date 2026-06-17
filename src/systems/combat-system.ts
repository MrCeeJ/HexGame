import { GameState, Unit, Building, Entity, PlayerId } from '../core/types';
import { hexNeighbors } from '../core/hex-utils';

/**
 * CombatSystem handles all combat interactions between adjacent enemy entities.
 *
 * - Unit vs Unit: mutual simultaneous damage (Req 9.1)
 * - Unit vs Building: unit deals damage, building deals none (Req 9.2)
 * - Combat ticks at 0.5s intervals (Req 9.3)
 * - Destruction at zero health before next tick (Req 9.4)
 * - Units don't move while engaged (Req 9.5)
 * - Multiple attackers stack independently (Req 9.6)
 * - Target priority: adjacent units first, then buildings (Req 9.7)
 * - Re-engage immediately when target destroyed (Req 9.8)
 *
 * Validates: Requirements 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8
 */
export class CombatSystem {
  update(state: GameState, _tickDelta: number): GameState {
    if (state.status !== 'active') {
      return state;
    }

    // Phase 1: Transition units to attacking state if adjacent to enemies
    let units = state.units.map((unit) => this.updateUnitCombatState(unit, state));

    // Phase 2: Calculate damage (simultaneous - don't apply mid-calculation)
    const { damageMap, damageDealtByOwner } = this.calculateDamage(units, state);

    // Phase 3: Apply all damage simultaneously
    units = units.map((unit) => {
      const damage = damageMap.get(unit.id) ?? 0;
      if (damage > 0) {
        return { ...unit, health: unit.health - damage };
      }
      return unit;
    });

    let buildings = state.buildings.map((building) => {
      const damage = damageMap.get(building.id) ?? 0;
      if (damage > 0) {
        return { ...building, health: building.health - damage };
      }
      return building;
    });

    // Apply damage to castles
    let players = { ...state.players };
    const castleDamagePlayer = damageMap.get(players.player.castle.id) ?? 0;
    const castleDamageAi = damageMap.get(players.ai.castle.id) ?? 0;

    if (castleDamagePlayer > 0) {
      players = {
        ...players,
        player: {
          ...players.player,
          castle: {
            ...players.player.castle,
            health: players.player.castle.health - castleDamagePlayer,
          },
        },
      };
    }

    if (castleDamageAi > 0) {
      players = {
        ...players,
        ai: {
          ...players.ai,
          castle: {
            ...players.ai.castle,
            health: players.ai.castle.health - castleDamageAi,
          },
        },
      };
    }

    // Phase 4: Destroy entities at zero health (Req 9.4)
    const destroyedUnitIds = new Set<string>(
      units.filter((u) => u.health <= 0).map((u) => u.id)
    );
    const destroyedBuildingIds = new Set<string>(
      buildings.filter((b) => b.health <= 0).map((b) => b.id)
    );

    // Remove destroyed units
    units = units.filter((u) => u.health > 0);

    // Remove destroyed buildings and cancel spawns (set spawnTimer to 0)
    buildings = buildings.filter((b) => b.health > 0);

    // Phase 5: Re-engage units whose targets were destroyed (Req 9.8)
    units = units.map((unit) => {
      if (unit.state === 'attacking' && unit.targetId) {
        const targetDestroyed =
          destroyedUnitIds.has(unit.targetId) ||
          destroyedBuildingIds.has(unit.targetId);

        if (targetDestroyed) {
          // Find new adjacent enemy target
          const newTarget = this.findAdjacentTarget(unit, units, buildings, players);
          if (newTarget) {
            return { ...unit, targetId: newTarget.id };
          } else {
            // No adjacent enemies; return to moving state
            return { ...unit, state: 'moving' as const, targetId: null };
          }
        }
      }
      return unit;
    });

    return {
      ...state,
      units,
      buildings,
      players,
      matchStatistics: {
        player: {
          ...state.matchStatistics.player,
          totalDamageDealt:
            state.matchStatistics.player.totalDamageDealt +
            (damageDealtByOwner.get('player') ?? 0),
        },
        ai: {
          ...state.matchStatistics.ai,
          totalDamageDealt:
            state.matchStatistics.ai.totalDamageDealt +
            (damageDealtByOwner.get('ai') ?? 0),
        },
      },
    };
  }

  /**
   * Updates a unit's combat state based on adjacent enemies.
   * - Moving units adjacent to enemies transition to attacking.
   * - Attacking units whose target moved away transition back to moving.
   */
  private updateUnitCombatState(unit: Unit, state: GameState): Unit {
    const adjacentEnemies = this.getAdjacentEnemies(unit, state);

    if (unit.state === 'moving' && adjacentEnemies.length > 0) {
      // Transition to attacking - pick target with priority (Req 9.7)
      const target = this.selectTarget(adjacentEnemies);
      return { ...unit, state: 'attacking', targetId: target.id };
    }

    if (unit.state === 'attacking' && unit.targetId) {
      // Check if current target is still adjacent
      const targetStillAdjacent = adjacentEnemies.some((e) => e.id === unit.targetId);
      if (!targetStillAdjacent) {
        // Target moved away or doesn't exist; check for other adjacent enemies
        if (adjacentEnemies.length > 0) {
          const target = this.selectTarget(adjacentEnemies);
          return { ...unit, targetId: target.id };
        } else {
          return { ...unit, state: 'moving', targetId: null };
        }
      }
    }

    return unit;
  }

  /**
   * Calculate all damage for this tick. Returns a map of entityId -> total damage received,
   * and a map of ownerId -> total damage dealt (for match statistics tracking, Req 10.3).
   *
   * Each unit in 'attacking' state deals its attackDamage to its engaged target.
   * Mutual damage (Req 9.1) is achieved because adjacent enemy units both engage
   * each other (or at least one engages the other, and the other engages back).
   * Multiple attackers stacking (Req 9.6) works because each unit independently
   * contributes its damage to its target.
   */
  private calculateDamage(
    units: Unit[],
    state: GameState
  ): { damageMap: Map<string, number>; damageDealtByOwner: Map<PlayerId, number> } {
    const damageMap = new Map<string, number>();
    const damageDealtByOwner = new Map<PlayerId, number>();

    const addDamage = (entityId: string, damage: number) => {
      damageMap.set(entityId, (damageMap.get(entityId) ?? 0) + damage);
    };

    for (const unit of units) {
      if (unit.state !== 'attacking' || !unit.targetId) {
        continue;
      }

      // Each attacking unit deals damage to its engaged target (Req 9.6 stacking)
      addDamage(unit.targetId, unit.attackDamage);

      // Track total damage dealt per owner for match statistics (Req 10.3)
      damageDealtByOwner.set(
        unit.owner,
        (damageDealtByOwner.get(unit.owner) ?? 0) + unit.attackDamage
      );
    }

    return { damageMap, damageDealtByOwner };
  }

  /**
   * Gets all adjacent enemy entities (units, buildings, castles) for a given unit.
   */
  private getAdjacentEnemies(
    unit: Unit,
    state: GameState
  ): (Unit | Building | Entity)[] {
    const enemies: (Unit | Building | Entity)[] = [];
    const neighbors = hexNeighbors(unit.position);
    const enemyOwner: PlayerId = unit.owner === 'player' ? 'ai' : 'player';

    // Check for adjacent enemy units
    for (const enemyUnit of state.units) {
      if (enemyUnit.owner !== enemyOwner) continue;
      if (neighbors.some((n) => n.q === enemyUnit.position.q && n.r === enemyUnit.position.r)) {
        enemies.push(enemyUnit);
      }
    }

    // Check for adjacent enemy buildings
    for (const building of state.buildings) {
      if (building.owner !== enemyOwner) continue;
      // Check all occupied cells for adjacency
      const isAdjacent = building.occupiedCells.some((cell) =>
        neighbors.some((n) => n.q === cell.q && n.r === cell.r)
      );
      if (isAdjacent) {
        enemies.push(building);
      }
    }

    // Check for adjacent enemy castle
    const enemyCastle = state.players[enemyOwner].castle;
    if (neighbors.some((n) => n.q === enemyCastle.position.q && n.r === enemyCastle.position.r)) {
      enemies.push(enemyCastle);
    }

    return enemies;
  }

  /**
   * Selects target from adjacent enemies based on priority (Req 9.7):
   * - Adjacent enemy Units first
   * - If no adjacent Units, then adjacent enemy Buildings/Castles
   */
  private selectTarget(adjacentEnemies: (Unit | Building | Entity)[]): Entity {
    // Separate units from buildings/castles
    const adjacentUnits = adjacentEnemies.filter(
      (e) => 'attackDamage' in e && 'movementSpeed' in e
    ) as Unit[];
    const adjacentBuildings = adjacentEnemies.filter(
      (e) => !('attackDamage' in e && 'movementSpeed' in e)
    );

    if (adjacentUnits.length > 0) {
      // Prioritize units - pick the nearest (they're all adjacent so pick first)
      return adjacentUnits[0];
    }

    // Fall back to buildings/castles
    return adjacentBuildings[0];
  }

  /**
   * Finds an adjacent enemy target for re-engagement after target destruction (Req 9.8).
   */
  private findAdjacentTarget(
    unit: Unit,
    currentUnits: Unit[],
    currentBuildings: Building[],
    players: GameState['players']
  ): Entity | null {
    const neighbors = hexNeighbors(unit.position);
    const enemyOwner: PlayerId = unit.owner === 'player' ? 'ai' : 'player';
    const adjacentEnemies: (Unit | Building | Entity)[] = [];

    // Check for adjacent enemy units (from current surviving units)
    for (const enemyUnit of currentUnits) {
      if (enemyUnit.owner !== enemyOwner) continue;
      if (enemyUnit.health <= 0) continue;
      if (neighbors.some((n) => n.q === enemyUnit.position.q && n.r === enemyUnit.position.r)) {
        adjacentEnemies.push(enemyUnit);
      }
    }

    // Check for adjacent enemy buildings (from current surviving buildings)
    for (const building of currentBuildings) {
      if (building.owner !== enemyOwner) continue;
      if (building.health <= 0) continue;
      const isAdjacent = building.occupiedCells.some((cell) =>
        neighbors.some((n) => n.q === cell.q && n.r === cell.r)
      );
      if (isAdjacent) {
        adjacentEnemies.push(building);
      }
    }

    // Check for adjacent enemy castle
    const enemyCastle = players[enemyOwner].castle;
    if (
      enemyCastle.health > 0 &&
      neighbors.some((n) => n.q === enemyCastle.position.q && n.r === enemyCastle.position.r)
    ) {
      adjacentEnemies.push(enemyCastle);
    }

    if (adjacentEnemies.length === 0) {
      return null;
    }

    return this.selectTarget(adjacentEnemies);
  }

}
