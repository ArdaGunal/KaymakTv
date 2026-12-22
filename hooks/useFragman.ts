import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getMovieTrailer, getShowTrailer } from '../services/tmdbApi';
import type { Fragman, FragmanTuru } from '../utils/fragmanSec';

/**
 * Yapımın fragmanı. Uygulama dilini İZLER: TR ↔ EN değişince yeniden seçilir (sayfanın
 * geri kalanı tazelenmez). `deneme` artınca yeniden sorulur («Tekrar Dene»).
 */
export function useFragman(tur: FragmanTuru, tmdbId: string | number | null | undefined, deneme = 0): Fragman | null {
  const { i18n } = useTranslation();
  const dil = i18n.language;
  const kimlik = parseInt(String(tmdbId ?? ''), 10) || null;
  const [sonuc, setSonuc] = useState<{ kimlik: number; fragman: Fragman | null } | null>(null);

  useEffect(() => {
    if (!kimlik) return;
    let acik = true;
    const getir = tur === 'tv' ? getShowTrailer : getMovieTrailer;
    getir(kimlik).then((fragman) => { if (acik) setSonuc({ kimlik, fragman }); }).catch(() => {});
    return () => { acik = false; };
  }, [tur, kimlik, dil, deneme]);

  // Başka yapıma geçildiyse eskisinin fragmanı gösterilmez.
  return sonuc && sonuc.kimlik === kimlik ? sonuc.fragman : null;
}
