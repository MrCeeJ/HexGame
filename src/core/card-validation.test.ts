import { describe, it, expect } from 'vitest';
import { validateCard, validateCardNameUnique, ValidationResult } from './card-validation';
import { CardDefinition } from './types';

/** Helper to create a valid building card for testing */
function makeValidBuildingCard(overrides?: Partial<CardDefinition>): Partial<CardDefinition> {
  return {
    id: 'card-1',
    name: 'Gold Mine',
    type: 'building',
    costType: 'Gold',
    costAmount: 5,
    visualAppearance: 'mine-01',
    harvestRadius: 2,
    harvestEntries: [{ resourceType: 'Gold', harvestRate: 3 }],
    unitSpawnRate: 0,
    unitHealth: 0,
    unitAttackDamage: 0,
    unitMovementSpeed: 0,
    attributes: [],
    ...overrides,
  };
}

/** Helper to create a valid unit-producing card for testing */
function makeValidUnitCard(overrides?: Partial<CardDefinition>): Partial<CardDefinition> {
  return {
    id: 'card-2',
    name: 'Barracks',
    type: 'unit-producing',
    costType: 'Wood',
    costAmount: 10,
    visualAppearance: 'barracks-01',
    harvestRadius: 0,
    harvestEntries: [],
    unitSpawnRate: 3,
    unitHealth: 100,
    unitAttackDamage: 15,
    unitMovementSpeed: 2,
    attributes: [],
    ...overrides,
  };
}

describe('card-validation', () => {
  describe('validateCard - common fields', () => {
    it('should pass for a valid building card', () => {
      const result = validateCard(makeValidBuildingCard());
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should pass for a valid unit-producing card', () => {
      const result = validateCard(makeValidUnitCard());
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should reject missing name', () => {
      const result = validateCard(makeValidBuildingCard({ name: undefined }));
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('name is required');
    });

    it('should reject empty name (whitespace only)', () => {
      const result = validateCard(makeValidBuildingCard({ name: '   ' }));
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('name is required');
    });

    it('should reject name longer than 30 characters', () => {
      const result = validateCard(makeValidBuildingCard({ name: 'A'.repeat(31) }));
      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.includes('1 and 30'))).toBe(true);
    });

    it('should accept name at exactly 30 characters', () => {
      const result = validateCard(makeValidBuildingCard({ name: 'A'.repeat(30) }));
      expect(result.valid).toBe(true);
    });

    it('should accept name at exactly 1 character', () => {
      const result = validateCard(makeValidBuildingCard({ name: 'X' }));
      expect(result.valid).toBe(true);
    });

    it('should reject invalid type', () => {
      const result = validateCard(makeValidBuildingCard({ type: 'invalid' as any }));
      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.includes('type'))).toBe(true);
    });

    it('should reject missing type', () => {
      const result = validateCard(makeValidBuildingCard({ type: undefined }));
      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.includes('type'))).toBe(true);
    });

    it('should reject invalid costType', () => {
      const result = validateCard(makeValidBuildingCard({ costType: 'Diamond' as any }));
      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.includes('costType'))).toBe(true);
    });

    it('should reject missing costType', () => {
      const result = validateCard(makeValidBuildingCard({ costType: undefined }));
      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.includes('costType'))).toBe(true);
    });

    it('should reject costAmount of 0', () => {
      const result = validateCard(makeValidBuildingCard({ costAmount: 0 }));
      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.includes('costAmount'))).toBe(true);
    });

    it('should reject costAmount of 100', () => {
      const result = validateCard(makeValidBuildingCard({ costAmount: 100 }));
      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.includes('costAmount'))).toBe(true);
    });

    it('should reject non-integer costAmount', () => {
      const result = validateCard(makeValidBuildingCard({ costAmount: 5.5 }));
      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.includes('costAmount'))).toBe(true);
    });

    it('should accept costAmount at boundaries (1 and 99)', () => {
      expect(validateCard(makeValidBuildingCard({ costAmount: 1 })).valid).toBe(true);
      expect(validateCard(makeValidBuildingCard({ costAmount: 99 })).valid).toBe(true);
    });

    it('should reject missing visualAppearance', () => {
      const result = validateCard(makeValidBuildingCard({ visualAppearance: undefined }));
      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.includes('visualAppearance'))).toBe(true);
    });

    it('should reject empty visualAppearance', () => {
      const result = validateCard(makeValidBuildingCard({ visualAppearance: '  ' }));
      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.includes('visualAppearance'))).toBe(true);
    });

    it('should collect multiple errors at once', () => {
      const result = validateCard({});
      expect(result.valid).toBe(false);
      expect(result.errors.length).toBeGreaterThan(1);
    });
  });

  describe('validateCard - building-specific fields', () => {
    it('should reject missing harvestRadius for building', () => {
      const result = validateCard(makeValidBuildingCard({ harvestRadius: undefined }));
      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.includes('harvestRadius'))).toBe(true);
    });

    it('should reject harvestRadius of 0', () => {
      const result = validateCard(makeValidBuildingCard({ harvestRadius: 0 }));
      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.includes('harvestRadius'))).toBe(true);
    });

    it('should reject harvestRadius of 6', () => {
      const result = validateCard(makeValidBuildingCard({ harvestRadius: 6 }));
      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.includes('harvestRadius'))).toBe(true);
    });

    it('should accept harvestRadius at boundaries (1 and 5)', () => {
      expect(validateCard(makeValidBuildingCard({ harvestRadius: 1 })).valid).toBe(true);
      expect(validateCard(makeValidBuildingCard({ harvestRadius: 5 })).valid).toBe(true);
    });

    it('should reject empty harvestEntries for building', () => {
      const result = validateCard(makeValidBuildingCard({ harvestEntries: [] }));
      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.includes('harvestEntries'))).toBe(true);
    });

    it('should reject missing harvestEntries for building', () => {
      const result = validateCard(makeValidBuildingCard({ harvestEntries: undefined }));
      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.includes('harvestEntries'))).toBe(true);
    });

    it('should reject harvest entry with invalid resourceType', () => {
      const result = validateCard(makeValidBuildingCard({
        harvestEntries: [{ resourceType: 'Diamond' as any, harvestRate: 3 }],
      }));
      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.includes('harvestEntries[0].resourceType'))).toBe(true);
    });

    it('should reject harvest entry with rate 0', () => {
      const result = validateCard(makeValidBuildingCard({
        harvestEntries: [{ resourceType: 'Gold', harvestRate: 0 }],
      }));
      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.includes('harvestEntries[0].harvestRate'))).toBe(true);
    });

    it('should reject harvest entry with rate 11', () => {
      const result = validateCard(makeValidBuildingCard({
        harvestEntries: [{ resourceType: 'Gold', harvestRate: 11 }],
      }));
      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.includes('harvestEntries[0].harvestRate'))).toBe(true);
    });

    it('should accept multiple valid harvest entries', () => {
      const result = validateCard(makeValidBuildingCard({
        harvestEntries: [
          { resourceType: 'Gold', harvestRate: 3 },
          { resourceType: 'Stone', harvestRate: 1 },
        ],
      }));
      expect(result.valid).toBe(true);
    });

    it('should validate each harvest entry independently', () => {
      const result = validateCard(makeValidBuildingCard({
        harvestEntries: [
          { resourceType: 'Gold', harvestRate: 3 },
          { resourceType: 'Invalid' as any, harvestRate: 11 },
        ],
      }));
      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.includes('harvestEntries[1].resourceType'))).toBe(true);
      expect(result.errors.some(e => e.includes('harvestEntries[1].harvestRate'))).toBe(true);
    });
  });

  describe('validateCard - unit-producing-specific fields', () => {
    it('should reject missing unitSpawnRate', () => {
      const result = validateCard(makeValidUnitCard({ unitSpawnRate: undefined }));
      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.includes('unitSpawnRate'))).toBe(true);
    });

    it('should reject unitSpawnRate of 0', () => {
      const result = validateCard(makeValidUnitCard({ unitSpawnRate: 0 }));
      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.includes('unitSpawnRate'))).toBe(true);
    });

    it('should reject unitSpawnRate of 11', () => {
      const result = validateCard(makeValidUnitCard({ unitSpawnRate: 11 }));
      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.includes('unitSpawnRate'))).toBe(true);
    });

    it('should accept unitSpawnRate at boundaries (1 and 10)', () => {
      expect(validateCard(makeValidUnitCard({ unitSpawnRate: 1 })).valid).toBe(true);
      expect(validateCard(makeValidUnitCard({ unitSpawnRate: 10 })).valid).toBe(true);
    });

    it('should reject missing unitHealth', () => {
      const result = validateCard(makeValidUnitCard({ unitHealth: undefined }));
      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.includes('unitHealth'))).toBe(true);
    });

    it('should reject unitHealth of 0', () => {
      const result = validateCard(makeValidUnitCard({ unitHealth: 0 }));
      expect(result.valid).toBe(false);
    });

    it('should reject unitHealth of 501', () => {
      const result = validateCard(makeValidUnitCard({ unitHealth: 501 }));
      expect(result.valid).toBe(false);
    });

    it('should accept unitHealth at boundaries (1 and 500)', () => {
      expect(validateCard(makeValidUnitCard({ unitHealth: 1 })).valid).toBe(true);
      expect(validateCard(makeValidUnitCard({ unitHealth: 500 })).valid).toBe(true);
    });

    it('should reject missing unitAttackDamage', () => {
      const result = validateCard(makeValidUnitCard({ unitAttackDamage: undefined }));
      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.includes('unitAttackDamage'))).toBe(true);
    });

    it('should reject unitAttackDamage of 0', () => {
      const result = validateCard(makeValidUnitCard({ unitAttackDamage: 0 }));
      expect(result.valid).toBe(false);
    });

    it('should reject unitAttackDamage of 101', () => {
      const result = validateCard(makeValidUnitCard({ unitAttackDamage: 101 }));
      expect(result.valid).toBe(false);
    });

    it('should accept unitAttackDamage at boundaries (1 and 100)', () => {
      expect(validateCard(makeValidUnitCard({ unitAttackDamage: 1 })).valid).toBe(true);
      expect(validateCard(makeValidUnitCard({ unitAttackDamage: 100 })).valid).toBe(true);
    });

    it('should reject missing unitMovementSpeed', () => {
      const result = validateCard(makeValidUnitCard({ unitMovementSpeed: undefined }));
      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.includes('unitMovementSpeed'))).toBe(true);
    });

    it('should reject unitMovementSpeed of 0', () => {
      const result = validateCard(makeValidUnitCard({ unitMovementSpeed: 0 }));
      expect(result.valid).toBe(false);
    });

    it('should reject unitMovementSpeed of 6', () => {
      const result = validateCard(makeValidUnitCard({ unitMovementSpeed: 6 }));
      expect(result.valid).toBe(false);
    });

    it('should accept unitMovementSpeed at boundaries (1 and 5)', () => {
      expect(validateCard(makeValidUnitCard({ unitMovementSpeed: 1 })).valid).toBe(true);
      expect(validateCard(makeValidUnitCard({ unitMovementSpeed: 5 })).valid).toBe(true);
    });
  });

  describe('validateCardNameUnique', () => {
    const existingCards: CardDefinition[] = [
      makeValidBuildingCard({ id: 'card-1', name: 'Gold Mine' }) as CardDefinition,
      makeValidUnitCard({ id: 'card-2', name: 'Barracks' }) as CardDefinition,
    ];

    it('should pass for a unique name', () => {
      const result = validateCardNameUnique('Stone Quarry', existingCards);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should fail for a duplicate name (exact match)', () => {
      const result = validateCardNameUnique('Gold Mine', existingCards);
      expect(result.valid).toBe(false);
      expect(result.errors.length).toBe(1);
    });

    it('should fail for a duplicate name (case insensitive)', () => {
      const result = validateCardNameUnique('gold mine', existingCards);
      expect(result.valid).toBe(false);
    });

    it('should fail for a duplicate name (with extra whitespace)', () => {
      const result = validateCardNameUnique('  Gold Mine  ', existingCards);
      expect(result.valid).toBe(false);
    });

    it('should pass when excluding the card being edited', () => {
      const result = validateCardNameUnique('Gold Mine', existingCards, 'card-1');
      expect(result.valid).toBe(true);
    });

    it('should still fail if another card has the same name when excluding', () => {
      // card-2 has name "Barracks", exclude card-1, check "Barracks"
      const result = validateCardNameUnique('Barracks', existingCards, 'card-1');
      expect(result.valid).toBe(false);
    });

    it('should pass for empty existing cards list', () => {
      const result = validateCardNameUnique('Any Name', []);
      expect(result.valid).toBe(true);
    });
  });
});
