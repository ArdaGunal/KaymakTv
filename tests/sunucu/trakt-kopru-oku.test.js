// ==========================================================================
// Trakt köprüsü · `oku` — 1015'e takılan Trakt okuması ev sunucusundan (v1.0.4 · Ç3-A)
// ==========================================================================
// GERÇEK `server.js` alt süreçte çalışır; api.trakt.tv yerine bu süreçteki sahte sunucu cevap verir (axios'un
// gerçek HTTP bağdaştırıcısıyla: zaman aşımı, yönlendirme, vekil ve boyut sınırı sahici).
// 🔴 İDDİALAR: yol/URL dışarıdan alınamaz · yalnız GET · yönlendirme ve vekil yok · hiçbir durumda erişim
// anahtarı ya da yanıt içeriği günlüğe, diske ya da hata yanıtına düşmez · ayrı kova, eşzamanlılık ve boyut tavanı.

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const zlib = require('node:zlib');
const { createHash } = require('node:crypto');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { baslat, PROJE_KOKU } = require('../yardimci');

const T = baslat('TRAKT KOPRUSU · OKU', { kokOneki: 'trakt-kopru-oku-' });
const { okumaIstegiKur, UCLAR, OKU_ZAMAN_ASIMI_MS, OKU_ESZAMANLI, OKU_DAKIKA_SINIRI, OKU_YANIT_TAVANI } = require(path.join(PROJE_KOKU, 'server/traktKopruOku'));
const ORNEKLER = require('./trakt-kopru-uclar.json');

const SIR = 's'.repeat(32);
const ERISIM = 'GIZLI-ERISIM-7f3a';
const GOVDE = 'GIZLI-GOVDE-9c1b';
const ortam = { TRAKT_CLIENT_ID: 'cid' };
const gecmis = (ek = {}) => ({ islem: 'oku', uc: 'gecmis', erisim: ERISIM, sayfa: 1, sinir: 250, bitis: '2026-12-10T08:09:10.123Z', ...ek });
const bekle = (ms) => new Promise((b) => setTimeout(b, ms));

const COCUK = `
  const fs = require('node:fs');
  const { createRequire } = require('node:module');
  const { compileFunction } = require('node:vm');
  const entry = process.env.TEST_SERVER_ENTRY;
  const resolve = createRequire(entry);
  const axios = resolve('axios');
  const gercek = axios.getAdapter('http');
  axios.defaults.adapter = (config) => {
    if (!config.url.startsWith('https://api.trakt.tv/')) throw new Error('Beklenmeyen adres');
    return gercek({ ...config, url: config.url.replace('https://api.trakt.tv', process.env.TEST_TRAKT) });
  };
  compileFunction(fs.readFileSync(entry, 'utf8'), ['require', '__dirname'], { filename: entry })(resolve, process.cwd());
`;

async function dinle(isleyici) {
  const s = http.createServer(isleyici);
  s.listen(0, '127.0.0.1');
  await once(s, 'listening');
  return { s, adres: `http://127.0.0.1:${s.address().port}` };
}

function dosyalardaAra(dizin, metinler) {
  return fs.readdirSync(dizin, { withFileTypes: true, recursive: true }).filter((g) => g.isFile()).filter((g) => {
    const icerik = fs.readFileSync(path.join(g.parentPath, g.name));
    return metinler.some((m) => icerik.includes(m));
  }).map((g) => g.name);
}

(async () => {
  T.H('Kapali uc tablosu');
  const ozet = createHash('sha256').update(JSON.stringify(ORNEKLER)).digest('hex');
  // İki depo AYNI örnek dosyasını taşır. Değiştirirsen Worker'daki kopyayı ve testini de değiştir.
  T.ok('ortak ornek dosyasi Worker deposundakiyle ayni', ozet === '6ae23e6930c1622682c8ff0fcc438a5d08a08f7396bd1a2cf1064ccd6b160daa', ozet);
  T.ok('her ornek: kurulan URL = Worker\'in dogrudan yolu', ORNEKLER.every(({ yol, istek }) => okumaIstegiKur({ islem: 'oku', erisim: 'e', ...istek }, ortam)?.url === 'https://api.trakt.tv' + yol));
  T.ok('ornekler butun uclari kapsiyor', new Set(ORNEKLER.map((o) => o.istek.uc)).size === UCLAR.size && ORNEKLER.length === UCLAR.size, String(UCLAR.size));
  const kurulan = okumaIstegiKur(gecmis(), ortam);
  T.ok('yalniz GET, sabit basliklar', kurulan.method === 'GET' && kurulan.headers.Authorization === `Bearer ${ERISIM}` && kurulan.headers['trakt-api-key'] === 'cid' && Object.keys(kurulan).sort().join() === 'headers,method,url');
  T.ok('sure zinciri: Trakt beklemesi Worker\'in 4,5 sn sinirindan kisa', OKU_ZAMAN_ASIMI_MS <= 4000 && OKU_ZAMAN_ASIMI_MS >= 3500);

  // ── Sahte Trakt + tuzak (yönlendirme/vekil hedefi) ─────────────────────
  let gelenler = [];
  let trakt = (_req, res) => res.end('[]');
  const sahte = await dinle((req, res) => { gelenler.push({ method: req.method, url: req.url, headers: req.headers }); trakt(req, res); });
  let tuzak = 0;
  const kapan = await dinle((_req, res) => { tuzak += 1; res.end('[]'); });

  for (const d of ['dist', 'server']) fs.mkdirSync(path.join(T.kok, d));
  fs.writeFileSync(path.join(T.kok, 'dist', 'index.html'), '<!doctype html>');
  let cikti = '';
  const cocuk = spawn(process.execPath, ['--no-warnings', '-e', COCUK], {
    cwd: T.kok,
    env: {
      ...process.env, TEST_SERVER_ENTRY: path.join(PROJE_KOKU, 'server.js'), TEST_TRAKT: sahte.adres,
      http_proxy: kapan.adres, HTTP_PROXY: kapan.adres, no_proxy: '', NO_PROXY: '',
      HOST: '127.0.0.1', PORT: '0', GECE_ISLERI: '0', GNL_BAKIM: '1', PI_SYNC_SECRET: SIR, NODE_ENV: 'production',
      LAZYFETCH_ROOT: path.join(T.kok, 'cache'), ARCHIVE_ROOT: path.join(T.kok, 'archive'),
      TRAKT_CLIENT_SECRET: 'test-only', TRAKT_CLIENT_ID: 'cid', EXPO_PUBLIC_TRAKT_CLIENT_ID: 'cid', TMDB_API_KEY: 'test-only',
      EXPO_PUBLIC_SUPABASE_URL: '', EXPO_PUBLIC_KAYMAK_WORKER_URL: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  cocuk.stdout.setEncoding('utf8').on('data', (p) => { cikti += p; });
  cocuk.stderr.setEncoding('utf8').on('data', (p) => { cikti += p; });
  let port = null;
  for (let i = 0; i < 100 && !port; i++) { await bekle(100); port = /Local URL: http:\/\/127\.0\.0\.1:(\d+)/.exec(cikti)?.[1]; }
  if (!port) throw new Error('Yerel sunucu baslamadi: ' + cikti);

  // Hata ve ret yanıtlarının hepsi birikir: içlerinde anahtar ya da gövde parçası aranacak.
  const hataYanitlari = [];
  const yolla = async (govde, { sir = SIR, yol = '/api/trakt-kopru', method = 'POST', basliklar = {} } = {}) => {
    const r = await fetch(`http://127.0.0.1:${port}${yol}`, {
      method, headers: { 'Content-Type': 'application/json', ...(sir && { 'x-kaymak-sync-secret': sir }), ...basliklar },
      body: typeof govde === 'string' ? govde : JSON.stringify(govde), signal: AbortSignal.timeout(9000),
    });
    const metin = await r.text();
    let j = null;
    try { j = JSON.parse(metin); } catch { /* HTML */ }
    if (!(r.status === 200 && j?.status === 200)) hataYanitlari.push(metin);
    return { status: r.status, j, metin, basliklar: r.headers };
  };

  try {
    T.H('Basarili okuma');
    trakt = (_req, res) => { res.setHeader('X-Pagination-Page-Count', '7'); res.setHeader('X-Pagination-Item-Count', '1700'); res.setHeader('Set-Cookie', 'x=1'); res.end(JSON.stringify([{ id: 5, not: GOVDE }])); };
    const iyi = await yolla(gecmis());
    T.ok('zarf: veri + yalniz iki sayfalama basligi', iyi.status === 200 && JSON.stringify(iyi.j) === JSON.stringify({ ok: true, status: 200, veri: [{ id: 5, not: GOVDE }], basliklar: { 'x-pagination-page-count': '7', 'x-pagination-item-count': '1700' } }));
    T.ok('Trakt\'a giden: GET, sabit yol, anahtar baslikta', gelenler.length === 1 && gelenler[0].method === 'GET' && gelenler[0].url === '/sync/history?page=1&limit=250&end_at=2026-12-10T08%3A09%3A10.123Z' && gelenler[0].headers.authorization === `Bearer ${ERISIM}`);
    T.ok('sir Trakt\'a gitmez', !JSON.stringify(gelenler).includes(SIR));
    T.ok('no-store; erisim anahtari ve istek basligi yankilanmaz', iyi.basliklar.get('cache-control') === 'no-store' && !iyi.metin.includes(ERISIM) && !JSON.stringify([...iyi.basliklar]).includes(ERISIM));
    trakt = (_req, res) => { res.setHeader('X-Pagination-Page-Count', 'abc'); res.end('{}'); };
    T.ok('sayi olmayan baslik atilir', JSON.stringify((await yolla({ islem: 'oku', uc: 'liste_kimlik', erisim: ERISIM })).j.basliklar) === '{}');
    T.ok('ortam vekili kullanilmadi', tuzak === 0, String(tuzak));

    T.H('Sir her seyden once');
    gelenler = [];
    const yanlis = await yolla(gecmis(), { sir: 'x'.repeat(32) });
    const sirsiz = await yolla(`{"erisim":"${ERISIM}", bozuk`, { sir: null });
    T.ok('yanlis sir -> 401 · sirsiz + bozuk govde -> 401 (govde okunmaz)', yanlis.status === 401 && sirsiz.status === 401 && sirsiz.j?.durum === 'yetkisiz' && yanlis.basliklar.get('cache-control') === 'no-store');
    T.ok('baska yontem de sirsiz gecmez', (await yolla(`{"erisim":"${ERISIM}", bozuk`, { sir: null, method: 'PUT' })).status === 401);

    T.H('SSRF ve dar girdi: hepsi 400, disari istek 0');
    const LISTE = { islem: 'oku', uc: 'liste_ozet', erisim: ERISIM };
    const kotuler = {
      'uc = tam URL': gecmis({ uc: 'https://evil.io/x' }), 'uc = yol': gecmis({ uc: '/sync/history' }), 'uc = ..': gecmis({ uc: '../oauth/token' }), 'uc = //': gecmis({ uc: '//evil.io' }),
      'uc = __proto__': gecmis({ uc: '__proto__' }), 'uc = constructor': gecmis({ uc: 'constructor' }), 'uc dizi': gecmis({ uc: ['gecmis'] }), 'uc yok': gecmis({ uc: undefined }),
      'fazla alan url': gecmis({ url: 'https://evil.io' }), 'fazla alan yol': gecmis({ yol: '/users/settings' }), 'fazla alan headers': gecmis({ headers: { Host: 'evil.io' } }), 'fazla alan method': gecmis({ method: 'POST' }),
      'baska ucun alani': gecmis({ listeId: 5 }), 'eksik alan': gecmis({ bitis: undefined }),
      'sayfa metin': gecmis({ sayfa: '1' }), 'sayfa metin + ek': gecmis({ sayfa: '1&extended=full' }), 'sayfa negatif': gecmis({ sayfa: -1 }), 'sayfa 0': gecmis({ sayfa: 0 }), 'sayfa ondalik': gecmis({ sayfa: 1.5 }),
      'sayfa cok buyuk': gecmis({ sayfa: 1e21 }), 'sayfa tavan ustu': gecmis({ sayfa: 10_001 }), 'sayfa dizi': gecmis({ sayfa: [1] }), 'sayfa nesne': gecmis({ sayfa: { toString: 1 } }), 'sayfa null': gecmis({ sayfa: null }),
      'sinir farkli (iki depo kaydi)': gecmis({ sinir: 100 }), 'sinir buyuk': gecmis({ sinir: 1000 }),
      'damga ek parametreli': gecmis({ bitis: '2026-12-10T08:09:10.123Z&page=9' }), 'damga kodlu': gecmis({ bitis: '2026-12-10T08%3A09%3A10.123Z' }), 'damga gecersiz gun': gecmis({ bitis: '2026-02-31T08:09:10.123Z' }), 'damga sayi': gecmis({ bitis: 5 }), 'damga saat dilimli': gecmis({ bitis: '2026-12-10T08:09:10+03:00' }),
      'liste ..': { ...LISTE, listeId: '../../oauth' }, 'liste kodlu': { ...LISTE, listeId: '%2e%2e%2f' }, 'liste metin sayi': { ...LISTE, listeId: '5' }, 'liste negatif': { ...LISTE, listeId: -5 }, 'liste cok buyuk': { ...LISTE, listeId: 2 ** 40 }, 'liste yok': LISTE,
      'liste sayfasi tavan ustu': { ...LISTE, uc: 'liste_oge_sayfa', listeId: 5, sayfa: 51, sinir: 500 },
      'erisim bos': gecmis({ erisim: '' }), 'erisim dizi': gecmis({ erisim: [ERISIM] }), 'erisim satir sonu': gecmis({ erisim: `${ERISIM}\r\nHost: evil.io` }), 'erisim bosluk': gecmis({ erisim: `${ERISIM} x` }), 'erisim cok uzun': gecmis({ erisim: 'a'.repeat(4097) }), 'erisim yok': gecmis({ erisim: undefined }),
      'govde dizi': [gecmis()], 'islem dizi': gecmis({ islem: ['oku'] }),
    };
    for (const [ad, govde] of Object.entries(kotuler)) {
      const r = await yolla(govde);
      if (r.status !== 400) T.ok(ad + ' -> 400', false, String(r.status));
    }
    T.ok(`${Object.keys(kotuler).length} bozuk istegin hepsi 400, Trakt'a 0 istek`, gelenler.length === 0 && tuzak === 0, String(gelenler.length));

    T.H('Trakt hatalari: govde tasinmaz');
    for (const kod of [401, 403, 404, 423, 429, 500, 503]) {
      trakt = (_req, res) => { res.statusCode = kod; res.setHeader('X-Pagination-Page-Count', '3'); res.end(`error code: 1015 ${GOVDE}`); };
      const r = await yolla(gecmis());
      T.ok(`Trakt ${kod} -> zarfta durum, veri yok`, r.status === 200 && JSON.stringify(r.j) === JSON.stringify({ ok: true, status: kod, veri: null, basliklar: {} }));
    }
    for (const kod of [301, 302, 307, 308]) {
      trakt = (_req, res) => { res.statusCode = kod; res.setHeader('Location', `${kapan.adres}/calinti`); res.end(GOVDE); };
      T.ok(`Trakt ${kod} izlenmez`, (await yolla(gecmis())).j?.status === kod && tuzak === 0);
    }
    trakt = (_req, res) => res.end(`<html>${GOVDE}`);
    T.ok('200 + bozuk JSON -> status 0', (await yolla(gecmis())).j?.status === 0);
    trakt = (_req, res) => res.end(JSON.stringify(GOVDE));
    T.ok('200 + nesne olmayan JSON -> status 0', (await yolla(gecmis())).j?.status === 0);
    trakt = (req) => req.socket.destroy();
    T.ok('baglanti koptu -> status 0', (await yolla(gecmis())).j?.status === 0);
    trakt = (_req, res) => { res.write(`["${GOVDE}`); setTimeout(() => res.socket.destroy(), 50); };
    T.ok('govde yarida koptu -> status 0', (await yolla(gecmis())).j?.status === 0);
    const buyuk = JSON.stringify([GOVDE, 'a'.repeat(OKU_YANIT_TAVANI)]);
    trakt = (_req, res) => res.end(buyuk);
    T.ok('boyut tavani -> status 0', (await yolla(gecmis())).j?.status === 0);
    trakt = (_req, res) => { res.setHeader('Content-Encoding', 'gzip'); res.end(zlib.gzipSync(buyuk)); };
    T.ok('sikistirilmis buyuk govde de tavana takilir', (await yolla(gecmis())).j?.status === 0);

    T.H('Zaman asimi (gercek sure)');
    const bas = Date.now();
    trakt = (req, res) => { if (req.url.includes('ratings')) res.write(`["${GOVDE}`); /* baslik geldi, govde takildi; oburu hic cevap vermez */ };
    const takilan = await Promise.all([yolla(gecmis()), yolla({ islem: 'oku', uc: 'puan_film', erisim: ERISIM, sayfa: 1, sinir: 250 })]);
    const sure = Date.now() - bas;
    T.ok('cevapsiz ve govdesi takilan Trakt -> status 0, < 4,5 sn', takilan.every((r) => r.j?.status === 0) && sure >= 3500 && sure < 4500, `${sure} ms`);

    T.H('Eszamanlilik tavani');
    const acik = [];
    trakt = (req, res) => (req.url.startsWith('/users/settings') ? res.end('{}') : acik.push(res));
    const ucanlar = Array.from({ length: OKU_ESZAMANLI }, () => yolla(gecmis()));
    for (let i = 0; i < 50 && acik.length < OKU_ESZAMANLI; i++) await bekle(20);
    const fazla = await yolla(gecmis());
    const kimlik = await yolla({ islem: 'ayarlar', erisim: ERISIM });
    acik.forEach((r) => r.end('[]'));
    const bitenler = await Promise.all(ucanlar);
    T.ok('tavan ustu hemen 503; kimlik islemi etkilenmez; ucanlar tamamlanir', fazla.status === 503 && fazla.j.durum === 'mesgul' && kimlik.j?.status === 200 && bitenler.every((r) => r.j?.status === 200));
    trakt = (_req, res) => res.end('[]');
    T.ok('yer bosalinca yeniden calisir', (await yolla(gecmis())).j?.status === 200);

    T.H('Okunamayan istek govdesi: sabit yanit');
    const bozuk = await yolla(`{"islem":"oku","erisim":"${ERISIM}" x`);
    const dize = await yolla(`"${ERISIM}"`);
    const cokBuyuk = await yolla({ ...gecmis(), dolgu: ERISIM + 'a'.repeat(200_000) });
    const karakter = await yolla(gecmis(), { basliklar: { 'Content-Type': `application/json; charset=${ERISIM}` } });
    const sikistirma = await yolla(gecmis(), { basliklar: { 'Content-Encoding': ERISIM } });
    const putBozuk = await yolla(`{"erisim":"${ERISIM}" x`, { method: 'PUT' });
    const sabit = JSON.stringify({ ok: false, durum: 'gecersiz' });
    T.ok('bozuk / dize / desteklenmeyen -> 400, buyuk -> 413, hepsi ayni sabit govde', [bozuk, dize, karakter, sikistirma, putBozuk].every((r) => r.status === 400 && r.metin === sabit) && cokBuyuk.status === 413 && cokBuyuk.metin === sabit);
    const baska = await yolla('{"a": x', { yol: '/api/trakt', sir: null });
    T.ok('obur rotalarin bozuk govde davranisi degismedi (Express varsayilani)', baska.status === 400 && baska.basliklar.get('content-type').startsWith('text/html'));

    T.H('Ek 1: tam aktarim kendi kovamizi bogmaz');
    // Worker'daki en uzun istek 104 okuma (Worker `test/traktOkumaRota.spec.js` aynı sayıyı koddan ölçer).
    // Dört kullanıcı aynı anda, her biri 4 koldan (aktarım + liste + akış + takip).
    trakt = (_req, res) => setTimeout(() => res.end('[]'), 5);
    const EN_UZUN_ISTEK = 104;
    const kol = async (adet) => { const r = []; for (let i = 0; i < adet; i++) r.push((await yolla(gecmis({ sayfa: i + 1 }))).j?.status); return r; };
    const kollar = (await Promise.all(Array.from({ length: 16 }, () => kol(EN_UZUN_ISTEK / 4)))).flat();
    T.ok('4 kullanici x 104 okuma, 16 kol: ret 0', kollar.length === 4 * EN_UZUN_ISTEK && kollar.every((s) => s === 200), `${kollar.length} okuma`);
    T.ok('dakika siniri 600 (ev adresi korunur), eszamanlilik 16', OKU_DAKIKA_SINIRI === 600 && OKU_ESZAMANLI === 16);

    T.H('Ayri kova');
    // Yukarıdakiler kovayı kısmen tüketti; dolana kadar geçersiz istek.
    let dolu = null;
    for (let i = 0; i <= OKU_DAKIKA_SINIRI && !dolu; i++) { const r = await yolla({ islem: 'oku' }); if (r.status === 429) dolu = r; }
    trakt = (_req, res) => res.end('{}');
    T.ok('oku kovasi dolunca 429; oturum islemi calismaya devam eder', dolu?.j?.durum === 'oran_siniri' && (await yolla({ islem: 'ayarlar', erisim: ERISIM })).j?.status === 200);

    T.H('SIFIR KAYIT');
    await bekle(200);
    const izler = [ERISIM, GOVDE, 'GIZLI', 'Bearer', 'Authorization', SIR];
    T.ok('stdout + stderr: anahtar, govde, sir yok', izler.every((m) => !cikti.includes(m)), izler.filter((m) => cikti.includes(m)).join());
    T.ok('gunluk yine de is goruyor (uc + durum/kod)', /oku\/gecmis -> Trakt 429/.test(cikti) && /oku\/gecmis -> Trakt'tan cevap yok: E[A-Z]+/.test(cikti));
    T.ok('hata yanitlarinda anahtar ya da govde yok', hataYanitlari.length > 60 && hataYanitlari.every((m) => !m.includes('GIZLI')), String(hataYanitlari.length));
    const disk = dosyalardaAra(T.kok, ['GIZLI', SIR]);
    T.ok('onbellek ve arsiv dizinlerinde iz yok', disk.length === 0, disk.join());
  } finally {
    if (cocuk.exitCode === null) { cocuk.kill('SIGKILL'); await once(cocuk, 'exit'); }
    for (const { s } of [sahte, kapan]) { s.closeAllConnections(); s.close(); }
    await bekle(50);
  }
  T.bitir();
})().catch((e) => { console.error(e); process.exit(1); });
