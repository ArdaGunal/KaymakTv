// v1.0.4 · PUAN SÖZLEŞMESİ. Bölüm puanı sunucuya dizi + sezon + bölüm ile gider, bölüm numarası gitmez;
// bütün yüzeyler tek kapıdan yazar; hata, art arda puan ve hesap değişimi doğru puanı bırakır.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { tsLoader } from '../ts-test-loader.mjs';
import { beklet, ekranOrtami, root } from './ekran-ortami.mjs';

const zustand = createRequire(import.meta.url)('zustand');
const duz = (x) => JSON.parse(JSON.stringify(x));
const DIZI = 110534; // Dark'ın trakt kimliği; eski ana sayfa kartı bunu bölüm kimliği yerine koyuyordu

/** Gerçek kancalar + gerçek mağaza + gerçek istek gövdesi; yalnız ağ sahte. */
function ortam(t, { misafir = false } = {}) {
  const paylasilan = []; const istekler = []; const uyarilar = []; const bitis = { kayitlar: {}, duraklat() {}, devam() {} };
  const ag = { yanit: async () => ({ data: { success: true } }) };
  const confirmDialog = { notify: (_b, m) => uyarilar.push(m), chooseAsync: async () => null, confirmAsync: async () => false };
  let kutuphane;
  const baglam = { useLibraryActions: () => kutuphane, useLibrary: () => ({ ...kutuphane, showProgressMap: {} }), useLibrarySelector: (f) => kutuphane.magaza(f) };
  const auth = { useAuth: () => ({ isGuest: misafir }) };
  const o = ekranOrtami(t, {
    sahte: {
      zustand,
      axios: { default: { post: (_url, { traktAccessToken, ...govde }) => { istekler.push(govde); return ag.yanit(istekler.length); }, isAxiosError: () => true } },
      '@react-native-async-storage/async-storage': { default: {} },
      './kutuphaneDiski': { kutuphaneDiskiniOku: async () => null, kutuphaneDiskineYaz: async () => {} },
      '../../utils/secureStorage': { getItemAsync: async () => 'kaymak_session_v1.x' },
      '../../features/feed/services/feedApi': { akisGorunurlugunuYenile() {} },
      './traktClient': { isKaymakSessionToken: () => true }, '../api/traktClient': { isKaymakSessionToken: () => true }, './kaymakListeler': { listeHatasiniEsle: (e) => e },
      '../store/bitisAniStore': { useBitisAniStore: Object.assign((f) => f(bitis), { getState: () => bitis }) },
      '../../locales': { default: { t: (k) => k } }, '../services/traktApi': {}, 'expo-clipboard': { setStringAsync: async (u) => { paylasilan.push(u); return true; } },
      '../../utils/confirmDialog': confirmDialog, '../utils/confirmDialog': confirmDialog,
      '../../context/LibraryContext': baglam, '../context/LibraryContext': baglam, '../../../context/LibraryContext': baglam,
      '../../context/AuthContext': auth, '../context/AuthContext': auth, '../../../context/AuthContext': auth,
    },
  });
  const magaza = o.load('store/useLibraryStore.ts').useLibraryStore;
  kutuphane = { ...o.load('services/library/mutations/ratings.ts'), ...o.load('services/library/mutations/puanYazimi.ts'), magaza };
  const oturum = o.load('services/auth/sessionEpoch.ts');
  const kanca = async (kullan) => {
    const c = {};
    await o.goster(() => { c.son = kullan(); return null; });
    return { al: () => c.son, yap: async (f) => { let r; await o.is(async () => { r = await f(c.son); }); return r; } };
  };
  const bolumSayfasi = (epTraktId, season = 1, episode = 3) => kanca(() => o.load('hooks/useEpisodeActions.ts')
    .useEpisodeActions({ showTraktId: DIZI, season, episode, epTraktId, showSlug: 'dark', showName: 'Dark' }));
  const diziSayfasi = () => kanca(() => o.load('hooks/useShowDetailHandlers.ts').useShowDetailHandlers({ traktIdNum: DIZI, t: (k) => k }));
  const dilim = { show: 'userRatingsShows', movie: 'userRatingsMovies', episode: 'userRatingsEpisodes' };
  const puan = (tur, id) => magaza.getState()[dilim[tur]].find((r) => r[tur].ids.trakt === id)?.rating ?? null;
  const http = (status, code) => async () => { throw Object.assign(new Error('x'), { response: { status, data: { success: false, code, message: 'm' } } }); };
  return { ...o, paylasilan, istekler, uyarilar, ag, kutuphane, magaza, oturum, kanca, bolumSayfasi, diziSayfasi, puan, http };
}

const konum = (season, episode) => ({ showId: DIZI, season, episode });
const ver = (k, rating) => ({ op: 'ekle', trakt: k, rating, ratedType: 'episode', niyet: 'yok' });

test('bölüm sayfası: verme, değiştirme ve silme konumla gider, bölüm numarası hiç gitmez', async (t) => {
  const e = ortam(t); const s = await e.bolumSayfasi(2392404);
  assert.equal(await s.yap((a) => a.rate(7)), true);
  assert.equal(e.puan('episode', 2392404), 7);
  await s.yap((a) => a.rate(9));
  assert.equal(await s.yap((a) => a.clearRating()), true);
  assert.equal(e.puan('episode', 2392404), null);
  assert.deepEqual(duz(e.istekler), [ver(konum(1, 3), 7), ver(konum(1, 3), 9), { op: 'sil', trakt: konum(1, 3) }]);
});

test('dizi sayfasının bölüm penceresi: aynı üç istek, aynı gövde', async (t) => {
  const e = ortam(t); const s = await e.diziSayfasi(); const b = { season: 2, episode: 5, traktId: 2500001 };
  assert.equal(await s.yap((a) => a.handleRateEpisode(b, 6)), true);
  assert.equal(e.puan('episode', 2500001), 6);
  await s.yap((a) => a.handleRateEpisode(b, 8));
  assert.equal(await s.yap((a) => a.handleRemoveEpisodeRating(b)), true);
  assert.deepEqual(duz(e.istekler), [ver(konum(2, 5), 6), ver(konum(2, 5), 8), { op: 'sil', trakt: konum(2, 5) }]);
});

test('sezon 0 (özel bölümler) iki ekrandan da yazılır ve silinir', async (t) => {
  const e = ortam(t); const b = await e.bolumSayfasi(77, 0, 1); const d = await e.diziSayfasi();
  await b.yap((a) => a.rate(5)); await b.yap((a) => a.clearRating());
  await d.yap((a) => a.handleRateEpisode({ season: 0, episode: 2, traktId: 78 }, 4));
  await d.yap((a) => a.handleRemoveEpisodeRating({ season: 0, episode: 2, traktId: 78 }));
  assert.deepEqual(duz(e.istekler), [ver(konum(0, 1), 5), { op: 'sil', trakt: konum(0, 1) }, ver(konum(0, 2), 4), { op: 'sil', trakt: konum(0, 2) }]);
  assert.deepEqual(e.uyarilar, []);
});

test('kimlik ya da konum bilinmiyorsa yazma da silme de yapılmaz, kullanıcıya söylenir', async (t) => {
  const e = ortam(t); const b = await e.bolumSayfasi(0); const d = await e.diziSayfasi();
  assert.equal(await b.yap((a) => a.rate(7)), false); assert.equal(await b.yap((a) => a.clearRating()), false);
  await d.yap((a) => a.handleRateEpisode({ season: 1, episode: 1 }, 7)); await d.yap((a) => a.handleRemoveEpisodeRating({ season: 1, episode: 1 }));
  await d.yap((a) => a.handleRateEpisode({ episode: 1, traktId: 5 }, 7));
  assert.deepEqual(e.istekler, []); assert.equal(e.magaza.getState().userRatingsEpisodes.length, 0);
  assert.deepEqual(e.uyarilar, ['episodeRatingSaveError', 'episodeRatingRemoveError', 'episodeRatingSaveError', 'episodeRatingRemoveError', 'episodeRatingSaveError']);
});

test('dizi kimlikli adres: kimlik yüklenen bölümden gelir, aynı dizinin iki bölümü ayrı puan taşır', async (t) => {
  const e = ortam(t);
  const { bolumKimligi, generateEpisodeSlug, parseEpisodeSlug } = e.load('utils/slugHelper.ts');
  for (const son of [DIZI, 0]) { // eski kart ve paylaşım bağlantısı · yeni kart
    const adres = parseEpisodeSlug(generateEpisodeSlug(DIZI, 'dark', 'Dark', 1, 1, son));
    assert.deepEqual([adres.showTraktId, adres.showSlug, adres.season, adres.episode], [DIZI, 'dark', 1, 1], 'adres açılmaya devam eder');
    assert.equal(bolumKimligi({ ids: { trakt: 501 } }, adres.epTraktId, DIZI), 501);
    assert.equal(bolumKimligi({ ids: {} }, adres.epTraktId, DIZI), 0, 'dizi kimliği bölüm yerine kullanılmaz');
    assert.equal(bolumKimligi(null, adres.epTraktId, DIZI), 0);
  }
  assert.equal(bolumKimligi(null, 501, DIZI), 0, 'bölüm yüklenmeden puan yok');
  assert.equal(bolumKimligi({}, 501, DIZI), 501, 'doğru adres korunur');
  await (await e.bolumSayfasi(501, 1, 1)).yap((a) => a.rate(4)); await (await e.bolumSayfasi(502, 1, 2)).yap((a) => a.rate(9));
  assert.deepEqual([e.puan('episode', 501), e.puan('episode', 502), e.puan('episode', DIZI)], [4, 9, null]);
  await (await e.bolumSayfasi(501, 1, 1)).yap((a) => a.clearRating());
  assert.deepEqual([e.puan('episode', 501), e.puan('episode', 502)], [null, 9]);
});

test('sunucu hatasında (409, 502, ağ) önceki puan geri gelir; ilk puansa kalkar; silme de geri alınır', async (t) => {
  const e = ortam(t); const s = await e.bolumSayfasi(501);
  await s.yap((a) => a.rate(6)); const calisan = e.ag.yanit;
  for (const hata of [e.http(409, 'katalogda_yok'), e.http(502), async () => { throw new Error('Network Error'); }]) {
    e.ag.yanit = hata;
    assert.equal(await s.yap((a) => a.rate(10)), false); assert.equal(e.puan('episode', 501), 6);
    assert.equal(await s.yap((a) => a.clearRating()), false); assert.equal(e.puan('episode', 501), 6);
    const ilk = await e.bolumSayfasi(777);
    await ilk.yap((a) => a.rate(3)); assert.equal(e.puan('episode', 777), null);
  }
  assert.equal(e.uyarilar.length, 9);
  e.ag.yanit = calisan; await s.yap((a) => a.rate(8)); assert.equal(e.puan('episode', 501), 8, 'hatadan sonra yeniden yazılabilir');
});

test('art arda iki puan: istekler sırayla gider, eskinin hatası yeniyi geri almaz ve uyarı çıkarmaz', async (t) => {
  const e = ortam(t); const s = await e.bolumSayfasi(501); await s.yap((a) => a.rate(2));
  const ilk = beklet(); e.ag.yanit = (n) => (n === 2 ? ilk.soz : Promise.resolve({ data: { success: true } }));
  await e.is(async () => {
    const a = s.al().rate(5); const b = s.al().rate(9);
    await new Promise((r) => setImmediate(r));
    assert.equal(e.istekler.length, 2, 'ikinci istek birincinin bitmesini bekler');
    assert.equal(e.puan('episode', 501), 9, 'ekran hemen son puanı gösterir');
    ilk.dus(new Error('ağ')); await Promise.all([a, b]);
  });
  assert.equal(e.puan('episode', 501), 9); assert.deepEqual(e.uyarilar, []);
  assert.equal(e.istekler.at(-1).rating, 9, 'sunucuya son varan son puandır');
});

test('art arda iki puan: son yazım düşerse sunucunun kabul ettiği son puana dönülür', async (t) => {
  for (const [ilkOlur, beklenen] of [[true, 5], [false, 2]]) {
    const e = ortam(t); const s = await e.bolumSayfasi(501); await s.yap((a) => a.rate(2));
    e.ag.yanit = async (n) => { if (n === 2 && ilkOlur) return { data: { success: true } }; throw new Error('ağ'); };
    await e.is(async () => { await Promise.all([s.al().rate(5), s.al().rate(9)]); });
    assert.equal(e.puan('episode', 501), beklenen); assert.equal(e.uyarilar.length, 1);
  }
});

test('yazım yoldayken çıkış ya da hesap değişimi: sonuç ekrana yazılmaz, sıradaki puan yeni hesaba gitmez', async (t) => {
  const e = ortam(t); const s = await e.bolumSayfasi(501); const ilk = beklet(); e.ag.yanit = () => ilk.soz;
  await e.is(async () => {
    const a = s.al().rate(5); const b = s.al().rate(9);
    await new Promise((r) => setImmediate(r));
    e.oturum.oturumKusaginiIlerlet(); e.magaza.setState({ userRatingsEpisodes: [{ rating: 1, episode: { ids: { trakt: 501 } } }] });
    ilk.dus(new Error('ağ'));
    assert.deepEqual(await Promise.all([a, b]), [false, false]);
  });
  assert.equal(e.istekler.length, 1); assert.equal(e.puan('episode', 501), 1, 'yeni hesabın puanı'); assert.deepEqual(e.uyarilar, []);
});

test('dizi ve film puanı aynı kapıdan geçer; misafirde istek yok', async (t) => {
  const e = ortam(t); const d = await e.diziSayfasi(); const p = await e.kanca(() => e.load('hooks/usePuanYaz.ts').usePuanYaz());
  await d.yap((a) => a.handleRate(8)); await d.yap((a) => a.handleRemoveRating());
  await p.yap((yaz) => yaz({ tur: 'movie', id: 12 }, 6)); assert.equal(e.puan('movie', 12), 6); await p.yap((yaz) => yaz({ tur: 'movie', id: 12 }, null));
  assert.deepEqual(duz(e.istekler), [
    { op: 'ekle', trakt: { showId: DIZI }, rating: 8, ratedType: 'show', niyet: 'tekil' }, { op: 'sil', trakt: { showId: DIZI } },
    { op: 'ekle', trakt: { movieId: 12 }, rating: 6, ratedType: 'movie', niyet: 'tekil' }, { op: 'sil', trakt: { movieId: 12 } }]);
  const m = ortam(t, { misafir: true });
  await (await m.bolumSayfasi(501)).yap((a) => a.rate(7)); await (await m.diziSayfasi()).yap((a) => a.handleRate(7));
  assert.deepEqual(m.istekler, []); assert.equal(m.puan('episode', 501), null); assert.deepEqual(m.uyarilar, ['guestRestrictedMessage', 'guestRestrictedMessage']);
});

test('«Bitirdin» paneli: puan sunucuyu beklemeden görünür, hatada geri alınır', async (t) => {
  for (const tur of ['show', 'movie']) {
    const e = ortam(t); const b = await e.kanca(() => e.load('hooks/useBitisAni.ts').useBitisAni(tur, 33, 'Dark'));
    const yol = beklet(); e.ag.yanit = () => yol.soz; let is;
    await e.is(async () => { is = b.al().puanVer(8); await new Promise((r) => setImmediate(r)); });
    assert.equal(b.al().puan, 8, tur); await e.is(async () => { yol.coz({ data: { success: true } }); await is; });
    assert.equal(b.al().puan, 8);
    e.ag.yanit = e.http(502); await b.yap((a) => a.puanVer(3));
    assert.equal(b.al().puan, 8); assert.deepEqual(e.uyarilar, ['ratingSaveError']); assert.equal(b.al().puanAcik, false);
  }
});

test('akıştaki kendi puan kartı: kart ve kütüphane birlikte değişir, hatada birlikte döner', async (t) => {
  const e = ortam(t); const yamalar = []; let silindi = 0;
  const kart = { activityType: 'rated', rating: 4, showId: 33, mediaType: 'show' };
  const patch = (p) => yamalar.push(p.rating); const kaldirildi = () => { silindi++; }; const eylemler = { isOwnActivity: true, patch };
  const k = await e.kanca(() => e.load('features/feed/hooks/useOwnRatingEdit.ts').useOwnRatingEdit(kart, eylemler, kaldirildi));
  await k.yap((a) => a.ratingEditor.onRate(9)); assert.deepEqual([e.puan('show', 33), yamalar], [9, [9]]);
  e.magaza.setState({ userRatingsShows: [] }); e.ag.yanit = e.http(502); // kitaplık henüz yüklenmemiş: kartın gösterdiğine dönülür
  await k.yap((a) => a.ratingEditor.onRate(2)); assert.deepEqual([e.puan('show', 33), yamalar.at(-1)], [4, 4]);
  await k.yap((a) => a.ratingEditor.onRemoveRating()); assert.deepEqual([e.puan('show', 33), silindi], [4, 0]);
  assert.deepEqual(e.uyarilar, ['detailRatingError', 'detailRatingRemoveError']);
});

test('puan kartını kaldırma: kişi başka ekrana geçtiyse o ekran kapanmaz, kart arkada tazelenir', async (t) => {
  const e = ortam(t); const olan = []; let odak = null; const kart = { id: 'k1', activityType: 'rated', rating: 4, showId: 33, mediaType: 'show' };
  // Gerçek gezinme gibi: sayfa öndeyken etki kurulur, başka sayfa açılınca temizlenir.
  e.router.useFocusEffect = (f) => { odak ??= f(); };
  const ac = () => e.kanca(() => e.load('features/feed/hooks/useOwnRatingEdit.ts')
    .useOwnRatingEdit(kart, { isOwnActivity: true, patch() {} }, () => olan.push('kapat'), () => olan.push('tazele')));
  let k = await ac(); await k.yap((a) => a.ratingEditor.onRemoveRating()); assert.deepEqual(olan, ['kapat'], 'sayfa öndeyse çıkılır');
  odak = null; olan.length = 0; k = await ac();
  const yol = beklet(); e.ag.yanit = () => yol.soz; let is;
  await e.is(async () => { is = k.al().ratingEditor.onRemoveRating(); await new Promise((r) => setImmediate(r)); });
  odak?.(); await e.is(async () => { yol.coz({ data: { success: true } }); await is; });
  assert.deepEqual(olan, ['tazele']);
});

test('dizi sayfası: geç biten puan yalnız kendi bölümünün penceresini kapatır', async (t) => {
  for (const eylem of ['onRateEpisode', 'onRemoveEpisodeRating']) {
    const bos = () => ({}); const isler = [];
    const is = () => { const b = beklet(); isler.push(b); return b.soz; };
    const magaza = { showProgressMap: {}, userRatingsEpisodes: [101, 102].map((n) => ({ rating: 4, episode: { ids: { trakt: n } } })) };
    const e = ekranOrtami(t, { params: { id: '33-dark' }, gercek: ['DetayKaydirma', 'ParcaDurumu'], sahte: {
      '../../components/detail/DetayKaydirma': { default: ({ children }) => children },
      '../../components/SectionErrorBoundary': { default: ({ children }) => children },
      '../../hooks/useShowDetail': { useShowDetail: () => ({ mediaData: { summary: { ids: { trakt: 33, slug: 'dark' }, title: 'Dark' }, cast: [], related: [] }, computedSeasons: [], isLoading: false,
        parcalar: { sezonlar: 'tamam', kadro: 'tamam', benzerler: 'tamam' } }) },
      '../../hooks/useShowDetailHandlers': { useShowDetailHandlers: () => ({ handleRateEpisode: is, handleRemoveEpisodeRating: is }) },
      '../../hooks/useMediaReviews': { useMediaReviews: bos }, '../../hooks/useShowTmdbGorselleri': { useShowTmdbGorselleri: bos },
      '../../context/LibraryContext': { useLibrarySelector: (f) => f(magaza), useLibraryActions: bos },
      '../../utils/eylemHatasi': {}, '../../utils/ilkTakip': {}, '../../hooks/useAppBack': { useAppBack: () => () => {} },
      '../../hooks/useScrollToComment': { useScrollToComment: bos }, '../../hooks/useDetailLayout': { useDetailLayout: () => ({ isDesktopWeb: false }) },
      '../../hooks/useTmdbBasliklari': { useTmdbBasliklari: (x) => x }, '../../utils/gorunenBaslik': { gorunenBaslik: () => 'Dark' },
    } });
    e.router.Stack = { Screen: () => null };
    await e.goster(e.load('app/show/[id].tsx').default, {});
    const sec = (n) => e.is(() => e.son.SeasonsListMobile.onSelectEpisode({ number: n, title: 'B' + n, ids: { trakt: 100 + n } }, 1));
    const p = () => e.son.ShowDetailOverlays;
    await sec(1); await e.is(() => p().onOpenEpisodeRating()); await e.is(() => { void p()[eylem](8); });
    await e.is(() => { p().onCloseEpisodeRating(); p().onCloseEpisodeOptions(); }); // beklemeden başka bölüme geçti
    await sec(2); await e.is(() => p().onOpenEpisodeRating());
    await e.is(() => isler[0].coz(true)); await e.otur();
    assert.deepEqual([p().selectedEpisode?.episode, p().episodeRatingVisible], [2, true], eylem + ': B penceresi açık kalır');
    await e.is(() => { void p()[eylem](8); }); await e.is(() => isler[1].coz(true)); await e.otur();
    assert.deepEqual([p().selectedEpisode, p().episodeRatingVisible], [null, false], eylem + ': kendi penceresi kapanır');
  }
});

test('paylaşım: kart adresi, eski dizi kimlikli adres ve doğru adres aynı bağlantıyı verir; sunucunun kabul ettiği biçimdedir', async (t) => {
  const e = ortam(t);
  const { bolumKimligi, parseEpisodeSlug } = e.load('utils/slugHelper.ts');
  const { paylasimUrlAyristir } = tsLoader(root, {}, { URL })('utils/paylasimUrl.ts');
  // Sayfanın yaptığı: adres çözülür, kimlik yüklenen bölümden gelir.
  const paylas = async (adres, bolum, showName = 'Dark') => {
    const a = parseEpisodeSlug(adres);
    const s = await e.kanca(() => e.load('hooks/useEpisodeActions.ts').useEpisodeActions({ showTraktId: a.showTraktId, showSlug: a.showSlug,
      season: a.season, episode: a.episode, epTraktId: bolumKimligi(bolum, a.epTraktId, a.showTraktId), slug: adres, showName }));
    await s.yap((x) => x.share()); return e.paylasilan.at(-1);
  };
  const bolum = { ids: { trakt: 501 } };
  for (const son of [0, DIZI, 501]) assert.equal(await paylas(`${DIZI}-dark-s1e2-${son}`, bolum), `https://kaymaktv.com/episode/${DIZI}-dark-s1e2-501`, String(son));
  assert.equal(await paylas(`${DIZI}-dark-s0e1-0`, { ids: { trakt: 77 } }), `https://kaymaktv.com/episode/${DIZI}-dark-s0e1-77`);
  assert.equal(await paylas(`${DIZI}--s1e2-0`, bolum, '進撃の巨人'), `https://kaymaktv.com/episode/${DIZI}--s1e2-501`, 'latin olmayan ad');
  for (const u of e.paylasilan) assert.equal(paylasimUrlAyristir(u)?.tur, 'episode', u);
  assert.equal(e.paylasilan.length, 5); assert.deepEqual(e.uyarilar, []);
  await paylas(`${DIZI}-dark-s1e2-0`, null);
  assert.equal(e.paylasilan.length, 5, 'kimlik yokken bağlantı kurulmaz'); assert.deepEqual(e.uyarilar, ['paylasilamadi']);
  assert.match(fs.readFileSync(path.join(root, 'app/episode/[id].tsx'), 'utf8'), /useEpisodeActions\(\{[\s\S]*?\s showSlug,\r?\n/);
});

test('kaynak: ham bölüm numarasıyla istek yok, puan yazımı tek kapıda, kart adrese dizi kimliği koymaz', () => {
  const dosyalar = (d) => fs.readdirSync(path.join(root, d), { withFileTypes: true }).flatMap((f) => (f.isDirectory()
    ? dosyalar(`${d}/${f.name}`) : /\.tsx?$/.test(f.name) ? [`${d}/${f.name}`] : []));
  const oku = (y) => fs.readFileSync(path.join(root, y), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  const kapilar = ['services/api/library.ts', 'services/library/mutations/ratings.ts', 'services/library/mutations/puanYazimi.ts'];
  for (const y of ['app', 'components', 'hooks', 'services', 'features', 'store', 'utils', 'context'].flatMap(dosyalar)) {
    const k = oku(y);
    assert.doesNotMatch(k, /\bepisodeId\b|EpisodeById/, y);
    if (!kapilar.includes(y)) assert.doesNotMatch(k, /\b(un)?rate(Media|EpisodeMedia|Show|Movie|Episode)\b\s*[(,]|\b(set|remove)LocalRating\b/, y);
  }
  for (const y of ['components/EpisodeCardMobile.tsx', 'components/EpisodeCard.web.tsx']) {
    assert.match(oku(y), /generateEpisodeSlug\(\s*showTraktId,\s*data\?\.slug,\s*data\?\.showName,\s*data\?\.season \?\? 1,\s*data\?\.episode \?\? 1,\s*0\s*\)/, y);
  }
  assert.match(oku('app/episode/[id].tsx'), /const epTraktId = bolumKimligi\(episodeData, /);
});
