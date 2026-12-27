import { oturumKorumasiniAl } from '../../auth/sessionEpoch';
import { silmeIslemi, type Silme, watchedOutboxOwner, watchedOutboxOwnerFromDisk } from '../outbox/runtime';
import { queueHidden } from '../hiddenOutbox/runtime';
import { removeFromHistoryTrakt } from '../../traktApi';
import * as libraryApi from '../../api/library';
import { useLibraryStore } from '../../../store/useLibraryStore';
import { logError, logWarning } from '../../../utils/errorLog';
import { filmIzlemeSayisi, izlemeKaldiMi } from '../../../utils/izlemeSayisi';
import { recordMutationResult } from '../../../utils/metrics';
import { heryereYaz } from './yazimKapisi';
import { gecmistenCikar } from './gecmisGeriAl';
import { koleksiyonuDegistir } from './koleksiyonGeriAl';
import { watchlistEklemeKotasiniDogrula } from '../watchlistKotasi';
import { mediaFor, takipteMi } from '../mediaMeta';
import { bekleyenIsaretiBekle, isaretDegisimi, takipAnahtari, takipDegisimi, takipElleDegisti, takipNotunuYaz, takipNotuVarMi, type TakipTuru } from '../takipNotu';

function elleTakipNotunuSil(id: number, tur: TakipTuru) {
  const guncel = oturumKorumasiniAl();
  const anahtar = takipAnahtari(tur, id);
  takipElleDegisti(anahtar);
  const sil = async () => {
    const sahip = watchedOutboxOwner() ?? await watchedOutboxOwnerFromDisk();
    if (sahip && guncel()) await takipNotunuYaz(sahip, anahtar, false);
  };
  void sil().catch(() => {
    if (guncel()) logWarning('takipNotu.sil', new Error('Takip notu silinemedi.'));
  });
}

export const toggleWatchlistStatus = async (
  id: number, type: TakipTuru, isCurrentlyWatchlisted: boolean, mediaData: any, otomatik = false,
) => {
  const guncel = oturumKorumasiniAl();
  if (!isCurrentlyWatchlisted) watchlistEklemeKotasiniDogrula();
  if (!otomatik) elleTakipNotunuSil(id, type);
  const degisiklik = koleksiyonuDegistir('watchlist', type, id, isCurrentlyWatchlisted, mediaData);

  try {
    const konum = libraryApi.traktKonumu(id, type);
    await (isCurrentlyWatchlisted ? libraryApi.removeFromWatchlist(konum) : libraryApi.addToWatchlist(konum));
    guncel.dogrula();
    degisiklik.tamamla();
    recordMutationResult('toggleWatchlistStatus', true);
  } catch (err) {
    guncel.dogrula();
    if (!otomatik) {
      console.error('Toggle watchlist hatası, rollback yapılıyor:', err);
      logError('mutations.collections.toggleWatchlistStatus', err);
      recordMutationResult('toggleWatchlistStatus', false);
    }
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
    if (!isCurrentlyHidden) elleTakipNotunuSil(id, type);
    // Metrik cihazda kalıcı kabulü ölçer; sunucu teyidi bant/kuyruğa aittir.
    recordMutationResult('toggleHiddenFromProgress', true);
  } catch (err) {
    guncel.dogrula();
    recordMutationResult('toggleHiddenFromProgress', false);
    throw err;
  }
};

export function takibiGeriGetir(
  id: number, tur: TakipTuru, media: ReturnType<typeof mediaFor>, oncekiIsaret: symbol | undefined, tumGecmis = false,
) {
  const guncel = oturumKorumasiniAl();
  const anahtar = takipAnahtari(tur, id);
  const elleDegisim = takipDegisimi(anahtar);
  const takipAyni = () => takipDegisimi(anahtar) === elleDegisim;
  const yeniIsaretVar = () => isaretDegisimi(anahtar) !== oncekiIsaret;
  const geriGetir = async () => {
    const sahip = watchedOutboxOwner();
    if (!sahip || !await takipNotuVarMi(sahip, anahtar) || !guncel()) return;
    await bekleyenIsaretiBekle(anahtar);
    if (!guncel() || !takipAyni() || yeniIsaretVar()) return;
    const durum = useLibraryStore.getState();
    const gizli = tur === 'show' ? durum.hiddenShowIds : durum.hiddenMovieIds;
    if (gizli.includes(id) || takipteMi(id, tur)) return;
    const ilerleme = durum.showProgressMap[id];
    if (!tumGecmis && (ilerleme?.catalogIncomplete ||
        !ilerleme?.seasons?.some((s: any) => s?.episodes?.length) || izlemeKaldiMi(ilerleme))) return;

    await toggleWatchlistStatus(id, tur, false, media, true);
    if (!guncel()) return;
    await bekleyenIsaretiBekle(anahtar);
    if (!guncel() || !takipAyni()) return;
    const sonIsaret = isaretDegisimi(anahtar);
    const sonraki = useLibraryStore.getState();
    const izlenmis = tur === 'movie' ? filmIzlemeSayisi(sonraki.watchedMovies, id) > 0
      : izlemeKaldiMi(sonraki.showProgressMap[id]) || sonraki.watchedShows.some((kayit) => kayit?.show?.ids?.trakt === id);
    if (yeniIsaretVar() && izlenmis) {
      // «Geri Al» yeniden işaretlediyse geç gelen takip eklemesini de kaldır.
      await libraryApi.removeFromWatchlist(libraryApi.traktKonumu(id, tur));
      if (guncel() && takipAyni() && takipteMi(id, tur)) koleksiyonuDegistir('watchlist', tur, id, true, media).tamamla();
      return;
    }
    await takipNotunuYaz(sahip, anahtar, false, () => takipAyni() && isaretDegisimi(anahtar) === sonIsaret);
  };
  void geriGetir().catch(() => {
    if (guncel()) logWarning('takipNotu.geriGetir', new Error('Takip geri getirilemedi.'));
  });
}

export const deleteMediaFromHistory = async (id: number, type: 'show' | 'movie') => {
  const media = mediaFor(id, type);
  const oncekiIsaret = isaretDegisimi(takipAnahtari(type, id));
  return silmeIslemi({ mediaType: type, mediaId: id }, (silme) => gecmistenSil(silme, id, type, media, oncekiIsaret));
};

async function gecmistenSil(
  silme: Silme, id: number, type: 'show' | 'movie', media: ReturnType<typeof mediaFor>, oncekiIsaret: symbol | undefined,
) {
  const guncel = oturumKorumasiniAl();

  // "Yaklaşanlar" (calendar) sekmesi, watchedShows/showProgressMap'ten TAMAMEN
  // AYRI kendi kopyasını (calendarShows/calendarSeasonsMap) tutar. O kopya da
  // temizlenmezse kullanıcının geçmişinden sildiği dizi bir sonraki doğal
  // senkrona (10 dk TTL) kadar "Yaklaşanlar"da görünmeye devam ederdi.
  // Dizi HÂLÂ watchlist'teyse (Trakt'ın takvimi watchlist'i de kapsar) calendar
  // kopyası KASITLI OLARAK dokunulmadan bırakılır — o dizi hâlâ meşru bir
  // şekilde takip ediliyor demektir, yalnızca izleme geçmişi silinmiştir.
  const stillWatchlisted = (useLibraryStore.getState().watchlistShows || [])
    .some((p: any) => p.show?.ids?.trakt === id);
  const yerel = gecmistenCikar(type, id, !stillWatchlisted);
  let traktSilindi = true;

  try {
    // 🔴 DİZİ ile FİLM AYNI ÇAĞRI DEĞİL. `user_watched` satırları bölüm
    // kimliğinde durduğu için dizi, Worker'ın alt ağaç yolundan gitmek
    // zorunda (`unwatchShow` → `delete_watched_subtree`, migration 038).
    // `unwatchMovie`'yi dizi için çağırmak 200 döner, sıfır satır siler.
    await heryereYaz(
      () => (type === 'show' ? libraryApi.unwatchShow(id, silme.sahip) : libraryApi.unwatchMovie(id, silme.sahip)),
      async () => {
        traktSilindi = false;
        await silme.traktanSil((kimlik) => removeFromHistoryTrakt(id, type, kimlik));
        traktSilindi = true;
      },
    );
    guncel.dogrula();
    void silme.dusur(); // Google oturumunda da: Trakt'lı oturumdan kalan iş olabilir
    yerel.tamamla();
    recordMutationResult('deleteMediaFromHistory', true);
    if (traktSilindi) takibiGeriGetir(id, type, media, oncekiIsaret, true);
  } catch (err) {
    guncel.dogrula();
    console.error('Delete from history hatası:', err);
    logError('mutations.collections.deleteMediaFromHistory', err);
    recordMutationResult('deleteMediaFromHistory', false);
    yerel.geriAl();
    throw err;
  }
}
