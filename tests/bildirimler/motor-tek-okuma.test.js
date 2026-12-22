// MOTOR-PLAN-AC-KALMA §2 + §8: düşen plan sayfasının limit=1 ile yeniden okunması ve süre bütçesi.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const {
  DAKIKA, PARTI, PLAN_PARTI, TEK_ISTEK_SINIRI_MS, TEK_GRUP_BASLATMA_MS, TEK_OKUMA_TUR_TAVANI, TEK_OKUMA_BUTCE_MS,
} = require('../../server/bildirim/ayar');
const { motoruDurdur } = require('../../server/bildirim');
const { workerIstemcisi, geciciWorkerHatasi } = require('../../server/bildirim/worker');
const { gonderimTuru } = require('../../server/bildirim/gonderici');
const { sahne, gecici } = require('./ac-kalma-sahne');

const kullanicilar = Array.from({ length: 12 }, (_, i) => 'k' + String(i).padStart(2, '0'));
const sayfaDuser = (siralar, ms = 8_000) => (sira, girdi) => (girdi.limit === PLAN_PARTI && siralar.includes(sira)
  ? { hata: gecici('planGirdisi'), ms } : null);

test('Sabitler: §8 değerleri', () => {
  assert.deepEqual([TEK_ISTEK_SINIRI_MS, TEK_GRUP_BASLATMA_MS, TEK_OKUMA_TUR_TAVANI, TEK_OKUMA_BUTCE_MS, PLAN_PARTI],
    [10_000, 10_000, 2, 5 * DAKIKA, 5]);
});

test('T5 · sayfa düşer, tekliler başarılı: tur tamam, yazılanlar ve sırası düşmesizle aynı; yalnız tekliye 10 sn sınırı', async (t) => {
  const duzgun = sahne(t, { kullanicilar });
  await duzgun.planla();
  const beklenen = [...duzgun.yazilanlar];
  await motoruDurdur();

  const s = sahne(t, { kullanicilar, oku: sayfaDuser([2]) });
  await s.planla();
  assert.deepEqual(s.yazilanlar, beklenen);
  assert.deepEqual(s.okumalar.map((o) => [o.sonraki, o.limit, o.sinirMs]), [
    [null, 5, undefined], ['k04', 5, undefined],
    ['k04', 1, 10_000], ['k05', 1, 10_000], ['k06', 1, 10_000], ['k07', 1, 10_000], ['k08', 1, 10_000],
    ['k09', 5, undefined],
  ]);
  const tur = s.turlar()[0];
  assert.deepEqual([tur.sonuc, tur.tek_okuma, tur.tek_okuma_dusme, tur.tek_okuma_butce, tur.islenen], ['tamam', 5, 0, 0, 12]);
  assert.deepEqual(s.uyarilar, []);
});

test('T6 · ilk tekli de düşer: tur kesilir, fazladan çağrı yok; sonraki tekli düşerse okunanlar yazılıp kesilir', async (t) => {
  const s = sahne(t, { kullanicilar, oku: (sira) => (sira >= 2 ? { hata: gecici('planGirdisi') } : null) });
  await s.planla();
  assert.deepEqual(s.okumalar.map((o) => o.limit), [5, 5, 1]);
  assert.deepEqual(s.yazilanlar, kullanicilar.slice(0, 5));
  const tur = s.turlar()[0];
  assert.deepEqual([tur.sonuc, tur.tek_okuma, tur.tek_okuma_dusme], ['hata', 1, 1]);
  await motoruDurdur();

  const ucuncu = sahne(t, { kullanicilar, oku: (sira) => (sira === 2 || sira === 5 ? { hata: gecici('planGirdisi') } : null) });
  await ucuncu.planla();
  assert.deepEqual(ucuncu.okumalar.map((o) => o.limit), [5, 5, 1, 1, 1]);
  assert.deepEqual(ucuncu.yazilanlar, kullanicilar.slice(0, 7));
  assert.deepEqual([ucuncu.turlar()[0].sonuc, ucuncu.turlar()[0].tek_okuma_dusme], ['hata', 1]);
});

test('T7 · 5 dk bütçesi: tur başından 5 dk sonra düşen sayfa tekli okunmaz', async (t) => {
  const s = sahne(t, {
    kullanicilar,
    oku: (sira) => (sira === 1 ? { ms: TEK_OKUMA_BUTCE_MS } : sira === 2 ? { hata: gecici('planGirdisi') } : null),
  });
  await s.planla();
  assert.deepEqual(s.okumalar.map((o) => o.limit), [5, 5]);
  assert.deepEqual([s.turlar()[0].sonuc, s.turlar()[0].tek_okuma], ['hata', 0]);
});

test('T8 · worker_sayfa ve 4xx yeniden okuma başlatmaz', async (t) => {
  for (const oku of [
    () => ({ hata: Object.assign(new Error('worker_sayfa'), { uc: 'planGirdisi' }) }),
    () => ({ hata: gecici('planGirdisi', 400) }),
    () => ({ hata: gecici('planGirdisi', 401) }),
  ]) {
    const s = sahne(t, { kullanicilar, oku });
    await s.planla();
    assert.equal(s.okumalar.length, 1);
    assert.equal(s.turlar()[0].tek_okuma, 0);
    await motoruDurdur();
  }
  // Geçersiz yanıt (sözleşme dışı sayfa) da tekliye düşmez.
  const s = sahne(t, { kullanicilar });
  s.worker.planGirdisi = async () => ({ satirlar: 'bozuk', sonraki: null });
  await s.planla();
  assert.equal(s.turlar()[0].sonuc, 'hata');
  assert.equal(s.turlar()[0].tek_okuma, 0);
});

test('T10 · gönderim turu PARTI=100 ile okur, istek sınırı geçmez (değişmedi)', async () => {
  const istekler = [];
  const worker = { gonderimAdaylari: async (girdi, ...ek) => { istekler.push([girdi.limit, ek.length]); return { satirlar: [], sonraki: null }; } };
  await gonderimTuru({ worker, takvimiDogrula: () => ({}), sablonlar: async () => [], saat: () => 0, dur: () => false });
  assert.equal(PARTI, 100);
  assert.deepEqual(istekler, [[100, 0]]);
});

test('T11 · beş tekli de 7,9 sn: grupta 2 tekli, grup ≤ 20 sn, tur sürer, herkes bir kez yazılır', async (t) => {
  const s = sahne(t, {
    kullanicilar,
    oku: (sira, girdi) => (girdi.limit === 1 ? { ms: 7_900 } : sira === 2 ? { hata: gecici('planGirdisi'), ms: 8_000 } : null),
  });
  await s.planla();
  const tekliler = s.okumalar.filter((o) => o.limit === 1);
  assert.equal(tekliler.length, 2);
  assert.ok(tekliler.at(-1).bas + tekliler.at(-1).sure - tekliler[0].bas <= 20_000);
  assert.deepEqual(s.okumalar.map((o) => [o.sonraki, o.limit]), [[null, 5], ['k04', 5], ['k04', 1], ['k05', 1], ['k06', 5]]);
  assert.deepEqual(s.yazilanlar, kullanicilar);
  const tur = s.turlar()[0];
  assert.deepEqual([tur.sonuc, tur.tek_okuma, tur.tek_okuma_butce, tur.tek_okuma_ms_encok], ['tamam', 2, 1, 7_900]);
  assert.ok(s.uyarilar.includes('[Bildirim] UYARI planla tek_okuma_butce=1'));
});

test('T12 · asılı kalan tekli 10 sn sınırıyla kesilir; zaman aşımı geçici ağ hatasıdır; sınırsız çağrıda kısa sınır yok', async () => {
  const sinirlar = [];
  let denetleyici;
  let giden;
  const zamanSinyali = (ms) => { sinirlar.push(ms); denetleyici = new AbortController(); return denetleyici.signal; };
  const asili = workerIstemcisi({
    workerUrl: 'https://worker.invalid', motorSir: 'm'.repeat(32), saat: () => 0, zamanSinyali,
    fetch: (_, { signal }) => { giden = signal; return new Promise((_, red) => signal.addEventListener('abort', () => red(signal.reason))); },
  });
  const istek = asili.planGirdisi({ limit: 1 }, { sinirMs: TEK_ISTEK_SINIRI_MS });
  assert.deepEqual(sinirlar, [10_000]);
  assert.equal(giden, denetleyici.signal); // 10 sn sinyali doğrudan; AbortSignal.any yok (Node ≥ 20.3 koşulu kalktı)
  denetleyici.abort(new DOMException('Süre doldu', 'TimeoutError'));
  await assert.rejects(istek, (h) => h.ag === 'ag_TimeoutError' && h.uc === 'planGirdisi' && geciciWorkerHatasi(h));

  const hizli = workerIstemcisi({ workerUrl: 'https://worker.invalid', motorSir: 'm'.repeat(32), zamanSinyali,
    fetch: async () => Response.json({ satirlar: [], sonraki: null }) });
  await hizli.planGirdisi({ limit: 5 });
  await hizli.planYaz({});
  assert.deepEqual(sinirlar, [10_000]);
});

test('T12b · motor içinde asılı tekli: 10 sn sonra düşer, tur kesilir ve 30 sn sonra yeniden denenir', async (t) => {
  const s = sahne(t, {
    kullanicilar,
    oku: (sira, girdi) => (sira === 1 ? { hata: gecici('planGirdisi'), ms: 8_000 }
      : girdi.limit === 1 && sira === 2 ? { hata: Object.assign(new Error('Süre doldu'), { uc: 'planGirdisi', ag: 'ag_TimeoutError' }), ms: 10_000 }
        : null),
  });
  await s.planla();
  assert.deepEqual([s.turlar()[0].sonuc, s.turlar()[0].tek_okuma_ms_encok], ['hata', 10_000]);
  assert.equal(s.bekleyenler.size, 1);
  await s.bekle(30_000);
  assert.deepEqual(s.yazilanlar, kullanicilar);
});

test('T13 · üst üste üç düşen sayfa: iki grup, üçüncüde kesilme; tekli okuma toplamı ≤ 40 sn', async (t) => {
  const uzun = Array.from({ length: 30 }, (_, i) => 'k' + String(i).padStart(2, '0'));
  const s = sahne(t, {
    kullanicilar: uzun,
    oku: (_, girdi) => (girdi.limit === 1 ? { ms: 7_900 } : { hata: gecici('planGirdisi'), ms: 8_000 }),
  });
  await s.planla();
  const tekliler = s.okumalar.filter((o) => o.limit === 1);
  assert.equal(tekliler.length, 4);
  assert.ok(tekliler.reduce((t2, o) => t2 + o.sure, 0) <= 40_000);
  assert.deepEqual(s.okumalar.map((o) => o.limit), [5, 1, 1, 5, 1, 1, 5]);
  assert.deepEqual(s.yazilanlar, uzun.slice(0, 4));
  const tur = s.turlar()[0];
  assert.deepEqual([tur.sonuc, tur.tek_okuma, tur.tek_okuma_butce, tur.tek_okuma_dusme], ['hata', 4, 2, 0]);
});

test('T14 · hızlı beş tekli: bütçe devreye girmez', async (t) => {
  const s = sahne(t, { kullanicilar, oku: sayfaDuser([1]) });
  await s.planla();
  const tur = s.turlar()[0];
  assert.deepEqual([tur.sonuc, tur.tek_okuma, tur.tek_okuma_butce, tur.tek_okuma_ms_encok], ['tamam', 5, 0, 10]);
  assert.deepEqual(s.yazilanlar, kullanicilar);
});
