import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { bekleyenYanit, miniReact } from '../mini-react.mjs';
import { BASKASI, SAHIP, agYok, belge, dunya, dur } from './kuyruk-dunyasi.mjs';
import { tamYanit } from './kutuphane-yaniti.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const { create } = createRequire(import.meta.url)('zustand');
const ID = 17;
const ONEK = '@kaymak_isaret_takip_v1:';
const MEDYA = { ids: { trakt: ID, tmdb: 73 }, title: 'Yapım' };
const ISKELET = [0, 1].map((number) => ({
  number, episodes: [1, 2].map((number) => ({ number, first_aired: '2020-01-01T00:00:00Z' })),
}));

/** `traktSil`: verilirse hesap Trakt'a bağlıdır ve Trakt silmesi bu işlevdir. */
function ortam(d = dunya(root), traktSil) {
  const sunucu = new Set();
  const istek = [];
  let eklemeKapisi, silmeKapisi;
  const basarili = { success: true };
  const sil = async () => {
    istek.push(['geçmiş sil', d.sahip]);
    await silmeKapisi;
    return basarili;
  };
  const R = miniReact();
  const s = d.surec(traktSil ? 'trakt-erisimi' : belge(d.sahip), {
    zustand: { create },
    '../../locales': { default: { t: (k) => k } },
    '../../locales/index': { default: { language: 'tr' } },
    '../../utils/confirmDialog': { notify: () => assert.fail('kullanıcı uyarısı') },
    '../../../utils/metrics': { recordMutationResult() {} },
    '../../utils/errorLog': { logError() {} },
    '../watchlistKotasi': { watchlistEklemeKotasiniDogrula() {} },
    '../../traktApi': { removeFromHistoryTrakt: traktSil },
    '../../api/library': {
      traktKonumu: (id, tur) => `${tur}:${id}`, kaymakKullanicisiMi: async () => !traktSil,
      getShowProgress: async () => null,
      unwatchEpisode: sil, unwatchSeason: sil, unwatchMovie: sil, unwatchShow: sil,
      addToWatchlist: async (k) => {
        istek.push(['takip ekle', d.sahip, k]);
        await eklemeKapisi;
        sunucu.add(k);
        return basarili;
      },
      removeFromWatchlist: async (k) => {
        istek.push(['takip sil', d.sahip, k]);
        sunucu.delete(k);
        return basarili;
      },
    },
    'react-native': { Platform: { OS: 'web' } }, 'expo-image': {},
    react: R, 'react-i18next': { useTranslation: () => ({ t: (k) => k }) },
    '../utils/confirmDialog': { confirmAsync: () => assert.fail('bekleyen iş uyarısı') },
  }, ['../utils', '../../../store/useLibraryStore']);
  const depo = s.load('store/useLibraryStore.ts').useLibraryStore;
  const notlar = (sahip = d.sahip) => JSON.parse(d.disk.get(ONEK + sahip) ?? '{"notlar":[]}').notlar;
  d.okuma = () => {
    const durum = depo.getState();
    return tamYanit({
      diziler: durum.watchedShows.map(({ show }) => ({
        traktId: show.ids.trakt, title: show.title, tmdbId: show.ids.tmdb, ilerleme: durum.showProgressMap[show.ids.trakt],
      })),
      filmler: durum.watchedMovies.map(({ movie, plays }) => ({
        traktId: movie.ids.trakt, title: movie.title, tmdbId: movie.ids.tmdb, plays,
      })),
    });
  };
  const m = { ...s.load('services/library/mutations/progress.ts'), ...s.load('services/library/mutations/collections.ts') };
  const takip = (tur = 'show', cikar = false) => m.toggleWatchlistStatus(ID, tur, cikar, MEDYA);
  const episode = (sezon = 1, bolum = 1) => m.markEpisodeAsWatched(ID, sezon, bolum, MEDYA, ISKELET);
  const kaldir = (sezon = 1, bolum = 1) => m.unwatchEpisode(ID, sezon, bolum);
  const takipte = (tur = 'show') => depo.getState()[tur === 'show' ? 'watchlistShows' : 'watchlistMovies']
    .some((k) => k[tur]?.ids.trakt === ID);
  return {
    d, s, m, R, depo, istek, sunucu, notlar, takip, episode, kaldir, takipte,
    ac: async () => { await s.ac(); await s.gizli.startHiddenOutbox(s.token); await dur(); },
    eklemeyiBeklet: (soz) => { eklemeKapisi = soz; },
    silmeyiBeklet: (soz) => { silmeKapisi = soz; },
  };
}

for (const [ad, tur, isaretle, kaldir] of [
  ['bölüm', 'show', (o) => o.episode(), (o) => o.kaldir()],
  ['sezon', 'show', (o) => o.m.markSeasonAsWatched(ID, 1, MEDYA, ISKELET), (o) => o.m.unwatchSeason(ID, 1)],
  ['plan', 'show', (o) => o.m.planiIsaretle(ID, [{ sezon: 1, bolumler: [1, 2] }], MEDYA, ISKELET),
    (o) => o.m.deleteMediaFromHistory(ID, 'show')],
  ['film', 'movie', (o) => o.m.markMovieAsWatched(ID, MEDYA), (o) => o.m.deleteMediaFromHistory(ID, 'movie')],
]) {
  test(`${ad}: işaretleme projeksiyonu takipten düşürür, son izleme kaldırılınca geri gelir`, async () => {
    const o = ortam();
    await o.ac(); await o.takip(tur);
    await isaretle(o); await dur();
    assert.equal(o.takipte(tur), false);
    assert.deepEqual(o.notlar(), [`${tur}:${ID}`]);
    await kaldir(o); await dur();
    assert.equal(o.takipte(tur), true);
    assert.deepEqual(o.notlar(), []);
    const kayit = o.depo.getState()[tur === 'show' ? 'watchlistShows' : 'watchlistMovies'][0][tur];
    assert.equal(kayit.ids.tmdb, MEDYA.ids.tmdb, 'geri ekleme silmeden önceki katalog verisini taşır');
  });
}

test('sezon 0 dahil iki izleme: sonuncu kalkana kadar takip gelmez', async () => {
  const o = ortam(); await o.ac(); await o.takip();
  await o.episode(0); await dur(); await o.episode(1); await dur();
  await o.kaldir(1); await dur();
  assert.equal(o.takipte(), false);
  assert.deepEqual(o.notlar(), [`show:${ID}`]);
  await o.kaldir(0); await dur();
  assert.equal(o.takipte(), true);
});

for (const neden of ['hiç takip edilmedi', 'elle çıkarıldı', 'İzlemeyi Bırak', 'ilerleme bilinmiyor']) {
  test(`${neden}: silme geri takip eklemesi üretmez`, async () => {
    const o = ortam(); await o.ac();
    if (neden !== 'hiç takip edilmedi') await o.takip();
    await o.episode(); await dur();
    if (neden === 'elle çıkarıldı') await o.takip('show', true);
    if (neden === 'İzlemeyi Bırak') {
      await o.m.toggleHiddenFromProgress(ID, 'show', false);
      await o.m.toggleHiddenFromProgress(ID, 'show', true);
    }
    if (neden === 'ilerleme bilinmiyor') {
      await o.s.kuyruk.flushWatchedOutbox();
      o.depo.getState().setShowProgressMap({});
    }
    const adet = o.istek.length;
    await o.kaldir(); await dur();
    assert.deepEqual(o.istek.slice(adet), [['geçmiş sil', SAHIP]]);
    assert.equal(o.takipte(), false);
  });
}

test('geri eklemenin düşmesi kaldırmayı bozmaz, not yeniden deneme için durur', async () => {
  const o = ortam(); await o.ac(); await o.takip(); await o.episode(); await dur();
  const ag = bekleyenYanit();
  o.eklemeyiBeklet(ag.soz);
  await o.kaldir(); await dur();
  assert.equal(o.istek.at(-1)[0], 'takip ekle');
  ag.reddet(agYok()); await dur();
  assert.equal(o.takipte(), false);
  assert.deepEqual(o.notlar(), [`show:${ID}`]);
  assert.deepEqual(o.s.uyari, ['takipNotu.geriGetir']);
});

test('başarısız geçmiş silmesi takip eklemez ve notu korur', async () => {
  const o = ortam(); await o.ac(); await o.takip(); await o.episode(); await dur();
  const ag = bekleyenYanit();
  o.silmeyiBeklet(ag.soz);
  const silme = assert.rejects(o.kaldir(), /Network Error/);
  await dur(); ag.reddet(agYok());
  await silme; await dur();
  assert.equal(o.istek.at(-1)[0], 'geçmiş sil');
  assert.deepEqual(o.notlar(), [`show:${ID}`]);
});

for (const [tur, isaretle] of [['show', (o) => o.episode()], ['movie', (o) => o.m.markMovieAsWatched(ID, MEDYA)]]) {
  for (const duser of [true, false]) {
    test(`Geçmişten Sil (${tur}): Trakt silmesi ${duser ? 'düşerse takip geri gelmez, not durur' : 'başarılıysa takip geri gelir'}`, async () => {
      let traktSilme = 0;
      const o = ortam(undefined, async () => { traktSilme++; if (duser) throw agYok(); });
      await o.ac(); await o.takip(tur);
      await isaretle(o); await dur();
      assert.deepEqual(o.notlar(), [`${tur}:${ID}`]);
      await o.m.deleteMediaFromHistory(ID, tur); await dur();
      assert.equal(traktSilme, 1);
      assert.equal(o.takipte(tur), !duser);
      assert.equal(o.istek.at(-1)[0], duser ? 'geçmiş sil' : 'takip ekle');
      assert.deepEqual(o.notlar(), duser ? [`${tur}:${ID}`] : []);
    });
  }
}

test('tam geçmiş silinirken yeniden işaret gelen yapım takip listesine eklenmez', async () => {
  const o = ortam(); await o.ac(); await o.takip(); await o.episode(); await dur();
  const ag = bekleyenYanit();
  o.silmeyiBeklet(ag.soz);
  const silme = o.m.deleteMediaFromHistory(ID, 'show');
  await dur();
  await o.episode(); await dur();
  ag.coz(); await silme; await dur();
  assert.equal(o.istek.at(-1)[0], 'geçmiş sil');
  assert.deepEqual(o.notlar(), [`show:${ID}`]);
});

test('bozuk kayıt takip notu sayılmaz; sırada bekleyen eski kuşak yazmaz', async () => {
  const o = ortam(); await o.ac(); await o.episode(); await dur();
  o.d.disk.set(ONEK + SAHIP, '{"surum":1,"notlar":["show:17","geçersiz"]}');
  await o.kaldir(); await dur();
  assert.equal(o.takipte(), false);
  const kapi = bekleyenYanit();
  const kilit = o.s.kusak.oturumDiskIsi(() => kapi.soz);
  const { takipNotunuYaz } = o.s.load('services/library/takipNotu.ts');
  const yazim = takipNotunuYaz(SAHIP, 'movie:17', true);
  o.s.kusak.oturumKusaginiIlerlet();
  kapi.coz(); await kilit;
  assert.equal(await yazim, false);
  assert.equal(o.d.disk.get(ONEK + SAHIP), '{"surum":1,"notlar":["show:17","geçersiz"]}');
});

test('kuyruk diske kabul edilmezse takip notu yazılmaz', async () => {
  const o = ortam(); await o.ac(); await o.takip();
  o.d.diskYaz = (k) => { if (k.startsWith('kaymak-watched-outbox-v1:')) throw new Error('disk dolu'); };
  await assert.rejects(o.episode(), /disk dolu/);
  assert.equal(o.takipte(), true);
  assert.deepEqual(o.notlar(), []);
});

test('not diske yazılamazsa işaretleme ve kuyruk başarılı kalır', async () => {
  const o = ortam(); await o.ac(); await o.takip();
  o.d.diskYaz = (k) => { if (k.startsWith(ONEK)) throw new Error('disk dolu'); };
  await o.episode(); await dur();
  assert.deepEqual(o.s.uyari, ['takipNotu.yaz']);
  assert.equal(o.d.say('/library/watched'), 1);
  assert.deepEqual(o.notlar(), []);
});

test('yeniden açılışta not okunur; çıkış ve bekleyen işsiz başka hesap girişi izi siler', async () => {
  const o = ortam(); await o.ac(); await o.takip('movie');
  await o.m.markMovieAsWatched(ID, MEDYA); await dur();
  const ikinci = ortam(o.d); await ikinci.ac();
  ikinci.depo.getState().setWatchedMovies([{ movie: MEDYA }]);
  await ikinci.m.deleteMediaFromHistory(ID, 'movie'); await dur();
  assert.equal(ikinci.takipte('movie'), true);
  await ikinci.m.markMovieAsWatched(ID, MEDYA); await dur();
  const { useBaskaHesapOnayi } = ikinci.s.load('hooks/useBekleyenIsOnayi.ts');
  const onay = ikinci.R.baglan(useBaskaHesapOnayi)();
  assert.equal(await onay(BASKASI), true);
  assert.equal(o.d.disk.has(ONEK + SAHIP), false);
  o.d.disk.set(ONEK + BASKASI, '{"surum":1,"notlar":["movie:17"]}');
  ikinci.s.kusak.oturumKusaginiIlerlet();
  await ikinci.s.load('services/auth/cikisTemizligi.ts').cihazAnahtarlariniSil();
  assert.equal(o.d.disk.has(ONEK + BASKASI), false);
});

test('geri ekleme yoldayken GERİ AL: geç takip sunucudan tekrar silinir, not durur', async () => {
  const o = ortam(); await o.ac(); await o.takip(); await o.episode(); await dur();
  const ag = bekleyenYanit();
  o.eklemeyiBeklet(ag.soz);
  await o.kaldir(); await dur();
  assert.equal(o.istek.at(-1)[0], 'takip ekle');
  await o.episode(); await dur();
  ag.coz(); await dur();
  assert.equal(o.istek.at(-1)[0], 'takip sil');
  assert.equal(o.sunucu.has(`show:${ID}`), false);
  assert.equal(o.takipte(), false);
  assert.deepEqual(o.notlar(), [`show:${ID}`]);
});

test('geri ekleme yoldayken hesap değişirse telafi isteği ve not yazımı yeni hesaba gitmez', async () => {
  const o = ortam(); await o.ac(); await o.takip(); await o.episode(); await dur();
  const ag = bekleyenYanit();
  o.eklemeyiBeklet(ag.soz);
  await o.kaldir(); await dur();
  o.s.kusak.oturumKusaginiIlerlet();
  o.d.sahip = BASKASI;
  await o.s.ac(belge(BASKASI));
  ag.coz(); await dur();
  assert.equal(o.d.disk.has(ONEK + BASKASI), false);
  assert.deepEqual(o.notlar(SAHIP), [`show:${ID}`]);
  assert.equal(o.istek.some(([, sahip]) => sahip === BASKASI), false);
});
