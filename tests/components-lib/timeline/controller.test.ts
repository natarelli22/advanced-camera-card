import { add, format } from 'date-fns';
import { LitElement } from 'lit';
import moment from 'moment';
import type {
  TimelineEventPropertiesResult,
  TimelineFormatOption,
  TimelineWindow,
} from 'vis-timeline';
import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';
import { mock } from 'vitest-mock-extended';

import type { CameraManager } from '../../../src/camera-manager/manager';
import type { FoldersManager } from '../../../src/card-controller/folders/manager';
import type {
  ViewManagerEpoch,
  ViewManagerInterface,
} from '../../../src/card-controller/view/types';
import { TimelineController } from '../../../src/components-lib/timeline/controller';
import type {
  AdvancedCameraCardTimelineItem,
  TimelineDataSource,
} from '../../../src/components-lib/timeline/source';
import type {
  ExtendedTimeline,
  TimelineRangeChange,
} from '../../../src/components-lib/timeline/types';
import type { ConditionStateManagerReadonlyInterface } from '../../../src/condition-trigger/conditions/types';
import type {
  TimelineCoreComponentConfig,
  TimelinePanMode,
} from '../../../src/config/schema/common/controls/timeline';
import { ViewMediaType, type ViewMedia } from '../../../src/view/item';
import { QueryResults } from '../../../src/view/query-results';
import {
  createLastSpan,
  UnifiedQuery,
  type QuerySpan,
} from '../../../src/view/unified-query';
import { createCameraManager, createStore } from '../../camera-manager/test-utils';
import { createHASS, stubDateTimeLocale, stubMatchMedia } from '../../test-utils';
import { createReviewQuery, createView, TestViewMedia } from '../../view/test-utils';

// Vitest hoists vi.mock above this, so its factory can only reach a vi.hoisted value.
const { timelineConstructor } = vi.hoisted(() => ({
  timelineConstructor: vi.fn(),
}));
vi.mock('vis-timeline', () => ({
  Timeline: timelineConstructor,
}));

const CAMERA_ID = 'camera-1';

// The window the mocked timeline reports for the duration of every test.
const WINDOW: TimelineWindow = {
  start: new Date('2026-09-01T12:00:00Z'),
  end: new Date('2026-09-01T13:00:00Z'),
};

class TimelineControllerTestHost extends LitElement {}
customElements.define(
  'advanced-camera-card-timeline-controller-test-host',
  TimelineControllerTestHost,
);

const createTimelineConfig = (
  panMode: TimelinePanMode,
  style: 'ribbon' | 'stack' = 'ribbon',
): TimelineCoreComponentConfig => ({
  clustering_threshold: 3,
  window_seconds: 60 * 60,
  show_recordings: false,
  show_pan_control: true,
  show_next_previous: true,
  show_playhead: false,
  format: {
    '24h': true,
  },
  style,
  pan_mode: panMode,
  chunk_hours: 24,
});

interface TestHarness {
  controller: TimelineController;
  cameraManager: CameraManager;
  timeline: ExtendedTimeline;
  manager: ViewManagerInterface;
  trigger: (event: string, ...args: unknown[]) => void;
}

const createHarness = async (options?: {
  panMode?: TimelinePanMode;
  media?: ViewMedia[];
  mini?: boolean;
  style?: 'ribbon' | 'stack';
  span?: QuerySpan;
  loading?: boolean;
}): Promise<TestHarness> => {
  stubMatchMedia().mockReturnValue({ matches: true });

  const handlers = new Map<string, (...args: unknown[]) => void>();
  const selection: string[] = [];

  const timeline = mock<ExtendedTimeline>();
  timeline.on.mockImplementation((event?: string, callback?): void => {
    if (event && callback) {
      handlers.set(event, callback);
    }
  });
  timeline.getWindow.mockReturnValue(WINDOW);
  timeline.getSelection.mockReturnValue(selection);
  timeline.setSelection.mockImplementation((ids): void => {
    selection.length = 0;
    selection.push(...(Array.isArray(ids) ? ids.map(String) : [String(ids)]));
  });
  timelineConstructor.mockImplementation(function () {
    return timeline;
  });

  const cameraManager = createCameraManager(createStore([{ cameraID: CAMERA_ID }]));
  vi.mocked(cameraManager.getCameraMetadata).mockReturnValue({
    title: 'Camera Title',
    icon: { icon: 'mdi:camera' },
  });
  vi.mocked(cameraManager.executeMediaQueries).mockResolvedValue([]);

  const query = new UnifiedQuery({
    nodes: [createReviewQuery(CAMERA_ID)],
    span: options?.span,
  });

  const controller = new TimelineController(new TimelineControllerTestHost());
  controller.setHass(createHASS());
  controller.setOptions({
    cameraManager,
    foldersManager: mock<FoldersManager>(),
    conditionStateManager: mock<ConditionStateManagerReadonlyInterface>(),
    timelineConfig: createTimelineConfig(options?.panMode ?? 'pan', options?.style),
    mini: options?.mini ?? true,
    query,
  });
  controller.setTimelineElement(document.createElement('div'));

  const manager = mock<ViewManagerInterface>();
  manager.getView.mockReturnValue(
    createView({
      view: 'live',
      camera: CAMERA_ID,
      query: query,
      queryResults: new QueryResults({
        results: options?.media ?? [],
        selectedIndex: 0,
      }),
      ...(options?.loading && { context: { loading: { query: 1 } } }),
    }),
  );
  await controller.setView(mock<ViewManagerEpoch>({ manager: manager }));

  return {
    controller,
    cameraManager,
    timeline,
    manager,
    trigger: (event: string, ...args: unknown[]): void => {
      handlers.get(event)?.(...args);
    },
  };
};

const createEventMedia = (options?: { id?: string }): TestViewMedia =>
  new TestViewMedia({
    mediaType: ViewMediaType.Clip,
    cameraID: CAMERA_ID,
    id: options?.id ?? 'event-1',
    startTime: add(WINDOW.start, { minutes: 29 }),
    endTime: add(WINDOW.start, { minutes: 31 }),
  });

const createReviewMedia = (options?: {
  id?: string;
  startTime?: Date;
  endTime?: Date;
}): TestViewMedia =>
  new TestViewMedia({
    mediaType: ViewMediaType.Review,
    cameraID: CAMERA_ID,
    id: options?.id ?? 'review-1',
    startTime: options?.startTime ?? add(WINDOW.start, { minutes: 29 }),
    endTime: options?.endTime ?? add(WINDOW.start, { minutes: 31 }),
  });

const dragTimeline = (harness: TestHarness, pointerTime: Date): void => {
  harness.trigger(
    'mouseDown',
    mock<TimelineEventPropertiesResult>({ time: pointerTime }),
  );

  const rangeChange: TimelineRangeChange = {
    start: WINDOW.start,
    end: WINDOW.end,
    byUser: true,
    event: new Event('pointermove'),
  };
  harness.trigger('rangechange', rangeChange);
};

// @vitest-environment jsdom
describe('TimelineController', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('should render the item severity as a data attribute', async () => {
    await createHarness();

    const options = timelineConstructor.mock.calls[0]?.at(-1);

    expect(options).toEqual(expect.objectContaining({ dataAttributes: ['severity'] }));
  });

  it('should pass locale and locales to timeline options', async () => {
    await createHarness();

    const options = timelineConstructor.mock.calls[0]?.at(-1);

    expect(options).toEqual(
      expect.objectContaining({
        locale: expect.any(String),
        locales: expect.objectContaining({
          pt_BR: expect.any(Object),
        }),
      }),
    );
  });

  it('should configure margin with axis equal to half item vertical in ribbon mode', async () => {
    await createHarness({ style: 'ribbon' });

    const options = timelineConstructor.mock.calls[0]?.at(-1);

    expect(options).toEqual(
      expect.objectContaining({
        margin: {
          axis: 12,
          item: {
            vertical: 24,
          },
        },
      }),
    );
  });

  it('should configure margin with axis 20 and vertical 10 in stack mode', async () => {
    await createHarness({ style: 'stack' });

    const options = timelineConstructor.mock.calls[0]?.at(-1);

    expect(options).toEqual(
      expect.objectContaining({
        margin: {
          axis: 20,
          item: {
            vertical: 10,
          },
        },
      }),
    );
  });

  it('should reset view epoch on destroyTimeline and reload with force', async () => {
    const harness = await createHarness();
    const epoch = mock<ViewManagerEpoch>({ manager: harness.manager });
    await harness.controller.setView(epoch);

    vi.mocked(harness.timeline.getWindow).mockClear();
    harness.controller.destroyTimeline();
    harness.controller.setTimelineElement(document.createElement('div'));
    await harness.controller.setView(epoch, true);
    expect(harness.timeline.getWindow).toHaveBeenCalled();
  });

  it('should strip limits from query shape in setOptions', async () => {
    stubMatchMedia().mockReturnValue({ matches: true });
    const queryWithLimit = new UnifiedQuery({
      nodes: [createReviewQuery(CAMERA_ID)],
      span: createLastSpan(50),
    });

    const cameraManager = createCameraManager(createStore([{ cameraID: CAMERA_ID }]));
    const controller = new TimelineController(new TimelineControllerTestHost());
    controller.setHass(createHASS());
    controller.setOptions({
      cameraManager,
      foldersManager: mock<FoldersManager>(),
      conditionStateManager: mock<ConditionStateManagerReadonlyInterface>(),
      timelineConfig: createTimelineConfig('pan'),
      mini: true,
      query: queryWithLimit,
    });

    const source = controller['_source'] as TimelineDataSource | null;
    expect(source).not.toBeNull();
    const node = source?.shape.getNodes()[0];
    expect(node).toBeDefined();
    expect(source?.shape.getSpan()).toBeNull();
  });

  it('should preserve source when setOptions is called with query: undefined (view.query is null)', async () => {
    // Simulates the scenario where navigateMedia builds results from an existing
    // timeline item and the resulting view has query: null. The timeline-core
    // component calls setOptions with query: undefined, which must NOT destroy
    // the existing source (which would blank the timeline).
    stubMatchMedia().mockReturnValue({ matches: true });
    const cameraManager = createCameraManager(createStore([{ cameraID: CAMERA_ID }]));
    const foldersManager = mock<FoldersManager>();
    const conditionStateManager = mock<ConditionStateManagerReadonlyInterface>();
    const controller = new TimelineController(new TimelineControllerTestHost());
    controller.setHass(createHASS());

    const query = new UnifiedQuery();
    query.addNode(createReviewQuery(CAMERA_ID));
    const timelineConfig = createTimelineConfig('pan');

    controller.setOptions({
      cameraManager,
      foldersManager,
      conditionStateManager,
      timelineConfig,
      mini: true,
      query,
    });

    const sourceBefore = controller['_source'] as TimelineDataSource | null;
    expect(sourceBefore).not.toBeNull();

    // Simulate what timeline-core does when view.query is null:
    // query: undefined (not null) -- "caller did not supply a query"
    controller.setOptions({
      cameraManager,
      foldersManager,
      conditionStateManager,
      timelineConfig,
      mini: true,
      query: undefined,
    });

    const sourceAfter = controller['_source'] as TimelineDataSource | null;
    // The source must be the same instance -- not destroyed and rebuilt.
    expect(sourceAfter).toBe(sourceBefore);
  });

  it('should preserve source when setOptions is called with query: null', async () => {
    stubMatchMedia().mockReturnValue({ matches: true });
    const cameraManager = createCameraManager(createStore([{ cameraID: CAMERA_ID }]));
    const foldersManager = mock<FoldersManager>();
    const conditionStateManager = mock<ConditionStateManagerReadonlyInterface>();
    const controller = new TimelineController(new TimelineControllerTestHost());
    controller.setHass(createHASS());

    const query = new UnifiedQuery();
    query.addNode(createReviewQuery(CAMERA_ID));
    const timelineConfig = createTimelineConfig('pan');

    controller.setOptions({
      cameraManager,
      foldersManager,
      conditionStateManager,
      timelineConfig,
      mini: true,
      query,
    });

    const sourceBefore = controller['_source'] as TimelineDataSource | null;
    expect(sourceBefore).not.toBeNull();

    controller.setOptions({
      cameraManager,
      foldersManager,
      conditionStateManager,
      timelineConfig,
      mini: true,
      query: null,
    });

    const sourceAfter = controller['_source'] as TimelineDataSource | null;
    expect(sourceAfter).toBe(sourceBefore);
  });

  it('should use window_seconds window for a Frigate review (not the review duration)', async () => {
    // Regression: review media was not classified as "event" so
    // _getPerfectWindowFromMediaStartAndEndTime fell into the else branch and
    // returned { start: reviewStart, end: reviewEnd } -- a ~15 second window
    // instead of the configured 3600 second window. This caused the timeline to
    // show a microscopic range and appear completely blank.
    const reviewStart = add(WINDOW.start, { minutes: 10 });
    const reviewEnd = add(WINDOW.start, { minutes: 10, seconds: 15 }); // 15-sec review
    const review = createReviewMedia({ startTime: reviewStart, endTime: reviewEnd });
    const harness = await createHarness({ media: [review] });

    // window_seconds is 3600 (1 hour). With a 15-sec review, the timeline window
    // should be centered on the review with at most 3600 seconds of width -- NOT
    // a tiny 15-second sliver.
    const [windowStart, windowEnd] =
      vi.mocked(harness.timeline.setWindow).mock.calls[0] ?? [];
    if (windowStart !== undefined && windowEnd !== undefined) {
      const windowDurationSeconds = (Number(windowEnd) - Number(windowStart)) / 1000;
      // The window must be close to 3600 s (window_seconds), not 15 s (review duration).
      expect(windowDurationSeconds).toBeGreaterThan(3500);
      expect(windowDurationSeconds).toBeLessThanOrEqual(3600);
    }
  });

  it('should use window_seconds window for a recording (not the recording duration)', async () => {
    const recStart = add(WINDOW.start, { minutes: 10 });
    const recEnd = add(WINDOW.start, { minutes: 20 });
    const recording = new TestViewMedia({
      mediaType: ViewMediaType.Recording,
      cameraID: CAMERA_ID,
      startTime: recStart,
      endTime: recEnd,
    });
    const harness = await createHarness({ media: [recording] });

    const [windowStart, windowEnd] =
      vi.mocked(harness.timeline.setWindow).mock.calls[0] ?? [];
    if (windowStart !== undefined && windowEnd !== undefined) {
      const windowDurationSeconds = (Number(windowEnd) - Number(windowStart)) / 1000;
      expect(windowDurationSeconds).toBeGreaterThan(3500);
      expect(windowDurationSeconds).toBeLessThanOrEqual(3600);
    }
  });

  it('should request media without limits when user drags timeline', async () => {
    const queryWithLimit = new UnifiedQuery({
      nodes: [createReviewQuery(CAMERA_ID)],
      span: createLastSpan(50),
    });

    const harness = await createHarness();
    const manager = mock<ViewManagerInterface>();
    manager.getView.mockReturnValue(
      createView({
        view: 'live',
        camera: CAMERA_ID,
        query: queryWithLimit,
        queryResults: new QueryResults({
          results: [],
        }),
      }),
    );
    await harness.controller.setView(mock<ViewManagerEpoch>({ manager }));

    const dragWindow = {
      start: new Date('2025-01-01T10:00:00Z'),
      end: new Date('2025-01-01T11:00:00Z'),
      byUser: true,
      event: new Event('rangechange') as Event & { additionalEvent: string },
    };

    harness.trigger('rangechanged', dragWindow);

    await vi.waitFor(() => {
      expect(manager.setViewByParametersWithExistingQuery).toHaveBeenCalledWith(
        expect.objectContaining({
          params: expect.objectContaining({
            query: expect.any(UnifiedQuery),
          }),
        }),
      );
    });

    const calledQuery = vi.mocked(manager.setViewByParametersWithExistingQuery).mock
      .calls[0][0]?.params?.query as UnifiedQuery;
    const node = calledQuery.getNodes()[0];
    expect(calledQuery.getSpan()).toBeNull();
    expect(node).toHaveProperty('start');
    expect(node).toHaveProperty('end');
  });

  describe("should label the axis in the user's settings", () => {
    // vis-timeline's TypeScript types say it calls the label functions with a
    // `Date`, but it actually passes a moment.js object, so the test passes one
    // too. The date is in a past year, so every date label includes the year.
    const date = moment(new Date(2025, 10, 23, 22, 43, 7, 45)) as unknown as Date;

    const getFormat = async (): Promise<TimelineFormatOption> => {
      stubDateTimeLocale({ language: 'en-US', time_format: '12' });
      await createHarness();
      return timelineConstructor.mock.calls[0]?.at(-1).format;
    };

    it.each([
      ['millisecond', '045'],
      ['second', '7'],
      ['minute', '10:43 PM'],
      ['hour', '10:43 PM'],
      ['day', 'Nov 23, 2025'],
    ])('should label the minor %s scale', async (scale, label) => {
      const minorLabels = (await getFormat()).minorLabels;
      assert(typeof minorLabels === 'function');

      expect(minorLabels(date, scale, 1).replace(/\s/g, ' ')).toBe(label);
    });

    it.each([
      ['millisecond', '10:43:07 PM'],
      ['second', 'Nov 23, 2025, 10:43 PM'],
      ['minute', 'Nov 23, 2025'],
      ['hour', 'Nov 23, 2025'],
      ['day', 'November 2025'],
    ])('should label the major %s scale', async (scale, label) => {
      const majorLabels = (await getFormat()).majorLabels;
      assert(typeof majorLabels === 'function');

      expect(majorLabels(date, scale, 1).replace(/\s/g, ' ')).toBe(label);
    });
  });

  describe('should decide what can be clustered', () => {
    const createItem = (
      media: ViewMedia,
      type: 'range' | 'background' = 'range',
    ): AdvancedCameraCardTimelineItem => ({
      id: media.getID() ?? '',
      group: CAMERA_ID,
      content: '',
      start: WINDOW.start.getTime(),
      type,
      media,
      query: new UnifiedQuery(),
    });

    const getCriteria = async (
      media?: ViewMedia[],
    ): Promise<
      (
        first: AdvancedCameraCardTimelineItem,
        second: AdvancedCameraCardTimelineItem,
      ) => boolean
    > => {
      await createHarness({ style: 'stack', media });
      return timelineConstructor.mock.calls[0]?.at(-1).cluster.clusterCriteria;
    };

    it('should cluster two reviews', async () => {
      const criteria = await getCriteria();

      expect(
        criteria(
          createItem(createReviewMedia({ id: 'review-1' })),
          createItem(createReviewMedia({ id: 'review-2' })),
        ),
      ).toBe(true);
    });

    it('should not cluster a review with an event', async () => {
      const criteria = await getCriteria();

      expect(
        criteria(createItem(createReviewMedia()), createItem(createEventMedia())),
      ).toBe(false);
    });

    it('should cluster two events', async () => {
      const criteria = await getCriteria();

      expect(
        criteria(
          createItem(createEventMedia({ id: 'event-1' })),
          createItem(createEventMedia({ id: 'event-2' })),
        ),
      ).toBe(true);
    });

    it('should not cluster a recording', async () => {
      const criteria = await getCriteria();

      expect(
        criteria(
          createItem(createReviewMedia({ id: 'review-1' }), 'background'),
          createItem(createReviewMedia({ id: 'review-2' }), 'background'),
        ),
      ).toBe(false);
    });

    it('should not cluster an item with a recording', async () => {
      const criteria = await getCriteria();

      expect(
        criteria(
          createItem(createReviewMedia({ id: 'review-1' })),
          createItem(createReviewMedia({ id: 'review-2' }), 'background'),
        ),
      ).toBe(false);
    });

    it('should not cluster the selected item', async () => {
      const selected = createReviewMedia({ id: 'review-1' });
      const criteria = await getCriteria([selected]);

      expect(
        criteria(
          createItem(selected),
          createItem(createReviewMedia({ id: 'review-2' })),
        ),
      ).toBe(false);
    });

    it('should not cluster an item that carries no media', async () => {
      const criteria = await getCriteria();
      const withoutMedia: AdvancedCameraCardTimelineItem = {
        id: 'no-media',
        group: CAMERA_ID,
        content: '',
        start: WINDOW.start.getTime(),
        type: 'range',
      };

      expect(criteria(withoutMedia, createItem(createReviewMedia()))).toBe(false);
      expect(criteria(createItem(createReviewMedia()), withoutMedia)).toBe(false);
    });
  });

  describe('should set the target bar during a drag', () => {
    // The time the pointer is pressed at. dragTimeline() leaves the window where
    // it was, so the controller places the target bar at this same time.
    const POINTER_TIME = add(WINDOW.start, { minutes: 30 });

    it.each([
      ['pan' as const, false],
      ['seek' as const, true],
      ['seek-in-camera' as const, true],
      ['seek-in-media' as const, true],
    ])('%s', async (panMode: TimelinePanMode, expectedVisible: boolean) => {
      const harness = await createHarness({ panMode: panMode });

      dragTimeline(harness, POINTER_TIME);

      if (expectedVisible) {
        expect(harness.timeline.addCustomTime).toHaveBeenCalledWith(
          POINTER_TIME,
          'target_bar',
        );
      } else {
        expect(harness.timeline.addCustomTime).not.toHaveBeenCalled();
      }
    });

    it('should set the target bar when the target time is outside the selected media', async () => {
      const harness = await createHarness({
        panMode: 'seek-in-media',
        media: [
          createReviewMedia({
            startTime: add(WINDOW.start, { minutes: 50 }),
            endTime: add(WINDOW.start, { minutes: 55 }),
          }),
        ],
      });

      dragTimeline(harness, POINTER_TIME);

      expect(harness.timeline.addCustomTime).toHaveBeenCalledWith(
        POINTER_TIME,
        'target_bar',
      );
    });

    it("should label the target bar with the date and time in the user's settings", async () => {
      stubDateTimeLocale({ language: 'en-US', time_format: '24' });
      const harness = await createHarness({ panMode: 'seek' });

      dragTimeline(harness, POINTER_TIME);

      expect(harness.timeline.setCustomTimeMarker).toHaveBeenCalledWith(
        format(POINTER_TIME, 'MMM d, yyyy, HH:mm:ss'),
        'target_bar',
      );
    });

    it('should remove the target bar when the pointer is released', async () => {
      const harness = await createHarness({ panMode: 'seek' });

      dragTimeline(harness, POINTER_TIME);
      expect(harness.timeline.addCustomTime).toHaveBeenCalled();

      harness.trigger('mouseUp');
      expect(harness.timeline.removeCustomTime).toHaveBeenCalledWith('target_bar');
    });
  });

  describe('should select the media from the view', () => {
    it('should select a review', async () => {
      const harness = await createHarness({ media: [createReviewMedia()] });

      expect(harness.timeline.setSelection).toHaveBeenCalledWith(
        ['review-1'],
        expect.anything(),
      );
    });

    it('should select an event', async () => {
      const harness = await createHarness({
        media: [
          new TestViewMedia({
            mediaType: ViewMediaType.Clip,
            cameraID: CAMERA_ID,
            id: 'clip-1',
            startTime: add(WINDOW.start, { minutes: 29 }),
            endTime: add(WINDOW.start, { minutes: 31 }),
          }),
        ],
      });

      expect(harness.timeline.setSelection).toHaveBeenCalledWith(
        ['clip-1'],
        expect.anything(),
      );
    });

    it('should not select a recording', async () => {
      const harness = await createHarness({
        media: [
          new TestViewMedia({
            mediaType: ViewMediaType.Recording,
            cameraID: CAMERA_ID,
            id: 'recording-1',
            startTime: add(WINDOW.start, { minutes: 29 }),
            endTime: add(WINDOW.start, { minutes: 31 }),
          }),
        ],
      });

      expect(harness.timeline.setSelection).not.toHaveBeenCalled();
    });

    it('should ignore media IDs not present in dataset when setting selection', async () => {
      const harness = await createHarness({
        media: [
          new TestViewMedia({
            mediaType: ViewMediaType.Clip,
            cameraID: CAMERA_ID,
            id: 'clip-1',
            startTime: add(WINDOW.start, { minutes: 29 }),
            endTime: add(WINDOW.start, { minutes: 31 }),
          }),
        ],
      });

      const source = harness.controller['_source'] as TimelineDataSource;
      const originalGet = source.dataset.get.bind(source.dataset);
      vi.spyOn(source.dataset, 'get').mockImplementation(((
        id: unknown,
        ...args: unknown[]
      ) => {
        if (id === 'non-existent-clip') {
          return null;
        }
        return (originalGet as (i: unknown, ...a: unknown[]) => unknown)(
          id,
          ...args,
        ) as ReturnType<typeof source.dataset.get>;
      }) as unknown as typeof source.dataset.get);

      vi.mocked(harness.timeline.setSelection).mockClear();
      vi.mocked(harness.manager.getView).mockReturnValue(
        createView({
          view: 'media',
          camera: CAMERA_ID,
          queryResults: new QueryResults({
            results: [
              new TestViewMedia({
                mediaType: ViewMediaType.Clip,
                cameraID: CAMERA_ID,
                id: 'non-existent-clip',
                startTime: add(WINDOW.start, { minutes: 29 }),
                endTime: add(WINDOW.start, { minutes: 31 }),
              }),
            ],
            selectedIndex: 0,
          }),
        }),
      );
      await harness.controller['_updateTimelineFromView']();

      expect(harness.timeline.setSelection).not.toHaveBeenCalledWith(
        ['non-existent-clip'],
        expect.anything(),
      );
    });

    it('should safely catch exceptions when vis-timeline setSelection fails', async () => {
      const harness = await createHarness({
        media: [
          new TestViewMedia({
            mediaType: ViewMediaType.Clip,
            cameraID: CAMERA_ID,
            id: 'clip-1',
            startTime: add(WINDOW.start, { minutes: 29 }),
            endTime: add(WINDOW.start, { minutes: 31 }),
          }),
        ],
      });

      vi.mocked(harness.timeline.setSelection).mockImplementation(() => {
        throw new TypeError("Cannot read properties of undefined (reading 'item')");
      });

      vi.mocked(harness.manager.getView).mockReturnValue(
        createView({
          view: 'media',
          camera: CAMERA_ID,
          queryResults: new QueryResults({
            results: [
              new TestViewMedia({
                mediaType: ViewMediaType.Clip,
                cameraID: CAMERA_ID,
                id: 'clip-1',
                startTime: add(WINDOW.start, { minutes: 29 }),
                endTime: add(WINDOW.start, { minutes: 31 }),
              }),
            ],
            selectedIndex: 0,
          }),
        }),
      );

      await expect(
        harness.controller['_updateTimelineFromView'](),
      ).resolves.not.toThrow();
    });
  });

  it("should fetch every item in the timeline window, even when the view's query has a span", async () => {
    const harness = await createHarness({ span: createLastSpan(50) });

    const queries = vi
      .mocked(harness.cameraManager.executeMediaQueries)
      .mock.calls.flatMap(([queries]) => queries);
    expect(queries.length).toBeGreaterThan(0);
    for (const query of queries) {
      expect(query).not.toHaveProperty('limit');
    }
  });

  describe("should fetch the window's media into the view", () => {
    it('should fetch it once the view has loaded', async () => {
      const harness = await createHarness({ mini: false });

      expect(harness.manager.setViewByParametersWithExistingQuery).toHaveBeenCalled();
    });

    it('should not fetch it while the view is still loading a query', async () => {
      const harness = await createHarness({ mini: false, loading: true });

      expect(
        harness.manager.setViewByParametersWithExistingQuery,
      ).not.toHaveBeenCalled();
    });
  });

  it("should fetch the media of a window the user pans to even when the view's query has a span", async () => {
    const harness = await createHarness({ span: createLastSpan(50) });

    // The view's results are recent enough to reuse.
    vi.mocked(harness.cameraManager.areMediaQueriesResultsFresh).mockReturnValue(true);
    expect(harness.manager.setViewByParametersWithExistingQuery).not.toHaveBeenCalled();

    harness.trigger('rangechanged', {
      ...WINDOW,
      byUser: true,
      event: new Event('pointerup'),
    });

    await vi.waitFor(() =>
      expect(harness.manager.setViewByParametersWithExistingQuery).toHaveBeenCalled(),
    );
  });

  describe('should handle a click on an item', () => {
    it('should seek to the clicked time within a review', async () => {
      const harness = await createHarness({ media: [createReviewMedia()] });
      const clickTime = add(WINDOW.start, { minutes: 30 });

      harness.trigger('click', {
        what: 'item',
        item: 'review-1',
        group: CAMERA_ID,
        time: clickTime,
        event: new Event('click'),
      });

      const parameters = vi.mocked(harness.manager.setViewByParameters).mock
        .calls[0]?.[0];
      const view = createView();
      parameters?.modifiers?.forEach((modifier) => modifier.modify(view));

      expect(view.context?.mediaViewer?.seek).toEqual(clickTime);
    });

    it('should clamp to start when clicked time is before the start time', async () => {
      const review = createReviewMedia();
      const harness = await createHarness({ media: [review] });
      const clickTimeBefore = add(WINDOW.start, { minutes: 28 });

      harness.trigger('click', {
        what: 'item',
        item: 'review-1',
        group: CAMERA_ID,
        time: clickTimeBefore,
        event: new Event('click'),
      });

      const parameters = vi.mocked(harness.manager.setViewByParameters).mock
        .calls[0]?.[0];
      const view = createView();
      parameters?.modifiers?.forEach((modifier) => modifier.modify(view));

      expect(view.context?.mediaViewer?.seek).toEqual(review.getStartTime());
    });

    it('should clamp to start when clicked time is after the end time', async () => {
      const review = createReviewMedia();
      const harness = await createHarness({ media: [review] });
      const clickTimeAfter = add(WINDOW.start, { minutes: 32 });

      harness.trigger('click', {
        what: 'item',
        item: 'review-1',
        group: CAMERA_ID,
        time: clickTimeAfter,
        event: new Event('click'),
      });

      const parameters = vi.mocked(harness.manager.setViewByParameters).mock
        .calls[0]?.[0];
      const view = createView();
      parameters?.modifiers?.forEach((modifier) => modifier.modify(view));

      expect(view.context?.mediaViewer?.seek).toEqual(review.getStartTime());
    });

    it('should clear an earlier seek when clicking media without an end time', async () => {
      const harness = await createHarness({
        media: [
          new TestViewMedia({
            mediaType: ViewMediaType.Review,
            cameraID: CAMERA_ID,
            id: 'review-1',
            startTime: add(WINDOW.start, { minutes: 29 }),
            endTime: null,
          }),
        ],
      });

      harness.trigger('click', {
        what: 'item',
        item: 'review-1',
        group: CAMERA_ID,
        time: add(WINDOW.start, { minutes: 30 }),
        event: new Event('click'),
      });

      const parameters = vi.mocked(harness.manager.setViewByParameters).mock
        .calls[0]?.[0];
      const view = createView({
        context: { mediaViewer: { seek: add(WINDOW.start, { minutes: 10 }) } },
      });
      parameters?.modifiers?.forEach((modifier) => modifier.modify(view));

      expect(view.context?.mediaViewer?.seek).toBeUndefined();
    });

    it('should not set seek if media has zero or negative duration', async () => {
      const pointMedia = new TestViewMedia({
        mediaType: ViewMediaType.Clip,
        cameraID: CAMERA_ID,
        id: 'point-1',
        startTime: add(WINDOW.start, { minutes: 30 }),
        endTime: add(WINDOW.start, { minutes: 30 }),
      });
      const harness = await createHarness({ media: [pointMedia] });

      harness.trigger('click', {
        what: 'item',
        item: 'point-1',
        group: CAMERA_ID,
        time: add(WINDOW.start, { minutes: 30 }),
        event: new Event('click'),
      });

      const parameters = vi.mocked(harness.manager.setViewByParameters).mock
        .calls[0]?.[0];
      const view = createView();
      parameters?.modifiers?.forEach((modifier) => modifier.modify(view));

      expect(view.context?.mediaViewer?.seek).toBeUndefined();
    });

    it('should not set seek when clicking on an event media (clip)', async () => {
      const event = createEventMedia();
      const harness = await createHarness({ media: [event] });
      const clickTime = add(WINDOW.start, { minutes: 30 });

      harness.trigger('click', {
        what: 'item',
        item: 'event-1',
        group: CAMERA_ID,
        time: clickTime,
        event: new Event('click'),
      });

      const parameters = vi.mocked(harness.manager.setViewByParameters).mock
        .calls[0]?.[0];
      const view = createView();
      parameters?.modifiers?.forEach((modifier) => modifier.modify(view));

      expect(view.context?.mediaViewer?.seek).toBeUndefined();
    });

    it('should set seek to targetTime when clicking on an event media (clip) in grid mode', async () => {
      const event = createEventMedia();
      const harness = await createHarness({ media: [event] });
      vi.mocked(harness.manager.getView).mockReturnValue(
        createView({
          view: 'media',
          displayMode: 'grid',
          camera: CAMERA_ID,
          queryResults: new QueryResults({
            results: [event],
            selectedIndex: 0,
          }),
        }),
      );
      const clickTime = add(WINDOW.start, { minutes: 30 });

      harness.trigger('click', {
        what: 'item',
        item: 'event-1',
        group: CAMERA_ID,
        time: clickTime,
        event: new Event('click'),
      });

      await vi.waitFor(() => {
        expect(harness.manager.setViewByParameters).toHaveBeenCalled();
      });

      const parameters = vi.mocked(harness.manager.setViewByParameters).mock
        .calls[0]?.[0];
      const view = createView({ displayMode: 'grid' });
      parameters?.modifiers?.forEach((modifier) => modifier.modify(view));

      expect(view.context?.mediaViewer?.seek).toEqual(event.getStartTime());
    });

    it('should select event and sync grid recordings when clicking an item outside queryResults', async () => {
      const event = createEventMedia({ id: 'event-outside' });
      const harness = await createHarness({ media: [event] });

      // View queryResults has NO results for event-outside (simulating timeline moved outside chunk_hours)
      vi.mocked(harness.manager.getView).mockReturnValue(
        createView({
          view: 'media',
          displayMode: 'grid',
          camera: CAMERA_ID,
          queryResults: new QueryResults({
            results: [],
          }),
        }),
      );

      const clickTime = add(WINDOW.start, { minutes: 30 });

      harness.trigger('click', {
        what: 'item',
        item: 'event-outside',
        group: CAMERA_ID,
        time: clickTime,
        event: new Event('click'),
      });

      await vi.waitFor(() => {
        expect(harness.manager.setViewByParameters).toHaveBeenCalled();
      });

      const call = vi.mocked(harness.manager.setViewByParameters).mock.calls[0]?.[0];
      expect(call?.params?.view).toBe('media');
      expect(call?.params?.queryResults?.getSelectedResult()?.getID()).toBe(
        'event-outside',
      );

      const view = createView({ displayMode: 'grid' });
      call?.modifiers?.forEach((modifier) => modifier.modify(view));

      expect(view.context?.mediaViewer?.seek).toEqual(event.getStartTime());
    });

    it('should switch between events and invoke setViewByParameters in grid mode', async () => {
      const event1 = createEventMedia({ id: 'event-1' });
      const event2 = createEventMedia({ id: 'event-2' });

      const harness = await createHarness({ media: [event1, event2] });

      vi.mocked(harness.manager.getView).mockReturnValue(
        createView({
          view: 'media',
          displayMode: 'grid',
          camera: CAMERA_ID,
          queryResults: new QueryResults({
            results: [event1, event2],
            selectedIndex: 0,
          }),
        }),
      );

      harness.trigger('click', {
        what: 'item',
        item: 'event-2',
        group: CAMERA_ID,
        time: event2.getStartTime(),
        event: new Event('click'),
      });

      await vi.waitFor(() => {
        expect(harness.manager.setViewByParameters).toHaveBeenCalled();
      });

      const call = vi.mocked(harness.manager.setViewByParameters).mock.calls[0]?.[0];
      expect(call?.params?.queryResults?.getSelectedResult()?.getID()).toBe('event-2');
    });

    it('should do nothing and restore selection when clicked on background or axis', async () => {
      const review = createReviewMedia();
      const harness = await createHarness({ media: [review] });

      vi.mocked(harness.timeline.setSelection).mockClear();

      harness.trigger('click', {
        what: 'background',
        time: add(WINDOW.start, { minutes: 10 }),
        event: new Event('click'),
      });

      expect(harness.manager.setViewByParameters).not.toHaveBeenCalled();
      expect(harness.timeline.setSelection).toHaveBeenCalledWith(
        [review.getID()],
        expect.objectContaining({ focus: false }),
      );

      vi.mocked(harness.timeline.setSelection).mockClear();

      harness.trigger('click', {
        what: 'axis',
        time: add(WINDOW.start, { minutes: 10 }),
        event: new Event('click'),
      });

      expect(harness.manager.setViewByParameters).not.toHaveBeenCalled();
      expect(harness.timeline.setSelection).toHaveBeenCalledWith(
        [review.getID()],
        expect.objectContaining({ focus: false }),
      );
    });
  });

  describe('setTimelineDate', () => {
    it('should set window and trigger range changed handler', async () => {
      const harness = await createHarness();
      const targetDate = add(WINDOW.start, { hours: 5 });

      await harness.controller.setTimelineDate(targetDate);

      expect(harness.timeline.setWindow).toHaveBeenCalled();
    });

    it('should do nothing when timeline is not initialized', async () => {
      stubMatchMedia().mockReturnValue({ matches: true });
      const controller = new TimelineController(new TimelineControllerTestHost());
      expect(controller.hasTimeline()).toBe(false);

      await controller.setTimelineDate(new Date());
    });
  });

  describe('hasTimeline', () => {
    it('should return true when initialized and false when destroyed', async () => {
      const harness = await createHarness();
      expect(harness.controller.hasTimeline()).toBe(true);

      harness.controller.destroyTimeline();
      expect(harness.controller.hasTimeline()).toBe(false);
    });
  });

  describe('navigateMedia', () => {
    it('should do nothing when there is no media', async () => {
      const harness = await createHarness({ media: [] });
      await harness.controller.navigateMedia('previous');
      await harness.controller.navigateMedia('next');
      expect(harness.timeline.setSelection).not.toHaveBeenCalled();
    });

    it('should do nothing when no media is selected', async () => {
      const media1 = new TestViewMedia({
        mediaType: ViewMediaType.Clip,
        cameraID: CAMERA_ID,
        id: 'clip-1',
        startTime: add(WINDOW.start, { minutes: 10 }),
      });
      const media2 = new TestViewMedia({
        mediaType: ViewMediaType.Clip,
        cameraID: CAMERA_ID,
        id: 'clip-2',
        startTime: add(WINDOW.start, { minutes: 20 }),
      });
      const harness = await createHarness({ media: [media1, media2] });
      vi.mocked(harness.manager.getView).mockReturnValue(
        createView({
          view: 'live',
          camera: CAMERA_ID,
          queryResults: new QueryResults({ results: [media1, media2] }),
        }),
      );
      vi.mocked(harness.timeline.getSelection).mockReturnValue([]);

      await harness.controller.navigateMedia('previous');
      await harness.controller.navigateMedia('next');

      expect(harness.timeline.moveTo).not.toHaveBeenCalled();
    });

    it('should navigate to previous and next media when selected', async () => {
      const startTime1 = add(WINDOW.start, { minutes: 10 });
      const startTime2 = add(WINDOW.start, { minutes: 20 });
      const media1 = new TestViewMedia({
        mediaType: ViewMediaType.Clip,
        cameraID: CAMERA_ID,
        id: 'clip-1',
        startTime: startTime1,
      });
      const media2 = new TestViewMedia({
        mediaType: ViewMediaType.Clip,
        cameraID: CAMERA_ID,
        id: 'clip-2',
        startTime: startTime2,
      });
      const harness = await createHarness({ media: [media1, media2] });

      vi.mocked(harness.timeline.getSelection).mockReturnValue(['clip-1']);

      // At clip-1, previous should do nothing
      await harness.controller.navigateMedia('previous');
      expect(harness.timeline.moveTo).not.toHaveBeenCalled();

      // At clip-1, next should select clip-2
      await harness.controller.navigateMedia('next');
      expect(harness.timeline.setSelection).toHaveBeenCalledWith('clip-2');
      expect(harness.timeline.moveTo).toHaveBeenCalledWith(startTime2);

      // At clip-2, next should do nothing
      vi.mocked(harness.timeline.getSelection).mockReturnValue(['clip-2']);
      vi.mocked(harness.timeline.moveTo).mockClear();
      await harness.controller.navigateMedia('next');
      expect(harness.timeline.moveTo).not.toHaveBeenCalled();

      // At clip-2, previous should select clip-1
      await harness.controller.navigateMedia('previous');
      expect(harness.timeline.setSelection).toHaveBeenCalledWith('clip-1');
      expect(harness.timeline.moveTo).toHaveBeenCalledWith(startTime1);
    });

    it('should navigate using view queryResults when timeline selection is empty in viewer view', async () => {
      const startTime1 = add(WINDOW.start, { minutes: 10 });
      const startTime2 = add(WINDOW.start, { minutes: 20 });
      const media1 = new TestViewMedia({
        mediaType: ViewMediaType.Clip,
        cameraID: CAMERA_ID,
        id: 'clip-1',
        startTime: startTime1,
      });
      const media2 = new TestViewMedia({
        mediaType: ViewMediaType.Clip,
        cameraID: CAMERA_ID,
        id: 'clip-2',
        startTime: startTime2,
      });
      const harness = await createHarness({ media: [media1, media2] });

      vi.mocked(harness.timeline.getSelection).mockReturnValue([]);
      vi.mocked(harness.manager.getView).mockReturnValue(
        createView({
          view: 'media',
          camera: CAMERA_ID,
          queryResults: new QueryResults({
            results: [media1, media2],
            selectedIndex: 0,
          }),
        }),
      );

      await harness.controller.navigateMedia('next');
      expect(harness.timeline.setSelection).toHaveBeenCalledWith('clip-2');
      expect(harness.timeline.moveTo).toHaveBeenCalledWith(startTime2);
    });

    it('should find next and previous by timestamp when current ID is not in items list', async () => {
      const startTime1 = add(WINDOW.start, { minutes: 10 });
      const startTime2 = add(WINDOW.start, { minutes: 30 });
      const media1 = new TestViewMedia({
        mediaType: ViewMediaType.Clip,
        cameraID: CAMERA_ID,
        id: 'clip-1',
        startTime: startTime1,
      });
      const media2 = new TestViewMedia({
        mediaType: ViewMediaType.Clip,
        cameraID: CAMERA_ID,
        id: 'clip-2',
        startTime: startTime2,
      });
      // Dataset only contains clip-1 and clip-2
      const harness = await createHarness({ media: [media1, media2] });

      // View has an unlisted clip between startTime1 and startTime2
      const mediaBetween = new TestViewMedia({
        mediaType: ViewMediaType.Clip,
        cameraID: CAMERA_ID,
        id: 'clip-between',
        startTime: add(WINDOW.start, { minutes: 20 }),
      });

      vi.mocked(harness.timeline.getSelection).mockReturnValue([]);
      vi.mocked(harness.manager.getView).mockReturnValue(
        createView({
          view: 'media',
          camera: CAMERA_ID,
          queryResults: new QueryResults({
            results: [mediaBetween],
            selectedIndex: 0,
          }),
        }),
      );

      await harness.controller.navigateMedia('next');
      expect(harness.timeline.setSelection).toHaveBeenCalledWith('clip-2');
      expect(harness.timeline.moveTo).toHaveBeenCalledWith(startTime2);

      vi.mocked(harness.timeline.setSelection).mockClear();
      vi.mocked(harness.timeline.moveTo).mockClear();

      await harness.controller.navigateMedia('previous');
      expect(harness.timeline.setSelection).toHaveBeenCalledWith('clip-1');
      expect(harness.timeline.moveTo).toHaveBeenCalledWith(startTime1);
    });

    it('should navigate to adjacent media when timeline is panned away from selected media', async () => {
      const startTime1 = add(WINDOW.start, { minutes: 10 });
      const startTime2 = add(WINDOW.start, { minutes: 20 });
      const media1 = new TestViewMedia({
        mediaType: ViewMediaType.Clip,
        cameraID: CAMERA_ID,
        id: 'clip-1',
        startTime: startTime1,
      });
      const media2 = new TestViewMedia({
        mediaType: ViewMediaType.Clip,
        cameraID: CAMERA_ID,
        id: 'clip-2',
        startTime: startTime2,
      });
      const harness = await createHarness({ media: [media1, media2] });

      // Timeline is panned far into future (e.g. 10 hours ahead), selection on timeline is empty
      const pannedWindow = {
        start: add(WINDOW.start, { hours: 10 }),
        end: add(WINDOW.end, { hours: 10 }),
      };
      vi.mocked(harness.timeline.getWindow).mockReturnValue(pannedWindow);
      vi.mocked(harness.timeline.getSelection).mockReturnValue([]);

      // Currently playing media1 in media view
      vi.mocked(harness.manager.getView).mockReturnValue(
        createView({
          view: 'media',
          camera: CAMERA_ID,
          queryResults: new QueryResults({
            results: [media1, media2],
            selectedIndex: 0,
          }),
          context: {
            timeline: {
              window: pannedWindow,
            },
          },
        }),
      );

      await harness.controller.navigateMedia('next');

      // Should select media2 (immediate next), move timeline to startTime2, and remove timeline context
      expect(harness.timeline.setSelection).toHaveBeenCalledWith('clip-2');
      expect(harness.timeline.moveTo).toHaveBeenCalledWith(startTime2);
      expect(harness.manager.setViewByParameters).toHaveBeenCalledWith(
        expect.objectContaining({
          modifiers: expect.arrayContaining([
            expect.objectContaining({ _keys: ['timeline'] }),
          ]),
        }),
      );
    });

    it('should include target query when navigating media', async () => {
      const startTime1 = add(WINDOW.start, { minutes: 10 });
      const startTime2 = add(WINDOW.start, { minutes: 20 });
      const media1 = new TestViewMedia({
        mediaType: ViewMediaType.Clip,
        cameraID: CAMERA_ID,
        id: 'clip-1',
        startTime: startTime1,
      });
      const media2 = new TestViewMedia({
        mediaType: ViewMediaType.Clip,
        cameraID: CAMERA_ID,
        id: 'clip-2',
        startTime: startTime2,
      });
      const harness = await createHarness({ media: [media1, media2] });

      vi.mocked(harness.timeline.getSelection).mockReturnValue(['clip-1']);

      await harness.controller.navigateMedia('next');

      expect(harness.manager.setViewByParameters).toHaveBeenCalledWith(
        expect.objectContaining({
          params: expect.objectContaining({
            view: 'media',
            query: expect.any(Object),
          }),
        }),
      );
    });

    it('should navigate media for selected camera in grid mode', async () => {
      const startTime1 = add(WINDOW.start, { minutes: 10 });
      const startTime2 = add(WINDOW.start, { minutes: 20 });
      const cam1Media1 = new TestViewMedia({
        mediaType: ViewMediaType.Clip,
        cameraID: 'camera-1',
        id: 'cam1-clip-1',
        startTime: startTime1,
      });
      const cam1Media2 = new TestViewMedia({
        mediaType: ViewMediaType.Clip,
        cameraID: 'camera-1',
        id: 'cam1-clip-2',
        startTime: startTime2,
      });
      const cam2Media1 = new TestViewMedia({
        mediaType: ViewMediaType.Clip,
        cameraID: 'camera-2',
        id: 'cam2-clip-1',
        startTime: add(WINDOW.start, { minutes: 15 }),
      });

      const harness = await createHarness({
        media: [cam1Media1, cam2Media1, cam1Media2],
      });

      vi.mocked(harness.timeline.getSelection).mockReturnValue(['cam1-clip-1']);
      vi.mocked(harness.manager.getView).mockReturnValue(
        createView({
          view: 'media',
          displayMode: 'grid',
          camera: 'camera-1',
          queryResults: new QueryResults({
            results: [cam1Media1, cam2Media1, cam1Media2],
            selectedIndex: 0,
          }),
        }),
      );

      await harness.controller.navigateMedia('next');

      // Should select cam1-clip-2 (not cam2-clip-1) and keep camera-1 active
      expect(harness.timeline.setSelection).toHaveBeenCalledWith('cam1-clip-2');
      expect(harness.timeline.moveTo).toHaveBeenCalledWith(startTime2);
      expect(harness.manager.setViewByParameters).toHaveBeenCalledWith(
        expect.objectContaining({
          params: expect.objectContaining({
            camera: 'camera-1',
          }),
        }),
      );
    });

    it('should do nothing when in grid mode and selected camera has no current media or id', async () => {
      const cam1Media = new TestViewMedia({
        mediaType: ViewMediaType.Clip,
        cameraID: 'camera-1',
        id: 'cam1-clip-1',
        startTime: add(WINDOW.start, { minutes: 10 }),
      });
      const harness = await createHarness({
        media: [cam1Media],
      });

      vi.mocked(harness.timeline.getSelection).mockReturnValue([]);
      vi.mocked(harness.manager.getView).mockReturnValue(
        createView({
          view: 'media',
          displayMode: 'grid',
          camera: 'camera-2',
          queryResults: new QueryResults({
            results: [cam1Media],
            selectedIndex: null,
          }),
        }),
      );
      vi.mocked(harness.timeline.setSelection).mockClear();
      vi.mocked(harness.timeline.moveTo).mockClear();

      await harness.controller.navigateMedia('next');
      await harness.controller.navigateMedia('previous');

      expect(harness.timeline.moveTo).not.toHaveBeenCalled();
      expect(harness.timeline.setSelection).not.toHaveBeenCalled();
      expect(harness.manager.setViewByParameters).not.toHaveBeenCalled();
    });
  });

  describe('timelineRangeChanged', () => {
    it('should not re-query view when in viewer view', async () => {
      const harness = await createHarness();
      vi.mocked(harness.manager.getView).mockReturnValue(
        createView({
          view: 'media',
          camera: CAMERA_ID,
          query: new UnifiedQuery(),
        }),
      );

      harness.trigger('rangechanged', {
        start: add(WINDOW.start, { hours: 10 }),
        end: add(WINDOW.end, { hours: 10 }),
        byUser: true,
        event: new Event('rangechanged'),
      });

      expect(
        harness.manager.setViewByParametersWithExistingQuery,
      ).not.toHaveBeenCalled();
    });

    it('should not set seek when range change selects an event media', async () => {
      const event = createEventMedia();
      const harness = await createHarness({ panMode: 'seek', media: [event] });

      harness.trigger('rangechanged', {
        start: WINDOW.start,
        end: WINDOW.end,
        byUser: true,
        event: new Event('rangechanged'),
      });

      const parameters = vi.mocked(harness.manager.setViewByParameters).mock
        .calls[0]?.[0];
      const view = createView();
      parameters?.modifiers?.forEach((modifier) => modifier.modify(view));

      expect(view.context?.mediaViewer?.seek).toBeUndefined();
    });

    it('should not pass selectResult when range changed and no item is selected', async () => {
      const harness = await createHarness();
      const manager = mock<ViewManagerInterface>();
      const query = new UnifiedQuery();
      query.addNode(createReviewQuery(CAMERA_ID));
      manager.getView.mockReturnValue(
        createView({
          view: 'live',
          camera: CAMERA_ID,
          query,
          queryResults: new QueryResults({ results: [], selectedIndex: null }),
        }),
      );
      await harness.controller.setView(mock<ViewManagerEpoch>({ manager }));

      const dragWindow = {
        start: new Date('2025-01-01T10:00:00Z'),
        end: new Date('2025-01-01T11:00:00Z'),
        byUser: true,
        event: new Event('rangechanged') as Event & { additionalEvent: string },
      };

      harness.trigger('rangechanged', dragWindow);

      await vi.waitFor(() => {
        expect(manager.setViewByParametersWithExistingQuery).toHaveBeenCalled();
        const callArgs = vi.mocked(manager.setViewByParametersWithExistingQuery).mock
          .calls[0]?.[0];
        expect(callArgs?.queryExecutorOptions).toBeUndefined();
      });
    });

    it('should ignore click after user range change without pointer held', async () => {
      const event = createEventMedia();
      const harness = await createHarness({ media: [event] });

      // Trigger user range change (e.g. touch pan or trackpad)
      harness.trigger('rangechange', {
        start: WINDOW.start,
        end: WINDOW.end,
        byUser: true,
        event: new Event('touchmove'),
      });

      // Trailing click should be ignored
      harness.trigger('click', {
        what: 'item',
        item: event.getID(),
        event: new MouseEvent('click'),
      });

      // setViewByParameters should not have been called by click
      expect(harness.manager.setViewByParameters).not.toHaveBeenCalled();
    });
  });
});

declare global {
  interface HTMLElementTagNameMap {
    'advanced-camera-card-timeline-controller-test-host': TimelineControllerTestHost;
  }
}
