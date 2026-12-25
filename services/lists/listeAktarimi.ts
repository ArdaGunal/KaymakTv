import AsyncStorage from '@react-native-async-storage/async-storage';
import { oturumDiskIsi, oturumKorumasiniAl } from '../auth/sessionEpoch';
import { LISTE_AKTARIM_ONEKI } from './listeAktarimAnahtari';
import { KaymakListeHatasi, listeAktariminiBaslat, traktListesiniAktar,
  type ListeHataKodu, type TraktListeOzeti, type TraktListeSonucu } from '../api/kaymakListeler';

export type AktarimSatiri = {
  liste: TraktListeOzeti; durum: 'bitti' | 'kararsiz' | 'hata';
  sonuc?: TraktListeSonucu; kod?: ListeHataKodu; sinir?: number;
  /** 429: yeniden denenebileceği an. Diskte kalır; ekran kapanıp açılınca da doğru süre yazılır. */
  bekleme?: number;
};
export type AktarimKaydi = { durum: 'sonra' | 'suruyor' | 'bitti'; satirlar: AktarimSatiri[] };
const anahtar = (sahip: string) => LISTE_AKTARIM_ONEKI + sahip;
const durduran = new Set<ListeHataKodu>(['oturum_gerekli', 'trakt_yetki', 'trakt_gerekli',
  'trakt_hesap_uyusmuyor', 'trakt_limit', 'cok_istek', '55000', 'katalog_gecici', 'sahip_uyusmuyor']);

export async function listeAktarimKaydiniOku(sahip: string): Promise<AktarimKaydi | null> {
  const guncel = oturumKorumasiniAl();
  const ham = await AsyncStorage.getItem(anahtar(sahip));
  guncel.dogrula();
  if (!ham) return null;
  try {
    const veri = JSON.parse(ham) as AktarimKaydi;
    return ['sonra', 'suruyor', 'bitti'].includes(veri?.durum) && Array.isArray(veri.satirlar) ? veri : null;
  } catch { return null; }
}

export function listeAktarimKaydiniYaz(sahip: string, kayit: AktarimKaydi) {
  const guncel = oturumKorumasiniAl();
  return oturumDiskIsi(async () => {
    guncel.dogrula();
    await AsyncStorage.setItem(anahtar(sahip), JSON.stringify(kayit));
  });
}

async function adim(liste: TraktListeOzeti, sahip: string, dogrula: () => void): Promise<AktarimSatiri> {
  for (let deneme = 1; ; deneme++) {
    dogrula();
    try {
      const sonuc = await traktListesiniAktar(liste.traktListId, sahip);
      dogrula();
      return { liste, durum: 'bitti', sonuc };
    } catch (hata) {
      dogrula();
      if (!(hata instanceof KaymakListeHatasi)) throw hata;
      if (hata.code === 'iceal_degisti' && deneme < 3) continue;
      return { liste, durum: hata.code === 'iceal_kararsiz' ? 'kararsiz' : 'hata',
        kod: hata.code, sinir: hata.ayrinti.sinir, ...(hata.bitis && { bekleme: hata.bitis }) };
    }
  }
}

export async function listeAktariminiYurut(sahip: string, degisti: (kayit: AktarimKaydi) => void) {
  const guncel = oturumKorumasiniAl();
  const eski = await listeAktarimKaydiniOku(sahip);
  const oncekiler = new Map(eski?.satirlar.map(s => [s.liste.traktListId, s]));
  const satirlar: AktarimSatiri[] = [];
  const kaydet = async (kayit: AktarimKaydi) => {
    guncel.dogrula();
    await listeAktarimKaydiniYaz(sahip, kayit);
    guncel.dogrula();
    degisti(kayit);
  };
  await kaydet({ durum: 'suruyor', satirlar: [...oncekiler.values()] });
  guncel.dogrula();
  const { listeler } = await listeAktariminiBaslat(sahip);
  for (const liste of listeler) {
    guncel.dogrula();
    const satir: AktarimSatiri = liste.durum === 'tamamlanmis'
      ? { liste, durum: 'bitti', sonuc: oncekiler.get(liste.traktListId)?.sonuc }
      : liste.durum === 'kararsiz' ? { liste, durum: 'kararsiz', kod: 'iceal_kararsiz' }
        : await adim(liste, sahip, guncel.dogrula);
    satirlar.push(satir);
    oncekiler.delete(liste.traktListId);
    await kaydet({ durum: 'suruyor', satirlar: [...satirlar, ...oncekiler.values()] });
    if (satir.kod && durduran.has(satir.kod)) return;
  }
  await kaydet({ durum: 'bitti', satirlar });
}
