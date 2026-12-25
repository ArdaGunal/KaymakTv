import axios from 'axios';
import * as SecureStore from '../../utils/secureStorage';
import { oturumDiskIsi, oturumKorumasiniAl } from '../auth/sessionEpoch';
import { listeAktariminiBaslat } from '../api/kaymakListeler';
import type { ListeDaveti } from '../../utils/listeDaveti';
import { listeAktarimKaydiniOku, listeAktarimKaydiniYaz } from './listeAktarimi';

/** Hesaba yazar. Yazılamazsa `false`; hata çağıranı durdurmaz (cihaz kaydı sonraki açılışta taşınır). */
export async function listeDavetiniYaz(sahip: string, durum: 'soruldu' | 'tamamlandi'): Promise<boolean> {
  const guncel = oturumKorumasiniAl();
  const worker = process.env.EXPO_PUBLIC_KAYMAK_WORKER_URL;
  try {
    const token = await oturumDiskIsi(() => SecureStore.getItemAsync('traktAccessToken'));
    if (!worker || !token || !guncel()) return false;
    const { data } = await axios.post(`${worker}/account/liste-daveti`,
      { traktAccessToken: token, durum, beklenenSahip: sahip }, { timeout: 15000 });
    return data?.success === true;
  } catch {
    return false;
  }
}

/** Davet sorulsun mu? Cevabı bilinen ya da alınacak listesi olmayan hesaba sorulmaz. Hata fırlatabilir. */
export async function davetSorulsunMu(sahip: string, hesapta: ListeDaveti): Promise<boolean> {
  if (hesapta) return false;
  const kayit = await listeAktarimKaydiniOku(sahip);
  if (kayit) {
    // Cihazdaki eski cevap hesaba taşınır (K-76/1).
    if (hesapta === null) await listeDavetiniYaz(sahip, kayit.durum === 'bitti' ? 'tamamlandi' : 'soruldu');
    return false;
  }
  const { listeler } = await listeAktariminiBaslat(sahip);
  if (listeler.some((l) => l.durum !== 'tamamlanmis')) return true;
  if (hesapta === undefined || !await listeDavetiniYaz(sahip, 'tamamlandi')) {
    await listeAktarimKaydiniYaz(sahip, { durum: 'sonra', satirlar: [] });
  }
  return false;
}

/** Cevap verildikten SONRA çağrılır: cevapsız kapanan uygulama bir sonraki açılışta yeniden sorar (K-83/3). */
export async function davetCevabiniYaz(sahip: string, basla: boolean): Promise<void> {
  await listeAktarimKaydiniYaz(sahip, { durum: basla ? 'suruyor' : 'sonra', satirlar: [] });
  void listeDavetiniYaz(sahip, 'soruldu');
}
