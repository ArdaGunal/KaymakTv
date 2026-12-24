import { useCallback, useLayoutEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useLibrarySelector } from '../context/LibraryContext';
import {
  eskiListeyiCoz, kullaniciListeleriniOku, listeyiOku, listelerimiOku, misafireAcikListeAnahtariMi, uyelikleriOku,
  type ListeOgeleri, type ListeRafi, type ListeUyelikleri,
} from '../services/api/kaymakListeler';
import { oturumKorumasiniAl } from '../services/auth/sessionEpoch';
import { traktKonumu } from '../services/api/traktKonumu';
import { diziIlerlemesiTamamlandiMi } from '../utils/ilerlemeCubugu';
import { listeKapsaminiGecersizKil, listeSorgula, listeUyelikAnahtari, listeUyelikleriniGecersizKil,
  useKaymakListeStore, type ListeSorguVerisi, type SayfaliListeDetayi } from '../store/kaymakListeStore';

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export const eskiTraktListeIdMi = (id: string) => /^[1-9][0-9]*$/.test(id) && Number.isSafeInteger(Number(id));

function useListeSorgusu<T extends ListeSorguVerisi>(anahtar: string | null, oku: (onceki?: ListeSorguVerisi) => Promise<T>, herAcilista = false) {
  const { accessToken, isGuest, isLoading } = useAuth();
  // MISAFIR-1B I-d: misafire yalnız kapının açtığı anahtarlar (`kaymakListeler.ts` MISAFIRE_ACIK).
  const misafireAcik = !!anahtar && misafireAcikListeAnahtariMi(anahtar);
  const etkin = !!anahtar && !isLoading && (isGuest ? misafireAcik : !!accessToken);
  const kayit = useKaymakListeStore(s => anahtar ? s.kayitlar[anahtar] : undefined);
  const surum = useKaymakListeStore(s => s.surum);
  const sorgula = useCallback((zorla: boolean) => etkin && anahtar
    ? listeSorgula(anahtar, oku, zorla)
    : Promise.resolve(), [etkin, anahtar, oku]);
  useLayoutEffect(() => { void sorgula(herAcilista); }, [sorgula, surum, kayit?.revizyon, herAcilista]);
  return {
    /** Misafir VE bu sorgu ona kapalı: ekran «giriş yap» notunu çizer. */
    etkin, misafir: isGuest && !misafireAcik, veri: etkin ? kayit?.veri as T | undefined : undefined,
    hata: etkin ? kayit?.hata : undefined,
    yukleniyor: isLoading || (etkin && (!kayit || !!kayit.yukleniyor)),
    yenile: () => sorgula(true),
  };
}

export function useKaymakUyelikleri(traktId: number, tip: 'show' | 'movie', acik: boolean, herAcilista = true) {
  const oku = useCallback(() => uyelikleriOku({ trakt: traktKonumu(traktId, tip) }), [traktId, tip]);
  return useListeSorgusu<ListeUyelikleri>(acik && Number.isSafeInteger(traktId) && traktId > 0
    ? listeUyelikAnahtari(tip, traktId) : null, oku, herAcilista);
}

/** undefined: kendi rafı, null: bekleyen/kapalı hedef. */
export function useKaymakListeleri(userId?: string | null, acik = true) {
  const oku = useCallback(() => userId ? kullaniciListeleriniOku(userId) : listelerimiOku(), [userId]);
  const anahtar = !acik || userId === null ? null : userId ? 'user:' + userId : 'mine';
  return useListeSorgusu<ListeRafi>(anahtar, oku);
}

export function useKaymakListe(id: string) {
  const eski = eskiTraktListeIdMi(id);
  const gecerli = eski || uuid.test(id);
  const anahtar = (eski ? 'trakt:' : 'detail:') + id;
  const oku = useCallback(async (onceki?: ListeSorguVerisi) => {
    if (eski) return eskiListeyiCoz(Number(id));
    const guncel = oturumKorumasiniAl();
    const hedef = onceki && 'sayfaSayisi' in onceki ? onceki.sayfaSayisi : 1;
    let detay = { ...await listeyiOku(id), sayfaSayisi: 1 };
    while (detay.sayfaSayisi < hedef && detay.sonraki_imlec != null) {
      guncel.dogrula();
      detay = await listeSonrakiSayfayiOku(id, detay);
    }
    return detay;
  }, [eski, id]);
  const sorgu = useListeSorgusu<SayfaliListeDetayi | { id: string }>(gecerli ? anahtar : null, oku);
  const detay = sorgu.veri && 'liste' in sorgu.veri ? sorgu.veri : undefined;
  const yeniId = sorgu.veri && 'id' in sorgu.veri ? sorgu.veri.id : undefined;
  const devam = async () => {
    if (!sorgu.etkin || !detay || detay.sonraki_imlec == null || sorgu.yukleniyor) return;
    await listeSorgula(anahtar, () => listeSonrakiSayfayiOku(id, detay), true);
  };
  const degisiklikUygulandi = () => listeKapsaminiGecersizKil(detay?.liste.sahip_id, [id]);
  const silmeUygulandi = () => {
    const liste = detay?.liste;
    listeKapsaminiGecersizKil(liste?.sahip_id, [id], liste?.trakt_list_id == null ? [] : [liste.trakt_list_id]);
    listeUyelikleriniGecersizKil(id);
  };
  return { ...sorgu, detay, yeniId, gecerli, devam, degisiklikUygulandi, silmeUygulandi };
}

async function listeSonrakiSayfayiOku(id: string, detay: SayfaliListeDetayi): Promise<SayfaliListeDetayi> {
  const sayfa = await listeyiOku(id, detay.sonraki_imlec ?? undefined);
  const eskiKimlikler = new Set(detay.ogeler.map(x => x.kaymak_id));
  return { ...sayfa, sayfaSayisi: detay.sayfaSayisi + 1,
    ogeler: [...detay.ogeler, ...sayfa.ogeler.filter(x => !eskiKimlikler.has(x.kaymak_id))] };
}

export function useListeIzlemeSuzgeci(ogeler: ListeOgeleri[], izlenmemis: boolean) {
  const showProgressMap = useLibrarySelector(s => s.showProgressMap);
  const watchedMovies = useLibrarySelector(s => s.watchedMovies);
  return izlenmemis ? ogeler.filter(oge => oge.trakt_id == null || !(oge.tip === 'show'
    ? diziIlerlemesiTamamlandiMi(showProgressMap[oge.trakt_id])
    : watchedMovies.some(x => x.movie?.ids?.trakt === oge.trakt_id))) : ogeler;
}
