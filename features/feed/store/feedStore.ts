import { create } from 'zustand';
import { onOturumKusagiDegisti, oturumKusagi } from '../../../services/auth/sessionEpoch';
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
  activities: FeedActivity[];
  bildirim: number;
  degisiklik: number;
  reset: () => void;
  gecersizKil: () => void;
  guncellemeBildir: () => void;
  gorunurlukDegisti: () => void;
  patchActivity: (id: string, patch: Partial<FeedActivity>) => void;
  removeActivity: (id: string) => void;
}

const istekler = new Map<AkisListeAnahtari, { sahip?: symbol }>();
let bildirim = 0;
let degisiklik = 0;

export const useFeedStore = create<FeedState>((set, get) => {
  const kartlariGuncelle = (donustur: (kart: FeedItem) => FeedItem | null) => {
    const listeler = Object.fromEntries(Object.entries(get().listeler).flatMap(([anahtar, durum]) => durum ? [[
      anahtar,
      { ...durum, kartlar: durum.kartlar.map(donustur).filter((kart) => kart !== null) },
    ] as const] : []));
    listeleriYaz(listeler);
  };

  const temizle = () => {
    istekler.clear();
    set({ listeler: {}, activities: [], bildirim, degisiklik: ++degisiklik });
  };

  return {
    listeler: {},
    activities: [],
    bildirim,
    degisiklik,
    reset: temizle,
    gecersizKil: temizle,
    guncellemeBildir: () => set({ bildirim: ++bildirim }),
    gorunurlukDegisti: () => {
      istekler.clear();
      const listeler = Object.fromEntries(Object.entries(get().listeler).flatMap(([anahtar, durum]) =>
        durum ? [[anahtar, { ...durum, ilkSayfa: null, istek: null, hata: null, yenilemeGerekli: true }] as const] : []));
      set({ listeler, bildirim: ++bildirim });
    },
    patchActivity: (id, patch) => kartlariGuncelle((a) =>
      a.id === id && !isMarathonActivity(a) ? { ...a, ...patch } : a),
    removeActivity: (id) => kartlariGuncelle((a) => a.id === id ? null : a),
  };
});

function listeleriYaz(listeler: Listeler) {
  const kartlar = Object.values(listeler).flatMap((durum) => durum?.kartlar ?? []);
  const activities = [...new Map(kartlar.filter((a): a is FeedActivity => !isMarathonActivity(a))
    .map((a) => [a.id, a])).values()];
  useFeedStore.setState({ listeler, activities });
}

function listeyiYaz(anahtar: AkisListeAnahtari, durum: ListeDurumu) {
  listeleriYaz({ ...useFeedStore.getState().listeler, [anahtar]: durum });
}

export function akisListesiniOku(anahtar: AkisListeAnahtari) {
  return useFeedStore.getState().listeler[anahtar] ?? BOS_AKIS_LISTESI;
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
  const mevcutBildirim = bildirim;
  istekler.set(anahtar, kimlik);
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
