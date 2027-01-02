const path = require('path');
const { baslat, AR, PROJE_KOKU } = require('../yardimci');

const T = baslat('SEZON VE BOLUM TMDB TEKILLIGI', { kokOneki: 'arsiv-tmdb-tekil-' });
const db = require(path.join(AR, 'db'));
const { archiveCatalogResponse } = require(path.join(AR, 'writer'));
const { summary } = require(path.join(AR, 'store'));
const { arsivYedekSina } = require(path.join(PROJE_KOKU, 'server', 'yedek', 'sinama'));

const bolum = (numara, trakt, tmdb, diger = {}) => ({
  season: 14, number: numara, title: `Bolum ${numara}`, ids: { trakt, tmdb, ...diger },
});

(async () => {
  if (!db.initArchive().enabled) throw new Error('Arsiv acilamadi');
  const h = db.getDb();
  const kimlik = h.prepare('SELECT * FROM external_ids WHERE source = ? AND source_id = ?');
  const aktif = h.prepare(`SELECT source_id FROM external_ids
    WHERE kaymak_id = ? AND source = ? AND retired_at IS NULL ORDER BY source_id`);
  const degerler = (sahip, kaynak) => aktif.all(sahip, kaynak).map((r) => r.source_id).join(',');
  const degisimler = h.prepare("SELECT at, event, detail FROM sync_log WHERE kaymak_id = ? AND detail LIKE 'KIMLIK_DEGISIMI:%' ORDER BY id");
  const gunlukSayisi = h.prepare('SELECT count(*) AS n FROM sync_log');
  const bolumNumarasi = h.prepare('SELECT episode_number FROM entities WHERE kaymak_id = ?');
  let fetchedAt = Date.now();
  async function yaz(dizi, sezonTrakt, sezonTmdb, episodes) {
    const sonuc = await archiveCatalogResponse({
      provider: 'trakt', family: 'show_seasons', path: `/shows/${dizi}/seasons`,
      query: { extended: 'full,episodes' }, fetchedAt: fetchedAt++,
      data: [{ number: 14, ids: { trakt: sezonTrakt, tmdb: sezonTmdb }, episodes }],
    });
    if (!sonuc.ok) throw new Error(`Arsiv yazimi basarisiz: ${sonuc.reason}`);
  }

  T.H('S14E4 A -> B, eski deger ayni yanitta S14E5 icin geliyor');
  for (const ters of [false, true]) {
    const fark = ters ? 1000000 : 0;
    const a = 8018975 + fark;
    const b = 8101962 + fark;
    const trakt4 = 14593000 + fark;
    const trakt5 = 14755141 + fark;
    const sira = ters ? 'E5 once' : 'E4 once';
    await yaz(101 + fark, 201 + fark, null, [bolum(4, trakt4, a)]);
    const e4 = kimlik.get('trakt:episode', String(trakt4)).kaymak_id;
    h.prepare("UPDATE external_ids SET last_seen_at = 1 WHERE source = 'tmdb:episode' AND source_id = ?").run(String(a));
    const once = summary();
    const yeniYanit = [bolum(4, trakt4, b), bolum(5, trakt5, a)];
    await yaz(101 + fark, 201 + fark, null, ters ? yeniYanit.reverse() : yeniYanit);
    const e5 = kimlik.get('trakt:episode', String(trakt5))?.kaymak_id;
    const eski = kimlik.get('tmdb:episode', String(a));
    const kayitlar = degisimler.all(e4);
    const sonra = summary();
    T.ok(`${sira}: E4 icin yalniz yeni TMDB etkin`, degerler(e4, 'tmdb:episode') === String(b), degerler(e4, 'tmdb:episode'));
    T.ok(`${sira}: E5 kendi Trakt kimligi ve yuvasiyla ayri`, e5 && e4 !== e5 &&
      bolumNumarasi.get(e4).episode_number === 4 && bolumNumarasi.get(e5).episode_number === 5 &&
      degerler(e5, 'trakt:episode') === String(trakt5) && degerler(e5, 'tmdb:episode') === '');
    T.ok(`${sira}: eski TMDB ayni sahipte emekli, last_seen_at tazelendi`, eski?.kaymak_id === e4 &&
      eski.retired_at > 1 && eski.last_seen_at === eski.retired_at);
    T.ok(`${sira}: tek degisim kaydinda iki deger de var`, kayitlar.length === 1 && kayitlar[0].event === 'conflict' &&
      kayitlar[0].at === eski.retired_at && kayitlar[0].detail.includes(String(a)) && kayitlar[0].detail.includes(String(b)));
    T.ok(`${sira}: kimlikDegisimi artar, conflicts sabit kalir`,
      sonra.kimlikDegisimi > once.kimlikDegisimi && sonra.conflicts === once.conflicts);
  }

  T.H('Geri donus, tekrar yazim ve diger ikincil kimlikler');
  const yazBolum = (tmdb, sezonTmdb = 400, diger) =>
    yaz(102, 202, sezonTmdb, [bolum(4, 304, tmdb, diger)]);
  await yazBolum(501, 400, { tvdb: 601, imdb: 'tt0000601' });
  await yazBolum(502, 401, { tvdb: 602, imdb: 'tt0000602' });
  const sahip = kimlik.get('trakt:episode', '304').kaymak_id;
  const sezon = kimlik.get('trakt:season', '202').kaymak_id;
  T.ok('Sezonda yalniz yeni TMDB etkin, eski deger emekli', degerler(sezon, 'tmdb:season') === '401' &&
    kimlik.get('tmdb:season', '400')?.kaymak_id === sezon && kimlik.get('tmdb:season', '400').retired_at > 0);
  T.ok('TVDB ve IMDb eski ve yeni degerleriyle etkin', degerler(sahip, 'tvdb:episode') === '601,602' &&
    degerler(sahip, 'imdb') === 'tt0000601,tt0000602');

  const geriDonusler = h.prepare("SELECT count(*) AS n FROM sync_log WHERE kaymak_id = ? AND detail LIKE 'KIMLIK_GERI_DONDU:%'");
  const degisimOnce = degisimler.all(sahip).length;
  await yazBolum(501, 401);
  const bEmeklilik = kimlik.get('tmdb:episode', '502').retired_at;
  T.ok('A -> B -> A: yalniz A etkin, B emekli', degerler(sahip, 'tmdb:episode') === '501' && bEmeklilik > 0);
  T.ok('Geri donus ve emeklilik birer kez kaydedildi', geriDonusler.get(sahip).n === 1 &&
    degisimler.all(sahip).length === degisimOnce + 1);
  const gunlukOnce = gunlukSayisi.get().n;
  await yazBolum(501, 401);
  T.ok('Tekrar yazim yeni sync_log satiri uretmez ve emeklilik zamanini degistirmez',
    gunlukSayisi.get().n === gunlukOnce && kimlik.get('tmdb:episode', '502').retired_at === bEmeklilik);

  T.H('Baska sahibin kimligi, eksik TMDB ve eski cift kayit');
  await yaz(102, 202, 401, [bolum(4, 304, 501), bolum(5, 305, 503)]);
  const digerSahip = kimlik.get('trakt:episode', '305').kaymak_id;
  await yazBolum(503, 401);
  T.ok('Baska yapima bagli TMDB nedeniyle eski deger emekli edilmedi',
    degerler(sahip, 'tmdb:episode') === '501' && degerler(digerSahip, 'tmdb:episode') === '503');
  for (const eksik of [null, 0, '']) {
    await yazBolum(eksik, 401);
    T.ok(`Eksik TMDB (${JSON.stringify(eksik)}) eski degeri emekli etmedi`, degerler(sahip, 'tmdb:episode') === '501');
  }
  h.prepare(`INSERT INTO external_ids (source, source_id, kaymak_id, first_seen_at, last_seen_at)
    VALUES ('tmdb:episode', '504', ?, 1, 1)`).run(sahip);
  T.ok('Hazirlik: iki etkin TMDB degeri var', degerler(sahip, 'tmdb:episode') === '501,504');
  await yazBolum(501, 401);
  T.ok('Sonraki Trakt yaniti eski cift kaydi teke indirdi', degerler(sahip, 'tmdb:episode') === '501' &&
    kimlik.get('tmdb:episode', '504').retired_at > 1);

  T.H('Yazim sonrasi gercek yedek sinamasi');
  const dosya = path.join(T.kok, 'katalog-yedek.db');
  const yedek = db.backupTo(dosya);
  T.ok('Arsivin VACUUM yedegi alindi', yedek.ok, yedek.reason);
  const { entities, payloads } = summary();
  const externalIds = h.prepare('SELECT count(*) AS n FROM external_ids').get().n;
  const sonuc = await arsivYedekSina({ dosya, geciciDizin: path.join(T.kok, 'sinama'), canli: { entities, externalIds, payloads } });
  T.ok('Geri yukleme sinamasi', sonuc.ok === true && sonuc.cokluAktif.tmdbBolum === 0,
    JSON.stringify({ ok: sonuc.ok, cokluAktif: sonuc.cokluAktif, hatalar: sonuc.hatalar }));
})().catch((error) => T.ok('Test tamamlandi', false, error.stack)).finally(() => {
  db.closeArchive();
  T.bitir();
});
