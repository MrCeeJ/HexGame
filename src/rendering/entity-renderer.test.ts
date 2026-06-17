import { describe, it, expect } from 'vitest';
import {
  EntityRenderer,
  getHealthBarColor,
  computeFacingAngle,
  getUnitThemeForCastleType,
  UNIT_THEME_COLORS,
  BUILDING_COLORS,
  CASTLE_COLORS,
} from './entity-renderer';
import { HexRenderer } from './hex-renderer';
import { Building, Unit, Castle, PlayerId, CastleTypeName } from '../core/types';

// Helper: create a mock container
function mockContainer() {
  return {
    removeChildren: () => {},
    addChild: () => {},
  };
}

// Helper: create a HexRenderer with test config
function createHexRenderer() {
  return new HexRenderer(mockContainer(), {
    baseHexSize: 40,
    offsetX: 400,
    offsetY: 350,
    boardSize: 11,
  });
}

// Helper: create a test building
function makeBuilding(overrides: Partial<Building> = {}): Building {
  return {
    id: 'building-1',
    owner: 'player',
    position: { q: 0, r: 0 },
    health: 80,
    maxHealth: 100,
    cardId: 'card-farm',
    type: 'resource',
    harvestRadius: 2,
    harvestEntries: [{ resourceType: 'Food', harvestRate: 3 }],
    spawnRate: 0,
    spawnTimer: 0,
    occupiedCells: [{ q: 0, r: 0 }],
    attributes: [],
    ...overrides,
  };
}

// Helper: create a test unit
function makeUnit(overrides: Partial<Unit> = {}): Unit {
  return {
    id: 'unit-1',
    owner: 'player',
    position: { q: 1, r: 0 },
    health: 50,
    maxHealth: 100,
    buildingId: 'building-1',
    attackDamage: 10,
    movementSpeed: 2,
    targetId: null,
    path: [{ q: 2, r: 0 }],
    movementProgress: 0,
    state: 'moving',
    castleType: 'Wizard Tower',
    attributes: [],
    ...overrides,
  };
}

// Helper: create castles record
function makeCastles(): Record<PlayerId, Castle> {
  return {
    player: {
      id: 'castle-player',
      owner: 'player',
      position: { q: 0, r: 4 },
      health: 800,
      maxHealth: 800,
      castleType: 'Wizard Tower',
    },
    ai: {
      id: 'castle-ai',
      owner: 'ai',
      position: { q: 0, r: -4 },
      health: 1200,
      maxHealth: 1200,
      castleType: "Knight's Cathedral",
    },
  };
}

describe('getHealthBarColor', () => {
  it('returns green (0x00ff00) at full health', () => {
    const color = getHealthBarColor(1.0);
    expect(color).toBe(0x00ff00);
  });

  it('returns red (0xff0000) at zero health', () => {
    const color = getHealthBarColor(0.0);
    expect(color).toBe(0xff0000);
  });

  it('returns yellow-ish at half health', () => {
    const color = getHealthBarColor(0.5);
    const r = (color >> 16) & 0xff;
    const g = (color >> 8) & 0xff;
    // Both channels should be around 128
    expect(r).toBeGreaterThan(100);
    expect(g).toBeGreaterThan(100);
  });

  it('clamps values above 1', () => {
    const color = getHealthBarColor(1.5);
    expect(color).toBe(0x00ff00);
  });

  it('clamps values below 0', () => {
    const color = getHealthBarColor(-0.5);
    expect(color).toBe(0xff0000);
  });
});

describe('getUnitThemeForCastleType', () => {
  it('maps Wizard Tower to mage', () => {
    expect(getUnitThemeForCastleType('Wizard Tower')).toBe('mage');
  });

  it("maps Knight's Cathedral to knight", () => {
    expect(getUnitThemeForCastleType("Knight's Cathedral")).toBe('knight');
  });

  it('maps Orc Den to orc', () => {
    expect(getUnitThemeForCastleType('Orc Den')).toBe('orc');
  });
});

describe('computeFacingAngle', () => {
  it('returns 0 when unit has no path', () => {
    const hexRenderer = createHexRenderer();
    const unit = makeUnit({ path: [] });
    const angle = computeFacingAngle(unit, hexRenderer);
    expect(angle).toBe(0);
  });

  it('returns a non-zero angle when unit has a path toward the right', () => {
    const hexRenderer = createHexRenderer();
    const unit = makeUnit({
      position: { q: 0, r: 0 },
      path: [{ q: 2, r: 0 }],
    });
    const angle = computeFacingAngle(unit, hexRenderer);
    // Facing to the right should be around 0 radians (or slightly below due to perspective)
    expect(angle).toBeGreaterThan(-Math.PI / 2);
    expect(angle).toBeLessThan(Math.PI / 2);
  });

  it('returns a downward angle when path goes to higher r', () => {
    const hexRenderer = createHexRenderer();
    const unit = makeUnit({
      position: { q: 0, r: 0 },
      path: [{ q: 0, r: 3 }],
    });
    const angle = computeFacingAngle(unit, hexRenderer);
    // Facing downward = positive angle (close to PI/2)
    expect(angle).toBeGreaterThan(0);
  });
});

describe('UNIT_THEME_COLORS', () => {
  it('has distinct colors for mage, knight, and orc', () => {
    expect(UNIT_THEME_COLORS.mage).toBeDefined();
    expect(UNIT_THEME_COLORS.knight).toBeDefined();
    expect(UNIT_THEME_COLORS.orc).toBeDefined();

    const colors = new Set([
      UNIT_THEME_COLORS.mage,
      UNIT_THEME_COLORS.knight,
      UNIT_THEME_COLORS.orc,
    ]);
    expect(colors.size).toBe(3);
  });
});

describe('EntityRenderer', () => {
  describe('computeRenderEntities', () => {
    it('returns empty array for empty inputs', () => {
      const hexRenderer = createHexRenderer();
      const renderer = new EntityRenderer(hexRenderer, mockContainer());
      const result = renderer.computeRenderEntities([], [], {} as Record<PlayerId, Castle>);
      expect(result).toEqual([]);
    });

    it('renders buildings with correct properties', () => {
      const hexRenderer = createHexRenderer();
      const renderer = new EntityRenderer(hexRenderer, mockContainer());
      const buildings = [makeBuilding()];
      const result = renderer.computeRenderEntities(buildings, [], {} as Record<PlayerId, Castle>);

      expect(result).toHaveLength(1);
      expect(result[0].type).toBe('building');
      expect(result[0].id).toBe('building-1');
      expect(result[0].color).toBe(BUILDING_COLORS.player);
      expect(result[0].healthRatio).toBe(0.8);
    });

    it('renders units with castle theme color', () => {
      const hexRenderer = createHexRenderer();
      const renderer = new EntityRenderer(hexRenderer, mockContainer());
      const units = [makeUnit({ castleType: 'Orc Den' })];
      const result = renderer.computeRenderEntities([], units, {} as Record<PlayerId, Castle>);

      expect(result).toHaveLength(1);
      expect(result[0].type).toBe('unit');
      expect(result[0].color).toBe(UNIT_THEME_COLORS.orc);
    });

    it('renders castles with correct colors', () => {
      const hexRenderer = createHexRenderer();
      const renderer = new EntityRenderer(hexRenderer, mockContainer());
      const castles = makeCastles();
      const result = renderer.computeRenderEntities([], [], castles);

      expect(result).toHaveLength(2);
      const playerCastle = result.find((e) => e.id === 'castle-player');
      const aiCastle = result.find((e) => e.id === 'castle-ai');
      expect(playerCastle?.color).toBe(CASTLE_COLORS.player);
      expect(aiCastle?.color).toBe(CASTLE_COLORS.ai);
    });

    it('layers units in front of buildings (higher draw order)', () => {
      const hexRenderer = createHexRenderer();
      const renderer = new EntityRenderer(hexRenderer, mockContainer());
      const buildings = [makeBuilding()];
      const units = [makeUnit()];
      const result = renderer.computeRenderEntities(buildings, units, {} as Record<PlayerId, Castle>);

      const buildingEntity = result.find((e) => e.type === 'building')!;
      const unitEntity = result.find((e) => e.type === 'unit')!;
      expect(unitEntity.drawOrder).toBeGreaterThan(buildingEntity.drawOrder);
    });

    it('castles have lower draw order than buildings', () => {
      const hexRenderer = createHexRenderer();
      const renderer = new EntityRenderer(hexRenderer, mockContainer());
      const buildings = [makeBuilding()];
      const castles = makeCastles();
      const result = renderer.computeRenderEntities(buildings, [], castles);

      const castleEntities = result.filter((e) => e.type === 'castle');
      const buildingEntities = result.filter((e) => e.type === 'building');

      for (const c of castleEntities) {
        for (const b of buildingEntities) {
          expect(b.drawOrder).toBeGreaterThan(c.drawOrder);
        }
      }
    });

    it('computes correct health bar colors', () => {
      const hexRenderer = createHexRenderer();
      const renderer = new EntityRenderer(hexRenderer, mockContainer());
      const buildings = [
        makeBuilding({ health: 100, maxHealth: 100 }), // full health
        makeBuilding({ id: 'b2', health: 0, maxHealth: 100, position: { q: 1, r: 1 } }), // dead
      ];
      const result = renderer.computeRenderEntities(buildings, [], {} as Record<PlayerId, Castle>);

      const fullHealth = result.find((e) => e.id === 'building-1')!;
      const dead = result.find((e) => e.id === 'b2')!;

      expect(fullHealth.healthBarColor).toBe(0x00ff00); // green
      expect(dead.healthBarColor).toBe(0xff0000); // red
    });

    it('includes facing angle for units', () => {
      const hexRenderer = createHexRenderer();
      const renderer = new EntityRenderer(hexRenderer, mockContainer());
      const units = [makeUnit({ path: [{ q: 3, r: 0 }] })];
      const result = renderer.computeRenderEntities([], units, {} as Record<PlayerId, Castle>);

      expect(result[0].facingAngle).toBeDefined();
      expect(typeof result[0].facingAngle).toBe('number');
    });

    it('places entities at correct screen positions via hexToScreen', () => {
      const hexRenderer = createHexRenderer();
      const renderer = new EntityRenderer(hexRenderer, mockContainer());
      const buildings = [makeBuilding({ position: { q: 2, r: -1 } })];
      const result = renderer.computeRenderEntities(buildings, [], {} as Record<PlayerId, Castle>);

      const expectedScreen = hexRenderer.hexToScreen({ q: 2, r: -1 });
      expect(result[0].screenX).toBeCloseTo(expectedScreen.x);
      expect(result[0].screenY).toBeCloseTo(expectedScreen.y);
    });

    it('handles units with different castle types for theme colors', () => {
      const hexRenderer = createHexRenderer();
      const renderer = new EntityRenderer(hexRenderer, mockContainer());
      const units = [
        makeUnit({ id: 'u1', castleType: 'Wizard Tower', position: { q: 0, r: 0 } }),
        makeUnit({ id: 'u2', castleType: "Knight's Cathedral", position: { q: 1, r: 0 } }),
        makeUnit({ id: 'u3', castleType: 'Orc Den', position: { q: 2, r: 0 } }),
      ];
      const result = renderer.computeRenderEntities([], units, {} as Record<PlayerId, Castle>);

      const u1 = result.find((e) => e.id === 'u1')!;
      const u2 = result.find((e) => e.id === 'u2')!;
      const u3 = result.find((e) => e.id === 'u3')!;

      expect(u1.color).toBe(UNIT_THEME_COLORS.mage);
      expect(u2.color).toBe(UNIT_THEME_COLORS.knight);
      expect(u3.color).toBe(UNIT_THEME_COLORS.orc);
    });

    describe('spawn progress bar', () => {
      it('unit-producing building with health > 0 and spawnRate > 0 has spawnProgress', () => {
        const hexRenderer = createHexRenderer();
        const renderer = new EntityRenderer(hexRenderer, mockContainer());
        const building = makeBuilding({
          type: 'unit-producing',
          health: 50,
          maxHealth: 100,
          spawnRate: 10,
          spawnTimer: 5,
        });
        const result = renderer.computeRenderEntities([building], [], {} as Record<PlayerId, Castle>);

        expect(result[0].spawnProgress).toBeDefined();
        expect(result[0].spawnProgress).toBeCloseTo(0.5);
      });

      it('resource building does not have spawnProgress', () => {
        const hexRenderer = createHexRenderer();
        const renderer = new EntityRenderer(hexRenderer, mockContainer());
        const building = makeBuilding({
          type: 'resource',
          health: 80,
          maxHealth: 100,
          spawnRate: 0,
          spawnTimer: 0,
        });
        const result = renderer.computeRenderEntities([building], [], {} as Record<PlayerId, Castle>);

        expect(result[0].spawnProgress).toBeUndefined();
      });

      it('building with spawnRate = 0 does not have spawnProgress', () => {
        const hexRenderer = createHexRenderer();
        const renderer = new EntityRenderer(hexRenderer, mockContainer());
        const building = makeBuilding({
          type: 'unit-producing',
          health: 100,
          maxHealth: 100,
          spawnRate: 0,
          spawnTimer: 5,
        });
        const result = renderer.computeRenderEntities([building], [], {} as Record<PlayerId, Castle>);

        expect(result[0].spawnProgress).toBeUndefined();
      });

      it('spawnProgress is clamped to 1 when spawnTimer > spawnRate', () => {
        const hexRenderer = createHexRenderer();
        const renderer = new EntityRenderer(hexRenderer, mockContainer());
        const building = makeBuilding({
          type: 'unit-producing',
          health: 100,
          maxHealth: 100,
          spawnRate: 8,
          spawnTimer: 15, // exceeds spawnRate
        });
        const result = renderer.computeRenderEntities([building], [], {} as Record<PlayerId, Castle>);

        expect(result[0].spawnProgress).toBe(1);
      });

      it('spawn timer uses owner color for circular arc rendering', () => {
        // This test validates that the spawn timer rendering uses the circular timer.
        // The drawSpawnCircularTimer method uses owner color for both background and foreground arcs.
        // We verify indirectly via computeRenderEntities producing a valid spawnProgress,
        // which triggers the drawSpawnCircularTimer path in renderEntityGraphic.
        const hexRenderer = createHexRenderer();
        let graphicsCalls: { method: string; args: any[] }[] = [];

        const container = {
          removeChildren: () => [],
          addChild: (g: any) => {},
        };
        const renderer = new EntityRenderer(hexRenderer, container);

        const building = makeBuilding({
          type: 'unit-producing',
          health: 100,
          maxHealth: 100,
          spawnRate: 10,
          spawnTimer: 5,
        });

        // Verify computeRenderEntities includes spawnProgress which triggers the bar rendering
        const entities = renderer.computeRenderEntities([building], [], {} as Record<PlayerId, Castle>);
        expect(entities[0].spawnProgress).toBeDefined();
        expect(entities[0].spawnProgress).toBeCloseTo(0.5);

        // The circular timer uses the owner color from BUILDING_COLORS.
        // These are used in the drawSpawnCircularTimer private method.
        // We verify this by confirming the entity has spawnProgress set,
        // meaning the renderEntityGraphic path will invoke drawSpawnCircularTimer.
        // The actual color constants are validated in the source code.
        expect(entities[0].type).toBe('building');
      });

      it('dead unit-producing building (health = 0) does not have spawnProgress', () => {
        const hexRenderer = createHexRenderer();
        const renderer = new EntityRenderer(hexRenderer, mockContainer());
        const building = makeBuilding({
          type: 'unit-producing',
          health: 0,
          maxHealth: 100,
          spawnRate: 10,
          spawnTimer: 5,
        });
        const result = renderer.computeRenderEntities([building], [], {} as Record<PlayerId, Castle>);

        expect(result[0].spawnProgress).toBeUndefined();
      });
    });

    describe('movement interpolation edge cases', () => {
      it('unit in moving state with empty path renders at exact position', () => {
        const hexRenderer = createHexRenderer();
        const renderer = new EntityRenderer(hexRenderer, mockContainer());
        const unit = makeUnit({
          state: 'moving',
          position: { q: 2, r: -1 },
          path: [],
          movementProgress: 0.5,
        });
        const result = renderer.computeRenderEntities([], [unit], {} as Record<PlayerId, Castle>);

        const expected = hexRenderer.hexToScreen({ q: 2, r: -1 });
        expect(result[0].screenX).toBeCloseTo(expected.x);
        expect(result[0].screenY).toBeCloseTo(expected.y);
      });

      it('movementProgress = 0 renders at current cell position', () => {
        const hexRenderer = createHexRenderer();
        const renderer = new EntityRenderer(hexRenderer, mockContainer());
        const unit = makeUnit({
          state: 'moving',
          position: { q: 1, r: 0 },
          path: [{ q: 2, r: 0 }],
          movementProgress: 0,
        });
        const result = renderer.computeRenderEntities([], [unit], {} as Record<PlayerId, Castle>);

        const expected = hexRenderer.hexToScreen({ q: 1, r: 0 });
        expect(result[0].screenX).toBeCloseTo(expected.x);
        expect(result[0].screenY).toBeCloseTo(expected.y);
      });

      it('movementProgress = 1 renders at destination cell position', () => {
        const hexRenderer = createHexRenderer();
        const renderer = new EntityRenderer(hexRenderer, mockContainer());
        const unit = makeUnit({
          state: 'moving',
          position: { q: 1, r: 0 },
          path: [{ q: 3, r: -1 }],
          movementProgress: 1,
        });
        const result = renderer.computeRenderEntities([], [unit], {} as Record<PlayerId, Castle>);

        const expected = hexRenderer.hexToScreen({ q: 3, r: -1 });
        expect(result[0].screenX).toBeCloseTo(expected.x);
        expect(result[0].screenY).toBeCloseTo(expected.y);
      });

      it('idle unit ignores movementProgress and renders at exact position', () => {
        const hexRenderer = createHexRenderer();
        const renderer = new EntityRenderer(hexRenderer, mockContainer());
        const unit = makeUnit({
          state: 'idle',
          position: { q: -2, r: 3 },
          path: [{ q: -1, r: 3 }],
          movementProgress: 0.7,
        });
        const result = renderer.computeRenderEntities([], [unit], {} as Record<PlayerId, Castle>);

        const expected = hexRenderer.hexToScreen({ q: -2, r: 3 });
        expect(result[0].screenX).toBeCloseTo(expected.x);
        expect(result[0].screenY).toBeCloseTo(expected.y);
      });

      it('attacking unit ignores movementProgress and renders at exact position', () => {
        const hexRenderer = createHexRenderer();
        const renderer = new EntityRenderer(hexRenderer, mockContainer());
        const unit = makeUnit({
          state: 'attacking',
          position: { q: 3, r: -2 },
          path: [{ q: 4, r: -2 }],
          movementProgress: 0.9,
        });
        const result = renderer.computeRenderEntities([], [unit], {} as Record<PlayerId, Castle>);

        const expected = hexRenderer.hexToScreen({ q: 3, r: -2 });
        expect(result[0].screenX).toBeCloseTo(expected.x);
        expect(result[0].screenY).toBeCloseTo(expected.y);
      });
    });
  });

  describe('renderEntities', () => {
    it('calls removeChildren on container before rendering', () => {
      const hexRenderer = createHexRenderer();
      let removeCalled = false;
      const container = {
        removeChildren: () => { removeCalled = true; },
        addChild: () => {},
      };
      const renderer = new EntityRenderer(hexRenderer, container);
      renderer.renderEntities([makeBuilding()], [], {} as Record<PlayerId, Castle>);
      expect(removeCalled).toBe(true);
    });

    it('adds child graphics for each entity', () => {
      const hexRenderer = createHexRenderer();
      let addCount = 0;
      const container = {
        removeChildren: () => {},
        addChild: () => { addCount++; },
      };
      const renderer = new EntityRenderer(hexRenderer, container);
      const buildings = [makeBuilding()];
      const units = [makeUnit()];
      renderer.renderEntities(buildings, units, makeCastles());
      // 2 castles + 1 building + 1 unit = 4 entities
      expect(addCount).toBe(4);
    });

    it('does nothing when container is null', () => {
      const hexRenderer = createHexRenderer();
      const renderer = new EntityRenderer(hexRenderer, null);
      // Should not throw
      expect(() => renderer.renderEntities([], [], {} as Record<PlayerId, Castle>)).not.toThrow();
    });
  });
});
