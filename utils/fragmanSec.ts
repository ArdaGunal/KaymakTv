// ==========================================================================
// FRAGMAN SEÇİMİ — TMDB `/videos` listesinden tek fragman (V104, 2026-12-22)
// ==========================================================================
// Sıra (kullanıcı kararı):
//   1. Yalnız YouTube + geçerli kimlik; Clip/Featurette/Behind the Scenes/Bloopers ASLA.
//   2. Uygulama dili → İngilizce → özgün dil içinde `Trailer`; hiçbirinde yoksa aynı sırayla `Teaser`.
//   3. Dizide adı 2.+ sezonu söyleyen fragman, aynı türde başka uygun fragman varsa geriye atılır;
//      tek fragman oysa gösterilir. Filme uygulanmaz.
//   4. Aynı dil ve türde: resmî → HD (≥720, zorunlu değil) → en eski tarih (boş tarih sona) → TMDB sırası.
// SAF — React Native bağımlılığı yok, Node testinde doğrudan yüklenir.

export type Fragman = { key: string; dil: string };
export type FragmanTuru = 'tv' | 'movie';
/** Bir dilin `/videos` cevabı. `dil`: istenen ISO 639-1 kodu. */
export type DilVideolari = { dil: string; videolar: any[] };

const KIMLIK = /^[A-Za-z0-9_-]{11}$/;
export const gecerliYoutubeKimligi = (key: unknown): key is string => typeof key === 'string' && KIMLIK.test(key);

export const youtubeAdresi = (key: string): string => `https://www.youtube.com/watch?v=${key}`;

const SEZON = '(?:seasons?|sezonu?|saison|staffel|temporada|stagione|シーズン|시즌)';
const IKI_VE_SONRASI = '0*(?:[2-9]|[1-9]\\d)(?!\\d)';
const SONRAKI_SEZON = [
  new RegExp(`${SEZON}\\s*(?:\\d{1,2}\\s*[-–&]\\s*)?${IKI_VE_SONRASI}`, 'i'), // Season 2 · Sezon 02 · Sezon 1-5
  new RegExp(`(?<!\\d)${IKI_VE_SONRASI}\\s*(?:\\.|st|nd|rd|th)?\\s*${SEZON}`, 'i'), // 2. Sezon · 2nd Season
  /(?<![\p{L}\d])S0*(?:[2-9]|[1-9]\d)(?:E\d+)?(?![\p{L}\d])/iu, // S02 · S2E1
  /第\s*0*(?:[2-9]|[1-9]\d)\s*(?:期|季)/, // 第2期
  /(?:season\s+(?:two|three|four|five|six|seven|eight|nine|ten)|(?:second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|final)\s+season)(?!\p{L})/iu,
  /(?:[iİ]kinci|üçüncü|dördüncü|beşinci|altıncı|yedinci|sekizinci|dokuzuncu|onuncu|son|final)\s+sezon/iu,
];

/** Fragman adı 2. veya sonraki bir sezonu mu söylüyor? (dizi, sürpriz bozan) */
export const sonrakiSezonMu = (ad: unknown): boolean => {
  const metin = String(ad ?? '');
  return SONRAKI_SEZON.some((desen) => desen.test(metin));
};

const tarih = (video: any): number => {
  const ms = Date.parse(video?.published_at ?? '');
  return Number.isNaN(ms) ? Number.POSITIVE_INFINITY : ms;
};

const enIyisi = (videolar: any[]): any | null => {
  const sirali = videolar.map((v, sira) => ({ v, sira, resmi: v.official === true, hd: Number(v.size) >= 720, tarih: tarih(v) }));
  sirali.sort((a, b) =>
    Number(b.resmi) - Number(a.resmi)
    || Number(b.hd) - Number(a.hd)
    || (a.tarih === b.tarih ? 0 : a.tarih < b.tarih ? -1 : 1)
    || a.sira - b.sira);
  return sirali[0]?.v ?? null;
};

/**
 * Dillerin (öncelik sırasında) cevaplarından fragmanı seçer; yoksa `null`.
 * `yalnizKesin`: sonraki dillere bakmadan da değişmeyecek seçim varsa onu, yoksa `null` döner.
 */
export function fragmanSec(diller: DilVideolari[], tur: FragmanTuru, yalnizKesin = false): Fragman | null {
  const sec = (tip: string, sonrakiSezon: boolean): Fragman | null => {
    for (const { dil, videolar } of diller) {
      const video = enIyisi((Array.isArray(videolar) ? videolar : []).filter((v) =>
        v?.site === 'YouTube' && v.type === tip && gecerliYoutubeKimligi(v.key)
        && (tur === 'tv' && sonrakiSezonMu(v.name)) === sonrakiSezon));
      if (video) return { key: video.key, dil: String(video.iso_639_1 || dil).toLowerCase() };
    }
    return null;
  };
  const kesin = sec('Trailer', false);
  if (kesin || yalnizKesin) return kesin;
  return sec('Trailer', true) ?? sec('Teaser', false) ?? sec('Teaser', true);
}
