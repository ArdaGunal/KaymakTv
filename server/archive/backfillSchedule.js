// ==========================================================================
// KATALOG ARŞİVİ — Backfill Gece Zamanlayıcısı (A3/2, dosya 3/3)
// ==========================================================================
// TEK İŞİ: `backfill.js`'in motorunu her gece BİR KEZ, canlı trafiğin en
// düşük olduğu saatte çalıştırmak.
//
// NEDEN VAR: A3/2 elle koşturuldu ve kapsam %100'e çıktı (Madde 288) — ama
// bu bir FOTOĞRAF. Kullanıcılar yeni dizi/film işaretledikçe kapsam düşer.
// Zamanlayıcı olmadan "%100" iddiası bir hafta içinde bayatlar, ve A4'ün
// (bağımsızlık anahtarı) dayandığı sayı tam olarak bu.
//
// 🔴 `backup.js`'in `startBackupSchedule` deseninin İKİZİ. Bilerek: aynı
// problemin (günde bir kez, pencere içinde, süreç kapanmasını engellemeden)
// zaten çalışan bir çözümü var. İkinci bir desen icat etmek, ikisinin
// zamanla ıraksaması demekti.

const { gnlBakimda } = require('../geceIsleri');
const { isArchiveEnabled, getDb, islemDisiYaz } = require('./db');
const { logSync } = require('./store');
const { fetchArsivTalebi, hedefListesi, hedefAnahtari } = require('./backfillSource');
// 2026-10-29: aktarım turu 400 satır sınırı yüzünden kendi dosyasına taşındı (davranış aynı).
const { aktarimTuru } = require('./backfillAktarim');
const { celiskiHedefleri } = require('./tutarlilik');
const { eksikleriBul, bayatArsivHedefleri } = require('./backfill');
const { tamamla } = require('./backfillTamamla');
const { getLazyFetchStatus } = require('../lazyfetch/paths');
const { createTraktCatalogFetcher } = require('../lazyfetch/providers/trakt');

// ==========================================================================
// 🔴 PENCERE SEÇİMİ — ÖLÇÜLEREK DEĞİL, ÇAKIŞMA HARİTASINA GÖRE
// ==========================================================================
// Pi'de gece üç iş var ve HEPSİ AYNI SSD'ye dokunuyor:
//
//   02:00-03:59  BACKFILL   (bu dosya)      arşive YAZAR + ağa çıkar
//   04:00-05:59  SÜPÜRÜCÜ   (sweeper.js)    cache/'ten SİLER
//   05:00-06:59  YEDEK      (backup.js)     VACUUM INTO ile arşivi KOPYALAR
//
// Backfill EN BAŞTA çünkü iki gerekçe var:
//   1. Gecenin yeni verisi AYNI GECE yedeklenmiş olur (backfill 04:00'ten
//      önce biter, yedek 05:00'te başlar). Ters sırada yeni veri bir gün
//      yedeksiz kalırdı — Madde 284'te arşivin 40 MB'ı tam olarak böyle
//      yedeksiz kalmıştı.
//   2. `VACUUM INTO` kaynak veritabanında okuma kilidi tutar. Yazımların
//      onunla çakışması `busy_timeout`a takılıp fail-soft loglanır (istek
//      düşmez ama yazım kaybedilir). Pencereleri ayırmak bunu imkânsız
//      kılıyor.
//
// ⚠️ SSD I/O'sunu üst üste bindirmemek ayrı bir gerekçe: sürücü 2026-09-02'de
// `EIO` verdi ve `usb-storage` (BOT) moduna alındı (Madde 285).
const PENCERE_BASI = 2;
const PENCERE_SONU = 4;

const KONTROL_ARALIGI_MS = 60 * 60 * 1000;

/**
 * Bir gecede denenecek EN FAZLA hedef.
 *
 * 🔴 SAYI ÖLÇÜLDÜ (Madde 288): ilk tam tur 171 hedefti ve 468 sn sürdü.
 * Yani 200 hedef ≈ 9 dakika — 02:00-04:00 penceresine rahat sığıyor.
 *
 * Tavanın asıl işi hız değil GÜVENLİK: Supabase listesi bir gün beklenmedik
 * şekilde büyürse (yeni kullanıcı dalgası, veri göçü) zamanlayıcı bütün
 * geceyi Trakt'a istek atarak geçirmesin. Kalanlar ertesi gece alınır —
 * arşiv aceleci bir sistem değil.
 */
const GECELIK_TAVAN = 200;

/**
 * Arşivin kendi bayat dizilerinden gecede en fazla kaç tanesi (§C20).
 * 🆕 Parça E (2026-10-29): 30 → 60. Ölçüldü: 306 devam eden dizide 10 günden
 * bayat 48 birikmişti (en eskisi 12 gün) — 30/gece ve 3/7 gece 522 ile kaçan tur
 * kuyruğu eritemiyordu. +30 hedef ≈ +2-3 dk, `GECELIK_TAVAN` içinde.
 */
const BAYAT_TAVAN = 60;

const YENIDEN_DENEME_MS = 20 * 60 * 1000;
const GUNLUK_EN_COK_DENEME = 2;
let zamanlayici = null;
let acilisKontrolu = null;
let yenidenZamanlayici = null;

function bugunkuBackfill(simdi) {
  const durum = { tamamlandi: false, deneme: 0, denenen: 0, sonEksikAt: 0 };
  const db = getDb();
  if (!db) return durum;
  try {
    const gunBasi = new Date(simdi.getFullYear(), simdi.getMonth(), simdi.getDate()).getTime();
    const satirlar = db.prepare("SELECT at, endpoint, detail FROM sync_log WHERE event = 'backfill' AND at >= ? AND (endpoint IN ('tur_basladi', 'tur_eksik') OR detail LIKE 'tur bitti (%') ORDER BY at").all(gunBasi);
    for (const satir of satirlar) {
      if (satir.endpoint === 'tur_bitti' || satir.detail?.startsWith('tur bitti (')) {
        durum.tamamlandi = true;
        continue;
      }
      durum.deneme++;
      durum.sonEksikAt = satir.at;
      durum.denenen += Number(satir.detail) || 0;
    }
  } catch (_) { /* Defter okunamıyorsa süreçteki deneme sınırı devrede kalır. */ }
  return durum;
}

function bugunKosulduMu(simdi = new Date()) {
  return bugunkuBackfill(simdi).tamamlandi;
}

/**
 * Bir gecelik turu çalıştırır.
 *
 * 🔴 ASLA THROW ETMEZ. Zamanlayıcıdan çağrılıyor; buradan sızan bir hata
 * `unhandledRejection` ile sunucuyu düşürebilirdi. `queue.js`'in
 * "kuyruk hiçbir koşulda çökmemeli" güvencesiyle aynı sözleşme.
 */
async function runBackfill({
  limit = GECELIK_TAVAN, dil = 'tr', talepSonAn,
  // Yalnız test enjeksiyonu — canlıda varsayılanlar.
  kaynakOku = fetchArsivTalebi, fetcher: verilenFetcher = null, tamamlaFn = tamamla, aktarimFn = aktarimTuru,
} = {}) {
  if (gnlBakimda()) return { ok: true, atlandi: 'bakim' };
  let turId;
  let tamamlandi;
  let kaynakHatasi;
  let denenen = 0;
  try {
    if (!isArchiveEnabled()) return { ok: false, reason: 'arsiv_kapali' };
    if (!getLazyFetchStatus().enabled) return { ok: false, reason: 'lazyfetch_kapali' };

    const clientId = process.env.EXPO_PUBLIC_TRAKT_CLIENT_ID;
    if (!clientId) return { ok: false, reason: 'trakt_client_id_yok' };

    // Await autocommit: ağ başlamadan önce deneme ve ayrılan bütçe diske geçer.
    const kayit = await islemDisiYaz((db) => db.prepare(
      "INSERT INTO sync_log (at, event, provider, endpoint, detail) VALUES (?, 'backfill', 'trakt', 'tur_basladi', ?)"
    ).run(Date.now(), String(limit)));
    if (!kayit) return { ok: false, reason: 'tur_defteri_yok' };
    turId = kayit.lastInsertRowid;

    const kaynak = await Promise.resolve().then(() => kaynakOku({ sonAn: talepSonAn })).catch(() => ({ ok: false, reason: 'kaynak_istisnasi' }));
    if (!kaynak.ok) {
      kaynakHatasi = kaynak.reason;
      logSync({ event: 'backfill', provider: 'trakt', detail: `kaynak okunamadi: ${kaynak.reason} — Akis hedefleri ve aktarim atlandi, yerel bakim suruyor` });
    }
    if (kaynak.cozulemeyen > 0) {
      logSync({ event: 'backfill', provider: 'trakt', detail: `kaynak: cozulemeyen ${kaynak.cozulemeyen}` });
    }

    const fetcher = verilenFetcher || createTraktCatalogFetcher(clientId);
    const basladi = Date.now();

    // ── ÖNCELİK 1 · ÇELİŞKİLİ DİZİLER (Parça E, `tutarlilik.js`) ──
    // Özet sezon listesinden fazla bölüm biliyor → yeni bölüm/sezon kesin var.
    const celiskiler = celiskiHedefleri(dil);

    // ── ÖNCELİK 2 · AKIŞ HEDEFLERİ (bugünkü talep) ──
    const hedefler = [...celiskiler, ...(kaynak.ok ? hedefListesi(kaynak.items, dil) : [])];

    // ── ÖNCELİK 3 · ARŞİVİN BAYAT DİZİLERİ (§C20, 2026-09-15) ──────────
    // 🔬 ÖLÇÜLDÜ: akış kaynağı yalnızca **38** dizi getiriyor
    // (eski akış kaynağı), oysa arşivde **210** devam eden dizi var ve
    // **171**inin `show_seasons` yükü 10 günden eski. Yani tazelik kuralı
    // doğru çalışıyordu ama göremediği 171 dizide yaklaşan bölüm tarihleri
    // kalıcı olarak bayatlıyordu — Silo bunlardan biriydi ve ancak ELLE
    // zorlanarak düzeldi (M377–M379).
    //
    // 🔴 SONA EKLENİYOR, başa değil. Bu bir BAKIM işi: gecelik bütçeyi
    // (`GECELIK_TAVAN`) asıl işten — hiç çekilmemiş yapımlar ve aktarımın
    // bekleyen satırları — çalmamalı. Tazeleme hedeflerini `eksikleriBul`
    // içinde sona koyarken verdiğimiz kararın aynısı.
    //
    // ⚠️ `GECELIK_TAVAN=200` ve 2,5 sn aralık aynen duruyor; tavan `BAYAT_TAVAN`.
    const bayatlar = bayatArsivHedefleri(dil, { tavan: BAYAT_TAVAN });
    if (bayatlar.length) {
      hedefler.push(...bayatlar);
    }

    // Aynı hedef birden fazla kaynaktan gelebilir (çelişkili dizi aynı zamanda
    // bayat da olabilir) — İLK geçen, yani yüksek öncelikli kopya kalır.
    const gorulen = new Set();
    const tekil = hedefler.filter((h) => {
      const a = hedefAnahtari(h);
      if (gorulen.has(a)) return false;
      gorulen.add(a);
      return true;
    });
    hedefler.length = 0;
    hedefler.push(...tekil);

    const { kapsanan, beklemede, eksik } = eksikleriBul(hedefler);
    const kapsamYuzde = hedefler.length ? ((kapsanan.length / hedefler.length) * 100).toFixed(1) : '0.0';

    // 🔴 EKSİK YOKSA HİÇBİR ŞEY YAPMA — ve bunu da LOGLA. "Sessizce hiçbir
    // şey yapmadı" ile "çalışmadı" ayırt edilebilir olmalı; Madde 284/286'nın
    // dersi tam olarak bu (fail-soft sessizdir).
    //
    // ⚠️ T5.3: burası ARTIK ERKEN DÖNMÜYOR. Dönseydi akış hedefleri tamken
    // aktarım artıkları HİÇ işlenmezdi — yani 875 satır tam da her şeyin
    // yolunda göründüğü gecelerde beklemeye devam ederdi.
    let sonuc = { denenen: 0, yazilan: 0, bulunamadi: 0, basarisiz: 0, onbellekten: 0, agdanCekilen: 0, zorlaCekilen: 0, yedektenDonen: 0, atlanan: 0, ardisikHata: 0, durduranSebep: null };
    if (eksik.length) {
      denenen = limit;
      sonuc = await tamamlaFn({ hedefler: eksik, fetcher, limit });
    }

    denenen = sonuc.denenen;
    logSync({
      event: 'backfill', provider: 'trakt',
      detail: eksik.length
        ? `akis: denenen ${sonuc.denenen}, yazilan ${sonuc.yazilan}, `
          + `bulunamadi ${sonuc.bulunamadi}, basarisiz ${sonuc.basarisiz}, `
          // 🆕 §C23: `zorla` = önbellek 10 günden eski olduğu için Trakt'a ZORLA
          // gidilen tazeleme hedefi. M387'de bu sayı olmadığı için "onbellekten 30"
          // satırının neyi gizlediği ancak zarflar tek tek açılarak anlaşıldı.
          + `onbellekten ${sonuc.onbellekten}, zorla ${sonuc.zorlaCekilen ?? 0}, kalan ${sonuc.atlanan}`
          + (sonuc.yedektenDonen ? `, yedekten ${sonuc.yedektenDonen}` : '')
          + (sonuc.durduranSebep ? `, DURDU: ${sonuc.durduranSebep}` : '')
          + ` | kapsam oncesi %${kapsamYuzde}, celiski ${celiskiler.length}`
        : `akis: eksik YOK, kapsam %${kapsamYuzde} (${kapsanan.length}/${hedefler.length}), beklemede ${beklemede.length}, celiski ${celiskiler.length}`,
    });

    // Ardışık hata freni devreye girdiyse bu operatörün GÖRMESİ gereken bir
    // olaydır — `journalctl`'e de düşsün, yalnızca `sync_log`'a değil.
    if (sonuc.durduranSebep === 'ardisik_hata') {
      console.error(`[Arsiv backfill] ERKEN DURDU — ${sonuc.ardisikHata} ardisik hata. Basarisiz uclar deftere isaretlendi.`);
    }

    // ── ÖNCELİK 3 · AKTARIM ARTIKLARI (kalan bütçeyle, EN SON) ──
    // 🔴 AKIŞ TURU FRENE TAKILDIYSA AKTARIM TURU HİÇ BAŞLAMAZ. Devre kesici
    // eşiğinin altında kalma güvencesi (`ARDISIK_HATA_TAVANI` < 5) TUR
    // BAŞINA sayılıyor; ikinci turu açmak sayacı sıfırdan başlatır ve aynı
    // gece toplam 6 hataya izin verir — yani tam olarak korunmak istenen
    // durumu üretirdi.
    let aktarim;
    if (!kaynak.ok) aktarim = { calisti: false, atlandi: 'kaynak_okunamadi' };
    else if (sonuc.durduranSebep === 'ardisik_hata') aktarim = { calisti: false, atlandi: 'akis_freni' };
    else {
      denenen = limit;
      aktarim = await aktarimFn(Math.max(limit - sonuc.denenen, 0), dil, fetcher);
    }

    if (!kaynak.ok) {
      return { ok: true, eksik: true, kaynakHatasi: kaynak.reason, ...sonuc, kapsamYuzde, aktarim, celiski: celiskiler.length };
    }
    const sn = ((Date.now() - basladi) / 1000).toFixed(0);
    tamamlandi = "tur bitti (" + sn + " sn)";
    return { ok: true, ...sonuc, kapsamYuzde, aktarim, celiski: celiskiler.length };
  } catch (error) {
    // Buraya düşmek bir GÜVENCE: zamanlayıcı sunucuyu düşüremez.
    try {
      logSync({ event: 'backfill', provider: 'trakt', detail: `tur cokmesi: ${error.message}` });
    } catch (_) { /* log da patlarsa sessizce vazgec */ }
    console.error('[Arsiv backfill] Tur coktu:', error.message);
    return { ok: false, reason: error.message, ...(turId == null ? {} : { eksik: true, kaynakHatasi, denenen }) };
  } finally {
    if (turId != null) {
      // Tek kayıt denemeyi temsil eder. Süreç öldürülürse başlangıçtaki bütçe
      // ne kadarının harcandığı bilinmediğinden kullanılmış kabul edilir.
      try {
        await islemDisiYaz((db) => db.prepare('UPDATE sync_log SET at = ?, endpoint = ?, detail = ? WHERE id = ?')
          .run(Date.now(), tamamlandi ? 'tur_bitti' : 'tur_eksik', tamamlandi ?? String(denenen), turId));
      } catch (error) {
        console.warn('[Arsiv backfill] Tur sonu deftere yazilamadi:', error.message);
      }
    }
  }
}

/**
 * Gece zamanlayıcısını kurar. `server.js` açılışta bir kez çağırır.
 * Arşiv kapalıysa hiç kurulmaz (`backup.js`/`sweeper.js` ile aynı desen).
 */
function startBackfillSchedule(config = {}, { saat = () => new Date(), yenidenMs = YENIDEN_DENEME_MS, acilisMs = 90_000 } = {}) {
  if (gnlBakimda()) return null;
  if (!isArchiveEnabled()) {
    console.log('[Arsiv backfill] Kurulmadi — arsiv devre disi.');
    return null;
  }
  if (zamanlayici) return zamanlayici;

  let calisiyor = false;
  let bellek = { gun: '', deneme: 0, denenen: 0, sonEksikAt: 0, tamamlandi: false };
  const pencereAcik = (an) => an.getHours() >= PENCERE_BASI && an.getHours() < PENCERE_SONU;

  function yenidenPlanla(simdi, bekleme) {
    if (!pencereAcik(new Date(simdi.getTime() + bekleme))) return;
    clearTimeout(yenidenZamanlayici);
    yenidenZamanlayici = setTimeout(() => { yenidenZamanlayici = null; void kontrolEt(); }, bekleme);
    yenidenZamanlayici.unref?.();
  }

  async function kontrolEt() {
    const simdi = saat();
    if (!zamanlayici || !pencereAcik(simdi) || calisiyor) return;
    const gun = simdi.toDateString();
    if (bellek.gun !== gun) bellek = { gun, deneme: 0, denenen: 0, sonEksikAt: 0, tamamlandi: false };
    const durum = bugunkuBackfill(simdi);
    const deneme = Math.max(durum.deneme, bellek.deneme);
    if (durum.tamamlandi || bellek.tamamlandi || deneme >= GUNLUK_EN_COK_DENEME) return;
    const sonEksikAt = Math.max(durum.sonEksikAt, bellek.sonEksikAt);
    const kalanSure = sonEksikAt + yenidenMs - simdi.getTime();
    if (sonEksikAt && kalanSure > 0) { yenidenPlanla(simdi, kalanSure); return; }

    const buZamanlayici = zamanlayici;
    // İlk deneme bütçeyi bitirdiyse ikinci deneme kaynağı okur, hedef indirme bütçesi 0 kalır.
    const limit = Math.max(0, (config.limit ?? GECELIK_TAVAN) - Math.max(durum.denenen, bellek.denenen));
    calisiyor = true;
    try {
      const sonuc = await require('../zamanlayici/geceKilidi').geceIsi(() => {
        const an = saat();
        if (!pencereAcik(an) || zamanlayici !== buZamanlayici) return null;
        const talepSonAn = new Date(an).setHours(PENCERE_SONU, 0, 0, 0);
        return runBackfill({ ...config, limit, talepSonAn });
      });
      if (!sonuc || zamanlayici !== buZamanlayici) return;
      if (!sonuc.eksik) { bellek.tamamlandi = true; return; }
      const bitti = saat();
      bellek = { gun, deneme: deneme + 1, denenen: Math.max(durum.denenen, bellek.denenen) + sonuc.denenen,
        sonEksikAt: bitti.getTime(), tamamlandi: false };
      if (bellek.deneme < GUNLUK_EN_COK_DENEME) yenidenPlanla(bitti, yenidenMs);
    } catch (_) {
      logSync({ event: 'error', detail: 'backfill_gece_kilidi' });
    } finally {
      calisiyor = false;
    }
  }

  zamanlayici = setInterval(kontrolEt, KONTROL_ARALIGI_MS);
  acilisKontrolu = setTimeout(kontrolEt, acilisMs);
  acilisKontrolu.unref?.();
  zamanlayici.unref?.();

  console.log(`[Arsiv backfill] Kuruldu — her gun ${PENCERE_BASI}:00-${PENCERE_SONU}:00, gecelik tavan ${config.limit || GECELIK_TAVAN} hedef.`);
  return zamanlayici;
}

function stopBackfillSchedule() {
  if (zamanlayici) { clearInterval(zamanlayici); zamanlayici = null; }
  clearTimeout(acilisKontrolu);
  clearTimeout(yenidenZamanlayici);
  acilisKontrolu = null;
  yenidenZamanlayici = null;
}

module.exports = {
  runBackfill,
  aktarimTuru,
  startBackfillSchedule,
  stopBackfillSchedule,
  bugunKosulduMu,
  PENCERE_BASI,
  PENCERE_SONU,
  GECELIK_TAVAN,
  BAYAT_TAVAN,
  KONTROL_ARALIGI_MS,
};
