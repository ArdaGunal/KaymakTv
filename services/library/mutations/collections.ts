import { oturumKorumasiniAl } from '../../auth/sessionEpoch';
import { bekleyenTraktiDusur, flushWatchedOutbox } from '../outbox/runtime';
import { queueHidden } from '../hiddenOutbox/runtime';
import { removeFromHistoryTrakt } from '../../traktApi';
import * as libraryApi from '../../api/library';
import { useLibraryStore } from '../../../store/useLibraryStore';
import { logError } from '../../../utils/errorLog';
import { recordMutationResult } from '../../../utils/metrics';
import { heryereYaz } from './yazimKapisi';
import { gecmistenCikar } from './gecmisGeriAl';
import { koleksiyonuDegistir } from './koleksiyonGeriAl';
import { watchlistEklemeKotasiniDogrula } from '../watchlistKotasi';

export const toggleWatchlistStatus = async (id: number, type: 'show' | 'movie', isCurrentlyWatchlisted: boolean, mediaData: any) => {
  const guncel = oturumKorumasiniAl();
  if (!isCurrentlyWatchlisted) watchlistEklemeKotasiniDogrula();
  const degisiklik = koleksiyonuDegistir('watchlist', type, id, isCurrentlyWatchlisted, mediaData);

  try {
    const konum = libraryApi.traktKonumu(id, type);
    await (isCurrentlyWatchlisted ? libraryApi.removeFromWatchlist(konum) : libraryApi.addToWatchlist(konum));
    guncel.dogrula();
    degisiklik.tamamla();
    recordMutationResult('toggleWatchlistStatus', true);
  } catch (err) {
    guncel.dogrula();
    console.error('Toggle watchlist hatası, rollback yapılıyor:', err);
    logError('mutations.collections.toggleWatchlistStatus', err);
    recordMutationResult('toggleWatchlistStatus', false);
    degisiklik.geriAl();
    throw err;
  }
};

export const toggleFavoriteStatus = async (id: number, type: 'show' | 'movie', isCurrentlyFavorited: boolean, mediaData: any) => {
  const guncel = oturumKorumasiniAl();
  const degisiklik = koleksiyonuDegistir('favori', type, id, isCurrentlyFavorited, mediaData);

  try {
    const konum = libraryApi.traktKonumu(id, type);
    await (isCurrentlyFavorited ? libraryApi.removeFromFavorites(konum) : libraryApi.addToFavorites(konum));
    guncel.dogrula();
    degisiklik.tamamla();
    recordMutationResult('toggleFavoriteStatus', true);
  } catch (err) {
    guncel.dogrula();
    console.error('Toggle favorite hatası, rollback yapılıyor:', err);
    logError('mutations.collections.toggleFavoriteStatus', err);
    recordMutationResult('toggleFavoriteStatus', false);
    degisiklik.geriAl();
    throw err;
  }
};

// M447: Bırak/Geri Al izleme geçmişini değiştirmez. Önce disk ACK;
// sonra UI + idempotent hidden API. Ağ hatasında niyet rollback ile kaybolmaz.
export const toggleHiddenFromProgress = async (id: number, type: 'show' | 'movie', isCurrentlyHidden: boolean) => {
  const guncel = oturumKorumasiniAl();
  try {
    await queueHidden({ mediaId: id, mediaType: type, hidden: !isCurrentlyHidden });
    guncel.dogrula();
    // Metrik cihazda kalıcı kabulü ölçer; sunucu teyidi bant/kuyruğa aittir.
    recordMutationResult('toggleHiddenFromProgress', true);
  } catch (err) {
    guncel.dogrula();
    recordMutationResult('toggleHiddenFromProgress', false);
    throw err;
  }
};

export const deleteMediaFromHistory = async (id: number, type: 'show' | 'movie') => {
  const guncel = oturumKorumasiniAl();
  await flushWatchedOutbox();
  guncel.dogrula();

  // "Yaklaşanlar" (calendar) sekmesi, watchedShows/showProgressMap'ten TAMAMEN
  // AYRI kendi kopyasını (calendarShows/calendarSeasonsMap) tutar. O kopya da
  // temizlenmezse kullanıcının geçmişinden sildiği dizi bir sonraki doğal
  // senkrona (10 dk TTL) kadar "Yaklaşanlar"da görünmeye devam ederdi.
  // Dizi HÂLÂ watchlist'teyse (Trakt'ın takvimi watchlist'i de kapsar) calendar
  // kopyası KASITLI OLARAK dokunulmadan bırakılır — o dizi hâlâ meşru bir
  // şekilde takip ediliyor demektir, yalnızca izleme geçmişi silinmiştir.
  const stillWatchlisted = (useLibraryStore.getState().watchlistShows || [])
    .some((p: any) => p.show?.ids?.trakt === id);
  const silme = gecmistenCikar(type, id, !stillWatchlisted);

  try {
    // 🔴 DİZİ ile FİLM AYNI ÇAĞRI DEĞİL. `user_watched` satırları bölüm
    // kimliğinde durduğu için dizi, Worker'ın alt ağaç yolundan gitmek
    // zorunda (`unwatchShow` → `delete_watched_subtree`, migration 038).
    // `unwatchMovie`'yi dizi için çağırmak 200 döner, sıfır satır siler.
    await heryereYaz(
      () => (type === 'show' ? libraryApi.unwatchShow(id) : libraryApi.unwatchMovie(id)),
      async () => {
        await bekleyenTraktiDusur({ mediaType: type, mediaId: id });
        await removeFromHistoryTrakt(id, type);
      },
    );
    guncel.dogrula();
    silme.tamamla();
    recordMutationResult('deleteMediaFromHistory', true);
  } catch (err) {
    guncel.dogrula();
    console.error('Delete from history hatası:', err);
    logError('mutations.collections.deleteMediaFromHistory', err);
    recordMutationResult('deleteMediaFromHistory', false);
    silme.geriAl();
    throw err;
  }
};
