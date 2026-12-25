// P2 kuyruk testlerinin dunyasi: GERCEK motor, tasima, runtime, serit ve kimlik secimi; ag, disk ve saat taklit.
// Worker taklidi: Kaymak belgesi Trakt'a sorulmadan gecer; Trakt erisimi Trakt'in o anki durumuna baglidir.
import { tsLoader } from '../ts-test-loader.mjs';
import { tamYanit } from './kutuphane-yaniti.mjs';

export const SAHIP = '11111111-1111-4111-8111-111111111111';
export const BASKASI = '22222222-2222-4222-8222-222222222222';
export const belge = (sub, sv = 1) => 'kaymak_session_v1.b.' + Buffer.from(JSON.stringify({ sub, sv, iat: 1766600000, exp: 1798136000 })).toString('base64url') + '.imza';
export const AT = '2026-12-20T20:00:00.123Z';
export const film = (mediaId, watchedAt = AT) => ({ mediaType: 'movie', mediaId, watchedAt, parts: [{}] });
export const bolumler = (mediaId, season, episodes, watchedAt = AT) => ({ mediaType: 'show', mediaId, watchedAt, parts: [{ season, episodes }] });
const gunluk = 'kaymak-watched-outbox-v1:' + SAHIP;

const hata = (status, headers = {}) => Object.assign(new Error('http ' + status), { response: { status, headers, data: {} } });

/** `d` = paylasilan dis dunya (disk, saat, sunucular); `surec()` uygulamayi acar (yeniden acilis = yeni surec). */
export function dunya(root, kaynaklar = {}) {
  const d = {
    simdi: Date.parse('2026-12-25T10:00:00Z'), disk: new Map(), kaymakOturum: belge(SAHIP), gecerliSv: 1,
    trakt: null, traktKimlik: null, worker: null, istekler: [], kaymakta: new Set(), traktta: new Set(),
    traktKapisi: null, okuma: () => tamYanit(), yenileme: async () => {}, yenilenen: 0, sahip: SAHIP,
  };
  const anahtar = (govde) => JSON.stringify(govde.trakt);
  const cagri = async (yontem, url, govde) => {
    d.istekler.push({ yontem, url, govde, an: d.simdi });
    if (url.startsWith('https://worker.invalid')) {
      if (d.worker) throw d.worker();
      const kimlik = govde.traktAccessToken;
      const sahipli = kimlik.startsWith('kaymak_session_v1.');
      if (sahipli) {
        const yuk = JSON.parse(Buffer.from(kimlik.split('.')[2], 'base64url').toString());
        if (yuk.sv !== d.gecerliSv) throw hata(401);
        if (yuk.sub !== govde.beklenenSahip) throw hata(412);
      } else if (d.traktKimlik) throw hata(d.traktKimlik === 401 ? 401 : 503);
      if (url.endsWith('/library/watched')) { d.kaymakta.add(anahtar(govde)); return { data: { success: true, yazilan: 1 }, headers: {} }; }
      if (url.endsWith('/library/hidden')) { d.kaymakta.add(anahtar(govde)); return { data: { success: true }, headers: {} }; }
      return { data: d.okuma(), headers: {} };
    }
    if (d.traktKapisi) await d.traktKapisi;
    if (d.trakt) throw d.trakt();
    if (yontem === 'GET') return { data: [], headers: { 'x-pagination-page-count': '1' } };
    d.traktta.add(JSON.stringify(govde));
    const say = (l, k) => (l ?? []).reduce((n, x) => n + (k ? x.seasons[0].episodes.length : 1), 0);
    return { data: { added: { movies: say(govde.movies), episodes: say(govde.shows, true) } }, headers: {} };
  };
  /** `ek`: mutasyon testlerinin ek taklitleri. */
  d.surec = (token = 'trakt-erisimi', ek = {}, gercek = []) => {
    const durum = { ready: false, pendingCount: 0, pendingShowIds: [], hasError: false, failedIds: [], saveError: false, traktBekleyen: 0 };
    const gizliDurum = { ready: false, pendingCount: 0, hasError: false, saveError: false };
    const depo = (o) => ({ getState: () => o, setState: (y) => { Object.assign(o, y); } });
    const ayarlar = Object.fromEntries(['setShowProgressMap', 'setWatchedShows', 'setWatchedMovies', 'setWatchlistShows',
      'setWatchlistMovies', 'setHiddenShowIds', 'setHiddenMovieIds'].map((k) => [k, () => {}]));
    const kutuphane = { showProgressMap: {}, watchedShows: [], watchedMovies: [], watchlistShows: [], watchlistMovies: [],
      hiddenShowIds: [], hiddenMovieIds: [], ...ayarlar };
    const s = { durum, gizliDurum, token, uyari: [] };
    const taklit = {
      axios: { default: { post: (u, g) => cagri('POST', u, g), get: (u) => cagri('GET', u) } },
      '@react-native-async-storage/async-storage': { default: {
        getItem: async (k) => d.disk.get(k) ?? null,
        setItem: async (k, v) => { if (d.diskYaz) await d.diskYaz(k, v); d.disk.set(k, v); },
        getAllKeys: async () => [...d.disk.keys()],
        multiSet: async (ps) => { for (const [k, v] of ps) d.disk.set(k, v); },
        multiRemove: async (ks) => { for (const k of ks) d.disk.delete(k); },
      } },
      '../../../features/feed/services/userBlocks': { getMySupabaseUserId: async () => d.sahip },
      '../../utils/secureStorage': { getItemAsync: async () => d.kaymakOturum },
      '../../api/traktClient': { isKaymakSessionToken: (t) => t.startsWith('kaymak_session_v1.'), TRAKT_CLIENT_ID: 'x',
        refreshAccessToken: async () => { d.yenilenen++; return d.yenileme(s); } },
      '../utils': { CACHE_KEYS: {}, safeStorageSet: async () => {}, persistShowProgressMap: () => {} },
      '../../../store/useLibraryStore': { useLibraryStore: { getState: () => kutuphane } },
      '../../../store/watchedOutboxStore': { useWatchedOutboxStore: depo(durum) },
      '../../../store/hiddenOutboxStore': { useHiddenOutboxStore: depo(gizliDurum) },
      '../../../utils/errorLog': { logWarning: (ad) => { s.uyari.push(ad); }, logError: (ad) => { s.uyari.push(ad); } },
      ...ek,
    };
    for (const ad of gercek) delete taklit[ad];
    const load = tsLoader(root, taklit, { atob: globalThis.atob, TextDecoder, Uint8Array, Date: class extends Date {
      constructor(...a) { super(...(a.length ? a : [d.simdi])); }
      static now() { return d.simdi; }
    } }, kaynaklar);
    Object.assign(s, { load, kutuphane });
    s.kuyruk = load('services/library/outbox/runtime.ts');
    s.gizli = load('services/library/hiddenOutbox/runtime.ts');
    s.kusak = load('services/auth/sessionEpoch.ts');
    s.ac = async (t = s.token) => { s.token = t; await s.kuyruk.startWatchedOutbox(t); await dur(); };
    s.ekle = async (...isler) => { for (const is of isler) await s.kuyruk.queueWatched(is); };
    s.dene = async (ag) => { s.kuyruk.resumeWatchedOutbox(ag); await dur(); };
    /** `ms` boyunca uygulamanin 30 sn zamanlayicisi (ve istenirse daha sik tetik) calisir. */
    s.gecir = async (ms, adim = 30000) => { for (const son = d.simdi + ms; d.simdi < son;) { d.simdi += adim; await s.dene(); } };
    return s;
  };
  d.isler = () => JSON.parse(d.disk.get(gunluk) ?? '{"jobs":[]}').jobs;
  d.kayit = () => JSON.parse(d.disk.get(gunluk));
  d.say = (parca) => d.istekler.filter((i) => i.url.includes(parca)).length;
  d.traktIstekleri = () => d.istekler.filter((i) => i.url.startsWith('https://api.trakt.tv'));
  return d;
}
export const dur = async () => { for (let i = 0; i < 60; i++) await new Promise((r) => setImmediate(r)); };
export const trakt = (status, headers) => () => hata(status, headers);
export const agYok = () => new Error('Network Error');
