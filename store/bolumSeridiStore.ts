import { create } from 'zustand';
import { oturumKusagi, onOturumKusagiDegisti } from '../services/auth/sessionEpoch';
import type { SeritBilgisi } from '../utils/bolumSeridi';

/**
 * Bölüm şeridi: «hangi dizinin kartında şu an izlendi şeridi var» (kullanıcı
 * kararı 2026-12-25). Kayıt DİZİYE bağlıdır, karta değil: kart bölüm
 * değiştirince (Başlanmadı → Aktif) şerit onunla gider, geri dönüştürülen kart
 * başka diziye geçince ise taşınmaz. Hesap değişince hepsi silinir.
 */

/** Şeridin ekranda kalma süresi; her yeni işaretleme süreyi baştan başlatır. */
export const SERIT_TUTMA_MS = 2000;
/** İşaretlemeden sonra düğmenin dinlenme süresi: yanlışlıkla çift dokunuş aralığı. */
export const ISARET_KILIDI_MS = 300;

export interface SeritKaydi extends SeritBilgisi {
  id: number;
  /** Son işaretlemenin anı (ms). */
  an: number;
  kusak: number;
}

interface BolumSeridiDurumu {
  kayitlar: Record<number, SeritKaydi>;
  goster: (id: number, bilgi: SeritBilgisi) => SeritKaydi;
  birak: (id: number) => void;
}

const zamanlayicilar = new Map<number, ReturnType<typeof setTimeout>>();

export const useBolumSeridiStore = create<BolumSeridiDurumu>((set, get) => {
  const birak = (id: number) => {
    clearTimeout(zamanlayicilar.get(id));
    zamanlayicilar.delete(id);
    if (!get().kayitlar[id]) return;
    const { [id]: _, ...kalanlar } = get().kayitlar;
    set({ kayitlar: kalanlar });
  };
  return {
    kayitlar: {},
    goster: (id, bilgi) => {
      const kayit: SeritKaydi = {
        ...bilgi,
        id,
        adet: (get().kayitlar[id]?.adet ?? 0) + bilgi.adet,
        an: Date.now(),
        kusak: oturumKusagi(),
      };
      set({ kayitlar: { ...get().kayitlar, [id]: kayit } });
      clearTimeout(zamanlayicilar.get(id));
      zamanlayicilar.set(id, setTimeout(() => birak(id), SERIT_TUTMA_MS));
      return kayit;
    },
    birak,
  };
});

onOturumKusagiDegisti(() => {
  for (const z of zamanlayicilar.values()) clearTimeout(z);
  zamanlayicilar.clear();
  useBolumSeridiStore.setState({ kayitlar: {} });
});
