// SUNUCU-BOLUM-SIRASI: Trakt bir sezonu yeniden sıralayınca arşiv düzelir (normal arşiv yolu ve plan).
const assert = require('node:assert/strict');
const { join } = require('node:path');
const { baslat } = require('../yardimci');

const T = baslat('SEZON SIRASI');
process.env.ARCHIVE_ROOT = join(T.kok, 'arsiv');
const { getDb, closeArchive, transactionAsync } = require('../../server/archive/db');
const { archiveCatalogResponse } = require('../../server/archive/writer');
const { findByExternal, resolveOrCreate } = require('../../server/archive/identity');
const { summary } = require('../../server/archive/store');
const { sezonPlani, sezonKayitlari, yanitOzeti } = require('../../server/archive/sezonSirasi');
const { altAgacFazlari } = require('../../server/archive/aynaSatirlari');

const TABAN = Date.now() - 10 * 86_400_000;
let sonrakiDizi = 100;

// `sira`: numara sırasıyla Trakt kimlikleri. Ad verilmezse kimlikten gelir.
const bolum = (number, id, title = `Ad ${id}`) => ({ number, title, ids: { trakt: id, tvdb: id + 500_000 } });
const sezon = (dizi, no, bolumler, ek = {}) =>
  ({ number: no, ids: { trakt: dizi * 10 + no }, episode_count: bolumler.length, episodes: bolumler, ...ek });
const sirali = (dizi, idler, no = 1) => sezon(dizi, no, idler.map((id, i) => bolum(i + 1, id)));
const yaz = (dizi, sezonlar, gun = 0) => archiveCatalogResponse({ provider: 'trakt', family: 'show_seasons',
  path: `/shows/${dizi}/seasons`, query: { extended: 'full,episodes' }, data: sezonlar, fetchedAt: TABAN + gun * 86_400_000 });
const kok = (dizi) => findByExternal('trakt:show', String(dizi));
const sahip = (id) => findByExternal('trakt:episode', String(id));
const satirOku = (id) => getDb().prepare('SELECT * FROM entities WHERE kaymak_id=?').get(id);
const yer = (id) => { const r = satirOku(sahip(id)); return r && `${r.season_number}x${r.episode_number}`; };
const goruntu = (dizi) => getDb().prepare(`SELECT b.kaymak_id,b.season_number s,b.episode_number e,b.title FROM entities b
  JOIN entities z ON z.kaymak_id=b.parent_id WHERE z.parent_id=? ORDER BY s,e`).all(kok(dizi)).map((r) => ({ ...r }));
const loglar = (onek) => getDb().prepare('SELECT count(*) n FROM sync_log WHERE detail LIKE ?').get(onek + '%').n;
const kimlikler = () => JSON.stringify(getDb().prepare('SELECT source,source_id,kaymak_id,retired_at FROM external_ids ORDER BY 1,2').all());

/** Diziyi `once` ile kurar, `sonra` yanıtını yazar; numaralar değişmediyse `true`. */
async function dokunulmadi(once, sonra) {
  const dizi = sonrakiDizi++;
  await yaz(dizi, once(dizi));
  const eski = goruntu(dizi).map((r) => `${r.kaymak_id}:${r.s}x${r.e}`);
  const n = loglar('SIRA_DUZELTILDI');
  const hata = loglar('sezon sirasi:');
  const r = await yaz(dizi, sonra(dizi), 1);
  const yeni = new Set(goruntu(dizi).map((k) => `${k.kaymak_id}:${k.s}x${k.e}`));
  // Hata kaydı yok: ret plandan gelmeli, tekil indekse çarpıp geri dönmekten değil.
  return r.ok && eski.every((k) => yeni.has(k)) && loglar('SIRA_DUZELTILDI') === n && loglar('sezon sirasi:') === hata;
}

(async () => {
  T.H('Kural 1: bolumun sahibi Trakt kimligidir');
  await yaz(1, [sirali(1, [11, 12, 13])]);
  const once = new Map([11, 12, 13].map((id) => [id, sahip(id)]));
  const kimlikOnce = kimlikler();
  const alarmOnce = summary().conflicts;
  getDb().prepare("UPDATE entities SET title='6. Bölüm' WHERE kaymak_id=?").run(sahip(12));
  const takas = await yaz(1, [sirali(1, [11, 13, 12])], 1);
  T.ok('Iki yonlu yer degisimi: numara degisir, kaymak_id ve dis kimlikler ayni kalir',
    takas.siraDuzeltilen === 2 && yer(12) === '1x3' && yer(13) === '1x2' && yer(11) === '1x1' &&
    [11, 12, 13].every((id) => sahip(id) === once.get(id)) && kimlikler() === kimlikOnce);
  T.ok('Tasinan bolumun adi ayni yanittan tazelenir', satirOku(sahip(12)).title === 'Ad 12');
  T.ok('Kayit eski ve yeni numarayi tasir; rutin sayilir, alarmi artirmaz',
    getDb().prepare("SELECT detail FROM sync_log WHERE kaymak_id=? AND detail LIKE 'SIRA_%'").get(sahip(12))?.detail
      .startsWith('SIRA_DUZELTILDI: S1 E2 -> E3 trakt:episode/12 ') && summary().conflicts === alarmOnce && summary().kimlikDegisimi >= 2);

  T.H('Zincir kayma ve araya eklenen yeni bolum');
  await yaz(2, [sirali(2, [21, 22, 23, 24])]);
  const zincir = new Map([21, 22, 23, 24].map((id) => [id, sahip(id)]));
  const r2 = await yaz(2, [sirali(2, [21, 29, 22, 23, 24])], 1);
  T.ok('Zincir bir kayar, araya giren yeni bolum bosalan yuvaya acilir',
    r2.siraDuzeltilen === 3 && [[21, 1], [29, 2], [22, 3], [23, 4], [24, 5]].every(([id, n]) => yer(id) === `1x${n}`) &&
    [...zincir].every(([id, k]) => sahip(id) === k) && ![...zincir.values()].includes(sahip(29)) && goruntu(2).length === 5);

  T.H('Kural 4: ayni yanit ikinci kez');
  const ikinciOnce = JSON.stringify(goruntu(2));
  const logOnce = loglar('');
  const r2b = await yaz(2, [sirali(2, [21, 29, 22, 23, 24])], 1);
  T.ok('Ikinci calistirma tasimaz, kayit acmaz, log yazmaz',
    r2b.siraDuzeltilen === 0 && JSON.stringify(goruntu(2)) === ikinciOnce && loglar('') === logOnce);

  T.H('Kural 2: kanit yoksa dokunulmaz');
  T.ok('Kismi yanit: episode_count gelen bolumden fazla', await dokunulmadi(
    (d) => [sirali(d, [d * 100 + 1, d * 100 + 2])], (d) => [{ ...sirali(d, [d * 100 + 2, d * 100 + 1]), episode_count: 3 }]));
  T.ok('Kismi yanit: episode_count hic yok', await dokunulmadi(
    (d) => [sirali(d, [d * 100 + 1, d * 100 + 2])], (d) => [{ ...sirali(d, [d * 100 + 2, d * 100 + 1]), episode_count: undefined }]));
  T.ok('Yanitta ayni numara iki kez', await dokunulmadi(
    (d) => [sirali(d, [d * 100 + 1, d * 100 + 2, d * 100 + 3])],
    (d) => [sezon(d, 1, [bolum(1, d * 100 + 2), bolum(2, d * 100 + 1), bolum(2, d * 100 + 3)])]));
  T.ok('Yanitta ayni Trakt kimligi iki numarada', await dokunulmadi(
    (d) => [sirali(d, [d * 100 + 1, d * 100 + 2])], (d) => [sirali(d, [d * 100 + 2, d * 100 + 1, d * 100 + 2])]));
  T.ok('Yanitta ayni sezon iki kez', await dokunulmadi(
    (d) => [sirali(d, [d * 100 + 1, d * 100 + 2])], (d) => [sirali(d, [d * 100 + 2, d * 100 + 1]), sirali(d, [d * 100 + 2, d * 100 + 1])]));
  T.ok('Yuvasini bosaltmasi gereken bolum yanitta yok', await dokunulmadi(
    (d) => [sirali(d, [d * 100 + 1, d * 100 + 2])], (d) => [sirali(d, [d * 100 + 2])]));
  T.ok('Sezonlar arasi: buradaki bolum yanitta baska sezonda', await dokunulmadi(
    (d) => [sirali(d, [d * 100 + 1, d * 100 + 2, d * 100 + 3])],
    (d) => [sirali(d, [d * 100 + 2, d * 100 + 1]), sirali(d, [d * 100 + 3], 2)]));
  T.ok('Sezonlar arasi: yanittaki bolum baska sezonun kaydinda', await dokunulmadi(
    (d) => [sirali(d, [d * 100 + 1, d * 100 + 2]), sirali(d, [d * 100 + 3], 2)],
    (d) => [sirali(d, [d * 100 + 2, d * 100 + 1, d * 100 + 3])]));
  const birlesik = sonrakiDizi++;
  await yaz(birlesik, [sirali(birlesik, [birlesik * 100 + 1, birlesik * 100 + 2])]);
  getDb().prepare("INSERT INTO external_ids VALUES ('trakt:episode',?,?,0,0,NULL)").run(String(birlesik * 100 + 9), sahip(birlesik * 100 + 1));
  await yaz(birlesik, [sirali(birlesik, [birlesik * 100 + 2, birlesik * 100 + 1])], 1);
  T.ok('Iki Trakt kimligi tasiyan birlesik kayit tasinmaz', yer(birlesik * 100 + 1) === '1x1' && yer(birlesik * 100 + 2) === '1x2');
  const tmdbli = sonrakiDizi++;
  await yaz(tmdbli, [sezon(tmdbli, 1, [bolum(1, tmdbli * 100 + 1)])]);
  await transactionAsync(() => resolveOrCreate({ type: 'episode', externalIds: [{ source: 'tmdb:episode', source_id: '9001' }],
    parentId: findByExternal('trakt:season', String(tmdbli * 10 + 1)), seasonNumber: 1, episodeNumber: 2 }));
  await yaz(tmdbli, [sezon(tmdbli, 1, [bolum(2, tmdbli * 100 + 1)])], 1);
  T.ok('Hedef yuvada Trakt kimligi olmayan kayit varsa tasinmaz', yer(tmdbli * 100 + 1) === '1x1' && loglar('sezon sirasi:') === 0);

  T.H('Eski yanit sirayi geri oynatamaz');
  await yaz(3, [sirali(3, [31, 32])]);
  await yaz(3, [sirali(3, [32, 31])], 5);
  const eski = await yaz(3, [sirali(3, [31, 32])], 4);
  T.ok('Sakli yanittan eski yanit tasimaz', eski.siraDuzeltilen === 0 && yer(32) === '1x1');
  getDb().prepare("UPDATE payloads SET fetched_at=? WHERE kaymak_id=? AND endpoint='show_seasons'").run(TABAN, kok(3));
  const arada = await yaz(3, [sirali(3, [31, 32])], 4.5);
  T.ok('Yuk saklanmadiysa da son duzeltmenin kaynagindan eski yanit tasimaz', arada.siraDuzeltilen === 0 && yer(32) === '1x1');
  const yeni = await yaz(3, [sirali(3, [31, 32])], 6);
  T.ok('Daha yeni yanit sirayi yeniden degistirebilir', yeni.siraDuzeltilen === 2 && yer(31) === '1x1');

  await yaz(7, [sirali(7, [71, 72])], 5);
  T.ok('Hic duzeltme yapilmamis dizide de sakli yanittan eskisi tasimaz',
    (await yaz(7, [sirali(7, [72, 71])], 4)).siraDuzeltilen === 0 && yer(71) === '1x1');

  T.H('Kural 3: ya hepsi ya hicbiri');
  await yaz(4, [sirali(4, [41, 42, 43])]);
  const kesikOnce = JSON.stringify(goruntu(4));
  const kesikLog = loglar('SIRA_DUZELTILDI');
  getDb().exec(`CREATE TRIGGER yarida BEFORE UPDATE OF episode_number ON entities WHEN NEW.kaymak_id='${sahip(42)}' AND NEW.episode_number=3
    BEGIN SELECT RAISE(ABORT,'sahte kesinti'); END`);
  const kesik = await yaz(4, [sirali(4, [43, 41, 42])], 1);
  T.ok('Yarida kesilen esleme sezonu eski halinde birakir, hatayi yazar, dizi yazimini dusurmez',
    kesik.ok && kesik.siraDuzeltilen === 0 && JSON.stringify(goruntu(4)) === kesikOnce && loglar('SIRA_DUZELTILDI') === kesikLog &&
    loglar('sezon sirasi: sahte kesinti') === 1 && !getDb().prepare('SELECT 1 FROM entities WHERE episode_number<0').get());
  getDb().exec('DROP TRIGGER yarida');
  T.ok('Engel kalkinca ayni yanit sezonu duzeltir', (await yaz(4, [sirali(4, [43, 41, 42])], 1)).siraDuzeltilen === 3 && yer(42) === '1x3');

  T.H('Kimligi degisen bolum: sezona dokunulmaz');
  T.ok('Ayni adla yeni kimlikle donen bolum: ad kanit sayilmaz', await dokunulmadi(
    (d) => [sezon(d, 1, [bolum(1, d * 100 + 1), bolum(2, d * 100 + 2, 'Natalia & Kirk'), bolum(3, d * 100 + 3)])],
    (d) => [sezon(d, 1, [bolum(1, d * 100 + 1), bolum(2, d * 100 + 3), bolum(3, d * 100 + 9, 'Natalia & Kirk')])]));
  // Canlı Cupertino (2026-12-30): «God» yeni kimlik aldı, eski kimliği sonra «Natalia & Kirk»e verildi.
  await yaz(9, [sezon(9, 1, [bolum(1, 901, 'Natalia'), bolum(2, 902, 'Khalil'), bolum(3, 903, 'God')])]);
  await yaz(9, [sezon(9, 1, [bolum(1, 901, 'Natalia'), bolum(2, 902, 'Khalil'), bolum(3, 909, 'God')])], 1);
  const canliOnce = JSON.stringify(goruntu(9).map((r) => [r.kaymak_id, r.e]));
  const canliYanit = [sezon(9, 1, [bolum(1, 902, 'Khalil'), bolum(2, 903, 'Natalia'), bolum(3, 909, 'God')])];
  const canli = await yaz(9, canliYanit, 2);
  const canliPlan = sezonPlani(canliYanit[0], sezonKayitlari(getDb(), findByExternal('trakt:season', '91')), yanitOzeti(canliYanit), () => true);
  T.ok('Baska bolumde emekli olmus kimlik geri gelirse dokunulmaz, nedeni soylenir',
    canli.siraDuzeltilen === 0 && JSON.stringify(goruntu(9).map((r) => [r.kaymak_id, r.e])) === canliOnce &&
    canliPlan.neden === 'emekli_kimlik_geri_gelmis' && sahip(903) === sahip(909));

  // E1 = etkin A + emekli X, E2 = B. X, E1'in kendi numarasında geri gelir: «taşınan» sayılmaz ama yeri tutar.
  await yaz(10, [sirali(10, [1001, 1002])]);
  await yaz(10, [sirali(10, [1003, 1002])], 1);
  const emekliOnce = JSON.stringify(goruntu(10).map((r) => [r.kaymak_id, r.e]));
  const emekli = await yaz(10, [sirali(10, [1001, 1003, 1002])], 2);
  T.ok('Yerinde duran emekli kimlik de sezonu durdurur, sezon yarim kalmaz',
    sahip(1001) === sahip(1003) && emekli.siraDuzeltilen === 0 && JSON.stringify(goruntu(10).map((r) => [r.kaymak_id, r.e])) === emekliOnce);

  T.H('Yabanci sezon');
  await yaz(11, [sirali(11, [1101, 1102])]);
  await yaz(12, [sirali(12, [1201])]);
  const yabanciOnce = JSON.stringify(goruntu(11).map((r) => [r.kaymak_id, r.e]));
  const yabanci = await yaz(12, [{ ...sirali(12, [1102, 1101]), ids: { trakt: 111 } }], 1);
  T.ok('Baska dizinin sezon kimligini tasiyan yanit o dizinin sirasini oynatmaz',
    yabanci.siraDuzeltilen === 0 && JSON.stringify(goruntu(11).map((r) => [r.kaymak_id, r.e])) === yabanciOnce);

  T.H('Plan saf hesap: neden dokunulmadigini soyler, yazmaz');
  const zId = findByExternal('trakt:season', '21');
  const yanit = [{ ...sirali(2, [29, 21, 22, 23, 24]), episode_count: 7 }];
  const planOnce = JSON.stringify(goruntu(2));
  const plan = sezonPlani(yanit[0], sezonKayitlari(getDb(), zId), yanitOzeti(yanit), () => false);
  T.ok('Eksik yanitta neden ve istenen numaralar doner', plan.durum === 'dokunulmaz' && plan.neden === 'sezon_yaniti_eksik' &&
    plan.tasinan.length === 2 && JSON.stringify(goruntu(2)) === planOnce);

  T.H('Ayna: tasinanlar art arda gider');
  await yaz(6, [sirali(6, [61, 62, 63, 64, 65, 66])]);
  await yaz(6, [sirali(6, [61, 66, 63, 64, 65, 62])], 1);
  getDb().prepare('UPDATE entities SET updated_at=? WHERE parent_id=?').run(Date.now(), findByExternal('trakt:season', '61'));
  const aynadaki = altAgacFazlari(getDb(), [kok(6)]).flatMap((f) => f.satirlar).filter((r) => r.type === 'episode').map((r) => r.episode_number);
  T.ok('Ayni damgali bolumler numara sirasiyla dizilir', aynadaki.join(',') === '1,2,3,4,5,6');
  assert.equal(getDb().prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  closeArchive();
  T.bitir();
})().catch((e) => { console.error(e); process.exit(1); });
