// SUNUCU-BOLUM-SIRASI: Radar yolu, takvim, bildirim ve çözülemeyen işin aralığı.
const { join } = require('node:path');
const { baslat } = require('../yardimci');

const T = baslat('RADAR BOLUM SIRASI');
process.env.ARCHIVE_ROOT = join(T.kok, 'arsiv');
const { closeArchive } = require('../../server/archive/db');
const { findByExternal } = require('../../server/archive/identity');
const { radarYaz } = require('../../server/archive/queue');
const { depoAc } = require('../../server/radar/depo');
const { kataloguCek } = require('../../server/radar/tazele');
const { radarTuruKur } = require('../../server/radar/tur');
const { AKISLAR, SAAT, GUN } = require('../../server/radar/ayar');
const { planlariHesapla } = require('../../server/bildirim/planlayici');

const simdi = Math.floor(Date.now() / GUN) * GUN + 12 * SAAT; // gün içi saat sonucu değiştirmesin
const an = (gun) => new Date(simdi + gun * GUN).toISOString();
const dizi = { tur: 'show', trakt_id: 5, tmdb_id: null, takipci: 5 };
const bolum = (number, id, gun, title = `Ad ${id}`) => ({ number, title, ids: { trakt: id }, first_aired: an(gun) });
const sezon = (no, bolumler, sayi = bolumler.length) => ({ number: no, ids: { trakt: 50 + no }, episode_count: sayi, episodes: bolumler });
const sahip = (id) => findByExternal('trakt:episode', String(id));

(async () => {
  const depo = await depoAc({ yaz: true });
  await depo.takipDegistir([dizi], simdi);
  const yer = (id) => {
    const r = depo.db.prepare('SELECT season_number s,episode_number e,title FROM entities WHERE kaymak_id=?').get(sahip(id));
    return r && `${r.s}x${r.e} ${r.title}`;
  };
  const saglayicilar = (sezonlar) => ({ trakt: async (yol) => ({ data: yol.endsWith('/seasons') ? sezonlar : { ids: { trakt: 5 }, title: 'Dizi', aired_episodes: 0 } }) });
  const cagir = async (_, cek, yol) => cek(yol);
  const yaz = async (sezonlar, at, olayAcik = true) => radarYaz({ veri: await kataloguCek(dizi, saglayicilar(sezonlar), () => {}, () => at, cagir),
    beklenenRev: depo.takvim(dizi)?.takvim_rev ?? 0, simdi: at, olayAcik });
  const takvim = () => JSON.parse(depo.takvim(dizi).veri).satirlar;
  const olaylar = () => depo.db.prepare('SELECT olay FROM radar_giden ORDER BY id').all().map((r) => JSON.parse(r.olay));

  T.H('Radar yolu: takilan sezon duzelir ve takvime geri gelir');
  const birinci = sezon(1, [bolum(1, 11, -400)]);
  // Bugünkü canlı hâl: 2. sezon arşivde eski sırada, takvimde hiç yok (kimlik çakışması düşürdü).
  await yaz([birinci, sezon(2, [bolum(1, 21, -20), bolum(2, 22, -13, '6. Bölüm'), bolum(3, 23, 1)])], simdi - 9 * GUN);
  const kayitlar = [21, 22, 23].map(sahip);
  const taban = JSON.parse(depo.takvim(dizi).veri);
  depo.db.prepare('UPDATE radar_takvim SET veri=?,aynalanan_rev=takvim_rev').run(
    JSON.stringify({ ...taban, satirlar: taban.satirlar.filter((r) => r.sezon !== 2) }));
  const eskiRev = depo.takvim(dizi).takvim_rev;
  // Trakt araya yeni 2x2 ekledi: 22 → 2x3, 23 → 2x4.
  const yeniYanit = [birinci, sezon(2, [bolum(1, 21, -20), bolum(2, 29, -13), bolum(3, 22, -6), bolum(4, 23, 1)])];
  const r = await yaz(yeniYanit, simdi);
  T.ok('Plan yuva denetiminden once calisir: is tamam, bolumler ayni kayitla yeni yerinde, adlar taze',
    r.ok && r.tam && !r.cakisma && yer(29) === '2x2 Ad 29' && yer(22) === '2x3 Ad 22' && yer(23) === '2x4 Ad 23' &&
    [21, 22, 23].map(sahip).join() === kayitlar.join());
  T.ok('Sezon takvime geri gelir, ayna yeni revizyonu bekler',
    takvim().filter((s) => s.sezon === 2 && s.durum === 'kesin').length === 5 && depo.takvim(dizi).takvim_rev === eskiRev + 1 &&
    depo.takvim(dizi).ayna_bekliyor === 1);

  T.H('Bildirim: duzeltme yagmur uretmez (K-51)');
  T.ok('Ilk bolumu gecmiste kalan sezon geri gelince sezon_duyuru olayi cikmaz', !olaylar().some((o) => o.tur === 'sezon_duyuru'));
  T.ok('Gecmis bolum icin olay yazilmaz; yalniz gelecekteki bolum bildirilir',
    olaylar().map((o) => `${o.tur}:${o.sezon}x${o.bolum}`).join() === 'takvim_degisti:2x4');
  const kok = () => ({ tur: 'show', trakt_id: 5, baslik: 'Dizi', takvim_rev: depo.takvim(dizi).takvim_rev,
    aynalanan_rev: depo.takvim(dizi).takvim_rev, satirlar: takvim(), tam: true });
  const planla = (onceki = []) => planlariHesapla({ kokler: new Map([['show:5', kok()]]), simdi, motorBaslangic: simdi - 30 * GUN,
    girdi: { zaman_dilimi: 'UTC', izlenen: [], onceki, takip: [kok()],
      olaylar: olaylar().map((o, id) => ({ ...o, id, alindi_at: new Date(simdi).toISOString() })) } });
  const plan = planla();
  T.ok('Gelecekteki bolum bir kez planlanir, gecmis bolum ve sezon duyurusu planlanmaz',
    plan.planlar.length === 1 && plan.planlar[0].bolum_kimlikleri.join() === 'show:5:2:4' && plan.duzeltmeler.length === 0);
  const bekleyen = [{ id: 'p1', ...plan.planlar[0], durum: 'bekliyor' }];
  const olaySayisi = olaylar().length;
  const tekrar = await yaz(yeniYanit, simdi + 1);
  T.ok('Ayni yanit ikinci kez: revizyon, olay ve plan degismez',
    tekrar.tam && depo.takvim(dizi).takvim_rev === eskiRev + 1 && olaylar().length === olaySayisi &&
    planla(bekleyen).planlar.map((p) => p.dedupe_anahtari).join() === bekleyen[0].dedupe_anahtari);
  // 2x4 bildirildi; sonra Trakt sırayı bir daha oynattı ve aynı bölüm 2x3 oldu.
  const gonderilen = [{ id: 'p1', ...plan.planlar[0], durum: 'gonderildi', kutu_id: 'k1' }];
  await yaz([birinci, sezon(2, [bolum(1, 21, -20), bolum(2, 29, -13), bolum(3, 23, 1), bolum(4, 22, -6)])], simdi + 2);
  T.ok('Bildirilen bolum numara degistirince ikinci push plani dogmaz',
    yer(23) === '2x3 Ad 23' && planla(gonderilen).planlar.length === 0);

  T.H('Radar yolunda hepsi ya da hicbiri');
  const yerler = () => [21, 29, 22, 23].map(yer).join();
  const once = yerler();
  depo.db.exec("CREATE TRIGGER kes BEFORE INSERT ON radar_giden BEGIN SELECT RAISE(ABORT,'sahte'); END");
  const kesik = await yaz(yeniYanit, simdi + 3);
  depo.db.exec('DROP TRIGGER kes');
  T.ok('Olay yazimi dusunce numaralar da geri alinir', !kesik.ok && yerler() === once);
  const kismi = await yaz([birinci, { ...yeniYanit[1], episode_count: 9 }], simdi + 4);
  T.ok('Kismi sezon yanitinda numara oynamaz', kismi.ok && !kismi.tam && yerler() === once);

  T.H('Cozulemeyen isin araligi acilir');
  const trakt = AKISLAR.find((a) => a.ad === 'trakt_show');
  const tmdb = AKISLAR.find((a) => a.ad === 'tmdb_show');
  let saat = simdi + 10 * SAAT;
  let yanit = [birinci, sezon(2, [bolum(1, 22, -6)])]; // 2x1'deki 21 yanıtta hiç yok: dokunulmaz.
  await depo.akisiKaydet(trakt, saat - 1, [5], null, 1);
  for (const a of AKISLAR) if (a !== trakt) await depo.akisiKaydet(a, saat, [], null, 1);
  const is = () => depo.db.prepare("SELECT * FROM radar_is WHERE trakt_id=5").get();
  const tur = radarTuruKur({ kapilar: { yaz: true }, depo, saat: () => saat, gunluk: { info() {}, warn() {} },
    worker: { takip: async () => ({ satirlar: [dizi], sonraki: null }) },
    saglayicilar: { trakt: async (yol) => {
      if (yol.includes('updates')) return { data: [], headers: {} };
      return saglayicilar(yanit).trakt(yol);
    } } });
  const araliklar = [];
  async function dene(kez) {
    for (let i = 0; i < kez; i++) {
      saat = Math.max(saat, is().hazir_at);
      // Akışlar bu testte ayrıca denenmiyor: imleçler güncel tutulur.
      for (const a of AKISLAR) await depo.akisiKaydet(a, saat, [], null, 1);
      await tur();
      araliklar.push((is().hazir_at - saat) / SAAT);
    }
  }
  await dene(6);
  T.ok('Kimlik cakismasi 1, 2, 4, 8, 24, 24 saat arayla denenir ve terk edilmez',
    araliklar.join() === '1,2,4,8,24,24' && is().terk === 0, araliklar.join());
  T.ok('Saglik ucunda neden basina sayi gorunur', JSON.stringify(depo.saglik().kuyruk.bekletilen) === '{"sezon_kimlik_cakismasi":1}');
  await depo.akisiKaydet(tmdb, saat, [], null, 1);
  await depo.akisiKaydet(trakt, saat, [5], null, 1);
  T.ok('Trakt degisikligi gelince is hemen siraya girer ve sayac sifirlanir',
    is().hazir_at <= saat && JSON.stringify(depo.saglik().kuyruk.bekletilen) === '{}');
  araliklar.length = 0;
  await dene(1);
  T.ok('Sifirlanan is yeniden bir saatten baslar', araliklar.join() === '1', araliklar.join());

  yanit = [birinci, sezon(2, [bolum(1, 21, -20), bolum(2, 29, -13), bolum(3, 23, 1), bolum(4, 22, -6)], 9)];
  await depo.akisiKaydet(trakt, saat, [5], null, 1);
  araliklar.length = 0;
  await dene(10);
  T.ok('eksik_yanit ilk denemelerde saatlik kalir, sonra acilir', araliklar.join() === '1,1,1,1,1,1,2,4,8,24', araliklar.join());

  yanit = yeniYanit;
  saat = is().hazir_at;
  for (const a of AKISLAR) await depo.akisiKaydet(a, saat, [], null, 1);
  await tur();
  T.ok('Cozulen is kuyruktan ve sayactan duser', !is() && JSON.stringify(depo.saglik().kuyruk.bekletilen) === '{}' && yer(22) === '2x3 Ad 22');

  await depo.akisiKaydet(trakt, saat, [5], null, 1);
  await depo.isiBeklet(dizi, saat, 'eksik_yanit');
  await depo.takipDegistir([], saat);
  T.ok('Takipten cikan dizinin sayaci kalmaz', JSON.stringify(depo.saglik().kuyruk.bekletilen) === '{}');
  closeArchive();
  T.bitir();
})().catch((e) => { console.error(e); process.exit(1); });
