import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { tsLoader } from '../ts-test-loader.mjs';
import { motorKur } from './kuyruk-motoru.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const at = '2026-10-03T00:00:00.123Z';
const session = { owner: 'test', token: 'test-token', trakt: false };
const key = 'kaymak-watched-outbox-v1:test';

test('bakim ve yeniden baslatma boyunca ayni damga ve parcaya ait niyet korunur', async () => {
  const calls = [];
  let bakim = true;
  const load = tsLoader(root, { axios: { default: { post: async (url, body) => {
    calls.push({ url, ...body });
    if (bakim) throw Object.assign(new Error('bakim'), { response: { status: 503 } });
    return { data: { success: true, yazilan: 0 } };
  } } } });
  const { createWatchedOutbox: motor } = load('services/library/outbox/engine.ts');
  const createWatchedOutbox = (p) => motorKur(motor, p);
  const { writeKaymakWatched } = load('services/library/outbox/transport.ts');
  const disk = new Map();
  const ports = {
    read: async (k) => disk.get(k) ?? null,
    write: async (k, v) => { disk.set(k, v); },
    expand: async () => [1, 2],
    kaymak: writeKaymakWatched,
    trakt: async () => assert.fail('Google-only oturumunda Trakt yazimi'),
    refresh: async () => {},
    changed: () => {},
  };
  const engine = createWatchedOutbox(ports);
  await engine.start(session);
  await engine.enqueue({ mediaType: 'show', mediaId: 2, watchedAt: at,
    parts: [{ season: 1, episodes: [1, 2], niyet: 'yok' }, { season: 2, episodes: '*', niyet: 'toplu_temsilci' }] });
  await assert.rejects(engine.drain(), (e) => e.response.status === 503);
  assert.deepEqual(JSON.parse(disk.get(key)).jobs[0].parts.map((p) => p.niyet), ['yok', 'toplu_temsilci']);
  const yeniMotor = createWatchedOutbox(ports);
  bakim = false;
  await yeniMotor.start(session);
  await yeniMotor.drain();
  assert.deepEqual(calls.map((c) => [c.trakt.season, c.niyet, c.watchedAt]), [
    [1, 'yok', at], [1, 'yok', at], [2, 'toplu_temsilci', at],
  ]);
  assert.deepEqual(JSON.parse(disk.get(key)).jobs, []);
});

test('eski gunlukten calisan parcaya niyet eklenir, yazilmis parca tekrar yayinlanmaz', () => {
  const { izlemeNiyetleriniTamamla } = tsLoader(root)('services/library/outbox/types.ts');
  const niyetler = (job) => Array.from(izlemeNiyetleriniTamamla(job).parts, (p) => p.niyet);
  assert.deepEqual(niyetler({ mediaType: 'movie', parts: [{}] }), ['tekil']);
  assert.deepEqual(niyetler({ mediaType: 'show', parts: [{ season: 1, episodes: [3] }] }), ['tekil']);
  assert.deepEqual(niyetler({ mediaType: 'show', parts: [
    { season: 1, episodes: [1, 2] }, { season: 2, episodes: [1, 2], kaymakDone: true },
  ] }), ['toplu_temsilci', 'yok']);
});
