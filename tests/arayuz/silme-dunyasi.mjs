// K-94 testlerinin dünyası: eski-anahtar-dunyasi (GERÇEK istemci, kuyruk, mutasyonlar, mağaza) + iki tarafın
// izlemelerini gerçekten TUTAN sunucu. KaymakTV: `watched` ekle/sil (tumu, sonuncu, olayId, `beklenenSahip` 412,
// mezar taşı) ve `/library/sync`. Trakt: `sync/history` ekle/sil, her belge kendi hesabına yazar.
import { belge, dunya, dur, SAHIP } from './eski-anahtar-dunyasi.mjs';
import { tamYanit } from './kutuphane-yaniti.mjs';

export { dur, SAHIP };
export const BASKASI = '22222222-2222-4222-8222-222222222222';
export const A = 'A-trakt-erisimi', B = 'B-trakt-erisimi';
export const FILM = 7, DIZI = 4;
export const D1 = '2026-12-01T20:00:00.100Z', D2 = '2026-12-10T20:00:00.200Z', D3 = '2026-12-20T20:00:00.300Z';
const GUNLUK = 'kaymak-watched-outbox-v1:' + SAHIP;
const ms = (x) => new Date(x).toISOString();

export function kur(t, { oturum = 'trakt', kaymak = {}, trakt, taklit = {}, kaynaklar } = {}) {
  const d = dunya(t, { taklit, kaynaklar });
  /** `sahip → içerik → damga[]`; içerik `f7` (film) ya da `d4:1:2` (dizi:sezon:bölüm). */
  const taraf = (ilk) => new Map([[SAHIP, new Map(Object.entries(ilk).map(([k, v]) => [k, [...v]]))], [BASKASI, new Map([['f7', [D1, D2]], ['d4:1:2', [D1, D2]]])]]);
  const s = Object.assign(d, {
    kaymak: taraf(kaymak), trakt_: taraf(trakt ?? kaymak), mezar: new Set(), olaylar: new Map(), kapilar: [],
    /** Trakt'ın o anki hâli: `(istek) => durum | undefined`. */ traktDurumu: null, workerDurumu: null,
    erisimler: new Map([[A, SAHIP], ['A2-trakt-erisimi', SAHIP], [B, BASKASI]]),
    kasaErisimi: new Map([[SAHIP, A], [BASKASI, B]]),
  });
  const kimin = (anahtar) => s.erisimler.get(anahtar)
    ?? (anahtar?.startsWith('kaymak_session_v1.') ? JSON.parse(Buffer.from(anahtar.split('.')[2], 'base64url').toString()).sub : null);
  const eslesen = (harita, tr) => [...harita.keys()].filter((k) => tr.movieId !== undefined ? k === 'f' + tr.movieId
    : k.startsWith(`d${tr.showId}:${tr.season === undefined ? '' : tr.season + ':'}`)
      && (tr.episode === undefined || k.endsWith(':' + tr.episode)));
  const ekle = (harita, k, damga) => harita.set(k, [...(harita.get(k) ?? []), damga].sort());
  const watched = (g, sahip) => {
    const harita = s.kaymak.get(sahip);
    if (g.op === 'ekle') {
      const tr = g.trakt;
      const anahtarlar = tr.movieId !== undefined ? ['f' + tr.movieId] : (tr.episodes ?? [tr.episode]).map((e) => `d${tr.showId}:${tr.season}:${e}`);
      let yazilan = 0;
      for (const k of anahtarlar) {
        if ((harita.get(k) ?? []).includes(ms(g.watchedAt)) || s.mezar.has(`${sahip}|${k}|${ms(g.watchedAt)}`)) continue;
        ekle(harita, k, ms(g.watchedAt)); yazilan++;
      }
      return { data: { success: true, yazilan } };
    }
    const sil = (k, damgalar) => {
      const kalan = (harita.get(k) ?? []).filter((x) => !damgalar.includes(x));
      for (const x of damgalar) s.mezar.add(`${sahip}|${k}|${x}`);
      if (kalan.length) harita.set(k, kalan); else harita.delete(k);
      return damgalar.length;
    };
    if (g.olayId) { const o = s.olaylar.get(g.olayId); return { data: { success: true, silinen: sil(o.k, [ms(o.damga)]) } }; }
    if (g.sonuncu) {
      const [k] = eslesen(harita, g.trakt);
      const son = k && harita.get(k).at(-1);
      if (!son) return { data: { success: true, silinen: 0, geri_cekilen: 0, watchedAt: null } };
      return { data: { success: true, silinen: sil(k, [son]), geri_cekilen: 1, watchedAt: son.replace(/0*Z$/, '+00:00') } };
    }
    if (g.tumu !== true) return { durum: 400 };
    return { data: { success: true, silinen: eslesen(harita, { ...g.trakt, ...(g.trakt.episodes === '*' && { episode: undefined }) }).reduce((n, k) => n + sil(k, harita.get(k)), 0) } };
  };
  const ilerleme = (harita, id) => {
    const bolumler = [1, 2, 3].map((number) => { const p = harita.get(`d${id}:1:${number}`) ?? []; return { number, completed: p.length > 0, plays: p.length, last_watched_at: p.at(-1) ?? null }; });
    const son = bolumler.map((b) => b.last_watched_at).filter(Boolean).sort().at(-1) ?? null;
    return { aired: 3, completed: bolumler.filter((b) => b.completed).length, last_watched_at: son, seasons: [{ number: 1, aired: 3, episodes: bolumler }] };
  };
  const sync = (g, sahip) => {
    const harita = s.kaymak.get(sahip);
    if (g.traktShowId) return { data: { success: true, diziler: [{ traktId: g.traktShowId, title: 'D', ilerleme: ilerleme(harita, g.traktShowId) }] } };
    const diziler = [...new Set([...harita.keys()].filter((k) => k[0] === 'd').map((k) => +k.slice(1).split(':')[0]))];
    return { data: tamYanit({
      diziler: diziler.map((id) => ({ traktId: id, title: 'D' + id, ilerleme: ilerleme(harita, id) })),
      filmler: [...harita].filter(([k]) => k[0] === 'f').map(([k, p]) => ({ traktId: +k.slice(1), title: 'F' + k, plays: p.length, last_watched_at: p.at(-1) })),
    }) };
  };
  const traktUcu = ({ yol, govde, anahtar }) => {
    const sahip = kimin(anahtar);
    const durum = s.traktDurumu?.({ yol, govde, anahtar });
    if (durum) return { durum };
    if (!s.erisimler.has(anahtar) || s.olu?.has(anahtar)) return { durum: 401 };
    const harita = s.trakt_.get(sahip);
    const ogeler = [...(govde?.movies ?? []).map((m) => ({ tr: { movieId: m.ids.trakt }, at: m.watched_at })),
      ...(govde?.shows ?? []).flatMap((x) => !x.seasons ? [{ tr: { showId: x.ids.trakt } }] : x.seasons.flatMap((sz) => !sz.episodes
        ? [{ tr: { showId: x.ids.trakt, season: sz.number } }] : sz.episodes.map((e) => ({ tr: { showId: x.ids.trakt, season: sz.number, episode: e.number }, at: e.watched_at }))))];
    if (yol === '/sync/history') {
      for (const { tr, at } of ogeler) ekle(harita, tr.movieId !== undefined ? 'f' + tr.movieId : `d${tr.showId}:${tr.season}:${tr.episode}`, ms(at));
      return { data: { added: { movies: govde.movies?.length ?? 0, episodes: govde.shows ? ogeler.length : 0 } } };
    }
    if (yol === '/sync/history/remove') { for (const { tr } of ogeler) for (const k of eslesen(harita, tr)) harita.delete(k); return { data: {} }; }
    return { data: [] };
  };
  d.araya = async (i) => {
    const kapi = s.kapilar.find((k) => !k.tutuldu && k.sart(i));
    if (kapi) kapi.tutuldu = true;
    if (kapi && !kapi.islendi) await kapi.soz;
    const yanit = await (async () => {
      if (i.yol === '/auth/trakt/token') {
        const sahip = kimin(i.govde.kaymakOturum) ?? SAHIP;
        const erisim = s.kasaErisimi.get(sahip);
        return { data: { success: true, erisim, kaymakOturum: i.govde.kaymakOturum } };
      }
      if (i.kok === 'https://api.trakt.tv') return traktUcu(i);
      const durum = s.workerDurumu?.(i);
      if (durum) return durum === 'ag' ? { ag: true } : { durum };
      if (!i.yol.startsWith('/library/')) return { data: { success: true } };
      const sahip = kimin(i.anahtar);
      if (!sahip) return { durum: 401 };
      if (i.govde.beklenenSahip && i.govde.beklenenSahip !== sahip) return { durum: 412, data: { success: false, code: 'sahip_uyusmuyor', message: 'x' } };
      if (i.yol === '/library/watched') return watched(i.govde, sahip);
      if (i.yol === '/library/sync') return sync(i.govde, sahip);
      return { data: { success: true } };
    })();
    if (kapi?.islendi) await kapi.soz;
    return yanit;
  };
  /** Uyan ilk isteği tutar. `islendi`: sunucu işler, yanıt bekler; değilse istek sunucuya geç varır. */
  s.tut = (sart, islendi = true) => {
    let ac;
    const k = { sart, islendi, soz: new Promise((r) => { ac = r; }) };
    k.ac = async () => { ac(); await dur(); };
    s.kapilar.push(k);
    return k;
  };
  /** Diskteki oturumu yazar. Web'de öbür sekmenin giriş yapması da budur: bu sekmenin belleği ve kuşağı değişmez. */
  s.diskOturumu = (sahip, tur = 'trakt') => {
    const b = belge(0, sahip);
    d.guvenli.set('traktAuthProvider', tur);
    if (tur === 'trakt') { d.guvenli.set('kaymakOturum', b); d.guvenli.set('traktAccessToken', sahip === SAHIP ? A : B); }
    else { d.guvenli.delete('kaymakOturum'); d.guvenli.set('traktAccessToken', b); }
    return d.guvenli.get('traktAccessToken');
  };
  const token = s.diskOturumu(SAHIP, oturum);
  d.depo.set('myIdentity.supabaseUserId', SAHIP);
  s.kuyruk = d.load('services/library/outbox/runtime.ts');
  s.m = { ...d.load('services/library/mutations/progress.ts'), ...d.load('services/library/mutations/collections.ts'), ...d.load('services/library/mutations/sonIzleme.ts') };
  s.depo_ = d.load('store/useLibraryStore.ts').useLibraryStore;
  s.durum = () => d.load('store/watchedOutboxStore.ts').useWatchedOutboxStore.getState();
  s.ac = async (tk = token) => { await s.kuyruk.startWatchedOutbox(tk, SAHIP); await dur(); };
  /** Çıkış + aynı hesapla giriş: kuşak ilerler, kimlik yeniden yazılır; kuyruk diskte kalır. */
  s.yeniGiris = async (tur = 'trakt') => {
    d.kusak.oturumKusaginiIlerlet(); await dur();
    const tk = s.diskOturumu(SAHIP, tur);
    await d.load('features/feed/services/userBlocks.ts').setMySupabaseUserId(SAHIP);
    await s.ac(tk);
  };
  s.esitle = async () => { await d.senkron(); await dur(); };
  s.baslat = async () => { await s.ac(); await s.esitle(); d.istekler.length = 0; return s; };
  s.ileri = async (sure) => { d.simdi += sure; s.kuyruk.resumeWatchedOutbox(true); await dur(); };
  s.isler = () => JSON.parse(d.depo.get(GUNLUK) ?? '{"jobs":[]}').jobs;
  s.gunlukYaz = (jobs) => d.depo.set(GUNLUK, JSON.stringify({ version: 1, jobs }));
  s.film = (id = FILM) => s.depo_.getState().watchedMovies.find((x) => x.movie?.ids?.trakt === id)?.plays ?? 0;
  s.bolum = (no = 2, id = DIZI) => { const b = s.depo_.getState().showProgressMap[id]?.seasons?.[0]?.episodes?.find((e) => e.number === no); return b?.completed ? b.plays ?? 1 : 0; };
  s.kaymakta = (k, sahip = SAHIP) => s.kaymak.get(sahip).get(k)?.length ?? 0;
  s.traktta = (k, sahip = SAHIP) => s.trakt_.get(sahip).get(k)?.length ?? 0;
  s.silmeler = () => d.istekler.filter((i) => i.yol === '/library/watched' && i.govde.op === 'sil').map((i) => i.govde);
  s.traktSilme = () => d.istekler.filter((i) => i.yol === '/sync/history/remove');
  s.traktEkleme = () => d.istekler.filter((i) => i.yol === '/sync/history');
  /** İşaretler; `at` izleme damgasıdır. */
  s.isaretle = async (tur, at = new Date(d.simdi).toISOString(), ek = {}) => {
    const is = tur === 'film' ? { mediaType: 'movie', mediaId: FILM, parts: [{}], media: { ids: { trakt: FILM }, title: 'F' } }
      : { mediaType: 'show', mediaId: DIZI, parts: [{ season: 1, episodes: [2] }] };
    await s.kuyruk.queueWatched({ ...is, watchedAt: at, ...ek });
    s.kuyruk.resumeWatchedOutbox(); await dur();
  };
  return s;
}

export const DK = 60_000, SAAT = 60 * DK;
const bekle = (sure) => new Promise((r) => setTimeout(r, sure));
/** Bölüm tazelemesi 700 ms gecikmelidir. */
export const tazelensin = async () => { await dur(); await bekle(760); await dur(); };
export const F = 'f' + FILM, B2 = `d${DIZI}:1:2`;
export const TUR = {
  film: { k: F, son: (s) => s.m.unwatchLastMoviePlay(FILM), tumu: (s) => s.m.deleteMediaFromHistory(FILM, 'movie'), sayi: (s) => s.film() },
  bolum: { k: B2, son: (s) => s.m.unwatchLastEpisodePlay(DIZI, 1, 2), tumu: (s) => s.m.unwatchEpisode(DIZI, 1, 2), sayi: (s) => s.bolum() },
};
export const IKI = { [F]: [D1, D2], [B2]: [D1, D2] };

// Akış kartından silme: gerçek kanca; yalnız ekran bağımlılıkları taklit.
export async function kart(t, ek = {}) {
  let actions;
  const uyarilar = [];
  const taklit = {
    '../../../hooks/usePaylasim': { usePaylasim: () => () => {} },
    '../../../utils/confirmDialog': { confirmAsync: async () => true, notify: (_b, m) => uyarilar.push(m) },
    '../../../context/LibraryContext': { useLibraryActions: () => ({ refreshLibrary: async () => {} }) },
    '../../../context/AuthContext': { useAuth: () => ({ accessToken: A, isGuest: false }) },
    './useMyUserId': { useMyUserId: () => SAHIP }, './useQuickBlock': { useQuickBlock: () => ({}) },
    './useAkisBegenisi': { useAkisBegenisi: () => ({ begeniler: new Map() }) },
    '../services/feedApi': { invalidateFeedCache() {}, invalidateMediaReviewsCache() {} },
    '../../../services/kuralOnayiKapisi': {}, '../services/feedSocial': {}, '../services/akisOku': {},
    './useOpenEpisode': { useOpenEpisode: () => ({}), parseEpisodeCode: (k) => { const m = /^S(\d+)E(\d+)$/.exec(k ?? ''); return m && { season: +m[1], episode: +m[2] }; } },
  };
  const s = await kur(t, { kaymak: IKI, ...ek, taklit }).baslat();
  const { useActivityActions } = s.load('features/feed/hooks/useActivityActions.tsx');
  const sil = async (olay) => {
    const id = '33333333-3333-4333-8333-333333333333';
    s.olaylar.set(id, olay.sunucu);
    s.R.baglan(() => { actions = useActivityActions({ id, user: { id: SAHIP }, activityType: 'watched_movie', mediaType: 'movie', showId: FILM, activityAt: olay.at, ...olay.ek }); return null; });
    return actions.menuProps.onDeleteWatch();
  };
  return { s, sil, uyarilar };
}
