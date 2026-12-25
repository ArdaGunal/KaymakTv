// ==========================================================================
// ARAYUZ — v1.0.4 denetim duzeltmeleri: alani eksik ve kirpilmis kutuphane yaniti
// ==========================================================================
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tsLoader } from '../ts-test-loader.mjs';
import { dunya, film } from './kuyruk-dunyasi.mjs';
import { tamYanit } from './kutuphane-yaniti.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('Kuyruk sonrasi okuma: alani eksik yanit kutuphaneyi ve kuyrugu degistirmez, tam yanit gelince is duser', async () => {
  const d = dunya(root); d.okuma = () => ({ success: true });
  const s = d.surec(); const yazilan = [];
  s.kutuphane.setWatchedShows = (l) => { yazilan.push(l.length); };
  await s.ac(); yazilan.length = 0;
  await s.ekle(film(1)); yazilan.length = 0; await s.dene();
  const { filmler, ...eksik } = tamYanit();
  d.okuma = () => eksik; await s.gecir(60000);
  assert.ok(d.say('/library/sync') >= 2);
  // Bekleyen isin yansitmasi ayni (bos) listeyi yeniden yazabilir; is teyitli sayilmaz.
  assert.deepEqual([d.isler().length, s.durum.pendingCount, s.durum.hasError], [1, 1, true]);
  d.okuma = () => tamYanit(); await s.gecir(10 * 60000);
  assert.deepEqual([d.isler().length, s.durum.pendingCount, s.durum.hasError], [0, 0, false]);
});

// ── Kirpilmis yanit ──────────────────────────────────────────────────────
const { kirpilaniBirlestir } = tsLoader(root)('services/library/kirpilmisYanit.ts');
const sezon = (number, izlenen, plays = 1) => ({ number, episodes: [1, 2].map((n) => ({ number: n, completed: izlenen.includes(n), plays: izlenen.includes(n) ? plays : 0 })) });
const ilerleme = (...seasons) => ({ aired: 6, completed: seasons.flatMap((s) => s.episodes).filter((b) => b.completed).length, seasons });
const kutuphane = (diziler, filmler = {}) => ({
  showProgressMap: Object.fromEntries(Object.entries(diziler).map(([id, i]) => [id, i])),
  watchedShows: Object.entries(diziler).map(([id, i]) => ({ show: { ids: { trakt: +id } }, last_watched_at: `${i.completed}` })),
  watchedMovies: Object.entries(filmler).map(([id, plays]) => ({ plays, movie: { ids: { trakt: +id } } })),
});
const duz = (x) => JSON.parse(JSON.stringify(x));

test('Kirpilmis yanit: kismen gelen dizinin eldeki ilerlemesi azalmaz, gelmeyen silinmez, yeni izleme yazilir', () => {
  const dolu = ilerleme(sezon(1, [1, 2]), sezon(2, [1, 2]), sezon(3, [1]));
  const eldeki = kutuphane({ 1: dolu, 2: ilerleme(sezon(1, [1])), 3: ilerleme(sezon(1, [1])) }, { 7: 3, 8: 1 });
  const gelen = kutuphane({ 1: ilerleme(sezon(1, [1, 2])), 2: ilerleme(sezon(1, [1, 2])), 4: ilerleme(sezon(1, [1])) }, { 7: 1, 9: 1 });
  const s = duz(kirpilaniBirlestir(gelen, eldeki));
  assert.deepEqual(Object.entries(s.showProgressMap).map(([id, i]) => `${id}:${i.completed}`), ['1:5', '2:2', '3:1', '4:1']);
  assert.deepEqual(s.showProgressMap[1], duz(dolu));
  assert.deepEqual(s.watchedShows.map((o) => `${o.show.ids.trakt}:${o.last_watched_at}`).sort(), ['1:5', '2:2', '3:1', '4:1'], 'liste ilerlemeyle ayni kaynaktan');
  assert.deepEqual(s.watchedMovies.map((o) => `${o.movie.ids.trakt}:${o.plays}`).sort(), ['7:3', '8:1', '9:1']);
});

test('Kirpilmis yanit: sayi ayni olsa da eldeki bolum ya da tekrar eksikse eldeki kalir', () => {
  const dene = (eski, yeni) => duz(kirpilaniBirlestir(kutuphane({ 1: yeni }), kutuphane({ 1: eski })).showProgressMap[1]);
  const s1 = ilerleme(sezon(1, [1, 2])), s2 = ilerleme(sezon(2, [1, 2])), tekrar = ilerleme(sezon(1, [1, 2], 2));
  assert.deepEqual(dene(s1, s2), duz(s1), 'baska sezon');
  assert.deepEqual(dene(tekrar, s1), duz(tekrar), 'eksik tekrar');
  assert.deepEqual(dene(s1, tekrar), duz(tekrar), 'artan tekrar yazilir');
  const sayac = { aired: 6, completed: 4 };
  assert.deepEqual(dene(sayac, s1), sayac, 'bolum listesi olmayan eldeki sayac');
});
