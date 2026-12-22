// MOTOR-PLAN-AC-KALMA §1 + §4: kullanıcı başına yazma soğuması, kısmi sayaç, uyarılar ve sağlık alanı.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { DAKIKA, SAAT, SOGUMA_ILK_MS, SOGUMA_TAVAN_MS } = require('../../server/bildirim/ayar');
const { motoruDurdur, motorSagligi } = require('../../server/bildirim');
const { sogumaKur } = require('../../server/bildirim/soguma');
const { sahne, gecici } = require('./ac-kalma-sahne');

const saglamlar = Array.from({ length: 7 }, (_, i) => 'u' + i);
const bozuklar = (n) => Array.from({ length: n }, (_, i) => 'b' + i);
const bozukYaz = (id) => (id.startsWith('b') ? { hata: gecici('planYaz') } : null);

test('T1 · üç kalıcı bozuk kullanıcı başta: deneme 2 (30 sn) arkadakilerin hepsine ulaşır', async (t) => {
  const s = sahne(t, { kullanicilar: [...bozuklar(3), ...saglamlar], yaz: bozukYaz });
  await s.planla();
  assert.deepEqual(s.yazilanlar, ['b0', 'b1', 'b2']);
  const kesilme = s.saat.an;
  await s.bekle(30_000);
  assert.deepEqual(s.yazilanlar.slice(3), saglamlar);
  assert.ok(s.saat.an - kesilme <= 30_000 + 1000);
  const [ilk, ikinci] = s.turlar();
  assert.deepEqual([ilk.sonuc, ilk.ic_hata, ilk.islenen, ilk.soguma], ['hata', 3, 3, 3]);
  assert.deepEqual([ikinci.sonuc, ikinci.deneme, ikinci.ertelenen, ikinci.islenen], ['tamam', 2, 3, 10]);
});

for (const n of [6, 7]) {
  test(`T1b · ${n} kalıcı bozuk kullanıcı: ilk yuva kaçar, ikinci yuvada herkese ulaşılır; art arda iki yuva kaçmaz`, async (t) => {
    const s = sahne(t, { kullanicilar: [...bozuklar(n), ...saglamlar], yaz: bozukYaz });
    const desen = [];
    for (let y = 0; y < 16; y++) { // 4 saat
      const once = s.yazilanlar.length;
      await s.yuva();
      const yeni = s.yazilanlar.slice(once);
      desen.push(saglamlar.every((u) => yeni.includes(u)) ? '+' : '-');
    }
    // Soğumaları aynı anda biten bozuklar (20, 40, 80 dk, sonra 2 sa) o yuvayı yine keser: raporda yazılı.
    assert.equal(desen.join(''), '-+-++-+++++-++++');
    assert.ok(!desen.join('').includes('--'));
    assert.ok(s.uyarilar.some((u) => /UYARI planla .*art_arda_hata=2/.test(u)));
  });
}

test('T2 · soğumadaki kullanıcı ardışık sayacı sıfırlamaz: hata, soğuma, hata, hata → kesilir', async (t) => {
  let ikinciTur = false;
  const s = sahne(t, {
    kullanicilar: ['x', 'a', 'y', 'z', 'w'],
    yaz: (id) => ((id === 'a' || (ikinciTur && id !== 'w')) ? { hata: gecici('planYaz') } : null),
  });
  await s.planla(); // a soğumaya girer, tur tamam
  assert.equal(s.turlar()[0].sonuc, 'tamam');
  ikinciTur = true;
  await s.bekle(15 * DAKIKA); // a hâlâ soğumada (20 dk)
  await s.planla();
  assert.deepEqual(s.yazilanlar.slice(5), ['x', 'y', 'z']);
  const tur = s.turlar()[1];
  assert.deepEqual([tur.sonuc, tur.ertelenen, tur.ic_hata], ['hata', 1, 3]);
});

test('T3 · soğuma: üstel aralık 20/40/80 dk, tavan 2 sa; başarıda silinir; harita tavanı; kalıcı sayısı', () => {
  assert.equal(SOGUMA_ILK_MS, 20 * DAKIKA);
  assert.equal(SOGUMA_TAVAN_MS, 2 * SAAT);
  const s = sogumaKur({ kapasite: 3 });
  const araliklar = [];
  let an = 0;
  for (let i = 0; i < 5; i++) {
    s.hata('k', an);
    let bitis = an;
    while (s.bekliyor('k', bitis)) bitis += DAKIKA;
    araliklar.push((bitis - an) / DAKIKA);
    an = bitis;
  }
  assert.deepEqual(araliklar, [20, 40, 80, 120, 120]);
  assert.equal(s.kalici(4), 1);
  s.basari('k');
  assert.equal(s.bekliyor('k', 0), false);
  assert.equal(s.boyut(), 0);
  for (const k of ['a', 'b', 'c', 'd']) s.hata(k, 0);
  assert.equal(s.boyut(), 3);
  assert.equal(s.bekliyor('a', 1), false); // en eski çıktı: erken denenir, zararsız
  assert.equal(s.bekliyor('d', 1), true);
});

test('T3b · kalıcı yazma hatası (400, plan_yaniti) soğumaya sokmaz; çakışma kaydı siler; yeni motor boş haritayla başlar', async (t) => {
  let durum = 'gecici';
  const s = sahne(t, {
    kullanicilar: ['p', 'q'],
    yaz: (id) => {
      if (id === 'q') return { hata: gecici('planYaz', 400) };
      if (durum === 'gecici') return { hata: gecici('planYaz') };
      return durum === 'cakisma' ? { yanit: { durum: 'cakisma' } } : { yanit: { durum: 'tuhaf' } };
    },
  });
  await s.planla();
  assert.equal(s.turlar()[0].soguma, 1); // yalnız p (geçici); q (400) girmez
  await s.bekle(20 * DAKIKA);
  durum = 'cakisma';
  await s.planla();
  assert.equal(s.turlar()[1].soguma, 0);
  durum = 'tuhaf'; // plan_yaniti: kalıcı, soğumaya girmez
  await s.planla();
  assert.deepEqual([s.turlar()[2].soguma, s.turlar()[2].ic_hata], [0, 2]);
  durum = 'gecici';
  await s.planla();
  assert.equal(motorSagligi().soguma, true);
  await motoruDurdur();
  const yeni = sahne(t, { kullanicilar: ['p'] });
  assert.equal(motorSagligi().soguma, false);
  await yeni.planla();
  assert.deepEqual(yeni.yazilanlar, ['p']);
});

test('T4 · DB çöktü: deneme başına en çok 1 sayfa + 1 tekli ya da 1 sayfa + 3 yazım', async (t) => {
  const okumaCokus = sahne(t, { kullanicilar: saglamlar, oku: () => ({ hata: gecici('planGirdisi') }) });
  await okumaCokus.planla();
  assert.deepEqual(okumaCokus.okumalar.map((o) => o.limit), [5, 1]);
  await okumaCokus.bekle(31_000);
  assert.deepEqual(okumaCokus.okumalar.map((o) => o.limit), [5, 1, 5, 1]);
  assert.equal(okumaCokus.yazilanlar.length, 0);
  await motoruDurdur();

  const yazmaCokus = sahne(t, { kullanicilar: saglamlar, yaz: () => ({ hata: gecici('planYaz') }) });
  await yazmaCokus.planla();
  assert.deepEqual([yazmaCokus.okumalar.length, yazmaCokus.yazilanlar.length], [1, 3]);
  await yazmaCokus.bekle(31_000);
  assert.deepEqual([yazmaCokus.okumalar.length, yazmaCokus.yazilanlar.length], [3, 6]); // ilk üçü atlandı
  assert.deepEqual(yazmaCokus.okumalar.map((o) => o.limit), [5, 5, 5]);
});

test('T9 · kesilen turda kısmi sayaç tur satırına yazılır (bugün ic_hata=0 yazıyordu)', async (t) => {
  const s = sahne(t, {
    kullanicilar: saglamlar,
    oku: (sira) => (sira >= 2 ? { hata: gecici('planGirdisi') } : null),
    yaz: (id) => (id === 'u1' ? { hata: gecici('planYaz', 400) } : null),
  });
  await s.planla();
  const tur = s.turlar()[0];
  assert.deepEqual([tur.sonuc, tur.ic_hata, tur.islenen, tur.tek_okuma, tur.tek_okuma_dusme], ['hata', 1, 5, 1, 1]);
});

test('Uyarılar ve sağlık: art arda 2 hata, kalıcı soğuma, 1 sa tam tur yok; günlükte ve sağlıkta kimlik yok', async (t) => {
  const uuid = (i) => `0000000${i}-1111-4222-8333-444444444444`;
  let cokus = true;
  const s = sahne(t, {
    kullanicilar: [uuid(1), uuid(2), uuid(3), uuid(4)],
    oku: () => (cokus ? { hata: gecici('planGirdisi') } : null),
    yaz: (id) => (id === uuid(1) ? { hata: gecici('planYaz') } : null),
  });
  await s.yuva(); // iki hata turu
  assert.ok(s.uyarilar.some((u) => u === '[Bildirim] UYARI planla art_arda_hata=2 tek_okuma_dusme=1'));
  assert.deepEqual(motorSagligi().uyari, ['art_arda_hata', 'tek_okuma_dusme']);
  cokus = false;
  for (let y = 0; y < 9; y++) await s.yuva();
  const saglik = motorSagligi();
  assert.deepEqual([saglik.son_sonuc, saglik.art_arda_hata, saglik.ertelenen, saglik.soguma], ['tamam', 0, true, true]); // bozuk kullanıcı son turda soğumada
  // /api/health herkese açık: kullanıcı toplamı yok, ertelenen/soğuma yalnız var/yok; toplam yalnız tur satırında.
  assert.deepEqual(Object.keys(saglik).sort(), ['art_arda_hata', 'ertelenen', 'soguma', 'son_sonuc', 'son_tamam_an', 'uyari']);
  assert.ok(!('toplam_son' in saglik) && !JSON.stringify(saglik).includes('toplam'));
  assert.equal(s.turlar().at(-1).toplam_son, 4);
  assert.ok(s.uyarilar.some((u) => /^\[Bildirim\] UYARI planla kalici_soguma=1$/.test(u)), s.uyarilar.join('\n'));
  await motoruDurdur();

  const durgun = sahne(t, { kullanicilar: ['k'], oku: () => ({ hata: gecici('planGirdisi', 400) }) });
  for (let y = 0; y < 5; y++) await durgun.yuva();
  assert.match(durgun.uyarilar.at(-1), /^\[Bildirim\] UYARI planla art_arda_hata=5 son_tamam_dk=6\d$/);
  assert.deepEqual(motorSagligi().uyari, ['art_arda_hata', 'son_tamam_dk']);
  assert.equal(motorSagligi().son_tamam_an, null);

  const metin = [...s.loglar.filter((l) => l.startsWith('[Bildirim] tur ')), ...s.uyarilar, JSON.stringify(saglik)].join('\n');
  assert.ok(!/[0-9a-f]{8}-[0-9a-f]{4}-/.test(metin), 'kimlik sızdı');
});
