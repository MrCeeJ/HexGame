import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GameLoop, GameSystem } from './game-loop';
import { GameState } from './types';
import { TICK_DURATION } from './constants';

/**
 * Creates a minimal GameState for testing purposes.
 */
function createTestState(): GameState {
  return {
    board: {
      mapId: 'test-map',
      size: 7,
      cells: new Map(),
      playerTerritory: new Set(),
      aiTerritory: new Set(),
    },
    players: {
      player: {
        id: 'player',
        resources: { Food: 0, Wood: 0, Stone: 0, Metal: 0, Gold: 0, Mana: 0 },
        hand: [],
        deck: [],
        castle: { id: 'player-castle', owner: 'player', position: { q: 0, r: 0 }, health: 100, maxHealth: 100, castleType: 'Wizard Tower' },
        castleType: { name: 'Wizard Tower', startingHealth: 800, unitTheme: 'mage', startingResources: {}, passiveProduction: {}, passiveBonus: { target: 'buildings', property: 'harvestRate', modifier: { type: 'multiplier', value: 1.25 } }, drawRate: 12 },
        drawTimer: 0,
        passiveProductionActive: true,
      },
      ai: {
        id: 'ai',
        resources: { Food: 0, Wood: 0, Stone: 0, Metal: 0, Gold: 0, Mana: 0 },
        hand: [],
        deck: [],
        castle: { id: 'ai-castle', owner: 'ai', position: { q: 0, r: 6 }, health: 100, maxHealth: 100, castleType: 'Orc Den' },
        castleType: { name: 'Orc Den', startingHealth: 700, unitTheme: 'orc', startingResources: {}, passiveProduction: {}, passiveBonus: { target: 'units', property: 'attackDamage', modifier: { type: 'multiplier', value: 1.25 } }, drawRate: 7 },
        drawTimer: 0,
        passiveProductionActive: true,
      },
    },
    buildings: [],
    units: [],
    tickCount: 0,
    elapsedTime: 0,
    status: 'active',
    winner: null,
    matchStatistics: {
      player: { buildingsProduced: 0, unitsProduced: 0, totalDamageDealt: 0 },
      ai: { buildingsProduced: 0, unitsProduced: 0, totalDamageDealt: 0 },
    },
  };
}

/**
 * Creates a mock system that records calls and optionally transforms state.
 */
function createMockSystem(name: string, calls: string[]): GameSystem {
  return {
    update(state: GameState, _tickDelta: number): GameState {
      calls.push(name);
      return state;
    },
  };
}

describe('GameLoop', () => {
  let rafCallbacks: ((time: number) => void)[];
  let rafId: number;
  let originalRaf: typeof globalThis.requestAnimationFrame;
  let originalCaf: typeof globalThis.cancelAnimationFrame;
  let originalPerformanceNow: typeof performance.now;

  beforeEach(() => {
    rafCallbacks = [];
    rafId = 0;

    originalRaf = globalThis.requestAnimationFrame;
    originalCaf = globalThis.cancelAnimationFrame;
    originalPerformanceNow = performance.now;

    // Mock requestAnimationFrame to capture callbacks
    globalThis.requestAnimationFrame = vi.fn((cb: FrameRequestCallback) => {
      rafCallbacks.push(cb as (time: number) => void);
      return ++rafId;
    });

    globalThis.cancelAnimationFrame = vi.fn();

    // Mock performance.now
    vi.spyOn(performance, 'now').mockReturnValue(0);
  });

  afterEach(() => {
    globalThis.requestAnimationFrame = originalRaf;
    globalThis.cancelAnimationFrame = originalCaf;
    vi.restoreAllMocks();
  });

  /**
   * Simulate a frame at the given time (ms).
   */
  function simulateFrame(timeMs: number): void {
    const cb = rafCallbacks.pop();
    if (cb) cb(timeMs);
  }

  describe('constructor', () => {
    it('initializes with the provided state and systems', () => {
      const state = createTestState();
      const systems: GameSystem[] = [];
      const loop = new GameLoop(state, systems);

      expect(loop.getState()).toBe(state);
    });
  });

  describe('start/stop', () => {
    it('requests an animation frame on start', () => {
      const loop = new GameLoop(createTestState(), []);
      loop.start();

      expect(globalThis.requestAnimationFrame).toHaveBeenCalledOnce();
    });

    it('does nothing if already running', () => {
      const loop = new GameLoop(createTestState(), []);
      loop.start();
      loop.start(); // second call should be a no-op

      expect(globalThis.requestAnimationFrame).toHaveBeenCalledOnce();
    });

    it('cancels animation frame on stop', () => {
      const loop = new GameLoop(createTestState(), []);
      loop.start();
      loop.stop();

      expect(globalThis.cancelAnimationFrame).toHaveBeenCalled();
    });

    it('stops processing frames after stop is called', () => {
      const calls: string[] = [];
      const system = createMockSystem('test', calls);
      const loop = new GameLoop(createTestState(), [system]);

      vi.spyOn(performance, 'now').mockReturnValue(0);
      loop.start();
      loop.stop();

      // Even if we try to simulate a frame, it should not process
      simulateFrame(1000);
      expect(calls).toHaveLength(0);
    });
  });

  describe('simulation ticks', () => {
    it('runs one tick after TICK_DURATION seconds', () => {
      const calls: string[] = [];
      const system = createMockSystem('sys', calls);
      const loop = new GameLoop(createTestState(), [system]);

      vi.spyOn(performance, 'now').mockReturnValue(0);
      loop.start();

      // Simulate a frame at exactly TICK_DURATION * 1000 ms
      simulateFrame(TICK_DURATION * 1000);

      expect(calls).toHaveLength(1);
      expect(loop.getState().tickCount).toBe(1);
      expect(loop.getState().elapsedTime).toBeCloseTo(TICK_DURATION);
    });

    it('runs multiple ticks when frame time spans multiple tick durations', () => {
      const calls: string[] = [];
      const system = createMockSystem('sys', calls);
      const loop = new GameLoop(createTestState(), [system]);

      vi.spyOn(performance, 'now').mockReturnValue(0);
      loop.start();

      // Frame after 3 tick durations
      simulateFrame(TICK_DURATION * 3 * 1000);

      expect(calls).toHaveLength(3);
      expect(loop.getState().tickCount).toBe(3);
      expect(loop.getState().elapsedTime).toBeCloseTo(TICK_DURATION * 3);
    });

    it('does not run a tick if less than TICK_DURATION has passed', () => {
      const calls: string[] = [];
      const system = createMockSystem('sys', calls);
      const loop = new GameLoop(createTestState(), [system]);

      vi.spyOn(performance, 'now').mockReturnValue(0);
      loop.start();

      // Frame after half a tick duration
      simulateFrame((TICK_DURATION * 1000) / 2);

      expect(calls).toHaveLength(0);
      expect(loop.getState().tickCount).toBe(0);
    });

    it('accumulates partial time across frames', () => {
      const calls: string[] = [];
      const system = createMockSystem('sys', calls);
      const loop = new GameLoop(createTestState(), [system]);

      vi.spyOn(performance, 'now').mockReturnValue(0);
      loop.start();

      // First frame: 300ms (less than TICK_DURATION of 500ms)
      simulateFrame(300);
      expect(calls).toHaveLength(0);

      // Second frame: 300ms more (total accumulated: 600ms >= 500ms)
      simulateFrame(600);
      expect(calls).toHaveLength(1);
      expect(loop.getState().tickCount).toBe(1);
    });
  });

  describe('frame drop handling', () => {
    it('caps simulation ticks at MAX_TICKS_PER_FRAME (5)', () => {
      const calls: string[] = [];
      const system = createMockSystem('sys', calls);
      const loop = new GameLoop(createTestState(), [system]);

      vi.spyOn(performance, 'now').mockReturnValue(0);
      loop.start();

      // Simulate a massive frame drop: 10 tick durations worth of time
      simulateFrame(TICK_DURATION * 10 * 1000);

      // Should be capped at 5 ticks
      expect(calls).toHaveLength(5);
      expect(loop.getState().tickCount).toBe(5);
    });

    it('does not lose simulation accuracy under normal frame drops', () => {
      const calls: string[] = [];
      const system = createMockSystem('sys', calls);
      const loop = new GameLoop(createTestState(), [system]);

      vi.spyOn(performance, 'now').mockReturnValue(0);
      loop.start();

      // 4 ticks worth of time (within MAX_TICKS_PER_FRAME)
      simulateFrame(TICK_DURATION * 4 * 1000);

      expect(calls).toHaveLength(4);
      expect(loop.getState().tickCount).toBe(4);
      expect(loop.getState().elapsedTime).toBeCloseTo(TICK_DURATION * 4);
    });
  });

  describe('system execution order', () => {
    it('executes systems in the order they were provided', () => {
      const calls: string[] = [];
      const systems: GameSystem[] = [
        createMockSystem('Resource', calls),
        createMockSystem('Building', calls),
        createMockSystem('Draw', calls),
        createMockSystem('AI', calls),
        createMockSystem('Pathfinding', calls),
        createMockSystem('Movement', calls),
        createMockSystem('Combat', calls),
        createMockSystem('Destruction', calls),
        createMockSystem('WinCondition', calls),
      ];

      const loop = new GameLoop(createTestState(), systems);

      vi.spyOn(performance, 'now').mockReturnValue(0);
      loop.start();
      simulateFrame(TICK_DURATION * 1000);

      expect(calls).toEqual([
        'Resource',
        'Building',
        'Draw',
        'AI',
        'Pathfinding',
        'Movement',
        'Combat',
        'Destruction',
        'WinCondition',
      ]);
    });

    it('passes TICK_DURATION to each system update', () => {
      const receivedDeltas: number[] = [];
      const system: GameSystem = {
        update(state: GameState, tickDelta: number): GameState {
          receivedDeltas.push(tickDelta);
          return state;
        },
      };

      const loop = new GameLoop(createTestState(), [system]);

      vi.spyOn(performance, 'now').mockReturnValue(0);
      loop.start();
      simulateFrame(TICK_DURATION * 2 * 1000);

      expect(receivedDeltas).toEqual([TICK_DURATION, TICK_DURATION]);
    });
  });

  describe('render callback', () => {
    it('calls the render callback each frame with state and interpolation', () => {
      const renderCalls: { interpolation: number }[] = [];
      const loop = new GameLoop(createTestState(), []);

      loop.onRender((_state, interpolation) => {
        renderCalls.push({ interpolation });
      });

      vi.spyOn(performance, 'now').mockReturnValue(0);
      loop.start();

      // Frame at 250ms (half a tick) - interpolation should be ~0.5
      simulateFrame(250);

      expect(renderCalls).toHaveLength(1);
      expect(renderCalls[0].interpolation).toBeCloseTo(0.5, 1);
    });

    it('provides interpolation of 0 immediately after a tick', () => {
      const renderCalls: { interpolation: number }[] = [];
      const loop = new GameLoop(createTestState(), []);

      loop.onRender((_state, interpolation) => {
        renderCalls.push({ interpolation });
      });

      vi.spyOn(performance, 'now').mockReturnValue(0);
      loop.start();

      // Frame at exactly TICK_DURATION (500ms) - tick fires, accumulator resets to 0
      simulateFrame(TICK_DURATION * 1000);

      expect(renderCalls).toHaveLength(1);
      expect(renderCalls[0].interpolation).toBeCloseTo(0);
    });

    it('does not call render callback if none is registered', () => {
      const loop = new GameLoop(createTestState(), []);

      vi.spyOn(performance, 'now').mockReturnValue(0);
      loop.start();

      // Should not throw
      expect(() => simulateFrame(250)).not.toThrow();
    });
  });

  describe('getState', () => {
    it('returns the state with updated tickCount and elapsedTime after ticks', () => {
      const loop = new GameLoop(createTestState(), []);

      vi.spyOn(performance, 'now').mockReturnValue(0);
      loop.start();
      simulateFrame(TICK_DURATION * 5 * 1000);

      const state = loop.getState();
      expect(state.tickCount).toBe(5);
      expect(state.elapsedTime).toBeCloseTo(TICK_DURATION * 5);
    });
  });

  describe('waiting-for-first-card pause', () => {
    function createWaitingState(): GameState {
      const state = createTestState();
      state.status = 'waiting-for-first-card';
      return state;
    }

    it('does not execute systems when status is waiting-for-first-card', () => {
      const calls: string[] = [];
      const system = createMockSystem('sys', calls);
      const loop = new GameLoop(createWaitingState(), [system]);

      vi.spyOn(performance, 'now').mockReturnValue(0);
      loop.start();

      // Simulate multiple ticks worth of time
      simulateFrame(TICK_DURATION * 3 * 1000);

      expect(calls).toHaveLength(0);
    });

    it('keeps tickCount at 0 while waiting-for-first-card', () => {
      const loop = new GameLoop(createWaitingState(), []);

      vi.spyOn(performance, 'now').mockReturnValue(0);
      loop.start();
      simulateFrame(TICK_DURATION * 5 * 1000);

      expect(loop.getState().tickCount).toBe(0);
    });

    it('keeps elapsedTime at 0 while waiting-for-first-card', () => {
      const loop = new GameLoop(createWaitingState(), []);

      vi.spyOn(performance, 'now').mockReturnValue(0);
      loop.start();
      simulateFrame(TICK_DURATION * 5 * 1000);

      expect(loop.getState().elapsedTime).toBe(0);
    });

    it('still calls render callback while waiting-for-first-card', () => {
      const renderCalls: { interpolation: number }[] = [];
      const loop = new GameLoop(createWaitingState(), []);

      loop.onRender((_state, interpolation) => {
        renderCalls.push({ interpolation });
      });

      vi.spyOn(performance, 'now').mockReturnValue(0);
      loop.start();
      simulateFrame(250);

      expect(renderCalls).toHaveLength(1);
      expect(renderCalls[0].interpolation).toBe(0);
    });

    it('resumes ticking when status transitions to active', () => {
      const calls: string[] = [];
      const system = createMockSystem('sys', calls);
      const state = createWaitingState();
      const loop = new GameLoop(state, [system]);

      vi.spyOn(performance, 'now').mockReturnValue(0);
      loop.start();

      // First frame while waiting - no ticks
      simulateFrame(TICK_DURATION * 2 * 1000);
      expect(calls).toHaveLength(0);
      expect(loop.getState().tickCount).toBe(0);

      // Transition state to active (simulating first card play)
      loop.getState().status = 'active';

      // Next frame - should now process ticks
      simulateFrame(TICK_DURATION * 2 * 1000 + TICK_DURATION * 1000);
      expect(calls).toHaveLength(1);
      expect(loop.getState().tickCount).toBe(1);
    });

    it('does not accumulate time while waiting, so no burst of ticks after transition', () => {
      const calls: string[] = [];
      const system = createMockSystem('sys', calls);
      const state = createWaitingState();
      const loop = new GameLoop(state, [system]);

      vi.spyOn(performance, 'now').mockReturnValue(0);
      loop.start();

      // Wait for a long time while paused
      simulateFrame(TICK_DURATION * 10 * 1000);
      expect(calls).toHaveLength(0);

      // Transition to active
      loop.getState().status = 'active';

      // Next frame with just one tick's worth of time
      simulateFrame(TICK_DURATION * 10 * 1000 + TICK_DURATION * 1000);
      expect(calls).toHaveLength(1); // only 1 tick, not a burst
    });
  });
});
