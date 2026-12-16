import { afterEach, describe, expect, it, vi } from 'vitest';

import { CameraManagerStore } from '../../../src/camera-manager/store';
import { TPLinkCameraManagerEngine } from '../../../src/camera-manager/tplink/engine-tplink';
import {
  TPLinkQueryResultsClassifier,
  type BrowseMediaTPLinkCameraMetadata,
  type TPLinkEventQueryResults,
  type TPLinkRecordingQueryResults,
  type TPLinkRecordingSegmentsQueryResults,
} from '../../../src/camera-manager/tplink/types';
import {
  CameraManagerRequestCache,
  Engine,
  QueryResultsType,
  QueryType,
  type EventQuery,
  type PartialRecordingQuery,
  type QueryReturnType,
  type RecordingQuery,
  type RecordingSegmentsQuery,
} from '../../../src/camera-manager/types';
import {
  BROWSE_MEDIA_CACHE_SECONDS,
  type BrowseMedia,
  type BrowseMediaMetadata,
  type RichBrowseMedia,
} from '../../../src/ha/browse-media/types';
import { BrowseMediaWalker } from '../../../src/ha/browse-media/walker';
import type { EntityRegistryManager } from '../../../src/ha/registry/entity/types';
import { homeAssistantWSRequest } from '../../../src/ha/ws-request';
import { QuerySource, type Limited } from '../../../src/query-source';
import { createCameraConfig } from '../../config/test-utils';
import { EntityRegistryManagerMock } from '../../ha/registry/entity/mock';
import {
  createHASS,
  createHASSManager,
  createRegistryEntity,
  createStateEntity,
} from '../../test-utils';
import { TestViewMedia } from '../../view/test-utils';
import { createStore } from '../test-utils';

vi.mock('../../../src/ha/ws-request');

const TEST_CAMERAS: BrowseMedia = {
  title: 'Tapo: Recordings',
  media_class: 'directory',
  media_content_type: 'video',
  media_content_id: 'media-source://tapo_control',
  children_media_class: 'directory',
  can_play: false,
  can_expand: true,
  thumbnail: null,
  children: [
    {
      title: 'Tapo C520WS Live View',
      media_class: 'directory',
      media_content_type: 'video',
      media_content_id:
        'media-source://tapo_control/tapo_control/?entry=tplink_config_entry_1&title=Tapo+C520WS+Live+View',
      children_media_class: 'directory',
      can_play: false,
      can_expand: true,
      thumbnail: null,
    },
    {
      title: 'Camera Without Entry',
      media_class: 'directory',
      media_content_type: 'video',
      media_content_id: 'media-source://tapo_control/tapo_control/?title=Missing',
      children_media_class: 'directory',
      can_play: false,
      can_expand: true,
      thumbnail: null,
    },
  ],
};

const TEST_DIRECTORIES: BrowseMedia = {
  title: 'Tapo C520WS Live View',
  media_class: 'directory',
  media_content_type: 'video',
  media_content_id:
    'media-source://tapo_control/tapo_control/?entry=tplink_config_entry_1&title=Tapo+C520WS+Live+View',
  children_media_class: 'directory',
  can_play: false,
  can_expand: true,
  thumbnail: null,
  children: [
    {
      title: '20241104',
      media_class: 'directory',
      media_content_type: 'video',
      media_content_id:
        'media-source://tapo_control/tapo_control/?entry=tplink_config_entry_1&title=20241104&date=20241104',
      children_media_class: 'directory',
      can_play: false,
      can_expand: true,
      thumbnail: null,
    },
    {
      title: '2024-11-05',
      media_class: 'directory',
      media_content_type: 'video',
      media_content_id:
        'media-source://tapo_control/tapo_control/?entry=tplink_config_entry_1&title=2024-11-05&date=2024-11-05',
      children_media_class: 'directory',
      can_play: false,
      can_expand: true,
      thumbnail: null,
    },
    {
      title: 'Invalid Date',
      media_class: 'directory',
      media_content_type: 'video',
      media_content_id:
        'media-source://tapo_control/tapo_control/?entry=tplink_config_entry_1&title=Invalid+Date',
      children_media_class: 'directory',
      can_play: false,
      can_expand: true,
      thumbnail: null,
    },
  ],
};

const TEST_FILES: BrowseMedia = {
  title: '20241104',
  media_class: 'directory',
  media_content_type: 'video',
  media_content_id:
    'media-source://tapo_control/tapo_control/?entry=tplink_config_entry_1&title=20241104&date=20241104',
  children_media_class: 'video',
  can_play: false,
  can_expand: true,
  thumbnail: null,
  children: [
    {
      title: '21:20:00 - 21:25:00',
      media_class: 'directory',
      media_content_type: 'video',
      media_content_id:
        'media-source://tapo_control/tapo_control/?entry=tplink_config_entry_1&title=21%3A20%3A00+-+21%3A25%3A00&startDate=1730755200&endDate=1730755500',
      children_media_class: null,
      can_play: true,
      can_expand: false,
      thumbnail: 'https://thumbnail.local/1.jpg',
    },
    {
      title: '21:30:00 - 21:35:00',
      media_class: 'directory',
      media_content_type: 'video',
      media_content_id:
        'media-source://tapo_control/tapo_control/?entry=tplink_config_entry_1&title=21%3A30%3A00+-+21%3A35%3A00',
      children_media_class: null,
      can_play: true,
      can_expand: false,
      thumbnail: null,
    },
    {
      title: '21:40:00',
      media_class: 'video',
      media_content_type: 'video',
      media_content_id:
        'media-source://tapo_control/tapo_control/?entry=tplink_config_entry_1&title=21%3A40%3A00',
      children_media_class: null,
      can_play: true,
      can_expand: false,
      thumbnail: null,
    },
    {
      title: 'Not A Video',
      media_class: 'directory',
      media_content_type: 'other',
      media_content_id:
        'media-source://tapo_control/tapo_control/?entry=tplink_config_entry_1&title=Not+A+Video',
      children_media_class: null,
      can_play: false,
      can_expand: false,
      thumbnail: null,
    },
    {
      title: 'Invalid',
      media_class: 'video',
      media_content_type: 'video',
      media_content_id:
        'media-source://tapo_control/tapo_control/?entry=tplink_config_entry_1&title=Invalid',
      children_media_class: null,
      can_play: true,
      can_expand: false,
      thumbnail: null,
    },
  ],
};

const createEngine = (options?: {
  entityRegistryManager?: EntityRegistryManager;
  browseMediaManager?: BrowseMediaWalker;
  requestCache?: CameraManagerRequestCache;
}): TPLinkCameraManagerEngine => {
  return new TPLinkCameraManagerEngine(
    options?.entityRegistryManager ?? new EntityRegistryManagerMock(),
    createHASSManager(),
    options?.browseMediaManager ?? new BrowseMediaWalker(),
    options?.requestCache ?? new CameraManagerRequestCache(),
  );
};

const cameraEntity = createRegistryEntity({
  entity_id: 'camera.tapo_c520ws_39d3_live_view',
  unique_id: '80115E1CF270233D6FC2FCD4028181A7206CDB30-live_view',
  platform: 'tplink',
  config_entry_id: 'tplink_config_entry_1',
});

const createPopulatedEngine = (options?: {
  browseMediaManager?: BrowseMediaWalker;
  requestCache?: CameraManagerRequestCache;
}): TPLinkCameraManagerEngine => {
  const entityRegistryManager = new EntityRegistryManagerMock([cameraEntity]);
  return createEngine({
    entityRegistryManager,
    ...options,
  });
};

const createStoreWithTPLinkCamera = async (
  engine: TPLinkCameraManagerEngine,
  cameraConfigOverrides?: Record<string, unknown>,
): Promise<CameraManagerStore> => {
  const store = new CameraManagerStore();
  const camera = await engine.createCamera(
    createCameraConfig({
      camera_entity: 'camera.tapo_c520ws_39d3_live_view',
      id: 'tapo_office',
      tplink: { continuous_folder: 'continuous' },
      ...cameraConfigOverrides,
    }),
  );
  store.addCamera(camera);
  vi.mocked(homeAssistantWSRequest).mockClear();
  return store;
};

describe('TPLinkQueryResultsClassifier', () => {
  it('should correctly identify matching results', () => {
    expect(
      TPLinkQueryResultsClassifier.isTPLinkEventQueryResults({
        type: QueryResultsType.Event,
        engine: Engine.TPLink,
      }),
    ).toBeTruthy();
  });

  it('should correctly identify non-matching results', () => {
    expect(
      TPLinkQueryResultsClassifier.isTPLinkEventQueryResults({
        type: QueryResultsType.Event,
        engine: Engine.Generic,
      }),
    ).toBeFalsy();

    expect(
      TPLinkQueryResultsClassifier.isTPLinkEventQueryResults({
        type: QueryResultsType.Recording,
        engine: Engine.TPLink,
      }),
    ).toBeFalsy();
  });

  it('should correctly identify matching recording segments results', () => {
    expect(
      TPLinkQueryResultsClassifier.isTPLinkRecordingSegmentsQueryResults({
        type: QueryResultsType.RecordingSegments,
        engine: Engine.TPLink,
      }),
    ).toBeTruthy();
  });

  it('should correctly identify non-matching recording segments results', () => {
    expect(
      TPLinkQueryResultsClassifier.isTPLinkRecordingSegmentsQueryResults({
        type: QueryResultsType.RecordingSegments,
        engine: Engine.Generic,
      }),
    ).toBeFalsy();

    expect(
      TPLinkQueryResultsClassifier.isTPLinkRecordingSegmentsQueryResults({
        type: QueryResultsType.Event,
        engine: Engine.TPLink,
      }),
    ).toBeFalsy();
  });
});

describe('TPLinkCameraManagerEngine', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('should get correct engine type', () => {
    const engine = createEngine();
    expect(engine.getEngineType()).toBe(Engine.TPLink);
  });

  it('should create camera with clips capability', async () => {
    const engine = createPopulatedEngine();
    const config = createCameraConfig({
      camera_entity: 'camera.tapo_c520ws_39d3_live_view',
      id: 'tapo_office',
    });

    const camera = await engine.createCamera(config);

    expect(camera.getConfig()).toBe(config);
    expect(camera.getEngine()).toBe(engine);
    expect(camera.getCapabilities()?.getRawCapabilities()).toEqual({
      '2-way-audio': false,
      clips: true,
      recordings: false,
      'remote-control-entity': true,
      live: true,
      menu: true,
      substream: true,
      trigger: true,
    });
  });

  it('should get camera metadata with tplink icon', () => {
    const cameraConfig = createCameraConfig({
      title: 'Tapo Office',
      camera_entity: 'camera.tapo_c520ws_39d3_live_view',
      icon: 'mdi:camera',
    });
    const engine = createEngine();
    expect(engine.getCameraMetadata(createHASS(), cameraConfig)).toEqual({
      engineIcon: 'tplink',
      icon: {
        icon: 'mdi:camera',
        entity: 'camera.tapo_c520ws_39d3_live_view',
        fallback: 'mdi:video',
      },
      title: 'Tapo Office',
    });
  });

  it('should get camera metadata with auto-detected title', () => {
    const cameraConfig = createCameraConfig({
      camera_entity: 'camera.tapo_c520ws_39d3_live_view',
    });
    const hass = createHASS({
      'camera.tapo_c520ws_39d3_live_view': {
        entity_id: 'camera.tapo_c520ws_39d3_live_view',
        state: 'idle',
        attributes: {
          friendly_name: 'Tapo C520WS Live View',
        },
        last_changed: '',
        last_updated: '',
        context: { id: '', user_id: null, parent_id: null },
      },
    });
    const engine = createEngine();
    expect(engine.getCameraMetadata(hass, cameraConfig)).toEqual({
      engineIcon: 'tplink',
      icon: {
        entity: 'camera.tapo_c520ws_39d3_live_view',
        fallback: 'mdi:video',
      },
      title: 'Tapo C520WS Live View',
    });
  });

  describe('getEvents', () => {
    describe('should return null for unsupported features', () => {
      it.each([
        ['with favorite', { favorite: true }],
        ['with tags', { tags: new Set(['gate']) }],
        ['with what', { what: new Set(['car']) }],
        ['with where', { where: new Set(['office']) }],
        ['with hasSnapshot', { hasSnapshot: true }],
      ])('%s', async (_name: string, query: Partial<EventQuery>) => {
        const engine = createEngine();
        expect(
          await engine.getEvents(createHASS(), createStore(), {
            ...query,
            source: QuerySource.Camera,
            cameraIDs: new Set(['tapo_office']),
            type: QueryType.Event,
          }),
        ).toBeNull();
      });
    });

    it('should return empty events if camera not in store', async () => {
      const engine = createEngine();
      const store = createStore();
      const results = await engine.getEvents(createHASS(), store, {
        source: QuerySource.Camera,
        type: QueryType.Event,
        cameraIDs: new Set(['non_existent']),
      });

      expect(results).toBeDefined();
      const firstResult = Array.from(
        results?.values() ?? [],
      )[0] as TPLinkEventQueryResults;
      expect(firstResult.browseMedia).toEqual([]);
    });

    it('should return empty events if camera has no config_entry_id', async () => {
      const entityWithoutConfig = createRegistryEntity({
        entity_id: 'camera.no_config',
        platform: 'tplink',
        config_entry_id: null,
      });
      const engine = createEngine({
        entityRegistryManager: new EntityRegistryManagerMock([entityWithoutConfig]),
      });
      const camera = await engine.createCamera(
        createCameraConfig({
          camera_entity: 'camera.no_config',
          id: 'no_config',
        }),
      );
      const store = new CameraManagerStore();
      store.addCamera(camera);
      vi.mocked(homeAssistantWSRequest).mockResolvedValueOnce(TEST_CAMERAS);

      const results = await engine.getEvents(createHASS(), store, {
        source: QuerySource.Camera,
        type: QueryType.Event,
        cameraIDs: new Set(['no_config']),
      });

      const firstResult = Array.from(
        results?.values() ?? [],
      )[0] as TPLinkEventQueryResults;
      expect(firstResult.browseMedia).toEqual([]);
    });

    it('should return empty events if camera not found in tapo_control media', async () => {
      const engine = createPopulatedEngine();
      const store = await createStoreWithTPLinkCamera(engine);

      vi.mocked(homeAssistantWSRequest).mockResolvedValueOnce({
        title: 'Tapo: Recordings',
        media_class: 'directory',
        media_content_type: 'video',
        media_content_id: 'media-source://tapo_control',
        children_media_class: 'directory',
        can_play: false,
        can_expand: true,
        thumbnail: null,
        children: [],
      });

      const results = await engine.getEvents(createHASS(), store, {
        source: QuerySource.Camera,
        type: QueryType.Event,
        cameraIDs: new Set(['tapo_office']),
      });

      const firstResult = Array.from(
        results?.values() ?? [],
      )[0] as TPLinkEventQueryResults;
      expect(firstResult.browseMedia).toEqual([]);
    });

    it('should return empty events if camera in store is not a TPLinkCamera', async () => {
      const engine = createEngine();
      const store = createStore([{ cameraID: 'generic_camera' }]);

      const results = await engine.getEvents(createHASS(), store, {
        source: QuerySource.Camera,
        type: QueryType.Event,
        cameraIDs: new Set(['generic_camera']),
      });

      const firstResult = Array.from(
        results?.values() ?? [],
      )[0] as TPLinkEventQueryResults;
      expect(firstResult.browseMedia).toEqual([]);
    });

    it('should successfully get events without cache', async () => {
      const engine = createPopulatedEngine();
      const store = await createStoreWithTPLinkCamera(engine);

      vi.mocked(homeAssistantWSRequest)
        .mockResolvedValueOnce(TEST_CAMERAS)
        .mockResolvedValueOnce(TEST_DIRECTORIES)
        .mockResolvedValueOnce(TEST_FILES);

      const query: EventQuery = {
        source: QuerySource.Camera,
        type: QueryType.Event,
        cameraIDs: new Set(['tapo_office']),
        start: new Date('2024-11-04T00:00:00'),
        end: new Date('2024-11-04T23:59:59'),
      };

      const results = await engine.getEvents(createHASS(), store, query, {
        allowCached: false,
      });

      const firstResult = Array.from(
        results?.values() ?? [],
      )[0] as TPLinkEventQueryResults;

      expect(firstResult.engine).toBe(Engine.TPLink);
      expect(firstResult.type).toBe(QueryResultsType.Event);
      // TEST_FILES has 3 valid video items out of 5
      expect(firstResult.browseMedia.length).toBe(3);

      const firstItem = firstResult.browseMedia[0];
      expect(firstItem._metadata).toEqual({
        cameraID: 'tapo_office',
        startTime: new Date(2024, 10, 4, 21, 40, 0),
        endTime: new Date(2024, 10, 4, 21, 40, 30),
      });

      // Second item parsed from title "21:30:00 - 21:35:00" relative to directory 2024-11-04
      const secondItem = firstResult.browseMedia[1];
      expect(secondItem._metadata).toEqual({
        cameraID: 'tapo_office',
        startTime: new Date(2024, 10, 4, 21, 30, 0),
        endTime: new Date(2024, 10, 4, 21, 35, 0),
      });

      // Third item parsed from URL params
      const thirdItem = firstResult.browseMedia[2];
      expect(thirdItem._metadata).toEqual({
        cameraID: 'tapo_office',
        startTime: new Date(1730755200 * 1000),
        endTime: new Date(1730755500 * 1000),
        thumbnailOverride: 'https://thumbnail.local/1.jpg',
      });
      expect(thirdItem.media_class).toBe('video');
    });

    it('should use request cache on repeat queries', async () => {
      const requestCache = new CameraManagerRequestCache();
      const engine = createPopulatedEngine({ requestCache });
      const store = await createStoreWithTPLinkCamera(engine);

      vi.mocked(homeAssistantWSRequest)
        .mockResolvedValueOnce(TEST_CAMERAS)
        .mockResolvedValueOnce(TEST_DIRECTORIES)
        .mockResolvedValueOnce(TEST_FILES);

      const query: EventQuery = {
        source: QuerySource.Camera,
        type: QueryType.Event,
        cameraIDs: new Set(['tapo_office']),
        start: new Date('2024-11-04T00:00:00'),
        end: new Date('2024-11-04T23:59:59'),
      };

      const results1 = await engine.getEvents(createHASS(), store, query);
      expect(homeAssistantWSRequest).toHaveBeenCalledTimes(3);

      const results2 = await engine.getEvents(createHASS(), store, query);
      expect(homeAssistantWSRequest).toHaveBeenCalledTimes(3);

      const first1 = Array.from(results1?.values() ?? [])[0];
      const first2 = Array.from(results2?.values() ?? [])[0];
      expect(first2).toEqual({ ...first1, cached: true });
    });

    it('should respect query limit', async () => {
      const engine = createPopulatedEngine();
      const store = await createStoreWithTPLinkCamera(engine);

      vi.mocked(homeAssistantWSRequest)
        .mockResolvedValueOnce(TEST_CAMERAS)
        .mockResolvedValueOnce(TEST_DIRECTORIES)
        .mockResolvedValueOnce(TEST_FILES)
        .mockResolvedValueOnce(TEST_FILES);

      const query: Limited<EventQuery> = {
        source: QuerySource.Camera,
        type: QueryType.Event,
        cameraIDs: new Set(['tapo_office']),
        limit: 1,
      };

      const results = await engine.getEvents(createHASS(), store, query, {
        allowCached: false,
      });

      const firstResult = Array.from(
        results?.values() ?? [],
      )[0] as TPLinkEventQueryResults;
      expect(firstResult.browseMedia.length).toBe(1);
    });
  });

  describe('generateMediaFromEvents', () => {
    it('should convert browse media events to view media', async () => {
      const engine = createPopulatedEngine();
      const store = await createStoreWithTPLinkCamera(engine);

      vi.mocked(homeAssistantWSRequest)
        .mockResolvedValueOnce(TEST_CAMERAS)
        .mockResolvedValueOnce(TEST_DIRECTORIES)
        .mockResolvedValueOnce(TEST_FILES);

      const query: EventQuery = {
        source: QuerySource.Camera,
        type: QueryType.Event,
        cameraIDs: new Set(['tapo_office']),
        start: new Date('2024-11-04T00:00:00'),
        end: new Date('2024-11-04T23:59:59'),
      };

      const resultsMap = await engine.getEvents(createHASS(), store, query, {
        allowCached: false,
      });
      const results = Array.from(
        resultsMap?.values() ?? [],
      )[0] as TPLinkEventQueryResults;

      const media = engine.generateMediaFromEvents(createHASS(), store, query, results);
      expect(media?.length).toBe(3);
      expect(media?.[0].getContentID()).toBe(
        'media-source://tapo_control/tapo_control/?entry=tplink_config_entry_1&title=21%3A40%3A00',
      );
      expect(media?.[2].getContentID()).toBe(
        'media-source://tapo_control/tapo_control/?entry=tplink_config_entry_1&title=21%3A20%3A00+-+21%3A25%3A00&startDate=1730755200&endDate=1730755500',
      );
    });

    it('should return null for non-tplink results', () => {
      const engine = createEngine();
      const store = createStore();
      const query: EventQuery = {
        source: QuerySource.Camera,
        type: QueryType.Event,
        cameraIDs: new Set(['tapo_office']),
      };

      const results: QueryReturnType<EventQuery> = {
        engine: Engine.Generic,
        type: QueryResultsType.Event,
      };

      expect(
        engine.generateMediaFromEvents(createHASS(), store, query, results),
      ).toBeNull();
    });
  });

  describe('generateDefaultRecordingQuery', () => {
    it('should generate default recording query', () => {
      const engine = createEngine();
      const store = createStore();
      const cameraIDs = new Set(['camera_1', 'camera_2']);
      const start = new Date('2024-11-04T00:00:00');
      const query: PartialRecordingQuery = { start };

      expect(engine.generateDefaultRecordingQuery(store, cameraIDs, query)).toEqual([
        {
          source: QuerySource.Camera,
          type: QueryType.Recording,
          cameraIDs: cameraIDs,
          start,
        },
      ]);
    });
  });

  describe('getRecordings', () => {
    describe('should return null for unsupported features', () => {
      it.each([
        ['with favorite', { favorite: true }],
        ['with tags', { tags: new Set(['gate']) }],
        ['with what', { what: new Set(['car']) }],
        ['with where', { where: new Set(['office']) }],
      ])('%s', async (_name: string, query: Partial<RecordingQuery>) => {
        const engine = createEngine();
        expect(
          await engine.getRecordings(createHASS(), createStore(), {
            ...query,
            source: QuerySource.Camera,
            cameraIDs: new Set(['tapo_office']),
            type: QueryType.Recording,
          }),
        ).toBeNull();
      });
    });

    it('should successfully get recordings', async () => {
      const engine = createPopulatedEngine();
      const store = await createStoreWithTPLinkCamera(engine);

      vi.mocked(homeAssistantWSRequest)
        .mockResolvedValueOnce(TEST_CAMERAS)
        .mockResolvedValueOnce(TEST_DIRECTORIES)
        .mockResolvedValueOnce(TEST_FILES);

      const query: RecordingQuery = {
        source: QuerySource.Camera,
        type: QueryType.Recording,
        cameraIDs: new Set(['tapo_office']),
        start: new Date('2024-11-04T00:00:00'),
        end: new Date('2024-11-04T23:59:59'),
      };

      const results = await engine.getRecordings(createHASS(), store, query, {
        allowCached: false,
      });

      const firstResult = Array.from(
        results?.values() ?? [],
      )[0] as TPLinkRecordingQueryResults;

      expect(firstResult.engine).toBe(Engine.TPLink);
      expect(firstResult.type).toBe(QueryResultsType.Recording);
      expect(firstResult.browseMedia.length).toBe(3);
    });

    it('should use request cache on repeat queries', async () => {
      const requestCache = new CameraManagerRequestCache();
      const engine = createPopulatedEngine({ requestCache });
      const store = await createStoreWithTPLinkCamera(engine);

      vi.mocked(homeAssistantWSRequest)
        .mockResolvedValueOnce(TEST_CAMERAS)
        .mockResolvedValueOnce(TEST_DIRECTORIES)
        .mockResolvedValueOnce(TEST_FILES);

      const query: RecordingQuery = {
        source: QuerySource.Camera,
        type: QueryType.Recording,
        cameraIDs: new Set(['tapo_office']),
        start: new Date('2024-11-04T00:00:00'),
        end: new Date('2024-11-04T23:59:59'),
      };

      const results1 = await engine.getRecordings(createHASS(), store, query);
      expect(homeAssistantWSRequest).toHaveBeenCalledTimes(3);

      const results2 = await engine.getRecordings(createHASS(), store, query);
      expect(homeAssistantWSRequest).toHaveBeenCalledTimes(3);

      const first1 = Array.from(results1?.values() ?? [])[0];
      const first2 = Array.from(results2?.values() ?? [])[0];
      expect(first2).toEqual({ ...first1, cached: true });
    });

    it('should return empty recordings when continuous_folder is not configured', async () => {
      const engine = createPopulatedEngine();
      const store = await createStoreWithTPLinkCamera(engine, {
        tplink: {},
      });

      const query: RecordingQuery = {
        source: QuerySource.Camera,
        type: QueryType.Recording,
        cameraIDs: new Set(['tapo_office']),
        start: new Date('2024-11-04T00:00:00'),
        end: new Date('2024-11-04T23:59:59'),
      };

      const results = await engine.getRecordings(createHASS(), store, query, {
        allowCached: false,
      });

      expect(results?.size ?? 0).toBe(0);
    });
  });

  describe('generateMediaFromRecordings', () => {
    it('should convert browse media recordings to view media', async () => {
      const engine = createPopulatedEngine();
      const store = await createStoreWithTPLinkCamera(engine);

      vi.mocked(homeAssistantWSRequest)
        .mockResolvedValueOnce(TEST_CAMERAS)
        .mockResolvedValueOnce(TEST_DIRECTORIES)
        .mockResolvedValueOnce(TEST_FILES);

      const query: RecordingQuery = {
        source: QuerySource.Camera,
        type: QueryType.Recording,
        cameraIDs: new Set(['tapo_office']),
        start: new Date('2024-11-04T00:00:00'),
        end: new Date('2024-11-04T23:59:59'),
      };

      const resultsMap = await engine.getRecordings(createHASS(), store, query, {
        allowCached: false,
      });
      const results = Array.from(
        resultsMap?.values() ?? [],
      )[0] as TPLinkRecordingQueryResults;

      const media = engine.generateMediaFromRecordings(
        createHASS(),
        store,
        query,
        results,
      );
      expect(media?.length).toBe(3);
      expect(media?.[0].getContentID()).toBe(
        'media-source://tapo_control/tapo_control/?entry=tplink_config_entry_1&title=21%3A40%3A00',
      );
    });

    it('should return null for non-tplink results', () => {
      const engine = createEngine();
      const store = createStore();
      const query: RecordingQuery = {
        source: QuerySource.Camera,
        type: QueryType.Recording,
        cameraIDs: new Set(['tapo_office']),
      };

      const results: QueryReturnType<RecordingQuery> = {
        engine: Engine.Generic,
        type: QueryResultsType.Recording,
      };

      expect(
        engine.generateMediaFromRecordings(createHASS(), store, query, results),
      ).toBeNull();
    });
  });

  describe('generateDefaultRecordingSegmentsQuery', () => {
    it('should generate default recording segments query', () => {
      const engine = createEngine();
      const store = new CameraManagerStore();
      const start = new Date(2026, 8, 26, 10, 0, 0);
      const end = new Date(2026, 8, 26, 11, 0, 0);

      const queries = engine.generateDefaultRecordingSegmentsQuery(
        store,
        new Set(['tapo_office']),
        { start, end },
      );

      expect(queries).toEqual([
        {
          type: QueryType.RecordingSegments,
          cameraIDs: new Set(['tapo_office']),
          start,
          end,
        },
      ]);
    });

    it('should return null if start or end is missing', () => {
      const engine = createEngine();
      const store = new CameraManagerStore();

      expect(
        engine.generateDefaultRecordingSegmentsQuery(
          store,
          new Set(['tapo_office']),
          {},
        ),
      ).toBeNull();
    });

    it('should filter out cameras without continuous_folder configured', async () => {
      const engine = createPopulatedEngine();
      const store = await createStoreWithTPLinkCamera(engine, {
        id: 'cam_with_continuous',
        tplink: { continuous_folder: 'continuous' },
      });
      const cameraWithoutContinuous = await engine.createCamera(
        createCameraConfig({
          camera_entity: 'camera.tapo_c520ws_39d3_live_view',
          id: 'cam_without_continuous',
          tplink: {},
        }),
      );
      store.addCamera(cameraWithoutContinuous);

      const start = new Date(2026, 8, 26, 10, 0, 0);
      const end = new Date(2026, 8, 26, 11, 0, 0);

      const queries = engine.generateDefaultRecordingSegmentsQuery(
        store,
        new Set(['cam_with_continuous', 'cam_without_continuous']),
        { start, end },
      );

      expect(queries).toEqual([
        {
          type: QueryType.RecordingSegments,
          cameraIDs: new Set(['cam_with_continuous']),
          start,
          end,
        },
      ]);
    });

    it('should return null when no cameras have continuous_folder configured', async () => {
      const engine = createPopulatedEngine();
      const store = await createStoreWithTPLinkCamera(engine, {
        id: 'sala_02',
        tplink: {},
      });

      const start = new Date(2026, 8, 26, 10, 0, 0);
      const end = new Date(2026, 8, 26, 11, 0, 0);

      const queries = engine.generateDefaultRecordingSegmentsQuery(
        store,
        new Set(['sala_02']),
        { start, end },
      );

      expect(queries).toBeNull();
    });
  });

  describe('getRecordingSegments', () => {
    it('should successfully get recording segments from continuous recordings', async () => {
      const engine = createPopulatedEngine();
      const store = await createStoreWithTPLinkCamera(engine);

      vi.mocked(homeAssistantWSRequest)
        .mockResolvedValueOnce(TEST_CAMERAS)
        .mockResolvedValueOnce(TEST_DIRECTORIES)
        .mockResolvedValueOnce(TEST_FILES);

      const query: RecordingSegmentsQuery = {
        type: QueryType.RecordingSegments,
        cameraIDs: new Set(['tapo_office']),
        start: new Date(2024, 10, 4, 0, 0, 0),
        end: new Date(2024, 10, 4, 23, 59, 59),
      };

      const results = await engine.getRecordingSegments(createHASS(), store, query, {
        allowCached: false,
      });

      expect(results).not.toBeNull();
      const firstResult = Array.from(
        results?.values() ?? [],
      )[0] as TPLinkRecordingSegmentsQueryResults;

      expect(firstResult.engine).toBe(Engine.TPLink);
      expect(firstResult.type).toBe(QueryResultsType.RecordingSegments);
      expect(firstResult.segments.length).toBe(3);
      expect(firstResult.segments[0]).toEqual({
        start_time: Math.floor(new Date(2024, 10, 4, 21, 40, 0).getTime() / 1000),
        end_time: Math.floor(new Date(2024, 10, 4, 21, 40, 30).getTime() / 1000),
        id: 'media-source://tapo_control/tapo_control/?entry=tplink_config_entry_1&title=21%3A40%3A00',
      });
    });

    it('should return empty segments when continuous_folder is not configured', async () => {
      const engine = createPopulatedEngine();
      const store = await createStoreWithTPLinkCamera(engine, {
        tplink: {},
      });

      const query: RecordingSegmentsQuery = {
        type: QueryType.RecordingSegments,
        cameraIDs: new Set(['tapo_office']),
        start: new Date(2024, 10, 4, 0, 0, 0),
        end: new Date(2024, 10, 4, 23, 59, 59),
      };

      const results = await engine.getRecordingSegments(createHASS(), store, query, {
        allowCached: false,
      });

      expect(results?.size ?? 0).toBe(0);
    });

    it('should use request cache on repeat queries', async () => {
      const requestCache = new CameraManagerRequestCache();
      const engine = createPopulatedEngine({ requestCache });
      const store = await createStoreWithTPLinkCamera(engine);

      vi.mocked(homeAssistantWSRequest)
        .mockResolvedValueOnce(TEST_CAMERAS)
        .mockResolvedValueOnce(TEST_DIRECTORIES)
        .mockResolvedValueOnce(TEST_FILES);

      const query: RecordingSegmentsQuery = {
        type: QueryType.RecordingSegments,
        cameraIDs: new Set(['tapo_office']),
        start: new Date(2024, 10, 4, 0, 0, 0),
        end: new Date(2024, 10, 4, 23, 59, 59),
      };

      const results1 = await engine.getRecordingSegments(createHASS(), store, query);
      expect(homeAssistantWSRequest).toHaveBeenCalledTimes(3);

      const results2 = await engine.getRecordingSegments(createHASS(), store, query);
      expect(homeAssistantWSRequest).toHaveBeenCalledTimes(3);

      const first1 = Array.from(results1?.values() ?? [])[0];
      const first2 = Array.from(results2?.values() ?? [])[0];
      expect(first2).toEqual({ ...first1, cached: true });
    });
  });

  describe('getQueryResultMaxAge', () => {
    it('should return cache seconds for Event and Recording queries', () => {
      const engine = createEngine();

      expect(
        engine.getQueryResultMaxAge({
          type: QueryType.Event,
          cameraIDs: new Set(['tapo_office']),
        }),
      ).toBe(BROWSE_MEDIA_CACHE_SECONDS);

      expect(
        engine.getQueryResultMaxAge({
          type: QueryType.Recording,
          cameraIDs: new Set(['tapo_office']),
        }),
      ).toBe(BROWSE_MEDIA_CACHE_SECONDS);

      expect(
        engine.getQueryResultMaxAge({
          type: QueryType.RecordingSegments,
          cameraIDs: new Set(['tapo_office']),
        }),
      ).toBeNull();
    });
  });

  describe('getMediaMetadata', () => {
    it('should return days from matching directories', async () => {
      const engine = createPopulatedEngine();
      const store = await createStoreWithTPLinkCamera(engine);

      vi.mocked(homeAssistantWSRequest)
        .mockResolvedValueOnce(TEST_CAMERAS)
        .mockResolvedValueOnce(TEST_DIRECTORIES);

      const metadata = await engine.getMediaMetadata(
        createHASS(),
        store,
        {
          type: QueryType.MediaMetadata,
          cameraIDs: new Set(['tapo_office']),
        },
        { allowCached: false },
      );

      const firstResult = Array.from(metadata?.values() ?? [])[0];
      expect(firstResult.metadata.days).toEqual(new Set(['2024-11-04', '2024-11-05']));
    });

    it('should return cached media metadata', async () => {
      const requestCache = new CameraManagerRequestCache();
      const engine = createPopulatedEngine({ requestCache });
      const store = await createStoreWithTPLinkCamera(engine);

      vi.mocked(homeAssistantWSRequest)
        .mockResolvedValueOnce(TEST_CAMERAS)
        .mockResolvedValueOnce(TEST_DIRECTORIES);

      const query = {
        type: QueryType.MediaMetadata as const,
        cameraIDs: new Set(['tapo_office']),
      };

      const result1 = await engine.getMediaMetadata(createHASS(), store, query);
      expect(homeAssistantWSRequest).toHaveBeenCalledTimes(2);

      const result2 = await engine.getMediaMetadata(createHASS(), store, query);
      expect(homeAssistantWSRequest).toHaveBeenCalledTimes(2);

      const firstResult1 = Array.from(result1?.values() ?? [])[0];
      const firstResult2 = Array.from(result2?.values() ?? [])[0];
      expect(firstResult2).toEqual({ ...firstResult1, cached: true });
    });

    it('should return empty metadata if camera not found in store', async () => {
      const engine = createEngine();
      const store = createStore();

      const metadata = await engine.getMediaMetadata(createHASS(), store, {
        type: QueryType.MediaMetadata,
        cameraIDs: new Set(['unknown']),
      });

      const firstResult = Array.from(metadata?.values() ?? [])[0];
      expect(firstResult?.metadata?.days).toBeUndefined();
    });

    it('should return empty metadata if camera not found in tapo_control media', async () => {
      const engine = createPopulatedEngine();
      const store = await createStoreWithTPLinkCamera(engine);

      vi.mocked(homeAssistantWSRequest).mockResolvedValueOnce({
        title: 'Tapo: Recordings',
        media_class: 'directory',
        media_content_type: 'video',
        media_content_id: 'media-source://tapo_control',
        children_media_class: 'directory',
        can_play: false,
        can_expand: true,
        thumbnail: null,
        children: [],
      });

      const metadata = await engine.getMediaMetadata(createHASS(), store, {
        type: QueryType.MediaMetadata,
        cameraIDs: new Set(['tapo_office']),
      });

      const firstResult = Array.from(metadata?.values() ?? [])[0];
      expect(firstResult?.metadata?.days).toBeUndefined();
    });

    it('should return empty metadata if camera in store is not a TPLinkCamera', async () => {
      const engine = createEngine();
      const store = createStore([{ cameraID: 'generic_camera' }]);

      const metadata = await engine.getMediaMetadata(createHASS(), store, {
        type: QueryType.MediaMetadata,
        cameraIDs: new Set(['generic_camera']),
      });

      const firstResult = Array.from(metadata?.values() ?? [])[0];
      expect(firstResult?.metadata?.days).toBeUndefined();
    });

    it('should return days from both continuous_folder and events_folder in Cold Storage', async () => {
      const entity = createRegistryEntity({
        entity_id: 'camera.cozinha_hd_stream',
        platform: 'tplink',
        config_entry_id: 'cozinha_entry',
        device_id: 'cozinha_device',
      });
      const engine = createEngine({
        entityRegistryManager: new EntityRegistryManagerMock([entity]),
      });
      const camera = await engine.createCamera(
        createCameraConfig({
          camera_entity: 'camera.cozinha_hd_stream',
          id: 'cozinha',
          title: 'Cozinha HD Stream',
          tplink: {
            continuous_folder: ' continuous ',
            events_folder: '/events/',
          },
        }),
      );
      const store = new CameraManagerStore();
      store.addCamera(camera);

      const COZINHA_ROOT: BrowseMedia = {
        title: 'Cozinha',
        media_class: 'directory',
        media_content_type: 'video',
        media_content_id: 'media-source://media_source/local/tapo/Cozinha',
        children_media_class: 'directory',
        can_play: false,
        can_expand: true,
        thumbnail: null,
        children: [
          {
            title: 'videos',
            media_class: 'directory',
            media_content_type: 'video',
            media_content_id: 'media-source://media_source/local/tapo/Cozinha/videos',
            children_media_class: 'directory',
            can_play: false,
            can_expand: true,
            thumbnail: null,
          },
        ],
      };

      const VIDEOS_DIR: BrowseMedia = {
        title: 'videos',
        media_class: 'directory',
        media_content_type: 'video',
        media_content_id: 'media-source://media_source/local/tapo/Cozinha/videos',
        children_media_class: 'directory',
        can_play: false,
        can_expand: true,
        thumbnail: null,
        children: [
          {
            title: 'continuous',
            media_class: 'directory',
            media_content_type: 'video',
            media_content_id:
              'media-source://media_source/local/tapo/Cozinha/videos/continuous',
            children_media_class: 'directory',
            can_play: false,
            can_expand: true,
            thumbnail: null,
          },
          {
            title: 'events',
            media_class: 'directory',
            media_content_type: 'video',
            media_content_id:
              'media-source://media_source/local/tapo/Cozinha/videos/events',
            children_media_class: 'directory',
            can_play: false,
            can_expand: true,
            thumbnail: null,
          },
        ],
      };

      const CONTINUOUS_DATES: BrowseMedia = {
        title: 'continuous',
        media_class: 'directory',
        media_content_type: 'video',
        media_content_id:
          'media-source://media_source/local/tapo/Cozinha/videos/continuous',
        children_media_class: 'directory',
        can_play: false,
        can_expand: true,
        thumbnail: null,
        children: [
          {
            title: '2026-09-15',
            media_class: 'directory',
            media_content_type: 'video',
            media_content_id:
              'media-source://media_source/local/tapo/Cozinha/videos/continuous/2026-09-15',
            children_media_class: 'directory',
            can_play: false,
            can_expand: true,
            thumbnail: null,
          },
        ],
      };

      const EVENTS_DATES: BrowseMedia = {
        title: 'events',
        media_class: 'directory',
        media_content_type: 'video',
        media_content_id: 'media-source://media_source/local/tapo/Cozinha/videos/events',
        children_media_class: 'directory',
        can_play: false,
        can_expand: true,
        thumbnail: null,
        children: [
          {
            title: '2026-09-16',
            media_class: 'directory',
            media_content_type: 'video',
            media_content_id:
              'media-source://media_source/local/tapo/Cozinha/videos/events/2026-09-16',
            children_media_class: 'directory',
            can_play: false,
            can_expand: true,
            thumbnail: null,
          },
        ],
      };

      const hass = createHASS({
        'camera.cozinha_hd_stream': createStateEntity({
          entity_id: 'camera.cozinha_hd_stream',
          state: 'idle',
          attributes: {
            storage_path: '/media/tapo/Cozinha',
          },
        }),
      });

      vi.mocked(homeAssistantWSRequest).mockImplementation(
        async (...args: unknown[]) => {
          const request = (args[2] ?? args[1]) as
            | { media_content_id?: string }
            | undefined;
          const id = request?.media_content_id;
          if (id === 'media-source://media_source/local/tapo/Cozinha') {
            return COZINHA_ROOT;
          }
          if (id === 'media-source://media_source/local/tapo/Cozinha/videos') {
            return VIDEOS_DIR;
          }
          if (
            id === 'media-source://media_source/local/tapo/Cozinha/videos/continuous'
          ) {
            return CONTINUOUS_DATES;
          }
          if (id === 'media-source://media_source/local/tapo/Cozinha/videos/events') {
            return EVENTS_DATES;
          }
          return null;
        },
      );

      const metadata = await engine.getMediaMetadata(
        hass,
        store,
        {
          type: QueryType.MediaMetadata,
          cameraIDs: new Set(['cozinha']),
        },
        { allowCached: false },
      );

      const firstResult = Array.from(metadata?.values() ?? [])[0];
      expect(firstResult?.metadata?.days).toEqual(new Set(['2026-09-15', '2026-09-16']));
    });

    it('should reject storage_path containing path traversal tokens', async () => {
      const entity = createRegistryEntity({
        entity_id: 'camera.cozinha_hd_stream',
        platform: 'tplink',
        config_entry_id: 'cozinha_entry',
        device_id: 'cozinha_device',
      });
      const engine = createEngine({
        entityRegistryManager: new EntityRegistryManagerMock([entity]),
      });
      const camera = await engine.createCamera(
        createCameraConfig({
          camera_entity: 'camera.cozinha_hd_stream',
          id: 'cozinha',
          title: 'Cozinha HD Stream',
        }),
      );
      const store = new CameraManagerStore();
      store.addCamera(camera);

      const hass = createHASS({
        'camera.cozinha_hd_stream': createStateEntity({
          entity_id: 'camera.cozinha_hd_stream',
          state: 'idle',
          attributes: {
            storage_path: '/media/../etc/passwd',
          },
        }),
      });

      vi.mocked(homeAssistantWSRequest).mockReset();

      const metadata = await engine.getMediaMetadata(
        hass,
        store,
        {
          type: QueryType.MediaMetadata,
          cameraIDs: new Set(['cozinha']),
        },
        { allowCached: false },
      );

      const firstResult = Array.from(metadata?.values() ?? [])[0];
      expect(firstResult?.metadata?.days).toBeUndefined();
      expect(homeAssistantWSRequest).not.toHaveBeenCalled();
    });
  });

  describe('_tplinkCameraMetadataGenerator', () => {
    it('should retain title even when entry is missing', () => {
      const engine = createEngine() as unknown as {
        _tplinkCameraMetadataGenerator: (
          media: BrowseMedia,
        ) => BrowseMediaTPLinkCameraMetadata;
      };
      expect(
        engine._tplinkCameraMetadataGenerator({
          title: 'Camera',
          media_class: 'directory',
          media_content_type: 'video',
          media_content_id: 'media-source://tapo_control/tapo_control/?title=Missing',
          children_media_class: null,
          can_play: false,
          can_expand: true,
          thumbnail: null,
        }),
      ).toEqual({
        title: 'Camera',
      });
    });

    it('should extract configEntryID and childID', () => {
      const engine = createEngine() as unknown as {
        _tplinkCameraMetadataGenerator: (
          media: BrowseMedia,
        ) => BrowseMediaTPLinkCameraMetadata;
      };
      expect(
        engine._tplinkCameraMetadataGenerator({
          title: 'Camera',
          media_class: 'directory',
          media_content_type: 'video',
          media_content_id:
            'media-source://tapo_control/tapo_control/?entry=entry_1&childID=child_1',
          children_media_class: null,
          can_play: false,
          can_expand: true,
          thumbnail: null,
        }),
      ).toEqual({
        configEntryID: 'entry_1',
        childID: 'child_1',
        title: 'Camera',
      });
    });
  });

  describe('_tplinkDirectoryMetadataGenerator', () => {
    it('should return null for invalid date directory', () => {
      const engine = createEngine() as unknown as {
        _tplinkDirectoryMetadataGenerator: (
          cameraID: string,
          media: BrowseMedia,
        ) => BrowseMediaMetadata | null;
      };
      expect(
        engine._tplinkDirectoryMetadataGenerator('tapo_office', {
          title: 'Not A Date',
          media_class: 'directory',
          media_content_type: 'video',
          media_content_id: 'media-source://tapo_control/',
          children_media_class: null,
          can_play: false,
          can_expand: true,
          thumbnail: null,
        }),
      ).toBeNull();
    });

    it('should parse yyyyMMdd, yyyy-MM-dd, and dd/MM/yyyy dates', () => {
      const engine = createEngine() as unknown as {
        _tplinkDirectoryMetadataGenerator: (
          cameraID: string,
          media: BrowseMedia,
        ) => BrowseMediaMetadata | null;
      };
      const parsed1 = engine._tplinkDirectoryMetadataGenerator('tapo_office', {
        title: '20241104',
        media_class: 'directory',
        media_content_type: 'video',
        media_content_id: 'media-source://tapo_control/',
        children_media_class: null,
        can_play: false,
        can_expand: true,
        thumbnail: null,
      });
      expect(parsed1?.startTime).toEqual(new Date(2024, 10, 4, 0, 0, 0));

      const parsed2 = engine._tplinkDirectoryMetadataGenerator('tapo_office', {
        title: '2024-11-05',
        media_class: 'directory',
        media_content_type: 'video',
        media_content_id: 'media-source://tapo_control/',
        children_media_class: null,
        can_play: false,
        can_expand: true,
        thumbnail: null,
      });
      expect(parsed2?.startTime).toEqual(new Date(2024, 10, 5, 0, 0, 0));

      const parsed3 = engine._tplinkDirectoryMetadataGenerator('tapo_office', {
        title: '05/11/2024',
        media_class: 'directory',
        media_content_type: 'video',
        media_content_id: 'media-source://tapo_control/',
        children_media_class: null,
        can_play: false,
        can_expand: true,
        thumbnail: null,
      });
      expect(parsed3?.startTime).toEqual(new Date(2024, 10, 5, 0, 0, 0));
    });
  });

  describe('_tplinkFileMetadataGenerator', () => {
    it('should return null when parent or parent metadata is missing', () => {
      const engine = createEngine() as unknown as {
        _tplinkFileMetadataGenerator: (
          cameraID: string,
          media: BrowseMedia,
          parent?: RichBrowseMedia<BrowseMediaMetadata>,
        ) => BrowseMediaMetadata | null;
      };
      const media: BrowseMedia = {
        title: '21:00:00 - 21:05:00',
        media_class: 'video',
        media_content_type: 'video',
        media_content_id: 'media-source://tapo_control/',
        children_media_class: null,
        can_play: true,
        can_expand: false,
        thumbnail: null,
      };

      expect(engine._tplinkFileMetadataGenerator('tapo_office', media)).toBeNull();
      expect(
        engine._tplinkFileMetadataGenerator('tapo_office', media, {
          ...media,
          _metadata: { cameraID: 'tapo_office' },
        }),
      ).toBeNull();
    });

    it('should return null when media cannot be played and is not video', () => {
      const engine = createEngine() as unknown as {
        _tplinkFileMetadataGenerator: (
          cameraID: string,
          media: BrowseMedia,
          parent?: RichBrowseMedia<BrowseMediaMetadata>,
        ) => BrowseMediaMetadata | null;
      };
      const parent: RichBrowseMedia<BrowseMediaMetadata> = {
        title: '20241104',
        media_class: 'directory',
        media_content_type: 'video',
        media_content_id: 'id',
        children_media_class: null,
        can_play: false,
        can_expand: true,
        thumbnail: null,
        _metadata: {
          cameraID: 'tapo_office',
          startTime: new Date(2024, 10, 4),
        },
      };

      expect(
        engine._tplinkFileMetadataGenerator(
          'tapo_office',
          {
            title: 'sub-dir',
            media_class: 'directory',
            media_content_type: 'other',
            media_content_id: 'id',
            children_media_class: null,
            can_play: false,
            can_expand: true,
            thumbnail: null,
          },
          parent,
        ),
      ).toBeNull();
    });

    it('should parse start and end dates from URL parameters', () => {
      const engine = createEngine() as unknown as {
        _tplinkFileMetadataGenerator: (
          cameraID: string,
          media: BrowseMedia,
          parent?: RichBrowseMedia<BrowseMediaMetadata>,
        ) => BrowseMediaMetadata | null;
      };
      const parent: RichBrowseMedia<BrowseMediaMetadata> = {
        title: '20241104',
        media_class: 'directory',
        media_content_type: 'video',
        media_content_id: 'id',
        children_media_class: null,
        can_play: false,
        can_expand: true,
        thumbnail: null,
        _metadata: {
          cameraID: 'tapo_office',
          startTime: new Date(2024, 10, 4),
        },
      };

      const result = engine._tplinkFileMetadataGenerator(
        'tapo_office',
        {
          title: 'file',
          media_class: 'video',
          media_content_type: 'video',
          media_content_id:
            'media-source://tapo_control/?startDate=1730755200&endDate=1730755500',
          children_media_class: null,
          can_play: true,
          can_expand: false,
          thumbnail: 'https://thumb.local',
        },
        parent,
      );

      expect(result?.startTime).toEqual(new Date(1730755200 * 1000));
      expect(result?.endTime).toEqual(new Date(1730755500 * 1000));
      expect(result?.thumbnailOverride).toBe('https://thumb.local');
    });

    it('should fallback to title when URL start/end dates are invalid numbers', () => {
      const engine = createEngine() as unknown as {
        _tplinkFileMetadataGenerator: (
          cameraID: string,
          media: BrowseMedia,
          parent?: RichBrowseMedia<BrowseMediaMetadata>,
        ) => BrowseMediaMetadata | null;
      };
      const parent: RichBrowseMedia<BrowseMediaMetadata> = {
        title: '20241104',
        media_class: 'directory',
        media_content_type: 'video',
        media_content_id: 'id',
        children_media_class: null,
        can_play: false,
        can_expand: true,
        thumbnail: null,
        _metadata: {
          cameraID: 'tapo_office',
          startTime: new Date(2024, 10, 4),
        },
      };

      const result = engine._tplinkFileMetadataGenerator(
        'tapo_office',
        {
          title: '21:00:00 - 21:05:00',
          media_class: 'directory',
          media_content_type: 'video',
          media_content_id: 'media-source://tapo_control/?startDate=0&endDate=0',
          children_media_class: null,
          can_play: true,
          can_expand: false,
          thumbnail: null,
        },
        parent,
      );

      expect(result?.startTime).toEqual(new Date(2024, 10, 4, 21, 0, 0));
      expect(result?.endTime).toEqual(new Date(2024, 10, 4, 21, 5, 0));
    });

    it('should handle title with invalid end time by falling back to positive duration', () => {
      const engine = createEngine() as unknown as {
        _tplinkFileMetadataGenerator: (
          cameraID: string,
          media: BrowseMedia,
          parent?: RichBrowseMedia<BrowseMediaMetadata>,
        ) => BrowseMediaMetadata | null;
      };
      const parent: RichBrowseMedia<BrowseMediaMetadata> = {
        title: '20241104',
        media_class: 'directory',
        media_content_type: 'video',
        media_content_id: 'id',
        children_media_class: null,
        can_play: false,
        can_expand: true,
        thumbnail: null,
        _metadata: {
          cameraID: 'tapo_office',
          startTime: new Date(2024, 10, 4),
        },
      };

      const result = engine._tplinkFileMetadataGenerator(
        'tapo_office',
        {
          title: '21:00:00 - invalidEnd',
          media_class: 'directory',
          media_content_type: 'video',
          media_content_id: 'media-source://tapo_control/',
          children_media_class: null,
          can_play: true,
          can_expand: false,
          thumbnail: null,
        },
        parent,
      );

      expect(result?.startTime).toEqual(new Date(2024, 10, 4, 21, 0, 0));
      expect(result?.endTime).toEqual(new Date(2024, 10, 4, 21, 0, 30));
    });

    it('should parse filename with camera entity prefix and repeated timestamps', () => {
      const engine = createEngine() as unknown as {
        _tplinkFileMetadataGenerator: (
          cameraID: string,
          media: BrowseMedia,
          parent?: RichBrowseMedia<BrowseMediaMetadata>,
        ) => BrowseMediaMetadata | null;
      };
      const parent: RichBrowseMedia<BrowseMediaMetadata> = {
        title: '20260912',
        media_class: 'directory',
        media_content_type: 'video',
        media_content_id: 'id',
        children_media_class: null,
        can_play: false,
        can_expand: true,
        thumbnail: null,
        _metadata: {
          cameraID: 'tapo_office',
          startTime: new Date(2026, 8, 12),
        },
      };

      const result = engine._tplinkFileMetadataGenerator(
        'tapo_office',
        {
          title:
            'camera-sala-sala-02-hd-stream_camera-sala-sala-02-hd-stream-2026-09-12-14-39-55_2026-09-12-14-39-55.mp4',
          media_class: 'directory',
          media_content_type: 'video',
          media_content_id:
            'media-source://tapo_control/?file=camera-sala-sala-02-hd-stream_camera-sala-sala-02-hd-stream-2026-09-12-14-39-55_2026-09-12-14-39-55.mp4&duration=16',
          children_media_class: null,
          can_play: true,
          can_expand: false,
          thumbnail: null,
        },
        parent,
      );

      expect(result?.startTime).toEqual(new Date(2026, 8, 12, 14, 39, 55));
      expect(result?.endTime).toEqual(new Date(2026, 8, 12, 14, 40, 11));
    });

    it('should parse unix timestamp range format in content id', () => {
      const engine = createEngine() as unknown as {
        _tplinkFileMetadataGenerator: (
          cameraID: string,
          media: BrowseMedia,
          parent?: RichBrowseMedia<BrowseMediaMetadata>,
        ) => BrowseMediaMetadata | null;
      };
      const parent: RichBrowseMedia<BrowseMediaMetadata> = {
        title: '20240911',
        media_class: 'directory',
        media_content_type: 'video',
        media_content_id: 'id',
        children_media_class: null,
        can_play: false,
        can_expand: true,
        thumbnail: null,
        _metadata: {
          cameraID: 'tapo_office',
          startTime: new Date(2024, 8, 11),
        },
      };

      const result = engine._tplinkFileMetadataGenerator(
        'tapo_office',
        {
          title: '1726097713-1726097740.mp4',
          media_class: 'video',
          media_content_type: 'video',
          media_content_id: 'media-source://tapo_control/1726097713-1726097740.mp4',
          children_media_class: null,
          can_play: true,
          can_expand: false,
          thumbnail: null,
        },
        parent,
      );

      expect(result?.startTime).toEqual(new Date(1726097713 * 1000));
      expect(result?.endTime).toEqual(new Date(1726097740 * 1000));
    });

    it('should parse Tapo Care Backup filename format with formatted title and duration', () => {
      const engine = createEngine() as unknown as {
        _tplinkFileMetadataGenerator: (
          cameraID: string,
          media: BrowseMedia,
          parent?: RichBrowseMedia<BrowseMediaMetadata>,
        ) => BrowseMediaMetadata | null;
      };
      const parent: RichBrowseMedia<BrowseMediaMetadata> = {
        title: '11/09/2026',
        media_class: 'directory',
        media_content_type: 'video',
        media_content_id: 'media-source://tapo_control/?camera=sala_02&date=2026-09-11',
        children_media_class: null,
        can_play: false,
        can_expand: true,
        thumbnail: null,
        _metadata: {
          cameraID: 'sala_02',
          startTime: new Date(2026, 8, 11),
        },
      };

      // 1. 2026-09-11_23-35-13_0_1268dab1c2.mp4 with formatted title
      const res1 = engine._tplinkFileMetadataGenerator(
        'sala_02',
        {
          title: '23:35:13 - 23:35:43',
          media_class: 'video',
          media_content_type: 'video',
          media_content_id:
            'media-source://tapo_control/?camera=sala_02&date=2026-09-11&file=2026-09-11_23-35-13_0_1268dab1c2.mp4&duration=30',
          children_media_class: null,
          can_play: true,
          can_expand: false,
          thumbnail: 'https://thumb.local/1.jpg',
        },
        parent,
      );
      expect(res1?.startTime).toEqual(new Date(2026, 8, 11, 23, 35, 13));
      expect(res1?.endTime).toEqual(new Date(2026, 8, 11, 23, 35, 43));
      expect(res1?.thumbnailOverride).toBe('https://thumb.local/1.jpg');

      // 2. 2026-09-11_23-36-07_0_0bf7beb817.mp4
      const res2 = engine._tplinkFileMetadataGenerator(
        'sala_02',
        {
          title: '23:36:07 - 23:36:37',
          media_class: 'video',
          media_content_type: 'video',
          media_content_id:
            'media-source://tapo_control/?camera=sala_02&date=2026-09-11&file=2026-09-11_23-36-07_0_0bf7beb817.mp4',
          children_media_class: null,
          can_play: true,
          can_expand: false,
          thumbnail: null,
        },
        parent,
      );
      expect(res2?.startTime).toEqual(new Date(2026, 8, 11, 23, 36, 7));
      expect(res2?.endTime).toEqual(new Date(2026, 8, 11, 23, 36, 37));

      // 3. 2026-09-11_23-36-42_0_09495ef5f9 with raw filename as title (without parent metadata)
      const res3 = engine._tplinkFileMetadataGenerator(
        'sala_02',
        {
          title: '2026-09-11_23-36-42_0_09495ef5f9',
          media_class: 'video',
          media_content_type: 'video',
          media_content_id:
            'media-source://tapo_control/?camera=sala_02&file=2026-09-11_23-36-42_0_09495ef5f9.mp4',
          children_media_class: null,
          can_play: true,
          can_expand: false,
          thumbnail: null,
        },
        undefined,
      );
      expect(res3?.startTime).toEqual(new Date(2026, 8, 11, 23, 36, 42));
      expect(res3?.endTime).toEqual(new Date(2026, 8, 11, 23, 37, 12));
    });

    it('should parse hyphen-separated time range in title', () => {
      const engine = createEngine() as unknown as {
        _tplinkFileMetadataGenerator: (
          cameraID: string,
          media: BrowseMedia,
          parent?: RichBrowseMedia<BrowseMediaMetadata>,
        ) => BrowseMediaMetadata | null;
      };
      const parent: RichBrowseMedia<BrowseMediaMetadata> = {
        title: '2026-09-11',
        media_class: 'directory',
        media_content_type: 'video',
        media_content_id: 'id',
        children_media_class: null,
        can_play: false,
        can_expand: true,
        thumbnail: null,
        _metadata: {
          cameraID: 'sala_02',
          startTime: new Date(2026, 8, 11),
        },
      };

      const result = engine._tplinkFileMetadataGenerator(
        'sala_02',
        {
          title: '23-35-13 - 23-35-43',
          media_class: 'video',
          media_content_type: 'video',
          media_content_id: 'media-source://tapo_control/',
          children_media_class: null,
          can_play: true,
          can_expand: false,
          thumbnail: null,
        },
        parent,
      );

      expect(result?.startTime).toEqual(new Date(2026, 8, 11, 23, 35, 13));
      expect(result?.endTime).toEqual(new Date(2026, 8, 11, 23, 35, 43));
    });
  });

  describe('getMediaSeekTime', () => {
    it('should return null if media has no start time', async () => {
      const engine = createEngine();
      const media = new TestViewMedia({ startTime: null });

      expect(
        await engine.getMediaSeekTime(
          createHASS(),
          createStore(),
          media,
          new Date('2024-11-04T21:00:10Z'),
        ),
      ).toBeNull();
    });

    it('should return 0 if target is before or at start time', async () => {
      const engine = createEngine();
      const start = new Date('2024-11-04T21:00:00Z');
      const end = new Date('2024-11-04T21:00:30Z');
      const media = new TestViewMedia({ startTime: start, endTime: end });

      expect(
        await engine.getMediaSeekTime(
          createHASS(),
          createStore(),
          media,
          new Date('2024-11-04T20:59:50Z'),
        ),
      ).toBe(0);

      expect(
        await engine.getMediaSeekTime(createHASS(), createStore(), media, start),
      ).toBe(0);
    });

    it('should return offset in seconds if target is within media range', async () => {
      const engine = createEngine();
      const start = new Date('2024-11-04T21:00:00Z');
      const end = new Date('2024-11-04T21:00:30Z');
      const target = new Date('2024-11-04T21:00:15Z');
      const media = new TestViewMedia({ startTime: start, endTime: end });

      expect(
        await engine.getMediaSeekTime(createHASS(), createStore(), media, target),
      ).toBe(15);
    });

    it('should return duration if target is at or after end time', async () => {
      const engine = createEngine();
      const start = new Date('2024-11-04T21:00:00Z');
      const end = new Date('2024-11-04T21:00:30Z');
      const media = new TestViewMedia({ startTime: start, endTime: end });

      expect(
        await engine.getMediaSeekTime(
          createHASS(),
          createStore(),
          media,
          new Date('2024-11-04T21:01:00Z'),
        ),
      ).toBe(30);

      expect(
        await engine.getMediaSeekTime(createHASS(), createStore(), media, end),
      ).toBe(30);
    });
  });

  describe('dynamic camera matching', () => {
    it('should match camera by normalized title and token overlap without config entry id', async () => {
      const entity = createRegistryEntity({
        entity_id: 'camera.sala_02_hd_stream',
        platform: 'tplink',
        config_entry_id: 'different_or_missing_id',
      });
      const engine = createEngine({
        entityRegistryManager: new EntityRegistryManagerMock([entity]),
      });
      const camera = await engine.createCamera(
        createCameraConfig({
          camera_entity: 'camera.sala_02_hd_stream',
          id: 'sala_02',
          title: 'Sala_02 HD Stream',
        }),
      );
      const store = new CameraManagerStore();
      store.addCamera(camera);

      // tapo_control returns folder named 'Sala_02' without entry param
      const TAPO_CAMERAS: BrowseMedia = {
        title: 'Tapo: Recordings',
        media_class: 'directory',
        media_content_type: 'video',
        media_content_id: 'media-source://tapo_control',
        children_media_class: 'directory',
        can_play: false,
        can_expand: true,
        thumbnail: null,
        children: [
          {
            title: 'Sala_02',
            media_class: 'directory',
            media_content_type: 'video',
            media_content_id: 'media-source://tapo_control/tapo_control/?camera=Sala_02',
            children_media_class: 'directory',
            can_play: false,
            can_expand: true,
            thumbnail: null,
          },
        ],
      };

      const SALA_DATES: BrowseMedia = {
        title: 'Sala_02',
        media_class: 'directory',
        media_content_type: 'video',
        media_content_id: 'media-source://tapo_control/tapo_control/?camera=Sala_02',
        children_media_class: 'directory',
        can_play: false,
        can_expand: true,
        thumbnail: null,
        children: [
          {
            title: '2026-09-11',
            media_class: 'directory',
            media_content_type: 'video',
            media_content_id:
              'media-source://tapo_control/tapo_control/?date=2026-09-11',
            children_media_class: 'directory',
            can_play: false,
            can_expand: true,
            thumbnail: null,
          },
        ],
      };

      const SALA_VIDEOS: BrowseMedia = {
        title: '2026-09-11',
        media_class: 'directory',
        media_content_type: 'video',
        media_content_id: 'media-source://tapo_control/tapo_control/?date=2026-09-11',
        children_media_class: 'video',
        can_play: false,
        can_expand: true,
        thumbnail: null,
        children: [
          {
            title: '2026-09-11_23-35-13_0_1268dab1c2.mp4',
            media_class: 'video',
            media_content_type: 'video',
            media_content_id:
              'media-source://tapo_control/Sala_02/videos/2026-09-11/2026-09-11_23-35-13_0_1268dab1c2.mp4',
            children_media_class: null,
            can_play: true,
            can_expand: false,
            thumbnail: null,
          },
        ],
      };

      vi.mocked(homeAssistantWSRequest)
        .mockResolvedValueOnce(TAPO_CAMERAS)
        .mockResolvedValueOnce(SALA_DATES)
        .mockResolvedValueOnce(SALA_VIDEOS);

      const query: EventQuery = {
        source: QuerySource.Camera,
        type: QueryType.Event,
        cameraIDs: new Set(['sala_02']),
      };

      const results = await engine.getEvents(createHASS(), store, query, {
        allowCached: false,
      });

      const firstResult = Array.from(
        results?.values() ?? [],
      )[0] as TPLinkEventQueryResults;

      expect(firstResult.browseMedia.length).toBe(1);
      expect(firstResult.browseMedia[0]._metadata?.startTime).toEqual(
        new Date(2026, 8, 11, 23, 35, 13),
      );
    });

    it('should fall back to native local media and navigate videos subfolder', async () => {
      const entity = createRegistryEntity({
        entity_id: 'camera.sala_02_hd_stream',
        platform: 'tplink',
        config_entry_id: 'some_id',
      });
      const engine = createEngine({
        entityRegistryManager: new EntityRegistryManagerMock([entity]),
      });
      const camera = await engine.createCamera(
        createCameraConfig({
          camera_entity: 'camera.sala_02_hd_stream',
          id: 'sala_02',
          title: 'Sala_02 HD Stream',
        }),
      );
      const store = new CameraManagerStore();
      store.addCamera(camera);

      // Inside Sala_02: has "videos" and "thumbs" subfolders
      const SALA_CHILDREN: BrowseMedia = {
        title: 'Sala_02',
        media_class: 'directory',
        media_content_type: 'video',
        media_content_id: 'media-source://media_source/local/tapo/Sala_02',
        children_media_class: 'directory',
        can_play: false,
        can_expand: true,
        thumbnail: null,
        children: [
          {
            title: 'videos',
            media_class: 'directory',
            media_content_type: 'video',
            media_content_id: 'media-source://media_source/local/tapo/Sala_02/videos',
            children_media_class: 'directory',
            can_play: false,
            can_expand: true,
            thumbnail: null,
          },
        ],
      };

      // Inside videos: has date folder 2026-09-11
      const DATE_FOLDERS: BrowseMedia = {
        title: 'videos',
        media_class: 'directory',
        media_content_type: 'video',
        media_content_id: 'media-source://media_source/local/tapo/Sala_02/videos',
        children_media_class: 'directory',
        can_play: false,
        can_expand: true,
        thumbnail: null,
        children: [
          {
            title: '2026-09-11',
            media_class: 'directory',
            media_content_type: 'video',
            media_content_id:
              'media-source://media_source/local/tapo/Sala_02/videos/2026-09-11',
            children_media_class: 'directory',
            can_play: false,
            can_expand: true,
            thumbnail: null,
          },
        ],
      };

      // Inside 2026-09-11: has video file
      const FILES: BrowseMedia = {
        title: '2026-09-11',
        media_class: 'directory',
        media_content_type: 'video',
        media_content_id:
          'media-source://media_source/local/tapo/Sala_02/videos/2026-09-11',
        children_media_class: 'video',
        can_play: false,
        can_expand: true,
        thumbnail: null,
        children: [
          {
            title: '2026-09-11_23-35-13_0_1268dab1c2.mp4',
            media_class: 'video',
            media_content_type: 'video',
            media_content_id:
              'media-source://media_source/local/tapo/Sala_02/videos/2026-09-11/2026-09-11_23-35-13_0_1268dab1c2.mp4',
            children_media_class: null,
            can_play: true,
            can_expand: false,
            thumbnail: null,
          },
        ],
      };

      const hass = createHASS({
        'camera.sala_02_hd_stream': createStateEntity({
          entity_id: 'camera.sala_02_hd_stream',
          state: 'idle',
          attributes: {
            storage_path: '/media/tapo/Sala_02',
          },
        }),
      });

      // Directly queries local media without touching media-source://tapo_control
      vi.mocked(homeAssistantWSRequest)
        .mockResolvedValueOnce(SALA_CHILDREN)
        .mockResolvedValueOnce(DATE_FOLDERS)
        .mockResolvedValueOnce(FILES);

      const query: EventQuery = {
        source: QuerySource.Camera,
        type: QueryType.Event,
        cameraIDs: new Set(['sala_02']),
      };

      const results = await engine.getEvents(hass, store, query, {
        allowCached: false,
      });

      const firstResult = Array.from(
        results?.values() ?? [],
      )[0] as TPLinkEventQueryResults;

      expect(firstResult.browseMedia.length).toBe(1);
      expect(firstResult.browseMedia[0]._metadata?.startTime).toEqual(
        new Date(2026, 8, 11, 23, 35, 13),
      );
    });

    it('should query Cold storage path defined on media_sync switch', async () => {
      const cameraEntity = createRegistryEntity({
        entity_id: 'camera.quarto_hd_stream',
        platform: 'tplink',
        config_entry_id: 'quarto_entry',
        device_id: 'quarto_device',
      });
      const syncEntity = createRegistryEntity({
        entity_id: 'switch.quarto_media_sync',
        platform: 'tplink',
        config_entry_id: 'quarto_entry',
        device_id: 'quarto_device',
      });

      const engine = createEngine({
        entityRegistryManager: new EntityRegistryManagerMock([cameraEntity, syncEntity]),
      });
      const camera = await engine.createCamera(
        createCameraConfig({
          camera_entity: 'camera.quarto_hd_stream',
          id: 'quarto',
          title: 'Quarto HD Stream',
        }),
      );
      const store = new CameraManagerStore();
      store.addCamera(camera);

      const hass = createHASS({
        'switch.quarto_media_sync': createStateEntity({
          entity_id: 'switch.quarto_media_sync',
          state: 'on',
          attributes: {
            storage_path: '/media/tapo/Quarto',
          },
        }),
      });

      const QUARTO_ROOT: BrowseMedia = {
        title: 'Quarto',
        media_class: 'directory',
        media_content_type: 'video',
        media_content_id: 'media-source://media_source/local/tapo/Quarto',
        children_media_class: 'directory',
        can_play: false,
        can_expand: true,
        thumbnail: null,
        children: [
          {
            title: '2026-09-12',
            media_class: 'directory',
            media_content_type: 'video',
            media_content_id: 'media-source://media_source/local/tapo/Quarto/2026-09-12',
            children_media_class: 'directory',
            can_play: false,
            can_expand: true,
            thumbnail: null,
          },
        ],
      };

      const QUARTO_FILES: BrowseMedia = {
        title: '2026-09-12',
        media_class: 'directory',
        media_content_type: 'video',
        media_content_id: 'media-source://media_source/local/tapo/Quarto/2026-09-12',
        children_media_class: 'video',
        can_play: false,
        can_expand: true,
        thumbnail: null,
        children: [
          {
            title: '2026-09-12_10-00-00_0_abcdef1234.mp4',
            media_class: 'video',
            media_content_type: 'video',
            media_content_id:
              'media-source://media_source/local/tapo/Quarto/2026-09-12/2026-09-12_10-00-00_0_abcdef1234.mp4',
            children_media_class: null,
            can_play: true,
            can_expand: false,
            thumbnail: null,
          },
        ],
      };

      vi.mocked(homeAssistantWSRequest)
        .mockResolvedValueOnce(QUARTO_ROOT)
        .mockResolvedValueOnce(QUARTO_FILES);

      const query: EventQuery = {
        source: QuerySource.Camera,
        type: QueryType.Event,
        cameraIDs: new Set(['quarto']),
      };

      const results = await engine.getEvents(hass, store, query, {
        allowCached: false,
      });

      const firstResult = Array.from(
        results?.values() ?? [],
      )[0] as TPLinkEventQueryResults;

      expect(firstResult.browseMedia.length).toBe(1);
      expect(firstResult.browseMedia[0]._metadata?.startTime).toEqual(
        new Date(2026, 8, 12, 10, 0, 0),
      );
    });
  });

  describe('cold storage flat file structure and fallback resilience', () => {
    it('should detect days and query events from flat video files in videos/events', async () => {
      const entity = createRegistryEntity({
        entity_id: 'camera.sala_01_hd_stream',
        platform: 'tplink',
        config_entry_id: 'sala01_entry',
        device_id: 'sala01_device',
      });
      const engine = createEngine({
        entityRegistryManager: new EntityRegistryManagerMock([entity]),
      });
      const camera = await engine.createCamera(
        createCameraConfig({
          camera_entity: 'camera.sala_01_hd_stream',
          id: 'sala_01',
          title: 'Sala 01 HD Stream',
          tplink: {
            events_folder: 'events',
            continuous_folder: 'continuous',
          },
        }),
      );
      const store = new CameraManagerStore();
      store.addCamera(camera);

      const hass = createHASS({
        'camera.sala_01_hd_stream': createStateEntity({
          entity_id: 'camera.sala_01_hd_stream',
          state: 'idle',
          attributes: {
            storage_path: '/media/tapo/Sala_01',
          },
        }),
      });

      const SALA01_ROOT: BrowseMedia = {
        title: 'Sala_01',
        media_class: 'directory',
        media_content_type: 'video',
        media_content_id: 'media-source://media_source/local/tapo/Sala_01',
        children_media_class: 'directory',
        can_play: false,
        can_expand: true,
        thumbnail: null,
        children: [
          {
            title: 'videos',
            media_class: 'directory',
            media_content_type: 'video',
            media_content_id: 'media-source://media_source/local/tapo/Sala_01/videos',
            children_media_class: 'directory',
            can_play: false,
            can_expand: true,
            thumbnail: null,
          },
        ],
      };

      const SALA01_VIDEOS: BrowseMedia = {
        title: 'videos',
        media_class: 'directory',
        media_content_type: 'video',
        media_content_id: 'media-source://media_source/local/tapo/Sala_01/videos',
        children_media_class: 'directory',
        can_play: false,
        can_expand: true,
        thumbnail: null,
        children: [
          {
            title: 'events',
            media_class: 'directory',
            media_content_type: 'video',
            media_content_id:
              'media-source://media_source/local/tapo/Sala_01/videos/events',
            children_media_class: 'directory',
            can_play: false,
            can_expand: true,
            thumbnail: null,
          },
          {
            title: 'continuous',
            media_class: 'directory',
            media_content_type: 'video',
            media_content_id:
              'media-source://media_source/local/tapo/Sala_01/videos/continuous',
            children_media_class: 'directory',
            can_play: false,
            can_expand: true,
            thumbnail: null,
          },
        ],
      };

      const SALA01_EVENTS: BrowseMedia = {
        title: 'events',
        media_class: 'directory',
        media_content_type: 'video',
        media_content_id: 'media-source://media_source/local/tapo/Sala_01/videos/events',
        children_media_class: 'video',
        can_play: false,
        can_expand: true,
        thumbnail: null,
        children: [
          {
            title: '2026-09-27_10-00-00_0_abcdef1234.mp4',
            media_class: 'video',
            media_content_type: 'video',
            media_content_id:
              'media-source://media_source/local/tapo/Sala_01/videos/events/2026-09-27_10-00-00_0_abcdef1234.mp4',
            children_media_class: null,
            can_play: true,
            can_expand: false,
            thumbnail: null,
          },
          {
            title: '2026-09-27_10-30-00_0_fedcba4321.mp4',
            media_class: 'video',
            media_content_type: 'video',
            media_content_id:
              'media-source://media_source/local/tapo/Sala_01/videos/events/2026-09-27_10-30-00_0_fedcba4321.mp4',
            children_media_class: null,
            can_play: true,
            can_expand: false,
            thumbnail: null,
          },
          {
            title: 'unparseable_file.mp4',
            media_class: 'video',
            media_content_type: 'video',
            media_content_id:
              'media-source://media_source/local/tapo/Sala_01/videos/events/unparseable_file.mp4',
            children_media_class: null,
            can_play: true,
            can_expand: false,
            thumbnail: null,
          },
        ],
      };

      const SALA01_CONTINUOUS: BrowseMedia = {
        title: 'continuous',
        media_class: 'directory',
        media_content_type: 'video',
        media_content_id:
          'media-source://media_source/local/tapo/Sala_01/videos/continuous',
        children_media_class: 'video',
        can_play: false,
        can_expand: true,
        thumbnail: null,
        children: [
          {
            title: '2026-09-27_11-00-00_0_cont123456.mp4',
            media_class: 'video',
            media_content_type: 'video',
            media_content_id:
              'media-source://media_source/local/tapo/Sala_01/videos/continuous/2026-09-27_11-00-00_0_cont123456.mp4',
            children_media_class: null,
            can_play: true,
            can_expand: false,
            thumbnail: null,
          },
        ],
      };

      // 1. Test getMediaMetadata extracts dates from flat files
      vi.mocked(homeAssistantWSRequest)
        .mockResolvedValueOnce(SALA01_ROOT)
        .mockResolvedValueOnce(SALA01_VIDEOS)
        .mockResolvedValueOnce(SALA01_EVENTS)
        .mockResolvedValueOnce(SALA01_CONTINUOUS);

      const metadata = await engine.getMediaMetadata(
        hass,
        store,
        {
          type: QueryType.MediaMetadata,
          cameraIDs: new Set(['sala_01']),
        },
        { allowCached: false },
      );

      const metaResult = Array.from(metadata?.values() ?? [])[0];
      expect(metaResult.metadata.days).toEqual(new Set(['2026-09-27']));

      // 2. Test getEvents extracts events from flat files in events/
      vi.mocked(homeAssistantWSRequest)
        .mockResolvedValueOnce(SALA01_ROOT)
        .mockResolvedValueOnce(SALA01_VIDEOS)
        .mockResolvedValueOnce(SALA01_EVENTS)
        .mockResolvedValueOnce(SALA01_EVENTS);

      const eventQuery: EventQuery = {
        source: QuerySource.Camera,
        type: QueryType.Event,
        cameraIDs: new Set(['sala_01']),
      };
      const eventResults = await engine.getEvents(hass, store, eventQuery, {
        allowCached: false,
      });
      const firstEventResult = Array.from(
        eventResults?.values() ?? [],
      )[0] as TPLinkEventQueryResults;

      expect(firstEventResult.browseMedia.length).toBe(2);
      expect(firstEventResult.browseMedia[0]._metadata?.startTime).toEqual(
        new Date(2026, 8, 27, 10, 30, 0),
      );
      expect(firstEventResult.browseMedia[1]._metadata?.startTime).toEqual(
        new Date(2026, 8, 27, 10, 0, 0),
      );

      // 3. Test getRecordings extracts recordings from flat files in continuous/
      vi.mocked(homeAssistantWSRequest)
        .mockResolvedValueOnce(SALA01_ROOT)
        .mockResolvedValueOnce(SALA01_VIDEOS)
        .mockResolvedValueOnce(SALA01_CONTINUOUS)
        .mockResolvedValueOnce(SALA01_CONTINUOUS);

      const recordingQuery: RecordingQuery = {
        source: QuerySource.Camera,
        type: QueryType.Recording,
        cameraIDs: new Set(['sala_01']),
      };
      const recResults = await engine.getRecordings(hass, store, recordingQuery, {
        allowCached: false,
      });
      const firstRecResult = Array.from(
        recResults?.values() ?? [],
      )[0] as TPLinkRecordingQueryResults;

      expect(firstRecResult.browseMedia.length).toBe(1);
      expect(firstRecResult.browseMedia[0]._metadata?.startTime).toEqual(
        new Date(2026, 8, 27, 11, 0, 0),
      );
    });

    it('should fall back to videos folder directly when events folder does not exist', async () => {
      const entity = createRegistryEntity({
        entity_id: 'camera.sala_fallback_hd_stream',
        platform: 'tplink',
        config_entry_id: 'fallback_entry',
      });
      const engine = createEngine({
        entityRegistryManager: new EntityRegistryManagerMock([entity]),
      });
      const camera = await engine.createCamera(
        createCameraConfig({
          camera_entity: 'camera.sala_fallback_hd_stream',
          id: 'sala_fallback',
          title: 'Sala Fallback',
        }),
      );
      const store = new CameraManagerStore();
      store.addCamera(camera);

      const hass = createHASS({
        'camera.sala_fallback_hd_stream': createStateEntity({
          entity_id: 'camera.sala_fallback_hd_stream',
          state: 'idle',
          attributes: {
            storage_path: '/media/tapo/Sala_Fallback',
          },
        }),
      });

      const FALLBACK_ROOT: BrowseMedia = {
        title: 'Sala_Fallback',
        media_class: 'directory',
        media_content_type: 'video',
        media_content_id: 'media-source://media_source/local/tapo/Sala_Fallback',
        children_media_class: 'directory',
        can_play: false,
        can_expand: true,
        thumbnail: null,
        children: [
          {
            title: 'videos',
            media_class: 'directory',
            media_content_type: 'video',
            media_content_id:
              'media-source://media_source/local/tapo/Sala_Fallback/videos',
            children_media_class: 'directory',
            can_play: false,
            can_expand: true,
            thumbnail: null,
          },
        ],
      };

      const FALLBACK_VIDEOS: BrowseMedia = {
        title: 'videos',
        media_class: 'directory',
        media_content_type: 'video',
        media_content_id: 'media-source://media_source/local/tapo/Sala_Fallback/videos',
        children_media_class: 'video',
        can_play: false,
        can_expand: true,
        thumbnail: null,
        children: [
          {
            title: '2026-09-27_08-15-00_0_fallback.mp4',
            media_class: 'video',
            media_content_type: 'video',
            media_content_id:
              'media-source://media_source/local/tapo/Sala_Fallback/videos/2026-09-27_08-15-00_0_fallback.mp4',
            children_media_class: null,
            can_play: true,
            can_expand: false,
            thumbnail: null,
          },
        ],
      };

      // getMediaMetadata: checks videos/ -> finds direct videos
      vi.mocked(homeAssistantWSRequest)
        .mockResolvedValueOnce(FALLBACK_ROOT)
        .mockResolvedValueOnce(FALLBACK_VIDEOS);

      const metadata = await engine.getMediaMetadata(
        hass,
        store,
        {
          type: QueryType.MediaMetadata,
          cameraIDs: new Set(['sala_fallback']),
        },
        { allowCached: false },
      );

      const metaResult = Array.from(metadata?.values() ?? [])[0];
      expect(metaResult.metadata.days).toEqual(new Set(['2026-09-27']));

      // getEvents: finds direct videos under videos/
      vi.mocked(homeAssistantWSRequest)
        .mockResolvedValueOnce(FALLBACK_ROOT)
        .mockResolvedValueOnce(FALLBACK_VIDEOS)
        .mockResolvedValueOnce(FALLBACK_VIDEOS);

      const eventQuery: EventQuery = {
        source: QuerySource.Camera,
        type: QueryType.Event,
        cameraIDs: new Set(['sala_fallback']),
      };
      const eventResults = await engine.getEvents(hass, store, eventQuery, {
        allowCached: false,
      });
      const firstEventResult = Array.from(
        eventResults?.values() ?? [],
      )[0] as TPLinkEventQueryResults;

      expect(firstEventResult.browseMedia.length).toBe(1);
      expect(firstEventResult.browseMedia[0]._metadata?.startTime).toEqual(
        new Date(2026, 8, 27, 8, 15, 0),
      );
    });

    it('should fall back to media-source://tapo_control if cold storage is empty', async () => {
      const entity = createRegistryEntity({
        entity_id: 'camera.sala_empty_cold',
        platform: 'tplink',
        config_entry_id: 'empty_cold_entry',
      });
      const engine = createEngine({
        entityRegistryManager: new EntityRegistryManagerMock([entity]),
      });
      const camera = await engine.createCamera(
        createCameraConfig({
          camera_entity: 'camera.sala_empty_cold',
          id: 'sala_empty_cold',
          title: 'Sala Empty Cold',
          tplink: {
            continuous_folder: 'continuous',
          },
        }),
      );
      const store = new CameraManagerStore();
      store.addCamera(camera);

      const hass = createHASS({
        'camera.sala_empty_cold': createStateEntity({
          entity_id: 'camera.sala_empty_cold',
          state: 'idle',
          attributes: {
            storage_path: '/media/tapo/Sala_Empty_Cold',
          },
        }),
      });

      // Cold storage returns empty children
      const EMPTY_COLD: BrowseMedia = {
        title: 'Sala_Empty_Cold',
        media_class: 'directory',
        media_content_type: 'video',
        media_content_id: 'media-source://media_source/local/tapo/Sala_Empty_Cold',
        children_media_class: 'directory',
        can_play: false,
        can_expand: true,
        thumbnail: null,
        children: [],
      };

      // Strategy 2 returns Tapo: Recordings -> Camera -> Date -> Detection Events & Continuous Recording
      const TAPO_CAMERAS: BrowseMedia = {
        title: 'Tapo: Recordings',
        media_class: 'directory',
        media_content_type: 'video',
        media_content_id: 'media-source://tapo_control',
        children_media_class: 'directory',
        can_play: false,
        can_expand: true,
        thumbnail: null,
        children: [
          {
            title: 'Sala Empty Cold',
            media_class: 'directory',
            media_content_type: 'video',
            media_content_id:
              'media-source://tapo_control/tapo_control/?entry=empty_cold_entry',
            children_media_class: 'directory',
            can_play: false,
            can_expand: true,
            thumbnail: null,
          },
        ],
      };

      const TAPO_DATES: BrowseMedia = {
        title: 'Sala Empty Cold',
        media_class: 'directory',
        media_content_type: 'video',
        media_content_id:
          'media-source://tapo_control/tapo_control/?entry=empty_cold_entry',
        children_media_class: 'directory',
        can_play: false,
        can_expand: true,
        thumbnail: null,
        children: [
          {
            title: '2026-09-27',
            media_class: 'directory',
            media_content_type: 'video',
            media_content_id:
              'media-source://tapo_control/tapo_control/?date=2026-09-27',
            children_media_class: 'directory',
            can_play: false,
            can_expand: true,
            thumbnail: null,
          },
        ],
      };

      const TAPO_DATE_SUBFOLDERS: BrowseMedia = {
        title: '2026-09-27',
        media_class: 'directory',
        media_content_type: 'video',
        media_content_id: 'media-source://tapo_control/tapo_control/?date=2026-09-27',
        children_media_class: 'directory',
        can_play: false,
        can_expand: true,
        thumbnail: null,
        children: [
          {
            title: 'Detection Events',
            media_class: 'directory',
            media_content_type: 'video',
            media_content_id:
              'media-source://tapo_control/tapo_control/?date=2026-09-27&category=events',
            children_media_class: 'directory',
            can_play: false,
            can_expand: true,
            thumbnail: null,
          },
          {
            title: 'Continuous Recording',
            media_class: 'directory',
            media_content_type: 'video',
            media_content_id:
              'media-source://tapo_control/tapo_control/?date=2026-09-27&category=continuous',
            children_media_class: 'directory',
            can_play: false,
            can_expand: true,
            thumbnail: null,
          },
        ],
      };

      const TAPO_EVENTS_FILES: BrowseMedia = {
        title: 'Detection Events',
        media_class: 'directory',
        media_content_type: 'video',
        media_content_id:
          'media-source://tapo_control/tapo_control/?date=2026-09-27&category=events',
        children_media_class: 'video',
        can_play: false,
        can_expand: true,
        thumbnail: null,
        children: [
          {
            title: '2026-09-27_12-00-00_0_tapo_det.mp4',
            media_class: 'video',
            media_content_type: 'video',
            media_content_id:
              'media-source://tapo_control/tapo_control/?date=2026-09-27&category=events&video=2026-09-27_12-00-00_0_tapo_det.mp4',
            children_media_class: null,
            can_play: true,
            can_expand: false,
            thumbnail: null,
          },
        ],
      };

      const TAPO_CONT_FILES: BrowseMedia = {
        title: 'Continuous Recording',
        media_class: 'directory',
        media_content_type: 'video',
        media_content_id:
          'media-source://tapo_control/tapo_control/?date=2026-09-27&category=continuous',
        children_media_class: 'video',
        can_play: false,
        can_expand: true,
        thumbnail: null,
        children: [
          {
            title: '2026-09-27_12-30-00_0_tapo_cont.mp4',
            media_class: 'video',
            media_content_type: 'video',
            media_content_id:
              'media-source://tapo_control/tapo_control/?date=2026-09-27&category=continuous&video=2026-09-27_12-30-00_0_tapo_cont.mp4',
            children_media_class: null,
            can_play: true,
            can_expand: false,
            thumbnail: null,
          },
        ],
      };

      // getEvents: Cold fails -> falls back to tapo_control -> date -> Detection Events -> files
      vi.mocked(homeAssistantWSRequest)
        .mockResolvedValueOnce(EMPTY_COLD) // cold root returns empty
        .mockResolvedValueOnce(TAPO_CAMERAS) // strategy 2 root
        .mockResolvedValueOnce(TAPO_DATES) // camera dates
        .mockResolvedValueOnce(TAPO_DATE_SUBFOLDERS) // date children (Detection Events / Continuous Recording)
        .mockResolvedValueOnce(TAPO_EVENTS_FILES); // inside Detection Events

      const eventQuery: EventQuery = {
        source: QuerySource.Camera,
        type: QueryType.Event,
        cameraIDs: new Set(['sala_empty_cold']),
      };
      const eventResults = await engine.getEvents(hass, store, eventQuery, {
        allowCached: false,
      });
      const firstEventResult = Array.from(
        eventResults?.values() ?? [],
      )[0] as TPLinkEventQueryResults;

      expect(firstEventResult.browseMedia.length).toBe(1);
      expect(firstEventResult.browseMedia[0]._metadata?.startTime).toEqual(
        new Date(2026, 8, 27, 12, 0, 0),
      );

      // getRecordings: Cold fails -> falls back to tapo_control -> date -> Continuous Recording -> files
      vi.mocked(homeAssistantWSRequest)
        .mockResolvedValueOnce(EMPTY_COLD)
        .mockResolvedValueOnce(TAPO_CAMERAS)
        .mockResolvedValueOnce(TAPO_DATES)
        .mockResolvedValueOnce(TAPO_DATE_SUBFOLDERS)
        .mockResolvedValueOnce(TAPO_CONT_FILES);

      const recQuery: RecordingQuery = {
        source: QuerySource.Camera,
        type: QueryType.Recording,
        cameraIDs: new Set(['sala_empty_cold']),
      };
      const recResults = await engine.getRecordings(hass, store, recQuery, {
        allowCached: false,
      });
      const firstRecResult = Array.from(
        recResults?.values() ?? [],
      )[0] as TPLinkRecordingQueryResults;

      expect(firstRecResult.browseMedia.length).toBe(1);
      expect(firstRecResult.browseMedia[0]._metadata?.startTime).toEqual(
        new Date(2026, 8, 27, 12, 30, 0),
      );
    });
  });
});
