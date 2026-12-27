// ==========================================================================
// ARAYUZ — K-94 · Doğrudan silme yanlış hesaba gitmez (v1.0.4)
// ==========================================================================
// Sınanan SONUÇTUR: iki sunucuda kaç izleme kaldı, hangi istek hangi hesapla gitti, ekran ne gösteriyor.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { A, BASKASI, D2, DIZI, dur, F, B2, IKI, kart, kur, SAHIP, tazelensin, TUR } from './silme-dunyasi.mjs';

const DOGRUDAN = {
  'film · tümü': TUR.film.tumu, 'bölüm · tümü': TUR.bolum.tumu, 'film · son': TUR.film.son, 'bölüm · son': TUR.bolum.son,
  sezon: (s) => s.m.unwatchSeason(DIZI, 1), dizi: (s) => s.m.deleteMediaFromHistory(DIZI, 'show'),
};

for (const [ad, sil] of Object.entries(DOGRUDAN)) {
  test(`${ad}: öbür sekme B'ye geçti → B'de hiçbir şey silinmez, Trakt'a istek yok, ekran geri gelir`, async (t) => {
    const s = await kur(t, { kaymak: IKI }).baslat();
    s.diskOturumu(BASKASI);
    await assert.rejects(sil(s), (e) => e.status === 412);
    await dur();
    assert.deepEqual(s.silmeler().map((g) => g.beklenenSahip), [SAHIP]);
    assert.equal(s.traktSilme().length, 0);
    for (const k of [F, B2]) for (const h of [SAHIP, BASKASI]) assert.deepEqual([s.kaymakta(k, h), s.traktta(k, h)], [2, 2]);
    assert.deepEqual([s.film(), s.bolum()], [2, 2]);
  });

  for (const tur of ['trakt', 'google']) {
    test(`${ad}: ${tur} oturumunda normal silme sahibiyle gider ve silinir`, async (t) => {
      const s = await kur(t, { kaymak: IKI, oturum: tur }).baslat();
      await sil(s); await dur();
      assert.deepEqual(s.silmeler().map((g) => g.beklenenSahip), [SAHIP]);
      assert.ok(s.kaymakta(F) + s.kaymakta(B2) < 4);
      assert.equal(s.traktSilme().length, tur === 'trakt' && !/son/.test(ad) ? 1 : 0);
    });
  }

  test(`${ad}: kuyruk hazır değil (sahip bilinmiyor) → hiçbir silme gitmez`, async (t) => {
    const s = await kur(t, { kaymak: IKI }).baslat();
    s.kuyruk.stopWatchedOutbox();
    await assert.rejects(sil(s), /hazır değil/);
    assert.deepEqual([s.silmeler().length, s.traktSilme().length, s.film(), s.bolum()], [0, 0, 2, 2]);
  });
}

test('412: çağıran önce hatayı alır; ardından kuyruk durur, kimlik ve disk yeniden okunur', async (t) => {
  const s = await kur(t, { kaymak: IKI }).baslat();
  const sira = [];
  s.load('services/auth/oturumOlaylari.ts').onDiskOturumuDenetle(() => sira.push(`denetim:${s.film()}:${s.durum().ready}`));
  s.diskOturumu(BASKASI);
  await TUR.film.tumu(s).catch((e) => sira.push(`hata:${e.status}`));
  await tazelensin();
  assert.deepEqual(sira, ['hata:412', 'denetim:2:false']);
});

test("bellekte Google, diskte aynı hesabın Trakt oturumu: Trakt'tan silinmediği için takip geri gelmez", async (t) => {
  const s = await kur(t, { oturum: 'google' }).baslat();
  const media = { ids: { trakt: 7 }, title: 'F' };
  await s.m.toggleWatchlistStatus(7, 'movie', false, media); await dur();
  await s.m.markMovieAsWatched(7, media); await dur();
  s.diskOturumu(SAHIP, 'trakt');
  s.istekler.length = 0;
  await TUR.film.tumu(s); await tazelensin();
  assert.deepEqual([s.kaymakta(F), s.traktSilme().length, s.say('/library/watchlist')], [0, 0, 0]);
});

test('sahipsiz silme gönderilemez', async (t) => {
  const s = await kur(t, { kaymak: IKI }).baslat();
  for (const [ad, arg] of [['unwatchByEvent', ['x']], ['unwatchSeason', [DIZI, 1]], ['unwatchEpisode', [DIZI, 1, 2]], ['unwatchMovie', [7]],
    ['unwatchLastEpisodePlay', [DIZI, 1, 2]], ['unwatchLastMoviePlay', [7]], ['unwatchShow', [DIZI]]]) {
    await assert.rejects(async () => s.lib[ad](...arg, ''), /hesabı bilinmiyor/, ad);
  }
  assert.equal(s.silmeler().length, 0);
});

test("KaymakTV'den silindi, Trakt silmesinden önce disk B oldu → Trakt silmesi A'nın erişimiyle gider", async (t) => {
  const s = await kur(t, { kaymak: IKI }).baslat();
  const k = s.tut((i) => i.yol === '/library/watched' && i.govde.op === 'sil');
  const soz = TUR.film.tumu(s); await dur();
  s.diskOturumu(BASKASI);
  await k.ac(); await soz;
  assert.deepEqual(s.traktSilme().map((i) => i.anahtar), [A]);
  assert.deepEqual([s.traktta(F), s.traktta(F, BASKASI)], [0, 2]);
});

test("Trakt silmesi 401 alır, disk B'nin → B'nin erişimiyle tekrarlanmaz", async (t) => {
  const s = await kur(t, { kaymak: IKI }).baslat();
  s.olu = new Set([A]);
  const k = s.tut((i) => i.yol === '/library/watched' && i.govde.op === 'sil');
  const soz = TUR.film.tumu(s); await dur();
  s.diskOturumu(BASKASI);
  await k.ac(); await soz; await dur();
  assert.deepEqual(s.traktSilme().map((i) => i.anahtar), [A]);
  assert.equal(s.traktta(F, BASKASI), 2);
});

test('Trakt silmesi 401 alır, oturum aynı → yenilenen erişimle bir kez tekrarlanır', async (t) => {
  const s = await kur(t, { kaymak: IKI }).baslat();
  s.olu = new Set([A]); s.kasaErisimi.set(SAHIP, 'A2-trakt-erisimi');
  for (const x of ['film', 'bolum']) await TUR[x].tumu(s);
  assert.deepEqual(s.traktSilme().map((i) => i.anahtar), [A, 'A2-trakt-erisimi', A, 'A2-trakt-erisimi']);
  assert.deepEqual([s.traktta(F), s.traktta(B2)], [0, 0]);
});

test("akış kartından silme: öbür sekme B'ye geçti → 412, silinmez, genel hata metni", async (t) => {
  const { s, sil, uyarilar } = await kart(t);
  s.diskOturumu(BASKASI);
  await sil({ sunucu: { k: F, damga: D2 }, at: D2 }); await dur();
  assert.deepEqual([s.silmeler().map((g) => g.beklenenSahip), s.kaymakta(F), s.kaymakta(F, BASKASI), uyarilar], [[SAHIP], 2, 2, ['feed:deleteWatchError']]);
});
