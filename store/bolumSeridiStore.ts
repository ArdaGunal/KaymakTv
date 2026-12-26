import { create } from 'zustand';
import { oturumKusagi, onOturumKusagiDegisti } from '../services/auth/sessionEpoch';
import type { SeritBilgisi } from '../utils/bolumSeridi';
import { KAYMA_MS } from '../utils/kartSirasi';

/**
 * Bölüm şeridi: «hangi dizinin kartında şu an izlendi şeridi var» (kullanıcı
 * kararı 2026-12-25). Kayıt DİZİYE bağlıdır, karta değil: kart bölüm
 * değiştirince (Başlanmadı → Aktif) şerit onunla gider, geri dönüştürülen kart
 * başka diziye geçince ise taşınmaz. Hesap değişince hepsi silinir.
 */

/** Şeridin ekranda kalma süresi; her yeni işaretleme süreyi baştan başlatır. */
export const SERIT_TUTMA_MS = 2000;
/**
 * Hızlı basma koruması (kullanıcı 2026-12-25: art arda basma gereksiz istek üretmesin).
 * Bir dizide iki işaretleme arasında, öncekinin cihaza kaydedildiği andan itibaren en az
 * bu kadar geçer. Aradaki basış yok sayılır, sıraya alınmaz.
 */
export const ISARET_KILIDI_MS = 550;

export interface SeritKaydi extends SeritBilgisi {
  id: number;
  kusak: number;
}

interface BolumSeridiDurumu {
  kayitlar: Record<number, SeritKaydi>;
  /** İşareti yazılan ya da koruma süresi dolmamış diziler. Karta değil diziye bağlıdır. */
  kilitler: Record<number, true>;
  /** Kilit boşsa alır (`true`); doluysa `false` — çağıran hiçbir şey yazmamalı. */
  kilitle: (id: number) => boolean;
  /** Kayıt sonuçlandı: başarıda koruma süresi kadar sonra, hatada (`0`) hemen açılır. */
  kilidiBirak: (id: number, ms: number) => void;
  /** Kartlar yer değiştirirken basış sayılmaz: parmağın altına başka dizi geliyor olabilir. */
  kayiyor: boolean;
  kaymaBasladi: () => void;
  goster: (id: number, bilgi: SeritBilgisi) => SeritKaydi;
  birak: (id: number) => void;
}

const zamanlayicilar = new Map<number, ReturnType<typeof setTimeout>>();
const kilitZamanlayicilari = new Map<number, ReturnType<typeof setTimeout>>();
let kaymaZamanlayici: ReturnType<typeof setTimeout> | undefined;

export const useBolumSeridiStore = create<BolumSeridiDurumu>((set, get) => {
  const birak = (id: number) => {
    clearTimeout(zamanlayicilar.get(id));
    zamanlayicilar.delete(id);
    if (!get().kayitlar[id]) return;
    const { [id]: _, ...kalanlar } = get().kayitlar;
    set({ kayitlar: kalanlar });
  };
  const kilidiAc = (id: number) => {
    kilitZamanlayicilari.delete(id);
    const { [id]: _, ...kalanlar } = get().kilitler;
    set({ kilitler: kalanlar });
  };
  return {
    kayitlar: {},
    kilitler: {},
    kayiyor: false,
    kaymaBasladi: () => {
      clearTimeout(kaymaZamanlayici);
      set({ kayiyor: true });
      kaymaZamanlayici = setTimeout(() => set({ kayiyor: false }), KAYMA_MS);
    },
    kilitle: (id) => {
      if (get().kilitler[id]) return false;
      set({ kilitler: { ...get().kilitler, [id]: true } });
      return true;
    },
    kilidiBirak: (id, ms) => {
      clearTimeout(kilitZamanlayicilari.get(id));
      if (ms > 0) kilitZamanlayicilari.set(id, setTimeout(() => kilidiAc(id), ms));
      else kilidiAc(id);
    },
    goster: (id, bilgi) => {
      const kayit: SeritKaydi = {
        ...bilgi,
        id,
        adet: (get().kayitlar[id]?.adet ?? 0) + bilgi.adet,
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
  for (const m of [zamanlayicilar, kilitZamanlayicilari]) {
    for (const z of m.values()) clearTimeout(z);
    m.clear();
  }
  useBolumSeridiStore.setState({ kayitlar: {}, kilitler: {} });
});
