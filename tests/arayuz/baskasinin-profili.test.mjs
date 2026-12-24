import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tsLoader } from '../ts-test-loader.mjs';
import yardimci from '../yardimci.js';

// v1.0.4 UI · Başkasının profili: Özet · Aktiviteler · İzlenenler.
// Ağ yok: karşılaştırma saf, kancalar küçük bir sahte React ile çalıştırılır.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const T = yardimci.baslat('BASKASININ PROFILI (v1.0.4)', { kokOneki: 'baskasinin-profili-' });
const oku = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const bekle = () => new Promise((r) => setImmediate(r));

/** Durumu saklayan en küçük React: her `ciz()` bir render, etkiler render sonrası. */
function sahteReact() {
  const hucre = []; let i = 0; let etkiler = [];
  const degisti = (a, b) => !a || !b || a.length !== b.length || a.some((x, k) => !Object.is(x, b[k]));
  const react = {
    useState: (ilk) => {
      const k = i++; if (!(k in hucre)) hucre[k] = typeof ilk === 'function' ? ilk() : ilk;
      return [hucre[k], (v) => { hucre[k] = typeof v === 'function' ? v(hucre[k]) : v; }];
    },
    useRef: (v) => { const k = i++; hucre[k] ??= { current: v }; return hucre[k]; },
    useMemo: (f, d) => { const k = i++; if (degisti(hucre[k]?.d, d)) hucre[k] = { d, v: f() }; return hucre[k].v; },
    useCallback: (f, d) => react.useMemo(() => f, d),
    useEffect: (f, d) => { const k = i++; if (degisti(hucre[k]?.d, d)) etkiler.push(() => { hucre[k]?.temizle?.(); hucre[k] = { d, temizle: f() }; }); },
  };
  return { react, ciz: (kanca) => { i = 0; const s = kanca(); const e = etkiler; etkiler = []; e.forEach((f) => f()); return s; } };
}

T.H('Karsilastirma (saf hesap)');
const { izlenenKartlari, kartlariBirlestir, kitaplikKumesi } = tsLoader(root)('utils/izlenenKart.ts');
const dizi = (trakt, tmdb, title, gun) => ({ last_watched_at: gun && `2026-12-${gun}T00:00:00Z`, show: { title, ids: { trakt, tmdb } } });
const film = (trakt, tmdb, title, gun) => ({ last_watched_at: gun && `2026-12-${gun}T00:00:00Z`, movie: { title, ids: { trakt, tmdb } } });
const benim = kitaplikKumesi([dizi(1, 100, 'Dark')], [film(undefined, 900, 'Heat')]);
const onunDizi = izlenenKartlari([dizi(2, 200, 'Andor', '05'), dizi(1, 100, 'Dark', '10'), dizi(3, 900, 'Lost', '01'), dizi(1, 100, 'Dark', '02')], 'show', 'tr', benim);
const onunFilm = izlenenKartlari([film(7, 900, 'Heat', '08'), film(8, 100, 'Alien')], 'movie', 'tr', benim);
T.ok('Son izlenen basta, yinelenen kayit tek kart', onunDizi.map((k) => k.title).join() === 'Dark,Andor,Lost');
T.ok('Trakt numarasiyla eslesir', onunDizi[0].sendeVar === true && onunDizi[1].sendeVar === false);
T.ok('Trakt numarasi olmayan kayit TMDB ile eslesir', onunFilm.find((k) => k.title === 'Heat').sendeVar === true);
T.ok('Ayni TMDB numarali dizi ile film KARISMAZ', onunDizi[2].sendeVar === false && onunFilm.find((k) => k.title === 'Alien').sendeVar === false);
T.ok('Karisik sirada dizi ve film tarihe gore', kartlariBirlestir(onunDizi, onunFilm).map((k) => k.title).join() === 'Dark,Heat,Andor,Lost,Alien');
T.ok('Tarihsiz kayit sona duser, cokmez', kartlariBirlestir(onunDizi, onunFilm).at(-1).izlendi === 0);
T.ok('Bos/eksik veri', izlenenKartlari(null, 'show', 'tr').length === 0 && izlenenKartlari([{}], 'show', 'tr').length === 0 && kitaplikKumesi(null, undefined).size === 0);
T.ok('Kendi rafimda isaret yok (karsilastirma verilmedi)', izlenenKartlari([dizi(1, 100, 'Dark', '10')], 'show', 'tr')[0].sendeVar === false);

T.H('Izledikleri kancasi: sahiplik, bellek, hata turu');
{
  const { react, ciz } = sahteReact();
  let istek = []; let yanit = async (tur, slug) => [{ [tur]: { title: slug } }]; let kusak = 0; let kusakDinle;
  const modul = tsLoader(root, {
    react,
    '../../../services/api/social': {
      getUserWatchedShows: (s) => { istek.push('show:' + s); return yanit('show', s); },
      getUserWatchedMovies: (s) => { istek.push('movie:' + s); return yanit('movie', s); },
    },
    '../../../services/auth/sessionEpoch': {
      oturumKusagi: () => kusak, onOturumKusagiDegisti: (f) => { kusakDinle = f; return () => {}; },
      oturumKorumasiniAl: () => { const k = kusak; return () => k === kusak; },
    },
  }, { console: { ...console, warn() {} } })('features/publicProfile/hooks/usePublicProfileLibrary.ts');
  const al = (slug) => ciz(() => modul.usePublicProfileLibrary(slug));
  al(null); await bekle();
  T.ok('Kilitli/Traktsiz profilde HIC istek yok', istek.length === 0 && al(null).isLoadingShows === false);
  T.ok('Ilk cizim yukleniyor', al('ayse').isLoadingShows === true);
  await bekle();
  T.ok('Veri geldi', al('ayse').shows[0].show.title === 'ayse' && al('ayse').isLoadingShows === false);
  T.ok('Baska profile gecince onceki kisinin verisi gorunmez', al('can').shows.length === 0);
  await bekle(); al('can'); istek = [];
  T.ok('Geri donus bellekten, aninda ve isteksiz', al('ayse').shows[0].show.title === 'ayse' && istek.length === 0);
  const kapaliHata = Object.assign(new Error('x'), { response: { status: 401 } });
  yanit = async () => { throw kapaliHata; };
  al('gizli'); await bekle();
  T.ok('Trakt kapali → "kapali" (yeniden dene denmez)', al('gizli').showsHata === 'kapali');
  yanit = async () => { throw new Error('ag'); };
  al('kopuk'); await bekle();
  T.ok('Baglanti hatasi → "genel", bos liste sanilmaz', al('kopuk').moviesHata === 'genel' && al('kopuk').isLoadingMovies === false);
  al('ayse'); await al('ayse').yenile();
  T.ok('Tazeleme duserse ekrandaki liste kalir', al('ayse').shows[0].show.title === 'ayse' && al('ayse').showsHata === null);
  kusak++; kusakDinle(); istek = []; yanit = async () => [];
  al('can'); await bekle();
  T.ok('Hesap degisince bellek silinir', istek.length === 2);
}

T.H('Kimlik: ayni profile donuste iskelet yok');
{
  const { react, ciz } = sahteReact();
  let odak; let yanit = async (ad) => ({ profile: { userId: ad, username: ad }, iliski: 'yok' });
  let misafir = false;
  class KaymakAramaHatasi extends Error { constructor(tur, neden) { super(tur); this.tur = tur; this.neden = neden; } }
  const modul = tsLoader(root, {
    react,
    'react-native': { AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) } },
    'expo-router': { useFocusEffect: (f) => { odak = f; } },
    '../../../services/api/kaymakSocial': { fetchKaymakProfile: (ad) => yanit(ad), KaymakAramaHatasi },
    './usePublicProfile': {},
    '../../../context/AuthContext': { useAuth: () => ({ isGuest: misafir }) },
    '../../../store/followStore': { takipMutasyonNesli: () => 0, useFollowStore: { getState: () => ({ applyProfileConnection: async () => {} }) } },
  }, { console: { ...console, warn() {} } })('features/publicProfile/hooks/usePublicProfileIdentity.ts');
  const al = (ad) => ciz(() => modul.usePublicProfileIdentity(ad));
  al('ayse'); let kapat = odak(); await bekle();
  T.ok('Profil geldi', al('ayse').profile?.username === 'ayse' && !al('ayse').isLoading);
  kapat(); al('ayse'); kapat = odak();
  T.ok('Yapim sayfasindan donuste profil ekranda kalir', al('ayse').profile?.username === 'ayse' && !al('ayse').isLoading);
  await bekle(); kapat();
  yanit = async () => { throw new KaymakAramaHatasi('genel'); };
  al('ayse'); kapat = odak(); await bekle();
  T.ok('Sessiz tazelemede baglanti hatasi profili silmez', al('ayse').profile?.username === 'ayse' && al('ayse').error === null);
  kapat(); yanit = async () => { throw new KaymakAramaHatasi('yetki'); };
  al('ayse'); kapat = odak(); await bekle();
  T.ok('Kisi bana kapandiysa eski bilgi KALMAZ', al('ayse').profile === null && al('ayse').error === 'generic');
  kapat(); yanit = async (ad) => ({ profile: { userId: ad, username: ad }, iliski: 'yok' });
  al('ayse'); kapat = odak(); await bekle(); kapat();
  al('can'); kapat = odak();
  T.ok('Baska kisiye gecince onceki kimlik hemen silinir', al('can').profile === null && al('can').isLoading === true);

  T.H('Misafir (K-39): kimlik gorunur, izleme verisi istenmez');
  const izlenen = { profile: { userId: 'x', username: 'x', traktSlug: 'x' }, iliski: 'yok' };
  await bekle(); kapat(); yanit = async () => izlenen;
  al('deniz'); kapat = odak(); await bekle(); kapat();
  T.ok('Uye Trakt kimligini alir', al('deniz').traktSlug === 'x');
  misafir = true;
  al('ece'); kapat = odak(); await bekle(); kapat();
  T.ok('Misafirde profil var, Trakt kimligi yok', al('ece').profile?.username === 'x' && al('ece').traktSlug === null);
  yanit = async () => { throw new KaymakAramaHatasi('genel', { response: { status: 400 } }); };
  al('ali'); kapat = odak(); await bekle(); kapat();
  T.ok('Sunucu uyelik isterse «giris yap», «yuklenemedi» degil', al('ali').error === 'giris_gerekli');
  yanit = async () => { throw new KaymakAramaHatasi('genel', new Error('ag')); };
  al('veli'); kapat = odak(); await bekle(); kapat();
  T.ok('Misafirde gercek baglanti hatasi yine hata', al('veli').error === 'generic');
}

T.H('Ekran sozlesmesi');
const ekran = oku('screens/PublicProfileMobile.tsx');
T.ok('Uc sekme sirasi: Ozet, Aktiviteler, Izledikleri', /key: 'summary'[\s\S]*key: 'activity'[\s\S]*key: 'watched'/.test(ekran));
T.ok('Gizli ya da engelliyse izleme, liste ve aktivite istenmez',
  /const kilitli = gizliKilitli \|\| isBlockedEitherWay \|\| !engelOkundu;/.test(ekran) && /useBaskasininIzledikleri\(kilitli \? null : traktSlug\)/.test(ekran)
  && /useKaymakListeleri\(hedefUserId, !kilitli\)/.test(ekran) && /aktiviteAcik && !kilitli && hedefUserId/.test(ekran));
T.ok('Baskasinin aktivitesi silinemez', !/onDelete=/.test(ekran));
const tumu = oku('screens/PublicProfileLibraryMobile.tsx');
T.ok('Tumunu Gor adresi gizliligi kendisi sorar', /useBaskasininIzledikleri\(gizliKilitli \|\| isBlockedEitherWay \|\| !engelOkundu \? null : traktSlug\)/.test(tumu) && /<PrivateProfileLock \/>/.test(tumu) && /<BlockedProfileLock \/>/.test(tumu));
T.ok('Web: sayfa boyu ekranla sinirli (liste kendi kayar)', /sayfa: Platform\.OS === 'web' \? \{ flex: 1 \} : \{\}/.test(oku('components/KaydirmaliSekmeler.tsx')));
T.ok('Web: gizlenip donen sayfada cizgi ve profil blogu yerine oturur', /Platform\.OS === 'web'[\s\S]{0,160}scrollX\.setValue\(oturan\.current \* w\)/.test(oku('components/KaydirmaliSekmeler.tsx')));
T.ok('Iki profil ayni sayfa bilesenini kullanir', [ekran, oku('screens/ProfileMobile.tsx')].every((k) => /<ProfilSayfalari/.test(k)));
for (const f of ['ProfilOzeti', 'ProfilIzledikleri']) {
  const k = oku(`features/publicProfile/components/${f}.tsx`);
  const raf = (k.match(/<HorizontalShowList/g) || []).length;
  T.ok(`${f}: benim ilerleme cubugum onun raflarinda gorunmez`, raf > 0 && raf === (k.match(/ilerlemeGoster=\{false\}/g) || []).length);
}
T.ok('Dizi/film sayisi yazilmaz (raf ve izgara)', !/sayi=|kartlar\.length\}/.test(oku('features/publicProfile/components/ProfilIzledikleri.tsx')) && !/totalCount|sayac/.test(tumu));

T.H('Kimse kendini takip edemez');
T.ok('Takipci listesinde kendi satirimda dugme yok', /\{benim \? null : <TouchableOpacity/.test(oku('features/publicProfile/components/NetworkUserCard.tsx'))
  && /benim=\{!!benimId && item\.userId === benimId\}/.test(oku('app/(protected)/user/[slug]/network.tsx')));
T.ok('Kendi adresimde yonlenene kadar iskelet (iki ekran)', [ekran, oku('screens/PublicProfileDesktop.tsx')].every((k) => /isProfileLoading \|\| kaymakProfil\?\.kendisi \?/.test(k)));

T.H('Misafire kapali yerler giris ister');
const masaustu = oku('screens/PublicProfileDesktop.tsx');
T.ok('Takip ve kisi listeleri giris ister (iki ekran)', [ekran, masaustu].every((k) => /girisIste\(toggleFollow, 'misafirTakip'\)/.test(k) && (k.match(/'misafirAg'\)/g) || []).length === 2));
T.ok('Izledikleri giris ister (sekme, masaustu, Tumunu Gor)', [ekran, masaustu, tumu].every((k) => /misafir \? [\s\S]{0,20}<MisafirNotu konu="misafirIzledikleri"/.test(k)));
T.bitir();
