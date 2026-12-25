import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { tsLoader } from '../ts-test-loader.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const turBekle = () => new Promise((resolve) => setImmediate(resolve));

test('Realtime yetkiyi bekler, üyede iki INSERT dinler, kuşak değişiminde kapanır', async () => {
  const olaylar = new Map();
  const yetki = Promise.withResolvers();
  const cagrilar = [];
  const kanal = {
    on(tur, { event, schema, table }, callback) {
      assert.equal(tur, 'postgres_changes');
      assert.equal(event, 'INSERT');
      assert.equal(schema, 'public');
      olaylar.set(table, callback);
      return this;
    },
    subscribe(durum) { cagrilar.push('subscribe'); durum('SUBSCRIBED'); return this; },
  };
  const supabase = {
    realtime: { setAuth: async () => { cagrilar.push('auth'); await yetki.promise; } },
    rpc: async (ad, param, secenekler) => {
      assert.equal(ad, 'kaymak_hesap_acik');
      assert.equal(secenekler.get, true);
      assert.notEqual(param.p_kullanici, 'ben');
      return { data: param.p_kullanici !== 'gizli-takip', error: null };
    },
    channel: () => kanal,
    removeChannel: (k) => { assert.equal(k, kanal); cagrilar.push('remove'); },
  };
  const load = tsLoader(root, { './supabaseClient': { supabase, akisUyeBelgesiniDogrula: async () => {} } });
  const { akisCanliliginaAboneOl, akisCanlilikSekmeleri } = load('features/feed/services/akisCanlilik.ts');
  const { oturumKusagi, oturumKusaginiIlerlet } = load('services/auth/sessionEpoch.ts');
  const bildirim = [];
  const bildir = (misafir) => async (yazar, tablo) => {
    const takipte = ['takip', 'gizli-takip'].includes(yazar);
    bildirim.push(...await akisCanlilikSekmeleri(tablo, yazar, 'ben', takipte, misafir));
  };
  const abonelik = akisCanliliginaAboneOl(false, oturumKusagi(), bildir(false));
  await turBekle();
  assert.deepEqual(cagrilar, ['auth']);
  assert.equal(olaylar.size, 0);
  yetki.resolve();
  await turBekle();
  assert.deepEqual(cagrilar, ['auth', 'subscribe']);
  assert.deepEqual([...olaylar.keys()], ['feed_posts', 'system_events']);
  olaylar.get('feed_posts')({ new: { tur: 'inceleme', user_id: 'takip' } });
  olaylar.get('feed_posts')({ new: { tur: 'gonderi', user_id: 'ben' } });
  await turBekle();
  // AKIS-BALON: kişinin kendi gönderisi artık «bir bak» işareti bırakır (eskiden []); balonu bakış açmaz.
  assert.deepEqual(bildirim, ['takip', 'kesfet']);
  olaylar.get('feed_posts')({ new: { tur: 'gonderi', user_id: 'yabanci' } });
  olaylar.get('feed_posts')({ new: { tur: 'gonderi', user_id: 'takip' } });
  await turBekle();
  assert.deepEqual(bildirim.slice(2), ['kesfet', 'takip', 'kesfet']);
  olaylar.get('feed_posts')({ new: { tur: 'gonderi', user_id: 'gizli-takip' } });
  await turBekle();
  assert.deepEqual(bildirim.slice(5), ['takip']);
  olaylar.get('system_events')({ new: { user_id: 'ben' } });
  olaylar.get('system_events')({ new: { user_id: 'takip' } });
  olaylar.get('system_events')({ new: { user_id: 'yabanci' } });
  await turBekle();
  assert.deepEqual(bildirim.slice(6), ['takip', 'takip']);
  oturumKusaginiIlerlet();
  olaylar.get('feed_posts')({ new: { tur: 'gonderi', user_id: 'yabanci' } });
  abonelik.birak();
  await turBekle();
  assert.equal(bildirim.length, 8);
  assert.deepEqual(cagrilar, ['auth', 'subscribe', 'remove']);

  olaylar.clear();
  const misafir = akisCanliliginaAboneOl(true, oturumKusagi(), bildir(true));
  await turBekle();
  assert.deepEqual([...olaylar.keys()], ['feed_posts']);
  olaylar.get('feed_posts')({ new: { tur: 'izleme_notu', user_id: 'takip' } });
  olaylar.get('feed_posts')({ new: { tur: 'inceleme', user_id: 'takip' } });
  await turBekle();
  assert.equal(bildirim.length, 8);
  olaylar.get('feed_posts')({ new: { tur: 'gonderi', user_id: 'yabanci' } });
  await turBekle();
  assert.equal(bildirim.at(-1), 'kesfet');
  assert.equal(bildirim.length, 9);
  misafir.birak();
});
