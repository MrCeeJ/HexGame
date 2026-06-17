import { CardDefinition, ResourceType } from './types';
import { CARD_NAME_MAX } from './constants';

/**
 * Result of a card validation operation.
 */
export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

/** The set of valid resource types. */
const VALID_RESOURCE_TYPES: ReadonlySet<string> = new Set<ResourceType>([
  'Food', 'Wood', 'Stone', 'Metal', 'Gold', 'Mana',
]);

/** The set of valid card types. */
const VALID_CARD_TYPES: ReadonlySet<string> = new Set(['building', 'unit-producing']);

/**
 * Validates a CardDefinition for completeness and correctness.
 * Returns all validation errors found (does not stop at first error).
 *
 * Validates: Requirements 2.1, 2.2, 2.3, 2.5
 */
export function validateCard(card: Partial<CardDefinition>): ValidationResult {
  const errors: string[] = [];

  // --- Common fields ---

  // Name: 1-30 characters, non-empty after trimming
  if (card.name == null || card.name.trim().length === 0) {
    errors.push('name is required');
  } else if (card.name.trim().length > CARD_NAME_MAX) {
    errors.push(`name must be between 1 and ${CARD_NAME_MAX} characters`);
  }

  // Type: must be 'building' or 'unit-producing'
  if (card.type == null || !VALID_CARD_TYPES.has(card.type)) {
    errors.push('type must be "building" or "unit-producing"');
  }

  // Cost type: must be one of the 6 resource types
  if (card.costType == null || !VALID_RESOURCE_TYPES.has(card.costType)) {
    errors.push('costType must be a valid resource type (Food, Wood, Stone, Metal, Gold, or Mana)');
  }

  // Cost amount: integer 1-99
  if (card.costAmount == null) {
    errors.push('costAmount is required');
  } else if (!Number.isInteger(card.costAmount) || card.costAmount < 1 || card.costAmount > 99) {
    errors.push('costAmount must be an integer between 1 and 99');
  }

  // Visual appearance: non-empty
  if (card.visualAppearance == null || card.visualAppearance.trim().length === 0) {
    errors.push('visualAppearance is required');
  }

  // --- Type-specific fields ---

  if (card.type === 'building') {
    validateBuildingFields(card, errors);
  } else if (card.type === 'unit-producing') {
    validateUnitProducingFields(card, errors);
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Validates building-specific fields: harvestRadius and harvestEntries.
 * Validates: Requirement 2.2
 */
function validateBuildingFields(card: Partial<CardDefinition>, errors: string[]): void {
  // Harvest radius: integer 1-5
  if (card.harvestRadius == null) {
    errors.push('harvestRadius is required for building cards');
  } else if (!Number.isInteger(card.harvestRadius) || card.harvestRadius < 1 || card.harvestRadius > 5) {
    errors.push('harvestRadius must be an integer between 1 and 5');
  }

  // Harvest entries: at least one entry, each with valid resourceType and rate 1-10
  if (card.harvestEntries == null || !Array.isArray(card.harvestEntries) || card.harvestEntries.length === 0) {
    errors.push('harvestEntries must contain at least one entry for building cards');
  } else {
    card.harvestEntries.forEach((entry, index) => {
      if (entry.resourceType == null || !VALID_RESOURCE_TYPES.has(entry.resourceType)) {
        errors.push(`harvestEntries[${index}].resourceType must be a valid resource type`);
      }
      if (entry.harvestRate == null) {
        errors.push(`harvestEntries[${index}].harvestRate is required`);
      } else if (!Number.isInteger(entry.harvestRate) || entry.harvestRate < 1 || entry.harvestRate > 10) {
        errors.push(`harvestEntries[${index}].harvestRate must be an integer between 1 and 10`);
      }
    });
  }
}

/**
 * Validates unit-producing-specific fields: unitSpawnRate, unitHealth, unitAttackDamage, unitMovementSpeed.
 * Validates: Requirement 2.3
 */
function validateUnitProducingFields(card: Partial<CardDefinition>, errors: string[]): void {
  // Unit spawn rate: integer 1-10
  if (card.unitSpawnRate == null) {
    errors.push('unitSpawnRate is required for unit-producing cards');
  } else if (!Number.isInteger(card.unitSpawnRate) || card.unitSpawnRate < 1 || card.unitSpawnRate > 10) {
    errors.push('unitSpawnRate must be an integer between 1 and 10');
  }

  // Unit health: integer 1-500
  if (card.unitHealth == null) {
    errors.push('unitHealth is required for unit-producing cards');
  } else if (!Number.isInteger(card.unitHealth) || card.unitHealth < 1 || card.unitHealth > 500) {
    errors.push('unitHealth must be an integer between 1 and 500');
  }

  // Unit attack damage: integer 1-100
  if (card.unitAttackDamage == null) {
    errors.push('unitAttackDamage is required for unit-producing cards');
  } else if (!Number.isInteger(card.unitAttackDamage) || card.unitAttackDamage < 1 || card.unitAttackDamage > 100) {
    errors.push('unitAttackDamage must be an integer between 1 and 100');
  }

  // Unit movement speed: integer 1-5
  if (card.unitMovementSpeed == null) {
    errors.push('unitMovementSpeed is required for unit-producing cards');
  } else if (!Number.isInteger(card.unitMovementSpeed) || card.unitMovementSpeed < 1 || card.unitMovementSpeed > 5) {
    errors.push('unitMovementSpeed must be an integer between 1 and 5');
  }
}

/**
 * Validates that a card name is unique across all saved cards.
 * If excludeId is provided, the card with that ID is excluded from the check
 * (useful when editing an existing card).
 *
 * Validates: Requirement 2.8
 */
export function validateCardNameUnique(
  name: string,
  existingCards: CardDefinition[],
  excludeId?: string,
): ValidationResult {
  const trimmedName = name.trim().toLowerCase();
  const duplicate = existingCards.find(
    (card) => card.name.trim().toLowerCase() === trimmedName && card.id !== excludeId,
  );

  if (duplicate) {
    return {
      valid: false,
      errors: [`A card with the name "${duplicate.name}" already exists`],
    };
  }

  return {
    valid: true,
    errors: [],
  };
}
