import AsyncStorage from '@react-native-async-storage/async-storage';
import { onOturumKusagiDegisti, oturumKorumasiniAl } from '../auth/sessionEpoch';

let sira: Promise<unknown> = Promise.resolve();
let okunabilir = true;

function sirala<T>(is: () => Promise<T>): Promise<T> {
  const sonuc = sira.then(is);
  sira = sonuc.catch(() => {});
  return sonuc;
}

onOturumKusagiDegisti(() => {
  okunabilir = false;
  const guncel = oturumKorumasiniAl();
  void sirala(async () => {
    const anahtarlar = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith('@trakt_lib_'));
    if (anahtarlar.length) await AsyncStorage.multiRemove(anahtarlar);
    if (guncel()) okunabilir = true;
  }).catch((error) => console.warn('[Kütüphane] Önbellek temizlenemedi:', error));
});

export function kutuphaneDiskineYaz(is: () => Promise<void>): Promise<void> {
  const guncel = oturumKorumasiniAl();
  return sirala(async () => { if (guncel()) await is(); });
}

export async function kutuphaneDiskiniOku<T>(is: () => Promise<T>, bos: T): Promise<T> {
  const guncel = oturumKorumasiniAl();
  await sira;
  if (!guncel() || !okunabilir) return bos;
  const sonuc = await is();
  return guncel() ? sonuc : bos;
}
