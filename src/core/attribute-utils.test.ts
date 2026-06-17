import { describe, it, expect } from 'vitest';
import {
  calculateModifiedCost,
  applyAttributeEffects,
  EntityProperties,
  CastleBonus,
} from './attribute-utils';
import { AttributeDefinition } from './types';

/** Helper to create an attribute definition */
function makeAttribute(overrides?: Partial<AttributeDefinition>): AttributeDefinition {
  return {
    name: 'TestAttr',
    tag: 'TST',
    costModifier: { type: 'multiplier', value: 1.0 },
    effects: [],
    ...overrides,
  };
}

/** Helper to create base entity properties */
function makeBaseProperties(overrides?: Partial<EntityProperties>): EntityProperties {
  return {
    health: 100,
    harvestRate: 5,
    movementSpeed: 2,
    attackDamage: 10,
    spawnRate: 3,
    ...overrides,
  };
}

describe('calculateModifiedCost', () => {
  it('should return baseCost when no attributes', () => {
    expect(calculateModifiedCost(10, [])).toBe(10);
  });

  it('should apply a single multiplier', () => {
    const attrs = [makeAttribute({ costModifier: { type: 'multiplier', value: 1.5 } })];
    expect(calculateModifiedCost(10, attrs)).toBe(15);
  });

  it('should apply a single additive modifier', () => {
    const attrs = [makeAttribute({ costModifier: { type: 'additive', value: 3 } })];
    expect(calculateModifiedCost(10, attrs)).toBe(13);
  });

  it('should apply multiple multipliers sequentially', () => {
    const attrs = [
      makeAttribute({ costModifier: { type: 'multiplier', value: 1.5 } }),
      makeAttribute({ costModifier: { type: 'multiplier', value: 2.0 } }),
    ];
    // 10 * 1.5 = 15, 15 * 2.0 = 30
    expect(calculateModifiedCost(10, attrs)).toBe(30);
  });

  it('should apply multiplier then additive sequentially', () => {
    const attrs = [
      makeAttribute({ costModifier: { type: 'multiplier', value: 1.5 } }),
      makeAttribute({ costModifier: { type: 'additive', value: 2 } }),
    ];
    // 10 * 1.5 = 15, 15 + 2 = 17
    expect(calculateModifiedCost(10, attrs)).toBe(17);
  });

  it('should apply additive then multiplier sequentially', () => {
    const attrs = [
      makeAttribute({ costModifier: { type: 'additive', value: 2 } }),
      makeAttribute({ costModifier: { type: 'multiplier', value: 1.5 } }),
    ];
    // 10 + 2 = 12, 12 * 1.5 = 18
    expect(calculateModifiedCost(10, attrs)).toBe(18);
  });

  it('should round to nearest integer', () => {
    const attrs = [makeAttribute({ costModifier: { type: 'multiplier', value: 1.3 } })];
    // 10 * 1.3 = 13.0 → 13
    expect(calculateModifiedCost(10, attrs)).toBe(13);
  });

  it('should round 0.5 up', () => {
    const attrs = [makeAttribute({ costModifier: { type: 'multiplier', value: 1.5 } })];
    // 3 * 1.5 = 4.5 → rounds to 4 (Math.round banker's rounding in JS rounds .5 to nearest even)
    // Actually Math.round(4.5) = 5 in JS
    expect(calculateModifiedCost(3, attrs)).toBe(5);
  });

  it('should clamp to minimum of 1 when result would be 0', () => {
    const attrs = [makeAttribute({ costModifier: { type: 'multiplier', value: 0.0 } })];
    // 10 * 0.0 = 0 → clamped to 1
    expect(calculateModifiedCost(10, attrs)).toBe(1);
  });

  it('should clamp to minimum of 1 when additive makes it negative', () => {
    const attrs = [makeAttribute({ costModifier: { type: 'additive', value: -20 } })];
    // 10 + (-20) = -10 → clamped to 1
    expect(calculateModifiedCost(10, attrs)).toBe(1);
  });

  it('should clamp to minimum of 1 when multiplier makes it very small', () => {
    const attrs = [makeAttribute({ costModifier: { type: 'multiplier', value: 0.01 } })];
    // 1 * 0.01 = 0.01 → rounds to 0 → clamped to 1
    expect(calculateModifiedCost(1, attrs)).toBe(1);
  });

  it('should handle the Small attribute (0.7x multiplier)', () => {
    const attrs = [makeAttribute({ costModifier: { type: 'multiplier', value: 0.7 } })];
    // 10 * 0.7 = 7
    expect(calculateModifiedCost(10, attrs)).toBe(7);
  });

  it('should handle the real Large + Armored combo', () => {
    const attrs = [
      makeAttribute({ costModifier: { type: 'multiplier', value: 1.5 } }), // Large
      makeAttribute({ costModifier: { type: 'multiplier', value: 2.0 } }), // Armored
    ];
    // 5 * 1.5 = 7.5, 7.5 * 2.0 = 15
    expect(calculateModifiedCost(5, attrs)).toBe(15);
  });
});

describe('applyAttributeEffects', () => {
  it('should return base properties when no attributes and no castle bonus', () => {
    const base = makeBaseProperties();
    const result = applyAttributeEffects(base, [], 'building');
    expect(result).toEqual(base);
  });

  it('should apply castle bonus to matching property for buildings', () => {
    const base = makeBaseProperties({ harvestRate: 4 });
    const castleBonus: CastleBonus = {
      target: 'buildings',
      property: 'harvestRate',
      modifier: { type: 'multiplier', value: 1.25 },
    };
    const result = applyAttributeEffects(base, [], 'building', castleBonus);
    // 4 * 1.25 = 5
    expect(result.harvestRate).toBe(5);
  });

  it('should apply castle bonus to matching property for units', () => {
    const base = makeBaseProperties({ health: 100 });
    const castleBonus: CastleBonus = {
      target: 'units',
      property: 'health',
      modifier: { type: 'multiplier', value: 1.25 },
    };
    const result = applyAttributeEffects(base, [], 'unit', castleBonus);
    // 100 * 1.25 = 125
    expect(result.health).toBe(125);
  });

  it('should not apply castle bonus when target does not match entity type', () => {
    const base = makeBaseProperties({ harvestRate: 4 });
    const castleBonus: CastleBonus = {
      target: 'buildings',
      property: 'harvestRate',
      modifier: { type: 'multiplier', value: 1.25 },
    };
    // Bonus targets buildings, but entity is a unit
    const result = applyAttributeEffects(base, [], 'unit', castleBonus);
    expect(result.harvestRate).toBe(4);
  });

  it('should apply attribute multiplier effect', () => {
    const base = makeBaseProperties({ health: 100 });
    const attrs = [
      makeAttribute({
        effects: [{ target: 'building', property: 'health', modifier: { type: 'multiplier', value: 1.5 } }],
      }),
    ];
    const result = applyAttributeEffects(base, attrs, 'building');
    expect(result.health).toBe(150);
  });

  it('should apply attribute additive effect', () => {
    const base = makeBaseProperties({ attackDamage: 10 });
    const attrs = [
      makeAttribute({
        effects: [{ target: 'unit', property: 'attackDamage', modifier: { type: 'additive', value: 5 } }],
      }),
    ];
    const result = applyAttributeEffects(base, attrs, 'unit');
    expect(result.attackDamage).toBe(15);
  });

  it('should apply effects with target "both" to buildings', () => {
    const base = makeBaseProperties({ health: 100 });
    const attrs = [
      makeAttribute({
        effects: [{ target: 'both', property: 'health', modifier: { type: 'multiplier', value: 2.0 } }],
      }),
    ];
    const result = applyAttributeEffects(base, attrs, 'building');
    expect(result.health).toBe(200);
  });

  it('should apply effects with target "both" to units', () => {
    const base = makeBaseProperties({ health: 100 });
    const attrs = [
      makeAttribute({
        effects: [{ target: 'both', property: 'health', modifier: { type: 'multiplier', value: 2.0 } }],
      }),
    ];
    const result = applyAttributeEffects(base, attrs, 'unit');
    expect(result.health).toBe(200);
  });

  it('should not apply building-only effect to unit', () => {
    const base = makeBaseProperties({ harvestRate: 5 });
    const attrs = [
      makeAttribute({
        effects: [{ target: 'building', property: 'harvestRate', modifier: { type: 'multiplier', value: 1.5 } }],
      }),
    ];
    const result = applyAttributeEffects(base, attrs, 'unit');
    expect(result.harvestRate).toBe(5);
  });

  it('should not apply unit-only effect to building', () => {
    const base = makeBaseProperties({ movementSpeed: 2 });
    const attrs = [
      makeAttribute({
        effects: [{ target: 'unit', property: 'movementSpeed', modifier: { type: 'multiplier', value: 1.5 } }],
      }),
    ];
    const result = applyAttributeEffects(base, attrs, 'building');
    expect(result.movementSpeed).toBe(2);
  });

  it('should apply castle bonus BEFORE attribute modifiers (Property 29)', () => {
    const base = makeBaseProperties({ harvestRate: 4 });
    const castleBonus: CastleBonus = {
      target: 'buildings',
      property: 'harvestRate',
      modifier: { type: 'multiplier', value: 1.25 },
    };
    const attrs = [
      makeAttribute({
        effects: [{ target: 'building', property: 'harvestRate', modifier: { type: 'multiplier', value: 1.5 } }],
      }),
    ];
    // Castle bonus first: 4 * 1.25 = 5
    // Then attribute: 5 * 1.5 = 7.5
    const result = applyAttributeEffects(base, attrs, 'building', castleBonus);
    expect(result.harvestRate).toBe(7.5);
  });

  it('should apply multiple attribute effects cumulatively', () => {
    const base = makeBaseProperties({ health: 100 });
    const attrs = [
      makeAttribute({
        effects: [{ target: 'both', property: 'health', modifier: { type: 'multiplier', value: 1.5 } }],
      }),
      makeAttribute({
        effects: [{ target: 'both', property: 'health', modifier: { type: 'multiplier', value: 2.0 } }],
      }),
    ];
    // 100 * 1.5 = 150, 150 * 2.0 = 300
    const result = applyAttributeEffects(base, attrs, 'building');
    expect(result.health).toBe(300);
  });

  it('should clamp all values to minimum of 1 (Property 28)', () => {
    const base = makeBaseProperties({ health: 10, harvestRate: 2, movementSpeed: 1, attackDamage: 5, spawnRate: 3 });
    const attrs = [
      makeAttribute({
        effects: [
          { target: 'both', property: 'health', modifier: { type: 'additive', value: -100 } },
          { target: 'both', property: 'harvestRate', modifier: { type: 'additive', value: -100 } },
          { target: 'both', property: 'movementSpeed', modifier: { type: 'additive', value: -100 } },
          { target: 'both', property: 'attackDamage', modifier: { type: 'additive', value: -100 } },
          { target: 'both', property: 'spawnRate', modifier: { type: 'additive', value: -100 } },
        ],
      }),
    ];
    const result = applyAttributeEffects(base, attrs, 'unit');
    expect(result.health).toBe(1);
    expect(result.harvestRate).toBe(1);
    expect(result.movementSpeed).toBe(1);
    expect(result.attackDamage).toBe(1);
    expect(result.spawnRate).toBe(1);
  });

  it('should clamp to 1 when multiplier reduces to 0', () => {
    const base = makeBaseProperties({ health: 100 });
    const attrs = [
      makeAttribute({
        effects: [{ target: 'both', property: 'health', modifier: { type: 'multiplier', value: 0 } }],
      }),
    ];
    const result = applyAttributeEffects(base, attrs, 'building');
    expect(result.health).toBe(1);
  });

  it('should handle the Wizard Tower + Efficient combo (real scenario)', () => {
    // Wizard Tower: +25% harvest rate to buildings
    // Efficient attribute: +50% harvest rate to buildings
    const base = makeBaseProperties({ harvestRate: 4 });
    const castleBonus: CastleBonus = {
      target: 'buildings',
      property: 'harvestRate',
      modifier: { type: 'multiplier', value: 1.25 },
    };
    const attrs: AttributeDefinition[] = [
      {
        name: 'Efficient',
        tag: 'EFF',
        costModifier: { type: 'multiplier', value: 1.4 },
        effects: [{ target: 'building', property: 'harvestRate', modifier: { type: 'multiplier', value: 1.5 } }],
      },
    ];
    // Castle bonus: 4 * 1.25 = 5
    // Efficient: 5 * 1.5 = 7.5
    const result = applyAttributeEffects(base, attrs, 'building', castleBonus);
    expect(result.harvestRate).toBe(7.5);
  });

  it('should handle the Knight Cathedral + Armored combo (real scenario)', () => {
    // Knight's Cathedral: +25% health to units
    // Armored: +100% health to both
    const base = makeBaseProperties({ health: 100 });
    const castleBonus: CastleBonus = {
      target: 'units',
      property: 'health',
      modifier: { type: 'multiplier', value: 1.25 },
    };
    const attrs: AttributeDefinition[] = [
      {
        name: 'Armored',
        tag: 'ARM',
        costModifier: { type: 'multiplier', value: 2.0 },
        effects: [{ target: 'both', property: 'health', modifier: { type: 'multiplier', value: 2.0 } }],
      },
    ];
    // Castle bonus: 100 * 1.25 = 125
    // Armored: 125 * 2.0 = 250
    const result = applyAttributeEffects(base, attrs, 'unit', castleBonus);
    expect(result.health).toBe(250);
  });

  it('should ignore effects for unknown properties', () => {
    const base = makeBaseProperties({ health: 100 });
    const attrs = [
      makeAttribute({
        effects: [{ target: 'both', property: 'unknownProp', modifier: { type: 'multiplier', value: 5.0 } }],
      }),
    ];
    const result = applyAttributeEffects(base, attrs, 'building');
    // No change because 'unknownProp' is not in ModifiedProperties
    expect(result.health).toBe(100);
  });

  it('should not mutate the input baseProperties', () => {
    const base = makeBaseProperties({ health: 100 });
    const attrs = [
      makeAttribute({
        effects: [{ target: 'both', property: 'health', modifier: { type: 'multiplier', value: 2.0 } }],
      }),
    ];
    applyAttributeEffects(base, attrs, 'building');
    expect(base.health).toBe(100);
  });
});
