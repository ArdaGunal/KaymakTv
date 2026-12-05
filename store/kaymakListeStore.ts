import { create } from 'zustand';
import { onOturumKusagiDegisti, oturumKorumasiniAl, oturumKusagi } from '../services/auth/sessionEpoch';
import type { ListeDetayi, ListeRafi, ListeUyelikleri } from '../services/api/kaymakListeler';

export type SayfaliListeDetayi = ListeDetayi & { sayfaSayisi: number };
export type ListeSorguVerisi = ListeRafi | SayfaliListeDetayi | ListeUyelikleri | { id: string };
type Kayit = { veri?: ListeSorguVerisi; hata?: unknown; yukleniyor?: boolean; revizyon?: number; bayat?: boolean };
type Durum = { kayitlar: Record<string, Kayit>; surum: number };
export const useKaymakListeStore = create<Durum>(() => ({ kayitlar: {}, surum: 0 }));

const istekler = new Map<string, Promise<void>>();
function yaz(anahtar: string, kayit: Kayit) {
  useKaymakListeStore.setState((s) => ({ kayitlar: { ...s.kayitlar, [anahtar]: kayit } }));
}

export function listeSorgula(anahtar: string, oku: (onceki?: ListeSorguVerisi) => Promise<ListeSorguVerisi>, zorla = false): Promise<void> {
  const istekAnahtari = oturumKusagi() + ":" + anahtar;
  const bekleyen = istekler.get(istekAnahtari);
  if (bekleyen) return bekleyen;
  const onceki = useKaymakListeStore.getState().kayitlar[anahtar];
  if (onceki?.veri && !onceki.bayat && !zorla) return Promise.resolve();
  const guncel = oturumKorumasiniAl();
  const istek = Promise.resolve().then(() => {
    guncel.dogrula();
    return oku(onceki?.veri);
  }).then((veri) => {
    if (guncel() && istekler.get(istekAnahtari) === istek) yaz(anahtar, { veri, revizyon: onceki?.revizyon });
  }, (hata) => {
    if (guncel() && istekler.get(istekAnahtari) === istek) yaz(anahtar, { ...onceki, hata, yukleniyor: false });
  }).finally(() => {
    if (istekler.get(istekAnahtari) === istek) istekler.delete(istekAnahtari);
  });
  istekler.set(istekAnahtari, istek);
  yaz(anahtar, { ...onceki, hata: undefined, yukleniyor: true });
  return istek;
}

export function listeKapsaminiGecersizKil(
  sahipId: string | undefined, listeIds: readonly string[], traktListeIds: readonly number[] = [],
) {
  const eskiBaglantilar = new Set(traktListeIds.map(id => 'trakt:' + id));
  const anahtarlar = ['mine', ...listeIds.map(id => 'detail:' + id), ...eskiBaglantilar];
  if (sahipId) anahtarlar.push('user:' + sahipId);
  const kusak = oturumKusagi();
  for (const anahtar of anahtarlar) istekler.delete(kusak + ':' + anahtar);
  useKaymakListeStore.setState((s) => {
    const kayitlar = { ...s.kayitlar };
    for (const anahtar of anahtarlar) {
      const onceki = kayitlar[anahtar];
      if (onceki) kayitlar[anahtar] = {
        veri: eskiBaglantilar.has(anahtar) ? undefined : onceki.veri, bayat: true,
        revizyon: (onceki.revizyon ?? 0) + 1 };
    }
    return { kayitlar };
  });
}

function listeVerisiniTemizle() {
  useKaymakListeStore.setState((s) => ({ kayitlar: {}, surum: s.surum + 1 }));
}
onOturumKusagiDegisti(listeVerisiniTemizle);
