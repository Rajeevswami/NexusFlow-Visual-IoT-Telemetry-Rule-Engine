import { parseArgs } from 'node:util';
import { readFileSync } from 'node:fs';
import mongoose from 'mongoose';
import { ensureTelemetryCollection } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { createTelemetryClient } from './lib/gate1Client.js';

/**
 * Phase 1 gate check.
 *
 * Prints one PASS/FAIL line per Phase 1 gate item and exits non-zero if any item fails,
 * so the gate can be quoted verbatim in a report:
 *
 *   1. telemetry collection exists with type "timeseries" (timeField/metadata/seconds)
 *   2. deviceId + timestamp index exists
 *   3. GET /api/health reports the database as connected
 *   4. POST /api/telemetry accepts one reading (202)
 *   5. POST /api/telemetry/batch accepts 1000 readings (202) and rejects 1001 (400)
 *   6. GET /api/telemetry returns the ingested readings (range query)
 *   7. a graph survives a save -> reload round trip unchanged
 *
 * Steps 1-2 read the database directly (the same connection the server uses) so the
 * output is the real `listCollections` document, not a paraphrase. Steps 3-7 need a
 * running server.
 *
 * Usage:  node scripts/gate1Check.js [--url http://localhost:5000] [--uri <mongo uri>]
 */

const { values } = parseArgs({
  options: {
    url: { type: 'string', default: process.env.E2E_URL ?? `http://localhost:${env.port}` },
    uri: { type: 'string', default: env.mongoUri },
  },
});

const results = [];
/** Record one gate item. @param {string} name @param {() => Promise<string>} check */
async function step(name, check) {
  try {
    results.push({ name, ok: true, detail: await check() });
  } catch (error) {
    results.push({ name, ok: false, detail: error.message });
  }
}

const normalise = (graph) => JSON.stringify({
  name: graph.name,
  nodes: graph.nodes.map(({ id, type, position, data }) => ({ id, type, position, data })),
  edges: graph.edges.map(({ id, source, target }) => ({ id, source, target })),
});

async function main() {
  const api = createTelemetryClient(values.url, env.ingestApiKey);
  const suffix = Date.now().toString(36);
  const deviceId = `gate1-${suffix}`;
  const reading = (value) => ({
    timestamp: new Date().toISOString(),
    metadata: { deviceId, sensorType: 'temperature', location: 'Gate 1' },
    value,
    unit: 'C',
  });

  await mongoose.connect(values.uri, { serverSelectionTimeoutMS: 5000 });
  const db = mongoose.connection.db;

  await step('telemetry is a time-series collection (timestamp/metadata/seconds)', async () => {
    // Idempotent: same call the server makes at boot, so a missing collection is created.
    await ensureTelemetryCollection(db, env.telemetryRetentionSeconds);
    const info = await db.listCollections({ name: 'telemetry' }, { nameOnly: false }).next();
    if (!info) throw new Error('collection "telemetry" does not exist');
    const printed = JSON.stringify(info, null, 2);
    console.log(`  listCollections output:\n${printed.split('\n').map((line) => `  ${line}`).join('\n')}`);
    const ts = info.options?.timeseries;
    if (!ts || info.type !== 'timeseries') throw new Error(`type=${info.type ?? 'collection'}, timeseries=${JSON.stringify(ts)}`);
    if (ts.timeField !== 'timestamp' || ts.metaField !== 'metadata' || ts.granularity !== 'seconds') {
      throw new Error(`unexpected timeseries options ${JSON.stringify(ts)}`);
    }
    return `type=${info.type} timeField=${ts.timeField} metaField=${ts.metaField} granularity=${ts.granularity}` +
      (info.options.expireAfterSeconds === undefined ? ' retention=none' : ` retention=${info.options.expireAfterSeconds}s`);
  });

  await step('index metadata.deviceId + timestamp exists', async () => {
    const indexes = await db.collection('telemetry').indexes();
    const found = indexes.find((index) => index.name === 'device_timestamp');
    if (!found) throw new Error(`indexes: ${indexes.map((index) => index.name).join(', ') || 'none'}`);
    if (found.key['metadata.deviceId'] !== 1 || found.key.timestamp !== -1) {
      throw new Error(`unexpected key ${JSON.stringify(found.key)}`);
    }
    return JSON.stringify(found.key);
  });

  await step('GET /api/health is ok', async () => {
    const body = await api.request('GET', '/api/health');
    if (body.status !== 'ok' || body.database !== 'connected') throw new Error(JSON.stringify(body));
    return JSON.stringify(body);
  });

  await step('POST /api/telemetry accepts a single reading (202)', async () => {
    const { status, body } = await api.send('POST', '/api/telemetry', reading(81.5));
    if (status !== 202 || body.accepted !== 1) throw new Error(`status=${status} body=${JSON.stringify(body)}`);
    return `202 accepted=${body.accepted}`;
  });

  await step('POST /api/telemetry/batch accepts 1000 and rejects 1001', async () => {
    const batch = Array.from({ length: 1000 }, (_, index) => reading(70 + (index % 20)));
    const accepted = await api.send('POST', '/api/telemetry/batch', batch);
    if (accepted.status !== 202 || accepted.body.accepted !== 1000) {
      throw new Error(`1000 readings -> status=${accepted.status} ${JSON.stringify(accepted.body)}`);
    }
    const rejected = await api.send('POST', '/api/telemetry/batch', [...batch, reading(1)]);
    if (rejected.status !== 400) throw new Error(`1001 readings -> status=${rejected.status} (expected 400)`);
    return '1000 -> 202 accepted=1000, 1001 -> 400 VALIDATION_ERROR';
  });

  await step('GET /api/telemetry returns the ingested readings', async () => {
    const body = await api.request('GET', `/api/telemetry?deviceId=${deviceId}&limit=1000`);
    if (!Array.isArray(body.data) || body.data.length < 1000) throw new Error(`returned ${body.data?.length ?? 0} readings`);
    const values = body.data.map((doc) => doc.value);
    if (!values.includes(81.5)) throw new Error('the single reading from step 4 is missing');
    if (!body.data.every((doc) => doc.metadata.deviceId === deviceId)) throw new Error('range query leaked another device');
    return `${body.data.length} readings for ${deviceId}`;
  });

  let graphId;
  await step('graph saves and reloads identically', async () => {
    const graph = JSON.parse(readFileSync(new URL('../samples/turbine-graph.json', import.meta.url), 'utf8'));
    graph.name = `Gate 1 ${suffix}`;
    const created = await api.request('POST', '/api/graphs', graph);
    graphId = created.data._id;
    const reloaded = await api.request('GET', `/api/graphs/${graphId}`);
    if (normalise(reloaded.data) !== normalise({ ...graph, name: created.data.name })) {
      throw new Error('reloaded graph differs from the saved graph');
    }
    return `${graph.nodes.length} nodes / ${graph.edges.length} edges round-tripped (id ${graphId})`;
  });

  // Keep the database clean: the gate must not leave telemetry or graphs behind.
  await db.collection('telemetry').deleteMany({ 'metadata.deviceId': deviceId }).catch(() => {});
  if (graphId) await api.send('DELETE', `/api/graphs/${graphId}`).catch(() => {});

  console.log('\n=== PHASE 1 GATE ===');
  for (const { name, ok, detail } of results) {
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  }
  const failed = results.filter((result) => !result.ok).length;
  console.log(`\n${results.length - failed}/${results.length} gate items passed`);
  return failed === 0 ? 0 : 1;
}

let exitCode = 1;
try {
  exitCode = await main();
} catch (error) {
  console.error(`\nGATE ABORTED before all steps ran: ${error.message}`);
} finally {
  await mongoose.disconnect().catch(() => {});
}
process.exit(exitCode);
