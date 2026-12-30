import { cacheManager } from '../utils/cacheManager';
import { CACHE_TTL } from '../utils/cacheTTL';
import { tmdbDilAnahtari } from '../utils/icerikOnbellekAnahtari';
import { yerelEtiket } from '../locales/diller';
import { fetchFromTmdb } from './tmdbApi';

const bellek = new Map<string, string | null>();
const ucusta = new Map<string, Promise<string | null>>();
const anahtarAl = (tmdbId: number, dil: string) => tmdbDilAnahtari('yatay', dil, tmdbId);

/** Elde varsa beklemeden döner; `undefined` = henüz bilinmiyor. */
export const eldekiYatayGorsel = (tmdbId: number, dil: string): string | null | undefined => bellek.get(anahtarAl(tmdbId, dil));

/**
 * Dizinin yatay görseli. Afişle AYNI sorgudan (`/tv/<id>`) okunur: sunucudaki kayıt ortaktır.
 * Yatay görseli yoksa aynı cevaptaki afiş kullanılır. «Yok» yalnız kesin cevapta saklanır.
 */
export function diziYatayGorseli(tmdbId: number, dil: string): Promise<string | null> {
  const anahtar = anahtarAl(tmdbId, dil);
  if (bellek.has(anahtar)) return Promise.resolve(bellek.get(anahtar) ?? null);
  const suren = ucusta.get(anahtar);
  if (suren) return suren;
  const is = getir(tmdbId, dil, anahtar).finally(() => ucusta.delete(anahtar));
  ucusta.set(anahtar, is);
  return is;
}

async function getir(tmdbId: number, dil: string, anahtar: string): Promise<string | null> {
  const diskteki = await cacheManager.get<string>(anahtar, CACHE_TTL.LONG).catch(() => null);
  if (diskteki) {
    bellek.set(anahtar, diskteki);
    return diskteki;
  }
  try {
    const { data } = await fetchFromTmdb(`/tv/${tmdbId}`, { language: yerelEtiket(dil) });
    const yol = data?.backdrop_path ? `w780${data.backdrop_path}` : data?.poster_path ? `w500${data.poster_path}` : null;
    const url = yol && `https://image.tmdb.org/t/p/${yol}`;
    bellek.set(anahtar, url);
    if (url) await cacheManager.set(anahtar, url).catch(() => undefined);
    return url;
  } catch (error: any) {
    if (error?.response?.status === 404) bellek.set(anahtar, null);
    return null;
  }
}
