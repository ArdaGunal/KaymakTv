// ==========================================================================
// A3 ADIM 2 — BACKFILL (SUPABASE -> ARŞİV EKSİKLERİ) TESTLERİ
// ==========================================================================
// 🔴 NEDEN TEST EDİLİYOR: bu motor, TTL'siz ve SİLMESİZ bir depoya yazan
// ve SAĞLAYICIYA GİDEN tek otomatik sistemdir. İki ayrı yoldan zarar
// verebilir:
//   1. Yanlış `lang`/`path` ile yazarsa arşivde sahte mükerrer kayıt (M286)
//   2. Ardışık hata yerse `circuitBreaker`'ı açar ve CANLI kullanıcıların
//      katalog trafiğini keser
//
// 🔴 HİÇBİR AĞ İSTEĞİ YOK. `resolveRequest` ve `fetch` enjekte ediliyor —
// yani bu takım Trakt'a da Supabase'e de hiç dokunmaz.

const path = require('path');
const { baslat, AR } = require('../yardimci');

const T = baslat('ARSIV BACKFILL (A3/2)', { kokOneki: 'ar-backfill-' });

process.env.ARCHIVE_ROOT = path.join(T.kok, 'archive');

const db = require(path.join(AR, 'db'));
const { upsertPayload } = require(path.join(AR, 'store'));
const { resolveOrCreate } = require(path.join(AR, 'identity'));
const {
  hedefleriUret, hedefListesi, hedefAnahtari,
} = require(path.join(AR, 'backfillSource'));
const {
  eksikleriBul, arsivdeVarMi, defterOku, defterYaz, beklemedeMi,
  geriCekilme, GERI_CEKILME_MS,
} = require(path.join(AR, 'backfill'));
const { tamamla } = require(path.join(AR, 'backfillTamamla'));

(async () => {
  const durum = db.initArchive();
  T.ok('Arsiv acildi (backfill_state semasi dahil)', durum.enabled, durum.reason || durum.dbPath);

  // ==================================================================
  T.H('backfill_state tablosu — sema SURUMU ARTIRILMADAN geldi');
  // ==================================================================
  // 🔴 BU IDDIA BIR TUZAGI KILITLIYOR. Tabloyu eklerken HEDEF_SEMA_SURUMU'nu
  // artirsaydik ve goc adimi yazmasaydik, `db.js semayiGocEt()` var olan
  // v1 arsivde "1 -> 2 gocu tanimli degil" diye FIRLATIRDI: arsiv canlida
  // SESSIZCE KAPANIRDI (fail-soft sessizdir — M284/286). Burada iki sey
  // birden olculuyor: tablo var VE surum hala 1.
  const conn = db.getDb();
  const tabloVar = conn.prepare(
    "SELECT count(*) c FROM sqlite_master WHERE type='table' AND name='backfill_state'"
  ).get().c;
  T.ok('backfill_state tablosu olustu', tabloVar === 1);

  const surum = conn.prepare("SELECT value FROM meta WHERE key='schema_version'").get();
  // 🔴 SURUM 3 (2026-09-15): `sync_log.event` CHECK kisiti KALDIRILDI (§C16).
  // Surum 2 (2026-09-14) `external_ids.retired_at` mezar tasini getirmisti.
  //
  // Neden bu degisiklik surumu ARTIRDI, digerleri artirmadi: `schema.sql`
  // tamamen `IF NOT EXISTS` — YENI TABLO ve YENI INDEKS var olan bir
  // veritabaninda kendiliginden olusur, goc adimi gerekmez. Ama
  // `CREATE TABLE IF NOT EXISTS` var olan bir tabloya KOLON EKLEMEZ; o
  // yuzden ADD COLUMN icin surumlu bir goc adimi sart.
  //
  // ⚠️ Bu iddia sabit bir sayiya cakiliyor ki surum KEYFI olarak
  // artirilamasin. Artiracaksan once `db.js`e gocu yaz, sonra burayi.
  T.ok('Sema surumu en az 3 (sync_log CHECK kaldirildi)', Number(surum.value) >= 3, `surum=${surum.value}`);
  T.ok('db.js hedef surumu ile TUTARLI', Number(surum.value) === db.HEDEF_SEMA_SURUMU,
    `meta=${surum.value} kod=${db.HEDEF_SEMA_SURUMU}`);

  // ==================================================================
  T.H('Hedef sekli — ISTEMCININ gonderdiginin BIREBIR aynisi');
  // ==================================================================
  // 🔴 M286'nin kilidi: yanlis `lang` = arsivde SAHTE MUKERRER kayit.
  // Olculen istemci davranisi (services/api/shows.ts, movies.ts):
  //   show_detail/movie_detail -> translations=<dil>   => lang '<dil>'
  //   show_seasons             -> TRANSLATIONS YOK     => lang '-'
  const dHedef = hedefleriUret({ traktId: '1388', type: 'show' }, 'tr');
  T.ok('Dizi 2 hedef uretir (detail + seasons)', dHedef.length === 2);

  const detay = dHedef.find((h) => h.endpoint === 'show_detail');
  T.ok('show_detail yolu dogru', detay.path === '/shows/1388', detay.path);
  T.ok('show_detail translations tasiyor', detay.query.translations === 'tr');
  T.ok('show_detail lang = tr', detay.lang === 'tr');

  const sezon = dHedef.find((h) => h.endpoint === 'show_seasons');
  T.ok('show_seasons yolu dogru', sezon.path === '/shows/1388/seasons', sezon.path);
  T.ok('🔴 show_seasons translations TASIMAZ', sezon.query.translations === undefined);
  T.ok('🔴 show_seasons lang = "-" (DILSIZ)', sezon.lang === '-', `lang=${sezon.lang}`);
  T.ok('show_seasons extended=full,episodes', sezon.query.extended === 'full,episodes', sezon.query.extended);

  // 🔴 ILISKI TESTI: hedefin `lang` alani, yazicinin ayni query'den
  // cozecegi dille AYNI olmali. Ikisi ayri yerde hesaplaniyor; ayrisirlarsa
  // arsiv sahte mukerrer uretir ve iki taraf da KENDI basina dogru gorunur
  // (M273: sabitleri degil ARALARINDAKI ILISKIYI test et).
  const { dilCoz } = require(path.join(AR, 'writer'));
  for (const h of dHedef.concat(hedefleriUret({ traktId: '9', type: 'movie' }, 'tr'))) {
    T.ok(`ILISKI: ${h.endpoint} hedef.lang == writer.dilCoz(query)`,
      h.lang === dilCoz(h.query), `${h.lang} vs ${dilCoz(h.query)}`);
  }

  const fHedef = hedefleriUret({ traktId: '555', type: 'movie' }, 'tr');
  T.ok('Film 1 hedef uretir', fHedef.length === 1 && fHedef[0].endpoint === 'movie_detail');
  T.ok('Film yolu /movies/ (shows DEGIL)', fHedef[0].path === '/movies/555', fHedef[0].path);
  T.ok('Film kaynagi trakt:movie', fHedef[0].source === 'trakt:movie', fHedef[0].source);
  T.ok('Dizi kaynagi trakt:show', detay.source === 'trakt:show', detay.source);

  T.ok('Hedef anahtari dili ICERIR',
    hedefAnahtari(detay) === 'trakt/show_detail/1388/tr', hedefAnahtari(detay));
  T.ok('Ayni yapimin iki ucu FARKLI anahtar', hedefAnahtari(detay) !== hedefAnahtari(sezon));

  // ⛔ episode_detail bilerek kapsam disi (2.000+ cagri; show_seasons zaten
  // tum bolumleri tasiyor).
  const tumHedefler = hedefListesi([
    { traktId: '1388', type: 'show' }, { traktId: '1388', type: 'movie' }, { traktId: '555', type: 'movie' },
  ], 'tr');
  T.ok('episode_detail backfill edilmiyor', !tumHedefler.some((h) => h.endpoint === 'episode_detail'));
  T.ok('3 yapim -> 4 hedef (1 dizi x2 + 2 film)', tumHedefler.length === 4, `${tumHedefler.length}`);

  // ==================================================================
  T.H('Eksik tespiti — entities DEGIL payloads sorgulanir');
  // ==================================================================
  // 🔴 Arsivde 37.572 entity var ama cogu `archiveShowSeasons`'in actigi
  // BOLUM kaydi: kimligi bilinen, ham yaniti OLMAYAN satirlar. A4 istemciye
  // yanit URETECEK; entity'ye bakip "kapsiyoruz" demek bos donen bir arsiv
  // olurdu.
  // ⚠️ `resolveOrCreate` NESNE dondurur (`{kaymak_id, created, conflict}`),
  // `findByExternal` ise DUZ STRING. Ikisini karistirmak testi kirmizi
  // yakti — sozlesme koddan OKUNDU, varsayilmadi.
  const olusan = resolveOrCreate({
    type: 'show',
    externalIds: [{ source: 'trakt:show', source_id: '1388' }],
    derived: { title: 'Test Dizi' },
  });
  const kaymakId = olusan.kaymak_id;
  T.ok('Entity olusturuldu', olusan.created === true && kaymakId.startsWith('show_'), kaymakId);

  let kontrol = arsivdeVarMi(detay);
  T.ok('Entity VAR ama payload YOK -> hala EKSIK', kontrol.var === false && kontrol.kaymakId === kaymakId);

  await upsertPayload({ kaymakId, provider: 'trakt', endpoint: 'show_detail', lang: 'tr', data: { a: 1 } });
  kontrol = arsivdeVarMi(detay);
  T.ok('Payload yazilinca KAPSANAN oldu', kontrol.var === true);

  // 🔴 Dil ayrimi: 'tr' yazildi diye '-' kapsanmis SAYILMAZ.
  T.ok('Ayni yapimin DILSIZ ucu hala eksik', arsivdeVarMi(sezon).var === false);
  T.ok('Ayni yapimin en ucu hala eksik',
    arsivdeVarMi(hedefleriUret({ traktId: '1388', type: 'show' }, 'en')[0]).var === false);

  const bilinmeyen = hedefleriUret({ traktId: '999999', type: 'movie' }, 'tr')[0];
  T.ok('Hic gorulmemis yapim eksik sayilir', arsivdeVarMi(bilinmeyen).var === false);

  const ayrim = eksikleriBul(dHedef.concat(bilinmeyen));
  T.ok('eksikleriBul: 1 kapsanan', ayrim.kapsanan.length === 1);
  T.ok('eksikleriBul: 2 eksik', ayrim.eksik.length === 2, `${ayrim.eksik.length}`);
  T.ok('eksikleriBul: 0 beklemede', ayrim.beklemede.length === 0);

  // ==================================================================
  T.H('Defter — basarisiz uc isaretlenir, ustel geri cekilme');
  // ==================================================================
  const simdi = Date.now();
  defterYaz(sezon, { hata: '504 Gateway Timeout', simdi });
  const d1 = defterOku(hedefAnahtari(sezon));
  T.ok('Defter satiri yazildi', !!d1);
  T.ok('Deneme 1 oldu', d1.deneme === 1, `deneme=${d1.deneme}`);
  T.ok('Hata metni saklandi', d1.son_hata === '504 Gateway Timeout');
  T.ok('sonraki_deneme_at = simdi + 6 saat',
    d1.sonraki_deneme_at === simdi + GERI_CEKILME_MS[0],
    `fark=${(d1.sonraki_deneme_at - simdi) / 3600000} sa`);
  T.ok('basarili_at bos', d1.basarili_at === null);

  defterYaz(sezon, { hata: '504', simdi });
  const d2 = defterOku(hedefAnahtari(sezon));
  T.ok('Ikinci hata denemeyi artirdi', d2.deneme === 2, `deneme=${d2.deneme}`);
  T.ok('Aralik uzadi (6sa -> 24sa)', d2.sonraki_deneme_at - simdi === GERI_CEKILME_MS[1]);

  T.ok('Geri cekilme merdiveni artan',
    GERI_CEKILME_MS.every((v, i) => i === 0 || v > GERI_CEKILME_MS[i - 1]));
  T.ok('Merdiven TAVANLI (kalici kara liste YOK)',
    geriCekilme(99) === GERI_CEKILME_MS[GERI_CEKILME_MS.length - 1],
    `${geriCekilme(99) / 86400000} gun`);

  T.ok('Beklemedeki hedef beklemede sayilir', beklemedeMi(hedefAnahtari(sezon), simdi) === true);
  T.ok('Pencere gecince tekrar denenebilir',
    beklemedeMi(hedefAnahtari(sezon), simdi + GERI_CEKILME_MS[1] + 1) === false);

  const ayrim2 = eksikleriBul(dHedef.concat(bilinmeyen), { simdi });
  T.ok('eksikleriBul beklemedekini AYIRDI', ayrim2.beklemede.length === 1, `${ayrim2.beklemede.length}`);
  T.ok('eksikleriBul beklemedekini EKSIK saymadi',
    !ayrim2.eksik.some((h) => hedefAnahtari(h) === hedefAnahtari(sezon)));

  defterYaz(sezon, { basarili: true, simdi });
  const d3 = defterOku(hedefAnahtari(sezon));
  T.ok('Basari sonrasi basarili_at doldu', d3.basarili_at === simdi);
  T.ok('Basari sonrasi bekleme kalkti', d3.sonraki_deneme_at === null);
  T.ok('Basari denemeyi ARTIRMADI (tesis: kac kez ugrasildi)', d3.deneme === 2, `deneme=${d3.deneme}`);

  // ==================================================================
  T.H('🔴 TAZELEME (zorla) — arsivde VAR olan hedef YINE indirilir');
  // ==================================================================
  // T5.3'un ASIL TUZAGI (olculdu, M343): eksik bolumu olan 36 dizinin 15'i
  // arsivde ZATEN VAR. `arsivdeVarMi` onlara "kapsanan" deyip atlarsa o
  // bolumlerin `user_import_pending` satirlari SONSUZA KADAR erimez.

  const tazeHedef = hedefleriUret({ traktId: '1388', type: 'show', tazele: true }, 'tr');
  T.ok('tazele -> her hedefte zorla=true', tazeHedef.every((h) => h.zorla === true));

  // Akis hedeflerinin sekli DEGISMEMELI: `zorla: false` bile yazilmiyor.
  T.ok('🔴 tazele YOKken hedefte zorla ALANI HIC YOK',
    hedefleriUret({ traktId: '1388', type: 'show' }, 'tr')
      .every((h) => !Object.prototype.hasOwnProperty.call(h, 'zorla')));

  // `detay` (show_detail/tr) payload'i YUKARIDA yazildi -> normalde kapsanan.
  T.ok('Kontrol: ayni hedef zorlasiz KAPSANAN',
    eksikleriBul([detay]).kapsanan.length === 1);
  const tazeAyrim = eksikleriBul(tazeHedef);
  T.ok('🔴 zorla ile arsivde OLAN hedef EKSIK sayildi',
    tazeAyrim.kapsanan.length === 0 && tazeAyrim.eksik.length === 2,
    `kapsanan=${tazeAyrim.kapsanan.length} eksik=${tazeAyrim.eksik.length}`);

  // 🔴 GERI CEKILME DEFTERI YINE UYGULANIYOR: `zorla` "her gece yeniden
  // dene" demek DEGIL. Surekli basarisiz bir hedef sonsuz donguye girmesin.
  const tazeSimdi = Date.now();
  defterYaz(tazeHedef[0], { hata: 'gecici hata', simdi: tazeSimdi });
  const tazeAyrim2 = eksikleriBul(tazeHedef, { simdi: tazeSimdi });
  T.ok('🔴 zorla GERI CEKILMEYI ezmiyor (beklemede 1)',
    tazeAyrim2.beklemede.length === 1 && tazeAyrim2.eksik.length === 1,
    `beklemede=${tazeAyrim2.beklemede.length} eksik=${tazeAyrim2.eksik.length}`);
  T.ok('Pencere gecince zorlanan hedef yine denenebilir',
    eksikleriBul(tazeHedef, { simdi: tazeSimdi + GERI_CEKILME_MS[0] + 1 }).eksik.length === 2);
  defterYaz(tazeHedef[0], { basarili: true, simdi: tazeSimdi });

  // `hedefListesi` bayragi TASIYOR MU (iki kaynak da ayni yoldan geciyor)
  const karisik = hedefListesi(
    [{ traktId: '77', type: 'movie', tazele: true }, { traktId: '78', type: 'movie' }], 'tr');
  T.ok('hedefListesi tazele bayragini tasiyor',
    karisik[0].zorla === true && karisik[1].zorla === undefined);

  // ==================================================================
  T.H('Gece zamanlayicisi — PENCERE CAKISMASI ve kurulum kapilari');
  // ==================================================================
  const zam = require(path.join(AR, 'backfillSchedule'));
  const yedekMod = require(path.join(AR, 'backup'));
  const supurucu = require(path.join(AR, '..', 'lazyfetch', 'sweeper'));

  // 🔴 EN KRITIK IDDIA: uc gece isi de AYNI SSD'ye dokunuyor ve pencereleri
  // CAKISMAMALI. Bu, sabitleri degil ARALARINDAKI ILISKIYI olcuyor (M273) —
  // biri kaydirilirsa burasi kirmizi yanar.
  //
  //   02:00-03:59 backfill (arsive YAZAR)
  //   04:00-05:59 supurucu (cache/'ten SILER)
  //   05:00-06:59 yedek    (VACUUM INTO)
  //
  // Ozellikle backfill < yedek sarti: `VACUUM INTO` kaynakta okuma kilidi
  // tutar, es zamanli yazim busy_timeout'a takilip SESSIZCE kaybedilebilir.
  // Ayrica gecenin yeni verisi AYNI GECE yedeklenmis olur (M284'te arsivin
  // 40 MB'i tam olarak yedeksiz kalmisti).
  T.ok('🔴 ILISKI: backfill penceresi YEDEK penceresinden ONCE biter',
    zam.PENCERE_SONU <= yedekMod.PENCERE_BASI,
    `backfill ${zam.PENCERE_BASI}-${zam.PENCERE_SONU} vs yedek ${yedekMod.PENCERE_BASI}-...`);
  T.ok('🔴 ILISKI: backfill penceresi SUPURUCU ile cakismiyor',
    zam.PENCERE_SONU <= supurucu.SWEEP_WINDOW_START_HOUR,
    `backfill ${zam.PENCERE_BASI}-${zam.PENCERE_SONU} vs supurucu ${supurucu.SWEEP_WINDOW_START_HOUR}-...`);
  T.ok('Pencere kendi icinde tutarli (bas < son)', zam.PENCERE_BASI < zam.PENCERE_SONU);

  // 🔴 GECELIK TAVAN, PENCEREYE SIGMALI. Olculdu (M288): 171 hedef = 468 sn.
  // Yani hedef basina ~2,74 sn. Tavan, pencerenin suresini asarsa is
  // supurucunun uzerine tasar ve iki I/O yuku ust uste biner.
  const SANIYE_PER_HEDEF = 468 / 171;
  const tavanSuresiSa = (zam.GECELIK_TAVAN * SANIYE_PER_HEDEF) / 3600;
  const pencereSa = zam.PENCERE_SONU - zam.PENCERE_BASI;
  T.ok('🔴 ILISKI: gecelik tavan pencereye SIGIYOR (olculmus hiza gore)',
    tavanSuresiSa < pencereSa,
    `${zam.GECELIK_TAVAN} hedef ~= ${tavanSuresiSa.toFixed(2)} sa < ${pencereSa} sa pencere`);

  // ---- Kurulum kapilari: eksik yapilandirmada SESSIZCE kurma.
  const workerUrl = process.env.EXPO_PUBLIC_KAYMAK_WORKER_URL;
  const workerSir = process.env.PI_SYNC_SECRET;
  delete process.env.EXPO_PUBLIC_KAYMAK_WORKER_URL;
  delete process.env.PI_SYNC_SECRET;
  T.ok('Worker yapilandirmasi yoksa yerel bakim icin zamanlayici kurulur',
    zam.startBackfillSchedule() !== null);
  zam.stopBackfillSchedule();
  if (workerUrl) process.env.EXPO_PUBLIC_KAYMAK_WORKER_URL = workerUrl;
  if (workerSir) process.env.PI_SYNC_SECRET = workerSir;

  // ---- runBackfill kapilari: THROW ETMEZ, sebep dondurur.
  const traktId = process.env.EXPO_PUBLIC_TRAKT_CLIENT_ID;
  delete process.env.EXPO_PUBLIC_TRAKT_CLIENT_ID;
  const rTrakt = await zam.runBackfill();
  T.ok('Trakt client id yoksa ok:false (throw DEGIL)',
    rTrakt.ok === false && rTrakt.reason === 'trakt_client_id_yok', JSON.stringify(rTrakt));
  if (traktId) process.env.EXPO_PUBLIC_TRAKT_CLIENT_ID = traktId;

  // ==================================================================
  // 🔴 ACILIS KONTROLU — "sessizce atlanan gece isi" (Madde 296)
  // ==================================================================
  // `setInterval` ILK kontrolu bir SAAT sonra yapar. Pencere 2 saat,
  // aralik 1 saat: sunucu pencerenin SON SAATINDE yeniden baslarsa ilk
  // kontrol pencerenin DISINA duser ve o gunun turu HIC KOSMAZ.
  //
  // 📏 Bu varsayim degil, CANLI OLCUM (2026-09-04 06:12): sunucu 06:09'da
  // yeniden baslatilmisti, yedek penceresi 05:00-07:00, ilk kontrol
  // 07:09'a dusuyordu. O gunun yedegi atlanacakti ve kimse fark
  // etmeyecekti.
  //
  // 🔴 ILISKI TESTI: aralik, pencereden KISA olmali. Esit/uzun olsaydi
  // acilis kontrolu olmadan pencere tamamen kacirilabilirdi.
  const pencereSaat = zam.PENCERE_SONU - zam.PENCERE_BASI;
  T.ok('🔴 ILISKI: kontrol araligi pencereden KISA',
    zam.KONTROL_ARALIGI_MS < pencereSaat * 3600 * 1000,
    `${zam.KONTROL_ARALIGI_MS / 3600000} sa < ${pencereSaat} sa`);

  // 🔴 Ayni-gun korumasi BELLEKTEN DEGIL, `sync_log`'dan okunmali:
  // bellekteki bayrak her yeniden baslatmada sifirlaniyor, yani acilis
  // kontroluyle birlikte pencere icinde uc deploy = uc tur olurdu.
  // ⚠️ DEFTER ONCE TEMIZLENIYOR: yukaridaki "ardisik hata freni" testi
  // `sync_log`'a zaten bir `backfill` satiri yazdi (fren tetiklendiginde
  // logluyor). Onu temizlemeden "bugun kosulmadi" iddiasi ANLAMSIZ olurdu —
  // ilk taslakta tam bu yuzden kirmizi yandi (2026-09-04). Test kendi
  // baslangic durumunu KURMALI, varsaymamali.
  const bag = db.getDb();
  bag.prepare("DELETE FROM sync_log WHERE event = 'backfill'").run();
  T.ok('Temiz defterde: bugun kosulmadi', zam.bugunKosulduMu(new Date()) === false);

  // DUNKU bir tur BUGUNU engellememeli — yalnizca dunun satiri var.
  bag.prepare('INSERT INTO sync_log (at, event, detail) VALUES (?, ?, ?)')
    .run(Date.now() - 26 * 3600 * 1000, 'backfill', 'tur bitti (1 sn)');
  T.ok('🔴 DUNKU tur bugunu ENGELLEMIYOR', zam.bugunKosulduMu(new Date()) === false);

  // Bugunun satiri eklenince ANLASILMALI — ve bu bilgi BELLEKTEN degil
  // `sync_log`'dan geliyor, yani yeniden baslatmaya dayanikli.
  bag.prepare('INSERT INTO sync_log (at, event, detail) VALUES (?, ?, ?)')
    .run(Date.now(), 'backfill', 'tur bitti (1 sn)');
  T.ok('🔴 Bugunku tur sync_log dan ANLASILIYOR (bellekten degil)',
    zam.bugunKosulduMu(new Date()) === true);

  T.ok('stopBackfillSchedule cagrilabiliyor (idempotent)',
    (() => { try { zam.stopBackfillSchedule(); zam.stopBackfillSchedule(); return true; } catch (_) { return false; } })());

  db.closeArchive();
  T.bitir();
})().catch((e) => {
  console.error('TEST COKTU:', e);
  process.exit(1);
});
