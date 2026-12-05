// Gece arşivinin talep kaynağı Worker iç ucudur. GNL yalnız yapım kimliği ve tür alır.
const { setTimeout: bekleMs } = require('node:timers/promises');

const VARSAYILAN_SAYFA = 1000;
const SAYFA_TAVANI = 1000;
const SAYFA_BEKLEME_TAVANI = 3;
const TUR_BEKLEME_TAVANI = 20;
const TALEP_SURE_TAVANI_MS = 20 * 60 * 1000;
const ISTEK_SURE_TAVANI_MS = 30_000;
const TRAKT_KIMLIGI = /^[1-9][0-9]{0,17}$/;

function retryAfterMs(baslik) {
  const saniye = baslik?.trim();
  // Worker saniye gönderir. Eksik veya geçersiz başlık varsayılanı beş saniye.
  return (/^\d+$/.test(saniye ?? '') ? Math.min(60, Math.max(1, Number(saniye))) : 5) * 1000;
}

async function fetchArsivTalebi({
  fetchImpl = fetch, limit = VARSAYILAN_SAYFA, sonAn = Infinity, simdi = Date.now, bekle = bekleMs,
} = {}) {
  const cfg = workerAyari();
  if (!cfg.ok) return cfg;
  if (!Number.isInteger(limit) || limit < 1 || limit > VARSAYILAN_SAYFA) {
    return { ok: false, reason: 'gecersiz_limit' };
  }

  const son = Math.min(sonAn, simdi() + TALEP_SURE_TAVANI_MS);
  const ogeler = new Map();
  const imlecler = new Set();
  let imlec;
  let cozulemeyen = 0;
  let turBeklemeleri = 0;

  for (let sayfa = 0; sayfa < SAYFA_TAVANI; sayfa++) {
    let r;
    for (let sayfaBeklemeleri = 0; ; sayfaBeklemeleri++) {
      const kalan = son - simdi();
      if (kalan <= 0) return { ok: false, reason: 'talep_sure_tavani' };
      r = await workerCagir(cfg, '/ic/arsiv/talep', { imlec, limit }, fetchImpl,
        Math.min(ISTEK_SURE_TAVANI_MS, kalan));
      if (simdi() >= son) return { ok: false, reason: 'talep_sure_tavani' };
      const yenidenDene = r.reason === 'http_429' || (r.reason === 'http_503' && r.retryAfter !== undefined);
      if (!yenidenDene || sayfaBeklemeleri >= SAYFA_BEKLEME_TAVANI || turBeklemeleri >= TUR_BEKLEME_TAVANI) break;

      const ms = retryAfterMs(r.retryAfter);
      if (ms >= son - simdi()) return { ok: false, reason: 'talep_sure_tavani' };
      turBeklemeleri++;
      await bekle(ms);
    }
    if (!r.ok) return { ok: false, reason: r.reason };
    const { ogeler: satirlar, sonraki_imlec: sonraki, cozulemeyen: eksik } = r.govde;
    if (!Array.isArray(satirlar) || satirlar.length > limit || !Number.isSafeInteger(eksik)
        || eksik < 0 || !Number.isSafeInteger(cozulemeyen + eksik)) {
      return { ok: false, reason: 'bicim' };
    }
    if (sonraki !== null && (typeof sonraki !== 'string' || !sonraki.trim())) {
      return { ok: false, reason: 'bicim' };
    }
    if (imlecler.has(sonraki)) return { ok: false, reason: 'imlec_dongusu' };

    for (const satir of satirlar) {
      const { trakt_id: traktId, tur: type } = satir ?? {};
      if ((type !== 'show' && type !== 'movie') || typeof traktId !== 'string' || !TRAKT_KIMLIGI.test(traktId)) {
        return { ok: false, reason: 'bicim' };
      }
      ogeler.set(type + ':' + traktId, { traktId, type });
    }
    cozulemeyen += eksik;
    if (sonraki === null) return { ok: true, items: [...ogeler.values()], cozulemeyen };
    imlecler.add(sonraki);
    imlec = sonraki;
  }

  console.warn('[Arsiv talebi] Sayfa tavani asildi (' + SAYFA_TAVANI + ' sayfa); kismi talep kullanilmadi.');
  return { ok: false, reason: 'sayfa_tavani' };
}

// ==========================================================================
// 🔴 HEDEF ŞEKLİ — İSTEMCİNİN GÖNDERDİĞİNİN BİREBİR AYNISI
// ==========================================================================
// Buradaki `path`/`query` uydurulmadı; `services/api/shows.ts` ve
// `movies.ts`'ten OKUNDU. Sapmanın bedeli somut ve YAŞANMIŞ: Madde 286'da
// dil yanlış etiketlendiği için 523 mükerrer satır yazıldı. Anahtar
// (`payloads` PK'si) `kaymak_id + provider + endpoint + lang`; yanlış
// `lang` = arşivde İKİNCİ, sahte bir kayıt.
//
// 📏 Ölçülen istemci çağrıları:
//   show_detail    /shows/:id                 extended=full & translations=<dil>  -> lang '<dil>'
//   show_seasons   /shows/:id/seasons         extended=full,episodes  (TRANSLATIONS YOK) -> lang '-'
//   movie_detail   /movies/:id                extended=full & translations=<dil>  -> lang '<dil>'
//
// 🔴 `show_seasons`'ın DİLSİZ olması bir hata değil, istemcinin gerçek
// davranışı (`services/api/shows.ts:76`). Buraya `translations` eklemek
// arşivi istemcinin HİÇ İSTEMEDİĞİ bir anahtarla doldururdu — A4'te
// "arşivde var" görünüp aramada bulunamayan bir kayıt.
//
// ⛔ `episode_detail` BİLEREK BACKFILL EDİLMİYOR. Yazıcı destekliyor ama
// bölüm başına bir istek demek: 31 dizi × ort. ~70 bölüm ≈ 2.000+ çağrı.
// Üstelik gereksiz — `show_seasons` yanıtı `extended=...,episodes` ile
// TÜM bölümleri zaten taşıyor ve `archiveShowSeasons` hepsinin entity'sini
// + kimlik haritasını yazıyor (`identity.js`: "tek katalog yanıtı, dizinin
// TÜM hiyerarşisinin kimlik haritasını bedava veriyor"). Bölümün AYRI
// payload'ı yalnızca detay ekranı açıldığında gerekir; onu canlı kanca
// yazar.

/**
 * Bir yapımı, arşivde bulunması gereken uçlara açar.
 *
 * @param {{traktId: string, type: 'show'|'movie'}} item
 * @param {string} dil  'tr' | 'en'
 * @returns {Array<{endpoint, path, query, lang, source, sourceId}>}
 */
function hedefleriUret(item, dil) {
  const { traktId, type } = item;
  const cikti = type === 'movie' ? uretFilm(traktId, dil) : uretDizi(traktId, dil);
  // 🔴 TAZELEME BAYRAĞI — T5.3'ün ASIL TUZAĞI (ölçüldü, M343): eksik bölümü
  // olan 36 dizinin 15'i arşivde ZATEN VAR. `eksikleriBul` "bu hedef arşivde
  // var mı?" deyip onları ATLIYOR → o bölümlerin bekleyen satırları SONSUZA
  // KADAR erimez. `046`'nın `tazele` bayrağı buraya `zorla` olarak geçiyor;
  // `backfill.js` onu görünce arşiv kontrolünü BİLİNÇLİ OLARAK atlıyor.
  //
  // ⚠️ Yalnızca `true` iken EKLENİYOR: akış hedeflerinin (bugünkü kaynak)
  // nesne şekli DEĞİŞMESİN — `zorla: false` yazmak, "her hedefte bir zorlama
  // alanı var" izlenimi verir ve bir gün yanlışlıkla doğruya çevrilir.
  if (item.tazele === true) for (const h of cikti) h.zorla = true;
  return cikti;
}

function uretFilm(traktId, dil) {
  return [{
    endpoint: 'movie_detail',
    path: `/movies/${traktId}`,
    query: { extended: 'full', translations: dil },
    lang: dil,
    source: 'trakt:movie',
    sourceId: traktId,
  }];
}

function uretDizi(traktId, dil) {
  return [
    {
      endpoint: 'show_detail',
      path: `/shows/${traktId}`,
      query: { extended: 'full', translations: dil },
      lang: dil,
      source: 'trakt:show',
      sourceId: traktId,
    },
    {
      endpoint: 'show_seasons',
      path: `/shows/${traktId}/seasons`,
      // 🔴 `translations` YOK — istemci de göndermiyor. lang: '-'
      query: { extended: 'full,episodes' },
      lang: '-',
      source: 'trakt:show',
      sourceId: traktId,
    },
  ];
}

/** Hedefin defterdeki (ve log'daki) tam kimliği. */
function hedefAnahtari(h) {
  return `trakt/${h.endpoint}/${h.sourceId}/${h.lang}`;
}

/** Yapım listesini düz hedef listesine çevirir. */
function hedefListesi(items, dil) {
  const cikti = [];
  for (const item of items) cikti.push(...hedefleriUret(item, dil));
  return cikti;
}


// ==========================================================================
// 📥 İKİNCİ KAYNAK — TRAKT AKTARIMININ ARTIKLARI (Faz T · T5.3)
// ==========================================================================
// Yukarıdaki `fetchArsivTalebi` güncel Akış talebini okur.
// Buradaki iki çağrı ise GEÇMİŞİN artığını okur: ilk aktarımda arşivde
// olmayan yapımlar yüzünden `user_import_pending`'de bekleyen **875 satır**
// (M348).
//
// 🔴 SUPABASE'E DOĞRUDAN GİDİLMİYOR, WORKER'DAN GEÇİLİYOR. `044`'ün
// tabloları KİŞİSEL İZLEME GEÇMİŞİ taşıyor (kim, neyi, ne zaman) ve RLS'i
// politikasız kapalı — anon anahtarla okunamaz, `service_role` ise Pi'ye
// KONMAZ (`mirror.js`/`catalogSync.js` ile aynı karar: sır sızarsa patlama
// yarıçapı tüm veri olurdu). Worker'ın `/import/eksikler` ucu bize yalnızca
// `(source, source_id)` çiftlerini veriyor — kimin izlediğini DEĞİL.
//
// ⚠️ İki çağrı da ASLA THROW ETMEZ (`mirror.js`'in `partiGonder` sözleşmesi):
// gece zamanlayıcısından çağrılıyorlar.

/** Worker yapılandırması — ikisi de `mirror.js` ile AYNI ortam değişkenleri. */
function workerAyari() {
  const workerUrl = (process.env.EXPO_PUBLIC_KAYMAK_WORKER_URL || '').replace(/\/+$/, '');
  const secret = process.env.PI_SYNC_SECRET || '';
  if (!workerUrl) return { ok: false, reason: 'worker_url_yok' };
  // Worker 32 karakterin altındaki sırla ucu zaten 503 yapıyor; aynı eşiği
  // burada da uygulayıp boşuna istek atmıyoruz.
  if (secret.length < 32) return { ok: false, reason: 'sir_yok' };
  return { ok: true, workerUrl, secret };
}

/** Ortak POST — JSON gönderir, JSON okur, hata yutmaz ama throw da etmez. */
async function workerCagir(cfg, yol, govde, fetchImpl, sureMs = ISTEK_SURE_TAVANI_MS) {
  try {
    const res = await fetchImpl(`${cfg.workerUrl}${yol}`, {
      method: 'POST',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json', 'x-kaymak-sync-secret': cfg.secret },
      body: JSON.stringify(govde),
      signal: AbortSignal.timeout(sureMs), // Paket B (M548)
    });
    if (!res.ok) {
      const t = await res.text().catch(() => '');
      const retryAfter = res.headers?.get('retry-after') ?? undefined;
      return { ok: false, reason: `http_${res.status}`, detay: String(t).slice(0, 300), ...(retryAfter === undefined ? {} : { retryAfter }) };
    }
    const j = await res.json().catch(() => null);
    if (!j || typeof j !== 'object') return { ok: false, reason: 'bicim' };
    return { ok: true, govde: j };
  } catch (error) {
    return { ok: false, reason: 'network', detay: String(error?.message || error).slice(0, 200) };
  }
}

/**
 * Bekleyen satırların eritilmesini TETİKLER (taşıma işi `046`'da, SQL'de).
 *
 * ⚠️ Turdan ÖNCE ve SONRA çağrılır: önce önceki gecelerden kalanlar, sonra
 * BU GECE arşive girenler hemen erisin.
 *
 * @returns {Promise<{ok, tasinan?, kalan?, devam?, reason?}>}
 */
async function tasiBekleyenleri({ limit = 500, fetchImpl = fetch } = {}) {
  const cfg = workerAyari();
  if (!cfg.ok) return cfg;
  const r = await workerCagir(cfg, '/import/bekleyenler', { limit }, fetchImpl);
  if (!r.ok) return r;
  const { tasinan, kalan, devam } = r.govde;
  if (!Number.isFinite(tasinan) || !Number.isFinite(kalan)) return { ok: false, reason: 'bicim' };
  return { ok: true, tasinan, kalan, devam: devam === true };
}

/**
 * Gece indirilecek yapım listesini Worker'dan çeker.
 *
 * Çıktı `fetchArsivTalebi` ile AYNI ŞEKİLDE (`{traktId, type}`) — böylece
 * `hedefListesi` iki kaynağı da aynı biçimde işliyor, ikinci bir dönüşüm
 * yolu doğmuyor. Fark tek alan: `tazele` (→ hedefte `zorla`).
 *
 * Sıra KORUNUYOR: `046` en çok bekleyen satırı olan yapımı başa koyuyor; dar
 * gecelik bütçeyle en çok satırı eriten hedefe önce gidilsin diye.
 *
 * @returns {Promise<{ok, items?, kalan?, reason?}>}
 */
async function fetchImportHedefleri({ limit = 200, fetchImpl = fetch } = {}) {
  const cfg = workerAyari();
  if (!cfg.ok) return cfg;
  const r = await workerCagir(cfg, '/import/eksikler', { limit }, fetchImpl);
  if (!r.ok) return r;

  const ham = r.govde.hedefler;
  if (!Array.isArray(ham)) return { ok: false, reason: 'bicim' };

  const items = [];
  for (const h of ham) {
    // Worker zaten süzüyor; burada ikinci kez bakılıyor çünkü bu değerler
    // doğrudan Trakt URL'ine giriyor (`hedefleriUret`).
    if (!h || typeof h !== 'object') continue;
    const type = h.source === 'trakt:movie' ? 'movie' : h.source === 'trakt:show' ? 'show' : null;
    if (!type) continue;
    const traktId = String(h.source_id || '');
    if (!/^[0-9]{1,12}$/.test(traktId)) continue;
    items.push({ traktId, type, tazele: h.tazele === true, bekleyen: Number(h.bekleyen) || 0 });
  }
  return { ok: true, items };
}

module.exports = {
  fetchArsivTalebi,
  fetchImportHedefleri,
  tasiBekleyenleri,
  hedefleriUret,
  hedefListesi,
  hedefAnahtari,
};
