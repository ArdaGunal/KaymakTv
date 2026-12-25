import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { tsLoader } from '../ts-test-loader.mjs';
import { BEN, balonOrtami, balonVar, ham, root, sahteSaat, sayfaVerisi } from './akis-balon-ortam.mjs';

// AKIS-BALON 8a, 8b · Ağ düzeyinde sayım: sahte `fetch` (sunucu), GERÇEK `sinirliFetchKur` ve GERÇEK supabase-js
// istemcisi. Okuma işlevi sahtelenmez; sayılan, ağa çıkan istektir.
const require = createRequire(import.meta.url);
const { createClient } = require('@supabase/supabase-js');
const sinirli = tsLoader(root, {}, { AbortController, Headers })('features/feed/services/supabaseSinirliFetch.ts');
const BASLIK = sinirli.TEK_DENEME_BASLIGI;
const uyu = (ms) => new Promise((r) => setTimeout(r, ms));

/** Sahte Supabase sunucusu. `mod`: { tip: 'tamam' | 'gecikme' | 'durum' | 'ag' | 'asili' | 'bozuk', ms, durum }. */
function sunucu() {
  const s = { istekler: [], mod: { tip: 'tamam' }, kartlar: [ham(1)] };
  s.fetch = (input, init) => {
    const url = new URL(String(input));
    const basliklar = new Headers(init?.headers);
    s.istekler.push({ url, basliklar, an: Date.now() });
    const { tip, ms = 0, durum = 522 } = s.mod;
    const govde = () => new Response(JSON.stringify(sayfaVerisi(s.kartlar)), { status: 200, headers: { 'content-type': 'application/json' } });
    if (tip === 'ag') return Promise.reject(new TypeError('Network request failed'));
    if (tip === 'durum') return Promise.resolve(new Response('{"message":"x"}', { status: durum, headers: { 'content-type': 'application/json' } }));
    if (tip === 'tamam') return Promise.resolve(govde()); // sahte saatle uyumlu: gerçek zamanlayıcı yok
    if (tip === 'bozuk') return Promise.resolve(new Response('{bozuk', { status: 200, headers: { 'content-type': 'application/json' } }));
    return new Promise((coz, red) => {
      const iptal = () => red(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
      if (init?.signal?.aborted) return iptal();
      init?.signal?.addEventListener('abort', iptal);
      if (tip === 'gecikme') setTimeout(() => coz(govde()), ms);
    });
  };
  s.akisIstekleri = () => s.istekler.filter((i) => i.url.pathname === '/rest/v1/rpc/akis_sayfasi');
  return s;
}

/** Gerçek istemci + gerçek sınırlı fetch; liste bir kez ağdan yüklenir, ekran kurulur, sayaç sıfırlanır. */
async function ortam({ sinirMs, yedeklerMs, saat } = {}) {
  const s = sunucu();
  const supabase = createClient('https://proje.test', 'anon-anahtar', {
    accessToken: async () => 'uye-belgesi',
    global: { fetch: sinirli.sinirliFetchKur(s.fetch, sinirMs, yedeklerMs) },
  });
  const o = balonOrtami({ supabase });
  o.akisBakisZamanlayicisiniKur(saat ?? { zamanla: () => 0, iptal: () => {} });
  await o.akisIstegi('takip', () => o.akisSayfasiniOku('takip', false));
  o.akisBakisEkrani({ sekme: 'takip', misafir: false, sahip: BEN, enUstte: true });
  s.istekler.length = 0;
  const kullaniciYenilemesi = () => o.akisIstegi('takip', () => o.akisSayfasiniOku('takip', false));
  return { s, o, kullaniciYenilemesi };
}

const sus = console.warn;
test.before(() => { console.warn = () => {}; });
test.after(() => { console.warn = sus; });

test('8a · 7 sn\'de yanıtlayan sunucu: bakış 1 istek; kullanıcı yenilemesinde bugünkü 1 ve 5 sn yedekleri aynen', async () => {
  const bakis = await ortam();
  const yenileme = await ortam();
  for (const e of [bakis, yenileme]) { e.s.mod = { tip: 'gecikme', ms: 7_000 }; e.s.kartlar = [ham(2), ham(1)]; }
  const bas = Date.now();
  const [karar] = await Promise.all([bakis.o.akisSessizBak('takip'), yenileme.kullaniciYenilemesi()]);
  await uyu(200);
  assert.equal(karar, 'balon');
  assert.equal(bakis.s.akisIstekleri().length, 1, 'bakış başına tam 1 istek');
  const y = yenileme.s.akisIstekleri();
  assert.equal(y.length, 3, 'kullanıcı yenilemesi: asıl + 1 sn + 5 sn yedeği');
  const araliklar = y.map((i) => Math.round((i.an - y[0].an) / 1000));
  assert.deepEqual(araliklar, [0, 1, 5]);
  assert.ok(Date.now() - bas < 9_000);
});

test('8a · 522, 520, ağ hatası, 10 sn aşımı ve bozuk yanıtta bakış yine tek istek ve sessiz', async () => {
  for (const mod of [{ tip: 'durum', durum: 522 }, { tip: 'durum', durum: 520 }, { tip: 'durum', durum: 503 }, { tip: 'ag' }, { tip: 'asili' }, { tip: 'bozuk' }]) {
    const e = await ortam({ sinirMs: 300, yedeklerMs: [30, 80] });
    e.s.mod = mod;
    const once = e.o.akisListesiniOku('takip');
    const bas = Date.now();
    assert.equal(await e.o.akisSessizBak('takip'), null, JSON.stringify(mod));
    await uyu(150);
    assert.equal(e.s.akisIstekleri().length, 1, JSON.stringify(mod) + ': tek istek');
    assert.ok(Date.now() - bas < 1_500, 'sınırda vazgeçer');
    assert.equal(e.o.akisListesiniOku('takip'), once, 'ekrandaki kartlar aynen');
    assert.equal(balonVar(e.o), false);
  }
  // Karşılaştırma: aynı 522'de kullanıcı yenilemesi bugünkü gibi hemen bir kez yineler.
  const k = await ortam({ sinirMs: 300, yedeklerMs: [30, 80] });
  k.s.mod = { tip: 'durum', durum: 522 };
  await k.kullaniciYenilemesi();
  assert.equal(k.s.akisIstekleri().length, 2);
});

test('8a · bakış isteği yalnız ilk sayfa: p_limit 30, imleç yok; tek deneme başlığı ağa çıkmaz', async () => {
  const e = await ortam();
  e.s.kartlar = [ham(3), ham(1)];
  await e.o.akisSessizBak('takip');
  const [istek] = e.s.akisIstekleri();
  const p = Object.fromEntries(istek.url.searchParams);
  assert.deepEqual(p, { p_limit: '30', p_sekme: 'takip' });
  assert.equal(istek.basliklar.has(BASLIK), false, 'başlık sökülür (webde CORS)');
  assert.equal(istek.basliklar.has('x-retry-count'), false);
  assert.equal(istek.basliklar.get('authorization'), 'Bearer uye-belgesi');
  assert.equal(e.s.istekler.length, 1, 'başka uç yok');
});

test('8b · gerçek ağ yolu: 3 dk boyunca 2 sn\'de bir işaret en çok 7 okuma; 20 olaylık patlama 1', async () => {
  const saat = sahteSaat(Date.now());
  const e = await ortam({ saat });
  for (let t = 0; t < 180_000; t += 2_000) { e.o.akisBakisiIste('takip', new Date(saat.simdi()).toISOString()); await saat.ilerle(2_000); }
  await saat.ilerle(120_000);
  const seri = e.s.akisIstekleri();
  assert.ok(seri.length <= 7, 'seri: ' + seri.length);
  assert.equal(seri.length, 7);
  console.log('# 8b gerçek ağ yolu, 3 dk seri: ' + seri.length + ' okuma');
  assert.ok(seri.every((i) => i.url.searchParams.get('p_limit') === '30' && !i.url.searchParams.has('p_imlec_at')));
  e.s.istekler.length = 0;
  for (let i = 0; i < 20; i++) e.o.akisBakisiIste('takip');
  await saat.ilerle(120_000);
  assert.equal(e.s.akisIstekleri().length, 1, 'patlama');
  // Ekran kapalıyken (başka sekme) sıfır okuma; dönünce tek.
  e.s.istekler.length = 0;
  e.o.akisBakisEkrani(null);
  for (let i = 0; i < 20; i++) { e.o.akisBakisiIste('takip'); await saat.ilerle(3_000); }
  assert.equal(e.s.akisIstekleri().length, 0);
  e.o.akisBakisEkrani({ sekme: 'takip', misafir: false, sahip: BEN, enUstte: true });
  await saat.ilerle(60_000);
  assert.equal(e.s.akisIstekleri().length, 1);
});
