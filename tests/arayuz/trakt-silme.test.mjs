// ==========================================================================
// ARAYUZ — v1.0.4 denetim duzeltmeleri: hesap degisiminde Trakt silmesi, son izlemeyi geri alma
// ==========================================================================
// GERCEK mutasyonlar + gercek kuyruk (kuyruk-dunyasi.mjs). Trakt silmesi gercekteki gibi erisimi
// CAGRILDIGI anda okur: `silinen` her silmenin hangi hesabin erisimiyle gittigini tutar.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AT, bolumler, dunya, dur, film, trakt } from './kuyruk-dunyasi.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ESKI = '2026-12-01T00:00:00.000Z';

async function kur(yanit = {}) {
  const d = dunya(root);
  const silinen = [];
  const sil = (ad) => async () => { silinen.push(`${ad}:${s.token}`); };
  const worker = async () => ({ success: true, ...yanit });
  const log = { logError: (ad) => s.uyari.push(ad), logWarning() {} };
  const bos = () => {};
  const s = d.surec('A-erisimi', {
    '../../traktApi': { removeFromHistoryTrakt: sil('yapim'), removeEpisodeFromHistoryTrakt: sil('bolum'), removeSeasonFromHistoryTrakt: sil('sezon') },
    '../../api/library': { kaymakKullanicisiMi: async () => false, unwatchShow: worker, unwatchMovie: worker, unwatchEpisode: worker,
      unwatchSeason: worker, unwatchLastEpisodePlay: worker, unwatchLastMoviePlay: worker },
    '../utils': { CACHE_KEYS: {}, safeStorageSet: async () => {}, persistShowProgressMap: bos, setShowProgressMap: bos, setWatchedMovies: bos },
    './gecmisGeriAl': { gecmistenCikar: () => ({ tamamla() {}, geriAl() {} }) }, './koleksiyonGeriAl': {}, '../watchlistKotasi': {},
    '../mediaMeta': { mediaFor: (id) => ({ ids: { trakt: id } }) },
    './progressState': { nesliArtir: () => 1, ilerlemeNesli: new Map(), kaymakIlerlemeTazele: async () => null, tazelemeyiPlanla: bos,
      geriAlVeyaTazele: bos, izlenmeyenDiziyiDusur: bos,
      mevcutIlerleme: () => ({ seasons: [{ number: 1, episodes: [{ number: 2, completed: true, plays: 2 }] }] }) },
    '../../utils/errorLog': log, '../../../utils/metrics': { recordMutationResult: bos },
  });
  s.kutuphane.watchedMovies = [{ plays: 2, movie: { ids: { trakt: 1 } } }];
  await s.ac();
  const al = (dosya) => s.load(`services/library/mutations/${dosya}.ts`);
  return { d, s, silinen, al };
}

const YOLLAR = [
  ['film', film(1), (al) => al('collections').deleteMediaFromHistory(1, 'movie'), 'yapim'],
  ['bolum', bolumler(4, 1, [1, 2]), (al) => al('progressUndo').unwatchEpisode(4, 1, 2), 'bolum'],
  ['sezon', bolumler(4, 1, [1, 2]), (al) => al('progressUndo').unwatchSeason(4, 1), 'sezon'],
];
for (const [ad, is, calistir, tur] of YOLLAR) {
  /** Trakt'a yazma POST'u yoldayken silmeyi baslatir; `arada` beklerken calisir. */
  const sahne = async (arada) => {
    const w = await kur();
    let ac; w.d.traktKapisi = new Promise((r) => { ac = r; });
    await w.s.ekle(is); await w.s.dene();
    assert.equal(w.d.traktIstekleri().length, 1, 'ekleme yolda');
    const soz = calistir(w.al).then(() => 'bitti', (e) => e.code ?? String(e));
    await dur();
    assert.deepEqual(w.silinen, [], 'yoldaki ekleme bitmeden silinmez');
    await arada(w); ac();
    const sonuc = await soz; await dur();
    return { ...w, sonuc };
  };
  test(`Silme (${ad}): POST yoldayken hesap degisirse Trakt'a hic silme gitmez`, async () => {
    const w = await sahne(async ({ s }) => { s.kusak.oturumKusaginiIlerlet(); await s.ac('B-erisimi'); });
    assert.deepEqual([w.silinen, w.sonuc], [[], 'ERR_CANCELED']);
  });
  test(`Silme (${ad}): hesap ayniyken yoldaki eklemeden sonra bir kez silinir; erisim yenilemesi durdurmaz`, async () => {
    assert.deepEqual((await sahne(async () => {})).silinen, [`${tur}:A-erisimi`]);
    const yenilenen = await sahne(async ({ s }) => { await s.ac('A-yeni'); });
    assert.deepEqual([yenilenen.silinen, yenilenen.sonuc], [[`${tur}:A-yeni`], 'bitti']);
  });
}

for (const [ad, is, geriAl] of [
  ['film', film(1, ESKI), (al) => al('sonIzleme').unwatchLastMoviePlay(1)],
  ['bolum', bolumler(4, 1, [2], ESKI), (al) => al('sonIzleme').unwatchLastEpisodePlay(4, 1, 2)],
]) {
  test(`Son izlemeyi geri al (${ad}): yalniz sunucunun sildigi izlemenin bekleyen eklemesi duser`, async () => {
    const kalan = async (watchedAt) => {
      const w = await kur({ watchedAt });
      w.d.trakt = trakt(423); await w.s.ekle(is); await w.s.dene();
      assert.equal(w.d.isler().length, 1);
      await geriAl(w.al); await dur();
      assert.deepEqual(w.silinen, []);
      return w.d.isler().length;
    };
    assert.equal(await kalan(AT), 1, 'baska cihazdan gelen daha yeni izleme silindi: bekleyen eski kalir');
    assert.equal(await kalan(null), 1, 'damga yok: dokunulmaz');
    assert.equal(await kalan(undefined), 1, 'alan yok: dokunulmaz');
    assert.equal(await kalan('2026-12-01T00:00:00+00:00'), 0, 'silinen izleme bekleyenin kendisi');
  });
}
