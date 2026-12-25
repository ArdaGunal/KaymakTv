import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { tsLoader } from '../ts-test-loader.mjs';

// A2: düşen takip/favori isteği yalnız kendi yapımını geri alır. Mağaza, disk sırası,
// oturum kuşağı, kota ve tam eşitleme gerçek kod; yalnız ağ ve cihaz katmanı sahte.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(import.meta.url);
const DALLAR = [
  { ad: 'takip/dizi', islev: 'toggleWatchlistStatus', tur: 'show', alan: 'watchlistShows', yanit: 'izlemeListesiDiziler' },
  { ad: 'takip/film', islev: 'toggleWatchlistStatus', tur: 'movie', alan: 'watchlistMovies', yanit: 'izlemeListesiFilmler' },
  { ad: 'favori/dizi', islev: 'toggleFavoriteStatus', tur: 'show', alan: 'favShows', yanit: 'favoriDiziler' },
  { ad: 'favori/film', islev: 'toggleFavoriteStatus', tur: 'movie', alan: 'favMovies', yanit: 'favoriFilmler' },
];
const BOS = {
  success: true, diziler: [], filmler: [], izlemeListesiDiziler: [], izlemeListesiFilmler: [], favoriDiziler: [],
  favoriFilmler: [], gizliDiziler: [], gizliFilmler: [], puanDiziler: [], puanFilmler: [], puanBolumler: [],
};

function ortam(dal) {
  const disk = new Map();
  const depo = {
    getItem: async (k) => disk.get(k) ?? null,
    setItem: async (k, v) => { disk.set(k, v); },
    removeItem: async (k) => { disk.delete(k); },
    getAllKeys: async () => [...disk.keys()],
    multiGet: async (ks) => ks.map((k) => [k, disk.get(k) ?? null]),
    multiSet: async (ps) => { for (const [k, v] of ps) disk.set(k, v); },
    multiRemove: async (ks) => { for (const k of ks) disk.delete(k); },
  };
  const istekler = [];
  const istek = (op) => (konum) => {
    const soz = Promise.withResolvers();
    istekler.push({ op, konum, ...soz });
    return soz.promise;
  };
  let esitleme = BOS;
  const api = {
    traktKonumu: (id, tur) => ({ id, tur }),
    addToWatchlist: istek('ekle'), addToFavorites: istek('ekle'),
    removeFromWatchlist: istek('sil'), removeFromFavorites: istek('sil'),
    syncLibrary: async () => esitleme,
  };
  const metrikler = [];
  const hatalar = [];
  const load = tsLoader(root, {
    '@react-native-async-storage/async-storage': { default: depo },
    zustand: require('zustand'),
    '../../api/library': api, '../api/library': api,
    '../../traktApi': {}, '../outbox/runtime': { watchedOutboxOwner: () => undefined, watchedOutboxOwnerFromDisk: async () => null },
    '../hiddenOutbox/runtime': {}, './yazimKapisi': {}, '../mediaMeta': {},
    '../api/kaymakListeler': { KaymakListeHatasi: class extends Error { constructor(kod) { super(kod); this.kod = kod; } } },
    '../../store/kaymakListeStore': { useKaymakListeStore: { getState: () => ({ kayitlar: kota.kayitlar }) } },
    '../../../utils/errorLog': { logError: (yer) => hatalar.push(yer) },
    '../../utils/errorLog': { logError: (yer) => hatalar.push(yer) },
    '../../../utils/metrics': { recordMutationResult: (ad, oldu) => metrikler.push([ad, oldu]) },
    '../../utils/confirmDialog': { notify: () => {} },
    '../../locales': { default: { t: (k) => k } },
  }, { console: { ...console, error: () => {} } });
  const kota = { kayitlar: {} };
  const { useLibraryStore } = load('store/useLibraryStore.ts');
  const { CACHE_KEYS } = load('services/library/utils.ts');
  const { kutuphaneDiskiniOku } = load('services/library/kutuphaneDiski.ts');
  const degistir = load('services/library/mutations/collections.ts')[dal.islev];
  const kimlikler = (liste) => liste.map((p) => p[dal.tur].ids.trakt);
  const kayit = (id, damga = `2026-01-01T00:00:00.${String(id).padStart(3, '0')}Z`) => ({ listed_at: damga, [dal.tur]: { ids: { trakt: id } } });
  const o = {
    load, istekler, metrikler, hatalar, kota, kayit, store: useLibraryStore,
    liste: () => useLibraryStore.getState()[dal.alan],
    kur: (...ids) => useLibraryStore.setState({ [dal.alan]: ids.map((id) => kayit(id)) }),
    bas: (id, varMi) => {
      const soz = degistir(id, dal.tur, varMi, varMi ? null : { ids: { trakt: id } });
      soz.catch(() => {});
      return { soz, ag: istekler.at(-1) };
    },
    dusur: async (is) => {
      const hata = new Error('HTTP 500');
      is.ag.reject(hata);
      await assert.rejects(is.soz, (e) => e === hata);
    },
    onayla: async (is) => { is.ag.resolve({}); await is.soz; },
    esitle: async (...kayitlar) => {
      esitleme = { ...BOS, [dal.yanit]: kayitlar };
      assert.equal(await load('services/library/kaymakSync.ts').kaymakKutuphaneSenkronu(), true);
    },
    /** Ekrandaki sıra beklenen mi ve disk mağazayla birebir aynı mı? */
    bekle: async (...ids) => {
      assert.deepEqual([...kimlikler(o.liste())], ids);
      await kutuphaneDiskiniOku(async () => null, null);
      assert.equal(disk.get(CACHE_KEYS[dal.alan]), JSON.stringify(o.liste()), 'mağaza = disk');
    },
  };
  return o;
}

for (const dal of DALLAR) {
  const sina = (ad, is) => test(`${dal.ad}: ${ad}`, () => is(ortam(dal)));

  sina('A eklenirken B eklenir, A düşer: B kalır', async (o) => {
    o.kur(1);
    const a = o.bas(10, false);
    const b = o.bas(20, false);
    await o.dusur(a);
    await o.bekle(20, 1);
    await o.onayla(b);
    await o.bekle(20, 1);
    assert.deepEqual(o.metrikler, [[dal.islev, false], [dal.islev, true]]);
    assert.deepEqual(o.hatalar, ['mutations.collections.' + dal.islev]);
  });

  sina('A çıkarılırken B eklenir ve C çıkarılır, A düşer: yalnız A yerine döner', async (o) => {
    o.kur(1, 2, 3, 4);
    const a = o.bas(2, true);
    await o.onayla(o.bas(20, false));
    await o.onayla(o.bas(3, true));
    const eski = o.kayit(2);
    await o.dusur(a);
    await o.bekle(20, 1, 2, 4);
    assert.deepEqual({ ...o.liste()[2], [dal.tur]: null }, { ...eski, [dal.tur]: null });
  });

  sina('sondaki ve tek kayıt da yerine döner', async (o) => {
    o.kur(1, 2);
    await o.dusur(o.bas(2, true));
    await o.bekle(1, 2);
    await o.onayla(o.bas(1, true));
    await o.dusur(o.bas(2, true));
    await o.bekle(2);
  });

  sina('iki silme birlikte düşer: sıra bozulmaz', async (o) => {
    o.kur(1, 2, 3, 4);
    const iki = o.bas(2, true);
    const uc = o.bas(3, true);
    await o.dusur(iki);
    await o.dusur(uc);
    await o.bekle(1, 2, 3, 4);
  });

  sina('ekle→çıkar→ekle, yanıtlar ters: eski hatalar son sonucu bozmaz', async (o) => {
    o.kur(1);
    const [ilk, orta, son] = [o.bas(10, false), o.bas(10, true), o.bas(10, false)];
    await o.onayla(son);
    await o.dusur(orta);
    await o.dusur(ilk);
    await o.bekle(10, 1);
  });

  sina('ekle→çıkar→ekle, üçü de düşer: her sırada başa döner', async (o) => {
    for (const sira of [[0, 1, 2], [2, 1, 0], [1, 0, 2], [2, 0, 1], [0, 2, 1], [1, 2, 0]]) {
      o.kur(1);
      const isler = [o.bas(10, false), o.bas(10, true), o.bas(10, false)];
      for (const i of sira) await o.dusur(isler[i]);
      await o.bekle(1);
    }
  });

  sina('ekle→çıkar: ekleme düşer, sonra çıkarma da düşer: hayalet kayıt oluşmaz', async (o) => {
    o.kur(1);
    const [ekle, cikar] = [o.bas(10, false), o.bas(10, true)];
    await o.dusur(ekle);
    await o.dusur(cikar);
    assert.deepEqual([...o.liste()].map((p) => p[dal.tur].ids.trakt), [1]);
  });

  sina('ekle→çıkar: ekleme tutar, çıkarma düşer: kayıt yerinde', async (o) => {
    o.kur(1);
    const [ekle, cikar] = [o.bas(10, false), o.bas(10, true)];
    await o.dusur(cikar);
    await o.bekle(10, 1);
    await o.onayla(ekle);
    await o.bekle(10, 1);
  });

  sina('çıkar→ekle→çıkar, üçü de düşer: özgün kayıt özgün yerinde', async (o) => {
    for (const sira of [[0, 1, 2], [2, 1, 0], [1, 2, 0]]) {
      o.kur(1, 2, 3);
      const isler = [o.bas(2, true), o.bas(2, false), o.bas(2, true)];
      for (const i of sira) await o.dusur(isler[i]);
      await o.bekle(1, 2, 3);
      assert.equal(o.liste()[1].listed_at, o.kayit(2).listed_at);
    }
  });

  sina('eklerken eşitleme listeyi yeniler, ekleme düşer: sunucunun kaydına dokunulmaz', async (o) => {
    o.kur(1);
    const a = o.bas(10, false);
    await o.esitle(o.kayit(30), o.kayit(10), o.kayit(1));
    await o.dusur(a);
    await o.bekle(30, 10, 1);
    const b = o.bas(40, false);
    await o.esitle(o.kayit(30), o.kayit(1));
    await o.dusur(b);
    await o.bekle(30, 1);
  });

  sina('çıkarırken eşitleme kaydı geri getirir, çıkarma düşer: ikinci kopya olmaz', async (o) => {
    o.kur(1, 2);
    const a = o.bas(2, true);
    await o.esitle(o.kayit(30), o.kayit(1), o.kayit(2));
    await o.dusur(a);
    await o.bekle(30, 1, 2);
  });

  sina('çıkarırken eşitleme kaydı getirmez, çıkarma düşer: yenilenen listeye konur', async (o) => {
    o.kur(1, 2, 3);
    const a = o.bas(2, true);
    await o.esitle(o.kayit(30), o.kayit(3));
    await o.dusur(a);
    await o.bekle(30, 2, 3);
  });

  sina('eşitlemeden sonraki çıkarma düşer: eski eklemenin hatası sunucu kaydını silmez', async (o) => {
    o.kur(1);
    const ekle = o.bas(10, false);
    await o.esitle(o.kayit(10), o.kayit(1));
    const cikar = o.bas(10, true);
    await o.dusur(ekle);
    await o.dusur(cikar);
    await o.bekle(10, 1);
  });

  sina('ekle→çıkar: önce ekleme tutar, sonra çıkarma düşer: eklenen kayıt geri gelir', async (o) => {
    o.kur(1);
    const [ekle, cikar] = [o.bas(10, false), o.bas(10, true)];
    await o.onayla(ekle);
    await o.bekle(1);
    await o.dusur(cikar);
    await o.bekle(10, 1);
  });

  sina('çıkar→ekle sürerken ya da ekleme tutunca eşitleme kaydı getirmez: eski çıkarmanın hatası kayıt koymaz', async (o) => {
    for (const tuttu of [false, true]) {
      o.kur(1, 2);
      const [cikar, ekle] = [o.bas(2, true), o.bas(2, false)];
      if (tuttu) await o.onayla(ekle);
      await o.esitle(o.kayit(1));
      await o.dusur(cikar);
      await o.bekle(1);
      if (!tuttu) await o.onayla(ekle);
    }
  });

  sina('eşitleme kaydı geri getirir, yeniden çıkarılır: ilk çıkarmanın hatası ikinciyi bozmaz', async (o) => {
    o.kur(1, 2);
    const ilk = o.bas(2, true);
    await o.esitle(o.kayit(1), o.kayit(2));
    const iki = o.bas(2, true);
    await o.dusur(ilk);
    await o.bekle(1);
    await o.onayla(iki);
    await o.bekle(1);
  });

  sina('aynı yapım iki kez eklenir: tek kopya, ikisi de düşünce hiç kopya', async (o) => {
    o.kur(1);
    const [ilk, iki] = [o.bas(10, false), o.bas(10, false)];
    await o.bekle(10, 1);
    await o.dusur(ilk);
    await o.dusur(iki);
    await o.bekle(1);
  });

  sina('oturum değişince geç hata yeni hesabın listesine dokunmaz', async (o) => {
    o.kur(1, 2);
    const a = o.bas(2, true);
    o.load('services/auth/sessionEpoch.ts').oturumKusaginiIlerlet();
    o.kur(7);
    const yeni = o.liste();
    a.ag.reject(new Error('HTTP 500'));
    await assert.rejects(a.soz, { code: 'ERR_CANCELED' });
    assert.equal(o.liste(), yeni);
    assert.deepEqual([o.metrikler, o.hatalar], [[], []]);
  });
}

test('takip: bekleyen izleme varken mağaza ile disk ayrışmaz', async () => {
  const o = ortam(DALLAR[0]);
  o.kur(1, 2);
  const a = o.bas(2, true);
  const { setWatchedProjection } = o.load('services/library/outbox/projection.ts');
  setWatchedProjection([{ id: 'x', mediaType: 'show', mediaId: 2, watchedAt: '2026-01-02T00:00:00.000Z', parts: [] }]);
  await o.dusur(a);
  await o.bekle(1);
});

test('takip: kota dolunca liste, disk ve ağ değişmez', async () => {
  const o = ortam(DALLAR[0]);
  o.kur(1);
  o.kota.kayitlar = { mine: { veri: { listeler: [], limitler: { izleme_listesi: 1 } } } };
  const once = o.liste();
  await assert.rejects(o.bas(10, false).soz, { kod: 'izleme_limit' });
  assert.equal(o.liste(), once);
  assert.equal(o.istekler.length, 0);
});
