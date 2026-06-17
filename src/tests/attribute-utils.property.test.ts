import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import {
  calculateModifiedCost,
  applyAttributeEffects,
  EntityProperties,
  CastleBonus,
} from '../core/attribute-utils';
import type { AttributeDefinition, AttributeEffect } from '../core/types';

// --- Arbitraries ---

const entityPropertyNames = ['health', 'harvestRate', 'movementSpeed', 'attackDamage', 'spawnRate'] as const;

const effectArb: fc.Arbitrary<AttributeEffect> = fc.record({
  target: fc.constantFrom('building' as const, 'unit' as const, 'both' as const),
  property: fc.constantFrom(...entityPropertyNames),
  modifier: fc.oneof(
    fc.record({ type: fc.constant('multiplier' as const), value: fc.double({ min: 0, max: 5, noNaN: true }) }),
    fc.record({ type: fc.constant('additive' as const), value: fc.double({ min: -50, max: 50, noNaN: true }) })
  ),
});

const attributeDefArb: fc.Arbitrary<AttributeDefinition> = fc.record({
  name: fc.string({ minLength: 1, maxLength: 10 }),
  tag: fc.string({ minLength: 1, maxLength: 5 }),
  costModifier: fc.oneof(
    fc.record({ type: fc.constant('multiplier' as const), value: fc.double({ min: 0, max: 5, noNaN: true }) }),
    fc.record({ type: fc.constant('additive' as const), value: fc.double({ min: -50, max: 50, noNaN: true }) })
  ),
  effects: fc.array(effectArb, { minLength: 0, maxLength: 3 }),
});

const baseCostArb = fc.integer({ min: 1, max: 99 });

const basePropertiesArb: fc.Arbitrary<EntityProperties> = fc.record({
  health: fc.double({ min: 1, max: 500, noNaN: true }),
  harvestRate: fc.double({ min: 1, max: 10, noNaN: true }),
  movementSpeed: fc.double({ min: 1, max: 5, noNaN: true }),
  attackDamage: fc.double({ min: 1, max: 100, noNaN: true }),
  spawnRate: fc.double({ min: 1, max: 10, noNaN: true }),
});

const castleBonusArb: fc.Arbitrary<CastleBonus> = fc.record({
  target: fc.constantFrom('buildings' as const, 'units' as const),
  property: fc.constantFrom(...entityPropertyNames),
  modifier: fc.record({
    type: fc.constant('multiplier' as const),
    value: fc.double({ min: 0.5, max: 2.0, noNaN: true }),
  }),
});

// --- Tests ---

describe('Attribute Calculation Property Tests', () => {
  /**
   * Property 4: Attribute Cost Modifier Calculation
   * **Validates: Requirements 2.10, 12.2, 12.3**
   *
   * For any baseCost (integer 1-99) and sequence of N attributes with cost modifiers:
   * - The result of calculateModifiedCost must equal the manual sequential application of each modifier
   * - The result must always be >= 1 (clamped)
   * - The result must be an integer (rounded)
   */
  describe('Property 4: Attribute Cost Modifier Calculation', () => {
    it('equals manual sequential application of modifiers, rounded and clamped', () => {
      fc.assert(
        fc.property(
          baseCostArb,
          fc.array(attributeDefArb, { minLength: 0, maxLength: 5 }),
          (baseCost, attributes) => {
            const result = calculateModifiedCost(baseCost, attributes);

            // Manually compute expected value by applying each modifier sequentially
            let expected = baseCost;
            for (const attr of attributes) {
              const { type, value } = attr.costModifier;
              if (type === 'multiplier') {
                expected = expected * value;
              } else if (type === 'additive') {
                expected = expected + value;
              }
            }
            expected = Math.round(expected);
            expected = Math.max(1, expected);

            expect(result).toBe(expected);
          }
        ),
        { numRuns: 500 }
      );
    });

    it('result is always >= 1 (clamped)', () => {
      fc.assert(
        fc.property(
          baseCostArb,
          fc.array(attributeDefArb, { minLength: 0, maxLength: 5 }),
          (baseCost, attributes) => {
            const result = calculateModifiedCost(baseCost, attributes);
            expect(result).toBeGreaterThanOrEqual(1);
          }
        ),
        { numRuns: 500 }
      );
    });

    it('result is always an integer', () => {
      fc.assert(
        fc.property(
          baseCostArb,
          fc.array(attributeDefArb, { minLength: 0, maxLength: 5 }),
          (baseCost, attributes) => {
            const result = calculateModifiedCost(baseCost, attributes);
            expect(Number.isInteger(result)).toBe(true);
          }
        ),
        { numRuns: 500 }
      );
    });
  });

  /**
   * Property 28: Property Value Clamping
   * **Validates: Requirements 12.8**
   *
   * For any combination of attributes applied via applyAttributeEffects, no property
   * in the result (health, harvestRate, movementSpeed, attackDamage, spawnRate) shall be below 1.
   */
  describe('Property 28: Property Value Clamping', () => {
    it('all properties are >= 1 for building entity type', () => {
      fc.assert(
        fc.property(
          basePropertiesArb,
          fc.array(attributeDefArb, { minLength: 1, maxLength: 5 }),
          fc.option(castleBonusArb, { nil: undefined }),
          (baseProperties, attributes, castleBonus) => {
            const result = applyAttributeEffects(baseProperties, attributes, 'building', castleBonus);

            expect(result.health).toBeGreaterThanOrEqual(1);
            expect(result.harvestRate).toBeGreaterThanOrEqual(1);
            expect(result.movementSpeed).toBeGreaterThanOrEqual(1);
            expect(result.attackDamage).toBeGreaterThanOrEqual(1);
            expect(result.spawnRate).toBeGreaterThanOrEqual(1);
          }
        ),
        { numRuns: 500 }
      );
    });

    it('all properties are >= 1 for unit entity type', () => {
      fc.assert(
        fc.property(
          basePropertiesArb,
          fc.array(attributeDefArb, { minLength: 1, maxLength: 5 }),
          fc.option(castleBonusArb, { nil: undefined }),
          (baseProperties, attributes, castleBonus) => {
            const result = applyAttributeEffects(baseProperties, attributes, 'unit', castleBonus);

            expect(result.health).toBeGreaterThanOrEqual(1);
            expect(result.harvestRate).toBeGreaterThanOrEqual(1);
            expect(result.movementSpeed).toBeGreaterThanOrEqual(1);
            expect(result.attackDamage).toBeGreaterThanOrEqual(1);
            expect(result.spawnRate).toBeGreaterThanOrEqual(1);
          }
        ),
        { numRuns: 500 }
      );
    });

    it('clamps to 1 even with destructive modifiers (multiplier 0, large negative additives)', () => {
      // Generate attributes specifically designed to drive values below zero
      const destructiveAttributeArb: fc.Arbitrary<AttributeDefinition> = fc.record({
        name: fc.constant('Destructive'),
        tag: fc.constant('DST'),
        costModifier: fc.record({ type: fc.constant('multiplier' as const), value: fc.constant(1) }),
        effects: fc.array(
          fc.record({
            target: fc.constant('both' as const),
            property: fc.constantFrom(...entityPropertyNames),
            modifier: fc.oneof(
              fc.record({ type: fc.constant('multiplier' as const), value: fc.constant(0) }),
              fc.record({ type: fc.constant('additive' as const), value: fc.double({ min: -1000, max: -100, noNaN: true }) })
            ),
          }),
          { minLength: 1, maxLength: 3 }
        ),
      });

      fc.assert(
        fc.property(
          basePropertiesArb,
          fc.array(destructiveAttributeArb, { minLength: 1, maxLength: 3 }),
          fc.constantFrom('building' as const, 'unit' as const),
          (baseProperties, attributes, entityType) => {
            const result = applyAttributeEffects(baseProperties, attributes, entityType);

            expect(result.health).toBeGreaterThanOrEqual(1);
            expect(result.harvestRate).toBeGreaterThanOrEqual(1);
            expect(result.movementSpeed).toBeGreaterThanOrEqual(1);
            expect(result.attackDamage).toBeGreaterThanOrEqual(1);
            expect(result.spawnRate).toBeGreaterThanOrEqual(1);
          }
        ),
        { numRuns: 200 }
      );
    });
  });
});
