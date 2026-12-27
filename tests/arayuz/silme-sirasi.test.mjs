// ==========================================================================
// ARAYUZ — K-94 · Geciken silme yeni işareti düşürmez (v1.0.4)
// ==========================================================================
// Sınanan SONUÇTUR: iki sunucuda kaç izleme kaldı, hangi istek hangi hesapla gitti, ekran ne gösteriyor.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { D1, D2, D3, dur, DK, F, FILM, kart, kur, SAAT, SAHIP, TUR } from './silme-dunyasi.mjs';

for (const [ad, x] of Object.entries(TUR)) {
  const silme = (i) => i.yol === '/library/watched' && i.govde.op === 'sil';
  test(`${ad}: sil (yanıt gecikir) → yeniden işaretle → yanıt gelir: iki tarafta da 1 izleme`, async (t) => {
    const s = await kur(t, { kaymak: { [x.k]: [D1] } }).baslat();
    const k = s.tut(silme);
    const soz = x.tumu(s); await dur();
    await s.isaretle(ad);
    assert.equal(s.kaymakta(x.k), 1, 'KaymakTV yazımı silmenin yanıtını beklemez');
    assert.equal(s.traktEkleme().length, 0, "Trakt eklemesi silmeden önce gitmez");
    await k.ac(); await soz; await dur();
    assert.deepEqual([s.kaymakta(x.k), s.traktta(x.k), s.isler().length], [1, 1, 0]);
    const sira = s.istekler.filter((i) => i.yol.startsWith('/sync/history')).map((i) => i.yol);
    assert.deepEqual(sira, ['/sync/history/remove', '/sync/history']);
  });

  test(`${ad}: Trakt silmesi yoldayken yeniden işaretlenir: ekleme arkasından gider`, async (t) => {
    const s = await kur(t, { kaymak: { [x.k]: [D1] } }).baslat();
    const k = s.tut((i) => i.yol === '/sync/history/remove', false);
    const soz = x.tumu(s); await dur();
    await s.isaretle(ad);
    assert.deepEqual([s.kaymakta(x.k), s.traktEkleme().length], [1, 0]);
    await k.ac(); await soz; await dur();
    assert.deepEqual([s.kaymakta(x.k), s.traktta(x.k), s.isler().length], [1, 1, 0]);
  });

  test(`${ad}: Trakt kilitliyken işaretle → sil (gecikir) → işaretle: eski iş düşer, yenisi kalır ve kilit açılınca yazılır`, async (t) => {
    const s = await kur(t).baslat();
    s.traktDurumu = () => 423;
    await s.isaretle(ad, D1);
    assert.equal(s.isler().length, 1);
    const k = s.tut(silme);
    const soz = x.tumu(s); await dur();
    await s.isaretle(ad, D3);
    await k.ac(); await soz; await dur();
    assert.deepEqual(s.isler().map((j) => j.watchedAt), [D3]);
    s.traktDurumu = null; await s.ileri(SAAT + DK);
    assert.deepEqual([s.kaymak.get(SAHIP).get(x.k), s.trakt_.get(SAHIP).get(x.k)], [[D3], [D3]]);
  });

  for (const [neden, kurulum] of [
    ['KaymakTV silmesi 500', (s) => { s.workerDurumu = (i) => (silme(i) ? 500 : 0); }],
    ['KaymakTV silmesi zaman aşımı', (s) => { s.workerDurumu = (i) => (silme(i) ? 'ag' : 0); }],
    ['Trakt silmesi 500', (s) => { s.traktDurumu = (i) => (i.yol === '/sync/history/remove' ? 500 : 0); }],
  ]) {
    test(`${ad}: ${neden} → bekletilen Trakt eklemesi bırakılır`, async (t) => {
      const s = await kur(t, { kaymak: { [x.k]: [D1] } }).baslat();
      kurulum(s);
      const k = s.tut(silme, false);
      const soz = x.tumu(s).catch(() => {}); await dur();
      await s.isaretle(ad, D3);
      assert.equal(s.traktEkleme().length, 0);
      await k.ac(); await soz; await dur();
      assert.deepEqual([s.traktEkleme().length, s.isler().length], [1, 0]);
    });
  }

  test(`${ad}: silme sürerken çıkış ve yeniden giriş: bekletme yeni oturuma taşınmaz`, async (t) => {
    const s = await kur(t, { kaymak: { [x.k]: [D1] } }).baslat();
    const k = s.tut(silme);
    const soz = x.tumu(s).catch((e) => e.code); await dur();
    await s.yeniGiris();
    await s.isaretle(ad, D3);
    assert.deepEqual([s.traktEkleme().length, s.isler().length], [1, 0]);
    await k.ac();
    assert.equal(await soz, 'ERR_CANCELED');
    assert.equal(s.traktSilme().length, 0);
  });

  test(`${ad}: silme sürerken erişim yenilenir (kuyruk yeniden başlar): sıra yine korunur`, async (t) => {
    const s = await kur(t, { kaymak: { [x.k]: [D1] } }).baslat();
    const k = s.tut(silme);
    const soz = x.tumu(s); await dur();
    await s.ac('A2-trakt-erisimi');
    await s.isaretle(ad, D3);
    assert.equal(s.traktEkleme().length, 0);
    await k.ac(); await soz; await dur();
    assert.deepEqual([s.kaymakta(x.k), s.traktta(x.k), s.isler().length], [1, 1, 0]);
    assert.deepEqual(s.traktSilme().map((i) => i.anahtar), ['A2-trakt-erisimi']);
  });

  test(`${ad}: silme yanıtı kuyruk yeni erişimle açılırken gelir: bekleyen eski iş yine düşer`, async (t) => {
    const s = await kur(t).baslat();
    s.traktDurumu = (i) => (i.yol === '/sync/history' ? 423 : 0);
    await s.isaretle(ad, D1);
    const k = s.tut(silme);
    const soz = x.tumu(s); await dur();
    // Diskten açılış, silme yanıtından sonra biter.
    let ac; const kapi = new Promise((r) => { ac = r; });
    s.diskKapisi = kapi;
    const acilis = s.kuyruk.startWatchedOutbox('A2-trakt-erisimi', SAHIP);
    await k.ac();
    ac(); s.diskKapisi = null;
    await acilis; await soz; await dur();
    assert.deepEqual([s.isler().length, s.traktSilme().length], [0, 1]);
  });

  test(`${ad}: 350 ms arayla iki işten son izleme silinir: öbürünün Trakt işi kalır`, async (t) => {
    const s = await kur(t).baslat();
    s.traktDurumu = () => 423;
    const [ilk, son] = ['2026-12-20T20:00:01.900Z', '2026-12-20T20:00:02.250Z'];
    await s.isaretle(ad, ilk); await s.isaretle(ad, son);
    assert.equal(s.isler().length, 2);
    await x.son(s); await dur();
    assert.deepEqual(s.isler().map((j) => j.watchedAt), [ilk]);
    s.traktDurumu = null; await s.ileri(SAAT + DK);
    assert.deepEqual([s.kaymak.get(SAHIP).get(x.k), s.trakt_.get(SAHIP).get(x.k)], [[ilk], [ilk]]);
  });

  test(`${ad}: Trakt silmesi yoldayken bekleyen başka içeriğin Trakt yazımı sürer`, async (t) => {
    const s = await kur(t, { kaymak: { [x.k]: [D1] } }).baslat();
    const oteki = ad === 'film' ? 'bolum' : 'film';
    const ekleme = s.tut((i) => i.yol === '/sync/history');
    await s.isaretle(ad, D2); await s.isaretle(oteki, D3); // ilki yolda, öbürü sırada
    const silme = s.tut((i) => i.yol === '/sync/history/remove');
    const soz = x.tumu(s); await dur();
    await ekleme.ac();
    assert.equal(silme.tutuldu, true);
    assert.equal(s.traktta(TUR[oteki].k), 1);
    await silme.ac(); await soz; await dur();
    assert.deepEqual([s.traktta(x.k), s.traktta(TUR[oteki].k), s.isler().length], [0, 1, 0]);
  });

  test(`${ad}: Trakt kilitli ya da yanıtsızken başka içerik işaretlemesi ve geri alma beklemez`, async (t) => {
    const s = await kur(t, { kaymak: { [x.k]: [D1] } }).baslat();
    const k = s.tut((i) => i.yol === '/sync/history/remove');
    const soz = x.tumu(s); await dur();
    const oteki = ad === 'film' ? 'bolum' : 'film';
    await s.isaretle(oteki, D3);
    assert.deepEqual([s.kaymakta(TUR[oteki].k), s.traktta(TUR[oteki].k)], [1, 1], 'yalnız silinen içerik bekletilir');
    await TUR[oteki].son(s);
    assert.equal(s.kaymakta(TUR[oteki].k), 0);
    await k.ac(); await soz;
  });
}

test('akış kartından silme: sunucunun SANİYEYE kesilmiş damgası yalnız o saniyenin işini düşürür', async (t) => {
  const { s, sil } = await kart(t, { kaymak: {} });
  s.traktDurumu = () => 423;
  const [ilk, son] = ['2026-12-20T20:00:01.900Z', '2026-12-20T20:00:02.250Z'];
  await s.isaretle('film', ilk); await s.isaretle('film', son);
  await sil({ sunucu: { k: F, damga: son }, at: '2026-12-20T20:00:02+00:00' }); await dur();
  assert.deepEqual([s.isler().map((j) => j.watchedAt), s.kaymak.get(SAHIP).get(F)], [[ilk], [ilk]]);
});

test('Korunan · silme sürerken çevrimdışı işaret + zorla kapatma: açılınca iki tarafa da bir kez yazılır', async (t) => {
  const s = await kur(t, { kaymak: { [F]: [D1] } }).baslat();
  const k = s.tut((i) => i.yol === '/library/watched' && i.govde.op === 'sil');
  void TUR.film.tumu(s).catch(() => {}); await dur();
  s.workerDurumu = () => 'ag';
  await s.isaretle('film', D3);
  const kayit = JSON.parse(s.depo.get('kaymak-watched-outbox-v1:' + SAHIP));
  assert.deepEqual([kayit.version, kayit.jobs.length], [1, 1]);
  // Yeni süreç: yalnız disk kalır.
  const y = kur(t);
  y.depo.set('kaymak-watched-outbox-v1:' + SAHIP, JSON.stringify(kayit));
  await y.baslat(); await y.ileri(DK);
  assert.deepEqual([y.kaymak.get(SAHIP).get(F), y.trakt_.get(SAHIP).get(F), y.isler().length], [[D3], [D3], 0]);
  await k.ac();
});

test('Korunan · hızlı üçlü dokunuş, silme sürerken de, tek kayıttır; bilinçli yeniden izleme 2x yapar', async (t) => {
  const s = await kur(t, { kaymak: { [F]: [D1] }, taklit: {
    '../context/LibraryContext': { useLibraryActions: () => ({ markMovieAsWatched: (...a) => s.m.markMovieAsWatched(...a) }) },
    '../utils/confirmDialog': { notify: () => assert.fail('hata uyarısı') },
    '../store/bitisAniStore': { useBitisAniStore: { getState: () => ({ bitir() {}, birak() {} }) } },
  } }).baslat();
  const { useFilmIzle } = s.load('hooks/useFilmIzle.ts');
  const izle = s.R.baglan(() => useFilmIzle({ id: FILM, movie: { ids: { trakt: FILM }, title: 'F' } }));
  const k = s.tut((i) => i.yol === '/library/watched' && i.govde.op === 'sil');
  const soz = TUR.film.tumu(s); await dur();
  // Her dokunuşun damgası ayrı: tekilleştiren sunucunun damga eşitliği değil, dokunuş kilididir.
  const dokunuslar = [0, 1, 2].map((n) => { s.simdi += n * 150; return izle()(); });
  await Promise.all(dokunuslar); await dur();
  await k.ac(); await soz; await dur();
  assert.deepEqual([s.kaymakta(F), s.traktta(F), s.film()], [1, 1, 1]);
  s.simdi += DK;
  await izle()(); await dur();
  assert.deepEqual([s.kaymakta(F), s.traktta(F), s.film()], [2, 2, 2]);
});
