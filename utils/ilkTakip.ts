import { oturumKorumasiniAl } from '../services/auth/sessionEpoch';
import { useAktarimStore } from '../store/aktarimStore';
import { useIlkTakipStore, type TakipTuru } from '../store/ilkTakipStore';
import { useLibraryStore, type LibraryState } from '../store/useLibraryStore';

const DILIMLER = [
  'watchedShows', 'watchedMovies', 'watchlistShows', 'watchlistMovies', 'favShows', 'favMovies',
  'userRatingsShows', 'userRatingsMovies', 'userRatingsEpisodes', 'hiddenShowIds', 'hiddenMovieIds',
] as const;

/**
 * Hesap GERÇEKTEN boş mu? Ölçü cihaz değil hesaptır: silip yükleyen, yeni telefona geçen ya da web'de eklemiş
 * kişinin kütüphanesi doludur, not görmez. Sunucu turu bitmeden, düştüğünde ya da Trakt aktarımı tamamlanmadan
 * boş görünen kütüphane kanıt sayılmaz.
 */
export function hesapBosMu(kutuphane: LibraryState, aktarimFazi: string): boolean {
  return kutuphane.ilkTurBitti && !kutuphane.hasSyncError
    && ['bos', 'tamam', 'bitti'].includes(aktarimFazi)
    && DILIMLER.every((d) => kutuphane[d].length === 0);
}

/** Takip düğmelerinin ortak sarmalı: hesabın ilk takibi başarıyla yazılırsa bir kez kısa not gösterir. */
export async function ilkTakipNotuyla<T>(tur: TakipTuru, ekleniyor: boolean, islem: () => Promise<T>): Promise<T> {
  // Ölçüm işlemden ÖNCE: takip mağazaya iyimser yazılır.
  const ilk = ekleniyor && hesapBosMu(useLibraryStore.getState(), useAktarimStore.getState().faz);
  const guncel = oturumKorumasiniAl();
  const sonuc = await islem();
  if (ilk && guncel()) void useIlkTakipStore.getState().goster(tur);
  return sonuc;
}
