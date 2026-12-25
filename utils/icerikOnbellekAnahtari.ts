import { DESTEKLENEN_DILLER, dilKodu } from '../locales/diller';

type YapimTuru = 'show' | 'movie';
const detayOnekleri = { show: '@show_detail_v3_', movie: '@movie_detail_v4_cache_' };

export const detayAnahtari = (tur: YapimTuru, id: number, dil: string) =>
  `${detayOnekleri[tur]}${id}_${dilKodu(dil)}`;

export const detayAnahtarlari = (tur: YapimTuru, id: number) =>
  [detayOnekleri[tur] + id, ...DESTEKLENEN_DILLER.map((dil) => detayAnahtari(tur, id, dil))];

/**
 * v1.0.3 ve öncesinin dilsiz detay/afiş kaydı. OKUNMAZ: içinde öbür dilin metni ya da sezonlar
 * gelmediği hâlde yazılmış `seasons: []` olabilir. Açılışta süpürülür (`cacheManager.eskiKayitlariSil`).
 */
export const dilsizKayitMi = (anahtar: string) =>
  /^@(show_detail|movie_detail|tmdb_poster_cache)_/.test(anahtar)
  && !DESTEKLENEN_DILLER.some((dil) => anahtar.endsWith('_' + dil));

export const afisAnahtari = (tur: YapimTuru, id: number, dil: string) =>
  tmdbDilAnahtari('poster', dil, tur, id);

export const tmdbDilAnahtari = (alan: string, dil: string, ...kimlik: (string | number)[]) =>
  `@tmdb_${alan}_cache_${kimlik.join('_')}_${dilKodu(dil)}`;
