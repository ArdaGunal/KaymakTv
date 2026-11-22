import { randomUUID } from 'expo-crypto';
import * as SecureStore from '../../../utils/secureStorage';

const KURULUM = 'kaymakPushKurulumV2';
const BAGLAR = 'kaymakPushBaglarV2';
const ESKI_CIHAZ = 'kaymakPushCihazV1';
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
const UUID_RE = new RegExp(`^${UUID}$`);
const K8_RE = new RegExp(`^k8\\.${UUID}\\.${UUID}$`);

export type PushBag = { token: string; kurulum_id: string; bag_nesli?: string };
type PushBaglar = { aktif: PushBag[]; bekleyen: PushBag[] };

function nesne(ham: string | null): Record<string, unknown> {
  try {
    const veri = ham && JSON.parse(ham);
    if (veri && typeof veri === 'object' && !Array.isArray(veri)) return veri;
  } catch {
    // Bozuk kayıt boş sayılır. Ayrı saklanan kurulum kimliği korunur.
  }
  return {};
}

function baglariOku(veri: unknown, eskiKurulum?: string): PushBag[] {
  if (!Array.isArray(veri)) return [];
  const gecerli: PushBag[] = [];
  for (const bag of veri) {
    const kurulum_id = eskiKurulum ?? bag?.kurulum_id;
    if (typeof kurulum_id !== 'string' || !kurulum_id.trim() || kurulum_id.length > 128
        || /[\u0000-\u001f\u007f]/.test(kurulum_id)) continue;
    if (typeof bag?.token !== 'string' || !bag.token || bag.token.length > 512) continue;
    const nesil = bag.bag_nesli;
    if (typeof nesil === 'string' && /^[1-9][0-9]{0,18}$/.test(nesil)
        && BigInt(nesil) <= 9223372036854775807n) {
      gecerli.push({ token: bag.token, kurulum_id, bag_nesli: nesil });
    } else if (K8_RE.test(kurulum_id)) {
      gecerli.push({ token: bag.token, kurulum_id });
    }
  }
  return gecerli;
}

export async function pushBaglariniOku(): Promise<PushBaglar> {
  const ham = await SecureStore.getItemAsync(BAGLAR);
  const veri = nesne(ham);
  if (ham !== null) return { aktif: baglariOku(veri.aktif), bekleyen: baglariOku(veri.bekleyen) };
  const eski = nesne(await SecureStore.getItemAsync(ESKI_CIHAZ));
  const kurulum = typeof eski.kurulum_id === 'string' ? eski.kurulum_id : '';
  const yeni = { aktif: baglariOku([eski.aktif], kurulum), bekleyen: baglariOku(eski.bekleyen, kurulum) };
  await pushKurulumunuOku();
  await pushBaglariniYaz(yeni);
  if (kurulum) await SecureStore.deleteItemAsync(ESKI_CIHAZ);
  return yeni;
}

export function pushBaglariniYaz(baglar: PushBaglar): Promise<void> {
  return SecureStore.setItemAsync(BAGLAR, JSON.stringify(baglar));
}

export async function pushKurulumunuOku(): Promise<string> {
  const kayit = await SecureStore.getItemAsync(KURULUM);
  if (kayit && UUID_RE.test(kayit)) return kayit;
  const eski = nesne(await SecureStore.getItemAsync(ESKI_CIHAZ));
  const kurulum = typeof eski.kurulum_id === 'string' && UUID_RE.test(eski.kurulum_id)
    ? eski.kurulum_id : randomUUID();
  await SecureStore.setItemAsync(KURULUM, kurulum);
  return kurulum;
}
