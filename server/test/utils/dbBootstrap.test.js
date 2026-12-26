import { describe, expect, it } from 'vitest';
import { ensureTelemetryCollection } from '../../src/config/db.js';

/**
 * Unit tests for the time-series bootstrap.
 *
 * A real MongoDB is not available in every environment (CI, sandboxes, this repo's unit
 * suite), so the database is stubbed at the driver boundary: `listCollections`,
 * `createCollection` and `createIndex` are the only calls the function makes, and each
 * test asserts on the exact arguments it passes. This proves the *logic* — create the
 * collection with the required time-series options, never recreate it, refuse a
 * mismatch — while the real-server proof stays in `scripts/gate1Check.js`.
 */

const validCollection = (options = { timeseries: { timeField: 'timestamp', metaField: 'metadata', granularity: 'seconds' } }) => ({
  name: 'telemetry',
  type: 'timeseries',
  options,
});

function stubDb({ existing = null, raceOnCreate = false } = {}) {
  const state = {
    collection: existing ? structuredClone(existing) : null,
    created: [],
    indexes: [],
  };

  const db = {
    listCollections(filter) {
      return {
        // The function always filters by name, so the stub only has to model one collection.
        next: async () => (state.collection && state.collection.name === filter.name ? structuredClone(state.collection) : null),
      };
    },
    async createCollection(name, options) {
      if (raceOnCreate) {
        // Another instance won the race: the collection now exists and MongoDB says 48.
        state.collection = validCollection(options.timeseries ? { timeseries: options.timeseries } : undefined);
        throw Object.assign(new Error('NamespaceExists'), { code: 48, codeName: 'NamespaceExists' });
      }
      if (state.collection) throw Object.assign(new Error('NamespaceExists'), { code: 48 });
      state.collection = { ...validCollection(), options };
      state.created.push({ name, options });
    },
    collection() {
      return {
        async createIndex(key, options) {
          state.indexes.push({ key, options });
          return options?.name;
        },
      };
    },
  };

  return { db, state };
}

describe('ensureTelemetryCollection', () => {
  it('creates the collection with the required time-series options', async () => {
    const { db, state } = stubDb();
    await ensureTelemetryCollection(db, undefined);

    expect(state.created).toEqual([{
      name: 'telemetry',
      options: { timeseries: { timeField: 'timestamp', metaField: 'metadata', granularity: 'seconds' } },
    }]);
    // No TTL unless TELEMETRY_RETENTION_SECONDS is configured.
    expect(state.created[0].options).not.toHaveProperty('expireAfterSeconds');
  });

  it('applies the retention TTL at creation only', async () => {
    const { db, state } = stubDb();
    await ensureTelemetryCollection(db, 3600);

    expect(state.created[0].options.expireAfterSeconds).toBe(3600);
  });

  it('always ensures the deviceId + timestamp index', async () => {
    const { db, state } = stubDb();
    await ensureTelemetryCollection(db, undefined);

    expect(state.indexes).toEqual([{
      key: { 'metadata.deviceId': 1, timestamp: -1 },
      options: { name: 'device_timestamp' },
    }]);
  });

  it('is idempotent and never recreates an existing valid collection', async () => {
    const { db, state } = stubDb({ existing: validCollection() });
    await ensureTelemetryCollection(db, undefined);

    expect(state.created).toEqual([]);
    expect(state.indexes).toHaveLength(1);
  });

  it('does not change the retention of an existing collection', async () => {
    const { db, state } = stubDb({
      existing: validCollection({
        timeseries: { timeField: 'timestamp', metaField: 'metadata', granularity: 'seconds' },
        expireAfterSeconds: 7200,
      }),
    });

    await expect(ensureTelemetryCollection(db, 3600)).resolves.toBeUndefined();
    expect(state.created).toEqual([]);
  });

  it('refuses an existing collection that is not the expected time-series collection', async () => {
    const { db } = stubDb({ existing: { name: 'telemetry', type: 'collection', options: {} } });
    await expect(ensureTelemetryCollection(db, undefined)).rejects.toThrow(/not the expected time-series collection/);
  });

  it('refuses a time-series collection with the wrong metaField', async () => {
    const { db } = stubDb({
      existing: validCollection({ timeseries: { timeField: 'timestamp', metaField: 'meta', granularity: 'seconds' } }),
    });
    await expect(ensureTelemetryCollection(db, undefined)).rejects.toThrow(/Refusing to modify/);
  });

  it('tolerates a concurrent create (NamespaceExists) from another instance', async () => {
    const { db, state } = stubDb({ raceOnCreate: true });

    await expect(ensureTelemetryCollection(db, undefined)).resolves.toBeUndefined();
    expect(state.indexes).toHaveLength(1);
  });
});
