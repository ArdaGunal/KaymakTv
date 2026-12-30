import { useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { useLibraryActions } from '../context/LibraryContext';
import { oturumKorumasiniAl } from '../services/auth/sessionEpoch';
import { eylemHatasiniBildir } from '../utils/eylemHatasi';
import { useMisafirGirisIste } from './useMisafirGirisIste';

interface Hedef {
  media: any;
  type: 'show' | 'movie';
  isWatchlisted: boolean;
  isWatched: boolean;
}

/**
 * Keşfet web kartının + düğmesi: misafire girişi sorar, çift basışı yutar, hatayı söyler (M419).
 * İzlenmiş yapım bu düğmeyle listeden çıkarılamaz.
 */
export function useListeyeEkle({ media, type, isWatchlisted, isWatched }: Hedef) {
  const { isGuest } = useAuth();
  const { toggleWatchlistStatus } = useLibraryActions();
  const girisIste = useMisafirGirisIste();
  const busyRef = useRef(false);
  return async () => {
    if (isGuest) return girisIste();
    const traktId = media?.ids?.trakt;
    if (!traktId || isWatched || busyRef.current) return;
    busyRef.current = true;
    const guncel = oturumKorumasiniAl();
    try {
      await toggleWatchlistStatus(traktId, type, isWatchlisted, media);
    } catch (error) {
      if (guncel()) eylemHatasiniBildir(error);
    } finally {
      busyRef.current = false;
    }
  };
}
