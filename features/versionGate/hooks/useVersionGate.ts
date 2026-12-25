import { useEffect, useSyncExternalStore } from 'react';
import { AppState, Platform, type AppStateStatus } from 'react-native';
import * as Application from 'expo-application';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAppSettingsStore } from '../../../store/appSettingsStore';
import { recordPerfMark } from '../../../utils/perfLog';
import { guncellemeAdresi } from '../services/dagitim';
import { surumDenetimi } from '../services/surumDenetimi';
import {
  ESKI_SURUM_ONBELLEK_ANAHTARI,
  SURUM_ONBELLEK_ANAHTARI,
  kuruluYapiNumarasi,
  onbellegiCoz,
} from '../services/surumKarari';

export type VersionGateStatus = 'checking' | 'ok' | 'blocked';

export interface VersionGateResult {
  status: VersionGateStatus;
  /** Yalnızca `status === 'blocked'` iken dolu. */
  updateUrl: string | null;
}

// M542 · Modül düzeyinde tek denetleyici: kök iki kez bağlansa da tek sorgu, tek ölçüm.
const denetim = surumDenetimi({
  simdi: Date.now,
  kurulu: kuruluYapiNumarasi(Application.nativeBuildVersion),
  oku: () => AsyncStorage.getItem(SURUM_ONBELLEK_ANAHTARI).then(onbellegiCoz),
  yaz: (kayit) => AsyncStorage.setItem(SURUM_ONBELLEK_ANAHTARI, JSON.stringify(kayit)),
  sil: () => AsyncStorage.removeItem(SURUM_ONBELLEK_ANAHTARI),
  async getir(kaynak) {
    const baslangic = Date.now();
    try {
      const store = useAppSettingsStore.getState();
      const settings = await (kaynak === 'acilis' ? store.fetchSettings() : store.refreshSettings());
      return settings && { minRequiredBuild: settings.minRequiredBuild, updateUrl: guncellemeAdresi(settings) };
    } finally {
      if (kaynak === 'acilis') {
        recordPerfMark('Sürüm Kontrolü (arka plan)', 'startup', Date.now() - baslangic);
      }
    }
  },
});

let dinlemeBasladi = false;
const WEB_KARARI = { durum: 'ok' } as const;
const webKarari = () => WEB_KARARI;
const webAboneligi = () => () => {};

function uygulamaDurumu(durum: AppStateStatus) {
  if (durum === 'background') denetim.arkayaGitti();
  else if (durum === 'active') void denetim.oneGeldi();
  else denetim.etkinligiAskida();
}

/**
 * `app/_layout.tsx`'te `AuthProvider`'ın DIŞINDA çağrılır: engelli sürüm tek bir Trakt/oturum isteği atmaz.
 * Web hep `ok` (en güncel sürüm sunulur). Karşılaştırma yapı numarasıyla, sürüm adına bakılmaz.
 */
export function useVersionGate(): VersionGateResult {
  const web = Platform.OS === 'web';
  const karar = useSyncExternalStore(
    web ? webAboneligi : denetim.aboneOl,
    web ? webKarari : denetim.durum,
    webKarari,
  );

  useEffect(() => {
    if (Platform.OS === 'web' || dinlemeBasladi) return;
    dinlemeBasladi = true;
    // M542 · Dinleyici ve açılış sorgusu JS oturumu boyunca tek kalır.
    if (AppState.currentState) uygulamaDurumu(AppState.currentState);
    AppState.addEventListener('change', uygulamaDurumu);
    // Sürüm adı tutan v1 kaydı okunmadan silinir.
    AsyncStorage.removeItem(ESKI_SURUM_ONBELLEK_ANAHTARI).catch(() => {});
    void denetim.basla();
  }, []);

  return {
    status: karar.durum,
    updateUrl: karar.durum === 'blocked' ? karar.updateUrl || guncellemeAdresi(null) : null,
  };
}
