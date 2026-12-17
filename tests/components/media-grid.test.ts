import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '../../src/components/media-grid';

import type {
  AdvancedCameraCardMediaGrid,
  MediaGridFullscreenEvent,
} from '../../src/components/media-grid';
import { MutationObserverMock, ResizeObserverMock } from '../test-utils';

vi.mock('masonry-layout', () => ({
  default: vi.fn().mockImplementation(function () {
    return {
      items: [],
      addItems: vi.fn(),
      layout: vi.fn(),
      option: vi.fn(),
      destroy: vi.fn(),
    };
  }),
}));

// @vitest-environment jsdom
describe('AdvancedCameraCardMediaGrid', () => {
  let createdElements: HTMLElement[] = [];

  beforeEach(() => {
    createdElements = [];
    vi.clearAllMocks();
    vi.stubGlobal('MutationObserver', MutationObserverMock);
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    Object.defineProperty(document, 'fullscreenElement', {
      value: null,
      configurable: true,
      writable: true,
    });
    for (const el of createdElements) {
      el.remove();
    }
    createdElements = [];
  });

  it('should toggle fullscreen-selected attribute and emit event on fullscreenchange', async () => {
    const host = document.createElement('div');
    const grid = document.createElement(
      'advanced-camera-card-media-grid',
    ) as AdvancedCameraCardMediaGrid;
    grid.selected = 'cam-1';
    host.appendChild(grid);
    document.body.appendChild(host);
    createdElements.push(host);
    await grid.updateComplete;

    const events: boolean[] = [];
    grid.addEventListener('advanced-camera-card:media-grid:fullscreen', (ev) => {
      events.push((ev as CustomEvent<MediaGridFullscreenEvent>).detail.fullscreen);
    });

    Object.defineProperty(document, 'fullscreenElement', {
      value: host,
      configurable: true,
      writable: true,
    });
    document.dispatchEvent(new Event('fullscreenchange'));

    expect(grid.hasAttribute('fullscreen-selected')).toBe(true);
    expect(events).toEqual([true]);

    // Clearing selection while fullscreen turns off fullscreen-selected.
    grid.selected = undefined;
    await grid.updateComplete;
    expect(grid.hasAttribute('fullscreen-selected')).toBe(false);
    expect(events).toEqual([true, false]);

    // Selecting again restores fullscreen-selected, then exiting fullscreen clears it.
    grid.selected = 'cam-2';
    await grid.updateComplete;
    expect(grid.hasAttribute('fullscreen-selected')).toBe(true);

    Object.defineProperty(document, 'fullscreenElement', {
      value: null,
      configurable: true,
      writable: true,
    });
    document.dispatchEvent(new Event('fullscreenchange'));
    expect(grid.hasAttribute('fullscreen-selected')).toBe(false);
    expect(events).toEqual([true, false, true, false]);
  });

  it('should prefer explicit fullscreen property over document.fullscreenElement', async () => {
    const host = document.createElement('div');
    const grid = document.createElement(
      'advanced-camera-card-media-grid',
    ) as AdvancedCameraCardMediaGrid;
    grid.selected = 'cam-1';
    host.appendChild(grid);
    document.body.appendChild(host);
    createdElements.push(host);
    await grid.updateComplete;

    const events: boolean[] = [];
    grid.addEventListener('advanced-camera-card:media-grid:fullscreen', (ev) => {
      events.push((ev as CustomEvent<MediaGridFullscreenEvent>).detail.fullscreen);
    });

    // Even with document.fullscreenElement === null, fullscreen=true activates it.
    grid.fullscreen = true;
    await grid.updateComplete;
    expect(grid.hasAttribute('fullscreen-selected')).toBe(true);
    expect(events).toEqual([true]);

    // Even with document.fullscreenElement set, fullscreen=false deactivates it.
    Object.defineProperty(document, 'fullscreenElement', {
      value: host,
      configurable: true,
      writable: true,
    });
    grid.fullscreen = false;
    await grid.updateComplete;
    expect(grid.hasAttribute('fullscreen-selected')).toBe(false);
    expect(events).toEqual([true, false]);
  });
});
