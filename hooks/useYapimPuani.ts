import { useLibrarySelector } from '../context/LibraryContext';
import type { PuanHedefi } from '../services/library/mutations/puanYazimi';
import { usePuanYaz } from './usePuanYaz';

/** Yapımın kütüphanedeki canlı puanı ve ortak yazım yolu. Hedef bilinmiyorsa `undefined`: puan alanı çizilmez. */
export function useYapimPuani(hedef: PuanHedefi | null) {
  const yaz = usePuanYaz();
  const deger = useLibrarySelector((s) => {
    if (!hedef) return null;
    const liste: any[] = (hedef.tur === 'show' ? s.userRatingsShows : hedef.tur === 'movie' ? s.userRatingsMovies : s.userRatingsEpisodes) ?? [];
    return (liste.find((r) => r?.[hedef.tur]?.ids?.trakt === hedef.id)?.rating as number | undefined) ?? null;
  });
  if (!hedef) return undefined;
  return { deger, ver: (puan: number) => yaz(hedef, puan), kaldir: () => yaz(hedef, null) };
}
