// v1.0.4 öz-denetim düzeltmeleri (docs/design/v104-ui/OZ_DENETIM.md): A1, A3, A4, A5, A6 ve küçük bulgular.
// Her A testi, düzeltme geri alınınca kırmızı olur.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { beklet, ekranOrtami, root } from './ekran-ortami.mjs';
import { tsLoader } from '../ts-test-loader.mjs';

const oku = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const oturumKorumasiniAl = () => Object.assign(() => true, { dogrula() {} });
const sessionEpoch = { oturumKusagi: () => 0, onOturumKusagiDegisti: () => () => {}, oturumKorumasiniAl };

// ── A1 ────────────────────────────────────────────────────────────────────
function agEkrani(t, { misafir = false, params }) {
  const istekler = []; let nesil = 0;
  const cevap = { kimlik: async (ad) => ({ profile: { userId: 'id-' + ad } }) };
  const graf = async (hedef) => {
    istekler.push(hedef ?? 'BEN');
    const kim = hedef ?? 'BENIM';
    return { gizli: false, followers: [{ userId: 'f', username: kim + '-takipcisi' }], following: [{ userId: 'g', username: kim + '-takibi' }] };
  };
  const o = ekranOrtami(t, {
    params, gercek: ['ProfilBosNotu'],
    sahte: {
      '../services/api/kaymakSocial': { fetchKaymakGraph: graf, fetchKaymakProfile: (ad) => cevap.kimlik(ad) },
      '../../../../services/api/kaymakSocial': { fetchKaymakGraph: graf, fetchKaymakProfile: (ad) => cevap.kimlik(ad) },
      '../context/AuthContext': { useAuth: () => ({ accessToken: 'A', isGuest: misafir }) },
      '../store/followStore': { takipMutasyonNesli: () => nesil, useFollowStore: (f) => f({ isFetched: true, fetchFollowGraph() {} }) },
      '../../../../hooks/useAppBack': { useAppBack: () => () => {} },
      '../../../../features/feed/hooks/useMyUserId': { useMyUserId: () => 'ben' },
      '../../../../features/publicProfile/hooks/useMisafirProfil': { useMisafirProfil: () => ({ misafir }) },
      '../../../../features/publicProfile/components/NetworkUserCard': { default: ({ user }) => user.username },
    },
  });
  const Ekran = o.load('app/(protected)/user/[slug]/network.tsx').default;
  return { ...o, istekler, cevap, ciz: async () => { await o.goster(Ekran, { k: Math.random() }); await o.otur(); }, takipDegisti: () => { nesil++; } };
}

test('A1: başkasının ağı açılırken kendi ağım hiç istenmez, sekme geçişi aynı yanıtı kullanır', async (t) => {
  const e = agEkrani(t, { params: { slug: 'ayse', type: 'followers' } });
  await e.ciz();
  assert.deepEqual(e.istekler, ['id-ayse']);
  assert.match(e.metin(), /id-ayse-takipcisi/);
  await e.bas('profileFollowing'); await e.otur();
  assert.match(e.metin(), /id-ayse-takibi/);
  assert.equal(e.istekler.length, 1, 'Sekme geçişi yeni istek atmaz');
  e.takipDegisti(); await e.bas('profileFollowers'); await e.otur();
  assert.equal(e.istekler.length, 2, 'Arada takip değiştiyse liste tazelenir');
});

test('A1: kimlik okunamazsa benim takipçilerim onun adıyla görünmez; hata ve tekrar dene çıkar', async (t) => {
  const e = agEkrani(t, { params: { slug: 'ayse', type: 'followers' } });
  const iyi = e.cevap.kimlik;
  e.cevap.kimlik = async () => { throw new Error('ağ'); };
  await e.ciz();
  assert.deepEqual(e.istekler, []);
  assert.doesNotMatch(e.metin(), /BENIM/);
  assert.match(e.metin(), /networkError/);
  e.cevap.kimlik = iyi;
  await e.bas('retry'); await e.otur();
  assert.match(e.metin(), /id-ayse-takipcisi/);
});

test('A1: kişi değişince eski kişinin kimliği ve listesi bir çizim bile kalmaz', async (t) => {
  const e = agEkrani(t, { params: { slug: 'ayse' } });
  await e.ciz();
  const bekle = beklet();
  e.cevap.kimlik = () => bekle.soz;
  e.params.slug = 'can';
  await e.ciz();
  assert.doesNotMatch(e.metin(), /ayse/);
  assert.deepEqual(e.istekler, ['id-ayse']);
  await e.is(() => bekle.coz({ profile: { userId: 'id-can' } })); await e.otur();
  assert.match(e.metin(), /id-can-takipcisi/);
});

test('A1: `me` kendi ağım; misafir hiç istek atmaz', async (t) => {
  await t.test('kendi ağım', async (tt) => {
    const e = agEkrani(tt, { params: { slug: 'me' } });
    await e.ciz();
    assert.deepEqual(e.istekler, ['BEN']);
  });
  await t.test('misafir', async (tt) => {
    const e = agEkrani(tt, { params: { slug: 'ayse' }, misafir: true });
    await e.ciz();
    assert.deepEqual(e.istekler, []);
    assert.equal(e.son.MisafirNotu?.konu, 'misafirAg');
  });
});

// ── A3 ────────────────────────────────────────────────────────────────────
test('A3: detay sayfasında takip, bırak/devam ve favori sürerken ikinci basış istek göndermez', async (t) => {
  const e = ekranOrtami(t, { sahte: {
    '../utils/confirmDialog': { notify() {} },
    '../context/AuthContext': { useAuth: () => ({ isGuest: false }) },
    '../context/LibraryContext': { useLibrary: () => ({ showProgressMap: {} }) },
    '../hooks/useWatchlistKotasi': { useWatchlistKotasi: () => null },
    '../hooks/useAppBack': { useAppBack: () => () => {}, useAppHome: () => () => {} },
    '../hooks/useFragmanAc': { useFragmanAc: () => () => {} },
    '../hooks/useDetailLayout': { useDetailLayout: () => ({ isDesktopWeb: true }) },
    '../hooks/useKaymakListeleri': { useKaymakUyelikleri: () => ({}) },
    './detail/DetayKaydirma': { useSecenekPenceresi: () => [false, () => {}] },
    '../utils/turAdi': { turAdlari: () => [] },
  } });
  const cagri = []; let is = beklet();
  const eylem = (ad) => () => { cagri.push(ad); return is.soz; };
  const Hero = e.load('components/MediaHero.tsx').default;
  const ciz = (ek) => e.goster(Hero, {
    type: 'movie', data: { title: 'Film', ids: { trakt: 12 } }, onRate() {}, onRemoveRating() {},
    onToggleWatchlist: eylem('takip'), onToggleFavorite: eylem('favori'), onHideFromProgress: eylem('birak'), ...ek,
  });
  await ciz({});
  const web = () => e.son.MediaHeroWebView;
  web().onToggleFollow(); web().onToggleFollow(); web().onToggleFavorite(); web().onToggleFavorite();
  void e.son.OptionsModal.onHideFromProgress();
  assert.deepEqual(cagri, ['takip', 'favori'], 'Takip ve bırak aynı kilidi, favori kendi kilidini tutar');
  await e.is(() => is.coz()); await e.otur();
  is = beklet(); cagri.length = 0;
  await ciz({ isWatched: true });
  web().onToggleFollow(); web().onToggleFollow(); void e.son.OptionsModal.onHideFromProgress();
  assert.deepEqual(cagri, ['birak'], 'Bırak/devam da korunur');
  await e.is(() => is.coz()); await e.otur();
  web().onToggleFollow();
  assert.equal(cagri.length, 2, 'İşlem bitince düğme yeniden çalışır');
  is.coz();
});

test('A3: kilit hata olunca da açılır, farklı yapımları birbirine bağlamaz', async (t) => {
  const { load } = ekranOrtami(t);
  const { tekIslem, yapimKilidi } = load('utils/tekIslem.ts');
  await assert.rejects(tekIslem('x', async () => { throw new Error('ağ'); }));
  let n = 0;
  await tekIslem('x', () => { n++; });
  assert.equal(n, 1);
  const is = beklet(); const bitti = tekIslem(yapimKilidi('takip', 'show', 1), () => is.soz);
  await tekIslem(yapimKilidi('takip', 'show', 2), () => { n++; });
  await tekIslem(yapimKilidi('takip', 'movie', 1), () => { n++; });
  assert.equal(n, 3);
  is.coz(); await bitti;
});

test('A3: takip kartı menüsünde favori ve bırak çift basışta bir kez gider', async (t) => {
  const cagri = []; const is = beklet();
  const e = ekranOrtami(t, { sahte: {
    '../../utils/confirmDialog': { notify() {} },
    '../../utils/eylemHatasi': { eylemHatasiGoster: (p) => p },
    '../../context/AuthContext': { useAuth: () => ({ isGuest: false }) },
    '../../context/LibraryContext': { useLibrarySelector: (f) => f({ favShows: [], favMovies: [] }),
      useLibraryActions: () => ({ toggleFavoriteStatus: () => { cagri.push('favori'); return is.soz; } }) },
    '../../hooks/usePaylasim': { usePaylasim: () => () => {} },
  } });
  await e.goster(e.load('components/tracking/TrackingCardMenu.tsx').default, {
    id: 5, title: 'Dizi', mediaType: 'show', onToggleDropped: () => { cagri.push('birak'); return is.soz; },
  });
  for (const ad of ['addToFavorites', 'addToFavorites', 'stopWatching', 'stopWatching']) { await e.bas(''); await e.bas(ad); }
  assert.deepEqual(cagri, ['favori', 'birak']);
  is.coz();
});

// ── A4 · A5 · A6 ──────────────────────────────────────────────────────────
/** Profil ekranları gerçek engel ve kütüphane kancasıyla; `istek` ağa çıkacak her okumayı yazar. */
function profil(t, { masaustu = true, hata = null, params = { slug: 'ayse' }, kimlikler } = {}) {
  const istek = []; const yenilenen = []; let kurulan = 0;
  const engel = beklet();
  const yanit = { engelliler: () => engel.soz, yon: async () => false, izlenen: async () => [], benimId: async () => 'ben' };
  const kisi = { profile: { userId: 'id-ayse', username: 'ayse', traktSlug: 'ayse-t' }, iliski: 'yok' };
  const kimlik = { useDegeri: kimlikler ?? (() => kisi) };
  const kancalar = {
    'context/AuthContext': { useAuth: () => ({ accessToken: 'A', isGuest: false }) },
    'context/LibraryContext': { useLibrarySelector: (f) => f({ watchedShows: [], watchedMovies: [] }) },
    'hooks/useAppBack': { useAppBack: () => () => {} },
    'hooks/useResponsive': { useResponsive: () => ({ isDesktop: masaustu }) },
    'hooks/useKendiProfilineYonlendir': { useKendiProfilineYonlendir() {} },
    'hooks/useFollowState': { useFollowState: () => ({ connectionState: 'none', toggleFollow() {} }) },
    'store/followStore': { useFollowStore: (f) => f({ takipciler: {} }) },
    'hooks/useKaymakListeleri': { useKaymakListeleri: (id, acik = true) => { if (id && acik) istek.push('liste'); return { veri: { listeler: [] }, yenile() {} }; } },
    'features/feed/hooks/useAkisSayfasi': { useAkisSayfasi: (s) => { if (s) istek.push('aktivite'); return { data: [], refresh() {} }; } },
    'features/publicProfile/hooks/useMisafirProfil': { useMisafirProfil: () => ({ misafir: false, girisIste: (f) => f }) },
    'features/publicProfile/hooks/usePublicProfileIdentity': { usePublicProfileIdentity: () => {
      const { useEffect } = e.dom.React; useEffect(() => { kurulan++; }, []);
      const k = hata ? null : kimlik.useDegeri();
      return { kaymakProfil: k, profile: k?.profile ?? null, traktSlug: k?.profile.traktSlug ?? null, gizliKilitli: false,
        isLoading: !k && !hata, error: hata, followersCount: 0, followingCount: 0, yenile: async () => { yenilenen.push('kimlik'); } };
    } },
    'services/userBlocks': { getMySupabaseUserId: () => yanit.benimId(), getBlockedUserIds: () => yanit.engelliler(), amIBlocking: () => yanit.yon() },
    'services/feedApi': { invalidateFeedCache() {} },
    'services/auth/sessionEpoch': sessionEpoch,
    'services/api/social': { getUserWatchedShows: (s) => { istek.push('dizi:' + s); return yanit.izlenen(); }, getUserWatchedMovies: (s) => { istek.push('film:' + s); return yanit.izlenen(); } },
  };
  // Aynı modül ekranlardan farklı göreli yollarla istenir.
  const sahte = {};
  for (const [yol, m] of Object.entries(kancalar)) {
    for (const on of ['../', '../../', '../../../', '../../../../', './']) sahte[on + yol] = m;
    sahte['./' + yol.split('/').at(-1)] = m;
  }
  sahte['../services/userBlocks'] = kancalar['services/userBlocks'];
  const e = ekranOrtami(t, { sahte, params, gercek: ['ProfilBosNotu'] });
  const ciz = async (dosya) => { await e.goster(e.load(dosya).default, { k: Math.random() }); await e.otur(); };
  return { ...e, istek, yenilenen, engel, yanit, ciz, kimlik, kisi, get kurulan() { return kurulan; } };
}
const ROTA = 'app/(protected)/user/[slug].web.tsx';
const EKRANLAR = [['telefon', 'screens/PublicProfileMobile.tsx'], ['masaüstü', 'screens/PublicProfileDesktop.tsx'], ['Tümünü Gör', 'screens/PublicProfileLibraryMobile.tsx']];

for (const masaustu of [false, true]) {
  test(`A4: web rotası profili bir kez ister (${masaustu ? 'geniş' : 'dar'} ekran)`, async (t) => {
    const e = profil(t, { masaustu });
    // Ekranların KENDİSİ de yüklensin: yer tutucu kurulursa sayı 0 kalır.
    const gercekRota = e.load(ROTA).default;
    await e.goster(gercekRota); await e.otur();
    assert.equal(e.kurulan, 1);
  });
}

for (const [ad, dosya] of EKRANLAR) {
  test(`A5 ${ad}: engel bilgisi gelmeden hiç içerik istenmez, engelliyse sonra da istenmez`, async (t) => {
    let kisi = null;
    const e = profil(t, { kimlikler: () => kisi });
    await e.ciz(dosya);
    kisi = e.kisi; // Kimlik SONRADAN gelir: `isLoading` o çizimde hâlâ `false`'tur.
    await e.ciz(dosya);
    assert.deepEqual(e.istek, []);
    await e.is(() => e.engel.coz(new Set(['id-ayse']))); await e.otur();
    assert.deepEqual(e.istek, []);
    assert.ok(e.son.BlockedProfileLock, 'Kilit ekranı görünür');
  });
  test(`A5 ${ad}: engel yoksa ya da okunamazsa içerik açılır; yön sorusu beklenmez`, async (t) => {
    for (const son of ['yok', 'okunamadi']) {
      await t.test(son, async (tt) => {
        const e = profil(tt);
        e.yanit.yon = () => new Promise(() => {});
        await e.ciz(dosya);
        await e.is(() => (son === 'yok' ? e.engel.coz(new Set()) : e.engel.dus(new Error('ağ')))); await e.otur();
        assert.ok(e.istek.length > 0);
        assert.equal(e.son.BlockedProfileLock, undefined);
      });
    }
  });
}

test('A5: yalnız ilk okuma bekletir; başka kişinin sonucu yeni kişiye sayılmaz', async (t) => {
  const e = profil(t);
  const useBlockState = e.load('features/feed/hooks/useBlockState.ts').useBlockState;
  let hedef = 'id-ayse'; let d;
  const F = () => { d = useBlockState(hedef); return null; };
  const ciz = async () => { await e.goster(F, { k: Math.random() }); await e.otur(); };
  await ciz();
  assert.equal(d.okundu, false);
  await e.is(() => e.engel.coz(new Set(['id-ayse']))); await e.otur();
  assert.deepEqual([d.okundu, d.isBlockedEitherWay], [true, true]);
  const ikinci = beklet(); e.yanit.engelliler = () => ikinci.soz;
  hedef = 'id-can'; await ciz();
  assert.deepEqual([d.okundu, d.isBlockedEitherWay], [false, false]);
  await e.is(() => ikinci.coz(new Set())); await e.otur();
  assert.deepEqual([d.okundu, d.isBlockedEitherWay], [true, false]);
});

test('A5 masaüstü: izledikleri yalnız açılan sekme için istenir', async (t) => {
  const e = profil(t);
  e.engel.coz(new Set());
  await e.ciz('screens/PublicProfileDesktop.tsx');
  assert.ok(!e.istek.some((i) => /dizi|film/.test(i)));
  await e.bas('statsShowsTab'); await e.otur();
  assert.deepEqual(e.istek.filter((i) => /dizi|film/.test(i)), ['dizi:ayse-t']);
});

test('A6 masaüstü: okunamayan izledikleri «içerik yok» diye görünmez, tekrar denenebilir', async (t) => {
  const e = profil(t);
  e.engel.coz(new Set());
  e.yanit.izlenen = async () => { throw new Error('ağ'); };
  await e.ciz('screens/PublicProfileDesktop.tsx');
  await e.bas('statsShowsTab'); await e.otur();
  assert.match(e.metin(), /izledikleriOkunamadi/);
  assert.doesNotMatch(e.metin(), /publicProfileEmpty/);
  e.yanit.izlenen = async () => [];
  await e.bas('retry'); await e.otur();
  assert.match(e.metin(), /publicProfileEmptyTitle/, 'Gerçekten boşsa boş yazısı kalır');
  e.yanit.izlenen = async () => { throw Object.assign(new Error('x'), { response: { status: 401 } }); };
  await e.bas('statsMoviesTab'); await e.otur();
  assert.match(e.metin(), /izledikleriKapali/);
});

// ── Küçük bulgular ────────────────────────────────────────────────────────
for (const [ad, dosya] of EKRANLAR.slice(0, 2)) {
  test(`B1 ${ad}: profil yüklenemeyince tekrar dene düğmesi; bulunamayan kişide yok`, async (t) => {
    await t.test('hata', async (tt) => {
      const e = profil(tt, { hata: 'generic' });
      await e.ciz(dosya); await e.bas('retry');
      assert.deepEqual(e.yenilenen, ['kimlik']);
    });
    await t.test('bulunamadı', async (tt) => {
      const e = profil(tt, { hata: 'not_found' });
      await e.ciz(dosya);
      assert.match(e.metin(), /publicProfileNotFound/); assert.doesNotMatch(e.metin(), /retry/);
    });
  });
}

test('B2: listesi olan kişinin izledikleri okunamazsa Özet bunu söyler', async (t) => {
  const e = ekranOrtami(t, { gercek: ['ProfilBosNotu'] });
  const Ozet = e.load('features/publicProfile/components/ProfilOzeti.tsx').default;
  const ozellik = (hata) => ({ izledikleri: { ortaklar: [], sonIzlenenler: [], hata, yenile() {} }, listeRafi: { veri: { listeler: [{ id: 1 }] } }, onOrtaklar() {} });
  await e.goster(Ozet, ozellik(true));
  assert.match(e.metin(), /izledikleriOkunamadi/);
  await e.goster(Ozet, ozellik(false));
  assert.doesNotMatch(e.metin(), /izledikleriOkunamadi/);
});

test('B3: yalnız çıkmamış film takip edene «bir filmi takip et» denmez; bırakılan film takip sayılmaz', async (t) => {
  let kitaplik = { watchlistMovies: [{ movie: { ids: { trakt: 1 } } }], hiddenMovieIds: [] };
  const e = ekranOrtami(t, { gercek: ['BosDurum'], sahte: {
    '../../context/LibraryContext': { useLibrarySelector: (f) => f(kitaplik) },
    '../../hooks/useAktarimGorunumu': { useAktarimGorunumu: () => ({ aktarimSuruyor: false }) },
    '../../store/aktarimStore': { useAktarimStore: (f) => f({ faz: 'bos' }) },
  } });
  const Bos = e.load('components/library/BosKutuphane.tsx').default;
  await e.goster(Bos, { tur: 'film', sekme: 'izleme' });
  assert.equal(e.metin(), 'bosIzlenecekFilmbosIzlenecekFilmMetin');
  kitaplik = { ...kitaplik, hiddenMovieIds: [1] };
  await e.goster(Bos, { tur: 'film', sekme: 'izleme', k: 2 });
  assert.equal(e.metin(), 'bosFilmbosFilmMetinbosFilmBul');
});

test('B5: fragman düğmesine çift dokunuş tek oynatıcı açar, sonra yeniden açılabilir', async (t) => {
  const e = ekranOrtami(t);
  let simdi = 10_000; const gercekSaat = Date.now; t.after(() => { Date.now = gercekSaat; });
  Date.now = () => simdi;
  let ac;
  const RN = { Platform: { OS: 'android' }, Linking: {} };
  const push = [];
  const { useFragmanAc } = tsLoader(root, { react: e.dom.React, 'react-native': RN, 'expo-router': { useRouter: () => ({ push: (y) => push.push(y) }) } }, { Date })('hooks/useFragmanAc.ts');
  await e.goster(() => { ac = useFragmanAc(); return null; });
  ac({ key: 'a' }); simdi += 200; ac({ key: 'a' });
  assert.equal(push.length, 1);
  simdi += 2000; ac({ key: 'a' });
  assert.equal(push.length, 2);
});

test('B7: ortak yapım yoksa «henüz bir şey izlememiş» yazmaz', async (t) => {
  const e = profil(t, { params: { slug: 'ayse', type: 'ortak' } });
  e.engel.coz(new Set());
  await e.ciz('screens/PublicProfileLibraryMobile.tsx');
  assert.match(e.metin(), /ortakYapimYok/);
});

test('B8: kendi profilimde aşağı çekince listeler de yenilenir', () => {
  assert.match(oku('screens/ProfileMobile.tsx'), /Promise\.all\(\[refetchProfile\(\), refreshLibrary\(\), listeleriYenile\(\), aktiviteler\.refresh\(\)\]\)/);
});
