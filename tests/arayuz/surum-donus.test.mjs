import { createRequire } from 'node:module';
import { tsLoader } from '../ts-test-loader.mjs';
import yardimci from '../yardimci.js';
import { beklet, ekranOrtami, root } from './ekran-ortami.mjs';

const T = yardimci.baslat('K-71: SURUM DONUSU, AYAR TAZELEME VE BANT', { kokOneki: 'surum-donus-' });
const { surumDenetimi } = tsLoader(root)('features/versionGate/services/surumDenetimi.ts');
const kayit = (minRequiredBuild) => ({ minRequiredBuild, updateUrl: 'https://ornek.invalid' });
const ayar = (min, latest) => ({ ...kayit(min), latestBuild: latest, storeUpdateUrl: null });
const dakika15 = 900_000;

function cihaz({ ilk = null, kurulu = 12, silme } = {}) {
  let saat = 0;
  let disk = ilk;
  let silinen = 0;
  const istekler = [];
  const denetim = surumDenetimi({
    simdi: () => saat,
    kurulu,
    oku: async () => disk,
    yaz: async (yeni) => { disk = yeni; },
    sil: async () => { silinen++; await silme?.soz; disk = null; },
    getir: (kaynak) => {
      const bekleyen = beklet();
      istekler.push({ kaynak, ...bekleyen });
      return bekleyen.soz;
    },
  });
  const ilerle = (ms) => { saat += ms; };
  const don = (ms = 15000) => {
    denetim.arkayaGitti();
    ilerle(ms);
    return denetim.oneGeldi();
  };
  const otur = () => new Promise((r) => setImmediate(r));
  const ac = async (yanit = null) => {
    const acilis = denetim.basla();
    await otur();
    istekler[0].coz(yanit);
    await acilis;
  };
  return {
    denetim, don, ilerle, istekler, ac, otur,
    durum: () => denetim.durum().durum,
    disk: () => disk,
    silinen: () => silinen,
  };
}

T.H('Arka planda kalma ve son deneme araligi');
{
  const c = cihaz();
  await c.ac(kayit(13));
  T.ok('Acilis sorgusu yeni engeli kaydeder, ekrani kesmez', c.durum() === 'ok' && c.disk().minRequiredBuild === 13);
  c.ilerle(dakika15);
  c.denetim.etkinligiAskida();
  c.ilerle(15000);
  c.denetim.oneGeldi();
  T.ok('15 sn inactive arka plan sayilmaz', c.durum() === 'ok' && c.istekler.length === 1);
  c.don(14900);
  T.ok('14,9 sn background: karar ve istek degismez', c.durum() === 'ok' && c.istekler.length === 1);
  c.denetim.arkayaGitti();
  c.ilerle(14900);
  c.denetim.etkinligiAskida();
  c.ilerle(100);
  c.denetim.oneGeldi();
  T.ok('Background sonrasi inactive suresi 15 sn esigine eklenmez', c.durum() === 'ok' && c.istekler.length === 1);
  c.denetim.arkayaGitti();
  c.ilerle(15000);
  c.denetim.etkinligiAskida();
  const donus = c.denetim.oneGeldi();
  T.ok('Tam 15 sn background: eldeki engel agdan once ve yeni sorgu', c.durum() === 'blocked'
    && c.istekler.length === 2 && c.istekler[1].kaynak === 'donus');
  c.istekler[1].coz(null);
  await donus;
}
{
  const c = cihaz();
  await c.ac(kayit(13));
  c.ilerle(dakika15 - 15001);
  c.don();
  T.ok('15 dk eksi 1 ms: eldeki engel uygulanir, sorgu yok', c.durum() === 'blocked' && c.istekler.length === 1);
}
{
  const c = cihaz();
  await c.ac();
  c.ilerle(dakika15 - 15000);
  const donus = c.don();
  T.ok('Tam 15 dk: acilista dusen istekten sonra yeniden sorulur', c.istekler.length === 2);
  c.istekler[1].dus(new Error('ag yok'));
  await donus;
  c.ilerle(dakika15 - 15001);
  c.don();
  T.ok('Dusen donus sorgusu 15 dk dolmadan yinelenmez', c.istekler.length === 2 && c.durum() === 'ok');
  c.ilerle(-2 * dakika15);
  const geriSaat = c.don();
  T.ok('Saat geri alinirsa sorgulanabilir', c.istekler.length === 3);
  c.istekler[2].coz(null);
  await geriSaat;
}
{
  const c = cihaz();
  const acilis = c.denetim.basla();
  await c.otur();
  T.ok('Basla tekrar cagrilinca ayni acilis surer', c.denetim.basla() === acilis);
  c.ilerle(dakika15);
  c.don();
  T.ok('Suren acilisla baska sorgu baslamaz', c.istekler.length === 1);
  c.istekler[0].coz(null);
  await acilis;
}

T.H('Donusun ilk 3 saniyesi');
for (const [ms, beklenen] of [[2999, 'blocked'], [3000, 'blocked'], [3001, 'ok']]) {
  const c = cihaz();
  await c.ac();
  c.ilerle(dakika15);
  const donus = c.don();
  c.ilerle(ms);
  c.istekler[1].coz(kayit(13));
  await donus;
  T.ok(`${ms} ms: karar ${beklenen}, sinir diske yazilir`, c.durum() === beklenen && c.disk().minRequiredBuild === 13);
  if (beklenen === 'ok') {
    c.don();
    T.ok('Gec gelen engel sonraki donuste yeni sorgu beklemez', c.durum() === 'blocked' && c.istekler.length === 2);
  }
}
for (const durum of ['background', 'inactive', 'kisa gidip geldi']) {
  const c = cihaz();
  await c.ac();
  c.ilerle(dakika15);
  const donus = c.don();
  c.ilerle(100);
  if (durum === 'inactive') c.denetim.etkinligiAskida();
  else c.denetim.arkayaGitti();
  if (durum === 'kisa gidip geldi') c.denetim.oneGeldi();
  c.istekler[1].coz(kayit(13));
  await donus;
  T.ok(`Hizli yanit (${durum}): ekran kesilmez, sinir kaydedilir`, c.durum() === 'ok' && c.disk().minRequiredBuild === 13);
}
{
  const c = cihaz();
  await c.ac();
  c.ilerle(dakika15);
  const donus = c.don();
  c.ilerle(dakika15);
  c.don();
  T.ok('Suren donus istegi varken yeni donus ikinci istek acmaz', c.istekler.length === 2);
  c.istekler[1].coz(null);
  await donus;
}

T.H('Cihaz kaydi ve gevseme');
{
  const ilk = kayit(13);
  const c = cihaz({ ilk });
  await c.ac();
  T.ok('Ag yokken kayitli engel ve kayit korunur', c.durum() === 'blocked' && c.disk() === ilk && c.silinen() === 0);
  c.ilerle(dakika15);
  const dusen = c.don();
  c.istekler[1].coz(null);
  await dusen;
  T.ok('Dusen donus sorgusu engeli ve kaydi degistirmez', c.durum() === 'blocked' && c.disk() === ilk);
  c.ilerle(dakika15);
  const gevseme = c.don();
  c.ilerle(3001);
  c.denetim.arkayaGitti();
  c.istekler[2].coz(kayit(null));
  await gevseme;
  T.ok('Sinir kalkinca gec ve arka planda gelen yanit bile engeli acar', c.durum() === 'ok' && c.disk().minRequiredBuild === null);
}
{
  const c = cihaz({ ilk: kayit(13) });
  await c.ac();
  c.ilerle(dakika15);
  const donus = c.don();
  c.ilerle(3001);
  c.istekler[1].coz(kayit(12));
  await donus;
  T.ok('Sinir kurulu yapiya dusunce gec yanit bile engeli acar', c.durum() === 'ok' && c.disk().minRequiredBuild === 12);
}
{
  const silme = beklet();
  const c = cihaz({ ilk: kayit(12), kurulu: 12, silme });
  const acilis = c.denetim.basla();
  await c.otur();
  T.ok('Guncellenen yapi hemen acilir ve eski kayit silinir', c.durum() === 'ok' && c.silinen() === 1 && c.istekler.length === 0);
  silme.coz();
  await c.otur();
  T.ok('Acilis sorgusu basladiginda eski kayit silinmis', c.disk() === null && c.istekler.length === 1);
  c.istekler[0].coz(kayit(14));
  await acilis;
  T.ok('Silme tamamlandiktan sonra sunucu sonucu kalir', c.disk().minRequiredBuild === 14 && c.durum() === 'ok');
}
{
  const ilk = kayit(12);
  const c = cihaz({ ilk, kurulu: null });
  await c.ac();
  T.ok('Kurulu yapi bilinmiyorsa basarili olmayan sorgu kaydi korur', c.durum() === 'ok' && c.silinen() === 0 && c.disk() === ilk);
}

T.H('Ayar deposu ve zorunlu bant');
const zustand = createRequire(import.meta.url)('zustand');
const React = createRequire(import.meta.url)('react');
const sorgular = [];
const temizlik = [];
const ortam = ekranOrtami({ after: (f) => temizlik.push(f) }, { sahte: {
  zustand,
  '../features/versionGate/services/appSettingsApi': {
    getAppSettings: () => {
      const sorgu = beklet();
      sorgular.push(sorgu);
      return sorgu.soz;
    },
  },
  'expo-application': { nativeBuildVersion: '12', nativeApplicationVersion: '999' },
  '@react-native-async-storage/async-storage': { default: {
    getItem: () => {
      const okuma = beklet();
      ertelemeOkumalari.push(okuma);
      return okuma.soz;
    },
    setItem: async (...args) => ertelemeYazilari.push(args),
  } },
  'react-native-reanimated': {
    default: { View: ({ children }) => children },
    useSharedValue: (value) => React.useRef({ value }).current,
    useAnimatedStyle: (f) => f(),
    withSpring: (value) => value,
    withTiming: (value) => value,
  },
} });
ortam.native.Platform.OS = 'android';
const ertelemeOkumalari = [], ertelemeYazilari = [];
const store = ortam.load('store/appSettingsStore.ts').useAppSettingsStore;
const { fetchSettings, refreshSettings } = store.getState();
const ilkAyar = ayar(null, 13);
const ilkOkuma = fetchSettings();
sorgular[0].coz(ilkAyar);
await ilkOkuma;
T.ok('fetchSettings ilk okumadan sonra bellekten doner', await fetchSettings() === ilkAyar && sorgular.length === 1);
const tazeleme = refreshSettings();
const eszamanli = refreshSettings();
const tazelemeSirasinda = fetchSettings();
T.ok('Tazeleme bellege takilmaz, eszamanli cagrilar tek istek', tazeleme === eszamanli && sorgular.length === 2);
sorgular[1].coz(null);
T.ok('Null tazeleme eski ayari ve isFetched bilgisini korur', await tazeleme === null && await tazelemeSirasinda === null
  && store.getState().settings === ilkAyar && store.getState().isFetched);
const ayni = refreshSettings();
sorgular[2].coz(ayar(null, 13));
await ayni;
T.ok('Degismeyen ayar ayni nesne kalir (bant yanip sonmez)', store.getState().settings === ilkAyar);
const hatali = refreshSettings();
sorgular[3].dus(new Error('ag yok'));
T.ok('Hata atan tazeleme de eski ayari korur', await hatali === null && store.getState().settings === ilkAyar);

const { useSoftUpdate } = ortam.load('hooks/useSoftUpdate.ts');
const Bant = ortam.load('components/SoftUpdateBanner.tsx').default;
let bant;
function Bilesen() {
  bant = useSoftUpdate();
  return React.createElement(Bant);
}
const ayarla = (settings) => ortam.is(() => store.setState({ settings }));
const coz = (...degerler) => ortam.is(() => {
  for (const deger of degerler) ertelemeOkumalari.shift().coz(deger);
});
await ortam.goster(Bilesen);
T.ok('Istege bagli bant erteleme okumasi bekler', !bant.showBanner && ertelemeOkumalari.length === 2);
const eskiErtele = bant.onSnooze;
await ayarla(ayar(13, 14));
T.ok('Zorunlu bant acilir ve tek guncelleme dugmesi gosterir', bant.showBanner && bant.mandatory
  && ortam.metin() === 'mandatoryUpdateMessagemandatoryUpdateButton' && ertelemeOkumalari.length === 2);
await ortam.is(async () => { await bant.onSnooze(); await eskiErtele(); });
T.ok('Zorunluyken erteleme cagrilari etki etmez', bant.showBanner && ertelemeYazilari.length === 0);
await ayarla(ayar(null, 14));
T.ok('Zorunludan istege bagliya gecince erteleme yeniden okunur', !bant.showBanner && ertelemeOkumalari.length === 4);
await coz(null, null);
T.ok('Eski istege bagli okuma yeni karari ezmez', !bant.showBanner);
await coz(String(Date.now() + 60000), String(Date.now() + 60000));
T.ok('Guncel erteleme istege bagli bandi gizler', !bant.showBanner);
await ayarla(ayar(null, 15));
await coz(null, null);
T.ok('Istege bagli bant kendi metni ve iki dugmesiyle gorunur', bant.showBanner && !bant.mandatory
  && ortam.metin() === 'softUpdateMessageremindLaterupdateNow');
const tikAni = Date.now();
await ortam.bas('remindLater');
const [anahtar, bitis] = ertelemeYazilari[0] ?? [];
T.ok('Sonra dugmesi istege bagli bandi 5 saat erteler', anahtar === 'soft_update_snoozed_until'
  && Number(bitis) >= tikAni + 5 * 3600000 && Number(bitis) <= Date.now() + 5 * 3600000);
await ayarla(ayar(null, 14));
await coz(bitis, bitis);
T.ok('Kaydedilen erteleme bandi kapali tutar', !bant.showBanner);
await ayarla(ayar(13, null));
T.ok('Erteleme zorunlu banda uygulanmaz', bant.showBanner && bant.mandatory);
await ayarla(ayar(null, null));
T.ok('Sinirlar kalkinca bant kapanir', !bant.showBanner && !bant.mandatory && ortam.metin() === '');

for (const temizle of temizlik) await temizle();
T.bitir();
