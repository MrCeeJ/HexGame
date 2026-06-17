import { AttributeDefinition, AttributeEffect } from './types';

/**
 * Properties of an entity that can be modified by attributes and castle bonuses.
 */
export interface EntityProperties {
  health: number;
  harvestRate: number;
  movementSpeed: number;
  attackDamage: number;
  spawnRate: number;
}

/**
 * Castle passive bonus definition.
 */
export interface CastleBonus {
  target: 'buildings' | 'units';
  property: string;
  modifier: { type: 'multiplier'; value: number };
}

/**
 * Result of applying attribute effects and castle bonus to base properties.
 */
export interface ModifiedProperties {
  health: number;
  harvestRate: number;
  movementSpeed: number;
  attackDamage: number;
  spawnRate: number;
}

/**
 * Calculates the modified cost of a card after applying attribute cost modifiers.
 *
 * Applies each attribute's cost modifier sequentially in order:
 * - 'multiplier': cost = cost * value
 * - 'additive': cost = cost + value
 *
 * Final result is rounded to the nearest integer and clamped to a minimum of 1.
 *
 * Validates: Requirements 2.10, 12.2, 12.3
 */
export function calculateModifiedCost(baseCost: number, attributes: AttributeDefinition[]): number {
  let cost = baseCost;

  for (const attr of attributes) {
    const { type, value } = attr.costModifier;
    if (type === 'multiplier') {
      cost = cost * value;
    } else if (type === 'additive') {
      cost = cost + value;
    }
  }

  // Round to nearest integer and clamp to minimum of 1
  cost = Math.round(cost);
  return Math.max(1, cost);
}

/**
 * Applies castle bonus and attribute effects to base entity properties.
 *
 * Order of operations (per Property 29):
 * 1. Apply castle bonus additively to the base value (base * modifier.value)
 *    - Castle bonus is a multiplier applied as: base * modifier.value
 *    - Only applies if the bonus targets the correct entity type and property
 * 2. Apply attribute effects cumulatively in order
 *    - 'multiplier': property = property * value
 *    - 'additive': property = property + value
 * 3. Clamp all final values to a minimum of 1
 *
 * Validates: Requirements 2.10, 12.2, 12.3, 12.8
 */
export function applyAttributeEffects(
  baseProperties: EntityProperties,
  attributes: AttributeDefinition[],
  entityType: 'building' | 'unit',
  castleBonus?: CastleBonus
): ModifiedProperties {
  // Start with base properties
  const result: ModifiedProperties = { ...baseProperties };

  // Step 1: Apply castle bonus BEFORE attribute modifiers (Property 29)
  if (castleBonus) {
    const bonusApplies = castleBonus.target === (entityType === 'building' ? 'buildings' : 'units');
    if (bonusApplies && castleBonus.property in result) {
      const prop = castleBonus.property as keyof ModifiedProperties;
      // Castle bonus uses multiplier: base * modifier.value (e.g., 1.25 means +25%)
      result[prop] = result[prop] * castleBonus.modifier.value;
    }
  }

  // Step 2: Apply attribute effects cumulatively in order
  for (const attr of attributes) {
    for (const effect of attr.effects) {
      // Check if effect applies to this entity type
      if (effect.target !== 'both' && effect.target !== entityType) {
        continue;
      }

      // Check if effect targets a known property
      if (!(effect.property in result)) {
        continue;
      }

      const prop = effect.property as keyof ModifiedProperties;
      const { type, value } = effect.modifier;

      if (type === 'multiplier') {
        result[prop] = result[prop] * value;
      } else if (type === 'additive') {
        result[prop] = result[prop] + value;
      }
    }
  }

  // Step 3: Clamp all values to minimum of 1 (Requirement 12.8)
  result.health = Math.max(1, result.health);
  result.harvestRate = Math.max(1, result.harvestRate);
  result.movementSpeed = Math.max(1, result.movementSpeed);
  result.attackDamage = Math.max(1, result.attackDamage);
  result.spawnRate = Math.max(1, result.spawnRate);

  return result;
}
