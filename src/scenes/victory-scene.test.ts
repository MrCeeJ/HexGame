import { describe, it, expect, vi, beforeEach } from 'vitest';
import { VictoryScene, formatElapsedTime } from './victory-scene';
import type { GameResult } from './victory-scene';
import type { SceneManager } from './scene-manager';

function createMockSceneManager(): SceneManager {
  return {
    registerScene: vi.fn(),
    switchTo: vi.fn(),
    goBack: vi.fn(),
    getCurrentScene: vi.fn().mockReturnValue(null),
    getCurrentSceneName: vi.fn().mockReturnValue(null),
    update: vi.fn(),
    render: vi.fn(),
  };
}

function makeResult(overrides: Partial<GameResult> = {}): GameResult {
  return {
    winner: 'player',
    elapsedTime: 120,
    matchStatistics: {
      player: { buildingsProduced: 5, unitsProduced: 12, totalDamageDealt: 1450 },
      ai: { buildingsProduced: 3, unitsProduced: 8, totalDamageDealt: 1120 },
    },
    ...overrides,
  };
}

describe('VictoryScene', () => {
  let sceneManager: SceneManager;
  let scene: VictoryScene;

  beforeEach(() => {
    sceneManager = createMockSceneManager();
    scene = new VictoryScene(sceneManager);
  });

  describe('initialization', () => {
    it('starts with no result set', () => {
      const state = scene.getState();
      expect(state.result).toBeNull();
      expect(state.title).toBe('');
      expect(state.rows).toEqual([]);
    });

    it('has a Continue button', () => {
      const state = scene.getState();
      expect(state.buttons).toHaveLength(1);
      expect(state.buttons[0].label).toBe('Continue');
    });
  });

  describe('setResult()', () => {
    it('displays "Victory!" when player wins', () => {
      const result = makeResult({ winner: 'player' });
      scene.setResult(result);

      const state = scene.getState();
      expect(state.title).toBe('Victory!');
      expect(state.result).toEqual(result);
    });

    it('displays "Defeat!" when AI wins', () => {
      const result = makeResult({ winner: 'ai' });
      scene.setResult(result);

      expect(scene.getState().title).toBe('Defeat!');
    });

    it('displays "Draw!" on a draw', () => {
      const result = makeResult({ winner: 'draw' });
      scene.setResult(result);

      expect(scene.getState().title).toBe('Draw!');
    });

    it('generates results table rows with player and AI values', () => {
      const result = makeResult({
        elapsedTime: 272, // 04:32
        matchStatistics: {
          player: { buildingsProduced: 3, unitsProduced: 12, totalDamageDealt: 1450 },
          ai: { buildingsProduced: 5, unitsProduced: 8, totalDamageDealt: 1120 },
        },
      });

      scene.setResult(result);

      const state = scene.getState();
      expect(state.rows).toHaveLength(4);

      expect(state.rows[0]).toEqual({
        label: 'Buildings Produced',
        playerValue: '3',
        aiValue: '5',
      });
      expect(state.rows[1]).toEqual({
        label: 'Units Produced',
        playerValue: '12',
        aiValue: '8',
      });
      expect(state.rows[2]).toEqual({
        label: 'Total Damage Dealt',
        playerValue: '1450',
        aiValue: '1120',
      });
      expect(state.rows[3]).toEqual({
        label: 'Game Length',
        playerValue: '04:32',
        aiValue: '04:32',
      });
    });

    it('handles zero elapsed time', () => {
      const result = makeResult({ elapsedTime: 0 });
      scene.setResult(result);

      const state = scene.getState();
      const gameLengthRow = state.rows.find((r) => r.label === 'Game Length');
      expect(gameLengthRow?.playerValue).toBe('00:00');
      expect(gameLengthRow?.aiValue).toBe('00:00');
    });

    it('handles zero statistics', () => {
      const result = makeResult({
        matchStatistics: {
          player: { buildingsProduced: 0, unitsProduced: 0, totalDamageDealt: 0 },
          ai: { buildingsProduced: 0, unitsProduced: 0, totalDamageDealt: 0 },
        },
      });
      scene.setResult(result);

      const state = scene.getState();
      expect(state.rows[0].playerValue).toBe('0');
      expect(state.rows[0].aiValue).toBe('0');
    });
  });

  describe('results table rendering', () => {
    it('renders all four statistics rows', () => {
      scene.setResult(makeResult());
      const state = scene.getState();

      expect(state.rows).toHaveLength(4);
      expect(state.rows.map((r) => r.label)).toEqual([
        'Buildings Produced',
        'Units Produced',
        'Total Damage Dealt',
        'Game Length',
      ]);
    });

    it('displays player values on left and AI values on right', () => {
      const result = makeResult({
        matchStatistics: {
          player: { buildingsProduced: 7, unitsProduced: 15, totalDamageDealt: 2000 },
          ai: { buildingsProduced: 4, unitsProduced: 9, totalDamageDealt: 1500 },
        },
      });
      scene.setResult(result);
      const state = scene.getState();

      // Player values are in playerValue field (rendered on left)
      expect(state.rows[0].playerValue).toBe('7');
      expect(state.rows[1].playerValue).toBe('15');
      expect(state.rows[2].playerValue).toBe('2000');

      // AI values are in aiValue field (rendered on right)
      expect(state.rows[0].aiValue).toBe('4');
      expect(state.rows[1].aiValue).toBe('9');
      expect(state.rows[2].aiValue).toBe('1500');
    });

    it('displays winner indicator when player wins', () => {
      const result = makeResult({ winner: 'player' });
      scene.setResult(result);
      const state = scene.getState();

      // Winner is stored in result for rendering the star indicator
      expect(state.result?.winner).toBe('player');
      expect(state.title).toBe('Victory!');
    });

    it('displays winner indicator when AI wins', () => {
      const result = makeResult({ winner: 'ai' });
      scene.setResult(result);
      const state = scene.getState();

      expect(state.result?.winner).toBe('ai');
      expect(state.title).toBe('Defeat!');
    });

    it('shows no winner indicator for a draw', () => {
      const result = makeResult({ winner: 'draw' });
      scene.setResult(result);
      const state = scene.getState();

      // For a draw, winner is 'draw' — no star indicator rendered for either side
      expect(state.result?.winner).toBe('draw');
      expect(state.title).toBe('Draw!');
    });

    it('formats game length as mm:ss', () => {
      const result = makeResult({ elapsedTime: 272 }); // 4 min 32 sec
      scene.setResult(result);
      const state = scene.getState();

      const gameLengthRow = state.rows.find((r) => r.label === 'Game Length');
      expect(gameLengthRow?.playerValue).toBe('04:32');
      expect(gameLengthRow?.aiValue).toBe('04:32');
    });

    it('formats short game length correctly', () => {
      const result = makeResult({ elapsedTime: 65 }); // 1 min 5 sec
      scene.setResult(result);
      const state = scene.getState();

      const gameLengthRow = state.rows.find((r) => r.label === 'Game Length');
      expect(gameLengthRow?.playerValue).toBe('01:05');
      expect(gameLengthRow?.aiValue).toBe('01:05');
    });
  });

  describe('Continue button', () => {
    it('navigates to main-menu when clicked', () => {
      scene.setResult(makeResult());
      scene.handleButtonClick('Continue');

      expect(sceneManager.switchTo).toHaveBeenCalledWith('main-menu');
    });
  });

  describe('handleButtonClick', () => {
    it('does nothing for unknown button labels', () => {
      scene.handleButtonClick('Unknown');
      expect(sceneManager.switchTo).not.toHaveBeenCalled();
    });
  });

  describe('enter() and exit()', () => {
    it('can enter and exit without errors', () => {
      scene.setResult(makeResult({ winner: 'draw' }));

      expect(() => scene.enter()).not.toThrow();
      expect(() => scene.exit()).not.toThrow();
    });
  });

  describe('update()', () => {
    it('does not throw on update', () => {
      expect(() => scene.update(16)).not.toThrow();
    });
  });
});

describe('formatElapsedTime', () => {
  it('formats 0 seconds as 00:00', () => {
    expect(formatElapsedTime(0)).toBe('00:00');
  });

  it('formats 59 seconds as 00:59', () => {
    expect(formatElapsedTime(59)).toBe('00:59');
  });

  it('formats 60 seconds as 01:00', () => {
    expect(formatElapsedTime(60)).toBe('01:00');
  });

  it('formats 185 seconds as 03:05', () => {
    expect(formatElapsedTime(185)).toBe('03:05');
  });

  it('formats 3661 seconds as 61:01', () => {
    expect(formatElapsedTime(3661)).toBe('61:01');
  });

  it('floors fractional seconds', () => {
    expect(formatElapsedTime(59.9)).toBe('00:59');
  });

  it('treats negative values as 00:00', () => {
    expect(formatElapsedTime(-10)).toBe('00:00');
  });
});
