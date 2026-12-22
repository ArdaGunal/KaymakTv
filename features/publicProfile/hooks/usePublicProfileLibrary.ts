import { useCallback, useEffect, useRef, useState } from 'react';
import { getUserWatchedShows, getUserWatchedMovies } from '../../../services/api/social';
import { onOturumKusagiDegisti, oturumKorumasiniAl, oturumKusagi } from '../../../services/auth/sessionEpoch';
import { tekUcus } from '../../../utils/tekUcus';

// Başkasının izledikleri (Trakt). Profil ve onun «Tümünü Gör» ekranı AYNI
// veriyi ister: kısa ömürlü bellek ikinci ekranı anında açar, aynı anda gelen
// istekler tek uçuşta birleşir. Bellek diske yazılmaz, hesap değişince silinir.
//
// 🔴 `slug` GERÇEK Trakt slug'ı olmalı (rota parametresi DEĞİL, M338). Gizli ve
// kilitli hesapta çağıran `null` verir: hiç istek gitmez, bellek de okunmaz.

type Tur = 'show' | 'movie';
/** `kapali`: Trakt bu kişinin geçmişini göstermiyor (yeniden denemek değiştirmez). */
export type IzlenenHatasi = 'kapali' | 'genel' | null;

interface Parca { sahip: string; veri: any[] | null; hata: IzlenenHatasi }

const TAZELIK_MS = 5 * 60 * 1000;
/** Kayıtlar büyük olabilir (binlerce bölüm): yalnız son bakılan birkaç profil tutulur. */
const EN_COK_KAYIT = 6;
const BOS: any[] = [];

const bellek = new Map<string, { veri: any[]; zaman: number }>();
onOturumKusagiDegisti(() => bellek.clear());

const anahtar = (tur: Tur, slug: string) => `${tur}:${slug}`;

function bellektenOku(tur: Tur, slug: string): Parca | null {
  const kayit = bellek.get(anahtar(tur, slug));
  return kayit && Date.now() - kayit.zaman < TAZELIK_MS ? { sahip: slug, veri: kayit.veri, hata: null } : null;
}

const agdanOku = tekUcus(
  (tur: Tur, slug: string) => `${oturumKusagi()}:${anahtar(tur, slug)}`,
  async (tur: Tur, slug: string): Promise<any[]> => {
    const guncel = oturumKorumasiniAl();
    const veri = await (tur === 'show' ? getUserWatchedShows(slug) : getUserWatchedMovies(slug));
    if (guncel()) {
      bellek.delete(anahtar(tur, slug));
      bellek.set(anahtar(tur, slug), { veri, zaman: Date.now() });
      while (bellek.size > EN_COK_KAYIT) bellek.delete(bellek.keys().next().value as string);
    }
    return veri;
  },
);

const hataTuru = (error: any): Exclude<IzlenenHatasi, null> =>
  [401, 403, 404].includes(error?.response?.status) ? 'kapali' : 'genel';

function useIzlenenParcasi(tur: Tur, slug: string | null) {
  const [durum, setDurum] = useState<Parca | null>(null);
  const etkin = useRef<string | null>(null);

  const oku = useCallback(async (zorla: boolean) => {
    if (!slug) return;
    const hazir = zorla ? null : bellektenOku(tur, slug);
    if (hazir) { setDurum(hazir); return; }
    try {
      const veri = await agdanOku(tur, slug);
      if (etkin.current === slug) setDurum({ sahip: slug, veri, hata: null });
    } catch (error) {
      if (etkin.current !== slug) return;
      console.warn(`[PublicProfileLibrary] ${tur} yüklenemedi:`, error);
      // Tazeleme düşerse ekrandaki liste kalır; ilk okuma düşerse hata görünür.
      setDurum((onceki) => ({ sahip: slug, veri: onceki?.sahip === slug ? onceki.veri : null, hata: hataTuru(error) }));
    }
  }, [tur, slug]);

  useEffect(() => {
    etkin.current = slug;
    void oku(false);
    return () => { etkin.current = null; };
  }, [slug, oku]);

  // Başka profile geçilince önceki kişinin verisi bir kare bile görünmesin.
  const bu = slug ? (durum?.sahip === slug ? durum : bellektenOku(tur, slug)) : null;
  return {
    veri: bu?.veri ?? BOS,
    yukleniyor: !!slug && !bu,
    hata: bu && !bu.veri ? bu.hata : null,
    yenile: useCallback(() => oku(true), [oku]),
  };
}

/** `yalniz`: ekran tek türü gösteriyorsa (masaüstü sekmeleri) öteki tür hiç istenmez. */
export function usePublicProfileLibrary(slug: string | null, yalniz?: Tur) {
  const diziler = useIzlenenParcasi('show', yalniz === 'movie' ? null : slug);
  const filmler = useIzlenenParcasi('movie', yalniz === 'show' ? null : slug);
  const { yenile: dizileriYenile } = diziler;
  const { yenile: filmleriYenile } = filmler;
  return {
    shows: diziler.veri,
    movies: filmler.veri,
    isLoadingShows: diziler.yukleniyor,
    isLoadingMovies: filmler.yukleniyor,
    showsHata: diziler.hata,
    moviesHata: filmler.hata,
    yenile: useCallback(async () => { await Promise.all([dizileriYenile(), filmleriYenile()]); }, [dizileriYenile, filmleriYenile]),
  };
}
