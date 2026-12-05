const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const { baslat, AR, PROJE_KOKU } = require('../yardimci');

const T = baslat('ARSIV WORKER KAYNAGI', { kokOneki: 'ar-backfill-kaynak-' });
const dosya = path.join(AR, 'backfillSource.js');
const { fetchArsivTalebi, fetchImportHedefleri, tasiBekleyenleri } = require(dosya);
const url = 'https://worker.ornek';
const sir = 's'.repeat(48);

function sahteSayfalar(sayfalar) {
  const cagrilar = [];
  const fetchImpl = async (adres, opts) => {
    assert.equal(adres, url + '/ic/arsiv/talep');
    assert.equal(opts.method, 'POST');
    assert.equal(opts.headers['x-kaymak-sync-secret'], sir);
    assert.equal(opts.redirect, 'error');
    assert.ok(opts.signal instanceof AbortSignal);
    const govde = JSON.parse(opts.body);
    const sayfa = typeof sayfalar === 'function' ? sayfalar(govde) : sayfalar[cagrilar.length];
    assert.ok(sayfa, 'Beklenmeyen ek istek');
    cagrilar.push(govde);
    return { ok: !sayfa.status, status: sayfa.status ?? 200, json: async () => sayfa.govde ?? {},
      headers: new Headers(sayfa.headers), text: async () => JSON.stringify(sayfa.govde ?? {}) };
  };
  return { cagrilar, fetchImpl };
}
const satir = (trakt_id, tur = 'show') => ({ trakt_id, tur });
const sayfa = (ogeler, sonraki_imlec = null, cozulemeyen = 0) => ({ govde: { ogeler, sonraki_imlec, cozulemeyen } });

function yenidenOku(sayfalar, oku = fetchArsivTalebi, { sonAn, agMs = 0 } = {}) {
  const w = sahteSayfalar(sayfalar);
  const beklemeler = [];
  let an = 0;
  const sonuc = oku({
    sonAn, simdi: () => an, bekle: async ms => { beklemeler.push(ms); an += ms; },
    fetchImpl: async (...args) => { an += agMs; return w.fetchImpl(...args); },
  });
  return sonuc.then(veri => ({ ...w, beklemeler, veri }));
}

const http = (status, retryAfter) => ({
  status, headers: retryAfter === undefined ? {} : { 'retry-after': retryAfter },
});

async function ayniSayfadanSurdu(oku) {
  let ikinci = 0;
  const r = await yenidenOku(({ imlec }) => {
    if (imlec === undefined) return sayfa([satir('1')], 'ikinci');
    if (imlec === 'son') return sayfa([satir('3', 'movie')]);
    assert.equal(imlec, 'ikinci');
    if (ikinci++ === 0) return http(429, '2');
    if (ikinci === 2) return http(503, '3');
    return sayfa([satir('1'), satir('2')], 'son');
  }, oku);
  return r.veri.ok && r.veri.items.map(x => x.traktId).join() === '1,2,3'
    && r.beklemeler.join() === '2000,3000' && r.cagrilar.map(x => x.imlec).join() === ',ikinci,ikinci,ikinci,son';
}

async function kismiYayimOlmaz(oku) {
  const w = sahteSayfalar([sayfa([satir('1388')], 'ikinci'), { status: 502 }]);
  const sonuc = await oku({ fetchImpl: w.fetchImpl });
  return sonuc.ok === false && sonuc.reason === 'http_502' && !('items' in sonuc) && w.cagrilar.length === 2;
}

const eskiOrtam = { EXPO_PUBLIC_KAYMAK_WORKER_URL: process.env.EXPO_PUBLIC_KAYMAK_WORKER_URL, PI_SYNC_SECRET: process.env.PI_SYNC_SECRET };

(async () => {
  // ==================================================================
  T.H('📥 AKTARIM KAYNAGI — Worker istemcisi (SIFIR ag istegi)');
  // ==================================================================

  // Yapilandirma kapilari: sir/URL yoksa AGA CIKILMAZ.
  process.env.EXPO_PUBLIC_KAYMAK_WORKER_URL = '';
  process.env.PI_SYNC_SECRET = 's'.repeat(48);
  let patladi = false;
  const hicCagirma = async () => { patladi = true; throw new Error('AGA CIKILDI'); };
  let r = await fetchImportHedefleri({ fetchImpl: hicCagirma });
  T.ok('Worker URL yoksa istek ATILMAZ', r.ok === false && r.reason === 'worker_url_yok' && !patladi);

  process.env.EXPO_PUBLIC_KAYMAK_WORKER_URL = 'https://worker.ornek';
  process.env.PI_SYNC_SECRET = 'kisa';
  r = await tasiBekleyenleri({ fetchImpl: hicCagirma });
  T.ok('Sir 32 karakterden kisaysa istek ATILMAZ',
    r.ok === false && r.reason === 'sir_yok' && !patladi);

  process.env.PI_SYNC_SECRET = 's'.repeat(48);

  // Sahte Worker — basligi ve yolu da denetliyor.
  const wCagrilar = [];
  const sahteWorker = (govde, { ok = true, status = 200 } = {}) => async (url, opts) => {
    wCagrilar.push({ url, sir: opts.headers['x-kaymak-sync-secret'], govde: JSON.parse(opts.body) });
    return { ok, status, json: async () => govde, text: async () => JSON.stringify(govde) };
  };

  r = await fetchImportHedefleri({
    limit: 7,
    fetchImpl: sahteWorker({
      success: true,
      hedefler: [
        { source: 'trakt:show', source_id: '102', tazele: true, bekleyen: 3 },
        { source: 'trakt:movie', source_id: '8001', tazele: false, bekleyen: 1 },
        // 🔴 046 bunlari uretmemeli; uretirse Pi'ye GECMEMELI
        { source: 'trakt:episode', source_id: '9001', bekleyen: 1 },
        { source: 'trakt:show', source_id: '1),or=(id.neq.0', bekleyen: 9 },
        { source: 'tmdb:show', source_id: '5', bekleyen: 9 },
      ],
    }),
  });
  T.ok('Hedefler alindi', r.ok === true, r.reason || '');
  T.ok('🔴 Yalnizca dizi/film gecti (bolum, rakam disi kimlik, tmdb ELENDI)',
    r.items.length === 2, `${r.items.length}`);
  T.ok('Sekil fetchArsivTalebi ile AYNI (+tazele)',
    r.items[0].traktId === '102' && r.items[0].type === 'show' && r.items[0].tazele === true);
  T.ok('Film tazele=false',
    r.items[1].traktId === '8001' && r.items[1].type === 'movie' && r.items[1].tazele === false);
  T.ok('🔑 SIRA KORUNDU (en cok bekleyen once)', r.items[0].bekleyen === 3);
  T.ok('Dogru yol ve sir basligi', wCagrilar[0].url.endsWith('/import/eksikler')
    && wCagrilar[0].sir === 's'.repeat(48) && wCagrilar[0].govde.limit === 7);

  r = await tasiBekleyenleri({
    limit: 500,
    fetchImpl: sahteWorker({ success: true, tasinan: 12, kalan: 5, devam: false }),
  });
  T.ok('Tasima sayilari okundu', r.ok === true && r.tasinan === 12 && r.kalan === 5 && r.devam === false);
  T.ok('Tasima dogru yola gitti', wCagrilar[wCagrilar.length - 1].url.endsWith('/import/bekleyenler'));

  r = await tasiBekleyenleri({ fetchImpl: sahteWorker({ success: true, tasinan: 500, kalan: 375, devam: true }) });
  T.ok('devam=true okunuyor (Pi tekrar cagirmali)', r.devam === true);

  // Bozuk/eksik yanitlar SESSIZCE 0 SAYILMAZ.
  r = await tasiBekleyenleri({ fetchImpl: sahteWorker({ success: true }) });
  T.ok('🔴 Sayisiz yanit HATA (sessizce 0 degil)', r.ok === false && r.reason === 'bicim');
  r = await fetchImportHedefleri({ fetchImpl: sahteWorker({ success: true }) });
  T.ok('🔴 hedefler dizisi yoksa HATA', r.ok === false && r.reason === 'bicim');
  r = await fetchImportHedefleri({ fetchImpl: sahteWorker({}, { ok: false, status: 502 }) });
  T.ok('HTTP hatasi sebebiyle birlikte doner', r.ok === false && r.reason === 'http_502');
  r = await tasiBekleyenleri({ fetchImpl: async () => { throw new Error('ECONNREFUSED'); } });
  T.ok('🔴 Ag hatasi THROW ETMEZ (gece zamanlayicisi cokmesin)',
    r.ok === false && r.reason === 'network');

  process.env.EXPO_PUBLIC_KAYMAK_WORKER_URL = url;
  process.env.PI_SYNC_SECRET = sir;
  T.H('Arsiv talebi — tam okuma, hata ve imlec');
  const cok = Array.from({ length: 1000 }, (_, i) => satir(String(i + 1)));
  const w = sahteSayfalar([sayfa(cok, 'devam', 2),
    sayfa([satir('1'), satir('1', 'movie')], null, 3)]);
  const sonuc = await fetchArsivTalebi({ fetchImpl: w.fetchImpl });
  T.ok('Iki sayfanin tamami okundu, tur ve kimlik tekillesti', sonuc.ok && sonuc.items.length === 1001
    && sonuc.items.filter(oge => oge.traktId === '1').length === 2 && sonuc.cozulemeyen === 5);
  T.ok('Ilk istek imlecsiz, devam istegi opak imlecle', JSON.stringify(w.cagrilar)
    === JSON.stringify([{ limit: 1000 }, { imlec: 'devam', limit: 1000 }]));

  T.ok('Ortada dusen sayfada kismi veri yok', await kismiYayimOlmaz(fetchArsivTalebi));
  const kaynak = fs.readFileSync(dosya, 'utf8');
  const mutant = new Module(dosya, module);
  mutant.filename = dosya;
  mutant.paths = module.paths;
  mutant._compile(kaynak.replace('if (!r.ok) return { ok: false, reason: r.reason };',
    'if (!r.ok) return { ok: true, items: [...ogeler.values()], cozulemeyen };'), dosya);
  T.ok('Kismi yayim mutasyonu ilgili iddiayi dusurdu', !await kismiYayimOlmaz(mutant.exports.fetchArsivTalebi));

  const bakim = await fetchArsivTalebi({ fetchImpl: sahteSayfalar([{ status: 503, govde: { code: '55000' } }]).fetchImpl });
  const bos = await fetchArsivTalebi({ fetchImpl: sahteSayfalar([sayfa([])]).fetchImpl });
  T.ok('Bos kume basari, 503 kaynak hatasi', bos.ok && bos.items.length === 0 && bos.cozulemeyen === 0
    && bakim.ok === false && bakim.reason === 'http_503' && !('items' in bakim));
  const dongu = await fetchArsivTalebi({
    fetchImpl: sahteSayfalar([sayfa([], 'a'), sayfa([], 'b'), sayfa([], 'a')]).fetchImpl,
  });
  T.ok('Imlec dongusu kismi veri yayinlamadan durur',
    dongu.ok === false && dongu.reason === 'imlec_dongusu' && !('items' in dongu));
  const bozuk = await fetchArsivTalebi({ fetchImpl: sahteSayfalar([sayfa([satir('1337', 'episode')])]).fetchImpl });
  T.ok('Dizi/film disi bir satir butun okumayi reddettirir', bozuk.ok === false && bozuk.reason === 'bicim');

  const tavan = sahteSayfalar(Array.from({ length: 1000 }, (_, i) => sayfa([satir('1')], 'sayfa-' + i)));
  const uyarilar = [];
  const oncekiUyari = console.warn;
  let tavanSonuc;
  try {
    console.warn = metin => uyarilar.push(metin);
    tavanSonuc = await fetchArsivTalebi({ fetchImpl: tavan.fetchImpl });
  } finally { console.warn = oncekiUyari; }
  T.ok('Sayfa tavaninda uyari var, kismi veri yok', tavanSonuc.reason === 'sayfa_tavani'
    && !('items' in tavanSonuc) && tavan.cagrilar.length === 1000 && uyarilar.length === 1
    && uyarilar[0].includes('Sayfa tavani asildi'));

  T.H('Retry-After ile ayni sayfadan devam');
  T.ok('429 ve 503 ayni imlecle tekrar, bolum eksiksiz ve tekil', await ayniSayfadanSurdu(fetchArsivTalebi));
  const imlecMutanti = new Module(dosya, module);
  imlecMutanti.filename = dosya;
  imlecMutanti.paths = module.paths;
  imlecMutanti._compile(kaynak.replace("'/ic/arsiv/talep', { imlec, limit }",
    "'/ic/arsiv/talep', { imlec: sayfaBeklemeleri ? 'son' : imlec, limit }"), dosya);
  T.ok('Beklemeden sonra sonraki sayfaya atlayan mutasyon kalir',
    !await ayniSayfadanSurdu(imlecMutanti.exports.fetchArsivTalebi));

  const dort429 = await yenidenOku([sayfa([satir('1')], 'ikinci'), ...Array(4).fill(http(429, '1'))]);
  T.ok('Sayfada uc bekleme sonrasi kismi yayim yapilmaz', dort429.beklemeler.length === 3
    && dort429.cagrilar.length === 5 && dort429.veri.reason === 'http_429' && !('items' in dort429.veri));

  const cokBekleme = await yenidenOku(Array.from({ length: 7 }, (_, i) => [
    ...Array(3).fill(http(429, '1')), sayfa([satir(String(i + 1))], 'sayfa-' + (i + 1)),
  ]).flat());
  T.ok('Sayfa degisimi turdaki 20 bekleme sinirini sifirlamaz', cokBekleme.beklemeler.length === 20
    && cokBekleme.cagrilar.length === 27 && cokBekleme.veri.reason === 'http_429' && !('items' in cokBekleme.veri));

  const basliklar = [[undefined, 5000], ['', 5000], ['-4', 5000], ['1.5', 5000], ['iki', 5000],
    ['Sat, 05 Dec 2026 02:00:00 GMT', 5000], ['0', 1000], [' 02 ', 2000], ['9999999999999999999', 60000]];
  for (const [deger, ms] of basliklar) {
    const r = await yenidenOku([http(429, deger), sayfa([satir('1')])]);
    T.ok('Retry-After ' + JSON.stringify(deger) + ' -> ' + ms + ' ms', r.veri.ok && r.beklemeler.join() === String(ms));
  }
  const bakim503 = await yenidenOku([sayfa([satir('1')], 'ikinci'), http(503)]);
  T.ok('Basliksiz 503 bakim: beklemeden butun talebi birakir', bakim503.veri.reason === 'http_503'
    && !('items' in bakim503.veri) && bakim503.beklemeler.length === 0 && bakim503.cagrilar.length === 2);

  const geceSonu = await yenidenOku([sayfa([satir('1')], 'ikinci'), http(429, '2')], fetchArsivTalebi, { sonAn: 1500 });
  const turSonu = await yenidenOku([http(503, '2')], fetchArsivTalebi, { agMs: 20 * 60 * 1000 - 1000 });
  for (const [ad, r] of [['Gece penceresi', geceSonu], ['Talep sure butcesi', turSonu]]) {
    T.ok(ad + ' dolacaksa bekleme ve kismi yayim yok', r.beklemeler.length === 0
      && r.veri.reason === 'talep_sure_tavani' && !('items' in r.veri));
  }
  const gecYanit = await yenidenOku([sayfa([satir('1')])], fetchArsivTalebi, { sonAn: 1000, agMs: 1000 });
  T.ok('Sure sonunda donen son sayfa da kabul edilmez', gecYanit.veri.reason === 'talep_sure_tavani'
    && !('items' in gecYanit.veri));

  const server = path.join(PROJE_KOKU, 'server');
  const eski = fs.readdirSync(server, { recursive: true }).filter(f => /\.(?:[cm]?js|sql)$/.test(f))
    .filter(f => /feed_activities/.test(fs.readFileSync(path.join(server, f), 'utf8')));
  T.ok('server altinda eski Akis tablosuna referans yok', eski.length === 0, eski.join());
})().finally(() => {
  for (const [ad, deger] of Object.entries(eskiOrtam)) {
    if (deger === undefined) delete process.env[ad];
    else process.env[ad] = deger;
  }
}).then(() => T.bitir()).catch((e) => { console.error(e); process.exitCode = 1; });
