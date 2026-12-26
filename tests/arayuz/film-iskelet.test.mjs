import assert from 'node:assert/strict';
import { test } from 'node:test';
import { KAYMAK, TRAKT, bosYanit, ertele, film, filmOrtami, tur } from './film-iskelet-ortam.mjs';

// HIZ-PAKETI A (v1.0.4): Filmler listesi kayıtlı veriden hemen açılır. İskelet sekme başına ve yalnız o sekmenin
// listesi boşken. Gerçek mağaza + loadCache + fetchFreshData; sahte disk ve elle sürülen (geciken) ağ.
const iskeletYok = (kayit) => kayit.every((e) => e.izleme !== 'iskelet' && e.yaklasan !== 'iskelet');

test('disk dolu + yavaş eşitleme: liste disk okununca görünür, iskelet hiç çıkmaz; eşitleme bitince yerinde güncellenir (1, 3, 5)', async () => {
  const o = filmOrtami();
  o.diskeKoy({ izleme: [film(1)], takvim: [film(2, true)] });
  const sync = ertele();
  const takvim = ertele();
  o.ag.sync = () => sync.p;
  o.ag.takvim = () => takvim.p;
  await o.F.loadCache();
  const { kayit, birak } = o.izle();
  const tazele = o.F.fetchFreshData(KAYMAK);
  await tur();
  // Eşitleme sürüyor (gerçekte 5,5 sn): bant bayrağı açık, liste diskteki.
  assert.equal(o.magaza().isMoviesLoading, true, '«eşitleniyor» bandı açık kalır');
  assert.deepEqual(o.ekran().izleme, 'liste');
  assert.deepEqual(o.ekran().yaklasan, 'liste');
  sync.coz(bosYanit({ izlemeListesiFilmler: [film(4), film(1)] }));
  await tur();
  assert.equal(o.magaza().isMoviesLoading, false, 'bant eşitleme bitince kapanır');
  takvim.coz({ diziler: [], filmler: [film(2, true), film(5, true)] });
  await tazele;
  await tur();
  birak();
  assert.ok(iskeletYok(kayit), 'iskelet: ' + JSON.stringify(kayit.map((e) => [e.izleme, e.yaklasan])));
  assert.deepEqual(o.ekran().izlemeIdleri, [4, 1]);
  assert.deepEqual(o.ekran().yaklasanIdleri, [2, 5]);
});

test('K1 · disk boş: eşitleme bitene dek iskelet, boş yazı yok; takvim yoldayken Yaklaşanlar bekler; sonunda boşsa boş yazı', async () => {
  const o = filmOrtami();
  const sync = ertele();
  const takvim = ertele();
  o.ag.sync = () => sync.p;
  o.ag.takvim = () => takvim.p;
  const { kayit, birak } = o.izle();
  await o.F.loadCache();
  const tazele = o.F.fetchFreshData(KAYMAK);
  await tur();
  assert.deepEqual([o.ekran().izleme, o.ekran().yaklasan], ['iskelet', 'iskelet'], 'kayıtlı önbellek yok');
  // Kütüphane bitti, takvim yolda: izleme dolu → liste; yaklaşan boş → beklemeye devam.
  sync.coz(bosYanit({ izlemeListesiFilmler: [film(1)] }));
  await tur();
  assert.equal(o.magaza().isMoviesLoading, false);
  assert.equal(o.magaza().ilkTurBitti, false);
  assert.deepEqual([o.ekran().izleme, o.ekran().yaklasan], ['liste', 'iskelet']);
  takvim.coz({ diziler: [], filmler: [] });
  await tazele;
  await tur();
  birak();
  assert.deepEqual([o.ekran().izleme, o.ekran().yaklasan], ['liste', 'bos'], 'tur bitti, gerçekten boş: boş yazı (sonsuz iskelet yok)');
  assert.ok(kayit.every((e) => e.hazir || (e.izleme !== 'bos' && e.yaklasan !== 'bos')), 'boş yazı ancak tur bitince');
  assert.ok(kayit.some((e) => !e.hazir && e.izleme === 'liste' && e.yaklasan === 'iskelet'), 'izleme dolu / yaklaşan bekliyor anı');
  assert.ok(kayit.every((e) => e.izleme !== 'bos'), 'izleme listesi hiç «film yok» demedi');

  // İkisi de gerçekten boş: tur bitince ikisi de boş yazı, hata yok.
  const b = filmOrtami();
  b.ag.sync = async () => bosYanit();
  b.ag.takvim = async () => ({ diziler: [], filmler: [] });
  await b.F.loadCache();
  await b.F.fetchFreshData(KAYMAK);
  await tur();
  assert.deepEqual([b.ekran().izleme, b.ekran().yaklasan], ['bos', 'bos']);
});

test('K2 · kuşak değişince iki liste aynı anda boş; A\'nın yoldaki yanıtı, disk okuması ve bitiş anı kaydı B\'ye yazmaz', async () => {
  const o = filmOrtami();
  o.diskeKoy({ izleme: [film(1), film(3)], takvim: [film(2, true)] });
  await o.F.loadCache();
  // A'da az önce izlenen film: puan penceresi açık (süre durdu), kart yerinde tutuluyor.
  o.B.useBitisAniStore.getState().bitir('movie', 1);
  o.B.useBitisAniStore.getState().duraklat('movie', 1);
  const zamanlayiciOnce = o.etkinZamanlayici();
  o.B.useBitisAniStore.getState().bitir('movie', 3); // ikinci kart: 2 sn zamanlayıcısı işliyor
  assert.equal(o.etkinZamanlayici(), zamanlayiciOnce + 1);
  const sync = ertele();
  const takvim = ertele();
  o.ag.sync = () => sync.p;
  o.ag.takvim = () => takvim.p;
  const tazele = o.F.fetchFreshData(KAYMAK, true);
  const kapi = ertele();
  o.disk.okumaKapisi = kapi.p;
  const diskOkumasi = o.F.loadCache();
  await tur();
  const { kayit, birak } = o.izle();
  o.O.oturumKusaginiIlerlet(); // çıkış ya da hesap değişimi
  const hemen = o.ekran();
  assert.deepEqual([hemen.izlemeIdleri, hemen.yaklasanIdleri], [[], []], 'iki liste aynı anda boş');
  assert.equal(Object.keys(o.B.useBitisAniStore.getState().kayitlar).length, 0, 'bitiş anı kayıtları silindi');
  assert.equal(o.etkinZamanlayici(), zamanlayiciOnce, 'bitiş anı zamanlayıcıları da silindi');
  // B'nin listesi A'nın geç kalan okumalarından ÖNCE gelir: A'nın disk okuması onu boşla ezmemeli.
  o.useLibraryStore.setState({ watchlistMovies: [film(7)] });
  sync.coz(bosYanit({ izlemeListesiFilmler: [film(9)] }));
  takvim.coz({ diziler: [], filmler: [film(8, true)] });
  kapi.coz();
  await Promise.all([tazele, diskOkumasi]);
  await tur();
  birak();
  assert.deepEqual(o.ekran().izlemeIdleri, [7], 'B\'nin listesi yerinde');
  assert.equal(o.magaza().calendarMovies.length, 0);
  const A = new Set([1, 2, 3, 8, 9]);
  assert.ok(kayit.every((e) => [...e.izlemeIdleri, ...e.yaklasanIdleri].every((id) => !A.has(id))), 'A\'nın filmi bir an bile görünmedi');
  assert.equal(o.disk.veri.has('@trakt_lib_watchlistMovies'), false, 'A\'nın yanıtı diske yazılmadı');
});

test('K3 · disk dolu + eşitleme hatası / success:false / takvim null: liste mağazada ve diskte aynen, hata ekranı yok', async () => {
  for (const [ad, sync, takvim] of [
    ['hata', () => Promise.reject(Object.assign(new Error('502'), { response: { status: 502 } })), async () => ({ diziler: [], filmler: [film(2, true)] })],
    ['success:false', async () => ({ success: false }), async () => ({ diziler: [], filmler: [film(2, true)] })],
    ['takvim null', async () => bosYanit({ izlemeListesiFilmler: [film(1)] }), async () => null],
  ]) {
    const o = filmOrtami();
    o.diskeKoy({ izleme: [film(1)], takvim: [film(2, true)] });
    await o.F.loadCache();
    const disk = new Map(o.disk.veri);
    const once = [o.magaza().watchlistMovies, o.magaza().calendarMovies].map((l) => JSON.stringify(l));
    o.ag.sync = sync;
    o.ag.takvim = takvim;
    const { kayit, birak } = o.izle();
    const hata = console.error;
    console.error = () => {};
    try { await o.F.fetchFreshData(KAYMAK, true); await tur(); } finally { console.error = hata; birak(); }
    assert.deepEqual([o.magaza().watchlistMovies, o.magaza().calendarMovies].map((l) => JSON.stringify(l)), once, ad + ': mağaza');
    for (const k of ['@trakt_lib_watchlistMovies', '@trakt_lib_calendarMovies']) assert.equal(o.disk.veri.get(k), disk.get(k), ad + ': disk ' + k);
    assert.deepEqual([o.ekran().izleme, o.ekran().yaklasan], ['liste', 'liste'], ad);
    assert.ok(kayit.every((e) => e.izleme === 'liste' && e.yaklasan === 'liste'), ad + ': hata ekranı ya da iskelet yok');
    if (ad !== 'takvim null') assert.equal(o.magaza().hasSyncError, true, ad + ': hata bayrağı yine konur');
  }
});

test('emniyet turu bayrağı açınca dolu liste iskelete dönmez; aynı durumda boş liste bekler (4)', async () => {
  const o = filmOrtami();
  o.diskeKoy({ izleme: [film(1)], takvim: [film(2, true)] });
  await o.F.loadCache();
  o.ag.kaymakMi = false; // Trakt'lı hesap: Kaymak senkronu düşünce emniyet turu
  o.ag.sync = () => Promise.reject(new Error('502'));
  let takvimSayisi = 0;
  o.ag.takvim = () => (takvimSayisi++ === 0 ? Promise.resolve(null) : new Promise(() => {}));
  const { kayit, birak } = o.izle();
  const hata = console.error;
  const uyari = console.warn;
  console.error = () => {};
  console.warn = () => {};
  try {
    void o.F.fetchFreshData(TRAKT, true);
    await tur(20);
  } finally { console.error = hata; console.warn = uyari; birak(); }
  assert.equal(o.magaza().isMoviesLoading, true, 'emniyet turu bayrağı açtı');
  assert.deepEqual([o.ekran().izleme, o.ekran().yaklasan], ['liste', 'liste']);
  assert.ok(iskeletYok(kayit), JSON.stringify(kayit.map((e) => [e.izleme, e.yaklasan])));
  // Aynı bayrakta boş sekme iskelet gösterir (hata ekranı bayrak kapanınca).
  o.useLibraryStore.setState({ calendarMovies: [] });
  assert.equal(o.ekran().yaklasan, 'iskelet');
});

test('yardımcı: sekme başına karar ve hata kuralı (saf)', () => {
  const { I } = filmOrtami();
  const k = (listeBos, isMoviesLoading, kutuphaneHazir, oturumVar = true) => I.filmIskeletiMi({ listeBos, isMoviesLoading, kutuphaneHazir, oturumVar });
  assert.deepEqual([k(false, true, false), k(true, true, true), k(true, false, false), k(true, false, true), k(true, true, false, false)],
    [false, true, true, false, false]);
  const h = (sekme, listeBos, isMoviesLoading, hasSyncError = true, aktarimSuruyor = false) =>
    I.filmHataEkraniMi({ sekme, listeBos, isMoviesLoading, hasSyncError, aktarimSuruyor });
  assert.deepEqual([h('izleme', true, false), h('izleme', true, true), h('izleme', false, false), h('yaklasan', true, true),
    h('yaklasan', true, false, false), h('izleme', true, false, true, true)], [true, false, false, true, false, false]);
});

test('bağlantı: telefon ve web aynı yardımcıyı süzülmüş listeyle çağırır; web kütüphane turunu bekler', async () => {
  const fs = await import('node:fs');
  const oku = (f) => fs.readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
  const tel = oku('screens/MoviesMobile.tsx');
  const web = oku('app/(protected)/(tabs)/movies.web.tsx');
  assert.match(tel, /filmIskeletiMi\(\{ listeBos: watchlistMoviesList\.length === 0, \.\.\.iskeletOrtak \}\)/);
  assert.match(tel, /filmIskeletiMi\(\{ listeBos: groupedUpcomingMovies\.length === 0, \.\.\.iskeletOrtak \}\)/);
  assert.match(tel, /const iskeletOrtak = \{ isMoviesLoading, kutuphaneHazir, oturumVar: !!accessToken \};/);
  assert.match(tel, /const izleme = izlemeIskeleti \? iskelet :/);
  assert.match(tel, /const yaklasan = yaklasanIskeleti \? iskelet :/);
  assert.match(tel, /filmHataEkraniMi\(\{ sekme: 'izleme', listeBos: watchlistMoviesList\.length === 0/);
  assert.match(web, /const kutuphaneHazir = useKutuphaneHazir\(\);/);
  assert.match(web, /listeBos: renderedTab === 'yaklasan' \? groupedUpcomingMovies\.length === 0 : watchlistMoviesList\.length === 0,\s*isMoviesLoading, kutuphaneHazir, oturumVar: !!accessToken,/);
  assert.match(web, /\{iskelet \? \(/);
  assert.doesNotMatch(tel + web, /isMoviesLoading && accessToken \?|\(isMoviesLoading \|\| \(!kutuphaneHazir/);
});
