import { useLibrarySelector } from '../context/LibraryContext';
import { izlemeListesiKotasi } from '../services/library/watchlistKotasi';
import { useKaymakListeleri } from './useKaymakListeleri';

export function useWatchlistKotasi() {
  const toplam = useLibrarySelector(s => s.watchlistShows.length + s.watchlistMovies.length);
  const { veri } = useKaymakListeleri();
  return izlemeListesiKotasi(toplam, veri?.limitler?.izleme_listesi);
}
