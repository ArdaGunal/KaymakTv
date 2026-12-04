import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { tsLoader } from '../ts-test-loader.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const require = createRequire(import.meta.url);

test('gerçek web disk adaptörü sekme ve hesap kapsamını korur, çıkıştan sonra eski sayfa yazılmaz', async () => {
  const localStorage = new Map();
  globalThis.window = { localStorage: {
    setItem: (k, v) => localStorage.set(k, v),
    getItem: (k) => localStorage.get(k) ?? null,
    removeItem: (k) => localStorage.delete(k),
  } };
  try {
    const storage = require('@react-native-async-storage/async-storage/lib/commonjs/AsyncStorage.js').default;
    const load = tsLoader(root, { '@react-native-async-storage/async-storage': { default: storage } });
    const { akisiDiskeYaz, akisiDisktenOku } = load('features/feed/store/feedDiskCache.ts');
    const { oturumKusagi, oturumKusaginiIlerlet } = load('services/auth/sessionEpoch.ts');
    const epoch = oturumKusagi();
    const a = { id: '1', user: { id: 'yazar' }, kartTuru: 'gonderi', isLikedByMe: true };
    await akisiDiskeYaz('takip', 'A', [a], epoch);
    assert.equal((await akisiDisktenOku('takip', 'A'))[0].isLikedByMe, true);
    assert.equal(await akisiDisktenOku('kesfet', 'A'), null);
    assert.equal(await akisiDisktenOku('takip', 'B'), null);
    await akisiDiskeYaz('kesfet', 'A', [{ ...a, isLikedByMe: undefined }], epoch);
    assert.equal(await akisiDisktenOku('kesfet', 'A'), null);
    oturumKusaginiIlerlet();
    await akisiDiskeYaz('takip', 'A', [a], epoch);
    assert.equal(await akisiDisktenOku('takip', 'A'), null);
    assert.equal(localStorage.size, 0);
  } finally {
    delete globalThis.window;
  }
});
