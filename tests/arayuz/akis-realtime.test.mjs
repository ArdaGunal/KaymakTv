import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { tsLoader } from '../ts-test-loader.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));

test('yalnız iki INSERT kanalı, misafir kısıtı ve oturum değişiminde kapanış', () => {
  const olaylar = new Map();
  let kapandi = 0;
  const kanal = {
    on(tur, { event, schema, table }, callback) {
      assert.equal(tur, 'postgres_changes');
      assert.equal(event, 'INSERT');
      assert.equal(schema, 'public');
      olaylar.set(table, callback);
      return this;
    },
    subscribe(durum) { durum('SUBSCRIBED'); return this; },
  };
  const supabase = {
    channel: () => kanal,
    removeChannel: (k) => { assert.equal(k, kanal); kapandi++; },
  };
  const load = tsLoader(root, { './supabaseClient': { supabase } });
  const { akisCanliliginaAboneOl } = load('features/feed/services/akisCanlilik.ts');
  const { oturumKusagi, oturumKusaginiIlerlet } = load('services/auth/sessionEpoch.ts');
  let bildirim = 0;
  const abonelik = akisCanliliginaAboneOl(true, oturumKusagi(), () => bildirim++);
  assert.deepEqual([...olaylar.keys()], ['feed_posts', 'system_events']);
  olaylar.get('system_events')();
  olaylar.get('feed_posts')({ new: { tur: 'izleme_notu' } });
  olaylar.get('feed_posts')({ new: { tur: 'inceleme' } });
  assert.equal(bildirim, 0);
  olaylar.get('feed_posts')({ new: { tur: 'gonderi' } });
  assert.equal(bildirim, 1);
  oturumKusaginiIlerlet();
  olaylar.get('feed_posts')({ new: { tur: 'gonderi' } });
  abonelik.birak();
  assert.equal(bildirim, 1);
  assert.equal(kapandi, 1);
});
