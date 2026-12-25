import AsyncStorage from '@react-native-async-storage/async-storage';
import { onOturumKusagiDegisti, oturumDiskIsi, oturumKorumasiniAl } from '../auth/sessionEpoch';

export const TAKIP_NOTU_ONEKI = '@kaymak_isaret_takip_v1:';
export type TakipTuru = 'show' | 'movie';
type Anahtar = `${TakipTuru}:${number}`;
export const takipAnahtari = (tur: TakipTuru, id: number): Anahtar => `${tur}:${id}`;

const bellek = new Map<string, Set<Anahtar>>();
const elleDegisiklikler = new Map<Anahtar, symbol>();
const isaretlemeler = new Map<Anahtar, symbol>();
const bekleyenIsaretler = new Map<Anahtar, Set<Promise<unknown>>>();
onOturumKusagiDegisti(() => {
  bellek.clear();
  elleDegisiklikler.clear();
  isaretlemeler.clear();
  bekleyenIsaretler.clear();
});

export const takipDegisimi = (anahtar: Anahtar) => elleDegisiklikler.get(anahtar);
export const takipElleDegisti = (anahtar: Anahtar) => elleDegisiklikler.set(anahtar, Symbol());
export const isaretDegisimi = (anahtar: Anahtar) => isaretlemeler.get(anahtar);
export function isaretiIzle<T>(anahtar: Anahtar, is: Promise<T>): Promise<T> {
  const guncel = oturumKorumasiniAl();
  const bekleyen = bekleyenIsaretler.get(anahtar) ?? new Set();
  bekleyenIsaretler.set(anahtar, bekleyen);
  const sonuc = is.then((deger) => {
    if (guncel()) isaretlemeler.set(anahtar, Symbol());
    return deger;
  }).finally(() => {
    bekleyen.delete(sonuc);
    if (!bekleyen.size && bekleyenIsaretler.get(anahtar) === bekleyen) bekleyenIsaretler.delete(anahtar);
  });
  bekleyen.add(sonuc);
  return sonuc;
}
export const bekleyenIsaretiBekle = (anahtar: Anahtar) =>
  Promise.allSettled(bekleyenIsaretler.get(anahtar) ?? []);

function diskNotlariniCoz(ham: string | null): Set<Anahtar> {
  try {
    const veri = ham && JSON.parse(ham);
    if (veri?.surum === 1 && Array.isArray(veri.notlar) && veri.notlar.every(
      (not: unknown) => typeof not === 'string' && /^(show|movie):[1-9]\d*$/.test(not),
    )) return new Set(veri.notlar);
  } catch {
    // Bozuk kayıt, boş küme sayılır.
  }
  return new Set();
}

// Oturum disk sırası hem notların okuma/değiştirme/yazma kilidi hem de çıkış temizliğinin sırası.
function notIslemi(sahip: string, anahtar: Anahtar, yaz?: boolean, izin = () => true): Promise<boolean> {
  const guncel = oturumKorumasiniAl();
  const diskAnahtari = TAKIP_NOTU_ONEKI + sahip.toLowerCase();
  return oturumDiskIsi(async () => {
    if (!guncel() || !izin()) return false;
    const notlar = bellek.get(diskAnahtari) ?? diskNotlariniCoz(await AsyncStorage.getItem(diskAnahtari));
    if (!guncel() || !izin()) return false;
    bellek.set(diskAnahtari, notlar);
    if (yaz === undefined || notlar.has(anahtar) === yaz) return notlar.has(anahtar);
    const yeni = new Set(notlar);
    if (yaz) yeni.add(anahtar);
    else yeni.delete(anahtar);
    await AsyncStorage.setItem(diskAnahtari, JSON.stringify({ surum: 1, notlar: [...yeni] }));
    if (guncel()) bellek.set(diskAnahtari, yeni);
    return yaz;
  });
}

export const takipNotuVarMi = (sahip: string, anahtar: Anahtar) => notIslemi(sahip, anahtar);
export const takipNotunuYaz = (sahip: string, anahtar: Anahtar, varMi: boolean, izin?: () => boolean) =>
  notIslemi(sahip, anahtar, varMi, izin);
