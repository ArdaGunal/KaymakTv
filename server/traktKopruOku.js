// ==========================================================================
// TRAKT KÖPRÜSÜ · `oku` — Worker'ın 1015'e takılan Trakt OKUMASI buradan geçer (v1.0.4 · Ç3-A)
// ==========================================================================
// ÇAĞIRANI yalnız Worker (`kaymaktv-feedback-worker/src/lib/traktOkuma.js`); kapı ve sır `traktKopru.js`'te.
//
// 🔒 KURALLAR (kullanıcı şartları, 2026-12-22):
//   1. Yol, URL, sorgu metni ya da başlık DIŞARIDAN ALINMAZ. İstek = kapalı uç adı + türü ve aralığı
//      denetlenen alanlar; URL `UCLAR`'dan kurulur. Fazla ya da eksik alan → istek kurulmaz (400).
//   2. Yalnız GET, yalnız api.trakt.tv; yönlendirme izlenmez, ortam vekili kullanılmaz.
//   3. SIFIR KAYIT: erişim anahtarı ve yanıt gövdesi hiçbir yere yazılmaz. Axios hatası (istek ayarını ve
//      anahtarı taşır) nesne ya da `message` olarak geçmez; yalnız uç adı + durum/hata kodu.
//   4. Diske ve önbelleğe yazılmaz: LazyFetch ve arşiv bu dosyayı tanımaz.
//
// ⚠️ `sinir` (sayfa boyu) burada SABİT ama Worker yine de gönderir: iki depoda ayrı değişirse sayfalar
//    kayar ve satır atlanırdı. Eşleşmezse 400 → Worker özgün 429'a düşer. Uç tablosunun ortak örnekleri:
//    `tests/sunucu/trakt-kopru-uclar.json` (Worker deposunda `test/trakt-kopru-uclar.json`, birebir aynı).

const axios = require('axios');
const { rateLimit } = require('express-rate-limit');

const TRAKT = 'https://api.trakt.tv';
// Tek bir eşitleme baştan sona 1015 alıp buradan geçerse kendi isteğimizi BOĞMAMALI (kullanıcı, 2026-12-22).
// Worker kodundan: tek istekte en çok 104 okuma (`/list/import` liste adımı: 4 + 2 × 50 sayfa); bir kullanıcıda
// aynı anda en çok 4 okuma (aktarım 1 + liste 1 + `/feed/sync` 2). Eşzamanlılık dört kullanıcıya göre.
// 600: en uzun isteğin ~5,7 katı, dört kullanıcının aynı anda 104 okuması (416) sığar. Daha geniş DEĞİL: oturum
// yenileme de bu ev adresinden çıkıyor ve Trakt'ın bu adres için eşiği bilinmiyor (Baş Denetçi, 2026-12-22).
// Worker'da sayfa tavanı büyürse burası da yeniden hesaplanır.
const OKU_DAKIKA_SINIRI = 600;
const OKU_ESZAMANLI = 16;
const OKU_YANIT_TAVANI = 4 * 1024 * 1024; // açılmış bayt; 5000 öğelik sayfasız liste ~3,5 MB
// Worker'ın köprüyü bekleme süresinden (4,5 sn) KISA: Trakt yavaşsa Worker sonucu yine alabilsin.
const OKU_ZAMAN_ASIMI_MS = 3800;
const SAYFALAMA_BASLIKLARI = ['x-pagination-page-count', 'x-pagination-item-count'];

const tamsayi = (enCok) => (v) => Number.isSafeInteger(v) && v >= 1 && v <= enCok;
const sabit = (n) => (v) => v === n;
/** Yalnız `Date#toISOString` biçimi: ayraç, kodlama ya da ek parametre taşıyamaz. */
const damga = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v)
  && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString() === v;
/** Başlığa giren tek dış değer: boşluk ve satır sonu taşıyamaz. */
const erisimGecerli = (v) => typeof v === 'string' && /^[\x21-\x7e]{1,4096}$/.test(v);

const EN_COK_SAYFA = 10_000;
const LISTE_KIMLIGI = tamsayi(2_147_483_647);

function sayfali(taban, sinir, { enCokSayfa = EN_COK_SAYFA, ek = {}, sorguEki = () => '' } = {}) {
  return {
    alanlar: { sayfa: tamsayi(enCokSayfa), sinir: sabit(sinir), ...ek },
    yol: (a) => {
      const kok = typeof taban === 'function' ? taban(a) : taban;
      return `${kok}${kok.includes('?') ? '&' : '?'}page=${a.sayfa}&limit=${a.sinir}${sorguEki(a)}`;
    },
  };
}
const tekil = (yol, alanlar = {}) => ({ alanlar, yol: typeof yol === 'function' ? yol : () => yol });

/** KAPALI LİSTE. Yeni uç eklemek dışarıya açılan yeni bir kapıdır. `Map`: `__proto__` gibi adlar uç sayılmaz. */
const UCLAR = new Map(Object.entries({
  gecmis: sayfali('/sync/history', 250, { ek: { bitis: damga }, sorguEki: (a) => `&end_at=${encodeURIComponent(a.bitis)}` }),
  esitleme: sayfali('/sync/history', 100, {
    ek: { baslangic: damga, bitis: damga },
    sorguEki: (a) => `&start_at=${encodeURIComponent(a.baslangic)}&end_at=${encodeURIComponent(a.bitis)}`,
  }),
  puan_dizi: sayfali('/sync/ratings/shows', 250),
  puan_sezon: sayfali('/sync/ratings/seasons', 250),
  puan_bolum: sayfali('/sync/ratings/episodes', 250),
  puan_film: sayfali('/sync/ratings/movies', 250),
  liste_dizi: sayfali('/sync/watchlist/shows', 250),
  liste_film: sayfali('/sync/watchlist/movies', 250),
  favori_trakt_dizi: sayfali('/sync/favorites/shows', 250),
  favori_trakt_film: sayfali('/sync/favorites/movies', 250),
  gizli_dizi: sayfali('/users/hidden/progress_watched?type=show', 250),
  gizli_film: sayfali('/users/hidden/calendar?type=movie', 250),
  birakilan: sayfali('/users/hidden/dropped', 250),
  takip: tekil('/users/me/following'),
  liste_kimlik: tekil('/users/settings'),
  liste_dizini: sayfali('/users/me/lists', 100, { enCokSayfa: 10 }),
  liste_ozet: tekil((a) => `/users/me/lists/${a.listeId}`, { listeId: LISTE_KIMLIGI }),
  liste_oge: tekil((a) => `/users/me/lists/${a.listeId}/items`, { listeId: LISTE_KIMLIGI }),
  liste_oge_sayfa: sayfali((a) => `/users/me/lists/${a.listeId}/items`, 500, { enCokSayfa: 50, ek: { listeId: LISTE_KIMLIGI } }),
}));

/** SAF — gövdeyi Trakt isteğine çevirir; izin dışı her şey `null`. */
function okumaIstegiKur(govde, ortam) {
  const clientId = ortam.TRAKT_CLIENT_ID || ortam.EXPO_PUBLIC_TRAKT_CLIENT_ID;
  if (!clientId || !govde || typeof govde !== 'object' || govde.islem !== 'oku') return null;
  const uc = typeof govde.uc === 'string' ? UCLAR.get(govde.uc) : undefined;
  if (!uc || !erisimGecerli(govde.erisim)) return null;
  const { islem: _islem, uc: _uc, erisim, ...alanlar } = govde;
  const beklenen = Object.entries(uc.alanlar);
  if (Object.keys(alanlar).length !== beklenen.length) return null;
  if (!beklenen.every(([ad, gecerli]) => Object.hasOwn(alanlar, ad) && gecerli(alanlar[ad]))) return null;
  return {
    method: 'GET',
    url: TRAKT + uc.yol(alanlar),
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'KaymakTV-Pi/1.0',
      'trakt-api-version': '2',
      'trakt-api-key': clientId,
      Authorization: `Bearer ${erisim}`,
    },
  };
}

/** SAF — yalnız iki sayfalama başlığı, yalnız sayıysa. */
function sayfalamaBasliklari(basliklar) {
  const cikti = {};
  for (const ad of SAYFALAMA_BASLIKLARI) {
    const deger = basliklar?.[ad];
    if (/^\d{1,15}$/.test(String(deger ?? ''))) cikti[ad] = String(deger);
  }
  return cikti;
}

/** SAF — hata nesnesinden günlüğe geçebilecek TEK şey: kısa, sabit biçimli kod. */
function hataKodu(error) {
  const kod = error?.code;
  return typeof kod === 'string' && /^[A-Z0-9_]{1,40}$/.test(kod) ? kod : 'HATA';
}

const okuSinirlayici = rateLimit({
  windowMs: 60 * 1000,
  limit: OKU_DAKIKA_SINIRI,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: () => 'worker-oku',
  validate: { xForwardedForHeader: false, keyGeneratorIpFallback: false },
  message: { ok: false, durum: 'oran_siniri' },
});

let ucusta = 0;

/**
 * Zarf: `{ ok: true, status, veri, basliklar }`. `veri` YALNIZ Trakt 200 + sağlam JSON ise dolu; başka
 * durumda Trakt'ın gövdesi hiç taşınmaz. `status: 0` = cevap alınamadı ya da okunamadı.
 */
async function okuIsle(req, res) {
  const istek = okumaIstegiKur(req.body, process.env);
  if (!istek) return res.status(400).json({ ok: false, durum: 'gecersiz' });
  if (ucusta >= OKU_ESZAMANLI) return res.status(503).json({ ok: false, durum: 'mesgul' });
  const uc = req.body.uc; // kapalı listeden geçti
  ucusta += 1;
  try {
    const cevap = await axios.request({
      ...istek,
      timeout: OKU_ZAMAN_ASIMI_MS,
      signal: AbortSignal.timeout(OKU_ZAMAN_ASIMI_MS), // gövde okumasını da keser
      maxRedirects: 0,
      proxy: false,
      maxContentLength: OKU_YANIT_TAVANI,
      validateStatus: () => true,
      responseType: 'text',
      transformResponse: [(ham) => ham],
    });
    if (cevap.status !== 200) {
      console.warn(`[trakt-kopru] oku/${uc} -> Trakt ${Number(cevap.status) || 0}`);
      return res.json({ ok: true, status: cevap.status, veri: null, basliklar: {} });
    }
    let veri = null;
    try {
      veri = JSON.parse(cevap.data);
    } catch {
      // `SyntaxError.message` gövdeden parça taşır → okunmaz.
    }
    if (veri === null || typeof veri !== 'object') {
      console.warn(`[trakt-kopru] oku/${uc} -> Trakt 200, JSON değil`);
      return res.json({ ok: true, status: 0, veri: null, basliklar: {} });
    }
    return res.json({ ok: true, status: 200, veri, basliklar: sayfalamaBasliklari(cevap.headers) });
  } catch (error) {
    console.warn(`[trakt-kopru] oku/${uc} -> Trakt'tan cevap yok: ${hataKodu(error)}`);
    return res.json({ ok: true, status: 0, veri: null, basliklar: {} });
  } finally {
    ucusta -= 1;
  }
}

module.exports = {
  okumaIstegiKur, okuSinirlayici, okuIsle, UCLAR, OKU_DAKIKA_SINIRI, OKU_ESZAMANLI, OKU_YANIT_TAVANI, OKU_ZAMAN_ASIMI_MS,
};
