import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { tsLoader } from '../ts-test-loader.mjs';
import { bekleyenYanit, bosalt, miniReact, sahteZaman } from '../mini-react.mjs';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const T = require('../yardimci').baslat('TRAKT WEB OAUTH PKCE', { kokOneki: 'oauth-state-' });

const depo = new Map();
const callback = 'https://kaymaktv.com/settings';
let adres = new URL(callback);
let rotaYolu = adres.pathname;
let rotaSorgusu = {};
let yonlendirme;
let yazmadanYonlendirdi;
const depolama = (kayitlar, yazilar) => ({
  getItem: (k) => kayitlar.get(k) ?? null,
  setItem: (k, v) => { kayitlar.set(k, v); yazilar?.push([k, v]); },
  removeItem: (k) => { kayitlar.delete(k); },
});
const ortakDepo = depolama(depo);
const sekmeDeposu = new Map();
const sekmeYazilari = [];
const gecisler = [];
const parametreYazilari = [];
const ayarlarRotaAnahtari = 'settings-test';
const kokNavigation = { isReady: () => true };
const zaman = sahteZaman();
let ilkAdres;
let temizlemeHatasi = false;
function adreseGit(yol) {
  ilkAdres = undefined;
  adres = new URL(yol, callback);
  rotaYolu = adres.pathname;
  rotaSorgusu = Object.fromEntries(adres.searchParams);
  if (adres.hash) rotaSorgusu['#'] = adres.hash.slice(1);
}
function sogukAcilis(yol) {
  adreseGit(yol);
  ilkAdres = adres.href;
}
async function goreviIlerlet() {
  await bosalt();
  // Açılış eşitlemesi önce ilk adresi geri yükler, sonra bekleyen görevler çalışır.
  if (ilkAdres) adreseGit(ilkAdres);
  zaman.ilerle();
  await bosalt();
}
function rotaAdresiYaz() {
  adres = new URL(callback);
  for (const [key, deger] of Object.entries(rotaSorgusu)) {
    if (deger === undefined) continue;
    if (key === '#') adres.hash = deger;
    else adres.searchParams.set(key, deger);
  }
  gecisler.push(adres.pathname + adres.search + adres.hash);
}
function parametreleriAyarla(parametreler, kaynak) {
  parametreYazilari.push({ kaynak, acilista: !!ilkAdres });
  if (temizlemeHatasi) throw new Error('Adres temizlenemedi');
  if (ilkAdres && !kaynak) return; // Kaynaksız çağrı açılışta kök parametrelerine gider.
  rotaSorgusu = { ...rotaSorgusu, ...parametreler };
  if (!ilkAdres) rotaAdresiYaz();
}
const navigation = { setParams: (parametreler) => parametreleriAyarla(parametreler, ayarlarRotaAnahtari) };
const router = {
  setParams: (parametreler) => parametreleriAyarla(parametreler),
  replace(yol) {
    gecisler.push(yol);
    adreseGit(yol);
  },
};
let kilitSirasi = Promise.resolve();
const window = {
  localStorage: ortakDepo,
  sessionStorage: depolama(sekmeDeposu, sekmeYazilari),
  navigator: {
    locks: {
      request(_ad, islem) {
        const sonuc = kilitSirasi.then(islem);
        kilitSirasi = sonuc.catch(() => {});
        return sonuc;
      },
    },
  },
  location: {
    get href() { return adres.href; },
    get origin() { return adres.origin; },
    assign(url) {
      yazmadanYonlendirdi = depo.size === 0;
      yonlendirme = new URL(url);
    },
  },
  history: {
    state: { test: true },
    replaceState(state, _, yol) {
      this.state = state;
      adres = new URL(yol, adres);
    },
  },
};

const verifier = 'v'.repeat(43);
const digerVerifier = 'a'.repeat(128);
const state = 'Ab3dEf9hIj';
const platform = { OS: 'web' };
const uyarilar = [];
const uyariAdresleri = [];
const istekler = [];
const girisler = [];
const onGiris = async (giris) => { girisler.push(giris); };
const cevir = (key) => key;
const tokenYaniti = { data: { success: true, erisim: 'test-erisim' } };
let agYaniti = () => tokenYaniti;
let config;
let istekSayisi = 0;
class SahteAuthRequest {
  constructor(ayar) {
    config = ayar;
    this.state = 'web-deneme-' + ++istekSayisi;
    this.codeVerifier = this.state.padEnd(43, 'v');
  }
  async makeAuthUrlAsync({ authorizationEndpoint }) {
    const params = new URLSearchParams({ state: this.state, redirect_uri: config.redirectUri });
    return authorizationEndpoint + '?' + params;
  }
}
const yukle = (sekme = window, R = miniReact(), ceviriyiAl = () => cevir) => tsLoader(root, {
  react: {
    ...R,
    useRef: (current) => R.useState(() => ({ current }))[0],
  },
  'react-native': { Platform: platform },
  'react-i18next': { useTranslation: () => ({ t: ceviriyiAl() }) },
  'expo-router': {
    useRouter: () => router,
    useNavigation: () => navigation,
    usePathname: () => rotaYolu,
    useGlobalSearchParams: () => rotaSorgusu,
    useNavigationContainerRef: () => kokNavigation,
  },
  'expo-auth-session': {
    AuthRequest: SahteAuthRequest,
    ResponseType: { Code: 'code' },
    CodeChallengeMethod: { S256: 'S256' },
  },
  axios: {
    __esModule: true,
    default: { post: async (url, data) => {
      istekler.push({ url, data });
      return agYaniti();
    } },
  },
  '../services/auth/traktHesapKilidi': {
    zorunluGirisAdresi: (url) => url + '&prompt=login',
  },
  '../utils/confirmDialog': { notify: (_, metin) => {
    uyarilar.push(metin);
    uyariAdresleri.push(adres.href);
  } },
  '../utils/errorLog': { logWarning() {} },
}, { window: sekme, URL, setTimeout: zaman.setTimeout, clearTimeout: zaman.clearTimeout });
const { oauthStateKaydet, oauthStateTuket } = yukle()('services/oauthState.ts');

function ekranKur(sekme = window) {
  const R = miniReact();
  let t = cevir;
  let tamamla = onGiris;
  let cizimSayisi = 0;
  const { useTraktWebGirisi } = yukle(sekme, R, () => t)('hooks/useTraktWebGirisi.ts');
  return {
    ac(giris = onGiris) {
      tamamla = giris;
      return R.baglan(() => {
        if (++cizimSayisi > 50) throw new Error('OAuth testinde ekran tekrar tekrar çizildi');
        return useTraktWebGirisi(tamamla);
      });
    },
    ciz(giris = tamamla, ceviri = t) {
      tamamla = giris;
      t = ceviri;
      R.ciz();
    },
    kapat: R.ayir,
  };
}

T.H('Ayni kokende sureli ve tek kullanimlik state/verifier');
await oauthStateKaydet(state, verifier, 1000);
await oauthStateKaydet('ikinciDen02', digerVerifier, 2000);
T.ok('Eksik ve eslesmeyen state reddedilir', await oauthStateTuket(null, 3000) === null && await oauthStateTuket('uyusmayan01', 3000) === null);
const ikiDonus = await Promise.all([oauthStateTuket(state, 3000), oauthStateTuket(state, 3000)]);
T.ok('Eszamanli iki donusten yalniz biri eslesen verifier degerini alir', ikiDonus[0] === verifier && ikiDonus[1] === null);
T.ok('Ikinci deneme kendi verifier degerini korur', await oauthStateTuket('ikinciDen02', 3000) === digerVerifier && depo.size === 0);
for (let n = 0; n < 4; n++) await oauthStateKaydet('deneme000' + n, verifier, 10_000 + n);
T.ok('En fazla son uc deneme saklanir', await oauthStateTuket('deneme0000', 10_010) === null && await oauthStateTuket('deneme0001', 10_010) === verifier);
T.ok('10 dakika dolunca kayit reddedilir ve temizlenir',
  await oauthStateTuket('deneme0003', 10_003 + 10 * 60 * 1000) === null && depo.size === 0);
depo.clear();

T.H('Yonlendirme ve soguk web donusu');
const cikisEkrani = ekranKur().ac();
await cikisEkrani().baslat(true);
const donusState = yonlendirme.searchParams.get('state');
T.ok('AuthRequest S256 ister ve HTTPS adresine doner', config.usePKCE === true && config.codeChallengeMethod === 'S256'
  && config.redirectUri === callback && yonlendirme.origin === 'https://auth.trakt.tv');
T.ok('State/verifier yonlendirmeden once saklanir ve kart prompt=login tasir', !yazmadanYonlendirdi && yonlendirme.searchParams.get('prompt') === 'login');
await cikisEkrani().baslat(false);
T.ok('Yeni deneme farkli verifier ve state uretir', yonlendirme.searchParams.get('state') !== donusState);

const basariYolu = '?code=yetki-kodu&state=' + donusState + '#eski';
sogukAcilis(basariYolu);
const yeniSekmeYazilari = [];
const yeniSekme = { ...window, sessionStorage: depolama(new Map(), yeniSekmeYazilari) };
const ekran = ekranKur(yeniSekme);
const worker = bekleyenYanit();
agYaniti = () => worker.soz;
const oku = ekran.ac(async () => { throw new Error('Eski giriş işlevi çağrıldı'); });
T.ok('Donus izi eszamanli yazilir, ag istegi daha baslamamistir', yeniSekmeYazilari.length === 1 && istekler.length === 0);
await bosalt();
T.ok('Yeni sekmedeki soguk donus ilk denemenin verifier degerini Worker JSON govdesine koyar', istekler.length === 1
  && istekler[0].url === 'https://worker.invalid/auth/trakt/degis'
  && JSON.stringify(istekler[0].data) === JSON.stringify({ code: 'yetki-kodu', redirect_uri: callback, code_verifier: donusState.padEnd(43, 'v') }));
await goreviIlerlet();
T.ok('Basarili olabilecek ilk donuste adres temizleme yapilmaz',
  parametreYazilari.length === 0 && gecisler.length === 0 && adres.href === callback + basariYolu);

T.H('Islem surerken ve bittikten sonra tekrar');
const guncelGiris = async (giris) => {
  await onGiris(giris);
  router.replace('/explore');
};
ekran.ciz(guncelGiris, (key) => 'yeni:' + key);
T.ok('Kimlik degisimi islem surerken donus etkisini tetiklemez', parametreYazilari.length === 0 && oku().isGenerating);
ekran.kapat();
sogukAcilis('?code=farkli-kod&state=' + donusState);
ekran.ac(guncelGiris);
await bosalt();
T.ok('Islem surerken ayni state yeni ag istegi baslatmaz ve temizligi goreve birakir',
  istekler.length === 1 && girisler.length === 0 && uyarilar.length === 0 && oku().isGenerating
  && adres.searchParams.get('code') === 'farkli-kod' && zaman.sureler().join() === '0');
await goreviIlerlet();
T.ok('Islem surerken yeniden kurulan ekranda yukleme acik kalir', oku().isGenerating
  && istekler.length === 1 && uyarilar.length === 0 && adres.href === callback);
worker.coz(tokenYaniti);
agYaniti = () => tokenYaniti;
await bosalt();
T.ok('Basari guncel islevi bir kere cagirir ve yalniz explore adresine gecilir',
  istekler.length === 1 && girisler.length === 1 && uyarilar.length === 0 && !oku().isGenerating
  && parametreYazilari.length === 1 && gecisler.join() === '/settings,/explore' && adres.pathname === '/explore');

adres = new URL(basariYolu, callback);
ekran.ciz(async () => { throw new Error('Tekrar giriş çağrıldı'); }, cevir);
T.ok('Kimlik degisimi ve geri gelen adres basaridan sonra sessiz kalir', istekler.length === 1
  && girisler.length === 1 && uyarilar.length === 0 && !oku().isGenerating);
ekran.kapat();
sogukAcilis(basariYolu);
ekran.ac();
await goreviIlerlet();
T.ok('Ayni modulde ekran yeniden kurulunca donus islenmez', istekler.length === 1 && uyarilar.length === 0 && adres.href === callback);
ekran.kapat();
sogukAcilis(basariYolu);
ekranKur(yeniSekme).ac();
await bosalt();
T.ok('Izli donus yenilemede ilk esitleme bitene kadar adresi korur',
  adres.href === callback + basariYolu && zaman.sureler().join() === '0' && istekler.length === 1 && uyarilar.length === 0);
await goreviIlerlet();
T.ok('Sayfa yenilenince ayni sekme deposu donusu sessiz atlar', istekler.length === 1
  && girisler.length === 1 && uyarilar.length === 0 && adres.href === callback);

T.H('Iptal ve yeni deneme');
const iptalState = yonlendirme.searchParams.get('state');
const iptalYolu = '?error=access_denied';
sogukAcilis(iptalYolu + '&state=' + iptalState);
const iptalEkrani = ekranKur();
const iptalOku = iptalEkrani.ac();
await goreviIlerlet();
T.ok('State ile iptal eslesen verifier degerini siler ve bir kez bildirir',
  istekler.length === 1 && await oauthStateTuket(iptalState) === null && uyarilar.join() === 'loginCanceled'
  && adres.href === callback && uyariAdresleri.at(-1) === callback);
iptalEkrani.kapat();
sogukAcilis(iptalYolu + '&state=' + iptalState);
iptalEkrani.ac();
await goreviIlerlet();
T.ok('State ile iptal yeniden calisinca uyari eklenmez', uyarilar.length === 1 && adres.href === callback);

await iptalOku().baslat(false);
iptalEkrani.kapat();
sogukAcilis(iptalYolu + '#eski');
const iptalYazilari = parametreYazilari.length;
iptalEkrani.ac();
await bosalt();
T.ok('State olmayan iptalde mikro gorevlerden sonra henuz temizleme ve uyari yok',
  parametreYazilari.length === iptalYazilari && uyarilar.length === 1 && zaman.sureler().join() === '0'
  && adres.href === callback + iptalYolu + '#eski');
await goreviIlerlet();
T.ok('State olmayan iptal ilk esitlemeden sonra temizlenir ve bir kez bildirilir',
  uyarilar.length === 2 && uyarilar.at(-1) === 'loginCanceled' && uyariAdresleri.at(-1) === callback
  && adres.href === callback && parametreYazilari.length === iptalYazilari + 1
  && parametreYazilari.at(-1).kaynak === ayarlarRotaAnahtari && !parametreYazilari.at(-1).acilista);
iptalEkrani.kapat();
sogukAcilis(iptalYolu);
iptalEkrani.ac();
await goreviIlerlet();
sogukAcilis(iptalYolu);
ekranKur().ac();
await goreviIlerlet();
T.ok('State olmadan iptal tekrar calismada ve yenilemede sessiz kalir', uyarilar.length === 2 && adres.href === callback);
await iptalOku().baslat(false);
sogukAcilis(iptalYolu);
ekranKur().ac();
await goreviIlerlet();
T.ok('Yeni baslat ve state olmadan ikinci iptal yeniden bildirilir', uyarilar.length === 3 && uyarilar.at(-1) === 'loginCanceled');
sogukAcilis(iptalYolu + '&state=' + iptalState);
ekranKur().ac();
await goreviIlerlet();
T.ok('Yeni deneme daha once islenen state icin yeni uyari uretmez', uyarilar.length === 3 && adres.href === callback);

T.H('Eslesmeyen, suresi dolan ve eksik state');
const gecersizYollar = ['?code=yetki-kodu&state=suresi-doldu', '?code=yetki-kodu&state=uyusmayan01', '?code=yetki-kodu'];
await oauthStateKaydet('suresi-doldu', verifier, Date.now() - 10 * 60 * 1000);
for (const yol of gecersizYollar) {
  const onceki = uyarilar.length;
  sogukAcilis(yol);
  const e = ekranKur();
  e.ac();
  await goreviIlerlet();
  e.kapat();
  sogukAcilis(yol);
  e.ac();
  await goreviIlerlet();
  T.ok(yol + ' icin tek iptal uyarisi', uyarilar.length === onceki + 1 && uyarilar.at(-1) === 'loginCanceled'
    && istekler.length === 1 && adres.href === callback && uyariAdresleri.at(-1) === callback);
}
sogukAcilis('?code=baska-kod');
ekranKur().ac();
await goreviIlerlet();
T.ok('State olmadan farkli sorgu ayri bir donus sayilir', uyarilar.length === 7 && istekler.length === 1);
const izYazilari = JSON.stringify([...sekmeYazilari, ...yeniSekmeYazilari]);
T.ok('Sekme deposuna yetki kodu, verifier veya ham sorgu yazilmaz', sekmeYazilari.length > 0 && yeniSekmeYazilari.length > 0
  && ['yetki-kodu', 'farkli-kod', 'baska-kod', donusState.padEnd(43, 'v'), verifier, 'access_denied'].every((sir) => !izYazilari.includes(sir)));

T.H('Erisilemeyen sekme deposu');
const kapaliDepoSekmesi = { ...window, get sessionStorage() { throw new Error('Depo erişilemez'); } };
await oauthStateKaydet('kapali-depo-state', verifier);
const kapaliDepoYolu = '?code=kapali-depo-kodu&state=kapali-depo-state#eski';
sogukAcilis(kapaliDepoYolu);
const kapaliDepoEkrani = ekranKur(kapaliDepoSekmesi);
kapaliDepoEkrani.ac(guncelGiris);
await goreviIlerlet();
T.ok('Depo erisim hatasi girisi engellemez', girisler.length === 2 && istekler.length === 2
  && uyarilar.length === 7 && adres.pathname === '/explore');
kapaliDepoEkrani.kapat();
sogukAcilis(kapaliDepoYolu);
kapaliDepoEkrani.ac();
await goreviIlerlet();
T.ok('Depo erisim hatasinda bellek yeniden kurulan ekrani korur', girisler.length === 2
  && istekler.length === 2 && uyarilar.length === 7 && adres.href === callback);

T.H('Kod ve iletisim hatalari');
for (const [sunucuKodu, metin] of [['kod_gecersiz', 'loginTokenError'], ['ag', 'communicationError']]) {
  const bekleyen = bekleyenYanit();
  agYaniti = () => bekleyen.soz;
  await oauthStateKaydet('hata-state-' + sunucuKodu, verifier);
  const hataYolu = '?code=hata-kodu&state=hata-state-' + sunucuKodu + '#eski';
  sogukAcilis(hataYolu);
  const e = ekranKur();
  e.ac();
  await goreviIlerlet();
  e.ciz(onGiris, (key) => 'guncel:' + key);
  const onceki = uyarilar.length;
  temizlemeHatasi = sunucuKodu === 'ag';
  bekleyen.reddet({ response: { data: { code: sunucuKodu } } });
  await bosalt();
  T.ok(sunucuKodu + ' yanitindan sonra temizleme gorevi beklenir',
    adres.href === callback + hataYolu && uyarilar.length === onceki && zaman.sureler().join() === '0');
  await goreviIlerlet();
  T.ok(sunucuKodu + ' guncel ceviriyle bir kez gosterilir', uyarilar.length === onceki + 1
    && uyarilar.at(-1) === 'guncel:' + metin && uyariAdresleri.at(-1) === (temizlemeHatasi ? callback + hataYolu : callback));
  temizlemeHatasi = false;
}
agYaniti = () => tokenYaniti;
T.ok('Kod ve iletisim hatalari ek giris veya uyari uretmez', girisler.length === 2 && istekler.length === 4 && uyarilar.length === 9);

T.H('Bekleyen temizleme ekrandan ve adresten ayrilinca iptal olur');
const yazmaSayisi = parametreYazilari.length;
sogukAcilis(basariYolu);
const ayrilanEkran = ekranKur(yeniSekme);
ayrilanEkran.ac();
ayrilanEkran.kapat();
await goreviIlerlet();
T.ok('Ekran ayrilinca planlanan temizleme calismaz', parametreYazilari.length === yazmaSayisi && adres.href === callback + basariYolu);
sogukAcilis(basariYolu);
ekranKur(yeniSekme).ac();
adreseGit('/explore?tur=film#secim');
await goreviIlerlet();
T.ok('Adres degisince temizleme yeni rotaya dokunmaz', parametreYazilari.length === yazmaSayisi
  && adres.href === 'https://kaymaktv.com/explore?tur=film#secim' && istekler.length === 4 && uyarilar.length === 9);

T.H('Web Trakt girisinin kapali oldugu ortamlar');
adreseGit('https://www.kaymaktv.com/settings?code=www-kod&state=www-state');
await oauthStateKaydet('www-state', verifier);
const www = ekranKur().ac();
await www().baslat(false);
await bosalt();
T.ok('www kokeninde web OAuth baslamaz ve callback tuketilmez', !www().etkin && istekSayisi === 4
  && istekler.length === 4 && await oauthStateTuket('www-state') === verifier);

platform.OS = 'android';
adreseGit('?code=yerel-kod&state=android-state');
await oauthStateKaydet('android-state', verifier);
const native = ekranKur().ac();
await native().baslat(false);
await bosalt();
T.ok('Native web OAuth istegi baslatmaz ve callback tuketmez', !native().etkin && istekSayisi === 4
  && istekler.length === 4 && await oauthStateTuket('android-state') === verifier);
T.bitir();
