// ==========================================================================
// ARAYUZ — K-94 · «Son izlemeyi geri al» toplu silmeye dönmez (v1.0.4)
// ==========================================================================
// Sınanan SONUÇTUR: iki sunucuda kaç izleme kaldı, hangi istek hangi hesapla gitti, ekran ne gösteriyor.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { D1, D2, D3, DIZI, dur, F, B2, FILM, IKI, kur, SAHIP, tazelensin, TUR } from './silme-dunyasi.mjs';

/** Ekrandaki sayıyı sunucudan bağımsız değiştirir (emniyet turunun Trakt sayısını yazması gibi). */
const ekranda = (s, plays) => {
  const depo = s.depo_.getState();
  depo.setWatchedMovies(plays ? [{ plays, last_watched_at: D1, movie: { ids: { trakt: FILM }, title: 'F' } }] : []);
  const p = JSON.parse(JSON.stringify(depo.showProgressMap[DIZI]));
  Object.assign(p.seasons[0].episodes[1], { completed: plays > 0, plays });
  depo.setShowProgressMap({ ...depo.showProgressMap, [DIZI]: p });
};

for (const [ad, x] of Object.entries(TUR)) {
  test(`${ad}: ekran 1, sunucu 2 → yalnız son izleme silinir, ekran gerçek sayıya döner`, async (t) => {
    const s = await kur(t, { kaymak: IKI }).baslat();
    ekranda(s, 1);
    await x.son(s); await tazelensin();
    assert.deepEqual(s.silmeler().map(({ sonuncu, tumu }) => [sonuncu, tumu]), [[true, undefined]]);
    assert.equal(s.traktSilme().length, 0);
    assert.deepEqual([s.kaymakta(x.k), s.traktta(x.k), x.sayi(s)], [1, 2, 1]);
  });

  test(`${ad}: ekran 1, sunucu 1 → izlenmemiş olur, listeler tutarlı, Trakt'a toplu silme yok`, async (t) => {
    const s = await kur(t, { kaymak: { [x.k]: [D1] } }).baslat();
    await x.son(s); await tazelensin();
    assert.deepEqual([s.kaymakta(x.k), x.sayi(s), s.silmeler().filter((g) => g.tumu).length, s.traktSilme().length], [0, 0, 0, 0]);
    const m = s.depo_.getState();
    assert.equal(ad === 'film' ? m.watchedMovies.length : m.watchedShows.length, 0);
  });

  test(`${ad}: sunucu 0 sildi (silinen: 0) → ekran sunucuyla eşitlenir`, async (t) => {
    for (const plays of [1, 3]) {
      const s = await kur(t, { kaymak: ad === 'film' ? { [B2]: [D1] } : { [F]: [D1], [`d${DIZI}:1:1`]: [D1] } }).baslat();
      ekranda(s, plays);
      await x.son(s); await tazelensin();
      assert.deepEqual([x.sayi(s), s.silmeler().filter((g) => g.tumu).length], [0, 0], `ekranda ${plays}`);
    }
  });

  test(`${ad}: ekran 3, sunucu 3 → 2; ikinci geri alma 1 bırakır`, async (t) => {
    const s = await kur(t, { kaymak: { [x.k]: [D1, D2, D3] } }).baslat();
    await x.son(s);
    assert.equal(x.sayi(s), 2);
    await x.son(s); await tazelensin();
    assert.deepEqual([s.kaymakta(x.k), x.sayi(s), s.traktSilme().length], [1, 1, 0]);
  });

  test(`${ad}: gerçek sayı okunamazsa geri alma başarılı kalır, sonraki geri alma ve işaretleme engellenmez`, async (t) => {
    const s = await kur(t, { kaymak: IKI }).baslat();
    ekranda(s, 1);
    s.workerDurumu = (i) => (i.yol === '/library/sync' ? 502 : 0);
    await x.son(s); await tazelensin();
    assert.equal(s.kaymakta(x.k), 1);
    assert.deepEqual([s.durum().hasError, s.durum().pendingCount], [false, 0]);
    s.workerDurumu = null;
    await x.tumu(s);
    assert.equal(s.kaymakta(x.k), 0);
  });

  test(`${ad}: «tümünü kaldır» aynen: tumu:true, Trakt'ta da silinir`, async (t) => {
    const s = await kur(t, { kaymak: IKI }).baslat();
    await x.tumu(s); await tazelensin();
    assert.deepEqual([s.silmeler().map((g) => g.tumu), s.traktSilme().length, s.kaymakta(x.k), s.traktta(x.k), x.sayi(s)], [[true], 1, 0, 0, 0]);
  });
}


test('üç çağıran da «son» seçiminde yalnız son izlemeyi geri alan işlevi çağırır', () => {
  const oku = (f) => fs.readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
  assert.match(oku('app/movie/[id].tsx'), /if \(secim === 'son'\) await unwatchLastMoviePlay\(traktIdNum\);/);
  assert.match(oku('hooks/useEpisodeActions.ts'), /if \(secim === 'son'\) await unwatchLastEpisodePlay\(showTraktId, sNum, eNum\);/);
  const son = oku('hooks/useShowDetailHandlers.ts').match(/await unwatchLastEpisodePlay\([\s\S]*?\n  \}, \[/)[0];
  assert.doesNotMatch(son, /unwatchEpisode\(|deleteMediaFromHistory/);
});

for (const oturum of ['google', 'trakt']) {
  test(`${oturum}: son izleme de gidince önceki takip ${oturum === 'google' ? 'geri gelir' : "Trakt'ta izleme durduğu için geri gelmez"}`, async (t) => {
    const s = await kur(t, { oturum }).baslat();
    const media = { ids: { trakt: FILM }, title: 'F' };
    await s.m.toggleWatchlistStatus(FILM, 'movie', false, media); await dur();
    await s.m.markMovieAsWatched(FILM, media); await dur();
    s.istekler.length = 0;
    await TUR.film.son(s); await tazelensin();
    const takip = s.istekler.filter((i) => i.yol === '/library/watchlist').map((i) => i.govde.op);
    assert.deepEqual([s.kaymakta(F), s.film(), takip], [0, 0, oturum === 'google' ? ['ekle'] : []]);
  });
}

test('google: sunucuda izleme kaldıysa film takibe geri eklenmez', async (t) => {
  const s = await kur(t, { oturum: 'google' }).baslat();
  const media = { ids: { trakt: FILM }, title: 'F' };
  await s.m.toggleWatchlistStatus(FILM, 'movie', false, media); await dur();
  await s.m.markMovieAsWatched(FILM, media); await dur();
  s.kaymak.get(SAHIP).get(F).unshift(D1); // başka cihazdan gelen eski izleme
  s.istekler.length = 0;
  await TUR.film.son(s); await tazelensin();
  assert.deepEqual([s.kaymakta(F), s.film(), s.say('/library/watchlist')], [1, 1, 0]);
});

test('film: ilk okuma düşerse bir kez daha denenir', async (t) => {
  const s = await kur(t, { kaymak: IKI }).baslat();
  ekranda(s, 1);
  let dusen = 0;
  s.workerDurumu = (i) => (i.yol === '/library/sync' && !dusen++ ? 502 : 0);
  await TUR.film.son(s); await tazelensin();
  assert.deepEqual([dusen > 1, s.film()], [true, 1]);
});
