import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tsLoader } from '../ts-test-loader.mjs';
import { ARK, ARK2, BEN, at, balonOrtami, balonVar, ham, id, kimlikler, root } from './akis-balon-ortam.mjs';

// K-94 (v1.0.4) · Kısa akışta silinen kart ekranda kalmaz. Ölçütler iş emrindeki numaralarla
// (docs/isler/ASTRA-DUZELT-KISA-AKIS.md): tek sayfalık akış kısalınca kart düşer (1), çok sayfalıda sonraki
// sayfalar «eksildi» sayılmaz (2), yalnız eksilme balon çıkarmaz (3), birleşik kart ve süzgeç bozulmaz (4).

const { ikiBolumBirlestir } = tsLoader(root)('features/feed/utils/ikiBolumBirlestir.ts');
const sayfaVerisi = (kartlar, imlec = null) => ({ anlik: at(), imza: 'imza', kartlar, imlec });
const sonrakiImlec = (n) => ({ at: at(), id: id(n) });
const bolum = (n, kod, { yazar = ARK, dk = 0 } = {}) => ham(n, {
  yazar, dk, kart_turu: 'sistem', tur: 'izleme_bolum', note: null, show_id: 301, show_title: 'Dizi',
  media_type: 'show', episode_number: kod,
});

/** Akışı `sayfalar` (ilk sayfa, varsa devamı) ile ağdan yükler; sonraki bakış yanıtı `sayfa()` ile verilir. */
async function kur({ sayfalar, sekme = 'takip', misafir = false, sahip = BEN, enUstte = true }) {
  let sira = 0;
  let bakisYaniti = null;
  const o = balonOrtami({
    rpc: (_ad, _param, _s, y) => {
      if (y.tekDeneme) return { data: bakisYaniti, error: null };
      const [kartlar, imlec] = sayfalar[sira++];
      return { data: sayfaVerisi(kartlar, imlec), error: null };
    },
  });
  o.akisBakisZamanlayicisiniKur({ zamanla: () => 0, iptal: () => {} }); // bakışlar elle sürülür
  const oku = (devam) => o.akisSayfasiniOku(sekme, misafir, devam);
  await o.akisIstegi(sekme, oku);
  for (let i = 1; i < sayfalar.length; i++) await o.akisIstegi(sekme, oku, true);
  o.akisBakisEkrani({ sekme, misafir, sahip });
  o.akisUstteBildir(sekme, enUstte);
  const bak = async (kartlar, imlec = null) => { bakisYaniti = sayfaVerisi(kartlar, imlec); return o.akisSessizBak(sekme); };
  return { o, bak, kimlik: () => kimlikler(o, sekme), balon: () => balonVar(o, sekme) };
}

test('karar: tek sayfalık akış sondan kısalınca değişti; devamı varsa sayfa sınırı değişiklik sayılmaz (1, 2)', () => {
  const o = balonOrtami({ rpc: () => assert.fail('ağ') });
  const k = (hamlar) => hamlar.map((h) => o.akisKartiniDonustur(h));
  const ekran = k([ham(1), ham(2), ham(3)]);
  assert.equal(o.ilkSayfaDegisti(k([ham(1), ham(2)]), ekran, true), true, 'sondan eksilme');
  assert.equal(o.ilkSayfaDegisti(k([]), ekran, true), true, 'boşalma');
  assert.equal(o.ilkSayfaDegisti(k([ham(1), ham(2)]), ekran, false), false, 'devamı var: ikinci sayfa');
  assert.equal(o.ilkSayfaDegisti(k([ham(1), ham(2), ham(3)]), ekran, true), false, 'aynı');
  assert.equal(o.bakisKarari(k([ham(1), ham(2)]), ekran, BEN, true, true), 'sessiz-tazele');
  assert.equal(o.bakisKarari(k([ham(1), ham(2)]), ekran, BEN, false, true), 'dokunma', 'aşağıdaysa kıpırdamaz');
  assert.equal(o.bakisKarari(k([ham(1), ham(2)]), ekran, BEN, true, false), 'dokunma');
  assert.equal(o.bakisKarari(k([]), ekran, BEN, true, true), 'sessiz-tazele');
});

test('misafir Topluluk: tek gönderi silinince akış boşalır, balon yok (1, 3)', async () => {
  const a = await kur({ sayfalar: [[[ham(1)], null]], sekme: 'kesfet', misafir: true, sahip: null });
  assert.deepEqual(a.kimlik(), [id(1)]);
  assert.equal(await a.bak([]), 'sessiz-tazele');
  assert.deepEqual(a.kimlik(), []);
  assert.equal(a.o.akisListesiniOku('kesfet').kaynak, 'ag', 'boş durum: liste ağdan, kart yok');
  assert.equal(a.balon(), false);
  assert.equal(await a.bak([]), 'dokunma', 'ikinci bakış: değişiklik yok');
});

test('üye akışı: son kart (puan) kalkınca düşer, balon yok; aşağıdaysa kıpırdamaz (1, 3)', async () => {
  const liste = [ham(1, { yazar: ARK2 }), ham(2, { kart_turu: 'sistem', tur: 'puan', rating: 9, note: null })];
  const a = await kur({ sayfalar: [[liste, null]] });
  assert.equal(await a.bak(liste.slice(0, 1)), 'sessiz-tazele');
  assert.deepEqual(a.kimlik(), [id(1)]);
  assert.equal(a.balon(), false);
  const b = await kur({ sayfalar: [[liste, null]], enUstte: false });
  assert.equal(await b.bak(liste.slice(0, 1)), 'dokunma');
  assert.deepEqual(b.kimlik(), [id(1), id(2)], 'aşağıdayken liste aynı kalır');
  assert.equal(b.balon(), false);
});

test('çok sayfalı akış: ikinci sayfa kartları eksildi sayılmaz, liste ve devam aynı kalır (2)', async () => {
  const ilk = [1, 2, 3].map((n) => ham(n, { dk: -n }));
  const ikinci = [4, 5, 6].map((n) => ham(n, { dk: -n }));
  const a = await kur({ sayfalar: [[ilk, sonrakiImlec(3)], [ikinci, null]] });
  assert.deepEqual(a.kimlik(), [1, 2, 3, 4, 5, 6].map(id));
  // Aynı ilk sayfa, devamı var: ekranda 6 kart, sunucu 3 verdi; bu kısalma değil.
  assert.equal(await a.bak(ilk, sonrakiImlec(3)), 'dokunma');
  assert.deepEqual(a.kimlik(), [1, 2, 3, 4, 5, 6].map(id));
  // İlk sayfanın son kartı silindi, ikinci sayfanın ilki yukarı kaydı: gerçek değişiklik, en üstte tazelenir.
  assert.equal(await a.bak([ilk[0], ilk[1], ikinci[0]], sonrakiImlec(4)), 'sessiz-tazele');
  assert.deepEqual(a.kimlik(), [1, 2, 4].map(id));
  assert.equal(a.balon(), false);
  // Aşağıdayken aynı kayma: hiçbir şey kıpırdamaz (kaydırma yeri zıplamaz).
  const b = await kur({ sayfalar: [[ilk, sonrakiImlec(3)], [ikinci, null]], enUstte: false });
  assert.equal(await b.bak([ilk[0], ilk[1], ikinci[0]], sonrakiImlec(4)), 'dokunma');
  assert.deepEqual(b.kimlik(), [1, 2, 3, 4, 5, 6].map(id));
  // Akış bir sayfaya indi (devamı yok): sonraki sayfa kartları gerçekten gitti.
  assert.equal(await a.bak(ilk.slice(0, 2)), 'sessiz-tazele');
  assert.deepEqual(a.kimlik(), [1, 2].map(id));
  assert.equal(a.balon(), false);
});

test('yeni kart + eksilme: balon yalnız yeni kart için, bir kez (3)', async () => {
  const a = await kur({ sayfalar: [[[ham(1), ham(2)], null]] });
  const sayac = () => a.o.useFeedStore.getState().bildirim.takip;
  assert.equal(await a.bak([ham(3, { dk: 5 }), ham(1)]), 'balon');
  assert.equal(sayac(), 1);
  assert.equal(a.balon(), true);
  // Yalnız kendi yeni kartı + eksilme: balon yok, sessiz tazele.
  const b = await kur({ sayfalar: [[[ham(1), ham(2)], null]] });
  assert.equal(await b.bak([ham(3, { yazar: BEN, dk: 5 }), ham(1)]), 'sessiz-tazele');
  assert.deepEqual(b.kimlik(), [id(3), id(1)]);
  assert.equal(b.balon(), false);
});

test('×2 birleşik kart: gönderi silinince ×2 kalır, bir bölüm silinince tek kart olur; balon yok (4)', async () => {
  const liste = [bolum(12, 'S01E02', { dk: 30 }), bolum(11, 'S01E01'), ham(1, { dk: -10, yazar: ARK2 })];
  const a = await kur({ sayfalar: [[liste, null]] });
  const goster = () => Array.from(ikiBolumBirlestir(a.o.akisListesiniOku('takip').kartlar), (k) => k.episodeCount ?? 1);
  assert.deepEqual(goster(), [2, 1]);
  assert.equal(await a.bak(liste.slice(0, 2)), 'sessiz-tazele');
  assert.deepEqual(goster(), [2]);
  assert.equal(await a.bak(liste.slice(0, 1)), 'sessiz-tazele');
  assert.deepEqual(goster(), [1]);
  assert.equal(a.balon(), false);
});
