import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { tsLoader } from '../ts-test-loader.mjs';

// «Geçmişten Sil» düşünce yalnız o yapımın bu işlemle çıkarılan kayıtları geri gelir. Mağaza, disk,
// projeksiyon, işaretleme (`progress.ts`), yazma kapısı ve tam eşitleme gerçek kod; ağ, cihaz ve kuyruk sürücüsü sahte.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(import.meta.url);
const js = (v) => JSON.parse(JSON.stringify(v));
const firsat = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); };
const ESKI = '2026-01-01T00:00:00.000Z';
const DIZI_DILIMLERI = ['watchedShows', 'showProgressMap', 'calendarShows', 'calendarSeasonsMap'];
const DILIMLER = [...DIZI_DILIMLERI, 'watchedMovies'];
const dizi = (id, ek = {}) => ({ show: { ids: { trakt: id }, title: 'D' + id }, last_watched_at: ESKI, ...ek });
const film = (id, ek = {}) => ({ plays: 3, last_watched_at: ESKI, movie: { ids: { trakt: id }, title: 'F' + id }, ...ek });
const takvim = (id, number) => ({ first_aired: `2027-01-0${number}T00:00:00.000Z`, episode: { season: 1, number }, show: { ids: { trakt: id } } });
const iskelet = [{ number: 1, episodes: [1, 2].map((number) => ({ number, title: 'B', first_aired: '2020-01-01T00:00:00.000Z' })) }];
const ilerleme = (etiket) => ({ aired: 2, completed: 2, etiket, seasons: [] });
const harita = (deger, ...ids) => Object.fromEntries(ids.map((id) => [id, deger(id)]));

function ortam() {
  const disk = new Map();
  const depo = {
    getItem: async (k) => disk.get(k) ?? null,
    setItem: async (k, v) => { disk.set(k, v); },
    getAllKeys: async () => [...disk.keys()],
    multiGet: async (ks) => ks.map((k) => [k, disk.get(k) ?? null]),
    multiSet: async (ps) => { for (const [k, v] of ps) disk.set(k, v); },
    multiRemove: async (ks) => { for (const k of ks) disk.delete(k); },
  };
  const istekler = [];
  const istek = (ad) => (id) => {
    const soz = Promise.withResolvers();
    istekler.push({ ad, id, ...soz });
    return soz.promise;
  };
  let yanit;
  const api = {
    kaymakKullanicisiMi: async () => true,
    unwatchShow: istek('dizi'), unwatchMovie: istek('film'), syncLibrary: async () => yanit,
  };
  const [metrikler, hatalar] = [[], []];
  const hataKaydi = { logError: (yer) => hatalar.push(yer), logWarning: () => {} };
  const kuyruk = { bosalt: async () => {} };
  let isler = [];
  const load = tsLoader(root, {
    '@react-native-async-storage/async-storage': { default: depo },
    zustand: require('zustand'),
    '../../api/library': api, '../api/library': api,
    '../../traktApi': {}, '../hiddenOutbox/runtime': {}, '../watchlistKotasi': {},
    '../mediaMeta': { mediaFor: (id, _tur, media) => media ?? { ids: { trakt: id } }, takipteMi: () => false },
    // Kuyruğun mağazaya dokunan iki ucu, `outbox/runtime.ts`'teki sırayla.
    '../outbox/runtime': {
      watchedOutboxOwner: () => undefined,
      resumeWatchedOutbox: () => {},
      queueWatched: async (is) => {
        isler = [...isler, { ...is, id: 'is' + isler.length }];
        projeksiyon().setWatchedProjection(isler);
        const m = store.getState();
        m.setShowProgressMap(m.showProgressMap);
        m.setWatchedShows(m.watchedShows);
        m.setWatchedMovies(m.watchedMovies);
      },
      // Sahip, bekletme ve Trakt tarafı gerçek kuyrukla sınanıyor: `silme-*.test.mjs`.
      silmeIslemi: async (_hedef, is) => {
        await kuyruk.bosalt();
        isler = [];
        projeksiyon().setWatchedProjection([], true);
        return is({ sahip: 'ben', dusur: async () => {}, traktanSil: async (sil) => { await sil({ sahip: 'ben', erisim: 'a' }); } });
      },
    },
    '../../../utils/errorLog': hataKaydi, '../../utils/errorLog': hataKaydi,
    '../../../utils/metrics': { recordMutationResult: (ad, oldu) => metrikler.push([ad, oldu]) },
    '../../utils/confirmDialog': { notify: () => {} },
    '../../locales': { default: { t: (k) => k } },
  }, { console: { ...console, error: () => {}, log: () => {} } });
  const projeksiyon = () => load('services/library/outbox/projection.ts');
  const { useLibraryStore: store } = load('store/useLibraryStore.ts');
  const U = load('services/library/utils.ts');
  const { deleteMediaFromHistory } = load('services/library/mutations/collections.ts');
  const isaretle = load('services/library/mutations/progress.ts');
  const { kutuphaneDiskiniOku } = load('services/library/kutuphaneDiski.ts');

  const o = {
    load, store, metrikler, hatalar, istekler, kuyruk, isaretle, U,
    oku: (alan) => js(store.getState()[alan]),
    hepsi: () => js(Object.fromEntries(DILIMLER.map((alan) => [alan, store.getState()[alan]]))),
    /** Diziler 1-4, filmler 1-4; takvimde 2'nin iki bölümü arasına 3'ünkü girer. */
    kur: () => {
      store.setState({
        watchlistShows: [], watchlistMovies: [],
        watchedShows: [1, 2, 3, 4].map((id) => dizi(id)),
        watchedMovies: [1, 2, 3, 4].map((id) => film(id)),
        showProgressMap: harita(() => ilerleme('eski'), 1, 2, 3, 4),
        calendarShows: [takvim(1, 1), takvim(2, 1), takvim(3, 1), takvim(2, 2), takvim(4, 1)],
        calendarSeasonsMap: harita((id) => ({ sezon: id }), 1, 2, 3, 4),
      });
      return o.hepsi();
    },
    sil: async (id, tur) => {
      const soz = deleteMediaFromHistory(id, tur);
      soz.catch(() => {});
      await firsat();
      return { soz, ag: istekler.at(-1) };
    },
    dusur: async (is) => {
      const hata = new Error('HTTP 500');
      is.ag.reject(hata);
      await assert.rejects(is.soz, (e) => e === hata);
    },
    onayla: async (is) => { is.ag.resolve({}); await is.soz; },
    esitle: async (diziler, filmler) => {
      const satir = (id) => ({ traktId: id, title: 'S' + id, last_watched_at: ESKI, ilerleme: ilerleme('sunucu') });
      yanit = {
        success: true, diziler: diziler.map(satir), filmler: filmler.map(satir), izlemeListesiDiziler: [], izlemeListesiFilmler: [],
        favoriDiziler: [], favoriFilmler: [], gizliDiziler: [], gizliFilmler: [], puanDiziler: [], puanFilmler: [], puanBolumler: [],
      };
      assert.equal(await load('services/library/kaymakSync.ts').kaymakKutuphaneSenkronu(), true);
    },
    takvimiYenile: (satirlar, sezonlar) => {
      store.setState({ calendarShows: satirlar, calendarSeasonsMap: sezonlar });
      void U.safeStorageSet(U.CACHE_KEYS.calendarShows, JSON.stringify(satirlar));
      void U.safeStorageSet(U.CACHE_KEYS.calendarSeasonsMap, JSON.stringify(sezonlar));
    },
    kimlikler: () => {
      const m = store.getState();
      const ids = (liste, tur) => [...liste].map((p) => p[tur].ids.trakt).join();
      return {
        izlenen: ids(m.watchedShows, 'show'), ilerleme: Object.keys(m.showProgressMap).join(),
        takvim: ids(m.calendarShows, 'show'), sezon: Object.keys(m.calendarSeasonsMap).join(), film: ids(m.watchedMovies, 'movie'),
      };
    },
    /** Verilen dilimlerde disk, mağazanın o anki değeriyle aynı mı? */
    diskAyni: async (...alanlar) => {
      await kutuphaneDiskiniOku(async () => null, null);
      for (const alan of alanlar) {
        const diskte = alan === 'showProgressMap'
          ? js(await U.readChunkedRecord(U.CACHE_KEYS.showProgressMap)) : JSON.parse(disk.get(U.CACHE_KEYS[alan]));
        assert.deepEqual(diskte, o.oku(alan), 'mağaza = disk: ' + alan);
      }
    },
  };
  return o;
}

const dolu = () => { const o = ortam(); o.kur(); return o; };

test('dizi: silme düşer, dört dilim değeri ve sırasıyla aynen döner', async () => {
  const o = ortam();
  for (const id of [2, 1, 4]) {
    const once = o.kur();
    const a = await o.sil(id, 'show');
    assert.equal(a.ag.ad, 'dizi');
    assert.equal(o.kimlikler().izlenen.includes(id), false);
    await o.diskAyni(...DIZI_DILIMLERI);
    await o.dusur(a);
    assert.deepEqual(o.hepsi(), once);
    await o.diskAyni(...DIZI_DILIMLERI);
    assert.deepEqual(o.metrikler.splice(0), [['deleteMediaFromHistory', false]]);
    assert.deepEqual(o.hatalar.splice(0), ['mutations.collections.deleteMediaFromHistory']);
  }
});

test('dizi: silme tutar, dört dilimden de çıkar', async () => {
  const o = dolu();
  await o.onayla(await o.sil(2, 'show'));
  assert.deepEqual(o.kimlikler(), { izlenen: '1,3,4', ilerleme: '1,3,4', takvim: '1,3,4', sezon: '1,3,4', film: '1,2,3,4' });
  assert.deepEqual(o.metrikler, [['deleteMediaFromHistory', true]]);
});

test('dizi: arada başka dizi silinir ve başka dizi izlenir, ilk silme düşer: ikisine de dokunulmaz', async () => {
  const o = dolu();
  const a = await o.sil(2, 'show');
  await o.onayla(await o.sil(3, 'show'));
  await o.isaretle.markEpisodeAsWatched(9, 1, 1, { ids: { trakt: 9 } }, iskelet);
  const yeni = o.oku('showProgressMap')[9];
  await o.dusur(a);
  assert.deepEqual(o.kimlikler(), { izlenen: '9,1,2,4', ilerleme: '1,2,4,9', takvim: '1,2,2,4', sezon: '1,2,4', film: '1,2,3,4' });
  assert.deepEqual(o.oku('showProgressMap')[9], yeni);
  await o.diskAyni(...DIZI_DILIMLERI);
});

test('dizi: arada başka dizinin ilerlemesi değişir, silme düşer: o değişiklik kalır', async () => {
  const o = dolu();
  const a = await o.sil(2, 'show');
  o.U.setShowProgressMap((prev) => ({ ...prev, 3: ilerleme('yeni') }));
  await o.dusur(a);
  assert.equal(o.oku('showProgressMap')[3].etiket, 'yeni');
  assert.equal(o.oku('showProgressMap')[2].etiket, 'eski');
  await o.diskAyni('showProgressMap');
});

test('dizi: arada eşitleme listeleri onsuz yeniler, silme düşer: yenilenenin üstüne konur', async () => {
  const o = dolu();
  const a = await o.sil(2, 'show');
  await o.esitle([5, 3, 4], [6]);
  o.takvimiYenile([takvim(5, 1), takvim(4, 1)], { 5: { sezon: 5 } });
  await o.dusur(a);
  assert.deepEqual(o.kimlikler(), { izlenen: '5,2,3,4', ilerleme: '2,3,4,5', takvim: '5,2,2,4', sezon: '2,5', film: '6' });
  assert.equal(o.oku('showProgressMap')[3].etiket, 'sunucu');
  await o.diskAyni(...DILIMLER);
});

test('dizi: arada eşitleme onu da getirir, silme düşer: sunucunun değeri kalır', async () => {
  const o = dolu();
  const a = await o.sil(2, 'show');
  await o.esitle([2, 3], [1]);
  o.takvimiYenile([takvim(2, 5)], { 2: { sezon: 'sunucu' } });
  const once = o.hepsi();
  await o.dusur(a);
  assert.deepEqual(o.hepsi(), once);
  await o.diskAyni(...DILIMLER);
});

test('film: silme düşer, yalnız film dilimi döner; dizi dilimlerine dokunulmaz', async () => {
  const o = ortam();
  for (const id of [2, 4]) {
    const once = o.kur();
    const a = await o.sil(id, 'movie');
    assert.equal(a.ag.ad, 'film');
    const diziler = DIZI_DILIMLERI.map((alan) => o.store.getState()[alan]);
    await o.dusur(a);
    assert.deepEqual(o.hepsi(), once);
    DIZI_DILIMLERI.forEach((alan, i) => assert.equal(o.store.getState()[alan], diziler[i], alan));
    await o.diskAyni('watchedMovies');
  }
});

test('film: arada film silinir, film izlenir, dizi silinir; ilk silme düşer: hepsi korunur', async () => {
  const o = dolu();
  const a = await o.sil(2, 'movie');
  await o.onayla(await o.sil(3, 'movie'));
  await o.onayla(await o.sil(2, 'show'));
  await o.isaretle.markMovieAsWatched(9, { ids: { trakt: 9 } });
  await o.dusur(a);
  assert.deepEqual(o.kimlikler(), { izlenen: '1,3,4', ilerleme: '1,3,4', takvim: '1,3,4', sezon: '1,3,4', film: '9,1,2,4' });
  await o.diskAyni(...DILIMLER);
});

test('film: arada eşitleme gelir: yoksa yerine konur, varsa sunucunun kaydı kalır', async () => {
  const o = dolu();
  const a = await o.sil(2, 'movie');
  await o.esitle([1], [5, 3]);
  await o.dusur(a);
  assert.equal(o.kimlikler().film, '5,2,3');
  const b = await o.sil(2, 'movie');
  await o.esitle([1], [2, 5]);
  const once = o.oku('watchedMovies');
  await o.dusur(b);
  assert.deepEqual(o.oku('watchedMovies'), once);
  await o.diskAyni('watchedMovies');
});

test('dizi ile film aynı kimliği taşısa da karışmaz', async () => {
  const o = dolu();
  const d = await o.sil(2, 'show');
  const f = await o.sil(2, 'movie');
  await o.dusur(d);
  assert.equal(o.kimlikler().izlenen, '1,2,3,4');
  assert.equal(o.kimlikler().film, '1,3,4');
  await o.onayla(f);
  assert.equal(o.kimlikler().film, '1,3,4');
});

for (const tur of ['show', 'movie']) {
  test(`${tur}: art arda iki silme, her sonuç ve yanıt sırası`, async () => {
    const o = ortam();
    for (const sira of [[0, 1], [1, 0]]) {
      for (const tutan of [[], [0], [1], [0, 1]]) {
        const once = o.kur();
        const isler = [await o.sil(2, tur), await o.sil(2, tur)];
        const silinmis = o.hepsi();
        for (const i of sira) {
          await (tutan.includes(i) ? o.onayla(isler[i]) : o.dusur(isler[i]));
          if (i === sira[0]) assert.deepEqual(o.hepsi(), silinmis, 'öteki silme sürerken geri gelmez');
        }
        assert.deepEqual(o.hepsi(), tutan.length ? silinmis : once, JSON.stringify({ sira, tutan }));
      }
    }
  });
}

test('dizi: silme sürerken yeniden izlenir, silme düşer: yeni izleme kalır, takvim geri gelir', async () => {
  const o = dolu();
  const a = await o.sil(2, 'show');
  await o.isaretle.markEpisodeAsWatched(2, 1, 1, { ids: { trakt: 2 } }, iskelet);
  const yeni = o.hepsi();
  assert.equal(yeni.showProgressMap[2].completed, 1);
  await o.dusur(a);
  assert.deepEqual(o.oku('watchedShows'), yeni.watchedShows);
  assert.deepEqual(o.oku('showProgressMap'), yeni.showProgressMap);
  assert.equal(o.kimlikler().takvim, '1,2,3,2,4');
  assert.equal(o.kimlikler().sezon, '1,2,3,4');
  await o.diskAyni(...DIZI_DILIMLERI);
});

test('dizi: iskeletsiz yeniden izleme beklerken silme düşer: geri gelen ilerleme diske de işlenmiş yazılır', async () => {
  const o = dolu();
  o.store.setState({ showProgressMap: { 2: { aired: 2, completed: 0, seasons: [{ number: 1, episodes: [{ number: 1, completed: false }] }] } } });
  const a = await o.sil(2, 'show');
  await o.isaretle.markEpisodeAsWatched(2, 1, 1, { ids: { trakt: 2 } });
  await o.dusur(a);
  assert.equal(o.oku('showProgressMap')[2].seasons[0].episodes[0].completed, true);
  await o.diskAyni('showProgressMap');
});

test('film: silme sürerken yeniden izlenir, silme düşer: yeni izleme kalır', async () => {
  const o = dolu();
  const a = await o.sil(2, 'movie');
  await o.isaretle.markMovieAsWatched(2, { ids: { trakt: 2 } });
  const yeni = o.oku('watchedMovies');
  await o.dusur(a);
  assert.deepEqual(o.oku('watchedMovies'), yeni);
  assert.equal(yeni.find((p) => p.movie.ids.trakt === 2).plays, 1);
  await o.diskAyni('watchedMovies');
});

test('dizi: sil → yeniden izle → sil: geç hatalar en son geçerli durumu bozmaz', async () => {
  const o = ortam();
  const baslat = async () => {
    o.kur();
    const ilk = await o.sil(2, 'show');
    await o.isaretle.markEpisodeAsWatched(2, 1, 1, { ids: { trakt: 2 } }, iskelet);
    return [ilk, await o.sil(2, 'show')];
  };
  const YOK = '1,3,4';
  // İkisi de düşer: yeni izleme + ilk silmenin çıkardığı takvim.
  for (const sira of [[0, 1], [1, 0]]) {
    const isler = await baslat();
    for (const i of sira) await o.dusur(isler[i]);
    assert.equal(o.oku('showProgressMap')[2].completed, 1);
    assert.equal(o.oku('watchedShows')[0].show.ids.trakt, 2);
    assert.deepEqual([o.kimlikler().takvim, o.kimlikler().sezon], ['1,2,3,2,4', '1,2,3,4']);
    await o.diskAyni(...DIZI_DILIMLERI);
  }
  // İkinci tutar: ilkin hatası önce ya da sonra gelsin, hiçbir şey geri gelmez.
  for (const once of [true, false]) {
    const [ilk, iki] = await baslat();
    if (once) await o.dusur(ilk);
    await o.onayla(iki);
    if (!once) await o.dusur(ilk);
    assert.deepEqual(o.kimlikler(), { izlenen: YOK, ilerleme: YOK, takvim: YOK, sezon: YOK, film: '1,2,3,4' });
  }
  // İlk tutar, ikinci düşer: yalnız yeni izleme döner, ilk silmenin takvimi dönmez.
  const [ilk, iki] = await baslat();
  await o.onayla(ilk);
  await o.dusur(iki);
  assert.equal(o.oku('showProgressMap')[2].completed, 1);
  assert.equal(o.kimlikler().takvim, YOK);
});

test('izleme listesindeki dizi: takvime ne silerken ne geri alırken dokunulur', async () => {
  const o = dolu();
  o.store.setState({ watchlistShows: [dizi(2)] });
  const a = await o.sil(2, 'show');
  assert.equal(o.kimlikler().takvim, '1,2,3,2,4');
  o.takvimiYenile([takvim(4, 1)], {});
  await o.dusur(a);
  assert.deepEqual(o.kimlikler(), { izlenen: '1,2,3,4', ilerleme: '1,2,3,4', takvim: '4', sezon: '', film: '1,2,3,4' });
});

test('takvimde ve ilerlemede olmayan dizi: silme düşünce uydurma kayıt oluşmaz', async () => {
  const o = dolu();
  o.store.setState({ showProgressMap: {}, calendarShows: [takvim(1, 1)], calendarSeasonsMap: {} });
  await o.dusur(await o.sil(2, 'show'));
  assert.deepEqual(o.kimlikler(), { izlenen: '1,2,3,4', ilerleme: '', takvim: '1', sezon: '', film: '1,2,3,4' });
});

test('kuyruk boşalmadan silinmez; boşaltma düşerse liste ve ağ değişmez', async () => {
  const o = ortam();
  const once = o.kur();
  const bekle = Promise.withResolvers();
  o.kuyruk.bosalt = () => bekle.promise;
  const a = await o.sil(2, 'show');
  assert.deepEqual(o.hepsi(), once);
  bekle.reject(new Error('kuyruk'));
  await assert.rejects(a.soz, /kuyruk/);
  assert.deepEqual(o.hepsi(), once);
  assert.equal(o.istekler.length, 0);
});

test('oturum değişince geç hata yeni hesabın listelerine dokunmaz', async () => {
  const o = dolu();
  const a = await o.sil(2, 'show');
  o.load('services/auth/sessionEpoch.ts').oturumKusaginiIlerlet();
  o.store.setState({ watchedShows: [dizi(7)], showProgressMap: {}, calendarShows: [], calendarSeasonsMap: {}, watchedMovies: [] });
  const once = o.hepsi();
  a.ag.reject(new Error('HTTP 500'));
  await assert.rejects(a.soz, { code: 'ERR_CANCELED' });
  assert.deepEqual(o.hepsi(), once);
  assert.deepEqual([o.metrikler, o.hatalar], [[], []]);
});
