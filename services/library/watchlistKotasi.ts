import { KaymakListeHatasi } from '../api/kaymakListeler';
import { useKaymakListeStore } from '../../store/kaymakListeStore';
import { useLibraryStore } from '../../store/useLibraryStore';

export function izlemeListesiKotasi(toplam: number, sinir?: number) {
  return sinir == null ? null : { toplam, sinir, dolu: toplam >= sinir };
}

export function watchlistEklemeKotasiniDogrula() {
  const raf = useKaymakListeStore.getState().kayitlar.mine?.veri;
  const { watchlistShows, watchlistMovies } = useLibraryStore.getState();
  const kota = izlemeListesiKotasi(watchlistShows.length + watchlistMovies.length,
    raf && 'listeler' in raf && 'limitler' in raf ? raf.limitler?.izleme_listesi : undefined);
  if (kota?.dolu) throw new KaymakListeHatasi('izleme_limit', { toplam: kota.toplam, sinir: kota.sinir });
}
