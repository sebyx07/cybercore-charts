/**
 * CyberCore Charts - Zoom Chart
 * Which part of the x axis a line chart shows, and the gestures and keys that change it.
 */

import { shareRange } from '../features/sync';
import { followView } from '../features/zoom';
import { isShortcut } from '../utils/a11y';
import { clamp, lerp } from '../utils/math';
import { createPath, setAttributes } from '../utils/svg';
import { uiColors } from '../utils/theme';

import { CartesianChart } from './CartesianChart';
import { span, XAxis } from './xAxis';

import type { ChartItem } from './BaseChart';
import type { SharedRange } from '../features/sync';
import type { Span, X } from './xAxis';
import type { ChartPadding, DataPoint, LineChartOptions, ZoomEventData } from '../types';

/** Pixels a press may move and still be a click */
const SLACK = 4;
/** Size of the button that resets a zoom: the least a finger can hit */
const BUTTON = 24;
/** Milliseconds after which a wheel that stands still has ended its gesture */
const WHEEL_REST = 200;

/** A mark that stands for a point */
interface PointItem extends ChartItem {
  datum: DataPoint;
}

/** A pointer that is down */
interface Press {
  id: number;
  x: number;
  /** Where it went down on the axis */
  place: number;
  pan: boolean;
  /** Where it is now; NaN until it has moved */
  to: number;
}

/**
 * Base class of LineChart
 */
export abstract class ZoomChart<
  TOptions extends LineChartOptions,
> extends CartesianChart<TOptions> {
  /** @internal */
  protected axisX = new XAxis([]);
  /** @internal The part of the axis that is shown: null for all of it */
  protected zoomView: Span | null = null;
  /** @internal x values that left at the start: the names on a zoomed axis stay on theirs */
  protected zoomGone = 0;
  /** @internal Button that shows everything again */
  protected zoomButton: SVGElement | null = null;

  private zoomListens = false;
  private zoomPress: Press | null = null;
  /** Layers of the range that is dragged over */
  private zoomLayers: SVGGElement[] = [];
  private zoomActive = false;
  /** Whether another chart of the group moved this one last */
  private zoomLinked = false;
  private zoomTimer: ReturnType<typeof setTimeout> | undefined;
  /** What the last event said */
  private zoomTold = '';

  /** @internal Redraws the chart in place */
  protected abstract readonly drawLive: () => void;

  /** @internal Reads the x values. A zoomed view stays on its data, and so does a selection */
  protected readAxis(): void {
    const { axisX: before, zoomView: view, zoomPress: press } = this;
    const after = (this.axisX = new XAxis(this.series, this.options.xAxis));
    const gone = Math.max(0, before.indexOf(after.values[0]));
    this.xValues = after.values;
    if (view) {
      this.zoomGone += gone;
      this.zoomView = after.cut(followView(view, before, after));
    }
    if (press && after.half) {
      press.place -= gone;
      press.to -= gone;
    }
  }

  /** With `zoom`, the button has its place beside the plot, where it covers no point */
  protected override getPadding(): ChartPadding {
    const padding = super.getPadding();
    if (this.options.zoom) {
      padding.right += Math.max(0, BUTTON + 6 - (this.options.padding?.right ?? 0));
    }
    return padding;
  }

  // ==========================================================================
  // Changing the view
  // ==========================================================================

  /** @internal The part of the axis that is on screen */
  protected shownSpan(): Span {
    return this.zoomView ?? this.axisX.ends;
  }

  /** @internal Shows everything, and ends a gesture that is going on: `zoom` was switched off */
  protected endZoom(): void {
    this.zoomView = this.zoomPress = null;
    this.zoomActive = false;
  }

  /** @param linked - Another chart of the group moved, and tells the page itself */
  private setZoomView(range: Span | null, linked = false): void {
    const view = range && this.axisX.cut(range);
    if (!this.svg || String(view) === String(this.zoomView)) {
      return;
    }
    this.zoomView = view;
    this.zoomLinked = linked;
    this.queueRedraw(this.drawZoom);
    const { syncGroup } = this.options;
    if (syncGroup && !linked) {
      shareRange(syncGroup, this, view && this.axisX.sharedRange(view));
    }
    // Last: a handler may correct the range
    this.tellZoom(linked);
  }

  /** @internal Tells the page what is shown when that changed, or when a gesture ended */
  protected tellZoom(silent?: boolean): void {
    const { axisX, zoomView, zoomActive: active } = this;
    // Without data there are no ends
    const [from = NaN, to = NaN] = axisX.rangeOf(this.shownSpan());
    const data: ZoomEventData = { from, to, zoomed: zoomView !== null, active };
    // The ends of the whole axis are no news
    const told = zoomView || active ? JSON.stringify(data) : '';
    const news = told !== this.zoomTold;
    this.zoomTold = told;
    if (news && !silent) {
      this.emit('zoom', { type: 'zoom', target: null, data });
    }
  }

  /** Shows a span, or as much more as it takes to see two points */
  private showSpan([from, to]: Span, linked?: boolean): void {
    const { half, ends } = this.axisX;
    // A fixed axis leaves some points out
    const places = this.axisX.places.filter((place) => place >= ends[0] && place <= ends[1]);
    const before = places.filter((place) => place < from);
    const after = places.filter((place) => place > to);
    const missing = 2 - (places.length - before.length - after.length);
    if (missing > 0 && from <= ends[1] && to >= ends[0]) {
      // The next one on either side, or as many as are missing where only one side has data
      from = (before.slice(after.length > 0 ? -1 : -missing)[0] ?? from) - half;
      to = (after.slice(0, before.length > 0 ? 1 : missing).pop() ?? to) + half;
    }
    this.setZoomView([from, to], linked);
  }

  /** Redraws after the view changed. The focus stays on its point, or goes to the nearest one */
  private readonly drawZoom = (): void => {
    const held = this.focusedPoint();
    const datum = held?.datum;
    this.leaveActiveItem();
    this.drawLive();
    if (held && datum) {
      const placeOf = (x: X = NaN) => this.axisX.placeOf(x);
      const away = (item: ChartItem) =>
        (item as PointItem).datum === datum ? -1 : Math.abs(placeOf(item.x) - placeOf(datum.x));
      const [nearest] = [...this.items].sort((a, b) => away(a) - away(b));
      held.element.blur();
      (nearest?.element ?? this.svg)?.focus({ preventScroll: true });
    }
    // In a gesture, or next to the chart that moves, the description can wait
    if (!this.zoomActive && !this.zoomLinked) {
      this.describeNow();
    }
  };

  private focusedPoint(): PointItem | undefined {
    return (this.items as PointItem[]).find(({ element }) => element.matches(':focus'));
  }

  /** @internal */
  linkedRange(): SharedRange | null | undefined {
    const { axisX, zoomView } = this;
    return this.options.zoom ? zoomView && axisX.sharedRange(zoomView) : undefined;
  }

  /** @internal */
  showLinkedRange(range: SharedRange | null): void {
    if (this.options.zoom) {
      this.zoomBetween(range, true);
    }
  }

  private zoomBetween(range: SharedRange | null, linked?: boolean): void {
    if (range) {
      if (this.axisX.series !== this.series) {
        // Data that is added but not drawn yet counts
        this.readAxis();
      }
      const { axisX } = this;
      const [x1, x2, start = 0, end = 0] = range;
      const [from, to] = span(axisX.placeOf(x1), axisX.placeOf(x2));
      this.showSpan([from - axisX.half + start, to + axisX.half + end], linked);
    } else {
      this.setZoomView(null, linked);
    }
  }

  /**
   * Shows the x axis from one x value to another, both included; also without the `zoom` option.
   * Numbers and dates may lie between two points. A name that the axis does not have, or a range
   * beside the axis, shows all of it.
   */
  zoomTo(from: X, to: X): void {
    this.zoomBetween([from, to]);
  }

  /**
   * Shows the whole x axis again
   */
  resetZoom(): void {
    this.setZoomView(null);
  }

  /**
   * Exports the chart as an SVG string that stands alone, without the button that ends a zoom
   */
  override toSVG(): string {
    this.settle();
    const { zoomButton } = this;
    zoomButton?.remove();
    const markup = super.toSVG();
    if (zoomButton) {
      this.svg?.append(zoomButton);
    }
    return markup;
  }

  // ==========================================================================
  // Gestures
  // ==========================================================================

  /** @internal Without marks the chart itself takes the keys that zoom */
  protected override takesKeys(): boolean {
    return super.takesKeys() || (Boolean(this.options.zoom) && this.keyboardEnabled());
  }

  /** @internal Prepares the chart for gestures; call at the end of a render */
  protected renderZoom(svg: SVGSVGElement): void {
    const { zoom, classPrefix } = this.options;
    if (zoom && !this.zoomListens) {
      this.zoomListens = true;
      this.listen(svg);
    }
    const userSelect = zoom ? 'none' : '';
    Object.assign(svg.style, {
      // Up and down, a finger scrolls the page
      touchAction: zoom ? 'pan-y pinch-zoom' : '',
      cursor: zoom ? 'crosshair' : '',
      userSelect,
      webkitUserSelect: userSelect,
    });
    svg.setAttribute('tabindex', this.takesKeys() && this.items.length === 0 ? '0' : '-1');
    this.drawSelection();

    if (!this.zoomView || !zoom) {
      this.zoomButton?.remove();
      this.zoomButton = null;
      return;
    }
    if (!this.zoomButton) {
      // Arrows to both ends
      const button = createPath(
        `M0 0H${BUTTON}V${BUTTON}H0ZM6 12H18M9 9L6 12L9 15M15 9L18 12L15 15`,
        {
          fill: uiColors.background,
          stroke: uiColors.text,
          strokeWidth: 1,
          className: `${classPrefix}__zoom-reset`,
        }
      );
      setAttributes(button, { role: 'button', 'aria-label': 'Reset zoom' });
      button.style.cursor = 'pointer';
      button.addEventListener('click', () => this.resetZoom());
      this.zoomButton = svg.appendChild(button);
    }
    const { left, top } = this.getPadding();
    const x = left + (this.frame?.width ?? 0) + 4;
    this.zoomButton.setAttribute('transform', `translate(${x}, ${top})`);
  }

  /** The range that is dragged over, up to the edges of the categories it touches */
  private selection(): Span | null {
    const { axisX, zoomPress: press } = this;
    if (!press || press.pan || Number.isNaN(press.to) || !this.options.zoom) {
      return null;
    }
    const inView = (place: number) => clamp(place, ...this.shownSpan());
    const [from, to] = span(inView(press.place), inView(press.to));
    return axisX.half ? [Math.floor(from), Math.ceil(to)] : [from, to];
  }

  private drawSelection(): void {
    const range = this.selection();
    this.zoomLayers.forEach((layer) => layer.remove());
    this.zoomLayers = this.annotationLayers(
      range ? [{ type: 'band', x: this.axisX.rangeOf(range), theme: this.options.theme }] : [],
      'zoom'
    );
    this.chartArea?.append(...this.zoomLayers);
  }

  /** The gesture is over: the page and the description get its result */
  private readonly restZoom = (): void => {
    clearTimeout(this.zoomTimer);
    if (this.zoomActive) {
      this.zoomActive = false;
      this.describeNow();
      this.tellZoom();
    }
  };

  private listen(svg: SVGSVGElement): void {
    const on = <K extends keyof SVGSVGElementEventMap>(
      type: K,
      run: (event: SVGSVGElementEventMap[K]) => void
    ) =>
      svg.addEventListener(
        type,
        (event) => {
          if (this.options.zoom) {
            run(event);
          }
        },
        // Ahead of the arrow keys that move between marks; a wheel that zooms scrolls no page
        { capture: true, passive: false }
      );
    const config = () => this.options.zoom as { drag?: string; wheel?: boolean };
    /** Place on the axis under the pointer */
    const placeAt = (event: MouseEvent) => {
      const [low, high] = this.shownSpan();
      const share = this.positionOf(event) / (this.frame?.width || 1);
      return lerp(low, high, this.axisX.flipped ? 1 - share : share);
    };
    const move = (by: number) => {
      const [low, high] = this.shownSpan();
      const { ends } = this.axisX;
      const shift = clamp(by, ends[0] - low, ends[1] - high);
      this.setZoomView([low + shift, high + shift]);
    };
    /** Moves by a share of what is shown, to the right on screen */
    const moveRight = (share: number) => {
      const [low, high] = this.shownSpan();
      move(share * (high - low) * (this.axisX.flipped ? -1 : 1));
    };
    const scale = (place: number, factor: number) => {
      const [low, high] = this.shownSpan();
      this.showSpan([place - (place - low) * factor, place + (high - place) * factor]);
    };
    /** Whether an event is of the pointer that is down, not of another finger */
    const isPress = (event: PointerEvent) => event.pointerId === this.zoomPress?.id;
    const release = () => {
      this.zoomPress = null;
      this.drawSelection();
      this.restZoom();
    };

    on('pointerdown', (event) => {
      const place = placeAt(event);
      if (event.isPrimary && !event.button && place === clamp(place, ...this.shownSpan())) {
        // A finger has no Shift key: it moves what is zoomed
        const pan = config().drag === 'pan' || event.shiftKey || event.pointerType === 'touch';
        this.zoomPress = {
          id: event.pointerId,
          x: event.clientX,
          place,
          pan: pan && this.zoomView !== null,
          to: NaN,
        };
      }
    });
    on('pointermove', (event) => {
      const { zoomPress: press } = this;
      if (!press || !isPress(event)) {
        return;
      }
      if (!event.buttons) {
        // The button went up where nobody told
        release();
      } else if (!Number.isNaN(press.to) || Math.abs(event.clientX - press.x) >= SLACK) {
        if (Number.isNaN(press.to)) {
          svg.setPointerCapture(event.pointerId);
          // The keys go on from here, and no tooltip stays in the way
          svg.focus({ preventScroll: true });
        }
        press.to = placeAt(event);
        if (press.pan) {
          this.zoomActive = true;
          move(press.place - press.to);
        } else {
          this.drawSelection();
        }
      }
    });
    on('pointerup', (event) => {
      if (isPress(event)) {
        const range = this.selection();
        release();
        if (range) {
          this.showSpan(range);
        }
      }
    });
    // The browser took the pointer: for scrolling, or with the window
    on('pointercancel', (event) => {
      if (isPress(event)) {
        release();
      }
    });
    on('lostpointercapture', (event) => {
      // A finger is captured by what it touches first, which loses it to the chart
      if (event.target === svg && isPress(event)) {
        release();
      }
    });
    on('dblclick', () => this.resetZoom());

    on('wheel', (event) => {
      const delta = (event.deltaY || event.deltaX) * (event.deltaMode ? 30 : 1);
      const scales = event.ctrlKey || event.metaKey;
      if (config().wheel === false || !(scales || (event.shiftKey && this.zoomView))) {
        return;
      }
      this.zoomActive = true;
      clearTimeout(this.zoomTimer);
      this.zoomTimer = setTimeout(this.restZoom, WHEEL_REST);
      if (scales) {
        scale(clamp(placeAt(event), ...this.shownSpan()), Math.exp(clamp(delta, -50, 50) / 100));
      } else {
        moveRight(delta / 500);
      }
      event.preventDefault();
    });

    on('keydown', (event) => {
      if (isShortcut(event) || !this.keyboardEnabled()) {
        return;
      }
      const { key } = event;
      const view = this.zoomView;
      const factor = { '+': 0.5, '=': 0.5, '-': 2, _: 2 }[key];
      const step = event.shiftKey && view && { ArrowLeft: -0.25, ArrowRight: 0.25 }[key];
      if (factor) {
        const [low, high] = this.shownSpan();
        const place = this.axisX.placeOf(this.focusedPoint()?.datum.x ?? NaN);
        scale(Number.isNaN(place) ? (low + high) / 2 : place, factor);
      } else if (step) {
        moveRight(step);
      } else if (key === 'Escape' && this.zoomPress) {
        release();
      } else if (key === 'Escape' && view && !this.activeItem) {
        // The first one dismisses the tooltip
        this.resetZoom();
      } else {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
    });
  }

  override destroy(): void {
    clearTimeout(this.zoomTimer);
    this.zoomButton = null;
    super.destroy();
  }
}
