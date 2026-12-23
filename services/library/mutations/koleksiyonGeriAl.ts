import { onOturumKusagiDegisti } from '../../auth/sessionEpoch';
import { useLibraryStore } from '../../../store/useLibraryStore';
import {
  CACHE_KEYS,
  safeStorageSet,
  setFavMovies,
  setFavShows,
  setWatchlistMovies,
  setWatchlistShows,
} from '../utils';

// Takip/favori yazması düşünce YALNIZ o yapım geri alınır. Eskiden bütün listenin
// eski fotoğrafı geri yazılıyordu: A'nın isteği sürerken eklenen B, A düşünce
// ekrandan ve diskten siliniyordu.
type Tur = 'show' | 'movie';
type Aile = 'watchlist' | 'favori';
/** Yapımın listedeki hâli; `sonrakiler` geri konurken yerini bulmak içindir. `null`: listede yok. */
type Durum = { kayit: any; sonrakiler: number[] } | null;
/** Bir isteğin, başarılı olursa bırakacağı durum. */
type Islem = { sonuc: Durum };
/** Bir yapımın süren istekleri (basılma sırasıyla) ve sunucuda geçerli sayılan son durumu. */
type Zincir = { taban: Durum; islemler: Islem[] };

const LISTELER = {
  watchlist: {
    show: { alan: 'watchlistShows', anahtar: CACHE_KEYS.watchlistShows, ayarla: setWatchlistShows },
    movie: { alan: 'watchlistMovies', anahtar: CACHE_KEYS.watchlistMovies, ayarla: setWatchlistMovies },
  },
  favori: {
    show: { alan: 'favShows', anahtar: CACHE_KEYS.favShows, ayarla: setFavShows },
    movie: { alan: 'favMovies', anahtar: CACHE_KEYS.favMovies, ayarla: setFavMovies },
  },
} as const;

const zincirler = new Map<string, Zincir>();
onOturumKusagiDegisti(() => zincirler.clear());

// Sunucudan gelen kopya ayrı nesnedir ve ayrı damga taşır: bizim eklediğimiz sayılmaz.
const ayniKayit = (a: any, b: any) => a === b || (!!a?.listed_at && a.listed_at === b?.listed_at);
const ayniDurum = (a: Durum, b: Durum) => (a && b ? ayniKayit(a.kayit, b.kayit) : a === b);

const durumuOku = (liste: any[], tur: Tur, id: number): Durum => {
  const sira = liste.findIndex((p) => p?.[tur]?.ids?.trakt === id);
  if (sira < 0) return null;
  return { kayit: liste[sira], sonrakiler: liste.slice(sira + 1).map((p) => p?.[tur]?.ids?.trakt) };
};

/** Eskiden ardında duran ve hâlâ listede olan ilk kaydın önüne; hiçbiri kalmadıysa sona. */
export const yerineKoy = <K,>(liste: any[], durum: { kayit: any; sonrakiler: K[] }, kimlik: (p: any) => K) => {
  const yerler = new Map(liste.map((p, sira) => [kimlik(p), sira]));
  const komsu = durum.sonrakiler.find((k) => yerler.has(k));
  const sira = komsu === undefined ? liste.length : yerler.get(komsu)!;
  return [...liste.slice(0, sira), durum.kayit, ...liste.slice(sira)];
};

/** İyimser değişikliği uygular; dönen iki uçtan biri isteğin sonucuna göre bir kez çağrılır. */
export function koleksiyonuDegistir(aile: Aile, tur: Tur, id: number, cikar: boolean, media: any) {
  const { alan, anahtar, ayarla } = LISTELER[aile][tur];
  const oku = (): any[] => useLibraryStore.getState()[alan] || [];
  // Diske mağazanın KABUL ETTİĞİ liste yazılır: mağaza, bekleyen izlemeleri listeden süzer.
  const yaz = (liste: any[]) => {
    ayarla(liste);
    void safeStorageSet(anahtar, JSON.stringify(oku()));
  };

  const once = oku();
  const onceki = durumuOku(once, tur, id);
  const zincirAnahtari = `${aile}:${tur}:${id}`;
  let zincir = zincirler.get(zincirAnahtari);
  // Yapımı biz değil başkası değiştirdiyse (tam eşitleme, izleme) eski zincirin tabanı bayattır.
  if (!zincir || !ayniDurum((zincir.islemler.at(-1) ?? { sonuc: zincir.taban }).sonuc, onceki)) {
    zincir = { taban: onceki, islemler: [] };
    zincirler.set(zincirAnahtari, zincir);
  }

  if (cikar) yaz(once.filter((p) => p?.[tur]?.ids?.trakt !== id));
  // Zaten listedeyse ikinci kopya eklenmez.
  else if (!onceki) yaz([{ listed_at: new Date().toISOString(), [tur]: media }, ...once]);

  const islem: Islem = { sonuc: cikar ? null : durumuOku(oku(), tur, id) };
  const benimZincirim = zincir;
  benimZincirim.islemler.push(islem);
  const zinciriBirak = () => {
    if (!benimZincirim.islemler.length && zincirler.get(zincirAnahtari) === benimZincirim) {
      zincirler.delete(zincirAnahtari);
    }
  };

  return {
    /** Başarı: bu istek ve ondan önce basılanlar kapandı; öncekilerin geç hatası artık bir şey yapmaz. */
    tamamla: () => {
      const sira = benimZincirim.islemler.indexOf(islem);
      if (sira < 0) return;
      benimZincirim.taban = islem.sonuc;
      benimZincirim.islemler.splice(0, sira + 1);
      zinciriBirak();
    },
    /** Hata: yalnız ekranda görünen (en son) istek düştüyse, bu yapım bir önceki geçerli duruma döner. */
    geriAl: () => {
      const sira = benimZincirim.islemler.indexOf(islem);
      if (sira < 0) return;
      const enSon = sira === benimZincirim.islemler.length - 1;
      benimZincirim.islemler.splice(sira, 1);
      const hedef = (benimZincirim.islemler.at(-1) ?? { sonuc: benimZincirim.taban }).sonuc;
      const guncelZincir = zincirler.get(zincirAnahtari) === benimZincirim;
      zinciriBirak();
      if (!enSon || !guncelZincir || ayniDurum(hedef, islem.sonuc)) return;

      const simdi = oku();
      let liste = simdi;
      if (islem.sonuc) {
        const eklenen = islem.sonuc.kayit;
        liste = liste.filter((p) => p?.[tur]?.ids?.trakt !== id || !ayniKayit(p, eklenen));
      }
      if (hedef && !durumuOku(liste, tur, id)) liste = yerineKoy(liste, hedef, (p) => p?.[tur]?.ids?.trakt);
      if (liste.length !== simdi.length || liste.some((p, i) => p !== simdi[i])) yaz(liste);
    },
  };
}
