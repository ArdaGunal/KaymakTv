import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TRAKT, film, filmOrtami, tur } from './film-iskelet-ortam.mjs';

// FILM-YUKLENIYOR-ACIK-KALMA: Trakt emniyet turu `isMoviesLoading`'i açtıktan sonra beklenmedik bir hatayla
// `catch`'e düşerse bayrak kapanmalı; yoksa boş Filmler sekmesi iskelette kalır, hata ekranı hiç gelmez.
// Gerçek mağaza + fetchFreshData + traktEmniyetTuru; Kaymak senkronu düşer, Trakt yanıtı bozuk (catch yolu).
async function catchYolu({ izleme = [] } = {}) {
  const o = filmOrtami();
  o.diskeKoy({ izleme, takvim: [] });
  await o.F.loadCache();
  o.ag.kaymakMi = false; // Trakt'lı hesap
  o.ag.sync = () => Promise.reject(new Error('502'));
  o.ag.takvim = async () => null;
  let bayrakAcildi = false;
  const birak = o.useLibraryStore.subscribe((s, once) => { if (s.isMoviesLoading && !once.isMoviesLoading) bayrakAcildi = true; });
  o.ag.trakt = async () => [{ last_watched_at: 'x' }]; // `item.show` yok: tur içinde TypeError → catch
  const sessiz = [console.error, console.warn, console.log];
  console.error = console.warn = console.log = () => {};
  try {
    await o.F.fetchFreshData(TRAKT, true);
    await tur(20);
  } finally {
    [console.error, console.warn, console.log] = sessiz;
    birak();
  }
  return { o, bayrakAcildi };
}

test('emniyet turu catch: isMoviesLoading kapanır, boş Filmler iskelette kalmaz, hata ekranı gelir', async () => {
  const { o, bayrakAcildi } = await catchYolu();
  assert.equal(bayrakAcildi, true, 'emniyet turu bayrağı açtı (catch yoluna gerçekten girildi)');
  assert.equal(o.magaza().hasSyncError, true, 'catch hata bayrağını koydu');
  assert.equal(o.magaza().isMoviesLoading, false, 'bayrak kapandı');
  assert.equal(o.magaza().isLoading, false);
  assert.deepEqual([o.ekran().izleme, o.ekran().yaklasan], ['hata', 'hata'], 'iskelet değil hata ekranı');
});

test('emniyet turu catch: dolu liste yerinde kalır', async () => {
  const { o } = await catchYolu({ izleme: [film(1)] });
  assert.equal(o.magaza().isMoviesLoading, false);
  assert.deepEqual(o.ekran().izlemeIdleri, [1]);
  assert.equal(o.ekran().izleme, 'liste');
});
