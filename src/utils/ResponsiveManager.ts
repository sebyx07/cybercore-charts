/**
 * CyberCore Charts - Responsive Manager
 * Handles responsive behavior for charts using ResizeObserver
 */

/**
 * Callback type for resize events
 */
export type ResizeCallback = (width: number, height: number) => void;

/**
 * Options for ResponsiveManager
 */
export interface ResponsiveManagerOptions {
  /**
   * Throttle interval in milliseconds (default: 16ms for ~60fps).
   * Set to 0 to disable throttling.
   */
  throttleMs?: number;
}

/**
 * Manages responsive behavior for charts using ResizeObserver
 * Follows SRP by handling only resize-related concerns
 */
export class ResponsiveManager {
  private container: HTMLElement;
  private callback: ResizeCallback;
  private enabled: boolean;
  private throttleMs: number;
  /** Ends the observation; null while there is none */
  private stop: (() => void) | null = null;
  private rafId: number | null = null;
  private pendingResize: { width: number; height: number } | null = null;
  private lastResizeTime: number = 0;

  constructor(
    container: HTMLElement,
    callback: ResizeCallback,
    enabled: boolean = false,
    options: ResponsiveManagerOptions = {}
  ) {
    this.container = container;
    this.callback = callback;
    this.enabled = enabled;
    this.throttleMs = options.throttleMs ?? 16; // Default ~60fps
  }

  /**
   * Reports a size now, or on the next frame when the last report is younger than the throttle
   * interval. A box without area (a hidden container) is not reported.
   */
  private report({ width, height }: { width: number; height: number }): void {
    if (!(width > 0 && height > 0)) {
      return;
    }
    this.pendingResize = { width, height };
    if (performance.now() - this.lastResizeTime >= this.throttleMs) {
      this.executeResize();
    } else {
      this.rafId ??= requestAnimationFrame(() => this.executeResize());
    }
  }

  /**
   * Execute the pending resize callback
   */
  private executeResize(): void {
    const size = this.pendingResize;
    this.rafId = null;
    this.pendingResize = null;
    this.lastResizeTime = performance.now();
    if (size) {
      this.callback(size.width, size.height);
    }
  }

  /**
   * Set up the ResizeObserver if responsive is enabled
   * Includes fallback for browsers without ResizeObserver support
   */
  setup(): void {
    if (!this.enabled || typeof window === 'undefined') {
      return;
    }
    if (typeof ResizeObserver === 'undefined') {
      const onResize = () => this.report(this.container.getBoundingClientRect());
      window.addEventListener('resize', onResize);
      this.stop = () => window.removeEventListener('resize', onResize);
      return;
    }
    const observer = new ResizeObserver((entries) => {
      entries.slice(0, 1).forEach((entry) => this.report(entry.contentRect));
    });
    observer.observe(this.container);
    this.stop = () => observer.disconnect();
  }

  /**
   * Enable responsive behavior
   */
  enable(): void {
    if (this.enabled) {
      return;
    }
    this.enabled = true;
    this.setup();
  }

  /**
   * Disable responsive behavior
   */
  disable(): void {
    this.destroy();
    this.enabled = false;
  }

  /**
   * Check if responsive is enabled
   */
  isEnabled(): boolean {
    return this.enabled;
  }

  /**
   * Get the current throttle interval
   */
  getThrottleMs(): number {
    return this.throttleMs;
  }

  /**
   * Set the throttle interval
   * @param ms - Throttle interval in milliseconds
   */
  setThrottleMs(ms: number): void {
    this.throttleMs = Math.max(0, ms);
  }

  /**
   * Clean up the ResizeObserver
   */
  destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.pendingResize = null;
    this.stop?.();
    this.stop = null;
  }
}
