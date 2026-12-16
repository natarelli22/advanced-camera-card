import screenfull from 'screenfull';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import {
  FULLSCREEN_MAX_HEIGHT_PROPERTY,
  MediaHeightController,
  SET_HEIGHT_DEBOUNCE_SECONDS,
} from '../../src/components-lib/media-height-controller';
import {
  callMutationHandler,
  callResizeHandler,
  MutationObserverMock,
  ResizeObserverMock,
  setScreenfulEnabled,
} from '../test-utils';
import { setLayoutSize } from './test-utils';

const cap = (px: number): string => `var(${FULLSCREEN_MAX_HEIGHT_PROPERTY}, ${px}px)`;

vi.mock('screenfull', () => ({
  default: {
    exit: vi.fn(),
    request: vi.fn(),
    off: vi.fn(),
    on: vi.fn(),
  },
}));

// @vitest-environment jsdom
describe('MediaHeightController', () => {
  beforeAll(() => {
    vi.stubGlobal('MutationObserver', MutationObserverMock);
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    Object.defineProperty(document, 'fullscreenElement', {
      value: null,
      configurable: true,
      writable: true,
    });
    setScreenfulEnabled(false);
  });

  describe('should set height', () => {
    it('should set height on selection', () => {
      const host = document.createElement('div');
      const controller = new MediaHeightController(host, 'div');

      const root = document.createElement('div');
      const child = document.createElement('div');
      setLayoutSize(child, { height: 600 });
      root.appendChild(child);

      controller.setRoot(root);

      // Calling a second time has no effect.
      controller.setRoot(root);

      controller.setSelected(0);

      vi.advanceTimersByTime(SET_HEIGHT_DEBOUNCE_SECONDS * 1000);

      expect(host.style.maxHeight).toBe(cap(600));
    });

    it('should ignore ancestor transforms when measuring the height', () => {
      const host = document.createElement('div');
      const controller = new MediaHeightController(host, 'div');

      const root = document.createElement('div');
      const child = document.createElement('div');
      setLayoutSize(child, { height: 600 });
      // A scaled-down ancestor shrinks the bounding rect but not the layout
      // height.
      child.getBoundingClientRect = vi.fn().mockReturnValue({
        height: 300,
      });
      root.appendChild(child);

      controller.setRoot(root);
      controller.setSelected(0);

      vi.advanceTimersByTime(SET_HEIGHT_DEBOUNCE_SECONDS * 1000);

      expect(host.style.maxHeight).toBe(cap(600));
    });

    it('should not set height without children', () => {
      const host = document.createElement('div');
      const controller = new MediaHeightController(host, 'div');

      const root = document.createElement('div');

      controller.setRoot(root);

      controller.setSelected(10);

      vi.advanceTimersByTime(SET_HEIGHT_DEBOUNCE_SECONDS * 1000);

      expect(host.style.maxHeight).toBe('');
    });

    it('should respond to resize observer of selected child', () => {
      const host = document.createElement('div');
      const controller = new MediaHeightController(host, 'div');

      const root = document.createElement('div');
      const child = document.createElement('div');
      root.appendChild(child);

      controller.setRoot(root);
      controller.setSelected(0);

      setLayoutSize(child, { height: 800 });

      callResizeHandler([
        {
          target: child,
          height: 800,
          width: 400,
        },
      ]);

      vi.advanceTimersByTime(SET_HEIGHT_DEBOUNCE_SECONDS * 1000);

      expect(host.style.maxHeight).toBe(cap(800));
    });

    it('should not respond to resize observer without a selected child', () => {
      const host = document.createElement('div');
      const controller = new MediaHeightController(host, 'div');

      const root = document.createElement('div');
      const child = document.createElement('div');
      root.appendChild(child);

      controller.setRoot(root);

      setLayoutSize(child, { height: 800 });

      callResizeHandler([
        {
          target: child,
          height: 800,
          width: 400,
        },
      ]);

      vi.advanceTimersByTime(SET_HEIGHT_DEBOUNCE_SECONDS * 1000);

      expect(host.style.maxHeight).toBe('');
    });

    it('should respond to new children being added', () => {
      const host = document.createElement('div');
      const controller = new MediaHeightController(host, 'div');

      const root = document.createElement('div');
      const child_0 = document.createElement('div');
      setLayoutSize(child_0, { height: 100 });
      root.appendChild(child_0);

      controller.setRoot(root);

      const child_1 = document.createElement('div');
      setLayoutSize(child_1, { height: 200 });
      root.appendChild(child_1);

      callMutationHandler();

      controller.setSelected(1);

      vi.advanceTimersByTime(SET_HEIGHT_DEBOUNCE_SECONDS * 1000);

      expect(host.style.maxHeight).toBe(cap(200));
    });

    it('should set height on recalculate', () => {
      const host = document.createElement('div');
      const controller = new MediaHeightController(host, 'div');

      const root = document.createElement('div');
      const child = document.createElement('div');
      setLayoutSize(child, { height: 700 });
      root.appendChild(child);

      controller.setRoot(root);
      controller.setSelected(0);

      vi.advanceTimersByTime(SET_HEIGHT_DEBOUNCE_SECONDS * 1000);

      expect(host.style.maxHeight).toBe(cap(700));

      setLayoutSize(child, { height: 900 });

      controller.recalculate();

      vi.advanceTimersByTime(SET_HEIGHT_DEBOUNCE_SECONDS * 1000);

      expect(host.style.maxHeight).toBe(cap(900));
    });

    it('should not set height when the selected child has no height', () => {
      const host = document.createElement('div');
      const controller = new MediaHeightController(host, 'div');

      const root = document.createElement('div');
      const child = document.createElement('div');
      setLayoutSize(child, { height: 0 });
      root.appendChild(child);

      controller.setRoot(root);
      controller.setSelected(0);

      vi.advanceTimersByTime(SET_HEIGHT_DEBOUNCE_SECONDS * 1000);

      expect(host.style.maxHeight).toBe('');
    });

    it('should allow height to shrink when selected child is shorter', () => {
      const host = document.createElement('div');
      const controller = new MediaHeightController(host, 'div');

      const root = document.createElement('div');
      const child_0 = document.createElement('div');
      setLayoutSize(child_0, { height: 750 });
      const child_1 = document.createElement('div');
      setLayoutSize(child_1, { height: 562 });
      root.appendChild(child_0);
      root.appendChild(child_1);

      controller.setRoot(root);
      controller.setSelected(0);

      vi.advanceTimersByTime(SET_HEIGHT_DEBOUNCE_SECONDS * 1000);

      expect(host.style.maxHeight).toBe(cap(750));

      controller.setSelected(1);

      vi.advanceTimersByTime(SET_HEIGHT_DEBOUNCE_SECONDS * 1000);

      expect(host.style.maxHeight).toBe(cap(562));
    });
  });

  describe('fullscreen handling', () => {
    it('should not set maxHeight when host is in fullscreen', () => {
      const host = document.createElement('div');
      document.body.appendChild(host);
      Object.defineProperty(document, 'fullscreenElement', {
        value: host,
        configurable: true,
        writable: true,
      });

      const controller = new MediaHeightController(host, 'div');
      const root = document.createElement('div');
      const child = document.createElement('div');
      child.getBoundingClientRect = vi.fn().mockReturnValue({
        height: 600,
      });
      root.appendChild(child);

      controller.setRoot(root);
      controller.setSelected(0);

      vi.advanceTimersByTime(SET_HEIGHT_DEBOUNCE_SECONDS * 1000);

      expect(host.style.maxHeight).toBe('');
      host.remove();
    });

    it('should detect fullscreen through shadow root ancestor', () => {
      const outer = document.createElement('div');
      const shadowRoot = outer.attachShadow({ mode: 'open' });
      const host = document.createElement('div');
      shadowRoot.appendChild(host);
      document.body.appendChild(outer);

      Object.defineProperty(document, 'fullscreenElement', {
        value: outer,
        configurable: true,
        writable: true,
      });

      const controller = new MediaHeightController(host, 'div');
      const root = document.createElement('div');
      const child = document.createElement('div');
      child.getBoundingClientRect = vi.fn().mockReturnValue({
        height: 600,
      });
      root.appendChild(child);

      controller.setRoot(root);
      controller.setSelected(0);

      vi.advanceTimersByTime(SET_HEIGHT_DEBOUNCE_SECONDS * 1000);

      expect(host.style.maxHeight).toBe('');
      outer.remove();
    });

    it('should clear maxHeight on fullscreenchange when entering fullscreen and restore on exit', () => {
      const host = document.createElement('div');
      document.body.appendChild(host);

      const controller = new MediaHeightController(host, 'div');
      const root = document.createElement('div');
      const child = document.createElement('div');
      setLayoutSize(child, { height: 600 });
      root.appendChild(child);

      controller.setRoot(root);
      controller.setSelected(0);

      vi.advanceTimersByTime(SET_HEIGHT_DEBOUNCE_SECONDS * 1000);
      expect(host.style.maxHeight).toBe(cap(600));

      // Enter fullscreen
      Object.defineProperty(document, 'fullscreenElement', {
        value: host,
        configurable: true,
        writable: true,
      });
      document.dispatchEvent(new Event('fullscreenchange'));

      expect(host.style.maxHeight).toBe('');

      // Exit fullscreen
      Object.defineProperty(document, 'fullscreenElement', {
        value: null,
        configurable: true,
        writable: true,
      });
      document.dispatchEvent(new Event('fullscreenchange'));

      vi.advanceTimersByTime(SET_HEIGHT_DEBOUNCE_SECONDS * 1000);
      expect(host.style.maxHeight).toBe(cap(600));

      host.remove();
    });

    it('should handle screenfull change event when screenfull is enabled', () => {
      setScreenfulEnabled(true);
      const host = document.createElement('div');
      document.body.appendChild(host);

      const controller = new MediaHeightController(host, 'div');
      expect(vi.mocked(screenfull.on)).toHaveBeenCalledWith(
        'change',
        expect.any(Function),
      );

      controller.destroy();
      expect(vi.mocked(screenfull.off)).toHaveBeenCalledWith(
        'change',
        expect.any(Function),
      );

      host.remove();
    });
  });

  it('should clean up on destroy', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);

    const controller = new MediaHeightController(host, 'div');
    const root = document.createElement('div');
    const child = document.createElement('div');
    child.getBoundingClientRect = vi.fn().mockReturnValue({
      height: 600,
    });
    root.appendChild(child);
    controller.setRoot(root);
    controller.setSelected(0);

    controller.destroy();

    // Dispatch fullscreen change after destroy
    Object.defineProperty(document, 'fullscreenElement', {
      value: host,
      configurable: true,
      writable: true,
    });
    document.dispatchEvent(new Event('fullscreenchange'));

    vi.advanceTimersByTime(SET_HEIGHT_DEBOUNCE_SECONDS * 1000);

    // Pending setHeight should be canceled and listener removed
    expect(host.style.maxHeight).toBe('');

    host.remove();
  });

  describe('visibility and collapse protection', () => {
    it('should not update height when document is hidden', () => {
      const host = document.createElement('div');
      const controller = new MediaHeightController(host, 'div');

      const root = document.createElement('div');
      const child = document.createElement('div');
      child.getBoundingClientRect = vi.fn().mockReturnValue({
        height: 600,
      });
      root.appendChild(child);
      controller.setRoot(root);

      Object.defineProperty(document, 'visibilityState', {
        value: 'hidden',
        configurable: true,
        writable: true,
      });

      controller.setSelected(0);
      vi.advanceTimersByTime(SET_HEIGHT_DEBOUNCE_SECONDS * 1000);

      expect(host.style.maxHeight).toBe('');

      // Restore visibilityState
      Object.defineProperty(document, 'visibilityState', {
        value: 'visible',
        configurable: true,
        writable: true,
      });
    });

    it('should recalculate on visibilitychange when document becomes visible', () => {
      const host = document.createElement('div');
      const controller = new MediaHeightController(host, 'div');

      const root = document.createElement('div');
      const child = document.createElement('div');
      setLayoutSize(child, { height: 400 });
      root.appendChild(child);
      controller.setRoot(root);
      controller.setSelected(0);

      vi.advanceTimersByTime(SET_HEIGHT_DEBOUNCE_SECONDS * 1000);
      expect(host.style.maxHeight).toBe(cap(400));

      setLayoutSize(child, { height: 500 });

      Object.defineProperty(document, 'visibilityState', {
        value: 'visible',
        configurable: true,
        writable: true,
      });
      document.dispatchEvent(new Event('visibilitychange'));

      vi.advanceTimersByTime(SET_HEIGHT_DEBOUNCE_SECONDS * 1000);
      expect(host.style.maxHeight).toBe(cap(500));
    });

    it('should not recalculate on visibilitychange when document is hidden', () => {
      const host = document.createElement('div');
      const controller = new MediaHeightController(host, 'div');
      const recalculateSpy = vi.spyOn(controller, 'recalculate');

      Object.defineProperty(document, 'visibilityState', {
        value: 'hidden',
        configurable: true,
        writable: true,
      });
      document.dispatchEvent(new Event('visibilitychange'));

      expect(recalculateSpy).not.toHaveBeenCalled();

      Object.defineProperty(document, 'visibilityState', {
        value: 'visible',
        configurable: true,
        writable: true,
      });
    });

    it('should protect against spurious collapse from healthy height to min-height', () => {
      const host = document.createElement('div');
      const controller = new MediaHeightController(host, 'div');

      const root = document.createElement('div');
      const child = document.createElement('div');
      setLayoutSize(child, { height: 400 });
      root.appendChild(child);
      controller.setRoot(root);
      controller.setSelected(0);

      vi.advanceTimersByTime(SET_HEIGHT_DEBOUNCE_SECONDS * 1000);
      expect(host.style.maxHeight).toBe(cap(400));

      // Video temporarily collapses to min-height (e.g. 100px) during reconnect
      setLayoutSize(child, { height: 100 });

      controller.recalculate();
      vi.advanceTimersByTime(SET_HEIGHT_DEBOUNCE_SECONDS * 1000);

      // Height should be preserved at 400px rather than collapsing
      expect(host.style.maxHeight).toBe(cap(400));
    });
  });
});
