import AsyncStorage from '@react-native-async-storage/async-storage';
import { onOturumKusagiDegisti, oturumKusagi } from '../../../services/auth/sessionEpoch';
import { begenileriOku } from '../services/begeniKuyrugu';
import type { AkisSekmesi } from '../services/akisOku';
import type { FeedItem } from '../types';

const ANAHTAR = 'akis.ilkSayfa.v2';
const AZAMI_YAS = 24 * 60 * 60 * 1000;
const anahtar = (sekme: AkisSekmesi) => `${ANAHTAR}.${sekme}`;
let kuyruk: Promise<void> = Promise.resolve();

function sirala(islem: () => Promise<void>) {
  kuyruk = kuyruk.then(islem).catch((hata) => console.warn('[Akış] Disk önbelleği:', hata));
  return kuyruk;
}

export function akisDiskiniTemizle() {
  return sirala(() => AsyncStorage.multiRemove([anahtar('takip'), anahtar('kesfet'), 'akis.ilkSayfa.v1']));
}

onOturumKusagiDegisti(() => { void akisDiskiniTemizle(); });

export function akisiDiskeYaz(sekme: AkisSekmesi, sahip: string, kartlar: FeedItem[], epoch: number) {
  if (!sahip || kartlar.some((a) => a.kartTuru !== 'maraton' && typeof a.isLikedByMe !== 'boolean')) return;
  return sirala(async () => {
    if (epoch !== oturumKusagi()) return;
    const begeniler = begenileriOku();
    const diskKartlari = kartlar.flatMap((kart) => {
      if (kart.kartTuru !== 'gonderi') return [kart];
      const begeni = begeniler.get(`activity:${kart.id}`);
      if (!begeni || begeni.bekliyor) return [kart];
      if (begeni.sayac === null) return [];
      return [{ ...kart, isLikedByMe: begeni.begendim, likeCount: begeni.sayac }];
    });
    await AsyncStorage.setItem(anahtar(sekme), JSON.stringify({ sahip, kartlar: diskKartlari, an: Date.now() }));
  });
}

export async function akisiDisktenOku(sekme: AkisSekmesi, sahip: string): Promise<FeedItem[] | null> {
  const epoch = oturumKusagi();
  try {
    await kuyruk;
    if (!sahip || epoch !== oturumKusagi()) return null;
    const ham = await AsyncStorage.getItem(anahtar(sekme));
    if (!ham || epoch !== oturumKusagi()) return null;
    const kopya = JSON.parse(ham);
    if (kopya.sahip !== sahip || Date.now() - kopya.an >= AZAMI_YAS || !Array.isArray(kopya.kartlar)) return null;
    return kopya.kartlar.every((a: FeedItem) => a?.id && a.user?.id &&
      (a.kartTuru === 'maraton' || ((a.kartTuru === 'gonderi' || a.kartTuru === 'sistem') &&
        typeof a.isLikedByMe === 'boolean'))) ? kopya.kartlar : null;
  } catch (hata) {
    console.warn('[Akış] Disk kopyası okunamadı:', hata);
    return null;
  }
}
