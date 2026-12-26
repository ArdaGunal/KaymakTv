import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BEN, balonOrtami, balonVar, ham, id, kimlikler, sahteSaat, sayfaVerisi } from './akis-balon-ortam.mjs';

// AKIS-BALON denetim düzeltmeleri (Baş Denetçi 6, 12-26):
// 1) «En üstte mi» sekme başına; sekme değişince o sekmenin değeri kullanılır; oturum ve iskelet true'ya döndürür.
// 2) Atılan bakışın işareti geri konur (sonraki bakış yine 30 sn kuralıyla); hata, kullanıcının kendi ilk sayfa
//    okuması ve oturum değişimi geri koymaz.
const tur = () => new Promise((r) => setImmediate(r));
const sayfa = (o, hamlar, devam = null) => async () => ({ kartlar: hamlar.map((k) => o.akisKartiniDonustur(k)), devam });

/** İki sekme ağdan yüklü; sessiz bakış yanıtı `bakisYaniti` ile sürülür. */
async function kur() {
  const kayit = { bakislar: 0 };
  let bakisYaniti = () => ({ data: sayfaVerisi([ham(1), ham(2)]), error: null });
  const o = balonOrtami({
    rpc: (_ad, _p, _s, y) => {
      assert.equal(y.tekDeneme, true, 'yalnız sessiz bakış ağa gider');
      kayit.bakislar++;
      return bakisYaniti();
    },
  });
  o.akisBakisZamanlayicisiniKur({ zamanla: () => 0, iptal: () => {} });
  await o.akisIstegi('takip', sayfa(o, [ham(1), ham(2)], { at: 'x', id: 'y' }));
  await o.akisIstegi('kesfet', sayfa(o, [ham(1), ham(2)]));
  return { o, kayit, yanit: (f) => { bakisYaniti = f; } };
}

const ekran = (o, sekme) => o.akisBakisEkrani({ sekme, misafir: false, sahip: BEN });
const kendiKartiyla = () => ({ data: sayfaVerisi([ham(3, { yazar: BEN }), ham(1), ham(2)]), error: null });

test('1 · en üstte sekme başına: Topluluk aşağıda, Takip başa dönünce Topluluk yine aşağıda sayılır', async () => {
  const { o, yanit } = await kur();
  yanit(kendiKartiyla);
  ekran(o, 'kesfet');
  o.akisUstteBildir('kesfet', false); // Topluluk'ta aşağı kaydır
  ekran(o, 'takip');
  o.akisUstteBildir('takip', false); // Takip'te biraz kaydır,
  o.akisUstteBildir('takip', true); //  başa dön
  ekran(o, 'kesfet');
  const once = o.akisListesiniOku('kesfet').kartlar;
  assert.equal(await o.akisSessizBak('kesfet'), 'dokunma', 'aşağıdaki liste sessiz tazelenmez');
  assert.equal(o.akisListesiniOku('kesfet').kartlar, once, 'kaydırma yeri sıçramaz');
  // Tersi: Topluluk aşağıdayken Takip'e geçilir; Takip hiç kaydırılmadı (en üstte) → sessiz tazelenir.
  ekran(o, 'takip');
  assert.equal(await o.akisSessizBak('takip'), 'sessiz-tazele');
  assert.deepEqual(kimlikler(o, 'takip'), [id(3), id(1), id(2)]);
  assert.deepEqual([o.akisEnUstteMi('takip'), o.akisEnUstteMi('kesfet')], [true, false]);
});

test('1 · oturum değişince ve liste iskeletten kurulunca en üstte true\'ya döner', async () => {
  const { o } = await kur();
  o.akisUstteBildir('takip', false);
  o.akisUstteBildir('kesfet', false);
  o.useFeedStore.getState().reset(); // liste 'yok' → iskelet, FlatList baştan kurulur
  assert.deepEqual([o.akisEnUstteMi('takip'), o.akisEnUstteMi('kesfet')], [true, true]);
  const b = await kur();
  b.o.akisUstteBildir('takip', false);
  b.o.akisUstteBildir('kesfet', false);
  b.o.oturumKusaginiIlerlet();
  assert.deepEqual([b.o.akisEnUstteMi('takip'), b.o.akisEnUstteMi('kesfet')], [true, true]);
});

/**
 * İşaret → bakış uçarken `degistir` → bakış yeni kartla (ya da hatayla) döner → `sonra` → 120 sn izlenir.
 * İkinci bakışların ilk bakışın başlangıcına göre anlarını döndürür.
 */
async function atilanBakis(degistir, { hata = false, sonra } = {}) {
  const { o, kayit, yanit } = await kur();
  const saat = sahteSaat();
  o.akisBakisZamanlayicisiniKur(saat);
  ekran(o, 'takip');
  let coz;
  let red;
  yanit(() => new Promise((c, r) => { coz = c; red = r; }));
  o.akisBakisiIste('takip');
  await saat.ilerle(2_000);
  assert.equal(kayit.bakislar, 1, 'ilk bakış uçuyor');
  const bas = saat.simdi();
  await degistir(o);
  yanit(() => ({ data: sayfaVerisi([ham(9), ham(1), ham(2)]), error: null }));
  if (hata) red(new TypeError('Network request failed'));
  else coz({ data: sayfaVerisi([ham(9), ham(1), ham(2)]), error: null });
  await saat.ilerle(0);
  const anlar = [];
  const izle = async (ms) => {
    for (let t = 0; t < ms; t += 1_000) {
      const once = kayit.bakislar;
      await saat.ilerle(1_000);
      if (kayit.bakislar > once) anlar.push(saat.simdi() - bas);
    }
  };
  if (sonra) { await izle(5_000); await sonra(o); }
  await izle(120_000);
  return { o, anlar };
}

test('2 · atılan bakışın işareti geri konur: silme, devam sayfası, profil okuması, ekran kapanıp açılma', async () => {
  for (const [ad, degistir, sonra] of [
    ['silme', (o) => o.useFeedStore.getState().removeActivity(id(2))],
    ['devam sayfası', (o) => o.akisIstegi('takip', sayfa(o, [ham(20)]), true)],
    ['profil akışı', (o) => o.akisIstegi(`profil:${BEN}`, sayfa(o, [ham(21)]))],
    ['ekran kapanıp açılma', (o) => o.akisBakisEkrani(null), (o) => ekran(o, 'takip')],
  ]) {
    const { o, anlar } = await atilanBakis(degistir, { sonra });
    assert.equal(anlar.length, 1, ad + ': tek ikinci bakış ' + JSON.stringify(anlar));
    assert.ok(anlar[0] >= 30_000, ad + ': 30 sn kuralı ' + anlar[0]);
    assert.equal(balonVar(o), true, ad + ': ikinci bakış balonu açar');
  }
});

test('2 · hata, kullanıcının kendi yenilemesi ve oturum değişimi işareti geri KOYMAZ', async () => {
  const hata = await atilanBakis(() => {}, { hata: true });
  assert.deepEqual(hata.anlar, [], 'hata: kesintide 30 sn\'de bir yoklama yok');
  const yenileme = await atilanBakis((o) => o.akisIstegi('takip', sayfa(o, [ham(1), ham(2)])));
  assert.deepEqual(yenileme.anlar, [], 'kullanıcının kendi ilk sayfa okuması işareti karşıladı');
  assert.equal(balonVar(yenileme.o), false);
  // Oturum: eski zamanlayıcı kapanır; atılan sonuç onu yeniden canlandırmaz.
  const o = balonOrtami({ rpc: () => assert.fail('ağ') });
  const saat = sahteSaat();
  let coz;
  let bakis = 0;
  const z = o.bakisZamanlayicisi({ ...saat, uygun: () => true, bak: () => { bakis++; return new Promise((r) => { coz = r; }); } });
  z.isaretle('takip');
  await saat.ilerle(2_000);
  z.kapat();
  coz(o.BAKIS_ATILDI);
  await saat.ilerle(120_000);
  assert.deepEqual([bakis, z.bekliyorMu('takip'), saat.bekleyenSayisi()], [1, false, 0]);
});

test('2 · zamanlayıcı: atıldı geri koyar, hata ve uçarken karşılanma koymaz (saf)', async () => {
  const o = balonOrtami({ rpc: () => assert.fail('ağ') });
  for (const [ad, bitir, karsila, beklenen] of [
    ['atıldı', (c) => c.coz(o.BAKIS_ATILDI), false, [2_000, 32_000]],
    ['hata', (c) => c.red(new Error('522')), false, [2_000]],
    ['karar', (c) => c.coz('dokunma'), false, [2_000]],
    ['atıldı ama uçarken karşılandı', (c) => c.coz(o.BAKIS_ATILDI), true, [2_000]],
  ]) {
    const saat = sahteSaat();
    const t0 = saat.simdi();
    const anlar = [];
    let c;
    const z = o.bakisZamanlayicisi({
      ...saat, uygun: () => true,
      bak: () => { anlar.push(saat.simdi() - t0); return new Promise((coz, red) => { c = { coz, red }; }); },
    });
    z.isaretle('takip');
    await saat.ilerle(3_000);
    if (karsila) z.karsilandi('takip');
    bitir(c);
    await saat.ilerle(0);
    await saat.ilerle(120_000);
    c.coz('dokunma');
    await saat.ilerle(60_000);
    assert.deepEqual(anlar, beklenen, ad);
    z.kapat();
  }
});
