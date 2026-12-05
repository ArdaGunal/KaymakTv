import { useRef, useState, useSyncExternalStore } from 'react';
import { onOturumKusagiDegisti, oturumKorumasiniAl, oturumKusagi } from '../services/auth/sessionEpoch';

export function useListeIslemi() {
  const kusak = useSyncExternalStore(onOturumKusagiDegisti, oturumKusagi);
  const ucus = useRef<number | null>(null);
  const [durum, setDurum] = useState<{ kusak: number; yukleniyor: boolean; hata?: unknown }>();
  const guncelDurum = durum?.kusak === kusak ? durum : undefined;

  async function calistir<T>(islem: () => Promise<T>, basari?: (veri: T) => void) {
    if (ucus.current === kusak) return;
    const guncel = oturumKorumasiniAl(kusak);
    if (!guncel()) return;
    ucus.current = kusak;
    setDurum({ kusak, yukleniyor: true });
    try {
      const veri = await islem();
      if (!guncel()) return;
      setDurum({ kusak, yukleniyor: false });
      basari?.(veri);
    } catch (hata) {
      if (guncel()) setDurum({ kusak, yukleniyor: false, hata });
    } finally {
      if (ucus.current === kusak) ucus.current = null;
    }
  }
  return { calistir, hata: guncelDurum?.hata, mesgul: !!guncelDurum?.yukleniyor,
    temizle: () => setDurum(undefined) };
}
