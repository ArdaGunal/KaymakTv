import { create } from 'zustand';
import { onOturumKusagiDegisti, oturumKusagi } from '../../../services/auth/sessionEpoch';
import { izlemeYaziminiDinle } from '../../../services/library/izlemeBildirimi';
import { AkisImleciGecersiz, type AkisDevami, type AkisSayfasi, type AkisSekmesi } from '../services/akisOku';
import { begeniOkumasiniUygula } from '../services/begeniKuyrugu';
import { isMarathonActivity, type FeedActivity, type FeedItem } from '../types';

export type AkisListeAnahtari = AkisSekmesi | `profil:${string}`;
type ListeDurumu = {
  kartlar: FeedItem[];
  devam: AkisDevami | null;
  kaynak: 'yok' | 'disk' | 'ag';
  istek: 'ilk' | 'devam' | null;
  hata: 'ilk' | 'devam' | null;
  gorulenBildirim: number;
  ilkSayfa: FeedItem[] | null;
  yenilemeGerekli?: boolean;
};
export const BOS_AKIS_LISTESI: ListeDurumu = {
  kartlar: [], devam: null, kaynak: 'yok', istek: null, hata: null, gorulenBildirim: 0, ilkSayfa: null,
};
type Listeler = Partial<Record<AkisListeAnahtari, ListeDurumu>>;

interface FeedState {
  listeler: Listeler;
  bildirim: Record<AkisSekmesi, number>;
  degisiklik: number;
  reset: () => void;
  gecersizKil: () => void;
  profiliBayatIsaretle: (sahip: string) => void;
  guncellemeBildir: (sekme: AkisSekmesi) => void;
  patchActivity: (id: string, patch: Partial<FeedActivity>) => void;
  removeActivity: (id: string) => void;
}

const istekler = new Map<AkisListeAnahtari, { sahip?: symbol }>();
const BOS_BILDIRIM = { takip: 0, kesfet: 0 };
let degisiklik = 0;
// AKIS-BALON: liste okuma, silme, geçersiz kılma ya da oturum değişince artar; uçan sessiz bakışın sonucu atılır.
let degisimKusagi = 0;
const ilkOkumaDinleyicileri = new Set<(anahtar: AkisListeAnahtari) => void>();
export const akisDegisimKusagi = () => degisimKusagi;
/** Kullanıcının kendi ilk sayfa okuması başladı (yenileme, ilk açılış): bekleyen bakış işaretini karşılar. */
export function ilkOkumayiDinle(dinleyici: (anahtar: AkisListeAnahtari) => void): () => void {
  ilkOkumaDinleyicileri.add(dinleyici);
  return () => { ilkOkumaDinleyicileri.delete(dinleyici); };
}

export const useFeedStore = create<FeedState>((set, get) => {
  const kartlariGuncelle = (donustur: (kart: FeedItem) => FeedItem | null) => {
    const listeler = Object.fromEntries(Object.entries(get().listeler).flatMap(([anahtar, durum]) => durum ? [[
      anahtar,
      { ...durum, kartlar: durum.kartlar.map(donustur).filter((kart) => kart !== null) },
    ] as const] : []));
    set({ listeler });
  };

  const temizle = () => {
    degisimKusagi++;
    istekler.clear();
    set({ listeler: {}, bildirim: BOS_BILDIRIM, degisiklik: ++degisiklik });
  };

  return {
    listeler: {},
    bildirim: BOS_BILDIRIM,
    degisiklik,
    reset: temizle,
    guncellemeBildir: (sekme) => set(({ bildirim }) => ({ bildirim: { ...bildirim, [sekme]: bildirim[sekme] + 1 } })),
    gecersizKil: () => {
      degisimKusagi++;
      istekler.clear();
      const listeler = Object.fromEntries(Object.entries(get().listeler).flatMap(([anahtar, durum]) =>
        durum ? [[anahtar, { ...durum, ilkSayfa: null, istek: null, hata: null, yenilemeGerekli: true }] as const] : []));
      set({ listeler, degisiklik: ++degisiklik });
    },
    profiliBayatIsaretle: (sahip) => {
      const anahtar = `profil:${sahip}` as const;
      const liste = get().listeler[anahtar];
      if (!liste) return;
      istekler.delete(anahtar);
      listeyiYaz(anahtar, { ...liste, istek: null, hata: null, yenilemeGerekli: true });
    },
    patchActivity: (id, patch) => kartlariGuncelle((a) =>
      a.id === id && !isMarathonActivity(a) ? { ...a, ...patch } : a),
    removeActivity: (id) => {
      degisimKusagi++;
      kartlariGuncelle((a) => a.id === id ? null : a);
    },
  };
});

function listeyiYaz(anahtar: AkisListeAnahtari, durum: ListeDurumu) {
  useFeedStore.setState(({ listeler }) => ({ listeler: { ...listeler, [anahtar]: durum } }));
}

export function akisListesiniOku(anahtar: AkisListeAnahtari) {
  return useFeedStore.getState().listeler[anahtar] ?? BOS_AKIS_LISTESI;
}

/** Liste ağdan okunmuş mu (öne gelişte: ağdansa bakış işareti, değilse bugünkü yenileme). */
export function akisAgdanMi(sekme: AkisSekmesi | null): sekme is AkisSekmesi {
  return !!sekme && akisListesiniOku(sekme).kaynak === 'ag';
}

/**
 * AKIS-BALON: sessiz bakışın «en üstteyken yeni kart yok ama içerik değişti» sonucu. Dönen simge, hata ve
 * istek durumu değişmez; balon sayacı (gorulenBildirim) olduğu gibi kalır. Uçan okuma varsa yazmaz.
 */
export function akisIlkSayfasiniSessizYaz(sekme: AkisSekmesi, sayfa: AkisSayfasi): boolean {
  const durum = akisListesiniOku(sekme);
  if (durum.kaynak !== 'ag' || durum.istek) return false;
  if (sayfa.begeniSurumu !== undefined) begeniOkumasiniUygula(sayfa.begeniSurumu, sayfa.kartlar);
  listeyiYaz(sekme, { ...durum, kartlar: sayfa.kartlar, devam: sayfa.devam, hata: null, ilkSayfa: sayfa.kartlar });
  return true;
}

export function akisIsteginiBirak(anahtar: AkisListeAnahtari, sahip?: symbol) {
  if (istekler.get(anahtar)?.sahip !== sahip) return;
  istekler.delete(anahtar);
  const durum = akisListesiniOku(anahtar);
  if (durum.istek) listeyiYaz(anahtar, { ...durum, istek: null });
}

export async function akisIstegi(
  anahtar: AkisListeAnahtari,
  oku: (devam?: AkisDevami) => Promise<AkisSayfasi>,
  sonraki = false,
  disk?: () => Promise<FeedItem[] | null>,
  sahip?: symbol,
): Promise<AkisSayfasi | null> {
  const eski = akisListesiniOku(anahtar);
  if (sonraki && eski.istek) return null;
  if (sonraki && eski.yenilemeGerekli) return akisIstegi(anahtar, oku, false, undefined, sahip);
  if (sonraki && !eski.devam) return null;
  const istek = sonraki ? 'devam' : 'ilk';
  const kimlik = { sahip };
  const epoch = oturumKusagi();
  const mevcutBildirim = anahtar === 'kesfet' || anahtar === 'takip' ? useFeedStore.getState().bildirim[anahtar] : 0;
  istekler.set(anahtar, kimlik);
  degisimKusagi++;
  if (!sonraki) ilkOkumaDinleyicileri.forEach((d) => d(anahtar));
  const guncel = () => istekler.get(anahtar) === kimlik && epoch === oturumKusagi();
  listeyiYaz(anahtar, { ...eski, istek, hata: null });
  if (disk && eski.kaynak === 'yok') {
    void disk().then((kartlar) => {
      const durum = akisListesiniOku(anahtar);
      if (kartlar?.length && guncel() && durum.kaynak === 'yok') {
        listeyiYaz(anahtar, { ...durum, kartlar, kaynak: 'disk' });
      }
    });
  }
  try {
    const sayfa = await oku(sonraki ? eski.devam! : undefined);
    if (!guncel()) return null;
    if (sayfa.begeniSurumu !== undefined) begeniOkumasiniUygula(sayfa.begeniSurumu, sayfa.kartlar);
    const kartlar = sonraki
      ? [...new Map([...akisListesiniOku(anahtar).kartlar, ...sayfa.kartlar].map((a) => [a.id, a])).values()]
      : sayfa.kartlar;
    listeyiYaz(anahtar, { kartlar, devam: sayfa.devam, kaynak: 'ag', istek: null, hata: null,
      gorulenBildirim: sonraki ? eski.gorulenBildirim : mevcutBildirim,
      ilkSayfa: sonraki ? eski.ilkSayfa : sayfa.kartlar });
    return sayfa;
  } catch (error) {
    if (!guncel()) return null;
    if (sonraki && error instanceof AkisImleciGecersiz) return akisIstegi(anahtar, oku, false, undefined, sahip);
    console.warn('[Akış] Sayfa okunamadı:', error);
    listeyiYaz(anahtar, { ...akisListesiniOku(anahtar), istek: null, hata: istek });
    return null;
  }
}

onOturumKusagiDegisti(() => useFeedStore.getState().reset());
izlemeYaziminiDinle((sahip) => useFeedStore.getState().profiliBayatIsaretle(sahip));
