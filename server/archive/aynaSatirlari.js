// ==========================================================================
// KATALOG AYNASI — SATIR KURUCU (ortak) · §C30
// ==========================================================================
// TEK İŞİ: arşivdeki varlıkları Worker'ın `/catalog/sync` ucunun beklediği
// satırlara çevirmek. İKİ çağıranı var:
//   • `mirror.js`      — gece aynası, TÜM arşiv (`kapsam = null`)
//   • `anlikAktarim.js` — §C30 anlık aktarım, yalnızca verilen KÖK(ler)in
//                          alt ağacı (dizi → sezonlar → bölümler)
//
// 🔴 NEDEN TEK DOSYA: iki yol satırı AYRI kursaydı er ya da geç ıraksardı.
// Partideki nesnelerin anahtar kümeleri farklılaşınca PostgREST partinin
// TAMAMINI `PGRST102` ile reddediyor (canlıda görüldü, §C18). Satırın biçimi
// yalnızca burada tanımlı: `varlikSatiri` ve `disKimlikSatiri`.
//
// 📏 Davranış `tests/arsiv/ayna.test.js` ile SABİTLENDİ — bu dosya
// `mirror.js`'ten taşınmadan ÖNCE yazılmış karakterizasyon testi.
//
// ⚠️ ZENGİNLEŞTİRME ÇIKARILIR, KOPYALANMAZ: arşivin `entities` tablosunda
// `runtime`/`genres`/`first_aired` kolonu YOK; veri gzip'li payload'ların
// içinde. `tmdb_id` ise `external_ids`'ten (M311: 15 MB'lık ters indeksin
// yerine geçen kolon).

const zlib = require('node:zlib');
const { durumAynaAlanlari } = require('./diziDurumu');
const { diller: DILLER } = require('../../locales/diller.json');
const { adTemizle, ceviriAdi } = require('../../locales/baslikElemesi.js');

/** Aynalanan kaynaklar — `036`'daki CHECK ile AYNI olmak ZORUNDA. */
const AYNALANAN_KAYNAKLAR = [
  'trakt:show', 'trakt:movie', 'trakt:season', 'trakt:episode', 'trakt:slug',
];

/** Ebeveyn önce: FK'nin dayattığı sıra. */
const TIP_SIRASI = [['show', 'movie'], ['season'], ['episode']];

const ac = (body) => {
  try { return JSON.parse(zlib.gunzipSync(body).toString('utf8')); } catch (_) { return null; }
};

/**
 * Trakt tarihleri zaten ISO-8601 UTC. Ayrıştırılabilirliği DOĞRULUYORUZ:
 * bozuk bir dize Postgres tarafında tüm partiyi reddettirirdi (400).
 */
function gecerliTarih(d) {
  if (typeof d !== 'string' || d.length < 4) return null;
  const t = Date.parse(d);
  if (!Number.isFinite(t)) return null;
  const gun = /^\d{4}-\d{2}-\d{2}/.exec(d)?.[0];
  const gunAt = gun ? Date.parse(gun) : null;
  if (gun && (!Number.isFinite(gunAt) || new Date(gunAt).toISOString().slice(0, 10) !== gun)) return null;
  return new Date(t).toISOString();
}

/**
 * Worker (`catalogSync.js` → `temizGenres`) ve `047`'nin CHECK'i son
 * savunma hatları; burası ilk hat. Üçü de aynı tavanları uyguluyor.
 */
function temizGenres(g) {
  if (!Array.isArray(g)) return null;
  const temiz = [];
  for (const t of g) {
    if (typeof t !== 'string') continue;
    const s = t.trim().slice(0, 40);
    if (s && !temiz.includes(s)) temiz.push(s);
    if (temiz.length >= 30) break;
  }
  return temiz.length > 0 ? temiz : null;
}

// ── Kapsam ────────────────────────────────────────────────────────────────
// `kapsam` null → tüm arşiv. Dizi → verilen köklerin alt ağacı. Kimlik
// listesi SQL'e `json_each` ile TEK parametre olarak gider (yer tutucu
// sayısı kök sayısıyla büyümesin).

const ALT_AGAC_SQL = `
  SELECT kaymak_id FROM entities WHERE kaymak_id IN (SELECT value FROM json_each(?))
  UNION SELECT kaymak_id FROM entities WHERE parent_id IN (SELECT value FROM json_each(?))
  UNION SELECT kaymak_id FROM entities WHERE parent_id IN (
    SELECT kaymak_id FROM entities WHERE parent_id IN (SELECT value FROM json_each(?)))`;

/** Köklerin alt ağacındaki TÜM kaymak_id'ler (kökler dahil). */
function altAgacKimlikleri(db, kokler) {
  const j = JSON.stringify(kokler);
  return db.prepare(ALT_AGAC_SQL).all(j, j, j).map((r) => r.kaymak_id);
}

/** Kapsama göre `AND kaymak_id IN (...)` eki ve parametresi. */
function kapsamEki(kimlikler) {
  return kimlikler ? { sql: ' AND kaymak_id IN (SELECT value FROM json_each(?))', p: [JSON.stringify(kimlikler)] }
    : { sql: '', p: [] };
}

// ── Başlıklar (BASLIK · karar kaydı `docs/testler/2.6.8.md` §0) ──────────────

function baslikKaydi(harita, kaymakId) {
  let b = harita.get(kaymakId);
  if (!b) { b = { adlar: {} }; harita.set(kaymakId, b); }
  return b;
}

const SEZON_BASLIK = { original_language: null, original_title: null, titles: null };

/**
 * Dizi/film satırının üç başlık alanı; sezon/bölümde üçü de `null` (§0 madde 8). `titles` TAM sözlük:
 * yalnız dil kaydındaki diller + elemeden geçenler, çeviri yoksa `{}` (§0 madde 6, 9).
 * Özgün dil Trakt `language` (TMDB'den daha geniş: 38'e 29 dizi), özgün ad önce TMDB (Dark Legacy → Kötü Kan).
 */
function baslikAlanlari(e, h) {
  if (e.type !== 'show' && e.type !== 'movie') return SEZON_BASLIK;
  const b = h.baslik.get(e.kaymak_id) || { adlar: {} };
  const ozgunDil = b.traktDil || b.tmdbDil || null;
  const ozgunAd = adTemizle(b.tmdbOzgun) || adTemizle(b.traktOzgun);
  const titles = {};
  for (const d of DILLER) {
    const ad = ceviriAdi({ ad: b.adlar[d.kod], ozgunAd, ozgunDil, hedefDil: d.kod, hedefAlfabe: d.alfabe });
    if (ad) titles[d.kod] = ad;
  }
  return { original_language: ozgunDil, original_title: ozgunAd, titles };
}

// ── Zenginleştirme haritaları ────────────────────────────────────────────

/**
 * `{runtime, tmdb, genres, firstAired}` — dördü de `kaymak_id → değer`. `baslik`: `kaymak_id → ham ad`
 * bilgileri (BASLIK); eleme satır kurulurken yapılır (`baslikAlanlari`).
 *
 * 🆕 Paket D (M558 · O-2): mantık TEK yerde, bir ÜRETİCİDE (`haritaAdimlari`); her yük işlendikten sonra
 * `yield` eder. Senkron `haritalariKur` onu sonuna kadar koşturur (anlık aktarım — küçük kapsam);
 * `haritalariKurAsync` her N yükte olay döngüsüne döner (gece aynası — tüm arşiv; ölçüldü: tek blokta
 * ~2,5 sn donma). Satırlar `.all()` ile ALINIR: aradaki nefeslerde aynı bağlantıdan yapılan yazımlar
 * açık bir okuma imlecini etkilemesin.
 *
 * @param {Object} db
 * @param {{kokler: string[], altAgac: string[]} | null} kapsam
 */
function* haritaAdimlari(db, kapsam, h) {
  const { runtime, genres, firstAired, firstAiredAt, tmdb, baslik } = h;
  const kok = kapsamEki(kapsam && kapsam.kokler);
  const alt = kapsamEki(kapsam && kapsam.altAgac);
  // 📏 ÖLÇÜLDÜ (Pi, 2026-09-19): `source = ? AND kaymak_id IN (json_each)`
  // planlayıcıyı `(source, source_id)` PK'sine yönlendiriyor → 55 bin
  // `trakt:episode` satırı taranıyor (~250 ms/çağrı). Kapsamlı sorguda
  // `+source` ile o indeks devre dışı, `idx_external_kaymak` kullanılıyor.
  const kaynak = kapsam ? '+source' : 'source';

  // Dizi/film KÖKÜ: runtime · genres · first_aired (film: released)
  for (const r of db.prepare(
    // 🔴 provider ŞART: TMDB'nin film ailesinin adı da `movie_detail`, Trakt değerinin üstüne yazardı.
    "SELECT kaymak_id, body, fetched_at, lang FROM payloads WHERE provider = 'trakt' AND endpoint IN ('show_detail','movie_detail')" + kok.sql + ' ORDER BY fetched_at, lang, endpoint'
  ).all(...kok.p)) {
    const j = ac(r.body);
    const k = Array.isArray(j) ? j[0] : j;
    if (k) {
      if (Number.isFinite(k.runtime)) runtime.set(r.kaymak_id, k.runtime);
      const g = temizGenres(k.genres);
      if (g) genres.set(r.kaymak_id, g);
      const d = gecerliTarih(k.first_aired || k.released);
      if (d) { firstAired.set(r.kaymak_id, d); firstAiredAt.set(r.kaymak_id, r.fetched_at); }
      const b = baslikKaydi(baslik, r.kaymak_id);
      b.traktDil = adTemizle(k.language) ?? b.traktDil;
      b.traktOzgun = adTemizle(k.original_title) ?? b.traktOzgun;
    }
    yield;
  }

  // BASLIK: TMDB yükleri. Arşiv yük silmez; sözlük her gönderimde bunlardan yeniden kurulur (§0 madde 9).
  for (const r of db.prepare(
    "SELECT kaymak_id, lang, body FROM payloads WHERE provider = 'tmdb' AND endpoint IN ('tv_detail','movie_detail')" + kok.sql + ' ORDER BY fetched_at, lang, endpoint'
  ).all(...kok.p)) {
    const j = ac(r.body);
    if (j) {
      const b = baslikKaydi(baslik, r.kaymak_id);
      b.tmdbDil = adTemizle(j.original_language) ?? b.tmdbDil;
      b.tmdbOzgun = adTemizle(j.original_name) ?? adTemizle(j.original_title) ?? b.tmdbOzgun;
      const ad = adTemizle(j.name) ?? adTemizle(j.title);
      if (ad) b.adlar[r.lang] = ad;
    }
    yield;
  }

  // Bölümler: `show_seasons` içinde yalnızca TRAKT id'si var → trakt id →
  // değer, sonra `external_ids` üzerinden kaymak_id'ye.
  const traktRuntime = new Map();
  const traktTarih = new Map();
  for (const r of db.prepare(
    "SELECT body, fetched_at FROM payloads WHERE provider = 'trakt' AND endpoint = 'show_seasons'" + kok.sql +
    ' ORDER BY fetched_at, lang, kaymak_id'
  ).all(...kok.p)) {
    const j = ac(r.body);
    for (const sezon of (j ? (Array.isArray(j) ? j : [j]) : [])) {
      for (const b of Array.isArray(sezon?.episodes) ? sezon.episodes : []) {
        const tid = b?.ids?.trakt;
        if (tid == null) continue;
        if (Number.isFinite(b.runtime)) traktRuntime.set(String(tid), b.runtime);
        const d = gecerliTarih(b?.first_aired);
        if (d) traktTarih.set(String(tid), { tarih: d, at: r.fetched_at });
      }
    }
    yield;
  }
  if (traktRuntime.size > 0 || traktTarih.size > 0) {
    // 🪦 Emekli kimlik türetmez (v2): sağlayıcının sildiği bölüm kimliğinden
    // değer iliştirmek bayat veriyi canlı tutardı.
    for (const r of db.prepare(
      `SELECT source_id, kaymak_id FROM external_ids WHERE ${kaynak} = 'trakt:episode' AND retired_at IS NULL` + alt.sql
    ).all(...alt.p)) {
      const rt = traktRuntime.get(String(r.source_id));
      if (rt !== undefined) runtime.set(r.kaymak_id, rt);
      const d = traktTarih.get(String(r.source_id));
      if (d) { firstAired.set(r.kaymak_id, d.tarih); firstAiredAt.set(r.kaymak_id, d.at); }
    }
  }
  yield;

  // 🪦 Emekli kimlik elenir — aksi hâlde aynı kayda bağlı İKİ tmdb kimliği
  // olur ve değer satır sırasına göre BELİRSİZ olur.
  for (const r of db.prepare(
    `SELECT source_id, kaymak_id FROM external_ids WHERE ${kaynak} IN ('tmdb:show','tmdb:movie','tmdb:episode') AND retired_at IS NULL` + alt.sql
  ).all(...alt.p)) {
    const n = Number(r.source_id);
    if (Number.isInteger(n)) tmdb.set(r.kaymak_id, n);
  }
  if (require('../radar/ayar').radarKapilari(process.env).yaz) {
    yield* require('../radar/ayna').aynaTakvimi(db, kapsam?.kokler, firstAired, firstAiredAt);
  }
}

const bosHarita = () => ({ runtime: new Map(), tmdb: new Map(), genres: new Map(), firstAired: new Map(), firstAiredAt: new Map(), baslik: new Map() });

/** Senkron — küçük kapsam (anlık aktarım) ya da testler. */
function haritalariKur(db, kapsam = null) {
  const h = bosHarita();
  for (const _ of haritaAdimlari(db, kapsam, h)) { /* sonuna kadar */ }
  return h;
}

/** 🆕 M558 — her `parca` yükte olay döngüsüne döner (gece aynası). Sonuç `haritalariKur` ile BİREBİR aynı. */
async function haritalariKurAsync(db, kapsam = null, { parca = 25 } = {}) {
  const h = bosHarita();
  let n = 0;
  for (const _ of haritaAdimlari(db, kapsam, h)) {
    n += 1;
    if (n % parca === 0) await new Promise((r) => setImmediate(r));
  }
  return h;
}

// ── Satırlar ──────────────────────────────────────────────────────────────

/** `entities` satırı → Worker satırı. Biçimin TEK tanımı. */
function varlikSatiri(e, h) {
  return {
    kaymak_id: e.kaymak_id,
    type: e.type,
    parent_id: e.parent_id,
    season_number: e.season_number,
    episode_number: e.episode_number,
    title: e.title,
    year: e.year,
    // 🔴 `?? null` ŞART. `undefined` kalırsa `JSON.stringify` anahtarı
    // DÜŞÜRÜR → partide farklı anahtar kümeleri → `PGRST102` (§C18).
    runtime: h.runtime.get(e.kaymak_id) ?? null,
    tmdb_id: h.tmdb.get(e.kaymak_id) ?? null,
    genres: h.genres.get(e.kaymak_id) ?? null,
    // ⚠️ NULL = "bilinmiyor", "yayınlanmadı" DEĞİL (bkz. 039).
    first_aired: h.firstAired.get(e.kaymak_id) ?? null,
    ...baslikAlanlari(e, h),
    ...durumAynaAlanlari(e),
  };
}

/**
 * 🪦 `retired_at` DE İTİLİYOR (§C20): emeklilik Supabase'e ancak böyle
 * ulaşır. Pi'de SİLSEYDİK iki kaynak sessizce ayrışırdı.
 */
function disKimlikSatiri(x) {
  return { source: x.source, source_id: x.source_id, kaymak_id: x.kaymak_id, retired_at: x.retired_at ?? null };
}

/**
 * Köklerin alt ağacı için gönderime hazır fazlar — `mirror.js`'in turuyla
 * AYNI sıra (show/movie → season → episode → external_ids).
 *
 * @param {Object} db
 * @param {string[]} kokler dizi/film kaymak_id'leri
 * @returns {{faz: string, satirlar: Object[]}[]} boş fazlar ATLANIR
 */
function altAgacFazlari(db, kokler) {
  if (!Array.isArray(kokler) || kokler.length === 0) return [];
  const altAgac = altAgacKimlikleri(db, kokler);
  if (altAgac.length === 0) return [];
  const h = haritalariKur(db, { kokler, altAgac });
  const kimlikJ = JSON.stringify(altAgac);

  const fazlar = [];
  for (const tipler of TIP_SIRASI) {
    const yer = tipler.map(() => '?').join(',');
    const satirlar = db.prepare(
      `SELECT kaymak_id, type, parent_id, season_number, episode_number, title, year, yayin_durumu, durum_kaynak, durum_at
         FROM entities WHERE type IN (${yer}) AND kaymak_id IN (SELECT value FROM json_each(?))
        ORDER BY updated_at, parent_id, episode_number`
    ).all(...tipler, kimlikJ).map((e) => varlikSatiri(e, h));
    if (satirlar.length) fazlar.push({ faz: 'entities', satirlar });
  }

  const yerK = AYNALANAN_KAYNAKLAR.map(() => '?').join(',');
  const kimlikler = db.prepare(
    `SELECT source, source_id, kaymak_id, retired_at FROM external_ids
      WHERE +source IN (${yerK}) AND kaymak_id IN (SELECT value FROM json_each(?))
      ORDER BY last_seen_at`
  ).all(...AYNALANAN_KAYNAKLAR, kimlikJ).map(disKimlikSatiri);
  if (kimlikler.length) fazlar.push({ faz: 'external_ids', satirlar: kimlikler });

  return fazlar;
}

/**
 * BASLIK ilk dolumu: YALNIZ dizi/film kök satırları, tek bölüm satırı bile yok (§0 madde 8).
 * @returns {Object[]} `/catalog/sync` entities satırları
 */
async function kokSatirlari(db) {
  const h = await haritalariKurAsync(db);
  return db.prepare(
    `SELECT kaymak_id, type, parent_id, season_number, episode_number, title, year, yayin_durumu, durum_kaynak, durum_at
       FROM entities WHERE type IN ('show','movie') ORDER BY updated_at`
  ).all().map((e) => varlikSatiri(e, h));
}

/**
 * Herhangi bir varlığın KÖKÜ (dizi/film). Bölüm → sezon → dizi.
 * Bulunamazsa null (ör. yarım hiyerarşi).
 */
function kokBul(db, kaymakId) {
  let id = kaymakId;
  for (let i = 0; i < 3 && id; i++) {
    const e = db.prepare('SELECT kaymak_id, type, parent_id FROM entities WHERE kaymak_id = ?').get(id);
    if (!e) return null;
    if (e.type === 'show' || e.type === 'movie') return e.kaymak_id;
    id = e.parent_id;
  }
  return null;
}

module.exports = {
  AYNALANAN_KAYNAKLAR,
  TIP_SIRASI,
  haritalariKur,
  haritalariKurAsync,
  varlikSatiri,
  disKimlikSatiri,
  altAgacFazlari,
  kokSatirlari,
  altAgacKimlikleri,
  kokBul,
  gecerliTarih,
  temizGenres,
};
