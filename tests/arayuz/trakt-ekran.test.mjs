// v1.0.4 P3 + P5 · Trakt ekranlari dogruyu soyler: 429 suresi ve vazgecme, kilit/yetki nedeni, gelen izlemenin
// tazelenmesi, bos esitleme yaniti; «Karsilastir» yok. Gercek moduller; ag, saat ve komsu parcalar taklit.
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { tsLoader } from '../ts-test-loader.mjs';
import { ortam, dugme, kaynak, hataCevabi, id } from './liste-ortam.mjs';
import { AILELER, dunya } from './otomatik-aktarim-duzeni.mjs';
import * as C from '../../services/import/aktarimCekirdek.ts';
import { aktarimMotoruKur } from '../../services/import/aktarimMotoru.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const require = createRequire(import.meta.url);
const firsat = async () => { for (let i = 0; i < 60; i++) await Promise.resolve(); };
const tur = () => new Promise((r) => setImmediate(r));
const LIMIT = { tur: 'trakt_limit', mesaj: 'x', retryAfter: 240 };

// ── Motor ────────────────────────────────────────────────────────────────
/** 429'da `bekle` elle cozulene dek asili kalir; motorun yayinlari tutulur. */
function motorDunyasi(secenek) {
  const d = dunya(secenek);
  const yayin = [], uyku = [];
  const { yayinla, bekle } = d.bag;
  d.bag.yayinla = (x) => { yayin.push(x); yayinla(x); };
  d.bag.bekle = (ms) => (ms >= 60_000 ? new Promise((r) => uyku.push(r)) : bekle(ms));
  return { ...d, yayin, uyku, motor: aktarimMotoruKur(d.bag, C) };
}
const kadar = async (kosul) => { for (let i = 0; i < 400 && !kosul(); i++) await tur(); assert.ok(kosul(), 'beklenen an gelmedi'); };

test('Motor: 429 beklemesinin bitişi yayınlanır, süre dolunca silinir ve aktarım biter', async () => {
  const d = motorDunyasi({ hatalar: { gecmis: [LIMIT] } });
  const soz = d.motor.baslat();
  await kadar(() => d.uyku.length === 1);
  const bekleyen = d.yayin.find((y) => y.bekleme);
  assert.ok(bekleyen.bekleme >= d.bag.simdi() + 240_000 - 14 * 10_000 && bekleyen.bekleme <= d.bag.simdi() + 240_000);
  d.uyku[0]();
  assert.equal(await soz, 'bitti');
  assert.equal(d.yayin.at(-1).bekleme, null);
});

test('Motor: bekleme iptal edilince kilit hemen bırakılır, faz «ertelendi», süre ekranda kalır; yeniden başlayabilir', async () => {
  const d = motorDunyasi({ hatalar: { gecmis: [LIMIT] } });
  void d.motor.baslat();
  await kadar(() => d.uyku.length === 1 && d.k.adim.length === 12);
  assert.equal(d.bag.kilitAl(), false);
  d.motor.beklemeyiIptal();
  await tur(); await tur();
  assert.equal(d.bag.kilitAl(), true, 'kilit serbest'); d.bag.kilitBirak();
  assert.deepEqual([d.motor.durum().faz, typeof d.motor.durum().bekleme], ['ertelendi', 'number']);
  assert.equal(await d.motor.baslat(), 'bitti');
});

test('Motor: bekleme yokken iptal çağrısı süren aktarımı bozmaz', async () => {
  const d = motorDunyasi({});
  const soz = d.motor.baslat();
  await tur();
  d.motor.beklemeyiIptal();
  assert.equal(await soz, 'bitti');
});

test('Motor: kendi dakikalık sınırımız da süreyle yayınlanır; sıradan geçici hata yayınlanmaz', async () => {
  const cok = motorDunyasi({ hatalar: { gecmis: [{ tur: 'gecici', mesaj: 'x', kod: 'cok_istek' }] } });
  void cok.motor.baslat();
  await kadar(() => cok.uyku.length === 1);
  assert.ok(cok.motor.durum().bekleme);
  cok.motor.durdur();
  const ag = motorDunyasi({ hatalar: { gecmis: [{ tur: 'gecici', mesaj: 'x' }] } });
  await ag.motor.baslat();
  assert.ok(ag.yayin.every((y) => y.bekleme === null));
});

test('Motor: kilit ve yetki duruşu nedenini söyler; kilitte başka istek atılmaz', async () => {
  const kilit = motorDunyasi({ hatalar: Object.fromEntries(AILELER.map((a) => [a, [{ tur: 'kilitli', mesaj: 'x' }]])) });
  assert.equal(await kilit.motor.baslat(), 'bos');
  assert.deepEqual([kilit.motor.durum().neden, kilit.k.yenile], ['kilit', 0]);
  assert.ok(kilit.k.adim.length <= 3, 'yalnız uçuştaki şeritler');
  const yetki = motorDunyasi({ hatalar: { gecmis: [{ tur: 'yetki', mesaj: 'x' }, { tur: 'yetki', mesaj: 'x' }] } });
  await yetki.motor.baslat();
  assert.equal(yetki.motor.durum().neden, 'yetki');
  const ozet = motorDunyasi({});
  ozet.bag.ozetOku = async () => { throw Object.assign(new Error('x'), { bilgi: { tur: 'kilitli', mesaj: 'x' } }); };
  await ozet.motor.baslat();
  assert.equal(ozet.motor.durum().neden, 'kilit');
  assert.equal(await motorDunyasi({}).motor.baslat(), 'bitti');
});

test('Ön plana dönüş: vazgeçilen 429 süresi dolmadan motor kendiliğinden yeniden başlamaz', () => {
  let basla = 0, dinleyici, durum = { faz: 'ertelendi', bekleme: Date.now() + 60_000 };
  tsLoader(root, {
    react: { useEffect: (f) => { f(); }, useRef: (current) => ({ current }) },
    'react-native': { AppState: { addEventListener: (_ad, f) => { dinleyici = f; return { remove() {} }; } } },
    '../context/AuthContext': { useAuth: () => ({ authProvider: 'trakt', isGuest: false, accessToken: 'A', isLoading: false }) },
    '../services/import/aktarimBaglanti': { aktarimMotoru: () => ({ baslat: async () => { basla++; } }), aktarimYereliniTemizle() {} },
    '../store/aktarimStore': { useAktarimStore: { getState: () => durum } }, '../utils/errorLog': { logError() {} },
  })('hooks/useOtomatikAktarim.ts').useOtomatikAktarim(false);
  dinleyici('active');
  assert.equal(basla, 0);
  for (const bekleme of [Date.now() - 1, null]) { durum = { faz: 'ertelendi', bekleme }; dinleyici('active'); }
  assert.equal(basla, 2);
});

// ── Ekranlar ─────────────────────────────────────────────────────────────
async function ekran(t, yanit = () => ({ listeler: [] }), depo = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_800_000_000_000 });
  const { create } = require('zustand');
  const kitaplik = create(() => ({ watchedShows: [], watchedMovies: [], watchlistShows: [], watchlistMovies: [], hiddenShowIds: [], hiddenMovieIds: [], ...depo }));
  const s = { tazele: 0, motorBasla: 0, iptal: 0, gidilen: [] };
  const React = require('react');
  const baglanti = { kutuphaneyiTazele: async () => { s.tazele++; }, aktarimMotoru: () => ({ baslat: async () => { s.motorBasla++; }, beklemeyiIptal: () => { s.iptal++; } }) };
  const e = await ortam(t, yanit, { web: true, kuresel: { Date,
    ...Object.fromEntries(['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'].map((ad) => [ad, (...a) => globalThis[ad](...a)])) }, ek: {
    'expo-router': { useRouter: () => ({ push: (y) => s.gidilen.push(y), navigate() {} }), useFocusEffect: (f) => React.useEffect(f, [f]) },
    '../../context/AuthContext': { useAuth: () => ({ authProvider: 'trakt', isGuest: false, accessToken: 'A', isLoading: false }) },
    '../../context/LibraryContext': { useLibrarySelector: (f) => kitaplik(f) },
    '../store/useLibraryStore': { useLibraryStore: kitaplik },
    '../services/import/aktarimBaglanti': baglanti, '../../services/import/aktarimBaglanti': baglanti,
    '../utils/errorLog': { logError() {}, logWarning() {} },
  } });
  globalThis.window.screen ??= { width: 400, height: 800 };
  s.act = async (f = () => {}) => e.dom.React.act(async () => { await f(); for (let i = 0; i < 8; i++) await tur(); });
  s.ilerle = (ms) => s.act(() => t.mock.timers.tick(ms));
  s.metin = () => e.dom.dugumler().map((n) => n.textContent).join(' ');
  s.motor = (d) => s.act(() => e.load('store/aktarimStore.ts').aktarimDurumunuYaz({ ...C.BOS_DURUM, ...d }));
  s.ciz = async (dosya, p) => { await e.goster(e.load(dosya).default, p); await s.act(); };
  return { ...e, ...s, s };
}
const AYAR = 'components/settings/TraktImportSection.tsx';

test('Bant: 429\'da kalan süre yazar ve kendiliğinden azalır; bekleme bitince ilerlemeye döner', async (t) => {
  const e = await ekran(t);
  await e.motor({ faz: 'suruyor', yuzde: 40, bekleme: Date.now() + 240_000 });
  await e.ciz('components/library/AktarimBandi.tsx');
  assert.match(e.metin(), /resumes in 4 min/);
  await e.ilerle(200_000);
  assert.match(e.metin(), /resumes in 40 sec/);
  await e.motor({ faz: 'suruyor', yuzde: 40 });
  assert.match(e.metin(), /40%|%40/);
});

test('Ayarlar: motor 429 beklerken süre yazar, «Duraklat» beklemeyi keser; vazgeçince ne zaman denenebileceği yazar', async (t) => {
  const e = await ekran(t);
  await e.motor({ faz: 'suruyor', yuzde: 40, bekleme: Date.now() + 90_000 });
  await e.ciz(AYAR);
  assert.match(e.metin(), /resumes in 2 min/);
  await e.dom.tikla(dugme(e.dom, 'Pause'));
  assert.equal(e.s.iptal, 1);
  await e.motor({ faz: 'ertelendi', bekleme: Date.now() + 90_000 });
  assert.match(e.metin(), /try again in 2 min/);
  await e.dom.tikla(dugme(e.dom, e.i18n.t('common:retry')));
  assert.equal(e.s.motorBasla, 1);
});

test('Ayarlar: kilit ve yetki nedeni yazar; bekleyen Trakt işaretleri kilitte söylenir', async (t) => {
  const e = await ekran(t);
  await e.motor({ faz: 'bos', neden: 'kilit' });
  await e.ciz(AYAR);
  assert.match(e.metin(), /appears to be locked/);
  await e.motor({ faz: 'bos', neden: 'yetki' });
  assert.match(e.metin(), /did not allow the import/);
  await e.motor({ faz: 'tamam' });
  await e.act(() => e.load('store/watchedOutboxStore.ts').useWatchedOutboxStore.setState({ traktKilitli: true, traktBekleyen: 3 }));
  assert.match(e.metin(), /waiting for Trakt: 3/);
});

test('P5: aktarımı bitmiş hesapta «Karşılaştır» yok, geçmiş satırında düğme yok', async (t) => {
  const e = await ekran(t);
  await e.motor({ faz: 'tamam' });
  await e.ciz(AYAR);
  assert.match(e.metin(), /last 30 days sync/);
  assert.deepEqual(e.dom.dugumler().filter((n) => n.getAttribute('role') === 'button').length, 1, 'yalnız liste satırı');
  for (const f of ['locales/tr/settings.json', 'locales/en/settings.json']) assert.doesNotMatch(kaynak(f), /importCompar|importSwe|Karşılaştır|Compar/);
});

test('Ayarlar liste satırı davetten bağımsız açılır, yarım aktarımı söyler (K-83/3)', async (t) => {
  const e = await ekran(t);
  await e.motor({ faz: 'tamam' });
  await e.ciz(AYAR);
  assert.match(e.metin(), /Copies start private/);
  const satir = () => e.dom.dugumler().find((n) => n.getAttribute('role') === 'button' && /My Trakt lists/.test(n.textContent));
  await e.dom.tikla(satir());
  assert.deepEqual(e.s.gidilen, ['/liste-aktar']);
  e.disk.set('kaymak:liste-aktar:v1:' + id(9), JSON.stringify({ durum: 'suruyor', satirlar: [] }));
  await e.ciz(AYAR, { key: 2 });
  assert.match(e.metin(), /Not finished/);
});

test('Elle aktarım: 429\'da süre yazar; Duraklat kilidi hemen bırakır, Devam Et yeniden dener; istekte yenile/kapanis yok', async (t) => {
  let limit = true;
  const e = await ekran(t, (yol, g) => {
    assert.deepEqual(Object.keys(g).sort(), ['aile', 'traktAccessToken']);
    return limit ? { ...hataCevabi('trakt_limit', { retryAfter: 1800 }), status: 429 } : { aile: g.aile, bitti: true, aktarilan: 1, bekleyen: 0, reddedilen: 0 };
  });
  const kilit = e.load('services/import/aktarimKilidi.ts');
  await e.ciz(AYAR);
  await e.act(() => e.dom.tikla(dugme(e.dom, 'Resume')));
  assert.match(e.metin(), /resumes in 30 min/);
  assert.equal(kilit.kilitAl('motor'), false);
  await e.act(() => e.dom.tikla(dugme(e.dom, 'Pause')));
  assert.match(e.metin(), /try again in 30 min/);
  assert.equal(kilit.kilitAl('motor'), true, 'kilit serbest'); kilit.kilitBirak('motor');
  limit = false;
  const once = e.istekler.length;
  await e.act(() => e.dom.tikla(dugme(e.dom, 'Resume')));
  assert.equal(e.istekler.length, once + 12);
  assert.match(e.metin(), /Done\./);
  assert.equal(e.s.tazele, 2, 'duraklatınca ve bitince kütüphane tazelenir');
});

test('Elle aktarım: son istek yoldayken Duraklat + Devam Et ölü düğme olmaz; ekran kapanınca bekleyen döngü biter', async (t) => {
  const bekleyen = [];
  const e = await ekran(t, () => new Promise((r) => bekleyen.push(r)));
  await e.ciz(AYAR);
  await e.act(() => e.dom.tikla(dugme(e.dom, 'Resume')));
  await e.act(() => e.dom.tikla(dugme(e.dom, 'Pause')));
  await e.act(() => e.dom.tikla(dugme(e.dom, 'Resume')));
  await e.act(() => bekleyen[0]({ bitti: true, aktarilan: 1 }));
  assert.equal(bekleyen.length, 2, 'aynı tur sürer');
  await e.act(() => bekleyen[1]({ ...hataCevabi('trakt_limit', { retryAfter: 1800 }), status: 429 }));
  const kilit = e.load('services/import/aktarimKilidi.ts');
  assert.equal(kilit.kilitAl('motor'), false);
  await e.goster(() => null); await e.act();
  assert.equal(kilit.kilitAl('motor'), true); kilit.kilitBirak('motor');
});

test('Elle aktarım: kilitli hesap ilk istekte durur ve nedenini yazar', async (t) => {
  const e = await ekran(t, () => ({ ...hataCevabi('trakt_hata', { neden: 'trakt_kilitli' }), status: 502 }));
  await e.ciz(AYAR);
  await e.act(() => e.dom.tikla(dugme(e.dom, 'Resume')));
  assert.equal(e.istekler.length, 1);
  assert.match(e.metin(), /appears to be locked/);
});

test('Boş kütüphane: kilit/yetki ve 429 varken «takip etmiyorsun» yerine neden; dolu kütüphanede neden yazılmaz', async (t) => {
  const e = await ekran(t);
  const p = { tur: 'dizi', sekme: 'izleme' };
  await e.motor({ faz: 'bos', neden: 'kilit' });
  await e.ciz('components/library/BosKutuphane.tsx', p);
  assert.match(e.metin(), /appears to be locked/);
  await e.motor({ faz: 'suruyor', bekleme: Date.now() + 60_000 });
  assert.match(e.metin(), /resumes in 60 sec/);
  await e.motor({ faz: 'bos' });
  assert.match(e.metin(), new RegExp(e.i18n.t('media:bosDizi').slice(0, 12)));
  for (const f of ['shows', 'movies']) assert.equal(kaynak(`app/(protected)/(tabs)/${f}.web.tsx`).split('{aktarim.bosNedeni || (').length, 3);
});
test('Dolu kütüphanede boş sekme aktarım nedenini yazmaz', async (t) => {
  const e = await ekran(t, undefined, { watchedShows: [{ show: { ids: { trakt: 1 } } }] });
  await e.motor({ faz: 'bos', neden: 'kilit' });
  await e.ciz('components/library/BosKutuphane.tsx', { tur: 'dizi', sekme: 'izleme' });
  assert.doesNotMatch(e.metin(), /locked/);
});

test('Liste aktarımı: 429\'da süre yazar ve diskte kalır; ekran yeniden açılınca kendiliğinden vurulmaz, düğme çalışır', async (t) => {
  const e = await ekran(t, (yol, g) => (g.adim === 'basla' || !g.traktListId
    ? { listeler: [{ traktListId: 5, ad: 'L', tur: 'liste', durum: 'hazirlanacak' }] }
    : { ...hataCevabi('trakt_limit', { retryAfter: 300 }), status: 429 }));
  await e.ciz('app/(protected)/liste-aktar.tsx');
  await e.act(() => e.dom.tikla(dugme(e.dom, 'Import')));
  assert.match(e.metin(), /try again in 5 min/);
  await e.ilerle(120_000);
  const once = e.istekler.length;
  await e.ciz('app/(protected)/liste-aktar.tsx', { key: 2 });
  assert.match(e.metin(), /try again in 3 min/);
  assert.equal(e.istekler.length, once);
  await e.act(() => e.dom.tikla(dugme(e.dom, 'Retry the rest')));
  assert.ok(e.istekler.length > once);
  await e.ilerle(301_000);
  assert.match(e.metin(), /Too many requests/);
  const n = e.istekler.length;
  await e.ciz('app/(protected)/liste-aktar.tsx', { key: 3 });
  assert.ok(e.istekler.length > n, 'süre dolduysa yarım aktarım ekranda kendiliğinden sürer');
});

// ── Günlük akış ──────────────────────────────────────────────────────────
function akis(yanitlar) {
  const s = { istek: 0, tazele: [], damga: 0, kusak: 1 };
  const load = tsLoader(root, {
    react: { useEffect: (f) => f(), useRef: (current) => ({ current }), useSyncExternalStore: (_a, g) => g() },
    axios: { default: { post: async () => { const y = yanitlar[s.istek++]; if (y instanceof Error || y?.response) throw y; return { data: { success: true, synced: y } }; } } },
    '../../../utils/metrics': { recordApiLatency() {}, recordMutationResult() {} },
    '../../../services/auth/sessionEpoch': { onOturumKusagiDegisti: () => () => {}, oturumKusagi: () => s.kusak },
    '../../../services/library/fetchers': { kutuphaneyiYenidenOku: async (tk) => { s.tazele.push(tk); } },
    '../services/feedSyncAraligi': { feedSyncAtlanirMi: () => false, feedSyncSonTurOku: async () => null, feedSyncSonTurYaz: () => { s.damga++; } },
  }, { console: { ...console, warn() {} } });
  s.kos = async () => { load('features/feed/hooks/useFeedSyncTrigger.ts').useFeedSyncTrigger('A', false, true); await firsat(); await firsat(); };
  return s;
}
const sayfa = (yazilan, devam = false) => ({ yazilan, devam });

test('Günlük akış: yeni izleme geldiyse kütüphane tur başına bir kez tazelenir, gelmediyse hiç', async () => {
  const a = akis([sayfa(2, true), sayfa(1, true), sayfa(0)]);
  await a.kos();
  assert.deepEqual([a.istek, a.tazele, a.damga], [3, ['A'], 1]);
  const b = akis([sayfa(0)]);
  await b.kos();
  assert.deepEqual([b.istek, b.tazele, b.damga], [1, [], 1]);
});

test('Günlük akış: sayfalar üst sınırda durur; 429 turu durdurur ama yazılan tazelenir', async () => {
  const a = akis(Array(20).fill(sayfa(1, true)));
  await a.kos();
  assert.deepEqual([a.istek, a.tazele.length], [5, 1]);
  const b = akis([sayfa(1, true), { response: { status: 429 } }]);
  await b.kos();
  assert.deepEqual([b.istek, b.tazele.length, b.damga], [2, 1, 1]);
  const c = akis([new Error('ag')]);
  await c.kos();
  assert.deepEqual([c.istek, c.tazele.length, c.damga], [1, 0, 0], 'ağ hatası damga yazmaz: sonraki açılış yeniden dener');
});

test('Günlük akış: hesap değişirse sonraki sayfa istenmez, tazeleme yapılmaz', async () => {
  const b = akis([sayfa(1, true), sayfa(1)]);
  Object.defineProperty(b, 'kusak', { get: () => (b.istek > 0 ? 2 : 1) });
  await b.kos();
  assert.deepEqual([b.istek, b.tazele, b.damga], [1, [], 0]);
});

// ── Eşitleme yanıtı ──────────────────────────────────────────────────────
const BOS = Object.fromEntries(['diziler', 'filmler', 'puanDiziler', 'puanFilmler', 'puanBolumler', 'izlemeListesiDiziler',
  'izlemeListesiFilmler', 'favoriDiziler', 'favoriFilmler', 'gizliDiziler', 'gizliFilmler'].map((a) => [a, []]));
const DIZI = (n) => ({ traktId: n, title: 'D' + n, ilerleme: { aired: 2, completed: 1, seasons: [], last_watched_at: '2026-12-01T00:00:00Z' } });
const FILM = (n) => ({ traktId: n, title: 'F' + n, plays: 1, last_watched_at: '2026-12-01T00:00:00Z' });

async function esitleme(t) {
  const s = { yanit: { ...BOS, diziler: [DIZI(1), DIZI(2)], filmler: [FILM(3)] }, istek: 0, kapi: null };
  const e = await ortam(t, async (yol) => {
    if (yol !== '/library/sync') return { diziler: [], filmler: [] };
    s.istek++;
    const y = s.yanit;
    if (s.kapi) await s.kapi;
    return y;
  }, { ek: {
    '../../utils/confirmDialog': { notify() {} }, '../../locales': { default: { t: (k) => k } }, '../../utils/errorLog': { logError() {}, logWarning() {} },
    './emniyetAgi': { sezonsuzlariTamamla: async () => 0 }, './traktEmniyetTuru': { releaseFetchLock() {}, traktEmniyetTuru: async () => {} },
    '../auth/oturumDenetimi': { oturumHalaBuMu: async () => true }, '../../features/feed/services/feedApi': { akisGorunurlugunuYenile() {} },
    './hiddenSyncGuard': { reconcileHiddenIds: (_t, ids) => ids },
  } });
  const depo = () => e.load('store/useLibraryStore.ts').useLibraryStore.getState();
  const { CACHE_KEYS } = e.load('services/library/utils.ts');
  s.esitle = () => e.load('services/library/kaymakSync.ts').kaymakKutuphaneSenkronu();
  s.gor = () => [depo().watchedShows.length, depo().watchedMovies.length, Object.keys(depo().showProgressMap).length];
  s.disk = () => [CACHE_KEYS.watchedShows, CACHE_KEYS.watchedMovies].map((k) => JSON.parse(e.disk.get(k)).length);
  assert.equal(await s.esitle(), true);
  assert.deepEqual(s.gor(), [2, 1, 2]);
  return Object.assign(s, { e, depo });
}

test('Boş eşitleme yanıtı: başka cihazda silinen geçmiş burada da gider (liste dolu olsa da olmasa da)', async (t) => {
  for (const ek of [{}, { izlemeListesiDiziler: [{ show: { ids: { trakt: 9 } } }] }]) {
    const s = await esitleme(t);
    s.yanit = { ...BOS, ...ek };
    assert.equal(await s.esitle(), true);
    await tur();
    assert.deepEqual([s.gor(), s.disk()], [[0, 0, 0], [0, 0]]);
  }
});

test('Hatalı, alanı eksik ya da kırpılmış yanıt önbelleği silmez', async (t) => {
  const s = await esitleme(t);
  s.yanit = { success: false, status: 200 };
  assert.equal(await s.esitle(), false);
  const { diziler, ...eksik } = BOS;
  s.yanit = eksik;
  assert.equal(await s.esitle(), false);
  assert.deepEqual(s.gor(), [2, 1, 2]);
  s.yanit = { ...BOS, diziler: [DIZI(5)], kirpildi: true };
  assert.equal(await s.esitle(), true);
  assert.deepEqual(s.gor(), [3, 1, 3]);
});

test('Boş yanıt kuyrukta bekleyen işareti silmez: ekranda da diskte de kalır', async (t) => {
  const s = await esitleme(t);
  const { setWatchedProjection } = s.e.load('services/library/outbox/projection.ts');
  setWatchedProjection([{ id: 'j', mediaType: 'movie', mediaId: 77, media: { ids: { trakt: 77 }, title: 'B' }, watchedAt: '2026-12-25T00:00:00Z', parts: [] }]);
  s.yanit = BOS;
  await s.esitle(); await tur();
  assert.deepEqual([s.depo().watchedMovies.length, s.depo().watchedMovies[0].movie.ids.trakt], [1, 77]);
  assert.equal(s.disk()[1], 1);
});

test('Yeniden okuma: süregelen tur yazmadan önce başladıysa yeni tur koşulur', async (t) => {
  const s = await esitleme(t);
  const { fetchFreshData, kutuphaneyiYenidenOku } = s.e.load('services/library/fetchers.ts');
  let ac; s.kapi = new Promise((r) => { ac = r; });
  const ilk = fetchFreshData('A', true);
  while (s.istek < 2) await tur();
  s.yanit = { ...BOS, diziler: [DIZI(1), DIZI(2), DIZI(8)] };
  const yeni = kutuphaneyiYenidenOku('A');
  ac(); await Promise.all([ilk, yeni]);
  assert.equal(s.istek, 3);
  assert.equal(s.gor()[0], 3);
});
