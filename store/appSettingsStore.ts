import { create } from 'zustand';
import { getAppSettings, type AppSettings } from '../features/versionGate/services/appSettingsApi';

interface AppSettingsState {
  settings: AppSettings | null;
  isFetched: boolean;
  /** İlk başarılı ya da düşmüş okumadan sonra bellekten döner (çift istek yok). */
  fetchSettings: () => Promise<AppSettings | null>;
  /** Hep sunucuya sorar; süren istekle birleşir. Yalnız `surumDenetimi` çağırır (15 dk aralık orada). */
  refreshSettings: () => Promise<AppSettings | null>;
}

export const useAppSettingsStore = create<AppSettingsState>((set, get) => {
  let fetchPromise: Promise<AppSettings | null> | null = null;

  function refreshSettings() {
    fetchPromise ??= getAppSettings().catch(() => null).then((data) => {
      // Başarısız tazelemede son başarılı ayar geçerlidir. Değişmeyen ayar aynı nesne kalır:
      // yoksa isteğe bağlı bant her tazelemede kapanıp yeniden açılırdı.
      const degisti = data && JSON.stringify(data) !== JSON.stringify(get().settings);
      set(degisti ? { settings: data, isFetched: true } : { isFetched: true });
      return data;
    }).finally(() => {
      fetchPromise = null;
    });
    return fetchPromise;
  }

  return {
    settings: null,
    isFetched: false,
    fetchSettings: async () => fetchPromise ?? (get().isFetched ? get().settings : refreshSettings()),
    refreshSettings,
  };
});
