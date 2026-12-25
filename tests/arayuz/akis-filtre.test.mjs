import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { tsLoader } from '../ts-test-loader.mjs';

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL('../..', import.meta.url));
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const at = '2026-12-04T10:00:00.123456+00:00';
const kart = (n, fields = {}) => ({
  kart_id: id(n), user_id: id(1), kart_turu: 'gonderi', tur: 'gonderi', sirala_at: at,
  yazar: { id: id(1), username: 'izleyici', display_name: 'İzleyici', avatar_url: null },
  like_count: 0, comment_count: 0, begendim: false, tekrar: false,
  ...fields,
});
const sayfa = (kartlar, imlec = null) => ({
  data: { anlik: at, imza: 'imza', kartlar, imlec }, error: null,
});
function ortam(rpc, from) {
  const load = tsLoader(root, { './supabaseClient': { supabase: { rpc, from }, akisUyeBelgesiniDogrula: async () => {} }, zustand: require('zustand') });
  return {
    ...load('features/feed/services/akisOku.ts'),
    ...load('features/feed/store/feedStore.ts'),
    ...load('services/auth/sessionEpoch.ts'),
    ...load('features/feed/services/akisBaglamOku.ts'),
  };
}
const ids = (store, sekme) => Array.from((store.getState().listeler[sekme]?.kartlar ?? []), (a) => a.id);

test('tanınmayan ikili tüm okumalarda atlanır, imleç ilk haliyle döner', async () => {
  const imlec = { at, id: id(4) };
  const bilinmeyen = kart(4, { kart_turu: 'maraton', tur: 'puan', begendim: null });
  const dizi = [kart(2), { kart_turu: 'yeni', tur: 'gonderi' }, bilinmeyen];
  const o = ortam(async (ad) => ad === 'akis_kart_oku' ? { data: bilinmeyen }
    : ad === 'akis_kartlari_oku' ? { data: dizi } : sayfa(dizi, imlec));
  for (const kaynak of ['kesfet', { yazar: id(1) }]) {
    const sayfa = await o.akisSayfasiniOku(kaynak, false);
    assert.deepEqual(Array.from(sayfa.kartlar, (k) => k.id), [id(2)]);
    assert.equal(sayfa.devam.imlec.id, id(4));
    assert.equal(sayfa.devam.imlec.at, at);
    assert.equal(sayfa.devam.imza, 'imza');
  }
  assert.equal(await o.akisKartiniOku(id(4), false), null);
  assert.deepEqual(Array.from(await o.akisKartlariniOku([id(2), id(4)], false), (k) => k.id), [id(2)]);
});

test('tanınan bozuk kart ve tanınan kapsam dışı profil kartı reddedilir', async () => {
  const bozuk = kart(3, { user_id: id(9) });
  const o = ortam(async (ad) => ad === 'akis_kart_oku' ? { data: bozuk }
    : ad === 'akis_kartlari_oku' ? { data: [bozuk] } : sayfa([kart(2)]));
  await assert.rejects(o.akisKartiniOku(id(3), false), /alanları geçersiz/);
  await assert.rejects(o.akisKartlariniOku([id(3)], false), /alanları geçersiz/);
  await assert.rejects(o.akisSayfasiniOku({ yazar: id(9) }, false), /kapsamı geçersiz/);
});

test('ilk GET parametreleri ve imzalı imleç, 22023 alınca ilk sayfaya dönülür', async () => {
  const cagrilar = [];
  const o = ortam(async (...args) => {
    cagrilar.push(JSON.parse(JSON.stringify(args)));
    if (cagrilar.length === 1) return sayfa([kart(2)], { at, id: id(2) });
    if (cagrilar.length === 2) return { error: { code: '22023' } };
    return sayfa([kart(3)]);
  });
  const oku = (devam) => o.akisSayfasiniOku('takip', false, devam);
  await o.akisIstegi('takip', oku);
  await o.akisIstegi('takip', oku, true);
  const ilk = ['akis_sayfasi', { p_sekme: 'takip', p_limit: 30 }, { get: true }];
  assert.deepEqual(cagrilar, [ilk, ['akis_sayfasi', {
    p_sekme: 'takip', p_limit: 30, p_anlik: at, p_imza: 'imza', p_imlec_at: at, p_imlec_id: id(2),
  }, { get: true }], ilk]);
  assert.deepEqual(ids(o.useFeedStore, 'takip'), [id(3)]);
});

test('sekme değişimi, yenileme ve A → B geçişinde önceki sonuçlar depoya ulaşmaz', async () => {
  const bekleyen = [];
  const o = ortam(() => new Promise((resolve) => bekleyen.push(resolve)));
  const { useFeedStore: depo } = o;
  const iste = (sekme) => o.akisIstegi(sekme, (devam) => o.akisSayfasiniOku(sekme, false, devam));
  const oncekiSekme = iste('takip');
  await new Promise(setImmediate);
  o.akisIsteginiBirak('takip');
  const kesfet = iste('kesfet');
  await new Promise(setImmediate);
  bekleyen[1](sayfa([kart(3, { begendim: true })]));
  await kesfet;
  bekleyen[0](sayfa([kart(2)]));
  await oncekiSekme;
  assert.deepEqual(ids(depo, 'takip'), []);
  assert.deepEqual(ids(depo, 'kesfet'), [id(3)]);

  const eskiYenileme = iste('kesfet');
  const sonYenileme = iste('kesfet');
  await new Promise(setImmediate);
  bekleyen[3](sayfa([kart(4)]));
  await sonYenileme;
  bekleyen[2](sayfa([kart(5)]));
  await eskiYenileme;
  assert.deepEqual(ids(depo, 'kesfet'), [id(4)]);

  const hesapA = iste('kesfet');
  await new Promise(setImmediate);
  o.oturumKusaginiIlerlet();
  assert.deepEqual(ids(depo, 'kesfet'), []);
  const hesapB = iste('kesfet');
  await new Promise(setImmediate);
  bekleyen[5](sayfa([kart(6)]));
  await hesapB;
  bekleyen[4](sayfa([kart(4, { begendim: true })]));
  await hesapA;
  assert.deepEqual(ids(depo, 'kesfet'), [id(6)]);
  assert.equal(depo.getState().listeler.kesfet.kartlar[0].isLikedByMe, false);
});

test('begendim okunamadığında ilk sayfa depoya yazılmaz', async () => {
  const o = ortam(async () => sayfa([kart(2, { begendim: null })]));
  const sonuc = await o.akisIstegi('kesfet', () => o.akisSayfasiniOku('kesfet', false));
  assert.equal(sonuc, null);
  assert.equal(o.useFeedStore.getState().listeler.kesfet.hata, 'ilk');
  assert.deepEqual(ids(o.useFeedStore, 'kesfet'), []);
});

test('misafir Takip sorgusu göndermez, Keşfet ve kart erişimi metinle sınırlıdır', async () => {
  let cagrilar = 0;
  const o = ortam(async (ad, args, opts) => {
    cagrilar++;
    if (ad === 'akis_kart_oku') {
      assert.equal(args.p_id, id(3));
      assert.equal(opts.get, true);
      return { data: kart(3, { kart_turu: 'sistem', tur: 'puan' }) };
    }
    return sayfa([kart(2), kart(3, { tur: 'izleme_notu' })]);
  });
  assert.equal((await o.akisSayfasiniOku('takip', true)).kartlar.length, 0);
  assert.equal(cagrilar, 0);
  assert.equal((await o.akisSayfasiniOku('kesfet', true)).kartlar.length, 1);
  assert.equal(await o.akisKartiniOku(id(3), true), null);
  assert.equal(await o.akisKartiniOku('gecersiz', false), null);
  assert.equal(cagrilar, 2);
});

test('sunucu maraton kimliği, bölüm sırası ve tekrar sayısı korunur', () => {
  const o = ortam(() => assert.fail('ağ çağrısı'));
  const bolumler = [2, 3, 4, 5].map((n) => ({
    kart_id: id(n), kaymak_id: 'bolum-' + n, episode_number: n === 5 ? 'S01E04' : 'S01E0' + n,
    sirala_at: at, tekrar: n === 5,
  }));
  const maraton = o.akisKartiniDonustur(kart(20, {
    kart_turu: 'maraton', tur: 'izleme_bolum', bolumler, tekrar_sayisi: 1,
  }));
  assert.equal(maraton.id, id(20));
  assert.equal(maraton.episodeCount, 4);
  assert.equal(maraton.tekrarSayisi, 1);
  assert.deepEqual(Array.from(maraton.originalActivityIds), bolumler.map((b) => b.kart_id));
});

test('canlılık yalnız güncelleme işaretini yükseltir, yenileme sırasında gelen işaret korunur', async () => {
  let yanit;
  const o = ortam(() => new Promise((resolve) => { yanit = resolve; }));
  const depo = o.useFeedStore;
  const yenile = () => o.akisIstegi('takip', () => o.akisSayfasiniOku('takip', false));
  depo.getState().guncellemeBildir('takip');
  assert.equal(depo.getState().bildirim.takip > o.akisListesiniOku('takip').gorulenBildirim, true);
  assert.deepEqual(ids(depo, 'takip'), []);
  assert.equal(depo.getState().bildirim.kesfet, 0);
  const once = yenile();
  await new Promise(setImmediate);
  depo.getState().guncellemeBildir('takip');
  yanit(sayfa([kart(2)]));
  await once;
  assert.equal(depo.getState().bildirim.takip > o.akisListesiniOku('takip').gorulenBildirim, true);
  const sonra = yenile();
  await new Promise(setImmediate);
  yanit(sayfa([kart(3)]));
  await sonra;
  assert.equal(depo.getState().bildirim.takip > o.akisListesiniOku('takip').gorulenBildirim, false);
  assert.deepEqual(ids(depo, 'takip'), [id(3)]);
});

test('profil GET imleci yazara bağlı tutar, maraton kartını ve 22023 dönüşünü paylaşır', async () => {
  const cagrilar = [];
  const o = ortam(async (...args) => {
    cagrilar.push(JSON.parse(JSON.stringify(args)));
    if (cagrilar.length === 1) {
      const bolumler = [3, 4, 5].map((n) => ({
        kart_id: id(n), kaymak_id: 'bolum-' + n, episode_number: 'S01E0' + n, sirala_at: at, tekrar: false,
      }));
      return sayfa([kart(2, { kart_turu: 'maraton', tur: 'izleme_bolum', bolumler, tekrar_sayisi: 0 })], { at, id: id(2) });
    }
    if (cagrilar.length === 2) return sayfa([kart(6)], { at, id: id(6) });
    if (cagrilar.length === 3) return { error: { code: '22023' } };
    return sayfa([kart(7)]);
  });
  const yazar = id(1);
  const anahtar = 'profil:' + yazar;
  const oku = (devam) => o.akisSayfasiniOku({ yazar }, false, devam);
  await o.akisIstegi(anahtar, oku);
  assert.equal(o.akisListesiniOku(anahtar).kartlar[0].kartTuru, 'maraton');
  await o.akisIstegi(anahtar, oku, true);
  assert.deepEqual(ids(o.useFeedStore, anahtar), [id(2), id(6)]);
  await o.akisIstegi(anahtar, oku, true);
  const ilk = ['akis_profil_sayfasi', { p_yazar: yazar, p_limit: 30 }, { get: true }];
  const devam = (n) => ['akis_profil_sayfasi', {
    p_yazar: yazar, p_limit: 30, p_anlik: at, p_imza: 'imza', p_imlec_at: at, p_imlec_id: id(n),
  }, { get: true }];
  assert.deepEqual(cagrilar, [ilk, devam(2), devam(6), ilk]);
  assert.deepEqual(ids(o.useFeedStore, anahtar), [id(7)]);
});

test('profil isteğinin iptali eşzamanlı akış isteğini etkilemez', async () => {
  const bekleyen = new Map();
  const o = ortam((ad, args) => new Promise((resolve) => bekleyen.set(args.p_yazar ?? args.p_sekme, resolve)));
  const yazar = id(1);
  const anahtar = 'profil:' + yazar;
  const profil = o.akisIstegi(anahtar, (d) => o.akisSayfasiniOku({ yazar }, false, d));
  const akis = o.akisIstegi('takip', (d) => o.akisSayfasiniOku('takip', false, d));
  await new Promise(setImmediate);
  o.akisIsteginiBirak(anahtar);
  bekleyen.get('takip')(sayfa([kart(2)]));
  bekleyen.get(yazar)(sayfa([kart(3)]));
  await Promise.all([profil, akis]);
  assert.deepEqual(ids(o.useFeedStore, 'takip'), [id(2)]);
  assert.deepEqual(ids(o.useFeedStore, anahtar), []);
});

test('yapım inceleme adayları tek toplu GET ile çözülür ve dönen sıra korunur', async () => {
  const secim = [];
  const query = {
    select(...args) { secim.push(['select', ...args]); return this; },
    eq(...args) { secim.push(['eq', ...args]); return this; },
    order() { return this; },
    limit() { return this; },
    is(...args) { secim.push(['is', ...args]); return { data: [3, 2, 4].map((n) => ({ id: id(n) })) }; },
  };
  const cagrilar = [];
  const o = ortam(async (...args) => {
    cagrilar.push(JSON.parse(JSON.stringify(args)));
    return { data: [kart(3, { tur: 'inceleme' }), kart(4, { tur: 'inceleme', begendim: true })] };
  }, (tablo) => { assert.equal(tablo, 'feed_posts'); return query; });
  assert.equal((await o.fetchMediaReviews(7, 'show', undefined, false, true)).length, 0);
  assert.deepEqual(secim, []);
  const incelemeler = await o.fetchMediaReviews(7, 'show');
  assert.deepEqual(secim, [
    ['select', 'id,activity_at'], ['eq', 'tur', 'inceleme'], ['eq', 'show_id', 7],
    ['eq', 'media_type', 'show'], ['is', 'episode_number', null],
  ]);
  assert.deepEqual(cagrilar, [['akis_kartlari_oku', { p_ids: [id(3), id(2), id(4)] }, { get: true }]]);
  assert.deepEqual(Array.from(incelemeler, (a) => a.id), [id(3), id(4)]);
  assert.equal(incelemeler[1].isLikedByMe, true);
});

test('gizlilik degisimi yerel kart silmez, sonraki okuma yeni anlikla kartlari yeniler', async () => {
  const cagrilar = [];
  const o = ortam(async (...args) => {
    cagrilar.push(JSON.parse(JSON.stringify(args)));
    return cagrilar.length === 1 ? sayfa([kart(2)], { at, id: id(2) }) : sayfa([]);
  });
  const oku = (devam) => o.akisSayfasiniOku('takip', false, devam);
  await o.akisIstegi('takip', oku);
  o.useFeedStore.getState().gecersizKil();
  assert.deepEqual(ids(o.useFeedStore, 'takip'), [id(2)]);
  await o.akisIstegi('takip', oku, true);
  assert.equal(cagrilar.length, 2);
  assert.equal(cagrilar[1][1].p_anlik, undefined);
  assert.deepEqual(ids(o.useFeedStore, 'takip'), []);
});

// AKIS-BALON: öne dönüş artık şeridi artırmaz (eskiden bildirim.takip 1); ağdan gelen liste yalnız bakış ister.
test('öne dönüşte ağ listesi şeridi artırmaz, yalnız ağdan gelen liste bakış ister', async () => {
  let okuma = 0;
  const o = ortam(async () => { okuma++; return sayfa([kart(2)]); });
  const oku = () => o.akisSayfasiniOku('takip', false);
  assert.equal(o.akisAgdanMi('takip'), false);
  await o.akisIstegi('takip', oku);
  assert.equal(o.akisAgdanMi('takip'), true);
  assert.equal(o.akisAgdanMi(null), false);
  assert.equal(okuma, 1);
  assert.deepEqual(ids(o.useFeedStore, 'takip'), [id(2)]);
  assert.equal(o.useFeedStore.getState().bildirim.takip, 0);
  assert.equal(o.useFeedStore.getState().bildirim.kesfet, 0);
});
