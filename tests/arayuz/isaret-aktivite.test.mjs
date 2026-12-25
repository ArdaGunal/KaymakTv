import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { domKur } from '../spoiler-dom.mjs';
import { bekleyenYanit } from '../mini-react.mjs';
import { AT, BASKASI, SAHIP, belge, bolumler, dur, dunya, trakt } from './kuyruk-dunyasi.mjs';
import { tamYanit } from './kutuphane-yaniti.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const require = createRequire(import.meta.url);
const React = require('react');
const ANAHTAR = `profil:${SAHIP}`;
const KART = { id: BASKASI };

async function ortam(t) {
  const dom = domKur(t);
  const d = dunya(root);
  const okunan = [];
  let odakta = true, son;
  const s = d.surec(belge(SAHIP), {
    react: React, zustand: require('zustand'),
    '@react-navigation/native': { useIsFocused: () => odakta },
    '../../../context/AuthContext': { useAuth: () => ({ accessToken: belge(SAHIP), isGuest: false }) },
    './useMyUserId': { useMyUserId: () => SAHIP, useMyUserIdDurumu: () => ({ id: SAHIP }) },
    '../services/userBlocks': { getMySupabaseUserId: async () => SAHIP },
    '../store/feedDiskCache': {}, './useFeedDelete': { useFeedDelete() {} },
    './useFeedRealtime': { useFeedRealtime() {} }, './useOneGelince': { useOneGelince() {} },
    // AKIS-BALON: kanca sessiz bakış ekranını bildirir; bu sınama bakışı sınamaz.
    '../services/akisBakis': { akisBakisEkrani() {}, akisBakisEkraniniOku: () => null, akisBakisiIste() {} },
    './supabaseClient': { akisUyeBelgesiniDogrula: async () => {}, supabase: { rpc: async (ad, p) => {
      okunan.push([ad, p.p_yazar]);
      return { data: { anlik: AT, imza: 'imza', imlec: null, kartlar: [] } };
    } } },
  });
  const { useUserActivity } = s.load('features/feed/hooks/useUserActivity.ts');
  const depo = s.load('features/feed/store/feedStore.ts');
  function Bilesen({ acik }) {
    son = useUserActivity(true, acik);
    return null;
  }
  const goster = (acik, odak = true) => {
    odakta = odak;
    return dom.goster(React.createElement(Bilesen, { acik }));
  };
  await s.ac();
  const kuyruguBosalt = async () => {
    await s.ekle(...Array.from({ length: 20 }, (_, i) => bolumler(17, 1, [i + 1])));
    await React.act(async () => { await s.dene(); });
    assert.equal(d.say('/library/watched'), 20);
    assert.equal(d.say('/library/sync'), 1);
  };
  return { depo, d, okunan, goster, kuyruguBosalt, s, yenile: () => React.act(() => son.refresh()) };
}

for (const [ad, sekmeAcik, odakta] of [['açık ve odakta', true, true], ['kapalı', false, true], ['odak dışında', true, false]]) {
  test(`20 bölümlük kuyruk · Aktiviteler ${ad}`, async (t) => {
    const o = await ortam(t);
    const oku = async () => ({ kartlar: [KART], devam: null });
    await o.depo.akisIstegi(ANAHTAR, oku);
    await o.depo.akisIstegi('takip', oku);
    await o.depo.akisIstegi(`profil:${BASKASI}`, oku);
    const once = o.depo.useFeedStore.getState();
    await o.goster(sekmeAcik, odakta);
    await o.kuyruguBosalt();
    const sonra = o.depo.useFeedStore.getState();
    assert.equal(sonra.listeler.takip, once.listeler.takip);
    assert.equal(sonra.listeler[`profil:${BASKASI}`], once.listeler[`profil:${BASKASI}`]);
    assert.equal(sonra.degisiklik, once.degisiklik);
    assert.equal(sonra.bildirim, once.bildirim);
    assert.equal(o.okunan.length, sekmeAcik && odakta ? 1 : 0);
    if (!sekmeAcik || !odakta) {
      assert.equal(o.depo.akisListesiniOku(ANAHTAR).kartlar[0], KART);
      assert.equal(o.depo.akisListesiniOku(ANAHTAR).yenilemeGerekli, true);
      await o.goster(true);
    }
    await React.act(async () => { await o.s.dene(); await dur(); });
    assert.deepEqual(o.okunan, [['akis_profil_sayfasi', SAHIP]]);
  });
}

test('Özet açıkken çekerek yenileme: istek yok, Aktiviteler açılınca bir kez yenilenir', async (t) => {
  const o = await ortam(t);
  await o.depo.akisIstegi(ANAHTAR, async () => ({ kartlar: [KART], devam: null }));
  await o.goster(false);
  await o.yenile();
  assert.deepEqual(o.okunan, []);
  await o.goster(true);
  assert.equal(o.okunan.length, 1);
});

test('boş tur listeyi bayatlatmaz; eski profil cevabı yeni bayat işaretini silemez', async (t) => {
  const o = await ortam(t);
  const durum = o.depo.useFeedStore.getState();
  durum.profiliBayatIsaretle(SAHIP);
  assert.equal(o.depo.useFeedStore.getState(), durum);
  await o.depo.akisIstegi(ANAHTAR, async () => ({ kartlar: [KART], devam: null }));
  await o.s.dene();
  assert.equal(o.depo.akisListesiniOku(ANAHTAR).yenilemeGerekli, undefined);
  const eski = bekleyenYanit();
  const okuma = o.depo.akisIstegi(ANAHTAR, () => eski.soz);
  await o.kuyruguBosalt();
  eski.coz({ kartlar: [], devam: null });
  assert.equal(await okuma, null);
  assert.equal(o.depo.akisListesiniOku(ANAHTAR).yenilemeGerekli, true);
  assert.equal(o.depo.akisListesiniOku(ANAHTAR).kartlar[0], KART);
  assert.deepEqual(o.okunan, []);
});

test('başarısız anlık görüntüde bildirim yok; yeniden okuma ve Trakt turu toplam bir yenileme üretir', async (t) => {
  const o = await ortam(t);
  await o.s.ac('trakt-erisimi');
  o.d.trakt = trakt(503, { 'retry-after': '1' });
  o.d.okuma = () => ({ success: false });
  await o.goster(true);
  assert.equal(o.okunan.length, 1, 'ilk açılış');
  await o.s.ekle(bolumler(17, 1, [1]));
  await React.act(async () => { await o.s.dene(); });
  assert.equal(o.okunan.length, 1);
  assert.equal(o.d.say('/library/watched'), 1);
  assert.equal(o.d.say('/library/sync'), 1);
  o.d.okuma = () => tamYanit();
  await React.act(async () => { await o.s.dene(true); });
  assert.equal(o.okunan.length, 2);
  assert.equal(o.d.say('/library/watched'), 1);
  assert.equal(o.d.say('/library/sync'), 2);
  o.d.trakt = null;
  await React.act(async () => { await o.s.gecir(30_000); });
  assert.equal(o.okunan.length, 2, 'yalnız Trakt yazımı yeni profil okuması başlatmaz');
  assert.equal(o.s.durum.traktBekleyen, 0);
});
