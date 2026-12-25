import { OKUMA_SURESI } from '../utils/okumaSuresi';
import axios from 'axios';
import i18n from '../locales/index';
import { DESTEKLENEN_DILLER, dilKodu, yerelEtiket } from '../locales/diller';
import { fragmanSec, type DilVideolari, type Fragman, type FragmanTuru } from '../utils/fragmanSec';
import { cacheManager } from '../utils/cacheManager';
import { CACHE_TTL } from '../utils/cacheTTL';
import { afisAnahtari, tmdbDilAnahtari } from '../utils/icerikOnbellekAnahtari';
import { traktAfisYedegi } from './afisYedek';

// TMDB anahtarı istemciye ASLA gömülmez (`EXPO_PUBLIC_TMDB_API_KEY` KALDIRILDI
// — bkz. google_play_eksikler.md Aşama 5). `services/api/auth.ts`'teki
// TRAKT_PROXY_URL ile AYNI desen: `EXPO_PUBLIC_API_URL` tanımlıysa mutlak
// adres (native VE üretim web — API ayrı bir makinede, bkz. auth.ts'teki
// "Platform.OS kontrolü EKLEMEYİN" uyarısı, aynı gerekçe burada da geçerli),
// tanımlı değilse (uygulama API ile aynı origin'den sunuluyorsa) göreli yol.
const TMDB_PROXY_URL = process.env.EXPO_PUBLIC_API_URL
  ? `${process.env.EXPO_PUBLIC_API_URL}/api/tmdb`
  : '/api/tmdb';

// LRU Cache Sınıfı (Memory Leak Çözümü)
class LRUCache {
  private cache = new Map<string, any>();
  private limit: number;

  constructor(limit = 150) {
    this.limit = limit;
  }

  get(key: string) {
    if (!this.cache.has(key)) return undefined;
    const value = this.cache.get(key);
    this.cache.delete(key);
    this.cache.set(key, value);
    return value;
  }

  set(key: string, value: any) {
    if (this.cache.has(key)) this.cache.delete(key);
    this.cache.set(key, value);
    if (this.cache.size > this.limit) {
      const firstKey = this.cache.keys().next().value;
      if (firstKey) this.cache.delete(firstKey);
    }
  }

  has(key: string) {
    return this.cache.has(key);
  }
}

const memoryCache = new LRUCache(150);

// Yardımcı Cache fonksiyonları
// Poster/afiş URL'leri (getShowPoster/getMoviePoster) burayı kullanır. TMDB'de
// var olan bir yapımın afiş yolu neredeyse hiç değişmediğinden LONG (7 gün)
// TTL kullanılır — eskiden cacheManager'ın varsayılanı olan 6 saatten sonra
// aynı posteri gereksiz yere yeniden TMDB'den çekiyorduk.
const getCachedData = async (key: string): Promise<string | null> => {
  if (memoryCache.has(key)) return memoryCache.get(key) || null;
  try {
    const diskValue = await cacheManager.get<string>(key, CACHE_TTL.LONG);
    if (diskValue) {
      memoryCache.set(key, diskValue);
      return diskValue;
    }
  } catch(e) {}
  return null;
};

const setCachedData = async (key: string, value: string | null) => {
  memoryCache.set(key, value);
  if (value) {
    try {
      await cacheManager.set(key, value);
    } catch(e) {}
  }
};

// Senkron bellek-içi önbellek kontrolü. Poster/afiş getirenler (getShowPoster,
// getMoviePoster) her çağrıldığında — önbellekte olsa bile — önce bir async
// fonksiyon içine girip state'i "yükleniyor" yapıyordu. Grid/liste ekranlarında
// hücreler kaydırma sırasında sürekli mount/unmount olduğundan (virtualization),
// bu her seferinde bir spinner "flaş"ına yol açıyordu. Bu fonksiyon, tüketicinin
// (MediaPoster) isLoading'e hiç geçmeden senkron olarak önbellek isabetini
// kullanabilmesini sağlar.
export const peekPosterCache = (type: 'show' | 'movie', tmdbId: number, dil = dilKodu(i18n.language)): { hit: boolean; url: string | null } => {
  const cacheKey = afisAnahtari(type, tmdbId, dil);
  if (memoryCache.has(cacheKey)) {
    return { hit: true, url: memoryCache.get(cacheKey) || null };
  }
  return { hit: false, url: null };
};

// 🔴 K2 (LAZYFETCH-01, M531): «görsel YOK» yalnızca KESİN cevapta saklanır —
// TMDB başarılı yanıt verip yolu boş döndüyse ya da 404 dediyse. Eskiden HER
// hata (Pi'nin kendi kotası dolunca 503, 5xx, zaman aşımı, ağ kopması) belleğe
// `null` yazıyordu; `peekPosterCache` bunu isabet saydığı için afiş o oturum
// boyunca bir daha denenmiyordu (canlı: 2026-09-20 ve 10-09'da 31 + 37 istek
// 503). Geçici hatada önbelleğe dokunulmaz → bir sonraki mount yeniden dener.
const kesinYokMu = (error: any): boolean => error?.response?.status === 404;

// K1(b) (M532): TMDB afiş vermediyse arşivdeki Trakt afişi. KESİN cevapta (boş yol, 404)
// sonuç — yedek ya da «yok» — saklanır; GEÇİCİ hatada yedek yalnız bu oturumluk tutulur.
const yedekleSonuclandir = async (type: 'show' | 'movie', tmdbId: number, cacheKey: string, kesin: boolean) => {
  const yedek = await traktAfisYedegi(type, tmdbId);
  if (kesin) await setCachedData(cacheKey, yedek);
  else if (yedek) memoryCache.set(cacheKey, yedek);
  return yedek;
};

// TMDB'ye HER ZAMAN proxy üzerinden gidilir (native dahil) — anahtar yalnızca
// sunucu tarafında (`server.js` → `TMDB_API_KEY`) tutulur.
export const fetchFromTmdb = async (endpoint: string, params: any = {}, timeout = OKUMA_SURESI.tmdb) => {
  return axios.get(TMDB_PROXY_URL, {
    params: { ...params, endpoint },
    timeout,
  });
};

export const getShowPoster = async (tmdbId: number, dil = dilKodu(i18n.language)): Promise<string | null> => {
  const cacheKey = afisAnahtari('show', tmdbId, dil);

  const cached = await getCachedData(cacheKey);
  if (cached) return cached;

  try {
    const response = await fetchFromTmdb(`/tv/${tmdbId}`, {
      language: yerelEtiket(dil)
    });

    const posterPath = response.data.poster_path;
    
    if (posterPath) {
      const fullUrl = `https://image.tmdb.org/t/p/w500${posterPath}`;
      await setCachedData(cacheKey, fullUrl);
      return fullUrl;
    }

    return await yedekleSonuclandir('show', tmdbId, cacheKey, true);
  } catch (error: any) {
    console.warn(`TMDB API Hatası (show tmdbId: ${tmdbId}):`, error.message);
    return await yedekleSonuclandir('show', tmdbId, cacheKey, kesinYokMu(error));
  }
};

export const getMoviePoster = async (tmdbId: number, dil = dilKodu(i18n.language)): Promise<string | null> => {
  const cacheKey = afisAnahtari('movie', tmdbId, dil);

  const cached = await getCachedData(cacheKey);
  if (cached) return cached;

  try {
    const response = await fetchFromTmdb(`/movie/${tmdbId}`, {
      language: yerelEtiket(dil)
    });

    const posterPath = response.data.poster_path;
    
    if (posterPath) {
      const fullUrl = `https://image.tmdb.org/t/p/w500${posterPath}`;
      await setCachedData(cacheKey, fullUrl);
      return fullUrl;
    }

    return await yedekleSonuclandir('movie', tmdbId, cacheKey, true);
  } catch (error: any) {
    if (error.response && error.response.status === 404) {
      console.log(`[TMDB] Afiş bulunamadı (movie tmdbId: ${tmdbId})`);
    } else {
      console.warn(`TMDB API Hatası (movie tmdbId: ${tmdbId}):`, error.message);
    }
    return await yedekleSonuclandir('movie', tmdbId, cacheKey, kesinYokMu(error));
  }
};

export const getShowBackdrop = async (tmdbId: number): Promise<string | null> => {
  const cacheKey = `@tmdb_backdrop_cache_${tmdbId}`;

  if (memoryCache.has(cacheKey)) {
    return memoryCache.get(cacheKey) || null;
  }

  try {
    const response = await fetchFromTmdb(`/tv/${tmdbId}/images`);

    const backdropPath = response.data.backdrops?.[0]?.file_path;
    
    if (backdropPath) {
      const fullUrl = `https://image.tmdb.org/t/p/w1280${backdropPath}`;
      memoryCache.set(cacheKey, fullUrl);
      return fullUrl;
    }

    memoryCache.set(cacheKey, null);
    return null;
  } catch (error) {
    if (kesinYokMu(error)) memoryCache.set(cacheKey, null);
    return null;
  }
};

/**
 * Fragman: seçim kuralı `utils/fragmanSec.ts`'te. TMDB `language` ile YALNIZ o dilin videolarını
 * verir ve vekil başka parametre kabul etmez → her dil ayrı istek (Pi'de ayrı önbellek kaydı).
 * Kesin seçim bulununca durulur; özgün dil ancak ilk ikisi yetmezse sorulur. Aynı dil iki kez istenmez.
 * Geçici hatada (503, ağ) eldekiyle dönülür ama SAKLANMAZ (K2 kuralı) → sonraki açılış yeniden dener.
 */
const fragmanGetir = async (tur: FragmanTuru, tmdbId: number): Promise<Fragman | null> => {
  const uygulamaDili = dilKodu(i18n.language);
  const cacheKey = `@tmdb_trailer_cache_${tur}_${tmdbId}_${uygulamaDili}`;
  if (memoryCache.has(cacheKey)) return memoryCache.get(cacheKey) || null;

  const cevaplar: DilVideolari[] = [];
  const dildenIste = async (dil: string) => {
    if (cevaplar.some((c) => c.dil === dil)) return;
    const { data } = await fetchFromTmdb(`/${tur}/${tmdbId}/videos`, {
      language: DESTEKLENEN_DILLER.includes(dil) ? yerelEtiket(dil) : dil,
    });
    cevaplar.push({ dil, videolar: data?.results ?? [] });
  };

  let saklanir = true;
  try {
    await dildenIste(uygulamaDili);
    if (!fragmanSec(cevaplar, tur, true)) await dildenIste('en');
    if (!fragmanSec(cevaplar, tur, true)) {
      const { data } = await fetchFromTmdb(`/${tur}/${tmdbId}`, { language: yerelEtiket(uygulamaDili) });
      const ozgunDil = String(data?.original_language ?? '').toLowerCase();
      if (/^[a-z]{2}$/.test(ozgunDil) && ozgunDil !== 'xx') await dildenIste(ozgunDil);
    }
  } catch (error) {
    saklanir = kesinYokMu(error);
  }

  const secilen = fragmanSec(cevaplar, tur);
  if (saklanir) memoryCache.set(cacheKey, secilen);
  return secilen;
};

export const getShowTrailer = (tmdbId: number): Promise<Fragman | null> => fragmanGetir('tv', tmdbId);
export const getMovieTrailer = (tmdbId: number): Promise<Fragman | null> => fragmanGetir('movie', tmdbId);

export const getPersonPhoto = (profilePath: string | null): string | null => {
  if (!profilePath) return null;
  return `https://image.tmdb.org/t/p/w276_and_h350_face${profilePath}`;
};

export const getEpisodeStill = async (tmdbId: number, season: number, episode: number, dil = dilKodu(i18n.language)): Promise<string | null> => {
  if (!tmdbId || isNaN(tmdbId)) return null;

  const cacheKey = tmdbDilAnahtari('still', dil, tmdbId, season, episode);

  if (memoryCache.has(cacheKey)) {
    return memoryCache.get(cacheKey) || null;
  }

  try {
    const response = await fetchFromTmdb(`/tv/${tmdbId}/season/${season}/episode/${episode}`, {
      language: yerelEtiket(dil)
    });

    const stillPath = response.data.still_path;
    
    if (stillPath) {
      const fullUrl = `https://image.tmdb.org/t/p/w1280${stillPath}`;
      memoryCache.set(cacheKey, fullUrl);
      return fullUrl;
    }

    memoryCache.set(cacheKey, null);
    return null;
  } catch (error) {
    if (kesinYokMu(error)) memoryCache.set(cacheKey, null);
    return null;
  }
};

export const getMovieBackdrop = async (tmdbId: number, dil = dilKodu(i18n.language)): Promise<string | null> => {
  const cacheKey = tmdbDilAnahtari('backdrop', dil, 'movie', tmdbId);

  if (memoryCache.has(cacheKey)) {
    return memoryCache.get(cacheKey) || null;
  }

  try {
    const response = await fetchFromTmdb(`/movie/${tmdbId}`, {
      language: yerelEtiket(dil)
    });

    const backdropPath = response.data.backdrop_path;
    
    if (backdropPath) {
      const fullUrl = `https://image.tmdb.org/t/p/w1280${backdropPath}`;
      memoryCache.set(cacheKey, fullUrl);
      return fullUrl;
    }

    memoryCache.set(cacheKey, null);
    return null;
  } catch (error) {
    if (kesinYokMu(error)) memoryCache.set(cacheKey, null);
    return null;
  }
};

export const getTmdbCastStrict = async (tmdbId: number, type: 'tv' | 'movie', dil = dilKodu(i18n.language)): Promise<any[]> => {
  const cacheKey = tmdbDilAnahtari('cast', dil, type, tmdbId);
  
  if (memoryCache.has(cacheKey)) {
    return memoryCache.get(cacheKey) || [];
  }
  
  try {
    const response = await fetchFromTmdb(`/${type}/${tmdbId}/credits`, {
      language: yerelEtiket(dil)
    });
    
    if (!Array.isArray(response.data?.cast)) throw new Error('TMDB kadrosu okunamadı.');
    const cast = response.data.cast.map((c: any) => ({
      characters: [c.character],
      person: {
        name: c.name,
        ids: { tmdb: c.id },
        images: {
          profiles: [{ file_path: c.profile_path }]
        }
      }
    }));
    
    memoryCache.set(cacheKey, cast);
    return cast;
  } catch (error: any) {
    if (error?.response?.status !== 404) throw error;
    return [];
  }
};

export const getTmdbCast = (tmdbId: number, type: 'tv' | 'movie'): Promise<any[]> =>
  getTmdbCastStrict(tmdbId, type).catch(() => []);

export const getEpisodeTmdbCast = async (tmdbId: number, season: number, episode: number, dil = dilKodu(i18n.language)): Promise<any[]> => {
  if (!tmdbId || isNaN(tmdbId)) return [];
  
  const cacheKey = tmdbDilAnahtari('cast', dil, 'ep', tmdbId, season, episode);
  
  if (memoryCache.has(cacheKey)) {
    return memoryCache.get(cacheKey) || [];
  }
  
  try {
    const response = await fetchFromTmdb(`/tv/${tmdbId}/season/${season}/episode/${episode}/credits`, {
      language: yerelEtiket(dil)
    });
    
    // MediaCast için TMDB kadrosunu Trakt biçimine dönüştür.
    const cast = (response.data.cast || []).concat(response.data.guest_stars || []).map((c: any) => ({
      characters: [c.character],
      person: {
        name: c.name,
        ids: { tmdb: c.id },
        images: {
          profiles: [{ file_path: c.profile_path }]
        }
      }
    }));
    
    // Kadro ve konuk oyunculardaki ortak kişileri birleştir.
    const uniqueCast = Array.from(new Map(cast.map((item: any) => [item.person.ids.tmdb, item])).values());
    
    memoryCache.set(cacheKey, uniqueCast);
    return uniqueCast;
  } catch (error) {
    return [];
  }
};
