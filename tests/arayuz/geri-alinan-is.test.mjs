// ==========================================================================
// ARAYUZ — K-94 · Geri alınan izleme sonradan Trakt'a yazılmaz (v1.0.4)
// ==========================================================================
// Sınanan SONUÇTUR: iki sunucuda kaç izleme kaldı, hangi istek hangi hesapla gitti, ekran ne gösteriyor.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { D1, D2, DIZI, dur, DK, B2, kur, SAHIP, TUR } from './silme-dunyasi.mjs';

for (const [ad, x] of Object.entries(TUR)) {
  test(`${ad}: Trakt'ın reddettiği iş silmeden sonra «tekrar dene» ile gönderilmez`, async (t) => {
    for (const [nasil, okundu] of [['tumu', undefined], ['son', undefined], ['tumu', true], ['son', true]]) {
      const s = await kur(t).baslat();
      s.traktDurumu = () => 403;
      // Trakt adımı sunucu okuması düşse de sürer: ret, iş geri okunmadan gelir (`okundu` yok).
      if (!okundu) s.workerDurumu = (i) => (i.yol === '/library/sync' ? 502 : 0);
      await s.isaretle(ad, D1);
      s.workerDurumu = null;
      const [is] = s.isler();
      assert.deepEqual([is.basarisiz, is.okundu, s.kaymakta(x.k)], [403, okundu, 1]);
      await x[nasil](s); await dur();
      s.traktDurumu = null; s.istekler.length = 0;
      await s.kuyruk.retryWatchedOutbox(); await dur(); await s.ileri(DK);
      assert.deepEqual([s.traktEkleme().length, s.kaymakta(x.k), s.isler().length, s.durum().failedIds.length], [0, 0, 0, 0], nasil);
    }
  });

  test(`${ad}: Trakt bekleyen işi varken Google ile girilip silinirse iş yine düşer`, async (t) => {
    const s = await kur(t).baslat();
    s.traktDurumu = () => 423;
    await s.isaretle(ad, D1);
    await s.yeniGiris('google');
    await x.tumu(s); await dur();
    assert.equal(s.isler().length, 0);
  });
}

const eskiIs = (ek) => ({ id: 'eski-1', owner: SAHIP, trakt: true, mediaType: 'show', mediaId: DIZI, watchedAt: D1, feedDone: true, basarisiz: 403,
  parts: [{ season: 1, episodes: [1, 2, 3], kaymakDone: true, traktStarted: true }], ...ek });

test('1.0.3 kaydı: çok bölümlü başarısız işten yalnız kaldırılan bölüm düşer', async (t) => {
  const s = kur(t, { kaymak: { [`d${DIZI}:1:1`]: [D1], [B2]: [D1], [`d${DIZI}:1:3`]: [D1] }, trakt: {} });
  s.gunlukYaz([eskiIs()]);
  await s.baslat();
  await TUR.bolum.tumu(s); await dur();
  assert.deepEqual(s.isler().map((j) => [j.basarisiz, j.parts[0].episodes]), [[403, [1, 3]]]);
  await s.kuyruk.retryWatchedOutbox(); await dur();
  assert.deepEqual([1, 2, 3].map((n) => s.traktta(`d${DIZI}:1:${n}`)), [1, 0, 1]);
  assert.equal(s.isler().length, 0);
});

test("KaymakTV'ye yazılmamış başarısız iş silmede düşmez (bugünkü davranış)", async (t) => {
  const s = kur(t, { kaymak: { [B2]: [D2] } });
  s.gunlukYaz([eskiIs({ basarisiz: 409, feedDone: undefined, parts: [{ season: 1, episodes: [2] }] })]);
  await s.baslat();
  await TUR.bolum.tumu(s); await dur();
  assert.deepEqual(s.isler().map((j) => j.id), ['eski-1']);
});

test("yarısı KaymakTV'ye yazılmış başarısız iş: dizi silinince yazılan parça düşer, yazılmamış parça kalır", async (t) => {
  const s = kur(t, { kaymak: { [B2]: [D1] }, trakt: {} });
  s.gunlukYaz([eskiIs({ basarisiz: 409, feedDone: undefined, parts: [{ season: 1, episodes: [2], kaymakDone: true }, { season: 2, episodes: [1] }] })]);
  await s.baslat();
  await s.m.deleteMediaFromHistory(DIZI, 'show'); await dur();
  assert.deepEqual(s.isler().map((j) => j.parts.map((p) => !!p.traktDone)), [[true, false]]);
});
