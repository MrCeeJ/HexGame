import { GameState } from './types';
import { TICK_DURATION } from './constants';

/**
 * Interface for game systems that process state each simulation tick.
 * Each system receives the current state and tick duration, returning updated state.
 */
export interface GameSystem {
  update(state: GameState, tickDelta: number): GameState;
}

/**
 * Maximum number of simulation ticks to process per frame.
 * Prevents a "spiral of death" when frame time exceeds real-time processing capacity.
 */
const MAX_TICKS_PER_FRAME = 5;

/**
 * GameLoop manages the fixed-timestep simulation and render loop.
 *
 * - Simulation runs at a fixed 0.5s tick interval (TICK_DURATION).
 * - Render fires each animation frame with an interpolation factor (0-1).
 * - Frame drops are handled by catching up multiple ticks, capped at MAX_TICKS_PER_FRAME.
 *
 * Validates: Requirements 4.6, 5.2, 9.3
 */
export class GameLoop {
  private systems: GameSystem[];
  private state: GameState;
  private accumulator: number;
  private lastFrameTime: number;
  private running: boolean;
  private renderCallback: ((state: GameState, interpolation: number) => void) | null;
  private animationFrameId: number | null;

  constructor(initialState: GameState, systems: GameSystem[]) {
    this.systems = systems;
    this.state = initialState;
    this.accumulator = 0;
    this.lastFrameTime = 0;
    this.running = false;
    this.renderCallback = null;
    this.animationFrameId = null;
  }

  /**
   * Start the game loop. Begins requesting animation frames and processing simulation ticks.
   */
  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastFrameTime = performance.now();
    this.accumulator = 0;
    this.animationFrameId = requestAnimationFrame((time) => this.frame(time));
  }

  /**
   * Stop the game loop. Cancels pending animation frames.
   */
  stop(): void {
    this.running = false;
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
  }

  /**
   * Returns the current game state.
   */
  getState(): GameState {
    return this.state;
  }

  /**
   * Register a render callback that fires each animation frame.
   * The callback receives the current state and an interpolation factor (0-1)
   * representing progress between the last simulation tick and the next.
   */
  onRender(callback: (state: GameState, interpolation: number) => void): void {
    this.renderCallback = callback;
  }

  /**
   * Main frame handler called by requestAnimationFrame.
   * Accumulates elapsed time, runs simulation ticks as needed, then renders.
   * When status is 'waiting-for-first-card', the simulation is paused:
   * no time accumulates, no ticks execute, but rendering continues.
   */
  private frame(currentTime: number): void {
    if (!this.running) return;

    const frameTime = (currentTime - this.lastFrameTime) / 1000; // convert ms to seconds
    this.lastFrameTime = currentTime;

    // Only accumulate and process ticks when the simulation is active
    if (this.state.status !== 'waiting-for-first-card') {
      // Accumulate time, but cap to prevent spiral of death
      this.accumulator += frameTime;
      const maxAccumulator = TICK_DURATION * MAX_TICKS_PER_FRAME;
      if (this.accumulator > maxAccumulator) {
        this.accumulator = maxAccumulator;
      }

      // Run simulation ticks for all accumulated time
      while (this.accumulator >= TICK_DURATION) {
        this.tick();
        this.accumulator -= TICK_DURATION;
      }
    }

    // Calculate interpolation factor (0-1) for smooth rendering between ticks
    const interpolation = this.state.status === 'waiting-for-first-card'
      ? 0
      : this.accumulator / TICK_DURATION;

    // Fire render callback in all states (render loop always runs)
    if (this.renderCallback) {
      this.renderCallback(this.state, interpolation);
    }

    // Request next frame
    this.animationFrameId = requestAnimationFrame((time) => this.frame(time));
  }

  /**
   * Execute one simulation tick: run all systems in order, then increment tick counters.
   */
  private tick(): void {
    // Execute systems in order
    for (const system of this.systems) {
      this.state = system.update(this.state, TICK_DURATION);
    }

    // Update tick tracking
    this.state.tickCount++;
    this.state.elapsedTime += TICK_DURATION;
  }
}
