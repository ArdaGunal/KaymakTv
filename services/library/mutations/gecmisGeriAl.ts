import { onOturumKusagiDegisti } from '../../auth/sessionEpoch';
import { useLibraryStore } from '../../../store/useLibraryStore';
import {
  CACHE_KEYS,
  persistShowProgressMap,
  safeStorageSet,
  setCalendarSeasonsMap,
  setCalendarShows,
  setShowProgressMap,
  setWatchedMovies,
  setWatchedShows,
} from '../utils';
import { yerineKoy } from './koleksiyonGeriAl';

// «Geçmişten Sil» düşünce yalnız O yapımın bu işlemle çıkarılan kayıtları geri konur.
// Eskiden beş dilimin eski fotoğrafı geri yazılıyordu: silme sürerken silinen, izlenen ya da
// eşitlemeyle gelen başka yapımlar da eski hâline dönüyordu.
type Tur = 'show' | 'movie';
type Dilim = {
  /** Yapımı dilimden çıkarır; geri koymaya yetecek parçayı döndürür (yoksa `null`). */
  cikar: (id: number) => any;
  /** Yapım o an dilimde yoksa parçayı o anki değerin üstüne koyar. */
  geriKoy: (id: number, parca: any) => void;
};

function listeDilimi(alan: 'watchedShows' | 'watchedMovies' | 'calendarShows', tur: Tur, ayarla: (liste: any[]) => void): Dilim {
  const oku = (): any[] => useLibraryStore.getState()[alan] || [];
  // Diske mağazanın KABUL ETTİĞİ değer yazılır: mağaza bekleyen izlemeleri listeye yansıtır.
  const yaz = (liste: any[]) => {
    ayarla(liste);
    void safeStorageSet(CACHE_KEYS[alan], JSON.stringify(oku()));
  };
  const kimlik = (p: any) => p?.[tur]?.ids?.trakt;
  // Takvimde bir dizinin her bölümü ayrı satırdır; komşu, bölümüyle birlikte tanınır.
  const satir = (p: any) => `${kimlik(p)}:${p?.episode?.season ?? ''}:${p?.episode?.number ?? ''}`;
  return {
    cikar: (id) => {
      const liste = oku();
      const parca = liste.flatMap((kayit, sira) =>
        kimlik(kayit) === id ? [{ kayit, sonrakiler: liste.slice(sira + 1).map(satir) }] : []);
      yaz(liste.filter((p) => kimlik(p) !== id));
      return parca.length ? parca : null;
    },
    geriKoy: (id, parca) => {
      const simdi = oku();
      if (simdi.some((p) => kimlik(p) === id)) return;
      yaz(parca.reduce((liste: any[], durum: any) => yerineKoy(liste, durum, satir), simdi));
    },
  };
}

function haritaDilimi(
  alan: 'showProgressMap' | 'calendarSeasonsMap',
  ayarla: (harita: Record<string, any>) => void,
  kaydet: (harita: Record<string, any>) => void,
): Dilim {
  const oku = (): Record<string, any> => useLibraryStore.getState()[alan] || {};
  const yaz = (harita: Record<string, any>) => {
    ayarla(harita);
    kaydet(oku());
  };
  return {
    cikar: (id) => {
      const { [id]: deger, ...kalan } = oku();
      if (!deger) return null;
      yaz(kalan);
      return deger;
    },
    geriKoy: (id, deger) => {
      if (!oku()[id]) yaz({ ...oku(), [id]: deger });
    },
  };
}

const FILM = [listeDilimi('watchedMovies', 'movie', setWatchedMovies)];
const DIZI = [
  listeDilimi('watchedShows', 'show', setWatchedShows),
  haritaDilimi('showProgressMap', setShowProgressMap, persistShowProgressMap),
];
const TAKVIM = [
  listeDilimi('calendarShows', 'show', setCalendarShows),
  haritaDilimi('calendarSeasonsMap', setCalendarSeasonsMap, (harita) => {
    void safeStorageSet(CACHE_KEYS.calendarSeasonsMap, JSON.stringify(harita));
  }),
];

/** Bir silmenin çıkardıkları. Aynı yapımın süren silmeleri basılma sırasıyla tutulur. */
type Silme = Map<Dilim, any>;
const surenler = new Map<string, Silme[]>();
onOturumKusagiDegisti(() => surenler.clear());

/** İyimser siler; dönen iki uçtan biri isteğin sonucuna göre bir kez çağrılır. */
export function gecmistenCikar(tur: Tur, id: number, takvimden: boolean) {
  const dilimler = tur === 'movie' ? FILM : takvimden ? [...DIZI, ...TAKVIM] : DIZI;
  const silme: Silme = new Map();
  for (const dilim of dilimler) {
    const parca = dilim.cikar(id);
    if (parca) silme.set(dilim, parca);
  }
  const anahtar = `${tur}:${id}`;
  const silmeler = surenler.get(anahtar) ?? [];
  surenler.set(anahtar, silmeler);
  silmeler.push(silme);
  const kapat = (sira: number, adet: number) => {
    silmeler.splice(sira, adet);
    if (!silmeler.length && surenler.get(anahtar) === silmeler) surenler.delete(anahtar);
  };

  return {
    /** Başarı: bu silme ve ondan önce basılanlar kapandı; öncekilerin geç hatası bir şey geri koymaz. */
    tamamla: () => {
      const sira = silmeler.indexOf(silme);
      if (sira >= 0) kapat(0, sira + 1);
    },
    geriAl: () => {
      const sira = silmeler.indexOf(silme);
      if (sira < 0) return;
      const sonraki = silmeler[sira + 1];
      kapat(sira, 1);
      for (const [dilim, parca] of silme) {
        // Daha yeni bir silme sürüyor: yapım silinmiş görünmeye devam eder, o da düşerse geri konur.
        if (!sonraki) dilim.geriKoy(id, parca);
        else if (!sonraki.has(dilim)) sonraki.set(dilim, parca);
      }
    },
  };
}
