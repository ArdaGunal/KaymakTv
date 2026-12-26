// HIZ-PAKETI A sınamalarının ortamı: gerçek kütüphane mağazası, gerçek loadCache / fetchFreshData / kaymakSync,
// gerçek bitisAniStore ve useMoviesDashboardData; sahte disk (AsyncStorage) ve elle sürülen ağ.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { tsLoader } from '../ts-test-loader.mjs';

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL('../..', import.meta.url));
export const KAYMAK = 'kaymak_session_v1.A';
export const TRAKT = 'trakt-token-A';
export const ertele = () => { let coz, red; const p = new Promise((a, b) => { coz = a; red = b; }); return { p, coz, red }; };
export const tur = async (n = 8) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };

/** Ham izleme listesi / takvim filmi. `gelecek` → 2031 çıkışlı (Yaklaşanlar), yoksa 2020 (İzleme Listesi). */
export const film = (id, gelecek = false) => ({
  movie: { title: 'Film ' + id, year: gelecek ? 2031 : 2020, released: gelecek ? '2031-05-01' : '2020-05-01', ids: { trakt: id, tmdb: 1000 + id } },
});

export const bosYanit = (ek = {}) => ({
  success: true, diziler: [], filmler: [], puanDiziler: [], puanFilmler: [], puanBolumler: [],
  izlemeListesiDiziler: [], izlemeListesiFilmler: [], favoriDiziler: [], favoriFilmler: [], gizliDiziler: [], gizliFilmler: [], ...ek,
});

/** Sahte AsyncStorage: `okumaKapisi` verilirse multiGet onu bekler (yavaş disk). */
function sahteDisk() {
  const veri = new Map();
  const d = {
    veri,
    okumaKapisi: null,
    async getItem(k) { return veri.get(k) ?? null; },
    async setItem(k, v) { veri.set(k, v); },
    async multiSet(c) { for (const [k, v] of c) veri.set(k, v); },
    async multiGet(ks) { if (d.okumaKapisi) await d.okumaKapisi; return ks.map((k) => [k, veri.get(k) ?? null]); },
    async getAllKeys() { return [...veri.keys()]; },
    async multiRemove(ks) { for (const k of ks) veri.delete(k); },
    async removeItem(k) { veri.delete(k); },
  };
  return d;
}

/** `ag.sync` / `ag.takvim` / `ag.trakt`: her çağrı için o anki işlev çağrılır (varsayılan: bekleyen söz). */
export function filmOrtami() {
  const disk = sahteDisk();
  const ag = { sync: () => new Promise(() => {}), takvim: () => new Promise(() => {}), kaymakMi: true, trakt: () => new Promise(() => {}) };
  const bitisKanca = {};
  const etkin = new Set();
  const load = tsLoader(root, {
    zustand: require('zustand'),
    '@react-native-async-storage/async-storage': { default: disk },
    'react-native': {
      Platform: { OS: 'android' }, UIManager: {},
      LayoutAnimation: { Types: {}, Properties: {}, configureNext() {} },
    },
    react: { useMemo: (f) => f() },
    'react-i18next': { useTranslation: () => ({ t: (k) => k }) },
    '../locales': { default: { t: (k) => k, language: 'tr' } },
    '../../locales': { default: { t: (k) => k } },
    '../../utils/confirmDialog': { notify: () => {} },
    '../api/library': {
      syncLibrary: () => ag.sync(), fetchTakvim: () => ag.takvim(), kaymakKullanicisiMi: async () => ag.kaymakMi,
    },
    './emniyetAgi': { sezonsuzlariTamamla: async () => {} },
    '../api/traktClient': { isKaymakSessionToken: (t) => typeof t === 'string' && t.startsWith('kaymak_session_v1.') },
    '../auth/oturumDenetimi': { oturumHalaBuMu: async () => true },
    '../../utils/cacheTTL': { CACHE_TTL: { SYNC_INTERVAL: 600000 } },
    '../../utils/errorLog': { logError: () => {} },
    '../traktApi': { getWatchedShows: () => ag.trakt(), getWatchedMovies: () => ag.trakt() },
    '../api/requestQueue': { requestQueue: { enqueue: (is) => is() } },
    './traktIlerlemeTazele': { traktIlerlemeTazele: () => new Promise(() => {}) },
    // Kanca gerçek; yalnız zustand seçicisi React dışında doğrudan durumdan okunur.
    '../store/bitisAniStore': bitisKanca,
  }, {
    // Emniyet turunun 5 dk kilit zaman aşımı ve bitiş anı süreleri sınama sürecini açık tutmasın.
    // Etkin zamanlayıcılar sayılır (K2: oturum değişince bitiş anı zamanlayıcıları da silinir).
    setTimeout: (f, ms, ...a) => {
      const t = setTimeout(() => { etkin.delete(t); f(...a); }, ms);
      t.unref?.();
      etkin.add(t);
      return t;
    },
    clearTimeout: (t) => { etkin.delete(t); clearTimeout(t); },
  });
  const O = load('services/auth/sessionEpoch.ts');
  const { useLibraryStore } = load('store/useLibraryStore.ts');
  const B = load('store/bitisAniStore.ts');
  Object.assign(bitisKanca, B, { useBitisAniStore: (sec) => sec(B.useBitisAniStore.getState()) });
  const F = load('services/library/fetchers.ts');
  const { useMoviesDashboardData } = load('hooks/useMoviesDashboardData.ts');
  const { groupByDateGroup } = load('utils/groupByDateGroup.ts');
  const I = load('utils/filmIskeleti.ts');
  const magaza = () => useLibraryStore.getState();

  /**
   * Telefon ekranının bileşimi (screens/MoviesMobile.tsx): sekme başına 'iskelet' | 'hata' | 'bos' | 'liste'.
   * `kutuphaneHazir` = ilk tur bitti (useKutuphaneHazir'in 10 sn üst sınırı bu sınamalarda dolmaz).
   */
  function ekran(oturumVar = true) {
    const s = magaza();
    const { watchlistMoviesList, upcomingMovies } = useMoviesDashboardData(
      oturumVar ? s.watchlistMovies : [], oturumVar ? s.calendarMovies : [], 'tr', s.hiddenMovieIds);
    const gruplu = groupByDateGroup(upcomingMovies);
    const ortak = { isMoviesLoading: s.isMoviesLoading, kutuphaneHazir: s.ilkTurBitti, oturumVar };
    const hata = { isMoviesLoading: s.isMoviesLoading, hasSyncError: s.hasSyncError, aktarimSuruyor: false };
    const sekme = (ad, liste) => {
      const listeBos = liste.length === 0;
      if (I.filmIskeletiMi({ listeBos, ...ortak })) return 'iskelet';
      if (I.filmHataEkraniMi({ sekme: ad, listeBos, ...hata })) return 'hata';
      return listeBos ? 'bos' : 'liste';
    };
    return {
      izleme: sekme('izleme', watchlistMoviesList), yaklasan: sekme('yaklasan', gruplu),
      izlemeIdleri: Array.from(watchlistMoviesList, (f) => f.id), yaklasanIdleri: Array.from(upcomingMovies, (f) => f.id),
      hazir: s.ilkTurBitti,
    };
  }

  /** Diske ham liste koyar (kayıtlı önbellek). */
  function diskeKoy({ izleme = [], takvim = [] }) {
    disk.veri.set('@trakt_lib_watchlistMovies', JSON.stringify(izleme));
    disk.veri.set('@trakt_lib_calendarMovies', JSON.stringify(takvim));
  }

  /** Her mağaza değişiminde ekranı kaydeder. */
  function izle() {
    const kayit = [];
    const birak = useLibraryStore.subscribe(() => kayit.push(ekran()));
    return { kayit, birak };
  }

  return { O, F, B, I, disk, ag, magaza, ekran, diskeKoy, izle, useLibraryStore, etkinZamanlayici: () => etkin.size };
}
