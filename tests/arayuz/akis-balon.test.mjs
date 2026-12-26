import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ARK, ARK2, BEN, balonOrtami, balonVar, ham, id, kimlikler, maraton, sahteSaat, sayfaVerisi } from './akis-balon-ortam.mjs';

// AKIS-BALON (v1.0.4): «Yeni güncellemeler var» yalnız gerçekten yeni kartta. Ölçütler iş emrindeki numaralarla.
const tur = () => new Promise((r) => setImmediate(r));

/** Listeyi `ilk` ile ağdan yükler, ekranı kurar; sonraki yanıtlar `yanitlar` kuyruğundan (ya da işlevden). */
async function kur({ ilk, sekme = 'takip', misafir = false, sahip = BEN, enUstte = true } = {}) {
  const kayit = { cagrilar: [] };
  let siradaki = () => ({ data: sayfaVerisi(ilk), error: null });
  const o = balonOrtami({
    rpc: (ad, param, _s, y) => { kayit.cagrilar.push({ ad, param, tekDeneme: y.tekDeneme, tekrar: y.tekrar }); return siradaki(); },
  });
  o.akisBakisZamanlayicisiniKur({ zamanla: () => 0, iptal: () => {} }); // bakışlar elle sürülür
  await o.akisIstegi(sekme, () => o.akisSayfasiniOku(sekme, misafir));
  o.akisBakisEkrani({ sekme, misafir, sahip });
  o.akisUstteBildir(sekme, enUstte);
  kayit.cagrilar.length = 0;
  return { o, kayit, yanit: (f) => { siradaki = f; }, sayfa: (kartlar) => { siradaki = () => ({ data: sayfaVerisi(kartlar), error: null }); } };
}

const kartlar = (o, hamlar) => hamlar.map((k) => o.akisKartiniDonustur(k));

test('karar: kendi kartı ve yüklü kart balon açmaz; üst 5 dışında kalan eski kart da açmaz (1, 2, 5)', () => {
  const o = balonOrtami({ rpc: () => assert.fail('ağ') });
  const ekran = kartlar(o, [ham(1), ham(2), maraton(10, [11, 12, 13]), ham(21), ham(22)]);
  const karar = (yeni, ustte = true) => o.bakisKarari(kartlar(o, yeni), ekran, BEN, ustte);
  // 1 · Kendi kartı: balon yok; en üstteyse sessiz tazele, aşağıdaysa dokunma.
  assert.equal(karar([ham(3, { yazar: BEN }), ham(1), ham(2)]), 'sessiz-tazele');
  assert.equal(karar([ham(3, { yazar: BEN }), ham(1), ham(2)], false), 'dokunma');
  // 2 · Maraton 3 → 4 bölüm (aynı kimlik), iki tekil kart maratona, ilk bölüm silinip kimlik kayınca.
  assert.equal(karar([maraton(10, [11, 12, 13, 14]), ham(1), ham(2)]), 'sessiz-tazele');
  assert.equal(karar([maraton(30, [21, 22, 23]), ham(1), ham(2)]), 'sessiz-tazele');
  assert.equal(karar([maraton(12, [12, 13]), ham(1), ham(2)], false), 'dokunma');
  // Değişiklik yoksa hiçbir şey.
  assert.equal(karar([ham(1), ham(2), maraton(10, [11, 12, 13]), ham(21), ham(22)]), 'dokunma');
  // 3 · Takip edilenin yeni gönderisi, filmi, puanı, dizisi: balon.
  assert.equal(karar([ham(40), ham(1)], false), 'balon');
  assert.equal(karar([ham(41, { kart_turu: 'sistem', tur: 'izleme_film', media_type: 'movie' })]), 'balon');
  assert.equal(karar([ham(42, { kart_turu: 'sistem', tur: 'puan', rating: 8 })]), 'balon');
  assert.equal(karar([maraton(43, [44, 45, 46], { yazar: ARK2 })]), 'balon');
  // 5 · Kendi kartları üstü doldursa da altındaki yeni başkası kartı balon açar.
  const benimkiler = [50, 51, 52, 53, 54, 55].map((n) => ham(n, { yazar: BEN }));
  assert.equal(karar([...benimkiler, ham(60)]), 'balon');
  // Üst 5: başkalarının ilk 5'i yüklü, 6.'sı yüklü değil (aşağıdan yukarı kayan eski kart) → balon yok.
  const ekran5 = kartlar(o, [1, 2, 3, 4, 5].map((n) => ham(n)));
  assert.equal(o.bakisKarari(kartlar(o, [1, 2, 3, 4, 5, 6].map((n) => ham(n))), ekran5, BEN, false), 'dokunma');
  assert.equal(o.UST_PENCERE, 5);
});

test('zamanlayıcı: 20 olaylık patlama 1 bakış, 3 dk boyunca 2 sn\'de bir olay en çok 7 bakış (6, 8b)', async () => {
  const o = balonOrtami({ rpc: () => assert.fail('ağ') });
  const saat = sahteSaat();
  let bakis = 0;
  const z = o.bakisZamanlayicisi({ ...saat, uygun: () => true, bak: async () => { bakis++; } });
  for (let i = 0; i < 20; i++) z.isaretle('takip');
  await saat.ilerle(60_000);
  assert.equal(bakis, 1, 'patlama');
  bakis = 0;
  await saat.ilerle(60_000);
  for (let t = 0; t < 180_000; t += 2_000) { z.isaretle('takip'); await saat.ilerle(2_000); }
  await saat.ilerle(120_000);
  assert.ok(bakis <= 7, 'seri: ' + bakis);
  assert.equal(bakis, 7);
  assert.deepEqual([o.BIRLESTIRME_MS, o.BAKIS_ARALIGI_MS], [2_000, 30_000]);
  // ~2 sn birleştirme: 1,5 sn'ye yayılan olaylar ilk olaydan 2 sn sonra TEK bakışla karşılanır.
  const anlar = [];
  const z2 = o.bakisZamanlayicisi({ ...saat, uygun: () => true, bak: async () => { anlar.push(saat.simdi()); } });
  const t0 = saat.simdi();
  for (let i = 0; i < 4; i++) { z2.isaretle('kesfet'); await saat.ilerle(500); }
  await saat.ilerle(60_000);
  assert.deepEqual(anlar.map((t) => t - t0), [2_000]);
});

test('zamanlayıcı: 30 sn sınırı, ekran kapalıyken sıfır, dönünce tek; 30 gün; hata hemen yinelenmez (6, 8)', async () => {
  const o = balonOrtami({ rpc: () => assert.fail('ağ') });
  const saat = sahteSaat();
  const anlar = [];
  let acik = false;
  let hata = false;
  const z = o.bakisZamanlayicisi({ ...saat, uygun: () => acik, bak: async () => { anlar.push(saat.simdi()); if (hata) throw new Error('522'); } });
  for (let i = 0; i < 20; i++) { z.isaretle('takip'); await saat.ilerle(1_000); }
  assert.equal(anlar.length, 0, 'ekran kapalı');
  acik = true;
  z.uygunlukDegisti();
  await saat.ilerle(10_000);
  assert.equal(anlar.length, 1, 'dönünce tek bakış');
  z.isaretle('takip');
  await saat.ilerle(5_000);
  assert.equal(anlar.length, 1, '30 sn dolmadan');
  await saat.ilerle(30_000);
  assert.equal(anlar.length, 2);
  assert.equal(anlar[1] - anlar[0], 30_000, 'süre içinde gelen işaret kaybolmaz, süre dolunca bakılır');
  // 30 günden eski olay hiç bakış açmaz.
  await saat.ilerle(60_000);
  z.isaretle('takip', new Date(saat.simdi() - 31 * 86_400_000).toISOString());
  await saat.ilerle(60_000);
  assert.equal(anlar.length, 2);
  // Hata: hemen yeniden denenmez; sonraki bakış başlangıçtan en erken 30 sn sonra.
  hata = true;
  z.isaretle('takip');
  await saat.ilerle(3_000);
  assert.equal(anlar.length, 3);
  z.isaretle('takip');
  await saat.ilerle(10_000);
  assert.equal(anlar.length, 3);
  await saat.ilerle(30_000);
  assert.equal(anlar.length, 4);
  assert.ok(anlar[3] - anlar[2] >= 30_000);
  // Kullanıcının kendi okuması bekleyen işareti karşılar.
  z.isaretle('takip');
  z.karsilandi('takip');
  await saat.ilerle(60_000);
  assert.equal(anlar.length, 4);
  z.kapat();
});

test('zamanlayıcı: uçan bakış varken ikinci bakış başlamaz; uçarken gelen işaret bitince sıraya girer (6)', async () => {
  const o = balonOrtami({ rpc: () => assert.fail('ağ') });
  const saat = sahteSaat();
  let bitir;
  const anlar = [];
  const z = o.bakisZamanlayicisi({ ...saat, uygun: () => true, bak: () => { anlar.push(saat.simdi()); return new Promise((r) => { bitir = r; }); } });
  z.isaretle('takip');
  await saat.ilerle(3_000);
  assert.equal(anlar.length, 1);
  for (let i = 0; i < 30; i++) { z.isaretle('takip'); await saat.ilerle(2_000); }
  assert.equal(anlar.length, 1, 'uçan bakış 60 sn sürse de ikinci başlamaz');
  bitir();
  await saat.ilerle(0); // bitişin sözü çözülsün
  await saat.ilerle(3_000);
  assert.equal(anlar.length, 2, 'bitince bekleyen işaret tek bakışla');
  bitir();
  await saat.ilerle(120_000);
  assert.equal(anlar.length, 2);
  z.kapat();
});

test('bakış tek istekle ilk sayfayı okur; en üstte sessiz tazeler, aşağıda dokunmaz; dönen simge yok (1, 8b)', async () => {
  const ilk = [ham(1), ham(2)];
  const { o, kayit, sayfa } = await kur({ ilk });
  const istekler = [];
  o.useFeedStore.subscribe((s) => { if (s.listeler.takip?.istek) istekler.push(s.listeler.takip.istek); });
  sayfa([ham(3, { yazar: BEN }), ...ilk]);
  assert.equal(await o.akisSessizBak('takip'), 'sessiz-tazele');
  assert.deepEqual(kimlikler(o), [id(3), id(1), id(2)]);
  assert.equal(balonVar(o), false);
  assert.deepEqual(istekler, [], 'dönen simge');
  assert.deepEqual(kayit.cagrilar.map((c) => [c.ad, c.param.p_limit, c.param.p_sekme, 'p_imlec_at' in c.param, c.tekDeneme, c.tekrar]),
    [['akis_sayfasi', 30, 'takip', false, true, false]]);
  o.akisUstteBildir('takip', false);
  const once = o.akisListesiniOku('takip').kartlar;
  sayfa([ham(4, { yazar: BEN }), ham(3, { yazar: BEN }), ...ilk]);
  assert.equal(await o.akisSessizBak('takip'), 'dokunma');
  assert.equal(o.akisListesiniOku('takip').kartlar, once, 'aşağıdayken kartlar aynı');
});

test('yeni başkası kartı balon açar, dokununca (yenileme) kart görünür ve balon kapanır (3, 4)', async () => {
  const ilk = [ham(1), ham(2)];
  const { o, sayfa } = await kur({ ilk });
  sayfa(ilk);
  assert.equal(await o.akisSessizBak('takip'), 'dokunma', '4 · değişiklik yok: balon yok');
  assert.equal(balonVar(o), false);
  sayfa([ham(5), ...ilk]);
  assert.equal(await o.akisSessizBak('takip'), 'balon');
  assert.equal(balonVar(o), true);
  assert.deepEqual(kimlikler(o), [id(1), id(2)], 'balon ekranı kıpırdatmaz');
  await o.akisIstegi('takip', () => o.akisSayfasiniOku('takip', false));
  assert.deepEqual(kimlikler(o), [id(5), id(1), id(2)]);
  assert.equal(balonVar(o), false);
});

test('öne geliş ve ağ dönüşü: yalnız işaret; değişiklik yoksa balon yok, yeni kart varsa var (4)', async () => {
  const ilk = [ham(1)];
  const { o, kayit, sayfa } = await kur({ ilk });
  const saat = sahteSaat();
  o.akisBakisZamanlayicisiniKur(saat);
  assert.equal(o.akisAgdanMi('takip'), true);
  sayfa(ilk);
  o.akisBakisiIste('takip');
  await saat.ilerle(5_000);
  assert.equal(kayit.cagrilar.length, 1);
  assert.equal(balonVar(o), false);
  sayfa([ham(7), ...ilk]);
  o.akisBakisiIste('takip');
  await saat.ilerle(40_000);
  assert.equal(kayit.cagrilar.length, 2);
  assert.equal(balonVar(o), true);
  o.akisBakisiIste('takip');
  await saat.ilerle(120_000);
  assert.equal(kayit.cagrilar.length, 2, 'balon görünürken yeni bakış yok');
  // Uygulama arka plandayken bakış yok; öne gelince tek bakış.
  await o.akisIstegi('takip', () => o.akisSayfasiniOku('takip', false));
  kayit.cagrilar.length = 0;
  o.appState.degistir('background');
  for (let i = 0; i < 5; i++) o.akisBakisiIste('takip');
  await saat.ilerle(120_000);
  assert.equal(kayit.cagrilar.length, 0);
  o.appState.degistir('active');
  await saat.ilerle(5_000);
  assert.equal(kayit.cagrilar.length, 1);
});

test('bakış uçarken silme, yenileme, engelleme, sekme ya da hesap değişirse sonuç atılır (7)', async () => {
  const ilk = [ham(1), ham(2)];
  for (const [ad, degistir] of [
    ['silme', (o) => o.useFeedStore.getState().removeActivity(id(2))],
    ['yenileme', (o) => { void o.akisIstegi('takip', () => new Promise(() => {})); }],
    ['engelleme (geçersiz kılma)', (o) => o.useFeedStore.getState().gecersizKil()],
    ['sekme', (o) => o.akisBakisEkrani({ sekme: 'kesfet', misafir: false, sahip: BEN })],
    ['ekran kapandı', (o) => o.akisBakisEkrani(null)],
    ['hesap', (o) => o.oturumKusaginiIlerlet()],
  ]) {
    const { o, yanit } = await kur({ ilk });
    let coz;
    yanit(() => new Promise((r) => { coz = r; }));
    const bakis = o.akisSessizBak('takip');
    await tur();
    const once = kimlikler(o);
    degistir(o);
    const sonra = kimlikler(o);
    coz({ data: sayfaVerisi([ham(9), ...ilk]), error: null });
    // Hesap değişince okuma kendisi hata verir; zamanlayıcı da yeniden kurulur, işaret iki yoldan da geri konmaz.
    assert.equal(await bakis, ad === 'hesap' ? 'hata' : 'atildi', ad);
    assert.deepEqual(kimlikler(o), sonra, ad + ': sonuç yazılmadı');
    assert.equal(balonVar(o), false, ad + ': balon yok');
    if (ad === 'silme') assert.deepEqual([once.includes(id(2)), sonra.includes(id(2))], [true, false], 'silinen kart geri gelmez');
  }
});

test('bakış hatası sessiz: ağ yok, 5xx/522, aşım, bozuk yanıt; liste, hata, simge ve uyarı aynı (8)', async () => {
  const ilk = [ham(1), ham(2)];
  const uyari = console.warn;
  const uyarilar = [];
  console.warn = (...a) => uyarilar.push(a);
  try {
    for (const [ad, f] of [
      ['ağ yok', () => Promise.reject(new TypeError('Network request failed'))],
      ['522', () => ({ data: null, error: { code: '', message: 'Bad Gateway', status: 522 } })],
      ['aşım', () => Promise.reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }))],
      ['bozuk yanıt', () => ({ data: { kartlar: 'x' }, error: null })],
      ['bozuk kart', () => ({ data: sayfaVerisi([{ kart_id: 'bozuk', kart_turu: 'gonderi', tur: 'gonderi' }]), error: null })],
    ]) {
      const { o, yanit } = await kur({ ilk });
      const once = o.akisListesiniOku('takip');
      uyarilar.length = 0;
      yanit(f);
      assert.equal(await o.akisSessizBak('takip'), 'hata', ad);
      const sonra = o.akisListesiniOku('takip');
      assert.equal(sonra, once, ad + ': depo hiç değişmedi');
      assert.deepEqual([sonra.hata, sonra.istek, balonVar(o)], [null, null, false], ad);
      assert.deepEqual(uyarilar, [], ad + ': uyarı yok');
    }
  } finally {
    console.warn = uyari;
  }
});

test('misafir yalnız Topluluk ile aynı kuralı izler (9)', async () => {
  const ilk = [ham(1)];
  const { o, kayit, sayfa } = await kur({ ilk, sekme: 'kesfet', misafir: true, sahip: null });
  sayfa([ham(8), ...ilk]);
  assert.equal(await o.akisSessizBak('kesfet'), 'balon');
  assert.deepEqual(kayit.cagrilar.map((c) => [c.param.p_sekme, c.tekDeneme]), [['kesfet', true]]);
  assert.equal(await o.akisSessizBak('takip'), 'atildi', 'misafirin Takip ekranı yok');
});
