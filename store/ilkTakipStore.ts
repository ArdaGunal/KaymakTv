import { create } from 'zustand';
import * as SecureStore from '../utils/secureStorage';

export type TakipTuru = 'show' | 'movie';

/**
 * Bu cihazda not gösterildi mi (SecureStore). Hesabın yerel verisiyle birlikte gider (K-36: çıkışta kırıntı
 * kalmaz): çıkış, hesap silme ve başka hesaba geçiş `AuthContext.removeKeys` («cikis») → `ilkTakipKaydiniSil`.
 * Yalnız «oturum süresi doldu» (yerel veri korunur) silmez.
 */
const ANAHTAR = 'kaymak_ilk_takip_notu_v1';

interface IlkTakipStore {
  gosterilen: TakipTuru | null;
  goster: (tur: TakipTuru) => Promise<void>;
  kapat: () => void;
}

export const useIlkTakipStore = create<IlkTakipStore>((set) => ({
  gosterilen: null,
  goster: async (tur) => {
    try {
      if (await SecureStore.getItemAsync(ANAHTAR)) return;
      // Önce kayıt: yazılamıyorsa not çıkmaz, yoksa her seferinde yeniden çıkabilirdi.
      await SecureStore.setItemAsync(ANAHTAR, '1');
      set({ gosterilen: tur });
    } catch {
      // Not yalnız yardımcıdır; depo okunamıyorsa sessizce geçilir.
    }
  },
  kapat: () => set({ gosterilen: null }),
}));

/** Çıkış temizliği: kayıt ve bellekteki not silinir. Silme hatası çıkışı durdurmaz. */
export async function ilkTakipKaydiniSil(): Promise<void> {
  useIlkTakipStore.setState({ gosterilen: null });
  try {
    await SecureStore.deleteItemAsync(ANAHTAR);
  } catch (hata) {
    console.warn('[cikis] ilk takip kaydı silinemedi:', hata);
  }
}
