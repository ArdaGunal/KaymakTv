// v1.0.4 · Süren eşitleme yeni puanı ezmez. Gerçek eşitleme + gerçek yazım kapısı + gerçek mağaza ve disk katmanı;
// yalnız ağ ve AsyncStorage sahte. Sahte sunucu puanları kendisi tutar, eşitleme yanıtı isteğin VARDIĞI andaki hâlidir.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { tsLoader } from '../ts-test-loader.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const zustand = createRequire(import.meta.url)('zustand');
const otur = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };
const kapi = () => { let ac; let dus; const soz = new Promise((r, x) => { ac = r; dus = x; }); return { soz, ac, dus }; };

const DIZI = 700;
const HEDEF = {
  show: { tur: 'show', id: 11 },
  movie: { tur: 'movie', id: 22 },
  episode: { tur: 'episode', id: 501, diziId: DIZI, sezon: 1, bolum: 3 },
};
const DILIM = { show: 'userRatingsShows', movie: 'userRatingsMovies', episode: 'userRatingsEpisodes' };
const TURLER = Object.keys(HEDEF);

function ortam() {
  const sunucu = { show: new Map(), movie: new Map(), episode: new Map() };
  const disk = new Map();
  /** Sıradaki istekleri tutan kapılar; boşsa istek beklemez. `yazim` kapısı sunucuya işlemeden ÖNCE tutar. */
  const tut = { yazim: [], yanit: [] };
  const satirlar = (tur) => [...sunucu[tur]].map(([id, rating]) => ({ [tur]: { ids: { trakt: id }, title: 'S' + id }, rating }));
  const post = async (url, { op, trakt, rating }) => {
    if (url.endsWith('/library/sync')) {
      const data = {
        success: true, diziler: [], filmler: [], izlemeListesiDiziler: [{ show: { ids: { trakt: 1 } } }], izlemeListesiFilmler: [],
        favoriDiziler: [], favoriFilmler: [], gizliDiziler: [], gizliFilmler: [],
        puanDiziler: satirlar('show'), puanFilmler: satirlar('movie'), puanBolumler: satirlar('episode'),
        ...post.ek,
      };
      await tut.yanit.shift()?.soz;
      return { data };
    }
    assert.ok(url.endsWith('/library/rating'), url);
    await tut.yazim.shift()?.soz;
    const tur = trakt.movieId ? 'movie' : trakt.season == null ? 'show' : 'episode';
    const id = tur === 'episode' ? 500 + trakt.episode - 2 : trakt.movieId ?? trakt.showId;
    if (op === 'sil') sunucu[tur].delete(id); else sunucu[tur].set(id, rating);
    return { data: { success: true } };
  };
  const AsyncStorage = {
    getItem: async (k) => disk.get(k) ?? null, setItem: async (k, v) => { disk.set(k, v); },
    getAllKeys: async () => [...disk.keys()], multiRemove: async (ks) => ks.forEach((k) => disk.delete(k)),
    multiGet: async (ks) => ks.map((k) => [k, disk.get(k) ?? null]), multiSet: async (c) => c.forEach(([k, v]) => disk.set(k, v)),
  };
  const load = tsLoader(root, {
    zustand, axios: { default: { post, isAxiosError: () => true } }, '@react-native-async-storage/async-storage': { default: AsyncStorage },
    '../../utils/secureStorage': { getItemAsync: async () => 'kaymak_session_v1.x' }, '../../features/feed/services/feedApi': { akisGorunurlugunuYenile() {} },
    './traktClient': { isKaymakSessionToken: () => true }, './kaymakListeler': { listeHatasiniEsle: (e) => e },
    '../../utils/confirmDialog': { notify() {} }, '../../locales': { default: { t: (k) => k } }, '../../utils/errorLog': { logError() {} },
    './hiddenSyncGuard': { reconcileHiddenIds: (_t, ids) => ids },
  }, { console: { ...console, warn() {}, error() {} } });
  const { kaymakKutuphaneSenkronu } = load('services/library/kaymakSync.ts');
  const { puaniYaz } = load('services/library/mutations/puanYazimi.ts');
  const magaza = load('store/useLibraryStore.ts').useLibraryStore;
  const oturum = load('services/auth/sessionEpoch.ts');
  const { CACHE_KEYS } = load('services/library/utils.ts');
  const bul = (liste, { tur, id }) => {
    const kayitlar = (liste ?? []).filter((r) => r[tur].ids.trakt === id);
    assert.ok(kayitlar.length <= 1, 'aynı yapım iki kez listede');
    return kayitlar[0]?.rating ?? null;
  };
  return {
    sunucu, disk, tut, magaza, oturum, puaniYaz, post,
    esitle: kaymakKutuphaneSenkronu,
    ekran: (h) => bul(magaza.getState()[DILIM[h.tur]], h),
    /** Mağaza ve disk aynı puanı gösterir. */
    gor: async (h, beklenen, not) => {
      await otur();
      assert.equal(bul(magaza.getState()[DILIM[h.tur]], h), beklenen, `mağaza · ${h.tur} · ${not ?? ''}`);
      assert.equal(bul(JSON.parse(disk.get(CACHE_KEYS[DILIM[h.tur]]) ?? '[]'), h), beklenen, `disk · ${h.tur} · ${not ?? ''}`);
    },
    /** Sunucuda ve cihazda aynı başlangıç puanı. */
    basla: async (h, puan) => { if (puan != null) sunucu[h.tur].set(h.id, puan); await kaymakKutuphaneSenkronu(); },
  };
}
const EYLEMLER = [['ver', null, 8], ['değiştir', 6, 10], ['kaldır', 6, null]];

test('istek yoldayken yazılıp biten puan eski yanıtla ezilmez (ver, değiştir, kaldır · dizi, film, bölüm)', async () => {
  for (const tur of TURLER) for (const [ad, once, sonra] of EYLEMLER) {
    const e = ortam(); const h = HEDEF[tur]; await e.basla(h, once);
    const yanit = kapi(); e.tut.yanit.push(yanit);
    const esitleme = e.esitle(); await otur();
    assert.deepEqual({ ...await e.puaniYaz(h, sonra) }, { durum: 'tamam' });
    yanit.ac(); assert.equal(await esitleme, true);
    await e.gor(h, sonra, ad);
    assert.equal(e.sunucu[tur].get(h.id) ?? null, sonra, 'sunucu');
    await e.esitle(); await e.gor(h, sonra, `${ad} · sonraki eşitleme`);
  }
});

test('yanıt geldiğinde yazım hâlâ yoldaysa son verilen puan görünür kalır, bitince de değişmez', async () => {
  for (const tur of TURLER) for (const [ad, once, sonra] of EYLEMLER) {
    const e = ortam(); const h = HEDEF[tur]; await e.basla(h, once);
    const yazim = kapi(); e.tut.yazim.push(yazim);
    const is = e.puaniYaz(h, sonra); await otur(); // yazım eşitlemeden ÖNCE başladı, sunucuya henüz işlenmedi
    await e.esitle();
    await e.gor(h, sonra, `${ad} · yazım yolda`);
    yazim.ac(); assert.equal((await is).durum, 'tamam');
    await e.gor(h, sonra, `${ad} · yazım bitti`);
  }
});

test('yazım eşitlemeden önce başlayıp yanıttan önce biter: yine ezilmez', async () => {
  const e = ortam(); const h = HEDEF.episode; await e.basla(h, 6);
  const yazim = kapi(); const yanit = kapi(); e.tut.yazim.push(yazim); e.tut.yanit.push(yanit);
  const is = e.puaniYaz(h, 10); await otur();
  const esitleme = e.esitle(); await otur();
  yazim.ac(); await is; yanit.ac(); await esitleme;
  await e.gor(h, 10);
});

test('eşitleme başlamadan önce biten puanda sunucu kazanır; öbür puanlar her durumda sunucudan gelir', async () => {
  const e = ortam(); const h = HEDEF.show; await e.basla(h, 6);
  await e.puaniYaz(h, 10);
  e.sunucu.show.set(h.id, 3); e.sunucu.show.set(99, 4); // öteki cihaz
  await e.esitle(); await e.gor(h, 3, 'öteki cihaz değiştirdi');
  await e.gor({ tur: 'show', id: 99 }, 4);
  e.sunucu.show.delete(h.id); await e.esitle(); await e.gor(h, null, 'öteki cihaz kaldırdı');

  const yanit = kapi(); e.sunucu.show.set(99, 5); e.sunucu.movie.set(h.id, 2); e.tut.yanit.push(yanit);
  const esitleme = e.esitle(); await otur();
  await e.puaniYaz(h, 9); yanit.ac(); await esitleme;
  await e.gor(h, 9); await e.gor({ tur: 'show', id: 99 }, 5, 'komşu puan');
  await e.gor({ tur: 'movie', id: h.id }, 2, 'aynı numaralı film karışmaz');
});

test('art arda iki puan: ilki bitmiş, ikincisi yolda; yanıt ikisini de ezmez', async () => {
  const e = ortam(); const h = HEDEF.movie; await e.basla(h, 2);
  const yanit = kapi(); const ikinci = kapi(); e.tut.yanit.push(yanit); e.tut.yazim.push(null, ikinci);
  const esitleme = e.esitle(); await otur();
  const a = e.puaniYaz(h, 5); const b = e.puaniYaz(h, 9); await a;
  yanit.ac(); await esitleme; await e.gor(h, 9, 'ikinci yolda');
  ikinci.ac(); await b; await e.gor(h, 9);
});

test('art arda iki puan, ikincisi düşer: eski yanıta değil, sunucunun kabul ettiği ilk puana dönülür', async () => {
  for (const once of ['yanit', 'hata']) {
    const e = ortam(); const h = HEDEF.movie; await e.basla(h, 2);
    const yanit = kapi(); const ikinci = kapi(); e.tut.yanit.push(yanit); e.tut.yazim.push(null, ikinci);
    const esitleme = e.esitle(); await otur();
    const a = e.puaniYaz(h, 5); const b = e.puaniYaz(h, 9); await a; await otur();
    const adimlar = { yanit: async () => { yanit.ac(); await esitleme; }, hata: async () => { ikinci.dus(new Error('ağ')); assert.deepEqual([(await b).durum, (await b).onceki], ['hata', 5]); } };
    await adimlar[once](); await adimlar[once === 'yanit' ? 'hata' : 'yanit']();
    await e.gor(h, 5, `önce ${once}`);
  }
});

test('yazım düşerse araya giren eşitlemenin getirdiği sunucu puanına dönülür (öteki cihaz)', async () => {
  for (const tur of TURLER) for (const [otekiCihaz, istenen] of [[4, 10], [4, null], [null, 10]]) {
    const e = ortam(); const h = HEDEF[tur]; await e.basla(h, 6);
    if (otekiCihaz == null) e.sunucu[tur].delete(h.id); else e.sunucu[tur].set(h.id, otekiCihaz);
    const yazim = kapi(); e.tut.yazim.push(yazim);
    const is = e.puaniYaz(h, istenen); await otur(); await e.esitle();
    await e.gor(h, istenen, 'yazım yolda');
    yazim.dus(new Error('ağ'));
    const sonuc = await is; assert.deepEqual([sonuc.durum, sonuc.onceki], ['hata', otekiCihaz]);
    await e.gor(h, otekiCihaz, 'yazım düştü');
  }
});

test('yazım yanıttan önce düşerse: önce eski puana dönülür, sonra yanıt geçerlidir', async () => {
  const e = ortam(); const h = HEDEF.show; await e.basla(h, 6);
  e.sunucu.show.set(h.id, 4);
  const yanit = kapi(); const yazim = kapi(); e.tut.yanit.push(yanit); e.tut.yazim.push(yazim);
  const esitleme = e.esitle(); await otur();
  const is = e.puaniYaz(h, 10); yazim.dus(new Error('ağ')); assert.equal((await is).onceki, 6);
  await e.gor(h, 6); yanit.ac(); await esitleme; await e.gor(h, 4);
});

test('bir kez korunan puan sonsuza dek korunmaz: sonraki eşitlemede sunucu yine geçerlidir', async () => {
  const e = ortam(); const h = HEDEF.episode; await e.basla(h, 6);
  const yanit = kapi(); e.tut.yanit.push(yanit);
  const esitleme = e.esitle(); await otur(); await e.puaniYaz(h, 10); yanit.ac(); await esitleme; await e.gor(h, 10);
  e.sunucu.episode.set(h.id, 1); await e.esitle(); await e.gor(h, 1);
  const yazim = kapi(); e.tut.yazim.push(yazim); const is = e.puaniYaz(h, 7); yazim.dus(new Error('ağ'));
  assert.equal((await is).onceki, 1); await e.gor(h, 1);
});

test('hesap değişimi: önceki hesabın puanı ve yoldaki yazımı yeni hesabın eşitlemesine karışmaz', async () => {
  const e = ortam(); const h = HEDEF.show; await e.basla(h, 6);
  const yazim = kapi(); const eskiYanit = kapi(); e.tut.yazim.push(null, yazim); e.tut.yanit.push(eskiYanit);
  const eskiEsitleme = e.esitle(); await otur();
  await e.puaniYaz(h, 10); const yolda = e.puaniYaz(h, 9); await otur();
  e.oturum.oturumKusaginiIlerlet(); e.magaza.setState({ userRatingsShows: [] });
  e.sunucu.show.set(h.id, 3); await e.esitle(); await e.gor(h, 3, 'yeni hesabın puanı');
  yazim.dus(new Error('ağ')); eskiYanit.ac();
  assert.equal((await yolda).durum, 'asildi'); assert.equal(await eskiEsitleme, false);
  await e.gor(h, 3, 'eski hesabın geç yanıtları');
});

test('tam boş yanıt da esas alınır: başka cihazda silinen puan burada kalmaz (P3)', async () => {
  const e = ortam(); const h = HEDEF.movie; await e.basla(h, 6);
  e.sunucu.movie.clear(); e.post.ek = { izlemeListesiDiziler: [] };
  assert.equal(await e.esitle(), true); await e.gor(h, null);
});
