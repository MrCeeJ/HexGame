import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { validateCard, validateCardNameUnique, ValidationResult } from '../core/card-validation';
import type { CardDefinition, ResourceType } from '../core/types';

// --- Arbitraries ---

const resourceTypeArb: fc.Arbitrary<ResourceType> = fc.constantFrom(
  'Food', 'Wood', 'Stone', 'Metal', 'Gold', 'Mana'
);

const harvestEntryArb = fc.record({
  resourceType: resourceTypeArb,
  harvestRate: fc.integer({ min: 1, max: 10 }),
});

/** Generates a valid building CardDefinition. */
const validBuildingCardArb: fc.Arbitrary<CardDefinition> = fc.record({
  id: fc.uuid(),
  name: fc.string({ minLength: 1, maxLength: 30 }).filter(s => s.trim().length > 0),
  type: fc.constant('building' as const),
  costType: resourceTypeArb,
  costAmount: fc.integer({ min: 1, max: 99 }),
  visualAppearance: fc.string({ minLength: 1, maxLength: 20 }).filter(s => s.trim().length > 0),
  harvestRadius: fc.integer({ min: 1, max: 5 }),
  harvestEntries: fc.array(harvestEntryArb, { minLength: 1, maxLength: 3 }),
  unitSpawnRate: fc.integer({ min: 1, max: 10 }),
  unitHealth: fc.integer({ min: 1, max: 500 }),
  unitAttackDamage: fc.integer({ min: 1, max: 100 }),
  unitMovementSpeed: fc.integer({ min: 1, max: 5 }),
  attributes: fc.array(fc.string({ minLength: 1, maxLength: 10 }), { minLength: 0, maxLength: 3 }),
});

/** Generates a valid unit-producing CardDefinition. */
const validUnitProducingCardArb: fc.Arbitrary<CardDefinition> = fc.record({
  id: fc.uuid(),
  name: fc.string({ minLength: 1, maxLength: 30 }).filter(s => s.trim().length > 0),
  type: fc.constant('unit-producing' as const),
  costType: resourceTypeArb,
  costAmount: fc.integer({ min: 1, max: 99 }),
  visualAppearance: fc.string({ minLength: 1, maxLength: 20 }).filter(s => s.trim().length > 0),
  harvestRadius: fc.integer({ min: 1, max: 5 }),
  harvestEntries: fc.array(harvestEntryArb, { minLength: 1, maxLength: 3 }),
  unitSpawnRate: fc.integer({ min: 1, max: 10 }),
  unitHealth: fc.integer({ min: 1, max: 500 }),
  unitAttackDamage: fc.integer({ min: 1, max: 100 }),
  unitMovementSpeed: fc.integer({ min: 1, max: 5 }),
  attributes: fc.array(fc.string({ minLength: 1, maxLength: 10 }), { minLength: 0, maxLength: 3 }),
});

/** Generates any valid CardDefinition (building or unit-producing). */
const validCardArb: fc.Arbitrary<CardDefinition> = fc.oneof(
  validBuildingCardArb,
  validUnitProducingCardArb
);

/**
 * Generates a partial card with at least one required common field removed or invalid.
 * Common required fields: name, type, costType, costAmount, visualAppearance.
 */
const incompleteCommonFieldsArb: fc.Arbitrary<Partial<CardDefinition>> = validCardArb.chain((card) =>
  fc.constantFrom(
    'removeName',
    'emptyName',
    'removeType',
    'invalidType',
    'removeCostType',
    'invalidCostType',
    'removeCostAmount',
    'zeroCostAmount',
    'removeVisualAppearance',
    'emptyVisualAppearance'
  ).map((defect) => {
    const partial: Partial<CardDefinition> = { ...card };
    switch (defect) {
      case 'removeName':
        delete partial.name;
        break;
      case 'emptyName':
        partial.name = '   ';
        break;
      case 'removeType':
        delete partial.type;
        break;
      case 'invalidType':
        (partial as any).type = 'invalid-type';
        break;
      case 'removeCostType':
        delete partial.costType;
        break;
      case 'invalidCostType':
        (partial as any).costType = 'InvalidResource';
        break;
      case 'removeCostAmount':
        delete partial.costAmount;
        break;
      case 'zeroCostAmount':
        partial.costAmount = 0;
        break;
      case 'removeVisualAppearance':
        delete partial.visualAppearance;
        break;
      case 'emptyVisualAppearance':
        partial.visualAppearance = '  ';
        break;
    }
    return partial;
  })
);

/**
 * Generates a building card with at least one building-specific field invalid.
 * Building-specific: harvestRadius (1-5), harvestEntries (non-empty).
 */
const incompleteBuildingFieldsArb: fc.Arbitrary<Partial<CardDefinition>> = validBuildingCardArb.chain((card) =>
  fc.constantFrom(
    'removeHarvestRadius',
    'zeroHarvestRadius',
    'removeHarvestEntries',
    'emptyHarvestEntries'
  ).map((defect) => {
    const partial: Partial<CardDefinition> = { ...card };
    switch (defect) {
      case 'removeHarvestRadius':
        delete partial.harvestRadius;
        break;
      case 'zeroHarvestRadius':
        partial.harvestRadius = 0;
        break;
      case 'removeHarvestEntries':
        delete partial.harvestEntries;
        break;
      case 'emptyHarvestEntries':
        partial.harvestEntries = [];
        break;
    }
    return partial;
  })
);

/**
 * Generates a unit-producing card with at least one unit-specific field invalid.
 * Unit-specific: unitSpawnRate (1-10), unitHealth (1-500), unitAttackDamage (1-100), unitMovementSpeed (1-5).
 */
const incompleteUnitFieldsArb: fc.Arbitrary<Partial<CardDefinition>> = validUnitProducingCardArb.chain((card) =>
  fc.constantFrom(
    'removeUnitSpawnRate',
    'zeroUnitSpawnRate',
    'removeUnitHealth',
    'zeroUnitHealth',
    'removeUnitAttackDamage',
    'zeroUnitAttackDamage',
    'removeUnitMovementSpeed',
    'zeroUnitMovementSpeed'
  ).map((defect) => {
    const partial: Partial<CardDefinition> = { ...card };
    switch (defect) {
      case 'removeUnitSpawnRate':
        delete partial.unitSpawnRate;
        break;
      case 'zeroUnitSpawnRate':
        partial.unitSpawnRate = 0;
        break;
      case 'removeUnitHealth':
        delete partial.unitHealth;
        break;
      case 'zeroUnitHealth':
        partial.unitHealth = 0;
        break;
      case 'removeUnitAttackDamage':
        delete partial.unitAttackDamage;
        break;
      case 'zeroUnitAttackDamage':
        partial.unitAttackDamage = 0;
        break;
      case 'removeUnitMovementSpeed':
        delete partial.unitMovementSpeed;
        break;
      case 'zeroUnitMovementSpeed':
        partial.unitMovementSpeed = 0;
        break;
    }
    return partial;
  })
);

// --- Tests ---

describe('Card Validation Property Tests', () => {
  /**
   * Property 2: Card Validation Rejects Incomplete Cards
   * **Validates: Requirements 2.5**
   *
   * For any CardDefinition with one or more required fields missing or invalid
   * (empty name, missing cost type, zero cost amount, missing type-specific properties),
   * the validateCard function shall return valid: false and errors identifying the missing fields.
   */
  describe('Property 2: Card Validation Rejects Incomplete Cards', () => {
    it('rejects cards with missing/invalid common fields', () => {
      fc.assert(
        fc.property(incompleteCommonFieldsArb, (partialCard) => {
          const result: ValidationResult = validateCard(partialCard);
          expect(result.valid).toBe(false);
          expect(result.errors.length).toBeGreaterThan(0);
        }),
        { numRuns: 200 }
      );
    });

    it('rejects building cards with missing/invalid building-specific fields', () => {
      fc.assert(
        fc.property(incompleteBuildingFieldsArb, (partialCard) => {
          const result: ValidationResult = validateCard(partialCard);
          expect(result.valid).toBe(false);
          expect(result.errors.length).toBeGreaterThan(0);
        }),
        { numRuns: 100 }
      );
    });

    it('rejects unit-producing cards with missing/invalid unit-specific fields', () => {
      fc.assert(
        fc.property(incompleteUnitFieldsArb, (partialCard) => {
          const result: ValidationResult = validateCard(partialCard);
          expect(result.valid).toBe(false);
          expect(result.errors.length).toBeGreaterThan(0);
        }),
        { numRuns: 100 }
      );
    });

    it('accepts fully valid cards (sanity check)', () => {
      fc.assert(
        fc.property(validCardArb, (card) => {
          const result: ValidationResult = validateCard(card);
          expect(result.valid).toBe(true);
          expect(result.errors).toHaveLength(0);
        }),
        { numRuns: 100 }
      );
    });
  });

  /**
   * Property 3: Card Name Uniqueness Enforcement
   * **Validates: Requirements 2.8**
   *
   * For any sequence of card names where two cards share the same name (case insensitive),
   * validateCardNameUnique shall reject the duplicate and the result shall have valid: false.
   */
  describe('Property 3: Card Name Uniqueness Enforcement', () => {
    it('rejects duplicate card names (case insensitive)', () => {
      fc.assert(
        fc.property(
          validCardArb,
          fc.constantFrom('same', 'upper', 'lower', 'mixed'),
          (existingCard, caseVariant) => {
            // Derive a duplicate name using case variations
            let duplicateName: string;
            switch (caseVariant) {
              case 'same':
                duplicateName = existingCard.name;
                break;
              case 'upper':
                duplicateName = existingCard.name.toUpperCase();
                break;
              case 'lower':
                duplicateName = existingCard.name.toLowerCase();
                break;
              case 'mixed':
                duplicateName = existingCard.name
                  .split('')
                  .map((ch, i) => (i % 2 === 0 ? ch.toUpperCase() : ch.toLowerCase()))
                  .join('');
                break;
              default:
                duplicateName = existingCard.name;
            }

            const existingCards: CardDefinition[] = [existingCard];
            const result: ValidationResult = validateCardNameUnique(duplicateName, existingCards);

            expect(result.valid).toBe(false);
            expect(result.errors.length).toBeGreaterThan(0);
          }
        ),
        { numRuns: 100 }
      );
    });

    it('allows unique card names', () => {
      fc.assert(
        fc.property(
          validCardArb,
          fc.string({ minLength: 1, maxLength: 30 }).filter(s => s.trim().length > 0),
          (existingCard, newName) => {
            // Only test when names are actually different (case-insensitive)
            fc.pre(existingCard.name.trim().toLowerCase() !== newName.trim().toLowerCase());

            const existingCards: CardDefinition[] = [existingCard];
            const result: ValidationResult = validateCardNameUnique(newName, existingCards);

            expect(result.valid).toBe(true);
            expect(result.errors).toHaveLength(0);
          }
        ),
        { numRuns: 100 }
      );
    });

    it('excludes the card itself when editing (excludeId parameter)', () => {
      fc.assert(
        fc.property(validCardArb, (card) => {
          const existingCards: CardDefinition[] = [card];
          // When excludeId matches, the same name should be allowed (editing existing card)
          const result: ValidationResult = validateCardNameUnique(card.name, existingCards, card.id);

          expect(result.valid).toBe(true);
          expect(result.errors).toHaveLength(0);
        }),
        { numRuns: 100 }
      );
    });
  });
});
