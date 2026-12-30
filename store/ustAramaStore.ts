import { create } from 'zustand';
import { onOturumKusagiDegisti } from '../services/auth/sessionEpoch';

/** Masaüstü webin üst çubuğundaki arama kutusu; sonuçları Keşfet gösterir. */
export const useUstAramaStore = create<{ metin: string; yaz: (metin: string) => void }>((set) => ({
  metin: '',
  yaz: (metin) => set({ metin }),
}));

// Çıkışta sayfa yenilenmez: aynı tarayıcıda giren ikinci kişi öncekinin aramasını görmesin.
onOturumKusagiDegisti(() => useUstAramaStore.setState({ metin: '' }));
