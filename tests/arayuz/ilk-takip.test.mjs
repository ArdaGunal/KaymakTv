// ==========================================================================
// ARAYUZ - Ilk takip notu bir kez, bolum acma kurali (v1.0.4 UI, 2026-12-22)
// ==========================================================================
// Olcu CIHAZ degil HESAP: silip yukleyen ya da web'de eklemis kisi notu gormez.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tsLoader } from '../ts-test-loader.mjs';
import yardimci from '../yardimci.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const T = yardimci.baslat('ARAYUZ ILK TAKIP (v1.0.4)', { kokOneki: 'arayuz-ilk-takip-' });

const esit = (ad, gelen, beklenen) => T.ok(ad, gelen === beklenen, `beklenen ${beklenen}, gelen ${gelen}`);

/** zustand yerine: ayni sozlesme (getState / setState / kurucu), React'siz. */
const zustand = {
  create: (kur) => {
    let s;
    const set = (p) => { s = { ...s, ...(typeof p === 'function' ? p(s) : p) }; };
    s = kur(set, () => s);
    return Object.assign((sec) => (sec ? sec(s) : s), { getState: () => s, setState: set });
  },
};
const BOS = {
  watchedShows: [], watchedMovies: [], watchlistShows: [], watchlistMovies: [], favShows: [], favMovies: [],
  userRatingsShows: [], userRatingsMovies: [], userRatingsEpisodes: [], hiddenShowIds: [], hiddenMovieIds: [],
  ilkTurBitti: true, hasSyncError: false,
};

/** `disk` cihazdir: ayni diskle yeni ortam = uygulamayi yeniden acmak; bos disk = silip yuklemek. */
function cihaz(disk = new Map(), kutuphane = {}, faz = 'tamam') {
  let depoBozuk = false;
  let silmeBozuk = false;
  let oturum = 1;
  const kutu = zustand.create(() => ({ ...BOS, ...kutuphane }));
  const depo = {
    getItemAsync: async (k) => { if (depoBozuk) throw new Error('depo'); return disk.get(k) ?? null; },
    setItemAsync: async (k, v) => { if (depoBozuk) throw new Error('depo'); disk.set(k, v); },
    deleteItemAsync: async (k) => { if (silmeBozuk) throw new Error('silme'); disk.delete(k); },
  };
  const yukle = tsLoader(KOK, {
    zustand,
    '../utils/secureStorage': depo,
    '../../utils/secureStorage': depo,
    '../services/auth/sessionEpoch': { oturumKorumasiniAl: () => { const b = oturum; return () => b === oturum; } },
    '../store/aktarimStore': { useAktarimStore: { getState: () => ({ faz }) } },
    '../store/useLibraryStore': { useLibraryStore: kutu },
  });
  const { ilkTakipNotuyla } = yukle('utils/ilkTakip.ts');
  const { useIlkTakipStore } = yukle('store/ilkTakipStore.ts');
  const bekle = () => new Promise((r) => setTimeout(r, 0));
  return {
    kutu, useIlkTakipStore, disk, cik: () => { oturum++; }, bozDepo: () => { depoBozuk = true; },
    bozSilme: () => { silmeBozuk = true; }, yukleStore: () => yukle('store/ilkTakipStore.ts'),
    bolum: () => yukle('store/tracking/useTrackingStore.ts').useTrackingStore,
    /** Gercek dugme gibi: magaza once iyimser yazilir, sonra istek biter. Notu dondurur. */
    async takip(tur = 'show', { ekleniyor = true, hata = false, arada } = {}) {
      const alan = tur === 'show' ? 'watchlistShows' : 'watchlistMovies';
      await ilkTakipNotuyla(tur, ekleniyor, async () => {
        const onceki = kutu.getState()[alan];
        kutu.setState({ [alan]: ekleniyor ? [...onceki, {}] : [] });
        await bekle();
        arada?.();
        if (hata) { kutu.setState({ [alan]: onceki }); throw new Error('ag'); }
      }).catch(() => {});
      await bekle(); await bekle();
      const not = useIlkTakipStore.getState().gosterilen;
      useIlkTakipStore.getState().kapat();
      return not;
    },
  };
}

let c = cihaz();
esit('bos hesabin ilk takibinde not cikar', await c.takip(), 'show');
esit('ikinci takipte cikmaz', await c.takip(), null);
await c.takip('show', { ekleniyor: false });
esit('birakip yeniden takip edince cikmaz', await c.takip(), null);
esit('ayni cihazda yeniden acilinca, hesap bosaltilmis olsa da cikmaz', await cihaz(c.disk).takip(), null);
esit('ilk takip filmse film notu', await cihaz().takip('movie'), 'movie');

esit('silip yukledi: hesapta takip var, cikmaz', await cihaz(new Map(), { watchlistShows: [{}] }).takip(), null);
esit('web de film eklemis, cikmaz', await cihaz(new Map(), { watchlistMovies: [{}] }).takip(), null);
esit('yalniz izleme gecmisi var, cikmaz', await cihaz(new Map(), { watchedShows: [{}] }).takip(), null);
esit('yalniz birakilan dizisi var, cikmaz', await cihaz(new Map(), { hiddenShowIds: [1] }).takip(), null);
esit('sunucu turu bitmedi: bos kutuphane kanit degil', await cihaz(new Map(), { ilkTurBitti: false }).takip(), null);
esit('sunucu turu dustu: kanit degil', await cihaz(new Map(), { hasSyncError: true }).takip(), null);
for (const faz of ['kontrol', 'suruyor', 'ag_bekleniyor', 'baska_cihaz', 'ertelendi']) {
  esit('Trakt aktarimi bitmedi (' + faz + '), cikmaz', await cihaz(new Map(), {}, faz).takip(), null);
}

c = cihaz();
esit('takip yazilamadiysa cikmaz', await c.takip('show', { hata: true }), null);
esit('sonraki basarili ilk takipte cikar', await c.takip(), 'show');
c = cihaz();
esit('istek yoldayken hesap degisti, cikmaz', await c.takip('show', { arada: c.cik }), null);
c = cihaz(); c.bozDepo();
esit('kayit tutulamiyorsa hic cikmaz (tekrar tekrar cikmasin)', await c.takip(), null);

// --- Cikista kayit silinir (K-36), sure dolumunda kalir ---
c = cihaz();
await c.takip();
esit('not gosterildi, kayit cihazda', c.disk.has('kaymak_ilk_takip_notu_v1'), true);
c.useIlkTakipStore.setState({ gosterilen: 'movie' });
const { ilkTakipKaydiniSil } = c.yukleStore();
await ilkTakipKaydiniSil();
esit('cikista kayit silinir', c.disk.has('kaymak_ilk_takip_notu_v1'), false);
esit('cikista bellekteki not da silinir', c.useIlkTakipStore.getState().gosterilen, null);
esit('cikistan sonra yeni hesabin ilk takibinde not yine cikar', await cihaz(c.disk).takip(), 'show');
c = cihaz(); await c.takip(); c.bozSilme();
let atti = false;
try { await c.yukleStore().ilkTakipKaydiniSil(); } catch { atti = true; }
esit('silme hatasi cikisi durdurmaz', atti, false);
{
  const fs = await import('node:fs');
  const auth = fs.readFileSync(path.join(KOK, 'context/AuthContext.tsx'), 'utf8');
  const govde = auth.slice(auth.indexOf('const removeKeys = async'), auth.indexOf('removeKeysRef.current = removeKeys;'));
  const cikisDali = govde.slice(govde.indexOf('if (neden === "cikis") {'), govde.indexOf('} else {'));
  const sureDali = govde.slice(govde.indexOf('} else {'), govde.indexOf('});'));
  esit('merkezi cikis temizligi (removeKeys «cikis») kaydi siler', cikisDali.includes('await ilkTakipKaydiniSil();'), true);
  esit('oturum suresi dolunca (yerel veri korunur) silinmez', sureDali.includes('ilkTakipKaydiniSil'), false);
  esit('baska yerde ayri temizlik yolu yok', auth.split('ilkTakipKaydiniSil(').length - 1, 1);
}

// --- Henuz Baslanmadi bolumu ---
const kapaliMi = (s) => s.getState().collapsed.notStarted;
c = cihaz();
let s = c.bolum();
s.getState().tekBolumuAc('notStarted');
esit('kayit okunmadan bolum acilmaz', kapaliMi(s), true);
await s.getState().hydrate();
s.getState().tekBolumuAc('notStarted');
esit('tek dolu bolum acilir', kapaliMi(s), false);
s.getState().toggle('notStarted');
s.getState().tekBolumuAc('notStarted');
esit('kullanici kapattiysa acilmaz', kapaliMi(s), true);
s = cihaz(c.disk).bolum();
await s.getState().hydrate();
s.getState().tekBolumuAc('notStarted');
esit('yeniden acilista da kullanicinin tercihi durur', kapaliMi(s), true);
c = cihaz(new Map([['kaymak_tracking_collapsed_v2', '{"upNext":true,"paused":false,"notStarted":true}']]));
s = c.bolum();
await s.getState().hydrate();
esit('eski surumun kaydi okunur', JSON.stringify(s.getState().collapsed), '{"upNext":true,"paused":false,"notStarted":true}');

T.bitir();
